"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { SujetProche } from "@/lib/types/memoires";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";

interface SujetsProchesProps {
  sujet: string;
  valide: boolean;
  /** Sujet déjà enregistré par l'étudiant : écarté des résultats, il se ressemble à lui-même. */
  sujetActuel?: string;
  /** Ce que vaut le signalement pour celui qui le lit ; par défaut, l'étudiant. */
  note?: string;
}

const NOTE_ETUDIANT =
  "Cela n'empêche pas votre proposition, sauf si le sujet est identique à un mémoire déjà enregistré.";

/** Sujets ressemblants — GET /memoires/sujets-proches. Un signalement, jamais un refus. */
export function SujetsProches({ sujet, valide, sujetActuel, note = NOTE_ETUDIANT }: SujetsProchesProps) {
  const { accessToken } = useAuthStore();
  const [resultat, setResultat] = useState<{ pour: string; sujets: SujetProche[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  // Un résultat ne vaut que pour le texte vérifié.
  const sujets = resultat?.pour === sujet ? resultat.sujets : null;

  async function verifier() {
    if (!accessToken) return;
    setPending(true);
    setError("");
    try {
      const reponse = await apiFetch<SujetProche[]>(`/memoires/sujets-proches?${new URLSearchParams({ sujet })}`, {
        token: accessToken,
      });
      setResultat({
        pour: sujet,
        sujets: reponse.filter((s) => s.source !== "MEMOIRE" || s.sujet !== sujetActuel),
      });
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={verifier}
        disabled={!valide || pending}
        className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
      >
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        {pending ? "Recherche…" : "Vérifier les sujets proches"}
      </button>
      {error && <ErrorState message={error} />}
      <div aria-live="polite">
        {sujets?.length === 0 && (
          <p className="mt-3 text-sm text-status-green">Aucun sujet proche n&rsquo;a été trouvé.</p>
        )}
        {sujets && sujets.length > 0 && (
          <div className="mt-3 rounded-xl border border-status-orange/30 bg-status-orange/5 p-3">
            <p className="text-sm font-medium text-navy">
              {sujets.length === 1 ? "Un sujet proche existe déjà" : `${sujets.length} sujets proches existent déjà`}
            </p>
            <p className="mt-1 text-xs text-navy/60">{note}</p>
            <ul className="mt-3 space-y-3">
              {sujets.map((s, i) => (
                <li key={`${s.sujet}-${i}`} className="border-l-2 border-status-orange/40 pl-3">
                  <p className="break-words text-sm text-navy">{s.sujet}</p>
                  <p className="break-words text-xs text-navy/60">
                    {s.ressemblance} % · {s.filiere} · {s.annee}
                    {s.source === "BIBLIOTHEQUE" && " · Bibliothèque"}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
