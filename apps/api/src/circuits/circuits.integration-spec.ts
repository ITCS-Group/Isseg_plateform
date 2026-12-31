import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DecisionEtapeCircuit, PrismaClient, StatutInstanceCircuit } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { lireConfigCircuits } from './circuits.config';
import { CircuitsService, type IssueInstanceCircuit } from './circuits.service';

/**
 * Circuits paramétrables (C-04) sur une vraie base : lancement, décisions
 * d'étape par les responsables (rôles locaux compris), clôture et issue
 * transmise au module métier, annulation, listes, détail et relances.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const JOUR_MS = 24 * 60 * 60 * 1000;

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let circuits: CircuitsService;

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
      matricule: uid('M'),
      poste: 'Poste',
      dateEmbauche: new Date('2020-01-01'),
      departementId: departementId ?? null,
    },
  });
}

function service(env: Record<string, string> = {}) {
  return new CircuitsService(prisma as never, audit, notifications, lireConfigCircuits(env));
}

/**
 * Deux départements avec une section chacun ; chefs de section et de
 * département de chacun ; un compte par rôle non local du circuit.
 */
async function scenario() {
  const dep1 = await prisma.departement.create({ data: { code: uid('D1'), nom: 'Dép 1', description: 'd' } });
  const dep2 = await prisma.departement.create({ data: { code: uid('D2'), nom: 'Dép 2', description: 'd' } });
  const sec1 = await prisma.sectionAcademique.create({
    data: { code: uid('S1'), libelle: 'Sec 1', departementId: dep1.id },
  });
  const sec2 = await prisma.sectionAcademique.create({
    data: { code: uid('S2'), libelle: 'Sec 2', departementId: dep2.id },
  });

  const chefSec1 = await compte(['CHEF_SECTION'], 'ChefSec1');
  const chefSec2 = await compte(['CHEF_SECTION'], 'ChefSec2');
  const chefDep1 = await compte(['CHEF_DEPARTEMENT'], 'ChefDep1');
  const chefDep2 = await compte(['CHEF_DEPARTEMENT'], 'ChefDep2');
  const pChefSec1 = await fiche(chefSec1.id, dep1.id);
  const pChefSec2 = await fiche(chefSec2.id, dep2.id);
  const pChefDep1 = await fiche(chefDep1.id, dep1.id);
  const pChefDep2 = await fiche(chefDep2.id, dep2.id);
  await prisma.sectionAcademique.update({ where: { id: sec1.id }, data: { chefSectionId: pChefSec1.id } });
  await prisma.sectionAcademique.update({ where: { id: sec2.id }, data: { chefSectionId: pChefSec2.id } });
  await prisma.departement.update({ where: { id: dep1.id }, data: { directeurId: pChefDep1.id } });
  await prisma.departement.update({ where: { id: dep2.id }, data: { directeurId: pChefDep2.id } });

  const sc = await compte(['SECRETARIAT_CENTRAL'], 'Secretariat');
  const dga = await compte(['DGA_ETUDES'], 'Dga');
  const dg = await compte(['DIRECTEUR_GENERAL'], 'Dg');
  const scol = await compte(['SCOLARITE'], 'Scolarite');
  const etudiant = await compte(['ETUDIANT'], 'Etudiant');
  return { dep1, dep2, sec1, sec2, chefSec1, chefSec2, chefDep1, chefDep2, sc, dga, dg, scol, etudiant };
}

type Scenario = Awaited<ReturnType<typeof scenario>>;

function lancer(s: Scenario, svc = circuits, entityId = uid('abandon'), sectionId = s.sec1.id) {
  return svc.demarrer(prisma as never, {
    circuit: 'REPRISE_COURS',
    objet: 'Demande de reprise de cours — Camara Fatou',
    entity: 'Abandon',
    entityId,
    sectionId,
    initiateurId: s.etudiant.id,
  });
}

async function version(id: string): Promise<number> {
  return (await prisma.instanceCircuit.findUniqueOrThrow({ where: { id } })).version;
}

async function decider(
  id: string,
  qui: Compte,
  decision: DecisionEtapeCircuit,
  commentaire?: string,
  svc = circuits,
) {
  return svc.decider(id, { version: await version(id), decision, commentaire }, qui);
}

const notifsDe = (destinataireId: string, entityId: string) =>
  prisma.notification.findMany({ where: { destinataireId, entityId }, orderBy: { createdAt: 'asc' } });

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
  circuits = service();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  circuits = service();
});

