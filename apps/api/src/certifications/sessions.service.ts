import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma/prisma.service';
import { dateFr, versDate, versIso } from '../emploi-du-temps/horaires';
import { CertificatsService } from './certificats.service';
import type {
  AjouterJourneesDto,
  CreerSessionDto,
  ListSessionsQueryDto,
  ModifierSessionDto,
  PaginatedPresencesDto,
  PaginatedSessionsDto,
  RelevePresencesDto,
  SessionDetailDto,
  SessionDto,
} from './dto/certifications.dto';

type Tx = Prisma.TransactionClient;

const ENTITE = 'SessionCertifiante';
const SESSION_INTROUVABLE = 'Session introuvable';
const JOURNEE_INTROUVABLE = 'Journée introuvable';
/** Garde-fou : deux regroupements de deux semaines en font une vingtaine. */
export const JOURNEES_MAX = 100;

const SESSION_SELECT = {
  id: true,
  intitule: true,
  dateDebut: true,
  dateFin: true,
  assiduiteMinimum: true,
  version: true,
  _count: { select: { participants: true } },
} satisfies Prisma.SessionCertifianteSelect;

const versSession = ({
  _count,
  dateDebut,
  dateFin,
  ...reste
}: Prisma.SessionCertifianteGetPayload<{ select: typeof SESSION_SELECT }>): SessionDto => ({
  ...reste,
  dateDebut: versIso(dateDebut),
  dateFin: versIso(dateFin),
  participants: _count.participants,
});

