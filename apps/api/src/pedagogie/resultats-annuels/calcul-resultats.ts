import { ModeArrondi, Prisma, RegleRattrapage, TraitementNoteManquante, TypeEpreuve } from '@prisma/client';

/**
 * Calcul des résultats annuels d'un étudiant (chantier N-07) : fonctions
 * pures, sans base de données, en arithmétique décimale exacte
 * (`Prisma.Decimal`, jamais de flottant avant l'arrondi final).
 *
 * Aucune règle n'est sourcée (décision D-03) : tout ce qui est réglable vient
 * de `ParametresDeCalcul`, saisis par la DGA Études. Les choix ci-dessous qui
 * ne sont pas des paramètres sont des HYPOTHÈSES DE PREMIÈRE VERSION, listées
 * dans `STATUT_MODULES.md` :
 *
 * 1. Moyenne d'un cours : pour chaque type d'épreuve (CC, TP, examen)
 *    organisé pour le cours et de poids non nul, moyenne arithmétique des
 *    notes de ce type ; puis moyenne de ces composantes pondérée par les
 *    poids du programme, renormalisés sur les types organisés.
 * 2. Une épreuve est « organisée » pour l'année si au moins un étudiant y a
 *    une note (les épreuves ne sont pas rattachées à une année).
 * 3. Le rattrapage ne concerne que les cours non validés en session normale
 *    (les dettes) et seulement si le lot de rattrapage est publié.
 * 4. L'arrondi s'applique à la moyenne finale de chaque cours, puis à la
 *    moyenne générale calculée à partir des moyennes de cours arrondies.
 * 5. Pas de compensation entre cours : un cours est validé, et ses crédits
 *    acquis, si sa moyenne atteint le seuil de validation.
 * 6. La moyenne générale et la mention n'existent que si tous les cours de
 *    l'année sont calculés (aucun cours en attente ou incomplet).
 */

type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

/** Types d'épreuve de la session normale (le rattrapage est à part). */
export const TYPES_SESSION_NORMALE = [TypeEpreuve.CC, TypeEpreuve.TP, TypeEpreuve.EXAMEN] as const;
export type TypeSessionNormale = (typeof TYPES_SESSION_NORMALE)[number];

export interface SeuilMention {
  libelle: string;
  seuil: Decimal;
}

export interface ParametresDeCalcul {
  poids: Record<TypeSessionNormale, Decimal>;
  decimalesArrondi: number;
  modeArrondi: ModeArrondi;
  seuilValidationCours: Decimal;
  regleRattrapage: RegleRattrapage;
  noteManquante: TraitementNoteManquante;
  mentions: SeuilMention[];
}

/** Données d'un cours de l'année pour un étudiant. */
export interface CoursEntree {
  coursClasseId: string;
  codeCours: string;
  titre: string;
  /** Maquette : obligatoire dès que le lot de session normale est publié. */
  coefficient: Decimal | null;
  credits: number | null;
  /** Lot de session normale publié (N-04) : sinon le cours est en attente. */
  lotNormalePublie: boolean;
  lotRattrapagePublie: boolean;
  /** Épreuves de session normale organisées pour l'année. */
  epreuvesNormales: { id: string; type: TypeSessionNormale }[];
  /** Notes de l'étudiant aux épreuves de session normale, par épreuve. */
  notesNormales: Map<string, Decimal>;
  /** Notes de l'étudiant aux épreuves de rattrapage (en général une seule). */
  notesRattrapage: Decimal[];
}

export type StatutCours = 'EN_ATTENTE' | 'INCOMPLET' | 'VALIDE' | 'NON_VALIDE';

export interface ResultatCours {
  coursClasseId: string;
  codeCours: string;
  titre: string;
  coefficient: Decimal | null;
  credits: number | null;
  statut: StatutCours;
  /** Moyenne de session normale, arrondie ; nulle si non calculable. */
  moyenneSessionNormale: Decimal | null;
  /** Note de rattrapage retenue (moyenne des notes de rattrapage), arrondie. */
  noteRattrapage: Decimal | null;
  rattrapageApplique: boolean;
  /** Moyenne finale du cours, arrondie ; nulle si en attente ou incomplet. */
  moyenne: Decimal | null;
  creditsAcquis: number;
  /** Explication d'un statut EN_ATTENTE ou INCOMPLET. */
  raison: string | null;
}

