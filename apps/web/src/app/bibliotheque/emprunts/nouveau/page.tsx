"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Info, Search } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type {
  AbonneResponseDto,
  CreateEmpruntBody,
  EmpruntResponseDto,
  OuvrageResponseDto,
} from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../../_lib/permissions";
import { TYPE_ABONNE_LABELS, formatDate } from "../../_lib/labels";
import { mutationErrorMessage } from "../../_lib/useResource";
import { BackLink } from "../../_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "../../_components/FetchStates";
import { Forbidden } from "../../_components/Forbidden";
import { PageHeader } from "../../_components/PageHeader";
import { PaginationBar } from "../../_components/PaginationBar";
import {
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "../../_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

function SelectButton({ selected, disabled, onClick }: { selected: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 ${
        selected ? "bg-navy text-white" : "border border-navy/20 text-navy hover:bg-page"
      }`}
    >
      {selected && <Check size={14} strokeWidth={2} />}
      {selected ? "Sélectionné" : "Choisir"}
    </button>
  );
}

/**
 * Création d'un emprunt — POST /emprunts { ouvrageId, emprunteurId }.
 * Parcours en deux choix : l'ouvrage (recherche GET /ouvrages) puis
 * l'abonné (GET /abonnes, paginé — l'API ne propose pas de recherche
 * d'abonné). Le backend contrôle disponibilité, abonnement actif, type
 * d'abonné autorisé au prêt à domicile, régularité de l'étudiant et quota :
 * ses messages de refus sont affichés tels quels.
 */
export default function NouvelEmpruntPage() {
  const { accessToken, user } = useAuthStore();
  const peutGerer = hasBibliothequeCapability(user?.roles ?? [], "emprunts", "manage");

  const [draftQ, setDraftQ] = useState("");
  const [q, setQ] = useState("");
  const ouvrages = usePaginatedFetch<OuvrageResponseDto>("/ouvrages", {
    token: accessToken,
    limit: 10,
    params: q ? { q } : {},
    enabled: !!accessToken && peutGerer && q.length > 0,
  });

  const abonnes = usePaginatedFetch<AbonneResponseDto>("/abonnes", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken && peutGerer,
  });

  const [ouvrage, setOuvrage] = useState<OuvrageResponseDto | null>(null);
  const [abonne, setAbonne] = useState<AbonneResponseDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [created, setCreated] = useState<EmpruntResponseDto | null>(null);

  if (!peutGerer) {
    return <Forbidden backHref="/bibliotheque/emprunts" backLabel="Retour aux emprunts" />;
  }

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    setQ(draftQ.trim());
    ouvrages.setPage(1);
  }

  async function handleSubmit() {
    if (!accessToken || !ouvrage || !abonne) return;
    setSubmitting(true);
    setSubmitError("");
    const body: CreateEmpruntBody = { ouvrageId: ouvrage.id, emprunteurId: abonne.utilisateurId };
    try {
      const result = await apiFetch<EmpruntResponseDto>("/emprunts", { method: "POST", token: accessToken, body });
      setCreated(result);
    } catch (e) {
      setSubmitError(mutationErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setCreated(null);
    setOuvrage(null);
    setAbonne(null);
    setSubmitError("");
    setDraftQ("");
    setQ("");
  }

  if (created) {
    return (
      <div>
        <BackLink href="/bibliotheque/emprunts" label="Retour aux emprunts" />
        <div className="mt-4">
          <PageHeader title="Emprunt enregistré" />
        </div>
        <SuccessMessage>
          « {created.ouvrageTitre} » est prêté à {created.emprunteurPrenom} {created.emprunteurNom}. Retour prévu le{" "}
          <strong>{formatDate(created.dateRetourPrevue)}</strong>.
        </SuccessMessage>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={reset} className={PRIMARY_BUTTON_CLASS}>
            Enregistrer un autre emprunt
          </button>
          <Link href="/bibliotheque/emprunts" className={SECONDARY_BUTTON_CLASS}>
            Voir la liste des emprunts
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <BackLink href="/bibliotheque/emprunts" label="Retour aux emprunts" />
      <div className="mt-4">
        <PageHeader title="Nouvel emprunt" description="Choisissez l'ouvrage, puis l'abonné emprunteur." />
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-2xl border border-gold/40 bg-gold/10 p-4 text-sm text-navy">
        <Info size={18} strokeWidth={1.75} className="mt-0.5 flex-shrink-0" />
        <p>
          Le prêt à domicile est réservé aux catégories d&rsquo;abonnés autorisées par la configuration (enseignants
          au lancement). La régularité des étudiants et le nombre d&rsquo;emprunts autorisés sont vérifiés
          automatiquement à l&rsquo;enregistrement.
        </p>
      </div>

      {/* Étape 1 — ouvrage */}
      <section className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="etape-ouvrage">
        <h2 id="etape-ouvrage" className="text-base font-semibold text-navy">
          1. Ouvrage
        </h2>
        {ouvrage && (
          <p className="mt-1 text-sm text-status-green">
            Sélectionné : <span className="font-medium">{ouvrage.titre}</span> ({ouvrage.cote})
          </p>
        )}
        <Formulaire onSubmit={handleSearch} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end" role="search">
          <div className="min-w-0 flex-1">
            <label htmlFor="recherche-ouvrage" className="text-sm font-medium text-navy">
              Titre ou auteur
            </label>
            <input
              id="recherche-ouvrage"
              type="search"
              value={draftQ}
              onChange={(e) => setDraftQ(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <button type="submit" disabled={draftQ.trim().length === 0} className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} />
            Rechercher
          </button>
        </Formulaire>

        {q && ouvrages.status === "loading" && <LoadingState label="Recherche en cours…" />}
        {q && ouvrages.status === "error" && <ErrorState message={ouvrages.error} onRetry={ouvrages.refetch} />}
        {q && ouvrages.status === "ready" && ouvrages.data && ouvrages.data.length === 0 && (
          <EmptyState message="Aucun ouvrage ne correspond à cette recherche." />
        )}
        {q && ouvrages.status === "ready" && ouvrages.data && ouvrages.data.length > 0 && (
          <>
            <ul className="mt-4 divide-y divide-navy/5 rounded-xl border border-navy/10">
              {ouvrages.data.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-navy">{o.titre}</p>
                    <p className="truncate text-xs text-navy/60">
                      {o.auteur} · {o.cote} · {o.exemplairesDisponibles}/{o.nombreExemplaires} disponible(s)
                    </p>
                  </div>
                  <SelectButton
                    selected={ouvrage?.id === o.id}
                    disabled={o.exemplairesDisponibles < 1}
                    onClick={() => setOuvrage(o)}
                  />
                </li>
              ))}
            </ul>
            {ouvrages.meta && (
              <PaginationBar meta={ouvrages.meta} onPageChange={ouvrages.setPage} itemLabel="ouvrage(s)" />
            )}
          </>
        )}
      </section>

      {/* Étape 2 — abonné */}
      <section className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="etape-abonne">
        <h2 id="etape-abonne" className="text-base font-semibold text-navy">
          2. Abonné emprunteur
        </h2>
        {abonne && (
          <p className="mt-1 text-sm text-status-green">
            Sélectionné :{" "}
            <span className="font-medium">
              {abonne.utilisateurPrenom} {abonne.utilisateurNom}
            </span>{" "}
            ({TYPE_ABONNE_LABELS[abonne.typeAbonne]})
          </p>
        )}

        {abonnes.status === "loading" && <LoadingState label="Chargement des abonnés…" />}
        {abonnes.status === "error" && <ErrorState message={abonnes.error} onRetry={abonnes.refetch} />}
        {abonnes.status === "ready" && abonnes.data && abonnes.data.length === 0 && (
          <EmptyState message="Aucun abonné enregistré. Créez d'abord un profil abonné." />
        )}
        {abonnes.status === "ready" && abonnes.data && abonnes.data.length > 0 && (
          <>
            <ul className="mt-4 divide-y divide-navy/5 rounded-xl border border-navy/10">
              {abonnes.data.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-navy">
                      {a.utilisateurPrenom} {a.utilisateurNom}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-navy/60">
                      <span>{TYPE_ABONNE_LABELS[a.typeAbonne]}</span>
                      <span>· {a.limiteEmprunts} emprunt(s) max</span>
                      {!a.statutActif && (
                        <StatusBadge label="Inactif" className="bg-status-red/10 text-status-red" />
                      )}
                    </p>
                  </div>
                  <SelectButton
                    selected={abonne?.id === a.id}
                    disabled={!a.statutActif}
                    onClick={() => setAbonne(a)}
                  />
                </li>
              ))}
            </ul>
            {abonnes.meta && <PaginationBar meta={abonnes.meta} onPageChange={abonnes.setPage} itemLabel="abonné(s)" />}
          </>
        )}
      </section>

      {/* Validation */}
      <section className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="etape-validation">
        <h2 id="etape-validation" className="text-base font-semibold text-navy">
          3. Validation
        </h2>
        {!ouvrage || !abonne ? (
          <p className="mt-2 text-sm text-navy/60">Sélectionnez un ouvrage et un abonné pour enregistrer l&rsquo;emprunt.</p>
        ) : (
          <p className="mt-2 text-sm text-navy">
            Prêter « <span className="font-medium">{ouvrage.titre}</span> » à{" "}
            <span className="font-medium">
              {abonne.utilisateurPrenom} {abonne.utilisateurNom}
            </span>{" "}
            pour {abonne.dureePretJours} jours.
          </p>
        )}
        {submitError && <ErrorState message={submitError} />}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!ouvrage || !abonne || submitting}
          className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
        >
          {submitting ? "Enregistrement…" : "Enregistrer l'emprunt"}
        </button>
      </section>
    </div>
  );
}
