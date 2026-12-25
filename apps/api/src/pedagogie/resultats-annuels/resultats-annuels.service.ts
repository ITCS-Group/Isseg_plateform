import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { EtapeCircuitNotes, Prisma, SessionNotes, TypeEpreuve } from '@prisma/client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { metaPagination } from '../../academic/academic.helpers';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { resoudrePorteeLecture } from '../portee-lecture';
import {
  calculerResultatAnnuel,
  type CoursEntree,
  type ResultatAnnuelCalcule,
  type TypeSessionNormale,
} from './calcul-resultats';
import type {
  PaginatedResultatsClasseResponseDto,
  ProgressionResponseDto,
  ResultatAnnuelResponseDto,
  ResultatAnnuelResumeDto,
  ResultatsClasseQueryDto,
} from './dto/resultats-annuels.dto';
import { ParametresCalculService } from './parametres-calcul.service';
import type { ConfigResultats } from './resultats-annuels.config';

export const CONFIG_RESULTATS = Symbol('CONFIG_RESULTATS');

/**
 * Rôles qui consultent les résultats de toute classe : Scolarité (dossier de
 * l'étudiant, relevés), DGA Études (commission pédagogique), Directeur
 * général. CHEF_DEPARTEMENT, CHEF_SECTION et SECRETAIRE_DEPARTEMENT les
 * consultent dans leur périmètre (B-03). ADMIN n'y a pas accès (moindre
 * privilège, REGLES § 5 règle 2 : des notes nominatives ne relèvent pas de
 * l'administration technique).
 */
