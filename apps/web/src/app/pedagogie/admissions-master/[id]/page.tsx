"use client";

import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, LinkButton, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { useAuthStore } from "@/lib/auth";
import type { CampagneAdmissionDetail } from "@/lib/types/admission-master";
import { ListeCandidatures } from "../../_components/ListeCandidatures";
import {
  API_ADMISSIONS,
  depotsClos,
  formatNote,
  PAGE_ADMISSIONS,
  pageCampagne,
  ROLES_GESTION_ADMISSION,
} from "../../_lib/admission-master";

/** Une campagne et ses candidatures — GET /admissions-master/campagnes/:id. */
export default function CampagnePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const gestion = ROLES_GESTION_ADMISSION.some((r) => user?.roles.includes(r));
  const {
    data: c,
    status,
    error,
    reload,
  } = useResource<CampagneAdmissionDetail>(`${API_ADMISSIONS}/campagnes/${encodeURIComponent(params.id)}`, accessToken);
  const clos = !!c && depotsClos(c.dateLimite);

  return (
    <div>
      <BackLink href={PAGE_ADMISSIONS} label="Retour aux campagnes" />
      {status === "loading" && <LoadingState label="Chargement de la campagne…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && c && (
        <>
          <div className="mt-3">
            <PageHeader
              title={c.filiereNom}
              description={`Admission en master, ${c.anneeLibelle}`}
              action={
                gestion && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Link href={`${pageCampagne(c.id)}/modifier`} className={SECONDARY_BUTTON_CLASS}>
                      Modifier la campagne
                    </Link>
                    {!clos && (
                      <LinkButton href={`${pageCampagne(c.id)}/candidature`}>Enregistrer une candidature</LinkButton>
                    )}
                  </div>
                )
              }
            />
          </div>

          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <DetailItem label="Places prises">
                {c.compteurs.ADMISE ?? 0} sur {c.places}
              </DetailItem>
              <DetailItem label="Dépôts">
                {clos ? "Clos depuis le" : "Ouverts jusqu'au"} {formatDate(c.dateLimite)}
              </DetailItem>
              <DetailItem label="Frais de dossier">
                {c.fraisDossier === null ? "Aucun" : formatMontant(String(c.fraisDossier))}
              </DetailItem>
              <DetailItem label="Moyenne exigée">
                {formatNote(c.moyenneMinimum)} sur 10
                <span className="block text-xs text-navy/60">
                  Écrit {c.poidsEcrit} %, oral {100 - c.poidsEcrit} %
                </span>
              </DetailItem>
            </dl>
            <h2 className="mt-5 text-xs font-medium uppercase tracking-wide text-navy/50">Pièces demandées</h2>
            {c.pieces.length === 0 ? (
              <p className="mt-1 text-sm text-navy/60">Aucune.</p>
            ) : (
              <ul className="mt-1 list-inside list-disc text-sm text-navy">
                {c.pieces.map((p) => (
                  <li key={p.id} className="break-words">
                    {p.libelle}
                    {!p.obligatoire && <span className="text-navy/60"> (facultative)</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <ListeCandidatures campagne={c} />
        </>
      )}
    </div>
  );
}
