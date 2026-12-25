import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { lireConfigAuthentificationDiplomes } from './authentification-diplomes.config';
import { AuthentificationDiplomesService } from './authentification-diplomes.service';

const SCOL = { id: 'user-scol', roles: ['SCOLARITE'] };
const ID = 'aut-1';

function demande(over: Record<string, unknown> = {}) {
  return {
    id: ID,
    demandeur: 'Société X',
    numero: 'DIP-2026-00001',
    nom: 'CAMARA',
    prenom: 'Fatou',
    statut: 'DEPOSEE',
    resultat: null,
    closeLe: null,
    version: 1,
    createdAt: new Date('2026-12-01'),
    contactDemandeur: null,
    referenceDemande: null,
    dateNaissance: new Date('2003-01-02T00:00:00Z'),
    intitule: 'Licence en Sciences',
    mention: 'Bien',
    anneeUniversitaire: null,
    fichierId: null,
    fichier: null,
    diplomeId: null,
    referenceArchive: null,
    motif: null,
    comparaison: null,
    journal: [],
    ...over,
  };
}

function diplome(over: Record<string, unknown> = {}) {
  return {
    id: 'dip-1',
    statut: 'DELIVRE',
    annuleLe: null,
    donnees: {
      intitule: 'Licence en Sciences',
      mention: 'Bien',
      etudiant: { nom: 'Camara', prenom: 'Fatou', dateNaissance: '2003-01-02' },
      anneeUniversitaire: '2025-2026',
    },
    document: { numero: 'DIP-2026-00001', sha256: 'a'.repeat(64), revoqueLe: null },
    ...over,
  };
}

