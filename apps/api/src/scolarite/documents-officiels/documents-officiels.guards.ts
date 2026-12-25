import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { DemandesDocumentsService } from './demandes-documents.service';
import { DiplomesService } from './diplomes.service';

/**
 * Gardes des documents officiels (S-05). Les rôles sont configurables
 * (`documents-officiels.config.ts`) : ils ne peuvent pas figurer dans un
 * `@Roles(...)` statique.
 */
function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Déposer une demande pour un étudiant et l'instruire. */
@Injectable()
export class InstructionDemandeGuard implements CanActivate {
  constructor(private readonly demandes: DemandesDocumentsService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.demandes.rolesInstruction(), 'instruire les demandes de documents');
  }
}

/** Consulter toutes les demandes. */
@Injectable()
export class LectureDemandeGuard implements CanActivate {
  constructor(private readonly demandes: DemandesDocumentsService) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = [...new Set([...this.demandes.rolesLecture(), ...this.demandes.rolesInstruction()])];
    return verifier(context, roles, 'consulter les demandes de documents');
  }
}

/** Élaborer, rejeter et délivrer les diplômes. */
@Injectable()
export class ElaborationDiplomeGuard implements CanActivate {
  constructor(private readonly diplomes: DiplomesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.diplomes.rolesElaboration(), 'élaborer les diplômes');
  }
}

/** Seconde signature des diplômes (direction). */
@Injectable()
export class SignatureDirectionDiplomeGuard implements CanActivate {
  constructor(private readonly diplomes: DiplomesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(
      context,
      this.diplomes.rolesSignatureDirection(),
      'signer les diplômes pour la direction',
    );
  }
}

/** Annuler un diplôme déjà signé par la direction. */
@Injectable()
export class AnnulationDiplomeGuard implements CanActivate {
  constructor(private readonly diplomes: DiplomesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.diplomes.rolesAnnulation(), 'annuler un diplôme signé');
  }
}

/** Liste des diplômes (le chef de département ne voit que son département). */
@Injectable()
export class ListeDiplomesGuard implements CanActivate {
  constructor(private readonly diplomes: DiplomesService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.diplomes.rolesListe(), 'consulter les diplômes');
  }
}
