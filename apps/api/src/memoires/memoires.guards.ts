import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { MemoiresService } from './memoires.service';

/**
 * Liste de tous les mémoires (R-01) : rôles configurables, donc hors d'un
 * `@Roles(...)` statique. Les autres routes dépendent du mémoire (étudiant,
 * encadrant, jury, périmètre) : le service décide.
 */
@Injectable()
export class LectureMemoiresGuard implements CanActivate {
  constructor(private readonly memoires: MemoiresService) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.memoires.rolesLecture();
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (!user?.roles?.some((role) => roles.includes(role))) {
      throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) : ${roles.join(', ')}`);
    }
    return true;
  }
}
