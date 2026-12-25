import { DiplomesSignataire } from "@/components/diplomes/DiplomesSignataire";
import { SIGNATAIRE_DEPARTEMENT } from "../_lib/diplomes";

export default function DiplomesDepartementPage() {
  return <DiplomesSignataire signataire={SIGNATAIRE_DEPARTEMENT} />;
}
