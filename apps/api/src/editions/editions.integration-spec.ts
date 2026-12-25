import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient, TypePiecePublication } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { NumerotationService } from '../documents/numerotation.service';
import type { StorageService } from '../storage/storage.service';
import type { RegleAccesFichier } from '../storage/storage.types';
import type { EnregistrerPublicationDto } from './dto/editions.dto';
import { lireConfigEditions } from './editions.config';
import { EditionsService, REGISTRE_PUBLICATIONS } from './editions.service';

/**
 * Éditions universitaires (E-01) sur une vraie base : circuit complet, tours de
 * lecture, conditions de chaque étape, unicité de l'ISBN et du code d'archive,
 * concurrence, pièces et règle d'accès, catalogue, audit.
 */

const ISBN_1 = '978-2-1234-5680-3';
const ISBN_2 = '978-2-1234-5681-0';
const JOUR = '2026-01-15';
const PAGE = { page: 1, limit: 20 };
const OUVRAGE: EnregistrerPublicationDto = {
  type: 'OUVRAGE',
  titre: 'Didactique des sciences',
  auteurs: ['A. Premier', 'B. Second'],
};

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let editions: EditionsService;
let regle: RegleAccesFichier;
let acteur: string;

async function compte(): Promise<string> {
  const { id } = await prisma.utilisateur.create({
    data: { nom: 'N', prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  return id;
}

function service(env: Record<string, string> = {}): EditionsService {
  const storage = {
    enregistrerRegleAcces: (_entity: string, r: RegleAccesFichier) => {
      regle = r;
    },
  } as unknown as StorageService;
  const s = new EditionsService(
    prisma as never,
    new AuditService(),
    new NumerotationService(),
    storage,
    lireConfigEditions(env),
  );
  s.onModuleInit();
  return s;
}

function fichier(entityId: string, deposeParId = acteur, entity = 'Publication') {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'texte.pdf',
      typeMime: 'application/pdf',
      taille: 10,
      sha256: 'c'.repeat(64),
      deposeParId,
      entity,
      entityId,
    },
  });
}

async function joindre(id: string, type: TypePiecePublication) {
  const f = await fichier(id);
  return editions.ajouterPiece(id, { fichierId: f.id, type }, acteur);
}

const version = async (id: string) => (await editions.detail(id)).version;

async function enLecture(dto = OUVRAGE) {
  const { id } = await editions.enregistrer(dto, acteur);
  const { version: v } = await joindre(id, 'MANUSCRIT');
  return editions.transmettre(id, { version: v }, acteur);
}

async function acceptee(dto = OUVRAGE) {
  const { id } = await enLecture(dto);
  const { version: v } = await editions.donnerAvis(id, { lecteur: 'L. Un', sens: 'FAVORABLE' }, acteur);
  return editions.decider(id, { version: v, decision: 'ACCEPTEE', dateDecision: JOUR }, acteur);
}

/** Acceptée, avec version finale et, si donné, ISBN : prête à paraître. */
async function prete(isbn?: string, dto = OUVRAGE) {
  const { id } = await acceptee(dto);
  let p = await joindre(id, 'VERSION_FINALE');
  if (isbn) p = await editions.attribuerIsbn(id, { version: p.version, isbn }, acteur);
  return p;
}

const registre = () =>
  prisma.registreNumerotation.create({
    data: { code: REGISTRE_PUBLICATIONS, libelle: 'Publications', prefixe: 'PUB', chiffres: 4 },
  });

beforeAll(() => {
  prisma = createTestPrisma();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  editions = service();
  acteur = await compte();
});

