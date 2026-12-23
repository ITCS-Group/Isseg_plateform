import { ModeArrondi, Prisma, RegleRattrapage, TraitementNoteManquante } from '@prisma/client';
import {
  arrondir,
  calculerCours,
  calculerResultatAnnuel,
  mentionPour,
  type CoursEntree,
  type ParametresDeCalcul,
} from './calcul-resultats';

const D = (v: number | string) => new Prisma.Decimal(v);

/** Paramètres de test : valeurs arbitraires, aucune n'est une règle de l'ISSEG. */
function parametres(surcharge: Partial<ParametresDeCalcul> = {}): ParametresDeCalcul {
  return {
    poids: { CC: D(1), TP: D(0), EXAMEN: D(2) },
    decimalesArrondi: 2,
    modeArrondi: ModeArrondi.DEMI_SUPERIEUR,
    seuilValidationCours: D(10),
    regleRattrapage: RegleRattrapage.REMPLACE_MOYENNE_COURS,
    noteManquante: TraitementNoteManquante.COURS_INCOMPLET,
    mentions: [],
    ...surcharge,
  };
}

/** Cours avec une épreuve CC et une épreuve EXAMEN, lot normal publié. */
function cours(
  notes: { cc?: number; examen?: number; rattrapage?: number[] },
  surcharge: Partial<CoursEntree> = {},
) {
  const notesNormales = new Map<string, Prisma.Decimal>();
  if (notes.cc !== undefined) notesNormales.set('cc', D(notes.cc));
  if (notes.examen !== undefined) notesNormales.set('ex', D(notes.examen));
  const entree: CoursEntree = {
    coursClasseId: 'cc-1',
    codeCours: 'C1',
    titre: 'Cours 1',
    coefficient: D(2),
    credits: 6,
    lotNormalePublie: true,
    lotRattrapagePublie: true,
    epreuvesNormales: [
      { id: 'cc', type: 'CC' },
      { id: 'ex', type: 'EXAMEN' },
    ],
    notesNormales,
    notesRattrapage: (notes.rattrapage ?? []).map(D),
    ...surcharge,
  };
  return entree;
}

describe('arrondir', () => {
  it.each([
    [ModeArrondi.DEMI_SUPERIEUR, '12.345', '12.35'],
    [ModeArrondi.DEMI_PAIR, '12.345', '12.34'],
    [ModeArrondi.DEMI_PAIR, '12.355', '12.36'],
    [ModeArrondi.TRONCATURE, '12.349', '12.34'],
  ])('%s : %s → %s', (mode, valeur, attendu) => {
    expect(arrondir(D(valeur), 2, mode).toString()).toBe(attendu);
  });

  it('arithmétique décimale exacte (pas d’erreur de flottant)', () => {
    expect(arrondir(D('0.1').plus(D('0.2')), 2, ModeArrondi.TRONCATURE).toString()).toBe('0.3');
  });
});

