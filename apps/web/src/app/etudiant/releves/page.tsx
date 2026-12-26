"use client";

import { useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { DemandeReleve, ReleveNotes } from "@/lib/types/documents-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, PRIMARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { AnneeInscriptionSelect } from "../_components/AnneeInscriptionSelect";
import { ListeReleves } from "../_components/ListeReleves";
import { useMesInscriptions } from "../_lib/documents";
import { Formulaire } from "@/components/formulaire/Formulaire";

function messageDemande(r: DemandeReleve): string {
  if (!r.nouveau) return `Vos résultats n'ont pas changé : le relevé ${r.numero} reste valable.`;
  const suite = r.remplace ? ` Il remplace le relevé ${r.remplace}.` : "";
  return `Le relevé ${r.numero} est en préparation.${suite}`;
}

/** Relevés de notes de l'étudiant — GET et POST /releves-notes/moi. */
export default function RelevesPage() {
  const { accessToken } = useAuthStore();
  const inscriptions = useMesInscriptions(accessToken);
  const [choix, setChoix] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const releves = usePaginatedFetch<ReleveNotes>("/releves-notes/moi", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });
  const anneeId = choix || inscriptions.data?.[0]?.anneeId || "";

  async function demander(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !anneeId || pending) return;
    setPending(true);
    setMessage("");
    setError("");
    try {
      const releve = await apiFetch<DemandeReleve>("/releves-notes/moi", {
        method: "POST",
        token: accessToken,
        body: { anneeId },
      });
      setMessage(messageDemande(releve));
      releves.setPage(1);
      releves.refetch();
    } catch (err) {
      setError(mutationErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Relevés de notes"
        description="Un relevé est édité quand tous les résultats de l'année sont publiés et définitifs."
      />

      <Formulaire
        onSubmit={demander}
        className="mt-6 flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Field label="Année universitaire" htmlFor="annee-releve">
            <AnneeInscriptionSelect
              id="annee-releve"
              inscriptions={inscriptions}
              value={anneeId}
              onChange={setChoix}
              disabled={pending}
            />
          </Field>
        </div>
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Demande en cours…" : "Demander mon relevé"}
        </button>
      </Formulaire>
      {message && <SuccessMessage>{message}</SuccessMessage>}
      {error && <ErrorState message={error} />}

      <ListeReleves
        titre="Mes relevés"
        releves={releves}
        consigneEchec="Contactez la Scolarité pour relancer l'édition."
        onActualiser={() => {
          setMessage("");
          releves.refetch();
        }}
      />
    </div>
  );
}
