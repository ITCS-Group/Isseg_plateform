import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MoodleConfig } from '../config/configuration';
import { MoodleClientService } from '../moodle-client/moodle-client.service';
import { DependanceAbsenteException, MoodleRejetException } from '../moodle-client/moodle-errors';
import {
  RoleInscription,
  SyncCategorieDto,
  SyncCoursDto,
  SyncDesinscriptionDto,
  SyncInscriptionDto,
  SyncUtilisateurDto,
} from './dto/sync.dto';

/*
 * Règles de correspondance ISSEG ↔ Moodle (première version) :
 * - le champ `idnumber` de chaque objet Moodle porte l'identifiant ISSEG
 *   (UUID) : c'est la seule clé de rapprochement, jamais le nom ni l'e-mail ;
 * - une catégorie Moodle par filière ; un cours Moodle par cours-classe ;
 * - les notes restent dans la plateforme ISSEG : rien ne remonte de Moodle.
 *
 * Idempotence : chaque opération cherche d'abord l'objet par `idnumber` et ne
 * crée que s'il est absent. Rejouer un appel (après un délai dépassé dont la
 * requête avait en fait abouti, par exemple) ne crée donc jamais de doublon.
 */

interface MoodleUtilisateur {
  id: number;
  idnumber?: string;
  firstname?: string;
  lastname?: string;
  email?: string;
}

interface MoodleCategorie {
  id: number;
  idnumber?: string;
}

interface MoodleCours {
  id: number;
  idnumber?: string;
}

/** Format du résumé de cours : texte brut (FORMAT_PLAIN de Moodle). */
const FORMAT_TEXTE_BRUT = 2;

export type OperationUtilisateur = 'CREE' | 'MIS_A_JOUR' | 'INCHANGE';
export type OperationCreation = 'CREE' | 'EXISTANT';

export interface ResultatUtilisateur {
  moodleId: number;
  operation: OperationUtilisateur;
}

export interface ResultatCreation {
  moodleId: number;
  operation: OperationCreation;
}

export interface ResultatInscription {
  moodleCoursId: number;
  moodleUtilisateurId: number;
  roleId: number;
  operation: 'INSCRIT';
}

export interface ResultatDesinscription {
  operation: 'DESINSCRIT' | 'DEJA_ABSENT';
}

@Injectable()
export class SyncService {
  private readonly moodle: MoodleConfig;

  constructor(
    private readonly client: MoodleClientService,
    config: ConfigService,
  ) {
    const moodle = config.get<MoodleConfig>('moodle');
    if (!moodle) {
      throw new Error('Configuration Moodle absente : ConfigModule non chargé.');
    }
    this.moodle = moodle;
  }

  // ---------------------------------------------------------------------------
  // Utilisateurs
  // ---------------------------------------------------------------------------

  async syncUtilisateur(dto: SyncUtilisateurDto): Promise<ResultatUtilisateur> {
    const email = dto.email.trim();
    const prenom = dto.prenom.trim();
    const nom = dto.nom.trim();

    const existant = await this.trouverUtilisateur(dto.idnumber);
    if (existant) {
      return this.mettreAJourSiNecessaire(existant, { email, prenom, nom });
    }

    try {
      const crees = await this.client.callFunction<Array<{ id: number }>>(
        'core_user_create_users',
        {
          users: [
            {
              username: email.toLowerCase(),
              auth: this.moodle.authMethod,
              // Moodle génère le mot de passe et l'envoie lui-même par e-mail :
              // aucun mot de passe ne transite par la plateforme.
              createpassword: 1,
              firstname: prenom,
              lastname: nom,
              email,
              idnumber: dto.idnumber,
            },
          ],
        },
      );
      return { moodleId: this.premierId(crees, 'core_user_create_users'), operation: 'CREE' };
    } catch (erreur) {
      // Course entre deux appels identiques : le compte a pu être créé entre
      // la recherche et la création. Une seule relecture, pas de réessai.
      const apresCoup = await this.relireApresRejet(erreur, () =>
        this.trouverUtilisateur(dto.idnumber),
      );
      return this.mettreAJourSiNecessaire(apresCoup, { email, prenom, nom });
    }
  }

