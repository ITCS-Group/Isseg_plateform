import { DecisionCircuitNotes, EtapeCircuitNotes, SessionNotes, TypeEpreuve } from '@prisma/client';
import {
  ETAPE_FINALE_CIRCUIT_NOTES,
  ETAPE_INITIALE_CIRCUIT_NOTES,
  ORDRE_ETAPES_CIRCUIT_NOTES,
  estEtapeFinale,
  etapePrecedente,
  etapeSuivante,
  motifObligatoire,
  sessionDuTypeEpreuve,
} from './circuit-notes';

describe('circuit-notes — ordre des étapes', () => {
  it('reprend les niveaux du diagnostic dans l’ordre, puis PUBLIE', () => {
    expect(ORDRE_ETAPES_CIRCUIT_NOTES).toEqual([
      'SAISIE_ENSEIGNANT',
      'SECTION',
      'COMITE_PROGRAMME',
      'CONSEIL_DEPARTEMENT',
      'COMMISSION_PEDAGOGIQUE',
      'GRAND_CONSEIL',
      'PUBLIE',
    ]);
  });

  it('couvre chaque valeur de l’enum EtapeCircuitNotes exactement une fois', () => {
    const valeurs = Object.values(EtapeCircuitNotes);
    expect([...ORDRE_ETAPES_CIRCUIT_NOTES].sort()).toEqual([...valeurs].sort());
    expect(new Set(ORDRE_ETAPES_CIRCUIT_NOTES).size).toBe(ORDRE_ETAPES_CIRCUIT_NOTES.length);
  });

  it('est figé (aucune modification à l’exécution)', () => {
    expect(Object.isFrozen(ORDRE_ETAPES_CIRCUIT_NOTES)).toBe(true);
  });

  it('étape initiale SAISIE_ENSEIGNANT, étape finale PUBLIE', () => {
    expect(ETAPE_INITIALE_CIRCUIT_NOTES).toBe(EtapeCircuitNotes.SAISIE_ENSEIGNANT);
    expect(ETAPE_FINALE_CIRCUIT_NOTES).toBe(EtapeCircuitNotes.PUBLIE);
  });

  it.each([
    [EtapeCircuitNotes.SAISIE_ENSEIGNANT, EtapeCircuitNotes.SECTION],
    [EtapeCircuitNotes.SECTION, EtapeCircuitNotes.COMITE_PROGRAMME],
    [EtapeCircuitNotes.COMITE_PROGRAMME, EtapeCircuitNotes.CONSEIL_DEPARTEMENT],
    [EtapeCircuitNotes.CONSEIL_DEPARTEMENT, EtapeCircuitNotes.COMMISSION_PEDAGOGIQUE],
    [EtapeCircuitNotes.COMMISSION_PEDAGOGIQUE, EtapeCircuitNotes.GRAND_CONSEIL],
    [EtapeCircuitNotes.GRAND_CONSEIL, EtapeCircuitNotes.PUBLIE],
  ])('etapeSuivante(%s) = %s (aucune étape sautée)', (etape, suivante) => {
    expect(etapeSuivante(etape)).toBe(suivante);
  });

  it('etapeSuivante(PUBLIE) = null', () => {
    expect(etapeSuivante(EtapeCircuitNotes.PUBLIE)).toBeNull();
  });

  it('etapePrecedente(SAISIE_ENSEIGNANT) = null', () => {
    expect(etapePrecedente(EtapeCircuitNotes.SAISIE_ENSEIGNANT)).toBeNull();
  });

  it('etapePrecedente est l’inverse de etapeSuivante sur tout le circuit', () => {
    for (const etape of ORDRE_ETAPES_CIRCUIT_NOTES) {
      const suivante = etapeSuivante(etape);
      if (suivante !== null) {
        expect(etapePrecedente(suivante)).toBe(etape);
      }
    }
  });

  it('parcourir etapeSuivante depuis l’étape initiale visite chaque étape une fois', () => {
    const visitees: EtapeCircuitNotes[] = [];
    let courante: EtapeCircuitNotes | null = ETAPE_INITIALE_CIRCUIT_NOTES;
    while (courante !== null) {
      visitees.push(courante);
      courante = etapeSuivante(courante);
    }
    expect(visitees).toEqual([...ORDRE_ETAPES_CIRCUIT_NOTES]);
  });

  it('une étape inconnue lève une erreur au lieu d’être sautée', () => {
    const inconnue = 'ETAPE_INVENTEE' as EtapeCircuitNotes;
    expect(() => etapeSuivante(inconnue)).toThrow(/inconnue/);
    expect(() => etapePrecedente(inconnue)).toThrow(/inconnue/);
  });

  it('estEtapeFinale : vrai pour PUBLIE seulement', () => {
    for (const etape of ORDRE_ETAPES_CIRCUIT_NOTES) {
      expect(estEtapeFinale(etape)).toBe(etape === EtapeCircuitNotes.PUBLIE);
    }
  });
});

describe('circuit-notes — motif obligatoire', () => {
  it.each([
    [DecisionCircuitNotes.APPROUVE, false],
    [DecisionCircuitNotes.REJETE, true],
    [DecisionCircuitNotes.RENVOYE, true],
  ])('motifObligatoire(%s) = %s', (decision, attendu) => {
    expect(motifObligatoire(decision)).toBe(attendu);
  });
});

describe('circuit-notes — session d’une épreuve', () => {
  it.each([
    [TypeEpreuve.CC, SessionNotes.NORMALE],
    [TypeEpreuve.TP, SessionNotes.NORMALE],
    [TypeEpreuve.EXAMEN, SessionNotes.NORMALE],
    [TypeEpreuve.RATTRAPAGE, SessionNotes.RATTRAPAGE],
  ])('sessionDuTypeEpreuve(%s) = %s', (type, session) => {
    expect(sessionDuTypeEpreuve(type)).toBe(session);
  });
});
