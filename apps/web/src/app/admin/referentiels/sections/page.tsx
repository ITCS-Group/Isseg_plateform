import { REFERENTIELS_ROUTES } from "@/app/admin/referentiels/_lib/referentiels";
import { SectionsListe } from "@/components/sections/SectionsListe";

export default function SectionsPage() {
  return <SectionsListe base={REFERENTIELS_ROUTES.sections} />;
}
