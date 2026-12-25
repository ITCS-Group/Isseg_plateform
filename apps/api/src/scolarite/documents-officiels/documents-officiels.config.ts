import { TypeDocumentOfficiel } from '@prisma/client';

/**
 * Documents officiels de la Scolarité (chantier S-05).
 *
 * Sources : analyse des entretiens (§ 4.2, Groupe 4 § 2.2) — attestations de
 * niveau, d'inscription, de réinscription, d'orientation de fin de cycle et
 * de soutenance ; certificat de scolarité ; relevés en extrait ou en
 * bulletin ; « délivrance payante » ; diplômes élaborés par la Scolarité,
 * signés par le chef de département puis par le DG. CLAUDE.md : régularité
 * requise pour recevoir relevés et certificats officiels.
 *
 * Tout le reste est HYPOTHÈSE DE PREMIÈRE VERSION, surchargeable sans
 * modifier le code :
 * - `DOCUMENTS_OFFICIELS_ROLES_INSTRUCTION` : rôles qui déposent une demande
 *   pour un étudiant et l'instruisent (conformité, paiement, génération,
 *   délivrance, rejet, annulation) — défaut SCOLARITE ;
 * - `DOCUMENTS_OFFICIELS_ROLES_LECTURE` : rôles qui consultent toutes les
 *   demandes — défaut SCOLARITE ; l'étudiant consulte les siennes ;
 * - `DOCUMENTS_OFFICIELS_TYPES_PAYANTS` : types dont la délivrance exige un
 *   paiement constaté — défaut : tous (« délivrance payante ») ; `AUCUN` pour
 *   aucun. Aucun montant n'est fixé : la Scolarité constate le reçu ;
 * - `DOCUMENTS_OFFICIELS_TYPES_REGULARITE` : types dont la génération exige
 *   un étudiant régulier — défaut : certificat de scolarité et relevé ;
 *   `AUCUN` pour aucun ;
 * - `DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT` : demandes non terminées
 *   qu'un étudiant peut avoir déposées lui-même (défaut 10, de 1 à 50) ;
 * - `DIPLOME_ROLES_ELABORATION` : rôles qui élaborent, rejettent avant
 *   signature et délivrent les diplômes — défaut SCOLARITE ;
 * - `DIPLOME_ROLES_SIGNATURE_DIRECTION` : rôles de la seconde signature —
 *   défaut DIRECTEUR_GENERAL (sourcé). La première signature reste celle du
 *   chef du département de la filière (`CHEF_DEPARTEMENT`, sourcé) ;
 * - `DIPLOME_ROLES_ANNULATION` : rôles qui annulent un diplôme déjà signé par
 *   la direction, délivré ou non — défaut SCOLARITE, à confirmer (la
 *   direction, signataire, devrait-elle seule l'annuler ?) ;
 * - `DIPLOME_ROLES_LECTURE` : rôles qui consultent tous les diplômes —
 *   défaut SCOLARITE, DIRECTEUR_GENERAL ; le chef de département consulte
 *   ceux de son département, l'étudiant les siens.
 *
 * Même organisation que les autres configurations : `lireConfigDocumentsOfficiels`
 * (`config/configuration.ts`), `listerAnomaliesConfigDocumentsOfficiels`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigDocumentsOfficiels {
  rolesInstruction: string[];
  rolesLecture: string[];
  typesPayants: TypeDocumentOfficiel[];
  typesRegularite: TypeDocumentOfficiel[];
  maxEnCoursEtudiant: number;
  diplomeRolesElaboration: string[];
  diplomeRolesSignatureDirection: string[];
  diplomeRolesAnnulation: string[];
  diplomeRolesLecture: string[];
}

export const CONFIG_DOCUMENTS_OFFICIELS = Symbol('CONFIG_DOCUMENTS_OFFICIELS');

const VARIABLES = {
  rolesInstruction: 'DOCUMENTS_OFFICIELS_ROLES_INSTRUCTION',
  rolesLecture: 'DOCUMENTS_OFFICIELS_ROLES_LECTURE',
  typesPayants: 'DOCUMENTS_OFFICIELS_TYPES_PAYANTS',
  typesRegularite: 'DOCUMENTS_OFFICIELS_TYPES_REGULARITE',
  maxEnCoursEtudiant: 'DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT',
  diplomeRolesElaboration: 'DIPLOME_ROLES_ELABORATION',
  diplomeRolesSignatureDirection: 'DIPLOME_ROLES_SIGNATURE_DIRECTION',
  diplomeRolesAnnulation: 'DIPLOME_ROLES_ANNULATION',
  diplomeRolesLecture: 'DIPLOME_ROLES_LECTURE',
} as const satisfies Record<keyof ConfigDocumentsOfficiels, string>;

type ChampRoles =
  | 'rolesInstruction'
  | 'rolesLecture'
  | 'diplomeRolesElaboration'
  | 'diplomeRolesSignatureDirection'
  | 'diplomeRolesAnnulation'
  | 'diplomeRolesLecture';
type ChampTypes = 'typesPayants' | 'typesRegularite';

const TOUS_LES_TYPES = Object.freeze(Object.values(TypeDocumentOfficiel));

export const DEFAUTS_DOCUMENTS_OFFICIELS: Readonly<Record<ChampRoles, readonly string[]>> &
  Readonly<Record<ChampTypes, readonly TypeDocumentOfficiel[]>> & { maxEnCoursEtudiant: number } =
  Object.freeze({
    rolesInstruction: Object.freeze(['SCOLARITE']),
    rolesLecture: Object.freeze(['SCOLARITE']),
    typesPayants: TOUS_LES_TYPES,
    typesRegularite: Object.freeze([
      TypeDocumentOfficiel.CERTIFICAT_SCOLARITE,
      TypeDocumentOfficiel.RELEVE_EXTRAIT_ANNUEL,
    ]),
    maxEnCoursEtudiant: 10,
    diplomeRolesElaboration: Object.freeze(['SCOLARITE']),
    diplomeRolesSignatureDirection: Object.freeze(['DIRECTEUR_GENERAL']),
    diplomeRolesAnnulation: Object.freeze(['SCOLARITE']),
    diplomeRolesLecture: Object.freeze(['SCOLARITE', 'DIRECTEUR_GENERAL']),
  });

/** Valeur explicite d'une liste de types vide. */
export const AUCUN_TYPE = 'AUCUN';
export const MAX_EN_COURS_BORNES = { min: 1, max: 50 } as const;

