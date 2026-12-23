import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { DECORATORS } from '@nestjs/swagger/dist/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES_A_PERIMETRE } from '../perimetre/perimetre.service';
import {
  ROLES_ECRITURE_SECTIONS,
  ROLES_LECTURE_REFERENTIELS,
  ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS,
  ROLES_LECTURE_SECTIONS,
} from '../academic.roles';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { CreateSectionAcademiqueDto } from './dto/create-section-academique.dto';
import { ListSectionAcademiqueQueryDto } from './dto/list-section-academique-query.dto';
import { UpdateSectionAcademiqueDto } from './dto/update-section-academique.dto';
import { SectionAcademiqueController } from './section-academique.controller';
import { SectionAcademiqueService } from './section-academique.service';

const METHODES = [
  'findAll',
  'findOne',
  'create',
  'update',
  'designerChef',
  'retirerChef',
] as const;

/** Rôles effectifs d'une route, calculés comme le `RolesGuard`. */
function rolesEffectifs(methode: (typeof METHODES)[number]): string[] | undefined {
  return new Reflector().getAllAndOverride<string[]>(ROLES_KEY, [
    SectionAcademiqueController.prototype[methode],
    SectionAcademiqueController,
  ]);
}

describe('SectionAcademiqueController — RBAC, routes et Swagger', () => {
  const prototype = SectionAcademiqueController.prototype;

  it('chemin de base : sections, version 1', () => {
    expect(Reflect.getMetadata(PATH_METADATA, SectionAcademiqueController)).toBe('sections');
    expect(Reflect.getMetadata(VERSION_METADATA, SectionAcademiqueController)).toBe('1');
  });

  it('écriture : ADMIN et DGA_ETUDES ; lecture : référentiels + CHEF_SECTION et SECRETAIRE_DEPARTEMENT', () => {
    expect([...ROLES_ECRITURE_SECTIONS]).toEqual(['ADMIN', 'DGA_ETUDES']);
    expect([...ROLES_LECTURE_SECTIONS]).toEqual([
      ...ROLES_LECTURE_REFERENTIELS,
      'CHEF_SECTION',
      'SECRETAIRE_DEPARTEMENT',
    ]);
  });

  it('chaque rôle de lecture est soit sans restriction, soit restreint à un périmètre (aucun trou)', () => {
    for (const role of ROLES_LECTURE_SECTIONS) {
      const couvert =
        (ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS as readonly string[]).includes(role) ||
        (ROLES_A_PERIMETRE as readonly string[]).includes(role);
      expect({ role, couvert }).toEqual({ role, couvert: true });
    }
  });

  it.each(['findAll', 'findOne'] as const)('%s : rôles de lecture', (methode) => {
    expect(rolesEffectifs(methode)).toEqual([...ROLES_LECTURE_SECTIONS]);
  });

  it.each(['create', 'update', 'designerChef', 'retirerChef'] as const)(
    '%s : ADMIN et DGA_ETUDES uniquement (jamais les rôles à périmètre)',
    (methode) => {
      const roles = rolesEffectifs(methode) ?? [];
      expect(roles).toEqual(['ADMIN', 'DGA_ETUDES']);
      for (const role of ['CHEF_DEPARTEMENT', 'CHEF_SECTION', 'SECRETAIRE_DEPARTEMENT', 'SCOLARITE']) {
        expect(roles).not.toContain(role);
      }
    },
  );

  it('routes exposées : aucune suppression de section (seul le chef se retire)', () => {
    const routes = METHODES.map((methode) => ({
      methode: Reflect.getMetadata(METHOD_METADATA, prototype[methode]) as RequestMethod,
      chemin: Reflect.getMetadata(PATH_METADATA, prototype[methode]) as string,
    }));

    expect(routes).toEqual([
      { methode: RequestMethod.GET, chemin: '/' },
      { methode: RequestMethod.GET, chemin: ':id' },
      { methode: RequestMethod.POST, chemin: '/' },
      { methode: RequestMethod.PATCH, chemin: ':id' },
      { methode: RequestMethod.PUT, chemin: ':id/chef-section' },
      { methode: RequestMethod.DELETE, chemin: ':id/chef-section' },
    ]);
    const autres = Object.getOwnPropertyNames(prototype).filter(
      (nom) => nom !== 'constructor' && !(METHODES as readonly string[]).includes(nom),
    );
    expect(autres).toEqual([]);
  });

  it('aucune route @Public', () => {
    const reflector = new Reflector();
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, SectionAcademiqueController)).toBeUndefined();
    for (const methode of METHODES) {
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, prototype[methode])).toBeUndefined();
    }
  });

  it('Swagger : @ApiTags, @ApiBearerAuth(\'JWT\') et @ApiOperation sur chaque route', () => {
    expect(Reflect.getMetadata(DECORATORS.API_TAGS, SectionAcademiqueController)).toEqual([
      'Référentiels académiques — Sections',
    ]);
    expect(Reflect.getMetadata(DECORATORS.API_SECURITY, SectionAcademiqueController)).toEqual([
      { JWT: [] },
    ]);
    for (const methode of METHODES) {
      const operation = Reflect.getMetadata(DECORATORS.API_OPERATION, prototype[methode]) as
        | { summary?: string }
        | undefined;
      expect(operation?.summary).toEqual(expect.any(String));
    }
  });
});

