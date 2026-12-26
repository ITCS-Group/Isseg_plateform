"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Circle, Download } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, telechargerFichier, TYPES_FICHIER_ACCEPTES } from "@/lib/fichiers";
import type { PieceDossier, PieceRequise, PiecesDossier } from "@/lib/types/inscriptions";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Constat d'une pièce : scan déposé (POST /fichiers) puis rattaché au dossier. */
function ConstatForm({
  dossierId,
  piece,
  onDone,
  onCancel,
}: {
  dossierId: string;
  piece: PieceRequise;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const [fichier, setFichier] = useState<File | null>(null);
  // Un dépôt réussi est réutilisé si le constat échoue : pas de second dépôt du même scan.
  const [depose, setDepose] = useState<{ fichier: File; id: string } | null>(null);
  const [observation, setObservation] = useState("");
  const [etape, setEtape] = useState<"" | "depot" | "constat">("");
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setError("");
    try {
      let fichierId: string | undefined;
      if (fichier) {
        if (depose?.fichier === fichier) {
          fichierId = depose.id;
        } else {
          setEtape("depot");
          const cible = { entity: "DossierInscription", entityId: dossierId };
          fichierId = (await deposerFichier(fichier, cible, accessToken)).id;
          setDepose({ fichier, id: fichierId });
        }
      }
      setEtape("constat");
      await apiFetch(`/dossiers-inscription/${dossierId}/pieces`, {
        method: "POST",
        token: accessToken,
        body: {
          pieceRequiseId: piece.id,
          ...(fichierId ? { fichierId } : {}),
          ...(observation.trim() ? { observation: observation.trim() } : {}),
        },
      });
      onDone();
    } catch (err) {
      setError(mutationErrorMessage(err));
    } finally {
      setEtape("");
    }
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <fieldset disabled={etape !== ""} className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <legend className="sr-only">Constater : {piece.libelle}</legend>
        <Field
          label="Scan"
          htmlFor={`scan-${piece.id}`}
          required={piece.fichierExige}
          hint={piece.fichierExige ? "PDF, JPEG ou PNG." : "Facultatif. PDF, JPEG ou PNG."}
        >
          <input
            id={`scan-${piece.id}`}
            type="file"
            accept={TYPES_FICHIER_ACCEPTES}
            required={piece.fichierExige}
            onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observation" htmlFor={`observation-${piece.id}`}>
          <input
            id={`observation-${piece.id}`}
            maxLength={500}
            value={observation}
            onChange={(e) => setObservation(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={etape !== ""} className={PRIMARY_BUTTON_CLASS}>
          {etape === "depot" ? "Envoi du scan…" : etape === "constat" ? "Enregistrement…" : "Enregistrer la pièce"}
        </button>
        <button type="button" onClick={onCancel} disabled={etape !== ""} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}

/** Retrait motivé d'une pièce constatée ; le constat reste dans l'historique. */
function RetraitForm({
  dossierId,
  constat,
  onDone,
  onCancel,
}: {
  dossierId: string;
  constat: PieceDossier;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const [motif, setMotif] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !motif.trim()) return;
    setSubmitting(true);
    setError("");
    try {
      await apiFetch(`/dossiers-inscription/${dossierId}/pieces/${constat.id}/retrait`, {
        method: "POST",
        token: accessToken,
        body: { motif: motif.trim() },
      });
      onDone();
    } catch (err) {
      setError(mutationErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-3 rounded-xl border border-status-red/30 bg-status-red/5 p-3">
      <Field label="Motif du retrait" htmlFor={`retrait-${constat.id}`} required>
        <input
          id={`retrait-${constat.id}`}
          required
          maxLength={500}
          value={motif}
          onChange={(e) => setMotif(e.target.value)}
          disabled={submitting}
          placeholder="Ex. scan illisible"
          className={INPUT_CLASS}
        />
      </Field>
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={DANGER_BUTTON_CLASS}>
          {submitting ? "Retrait…" : "Retirer la pièce"}
        </button>
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}

/** Liste de contrôle des pièces d'un dossier. En lecture seule une fois le dossier clos. */
export function PiecesSection({
  dossierId,
  pieces,
  modifiable,
  onChanged,
}: {
  dossierId: string;
  pieces: PiecesDossier;
  modifiable: boolean;
  onChanged: () => void;
}) {
  const { accessToken } = useAuthStore();
  /** Une seule ligne ouverte à la fois (identifiant de la pièce requise). */
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [telechargement, setTelechargement] = useState<string | null>(null);
  const [error, setError] = useState("");

  function terminer() {
    setOuverte(null);
    onChanged();
  }

  async function telecharger(fichier: { id: string; nomOriginal: string }) {
    if (!accessToken) return;
    setError("");
    setTelechargement(fichier.id);
    try {
      await telechargerFichier(fichier.id, fichier.nomOriginal, accessToken);
    } catch (err) {
      setError(mutationErrorMessage(err));
    } finally {
      setTelechargement(null);
    }
  }

  const libelles = new Map(pieces.pieces.map((p) => [p.pieceRequise.id, p.pieceRequise.libelle]));

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-pieces">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titre-pieces" className="text-base font-semibold text-navy">
          Pièces du dossier
        </h2>
        {pieces.pieces.length > 0 && (
          <StatusBadge
            label={pieces.complet ? "Complet" : "Incomplet"}
            className={
              pieces.complet ? "bg-status-green/10 text-status-green" : "bg-status-orange/10 text-status-orange"
            }
          />
        )}
      </div>

      {error && <ErrorState message={error} />}
      {pieces.pieces.length === 0 && <EmptyState message="Aucune pièce n'est demandée pour ce type de dossier." />}

      <ul className="mt-3 divide-y divide-navy/5">
        {pieces.pieces.map(({ pieceRequise: piece, constat }) => (
          <li key={piece.id} className="py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                {constat ? (
                  <CheckCircle2 size={18} className="mt-0.5 flex-shrink-0 text-status-green" aria-label="Fournie" />
                ) : (
                  <Circle size={18} className="mt-0.5 flex-shrink-0 text-navy/30" aria-label="Non fournie" />
                )}
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-navy">
                    {piece.libelle}
                    {piece.nombreExemplaires > 1 && ` (${piece.nombreExemplaires} exemplaires)`}
                  </p>
                  {piece.description && (
                    <p className="whitespace-pre-line break-words text-xs text-navy/70">{piece.description}</p>
                  )}
                  <p className="text-xs text-navy/60">
                    {piece.obligatoire ? "Obligatoire" : "Facultative"}
                    {piece.fichierExige && " · scan exigé"}
                    {constat && ` · constatée le ${formatDateTime(constat.constateLe)}`}
                  </p>
                  {constat?.observation && (
                    <p className="mt-0.5 break-words text-xs text-navy/60">{constat.observation}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-shrink-0 flex-wrap gap-2">
                {constat?.fichier && (
                  <button
                    type="button"
                    onClick={() => constat.fichier && telecharger(constat.fichier)}
                    disabled={telechargement !== null}
                    className={`${SECONDARY_BUTTON_CLASS} px-3 py-1.5`}
                  >
                    <Download size={14} strokeWidth={2} />
                    {telechargement === constat.fichier.id ? "Téléchargement…" : "Scan"}
                  </button>
                )}
                {modifiable && ouverte !== piece.id && (
                  <button
                    type="button"
                    onClick={() => setOuverte(piece.id)}
                    className={`${SECONDARY_BUTTON_CLASS} px-3 py-1.5`}
                  >
                    {constat ? "Retirer" : "Constater"}
                  </button>
                )}
              </div>
            </div>
            {modifiable &&
              ouverte === piece.id &&
              (constat ? (
                <RetraitForm
                  dossierId={dossierId}
                  constat={constat}
                  onDone={terminer}
                  onCancel={() => setOuverte(null)}
                />
              ) : (
                <ConstatForm
                  dossierId={dossierId}
                  piece={piece}
                  onDone={terminer}
                  onCancel={() => setOuverte(null)}
                />
              ))}
          </li>
        ))}
      </ul>

      {pieces.historique.length > 0 && (
        <details className="mt-3 text-sm text-navy/70">
          <summary className="cursor-pointer font-medium text-navy">
            Pièces retirées ou plus demandées ({pieces.historique.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {pieces.historique.map((p) => (
              <li key={p.id} className="break-words">
                {libelles.get(p.pieceRequiseId) ?? "Pièce qui n'est plus demandée"}, constatée le{" "}
                {formatDateTime(p.constateLe)}
                {p.retireLe && `, retirée le ${formatDateTime(p.retireLe)} : ${p.motifRetrait}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
