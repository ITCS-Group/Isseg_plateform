import { ListeCours } from "@/components/cours/ListeCours";
import { PAGE_COURS_ADMIN } from "@/components/cours/cours";

/** Cours en lecture, pour corriger leur rattachement aux classes. */
export default function CoursReferentielPage() {
  return (
    <ListeCours
      base={PAGE_COURS_ADMIN}
      titre="Cours"
      description="Ouvrez un cours approuvé pour le donner à une classe ou le lui retirer."
      aucun="Aucun cours n'est encore enregistré."
    />
  );
}
