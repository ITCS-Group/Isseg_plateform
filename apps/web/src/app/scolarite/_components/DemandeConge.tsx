import type { CongeScolariteDetail } from "@/lib/types/conges-scolarite";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { DetailItem } from "@/app/bibliotheque/_components/ui";
import { periodeConge } from "@/app/etudiant/_lib/conges";

/** Contenu d'une demande de congé, pour la Scolarité et la direction. */
export function DemandeConge({ conge: c }: { conge: CongeScolariteDetail }) {
  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-demande">
      <h2 id="titre-demande" className="text-base font-semibold text-navy">
        Demande
      </h2>
      <dl className="mt-3 grid grid-cols-1 gap-4">
        <DetailItem label="Période">{periodeConge(c)}</DetailItem>
        <DetailItem label="Exposé">
          <span className="whitespace-pre-line">{c.justification}</span>
        </DetailItem>
        {c.circuit?.etapeEnCours && c.circuit.echeance && (
          <DetailItem label="Réponse attendue avant le">{formatDate(c.circuit.echeance)}</DetailItem>
        )}
      </dl>
    </section>
  );
}
