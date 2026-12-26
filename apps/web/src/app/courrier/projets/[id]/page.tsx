"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { ProjetActeDetail } from "@/lib/types/projets-actes";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { ProjetActions } from "../../_components/ProjetActions";
import { TexteActe } from "../../_components/TexteActe";
import { VersionsProjet } from "../../_components/VersionsProjet";
import { libelleRubrique, PAGE_COURRIER } from "../../_lib/courriers";
import {
  aRedige,
  badgeProjet,
  etapesProjet,
  PAGE_PROJETS,
  peutRediger,
  peutSigner,
} from "../../_lib/projets-actes";

/** Projet d'acte, son texte et ses versions — GET /projets-actes/:id. */
export default function ProjetActePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const {
    data: p,
    status,
    error,
    reload,
    setData,
  } = useResource<ProjetActeDetail>(`/projets-actes/${encodeURIComponent(params.id)}`, accessToken);
  const [succes, setSucces] = useState("");
  const retour = <BackLink href={PAGE_PROJETS} label="Retour aux projets d'actes" />;

  if (!p || !user) {
    return (
      <div>
        {retour}
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du projet…" />
        )}
      </div>
    );
  }

  const signataire = peutSigner(user.roles);
  const auteur = aRedige(p, user.id);

  return (
    <div>
      {retour}
      <div className="mt-3">
        <PageHeader
          title={p.objet}
          description={`${libelleRubrique(p.rubrique)}, version ${p.revisionCourante}`}
          action={<StatusBadge {...badgeProjet(p.statut, user.roles)} />}
        />
      </div>
      {succes && <SuccessMessage>{succes}</SuccessMessage>}

      {p.numeroActe && (
        <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy">
          Acte enregistré sous le numéro{" "}
          <Link href={`${PAGE_COURRIER}/${p.courrierId}`} className="font-medium underline underline-offset-2">
            {p.numeroActe}
          </Link>
          . Le scan de l&rsquo;acte signé se joint à sa fiche, puis l&rsquo;acte se diffuse.
        </p>
      )}
      {p.statut === "RENVOYE" && p.motifRenvoi && (
        <div className="mt-4 rounded-2xl border border-status-orange/30 bg-status-orange/5 p-4 text-sm text-status-orange">
          <p className="font-medium">À reprendre</p>
          <p className="mt-1 whitespace-pre-line break-words">{p.motifRenvoi}</p>
        </div>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-texte">
        <h2 id="titre-texte" className="text-base font-semibold text-navy">
          Texte
        </h2>
        <TexteActe corps={p.corps} />
      </section>

      {signataire && auteur && p.statut === "SOUMIS" && (
        <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">
          Vous avez rédigé ce projet : un autre compte doit le signer.
        </p>
      )}
      <ProjetActions
        projet={p}
        redaction={peutRediger(user.roles)}
        signature={signataire && !auteur}
        refreshing={status === "loading"}
        onRefresh={() => {
          setSucces("");
          reload();
        }}
        onDone={(message, resultat) => {
          setSucces(message);
          setData({ ...p, ...resultat });
          // Hors modification du texte, la réponse ne porte pas l'historique.
          reload();
        }}
      />

      <VersionsProjet projet={p} />
      <Etapes etapes={etapesProjet(p)} />
    </div>
  );
}
