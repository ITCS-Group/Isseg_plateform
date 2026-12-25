import { StatutPublication } from '@prisma/client';
import { ETATS_PIECES, TRANSITIONS_PUBLICATION } from './editions.etats';

describe('Circuit des publications (E-01)', () => {
  it('REJETEE et RETIREE sont définitifs ; PUBLIEE n’admet que le dépôt à la Bibliothèque', () => {
    const actionsDepuis = (statut: StatutPublication) =>
      Object.entries(TRANSITIONS_PUBLICATION)
        .filter(([, { depuis }]) => depuis.includes(statut))
        .map(([action]) => action);
    expect(actionsDepuis('REJETEE')).toEqual([]);
    expect(actionsDepuis('RETIREE')).toEqual([]);
    expect(actionsDepuis('PUBLIEE')).toEqual(['deposerBibliotheque']);
  });

  it('seule la décision du comité mène à ACCEPTEE, seule la publication à PUBLIEE', () => {
    const versStatut = (statut: StatutPublication) =>
      Object.entries(TRANSITIONS_PUBLICATION).filter(([, t]) => t.vers === statut);
    expect(versStatut('ACCEPTEE')).toEqual([['accepter', { depuis: ['EN_LECTURE'], vers: 'ACCEPTEE' }]]);
    expect(versStatut('PUBLIEE')).toEqual([['publier', { depuis: ['ACCEPTEE'], vers: 'PUBLIEE' }]]);
  });

  it('aucune pièce ne s’ajoute après la parution, le rejet ou le retrait', () => {
    const etats = Object.values(ETATS_PIECES).flat();
    for (const clos of ['PUBLIEE', 'REJETEE', 'RETIREE'] as const) expect(etats).not.toContain(clos);
  });
});
