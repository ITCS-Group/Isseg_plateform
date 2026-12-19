"use client";

import Link from "next/link";
import { ExternalLink, Pencil } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { DocumentAcademiqueResponseDto } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../../_lib/permissions";
import { TYPE_DOCUMENT_LABELS, formatDate, isSafeHttpUrl } from "../../_lib/labels";
import { useResource } from "../../_lib/useResource";
import { BackLink } from "../../_components/BackLink";
import { ErrorState, LoadingState } from "../../_components/FetchStates";
import { Forbidden } from "../../_components/Forbidden";
import { DetailItem, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../../_components/ui";

/**
 * Fiche d'un mémoire / d'une thèse — GET /documents-academiques/:id
 * (404 côté backend si le document n'est pas visible pour l'appelant).
 * Le PDF n'est jamais chargé dans la page (bande passante) : simple lien
 * d'ouverture, affiché uniquement pour une URL http(s).
 */
export default function DocumentDetailPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const peutVoir = hasBibliothequeCapability(roles, "documents", "view");
  const peutGerer = hasBibliothequeCapability(roles, "documents", "manage");

  const { data: doc, status, error, reload } = useResource<DocumentAcademiqueResponseDto>(
    `/documents-academiques/${params.id}`,
    accessToken,
    peutVoir,
  );

  if (!peutVoir) {
    return <Forbidden backHref="/bibliotheque" backLabel="Retour au tableau de bord" />;
  }

  return (
    <div>
      <BackLink href="/bibliotheque/documents" label="Retour aux mémoires et thèses" />

      {status === "loading" && <LoadingState label="Chargement du document…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && doc && (
        <>
          <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-navy/50">{TYPE_DOCUMENT_LABELS[doc.type]}</p>
              <h1 className="mt-1 break-words text-xl font-semibold text-navy">{doc.titre}</h1>
              <p className="mt-1 text-sm text-navy/60">
                {doc.auteurPrenom} {doc.auteurNom} · {doc.filiere} · {doc.niveau} · {doc.anneeUniversitaire}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              {isSafeHttpUrl(doc.urlPdf) && (
                <a href={doc.urlPdf} target="_blank" rel="noopener noreferrer" className={PRIMARY_BUTTON_CLASS}>
                  <ExternalLink size={16} strokeWidth={1.75} />
                  Ouvrir le PDF
                </a>
              )}
              {peutGerer && (
                <Link href={`/bibliotheque/documents/${doc.id}/modifier`} className={SECONDARY_BUTTON_CLASS}>
                  <Pencil size={16} strokeWidth={1.75} />
                  Modifier
                </Link>
              )}
            </div>
          </div>

          <section className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <h2 className="text-base font-semibold text-navy">Résumé</h2>
            <p className="mt-2 whitespace-pre-line break-words text-sm text-navy/80">{doc.resume}</p>
            {doc.motsCles.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Mots-clés">
                {doc.motsCles.map((m) => (
                  <li key={m} className="max-w-full truncate rounded-full bg-navy/5 px-3 py-1 text-xs text-navy">
                    {m}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {peutGerer && (
            <section className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
              <h2 className="text-base font-semibold text-navy">Diffusion et suivi</h2>
              <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <DetailItem label="Diffusion autorisée">{doc.diffusionAutorisee ? "Oui" : "Non"}</DetailItem>
                <DetailItem label="Embargo jusqu'au">{formatDate(doc.embargoJusqua)}</DetailItem>
                <DetailItem label="Consultations">{doc.nombreVues}</DetailItem>
                <DetailItem label="Téléchargements">{doc.nombreTelechargements}</DetailItem>
                <DetailItem label="Directeur de mémoire (identifiant)">
                  <span className="font-mono text-xs">{doc.directeurMemoireId ?? "—"}</span>
                </DetailItem>
                <DetailItem label="Fichier PDF">
                  <span className="break-all text-xs">{doc.urlPdf}</span>
                </DetailItem>
                <DetailItem label="Catalogué le">{formatDate(doc.createdAt)}</DetailItem>
                <DetailItem label="Mis à jour le">{formatDate(doc.updatedAt)}</DetailItem>
              </dl>
            </section>
          )}
        </>
      )}
    </div>
  );
}
