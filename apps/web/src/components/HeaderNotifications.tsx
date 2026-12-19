"use client";

import { NotificationCenter } from "@isseg/ui";
import { useNotifications } from "@/lib/useNotifications";

/**
 * Centre de notifications branché sur l'API, à placer dans l'en-tête de
 * chaque espace (prop `notifications` d'`AppHeader`, ou en-tête local).
 * À n'utiliser qu'une fois la session prête : le hook lit le jeton d'accès
 * dans `useAuthStore`.
 */
export function HeaderNotifications() {
  const props = useNotifications();
  return <NotificationCenter {...props} />;
}
