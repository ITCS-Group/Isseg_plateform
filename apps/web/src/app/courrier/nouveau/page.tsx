"use client";

import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { Paginated } from "@/lib/pagination";
import type { ContenuCourrier, Courrier, RegistreCourrier } from "@/lib/types/courriers";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { CourrierForm } from "../_components/CourrierForm";
import { CODES_REGISTRES, estRegistre, PAGE_COURRIER, peutEnregistrer, REGISTRES } from "../_lib/courriers";

const SANS_REPONSE =
  "Pas de réponse du serveur : le courrier est peut-être déjà enregistré. Renvoyez-le quand la connexion revient : le registre sera vérifié avant tout nouvel enregistrement.";

/** Limite de la recherche de GET /courriers. */
const RECHERCHE_MAX = 100;

/** Enregistrement d'un courrier — POST /courriers ; le numéro est attribué par l'API. */
function NouveauCourrier() {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const registreUrl = useSearchParams().get("registre");
  const [registre, setRegistre] = useState<RegistreCourrier>(estRegistre(registreUrl) ? registreUrl : "ARRIVEE");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [dejaEnregistre, setDejaEnregistre] = useState<Courrier | null>(null);
  /**
   * Envois restés sans réponse. L'API n'a pas de clé d'idempotence ici : sans
   * vérification, un second envoi consommerait un second numéro officiel.
   */
  const sansReponse = useRef<string[]>([]);

  /** Courrier créé par un envoi dont la réponse s'est perdue. */
  async function retrouver(token: string, contenu: ContenuCourrier): Promise<Courrier | undefined> {
    const recherche = new URLSearchParams({
      registre,
      statut: "ENREGISTRE",
      q: contenu.objet.slice(0, RECHERCHE_MAX).trim(),
      limit: "20",
    });
    const { data } = await apiFetch<Paginated<Courrier>>(`/courriers?${recherche}`, { token });
    const champs = Object.keys(contenu) as (keyof ContenuCourrier)[];
    return data.find((c) => c.enregistreParId === user?.id && champs.every((k) => c[k] === contenu[k]));
  }

  async function enregistrer(contenu: ContenuCourrier) {
    if (!accessToken) return;
    const texte = JSON.stringify({ registre, ...contenu });
    setPending(true);
    setError("");
    setDejaEnregistre(null);
    try {
      if (sansReponse.current.includes(texte)) {
        const trouve = await retrouver(accessToken, contenu);
        if (trouve) {
          setDejaEnregistre(trouve);
          setPending(false);
          return;
        }
      }
      const renseignes = Object.entries(contenu).filter(([, valeur]) => valeur !== null);
      const cree = await apiFetch<Courrier>("/courriers", {
        method: "POST",
        token: accessToken,
        body: { registre, ...Object.fromEntries(renseignes) },
      });
      router.replace(`${PAGE_COURRIER}/${cree.id}`);
    } catch (e) {
      const incertain = !(e instanceof ApiError) || e.status >= 500;
      if (incertain) sansReponse.current.push(texte);
      setError(incertain ? SANS_REPONSE : mutationErrorMessage(e));
      setPending(false);
    }
  }

  return (
    <div>
      <BackLink href={PAGE_COURRIER} label="Retour aux registres" />
      <div className="mt-3">
        <PageHeader
          title="Enregistrer un courrier"
          description="Le numéro est attribué à l'enregistrement. Les scans se joignent ensuite."
        />
      </div>
      {peutEnregistrer(user?.roles ?? []) ? (
        <>
          <div className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:px-6">
            <Field label="Registre" htmlFor="registre" hint="Il ne se corrige pas après l'enregistrement." required>
              <select
                id="registre"
                value={registre}
                onChange={(e) => {
                  setRegistre(e.target.value as RegistreCourrier);
                  setError("");
                }}
                disabled={pending}
                className={INPUT_CLASS}
              >
                {CODES_REGISTRES.map((r) => (
                  <option key={r} value={r}>
                    {REGISTRES[r].label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {dejaEnregistre && (
            <div
              className="mt-4 rounded-2xl border border-status-orange/30 bg-status-orange/5 p-4 text-sm text-status-orange"
              role="status"
            >
              Le premier envoi avait abouti : ce courrier porte déjà le numéro {dejaEnregistre.numero}.{" "}
              <Link href={`${PAGE_COURRIER}/${dejaEnregistre.id}`} className="font-medium underline">
                Ouvrir la fiche
              </Link>
            </div>
          )}
          <CourrierForm
            registre={registre}
            submitLabel="Enregistrer"
            pending={pending}
            error={error}
            onSubmit={enregistrer}
          />
        </>
      ) : (
        <EmptyState message="L'enregistrement du courrier est réservé au Secrétariat central." />
      )}
    </div>
  );
}

export default function NouveauCourrierPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement…" />}>
      <NouveauCourrier />
    </Suspense>
  );
}
