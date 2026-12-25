"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { Paginated } from "@/lib/pagination";
import type { DossierDetail, PiecesDossier, PreuvePaiement } from "@/lib/types/inscriptions";
import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { DossierActions } from "../../_components/DossierActions";
import { PiecesSection } from "../../_components/PiecesSection";
import { PreuvePaiementSection } from "../../_components/PreuvePaiementSection";
import { StatutDossierBadge } from "../../_components/StatutDossierBadge";
import {
  dossierClos,
  peutSaisirPreuve,
  STATUT_DOSSIER_LABELS,
  TYPE_DOSSIER_LABELS,
} from "../../_lib/inscriptions";

/**
 * Fiche d'un dossier d'inscription : étape suivante, pièces, reçu de paiement
 * et historique. Le dossier est relu après chaque action, et après un refus :
 * un autre agent a pu le modifier. Les données déjà affichées restent à
 * l'écran pendant la relecture.
 */
export default function DossierPage() {
  const { id } = useParams<{ id: string }>();
  const { accessToken, user } = useAuthStore();
  const base = `/dossiers-inscription/${id}`;
  const dossier = useResource<DossierDetail>(base, accessToken);
  const pieces = useResource<PiecesDossier>(`${base}/pieces`, accessToken);
  const preuves = useResource<Paginated<PreuvePaiement>>(
    `${base}/preuves-paiement?page=1&limit=20`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  const d = dossier.data;
  if (!d) {
    return (
      <div>
        <BackLink href="/scolarite/dossiers" label="Retour aux dossiers" />
        {dossier.status === "error" ? (
          <ErrorState message={dossier.error} onRetry={dossier.reload} />
        ) : (
          <LoadingState label="Chargement du dossier…" />
        )}
      </div>
    );
  }

  const manques: string[] = [];
  for (const { pieceRequise, constat } of pieces.data?.pieces ?? []) {
    if (pieceRequise.obligatoire && !constat) manques.push(pieceRequise.libelle);
  }
  if (d.statutDossier === "EN_TRAITEMENT" && preuves.data && !preuves.data.data.some((p) => p.enVigueur)) {
    manques.push("Constat du reçu de paiement Parcoursup");
  }

  return (
    <div>
      <BackLink href="/scolarite/dossiers" label="Retour aux dossiers" />
      <div className="mt-4">
        <PageHeader
          title={`${d.etudiant.prenom} ${d.etudiant.nom}`}
          description={`${TYPE_DOSSIER_LABELS[d.typeDossier]}, ${d.annee.libelle}`}
          action={<StatutDossierBadge statut={d.statutDossier} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {dossier.status === "error" && <ErrorState message={dossier.error} onRetry={dossier.reload} />}
      {d.motifRejet && (
        <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-status-red">
          <p className="font-medium">Dossier rejeté</p>
          <p className="mt-1 break-words">{d.motifRejet}</p>
        </div>
      )}

      <DossierActions
        dossier={d}
        manques={manques}
        onChanged={(message) => {
          setSucces(message);
          dossier.reload();
        }}
        onRefus={() => {
          setSucces("");
          dossier.reload();
          pieces.reload();
          preuves.reload();
        }}
      />

      <section
        className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
        aria-labelledby="titre-identite"
      >
        <h2 id="titre-identite" className="text-base font-semibold text-navy">
          Étudiant et classe
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DetailItem label="Matricule ISSEG">
            {d.etudiant.matricule ?? "Attribué à l'inscription"}
          </DetailItem>
          <DetailItem label="INE">{d.etudiant.ine ?? "Non renseigné"}</DetailItem>
          <DetailItem label="Date de naissance">{formatDate(d.etudiant.dateNaissance)}</DetailItem>
          <DetailItem label="Classe">
            {d.classe.libelle}, {d.classe.niveau}
          </DetailItem>
          <DetailItem label="Filière">{d.classe.filiere}</DetailItem>
          <DetailItem label="Créé le">{formatDateTime(d.createdAt)}</DetailItem>
          <DetailItem label="Soumis le">{formatDateTime(d.dateSoumission)}</DetailItem>
          <DetailItem label={d.statutDossier === "REJETE" ? "Rejeté le" : "Validé le"}>
            {formatDateTime(d.dateValidation)}
          </DetailItem>
        </dl>
      </section>

      {pieces.status === "error" && <ErrorState message={pieces.error} onRetry={pieces.reload} />}
      {!pieces.data && pieces.status === "loading" && <LoadingState label="Chargement des pièces…" />}
      {pieces.data && (
        <PiecesSection
          dossierId={d.id}
          pieces={pieces.data}
          modifiable={!dossierClos(d.statutDossier)}
          onChanged={() => {
            setSucces("");
            pieces.reload();
          }}
        />
      )}

      {preuves.status === "error" && <ErrorState message={preuves.error} onRetry={preuves.reload} />}
      {!preuves.data && preuves.status === "loading" && <LoadingState label="Chargement des reçus…" />}
      {preuves.data && (
        <PreuvePaiementSection
          dossierId={d.id}
          statut={d.statutDossier}
          preuves={preuves.data.data}
          peutSaisir={peutSaisirPreuve(user?.roles ?? [])}
          onChanged={() => {
            setSucces("");
            preuves.reload();
          }}
        />
      )}

      {d.historique.length > 0 && (
        <section
          className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
          aria-labelledby="titre-historique"
        >
          <h2 id="titre-historique" className="text-base font-semibold text-navy">
            Historique
          </h2>
          <ol className="mt-3 space-y-2 text-sm">
            {d.historique.map((h) => (
              <li key={`${h.vers}-${h.le}`} className="min-w-0 border-l-2 border-navy/10 pl-3">
                <p className="font-medium text-navy">{STATUT_DOSSIER_LABELS[h.vers]}</p>
                <p className="break-words text-navy/60">
                  {formatDateTime(h.le)}, par {h.par}
                </p>
                {h.commentaire && <p className="break-words text-navy/60">{h.commentaire}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
