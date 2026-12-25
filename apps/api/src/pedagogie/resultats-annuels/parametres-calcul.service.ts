import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { detailsModification, metaPagination } from '../../academic/academic.helpers';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { ParametresDeCalcul, SeuilMention } from './calcul-resultats';
import {
  ListMaquettesQueryDto,
  ListParametresCalculQueryDto,
  MaquetteCoursDto,
  MaquetteCoursResponseDto,
  PaginatedMaquettesResponseDto,
  PaginatedParametresCalculResponseDto,
  ParametresCalculDto,
  ParametresCalculResponseDto,
} from './dto/parametres-calcul.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Client = PrismaService | Prisma.TransactionClient;

const PARAMETRES_SELECT = {
  id: true,
  filiereId: true,
  anneeId: true,
  poidsCC: true,
  poidsTP: true,
  poidsExamen: true,
  decimalesArrondi: true,
  modeArrondi: true,
  seuilValidationCours: true,
  regleRattrapage: true,
  noteManquante: true,
  mentions: true,
  version: true,
  updatedAt: true,
  filiere: { select: { code: true } },
  anneeUniversitaire: { select: { libelle: true } },
} satisfies Prisma.ParametresCalculResultatsSelect;

type ParametresRow = Prisma.ParametresCalculResultatsGetPayload<{ select: typeof PARAMETRES_SELECT }>;

/** Mentions telles que stockées (colonne JSON, forme contrôlée à l'écriture). */
type MentionStockee = { libelle: string; seuil: number };

/**
 * Paramètres de calcul des résultats (N-07), saisis par la DGA Études :
 * paramètres par filière et par année, maquette (coefficient, crédits) de
 * chaque cours d'une classe. Aucune valeur par défaut (décision D-03) : sans
 * paramètres saisis, le calcul est refusé (`parametresDeCalcul`).
 *
 * Écritures auditées dans leur transaction ; lectures non journalisées (des
 * règles de calcul, aucune donnée nominative).
 */
