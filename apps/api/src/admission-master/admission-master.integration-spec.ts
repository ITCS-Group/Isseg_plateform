import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { lireConfigAdmissionMaster } from './admission-master.config';
import { CampagnesService } from './campagnes.service';
import { CandidaturesService, ENTITE_CANDIDATURE } from './candidatures.service';
import type { CandidatureDetailDto, DecisionAdmission } from './dto/admission-master.dto';

/**
 * Admission en master sur une vraie base : dossier, recevabilité, notes,
 * décision dans la limite des places, concurrence, contraintes et traces.
 */

type RegleAcces = (
  utilisateur: { id: string; roles: string[] },
  fichier: { id: string; entity: string; entityId: string | null },
) => Promise<boolean>;

const LIMITE = '2099-12-31';
let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let campagnes: CampagnesService;
let candidatures: CandidaturesService;
let regle: RegleAcces;
let dga: string;
let filiereId: string;
let anneeId: string;
let campagneId: string;
let licence: string;

async function compte(): Promise<string> {
  const donnees = { nom: uid('Nom'), prenom: 'P', email: `${uid('u')}@t.local`, motDePasseHash: 'x' };
  return (await prisma.utilisateur.create({ data: donnees })).id;
}

const identite = (nom = uid('Camara')) => ({
  nom,
  prenom: 'Mariama',
  dateNaissance: '1999-04-12',
  telephone: '+224 620 00 00 00',
  diplome: 'Licence en sciences de l’éducation',
  referencePaiement: 'REC-1',
});

const deposer = (nom?: string) =>
  candidatures.creer(campagneId, { ...identite(nom), fraisAcceptes: true }, dga);

/** Dossier complet, recevable, avec la même note à l'écrit et à l'oral (sans note si absente). */
async function recevable(note?: number, nom?: string): Promise<CandidatureDetailDto> {
  let c = await deposer(nom);
  c = await candidatures.recevoirPiece(c.id, { pieceId: licence, version: c.version }, dga);
  c = await candidatures.recevabilite(c.id, { recevable: true, version: c.version }, dga);
  if (note === undefined) return c;
  return candidatures.noter(c.id, { noteEcrit: note, noteOral: note, version: c.version }, dga);
}

const decider = (c: CandidatureDetailDto, decision: DecisionAdmission, motif?: string) =>
  candidatures.decider(c.id, { decision, motif, version: c.version }, dga);

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const config = lireConfigAdmissionMaster({});
  const storage = { enregistrerRegleAcces: (_entity: string, r: RegleAcces) => (regle = r) };
  campagnes = new CampagnesService(prisma as never, audit, config);
  candidatures = new CandidaturesService(prisma as never, audit, storage as never, config);
  candidatures.onModuleInit();
});

afterAll(() => prisma.$disconnect());

beforeEach(async () => {
  await truncateAll(prisma);
  dga = await compte();
  filiereId = (await prisma.filiere.create({ data: { nom: uid('Master'), code: uid('M') } })).id;
  anneeId = (
    await prisma.anneeUniversitaire.create({
      data: { libelle: '2026-2027', dateDebut: new Date('2026-10-01'), dateFin: new Date('2027-07-31') },
    })
  ).id;
  const campagne = await campagnes.creer(
    {
      filiereId,
      anneeId,
      places: 1,
      dateLimite: LIMITE,
      fraisDossier: 100_000,
      pieces: [
        { libelle: 'Licence légalisée', obligatoire: true },
        { libelle: 'Lettre de motivation', obligatoire: false },
      ],
    },
    dga,
  );
  campagneId = campagne.id;
  licence = campagne.pieces[0].id;
});

