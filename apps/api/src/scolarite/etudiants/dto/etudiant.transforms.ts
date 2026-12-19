import { Transform } from 'class-transformer';

/**
 * Longueur maximale acceptée pour un INE.
 *
 * Aucune règle sourcée ne fixe à ce jour le format de l'INE délivré par
 * Parcoursup (plateforme du ministère guinéen) : on se limite donc à une borne
 * de sécurité, sans motif imposé. À resserrer quand le format officiel sera
 * confirmé par la Scolarité.
 */
export const INE_MAX_LENGTH = 32;

/**
 * Supprime les espaces en début et fin d'une chaîne. Toute autre valeur
 * (`undefined`, `null`, nombre…) est laissée telle quelle pour que les
 * validateurs la traitent.
 *
 * Appliqué à l'INE, ce nettoyage est la seule normalisation : ni changement de
 * casse ni suppression d'espaces internes, faute de format officiel.
 */
export function TrimString(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
}
