import { SetMetadata } from '@nestjs/common';

export const ROUTE_PUBLIQUE = 'routePublique';

/**
 * Exempte une route de la garde du secret de service. Réservé à `/health`,
 * qui ne renvoie aucune donnée sensible.
 */
export const Public = () => SetMetadata(ROUTE_PUBLIQUE, true);
