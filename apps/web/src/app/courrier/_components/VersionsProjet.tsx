"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { ProjetActeDetail, RevisionProjetActe } from "@/lib/types/projets-actes";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { libelleRubrique } from "../_lib/courriers";
import { TexteActe } from "./TexteActe";

/** Texte d'une version antérieure — GET /projets-actes/:id/revisions/:numero. */
function Version({ projetId, numero }: { projetId: string; numero: string }) {
  const { accessToken } = useAuthStore();
  const {
    data: r,
    status,
    error,
    reload,
  } = useResource<RevisionProjetActe>(`/projets-actes/${projetId}/revisions/${numero}`, accessToken);
  if (status === "error") return <ErrorState message={error} onRetry={reload} />;
  if (!r) return <LoadingState label="Chargement du texte…" />;
  return (
    <div className="mt-3">
      <p className="break-words text-sm font-medium text-navy">{r.objet}</p>
      <p className="text-xs text-navy/60">{libelleRubrique(r.rubrique)}</p>
      <TexteActe corps={r.corps} />
    </div>
  );
}

/** Versions antérieures du texte, toutes conservées ; rien s'il n'y en a qu'une. */
export function VersionsProjet({ projet: p }: { projet: ProjetActeDetail }) {
  const [numero, setNumero] = useState("");
  const anterieures = p.revisions.filter((r) => r.numero !== p.revisionCourante).reverse();
  if (anterieures.length === 0) return null;

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-versions">
      <h2 id="titre-versions" className="text-base font-semibold text-navy">
        Versions précédentes
      </h2>
      <div className="mt-3">
        <Field label="Relire" htmlFor="version-projet">
          <select
            id="version-projet"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">Choisir une version</option>
            {anterieures.map((r) => (
              <option key={r.numero} value={r.numero}>
                Version {r.numero}, {formatDateTime(r.createdAt)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {numero && <Version key={numero} projetId={p.id} numero={numero} />}
    </section>
  );
}
