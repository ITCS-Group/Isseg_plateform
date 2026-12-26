import { FicheAbandon } from "@/components/reprises/FicheAbandon";
import { PAGE_ABANDONS_SCOLARITE } from "@/components/reprises/reprises";

export default function AbandonScolaritePage({ params }: { params: { id: string } }) {
  return <FicheAbandon id={params.id} base={PAGE_ABANDONS_SCOLARITE} />;
}
