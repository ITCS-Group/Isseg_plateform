import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  DecisionCircuitNotes,
  EtapeCircuitNotes,
  PrismaClient,
  StatutValidation,
  TypeEpreuve,
} from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { NoteEtudiantService } from '../note-etudiant/note-etudiant.service';
import { lireConfigCircuitNotes } from './circuit-notes.config';
import { DecideursCircuitNotesService } from './decideurs-circuit-notes.service';
import { LotNotesService } from './lot-notes.service';
import { PresentationNotesService } from './presentation-notes.service';
import { PublicationNotesService } from './publication-notes.service';
import { TransitionsLotNotesService } from './transitions-lot-notes.service';

/**
 * Circuit des notes (N-03) et publication (N-04) sur une vraie base, en
 * passant par la présentation aux étudiants (N-02b, détaillée dans
 * `presentation-notes.integration-spec.ts`) :
 * périmètres calculés par `PerimetreService`, destinataires lus en base,
 * notifications, audit et verrou optimiste réels, interaction avec le
 * verrouillage des notes (N-02), preuve de communication aux étudiants.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let transitions: TransitionsLotNotesService;
let lots: LotNotesService;
let notes: NoteEtudiantService;
let publication: PublicationNotesService;
let presentations: PresentationNotesService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[]): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom: 'N', prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

async function fiche(userId: string, departementId?: string) {
  return prisma.personnel.create({
    data: {
      userId,
      matricule: uid('MAT'),
      poste: 'Poste',
      dateEmbauche: new Date(Date.UTC(2020, 0, 1)),
      departementId,
    },
  });
}

/**
 * Département dirigé par `chefDep`, section dirigée par `chefSec`, filière de
 * la section, cours du `titulaire`, lot en saisie avec une note.
 */
async function scenario() {
  const titulaire = await compte(['ENSEIGNANT']);
  const chefSec = await compte(['CHEF_SECTION']);
  const chefDep = await compte(['CHEF_DEPARTEMENT']);
  const dga = await compte(['DGA_ETUDES']);
  const dg = await compte(['DIRECTEUR_GENERAL']);

  const ficheTitulaire = await fiche(titulaire.id);
  const ficheChefSec = await fiche(chefSec.id);
  const ficheChefDep = await fiche(chefDep.id);

  const departement = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Dép', description: 'd', directeurId: ficheChefDep.id },
  });
  const section = await prisma.sectionAcademique.create({
    data: { code: uid('S'), libelle: 'Sec', departementId: departement.id, chefSectionId: ficheChefSec.id },
  });
  const filiere = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'Fil', departementId: departement.id, sectionId: section.id },
  });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'L1 A', niveau: 'L1', filiereId: filiere.id },
  });
  const enseignant = await prisma.enseignant.create({
    data: { personnelId: ficheTitulaire.id, specialite: 'T', grade: 'A' },
  });
  const cours = await prisma.coursScenarise.create({
    data: {
      enseignantId: enseignant.id,
      titre: 'Psychologie',
      codeCours: uid('CRS'),
      description: 'd',
      objectifsPedagogiques: 'o',
      statutValidation: StatutValidation.APPROUVE,
    },
  });
  const coursClasse = await prisma.coursClasse.create({ data: { coursId: cours.id, classeId: classe.id } });
  const epreuve = await prisma.epreuve.create({
    data: { coursClasseId: coursClasse.id, type: TypeEpreuve.EXAMEN },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
    },
  });
  const compteEtudiant = await compte(['ETUDIANT']);
  const etudiant = await prisma.etudiant.create({
    data: {
      userId: compteEtudiant.id,
      dateNaissance: new Date(Date.UTC(2000, 0, 1)),
    },
  });
  const inscription = await prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id },
  });
  const note = await prisma.noteEtudiant.create({
    data: { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 12 },
  });
  const lot = await prisma.lotNotes.create({
    data: { coursClasseId: coursClasse.id, anneeId: annee.id },
  });

  return {
    titulaire,
    chefSec,
    chefDep,
    dga,
    dg,
    lot,
    note,
    coursClasse,
    annee,
    departement,
    etudiant,
    compteEtudiant,
  };
}

