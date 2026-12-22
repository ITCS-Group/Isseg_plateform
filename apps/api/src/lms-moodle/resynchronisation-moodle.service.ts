import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import type {
  ResynchronisationMoodleResponseDto,
  ResynchroniserMoodleDto,
} from './dto/resynchroniser-moodle.dto';
import { MoodleSyncService } from './moodle-sync.service';

/**
 * Relance manuelle d'une synchronisation Moodle par un ADMIN : réémet les
 * événements d'un compte ou d'un cours-classe (le microservice est
 * idempotent, rejouer ne crée aucun doublon dans Moodle). Les événements et
 * l'entrée d'audit sont écrits dans la même transaction.
 */
@Injectable()
export class ResynchronisationMoodleService {
  private readonly logger = new Logger(ResynchronisationMoodleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly moodle: MoodleSyncService,
  ) {}

  async resynchroniser(
    dto: ResynchroniserMoodleDto,
    actorId: string,
  ): Promise<ResynchronisationMoodleResponseDto> {
    if (!this.moodle.estActif()) {
      throw new ConflictException('Synchronisation Moodle désactivée (LMS_MOODLE_ACTIF=false).');
    }

    const evenements = await this.prisma.$transaction(
      async (tx) => {
        const resultat =
          dto.type === 'UTILISATEUR'
            ? await this.moodle.resynchroniserUtilisateur(tx, dto.id)
            : await this.moodle.resynchroniserCoursClasse(tx, dto.id);

        if (resultat.statut === 'INTROUVABLE') {
          throw new NotFoundException(
            dto.type === 'UTILISATEUR'
              ? `Utilisateur introuvable (id: ${dto.id})`
              : `Cours-classe introuvable (id: ${dto.id})`,
          );
        }
        if (resultat.statut === 'NON_ELIGIBLE') {
          throw new UnprocessableEntityException(resultat.motif);
        }

        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'SynchronisationMoodle',
          entityId: dto.id,
          actorId,
          details: { type: dto.type, evenements: resultat.evenements },
        });

        return resultat.evenements;
      },
      // Un cours-classe entraîne la lecture de la classe entière : délai
      // explicite, compatible avec une base distante lente.
      { timeout: 15_000, maxWait: 5_000 },
    );

    this.logger.log(`Resynchronisation Moodle ${dto.type} ${dto.id} : ${evenements} événement(s)`);
    return { type: dto.type, id: dto.id, evenements };
  }
}
