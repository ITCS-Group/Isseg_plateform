import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { versDate, versIso } from '../emploi-du-temps/horaires';
import { calculerAssiduite, cleParticipant, obstacleReussite } from './assiduite';
import { CertificatsService, ENTITE_PARTICIPANT } from './certificats.service';
import type {
  CertificatDto,
  CreerParticipantDto,
  FiltreResultat,
  ListParticipantsQueryDto,
  ModifierParticipantDto,
  PaginatedParticipantsDto,
  ParticipantDto,
  PrononcerResultatDto,
} from './dto/certifications.dto';

type Tx = Prisma.TransactionClient;

const INTROUVABLE = 'Participant introuvable';
const CONCURRENCE = 'La fiche a été modifiée entre-temps : relire avant d’agir';
const FILTRES: Record<FiltreResultat, boolean | null> = { EN_ATTENTE: null, REUSSI: true, NON_REUSSI: false };

const PARTICIPANT_SELECT = {
  id: true,
  sessionId: true,
  nom: true,
  prenom: true,
  dateNaissance: true,
  telephone: true,
  email: true,
  etablissement: true,
  reussi: true,
  motif: true,
  decideLe: true,
  version: true,
  presences: { select: { present: true } },
  session: { select: { assiduiteMinimum: true, _count: { select: { journees: true } } } },
} satisfies Prisma.ParticipantCertificationSelect;

type Ligne = Prisma.ParticipantCertificationGetPayload<{ select: typeof PARTICIPANT_SELECT }>;

function versParticipant(ligne: Ligne, certificat: CertificatDto | null): ParticipantDto {
  const { presences, session, dateNaissance, ...reste } = ligne;
  const assiduite = calculerAssiduite(session._count.journees, presences);
  return {
    ...reste,
    dateNaissance: versIso(dateNaissance),
    assiduite,
    obstacle: ligne.reussi === null ? obstacleReussite(assiduite, session.assiduiteMinimum) : null,
    certificat,
  };
}

/**
 * Participants d'une session et résultat prononcé par le centre. L'audit ne
 * recopie ni l'identité ni le motif.
 */
