"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { DocumentGenereDetail } from "@/lib/types/documents-generes";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DANGER_BUTTON_CLASS,
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BoutonPdf } from "@/app/etudiant/_components/BoutonPdf";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import {
  badgeDocument,
  MOTIF_REVOCATION_MAX,
  MOTIF_REVOCATION_MIN,
  nomRegistre,
  PAGE_DOCUMENTS,
} from "../_lib/documents";

const CARTE = "mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6";

/** Suivi d'un document : relance après un échec, révocation — GET /documents/:id. */
export default function DocumentGenerePage({ params }: { params: { id: string } }) {
  const { user, accessToken } = useAuthStore();
  const chemin = `/documents/${encodeURIComponent(params.id)}`;
  const { data: d, status, error, reload, setData } = useResource<DocumentGenereDetail>(chemin, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [revocation, setRevocation] = useState(false);
  const [succes, setSucces] = useState("");

  if (!d || !user) {
    return (
      <div className="min-w-0 p-4 md:p-6">
        <BackLink href={PAGE_DOCUMENTS} label="Retour aux documents" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du document…" />
        )}
      </div>
    );
  }

  function relire() {
    reset();
    setSucces("");
    setRevocation(false);
    void reload();
  }

  async function agir(action: "relancer" | "revocation", message: string, corps?: unknown) {
    setSucces("");
    const suite = await run<DocumentGenereDetail>(`${chemin}/${action}`, "POST", corps);
    if (!suite) return;
    setData(suite);
    setRevocation(false);
    setSucces(message);
  }

  return (
    <div className="min-w-0 p-4 md:p-6">
      <BackLink href={PAGE_DOCUMENTS} label="Retour aux documents" />
      <div className="mt-3">
        <PageHeader
          title={d.numero}
          description={nomRegistre(d.registre)}
          action={<StatusBadge {...badgeDocument(d)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className={CARTE} aria-label="Document">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DetailItem label="Demandé le">{formatDateTime(d.demandeLe)}</DetailItem>
          <DetailItem label="PDF établi le">{d.genereLe ? formatDateTime(d.genereLe) : "—"}</DetailItem>
          <DetailItem label="Modèle">{d.modele}</DetailItem>
          {d.revoqueLe && <DetailItem label="Révoqué le">{formatDateTime(d.revoqueLe)}</DetailItem>}
          {d.motifRevocation && (
            <div className="sm:col-span-2">
              <DetailItem label="Motif de la révocation">
                <span className="whitespace-pre-line">{d.motifRevocation}</span>
              </DetailItem>
            </div>
          )}
        </dl>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start">
          <Link
            href={`/verification/${encodeURIComponent(d.jetonVerification)}`}
            target="_blank"
            className={SECONDARY_BUTTON_CLASS}
          >
            <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
            Voir la page de vérification
          </Link>
          {/* Le contenu n'est ouvert qu'au compte qui a demandé le document, même pour l'administration. */}
          {d.fichierId && d.demandeurId === user.id && <BoutonPdf fichierId={d.fichierId} numero={d.numero} />}
        </div>
        {d.fichierId && d.demandeurId !== user.id && (
          <p className="mt-3 text-sm text-navy/60">
            Le PDF s&rsquo;ouvre depuis l&rsquo;espace du service ou de la personne qui l&rsquo;a demandé.
          </p>
        )}
      </section>

      {d.statut === "DEMANDE" && !d.revoqueLe && (
        <section className={CARTE} aria-labelledby="titre-attente">
          <h2 id="titre-attente" className="text-base font-semibold text-navy">
            PDF en attente
          </h2>
          <p className="mt-1 text-sm text-navy/70">
            Il est produit en arrière-plan, en général en moins d&rsquo;une minute. Si l&rsquo;attente dure, vérifiez les
            traitements dans la{" "}
            <Link href="/admin/supervision" className="font-medium underline hover:no-underline">
              supervision
            </Link>
            .
          </p>
          <button
            type="button"
            onClick={relire}
            disabled={status === "loading"}
            className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            {status === "loading" ? "Actualisation…" : "Actualiser"}
          </button>
        </section>
      )}

      {d.statut === "ECHEC" && !d.revoqueLe && (
        <section className={CARTE} aria-labelledby="titre-echec">
          <h2 id="titre-echec" className="text-base font-semibold text-navy">
            Le PDF n&rsquo;a pas pu être produit
          </h2>
          {d.motifEchec && <p className="mt-1 break-words text-sm text-status-red">{d.motifEchec}</p>}
          <p className="mt-2 text-sm text-navy/60">La relance garde le même numéro.</p>
          {!revocation && (
            <button
              type="button"
              onClick={() => void agir("relancer", "Production du PDF relancée.")}
              disabled={submitting}
              className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
            >
              {submitting ? "Envoi…" : "Relancer"}
            </button>
          )}
        </section>
      )}

      {!d.revoqueLe && (
        <section className={CARTE} aria-labelledby="titre-revocation">
          <h2 id="titre-revocation" className="text-base font-semibold text-navy">
            Révoquer ce document
          </h2>
          <p className="mt-1 text-sm text-navy/60">
            La page de vérification le déclarera non valide. C&rsquo;est définitif, et la personne concernée n&rsquo;est
            pas prévenue. Seul le PDF est révoqué : pour annuler un diplôme, une demande de document ou un mandat, le
            service concerné le fait depuis sa fiche.
          </p>
          {revocation ? (
            <MotifForm
              id="motif-revocation"
              label="Motif de la révocation"
              hint="Lu par les personnes qui ont accès au document, jamais affiché sur la page de vérification."
              min={MOTIF_REVOCATION_MIN}
              max={MOTIF_REVOCATION_MAX}
              submitLabel="Révoquer définitivement"
              pending={submitting}
              error=""
              onSubmit={(motif) => void agir("revocation", "Document révoqué.", { motif })}
              onCancel={() => {
                reset();
                setRevocation(false);
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                reset();
                setSucces("");
                setRevocation(true);
              }}
              disabled={submitting}
              className={`${DANGER_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
            >
              Révoquer
            </button>
          )}
        </section>
      )}
      <ErreurAction
        message={refus}
        onRefresh={relire}
        refreshing={status === "loading"}
        label="Actualiser le document"
      />
    </div>
  );
}
