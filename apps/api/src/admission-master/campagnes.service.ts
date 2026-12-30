import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, StatutCandidature } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { versDate, versIso } from '../emploi-du-temps/horaires';
import { CONFIG_ADMISSION_MASTER, type ConfigAdmissionMaster } from './admission-master.config';
import type {
  CampagneDetailDto,
  CampagneDto,
  CreerCampagneDto,
  ListCampagnesQueryDto,
  ModifierCampagneDto,
  PaginatedCampagnesDto,
} from './dto/admission-master.dto';

const ENTITE = 'CampagneAdmission';
const INTROUVABLE = "Campagne d'admission introuvable";

export const CAMPAGNE_SELECT = {
  id: true,
  filiereId: true,
  anneeId: true,
  places: true,
  dateLimite: true,
  fraisDossier: true,
  version: true,
  filiere: { select: { nom: true } },
  annee: { select: { libelle: true } },
} satisfies Prisma.CampagneAdmissionSelect;

export const versCampagne = ({
  filiere,
  annee,
  dateLimite,
  ...reste
}: Prisma.CampagneAdmissionGetPayload<{ select: typeof CAMPAGNE_SELECT }>): CampagneDto => ({
  ...reste,
  filiereNom: filiere.nom,
  anneeLibelle: annee.libelle,
  dateLimite: versIso(dateLimite),
});

