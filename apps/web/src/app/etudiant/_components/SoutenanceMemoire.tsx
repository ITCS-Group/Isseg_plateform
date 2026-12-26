import type { MemoireDetail } from "@/lib/types/memoires";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { DetailItem } from "@/app/bibliotheque/_components/ui";
import { QUALITE_JURY_LABELS } from "../_lib/memoire";

/** Date, lieu et jury de la dernière soutenance programmée. */
export function SoutenanceMemoire({ memoire: m }: { memoire: MemoireDetail }) {
  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-soutenance"
    >
      <h2 id="titre-soutenance" className="text-base font-semibold text-navy">
        Soutenance
      </h2>
      <dl className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
        <DetailItem label="Date et heure">{formatDateTime(m.dateSoutenance)}</DetailItem>
        <DetailItem label="Lieu">{m.lieuSoutenance ?? "—"}</DetailItem>
        <div className="min-w-0 md:col-span-2">
          <DetailItem label="Jury">
            <ul className="space-y-1">
              {m.jury.map((j, i) => (
                <li key={`${j.nom}-${i}`}>
                  {j.nom} <span className="text-navy/60">({QUALITE_JURY_LABELS[j.qualite]})</span>
                </li>
              ))}
            </ul>
          </DetailItem>
        </div>
      </dl>
    </section>
  );
}
