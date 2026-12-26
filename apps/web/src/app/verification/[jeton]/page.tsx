"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, Ban, Clock, type LucideIcon } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import type { VerificationDocument } from "@/lib/types/documents-generes";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem } from "@/app/bibliotheque/_components/ui";
import { ComparerPdf } from "../_components/ComparerPdf";
import { lireCode, PAGE_VERIFICATION } from "../_lib/verification";

/** Au-delà, la vérification est abandonnée et peut être relancée. */
const DELAI_MS = 30_000;

function messageErreur(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return "Trop de vérifications depuis votre connexion. Réessayez dans une minute.";
    return "La vérification n'a pas abouti. Réessayez dans un instant.";
  }
  return "Impossible de joindre l'ISSEG. Vérifiez votre connexion, puis réessayez.";
}

function verdict(v: VerificationDocument): { titre: string; texte: string; cadre: string; Icone: LucideIcon } {
  if (v.revoqueLe) {
    return {
      titre: "Document révoqué",
      texte: `L'ISSEG l'a révoqué le ${formatDate(v.revoqueLe)}. Il ne fait plus foi.`,
      cadre: "border-status-red/30 bg-status-red/5 text-status-red",
      Icone: Ban,
    };
  }
  if (v.valide) {
    return {
      titre: "Document valide",
      texte: "Un document portant ce numéro a été établi par l'ISSEG. Il est toujours valide.",
      cadre: "border-status-green/30 bg-status-green/5 text-status-green",
      Icone: BadgeCheck,
    };
  }
  return {
    titre: "Document pas encore établi",
    texte: "Ce numéro est attribué, mais le document n'est pas terminé. Il ne fait pas foi pour le moment.",
    cadre: "border-status-orange/30 bg-status-orange/5 text-status-orange",
    Icone: Clock,
  };
}

/** Adresse du QR code imprimé — GET /documents/verification/:jeton, sans compte. */
export default function VerificationDocumentPage({ params }: { params: { jeton: string } }) {
  const [resultat, setResultat] = useState<VerificationDocument | "inconnu" | null>(null);
  const [erreur, setErreur] = useState("");

  const verifier = useCallback(async () => {
    setErreur("");
    const code = lireCode(params.jeton);
    setResultat(code ? null : "inconnu");
    if (!code) return;
    try {
      setResultat(
        await apiFetch<VerificationDocument>(`/documents/verification/${code}`, {
          signal: AbortSignal.timeout(DELAI_MS),
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setResultat("inconnu");
      else setErreur(messageErreur(e));
    }
  }, [params.jeton]);

  useEffect(() => {
    void verifier();
  }, [verifier]);

  const autre = (
    <Link href={PAGE_VERIFICATION} className="mt-6 inline-block text-sm font-medium text-navy underline hover:no-underline">
      Vérifier un autre document
    </Link>
  );

  if (erreur || !resultat) {
    return (
      <>
        <PageHeader title="Vérifier un document" />
        {erreur ? (
          <ErrorState message={erreur} onRetry={() => void verifier()} />
        ) : (
          <LoadingState label="Vérification en cours…" />
        )}
      </>
    );
  }

  if (resultat === "inconnu") {
    return (
      <>
        <PageHeader title="Vérifier un document" />
        <div role="alert" className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-status-red md:p-6">
          <p className="text-lg font-semibold">Document inconnu</p>
          <p className="mt-1 text-sm">
            Aucun document de l&rsquo;ISSEG ne porte ce code. Si vous l&rsquo;avez recopié, vérifiez chaque caractère. Si
            vous avez scanné le QR code, ne vous fiez pas à ce document et contactez l&rsquo;ISSEG.
          </p>
        </div>
        {autre}
      </>
    );
  }

  const { titre, texte, cadre, Icone } = verdict(resultat);
  return (
    <>
      <PageHeader title="Vérifier un document" />
      <div role="status" className={`mt-4 flex items-start gap-3 rounded-2xl border p-4 md:p-6 ${cadre}`}>
        <Icone size={28} strokeWidth={1.75} className="flex-shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-lg font-semibold">{titre}</p>
          <p className="mt-1 text-sm">{texte}</p>
        </div>
      </div>

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-comparaison">
        <h2 id="titre-comparaison" className="text-base font-semibold text-navy">
          Comparez avec le document que vous avez en main
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <DetailItem label="Numéro">{resultat.numero}</DetailItem>
          <DetailItem label="Type">{resultat.type}</DetailItem>
          <DetailItem label={resultat.sha256 ? "PDF établi le" : "Demandé le"}>{formatDate(resultat.date)}</DetailItem>
        </dl>
        <p className="mt-4 text-sm text-navy/70">
          Un QR code peut être recopié sur un faux : le numéro doit être identique et le type doit correspondre. La date
          imprimée, celle de la demande, peut être un peu plus ancienne. Le nom du titulaire et le contenu ne sont pas
          affichés ici : en cas de doute, contactez l&rsquo;ISSEG.
        </p>
      </section>

      {resultat.sha256 && <ComparerPdf sha256={resultat.sha256} revoque={!!resultat.revoqueLe} />}
      {autre}
    </>
  );
}
