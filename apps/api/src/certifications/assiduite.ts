export interface Assiduite {
  /** Journées de présence de la session. */
  journees: number;
  /** Journées relevées pour ce participant. */
  relevees: number;
  presents: number;
  /** En %, arrondi à l'entier inférieur ; nul sans journée. */
  taux: number | null;
}

/** Une journée non relevée ne vaut pas présence. */
export function calculerAssiduite(journees: number, presences: readonly { present: boolean }[]): Assiduite {
  const presents = presences.filter((p) => p.present).length;
  return {
    journees,
    relevees: presences.length,
    presents,
    taux: journees === 0 ? null : Math.floor((presents * 100) / journees),
  };
}

/** Ce qui empêche de prononcer la réussite, ou `null`. Sans minimum, le centre décide seul. */
export function obstacleReussite(a: Assiduite, minimum: number | null): string | null {
  if (minimum === null) return null;
  if (a.taux === null) return 'Aucune journée de présence : l’assiduité exigée ne peut pas être vérifiée';
  if (a.relevees < a.journees) return `Présence à relever pour ${a.journees - a.relevees} journée(s)`;
  if (a.taux < minimum) return `Assiduité insuffisante : ${a.taux} %, minimum ${minimum} %`;
  return null;
}

/** Même personne : nom et prénom sans accent, casse ni ponctuation, et date de naissance. */
export function cleParticipant(nom: string, prenom: string, dateNaissance: string): string {
  const forme = `${nom} ${prenom}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return `${forme}|${dateNaissance}`;
}
