import { createTransport } from 'nodemailer';
import type { SMTPTransportOptions, SendMailOptions } from 'nodemailer';
import type { ConfigSmtp } from '../config/email.config';
import {
  TransportSmtp,
  creerEnvoyeurJournal,
  creerEnvoyeurSmtp,
  optionsMessage,
  optionsTransportSmtp,
} from './envoyeur-email';

const CONFIG: ConfigSmtp = {
  host: 'smtp.exemple.test',
  port: 587,
  secure: false,
  auth: { user: 'compte', pass: 'secret' },
  from: 'ISSEG <no-reply@isseg.test>',
  delaiExpirationMs: 12_345,
};

const MESSAGE = {
  eventId: 'evt-1',
  destinataires: ['a@isseg.test'],
  sujet: 'Sujet',
  texte: 'Texte',
};

function transportSimule(
  resultat: { accepted?: unknown[]; rejected?: unknown[] } = {},
) {
  const sendMail = jest.fn<
    Promise<{ accepted?: unknown[]; rejected?: unknown[] }>,
    [SendMailOptions]
  >(async () => ({ accepted: ['a@isseg.test'], rejected: [], ...resultat }));
  const transport: TransportSmtp = { sendMail, close: jest.fn() };
  return { transport, sendMail };
}

describe('optionsTransportSmtp', () => {
  it("transmet SMTP_TIMEOUT_MS à la connexion, à l'accueil, au DNS et à l'inactivité", () => {
    expect(optionsTransportSmtp(CONFIG)).toEqual({
      host: 'smtp.exemple.test',
      port: 587,
      secure: false,
      auth: { user: 'compte', pass: 'secret' },
      requireTLS: true,
      connectionTimeout: 12_345,
      greetingTimeout: 12_345,
      socketTimeout: 12_345,
      dnsTimeout: 12_345,
      logger: false,
      debug: false,
    });
  });

  it("omet l'authentification quand elle n'est pas configurée", () => {
    expect(
      optionsTransportSmtp({ ...CONFIG, auth: undefined }),
    ).not.toHaveProperty('auth');
  });

  it("n'exige STARTTLS qu'avec un compte et sans TLS dès la connexion", () => {
    expect(
      optionsTransportSmtp({ ...CONFIG, secure: true }).requireTLS,
    ).toBe(false);
    expect(
      optionsTransportSmtp({ ...CONFIG, auth: undefined }),
    ).not.toHaveProperty('requireTLS');
  });

  it('est accepté tel quel par nodemailer (création sans connexion)', () => {
    const transport = createTransport(optionsTransportSmtp(CONFIG));
    try {
      expect(transport.options).toMatchObject({
        connectionTimeout: 12_345,
        greetingTimeout: 12_345,
        socketTimeout: 12_345,
      });
    } finally {
      transport.close();
    }
  });

  it('est passé à la fabrique de transport par creerEnvoyeurSmtp', () => {
    const { transport } = transportSimule();
    const fabrique = jest.fn<TransportSmtp, [SMTPTransportOptions]>(
      () => transport,
    );
    creerEnvoyeurSmtp(CONFIG, fabrique);
    expect(fabrique).toHaveBeenCalledWith(optionsTransportSmtp(CONFIG));
  });
});

describe('optionsMessage', () => {
  it('adresse un destinataire unique en To, avec un Message-ID stable', () => {
    expect(
      optionsMessage(CONFIG.from, { ...MESSAGE, html: '<p>Texte</p>' }),
    ).toEqual({
      from: 'ISSEG <no-reply@isseg.test>',
      to: 'a@isseg.test',
      subject: 'Sujet',
      text: 'Texte',
      html: '<p>Texte</p>',
      messageId: '<notification-evt-1@isseg.test>',
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  });

  it('met plusieurs destinataires en copie cachée, sans en-tête To', () => {
    const options = optionsMessage(CONFIG.from, {
      ...MESSAGE,
      destinataires: ['a@isseg.test', 'b@isseg.test'],
    });
    expect(options.bcc).toEqual(['a@isseg.test', 'b@isseg.test']);
    expect(options).not.toHaveProperty('to');
    expect(options).not.toHaveProperty('html');
  });
});

describe('creerEnvoyeurSmtp', () => {
  it('compte les destinataires acceptés et rejetés (rejet partiel)', async () => {
    const { transport, sendMail } = transportSimule({
      accepted: ['a@isseg.test'],
      rejected: ['b@isseg.test'],
    });
    const envoyeur = creerEnvoyeurSmtp(CONFIG, () => transport);
    await expect(
      envoyeur.envoyer({
        ...MESSAGE,
        destinataires: ['a@isseg.test', 'b@isseg.test'],
      }),
    ).resolves.toEqual({ acceptes: 1, rejetes: 1 });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("laisse remonter l'erreur du transport et ferme le transport", async () => {
    const { transport, sendMail } = transportSimule();
    sendMail.mockRejectedValueOnce(
      Object.assign(new Error('délai'), { code: 'ETIMEDOUT' }),
    );
    const envoyeur = creerEnvoyeurSmtp(CONFIG, () => transport);
    await expect(envoyeur.envoyer(MESSAGE)).rejects.toMatchObject({
      code: 'ETIMEDOUT',
    });
    envoyeur.fermer();
    expect(transport.close).toHaveBeenCalledTimes(1);
  });
});

describe('creerEnvoyeurJournal', () => {
  it("n'envoie rien et signale un envoi simulé", async () => {
    await expect(
      creerEnvoyeurJournal().envoyer({
        ...MESSAGE,
        destinataires: ['a@isseg.test', 'b@isseg.test'],
      }),
    ).resolves.toEqual({ acceptes: 2, rejetes: 0, simule: true });
  });
});
