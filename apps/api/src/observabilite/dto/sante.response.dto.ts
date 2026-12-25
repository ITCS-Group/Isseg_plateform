import { ApiProperty } from '@nestjs/swagger';

/**
 * - `lent` : ne répond pas dans le délai, sans erreur ;
 * - `inactif` : non utilisé par la configuration de l'API ;
 * - `inconnu` : impossible à vérifier.
 */
export const ETATS_COMPOSANT = ['ok', 'lent', 'indisponible', 'inactif', 'inconnu'] as const;
export type EtatComposant = (typeof ETATS_COMPOSANT)[number];

export const STATUTS_SANTE = ['ok', 'degrade', 'indisponible'] as const;

export class ComposantsSanteDto {
  @ApiProperty({ enum: ETATS_COMPOSANT })
  postgresql!: EtatComposant;

  @ApiProperty({ enum: ETATS_COMPOSANT })
  redis!: EtatComposant;

  @ApiProperty({ enum: ETATS_COMPOSANT, description: 'Au moins un consommateur connecté aux files' })
  worker!: EtatComposant;
}

export class SanteResponseDto {
  @ApiProperty({ enum: STATUTS_SANTE })
  statut!: (typeof STATUTS_SANTE)[number];

  @ApiProperty({ type: ComposantsSanteDto })
  composants!: ComposantsSanteDto;
}

export class VieResponseDto {
  @ApiProperty({ example: 'ok' })
  statut!: string;
}
