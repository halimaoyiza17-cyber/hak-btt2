/* BTT 2 Instrument Specs & Live USD P&L / Pip / Lot Calculator across all 48 pairs. */
(function (root) {
  'use strict';

  const FOREX_CCY = new Set([
    'USD','EUR','GBP','JPY','CHF','AUD','CAD','NZD','CNH','CNY','HKD',
    'NOK','SEK','SGD','DKK','MXN','ZAR','TRY','PLN','HUF','CZK','ILS','THB','INR','RUB','BRL','KRW'
  ]);

  // Fallback USD per 1 unit of quote currency when cross CSV is not yet in memory cache.
  const FALLBACK_USD_PER_UNIT = {
    USD: 1, EUR: 1.12, GBP: 1.34, AUD: 0.69, NZD: 0.56,
    JPY: 1 / 157.9, CHF: 1 / 0.82, CAD: 1 / 1.41
  };

  // Explicit Deriv Synthetic Index specs: Contract Size = 1 ($1.00 per 1.0 price point per 1.00 lot).
  // derivMinLot preserves real Deriv MT5 volume floor as reference; user may trade down to 0.01 freely in simulation.
  const DERIV_SPECS = {
    JUMP_10_INDEX:           { prec: 2, tick: 0.01,   derivMinLot: 0.01,  step: 0.01 },
    JUMP_25_INDEX:           { prec: 2, tick: 0.01,   derivMinLot: 0.01,  step: 0.01 },
    JUMP_50_INDEX:           { prec: 2, tick: 0.01,   derivMinLot: 0.01,  step: 0.01 },
    JUMP_75_INDEX:           { prec: 2, tick: 0.01,   derivMinLot: 0.01,  step: 0.01 },
    VOLATILITY_10_INDEX:     { prec: 3, tick: 0.001,  derivMinLot: 0.50,  step: 0.01 },
    VOLATILITY_10_1S_INDEX:  { prec: 2, tick: 0.01,   derivMinLot: 0.50,  step: 0.01 },
    VOLATILITY_15_1S_INDEX:  { prec: 3, tick: 0.001,  derivMinLot: 0.20,  step: 0.01 },
    VOLATILITY_25_INDEX:     { prec: 3, tick: 0.001,  derivMinLot: 0.50,  step: 0.01 },
    VOLATILITY_25_1S_INDEX:  { prec: 2, tick: 0.01,   derivMinLot: 0.005, step: 0.001 },
    VOLATILITY_30_1S_INDEX:  { prec: 3, tick: 0.001,  derivMinLot: 0.20,  step: 0.01 },
    VOLATILITY_50_INDEX:     { prec: 4, tick: 0.0001, derivMinLot: 4.00,  step: 0.01 },
    VOLATILITY_50_1S_INDEX:  { prec: 2, tick: 0.01,   derivMinLot: 0.005, step: 0.001 },
    VOLATILITY_75_INDEX:     { prec: 2, tick: 0.01,   derivMinLot: 0.001, step: 0.001 },
    VOLATILITY_75_1S_INDEX:  { prec: 2, tick: 0.01,   derivMinLot: 0.05,  step: 0.001 },
    VOLATILITY_90_1S_INDEX:  { prec: 3, tick: 0.001,  derivMinLot: 0.20,  step: 0.01 },
    VOLATILITY_100_INDEX:    { prec: 2, tick: 0.01,   derivMinLot: 0.50,  step: 0.01 },
    VOLATILITY_100_1S_INDEX: { prec: 2, tick: 0.01,   derivMinLot: 0.20,  step: 0.01 }
  };

  function cleanSymbol(raw) {
    return String(raw || '').split('|').at(-1).split(':').at(-1).toUpperCase().trim().replace('/', '');
  }

  function precisionFor(symbol) {
    const s = cleanSymbol(symbol);
    if (DERIV_SPECS[s]) return DERIV_SPECS[s].prec;
    if (s.includes('JPY')) return 3;
    if (s.includes('XAG')) return 3;
    if (s.includes('XAU')) return 2;
    if (/(USOIL|UKOIL|WTI|BRENT)/.test(s)) return 2;
    if (/^(BTC|ETH|BNB|SOL)/.test(s) || /(BTCUSD|ETHUSDT|BNBUSDT)/.test(s)) return 2;
    if (/^[A-Z]{6}$/.test(s) && FOREX_CCY.has(s.slice(0, 3)) && FOREX_CCY.has(s.slice(3))) return 5;
    return 2;
  }

  function specFor(symbol) {
    const s = cleanSymbol(symbol);
    if (DERIV_SPECS[s]) {
      const d = DERIV_SPECS[s];
      return {
        symbol: s,
        assetClass: 'synthetic',
        precision: d.prec,
        tickSize: d.tick,
        pipSize: 1,
        unit: 'pts',
        contractSize: 1,
        minLot: d.derivMinLot,
        derivMinLot: d.derivMinLot,
        lotStep: d.step,
        defaultLot: d.derivMinLot,
        leverage: 100,
        quoteCurrency: 'USD',
        pointValueQuote: 1
      };
    }
    if (s === 'XAUUSD') {
      return {
        symbol: s, assetClass: 'metal', precision: 2, tickSize: 0.01,
        pipSize: 0.1, unit: 'pips', contractSize: 100, minLot: 0.01, lotStep: 0.01,
        defaultLot: 0.01, leverage: 30, quoteCurrency: 'USD', pointValueQuote: 100
      };
    }
    if (s === 'XAGUSD') {
      return {
        symbol: s, assetClass: 'metal', precision: 3, tickSize: 0.001,
        pipSize: 0.01, unit: 'pips', contractSize: 5000, minLot: 0.01, lotStep: 0.01,
        defaultLot: 0.01, leverage: 30, quoteCurrency: 'USD', pointValueQuote: 5000
      };
    }
    if (/(USOIL|UKOIL|WTI|BRENT)/.test(s)) {
      // FundingPips MT5 WTI/USOIL = 1,000 barrels per 1.00 lot; local CSV prices are scaled x100 (e.g. 8569.15 = $85.69/bbl),
      // so pointValueQuote = 1000 / 100 = 10 => +$1.00/bbl (+100.00 CSV) at 0.01 lot = $10.00.
      return {
        symbol: s, assetClass: 'oil', precision: 2, tickSize: 1,
        pipSize: 1, unit: 'pts', contractSize: 10, realContractBarrels: 1000, priceScale: 100,
        minLot: 0.01, lotStep: 0.01, defaultLot: 0.01, leverage: 10,
        quoteCurrency: 'USD', pointValueQuote: 10
      };
    }
    if (/^(BTC|ETH|BNB|SOL)/.test(s)) {
      return {
        symbol: s, assetClass: 'crypto', precision: 2, tickSize: 0.01,
        pipSize: 1, unit: 'pts', contractSize: 1, minLot: 0.01, lotStep: 0.01,
        defaultLot: 0.01, leverage: 2, quoteCurrency: 'USD', pointValueQuote: 1
      };
    }
    if (s.length === 6 && FOREX_CCY.has(s.slice(0, 3)) && FOREX_CCY.has(s.slice(3))) {
      const quote = s.slice(3);
      const isJpy = quote === 'JPY';
      return {
        symbol: s, assetClass: 'forex', precision: isJpy ? 3 : 5, tickSize: isJpy ? 0.001 : 0.00001,
        pipSize: isJpy ? 0.01 : 0.0001, unit: 'pips', contractSize: 100000,
        minLot: 0.01, lotStep: 0.01, defaultLot: 0.01, leverage: 100,
        quoteCurrency: quote, pointValueQuote: 100000
      };
    }
    return {
      symbol: s, assetClass: 'other', precision: 2, tickSize: 0.01,
      pipSize: 1, unit: 'pts', contractSize: 1, minLot: 0.01, lotStep: 0.01,
      defaultLot: 0.01, leverage: 100, quoteCurrency: 'USD', pointValueQuote: 1
    };
  }

  function closeAtTime(rows, refTime) {
    if (!Array.isArray(rows) || !rows.length) return null;
    if (!Number.isFinite(refTime)) return rows[rows.length - 1]?.close ?? null;
    if (refTime <= rows[0].time) return rows[0].close;
    if (refTime >= rows[rows.length - 1].time) return rows[rows.length - 1].close;
    let lo = 0, hi = rows.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].time <= refTime) lo = mid + 1;
      else hi = mid - 1;
    }
    return rows[Math.max(0, hi)]?.close ?? null;
  }

  function cachedClose(pair, refTime) {
    try {
      const cache = (root.BTT2_APP || root.app)?.cache;
      if (!cache) return null;
      for (const tf of ['15m', '1h', '4h', '1d', '30m']) {
        const rows = cache[pair + '_' + tf];
        if (Array.isArray(rows) && rows.length) {
          const c = closeAtTime(rows, refTime);
          if (Number.isFinite(c) && c > 0) return c;
        }
      }
    } catch (_) {}
    return null;
  }

  /** Value of 1 unit of quoteCurrency in USD, respecting Replay/historical refTime when cross CSV is loaded. */
  function usdRateFor(quoteCurrency, symbol, refPrice, refTime) {
    const q = String(quoteCurrency || 'USD').toUpperCase().trim();
    if (!q || q === 'USD' || q === 'USDT') return 1;
    const sym = cleanSymbol(symbol);
    if (sym === 'USD' + q && Number.isFinite(refPrice) && refPrice > 0) return 1 / refPrice;
    if (sym === q + 'USD' && Number.isFinite(refPrice) && refPrice > 0) return refPrice;
    const _app = root.BTT2_APP || root.app;
    const t = Number.isFinite(refTime) ? refTime : (_app?.replay?.active ? _app?.replay?.clockTime : null);
    const direct = cachedClose(q + 'USD', t);
    if (direct) return direct;
    const inv = cachedClose('USD' + q, t);
    if (inv) return 1 / inv;
    return FALLBACK_USD_PER_UNIT[q] || 1;
  }

  function roundStep(val, step) {
    if (!Number.isFinite(val) || val <= 0) return 0;
    const s = step > 0 ? step : 0.01;
    const decimals = Math.max(0, Math.round(-Math.log10(s)));
    const stepped = Math.floor((val + s * 1e-9) / s) * s;
    return Number(stepped.toFixed(decimals));
  }

  /** Compute margin required in USD under standard FundingPips leverage. */
  function marginRequiredUsd(symbol, entryPrice, lot, refTime) {
    const sp = specFor(symbol);
    const px = Number(entryPrice);
    const l = Math.max(0.001, Number(lot) || sp.defaultLot);
    if (!Number.isFinite(px) || px <= 0) return 0;
    const rate = usdRateFor(sp.quoteCurrency, sp.symbol, px, refTime);
    const notionalUsd = px * l * sp.pointValueQuote * rate;
    return notionalUsd / Math.max(1, sp.leverage || 100);
  }

  /** Compute exact USD per lot, exact lot from riskUsd, pips, TradingView ticks, and USD P&L across all 48 pairs. */
  function calcPosition(symbol, entry, sl, tp, side, opts, refTime) {
    const sp = specFor(symbol);
    const dir = side === 'short' ? -1 : 1;
    const riskDist = (Number.isFinite(entry) && Number.isFinite(sl)) ? dir * (entry - sl) : 0;
    const rewardDist = (Number.isFinite(entry) && Number.isFinite(tp)) ? dir * (tp - entry) : 0;
    const rate = usdRateFor(sp.quoteCurrency, sp.symbol, entry, refTime);
    const usdPerPricePerLot = sp.pointValueQuote * rate;
    const usdPerPipPerLot = usdPerPricePerLot * sp.pipSize;

    const minAllowed = sp.minLot || (sp.assetClass === 'synthetic' && sp.lotStep < 0.01 ? sp.lotStep : 0.01);
    const step = sp.lotStep || 0.01;
    let lot;
    if (opts && Number(opts.lot) > 0) {
      lot = roundStep(Math.max(minAllowed, Number(opts.lot)), step);
    } else if (opts && Number(opts.riskUsd) > 0 && riskDist > 0 && usdPerPricePerLot > 0) {
      const rawLot = Number(opts.riskUsd) / (riskDist * usdPerPricePerLot);
      lot = Math.max(minAllowed, roundStep(rawLot, step));
    } else {
      lot = sp.defaultLot || minAllowed;
    }

    const riskUsd = riskDist > 0 ? riskDist * lot * usdPerPricePerLot : 0;
    const rewardUsd = rewardDist > 0 ? rewardDist * lot * usdPerPricePerLot : 0;
    const riskTicks = riskDist > 0 ? Math.round(riskDist / sp.tickSize) : 0;
    const rewardTicks = rewardDist > 0 ? Math.round(rewardDist / sp.tickSize) : 0;

    return {
      spec: sp,
      lot,
      usdRate: rate,
      usdPerPricePerLot,
      usdPerPipPerLot,
      riskPips: riskDist / sp.pipSize,
      rewardPips: rewardDist / sp.pipSize,
      riskTicks,
      rewardTicks,
      riskUsd,
      rewardUsd,
      rr: (riskDist > 0 && rewardDist > 0) ? rewardDist / riskDist : null,
      marginUsd: marginRequiredUsd(sp.symbol, entry, lot, refTime),
      pnlUsd(priceMove) {
        return Number.isFinite(priceMove) ? priceMove * lot * usdPerPricePerLot : null;
      }
    };
  }

  const api = { DERIV_SPECS, cleanSymbol, precisionFor, specFor, usdRateFor, roundStep, marginRequiredUsd, calcPosition };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BTT2Instruments = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
