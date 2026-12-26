import Link from "next/link";
import type { Courrier } from "@/lib/types/courriers";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_DEFAVORABLE } from "@/components/diplomes/signataire";
import { libelleRubrique, PAGE_COURRIER } from "../_lib/courriers";

/** Seule l'annulation se signale : tout autre courrier est simplement enregistré. */
export const BADGE_ANNULE = { label: "Annulé", className: BADGE_DEFAVORABLE };

/** Enregistrements d'une page de liste, le plus récent d'abord. */
export function CourriersTable({ courriers }: { courriers: Courrier[] }) {
  return (
    <>
      {/* Mobile : cartes empilées */}
      <ul className="mt-4 space-y-3 md:hidden">
        {courriers.map((c) => (
          <li key={c.id}>
            <Link
              href={`${PAGE_COURRIER}/${c.id}`}
              className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
            >
              <p className="break-words text-sm font-semibold text-navy">{c.numero}</p>
              <p className="mt-1 break-words font-medium text-navy">{c.objet}</p>
              {c.correspondant && <p className="mt-1 break-words text-sm text-navy/60">{c.correspondant}</p>}
              <p className="mt-1 text-xs text-navy/60">
                {libelleRubrique(c.rubrique)} · Enregistré le {formatDate(c.createdAt)}
              </p>
              {c.statut === "ANNULE" && (
                <div className="mt-2">
                  <StatusBadge {...BADGE_ANNULE} />
                </div>
              )}
            </Link>
          </li>
        ))}
      </ul>

      {/* Tablette et desktop : tableau */}
      <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 text-navy/50">
            <tr>
              <th className="px-4 py-3 font-medium">Numéro</th>
              <th className="px-4 py-3 font-medium">Courrier</th>
              <th className="hidden px-4 py-3 font-medium xl:table-cell">Rubrique</th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Enregistré le</th>
            </tr>
          </thead>
          <tbody>
            {courriers.map((c) => (
              <tr key={c.id} className="border-b border-navy/5 last:border-0">
                <td className="whitespace-nowrap px-4 py-3 align-top">
                  <Link
                    href={`${PAGE_COURRIER}/${c.id}`}
                    className="font-medium text-navy underline-offset-2 hover:underline"
                  >
                    {c.numero}
                  </Link>
                  {c.statut === "ANNULE" && (
                    <div className="mt-1">
                      <StatusBadge {...BADGE_ANNULE} />
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <p className="break-words text-navy">{c.objet}</p>
                  {c.correspondant && <p className="break-words text-xs text-navy/60">{c.correspondant}</p>}
                  <p className="text-xs text-navy/60 xl:hidden">{libelleRubrique(c.rubrique)}</p>
                </td>
                <td className="hidden px-4 py-3 text-navy/70 xl:table-cell">{libelleRubrique(c.rubrique)}</td>
                <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                  {formatDate(c.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
