import { Reflector } from '@nestjs/core';
import { StatutValidation } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { CoursScenarisesController } from './cours-scenarises.controller';
import { CreerCoursDto, DeciderCoursDto, ModifierCoursDto } from './dto/cours-scenarises.dto';

const COURS = {
  codeCours: 'SEDU-L3-S1-101',
  titre: 'Psychologie de l’éducation',
  description: 'Contenu',
  objectifsPedagogiques: 'Objectifs',
};

describe('CoursScenarisesController — rôles', () => {
  const roles = (methode: keyof CoursScenarisesController) =>
    new Reflector().getAllAndOverride<string[]>(ROLES_KEY, [
      CoursScenarisesController.prototype[methode],
      CoursScenarisesController,
    ]);

  it('lecture : ADMIN, DGA Études, chef de département, enseignant', () => {
    for (const methode of ['lister', 'detail'] as const) {
      expect(roles(methode)).toEqual(['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT']);
    }
  });

  it('saisie : sans ADMIN ; décision : DGA Études seule', () => {
    for (const methode of ['creer', 'modifier'] as const) {
      expect(roles(methode)).toEqual(['DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT']);
    }
    expect(roles('decider')).toEqual(['DGA_ETUDES']);
  });
});

describe('Corps des routes de cours', () => {
  const champs = async (type: new () => object, corps: object) =>
    (await validate(plainToInstance(type, corps))).map((e) => e.property).sort();

  it('création : textes sans espaces autour, code en majuscules, champs obligatoires', async () => {
    const dto = plainToInstance(CreerCoursDto, { ...COURS, codeCours: ' SEDU-1 ', titre: '  Titre ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto).toMatchObject({ codeCours: 'SEDU-1', titre: 'Titre' });

    expect(await champs(CreerCoursDto, { ...COURS, codeCours: 'sedu 1' })).toEqual(['codeCours']);
    expect(await champs(CreerCoursDto, { ...COURS, description: '   ' })).toEqual(['description']);
    expect(await champs(CreerCoursDto, { ...COURS, enseignantId: 'x' })).toEqual(['enseignantId']);
    expect(await champs(CreerCoursDto, {})).toEqual(['codeCours', 'description', 'objectifsPedagogiques', 'titre']);
    expect(await champs(ModifierCoursDto, COURS)).toEqual(['version']);
  });

  it('décision : motif exigé sauf pour approuver ; EN_ATTENTE n’est pas une décision', async () => {
    const decision = (corps: object) => champs(DeciderCoursDto, { version: 1, ...corps });
    expect(await decision({ decision: StatutValidation.APPROUVE })).toEqual([]);
    expect(await decision({ decision: StatutValidation.A_REVISER })).toEqual(['motif']);
    expect(await decision({ decision: StatutValidation.REJETE, motif: '  ' })).toEqual(['motif']);
    expect(await decision({ decision: StatutValidation.REJETE, motif: 'Doublon' })).toEqual([]);
    expect(await decision({ decision: StatutValidation.EN_ATTENTE, motif: 'x' })).toEqual(['decision']);
  });
});
