import {
  ConfigEmailInvalideError,
  SMTP_TIMEOUT_MS_DEFAUT,
  chargerConfigEmail,
  extraireAdresseExpediteur,
} from './email.config';

const SMTP_VALIDE = {
  EMAILS_ACTIFS: 'true',
  SMTP_HOST: 'smtp.exemple.test',
  SMTP_FROM: 'ISSEG <no-reply@isseg.test>',
};

function erreurDe(env: NodeJS.ProcessEnv): ConfigEmailInvalideError {
  try {
    chargerConfigEmail(env);
  } catch (erreur) {
    if (erreur instanceof ConfigEmailInvalideError) return erreur;
    throw erreur;
  }
  throw new Error('aucune erreur levée');
}

describe('chargerConfigEmail', () => {
  it('désactive les e-mails par défaut, sans exiger de variable SMTP', () => {
    expect(chargerConfigEmail({})).toEqual({ actif: false });
    expect(
      chargerConfigEmail({ EMAILS_ACTIFS: 'false', NODE_ENV: 'production' }),
    ).toEqual({
      actif: false,
    });
  });

  it("refuse une valeur d'EMAILS_ACTIFS autre que true ou false", () => {
    expect(erreurDe({ EMAILS_ACTIFS: 'oui' }).problemes).toEqual([
      'EMAILS_ACTIFS doit valoir true ou false',
    ]);
  });

  it('applique les valeurs par défaut (port 587, STARTTLS, délai 15000 ms)', () => {
    expect(chargerConfigEmail(SMTP_VALIDE)).toEqual({
      actif: true,
      mode: 'smtp',
      concurrence: 3,
      parMinute: 0,
      domainesExclus: ['invalid'],
      smtp: {
        host: 'smtp.exemple.test',
        port: 587,
        secure: false,
        from: 'ISSEG <no-reply@isseg.test>',
        delaiExpirationMs: SMTP_TIMEOUT_MS_DEFAUT,
      },
    });
    expect(SMTP_TIMEOUT_MS_DEFAUT).toBe(15000);
  });

  it('lit toutes les variables SMTP', () => {
    const config = chargerConfigEmail({
      ...SMTP_VALIDE,
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'compte',
      SMTP_PASSWORD: 'mot de passe ',
      SMTP_TIMEOUT_MS: '20000',
    });
    expect(config).toMatchObject({
      smtp: {
        port: 465,
        secure: true,
        auth: { user: 'compte', pass: 'mot de passe ' },
        delaiExpirationMs: 20000,
      },
    });
  });

  it('liste tous les problèmes à la fois', () => {
    const erreur = erreurDe({
      EMAILS_ACTIFS: 'true',
      SMTP_PORT: '0',
      SMTP_SECURE: 'peut-être',
      SMTP_TIMEOUT_MS: '500',
      SMTP_USER: 'compte',
      SMTP_FROM: 'pas une adresse',
    });
    expect(erreur.problemes).toEqual([
      'SMTP_HOST est obligatoire',
      'SMTP_PORT doit être un entier entre 1 et 65535',
      'SMTP_SECURE doit valoir true ou false',
      'SMTP_TIMEOUT_MS doit être un entier entre 1000 et 120000',
      'SMTP_USER et SMTP_PASSWORD doivent être définis ensemble ou pas du tout',
      'SMTP_FROM doit avoir la forme « adresse » ou « Nom <adresse> »',
    ]);
  });

  it.each(['abc', '15000.5', '-1', '120001'])(
    'refuse SMTP_TIMEOUT_MS=%s',
    (valeur) => {
      expect(
        erreurDe({ ...SMTP_VALIDE, SMTP_TIMEOUT_MS: valeur }).problemes,
      ).toEqual(['SMTP_TIMEOUT_MS doit être un entier entre 1000 et 120000']);
    },
  );

  it("exige l'authentification en production et refuse un mot de passe d'exemple", () => {
    expect(
      erreurDe({ ...SMTP_VALIDE, NODE_ENV: 'production' }).problemes,
    ).toEqual([
      'SMTP_USER et SMTP_PASSWORD sont obligatoires avec NODE_ENV=production',
    ]);
    expect(
      erreurDe({
        ...SMTP_VALIDE,
        NODE_ENV: 'production',
        SMTP_USER: 'compte',
        SMTP_PASSWORD: 'CHANGE_ME_SMTP_PASSWORD',
      }).problemes,
    ).toEqual(["SMTP_PASSWORD garde sa valeur d'exemple (CHANGE_ME…)"]);
  });

  it("ne recopie jamais le mot de passe dans le message d'erreur", () => {
    const erreur = erreurDe({
      ...SMTP_VALIDE,
      NODE_ENV: 'production',
      SMTP_USER: 'compte',
      SMTP_PASSWORD: 'CHANGE_ME_secret-tres-prive',
      SMTP_PORT: 'abc',
    });
    expect(erreur.message).not.toContain('secret-tres-prive');
    expect(erreur.message).not.toContain('compte');
  });

  it('accepte le mode journal hors production, sans variable SMTP', () => {
    expect(
      chargerConfigEmail({ EMAILS_ACTIFS: 'true', EMAILS_MODE: 'journal' }),
    ).toEqual({
      actif: true,
      mode: 'journal',
      concurrence: 3,
      parMinute: 0,
      domainesExclus: ['invalid'],
    });
  });

  it('lit la concurrence et le plafond par minute, dans leurs bornes', () => {
    expect(
      chargerConfigEmail({
        ...SMTP_VALIDE,
        EMAILS_CONCURRENCE: '8',
        EMAILS_PAR_MINUTE: '60',
      }),
    ).toMatchObject({ concurrence: 8, parMinute: 60 });
    for (const mode of ['smtp', 'journal']) {
      expect(
        erreurDe({
          ...SMTP_VALIDE,
          EMAILS_MODE: mode,
          EMAILS_CONCURRENCE: '0',
          EMAILS_PAR_MINUTE: '-1',
        }).problemes,
      ).toEqual([
        'EMAILS_CONCURRENCE doit être un entier entre 1 et 20',
        'EMAILS_PAR_MINUTE doit être un entier entre 0 et 10000',
      ]);
    }
  });

  it('refuse le mode journal en production et un mode inconnu', () => {
    expect(
      erreurDe({
        EMAILS_ACTIFS: 'true',
        EMAILS_MODE: 'journal',
        NODE_ENV: 'production',
      }).problemes[0],
    ).toContain('interdit avec NODE_ENV=production');
    expect(
      erreurDe({ EMAILS_ACTIFS: 'true', EMAILS_MODE: 'fichier' }).problemes,
    ).toEqual(['EMAILS_MODE doit valoir smtp ou journal']);
  });
});

