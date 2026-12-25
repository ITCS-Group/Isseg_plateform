import type { DiplomeInstruitDetail } from "@/lib/types/diplomes";
import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { DetailItem } from "@/app/bibliotheque/_components/ui";
import { BoutonPdf } from "@/app/etudiant/_components/BoutonPdf";
import { fichierValide } from "@/app/etudiant/_lib/documents";

/**
 * Contenu figé d'un diplôme, tel que l'API l'a arrêté, et non la fiche
 * actuelle de l'étudiant. Précédé du motif s'il est rejeté ou annulé.
 */
export function ContenuDiplome({
  diplome: d,
  sansNumero,
  litPdf = true,
}: {
  diplome: DiplomeInstruitDetail;
  /** Affiché tant que le numéro n'est pas attribué. */
  sansNumero: string;
  /** Faux pour un lecteur à qui l'API refuse le PDF. */
  litPdf?: boolean;
}) {
  const { donnees } = d;
  const fichierId = fichierValide(d.document);
  const motif = d.motifRejet ?? d.motifAnnulation;

  return (
    <>
      {motif && (
        <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-navy">
          <p className="font-medium">Motif</p>
          <p className="mt-1 whitespace-pre-line break-words">{motif}</p>
        </div>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-contenu">
        <h2 id="titre-contenu" className="text-base font-semibold text-navy">
          Contenu du diplôme
        </h2>
        <p className="mt-1 text-sm text-navy/60">Tel qu&rsquo;il sera imprimé.</p>
        <dl className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          <DetailItem label="Intitulé">{donnees.intitule}</DetailItem>
          <DetailItem label="Mention">{donnees.mention ?? "Sans mention"}</DetailItem>
          <DetailItem label="Titulaire">
            {donnees.etudiant.prenom} {donnees.etudiant.nom}
          </DetailItem>
          <DetailItem label="Date de naissance">{formatDate(donnees.etudiant.dateNaissance)}</DetailItem>
          <DetailItem label="Matricule ISSEG">{donnees.etudiant.matricule ?? "Non attribué"}</DetailItem>
          <DetailItem label="INE">{donnees.etudiant.ine ?? "Non renseigné"}</DetailItem>
          <DetailItem label="Filière">{donnees.filiere.nom}</DetailItem>
          <DetailItem label="Département">{donnees.departement}</DetailItem>
          <DetailItem label="Année universitaire">{donnees.anneeUniversitaire}</DetailItem>
          <DetailItem label="Numéro du diplôme">{d.document?.numero ?? sansNumero}</DetailItem>
          {d.remisA && (
            <DetailItem label="Remis à">
              {d.remisA}, le {formatDateTime(d.delivreLe)}
            </DetailItem>
          )}
        </dl>
        {litPdf && fichierId && d.document && (
          <div className="mt-4">
            <BoutonPdf fichierId={fichierId} numero={d.document.numero} />
          </div>
        )}
      </section>
    </>
  );
}
