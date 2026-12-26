import { DemandeCorrection } from "@/app/pedagogie/_components/DemandeCorrection";

export default function DemandeCorrectionEnseignantPage({ params }: { params: { id: string } }) {
  return <DemandeCorrection lotId={params.id} enseignant />;
}