@Injectable()
export class ParametresCalculService {
  private readonly logger = new Logger(ParametresCalculService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Paramètres par filière et par année ───────────────────────────────────

  /**
   * Crée les paramètres d'une filière pour une année, ou les remplace. Un
   * remplacement exige la version lue (verrou optimiste) : des paramètres
   * modifiés changent tous les résultats calculés de la filière pour l'année.
   */
  async enregistrer(
    filiereId: string,
    anneeId: string,
    dto: ParametresCalculDto,
    user: Appelant,
  ): Promise<ParametresCalculResponseDto> {
    verifierCoherence(dto);
    const valeurs = {
      poidsCC: new Prisma.Decimal(dto.poidsCC),
      poidsTP: new Prisma.Decimal(dto.poidsTP),
      poidsExamen: new Prisma.Decimal(dto.poidsExamen),
      decimalesArrondi: dto.decimalesArrondi,
      modeArrondi: dto.modeArrondi,
      seuilValidationCours: new Prisma.Decimal(dto.seuilValidationCours),
      regleRattrapage: dto.regleRattrapage,
      noteManquante: dto.noteManquante,
      mentions: dto.mentions.map((m) => ({ libelle: m.libelle, seuil: m.seuil })),
    };

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const [filiere, annee] = await Promise.all([
          tx.filiere.findUnique({ where: { id: filiereId }, select: { id: true } }),
          tx.anneeUniversitaire.findUnique({ where: { id: anneeId }, select: { id: true } }),
        ]);
        if (!filiere) throw new NotFoundException(`Filière introuvable (id: ${filiereId})`);
        if (!annee) throw new NotFoundException(`Année universitaire introuvable (id: ${anneeId})`);

        const existant = await tx.parametresCalculResultats.findUnique({
          where: { filiereId_anneeId: { filiereId, anneeId } },
          select: PARAMETRES_SELECT,
        });

        if (!existant) {
          const cree = await tx.parametresCalculResultats.create({
            data: { filiereId, anneeId, ...valeurs },
            select: PARAMETRES_SELECT,
          });
          await this.audit.record(tx, {
            action: 'CREATE',
            entity: 'ParametresCalculResultats',
            entityId: cree.id,
            actorId: user.id,
            details: { filiereId, anneeId, ...valeursAuditables(cree) },
          });
          return cree;
        }

        if (dto.version === undefined) {
          throw new ConflictException(
            'Des paramètres existent déjà pour cette filière et cette année : indiquez la version lue pour les remplacer.',
          );
        }
        const { count } = await tx.parametresCalculResultats.updateMany({
          where: { id: existant.id, version: dto.version },
          data: { ...valeurs, version: { increment: 1 } },
        });
        if (count === 0) {
          throw new ConflictException(
            'Les paramètres ont été modifiés entre-temps (version différente) : rechargez-les.',
          );
        }
        const modifie = await tx.parametresCalculResultats.findUniqueOrThrow({
          where: { id: existant.id },
          select: PARAMETRES_SELECT,
        });
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'ParametresCalculResultats',
          entityId: existant.id,
          actorId: user.id,
          details: {
            ...detailsModification(valeursAuditables(existant), champsModifies(existant, modifie)),
            version: modifie.version,
          },
        });
        return modifie;
      });

      this.logger.log(
        `Paramètres de calcul ${row.id} (filière ${filiereId}, année ${anneeId}) par ${user.id}`,
      );
      return versReponse(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'Des paramètres ont été créés entre-temps pour cette filière et cette année : rechargez-les.',
        );
      }
      throw error;
    }
  }

  async lister(query: ListParametresCalculQueryDto): Promise<PaginatedParametresCalculResponseDto> {
    const where: Prisma.ParametresCalculResultatsWhereInput = {
      filiereId: query.filiereId,
      anneeId: query.anneeId,
    };
    const [rows, total] = await Promise.all([
      this.prisma.parametresCalculResultats.findMany({
        where,
        select: PARAMETRES_SELECT,
        orderBy: [{ anneeUniversitaire: { dateDebut: 'desc' } }, { filiere: { code: 'asc' } }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.parametresCalculResultats.count({ where }),
    ]);
    return { data: rows.map(versReponse), meta: metaPagination(total, query.page, query.limit) };
  }

  async lire(filiereId: string, anneeId: string): Promise<ParametresCalculResponseDto> {
    const row = await this.prisma.parametresCalculResultats.findUnique({
      where: { filiereId_anneeId: { filiereId, anneeId } },
      select: PARAMETRES_SELECT,
    });
    if (!row)
      throw new NotFoundException('Aucun paramètre de calcul saisi pour cette filière et cette année.');
    return versReponse(row);
  }

  /**
   * Paramètres prêts pour le calcul (`calcul-resultats.ts`). Sans paramètres
   * saisis : 409 explicite, jamais de valeur par défaut (D-03).
   */
  async parametresDeCalcul(client: Client, filiereId: string, anneeId: string): Promise<ParametresDeCalcul> {
    const row = await client.parametresCalculResultats.findUnique({
      where: { filiereId_anneeId: { filiereId, anneeId } },
      select: {
        poidsCC: true,
        poidsTP: true,
        poidsExamen: true,
        decimalesArrondi: true,
        modeArrondi: true,
        seuilValidationCours: true,
        regleRattrapage: true,
        noteManquante: true,
        mentions: true,
      },
    });
    if (!row) {
      throw new ConflictException(
        'Les paramètres de calcul de cette filière pour cette année n’ont pas été saisis par la DGA Études : ' +
          'les résultats ne peuvent pas être calculés (aucune règle par défaut, décision D-03).',
      );
    }
    return {
      poids: { CC: row.poidsCC, TP: row.poidsTP, EXAMEN: row.poidsExamen },
      decimalesArrondi: row.decimalesArrondi,
      modeArrondi: row.modeArrondi,
      seuilValidationCours: row.seuilValidationCours,
      regleRattrapage: row.regleRattrapage,
      noteManquante: row.noteManquante,
      mentions: lireMentions(row.mentions).map((m): SeuilMention => ({
        libelle: m.libelle,
        seuil: new Prisma.Decimal(m.seuil),
      })),
    };
  }

  // ── Maquette des cours ────────────────────────────────────────────────────

  /** Saisit ou remplace le coefficient et les crédits d'un cours d'une classe. */
  async enregistrerMaquette(
    coursClasseId: string,
    dto: MaquetteCoursDto,
    user: Appelant,
  ): Promise<MaquetteCoursResponseDto> {
    const coefficient = new Prisma.Decimal(dto.coefficient);
    const row = await this.prisma.$transaction(async (tx) => {
      const coursClasse = await tx.coursClasse.findUnique({
        where: { id: coursClasseId },
        select: { id: true, cours: { select: { codeCours: true, titre: true } } },
      });
      if (!coursClasse) throw new NotFoundException(`CoursClasse introuvable (id: ${coursClasseId})`);

      const existante = await tx.maquetteCoursClasse.findUnique({
        where: { coursClasseId },
        select: { id: true, coefficient: true, credits: true },
      });
      const maquette = await tx.maquetteCoursClasse.upsert({
        where: { coursClasseId },
        create: { coursClasseId, coefficient, credits: dto.credits },
        update: { coefficient, credits: dto.credits },
        select: { id: true, coefficient: true, credits: true },
      });
      const auditable = (m: { coefficient: Prisma.Decimal; credits: number }) => ({
        coefficient: m.coefficient.toString(),
        credits: m.credits,
      });
      await this.audit.record(tx, {
        action: existante ? 'UPDATE' : 'CREATE',
        entity: 'MaquetteCoursClasse',
        entityId: maquette.id,
        actorId: user.id,
        details: existante
          ? { coursClasseId, ...detailsModification(auditable(existante), auditable(maquette)) }
          : { coursClasseId, ...auditable(maquette) },
      });
      return { coursClasse, maquette };
    });

    return {
      coursClasseId,
      codeCours: row.coursClasse.cours.codeCours,
      titre: row.coursClasse.cours.titre,
      coefficient: row.maquette.coefficient.toNumber(),
      credits: row.maquette.credits,
    };
  }

  /** Cours d'une classe avec leur maquette (nulle tant qu'elle n'est pas saisie). */
  async listerMaquettes(query: ListMaquettesQueryDto): Promise<PaginatedMaquettesResponseDto> {
    const where: Prisma.CoursClasseWhereInput = { classeId: query.classeId };
    const [rows, total] = await Promise.all([
      this.prisma.coursClasse.findMany({
        where,
        select: {
          id: true,
          cours: { select: { codeCours: true, titre: true } },
          maquette: { select: { coefficient: true, credits: true } },
        },
        orderBy: [{ cours: { codeCours: 'asc' } }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.coursClasse.count({ where }),
    ]);
    return {
      data: rows.map((r) => ({
        coursClasseId: r.id,
        codeCours: r.cours.codeCours,
        titre: r.cours.titre,
        coefficient: r.maquette ? r.maquette.coefficient.toNumber() : null,
        credits: r.maquette ? r.maquette.credits : null,
      })),
      meta: metaPagination(total, query.page, query.limit),
    };
  }
}

/** Contrôles qui portent sur plusieurs champs (le DTO valide chaque champ). */
function verifierCoherence(dto: ParametresCalculDto): void {
  if (dto.poidsCC + dto.poidsTP + dto.poidsExamen <= 0) {
    throw new BadRequestException('Au moins un poids d’épreuve doit être strictement positif.');
  }
  const libelles = dto.mentions.map((m) => m.libelle.toLocaleLowerCase('fr'));
  if (new Set(libelles).size !== libelles.length) {
    throw new BadRequestException('Deux mentions portent le même libellé.');
  }
  const seuils = dto.mentions.map((m) => m.seuil);
  if (new Set(seuils).size !== seuils.length) {
    throw new BadRequestException('Deux mentions ont le même seuil.');
  }
}

function lireMentions(valeur: Prisma.JsonValue): MentionStockee[] {
  // Forme garantie à l'écriture (DTO validé, contrainte CHECK « tableau »).
  return Array.isArray(valeur) ? (valeur as unknown as MentionStockee[]) : [];
}

/** Valeurs des paramètres en types simples, pour le journal d'audit. */
function valeursAuditables(row: ParametresRow): Record<string, unknown> {
  return {
    poidsCC: row.poidsCC.toString(),
    poidsTP: row.poidsTP.toString(),
    poidsExamen: row.poidsExamen.toString(),
    decimalesArrondi: row.decimalesArrondi,
    modeArrondi: row.modeArrondi,
    seuilValidationCours: row.seuilValidationCours.toString(),
    regleRattrapage: row.regleRattrapage,
    noteManquante: row.noteManquante,
    mentions: JSON.stringify(lireMentions(row.mentions)),
  };
}

/** Valeurs après modification des seuls champs qui ont changé. */
function champsModifies(avant: ParametresRow, apres: ParametresRow): Record<string, unknown> {
  const a = valeursAuditables(avant);
  return Object.fromEntries(
    Object.entries(valeursAuditables(apres)).filter(([cle, valeur]) => a[cle] !== valeur),
  );
}

function versReponse(row: ParametresRow): ParametresCalculResponseDto {
  return {
    id: row.id,
    filiereId: row.filiereId,
    filiereCode: row.filiere.code,
    anneeId: row.anneeId,
    anneeLibelle: row.anneeUniversitaire.libelle,
    poidsCC: row.poidsCC.toNumber(),
    poidsTP: row.poidsTP.toNumber(),
    poidsExamen: row.poidsExamen.toNumber(),
    decimalesArrondi: row.decimalesArrondi,
    modeArrondi: row.modeArrondi,
    seuilValidationCours: row.seuilValidationCours.toNumber(),
    regleRattrapage: row.regleRattrapage,
    noteManquante: row.noteManquante,
    mentions: lireMentions(row.mentions),
    version: row.version,
    updatedAt: row.updatedAt,
  };
}
