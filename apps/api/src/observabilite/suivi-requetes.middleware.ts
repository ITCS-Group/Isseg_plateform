import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { dansRequete, ENTETE_REQUETE, identifiantRequete } from './contexte-requete';
import type { EvenementJournal } from './journal-api';
import type { MesuresHttp } from './mesures-http';
import type { ConfigObservabilite } from './observabilite.config';

/** Convention courante : le client a fermé la connexion avant la réponse. */
const STATUT_INTERROMPUE = 499;
/** Interrogées en continu par la supervision : ni journalisées ni mesurées. */
const ROUTES_SANTE = /^\/api\/v1\/health(\/|$)/;

/**
 * Premier middleware de l'API : donne un identifiant à chaque requête, puis
 * mesure et journalise sa fin.
 *
 * Le journal porte le motif de la route, jamais l'URL reçue : celle-ci peut
 * contenir un matricule, un nom recherché ou un code de vérification. Ni
 * adresse IP, ni en-tête, ni corps ; l'utilisateur est désigné par son
 * identifiant interne.
 */
export function suivreRequetes(config: ConfigObservabilite, mesures: MesuresHttp) {
  const logger = new Logger('HTTP');

  return (req: Request, res: Response, next: NextFunction): void => {
    const requete = { id: identifiantRequete(req.headers['x-request-id']) };
    const debut = performance.now();
    let terminee = false;

    const terminer = (interrompue: boolean): void => {
      if (terminee) return;
      terminee = true;
      const motif: unknown = (req.route as { path?: unknown } | undefined)?.path;
      if (typeof motif === 'string' && ROUTES_SANTE.test(motif)) return;

      const route = typeof motif === 'string' ? motif : 'inconnue';
      const statut = interrompue ? STATUT_INTERROMPUE : res.statusCode;
      const dureeMs = Math.round(performance.now() - debut);
      mesures.enregistrer({ route: `${req.method} ${route}`, statut, dureeMs, interrompue });

      const anomalie = statut >= 500 || dureeMs >= config.requeteLenteMs;
      if (!anomalie && config.requetes === 'anomalies') return;
      const ligne: EvenementJournal = {
        message: `${req.method} ${route} ${statut} ${dureeMs} ms`,
        methode: req.method,
        route,
        statut,
        dureeMs,
        utilisateurId: (req as { user?: { id?: string } }).user?.id,
      };
      // L'événement vient de la socket, hors du contexte de la requête.
      dansRequete(requete, () => (anomalie ? logger.warn(ligne) : logger.log(ligne)));
    };

    res.setHeader(ENTETE_REQUETE, requete.id);
    res.once('finish', () => terminer(false));
    res.once('close', () => terminer(true));
    dansRequete(requete, next);
  };
}
