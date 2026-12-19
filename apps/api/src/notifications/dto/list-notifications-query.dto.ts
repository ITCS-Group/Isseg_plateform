import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

/**
 * Convertit un paramètre de query string en booléen de façon stricte.
 *
 * - `'true'` / `true`   → `true`
 * - `'false'` / `false` → `false`
 * - toute autre valeur est laissée telle quelle, pour que `@IsBoolean()` la
 *   rejette (400) au lieu de la convertir silencieusement.
 *
 * On lit la valeur brute dans `obj[key]` et non `value` : avec
 * `enableImplicitConversion: true` (ValidationPipe global, `main.ts`),
 * class-transformer applique d'abord `Boolean('false') === true` avant
 * d'appeler `@Transform`.
 */
function toBooleanStrict({ obj, key }: TransformFnParams): unknown {
  const brut = (obj as Record<string, unknown>)[key];
  if (brut === true || brut === 'true') return true;
  if (brut === false || brut === 'false') return false;
  return brut;
}

export class ListNotificationsQueryDto extends PaginationDto {
  @ApiPropertyOptional({
    example: true,
    description: 'Si vrai, ne renvoie que les notifications non lues',
  })
  @IsOptional()
  @Transform(toBooleanStrict)
  @IsBoolean()
  nonLues?: boolean;
}
