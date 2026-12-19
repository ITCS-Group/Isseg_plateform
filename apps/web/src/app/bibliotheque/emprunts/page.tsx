"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { EmpruntResponseDto, StatutEmprunt } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../_lib/permissions";
import { STATUT_EMPRUNT_LABELS, STATUT_EMPRUNT_STYLES, formatDate, formatGnf } from "../_lib/labels";
import { mutationErrorMessage } from "../_lib/useResource";
import { PageHeader } from "../_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "../_components/FetchStates";
import { PaginationBar } from "../_components/PaginationBar";
import { INPUT_CLASS, LinkButton, StatusBadge, SuccessMessage } from "../_components/ui";

const STATUTS = Object.keys(STATUT_EMPRUNT_LABELS) as StatutEmprunt[];

function estActif(e: EmpruntResponseDto): boolean {
  return e.statut === "EN_COURS" || e.statut === "EN_RETARD";
}

/**
 * Emprunts — GET /emprunts, paginé, filtrable par statut.
 * - Rôles de gestion : tous les emprunts, création (lien) et enregistrement
 *   du retour (PATCH /emprunts/:id/retour, confirmation en ligne).
 * - ETUDIANT / ENSEIGNANT : le backend ne renvoie que leurs propres
 *   emprunts ; affichage en lecture seule.
 */
