"use client";

import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { DesignationChef } from "@/components/DesignationChef";
import { useAuthStore } from "@/lib/auth";
import type { Personnel } from "@/lib/types/personnel";
import type { DepartementResponseDto } from "@/lib/types/referentiels";
import { useSubmit } from "../_lib/useSubmit";

/** Désignation et retrait du directeur — PATCH /departements/:id. La fiche ne porte que son identifiant. */
export function DirecteurDepartement({
  departement,
  onChange,
}: {
  departement: DepartementResponseDto;
  onChange: (departement: DepartementResponseDto, message: string) => void;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const { directeurId } = departement;
  const directeur = useResource<Personnel>(`/personnels/${directeurId}`, directeurId ? accessToken : null);
  const nom = directeurId && directeur.data?.id === directeurId ? `${directeur.data.prenom} ${directeur.data.nom}` : null;

  async function enregistrer(suivant: string | null, message: string) {
    const maj = await run<DepartementResponseDto>(`/departements/${departement.id}`, "PATCH", { directeurId: suivant });
    if (maj) onChange(maj, message);
    return maj !== null;
  }

  return (
    <>
      <DesignationChef
        id="directeur"
        titre="Directeur du département"
        etat={
          !directeurId
            ? "Aucun directeur désigné : personne ne valide les notes au conseil de département."
            : (nom ?? (directeur.status === "error" ? "Directeur désigné, nom indisponible." : "Chargement…"))
        }
        enPlace={!!directeurId}
        gestion
        textes={{
          designer: "Désigner un directeur",
          changer: "Changer de directeur",
          choix: "Nouveau directeur",
          note: `${directeurId ? `${nom ?? "Le directeur actuel"} n'aura plus accès au département. ` : ""}La personne choisie a aussi besoin du rôle CHEF_DEPARTEMENT, à donner dans les paramètres des utilisateurs.`,
          retirer: "Retirer le directeur",
          titreRetrait: `Retirer ${nom ?? "le directeur actuel"} ?`,
          noteRetrait:
            "Les notes qui attendent le conseil de département resteront en attente jusqu'à la désignation d'un nouveau directeur.",
          confirmerRetrait: "Retirer le directeur du département",
        }}
        submitting={submitting}
        error={error}
        reset={reset}
        onDesigner={(p) => enregistrer(p.id, `${p.prenom} ${p.nom} dirige désormais ce département.`)}
        onRetirer={() => enregistrer(null, "Le département n'a plus de directeur.")}
      />
      {directeurId && directeur.status === "error" && (
        <ErrorState message={directeur.error} onRetry={directeur.reload} />
      )}
    </>
  );
}
