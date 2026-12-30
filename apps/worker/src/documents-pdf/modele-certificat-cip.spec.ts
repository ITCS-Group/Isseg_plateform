import {
  type DonneesCertificatCip,
  DonneesModeleInvalidesError,
  MODELE_CERTIFICAT_CIP_V1,
  trouverModele,
} from './modeles';
import { rendrePdf } from './rendu-pdf';

const ENTETE = {
  numero: 'CIP-2026-00001',
  demandeLe: new Date('2026-12-30T10:00:00Z'),
  urlVerification: `https://isseg.example/api/v1/documents/verification/${'A'.repeat(32)}`,
};

/** Forme produite par l'API (`donneesCertificat`). */
const certificat = (intitule = 'Administration scolaire'): DonneesCertificatCip => ({
  participantId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  participant: { nom: 'Diallo', prenom: 'Mariama', dateNaissance: '1990-05-14' },
  programme: { intitule, dateDebut: '2026-03-02', dateFin: '2026-11-27' },
  dateDecision: '2026-12-15',
});

const valider = (d: object) => MODELE_CERTIFICAT_CIP_V1.valider(d as Record<string, unknown>);

describe('CERTIFICAT_CIP_V1', () => {
  it('connu du registre, accepte la forme produite par l’API', () => {
    expect(trouverModele('CERTIFICAT_CIP_V1')).toBe(MODELE_CERTIFICAT_CIP_V1);
    expect(valider(certificat())).toEqual(certificat());
  });

  it('refuse un champ inconnu, manquant ou mal formé, sans citer les valeurs', () => {
    let erreur: unknown;
    try {
      valider({
        ...certificat(),
        assiduite: 92,
        participant: { nom: 'Diallo', prenom: ' ', dateNaissance: '14/05/1990' },
        programme: undefined,
      });
    } catch (e) {
      erreur = e;
    }
    expect(erreur).toBeInstanceOf(DonneesModeleInvalidesError);
    expect((erreur as DonneesModeleInvalidesError).problemes).toEqual([
      'champs inconnus : 1',
      'programme : objet attendu',
      'participant.prenom : texte non vide attendu',
      'participant.dateNaissance : date AAAA-MM-JJ attendu',
      'programme.intitule : texte non vide attendu',
      'programme.dateDebut : date AAAA-MM-JJ attendu',
      'programme.dateFin : date AAAA-MM-JJ attendu',
    ]);
    expect((erreur as Error).message).not.toMatch(/Diallo|1990/);
  });

  it('PDF déterministe sur une page, y compris avec un intitulé de longueur maximale', async () => {
    const a = await rendrePdf(MODELE_CERTIFICAT_CIP_V1, certificat(), ENTETE);
    expect(a.equals(await rendrePdf(MODELE_CERTIFICAT_CIP_V1, certificat(), ENTETE))).toBe(true);
    const pdf = await rendrePdf(MODELE_CERTIFICAT_CIP_V1, certificat('mot '.repeat(75).trim()), ENTETE);
    expect((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });
});
