"use client";

import { useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { FicheHeader } from "@/app/admin/referentiels/_components/FicheHeader";
import {
  changedFields,
  formatDate,
  formatDateTime,
  toDateInputValue,
} from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, SECONDARY_BUTTON_CLASS, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { ContenuEnseignant, ContenuFiche, FichePersonnel } from "@/lib/types/personnel";
import type { SousServiceIT } from "@/lib/types/support-it";
import { FicheEnseignant } from "../_components/FicheEnseignant";
import { FicheForm } from "../_components/FicheForm";
import { FicheTechnicien } from "../_components/FicheTechnicien";
import { PAGE_PERSONNEL, STATUTS_EMPLOI } from "../_lib/personnel";

/** Fiche du personnel : lecture, modification, départ et retour. L'API n'a pas de suppression. */
export default function FichePersonnelPage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const chemin = `/personnels/${params.id}`;
  const { data: fiche, status, error, reload, setData } = useResource<FichePersonnel>(chemin, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [enCours, setEnCours] = useState<"" | "modification" | "enseignant" | "technicien" | "situation">("");
  const [message, setMessage] = useState("");

  function ouvrir(suivant: typeof enCours) {
    reset();
    setMessage("");
    setEnCours(suivant);
  }

  async function envoyer(body: Partial<ContenuFiche> | { actif: boolean }, texte: string) {
    afficher(await run<FichePersonnel>(chemin, "PATCH", body), texte);
  }

  function afficher(maj: FichePersonnel | null, texte: string) {
    if (!maj) return;
    setData(maj);
    setEnCours("");
    setMessage(texte);
  }

  async function enregistrerEnseignant(contenu: ContenuEnseignant) {
    const actuel = fiche?.enseignant;
    if (actuel && actuel.specialite === contenu.specialite && actuel.grade === contenu.grade) return ouvrir("");
    afficher(
      await run<FichePersonnel>(`${chemin}/enseignant`, "PUT", contenu),
      actuel ? "Spécialité et grade enregistrés." : "La personne est enregistrée comme enseignant.",
    );
  }

  async function enregistrerTechnicien(sousService: SousServiceIT) {
    const actuel = fiche?.technicien;
    if (actuel?.sousService === sousService) return ouvrir("");
    afficher(
      await run<FichePersonnel>(`${chemin}/technicien`, "PUT", { sousService }),
      actuel ? "Sous-service enregistré." : "La personne est enregistrée comme technicien.",
    );
  }

  function enregistrer(contenu: ContenuFiche) {
    if (!fiche) return;
    const { matricule, poste, statutEmploi, departement } = fiche;
    const body = changedFields<ContenuFiche>(
      {
        matricule,
        poste,
        statutEmploi,
        dateEmbauche: toDateInputValue(fiche.dateEmbauche),
        departementId: departement?.id ?? null,
      },
      contenu,
    );
    if (Object.keys(body).length === 0) ouvrir("");
    else void envoyer(body, "Modifications enregistrées.");
  }

  return (
    <div>
      <BackLink href={PAGE_PERSONNEL} label="Retour au personnel" />
      {status === "loading" && <LoadingState label="Chargement de la fiche…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && fiche && (
        <>
          <FicheHeader
            title={`${fiche.prenom} ${fiche.nom}`}
            subtitle={fiche.poste}
            badges={
              fiche.actif ? undefined : (
                <StatusBadge label="Parti ou suspendu" className="bg-status-neutral/10 text-status-neutral" />
              )
            }
            editing={enCours === "modification"}
            onEdit={() => ouvrir("modification")}
          />
          {message && <SuccessMessage>{message}</SuccessMessage>}

          {enCours === "modification" ? (
            <FicheForm
              initial={fiche}
              submitLabel="Enregistrer les modifications"
              submitting={submitting}
              apiError={refus}
              onSubmit={enregistrer}
              onCancel={() => ouvrir("")}
            />
          ) : (
            <>
              <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
                <h2 className="text-base font-semibold text-navy">Informations</h2>
                <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <DetailItem label="Matricule">{fiche.matricule}</DetailItem>
                  <DetailItem label="Statut">{STATUTS_EMPLOI[fiche.statutEmploi]}</DetailItem>
                  <DetailItem label="Département">{fiche.departement?.nom ?? "Sans département"}</DetailItem>
                  <DetailItem label="Date d'embauche">{formatDate(fiche.dateEmbauche)}</DetailItem>
                  <DetailItem label="Mise à jour le">{formatDateTime(fiche.updatedAt)}</DetailItem>
                </dl>
              </section>

              <FicheEnseignant
                fiche={fiche}
                editing={enCours === "enseignant"}
                submitting={submitting}
                apiError={refus}
                onEdit={() => ouvrir("enseignant")}
                onSubmit={(contenu) => void enregistrerEnseignant(contenu)}
                onCancel={() => ouvrir("")}
              />

              <FicheTechnicien
                fiche={fiche}
                editing={enCours === "technicien"}
                submitting={submitting}
                apiError={refus}
                onEdit={() => ouvrir("technicien")}
                onSubmit={(sousService) => void enregistrerTechnicien(sousService)}
                onCancel={() => ouvrir("")}
              />

              <section
                aria-labelledby="titre-situation"
                className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
              >
                <h2 id="titre-situation" className="text-base font-semibold text-navy">
                  {fiche.actif ? "Départ ou suspension" : "Retour de la personne"}
                </h2>
                <p className="mt-1 text-sm text-navy/60">
                  {fiche.actif
                    ? "La fiche se désactive sans être supprimée. Le compte de connexion se ferme à part, par l'administrateur."
                    : "La fiche est désactivée : la personne n'est plus proposée dans les choix et perd l'accès à son département et à ses sections."}
                </p>
                {enCours === "situation" ? (
                  <ConfirmPanel
                    id="situation"
                    tone={fiche.actif ? "danger" : "primary"}
                    title={`${fiche.actif ? "Désactiver" : "Réactiver"} la fiche de ${fiche.prenom} ${fiche.nom} ?`}
                    confirmLabel={fiche.actif ? "Confirmer la désactivation" : "Confirmer la réactivation"}
                    pendingLabel="Enregistrement…"
                    pending={submitting}
                    onConfirm={() =>
                      void envoyer({ actif: !fiche.actif }, fiche.actif ? "Fiche désactivée." : "Fiche réactivée.")
                    }
                    onCancel={() => ouvrir("")}
                  >
                    {fiche.actif
                      ? "Si la personne dirige un département ou une section, elle n'y aura plus accès : désignez quelqu'un d'autre pour que les notes continuent d'être validées."
                      : "La personne retrouve les accès liés à son département et à ses sections."}
                  </ConfirmPanel>
                ) : (
                  <button
                    type="button"
                    onClick={() => ouvrir("situation")}
                    className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
                  >
                    {fiche.actif ? "Désactiver la fiche" : "Réactiver la fiche"}
                  </button>
                )}
                {enCours === "situation" && refus && <ErrorState message={refus} />}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
