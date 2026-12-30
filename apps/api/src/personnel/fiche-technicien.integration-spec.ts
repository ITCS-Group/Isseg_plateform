import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaClient, SousServiceIT } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { makePerimetre } from '../../test/perimetre-test';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { FicheTechnicienDto } from './dto/fiche-technicien.dto';
import { PersonnelService } from './personnel.service';

/** Rattachement d'une personne à un sous-service informatique, sur une vraie base. */
describe('PersonnelService — fiche de technicien', () => {
  let prisma: PrismaClient;
  let service: PersonnelService;
  let seq = 0;
  const { CYBER, MAINTENANCE } = SousServiceIT;

  async function personne(actif = true) {
    const n = seq++;
    const compte = await prisma.utilisateur.create({
      data: { nom: 'Diallo', prenom: 'Test', email: `tech.${n}@t.local`, motDePasseHash: 'x' },
    });
    return prisma.personnel.create({
      data: { userId: compte.id, matricule: `T-${n}`, poste: 'Agent', dateEmbauche: new Date('2020-01-01'), actif },
    });
  }
  const traces = () =>
    prisma.auditLog.findMany({ where: { entity: 'Technicien' }, orderBy: { createdAt: 'asc' } });

  beforeAll(async () => {
    prisma = await createTestPrisma();
    service = new PersonnelService(prisma as never, new AuditService(), makePerimetre({}));
  });
  beforeEach(() => truncateAll(prisma));
  afterAll(() => prisma.$disconnect());

  it('rattache la personne, la change de sous-service et journalise ; la même demande n’écrit rien', async () => {
    const p = await personne();
    const cree = await service.definirTechnicien(p.id, { sousService: CYBER }, p.userId);
    expect(cree.technicien).toEqual({ id: expect.any(String), sousService: CYBER });
    expect(await service.findOne(p.id, { id: 'rh', roles: ['RH'] })).toEqual(cree);

    const change = await service.definirTechnicien(p.id, { sousService: MAINTENANCE }, p.userId);
    await service.definirTechnicien(p.id, { sousService: MAINTENANCE }, p.userId);

    expect(change.technicien).toEqual({ id: cree.technicien?.id, sousService: MAINTENANCE });
    const journal = await traces();
    expect(journal.map((t) => t.action)).toEqual(['CREATE', 'UPDATE']);
    expect(journal[0].details).toMatchObject({ personnelId: p.id, sousService: CYBER });
    expect(journal[1].details).toMatchObject({
      avant: { sousService: CYBER },
      apres: { sousService: MAINTENANCE },
    });
  });

  it('deux demandes simultanées aboutissent à une seule fiche', async () => {
    const p = await personne();
    await Promise.all([
      service.definirTechnicien(p.id, { sousService: CYBER }, p.userId),
      service.definirTechnicien(p.id, { sousService: CYBER }, p.userId),
    ]);
    expect(await prisma.technicien.count()).toBe(1);
    expect(await traces()).toHaveLength(1);
  });

  it('refuse une personne inconnue ou désactivée', async () => {
    await expect(service.definirTechnicien('inconnu', { sousService: CYBER }, 'x')).rejects.toThrow(NotFoundException);
    const parti = await personne(false);
    await expect(service.definirTechnicien(parti.id, { sousService: CYBER }, parti.userId)).rejects.toThrow(
      ConflictException,
    );
    expect(await prisma.technicien.count()).toBe(0);
  });

  it('DTO : sous-service connu exigé', async () => {
    const erreurs = (corps: object) => validate(plainToInstance(FicheTechnicienDto, corps));
    expect(await erreurs({ sousService: 'CYBER' })).toHaveLength(0);
    expect(await erreurs({ sousService: 'IMPRESSION' })).toHaveLength(1);
    expect(await erreurs({})).toHaveLength(1);
  });
});
