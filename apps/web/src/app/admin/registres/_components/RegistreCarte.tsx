"use client";

import { useState, type FormEvent } from "react";
import type { RegistreNumerotation } from "@/lib/types/registres";
import { BADGE_FAVORABLE, BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { exempleNumero, LIBELLE_MAX, LIBELLE_MIN, usageRegistre } from "../_lib/registres";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Un registre : libellé et suspension, seuls réglages modifiables — PATCH /registres-numerotation/:id. */
export function RegistreCarte({
  registre: r,
  onDone,
}: {
  registre: RegistreNumerotation;
  onDone: (message: string) => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [action, setAction] = useState<"libelle" | "suspendre" | null>(null);
  const [libelle, setLibelle] = useState("");
  const usage = usageRegistre(r.code);
  const nouveau = libelle.trim();

  async function envoyer(corps: { libelle: string } | { actif: boolean }, message: string) {
    if (!(await run(`/registres-numerotation/${r.id}`, "PATCH", corps))) return;
    setAction(null);
    onDone(message);
  }

  function ouvrir(choix: typeof action) {
    reset();
    setLibelle(r.libelle);
    setAction(choix);
  }

  function renommer(e: FormEvent) {
    e.preventDefault();
    if (nouveau.length >= LIBELLE_MIN && nouveau !== r.libelle) envoyer({ libelle: nouveau }, "Libellé enregistré.");
  }

  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 break-words font-medium text-navy">{r.libelle}</p>
            <StatusBadge
              label={r.actif ? "En service" : "Suspendu"}
              className={r.actif ? BADGE_FAVORABLE : BADGE_NEUTRE}
            />
          </div>
          <p className="mt-1 break-words text-xs text-navy/60">Forme des numéros : {exempleNumero(r.prefixe, r.chiffres)}</p>
          <p className="mt-0.5 break-words text-xs text-navy/60">{usage ?? r.code}</p>
        </div>
        {!action && (
          <div className="flex flex-shrink-0 flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => ouvrir("libelle")}
              disabled={submitting}
              aria-label={`Modifier le libellé de ${r.libelle}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              Modifier le libellé
            </button>
            <button
              type="button"
              onClick={() =>
                r.actif ? ouvrir("suspendre") : envoyer({ actif: true }, `Registre « ${r.libelle} » remis en service.`)
              }
              disabled={submitting}
              aria-label={`${r.actif ? "Suspendre" : "Remettre en service"} ${r.libelle}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : r.actif ? "Suspendre" : "Remettre en service"}
            </button>
          </div>
        )}
      </div>

      {action === "libelle" && (
        <Formulaire onSubmit={renommer} className="mt-3">
          <Field label="Libellé" htmlFor={`libelle-${r.id}`} required>
            <input
              id={`libelle-${r.id}`}
              name="nouveau-libelle"
              required
              minLength={LIBELLE_MIN}
              maxLength={LIBELLE_MAX}
              autoComplete="off"
              value={libelle}
              onChange={(e) => setLibelle(e.target.value)}
              disabled={submitting}
              className={INPUT_CLASS}
            />
          </Field>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              disabled={submitting || nouveau.length < LIBELLE_MIN || nouveau === r.libelle}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Enregistrement…" : "Enregistrer le libellé"}
            </button>
            <button type="button" onClick={() => ouvrir(null)} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
              Revenir
            </button>
          </div>
        </Formulaire>
      )}
      {action === "suspendre" && (
        <ConfirmPanel
          id={`suspendre-${r.id}`}
          title={`Suspendre le registre « ${r.libelle} » ?`}
          confirmLabel="Suspendre le registre"
          pendingLabel="Envoi…"
          pending={submitting}
          tone="danger"
          onConfirm={() => envoyer({ actif: false }, `Registre « ${r.libelle} » suspendu.`)}
          onCancel={() => ouvrir(null)}
        >
          Plus aucun numéro ne sera attribué{usage && `, donc impossible de : ${usage.charAt(0).toLowerCase()}${usage.slice(1)}`}
          . Les numéros déjà attribués restent valables. Vous pourrez le remettre en service.
        </ConfirmPanel>
      )}
      {error && <ErrorState message={error} />}
    </li>
  );
}
