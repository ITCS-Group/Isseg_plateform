"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";
import type { SessionCertifianteDetail } from "@/lib/types/certifications";
import { API_CERTIFICATIONS, journeesEntre, JOURNEES_PAR_AJOUT, jourLong, pageSession } from "../_lib/certifications";

/** Ajout d'un regroupement : toutes ses journées d'un coup — POST /certifications/sessions/:id/journees. */
function AjoutJournees({
  session: s,
  onDone,
  onCancel,
}: {
  session: SessionCertifianteDetail;
  onDone: (message: string, session: SessionCertifianteDetail) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [sansWeekEnd, setSansWeekEnd] = useState(true);
  const connues = new Set(s.journees.map((j) => j.date));
  const dates = du ? journeesEntre(du, au, sansWeekEnd).filter((d) => !connues.has(d)) : [];
  const trop = dates.length > JOURNEES_PAR_AJOUT;

  async function ajouter(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const suivante = await run<SessionCertifianteDetail>(`${API_CERTIFICATIONS}/sessions/${s.id}/journees`, "POST", {
      dates,
    });
    if (suivante) onDone(`${dates.length} journée(s) ajoutée(s).`, suivante);
  }

  return (
    <Formulaire onSubmit={ajouter} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Du" htmlFor="journees-du" required>
          <input
            id="journees-du"
            type="date"
            required
            min={s.dateDebut}
            max={s.dateFin}
            value={du}
            onChange={(e) => setDu(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Au, compris" htmlFor="journees-au" hint="Laissez vide pour une seule journée.">
          <input
            id="journees-au"
            type="date"
            min={du || s.dateDebut}
            max={s.dateFin}
            value={au}
            onChange={(e) => setAu(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm text-navy">
        <input
          type="checkbox"
          checked={sansWeekEnd}
          onChange={(e) => setSansWeekEnd(e.target.checked)}
          disabled={submitting}
          className="h-4 w-4 accent-navy"
        />
        Sans les samedis et dimanches
      </label>
      <p className="mt-2 text-sm text-navy/70" role="status">
        {du && !trop && `${dates.length} journée(s) seront ajoutées.`}
      </p>
      <Exigence
        pour="journees-au"
        manque={!!du && (trop || dates.length === 0)}
        message={
          trop
            ? `${JOURNEES_PAR_AJOUT} journées au plus à la fois.`
            : "Aucune nouvelle journée : elles sont déjà prévues, ou tombent un samedi ou un dimanche."
        }
      />
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Ajout…" : "Ajouter ces journées"}
        </button>
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}

/** Journées de présence de la session, chacune avec sa feuille à relever. */
export function JourneesSession({
  session: s,
  gestion,
  onDone,
}: {
  session: SessionCertifianteDetail;
  gestion: boolean;
  onDone: (message: string, session: SessionCertifianteDetail) => void;
}) {
  const [ajout, setAjout] = useState(false);

  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-journees"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titre-journees" className="text-base font-semibold text-navy">
          Journées de présence
        </h2>
        {gestion && !ajout && (
          <button type="button" onClick={() => setAjout(true)} className={SECONDARY_BUTTON_CLASS}>
            Ajouter des journées
          </button>
        )}
      </div>
      {ajout && (
        <AjoutJournees
          session={s}
          onDone={(message, suivante) => {
            setAjout(false);
            onDone(message, suivante);
          }}
          onCancel={() => setAjout(false)}
        />
      )}
      {s.journees.length === 0 && !ajout && (
        <p className="mt-2 text-sm text-navy/60">
          Aucune journée. Ajoutez celles des regroupements pour y relever les présences.
        </p>
      )}
      {s.journees.length > 0 && (
        <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {s.journees.map((j) => (
            <li key={j.id} className="min-w-0">
              <Link
                href={`${pageSession(s.id)}/journees/${j.id}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-navy/10 px-3 py-2 hover:bg-page"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-navy first-letter:uppercase">{jourLong(j.date)}</span>
                  <span className={`block text-xs ${j.relevees < s.participants ? "text-status-orange" : "text-navy/60"}`}>
                    {j.relevees === 0
                      ? "Présences à relever"
                      : `${j.presents} présent(s), ${j.relevees} sur ${s.participants} relevé(s)`}
                  </span>
                </span>
                <ChevronRight size={16} className="flex-shrink-0 text-navy/40" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
