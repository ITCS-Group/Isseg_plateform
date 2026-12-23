import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DecisionCircuitNotes, EtapeCircuitNotes, SessionNotes } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { DecideursCircuitNotesService, LotContexte } from './decideurs-circuit-notes.service';
import type { LotNotesService } from './lot-notes.service';
import type { PresentationNotesService } from './presentation-notes.service';
import { TransitionsLotNotesService } from './transitions-lot-notes.service';

const LOT_ID = 'lot-1';
const CHEF = { id: 'chef-1', roles: ['CHEF_SECTION'] };
const TITULAIRE = { id: 'titulaire-1', roles: ['ENSEIGNANT'] };

function makeLot(etape: EtapeCircuitNotes, version = 3): LotContexte {
  return {
    id: LOT_ID,
    etapeCourante: etape,
    version,
    coursClasseId: 'cc-1',
    anneeId: 'annee-1',
    session: SessionNotes.NORMALE,
    coursClasse: {
      cours: { codeCours: 'SEDU-101', titre: 'Psychologie', enseignant: { personnel: { userId: TITULAIRE.id } } },
      classe: {
        libelle: 'L1 A',
        filiere: { id: 'fil-1', departementId: 'dep-1', section: { id: 'sec-1', departementId: 'dep-1' } },
      },
    },
    anneeUniversitaire: { libelle: '2026-2027' },
  };
}

