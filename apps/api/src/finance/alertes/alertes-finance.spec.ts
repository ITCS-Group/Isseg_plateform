import { Logger } from '@nestjs/common';
import type { MarchesService } from '../marches/marches.service';
import type { SubventionsService } from '../recettes/subventions.service';
import { lireConfigAlertesFinance, listerAnomaliesConfigAlertesFinance } from './alertes-finance.config';
import { AlertesFinanceService, DELAI_PREMIER_PASSAGE_MS } from './alertes-finance.service';

const MINUTE = 60_000;

function construire(env: Record<string, unknown> = { ALERTES_FINANCE_AUTOMATIQUES: 'true' }) {
  const marches = { alerter: jest.fn().mockResolvedValue({ alertes: 1, notifications: 2 }) };
  const subventions = {
    alerter: jest.fn().mockResolvedValue({ trimestresAlertes: 0, notifications: 0 }),
  };
  const service = new AlertesFinanceService(
    lireConfigAlertesFinance(env),
    marches as unknown as MarchesService,
    subventions as unknown as SubventionsService,
  );
  return { service, marches, subventions };
}

describe('Configuration des alertes automatiques', () => {
  it('inactives par défaut, toutes les heures une fois activées', () => {
    expect(lireConfigAlertesFinance({})).toEqual({ actives: false, intervalleMs: 60 * MINUTE });
    expect(
      lireConfigAlertesFinance({
        ALERTES_FINANCE_AUTOMATIQUES: ' TRUE ',
        ALERTES_FINANCE_INTERVALLE_MINUTES: '15',
      }),
    ).toEqual({ actives: true, intervalleMs: 15 * MINUTE });
    expect(listerAnomaliesConfigAlertesFinance({})).toEqual([]);
  });

  it.each(['4', '1441', '1e2', '-5'])('intervalle refusé : %s, sans citer la valeur', (valeur) => {
    const anomalies = listerAnomaliesConfigAlertesFinance({ ALERTES_FINANCE_INTERVALLE_MINUTES: valeur });
    expect(anomalies).toEqual(['ALERTES_FINANCE_INTERVALLE_MINUTES : entier attendu entre 5 et 1440']);
  });

  it('activation : autre valeur que true ou false refusée', () => {
    expect(listerAnomaliesConfigAlertesFinance({ ALERTES_FINANCE_AUTOMATIQUES: 'oui' })).toEqual([
      'ALERTES_FINANCE_AUTOMATIQUES : true ou false attendu',
    ]);
  });
});

describe('AlertesFinanceService', () => {
  let erreurs: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    erreurs = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('désactivé : aucun passage', async () => {
    const { service, marches } = construire({});
    service.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(24 * 60 * MINUTE);
    expect(marches.alerter).not.toHaveBeenCalled();
  });

  it('premier passage après une minute, puis à chaque intervalle, sans acteur ; plus rien après l’arrêt', async () => {
    const { service, marches, subventions } = construire();
    service.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(DELAI_PREMIER_PASSAGE_MS - 1);
    expect(marches.alerter).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(marches.alerter).toHaveBeenCalledWith(null);
    expect(subventions.alerter).toHaveBeenCalledWith(null);
    await jest.advanceTimersByTimeAsync(60 * MINUTE);
    expect(marches.alerter).toHaveBeenCalledTimes(2);

    await service.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(180 * MINUTE);
    expect(marches.alerter).toHaveBeenCalledTimes(2);
  });

  it('panne des marchés : subventions alertées quand même, passage suivant maintenu, message non recopié', async () => {
    const { service, marches, subventions } = construire();
    marches.alerter.mockRejectedValueOnce(new Error('détail interne'));
    service.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(DELAI_PREMIER_PASSAGE_MS);
    expect(subventions.alerter).toHaveBeenCalledTimes(1);
    expect(erreurs).toHaveBeenCalledTimes(1);
    expect(erreurs.mock.calls[0][0]).not.toContain('détail interne');
    await jest.advanceTimersByTimeAsync(60 * MINUTE);
    expect(marches.alerter).toHaveBeenCalledTimes(2);
    await service.onModuleDestroy();
  });

  it('arrêt pendant un passage : attend sa fin et n’en planifie pas d’autre', async () => {
    const { service, marches } = construire();
    let finir: (v: { alertes: number; notifications: number }) => void = () => undefined;
    marches.alerter.mockReturnValueOnce(new Promise((resolve) => (finir = resolve)));
    service.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(DELAI_PREMIER_PASSAGE_MS);
    let arrete = false;
    const arret = service.onModuleDestroy().then(() => (arrete = true));
    await jest.advanceTimersByTimeAsync(0);
    expect(arrete).toBe(false);
    finir({ alertes: 0, notifications: 0 });
    await arret;
    await jest.advanceTimersByTimeAsync(180 * MINUTE);
    expect(marches.alerter).toHaveBeenCalledTimes(1);
  });
});
