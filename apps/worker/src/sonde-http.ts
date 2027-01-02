import { type Server, createServer } from 'http';
import { lire, lireEntier } from './config/lecture-env';

/**
 * Adresse HTTP facultative du worker (`WORKER_HTTP_PORT`, absente par défaut).
 *
 * Certains hébergements n'acceptent qu'un service joignable en HTTP et
 * l'endorment sans visite : l'API le réveille alors en appelant `GET /health`
 * (`OUTBOX_REVEIL_WORKER_URL`). La réponse ne dit que « le processus tourne » :
 * aucune configuration, aucun contenu des files.
 */
export class ConfigSondeHttpInvalideError extends Error {
  constructor(public readonly problemes: string[]) {
    super(`Configuration HTTP du worker invalide : ${problemes.join(' ; ')}`);
    this.name = 'ConfigSondeHttpInvalideError';
  }
}

/** Port d'écoute, ou `undefined` si le worker ne doit rien exposer. */
export function chargerPortSondeHttp(
  env: NodeJS.ProcessEnv = process.env,
): number | undefined {
  if (lire(env, 'WORKER_HTTP_PORT') === undefined) return undefined;
  const problemes: string[] = [];
  const port = lireEntier(env, 'WORKER_HTTP_PORT', 0, 1, 65_535, problemes);
  if (problemes.length > 0) throw new ConfigSondeHttpInvalideError(problemes);
  return port;
}

export function creerSondeHttp(): Server {
  const serveur = createServer((requete, reponse) => {
    const chemin = (requete.url ?? '').split('?')[0];
    const trouve =
      chemin === '/health' &&
      (requete.method === 'GET' || requete.method === 'HEAD');
    reponse.writeHead(trouve ? 200 : 404, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    });
    reponse.end(
      requete.method === 'HEAD'
        ? undefined
        : JSON.stringify({ status: trouve ? 'ok' : 'introuvable' }),
    );
  });
  serveur.requestTimeout = 10_000;
  return serveur;
}
