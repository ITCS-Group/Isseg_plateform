import { redirect } from "next/navigation";
import { PAGE_PLANS } from "./_lib/plans";

/** Les plans sont pour l'instant la seule entrée de l'espace. */
export default function MarchesPage() {
  redirect(PAGE_PLANS);
}
