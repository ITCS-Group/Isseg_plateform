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

// ── RELEVE_NOTES_V1 ──────────────────────────────────────────────────────────

/**
 * Données d'un relevé de notes annuel (chantier N-08). CONTRAT avec l'API :
 * `DonneesReleveNotes` dans apps/api/src/pedagogie/releves-notes/donnees-releve.ts.
 * Tout y est préparé par l'API (nombres en texte à décimales fixes, point
 * décimal ; dates AAAA-MM-JJ) : le modèle n'affiche que ce qu'il reçoit et ne
 * calcule rien.
 */
export interface CoursReleveNotes {
  code: string;
  titre: string;
  coefficient: string;
  credits: number;
  moyenne: string;
  session: 'NORMALE' | 'RATTRAPAGE';
  resultat: 'VALIDE' | 'NON_VALIDE';
  creditsAcquis: number;
}

export interface DonneesReleveNotes {
  etudiant: { nom: string; prenom: string; matricule: string; ine: string | null; dateNaissance: string };
  annee: string;
  filiere: { code: string; nom: string };
  classe: { libelle: string; niveau: string };
  cours: CoursReleveNotes[];
  moyenneGenerale: string | null;
  mention: string | null;
  creditsValides: number;
  creditsInscrits: number;
  remplace: string | null;
  empreinteResultats: string;
}

/** Plafond de cours d'un relevé (garde-fou, sans valeur réglementaire). */
const COURS_MAX = 100;
const DECIMAL = /^\d{1,4}(\.\d{1,6})?$/;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const SHA256 = /^[0-9a-f]{64}$/;

function objet(
  donnees: Record<string, unknown>,
  champ: string,
  autorises: readonly string[],
  problemes: string[],
): Record<string, unknown> {
  const valeur = donnees[champ];
  if (typeof valeur !== 'object' || valeur === null || Array.isArray(valeur)) {
    problemes.push(`${champ} : objet attendu`);
    return {};
  }
  const sous = valeur as Record<string, unknown>;
  const inconnus = Object.keys(sous).filter((cle) => !autorises.includes(cle));
  if (inconnus.length > 0) problemes.push(`${champ} : champs inconnus : ${inconnus.length}`);
  return sous;
}

function texteChemin(
  donnees: Record<string, unknown>,
  chemin: string,
  champ: string,
  max: number,
  problemes: string[],
): string {
  const locaux: string[] = [];
  const valeur = texte(donnees, champ, max, locaux);
  for (const p of locaux) problemes.push(`${chemin}${p}`);
  return valeur;
}

function texteOuNull(
  donnees: Record<string, unknown>,
  chemin: string,
  champ: string,
  max: number,
  problemes: string[],
): string | null {
  return donnees[champ] === null ? null : texteChemin(donnees, chemin, champ, max, problemes);
}

function format(
  donnees: Record<string, unknown>,
  chemin: string,
  champ: string,
  motif: RegExp,
  attendu: string,
  problemes: string[],
): string {
  const valeur = donnees[champ];
  if (typeof valeur !== 'string' || !motif.test(valeur)) {
    problemes.push(`${chemin}${champ} : ${attendu} attendu`);
    return '';
  }
  return valeur;
}

function entier(
  donnees: Record<string, unknown>,
  chemin: string,
  champ: string,
  problemes: string[],
): number {
  const valeur = donnees[champ];
  if (typeof valeur !== 'number' || !Number.isInteger(valeur) || valeur < 0 || valeur > 10_000) {
    problemes.push(`${chemin}${champ} : entier positif attendu`);
    return 0;
  }
  return valeur;
}

function parmi<T extends string>(
  donnees: Record<string, unknown>,
  chemin: string,
  champ: string,
  valeurs: readonly T[],
  problemes: string[],
): T {
  const valeur = donnees[champ];
  if (typeof valeur !== 'string' || !(valeurs as readonly string[]).includes(valeur)) {
    problemes.push(`${chemin}${champ} : valeur hors liste`);
    return valeurs[0];
  }
  return valeur as T;
}

function validerCours(valeur: unknown, index: number, problemes: string[]): CoursReleveNotes {
  const chemin = `cours[${index}].`;
  if (typeof valeur !== 'object' || valeur === null || Array.isArray(valeur)) {
    problemes.push(`${chemin.slice(0, -1)} : objet attendu`);
    return {} as CoursReleveNotes;
  }
  const c = valeur as Record<string, unknown>;
  const autorises = ['code', 'titre', 'coefficient', 'credits', 'moyenne', 'session', 'resultat', 'creditsAcquis'];
  const inconnus = Object.keys(c).filter((cle) => !autorises.includes(cle));
  if (inconnus.length > 0) problemes.push(`${chemin}champs inconnus : ${inconnus.length}`);
  return {
    code: texteChemin(c, chemin, 'code', 50, problemes),
    titre: texteChemin(c, chemin, 'titre', 300, problemes),
    coefficient: format(c, chemin, 'coefficient', DECIMAL, 'nombre décimal', problemes),
    credits: entier(c, chemin, 'credits', problemes),
    moyenne: format(c, chemin, 'moyenne', DECIMAL, 'nombre décimal', problemes),
    session: parmi(c, chemin, 'session', ['NORMALE', 'RATTRAPAGE'] as const, problemes),
    resultat: parmi(c, chemin, 'resultat', ['VALIDE', 'NON_VALIDE'] as const, problemes),
    creditsAcquis: entier(c, chemin, 'creditsAcquis', problemes),
  };
}

