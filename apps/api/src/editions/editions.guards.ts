import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { EditionsService } from './editions.service';

/**
 * Gardes des Éditions (E-01). Les rôles sont configurables
 * (`editions.config.ts`) : ils ne peuvent pas figurer dans un `@Roles(...)`
 * statique. Le catalogue des publications parues reste ouvert à tout compte
 * authentifié.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

@Injectable()
export class GestionEditionsGuard implements CanActivate {
  constructor(private readonly editions: EditionsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.editions.rolesGestion(), 'gérer les publications');
  }
}

@Injectable()
export class DecisionEditionsGuard implements CanActivate {
  constructor(private readonly editions: EditionsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.editions.rolesDecision(), 'enregistrer la décision du comité');
  }
}

@Injectable()
export class LectureEditionsGuard implements CanActivate {
  constructor(private readonly editions: EditionsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.editions.rolesLecture(), 'consulter les publications');
  }
}
