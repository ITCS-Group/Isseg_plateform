import { useEffect, useState } from "react";
import {
  API_LABORATOIRES,
  ROLES_CONSULTATION_LABORATOIRES,
  ROLES_ESPACE_LABORATOIRES,
} from "@/app/laboratoires/_lib/laboratoires";
import { apiFetch } from "./api";
import { useAuthStore } from "./auth";

/** Une seule question à l'API par compte et par visite, quel que soit le nombre d'écrans ouverts. */
let reponse: { userId: string; acces: Promise<boolean> } | null = null;

/**
 * Vrai pour un membre du personnel à qui un laboratoire est confié : aucun rôle
 * ne le dit, seule l'API le sait. Toujours faux pour un rôle qui voit déjà tous
 * les laboratoires, sans appel. Un échec masque le lien, rien de plus.
 */
export function useResponsableLaboratoire(): boolean {
  const { user, accessToken } = useAuthStore();
  const [responsable, setResponsable] = useState(false);
  const roles = user?.roles ?? [];
  const aDemander =
    roles.some((r) => ROLES_ESPACE_LABORATOIRES.includes(r)) &&
    !roles.some((r) => ROLES_CONSULTATION_LABORATOIRES.includes(r));
  const userId = user?.id;

  useEffect(() => {
    if (!userId || !accessToken || !aDemander) return;
    let actif = true;
    if (reponse?.userId !== userId) {
      const acces = apiFetch<{ consultation: boolean }>(`${API_LABORATOIRES}/acces`, { token: accessToken }).then(
        (a) => a.consultation,
        () => {
          reponse = null;
          return false;
        },
      );
      reponse = { userId, acces };
    }
    void reponse.acces.then((r) => actif && setResponsable(r));
    return () => {
      actif = false;
    };
  }, [userId, accessToken, aDemander]);

  return aDemander && responsable;
}
