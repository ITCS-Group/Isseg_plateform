"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { hasCapability } from "@/lib/support-it-permissions";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { CoursSupportITResponseDto } from "@/lib/types/support-it";

/**
 * Étape 2E-3 — liste en lecture seule. GET /cours-support-it n'a aucune
 * restriction de rôle : RESPONSABLE_IT et TECHNICIEN reçoivent la même
 * liste, comme /it/postes. Pas de filtre/tri (aucun disponible côté
 * backend), pas de ligne cliquable, `contenu` volontairement absent du
 * tableau (texte long, pas une colonne de liste).
 * Étape 2G-2 — formulaire de création (POST /cours-support-it), réutilise
 * hasCapability("cours","create") déjà existant, inchangé. Validation
 * frontend minimale (mêmes seuils que le backend), le backend reste la
 * source de vérité.
 * Étape 2H-1 — titre cliquable vers /it/cours/[id] (GET /cours-support-it/:id,
 * ouvert à tout compte authentifié, aucun garde de capacité nécessaire).
 */
export default function ItCoursPage() {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CoursSupportITResponseDto>(
    "/cours-support-it",
    {
      token: accessToken,
      limit: 20,
      enabled: !!accessToken,
    },
  );

  const [titre, setTitre] = useState("");
  const [contenu, setContenu] = useState("");
  const [niveau, setNiveau] = useState("");
  const [duree, setDuree] = useState("");
  const [submitStatus, setSubmitStatus] = useState<"idle" | "loading" | "error">("idle");
  const [submitError, setSubmitError] = useState("");

  const dureeNombre = Number(duree);

  async function handleCreate() {
    if (!accessToken || submitStatus === "loading") return;
    setSubmitStatus("loading");
    setSubmitError("");
    try {
      await apiFetch<CoursSupportITResponseDto>("/cours-support-it", {
        method: "POST",
        token: accessToken,
        body: { titre: titre.trim(), contenu: contenu.trim(), niveau: niveau.trim(), duree: dureeNombre },
      });
      setSubmitStatus("idle");
      setTitre("");
      setContenu("");
      setNiveau("");
      setDuree("");
      refetch();
    } catch (e) {
      setSubmitError(e instanceof ApiError ? e.message : "Erreur réseau");
      setSubmitStatus("error");
    }
  }

  return (
    <div className="p-4 md:p-6">
      <h1 className="text-xl font-semibold text-navy">Cours</h1>

      {hasCapability(user?.roles ?? [], "cours", "create") && (
        <Formulaire
          onSubmit={() => void handleCreate()}
          aria-labelledby="titre-creer-cours"
          className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
        >
          <h2 id="titre-creer-cours" className="text-base font-semibold text-navy">
            Créer un cours
          </h2>
          <fieldset
            disabled={submitStatus === "loading"}
            className="mt-4 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2"
          >
            <legend className="sr-only">Cours</legend>
            <Field label="Titre" htmlFor="cours-titre" required wide>
              <input
                id="cours-titre"
                required
                minLength={3}
                value={titre}
                onChange={(e) => setTitre(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Niveau" htmlFor="cours-niveau" hint="Ex. débutant, intermédiaire, avancé." required>
              <input
                id="cours-niveau"
                required
                minLength={2}
                value={niveau}
                onChange={(e) => setNiveau(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Durée" htmlFor="cours-duree" hint="En minutes." required>
              <input
                id="cours-duree"
                type="number"
                inputMode="numeric"
                required
                min={1}
                step={1}
                value={duree}
                onChange={(e) => setDuree(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Contenu" htmlFor="cours-contenu" required wide>
              <textarea
                id="cours-contenu"
                required
                minLength={10}
                rows={4}
                value={contenu}
                onChange={(e) => setContenu(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </fieldset>
          {submitStatus === "error" && <ErrorState message={submitError} />}
          <button
            type="submit"
            disabled={submitStatus === "loading"}
            className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
          >
            {submitStatus === "loading" ? "Création…" : "Créer le cours"}
          </button>
        </Formulaire>
      )}

      {status === "loading" && <p className="mt-4 text-sm text-navy/50">Chargement…</p>}
      {status === "error" && <p className="mt-4 text-sm text-status-red">{error}</p>}
      {status === "ready" && data && data.length === 0 && (
        <p className="mt-4 text-sm text-navy/50">Aucun cours pour le moment.</p>
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Titre</th>
                  <th className="px-4 py-3 font-medium">Niveau</th>
                  <th className="px-4 py-3 font-medium">Durée</th>
                </tr>
              </thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => router.push(`/it/cours/${c.id}`)}
                        className="text-left text-navy underline-offset-2 hover:underline"
                      >
                        {c.titre}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-navy/60">{c.niveau}</td>
                    <td className="px-4 py-3 text-navy/60">{c.duree} min</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && (
            <div className="mt-4 flex items-center justify-between text-sm text-navy/50">
              <span>
                Page {meta.page} / {meta.totalPages} · {meta.total} cours
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage(Math.max(1, meta.page - 1))}
                  disabled={meta.page <= 1}
                  className="rounded border border-navy/20 px-3 py-1 disabled:opacity-40"
                >
                  Précédent
                </button>
                <button
                  type="button"
                  onClick={() => setPage(Math.min(meta.totalPages, meta.page + 1))}
                  disabled={meta.page >= meta.totalPages}
                  className="rounded border border-navy/20 px-3 py-1 disabled:opacity-40"
                >
                  Suivant
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
