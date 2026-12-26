"use client";

import { useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { FicheHeader } from "@/app/admin/referentiels/_components/FicheHeader";
import { changedFields, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { CreateSectionBody, SectionAcademique, UpdateSectionBody } from "@/lib/types/sections";
import { ChefSection } from "./ChefSection";
import { FilieresSection } from "./FilieresSection";
import { gereLesSections, litLesFilieres } from "./roles";
import { SectionBadges } from "./SectionBadges";
import { SectionForm } from "./SectionForm";

/**
 * Fiche d'une section : informations, chef, filières rattachées, désactivation.
 * L'API n'a pas de suppression, une section fermée se désactive.
 */
export function SectionFiche({ id, base }: { id: string; base: string }) {
  const { user, accessToken } = useAuthStore();
  const gestion = gereLesSections(user?.roles);
  const chemin = `/sections/${id}`;
  const { data: section, status, error, reload, setData } = useResource<SectionAcademique>(chemin, accessToken);
  const modification = useSubmit();
  const etat = useSubmit();
  const [enCours, setEnCours] = useState<"" | "modification" | "etat">("");
  const [message, setMessage] = useState("");

  function ouvrir(suivant: typeof enCours) {
    modification.reset();
    etat.reset();
    setMessage("");
    setEnCours(suivant);
  }

  function terminer(maj: SectionAcademique, texte: string) {
    setData(maj);
    setEnCours("");
    setMessage(texte);
  }

  async function enregistrer(valeurs: CreateSectionBody) {
    if (!section) return;
    const { code, libelle, operationnelle, departement } = section;
    const body: UpdateSectionBody = changedFields(
      { code, libelle, operationnelle, departementId: departement.id },
      valeurs,
    );
    if (Object.keys(body).length === 0) {
      ouvrir("");
      return;
    }
    const maj = await modification.run<SectionAcademique>(chemin, "PATCH", body);
    if (maj) terminer(maj, "Modifications enregistrées.");
  }

  async function changerEtat(actif: boolean) {
    const maj = await etat.run<SectionAcademique>(chemin, "PATCH", { actif });
    if (maj) terminer(maj, actif ? "Section réactivée." : "Section désactivée.");
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux sections" />

      {status === "loading" && <LoadingState label="Chargement de la section…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && section && (
        <>
          <FicheHeader
            title={section.libelle}
            subtitle={`Section ${section.code}`}
            badges={<SectionBadges section={section} />}
            editing={!gestion || enCours === "modification"}
            onEdit={() => ouvrir("modification")}
          />
          {message && <SuccessMessage>{message}</SuccessMessage>}

          {enCours === "modification" ? (
            <SectionForm
              initial={section}
              submitLabel="Enregistrer les modifications"
              submitting={modification.submitting}
              apiError={modification.error}
              onSubmit={enregistrer}
              onCancel={() => ouvrir("")}
            />
          ) : (
            <>
              <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
                <h2 className="text-base font-semibold text-navy">Informations</h2>
                <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <DetailItem label="Département">{section.departement.nom}</DetailItem>
                  <DetailItem label="Fonctionnement">
                    {section.operationnelle ? "En fonctionnement" : "Prévue, pas encore en fonctionnement"}
                  </DetailItem>
                  <DetailItem label="Créée le">{formatDateTime(section.createdAt)}</DetailItem>
                  <DetailItem label="Mise à jour le">{formatDateTime(section.updatedAt)}</DetailItem>
                </dl>
              </section>

              <ChefSection section={section} gestion={gestion} onChange={terminer} />
              {litLesFilieres(user?.roles) && <FilieresSection sectionId={section.id} />}

              {gestion && (
                <section
                  aria-labelledby="titre-etat"
                  className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
                >
                  <h2 id="titre-etat" className="text-base font-semibold text-navy">
                    {section.actif ? "Fermeture de la section" : "Section désactivée"}
                  </h2>
                  <p className="mt-1 text-sm text-navy/60">
                    {section.actif
                      ? "Une section fermée se désactive : rien n'est supprimé et vous pourrez la réactiver."
                      : "Son chef n'y a plus accès et aucune filière ne peut y être rattachée."}
                  </p>
                  {enCours !== "etat" && (
                    <button
                      type="button"
                      onClick={() => ouvrir("etat")}
                      className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
                    >
                      {section.actif ? "Désactiver la section" : "Réactiver la section"}
                    </button>
                  )}
                  {enCours === "etat" && (
                    <ConfirmPanel
                      id="etat-section"
                      tone={section.actif ? "danger" : "primary"}
                      title={`${section.actif ? "Désactiver" : "Réactiver"} la section « ${section.libelle} » ?`}
                      confirmLabel={section.actif ? "Confirmer la désactivation" : "Confirmer la réactivation"}
                      pendingLabel="Enregistrement…"
                      pending={etat.submitting}
                      onConfirm={() => changerEtat(!section.actif)}
                      onCancel={() => ouvrir("")}
                    >
                      {section.actif
                        ? "Le chef de section perd l'accès à la section. Les notes qui attendent sa validation resteront en attente ; les filières restent rattachées."
                        : "Le chef de section retrouve l'accès aux notes des filières rattachées."}
                    </ConfirmPanel>
                  )}
                  {etat.error && <ErrorState message={etat.error} />}
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
