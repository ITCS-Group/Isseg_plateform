import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import type { Liquidation } from "@/lib/types/liquidations";
import { formatMontant } from "../_lib/engagements";
import { badgeMandat, PAGE_LIQUIDATIONS } from "../_lib/liquidations";

/** Bons de liquidation, avec l'état de leur mandat. `dansEngagement` : sans rappeler la dépense. */
export function LiquidationsListe({
  liquidations,
  roles,
  dansEngagement = false,
}: {
  liquidations: Liquidation[];
  roles: readonly string[];
  dansEngagement?: boolean;
}) {
  return (
    <ul className="mt-4 space-y-3">
      {liquidations.map((l) => (
        <li key={l.id}>
          <Link
            href={`${PAGE_LIQUIDATIONS}/${l.id}`}
            className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="min-w-0">
              <span className="block break-words font-medium text-navy">
                {dansEngagement ? l.numero : l.engagement.objet}
              </span>
              {!dansEngagement && (
                <span className="mt-1 block break-words text-sm text-navy/70">{l.engagement.beneficiaire}</span>
              )}
              <span className="mt-1 block text-sm font-medium tabular-nums text-navy">{formatMontant(l.montant)}</span>
              <span className="mt-1 block break-words text-xs text-navy/60">
                {!dansEngagement && `${l.numero} · `}Établie le {formatDate(l.createdAt)}
              </span>
            </span>
            <span className="shrink-0">
              <StatusBadge {...badgeMandat(l.mandat.statut, roles)} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
