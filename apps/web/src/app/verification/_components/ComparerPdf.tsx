"use client";

import { useEffect, useState } from "react";
import { comparaisonPossible, empreinte } from "../_lib/verification";

type Resultat = "calcul" | "identique" | "different" | "illisible";

/** Compare un PDF à l'original archivé, sans l'envoyer. */
export function ComparerPdf({ sha256, revoque }: { sha256: string; revoque: boolean }) {
  const [possible, setPossible] = useState(false);
  const [nom, setNom] = useState("");
  const [resultat, setResultat] = useState<Resultat | null>(null);

  // Après le montage : le serveur ne sait pas ce que le navigateur permet.
  useEffect(() => setPossible(comparaisonPossible()), []);
  if (!possible) return null;

  async function comparer(fichier: File) {
    setNom(fichier.name);
    setResultat("calcul");
    try {
      setResultat((await empreinte(fichier)) === sha256.toLowerCase() ? "identique" : "different");
    } catch {
      setResultat("illisible");
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-comparer">
      <h2 id="titre-comparer" className="text-base font-semibold text-navy">
        Vous avez reçu le fichier PDF ?
      </h2>
      <p id="aide-comparer" className="mt-1 text-sm text-navy/70">
        Comparez-le à l&rsquo;original : c&rsquo;est le contrôle le plus sûr. Le fichier reste sur votre appareil.
      </p>
      <label
        htmlFor="fichier-pdf"
        className="mt-3 flex cursor-pointer items-center justify-center rounded-lg border border-navy/20 bg-white px-4 py-2 text-sm font-medium text-navy focus-within:ring-2 focus-within:ring-navy hover:bg-page sm:inline-flex"
      >
        Choisir le PDF
        <input
          id="fichier-pdf"
          type="file"
          accept="application/pdf"
          aria-describedby="aide-comparer"
          disabled={resultat === "calcul"}
          onChange={(e) => {
            const fichier = e.target.files?.[0];
            // Remis à zéro : le même fichier peut être choisi de nouveau.
            e.target.value = "";
            if (fichier) void comparer(fichier);
          }}
          className="sr-only"
        />
      </label>
      <div aria-live="polite" className="mt-3 text-sm empty:hidden">
        {resultat === "calcul" && <p className="text-navy/60">Comparaison…</p>}
        {resultat === "identique" && (
          <p className="break-words text-status-green">
            « {nom} » est identique à l&rsquo;original.{revoque && " Le document reste révoqué."}
          </p>
        )}
        {resultat === "different" && (
          <p className="break-words text-status-red">
            « {nom} » n&rsquo;est pas le fichier d&rsquo;origine. Une copie scannée, photographiée ou réenregistrée donne
            aussi ce résultat : demandez le PDF tel que l&rsquo;ISSEG l&rsquo;a remis.
          </p>
        )}
        {resultat === "illisible" && (
          <p className="break-words text-status-red">« {nom} » n&rsquo;a pas pu être lu. Choisissez-le de nouveau.</p>
        )}
      </div>
    </section>
  );
}
