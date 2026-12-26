import { Inject, Injectable } from '@nestjs/common';
import { Prisma, StatutDossier, StatutValidation } from '@prisma/client';
import type { ConfigMoodle } from './moodle.config';
import {
  type CompteSource,
  type EvenementMoodle,
  evenementCategorie,
  evenementCours,
  evenementDesinscription,
  evenementInscription,
  evenementUtilisateur,
  MOODLE_UTILISATEUR_SYNC,
  ROLES_COMPTE_MOODLE,
} from './moodle-sync.events';

/** Jeton d'injection de la configuration Moodle (`ConfigMoodle`). */
export const CONFIG_MOODLE = Symbol('CONFIG_MOODLE');

const COMPTE_SELECT = {
  id: true,
  email: true,
  nom: true,
  prenom: true,
} satisfies Prisma.UtilisateurSelect;

/**
 * Étudiants « actifs » d'une classe pour l'année universitaire active :
 * - une `Inscription` active dans la classe ;
 * - ou un dossier d'inscription passé à INSCRIT dans la classe (le workflow
 *   d'inscription ne crée pas encore la ligne `Inscription`), sauf si une
 *   `Inscription` de la même année a été désactivée (abandon).
 *
 * Partagé par les déclencheurs (inscription des étudiants à un nouveau cours
 * Moodle) et par le contrôle d'accès au lien Moodle, pour que les deux
 * reposent sur la même définition.
 */
export function filtreEtudiantsActifsDeClasse(classeId: string): Prisma.EtudiantWhereInput {
  const anneeActive = { estActive: true };
  return {
    OR: [
      { inscriptions: { some: { classeId, estActive: true, anneeUniversitaire: anneeActive } } },
      {
        dossiers: {
          some: { classeId, statutDossier: StatutDossier.INSCRIT, anneeUniversitaire: anneeActive },
        },
        inscriptions: { none: { estActive: false, anneeUniversitaire: anneeActive } },
      },
    ],
  };
}

/**
 * Classes où un compte étudiant est « actif » pour l'année universitaire
 * active : même définition que `filtreEtudiantsActifsDeClasse`, lue depuis la
 * classe. Les deux filtres doivent évoluer ensemble.
 */
export function filtreClassesActivesDeLEtudiant(userId: string): Prisma.ClasseWhereInput {
  const anneeActive = { estActive: true };
  return {
    OR: [
      { inscriptions: { some: { etudiant: { userId }, estActive: true, anneeUniversitaire: anneeActive } } },
      {
        dossiersInscription: {
          some: {
            statutDossier: StatutDossier.INSCRIT,
            anneeUniversitaire: anneeActive,
            etudiant: {
              userId,
              inscriptions: { none: { estActive: false, anneeUniversitaire: anneeActive } },
            },
          },
        },
      },
    ],
  };
}

/**
 * Écrit les événements de synchronisation Moodle dans l'outbox, dans la
 * transaction de l'appelant et dans l'ordre fourni.
 *
 * Point de substitution unique : quand le relais d'outbox (B-05a) exposera
 * `OutboxService.publier`, seul le corps de cette fonction changera.
 *
 * - Une seule requête (`createMany`) quel que soit le nombre d'événements :
 *   une classe entière inscrite à un nouveau cours ne doit pas multiplier les
 *   allers-retours vers une base distante dans une transaction bornée.
 * - Ordre des dépendances (catégorie et comptes avant le cours, cours avant
 *   les inscriptions) : le relais publie selon la colonne `ordre`, séquence
 *   attribuée par PostgreSQL dans l'ordre des lignes insérées. `createdAt`
 *   reste strictement croissant (une milliseconde d'écart) pour que les
 *   listes triées par date (administration de l'outbox) suivent le même
 *   ordre. Le worker traite de toute façon un 422 `DEPENDANCE_ABSENTE` en
 *   réessayant plus tard.
 */
