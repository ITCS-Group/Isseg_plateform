"use client";

import { useState } from "react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DetailItem,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { useAuthStore } from "@/lib/auth";
import type { CandidatureDetail, IdentiteCandidat } from "@/lib/types/admission-master";
import { CandidatForm } from "../../../_components/CandidatForm";
import { PiecesCandidature } from "../../../_components/PiecesCandidature";
import { SelectionCandidature } from "../../../_components/SelectionCandidature";
import {
  ACTION_CANDIDATURE_LABELS,
  API_ADMISSIONS,
  badgeCandidature,
  formatNote,
  PAGE_ADMISSIONS,
  pageCampagne,
  peutModifier,
  ROLES_GESTION_ADMISSION,
  STATUT_CANDIDATURE_LABELS,
  suiteCandidature,
} from "../../../_lib/admission-master";

const note = (valeur: number | null) => (valeur === null ? "Pas encore saisie" : `${formatNote(valeur)} / 10`);

/** Dossier d'un candidat, de son dépôt à la décision — GET /admissions-master/candidatures/:id. */
export default function CandidaturePage({ params }: { params: { id: string } }) {
  const { user, accessToken } = useAuthStore();
  const gestion = ROLES_GESTION_ADMISSION.some((r) => user?.roles.includes(r));
  const api = `${API_ADMISSIONS}/candidatures/${encodeURIComponent(params.id)}`;
  const { data: c, status, error, reload, setData } = useResource<CandidatureDetail>(api, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [correction, setCorrection] = useState(false);
  const [succes, setSucces] = useState("");

  if (!c) {
    return (
      <div>
        <BackLink href={PAGE_ADMISSIONS} label="Retour aux campagnes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la candidature…" />
        )}
      </div>
    );
  }

  /** Reçoit la candidature renvoyée par l'API après chaque action. */
  function terminer(message: string, suivante: CandidatureDetail) {
    setSucces(message);
    setData(suivante);
  }

  async function corriger(identite: IdentiteCandidat) {
    if (!c) return;
    const suivante = await run<CandidatureDetail>(api, "PUT", { ...identite, version: c.version });
    if (!suivante) return;
    setCorrection(false);
    terminer("Informations corrigées.", suivante);
  }

  function ouvrirCorrection(ouverte: boolean) {
    reset();
    setSucces("");
    setCorrection(ouverte);
  }

  const modifiable = gestion && peutModifier(c.statut);
  const suite = suiteCandidature(c);
  const actions = {
    api,
    candidature: c,
    refreshing: status === "loading",
    onRefresh: () => {
      setSucces("");
      reload();
    },
    onDone: terminer,
  };

  return (
    <div>
      <BackLink href={pageCampagne(c.campagne.id)} label="Retour à la campagne" />
      <div className="mt-3">
        <PageHeader
          title={`${c.nom} ${c.prenom}`}
          description={`${c.campagne.filiereNom}, ${c.campagne.anneeLibelle}`}
          action={<StatusBadge {...badgeCandidature(c.statut)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {(suite || c.motif) && (
        <div className="mt-4 space-y-1 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">
          {suite && <p>{suite}</p>}
          {c.motif && <p className="whitespace-pre-line break-words">Motif : {c.motif}</p>}
        </div>
      )}

      {correction && modifiable ? (
        <CandidatForm
          // Une version plus récente relue après un refus remplit de nouveau le formulaire.
          key={c.version}
          initial={c}
          fraisDossier={c.campagne.fraisDossier}
          submitLabel="Enregistrer"
          submitting={submitting}
          error={refus}
          onSubmit={corriger}
          onCancel={() => ouvrirCorrection(false)}
        />
      ) : (
        <section
          className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
          aria-labelledby="titre-candidat"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="titre-candidat" className="text-base font-semibold text-navy">
              Candidat
            </h2>
            {modifiable && (
              <button type="button" onClick={() => ouvrirCorrection(true)} className={SECONDARY_BUTTON_CLASS}>
                Corriger
              </button>
            )}
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <DetailItem label="Date de naissance">{formatDate(c.dateNaissance)}</DetailItem>
            <DetailItem label="Téléphone">{c.telephone}</DetailItem>
            <DetailItem label="E-mail">{c.email ?? "Non renseigné"}</DetailItem>
            <DetailItem label="Dernier diplôme">
              {c.diplome}
              {c.etablissement && <span className="block text-xs text-navy/60">{c.etablissement}</span>}
            </DetailItem>
            {c.campagne.fraisDossier !== null && (
              <>
                <DetailItem label="Reçu des frais">{c.referencePaiement ?? "Pas encore fourni"}</DetailItem>
                <DetailItem label="Accord sur les frais non remboursables">
                  {c.fraisAcceptesLe ? `Donné le ${formatDate(c.fraisAcceptesLe)}` : "Pas encore donné"}
                </DetailItem>
              </>
            )}
          </dl>
        </section>
      )}

      <PiecesCandidature {...actions} modifiable={modifiable} />

      {(c.statut === "RECEVABLE" || c.noteEcrit !== null || c.noteOral !== null) && (
        <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-notes">
          <h2 id="titre-notes" className="text-base font-semibold text-navy">
            Résultats des tests
          </h2>
          <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <DetailItem label="Écrit">{note(c.noteEcrit)}</DetailItem>
            <DetailItem label="Oral">{note(c.noteOral)}</DetailItem>
            <DetailItem label="Moyenne">
              {c.moyenne === null ? "Calculée avec les deux notes" : `${formatNote(c.moyenne)} / 10`}
            </DetailItem>
          </dl>
        </section>
      )}

      {gestion && <SelectionCandidature {...actions} />}

      <Etapes
        etapes={c.journal.map((e) => ({
          label:
            e.action === "RECEVABILITE" || e.action === "DECISION"
              ? `${ACTION_CANDIDATURE_LABELS[e.action]} : ${
                  e.statut === "RECEVABLE" ? "recevable" : STATUT_CANDIDATURE_LABELS[e.statut].toLowerCase()
                }`
              : ACTION_CANDIDATURE_LABELS[e.action],
          le: e.createdAt,
          par: e.acteur,
          detail: e.motif,
        }))}
      />
    </div>
  );
}
