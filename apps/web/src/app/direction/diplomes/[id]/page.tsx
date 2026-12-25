import { DiplomeSignataire } from "@/components/diplomes/DiplomeSignataire";
import { SIGNATAIRE_DIRECTION } from "../../_lib/diplomes";

export default function DiplomeDirectionPage({ params }: { params: { id: string } }) {
  return <DiplomeSignataire signataire={SIGNATAIRE_DIRECTION} id={params.id} />;
}
