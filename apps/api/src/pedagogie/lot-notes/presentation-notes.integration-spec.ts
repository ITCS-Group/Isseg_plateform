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
import { TransitionsLotNotesService } from './transitions-lot-notes.service';

/**
 * Présentation des notes aux étudiants avant la section (N-02b) sur une vraie
 * base : ouverture à la soumission, réponses des étudiants, contestations et
 * leur traitement, conditions de transmission (délai, contestations), absence
 * de réaction tracée, interruption au retour en saisie, périmètre de lecture,
 * contraintes CHECK.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const JOUR_MS = 24 * 60 * 60 * 1000;

let prisma: PrismaClient;
let transitions: TransitionsLotNotesService;
let presentations: PresentationNotesService;
let notes: NoteEtudiantService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[], nom = 'N'): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom, prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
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
 * Section dirigée par `chefSec`, cours du `titulaire`, deux étudiants notés
 * (Bah à 12, Camara à 8), lot en saisie.
 */
async function scenario() {
  const titulaire = await compte(['ENSEIGNANT']);
  const chefSec = await compte(['CHEF_SECTION']);
  const ficheTitulaire = await fiche(titulaire.id);
  const ficheChefSec = await fiche(chefSec.id);

  const departement = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Dép', description: 'd' },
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
  const examen = await prisma.epreuve.create({
    data: { coursClasseId: coursClasse.id, type: TypeEpreuve.EXAMEN },
  });
  const cc = await prisma.epreuve.create({ data: { coursClasseId: coursClasse.id, type: TypeEpreuve.CC } });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
    },
  });

  async function etudiant(nom: string, noteExamen: number) {
    const compteEtudiant = await compte(['ETUDIANT'], nom);
    const fiche = await prisma.etudiant.create({
      data: { userId: compteEtudiant.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
    });
    const inscription = await prisma.inscription.create({
      data: { etudiantId: fiche.id, classeId: classe.id, anneeId: annee.id },
    });
    const note = await prisma.noteEtudiant.create({
      data: { epreuveId: examen.id, inscriptionId: inscription.id, noteBrute: noteExamen },
    });
    await prisma.noteEtudiant.create({
      data: { epreuveId: cc.id, inscriptionId: inscription.id, noteBrute: 10 },
    });
    return { compte: compteEtudiant, id: fiche.id, note };
  }
  const bah = await etudiant('Bah', 12);
  const camara = await etudiant('Camara', 8);

  const lot = await prisma.lotNotes.create({ data: { coursClasseId: coursClasse.id, anneeId: annee.id } });
  return { titulaire, chefSec, departement, lot, bah, camara };
}

const approuver = (version: number) => ({ decision: DecisionCircuitNotes.APPROUVE, version });

async function versionDuLot(lotId: string): Promise<number> {
  return (await prisma.lotNotes.findUniqueOrThrow({ where: { id: lotId } })).version;
}

async function reponseDe(etudiantId: string, numero = 1) {
  return prisma.reponsePresentationEtudiant.findFirstOrThrow({
    where: { etudiantId, presentation: { numero } },
  });
}

/** Avance l'ouverture et l'échéance de la présentation ouverte dans le passé. */
async function expirer(lotId: string) {
  await prisma.presentationLotNotes.updateMany({
    where: { lotId, clotureeLe: null },
    data: { ouverteLe: new Date(Date.now() - 10 * JOUR_MS), echeance: new Date(Date.now() - JOUR_MS) },
  });
}

