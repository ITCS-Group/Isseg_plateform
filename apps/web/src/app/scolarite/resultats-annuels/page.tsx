import { ChoixClasse } from "@/components/resultats-annuels/ChoixClasse";
import { PAGE_RESULTATS_SCOLARITE } from "@/components/resultats-annuels/resultats";

export default function ResultatsAnnuelsPage({ searchParams }: { searchParams: { annee?: string | string[] } }) {
  const annee = searchParams.annee;
  return <ChoixClasse base={PAGE_RESULTATS_SCOLARITE} anneeInitiale={typeof annee === "string" ? annee : undefined} />;
}
