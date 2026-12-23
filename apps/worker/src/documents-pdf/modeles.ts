/**
 * Modèles de documents (chantier B-06b).
 *
 * Un modèle est identifié par son nom ET sa version (`DEMONSTRATION_V1`) : un
 * document garde à vie le modèle avec lequel il a été demandé (voir
 * `FORME_MODELE` dans apps/api/src/documents/documents.service.ts). Une
 * nouvelle mise en page s'ajoute comme une nouvelle version, l'ancienne
 * reste dans ce registre tant qu'un document peut être (re)généré avec elle.
 *
 * Chaque modèle valide ses données (liste blanche) avant tout rendu : des
 * données non conformes sont un échec définitif, signalé à l'API.
 */

/** Données d'un document non conformes à son modèle. Ne cite aucune valeur. */
export class DonneesModeleInvalidesError extends Error {
  constructor(
    modele: string,
    public readonly problemes: string[],
  ) {
    super(`Données non conformes au modèle ${modele} : ${problemes.join(' ; ')}`);
    this.name = 'DonneesModeleInvalidesError';
  }
}

/** Surface de dessin offerte aux modèles (sous-ensemble de PDFKit). */
export type DocumentPdf = PDFKit.PDFDocument;

export interface ModeleDocument<D> {
  code: string;
  /** Intitulé imprimé en tête du document. */
  intitule: string;
  /** Mention imprimée sous l'intitulé (facultative). */
  mention?: string;
  valider(donnees: Record<string, unknown>): D;
  /** Dessine le corps du document, entre l'en-tête et le pied de page. */
  dessiner(doc: DocumentPdf, donnees: D): void;
}

function texte(
  donnees: Record<string, unknown>,
  champ: string,
  max: number,
  problemes: string[],
): string {
  const valeur = donnees[champ];
  if (typeof valeur !== 'string' || valeur.trim() === '') {
    problemes.push(`${champ} : texte non vide attendu`);
    return '';
  }
  if (valeur.length > max) problemes.push(`${champ} : ${max} caractères au plus`);
  return valeur.trim();
}

function refuserChampsInconnus(
  donnees: Record<string, unknown>,
  autorises: readonly string[],
  problemes: string[],
): void {
  const inconnus = Object.keys(donnees).filter((cle) => !autorises.includes(cle));
  if (inconnus.length > 0) problemes.push(`champs inconnus : ${inconnus.length}`);
}

// ── DEMONSTRATION_V1 ─────────────────────────────────────────────────────────

export interface DonneesDemonstration {
  titre: string;
  texte: string;
}

/**
 * Modèle générique de démonstration (`POST /documents/demonstration`) :
 * éprouve la chaîne numérotation → génération → archivage → vérification.
 * Porte la mention « sans valeur officielle ».
 */
export const MODELE_DEMONSTRATION_V1: ModeleDocument<DonneesDemonstration> = {
  code: 'DEMONSTRATION_V1',
  intitule: 'Document de démonstration',
  mention: 'Sans valeur officielle',
  valider(donnees) {
    const problemes: string[] = [];
    refuserChampsInconnus(donnees, ['titre', 'texte'], problemes);
    const resultat = {
      titre: texte(donnees, 'titre', 120, problemes),
      texte: texte(donnees, 'texte', 2000, problemes),
    };
    if (problemes.length > 0) throw new DonneesModeleInvalidesError(this.code, problemes);
    return resultat;
  },
  dessiner(doc, donnees) {
    doc.font('Helvetica-Bold').fontSize(14).text(donnees.titre, { align: 'left' });
    doc.moveDown(0.8);
    doc.font('Helvetica').fontSize(11).text(donnees.texte, { align: 'justify', lineGap: 2 });
  },
};

/** Registre des modèles connus du worker, par code versionné. */
export const MODELES: ReadonlyMap<string, ModeleDocument<unknown>> = new Map<string, ModeleDocument<unknown>>([
  [MODELE_DEMONSTRATION_V1.code, MODELE_DEMONSTRATION_V1 as ModeleDocument<unknown>],
]);

export function trouverModele(code: string): ModeleDocument<unknown> | undefined {
  return MODELES.get(code);
}
