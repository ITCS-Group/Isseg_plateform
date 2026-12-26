import { redirect } from "next/navigation";
import { PAGE_LIQUIDATIONS } from "@/app/finance/_lib/liquidations";

/** Adresse mise par l'API dans les notifications de liquidation ; l'espace Finance vérifie l'accès. */
export default function LienLiquidationPage({ params }: { params: { id: string } }) {
  redirect(`${PAGE_LIQUIDATIONS}/${encodeURIComponent(params.id)}`);
}
