import { ListeDepots } from "@/app/pedagogie/_components/ListeDepots";
import { PAGE_DEPOTS_SCOLARITE } from "@/app/pedagogie/_lib/depots";

export default function DepotsScolaritePage() {
  return (
    <ListeDepots
      base={PAGE_DEPOTS_SCOLARITE}
      description="Notes définitives de tous les départements, par classe et par session."
      vide="Aucune note publiée pour le moment."
    />
  );
}
