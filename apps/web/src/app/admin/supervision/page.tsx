"use client";

import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { EtatComposant, Sante, Supervision } from "@/lib/types/supervision";
import { EnvoisEnEchec } from "./_components/EnvoisEnEchec";

const ETATS: Record<EtatComposant, { label: string; className: string }> = {
  ok: { label: "En marche", className: "bg-status-green/10 text-status-green" },
  lent: { label: "Lent", className: "bg-status-orange/10 text-status-orange" },
  indisponible: { label: "Ne répond pas", className: "bg-status-red/10 text-status-red" },
  inactif: { label: "Non utilisé", className: "bg-status-neutral/10 text-status-neutral" },
  inconnu: { label: "État inconnu", className: "bg-status-neutral/10 text-status-neutral" },
};

const FILES: Record<string, string> = {
  "notifications-email": "E-mails",
  "moodle-sync": "Moodle",
  "documents-pdf": "Documents PDF",
};

const nombre = (n: number) => n.toLocaleString("fr-FR");
const mo = (octets: number) => `${nombre(Math.round(octets / 1024 / 1024))} Mo`;

function duree(secondes: number): string {
  if (secondes < 60) return `${Math.round(secondes)} s`;
  if (secondes < 3600) return `${Math.round(secondes / 60)} min`;
  if (secondes < 86_400) return `${Math.round(secondes / 3600)} h`;
  return `${Math.round(secondes / 86_400)} j`;
}

function Bloc({ id, titre, etat, children }: { id: string; titre: string; etat?: EtatComposant; children?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-2xl border border-navy/10 bg-white p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-base font-semibold text-navy">
          {titre}
        </h2>
        {etat && <StatusBadge {...ETATS[etat]} />}
      </div>
      {children}
    </section>
  );
}

const Mesures = ({ children }: { children: ReactNode }) => (
  <dl className="mt-3 grid grid-cols-2 gap-3">{children}</dl>
);

function Composants({ sante, mesures }: { sante: Sante; mesures: Supervision }) {
  const { postgresql, redis, outbox } = mesures;
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Bloc id="titre-base" titre="Base de données" etat={sante.composants.postgresql}>
        {postgresql && (
          <Mesures>
            <DetailItem label="Réponse">{nombre(postgresql.latenceMs)} ms</DetailItem>
            <DetailItem label="Connexions">
              {postgresql.pool.occupees} occupée(s) sur {postgresql.pool.ouvertes}
            </DetailItem>
            <DetailItem label="Requêtes qui attendent">{nombre(postgresql.pool.enAttente)}</DetailItem>
            <DetailItem label="Requêtes lentes">{nombre(postgresql.requetesLentes)}</DetailItem>
          </Mesures>
        )}
      </Bloc>
      <Bloc id="titre-redis" titre="Redis" etat={sante.composants.redis}>
        {redis && (
          <Mesures>
            <DetailItem label="Réponse">{nombre(redis.latenceMs)} ms</DetailItem>
            <DetailItem label="Mémoire">
              {mo(redis.memoireOctets)}
              {redis.memoireMaxOctets > 0 && ` sur ${mo(redis.memoireMaxOctets)}`}
            </DetailItem>
          </Mesures>
        )}
      </Bloc>
      <Bloc id="titre-worker" titre="Traitements en arrière-plan" etat={sante.composants.worker}>
        <p className="mt-2 text-sm text-navy/60">
          Envoie les e-mails, produit les documents PDF et met Moodle à jour.
        </p>
      </Bloc>
      <Bloc id="titre-envois" titre="Envois à traiter">
        {outbox ? (
          <>
            {!outbox.relaisActif && (
              <p className="mt-2 text-sm text-status-orange">
                Le relais des envois est arrêté sur ce serveur (OUTBOX_RELAIS_ACTIF) : e-mails, documents PDF et
                Moodle attendent.
              </p>
            )}
            <Mesures>
              <DetailItem label="En attente">{nombre(outbox.enAttente)}</DetailItem>
              <DetailItem label="En échec">{nombre(outbox.enEchec)}</DetailItem>
              {outbox.enAttente > 0 && (
                <DetailItem label="Plus ancien">depuis {duree(outbox.attenteMaxS)}</DetailItem>
              )}
            </Mesures>
          </>
        ) : (
          <p className="mt-2 text-sm text-status-red">Mesure indisponible.</p>
        )}
      </Bloc>
    </div>
  );
}