export async function ecrireEvenementsMoodle(
  tx: Prisma.TransactionClient,
  evenements: readonly EvenementMoodle[],
): Promise<number> {
  if (evenements.length === 0) return 0;
  const debut = Date.now();
  await tx.outboxEvent.createMany({
    data: evenements.map((evenement, rang) => ({
      aggregateId: evenement.aggregateId,
      eventType: evenement.eventType,
      payload: evenement.payload as unknown as Prisma.InputJsonValue,
      createdAt: new Date(debut + rang),
    })),
  });
  return evenements.length;
}

/** Issue d'une resynchronisation manuelle. */
export type ResultatResynchronisation =
  | { statut: 'INTROUVABLE' }
  | { statut: 'NON_ELIGIBLE'; motif: string }
  | { statut: 'EMIS'; evenements: number };

/**
 * Production des événements de synchronisation Moodle (chantier B-10b).
 *
 * Chaque méthode est appelée par un service métier **dans sa transaction**,
 * après la mutation : si la transaction échoue, aucun événement n'est écrit ;
 * si l'écriture d'un événement échoue, la mutation est annulée.
 *
 * Option désactivée (`LMS_MOODLE_ACTIF=false`, valeur par défaut) : chaque
 * méthode rend la main immédiatement, sans lecture ni écriture en base.
 */
@Injectable()
export class MoodleSyncService {
  constructor(@Inject(CONFIG_MOODLE) private readonly config: ConfigMoodle) {}

  estActif(): boolean {
    return this.config.actif;
  }

  /**
   * Création ou modification d'un compte : synchronise le compte s'il porte
   * le rôle ETUDIANT ou ENSEIGNANT (`roles` = noms des rôles du compte).
   *
   * Un compte enseignant est créé dans Moodle dès sa création. Un compte
   * seulement étudiant, lui, n'y entre qu'à son inscription effective
   * (`etudiantActiveDansAnnee`) : la Scolarité crée le compte inactif avant
   * la validation du dossier, et Moodle enverrait sinon son mot de passe à
   * un étudiant pas encore inscrit. Ensuite, ses modifications (nom, prénom,
   * e-mail) ne sont reprises que s'il a déjà été envoyé vers Moodle.
   */
  async compteModifie(
    tx: Prisma.TransactionClient,
    compte: CompteSource & { roles: readonly string[] },
  ): Promise<number> {
    if (!this.config.actif) return 0;
    if (!compte.roles.some((role) => ROLES_COMPTE_MOODLE.includes(role))) return 0;
    if (!compte.roles.includes('ENSEIGNANT')) {
      const dejaEnvoye = await tx.outboxEvent.findFirst({
        where: { aggregateId: compte.id, eventType: MOODLE_UTILISATEUR_SYNC },
        select: { id: true },
      });
      if (!dejaEnvoye) return 0;
    }
    return ecrireEvenementsMoodle(tx, [evenementUtilisateur(compte)]);
  }

  /**
   * Cours-classe rattaché à un cours approuvé : catégorie de la filière,
   * comptes (enseignant, étudiants actifs de la classe), cours, puis
   * inscriptions (enseignant, puis étudiants). Rien si le cours n'est pas
   * approuvé : aucun cours Moodle n'est créé pour un cours non validé.
   */
  async coursClasseRattache(tx: Prisma.TransactionClient, coursClasseId: string): Promise<number> {
    if (!this.config.actif) return 0;
    const evenements = await this.evenementsCoursClasse(tx, coursClasseId);
    return ecrireEvenementsMoodle(tx, evenements ?? []);
  }

