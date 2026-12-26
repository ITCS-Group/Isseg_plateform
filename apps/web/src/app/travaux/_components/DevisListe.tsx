import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { formatMontant, montantSaisi } from "@/app/finance/_lib/engagements";
import type { DevisTravaux } from "@/lib/types/travaux";
import { badgeDevis } from "../_lib/travaux";

/** Devis d'une demande, du plus récent au plus ancien, avec leurs lignes. */
export function DevisListe({ devis }: { devis: DevisTravaux[] }) {
  if (devis.length === 0) return null;
  return (
    <section aria-labelledby="titre-devis" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-devis" className="text-base font-semibold text-navy">
        Devis
      </h2>
      <ul className="mt-3 space-y-4">
        {[...devis].reverse().map((v) => (
          <li key={v.id} className="rounded-xl border border-navy/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-navy">Devis n° {v.rang}</h3>
              <StatusBadge {...badgeDevis(v.statut)} />
            </div>
            {v.dispenseSeuil && (
              <p className="mt-1 text-xs text-navy/60">Validé d&rsquo;office : montant sous le seuil fixé par la DAF.</p>
            )}
            {v.motifRefus && <p className="mt-1 break-words text-sm text-status-red">{v.motifRefus}</p>}
            <ul className="mt-2 divide-y divide-navy/5">
              {v.lignes.map((l) => (
                <li key={l.ordre} className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:justify-between sm:gap-4">
                  <span className="min-w-0">
                    <span className="block break-words text-navy">{l.libelle}</span>
                    <span className="block text-xs text-navy/60">
                      {montantSaisi(l.quantite)} × {formatMontant(l.prixUnitaire)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-navy">{formatMontant(l.montant)}</span>
                </li>
              ))}
            </ul>
            <p className="flex justify-between gap-4 border-t border-navy/10 pt-2 text-sm font-semibold text-navy">
              Total <span className="tabular-nums">{formatMontant(v.montantTotal)}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
