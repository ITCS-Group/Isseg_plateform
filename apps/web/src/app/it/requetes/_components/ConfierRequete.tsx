"use client";

import { useState, type FormEvent } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { SOUS_SERVICE_LABELS } from "@/app/assistance/_lib/assistance";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import type { RequeteResponseDto, TechnicienDisponible } from "@/lib/types/support-it";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

const enCours = (n: number) =>
  n === 0 ? "aucune requête en cours" : `${n} requête${n > 1 ? "s" : ""} en cours`;

/** Choix du technicien d'une requête — PATCH /requetes/:id/confier (responsable IT, administrateur). */
export function ConfierRequete({
  requete,
  onConfiee,
}: {
  requete: RequeteResponseDto;
  onConfiee: (maj: RequeteResponseDto) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const actuel = requete.technicien;

  if (!ouvert) {
    return (
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
      >
        {actuel ? "Changer de technicien" : "Confier à un technicien"}
      </button>
    );
  }
  return (
    <Choix
      requete={requete}
      onConfiee={(maj) => {
        setOuvert(false);
        onConfiee(maj);
      }}
      onCancel={() => setOuvert(false)}
    />
  );
}

function Choix({
  requete,
  onConfiee,
  onCancel,
}: {
  requete: RequeteResponseDto;
  onConfiee: (maj: RequeteResponseDto) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const chemin = `/requetes/${encodeURIComponent(requete.id)}`;
  const techniciens = usePaginatedFetch<TechnicienDisponible>(`${chemin}/techniciens`, {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });
  const { submitting, error, run, reset } = useSubmit();
  const [choisi, setChoisi] = useState(requete.technicien?.id ?? "");
  const service = SOUS_SERVICE_LABELS[requete.sousServiceCible];

  async function confier(e: FormEvent) {
    e.preventDefault();
    if (!choisi) return;
    if (choisi === requete.technicien?.id) return onCancel();
    const maj = await run<RequeteResponseDto>(`${chemin}/confier`, "PATCH", { technicienId: choisi });
    if (maj) onConfiee(maj);
  }

  return (
    <Formulaire
      onSubmit={(e: FormEvent) => void confier(e)}
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <fieldset disabled={submitting}>
        <legend className="text-base font-semibold text-navy">Technicien chargé de la requête</legend>
        <p className="mt-1 text-sm text-navy/60">
          La personne choisie est prévenue. Les autres techniciens du sous-service {service} peuvent toujours
          intervenir.
        </p>
        {techniciens.status === "loading" && <LoadingState label="Chargement des techniciens…" />}
        {techniciens.status === "error" && (
          <ErrorState message={techniciens.error} onRetry={techniciens.refetch} />
        )}
        {techniciens.status === "ready" && techniciens.data?.length === 0 && (
          <p className="mt-3 text-sm text-navy">
            Aucun technicien n&apos;est rattaché au sous-service {service}. Les ressources humaines font ce
            rattachement sur la fiche de la personne, rubrique « Support informatique ».
          </p>
        )}
        {techniciens.status === "ready" && !!techniciens.data?.length && (
          <>
            <ul className="mt-3 divide-y divide-navy/10">
              {techniciens.data.map((t) => (
                <li key={t.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2">
                    <input
                      type="radio"
                      name="technicien"
                      value={t.id}
                      checked={choisi === t.id}
                      onChange={() => {
                        reset();
                        setChoisi(t.id);
                      }}
                      className="h-4 w-4 flex-shrink-0 accent-navy"
                    />
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-medium text-navy">
                        {t.prenom} {t.nom}
                      </span>
                      <span className="block text-xs text-navy/60">{enCours(t.requetesEnCours)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {techniciens.meta && techniciens.meta.totalPages > 1 && (
              <PaginationBar
                meta={techniciens.meta}
                onPageChange={techniciens.setPage}
                itemLabel="technicien(s)"
              />
            )}
          </>
        )}
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {!!techniciens.data?.length && (
          <button
            type="submit"
            disabled={submitting || !choisi}
            className={`${PRIMARY_BUTTON_CLASS} w-full sm:w-auto`}
          >
            {submitting ? "Enregistrement…" : "Confier la requête"}
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
        >
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}
