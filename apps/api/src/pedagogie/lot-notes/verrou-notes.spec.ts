import { ConflictException } from '@nestjs/common';
import { EtapeCircuitNotes, SessionNotes, TypeEpreuve } from '@prisma/client';
import { ORDRE_ETAPES_CIRCUIT_NOTES } from './circuit-notes';
import { cleLotDeNote, filtreNotesDuLot, verifierSaisieOuverte } from './verrou-notes';

describe('verrou-notes (N-02)', () => {
  describe('cleLotDeNote', () => {
    it.each([
      [TypeEpreuve.CC, SessionNotes.NORMALE],
      [TypeEpreuve.TP, SessionNotes.NORMALE],
      [TypeEpreuve.EXAMEN, SessionNotes.NORMALE],
      [TypeEpreuve.RATTRAPAGE, SessionNotes.RATTRAPAGE],
    ])('épreuve %s → session %s', (type, session) => {
      expect(cleLotDeNote({ coursClasseId: 'cc-1', type }, { anneeId: 'a-1' })).toEqual({
        coursClasseId: 'cc-1',
        anneeId: 'a-1',
        session,
      });
    });
  });

  describe('verifierSaisieOuverte', () => {
    const cle = { coursClasseId: 'cc-1', anneeId: 'a-1', session: SessionNotes.NORMALE };

    function txAvec(lignes: unknown[]) {
      return { $queryRaw: jest.fn().mockResolvedValue(lignes) };
    }

    it('lit le lot FOR SHARE, requête paramétrée par la clé (aucune concaténation)', async () => {
      const tx = txAvec([]);

      await verifierSaisieOuverte(tx as never, cle);

      const [morceaux, ...valeurs] = tx.$queryRaw.mock.calls[0];
      const sql = (morceaux as string[]).join('?');
      expect(sql).toContain('FROM "LotNotes"');
      expect(sql).toContain('FOR SHARE');
      expect(sql).not.toContain('cc-1');
      expect(valeurs).toEqual(['cc-1', 'a-1', 'NORMALE']);
    });

    it('aucun lot constitué : saisie ouverte', async () => {
      await expect(verifierSaisieOuverte(txAvec([]) as never, cle)).resolves.toBeUndefined();
    });

    it('lot à SAISIE_ENSEIGNANT : saisie ouverte', async () => {
      const tx = txAvec([{ id: 'lot-1', etapeCourante: EtapeCircuitNotes.SAISIE_ENSEIGNANT }]);
      await expect(verifierSaisieOuverte(tx as never, cle)).resolves.toBeUndefined();
    });

    it.each(ORDRE_ETAPES_CIRCUIT_NOTES.filter((e) => e !== EtapeCircuitNotes.SAISIE_ENSEIGNANT))(
      'lot à %s : ConflictException qui nomme le lot et l’étape',
      async (etape) => {
        const tx = txAvec([{ id: 'lot-1', etapeCourante: etape }]);
        const erreur = await verifierSaisieOuverte(tx as never, cle).catch((e: unknown) => e);

        expect(erreur).toBeInstanceOf(ConflictException);
        expect((erreur as ConflictException).message).toContain('lot-1');
        expect((erreur as ConflictException).message).toContain(etape);
      },
    );
  });
});

describe('filtreNotesDuLot (N-03)', () => {
  it('session NORMALE : toutes les épreuves sauf le rattrapage, inscriptions de l’année', () => {
    expect(
      filtreNotesDuLot({ coursClasseId: 'cc-1', anneeId: 'a-1', session: SessionNotes.NORMALE }),
    ).toEqual({
      epreuve: { coursClasseId: 'cc-1', type: { not: TypeEpreuve.RATTRAPAGE } },
      inscription: { anneeId: 'a-1' },
    });
  });

  it('session RATTRAPAGE : épreuves de rattrapage seulement', () => {
    expect(
      filtreNotesDuLot({ coursClasseId: 'cc-1', anneeId: 'a-1', session: SessionNotes.RATTRAPAGE })
        .epreuve,
    ).toEqual({ coursClasseId: 'cc-1', type: TypeEpreuve.RATTRAPAGE });
  });
});
