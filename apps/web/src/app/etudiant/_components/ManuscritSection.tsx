"use client";

import { useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, telechargerFichier } from "@/lib/fichiers";
import type { MemoireDetail, PieceMemoire } from "@/lib/types/memoires";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { formatTaille, peutDeposer } from "../_lib/memoire";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Dépôt du manuscrit : fichier (POST /fichiers) puis rattachement au mémoire. */
function DepotForm({ memoire, remplace, onDone }: { memoire: MemoireDetail; remplace: boolean; onDone: () => void }) {
  const { accessToken } = useAuthStore();
  const [fichier, setFichier] = useState<File | null>(null);
  // Un envoi réussi est réutilisé si le rattachement échoue : pas de second envoi du même fichier.
  const [envoye, setEnvoye] = useState<{ fichier: File; id: string } | null>(null);
  const [etape, setEtape] = useState<"" | "envoi" | "depot">("");
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !fichier || etape) return;
    setError("");
    try {
      let fichierId = envoye?.fichier === fichier ? envoye.id : null;
      if (!fichierId) {
        setEtape("envoi");
        fichierId = (await deposerFichier(fichier, { entity: "Memoire", entityId: memoire.id }, accessToken)).id;
        setEnvoye({ fichier, id: fichierId });
      }
      setEtape("depot");
      await apiFetch<MemoireDetail>(`/memoires/${memoire.id}/manuscrit`, {
        method: "POST",
        token: accessToken,
        body: { version: memoire.version, fichierId },
      });
      onDone();
    } catch (err) {
      setError(mutationErrorMessage(err));
    } finally {
      setEtape("");
    }
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <Field
        label={remplace ? "Nouvelle version du manuscrit" : "Manuscrit"}
        htmlFor="fichier-manuscrit"
        hint="Un fichier PDF. Les versions déjà déposées sont conservées."
        required
      >
        <input
          id="fichier-manuscrit"
          type="file"
          accept="application/pdf"
          required
          onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
          disabled={etape !== ""}
          className={INPUT_CLASS}
        />
      </Field>
      {error && <ErrorState message={error} />}
      <button
        type="submit"
        disabled={etape !== ""}
        className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
      >
        {etape === "envoi" ? "Envoi du fichier…" : etape === "depot" ? "Enregistrement…" : "Déposer le manuscrit"}
      </button>
    </Formulaire>
  );
}

/**
 * Versions du manuscrit, la plus récente d'abord. Avec `onDone`, l'étudiant en
 * dépose une nouvelle tant que le dépôt est ouvert ; sans, lecture seule.
 */
export function ManuscritSection({ memoire, onDone }: { memoire: MemoireDetail; onDone?: () => void }) {
  const { accessToken } = useAuthStore();
  const [telechargement, setTelechargement] = useState<string | null>(null);
  const [error, setError] = useState("");
  const versions = memoire.pieces
    .filter((p) => p.type === "MANUSCRIT")
    .map((piece, i) => ({ piece, numero: i + 1 }))
    .reverse();

  async function telecharger(piece: PieceMemoire) {
    if (!accessToken) return;
    setTelechargement(piece.fichierId);
    setError("");
    try {
      await telechargerFichier(piece.fichierId, piece.nomOriginal, accessToken);
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setTelechargement(null);
    }
  }

  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-manuscrit"
    >
      <h2 id="titre-manuscrit" className="text-base font-semibold text-navy">
        Manuscrit
      </h2>
      {versions.length === 0 && <EmptyState message="Aucun manuscrit déposé." />}
      {versions.length > 0 && (
        <ul className="mt-3 divide-y divide-navy/5">
          {versions.map(({ piece, numero }) => (
            <li
              key={piece.fichierId}
              className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-navy">
                  Version {numero}
                  {numero === versions.length && versions.length > 1 && " (la plus récente)"}
                </p>
                <p className="break-all text-sm text-navy/60">{piece.nomOriginal}</p>
                <p className="text-xs text-navy/60">
                  Déposée le {formatDateTime(piece.ajouteeLe)} · {formatTaille(piece.taille)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => telecharger(piece)}
                disabled={telechargement !== null}
                aria-label={`Télécharger la version ${numero} du manuscrit`}
                className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
              >
                <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                {telechargement === piece.fichierId ? "Téléchargement…" : "Télécharger"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorState message={error} />}
      {onDone && peutDeposer(memoire) && (
        // Remonté après chaque dépôt : le champ fichier repart vide.
        <DepotForm key={versions.length} memoire={memoire} remplace={versions.length > 0} onDone={onDone} />
      )}
    </section>
  );
}
