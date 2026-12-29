"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import { deposerFichier } from "@/lib/fichiers";
import type { MessageResponseDto } from "@/lib/types/messagerie";
import { API_MESSAGES, CONTENU_MAX, PIECES_MAX } from "../_lib/messages";
import { PiecesAJoindre } from "./PiecesAJoindre";
import { Formulaire } from "@/components/formulaire/Formulaire";

/**
 * Rédaction et envoi : fichiers (POST /fichiers), puis message (POST /messages).
 * Un message envoyé ne se modifie ni ne se retire.
 */
export function MessageForm({
  destinataireIds,
  reponseAId,
  label,
  submitLabel,
  onSent,
  onCancel,
  children,
}: {
  destinataireIds: string[];
  /** Message auquel on répond : la réponse rejoint sa discussion. */
  reponseAId?: string;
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
  const { accessToken } = useAuthStore();
  const [fichiers, setFichiers] = useState<File[]>([]);
  // Un fichier déjà déposé est réutilisé si la suite échoue : pas de second dépôt.
  const deposes = useRef(new Map<File, string>());
  const [depot, setDepot] = useState(false);
  const [erreurDepot, setErreurDepot] = useState("");
  const enCours = submitting || depot;
  const manque =
    destinataireIds.length === 0 ? "Choisissez au moins un destinataire." : !contenu.trim()
        ? "Écrivez votre message."
        : fichiers.length > PIECES_MAX
          ? `Un message ne peut pas avoir plus de ${PIECES_MAX} pièces jointes.`
          : "";

  /** Un par un : sur un réseau lent, des envois simultanés se gêneraient. */
  async function deposerFichiers(jeton: string): Promise<string[]> {
    const ids: string[] = [];
    for (const f of fichiers) {
      let id = deposes.current.get(f);
      if (!id) {
        try {
          id = (await deposerFichier(f, null, jeton)).id;
        } catch (e) {
          throw new Error(`« ${f.name} » n'a pas été envoyé. ${mutationErrorMessage(e)}`);
        }
        deposes.current.set(f, id);
      }
      ids.push(id);
    }
    return ids;
  }

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (enCours || !accessToken) return;
    setTente(true);
    setErreurDepot("");
    if (manque) return;
    let fichierIds: string[] = [];
    if (fichiers.length > 0) {
      setDepot(true);
      try {
        fichierIds = await deposerFichiers(accessToken);
      } catch (err) {
        setErreurDepot((err as Error).message);
        return;
      } finally {
        setDepot(false);
      }
    }
    const envoye = await run<MessageResponseDto>(API_MESSAGES, "POST", {
      destinataireIds,
      contenu: contenu.trim(),
      ...(fichierIds.length > 0 ? { fichierIds } : {}),
      ...(reponseAId ? { reponseAId } : {}),
    });
    if (envoye) onSent(envoye);
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 max-w-3xl rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="space-y-4">
        {children?.(enCours)}
        <Field label={label} htmlFor="contenu" hint="Un message envoyé ne se modifie plus." required>
          <textarea
            id="contenu"
            rows={7}
            maxLength={CONTENU_MAX}
            value={contenu}
            onChange={(e) => setContenu(e.target.value)}
            disabled={enCours}
            className={INPUT_CLASS}
          />
        </Field>
        <PiecesAJoindre value={fichiers} onChange={setFichiers} disabled={enCours} />
      </div>
      <FormFooter
        validationError={tente ? manque : ""}
        // Panne réseau : le message a pu partir, un second envoi ferait doublon.
        apiError={
          erreurDepot ||
          (error.startsWith("Erreur réseau")
            ? "Erreur réseau : vérifiez dans les messages envoyés qu'il n'est pas déjà parti avant de recommencer."
            : error)
        }
        submitting={enCours}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
