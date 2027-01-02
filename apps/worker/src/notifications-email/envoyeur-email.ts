import { createTransport } from 'nodemailer';
import type { SMTPTransportOptions, SendMailOptions } from 'nodemailer';
import { ConfigSmtp, extraireAdresseExpediteur } from '../config/email.config';

/** Message prêt à partir, issu d'un job validé. */
export interface MessageEmail {
  /** Id de l'`OutboxEvent` : sert à construire un Message-ID stable. */
  eventId: string;
  destinataires: string[];
  sujet: string;
  texte: string;
  html?: string;
}

/** Résultat d'un envoi : des nombres seulement, jamais d'adresse. */
export interface ResultatEnvoi {
  acceptes: number;
  rejetes: number;
  /** Vrai en mode journal : rien n'est parti. */
  simule?: boolean;
}

export interface EnvoyeurEmail {
  envoyer(message: MessageEmail): Promise<ResultatEnvoi>;
  fermer(): void;
}

/** Sous-ensemble du transport nodemailer utilisé ici (remplaçable en test). */
export interface TransportSmtp {
  sendMail(
    options: SendMailOptions,
  ): Promise<{ accepted?: unknown[]; rejected?: unknown[] }>;
  close(): void;
}

export type FabriqueTransport = (
  options: SMTPTransportOptions,
) => TransportSmtp;

/**
 * Options du transport SMTP. Les délais d'expiration sont toujours explicites
 * (contrainte réseau) : connexion, accueil du serveur, résolution DNS et
 * inactivité pendant l'échange reprennent `SMTP_TIMEOUT_MS`, au lieu des
 * défauts de nodemailer (2 min pour la connexion, 10 min d'inactivité).
 */
export function optionsTransportSmtp(config: ConfigSmtp): SMTPTransportOptions {
  const delai = config.delaiExpirationMs;
  return {
    host: config.host,
    port: config.port,
    secure: config.secure,
    // Avec un compte, STARTTLS devient obligatoire : sans cela, nodemailer
    // enverrait le mot de passe en clair à un serveur (ou un intermédiaire) qui
    // ne le propose pas.
    ...(config.auth
      ? {
          auth: { user: config.auth.user, pass: config.auth.pass },
          requireTLS: !config.secure,
        }
      : {}),
    connectionTimeout: delai,
    greetingTimeout: delai,
    socketTimeout: delai,
    dnsTimeout: delai,
    // Jamais de journal du dialogue SMTP : il contiendrait les adresses et le
    // contenu du message.
    logger: false,
    debug: false,
  };
}

/**
 * Construit les options de `sendMail`. Un seul destinataire : en-tête `To`.
 * Plusieurs : copie cachée (`Bcc`), pour qu'aucun destinataire ne voie les
 * adresses des autres. Le Message-ID dérive de l'id de l'événement, si bien
 * qu'un réessai après une coupure produit un message identique, repérable
 * comme doublon.
 */
export function optionsMessage(
  from: string,
  message: MessageEmail,
): SendMailOptions {
  const domaine =
    extraireAdresseExpediteur(from)?.split('@')[1] ?? 'isseg.local';
  const destinataires =
    message.destinataires.length === 1
      ? { to: message.destinataires[0] }
      : { bcc: [...message.destinataires] };
  return {
    from,
    ...destinataires,
    subject: message.sujet,
    text: message.texte,
    ...(message.html !== undefined ? { html: message.html } : {}),
    messageId: `<notification-${message.eventId}@${domaine}>`,
    // Le message ne joint aucun fichier ni aucune URL distante.
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

export function creerEnvoyeurSmtp(
  config: ConfigSmtp,
  fabrique: FabriqueTransport = (options) => createTransport(options),
): EnvoyeurEmail {
  const transport = fabrique(optionsTransportSmtp(config));
  return {
    async envoyer(message) {
      const info = await transport.sendMail(
        optionsMessage(config.from, message),
      );
      // Rejet partiel : le serveur a accepté une partie des destinataires et
      // nodemailer ne lève pas d'erreur. Réessayer enverrait un doublon aux
      // destinataires acceptés : le job est donc considéré comme traité.
      return {
        acceptes: Array.isArray(info.accepted) ? info.accepted.length : 0,
        rejetes: Array.isArray(info.rejected) ? info.rejected.length : 0,
      };
    },
    fermer() {
      transport.close();
    },
  };
}

/**
 * Mode « journal seulement » (EMAILS_MODE=journal, développement) : rien
 * n'est envoyé ; le consommateur journalise l'id de l'événement et le nombre
 * de destinataires, comme pour un envoi réel, et rien d'autre.
 */
export function creerEnvoyeurJournal(): EnvoyeurEmail {
  return {
    async envoyer(message) {
      return {
        acceptes: message.destinataires.length,
        rejetes: 0,
        simule: true,
      };
    },
    fermer() {
      // Aucun transport à fermer.
    },
  };
}
