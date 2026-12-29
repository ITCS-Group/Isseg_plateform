"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { DestinatairePossible } from "@/lib/types/messagerie";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_MESSAGES, DESTINATAIRES_MAX } from "../_lib/messages";

const LIMITE = 10;

function Resultats({
  q,
  choisis,
  onChoix,
}: {
  q: string;
  choisis: DestinatairePossible[];
  onChoix: (p: DestinatairePossible) => void;
}) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, refetch } = usePaginatedFetch<DestinatairePossible>(
    `${API_MESSAGES}/destinataires`,
    { token: accessToken, limit: LIMITE, params: { q }, enabled: !!accessToken },
  );
  if (status === "loading") return <LoadingState label="Recherche…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Aucun collègue ne correspond. Essayez un seul mot, avec ses accents." />;
  return (
    <>
      <ul id="resultats" className="mt-2 divide-y divide-navy/10 rounded-lg border border-navy/10 bg-white">
        {data.map((p) => {
          const deja = choisis.some((c) => c.id === p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onChoix(p)}
                disabled={deja}
                className="w-full px-3 py-2 text-left text-sm hover:bg-page disabled:opacity-50"
              >
                <span className="block break-words font-medium text-navy">
                  {p.prenom} {p.nom}
                </span>
                <span className="block break-words text-xs text-navy/60">
                  {[p.poste, p.departement].filter(Boolean).join(" · ")}
                  {deja && " · déjà ajouté"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {meta && meta.total > LIMITE && (
        <p className="mt-1 text-xs text-navy/60">
          {LIMITE} résultats affichés sur {meta.total}. Précisez la recherche.
        </p>
      )}
    </>
  );
}

/** Choix des collègues à qui écrire. La recherche a son propre bouton et n'envoie jamais le message. */
export function Destinataires({
  value,
  onChange,
  disabled,
}: {
  value: DestinatairePossible[];
  onChange: (destinataires: DestinatairePossible[]) => void;
  disabled: boolean;
}) {
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const chercher = () => saisie.trim().length >= 2 && setQ(saisie.trim());
  const complet = value.length >= DESTINATAIRES_MAX;

  return (
    <div className="min-w-0">
      {value.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2" aria-label="Destinataires choisis">
          {value.map((d) => (
            <li key={d.id} className="flex min-w-0 items-center gap-1 rounded-full bg-navy/5 py-1 pl-3 pr-1 text-sm text-navy">
              <span className="min-w-0 break-words">
                {d.prenom} {d.nom}
              </span>
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x.id !== d.id))}
                disabled={disabled}
                aria-label={`Retirer ${d.prenom} ${d.nom}`}
                className="flex-shrink-0 rounded-full p-1.5 hover:bg-navy/10"
              >
                <X size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {complet ? (
        <p className="text-sm text-navy/70">{DESTINATAIRES_MAX} destinataires au plus par message.</p>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <Field label={value.length > 0 ? "Ajouter un destinataire" : "Destinataire"} htmlFor="destinataire" required={value.length === 0}>
                <input
                  id="destinataire"
                  type="search"
                  maxLength={100}
                  autoComplete="off"
                  placeholder="Nom, fonction ou département"
                  value={saisie}
                  disabled={disabled}
                  onChange={(e) => setSaisie(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    chercher();
                  }}
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
            <button
              type="button"
              onClick={chercher}
              disabled={disabled || saisie.trim().length < 2}
              className={SECONDARY_BUTTON_CLASS}
            >
              <Search size={16} strokeWidth={1.75} aria-hidden="true" />
              Chercher
            </button>
          </div>
          {/* `key` : chaque recherche repart de la première page. */}
          {q && (
            <Resultats
              key={q}
              q={q}
              choisis={value}
              onChoix={(p) => {
                onChange([...value, p]);
                setSaisie("");
                setQ("");
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
