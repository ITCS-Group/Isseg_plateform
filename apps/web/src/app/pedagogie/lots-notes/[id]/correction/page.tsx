import { DemandeCorrection } from "../../../_components/DemandeCorrection";

export default function DemandeCorrectionPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { reclamation?: string | string[] };
}) {
  const reclamation = searchParams.reclamation;
  return (
    <DemandeCorrection lotId={params.id} reclamationId={typeof reclamation === "string" ? reclamation : undefined} />
  );
}
