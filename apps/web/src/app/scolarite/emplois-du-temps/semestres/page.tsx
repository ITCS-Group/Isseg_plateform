"use client";

import { useState } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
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
import {
  API_EMPLOIS_DU_TEMPS,
  nomSemestre,
  PAGE_EMPLOIS_SCOLARITE,
  ROLES_SAISIE_EMPLOI,
  type Semestre,
} from "@/components/emploi-du-temps/emploi-du-temps";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

/** Crée un semestre (POST) ou change ses dates (PUT) ; l'API refuse un chevauchement ou une date hors de l'année. */
function SemestreForm({
  semestre,
  onDone,
  onCancel,
}: {
  semestre?: Semestre;
  onDone: (semestre: Semestre) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const annees = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });
  const [choix, setChoix] = useState(semestre?.anneeId ?? "");
  const [numero, setNumero] = useState("1");
  const [dateDebut, setDateDebut] = useState(semestre?.dateDebut ?? "");
  const [dateFin, setDateFin] = useState(semestre?.dateFin ?? "");
  const [erreur, setErreur] = useState("");

  const annee = annees.data?.find((a) => a.id === choix) ?? annees.data?.find((a) => a.estActive);
  const bornes = annee && { min: annee.dateDebut.slice(0, 10), max: annee.dateFin.slice(0, 10) };

  async function enregistrer() {
    if (submitting) return;
    reset();
    const invalide = dateFin <= dateDebut ? "La fin du semestre doit être après son début." : "";
    setErreur(invalide);
    if (invalide || (!semestre && !annee)) return;
    const resultat = semestre
      ? await run<Semestre>(`${API_EMPLOIS_DU_TEMPS}/semestres/${semestre.id}`, "PUT", { dateDebut, dateFin })
      : await run<Semestre>(`${API_EMPLOIS_DU_TEMPS}/semestres`, "POST", {
          anneeId: annee!.id,
          numero: Number(numero),
          dateDebut,
          dateFin,
        });
    if (resultat) onDone(resultat);
  }

  return (
    <Formulaire
      onSubmit={() => void enregistrer()}
      aria-label={semestre ? `Dates : ${nomSemestre(semestre)}` : "Nouveau semestre"}
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4"
    >
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {!semestre && (
          <>
            <Field label="Année universitaire" htmlFor="semestre-annee" required>
              <select
                id="semestre-annee"
                required
                value={annee?.id ?? ""}
                onChange={(e) => setChoix(e.target.value)}
                disabled={!annees.data?.length}
                className={INPUT_CLASS}
              >
                {!annee && <option value="">{annees.status === "loading" ? "Chargement…" : "Choisir une année"}</option>}
                {annees.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.libelle}
                    {a.estActive ? " (active)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Semestre" htmlFor="semestre-numero" required>
              <select
                id="semestre-numero"
                required
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="1">Premier semestre</option>
                <option value="2">Second semestre</option>
              </select>
            </Field>
          </>
        )}
        <Field label="Premier jour de cours" htmlFor="semestre-debut" required>
          <input
            id="semestre-debut"
            type="date"
            required
            {...bornes}
            value={dateDebut}
            onChange={(e) => setDateDebut(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Dernier jour de cours" htmlFor="semestre-fin" required>
          <input
            id="semestre-fin"
            type="date"
            required
            {...bornes}
            value={dateFin}
            onChange={(e) => setDateFin(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      {annees.status === "error" && <ErrorState message={annees.error} onRetry={annees.refetch} />}
      <FormFooter
        validationError={erreur}
        apiError={error}
        submitting={submitting}
        submitLabel={semestre ? "Enregistrer les dates" : "Créer le semestre"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}

/** Dates des semestres, communes à toutes les classes — /emplois-du-temps/semestres. */
export default function SemestresPage() {
  const { accessToken, user } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Semestre>(
    `${API_EMPLOIS_DU_TEMPS}/semestres`,
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );
  /** « nouveau », ou l'identifiant du semestre modifié. */
  const [edition, setEdition] = useState("");
  const [message, setMessage] = useState("");
  const peutSaisir = !!user?.roles.some((r) => ROLES_SAISIE_EMPLOI.includes(r));

  function ouvrir(cible: string) {
    setMessage("");
    setEdition(cible);
  }

  function enregistre(s: Semestre) {
    setEdition("");
    setMessage(`${nomSemestre(s)} : du ${formatDate(s.dateDebut)} au ${formatDate(s.dateFin)}.`);
    refetch();
  }

  return (
    <div>
      <BackLink href={PAGE_EMPLOIS_SCOLARITE} label="Emplois du temps" />
      <PageHeader
        title="Dates des semestres"
        description="Communes à toutes les classes : les cours de la semaine type ont lieu entre ces deux dates."
        action={
          peutSaisir && edition !== "nouveau" ? (
            <button type="button" onClick={() => ouvrir("nouveau")} className={`${PRIMARY_BUTTON_CLASS} w-full sm:w-auto`}>
              Nouveau semestre
            </button>
          ) : undefined
        }
      />
      <div aria-live="polite">{message && <SuccessMessage>{message}</SuccessMessage>}</div>
      {edition === "nouveau" && <SemestreForm onDone={enregistre} onCancel={() => setEdition("")} />}

      {status === "loading" && <LoadingState label="Chargement des semestres…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun semestre défini pour le moment." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((s) => (
              <li key={s.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-navy">
                      {nomSemestre(s)}
                      {s.anneeActive && (
                        <StatusBadge label="Année active" className="bg-status-green/10 text-status-green" />
                      )}
                    </p>
                    <p className="mt-0.5 text-sm text-navy/70">
                      Du {formatDate(s.dateDebut)} au {formatDate(s.dateFin)}
                    </p>
                  </div>
                  {peutSaisir && edition !== s.id && (
                    <button
                      type="button"
                      onClick={() => ouvrir(s.id)}
                      aria-label={`Changer les dates : ${nomSemestre(s)}`}
                      className={SECONDARY_BUTTON_CLASS}
                    >
                      Changer les dates
                    </button>
                  )}
                </div>
                {edition === s.id && <SemestreForm semestre={s} onDone={enregistre} onCancel={() => setEdition("")} />}
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="semestre(s)" />}
        </>
      )}
    </div>
  );
}
