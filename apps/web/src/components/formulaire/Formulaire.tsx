"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type FormHTMLAttributes,
} from "react";
import { controler, messageChamp } from "./controle";

interface Contexte {
  erreurs: Record<string, string>;
  /** Un `Field` affiche lui-même l'erreur de son champ ; les autres vont au bas du formulaire. */
  declarer: (id: string) => () => void;
}

const ContexteFormulaire = createContext<Contexte | null>(null);

/** Erreur à afficher sous un champ, dans un `Formulaire`. */
export function useErreurChamp(id: string): string | undefined {
  const contexte = useContext(ContexteFormulaire);
  const declarer = contexte?.declarer;
  useEffect(() => declarer?.(id), [declarer, id]);
  return contexte?.erreurs[id];
}

const memes = (a: Record<string, string>, b: Record<string, string>) => {
  const cles = Object.keys(a);
  return cles.length === Object.keys(b).length && cles.every((c) => a[c] === b[c]);
};

/**
 * `<form>` de la plateforme. À l'envoi, chaque champ mal rempli porte son message
 * en français et le premier reçoit le focus ; `onSubmit` n'est appelé que si tout
 * est correct. Un message disparaît dès que le champ est corrigé.
 *
 * Le bouton d'envoi reste donc actif tant que rien n'est parti : un bouton grisé
 * ne dit pas ce qui manque. Les règles se posent sur les champs (`required`,
 * `minLength`, `pattern`…) ; un sélecteur sans champ natif utilise `Exigence`.
 */
export function Formulaire({ onSubmit, children, ...props }: FormHTMLAttributes<HTMLFormElement>) {
  const formulaire = useRef<HTMLFormElement>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [champs, setChamps] = useState<ReadonlySet<string>>(new Set());

  const declarer = useCallback((id: string) => {
    setChamps((s) => new Set(s).add(id));
    return () =>
      setChamps((s) => {
        const reste = new Set(s);
        reste.delete(id);
        return reste;
      });
  }, []);

  /** Met à jour les messages affichés, sans en ajouter sur les champs pas encore signalés. */
  const actualiser = useCallback(() => {
    if (!formulaire.current) return;
    const actuelles = controler(formulaire.current);
    setErreurs((avant) => {
      const apres = Object.fromEntries(actuelles.filter((e) => e.id in avant).map((e) => [e.id, e.message]));
      return memes(avant, apres) ? avant : apres;
    });
  }, []);

  // Après chaque rendu : la correction peut venir d'un sélecteur, sans événement de saisie.
  const signale = Object.keys(erreurs).length > 0;
  useEffect(() => {
    if (signale) actualiser();
  });

  function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trouvees = controler(e.currentTarget);
    setErreurs(Object.fromEntries(trouvees.map((x) => [x.id, x.message])));
    if (trouvees.length === 0) return onSubmit?.(e);
    trouvees[0].element.focus({ preventScroll: true });
    trouvees[0].element.scrollIntoView({ block: "center" });
  }

  /** En quittant un champ rempli de travers, sans attendre l'envoi. Un champ vide ne dit rien. */
  function quitter(e: FocusEvent<HTMLFormElement>) {
    const champ = e.target;
    if (!(champ instanceof HTMLInputElement || champ instanceof HTMLTextAreaElement)) return;
    const message = champ.value ? messageChamp(champ) : "";
    const id = champ.id || champ.name;
    if (message && id) setErreurs((avant) => ({ ...avant, [id]: message }));
  }

  const contexte = useMemo(() => ({ erreurs, declarer }), [erreurs, declarer]);
  const sansChamp = Object.entries(erreurs).filter(([id]) => !champs.has(id));

  return (
    <ContexteFormulaire.Provider value={contexte}>
      <form {...props} ref={formulaire} noValidate onSubmit={envoyer} onInput={actualiser} onBlur={quitter}>
        {children}
        {sansChamp.length > 0 && (
          <ul className="col-span-full mt-3 w-full space-y-1 text-sm text-status-red">
            {sansChamp.map(([id, message]) => (
              <li key={id}>{message}</li>
            ))}
          </ul>
        )}
        {signale && (
          <p className="sr-only" role="alert">
            {Object.keys(erreurs).length > 1
              ? `${Object.keys(erreurs).length} champs sont à corriger.`
              : `À corriger : ${Object.values(erreurs)[0]}`}
          </p>
        )}
      </form>
    </ContexteFormulaire.Provider>
  );
}

/**
 * Condition d'envoi sans champ natif (personne ou objet choisi dans un sélecteur,
 * montant illisible) : `pour` est l'`id` du champ sous lequel le message s'affiche.
 */
export function Exigence({ pour, manque, message }: { pour: string; manque: boolean; message: string }) {
  return manque ? <span hidden data-exigence={message} data-pour={pour} /> : null;
}
