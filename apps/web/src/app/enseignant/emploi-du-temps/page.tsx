"use client";

import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { API_EMPLOIS_DU_TEMPS } from "@/components/emploi-du-temps/emploi-du-temps";
import { SemaineSeances } from "@/components/emploi-du-temps/SemaineSeances";

/** Séances des cours de l'enseignant connecté — GET /emplois-du-temps/mes-seances. */
export default function EmploiDuTempsEnseignantPage() {
  return (
    <div>
      <PageHeader
        title="Emploi du temps"
        description="Vos séances, saisies par la Scolarité. Vous êtes prévenu(e) quand l'une d'elles est annulée ou déplacée."
      />
      <SemaineSeances
        chemin={`${API_EMPLOIS_DU_TEMPS}/mes-seances`}
        detail={(s) => `${s.cours.code} · ${s.classe.libelle}`}
      />
    </div>
  );
}
