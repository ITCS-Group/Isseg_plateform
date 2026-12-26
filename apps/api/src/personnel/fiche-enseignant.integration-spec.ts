import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { makePerimetre } from '../../test/perimetre-test';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { FicheEnseignantDto } from './dto/fiche-enseignant.dto';
import { PersonnelService } from './personnel.service';

/** Fiche d'enseignant d'une personne, sur une vraie base. */
describe('PersonnelService — fiche d’enseignant', () => {
  let prisma: PrismaClient;
  let service: PersonnelService;
  let seq = 0;
  const RH = { id: 'rh', roles: ['RH'] };
  const FICHE = { specialite: 'Didactique des mathématiques', grade: 'Assistant' };

  async function personne(nom: string, actif = true) {
    const n = seq++;
    const compte = await prisma.utilisateur.create({
      data: { nom, prenom: 'Test', email: `ens.${n}@t.local`, motDePasseHash: 'x' },
    });
    return prisma.personnel.create({
      data: { userId: compte.id, matricule: `P-${n}`, poste: 'Agent', dateEmbauche: new Date('2020-01-01'), actif },
    });
  }
  const traces = () =>
    prisma.auditLog.findMany({ where: { entity: 'Enseignant' }, orderBy: { createdAt: 'asc' } });

  beforeAll(async () => {
    prisma = await createTestPrisma();
    service = new PersonnelService(prisma as never, new AuditService(), makePerimetre({}));
  });
  beforeEach(() => truncateAll(prisma));
  afterAll(() => prisma.$disconnect());

  it('crée la fiche, la renvoie avec la personne et la journalise', async () => {
    const p = await personne('Bah');
    const auteur = await personne('Camara');

    const reponse = await service.definirEnseignant(p.id, FICHE, auteur.userId);

    expect(reponse.enseignant).toEqual({ id: expect.any(String), ...FICHE });
    expect(await service.findOne(p.id, RH)).toEqual(reponse);
    const [trace] = await traces();
    expect(trace).toMatchObject({
      action: 'CREATE',
      entityId: reponse.enseignant?.id,
      utilisateurId: auteur.userId,
      details: { personnelId: p.id, ...FICHE },
    });
  });

  it('remplace la fiche en gardant son identifiant ; la même demande ne réécrit rien', async () => {
    const p = await personne('Bah');
    const creee = await service.definirEnseignant(p.id, FICHE, p.userId);

    const promue = await service.definirEnseignant(p.id, { ...FICHE, grade: 'Maître-assistant' }, p.userId);
    await service.definirEnseignant(p.id, { ...FICHE, grade: 'Maître-assistant' }, p.userId);

    expect(promue.enseignant).toEqual({ ...creee.enseignant, grade: 'Maître-assistant' });
    const journal = await traces();
    expect(journal.map((t) => t.action)).toEqual(['CREATE', 'UPDATE']);
    expect(journal[1].details).toMatchObject({ avant: FICHE, apres: { ...FICHE, grade: 'Maître-assistant' } });
  });

  it('deux créations simultanées aboutissent à une seule fiche', async () => {
    const p = await personne('Bah');

    await Promise.all([
      service.definirEnseignant(p.id, FICHE, p.userId),
      service.definirEnseignant(p.id, FICHE, p.userId),
    ]);

    expect(await prisma.enseignant.count()).toBe(1);
    expect(await traces()).toHaveLength(1);
  });

  it('refuse une personne inconnue ou désactivée, mais laisse corriger une fiche existante', async () => {
    await expect(service.definirEnseignant('inconnu', FICHE, 'x')).rejects.toThrow(NotFoundException);
    const parti = await personne('Parti', false);
    await expect(service.definirEnseignant(parti.id, FICHE, parti.userId)).rejects.toThrow(ConflictException);
    expect(await prisma.enseignant.count()).toBe(0);

    const p = await personne('Bah');
    await service.definirEnseignant(p.id, FICHE, p.userId);
    await prisma.personnel.update({ where: { id: p.id }, data: { actif: false } });
    const corrigee = await service.definirEnseignant(p.id, { ...FICHE, grade: 'Professeur' }, p.userId);
    expect(corrigee.enseignant?.grade).toBe('Professeur');
  });

  it('filtre les enseignants et les autres', async () => {
    const enseignant = await personne('Bah');
    const agent = await personne('Sow');
    await service.definirEnseignant(enseignant.id, FICHE, enseignant.userId);
    const ids = async (filtre?: boolean) =>
      (await service.findAll({ page: 1, limit: 20, enseignant: filtre }, RH)).data.map((p) => p.id);

    expect(await ids(true)).toEqual([enseignant.id]);
    expect(await ids(false)).toEqual([agent.id]);
    expect(await ids()).toEqual([enseignant.id, agent.id]);
  });

  it('DTO : espaces retirés, champs vides, absents ou trop longs refusés', async () => {
    const lire = (corps: object) => plainToInstance(FicheEnseignantDto, corps);
    const dto = lire({ specialite: '  Didactique ', grade: ' Assistant ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto).toEqual({ specialite: 'Didactique', grade: 'Assistant' });
    expect(await validate(lire({ specialite: '   ', grade: 'a'.repeat(101) }))).toHaveLength(2);
    expect(await validate(lire({}))).toHaveLength(2);
  });
});
