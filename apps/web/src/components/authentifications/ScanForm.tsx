"use client";

import { useState, type FormEvent } from "react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, TYPES_FICHIER_ACCEPTES } from "@/lib/fichiers";
import type { AuthentificationDetail } from "@/lib/types/authentifications";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Scan du diplôme présenté : fichier (POST /fichiers), puis rattachement à la demande, une seule fois. */
export function ScanForm({
  demande: d,
  onDone,
}: {
  demande: AuthentificationDetail;
  onDone: (suivante: AuthentificationDetail) => void;
}) {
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
        fichierId = (await deposerFichier(fichier, { entity: "DemandeAuthentification", entityId: d.id }, accessToken))
          .id;
        setEnvoye({ fichier, id: fichierId });
      }
      onDone(
        await apiFetch<AuthentificationDetail>(`/authentifications-diplomes/${d.id}/scan`, {
          method: "POST",
          token: accessToken,
          body: { fichierId, version: d.version },
        }),
      );
    } catch (err) {
      setError(mutationErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <Formulaire onSubmit={joindre} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <Field
        label="Joindre le scan du diplôme présenté"
        htmlFor="scan"
        hint="Facultatif. PDF ou image. Un seul fichier, qui ne se remplace pas."
      >
        <input
          id="scan"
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
