import { PAGE_SECTIONS } from "@/app/pedagogie/_lib/sections";
import { SectionFiche } from "@/components/sections/SectionFiche";

export default function SectionPage({ params }: { params: { id: string } }) {
  return <SectionFiche id={params.id} base={PAGE_SECTIONS} />;
}
