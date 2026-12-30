"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { ClasseDuCours, DetailCours } from "@/lib/types/cours";
import type { ClasseResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { MoodleDeLaClasse } from "@/components/moodle/LienMoodle";
import { ROLES_RATTACHEMENT } from "./cours";

/**
 * Classes qui suivent le cours — GET/POST/DELETE /cours-classes. L'API ne montre
 * à un chef de département que les classes de ses filières.
 */
export function ClassesDuCours({ cours }: { cours: DetailCours }) {
  const { user, accessToken } = useAuthStore();
  const rattache = cours.statutValidation === "APPROUVE" && ROLES_RATTACHEMENT.some((r) => user?.roles.includes(r));
  const retire = !!user?.roles.includes("ADMIN");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ClasseDuCours>("/cours-classes", {
    token: accessToken,
    params: { coursId: cours.id },
    enabled: !!accessToken,
  });
  const { submitting, error: refus, run, reset } = useSubmit();
  const [classe, setClasse] = useState<PickerOption | null>(null);
  const [aRetirer, setARetirer] = useState<ClasseDuCours | null>(null);
  const [moodle, setMoodle] = useState("");
  const [message, setMessage] = useState("");

  function terminer(texte: string) {
    setClasse(null);
    setARetirer(null);
    setMessage(texte);
    setPage(1);
    refetch();
  }

  async function ajouter() {
    if (!classe) return;
    setMessage("");
    const cree = await run<ClasseDuCours>("/cours-classes", "POST", { coursId: cours.id, classeId: classe.id });
    if (cree) terminer(`Le cours est donné à la classe ${cree.classeLibelle}.`);
  }

  async function retirer(c: ClasseDuCours) {
    // 204 : la réponse est vide ; seul `null` signale un refus.
    const suite = await run<void>(`/cours-classes/${c.id}`, "DELETE");
    if (suite !== null) terminer(`Le cours n'est plus donné à la classe ${c.classeLibelle}.`);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-classes">
      <h2 id="titre-classes" className="text-base font-semibold text-navy">
        Classes
      </h2>
      {message && <SuccessMessage>{message}</SuccessMessage>}
      {status === "loading" && <LoadingState label="Chargement des classes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && (
        <p className="mt-1 text-sm text-navy/60">
          {cours.nombreClasses > 0 && !message
            ? "Ce cours n'est donné à aucune classe de votre périmètre."
            : "Ce cours n'est encore donné à aucune classe. S'il doit être suivi dans Moodle, il y sera créé quand la DGA Études ou l'administrateur l'aura donné à une classe."}
        </p>
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-3 divide-y divide-navy/10">
            {data.map((c) => (
              <li key={c.id} className="py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium text-navy">{c.classeLibelle}</span>
                    <span className="block break-words text-xs text-navy/60">
                      {c.classeNiveau} · {c.classeCode}
                    </span>
                  </span>
                  <span className="flex flex-shrink-0 flex-col gap-2 sm:flex-row">
                    {cours.statutValidation === "APPROUVE" && (
                      <button
                        type="button"
                        onClick={() => setMoodle(moodle === c.id ? "" : c.id)}
                        aria-expanded={moodle === c.id}
                        aria-label={`Moodle, classe ${c.classeLibelle}`}
                        className={SECONDARY_BUTTON_CLASS}
                      >
                        Moodle
                      </button>
                    )}
                    {retire && aRetirer?.id !== c.id && (
                      <button
                        type="button"
                        onClick={() => {
                          reset();
                          setMessage("");
                          setARetirer(c);
                        }}
                        disabled={submitting}
                        aria-label={`Retirer le cours à la classe ${c.classeLibelle}`}
                        className={SECONDARY_BUTTON_CLASS}
                      >
                        Retirer
                      </button>
                    )}
                  </span>
                </div>
                {moodle === c.id && <MoodleDeLaClasse coursClasseId={c.id} />}
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="classe(s)" />}
        </>
      )}

      {aRetirer && (
        <ConfirmPanel
          id="retrait"
          tone="danger"
          title={`Retirer le cours à la classe ${aRetirer.classeLibelle} ?`}
          confirmLabel="Confirmer le retrait"
          pendingLabel="Retrait…"
          pending={submitting}
          onConfirm={() => void retirer(aRetirer)}
          onCancel={() => setARetirer(null)}
        >
          C&apos;est possible tant qu&apos;aucune épreuve n&apos;a été ajoutée pour cette classe.
        </ConfirmPanel>
      )}

      {rattache && !aRetirer && (
        <div className="mt-4 border-t border-navy/10 pt-4">
          <Field label="Donner ce cours à une classe" htmlFor="classe">
            <EntityPicker<ClasseResponseDto>
              id="classe"
              path="/classes"
              value={classe}
              onChange={(c) => {
                reset();
                setClasse(c);
              }}
              toOption={(c) => ({ id: c.id, primary: c.codeClasse, secondary: c.libelle })}
              emptyLabel="Aucune classe choisie"
              searchLabel="Rechercher une classe par code ou par libellé"
              itemLabel="classe(s)"
              noItemsLabel="Aucune classe enregistrée."
              disabled={submitting}
            />
          </Field>
          <button
            type="button"
            onClick={() => void ajouter()}
            disabled={!classe || submitting}
            className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            {submitting ? "Enregistrement…" : "Donner le cours à la classe"}
          </button>
        </div>
      )}
      {refus && <ErrorState message={refus} />}
    </section>
  );
}