export default function EmpruntsPage() {
  const { accessToken, user } = useAuthStore();
  const peutGerer = hasBibliothequeCapability(user?.roles ?? [], "emprunts", "manage");

  const [statut, setStatut] = useState<StatutEmprunt | "">("");
  const params: Record<string, string> = statut ? { statut } : {};

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<EmpruntResponseDto>("/emprunts", {
    token: accessToken,
    limit: 20,
    params,
    enabled: !!accessToken,
  });

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [retourId, setRetourId] = useState<string | null>(null);
  const [retourError, setRetourError] = useState("");
  const [retourSuccess, setRetourSuccess] = useState("");

  async function handleRetour(emprunt: EmpruntResponseDto) {
    if (!accessToken) return;
    setRetourId(emprunt.id);
    setRetourError("");
    setRetourSuccess("");
    try {
      await apiFetch<EmpruntResponseDto>(`/emprunts/${emprunt.id}/retour`, { method: "PATCH", token: accessToken });
      setRetourSuccess(`Retour de « ${emprunt.ouvrageTitre} » enregistré.`);
      setConfirmId(null);
      refetch();
    } catch (e) {
      setRetourError(mutationErrorMessage(e));
    } finally {
      setRetourId(null);
    }
  }

  function retourActions(e: EmpruntResponseDto) {
    if (!peutGerer || !estActif(e)) return null;
    if (confirmId === e.id) {
      return (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleRetour(e)}
            disabled={retourId === e.id}
            className="rounded-lg bg-navy px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
          >
            {retourId === e.id ? "Enregistrement…" : "Confirmer le retour"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmId(null)}
            className="rounded-lg border border-navy/20 px-3 py-1.5 text-xs font-medium text-navy"
          >
            Annuler
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => setConfirmId(e.id)}
        className="whitespace-nowrap rounded-lg border border-navy/20 px-3 py-1.5 text-xs font-medium text-navy hover:bg-page"
      >
        Enregistrer le retour
      </button>
    );
  }

  return (
    <div>
      <PageHeader
        title={peutGerer ? "Emprunts" : "Mes emprunts"}
        description={
          peutGerer
            ? "Suivez les prêts en cours et enregistrez les retours."
            : "Vos emprunts et leurs dates de retour prévues."
        }
        action={
          peutGerer ? (
            <LinkButton href="/bibliotheque/emprunts/nouveau">
              <Plus size={16} strokeWidth={2} />
              Nouvel emprunt
            </LinkButton>
          ) : undefined
        }
      />

      <div className="mt-6 max-w-full sm:max-w-xs">
        <label htmlFor="statut" className="text-sm font-medium text-navy">
          Statut
        </label>
        <select
          id="statut"
          value={statut}
          onChange={(e) => {
            setStatut(e.target.value as StatutEmprunt | "");
            setPage(1);
          }}
          className={INPUT_CLASS}
        >
          <option value="">Tous les statuts</option>
          {STATUTS.map((s) => (
            <option key={s} value={s}>
              {STATUT_EMPRUNT_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {retourSuccess && <SuccessMessage>{retourSuccess}</SuccessMessage>}
      {retourError && <ErrorState message={retourError} />}

      {status === "loading" && <LoadingState label="Chargement des emprunts…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState message={statut ? "Aucun emprunt avec ce statut." : "Aucun emprunt pour le moment."} />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((e) => (
              <li key={e.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/bibliotheque/ouvrages/${e.ouvrageId}`} className="min-w-0 font-medium text-navy hover:underline">
                    {e.ouvrageTitre}
                  </Link>
                  <StatusBadge label={STATUT_EMPRUNT_LABELS[e.statut]} className={STATUT_EMPRUNT_STYLES[e.statut]} />
                </div>
                {peutGerer && (
                  <p className="mt-1 truncate text-sm text-navy/60">
                    {e.emprunteurPrenom} {e.emprunteurNom}
                  </p>
                )}
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-navy/60">
                  <dt>Emprunté le</dt>
                  <dd className="text-navy">{formatDate(e.dateEmprunt)}</dd>
                  <dt>Retour prévu</dt>
                  <dd className="text-navy">{formatDate(e.dateRetourPrevue)}</dd>
                  {e.dateRetourEffectif && (
                    <>
                      <dt>Rendu le</dt>
                      <dd className="text-navy">{formatDate(e.dateRetourEffectif)}</dd>
                    </>
                  )}
                  {e.retardJours > 0 && (
                    <>
                      <dt>Retard</dt>
                      <dd className="text-status-red">
                        {e.retardJours} j · {formatGnf(e.montantPenalite)}
                      </dd>
                    </>
                  )}
                </dl>
                {peutGerer && estActif(e) && <div className="mt-3">{retourActions(e)}</div>}
              </li>
            ))}
          </ul>

          {/* Tablette et desktop : tableau */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Ouvrage</th>
                  {peutGerer && <th className="px-4 py-3 font-medium">Emprunteur</th>}
                  <th className="px-4 py-3 font-medium">Emprunté le</th>
                  <th className="px-4 py-3 font-medium">Retour prévu</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Retard / pénalité</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  {peutGerer && <th className="px-4 py-3 font-medium">Action</th>}
                </tr>
              </thead>
              <tbody>
                {data.map((e) => (
                  <tr key={e.id} className="border-b border-navy/5 align-top last:border-0">
                    <td className="max-w-xs px-4 py-3">
                      <Link href={`/bibliotheque/ouvrages/${e.ouvrageId}`} className="font-medium text-navy hover:underline">
                        {e.ouvrageTitre}
                      </Link>
                    </td>
                    {peutGerer && (
                      <td className="px-4 py-3 text-navy/70">
                        {e.emprunteurPrenom} {e.emprunteurNom}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{formatDate(e.dateEmprunt)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">
                      {formatDate(e.dateRetourPrevue)}
                      {e.dateRetourEffectif && (
                        <span className="block text-xs text-navy/50">rendu le {formatDate(e.dateRetourEffectif)}</span>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 lg:table-cell">
                      {e.retardJours > 0 ? (
                        <span className="text-status-red">
                          {e.retardJours} j · {formatGnf(e.montantPenalite)}
                        </span>
                      ) : (
                        <span className="text-navy/40">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={STATUT_EMPRUNT_LABELS[e.statut]} className={STATUT_EMPRUNT_STYLES[e.statut]} />
                    </td>
                    {peutGerer && <td className="px-4 py-3">{retourActions(e)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="emprunt(s)" />}
        </>
      )}

      {!peutGerer && (
        <p className="mt-6 text-sm text-navy/60">
          Besoin d&rsquo;un ouvrage ?{" "}
          <Link href="/bibliotheque/ouvrages" className="font-medium text-navy underline">
            Consulter le catalogue
          </Link>
        </p>
      )}
    </div>
  );
}
