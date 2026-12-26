import { ResultatsClasse } from "@/components/resultats-annuels/ResultatsClasse";
import { PAGE_RESULTATS_SCOLARITE } from "@/components/resultats-annuels/resultats";

export default function ResultatsClassePage({ params }: { params: { classeId: string; anneeId: string } }) {
  return <ResultatsClasse base={PAGE_RESULTATS_SCOLARITE} {...params} />;
}
