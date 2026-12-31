import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { NatureRequete, PrismaClient, SousServiceIT, StatutRequete } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { RequeteService } from './requete.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;

const notifications = () => new NotificationsService(prisma as never, new AuditService());

async function makePersonnel() {
  const user = await prisma.utilisateur.create({
    data: { nom: 'Bah', prenom: 'Mamadou', email: uid('pers') + '@t.local', motDePasseHash: 'x' },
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

describe('Intégration — RequeteService (isseg_test)', () => {
  it('création : route automatiquement PANNE_MATERIEL vers MAINTENANCE', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user } = await makePersonnel();

    const result = await service.create(
      { nature: NatureRequete.PANNE_MATERIEL, description: 'Écran cassé en salle B12' },
      user.id,
    );

    expect(result.sousServiceCible).toBe(SousServiceIT.MAINTENANCE);
    expect(result.statut).toBe(StatutRequete.OUVERTE);

    const row = await prisma.requete.findUniqueOrThrow({ where: { id: result.id } });
    expect(row.demandeurId).not.toBeNull();
  });

  it('création : compte sans profil Personnel → ForbiddenException, rien en base', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const user = await prisma.utilisateur.create({
      data: { nom: 'Sans', prenom: 'Personnel', email: uid('np') + '@t.local', motDePasseHash: 'x' },
    });

    await expect(
      service.create({ nature: NatureRequete.AUTRE, description: 'Une requête quelconque' }, user.id),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.requete.count()).toBe(0);
  });

  it('findAll : le demandeur ne voit que ses propres requêtes', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user: demandeurA } = await makePersonnel();
    const { user: demandeurB } = await makePersonnel();

    await service.create({ nature: NatureRequete.AUTRE, description: 'Requête de A' }, demandeurA.id);
    await service.create({ nature: NatureRequete.AUTRE, description: 'Requête de B' }, demandeurB.id);

    const result = await service.findAll({ page: 1, limit: 20 }, toAuthUser(demandeurA.id, ['ENSEIGNANT']));
    expect(result.data).toHaveLength(1);
    expect(result.data[0].description).toBe('Requête de A');
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
  });

  it('findAll : TECHNICIEN ne voit que les requêtes de son sous-service', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: techMaintenance } = await makeTechnicien(SousServiceIT.MAINTENANCE);
    await makeTechnicien(SousServiceIT.CYBER);

    await service.create({ nature: NatureRequete.PANNE_MATERIEL, description: 'Panne A' }, demandeur.id);
    await service.create({ nature: NatureRequete.INCIDENT_SECURITE, description: 'Incident B' }, demandeur.id);

    const result = await service.findAll({ page: 1, limit: 20 }, toAuthUser(techMaintenance.id, ['TECHNICIEN']));
    expect(result.data).toHaveLength(1);
    expect(result.data[0].sousServiceCible).toBe(SousServiceIT.MAINTENANCE);
  });

  it('findAll mesRequetes : un technicien retrouve sa requête adressée à un autre sous-service', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user } = await makeTechnicien(SousServiceIT.CYBER);
    const autre = await makePersonnel();
    const sienne = await service.create({ nature: NatureRequete.PANNE_MATERIEL, description: 'Écran cassé' }, user.id);
    const aTraiter = await service.create(
      { nature: NatureRequete.INCIDENT_SECURITE, description: 'Message suspect' },
      autre.user.id,
    );

    const appelant = toAuthUser(user.id, ['TECHNICIEN']);
    const travail = await service.findAll({ page: 1, limit: 20 }, appelant);
    expect(travail.data.map((r) => r.id)).toEqual([aTraiter.id]);
    const miennes = await service.findAll({ page: 1, limit: 20, mesRequetes: true }, appelant);
    expect(miennes.data.map((r) => r.id)).toEqual([sienne.id]);
    expect(miennes.meta.total).toBe(1);
  });

  it('findOne : demandeur voit sa requête, mais pas un tiers ENSEIGNANT non lié', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: tiers } = await makePersonnel();

    const created = await service.create(
      { nature: NatureRequete.AUTRE, description: 'Requête privée' },
      demandeur.id,
    );

    await expect(service.findOne(created.id, toAuthUser(demandeur.id, ['ENSEIGNANT']))).resolves.toMatchObject({
      id: created.id,
    });
    await expect(service.findOne(created.id, toAuthUser(tiers.id, ['ENSEIGNANT']))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('cloturer : introuvable → NotFoundException', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user } = await makeTechnicien(SousServiceIT.CYBER);
    await expect(
      service.cloturer('00000000-0000-0000-0000-000000000000', toAuthUser(user.id, ['TECHNICIEN'])),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('OUVERTE → EN_COURS → CLOTUREE : aucune étape sautée, demandeur prévenu une fois par étape', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: autre } = await makePersonnel();
    const responsable = toAuthUser(autre.id, ['RESPONSABLE_IT']);
    const { id } = await service.create({ nature: NatureRequete.RESEAU, description: 'Coupure' }, demandeur.id);

    await expect(service.cloturer(id, responsable)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.requete.findUniqueOrThrow({ where: { id } })).toMatchObject({
      statut: 'OUVERTE',
      dateCloture: null,
    });

    const prises = await Promise.allSettled([
      service.prendreEnCharge(id, responsable),
      service.prendreEnCharge(id, responsable),
    ]);
    expect(prises.map((p) => p.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await service.findOne(id, responsable)).dateCloture).toBeNull();

    expect((await service.cloturer(id, responsable)).statut).toBe(StatutRequete.CLOTUREE);
    await expect(service.prendreEnCharge(id, responsable)).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.notification.count({ where: { destinataireId: demandeur.id } })).toBe(2);
  });

  it('cloturer : technicien du bon sous-service → statut CLOTUREE + dateCloture renseignée', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: technicien } = await makeTechnicien(SousServiceIT.MAINTENANCE);

    const created = await service.create(
      { nature: NatureRequete.PANNE_MATERIEL, description: 'Panne réseau salle A' },
      demandeur.id,
    );

    await service.prendreEnCharge(created.id, toAuthUser(technicien.id, ['TECHNICIEN']));
    const result = await service.cloturer(created.id, toAuthUser(technicien.id, ['TECHNICIEN']));
    expect(result.statut).toBe(StatutRequete.CLOTUREE);
    expect(result.dateCloture).not.toBeNull();
  });

  it('cloturer : déjà clôturée → ConflictException', async () => {
    const service = new RequeteService(prisma as never, new AuditService(), notifications());
    const { user: demandeur } = await makePersonnel();
    const { user: technicien } = await makeTechnicien(SousServiceIT.MAINTENANCE);

    const created = await service.create(
      { nature: NatureRequete.PANNE_MATERIEL, description: 'Panne réseau salle A' },
      demandeur.id,
    );
    await service.prendreEnCharge(created.id, toAuthUser(technicien.id, ['TECHNICIEN']));
    await service.cloturer(created.id, toAuthUser(technicien.id, ['TECHNICIEN']));

    await expect(
      service.cloturer(created.id, toAuthUser(technicien.id, ['TECHNICIEN'])),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  // ── Prise en charge et désignation d'un technicien ────────────────────────

  describe('désignation', () => {
    /** Technicien en activité : fiche, et rôle sur son compte. */
    async function technicienActif(sousService: SousServiceIT) {
      const t = await makeTechnicien(sousService);
      const role = await prisma.role.upsert({
        where: { nomRole: 'TECHNICIEN' },
        create: { nomRole: 'TECHNICIEN' },
        update: {},
      });
      await prisma.utilisateurRole.create({ data: { utilisateurId: t.user.id, roleId: role.id } });
      return t;
    }
    async function situation() {
      const service = new RequeteService(prisma as never, new AuditService(), notifications());
      const { user: demandeur } = await makePersonnel();
      const { user: chef } = await makePersonnel();
      const { id } = await service.create({ nature: NatureRequete.RESEAU, description: 'Coupure' }, demandeur.id);
      return { service, id, demandeur, chef, responsable: toAuthUser(chef.id, ['RESPONSABLE_IT']) };
    }
    const avis = (destinataireId: string) => prisma.notification.count({ where: { destinataireId } });
    const NOM = { nom: 'Bah', prenom: 'Mamadou' };

    it('prise en charge par le responsable : son nom et la date, personne de désigné', async () => {
      const { service, id, responsable } = await situation();
      const prise = await service.prendreEnCharge(id, responsable);
      expect(prise).toMatchObject({ priseEnChargePar: NOM, priseEnChargeLe: expect.any(Date), technicien: null });
    });

    it('prise en charge par un technicien : la requête lui est confiée', async () => {
      const { service, id } = await situation();
      const t = await technicienActif(SousServiceIT.MAINTENANCE);
      const prise = await service.prendreEnCharge(id, toAuthUser(t.user.id, ['TECHNICIEN']));
      expect(prise.technicien).toEqual({ id: t.technicien.id, ...NOM });
    });

    it('confier une requête ouverte la prend en charge et prévient les deux personnes', async () => {
      const { service, id, demandeur, chef, responsable } = await situation();
      const t = await technicienActif(SousServiceIT.MAINTENANCE);

      const confiee = await service.confier(id, t.technicien.id, responsable);
      expect(confiee).toMatchObject({
        statut: 'EN_COURS',
        priseEnChargePar: NOM,
        technicien: { id: t.technicien.id },
      });
      expect(await prisma.requete.findUniqueOrThrow({ where: { id } })).toMatchObject({ priseEnChargeParId: chef.id });
      expect([await avis(demandeur.id), await avis(t.user.id)]).toEqual([1, 1]);
      const recu = await prisma.notification.findFirstOrThrow({ where: { destinataireId: t.user.id } });
      expect(recu.lien).toBe(`/it/requetes/${id}`);

      // Même désignation : aucun nouvel avis, aucune trace de plus.
      const traces = await prisma.auditLog.count();
      await service.confier(id, t.technicien.id, responsable);
      expect([await avis(t.user.id), await prisma.auditLog.count()]).toEqual([1, traces]);
    });

    it('changer de technicien garde la prise en charge et ne prévient pas de nouveau le demandeur', async () => {
      const { service, id, demandeur, responsable } = await situation();
      const premier = await technicienActif(SousServiceIT.MAINTENANCE);
      const second = await technicienActif(SousServiceIT.MAINTENANCE);
      const avant = await service.confier(id, premier.technicien.id, responsable);

      const apres = await service.confier(id, second.technicien.id, responsable);
      expect(apres.technicien?.id).toBe(second.technicien.id);
      expect(apres.priseEnChargeLe).toEqual(avant.priseEnChargeLe);
      expect([await avis(demandeur.id), await avis(second.user.id)]).toEqual([1, 1]);
    });

    it('refuse un autre sous-service, une personne partie, un compte sans le rôle et une requête clôturée', async () => {
      const { service, id, responsable } = await situation();
      const cyber = await technicienActif(SousServiceIT.CYBER);
      const parti = await technicienActif(SousServiceIT.MAINTENANCE);
      await prisma.personnel.update({ where: { id: parti.personnel.id }, data: { actif: false } });
      const sansRole = await makeTechnicien(SousServiceIT.MAINTENANCE);
      for (const t of [cyber, parti, sansRole]) {
        await expect(service.confier(id, t.technicien.id, responsable)).rejects.toBeInstanceOf(ConflictException);
      }
      expect(await prisma.requete.findUniqueOrThrow({ where: { id } })).toMatchObject({ statut: 'OUVERTE' });
      await expect(service.confier('inconnue', cyber.technicien.id, responsable)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      const bon = await technicienActif(SousServiceIT.MAINTENANCE);
      await service.confier(id, bon.technicien.id, responsable);
      await service.cloturer(id, responsable);
      await expect(service.confier(id, bon.technicien.id, responsable)).rejects.toBeInstanceOf(ConflictException);
    });

    it('liste les seuls techniciens en activité du sous-service, avec leur charge', async () => {
      const { service, id, responsable } = await situation();
      const bon = await technicienActif(SousServiceIT.MAINTENANCE);
      await technicienActif(SousServiceIT.CYBER);
      await makeTechnicien(SousServiceIT.MAINTENANCE);
      await service.confier(id, bon.technicien.id, responsable);

      const { data, meta } = await service.techniciens(id, { page: 1, limit: 20 });
      expect(data).toEqual([{ id: bon.technicien.id, ...NOM, requetesEnCours: 1 }]);
      expect(meta.total).toBe(1);
    });
  });

  // ── Audit métier (BACK-01, lot 6) — vérifié en base ───────────────────────

  describe('audit métier', () => {
    async function auditsDe(entityId: string) {
      return prisma.auditLog.findMany({
        where: { entity: 'Requete', entityId },
        orderBy: { createdAt: 'asc' },
      });
    }

    it('create : l\'acteur est le COMPTE authentifié, pas le profil Personnel', async () => {
      const service = new RequeteService(prisma as never, new AuditService(), notifications());
      const { user, personnel } = await makePersonnel();

      const requete = await service.create(
        { nature: NatureRequete.PANNE_MATERIEL, description: 'Écran HS' },
        user.id,
      );

      const audits = await auditsDe(requete.id);
      expect(audits).toHaveLength(1);
      expect(audits[0].action).toBe('CREATE');
      // Deux identifiants pour la même personne : l'audit référence Utilisateur.
      expect(audits[0].utilisateurId).toBe(user.id);
      expect(audits[0].utilisateurId).not.toBe(personnel.id);
      expect(audits[0].details).toMatchObject({ demandeurPersonnelId: personnel.id });
    });

    it('cloturer : UPDATE décrivant la transition de statut', async () => {
      const service = new RequeteService(prisma as never, new AuditService(), notifications());
      const { user } = await makePersonnel();
      const { user: techUser } = await makeTechnicien(SousServiceIT.MAINTENANCE);

      const requete = await service.create(
        { nature: NatureRequete.PANNE_MATERIEL, description: 'Écran HS' },
        user.id,
      );
      await service.prendreEnCharge(requete.id, toAuthUser(techUser.id, ['RESPONSABLE_IT']));
      await service.cloturer(requete.id, toAuthUser(techUser.id, ['RESPONSABLE_IT']));

      const audits = await auditsDe(requete.id);
      expect(audits.map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'UPDATE']);
      expect(audits[2].utilisateurId).toBe(techUser.id);
      expect(audits[2].details).toMatchObject({ statutApres: 'CLOTUREE' });
    });

    it('ATOMICITÉ : un audit impossible annule la création de la requête', async () => {
      const service = new RequeteService(prisma as never, new AuditService(), notifications());
      const { user } = await makePersonnel();
      // Un compte sans profil Personnel serait refusé en amont : on force ici
      // l'échec de l'audit en passant un acteur absent de la table Utilisateur.
      await prisma.utilisateur.update({ where: { id: user.id }, data: { estActif: true } });

      const avant = await prisma.requete.count();
      await expect(
        service.create(
          { nature: NatureRequete.PANNE_MATERIEL, description: 'Test' },
          '00000000-0000-0000-0000-000000000000',
        ),
      ).rejects.toBeDefined();

      expect(await prisma.requete.count()).toBe(avant);
    });
  });
});
