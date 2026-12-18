import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

/**
 * Convertit un paramètre de query string en booléen de façon stricte.
 *
 * - `'true'` / `true`   → `true`
 * - `'false'` / `false` → `false`
 * - toute autre valeur est laissée telle quelle, pour que `@IsBoolean()` la
 *   rejette (→ 400) au lieu de la convertir silencieusement.
 *
 * On lit volontairement la valeur brute dans `obj[key]` et non `value` : avec
 * `enableImplicitConversion: true` (ValidationPipe global, `main.ts`),
 * class-transformer applique d'abord la conversion implicite
 * `Boolean('false') === true` avant d'appeler `@Transform`, ce qui
 * réintroduirait le bug.
 */
function toBooleanStrict({ obj, key }: TransformFnParams): unknown {
  const brut = (obj as Record<string, unknown>)[key];
  if (brut === true || brut === 'true') return true;
  if (brut === false || brut === 'false') return false;
  return brut;
}

export class QueryUserDto extends PaginationDto {
  @ApiPropertyOptional({ example: 'diallo', description: 'Recherche partielle sur le nom ou prénom' })
  @IsOptional()
  @IsString()
  nom?: string;

  @ApiPropertyOptional({ example: 'a.diallo@isseg.edu', description: 'Recherche partielle sur l\'email' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: true, description: 'Filtrer par statut actif/inactif' })
  @IsOptional()
  @Transform(toBooleanStrict)
  @IsBoolean()
  estActif?: boolean;

  @ApiPropertyOptional({ description: 'Filtrer par UUID de rôle' })
  @IsOptional()
  @IsUUID('4')
  roleId?: string;
}
