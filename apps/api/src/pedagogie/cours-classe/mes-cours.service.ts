import { Injectable } from '@nestjs/common';
import { Prisma, StatutValidation } from '@prisma/client';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { LienMoodleService } from '../../lms-moodle/lien-moodle.service';
import { filtreClassesActivesDeLEtudiant } from '../../lms-moodle/moodle-sync.service';
import type { PaginatedMesCoursDto } from './dto/mes-cours.dto';

/**
 * Cours de l'étudiant connecté : cours approuvés de sa classe pour l'année
 * universitaire active, selon la même définition de l'étudiant actif que les
 * inscriptions Moodle et l'accès au lien Moodle.
 */
@Injectable()
export class MesCoursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly liensMoodle: LienMoodleService,
  ) {}

  async lister(userId: string, query: PaginationDto): Promise<PaginatedMesCoursDto> {
    const where: Prisma.CoursClasseWhereInput = {
      cours: { statutValidation: StatutValidation.APPROUVE },
      classe: filtreClassesActivesDeLEtudiant(userId),
    };
    const [lignes, total] = await Promise.all([
      this.prisma.coursClasse.findMany({
        where,
        select: {
          id: true,
          cours: {
            select: {
              codeCours: true,
              titre: true,
              enseignant: {
                select: { personnel: { select: { utilisateur: { select: { nom: true, prenom: true } } } } },
              },
            },
          },
          classe: { select: { libelle: true } },
        },
        orderBy: [{ cours: { titre: 'asc' } }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.coursClasse.count({ where }),
    ]);
    const liens = await this.liensMoodle.liensDisponibles(lignes.map((l) => l.id));

    return {
      data: lignes.map((l) => {
        const { nom, prenom } = l.cours.enseignant.personnel.utilisateur;
        return {
          id: l.id,
          coursCode: l.cours.codeCours,
          coursTitre: l.cours.titre,
          enseignant: `${prenom} ${nom}`,
          classeLibelle: l.classe.libelle,
          lienMoodle: liens.get(l.id) ?? null,
        };
      }),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }
}
