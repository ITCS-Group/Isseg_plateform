"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Mail, Lock, AlertCircle } from "lucide-react";
import { IssegLogo } from "@isseg/ui";
import { login, useAuthStore } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { resolveDashboardRoute } from "@/lib/espaces";
import { MESSAGE_SESSION_EXPIREE } from "@/lib/session";
import { useSaisieAnticipee } from "@/lib/useSaisieAnticipee";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

const ICONE_CHAMP = "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy/50 mt-0.5";

export default function LoginPage() {
  const router = useRouter();
  const sessionExpiree = useAuthStore((s) => s.expiree);
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useSaisieAnticipee({ email: setEmail, "mot-de-passe": setMotDePasse });

  async function handleSubmit() {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const user = await login(email, motDePasse);
      const dashboardRoute = resolveDashboardRoute(user.roles);
      if (dashboardRoute) {
        router.push(dashboardRoute);
      } else {
        setError(
          `Connexion réussie, mais aucun tableau de bord n'est encore disponible pour le rôle ${user.roles.join(", ") || "(aucun)"}.`,
        );
      }
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 429) {
          setError("Trop de tentatives. Réessayez dans une minute.");
        } else {
          setError(e.message || "Identifiants invalides.");
        }
      } else {
        setError("Impossible de contacter le serveur.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center p-4"
      style={{ background: "linear-gradient(160deg, #0B2559 0%, #0d2f6e 60%, #122f70 100%)" }}
    >
      <div className="mb-8 flex flex-col items-center text-white">
        <IssegLogo />
        <h1 className="mt-4 text-2xl font-bold tracking-wide">ISSEG</h1>
        <p className="mt-1 text-center text-sm text-white/60">
          Institut Supérieur des Sciences de l&apos;Éducation de Guinée
        </p>
      </div>

      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
        <h2 className="mb-1 text-xl font-semibold text-navy">Connexion</h2>
        <p className="mb-6 text-sm text-navy/60">Accédez à votre espace académique</p>

        {sessionExpiree && !error && (
          <p role="status" className="mb-4 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm text-navy">
            {MESSAGE_SESSION_EXPIREE}
          </p>
        )}

        <Formulaire onSubmit={() => void handleSubmit()} className="space-y-4">
          <Field label="Adresse e-mail" htmlFor="email" required>
            <div className="relative">
              <Mail size={16} className={ICONE_CHAMP} aria-hidden="true" />
              <input
                id="email"
                type="email"
                required
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="prenom.nom@isseg.gn"
                className={`${INPUT_CLASS} pl-10`}
              />
            </div>
          </Field>

          <Field label="Mot de passe" htmlFor="mot-de-passe" required>
            <div className="relative">
              <Lock size={16} className={ICONE_CHAMP} aria-hidden="true" />
              <input
                id="mot-de-passe"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={motDePasse}
                onChange={(e) => setMotDePasse(e.target.value)}
                className={`${INPUT_CLASS} pl-10 pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                className="absolute bottom-0 right-0 top-1 flex w-11 items-center justify-center text-navy/60 hover:text-navy"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>

          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-navy hover:underline">Mot de passe oublié ?</summary>
            <p className="mt-1 text-navy/70">
              Adressez-vous à l&apos;administrateur de la plateforme : il vous donnera un nouveau mot de passe.
            </p>
          </details>

          {error && (
            <p role="alert" className="flex items-start gap-1.5 text-sm text-status-red">
              <AlertCircle size={14} className="mt-1 flex-shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gold py-3 text-sm font-semibold text-navy transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? "Connexion…" : "Se connecter"}
          </button>
        </Formulaire>
      </div>

      <Link href="/verification" className="mt-6 text-sm text-white/80 underline hover:text-white">
        Vérifier l&apos;authenticité d&apos;un document
      </Link>
      <p className="mt-4 text-center text-xs text-white/40">© 2026 ISSEG · Conakry, République de Guinée</p>
    </div>
  );
}
