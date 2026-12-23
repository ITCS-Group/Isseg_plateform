import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PerimetreService, ROLES_A_PERIMETRE } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { PrismaService } from '../../database/prisma/prisma.service';
import {
  titulaireDuLot,
  type Habilitation,
  type LotContexte,
} from '../lot-notes/decideurs-circuit-notes.service';
import type { ConfigCorrectionNotes } from './correction-notes.config';

/** Jeton d'injection de la configuration des rôles de correction (N-06). */
export const CONFIG_CORRECTION_NOTES = Symbol('CONFIG_CORRECTION_NOTES');

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** Plafond de destinataires d'une notification (garde-fou, comme N-03). */
const DESTINATAIRES_MAX = 100;

/**
 * Qui peut demander et qui peut décider une correction de notes après
 * publication (N-06). Rôles en configuration (`correction-notes.config.ts`).
 *
 * Un rôle configuré couvre un lot selon la même règle que le circuit (N-03) :
 * `ENSEIGNANT` seulement pour le titulaire du cours ; un rôle à périmètre
 * (B-03) si la filière du lot est dans le périmètre que CE rôle lui donne ;
 * tout autre rôle, tous les lots. ADMIN n'a aucun passe-droit : il n'agit que
 * s'il est configuré.
 *
 * Séparation des rôles (REGLES § 2 règle 2) : ni le demandeur ni le titulaire
 * du cours ne décident une demande ; la base le garantit aussi pour le
 * demandeur (contrainte CHECK).
 */
@Injectable()
export class HabilitationsCorrectionNotesService {
  constructor(
    private readonly perimetres: PerimetreService,
    @Inject(CONFIG_CORRECTION_NOTES) private readonly config: ConfigCorrectionNotes,
  ) {}

  rolesDemande(): readonly string[] {
    return this.config.rolesDemande;
  }

  rolesDecision(): readonly string[] {
    return this.config.rolesDecision;
  }

  async habilitationDemande(user: Appelant, lot: LotContexte): Promise<Habilitation> {
    const roles = this.config.rolesDemande.filter((role) => user.roles.includes(role));
    if (roles.length === 0) {
      return {
        habilite: false,
        raison: "Aucun de vos rôles n'est habilité à demander une correction de notes.",
      };
    }
    const role = await this.premierRoleCouvrant(user, roles, lot);
    return role
      ? { habilite: true, role }
      : {
          habilite: false,
          raison: "Ce lot n'est pas dans votre périmètre : vous ne pouvez pas en demander la correction.",
        };
  }

  async habilitationDecision(user: Appelant, lot: LotContexte, demandeurId: string): Promise<Habilitation> {
    if (user.id === demandeurId) {
      return {
        habilite: false,
        raison: 'Séparation des rôles : vous ne pouvez pas décider votre propre demande.',
      };
    }
    if (titulaireDuLot(lot) === user.id) {
      return {
        habilite: false,
        raison:
          'Séparation des rôles : le titulaire du cours ne décide pas la correction de ses propres notes.',
      };
    }
    const roles = this.config.rolesDecision.filter((role) => user.roles.includes(role));
    if (roles.length === 0) {
      return {
        habilite: false,
        raison: "Aucun de vos rôles n'est habilité à décider une correction de notes.",
      };
    }
    const role = await this.premierRoleCouvrant(user, roles, lot);
    return role
      ? { habilite: true, role }
      : { habilite: false, raison: "Ce lot n'est pas dans votre périmètre de décision." };
  }

  /**
   * Comptes actifs à prévenir d'une demande à décider : détenteurs d'un rôle
   * de décision, hors demandeur et titulaire du cours. HYPOTHÈSE : un rôle de
   * décision à périmètre (s'il était configuré) serait notifié sans filtre de
   * périmètre ; la décision reste, elle, contrôlée par `habilitationDecision`.
   */
  async destinatairesDecision(
    client: PrismaService | Prisma.TransactionClient,
    lot: LotContexte,
    demandeurId: string,
  ): Promise<string[]> {
    const exclus = [demandeurId, titulaireDuLot(lot)];
    const comptes = await client.utilisateur.findMany({
      where: {
        estActif: true,
        id: { notIn: exclus },
        roles: { some: { role: { nomRole: { in: [...this.config.rolesDecision] } } } },
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: DESTINATAIRES_MAX,
    });
    return comptes.map((compte) => compte.id);
  }

  private async premierRoleCouvrant(
    user: Appelant,
    roles: string[],
    lot: LotContexte,
  ): Promise<string | null> {
    for (const role of roles) {
      if (role === 'ENSEIGNANT') {
        if (titulaireDuLot(lot) === user.id) return role;
      } else if ((ROLES_A_PERIMETRE as readonly string[]).includes(role)) {
        const perimetre = await this.perimetres.pour({ id: user.id, roles: [role] }, []);
        if (perimetre?.filiereIds.includes(lot.coursClasse.classe.filiere.id)) return role;
      } else {
        return role;
      }
    }
    return null;
  }
}
