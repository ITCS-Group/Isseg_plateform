"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import type { DestinatairePossible } from "@/lib/types/messagerie";
import { Destinataires } from "../_components/Destinataires";
import { MessageForm } from "../_components/MessageForm";
import { PAGE_MESSAGES } from "../_lib/messages";

export default function EcrirePage() {
  const router = useRouter();
  const [destinataires, setDestinataires] = useState<DestinatairePossible[]>([]);

  return (
    <div>
      <BackLink href={PAGE_MESSAGES} label="Retour aux messages" />
      <div className="mt-3">
        <PageHeader title="Écrire un message" />
      </div>
      <MessageForm
        destinataireIds={destinataires.map((d) => d.id)}
        label="Message"
        submitLabel="Envoyer"
        onSent={(m) => router.push(`${PAGE_MESSAGES}/${m.id}`)}
        onCancel={() => router.push(PAGE_MESSAGES)}
      >
        {(envoi) => <Destinataires value={destinataires} onChange={setDestinataires} disabled={envoi} />}
      </MessageForm>
    </div>
  );
}
