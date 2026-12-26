"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage, useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { useAuthStore } from "@/lib/auth";
import { telechargerFichier } from "@/lib/fichiers";
import type { AuthentificationDetail, ReponseComparaison } from "@/lib/types/authentifications";
import { badgeAuthentification, etapes, valeurLue } from "./authentifications";
import { ConclusionForm } from "./ConclusionForm";
import { ScanForm } from "./ScanForm";
import { TableComparaison } from "./TableComparaison";

/** Demande d'authentification — GET /authentifications-diplomes/:id. `instruit` : actions de la Scolarité. */
export function FicheAuthentification({ id, base, instruit = false }: { id: string; base: string; instruit?: boolean }) {
  const { accessToken } = useAuthStore();
  const demande = useResource<AuthentificationDetail>(`/authentifications-diplomes/${id}`, accessToken);
  const d = demande.data;
  const enCours = instruit && d?.statut === "DEPOSEE";
  // Demandée par l'agent : l'API trace chaque consultation d'un diplôme délivré.
  const [diplome, setDiplome] = useState<string | null>(null);
  const comparaison = useResource<ReponseComparaison>(
    `/authentifications-diplomes/${id}/comparaison${diplome ? `?diplomeId=${diplome}` : ""}`,
    accessToken,
    enCours && diplome !== null,
  );
  const comparee = diplome !== null && comparaison.status === "ready" ? comparaison.data : null;
  const [succes, setSucces] = useState("");
  const [telechargement, setTelechargement] = useState("");

  async function telecharger(fichierId: string) {
    if (!accessToken) return;
    setTelechargement("");
    try {
      await telechargerFichier(fichierId, `diplome-presente-${id}`, accessToken);
    } catch (e) {
      setTelechargement(mutationErrorMessage(e));
    }
  }

  if (!d) {
    return (
      <div>
        <BackLink href={base} label="Retour aux demandes" />
        {demande.status === "error" ? (
          <ErrorState message={demande.error} onRetry={demande.reload} />
        ) : (
          <LoadingState label="Chargement de la demande…" />
        )}
      </div>
    );
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux demandes" />
      <div className="mt-3">
        <PageHeader
          title={`Diplôme de ${d.prenom} ${d.nom}`}
          description={`Demande de ${d.demandeur}, reçue le ${formatDate(d.createdAt)}`}
          action={<StatusBadge {...badgeAuthentification(d)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {demande.status === "error" && <ErrorState message={demande.error} onRetry={demande.reload} />}

      {d.statut !== "DEPOSEE" && (
        <section aria-labelledby="titre-resultat" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
          <h2 id="titre-resultat" className="text-base font-semibold text-navy">
            {d.statut === "CONCLUE" ? "Conclusion" : "Classée sans suite"}
          </h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DetailItem label="Le">{formatDate(d.closeLe)}</DetailItem>
            {d.referenceArchive && <DetailItem label="Registre papier">{d.referenceArchive}</DetailItem>}
          </dl>
          {d.motif && <p className="mt-4 whitespace-pre-line break-words text-sm text-navy">{d.motif}</p>}
          {d.comparaison && <TableComparaison comparaison={d.comparaison} />}
        </section>
      )}

      <section aria-labelledby="titre-presente" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <h2 id="titre-presente" className="text-base font-semibold text-navy">
          Diplôme présenté
        </h2>
        <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DetailItem label="Intitulé">{d.intitule}</DetailItem>
          <DetailItem label="Numéro">{valeurLue(d.numero)}</DetailItem>
          <DetailItem label="Date de naissance">{valeurLue(d.dateNaissance)}</DetailItem>
          <DetailItem label="Mention">{valeurLue(d.mention)}</DetailItem>
          <DetailItem label="Année universitaire">{valeurLue(d.anneeUniversitaire)}</DetailItem>
          <DetailItem label="Contact du demandeur">{valeurLue(d.contactDemandeur)}</DetailItem>
          <DetailItem label="Référence de la demande">{valeurLue(d.referenceDemande)}</DetailItem>
        </dl>
        {d.fichierId ? (
          <>
            <button
              type="button"
              onClick={() => d.fichierId && telecharger(d.fichierId)}
              className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
            >
              <Download size={16} strokeWidth={1.75} aria-hidden="true" />
              Télécharger le scan
            </button>
            {telechargement && <ErrorState message={telechargement} />}
          </>
        ) : enCours ? (
          <ScanForm
            demande={d}
            onDone={(suivante) => {
              setSucces("Scan joint.");
              demande.setData(suivante);
              // La comparaison déjà affichée ne tient pas compte du scan.
              setDiplome(null);
            }}
          />
        ) : (
          <p className="mt-4 text-sm text-navy/60">Aucun scan joint.</p>
        )}
      </section>

      {enCours && (
        <section
          aria-labelledby="titre-comparaison"
          className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
        >
          <h2 id="titre-comparaison" className="text-base font-semibold text-navy">
            Comparaison avec le diplôme délivré
          </h2>
          {diplome === null && (
            <>
              <p className="mt-1 text-sm text-navy/70">
                {d.numero
                  ? `La plateforme cherche le diplôme ${d.numero}, puis à défaut les diplômes de même nom.`
                  : "Sans numéro, la plateforme cherche les diplômes de même nom."}
              </p>
              <button type="button" onClick={() => setDiplome("")} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
                Comparer
              </button>
            </>
          )}
          {diplome !== null && comparaison.status === "loading" && <LoadingState label="Comparaison en cours…" />}
          {diplome !== null && comparaison.status === "error" && (
            <ErrorState message={comparaison.error} onRetry={comparaison.reload} />
          )}
          {comparee?.comparaison && (
            <>
              <TableComparaison comparaison={comparee.comparaison} />
              {diplome && (
                <button type="button" onClick={() => setDiplome("")} className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
                  Revenir à la recherche
                </button>
              )}
            </>
          )}
          {comparee && !comparee.comparaison && (
            <>
              <p className="mt-2 text-sm text-navy">
                {comparee.candidats.length > 0
                  ? `${d.numero ? "Aucun diplôme ne porte ce numéro. " : ""}Diplômes signés de même nom :`
                  : "Aucun diplôme de la plateforme ne correspond. S'il est plus ancien, cherchez-le au registre papier."}
              </p>
              {comparee.candidats.length > 0 && (
                <ul className="mt-3 divide-y divide-navy/10 rounded-xl border border-navy/10">
                  {comparee.candidats.map((c) => (
                    <li
                      key={c.diplomeId}
                      className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium text-navy">{c.intitule}</p>
                        <p className="mt-1 break-words text-xs text-navy/60">
                          {c.prenom} {c.nom} · {c.numero ?? "Sans numéro"} · {c.anneeLibelle}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDiplome(c.diplomeId)}
                        aria-label={`Comparer avec ${c.numero ?? c.intitule}`}
                        className={`${SECONDARY_BUTTON_CLASS} shrink-0`}
                      >
                        Comparer
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      {enCours && (
        <ConclusionForm
          // Une autre version de la demande rend caducs le refus affiché et la confirmation en cours.
          key={d.version}
          demande={d}
          comparaison={comparee?.comparaison ?? null}
          refreshing={demande.status === "loading"}
          onRefresh={demande.reload}
          onDone={(suivante, message) => {
            setSucces(message);
            demande.setData(suivante);
          }}
        />
      )}

      <Etapes etapes={etapes(d)} />
    </div>
  );
}
