import { PrismaClient } from '@prisma/client';
import { makeMoodleSyncInactif } from '../../../test/moodle-sync-test';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { UsersService } from '../../identity/users/users.service';
import type { FichierRecu } from '../../storage/storage.types';
import { EtudiantService } from '../etudiants/etudiant.service';
import { DossierInscriptionCreationService } from '../registration/dossier-inscription-creation.service';
import { lireConfigImportParcoursup } from './import-parcoursup.config';
import { ImportParcoursupService } from './import-parcoursup.service';

let prisma: PrismaClient;
let etudiants: EtudiantService;
let dossiers: DossierInscriptionCreationService;
let service: ImportParcoursupService;
let agentId: string;
let anneeId: string;
let classeId: string;

const ENTETE = 'INE;Nom;Prénom;E-mail;Date de naissance;Téléphone;Classe;Rang';
const fichier = (...lignes: string[]): FichierRecu => {
  const buffer = Buffer.from([ENTETE, ...lignes].join('\r\n'), 'utf8');
  return { originalname: 'export.csv', mimetype: 'text/csv', size: buffer.length, buffer };
};
const ligne = (n: number, classe = 'L1-A') =>
  `INE-${n};Nom${n};Prénom${n};e${n}@test.gn;14/03/2005;;${classe};${n}`;

function creerService(tailleLot = 50) {
  return new ImportParcoursupService(prisma as never, new AuditService(), etudiants, dossiers, {
    ...lireConfigImportParcoursup({}),
    tailleLot,
  });
}

const lignesDe = async (id: string) =>
  (await service.listerLignes(id, { page: 1, limit: 100 }, agentId)).data;

async function creerEtudiant(n: number, ine: string | null = `INE-${n}`) {
  return etudiants.create(
    {
      nom: `NOM${n}`,
      prenom: `Prenom${n}`,
      email: `ancien${n}@test.gn`,
      dateNaissance: '2005-03-14',
      ...(ine && { ine }),
    },
    agentId,
  );
}

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const users = new UsersService(prisma as never, audit, makeMoodleSyncInactif());
  etudiants = new EtudiantService(prisma as never, audit, users);
  dossiers = new DossierInscriptionCreationService(prisma as never, audit);
  service = creerService();
});

afterAll(() => prisma.$disconnect());

beforeEach(async () => {
  await truncateAll(prisma);
  await prisma.role.create({ data: { nomRole: 'ETUDIANT' } });
  agentId = (
    await prisma.utilisateur.create({
      data: { nom: 'Agent', prenom: 'Scol', email: 'agent@test.gn', motDePasseHash: 'x' },
    })
  ).id;
  anneeId = (
    await prisma.anneeUniversitaire.create({
      data: {
        libelle: '2026-2027',
        dateDebut: new Date('2026-10-01'),
        dateFin: new Date('2027-07-01'),
      },
    })
  ).id;
  const filiere = await prisma.filiere.create({ data: { code: 'F', nom: 'Filière' } });
  classeId = (
    await prisma.classe.create({
      data: { codeClasse: 'L1-A', libelle: 'L1 A', niveau: 'L1', filiereId: filiere.id },
    })
  ).id;
});

