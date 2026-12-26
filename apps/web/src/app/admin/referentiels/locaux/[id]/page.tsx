"use client";

import { useState } from "react";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { ContenuLocal, Local } from "@/lib/types/locaux";
import { ConfirmPanel } from "../../_components/ConfirmPanel";
import { FicheHeader } from "../../_components/FicheHeader";
import { LocalBadges } from "../../_components/LocalBadges";
import { LocalForm } from "../../_components/LocalForm";
import { API_LOCAUX, TYPE_LOCAL_LABELS } from "../../_lib/locaux";
import { changedFields, formatDateTime, REFERENTIELS_ROUTES } from "../../_lib/referentiels";
import { useEditableResource } from "../../_lib/useEditableResource";
import { useSubmit } from "../../_lib/useSubmit";

/** Fiche d'un local — GET et PATCH /locaux/:id (seuls les champs changés sont envoyés). Pas de suppression. */
export default function LocalFichePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const apiPath = `${API_LOCAUX}/${encodeURIComponent(params.id)}`;
  const { data: local, status, error, reload, replace } = useEditableResource<Local>(apiPath, accessToken);
  const { submitting, error: submitError, run, reset } = useSubmit();
  const [mode, setMode] = useState<"modifier" | "desactiver" | null>(null);
  const [notice, setNotice] = useState("");

  function choisir(suivant: typeof mode) {
    reset();
    setNotice("");
    setMode(suivant);
  }

  async function enregistrer(body: Partial<Local>, fait: string) {
    if (Object.keys(body).length === 0) {
      choisir(null);
      setNotice("Aucune modification à enregistrer.");
      return;
    }
    const updated = await run<Local>(apiPath, "PATCH", body);
    if (!updated) return;
    replace(updated);
    choisir(null);
    setNotice(fait);
  }

  return (
    <div>
      <BackLink href={REFERENTIELS_ROUTES.locaux} label="Retour aux locaux" />
      {status === "loading" && <LoadingState label="Chargement du local…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && local && (
        <>
          <FicheHeader
            title={local.libelle}
            subtitle={`${local.code}, ${local.batiment}`}
            badges={<LocalBadges local={local} />}
            actions={
              mode === null &&
              (local.actif ? (
                <button type="button" onClick={() => choisir("desactiver")} className={SECONDARY_BUTTON_CLASS}>
                  Désactiver
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => enregistrer({ actif: true }, "Local réactivé.")}
                  disabled={submitting}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  {submitting ? "Réactivation…" : "Réactiver"}
                </button>
              ))
            }
            editing={mode === "modifier"}
            onEdit={() => choisir("modifier")}
          />
          <div aria-live="polite">{notice && <SuccessMessage>{notice}</SuccessMessage>}</div>
          {mode === "desactiver" && (
            <ConfirmPanel
              id="desactivation"
              title={`Désactiver le local ${local.code} ?`}
              confirmLabel="Confirmer la désactivation"
              pendingLabel="Désactivation…"
              pending={submitting}
              tone="danger"
              onConfirm={() => enregistrer({ actif: false }, "Local désactivé.")}
              onCancel={() => choisir(null)}
            >
              Il ne pourra plus être choisi pour une demande de travaux. Son historique est gardé, et il peut être
              réactivé.
            </ConfirmPanel>
          )}
          {mode !== "modifier" && submitError && <ErrorState message={submitError} />}

          {mode === "modifier" ? (
            <LocalForm
              initial={local}
              submitLabel="Enregistrer les modifications"
              submitting={submitting}
              apiError={submitError}
              onSubmit={(values) => enregistrer(changedFields<ContenuLocal>(local, values), "Modifications enregistrées.")}
              onCancel={() => choisir(null)}
            />
          ) : (
            <section
              className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
              aria-labelledby="titre-informations"
            >
              <h2 id="titre-informations" className="text-base font-semibold text-navy">
                Informations
              </h2>
              <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <DetailItem label="Type">{TYPE_LOCAL_LABELS[local.type]}</DetailItem>
                <DetailItem label="Nombre de places">{local.capacite ?? "Non précisé"}</DetailItem>
                <DetailItem label="Créé le">{formatDateTime(local.createdAt)}</DetailItem>
                <DetailItem label="Mis à jour le">{formatDateTime(local.updatedAt)}</DetailItem>
              </dl>
            </section>
          )}
        </>
      )}
    </div>
  );
}
