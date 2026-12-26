import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LigneDemandeCorrectionDto } from './correction-notes/dto/correction-notes.dto';
import { CreateNoteEtudiantDto } from './note-etudiant/dto/create-note-etudiant.dto';
import { UpdateNoteEtudiantDto } from './note-etudiant/dto/update-note-etudiant.dto';

const ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

/** Les trois entrées d'une valeur de note dans l'API refusent tout ce qui n'est pas sur 20. */
describe.each([
  ['saisie', CreateNoteEtudiantDto, 'noteBrute', { epreuveId: ID, inscriptionId: ID }],
  ['modification', UpdateNoteEtudiantDto, 'noteBrute', {}],
  ['correction après publication', LigneDemandeCorrectionDto, 'nouvelleValeur', { noteEtudiantId: ID }],
])('Barème — %s', (_nom, cls: new () => object, champ, reste) => {
  const erreurs = async (valeur: unknown) =>
    (await validate(plainToInstance(cls, { ...reste, [champ]: valeur }))).map((e) => e.property);

  it.each([0, 0.25, 14.5, 20])('%s : accepté', async (valeur) => {
    expect(await erreurs(valeur)).toEqual([]);
  });
  it.each([-0.5, 20.01, 200, NaN])('%s : refusé', async (valeur) => {
    expect(await erreurs(valeur)).toEqual([champ]);
  });
});