describe('Campagnes', () => {
  it('une seule par programme et par année', async () => {
    const dto = { filiereId, anneeId, places: 5, dateLimite: LIMITE, pieces: [] };
    await expect(campagnes.creer(dto, dga)).rejects.toThrow(ConflictException);
    await expect(campagnes.creer({ ...dto, filiereId: anneeId }, dga)).rejects.toThrow(NotFoundException);
  });

  it('pièces remplacées, sauf celle déjà reçue ; places jamais sous les admis ; version contrôlée', async () => {
    const c = await recevable(7);
    await decider(c, 'ADMISE');
    const avant = await campagnes.detail(campagneId);
    const base = { places: 2, dateLimite: LIMITE, fraisDossier: 100_000, version: avant.version };

    await expect(campagnes.modifier(campagneId, { ...base, pieces: [] }, dga)).rejects.toThrow(/déjà été reçue/);
    await expect(
      campagnes.modifier(campagneId, { ...base, pieces: [{ id: dga, libelle: 'X', obligatoire: true }] }, dga),
    ).rejects.toThrow(UnprocessableEntityException);

    const pieces = [
      { libelle: 'Relevés de notes', obligatoire: true },
      { id: licence, libelle: 'Licence', obligatoire: true },
    ];
    const apres = await campagnes.modifier(campagneId, { ...base, pieces }, dga);
    expect(apres).toMatchObject({ places: 2, version: 2, compteurs: { ADMISE: 1 } });
    expect(apres.pieces.map((p) => p.libelle)).toEqual(['Relevés de notes', 'Licence']);
    await expect(campagnes.modifier(campagneId, { ...base, pieces }, dga)).rejects.toThrow(/entre-temps/);

    const autre = await recevableApres(apres.pieces[0].id);
    await decider(autre, 'ADMISE');
    await expect(campagnes.modifier(campagneId, { ...base, places: 1, version: 2, pieces }, dga)).rejects.toThrow(
      /2 candidat\(s\) déjà admis/,
    );
  });

  async function recevableApres(releves: string) {
    let c = await deposer();
    c = await candidatures.recevoirPiece(c.id, { pieceId: licence, version: c.version }, dga);
    c = await candidatures.recevoirPiece(c.id, { pieceId: releves, version: c.version }, dga);
    c = await candidatures.recevabilite(c.id, { recevable: true, version: c.version }, dga);
    return candidatures.noter(c.id, { noteEcrit: 8, noteOral: 8, version: c.version }, dga);
  }
});

