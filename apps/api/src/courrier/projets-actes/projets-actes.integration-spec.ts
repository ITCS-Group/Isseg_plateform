import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ActionProjetActe, PrismaClient, RegistreCourrier, StatutProjetActe } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import type { StorageService } from '../../storage/storage.service';
import { lireConfigCourrier } from '../courrier.config';
import { CourrierService } from '../courrier.service';
import { lireConfigProjetsActes } from './projets-actes.config';
import { empreinteRevision, ProjetsActesService } from './projets-actes.service';

/**
 * Projets d'actes (C-03) sur une vraie base : modèles, révisions conservées
 * avec empreinte, soumission, renvoi motivé, signature qui numérote l'acte au
 * registre ACTES_DG (C-01) dans la même transaction, séparation rédaction /
 * signature, verrou optimiste, contraintes CHECK, notifications et audit.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let service: ProjetsActesService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[]): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom: 'N', prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

async function registreActes(): Promise<void> {
  await prisma.registreNumerotation.create({ data: { code: 'ACTES_DG', libelle: 'Actes', prefixe: 'ACT' } });
}

const libre = (extra: Record<string, unknown> = {}) => ({
  rubrique: 'NOTE_SERVICE',
  objet: 'Calendrier des examens',
  corps: 'Le Directeur général informe…',
  ...extra,
});

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  const storage = { enregistrerRegleAcces: () => undefined } as unknown as StorageService;
  const courrier = new CourrierService(
    prisma as never,
    audit,
    new NumerotationService(),
    storage,
    lireConfigCourrier({}),
  );
  service = new ProjetsActesService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit),
    courrier,
    lireConfigProjetsActes({}),
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — modèles d’actes (C-03)', () => {
  it('création, code unique, rubrique contrôlée, modification versionnée, désactivation', async () => {
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const modele = await service.creerModele(
      { code: 'NS_CALENDRIER', rubrique: 'NOTE_SERVICE', libelle: 'Calendrier', corps: 'Objet : {{objet}}' },
      sc,
    );
    expect(modele).toMatchObject({ code: 'NS_CALENDRIER', actif: true, version: 1 });
    await expect(
      service.creerModele({ code: 'NS_CALENDRIER', rubrique: 'NOTE_SERVICE', libelle: 'X', corps: 'Y' }, sc),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.creerModele({ code: 'AUTRE', rubrique: 'DECISION', libelle: 'X', corps: 'Y' }, sc),
    ).rejects.toBeInstanceOf(BadRequestException);

    const modifie = await service.modifierModele(modele.id, { version: 1, actif: false }, sc);
    expect(modifie).toMatchObject({ actif: false, version: 2 });
    await expect(service.modifierModele(modele.id, { version: 1, libelle: 'Z' }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.modifierModele(modele.id, { version: 2, actif: false }, sc)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const liste = await service.listerModeles({ ...PAGE, actif: false });
    expect(liste.data.map((m) => m.code)).toEqual(['NS_CALENDRIER']);
    expect(await prisma.auditLog.count({ where: { entity: 'ModeleActe' } })).toBe(2);
  });

  it('projet depuis un modèle : rubrique du modèle, {{objet}} remplacé ; modèle désactivé refusé', async () => {
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const modele = await service.creerModele(
      {
        code: 'CIRC',
        rubrique: 'CIRCULAIRE',
        libelle: 'Circulaire',
        corps: 'Objet : {{objet}}. Fin {{objet}}.',
      },
      sc,
    );
    const projet = await service.creer({ modeleId: modele.id, objet: 'Rentrée' }, sc);
    expect(projet).toMatchObject({
      rubrique: 'CIRCULAIRE',
      statut: StatutProjetActe.BROUILLON,
      corps: 'Objet : Rentrée. Fin Rentrée.',
      revisionCourante: 1,
      numeroActe: null,
    });
    await expect(
      service.creer({ modeleId: modele.id, rubrique: 'NOTE_SERVICE', objet: 'X' }, sc),
    ).rejects.toBeInstanceOf(BadRequestException);
    await service.modifierModele(modele.id, { version: 1, actif: false }, sc);
    await expect(service.creer({ modeleId: modele.id, objet: 'X' }, sc)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(service.creer({ objet: 'Sans texte', rubrique: 'CIRCULAIRE' }, sc)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('Intégration — rédaction, révisions, signature (C-03)', () => {
  it('parcours complet : révisions conservées, renvoi motivé, resoumission, signature numérotée', async () => {
    await registreActes();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const sc2 = await compte(['SECRETARIAT_CENTRAL']);
    const dg = await compte(['DIRECTEUR_GENERAL']);

    const cree = await service.creer(libre(), sc);
    expect(cree.revisions).toHaveLength(1);
    expect(cree.revisions[0].sha256).toBe(empreinteRevision(libre()));

    const r2 = await service.reviser(cree.id, { version: 1, corps: 'Texte corrigé' }, sc2);
    expect(r2).toMatchObject({ revisionCourante: 2, corps: 'Texte corrigé', version: 2 });
    expect((await service.revision(cree.id, 1)).corps).toBe('Le Directeur général informe…');
    await expect(service.reviser(cree.id, { version: 2, corps: 'Texte corrigé' }, sc)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    const soumis = await service.soumettre(cree.id, { version: 2 }, sc);
    expect(soumis.statut).toBe(StatutProjetActe.SOUMIS);
    expect(await prisma.notification.count({ where: { destinataireId: dg.id, entityId: cree.id } })).toBe(1);
    // Soumis : le texte ne bouge plus.
    await expect(service.reviser(cree.id, { version: 3, objet: 'Autre' }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const renvoye = await service.decider(
      cree.id,
      { version: 3, decision: 'RENVOYER', revision: 2, motif: 'Préciser les dates' },
      dg,
    );
    expect(renvoye).toMatchObject({ statut: StatutProjetActe.RENVOYE, motifRenvoi: 'Préciser les dates' });
    // Les deux rédacteurs sont prévenus du renvoi.
    expect(
      await prisma.notification.count({
        where: { entityId: cree.id, destinataireId: { in: [sc.id, sc2.id] } },
      }),
    ).toBe(2);

    await service.reviser(cree.id, { version: 4, corps: 'Du 5 au 12 janvier' }, sc);
    await service.soumettre(cree.id, { version: 5 }, sc);
    // Signature d'une révision qui n'est pas la soumise : refusée.
    await expect(
      service.decider(cree.id, { version: 6, decision: 'SIGNER', revision: 2 }, dg),
    ).rejects.toBeInstanceOf(ConflictException);

    const signe = await service.decider(cree.id, { version: 6, decision: 'SIGNER', revision: 3 }, dg);
    const annee = new Date().getUTCFullYear();
    expect(signe).toMatchObject({
      statut: StatutProjetActe.SIGNE,
      signeParId: dg.id,
      numeroActe: `ACT-${annee}-00001`,
      empreinteSignee: empreinteRevision({
        rubrique: 'NOTE_SERVICE',
        objet: 'Calendrier des examens',
        corps: 'Du 5 au 12 janvier',
      }),
      motifRenvoi: null,
    });
    const acte = await prisma.courrier.findUniqueOrThrow({ where: { id: signe.courrierId as string } });
    expect(acte).toMatchObject({
      registre: RegistreCourrier.ACTE,
      rubrique: 'NOTE_SERVICE',
      objet: 'Calendrier des examens',
      enregistreParId: dg.id,
      correspondant: null,
    });

    const detail = await service.detail(cree.id);
    expect(detail.revisions.map((r) => r.numero)).toEqual([1, 2, 3]);
    expect(detail.historique.map((h) => h.action)).toEqual([
      ActionProjetActe.CREATION,
      ActionProjetActe.REVISION,
      ActionProjetActe.SOUMISSION,
      ActionProjetActe.RENVOI,
      ActionProjetActe.REVISION,
      ActionProjetActe.SOUMISSION,
      ActionProjetActe.SIGNATURE,
    ]);
    // Signé : plus aucune action.
    await expect(service.abandonner(cree.id, { version: 7, motif: 'Trop tard' }, sc)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(await prisma.auditLog.count({ where: { entity: 'ProjetActe', entityId: cree.id } })).toBe(7);
  });

  it('un compte qui a rédigé le projet ne le signe pas, même avec le rôle de signature', async () => {
    await registreActes();
    const double = await compte(['SECRETARIAT_CENTRAL', 'DIRECTEUR_GENERAL']);
    const projet = await service.creer(libre(), double);
    await service.soumettre(projet.id, { version: 1 }, double);
    await expect(
      service.decider(projet.id, { version: 2, decision: 'SIGNER', revision: 1 }, double),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.courrier.count()).toBe(0);
  });

  it('registre ACTES_DG absent : signature refusée, aucun numéro, projet toujours soumis', async () => {
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const dg = await compte(['DIRECTEUR_GENERAL']);
    const projet = await service.creer(libre(), sc);
    await service.soumettre(projet.id, { version: 1 }, sc);
    await expect(
      service.decider(projet.id, { version: 2, decision: 'SIGNER', revision: 1 }, dg),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.courrier.count()).toBe(0);
    expect((await service.detail(projet.id)).statut).toBe(StatutProjetActe.SOUMIS);

    await registreActes();
    const signe = await service.decider(projet.id, { version: 2, decision: 'SIGNER', revision: 1 }, dg);
    expect(signe.numeroActe).toMatch(/-00001$/);
  });

  it('deux signatures simultanées : une seule réussit, un seul numéro', async () => {
    await registreActes();
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const dg1 = await compte(['DIRECTEUR_GENERAL']);
    const dg2 = await compte(['DIRECTEUR_GENERAL']);
    const projet = await service.creer(libre(), sc);
    await service.soumettre(projet.id, { version: 1 }, sc);
    const resultats = await Promise.allSettled(
      [dg1, dg2].map((dg) => service.decider(projet.id, { version: 2, decision: 'SIGNER', revision: 1 }, dg)),
    );
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.courrier.count()).toBe(1);
  });

  it('abandon motivé (soumis : l’autorité est prévenue), puis plus aucune action', async () => {
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const dg = await compte(['DIRECTEUR_GENERAL']);
    const projet = await service.creer(libre(), sc);
    await service.soumettre(projet.id, { version: 1 }, sc);
    const abandonne = await service.abandonner(
      projet.id,
      { version: 2, motif: 'Remplacé par une circulaire' },
      sc,
    );
    expect(abandonne).toMatchObject({
      statut: StatutProjetActe.ABANDONNE,
      motifAbandon: 'Remplacé par une circulaire',
    });
    expect(await prisma.notification.count({ where: { destinataireId: dg.id } })).toBe(2);
    await expect(service.soumettre(projet.id, { version: 3 }, sc)).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.decider(projet.id, { version: 3, decision: 'SIGNER', revision: 1 }, dg),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('liste filtrée et paginée, projet ou révision inconnus : 404', async () => {
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const a = await service.creer(libre({ objet: 'Calendrier des examens' }), sc);
    await service.creer(libre({ objet: 'Ordre de mission Kindia', rubrique: 'ORDRE_MISSION' }), sc);
    await service.soumettre(a.id, { version: 1 }, sc);
    expect(
      (await service.lister({ ...PAGE, statut: StatutProjetActe.SOUMIS })).data.map((p) => p.id),
    ).toEqual([a.id]);
    expect((await service.lister({ ...PAGE, q: 'kindia' })).meta.total).toBe(1);
    expect((await service.lister({ ...PAGE, rubrique: 'ORDRE_MISSION' })).meta.total).toBe(1);
    await expect(service.detail('550e8400-e29b-41d4-a716-446655440000')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.revision(a.id, 9)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('la base refuse un état incohérent (contraintes CHECK)', async () => {
    const sc = await compte(['SECRETARIAT_CENTRAL']);
    const projet = await service.creer(libre(), sc);
    const maj = (data: Record<string, unknown>) =>
      prisma.projetActe.update({ where: { id: projet.id }, data: data as never });
    await expect(maj({ statut: StatutProjetActe.SIGNE })).rejects.toThrow();
    await expect(maj({ statut: StatutProjetActe.RENVOYE })).rejects.toThrow();
    await expect(maj({ statut: StatutProjetActe.ABANDONNE })).rejects.toThrow();
    await expect(maj({ motifAbandon: 'x' })).rejects.toThrow();
    await expect(maj({ revisionCourante: 0 })).rejects.toThrow();
    await expect(
      prisma.revisionProjetActe.update({
        where: { projetId_numero: { projetId: projet.id, numero: 1 } },
        data: { sha256: 'pas-une-empreinte' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.historiqueProjetActe.create({
        data: {
          projetId: projet.id,
          action: ActionProjetActe.RENVOI,
          statutAvant: StatutProjetActe.SOUMIS,
          statutApres: StatutProjetActe.RENVOYE,
          revision: 1,
          acteurId: sc.id,
        },
      }),
    ).rejects.toThrow();
  });
});
