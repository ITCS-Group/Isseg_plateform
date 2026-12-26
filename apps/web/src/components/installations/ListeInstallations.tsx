"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { formatDate, toDateInputValue } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { useAuthStore } from "@/lib/auth";
import type { EcartsInstallation, Installation, LigneInstallation } from "@/lib/types/installations";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_ECARTS, MOTIF_MAX, peutInstaller } from "./installations";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Un inscrit ; le chef de section constate son installation, ou annule une erreur de saisie. */
function Inscrit({
  ligne: l,
  saisie,
  date,
  onChange,
  onRefresh,
}: {
  ligne: LigneInstallation;
  saisie: boolean;
  date: string;
  onChange: (i: Installation) => void;
  onRefresh: () => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [annulation, setAnnulation] = useState(false);
  const i = l.installation;
  const installe = i?.statut === "INSTALLE";
  const nom = `${l.prenom} ${l.nom}`;

  async function installer() {
    const resultat = await run<Installation>("/installations", "POST", {
      inscriptionId: l.inscriptionId,
      dateInstallation: date,
    });
    if (resultat) onChange(resultat);
  }

  async function annuler(motif: string) {
    if (!i) return;
    const resultat = await run<Installation>(`/installations/${i.id}/annulation`, "POST", {
      version: i.version,
      motif,
    });
    if (!resultat) return;
    setAnnulation(false);
    onChange(resultat);
  }

  return (
    <li className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words text-sm font-medium text-navy">{nom}</span>
            {installe ? (
              <StatusBadge
                label={`Installé le ${formatDate(i.dateInstallation)}`}
                className="bg-status-green/10 text-status-green"
              />
            ) : (
              <StatusBadge label="Non installé" className="bg-status-orange/10 text-status-orange" />
            )}
          </p>
          <p className="mt-1 break-words text-xs text-navy/60">
            {l.matricule ?? "Sans matricule"} · {l.classe.libelle}
          </p>
          {installe && i.observations && <p className="mt-1 break-words text-sm text-navy/70">{i.observations}</p>}
          {i?.statut === "ANNULEE" && i.motifAnnulation && (
            <p className="mt-1 break-words text-sm text-navy/70">Installation annulée : {i.motifAnnulation}</p>
          )}
        </div>
        {saisie && !annulation && (
          <button
            type="button"
            onClick={() => (installe ? setAnnulation(true) : installer())}
            disabled={submitting || (!installe && !date)}
            aria-label={installe ? `Annuler l'installation de ${nom}` : `Installer ${nom}`}
            className={`${installe ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS} shrink-0`}
          >
            {submitting ? "Envoi…" : installe ? "Annuler" : "Installer"}
          </button>
        )}
      </div>
      {annulation && (
        <MotifForm
          id={`motif-${l.inscriptionId}`}
          label="Motif de l'annulation"
          hint="L'étudiant redevient non installé. Le motif est conservé."
          max={MOTIF_MAX}
          submitLabel="Annuler l'installation"
          cancelLabel="Fermer"
          pending={submitting}
          error=""
          onSubmit={annuler}
          onCancel={() => {
            reset();
            setAnnulation(false);
          }}
        />
      )}
      {/* Un refus vient souvent d'un envoi déjà passé, ou d'un collègue : la liste se relit. */}
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={false} label="Actualiser la liste" />
    </li>
  );
}

function Liste({ base }: { base: string }) {
  const { accessToken, user } = useAuthStore();
  const url = useSearchParams();
  const [sectionId, setSectionId] = useState(url.get("sectionId") ?? "");
  const [classeId, setClasseId] = useState(url.get("classeId") ?? "");
  const [statut, setStatut] = useState(url.get("statut") ?? "");
  const [saisieQ, setSaisieQ] = useState("");
  const [q, setQ] = useState("");
  const [date, setDate] = useState(() => toDateInputValue(new Date().toISOString()));
  // Réponses des actions : la ligne reste à sa place, même si elle ne répond plus au filtre.
  const [maj, setMaj] = useState<Record<string, Installation>>({});

  const effectifs = useResource<EcartsInstallation>(API_ECARTS, accessToken);
  const classes = effectifs.data?.data ?? [];
  const sections = Array.from(new Map(classes.flatMap((c) => (c.section ? [[c.section.id, c.section]] : []))).values());

  const params: Record<string, string> = {};
  if (sectionId) params.sectionId = sectionId;
  if (classeId) params.classeId = classeId;
  if (statut) params.statut = statut;
  if (q) params.q = q;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<LigneInstallation>("/installations", {
    token: accessToken,
    limit: 50,
    params,
    enabled: !!accessToken,
  });
  const saisie = peutInstaller(user?.roles ?? []);

  /** Tout changement de filtre revient à la première page. */
  function filtrer(appliquer: () => void) {
    appliquer();
    setMaj({});
    setPage(1);
  }

  function rechercher(e: FormEvent) {
    e.preventDefault();
    filtrer(() => setQ(saisieQ.trim()));
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux effectifs" />
      <div className="mt-3">
        <PageHeader
          title="Étudiants à installer"
          description={
            saisie
              ? "Installez chaque étudiant inscrit qui s'est présenté en section."
              : "Étudiants inscrits cette année et leur installation, faite par le chef de section."
          }
        />
      </div>

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Étudiant" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisieQ}
                onChange={(e) => {
                  setSaisieQ(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Nom, prénom ou matricule"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Field label="Section" htmlFor="filtre-section">
            <select
              id="filtre-section"
              value={sectionId}
              onChange={(e) =>
                filtrer(() => {
                  setSectionId(e.target.value);
                  setClasseId("");
                })
              }
              className={INPUT_CLASS}
            >
              <option value="">Toutes</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.libelle}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Classe" htmlFor="filtre-classe">
            <select
              id="filtre-classe"
              value={classeId}
              onChange={(e) => filtrer(() => setClasseId(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Toutes</option>
              {classes
                .filter((c) => !sectionId || c.section?.id === sectionId)
                .map(({ classe }) => (
                  <option key={classe.id} value={classe.id}>
                    {classe.libelle} ({classe.codeClasse})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Installation" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={statut}
              onChange={(e) => filtrer(() => setStatut(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous les inscrits</option>
              <option value="NON_INSTALLE">Non installés</option>
              <option value="INSTALLE">Installés</option>
            </select>
          </Field>
        </div>
        {effectifs.status === "error" && <ErrorState message={effectifs.error} onRetry={effectifs.reload} />}
      </div>

      {saisie && (
        <div className="mt-4 max-w-xs">
          <Field label="Date d'installation" htmlFor="date" hint="Appliquée aux étudiants que vous installez." required>
            <input
              id="date"
              type="date"
              required
              max={toDateInputValue(new Date().toISOString())}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
      )}

      {status === "loading" && <LoadingState label="Chargement des étudiants…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucun étudiant ne correspond à ces critères." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/10 rounded-2xl border border-navy/10 bg-white">
            {data.map((l) => (
              <Inscrit
                key={l.inscriptionId}
                ligne={maj[l.inscriptionId] ? { ...l, installation: maj[l.inscriptionId] } : l}
                saisie={saisie}
                date={date}
                onRefresh={() => {
                  setMaj({});
                  refetch();
                }}
                onChange={(i) => setMaj((avant) => ({ ...avant, [l.inscriptionId]: i }))}
              />
            ))}
          </ul>
          {meta && (
            <PaginationBar
              meta={meta}
              onPageChange={(page) => {
                setMaj({});
                setPage(page);
              }}
              itemLabel="étudiant(s)"
            />
          )}
        </>
      )}
    </div>
  );
}

/** Inscrits de l'année active et leur installation — GET /installations. */
export function ListeInstallations({ base }: { base: string }) {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des étudiants…" />}>
      <Liste base={base} />
    </Suspense>
  );
}
