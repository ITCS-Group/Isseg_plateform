import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient, StatutDossier, TypeDossierInscription } from '@prisma/client';
import { makeLoanRulesService } from '../../../test/loan-rules-test';
import { makeMoodleSyncInactif } from '../../../test/moodle-sync-test';
import { createTestPrisma, resetMatriculeSequence, truncateAll } from '../../../test/prisma-test-client';
import { CONFIG_REGULARITE_TEST } from '../../../test/regularite-test';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import type { StorageService } from '../../storage/storage.service';
import type { RegleAccesFichier } from '../../storage/storage.types';
import { DossierInscriptionCreationService } from '../registration/dossier-inscription-creation.service';
import { RegistrationWorkflowService } from '../registration/registration-workflow.service';
import type { ConfigRegularite } from '../regularity/regularite.config';
import { PiecesDossierService } from './pieces-dossier.service';
import { PiecesRequisesService } from './pieces-requises.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let referentiel: PiecesRequisesService;
let pieces: PiecesDossierService;
let creation: DossierInscriptionCreationService;
let regleScans: RegleAccesFichier | undefined;

/** Pièces exigées, sans preuve de paiement (couverte par S-01b) pour isoler S-03. */
const CONFIG_PIECES: ConfigRegularite = { ...CONFIG_REGULARITE_TEST, inscriptionExigePreuvePaiement: false };

function workflow(config: ConfigRegularite = CONFIG_PIECES): RegistrationWorkflowService {
  return new RegistrationWorkflowService(
    prisma as never,
    new AuditService(),
    makeLoanRulesService(),
    makeMoodleSyncInactif(),
    config,
  );
}

async function agent(roles = ['SCOLARITE']): Promise<AuthenticatedUser> {
  const u = await prisma.utilisateur.create({
    data: { nom: 'Agent', prenom: 'Scol', email: uid('scol') + '@t.local', motDePasseHash: 'x' },
  });
  return { id: u.id, roles } as unknown as AuthenticatedUser;
}

async function dossier(
  options: { statut?: StatutDossier; type?: TypeDossierInscription; filiereId?: string } = {},
) {
  const user = await prisma.utilisateur.create({
    data: { nom: 'Etu', prenom: 'Diant', email: uid('etu') + '@t.local', motDePasseHash: 'x' },
  });
  const etudiant = await prisma.etudiant.create({
    data: { userId: user.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
  });
  const filiereId =
    options.filiereId ?? (await prisma.filiere.create({ data: { code: uid('F'), nom: 'Filiere' } })).id;
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'Classe', niveau: 'L1', filiereId },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
    },
  });
  const d = await prisma.dossierInscription.create({
    data: {
      etudiantId: etudiant.id,
      anneeId: annee.id,
      classeId: classe.id,
      documentsFournis: [],
      statutDossier: options.statut ?? StatutDossier.BROUILLON,
      typeDossier: options.type ?? TypeDossierInscription.INSCRIPTION,
    },
  });
  return { etudiant, classe, annee, filiereId, dossier: d };
}

async function requise(
  code: string,
  extra: Partial<{
    typeDossier: TypeDossierInscription;
    obligatoire: boolean;
    fichierExige: boolean;
    filiereId: string;
    actif: boolean;
  }> = {},
) {
  return prisma.pieceRequise.create({
    data: { typeDossier: TypeDossierInscription.INSCRIPTION, code, libelle: `Pièce ${code}`, ...extra },
  });
}

async function scan(
  deposeParId: string,
  entityId: string | null,
  entity: string | null = 'DossierInscription',
) {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'scan.pdf',
      typeMime: 'application/pdf',
      taille: 1234,
      sha256: 'a'.repeat(64),
      deposeParId,
      entity,
      entityId,
    },
  });
}

const audits = (entityId: string) =>
  prisma.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: 'asc' } });

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  referentiel = new PiecesRequisesService(prisma as never, audit);
  const storage = {
    enregistrerRegleAcces: (_entity: string, regle: RegleAccesFichier) => {
      regleScans = regle;
    },
  } as unknown as StorageService;
  pieces = new PiecesDossierService(prisma as never, audit, storage);
  pieces.onModuleInit();
  creation = new DossierInscriptionCreationService(prisma as never, audit);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  await resetMatriculeSequence(prisma);
});

