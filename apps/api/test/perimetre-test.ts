import type { PerimetreAcademique, PerimetreService } from '../src/academic/perimetre/perimetre.service';

/**
 * `PerimetreService` simulé pour les tests des services de lecture (B-03),
 * avec le même contrat que le vrai service, sans base de données : `null`
 * (« tout ») si l'appelant détient un rôle sans restriction de la route, sinon
 * le périmètre fourni (listes vides par défaut : aucun accès).
 *
 * `makePerimetre({})` reproduit donc, pour les rôles sans restriction et pour
 * ENSEIGNANT seul, le comportement antérieur au filtre de périmètre.
 */
export function makePerimetre(perimetre: Partial<PerimetreAcademique>): PerimetreService {
  const complet: PerimetreAcademique = {
    departementIds: [],
    sectionIds: [],
    filiereIds: [],
    ...perimetre,
  };
  return {
    pour: jest.fn((user: { roles: string[] }, rolesSansRestriction: readonly string[]) =>
      Promise.resolve(
        user.roles.some((role) => rolesSansRestriction.includes(role)) ? null : complet,
      ),
    ),
  } as unknown as PerimetreService;
}
