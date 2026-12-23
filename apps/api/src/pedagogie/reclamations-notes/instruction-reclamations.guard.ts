import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { ReclamationsNotesService } from './reclamations-notes.service';

export const ROLES_RECLAMATIONS_EN_PLUS = 'rolesReclamationsEnPlus';

/**
 * Rôles statiques admis en plus des rôles d'instruction (configurables) par
 * `InstructionReclamationsGuard` sur une route donnée.
 */
export const RolesReclamationsEnPlus = (...roles: string[]) => SetMetadata(ROLES_RECLAMATIONS_EN_PLUS, roles);

/**
 * Garde des routes de réclamation ouvertes à la section (N-05).
 *
 * Les rôles qui instruisent sont ceux de l'étape SECTION du circuit
 * (`CIRCUIT_NOTES_ROLES_SECTION`, configurables) : ils ne peuvent pas figurer
 * dans un `@Roles(...)` statique. Ce garde refuse (403) tout compte qui n'a ni
 * un rôle d'instruction ni l'un des rôles ajoutés par
 * `@RolesReclamationsEnPlus(...)`. Le contrôle fin (périmètre, titulaire,
 * auteur de la réclamation) reste fait par `ReclamationsNotesService`.
 */
@Injectable()
export class InstructionReclamationsGuard implements CanActivate {
  constructor(
    private readonly reclamations: ReclamationsNotesService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    const enPlus =
      this.reflector.getAllAndOverride<string[] | undefined>(ROLES_RECLAMATIONS_EN_PLUS, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const admis = [...new Set([...this.reclamations.rolesInstruction(), ...enPlus])];
    if (!user?.roles?.some((role) => admis.includes(role))) {
      throw new ForbiddenException(`Accès refusé. Rôle(s) requis : ${admis.join(', ')}`);
    }
    return true;
  }
}
