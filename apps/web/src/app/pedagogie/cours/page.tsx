import { ListeCours } from "@/components/cours/ListeCours";
import { PAGE_COURS } from "@/components/cours/cours";

/** Cours à valider (DGA Études) et cours du département (chef). */
export default function CoursPage() {
  return (
    <ListeCours
      base={PAGE_COURS}
      titre="Cours"
      description="Cours conçus par les enseignants : la DGA Études les valide, puis les donne aux classes."
      aucun="Aucun cours pour l'instant. Un chef de département ne voit que ceux de son département et de ses filières."
      creation
    />
  );
}
