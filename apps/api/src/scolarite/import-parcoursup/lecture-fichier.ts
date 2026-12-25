import {
  BadRequestException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  CHAMPS_IMPORT,
  CHAMPS_OBLIGATOIRES,
  type ChampImport,
  type ConfigImportParcoursup,
  normaliserTexte,
} from './import-parcoursup.config';

/** Valeurs d'une ligne telles que lues (espaces de bord retirés), vide → null. */
export type ValeursLigne = Record<ChampImport, string | null>;

export interface LigneFichier {
  /** Numéro dans le fichier : l'en-tête est la première ligne. */
  numero: number;
  valeurs: ValeursLigne;
  /** Plus de valeurs que d'en-têtes : les colonnes sont sans doute décalées. */
  decalee: boolean;
}

export interface FichierLu {
  colonnesReconnues: Partial<Record<ChampImport, string>>;
  colonnesIgnorees: string[];
  lignes: LigneFichier[];
}

interface Enregistrement {
  numero: number;
  cellules: string[];
}

const SEPARATEURS = [';', ',', '\t'] as const;

const LIBELLES: Record<ChampImport, string> = {
  ine: 'INE',
  nom: 'nom',
  prenom: 'prénom',
  email: 'e-mail',
  dateNaissance: 'date de naissance',
  telephone: 'téléphone',
  classe: 'classe',
};

/**
 * Texte du fichier. UTF-8, UTF-16 (« Texte Unicode » d'Excel) ou, à défaut,
 * Windows-1252 (« CSV » d'Excel en français). Un classeur Excel est refusé :
 * le lire demanderait une dépendance que rien ne justifie tant que le format
 * de l'export n'est pas connu.
 */
export function decoderFichier(contenu: Buffer): string {
  if (contenu.length === 0) throw new BadRequestException('Fichier vide');
  const estZip = contenu[0] === 0x50 && contenu[1] === 0x4b;
  const estOle = contenu[0] === 0xd0 && contenu[1] === 0xcf;
  if (estZip || estOle) {
    throw new UnsupportedMediaTypeException(
      'Classeur Excel non pris en charge : l’enregistrer au format CSV puis le déposer à nouveau',
    );
  }

  let texte: string;
  if (contenu[0] === 0xff && contenu[1] === 0xfe) {
    texte = new TextDecoder('utf-16le').decode(contenu);
  } else {
    try {
      texte = new TextDecoder('utf-8', { fatal: true }).decode(contenu);
    } catch {
      texte = new TextDecoder('windows-1252').decode(contenu);
    }
  }
  if (texte.includes('\0')) {
    throw new UnsupportedMediaTypeException('Le fichier n’est pas un fichier CSV');
  }
  return texte;
}

/** Séparateur le plus fréquent de la ligne d'en-tête, hors guillemets. */
function detecterSeparateur(texte: string): string {
  const comptes = new Map<string, number>(SEPARATEURS.map((s) => [s, 0]));
  let entreGuillemets = false;
  for (const c of texte) {
    if (c === '"') entreGuillemets = !entreGuillemets;
    else if (!entreGuillemets && (c === '\n' || c === '\r')) break;
    else if (!entreGuillemets && comptes.has(c)) comptes.set(c, comptes.get(c)! + 1);
  }
  return [...comptes].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/**
 * Découpe un CSV (RFC 4180) : guillemets doublés, séparateurs et retours à la
 * ligne entre guillemets. Les lignes entièrement vides sont ignorées mais
 * comptées, pour que `numero` corresponde à ce que montre un tableur.
 */
function decouperCsv(texte: string, separateur: string, numeroInitial: number): Enregistrement[] {
  const enregistrements: Enregistrement[] = [];
  let cellules: string[] = [];
  let cellule = '';
  let entreGuillemets = false;
  let ligne = numeroInitial;
  let debut = numeroInitial;

  const finir = () => {
    cellules.push(cellule);
    if (cellules.some((c) => c.trim() !== '')) enregistrements.push({ numero: debut, cellules });
    cellules = [];
    cellule = '';
  };

  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (entreGuillemets) {
      if (c === '"' && texte[i + 1] === '"') {
        cellule += '"';
        i++;
      } else if (c === '"') {
        entreGuillemets = false;
      } else {
        if (c === '\n') ligne++;
        cellule += c;
      }
    } else if (c === '"' && cellule.trim() === '') {
      entreGuillemets = true;
      cellule = '';
    } else if (c === separateur) {
      cellules.push(cellule);
      cellule = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i++;
      finir();
      ligne++;
      debut = ligne;
    } else {
      cellule += c;
    }
  }
  if (entreGuillemets) {
    throw new UnprocessableEntityException(
      `Fichier illisible : guillemet non refermé dans l’enregistrement de la ligne ${debut}`,
    );
  }
  finir();
  return enregistrements;
}

