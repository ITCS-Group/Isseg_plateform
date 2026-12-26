import { FicheDepot } from "@/app/pedagogie/_components/FicheDepot";
import { PAGE_DEPOTS_SCOLARITE } from "@/app/pedagogie/_lib/depots";

export default function DepotScolaritePage({ params }: { params: { id: string } }) {
  return <FicheDepot id={params.id} base={PAGE_DEPOTS_SCOLARITE} />;
}
