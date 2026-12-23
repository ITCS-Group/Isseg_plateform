import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  DecisionCircuitNotes,
  EtapeCircuitNotes,
  PrismaClient,
  StatutReclamationNotes,
  StatutValidation,
  TypeEpreuve,
} from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { lireConfigCircuitNotes } from '../lot-notes/circuit-notes.config';
import { DecideursCircuitNotesService } from '../lot-notes/decideurs-circuit-notes.service';
import { LotNotesService } from '../lot-notes/lot-notes.service';
import { PresentationNotesService } from '../lot-notes/presentation-notes.service';
import { TransitionsLotNotesService } from '../lot-notes/transitions-lot-notes.service';
import { ReclamationsNotesService } from './reclamations-notes.service';

/**
 * Réclamations après publication (N-05) sur une vraie base : lot publié par le
 * circuit réel (N-03/N-04), périmètres calculés par `PerimetreService`,
 * notifications, audit, historique et contraintes CHECK réels.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const JOUR = 24 * 60 * 60 * 1000;

let prisma: PrismaClient;
let transitions: TransitionsLotNotesService;
let reclamations: ReclamationsNotesService;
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

/** Département, section dirigée par `chefSec`, cours du `titulaire`, un étudiant, un lot en saisie. */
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
    data: { userId: compteEtudiant.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
  });
  const inscription = await prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id },
  });
  const note = await prisma.noteEtudiant.create({
    data: { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 8 },
  });
  const lot = await prisma.lotNotes.create({ data: { coursClasseId: coursClasse.id, anneeId: annee.id } });

  return { titulaire, chefSec, chefDep, dga, dg, departement, etudiant, compteEtudiant, note, lot };
}

type Scenario = Awaited<ReturnType<typeof scenario>>;

const approuver = (version: number) => ({ decision: DecisionCircuitNotes.APPROUVE, version });

/** Fait parcourir tout le circuit au lot puis le publie (Grand Conseil). */
async function publier(s: Scenario) {
  const soumis = await transitions.decider(s.lot.id, approuver(1), s.titulaire);
  expect(soumis.etapeCourante).toBe(EtapeCircuitNotes.PRESENTATION_ETUDIANTS);
  // Présentation aux étudiants (N-02b) : l'étudiant valide, le titulaire transmet.
  const reponse = await prisma.reponsePresentationEtudiant.findFirstOrThrow({
    where: { etudiantId: s.etudiant.id, presentation: { lotId: s.lot.id } },
  });
  await presentations.repondre(reponse.id, { reponse: 'VALIDE' }, s.compteEtudiant);
  let lot = await transitions.decider(s.lot.id, approuver(soumis.version), s.titulaire);
  for (const decideur of [s.chefSec, s.chefSec, s.chefDep, s.dga, s.dg]) {
    lot = await transitions.decider(s.lot.id, approuver(lot.version), decideur);
  }
  expect(lot.etapeCourante).toBe(EtapeCircuitNotes.PUBLIE);
  return lot;
}