describe('Dossier', () => {
  it('accord sur les frais exigé, dépôt clos après la date limite', async () => {
    await expect(candidatures.creer(campagneId, identite(), dga)).rejects.toThrow(/remboursés/);
    await prisma.campagneAdmission.update({ where: { id: campagneId }, data: { dateLimite: new Date('2026-01-31') } });
    await expect(deposer()).rejects.toThrow(/clos depuis le 31\/01\/2026/);
  });

  it('une candidature par personne, même saisie autrement ou en même temps', async () => {
    const [a, b] = await Promise.allSettled([deposer('Diallo-Bah'), deposer('DIALLO BAH')]);
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected']);
    await expect(deposer('diallo bah')).rejects.toThrow(ConflictException);
    expect(await prisma.candidatureMaster.count()).toBe(1);
  });

  it('recevable seulement complet ; le détail dit ce qui manque', async () => {
    let c = await candidatures.creer(campagneId, { ...identite(), referencePaiement: null, fraisAcceptes: true }, dga);
    expect(c.manques).toEqual(['Licence légalisée', 'Reçu des frais de dossier']);
    const recevoir = () => candidatures.recevabilite(c.id, { recevable: true, version: c.version }, dga);
    await expect(recevoir()).rejects.toThrow('Dossier incomplet : Licence légalisée, Reçu des frais de dossier');

    c = await candidatures.recevoirPiece(c.id, { pieceId: licence, version: c.version }, dga);
    await expect(
      candidatures.recevoirPiece(c.id, { pieceId: licence, version: c.version }, dga),
    ).rejects.toThrow(/déjà reçue/);
    c = await candidatures.retirerPiece(c.id, licence, c.version, dga);
    expect(c.pieces[0].recueLe).toBeNull();
    c = await candidatures.recevoirPiece(c.id, { pieceId: licence, version: c.version }, dga);
    c = await candidatures.modifier(c.id, { ...identite(c.nom), version: c.version }, dga);
    c = await recevoir();
    expect(c).toMatchObject({ statut: 'RECEVABLE', manques: [] });
    await expect(candidatures.modifier(c.id, { ...identite(), version: c.version }, dga)).rejects.toThrow(/recevable/);
  });

  it('frais ajoutés après le dépôt : l’accord s’enregistre par la modification, une seule fois', async () => {
    await prisma.campagneAdmission.update({ where: { id: campagneId }, data: { fraisDossier: null } });
    let c = await candidatures.creer(campagneId, identite(), dga);
    expect(c.fraisAcceptesLe).toBeNull();
    await prisma.campagneAdmission.update({ where: { id: campagneId }, data: { fraisDossier: 50_000 } });
    expect((await candidatures.detail(c.id)).manques).toContain('Accord du candidat sur les frais non remboursables');
    const accepter = () =>
      candidatures.modifier(c.id, { ...identite(c.nom), fraisAcceptes: true, version: c.version }, dga);
    c = await accepter();
    const accord = c.fraisAcceptesLe;
    expect(accord).not.toBeNull();
    c = await accepter();
    expect(c.fraisAcceptesLe).toEqual(accord);
  });

  it('irrecevable : motif obligatoire, puis complété et repris', async () => {
    let c = await deposer();
    const refuser = (motif?: string) =>
      candidatures.recevabilite(c.id, { recevable: false, motif, version: c.version }, dga);
    await expect(refuser()).rejects.toThrow(/Motif obligatoire/);
    c = await refuser('Licence absente');
    expect(c).toMatchObject({ statut: 'IRRECEVABLE', motif: 'Licence absente' });
    c = await candidatures.recevoirPiece(c.id, { pieceId: licence, version: c.version }, dga);
    c = await candidatures.recevabilite(c.id, { recevable: true, version: c.version }, dga);
    expect(c).toMatchObject({ statut: 'RECEVABLE', motif: null });
  });

  it('scan : déposé par l’agent, pour cette candidature ; lisible des seuls rôles de lecture', async () => {
    const c = await deposer();
    const fichier = async (deposeParId: string, entityId: string) =>
      (
        await prisma.fichierStocke.create({
          data: {
            cle: uid('cle'),
            pilote: 'local',
            nomOriginal: 'licence.pdf',
            typeMime: 'application/pdf',
            taille: 10,
            sha256: 'a'.repeat(64),
            entity: ENTITE_CANDIDATURE,
            entityId,
            deposeParId,
          },
        })
      ).id;
    const joindre = (fichierId: string) =>
      candidatures.recevoirPiece(c.id, { pieceId: licence, fichierId, version: c.version }, dga);
    await expect(joindre(await fichier(await compte(), c.id))).rejects.toThrow(NotFoundException);
    await expect(joindre(await fichier(dga, campagneId))).rejects.toThrow(UnprocessableEntityException);

    const id = await fichier(dga, c.id);
    const lire = (role: string) =>
      regle({ id: 'x', roles: [role] }, { id, entity: ENTITE_CANDIDATURE, entityId: c.id });
    expect(await lire('DIRECTEUR_GENERAL')).toBe(false); // pas encore rattaché à une pièce
    expect((await joindre(id)).pieces[0].fichierId).toBe(id);
    expect(await lire('DIRECTEUR_GENERAL')).toBe(true);
    expect(await lire('ADMIN')).toBe(false);
  });
});

