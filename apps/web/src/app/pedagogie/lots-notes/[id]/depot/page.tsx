import { redirect } from "next/navigation";
import { PAGE_LOTS } from "../../../_lib/lots-notes";

/** Adresse des notifications de dépôt : la fiche d'un lot publié en montre le contenu. */
export default function DepotLotNotesPage({ params }: { params: { id: string } }) {
  redirect(`${PAGE_LOTS}/${encodeURIComponent(params.id)}`);
}
