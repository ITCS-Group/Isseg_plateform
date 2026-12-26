import { REFERENTIELS_ROUTES } from "@/app/admin/referentiels/_lib/referentiels";
import { SectionFiche } from "@/components/sections/SectionFiche";

export default function SectionPage({ params }: { params: { id: string } }) {
  return <SectionFiche id={params.id} base={REFERENTIELS_ROUTES.sections} />;
}