describe('calculerCours', () => {
  it('moyenne pondérée sur les types organisés de poids non nul (TP ignoré)', () => {
    // (12 × 1 + 9 × 2) / 3 = 10
    const r = calculerCours(cours({ cc: 12, examen: 9 }), parametres());
    expect(r).toMatchObject({ statut: 'VALIDE', creditsAcquis: 6, rattrapageApplique: false });
    expect(r.moyenne?.toString()).toBe('10');
  });

  it('poids renormalisés quand un type pondéré n’est pas organisé', () => {
    const entree = cours({ examen: 13 }, { epreuvesNormales: [{ id: 'ex', type: 'EXAMEN' }] });
    expect(calculerCours(entree, parametres()).moyenne?.toString()).toBe('13');
  });

  it('plusieurs épreuves du même type : moyenne arithmétique avant pondération', () => {
    const notesNormales = new Map([
      ['cc1', D(10)],
      ['cc2', D(14)],
      ['ex', D(11)],
    ]);
    const entree = cours(
      {},
      {
        epreuvesNormales: [
          { id: 'cc1', type: 'CC' },
          { id: 'cc2', type: 'CC' },
          { id: 'ex', type: 'EXAMEN' },
        ],
        notesNormales,
      },
    );
    // CC = 12 ; (12 + 2 × 11) / 3 = 11,333… → 11,33
    expect(calculerCours(entree, parametres()).moyenne?.toString()).toBe('11.33');
  });

  it('lot normal non publié : EN_ATTENTE, aucun crédit', () => {
    const r = calculerCours(cours({ cc: 15, examen: 15 }, { lotNormalePublie: false }), parametres());
    expect(r).toMatchObject({ statut: 'EN_ATTENTE', moyenne: null, creditsAcquis: 0 });
  });

  it('note manquante : cours INCOMPLET (COURS_INCOMPLET) ou compté zéro (NOTE_ZERO)', () => {
    expect(calculerCours(cours({ cc: 15 }), parametres())).toMatchObject({
      statut: 'INCOMPLET',
      raison: 'Note manquante à une épreuve EXAMEN.',
    });
    const zero = calculerCours(
      cours({ cc: 15 }),
      parametres({ noteManquante: TraitementNoteManquante.NOTE_ZERO }),
    );
    expect(zero.statut).toBe('NON_VALIDE');
    expect(zero.moyenne?.toString()).toBe('5');
  });

  it('aucune épreuve pondérée organisée : INCOMPLET', () => {
    const entree = cours({}, { epreuvesNormales: [{ id: 'tp', type: 'TP' }] });
    expect(calculerCours(entree, parametres())).toMatchObject({ statut: 'INCOMPLET', moyenne: null });
  });

  it('validé en session normale : le rattrapage n’est pas appliqué', () => {
    const r = calculerCours(cours({ cc: 12, examen: 12, rattrapage: [5] }), parametres());
    expect(r).toMatchObject({ statut: 'VALIDE', rattrapageApplique: false });
    expect(r.moyenne?.toString()).toBe('12');
  });

  it('REMPLACE_MOYENNE_COURS : la note de rattrapage devient la moyenne', () => {
    const r = calculerCours(cours({ cc: 8, examen: 6, rattrapage: [11] }), parametres());
    expect(r).toMatchObject({ statut: 'VALIDE', rattrapageApplique: true, creditsAcquis: 6 });
    expect(r.moyenneSessionNormale?.toString()).toBe('6.67');
    expect(r.moyenne?.toString()).toBe('11');
  });

  it('REMPLACE_EXAMEN : la note de rattrapage remplace l’examen dans la pondération', () => {
    // (8 + 2 × 11) / 3 = 10
    const r = calculerCours(
      cours({ cc: 8, examen: 6, rattrapage: [11] }),
      parametres({ regleRattrapage: RegleRattrapage.REMPLACE_EXAMEN }),
    );
    expect(r.moyenne?.toString()).toBe('10');
    expect(r.statut).toBe('VALIDE');
  });

  it('REMPLACE_EXAMEN : un examen absent en session normale est remplacé', () => {
    const r = calculerCours(
      cours({ cc: 8, rattrapage: [13] }),
      parametres({ regleRattrapage: RegleRattrapage.REMPLACE_EXAMEN }),
    );
    expect(r.moyenne?.toString()).toBe('11.33');
  });

  it('MEILLEURE_MOYENNE : la meilleure des deux est retenue', () => {
    const r = calculerCours(
      cours({ cc: 9, examen: 9, rattrapage: [7] }),
      parametres({ regleRattrapage: RegleRattrapage.MEILLEURE_MOYENNE }),
    );
    expect(r).toMatchObject({ statut: 'NON_VALIDE', rattrapageApplique: true });
    expect(r.moyenne?.toString()).toBe('9');
  });

  it('lot de rattrapage non publié : la note de rattrapage est ignorée', () => {
    const r = calculerCours(
      cours({ cc: 8, examen: 6, rattrapage: [15] }, { lotRattrapagePublie: false }),
      parametres(),
    );
    expect(r).toMatchObject({ statut: 'NON_VALIDE', rattrapageApplique: false, noteRattrapage: null });
  });

  it('seuil de validation du programme (et non 10 en dur)', () => {
    const r = calculerCours(cours({ cc: 11, examen: 11 }), parametres({ seuilValidationCours: D(12) }));
    expect(r.statut).toBe('NON_VALIDE');
  });
});

describe('mentionPour', () => {
  const mentions = [
    { libelle: 'Bien', seuil: D(14) },
    { libelle: 'Passable', seuil: D(10) },
    { libelle: 'Assez bien', seuil: D(12) },
  ];

  it('retient le seuil le plus élevé atteint, quel que soit l’ordre de saisie', () => {
    expect(mentionPour(D('13.99'), mentions)).toBe('Assez bien');
    expect(mentionPour(D(14), mentions)).toBe('Bien');
  });

  it('aucun seuil atteint, ou aucune mention saisie : null', () => {
    expect(mentionPour(D(9), mentions)).toBeNull();
    expect(mentionPour(D(18), [])).toBeNull();
  });
});

describe('calculerResultatAnnuel', () => {
  const p = parametres({ mentions: [{ libelle: 'Passable', seuil: D(10) }] });

  it('moyenne générale pondérée par coefficients, crédits, dettes, mention', () => {
    const resultat = calculerResultatAnnuel(
      [
        cours({ cc: 15, examen: 15 }, { coursClasseId: 'a', codeCours: 'A', coefficient: D(2), credits: 6 }),
        cours({ cc: 6, examen: 6 }, { coursClasseId: 'b', codeCours: 'B', coefficient: D(1), credits: 4 }),
      ],
      p,
    );
    // (15 × 2 + 6 × 1) / 3 = 12
    expect(resultat.moyenneGenerale?.toString()).toBe('12');
    expect(resultat).toMatchObject({
      complet: true,
      mention: 'Passable',
      creditsValides: 6,
      creditsInscrits: 10,
      dettes: [{ coursClasseId: 'b', codeCours: 'B', titre: 'Cours 1' }],
    });
  });

  it('un cours en attente : résultat incomplet, sans moyenne générale ni mention, crédits partiels', () => {
    const resultat = calculerResultatAnnuel(
      [
        cours({ cc: 15, examen: 15 }, { coursClasseId: 'a', credits: 6 }),
        cours({}, { coursClasseId: 'b', lotNormalePublie: false, coefficient: null, credits: null }),
      ],
      p,
    );
    expect(resultat).toMatchObject({
      complet: false,
      moyenneGenerale: null,
      mention: null,
      creditsValides: 6,
    });
  });

  it('aucun cours : incomplet', () => {
    expect(calculerResultatAnnuel([], p)).toMatchObject({ complet: false, moyenneGenerale: null });
  });
});
