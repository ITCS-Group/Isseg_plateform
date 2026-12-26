"use client";

import { useState } from "react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, SECONDARY_BUTTON_CLASS, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { PiecesJointes } from "@/components/PiecesJointes";
import { PieceTypeeForm } from "@/components/PieceTypeeForm";
import { useAuthStore } from "@/lib/auth";
import type { PublicationDetail } from "@/lib/types/publications";
import { ActionsPublication } from "../_components/ActionsPublication";
import { AvisListe } from "../_components/AvisListe";
import { NoticeForm } from "../_components/NoticeForm";
import {
  API_PUBLICATIONS,
  badgePublication,
  decidePublications,
  estModifiable,
  gerePublications,
  natureDe,
  PAGE_PUBLICATIONS,
  PIECE_DE_L_ETAPE,
  TYPE_PIECE_LABELS,
} from "../_lib/publications";

/** Fiche d'une publication — GET /publications/:id. */
export default function PublicationPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const {
    data: p,
    status,
    error,
    reload,
    setData,
  } = useResource<PublicationDetail>(`${API_PUBLICATIONS}/${encodeURIComponent(params.id)}`, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [modifie, setModifie] = useState(false);
  const [succes, setSucces] = useState("");

  if (!p) {
    return (
      <div>
        <BackLink href={PAGE_PUBLICATIONS} label="Retour aux publications" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la publication…" />
        )}
      </div>
    );
  }

  const gere = gerePublications(user?.roles ?? []);
  const piece = gere ? PIECE_DE_L_ETAPE[p.statut] : undefined;

  function terminer(message: string, resultat: PublicationDetail) {
    setData(resultat);
    setModifie(false);
    setSucces(message);
  }

  function actualiser() {
    setSucces("");
    reset();
    reload();
  }

  if (modifie) {
    return (
      <div>
        <PageHeader title="Modifier la notice" description={p.titre} />
        <NoticeForm
          // La notice relue après un refus remplace la saisie.
          key={p.version}
          initial={p}
          submitLabel="Enregistrer"
          submitting={submitting}
          apiError={refus.startsWith("Action impossible") ? "Cette publication a changé entre-temps. Actualisez-la." : refus}
          onSubmit={async (notice) => {
            const r = await run<PublicationDetail>(`${API_PUBLICATIONS}/${p.id}`, "PUT", { ...notice, version: p.version });
            if (r) terminer("Notice modifiée.", r);
          }}
          onCancel={() => {
            reset();
            setModifie(false);
          }}
        />
        {refus && (
          <button
            type="button"
            onClick={() => {
              setModifie(false);
              actualiser();
            }}
            className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            Actualiser la publication
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <BackLink href={PAGE_PUBLICATIONS} label="Retour aux publications" />
      <div className="mt-3">
        <PageHeader
          title={p.titre}
          description={`${natureDe(p)}, reçue le ${formatDate(p.creeLe)}`}
          action={<StatusBadge {...badgePublication(p.statut)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {p.motifRetrait && (
        <p className="mt-4 whitespace-pre-line break-words rounded-xl bg-navy/5 p-3 text-sm text-navy">
          Publication retirée : {p.motifRetrait}
        </p>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Notice">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label={p.auteurs.length > 1 ? "Auteurs" : "Auteur"}>{p.auteurs.join(", ")}</DetailItem>
          {p.isbn && <DetailItem label="ISBN">{p.isbn}</DetailItem>}
          {p.datePublication && <DetailItem label="Parution">{formatDate(p.datePublication)}</DetailItem>}
          {p.codeArchive && <DetailItem label="Code d'archive">{p.codeArchive}</DetailItem>}
          {p.depotBibliothequeLe && (
            <DetailItem label="Remise à la Bibliothèque">
              {formatDate(p.depotBibliothequeLe)}, {p.exemplairesBibliotheque} exemplaire
              {(p.exemplairesBibliotheque ?? 0) > 1 && "s"}
            </DetailItem>
          )}
          {p.dateDecision && <DetailItem label="Dernière décision du comité">{formatDate(p.dateDecision)}</DetailItem>}
        </dl>
        {p.motifDecision && (
          <p className="mt-3 whitespace-pre-line break-words rounded-xl bg-navy/5 p-3 text-sm text-navy">
            Motif du comité : {p.motifDecision}
          </p>
        )}
        {p.resume && <p className="mt-4 whitespace-pre-line break-words text-sm text-navy">{p.resume}</p>}
        {gere && estModifiable(p.statut) && (
          <button
            type="button"
            onClick={() => {
              setSucces("");
              setModifie(true);
            }}
            className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
          >
            Modifier la notice
          </button>
        )}
      </section>

      <ActionsPublication
        publication={p}
        gere={gere}
        decide={decidePublications(user?.roles ?? [])}
        refreshing={status === "loading"}
        onRefresh={actualiser}
        onDone={terminer}
      />
      <AvisListe avis={p.avis} tour={p.tour} />
      <PiecesJointes
        pieces={p.pieces.map((x) => ({ ...x, ajouteLe: x.ajouteeLe }))}
        titre="Fichiers"
        aucune="Aucun fichier joint."
        detail={(x) => (
          <p className="text-xs text-navy/60">
            {TYPE_PIECE_LABELS[x.type]}
            {p.tour > 1 && `, lecture n° ${x.tour}`}
          </p>
        )}
      >
        {piece && (
          <PieceTypeeForm
            // Formulaire vidé après chaque ajout, et neuf à chaque étape.
            key={`${piece}-${p.pieces.length}`}
            api={`${API_PUBLICATIONS}/${p.id}`}
            cible={{ entity: "Publication", entityId: p.id }}
            types={[{ type: piece, label: TYPE_PIECE_LABELS[piece] }]}
            label={{
              MANUSCRIT: "Joindre le manuscrit",
              RAPPORT_LECTURE: "Joindre un rapport de lecture",
              VERSION_FINALE: "Joindre la version finale",
            }[piece]}
            hint="PDF ou image. Un fichier joint ne se retire pas."
            onDone={() => {
              setSucces("Fichier joint.");
              reload();
            }}
          />
        )}
      </PiecesJointes>
    </div>
  );
}