/** Nombre préparé par l'API (point décimal), affiché à la française. */
export function virgule(nombre: string): string {
  return nombre.replace('.', ',');
}

/** AAAA-MM-JJ → jj/mm/aaaa, sans passer par `Date` (aucun décalage horaire). */
function dateFr(iso: string): string {
  const [aaaa, mm, jj] = iso.split('-');
  return `${jj}/${mm}/${aaaa}`;
}

const LARGEUR_CORPS = 483;
/** Colonnes du tableau des cours : intitulé, largeur, alignement. */
const COLONNES: ReadonlyArray<{ titre: string; largeur: number; align: 'left' | 'right' | 'center' }> = [
  { titre: 'Code', largeur: 55, align: 'left' },
  { titre: 'Intitulé du cours', largeur: 150, align: 'left' },
  { titre: 'Coef.', largeur: 38, align: 'right' },
  { titre: 'Crédits', largeur: 42, align: 'right' },
  { titre: 'Moyenne', largeur: 48, align: 'right' },
  { titre: 'Session', largeur: 62, align: 'center' },
  { titre: 'Résultat', largeur: 50, align: 'center' },
  { titre: 'Acquis', largeur: 38, align: 'right' },
];
const PADDING = 3;

function cellulesCours(c: CoursReleveNotes): string[] {
  return [
    c.code,
    c.titre,
    virgule(c.coefficient),
    String(c.credits),
    virgule(c.moyenne),
    c.session === 'RATTRAPAGE' ? 'Rattrapage' : 'Normale',
    c.resultat === 'VALIDE' ? 'Validé' : 'Non validé',
    String(c.creditsAcquis),
  ];
}

