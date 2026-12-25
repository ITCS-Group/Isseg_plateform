import { StatutLigneParcoursup } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateEtudiantDto } from '../etudiants/dto/create-etudiant.dto';
import { normaliserTexte } from './import-parcoursup.config';
import type { LigneFichier } from './lecture-fichier';

/** Longueur gardée d'une valeur refusée (le rapport n'a pas besoin de plus). */
const VALEUR_MAX = 254;

export interface LigneAnalysee {
  numero: number;
  ine: string | null;
  nom: string | null;
  prenom: string | null;
  email: string | null;
  dateNaissance: string | null;
  telephone: string | null;
  codeClasse: string | null;
  classeId: string | null;
  statut: StatutLigneParcoursup;
  motifs: string[];
  etudiantId: string | null;
  dossierId: string | null;
}

/** Données d'une ligne valide, suffisantes pour créer l'étudiant. */
export interface IdentiteLigne {
  ine: string;
  nom: string;
  prenom: string;
  email: string;
  /** AAAA-MM-JJ */
  dateNaissance: string;
}

export interface EtudiantConnu {
  id: string;
  ine: string | null;
  nom: string;
  prenom: string;
  dateNaissance: string;
}

/** Ce que la base sait des étudiants cités par un ensemble de lignes. */
export interface ContexteRapprochement {
  parIne: Map<string, EtudiantConnu>;
  parIdentite: Map<string, EtudiantConnu>;
  /** Adresses déjà prises, en minuscules. */
  emailsPris: Set<string>;
  /** Dossier de l'année de l'import, par étudiant. */
  dossiers: Map<string, string>;
}

export type Sort = Pick<LigneAnalysee, 'statut' | 'motifs' | 'etudiantId' | 'dossierId'>;

const LIBELLES: Partial<Record<keyof CreateEtudiantDto, string>> = {
  ine: 'INE',
  nom: 'nom',
  prenom: 'prénom',
  email: 'adresse e-mail',
  dateNaissance: 'date de naissance',
  telephone: 'téléphone',
};

/** Nom, prénom et date de naissance, sans casse, accents ni ponctuation. */
export function cleIdentite(p: { nom: string; prenom: string; dateNaissance: string }): string {
  return `${normaliserTexte(p.nom)}|${normaliserTexte(p.prenom)}|${p.dateNaissance}`;
}

/**
 * Date au format AAAA-MM-JJ. Accepte aussi JJ/MM/AAAA (avec « / », « - » ou
 * « . »), usage français, et une heure nulle ajoutée par un tableur. Toute
 * autre forme est rendue telle quelle, donc refusée par la validation.
 */
export function normaliserDate(valeur: string): string {
  const date = valeur.replace(/[ T]0{1,2}:00(:00)?$/, '');
  const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(date);
  return fr ? `${fr[3]}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}` : date;
}

/** Contrôles propres à la ligne : mêmes règles que la saisie d'un étudiant. */
function controlerLigne(ligne: LigneFichier, aujourdhui: string): { erreurs: string[]; date: string | null } {
  const { ine, nom, prenom, email, telephone, dateNaissance } = ligne.valeurs;
  const date = dateNaissance === null ? null : normaliserDate(dateNaissance);
  const erreurs: string[] = [];

  if (ligne.decalee) erreurs.push('Plus de valeurs que de colonnes : ligne sans doute décalée');
  if (ine === null) erreurs.push('INE absent');
  else if (/^\d+([.,]\d+)?E\+?\d+$/i.test(ine)) {
    erreurs.push('INE altéré par un tableur (notation scientifique)');
  }

  const candidat = plainToInstance(CreateEtudiantDto, {
    nom,
    prenom,
    email,
    dateNaissance: date,
    ine: ine ?? undefined,
    telephone: telephone ?? undefined,
  });
  const valeurs: Record<string, string | null> = { ine, nom, prenom, email, telephone, dateNaissance };
  for (const { property } of validateSync(candidat)) {
    const libelle = LIBELLES[property as keyof CreateEtudiantDto] ?? property;
    erreurs.push(`${libelle} : ${valeurs[property] === null ? 'valeur absente' : 'valeur invalide'}`);
  }
  if (date !== null && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= aujourdhui) {
    erreurs.push('date de naissance : elle doit être dans le passé');
  }
  return { erreurs, date };
}

/**
 * Premier examen des lignes, sans la base : valeurs, classe, répétitions dans
 * le fichier. Les lignes recevables ressortent en `A_CREER`, en attendant le
 * rapprochement avec les étudiants connus (`determinerSort`).
 *
 * @param classes identifiant de classe par code normalisé (majuscules)
 */
