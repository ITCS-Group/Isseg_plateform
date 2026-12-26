import { redirect } from "next/navigation";
import { PAGE_SUBVENTIONS } from "@/app/finance/_lib/subventions";

/** Adresse mise par l'API dans les alertes de retard ; l'espace Finance vérifie l'accès. */
export default function LienSubventionPage({ params }: { params: { id: string } }) {
  redirect(`${PAGE_SUBVENTIONS}/${encodeURIComponent(params.id)}`);
}