describe('EditionsService — circuit (E-01)', () => {
  it('manuscrit → révision → second tour → acceptation → ISBN → parution → Bibliothèque', async () => {
    await registre();
    let p = await enLecture();
    expect(p).toMatchObject({ statut: 'EN_LECTURE', tour: 1 });
    p = await joindre(p.id, 'RAPPORT_LECTURE');
    p = await editions.donnerAvis(
      p.id,
      { lecteur: 'L. Un', sens: 'A_REVISER', commentaire: 'Chapitre 2 à revoir' },
      acteur,
    );
    p = await editions.decider(
      p.id,
      { version: p.version, decision: 'A_REVISER', dateDecision: JOUR, motif: 'Chapitre 2' },
      acteur,
    );
    expect(p).toMatchObject({ statut: 'A_REVISER', tour: 2, motifDecision: 'Chapitre 2', dateDecision: JOUR });

    // Le manuscrit du premier tour ne suffit pas au second.
    await expect(editions.transmettre(p.id, { version: p.version }, acteur)).rejects.toThrow(
      UnprocessableEntityException,
    );
    p = await joindre(p.id, 'MANUSCRIT');
    p = await editions.transmettre(p.id, { version: p.version }, acteur);
    // L'avis du premier tour non plus, et le même lecteur peut se prononcer à nouveau.
    const accord = { decision: 'ACCEPTEE' as const, dateDecision: JOUR };
    await expect(editions.decider(p.id, { version: p.version, ...accord }, acteur)).rejects.toThrow(
      /0 sur 1/,
    );
    p = await editions.donnerAvis(p.id, { lecteur: 'L. Un', sens: 'FAVORABLE' }, acteur);
    p = await editions.decider(p.id, { version: p.version, ...accord }, acteur);
    expect(p).toMatchObject({ statut: 'ACCEPTEE', tour: 2, motifDecision: null });
    expect(p.avis.map((a) => [a.tour, a.sens])).toEqual([
      [1, 'A_REVISER'],
      [2, 'FAVORABLE'],
    ]);

    p = await joindre(p.id, 'VERSION_FINALE');
    p = await editions.attribuerIsbn(p.id, { version: p.version, isbn: ISBN_1 }, acteur);
    expect(p.isbn).toBe('9782123456803');
    p = await editions.publier(p.id, { version: p.version, datePublication: JOUR }, acteur);
    expect(p).toMatchObject({ statut: 'PUBLIEE', datePublication: JOUR });
    expect(p.codeArchive).toBe(`PUB-${new Date().getUTCFullYear()}-0001`);

    const depot = { dateDepot: JOUR, exemplaires: 2 };
    p = await editions.deposerBibliotheque(p.id, { version: p.version, ...depot }, acteur);
    expect(p).toMatchObject({ statut: 'PUBLIEE', depotBibliothequeLe: JOUR, exemplairesBibliotheque: 2 });
    await expect(
      editions.deposerBibliotheque(p.id, { version: p.version, ...depot }, acteur),
    ).rejects.toThrow(ConflictException);

    const journal = await prisma.auditLog.findMany({ where: { entity: 'Publication', entityId: p.id } });
    expect(journal).toHaveLength(p.version);
    expect(journal.every((l) => l.utilisateurId === acteur)).toBe(true);
    // Le journal ne nomme pas les lecteurs et ne recopie pas leurs commentaires.
    expect(JSON.stringify(journal)).not.toMatch(/L\. Un|Chapitre 2 à revoir/);
  });

  it('ni ISBN, ni parution, ni décision hors de leur étape ; une notice transmise ne change plus', async () => {
    const p = await enLecture();
    const v = p.version;
    await expect(editions.modifier(p.id, { ...OUVRAGE, version: v }, acteur)).rejects.toThrow(ConflictException);
    await expect(editions.attribuerIsbn(p.id, { version: v, isbn: ISBN_1 }, acteur)).rejects.toThrow(
      ConflictException,
    );
    await expect(editions.publier(p.id, { version: v, datePublication: JOUR }, acteur)).rejects.toThrow(
      ConflictException,
    );
    const retiree = await editions.retirer(p.id, { version: v, motif: 'Auteur désisté' }, acteur);
    expect(retiree).toMatchObject({ statut: 'RETIREE', motifRetrait: 'Auteur désisté' });
    await expect(
      editions.donnerAvis(p.id, { lecteur: 'L. Un', sens: 'FAVORABLE' }, acteur),
    ).rejects.toThrow(ConflictException);
  });

  it('version périmée : refus ; un avis arrivé entre-temps bloque une décision prise sans lui', async () => {
    const p = await enLecture();
    const lu = await editions.donnerAvis(p.id, { lecteur: 'L. Un', sens: 'FAVORABLE' }, acteur);
    await editions.donnerAvis(p.id, { lecteur: 'L. Deux', sens: 'DEFAVORABLE' }, acteur);
    await expect(
      editions.decider(p.id, { version: lu.version, decision: 'ACCEPTEE', dateDecision: JOUR }, acteur),
    ).rejects.toThrow(/modifiée entre-temps/);
  });

  it('un avis par lecteur et par tour, sans tenir compte de la casse', async () => {
    const p = await enLecture();
    await editions.donnerAvis(p.id, { lecteur: 'L. Un', sens: 'FAVORABLE' }, acteur);
    await expect(
      editions.donnerAvis(p.id, { lecteur: 'l. un', sens: 'DEFAVORABLE' }, acteur),
    ).rejects.toThrow(ConflictException);
  });

  it('dates futures refusées, publication inconnue : 404', async () => {
    const p = await prete(ISBN_1);
    await expect(
      editions.publier(p.id, { version: p.version, datePublication: '2999-01-01' }, acteur),
    ).rejects.toThrow(UnprocessableEntityException);
    await expect(
      editions.transmettre('550e8400-e29b-41d4-a716-446655440000', { version: 1 }, acteur),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('EditionsService — notice, ISBN et code d’archive (E-01)', () => {
  it('numéro de revue : revue connue et numéro exigés ; réservés à ce type', async () => {
    const revue = { ...OUVRAGE, type: 'NUMERO_REVUE' as const };
    const enregistrer = (dto: EnregistrerPublicationDto) => editions.enregistrer(dto, acteur);
    await expect(enregistrer({ ...revue, revue: 'Pesso' })).rejects.toThrow(BadRequestException);
    await expect(enregistrer({ ...revue, revue: 'Autre', numeroRevue: '1' })).rejects.toThrow(
      UnprocessableEntityException,
    );
    await expect(enregistrer({ ...OUVRAGE, revue: 'Pesso', numeroRevue: '1' })).rejects.toThrow(
      BadRequestException,
    );
    expect(await enregistrer({ ...revue, revue: 'Pesso', numeroRevue: '1' })).toMatchObject({
      revue: 'Pesso',
      statut: 'DEPOSEE',
      version: 1,
    });
  });

  it('modifier remplace la notice : un champ facultatif absent est effacé', async () => {
    const p = await editions.enregistrer({ ...OUVRAGE, resume: 'Résumé' }, acteur);
    const apres = await editions.modifier(p.id, { ...OUVRAGE, titre: 'Nouveau titre', version: 1 }, acteur);
    expect(apres).toMatchObject({ titre: 'Nouveau titre', resume: null, version: 2 });
  });

  it('ISBN : clé contrôlée, unique, remplacement motivé', async () => {
    const p = await prete(ISBN_1);
    const autre = await acceptee();
    const attribuer = (id: string, v: number, isbn: string, motif?: string) =>
      editions.attribuerIsbn(id, { version: v, isbn, motif }, acteur);
    await expect(attribuer(autre.id, autre.version, '978-2-1234-5680-4')).rejects.toThrow(BadRequestException);
    await expect(attribuer(autre.id, autre.version, ISBN_1)).rejects.toThrow(/autre publication/);
    await expect(attribuer(p.id, p.version, ISBN_2)).rejects.toThrow(/motif/);
    expect((await attribuer(p.id, p.version, ISBN_2, 'Erreur de saisie')).isbn).toBe('9782123456810');
  });

  it('parution : version finale exigée ; ISBN exigé pour un ouvrage, pas pour une revue', async () => {
    const sansVersionFinale = await acceptee();
    const avecIsbn = await editions.attribuerIsbn(
      sansVersionFinale.id,
      { version: sansVersionFinale.version, isbn: ISBN_1 },
      acteur,
    );
    const publier = (id: string, v: number, codeArchive?: string) =>
      editions.publier(id, { version: v, datePublication: JOUR, codeArchive }, acteur);
    await expect(publier(avecIsbn.id, avecIsbn.version, 'A-1')).rejects.toThrow(/version finale/);

    const sansIsbn = await prete();
    await expect(publier(sansIsbn.id, sansIsbn.version, 'A-1')).rejects.toThrow(/ISBN/);

    const revue = await prete(undefined, {
      ...OUVRAGE,
      type: 'NUMERO_REVUE',
      revue: 'Faisceau',
      numeroRevue: '4',
    });
    expect(await publier(revue.id, revue.version, 'A-1')).toMatchObject({ statut: 'PUBLIEE', codeArchive: 'A-1' });
  });

  it('code d’archive : saisi unique, forme du registre réservée, registre absent signalé', async () => {
    const [a, b] = [await prete(ISBN_1), await prete(ISBN_2)];
    const publier = (p: { id: string; version: number }, codeArchive?: string) =>
      editions.publier(p.id, { version: p.version, datePublication: JOUR, codeArchive }, acteur);
    await expect(publier(a)).rejects.toThrow(/PUBLICATIONS introuvable/);
    await registre();
    await expect(publier(a, 'pub-2026-0007')).rejects.toThrow(/réservée/);
    await publier(a, 'ARCH 12');
    await expect(publier(b, 'ARCH 12')).rejects.toThrow(/déjà utilisé/);
    expect(await version(b.id)).toBe(b.version);
    expect((await publier(b)).codeArchive).toMatch(/^PUB-\d{4}-0001$/);
  });

  it('deux parutions simultanées de la même publication : une seule réussit, un seul numéro', async () => {
    await registre();
    const p = await prete(ISBN_1);
    const essais = await Promise.allSettled(
      [1, 2, 3].map(() => editions.publier(p.id, { version: p.version, datePublication: JOUR }, acteur)),
    );
    expect(essais.filter((e) => e.status === 'fulfilled')).toHaveLength(1);
    const compteur = await prisma.compteurNumerotation.findFirstOrThrow();
    expect(compteur.dernier).toBe(1);
  });
});

describe('EditionsService — pièces, accès et lecture (E-01)', () => {
  it('pièce : déposée par l’acteur, pour cette publication, à la bonne étape, une seule fois', async () => {
    const p = await editions.enregistrer(OUVRAGE, acteur);
    const autre = await editions.enregistrer(OUVRAGE, acteur);
    const joindreFichier = (fichierId: string, type: TypePiecePublication = 'MANUSCRIT') =>
      editions.ajouterPiece(p.id, { fichierId, type }, acteur);

    const dAutrui = await fichier(p.id, await compte());
    await expect(joindreFichier(dAutrui.id)).rejects.toThrow(NotFoundException);
    const ailleurs = await fichier(autre.id);
    await expect(joindreFichier(ailleurs.id)).rejects.toThrow(UnprocessableEntityException);
    const bon = await fichier(p.id);
    await expect(joindreFichier(bon.id, 'VERSION_FINALE')).rejects.toThrow(ConflictException);
    const { pieces } = await joindreFichier(bon.id);
    expect(pieces).toEqual([
      expect.objectContaining({ fichierId: bon.id, type: 'MANUSCRIT', tour: 1, nomOriginal: 'texte.pdf' }),
    ]);
    await expect(joindreFichier(bon.id)).rejects.toThrow(ConflictException);
  });

  it('fichiers : lecteurs du module seulement, et seulement s’ils sont joints', async () => {
    const p = await editions.enregistrer(OUVRAGE, acteur);
    const [joint, libre] = [await fichier(p.id), await fichier(p.id)];
    await editions.ajouterPiece(p.id, { fichierId: joint.id, type: 'MANUSCRIT' }, acteur);
    const lire = (role: string, f: typeof joint) =>
      regle({ id: 'x', roles: [role] } as never, f as never);
    expect(await lire('DIRECTEUR_INNOVATION', joint)).toBe(true);
    expect(await lire('RESPONSABLE_PUBLICATIONS', joint)).toBe(true);
    expect(await lire('ETUDIANT', joint)).toBe(false);
    expect(await lire('ADMIN', joint)).toBe(false);
    expect(await lire('RESPONSABLE_PUBLICATIONS', libre)).toBe(false);
  });

  it('catalogue : parutions seulement, notice seulement ; liste interne filtrée et paginée', async () => {
    const parue = await prete(ISBN_1);
    await editions.publier(parue.id, { version: parue.version, datePublication: JOUR, codeArchive: 'A-1' }, acteur);
    await editions.enregistrer({ ...OUVRAGE, titre: 'Didactique non parue' }, acteur);

    const catalogue = await editions.catalogue({ ...PAGE, q: 'DIDACTIQUE' });
    expect(catalogue.meta.total).toBe(1);
    expect(catalogue.data).toEqual([
      {
        id: parue.id,
        type: 'OUVRAGE',
        titre: OUVRAGE.titre,
        auteurs: OUVRAGE.auteurs,
        revue: null,
        numeroRevue: null,
        isbn: '9782123456803',
        datePublication: JOUR,
        codeArchive: 'A-1',
      },
    ]);
    expect((await editions.lister({ ...PAGE, limit: 1 })).meta).toMatchObject({ total: 2, totalPages: 2 });
    expect((await editions.lister({ ...PAGE, statut: 'DEPOSEE' })).data.map((x) => x.titre)).toEqual([
      'Didactique non parue',
    ]);
  });
});
