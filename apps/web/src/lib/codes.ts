/**
 * Codes stables des référentiels (types de dépense, pièces exigées, modèles
 * d'actes) : miroir de `FORME_CODE` côté API, 50 caractères y passant partout.
 */
export const CODE_MAX = 50;
export const FORME_CODE = "[A-Z][A-Z0-9_]*";

/** Code proposé d'après un libellé : « Frais de mission (étranger) » → FRAIS_DE_MISSION_ETRANGER. */
export const codeDepuisLibelle = (libelle: string) =>
  libelle
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^[^A-Z]+/, "")
    .slice(0, CODE_MAX)
    .replace(/_+$/, "");
