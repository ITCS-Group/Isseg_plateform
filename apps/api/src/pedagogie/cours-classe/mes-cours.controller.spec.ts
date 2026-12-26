import { INestApplication, VersioningType } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { CoursClasseModule } from './cours-classe.module';
import { CoursClasseService } from './cours-classe.service';
import { MesCoursController } from './mes-cours.controller';
import { MesCoursService } from './mes-cours.service';

/** L'ordre des contrôleurs est celui du module : `mes-cours` ne doit pas tomber sur `:id`. */
describe('GET /cours-classes/mes-cours', () => {
  const mesCours = { lister: jest.fn().mockResolvedValue({ data: [], meta: {} }) };
  const coursClasses = { findOne: jest.fn() };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, CoursClasseModule),
      providers: [
        { provide: MesCoursService, useValue: mesCours },
        { provide: CoursClasseService, useValue: coursClasses },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.use((req: { user?: { id: string } }, _res: unknown, next: () => void) => {
      req.user = { id: 'compte-1' };
      next();
    });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.listen(0, '127.0.0.1');
  });
  afterAll(() => app.close());

  it('atteint les cours du compte connecté, pas la fiche d’un cours-classe', async () => {
    const reponse = await fetch(`${await app.getUrl()}/v1/cours-classes/mes-cours`);
    expect(reponse.status).toBe(200);
    expect(mesCours.lister).toHaveBeenCalledWith('compte-1', expect.anything());
    expect(coursClasses.findOne).not.toHaveBeenCalled();
  });

  it('est réservée au rôle ETUDIANT', () => {
    const roles = new Reflector().getAllAndOverride(ROLES_KEY, [
      MesCoursController.prototype.lister,
      MesCoursController,
    ]);
    expect(roles).toEqual(['ETUDIANT']);
  });
});
