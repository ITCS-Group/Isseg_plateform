/**
 * Reconnaissance du type réel d'un fichier par sa signature binaire (« magic
 * bytes ») et assainissement du nom déposé.
 *
 * Le type MIME envoyé par le client n'est qu'une déclaration : un exécutable
 * renommé en « .pdf » arrive avec `application/pdf`. Le dépôt n'est accepté
 * que si le contenu commence par la signature attendue pour ce type.
 */

interface SignatureType {
  typeMime: string;
  /** Extension utilisée dans la clé de stockage générée par le serveur. */
  extension: string;
  /** Octets attendus en tête de fichier. */
  octets: readonly number[];
}

/**
 * Signatures reconnues. Pour accepter un nouveau type, ajouter sa signature
 * ici puis l'inscrire dans STORAGE_TYPES_AUTORISES : un type sans signature
 * connue est refusé au démarrage, il ne pourrait pas être vérifié.
 *
 * PDF : « %PDF- » à l'octet 0. La norme tolère des octets parasites avant
 * l'en-tête, mais les numériseurs et les logiciels courants n'en produisent
 * pas : la règle stricte est retenue.
 */
const SIGNATURES: readonly SignatureType[] = [
  { typeMime: 'application/pdf', extension: 'pdf', octets: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { typeMime: 'image/jpeg', extension: 'jpg', octets: [0xff, 0xd8, 0xff] },
  {
    typeMime: 'image/png',
    extension: 'png',
    octets: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
];

/** Types MIME dont la signature binaire est connue. */
export const TYPES_RECONNUS: readonly string[] = SIGNATURES.map((s) => s.typeMime);

/** Variantes historiques ou non normalisées envoyées par certains navigateurs. */
const ALIAS_TYPES: Readonly<Record<string, string>> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png',
};

/** Met un type MIME déclaré sous forme canonique (minuscules, sans paramètre). */
export function normaliserTypeMime(typeMime: string | undefined): string {
  const base = (typeMime ?? '').split(';')[0].trim().toLowerCase();
  return ALIAS_TYPES[base] ?? base;
}

/** Type reconnu d'après les premiers octets du contenu, ou `null`. */
export function detecterType(
  contenu: Buffer,
): { typeMime: string; extension: string } | null {
  const signature = SIGNATURES.find(
    (s) =>
      contenu.length >= s.octets.length && s.octets.every((octet, i) => contenu[i] === octet),
  );
  return signature ? { typeMime: signature.typeMime, extension: signature.extension } : null;
}

/** Longueur maximale (en caractères) d'un nom de fichier conservé. */
export const NOM_FICHIER_MAX = 200;
const NOM_PAR_DEFAUT = 'fichier';

/**
 * Le décodeur multipart (busboy, via multer) lit le nom de fichier en
 * latin1 : « relevé.pdf » envoyé en UTF-8 arrive en « relevÃ©.pdf ». On
 * réinterprète le nom en UTF-8 quand c'est possible sans perte.
 */
function reparerEncodage(nom: string): string {
  // eslint-disable-next-line no-control-regex
  if (!/[\u0080-\u00ff]/.test(nom) || /[^\u0000-\u00ff]/.test(nom)) return nom;
  const utf8 = Buffer.from(nom, 'latin1').toString('utf8');
  return utf8.includes('\uFFFD') ? nom : utf8;
}

/**
 * Nom d'affichage sûr : sans chemin (« ../../x » → « x »), sans caractère de
 * contrôle ni de mise en forme invisible (dont l'inversion droite-gauche qui
 * maquille une extension), sans caractère interdit sous Windows, sans point
 * initial, longueur bornée en conservant l'extension.
 *
 * Ce nom ne sert JAMAIS à construire un chemin de stockage : la clé est
 * générée par le serveur. L'assainissement protège l'affichage et le nom
 * proposé au téléchargement.
 */
export function assainirNomFichier(brut: string | undefined): string {
  let nom = reparerEncodage(brut ?? '').normalize('NFC');

  nom = nom.split(/[/\\]/).pop() ?? '';
  // Blancs (tabulation, saut de ligne…) d'abord ramenés à une espace, puis
  // suppression des autres caractères de contrôle et interdits.
  nom = nom.replace(/\s+/g, ' ');
  nom = nom.replace(/[\p{Cc}\p{Cf}<>:"|?*]/gu, '');
  nom = nom.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');

  const caracteres = Array.from(nom);
  if (caracteres.length > NOM_FICHIER_MAX) {
    const extension = /\.[^.\s]{1,10}$/.exec(nom)?.[0] ?? '';
    const longueurRadical = NOM_FICHIER_MAX - Array.from(extension).length;
    const radical = caracteres.slice(0, longueurRadical).join('').trimEnd();
    nom = `${radical}${extension}`;
  }

  return nom === '' ? NOM_PAR_DEFAUT : nom;
}
