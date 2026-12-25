import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { requeteEnCours } from './contexte-requete';
import type { FormatJournal } from './observabilite.config';

/** Message accompagné de champs : seuls ceux-ci sont ajoutés à la ligne JSON. */
export interface EvenementJournal {
  message: string;
  [champ: string]: string | number | boolean | undefined;
}

const NIVEAUX: Record<LogLevel, string> = {
  log: 'info',
  warn: 'warn',
  error: 'error',
  fatal: 'fatal',
  debug: 'debug',
  verbose: 'debug',
};

function estEvenement(message: unknown): message is EvenementJournal {
  return (
    typeof message === 'object' &&
    message !== null &&
    !(message instanceof Error) &&
    typeof (message as { message?: unknown }).message === 'string'
  );
}

function champs(message: unknown): Record<string, unknown> {
  if (estEvenement(message)) return { ...message };
  if (message instanceof Error) return { message: message.message, pile: message.stack };
  return { message };
}

/**
 * Journal de l'API. Ajoute l'identifiant de la requête en cours à chaque
 * ligne, quel que soit le service qui écrit, et peut produire du JSON (une
 * ligne par message). Les `Logger` existants n'ont pas à changer.
 */
export class JournalApi extends ConsoleLogger {
  constructor(private readonly format: FormatJournal) {
    super('', { logLevels: ['fatal', 'error', 'warn', 'log'] });
  }

  protected printMessages(
    messages: unknown[],
    context = '',
    logLevel: LogLevel = 'log',
    writeStreamType?: 'stdout' | 'stderr',
  ): void {
    if (this.format === 'json') {
      for (const message of messages) {
        this.ecrire(logLevel, context, champs(message), writeStreamType);
      }
      return;
    }
    const requete = requeteEnCours();
    super.printMessages(
      messages.map((message) => {
        const texte = estEvenement(message) ? message.message : message;
        return requete && typeof texte === 'string' ? `${texte} [requête ${requete}]` : texte;
      }),
      context,
      logLevel,
      writeStreamType,
    );
  }

  protected printStackTrace(pile: string): void {
    if (this.format !== 'json') return super.printStackTrace(pile);
    if (pile) this.ecrire('error', '', { message: "Pile de l'erreur précédente", pile }, 'stderr');
  }

  private ecrire(
    niveau: LogLevel,
    contexte: string,
    contenu: Record<string, unknown>,
    flux: 'stdout' | 'stderr' = 'stdout',
  ): void {
    const base = {
      date: new Date().toISOString(),
      niveau: NIVEAUX[niveau],
      ...(contexte && { contexte }),
      requete: requeteEnCours(),
    };
    let ligne: string;
    try {
      ligne = JSON.stringify({ ...contenu, ...base });
    } catch {
      // Référence circulaire, BigInt… : mieux vaut un message pauvre qu'une exception.
      ligne = JSON.stringify({ ...base, message: String(contenu.message) });
    }
    process[flux].write(`${ligne}\n`);
  }
}