export function controlerLignes(
  lignes: LigneFichier[],
  classes: ReadonlyMap<string, string>,
  classeParDefautId: string | null,
  aujourdhui: string = new Date().toISOString().slice(0, 10),
): LigneAnalysee[] {
  const analysees = lignes.map((ligne): LigneAnalysee => {
    const { valeurs } = ligne;
    const { erreurs, date } = controlerLigne(ligne, aujourdhui);
    const classeId = valeurs.classe
      ? (classes.get(valeurs.classe.toUpperCase()) ?? null)
      : classeParDefautId;
    if (classeId === null) {
      erreurs.push(
        valeurs.classe
          ? 'Code de classe inconnu de la plateforme'
          : 'Classe absente, et aucune classe par défaut choisie',
      );
    }
    const borner = (v: string | null) => v?.slice(0, VALEUR_MAX) ?? null;
    return {
      numero: ligne.numero,
      ine: borner(valeurs.ine),
      nom: borner(valeurs.nom),
      prenom: borner(valeurs.prenom),
      email: borner(valeurs.email),
      dateNaissance: borner(date),
      telephone: borner(valeurs.telephone),
      codeClasse: borner(valeurs.classe),
      classeId,
      statut: erreurs.length > 0 ? StatutLigneParcoursup.REJETEE : StatutLigneParcoursup.A_CREER,
      motifs: erreurs,
      etudiantId: null,
      dossierId: null,
    };
  });
  marquerRepetitions(analysees);
  return analysees;
}

export function estIdentifiee<T extends LigneAnalysee>(ligne: T): ligne is T & IdentiteLigne {
  return ligne.statut === StatutLigneParcoursup.A_CREER;
}

/**
 * Répétitions dans un même fichier. Une ligne strictement identique est un
 * doublon de la première ; des lignes qui se contredisent sont toutes
 * refusées : le système ne choisit pas laquelle est juste.
 */
function marquerRepetitions(lignes: LigneAnalysee[]): void {
  const contenu = (l: LigneAnalysee) =>
    JSON.stringify([l.nom, l.prenom, l.email, l.dateNaissance, l.telephone, l.classeId]);

  for (const groupe of grouper(lignes, (l) => l.ine)) {
    if (groupe.every((l) => contenu(l) === contenu(groupe[0]))) {
      for (const l of groupe.slice(1)) {
        l.statut = StatutLigneParcoursup.DOUBLON;
        l.motifs = [`Répétition de la ligne ${groupe[0].numero}`];
      }
    } else {
      refuser(groupe, 'Même INE avec des valeurs différentes');
    }
  }
  const parEmail = grouper(lignes, (l) => l.email.toLowerCase());
  const parIdentite = grouper(lignes, cleIdentite);
  for (const g of parEmail) refuser(g, 'Même adresse e-mail pour plusieurs INE');
  for (const g of parIdentite) refuser(g, 'Même identité pour plusieurs INE');
}

/** Groupes d'au moins deux lignes recevables partageant une clé. */
function grouper(
  lignes: LigneAnalysee[],
  cle: (l: LigneAnalysee & IdentiteLigne) => string,
): LigneAnalysee[][] {
  const groupes = new Map<string, LigneAnalysee[]>();
  for (const ligne of lignes) {
    if (!estIdentifiee(ligne)) continue;
    const k = cle(ligne);
    const groupe = groupes.get(k);
    if (groupe) groupe.push(ligne);
    else groupes.set(k, [ligne]);
  }
  return [...groupes.values()].filter((g) => g.length > 1);
}

function refuser(groupe: LigneAnalysee[], motif: string): void {
  const numeros = groupe.map((l) => l.numero);
  // Au-delà de quelques lignes, la liste complète n'aide plus et grossirait
  // chaque ligne du groupe.
  const liste = numeros.length > 10 ? `${numeros.slice(0, 10).join(', ')}…` : numeros.join(', ');
  for (const ligne of groupe) {
    ligne.statut = StatutLigneParcoursup.REJETEE;
    ligne.motifs = [...ligne.motifs, `${motif} (lignes ${liste})`];
  }
}

/**
 * Rapproche une ligne recevable des étudiants connus. La correspondance est
 * vérifiée, jamais déduite (REGLES § 3 règle 4) : un INE connu ne suffit pas,
 * l'identité doit être la même ; une identité connue sous un autre INE, ou
 * sans INE, est renvoyée à la Scolarité.
 */
export function determinerSort(ligne: IdentiteLigne, contexte: ContexteRapprochement): Sort {
  const refus = (motif: string): Sort => ({
    statut: StatutLigneParcoursup.REJETEE,
    motifs: [motif],
    etudiantId: null,
    dossierId: null,
  });

  const memeIne = contexte.parIne.get(ligne.ine);
  if (memeIne) {
    if (cleIdentite(memeIne) !== cleIdentite(ligne)) {
      return refus('INE déjà attribué à un étudiant dont l’identité diffère : à vérifier');
    }
    const dossierId = contexte.dossiers.get(memeIne.id);
    if (dossierId) {
      return {
        statut: StatutLigneParcoursup.DOUBLON,
        motifs: ['L’étudiant a déjà un dossier d’inscription pour cette année'],
        etudiantId: memeIne.id,
        dossierId,
      };
    }
    return {
      statut: StatutLigneParcoursup.A_RATTACHER,
      motifs: [],
      etudiantId: memeIne.id,
      dossierId: null,
    };
  }

  const homonyme = contexte.parIdentite.get(cleIdentite(ligne));
  if (homonyme) {
    return refus(
      homonyme.ine === null
        ? 'Identité déjà connue sans INE : vérifier la fiche étudiant, y saisir l’INE, puis redéposer le fichier'
        : 'Identité déjà connue sous un autre INE : à vérifier',
    );
  }
  if (contexte.emailsPris.has(ligne.email.toLowerCase())) {
    return refus('Adresse e-mail déjà utilisée par un autre compte');
  }
  return { statut: StatutLigneParcoursup.A_CREER, motifs: [], etudiantId: null, dossierId: null };
}
