import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import type { AvisLecture } from "@/lib/types/publications";
import { SENS_AVIS } from "../_lib/publications";

/** Avis du comité de lecture, du plus récent au plus ancien ; le tour n'est dit que s'il y en a eu plusieurs. */
export function AvisListe({ avis, tour }: { avis: AvisLecture[]; tour: number }) {
  if (avis.length === 0) return null;
  return (
    <section aria-labelledby="titre-avis" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-avis" className="text-base font-semibold text-navy">
        Avis du comité de lecture
      </h2>
      <ul className="mt-3 divide-y divide-navy/5">
        {[...avis].reverse().map((a) => (
          <li key={`${a.tour}-${a.lecteur}`} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 break-words text-sm font-medium text-navy">{a.lecteur}</p>
              <StatusBadge {...SENS_AVIS[a.sens]} />
            </div>
            <p className="text-xs text-navy/60">
              {tour > 1 && `Lecture n° ${a.tour} · `}Saisi le {formatDateTime(a.saisiLe)}
            </p>
            {a.commentaire && (
              <p className="mt-1 whitespace-pre-line break-words text-sm text-navy/80">{a.commentaire}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