describe('SectionAcademiqueController — délégation au service', () => {
  const user = {
    id: 'chef-1',
    email: 'chef@isseg.local',
    nom: 'N',
    prenom: 'P',
    estActif: true,
    roles: ['CHEF_SECTION'],
    permissions: [],
  };

  it('lectures : la requête, l\'id et l\'appelant complet (rôles) sont transmis', async () => {
    const service = {
      findAll: jest.fn().mockResolvedValue({ data: [] }),
      findOne: jest.fn().mockResolvedValue({ id: 's-1' }),
    };
    const controller = new SectionAcademiqueController(service as unknown as SectionAcademiqueService);
    const query = { page: 1, limit: 20 };

    await controller.findAll(query, user);
    await controller.findOne('s-1', user);

    expect(service.findAll).toHaveBeenCalledWith(query, user);
    expect(service.findOne).toHaveBeenCalledWith('s-1', user);
  });

  it('écritures : l\'identifiant de l\'acteur est transmis', async () => {
    const service = {
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      designerChef: jest.fn().mockResolvedValue({}),
      retirerChef: jest.fn().mockResolvedValue({}),
    };
    const controller = new SectionAcademiqueController(service as unknown as SectionAcademiqueService);
    const dto = { code: 'SEC-1', libelle: 'Section', departementId: 'dep-1' };

    await controller.create(dto, 'acteur-1');
    await controller.update('s-1', { actif: false }, 'acteur-1');
    await controller.designerChef('s-1', { personnelId: 'pers-1' }, 'acteur-1');
    await controller.retirerChef('s-1', 'acteur-1');

    expect(service.create).toHaveBeenCalledWith(dto, 'acteur-1');
    expect(service.update).toHaveBeenCalledWith('s-1', { actif: false }, 'acteur-1');
    expect(service.designerChef).toHaveBeenCalledWith('s-1', 'pers-1', 'acteur-1');
    expect(service.retirerChef).toHaveBeenCalledWith('s-1', 'acteur-1');
  });
});

describe('DTO des sections', () => {
  const UUID = '11111111-1111-4111-8111-111111111111';

  it.each([
    ['true', true],
    ['false', false],
  ])('liste : operationnelle et actif lus sur la valeur brute (%s)', async (brut, attendu) => {
    // Conversion implicite globale simulée : "false" deviendrait true sans lecture brute.
    const query = plainToInstance(
      ListSectionAcademiqueQueryDto,
      { operationnelle: brut, actif: brut },
      { enableImplicitConversion: true },
    );

    expect(query.operationnelle).toBe(attendu);
    expect(query.actif).toBe(attendu);
    expect(await validate(query)).toEqual([]);
  });

  it('liste : une valeur booléenne invalide est refusée', async () => {
    const query = plainToInstance(ListSectionAcademiqueQueryDto, { actif: 'peut-etre' });
    const erreurs = await validate(query);
    expect(erreurs.map((e) => e.property)).toContain('actif');
  });

  it('création : code en majuscules et département obligatoires', async () => {
    const invalide = plainToInstance(CreateSectionAcademiqueDto, { code: 'sec-1', libelle: 'x' });
    const proprietes = (await validate(invalide)).map((e) => e.property);
    expect(proprietes).toEqual(expect.arrayContaining(['code', 'departementId']));

    const valide = plainToInstance(CreateSectionAcademiqueDto, {
      code: 'SEC-1',
      libelle: 'Section',
      departementId: UUID,
    });
    expect(await validate(valide)).toEqual([]);
  });

  it('modification : null explicite refusé sur les colonnes non nulles', async () => {
    const dto = plainToInstance(UpdateSectionAcademiqueDto, { libelle: null, actif: null });
    const proprietes = (await validate(dto)).map((e) => e.property);
    expect(proprietes).toEqual(expect.arrayContaining(['libelle', 'actif']));
  });
});
