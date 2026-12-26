"use client";

import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { AbonneResponseDto, CreateAbonneBody, TypeAbonne } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../_lib/permissions";
import { TYPE_ABONNE_LABELS, formatDate, isUuid } from "../_lib/labels";
import { mutationErrorMessage } from "../_lib/useResource";
import { PageHeader } from "../_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "../_components/FetchStates";
import { Forbidden } from "../_components/Forbidden";
import { PaginationBar } from "../_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "../_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

const TYPES = Object.keys(TYPE_ABONNE_LABELS) as TypeAbonne[];

function ActifBadge({ actif }: { actif: boolean }) {
  return actif ? (
    <StatusBadge label="Actif" className="bg-status-green/10 text-status-green" />
  ) : (
    <StatusBadge label="Inactif" className="bg-status-red/10 text-status-red" />
  );
}

/**
 * Abonnés — GET /abonnes (paginé, sans filtre côté API) et POST /abonnes.
 * Réservé aux rôles de gestion de la bibliothèque. Les étudiants sont
 * censés être abonnés automatiquement à l'inscription ; la création
 * manuelle vise surtout le personnel.
 */
export default function AbonnesPage() {
  const { accessToken, user } = useAuthStore();
  const peutGerer = hasBibliothequeCapability(user?.roles ?? [], "abonnes", "manage");

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<AbonneResponseDto>("/abonnes", {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken && peutGerer,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [utilisateurId, setUtilisateurId] = useState("");
  const [typeAbonne, setTypeAbonne] = useState<TypeAbonne>("ENSEIGNANT");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [success, setSuccess] = useState("");

  if (!peutGerer) {
    return <Forbidden backHref="/bibliotheque" backLabel="Retour au tableau de bord" />;
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setSubmitError("");
    setSuccess("");
    if (!isUuid(utilisateurId)) {
      setSubmitError("L'identifiant utilisateur doit être un identifiant (UUID) valide.");
      return;
    }
    setSubmitting(true);
    const body: CreateAbonneBody = { utilisateurId: utilisateurId.trim(), typeAbonne };
    try {
      const created = await apiFetch<AbonneResponseDto>("/abonnes", { method: "POST", token: accessToken, body });
      setSuccess(
        `${created.utilisateurPrenom} ${created.utilisateurNom} est désormais abonné(e) (${TYPE_ABONNE_LABELS[created.typeAbonne]}).`,
      );
      setUtilisateurId("");
      setFormOpen(false);
      // Liste triée par date de création décroissante : le nouvel abonné apparaît en page 1.
      if (meta && meta.page !== 1) setPage(1);
      else refetch();
    } catch (err) {
      setSubmitError(mutationErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Abonnés"
        description="Personnes autorisées à emprunter ou réserver des ouvrages."
        action={
          !formOpen ? (
            <button type="button" onClick={() => setFormOpen(true)} className={PRIMARY_BUTTON_CLASS}>
              <Plus size={16} strokeWidth={2} />
              Nouvel abonné
            </button>
          ) : undefined
        }
      />

      {success && <SuccessMessage>{success}</SuccessMessage>}

      {formOpen && (
        <Formulaire onSubmit={handleCreate} className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-base font-semibold text-navy">Inscrire un abonné</h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setSubmitError("");
              }}
              aria-label="Fermer le formulaire"
              className="text-navy/50 hover:text-navy"
            >
              <X size={18} />
            </button>
          </div>
          <fieldset disabled={submitting} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <legend className="sr-only">Informations de l&rsquo;abonné</legend>
            <Field
              label="Identifiant de l'utilisateur"
              htmlFor="utilisateurId"
              required
              hint="Identifiant technique (UUID) du compte utilisateur — à demander à l'administrateur."
            >
              <input
                id="utilisateurId"
                required
                value={utilisateurId}
                onChange={(e) => setUtilisateurId(e.target.value)}
                placeholder="xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx"
                className={`${INPUT_CLASS} font-mono`}
              />
            </Field>
            <Field label="Catégorie d'abonné" htmlFor="typeAbonne" required hint="Détermine la durée et le nombre d'emprunts.">
              <select
                id="typeAbonne"
                value={typeAbonne}
                onChange={(e) => setTypeAbonne(e.target.value as TypeAbonne)}
                className={INPUT_CLASS}
              >
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_ABONNE_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
          </fieldset>
          {submitError && <ErrorState message={submitError} />}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setSubmitError("");
              }}
              className={SECONDARY_BUTTON_CLASS}
            >
              Annuler
            </button>
            <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Enregistrement…" : "Inscrire l'abonné"}
            </button>
          </div>
        </Formulaire>
      )}

      {status === "loading" && <LoadingState label="Chargement des abonnés…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && <EmptyState message="Aucun abonné pour le moment." />}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((a) => (
              <li key={a.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate font-medium text-navy">
                    {a.utilisateurPrenom} {a.utilisateurNom}
                  </p>
                  <ActifBadge actif={a.statutActif} />
                </div>
                <p className="mt-1 text-sm text-navy/60">{TYPE_ABONNE_LABELS[a.typeAbonne]}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-navy/60">
                  <dt>Emprunts max</dt>
                  <dd className="text-navy">{a.limiteEmprunts}</dd>
                  <dt>Durée de prêt</dt>
                  <dd className="text-navy">{a.dureePretJours} jours</dd>
                  <dt>Abonné depuis</dt>
                  <dd className="text-navy">{formatDate(a.dateDebut)}</dd>
                  <dt>Fin d&rsquo;abonnement</dt>
                  <dd className="text-navy">{formatDate(a.dateFin)}</dd>
                </dl>
              </li>
            ))}
          </ul>

          {/* Tablette et desktop : tableau */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Nom</th>
                  <th className="px-4 py-3 font-medium">Catégorie</th>
                  <th className="px-4 py-3 font-medium">Emprunts max</th>
                  <th className="px-4 py-3 font-medium">Durée de prêt</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Abonné depuis</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Fin</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-4 py-3 font-medium text-navy">
                      {a.utilisateurPrenom} {a.utilisateurNom}
                    </td>
                    <td className="px-4 py-3 text-navy/70">{TYPE_ABONNE_LABELS[a.typeAbonne]}</td>
                    <td className="px-4 py-3 text-navy/70">{a.limiteEmprunts}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{a.dureePretJours} jours</td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                      {formatDate(a.dateDebut)}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                      {formatDate(a.dateFin)}
                    </td>
                    <td className="px-4 py-3">
                      <ActifBadge actif={a.statutActif} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="abonné(s)" />}
        </>
      )}
    </div>
  );
}
