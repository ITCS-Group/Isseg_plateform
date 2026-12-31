import {
  Award,
  BookMarked,
  ClipboardList,
  GraduationCap,
  HardHat,
  Headphones,
  Contact,
  FlaskConical,
  Fuel,
  Landmark,
  Library,
  LifeBuoy,
  Gavel,
  Mails,
  Megaphone,
  MessageSquare,
  Network,
  Presentation,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { ROLES_ESPACE_ANNONCES } from "@/app/annonces/_lib/annonces";
import { ROLES_ESPACE_ASSISTANCE } from "@/app/assistance/_lib/assistance";
import { BIBLIOTHEQUE_SPACE_ROLES } from "@/app/bibliotheque/_lib/permissions";
import { ROLES_ESPACE_COURRIER } from "@/app/courrier/_lib/courriers";
import { ROLES_ESPACE_DIRECTION } from "@/app/direction/_lib/diplomes";
import { ROLES_ESPACE_ENERGIE } from "@/app/energie/_lib/energie";
import { ROLES_ESPACE_ENSEIGNANT } from "@/app/enseignant/_lib/saisie";
import { ROLES_ESPACE_ETUDIANT } from "@/app/etudiant/_lib/notes";
import { ROLES_ESPACE_FINANCE } from "@/app/finance/_lib/engagements";
import { ROLES_ESPACE_INNOVATION } from "@/app/innovation/_lib/certifications";
import { PAGE_LABORATOIRES, ROLES_CONSULTATION_LABORATOIRES } from "@/app/laboratoires/_lib/laboratoires";
import { ROLES_ESPACE_MARCHES } from "@/app/marches/_lib/plans";
import { ROLES_ESPACE_MESSAGES } from "@/app/messages/_lib/messages";
import { ROLES_ESPACE_PEDAGOGIE } from "@/app/pedagogie/_lib/diplomes";
import { ROLES_ESPACE_PUBLICATIONS } from "@/app/publications/_lib/publications";
import { ROLES_ESPACE_RH } from "@/app/rh/_lib/personnel";
import { ROLES_ESPACE_SCOLARITE } from "@/app/scolarite/_lib/inscriptions";
import { ROLES_ESPACE_TRAVAUX } from "@/app/travaux/_lib/travaux";
import { ROLE_DASHBOARD_ROUTES } from "./routes";

export interface Espace {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Rôles admis par la garde de l'espace : la même liste, jamais une copie. */
  roles: readonly string[];
}

/** Rôles d'un espace gardé par useProtectedRoute, donc par ROLE_DASHBOARD_ROUTES. */
const rolesDeLaRoute = (route: string) =>
  Object.keys(ROLE_DASHBOARD_ROUTES).filter((role) => ROLE_DASHBOARD_ROUTES[role] === route);

/**
 * Les rôles sont ceux qui voient tous les laboratoires. Un responsable, quel que
 * soit son rôle, y entre aussi : son menu le propose (`useResponsableLaboratoire`).
 */
export const ESPACE_LABORATOIRES: Espace = {
  href: PAGE_LABORATOIRES,
  label: "Laboratoires",
  icon: FlaskConical,
  roles: ROLES_CONSULTATION_LABORATOIRES,
};

/** Espaces qui ont une page. Un nouvel espace s'ajoute ici pour figurer dans les menus. */
export const ESPACES: readonly Espace[] = [
  { href: "/admin", label: "Administration", icon: ShieldCheck, roles: rolesDeLaRoute("/admin") },
  { href: "/direction", label: "Direction", icon: Landmark, roles: ROLES_ESPACE_DIRECTION },
  { href: "/pedagogie", label: "Pédagogie", icon: Network, roles: ROLES_ESPACE_PEDAGOGIE },
  { href: "/scolarite", label: "Scolarité", icon: ClipboardList, roles: ROLES_ESPACE_SCOLARITE },
  { href: "/finance", label: "Finance", icon: Wallet, roles: ROLES_ESPACE_FINANCE },
  { href: "/marches", label: "Marchés publics", icon: Gavel, roles: ROLES_ESPACE_MARCHES },
  { href: "/rh", label: "Ressources humaines", icon: Contact, roles: ROLES_ESPACE_RH },
  { href: "/enseignant", label: "Enseignant", icon: Presentation, roles: ROLES_ESPACE_ENSEIGNANT },
  { href: "/etudiant", label: "Étudiant", icon: GraduationCap, roles: ROLES_ESPACE_ETUDIANT },
  { href: "/innovation", label: "Innovation", icon: Award, roles: ROLES_ESPACE_INNOVATION },
  { href: "/publications", label: "Éditions", icon: BookMarked, roles: ROLES_ESPACE_PUBLICATIONS },
  { href: "/courrier", label: "Courrier", icon: Mails, roles: ROLES_ESPACE_COURRIER },
  { href: "/bibliotheque", label: "Bibliothèque", icon: Library, roles: BIBLIOTHEQUE_SPACE_ROLES },
  { href: "/energie", label: "Énergie", icon: Fuel, roles: ROLES_ESPACE_ENERGIE },
  { href: "/it", label: "Support informatique", icon: LifeBuoy, roles: rolesDeLaRoute("/it") },
  ESPACE_LABORATOIRES,
  // En derniers : jamais la page d'arrivée d'un compte qui a un autre espace.
  { href: "/annonces", label: "Annonces", icon: Megaphone, roles: ROLES_ESPACE_ANNONCES },
  { href: "/travaux", label: "Travaux", icon: HardHat, roles: ROLES_ESPACE_TRAVAUX },
  { href: "/assistance", label: "Assistance", icon: Headphones, roles: ROLES_ESPACE_ASSISTANCE },
  { href: "/messages", label: "Messages", icon: MessageSquare, roles: ROLES_ESPACE_MESSAGES },
];

/** Espaces ouverts à au moins un des rôles. */
export function espacesDe(roles: readonly string[]): Espace[] {
  return ESPACES.filter((e) => e.roles.some((r) => roles.includes(r)));
}

/**
 * Route d'arrivée après connexion : le tableau de bord du premier rôle dont la
 * page existe, sinon le premier espace ouvert au compte. À défaut, la route
 * enregistrée du premier rôle reconnu, même sans page (cf. routes.ts), ou
 * `null` si aucun rôle n'est reconnu.
 */
export function resolveDashboardRoute(roles: readonly string[]): string | null {
  const routes = roles.map((r) => ROLE_DASHBOARD_ROUTES[r]).filter(Boolean);
  const existante = routes.find((route) => ESPACES.some((e) => e.href === route));
  return existante ?? espacesDe(roles)[0]?.href ?? routes[0] ?? null;
}
