import { DiplomeSignataire } from "@/components/diplomes/DiplomeSignataire";
import { SIGNATAIRE_DEPARTEMENT } from "../../_lib/diplomes";

export default function DiplomeDepartementPage({ params }: { params: { id: string } }) {
  return <DiplomeSignataire signataire={SIGNATAIRE_DEPARTEMENT} id={params.id} />;
}
