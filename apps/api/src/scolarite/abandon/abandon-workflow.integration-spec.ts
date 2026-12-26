import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { DecisionEtapeCircuit, PrismaClient, StatutAbandon, StatutInstanceCircuit } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { makeMoodleSyncInactif } from '../../../test/moodle-sync-test';
import { lireConfigCircuits } from '../../circuits/circuits.config';
import { CircuitsService } from '../../circuits/circuits.service';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { lireConfigAbandon } from './abandon.config';
import { AbandonService } from './abandon.service';

/**
 * Abandon et reprise sur une vraie base (S-07) : signalement, demande de
 * reprise qui lance le circuit REPRISE_COURS (C-04), parcours des étapes par
 * leurs responsables, issue appliquée à l'abandon dans la transaction qui
 * clôt le circuit (accord, refus, retrait), recours, droits de l'étudiant.
 */

// ── Utilitaires ──────────────────────────────────────────────────────────────
let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let circuits: CircuitsService;
let service: AbandonService;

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

async function fiche(userId: string, departementId: string) {
  return prisma.personnel.create({
    data: {
      userId,
      matricule: uid('M'),
      poste: 'Poste',
      dateEmbauche: new Date('2020-01-01'),
      departementId,
    },
  });
}

interface FixtureOpts {
  inscriptionEstActive?: boolean;
  createInscription?: boolean;
  sectionActive?: boolean;
}

/**
 * Un département, une section (chef de section et chef de département avec
 * leur fiche), une filière de la section, un étudiant inscrit, et un compte
 * par rôle non local du circuit.
 */
async function makeFixtures(opts: FixtureOpts = {}) {
  const { inscriptionEstActive = true, createInscription = true, sectionActive = true } = opts;

  const dep = await prisma.departement.create({ data: { code: uid('D'), nom: 'Dép', description: 'd' } });
  const sec = await prisma.sectionAcademique.create({
    data: { code: uid('S'), libelle: 'Sec', departementId: dep.id, actif: sectionActive },
  });
  const chefSec = await compte(['CHEF_SECTION'], 'ChefSec');
  const chefDep = await compte(['CHEF_DEPARTEMENT'], 'ChefDep');
  const pChefSec = await fiche(chefSec.id, dep.id);
  const pChefDep = await fiche(chefDep.id, dep.id);
  await prisma.sectionAcademique.update({ where: { id: sec.id }, data: { chefSectionId: pChefSec.id } });
  await prisma.departement.update({ where: { id: dep.id }, data: { directeurId: pChefDep.id } });

  const agentSignale = await compte(['SCOLARITE'], 'Signale');
  const sc = await compte(['SECRETARIAT_CENTRAL'], 'Secretariat');
  const dga = await compte(['DGA_ETUDES'], 'Dga');
  const scol = await compte(['SCOLARITE'], 'Scolarite');
  const studentUser = await compte(['ETUDIANT'], 'Camara');

  const filiere = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'Filiere test', departementId: dep.id, sectionId: sec.id },
  });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'Classe test', niveau: 'L1', filiereId: filiere.id },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 6, 1)),
    },
  });
  const etudiant = await prisma.etudiant.create({
    data: { userId: studentUser.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
  });

  const inscription = createInscription
    ? await prisma.inscription.create({
        data: {
          etudiantId: etudiant.id,
          classeId: classe.id,
          anneeId: annee.id,
          estActive: inscriptionEstActive,
        },
      })
    : null;

  return {
    dep,
    sec,
    chefSec,
    chefDep,
    agentSignale,
    sc,
    dga,
    scol,
    studentUser,
    etudiant,
    annee,
    inscription,
  };
}

type Fixtures = Awaited<ReturnType<typeof makeFixtures>>;

const reloadInscription = (id: string) => prisma.inscription.findUniqueOrThrow({ where: { id } });
const reloadAbandon = (id: string) => prisma.abandon.findUniqueOrThrow({ where: { id } });

async function decider(
  instanceId: string,
  qui: Compte,
  decision: DecisionEtapeCircuit,
  commentaire?: string,
) {
  const { version } = await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: instanceId } });
  return circuits.decider(instanceId, { version, decision, commentaire }, qui);
}

/** Étapes jusqu'à la décision incluse. */
async function jusquALaDecision(f: Fixtures, instanceId: string, issue: 'ACCORDE' | 'REFUSE') {
  await decider(instanceId, f.sc, DecisionEtapeCircuit.FAIT);
  await decider(instanceId, f.chefSec, DecisionEtapeCircuit.FAVORABLE);
  await decider(instanceId, f.chefDep, DecisionEtapeCircuit.FAVORABLE);
  await decider(
    instanceId,
    f.dga,
    DecisionEtapeCircuit[issue],
    issue === 'REFUSE' ? 'Dossier incomplet' : undefined,
  );
}

