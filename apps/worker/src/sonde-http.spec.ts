import type { AddressInfo } from 'net';
import {
  ConfigSondeHttpInvalideError,
  chargerPortSondeHttp,
  creerSondeHttp,
} from './sonde-http';

describe('sonde HTTP du worker', () => {
  it("n'écoute rien sans WORKER_HTTP_PORT, même si PORT est défini", () => {
    expect(chargerPortSondeHttp({})).toBeUndefined();
    expect(chargerPortSondeHttp({ PORT: '3001' })).toBeUndefined();
  });

  it('lit le port et refuse une valeur invalide sans la citer', () => {
    expect(chargerPortSondeHttp({ WORKER_HTTP_PORT: '10000' })).toBe(10_000);
    for (const valeur of ['0', '70000', 'abc']) {
      const charger = () => chargerPortSondeHttp({ WORKER_HTTP_PORT: valeur });
      expect(charger).toThrow(ConfigSondeHttpInvalideError);
      expect(charger).toThrow(
        /WORKER_HTTP_PORT doit être un entier entre 1 et 65535$/,
      );
    }
  });

  it('répond sur /health et nulle part ailleurs', async () => {
    const serveur = creerSondeHttp();
    await new Promise<void>((pret) => serveur.listen(0, '127.0.0.1', pret));
    const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
    try {
      const sante = await fetch(`${base}/health?x=1`);
      expect(sante.status).toBe(200);
      await expect(sante.json()).resolves.toEqual({ status: 'ok' });
      expect((await fetch(`${base}/`)).status).toBe(404);
      expect((await fetch(`${base}/health`, { method: 'POST' })).status).toBe(
        404,
      );
    } finally {
      serveur.closeAllConnections();
      await new Promise((ferme) => serveur.close(ferme));
    }
  });
});
