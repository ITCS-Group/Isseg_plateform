import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';

/**
 * Champs texte accompagnant un dépôt multipart (le contenu arrive dans le
 * champ `fichier`, traité par l'intercepteur). Aucun champ ne permet au
 * client de choisir l'emplacement ou le nom de stockage.
 *
 * `entity` et `entityId` vont ensemble : le service refuse l'un sans l'autre.
 */
export class DepotFichierDto {
  @ApiPropertyOptional({
    description: 'Type de l’objet métier rattaché (vocabulaire de AuditLog.entity)',
    example: 'DossierInscription',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z][A-Za-z]{0,63}$/, {
    message: 'entity doit être un nom d’entité (lettres uniquement, 64 caractères au plus)',
  })
  entity?: string;

  @ApiPropertyOptional({ description: 'Identifiant de l’objet métier rattaché' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, {
    message: 'entityId doit être un identifiant (lettres, chiffres, « - », « _ », 64 au plus)',
  })
  entityId?: string;
}
