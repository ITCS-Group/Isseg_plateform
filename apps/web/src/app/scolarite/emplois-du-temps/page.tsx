"use client";

import Link from "next/link";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { PAGE_SEMESTRES, ROLES_SAISIE_EMPLOI } from "@/components/emploi-du-temps/emploi-du-temps";
import { EmploisDuTemps } from "@/components/emploi-du-temps/EmploisDuTemps";
import { useAuthStore } from "@/lib/auth";

/** Saisie des emplois du temps par la Scolarité ; l'ADMIN consulte. */
export default function EmploisDuTempsScolaritePage() {
  const { user } = useAuthStore();
  return (
    <EmploisDuTemps
      description="La semaine type d'une classe se répète tout le semestre. Une séance peut ensuite être annulée ou déplacée."
      action={
        <Link href={PAGE_SEMESTRES} className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>
          Dates des semestres
        </Link>
      }
      peutSaisir={!!user?.roles.some((r) => ROLES_SAISIE_EMPLOI.includes(r))}
      aucuneClasse="Aucune classe enregistrée."
    />
  );
}