describe('CircuitsService — lancement (C-04)', () => {
  it('instance à la première étape, échéance selon son délai, audit CREATE, responsables notifiés', async () => {
    const s = await scenario();
    const avant = Date.now();

    const i = await lancer(s);

    expect(i).toMatchObject({
      circuit: 'REPRISE_COURS',
      statut: 'EN_COURS',
      etapeIndex: 0,
      sectionId: s.sec1.id,
      departementId: s.dep1.id,
      initiateurId: s.etudiant.id,
      issue: null,
      enRetard: false,
      version: 1,
    });
    expect(i.etapeCourante).toMatchObject({ code: 'ENREGISTREMENT', roles: ['SECRETARIAT_CENTRAL'] });
    expect(i.echeance!.getTime() - avant).toBeGreaterThanOrEqual(2 * JOUR_MS - 1000);
    expect(i.echeance!.getTime() - avant).toBeLessThanOrEqual(2 * JOUR_MS + 60_000);

    const journal = await prisma.auditLog.findFirstOrThrow({
      where: { entity: 'InstanceCircuit', entityId: i.id, action: 'CREATE' },
    });
    expect(journal.utilisateurId).toBe(s.etudiant.id);
    const [n] = await notifsDe(s.sc.id, i.id);
    expect(n).toMatchObject({
      categorie: 'INSCRIPTION',
      lien: `/circuits/instances/${i.id}`,
      entity: 'InstanceCircuit',
    });
    expect(n.titre).toContain('Enregistrement');
    expect(await notifsDe(s.dga.id, i.id)).toHaveLength(0);
  });

  it('une seule instance en cours par objet : 409, puis relancement possible après clôture', async () => {
    const s = await scenario();
    const i = await lancer(s, circuits, 'abandon-1');
    await expect(lancer(s, circuits, 'abandon-1')).rejects.toBeInstanceOf(ConflictException);
    await lancer(s, circuits, 'abandon-2');

    await circuits.annuler(i.id, { version: 1, motif: 'Erreur de saisie' }, s.etudiant);
    await expect(lancer(s, circuits, 'abandon-1')).resolves.toMatchObject({ statut: 'EN_COURS' });
  });

  it('étape locale sans responsable : 422 au lancement, aucune instance créée', async () => {
    const s = await scenario();
    const sansChef = await prisma.sectionAcademique.create({
      data: { code: uid('S3'), libelle: 'Sec sans chef', departementId: s.dep1.id },
    });
    const depSansDirecteur = await prisma.departement.create({
      data: { code: uid('D3'), nom: 'Dép sans directeur', description: 'd' },
    });
    const sansContexte = (entityId: string, ctx: { sectionId?: string; departementId?: string }) =>
      circuits.demarrer(prisma as never, {
        circuit: 'REPRISE_COURS',
        objet: 'Reprise',
        entity: 'Abandon',
        entityId,
        ...ctx,
        initiateurId: s.etudiant.id,
      });

    // Ni section ni département : avis de section et de département impossibles.
    const aucun = sansContexte(uid('a'), {});
    await expect(aucun).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(sansContexte(uid('a'), {})).rejects.toThrow(
      /Avis du chef de section, Avis du chef de département/,
    );
    // Section sans chef désigné : seul l'avis de section est en cause.
    await expect(sansContexte(uid('a'), { sectionId: sansChef.id })).rejects.toThrow(
      /aucun responsable désigné pour Avis du chef de section\. /,
    );
    // Département sans directeur, sans section.
    await expect(sansContexte(uid('a'), { departementId: depSansDirecteur.id })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    // Chef de section désactivé (fiche du personnel inactive).
    const fichesChef = await prisma.personnel.findFirstOrThrow({ where: { userId: s.chefSec2.id } });
    await prisma.personnel.update({ where: { id: fichesChef.id }, data: { actif: false } });
    await expect(sansContexte(uid('a'), { sectionId: s.sec2.id })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );

    expect(await prisma.instanceCircuit.count()).toBe(0);
    // Contexte complet : lancement normal.
    await expect(lancer(s)).resolves.toMatchObject({ statut: 'EN_COURS' });
  });

  it('contexte : section inconnue 404, fermée 422, département incohérent 400', async () => {
    const s = await scenario();
    await expect(
      lancer(s, circuits, uid('a'), '00000000-0000-0000-0000-000000000000'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      circuits.demarrer(prisma as never, {
        circuit: 'REPRISE_COURS',
        objet: 'Reprise',
        entity: 'Abandon',
        entityId: uid('a'),
        sectionId: s.sec1.id,
        departementId: s.dep2.id,
        initiateurId: s.etudiant.id,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await prisma.sectionAcademique.update({ where: { id: s.sec1.id }, data: { actif: false } });
    await expect(lancer(s)).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(await prisma.instanceCircuit.count()).toBe(0);
  });

  it('lancement dans la transaction du module métier : annulé avec elle', async () => {
    const s = await scenario();
    await expect(
      prisma.$transaction(async (tx) => {
        await circuits.demarrer(tx, {
          circuit: 'REPRISE_COURS',
          objet: 'Reprise',
          entity: 'Abandon',
          entityId: uid('a'),
          sectionId: s.sec1.id,
          initiateurId: s.etudiant.id,
        });
        throw new Error('échec métier');
      }),
    ).rejects.toThrow('échec métier');
    expect(await prisma.instanceCircuit.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe('CircuitsService — décisions (C-04)', () => {
  it('circuit complet : responsables locaux de l’instance, issue transmise, demandeur notifié', async () => {
    const s = await scenario();
    const issues: IssueInstanceCircuit[] = [];
    circuits.enregistrerIssue('REPRISE_COURS', async (tx, issue) => {
      issues.push(issue);
      expect(await tx.instanceCircuit.count({ where: { id: issue.instanceId, statut: 'TERMINE' } })).toBe(1);
    });
    const i = await lancer(s);

    await decider(i.id, s.sc, DecisionEtapeCircuit.FAIT);
    // Le chef de l'autre section n'est ni notifié ni responsable.
    expect(await notifsDe(s.chefSec1.id, i.id)).toHaveLength(1);
    expect(await notifsDe(s.chefSec2.id, i.id)).toHaveLength(0);
    await expect(decider(i.id, s.chefSec2, DecisionEtapeCircuit.FAVORABLE)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await decider(i.id, s.chefSec1, DecisionEtapeCircuit.FAVORABLE, 'Assidu avant l’abandon');

    expect(await notifsDe(s.chefDep2.id, i.id)).toHaveLength(0);
    await expect(decider(i.id, s.chefDep2, DecisionEtapeCircuit.FAVORABLE)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await decider(i.id, s.chefDep1, DecisionEtapeCircuit.DEFAVORABLE, 'Places limitées');

    // Le DG n'est pas décideur par défaut.
    await expect(decider(i.id, s.dg, DecisionEtapeCircuit.ACCORDE)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const apresDecision = await decider(i.id, s.dga, DecisionEtapeCircuit.ACCORDE);
    expect(apresDecision).toMatchObject({ issue: 'ACCORDE', statut: 'EN_COURS' });
    expect(apresDecision.etapeCourante?.code).toBe('TRANSMISSION');

    await decider(i.id, s.sc, DecisionEtapeCircuit.FAIT);
    const fin = await decider(i.id, s.scol, DecisionEtapeCircuit.FAIT);

    expect(fin).toMatchObject({
      statut: 'TERMINE',
      issue: 'ACCORDE',
      etapeCourante: null,
      echeance: null,
      enRetard: false,
      version: 7,
    });
    expect(fin.closLe).not.toBeNull();
    expect(fin.decisions.map((d) => [d.etapeCode, d.decision, d.roleExerce])).toEqual([
      ['ENREGISTREMENT', 'FAIT', 'SECRETARIAT_CENTRAL'],
      ['AVIS_SECTION', 'FAVORABLE', 'CHEF_SECTION'],
      ['AVIS_DEPARTEMENT', 'DEFAVORABLE', 'CHEF_DEPARTEMENT'],
      ['DECISION', 'ACCORDE', 'DGA_ETUDES'],
      ['TRANSMISSION', 'FAIT', 'SECRETARIAT_CENTRAL'],
      ['EXECUTION', 'FAIT', 'SCOLARITE'],
    ]);
    expect(issues).toEqual([
      {
        instanceId: i.id,
        circuit: 'REPRISE_COURS',
        entity: 'Abandon',
        entityId: i.entityId,
        statut: 'TERMINE',
        issue: 'ACCORDE',
        acteurId: s.scol.id,
      },
    ]);
    const [finDemandeur] = (await notifsDe(s.etudiant.id, i.id)).slice(-1);
    expect(finDemandeur.titre).toContain('circuit terminé');
    expect(finDemandeur.message).toContain('accordé');
    expect(
      await prisma.auditLog.count({ where: { entity: 'InstanceCircuit', entityId: i.id, action: 'UPDATE' } }),
    ).toBe(6);
    // Clos : plus aucune décision.
    await expect(
      circuits.decider(i.id, { version: 7, decision: DecisionEtapeCircuit.FAIT }, s.scol),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('décision incompatible avec la nature de l’étape, commentaire manquant : 400', async () => {
    const s = await scenario();
    const i = await lancer(s);
    await expect(decider(i.id, s.sc, DecisionEtapeCircuit.ACCORDE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await decider(i.id, s.sc, DecisionEtapeCircuit.FAIT);
    await expect(decider(i.id, s.chefSec1, DecisionEtapeCircuit.FAIT)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(decider(i.id, s.chefSec1, DecisionEtapeCircuit.DEFAVORABLE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(await prisma.decisionCircuit.count({ where: { instanceId: i.id } })).toBe(1);
  });

  it('version périmée 409 ; instance inconnue 404', async () => {
    const s = await scenario();
    const i = await lancer(s);
    await expect(
      circuits.decider(i.id, { version: 2, decision: DecisionEtapeCircuit.FAIT }, s.sc),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      circuits.decider(
        '00000000-0000-0000-0000-000000000000',
        { version: 1, decision: DecisionEtapeCircuit.FAIT },
        s.sc,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refus : commentaire obligatoire, issue REFUSE ; le lanceur ne décide pas de sa propre demande', async () => {
    const s = await scenario();
    // Lancée par un compte qui est aussi DGA Études.
    const dgaDemandeur = await compte(['DGA_ETUDES'], 'Dga2');
    const svc = service({ CIRCUIT_REPRISE_COURS_ETAPES: 'DECISION,EXECUTION' });
    const i = await svc.demarrer(prisma as never, {
      circuit: 'REPRISE_COURS',
      objet: 'Reprise',
      entity: 'Abandon',
      entityId: uid('a'),
      initiateurId: dgaDemandeur.id,
    });
    await expect(
      decider(i.id, dgaDemandeur, DecisionEtapeCircuit.ACCORDE, undefined, svc),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(decider(i.id, s.dga, DecisionEtapeCircuit.REFUSE, undefined, svc)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const d = await decider(i.id, s.dga, DecisionEtapeCircuit.REFUSE, 'Délai dépassé', svc);
    expect(d).toMatchObject({ issue: 'REFUSE', etapeCourante: { code: 'EXECUTION' } });
  });

  it('une erreur du module métier à la clôture annule la dernière décision', async () => {
    const s = await scenario();
    const svc = service({ CIRCUIT_REPRISE_COURS_ETAPES: 'EXECUTION' });
    svc.enregistrerIssue('REPRISE_COURS', async () => {
      throw new UnprocessableEntityException('Dossier d’abandon déjà clos');
    });
    expect(() => svc.enregistrerIssue('REPRISE_COURS', async () => undefined)).toThrow();
    const i = await lancer(s, svc);

    await expect(decider(i.id, s.scol, DecisionEtapeCircuit.FAIT, undefined, svc)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const apres = await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: i.id } });
    expect(apres).toMatchObject({ statut: 'EN_COURS', version: 1, closLe: null });
    expect(await prisma.decisionCircuit.count()).toBe(0);
  });

  it('configuration : DG décideur, délai surchargé, étapes figées au lancement', async () => {
    const s = await scenario();
    const avant = await lancer(s);
    const svc = service({
      CIRCUIT_REPRISE_COURS_ETAPES: 'DECISION,EXECUTION',
      CIRCUIT_REPRISE_COURS_ROLES_DECISION: 'DIRECTEUR_GENERAL',
      CIRCUIT_REPRISE_COURS_DELAI_JOURS_DECISION: '10',
    });
    const i = await lancer(s, svc);
    expect(i.etapeCourante).toMatchObject({ code: 'DECISION', roles: ['DIRECTEUR_GENERAL'], delaiJours: 10 });
    await expect(decider(i.id, s.dga, DecisionEtapeCircuit.ACCORDE, undefined, svc)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await decider(i.id, s.dg, DecisionEtapeCircuit.ACCORDE, undefined, svc);

    // L'instance lancée avant le changement garde ses six étapes.
    const detail = await svc.detail(avant.id, s.sc);
    expect(detail.etapes.map((e) => e.code)).toEqual([
      'ENREGISTREMENT',
      'AVIS_SECTION',
      'AVIS_DEPARTEMENT',
      'DECISION',
      'TRANSMISSION',
      'EXECUTION',
    ]);
    await decider(avant.id, s.sc, DecisionEtapeCircuit.FAIT, undefined, svc);
  });

  it('chef de section dont la fiche devient inactive en cours de circuit : ni notifié ni responsable', async () => {
    // Inactive dès le lancement, le circuit serait refusé (étape sans
    // responsable) : la fiche est désactivée après le lancement.
    const s = await scenario();
    const i = await lancer(s);
    await prisma.personnel.update({ where: { userId: s.chefSec1.id }, data: { actif: false } });
    await decider(i.id, s.sc, DecisionEtapeCircuit.FAIT);
    expect(await notifsDe(s.chefSec1.id, i.id)).toHaveLength(0);
    await expect(decider(i.id, s.chefSec1, DecisionEtapeCircuit.FAVORABLE)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

describe('CircuitsService — annulation (C-04)', () => {
  it('par le lanceur seul, motif conservé, issue ANNULE transmise', async () => {
    const s = await scenario();
    const issues: IssueInstanceCircuit[] = [];
    circuits.enregistrerIssue('REPRISE_COURS', async (_tx, issue) => {
      issues.push(issue);
    });
    const i = await lancer(s);
    await expect(circuits.annuler(i.id, { version: 1, motif: 'x' }, s.sc)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const a = await circuits.annuler(i.id, { version: 1, motif: 'Je renonce' }, s.etudiant);
    expect(a).toMatchObject({ statut: 'ANNULE', motifAnnulation: 'Je renonce', etapeCourante: null });
    expect(issues).toEqual([
      expect.objectContaining({ statut: 'ANNULE', issue: null, acteurId: s.etudiant.id }),
    ]);
    await expect(circuits.annuler(i.id, { version: 2, motif: 'x' }, s.etudiant)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('CircuitsService — lectures (C-04)', () => {
  it('à traiter : étapes dont l’utilisateur est responsable, par section ou département', async () => {
    const s = await scenario();
    const i1 = await lancer(s, circuits, uid('a'), s.sec1.id);
    const i2 = await lancer(s, circuits, uid('a'), s.sec2.id);
    expect((await circuits.aTraiter(PAGE, s.sc)).meta.total).toBe(2);
    expect((await circuits.aTraiter(PAGE, s.chefSec1)).meta.total).toBe(0);

    await decider(i1.id, s.sc, DecisionEtapeCircuit.FAIT);
    await decider(i2.id, s.sc, DecisionEtapeCircuit.FAIT);
    const chef1 = await circuits.aTraiter(PAGE, s.chefSec1);
    expect(chef1.data.map((d) => d.id)).toEqual([i1.id]);
    expect((await circuits.aTraiter(PAGE, s.chefSec2)).data.map((d) => d.id)).toEqual([i2.id]);
    expect((await circuits.aTraiter(PAGE, s.etudiant)).meta.total).toBe(0);
    expect((await circuits.aTraiter({ circuit: 'AUTRE', ...PAGE } as never, s.chefSec1)).meta.total).toBe(0);
  });

  it('suivi : filtres statut et retard ; détail réservé aux parties prenantes (404 sinon)', async () => {
    const s = await scenario();
    const i1 = await lancer(s);
    const i2 = await lancer(s);
    await prisma.instanceCircuit.update({
      where: { id: i1.id },
      data: { echeance: new Date(Date.now() - JOUR_MS) },
    });
    await circuits.annuler(i2.id, { version: 1, motif: 'Doublon' }, s.etudiant);

    expect((await circuits.lister({ ...PAGE, enRetard: true })).data.map((d) => d.id)).toEqual([i1.id]);
    expect((await circuits.lister({ ...PAGE, enRetard: false })).data.map((d) => d.id)).toEqual([i2.id]);
    expect(
      (await circuits.lister({ ...PAGE, statut: StatutInstanceCircuit.ANNULE })).data.map((d) => d.id),
    ).toEqual([i2.id]);
    expect((await circuits.lister({ ...PAGE, circuit: 'REPRISE_COURS' })).meta.total).toBe(2);

    expect((await circuits.detail(i1.id, s.dga)).enRetard).toBe(true);
    await expect(circuits.detail(i1.id, s.etudiant)).resolves.toMatchObject({ id: i1.id });
    await expect(circuits.detail(i1.id, s.sc)).resolves.toMatchObject({ id: i1.id });
    await expect(circuits.detail(i1.id, s.chefSec1)).rejects.toBeInstanceOf(NotFoundException);
    await expect(circuits.detail(i1.id, s.scol)).rejects.toBeInstanceOf(NotFoundException);

    // Auteur d'une décision : lecture conservée après le passage de l'étape.
    const chefSuivi = service({ CIRCUITS_ROLES_SUIVI: 'DGA_ETUDES' });
    await decider(i1.id, s.sc, DecisionEtapeCircuit.FAIT, undefined, chefSuivi);
    await expect(chefSuivi.detail(i1.id, s.chefSec1)).resolves.toMatchObject({ id: i1.id });
    await decider(i1.id, s.chefSec1, DecisionEtapeCircuit.FAVORABLE, undefined, chefSuivi);
    await expect(chefSuivi.detail(i1.id, s.sc)).resolves.toMatchObject({ decisions: expect.any(Array) });
    await expect(chefSuivi.detail(i1.id, s.chefSec1)).resolves.toMatchObject({ id: i1.id });
  });
});

describe('CircuitsService — relances (C-04)', () => {
  it('étapes en retard relancées au plus une fois par intervalle ; audit ; étape à jour ignorée', async () => {
    const s = await scenario();
    const enRetard = await lancer(s);
    const aJour = await lancer(s);
    const maintenant = new Date(Date.now() + 3 * JOUR_MS);

    const r1 = await circuits.relancer(s.sc.id, maintenant);
    // Les deux sont en retard trois jours plus tard (délai de 2 jours).
    expect(r1).toEqual({ relancees: 2, notifications: 2 });
    const relance = (await notifsDe(s.sc.id, enRetard.id)).slice(-1)[0];
    expect(relance.titre.startsWith('Relance — ')).toBe(true);
    expect(relance.message).toContain('en retard');

    // Dans l'intervalle : rien.
    expect(await circuits.relancer(s.sc.id, new Date(maintenant.getTime() + JOUR_MS))).toEqual({
      relancees: 0,
      notifications: 0,
    });

    // L'une avance : nouvelle échéance (5 jours), compteur remis à zéro, plus
    // relancée ; l'autre l'est de nouveau passé l'intervalle (1 jour ici).
    await decider(aJour.id, s.sc, DecisionEtapeCircuit.FAIT);
    const unJour = service({ CIRCUITS_RELANCE_INTERVALLE_JOURS: '1' });
    const r2 = await unJour.relancer(null, new Date(maintenant.getTime() + JOUR_MS + 1000));
    expect(r2).toEqual({ relancees: 1, notifications: 1 });
    const apres = await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: enRetard.id } });
    expect(apres.relances).toBe(2);
    expect((await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: aJour.id } })).relances).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'InstanceCircuit', entityId: enRetard.id, action: 'UPDATE' },
      }),
    ).toBe(2);
  });

  it('relances simultanées (plusieurs instances de l’API) : une seule part', async () => {
    const s = await scenario();
    const i = await lancer(s);
    const maintenant = new Date(Date.now() + 3 * JOUR_MS);
    const passages = await Promise.all([1, 2, 3].map(() => circuits.relancer(null, maintenant)));
    expect(passages.reduce((total, p) => total + p.relancees, 0)).toBe(1);
    expect((await prisma.instanceCircuit.findUniqueOrThrow({ where: { id: i.id } })).relances).toBe(1);
  });

  it('instance close jamais relancée', async () => {
    const s = await scenario();
    const i = await lancer(s);
    await circuits.annuler(i.id, { version: 1, motif: 'Doublon' }, s.etudiant);
    expect(await circuits.relancer(null, new Date(Date.now() + 10 * JOUR_MS))).toEqual({
      relancees: 0,
      notifications: 0,
    });
  });
});

describe('InstanceCircuit — contraintes de la migration (C-04)', () => {
  it('refuse une instance close qui garde sa clé d’unicité ou une annulation sans motif', async () => {
    const s = await scenario();
    const i = await lancer(s);
    await expect(
      prisma.instanceCircuit.update({ where: { id: i.id }, data: { statut: 'TERMINE', closLe: new Date() } }),
    ).rejects.toThrow();
    await expect(
      prisma.instanceCircuit.update({
        where: { id: i.id },
        data: { statut: 'ANNULE', closLe: new Date(), objetEnCours: null },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.instanceCircuit.update({ where: { id: i.id }, data: { version: 0 } }),
    ).rejects.toThrow();
  });
});