  private async mettreAJourSiNecessaire(
    existant: MoodleUtilisateur,
    voulu: { email: string; prenom: string; nom: string },
  ): Promise<ResultatUtilisateur> {
    const modifications: Record<string, string> = {};
    if (existant.firstname !== voulu.prenom) modifications.firstname = voulu.prenom;
    if (existant.lastname !== voulu.nom) modifications.lastname = voulu.nom;
    if (existant.email !== voulu.email) modifications.email = voulu.email;

    if (Object.keys(modifications).length === 0) {
      return { moodleId: existant.id, operation: 'INCHANGE' };
    }
    // Le nom d'utilisateur Moodle n'est pas modifié : il reste l'e-mail
    // d'origine (voir README, points ouverts).
    await this.client.callFunction('core_user_update_users', {
      users: [{ id: existant.id, ...modifications }],
    });
    return { moodleId: existant.id, operation: 'MIS_A_JOUR' };
  }

  private async trouverUtilisateur(idnumber: string): Promise<MoodleUtilisateur | undefined> {
    const utilisateurs = await this.client.callFunction<MoodleUtilisateur[] | null>(
      'core_user_get_users_by_field',
      { field: 'idnumber', values: [idnumber] },
    );
    return this.unique(utilisateurs ?? [], idnumber, 'utilisateur');
  }

  // ---------------------------------------------------------------------------
  // Catégories (une par filière)
  // ---------------------------------------------------------------------------

  async syncCategorie(dto: SyncCategorieDto): Promise<ResultatCreation> {
    const existante = await this.trouverCategorie(dto.idnumber);
    if (existante) return { moodleId: existante.id, operation: 'EXISTANT' };

    try {
      const creees = await this.client.callFunction<Array<{ id: number }>>(
        'core_course_create_categories',
        {
          categories: [
            {
              name: dto.nom.trim(),
              parent: this.moodle.categorieRacineId,
              idnumber: dto.idnumber,
            },
          ],
        },
      );
      return {
        moodleId: this.premierId(creees, 'core_course_create_categories'),
        operation: 'CREE',
      };
    } catch (erreur) {
      const apresCoup = await this.relireApresRejet(erreur, () =>
        this.trouverCategorie(dto.idnumber),
      );
      return { moodleId: apresCoup.id, operation: 'EXISTANT' };
    }
  }

  private async trouverCategorie(idnumber: string): Promise<MoodleCategorie | undefined> {
    const categories = await this.client.callFunction<MoodleCategorie[] | null>(
      'core_course_get_categories',
      {
        criteria: [{ key: 'idnumber', value: idnumber }],
        // Sans ce paramètre, Moodle renvoie aussi toutes les sous-catégories.
        addsubcategories: 0,
      },
    );
    return this.unique(categories ?? [], idnumber, 'catégorie');
  }

  // ---------------------------------------------------------------------------
  // Cours (un par cours-classe)
  // ---------------------------------------------------------------------------

  async syncCours(dto: SyncCoursDto): Promise<ResultatCreation> {
    const existant = await this.trouverCours(dto.idnumber);
    // Pas de mise à jour d'un cours existant dans cette version.
    if (existant) return { moodleId: existant.id, operation: 'EXISTANT' };

    const categorie = await this.trouverCategorie(dto.categorieIdnumber);
    if (!categorie) {
      throw new DependanceAbsenteException(
        'CATEGORIE',
        dto.categorieIdnumber,
        "La catégorie Moodle de la filière n'existe pas : synchroniser d'abord la filière (POST /sync/categories).",
      );
    }

    try {
      const crees = await this.client.callFunction<Array<{ id: number }>>(
        'core_course_create_courses',
        {
          courses: [
            {
              fullname: dto.fullname.trim(),
              shortname: dto.shortname.trim(),
              categoryid: categorie.id,
              idnumber: dto.idnumber,
              summary: dto.resume?.trim() || undefined,
              summaryformat: dto.resume?.trim() ? FORMAT_TEXTE_BRUT : undefined,
            },
          ],
        },
      );
      return { moodleId: this.premierId(crees, 'core_course_create_courses'), operation: 'CREE' };
    } catch (erreur) {
      const apresCoup = await this.relireApresRejet(erreur, () => this.trouverCours(dto.idnumber));
      return { moodleId: apresCoup.id, operation: 'EXISTANT' };
    }
  }

  private async trouverCours(idnumber: string): Promise<MoodleCours | undefined> {
    const reponse = await this.client.callFunction<{ courses?: MoodleCours[] } | null>(
      'core_course_get_courses_by_field',
      { field: 'idnumber', value: idnumber },
    );
    return this.unique(reponse?.courses ?? [], idnumber, 'cours');
  }

  // ---------------------------------------------------------------------------
  // Inscriptions / désinscriptions
  // ---------------------------------------------------------------------------

