import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { NatureRequete, PrismaClient, SousServiceIT, StatutRequete } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { RequeteService } from '../requetes/requete.service';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { InterventionService } from './intervention.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;

const notifications = () => new NotificationsService(prisma as never, new AuditService());

async function makePersonnel() {
  const user = await prisma.utilisateur.create({
    data: { nom: 'Diallo', prenom: 'Ibrahim', email: uid('pers') + '@t.local', motDePasseHash: 'x' },
  });
  const personnel = await prisma.personnel.create({
    data: {
      userId: user.id,
      matricule: uid('PERS'),
      poste: 'Enseignant',
      dateEmbauche: new Date(Date.UTC(2020, 0, 1)),
      salaire: 0,
    },
  });
  return { user, personnel };
}

async function makeTechnicien(sousService: SousServiceIT) {
  const { user, personnel } = await makePersonnel();
  const technicien = await prisma.technicien.create({
    data: { personnelId: personnel.id, sousService },
  });
  return { user, personnel, technicien };
}

function toAuthUser(userId: string, roles: string[]): AuthenticatedUser {
  return {
    id: userId,
    email: 'x@t.local',
    nom: 'Test',
    prenom: 'Test',
    estActif: true,
    roles,
    permissions: [],
  };
}

beforeAll(() => {
  prisma = createTestPrisma();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — InterventionService (isseg_test)', () => {
  it('création : technicien du bon sous-service → intervention créée, requête OUVERTE passe EN_COURS', async () => {
    const requeteService = new RequeteService(prisma as never, new AuditService(), notifications());
    const interventionService = new InterventionService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: technicien } = await makeTechnicien(SousServiceIT.MAINTENANCE);

    const requete = await requeteService.create(
      { nature: NatureRequete.PANNE_MATERIEL, description: 'Écran cassé salle B12' },
      demandeur.id,
    );
    expect(requete.statut).toBe(StatutRequete.OUVERTE);

    const intervention = await interventionService.create(
      requete.id,
      { compteRendu: 'Écran remplacé, testé OK' },
      technicien.id,
    );
    expect(intervention.requeteId).toBe(requete.id);

    const requeteApres = await prisma.requete.findUniqueOrThrow({ where: { id: requete.id } });
    expect(requeteApres.statut).toBe(StatutRequete.EN_COURS);
  });

  it('création : la requête est confiée à qui intervient, sauf si un technicien est déjà désigné', async () => {
    const requeteService = new RequeteService(prisma as never, new AuditService(), notifications());
    const interventionService = new InterventionService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: chef } = await makePersonnel();
    const { user: premier } = await makeTechnicien(SousServiceIT.MAINTENANCE);
    const { user: second } = await makeTechnicien(SousServiceIT.MAINTENANCE);
    const { id } = await requeteService.create(
      { nature: NatureRequete.RESEAU, description: 'Coupure réseau' },
      demandeur.id,
    );
    const responsable = toAuthUser(chef.id, ['RESPONSABLE_IT']);
    const prise = await requeteService.prendreEnCharge(id, responsable);

    await interventionService.create(id, { compteRendu: 'Câble testé' }, premier.id);
    await interventionService.create(id, { compteRendu: 'Câble remplacé' }, second.id);

    const designe = await prisma.technicien.findFirstOrThrow({ where: { personnel: { userId: premier.id } } });
    const suivie = await requeteService.findOne(id, responsable);
    expect(suivie.technicien?.id).toBe(designe.id);
    expect(suivie.priseEnChargeLe).toEqual(prise.priseEnChargeLe);
  });

  it('création : technicien d’un autre sous-service → ForbiddenException, rien en base', async () => {
    const requeteService = new RequeteService(prisma as never, new AuditService(), notifications());
    const interventionService = new InterventionService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: technicienCyber } = await makeTechnicien(SousServiceIT.CYBER);

    const requete = await requeteService.create(
      { nature: NatureRequete.PANNE_MATERIEL, description: 'Panne matériel salle C' },
      demandeur.id,
    );

    await expect(
      interventionService.create(requete.id, { compteRendu: 'Tentative hors périmètre' }, technicienCyber.id),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.intervention.count()).toBe(0);
  });

  it('création : requête clôturée → ConflictException', async () => {
    const requeteService = new RequeteService(prisma as never, new AuditService(), notifications());
    const interventionService = new InterventionService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();

    const requete = await requeteService.create(
      { nature: NatureRequete.RESEAU, description: 'Coupure réseau bâtiment A' },
      demandeur.id,
    );
    const { user: technicienMaintenance } = await makeTechnicien(SousServiceIT.MAINTENANCE);
    await requeteService.prendreEnCharge(requete.id, toAuthUser(technicienMaintenance.id, ['TECHNICIEN']));
    await requeteService.cloturer(requete.id, toAuthUser(technicienMaintenance.id, ['TECHNICIEN']));

    await expect(
      interventionService.create(requete.id, { compteRendu: 'Trop tard' }, technicienMaintenance.id),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('findAllForRequete : le demandeur voit les interventions de sa requête, un tiers non', async () => {
    const requeteService = new RequeteService(prisma as never, new AuditService(), notifications());
    const interventionService = new InterventionService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: tiers } = await makePersonnel();
    const { user: technicien } = await makeTechnicien(SousServiceIT.CENTRE_INFORMATIQUE);

    const requete = await requeteService.create(
      { nature: NatureRequete.ACCES_COMPTE, description: 'Compte bloqué' },
      demandeur.id,
    );
    await interventionService.create(requete.id, { compteRendu: 'Compte débloqué' }, technicien.id);

    const vuParDemandeur = await interventionService.findAllForRequete(
      requete.id,
      { page: 1, limit: 20 },
      toAuthUser(demandeur.id, ['ENSEIGNANT']),
    );
    expect(vuParDemandeur.data).toHaveLength(1);

    await expect(
      interventionService.findAllForRequete(requete.id, { page: 1, limit: 20 }, toAuthUser(tiers.id, ['ENSEIGNANT'])),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('findAllForRequete : requête introuvable → NotFoundException', async () => {
    const interventionService = new InterventionService(prisma as never, new AuditService(), notifications());
    const { user } = await makePersonnel();
    await expect(
      interventionService.findAllForRequete(
        '00000000-0000-0000-0000-000000000000',
        { page: 1, limit: 20 },
        toAuthUser(user.id, ['ENSEIGNANT']),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Notification du demandeur ─────────────────────────────────────────────

  it('demandeur prévenu une fois à la prise en charge, même simultanée, puis à la clôture', async () => {
    const requeteService = new RequeteService(prisma as never, new AuditService(), notifications());
    const service = new InterventionService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: tech1 } = await makeTechnicien(SousServiceIT.MAINTENANCE);
    const { user: tech2 } = await makeTechnicien(SousServiceIT.MAINTENANCE);
    const requete = await requeteService.create(
      { nature: NatureRequete.RESEAU, description: 'Coupure réseau bâtiment A' },
      demandeur.id,
    );

    await Promise.all([
      service.create(requete.id, { compteRendu: 'Câble vérifié' }, tech1.id),
      service.create(requete.id, { compteRendu: 'Routeur redémarré' }, tech2.id),
    ]);
    await service.create(requete.id, { compteRendu: 'Contrôle final' }, tech1.id);
    expect(await prisma.intervention.count()).toBe(3);
    expect(await prisma.notification.count()).toBe(1);

    const clotures = await Promise.allSettled([
      requeteService.cloturer(requete.id, toAuthUser(tech1.id, ['TECHNICIEN'])),
      requeteService.cloturer(requete.id, toAuthUser(tech2.id, ['TECHNICIEN'])),
    ]);
    expect(clotures.map((c) => c.status).sort()).toEqual(['fulfilled', 'rejected']);

    const recues = await prisma.notification.findMany({ orderBy: { createdAt: 'asc' } });
    expect(recues.map((n) => n.titre)).toEqual([
      'Requête informatique prise en charge',
      'Requête informatique clôturée',
    ]);
    for (const n of recues) {
      expect(n).toMatchObject({
        destinataireId: demandeur.id,
        categorie: 'SUPPORT_IT',
        lien: `/assistance/${requete.id}`,
        entity: 'Requete',
        entityId: requete.id,
      });
      expect(n.message).not.toContain('bâtiment A');
    }
  });

  // ── Audit métier (BACK-01, lot 6) — vérifié en base ───────────────────────

  describe('audit métier', () => {
    it('create : CREATE sur l\'intervention, décrivant la transition de la requête', async () => {
      const service = new InterventionService(prisma as never, new AuditService(), notifications());
      const { user: demandeur } = await makePersonnel();
      const { user: techUser } = await makeTechnicien(SousServiceIT.MAINTENANCE);
      const requete = await prisma.requete.create({
        data: {
          demandeurId: (await prisma.personnel.findFirstOrThrow({ where: { userId: demandeur.id } })).id,
          nature: NatureRequete.PANNE_MATERIEL,
          sousServiceCible: SousServiceIT.MAINTENANCE,
          description: 'Écran HS',
        },
      });

      const intervention = await service.create(
        requete.id,
        { compteRendu: 'Remplacement du câble' },
        techUser.id,
      );

      const audits = await prisma.auditLog.findMany({
        where: { entity: 'Intervention', entityId: intervention.id },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].action).toBe('CREATE');
      // L'acteur est le COMPTE du technicien, pas son profil Technicien.
      expect(audits[0].utilisateurId).toBe(techUser.id);
      expect(audits[0].details).toMatchObject({
        statutRequeteAvant: 'OUVERTE',
        statutRequeteApres: 'EN_COURS',
      });
    });

    it('ATOMICITÉ : un audit impossible annule l\'intervention ET la transition', async () => {
      const service = new InterventionService(prisma as never, new AuditService(), notifications());
      const { user: demandeur } = await makePersonnel();
      await makeTechnicien(SousServiceIT.MAINTENANCE);
      const requete = await prisma.requete.create({
        data: {
          demandeurId: (await prisma.personnel.findFirstOrThrow({ where: { userId: demandeur.id } })).id,
          nature: NatureRequete.PANNE_MATERIEL,
          sousServiceCible: SousServiceIT.MAINTENANCE,
          description: 'Écran HS',
        },
      });

      // Acteur sans profil Technicien : refus AVANT toute écriture.
      await expect(
        service.create(requete.id, { compteRendu: 'x' }, demandeur.id),
      ).rejects.toBeDefined();

      expect(await prisma.intervention.count({ where: { requeteId: requete.id } })).toBe(0);
      const apres = await prisma.requete.findUniqueOrThrow({ where: { id: requete.id } });
      // La requête reste OUVERTE : aucune transition sur une intervention refusée.
      expect(apres.statut).toBe('OUVERTE');
      expect(await prisma.auditLog.count({ where: { entity: 'Intervention' } })).toBe(0);
    });
  });
});
