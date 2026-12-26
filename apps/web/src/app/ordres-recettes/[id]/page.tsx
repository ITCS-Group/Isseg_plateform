import { redirect } from "next/navigation";
import { PAGE_RECETTES } from "@/app/finance/_lib/recettes";

/** Adresse mise par l'API dans les notifications ; l'espace Finance vérifie l'accès. */
export default function LienOrdreRecettesPage({ params }: { params: { id: string } }) {
  redirect(`${PAGE_RECETTES}/${encodeURIComponent(params.id)}`);
}
