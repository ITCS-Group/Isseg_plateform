"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto, ClasseResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { deposerImport, PAGE_IMPORTS, peutImporter } from "../../_lib/imports";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Dépôt d'un export Parcoursup. Le fichier est analysé ; rien n'est encore créé. */
export default function NouvelImportPage() {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const annees = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });
  const [choix, setChoix] = useState("");
  const [classe, setClasse] = useState<PickerOption | null>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const anneeId = choix || annees.data?.find((a) => a.estActive)?.id || "";

  async function deposer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !fichier || envoi) return;
    setEnvoi(true);
    setErreur("");
    try {
      const depot = await deposerImport(fichier, { anneeId, classeParDefautId: classe?.id }, accessToken);
      router.push(`${PAGE_IMPORTS}/${depot.id}${depot.nouveau ? "" : "?deja=1"}`);
    } catch (err) {
      setErreur(mutationErrorMessage(err));
      setEnvoi(false);
    }
  }

  return (
    <div>
      <BackLink href={PAGE_IMPORTS} label="Retour aux imports" />
      <div className="mt-3">
        <PageHeader
          title="Importer un fichier Parcoursup"
          description="Le fichier est d'abord contrôlé, ligne par ligne. Aucun dossier n'est créé avant votre validation."
        />
      </div>
      {!peutImporter(user?.roles ?? []) ? (
        <ErrorState message="Seule la Scolarité importe un fichier Parcoursup." />
      ) : (
        <Formulaire
          onSubmit={deposer}
          className="mt-6 max-w-3xl space-y-5 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
        >
          <Field
            label="Fichier CSV"
            htmlFor="fichier"
            required
            hint="Un classeur Excel s'enregistre d'abord en CSV (Fichier, Enregistrer sous). Colonnes attendues : INE, nom, prénom, adresse e-mail et date de naissance ; téléphone et code de la classe si vous les avez."
          >
            <input
              id="fichier"
              type="file"
              required
              accept=".csv,.txt,text/csv"
              onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
              disabled={envoi}
              className={INPUT_CLASS}
            />
          </Field>
          <Field label="Année universitaire" htmlFor="annee" required>
            <select
              id="annee"
              required
              value={anneeId}
              onChange={(e) => setChoix(e.target.value)}
              disabled={envoi || annees.status !== "ready"}
              className={INPUT_CLASS}
            >
              <option value="" disabled>
                {annees.status === "loading" ? "Chargement…" : "Choisir…"}
              </option>
              {annees.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.libelle}
                  {a.estActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </Field>
          {annees.status === "error" && <ErrorState message={annees.error} onRetry={annees.refetch} />}
          <Field
            label="Classe des lignes sans classe"
            htmlFor="classe"
            hint="Facultatif. Sans ce choix, une ligne qui n'indique pas sa classe est refusée."
          >
            <EntityPicker<ClasseResponseDto>
              id="classe"
              path="/classes"
              value={classe}
              onChange={setClasse}
              toOption={(c) => ({ id: c.id, primary: c.codeClasse, secondary: `${c.libelle}, ${c.filiere.nom}` })}
              emptyLabel="Aucune classe choisie"
              searchLabel="Rechercher une classe par code ou par libellé"
              itemLabel="classe(s)"
              noItemsLabel="Aucune classe enregistrée."
              allowClear
              disabled={envoi}
            />
          </Field>
          {erreur && <ErrorState message={erreur} />}
          <button type="submit" disabled={envoi} className={PRIMARY_BUTTON_CLASS}>
            {envoi ? "Contrôle du fichier…" : "Contrôler le fichier"}
          </button>
        </Formulaire>
      )}
    </div>
  );
}