export interface ResultatAnnuelCalcule {
  cours: ResultatCours[];
  /** Tous les cours sont calculés (validés ou non). */
  complet: boolean;
  moyenneGenerale: Decimal | null;
  mention: string | null;
  creditsValides: number;
  /** Somme des crédits des cours dont la maquette est connue. */
  creditsInscrits: number;
  /** Cours calculés et non validés (matières à rattraper). */
  dettes: { coursClasseId: string; codeCours: string; titre: string }[];
}

const MODES: Record<ModeArrondi, Prisma.Decimal.Rounding> = {
  [ModeArrondi.DEMI_SUPERIEUR]: Decimal.ROUND_HALF_UP,
  [ModeArrondi.DEMI_PAIR]: Decimal.ROUND_HALF_EVEN,
  [ModeArrondi.TRONCATURE]: Decimal.ROUND_DOWN,
};

export function arrondir(valeur: Decimal, decimales: number, mode: ModeArrondi): Decimal {
  return valeur.toDecimalPlaces(decimales, MODES[mode]);
}

function moyenne(valeurs: Decimal[]): Decimal {
  return valeurs.reduce((somme, v) => somme.plus(v), new Decimal(0)).dividedBy(valeurs.length);
}

type Composantes =
  { calculable: true; valeurs: Map<TypeSessionNormale, Decimal> } | { calculable: false; raison: string };

/**
 * Moyenne par type d'épreuve pondéré et organisé (hypothèses 1 et 2), hors
 * `typesExclus`. Une liste vide de composantes reste « calculable » : c'est à
 * l'appelant de décider si elle suffit.
 */
function composantesNormales(
  cours: CoursEntree,
  p: ParametresDeCalcul,
  typesExclus: readonly TypeSessionNormale[] = [],
): Composantes {
  const valeurs = new Map<TypeSessionNormale, Decimal>();
  for (const type of TYPES_SESSION_NORMALE) {
    if (typesExclus.includes(type) || p.poids[type].isZero()) continue;
    const epreuves = cours.epreuvesNormales.filter((e) => e.type === type);
    if (epreuves.length === 0) continue;
    const notes: Decimal[] = [];
    for (const epreuve of epreuves) {
      const note = cours.notesNormales.get(epreuve.id);
      if (note !== undefined) notes.push(note);
      else if (p.noteManquante === TraitementNoteManquante.NOTE_ZERO) notes.push(new Decimal(0));
      else return { calculable: false, raison: `Note manquante à une épreuve ${type}.` };
    }
    valeurs.set(type, moyenne(notes));
  }
  return { calculable: true, valeurs };
}

/** Moyenne pondérée des composantes, poids renormalisés, arrondie. */
function ponderer(valeurs: Map<TypeSessionNormale, Decimal>, p: ParametresDeCalcul): Decimal {
  let somme = new Decimal(0);
  let poids = new Decimal(0);
  for (const [type, valeur] of valeurs) {
    somme = somme.plus(valeur.times(p.poids[type]));
    poids = poids.plus(p.poids[type]);
  }
  return arrondir(somme.dividedBy(poids), p.decimalesArrondi, p.modeArrondi);
}

const AUCUNE_EPREUVE = 'Aucune épreuve de poids non nul organisée pour ce cours.';

export function calculerCours(cours: CoursEntree, p: ParametresDeCalcul): ResultatCours {
  const base = {
    coursClasseId: cours.coursClasseId,
    codeCours: cours.codeCours,
    titre: cours.titre,
    coefficient: cours.coefficient,
    credits: cours.credits,
    moyenneSessionNormale: null,
    noteRattrapage: null,
    rattrapageApplique: false,
    moyenne: null,
    creditsAcquis: 0,
  };
  if (!cours.lotNormalePublie) {
    return { ...base, statut: 'EN_ATTENTE', raison: 'Notes de session normale non publiées.' };
  }

  const composantes = composantesNormales(cours, p);
  let raison: string | null = null;
  let moyenneNormale: Decimal | null = null;
  if (!composantes.calculable) raison = composantes.raison;
  else if (composantes.valeurs.size === 0) raison = AUCUNE_EPREUVE;
  else moyenneNormale = ponderer(composantes.valeurs, p);

  const rattrapage =
    cours.lotRattrapagePublie && cours.notesRattrapage.length > 0
      ? arrondir(moyenne(cours.notesRattrapage), p.decimalesArrondi, p.modeArrondi)
      : null;

  const valide = (m: Decimal) => m.greaterThanOrEqualTo(p.seuilValidationCours);
  const fin = (m: Decimal, rattrapageApplique: boolean): ResultatCours => ({
    ...base,
    moyenneSessionNormale: moyenneNormale,
    noteRattrapage: rattrapage,
    rattrapageApplique,
    moyenne: m,
    statut: valide(m) ? 'VALIDE' : 'NON_VALIDE',
    creditsAcquis: valide(m) ? (cours.credits ?? 0) : 0,
    raison: null,
  });

  // Validé en session normale : le rattrapage ne s'applique pas (hypothèse 3).
  if (moyenneNormale && valide(moyenneNormale)) return fin(moyenneNormale, false);

  if (rattrapage) {
    const finale = moyenneApresRattrapage(cours, p, moyenneNormale, rattrapage);
    if (finale) return fin(finale, true);
  }
  if (moyenneNormale) return fin(moyenneNormale, false);
  return { ...base, noteRattrapage: rattrapage, statut: 'INCOMPLET', raison };
}

