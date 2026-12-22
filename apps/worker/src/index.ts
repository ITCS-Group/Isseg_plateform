import 'dotenv/config';
import {
  ConfigEmail,
  ConfigEmailInvalideError,
  chargerConfigEmail,
} from './config/email.config';
import { createMoodleSyncWorker } from './moodle-sync/moodle-sync.worker';
import { createNotificationsEmailWorker } from './notifications-email/notifications-email.worker';

// Configuration contrôlée avant de démarrer quoi que ce soit : une erreur
// arrête le worker immédiatement, avec la liste des variables fautives (sans
// leur valeur).
let configEmail: ConfigEmail;
try {
  configEmail = chargerConfigEmail();
} catch (erreur) {
  console.error(
    erreur instanceof ConfigEmailInvalideError
      ? erreur.message
      : 'Configuration e-mail illisible',
  );
  process.exit(1);
}

console.log('Worker initialisé');

const moodleSyncWorker = createMoodleSyncWorker();
const notificationsEmail = createNotificationsEmailWorker(configEmail);

let arretEnCours = false;

const shutdown = async (signal: NodeJS.Signals) => {
  if (arretEnCours) return;
  arretEnCours = true;
  console.log(`Arrêt du worker (${signal})...`);

  // Chaque consommateur termine son job en cours puis se ferme ; l'échec de
  // l'un n'empêche pas la fermeture des autres.
  const fermetures = await Promise.allSettled([
    moodleSyncWorker.close(),
    ...(notificationsEmail ? [notificationsEmail.fermer()] : []),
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
