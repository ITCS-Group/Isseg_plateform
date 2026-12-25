import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { DocumentPdf, ModeleDocument } from './modeles';

/**
 * Rendu PDF d'un document numéroté (chantier B-06b), avec PDFKit (JavaScript
 * pur : ni binaire natif ni navigateur headless, image Docker légère).
 *
 * Mise en page commune à tous les modèles : en-tête de l'établissement,
 * intitulé, numéro et date ; corps dessiné par le modèle ; sur chaque page,
 * un pied avec le QR code de vérification, l'adresse de vérification et la
 * pagination.
 *
 * **Rendu déterministe** : mêmes entrées, mêmes octets (date de création du
 * PDF = date de la demande, identifiant de fichier dérivé de cette date,
 * polices standard non embarquées). Un rejeu produit donc la même empreinte
 * SHA-256 que l'API compare à celle déjà archivée.
 *
 * Polices standard (Helvetica, codage WinAnsi) : couvrent le français, pas
 * les écritures non latines. À revoir (police embarquée) si un modèle doit
 * imprimer de tels caractères.
 */

export const NOM_ETABLISSEMENT = "Institut Supérieur des Sciences de l'Éducation de Guinée";
export const SIGLE_ETABLISSEMENT = 'ISSEG';

export interface EnTeteDocument {
  numero: string;
  demandeLe: Date;
  /** URL complète imprimée et encodée dans le QR code (jeton compris). */
  urlVerification: string;
}

const MARGE = 56;
/** Hauteur réservée au pied de page (QR code et mentions). */
const HAUTEUR_PIED = 120;
const COTE_QR = 84;

/** Date au format jj/mm/aaaa, en UTC (heure de Conakry). */
export function formaterDate(date: Date): string {
  const jj = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${jj}/${mm}/${date.getUTCFullYear()}`;
}

/** Dessine un QR code en carrés vectoriels (aucune image intermédiaire). */
export function dessinerQrCode(doc: DocumentPdf, texte: string, x: number, y: number, cote: number): void {
  const { modules } = QRCode.create(texte, { errorCorrectionLevel: 'M' });
  const taille = modules.size;
  const module = cote / taille;
  doc.save();
  for (let ligne = 0; ligne < taille; ligne++) {
    for (let colonne = 0; colonne < taille; colonne++) {
      if (modules.get(ligne, colonne)) {
        doc.rect(x + colonne * module, y + ligne * module, module, module);
      }
    }
  }
  doc.fillColor('#000000').fill();
  doc.restore();
}

function dessinerEnTete(
  doc: DocumentPdf,
  intitule: string,
  mention: string | undefined,
  entete: EnTeteDocument,
): void {
  const largeur = doc.page.width - 2 * MARGE;
  doc.fillColor('#0B2559').font('Helvetica-Bold').fontSize(12);
  doc.text(NOM_ETABLISSEMENT.toUpperCase(), MARGE, MARGE, { width: largeur, align: 'center' });
  doc.font('Helvetica').fontSize(10).text(SIGLE_ETABLISSEMENT, { width: largeur, align: 'center' });
  doc.moveDown(0.6);
  const yFilet = doc.y;
  doc.moveTo(MARGE, yFilet).lineTo(MARGE + largeur, yFilet).lineWidth(1).strokeColor('#F2A910').stroke();
  doc.moveDown(1.2);

  doc.fillColor('#000000').font('Helvetica-Bold').fontSize(16);
  doc.text(intitule, MARGE, doc.y, { width: largeur, align: 'center' });
  if (mention) {
    doc.font('Helvetica-Oblique').fontSize(10).text(mention, { width: largeur, align: 'center' });
  }
  doc.moveDown(1);
  doc.font('Helvetica').fontSize(10);
  doc.text(`N° ${entete.numero}`, MARGE, doc.y, { width: largeur, align: 'left', continued: true });
  doc.text(`Date : ${formaterDate(entete.demandeLe)}`, { align: 'right' });
  doc.moveDown(1.5);
}

function dessinerPied(doc: DocumentPdf, entete: EnTeteDocument, page: number, total: number): void {
  // Le pied est sous la marge basse : on la lève le temps de l'écrire, sans
  // quoi PDFKit ouvrirait une nouvelle page.
  const margeBasse = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;

  const yPied = doc.page.height - MARGE / 2 - COTE_QR;
  const largeur = doc.page.width - 2 * MARGE;
  doc
    .moveTo(MARGE, yPied - 10)
    .lineTo(MARGE + largeur, yPied - 10)
    .lineWidth(0.5)
    .strokeColor('#5F5E5A')
    .stroke();
  dessinerQrCode(doc, entete.urlVerification, MARGE, yPied, COTE_QR);

  const xTexte = MARGE + COTE_QR + 14;
  const largeurTexte = largeur - COTE_QR - 14;
  doc.fillColor('#000000').font('Helvetica-Bold').fontSize(8);
  doc.text(`Document n° ${entete.numero}`, xTexte, yPied + 4, { width: largeurTexte, lineBreak: false });
  doc.font('Helvetica').fontSize(8);
  doc.text(
    "Authenticité vérifiable en ligne (QR code ci-contre ou adresse ci-dessous) : la vérification indique le numéro, la date et l'empreinte SHA-256 du document original.",
    xTexte,
    yPied + 18,
    { width: largeurTexte },
  );
  doc.fillColor('#0B2559').text(entete.urlVerification, xTexte, doc.y + 4, { width: largeurTexte });
  doc
    .fillColor('#5F5E5A')
    .text(`Page ${page} / ${total}`, xTexte, yPied + COTE_QR - 10, {
      width: largeurTexte,
      align: 'right',
      lineBreak: false,
    });

  doc.page.margins.bottom = margeBasse;
}

/**
 * Produit le PDF d'un document. Les données doivent avoir été validées par
 * le modèle (`modele.valider`).
 */
export function rendrePdf<D>(modele: ModeleDocument<D>, donnees: D, entete: EnTeteDocument): Promise<Buffer> {
  const intitule = modele.intituler?.(donnees) ?? modele.intitule;
  return new Promise<Buffer>((resoudre, rejeter) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: MARGE, left: MARGE, right: MARGE, bottom: MARGE + HAUTEUR_PIED },
      bufferPages: true,
      info: {
        Title: `${intitule} n° ${entete.numero}`,
        Author: SIGLE_ETABLISSEMENT,
        Creator: 'ISSEG Platform',
        Producer: 'ISSEG Platform',
        // Déterminisme : l'identifiant du fichier est dérivé de cette date.
        CreationDate: entete.demandeLe,
        ModDate: entete.demandeLe,
      },
    });
    const morceaux: Buffer[] = [];
    doc.on('data', (morceau: Buffer) => morceaux.push(morceau));
    doc.on('end', () => resoudre(Buffer.concat(morceaux)));
    doc.on('error', rejeter);

    try {
      dessinerEnTete(doc, intitule, modele.mention, entete);
      modele.dessiner(doc, donnees);
      const { start, count } = doc.bufferedPageRange();
      for (let i = start; i < start + count; i++) {
        doc.switchToPage(i);
        dessinerPied(doc, entete, i - start + 1, count);
      }
      doc.end();
    } catch (erreur) {
      rejeter(erreur);
    }
  });
}