/** Campagnes d'admission : un programme, une année, des places et des pièces à fournir. */
@Injectable()
export class CampagnesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(CONFIG_ADMISSION_MASTER) private readonly config: ConfigAdmissionMaster,
  ) {}

  async lister(query: ListCampagnesQueryDto): Promise<PaginatedCampagnesDto> {
    const where: Prisma.CampagneAdmissionWhereInput = { anneeId: query.anneeId };
    const [rows, total] = await Promise.all([
      this.prisma.campagneAdmission.findMany({
        where,
        select: CAMPAGNE_SELECT,
        orderBy: [{ annee: { dateDebut: 'desc' } }, { filiere: { nom: 'asc' } }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.campagneAdmission.count({ where }),
    ]);
    return { data: rows.map(versCampagne), meta: metaPagination(total, query.page, query.limit) };
  }

  async detail(id: string): Promise<CampagneDetailDto> {
    const [campagne, groupes] = await Promise.all([
      this.prisma.campagneAdmission.findUnique({
        where: { id },
        select: {
          ...CAMPAGNE_SELECT,
          pieces: { select: { id: true, libelle: true, obligatoire: true }, orderBy: { ordre: 'asc' } },
        },
      }),
      this.prisma.candidatureMaster.groupBy({ by: ['statut'], where: { campagneId: id }, _count: true }),
    ]);
    if (!campagne) throw new NotFoundException(INTROUVABLE);
    const { pieces, ...reste } = campagne;
    return {
      ...versCampagne(reste),
      pieces,
      compteurs: Object.fromEntries(groupes.map((g) => [g.statut, g._count])),
      moyenneMinimum: this.config.moyenneMinimum,
      poidsEcrit: this.config.poidsEcrit,
    };
  }

  async creer(dto: CreerCampagneDto, acteurId: string): Promise<CampagneDetailDto> {
    if (dto.pieces.some((p) => p.id)) {
      throw new UnprocessableEntityException('Une nouvelle campagne ne reprend pas de pièce existante : retirer les id');
    }
    const id = await this.prisma.$transaction(async (tx) => {
      const [filiere, annee, doublon] = await Promise.all([
        tx.filiere.count({ where: { id: dto.filiereId } }),
        tx.anneeUniversitaire.count({ where: { id: dto.anneeId } }),
        tx.campagneAdmission.count({ where: { filiereId: dto.filiereId, anneeId: dto.anneeId } }),
      ]);
      if (!filiere) throw new NotFoundException('Programme introuvable');
      if (!annee) throw new NotFoundException('Année universitaire introuvable');
      // Deux créations simultanées : l'index unique refuse la seconde (409 du filtre global).
      if (doublon) throw new ConflictException('Ce programme a déjà une campagne pour cette année');
      const campagne = await tx.campagneAdmission.create({
        data: {
          filiereId: dto.filiereId,
          anneeId: dto.anneeId,
          places: dto.places,
          dateLimite: versDate(dto.dateLimite),
          fraisDossier: dto.fraisDossier ?? null,
          pieces: {
            create: dto.pieces.map(({ libelle, obligatoire }, ordre) => ({ libelle, obligatoire, ordre })),
          },
        },
        select: { id: true },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: ENTITE,
        entityId: campagne.id,
        actorId: acteurId,
        details: { ...this.resume(dto), filiereId: dto.filiereId, anneeId: dto.anneeId },
      });
      return campagne.id;
    });
    return this.detail(id);
  }

  async modifier(id: string, dto: ModifierCampagneDto, acteurId: string): Promise<CampagneDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      // Même verrou que les décisions : les places ne passent pas sous les admis.
      await tx.$queryRaw`SELECT "id" FROM "CampagneAdmission" WHERE "id" = ${id} FOR UPDATE`;
      const campagne = await tx.campagneAdmission.findUnique({
        where: { id },
        select: {
          places: true,
          dateLimite: true,
          fraisDossier: true,
          version: true,
          pieces: { select: { id: true, libelle: true, _count: { select: { recues: true } } } },
        },
      });
      if (!campagne) throw new NotFoundException(INTROUVABLE);
      if (campagne.version !== dto.version) {
        throw new ConflictException('La campagne a été modifiée entre-temps : relire avant d’agir');
      }
      const admises = await tx.candidatureMaster.count({
        where: { campagneId: id, statut: StatutCandidature.ADMISE },
      });
      if (dto.places < admises) {
        throw new ConflictException(`${admises} candidat(s) déjà admis : le nombre de places ne peut pas être inférieur`);
      }

      const connues = new Set(campagne.pieces.map((p) => p.id));
      const gardees = new Set(dto.pieces.flatMap((p) => (p.id ? [p.id] : [])));
      if ([...gardees].some((pieceId) => !connues.has(pieceId))) {
        throw new UnprocessableEntityException('Une des pièces n’appartient pas à cette campagne');
      }
      const retirees = campagne.pieces.filter((p) => !gardees.has(p.id));
      const recue = retirees.find((p) => p._count.recues > 0);
      if (recue) {
        throw new ConflictException(`« ${recue.libelle} » a déjà été reçue d'un candidat : la rendre facultative plutôt`);
      }
      await tx.pieceAdmission.deleteMany({ where: { id: { in: retirees.map((p) => p.id) } } });
      for (const [ordre, { id: pieceId, libelle, obligatoire }] of dto.pieces.entries()) {
        const data = { libelle, obligatoire, ordre };
        if (pieceId) await tx.pieceAdmission.update({ where: { id: pieceId }, data });
        else await tx.pieceAdmission.create({ data: { ...data, campagneId: id } });
      }
      await tx.campagneAdmission.update({
        where: { id },
        data: {
          places: dto.places,
          dateLimite: versDate(dto.dateLimite),
          fraisDossier: dto.fraisDossier ?? null,
          version: { increment: 1 },
        },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId: acteurId,
        details: {
          avant: {
            places: campagne.places,
            dateLimite: versIso(campagne.dateLimite),
            fraisDossier: campagne.fraisDossier,
            pieces: campagne.pieces.length,
          },
          apres: this.resume(dto),
        },
      });
    });
    return this.detail(id);
  }

  private resume(dto: ModifierCampagneDto | CreerCampagneDto) {
    return {
      places: dto.places,
      dateLimite: dto.dateLimite,
      fraisDossier: dto.fraisDossier ?? null,
      pieces: dto.pieces.length,
    };
  }
}