/** Parcours complet du circuit : la dernière étape (Scolarité) clôt l'instance. */
async function parcourir(f: Fixtures, instanceId: string, issue: 'ACCORDE' | 'REFUSE') {
  await jusquALaDecision(f, instanceId, issue);
  await decider(instanceId, f.sc, DecisionEtapeCircuit.FAIT);
  await decider(instanceId, f.scol, DecisionEtapeCircuit.FAIT);
}

async function signaler(f: Fixtures) {
  return service.signaler({ etudiantId: f.etudiant.id, anneeId: f.annee.id }, f.agentSignale.id);
}

const auditsDe = (entityId: string) =>
  prisma.auditLog.findMany({ where: { entity: 'Abandon', entityId }, orderBy: { createdAt: 'asc' } });

// ── Setup ────────────────────────────────────────────────────────────────────
beforeAll(() => {
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  circuits = new CircuitsService(prisma as never, audit, notifications, lireConfigCircuits({}));
  service = new AbandonService(
    prisma as never,
    audit,
    makeMoodleSyncInactif(),
    circuits,
    notifications,
    lireConfigAbandon({}),
  );
  service.onModuleInit();
});

// ════════════════════════════════════════════════════════════════════════════
describe('Intégration — abandon et reprise (isseg_test)', () => {
  // ── Signalement ─────────────────────────────────────────────────────────────
  it("signaler() crée l'Abandon en CONSTATE et désactive l'inscription correspondante", async () => {
    const f = await makeFixtures();
    const result = await signaler(f);

    expect(result.statut).toBe(StatutAbandon.CONSTATE);
    expect(result.signaleParId).toBe(f.agentSignale.id);
    expect((await reloadInscription(f.inscription!.id)).estActive).toBe(false);
  });

  it("signaler() lève NotFoundException si aucune inscription ne correspond, sans créer l'abandon", async () => {
    const f = await makeFixtures({ createInscription: false });
    await expect(signaler(f)).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.abandon.count()).toBe(0);
  });

  it('signaler() lève ConflictException sur un second abandon (même étudiant, même année)', async () => {
    const f = await makeFixtures();
    await signaler(f);
    await expect(signaler(f)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.abandon.count()).toBe(1);
  });

  // ── Demande de reprise ──────────────────────────────────────────────────────
  it("demande de l'étudiant : REPRISE_DEMANDEE et circuit lancé sur la section de sa filière", async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);

    const result = await service.demanderReprise(abandon.id, f.studentUser);

    expect(result.statut).toBe(StatutAbandon.REPRISE_DEMANDEE);
    expect(result.dateDemandeReprise).toBeInstanceOf(Date);
    const instance = await prisma.instanceCircuit.findUniqueOrThrow({
      where: { id: result.instanceCircuitId! },
    });
    expect(instance).toMatchObject({
      circuit: 'REPRISE_COURS',
      entity: 'Abandon',
      entityId: abandon.id,
      sectionId: f.sec.id,
      departementId: f.dep.id,
      initiateurId: f.studentUser.id,
      statut: StatutInstanceCircuit.EN_COURS,
    });
    expect(instance.objet).toContain('Demande de reprise de cours — Camara');
    // La fiche renvoie la dernière instance ; l'inscription reste désactivée.
    expect((await service.findOne(abandon.id, f.studentUser)).instanceCircuitId).toBe(instance.id);
    expect((await reloadInscription(f.inscription!.id)).estActive).toBe(false);
    // Une seconde demande pendant que la première circule : 422.
    await expect(service.demanderReprise(abandon.id, f.sc)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it("un étudiant ne voit ni ne demande la reprise d'un autre (404), sans rien écrire", async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);
    const autre = await compte(['ETUDIANT'], 'Autre');

    await expect(service.findOne(abandon.id, autre)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.demanderReprise(abandon.id, autre)).rejects.toBeInstanceOf(NotFoundException);
    expect((await reloadAbandon(abandon.id)).statut).toBe(StatutAbandon.CONSTATE);
    expect(await prisma.instanceCircuit.count()).toBe(0);
  });

  it('section fermée : la reprise est refusée au lancement (aucun chef de section), abandon intact', async () => {
    // Sans section active, l'étape « Avis du chef de section » n'aurait aucun
    // responsable : le circuit resterait bloqué. Le moteur refuse donc le
    // lancement (422) plutôt que de créer une instance que personne ne peut
    // faire avancer.
    const f = await makeFixtures({ sectionActive: false });
    const abandon = await signaler(f);

    await expect(service.demanderReprise(abandon.id, f.sc)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(service.demanderReprise(abandon.id, f.sc)).rejects.toThrow(/Avis du chef de section/);
    expect((await reloadAbandon(abandon.id)).statut).toBe(StatutAbandon.CONSTATE);
    expect(await prisma.instanceCircuit.count()).toBe(0);
  });

  // ── Issue du circuit ────────────────────────────────────────────────────────
  it("accord : la reprise n'est appliquée qu'à l'exécution par la Scolarité, décideur = DGA Études", async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);
    const { instanceCircuitId } = await service.demanderReprise(abandon.id, f.studentUser);

    await jusquALaDecision(f, instanceCircuitId!, 'ACCORDE');
    expect((await reloadAbandon(abandon.id)).statut).toBe(StatutAbandon.REPRISE_DEMANDEE);

    await decider(instanceCircuitId!, f.sc, DecisionEtapeCircuit.FAIT);
    await decider(instanceCircuitId!, f.scol, DecisionEtapeCircuit.FAIT);

    const apres = await reloadAbandon(abandon.id);
    expect(apres.statut).toBe(StatutAbandon.REPRISE_ACCORDEE);
    expect(apres.decideParId).toBe(f.dga.id);
    expect(apres.dateDecisionReprise).toBeInstanceOf(Date);
    expect((await reloadInscription(f.inscription!.id)).estActive).toBe(true);
    expect(
      (await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: instanceCircuitId! } })).statut,
    ).toBe(StatutInstanceCircuit.TERMINE);
    // Accord terminal : plus de nouvelle demande.
    await expect(service.demanderReprise(abandon.id, f.studentUser)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it('refus puis recours accordé : deux instances successives, inscription réactivée à la fin', async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);

    const premiere = await service.demanderReprise(abandon.id, f.sc);
    await parcourir(f, premiere.instanceCircuitId!, 'REFUSE');
    expect((await reloadAbandon(abandon.id)).statut).toBe(StatutAbandon.REPRISE_REFUSEE);
    expect((await reloadInscription(f.inscription!.id)).estActive).toBe(false);

    const recours = await service.demanderReprise(abandon.id, f.sc);
    expect(recours.instanceCircuitId).not.toBe(premiere.instanceCircuitId);
    await parcourir(f, recours.instanceCircuitId!, 'ACCORDE');
    expect((await reloadAbandon(abandon.id)).statut).toBe(StatutAbandon.REPRISE_ACCORDEE);
    expect((await reloadInscription(f.inscription!.id)).estActive).toBe(true);
  });

  it("demande déposée par un agent : l'étudiant est notifié de l'issue", async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);
    const { instanceCircuitId } = await service.demanderReprise(abandon.id, f.sc);

    await parcourir(f, instanceCircuitId!, 'REFUSE');

    const notifs = await prisma.notification.findMany({
      where: { destinataireId: f.studentUser.id, entity: 'Abandon', entityId: abandon.id },
    });
    expect(notifs).toHaveLength(1);
    expect(notifs[0].message).toContain('refusée');
  });

  it('retrait de la demande (annulation par le lanceur) : retour à CONSTATE, nouvelle demande possible', async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);
    const { instanceCircuitId } = await service.demanderReprise(abandon.id, f.studentUser);
    const { version } = await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: instanceCircuitId! } });

    await circuits.annuler(
      instanceCircuitId!,
      { version, motif: 'Demande déposée par erreur' },
      f.studentUser,
    );

    expect((await reloadAbandon(abandon.id)).statut).toBe(StatutAbandon.CONSTATE);
    const nouvelle = await service.demanderReprise(abandon.id, f.studentUser);
    expect(nouvelle.statut).toBe(StatutAbandon.REPRISE_DEMANDEE);
  });

  it("ATOMICITÉ : si l'abandon a changé entre-temps, la clôture du circuit est annulée (409)", async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);
    const { instanceCircuitId } = await service.demanderReprise(abandon.id, f.sc);
    await jusquALaDecision(f, instanceCircuitId!, 'ACCORDE');
    await decider(instanceCircuitId!, f.sc, DecisionEtapeCircuit.FAIT);
    // Modification hors circuit (ex. correction manuelle en base).
    await prisma.abandon.update({ where: { id: abandon.id }, data: { statut: StatutAbandon.CONSTATE } });

    await expect(decider(instanceCircuitId!, f.scol, DecisionEtapeCircuit.FAIT)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const instance = await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: instanceCircuitId! } });
    expect(instance.statut).toBe(StatutInstanceCircuit.EN_COURS);
    expect(
      await prisma.decisionCircuit.count({
        where: { instanceId: instanceCircuitId!, etapeCode: 'EXECUTION' },
      }),
    ).toBe(0);
    expect((await reloadInscription(f.inscription!.id)).estActive).toBe(false);
  });

  // ── Lecture ──────────────────────────────────────────────────────────────────
  it('findOne() lève NotFoundException pour un id inexistant', async () => {
    await expect(service.findOne('00000000-0000-0000-0000-000000000000')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('findAll() filtre par statut et pagine', async () => {
    const a = await makeFixtures();
    await signaler(a);
    const b = await makeFixtures();
    const bAbandon = await signaler(b);
    await service.demanderReprise(bAbandon.id, b.sc);

    const constates = await service.findAll({ page: 1, limit: 20, statut: StatutAbandon.CONSTATE }, a.scol);
    expect(constates.data).toHaveLength(1);
    expect(constates.meta.total).toBe(1);

    const all = await service.findAll({ page: 1, limit: 20 }, a.scol);
    expect(all.meta.total).toBe(2);
  });

  it('la liste nomme l’étudiant et l’année, se cherche par nom, et dit qui peut demander la reprise', async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);

    const { data } = await service.findAll({ page: 1, limit: 20, q: 'camar' }, f.scol);
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      id: abandon.id,
      etudiant: { id: f.etudiant.id, matricule: null, nom: 'Camara', prenom: 'P' },
      annee: { id: f.annee.id, libelle: f.annee.libelle },
      repriseDemandable: true,
    });
    expect(data[0].etudiant).not.toHaveProperty('userId');
    expect((await service.findAll({ page: 1, limit: 20, q: 'inconnu' }, f.scol)).data).toEqual([]);
    // ADMIN consulte sans déposer de demande.
    const admin = await compte(['ADMIN'], 'Admin');
    expect((await service.findAll({ page: 1, limit: 20 }, admin)).data[0].repriseDemandable).toBe(false);
  });

  it('miens : l’étudiant ne lit que les siens, même en citant un autre étudiant', async () => {
    const a = await makeFixtures();
    const b = await makeFixtures();
    const deA = await signaler(a);
    await signaler(b);

    const { data, meta } = await service.miens({ page: 1, limit: 20, etudiantId: b.etudiant.id }, a.studentUser);
    expect(meta.total).toBe(1);
    expect(data[0]).toMatchObject({ id: deA.id, repriseDemandable: true });
    await expect(service.miens({ page: 1, limit: 20 }, a.scol)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('la fiche donne la classe et l’étape en cours, puis plus d’étape une fois la reprise accordée', async () => {
    const f = await makeFixtures();
    const abandon = await signaler(f);
    expect(await service.findOne(abandon.id, f.scol)).toMatchObject({
      classe: { libelle: 'Classe test', niveau: 'L1' },
      circuit: null,
      instanceCircuitId: null,
      repriseDemandable: true,
    });

    const { instanceCircuitId } = await service.demanderReprise(abandon.id, f.scol);
    const enCours = await service.findOne(abandon.id, f.studentUser);
    expect(enCours.repriseDemandable).toBe(false);
    expect(enCours.circuit).toMatchObject({ instanceId: instanceCircuitId });
    expect(enCours.circuit?.etapeEnCours).toEqual(expect.any(String));
    expect(enCours.circuit?.echeance).toBeInstanceOf(Date);

    await parcourir(f, instanceCircuitId!, 'ACCORDE');
    expect((await service.findOne(abandon.id, f.studentUser)).circuit).toMatchObject({
      etapeEnCours: null,
      echeance: null,
    });
  });

  // ── Audit métier (BACK-01, lot 5) — vérifié en base ───────────────────────

  describe('audit métier', () => {
    it('signalement, demande et issue laissent chacun leur trace, attribuée au bon acteur', async () => {
      const f = await makeFixtures();
      const abandon = await signaler(f);
      const { instanceCircuitId } = await service.demanderReprise(abandon.id, f.studentUser);
      await parcourir(f, instanceCircuitId!, 'ACCORDE');

      const audits = await auditsDe(abandon.id);
      expect(audits.map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'UPDATE']);
      expect(audits[0].utilisateurId).toBe(f.agentSignale.id);
      expect(audits[1].utilisateurId).toBe(f.studentUser.id);
      expect(audits[1].details).toMatchObject({ statutApres: 'REPRISE_DEMANDEE', instanceCircuitId });
      // L'issue est journalisée par l'agent qui clôt le circuit (exécution).
      expect(audits[2].utilisateurId).toBe(f.scol.id);
      expect(audits[2].details).toMatchObject({
        operation: 'issue-circuit',
        statutApres: 'REPRISE_ACCORDEE',
        instanceCircuitId,
      });
    });

    it('ATOMICITÉ : un audit impossible annule le signalement ET la désactivation', async () => {
      const f = await makeFixtures();

      await expect(
        service.signaler(
          { etudiantId: f.etudiant.id, anneeId: f.annee.id },
          '00000000-0000-0000-0000-000000000000',
        ),
      ).rejects.toBeDefined();

      expect(await prisma.abandon.count({ where: { etudiantId: f.etudiant.id } })).toBe(0);
      expect((await reloadInscription(f.inscription!.id)).estActive).toBe(true);
    });
  });
});