/** Associe chaque donnée à sa colonne ; 422 si une colonne manque ou est double. */
function reconnaitreColonnes(
  entetes: string[],
  colonnes: ConfigImportParcoursup['colonnes'],
): { indices: Partial<Record<ChampImport, number>>; ignorees: string[] } {
  const champParEntete = new Map<string, ChampImport>();
  for (const champ of CHAMPS_IMPORT) {
    for (const entete of colonnes[champ]) champParEntete.set(normaliserTexte(entete), champ);
  }

  const indices: Partial<Record<ChampImport, number>> = {};
  const ignorees: string[] = [];
  entetes.forEach((entete, indice) => {
    const champ = champParEntete.get(normaliserTexte(entete));
    if (champ === undefined) {
      if (entete !== '') ignorees.push(entete.slice(0, 100));
      return;
    }
    if (indices[champ] !== undefined) {
      throw new UnprocessableEntityException(
        `Deux colonnes du fichier correspondent à la donnée « ${LIBELLES[champ]} » : n’en garder qu’une`,
      );
    }
    indices[champ] = indice;
  });

  const manquantes = CHAMPS_OBLIGATOIRES.filter((champ) => indices[champ] === undefined);
  if (manquantes.length > 0) {
    const attendu = manquantes.map((c) => `${LIBELLES[c]} (en-tête : ${colonnes[c].join(' ou ')})`);
    throw new UnprocessableEntityException(`Colonnes absentes du fichier : ${attendu.join(' ; ')}`);
  }
  return { indices, ignorees };
}

export function lireFichier(
  contenu: Buffer,
  config: Pick<ConfigImportParcoursup, 'colonnes' | 'lignesMax'>,
): FichierLu {
  let texte = decoderFichier(contenu);
  let premiere = 1;
  // Première ligne « sep=; » qu'Excel accepte pour imposer le séparateur.
  const directive = /^sep=(.)\r?\n/i.exec(texte);
  if (directive) {
    texte = texte.slice(directive[0].length);
    premiere = 2;
  }

  const separateur = directive ? directive[1] : detecterSeparateur(texte);
  const [entete, ...donnees] = decouperCsv(texte, separateur, premiere);
  if (!entete) throw new BadRequestException('Fichier vide');

  const entetes = entete.cellules.map((c) => c.trim());
  const { indices, ignorees } = reconnaitreColonnes(entetes, config.colonnes);
  if (donnees.length === 0) {
    throw new UnprocessableEntityException('Le fichier ne contient aucune ligne sous l’en-tête');
  }
  if (donnees.length > config.lignesMax) {
    throw new UnprocessableEntityException(
      `Le fichier contient ${donnees.length} lignes, ${config.lignesMax} au plus : le découper`,
    );
  }

  return {
    colonnesReconnues: Object.fromEntries(
      Object.entries(indices).map(([champ, indice]) => [champ, entetes[indice].slice(0, 100)]),
    ),
    colonnesIgnorees: ignorees,
    lignes: donnees.map(({ numero, cellules }) => ({
      numero,
      decalee: cellules.slice(entetes.length).some((c) => c.trim() !== ''),
      valeurs: Object.fromEntries(
        CHAMPS_IMPORT.map((champ) => {
          const indice = indices[champ];
          return [champ, (indice === undefined ? '' : (cellules[indice] ?? '')).trim() || null];
        }),
      ) as ValeursLigne,
    })),
  };
}
