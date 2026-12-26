import { ListeDepots } from "../_components/ListeDepots";
import { PAGE_DEPOTS_DEPARTEMENT } from "../_lib/depots";

export default function DepotsDepartementPage() {
  return (
    <ListeDepots
      base={PAGE_DEPOTS_DEPARTEMENT}
      description="Notes définitives des cours de votre département, par classe et par session."
      // L'API renvoie aussi une liste vide à un compte sans département.
      vide="Aucune note publiée dans votre département. Si vous en attendiez, demandez à l'administrateur de vérifier votre département dans l'application."
    />
  );
}