@Injectable()
export class ParticipantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly certificats: CertificatsService,
  ) {}

  async lister(sessionId: string, query: ListParticipantsQueryDto): Promise<PaginatedParticipantsDto> {
    const contient = query.q ? { contains: query.q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.ParticipantCertificationWhereInput = {
      sessionId,
      ...(query.resultat && { reussi: FILTRES[query.resultat] }),
      ...(contient && { OR: [{ nom: contient }, { prenom: contient }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.participantCertification.findMany({
        where,
        select: PARTICIPANT_SELECT,
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.participantCertification.count({ where }),
    ]);
    const derniers = await this.certificats.derniers(rows.map((p) => p.id));
    return {
      data: rows.map((p) => versParticipant(p, derniers.get(p.id) ?? null)),
      meta: metaPagination(total, query.page, query.limit),
    };
  }

  async detail(id: string): Promise<ParticipantDto> {
    const [ligne, derniers] = await Promise.all([
      this.prisma.participantCertification.findUnique({ where: { id }, select: PARTICIPANT_SELECT }),
      this.certificats.derniers([id]),
    ]);
    if (!ligne) throw new NotFoundException(INTROUVABLE);
    return versParticipant(ligne, derniers.get(id) ?? null);
  }

  async inscrire(sessionId: string, dto: CreerParticipantDto, acteurId: string): Promise<ParticipantDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const session = await tx.sessionCertifiante.count({ where: { id: sessionId } });
      if (!session) throw new NotFoundException('Session introuvable');
      const donnees = this.identite(dto);
      await this.exigerUnique(tx, sessionId, donnees.cle);
      const { id: cree } = await tx.participantCertification.create({
        data: { ...donnees, sessionId },
        select: { id: true },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: ENTITE_PARTICIPANT,
        entityId: cree,
        actorId: acteurId,
        details: { sessionId },
      });
      return cree;
    });
    return this.detail(id);
  }

  async modifier(id: string, dto: ModifierParticipantDto, acteurId: string): Promise<ParticipantDto> {
    await this.prisma.$transaction(async (tx) => {
      const { sessionId } = await this.verrouiller(tx, id, dto.version, false);
      const donnees = this.identite(dto);
      await this.exigerUnique(tx, sessionId, donnees.cle, id);
      await tx.participantCertification.update({ where: { id }, data: { ...donnees, version: { increment: 1 } } });
      await this.tracer(tx, id, acteurId, { fiche: 'modifiée' });
    });
    return this.detail(id);
  }

  /** Inscription par erreur : possible tant qu'aucune présence n'est relevée. */
  async retirer(id: string, version: number, acteurId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const participant = await this.verrouiller(tx, id, version, false);
      if (participant.presences.length > 0) {
        throw new ConflictException('Des présences sont relevées : l’inscription ne se retire plus');
      }
      // Un certificat révoqué cite encore cette personne : la fiche reste.
      if ((await this.certificats.derniers([id], tx)).size > 0) {
        throw new ConflictException('Un certificat a été demandé pour cette personne : la fiche est conservée');
      }
      await tx.participantCertification.delete({ where: { id } });
      await this.audit.record(tx, {
        action: 'DELETE',
        entity: ENTITE_PARTICIPANT,
        entityId: id,
        actorId: acteurId,
        details: { sessionId: participant.sessionId },
      });
    });
  }

  async prononcer(id: string, dto: PrononcerResultatDto, acteurId: string): Promise<ParticipantDto> {
    await this.prisma.$transaction(async (tx) => {
      // La session d'abord : ses journées et l'assiduité exigée ne bougent plus pendant le calcul.
      await tx.$queryRaw`
        SELECT s."id" FROM "SessionCertifiante" s
        JOIN "ParticipantCertification" p ON p."sessionId" = s."id"
        WHERE p."id" = ${id} FOR SHARE OF s`;
      const participant = await this.verrouiller(tx, id, dto.version, false);
      const assiduite = calculerAssiduite(participant.session._count.journees, participant.presences);
      if (dto.reussi) {
        const obstacle = obstacleReussite(assiduite, participant.session.assiduiteMinimum);
        if (obstacle) throw new UnprocessableEntityException(obstacle);
      } else if (!dto.motif) {
        throw new UnprocessableEntityException('Motif obligatoire pour un échec');
      }
      await tx.participantCertification.update({
        where: { id },
        data: {
          reussi: dto.reussi,
          motif: dto.reussi ? null : dto.motif,
          decideLe: new Date(),
          version: { increment: 1 },
        },
      });
      await this.tracer(tx, id, acteurId, { resultat: dto.reussi ? 'REUSSI' : 'NON_REUSSI', assiduite: { ...assiduite } });
    });
    return this.detail(id);
  }

  /** Annule un résultat prononcé par erreur, sauf si un certificat est en vigueur. */
  async annulerResultat(id: string, version: number, acteurId: string): Promise<ParticipantDto> {
    await this.prisma.$transaction(async (tx) => {
      const participant = await this.verrouiller(tx, id, version, true);
      const certificat = (await this.certificats.derniers([id], tx)).get(id);
      if (certificat && !certificat.revoqueLe) {
        throw new ConflictException(
          `Le certificat ${certificat.numero} est en vigueur : l’administrateur doit d’abord le révoquer`,
        );
      }
      await tx.participantCertification.update({
        where: { id },
        data: { reussi: null, motif: null, decideLe: null, version: { increment: 1 } },
      });
      await this.tracer(tx, id, acteurId, { resultatAnnule: participant.reussi ? 'REUSSI' : 'NON_REUSSI' });
    });
    return this.detail(id);
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /** Verrouille la fiche, contrôle la version, et exige un résultat prononcé (ou non). */
  private async verrouiller(tx: Tx, id: string, version: number, prononce: boolean): Promise<Ligne> {
    await tx.$queryRaw`SELECT "id" FROM "ParticipantCertification" WHERE "id" = ${id} FOR UPDATE`;
    const ligne = await tx.participantCertification.findUnique({ where: { id }, select: PARTICIPANT_SELECT });
    if (!ligne) throw new NotFoundException(INTROUVABLE);
    if (ligne.version !== version) throw new ConflictException(CONCURRENCE);
    if ((ligne.reussi !== null) !== prononce) {
      throw new ConflictException(
        prononce ? 'Aucun résultat n’est prononcé' : 'Le résultat est déjà prononcé : l’annuler avant de changer la fiche',
      );
    }
    return ligne;
  }

  private identite(dto: CreerParticipantDto) {
    return {
      nom: dto.nom,
      prenom: dto.prenom,
      dateNaissance: versDate(dto.dateNaissance),
      telephone: dto.telephone ?? null,
      email: dto.email ?? null,
      etablissement: dto.etablissement ?? null,
      cle: cleParticipant(dto.nom, dto.prenom, dto.dateNaissance),
    };
  }

  /** Deux saisies simultanées : l'index unique refuse la seconde (409 du filtre global). */
  private async exigerUnique(tx: Tx, sessionId: string, cle: string, saufId?: string): Promise<void> {
    const autre = await tx.participantCertification.findUnique({
      where: { sessionId_cle: { sessionId, cle } },
      select: { id: true },
    });
    if (autre && autre.id !== saufId) throw new ConflictException('Cette personne est déjà inscrite à la session');
  }

  private tracer(tx: Tx, id: string, actorId: string, details: Prisma.InputJsonObject) {
    return this.audit.record(tx, { action: 'UPDATE', entity: ENTITE_PARTICIPANT, entityId: id, actorId, details });
  }
}