describe('extraireAdresseExpediteur', () => {
  it.each([
    ['no-reply@isseg.test', 'no-reply@isseg.test'],
    ['ISSEG <no-reply@isseg.test>', 'no-reply@isseg.test'],
    ['"ISSEG, Scolarité" <scolarite@isseg.test>', 'scolarite@isseg.test'],
  ])('lit %s', (from, attendu) => {
    expect(extraireAdresseExpediteur(from)).toBe(attendu);
  });

  it.each([
    'isseg',
    'a@b',
    'ISSEG <a@b.test',
    'a@b.test\r\nBcc: x@y.test',
    '<a@b.test> <c@d.test>',
  ])('refuse %j', (from) => {
    expect(extraireAdresseExpediteur(from)).toBeUndefined();
  });

  it('exclut toujours « invalid », plus les domaines demandés', () => {
    expect(
      chargerConfigEmail({
        ...SMTP_VALIDE,
        EMAILS_DOMAINES_EXCLUS: ' Exemple.test , isseg.local,,invalid',
      }),
    ).toMatchObject({
      domainesExclus: ['invalid', 'exemple.test', 'isseg.local'],
    });
    expect(
      erreurDe({ ...SMTP_VALIDE, EMAILS_DOMAINES_EXCLUS: 'a@exemple.test' })
        .problemes,
    ).toEqual([
      'EMAILS_DOMAINES_EXCLUS doit être une liste de domaines séparés par des virgules',
    ]);
  });
});
