"use client";

import { useAuthStore } from "@/lib/auth";
import type { ActeRecuDetail } from "@/lib/types/diffusions";
import { PiecesJointes } from "@/components/PiecesJointes";
import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, PRIMARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BADGE_ANNULE } from "@/app/courrier/_components/CourriersTable";
import { libelleRubrique } from "@/app/courrier/_lib/courriers";

/** Acte reçu — GET /actes-recus/:id, l'adresse mise par l'API dans la notification — et son accusé. */
export default function ActeRecuPage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data, status, error, reload, setData } = useResource<ActeRecuDetail>(
    `/actes-recus/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const { submitting, error: erreurAccuse, run } = useSubmit();

  if (!data) {
    return (
      <div>
        <BackLink href="/actes-recus" label="Retour aux actes reçus" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de l'acte…" />
        )}
      </div>
    );
  }

  const { acte, pieces, receptions } = data;
  const attendues = receptions.filter((r) => !r.accuseLe);
  const dernierAccuse = receptions
    .map((r) => r.accuseLe)
    .filter((le): le is string => !!le)
    .sort()
    .pop();

  /** Un acte diffusé plusieurs fois au même compte s'accuse en une fois ; l'appel est idempotent. */
  async function accuser() {
    let recues = receptions;
    for (const { notificationId } of attendues) {
      const accusee = await run<{ accuseLe: string; lueLe: string }>(
        `/notifications/${notificationId}/accuse`,
        "PATCH",
      );
      if (!accusee) break;
      const { accuseLe, lueLe } = accusee;
      recues = recues.map((r) => (r.notificationId === notificationId ? { ...r, accuseLe, lueLe } : r));
    }
    setData({ acte, pieces, receptions: recues });
  }

  return (
    <div>
      <BackLink href="/actes-recus" label="Retour aux actes reçus" />
      <div className="mt-3">
        <PageHeader
          title={acte.objet}
          description={`${libelleRubrique(acte.rubrique)} ${acte.numero}`}
          action={acte.statut === "ANNULE" && <StatusBadge {...BADGE_ANNULE} />}
        />
      </div>

      {acte.statut === "ANNULE" && (
        <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-status-red">
          Cet acte a été annulé après sa diffusion.
        </div>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Références de l'acte">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Date de l'acte">
            {acte.dateCourrier ? formatDate(acte.dateCourrier) : "Non précisée"}
          </DetailItem>
          <DetailItem label="Reçu le">{formatDateTime(receptions[0]?.recuLe)}</DetailItem>
        </dl>
      </section>

      <PiecesJointes pieces={pieces} titre="Document" aucune="Aucun document joint." />

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-accuse">
        <h2 id="titre-accuse" className="text-base font-semibold text-navy">
          Accusé de réception
        </h2>
        <div aria-live="polite">
          {attendues.length > 0 ? (
            <p className="mt-1 text-sm text-navy/60">
              Lisez le document, puis confirmez que vous en avez pris connaissance. Le Secrétariat central voit votre
              accusé.
            </p>
          ) : (
            <p className="mt-1 text-sm text-status-green">
              Vous avez confirmé en avoir pris connaissance le {formatDateTime(dernierAccuse)}.
            </p>
          )}
        </div>
        {erreurAccuse && <ErrorState message={erreurAccuse} />}
        {attendues.length > 0 && (
          <button
            type="button"
            onClick={accuser}
            disabled={submitting}
            className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
          >
            {submitting ? "Envoi…" : "J'ai pris connaissance de cet acte"}
          </button>
        )}
      </section>
    </div>
  );
}
