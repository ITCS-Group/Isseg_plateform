import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { OutboxEventStatus, StatutValidation } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { PrismaService } from '../database/prisma/prisma.service';
import type { ConfigMoodle } from './moodle.config';
import { type EtatEnvoi, SuiviEnvoisService } from '../outbox/suivi-envois.service';
import { MOODLE_COURS_SYNC, MOODLE_INSCRIPTION_SYNC } from './moodle-sync.events';
import { CONFIG_MOODLE, filtreEtudiantsActifsDeClasse } from './moodle-sync.service';
import type { EtatMoodle, EtatMoodleResponseDto, LienMoodleResponseDto } from './dto/lien-moodle.response.dto';

/**
 * Rôles pédagogiques de lecture qui obtiennent le lien de tout cours-classe.
 *
 * Écart connu depuis B-03 : `pedagogie/cours-classe` restreint désormais
 * CHEF_DEPARTEMENT aux cours-classes des filières de son périmètre, mais ce
 * lien ne l'est pas encore (il ne révèle que l'adresse du cours Moodle, dont
 * Moodle contrôle lui-même l'accès). Point ouvert dans `STATUT_MODULES.md`.
 */
export const ROLES_LECTURE_PEDAGOGIQUE: readonly string[] = ['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT'];

/** Rôles admis par la route ; ENSEIGNANT et ETUDIANT sont ensuite restreints. */
export const ROLES_LIEN_MOODLE = [...ROLES_LECTURE_PEDAGOGIQUE, 'ENSEIGNANT', 'ETUDIANT'];

const MESSAGE_INDISPONIBLE = 'Lien Moodle indisponible pour ce cours-classe.';

/**
 * Lien par `idnumber` (= UUID du cours-classe, transmis à Moodle à la création
 * du cours) et non par nom abrégé : le code d'une classe est modifiable et le
 * microservice ne renomme pas un cours existant, alors que l'identifiant ne
 * change jamais.
 */
const adresseCours = (urlPublique: string, coursClasseId: string) =>
  `${urlPublique}/course/view.php?idnumber=${encodeURIComponent(coursClasseId)}`;

/** L'état le moins avancé l'emporte ; `null` : envoi jamais demandé. */
function combiner(etats: ReadonlyArray<EtatEnvoi | null>): EtatMoodle {
  if (etats.includes('ECHEC')) return 'ECHEC';
  if (etats.includes(null)) return 'NON_DEMANDE';
  if (etats.includes('EN_COURS')) return 'EN_COURS';
  return etats.includes('INDETERMINE') ? 'INDETERMINE' : 'DISPONIBLE';
}

/**
 * Lien vers le cours Moodle d'un cours-classe.
 *
 * Accès : rôles pédagogiques de lecture ; enseignant du cours ; étudiant
 * actif dans la classe (même définition que les inscriptions Moodle). Tout
 * autre appelant reçoit 403.
 *
 * Lien indisponible (404) : option désactivée, cours-classe introuvable,
 * cours non approuvé, ou aucune demande de création du cours Moodle en
 * attente ou traitée dans l'outbox (cours-classe créé avant l'activation de
 * l'option : à resynchroniser par un ADMIN).
 */
