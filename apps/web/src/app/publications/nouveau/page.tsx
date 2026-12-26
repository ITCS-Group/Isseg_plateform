"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useAuthStore } from "@/lib/auth";
import type { PublicationDetail } from "@/lib/types/publications";
import { NoticeForm } from "../_components/NoticeForm";
import { API_PUBLICATIONS, gerePublications, PAGE_PUBLICATIONS } from "../_lib/publications";

/** Enregistrement d'un manuscrit reçu — POST /publications. Le fichier se joint sur la fiche. */
export default function NouvellePublicationPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { submitting, error, run } = useSubmit();

  return (
    <div>
      <BackLink href={PAGE_PUBLICATIONS} label="Retour aux publications" />
      <div className="mt-3">
        <PageHeader title="Enregistrer un manuscrit" description="Vous joindrez le fichier du manuscrit ensuite." />
      </div>
      {gerePublications(user?.roles ?? []) ? (
        <NoticeForm
          submitLabel="Enregistrer"
          submitting={submitting}
          // Panne réseau : la notice a pu être créée, un second envoi ferait doublon.
          apiError={
            error.startsWith("Erreur réseau")
              ? "Erreur réseau : vérifiez dans la liste que la publication n'est pas déjà enregistrée avant de recommencer."
              : error
          }
          onSubmit={async (notice) => {
            const creee = await run<PublicationDetail>(API_PUBLICATIONS, "POST", notice);
            if (creee) router.push(`${PAGE_PUBLICATIONS}/${creee.id}`);
          }}
          onCancel={() => router.push(PAGE_PUBLICATIONS)}
        />
      ) : (
        <EmptyState message="L'enregistrement est réservé au responsable des publications." />
      )}
    </div>
  );
}
