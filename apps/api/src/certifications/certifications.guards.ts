import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CONFIG_CERTIFICATIONS, type ConfigCertifications, rolesConsultation } from './certifications.config';

/** Rôles configurables : ils ne peuvent pas figurer dans un `@Roles(...)` statique. */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

@Injectable()
export class LectureCertificationsGuard implements CanActivate {
  constructor(@Inject(CONFIG_CERTIFICATIONS) private readonly config: ConfigCertifications) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, rolesConsultation(this.config), 'consulter les certifications');
  }
}

@Injectable()
export class GestionCertificationsGuard implements CanActivate {
  constructor(@Inject(CONFIG_CERTIFICATIONS) private readonly config: ConfigCertifications) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.config.rolesGestion, 'gérer les certifications');
  }
}
