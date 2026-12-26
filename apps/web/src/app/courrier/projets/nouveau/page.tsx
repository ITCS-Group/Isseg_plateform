"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { ModeleActe, ProjetActeDetail } from "@/lib/types/projets-actes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { ProjetForm } from "../../_components/ProjetForm";
import { ProjetModeleForm } from "../../_components/ProjetModeleForm";
import { libelleRubrique } from "../../_lib/courriers";
import { PAGE_PROJETS, peutRediger } from "../../_lib/projets-actes";

/** Limite de page de l'API : au-delà, l'écran le dit. */
const MODELES_MAX = 100;

/** Nouveau projet d'acte, libre ou tiré d'un modèle — POST /projets-actes. */
export default function NouveauProjetPage() {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const redacteur = peutRediger(user?.roles ?? []);
  const [modeleId, setModeleId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [incertain, setIncertain] = useState(false);
  const modeles = usePaginatedFetch<ModeleActe>("/modeles-actes", {
    token: accessToken,
    limit: MODELES_MAX,
    params: { actif: "true" },
    enabled: !!accessToken && redacteur,
  });
  const modele = modeles.data?.find((m) => m.id === modeleId);

  async function creer(corps: object) {
    if (!accessToken) return;
    setPending(true);
    setError("");
    setIncertain(false);
    try {
      const projet = await apiFetch<ProjetActeDetail>("/projets-actes", {
        method: "POST",
        token: accessToken,
        body: corps,
      });
      router.replace(`${PAGE_PROJETS}/${projet.id}`);
    } catch (e) {
      // Sans réponse, le projet a pu être créé : la liste le dira.
      const sansReponse = !(e instanceof ApiError) || e.status >= 500;
      setIncertain(sansReponse);
      setError(sansReponse ? "" : mutationErrorMessage(e));
      setPending(false);
    }
  }

  function changerModele(id: string) {
    setModeleId(id);
    setError("");
    setIncertain(false);
  }

  return (
    <div>
      <BackLink href={PAGE_PROJETS} label="Retour aux projets d'actes" />
      <div className="mt-3">
        <PageHeader
          title="Nouveau projet d'acte"
          description="Le projet reste modifiable jusqu'à sa soumission à la signature."
        />
      </div>
      {!redacteur ? (
        <EmptyState message="La rédaction des projets d'actes est réservée au Secrétariat central." />
      ) : (
        <div className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
          <Field
            label="Modèle"
            htmlFor="modele"
            hint={
              modeles.status === "error"
                ? "Modèles indisponibles pour le moment. Vous pouvez rédiger librement."
                : modeles.meta && modeles.meta.total > MODELES_MAX
                  ? `Les ${MODELES_MAX} premiers modèles sont proposés.`
                  : undefined
            }
          >
            <select
              id="modele"
              value={modeleId}
              onChange={(e) => changerModele(e.target.value)}
              disabled={pending || modeles.status !== "ready"}
              className={INPUT_CLASS}
            >
              <option value="">{modeles.status === "loading" ? "Chargement…" : "Aucun, rédaction libre"}</option>
              {modeles.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.libelle} ({libelleRubrique(m.rubrique)})
                </option>
              ))}
            </select>
          </Field>
          {modele ? (
            <ProjetModeleForm
              key={modele.id}
              modele={modele}
              pending={pending}
              error={error}
              onSubmit={(objet) => creer({ modeleId: modele.id, objet })}
            />
          ) : (
            <ProjetForm submitLabel="Créer le projet" pending={pending} error={error} onSubmit={creer} />
          )}
          {incertain && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-status-orange/30 bg-status-orange/5 p-3 text-sm text-status-orange"
            >
              Pas de réponse du serveur : le projet est peut-être déjà créé.{" "}
              <Link href={PAGE_PROJETS} target="_blank" className="font-medium underline">
                Vérifiez la liste
              </Link>{" "}
              avant de recommencer.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