async function notificationsDe(userId: string) {
  return prisma.notification.findMany({
    where: { destinataireId: userId },
    orderBy: { createdAt: 'asc' },
    select: { titre: true, message: true, lien: true },
  });
}

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const perimetres = new PerimetreService(prisma as never);
  const config = lireConfigCircuitNotes({});
  const decideurs = new DecideursCircuitNotesService(prisma as never, perimetres, config);
  const lots = new LotNotesService(prisma as never, audit, perimetres, decideurs);
  const notifications = new NotificationsService(prisma as never, audit);
  presentations = new PresentationNotesService(prisma as never, audit, notifications, lots, config);
  transitions = new TransitionsLotNotesService(
    prisma as never,
    audit,
    notifications,
    decideurs,
    lots,
    presentations,
  );
  notes = new NoteEtudiantService(prisma as never, audit, perimetres);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — présentation des notes aux étudiants (N-02b)', () => {
  it('soumission : présentation ouverte (une réponse par étudiant), étudiants notifiés, notes verrouillées', async () => {
    const s = await scenario();
    const avant = Date.now();

    const lot = await transitions.decider(s.lot.id, approuver(1), s.titulaire);

    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.PRESENTATION_ETUDIANTS);
    expect(lot.presentation).toMatchObject({
      numero: 1,
      nombreEtudiants: 2,
      nombreValidees: 0,
      nombreContestees: 0,
      clotureeLe: null,
      nombreSansReaction: null,
      transmise: false,
    });
    const delai = lot.presentation!.echeance.getTime() - lot.presentation!.ouverteLe.getTime();
    expect(delai).toBe(7 * JOUR_MS);
    expect(lot.presentation!.ouverteLe.getTime()).toBeGreaterThanOrEqual(avant - 1000);

    const reponses = await prisma.reponsePresentationEtudiant.findMany({
      select: { etudiantId: true, reponse: true },
    });
    expect(reponses).toHaveLength(2);
    expect(reponses.every((r) => r.reponse === 'EN_ATTENTE')).toBe(true);

    for (const e of [s.bah, s.camara]) {
      expect(await notificationsDe(e.compte.id)).toEqual([
        expect.objectContaining({ titre: 'Notes à vérifier', lien: '/etudiant/presentations-notes' }),
      ]);
    }
    // Le titulaire, auteur de la soumission, n'est pas notifié.
    expect(await notificationsDe(s.titulaire.id)).toEqual([]);

    // Les notes restent verrouillées pendant la présentation (N-02).
    await expect(notes.update(s.bah.note.id, { noteBrute: 15 }, s.titulaire)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'LotNotes', entityId: s.lot.id, action: 'UPDATE' },
    });
    expect(audit.details).toMatchObject({
      etapeResultante: 'PRESENTATION_ETUDIANTS',
      presentation: { numero: 1, nombreEtudiants: 2 },
    });
  });

  it('étudiant : voit SES notes du lot, consultation journalisée ; un autre étudiant ne voit pas les siennes', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);

    const page = await presentations.mesPresentations(PAGE, s.bah.compte);
    expect(page.meta.total).toBe(1);
    expect(page.data[0]).toMatchObject({
      lotId: s.lot.id,
      numero: 1,
      reponse: 'EN_ATTENTE',
      notes: [
        { epreuveType: 'CC', note: 10 },
        { epreuveType: 'EXAMEN', note: 12 },
      ],
    });
    expect(
      await prisma.auditLog.count({ where: { entity: 'Etudiant', entityId: s.bah.id, action: 'READ' } }),
    ).toBe(1);

    // Camara ne peut pas répondre à la place de Bah (404, existence non révélée).
    const reponseBah = await reponseDe(s.bah.id);
    await expect(
      presentations.repondre(reponseBah.id, { reponse: 'VALIDE' }, s.camara.compte),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('transmission avant l’échéance : refusée tant qu’un étudiant n’a pas répondu, acceptée dès que tous ont validé', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    await presentations.repondre((await reponseDe(s.bah.id)).id, { reponse: 'VALIDE' }, s.bah.compte);

    await expect(transitions.decider(s.lot.id, approuver(2), s.titulaire)).rejects.toThrow(
      /tous n'ont pas répondu/,
    );
    expect(await versionDuLot(s.lot.id)).toBe(2);

    await presentations.repondre((await reponseDe(s.camara.id)).id, { reponse: 'VALIDE' }, s.camara.compte);
    const lot = await transitions.decider(s.lot.id, approuver(2), s.titulaire);

    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.SECTION);
    expect(lot.presentation).toMatchObject({
      nombreValidees: 2,
      nombreContestees: 0,
      nombreSansReaction: 0,
      transmise: true,
    });
    expect(await notificationsDe(s.chefSec.id)).toHaveLength(1);
  });

  it('réponse unique : une seconde réponse, même simultanée, est refusée', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    const reponse = await reponseDe(s.bah.id);

    const resultats = await Promise.allSettled([
      presentations.repondre(reponse.id, { reponse: 'VALIDE' }, s.bah.compte),
      presentations.repondre(reponse.id, { reponse: 'CONTESTE', motif: 'Erreur' }, s.bah.compte),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await expect(presentations.repondre(reponse.id, { reponse: 'VALIDE' }, s.bah.compte)).rejects.toThrow(
      /déjà répondu/,
    );

    const presentation = await prisma.presentationLotNotes.findFirstOrThrow({ where: { lotId: s.lot.id } });
    expect(presentation.nombreValidees + presentation.nombreContestees).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { entity: 'ReponsePresentationEtudiant', action: 'UPDATE' } }),
    ).toBe(1);
  });

  it('contestation : titulaire notifié, transmission bloquée jusqu’au traitement, absence de réaction tracée', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    const reponseCamara = await reponseDe(s.camara.id);

    await presentations.repondre(
      reponseCamara.id,
      { reponse: 'CONTESTE', motif: 'Ma note de CC est quatorze, pas dix.' },
      s.camara.compte,
    );
    const notifTitulaire = await notificationsDe(s.titulaire.id);
    expect(notifTitulaire).toEqual([
      expect.objectContaining({
        titre: 'Contestation de notes',
        lien: `/pedagogie/lots-notes/${s.lot.id}/presentation`,
      }),
    ]);
    expect(notifTitulaire[0].message).not.toContain('quatorze');
    const audits = await prisma.auditLog.findMany({ where: { entity: 'ReponsePresentationEtudiant' } });
    expect(JSON.stringify(audits)).not.toContain('quatorze');

    // Échéance passée : la contestation non traitée bloque encore la transmission.
    await expirer(s.lot.id);
    await expect(transitions.decider(s.lot.id, approuver(2), s.titulaire)).rejects.toThrow(
      /contestation\(s\) d'étudiant non traitée/,
    );
    // Après l'échéance, plus de réponse possible.
    await expect(
      presentations.repondre((await reponseDe(s.bah.id)).id, { reponse: 'VALIDE' }, s.bah.compte),
    ).rejects.toThrow(/expiré/);

    // Seul le titulaire traite la contestation, une seule fois.
    const autreEnseignant = await compte(['ENSEIGNANT']);
    const traitement = { traitement: 'Vérifié : la note de CC saisie est bien 10/20.' };
    await expect(
      presentations.traiterContestation(s.lot.id, reponseCamara.id, traitement, autreEnseignant),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      presentations.traiterContestation(s.lot.id, (await reponseDe(s.bah.id)).id, traitement, s.titulaire),
    ).rejects.toThrow(/pas une contestation/);
    await presentations.traiterContestation(s.lot.id, reponseCamara.id, traitement, s.titulaire);
    await expect(
      presentations.traiterContestation(s.lot.id, reponseCamara.id, traitement, s.titulaire),
    ).rejects.toBeInstanceOf(ConflictException);

    const vueCamara = await presentations.mesPresentations(PAGE, s.camara.compte);
    expect(vueCamara.data[0]).toMatchObject({ reponse: 'CONTESTE', traitement: traitement.traitement });
    expect(await notificationsDe(s.camara.compte.id)).toContainEqual(
      expect.objectContaining({ titre: 'Contestation traitée' }),
    );

    const lot = await transitions.decider(s.lot.id, approuver(2), s.titulaire);
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.SECTION);
    expect(lot.presentation).toMatchObject({ nombreContestees: 1, nombreValidees: 0, nombreSansReaction: 1 });

    const bah = await reponseDe(s.bah.id);
    expect(bah.reponse).toBe('SANS_REACTION');
    expect(bah.reponduLe).toBeInstanceOf(Date);
    const decision = await prisma.auditLog.findFirstOrThrow({
      where: {
        entity: 'LotNotes',
        entityId: s.lot.id,
        details: { path: ['etapeResultante'], equals: 'SECTION' },
      },
    });
    expect(decision.details).toMatchObject({ presentation: { nombreSansReaction: 1, nombreContestees: 1 } });

    // Présentation close : elle n'apparaît plus côté étudiant.
    expect((await presentations.mesPresentations(PAGE, s.camara.compte)).data).toEqual([]);
  });

  it('renvoi en saisie depuis la présentation : interrompue, notes corrigeables, nouvelle présentation à la resoumission', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    await presentations.repondre(
      (await reponseDe(s.camara.id)).id,
      { reponse: 'CONTESTE', motif: 'Note de CC erronée' },
      s.camara.compte,
    );

    const retour = await transitions.decider(
      s.lot.id,
      { decision: DecisionCircuitNotes.RENVOYE, motif: 'Correction de la note de CC', version: 2 },
      s.titulaire,
    );
    expect(retour.etapeCourante).toBe(EtapeCircuitNotes.SAISIE_ENSEIGNANT);
    expect(retour.presentation).toMatchObject({ numero: 1, transmise: false, nombreSansReaction: 1 });
    expect(retour.presentation!.clotureeLe).toBeInstanceOf(Date);
    // Les réponses en attente ne sont pas converties en absence de réaction.
    expect((await reponseDe(s.bah.id)).reponse).toBe('EN_ATTENTE');
    await expect(
      presentations.repondre((await reponseDe(s.bah.id)).id, { reponse: 'VALIDE' }, s.bah.compte),
    ).rejects.toThrow(/close/);

    await expect(notes.update(s.camara.note.id, { noteBrute: 9 }, s.titulaire)).resolves.toMatchObject({
      noteBrute: 9,
    });

    const resoumis = await transitions.decider(s.lot.id, approuver(3), s.titulaire);
    expect(resoumis.presentation).toMatchObject({ numero: 2, nombreEtudiants: 2, clotureeLe: null });
    const vue = await presentations.mesPresentations(PAGE, s.camara.compte);
    expect(vue.data).toHaveLength(1);
    expect(vue.data[0]).toMatchObject({ numero: 2, reponse: 'EN_ATTENTE' });
    expect(vue.data[0].notes).toContainEqual({ epreuveType: 'EXAMEN', note: 9 });
    expect(await prisma.reponsePresentationEtudiant.count()).toBe(4);
  });

  it('renvoi de la section à la présentation : titulaire notifié, retransmission sans nouvelle présentation', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    await expirer(s.lot.id);
    await transitions.decider(s.lot.id, approuver(2), s.titulaire);

    const renvoye = await transitions.decider(
      s.lot.id,
      { decision: DecisionCircuitNotes.RENVOYE, motif: 'Préciser le barème', version: 3 },
      s.chefSec,
    );
    expect(renvoye.etapeCourante).toBe(EtapeCircuitNotes.PRESENTATION_ETUDIANTS);
    expect(await notificationsDe(s.titulaire.id)).toEqual([
      expect.objectContaining({ titre: expect.any(String) }),
    ]);
    expect((await presentations.mesPresentations(PAGE, s.bah.compte)).data).toEqual([]);

    const retransmis = await transitions.decider(s.lot.id, approuver(4), s.titulaire);
    expect(retransmis.etapeCourante).toBe(EtapeCircuitNotes.SECTION);
    expect(await prisma.presentationLotNotes.count({ where: { lotId: s.lot.id } })).toBe(1);
  });

  it('lot entré au circuit avant N-02b (sans présentation) : transmissible, tracé dans l’audit', async () => {
    const s = await scenario();
    await prisma.lotNotes.update({
      where: { id: s.lot.id },
      data: { etapeCourante: EtapeCircuitNotes.PRESENTATION_ETUDIANTS, version: 2 },
    });

    const lot = await transitions.decider(s.lot.id, approuver(2), s.titulaire);
    expect(lot.etapeCourante).toBe(EtapeCircuitNotes.SECTION);
    expect(lot.presentation).toBeNull();
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'LotNotes', entityId: s.lot.id },
    });
    expect(audit.details).toMatchObject({ presentation: { presentation: null } });
  });

  it('état de la présentation : titulaire, section et DGA ; hors périmètre 404 ; filtre ; lecture journalisée', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    await presentations.repondre(
      (await reponseDe(s.camara.id)).id,
      { reponse: 'CONTESTE', motif: 'Erreur de report' },
      s.camara.compte,
    );

    const etat = await presentations.etat(s.lot.id, PAGE, s.titulaire);
    expect(etat.lot.presentation).toMatchObject({ numero: 1, nombreContestees: 1 });
    expect(etat.data.map((r) => [r.nom, r.reponse, r.motif])).toEqual([
      ['Bah', 'EN_ATTENTE', null],
      ['Camara', 'CONTESTE', 'Erreur de report'],
    ]);
    expect(etat.data[0]).not.toHaveProperty('notes');

    const filtre = await presentations.etat(s.lot.id, { ...PAGE, reponse: 'CONTESTE' }, s.chefSec);
    expect(filtre.meta.total).toBe(1);
    const dga = await compte(['DGA_ETUDES']);
    await expect(presentations.etat(s.lot.id, PAGE, dga)).resolves.toMatchObject({ meta: { total: 2 } });

    const autreEnseignant = await compte(['ENSEIGNANT']);
    await expect(presentations.etat(s.lot.id, PAGE, autreEnseignant)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    const autreChef = await compte(['CHEF_SECTION']);
    const ficheAutre = await fiche(autreChef.id);
    await prisma.sectionAcademique.create({
      data: {
        code: uid('S'),
        libelle: 'Autre',
        departementId: s.departement.id,
        chefSectionId: ficheAutre.id,
      },
    });
    await expect(presentations.etat(s.lot.id, PAGE, autreChef)).rejects.toBeInstanceOf(NotFoundException);

    expect(
      await prisma.auditLog.count({ where: { entity: 'LotNotes', entityId: s.lot.id, action: 'READ' } }),
    ).toBe(3);
  });

  it('contraintes de cohérence en base', async () => {
    const s = await scenario();
    await transitions.decider(s.lot.id, approuver(1), s.titulaire);
    const presentation = await prisma.presentationLotNotes.findFirstOrThrow({ where: { lotId: s.lot.id } });
    const reponse = await reponseDe(s.bah.id);

    await expect(
      prisma.reponsePresentationEtudiant.update({
        where: { id: reponse.id },
        data: { reponse: 'CONTESTE', reponduLe: new Date() },
      }),
    ).rejects.toThrow(/ReponsePresentationEtudiant_coherence_check/);
    await expect(
      prisma.reponsePresentationEtudiant.update({ where: { id: reponse.id }, data: { reponse: 'VALIDE' } }),
    ).rejects.toThrow(/ReponsePresentationEtudiant_coherence_check/);
    await expect(
      prisma.reponsePresentationEtudiant.update({
        where: { id: reponse.id },
        data: { traiteeLe: new Date(), traitement: 'x' },
      }),
    ).rejects.toThrow(/ReponsePresentationEtudiant_coherence_check/);
    await expect(
      prisma.presentationLotNotes.update({ where: { id: presentation.id }, data: { transmise: true } }),
    ).rejects.toThrow(/PresentationLotNotes_coherence_check/);
    await expect(
      prisma.presentationLotNotes.update({ where: { id: presentation.id }, data: { nombreValidees: 3 } }),
    ).rejects.toThrow(/PresentationLotNotes_coherence_check/);
    await expect(
      prisma.reponsePresentationEtudiant.create({
        data: { presentationId: presentation.id, etudiantId: s.bah.id },
      }),
    ).rejects.toThrow(/Unique constraint/);
  });
});
