import { REFERENTIELS_ROUTES } from "@/app/admin/referentiels/_lib/referentiels";
import { SectionCreation } from "@/components/sections/SectionCreation";

export default function NouvelleSectionPage() {
  return <SectionCreation base={REFERENTIELS_ROUTES.sections} />;
}
