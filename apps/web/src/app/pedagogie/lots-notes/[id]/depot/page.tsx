import { LoadingState } from "@/app/bibliotheque/_components/FetchStates";

/** Adresse des notifications de publication : le layout conduit chacun à l'écran de son rôle. */
export default function DepotLotNotesPage() {
  return <LoadingState label="Chargement des notes…" />;
}
