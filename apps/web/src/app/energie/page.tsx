import { redirect } from "next/navigation";
import { PAGE_GROUPES } from "./_lib/energie";

/** L'espace s'ouvre sur les groupes électrogènes. */
export default function EnergiePage() {
  redirect(PAGE_GROUPES);
}
