"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { CibleDiffusion, PublicCible, TypeCible } from "@/lib/types/diffusions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { libelleCible, PUBLICS, TYPES_CIBLE } from "../_lib/diffusions";

/** Destinataires d'une diffusion, parmi les cibles que l'API ouvre au compte — GET /diffusions/cibles. */
export function useChoixCible() {
  const { accessToken } = useAuthStore();
  const [typeCible, setTypeCible] = useState<TypeCible>("DEPARTEMENT");
  const [ref, setRef] = useState("");
  const [publicCible, setPublicCible] = useState<PublicCible>("PERSONNEL");
  const cibles = usePaginatedFetch<CibleDiffusion>("/diffusions/cibles", {
    token: accessToken,
    limit: 100,
    params: { typeCible },
    enabled: !!accessToken,
  });
  const proposees = cibles.status === "ready" ? (cibles.data ?? []) : [];
  const cible = proposees.find((c) => c.ref === ref);
  const visee = typeCible === "ROLE" ? null : publicCible;

  return {
    typeCible,
    setTypeCible,
    ref,
    setRef,
    publicCible,
    setPublicCible,
    cibles,
    proposees,
    /** Absente tant qu'aucun destinataire n'est choisi. */
    cible,
    /** Destinataires en toutes lettres, pour la relecture. */
    enClair: cible && `${libelleCible(typeCible, cible.libelle)}${visee ? ` (${PUBLICS[visee].toLowerCase()})` : ""}`,
    corps: { typeCible, cible: ref, ...(visee ? { publicCible: visee } : {}) },
    vise: (d: { cibleRef: string; publicCible: PublicCible | null }) => d.cibleRef === ref && d.publicCible === visee,
  };
}

/** Champs du choix, à placer dans la grille du formulaire. */
export function ChampsCible({ choix }: { choix: ReturnType<typeof useChoixCible> }) {
  const { typeCible, setTypeCible, ref, setRef, publicCible, setPublicCible, cibles, proposees } = choix;
  return (
    <>
      <Field label="Diffuser à" htmlFor="type-cible">
        <select
          id="type-cible"
          value={typeCible}
          onChange={(e) => {
            setTypeCible(e.target.value as TypeCible);
            setRef("");
          }}
          className={INPUT_CLASS}
        >
          {(Object.keys(TYPES_CIBLE) as TypeCible[]).map((t) => (
            <option key={t} value={t}>
              {TYPES_CIBLE[t]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Destinataires" htmlFor="cible" required>
        <select
          id="cible"
          required
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          disabled={cibles.status !== "ready"}
          className={INPUT_CLASS}
        >
          <option value="">
            {cibles.status === "loading" ? "Chargement…" : proposees.length === 0 ? "Aucun choix" : "Choisir"}
          </option>
          {proposees.map((c) => (
            <option key={c.ref} value={c.ref}>
              {libelleCible(typeCible, c.libelle)}
              {c.departement && ` (${c.departement})`}
            </option>
          ))}
        </select>
        {cibles.status === "ready" && proposees.length === 0 && (
          <p className="mt-1 text-xs text-navy/60">Votre compte ne peut écrire à aucun de ces groupes.</p>
        )}
        {cibles.status === "error" && (
          <p className="mt-1 text-xs text-status-red" role="alert">
            {cibles.error}{" "}
            <button type="button" onClick={cibles.refetch} className="font-medium underline">
              Réessayer
            </button>
          </p>
        )}
      </Field>
      {typeCible !== "ROLE" && (
        <Field
          label="Public"
          htmlFor="public-cible"
          hint={
            typeCible === "SECTION" && publicCible !== "ETUDIANTS"
              ? "Pour une section, seul le chef de section est prévenu côté personnel."
              : undefined
          }
        >
          <select
            id="public-cible"
            value={publicCible}
            onChange={(e) => setPublicCible(e.target.value as PublicCible)}
            className={INPUT_CLASS}
          >
            {(Object.keys(PUBLICS) as PublicCible[]).map((p) => (
              <option key={p} value={p}>
                {PUBLICS[p]}
              </option>
            ))}
          </select>
        </Field>
      )}
    </>
  );
}