  /**
   * Étudiant actif dans sa classe pour une année (inscription validée,
   * reprise accordée) : compte, puis inscription aux cours Moodle des
   * cours-classes approuvés de sa classe.
   */
  async etudiantActiveDansAnnee(
    tx: Prisma.TransactionClient,
    etudiantId: string,
    anneeId: string,
  ): Promise<number> {
    if (!this.config.actif) return 0;
    const etudiant = await tx.etudiant.findUnique({
      where: { id: etudiantId },
      select: { utilisateur: { select: COMPTE_SELECT } },
    });
    if (!etudiant) return 0;

    const classeIds = await this.classesDeLAnnee(tx, etudiantId, anneeId, 'actives');
    if (classeIds.length === 0) return 0;

    const coursClasses = await tx.coursClasse.findMany({
      where: { classeId: { in: classeIds }, cours: { statutValidation: StatutValidation.APPROUVE } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });

    const compte = etudiant.utilisateur;
    return ecrireEvenementsMoodle(tx, [
      evenementUtilisateur(compte),
      ...coursClasses.map((cc) => evenementInscription(cc.id, compte.id, 'ETUDIANT')),
    ]);
  }

  /**
   * Étudiant retiré de sa classe pour une année (abandon constaté) :
   * désinscription de tous les cours Moodle des cours-classes de sa classe.
   * Le microservice répond `DEJA_ABSENT` pour un cours jamais créé.
   */
  async etudiantRetireDeAnnee(
    tx: Prisma.TransactionClient,
    etudiantId: string,
    anneeId: string,
  ): Promise<number> {
    if (!this.config.actif) return 0;
    const etudiant = await tx.etudiant.findUnique({
      where: { id: etudiantId },
      select: { userId: true },
    });
    if (!etudiant) return 0;

    const classeIds = await this.classesDeLAnnee(tx, etudiantId, anneeId, 'toutes');
    if (classeIds.length === 0) return 0;

    const coursClasses = await tx.coursClasse.findMany({
      where: { classeId: { in: classeIds } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });

    return ecrireEvenementsMoodle(
      tx,
      coursClasses.map((cc) => evenementDesinscription(cc.id, etudiant.userId)),
    );
  }

  // ── Resynchronisation manuelle (POST /moodle/resynchroniser) ───────────────

  /**
   * Réémet le compte, puis ses inscriptions : comme étudiant, aux cours de sa
   * classe pour l'année active ; comme enseignant, aux cours-classes
   * approuvés de ses cours.
   */
  async resynchroniserUtilisateur(
    tx: Prisma.TransactionClient,
    utilisateurId: string,
  ): Promise<ResultatResynchronisation> {
    if (!this.config.actif) return { statut: 'EMIS', evenements: 0 };
    const compte = await tx.utilisateur.findUnique({
      where: { id: utilisateurId },
      select: {
        ...COMPTE_SELECT,
        roles: { select: { role: { select: { nomRole: true } } } },
        etudiant: { select: { id: true } },
        personnel: { select: { enseignant: { select: { id: true } } } },
      },
    });
    if (!compte) return { statut: 'INTROUVABLE' };

    const roles = compte.roles.map((lien) => lien.role.nomRole);
    if (!roles.some((role) => ROLES_COMPTE_MOODLE.includes(role))) {
      return {
        statut: 'NON_ELIGIBLE',
        motif: 'Seuls les comptes portant le rôle ETUDIANT ou ENSEIGNANT sont synchronisés avec Moodle.',
      };
    }

    const evenements: EvenementMoodle[] = [evenementUtilisateur(compte)];

    if (compte.etudiant) {
      const anneeActive = await tx.anneeUniversitaire.findFirst({
        where: { estActive: true },
        select: { id: true },
      });
      const classeIds = anneeActive
        ? await this.classesDeLAnnee(tx, compte.etudiant.id, anneeActive.id, 'actives')
        : [];
      if (classeIds.length > 0) {
        const coursClasses = await tx.coursClasse.findMany({
          where: {
            classeId: { in: classeIds },
            cours: { statutValidation: StatutValidation.APPROUVE },
          },
          select: { id: true },
          orderBy: { createdAt: 'asc' },
        });
        evenements.push(
          ...coursClasses.map((cc) => evenementInscription(cc.id, compte.id, 'ETUDIANT')),
        );
      }
    }

    const enseignantId = compte.personnel?.enseignant?.id;
    if (enseignantId) {
      const coursClasses = await tx.coursClasse.findMany({
        where: { cours: { enseignantId, statutValidation: StatutValidation.APPROUVE } },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      evenements.push(
        ...coursClasses.map((cc) => evenementInscription(cc.id, compte.id, 'ENSEIGNANT')),
      );
    }

    return { statut: 'EMIS', evenements: await ecrireEvenementsMoodle(tx, evenements) };
  }

  /** Réémet toute la séquence d'un cours-classe (cf. `coursClasseRattache`). */
  async resynchroniserCoursClasse(
    tx: Prisma.TransactionClient,
    coursClasseId: string,
  ): Promise<ResultatResynchronisation> {
    if (!this.config.actif) return { statut: 'EMIS', evenements: 0 };
    const existe = await tx.coursClasse.findUnique({
      where: { id: coursClasseId },
      select: { id: true },
    });
    if (!existe) return { statut: 'INTROUVABLE' };

    const evenements = await this.evenementsCoursClasse(tx, coursClasseId);
    if (evenements === null) {
      return {
        statut: 'NON_ELIGIBLE',
        motif: "Le cours n'est pas approuvé : aucun cours Moodle n'est créé pour ce cours-classe.",
      };
    }
    return { statut: 'EMIS', evenements: await ecrireEvenementsMoodle(tx, evenements) };
  }

  // ── Interne ────────────────────────────────────────────────────────────────

  /**
   * Séquence complète d'un cours-classe, ou `null` s'il est introuvable ou si
   * son cours n'est pas approuvé.
   */
  private async evenementsCoursClasse(
    tx: Prisma.TransactionClient,
    coursClasseId: string,
  ): Promise<EvenementMoodle[] | null> {
    const coursClasse = await tx.coursClasse.findUnique({
      where: { id: coursClasseId },
      select: {
        id: true,
        classeId: true,
        cours: {
          select: {
            codeCours: true,
            titre: true,
            description: true,
            statutValidation: true,
            enseignant: {
              select: { personnel: { select: { utilisateur: { select: COMPTE_SELECT } } } },
            },
          },
        },
        classe: {
          select: {
            codeClasse: true,
            libelle: true,
            filiereId: true,
            filiere: { select: { id: true, nom: true } },
          },
        },
      },
    });
    if (!coursClasse || coursClasse.cours.statutValidation !== StatutValidation.APPROUVE) {
      return null;
    }

    const etudiants = await tx.etudiant.findMany({
      where: filtreEtudiantsActifsDeClasse(coursClasse.classeId),
      select: { utilisateur: { select: COMPTE_SELECT } },
      orderBy: { id: 'asc' },
    });

    const enseignant = coursClasse.cours.enseignant.personnel.utilisateur;
    const comptesEtudiants = etudiants
      .map((etudiant) => etudiant.utilisateur)
      .filter((compte) => compte.id !== enseignant.id);

    return [
      evenementCategorie(coursClasse.classe.filiere),
      evenementUtilisateur(enseignant),
      ...comptesEtudiants.map((compte) => evenementUtilisateur(compte)),
      evenementCours(coursClasse),
      evenementInscription(coursClasse.id, enseignant.id, 'ENSEIGNANT'),
      ...comptesEtudiants.map((compte) => evenementInscription(coursClasse.id, compte.id, 'ETUDIANT')),
    ];
  }

  /**
   * Classes d'un étudiant pour une année : celle de son `Inscription` et celle
   * de son dossier passé à INSCRIT (souvent la même).
   * - `actives` : aucune classe si l'`Inscription` de l'année est désactivée
   *   (abandon), sinon l'inscription active et le dossier INSCRIT ;
   * - `toutes` : sans tenir compte de l'état de l'inscription (désinscription).
   */
  private async classesDeLAnnee(
    tx: Prisma.TransactionClient,
    etudiantId: string,
    anneeId: string,
    mode: 'actives' | 'toutes',
  ): Promise<string[]> {
    const cle = { etudiantId_anneeId: { etudiantId, anneeId } };
    const inscription = await tx.inscription.findUnique({
      where: cle,
      select: { classeId: true, estActive: true },
    });
    if (mode === 'actives' && inscription && !inscription.estActive) return [];

    const dossier = await tx.dossierInscription.findUnique({
      where: cle,
      select: { classeId: true, statutDossier: true },
    });

    const classeIds = new Set<string>();
    if (inscription) classeIds.add(inscription.classeId);
    if (dossier?.statutDossier === StatutDossier.INSCRIT) classeIds.add(dossier.classeId);
    return [...classeIds];
  }
}
