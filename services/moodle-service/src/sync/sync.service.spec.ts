import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MoodleConfig } from '../config/configuration';
import { MoodleClientService } from '../moodle-client/moodle-client.service';
import {
  DependanceAbsenteException,
  MoodleIndisponibleException,
  MoodleRejetException,
} from '../moodle-client/moodle-errors';
import { MoodleParams } from '../moodle-client/moodle-params';
import { SyncService } from './sync.service';

const CONFIG_MOODLE: MoodleConfig = {
  baseUrl: 'https://moodle.isseg.test',
  apiKey: 'jeton',
  timeoutMs: 15000,
  authMethod: 'manual',
  roleEtudiantId: 5,
  roleEnseignantId: 3,
  categorieRacineId: 7,
};

const UUID_USER = '11111111-1111-4111-8111-111111111111';
const UUID_FILIERE = '22222222-2222-4222-8222-222222222222';
const UUID_COURS = '33333333-3333-4333-8333-333333333333';

type Ligne = Record<string, unknown> & { id: number; idnumber?: string };

/**
 * Moodle simulé en mémoire : reproduit le comportement des fonctions Web
 * Service utilisées (aucun appel réseau). Chaque appel est enregistré.
 */
class FauxMoodle {
  appels: Array<{ fn: string; params: MoodleParams }> = [];
  users: Ligne[] = [];
  categories: Ligne[] = [];
  courses: Ligne[] = [];
  enrolments: Array<{ userid: number; courseid: number; roleid: number }> = [];
  private prochainId = 100;
  /** Permet d'injecter une erreur sur une fonction donnée. */
  erreurs: Record<string, () => Error> = {};
  /** Simule une création concurrente juste avant la création. */
  avantCreation?: () => void;

  readonly client = {
    callFunction: jest.fn(async (fn: string, params: MoodleParams = {}) => this.appeler(fn, params)),
  } as unknown as MoodleClientService;

  nombreAppels(fn: string): number {
    return this.appels.filter((a) => a.fn === fn).length;
  }

  private async appeler(fn: string, params: MoodleParams): Promise<unknown> {
    this.appels.push({ fn, params });
    const erreur = this.erreurs[fn];
    if (erreur) throw erreur();
    const p = params as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    switch (fn) {
      case 'core_user_get_users_by_field':
        return this.users.filter((u) => p.values.includes(u[p.field]));
      case 'core_user_create_users':
        this.avantCreation?.();
        return p.users.map((u: Ligne) => {
          if (this.users.some((x) => x.username === u.username)) {
            throw new MoodleRejetException('invalidparameter', 'Username already exists');
          }
          const ligne = { ...u, id: this.prochainId++ };
          this.users.push(ligne);
          return { id: ligne.id, username: u.username };
        });
      case 'core_user_update_users':
        for (const maj of p.users) Object.assign(this.users.find((u) => u.id === maj.id)!, maj);
        return { warnings: [] };
      case 'core_course_get_categories':
        expect(p.addsubcategories).toBe(0);
        return this.categories.filter((c) => c[p.criteria[0].key] === p.criteria[0].value);
      case 'core_course_create_categories':
        this.avantCreation?.();
        return p.categories.map((c: Ligne) => {
          if (this.categories.some((x) => x.idnumber === c.idnumber)) {
            throw new MoodleRejetException('categoryidnumbertaken', 'ID number is already used');
          }
          const ligne = { ...c, id: this.prochainId++ };
          this.categories.push(ligne);
          return { id: ligne.id, name: c.name };
        });
      case 'core_course_get_courses_by_field':
        return { courses: this.courses.filter((c) => c[p.field] === p.value), warnings: [] };
      case 'core_course_create_courses':
        this.avantCreation?.();
        return p.courses.map((c: Ligne) => {
          if (this.courses.some((x) => x.idnumber === c.idnumber)) {
            throw new MoodleRejetException('courseidnumbertaken', 'ID number is already used');
          }
          const ligne = { ...c, id: this.prochainId++ };
          this.courses.push(ligne);
          return { id: ligne.id, shortname: c.shortname };
        });
      case 'enrol_manual_enrol_users':
        for (const e of p.enrolments) {
          if (!this.enrolments.some((x) => x.userid === e.userid && x.courseid === e.courseid)) {
            this.enrolments.push(e);
          }
        }
        return null;
      case 'enrol_manual_unenrol_users':
        for (const e of p.enrolments) {
          this.enrolments = this.enrolments.filter(
            (x) => !(x.userid === e.userid && x.courseid === e.courseid),
          );
        }
        return null;
      default:
        throw new Error(`Fonction non simulée : ${fn}`);
    }
  }
}