@Injectable()
export class LienMoodleService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONFIG_MOODLE) private readonly config: ConfigMoodle,
    private readonly suivi: SuiviEnvoisService,
  ) {}

  async lien(
    coursClasseId: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<LienMoodleResponseDto> {
    const urlPublique = this.config.urlPublique;
    if (!this.config.actif || !urlPublique) {
      throw new NotFoundException(MESSAGE_INDISPONIBLE);
    }

    const coursClasse = await this.lireAccessible(coursClasseId, user);
    if (coursClasse.cours.statutValidation !== StatutValidation.APPROUVE) {
      throw new NotFoundException(MESSAGE_INDISPONIBLE);
    }

    const demande = await this.prisma.outboxEvent.findFirst({
      where: {
        aggregateId: coursClasse.id,
        eventType: MOODLE_COURS_SYNC,
        status: { not: OutboxEventStatus.FAILED },
      },
      select: { id: true },
    });
    if (!demande) {
      throw new NotFoundException(MESSAGE_INDISPONIBLE);
    }

    return { url: adresseCours(urlPublique, coursClasse.id) };
  }

  /**
   * Où en est le cours dans Moodle, y compris quand il n'y est pas encore. Le
   * cours et l'inscription de son enseignant sont suivis ensemble : sans la
   * seconde, l'enseignant ouvrirait un cours où il n'a aucun droit.
   */
  async etat(
    coursClasseId: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<EtatMoodleResponseDto> {
    const coursClasse = await this.lireAccessible(coursClasseId, user);
    const urlPublique = this.config.urlPublique;
    if (!this.config.actif || !urlPublique) return { etat: 'INACTIF', url: null };
    if (coursClasse.cours.statutValidation !== StatutValidation.APPROUVE) {
      return { etat: 'COURS_NON_APPROUVE', url: null };
    }

    const etat = combiner(
      await Promise.all([
        this.suivi.dernierEtat(coursClasse.id, MOODLE_COURS_SYNC),
        this.suivi.dernierEtat(coursClasse.id, MOODLE_INSCRIPTION_SYNC, {
          path: ['utilisateurIdnumber'],
          equals: coursClasse.cours.enseignant.personnel.userId,
        }),
      ]),
    );
    const ouvrable = etat === 'DISPONIBLE' || etat === 'INDETERMINE';
    return { etat, url: ouvrable ? adresseCours(urlPublique, coursClasse.id) : null };
  }

  /** Cours-classe, après contrôle de l'accès de l'appelant. */
  private async lireAccessible(coursClasseId: string, user: Pick<AuthenticatedUser, 'id' | 'roles'>) {
    const coursClasse = await this.prisma.coursClasse.findUnique({
      where: { id: coursClasseId },
      select: {
        id: true,
        classeId: true,
        cours: {
          select: {
            statutValidation: true,
            enseignant: { select: { personnel: { select: { userId: true } } } },
          },
        },
      },
    });
    if (!coursClasse) {
      throw new NotFoundException(`Cours-classe introuvable (id: ${coursClasseId})`);
    }
    await this.verifierAcces(user, coursClasse.classeId, coursClasse.cours.enseignant.personnel.userId);
    return coursClasse;
  }

  /**
   * Adresses disponibles parmi plusieurs cours-classes, par identifiant, en une
   * seule requête. L'appelant a déjà vérifié l'accès et l'approbation des cours ;
   * la disponibilité suit la même règle que `lien`.
   */
  async liensDisponibles(coursClasseIds: string[]): Promise<Map<string, string>> {
    const urlPublique = this.config.urlPublique;
    if (!this.config.actif || !urlPublique || coursClasseIds.length === 0) return new Map();

    const demandes = await this.prisma.outboxEvent.findMany({
      where: {
        aggregateId: { in: coursClasseIds },
        eventType: MOODLE_COURS_SYNC,
        status: { not: OutboxEventStatus.FAILED },
      },
      select: { aggregateId: true },
      distinct: ['aggregateId'],
    });
    return new Map(demandes.map(({ aggregateId }) => [aggregateId, adresseCours(urlPublique, aggregateId)]));
  }

  private async verifierAcces(
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
    classeId: string,
    enseignantUserId: string,
  ): Promise<void> {
    if (user.roles.some((role) => ROLES_LECTURE_PEDAGOGIQUE.includes(role))) return;
    if (user.roles.includes('ENSEIGNANT') && user.id === enseignantUserId) return;
    if (user.roles.includes('ETUDIANT')) {
      const inscrit = await this.prisma.etudiant.count({
        where: { AND: [{ userId: user.id }, filtreEtudiantsActifsDeClasse(classeId)] },
      });
      if (inscrit > 0) return;
    }
    throw new ForbiddenException("Accès réservé à l'enseignant du cours et aux étudiants de la classe.");
  }
}
