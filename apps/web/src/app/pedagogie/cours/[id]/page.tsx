import { FicheCours } from "@/components/cours/FicheCours";
import { PAGE_COURS } from "@/components/cours/cours";

export default function FicheCoursPage({ params }: { params: { id: string } }) {
  return <FicheCours id={params.id} base={PAGE_COURS} choixTitulaire />;
}
