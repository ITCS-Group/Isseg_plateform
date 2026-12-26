"use client";

import { useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, TYPES_FICHIER_ACCEPTES } from "@/lib/fichiers";
import type { PieceCourrier } from "@/lib/types/courriers";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Ajout d'un scan : fichier (POST /fichiers) puis rattachement au courrier. */
export function ScanForm({ courrierId, onDone }: { courrierId: string; onDone: (piece: PieceCourrier) => void }) {
  const { accessToken } = useAuthStore();
  const [fichier, setFichier] = useState<File | null>(null);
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
        fichierId = (await deposerFichier(fichier, { entity: "Courrier", entityId: courrierId }, accessToken)).id;
        setEnvoye({ fichier, id: fichierId });
      }
      onDone(
        await apiFetch<PieceCourrier>(`/courriers/${courrierId}/pieces`, {
          method: "POST",
          token: accessToken,
          body: { fichierId },
        }),
      );
    } catch (err) {
      setError(mutationErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <Formulaire onSubmit={joindre} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <Field label="Joindre un scan" htmlFor="fichier-courrier" hint="PDF ou image. Un scan joint ne se retire pas.">
        <input
          id="fichier-courrier"
          type="file"
          required
          accept={TYPES_FICHIER_ACCEPTES}
          onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      {error && <ErrorState message={error} />}
      <button type="submit" disabled={pending} className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}>
        {pending ? "Envoi…" : "Joindre"}
      </button>
    </Formulaire>
  );
}
