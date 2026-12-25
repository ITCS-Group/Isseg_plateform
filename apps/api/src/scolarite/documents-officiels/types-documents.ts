import { TypeDocumentOfficiel } from '@prisma/client';

/**
 * Production des documents officiels (S-05) par le socle B-06 : registre de
 * numérotation et modèle de PDF de chaque type. Le relevé en extrait annuel
 * est produit par N-08 (registre `RELEVE_NOTES`, modèle `RELEVE_NOTES_V1`),
 * jamais dupliqué ici.
 *
 * Les registres sont créés par l'ADMIN (`POST /registres-numerotation`,
 * préfixe choisi par l'ISSEG) ; sans eux, la génération répond 409. Les
 * modèles `ATTESTATION_V1`, `CERTIFICAT_SCOLARITE_V1` et `DIPLOME_V1` sont à
 * ajouter au worker (B-06b) : sans eux, le worker signale le document en
 * échec, relançable avec le même numéro (`POST /documents/:id/relancer`).
 */
export const REGISTRE_ATTESTATIONS = 'ATTESTATIONS';
export const REGISTRE_CERTIFICATS_SCOLARITE = 'CERTIFICATS_SCOLARITE';
export const REGISTRE_DIPLOMES = 'DIPLOMES';

export const MODELE_ATTESTATION = 'ATTESTATION_V1';
export const MODELE_CERTIFICAT_SCOLARITE = 'CERTIFICAT_SCOLARITE_V1';
export const MODELE_DIPLOME = 'DIPLOME_V1';

/** Objet métier des documents générés (même vocabulaire qu'AuditLog). */
export const ENTITE_DEMANDE_DOCUMENT = 'DemandeDocument';
export const ENTITE_DIPLOME = 'Diplome';

export type ProductionDocument =
  { par: 'SOCLE'; registre: string; modele: string } | { par: 'RELEVES_NOTES' };

export const PRODUCTION: Readonly<Record<TypeDocumentOfficiel, ProductionDocument>> = Object.freeze({
  ATTESTATION_NIVEAU: { par: 'SOCLE', registre: REGISTRE_ATTESTATIONS, modele: MODELE_ATTESTATION },
  ATTESTATION_INSCRIPTION: { par: 'SOCLE', registre: REGISTRE_ATTESTATIONS, modele: MODELE_ATTESTATION },
  ATTESTATION_REINSCRIPTION: { par: 'SOCLE', registre: REGISTRE_ATTESTATIONS, modele: MODELE_ATTESTATION },
  ATTESTATION_ORIENTATION: { par: 'SOCLE', registre: REGISTRE_ATTESTATIONS, modele: MODELE_ATTESTATION },
  ATTESTATION_SOUTENANCE: { par: 'SOCLE', registre: REGISTRE_ATTESTATIONS, modele: MODELE_ATTESTATION },
  CERTIFICAT_SCOLARITE: {
    par: 'SOCLE',
    registre: REGISTRE_CERTIFICATS_SCOLARITE,
    modele: MODELE_CERTIFICAT_SCOLARITE,
  },
  RELEVE_EXTRAIT_ANNUEL: { par: 'RELEVES_NOTES' },
});

/** Intitulé imprimé et affiché de chaque type. */
export const LIBELLES_TYPES: Readonly<Record<TypeDocumentOfficiel, string>> = Object.freeze({
  ATTESTATION_NIVEAU: 'Attestation de niveau',
  ATTESTATION_INSCRIPTION: "Attestation d'inscription",
  ATTESTATION_REINSCRIPTION: 'Attestation de réinscription',
  ATTESTATION_ORIENTATION: "Attestation d'orientation de fin de cycle",
  ATTESTATION_SOUTENANCE: 'Attestation de soutenance',
  CERTIFICAT_SCOLARITE: 'Certificat de scolarité',
  RELEVE_EXTRAIT_ANNUEL: 'Relevé de notes (extrait annuel)',
});

/** Date courte AAAA-MM-JJ (heure de Conakry = UTC). */
export function dateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
