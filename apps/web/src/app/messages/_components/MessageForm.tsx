"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { MessageResponseDto } from "@/lib/types/messagerie";
import { API_MESSAGES, CONTENU_MAX } from "../_lib/messages";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Rédaction et envoi — POST /messages. Un message envoyé ne se modifie ni ne se retire. */
export function MessageForm({
  destinataireIds,
  label,
  submitLabel,
  onSent,
  onCancel,
  children,
}: {
  destinataireIds: string[];
  label: string;
  submitLabel: string;
  onSent: (message: MessageResponseDto) => void;
  onCancel: () => void;
  /** Choix des destinataires, au-dessus du texte. */
  children?: (envoi: boolean) => ReactNode;
}) {
  const { submitting, error, run } = useSubmit();
  const [contenu, setContenu] = useState("");
  const [tente, setTente] = useState(false);
  const manque =
    destinataireIds.length === 0 ? "Choisissez au moins un destinataire." : !contenu.trim() ? "Écrivez votre message." : "";

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setTente(true);
    if (manque) return;
    const envoye = await run<MessageResponseDto>(API_MESSAGES, "POST", { destinataireIds, contenu: contenu.trim() });
    if (envoye) onSent(envoye);
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 max-w-3xl rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="space-y-4">
        {children?.(submitting)}
        <Field label={label} htmlFor="contenu" hint="Un message envoyé ne se modifie plus." required>
          <textarea
            id="contenu"
            rows={7}
            maxLength={CONTENU_MAX}
            value={contenu}
            onChange={(e) => setContenu(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      <FormFooter
        validationError={tente ? manque : ""}
        // Panne réseau : le message a pu partir, un second envoi ferait doublon.
        apiError={
          error.startsWith("Erreur réseau")
            ? "Erreur réseau : vérifiez dans les messages envoyés qu'il n'est pas déjà parti avant de recommencer."
            : error
        }
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
