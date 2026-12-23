import { ConflictException } from '@nestjs/common';
import { EtapeCircuitNotes, Prisma, SessionNotes, TypeEpreuve } from '@prisma/client';
import { ETAPE_INITIALE_CIRCUIT_NOTES, sessionDuTypeEpreuve } from './circuit-notes';

/**
 * Verrouillage des notes (N-02).
 *
 * Une note n'est modifiable directement (création, modification, suppression)
 * que tant que le lot de notes dont elle relève est à l'étape
 * SAISIE_ENSEIGNANT. Dès que le lot a quitté cette étape, toute modification
 * passe par le circuit : retour du lot à la saisie (rejet, N-03) ou, après
 * publication, correction formelle (N-06). REGLES_IMPLEMENTATION § 6.1 : une
 * note validée à une étape n'est plus modifiable hors workflow de correction.
 *
 * Aucun rôle n'est dispensé, ADMIN compris (pas de passe-droit implicite).
 *
 * Le lot d'une note se déduit sans clé étrangère (voir `LotNotes` dans le
 * schéma) : cours-classe de l'épreuve, année de l'inscription, session déduite
 * du type d'épreuve. Une note sans lot (lot pas encore constitué) reste
 * modifiable : la saisie est ouverte tant qu'aucun lot n'a été soumis.
 */
export interface CleLotNotes {
  coursClasseId: string;
  anneeId: string;
  session: SessionNotes;
}

/** Clé du lot dont relève une note, à partir de son épreuve et de son inscription. */
export function cleLotDeNote(
  epreuve: { coursClasseId: string; type: TypeEpreuve },
  inscription: { anneeId: string },
): CleLotNotes {
  return {
    coursClasseId: epreuve.coursClasseId,
    anneeId: inscription.anneeId,
    session: sessionDuTypeEpreuve(epreuve.type),
  };
}

/**
 * Filtre des notes qui relèvent d'un lot : épreuves du cours-classe dont le
 * type correspond à la session (RATTRAPAGE, ou tout autre type pour la
 * session NORMALE), inscriptions de l'année du lot. Réciproque de
 * `cleLotDeNote`.
 */
export function filtreNotesDuLot(cle: CleLotNotes): Prisma.NoteEtudiantWhereInput {
  return {
    epreuve: {
      coursClasseId: cle.coursClasseId,
      type:
        cle.session === SessionNotes.RATTRAPAGE
          ? TypeEpreuve.RATTRAPAGE
          : { not: TypeEpreuve.RATTRAPAGE },
    },
    inscription: { anneeId: cle.anneeId },
  };
}

/**
 * Refuse (409) l'écriture d'une note dont le lot a quitté SAISIE_ENSEIGNANT.
 *
 * À appeler dans la transaction qui écrit la note, avant l'écriture : la ligne
 * du lot est lue `FOR SHARE`, ce qui fait attendre une transition concurrente
 * du lot (un `UPDATE`, N-03) jusqu'à la fin de la transaction de la note, et
 * inversement fait relire à la note l'étape validée par une transition déjà
 * en cours. Plusieurs saisies de notes du même lot ne se bloquent pas entre
 * elles (verrou partagé).
 *
 * Limite connue : si aucun lot n'existe encore, rien n'est verrouillé ; un lot
 * créé puis soumis pendant la transaction de la note ne la bloque pas. La
 * fenêtre est de l'ordre de la durée d'une transaction et suppose deux
 * requêtes successives sur le lot ; elle est acceptée.
 */
export async function verifierSaisieOuverte(
  tx: Prisma.TransactionClient,
  cle: CleLotNotes,
): Promise<void> {
  // `::text` sur les colonnes d'enum : la comparaison ne dépend pas du nom
  // qualifié du type Postgres (schéma `isseg` sur Supabase, `public` ailleurs).
  const lignes = await tx.$queryRaw<Array<{ id: string; etapeCourante: EtapeCircuitNotes }>>`
    SELECT "id", "etapeCourante"::text AS "etapeCourante"
    FROM "LotNotes"
    WHERE "coursClasseId" = ${cle.coursClasseId}
      AND "anneeId" = ${cle.anneeId}
      AND "session"::text = ${cle.session}
    FOR SHARE`;

  const lot = lignes[0];
  if (lot && lot.etapeCourante !== ETAPE_INITIALE_CIRCUIT_NOTES) {
    throw new ConflictException(
      `Notes verrouillées : le lot de notes ${lot.id} est à l'étape ${lot.etapeCourante} du ` +
        'circuit de validation. Une modification passe par le retour du lot à la saisie ' +
        "enseignant ou par une correction formelle, jamais par une modification directe.",
    );
  }
}
