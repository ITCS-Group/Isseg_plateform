import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, StatutInscriptionCoursSupportIT } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AttestationService } from '../attestations/attestation.service';
import { type AttestationInscriptionDto, REGISTRE_ATTESTATION_IT } from '../attestations/attestation.types';
import { CreateEvaluationSupportITDto } from './dto/create-evaluation.dto';
import { EvaluationSupportITResponseDto } from './dto/evaluation.response.dto';
import {
  InscriptionCoursSupportITResponseDto,
  PaginatedInscriptionCoursSupportITResponseDto,
} from './dto/inscription.response.dto';
import { ListInscriptionQueryDto } from './dto/list-inscription-query.dto';

const UNSCOPED_ROLES = ['ADMIN', 'RESPONSABLE_IT'];

const INSCRIPTION_SELECT = {
  id: true,
  participantId: true,
  coursId: true,
  statut: true,
  progression: true,
  createdAt: true,
  updatedAt: true,
  cours: { select: { titre: true } },
  participant: { select: { nom: true, prenom: true } },
  evaluation: { select: { statutReussite: true } },
} satisfies Prisma.InscriptionCoursSupportITSelect;

type InscriptionRow = Prisma.InscriptionCoursSupportITGetPayload<{ select: typeof INSCRIPTION_SELECT }>;

@Injectable()
export class InscriptionCoursSupportITService {
  private readonly logger = new Logger(InscriptionCoursSupportITService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly attestationService: AttestationService,
    private readonly audit: AuditService,
  ) {}

  // ── Inscription (self-service) ──────────────────────────────────────────

  /**
   * `participantId` est la personne INSCRITE, `actorId` celle qui réalise
   * l'inscription. Aujourd'hui le contrôleur passe le même utilisateur pour les
   * deux (auto-inscription), mais les deux notions restent distinctes : si une
   * inscription par un tiers est ouverte plus tard, seul le contrôleur change.
   */
  async enroll(
    coursId: string,
    participantId: string,
    actorId: string,
  ): Promise<InscriptionCoursSupportITResponseDto> {
    const cours = await this.prisma.coursSupportIT.findUnique({ where: { id: coursId } });
    if (!cours) {
      throw new NotFoundException(`Cours Support IT introuvable (id: ${coursId})`);
    }

    let row: InscriptionRow;
    try {
      row = await this.prisma.$transaction(async (tx) => {
        const inscription = await tx.inscriptionCoursSupportIT.create({
          data: { coursId, participantId },
          select: INSCRIPTION_SELECT,
        });

        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'InscriptionCoursSupportIT',
          entityId: inscription.id,
          actorId,
          details: { coursId, participantId, statut: inscription.statut },
        });

        return inscription;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Déjà inscrit à ce cours.');
      }
      throw e;
    }

