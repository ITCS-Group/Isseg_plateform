"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Circle, Download } from "lucide-react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier, telechargerFichier, TYPES_FICHIER_ACCEPTES, type FichierDepose } from "@/lib/fichiers";
import type { CandidatureDetail, PieceSuivie } from "@/lib/types/admission-master";

/** Constat d'une pièce, avec un scan facultatif : POST /fichiers, puis POST /…/pieces. */
function ReceptionForm({
  piece,
  api,
  candidature: c,
  onDone,
  onRefresh,
  refreshing,
  onCancel,
}: {
  piece: PieceSuivie;
  api: string;
  candidature: CandidatureDetail;
  onDone: (message: string, candidature: CandidatureDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const [fichier, setFichier] = useState<File | null>(null);
  // Un envoi réussi est réutilisé si le constat échoue : pas de second envoi du même fichier.
  const [envoye, setEnvoye] = useState<{ fichier: File; id: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function constater(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || pending) return;
    setPending(true);
    setError("");
    try {
      let fichierId = fichier && envoye?.fichier === fichier ? envoye.id : undefined;
      if (fichier && !fichierId) {
        fichierId = (await deposerFichier(fichier, { entity: "CandidatureMaster", entityId: c.id }, accessToken)).id;
        setEnvoye({ fichier, id: fichierId });
      }
      const suivante = await apiFetch<CandidatureDetail>(`${api}/pieces`, {
        method: "POST",
        token: accessToken,
        body: { pieceId: piece.id, fichierId, version: c.version },
      });
      onDone(`« ${piece.libelle} » est reçue.`, suivante);
    } catch (err) {
      setError(mutationErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <Formulaire onSubmit={constater} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <Field
        label="Scan (facultatif)"
        htmlFor={`scan-${piece.id}`}
        hint="PDF ou image. Pour en ajouter un plus tard, il faudra annuler la réception puis la refaire."
      >
        <input
          id={`scan-${piece.id}`}
          type="file"
          accept={TYPES_FICHIER_ACCEPTES}
          onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : "Confirmer la réception"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser la candidature" />
    </Formulaire>
  );
}

/** Pièces demandées par la campagne et réception de chacune. */
export function PiecesCandidature({
  api,
  candidature: c,
  modifiable,
  onDone,
  onRefresh,
  refreshing,
}: {
  api: string;
  candidature: CandidatureDetail;
  modifiable: boolean;
  onDone: (message: string, candidature: CandidatureDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { accessToken } = useAuthStore();
  /** Une seule ligne ouverte à la fois. */
  const [ouverte, setOuverte] = useState<{ id: string; action: "recevoir" | "annuler" } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setOuverte(null);
    setError("");
  }, [c.version]);

  function ouvrir(id: string, action: "recevoir" | "annuler") {
    setError("");
    setOuverte({ id, action });
  }

  async function executer(cle: string, tache: (token: string) => Promise<void>) {
    if (!accessToken || pending) return;
    setPending(cle);
    setError("");
    try {
      await tache(accessToken);
    } catch (err) {
      setError(mutationErrorMessage(err));
    } finally {
      setPending(null);
    }
  }

  const annuler = (piece: PieceSuivie) =>
    executer(piece.id, async (token) => {
      const suivante = await apiFetch<CandidatureDetail>(`${api}/pieces/${piece.id}?version=${c.version}`, {
        method: "DELETE",
        token,
      });
      onDone(`La réception de « ${piece.libelle} » est annulée.`, suivante);
    });

  const telecharger = (fichierId: string) =>
    executer(fichierId, async (token) => {
      const { nomOriginal } = await apiFetch<FichierDepose>(`/fichiers/${fichierId}`, { token });
      await telechargerFichier(fichierId, nomOriginal, token);
    });

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-pieces">
      <h2 id="titre-pieces" className="text-base font-semibold text-navy">
        Pièces du dossier
      </h2>
      {c.statut === "DEPOSEE" && c.manques.length > 0 && (
        <p className="mt-1 break-words text-sm text-status-orange">Il manque : {c.manques.join(", ")}.</p>
      )}
      {c.pieces.length === 0 && (
        <p className="mt-2 text-sm text-navy/60">Cette campagne ne demande aucune pièce.</p>
      )}
      <ul className="mt-3 divide-y divide-navy/5">
        {c.pieces.map((p) => (
          <li key={p.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                {p.recueLe ? (
                  <CheckCircle2 size={18} className="mt-0.5 flex-shrink-0 text-status-green" aria-label="Reçue" />
                ) : (
                  <Circle size={18} className="mt-0.5 flex-shrink-0 text-navy/30" aria-label="Pas reçue" />
                )}
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-navy">{p.libelle}</p>
                  <p className="text-xs text-navy/60">
                    {p.obligatoire ? "Obligatoire" : "Facultative"}
                    {p.recueLe && ` · reçue le ${formatDate(p.recueLe)}`}
                  </p>
                </div>
              </div>
              <div className="flex flex-shrink-0 flex-col gap-2 sm:flex-row">
                {p.fichierId && (
                  <button
                    type="button"
                    onClick={() => telecharger(p.fichierId!)}
                    disabled={pending !== null}
                    aria-label={`Télécharger le scan : ${p.libelle}`}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                    {pending === p.fichierId ? "Téléchargement…" : "Scan"}
                  </button>
                )}
                {modifiable && ouverte?.id !== p.id && (
                  <button
                    type="button"
                    onClick={() => ouvrir(p.id, p.recueLe ? "annuler" : "recevoir")}
                    aria-label={`${p.recueLe ? "Annuler la réception" : "Marquer comme reçue"} : ${p.libelle}`}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    {p.recueLe ? "Annuler la réception" : "Marquer comme reçue"}
                  </button>
                )}
              </div>
            </div>
            {ouverte?.id === p.id && ouverte.action === "recevoir" && (
              <ReceptionForm
                piece={p}
                api={api}
                candidature={c}
                onDone={onDone}
                onRefresh={onRefresh}
                refreshing={refreshing}
                onCancel={() => setOuverte(null)}
              />
            )}
            {ouverte?.id === p.id && ouverte.action === "annuler" && (
              <ConfirmPanel
                id={`annuler-${p.id}`}
                title="Annuler la réception de cette pièce ?"
                confirmLabel="Annuler la réception"
                pendingLabel="Annulation…"
                pending={pending === p.id}
                tone="danger"
                cancelLabel="Garder"
                onConfirm={() => annuler(p)}
                onCancel={() => setOuverte(null)}
              >
                {p.fichierId && "Son scan ne sera plus consultable depuis ce dossier."}
              </ConfirmPanel>
            )}
          </li>
        ))}
      </ul>
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser la candidature" />
    </section>
  );
}
