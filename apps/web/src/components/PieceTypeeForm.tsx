"use client";

import { useState, type FormEvent } from "react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, TYPES_FICHIER_ACCEPTES } from "@/lib/fichiers";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Ajout d'une pièce dont on dit la nature : fichier (POST /fichiers) puis rattachement (POST `<api>/pieces`). */
export function PieceTypeeForm({
  api,
  cible,
  types,
  label = "Joindre une pièce",
  hint = "PDF ou image. Une pièce jointe ne se retire pas.",
  accept = TYPES_FICHIER_ACCEPTES,
  onDone,
}: {
  /** Adresse du dossier dans l'API. */
  api: string;
  /** Dossier désigné au dépôt du fichier : l'API refuse une pièce déposée pour un autre. */
  cible: { entity: string; entityId: string };
  /** Natures admises, avec leur libellé. S'il n'y en a qu'une, elle n'est pas demandée. */
  types: { type: string; label: string }[];
  label?: string;
  hint?: string;
  accept?: string;
  onDone: () => void;
}) {
  const { accessToken } = useAuthStore();
  const [fichier, setFichier] = useState<File | null>(null);
  const [type, setType] = useState(types[0].type);
  // Un envoi réussi est réutilisé si le rattachement échoue : pas de second envoi du même fichier.
  const [envoye, setEnvoye] = useState<{ fichier: File; id: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function joindre(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !fichier || pending) return;
    setPending(true);
    setError("");
    try {
      let fichierId = envoye?.fichier === fichier ? envoye.id : null;
      if (!fichierId) {
        fichierId = (await deposerFichier(fichier, cible, accessToken)).id;
        setEnvoye({ fichier, id: fichierId });
      }
      await apiFetch(`${api}/pieces`, { method: "POST", token: accessToken, body: { fichierId, type } });
      onDone();
    } catch (err) {
      setError(mutationErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <Formulaire onSubmit={joindre} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Field label={label} htmlFor="fichier-piece" hint={hint} wide={types.length === 1}>
          <input
            id="fichier-piece"
            type="file"
            required
            accept={accept}
            onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        {types.length > 1 && (
          <Field label="Nature de la pièce" htmlFor="type-piece">
            <select
              id="type-piece"
              value={type}
              onChange={(e) => setType(e.target.value)}
              disabled={pending}
              className={INPUT_CLASS}
            >
              {types.map((t) => (
                <option key={t.type} value={t.type}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {error && <ErrorState message={error} />}
      <button type="submit" disabled={pending} className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}>
        {pending ? "Envoi…" : "Joindre"}
      </button>
    </Formulaire>
  );
}
