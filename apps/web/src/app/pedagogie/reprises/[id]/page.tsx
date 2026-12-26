import { FicheReprise } from "@/components/reprises/FicheReprise";
import { PAGE_REPRISES_PEDAGOGIE } from "@/components/reprises/reprises";

export default function ReprisePage({ params }: { params: { id: string } }) {
  return <FicheReprise id={params.id} base={PAGE_REPRISES_PEDAGOGIE} />;
}
