import { ListeCours } from "@/components/cours/ListeCours";
import { PAGE_MES_COURS } from "@/components/cours/cours";

/** Cours dont l'enseignant est titulaire. */
export default function MesFichesDeCoursPage() {
  return (
    <ListeCours
      base={PAGE_MES_COURS}
      titre="Fiches de cours"
      description="Décrivez vos cours et suivez leur validation par la DGA Études."
      aucun="Vous n'avez encore créé aucun cours."
      creation
    />
  );
}