    this.logger.log(`Inscription créée (coursId: ${coursId}, participantId: ${participantId})`);
    return this.toDto(row, null);
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListInscriptionQueryDto,
    user: AuthenticatedUser,
  ): Promise<PaginatedInscriptionCoursSupportITResponseDto> {
    const isUnscoped = user.roles.some((r) => UNSCOPED_ROLES.includes(r));
    const where = isUnscoped ? {} : { participantId: user.id };

    const [rows, total] = await Promise.all([
      this.prisma.inscriptionCoursSupportIT.findMany({
        where,
        select: INSCRIPTION_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.inscriptionCoursSupportIT.count({ where }),
    ]);

    const meta: PaginationMetaDto = {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
    const attestations = await this.attestationService.dernieres(rows.map((r) => r.id));
    return { data: rows.map((r) => this.toDto(r, attestations.get(r.id) ?? null)), meta };
  }

  async findOne(id: string, user: AuthenticatedUser): Promise<InscriptionCoursSupportITResponseDto> {
    const row = await this.prisma.inscriptionCoursSupportIT.findUnique({
      where: { id },
      select: INSCRIPTION_SELECT,
    });
    if (!row) {
      throw new NotFoundException(`Inscription introuvable (id: ${id})`);
    }

    const isUnscoped = user.roles.some((r) => UNSCOPED_ROLES.includes(r));
    if (!isUnscoped && row.participantId !== user.id) {
      throw new ForbiddenException("Vous n'avez pas accès à cette inscription.");
    }

    const attestations = await this.attestationService.dernieres([row.id]);
    return this.toDto(row, attestations.get(row.id) ?? null);
  }

  // ── Évaluation (RESPONSABLE_IT, saisie manuelle) ────────────────────────

  async evaluer(
    id: string,
    dto: CreateEvaluationSupportITDto,
    actorId: string,
  ): Promise<EvaluationSupportITResponseDto> {
    const inscription = await this.prisma.inscriptionCoursSupportIT.findUnique({
      where: { id },
      include: {
        cours: { select: { titre: true, niveau: true } },
        participant: { select: { nom: true, prenom: true } },
      },
    });
    if (!inscription) {
      throw new NotFoundException(`Inscription introuvable (id: ${id})`);
    }

    const existante = await this.prisma.evaluationSupportIT.findUnique({ where: { inscriptionId: id } });
    if (existante) {
      throw new ConflictException('Cette inscription a déjà été évaluée.');
    }

    const { evaluation, attestation } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.evaluationSupportIT.create({
        data: { inscriptionId: id, note: dto.note, statutReussite: dto.statutReussite },
      });
      await tx.inscriptionCoursSupportIT.update({
        where: { id },
        data: { statut: StatutInscriptionCoursSupportIT.TERMINE },
      });

      // La cible est l'INSCRIPTION évaluée. L'acteur est l'évaluateur, jamais
      // le participant. La note n'est pas journalisée : elle vit dans
      // EvaluationSupportIT, l'audit ne dit que « qui a évalué quoi, quand ».
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'InscriptionCoursSupportIT',
        entityId: id,
        actorId,
        details: {
          statutAvant: inscription.statut,
          statutApres: StatutInscriptionCoursSupportIT.TERMINE,
          reussite: dto.statutReussite,
        },
      });

      // Le registre est créé par l'ADMIN : son absence ne bloque pas la note,
      // l'attestation se demande alors plus tard (`demanderAttestation`).
      const attestable = dto.statutReussite && (await this.attestationService.registreDisponible(tx));
      return {
        evaluation: created,
        attestation: attestable
          ? await this.attestationService.demander(
              tx,
              {
                inscriptionId: id,
                participantNom: inscription.participant.nom,
                participantPrenom: inscription.participant.prenom,
                coursTitre: inscription.cours.titre,
                coursNiveau: inscription.cours.niveau,
                dateReussite: created.date,
              },
              actorId,
            )
          : undefined,
      };
    });

    this.logger.log(`Évaluation Support IT créée (inscriptionId: ${id}, réussite: ${dto.statutReussite})`);

    return {
      id: evaluation.id,
      inscriptionId: evaluation.inscriptionId,
      note: Number(evaluation.note),
      date: evaluation.date,
      statutReussite: evaluation.statutReussite,
      attestation,
    };
  }

  /**
   * Attestation d'une réussite déjà évaluée. Le verrou sur l'inscription
   * sérialise deux demandes : une attestation en vigueur est renvoyée, seule
   * une attestation révoquée (ou jamais demandée) en appelle une nouvelle.
   */
  async demanderAttestation(id: string, actorId: string): Promise<AttestationInscriptionDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "InscriptionCoursSupportIT" WHERE "id" = ${id} FOR UPDATE`;
      const inscription = await tx.inscriptionCoursSupportIT.findUnique({
        where: { id },
        select: {
          cours: { select: { titre: true, niveau: true } },
          participant: { select: { nom: true, prenom: true } },
          evaluation: { select: { statutReussite: true, date: true } },
        },
      });
      if (!inscription) throw new NotFoundException(`Inscription introuvable (id: ${id})`);
      if (!inscription.evaluation?.statutReussite) {
        throw new ConflictException("Aucune attestation : la formation n'a pas été réussie.");
      }

      const existante = (await this.attestationService.dernieres([id], tx)).get(id);
      if (existante && !existante.revoqueLe) return existante;

      if (!(await this.attestationService.registreDisponible(tx))) {
        throw new ConflictException(
          `Le registre de numérotation ${REGISTRE_ATTESTATION_IT} est absent ou inactif : ` +
            "l'administrateur doit le créer ou l'activer.",
        );
      }
      await this.attestationService.demander(
        tx,
        {
          inscriptionId: id,
          participantNom: inscription.participant.nom,
          participantPrenom: inscription.participant.prenom,
          coursTitre: inscription.cours.titre,
          coursNiveau: inscription.cours.niveau,
          dateReussite: inscription.evaluation.date,
        },
        actorId,
      );
      const demandee = (await this.attestationService.dernieres([id], tx)).get(id);
      if (!demandee) throw new Error(`Attestation non enregistrée pour l'inscription ${id}`);
      return demandee;
    });
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private toDto(
    row: InscriptionRow,
    attestation: AttestationInscriptionDto | null,
  ): InscriptionCoursSupportITResponseDto {
    return {
      id: row.id,
      participantId: row.participantId,
      participantNom: row.participant.nom,
      participantPrenom: row.participant.prenom,
      coursId: row.coursId,
      coursTitre: row.cours.titre,
      statut: row.statut,
      progression: row.progression,
      reussite: row.evaluation?.statutReussite ?? null,
      attestation,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
