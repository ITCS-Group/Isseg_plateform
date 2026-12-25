"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { NouveauSignalement, SignalementDetail, TypeSignalement } from "@/lib/types/signalements";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { CHAMPS_ETAT_CIVIL, DESCRIPTION_MAX, VALEUR_MAX } from "../../_lib/signalements";

/** Dépôt d'un signalement — POST /signalements-scolarite/mes-signalements. */
export default function NouveauSignalementPage() {
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const [type, setType] = useState<TypeSignalement | "">("");
  const [champ, setChamp] = useState("");
  const [constatee, setConstatee] = useState("");
  const [attendue, setAttendue] = useState("");
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const etatCivil = type === "ETAT_CIVIL";
  const complet =
    !!type && !!description.trim() && (!etatCivil || (!!champ && !!constatee.trim() && !!attendue.trim()));

  async function deposer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !complet || pending) return;
    // L'API refuse un champ ou des valeurs pour une bourse : une saisie masquée n'est pas envoyée.
    const body: NouveauSignalement = etatCivil
      ? {
          type: "ETAT_CIVIL",
          champ,
          valeurConstatee: constatee.trim(),
          valeurAttendue: attendue.trim(),
          description: description.trim(),
        }
      : { type: "BOURSE", description: description.trim() };
    setPending(true);
    setError("");
    try {
      const s = await apiFetch<SignalementDetail>("/signalements-scolarite/mes-signalements", {
        method: "POST",
        token: accessToken,
        body,
      });
      router.replace(`/etudiant/signalements/${s.id}`);
    } catch (err) {
      setError(mutationErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <div>
      <BackLink href="/etudiant/signalements" label="Retour aux signalements" />
      <div className="mt-3">
        <PageHeader
          title="Faire un signalement"
          description="La Scolarité l'examine et vous répond ici. Votre dossier n'est pas modifié automatiquement."
        />
      </div>
      <form onSubmit={deposer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Votre signalement concerne" htmlFor="type-signalement" required wide>
            <select
              id="type-signalement"
              required
              value={type}
              onChange={(e) => setType(e.target.value as TypeSignalement | "")}
              disabled={pending}
              className={INPUT_CLASS}
            >
              <option value="">Choisir</option>
              <option value="ETAT_CIVIL">Une erreur dans mon état civil</option>
              <option value="BOURSE">Un problème de bourse</option>
            </select>
          </Field>
          {etatCivil && (
            <>
              <Field label="Information erronée" htmlFor="champ-signalement" required wide>
                <select
                  id="champ-signalement"
                  required
                  value={champ}
                  onChange={(e) => setChamp(e.target.value)}
                  disabled={pending}
                  className={INPUT_CLASS}
                >
                  <option value="">Choisir</option>
                  {Object.entries(CHAMPS_ETAT_CIVIL).map(([code, libelle]) => (
                    <option key={code} value={code}>
                      {libelle}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ce qui est écrit" htmlFor="valeur-constatee" hint="La valeur erronée, telle qu'elle apparaît." required>
                <input
                  id="valeur-constatee"
                  required
                  maxLength={VALEUR_MAX}
                  value={constatee}
                  onChange={(e) => setConstatee(e.target.value)}
                  disabled={pending}
                  className={INPUT_CLASS}
                />
              </Field>
              <Field label="Ce qui devrait être écrit" htmlFor="valeur-attendue" hint="La valeur de votre acte de naissance ou de votre pièce d'identité." required>
                <input
                  id="valeur-attendue"
                  required
                  maxLength={VALEUR_MAX}
                  value={attendue}
                  onChange={(e) => setAttendue(e.target.value)}
                  disabled={pending}
                  className={INPUT_CLASS}
                />
              </Field>
            </>
          )}
          <Field
            label="Explications"
            htmlFor="description-signalement"
            hint={etatCivil ? "Le document concerné, les circonstances." : "Les mois concernés, les démarches déjà faites."}
            required
            wide
          >
            <textarea
              id="description-signalement"
              required
              rows={5}
              maxLength={DESCRIPTION_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={pending}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        {error && <ErrorState message={error} />}
        <button
          type="submit"
          disabled={pending || !complet}
          className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
        >
          {pending ? "Envoi…" : "Envoyer le signalement"}
        </button>
      </form>
    </div>
  );
}
