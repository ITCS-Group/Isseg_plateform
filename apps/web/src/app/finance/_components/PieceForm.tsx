"use client";

import { useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, TYPES_FICHIER_ACCEPTES } from "@/lib/fichiers";
import type { PieceExigeeEtat } from "@/lib/types/engagements";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Ajout d'une pièce : fichier (POST /fichiers) puis rattachement au dossier (POST `<api>/pieces`). */
export function PieceForm({
  api,
  cible,
  exigees = [],
  onDone,
}: {
  /** Adresse du dossier dans l'API. */
  api: string;
  /** Dossier désigné au dépôt du fichier : l'API refuse une pièce déposée pour un autre. */
  cible: { entity: string; entityId: string };
  exigees?: PieceExigeeEtat[];
  onDone: () => void;
}) {
  const { accessToken } = useAuthStore();
  const [fichier, setFichier] = useState<File | null>(null);
  const [pieceExigeeId, setPieceExigeeId] = useState("");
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
      await apiFetch(`${api}/pieces`, {
        method: "POST",
        token: accessToken,
        body: { fichierId, ...(pieceExigeeId ? { pieceExigeeId } : {}) },
      });
      onDone();
    } catch (err) {
      setError(mutationErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <Formulaire onSubmit={joindre} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field
          label="Joindre une pièce"
          htmlFor="fichier-piece"
          hint="PDF ou image. Une pièce jointe ne se retire pas."
          wide={exigees.length === 0}
        >
          <input
            id="fichier-piece"
            type="file"
            required
            accept={TYPES_FICHIER_ACCEPTES}
            onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        {exigees.length > 0 && (
          <Field label="Pièce exigée fournie" htmlFor="piece-exigee">
            <select
              id="piece-exigee"
              value={pieceExigeeId}
              onChange={(e) => setPieceExigeeId(e.target.value)}
              disabled={pending}
              className={INPUT_CLASS}
            >
              <option value="">Aucune, pièce complémentaire</option>
              {exigees.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.libelle}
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
