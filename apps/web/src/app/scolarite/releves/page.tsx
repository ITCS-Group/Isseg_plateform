"use client";

import { useState, type FormEvent } from "react";
import { useAuthStore } from "@/lib/auth";
import type { DemandeReleve, ReleveNotes } from "@/lib/types/documents-etudiant";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, PRIMARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { ListeReleves } from "@/app/etudiant/_components/ListeReleves";
import { AnneeSelect } from "../_components/AnneeSelect";
import { EtudiantPicker, type EtudiantOption } from "../_components/EtudiantPicker";
import { Formulaire } from "@/components/formulaire/Formulaire";

function messageDelivrance(r: DemandeReleve): string {
  if (!r.nouveau) return `Les résultats n'ont pas changé : le relevé ${r.numero} reste valable.`;
  const suite = r.remplace ? ` Il remplace le relevé ${r.remplace}, qui ne fait plus foi.` : "";
  return `Le relevé ${r.numero} est en préparation.${suite}`;
}

/** Relevés de notes délivrés par la Scolarité, étudiant par étudiant. */
export default function RelevesScolaritePage() {
  const [etudiant, setEtudiant] = useState<EtudiantOption | null>(null);
  // Gardée d'un étudiant à l'autre : au guichet, une même année revient souvent.
  const [anneeId, setAnneeId] = useState("");

  return (
    <div>
      <PageHeader
        title="Relevés de notes"
        description="Un relevé annuel s'édite quand tous les résultats de l'année sont publiés et définitifs, pour un étudiant régulier."
      />
      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <Field label="Étudiant" htmlFor="etudiant">
          <EtudiantPicker id="etudiant" value={etudiant} onChange={setEtudiant} />
        </Field>
      </div>
      {etudiant && (
        <RelevesEtudiant key={etudiant.id} etudiant={etudiant} anneeId={anneeId} onAnneeChange={setAnneeId} />
      )}
    </div>
  );
}

/** Délivrance et relevés d'un étudiant — POST /releves-notes, GET /releves-notes?etudiantId=. */
function RelevesEtudiant({
  etudiant,
  anneeId,
  onAnneeChange,
}: {
  etudiant: EtudiantOption;
  anneeId: string;
  onAnneeChange: (anneeId: string) => void;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const [message, setMessage] = useState("");
  const releves = usePaginatedFetch<ReleveNotes>("/releves-notes", {
    token: accessToken,
    limit: 10,
    params: { etudiantId: etudiant.id },
    enabled: !!accessToken,
  });
  // L'API attend un identifiant d'année : la valeur vide du choix vaut l'année active.
  const active = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    limit: 1,
    params: { estActive: "true" },
    enabled: !!accessToken,
  });
  const annee = anneeId || active.data?.[0]?.id;

  async function delivrer(e: FormEvent) {
    e.preventDefault();
    if (!annee || submitting) return;
    setMessage("");
    const releve = await run<DemandeReleve>("/releves-notes", "POST", { etudiantId: etudiant.id, anneeId: annee });
    if (!releve) return;
    setMessage(messageDelivrance(releve));
    releves.setPage(1);
    releves.refetch();
  }

  return (
    <>
      {etudiant.matricule && (
        <Formulaire onSubmit={delivrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Field label="Année universitaire" htmlFor="annee">
                <AnneeSelect
                  id="annee"
                  value={anneeId}
                  onChange={(id) => {
                    onAnneeChange(id);
                    setMessage("");
                    reset();
                  }}
                />
              </Field>
            </div>
            <button type="submit" disabled={submitting || !annee} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Édition en cours…" : "Éditer le relevé"}
            </button>
          </div>
          <p className="mt-2 text-xs text-navy/60">
            L&rsquo;édition attribue un numéro officiel. Des résultats inchangés gardent le relevé existant.
          </p>
          {active.status === "error" && <ErrorState message={active.error} onRetry={active.refetch} />}
        </Formulaire>
      )}
      <div aria-live="polite">{message && <SuccessMessage>{message}</SuccessMessage>}</div>
      {error && <ErrorState message={error} />}

      <ListeReleves
        titre={`Relevés de ${etudiant.primary}`}
        releves={releves}
        consigneEchec="Demandez à l'administrateur de relancer l'édition de ce relevé."
        onActualiser={() => {
          setMessage("");
          releves.refetch();
        }}
      />
    </>
  );
}
