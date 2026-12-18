import { BackLink } from "./BackLink";

/** Écran affiché quand le rôle courant n'a pas la capacité requise par la page. */
export function Forbidden({ backHref, backLabel }: { backHref: string; backLabel: string }) {
  return (
    <div>
      <BackLink href={backHref} label={backLabel} />
      <div className="mt-4 rounded-2xl border border-navy/10 bg-white p-5">
        <h1 className="text-lg font-semibold text-navy">Action non disponible pour votre profil</h1>
        <p className="mt-1 text-sm text-navy/60">
          Cette page est réservée au personnel habilité. Contactez la bibliothèque si vous avez besoin de cette
          opération.
        </p>
      </div>
    </div>
  );
}
