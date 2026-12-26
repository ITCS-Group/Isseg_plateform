import { PAGE_AUTHENTIFICATIONS_SCOLARITE } from "@/components/authentifications/authentifications";
import { FicheAuthentification } from "@/components/authentifications/FicheAuthentification";

export default function AuthentificationScolaritePage({ params }: { params: { id: string } }) {
  return <FicheAuthentification id={params.id} base={PAGE_AUTHENTIFICATIONS_SCOLARITE} instruit />;
}
