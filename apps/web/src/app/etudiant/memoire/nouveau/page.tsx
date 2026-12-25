"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { MemoireDetail, SujetMemoire } from "@/lib/types/memoires";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { SujetForm } from "../../_components/SujetForm";

/** Proposition d'un sujet — POST /memoires. */
export default function NouveauMemoirePage() {
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function proposer(sujet: SujetMemoire) {
    if (!accessToken) return;
    setPending(true);
    setError("");
    try {
      const memoire = await apiFetch<MemoireDetail>("/memoires", { method: "POST", token: accessToken, body: sujet });
      router.replace(`/etudiant/memoire/${memoire.id}`);
    } catch (e) {
      setError(mutationErrorMessage(e));
      setPending(false);
    }
  }

  return (
    <div>
      <BackLink href="/etudiant/memoire" label="Retour au mémoire" />
      <div className="mt-3">
        <PageHeader
          title="Proposer un sujet"
          description="Votre proposition est examinée avant la désignation d'un encadrant."
        />
      </div>
      <SujetForm submitLabel="Envoyer la proposition" pending={pending} error={error} onSubmit={proposer} />
    </div>
  );
}