/**
 * Sessions certifiantes et relevé des présences.
 *
 * L'assiduité se calcule sur les journées de la session : dès qu'un résultat
 * est prononcé, les journées et l'assiduité exigée ne changent plus. Les
 * écritures concernées prennent le verrou de la session.
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly certificats: CertificatsService,
  ) {}

  async lister(query: ListSessionsQueryDto): Promise<PaginatedSessionsDto> {
    const where: Prisma.SessionCertifianteWhereInput = query.q
      ? { intitule: { contains: query.q, mode: 'insensitive' } }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.sessionCertifiante.findMany({
        where,
        select: SESSION_SELECT,
        orderBy: [{ dateDebut: 'desc' }, { intitule: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.sessionCertifiante.count({ where }),
    ]);
    return { data: rows.map(versSession), meta: metaPagination(total, query.page, query.limit) };
  }

  async detail(id: string): Promise<SessionDetailDto> {
    const [session, journees, presents, reussites, certificatsADemander, registreDisponible] = await Promise.all([
      this.prisma.sessionCertifiante.findUnique({ where: { id }, select: SESSION_SELECT }),
      this.prisma.journeeCertification.findMany({
        where: { sessionId: id },
        select: { id: true, date: true, _count: { select: { presences: true } } },
        orderBy: { date: 'asc' },
        take: JOURNEES_MAX,
      }),
      this.prisma.presenceCertification.groupBy({
        by: ['journeeId'],
        where: { journee: { sessionId: id }, present: true },
        _count: true,
      }),
      this.prisma.participantCertification.count({ where: { sessionId: id, reussi: true } }),
      this.certificats.compterADemander(id),
      this.certificats.registreDisponible(),
    ]);
    if (!session) throw new NotFoundException(SESSION_INTROUVABLE);
    const parJournee = new Map(presents.map((p) => [p.journeeId, p._count]));
    return {
      ...versSession(session),
      journees: journees.map((j) => ({
        id: j.id,
        date: versIso(j.date),
        relevees: j._count.presences,
        presents: parJournee.get(j.id) ?? 0,
      })),
      reussites,
      certificatsADemander,
      registreDisponible,
    };
  }

  async creer(dto: CreerSessionDto, acteurId: string): Promise<SessionDetailDto> {
    const donnees = this.donnees(dto);
    const id = await this.prisma.$transaction(async (tx) => {
      const { id: cree } = await tx.sessionCertifiante.create({ data: donnees, select: { id: true } });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: ENTITE,
        entityId: cree,
        actorId: acteurId,
        details: this.resume(dto),
      });
      return cree;
    });
    return this.detail(id);
  }

  async modifier(id: string, dto: ModifierSessionDto, acteurId: string): Promise<SessionDetailDto> {
    const donnees = this.donnees(dto);
    await this.prisma.$transaction(async (tx) => {
      await this.verrouiller(tx, id);
      const avant = await tx.sessionCertifiante.findUniqueOrThrow({ where: { id }, select: SESSION_SELECT });
      if (avant.version !== dto.version) {
        throw new ConflictException('La session a été modifiée entre-temps : relire avant d’agir');
      }
      if (avant.assiduiteMinimum !== donnees.assiduiteMinimum) {
        await this.exigerSansResultat(tx, id, 'l’assiduité exigée ne change plus');
      }
      const dehors = await tx.journeeCertification.findFirst({
        where: { sessionId: id, OR: [{ date: { lt: donnees.dateDebut } }, { date: { gt: donnees.dateFin } }] },
        select: { date: true },
        orderBy: { date: 'asc' },
      });
      if (dehors) {
        throw new ConflictException(`La journée du ${dateFr(versIso(dehors.date))} serait hors de la session`);
      }
      await tx.sessionCertifiante.update({ where: { id }, data: { ...donnees, version: { increment: 1 } } });
      const { intitule, dateDebut, dateFin, assiduiteMinimum } = versSession(avant);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId: acteurId,
        details: { avant: { intitule, dateDebut, dateFin, assiduiteMinimum }, apres: this.resume(dto) },
      });
    });
    return this.detail(id);
  }

  // ── Journées ─────────────────────────────────────────────────────────────

  async ajouterJournees(id: string, dto: AjouterJourneesDto, acteurId: string): Promise<SessionDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.verrouiller(tx, id);
      await this.exigerSansResultat(tx, id, 'les journées ne changent plus');
      const session = await tx.sessionCertifiante.findUniqueOrThrow({
        where: { id },
        select: { dateDebut: true, dateFin: true, journees: { select: { date: true } } },
      });
      const [debut, fin] = [versIso(session.dateDebut), versIso(session.dateFin)];
      const dehors = dto.dates.find((d) => d < debut || d > fin);
      if (dehors) {
        throw new UnprocessableEntityException(
          `Le ${dateFr(dehors)} est hors de la session (${dateFr(debut)} au ${dateFr(fin)})`,
        );
      }
      const connues = new Set(session.journees.map((j) => versIso(j.date)));
      const deja = dto.dates.find((d) => connues.has(d));
      if (deja) throw new ConflictException(`Le ${dateFr(deja)} figure déjà dans la session`);
      if (connues.size + dto.dates.length > JOURNEES_MAX) {
        throw new UnprocessableEntityException(`${JOURNEES_MAX} journées au plus par session`);
      }
      await tx.journeeCertification.createMany({
        data: dto.dates.map((d) => ({ sessionId: id, date: versDate(d) })),
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId: acteurId,
        details: { journeesAjoutees: dto.dates },
      });
    });
    return this.detail(id);
  }

  /** Journée ajoutée par erreur : possible tant qu'aucune présence n'y est relevée. */
  async retirerJournee(journeeId: string, acteurId: string): Promise<SessionDetailDto> {
    const sessionId = await this.sessionDe(journeeId);
    await this.prisma.$transaction(async (tx) => {
      await this.verrouiller(tx, sessionId);
      await this.exigerSansResultat(tx, sessionId, 'les journées ne changent plus');
      const journee = await tx.journeeCertification.findUnique({
        where: { id: journeeId },
        select: { date: true, _count: { select: { presences: true } } },
      });
      if (!journee) throw new NotFoundException(JOURNEE_INTROUVABLE);
      if (journee._count.presences > 0) {
        throw new ConflictException('Des présences sont relevées ce jour-là : la journée ne se retire plus');
      }
      await tx.journeeCertification.delete({ where: { id: journeeId } });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: sessionId,
        actorId: acteurId,
        details: { journeeRetiree: versIso(journee.date) },
      });
    });
    return this.detail(sessionId);
  }

  // ── Présences ────────────────────────────────────────────────────────────

  async presences(journeeId: string, query: PaginationDto): Promise<PaginatedPresencesDto> {
    const sessionId = await this.sessionDe(journeeId);
    const [rows, total] = await Promise.all([
      this.prisma.participantCertification.findMany({
        where: { sessionId },
        select: {
          id: true,
          nom: true,
          prenom: true,
          reussi: true,
          presences: { where: { journeeId }, select: { present: true } },
        },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.participantCertification.count({ where: { sessionId } }),
    ]);
    return {
      data: rows.map((p) => ({
        participantId: p.id,
        nom: p.nom,
        prenom: p.prenom,
        present: p.presences[0]?.present ?? null,
        fige: p.reussi !== null,
      })),
      meta: metaPagination(total, query.page, query.limit),
    };
  }

  /** Relève ou corrige des présences ; l'audit garde chaque valeur changée. */
  async relever(journeeId: string, dto: RelevePresencesDto, acteurId: string): Promise<void> {
    const sessionId = await this.sessionDe(journeeId);
    const saisies = new Map(dto.presences.map((p) => [p.participantId, p.present]));
    const ids = [...saisies.keys()].sort();
    await this.prisma.$transaction(async (tx) => {
      // Verrous partagés avec le retrait de la journée, exclusifs avec le résultat du participant.
      await tx.$queryRaw`SELECT "id" FROM "JourneeCertification" WHERE "id" = ${journeeId} FOR KEY SHARE`;
      await tx.$queryRaw`
        SELECT "id" FROM "ParticipantCertification"
        WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
      const participants = await tx.participantCertification.findMany({
        where: { id: { in: ids }, sessionId },
        select: { id: true, nom: true, prenom: true, reussi: true },
      });
      if (participants.length !== ids.length) {
        throw new UnprocessableEntityException('Un des participants n’appartient pas à cette session');
      }
      const actuelles = await tx.presenceCertification.findMany({
        where: { journeeId, participantId: { in: ids } },
        select: { participantId: true, present: true },
      });
      const avant = new Map(actuelles.map((p) => [p.participantId, p.present]));
      const changees = ids.filter((id) => avant.get(id) !== saisies.get(id));
      const fige = participants.find((p) => p.reussi !== null && changees.includes(p.id));
      if (fige) {
        throw new ConflictException(
          `Le résultat de ${fige.prenom} ${fige.nom} est prononcé : sa présence ne change plus`,
        );
      }
      if (changees.length === 0) return;
      await tx.presenceCertification.deleteMany({ where: { journeeId, participantId: { in: changees } } });
      await tx.presenceCertification.createMany({
        data: changees.map((participantId) => ({ journeeId, participantId, present: saisies.get(participantId)! })),
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: sessionId,
        actorId: acteurId,
        details: {
          journeeId,
          presences: changees.map((id) => ({
            participantId: id,
            avant: avant.get(id) ?? null,
            apres: saisies.get(id)!,
          })),
        },
      });
    });
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private donnees(dto: CreerSessionDto) {
    if (dto.dateFin < dto.dateDebut) {
      throw new UnprocessableEntityException('La fin de la session doit suivre son début');
    }
    return {
      intitule: dto.intitule,
      dateDebut: versDate(dto.dateDebut),
      dateFin: versDate(dto.dateFin),
      assiduiteMinimum: dto.assiduiteMinimum ?? null,
    };
  }

  private resume(dto: CreerSessionDto) {
    const { intitule, dateDebut, dateFin } = dto;
    return { intitule, dateDebut, dateFin, assiduiteMinimum: dto.assiduiteMinimum ?? null };
  }

  private async sessionDe(journeeId: string): Promise<string> {
    const journee = await this.prisma.journeeCertification.findUnique({
      where: { id: journeeId },
      select: { sessionId: true },
    });
    if (!journee) throw new NotFoundException(JOURNEE_INTROUVABLE);
    return journee.sessionId;
  }

  private async verrouiller(tx: Tx, id: string): Promise<void> {
    const lignes = await tx.$queryRaw<unknown[]>`
      SELECT "id" FROM "SessionCertifiante" WHERE "id" = ${id} FOR UPDATE`;
    if (lignes.length === 0) throw new NotFoundException(SESSION_INTROUVABLE);
  }

  private async exigerSansResultat(tx: Tx, sessionId: string, consequence: string): Promise<void> {
    const prononce = await tx.participantCertification.count({ where: { sessionId, reussi: { not: null } } });
    if (prononce > 0) throw new ConflictException(`${prononce} résultat(s) déjà prononcé(s) : ${consequence}`);
  }
}
