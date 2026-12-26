"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { PieceReferentiel, TypeDossier } from "@/lib/types/inscriptions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { PieceRequiseCarte } from "../_components/PieceRequiseCarte";
import { PieceRequiseForm } from "../_components/PieceRequiseForm";
import { TYPE_DOSSIER_LABELS, TYPES_DOSSIER } from "../_lib/inscriptions";
import { API_PIECES_REQUISES, ORDRE_MAX, type ContenuPiece } from "../_lib/pieces-requises";

/** Ajout d'une pièce — POST /pieces-requises. Son code unique empêche un doublon après une réponse perdue. */
function NouvellePiece({
  typeDossier,
  ordrePropose,
  onDone,
  onCancel,
}: {
  typeDossier: TypeDossier;
  ordrePropose: number;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();

  async function ajouter(contenu: Partial<ContenuPiece>, creation: { code: string; filiereId: string | null }) {
    const renseignes = Object.entries({ typeDossier, ...creation, ...contenu }).filter(([, v]) => v !== null);
    if (await run(API_PIECES_REQUISES, "POST", Object.fromEntries(renseignes))) {
      onDone(`Pièce « ${contenu.libelle} » ajoutée : elle est demandée dès maintenant dans les dossiers.`);
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-nouvelle">
      <h2 id="titre-nouvelle" className="text-base font-semibold text-navy">
        Nouvelle pièce : {TYPE_DOSSIER_LABELS[typeDossier].toLowerCase()}
      </h2>
      <PieceRequiseForm
        ordrePropose={ordrePropose}
        submitLabel="Ajouter la pièce"
        pending={submitting}
        onSubmit={ajouter}
        onCancel={onCancel}
      />
      {error && <ErrorState message={error} />}
    </section>
  );
}

/** Pièces à fournir selon le type de dossier — GET /pieces-requises (paginé). */
export default function PiecesRequisesPage() {
  const { accessToken } = useAuthStore();
  const [typeDossier, setTypeDossier] = useState<TypeDossier>("INSCRIPTION");
  const [actif, setActif] = useState("true");
  const [creation, setCreation] = useState(false);
  const [succes, setSucces] = useState("");

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<PieceReferentiel>(API_PIECES_REQUISES, {
    token: accessToken,
    limit: 50,
    params: { typeDossier, actif },
    enabled: !!accessToken,
  });

  function termine(message: string) {
    setSucces(message);
    refetch();
  }

  // Pendant un changement de filtre (ou s'il échoue), la réponse précédente n'est pas celle demandée.
  const pieces = data?.filter((p) => p.typeDossier === typeDossier && String(p.actif) === actif) ?? [];
  // À la suite de la dernière pièce affichée, avec un intervalle pour en intercaler une autre.
  const ordrePropose = Math.min((pieces[pieces.length - 1]?.ordre ?? 0) + 10, ORDRE_MAX);

  return (
    <div>
      <PageHeader
        title="Pièces à fournir"
        description="Pièces demandées dans un dossier d'inscription ou de réinscription."
        action={
          !creation &&
          actif === "true" && (
            <button
              type="button"
              onClick={() => {
                setSucces("");
                setCreation(true);
              }}
              // Sans la liste, le rang proposé tomberait en tête.
              disabled={status === "loading"}
              className={PRIMARY_BUTTON_CLASS}
            >
              Nouvelle pièce
            </button>
          )
        }
      />
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>

      <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-2">
        <Field
          label="Type de dossier"
          htmlFor="filtre-type"
          hint={creation ? "Terminez ou quittez la saisie pour en changer." : undefined}
        >
          <select
            id="filtre-type"
            value={typeDossier}
            onChange={(e) => {
              setSucces("");
              setTypeDossier(e.target.value as TypeDossier);
              setPage(1);
            }}
            disabled={creation}
            className={INPUT_CLASS}
          >
            {TYPES_DOSSIER.map((t) => (
              <option key={t} value={t}>
                {TYPE_DOSSIER_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Pièces" htmlFor="filtre-actif">
          <select
            id="filtre-actif"
            value={actif}
            onChange={(e) => {
              setSucces("");
              setActif(e.target.value);
              setPage(1);
            }}
            disabled={creation}
            className={INPUT_CLASS}
          >
            <option value="true">Demandées</option>
            <option value="false">Plus demandées</option>
          </select>
        </Field>
      </div>

      {creation && (
        <NouvellePiece
          typeDossier={typeDossier}
          ordrePropose={ordrePropose}
          onDone={(message) => {
            setCreation(false);
            termine(message);
          }}
          onCancel={() => {
            setCreation(false);
            // Après une réponse perdue, la pièce existe peut-être déjà.
            refetch();
          }}
        />
      )}

      {/* La liste reste en place pendant une actualisation : une saisie ouverte n'est pas perdue. */}
      {status === "loading" && pieces.length === 0 && <LoadingState label="Chargement des pièces…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            actif === "true"
              ? "Aucune pièce n'est demandée : ces dossiers sont acceptés sans contrôle des pièces."
              : "Aucune pièce retirée."
          }
        />
      )}
      {pieces.length > 0 && (
        <>
          <ul className="mt-4 space-y-3" aria-busy={status === "loading"}>
            {pieces.map((p) => (
              <PieceRequiseCarte key={p.id} piece={p} onDone={termine} />
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="pièce(s)" />}
        </>
      )}
    </div>
  );
}
