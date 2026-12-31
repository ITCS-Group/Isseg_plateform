"use client";

import { useEffect, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { PICKER_PAGE_SIZE } from "../_lib/referentiels";

export interface PickerOption {
  id: string;
  /** Libellé principal (le code). */
  primary: string;
  /** Libellé secondaire (le nom). */
  secondary?: string;
}

interface EntityPickerProps<T> {
  /** Identifiant du bouton d'ouverture, cible du `<label htmlFor>`. */
  id: string;
  /** Route de liste paginée de l'API, ex. `/departements`. Doit accepter `q`. */
  path: string;
  /** Filtres fixes ajoutés à la requête, ex. `{ actif: "true" }`. */
  filtres?: Record<string, string>;
  value: PickerOption | null;
  /** `item` : l'élément choisi, tel que l'API l'a renvoyé ; absent quand la sélection est retirée. */
  onChange: (value: PickerOption | null, item?: T) => void;
  toOption: (item: T) => PickerOption;
  /** Texte affiché quand rien n'est sélectionné. */
  emptyLabel: string;
  searchLabel: string;
  searchPlaceholder?: string;
  /** Libellé au pluriel pour le compteur, ex. "département(s)". */
  itemLabel: string;
  /** Message quand la table est vide, ex. "Aucun département enregistré.". */
  noItemsLabel: string;
  /** Autorise à retirer la sélection (rattachement facultatif, filtre). */
  allowClear?: boolean;
  clearLabel?: string;
  /** Longueur de recherche exigée par l'API ; rien n'est demandé avant. */
  minRecherche?: number;
  disabled?: boolean;
}

/**
 * Sélecteur de rattachement alimenté par l'API : recherche (`q`, avec un
 * délai de saisie) et pagination côté serveur, par pages de
 * PICKER_PAGE_SIZE éléments — jamais de chargement de la table complète.
 * La liste n'est interrogée qu'à l'ouverture du sélecteur.
 *
 * Utilisable dans un `<Formulaire>` : tous les boutons sont `type="button"` et la
 * touche Entrée dans le champ de recherche ne soumet pas le formulaire parent.
 */
export function EntityPicker<T>({
  id,
  path,
  filtres,
  value,
  onChange,
  toOption,
  emptyLabel,
  searchLabel,
  searchPlaceholder = "Code ou nom…",
  itemLabel,
  noItemsLabel,
  allowClear = false,
  clearLabel = "Retirer",
  minRecherche = 0,
  disabled = false,
}: EntityPickerProps<T>) {
  const { accessToken } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");

  const tropCourt = q.length < minRecherche;
  const params: Record<string, string> = { ...filtres };
  if (q) params.q = q;

  const { data, meta, status, error, page, setPage, refetch } = usePaginatedFetch<T>(path, {
    token: accessToken,
    limit: PICKER_PAGE_SIZE,
    params,
    enabled: open && !!accessToken && !tropCourt,
  });

  // Délai de saisie : une requête par pause de frappe, pas une par caractère.
  useEffect(() => {
    const handle = setTimeout(() => {
      const next = draft.trim();
      if (next !== q) {
        setQ(next);
        setPage(1);
      }
    }, 350);
    return () => clearTimeout(handle);
  }, [draft, q, setPage]);

  function select(option: PickerOption, item: T) {
    onChange(option, item);
    setOpen(false);
  }

  const totalPages = meta ? Math.max(1, meta.totalPages) : 1;
  const listId = `${id}-options`;

  return (
    <div className="mt-1 min-w-0">
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-navy/20 bg-white p-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 px-1 text-sm">
          {value ? (
            <p className="truncate text-navy">
              <span className="font-medium">{value.primary}</span>
              {value.secondary && <span className="text-navy/60"> — {value.secondary}</span>}
            </p>
          ) : (
            <p className="truncate text-navy/50">{emptyLabel}</p>
          )}
        </div>
        <div className="flex flex-shrink-0 gap-2">
          <button
            id={id}
            type="button"
            onClick={() => setOpen((v) => !v)}
            disabled={disabled}
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            className={`${SECONDARY_BUTTON_CLASS} flex-1 px-3 py-1.5 sm:flex-none`}
          >
            {open ? "Fermer" : value ? "Changer" : "Choisir"}
          </button>
          {allowClear && value && (
            <button
              type="button"
              onClick={() => onChange(null)}
              disabled={disabled}
              className={`${SECONDARY_BUTTON_CLASS} flex-1 px-3 py-1.5 sm:flex-none`}
            >
              <X size={14} strokeWidth={2} />
              {clearLabel}
            </button>
          )}
        </div>
      </div>

      {open && (
        <div id={listId} className="mt-2 rounded-lg border border-navy/10 bg-page p-2">
          <div className="relative">
            <Search
              size={16}
              strokeWidth={1.75}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy/40"
              aria-hidden="true"
            />
            <input
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              aria-label={searchLabel}
              placeholder={searchPlaceholder}
              className={`${INPUT_CLASS} mt-0 pl-9`}
              autoFocus
            />
          </div>

          {tropCourt && (
            <p className="px-1 py-3 text-sm text-navy/60">Tapez au moins {minRecherche} lettres.</p>
          )}

          {!tropCourt && status === "loading" && (
            <p className="px-1 py-3 text-sm text-navy/50" role="status" aria-live="polite">
              Chargement…
            </p>
          )}

          {!tropCourt && status === "error" && (
            <div className="flex flex-col gap-2 px-1 py-3 text-sm text-status-red sm:flex-row sm:items-center sm:justify-between" role="alert">
              <p className="min-w-0 break-words">{error || "Une erreur est survenue."}</p>
              <button
                type="button"
                onClick={refetch}
                className="flex-shrink-0 rounded-lg border border-status-red/40 px-3 py-1 text-sm font-medium hover:bg-status-red/10"
              >
                Réessayer
              </button>
            </div>
          )}

          {!tropCourt && status === "ready" && data && data.length === 0 && (
            <p className="px-1 py-3 text-sm text-navy/60">
              {q ? "Aucun résultat pour cette recherche." : noItemsLabel}
            </p>
          )}

          {!tropCourt && status === "ready" && data && data.length > 0 && (
            <>
              <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
                {data.map((item) => {
                  const option = toOption(item);
                  const selected = value?.id === option.id;
                  return (
                    <li key={option.id}>
                      <button
                        type="button"
                        onClick={() => select(option, item)}
                        aria-pressed={selected}
                        className={`flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                          selected ? "bg-navy text-white" : "bg-white text-navy hover:bg-navy/5"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{option.primary}</span>
                          {option.secondary && (
                            <span className={selected ? "text-white/80" : "text-navy/60"}> — {option.secondary}</span>
                          )}
                        </span>
                        {selected && <Check size={16} strokeWidth={2} className="flex-shrink-0" />}
                      </button>
                    </li>
                  );
                })}
              </ul>

              {meta && (
                <div className="mt-2 flex flex-col gap-2 px-1 text-xs text-navy/60 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    Page {meta.page} / {totalPages} · {meta.total} {itemLabel}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPage(Math.max(1, page - 1))}
                      disabled={page <= 1}
                      className="flex-1 rounded-lg border border-navy/20 bg-white px-3 py-1 text-navy disabled:opacity-40 sm:flex-none"
                    >
                      Précédent
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage(Math.min(totalPages, page + 1))}
                      disabled={page >= totalPages}
                      className="flex-1 rounded-lg border border-navy/20 bg-white px-3 py-1 text-navy disabled:opacity-40 sm:flex-none"
                    >
                      Suivant
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
