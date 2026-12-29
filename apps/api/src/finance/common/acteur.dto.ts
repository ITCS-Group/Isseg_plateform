import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';

/** Auteur d'une action de la chaîne financière : nom et prénom seulement, sans adresse ni rôle. */
export class ActeurFinanceDto {
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export const ACTEUR_SELECT = { nom: true, prenom: true } satisfies Prisma.UtilisateurSelect;
