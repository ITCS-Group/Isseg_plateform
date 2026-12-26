import { FicheLot } from "../../_components/FicheLot";

/** Adresse mise par l'API dans les notifications du circuit ; le layout conduit chacun à l'écran de son rôle. */
export default function LotNotesPage({ params }: { params: { id: string } }) {
  return <FicheLot id={params.id} />;
}
