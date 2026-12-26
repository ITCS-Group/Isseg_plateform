import { FicheCorrection } from "@/app/pedagogie/_components/FicheCorrection";

export default function CorrectionEnseignantPage({ params }: { params: { id: string } }) {
  return <FicheCorrection id={params.id} enseignant />;
}
