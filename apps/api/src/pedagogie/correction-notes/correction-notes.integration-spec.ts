import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  DecisionCircuitNotes,
  EtapeCircuitNotes,
  PrismaClient,
  StatutCorrectionNotes,
  StatutValidation,
  TypeEpreuve,
} from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { NoteEtudiantService } from '../note-etudiant/note-etudiant.service';
import { lireConfigCircuitNotes } from '../lot-notes/circuit-notes.config';
import { DecideursCircuitNotesService } from '../lot-notes/decideurs-circuit-notes.service';
import { LotNotesService } from '../lot-notes/lot-notes.service';
import { PresentationNotesService } from '../lot-notes/presentation-notes.service';
import { PublicationNotesService } from '../lot-notes/publication-notes.service';
import { TransitionsLotNotesService } from '../lot-notes/transitions-lot-notes.service';
import { lireConfigCorrectionNotes } from './correction-notes.config';
import { CorrectionNotesService } from './correction-notes.service';
import { HabilitationsCorrectionNotesService } from './habilitations-correction-notes.service';

/**
 * Correction des notes après publication (N-06) sur une vraie base : lot
 * publié par le vrai circuit (N-03/N-04), habilitations et périmètres réels,
 * contraintes CHECK de la migration, verrou optimiste, compare-and-set des
 * notes, historique, preuve de communication, audit et notifications.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let transitions: TransitionsLotNotesService;
let presentations: PresentationNotesService;
let notes: NoteEtudiantService;
let publication: PublicationNotesService;
let corrections: CorrectionNotesService;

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
 * Département, section (chef de section), filière, cours du titulaire, deux
 * étudiants notés (12 et 9) ; le lot est publié par le vrai circuit.
 */
async function lotPublie() {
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

  async function etudiantNote(valeur: number) {
    const compteEtudiant = await compte(['ETUDIANT']);
    const etudiant = await prisma.etudiant.create({
      data: { userId: compteEtudiant.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
    });
    const inscription = await prisma.inscription.create({
      data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id },
    });
    const note = await prisma.noteEtudiant.create({
      data: { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: valeur },
    });
    return { compte: compteEtudiant, etudiant, note };
  }
  const e1 = await etudiantNote(12);
  const e2 = await etudiantNote(9);

  const lotCree = await prisma.lotNotes.create({
    data: { coursClasseId: coursClasse.id, anneeId: annee.id },
  });
  const approuver = (version: number) => ({ decision: DecisionCircuitNotes.APPROUVE, version });
  const soumis = await transitions.decider(lotCree.id, approuver(1), titulaire);
  // Présentation aux étudiants (N-02b) : chacun valide, puis le titulaire transmet.
  for (const e of [e1, e2]) {
    const reponse = await prisma.reponsePresentationEtudiant.findFirstOrThrow({
      where: { etudiantId: e.etudiant.id, presentation: { lotId: lotCree.id } },
    });
    await presentations.repondre(reponse.id, { reponse: 'VALIDE' }, e.compte);
  }
  let lot = await transitions.decider(lotCree.id, approuver(soumis.version), titulaire);
  for (const decideur of [chefSec, chefSec, chefDep, dga, dg]) {
    lot = await transitions.decider(lotCree.id, approuver(lot.version), decideur);
  }
  expect(lot.etapeCourante).toBe(EtapeCircuitNotes.PUBLIE);

  return { titulaire, chefSec, chefDep, dga, dg, departement, lot, e1, e2, coursClasse, annee, epreuve };
}

type Scenario = Awaited<ReturnType<typeof lotPublie>>;

function demandeSur(s: Scenario, lignes: Array<[string, number]>, motif = 'Erreur de report') {
  return {
    lotId: s.lot.id,
    motif,
    lignes: lignes.map(([noteEtudiantId, nouvelleValeur]) => ({ noteEtudiantId, nouvelleValeur })),
  };
}

