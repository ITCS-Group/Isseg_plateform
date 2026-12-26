import { ResultatEtudiant } from "@/components/resultats-annuels/ResultatEtudiant";
import { PAGE_RESULTATS_SCOLARITE } from "@/components/resultats-annuels/resultats";

export default function ResultatEtudiantPage({
  params,
}: {
  params: { classeId: string; anneeId: string; etudiantId: string };
}) {
  return <ResultatEtudiant base={PAGE_RESULTATS_SCOLARITE} {...params} />;
}