const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return [
    ...new Set(
      valeur
        .split(',')
        .map((code) => code.trim())
        .filter(Boolean),
    ),
  ];
}

function estType(code: string): code is TypeDocumentOfficiel {
  return (TOUS_LES_TYPES as readonly string[]).includes(code);
}

/** Types lus ; `null` si la valeur est absente ou invalide. */
function types(valeur: string | null): TypeDocumentOfficiel[] | null {
  if (valeur === null) return null;
  const codes = decouper(valeur);
  if (codes.length === 1 && codes[0] === AUCUN_TYPE) return [];
  if (codes.length === 0 || !codes.every(estType)) return null;
  return codes as TypeDocumentOfficiel[];
}

function entier(valeur: string): number | null {
  return /^\d+$/.test(valeur) ? Number(valeur) : null;
}

export function lireConfigDocumentsOfficiels(env: Record<string, unknown>): ConfigDocumentsOfficiels {
  const roles = (champ: ChampRoles): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const codes = valeur !== null ? decouper(valeur) : [];
    return codes.length > 0 && codes.every((c) => FORME_CODE.test(c))
      ? codes
      : [...DEFAUTS_DOCUMENTS_OFFICIELS[champ]];
  };
  const listeTypes = (champ: ChampTypes): TypeDocumentOfficiel[] =>
    types(lire(env, VARIABLES[champ])) ?? [...DEFAUTS_DOCUMENTS_OFFICIELS[champ]];
  const max = entier(lire(env, VARIABLES.maxEnCoursEtudiant) ?? '');
  return {
    rolesInstruction: roles('rolesInstruction'),
    rolesLecture: roles('rolesLecture'),
    typesPayants: listeTypes('typesPayants'),
    typesRegularite: listeTypes('typesRegularite'),
    maxEnCoursEtudiant:
      max !== null && max >= MAX_EN_COURS_BORNES.min && max <= MAX_EN_COURS_BORNES.max
        ? max
        : DEFAUTS_DOCUMENTS_OFFICIELS.maxEnCoursEtudiant,
    diplomeRolesElaboration: roles('diplomeRolesElaboration'),
    diplomeRolesSignatureDirection: roles('diplomeRolesSignatureDirection'),
    diplomeRolesAnnulation: roles('diplomeRolesAnnulation'),
    diplomeRolesLecture: roles('diplomeRolesLecture'),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigDocumentsOfficiels(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const champ of [
    'rolesInstruction',
    'rolesLecture',
    'diplomeRolesElaboration',
    'diplomeRolesSignatureDirection',
    'diplomeRolesAnnulation',
    'diplomeRolesLecture',
  ] as const) {
    const variable = VARIABLES[champ];
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const codes = decouper(valeur);
    if (codes.length === 0) {
      anomalies.push(`${variable} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (codes.some((code) => !FORME_CODE.test(code))) {
      anomalies.push(`${variable} : code invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  for (const champ of ['typesPayants', 'typesRegularite'] as const) {
    const variable = VARIABLES[champ];
    const valeur = lire(env, variable);
    if (valeur !== null && types(valeur) === null) {
      anomalies.push(
        `${variable} : types attendus parmi ${TOUS_LES_TYPES.join(', ')}, ou ${AUCUN_TYPE} seul`,
      );
    }
  }
  const max = lire(env, VARIABLES.maxEnCoursEtudiant);
  if (max !== null) {
    const n = entier(max);
    if (n === null || n < MAX_EN_COURS_BORNES.min || n > MAX_EN_COURS_BORNES.max) {
      anomalies.push(
        `${VARIABLES.maxEnCoursEtudiant} : entier attendu entre ${MAX_EN_COURS_BORNES.min} et ${MAX_EN_COURS_BORNES.max}`,
      );
    }
  }
  return anomalies;
}
