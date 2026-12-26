import { PAGE_SECTIONS } from "@/app/pedagogie/_lib/sections";
import { SectionsListe } from "@/components/sections/SectionsListe";

export default function SectionsPage() {
  return <SectionsListe base={PAGE_SECTIONS} />;
}
