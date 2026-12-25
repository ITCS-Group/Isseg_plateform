import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";

/** Étapes datées d'une démarche, de la plus ancienne à la plus récente. */
export function Etapes({ etapes }: { etapes: { label: string; le: string }[] }) {
  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-etapes"
    >
      <h2 id="titre-etapes" className="text-base font-semibold text-navy">
        Étapes
      </h2>
      <ol className="mt-3 space-y-3">
        {etapes.map((e, i) => (
          <li key={`${e.le}-${i}`} className="border-l-2 border-navy/10 pl-3">
            <p className="text-sm font-medium text-navy">{e.label}</p>
            <p className="text-xs text-navy/60">{formatDateTime(e.le)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
