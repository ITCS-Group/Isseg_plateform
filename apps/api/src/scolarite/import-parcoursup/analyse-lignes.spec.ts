import {
  type ContexteRapprochement,
  cleIdentite,
  controlerLignes,
  determinerSort,
  type EtudiantConnu,
  normaliserDate,
} from './analyse-lignes';
import type { LigneFichier, ValeursLigne } from './lecture-fichier';

const VALEURS: ValeursLigne = {
  ine: 'I-1',
  nom: 'Diallo',
  prenom: 'Aïssatou',
  email: 'a@exemple.gn',
  dateNaissance: '14/03/2005',
  telephone: null,
  classe: 'l1-a',
};
const CLASSES = new Map([['L1-A', 'classe-a']]);

const ligne = (numero: number, valeurs: Partial<ValeursLigne> = {}, decalee = false): LigneFichier => ({
  numero,
  decalee,
  valeurs: { ...VALEURS, ...valeurs },
});
const controler = (lignes: LigneFichier[], defaut: string | null = null) =>
  controlerLignes(lignes, CLASSES, defaut, '2026-12-25');

describe('Contrôle des lignes Parcoursup (S-02)', () => {
  it('ligne valide : date et classe résolues', () => {
    expect(controler([ligne(2)])).toEqual([
      expect.objectContaining({
        statut: 'A_CREER',
        motifs: [],
        dateNaissance: '2005-03-14',
        classeId: 'classe-a',
        codeClasse: 'l1-a',
      }),
    ]);
  });

  it.each([
    ['INE absent', { ine: null }, 'INE absent'],
    ['INE altéré', { ine: '1,23457E+11' }, 'INE altéré par un tableur (notation scientifique)'],
    ['INE trop long', { ine: 'x'.repeat(33) }, 'INE : valeur invalide'],
    ['e-mail absent', { email: null }, 'adresse e-mail : valeur absente'],
    ['e-mail invalide', { email: 'a@' }, 'adresse e-mail : valeur invalide'],
    ['date absente', { dateNaissance: null }, 'date de naissance : valeur absente'],
    ['date impossible', { dateNaissance: '31/02/2005' }, 'date de naissance : valeur invalide'],
    ['date illisible', { dateNaissance: 'mars 2005' }, 'date de naissance : valeur invalide'],
    ['date future', { dateNaissance: '2026-12-25' }, 'date de naissance : elle doit être dans le passé'],
    ['nom absent', { nom: null }, 'nom : valeur absente'],
    ['classe inconnue', { classe: 'L9' }, 'Code de classe inconnu de la plateforme'],
    ['classe absente', { classe: null }, 'Classe absente, et aucune classe par défaut choisie'],
  ])('%s → rejetée avec sa raison', (_cas, valeurs, motif) => {
    const [l] = controler([ligne(2, valeurs)]);
    expect(l).toMatchObject({ statut: 'REJETEE', motifs: [motif] });
  });

  it('classe par défaut : seulement si le fichier n’en indique pas', () => {
    expect(controler([ligne(2, { classe: null })], 'defaut')[0].classeId).toBe('defaut');
    expect(controler([ligne(2, { classe: 'L9' })], 'defaut')[0].statut).toBe('REJETEE');
  });

  it('ligne décalée rejetée ; toutes les raisons sont données', () => {
    const [l] = controler([ligne(2, { nom: null, email: 'x' }, true)]);
    expect(l.statut).toBe('REJETEE');
    expect(l.motifs).toHaveLength(3);
  });

  it('répétition identique : doublon ; contradictoire : toutes refusées', () => {
    expect(controler([ligne(2), ligne(3)]).map((l) => l.statut)).toEqual(['A_CREER', 'DOUBLON']);
    const contradictoires = controler([ligne(2), ligne(3, { email: 'b@exemple.gn' })]);
    expect(contradictoires.map((l) => l.statut)).toEqual(['REJETEE', 'REJETEE']);
    expect(contradictoires[0].motifs[0]).toMatch(/Même INE.*lignes 2, 3/);
  });

  it('même e-mail ou même identité sous deux INE : toutes refusées', () => {
    const memeEmail = controler([ligne(2), ligne(3, { ine: 'I-2', nom: 'Bah', email: 'A@exemple.gn' })]);
    expect(memeEmail.map((l) => l.statut)).toEqual(['REJETEE', 'REJETEE']);
    const memeIdentite = controler([ligne(2), ligne(3, { ine: 'I-2', prenom: 'AISSATOU', email: 'b@exemple.gn' })]);
    expect(memeIdentite.map((l) => l.statut)).toEqual(['REJETEE', 'REJETEE']);
  });

  it('dates acceptées', () => {
    expect(normaliserDate('4/3/2005')).toBe('2005-03-04');
    expect(normaliserDate('04-03-2005 00:00:00')).toBe('2005-03-04');
    expect(normaliserDate('2005-03-04T00:00')).toBe('2005-03-04');
    expect(normaliserDate('04/03/05')).toBe('04/03/05');
  });
});

describe('Rapprochement avec les étudiants connus (S-02)', () => {
  const LIGNE = {
    ine: 'I-1',
    nom: 'Diallo',
    prenom: 'Aïssatou',
    email: 'a@exemple.gn',
    dateNaissance: '2005-03-14',
  };
  const contexte = (
    connus: EtudiantConnu[] = [],
    reste: Partial<ContexteRapprochement> = {},
  ): ContexteRapprochement => ({
    parIne: new Map(connus.flatMap((e) => (e.ine ? [[e.ine, e] as const] : []))),
    parIdentite: new Map(connus.map((e) => [cleIdentite(e), e])),
    emailsPris: new Set(),
    dossiers: new Map(),
    ...reste,
  });
  const connu = { id: 'etu', ine: 'I-1', nom: 'DIALLO', prenom: 'Aissatou', dateNaissance: '2005-03-14' };

  it('inconnu → à créer', () => {
    expect(determinerSort(LIGNE, contexte())).toMatchObject({ statut: 'A_CREER', etudiantId: null });
  });

  it('même INE et même identité → à rattacher, même si l’e-mail est déjà le sien', () => {
    const ctx = contexte([connu], { emailsPris: new Set(['a@exemple.gn']) });
    expect(determinerSort(LIGNE, ctx)).toMatchObject({ statut: 'A_RATTACHER', etudiantId: 'etu' });
  });

  it('dossier de l’année déjà créé → doublon', () => {
    const ctx = contexte([connu], { dossiers: new Map([['etu', 'dos']]) });
    expect(determinerSort(LIGNE, ctx)).toMatchObject({ statut: 'DOUBLON', dossierId: 'dos' });
  });

  it.each([
    ['même INE, autre identité', contexte([{ ...connu, dateNaissance: '2004-01-01' }]), /identité diffère/],
    ['même identité sans INE', contexte([{ ...connu, ine: null }]), /saisir l’INE/],
    ['même identité, autre INE', contexte([{ ...connu, ine: 'I-7' }]), /autre INE/],
    ['e-mail pris', contexte([], { emailsPris: new Set(['a@exemple.gn']) }), /e-mail déjà utilisée/],
  ])('%s → rejetée', (_cas, ctx, motif) => {
    const sort = determinerSort(LIGNE, ctx);
    expect(sort.statut).toBe('REJETEE');
    expect(sort.motifs[0]).toMatch(motif);
  });
});
