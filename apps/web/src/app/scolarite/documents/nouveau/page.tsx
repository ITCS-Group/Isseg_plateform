"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { TypeDocumentOfficiel } from "@/lib/types/documents-etudiant";
import type { CreerDemandeBody, DemandeScolariteDetail } from "@/lib/types/documents-scolarite";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MOTIF_DEMANDE_MAX, TYPE_DOCUMENT_LABELS, TYPES_DOCUMENT } from "@/app/etudiant/_lib/documents";
import { AnneeSelect } from "../../_components/AnneeSelect";
import { EtudiantPicker, type EtudiantOption } from "../../_components/EtudiantPicker";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Demande enregistrée au guichet pour un étudiant — POST /demandes-documents. */
export default function NouvelleDemandeScolaritePage() {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  const [etudiant, setEtudiant] = useState<EtudiantOption | null>(null);
  const [type, setType] = useState<TypeDocumentOfficiel | "">("");
  const [anneeId, setAnneeId] = useState("");
  const [motif, setMotif] = useState("");

  // L'API attend un identifiant d'année : la valeur vide du choix vaut l'année active.
  const active = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    limit: 1,
    params: { estActive: "true" },
    enabled: !!accessToken,
  });
  const annee = anneeId || active.data?.[0]?.id;
  const matricule = etudiant?.matricule;

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!matricule || !type || !annee || submitting) return;
    const body: CreerDemandeBody = { matricule, type, anneeId: annee };
    if (motif.trim()) body.motifDemande = motif.trim();
    const demande = await run<DemandeScolariteDetail>("/demandes-documents", "POST", body);
    if (demande) router.replace(`/scolarite/documents/${demande.id}`);
  }

  return (
    <div>
      <BackLink href="/scolarite/documents" label="Retour aux demandes" />
      <div className="mt-3">
        <PageHeader
          title="Nouvelle demande de document"
          description="Pour un étudiant qui se présente à la Scolarité. Il en est notifié."
        />
      </div>
      <Formulaire onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Exigence
            pour="etudiant"
            manque={!matricule}
            message={etudiant ? "Choisissez un étudiant qui a un matricule." : "Choisissez l'étudiant."}
          />
          <Field label="Étudiant" htmlFor="etudiant" required wide>
            <EtudiantPicker id="etudiant" value={etudiant} onChange={setEtudiant} disabled={submitting} />
          </Field>
          <Field label="Document" htmlFor="type-document" required>
            <select
              id="type-document"
              required
              value={type}
              onChange={(e) => setType(e.target.value as TypeDocumentOfficiel | "")}
              disabled={submitting}
              className={INPUT_CLASS}
            >
              <option value="">Choisir un document</option>
              {TYPES_DOCUMENT.map((t) => (
                <option key={t} value={t}>
                  {TYPE_DOCUMENT_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Année universitaire"
            htmlFor="annee"
            hint="L'étudiant doit être inscrit cette année-là."
            required
          >
            <AnneeSelect id="annee" value={anneeId} onChange={setAnneeId} />
          </Field>
          <Field label="Usage du document" htmlFor="motif" hint="Facultatif : concours, dossier de bourse…" wide>
            <textarea
              id="motif"
              rows={3}
              maxLength={MOTIF_DEMANDE_MAX}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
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
          {submitting ? "Enregistrement…" : "Enregistrer la demande"}
        </button>
      </Formulaire>
    </div>
  );
}