  async inscrire(dto: SyncInscriptionDto): Promise<ResultatInscription> {
    const cours = await this.trouverCours(dto.coursIdnumber);
    if (!cours) {
      throw new DependanceAbsenteException(
        'COURS',
        dto.coursIdnumber,
        "Le cours Moodle n'existe pas : synchroniser d'abord le cours-classe (POST /sync/cours).",
      );
    }
    const utilisateur = await this.trouverUtilisateur(dto.utilisateurIdnumber);
    if (!utilisateur) {
      throw new DependanceAbsenteException(
        'UTILISATEUR',
        dto.utilisateurIdnumber,
        "Le compte Moodle n'existe pas : synchroniser d'abord l'utilisateur (POST /sync/utilisateurs).",
      );
    }

    const roleId = this.roleMoodle(dto.role);
    // enrol_manual_enrol_users est idempotent côté Moodle : réinscrire un
    // utilisateur déjà inscrit ne crée pas de doublon.
    await this.client.callFunction('enrol_manual_enrol_users', {
      enrolments: [{ roleid: roleId, userid: utilisateur.id, courseid: cours.id }],
    });
    return {
      moodleCoursId: cours.id,
      moodleUtilisateurId: utilisateur.id,
      roleId,
      operation: 'INSCRIT',
    };
  }

  async desinscrire(dto: SyncDesinscriptionDto): Promise<ResultatDesinscription> {
    // Cours ou compte absent de Moodle : l'utilisateur n'y est donc pas
    // inscrit, l'état voulu est déjà atteint.
    const cours = await this.trouverCours(dto.coursIdnumber);
    if (!cours) return { operation: 'DEJA_ABSENT' };
    const utilisateur = await this.trouverUtilisateur(dto.utilisateurIdnumber);
    if (!utilisateur) return { operation: 'DEJA_ABSENT' };

    // Moodle ne signale pas d'erreur si l'utilisateur n'était pas inscrit.
    await this.client.callFunction('enrol_manual_unenrol_users', {
      enrolments: [{ userid: utilisateur.id, courseid: cours.id }],
    });
    return { operation: 'DESINSCRIT' };
  }

  // ---------------------------------------------------------------------------
  // Outils
  // ---------------------------------------------------------------------------

  private roleMoodle(role: RoleInscription): number {
    return role === 'ENSEIGNANT' ? this.moodle.roleEnseignantId : this.moodle.roleEtudiantId;
  }

  /**
   * Écarte par prudence un objet dont l'idnumber renvoyé diffère de celui
   * cherché, et refuse l'ambiguïté (Moodle n'impose pas l'unicité de
   * l'idnumber des comptes). Un objet SANS idnumber dans la réponse est
   * conservé : la recherche portait déjà sur l'idnumber, et Moodle masque ce
   * champ quand le compte du jeton n'a pas la capacité de le voir. L'écarter
   * ferait croire l'objet absent et provoquerait une création en double.
   */
  private unique<T extends { id: number; idnumber?: string }>(
    objets: T[],
    idnumber: string,
    libelle: string,
  ): T | undefined {
    const correspondants = objets.filter(
      (objet) => objet.idnumber === undefined || objet.idnumber === idnumber,
    );
    if (correspondants.length > 1) {
      throw new MoodleRejetException(
        'IDNUMBER_AMBIGU',
        `Plusieurs objets Moodle (${libelle}) portent le même idnumber : correction manuelle requise dans Moodle.`,
      );
    }
    return correspondants[0];
  }

  private premierId(reponse: Array<{ id: number }> | null, wsfunction: string): number {
    const id = Array.isArray(reponse) ? reponse[0]?.id : undefined;
    if (typeof id !== 'number') {
      throw new MoodleRejetException(
        'REPONSE_INATTENDUE',
        `Réponse inattendue de ${wsfunction} : identifiant Moodle absent.`,
      );
    }
    return id;
  }

  /**
   * Après un rejet DÉFINITIF d'une création, relit une fois l'objet : s'il
   * existe (création concurrente du même objet), le rejet n'en est pas un.
   * Sinon, le rejet d'origine est propagé. Les erreurs transitoires sont
   * propagées telles quelles (le worker réessaiera tout l'appel).
   */
  private async relireApresRejet<T>(
    erreur: unknown,
    relire: () => Promise<T | undefined>,
  ): Promise<T> {
    if (!(erreur instanceof MoodleRejetException)) throw erreur;
    const objet = await relire();
    if (objet === undefined) throw erreur;
    return objet;
  }
}
