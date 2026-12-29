"use client";

import { useState } from "react";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { useAuthStore } from "@/lib/auth";
import type { CoupureCourant } from "@/lib/types/energie";
import { useCleEnvoi } from "@/lib/useCleEnvoi";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { CoupureForm, type ContenuCoupure } from "../_components/CoupureForm";
import { SelectGroupe } from "../_components/SelectGroupe";
import {
  API_COUPURES,
  debutDuJour,
  finDuJour,
  formatDuree,
  messageEcriture,
  MOTIF_ENERGIE_MAX,
  saisitEnergie,
} from "../_lib/energie";

function etatCoupure(c: CoupureCourant) {
  if (c.annuleeLe) return { label: "Annulée", className: "bg-navy/5 text-status-neutral" };
  return c.fin
    ? { label: "Terminée", className: "bg-status-green/10 text-status-green" }
    : { label: "En cours", className: "bg-status-orange/10 text-status-orange" };
}

/** Journal des coupures de courant — GET /coupures-courant (paginé, plus récentes d'abord). */
export default function CoupuresPage() {
  const { accessToken, user } = useAuthStore();
  const saisit = saisitEnergie(user?.roles ?? []);
  const { submitting, error: refus, run, reset } = useSubmit();
  const envoi = useCleEnvoi();
  const [filtres, setFiltres] = useState({ etat: "", du: "", au: "", groupeId: "" });
  const [action, setAction] = useState<{ type: "declarer" | "terminer" | "annuler"; id?: string } | null>(null);
  const [succes, setSucces] = useState("");

  const params: Record<string, string> = {};
  if (filtres.etat === "enCours") params.enCours = "true";
  if (filtres.etat === "toutes") params.inclureAnnulees = "true";
  if (filtres.du) params.du = debutDuJour(filtres.du);
  if (filtres.au) params.au = finDuJour(filtres.au);
  if (filtres.groupeId) params.groupeId = filtres.groupeId;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CoupureCourant>(API_COUPURES, {
    token: accessToken,
    limit: 20,
    params,
    enabled: !!accessToken,
  });

  /** Tout changement de filtre revient à la première page. */
  function filtrer(champ: keyof typeof filtres, valeur: string) {
    setFiltres({ ...filtres, [champ]: valeur });
    setPage(1);
  }

  function ouvrir(suivante: typeof action) {
    reset();
    setSucces("");
    setAction(suivante);
  }

  function actualiser() {
    reset();
    refetch();
  }

  async function envoyer(route: string, corps: object, fait: string) {
    const r = await run<CoupureCourant>(route, "POST", corps);
    if (!r) return;
    envoi.oublier();
    ouvrir(null);
    setSucces(fait);
    refetch();
  }

  const surLigne = (c: CoupureCourant, type: "terminer" | "annuler") => action?.type === type && action.id === c.id;

  return (
    <div>
      <PageHeader
        title="Coupures de courant"
        description="Une coupure concerne tout le site. Notez son début, puis le retour du courant."
        action={
          saisit && action?.type !== "declarer" ? (
            <button type="button" onClick={() => ouvrir({ type: "declarer" })} className={PRIMARY_BUTTON_CLASS}>
              Déclarer une coupure
            </button>
          ) : undefined
        }
      />
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {action?.type === "declarer" && (
        <CoupureForm
          submitting={submitting}
          apiError={messageEcriture(refus, envoi.protege())}
          onSubmit={(contenu: ContenuCoupure) =>
            envoyer(API_COUPURES, { ...contenu, cleIdempotence: envoi.clePour(contenu) }, "Coupure enregistrée.")
          }
          onCancel={() => ouvrir(null)}
        />
      )}

      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:grid-cols-2">
        <Field label="Afficher" htmlFor="filtre-etat">
          <select
            id="filtre-etat"
            value={filtres.etat}
            onChange={(e) => filtrer("etat", e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">Toutes les coupures</option>
            <option value="enCours">En cours</option>
            <option value="toutes">Avec les coupures annulées</option>
          </select>
        </Field>
        <SelectGroupe
          id="filtre-groupe"
          label="Groupe électrogène"
          vide="Tous"
          value={filtres.groupeId}
          onChange={(id) => filtrer("groupeId", id)}
        />
        <Field label="Commencées à partir du" htmlFor="filtre-du">
          <input
            id="filtre-du"
            type="date"
            max={filtres.au || undefined}
            value={filtres.du}
            onChange={(e) => filtrer("du", e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Jusqu'au" htmlFor="filtre-au">
          <input
            id="filtre-au"
            type="date"
            min={filtres.du || undefined}
            value={filtres.au}
            onChange={(e) => filtrer("au", e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des coupures…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={Object.values(filtres).some(Boolean) ? "Aucune coupure ne correspond." : "Aucune coupure enregistrée."}
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((c) => (
              <li key={c.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-navy">
                      {formatDateTime(c.debut)}
                      {c.dureeMinutes !== null && `, ${formatDuree(c.dureeMinutes)}`}
                    </p>
                    <p className="mt-1 break-words text-sm text-navy/70">
                      {c.fin ? `Courant revenu le ${formatDateTime(c.fin)}. ` : ""}
                      {c.groupe
                        ? `${c.groupe.code} ${c.groupeDemarre ? "a démarré" : "n'a pas démarré"}.`
                        : "Aucun groupe concerné."}
                    </p>
                    {c.observations && (
                      <p className="mt-1 whitespace-pre-line break-words text-sm text-navy/70">{c.observations}</p>
                    )}
                    {c.annuleeLe && (
                      <p className="mt-1 break-words text-sm text-status-red">
                        Annulée le {formatDateTime(c.annuleeLe)} : {c.motifAnnulation}
                      </p>
                    )}
                  </div>
                  <StatusBadge {...etatCoupure(c)} />
                </div>
                {saisit && !c.annuleeLe && action?.id !== c.id && (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    {!c.fin && (
                      <button
                        type="button"
                        onClick={() => ouvrir({ type: "terminer", id: c.id })}
                        disabled={submitting}
                        className={PRIMARY_BUTTON_CLASS}
                      >
                        Le courant est revenu
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => ouvrir({ type: "annuler", id: c.id })}
                      disabled={submitting}
                      aria-label={`Annuler la coupure du ${formatDateTime(c.debut)}`}
                      className={SECONDARY_BUTTON_CLASS}
                    >
                      Annuler
                    </button>
                  </div>
                )}
                {surLigne(c, "terminer") && (
                  <CoupureForm
                    enCours={c}
                    submitting={submitting}
                    apiError=""
                    onSubmit={(contenu) =>
                      envoyer(`${API_COUPURES}/${c.id}/fin`, { version: c.version, ...contenu }, "Retour du courant enregistré.")
                    }
                    onCancel={() => ouvrir(null)}
                  />
                )}
                {surLigne(c, "annuler") && (
                  <MotifForm
                    id="motif-coupure"
                    label="Pourquoi annuler cette coupure ?"
                    hint="Elle ne comptera plus dans les bilans."
                    max={MOTIF_ENERGIE_MAX}
                    submitLabel="Confirmer l'annulation"
                    cancelLabel="Revenir"
                    pending={submitting}
                    error=""
                    onSubmit={(motif) =>
                      envoyer(`${API_COUPURES}/${c.id}/annulation`, { version: c.version, motif }, "Coupure annulée.")
                    }
                    onCancel={() => ouvrir(null)}
                  />
                )}
                {action?.id === c.id && (
                  <ErreurAction
                    message={refus}
                    onRefresh={actualiser}
                    refreshing={false}
                    label="Actualiser les coupures"
                  />
                )}
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="coupure(s)" />}
        </>
      )}
    </div>
  );
}
