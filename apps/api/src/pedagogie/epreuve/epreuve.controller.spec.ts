import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { EpreuveController } from './epreuve.controller';

/**
 * Vérifie les métadonnées @Roles() RÉELLEMENT enregistrées sur le controller,
 * via Reflector (même mécanisme que RolesGuard) — pas une constante dupliquée
 * dans le test. Échoue si les rôles du controller changent involontairement.
 */
describe('EpreuveController — RBAC (métadonnées @Roles)', () => {
  const reflector = new Reflector();

  it('classe : ADMIN par défaut', () => {
    const roles = reflector.get<string[]>(ROLES_KEY, EpreuveController);
    expect(roles).toEqual(['ADMIN']);
  });

  it('findAll : ADMIN, DGA_ETUDES, CHEF_DEPARTEMENT, ENSEIGNANT', () => {
    const roles = reflector.get<string[]>(ROLES_KEY, EpreuveController.prototype.findAll);
    expect(roles).toEqual(['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT']);
  });

  it('create : ADMIN, DGA_ETUDES, ENSEIGNANT', () => {
    const roles = reflector.get<string[]>(ROLES_KEY, EpreuveController.prototype.create);
    expect(roles).toEqual(['ADMIN', 'DGA_ETUDES', 'ENSEIGNANT']);
  });

  it('findOne : ADMIN, DGA_ETUDES, CHEF_DEPARTEMENT, ENSEIGNANT', () => {
    const roles = reflector.get<string[]>(ROLES_KEY, EpreuveController.prototype.findOne);
    expect(roles).toEqual(['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT']);
  });

  it('remove : ADMIN, ENSEIGNANT (le service vérifie le titulaire)', () => {
    const roles = reflector.get<string[]>(ROLES_KEY, EpreuveController.prototype.remove);
    expect(roles).toEqual(['ADMIN', 'ENSEIGNANT']);
  });
});
