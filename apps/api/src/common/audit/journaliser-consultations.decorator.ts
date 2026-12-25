import {
  applyDecorators,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { mergeMap, type Observable } from 'rxjs';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from './audit.service';
import { type AuditEntity, CONSULTATION_SANS_PERIMETRE } from './audit.types';

export const CLE_CONSULTATIONS = 'consultations-journalisees';

/**
 * Journalise (action `READ`) chaque lecture GET aboutie d'un contrôleur.
 *
 * Posé sur la route et non dans le service : les services relisent le détail
 * après chaque écriture, ce qui ajouterait de fausses consultations. Une
 * lecture refusée ou en erreur ne rend aucune donnée : elle n'est pas tracée.
 * La trace est écrite avant de rendre la réponse, et son échec fait échouer la
 * requête (même principe que `AuditService.recordConsultation`).
 */
@Injectable()
export class JournalConsultationsInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const requete = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    if (requete.method !== 'GET') return next.handle();
    const entity = this.reflector.get<AuditEntity>(CLE_CONSULTATIONS, context.getClass());

    return next.handle().pipe(
      mergeMap(async (reponse: unknown) => {
        const lignes = (reponse as { data?: unknown } | null)?.data;
        const filtres = { ...requete.query };
        await this.audit.recordConsultation(this.prisma, {
          entity,
          entityId: requete.params.id ?? CONSULTATION_SANS_PERIMETRE,
          actorId: requete.user?.id,
          details: {
            objet: context.getHandler().name,
            ...(Object.keys(filtres).length > 0 && { filtres }),
            ...(Array.isArray(lignes) && { lignes: lignes.length }),
          },
        });
        return reponse;
      }),
    );
  }
}

/**
 * À poser sur un contrôleur de données sensibles (REGLES § 5.3) : toutes ses
 * routes GET, présentes et futures, sont journalisées sur l'entité donnée.
 */
export function JournaliserConsultations(entity: AuditEntity): ClassDecorator {
  return applyDecorators(
    SetMetadata(CLE_CONSULTATIONS, entity),
    UseInterceptors(JournalConsultationsInterceptor),
  );
}
