"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { SuccessMessage } from "@/app/bibliotheque/_components/ui";
import type { IdentiteParticipant, ParticipantCertification } from "@/lib/types/certifications";
import { ParticipantForm } from "../../../_components/ParticipantForm";
import { API_CERTIFICATIONS, pageSession } from "../../../_lib/certifications";

/**
 * Inscription des participants, l'un après l'autre : le formulaire se vide après
 * chaque envoi réussi — POST /certifications/sessions/:id/participants.
 */
export default function InscrireParticipantPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const [inscrits, setInscrits] = useState<string[]>([]);

  async function inscrire(identite: IdentiteParticipant) {
    const p = await run<ParticipantCertification>(
      `${API_CERTIFICATIONS}/sessions/${encodeURIComponent(params.id)}/participants`,
      "POST",
      identite,
    );
    if (p) setInscrits((liste) => [...liste, `${p.prenom} ${p.nom}`]);
  }

  return (
    <div>
      <BackLink href={pageSession(params.id)} label="Retour à la session" />
      <div className="mt-3">
        <PageHeader
          title="Inscrire un participant"
          description="Aucun compte n'est nécessaire. Vous pouvez en inscrire plusieurs à la suite."
        />
      </div>
      <div aria-live="polite">
        {inscrits.length > 0 && (
          <SuccessMessage>
            {inscrits[inscrits.length - 1]} est inscrit(e). {inscrits.length} inscription(s) depuis l&rsquo;ouverture de
            cette page.
          </SuccessMessage>
        )}
      </div>
      <ParticipantForm
        key={inscrits.length}
        submitLabel="Inscrire"
        submitting={submitting}
        error={error}
        onSubmit={inscrire}
        onCancel={() => router.push(pageSession(params.id))}
      />
    </div>
  );
}
