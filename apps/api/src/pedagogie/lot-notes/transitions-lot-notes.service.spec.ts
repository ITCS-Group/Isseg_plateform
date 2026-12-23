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
    noteEtudiant: { count: jest.fn().mockResolvedValue(12) },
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
  };
  const lots = { lireDetail: jest.fn().mockResolvedValue({ id: LOT_ID, decisions: [] }) };

  const service = new TransitionsLotNotesService(
    prisma as never,
    audit,
    notifications as unknown as NotificationsService,
    decideurs as unknown as DecideursCircuitNotesService,
    lots as unknown as LotNotesService,
  );
  return { service, prisma, audit, notifications, decideurs, lots };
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

  it('soumission d’un lot non vide : passe à la section', async () => {
    const { service, prisma } = setup(makeLot('SAISIE_ENSEIGNANT'));
    await service.decider(LOT_ID, approuver(), TITULAIRE);
    expect(prisma.lotNotes.updateMany.mock.calls[0][0].data.etapeCourante).toBe('SECTION');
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

  it('décision non recevable (approbation au Grand Conseil) → 409, sans contrôle d’habilitation', async () => {
    const { service, prisma, decideurs } = setup(makeLot('GRAND_CONSEIL'));
    await expect(
      service.decider(LOT_ID, approuver(), { id: 'dg', roles: ['DIRECTEUR_GENERAL'] }),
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
