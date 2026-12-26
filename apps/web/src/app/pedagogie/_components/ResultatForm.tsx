"use client";

import { useState, type FormEvent } from "react";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, TYPES_FICHIER_ACCEPTES } from "@/lib/fichiers";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { MOTIF_RESULTAT_MAX } from "../_lib/memoires";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Corps de POST /memoires/:id/resultat, sans la version. */
export interface Resultat {
  resultat: "ADMIS" | "AJOURNE";
  fichierId: string;
  motif?: string;
}

const CHOIX: { valeur: Resultat["resultat"]; label: string; suite: string }[] = [
  { valeur: "ADMIS", label: "Admis", suite: "Le mémoire est soutenu. Ce résultat est définitif." },
  {
    valeur: "AJOURNE",
    label: "Ajourné",
    suite: "L'étudiant reprend son manuscrit et le dépose à nouveau.",
  },
];

/** Résultat du jury : le procès-verbal signé (POST /fichiers), puis l'enregistrement. */
export function ResultatForm({
  memoireId,
  pending,
  onSubmit,
  onCancel,
}: {
  memoireId: string;
  pending: boolean;
  onSubmit: (resultat: Resultat) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const [resultat, setResultat] = useState<Resultat["resultat"] | null>(null);
  const [motif, setMotif] = useState("");
  const [fichier, setFichier] = useState<File | null>(null);
  // Un envoi réussi est réutilisé si l'enregistrement échoue : pas de second envoi du même fichier.
  const [envoye, setEnvoye] = useState<{ fichier: File; id: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [error, setError] = useState("");

  const occupe = envoi || pending;
  const pret = !!resultat && !!fichier && (resultat === "ADMIS" || motif.trim() !== "") && !occupe;

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !resultat || !fichier || !pret) return;
    setError("");
    let fichierId = envoye?.fichier === fichier ? envoye.id : null;
    if (!fichierId) {
      setEnvoi(true);
      try {
        fichierId = (await deposerFichier(fichier, { entity: "Memoire", entityId: memoireId }, accessToken)).id;
        setEnvoye({ fichier, id: fichierId });
      } catch (err) {
        setError(mutationErrorMessage(err));
        return;
      } finally {
        setEnvoi(false);
      }
    }
    onSubmit({ resultat, fichierId, ...(resultat === "AJOURNE" ? { motif: motif.trim() } : {}) });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 space-y-4 rounded-xl border border-navy/10 bg-page p-3">
      <fieldset disabled={occupe}>
        <legend className="text-sm font-medium text-navy">Décision du jury</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
          {CHOIX.map((c) => (
            <label
              key={c.valeur}
              className="flex cursor-pointer items-start gap-2 rounded-lg border border-navy/20 bg-white p-3 text-sm text-navy"
            >
              <input
                type="radio"
                name="resultat"
                required
                value={c.valeur}
                checked={resultat === c.valeur}
                onChange={() => setResultat(c.valeur)}
                className="mt-0.5 h-4 w-4 flex-shrink-0 accent-navy"
              />
              <span>
                <span className="block font-medium">{c.label}</span>
                <span className="block text-xs text-navy/60">{c.suite}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {resultat === "AJOURNE" && (
        <Field
          label="Motif de l'ajournement"
          htmlFor="motif-ajournement"
          hint="L'étudiant et l'encadrant liront ce motif."
          required
        >
          <textarea
            id="motif-ajournement"
            required
            rows={4}
            maxLength={MOTIF_RESULTAT_MAX}
            value={motif}
            disabled={occupe}
            onChange={(e) => setMotif(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      )}
      <Field
        label="Procès-verbal signé"
        htmlFor="fichier-pv"
        hint="PDF ou image. L'étudiant n'y a pas accès."
        required
      >
        <input
          id="fichier-pv"
          type="file"
          accept={TYPES_FICHIER_ACCEPTES}
          required
          disabled={occupe}
          onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
          className={INPUT_CLASS}
        />
      </Field>
      {error && <ErrorState message={error} />}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={occupe} className={PRIMARY_BUTTON_CLASS}>
          {envoi ? "Envoi du fichier…" : pending ? "Enregistrement…" : "Enregistrer le résultat"}
        </button>
        <button type="button" onClick={onCancel} disabled={occupe} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