function setup(lot: LotContexte | null) {
  const prisma = {
    lotNotes: {
      findUnique: jest.fn().mockResolvedValue(lot),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    noteEtudiant: {
      count: jest.fn().mockResolvedValue(12),
      findMany: jest.fn().mockResolvedValue([
        { inscription: { etudiant: { id: 'etu-1', userId: 'user-etu-1' } } },
        { inscription: { etudiant: { id: 'etu-2', userId: 'user-etu-2' } } },
      ]),
    },
    communicationNotesEtudiant: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
    decisionLotNotes: { create: jest.fn().mockResolvedValue({ id: 'dec-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));

  const audit = new AuditService();
  jest.spyOn(audit, 'record');
  const notifications = { notifier: jest.fn().mockResolvedValue(['n-1']) };
  const decideurs = {
    habilitation: jest.fn().mockResolvedValue({ habilite: true, role: 'CHEF_SECTION' }),
    destinataires: jest.fn().mockResolvedValue(['suivant-1']),
    destinatairesDepot: jest.fn().mockResolvedValue(['scolarite-1', 'dga-1']),
  };
  const lots = { lireDetail: jest.fn().mockResolvedValue({ id: LOT_ID, decisions: [] }) };
  const presentations = {
    ouvrir: jest.fn().mockResolvedValue({ numero: 1, nombreEtudiants: 2 }),
    cloturerPourTransmission: jest.fn().mockResolvedValue({ numero: 1, nombreSansReaction: 0 }),
    interrompre: jest.fn().mockResolvedValue({ numero: 1, interrompue: true }),
  };

  const service = new TransitionsLotNotesService(
    prisma as never,
    audit,
    notifications as unknown as NotificationsService,
    decideurs as unknown as DecideursCircuitNotesService,
    lots as unknown as LotNotesService,
    presentations as unknown as PresentationNotesService,
  );
  return { service, prisma, audit, notifications, decideurs, lots, presentations };
}

const approuver = (version = 3) => ({ decision: DecisionCircuitNotes.APPROUVE, version });

describe('TransitionsLotNotesService.decider (N-03)', () => {
  it('approbation : étape suivante sous verrou optimiste, décision, audit, notification, détail renvoyé', async () => {
    const { service, prisma, audit, notifications, decideurs, lots } = setup(makeLot('SECTION'));

    const resultat = await service.decider(LOT_ID, approuver(), CHEF);

    expect(prisma.lotNotes.updateMany).toHaveBeenCalledWith({
      where: { id: LOT_ID, version: 3, etapeCourante: 'SECTION' },
      data: { etapeCourante: 'COMITE_PROGRAMME', version: { increment: 1 } },
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 20_000 });
    expect(prisma.communicationNotesEtudiant.createMany).not.toHaveBeenCalled();
    expect(prisma.decisionLotNotes.create).toHaveBeenCalledWith({
      data: {
        lotId: LOT_ID,
        etape: 'SECTION',
        decision: 'APPROUVE',
        etapeResultante: 'COMITE_PROGRAMME',
        approbateurId: CHEF.id,
        motif: null,
      },
      select: { id: true },
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'UPDATE',
      entity: 'LotNotes',
      entityId: LOT_ID,
      actorId: CHEF.id,
      details: {
        decisionId: 'dec-1',
        decision: 'APPROUVE',
        etape: 'SECTION',
        etapeResultante: 'COMITE_PROGRAMME',
        role: 'CHEF_SECTION',
        version: 4,
      },
    });
    expect(decideurs.destinataires).toHaveBeenCalledWith(prisma, expect.anything(), 'COMITE_PROGRAMME');
    expect(notifications.notifier).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        destinataireIds: ['suivant-1'],
        categorie: 'VALIDATION_NOTES',
        titre: 'Lot de notes à valider',
        lien: `/pedagogie/lots-notes/${LOT_ID}`,
        entity: 'LotNotes',
        entityId: LOT_ID,
      }),
      CHEF.id,
    );
    expect(lots.lireDetail).toHaveBeenCalledWith(LOT_ID);
    expect(resultat).toEqual({ id: LOT_ID, decisions: [] });
  });

  it('rejet motivé : retour à la saisie enseignant, motif conservé, titulaire notifié sans le motif', async () => {
    const { service, prisma, notifications, decideurs } = setup(makeLot('CONSEIL_DEPARTEMENT'));

    await service.decider(
      LOT_ID,
      { decision: DecisionCircuitNotes.REJETE, motif: 'Barème non respecté', version: 3 },
      { id: 'cd', roles: ['CHEF_DEPARTEMENT'] },
    );

    expect(prisma.lotNotes.updateMany.mock.calls[0][0].data.etapeCourante).toBe('SAISIE_ENSEIGNANT');
    expect(prisma.decisionLotNotes.create.mock.calls[0][0].data.motif).toBe('Barème non respecté');
    expect(decideurs.destinataires).toHaveBeenCalledWith(prisma, expect.anything(), 'SAISIE_ENSEIGNANT');
    const notification = notifications.notifier.mock.calls[0][1];
    expect(notification.titre).toBe('Lot de notes rejeté');
    expect(notification.message).not.toContain('Barème');
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain('Barème');
  });

  it('renvoi : retour à l’étape précédente', async () => {
    const { service, prisma } = setup(makeLot('COMMISSION_PEDAGOGIQUE'));
    await service.decider(
      LOT_ID,
      { decision: DecisionCircuitNotes.RENVOYE, motif: 'À revoir', version: 3 },
      { id: 'dga', roles: ['DGA_ETUDES'] },
    );
    expect(prisma.lotNotes.updateMany.mock.calls[0][0].data.etapeCourante).toBe('CONSEIL_DEPARTEMENT');
  });

  it('soumission par le titulaire : refusée (409) pour un lot sans note, après le verrou du lot', async () => {
    const { service, prisma, notifications } = setup(makeLot('SAISIE_ENSEIGNANT'));
    prisma.noteEtudiant.count.mockResolvedValue(0);

    await expect(service.decider(LOT_ID, approuver(), TITULAIRE)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.lotNotes.updateMany).toHaveBeenCalled();
    expect(prisma.noteEtudiant.count).toHaveBeenCalledWith({
      where: {
        epreuve: { coursClasseId: 'cc-1', type: { not: 'RATTRAPAGE' } },
        inscription: { anneeId: 'annee-1' },
      },
    });
    expect(prisma.decisionLotNotes.create).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it('soumission d’un lot non vide : passe à la présentation aux étudiants (N-02b)', async () => {
    const { service, prisma } = setup(makeLot('SAISIE_ENSEIGNANT'));
    await service.decider(LOT_ID, approuver(), TITULAIRE);
    expect(prisma.lotNotes.updateMany.mock.calls[0][0].data.etapeCourante).toBe('PRESENTATION_ETUDIANTS');
  });

  it('le nombre de notes n’est contrôlé qu’à la soumission', async () => {
    const { service, prisma } = setup(makeLot('SECTION'));
    await service.decider(LOT_ID, approuver(), CHEF);
    expect(prisma.noteEtudiant.count).not.toHaveBeenCalled();
  });

  it('lot introuvable → 404', async () => {
    const { service } = setup(null);
    await expect(service.decider(LOT_ID, approuver(), CHEF)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('décision non recevable (rejet à la saisie) → 409, sans contrôle d’habilitation', async () => {
    const { service, prisma, decideurs } = setup(makeLot('SAISIE_ENSEIGNANT'));
    await expect(
      service.decider(LOT_ID, { decision: DecisionCircuitNotes.REJETE, motif: 'x', version: 3 }, TITULAIRE),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(decideurs.habilitation).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('lot publié → 409', async () => {
    const { service } = setup(makeLot('PUBLIE'));
    await expect(service.decider(LOT_ID, approuver(), CHEF)).rejects.toBeInstanceOf(ConflictException);
  });

  it('non habilité → 403 avec la raison, aucune écriture', async () => {
    const { service, prisma, decideurs } = setup(makeLot('SECTION'));
    decideurs.habilitation.mockResolvedValue({ habilite: false, raison: 'Hors périmètre' });

    await expect(service.decider(LOT_ID, approuver(), CHEF)).rejects.toThrow(
      new ForbiddenException('Hors périmètre'),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('version lue différente → 409 avant toute transaction', async () => {
    const { service, prisma } = setup(makeLot('SECTION', 5));
    await expect(service.decider(LOT_ID, approuver(3), CHEF)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('décision concurrente (aucune ligne mise à jour) → 409, ni décision ni audit ni notification', async () => {
    const { service, prisma, notifications } = setup(makeLot('SECTION'));
    prisma.lotNotes.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.decider(LOT_ID, approuver(), CHEF)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.decisionLotNotes.create).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it('rejet sans motif (appel interne sans DTO validé) → 400', async () => {
    const { service } = setup(makeLot('SECTION'));
    await expect(
      service.decider(LOT_ID, { decision: DecisionCircuitNotes.REJETE, motif: '  ', version: 3 }, CHEF),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('aucun destinataire à l’étape suivante : décision enregistrée, aucune notification', async () => {
    const { service, prisma, decideurs, notifications } = setup(makeLot('SECTION'));
    decideurs.destinataires.mockResolvedValue([]);

    await service.decider(LOT_ID, approuver(), CHEF);
    expect(prisma.decisionLotNotes.create).toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it('échec de la notification : l’erreur remonte (transaction annulée)', async () => {
    const { service, notifications } = setup(makeLot('SECTION'));
    notifications.notifier.mockRejectedValue(new Error('échec notification'));
    await expect(service.decider(LOT_ID, approuver(), CHEF)).rejects.toThrow('échec notification');
  });

  it('intitulé de cours très long : message de notification sous la limite', async () => {
    const lot = makeLot('SECTION');
    lot.coursClasse.cours.titre = 'T'.repeat(5000);
    const { service, notifications } = setup(lot);

    await service.decider(LOT_ID, approuver(), CHEF);
    expect(notifications.notifier.mock.calls[0][1].message.length).toBeLessThan(2000);
  });
});

describe('TransitionsLotNotesService.decider — publication (N-04)', () => {
  const DG = { id: 'dg-1', roles: ['DIRECTEUR_GENERAL'] };

  function publier() {
    const ctx = setup(makeLot('GRAND_CONSEIL'));
    ctx.decideurs.habilitation.mockResolvedValue({ habilite: true, role: 'DIRECTEUR_GENERAL' });
    return ctx;
  }

  it('approbation au Grand Conseil : PUBLIE daté, une communication par étudiant du lot', async () => {
    const { service, prisma } = publier();

    await service.decider(LOT_ID, approuver(), DG);

    const update = prisma.lotNotes.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: LOT_ID, version: 3, etapeCourante: 'GRAND_CONSEIL' });
    expect(update.data.etapeCourante).toBe('PUBLIE');
    expect(update.data.publieLe).toBeInstanceOf(Date);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith({
      where: {
        epreuve: { coursClasseId: 'cc-1', type: { not: 'RATTRAPAGE' } },
        inscription: { anneeId: 'annee-1' },
      },
      distinct: ['inscriptionId'],
      select: { inscription: { select: { etudiant: { select: { id: true, userId: true } } } } },
    });
    expect(prisma.communicationNotesEtudiant.createMany).toHaveBeenCalledWith({
      data: [
        { lotId: LOT_ID, etudiantId: 'etu-1', misADispositionLe: update.data.publieLe },
        { lotId: LOT_ID, etudiantId: 'etu-2', misADispositionLe: update.data.publieLe },
      ],
    });
    expect(prisma.decisionLotNotes.create.mock.calls[0][0].data.etapeResultante).toBe('PUBLIE');
  });

  it('audit : nombre d’étudiants mis à disposition, sans identité ni note', async () => {
    const { service, audit } = publier();
    await service.decider(LOT_ID, approuver(), DG);
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        details: expect.objectContaining({
          etapeResultante: 'PUBLIE',
          role: 'DIRECTEUR_GENERAL',
          publication: { nombreEtudiants: 2 },
        }),
      }),
    );
  });

  it('notifie les étudiants (lien vers leurs résultats) puis les destinataires du dépôt', async () => {
    const { service, prisma, notifications, decideurs } = publier();

    await service.decider(LOT_ID, approuver(), DG);

    expect(decideurs.destinataires).not.toHaveBeenCalled();
    expect(decideurs.destinatairesDepot).toHaveBeenCalledWith(prisma, expect.objectContaining({ id: LOT_ID }));
    expect(notifications.notifier).toHaveBeenCalledTimes(2);
    const [etudiants, depot] = notifications.notifier.mock.calls.map((c) => c[1]);
    expect(etudiants).toEqual(
      expect.objectContaining({
        destinataireIds: ['user-etu-1', 'user-etu-2'],
        titre: 'Notes publiées',
        lien: '/etudiant/resultats',
        entity: 'LotNotes',
        entityId: LOT_ID,
      }),
    );
    expect(depot).toEqual(
      expect.objectContaining({
        destinataireIds: ['scolarite-1', 'dga-1'],
        titre: 'Dépôt de notes publiées',
        lien: `/pedagogie/lots-notes/${LOT_ID}/depot`,
      }),
    );
    expect(depot.message).toContain('2 étudiant(s)');
  });

  it('lot sans étudiant noté : publié, aucune communication ni notification d’étudiant', async () => {
    const { service, prisma, notifications } = publier();
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.decider(LOT_ID, approuver(), DG);

    expect(prisma.communicationNotesEtudiant.createMany).not.toHaveBeenCalled();
    expect(notifications.notifier).toHaveBeenCalledTimes(1);
    expect(notifications.notifier.mock.calls[0][1].titre).toBe('Dépôt de notes publiées');
  });

  it('aucun destinataire du dépôt : publication enregistrée, étudiants notifiés', async () => {
    const { service, prisma, notifications, decideurs } = publier();
    decideurs.destinatairesDepot.mockResolvedValue([]);

    await service.decider(LOT_ID, approuver(), DG);

    expect(prisma.decisionLotNotes.create).toHaveBeenCalled();
    expect(notifications.notifier).toHaveBeenCalledTimes(1);
    expect(notifications.notifier.mock.calls[0][1].titre).toBe('Notes publiées');
  });

  it('échec de la mise à disposition : l’erreur remonte (publication annulée)', async () => {
    const { service, prisma, notifications } = publier();
    prisma.communicationNotesEtudiant.createMany.mockRejectedValue(new Error('échec communication'));

    await expect(service.decider(LOT_ID, approuver(), DG)).rejects.toThrow('échec communication');
    expect(notifications.notifier).not.toHaveBeenCalled();
  });
});

describe('TransitionsLotNotesService.decider — présentation aux étudiants (N-02b)', () => {
  const detailsAudites = (audit: AuditService) => (audit.record as jest.Mock).mock.calls[0][1].details;

  it('soumission : présentation ouverte après le contrôle des notes, auditée, titulaire non notifié', async () => {
    const { service, prisma, audit, notifications, decideurs, presentations } = setup(
      makeLot('SAISIE_ENSEIGNANT'),
    );
    decideurs.habilitation.mockResolvedValue({ habilite: true, role: 'ENSEIGNANT' });

    await service.decider(LOT_ID, approuver(), TITULAIRE);

    expect(presentations.ouvrir).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ id: LOT_ID }),
      expect.any(Date),
      TITULAIRE.id,
    );
    expect(prisma.noteEtudiant.count.mock.invocationCallOrder[0]).toBeLessThan(
      presentations.ouvrir.mock.invocationCallOrder[0],
    );
    expect(audit.record).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        details: expect.objectContaining({
          etapeResultante: 'PRESENTATION_ETUDIANTS',
          presentation: { numero: 1, nombreEtudiants: 2 },
        }),
      }),
    );
    expect(decideurs.destinataires).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
    expect(presentations.cloturerPourTransmission).not.toHaveBeenCalled();
  });

  it('lot vide : 409 avant l’ouverture de la présentation', async () => {
    const { service, prisma, presentations } = setup(makeLot('SAISIE_ENSEIGNANT'));
    prisma.noteEtudiant.count.mockResolvedValue(0);
    await expect(service.decider(LOT_ID, approuver(), TITULAIRE)).rejects.toBeInstanceOf(ConflictException);
    expect(presentations.ouvrir).not.toHaveBeenCalled();
  });

  it('transmission : clôt la présentation et passe à la section, section notifiée', async () => {
    const { service, prisma, audit, notifications, decideurs, presentations } = setup(
      makeLot('PRESENTATION_ETUDIANTS'),
    );

    await service.decider(LOT_ID, approuver(), TITULAIRE);

    expect(presentations.cloturerPourTransmission).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ id: LOT_ID }),
      expect.any(Date),
    );
    expect(prisma.lotNotes.updateMany.mock.calls[0][0].data.etapeCourante).toBe('SECTION');
    expect(prisma.noteEtudiant.count).not.toHaveBeenCalled();
    expect(detailsAudites(audit).presentation).toEqual({ numero: 1, nombreSansReaction: 0 });
    expect(decideurs.destinataires).toHaveBeenCalledWith(prisma, expect.anything(), 'SECTION');
    expect(notifications.notifier).toHaveBeenCalledTimes(1);
  });

  it('transmission refusée par la présentation (409) : ni décision ni audit ni notification', async () => {
    const { service, prisma, notifications, presentations } = setup(makeLot('PRESENTATION_ETUDIANTS'));
    presentations.cloturerPourTransmission.mockRejectedValue(new ConflictException('contestation'));

    await expect(service.decider(LOT_ID, approuver(), TITULAIRE)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.decisionLotNotes.create).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it.each([DecisionCircuitNotes.RENVOYE, DecisionCircuitNotes.REJETE])(
    '%s depuis la présentation : retour en saisie, présentation interrompue',
    async (decision) => {
      const { service, prisma, audit, presentations } = setup(makeLot('PRESENTATION_ETUDIANTS'));

      await service.decider(LOT_ID, { decision, motif: 'Erreur de barème', version: 3 }, TITULAIRE);

      expect(prisma.lotNotes.updateMany.mock.calls[0][0].data.etapeCourante).toBe('SAISIE_ENSEIGNANT');
      expect(presentations.interrompre).toHaveBeenCalledWith(prisma, expect.anything(), expect.any(Date));
      expect(detailsAudites(audit).presentation).toEqual({ numero: 1, interrompue: true });
    },
  );

  it('renvoi depuis la section : retour à la présentation, sans effet sur celle-ci', async () => {
    const { service, prisma, audit, presentations } = setup(makeLot('SECTION'));

    await service.decider(LOT_ID, { decision: DecisionCircuitNotes.RENVOYE, motif: 'À revoir', version: 3 }, CHEF);

    expect(prisma.lotNotes.updateMany.mock.calls[0][0].data.etapeCourante).toBe('PRESENTATION_ETUDIANTS');
    expect(presentations.ouvrir).not.toHaveBeenCalled();
    expect(presentations.interrompre).not.toHaveBeenCalled();
    expect(presentations.cloturerPourTransmission).not.toHaveBeenCalled();
    expect(detailsAudites(audit)).not.toHaveProperty('presentation');
  });

  it('étapes ultérieures : aucune présentation dans la décision', async () => {
    const { service, audit, presentations } = setup(makeLot('COMITE_PROGRAMME'));
    await service.decider(LOT_ID, approuver(), CHEF);
    expect(presentations.ouvrir).not.toHaveBeenCalled();
    expect(presentations.cloturerPourTransmission).not.toHaveBeenCalled();
    expect(detailsAudites(audit)).not.toHaveProperty('presentation');
  });
});
