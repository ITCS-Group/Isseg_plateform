"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { DemandeDocumentDetail, TypeDocumentOfficiel } from "@/lib/types/documents-etudiant";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { AnneeInscriptionSelect } from "../../_components/AnneeInscriptionSelect";
import {
  MOTIF_DEMANDE_MAX,
  TYPE_DOCUMENT_LABELS,
  TYPES_DOCUMENT,
  useMesInscriptions,
} from "../../_lib/documents";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Dépôt d'une demande de document — POST /demandes-documents/mes-demandes. */
export default function NouvelleDemandePage() {
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const inscriptions = useMesInscriptions(accessToken);
  const [type, setType] = useState<TypeDocumentOfficiel | "">("");
  const [choix, setChoix] = useState("");
  const [motif, setMotif] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const anneeId = choix || inscriptions.data?.[0]?.anneeId || "";

  async function deposer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !type || !anneeId || pending) return;
    setPending(true);
    setError("");
    try {
      const demande = await apiFetch<DemandeDocumentDetail>("/demandes-documents/mes-demandes", {
        method: "POST",
        token: accessToken,
        body: { type, anneeId, ...(motif.trim() ? { motifDemande: motif.trim() } : {}) },
      });
      router.replace(`/etudiant/documents/${demande.id}`);
    } catch (err) {
      setError(mutationErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <div>
      <BackLink href="/etudiant/documents" label="Retour aux documents" />
      <div className="mt-3">
        <PageHeader
          title="Demander un document"
          description="La Scolarité vérifie la demande, édite le document puis vous le remet."
        />
      </div>
      <Formulaire onSubmit={deposer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Document" htmlFor="type-document" required>
            <select
              id="type-document"
              required
              value={type}
              onChange={(e) => setType(e.target.value as TypeDocumentOfficiel | "")}
              disabled={pending}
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
          <Field label="Année universitaire" htmlFor="annee-document" required>
            <AnneeInscriptionSelect
              id="annee-document"
              inscriptions={inscriptions}
              value={anneeId}
              onChange={setChoix}
              disabled={pending}
            />
          </Field>
          <Field
            label="Usage du document"
            htmlFor="motif-document"
            hint="Facultatif : concours, dossier de bourse…"
            wide
          >
            <textarea
              id="motif-document"
              rows={3}
              maxLength={MOTIF_DEMANDE_MAX}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              disabled={pending}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <p className="mt-4 text-sm text-navy/60">
          Si un paiement est nécessaire, la Scolarité vous demandera d&rsquo;en présenter le reçu avant l&rsquo;édition.
        </p>
        {error && <ErrorState message={error} />}
        <button
          type="submit"
          disabled={pending}
          className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
        >
          {pending ? "Envoi…" : "Envoyer la demande"}
        </button>
      </Formulaire>
    </div>
  );
}
