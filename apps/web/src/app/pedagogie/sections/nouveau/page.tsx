import { PAGE_SECTIONS } from "@/app/pedagogie/_lib/sections";
import { SectionCreation } from "@/components/sections/SectionCreation";

export default function NouvelleSectionPage() {
  return <SectionCreation base={PAGE_SECTIONS} />;
}