async function notifiesDe(reclamationId: string): Promise<string[]> {
  const lignes = await prisma.notification.findMany({
    where: { entity: 'ReclamationNotes', entityId: reclamationId },
    orderBy: { createdAt: 'asc' },
    select: { destinataireId: true },
  });
  return lignes.map((l) => l.destinataireId);
}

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
  reclamations = new ReclamationsNotesService(prisma as never, audit, notifications, decideurs, lots, {
    dureeJours: 15,
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — réclamations après publication (N-05)', () => {
  it('dépôt puis décision : section notifiée, étudiant notifié, historique et audit', async () => {
    const s = await scenario();
    await publier(s);

    const deposee = await reclamations.deposer(
      { lotId: s.lot.id, noteId: s.note.id, motif: 'Copie mal corrigée' },
      s.compteEtudiant,
    );
    expect(deposee).toMatchObject({
      lotId: s.lot.id,
      etudiantId: s.etudiant.id,
      statut: 'DEPOSEE',
      version: 1,
      noteVisee: { noteId: s.note.id, epreuveType: 'EXAMEN', note: 8 },
    });
    expect(deposee.evenements).toHaveLength(1);
    // Instruction par la section : le titulaire n'est pas destinataire.
    expect(await notifiesDe(deposee.id)).toEqual([s.chefSec.id]);

    const decidee = await reclamations.decider(
      deposee.id,
      { decision: 'FONDEE', motif: 'Erreur de report', version: 1 },
      s.chefSec,
    );
    expect(decidee).toMatchObject({ statut: 'FONDEE', version: 2, motifDecision: 'Erreur de report' });
    expect(decidee.decideeLe).toBeInstanceOf(Date);
    expect(decidee.evenements.map((e) => e.statut)).toEqual(['DEPOSEE', 'FONDEE']);
    expect(await notifiesDe(deposee.id)).toEqual([s.chefSec.id, s.compteEtudiant.id]);

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'ReclamationNotes', entityId: deposee.id, action: { in: ['CREATE', 'UPDATE'] } },
      orderBy: { createdAt: 'asc' },
      select: { action: true, utilisateurId: true, details: true },
    });
    expect(audits).toEqual([
      expect.objectContaining({ action: 'CREATE', utilisateurId: s.compteEtudiant.id }),
      expect.objectContaining({ action: 'UPDATE', utilisateurId: s.chefSec.id }),
    ]);
    expect(JSON.stringify(audits)).not.toMatch(/Copie mal corrigée|Erreur de report/);

    // Une décision ne se prend qu'une fois.
    await expect(
      reclamations.decider(deposee.id, { decision: 'NON_FONDEE', motif: 'x', version: 2 }, s.chefSec),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('dépôt refusé : lot non publié, doublon en cours, période close ; nouveau dépôt après décision', async () => {
    const s = await scenario();
    await expect(
      reclamations.deposer({ lotId: s.lot.id, motif: 'Trop tôt' }, s.compteEtudiant),
    ).rejects.toBeInstanceOf(NotFoundException);

    await publier(s);
    const premiere = await reclamations.deposer({ lotId: s.lot.id, motif: 'Première' }, s.compteEtudiant);
    await expect(
      reclamations.deposer({ lotId: s.lot.id, motif: 'Seconde' }, s.compteEtudiant),
    ).rejects.toBeInstanceOf(ConflictException);

    await reclamations.decider(premiere.id, { decision: 'NON_FONDEE', motif: 'Note juste', version: 1 }, s.chefSec);
    await expect(
      reclamations.deposer({ lotId: s.lot.id, motif: 'Seconde' }, s.compteEtudiant),
    ).resolves.toMatchObject({ statut: 'DEPOSEE' });

    await prisma.lotNotes.update({ where: { id: s.lot.id }, data: { publieLe: new Date(Date.now() - 16 * JOUR) } });
    await expect(
      reclamations.deposer({ lotId: s.lot.id, motif: 'Hors délai' }, s.compteEtudiant),
    ).rejects.toThrow(/close/);
    expect(await prisma.reclamationNotes.count()).toBe(2);
  });

  it('dépôts simultanés du même étudiant : une seule réclamation créée', async () => {
    const s = await scenario();
    await publier(s);
    const resultats = await Promise.allSettled([
      reclamations.deposer({ lotId: s.lot.id, motif: 'A' }, s.compteEtudiant),
      reclamations.deposer({ lotId: s.lot.id, motif: 'B' }, s.compteEtudiant),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.reclamationNotes.count()).toBe(1);
  });

  it('note visée d’un autre étudiant → 404 ; autre étudiant ne voit ni ne dépose sur ce lot', async () => {
    const s = await scenario();
    await publier(s);
    const autre = await compte(['ETUDIANT']);
    await prisma.etudiant.create({ data: { userId: autre.id, dateNaissance: new Date(Date.UTC(2001, 0, 1)) } });

    await expect(
      reclamations.deposer({ lotId: s.lot.id, motif: 'x' }, autre),
    ).rejects.toBeInstanceOf(NotFoundException);
    const r = await reclamations.deposer({ lotId: s.lot.id, motif: 'Mienne' }, s.compteEtudiant);
    await expect(reclamations.findOne(r.id, autre)).rejects.toBeInstanceOf(NotFoundException);
    await expect(reclamations.mesReclamations(PAGE, autre)).resolves.toMatchObject({ data: [] });
    await expect(reclamations.mesReclamations(PAGE, s.compteEtudiant)).resolves.toMatchObject({
      meta: { total: 1 },
    });
  });

  it('instruction : section du lot seulement ; titulaire, autre section et ADMIN refusés ; DGA en lecture', async () => {
    const s = await scenario();
    await publier(s);
    const r = await reclamations.deposer({ lotId: s.lot.id, motif: 'À revoir' }, s.compteEtudiant);

    const autreChef = await compte(['CHEF_SECTION']);
    const ficheAutre = await fiche(autreChef.id);
    const autreDep = await prisma.departement.create({ data: { code: uid('D'), nom: 'A', description: 'd' } });
    await prisma.sectionAcademique.create({
      data: { code: uid('S'), libelle: 'Autre', departementId: autreDep.id, chefSectionId: ficheAutre.id },
    });
    const admin = await compte(['ADMIN']);
    const decision = { decision: 'FONDEE' as const, motif: 'm', version: 1 };

    expect((await reclamations.lister(PAGE, s.chefSec)).data.map((x) => x.id)).toEqual([r.id]);
    expect((await reclamations.lister(PAGE, autreChef)).data).toEqual([]);
    expect((await reclamations.lister(PAGE, s.dga)).data.map((x) => x.id)).toEqual([r.id]);
    expect((await reclamations.lister(PAGE, admin)).data).toEqual([]);

    await expect(reclamations.findOne(r.id, s.chefSec)).resolves.toMatchObject({ id: r.id });
    await expect(reclamations.findOne(r.id, s.dga)).resolves.toMatchObject({ id: r.id });
    await expect(reclamations.findOne(r.id, autreChef)).rejects.toBeInstanceOf(NotFoundException);
    await expect(reclamations.findOne(r.id, admin)).rejects.toBeInstanceOf(NotFoundException);

    for (const refuse of [autreChef, s.titulaire, admin, s.dga]) {
      await expect(reclamations.decider(r.id, decision, refuse)).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect((await prisma.reclamationNotes.findUniqueOrThrow({ where: { id: r.id } })).statut).toBe('DEPOSEE');
    // Les lectures abouties sont journalisées ; un refus (404) ou une liste sans périmètre ne l'est pas.
    const lectures = await prisma.auditLog.findMany({
      where: { entity: 'ReclamationNotes', action: 'READ' },
      select: { utilisateurId: true },
    });
    expect(new Set(lectures.map((l) => l.utilisateurId))).toEqual(new Set([s.chefSec.id, s.dga.id]));
  });

  it('état du lot : période, compteurs, clôture une fois le délai écoulé sans réclamation en suspens', async () => {
    const s = await scenario();
    const lot = await publier(s);
    const scolarite = await compte(['SCOLARITE']);

    const ouvert = await reclamations.etatLot(s.lot.id, scolarite);
    expect(ouvert).toMatchObject({ dureeJours: 15, periodeOuverte: true, cloture: false });
    expect(ouvert.echeance.getTime()).toBe(lot.publieLe!.getTime() + 15 * JOUR);
    await expect(reclamations.etatLot(s.lot.id, s.compteEtudiant)).resolves.toMatchObject({
      periodeOuverte: true,
      reclamations: null,
    });

    const r = await reclamations.deposer({ lotId: s.lot.id, motif: 'x' }, s.compteEtudiant);
    await prisma.lotNotes.update({ where: { id: s.lot.id }, data: { publieLe: new Date(Date.now() - 20 * JOUR) } });
    await expect(reclamations.etatLot(s.lot.id, scolarite)).resolves.toMatchObject({
      periodeOuverte: false,
      cloture: false,
      reclamations: { deposees: 1, fondees: 0, nonFondees: 0 },
    });

    // La décision reste possible après l'échéance ; une fois instruite, le lot est clôturé.
    await reclamations.decider(r.id, { decision: 'NON_FONDEE', motif: 'Note juste', version: 1 }, s.chefSec);
    await expect(reclamations.etatLot(s.lot.id, scolarite)).resolves.toMatchObject({
      cloture: true,
      reclamations: { deposees: 0, fondees: 0, nonFondees: 1 },
    });

    // Hors périmètre : 404.
    const autreSecretaire = await compte(['SECRETAIRE_DEPARTEMENT']);
    const autreDep = await prisma.departement.create({ data: { code: uid('D'), nom: 'A', description: 'd' } });
    await fiche(autreSecretaire.id, autreDep.id);
    await expect(reclamations.etatLot(s.lot.id, autreSecretaire)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('contraintes : motif non vide, décision complète si et seulement si la réclamation est décidée', async () => {
    const s = await scenario();
    await publier(s);
    const base = { lotId: s.lot.id, etudiantId: s.etudiant.id };

    await expect(prisma.reclamationNotes.create({ data: { ...base, motif: '   ' } })).rejects.toThrow(
      /ReclamationNotes_motif_non_vide_check/,
    );
    await expect(
      prisma.reclamationNotes.create({
        data: { ...base, motif: 'm', statut: StatutReclamationNotes.FONDEE },
      }),
    ).rejects.toThrow(/ReclamationNotes_decision_coherente_check/);
    await expect(
      prisma.reclamationNotes.create({
        data: { ...base, motif: 'm', decideeLe: new Date(), deciderId: s.chefSec.id, motifDecision: 'd' },
      }),
    ).rejects.toThrow(/ReclamationNotes_decision_coherente_check/);
    await expect(
      prisma.reclamationNotes.create({
        data: {
          ...base,
          motif: 'm',
          statut: StatutReclamationNotes.NON_FONDEE,
          decideeLe: new Date(),
          deciderId: s.chefSec.id,
          motifDecision: ' ',
        },
      }),
    ).rejects.toThrow(/ReclamationNotes_decision_coherente_check/);
  });
});
