import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DecisionEtapeCircuit, PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { CONFIG_REGULARITE_TEST } from '../../../test/regularite-test';
import { lireConfigCircuits } from '../../circuits/circuits.config';
import { CircuitsService } from '../../circuits/circuits.service';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { StorageService } from '../../storage/storage.service';
import { RegularityService } from '../regularity/regularity.service';
import { lireConfigConges } from './conges.config';
import { CongesService } from './conges.service';

/**
 * Congés académiques (S-06) sur une vraie base : constitution, pièces,
 * soumission et circuit CONGE_ACADEMIQUE (C-04), issue appliquée à la
 * demande, notifications, régularité, contraintes en base.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const JOUR_MS = 24 * 60 * 60 * 1000;
const jour = (decalage: number) => new Date(Date.now() + decalage * JOUR_MS).toISOString().slice(0, 10);

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let circuits: CircuitsService;
let conges: CongesService;
let regleAcces:
  ((u: { id: string; roles: string[] }, f: { id: string; entityId: string | null }) => unknown) | null;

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

/** Étudiant inscrit (inscription active) avec son compte. */
async function etudiantInscrit(nom = 'Camara') {
  const user = await compte(['ETUDIANT'], nom);
  const matricule = uid('ISSEG');
  const etudiant = await prisma.etudiant.create({
    data: { userId: user.id, matriculeUnique: matricule, dateNaissance: new Date(Date.UTC(2003, 0, 1)) },
  });
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Filière' } });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'L2', niveau: 'L2', filiereId: filiere.id },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 7, 31)),
      estActive: true,
    },
  });
  await prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id, estActive: true },
  });
  return { user, etudiant, matricule, annee, classe };
}

function service(env: Record<string, string> = {}) {
  circuits = new CircuitsService(prisma as never, audit, notifications, lireConfigCircuits(env));
  const storage = {
    enregistrerRegleAcces: (_e: string, r: typeof regleAcces) => {
      regleAcces = r;
    },
  } as unknown as StorageService;
  const s = new CongesService(
    prisma as never,
    audit,
    storage,
    notifications,
    circuits,
    lireConfigConges(env),
  );
  s.onModuleInit();
  return s;
}

async function piece(congeId: string, deposeParId: string, entity = 'CongeAcademique') {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'certificat.pdf',
      typeMime: 'application/pdf',
      taille: 10,
      sha256: 'a'.repeat(64),
      deposeParId,
      entity,
      entityId: congeId,
    },
  });
}

const demande = (matricule: string, over: Record<string, string> = {}) => ({
  matricule,
  motif: 'MALADIE',
  justification: 'Hospitalisation prolongée',
  dateDebut: jour(-10),
  dateFin: jour(170),
  ...over,
});

/** Brouillon complété d'une pièce puis soumis. */
async function soumise(scol: Compte, matricule: string, over: Record<string, string> = {}) {
  const c = await conges.creer(demande(matricule, over), scol);
  const f = await piece(c.id, scol.id);
  await conges.ajouterPiece(c.id, { fichierId: f.id }, scol);
  return conges.soumettre(c.id, { version: c.version }, scol);
}

async function decider(
  instanceId: string,
  qui: Compte,
  decision: DecisionEtapeCircuit,
  commentaire?: string,
) {
  const { version } = await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: instanceId } });
  return circuits.decider(instanceId, { version, decision, commentaire }, qui);
}

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  regleAcces = null;
  conges = service();
});