/**
 * Moyenne d'une dette après rattrapage, selon la règle du programme. Nulle si
 * la règle ne permet pas de conclure (remplacement de l'examen alors qu'une
 * autre composante manque).
 */
function moyenneApresRattrapage(
  cours: CoursEntree,
  p: ParametresDeCalcul,
  moyenneNormale: Decimal | null,
  rattrapage: Decimal,
): Decimal | null {
  switch (p.regleRattrapage) {
    case RegleRattrapage.REMPLACE_MOYENNE_COURS:
      return rattrapage;
    case RegleRattrapage.MEILLEURE_MOYENNE:
      return moyenneNormale ? Decimal.max(moyenneNormale, rattrapage) : rattrapage;
    case RegleRattrapage.REMPLACE_EXAMEN: {
      // Examen non pondéré ou non organisé : la note remplace la moyenne.
      const examenPondere =
        !p.poids.EXAMEN.isZero() && cours.epreuvesNormales.some((e) => e.type === TypeEpreuve.EXAMEN);
      if (!examenPondere) return rattrapage;
      const autres = composantesNormales(cours, p, [TypeEpreuve.EXAMEN]);
      if (!autres.calculable) return null;
      autres.valeurs.set(TypeEpreuve.EXAMEN, rattrapage);
      return ponderer(autres.valeurs, p);
    }
  }
}

export function mentionPour(moyenneGenerale: Decimal, mentions: SeuilMention[]): string | null {
  const atteintes = mentions.filter((m) => moyenneGenerale.greaterThanOrEqualTo(m.seuil));
  if (atteintes.length === 0) return null;
  return atteintes.reduce((meilleure, m) => (m.seuil.greaterThan(meilleure.seuil) ? m : meilleure)).libelle;
}

export function calculerResultatAnnuel(cours: CoursEntree[], p: ParametresDeCalcul): ResultatAnnuelCalcule {
  const resultats = cours.map((c) => calculerCours(c, p));
  const calcules = resultats.filter((r) => r.statut === 'VALIDE' || r.statut === 'NON_VALIDE');
  const complet = resultats.length > 0 && calcules.length === resultats.length;

  let moyenneGenerale: Decimal | null = null;
  if (complet) {
    let somme = new Decimal(0);
    let coefficients = new Decimal(0);
    for (const r of calcules) {
      // Coefficient non nul garanti par le service pour un cours publié.
      const coefficient = r.coefficient as Decimal;
      somme = somme.plus((r.moyenne as Decimal).times(coefficient));
      coefficients = coefficients.plus(coefficient);
    }
    moyenneGenerale = arrondir(somme.dividedBy(coefficients), p.decimalesArrondi, p.modeArrondi);
  }

  return {
    cours: resultats,
    complet,
    moyenneGenerale,
    mention: moyenneGenerale ? mentionPour(moyenneGenerale, p.mentions) : null,
    creditsValides: resultats.reduce((total, r) => total + r.creditsAcquis, 0),
    creditsInscrits: resultats.reduce((total, r) => total + (r.credits ?? 0), 0),
    dettes: resultats
      .filter((r) => r.statut === 'NON_VALIDE')
      .map((r) => ({ coursClasseId: r.coursClasseId, codeCours: r.codeCours, titre: r.titre })),
  };
}
