import { Inject, Injectable } from '@nestjs/common';
import { EtapeCircuitNotes, Prisma } from '@prisma/client';
import {
  PerimetreService,
  ROLES_A_PERIMETRE,
  type RoleAPerimetre,
} from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { PrismaService } from '../../database/prisma/prisma.service';
import { LIBELLES_ETAPES_CIRCUIT_NOTES, estEtapeDuTitulaire } from './circuit-notes';
import {
  ETAPES_DECISIONNELLES,
  type ConfigCircuitNotes,
  type EtapeDecisionnelle,
} from './circuit-notes.config';

/** Jeton d'injection de la configuration du circuit (`configuration.ts` → `circuitNotes`). */
export const CONFIG_CIRCUIT_NOTES = Symbol('CONFIG_CIRCUIT_NOTES');

/**
 * Contexte d'un lot nécessaire pour décider (N-03) : étape et version, titulaire
 * du cours (séparation des rôles), filière, département et section (périmètre
 * et destinataires), libellés des notifications.
 */
export const LOT_CONTEXTE_SELECT = {
  id: true,
  etapeCourante: true,
  version: true,
  coursClasseId: true,
  anneeId: true,
  session: true,
  coursClasse: {
    select: {
      cours: {
        select: {
          codeCours: true,
          titre: true,
          enseignant: { select: { personnel: { select: { userId: true } } } },
        },
      },
      classe: {
        select: {
          libelle: true,
          filiere: {
            select: {
              id: true,
              departementId: true,
              section: { select: { id: true, departementId: true } },
            },
          },
        },
      },
    },
  },
  anneeUniversitaire: { select: { libelle: true } },
} satisfies Prisma.LotNotesSelect;

export type LotContexte = Prisma.LotNotesGetPayload<{ select: typeof LOT_CONTEXTE_SELECT }>;

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

export type Habilitation = { habilite: true; role: string } | { habilite: false; raison: string };

/** Plafond de destinataires d'une notification d'étape (garde-fou). */
const DESTINATAIRES_MAX = 100;

function estRoleAPerimetre(role: string): role is RoleAPerimetre {
  return (ROLES_A_PERIMETRE as readonly string[]).includes(role);
}

/**
 * Qui décide à quelle étape du circuit des notes (N-03).
 *
 * Un compte est habilité à une étape s'il détient l'un des rôles configurés
 * pour cette étape (`circuit-notes.config.ts`) et que ce rôle couvre le lot :
 * - `ENSEIGNANT` : seulement le titulaire du cours du lot ;
 * - rôle à périmètre (`CHEF_DEPARTEMENT`, `CHEF_SECTION`,
 *   `SECRETAIRE_DEPARTEMENT`) : la filière de la classe du lot est dans le
 *   périmètre que **ce rôle** lui donne (B-03), un autre rôle du même compte
 *   ne l'élargit pas ;
 * - tout autre rôle (`DGA_ETUDES`, `DIRECTEUR_GENERAL`…) : tous les lots.
 *
 * Séparation des rôles (REGLES_IMPLEMENTATION § 2 règle 2) : le titulaire du
 * cours ne décide qu'à la saisie enseignant et à la présentation aux
 * étudiants (N-02b, `ETAPES_DU_TITULAIRE`) ; il ne valide jamais ses propres
 * notes à une étape ultérieure, quel que soit son autre rôle. ADMIN n'a aucun
 * passe-droit : il ne décide que s'il est explicitement configuré.
 */
