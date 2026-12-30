import { CategorieNotification, NatureRequete, Prisma, StatutRequete } from '@prisma/client';
import type { NotificationsService } from '../../notifications/notifications.service';

/** Champs nécessaires pour prévenir la personne qui a ouvert la requête. */
export const DEMANDEUR_A_PREVENIR_SELECT = {
  select: { utilisateur: { select: { id: true, estActif: true } } },
} satisfies Prisma.PersonnelDefaultArgs;

const NATURE_LIBELLES: Record<NatureRequete, string> = {
  [NatureRequete.PANNE_MATERIEL]: 'panne de matériel',
  [NatureRequete.RESEAU]: 'internet ou réseau',
  [NatureRequete.ACCES_COMPTE]: 'compte ou mot de passe',
  [NatureRequete.INSTALLATION_LOGICIEL]: 'installation d’un logiciel',
  [NatureRequete.INCIDENT_SECURITE]: 'incident de sécurité',
  [NatureRequete.AUTRE]: 'autre demande',
};

type StatutNotifie = Exclude<StatutRequete, 'OUVERTE'>;

const TEXTES: Record<StatutNotifie, { titre: string; suite: string }> = {
  [StatutRequete.EN_COURS]: {
    titre: 'Requête informatique prise en charge',
    suite: 'est prise en charge par le service informatique.',
  },
  [StatutRequete.CLOTUREE]: {
    titre: 'Requête informatique clôturée',
    suite: 'a été clôturée par le service informatique.',
  },
};

interface RequeteANotifier {
  id: string;
  nature: NatureRequete;
  demandeur: { utilisateur: { id: string; estActif: boolean } };
}

/** Prévient le technicien à qui une requête est confiée, sauf s'il se la confie lui-même. */
export async function notifierTechnicien(
  notifications: NotificationsService,
  tx: Prisma.TransactionClient,
  requete: Pick<RequeteANotifier, 'id' | 'nature'>,
  technicienUserId: string,
  actorId: string,
): Promise<void> {
  if (technicienUserId === actorId) return;
  await notifications.notifier(
    tx,
    {
      destinataireIds: [technicienUserId],
      categorie: CategorieNotification.SUPPORT_IT,
      titre: 'Requête informatique à traiter',
      message: `La requête « ${NATURE_LIBELLES[requete.nature]} » vous est confiée.`,
      lien: `/it/requetes/${requete.id}`,
      entity: 'Requete',
      entityId: requete.id,
    },
    actorId,
  );
}

/**
 * Prévient la personne qui a ouvert la requête qu'elle change d'état, dans la
 * transaction de ce changement. Rien pour un compte désactivé, ni quand cette
 * personne est elle-même l'auteur de l'action. La description et le compte
 * rendu ne sont pas recopiés : ils se lisent sur la fiche.
 */
export async function notifierDemandeur(
  notifications: NotificationsService,
  tx: Prisma.TransactionClient,
  requete: RequeteANotifier,
  statut: StatutNotifie,
  actorId: string,
): Promise<void> {
  const { id: destinataireId, estActif } = requete.demandeur.utilisateur;
  if (!estActif || destinataireId === actorId) return;

  await notifications.notifier(
    tx,
    {
      destinataireIds: [destinataireId],
      categorie: CategorieNotification.SUPPORT_IT,
      titre: TEXTES[statut].titre,
      message: `Votre requête « ${NATURE_LIBELLES[requete.nature]} » ${TEXTES[statut].suite}`,
      lien: `/assistance/${requete.id}`,
      entity: 'Requete',
      entityId: requete.id,
    },
    actorId,
  );
}
