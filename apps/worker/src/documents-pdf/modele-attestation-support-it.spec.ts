import {
  type DonneesAttestationSupportIT,
  DonneesModeleInvalidesError,
  MODELE_ATTESTATION_SUPPORT_IT_V1,
  trouverModele,
} from './modeles';
import { rendrePdf } from './rendu-pdf';

const ENTETE = {
  numero: 'ATT-IT-2026-00001',
  demandeLe: new Date('2026-12-30T10:00:00Z'),
  urlVerification: `https://isseg.example/api/v1/documents/verification/${'A'.repeat(32)}`,
};

/** Forme produite par l'API (`donneesAttestation`). */
function attestation(surcharge: Partial<DonneesAttestationSupportIT> = {}): DonneesAttestationSupportIT {
  return {
    inscriptionId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    participant: { nom: 'Diallo', prenom: 'Mariama' },
    formation: { titre: 'Bureautique', niveau: 'Débutant' },
    dateReussite: '2026-12-29',
    ...surcharge,
  };
}

const valider = (d: object) => MODELE_ATTESTATION_SUPPORT_IT_V1.valider(d as Record<string, unknown>);

describe('ATTESTATION_SUPPORT_IT_V1', () => {
  it('connu du registre, accepte la forme produite par l’API', () => {
    expect(trouverModele('ATTESTATION_SUPPORT_IT_V1')).toBe(MODELE_ATTESTATION_SUPPORT_IT_V1);
    expect(valider(attestation())).toEqual(attestation());
  });

  it('refuse une note, un champ manquant ou une date mal formée, sans citer les valeurs', () => {
    let erreur: unknown;
    try {
      valider({
        ...attestation({ dateReussite: '29/12/2026' }),
        note: 15,
        participant: { nom: 'Diallo', prenom: ' ' },
        formation: undefined,
      });
    } catch (e) {
      erreur = e;
    }
    expect(erreur).toBeInstanceOf(DonneesModeleInvalidesError);
    expect((erreur as DonneesModeleInvalidesError).problemes).toEqual([
      'champs inconnus : 1',
      'formation : objet attendu',
      'participant.prenom : texte non vide attendu',
      'formation.titre : texte non vide attendu',
      'formation.niveau : texte non vide attendu',
      'dateReussite : date AAAA-MM-JJ attendu',
    ]);
    expect((erreur as Error).message).not.toContain('Diallo');
  });

  it('PDF déterministe sur une page, y compris avec un titre de longueur maximale', async () => {
    const a = await rendrePdf(MODELE_ATTESTATION_SUPPORT_IT_V1, attestation(), ENTETE);
    expect(a.equals(await rendrePdf(MODELE_ATTESTATION_SUPPORT_IT_V1, attestation(), ENTETE))).toBe(true);
    const long = attestation({ formation: { titre: 'mot '.repeat(75).trim(), niveau: 'Avancé' } });
    const pdf = await rendrePdf(MODELE_ATTESTATION_SUPPORT_IT_V1, long, ENTETE);
    expect((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });
});
