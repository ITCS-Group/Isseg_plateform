import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { PerimetreService, ROLES_A_PERIMETRE } from '../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CONFIG_EMPLOI_DU_TEMPS, type ConfigEmploiDuTemps } from './emploi-du-temps.config';

export type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

const aPerimetre = (role: string): boolean => (ROLES_A_PERIMETRE as readonly string[]).includes(role);

/** Qui saisit et qui lit les emplois du temps (rôles configurables, périmètres B-03). */
@Injectable()
export class HabilitationsEmploiDuTempsService {
  constructor(
    private readonly perimetre: PerimetreService,
    @Inject(CONFIG_EMPLOI_DU_TEMPS) private readonly config: ConfigEmploiDuTemps,
  ) {}

  rolesSaisie(): readonly string[] {
    return this.config.rolesSaisie;
  }

  /** Les dates des semestres valent pour tous : jamais un rôle à périmètre. */
  rolesSemestres(): readonly string[] {
    return this.config.rolesSaisie.filter((role) => !aPerimetre(role));
  }

  rolesLecture(): readonly string[] {
    return [...new Set([...this.config.rolesSaisie, ...this.config.rolesLecture, ...ROLES_A_PERIMETRE])];
  }

  filieresEnLecture(user: Appelant): Promise<string[] | null> {
    return this.filieres(user, this.rolesLecture());
  }

  async exigerSaisie(user: Appelant, filiereId: string): Promise<void> {
    const filieres = await this.filieres(user, this.config.rolesSaisie);
    if (filieres !== null && !filieres.includes(filiereId)) {
      throw new ForbiddenException("Cette classe n'est pas dans votre périmètre.");
    }
  }

  /** Filières ouvertes au compte au titre de `roles` ; `null` pour toutes. */
  private async filieres(user: Appelant, roles: readonly string[]): Promise<string[] | null> {
    const tenus = user.roles.filter((role) => roles.includes(role));
    if (tenus.length === 0) return [];
    const perimetre = await this.perimetre.pour(
      { id: user.id, roles: tenus },
      roles.filter((role) => !aPerimetre(role)),
    );
    return perimetre && perimetre.filiereIds;
  }
}
