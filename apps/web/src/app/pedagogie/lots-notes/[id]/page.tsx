import { FicheLot } from "../../_components/FicheLot";

/** Adresse mise par l'API dans les notifications du circuit ; le layout conduit l'enseignant dans son espace. */
export default function LotNotesPage({ params }: { params: { id: string } }) {
  return <FicheLot id={params.id} />;
}