function creer() {
  const moodle = new FauxMoodle();
  const config = { get: (cle: string) => (cle === 'moodle' ? CONFIG_MOODLE : undefined) } as ConfigService;
  return { moodle, service: new SyncService(moodle.client, config) };
}

const DTO_USER = { idnumber: UUID_USER, email: 'Fatou.Camara@isseg.test', prenom: 'Fatou', nom: 'CAMARA' };

async function erreurDe(promesse: Promise<unknown>): Promise<HttpException> {
  try {
    await promesse;
  } catch (erreur) {
    return erreur as HttpException;
  }
  throw new Error("L'appel aurait dû échouer");
}

describe('SyncService', () => {
  describe('syncUtilisateur', () => {
    it('crée le compte absent (username = e-mail en minuscules, auth configurée, createpassword=1)', async () => {
      const { moodle, service } = creer();
      const resultat = await service.syncUtilisateur(DTO_USER);

      expect(resultat).toEqual({ moodleId: 100, operation: 'CREE' });
      const creation = moodle.appels.find((a) => a.fn === 'core_user_create_users')!;
      expect(creation.params).toEqual({
        users: [
          {
            username: 'fatou.camara@isseg.test',
            auth: 'manual',
            createpassword: 1,
            firstname: 'Fatou',
            lastname: 'CAMARA',
            email: 'Fatou.Camara@isseg.test',
            idnumber: UUID_USER,
          },
        ],
      });
      expect(moodle.appels[0]).toEqual({
        fn: 'core_user_get_users_by_field',
        params: { field: 'idnumber', values: [UUID_USER] },
      });
    });

    it('rejouer le même appel ne crée pas de doublon et ne modifie rien', async () => {
      const { moodle, service } = creer();
      await service.syncUtilisateur(DTO_USER);
      const rejeu = await service.syncUtilisateur(DTO_USER);

      expect(rejeu).toEqual({ moodleId: 100, operation: 'INCHANGE' });
      expect(moodle.users).toHaveLength(1);
      expect(moodle.nombreAppels('core_user_create_users')).toBe(1);
      expect(moodle.nombreAppels('core_user_update_users')).toBe(0);
    });

    it('met à jour seulement les champs qui diffèrent d’un compte existant', async () => {
      const { moodle, service } = creer();
      moodle.users.push({
        id: 9,
        idnumber: UUID_USER,
        username: 'ancien@isseg.test',
        firstname: 'Fatou',
        lastname: 'Camara',
        email: 'Fatou.Camara@isseg.test',
      });

      const resultat = await service.syncUtilisateur(DTO_USER);

      expect(resultat).toEqual({ moodleId: 9, operation: 'MIS_A_JOUR' });
      expect(moodle.nombreAppels('core_user_create_users')).toBe(0);
      const maj = moodle.appels.find((a) => a.fn === 'core_user_update_users')!;
      expect(maj.params).toEqual({ users: [{ id: 9, lastname: 'CAMARA' }] });
    });

    it('relit une seule fois après un rejet de création dû à une création concurrente', async () => {
      const { moodle, service } = creer();
      moodle.avantCreation = () => {
        moodle.users.push({ id: 55, idnumber: UUID_USER, username: 'fatou.camara@isseg.test', firstname: 'Fatou', lastname: 'CAMARA', email: 'Fatou.Camara@isseg.test' });
        moodle.avantCreation = undefined;
      };
      await expect(service.syncUtilisateur(DTO_USER)).resolves.toEqual({ moodleId: 55, operation: 'INCHANGE' });
      expect(moodle.nombreAppels('core_user_create_users')).toBe(1);
    });

    it('propage le rejet si le nom d’utilisateur est pris par un autre compte (sans idnumber ISSEG)', async () => {
      const { moodle, service } = creer();
      moodle.users.push({ id: 3, username: 'fatou.camara@isseg.test' });
      const erreur = await erreurDe(service.syncUtilisateur(DTO_USER));
      expect(erreur).toBeInstanceOf(MoodleRejetException);
      expect(erreur.getStatus()).toBe(422);
    });

    it('refuse un idnumber porté par plusieurs comptes Moodle (422)', async () => {
      const { moodle, service } = creer();
      moodle.users.push({ id: 1, idnumber: UUID_USER }, { id: 2, idnumber: UUID_USER });
      const erreur = await erreurDe(service.syncUtilisateur(DTO_USER));
      expect(erreur.getResponse()).toMatchObject({ code: 'IDNUMBER_AMBIGU' });
      expect(moodle.nombreAppels('core_user_create_users')).toBe(0);
    });

    it('considère comme existant un compte renvoyé sans idnumber (champ masqué par Moodle)', async () => {
      const { moodle, service } = creer();
      // Le faux Moodle filtre sur l'idnumber stocké, puis la réponse le masque.
      moodle.users.push({ id: 8, idnumber: UUID_USER, firstname: 'Fatou', lastname: 'CAMARA', email: 'Fatou.Camara@isseg.test' });
      (moodle.client.callFunction as jest.Mock).mockImplementationOnce(async () => [
        { id: 8, firstname: 'Fatou', lastname: 'CAMARA', email: 'Fatou.Camara@isseg.test' },
      ]);
      await expect(service.syncUtilisateur(DTO_USER)).resolves.toEqual({ moodleId: 8, operation: 'INCHANGE' });
      expect(moodle.nombreAppels('core_user_create_users')).toBe(0);
    });

    it('écarte un objet renvoyé avec un autre idnumber', async () => {
      const { moodle, service } = creer();
      (moodle.client.callFunction as jest.Mock).mockImplementationOnce(async () => [
        { id: 8, idnumber: 'autre' },
      ]);
      await expect(service.syncUtilisateur(DTO_USER)).resolves.toEqual({ moodleId: 100, operation: 'CREE' });
    });

    it('propage une erreur transitoire sans tenter de création ni réessayer', async () => {
      const { moodle, service } = creer();
      moodle.erreurs.core_user_get_users_by_field = () => new MoodleIndisponibleException('délai');
      const erreur = await erreurDe(service.syncUtilisateur(DTO_USER));
      expect(erreur.getStatus()).toBe(503);
      expect(moodle.appels).toHaveLength(1);
    });
  });

  describe('syncCategorie', () => {
    it('crée la catégorie absente sous la catégorie racine configurée', async () => {
      const { moodle, service } = creer();
      await expect(service.syncCategorie({ idnumber: UUID_FILIERE, nom: 'Sciences de l’éducation' })).resolves.toEqual({
        moodleId: 100,
        operation: 'CREE',
      });
      expect(moodle.appels.find((a) => a.fn === 'core_course_create_categories')!.params).toEqual({
        categories: [{ name: 'Sciences de l’éducation', parent: 7, idnumber: UUID_FILIERE }],
      });
      expect(moodle.appels[0].params).toEqual({
        criteria: [{ key: 'idnumber', value: UUID_FILIERE }],
        addsubcategories: 0,
      });
    });

    it('ne recrée pas une catégorie existante (rejeu)', async () => {
      const { moodle, service } = creer();
      await service.syncCategorie({ idnumber: UUID_FILIERE, nom: 'SEDU' });
      await expect(service.syncCategorie({ idnumber: UUID_FILIERE, nom: 'SEDU' })).resolves.toEqual({
        moodleId: 100,
        operation: 'EXISTANT',
      });
      expect(moodle.categories).toHaveLength(1);
      expect(moodle.nombreAppels('core_course_create_categories')).toBe(1);
    });

    it('relit après un rejet « idnumber déjà pris » (création concurrente)', async () => {
      const { moodle, service } = creer();
      moodle.avantCreation = () => {
        moodle.categories.push({ id: 77, idnumber: UUID_FILIERE });
        moodle.avantCreation = undefined;
      };
      await expect(service.syncCategorie({ idnumber: UUID_FILIERE, nom: 'SEDU' })).resolves.toEqual({
        moodleId: 77,
        operation: 'EXISTANT',
      });
    });
  });

  describe('syncCours', () => {
    const DTO_COURS = {
      idnumber: UUID_COURS,
      shortname: 'SEDU-L3-PSY',
      fullname: "Psychologie de l'éducation — L3",
      categorieIdnumber: UUID_FILIERE,
      resume: 'Introduction',
    };

    it('crée le cours absent dans la catégorie résolue par idnumber', async () => {
      const { moodle, service } = creer();
      moodle.categories.push({ id: 40, idnumber: UUID_FILIERE });

      await expect(service.syncCours(DTO_COURS)).resolves.toEqual({ moodleId: 100, operation: 'CREE' });
      expect(moodle.appels.find((a) => a.fn === 'core_course_create_courses')!.params).toEqual({
        courses: [
          {
            fullname: "Psychologie de l'éducation — L3",
            shortname: 'SEDU-L3-PSY',
            categoryid: 40,
            idnumber: UUID_COURS,
            summary: 'Introduction',
            summaryformat: 2,
          },
        ],
      });
      expect(moodle.appels[0].params).toEqual({ field: 'idnumber', value: UUID_COURS });
    });

    it('n’envoie pas de résumé quand il est absent', async () => {
      const { moodle, service } = creer();
      moodle.categories.push({ id: 40, idnumber: UUID_FILIERE });
      await service.syncCours({ ...DTO_COURS, resume: undefined });
      const cours = (moodle.appels.find((a) => a.fn === 'core_course_create_courses')!.params.courses as Ligne[])[0];
      expect(cours.summary).toBeUndefined();
      expect(cours.summaryformat).toBeUndefined();
    });

    it('ne recrée ni ne modifie un cours existant (rejeu)', async () => {
      const { moodle, service } = creer();
      moodle.categories.push({ id: 40, idnumber: UUID_FILIERE });
      await service.syncCours(DTO_COURS);
      await expect(service.syncCours({ ...DTO_COURS, fullname: 'Autre titre' })).resolves.toEqual({
        moodleId: 100,
        operation: 'EXISTANT',
      });
      expect(moodle.courses).toHaveLength(1);
      expect(moodle.nombreAppels('core_course_create_courses')).toBe(1);
    });

    it('répond 422 DEPENDANCE_ABSENTE si la catégorie de la filière n’existe pas', async () => {
      const { moodle, service } = creer();
      const erreur = await erreurDe(service.syncCours(DTO_COURS));
      expect(erreur).toBeInstanceOf(DependanceAbsenteException);
      expect(erreur.getStatus()).toBe(422);
      expect(erreur.getResponse()).toMatchObject({
        error: 'DEPENDANCE_ABSENTE',
        dependance: 'CATEGORIE',
        idnumber: UUID_FILIERE,
      });
      expect(moodle.nombreAppels('core_course_create_courses')).toBe(0);
    });
  });

  describe('inscrire', () => {
    it.each([
      ['ETUDIANT', 5],
      ['ENSEIGNANT', 3],
    ] as const)('inscrit en tant que %s avec le roleid configuré %s', async (role, roleid) => {
      const { moodle, service } = creer();
      moodle.users.push({ id: 10, idnumber: UUID_USER });
      moodle.courses.push({ id: 20, idnumber: UUID_COURS });

      await expect(
        service.inscrire({ coursIdnumber: UUID_COURS, utilisateurIdnumber: UUID_USER, role }),
      ).resolves.toEqual({ moodleCoursId: 20, moodleUtilisateurId: 10, roleId: roleid, operation: 'INSCRIT' });
      expect(moodle.appels.find((a) => a.fn === 'enrol_manual_enrol_users')!.params).toEqual({
        enrolments: [{ roleid, userid: 10, courseid: 20 }],
      });
    });

    it('rejouer l’inscription ne crée pas de doublon', async () => {
      const { moodle, service } = creer();
      moodle.users.push({ id: 10, idnumber: UUID_USER });
      moodle.courses.push({ id: 20, idnumber: UUID_COURS });
      const dto = { coursIdnumber: UUID_COURS, utilisateurIdnumber: UUID_USER, role: 'ETUDIANT' as const };
      await service.inscrire(dto);
      await service.inscrire(dto);
      expect(moodle.enrolments).toHaveLength(1);
    });

    it('répond 422 si le cours est absent (dépendance COURS)', async () => {
      const { moodle, service } = creer();
      moodle.users.push({ id: 10, idnumber: UUID_USER });
      const erreur = await erreurDe(
        service.inscrire({ coursIdnumber: UUID_COURS, utilisateurIdnumber: UUID_USER, role: 'ETUDIANT' }),
      );
      expect(erreur.getResponse()).toMatchObject({ dependance: 'COURS', idnumber: UUID_COURS });
      expect(moodle.nombreAppels('enrol_manual_enrol_users')).toBe(0);
    });

    it('répond 422 si l’utilisateur est absent (dépendance UTILISATEUR)', async () => {
      const { moodle, service } = creer();
      moodle.courses.push({ id: 20, idnumber: UUID_COURS });
      const erreur = await erreurDe(
        service.inscrire({ coursIdnumber: UUID_COURS, utilisateurIdnumber: UUID_USER, role: 'ETUDIANT' }),
      );
      expect(erreur.getResponse()).toMatchObject({ dependance: 'UTILISATEUR', idnumber: UUID_USER });
    });
  });

  describe('desinscrire', () => {
    const DTO = { coursIdnumber: UUID_COURS, utilisateurIdnumber: UUID_USER };

    it('désinscrit un utilisateur inscrit', async () => {
      const { moodle, service } = creer();
      moodle.users.push({ id: 10, idnumber: UUID_USER });
      moodle.courses.push({ id: 20, idnumber: UUID_COURS });
      moodle.enrolments.push({ userid: 10, courseid: 20, roleid: 5 });

      await expect(service.desinscrire(DTO)).resolves.toEqual({ operation: 'DESINSCRIT' });
      expect(moodle.enrolments).toHaveLength(0);
      expect(moodle.appels.find((a) => a.fn === 'enrol_manual_unenrol_users')!.params).toEqual({
        enrolments: [{ userid: 10, courseid: 20 }],
      });
    });

    it('rejouer la désinscription réussit encore', async () => {
      const { moodle, service } = creer();
      moodle.users.push({ id: 10, idnumber: UUID_USER });
      moodle.courses.push({ id: 20, idnumber: UUID_COURS });
      await service.desinscrire(DTO);
      await expect(service.desinscrire(DTO)).resolves.toEqual({ operation: 'DESINSCRIT' });
    });

    it('répond en succès DEJA_ABSENT si le cours ou le compte n’existe pas dans Moodle', async () => {
      const { moodle, service } = creer();
      await expect(service.desinscrire(DTO)).resolves.toEqual({ operation: 'DEJA_ABSENT' });
      moodle.courses.push({ id: 20, idnumber: UUID_COURS });
      await expect(service.desinscrire(DTO)).resolves.toEqual({ operation: 'DEJA_ABSENT' });
      expect(moodle.nombreAppels('enrol_manual_unenrol_users')).toBe(0);
    });
  });
});
