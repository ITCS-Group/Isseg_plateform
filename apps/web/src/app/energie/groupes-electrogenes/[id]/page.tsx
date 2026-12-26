"use client";

import { useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { useAuthStore } from "@/lib/auth";
import type { GroupeElectrogene } from "@/lib/types/energie";
import { Bilan } from "../../_components/Bilan";
import { GroupeForm, type ContenuGroupe } from "../../_components/GroupeForm";
import { Niveau } from "../../_components/Niveau";
import { ReleveForm } from "../../_components/ReleveForm";
import { Releves } from "../../_components/Releves";
import { API_GROUPES, badgeGroupe, formatLitres, gereGroupes, PAGE_GROUPES, saisitEnergie } from "../../_lib/energie";

/** Fiche d'un groupe électrogène ; adresse aussi mise par l'API dans l'alerte de carburant bas. */
export default function GroupeElectrogenePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const {
    data: g,
    status,
    error,
    reload,
    setData,
  } = useResource<GroupeElectrogene>(`${API_GROUPES}/${encodeURIComponent(params.id)}`, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [mode, setMode] = useState<"releve" | "modifier" | "retirer" | null>(null);
  const [succes, setSucces] = useState("");
  // Relit les relevés et le bilan après une écriture.
  const [lecture, setLecture] = useState(0);

  if (!g) {
    return (
      <div>
        <BackLink href={PAGE_GROUPES} label="Retour aux groupes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du groupe…" />
        )}
      </div>
    );
  }

  const roles = user?.roles ?? [];
  const groupe = g;

  function choisir(suivant: typeof mode) {
    reset();
    setSucces("");
    setMode(suivant);
  }

  function terminer(message: string, resultat: GroupeElectrogene) {
    setData(resultat);
    setLecture((n) => n + 1);
    choisir(null);
    setSucces(message);
  }

  function actualiser() {
    reset();
    reload();
    setLecture((n) => n + 1);
  }

  async function modifier(corps: object, fait: string) {
    const r = await run<GroupeElectrogene>(`${API_GROUPES}/${groupe.id}`, "PATCH", { version: groupe.version, ...corps });
    if (r) terminer(fait, r);
  }

  return (
    <div>
      <BackLink href={PAGE_GROUPES} label="Retour aux groupes" />
      <div className="mt-3">
        <PageHeader
          title={g.libelle}
          description={g.local ? `${g.code}, ${g.local.libelle}, ${g.local.batiment}` : g.code}
          action={<StatusBadge {...badgeGroupe(g)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Carburant">
        <Niveau groupe={g} />
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Dernier relevé">{g.dernierReleveLe ? formatDateTime(g.dernierReleveLe) : "Aucun"}</DetailItem>
          <DetailItem label="Alerte en dessous de">
            {formatLitres(g.seuilEffectifLitres)}
            {!g.seuilAlerteLitres && " (seuil commun)"}
          </DetailItem>
        </dl>
        {mode === null && (saisitEnergie(roles) || gereGroupes(roles)) && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {saisitEnergie(roles) && g.actif && (
              <button type="button" onClick={() => choisir("releve")} className={PRIMARY_BUTTON_CLASS}>
                Saisir un relevé
              </button>
            )}
            {gereGroupes(roles) && (
              <>
                <button type="button" onClick={() => choisir("modifier")} className={SECONDARY_BUTTON_CLASS}>
                  Modifier
                </button>
                {g.actif ? (
                  <button type="button" onClick={() => choisir("retirer")} className={SECONDARY_BUTTON_CLASS}>
                    Mettre hors service
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => modifier({ actif: true }, "Groupe remis en service.")}
                    disabled={submitting}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    {submitting ? "Envoi…" : "Remettre en service"}
                  </button>
                )}
              </>
            )}
          </div>
        )}
        {mode === "retirer" && (
          <ConfirmPanel
            id="hors-service"
            title={`Mettre ${g.code} hors service ?`}
            confirmLabel="Confirmer"
            pendingLabel="Envoi…"
            pending={submitting}
            tone="danger"
            onConfirm={() => modifier({ actif: false }, "Groupe mis hors service.")}
            onCancel={() => choisir(null)}
          >
            Plus de relevé ni d&rsquo;alerte pour ce groupe. Son historique est gardé, et il peut être remis en service.
          </ConfirmPanel>
        )}
        {mode !== "modifier" && (
          <ErreurAction
            message={refus}
            onRefresh={actualiser}
            refreshing={status === "loading"}
            label="Actualiser le groupe"
          />
        )}
      </section>

      {mode === "releve" && (
        <ReleveForm
          groupeId={g.id}
          onCancel={() => choisir(null)}
          onDone={(r) =>
            terminer(r.groupe.alerteActive ? "Relevé enregistré. Le carburant est bas." : "Relevé enregistré.", r.groupe)
          }
        />
      )}
      {mode === "modifier" && (
        <>
          <GroupeForm
            initial={g}
            submitLabel="Enregistrer"
            submitting={submitting}
            apiError={refus}
            onSubmit={({ code: _code, ...contenu }: ContenuGroupe) => modifier(contenu, "Groupe modifié.")}
            onCancel={() => choisir(null)}
          />
          {refus && (
            <button
              type="button"
              onClick={actualiser}
              disabled={status === "loading"}
              className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
            >
              Actualiser le groupe
            </button>
          )}
        </>
      )}

      <Releves
        key={`releves-${lecture}`}
        groupeId={g.id}
        peutAnnuler={saisitEnergie(roles)}
        onAnnule={(r) => terminer("Relevé annulé.", r.groupe)}
        onRefresh={actualiser}
      />
      <Bilan key={`bilan-${lecture}`} groupeId={g.id} />
    </div>
  );
}
