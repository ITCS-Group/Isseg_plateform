import { FicheCorrection } from "../../_components/FicheCorrection";

/** Adresse mise par l'API dans les notifications ; le layout conduit l'enseignant à son espace. */
export default function CorrectionNotesPage({ params }: { params: { id: string } }) {
  return <FicheCorrection id={params.id} />;
}
