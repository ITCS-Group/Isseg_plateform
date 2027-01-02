// Relais de l'API par l'adresse du portail (facultatif). Le cookie de session est
// SameSite=Strict : si le portail et l'API sont sur deux sites différents, le
// navigateur ne le renvoie pas et la session se perd au rechargement. Avec
// API_RELAIS_URL (origine de l'API, sans chemin) et NEXT_PUBLIC_API_URL=/api/v1,
// le navigateur ne connaît que le portail. Les deux valeurs sont figées au build.
const apiRelaisUrl = lireApiRelaisUrl(process.env.API_RELAIS_URL);

if (process.env.NEXT_PUBLIC_API_URL?.startsWith("/") && !apiRelaisUrl) {
  throw new Error("NEXT_PUBLIC_API_URL est relative : API_RELAIS_URL doit donner l'origine de l'API.");
}

function lireApiRelaisUrl(valeur) {
  if (!valeur?.trim()) return null;
  const url = URL.canParse(valeur.trim()) ? new URL(valeur.trim()) : null;
  if (!url || !/^https?:$/.test(url.protocol) || url.pathname !== "/" || url.search || url.hash || url.username) {
    throw new Error("API_RELAIS_URL : origine attendue, sans chemin (ex. https://api.exemple.org).");
  }
  return url.origin;
}

/** @type {import("next").NextConfig} */
const nextConfig = {
  // Attente maximale du relais. Le défaut (30 s) est trop court pour une API
  // mise en veille par son hébergeur, qui met près d'une minute à redémarrer.
  experimental: { proxyTimeout: 90_000 },
  async rewrites() {
    return apiRelaisUrl ? [{ source: "/api/v1/:path*", destination: `${apiRelaisUrl}/api/v1/:path*` }] : [];
  },
  transpilePackages: ["@isseg/ui"],
  // Le portail n'utilise pas next/image. Sans ce réglage, /_next/image resterait
  // ouvert à tous alors que Next 14 ne reçoit plus les correctifs de sécurité de
  // l'optimisation d'images.
  images: { unoptimized: true },
  async redirects() {
    return [
      // Ancienne route du dashboard enseignant, renommée lors de
      // l'harmonisation des routes (2026-08-21) — filet de sécurité
      // conservé même sans usage externe connu à ce jour.
      {
        source: "/teacher",
        destination: "/enseignant",
        permanent: true,
      },
    ];
  },
};
export default nextConfig;
