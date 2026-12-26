"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { PAGE_ABANDONS_SCOLARITE } from "@/components/reprises/reprises";
import { EtudiantPicker, type EtudiantOption } from "../../_components/EtudiantPicker";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Signalement d'un abandon, confirmé car aucune route ne l'annule — POST /abandons. */
export default function SignalerAbandonPage() {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const [etudiant, setEtudiant] = useState<EtudiantOption | null>(null);
  const [choix, setChoix] = useState("");
  const [confirme, setConfirme] = useState(false);
  const annees = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    enabled: !!accessToken,
  });
  const annee = annees.data?.find((a) => (choix ? a.id === choix : a.estActive));

  /** Tout changement de saisie demande une nouvelle confirmation. */
  function modifier(appliquer: () => void) {
    reset();
    setConfirme(false);
    appliquer();
  }

  async function signaler() {
    if (!etudiant || !annee) return;
    const abandon = await run<{ id: string }>("/abandons", "POST", { etudiantId: etudiant.id, anneeId: annee.id });
    if (abandon) router.replace(`${PAGE_ABANDONS_SCOLARITE}/${abandon.id}`);
  }

  return (
    <div>
      <BackLink href={PAGE_ABANDONS_SCOLARITE} label="Retour aux abandons" />
      <div className="mt-3">
        <PageHeader
          title="Signaler un abandon"
          description="Pour un étudiant inscrit qui a quitté ses études en cours d'année."
        />
      </div>
      <Formulaire
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (etudiant && annee) setConfirme(true);
        }}
        className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      >
        <fieldset disabled={submitting} className="grid grid-cols-1 gap-4">
          <legend className="sr-only">Abandon</legend>
          <Exigence pour="etudiant" manque={!etudiant} message="Choisissez l'étudiant." />
          <Field label="Étudiant" htmlFor="etudiant" required>
            <EtudiantPicker
              id="etudiant"
              value={etudiant}
              onChange={(e) => modifier(() => setEtudiant(e))}
              disabled={submitting}
            />
          </Field>
          <Field label="Année universitaire" htmlFor="annee" required>
            <select
              id="annee"
              required
              value={annee?.id ?? ""}
              onChange={(e) => modifier(() => setChoix(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="" disabled>
                {annees.status === "loading" ? "Chargement…" : "Choisir…"}
              </option>
              {annees.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.libelle}
                  {a.estActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </Field>
        </fieldset>
        {annees.status === "error" && <ErrorState message={annees.error} onRetry={annees.refetch} />}
        {!confirme && (
          <button
            type="submit"
            disabled={submitting}
            className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
          >
            Signaler l&apos;abandon
          </button>
        )}
      </Formulaire>
      {confirme && etudiant && annee && (
        <ConfirmPanel
          id="signalement"
          tone="danger"
          title={`Signaler l'abandon de ${etudiant.primary} pour ${annee.libelle} ?`}
          confirmLabel="Confirmer l'abandon"
          pendingLabel="Enregistrement…"
          pending={submitting}
          onConfirm={() => void signaler()}
          onCancel={() => modifier(() => undefined)}
        >
          Son inscription devient inactive et l&apos;accès à ses cours en ligne est retiré. Un signalement ne
          s&apos;annule pas : pour revenir, il faudra une demande de reprise, soumise à décision.
        </ConfirmPanel>
      )}
      {error && <ErrorState message={error} />}
    </div>
  );
}
