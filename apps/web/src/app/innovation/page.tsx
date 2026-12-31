"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import type { SessionCertifiante } from "@/lib/types/certifications";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_CERTIFICATIONS, gereCertifications, PAGE_CERTIFICATIONS, pageSession } from "./_lib/certifications";

/** Sessions certifiantes, les plus récentes d'abord — GET /certifications/sessions. */
export default function CertificationsPage() {
  const { accessToken, user } = useAuthStore();
  const gestion = gereCertifications(user?.roles);
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<SessionCertifiante>(
    `${API_CERTIFICATIONS}/sessions`,
    { token: accessToken, limit: 20, params: q ? { q } : {}, enabled: !!accessToken },
  );

  function chercher(valeur: string) {
    setQ(valeur);
    setPage(1);
  }

  function rechercher(e: FormEvent) {
    e.preventDefault();
    chercher(saisie.trim());
  }

  return (
    <div>
      <PageHeader
        title="Certifications"
        description="Sessions du Centre d'innovation pédagogique : présences, résultats et certificats."
        action={gestion && <LinkButton href={`${PAGE_CERTIFICATIONS}/sessions/nouvelle`}>Ouvrir une session</LinkButton>}
      />
      <Formulaire
        onSubmit={rechercher}
        role="search"
        className="mt-6 flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Field label="Intitulé" htmlFor="recherche">
            <input
              id="recherche"
              type="search"
              maxLength={100}
              value={saisie}
              onChange={(e) => {
                setSaisie(e.target.value);
                if (e.target.value === "" && q) chercher("");
              }}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <button type="submit" className={SECONDARY_BUTTON_CLASS}>
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          Rechercher
        </button>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des sessions…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={q ? "Aucune session ne correspond à cette recherche." : "Aucune session enregistrée."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {data.map((s) => (
              <li key={s.id} className="min-w-0">
                <Link
                  href={pageSession(s.id)}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="block break-words font-medium text-navy">{s.intitule}</span>
                  <span className="mt-1 block text-sm text-navy/60">
                    Du {formatDate(s.dateDebut)} au {formatDate(s.dateFin)} · {s.participants} participant(s)
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="session(s)" />}
        </>
      )}
    </div>
  );
}
