"use client";

import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import type { SessionCertifianteDetail } from "@/lib/types/certifications";
import { API_CERTIFICATIONS } from "../_lib/certifications";

/**
 * Certificats des réussites — POST /certifications/sessions/:id/certificats, 50 au
 * plus par appel. Sûr à répéter : l'API ne reprend que les réussites sans certificat.
 */
export function CertificatsSession({
  session: s,
  onDone,
}: {
  session: SessionCertifianteDetail;
  onDone: (message: string) => void;
}) {
  const { submitting, error, run } = useSubmit();
  const reste = s.certificatsADemander;

  async function demander() {
    if (submitting) return;
    const r = await run<{ demandes: number; restants: number }>(
      `${API_CERTIFICATIONS}/sessions/${s.id}/certificats`,
      "POST",
    );
    if (!r) return;
    onDone(
      `${r.demandes} certificat(s) demandé(s), les PDF sont en préparation.${
        r.restants > 0 ? ` Il en reste ${r.restants} : demandez-les de nouveau.` : ""
      }`,
    );
  }

  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-certificats"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="titre-certificats" className="text-base font-semibold text-navy">
            Certificats
          </h2>
          <p className="mt-1 text-sm text-navy/70">
            {reste === 0
              ? "Toutes les réussites ont leur certificat."
              : s.registreDisponible
                ? `${reste} réussite(s) sans certificat. Vérifiez les noms avant de les demander : un certificat numéroté ne se corrige pas.`
                : `${reste} réussite(s) sans certificat. L'administrateur doit d'abord créer le registre « CERTIFICATS_CIP », qui donne leur numéro.`}
          </p>
        </div>
        {reste > 0 && s.registreDisponible && (
          <button
            type="button"
            onClick={() => void demander()}
            disabled={submitting}
            className={`${PRIMARY_BUTTON_CLASS} flex-shrink-0`}
          >
            {submitting ? "Demande…" : "Demander les certificats"}
          </button>
        )}
      </div>
      {error && <ErrorState message={error} />}
    </section>
  );
}
