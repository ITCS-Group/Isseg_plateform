"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { CreateDossierBody, EtudiantListItem, TypeDossier } from "@/lib/types/inscriptions";
import type { AnneeUniversitaireResponseDto, ClasseResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { AnneeSelect } from "../../_components/AnneeSelect";
import { EtudiantForm } from "../../_components/EtudiantForm";
import { TYPE_DOSSIER_LABELS, TYPES_DOSSIER } from "../../_lib/inscriptions";

const etudiantOption = (e: EtudiantListItem): PickerOption => ({
  id: e.id,
  primary: `${e.prenom} ${e.nom}`,
  secondary: e.matricule ?? (e.ine ? `INE ${e.ine}` : "sans matricule"),
});

const classeOption = (c: ClasseResponseDto): PickerOption => ({
  id: c.id,
  primary: c.codeClasse,
  secondary: `${c.libelle}, ${c.niveau} (${c.filiere.nom})`,
});

/**
 * Création d'un dossier (brouillon) — POST /dossiers-inscription. L'étudiant
 * est choisi ou créé sur place ; pièces et paiement se constatent ensuite sur
 * la fiche du dossier.
 */
export default function NouveauDossierPage() {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();

  const [etudiant, setEtudiant] = useState<PickerOption | null>(null);
  const [creationEtudiant, setCreationEtudiant] = useState(false);
  const [classe, setClasse] = useState<PickerOption | null>(null);
  const [anneeId, setAnneeId] = useState("");
  const [typeDossier, setTypeDossier] = useState<TypeDossier | "">("");

  // L'API attend un identifiant d'année : la valeur vide du choix vaut l'année active.
  const active = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    limit: 1,
    params: { estActive: "true" },
    enabled: !!accessToken,
  });
  const annee = anneeId || active.data?.[0]?.id;

  async function creer() {
    if (!etudiant || !classe || !annee) return;
    const body: CreateDossierBody = { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee };
    if (typeDossier) body.typeDossier = typeDossier;
    const cree = await run<{ id: string }>("/dossiers-inscription", "POST", body);
    if (cree) router.push(`/scolarite/dossiers/${cree.id}`);
  }

  return (
    <div>
      <BackLink href="/scolarite/dossiers" label="Retour aux dossiers" />
      <div className="mt-4">
        <PageHeader
          title="Nouveau dossier"
          description="Un seul dossier par étudiant et par année. Les pièces et le reçu de paiement se constatent ensuite sur le dossier."
        />
      </div>

      <section
        className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
        aria-labelledby="titre-etudiant"
      >
        <h2 id="titre-etudiant" className="text-base font-semibold text-navy">
          1. Étudiant
        </h2>
        {creationEtudiant ? (
          <EtudiantForm
            onCancel={() => setCreationEtudiant(false)}
            onCreated={(e) => {
              setEtudiant(etudiantOption(e));
              setCreationEtudiant(false);
            }}
          />
        ) : (
          <>
            <EntityPicker<EtudiantListItem>
              id="etudiant"
              path="/etudiants"
              value={etudiant}
              onChange={setEtudiant}
              toOption={etudiantOption}
              emptyLabel="Aucun étudiant choisi"
              searchLabel="Rechercher un étudiant par nom, prénom, matricule ou INE"
              itemLabel="étudiant(s)"
              noItemsLabel="Aucun étudiant enregistré."
              disabled={submitting}
            />
            <button
              type="button"
              onClick={() => setCreationEtudiant(true)}
              disabled={submitting}
              className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
            >
              <UserPlus size={16} strokeWidth={1.75} />
              Étudiant absent de la liste
            </button>
          </>
        )}
      </section>

      <section
        className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
        aria-labelledby="titre-inscription"
      >
        <h2 id="titre-inscription" className="text-base font-semibold text-navy">
          2. Inscription demandée
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Classe" htmlFor="classe" required wide>
            <EntityPicker<ClasseResponseDto>
              id="classe"
              path="/classes"
              value={classe}
              onChange={setClasse}
              toOption={classeOption}
              emptyLabel="Aucune classe choisie"
              searchLabel="Rechercher une classe par code ou par libellé"
              itemLabel="classe(s)"
              noItemsLabel="Aucune classe enregistrée."
              disabled={submitting}
            />
          </Field>
          <Field label="Année universitaire" htmlFor="annee" required>
            <AnneeSelect id="annee" value={anneeId} onChange={setAnneeId} />
          </Field>
          <Field
            label="Type de dossier"
            htmlFor="type"
            hint="Détermine les pièces demandées, non modifiable ensuite. Automatique : réinscription si l'étudiant a déjà un matricule."
          >
            <select
              id="type"
              value={typeDossier}
              onChange={(e) => setTypeDossier(e.target.value as TypeDossier | "")}
              disabled={submitting}
              className={INPUT_CLASS}
            >
              <option value="">Automatique</option>
              {TYPES_DOSSIER.map((t) => (
                <option key={t} value={t}>
                  {TYPE_DOSSIER_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </section>

      {active.status === "error" && <ErrorState message={active.error} onRetry={active.refetch} />}
      {active.status === "ready" && !annee && (
        <ErrorState message="Aucune année universitaire active : choisissez une année, ou demandez à l'administrateur d'en activer une." />
      )}
      {error && <ErrorState message={error} />}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        {(!etudiant || !classe) && (
          <p className="text-sm text-navy/60">Choisissez un étudiant et une classe pour continuer.</p>
        )}
        <button
          type="button"
          onClick={creer}
          disabled={submitting || creationEtudiant || !etudiant || !classe || !annee}
          className={PRIMARY_BUTTON_CLASS}
        >
          {submitting ? "Création…" : "Créer le dossier"}
        </button>
      </div>
    </div>
  );
}
