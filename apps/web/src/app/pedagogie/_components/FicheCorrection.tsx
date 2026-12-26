"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { CorrectionNotes } from "@/lib/types/corrections-notes";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { EPREUVE_LABELS, formatNombre, SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { badgeCorrection, PAGE_CORRECTIONS, ROLES_DECISION_CORRECTION } from "../_lib/corrections";
import { PAGE_LOTS, PAGE_LOTS_ENSEIGNANT } from "../_lib/lots-notes";
import { PAGE_RECLAMATIONS, ROLES_RECLAMATIONS } from "../_lib/reclamations";
import { DecisionCorrection } from "./DecisionCorrection";

const LIEN = "font-medium text-navy underline underline-offset-2";

/**
 * Demande de correction de notes publiées et sa décision —
 * GET /corrections-notes/:id. Commune au titulaire du cours (`enseignant`) et
 * à l'espace Pédagogie.
 */
export function FicheCorrection({ id, enseignant = false }: { id: string; enseignant?: boolean }) {
  const { user, accessToken } = useAuthStore();
  const {
    data: c,
    status,
    error,
    reload,
    setData,
  } = useResource<CorrectionNotes>(`/corrections-notes/${encodeURIComponent(id)}`, accessToken);
  const [succes, setSucces] = useState("");

  const a = (admis: string[]) => admis.some((r) => user?.roles.includes(r));
  const decideur = !enseignant && a(ROLES_DECISION_CORRECTION);
  const lot = c && `${enseignant ? PAGE_LOTS_ENSEIGNANT : PAGE_LOTS}/${c.lotId}`;
  const retour = decideur ? (
    <BackLink href={PAGE_CORRECTIONS} label="Retour aux corrections à décider" />
  ) : (
    lot && <BackLink href={lot} label="Retour aux notes du cours" />
  );

  if (!c || !user) {
    return (
      <div>
        {retour}
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la correction…" />
        )}
      </div>
    );
  }

  const enAttente = c.statut === "EN_ATTENTE";
  // L'API refuse aussi la décision au titulaire du cours, que cette réponse ne désigne pas.
  const decide = decideur && enAttente && c.demandeurId !== user.id;

  return (
    <div>
      {retour}
      <div className="mt-3">
        <PageHeader
          title="Correction de notes"
          description={`${c.coursTitre} (${c.coursCode}), ${c.classeLibelle}, ${c.anneeLibelle}, ${SESSION_LABELS[c.session].toLowerCase()}`}
          action={<StatusBadge {...badgeCorrection(c.statut, decide)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-demande">
        <h2 id="titre-demande" className="text-base font-semibold text-navy">
          Motif de la demande
        </h2>
        <p className="mt-2 whitespace-pre-line break-words text-sm text-navy">{c.motif}</p>
        {c.reclamationId && (
          <p className="mt-3 text-sm text-navy/70">
            Cette demande fait suite à une réclamation que la section a déclarée fondée.
            {!enseignant && a(ROLES_RECLAMATIONS) && (
              <>
                {" "}
                <Link href={`${PAGE_RECLAMATIONS}/${c.reclamationId}`} className={LIEN}>
                  Voir la réclamation
                </Link>
              </>
            )}
          </p>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-notes">
        <h2 id="titre-notes" className="text-base font-semibold text-navy">
          {c.lignes.length} note(s) à corriger
        </h2>
        <ul className="mt-3 divide-y divide-navy/10">
          {c.lignes.map((l) => (
            <li
              key={l.noteEtudiantId}
              className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
            >
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-navy">
                  {l.prenom} {l.nom}
                </p>
                <p className="text-xs text-navy/60">{l.matricule ?? "Sans matricule"}</p>
              </div>
              <p className="flex-shrink-0 text-sm text-navy sm:text-right">
                <span className="text-navy/60">{EPREUVE_LABELS[l.epreuveType]} : </span>
                {formatNombre(l.ancienneValeur)}
                <span aria-hidden="true"> → </span>
                <span className="sr-only"> devient </span>
                <span className="font-semibold">{formatNombre(l.nouvelleValeur)} / 20</span>
              </p>
            </li>
          ))}
        </ul>
        {decideur && lot && (
          <p className="mt-3 text-sm">
            <Link href={lot} className={LIEN}>
              Voir toutes les notes de ce cours
            </Link>
          </p>
        )}
      </section>

      {decide && (
        <DecisionCorrection
          correction={c}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={(message, suivante) => {
            setSucces(message);
            setData(suivante);
          }}
        />
      )}
      {enAttente && !decide && (
        <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">
          {decideur
            ? "Vous avez fait cette demande : une autre personne doit la décider."
            : "Les notes publiées restent inchangées tant que le directeur général n'a pas approuvé cette demande."}
        </p>
      )}

      <Etapes
        etapes={[
          { label: "Correction demandée", le: c.createdAt, detail: `Par ${c.demandeurPrenom} ${c.demandeurNom}` },
          ...(c.decideLe
            ? [
                {
                  label: c.statut === "APPROUVEE" ? "Correction approuvée" : "Correction refusée",
                  le: c.decideLe,
                  detail: [
                    c.decideurNom && `Par ${c.decideurPrenom} ${c.decideurNom}`,
                    c.motifDecision,
                    c.numeroRectificatif && `Version rectificative n° ${c.numeroRectificatif}`,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                },
              ]
            : []),
        ]}
      />
    </div>
  );
}
