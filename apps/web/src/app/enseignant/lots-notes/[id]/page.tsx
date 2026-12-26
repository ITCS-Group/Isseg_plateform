import { FicheLot } from "@/app/pedagogie/_components/FicheLot";

export default function LotEnseignantPage({ params }: { params: { id: string } }) {
  return <FicheLot id={params.id} enseignant />;
}
