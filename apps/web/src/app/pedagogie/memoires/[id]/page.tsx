"use client";

import { FicheMemoire } from "../../_components/FicheMemoire";
import { PAGE_MEMOIRES } from "../../_lib/memoires";

/** Mémoire vu par la gestion ou par un rôle qui en suit l'avancement. */
export default function MemoireSuiviPage({ params }: { params: { id: string } }) {
  return <FicheMemoire id={params.id} page={PAGE_MEMOIRES} />;
}
