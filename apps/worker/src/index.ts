import 'dotenv/config';
import {
  ConfigDocumentsPdf,
  ConfigDocumentsPdfInvalideError,
  chargerConfigDocumentsPdf,
} from './config/documents-pdf.config';
import {
  ConfigEmail,
  ConfigEmailInvalideError,
  chargerConfigEmail,
} from './config/email.config';
import {
  ConfigMoodleSync,
  ConfigMoodleSyncInvalideError,
  chargerConfigMoodleSync,
} from './config/moodle-sync.config';
import {
  ConfigRedisInvalideError,
  verifierConfigRedis,
} from './config/redis-connection';
import { createDocumentsPdfWorker } from './documents-pdf/documents-pdf.worker';
import { createMoodleSyncWorker } from './moodle-sync/moodle-sync.worker';
import { createNotificationsEmailWorker } from './notifications-email/notifications-email.worker';
import {
  ConfigSondeHttpInvalideError,
  chargerPortSondeHttp,
  creerSondeHttp,
} from './sonde-http';

// Configuration contrôlée avant de démarrer quoi que ce soit : une erreur
// arrête le worker immédiatement, avec la liste des variables fautives (sans
// leur valeur). Toutes les configurations sont lues avant de conclure, pour
// signaler tous les problèmes d'un coup.
let configEmail: ConfigEmail | undefined;
let configMoodleSync: ConfigMoodleSync | undefined;
let configDocumentsPdf: ConfigDocumentsPdf | undefined;
let portSondeHttp: number | undefined;
const erreursConfig: string[] = [];
try {
  verifierConfigRedis();
} catch (erreur) {
  erreursConfig.push(
    erreur instanceof ConfigRedisInvalideError
      ? erreur.message
      : 'Configuration Redis illisible',
  );
}
try {
  configEmail = chargerConfigEmail();
} catch (erreur) {
  erreursConfig.push(
    erreur instanceof ConfigEmailInvalideError
      ? erreur.message
      : 'Configuration e-mail illisible',
  );
}
try {
  configMoodleSync = chargerConfigMoodleSync();
} catch (erreur) {
  erreursConfig.push(
    erreur instanceof ConfigMoodleSyncInvalideError
      ? erreur.message
      : 'Configuration moodle-sync illisible',
  );
}
try {
  configDocumentsPdf = chargerConfigDocumentsPdf();
} catch (erreur) {
  erreursConfig.push(
    erreur instanceof ConfigDocumentsPdfInvalideError
      ? erreur.message
      : 'Configuration documents-pdf illisible',
  );
}
try {
  portSondeHttp = chargerPortSondeHttp();
} catch (erreur) {
  erreursConfig.push(
    erreur instanceof ConfigSondeHttpInvalideError
      ? erreur.message
      : 'Configuration HTTP du worker illisible',
  );
}
if (
  erreursConfig.length > 0 ||
  !configEmail ||
  !configMoodleSync ||
  !configDocumentsPdf
) {
  for (const message of erreursConfig) console.error(message);
  process.exit(1);
}

console.log('Worker initialisé');

const moodleSync = createMoodleSyncWorker(configMoodleSync);
const notificationsEmail = createNotificationsEmailWorker(configEmail);
const documentsPdf = createDocumentsPdfWorker(configDocumentsPdf);

// Sans consommateur actif, rien ne maintiendrait le processus en vie : il
// s'arrêterait aussitôt et Docker (restart: unless-stopped) le relancerait en
// boucle. On le garde donc en attente jusqu'au signal d'arrêt.
const veille =
  !moodleSync && !notificationsEmail && !documentsPdf
    ? setInterval(() => undefined, 2 ** 30)
    : undefined;
if (veille) {
  console.log(
    'Aucun consommateur actif (EMAILS_ACTIFS, MOODLE_SYNC_ACTIF et DOCUMENTS_ACTIFS à false) : worker en attente',
  );
}

const sondeHttp = portSondeHttp !== undefined ? creerSondeHttp() : undefined;
if (sondeHttp) {
  // Un port déjà pris n'empêche pas de traiter les files.
  sondeHttp.on('error', (erreur: Error) =>
    console.error(`Adresse HTTP du worker : ${erreur.message}`),
  );
  sondeHttp.listen(portSondeHttp, () =>
    console.log(`Worker joignable sur le port ${portSondeHttp} (/health)`),
  );
}

let arretEnCours = false;

const shutdown = async (signal: NodeJS.Signals) => {
  if (arretEnCours) return;
  arretEnCours = true;
  console.log(`Arrêt du worker (${signal})...`);
  if (veille) clearInterval(veille);
  sondeHttp?.close();

  // Chaque consommateur termine son job en cours puis se ferme ; l'échec de
  // l'un n'empêche pas la fermeture des autres.
  const fermetures = await Promise.allSettled([
    ...(moodleSync ? [moodleSync.fermer()] : []),
    ...(notificationsEmail ? [notificationsEmail.fermer()] : []),
    ...(documentsPdf ? [documentsPdf.fermer()] : []),
  ]);
  const echecs = fermetures.filter(
    (resultat) => resultat.status === 'rejected',
  ).length;
  if (echecs > 0)
    console.error(`Arrêt du worker : ${echecs} fermeture(s) en échec`);
  process.exit(echecs > 0 ? 1 : 0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