export const ROLES_RESULTATS_SANS_RESTRICTION = ['SCOLARITE', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'];

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Client = PrismaService | Prisma.TransactionClient;

/** Classe et année d'un calcul, avec la filière dont dépendent les paramètres. */
interface ClasseAnnee {
  classeId: string;
  anneeId: string;
  filiereId: string;
}

const INSCRIPTION_SELECT = {
  id: true,
  etudiantId: true,
  anneeId: true,
  classeId: true,
  etudiant: {
    select: {
      matriculeUnique: true,
      ine: true,
      utilisateur: { select: { nom: true, prenom: true } },
    },
  },
  anneeUniversitaire: { select: { libelle: true, dateDebut: true } },
  classe: { select: { libelle: true, filiereId: true, filiere: { select: { code: true } } } },
} satisfies Prisma.InscriptionSelect;

type InscriptionRow = Prisma.InscriptionGetPayload<{ select: typeof INSCRIPTION_SELECT }>;

/**
 * Résultats annuels des étudiants (chantier N-07), calculés à la demande à
 * partir des seuls lots de notes publiés (N-04) et des paramètres saisis par
 * la DGA Études. Aucun résultat n'est stocké en première version : une
 * correction après publication (N-06) ou une modification des paramètres se
 * reflète donc immédiatement, sans recalcul à déclencher.
 *
 * Les lectures nominatives sont journalisées comme consultations. Pour les
 * relevés (N-08), `calculerPourEtudiant` et `calculerPourInscriptions`
 * calculent sans contrôle d'accès ni journal : l'appelant en a la charge.
 */
@Injectable()
export class ResultatsAnnuelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
    private readonly parametres: ParametresCalculService,
    @Inject(CONFIG_RESULTATS) private readonly config: ConfigResultats,
  ) {}

  // ── Calcul réutilisable (N-08) ───────────────────────────────────────────

  /**
   * Résultats d'inscriptions d'une même classe et d'une même année. 409 si les
   * paramètres de la filière ne sont pas saisis, ou si un cours publié n'a
   * pas de maquette (coefficient, crédits).
   */
  async calculerPourInscriptions(
    client: Client,
    classeId: string,
    anneeId: string,
    inscriptionIds: string[],
  ): Promise<Map<string, ResultatAnnuelCalcule>> {
    const classe = await client.classe.findUnique({ where: { id: classeId }, select: { filiereId: true } });
    if (!classe) throw new NotFoundException(`Classe introuvable (id: ${classeId})`);
    return this.calculer(client, { classeId, anneeId, filiereId: classe.filiereId }, inscriptionIds);
  }

  /** Calcul proprement dit, pour un appelant qui connaît déjà la filière de la classe. */
  private async calculer(
    client: Client,
    { classeId, anneeId, filiereId }: ClasseAnnee,
    inscriptionIds: string[],
  ): Promise<Map<string, ResultatAnnuelCalcule>> {
    const parametres = await this.parametres.parametresDeCalcul(client, filiereId, anneeId);

    // Un cours fait partie de l'année de la classe s'il a un lot de session
    // normale pour cette année (hypothèse : les cours-classes ne sont pas
    // rattachés à une année).
    const lots = await client.lotNotes.findMany({
      where: { anneeId, coursClasse: { classeId } },
      select: {
        coursClasseId: true,
        session: true,
        etapeCourante: true,
        coursClasse: {
          select: {
            cours: { select: { codeCours: true, titre: true } },
            maquette: { select: { coefficient: true, credits: true } },
          },
        },
      },
      orderBy: { coursClasse: { cours: { codeCours: 'asc' } } },
    });
    const normaux = lots.filter((l) => l.session === SessionNotes.NORMALE);
    const publie = (session: SessionNotes, coursClasseId: string) =>
      lots.some(
        (l) =>
          l.coursClasseId === coursClasseId &&
          l.session === session &&
          l.etapeCourante === EtapeCircuitNotes.PUBLIE,
      );

    const sansMaquette = normaux.filter(
      (l) => l.etapeCourante === EtapeCircuitNotes.PUBLIE && !l.coursClasse.maquette,
    );
    if (sansMaquette.length > 0) {
      throw new ConflictException(
        'Coefficient et crédits non saisis pour des cours publiés de la classe : ' +
          sansMaquette.map((l) => l.coursClasse.cours.codeCours).join(', ') +
          '. La DGA Études doit compléter la maquette avant tout calcul.',
      );
    }

    const normauxPublies = normaux.filter((l) => l.etapeCourante === EtapeCircuitNotes.PUBLIE);
    const rattrapagesPublies = lots
      .filter((l) => l.session === SessionNotes.RATTRAPAGE && l.etapeCourante === EtapeCircuitNotes.PUBLIE)
      .map((l) => l.coursClasseId);
    const idsNormaux = normauxPublies.map((l) => l.coursClasseId);

    const [organisees, notes] = await Promise.all([
      // Épreuves organisées pour l'année : au moins une note d'une inscription
      // de l'année (hypothèse : les épreuves ne sont pas rattachées à une année).
      // La question est posée aux épreuves, pas aux notes : un `distinct` sur
      // les notes les ferait toutes remonter, Prisma dédoublonnant en mémoire.
      idsNormaux.length === 0
        ? Promise.resolve([])
        : client.epreuve.findMany({
            where: {
              coursClasseId: { in: idsNormaux },
              type: { not: TypeEpreuve.RATTRAPAGE },
              notes: { some: { inscription: { anneeId } } },
            },
            select: { id: true, type: true, coursClasseId: true },
          }),
      inscriptionIds.length === 0 || idsNormaux.length === 0
        ? Promise.resolve([])
        : client.noteEtudiant.findMany({
            where: { inscriptionId: { in: inscriptionIds }, epreuve: { coursClasseId: { in: idsNormaux } } },
            select: {
              inscriptionId: true,
              noteBrute: true,
              epreuve: { select: { id: true, type: true, coursClasseId: true } },
            },
          }),
    ]);

    const notesParInscription = new Map<string, (typeof notes)[number][]>();
    for (const note of notes) {
      const deja = notesParInscription.get(note.inscriptionId);
      if (deja) deja.push(note);
      else notesParInscription.set(note.inscriptionId, [note]);
    }

    const resultats = new Map<string, ResultatAnnuelCalcule>();
    for (const inscriptionId of inscriptionIds) {
      const sesNotes = notesParInscription.get(inscriptionId) ?? [];
      const cours: CoursEntree[] = normaux.map((lot) => {
        const id = lot.coursClasseId;
        const maquette = lot.coursClasse.maquette;
        const duCours = sesNotes.filter((n) => n.epreuve.coursClasseId === id);
        return {
          coursClasseId: id,
          codeCours: lot.coursClasse.cours.codeCours,
          titre: lot.coursClasse.cours.titre,
          coefficient: maquette?.coefficient ?? null,
          credits: maquette?.credits ?? null,
          lotNormalePublie: publie(SessionNotes.NORMALE, id),
          lotRattrapagePublie: rattrapagesPublies.includes(id),
          epreuvesNormales: organisees
            .filter((e) => e.coursClasseId === id)
            .map((e) => ({ id: e.id, type: e.type as TypeSessionNormale })),
          notesNormales: new Map(
            duCours
              .filter((n) => n.epreuve.type !== TypeEpreuve.RATTRAPAGE)
              .map((n) => [n.epreuve.id, n.noteBrute]),
          ),
          notesRattrapage: duCours
            .filter((n) => n.epreuve.type === TypeEpreuve.RATTRAPAGE)
            .map((n) => n.noteBrute),
        };
      });
      resultats.set(inscriptionId, calculerResultatAnnuel(cours, parametres));
    }
    return resultats;
  }

  /** Résultat d'un étudiant pour une année ; 404 sans inscription. */
  async calculerPourEtudiant(
    etudiantId: string,
    anneeId: string,
  ): Promise<{ inscription: InscriptionRow; resultat: ResultatAnnuelCalcule }> {
    const inscription = await this.inscription(etudiantId, anneeId);
    const resultat = await this.calculerUne(inscription);
    return { inscription, resultat };
  }

  // ── Lectures exposées ────────────────────────────────────────────────────

  async resultatsClasse(
    classeId: string,
    query: ResultatsClasseQueryDto,
    user: Appelant,
  ): Promise<PaginatedResultatsClasseResponseDto> {
    const classe = await this.prisma.classe.findUnique({
      where: { id: classeId },
      select: { filiereId: true },
    });
    if (!classe || !(await this.dansPerimetre(user, classe.filiereId))) {
      throw new NotFoundException(`Classe introuvable (id: ${classeId})`);
    }

    const where: Prisma.InscriptionWhereInput = { classeId, anneeId: query.anneeId };
    const [inscriptions, total] = await Promise.all([
      this.prisma.inscription.findMany({
        where,
        select: INSCRIPTION_SELECT,
        orderBy: [
          { etudiant: { utilisateur: { nom: 'asc' } } },
          { etudiant: { utilisateur: { prenom: 'asc' } } },
          { id: 'asc' },
        ],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.inscription.count({ where }),
    ]);

    const resultats = await this.calculer(
      this.prisma,
      { classeId, anneeId: query.anneeId, filiereId: classe.filiereId },
      inscriptions.map((i) => i.id),
    );

    await this.audit.recordConsultation(this.prisma, {
      entity: 'Classe',
      entityId: classeId,
      actorId: user.id,
      details: {
        objet: 'resultats-annuels',
        anneeId: query.anneeId,
        page: query.page,
        limit: query.limit,
        lignes: inscriptions.length,
      },
    });

    return {
      data: inscriptions.map((i) => versResume(i, resultats.get(i.id) as ResultatAnnuelCalcule)),
      meta: metaPagination(total, query.page, query.limit),
    };
  }

  async resultatEtudiant(
    etudiantId: string,
    anneeId: string,
    user: Appelant,
  ): Promise<ResultatAnnuelResponseDto> {
    const inscription = await this.prisma.inscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId, anneeId } },
      select: INSCRIPTION_SELECT,
    });
    if (!inscription || !(await this.dansPerimetre(user, inscription.classe.filiereId))) {
      throw this.introuvable();
    }
    return this.detailAudite(inscription, user);
  }

  /** Résultat de l'étudiant connecté : l'année demandée, sinon sa dernière inscription. */
  async mesResultats(anneeId: string | undefined, user: Appelant): Promise<ResultatAnnuelResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException('Aucun dossier étudiant n’est rattaché à votre compte.');

    const inscription = await this.prisma.inscription.findFirst({
      where: { etudiantId: etudiant.id, ...(anneeId ? { anneeId } : {}) },
      select: INSCRIPTION_SELECT,
      orderBy: { anneeUniversitaire: { dateDebut: 'desc' } },
    });
    if (!inscription) throw this.introuvable();
    return this.detailAudite(inscription, user);
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private async detailAudite(
    inscription: InscriptionRow,
    user: Appelant,
  ): Promise<ResultatAnnuelResponseDto> {
    const resultat = await this.calculerUne(inscription);
    const progression = await this.progression(inscription, resultat);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'Etudiant',
      entityId: inscription.etudiantId,
      actorId: user.id,
      details: { objet: 'resultats-annuels', anneeId: inscription.anneeId },
    });

    return {
      ...versResume(inscription, resultat),
      anneeId: inscription.anneeId,
      anneeLibelle: inscription.anneeUniversitaire.libelle,
      classeId: inscription.classeId,
      classeLibelle: inscription.classe.libelle,
      filiereCode: inscription.classe.filiere.code,
      cours: resultat.cours.map((c) => ({
        coursClasseId: c.coursClasseId,
        codeCours: c.codeCours,
        titre: c.titre,
        coefficient: nombre(c.coefficient),
        credits: c.credits,
        statut: c.statut,
        moyenneSessionNormale: nombre(c.moyenneSessionNormale),
        noteRattrapage: nombre(c.noteRattrapage),
        rattrapageApplique: c.rattrapageApplique,
        moyenne: nombre(c.moyenne),
        creditsAcquis: c.creditsAcquis,
        raison: c.raison,
      })),
      dettes: resultat.dettes,
      progression,
    };
  }

  /**
   * Crédits validés cumulés sur les années de l'étudiant jusqu'à celle
   * consultée. Une année dont les paramètres ou la maquette manquent est
   * signalée et non comptée.
   */
  private async progression(
    courante: InscriptionRow,
    resultatCourant: ResultatAnnuelCalcule,
  ): Promise<ProgressionResponseDto> {
    const precedentes = await this.prisma.inscription.findMany({
      where: {
        etudiantId: courante.etudiantId,
        id: { not: courante.id },
        anneeUniversitaire: { dateDebut: { lt: courante.anneeUniversitaire.dateDebut } },
      },
      select: {
        id: true,
        classeId: true,
        anneeId: true,
        anneeUniversitaire: { select: { libelle: true } },
        classe: { select: { filiereId: true } },
      },
      orderBy: { anneeUniversitaire: { dateDebut: 'asc' } },
    });

    let creditsCumules = resultatCourant.creditsValides;
    const anneesNonCalculees: string[] = [];
    for (const inscription of precedentes) {
      try {
        creditsCumules += (await this.calculerUne(inscription)).creditsValides;
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
        anneesNonCalculees.push(inscription.anneeUniversitaire.libelle);
      }
    }
    return { creditsCumules, creditsObjectifDiplome: this.config.creditsObjectifDiplome, anneesNonCalculees };
  }

  private async calculerUne(inscription: {
    id: string;
    classeId: string;
    anneeId: string;
    classe: { filiereId: string };
  }): Promise<ResultatAnnuelCalcule> {
    const { classeId, anneeId, classe } = inscription;
    const resultats = await this.calculer(
      this.prisma,
      { classeId, anneeId, filiereId: classe.filiereId },
      [inscription.id],
    );
    return resultats.get(inscription.id) as ResultatAnnuelCalcule;
  }

  private async inscription(etudiantId: string, anneeId: string): Promise<InscriptionRow> {
    const inscription = await this.prisma.inscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId, anneeId } },
      select: INSCRIPTION_SELECT,
    });
    if (!inscription) throw this.introuvable();
    return inscription;
  }

  /**
   * Rôle sans restriction, ou filière dans le périmètre (B-03). La restriction
   * « enseignant » ne donne aucun accès : un enseignant ne voit pas les
   * résultats annuels, qui couvrent les cours de ses collègues.
   */
  private async dansPerimetre(user: Appelant, filiereId: string): Promise<boolean> {
    const portee = await resoudrePorteeLecture(
      this.perimetres,
      this.prisma,
      user,
      ROLES_RESULTATS_SANS_RESTRICTION,
    );
    if (portee.type === 'tous') return true;
    return portee.type === 'perimetre' && portee.filiereIds.includes(filiereId);
  }

  private introuvable(): NotFoundException {
    return new NotFoundException('Aucune inscription de cet étudiant pour cette année universitaire.');
  }
}

function nombre(valeur: Prisma.Decimal | null): number | null {
  return valeur === null ? null : valeur.toNumber();
}

function versResume(inscription: InscriptionRow, resultat: ResultatAnnuelCalcule): ResultatAnnuelResumeDto {
  return {
    etudiantId: inscription.etudiantId,
    matricule: inscription.etudiant.matriculeUnique,
    ine: inscription.etudiant.ine,
    nom: inscription.etudiant.utilisateur.nom,
    prenom: inscription.etudiant.utilisateur.prenom,
    complet: resultat.complet,
    moyenneGenerale: nombre(resultat.moyenneGenerale),
    mention: resultat.mention,
    creditsValides: resultat.creditsValides,
    creditsInscrits: resultat.creditsInscrits,
    nombreDettes: resultat.dettes.length,
  };
}
