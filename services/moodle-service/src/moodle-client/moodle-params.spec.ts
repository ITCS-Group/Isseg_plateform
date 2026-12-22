import { encodeMoodleParams } from './moodle-params';

describe('encodeMoodleParams', () => {
  it('laisse les scalaires de premier niveau tels quels', () => {
    expect(encodeMoodleParams({ field: 'idnumber', value: 'abc', count: 3 })).toEqual([
      ['field', 'idnumber'],
      ['value', 'abc'],
      ['count', '3'],
    ]);
  });

  it('encode un tableau de scalaires (values[0]=…)', () => {
    expect(encodeMoodleParams({ values: ['a', 'b'] })).toEqual([
      ['values[0]', 'a'],
      ['values[1]', 'b'],
    ]);
  });

  it('encode un tableau d’objets au format du protocole REST Moodle', () => {
    expect(
      encodeMoodleParams({
        users: [{ username: 'a@isseg.test', createpassword: 1 }],
        courses: [{ idnumber: 'c-1', categoryid: 7 }],
        enrolments: [
          { roleid: 5, userid: 10, courseid: 20 },
          { roleid: 3, userid: 11, courseid: 20 },
        ],
      }),
    ).toEqual([
      ['users[0][username]', 'a@isseg.test'],
      ['users[0][createpassword]', '1'],
      ['courses[0][idnumber]', 'c-1'],
      ['courses[0][categoryid]', '7'],
      ['enrolments[0][roleid]', '5'],
      ['enrolments[0][userid]', '10'],
      ['enrolments[0][courseid]', '20'],
      ['enrolments[1][roleid]', '3'],
      ['enrolments[1][userid]', '11'],
      ['enrolments[1][courseid]', '20'],
    ]);
  });

  it('convertit les booléens en 1/0 et omet null/undefined', () => {
    expect(
      encodeMoodleParams({ actif: true, inactif: false, absent: undefined, vide: null, items: [{ a: undefined, b: 'x' }] }),
    ).toEqual([
      ['actif', '1'],
      ['inactif', '0'],
      ['items[0][b]', 'x'],
    ]);
  });

  it('produit un corps URL-encodé correct (caractères spéciaux échappés)', () => {
    const corps = new URLSearchParams(encodeMoodleParams({ users: [{ firstname: 'Aïssatou & Co' }] }));
    expect(corps.toString()).toBe('users%5B0%5D%5Bfirstname%5D=A%C3%AFssatou+%26+Co');
  });
});
