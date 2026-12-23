import {
  listConfigIssues,
  MIN_SECRET_LENGTH,
  validateEnv,
} from './env.validation';

const SECRET_A = 'a'.repeat(64);
const SECRET_B = 'b'.repeat(64);
const DATABASE_URL = 'postgresql://u:p@db:5432/isseg';

function validProductionEnv(): Record<string, unknown> {
  return {
    NODE_ENV: 'production',
    JWT_SECRET: SECRET_A,
    JWT_REFRESH_SECRET: SECRET_B,
    DATABASE_URL,
  };
}

describe('validateEnv', () => {
  describe('en production', () => {
    it('accepte une configuration conforme et la renvoie inchangée', () => {
      const env = validProductionEnv();
      expect(listConfigIssues(env)).toEqual([]);
      expect(validateEnv(env)).toBe(env);
    });

    it('accepte un secret de exactement la longueur minimale', () => {
      const env = {
        ...validProductionEnv(),
        JWT_SECRET: 'x'.repeat(MIN_SECRET_LENGTH),
      };
      expect(() => validateEnv(env)).not.toThrow();
    });

    it.each(['JWT_SECRET', 'JWT_REFRESH_SECRET'])('refuse %s absent', (key) => {
      const env = validProductionEnv();
      delete env[key];
      expect(() => validateEnv(env)).toThrow(`${key} : absent ou vide`);
    });

    it.each(['JWT_SECRET', 'JWT_REFRESH_SECRET'])(
      'refuse %s vide ou composé d’espaces',
      (key) => {
        expect(() =>
          validateEnv({ ...validProductionEnv(), [key]: '' }),
        ).toThrow(`${key} : absent ou vide`);
        expect(() =>
          validateEnv({ ...validProductionEnv(), [key]: '   ' }),
        ).toThrow(`${key} : absent ou vide`);
      },
    );

    it.each([
      ['JWT_SECRET', 'CHANGE_ME_IN_PRODUCTION'],
      ['JWT_REFRESH_SECRET', 'CHANGE_ME_REFRESH_IN_PRODUCTION'],
      ['JWT_SECRET', `CHANGE_ME_${'z'.repeat(64)}`],
      ['JWT_REFRESH_SECRET', `change_me_${'z'.repeat(64)}`],
    ])('refuse %s avec une valeur d’exemple', (key, value) => {
      expect(() =>
        validateEnv({ ...validProductionEnv(), [key]: value }),
      ).toThrow(`${key} : valeur d'exemple non remplacée`);
    });

    it.each(['JWT_SECRET', 'JWT_REFRESH_SECRET'])(
      'refuse %s trop court',
      (key) => {
        const env = {
          ...validProductionEnv(),
          [key]: 'x'.repeat(MIN_SECRET_LENGTH - 1),
        };
        expect(() => validateEnv(env)).toThrow(`${key} : trop court`);
      },
    );

    it('refuse deux secrets identiques', () => {
      const env = { ...validProductionEnv(), JWT_REFRESH_SECRET: SECRET_A };
      expect(() => validateEnv(env)).toThrow(
        'JWT_SECRET et JWT_REFRESH_SECRET : valeurs identiques',
      );
    });

    it.each([undefined, '', '  '])('refuse DATABASE_URL = %p', (value) => {
      const env = { ...validProductionEnv(), DATABASE_URL: value };
      expect(() => validateEnv(env)).toThrow('DATABASE_URL : absent ou vide');
    });

    it('liste toutes les variables en défaut dans un seul message', () => {
      const issues = listConfigIssues({ NODE_ENV: 'production' });
      expect(issues).toEqual([
        'JWT_SECRET : absent ou vide',
        'JWT_REFRESH_SECRET : absent ou vide',
        'DATABASE_URL : absent ou vide',
      ]);
    });

    it("n'affiche jamais la valeur des variables dans le message d'erreur", () => {
      const shortSecret = 'secret-court-confidentiel';
      const env = {
        NODE_ENV: 'production',
        JWT_SECRET: shortSecret,
        JWT_REFRESH_SECRET: shortSecret,
        DATABASE_URL: '',
      };
      let message = '';
      try {
        validateEnv(env);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain('Démarrage refusé');
      expect(message).toContain('JWT_SECRET : trop court');
      expect(message).toContain('JWT_REFRESH_SECRET : trop court');
      expect(message).toContain('valeurs identiques');
      expect(message).toContain('DATABASE_URL : absent ou vide');
      expect(message).not.toContain(shortSecret);
    });
  });

  describe('hors production', () => {
    it.each([undefined, 'development', 'test'])(
      'ne bloque pas avec NODE_ENV = %p et les valeurs par défaut',
      (nodeEnv) => {
        const env = {
          NODE_ENV: nodeEnv,
          JWT_SECRET: 'CHANGE_ME_IN_PRODUCTION',
          JWT_REFRESH_SECRET: 'CHANGE_ME_REFRESH_IN_PRODUCTION',
        };
        expect(listConfigIssues(env)).toEqual([]);
        expect(validateEnv(env)).toBe(env);
      },
    );

    it('ne bloque pas sans aucune variable définie', () => {
      expect(() => validateEnv({})).not.toThrow();
    });

  });

  describe('stockage de fichiers : jamais bloquant', () => {
    /** Toutes les anomalies de stockage possibles à la fois. */
    const STOCKAGE_INCOHERENT = {
      STORAGE_LOCAL_DIR: 'relatif',
      STORAGE_MAX_BYTES: '0',
      STORAGE_DELAI_EXPIRATION_MS: 'dix',
      STORAGE_URL_SIGNEE_DUREE_S: '86400',
      STORAGE_TYPES_AUTORISES: 'text/html',
      SUPABASE_URL: 'http://projet.supabase.co',
      SUPABASE_STORAGE_BUCKET: '../x',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_cle-publique',
      S3_BUCKET: 'b',
      S3_SECRET_ACCESS_KEY: 'CHANGE_ME',
      S3_FORCE_PATH_STYLE: 'peut-etre',
    };

    it.each([
      ['production', undefined],
      ['production', 'supabase'],
      ['production', 's3'],
      ['production', 'ftp'],
      ['development', 'supabase'],
      ['development', 's3'],
      ['test', 'inconnu'],
    ])('NODE_ENV=%s, STORAGE_DRIVER=%p : aucun refus de démarrage', (nodeEnv, pilote) => {
      const base = nodeEnv === 'production' ? validProductionEnv() : { NODE_ENV: nodeEnv };
      const env = { ...base, STORAGE_DRIVER: pilote, ...STOCKAGE_INCOHERENT };
      expect(listConfigIssues(env)).toEqual([]);
      expect(validateEnv(env)).toBe(env);
    });

    it('en production, accepte une configuration sans aucune variable de stockage', () => {
      expect(listConfigIssues(validProductionEnv())).toEqual([]);
    });

    it('garde les autres contrôles bloquants à côté d’un stockage incohérent', () => {
      expect(() =>
        validateEnv({ NODE_ENV: 'production', STORAGE_DRIVER: 'supabase' }),
      ).toThrow('JWT_SECRET : absent ou vide');
    });
  });

  describe('rôles du circuit des notes (N-03, tous environnements)', () => {
    it('accepte une surcharge bien formée', () => {
      const env = { CIRCUIT_NOTES_ROLES_SECTION: 'CHEF_SECTION,SECRETAIRE_DEPARTEMENT' };
      expect(listConfigIssues(env)).toEqual([]);
    });

    it('refuse le démarrage sur une valeur vide ou mal formée, même hors production', () => {
      const env = { NODE_ENV: 'development', CIRCUIT_NOTES_ROLES_GRAND_CONSEIL: 'dg' };
      expect(() => validateEnv(env)).toThrow(/CIRCUIT_NOTES_ROLES_GRAND_CONSEIL/);
    });
  });

  describe('période de réclamation des notes (N-05, tous environnements)', () => {
    it('accepte une durée entière de 1 à 90 jours', () => {
      expect(listConfigIssues({ NOTES_RECLAMATION_DUREE_JOURS: '30' })).toEqual([]);
    });

    it('refuse le démarrage sur une durée hors bornes ou non entière, sans citer la valeur', () => {
      expect(() => validateEnv({ NODE_ENV: 'development', NOTES_RECLAMATION_DUREE_JOURS: '0' })).toThrow(
        /NOTES_RECLAMATION_DUREE_JOURS/,
      );
      expect(listConfigIssues({ NOTES_RECLAMATION_DUREE_JOURS: '7.5' }).join()).not.toContain('7.5');
    });
  });

  describe('secret des documents générés (B-06a)', () => {
    it('facultatif, et libre hors production', () => {
      expect(listConfigIssues(validProductionEnv())).toEqual([]);
      expect(listConfigIssues({ DOCUMENTS_SERVICE_SECRET: 'dev' })).toEqual([]);
    });

    it('refuse en production une valeur d’exemple ou trop courte', () => {
      const env = { ...validProductionEnv(), DOCUMENTS_SERVICE_SECRET: 'court' };
      expect(() => validateEnv(env)).toThrow(/DOCUMENTS_SERVICE_SECRET/);
    });
  });

  describe('règles de prêt Bibliothèque (tous environnements)', () => {
    it.each([undefined, 'development', 'test'])(
      'accepte des valeurs surchargées valides avec NODE_ENV = %p',
      (nodeEnv) => {
        const env = {
          NODE_ENV: nodeEnv,
          BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '45',
          BIBLIOTHEQUE_PRET_ETUDIANT_L1_L2_EMPRUNTS_MAX: '2',
          BIBLIOTHEQUE_PRET_PERSONNEL_ADMIN_RENOUVELLEMENTS_MAX: '0',
        };
        expect(listConfigIssues(env)).toEqual([]);
        expect(validateEnv(env)).toBe(env);
      },
    );

    it.each([undefined, 'development', 'test'])(
      'refuse une valeur invalide même hors production (NODE_ENV = %p)',
      (nodeEnv) => {
        const env = {
          NODE_ENV: nodeEnv,
          BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '0',
        };
        expect(() => validateEnv(env)).toThrow(
          'BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS : entier attendu entre 1 et 365',
        );
      },
    );

    it('refuse une variable inconnue (faute de frappe)', () => {
      expect(() =>
        validateEnv({ BIBLIOTHEQUE_PRET_ENSEIGANT_DUREE_JOURS: '30' }),
      ).toThrow('BIBLIOTHEQUE_PRET_ENSEIGANT_DUREE_JOURS : variable inconnue');
    });

    it('en production, cumule anomalies de secrets et de règles de prêt', () => {
      const env = {
        ...validProductionEnv(),
        JWT_SECRET: '',
        BIBLIOTHEQUE_PRET_ETUDIANT_L3_M2_EMPRUNTS_MAX: '1000',
      };
      expect(listConfigIssues(env)).toEqual([
        'JWT_SECRET : absent ou vide',
        'BIBLIOTHEQUE_PRET_ETUDIANT_L3_M2_EMPRUNTS_MAX : entier attendu entre 1 et 100',
      ]);
    });

    it("n'ajoute l'aide de génération de secret que pour une anomalie de secret", () => {
      let message = '';
      try {
        validateEnv({ BIBLIOTHEQUE_PRET_ENSEIGNANT_EMPRUNTS_MAX: 'dix' });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain('Démarrage refusé : configuration non conforme.');
      expect(message).toContain('BIBLIOTHEQUE_PRET_ENSEIGNANT_EMPRUNTS_MAX');
      expect(message).not.toContain('randomBytes');
      expect(message).not.toContain('dix');
    });
  });
});