describe('Intégration — import Parcoursup (S-02)', () => {
  it('le dépôt analyse sans rien créer, puis le même fichier renvoie le même import', async () => {
    const connu = await creerEtudiant(1);
    await creerEtudiant(4, null);
    const f = fichier(ligne(1), ligne(2, 'l1-a'), ligne(3, 'L9'), ligne(4));

    const depot = await service.deposer(f, { anneeId }, agentId);

    expect(depot).toMatchObject({
      nouveau: true,
      statut: 'A_VALIDER',
      annee: '2026-2027',
      nombreLignes: 4,
      bilan: { A_CREER: 1, A_RATTACHER: 1, DOUBLON: 0, REJETEE: 2, ECARTEE: 0, IMPORTEE: 0 },
      colonnesIgnorees: ['Rang'],
    });
    expect(await prisma.etudiant.count()).toBe(2);
    expect(await prisma.dossierInscription.count()).toBe(0);
    const lignes = await lignesDe(depot.id);
    expect(lignes[0]).toMatchObject({ numero: 2, statut: 'A_RATTACHER', etudiantId: connu.id });
    expect(lignes[2].motifs).toEqual(['Code de classe inconnu de la plateforme']);
    expect(lignes[3].motifs[0]).toMatch(/connue sans INE/);

    const encore = await service.deposer(f, { anneeId }, agentId);
    expect(encore).toMatchObject({ id: depot.id, nouveau: false });
    expect(await prisma.importParcoursup.count()).toBe(1);
  });

  it('deux dépôts simultanés du même fichier : un seul import', async () => {
    const f = fichier(ligne(1), ligne(2));
    const [a, b] = await Promise.all([
      service.deposer(f, { anneeId }, agentId),
      service.deposer(f, { anneeId }, agentId),
    ]);
    expect(a.id).toBe(b.id);
    expect([a.nouveau, b.nouveau].sort()).toEqual([false, true]);
    expect(await prisma.ligneImportParcoursup.count()).toBe(2);
  });

  it('application par lots : comptes inactifs, dossiers BROUILLON, audit, fiche connue inchangée', async () => {
    const connu = await creerEtudiant(1);
    const { id } = await service.deposer(fichier(ligne(1), ligne(2), ligne(3)), { anneeId }, agentId);
    await expect(service.appliquer(id, agentId)).rejects.toThrow(/doit être validé/);
    expect((await service.valider(id, agentId)).statut).toBe('EN_COURS');
    expect(await prisma.dossierInscription.count()).toBe(0);

    const parDeux = creerService(2);
    expect(await parDeux.appliquer(id, agentId)).toMatchObject({
      statut: 'EN_COURS',
      traitees: 2,
      restantes: 1,
    });
    expect(await parDeux.appliquer(id, agentId)).toMatchObject({
      statut: 'TERMINE',
      traitees: 1,
      restantes: 0,
      bilan: { IMPORTEE: 3 },
    });
    expect(await parDeux.appliquer(id, agentId)).toMatchObject({ statut: 'TERMINE', traitees: 0 });

    expect(await prisma.etudiant.count()).toBe(3);
    const crees = await prisma.dossierInscription.findMany({
      include: { history: true, etudiant: { include: { utilisateur: { include: { roles: true } } } } },
    });
    expect(crees).toHaveLength(3);
    for (const d of crees) {
      expect(d).toMatchObject({ statutDossier: 'BROUILLON', classeId, anneeId });
      expect(d.history).toHaveLength(1);
      expect(d.etudiant.matriculeUnique).toBeNull();
      expect(d.etudiant.utilisateur.estActif).toBe(false);
      expect(d.etudiant.utilisateur.roles).toHaveLength(1);
    }
    // L'e-mail du fichier ne remplace pas celui de la fiche existante.
    expect((await etudiants.findOne(connu.id)).email).toBe('ancien1@test.gn');

    const journal = await prisma.auditLog.findMany({
      where: { entity: 'ImportParcoursup', entityId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(journal.map((j) => (j.details as { operation?: string }).operation ?? j.action)).toEqual([
      'CREATE',
      'VALIDATION',
      'APPLICATION',
      'APPLICATION',
    ]);
    expect(JSON.stringify(journal)).not.toMatch(/test\.gn|2005-03-14|Nom2/);
  });

  it('rejouable : après la fin, le même fichier ne donne que des doublons', async () => {
    const f = fichier(ligne(1), ligne(2));
    const premier = await service.deposer(f, { anneeId }, agentId);
    await service.valider(premier.id, agentId);
    await service.appliquer(premier.id, agentId);

    const second = await service.deposer(f, { anneeId }, agentId);
    expect(second).toMatchObject({ nouveau: true, bilan: { DOUBLON: 2, A_CREER: 0 } });
    await expect(service.valider(second.id, agentId)).rejects.toThrow(/Aucune ligne à importer/);
  });

  it('applications simultanées : chaque ligne appliquée une seule fois', async () => {
    const lignes = Array.from({ length: 12 }, (_, i) => ligne(i + 1));
    const { id } = await service.deposer(fichier(...lignes), { anneeId }, agentId);
    await service.valider(id, agentId);

    const resultats = await Promise.all([1, 2, 3].map(() => service.appliquer(id, agentId)));

    expect(resultats.reduce((s, r) => s + r.traitees, 0)).toBe(12);
    expect(await prisma.etudiant.count()).toBe(12);
    expect(await prisma.dossierInscription.count()).toBe(12);
    expect(await service.trouver(id)).toMatchObject({ statut: 'TERMINE', bilan: { IMPORTEE: 12 } });
  });

  it('panne au milieu d’une ligne : rien de cette ligne n’est écrit, la suite est rejouable', async () => {
    const { id } = await service.deposer(fichier(ligne(1), ligne(2)), { anneeId }, agentId);
    await service.valider(id, agentId);
    const espion = jest
      .spyOn(dossiers, 'creerDansTransaction')
      .mockRejectedValueOnce(new Error('connexion perdue'));

    await expect(service.appliquer(id, agentId)).rejects.toThrow('connexion perdue');
    espion.mockRestore();
    expect(await prisma.etudiant.count()).toBe(0);
    expect((await service.trouver(id)).bilan).toMatchObject({ A_CREER: 2, IMPORTEE: 0 });

    expect(await service.appliquer(id, agentId)).toMatchObject({ statut: 'TERMINE', traitees: 2 });
    expect(await prisma.dossierInscription.count()).toBe(2);
  });

  it('situation changée entre l’analyse et l’application : la ligne est refusée ou reconnue doublon', async () => {
    const { id } = await service.deposer(
      fichier(ligne(1), ligne(2), ligne(3), ligne(4)),
      { anneeId },
      agentId,
    );
    await service.valider(id, agentId);
    await creerEtudiant(1); // même INE, sans dossier
    await creerEtudiant(2, null); // même identité, sans INE
    const trois = await creerEtudiant(3);
    await dossiers.create({ etudiantId: trois.id, anneeId, classeId }, agentId);

    expect(await service.appliquer(id, agentId)).toMatchObject({
      statut: 'TERMINE',
      bilan: { REJETEE: 2, DOUBLON: 1, IMPORTEE: 1 },
    });
    expect((await lignesDe(id))[0].motifs[0]).toMatch(/a changé depuis l’analyse/);
    expect(await prisma.etudiant.count()).toBe(4);
  });

  it('écart d’une ligne et abandon : avant la validation seulement, puis fichier redéposable', async () => {
    const f = fichier(ligne(1), ligne(2));
    const { id } = await service.deposer(f, { anneeId }, agentId);
    const [premiere] = await lignesDe(id);
    expect(await service.ecarter(id, premiere.id, 'Désistement', agentId)).toMatchObject({
      statut: 'ECARTEE',
      motifs: ['Désistement'],
    });
    await expect(service.ecarter(id, premiere.id, 'Encore', agentId)).rejects.toThrow(/pas à importer/);

    expect(await service.abandonner(id, 'Mauvaise année', agentId)).toMatchObject({
      statut: 'ABANDONNE',
      motifAbandon: 'Mauvaise année',
    });
    await expect(service.valider(id, agentId)).rejects.toThrow(/ABANDONNE/);
    await expect(service.appliquer(id, agentId)).rejects.toThrow(/ABANDONNE/);

    const nouveau = await service.deposer(f, { anneeId, classeParDefautId: classeId }, agentId);
    expect(nouveau).toMatchObject({ nouveau: true, bilan: { A_CREER: 2 } });
    await service.valider(nouveau.id, agentId);
    await expect(service.abandonner(nouveau.id, 'Trop tard', agentId)).rejects.toThrow(/EN_COURS/);
  });

  it('références inconnues, fichier absent, liste filtrée et lignes journalisées', async () => {
    const inconnu = '550e8400-e29b-41d4-a716-446655440000';
    await expect(service.deposer(undefined, { anneeId }, agentId)).rejects.toThrow(/Fichier absent/);
    await expect(service.deposer(fichier(ligne(1)), { anneeId: inconnu }, agentId)).rejects.toThrow(/Année/);
    await expect(
      service.deposer(fichier(ligne(1)), { anneeId, classeParDefautId: inconnu }, agentId),
    ).rejects.toThrow(/Classe introuvable/);
    await expect(service.trouver(inconnu)).rejects.toThrow(/introuvable/);

    const { id } = await service.deposer(fichier(ligne(1), ligne(2, 'L9')), { anneeId }, agentId);
    expect(await service.lister({ page: 1, limit: 10, statut: 'A_VALIDER' })).toMatchObject({
      data: [{ id, bilan: { A_CREER: 1, REJETEE: 1 } }],
      meta: { total: 1 },
    });
    expect((await service.lister({ page: 1, limit: 10, statut: 'TERMINE' })).data).toEqual([]);
    const rejetees = await service.listerLignes(id, { page: 1, limit: 10, statut: 'REJETEE' }, agentId);
    expect(rejetees.meta.total).toBe(1);
    expect(await prisma.auditLog.count({ where: { entityId: id, action: 'READ' } })).toBe(1);
  });
});
