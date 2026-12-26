import { PAGE_AUTHENTIFICATIONS_DIRECTION } from "@/components/authentifications/authentifications";
import { FicheAuthentification } from "@/components/authentifications/FicheAuthentification";

export default function AuthentificationDirectionPage({ params }: { params: { id: string } }) {
  return <FicheAuthentification id={params.id} base={PAGE_AUTHENTIFICATIONS_DIRECTION} />;
}