const approuver = (version: number) => ({ decision: DecisionCircuitNotes.APPROUVE, version });

/**
 * Soumission par le titulaire, validation par l'étudiant, transmission à la
 * section (N-02b) ; renvoie le lot à l'étape SECTION.
 */
async function jusquALaSection(s: Awaited<ReturnType<typeof scenario>>) {
  const soumis = await transitions.decider(s.lot.id, approuver(1), s.titulaire);
  expect(soumis.etapeCourante).toBe(EtapeCircuitNotes.PRESENTATION_ETUDIANTS);
  const reponse = await prisma.reponsePresentationEtudiant.findFirstOrThrow({
    where: { etudiantId: s.etudiant.id, presentation: { lotId: s.lot.id } },
  });
  await presentations.repondre(reponse.id, { reponse: 'VALIDE' }, s.compteEtudiant);
  const lot = await transitions.decider(s.lot.id, approuver(soumis.version), s.titulaire);
  expect(lot.etapeCourante).toBe(EtapeCircuitNotes.SECTION);
  return lot;
}

async function notifiesDe(lotId: string): Promise<string[]> {
  const lignes = await prisma.notification.findMany({
    where: { entity: 'LotNotes', entityId: lotId },
    orderBy: { createdAt: 'asc' },
    select: { destinataireId: true },
  });
  return lignes.map((l) => l.destinataireId);
}

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const perimetres = new PerimetreService(prisma as never);
  const decideurs = new DecideursCircuitNotesService(
    prisma as never,
    perimetres,
    lireConfigCircuitNotes({}),
  );
  lots = new LotNotesService(prisma as never, audit, perimetres, decideurs);
  const notifications = new NotificationsService(prisma as never, audit);
  presentations = new PresentationNotesService(
    prisma as never,
    audit,
    notifications,
    lots,
    lireConfigCircuitNotes({}),
  );
  transitions = new TransitionsLotNotesService(
    prisma as never,
    audit,
    notifications,
    decideurs,
    lots,
    presentations,
  );
  notes = new NoteEtudiantService(prisma as never, audit, perimetres);
  publication = new PublicationNotesService(prisma as never, audit, lots);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — circuit de validation des notes (N-03)', () => {
  it('parcours complet jusqu’au Grand Conseil, chaque niveau notifié, historique et audit', async () => {
    const s = await scenario();

    let lot = await jusquALaSection(s);
    // Étudiant notifié à la soumission (présentation), section à la transmission.
    expect(await notifiesDe(s.lot.id)).toEqual([s.compteEtudiant.id, s.chefSec.id]);

    lot = await transitions.decider(s.lot.id, approuver(lot.version), s.chefSec);
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.COMITE_PROGRAMME);
    lot = await transitions.decider(s.lot.id, approuver(lot.version), s.chefSec);
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.CONSEIL_DEPARTEMENT);
    lot = await transitions.decider(s.lot.id, approuver(lot.version), s.chefDep);
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.COMMISSION_PEDAGOGIQUE);
    lot = await transitions.decider(s.lot.id, approuver(lot.version), s.dga);
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.GRAND_CONSEIL);
    expect(lot.version).toBe(7);

    expect(await notifiesDe(s.lot.id)).toEqual([
      s.compteEtudiant.id,
      s.chefSec.id,
      s.chefSec.id,
      s.chefDep.id,
      s.dga.id,
      s.dg.id,
    ]);
    expect(lot.decisions.map((d) => [d.etape, d.approbateurId])).toEqual([
      ['SAISIE_ENSEIGNANT', s.titulaire.id],
      ['PRESENTATION_ETUDIANTS', s.titulaire.id],
      ['SECTION', s.chefSec.id],
      ['COMITE_PROGRAMME', s.chefSec.id],
      ['CONSEIL_DEPARTEMENT', s.chefDep.id],
      ['COMMISSION_PEDAGOGIQUE', s.dga.id],
    ]);
    expect(
      await prisma.auditLog.count({ where: { entity: 'LotNotes', entityId: s.lot.id, action: 'UPDATE' } }),
    ).toBe(6);

    // Approbation au Grand Conseil : publication (N-04).
    lot = await transitions.decider(s.lot.id, approuver(lot.version), s.dg);
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.PUBLIE);
  });

  it('rejet motivé : retour à la saisie, notes de nouveau modifiables, titulaire notifié', async () => {
    const s = await scenario();
    const section = await jusquALaSection(s);

    // Lot soumis : la note est verrouillée (N-02).
    await expect(
      notes.update(s.note.id, { noteBrute: 14 }, { id: 'dga-x', roles: ['DGA_ETUDES'] }),
    ).rejects.toBeInstanceOf(ConflictException);

    const lot = await transitions.decider(
      s.lot.id,
      { decision: DecisionCircuitNotes.REJETE, motif: 'Barème non appliqué', version: section.version },
      s.chefSec,
    );
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.SAISIE_ENSEIGNANT);
    expect(lot.decisions[lot.decisions.length - 1]).toMatchObject({ decision: 'REJETE', motif: 'Barème non appliqué' });
    const notifies = await notifiesDe(s.lot.id);
    expect(notifies[notifies.length - 1]).toBe(s.titulaire.id);

    // De retour en saisie, le titulaire peut corriger.
    await expect(notes.update(s.note.id, { noteBrute: 14 }, s.titulaire)).resolves.toMatchObject({
      noteBrute: 14,
    });
  });

  it('verrou optimiste : une décision sur une version périmée est refusée, rien n’est écrit', async () => {
    const s = await scenario();
    await jusquALaSection(s);

    await expect(transitions.decider(s.lot.id, approuver(2), s.chefSec)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(await prisma.decisionLotNotes.count({ where: { lotId: s.lot.id } })).toBe(2);
  });

  it('décisions simultanées sur la même version : une seule réussit', async () => {
    const s = await scenario();
    await jusquALaSection(s);

    const resultats = await Promise.allSettled([
      transitions.decider(s.lot.id, approuver(3), s.chefSec),
      transitions.decider(
        s.lot.id,
        { decision: DecisionCircuitNotes.RENVOYE, motif: 'À revoir', version: 3 },
        s.chefSec,
      ),
    ]);

    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.decisionLotNotes.count({ where: { lotId: s.lot.id } })).toBe(3);
    expect((await prisma.lotNotes.findUniqueOrThrow({ where: { id: s.lot.id } })).version).toBe(4);
  });

  it('habilitations : chef de section d’une autre section, titulaire chef de section, ADMIN → 403', async () => {
    const s = await scenario();
    await jusquALaSection(s);

    const autreChef = await compte(['CHEF_SECTION']);
    const ficheAutre = await fiche(autreChef.id);
    const autreDep = await prisma.departement.create({
      data: { code: uid('D'), nom: 'Autre', description: 'd' },
    });
    await prisma.sectionAcademique.create({
      data: { code: uid('S'), libelle: 'Autre', departementId: autreDep.id, chefSectionId: ficheAutre.id },
    });

    await expect(transitions.decider(s.lot.id, approuver(3), autreChef)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      transitions.decider(s.lot.id, approuver(3), { id: s.titulaire.id, roles: ['ENSEIGNANT', 'CHEF_SECTION'] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      transitions.decider(s.lot.id, approuver(3), { id: (await compte(['ADMIN'])).id, roles: ['ADMIN'] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.decisionLotNotes.count({ where: { lotId: s.lot.id } })).toBe(2);
  });

  it('soumission d’un lot sans note : refusée, lot resté en saisie à sa version', async () => {
    const s = await scenario();
    await prisma.noteEtudiant.delete({ where: { id: s.note.id } });

    await expect(transitions.decider(s.lot.id, approuver(1), s.titulaire)).rejects.toBeInstanceOf(
      ConflictException,
    );
    const lot = await prisma.lotNotes.findUniqueOrThrow({ where: { id: s.lot.id } });
    expect(lot).toMatchObject({ etapeCourante: 'SAISIE_ENSEIGNANT', version: 1 });
  });

  it('lots à décider : chacun ne voit que les lots à son étape et dans son périmètre', async () => {
    const s = await scenario();
    const page = { page: 1, limit: 20 };

    expect((await lots.findADecider(page, s.titulaire)).data.map((l) => l.id)).toEqual([s.lot.id]);
    expect((await lots.findADecider(page, s.chefSec)).data).toEqual([]);

    // En présentation aux étudiants (N-02b), le lot reste à décider par le titulaire.
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    expect((await lots.findADecider(page, s.titulaire)).data.map((l) => l.id)).toEqual([s.lot.id]);
    expect((await lots.findADecider(page, s.chefSec)).data).toEqual([]);

    const reponse = await prisma.reponsePresentationEtudiant.findFirstOrThrow({
      where: { etudiantId: s.etudiant.id },
    });
    await presentations.repondre(reponse.id, { reponse: 'VALIDE' }, s.compteEtudiant);
    await transitions.decider(s.lot.id, approuver(2), s.titulaire);

    expect((await lots.findADecider(page, s.titulaire)).data).toEqual([]);
    expect((await lots.findADecider(page, s.chefSec)).data.map((l) => l.id)).toEqual([s.lot.id]);
    expect((await lots.findADecider(page, s.chefDep)).data).toEqual([]);
    expect((await lots.findADecider(page, s.dga)).data).toEqual([]);
  });
});

/** Fait passer le lot du scénario jusqu'au Grand Conseil ; renvoie sa version. */
async function jusquAuGrandConseil(s: Awaited<ReturnType<typeof scenario>>): Promise<number> {
  let lot = await jusquALaSection(s);
  for (const decideur of [s.chefSec, s.chefSec, s.chefDep, s.dga]) {
    lot = await transitions.decider(s.lot.id, approuver(lot.version), decideur);
  }
  expect(lot.etapeCourante).toBe(EtapeCircuitNotes.GRAND_CONSEIL);
  return lot.version;
}

describe('Intégration — publication des notes (N-04)', () => {
  const PAGE = { page: 1, limit: 20 };

  it('publication : lot daté, preuve de mise à disposition, étudiants et dépôt notifiés, audit', async () => {
    const s = await scenario();
    const secretaire = await compte(['SECRETAIRE_DEPARTEMENT']);
    await fiche(secretaire.id, s.departement.id);
    const scolarite = await compte(['SCOLARITE']);
    const version = await jusquAuGrandConseil(s);
    const avant = await notifiesDe(s.lot.id);

    const lot = await transitions.decider(s.lot.id, approuver(version), s.dg);

    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.PUBLIE);
    expect(lot.publieLe).toBeInstanceOf(Date);
    expect(lot.decisions[lot.decisions.length - 1]).toMatchObject({
      etape: 'GRAND_CONSEIL',
      etapeResultante: 'PUBLIE',
      approbateurId: s.dg.id,
    });

    const communications = await prisma.communicationNotesEtudiant.findMany({ where: { lotId: s.lot.id } });
    expect(communications).toHaveLength(1);
    expect(communications[0]).toMatchObject({ etudiantId: s.etudiant.id, consulteLe: null });
    expect(communications[0].misADispositionLe.getTime()).toBe(lot.publieLe!.getTime());

    const nouveaux = (await notifiesDe(s.lot.id)).slice(avant.length);
    expect(nouveaux[0]).toBe(s.compteEtudiant.id);
    expect([...nouveaux.slice(1)].sort()).toEqual([s.chefDep.id, secretaire.id, s.dga.id, scolarite.id].sort());
    expect(nouveaux).not.toContain(s.titulaire.id);

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'LotNotes', entityId: s.lot.id, action: 'UPDATE' },
      select: { details: true },
    });
    expect(audits.map((a) => a.details)).toContainEqual(
      expect.objectContaining({ etapeResultante: 'PUBLIE', publication: { nombreEtudiants: 1 } }),
    );
  });

  it('après publication : notes verrouillées, aucune nouvelle décision', async () => {
    const s = await scenario();
    const version = await jusquAuGrandConseil(s);
    await transitions.decider(s.lot.id, approuver(version), s.dg);

    await expect(notes.update(s.note.id, { noteBrute: 18 }, s.titulaire)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      transitions.decider(
        s.lot.id,
        { decision: DecisionCircuitNotes.RENVOYE, motif: 'x', version: version + 1 },
        s.dg,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('contrainte de cohérence : publieLe renseigné si et seulement si le lot est publié', async () => {
    const s = await scenario();
    await expect(
      prisma.lotNotes.update({ where: { id: s.lot.id }, data: { publieLe: new Date() } }),
    ).rejects.toThrow(/LotNotes_publieLe_coherent_check/);
    await expect(
      prisma.lotNotes.update({ where: { id: s.lot.id }, data: { etapeCourante: EtapeCircuitNotes.PUBLIE } }),
    ).rejects.toThrow(/LotNotes_publieLe_coherent_check/);
  });

  it('dépôt : Scolarité et département du lot, refus hors périmètre et avant publication, lecture auditée', async () => {
    const s = await scenario();
    const scolarite = await compte(['SCOLARITE']);
    const secretaire = await compte(['SECRETAIRE_DEPARTEMENT']);
    await fiche(secretaire.id, s.departement.id);
    const autreSecretaire = await compte(['SECRETAIRE_DEPARTEMENT']);
    const autreDep = await prisma.departement.create({ data: { code: uid('D'), nom: 'Autre', description: 'd' } });
    await fiche(autreSecretaire.id, autreDep.id);

    const version = await jusquAuGrandConseil(s);
    await expect(publication.depot(s.lot.id, PAGE, scolarite)).rejects.toBeInstanceOf(ConflictException);
    await transitions.decider(s.lot.id, approuver(version), s.dg);

    const depot = await publication.depot(s.lot.id, PAGE, scolarite);
    expect(depot.lot.etapeCourante).toBe('PUBLIE');
    expect(depot.meta.total).toBe(1);
    expect(depot.data[0]).toMatchObject({
      etudiantId: s.etudiant.id,
      consulteLe: null,
      notes: [{ epreuveType: 'EXAMEN', note: 12 }],
    });

    await expect(publication.depot(s.lot.id, PAGE, secretaire)).resolves.toMatchObject({ meta: { total: 1 } });
    await expect(publication.depot(s.lot.id, PAGE, autreSecretaire)).rejects.toBeInstanceOf(NotFoundException);
    expect(
      await prisma.auditLog.count({ where: { entity: 'LotNotes', entityId: s.lot.id, action: 'READ' } }),
    ).toBe(2);
  });

  it('liste des dépôts : lots publiés seulement, périmètre, recherche ; tout lot listé s’ouvre', async () => {
    const s = await scenario();
    const autre = await scenario();
    const enCours = await scenario();
    const scolarite = await compte(['SCOLARITE']);
    const secretaire = await compte(['SECRETAIRE_DEPARTEMENT']);
    await fiche(secretaire.id, s.departement.id);
    const sansRattachement = await compte(['SECRETAIRE_DEPARTEMENT']);
    await fiche(sansRattachement.id);
    for (const x of [s, autre]) {
      await transitions.decider(x.lot.id, approuver(await jusquAuGrandConseil(x)), x.dg);
    }
    await jusquAuGrandConseil(enCours);

    const ids = async (qui: Compte, filtres = {}) =>
      (await publication.depots({ ...PAGE, ...filtres }, qui)).data.map((l) => l.id);

    // Dernier publié d'abord ; le lot au Grand Conseil n'y figure pas.
    expect(await ids(scolarite)).toEqual([autre.lot.id, s.lot.id]);
    expect(await ids(s.dga)).toEqual([autre.lot.id, s.lot.id]);
    expect(await ids(secretaire)).toEqual([s.lot.id]);
    expect(await ids(s.chefSec)).toEqual([s.lot.id]);
    expect(await ids(s.titulaire)).toEqual([s.lot.id]);
    expect(await ids(sansRattachement)).toEqual([]);

    expect(await ids(scolarite, { anneeId: s.annee.id })).toEqual([s.lot.id]);
    expect(await ids(scolarite, { q: s.annee.libelle.toLowerCase() })).toEqual([s.lot.id]);
    expect(await ids(scolarite, { q: 'PSYCHO' })).toHaveLength(2);
    expect(await ids(scolarite, { q: 'introuvable' })).toEqual([]);
    // La recherche ne fait pas sortir du périmètre.
    expect(await ids(secretaire, { q: autre.annee.libelle })).toEqual([]);

    for (const id of await ids(secretaire)) {
      await expect(publication.depot(id, PAGE, secretaire)).resolves.toBeDefined();
    }
  });

  it('résultats : l’étudiant voit ses notes publiées, la première lecture est datée une seule fois', async () => {
    const s = await scenario();
    const scolarite = await compte(['SCOLARITE']);
    await expect(publication.resultatsEtudiant(PAGE, s.compteEtudiant)).resolves.toMatchObject({ data: [] });

    const version = await jusquAuGrandConseil(s);
    await transitions.decider(s.lot.id, approuver(version), s.dg);

    const premiere = await publication.resultatsEtudiant(PAGE, s.compteEtudiant);
    expect(premiere.data).toHaveLength(1);
    expect(premiere.data[0]).toMatchObject({ lotId: s.lot.id, notes: [{ epreuveType: 'EXAMEN', note: 12 }] });
    const consulteLe = premiere.data[0].consulteLe;
    expect(consulteLe).toBeInstanceOf(Date);

    const seconde = await publication.resultatsEtudiant(PAGE, s.compteEtudiant);
    expect(seconde.data[0].consulteLe.getTime()).toBe(consulteLe.getTime());

    expect(
      await prisma.auditLog.count({ where: { entity: 'CommunicationNotesEtudiant', action: 'UPDATE' } }),
    ).toBe(1);
    // Trois lectures journalisées, dont celle d'avant la publication (liste vide).
    expect(
      await prisma.auditLog.count({ where: { entity: 'Etudiant', entityId: s.etudiant.id, action: 'READ' } }),
    ).toBe(3);

    // La preuve de communication est visible dans le dépôt.
    const depot = await publication.depot(s.lot.id, PAGE, scolarite);
    expect(depot.data[0].consulteLe?.getTime()).toBe(consulteLe.getTime());

    // Un autre étudiant ne voit rien.
    const autre = await compte(['ETUDIANT']);
    await prisma.etudiant.create({ data: { userId: autre.id, dateNaissance: new Date(Date.UTC(2001, 0, 1)) } });
    await expect(publication.resultatsEtudiant(PAGE, autre)).resolves.toMatchObject({ data: [] });

    // Un lot qui n'est plus publié disparaît, même s'il a déjà été communiqué.
    await prisma.lotNotes.update({
      where: { id: s.lot.id },
      data: { etapeCourante: EtapeCircuitNotes.GRAND_CONSEIL, publieLe: null },
    });
    await expect(publication.resultatsEtudiant(PAGE, s.compteEtudiant)).resolves.toMatchObject({
      data: [],
      meta: { total: 0 },
    });
  });

  it('résultats : premières lectures simultanées, une seule date, un audit par lecture', async () => {
    const s = await scenario();
    const version = await jusquAuGrandConseil(s);
    await transitions.decider(s.lot.id, approuver(version), s.dg);

    const lectures = await Promise.all(
      Array.from({ length: 6 }, () => publication.resultatsEtudiant(PAGE, s.compteEtudiant)),
    );

    const { id, consulteLe } = await prisma.communicationNotesEtudiant.findFirstOrThrow({
      where: { lotId: s.lot.id, etudiantId: s.etudiant.id },
      select: { id: true, consulteLe: true },
    });
    expect(consulteLe).toBeInstanceOf(Date);
    for (const lecture of lectures) {
      expect(lecture.data).toHaveLength(1);
      expect(lecture.data[0].consulteLe).toEqual(consulteLe);
      expect(lecture.data[0].notes).toMatchObject([{ epreuveType: 'EXAMEN', note: 12 }]);
    }
    expect(
      await prisma.auditLog.count({ where: { entity: 'CommunicationNotesEtudiant', entityId: id, action: 'UPDATE' } }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { entity: 'Etudiant', entityId: s.etudiant.id, action: 'READ' } }),
    ).toBe(lectures.length);
  });
});
