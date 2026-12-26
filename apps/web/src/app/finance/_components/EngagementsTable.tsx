import Link from "next/link";
import type { Engagement } from "@/lib/types/engagements";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgeEngagement, formatMontant, PAGE_ENGAGEMENTS } from "../_lib/engagements";

/** Dossiers d'une page de liste, le plus récemment modifié d'abord. */
export function EngagementsTable({ engagements, roles }: { engagements: Engagement[]; roles: readonly string[] }) {
  return (
    <>
      {/* Mobile : cartes empilées */}
      <ul className="mt-4 space-y-3 md:hidden">
        {engagements.map((e) => (
          <li key={e.id}>
            <Link
              href={`${PAGE_ENGAGEMENTS}/${e.id}`}
              className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
            >
              <p className="break-words font-medium text-navy">{e.objet}</p>
              <p className="mt-1 break-words text-sm text-navy/60">{e.beneficiaire}</p>
              <p className="mt-1 text-sm font-medium text-navy">{formatMontant(e.montant)}</p>
              <p className="mt-1 text-xs text-navy/60">
                {e.numero ?? "Sans numéro"} · Modifié le {formatDate(e.updatedAt)}
              </p>
              <div className="mt-2">
                <StatusBadge {...badgeEngagement(e.statut, roles)} />
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Tablette et desktop : tableau */}
      <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 text-navy/50">
            <tr>
              <th className="px-4 py-3 font-medium">Dépense</th>
              <th className="hidden px-4 py-3 text-right font-medium lg:table-cell">Montant</th>
              <th className="hidden px-4 py-3 font-medium xl:table-cell">Modifié le</th>
              <th className="px-4 py-3 font-medium">État</th>
            </tr>
          </thead>
          <tbody>
            {engagements.map((e) => (
              <tr key={e.id} className="border-b border-navy/5 last:border-0">
                <td className="px-4 py-3">
                  <Link
                    href={`${PAGE_ENGAGEMENTS}/${e.id}`}
                    className="break-words font-medium text-navy underline-offset-2 hover:underline"
                  >
                    {e.objet}
                  </Link>
                  <p className="break-words text-xs text-navy/60">
                    {e.numero ?? "Sans numéro"} · {e.beneficiaire}
                  </p>
                  <p className="mt-0.5 font-medium text-navy lg:hidden">{formatMontant(e.montant)}</p>
                </td>
                <td className="hidden whitespace-nowrap px-4 py-3 text-right tabular-nums text-navy lg:table-cell">
                  {formatMontant(e.montant)}
                </td>
                <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 xl:table-cell">
                  {formatDate(e.updatedAt)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge {...badgeEngagement(e.statut, roles)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