function Files({ files }: { files: NonNullable<Supervision["files"]> }) {
  return (
    <div className="mt-6">
      <Bloc id="titre-files" titre="Files de traitement">
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm text-navy">
            <thead className="border-b border-navy/10 text-navy/50">
              <tr>
                {["File", "Traitée par", "En attente", "En cours", "Différés", "En échec"].map((t) => (
                  <th key={t} className="py-2 pr-4 font-medium">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.file} className="border-b border-navy/5 last:border-0">
                  <td className="py-2 pr-4 font-medium">{FILES[f.file] ?? f.file}</td>
                  <td className={`py-2 pr-4 ${f.consommateurs === 0 ? "text-status-red" : ""}`}>
                    {f.consommateurs === null ? "inconnu" : f.consommateurs === 0 ? "aucun worker" : `${f.consommateurs} worker(s)`}
                  </td>
                  <td className="py-2 pr-4">{nombre(f.enAttente)}</td>
                  <td className="py-2 pr-4">{nombre(f.enCours)}</td>
                  <td className="py-2 pr-4">{nombre(f.differes)}</td>
                  <td className={`py-2 pr-4 ${f.enEchec > 0 ? "text-status-red" : ""}`}>{nombre(f.enEchec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Bloc>
    </div>
  );
}

function Activite({ mesures }: { mesures: Supervision }) {
  const { http } = mesures;
  return (
    <div className="mt-6">
      <Bloc id="titre-activite" titre="Activité du serveur">
        <p className="mt-1 break-words text-sm text-navy/60">
          {http.fenetreMinutes} dernières minutes, serveur {mesures.instance} démarré le{" "}
          {formatDateTime(mesures.demarreeLe)}. Avec plusieurs serveurs, chaque lecture ne montre que celui qui
          répond.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <DetailItem label="Requêtes">{nombre(http.requetes)}</DetailItem>
          <DetailItem label="Erreurs du serveur">{nombre(http.erreurs5xx)}</DetailItem>
          <DetailItem label="Une sur deux en moins de">{nombre(http.p50Ms)} ms</DetailItem>
          <DetailItem label="95 % en moins de">{nombre(http.p95Ms)} ms</DetailItem>
        </dl>
        {http.routes.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-navy">Routes les plus sollicitées</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-xs text-navy">
                <thead className="border-b border-navy/10 text-navy/50">
                  <tr>
                    {["Route", "Requêtes", "Moyenne", "95 %", "Refus", "Erreurs"].map((t) => (
                      <th key={t} className="py-2 pr-4 font-medium">
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {http.routes.map((r) => (
                    <tr key={r.route} className="border-b border-navy/5 last:border-0">
                      <td className="break-all py-2 pr-4 font-mono">{r.route}</td>
                      <td className="py-2 pr-4">{nombre(r.requetes)}</td>
                      <td className="whitespace-nowrap py-2 pr-4">{nombre(Math.round(r.dureeMoyenneMs))} ms</td>
                      <td className="whitespace-nowrap py-2 pr-4">{nombre(r.p95Ms)} ms</td>
                      <td className="py-2 pr-4">{nombre(r.erreurs4xx)}</td>
                      <td className="py-2 pr-4">{nombre(r.erreurs5xx)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </Bloc>
    </div>
  );
}

/**
 * État technique de la plateforme — GET /health, /supervision et /outbox. Lu à
 * la demande, sans actualisation automatique : la page peut rester ouverte sur
 * une connexion limitée.
 */
export default function SupervisionPage() {
  const { user, accessToken } = useAuthStore();
  const admis = !!user?.roles.includes("ADMIN");
  const jeton = admis ? accessToken : null;
  const sante = useResource<Sante>("/health", jeton);
  const mesures = useResource<Supervision>("/supervision", jeton);
  const charge = sante.status === "loading" || mesures.status === "loading";

  function actualiser() {
    void sante.reload();
    void mesures.reload();
  }

  if (!admis) {
    return (
      <div className="p-4 md:p-6">
        <PageHeader title="Supervision" />
        <p className="mt-6 rounded-2xl border border-navy/10 bg-white p-5 text-sm text-navy" role="alert">
          La supervision est réservée au rôle ADMIN.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6">
      <PageHeader
        title="Supervision"
        description="État technique de la plateforme au moment de la lecture."
        action={
          <button type="button" onClick={actualiser} disabled={charge} className={SECONDARY_BUTTON_CLASS}>
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            {charge ? "Lecture…" : "Actualiser"}
          </button>
        }
      />
      {/* À l'actualisation, les dernières mesures restent affichées. */}
      {sante.data && mesures.data ? (
        <>
          {(sante.status === "error" || mesures.status === "error") && (
            <ErrorState message={`Mesures non actualisées. ${sante.error || mesures.error}`} />
          )}
          <Composants sante={sante.data} mesures={mesures.data} />
          {mesures.data.files && <Files files={mesures.data.files} />}
          <EnvoisEnEchec onRelance={() => void mesures.reload()} />
          <Activite mesures={mesures.data} />
        </>
      ) : charge ? (
        <LoadingState label="Lecture de l'état de la plateforme…" />
      ) : (
        <ErrorState message={sante.error || mesures.error} onRetry={actualiser} />
      )}
    </div>
  );
}
