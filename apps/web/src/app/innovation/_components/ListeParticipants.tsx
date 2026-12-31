"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import type { ParticipantCertification } from "@/lib/types/certifications";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import {
  API_CERTIFICATIONS,
  badgeResultat,
  pageParticipant,
  phraseAssiduite,
  phraseCertificat,
  RESULTATS,
} from "../_lib/certifications";

/** Participants d'une session : assiduité, résultat, certificat — GET /certifications/sessions/:id/participants. */
export function ListeParticipants({ sessionId }: { sessionId: string }) {
  const { accessToken } = useAuthStore();
  const [resultat, setResultat] = useState("");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ParticipantCertification>(
    `${API_CERTIFICATIONS}/sessions/${sessionId}/participants`,
    {
      token: accessToken,
      limit: 20,
      params: { ...(q && { q }), ...(resultat && { resultat }) },
      enabled: !!accessToken,
    },
  );

  /** Tout changement de filtre revient à la première page. */
  function filtrer(appliquer: () => void) {
    appliquer();
    setPage(1);
  }

  function rechercher(e: FormEvent) {
    e.preventDefault();
    filtrer(() => setQ(saisie.trim()));
  }

  return (
    <section className="mt-6" aria-labelledby="titre-participants">
      <h2 id="titre-participants" className="text-base font-semibold text-navy">
        Participants
      </h2>
      <Formulaire
        onSubmit={rechercher}
        role="search"
        className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
      >
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Nom ou prénom" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </div>
        <Field label="Résultat" htmlFor="filtre-resultat">
          <select
            id="filtre-resultat"
            value={resultat}
            onChange={(e) => filtrer(() => setResultat(e.target.value))}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {Object.entries(RESULTATS).map(([valeur, label]) => (
              <option key={valeur} value={valeur}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des participants…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={q || resultat ? "Aucun participant ne correspond." : "Aucun participant inscrit."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((p) => (
              <li key={p.id}>
                <Link
                  href={pageParticipant(p.id)}
                  className="flex flex-col gap-2 p-4 hover:bg-page sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium text-navy">
                      {p.nom} {p.prenom}
                    </span>
                    <span className="block text-xs text-navy/60">{phraseAssiduite(p.assiduite)}</span>
                    {p.certificat && (
                      <span className="block break-words text-xs text-navy/60">{phraseCertificat(p.certificat)}</span>
                    )}
                  </span>
                  <span className="flex-shrink-0">
                    <StatusBadge {...badgeResultat(p.reussi)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="participant(s)" />}
        </>
      )}
    </section>
  );
}
