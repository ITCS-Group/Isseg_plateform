import type { TransformFnParams } from 'class-transformer';

/**
 * Lecture d'un booléen de chaîne de requête sur la valeur brute, à utiliser
 * avec `@Transform(booleenDeRequete)` puis `@IsBoolean()` : la conversion
 * implicite du `ValidationPipe` transformerait la chaîne "false" en `true`.
 * Toute autre valeur est laissée telle quelle et refusée ensuite par
 * `@IsBoolean()`.
 */
export function booleenDeRequete({ obj, key }: TransformFnParams): unknown {
  const brut: unknown = (obj as Record<string, unknown>)[key];
  if (brut === 'true' || brut === true) return true;
  if (brut === 'false' || brut === false) return false;
  return brut;
}