describe('Intégration — référentiel des pièces requises (S-03)', () => {
  it('création auditée, code unique par type (409), même code admis pour l’autre type', async () => {
    const sc = await agent();
    const p = await referentiel.creer(
      {
        typeDossier: TypeDossierInscription.INSCRIPTION,
        code: 'EXTRAIT_NAISSANCE',
        libelle: 'Extrait',
        fichierExige: true,
        source: 'Note n° 24/017',
      },
      sc.id,
    );
    expect(p).toMatchObject({
      code: 'EXTRAIT_NAISSANCE',
      obligatoire: true,
      fichierExige: true,
      actif: true,
    });
    const [journal] = await audits(p.id);
    expect(journal).toMatchObject({ action: 'CREATE', entity: 'PieceRequise', utilisateurId: sc.id });

    await expect(
      referentiel.creer(
        { typeDossier: TypeDossierInscription.INSCRIPTION, code: 'EXTRAIT_NAISSANCE', libelle: 'Bis' },
        sc.id,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      referentiel.creer(
        { typeDossier: TypeDossierInscription.REINSCRIPTION, code: 'EXTRAIT_NAISSANCE', libelle: 'Re' },
        sc.id,
      ),
    ).resolves.toMatchObject({ typeDossier: 'REINSCRIPTION' });
    await expect(
      referentiel.creer(
        {
          typeDossier: TypeDossierInscription.INSCRIPTION,
          code: 'MEMOIRE',
          libelle: 'Mémoire',
          filiereId: '00000000-0000-4000-8000-000000000000',
        },
        sc.id,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('modification et désactivation auditées ; liste filtrée et paginée', async () => {
    const sc = await agent();
    const a = await requise('A');
    await requise('B', { typeDossier: TypeDossierInscription.REINSCRIPTION });

    const modifiee = await referentiel.modifier(a.id, { libelle: 'Nouveau', actif: false }, sc.id);
    expect(modifiee).toMatchObject({ libelle: 'Nouveau', actif: false });
    expect(await audits(a.id)).toEqual([
      expect.objectContaining({ action: 'UPDATE', entity: 'PieceRequise', utilisateurId: sc.id }),
    ]);
    await expect(
      referentiel.modifier('00000000-0000-4000-8000-000000000000', { actif: false }, sc.id),
    ).rejects.toBeInstanceOf(NotFoundException);

    const actives = await referentiel.lister({ page: 1, limit: 20, actif: true } as never);
    expect(actives.data.map((p) => p.code)).toEqual(['B']);
    const inscription = await referentiel.lister({
      page: 1,
      limit: 20,
      typeDossier: TypeDossierInscription.INSCRIPTION,
    } as never);
    expect(inscription.data.map((p) => p.code)).toEqual(['A']);
    expect(inscription.meta).toMatchObject({ total: 1 });
  });

  it('contrainte de base : au moins un exemplaire', async () => {
    await expect(
      requise('ZERO', {}).then((p) =>
        prisma.pieceRequise.update({ where: { id: p.id }, data: { nombreExemplaires: 0 } }),
      ),
    ).rejects.toThrow(/nombreExemplaires_check/);
  });
});

describe('Intégration — pièces d’un dossier (S-03)', () => {
  it('liste de contrôle : pièces applicables (type, filière, actives) et complétude', async () => {
    const { dossier: d, filiereId } = await dossier();
    const autreFiliere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Autre' } });
    await requise('PHOTOS');
    await requise('ENVELOPPE', { obligatoire: false });
    await requise('MEMOIRE', { filiereId });
    await requise('AUTRE_FILIERE', { filiereId: autreFiliere.id });
    await requise('BADGE', { typeDossier: TypeDossierInscription.REINSCRIPTION });
    await requise('ANCIENNE', { actif: false });

    const liste = await pieces.lister(d.id);
    expect(liste.pieces.map((p) => p.pieceRequise.code).sort()).toEqual(['ENVELOPPE', 'MEMOIRE', 'PHOTOS']);
    expect(liste).toMatchObject({ typeDossier: 'INSCRIPTION', statutDossier: 'BROUILLON', complet: false });
    await expect(pieces.lister('00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('constat physique puis retrait motivé : historique conservé, nouveau constat possible, audit', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier();
    const photos = await requise('PHOTOS');

    const constat = await pieces.constater(d.id, { pieceRequiseId: photos.id, observation: '4 photos' }, sc);
    expect(constat).toMatchObject({ pieceRequiseId: photos.id, observation: '4 photos', fichier: null });
    expect((await pieces.lister(d.id)).complet).toBe(true);

    await expect(pieces.constater(d.id, { pieceRequiseId: photos.id }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const retire = await pieces.retirer(d.id, constat.id, { motif: 'Photos non conformes' }, sc);
    expect(retire).toMatchObject({ motifRetrait: 'Photos non conformes', retireParId: sc.id });
    expect(retire.retireLe).not.toBeNull();
    await expect(pieces.retirer(d.id, constat.id, { motif: 'bis' }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      pieces.retirer(d.id, '00000000-0000-4000-8000-000000000000', { motif: 'x' }, sc),
    ).rejects.toBeInstanceOf(NotFoundException);

    const apres = await pieces.lister(d.id);
    expect(apres.complet).toBe(false);
    expect(apres.historique.map((h) => h.id)).toEqual([constat.id]);

    const nouveau = await pieces.constater(d.id, { pieceRequiseId: photos.id }, sc);
    const final = await pieces.lister(d.id);
    expect(final.pieces[0].constat?.id).toBe(nouveau.id);
    expect(final.historique.map((h) => h.id)).toEqual([constat.id]);

    expect((await audits(constat.id)).map((j) => [j.action, j.entity])).toEqual([
      ['CREATE', 'PieceDossier'],
      ['UPDATE', 'PieceDossier'],
    ]);
  });

  it('pièce non applicable au dossier : autre type, autre filière, désactivée (422) ; inconnue (404)', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier();
    const autreFiliere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Autre' } });
    for (const p of [
      await requise('BADGE', { typeDossier: TypeDossierInscription.REINSCRIPTION }),
      await requise('MEMOIRE', { filiereId: autreFiliere.id }),
      await requise('ANCIENNE', { actif: false }),
    ]) {
      await expect(pieces.constater(d.id, { pieceRequiseId: p.id }, sc)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    }
    await expect(
      pieces.constater(d.id, { pieceRequiseId: '00000000-0000-4000-8000-000000000000' }, sc),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('scan exigé : absent (422), d’un autre déposant (404), mal rattaché (422), déjà joint (409)', async () => {
    const sc = await agent();
    const autre = await agent();
    const { dossier: d } = await dossier();
    const { dossier: d2 } = await dossier();
    const extrait = await requise('EXTRAIT', { fichierExige: true });
    const bac = await requise('BAC', { fichierExige: true });

    await expect(pieces.constater(d.id, { pieceRequiseId: extrait.id }, sc)).rejects.toThrow(/exige un scan/);
    const deAutrui = await scan(autre.id, d.id);
    await expect(
      pieces.constater(d.id, { pieceRequiseId: extrait.id, fichierId: deAutrui.id }, sc),
    ).rejects.toBeInstanceOf(NotFoundException);
    for (const mal of [
      await scan(sc.id, d2.id),
      await scan(sc.id, d.id, 'Courrier'),
      await scan(sc.id, null, null),
    ]) {
      await expect(
        pieces.constater(d.id, { pieceRequiseId: extrait.id, fichierId: mal.id }, sc),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    }

    const bon = await scan(sc.id, d.id);
    const constat = await pieces.constater(d.id, { pieceRequiseId: extrait.id, fichierId: bon.id }, sc);
    expect(constat.fichier).toMatchObject({ id: bon.id, nomOriginal: 'scan.pdf' });
    await expect(
      pieces.constater(d.id, { pieceRequiseId: bac.id, fichierId: bon.id }, sc),
    ).rejects.toBeInstanceOf(ConflictException);
    const [journal] = await audits(constat.id);
    expect(journal.details).toMatchObject({ dossierId: d.id, code: 'EXTRAIT', fichierId: bon.id });
  });

  it('règle d’accès aux scans : Scolarité ou admin, fichier constaté sur ce dossier', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier();
    const { dossier: d2 } = await dossier();
    const extrait = await requise('EXTRAIT', { fichierExige: true });
    const joint = await scan(sc.id, d.id);
    await pieces.constater(d.id, { pieceRequiseId: extrait.id, fichierId: joint.id }, sc);
    const nonJoint = await scan(sc.id, d.id);

    const lecteur = (roles: string[]) => ({ id: 'u', roles }) as unknown as AuthenticatedUser;
    const vu = { id: joint.id, deposeParId: sc.id, entity: 'DossierInscription', entityId: d.id };
    expect(await regleScans!(lecteur(['SCOLARITE']), vu)).toBe(true);
    expect(await regleScans!(lecteur(['ADMIN']), vu)).toBe(true);
    expect(await regleScans!(lecteur(['ETUDIANT']), vu)).toBe(false);
    expect(await regleScans!(lecteur(['SCOLARITE']), { ...vu, entityId: d2.id })).toBe(false);
    expect(await regleScans!(lecteur(['SCOLARITE']), { ...vu, id: nonJoint.id })).toBe(false);
  });

  it.each([StatutDossier.INSCRIT, StatutDossier.REJETE])(
    'dossier %s : pièces figées (409), lecture toujours possible',
    async (statut) => {
      const sc = await agent();
      const { dossier: d } = await dossier({ statut });
      const photos = await requise('PHOTOS');
      await expect(pieces.constater(d.id, { pieceRequiseId: photos.id }, sc)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(pieces.lister(d.id)).resolves.toMatchObject({ statutDossier: statut });
    },
  );

  it('contraintes de base : retrait incomplet ou copie « en vigueur » incohérente refusés', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier();
    const photos = await requise('PHOTOS');
    const c = await pieces.constater(d.id, { pieceRequiseId: photos.id }, sc);
    await expect(
      prisma.pieceDossier.update({ where: { id: c.id }, data: { retireLe: new Date() } }),
    ).rejects.toThrow(/PieceDossier_retrait_check|PieceDossier_en_vigueur_check/);
    await expect(
      prisma.pieceDossier.update({ where: { id: c.id }, data: { dossierEnVigueurId: null } }),
    ).rejects.toThrow(/PieceDossier_en_vigueur_check/);
  });
});

describe('Intégration — complétude dans le workflow du dossier (S-03)', () => {
  it('soumission refusée tant qu’une pièce obligatoire manque (422, libellés cités), acceptée ensuite', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier();
    const photos = await requise('PHOTOS');
    await requise('ENVELOPPE', { obligatoire: false });
    await requise('BADGE', { typeDossier: TypeDossierInscription.REINSCRIPTION });

    await expect(workflow().submit(d.id, sc.id, { expectedVersion: 1 })).rejects.toThrow(
      /Dossier incomplet.*Pièce PHOTOS/,
    );
    expect((await prisma.dossierInscription.findUniqueOrThrow({ where: { id: d.id } })).statutDossier).toBe(
      'BROUILLON',
    );

    await pieces.constater(d.id, { pieceRequiseId: photos.id }, sc);
    await expect(workflow().submit(d.id, sc.id, { expectedVersion: 1 })).resolves.toMatchObject({
      toStatus: 'SOUMIS',
    });
  });

  it('inscription refusée si une pièce a été retirée entre-temps ; acceptée une fois reconstatée', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier({ statut: StatutDossier.EN_TRAITEMENT });
    const photos = await requise('PHOTOS');
    const c = await pieces.constater(d.id, { pieceRequiseId: photos.id }, sc);
    await pieces.retirer(d.id, c.id, { motif: 'Illisible' }, sc);

    await expect(workflow().register(d.id, sc.id, { expectedVersion: 1 })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await pieces.constater(d.id, { pieceRequiseId: photos.id }, sc);
    await expect(workflow().register(d.id, sc.id, { expectedVersion: 1 })).resolves.toMatchObject({
      toStatus: 'INSCRIT',
    });
  });

  it('pièce obligatoire d’une autre filière ou d’un autre type : sans effet sur la soumission', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier({ type: TypeDossierInscription.REINSCRIPTION });
    const autreFiliere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Autre' } });
    await requise('PHOTOS');
    await requise('MEMOIRE', {
      typeDossier: TypeDossierInscription.REINSCRIPTION,
      filiereId: autreFiliere.id,
    });

    await expect(workflow().submit(d.id, sc.id, { expectedVersion: 1 })).resolves.toMatchObject({
      toStatus: 'SOUMIS',
    });
  });

  it('règle désactivée (SCOLARITE_DOSSIER_PIECES_OBLIGATOIRES=false) : soumission sans pièce', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier();
    await requise('PHOTOS');
    await expect(
      workflow({ ...CONFIG_PIECES, dossierExigePiecesCompletes: false }).submit(d.id, sc.id, {
        expectedVersion: 1,
      }),
    ).resolves.toMatchObject({ toStatus: 'SOUMIS' });
  });

  it('retrait concurrent d’une soumission : sérialisés par le verrou du dossier', async () => {
    const sc = await agent();
    const { dossier: d } = await dossier();
    const photos = await requise('PHOTOS');
    const c = await pieces.constater(d.id, { pieceRequiseId: photos.id }, sc);

    const [soumission, retrait] = await Promise.allSettled([
      workflow().submit(d.id, sc.id, { expectedVersion: 1 }),
      pieces.retirer(d.id, c.id, { motif: 'Erreur' }, sc),
    ]);
    const statut = (await prisma.dossierInscription.findUniqueOrThrow({ where: { id: d.id } })).statutDossier;
    const enVigueur = await prisma.pieceDossier.count({ where: { dossierEnVigueurId: d.id } });
    if (statut === 'SOUMIS') {
      expect(soumission.status).toBe('fulfilled');
      expect(enVigueur + (retrait.status === 'fulfilled' ? 1 : 0)).toBe(1);
      // Retrait après la soumission : permis (dossier encore modifiable), la
      // complétude sera revérifiée à l'inscription.
    } else {
      expect(soumission.status).toBe('rejected');
      expect(retrait.status).toBe('fulfilled');
      expect(enVigueur).toBe(0);
    }
  });
});

describe('Intégration — type du dossier à la création (S-03)', () => {
  it('par défaut : INSCRIPTION sans matricule, REINSCRIPTION avec ; valeur explicite respectée', async () => {
    const sc = await agent();
    const nouveau = await dossier();
    const annee2 = await prisma.anneeUniversitaire.create({
      data: {
        libelle: uid('AU'),
        dateDebut: new Date(Date.UTC(2027, 8, 1)),
        dateFin: new Date(Date.UTC(2028, 5, 1)),
      },
    });

    await prisma.dossierInscription.delete({ where: { id: nouveau.dossier.id } });
    const premier = await creation.create(
      { etudiantId: nouveau.etudiant.id, anneeId: nouveau.annee.id, classeId: nouveau.classe.id },
      sc.id,
    );
    expect(premier.typeDossier).toBe('INSCRIPTION');

    await prisma.etudiant.update({
      where: { id: nouveau.etudiant.id },
      data: { matriculeUnique: 'ISSEG-2026-0001' },
    });
    const second = await creation.create(
      { etudiantId: nouveau.etudiant.id, anneeId: annee2.id, classeId: nouveau.classe.id },
      sc.id,
    );
    expect(second.typeDossier).toBe('REINSCRIPTION');

    const autre = await dossier();
    await prisma.dossierInscription.delete({ where: { id: autre.dossier.id } });
    const explicite = await creation.create(
      {
        etudiantId: autre.etudiant.id,
        anneeId: autre.annee.id,
        classeId: autre.classe.id,
        typeDossier: TypeDossierInscription.REINSCRIPTION,
      },
      sc.id,
    );
    expect(explicite.typeDossier).toBe('REINSCRIPTION');
  });
});
