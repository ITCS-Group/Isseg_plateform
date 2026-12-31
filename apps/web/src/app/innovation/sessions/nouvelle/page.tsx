"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import type { SessionCertifianteDetail, SessionSaisie } from "@/lib/types/certifications";
import { SessionForm } from "../../_components/SessionForm";
import { API_CERTIFICATIONS, PAGE_CERTIFICATIONS, pageSession } from "../../_lib/certifications";

/** Ouverture d'une session — POST /certifications/sessions. */
export default function NouvelleSessionPage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();

  async function creer(saisie: SessionSaisie) {
    const session = await run<SessionCertifianteDetail>(`${API_CERTIFICATIONS}/sessions`, "POST", saisie);
    if (session) router.push(pageSession(session.id));
  }

  return (
    <div>
      <BackLink href={PAGE_CERTIFICATIONS} label="Retour aux sessions" />
      <div className="mt-3">
        <PageHeader
          title="Ouvrir une session"
          description="Les participants et les journées de présence s'ajoutent ensuite."
        />
      </div>
      <SessionForm
        submitLabel="Ouvrir la session"
        submitting={submitting}
        error={error}
        onSubmit={creer}
        onCancel={() => router.push(PAGE_CERTIFICATIONS)}
      />
    </div>
  );
}
