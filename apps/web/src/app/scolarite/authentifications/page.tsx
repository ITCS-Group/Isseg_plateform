import { PAGE_AUTHENTIFICATIONS_SCOLARITE } from "@/components/authentifications/authentifications";
import { ListeAuthentifications } from "@/components/authentifications/ListeAuthentifications";

export default function AuthentificationsScolaritePage() {
  return <ListeAuthentifications base={PAGE_AUTHENTIFICATIONS_SCOLARITE} instruit />;
}
