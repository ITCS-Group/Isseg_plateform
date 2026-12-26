"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { Personnel } from "@/lib/types/personnel";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Exigence } from "@/components/formulaire/Formulaire";

export type PersonneChoisie = Pick<Personnel, "id" | "nom" | "prenom">;

const LIMITE = 10;

function Resultats({ q, onChoix }: { q: string; onChoix: (p: Personnel) => void }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, refetch } = usePaginatedFetch<Personnel>("/personnels", {
    token: accessToken,
    limit: LIMITE,
    params: { q, actif: "true" },
    enabled: !!accessToken,
  });
  if (status === "loading") return <LoadingState label="Recherche…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Personne en activité ne correspond. Essayez le nom seul." />;
  return (
    <>
      <ul className="mt-2 divide-y divide-navy/10 rounded-lg border border-navy/10 bg-white">
        {data.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onChoix(p)}
              className="w-full px-3 py-2 text-left text-sm hover:bg-page"
            >
              <span className="block break-words font-medium text-navy">
                {p.prenom} {p.nom}
              </span>
              <span className="block break-words text-xs text-navy/60">
                {[p.poste, p.departement?.nom, p.matricule].filter(Boolean).join(" · ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {meta && meta.total > LIMITE && (
        <p className="mt-1 text-xs text-navy/60">
          {LIMITE} résultats affichés sur {meta.total}. Précisez la recherche.
        </p>
      )}
    </>
  );
}

/**
 * Choix d'une personne en activité — GET /personnels. S'emploie dans un
 * formulaire : la recherche a son propre bouton et ne l'envoie jamais.
 */
export function ChoixPersonnel({
  id,
  label,
  value,
  onChange,
  disabled,
  required = false,
}: {
  id: string;
  label: string;
  value: PersonneChoisie | null;
  onChange: (personne: PersonneChoisie | null) => void;
  disabled: boolean;
  /** Le formulaire ne part pas tant que personne n'est choisi. */
  required?: boolean;
}) {
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  if (value) {
    return (
      <div className="min-w-0">
        <p className="text-sm font-medium text-navy">{label}</p>
        <div className="mt-1 flex items-center justify-between gap-3 rounded-lg border border-navy/20 bg-white px-3 py-2">
          <p className="min-w-0 break-words text-sm text-navy">
            {value.prenom} {value.nom}
          </p>
          <button
            type="button"
            onClick={() => onChange(null)}
            disabled={disabled}
            className="flex-shrink-0 text-sm font-medium text-navy underline underline-offset-2 disabled:opacity-40"
          >
            Changer
          </button>
        </div>
      </div>
    );
  }

  const chercher = () => setQ(saisie.trim());
  return (
    <div className="min-w-0">
      <Exigence pour={id} manque={required} message="Cherchez la personne, puis choisissez-la dans la liste." />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <Field label={label} htmlFor={id} required={required}>
            <input
              id={id}
              type="search"
              maxLength={100}
              autoComplete="off"
              placeholder="Nom, prénom ou matricule"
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
          disabled={disabled || !saisie.trim()}
          className={`${SECONDARY_BUTTON_CLASS} sm:mt-6`}
        >
          <Search size={16} strokeWidth={1.75} aria-hidden="true" />
          Chercher
        </button>
      </div>
      {/* `key` : chaque recherche repart de la première page. */}
      {q && <Resultats key={q} q={q} onChoix={onChange} />}
    </div>
  );
}
