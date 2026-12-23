import { Injectable, Logger } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { PrismaService } from '../../database/prisma/prisma.service';

/**
 * Rôles dont la lecture est restreinte à un périmètre académique (chantier
 * B-03). Pour chacun, la source du rattachement est unique et déjà portée par
 * le modèle, sans table de rattachement supplémentaire :
 *
 * - `CHEF_DEPARTEMENT` : le département qu'il dirige
 *   (`Departement.directeurId`, relation `DepartementDirecteur`) ;
 * - `CHEF_SECTION` : les sections actives dont il est le chef
 *   (`SectionAcademique.chefSectionId`) ;
 * - `SECRETAIRE_DEPARTEMENT` : **hypothèse de première version** — le
 *   département de rattachement de sa fiche du personnel
 *   (`Personnel.departementId`), aucun lien dédié n'existant aujourd'hui. À
 *   confirmer avec l'ISSEG (voir `STATUT_MODULES.md`).
 *
 * Dans les trois cas, la fiche du personnel du compte doit être active : une
 * fiche désactivée (départ, suspension) ne donne plus aucun périmètre.
 */
export const ROLES_A_PERIMETRE = [
  'CHEF_DEPARTEMENT',
  'CHEF_SECTION',
  'SECRETAIRE_DEPARTEMENT',
] as const;

export type RoleAPerimetre = (typeof ROLES_A_PERIMETRE)[number];

/**
 * Périmètre académique d'un utilisateur : identifiants auxquels il a accès en
 * lecture. Les listes peuvent être vides (aucun accès).
 */
export interface PerimetreAcademique {
  /** Départements accessibles en entier (et donc leur personnel). */
  departementIds: string[];
  /** Sections accessibles : celles des départements ci-dessus et celles dirigées. */
  sectionIds: string[];
  /** Filières rattachées à un département ou à une section accessibles. */
  filiereIds: string[];
}

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** Vrai si l'utilisateur détient au moins un rôle restreint à un périmètre. */
export function aUnRoleAPerimetre(roles: readonly string[]): boolean {
  return ROLES_A_PERIMETRE.some((role) => roles.includes(role));
}

function perimetreVide(): PerimetreAcademique {
  return { departementIds: [], sectionIds: [], filiereIds: [] };
}

/** Rattachements de la fiche du personnel lus pour calculer le périmètre. */
interface FichePerimetre {
  departementId: string | null;
  departementDirige: { id: string } | null;
  sectionsDirigees: Array<{ id: string }>;
}

/** Départements et sections qu'un rôle à périmètre donne à une fiche. */
function rattachementDuRole(
  role: RoleAPerimetre,
  fiche: FichePerimetre,
): { departementIds: string[]; sectionIds: string[] } {
  switch (role) {
    case 'CHEF_DEPARTEMENT':
      return {
        departementIds: fiche.departementDirige ? [fiche.departementDirige.id] : [],
        sectionIds: [],
      };
    case 'SECRETAIRE_DEPARTEMENT':
      return { departementIds: fiche.departementId ? [fiche.departementId] : [], sectionIds: [] };
    case 'CHEF_SECTION':
      return { departementIds: [], sectionIds: fiche.sectionsDirigees.map((s) => s.id) };
  }
}

/**
 * Calcul du périmètre de lecture d'un utilisateur (chantier B-03). Source
 * unique, utilisée par toutes les lectures filtrées (référentiels
 * académiques, sections, personnel, pédagogie).
 *
 * Règles :
 * - `null` signifie « tout » : l'appelant détient l'un des rôles sans
 *   restriction **de la route concernée**. Cette liste est fournie par chaque
 *   appelant, car elle dépend de la route : un rôle qui lit tout sur une route
 *   ne doit pas ouvrir une autre route à laquelle il accède par un second rôle
 *   (par exemple SCOLARITE cumulé avec ENSEIGNANT sur les notes) ;
 * - sinon, union des périmètres de chacun des rôles de `ROLES_A_PERIMETRE`
 *   détenus ;
 * - jamais de repli sur « tout » : un rôle sans rattachement (fiche absente ou
 *   désactivée, aucun département dirigé, aucune section) ne donne rien, et
 *   c'est journalisé en avertissement. Un appelant sans aucun rôle à
 *   périmètre obtient un périmètre vide, sans avertissement (les restrictions
 *   propres à un autre rôle, comme ENSEIGNANT, restent à la charge du module).
 */
@Injectable()
export class PerimetreService {
  private readonly logger = new Logger(PerimetreService.name);

  constructor(private readonly prisma: PrismaService) {}

  async pour(
    user: Appelant,
    rolesSansRestriction: readonly string[],
  ): Promise<PerimetreAcademique | null> {
    if (user.roles.some((role) => rolesSansRestriction.includes(role))) return null;

    const rolesTenus = ROLES_A_PERIMETRE.filter((role) => user.roles.includes(role));
    if (rolesTenus.length === 0) return perimetreVide();

    const personnel = await this.prisma.personnel.findUnique({
      where: { userId: user.id },
      select: {
        actif: true,
        departementId: true,
        departementDirige: { select: { id: true } },
        sectionsDirigees: { where: { actif: true }, select: { id: true } },
      },
    });

    if (!personnel || !personnel.actif) {
      this.avertir(
        user.id,
        rolesTenus,
        personnel ? 'fiche du personnel désactivée' : 'aucune fiche du personnel',
      );
      return perimetreVide();
    }

    const departementIds = new Set<string>();
    const sectionIds = new Set<string>();

    for (const role of rolesTenus) {
      const rattachement = rattachementDuRole(role, personnel);
      if (rattachement.departementIds.length === 0 && rattachement.sectionIds.length === 0) {
        this.avertir(user.id, [role], 'aucun rattachement');
      }
      for (const id of rattachement.departementIds) departementIds.add(id);
      for (const id of rattachement.sectionIds) sectionIds.add(id);
    }

    if (departementIds.size === 0 && sectionIds.size === 0) return perimetreVide();

    if (departementIds.size > 0) {
      // Toutes les sections d'un département accessible, actives ou non :
      // l'historique d'une section fermée reste consultable par son département.
      const sections = await this.prisma.sectionAcademique.findMany({
        where: { departementId: { in: [...departementIds] } },
        select: { id: true },
      });
      for (const section of sections) sectionIds.add(section.id);
    }

    const filieres = await this.prisma.filiere.findMany({
      where: {
        OR: [
          { departementId: { in: [...departementIds] } },
          { sectionId: { in: [...sectionIds] } },
        ],
      },
      select: { id: true },
    });

    return {
      departementIds: [...departementIds],
      sectionIds: [...sectionIds],
      filiereIds: filieres.map((filiere) => filiere.id),
    };
  }

  private avertir(utilisateurId: string, roles: readonly string[], motif: string): void {
    // Identifiant du compte seulement : aucune donnée nominative dans les journaux.
    this.logger.warn(
      `Périmètre vide pour le compte ${utilisateurId} (rôle(s) ${roles.join(', ')}) : ${motif}. ` +
        'Aucun accès accordé ; rattacher le compte à un département ou une section.',
    );
  }
}
