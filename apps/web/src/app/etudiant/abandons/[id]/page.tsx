import { FicheAbandon } from "@/components/reprises/FicheAbandon";
import { PAGE_ABANDONS_ETUDIANT } from "@/components/reprises/reprises";

export default function AbandonEtudiantPage({ params }: { params: { id: string } }) {
  return <FicheAbandon id={params.id} base={PAGE_ABANDONS_ETUDIANT} etudiant />;
}
