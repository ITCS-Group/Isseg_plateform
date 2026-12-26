import { redirect } from "next/navigation";
import { PAGE_PROJETS } from "@/app/courrier/_lib/projets-actes";

/** Adresse mise par l'API dans les notifications de projet d'acte ; l'espace Courrier vérifie l'accès. */
export default function LienProjetActePage({ params }: { params: { id: string } }) {
  redirect(`${PAGE_PROJETS}/${encodeURIComponent(params.id)}`);
}