describe('AuthentificationDiplomesService (S-08)', () => {
  let db: {
    $transaction: jest.Mock;
    demandeAuthentification: { create: jest.Mock; findUnique: jest.Mock; updateMany: jest.Mock };
    journalAuthentification: { create: jest.Mock };
    fichierStocke: { findUnique: jest.Mock };
    diplome: { findFirst: jest.Mock; findMany: jest.Mock };
    auditLog: { create: jest.Mock };
  };
  let audit: AuditService;
  let storage: { enregistrerRegleAcces: jest.Mock };
  let service: AuthentificationDiplomesService;

  beforeEach(() => {
    db = {
      $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(db)),
      demandeAuthentification: {
        create: jest.fn().mockResolvedValue({ id: ID }),
        findUnique: jest.fn().mockResolvedValue(demande()),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      journalAuthentification: { create: jest.fn() },
      fichierStocke: { findUnique: jest.fn() },
      diplome: {
        findFirst: jest.fn().mockResolvedValue(diplome()),
        findMany: jest.fn().mockResolvedValue([]),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    storage = { enregistrerRegleAcces: jest.fn() };
    service = new AuthentificationDiplomesService(
      db as never,
      audit,
      storage as never,
      lireConfigAuthentificationDiplomes({}),
    );
  });

  const ecrit = () => db.demandeAuthentification.updateMany.mock.calls[0][0].data;

  it('authentique sans écart : motif facultatif, comparaison figée, audit sans identité', async () => {
    await service.conclure(ID, { version: 1, resultat: 'AUTHENTIQUE', diplomeId: 'dip-1' }, SCOL);
    expect(ecrit()).toMatchObject({
      statut: 'CONCLUE',
      resultat: 'AUTHENTIQUE',
      diplomeId: 'dip-1',
      motif: null,
      closeParId: SCOL.id,
      comparaison: { numero: 'DIP-2026-00001', statutDiplome: 'DELIVRE' },
    });
    const entree = (audit.record as jest.Mock).mock.calls[0][1];
    expect(entree.details).toEqual({
      operation: 'CONCLUSION',
      resultat: 'AUTHENTIQUE',
      diplomeId: 'dip-1',
      ecarts: [],
    });
  });

  it('écart constaté : motif exigé même pour « authentique », champs cités', async () => {
    db.demandeAuthentification.findUnique.mockResolvedValue(demande({ mention: 'Très bien' }));
    const dto = { version: 1, resultat: 'AUTHENTIQUE' as const, diplomeId: 'dip-1' };
    await expect(service.conclure(ID, dto, SCOL)).rejects.toThrow(/écarts constatés \(mention\)/);
    expect(db.demandeAuthentification.updateMany).not.toHaveBeenCalled();
    await service.conclure(ID, { ...dto, motif: 'Erreur de lecture du demandeur' }, SCOL);
    expect(JSON.stringify((audit.record as jest.Mock).mock.calls[0][1])).not.toMatch(/lecture|CAMARA/);
  });

  it.each([
    ['annulé', diplome({ statut: 'ANNULE', annuleLe: new Date() }), /annulé ou révoqué/],
    [
      'révoqué',
      diplome({ document: { numero: 'DIP-1', sha256: null, revoqueLe: new Date() } }),
      /annulé ou révoqué/,
    ],
    ['non délivré', diplome({ statut: 'SIGNE_DIRECTION' }), /pas été délivré/],
  ])('diplôme %s : jamais authentique, même motivé', async (_cas, ligne, message) => {
    db.diplome.findFirst.mockResolvedValue(ligne);
    await expect(
      service.conclure(
        ID,
        { version: 1, resultat: 'AUTHENTIQUE', diplomeId: 'dip-1', motif: 'Conforme' },
        SCOL,
      ),
    ).rejects.toThrow(message as RegExp);
  });

  it('origine : exigée hors « faux », jamais double ; motif exigé hors « authentique »', async () => {
    const refus = async (dto: object, message: RegExp) =>
      expect(service.conclure(ID, { version: 1, ...dto } as never, SCOL)).rejects.toThrow(message);
    for (const resultat of ['AUTHENTIQUE', 'FALSIFIE', 'DENATURE']) {
      await refus({ resultat, motif: 'Constat' }, /désigner le diplôme d'origine/);
    }
    await refus({ resultat: 'FAUX', diplomeId: 'd', referenceArchive: 'R' }, /pas les deux/);
    await refus({ resultat: 'FAUX' }, /Motif obligatoire/);
    await refus({ resultat: 'DENATURE', referenceArchive: 'Registre 3' }, /Motif obligatoire/);
    await service.conclure(ID, { version: 1, resultat: 'FAUX', motif: 'Numéro inconnu' }, SCOL);
    expect(ecrit()).toMatchObject({ resultat: 'FAUX', diplomeId: null, comparaison: Prisma.DbNull });
  });

  it('demande close, version dépassée ou écriture concurrente : 409 ; diplôme inconnu : 404', async () => {
    const dto = { version: 1, motif: 'Retirée' };
    db.demandeAuthentification.findUnique.mockResolvedValueOnce(demande({ statut: 'CONCLUE' }));
    await expect(service.classer(ID, dto, SCOL)).rejects.toBeInstanceOf(ConflictException);
    db.demandeAuthentification.findUnique.mockResolvedValueOnce(demande({ version: 2 }));
    await expect(service.classer(ID, dto, SCOL)).rejects.toBeInstanceOf(ConflictException);
    db.demandeAuthentification.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.classer(ID, dto, SCOL)).rejects.toBeInstanceOf(ConflictException);
    db.diplome.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.conclure(ID, { version: 1, resultat: 'AUTHENTIQUE', diplomeId: 'x' }, SCOL),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.journalAuthentification.create).not.toHaveBeenCalled();
  });

  it('scan : dépôt de l’agent pour cette demande seulement, joint une fois', async () => {
    const dto = { version: 1, fichierId: 'f-1' };
    const fichier = { deposeParId: SCOL.id, entity: 'DemandeAuthentification', entityId: ID };
    db.fichierStocke.findUnique.mockResolvedValueOnce({ ...fichier, deposeParId: 'autre' });
    await expect(service.joindreScan(ID, dto, SCOL)).rejects.toBeInstanceOf(NotFoundException);
    db.fichierStocke.findUnique.mockResolvedValueOnce({ ...fichier, entityId: 'aut-2' });
    await expect(service.joindreScan(ID, dto, SCOL)).rejects.toBeInstanceOf(UnprocessableEntityException);
    db.fichierStocke.findUnique.mockResolvedValueOnce(fichier);
    await service.joindreScan(ID, dto, SCOL);
    expect(ecrit()).toMatchObject({ fichierId: 'f-1' });
    db.demandeAuthentification.findUnique.mockResolvedValueOnce(demande({ fichierId: 'f-0' }));
    await expect(service.joindreScan(ID, dto, SCOL)).rejects.toThrow(/déjà joint/);
  });

  it('comparaison : consultation tracée ; candidats de même nom sans numéro correspondant', async () => {
    const avec = await service.comparaison(ID, undefined, SCOL);
    expect(avec.comparaison).toMatchObject({ diplomeId: 'dip-1', fichierIdentique: null });
    expect((audit.record as jest.Mock).mock.calls[0][1]).toMatchObject({ action: 'READ', entityId: ID });
    db.diplome.findFirst.mockResolvedValueOnce(null);
    const sans = await service.comparaison(ID, undefined, SCOL);
    expect(sans).toEqual({ comparaison: null, candidats: [] });
    expect(db.diplome.findMany.mock.calls[0][0].take).toBe(10);
  });

  it('règle de lecture du scan : rôles de lecture, scan joint à sa demande', async () => {
    service.onModuleInit();
    const [entity, regle] = storage.enregistrerRegleAcces.mock.calls[0];
    expect(entity).toBe('DemandeAuthentification');
    const fichier = { id: 'f-1', entityId: ID };
    db.demandeAuthentification.findUnique.mockResolvedValue({ id: ID });
    await expect(regle({ roles: ['DIRECTEUR_GENERAL'] }, fichier)).resolves.toBe(true);
    await expect(regle({ roles: ['ETUDIANT'] }, fichier)).resolves.toBe(false);
    db.demandeAuthentification.findUnique.mockResolvedValue(null);
    await expect(regle({ roles: ['SCOLARITE'] }, fichier)).resolves.toBe(false);
  });
});
