import type { EngagementDetail } from "@/lib/types/engagements";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_DEFAVORABLE, BADGE_FAVORABLE, BADGE_NEUTRE } from "@/components/diplomes/signataire";

/** Liste de contrôle des pièces du type de dépense ; rien si le type n'en exige aucune. */
export function PiecesExigees({ completude }: { completude: EngagementDetail["completude"] }) {
  const { piecesExigees } = completude;
  if (piecesExigees.length === 0) return null;
  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-exigees">
      <h2 id="titre-exigees" className="text-base font-semibold text-navy">
        Pièces exigées
      </h2>
      <ul className="mt-3 divide-y divide-navy/5">
        {piecesExigees.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
            <span className="min-w-0 break-words text-sm text-navy">{p.libelle}</span>
            {p.fournie ? (
              <StatusBadge label="Fournie" className={BADGE_FAVORABLE} />
            ) : p.obligatoire ? (
              <StatusBadge label="Manquante" className={BADGE_DEFAVORABLE} />
            ) : (
              <StatusBadge label="Facultative" className={BADGE_NEUTRE} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