describe('Congés académiques — constitution (S-06)', () => {
  it('brouillon : demande en cours réservée, durée calculée, audit CREATE', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiantInscrit();
    const c = await conges.creer(
      demande(e.matricule, { dateDebut: '2027-01-15', dateFin: '2027-07-14' }),
      scol,
    );
    expect(c).toMatchObject({
      statut: 'BROUILLON',
      anneeId: e.annee.id,
      dureeJours: 181,
      etudiant: { id: e.etudiant.id, matricule: e.matricule, nom: 'Camara' },
      pieces: [],
      circuit: null,
      version: 1,
    });
    const ligne = await prisma.congeAcademique.findUniqueOrThrow({ where: { id: c.id } });
    expect(ligne.etudiantEnCoursId).toBe(e.etudiant.id);
    expect(await prisma.auditLog.count({ where: { entity: 'CongeAcademique', entityId: c.id } })).toBe(1);
  });

  it('refus : matricule inconnu (404), sans inscription active (422), motif inconnu (400), dates (400, 422)', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiantInscrit();
    await expect(conges.creer(demande('INCONNU'), scol)).rejects.toBeInstanceOf(NotFoundException);
    await prisma.inscription.updateMany({ where: { etudiantId: e.etudiant.id }, data: { estActive: false } });
    await expect(conges.creer(demande(e.matricule), scol)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await prisma.inscription.updateMany({ where: { etudiantId: e.etudiant.id }, data: { estActive: true } });
    await expect(conges.creer(demande(e.matricule, { motif: 'CONVENANCE' }), scol)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      conges.creer(demande(e.matricule, { dateDebut: '2027-02-01', dateFin: '2027-01-31' }), scol),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      conges.creer(demande(e.matricule, { dateDebut: '2027-01-01', dateFin: '2028-01-01' }), scol),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(await prisma.congeAcademique.count()).toBe(0);
  });

  it('une seule demande en cours par étudiant, même sous concurrence', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiantInscrit();
    const resultats = await Promise.allSettled([
      conges.creer(demande(e.matricule), scol),
      conges.creer(demande(e.matricule), scol),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const echec = resultats.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(echec.reason).toBeInstanceOf(ConflictException);
    expect(await prisma.congeAcademique.count()).toBe(1);
  });

  it('modification d’un brouillon avec verrou optimiste ; pièce déposée pour un autre objet refusée', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiantInscrit();
    const c = await conges.creer(demande(e.matricule), scol);
    const m = await conges.modifier(c.id, { version: 1, motif: 'ACCIDENT', dateFin: jour(30) }, scol);
    expect(m).toMatchObject({ motif: 'ACCIDENT', dateFin: jour(30), version: 2 });
    await expect(conges.modifier(c.id, { version: 1, motif: 'VOYAGE' }, scol)).rejects.toBeInstanceOf(
      ConflictException,
    );
    const ailleurs = await piece(e.etudiant.id, scol.id, 'DossierInscription');
    await expect(conges.ajouterPiece(c.id, { fichierId: ailleurs.id }, scol)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const autre = await compte(['SCOLARITE']);
    const sienne = await piece(c.id, scol.id);
    await expect(conges.ajouterPiece(c.id, { fichierId: sienne.id }, autre)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('Congés académiques — instruction par le circuit (S-06 / C-04)', () => {
  it('soumission sans pièce refusée (422), puis circuit lancé et Scolarité notifiée', async () => {
    const scol = await compte(['SCOLARITE'], 'Agent');
    const scol2 = await compte(['SCOLARITE'], 'Collegue');
    const e = await etudiantInscrit();
    const c = await conges.creer(demande(e.matricule), scol);
    await expect(conges.soumettre(c.id, { version: 1 }, scol)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const f = await piece(c.id, scol.id);
    await conges.ajouterPiece(c.id, { fichierId: f.id }, scol);
    const s = await conges.soumettre(c.id, { version: 1 }, scol);
    expect(s).toMatchObject({ statut: 'EN_INSTRUCTION', version: 2 });
    expect(s.circuit).toMatchObject({ statut: 'EN_COURS', etapeEnCours: 'AVIS_SCOLARITE' });
    expect(s.pieces).toHaveLength(1);
    const instance = await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: s.instanceCircuitId! } });
    expect(instance).toMatchObject({
      circuit: 'CONGE_ACADEMIQUE',
      entity: 'CongeAcademique',
      entityId: c.id,
    });
    expect(instance.objet).toContain(e.matricule);
    expect(
      await prisma.notification.count({ where: { destinataireId: scol2.id, entityId: instance.id } }),
    ).toBe(1);
  });

  it('accordé : décision du DG appliquée, étudiant notifié, étudiant irrégulier pendant le congé', async () => {
    const scol = await compte(['SCOLARITE']);
    const dg = await compte(['DIRECTEUR_GENERAL']);
    const e = await etudiantInscrit();
    const s = await soumise(scol, e.matricule);
    const instanceId = s.instanceCircuitId!;

    await decider(instanceId, scol, DecisionEtapeCircuit.FAVORABLE);
    await expect(decider(instanceId, scol, DecisionEtapeCircuit.ACCORDE)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await decider(instanceId, dg, DecisionEtapeCircuit.ACCORDE, 'Certificat médical probant');

    const accorde = await conges.detail(s.id, scol);
    expect(accorde).toMatchObject({
      statut: 'ACCORDE',
      decideParId: dg.id,
      commentaireDecision: 'Certificat médical probant',
      circuit: { statut: 'TERMINE', etapeEnCours: null },
    });
    const ligne = await prisma.congeAcademique.findUniqueOrThrow({ where: { id: s.id } });
    expect(ligne.etudiantEnCoursId).toBeNull();
    const [notif] = await prisma.notification.findMany({
      where: { destinataireId: e.user.id, entityId: s.id },
    });
    expect(notif).toMatchObject({ titre: 'Congé académique accordé', lien: `/etudiant/conges/${s.id}` });
    // L'agent qui a saisi la demande garde le lien de l'espace Scolarité.
    const agent = await prisma.notification.findMany({ where: { destinataireId: scol.id, entityId: s.id } });
    expect(agent.map((n) => n.lien)).toEqual([`/scolarite/conges/${s.id}`]);

    const regularite = new RegularityService(prisma as never, audit, {
      ...CONFIG_REGULARITE_TEST,
      regulariteExigePreuvePaiement: false,
    });
    expect(await regularite.checkRegularity(e.matricule)).toEqual({
      isRegular: false,
      reason: `Congé académique en cours jusqu'au ${jour(170)}.`,
    });
    const sansConge = new RegularityService(prisma as never, audit, {
      ...CONFIG_REGULARITE_TEST,
      regulariteExigePreuvePaiement: false,
      regulariteBloqueeParConge: false,
    });
    expect((await sansConge.checkRegularity(e.matricule)).isRegular).toBe(true);

    // L'étudiant voit sa demande ; un autre étudiant non.
    expect((await conges.detail(s.id, e.user)).statut).toBe('ACCORDE');
    const autre = await etudiantInscrit('Autre');
    await expect(conges.detail(s.id, autre.user)).rejects.toBeInstanceOf(NotFoundException);
    expect((await conges.miens(PAGE, e.user)).meta.total).toBe(1);
    expect((await conges.miens(PAGE, autre.user)).meta.total).toBe(0);

    // Nouvelle demande chevauchant le congé accordé : 409 ; période suivante : admise.
    await expect(
      conges.creer(demande(e.matricule, { dateDebut: jour(100), dateFin: jour(200) }), scol),
    ).rejects.toBeInstanceOf(ConflictException);
    const suivante = await conges.creer(
      demande(e.matricule, { dateDebut: jour(171), dateFin: jour(200) }),
      scol,
    );
    expect(suivante.statut).toBe('BROUILLON');
  });

  it('congé accordé futur : étudiant encore régulier', async () => {
    const scol = await compte(['SCOLARITE']);
    const dg = await compte(['DIRECTEUR_GENERAL']);
    const e = await etudiantInscrit();
    const s = await soumise(scol, e.matricule, { dateDebut: jour(30), dateFin: jour(60) });
    await decider(s.instanceCircuitId!, scol, DecisionEtapeCircuit.FAVORABLE);
    await decider(s.instanceCircuitId!, dg, DecisionEtapeCircuit.ACCORDE);
    const regularite = new RegularityService(prisma as never, audit, {
      ...CONFIG_REGULARITE_TEST,
      regulariteExigePreuvePaiement: false,
    });
    expect((await regularite.checkRegularity(e.matricule)).isRegular).toBe(true);
  });

  it('refusé : commentaire copié, demande close, nouvelle demande possible', async () => {
    const scol = await compte(['SCOLARITE']);
    const dg = await compte(['DIRECTEUR_GENERAL']);
    const e = await etudiantInscrit();
    const s = await soumise(scol, e.matricule);
    await decider(s.instanceCircuitId!, scol, DecisionEtapeCircuit.DEFAVORABLE, 'Pièce illisible');
    await decider(s.instanceCircuitId!, dg, DecisionEtapeCircuit.REFUSE, 'Motif non établi');
    const refuse = await conges.detail(s.id, dg);
    expect(refuse).toMatchObject({
      statut: 'REFUSE',
      commentaireDecision: 'Motif non établi',
      decideParId: dg.id,
    });
    expect((await conges.creer(demande(e.matricule), scol)).statut).toBe('BROUILLON');
  });

  it('annulation : brouillon par la Scolarité ; en instruction par l’agent qui a soumis seulement', async () => {
    const scol = await compte(['SCOLARITE']);
    const autre = await compte(['SCOLARITE']);
    const e = await etudiantInscrit();
    const b = await conges.creer(demande(e.matricule), scol);
    const annule = await conges.annuler(b.id, { version: 1, motif: 'Saisie en double' }, autre);
    expect(annule).toMatchObject({ statut: 'ANNULE', motifAnnulation: 'Saisie en double' });

    const s = await soumise(scol, e.matricule);
    await expect(
      conges.annuler(s.id, { version: s.version, motif: 'Renonciation' }, autre),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const viaCircuit = await conges.annuler(s.id, { version: s.version, motif: 'Renonciation' }, scol);
    expect(viaCircuit).toMatchObject({
      statut: 'ANNULE',
      motifAnnulation: 'Renonciation',
      circuit: { statut: 'ANNULE' },
    });
    await expect(
      conges.annuler(s.id, { version: viaCircuit.version, motif: 'Encore' }, scol),
    ).rejects.toBeInstanceOf(ConflictException);
    expect((await conges.lister({ ...PAGE, statut: 'ANNULE' })).meta.total).toBe(2);
    expect((await conges.lister({ ...PAGE, q: 'cama' })).meta.total).toBe(2);
  });

  it('pièces : lisibles par les rôles de lecture et l’étudiant concerné, pas par un autre compte', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiantInscrit();
    const s = await soumise(scol, e.matricule);
    const fichierId = s.pieces[0].fichierId;
    const autre = await compte(['ENSEIGNANT']);
    expect(await regleAcces!({ id: scol.id, roles: ['SCOLARITE'] }, { id: fichierId, entityId: s.id })).toBe(
      true,
    );
    expect(await regleAcces!(e.user, { id: fichierId, entityId: s.id })).toBe(true);
    expect(await regleAcces!(autre, { id: fichierId, entityId: s.id })).toBe(false);
    expect(
      await regleAcces!({ id: scol.id, roles: ['SCOLARITE'] }, { id: fichierId, entityId: e.etudiant.id }),
    ).toBe(false);
  });
});

describe('Congés académiques — contraintes en base (S-06)', () => {
  it('copie « en cours » cohérente avec le statut, dates ordonnées', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiantInscrit();
    const c = await conges.creer(demande(e.matricule), scol);
    await expect(
      prisma.congeAcademique.update({ where: { id: c.id }, data: { etudiantEnCoursId: null } }),
    ).rejects.toThrow();
    await expect(
      prisma.congeAcademique.update({
        where: { id: c.id },
        data: { dateFin: new Date(Date.UTC(2020, 0, 1)) },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.congeAcademique.update({ where: { id: c.id }, data: { statut: 'ACCORDE' } }),
    ).rejects.toThrow();
  });
});
