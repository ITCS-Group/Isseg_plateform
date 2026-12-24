import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { LiquidationsService } from './liquidations.service';

/**
 * Gardes des liquidations et mandats (F-04). Les rôles sont configurables
 * (`liquidations.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique. La séparation des tâches est vérifiée par le service.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Établissement du bon de liquidation (DAF). */
@Injectable()
export class CreationLiquidationGuard implements CanActivate {
  constructor(private readonly liquidations: LiquidationsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.liquidations.rolesCreation(), 'établir une liquidation');
  }
}

/** Suivi du mandat : prêt à payer, payé, annulé (agence comptable). */
@Injectable()
export class SuiviMandatGuard implements CanActivate {
  constructor(private readonly liquidations: LiquidationsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.liquidations.rolesMandat(), 'suivre les mandats');
  }
}

/** Consultation. */
@Injectable()
export class LectureLiquidationGuard implements CanActivate {
  constructor(private readonly liquidations: LiquidationsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.liquidations.rolesLecture(), 'consulter les liquidations');
  }
}
