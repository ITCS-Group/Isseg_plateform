import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { MaquettesCoursController, ParametresCalculController } from './parametres-calcul.controller';
import type { ParametresCalculService } from './parametres-calcul.service';
import { ResultatsAnnuelsController } from './resultats-annuels.controller';
import type { ResultatsAnnuelsService } from './resultats-annuels.service';

const reflector = new Reflector();
const roles = (cible: object) => reflector.get<string[]>(ROLES_KEY, cible as never);
const LECTURE = [
  'DGA_ETUDES',
  'SCOLARITE',
  'DIRECTEUR_GENERAL',
  'CHEF_DEPARTEMENT',
  'CHEF_SECTION',
  'SECRETAIRE_DEPARTEMENT',
];
const USER = {
  id: 'u-1',
  email: 'e@t.local',
  nom: 'N',
  prenom: 'P',
  estActif: true,
  roles: ['ETUDIANT'],
  permissions: [],
};

describe('Contrôleurs N-07 — RBAC et routes', () => {
  it('paramètres : écriture DGA_ETUDES seule (ADMIN exclu), lecture des rôles pédagogiques', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ParametresCalculController)).toBe(
      'parametres-calcul-resultats',
    );
    expect(roles(ParametresCalculController)).toEqual(['DGA_ETUDES']);
    expect(roles(ParametresCalculController.prototype.enregistrer)).toBeUndefined();
    expect(Reflect.getMetadata(METHOD_METADATA, ParametresCalculController.prototype.enregistrer)).toBe(
      RequestMethod.PUT,
    );
    expect(roles(ParametresCalculController.prototype.lister)).toEqual(LECTURE);
    expect(roles(ParametresCalculController.prototype.lire)).toEqual(LECTURE);
  });

  it('maquettes : écriture DGA_ETUDES seule, lecture des rôles pédagogiques', () => {
    expect(Reflect.getMetadata(PATH_METADATA, MaquettesCoursController)).toBe('maquettes-cours');
    expect(roles(MaquettesCoursController)).toEqual(['DGA_ETUDES']);
    expect(roles(MaquettesCoursController.prototype.lister)).toEqual(LECTURE);
  });

  it('résultats : consultation sans ADMIN ni ENSEIGNANT ; « moi » réservé à ETUDIANT', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ResultatsAnnuelsController)).toBe('resultats-annuels');
    const consultation = roles(ResultatsAnnuelsController);
    expect(consultation).toEqual([
      'SCOLARITE',
      'DGA_ETUDES',
      'DIRECTEUR_GENERAL',
      'CHEF_DEPARTEMENT',
      'CHEF_SECTION',
      'SECRETAIRE_DEPARTEMENT',
    ]);
    expect(consultation).not.toContain('ADMIN');
    expect(roles(ResultatsAnnuelsController.prototype.mesResultats)).toEqual(['ETUDIANT']);
    expect(Reflect.getMetadata(PATH_METADATA, ResultatsAnnuelsController.prototype.resultatsClasse)).toBe(
      'classes/:classeId',
    );
  });

  it('délégation au service', async () => {
    const service = {
      mesResultats: jest.fn().mockResolvedValue({}),
      resultatsClasse: jest.fn().mockResolvedValue({}),
      resultatEtudiant: jest.fn().mockResolvedValue({}),
    };
    const controller = new ResultatsAnnuelsController(service as unknown as ResultatsAnnuelsService);
    await controller.mesResultats({ anneeId: 'a' }, USER);
    await controller.resultatsClasse('c', { anneeId: 'a', page: 1, limit: 20 }, USER);
    await controller.resultatEtudiant('e', { anneeId: 'a' }, USER);
    expect(service.mesResultats).toHaveBeenCalledWith('a', USER);
    expect(service.resultatsClasse).toHaveBeenCalledWith('c', { anneeId: 'a', page: 1, limit: 20 }, USER);
    expect(service.resultatEtudiant).toHaveBeenCalledWith('e', 'a', USER);

    const parametres = { enregistrer: jest.fn(), enregistrerMaquette: jest.fn() };
    const dto = {} as never;
    await new ParametresCalculController(parametres as unknown as ParametresCalculService).enregistrer(
      'f',
      'a',
      dto,
      USER,
    );
    await new MaquettesCoursController(parametres as unknown as ParametresCalculService).enregistrer(
      'cc',
      dto,
      USER,
    );
    expect(parametres.enregistrer).toHaveBeenCalledWith('f', 'a', dto, USER);
    expect(parametres.enregistrerMaquette).toHaveBeenCalledWith('cc', dto, USER);
  });
});
