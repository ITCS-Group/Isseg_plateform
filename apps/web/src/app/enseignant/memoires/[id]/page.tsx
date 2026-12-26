"use client";

import { FicheMemoire } from "@/app/pedagogie/_components/FicheMemoire";
import { PAGE_MEMOIRES_ENSEIGNANT } from "@/app/pedagogie/_lib/memoires";

/** Mémoire encadré par l'enseignant, ou dont il est membre du jury. */
export default function MemoireEncadrePage({ params }: { params: { id: string } }) {
  return <FicheMemoire id={params.id} page={PAGE_MEMOIRES_ENSEIGNANT} />;
}
