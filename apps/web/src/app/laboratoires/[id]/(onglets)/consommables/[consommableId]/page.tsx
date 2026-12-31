"use client";

import { useState } from "react";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BADGE_A_FAIRE } from "@/components/diplomes/signataire";
import { useAuthStore } from "@/lib/auth";
import type { Consommable, TypeMouvement } from "@/lib/types/laboratoires";
import { ConsommableForm } from "../../../../_components/ConsommableForm";
import { useLaboratoire } from "../../../../_components/LaboratoireCourant";
import { MouvementForm } from "../../../../_components/MouvementForm";
import { Mouvements } from "../../../../_components/Mouvements";
import { API_LABORATOIRES, formatQuantite, pageLaboratoire } from "../../../../_lib/laboratoires";

/** Stock d'un consommable, ses entrées et ses sorties — GET /laboratoires/consommables/:id. */
export default function ConsommablePage({ params }: { params: { consommableId: string } }) {
  const { accessToken } = useAuthStore();
  const { laboratoire: l, recharger } = useLaboratoire();
  const [action, setAction] = useState<TypeMouvement | "FICHE" | null>(null);
  const [succes, setSucces] = useState("");
  /** Change à chaque écriture : la liste des mouvements se relit depuis la première page. */
  const [lecture, setLecture] = useState(0);
  const {
    data: c,
    status,
    error,
    reload,
    setData,
  } = useResource<Consommable>(
    `${API_LABORATOIRES}/consommables/${encodeURIComponent(params.consommableId)}`,
    accessToken,
  );

  function choisir(prochaine: typeof action) {
    setSucces("");
    setAction(prochaine);
  }

  function fait(message: string, suivant: Consommable) {
    setSucces(message);
    setAction(null);
    setData(suivant);
    setLecture((n) => n + 1);
    recharger();
  }

  return (
    <div className="mt-6">
      <BackLink href={`${pageLaboratoire(l.id)}/consommables`} label="Tous les consommables" />
      {!c && status === "loading" && <LoadingState label="Chargement du consommable…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {c && (
        <>
          <section
            className="mt-3 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
            aria-labelledby="titre-consommable"
          >
            <h2 id="titre-consommable" className="flex flex-wrap items-center gap-2 text-base font-semibold text-navy">
              <span className="min-w-0 break-words">{c.designation}</span>
              {c.sousSeuil && <StatusBadge label="Stock bas" className={BADGE_A_FAIRE} />}
            </h2>
            <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <DetailItem label="En stock">
                <span className="text-lg font-semibold">{formatQuantite(c.stock, c.unite)}</span>
              </DetailItem>
              <DetailItem label="Seuil d'alerte">
                {c.seuilAlerte ? formatQuantite(c.seuilAlerte, c.unite) : "Aucun"}
              </DetailItem>
            </dl>
            {l.peutSaisir && !action && (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <button type="button" onClick={() => choisir("ENTREE")} className={PRIMARY_BUTTON_CLASS}>
                  Entrée en stock
                </button>
                {Number(c.stock) > 0 && (
                  <button type="button" onClick={() => choisir("SORTIE")} className={SECONDARY_BUTTON_CLASS}>
                    Sortie hors séance
                  </button>
                )}
                <button type="button" onClick={() => choisir("FICHE")} className={SECONDARY_BUTTON_CLASS}>
                  Modifier la fiche
                </button>
              </div>
            )}
            {(action === "ENTREE" || action === "SORTIE") && (
              <MouvementForm key={action} consommable={c} type={action} onDone={fait} onCancel={() => choisir(null)} />
            )}
            {action === "FICHE" && (
              <ConsommableForm
                laboratoireId={l.id}
                initial={c}
                onDone={(suivant) => fait("Fiche enregistrée.", suivant)}
                onCancel={() => choisir(null)}
              />
            )}
            <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
          </section>
          <Mouvements
            key={lecture}
            consommable={c}
            peutSaisir={l.peutSaisir}
            onAnnule={(suivant) => fait("Mouvement annulé, stock corrigé.", suivant)}
          />
        </>
      )}
    </div>
  );
}