@Injectable()
export class DecideursCircuitNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perimetres: PerimetreService,
    @Inject(CONFIG_CIRCUIT_NOTES) private readonly config: ConfigCircuitNotes,
  ) {}

  /** Rôles habilités à une étape. */
  rolesEtape(etape: EtapeDecisionnelle): readonly string[] {
    return this.config.rolesParEtape[etape];
  }

  /** Union des rôles habilités à au moins une étape (garde de la route de décision). */
  tousLesRolesDecideurs(): string[] {
    return [...new Set(ETAPES_DECISIONNELLES.flatMap((etape) => this.rolesEtape(etape)))];
  }

  async habilitation(
    user: Appelant,
    lot: LotContexte,
    etape: EtapeDecisionnelle,
  ): Promise<Habilitation> {
    const estTitulaire = titulaireDuLot(lot) === user.id;
    const libelle = LIBELLES_ETAPES_CIRCUIT_NOTES[etape];

    if (!estEtapeDuTitulaire(etape) && estTitulaire) {
      return {
        habilite: false,
        raison:
          'Séparation des rôles : le titulaire du cours ne peut pas décider sur ses propres notes ' +
          `à l'étape « ${libelle} ».`,
      };
    }

    const roles = this.rolesEtape(etape).filter((role) => user.roles.includes(role));
    if (roles.length === 0) {
      return {
        habilite: false,
        raison: `Aucun de vos rôles n'est habilité à décider à l'étape « ${libelle} ».`,
      };
    }

    for (const role of roles) {
      if (role === 'ENSEIGNANT') {
        if (estTitulaire) return { habilite: true, role };
      } else if (estRoleAPerimetre(role)) {
        const perimetre = await this.perimetres.pour({ id: user.id, roles: [role] }, []);
        if (perimetre?.filiereIds.includes(lot.coursClasse.classe.filiere.id)) {
          return { habilite: true, role };
        }
      } else {
        return { habilite: true, role };
      }
    }

    return {
      habilite: false,
      raison: `Ce lot n'est pas dans votre périmètre pour l'étape « ${libelle} ».`,
    };
  }

  /**
   * Comptes actifs habilités à décider sur ce lot à `etape` : destinataires de
   * la notification envoyée quand le lot y arrive. Même règles que
   * `habilitation`, exprimées en requête (le titulaire est exclu après la
   * saisie). Liste vide si personne n'est désigné : le circuit est alors
   * bloqué à cette étape, ce que l'appelant signale.
   */
  async destinataires(
    client: PrismaService | Prisma.TransactionClient,
    lot: LotContexte,
    etape: EtapeDecisionnelle,
  ): Promise<string[]> {
    const departementId = departementDuLot(lot);
    const sectionId = lot.coursClasse.classe.filiere.section?.id ?? null;
    const titulaireId = titulaireDuLot(lot);

    const conditions: Prisma.UtilisateurWhereInput[] = [];
    for (const role of this.rolesEtape(etape)) {
      const aLeRole: Prisma.UtilisateurWhereInput = { roles: { some: { role: { nomRole: role } } } };
      switch (role) {
        case 'ENSEIGNANT':
          conditions.push({ ...aLeRole, id: titulaireId });
          break;
        case 'CHEF_DEPARTEMENT':
          if (departementId) {
            conditions.push({
              ...aLeRole,
              personnel: { actif: true, departementDirige: { id: departementId } },
            });
          }
          break;
        case 'CHEF_SECTION':
          if (sectionId) {
            conditions.push({
              ...aLeRole,
              personnel: { actif: true, sectionsDirigees: { some: { id: sectionId, actif: true } } },
            });
          }
          break;
        case 'SECRETAIRE_DEPARTEMENT':
          if (departementId) {
            conditions.push({ ...aLeRole, personnel: { actif: true, departementId } });
          }
          break;
        default:
          conditions.push(aLeRole);
      }
    }
    if (conditions.length === 0) return [];

    const comptes = await client.utilisateur.findMany({
      where: {
        estActif: true,
        AND: [
          { OR: conditions },
          ...(!estEtapeDuTitulaire(etape) ? [{ NOT: { id: titulaireId } }] : []),
        ],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: DESTINATAIRES_MAX,
    });
    return comptes.map((compte) => compte.id);
  }

  /**
   * Destinataires du dépôt d'un lot publié (N-04). Source : spécification
   * Chefs de département § 3.3, « un dépôt final unique et électronique est
   * distribué au département, à la Scolarité et à la DGA Études ». Le
   * département est représenté par son chef et ses secrétaires
   * (`SECRETAIRE_DEPARTEMENT` de la fiche du personnel, même hypothèse que
   * B-03) ; la Scolarité et la DGA Études par tous leurs comptes actifs.
   */
  async destinatairesDepot(
    client: PrismaService | Prisma.TransactionClient,
    lot: LotContexte,
  ): Promise<string[]> {
    const departementId = departementDuLot(lot);
    const aLeRole = (role: string): Prisma.UtilisateurWhereInput => ({
      roles: { some: { role: { nomRole: role } } },
    });
    const conditions: Prisma.UtilisateurWhereInput[] = [aLeRole('SCOLARITE'), aLeRole('DGA_ETUDES')];
    if (departementId) {
      conditions.push(
        { ...aLeRole('CHEF_DEPARTEMENT'), personnel: { actif: true, departementDirige: { id: departementId } } },
        { ...aLeRole('SECRETAIRE_DEPARTEMENT'), personnel: { actif: true, departementId } },
      );
    }

    const comptes = await client.utilisateur.findMany({
      where: { estActif: true, OR: conditions },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: DESTINATAIRES_MAX,
    });
    return comptes.map((compte) => compte.id);
  }

  /**
   * Filtre des lots sur lesquels l'appelant peut décider maintenant (route
   * `GET /lots-notes/a-decider`), ou `null` s'il ne peut décider sur aucun.
   * Union, pour chaque étape et chaque rôle habilité de l'appelant, des lots
   * à cette étape couverts par ce rôle.
   */
  async filtreADecider(user: Appelant): Promise<Prisma.LotNotesWhereInput | null> {
    const pasSesPropresCours: Prisma.CoursClasseWhereInput = {
      NOT: { cours: { enseignant: { personnel: { userId: user.id } } } },
    };
    const couverturesParRole = new Map<string, Prisma.CoursClasseWhereInput | null>();
    const branches: Prisma.LotNotesWhereInput[] = [];

    for (const etape of ETAPES_DECISIONNELLES) {
      for (const role of this.rolesEtape(etape).filter((r) => user.roles.includes(r))) {
        if (!couverturesParRole.has(role)) {
          couverturesParRole.set(role, await this.couverture(user, role));
        }
        const couverture = couverturesParRole.get(role);
        if (!couverture) continue;

        const coursClasse =
          estEtapeDuTitulaire(etape)
            ? couverture
            : { AND: [couverture, pasSesPropresCours] };
        branches.push({ etapeCourante: etape, coursClasse });
      }
    }

    return branches.length > 0 ? { OR: branches } : null;
  }

  /**
   * Filtre des lots couverts par les rôles de l'appelant habilités à `etape`,
   * QUELLE QUE SOIT l'étape courante du lot, ou `null` s'il n'en couvre aucun.
   * Sert aux réclamations (N-05), instruites par la section sur des lots déjà
   * publiés. Mêmes règles que `habilitation` : après la saisie, les lots des
   * propres cours de l'appelant sont exclus (séparation des rôles).
   */
  async filtreCouvertureEtape(
    user: Appelant,
    etape: EtapeDecisionnelle,
  ): Promise<Prisma.LotNotesWhereInput | null> {
    const couvertures: Prisma.CoursClasseWhereInput[] = [];
    for (const role of this.rolesEtape(etape).filter((r) => user.roles.includes(r))) {
      const couverture = await this.couverture(user, role);
      if (couverture) couvertures.push(couverture);
    }
    if (couvertures.length === 0) return null;

    const coursClasse: Prisma.CoursClasseWhereInput = { OR: couvertures };
    if (etape === EtapeCircuitNotes.SAISIE_ENSEIGNANT) return { coursClasse };
    return {
      coursClasse: {
        AND: [coursClasse, { NOT: { cours: { enseignant: { personnel: { userId: user.id } } } } }],
      },
    };
  }

  /** Cours-classes couverts par un rôle de l'appelant ; `null` = aucun. */
  private async couverture(
    user: Appelant,
    role: string,
  ): Promise<Prisma.CoursClasseWhereInput | null> {
    if (role === 'ENSEIGNANT') {
      return { cours: { enseignant: { personnel: { userId: user.id } } } };
    }
    if (estRoleAPerimetre(role)) {
      const perimetre = await this.perimetres.pour({ id: user.id, roles: [role] }, []);
      if (!perimetre || perimetre.filiereIds.length === 0) return null;
      return { classe: { filiereId: { in: perimetre.filiereIds } } };
    }
    return {};
  }
}

/**
 * Département du lot : celui de la filière, sinon celui de sa section (même
 * règle que le périmètre B-03).
 */
export function departementDuLot(lot: LotContexte): string | null {
  const filiere = lot.coursClasse.classe.filiere;
  return filiere.departementId ?? filiere.section?.departementId ?? null;
}

/** Compte de l'enseignant titulaire du cours du lot. */
export function titulaireDuLot(lot: LotContexte): string {
  return lot.coursClasse.cours.enseignant.personnel.userId;
}