describe('Sélection', () => {
  it('notes en deux temps ; moyenne calculée quand les deux sont là', async () => {
    let c = await recevable();
    await expect(candidatures.noter(c.id, { version: c.version }, dga)).rejects.toThrow(/au moins une note/);
    c = await candidatures.noter(c.id, { noteEcrit: 4.99, version: c.version }, dga);
    expect(c).toMatchObject({ noteEcrit: 4.99, noteOral: null, moyenne: null });
    await expect(decider(c, 'ADMISE')).rejects.toThrow(/deux notes/);
    c = await candidatures.noter(c.id, { noteOral: 5, version: c.version }, dga);
    expect(c.moyenne).toBe(4.99);
    await expect(decider(c, 'ADMISE')).rejects.toThrow(/Moyenne insuffisante/);
    await expect(decider(c, 'LISTE_ATTENTE')).rejects.toThrow(/Moyenne insuffisante/);
    expect(await decider(c, 'NON_ADMISE')).toMatchObject({ statut: 'NON_ADMISE', motif: null });
  });

  it('refuser malgré la moyenne, ou sans notes : motif obligatoire', async () => {
    for (const c of [await recevable(7), await recevable()]) {
      await expect(decider(c, 'NON_ADMISE')).rejects.toThrow(/Motif obligatoire/);
      expect(await decider(c, 'NON_ADMISE', 'Absent à l’entretien')).toMatchObject({ statut: 'NON_ADMISE' });
    }
  });

  it('deux admissions simultanées sur la dernière place : une seule passe', async () => {
    const [a, b] = [await recevable(7), await recevable(8)];
    const resultats = await Promise.allSettled([decider(a, 'ADMISE'), decider(b, 'ADMISE')]);
    expect(resultats.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const refus = resultats.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(String(refus?.reason)).toMatch(/liste d'attente/);
    expect(await prisma.candidatureMaster.count({ where: { statut: 'ADMISE' } })).toBe(1);
  });

  it('un désistement libère la place pour la liste d’attente, et la personne peut revenir', async () => {
    const admise = await decider(await recevable(8, 'Barry'), 'ADMISE');
    let suivante = await decider(await recevable(7), 'LISTE_ATTENTE');
    await expect(decider(suivante, 'ADMISE')).rejects.toThrow(ConflictException);
    await expect(decider(suivante, 'LISTE_ATTENTE')).rejects.toThrow(ConflictException);

    const retiree = await candidatures.retirer(admise.id, { motif: 'Désistement', version: admise.version }, dga);
    expect(retiree.statut).toBe('RETIREE');
    suivante = await decider(suivante, 'ADMISE');
    expect(suivante.statut).toBe('ADMISE');
    expect((await deposer('Barry')).statut).toBe('DEPOSEE');
  });

  it('étapes et versions contrôlées', async () => {
    const c = await deposer();
    await expect(candidatures.noter(c.id, { noteEcrit: 5, version: c.version }, dga)).rejects.toThrow(/deposee|déposée/i);
    await expect(decider(c, 'ADMISE')).rejects.toThrow(ConflictException);
    await expect(candidatures.retirer(c.id, { motif: 'x', version: 9 }, dga)).rejects.toThrow(/entre-temps/);
    await expect(candidatures.detail(campagneId)).rejects.toThrow(NotFoundException);
  });

  it('liste par moyenne (sans note en dernier), par nom, par statut', async () => {
    await recevable(6, 'Barry');
    await recevable(8, 'Sow');
    await deposer('Camara');
    const noms = async (q: object) =>
      (await candidatures.lister(campagneId, { page: 1, limit: 20, ...q })).data.map((c) => c.nom);
    expect(await noms({})).toEqual(['Barry', 'Camara', 'Sow']);
    expect(await noms({ tri: 'moyenne' })).toEqual(['Sow', 'Barry', 'Camara']);
    expect(await noms({ statut: 'DEPOSEE' })).toEqual(['Camara']);
    expect(await noms({ q: 'SO' })).toEqual(['Sow']);
  });

  it('journal complet ; audit sans identité ni motif', async () => {
    const c = await decider(await recevable(7, 'Kourouma'), 'NON_ADMISE', 'Raison confidentielle');
    expect(c.journal.map((e) => e.action)).toEqual(['DEPOT', 'PIECE_RECUE', 'RECEVABILITE', 'NOTES', 'DECISION']);
    const audit = await prisma.auditLog.findMany({ where: { entity: ENTITE_CANDIDATURE, entityId: c.id } });
    expect(audit).toHaveLength(5);
    expect(JSON.stringify(audit)).not.toMatch(/Kourouma|confidentielle|620 00/);
  });

  it('la base refuse une admission sans moyenne et une note hors barème', async () => {
    const { id } = await recevable();
    const maj = (data: object) => prisma.candidatureMaster.update({ where: { id }, data });
    await expect(maj({ statut: 'ADMISE' })).rejects.toThrow();
    await expect(maj({ noteEcrit: 11 })).rejects.toThrow();
    await expect(maj({ cleCandidat: null })).rejects.toThrow();
  });
});