function dessinerLigne(doc: DocumentPdf, cellules: string[], x0: number, entete: boolean): void {
  doc.font(entete ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
  const hauteur =
    Math.max(
      ...cellules.map((texteCellule, i) =>
        doc.heightOfString(texteCellule, { width: COLONNES[i].largeur - 2 * PADDING }),
      ),
    ) +
    2 * PADDING;
  // Saut de page avant une ligne qui ne tiendrait pas ; l'en-tête du
  // tableau est répété sur la nouvelle page.
  if (!entete && doc.y + hauteur > doc.page.height - doc.page.margins.bottom) {
    doc.addPage();
    dessinerLigne(doc, COLONNES.map((c) => c.titre), x0, true);
    doc.font('Helvetica').fontSize(8.5);
  }
  const y = doc.y;
  if (entete) doc.rect(x0, y, LARGEUR_CORPS, hauteur).fillColor('#E8EDF5').fill();
  doc.fillColor('#000000');
  let x = x0;
  cellules.forEach((texteCellule, i) => {
    doc.text(texteCellule, x + PADDING, y + PADDING, {
      width: COLONNES[i].largeur - 2 * PADDING,
      align: COLONNES[i].align,
    });
    x += COLONNES[i].largeur;
  });
  doc
    .moveTo(x0, y + hauteur)
    .lineTo(x0 + LARGEUR_CORPS, y + hauteur)
    .lineWidth(0.5)
    .strokeColor('#5F5E5A')
    .stroke();
  doc.x = x0;
  doc.y = y + hauteur;
}

function dessinerChamp(doc: DocumentPdf, libelle: string, valeur: string, x0: number): void {
  doc.font('Helvetica-Bold').fontSize(10).text(`${libelle} : `, x0, doc.y, { continued: true });
  doc.font('Helvetica').text(valeur);
}

/**
 * Relevé de notes annuel d'un étudiant (N-08). Mise en page provisoire, à
 * remplacer par le modèle officiel de l'ISSEG (REGLES § 7) : aucune
 * signature, aucun cachet ; l'authenticité repose sur le QR code de
 * vérification du pied de page.
 */
export const MODELE_RELEVE_NOTES_V1: ModeleDocument<DonneesReleveNotes> = {
  code: 'RELEVE_NOTES_V1',
  intitule: 'Relevé de notes',
  valider(donnees) {
    const problemes: string[] = [];
    refuserChampsInconnus(
      donnees,
      [
        'etudiant',
        'annee',
        'filiere',
        'classe',
        'cours',
        'moyenneGenerale',
        'mention',
        'creditsValides',
        'creditsInscrits',
        'remplace',
        'empreinteResultats',
      ],
      problemes,
    );
    const etudiant = objet(donnees, 'etudiant', ['nom', 'prenom', 'matricule', 'ine', 'dateNaissance'], problemes);
    const filiere = objet(donnees, 'filiere', ['code', 'nom'], problemes);
    const classe = objet(donnees, 'classe', ['libelle', 'niveau'], problemes);

    const cours: CoursReleveNotes[] = [];
    if (!Array.isArray(donnees.cours) || donnees.cours.length === 0 || donnees.cours.length > COURS_MAX) {
      problemes.push(`cours : liste de 1 à ${COURS_MAX} cours attendue`);
    } else {
      donnees.cours.forEach((c, i) => cours.push(validerCours(c, i, problemes)));
    }

    const resultat: DonneesReleveNotes = {
      etudiant: {
        nom: texteChemin(etudiant, 'etudiant.', 'nom', 200, problemes),
        prenom: texteChemin(etudiant, 'etudiant.', 'prenom', 200, problemes),
        matricule: texteChemin(etudiant, 'etudiant.', 'matricule', 50, problemes),
        ine: texteOuNull(etudiant, 'etudiant.', 'ine', 50, problemes),
        dateNaissance: format(etudiant, 'etudiant.', 'dateNaissance', DATE_ISO, 'date AAAA-MM-JJ', problemes),
      },
      annee: texte(donnees, 'annee', 50, problemes),
      filiere: {
        code: texteChemin(filiere, 'filiere.', 'code', 50, problemes),
        nom: texteChemin(filiere, 'filiere.', 'nom', 200, problemes),
      },
      classe: {
        libelle: texteChemin(classe, 'classe.', 'libelle', 200, problemes),
        niveau: texteChemin(classe, 'classe.', 'niveau', 50, problemes),
      },
      cours,
      moyenneGenerale:
        donnees.moyenneGenerale === null
          ? null
          : format(donnees, '', 'moyenneGenerale', DECIMAL, 'nombre décimal', problemes),
      mention: texteOuNull(donnees, '', 'mention', 100, problemes),
      creditsValides: entier(donnees, '', 'creditsValides', problemes),
      creditsInscrits: entier(donnees, '', 'creditsInscrits', problemes),
      remplace: texteOuNull(donnees, '', 'remplace', 50, problemes),
      empreinteResultats: format(donnees, '', 'empreinteResultats', SHA256, 'empreinte SHA-256', problemes),
    };
    if (problemes.length > 0) throw new DonneesModeleInvalidesError(this.code, problemes);
    return resultat;
  },
  dessiner(doc, d) {
    const x0 = doc.page.margins.left;

    if (d.remplace) {
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#BA7517')
        .text(`Ce relevé annule et remplace le relevé n° ${d.remplace}.`, x0, doc.y, {
          width: LARGEUR_CORPS,
          align: 'center',
        });
      doc.fillColor('#000000').moveDown(0.8);
    }

    dessinerChamp(doc, 'Nom', d.etudiant.nom, x0);
    dessinerChamp(doc, 'Prénom(s)', d.etudiant.prenom, x0);
    dessinerChamp(doc, 'Date de naissance', dateFr(d.etudiant.dateNaissance), x0);
    dessinerChamp(doc, 'Matricule', d.etudiant.matricule, x0);
    if (d.etudiant.ine) dessinerChamp(doc, 'INE', d.etudiant.ine, x0);
    doc.moveDown(0.5);
    dessinerChamp(doc, 'Année universitaire', d.annee, x0);
    dessinerChamp(doc, 'Filière', `${d.filiere.nom} (${d.filiere.code})`, x0);
    dessinerChamp(doc, 'Classe', `${d.classe.libelle}, niveau ${d.classe.niveau}`, x0);
    doc.moveDown(1);

    dessinerLigne(doc, COLONNES.map((c) => c.titre), x0, true);
    for (const c of d.cours) dessinerLigne(doc, cellulesCours(c), x0, false);
    doc.moveDown(1);

    // Le bilan reste groupé : nouvelle page s'il ne tient pas.
    if (doc.y + 60 > doc.page.height - doc.page.margins.bottom) doc.addPage();
    dessinerChamp(doc, 'Moyenne générale', d.moyenneGenerale === null ? '—' : virgule(d.moyenneGenerale), x0);
    dessinerChamp(doc, 'Mention', d.mention ?? '—', x0);
    dessinerChamp(doc, 'Crédits validés', `${d.creditsValides} sur ${d.creditsInscrits}`, x0);
  },
};

/** Registre des modèles connus du worker, par code versionné. */
export const MODELES: ReadonlyMap<string, ModeleDocument<unknown>> = new Map<string, ModeleDocument<unknown>>([
  [MODELE_DEMONSTRATION_V1.code, MODELE_DEMONSTRATION_V1 as ModeleDocument<unknown>],
  [MODELE_RELEVE_NOTES_V1.code, MODELE_RELEVE_NOTES_V1 as ModeleDocument<unknown>],
]);

export function trouverModele(code: string): ModeleDocument<unknown> | undefined {
  return MODELES.get(code);
}
