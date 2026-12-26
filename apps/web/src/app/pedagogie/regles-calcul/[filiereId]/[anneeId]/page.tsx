"use client";

import { useState } from "react";
import { FicheHeader } from "@/app/admin/referentiels/_components/FicheHeader";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage, useResource } from "@/app/bibliotheque/_lib/useResource";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto, FiliereResponseDto } from "@/lib/types/referentiels";
import type { ReglesCalcul, ReglesCalculBody } from "@/lib/types/regles-calcul";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ReglesForm } from "../../../_components/ReglesForm";
import { ResumeRegles } from "../../../_components/ResumeRegles";
import { PAGE_REGLES } from "../../../_lib/regles-calcul";

const API = "/parametres-calcul-resultats";

/** Règles de calcul d'une filière pour une année : lecture, saisie, relecture puis enregistrement. */
export default function ReglesFilierePage({ params }: { params: { filiereId: string; anneeId: string } }) {
  const { accessToken } = useAuthStore();
  const chemin = `${API}/${params.filiereId}/${params.anneeId}`;
  const filiere = useResource<FiliereResponseDto>(`/filieres/${params.filiereId}`, accessToken);
  const annee = useResource<AnneeUniversitaireResponseDto>(`/annees-universitaires/${params.anneeId}`, accessToken);
  const regles = useResource<ReglesCalcul>(chemin, accessToken);
  // L'API répond 404 tant que rien n'est saisi.
  const aSaisir = regles.status === "error" && regles.errorStatus === 404;
  // Les plus récentes de la filière, pour ne pas tout ressaisir chaque année.
  const anciennes = usePaginatedFetch<ReglesCalcul>(API, {
    token: accessToken,
    limit: 1,
    params: { filiereId: params.filiereId },
    enabled: !!accessToken && aSaisir,
  }).data?.[0];

  const [edition, setEdition] = useState(false);
  const [depart, setDepart] = useState<Partial<ReglesCalcul>>({});
  const [relues, setRelues] = useState<ReglesCalculBody | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState("");
  const [message, setMessage] = useState("");

  function ouvrir(valeurs: Partial<ReglesCalcul>) {
    setDepart(valeurs);
    setRelues(null);
    setRefus("");
    setMessage("");
    setEdition(true);
  }

  function fermer() {
    setEdition(false);
    setRelues(null);
    setRefus("");
  }

  async function enregistrer() {
    if (!relues) return;
    setEnvoi(true);
    setRefus("");
    try {
      const version = aSaisir ? undefined : regles.data?.version;
      await apiFetch<ReglesCalcul>(chemin, { method: "PUT", token: accessToken, body: { ...relues, version } });
      fermer();
      setMessage("Règles enregistrées.");
      void regles.reload();
    } catch (e) {
      // Seul conflit possible : les règles ont changé depuis leur lecture (ou la réponse précédente s'est perdue).
      setRefus(
        e instanceof ApiError && e.status === 409
          ? "Des règles ont été enregistrées entre-temps pour cette filière et cette année. Rechargez-les avant de continuer."
          : mutationErrorMessage(e),
      );
    } finally {
      setEnvoi(false);
    }
  }

  const contexte = [filiere, annee].find((r) => r.status !== "ready");
  const existantes = regles.status === "ready" ? regles.data : null;

  return (
    <div>
      <BackLink href={PAGE_REGLES} label="Retour aux filières" />
      {contexte?.status === "loading" && <LoadingState label="Chargement…" />}
      {contexte?.status === "error" && <ErrorState message={contexte.error} onRetry={contexte.reload} />}
      {!contexte && filiere.data && annee.data && (
        <>
          <FicheHeader
            title={`Règles de calcul : ${filiere.data.nom}`}
            subtitle={`Année ${annee.data.libelle}`}
            editing={edition || !existantes}
            onEdit={() => ouvrir(existantes ?? {})}
          />
          {message && <SuccessMessage>{message}</SuccessMessage>}

          {!edition && regles.status === "loading" && <LoadingState label="Chargement des règles…" />}
          {!edition && regles.status === "error" && !aSaisir && (
            <ErrorState message={regles.error} onRetry={regles.reload} />
          )}

          {!edition && existantes && (
            <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
              <ResumeRegles regles={existantes} />
              <p className="mt-4 text-xs text-navy/50">Mises à jour le {formatDateTime(existantes.updatedAt)}.</p>
            </section>
          )}

          {!edition && aSaisir && (
            <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
              <p className="text-sm text-navy">
                Aucune règle n&rsquo;est saisie : les résultats annuels et les relevés de cette filière ne peuvent pas
                être calculés.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={() => ouvrir({})} className={PRIMARY_BUTTON_CLASS}>
                  Saisir les règles
                </button>
                {anciennes && (
                  <button type="button" onClick={() => ouvrir(anciennes)} className={SECONDARY_BUTTON_CLASS}>
                    Partir de celles de {anciennes.anneeLibelle}
                  </button>
                )}
              </div>
            </section>
          )}

          {edition && (
            // Le formulaire reste monté pendant la relecture : rien n'est à ressaisir.
            <div className={relues ? "hidden" : undefined}>
              <ReglesForm initial={depart} onSubmit={setRelues} onCancel={fermer} />
            </div>
          )}

          {relues && (
            <section
              aria-labelledby="titre-relecture"
              className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
            >
              <h2 id="titre-relecture" className="text-base font-semibold text-navy">
                Relisez avant d&rsquo;enregistrer
              </h2>
              <ResumeRegles regles={relues} />
              <p className="mt-4 rounded-xl bg-status-orange/10 p-3 text-sm text-navy">
                {aSaisir
                  ? `Ces règles s'appliqueront à tous les résultats de la filière pour ${annee.data.libelle}.`
                  : `Tous les résultats de la filière pour ${annee.data.libelle} seront recalculés, y compris ceux que les étudiants voient déjà. Les relevés déjà délivrés ne changent pas.`}
              </p>
              {refus && (
                <>
                  <ErrorState message={refus} />
                  <button
                    type="button"
                    onClick={() => {
                      fermer();
                      void regles.reload();
                    }}
                    className="mt-2 text-sm font-medium text-navy underline underline-offset-2"
                  >
                    Abandonner et recharger les règles enregistrées
                  </button>
                </>
              )}
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={enregistrer} disabled={envoi} className={PRIMARY_BUTTON_CLASS}>
                  {envoi ? "Enregistrement…" : "Enregistrer les règles"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRelues(null);
                    setRefus("");
                  }}
                  disabled={envoi}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  Corriger
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
