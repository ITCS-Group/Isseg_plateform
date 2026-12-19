"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bookmark, Pencil, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { OuvrageResponseDto, ReservationResponseDto } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../../_lib/permissions";
import { STATUT_OUVRAGE_LABELS, STATUT_OUVRAGE_STYLES, formatDate } from "../../_lib/labels";
import { mutationErrorMessage, useResource } from "../../_lib/useResource";
import { BackLink } from "../../_components/BackLink";
import { ErrorState, LoadingState } from "../../_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "../../_components/ui";

type ActionStatus = "idle" | "loading" | "error";

/**
 * Fiche d'un ouvrage — GET /ouvrages/:id.
 * - Rôles de gestion : modifier (lien) et supprimer (DELETE, confirmation
 *   en ligne — refusé par le backend en cas d'emprunt en cours).
 * - ETUDIANT / ENSEIGNANT : réserver (POST /reservations) lorsque plus aucun
 *   exemplaire n'est disponible ; le backend refuse la réservation d'un
 *   ouvrage encore disponible (409), d'où le message d'orientation.
 */
export default function OuvrageDetailPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();
  const roles = user?.roles ?? [];
  const peutGerer = hasBibliothequeCapability(roles, "ouvrages", "manage");
  const peutReserver = hasBibliothequeCapability(roles, "reservations", "create");

  const { data: ouvrage, status, error, reload } = useResource<OuvrageResponseDto>(
    `/ouvrages/${params.id}`,
    accessToken,
  );

  const [reservationStatus, setReservationStatus] = useState<ActionStatus>("idle");
  const [reservationError, setReservationError] = useState("");
  const [reservation, setReservation] = useState<ReservationResponseDto | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteStatus, setDeleteStatus] = useState<ActionStatus>("idle");
  const [deleteError, setDeleteError] = useState("");

  async function handleReserver() {
    if (!accessToken) return;
    setReservationStatus("loading");
    setReservationError("");
    try {
      const created = await apiFetch<ReservationResponseDto>("/reservations", {
        method: "POST",
        token: accessToken,
        body: { ouvrageId: params.id },
      });
      setReservation(created);
      setReservationStatus("idle");
    } catch (e) {
      setReservationError(mutationErrorMessage(e));
      setReservationStatus("error");
    }
  }

  async function handleDelete() {
    if (!accessToken) return;
    setDeleteStatus("loading");
    setDeleteError("");
    try {
      await apiFetch<void>(`/ouvrages/${params.id}`, { method: "DELETE", token: accessToken });
      router.push("/bibliotheque/ouvrages");
    } catch (e) {
      setDeleteError(mutationErrorMessage(e));
      setDeleteStatus("error");
      setConfirmDelete(false);
    }
  }

  return (
    <div>
      <BackLink href="/bibliotheque/ouvrages" label="Retour au catalogue" />

      {status === "loading" && <LoadingState label="Chargement de l'ouvrage…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && ouvrage && (
        <>
          <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <h1 className="break-words text-xl font-semibold text-navy">{ouvrage.titre}</h1>
              <p className="mt-1 text-sm text-navy/60">{ouvrage.auteur}</p>
              <div className="mt-2">
                <StatusBadge
                  label={STATUT_OUVRAGE_LABELS[ouvrage.statut]}
                  className={STATUT_OUVRAGE_STYLES[ouvrage.statut]}
                />
              </div>
            </div>
            {peutGerer && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Link href={`/bibliotheque/ouvrages/${ouvrage.id}/modifier`} className={SECONDARY_BUTTON_CLASS}>
                  <Pencil size={16} strokeWidth={1.75} />
                  Modifier
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={deleteStatus === "loading"}
                  className={DANGER_BUTTON_CLASS}
                >
                  <Trash2 size={16} strokeWidth={1.75} />
                  Supprimer
                </button>
              </div>
            )}
          </div>

          {confirmDelete && (
            <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4" role="alertdialog" aria-labelledby="confirm-delete-title">
              <p id="confirm-delete-title" className="text-sm font-medium text-navy">
                Supprimer définitivement « {ouvrage.titre} » du catalogue ?
              </p>
              <p className="mt-1 text-sm text-navy/60">
                Cette action est impossible tant qu&rsquo;un emprunt est en cours sur cet ouvrage.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={handleDelete} disabled={deleteStatus === "loading"} className={DANGER_BUTTON_CLASS}>
                  {deleteStatus === "loading" ? "Suppression…" : "Confirmer la suppression"}
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className={SECONDARY_BUTTON_CLASS}>
                  Annuler
                </button>
              </div>
            </div>
          )}
          {deleteError && <ErrorState message={deleteError} />}

          <section className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <h2 className="text-base font-semibold text-navy">Disponibilité</h2>
            <p className="mt-2 text-2xl font-semibold text-navy">
              {ouvrage.exemplairesDisponibles}
              <span className="text-base font-normal text-navy/60"> / {ouvrage.nombreExemplaires} exemplaire(s)</span>
            </p>
            <p className="mt-1 text-sm text-navy/60">
              Emplacement : {ouvrage.sectionNom} · {ouvrage.salle} · étagère {ouvrage.etagere}
            </p>

            {peutReserver && (
              <div className="mt-4">
                {reservation ? (
                  <SuccessMessage>
                    Réservation enregistrée le {formatDate(reservation.dateReservation)}. La bibliothèque vous
                    contactera dès qu&rsquo;un exemplaire sera rendu.
                  </SuccessMessage>
                ) : ouvrage.exemplairesDisponibles > 0 ? (
                  <p className="text-sm text-navy/70">
                    Des exemplaires sont disponibles : présentez-vous au comptoir de la bibliothèque avec la cote{" "}
                    <span className="font-medium text-navy">{ouvrage.cote}</span> pour le consulter sur place.
                  </p>
                ) : (
                  <>
                    <p className="text-sm text-navy/70">
                      Aucun exemplaire n&rsquo;est disponible pour le moment. Vous pouvez le réserver.
                    </p>
                    <button
                      type="button"
                      onClick={handleReserver}
                      disabled={reservationStatus === "loading"}
                      className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
                    >
                      <Bookmark size={16} strokeWidth={1.75} />
                      {reservationStatus === "loading" ? "Réservation…" : "Réserver cet ouvrage"}
                    </button>
                    {reservationStatus === "error" && <ErrorState message={reservationError} />}
                  </>
                )}
              </div>
            )}
          </section>

          <section className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <h2 className="text-base font-semibold text-navy">Notice</h2>
            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <DetailItem label="Cote">{ouvrage.cote}</DetailItem>
              <DetailItem label="ISBN">{ouvrage.isbn ?? "—"}</DetailItem>
              <DetailItem label="Classification Dewey">{ouvrage.classificationDewey ?? "—"}</DetailItem>
              <DetailItem label="Éditeur">{ouvrage.editeur}</DetailItem>
              <DetailItem label="Année d'édition">{ouvrage.anneeEdition}</DetailItem>
              <DetailItem label="Section">{ouvrage.sectionNom}</DetailItem>
              <DetailItem label="Matières">{ouvrage.matieres.join(", ") || "—"}</DetailItem>
              <DetailItem label="Ajouté le">{formatDate(ouvrage.createdAt)}</DetailItem>
              <DetailItem label="Mis à jour le">{formatDate(ouvrage.updatedAt)}</DetailItem>
            </dl>
          </section>
        </>
      )}
    </div>
  );
}
