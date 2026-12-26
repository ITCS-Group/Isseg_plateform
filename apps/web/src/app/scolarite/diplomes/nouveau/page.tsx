"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { DiplomeInstruitDetail } from "@/lib/types/diplomes";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { AnneeSelect } from "../../_components/AnneeSelect";
import { EtudiantPicker, type EtudiantOption } from "../../_components/EtudiantPicker";
import { INTITULE_MAX, MENTION_MAX } from "../../_lib/diplomes";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Élaboration d'un diplôme, dont le contenu est alors figé — POST /diplomes. */
export default function NouveauDiplomePage() {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  const [etudiant, setEtudiant] = useState<EtudiantOption | null>(null);
  const [anneeId, setAnneeId] = useState("");
  const [intitule, setIntitule] = useState("");
  const [mention, setMention] = useState("");

  // L'API attend un identifiant d'année : la valeur vide du choix vaut l'année active.
  const active = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    limit: 1,
    params: { estActive: "true" },
    enabled: !!accessToken,
  });
  const annee = anneeId || active.data?.[0]?.id;
  const matricule = etudiant?.matricule;
  const complet = !!matricule && !!annee && !!intitule.trim();

  async function elaborer(e: FormEvent) {
    e.preventDefault();
    if (!complet || submitting) return;
    const diplome = await run<DiplomeInstruitDetail>("/diplomes", "POST", {
      matricule,
      anneeId: annee,
      intitule: intitule.trim(),
      ...(mention.trim() ? { mention: mention.trim() } : {}),
    });
    if (diplome) router.replace(`/scolarite/diplomes/${diplome.id}`);
  }

  return (
    <div>
      <BackLink href="/scolarite/diplomes" label="Retour aux diplômes" />
      <div className="mt-3">
        <PageHeader
          title="Nouveau diplôme"
          description="Le chef de département est prévenu aussitôt. Le contenu ne se modifie plus ensuite."
        />
      </div>
      <Formulaire onSubmit={elaborer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <p className="text-sm text-navy/60">
          Vérifiez d&rsquo;abord que l&rsquo;étudiant a validé son programme : l&rsquo;application ne le contrôle pas
          ici. Son identité, sa filière et son département sont repris de son dossier.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Exigence
            pour="etudiant"
            manque={!matricule}
            message={etudiant ? "Choisissez un étudiant qui a un matricule." : "Choisissez l'étudiant."}
          />
          <Field label="Étudiant" htmlFor="etudiant" required wide>
            <EtudiantPicker id="etudiant" value={etudiant} onChange={setEtudiant} disabled={submitting} />
          </Field>
          <Field label="Intitulé du diplôme" htmlFor="intitule" hint="Tel qu'il sera imprimé." required wide>
            <input
              id="intitule"
              required
              maxLength={INTITULE_MAX}
              autoComplete="off"
              value={intitule}
              onChange={(e) => setIntitule(e.target.value)}
              disabled={submitting}
              className={INPUT_CLASS}
            />
          </Field>
          <Field
            label="Année d'obtention"
            htmlFor="annee"
            hint="L'étudiant doit être inscrit cette année-là."
            required
          >
            <AnneeSelect id="annee" value={anneeId} onChange={setAnneeId} />
          </Field>
          <Field label="Mention" htmlFor="mention" hint="Vide : diplôme sans mention.">
            <input
              id="mention"
              maxLength={MENTION_MAX}
              autoComplete="off"
              value={mention}
              onChange={(e) => setMention(e.target.value)}
              disabled={submitting}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        {active.status === "error" && <ErrorState message={active.error} onRetry={active.refetch} />}
        {error && <ErrorState message={error} />}
        <button
          type="submit"
          disabled={submitting}
          className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
        >
          {submitting ? "Élaboration…" : "Élaborer le diplôme"}
        </button>
      </Formulaire>
    </div>
  );
}
