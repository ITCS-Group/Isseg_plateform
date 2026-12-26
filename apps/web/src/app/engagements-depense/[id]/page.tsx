import { redirect } from "next/navigation";
import { PAGE_ENGAGEMENTS } from "@/app/finance/_lib/engagements";

/** Adresse mise par l'API dans les notifications d'engagement ; l'espace Finance vérifie l'accès. */
export default function LienEngagementPage({ params }: { params: { id: string } }) {
  redirect(`${PAGE_ENGAGEMENTS}/${encodeURIComponent(params.id)}`);
}
