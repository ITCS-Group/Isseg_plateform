/**
 * Table de capacités de l'espace Bibliothèque — miroir exact des `@Roles()`
 * backend vérifiés dans apps/api/src/bibliotheque/** (controllers ouvrages,
 * emprunts, abonnes, reservations, documents-academiques, stats). Sert
 * uniquement à l'UX (masquer un lien ou un bouton, éviter un appel voué au
 * 403) — le backend reste la seule autorité de sécurité.
 *
 * Ne pas étendre sans revérifier le `@Roles()` réel du controller concerné.
 */
const GESTION_BIBLIOTHEQUE = ["ADMIN", "BIBLIOTHECAIRE", "RESPONSABLE_BIBLIOTHEQUE"] as const;
const GESTION_NUMERISATION = ["ADMIN", "RESPONSABLE_NUMERISATION"] as const;
const LECTEURS = ["ETUDIANT", "ENSEIGNANT"] as const;

export const BIBLIOTHEQUE_CAPABILITIES = {
  ouvrages: {
    // GET /ouvrages, GET /ouvrages/:id — @Roles(MANAGE_ROLES, 'ETUDIANT', 'ENSEIGNANT')
    view: [...GESTION_BIBLIOTHEQUE, ...LECTEURS],
    // POST / PATCH / DELETE /ouvrages — @Roles(MANAGE_ROLES)
    manage: [...GESTION_BIBLIOTHEQUE],
  },
  emprunts: {
    // GET /emprunts — ETUDIANT/ENSEIGNANT ne voient que leurs propres emprunts (filtrage backend)
    view: [...GESTION_BIBLIOTHEQUE, ...LECTEURS],
    // POST /emprunts, PATCH /emprunts/:id/retour — @Roles(MANAGE_ROLES)
    manage: [...GESTION_BIBLIOTHEQUE],
  },
  abonnes: {
    // GET / POST /abonnes — @Roles(MANAGE_ROLES) au niveau du controller
    manage: [...GESTION_BIBLIOTHEQUE],
  },
  reservations: {
    // POST /reservations — @Roles('ETUDIANT', 'ENSEIGNANT')
    create: [...LECTEURS],
  },
  documents: {
    // GET /documents-academiques(/:id) — @Roles(MANAGE_ROLES, 'ETUDIANT', 'ENSEIGNANT')
    view: [...GESTION_NUMERISATION, ...LECTEURS],
    // POST / PATCH /documents-academiques — @Roles('ADMIN', 'RESPONSABLE_NUMERISATION')
    manage: [...GESTION_NUMERISATION],
  },
  stats: {
    // GET /bibliotheque/stats/dashboard — @Roles('ADMIN', 'BIBLIOTHECAIRE', 'RESPONSABLE_BIBLIOTHEQUE')
    view: [...GESTION_BIBLIOTHEQUE],
  },
} as const;

/**
 * Rôles admis dans l'espace /bibliotheque : union des rôles qui ont accès à au
 * moins un endpoint du module. Volontairement distinct de ROLE_DASHBOARD_ROUTES
 * (lib/routes.ts), qui ne gère que la redirection post-connexion.
 */
export const BIBLIOTHEQUE_SPACE_ROLES: readonly string[] = Array.from(
  new Set<string>([...GESTION_BIBLIOTHEQUE, ...GESTION_NUMERISATION, ...LECTEURS]),
);

type Capabilities = typeof BIBLIOTHEQUE_CAPABILITIES;
type Area = keyof Capabilities;
type Action<A extends Area> = keyof Capabilities[A];

/** Vrai si au moins un des rôles de l'utilisateur possède la capacité demandée. */
export function hasBibliothequeCapability<A extends Area>(
  roles: string[],
  area: A,
  action: Action<A>,
): boolean {
  const allowed = BIBLIOTHEQUE_CAPABILITIES[area][action] as readonly string[];
  return roles.some((role) => allowed.includes(role));
}

export function canAccessBibliotheque(roles: string[]): boolean {
  return roles.some((role) => BIBLIOTHEQUE_SPACE_ROLES.includes(role));
}
