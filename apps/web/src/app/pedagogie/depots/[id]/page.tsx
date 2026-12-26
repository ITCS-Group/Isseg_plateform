import { FicheDepot } from "../../_components/FicheDepot";
import { PAGE_DEPOTS_DEPARTEMENT } from "../../_lib/depots";

export default function DepotDepartementPage({ params }: { params: { id: string } }) {
  return <FicheDepot id={params.id} base={PAGE_DEPOTS_DEPARTEMENT} />;
}