const APPROUVER = { decision: StatutCorrectionNotes.APPROUVEE, version: 1 } as const;

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const perimetres = new PerimetreService(prisma as never);
  const decideurs = new DecideursCircuitNotesService(prisma as never, perimetres, lireConfigCircuitNotes({}));
  const lots = new LotNotesService(prisma as never, audit, perimetres, decideurs);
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
  corrections = new CorrectionNotesService(
    prisma as never,
    audit,
    notifications,
    new HabilitationsCorrectionNotesService(perimetres, lireConfigCorrectionNotes({})),
    decideurs,
    lots,
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — correction des notes après publication (N-06)', () => {
  it('réclamation fondée citée : contrôlée à la demande, soldée (CORRIGEE) à l’approbation', async () => {
    const s = await lotPublie();
    const reclamation = (statut: 'DEPOSEE' | 'FONDEE') =>
      prisma.reclamationNotes.create({
        data: {
          lotId: s.lot.id,
          etudiantId: s.e1.etudiant.id,
          noteId: s.e1.note.id,
          motif: 'Copie mal reportée',
          statut,
          ...(statut === 'FONDEE'
            ? { decideeLe: new Date(), deciderId: s.chefSec.id, motifDecision: 'Erreur de report' }
            : {}),
        },
      });
    const deposee = await reclamation('DEPOSEE');
    await expect(
      corrections.demander({ ...demandeSur(s, [[s.e1.note.id, 14]]), reclamationId: deposee.id }, s.titulaire),
    ).rejects.toBeInstanceOf(ConflictException);

    const fondee = await reclamation('FONDEE');
    const demande = await corrections.demander(
      { ...demandeSur(s, [[s.e1.note.id, 14]]), reclamationId: fondee.id },
      s.titulaire,
    );
    expect(demande.reclamationId).toBe(fondee.id);
    // Une seconde demande en attente ne peut pas citer la même réclamation.
    await expect(
      corrections.demander({ ...demandeSur(s, [[s.e2.note.id, 10]]), reclamationId: fondee.id }, s.titulaire),
    ).rejects.toThrow('cite déjà cette réclamation');

    await corrections.decider(demande.id, APPROUVER, s.dg);

    const soldee = await prisma.reclamationNotes.findUniqueOrThrow({
      where: { id: fondee.id },
      include: { evenements: true },
    });
    // Statut soldé ; la décision de la section reste renseignée.
    expect(soldee).toMatchObject({ statut: 'CORRIGEE', version: 2, deciderId: s.chefSec.id });
    expect(soldee.evenements).toEqual([
      expect.objectContaining({ statut: 'CORRIGEE', acteurId: s.dg.id }),
    ]);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'ReclamationNotes', entityId: fondee.id, action: 'UPDATE', utilisateurId: s.dg.id },
      }),
    ).toBe(1);

    // Déjà soldée : elle ne peut plus être citée.
    await expect(
      corrections.demander({ ...demandeSur(s, [[s.e1.note.id, 15]]), reclamationId: fondee.id }, s.titulaire),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('parcours complet : demande, approbation, notes rectifiées, historique, preuve, audit, notifications', async () => {
    const s = await lotPublie();
    const scolarite = await compte(['SCOLARITE']);

    // L'étudiant 1 a consulté ses résultats : sa preuve est datée.
    await publication.resultatsEtudiant(PAGE, s.e1.compte);
    const avant = await prisma.communicationNotesEtudiant.findFirstOrThrow({
      where: { lotId: s.lot.id, etudiantId: s.e1.etudiant.id },
    });
    expect(avant.consulteLe).toBeInstanceOf(Date);

    const demande = await corrections.demander(demandeSur(s, [[s.e1.note.id, 14.5]]), s.titulaire);
    expect(demande).toMatchObject({
      statut: 'EN_ATTENTE',
      version: 1,
      reclamationId: null,
      lignes: [{ noteEtudiantId: s.e1.note.id, ancienneValeur: 12, nouvelleValeur: 14.5 }],
    });
    // Rien ne change avant la décision.
    expect(
      Number((await prisma.noteEtudiant.findUniqueOrThrow({ where: { id: s.e1.note.id } })).noteBrute),
    ).toBe(12);
    expect(
      await prisma.notification.findMany({
        where: { entity: 'CorrectionNotes', entityId: demande.id },
        select: { destinataireId: true },
      }),
    ).toEqual([{ destinataireId: s.dg.id }]);
    expect((await corrections.findADecider(PAGE, s.dg)).data.map((c) => c.id)).toEqual([demande.id]);

    const decidee = await corrections.decider(demande.id, APPROUVER, s.dg);

    expect(decidee).toMatchObject({
      statut: 'APPROUVEE',
      version: 2,
      decideurId: s.dg.id,
      numeroRectificatif: 1,
      motifDecision: null,
    });
    expect(decidee.decideLe).toBeInstanceOf(Date);
    const note = await prisma.noteEtudiant.findUniqueOrThrow({ where: { id: s.e1.note.id } });
    expect(Number(note.noteBrute)).toBe(14.5);
    expect(
      Number((await prisma.noteEtudiant.findUniqueOrThrow({ where: { id: s.e2.note.id } })).noteBrute),
    ).toBe(9);
    expect((await prisma.lotNotes.findUniqueOrThrow({ where: { id: s.lot.id } })).versionRectificative).toBe(
      1,
    );

    const historique = await prisma.noteEtudiantHistory.findMany({ where: { noteEtudiantId: s.e1.note.id } });
    expect(historique).toHaveLength(1);
    expect(historique[0]).toMatchObject({ modifieParId: s.titulaire.id });
    expect(Number(historique[0].ancienneValeur)).toBe(12);
    expect(Number(historique[0].nouvelleValeur)).toBe(14.5);
    expect(historique[0].motif).toContain('Version rectificative n° 1');

    // Preuve de communication remise à zéro pour l'étudiant concerné seulement.
    const apres = await prisma.communicationNotesEtudiant.findFirstOrThrow({
      where: { lotId: s.lot.id, etudiantId: s.e1.etudiant.id },
    });
    expect(apres.consulteLe).toBeNull();
    expect(apres.misADispositionLe.getTime()).toBeGreaterThan(avant.misADispositionLe.getTime());
    const autre = await prisma.communicationNotesEtudiant.findFirstOrThrow({
      where: { lotId: s.lot.id, etudiantId: s.e2.etudiant.id },
    });
    expect(autre.misADispositionLe.getTime()).toBe(avant.misADispositionLe.getTime());
    const auditCommunication = await prisma.auditLog.findFirstOrThrow({
      where: {
        entity: 'CommunicationNotesEtudiant',
        entityId: apres.id,
        action: 'UPDATE',
        utilisateurId: s.dg.id,
      },
    });
    expect(auditCommunication.details).toMatchObject({
      motif: 'version rectificative',
      ancienneConsultation: avant.consulteLe!.toISOString(),
    });

    // La prochaine lecture de l'étudiant re-date la consultation et montre la version rectifiée.
    const resultats = await publication.resultatsEtudiant(PAGE, s.e1.compte);
    expect(resultats.data[0].notes).toEqual([expect.objectContaining({ note: 14.5 })]);
    expect(resultats.data[0].consulteLe).toBeInstanceOf(Date);

    // Le dépôt reflète la version rectifiée.
    const depot = await publication.depot(s.lot.id, PAGE, scolarite);
    expect(depot.lot.versionRectificative).toBe(1);
    const ligneE1 = depot.data.find((l) => l.etudiantId === s.e1.etudiant.id);
    expect(ligneE1?.notes).toEqual([expect.objectContaining({ note: 14.5 })]);

    // Audit : création, décision, lot rectifié.
    expect(
      await prisma.auditLog.count({
        where: { entity: 'CorrectionNotes', entityId: demande.id, action: 'CREATE' },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'CorrectionNotes', entityId: demande.id, action: 'UPDATE' },
      }),
    ).toBe(1);
    const auditsLot = await prisma.auditLog.findMany({
      where: { entity: 'LotNotes', entityId: s.lot.id, action: 'UPDATE', utilisateurId: s.dg.id },
      select: { details: true },
    });
    expect(auditsLot.map((a) => a.details)).toContainEqual({
      correctionId: demande.id,
      versionRectificative: 1,
      nombreNotes: 1,
    });

    // Notifications : demandeur, étudiant concerné, destinataires du dépôt (hors titulaire).
    const notifiesDecision = await prisma.notification.findMany({
      where: {
        titre: { in: ['Correction de notes approuvée', 'Notes rectifiées', 'Dépôt de notes rectifié'] },
      },
      select: { destinataireId: true, titre: true },
    });
    expect(notifiesDecision).toContainEqual({
      destinataireId: s.titulaire.id,
      titre: 'Correction de notes approuvée',
    });
    expect(notifiesDecision).toContainEqual({ destinataireId: s.e1.compte.id, titre: 'Notes rectifiées' });
    expect(notifiesDecision).not.toContainEqual(expect.objectContaining({ destinataireId: s.e2.compte.id }));
    expect(notifiesDecision).toContainEqual({
      destinataireId: scolarite.id,
      titre: 'Dépôt de notes rectifié',
    });

    // La demande ne figure plus parmi celles à décider ; l'historique du lot la montre.
    expect((await corrections.findADecider(PAGE, s.dg)).data).toEqual([]);
    const historiqueLot = await corrections.findByLot({ lotId: s.lot.id, ...PAGE }, s.chefDep);
    expect(historiqueLot.data.map((c) => c.id)).toEqual([demande.id]);

    // Une seconde correction prend le numéro suivant.
    const seconde = await corrections.demander(demandeSur(s, [[s.e2.note.id, 10]]), s.chefSec);
    await expect(corrections.decider(seconde.id, APPROUVER, s.dg)).resolves.toMatchObject({
      numeroRectificatif: 2,
    });
  });

  it('refus motivé : aucune note ni preuve modifiée, numéro rectificatif non consommé', async () => {
    const s = await lotPublie();
    const demande = await corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), s.titulaire);

    const refusee = await corrections.decider(
      demande.id,
      { decision: StatutCorrectionNotes.REFUSEE, version: 1, motif: 'Copie non retrouvée' },
      s.dg,
    );

    expect(refusee).toMatchObject({
      statut: 'REFUSEE',
      motifDecision: 'Copie non retrouvée',
      numeroRectificatif: null,
    });
    expect(
      Number((await prisma.noteEtudiant.findUniqueOrThrow({ where: { id: s.e1.note.id } })).noteBrute),
    ).toBe(12);
    expect(await prisma.noteEtudiantHistory.count()).toBe(0);
    expect((await prisma.lotNotes.findUniqueOrThrow({ where: { id: s.lot.id } })).versionRectificative).toBe(
      0,
    );
    // Une nouvelle demande sur la même note est de nouveau possible.
    await expect(
      corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), s.titulaire),
    ).resolves.toMatchObject({
      statut: 'EN_ATTENTE',
    });
  });

  it('lot non publié : aucune correction possible, la saisie directe reste la seule voie', async () => {
    const s = await lotPublie();
    const brouillon = await prisma.lotNotes.create({
      data: { coursClasseId: s.coursClasse.id, anneeId: s.annee.id, session: 'RATTRAPAGE' },
    });
    await expect(
      corrections.demander({ ...demandeSur(s, [[s.e1.note.id, 15]]), lotId: brouillon.id }, s.titulaire),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('le verrou N-02 reste entier : la saisie directe est refusée sur un lot publié', async () => {
    const s = await lotPublie();
    await expect(notes.update(s.e1.note.id, { noteBrute: 18 }, s.titulaire)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('habilitations : autre enseignant 403, demandeur et titulaire ne décident pas, ADMIN sans passe-droit', async () => {
    const s = await lotPublie();
    const autreEnseignant = await compte(['ENSEIGNANT']);
    const admin = await compte(['ADMIN']);
    const titulaireDg = { id: s.titulaire.id, roles: ['ENSEIGNANT', 'DIRECTEUR_GENERAL'] };

    await expect(
      corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), autreEnseignant),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), admin)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    const demande = await corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), s.chefSec);
    const chefSecDg = { id: s.chefSec.id, roles: ['CHEF_SECTION', 'DIRECTEUR_GENERAL'] };
    await expect(corrections.decider(demande.id, APPROUVER, chefSecDg)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(corrections.decider(demande.id, APPROUVER, titulaireDg)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(corrections.decider(demande.id, APPROUVER, admin)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect((await corrections.findADecider(PAGE, titulaireDg)).data).toEqual([]);
  });

  it('demande obsolète : la note a changé depuis la demande, 409 et rien n’est appliqué', async () => {
    const s = await lotPublie();
    const demande = await corrections.demander(
      demandeSur(s, [
        [s.e1.note.id, 15],
        [s.e2.note.id, 11],
      ]),
      s.titulaire,
    );
    // Modification hors circuit simulée (accès direct à la base).
    await prisma.noteEtudiant.update({ where: { id: s.e2.note.id }, data: { noteBrute: 10 } });

    await expect(corrections.decider(demande.id, APPROUVER, s.dg)).rejects.toThrow(/obsolète/);

    expect(
      Number((await prisma.noteEtudiant.findUniqueOrThrow({ where: { id: s.e1.note.id } })).noteBrute),
    ).toBe(12);
    const relue = await prisma.correctionNotes.findUniqueOrThrow({ where: { id: demande.id } });
    expect(relue).toMatchObject({ statut: 'EN_ATTENTE', version: 1, numeroRectificatif: null });
    expect((await prisma.lotNotes.findUniqueOrThrow({ where: { id: s.lot.id } })).versionRectificative).toBe(
      0,
    );
    expect(await prisma.noteEtudiantHistory.count()).toBe(0);
  });

  it('verrou optimiste et doublons : version périmée, déjà décidée, note déjà en attente', async () => {
    const s = await lotPublie();
    const demande = await corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), s.titulaire);

    await expect(corrections.demander(demandeSur(s, [[s.e1.note.id, 16]]), s.chefSec)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(corrections.decider(demande.id, { ...APPROUVER, version: 2 }, s.dg)).rejects.toBeInstanceOf(
      ConflictException,
    );

    // Deux décisions concurrentes : une seule l'emporte.
    const autreDg = await compte(['DIRECTEUR_GENERAL']);
    const issues = await Promise.allSettled([
      corrections.decider(demande.id, APPROUVER, s.dg),
      corrections.decider(demande.id, APPROUVER, autreDg),
    ]);
    expect(issues.filter((i) => i.status === 'fulfilled')).toHaveLength(1);
    expect(issues.filter((i) => i.status === 'rejected')).toHaveLength(1);
    expect((await prisma.lotNotes.findUniqueOrThrow({ where: { id: s.lot.id } })).versionRectificative).toBe(
      1,
    );
    expect(await prisma.noteEtudiantHistory.count()).toBe(1);
  });

  it('lectures : historique dans le périmètre du dépôt, détail refusé hors périmètre, consultations auditées', async () => {
    const s = await lotPublie();
    const secretaire = await compte(['SECRETAIRE_DEPARTEMENT']);
    await fiche(secretaire.id, s.departement.id);
    const autreSecretaire = await compte(['SECRETAIRE_DEPARTEMENT']);
    const autreDep = await prisma.departement.create({
      data: { code: uid('D'), nom: 'Autre', description: 'd' },
    });
    await fiche(autreSecretaire.id, autreDep.id);
    const demande = await corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), s.titulaire);

    await expect(corrections.findByLot({ lotId: s.lot.id, ...PAGE }, secretaire)).resolves.toMatchObject({
      meta: { total: 1 },
    });
    await expect(corrections.findByLot({ lotId: s.lot.id, ...PAGE }, autreSecretaire)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(corrections.findOne(demande.id, secretaire)).resolves.toMatchObject({ id: demande.id });
    await expect(corrections.findOne(demande.id, autreSecretaire)).rejects.toBeInstanceOf(NotFoundException);
    await expect(corrections.findOne(demande.id, s.dg)).resolves.toMatchObject({ id: demande.id });

    expect(
      await prisma.auditLog.count({
        where: { entity: 'LotNotes', entityId: s.lot.id, action: 'READ', utilisateurId: secretaire.id },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'CorrectionNotes', entityId: demande.id, action: 'READ' },
      }),
    ).toBe(2);
  });

  it('contraintes CHECK : décision cohérente, décideur distinct, valeurs, version rectificative', async () => {
    const s = await lotPublie();
    const demande = await corrections.demander(demandeSur(s, [[s.e1.note.id, 15]]), s.titulaire);

    await expect(
      prisma.correctionNotes.update({ where: { id: demande.id }, data: { statut: 'APPROUVEE' } }),
    ).rejects.toThrow(/CorrectionNotes_decision_coherente_check/);
    await expect(
      prisma.correctionNotes.update({
        where: { id: demande.id },
        data: { statut: 'REFUSEE', decideurId: s.dg.id, decideLe: new Date(), motifDecision: ' ' },
      }),
    ).rejects.toThrow(/CorrectionNotes_decision_coherente_check/);
    await expect(
      prisma.correctionNotes.update({
        where: { id: demande.id },
        data: { statut: 'REFUSEE', decideurId: s.titulaire.id, decideLe: new Date(), motifDecision: 'x' },
      }),
    ).rejects.toThrow(/CorrectionNotes_decideur_distinct_check/);
    await expect(
      prisma.correctionNotes.create({ data: { lotId: s.lot.id, demandeurId: s.titulaire.id, motif: '  ' } }),
    ).rejects.toThrow(/CorrectionNotes_motif_non_vide_check/);
    await expect(
      prisma.ligneCorrectionNotes.create({
        data: {
          correctionId: demande.id,
          noteEtudiantId: s.e2.note.id,
          ancienneValeur: 9,
          nouvelleValeur: 9,
        },
      }),
    ).rejects.toThrow(/LigneCorrectionNotes_valeurs_check/);
    await expect(
      prisma.lotNotes.update({ where: { id: s.lot.id }, data: { versionRectificative: -1 } }),
    ).rejects.toThrow(/LotNotes_versionRectificative_check/);
  });
});
