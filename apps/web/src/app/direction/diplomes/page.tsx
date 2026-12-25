import { DiplomesSignataire } from "@/components/diplomes/DiplomesSignataire";
import { SIGNATAIRE_DIRECTION } from "../_lib/diplomes";

export default function DiplomesDirectionPage() {
  return <DiplomesSignataire signataire={SIGNATAIRE_DIRECTION} />;
}
