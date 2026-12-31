/* BTT 2 MT5 Trade Panel (BUY/SELL + Chart Draggable SL/TP) + FundingPips $5K 2-Step Standard + Normal $10/$5 Practice. */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'btt2_fp_accounts_v2';
  const LEGACY_KEY = 'btt2_challenge_accounts_v1';
  const PANEL_PREF_KEY = 'btt2_mt5_panel_v1';
  const IS_SUBPANE = !!root.BTT2_IS_SUBPANE || (Number(new URLSearchParams(location.search).get('pane')) > 1);
  const syncChan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('btt2_sync_v1') : null;

  const money = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '$0.00';
    return (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2);
  };
  const signedMoney = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '$0.00';
    return (n >= 0 ? '+$' : '-$') + Math.abs(n).toFixed(2);
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  const utcPlus3DayKey = (unixSec) => {
    const t = Number.isFinite(unixSec) ? unixSec : Math.floor(Date.now() / 1000);
    return new Date((t + 10800) * 1000).toISOString().slice(0, 10);
  };

  let uiState = {
    panelOpen: false,
    orderMode: 'market', // 'market' | 'pending'
    sizingMode: 'lot', // 'lot' | 'risk'
    lot: 0.01,
    lotsBySymbol: {},
    riskUsd: 1,
    slPips: '',
    tpPips: '',
    pendingEntry: '',
    preferredMode: 'fundingpips' // 'fundingpips' | 'normal'
  };
  try {
    const p = JSON.parse(localStorage.getItem(PANEL_PREF_KEY) || 'null');
    if (p && typeof p === 'object') {
      uiState = { ...uiState, ...p, panelOpen: false }; // Keep panel hidden on startup until user activates
    }
  } catch (_) {}
  if (!uiState.lotsBySymbol || typeof uiState.lotsBySymbol !== 'object') uiState.lotsBySymbol = {};
  const saveUiPrefs = () => {
    try { localStorage.setItem(PANEL_PREF_KEY, JSON.stringify({ ...uiState, panelOpen: false })); } catch (_) {}
  };
  const symSpec = (sym) => root.BTT2Instruments?.specFor(sym || '') || { minLot: 0.01, lotStep: 0.01, defaultLot: 0.01, precision: 2, unit: 'pips' };
  const lotDecimals = (sp) => ((sp?.lotStep || 0.01) < 0.01 ? 3 : 2);
  const roundLotFor = (val, sp) => {
    const minL = sp?.minLot || 0.01;
    const step = sp?.lotStep || 0.01;
    const raw = Math.max(minL, Number(val) || sp?.defaultLot || minL);
    return root.BTT2Instruments?.roundStep ? Math.max(minL, root.BTT2Instruments.roundStep(raw, step)) : Number(raw.toFixed(lotDecimals(sp)));
  };
  const fmtLot = (val, sp) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return '0.01';
    return n.toFixed(lotDecimals(sp));
  };
  const getLotForSymbol = (sym) => {
    const clean = root.BTT2Instruments?.cleanSymbol(sym || '') || String(sym || '');
    const sp = symSpec(clean);
    const stored = Number(uiState.lotsBySymbol?.[clean]);
    if (Number.isFinite(stored) && stored >= (sp.minLot || 0.01)) return roundLotFor(stored, sp);
    return roundLotFor(sp.defaultLot || sp.minLot || 0.01, sp);
  };
  const setLotForSymbol = (sym, val) => {
    const clean = root.BTT2Instruments?.cleanSymbol(sym || '') || String(sym || '');
    const sp = symSpec(clean);
    const fixed = roundLotFor(val, sp);
    uiState.lotsBySymbol[clean] = fixed;
    uiState.lot = fixed;
    return fixed;
  };

  function loadStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw && Array.isArray(raw.accounts)) return raw;
      // Cleanly import any legacy normal $10 accounts once
      const old = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
      if (old && Array.isArray(old.accounts) && old.accounts.length) {
        const migrated = old.accounts.map(a => ({ ...a, mode: a.mode || 'normal' }));
        const store = { accounts: migrated };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
        return store;
      }
    } catch (_) {}
    return { accounts: [] };
  }

  function saveStore(store) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (_) {}
    try { syncChan?.postMessage({ type: 'trades-updated', paneId: root.BTT2_PANE_ID || 1 }); } catch (_) {}
    updateTopButton();
    renderTradeBar();
    try { root.Renderer?.render?.(); } catch (_) {}
  }

  function activeAccount(mode) {
    const st = loadStore();
    if (mode) return st.accounts.find(a => a.mode === mode && a.status === 'active') || null;
    return st.accounts.find(a => a.mode === uiState.preferredMode && a.status === 'active')
      || st.accounts.find(a => a.status === 'active') || null;
  }

  function allAccounts(mode) {
    const list = loadStore().accounts.slice();
    return mode ? list.filter(a => a.mode === mode) : list;
  }

  function activeContextSymbolAndBar() {
    // If parent has an active subpane (>1), grab its live symbol & price seamlessly
    let sym = (root.BTT2_APP || root.app)?.symbol || 'EURUSD';
    let bars = (root.BTT2_APP || root.app)?.renderedBars || [];
    let replayClock = (root.BTT2_APP || root.app)?.replay?.active ? (root.BTT2_APP || root.app).replay.clockTime : null;

    if (!IS_SUBPANE && (root.BTT2Split?.getActivePane?.() || 1) > 1) {
      try {
        const st = root.BTT2Split.getActivePaneState();
        const paneId = root.BTT2Split.getActivePane();
        const win = document.querySelector(`.split-cell[data-pane="${paneId}"] iframe`)?.contentWindow;
        if (win?.app?.renderedBars?.length) {
          sym = win.app.symbol || st.symbol || sym;
          bars = win.app.renderedBars;
          replayClock = win.app.replay?.active ? win.app.replay.clockTime : replayClock;
        } else if (st?.symbol) {
          sym = st.symbol;
        }
      } catch (_) {}
    }
    const cleanSym = root.BTT2Instruments?.cleanSymbol(sym) || String(sym);
    const lastBar = bars.length ? bars[bars.length - 1] : null;
    const refTime = Number.isFinite(replayClock) ? replayClock : (lastBar?.time ?? Math.floor(Date.now() / 1000));
    return { symbol: cleanSym, bars, lastBar, currentPrice: lastBar?.close ?? null, refTime };
  }

  /** FundingPips $5,000 2-Step Standard account creator. Locked until passed or blown. */
  function createFundingPipsAccount(opts) {
    const st = loadStore();
    if (st.accounts.some(a => a.mode === 'fundingpips' && a.status === 'active')) {
      throw new Error('Finish or blow your active FundingPips $5K account before opening another.');
    }
    const dailyLossPct = Number(opts?.dailyLossPct) === 3 ? 3 : 5;
    const minDays = dailyLossPct === 5 ? 3 : 0;
    const ctx = activeContextSymbolAndBar();
    const acct = {
      id: 'fp_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      number: st.accounts.filter(a => a.mode === 'fundingpips').length + 1,
      mode: 'fundingpips',
      planName: 'FundingPips 2-Step Standard ($5K)',
      phase: 1,               // 1: Student (8%), 2: Practitioner (5%), 3: Master (Funded 80% Payout)
      startBalance: 5000,
      currentBalance: 5000,
      dailyLossPct,
      maxLossPct: 10,         // Static 10% ($4,500 floor)
      maxLossFloor: 4500,
      phase1Target: 5400,     // +8% ($400)
      phase2Target: 5250,     // +5% ($250)
      minTradingDays: minDays,
      tradingDays: [],        // distinct UTC+3 calendar dates in current phase
      dailyAnchor: {
        dayKey: utcPlus3DayKey(ctx.refTime),
        startBalance: 5000,
        startEquity: 5000,
        ref: 5000,
        floor: 5000 * (1 - dailyLossPct / 100)
      },
      payoutSplitPct: 80,
      totalPayoutsUsd: 0,
      payouts: [],
      breachReason: '',
      status: 'active',
      createdAt: Date.now(),
      closedAt: null,
      trades: []
    };
    st.accounts.push(acct);
    uiState.preferredMode = 'fundingpips';
    saveUiPrefs();
    saveStore(st);
    return acct;
  }

  /** Normal Micro Practice Account ($10 / $5 / custom). No prop firm daily limit rules. */
  function createNormalAccount(opts) {
    const st = loadStore();
    if (st.accounts.some(a => a.mode === 'normal' && a.status === 'active')) {
      throw new Error('Finish or blow your active $10 / $5 Normal account before opening another.');
    }
    const startBalance = Math.max(1, Math.min(100000, Number(opts?.startBalance) || 10));
    const targetRaw = Number(opts?.targetBalance);
    const targetBalance = Number.isFinite(targetRaw) && targetRaw > startBalance ? targetRaw : 0; // 0 = no ceiling
    const acct = {
      id: 'norm_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      number: st.accounts.filter(a => a.mode === 'normal').length + 1,
      mode: 'normal',
      planName: `Normal Practice (${money(startBalance)})`,
      startBalance,
      targetBalance,
      blowBalance: 0,
      currentBalance: startBalance,
      status: 'active',
      createdAt: Date.now(),
      closedAt: null,
      trades: []
    };
    st.accounts.push(acct);
    uiState.preferredMode = 'normal';
    saveUiPrefs();
    saveStore(st);
    return acct;
  }

  function tradePriceMoveUsd(trade, targetPrice) {
    if (!trade || !Number.isFinite(targetPrice)) return 0;
    const dir = trade.side === 'short' ? -1 : 1;
    return dir * (targetPrice - trade.entry) * trade.lot * trade.usdPerPricePerLot;
  }

  function allVisiblePaneContexts() {
    const out = [];
    const mainApp = root.BTT2_APP || root.app;
    if (mainApp?.renderedBars?.length) {
      const last = mainApp.renderedBars[mainApp.renderedBars.length - 1];
      out.push({
        paneId: 1,
        symbol: root.BTT2Instruments?.cleanSymbol(mainApp.symbol) || String(mainApp.symbol || ''),
        bars: mainApp.renderedBars,
        lastBar: last,
        currentPrice: last?.close ?? null,
        refTime: mainApp.replay?.active && Number.isFinite(mainApp.replay.clockTime) ? mainApp.replay.clockTime : (last?.time ?? Math.floor(Date.now() / 1000))
      });
    }
    if (!IS_SUBPANE && root.BTT2Split?.getSubpaneApps) {
      for (const item of root.BTT2Split.getSubpaneApps()) {
        const a = item?.app;
        if (a?.renderedBars?.length) {
          const last = a.renderedBars[a.renderedBars.length - 1];
          out.push({
            paneId: item.paneId,
            symbol: root.BTT2Instruments?.cleanSymbol(a.symbol) || String(a.symbol || ''),
            bars: a.renderedBars,
            lastBar: last,
            currentPrice: last?.close ?? null,
            refTime: a.replay?.active && Number.isFinite(a.replay.clockTime) ? a.replay.clockTime : (last?.time ?? Math.floor(Date.now() / 1000))
          });
        }
      }
    }
    return out;
  }

  function latestPriceForSymbol(sym) {
    const cur = activeContextSymbolAndBar();
    if (cur.symbol === sym && Number.isFinite(cur.currentPrice)) return { price: cur.currentPrice, bar: cur.lastBar, time: cur.refTime };
    for (const pc of allVisiblePaneContexts()) {
      if (pc.symbol === sym && Number.isFinite(pc.currentPrice)) return { price: pc.currentPrice, bar: pc.lastBar, time: pc.refTime };
    }
    try {
      const cache = (root.BTT2_APP || root.app)?.cache;
      if (cache) {
        const t = cur.refTime;
        for (const tf of ['15m', '30m', '1h', '4h', '1d']) {
          const rows = cache[sym + '_' + tf];
          if (Array.isArray(rows) && rows.length) {
            let b = rows[rows.length - 1];
            if (Number.isFinite(t)) {
              for (let i = rows.length - 1; i >= 0; i--) {
                if (rows[i].time <= t) { b = rows[i]; break; }
              }
            }
            if (b && Number.isFinite(b.close)) return { price: b.close, bar: b, time: b.time };
          }
        }
      }
    } catch (_) {}
    return { price: null, bar: null, time: cur.refTime };
  }

  function accountFloatingUsd(acct) {
    if (!acct) return 0;
    let sum = 0;
    for (const tr of acct.trades) {
      if (tr.status !== 'open') continue;
      const lp = latestPriceForSymbol(tr.symbol);
      const px = Number.isFinite(lp.price) ? lp.price : tr.entry;
      sum += tradePriceMoveUsd(tr, px);
    }
    return Number(sum.toFixed(2));
  }

  function accountMetrics(acct) {
    if (!acct) return null;
    const floating = accountFloatingUsd(acct);
    const equity = Number((acct.currentBalance + floating).toFixed(2));
    if (acct.mode === 'fundingpips') {
      const target = acct.phase === 1 ? acct.phase1Target : acct.phase === 2 ? acct.phase2Target : null;
      const dailyFloor = acct.dailyAnchor?.floor ?? (acct.currentBalance * (1 - acct.dailyLossPct / 100));
      const dailyRoom = Number((equity - dailyFloor).toFixed(2));
      const maxFloor = acct.maxLossFloor ?? 4500;
      const maxRoom = Number((equity - maxFloor).toFixed(2));
      const profitNeeded = target != null ? Math.max(0, Number((target - acct.currentBalance).toFixed(2))) : 0;
      return { floating, equity, target, dailyFloor, dailyRoom, maxFloor, maxRoom, profitNeeded };
    }
    return { floating, equity, target: acct.targetBalance || null, maxFloor: 0 };
  }

  function ensureDailyAnchor(acct, refTime) {
    if (!acct || acct.mode !== 'fundingpips' || acct.status !== 'active') return;
    const dayKey = utcPlus3DayKey(refTime);
    if (!acct.dailyAnchor || acct.dailyAnchor.dayKey !== dayKey) {
      const eq = Number((acct.currentBalance + accountFloatingUsd(acct)).toFixed(2));
      const ref = Math.max(acct.currentBalance, eq);
      acct.dailyAnchor = {
        dayKey,
        startBalance: acct.currentBalance,
        startEquity: eq,
        ref,
        floor: Number((ref * (1 - acct.dailyLossPct / 100)).toFixed(2))
      };
    }
  }

  function checkProgressionAndBreach(acct, refTime) {
    if (!acct || acct.status !== 'active') return null;
    const floating = accountFloatingUsd(acct);
    const equity = Number((acct.currentBalance + floating).toFixed(2));

    if (acct.mode === 'normal') {
      if (equity <= 0.005) {
        // Close all open trades and mark blown
        for (const tr of acct.trades) {
          if (tr.status !== 'open') continue;
          const lp = latestPriceForSymbol(tr.symbol).price ?? tr.entry;
          tr.status = 'loss';
          tr.exitPrice = lp;
          tr.pnlUsd = Number(tradePriceMoveUsd(tr, lp).toFixed(2));
          tr.closedAt = Date.now();
        }
        acct.currentBalance = 0;
        acct.status = 'blown';
        acct.closedAt = Date.now();
        return `💥 Normal Account #${acct.number} BLOWN at $0.00.`;
      }
      if (acct.targetBalance > 0 && acct.currentBalance >= acct.targetBalance && !acct.trades.some(t => t.status === 'open')) {
        acct.status = 'passed';
        acct.closedAt = Date.now();
        return `🎉 Normal Account #${acct.number} reached target ${money(acct.targetBalance)}!`;
      }
      return null;
    }

    // FundingPips $5K 2-Step Standard rules
    ensureDailyAnchor(acct, refTime);
    const maxFloor = acct.maxLossFloor ?? 4500;
    const dailyFloor = acct.dailyAnchor?.floor ?? 4750;
    let breach = '';
    if (equity <= maxFloor) breach = `Max 10% Static Loss breached (${money(equity)} ≤ ${money(maxFloor)})`;
    else if (equity <= dailyFloor) breach = `${acct.dailyLossPct}% Daily Loss Limit breached (${money(equity)} ≤ ${money(dailyFloor)})`;

    if (breach) {
      for (const tr of acct.trades) {
        if (tr.status !== 'open') continue;
        const lp = latestPriceForSymbol(tr.symbol).price ?? tr.entry;
        tr.status = tradePriceMoveUsd(tr, lp) >= 0 ? 'win' : 'loss';
        tr.exitPrice = lp;
        tr.pnlUsd = Number(tradePriceMoveUsd(tr, lp).toFixed(2));
        tr.closedAt = Date.now();
      }
      acct.currentBalance = Math.max(0, equity);
      acct.status = 'blown';
      acct.breachReason = breach;
      acct.closedAt = Date.now();
      return `💥 FundingPips #${acct.number} (Phase ${acct.phase}) FAILED: ${breach}`;
    }

    // Phase advancement & breach check (open trades only; pending orders stay untouched until triggered)
    const hasOpen = acct.trades.some(t => t.status === 'open');
    const daysDone = (acct.tradingDays || []).length;
    if (acct.phase === 1 && !hasOpen && acct.currentBalance >= acct.phase1Target && daysDone >= acct.minTradingDays) {
      acct.phase = 2;
      acct.phase1PassedAt = Date.now();
      acct.currentBalance = 5000;
      acct.tradingDays = [];
      acct.dailyAnchor = {
        dayKey: utcPlus3DayKey(refTime),
        startBalance: 5000, startEquity: 5000, ref: 5000,
        floor: 5000 * (1 - acct.dailyLossPct / 100)
      };
      return `🎓 FundingPips #${acct.number}: PHASE 1 PASSED (+8%)! Welcome to Phase 2 ($5,000, +5% Target).`;
    }
    if (acct.phase === 2 && !hasOpen && acct.currentBalance >= acct.phase2Target && daysDone >= acct.minTradingDays) {
      acct.phase = 3;
      acct.phase2PassedAt = Date.now();
      acct.currentBalance = 5000;
      acct.tradingDays = [];
      acct.dailyAnchor = {
        dayKey: utcPlus3DayKey(refTime),
        startBalance: 5000, startEquity: 5000, ref: 5000,
        floor: 5000 * (1 - acct.dailyLossPct / 100)
      };
      return `🏆 FundingPips #${acct.number}: PHASE 2 PASSED! You unlocked the FUNDED MASTER ($5,000, 80% Split)!`;
    }
    return null;
  }

  /** Place MT5 Market OR Pending Order (BUY/SELL). Pending lets user drag Entry line anywhere on chart before fill. */
  function placeMarketOrder(opts) {
    const st = loadStore();
    const acct = st.accounts.find(a => a.mode === uiState.preferredMode && a.status === 'active')
      || st.accounts.find(a => a.status === 'active');
    if (!acct) {
      openDashboardModal();
      throw new Error('Open a FundingPips $5K or Normal $10/$5 account first.');
    }
    const ctx = activeContextSymbolAndBar();
    const sym = root.BTT2Instruments?.cleanSymbol(opts?.symbol || ctx.symbol) || ctx.symbol;
    const curPx = Number.isFinite(opts?.currentPrice) ? opts.currentPrice : ctx.currentPrice;
    const refTime = Number.isFinite(opts?.refTime) ? opts.refTime : ctx.refTime;
    const openedBarTime = Number.isFinite(opts?.barTime) ? opts.barTime : (ctx.lastBar?.time ?? refTime);
    const isPending = opts?.pending != null ? !!opts.pending : (uiState.orderMode === 'pending' && opts?.shapeId == null);
    let entry = Number.isFinite(opts?.entry) ? opts.entry : curPx;
    if (isPending && !Number.isFinite(opts?.entry)) {
      const typed = Number(uiState.pendingEntry);
      if (Number.isFinite(typed) && typed > 0) entry = typed;
      else if (Number.isFinite(curPx)) entry = curPx;
    }
    if (!Number.isFinite(entry)) throw new Error('Chart price not ready.');
    const side = opts?.side === 'short' ? 'short' : 'long';
    const dir = side === 'short' ? -1 : 1;

    const sp = root.BTT2Instruments?.specFor(sym);
    const prec = sp?.precision ?? 2;
    if (isPending && !Number.isFinite(opts?.entry) && !(Number(uiState.pendingEntry) > 0) && Number.isFinite(curPx)) {
      // Offset default pending entry slightly from current price so Entry line is immediately distinct and draggable!
      const stepOffset = sp ? Math.max(sp.tickSize * 5, sp.pipSize * 3) : Math.max(0.01, curPx * 0.0005);
      entry = Number((curPx - dir * stepOffset).toFixed(prec));
    }

    let sl = Number.isFinite(opts?.sl) ? opts.sl : null;
    let tp = Number.isFinite(opts?.tp) ? opts.tp : null;
    if (sl == null && Number(uiState.slPips) > 0 && sp) {
      sl = Number((entry - dir * Number(uiState.slPips) * sp.pipSize).toFixed(prec));
    }
    if (tp == null && Number(uiState.tpPips) > 0 && sp) {
      tp = Number((entry + dir * Number(uiState.tpPips) * sp.pipSize).toFixed(prec));
    }

    const calcOpts = uiState.sizingMode === 'risk' && sl != null
      ? { riskUsd: Math.max(0.1, Number(uiState.riskUsd) || 1) }
      : { lot: roundLotFor(opts?.lot ?? getLotForSymbol(sym), sp) };
    const calc = root.BTT2Instruments?.calcPosition(sym, entry, sl, tp, side, calcOpts, refTime);
    const lot = calc?.lot || sp?.defaultLot || 0.01;

    const neededMargin = calc?.marginUsd || 0;
    const usedMargin = acct.trades.filter(t => t.status === 'open').reduce((s, t) => s + (t.marginUsd || 0), 0);
    const eq = acct.currentBalance + accountFloatingUsd(acct);
    if (!isPending && acct.mode === 'fundingpips' && usedMargin + neededMargin > eq) {
      throw new Error(`Insufficient FundingPips free margin (${sym} 1:${sp?.leverage || 100} requires ${money(neededMargin)}, free ${money(eq - usedMargin)}). Reduce lot size.`);
    }

    ensureDailyAnchor(acct, refTime);
    if (!isPending && acct.mode === 'fundingpips') {
      const dk = utcPlus3DayKey(refTime);
      if (!acct.tradingDays.includes(dk)) acct.tradingDays.push(dk);
    }

    const curPaneId = opts?.paneId || (IS_SUBPANE ? (Number(new URLSearchParams(location.search).get('pane')) || 1) : (root.BTT2Split?.getActivePane?.() || 1));
    const placedBar = Number.isFinite(opts?.barHigh) || Number.isFinite(opts?.barLow)
      ? { high: opts?.barHigh, low: opts?.barLow }
      : (ctx.symbol === sym ? ctx.lastBar : allVisiblePaneContexts().find(p => p.paneId === curPaneId && p.symbol === sym)?.lastBar || allVisiblePaneContexts().find(p => p.symbol === sym)?.lastBar);
    const trade = {
      id: 'mt5_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      shapeId: opts?.shapeId || null,
      paneId: curPaneId,
      symbol: sym,
      side,
      entry,
      sl,
      tp,
      lot,
      usdPerPricePerLot: calc.usdPerPricePerLot,
      marginUsd: Number(neededMargin.toFixed(2)),
      openedBarTime,
      lastCheckedBarTime: openedBarTime,
      lastClosedBarTime: null,
      placedPrice: curPx,
      placedBarHigh: placedBar?.high ?? curPx,
      placedBarLow: placedBar?.low ?? curPx,
      pendingFilledBarTime: null,
      status: isPending ? 'pending' : 'open',
      pnlUsd: 0,
      balanceAfter: null,
      exitPrice: null,
      phaseOpened: acct.phase || 1,
      openedAt: Date.now(),
      closedAt: null
    };
    acct.trades.push(trade);
    const note = isPending ? null : checkProgressionAndBreach(acct, refTime);
    saveStore(st);
    const actionTxt = isPending
      ? `${sym} ${side === 'long' ? 'BUY' : 'SELL'} PENDING ${fmtLot(lot, sp)} @ ${entry.toFixed(prec)} — drag ENTRY line anywhere`
      : `${sym} ${side === 'long' ? 'BUY' : 'SELL'} ${fmtLot(lot, sp)} lot @ ${entry.toFixed(prec)}`;
    try { root.BTT2UI?.toast?.(note || actionTxt); } catch (_) {}
    return { acct, trade };
  }

  /** Trigger a pending order immediately at current price or cancel it cleanly. */
  function fillPendingNow(tradeId) {
    const st = loadStore();
    for (const acct of st.accounts) {
      if (acct.status !== 'active') continue;
      const tr = acct.trades.find(t => t.id === tradeId && t.status === 'pending');
      if (!tr) continue;
      const lp = latestPriceForSymbol(tr.symbol);
      const px = Number.isFinite(lp.price) ? lp.price : tr.entry;
      const sp = root.BTT2Instruments?.specFor(tr.symbol);
      const prec = sp?.precision ?? 2;
      const delta = px - tr.entry;
      tr.entry = Number(px.toFixed(prec));
      if (tr.sl != null) tr.sl = Number((tr.sl + delta).toFixed(prec));
      if (tr.tp != null) tr.tp = Number((tr.tp + delta).toFixed(prec));
      tr.status = 'open';
      tr.openedBarTime = lp.bar?.time ?? lp.time;
      tr.lastCheckedBarTime = tr.openedBarTime;
      if (acct.mode === 'fundingpips') {
        ensureDailyAnchor(acct, lp.time);
        const dk = utcPlus3DayKey(lp.time);
        if (!acct.tradingDays.includes(dk)) acct.tradingDays.push(dk);
      }
      const msg = checkProgressionAndBreach(acct, lp.time);
      saveStore(st);
      if (msg) try { root.BTT2UI?.toast?.(msg); } catch (_) {}
      return true;
    }
    return false;
  }

  function cancelPendingOrder(tradeId) {
    const st = loadStore();
    for (const acct of st.accounts) {
      const idx = acct.trades.findIndex(t => t.id === tradeId && t.status === 'pending');
      if (idx >= 0) {
        acct.trades.splice(idx, 1);
        saveStore(st);
        try { root.BTT2UI?.toast?.('Pending order cancelled'); } catch (_) {}
        return true;
      }
    }
    return false;
  }

  /** Legacy / selected Long-Short box entry helper — uses exact same MT5 engine! */
  function enterTrade(shape, opts) {
    if (!shape || !['long', 'short'].includes(shape.type)) throw new Error('Select a Long or Short position first.');
    return placeMarketOrder({
      symbol: shape.symbol || (root.BTT2_APP || root.app)?.symbol,
      side: shape.type,
      entry: shape.entry,
      sl: shape.sl,
      tp: shape.tp,
      lot: opts?.lot,
      shapeId: shape.id
    });
  }

  function updateTradeLevels(tradeId, patch) {
    const st = loadStore();
    let updated = false;
    for (const acct of st.accounts) {
      if (acct.status !== 'active') continue;
      const tr = acct.trades.find(t => t.id === tradeId && (t.status === 'open' || t.status === 'pending'));
      if (!tr) continue;
      const sp = root.BTT2Instruments?.specFor(tr.symbol);
      const prec = sp?.precision ?? 5;
      const dir = tr.side === 'short' ? -1 : 1;
      if (patch.entry !== undefined && tr.status === 'pending' && Number.isFinite(patch.entry) && patch.entry > 0) {
        const delta = patch.entry - tr.entry;
        tr.entry = Number(patch.entry.toFixed(prec));
        if (tr.sl != null) tr.sl = Number((tr.sl + delta).toFixed(prec));
        if (tr.tp != null) tr.tp = Number((tr.tp + delta).toFixed(prec));
      }
      if (patch.sl !== undefined) {
        if (patch.sl === null || (dir * (tr.entry - patch.sl) > 0)) tr.sl = patch.sl != null ? Number(patch.sl.toFixed(prec)) : null;
      }
      if (patch.tp !== undefined) {
        if (patch.tp === null || (dir * (patch.tp - tr.entry) > 0)) tr.tp = patch.tp != null ? Number(patch.tp.toFixed(prec)) : null;
      }
      updated = true;
    }
    if (updated) saveStore(st);
    return updated;
  }

  function closeTradeManually(tradeId) {
    const st = loadStore();
    for (const acct of st.accounts) {
      if (acct.status !== 'active') continue;
      const tr = acct.trades.find(t => t.id === tradeId && t.status === 'open');
      if (!tr) continue;
      const lp = latestPriceForSymbol(tr.symbol);
      const px = Number.isFinite(lp.price) ? lp.price : tr.entry;
      const pnl = Number(tradePriceMoveUsd(tr, px).toFixed(2));
      tr.status = pnl >= 0 ? 'win' : 'loss';
      tr.pnlUsd = pnl;
      tr.exitPrice = px;
      tr.closedAt = Date.now();
      acct.currentBalance = Number((acct.currentBalance + pnl).toFixed(2));
      tr.balanceAfter = acct.currentBalance;
      const msg = checkProgressionAndBreach(acct, lp.time);
      saveStore(st);
      if (msg) try { root.BTT2UI?.toast?.(msg); } catch (_) {}
      return true;
    }
    return false;
  }

  function requestMasterPayout() {
    const st = loadStore();
    const acct = st.accounts.find(a => a.mode === 'fundingpips' && a.status === 'active' && a.phase === 3);
    if (!acct) throw new Error('Reach Funded Master stage first.');
    if (acct.trades.some(t => t.status === 'open')) throw new Error('Close all open trades before requesting payout.');
    const profit = Number((acct.currentBalance - acct.startBalance).toFixed(2));
    if (profit < 50) throw new Error('Minimum FundingPips payout is 1% ($50.00 profit).');
    const traderShare = Number((profit * (acct.payoutSplitPct / 100)).toFixed(2));
    acct.totalPayoutsUsd = Number(((acct.totalPayoutsUsd || 0) + traderShare).toFixed(2));
    acct.payouts = acct.payouts || [];
    acct.payouts.push({ amount: traderShare, profit, at: Date.now() });
    acct.currentBalance = acct.startBalance;
    const ctx = activeContextSymbolAndBar();
    acct.dailyAnchor = {
      dayKey: utcPlus3DayKey(ctx.refTime),
      startBalance: 5000, startEquity: 5000, ref: 5000,
      floor: 5000 * (1 - acct.dailyLossPct / 100)
    };
    saveStore(st);
    try { root.BTT2UI?.toast?.(`💸 Simulated Payout Requested: ${money(traderShare)} (80% split)! Master reset to $5,000.`); } catch (_) {}
    return traderShare;
  }

  function retireMasterAccount() {
    const st = loadStore();
    const acct = st.accounts.find(a => a.mode === 'fundingpips' && a.status === 'active' && a.phase === 3);
    if (!acct) return;
    if (acct.trades.some(t => t.status === 'open')) throw new Error('Close all open trades first.');
    acct.status = 'passed';
    acct.closedAt = Date.now();
    saveStore(st);
  }

  /** Candle Replay & Live TP/SL settlement + Equity Drawdown Check across active accounts. */
  function syncOpenTrades() {
    if (IS_SUBPANE) {
      try { root.parent?.BTT2Challenge?.syncOpenTrades?.(); } catch (_) {}
      return false;
    }
    const st = loadStore();
    const ctx = activeContextSymbolAndBar();
    const allPanes = allVisiblePaneContexts();
    let changed = false;
    const msgs = [];

    for (const acct of st.accounts) {
      if (acct.status !== 'active') continue;
      if (acct.mode === 'fundingpips') ensureDailyAnchor(acct, ctx.refTime);

      for (const tr of acct.trades) {
        if (tr.status !== 'open' && tr.status !== 'pending') continue;
        const paneCtx = (tr.paneId && allPanes.find(p => p.paneId === tr.paneId && p.symbol === tr.symbol && p.bars.length))
          || (ctx.symbol === tr.symbol && ctx.bars.length ? ctx : allPanes.find(p => p.symbol === tr.symbol && p.bars.length));
        if (paneCtx && paneCtx.bars.length) {
          const dir = tr.side === 'short' ? -1 : 1;
          const totalBars = paneCtx.bars.length;
          for (let bi = 0; bi < totalBars; bi++) {
            const b = paneCtx.bars[bi];
            const isFormingBar = (bi === totalBars - 1);
            if (b.time < tr.openedBarTime) continue;
            if (tr.lastClosedBarTime != null && b.time <= tr.lastClosedBarTime) continue;
            if (tr.lastClosedBarTime == null && tr.lastCheckedBarTime != null && b.time < tr.lastCheckedBarTime) continue;

            // Check if a Pending order's wick OR body touches Entry on this candle
            if (tr.status === 'pending') {
              let touched = b.low <= tr.entry && b.high >= tr.entry;
              if (touched && b.time === tr.openedBarTime) {
                const waitingDown = Number.isFinite(tr.placedPrice) ? tr.entry < tr.placedPrice : false;
                const waitingUp = Number.isFinite(tr.placedPrice) ? tr.entry > tr.placedPrice : false;
                if (waitingDown && Number.isFinite(tr.placedBarLow) && tr.placedBarLow <= tr.entry) {
                  touched = b.low < tr.placedBarLow;
                } else if (waitingUp && Number.isFinite(tr.placedBarHigh) && tr.placedBarHigh >= tr.entry) {
                  touched = b.high > tr.placedBarHigh;
                }
                if (isFormingBar) {
                  if (Number.isFinite(b.low)) tr.placedBarLow = Math.min(tr.placedBarLow ?? b.low, b.low);
                  if (Number.isFinite(b.high)) tr.placedBarHigh = Math.max(tr.placedBarHigh ?? b.high, b.high);
                }
              }
              if (touched) {
                const isLimitOrder = Number.isFinite(tr.placedPrice) && ((dir === 1 && tr.entry < tr.placedPrice) || (dir === -1 && tr.entry > tr.placedPrice));
                tr.status = 'open';
                tr.openedBarTime = b.time;
                tr.pendingFilledBarTime = b.time;
                tr.placedBarHigh = b.high;
                tr.placedBarLow = b.low;
                tr.filledAt = Date.now();
                if (acct.mode === 'fundingpips') {
                  const dk = utcPlus3DayKey(b.time);
                  if (!acct.tradingDays.includes(dk)) acct.tradingDays.push(dk);
                }
                changed = true;
                msgs.push(`⚡ Pending Triggered: ${tr.symbol} ${tr.side === 'short' ? 'SELL' : 'BUY'} @ ${tr.entry}`);
                // For Limit orders (SL sits further in the fill direction), check same-bar SL wick sweep immediately
                const sameBarSl = isLimitOrder && tr.sl != null && (dir === 1 ? b.low <= tr.sl : b.high >= tr.sl);
                if (!sameBarSl) {
                  if (!isFormingBar) tr.lastClosedBarTime = b.time;
                  tr.lastCheckedBarTime = b.time;
                  continue;
                }
              } else {
                if (!isFormingBar) tr.lastClosedBarTime = b.time;
                tr.lastCheckedBarTime = b.time;
                continue;
              }
            }

            if (tr.pendingFilledBarTime != null && b.time === tr.pendingFilledBarTime && !isFormingBar) {
              // Allow SL wick hit even on the fill candle; skip only unconfirmed TP bounce on closed fill candle
              const hitSlSame = tr.sl != null && (dir === 1 ? b.low <= tr.sl : b.high >= tr.sl);
              if (!hitSlSame) {
                tr.lastClosedBarTime = b.time;
                tr.lastCheckedBarTime = b.time;
                continue;
              }
            }
            const hitSl = tr.sl != null && (dir === 1 ? b.low <= tr.sl : b.high >= tr.sl);
            const hitTp = tr.tp != null && (dir === 1 ? b.high >= tr.tp : b.low <= tr.tp);
            if (hitSl || hitTp) {
              const exitPx = hitSl ? tr.sl : tr.tp;
              const pnl = Number(tradePriceMoveUsd(tr, exitPx).toFixed(2));
              tr.status = hitSl ? 'loss' : 'win';
              tr.pnlUsd = pnl;
              tr.exitPrice = exitPx;
              tr.closedAt = Date.now();
              acct.currentBalance = Number((acct.currentBalance + pnl).toFixed(2));
              tr.balanceAfter = acct.currentBalance;
              tr.lastClosedBarTime = b.time;
              tr.lastCheckedBarTime = b.time;
              changed = true;
              msgs.push(hitSl
                ? `🛑 SL Hit: ${tr.symbol} ${tr.side === 'short' ? 'SELL' : 'BUY'} ${signedMoney(pnl)}`
                : `✅ TP Hit: ${tr.symbol} ${tr.side === 'short' ? 'SELL' : 'BUY'} ${signedMoney(pnl)}`);
              break;
            }
            if (!isFormingBar) tr.lastClosedBarTime = b.time;
            tr.lastCheckedBarTime = b.time;
          }
        }
      }

      const msg = checkProgressionAndBreach(acct, ctx.refTime);
      if (msg) { changed = true; msgs.push(msg); }
    }

    if (changed) {
      saveStore(st);
      if (msgs.length) try { root.BTT2UI?.toast?.(msgs[msgs.length - 1]); } catch (_) {}
    } else if (uiState.panelOpen) {
      renderTradeBar();
    }
    return changed;
  }

  /** Provide live sizing defaults to BTT2Positions so Long/Short box matches active account & MT5 lot/risk. */
  function tradeSizingDefaults(symbol) {
    const act = activeAccount();
    if (!act && !uiState.panelOpen) return null;
    const sp = symSpec(symbol || '');
    return {
      active: true,
      accountBalance: act ? act.currentBalance : 5000,
      mode: uiState.sizingMode,
      lot: getLotForSymbol(symbol || ''),
      riskUsd: Math.max(0.1, Number(uiState.riskUsd) || 1)
    };
  }

  // =========================================================================
  //  ON-CHART DRAGGABLE ENTRY / SL / TP LINES & HANDLES (ALL PANES 1..5)
  // =========================================================================
  let dragState = null; // { tradeId, field: 'entry'|'sl'|'tp', previewPrice, dir, entry }
  let armedTarget = null; // { tradeId, field: 'entry'|'sl'|'tp' } — tap once to arm, second tap+drag to move

  function isArmed(tr, field) {
    return !!(armedTarget && armedTarget.tradeId === tr.id && armedTarget.field === field);
  }
  function drawArmHandle(ctx2d, right, y, col) {
    ctx2d.save();
    ctx2d.fillStyle = '#ffffff';
    ctx2d.strokeStyle = col;
    ctx2d.lineWidth = 2.2;
    ctx2d.beginPath();
    ctx2d.arc(Math.max(24, right * 0.25), y, 5.5, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.stroke();
    ctx2d.restore();
  }

  function visibleChartTrades() {
    const act = activeAccount();
    if (!act) return [];
    const curSym = root.BTT2Instruments?.cleanSymbol((root.BTT2_APP || root.app)?.symbol || '') || '';
    return act.trades.filter(t => (t.status === 'open' || t.status === 'pending') && t.symbol === curSym);
  }

  function tradeLineCoords(tr) {
    const ps = typeof root.activePriceSeries === 'function' ? root.activePriceSeries() : null;
    if (!ps || !root.Coords) return null;
    const yEntry = root.Coords.priceToY(tr.entry);
    const ySl = tr.sl != null ? root.Coords.priceToY(tr.sl) : null;
    const yTp = tr.tp != null ? root.Coords.priceToY(tr.tp) : null;
    return { yEntry, ySl, yTp };
  }

  function drawChartTrades(canvasEl, ctx2d) {
    if (!canvasEl || !ctx2d) return;
    const trades = visibleChartTrades();
    if (!trades.length) return;
    const r = root.BTT2Drawing?.plotRect?.() || { left: 0, top: 0, right: canvasEl.clientWidth - 65, bottom: canvasEl.clientHeight - 28 };
    const right = r.right || (canvasEl.clientWidth - 65);
    const sp = root.BTT2Instruments?.specFor((root.BTT2_APP || root.app)?.symbol || '');
    const prec = sp?.precision ?? 2;
    const curPx = (root.BTT2_APP || root.app)?.renderedBars?.at(-1)?.close ?? trades[0].entry;

    ctx2d.save();
    ctx2d.beginPath();
    ctx2d.rect(0, 0, right, r.bottom || canvasEl.clientHeight);
    ctx2d.clip();

    for (const tr of trades) {
      const coords = tradeLineCoords(tr);
      if (!coords || !Number.isFinite(coords.yEntry)) continue;
      const isDragThis = dragState && dragState.tradeId === tr.id;
      const isPending = tr.status === 'pending';
      const dragDelta = (isDragThis && dragState.field === 'entry') ? (dragState.previewPrice - tr.entry) : 0;
      const entryPx = (isDragThis && dragState.field === 'entry') ? dragState.previewPrice : tr.entry;
      const slPx = (isDragThis && dragState.field === 'sl') ? dragState.previewPrice : (tr.sl != null ? tr.sl + dragDelta : null);
      const tpPx = (isDragThis && dragState.field === 'tp') ? dragState.previewPrice : (tr.tp != null ? tr.tp + dragDelta : null);
      const yEntry = root.Coords.priceToY(entryPx);
      const ySl = slPx != null ? root.Coords.priceToY(slPx) : null;
      const yTp = tpPx != null ? root.Coords.priceToY(tpPx) : null;
      if (!Number.isFinite(yEntry)) continue;

      let label, entryCol, lineCol;
      if (isPending) {
        const ordType = tr.side === 'short'
          ? (entryPx >= curPx ? 'SELL LIMIT' : 'SELL STOP')
          : (entryPx <= curPx ? 'BUY LIMIT' : 'BUY STOP');
        label = `${ordType} ${fmtLot(tr.lot, sp)} @ ${entryPx.toFixed(prec)}`;
        entryCol = '#d97706';
        lineCol = '#f59e0b';
      } else {
        const livePnl = tradePriceMoveUsd(tr, curPx);
        entryCol = livePnl >= 0 ? '#089981' : '#f23645';
        lineCol = '#2962ff';
        label = `${tr.side === 'short' ? 'SELL' : 'BUY'} ${fmtLot(tr.lot, sp)} · ${signedMoney(livePnl)}`;
      }

      ctx2d.strokeStyle = lineCol;
      const entryArm = isArmed(tr, 'entry');
      ctx2d.lineWidth = (isDragThis && dragState.field === 'entry') || entryArm ? 2.5 : 1.5;
      ctx2d.setLineDash(entryArm ? [] : [4, 3]);
      ctx2d.beginPath();
      ctx2d.moveTo(0, yEntry);
      ctx2d.lineTo(right, yEntry);
      ctx2d.stroke();
      if (entryArm) drawArmHandle(ctx2d, right, yEntry, lineCol);

      ctx2d.setLineDash([]);
      ctx2d.font = '700 11px -apple-system,Segoe UI,Arial,sans-serif';
      const entryLabel = entryArm ? `${label} · DRAG` : label;
      const lw = ctx2d.measureText(entryLabel).width + 14;
      const lx = Math.max(8, right - lw - 12);
      ctx2d.fillStyle = entryCol;
      ctx2d.fillRect(lx, yEntry - 10, lw, 20);
      ctx2d.fillStyle = '#fff';
      ctx2d.textBaseline = 'middle';
      ctx2d.fillText(entryLabel, lx + 7, yEntry);

      if (ySl == null) {
        ctx2d.fillStyle = 'rgba(242,54,69,0.9)';
        ctx2d.fillRect(lx - 44, yEntry - 10, 40, 20);
        ctx2d.fillStyle = '#fff';
        ctx2d.fillText('+SL', lx - 35, yEntry);
      }
      if (yTp == null) {
        ctx2d.fillStyle = 'rgba(8,153,129,0.9)';
        ctx2d.fillRect(lx - (ySl == null ? 88 : 44), yEntry - 10, 40, 20);
        ctx2d.fillStyle = '#fff';
        ctx2d.fillText('+TP', lx - (ySl == null ? 79 : 35), yEntry);
      }

      if (ySl != null && Number.isFinite(ySl)) {
        const dir = tr.side === 'short' ? -1 : 1;
        const slPnl = dir * (slPx - entryPx) * tr.lot * tr.usdPerPricePerLot;
        const slPips = Math.abs(entryPx - slPx) / (sp?.pipSize || 1);
        const slArm = isArmed(tr, 'sl');
        ctx2d.strokeStyle = '#f23645';
        ctx2d.lineWidth = (isDragThis && dragState.field === 'sl') || slArm ? 2.5 : 1.3;
        ctx2d.setLineDash(slArm ? [] : [6, 4]);
        ctx2d.beginPath(); ctx2d.moveTo(0, ySl); ctx2d.lineTo(right, ySl); ctx2d.stroke();
        ctx2d.setLineDash([]);
        if (slArm) drawArmHandle(ctx2d, right, ySl, '#f23645');
        const tSl = `SL ${slPx.toFixed(prec)} · ${slPips.toFixed(1)}${sp?.unit || 'p'} (${signedMoney(slPnl)})${slArm ? ' · DRAG' : ''}`;
        const sw = ctx2d.measureText(tSl).width + 12;
        ctx2d.fillStyle = '#f23645';
        ctx2d.fillRect(Math.max(8, right - sw - 12), ySl - 9, sw, 18);
        ctx2d.fillStyle = '#fff';
        ctx2d.fillText(tSl, Math.max(8, right - sw - 12) + 6, ySl);
      }

      if (yTp != null && Number.isFinite(yTp)) {
        const dir = tr.side === 'short' ? -1 : 1;
        const tpPnl = dir * (tpPx - entryPx) * tr.lot * tr.usdPerPricePerLot;
        const tpPips = Math.abs(tpPx - entryPx) / (sp?.pipSize || 1);
        const tpArm = isArmed(tr, 'tp');
        ctx2d.strokeStyle = '#089981';
        ctx2d.lineWidth = (isDragThis && dragState.field === 'tp') || tpArm ? 2.5 : 1.3;
        ctx2d.setLineDash(tpArm ? [] : [6, 4]);
        ctx2d.beginPath(); ctx2d.moveTo(0, yTp); ctx2d.lineTo(right, yTp); ctx2d.stroke();
        ctx2d.setLineDash([]);
        if (tpArm) drawArmHandle(ctx2d, right, yTp, '#089981');
        const tTp = `TP ${tpPx.toFixed(prec)} · ${tpPips.toFixed(1)}${sp?.unit || 'p'} (${signedMoney(tpPnl)})${tpArm ? ' · DRAG' : ''}`;
        const tw = ctx2d.measureText(tTp).width + 12;
        ctx2d.fillStyle = '#089981';
        ctx2d.fillRect(Math.max(8, right - tw - 12), yTp - 9, tw, 18);
        ctx2d.fillStyle = '#fff';
        ctx2d.fillText(tTp, Math.max(8, right - tw - 12) + 6, yTp);
      }
    }
    ctx2d.restore();
  }

  function handleChartPointer(kind, e, p, inter) {
    if (kind === 'down') {
      const trades = visibleChartTrades();
      if (!trades.length || !root.Coords) {
        if (armedTarget) { armedTarget = null; root.Renderer?.render?.(); }
        return false;
      }
      const r = root.BTT2Drawing?.plotRect?.() || { right: 9999 };
      const right = r.right || 9999;
      for (const tr of trades) {
        const coords = tradeLineCoords(tr);
        if (!coords) continue;
        const hitSl = coords.ySl != null && Math.abs(p.y - coords.ySl) <= 10;
        const hitTp = coords.yTp != null && Math.abs(p.y - coords.yTp) <= 10;
        const hitEntry = Math.abs(p.y - coords.yEntry) <= 12;
        if (hitSl) {
          if (isArmed(tr, 'sl')) {
            dragState = { tradeId: tr.id, field: 'sl', previewPrice: tr.sl, dir: tr.side === 'short' ? -1 : 1, entry: tr.entry };
            inter?._pan?.(false);
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
          } else {
            armedTarget = { tradeId: tr.id, field: 'sl' };
            root.Renderer?.render?.();
          }
          return true;
        }
        if (hitTp) {
          if (isArmed(tr, 'tp')) {
            dragState = { tradeId: tr.id, field: 'tp', previewPrice: tr.tp, dir: tr.side === 'short' ? -1 : 1, entry: tr.entry };
            inter?._pan?.(false);
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
          } else {
            armedTarget = { tradeId: tr.id, field: 'tp' };
            root.Renderer?.render?.();
          }
          return true;
        }
        if (hitEntry) {
          const curPx = tr.entry;
          const nearRight = p.x >= Math.max(0, right - 320);
          if (nearRight && (tr.sl == null || tr.tp == null) && (tr.status !== 'pending' || p.x < right - 190)) {
            // Tapping +SL or +TP spawns an initial line 10 pips/pts away and arms it cleanly (no accidental drag)
            const field = tr.sl == null ? 'sl' : 'tp';
            const sp = root.BTT2Instruments?.specFor(tr.symbol);
            const dir = tr.side === 'short' ? -1 : 1;
            const offset = (sp?.pipSize || 1) * 10;
            const initPx = field === 'sl' ? (curPx - dir * offset) : (curPx + dir * offset);
            updateTradeLevels(tr.id, { [field]: Number(initPx.toFixed(sp?.precision ?? 5)) });
            armedTarget = { tradeId: tr.id, field };
            root.Renderer?.render?.();
            return true;
          }
          if (tr.status === 'pending') {
            if (isArmed(tr, 'entry')) {
              dragState = { tradeId: tr.id, field: 'entry', previewPrice: curPx, dir: tr.side === 'short' ? -1 : 1, entry: tr.entry };
              inter?._pan?.(false);
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
            } else {
              armedTarget = { tradeId: tr.id, field: 'entry' };
              root.Renderer?.render?.();
            }
            return true;
          }
        }
      }
      if (armedTarget) {
        armedTarget = null;
        root.Renderer?.render?.();
      }
      return false;
    }

    if (kind === 'move' && dragState) {
      const px = root.Coords?.yToPrice?.(p.y);
      if (Number.isFinite(px)) {
        const sp = root.BTT2Instruments?.specFor((root.BTT2_APP || root.app)?.symbol || '');
        dragState.previewPrice = Number(px.toFixed(sp?.precision ?? 5));
        root.Renderer?.render?.();
      }
      return true;
    }

    if (kind === 'up' && dragState) {
      const ds = dragState;
      dragState = null;
      inter?._pan?.(true);
      if (ds.field === 'entry') {
        updateTradeLevels(ds.tradeId, { entry: ds.previewPrice });
      } else {
        const valid = ds.field === 'sl'
          ? (ds.dir * (ds.entry - ds.previewPrice) > 0)
          : (ds.dir * (ds.previewPrice - ds.entry) > 0);
        if (valid) updateTradeLevels(ds.tradeId, { [ds.field]: ds.previewPrice });
      }
      root.Renderer?.render?.();
      return true;
    }
    return false;
  }

  // =========================================================================
  //  COMPACT FLOATING MT5 ORDER PANEL (HIDDEN UNTIL ACTIVATED)
  // =========================================================================
  function ensureMt5Styles() {
    if (document.getElementById('btt2Mt5Styles')) return;
    const st = document.createElement('style');
    st.id = 'btt2Mt5Styles';
    st.textContent = `
      #btt2Mt5Bar{position:fixed;top:54px;left:56px;z-index:180;width:min(362px,calc(100vw - 24px));background:color-mix(in srgb,var(--panel-2,#0d1322) 90%,transparent);backdrop-filter:blur(12px);color:var(--text,#e6ecf8);border:1px solid var(--border,rgba(148,163,184,.18));border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.48);font:12px/1.3 Inter,-apple-system,Segoe UI,Arial,sans-serif;overflow:hidden}
      #btt2Mt5Bar[hidden]{display:none!important}
      .mt5-head{display:flex;align-items:center;gap:6px;padding:8px 10px;background:var(--panel,#0f1626);border-bottom:1px solid var(--border,rgba(148,163,184,.16));cursor:move;user-select:none}
      .mt5-head strong{font-size:11px;letter-spacing:.02em;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mt5-head button{border:1px solid var(--border);background:none;color:var(--text);border-radius:6px;padding:2px 7px;cursor:pointer;font-size:11px;min-height:24px}
      .mt5-body{padding:9px 10px;display:flex;flex-direction:column;gap:7px}
      .mt5-bs-row{display:grid;grid-template-columns:1fr 104px 1fr;gap:6px;align-items:stretch}
      .mt5-sell,.mt5-buy{border:0;border-radius:8px;padding:8px 6px;color:#fff;font-weight:700;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;box-shadow:0 4px 14px rgba(0,0,0,.25)}
      .mt5-sell{background:linear-gradient(135deg,#f43f5e,#e11d48)}
      .mt5-buy{background:linear-gradient(135deg,#10b981,#059669)}
      .mt5-sell small,.mt5-buy small{font-weight:500;font-size:10px;opacity:.92;font-variant-numeric:tabular-nums}
      .mt5-lot-box{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border:1px solid var(--border);border-radius:6px;padding:3px 4px;background:var(--bg)}
      .mt5-lot-step{display:flex;align-items:center;width:100%;gap:2px}
      .mt5-lot-step button{border:0;background:var(--panel);color:var(--text);width:22px;height:24px;border-radius:4px;cursor:pointer;font-weight:700;flex-shrink:0}
      .mt5-lot-step input{width:100%;min-width:0;border:0;background:transparent;color:var(--text);text-align:center;font-weight:700;font-size:12px;-moz-appearance:textfield}
      .mt5-lot-step input::-webkit-outer-spin-button,.mt5-lot-step input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
      .mt5-row{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
      .mt5-chip{border:1px solid var(--border);background:var(--panel);color:var(--text);border-radius:5px;padding:4px 7px;font-size:11px;cursor:pointer}
      .mt5-chip.on{background:var(--accent,#2962ff);color:#fff;border-color:var(--accent,#2962ff)}
      .mt5-sltp{display:grid;grid-template-columns:1fr 1fr;gap:6px}
      .mt5-sltp label{display:flex;align-items:center;gap:4px;font-size:10px;color:var(--text-dim);border:1px solid var(--border);border-radius:5px;padding:3px 6px;background:var(--bg)}
      .mt5-sltp input{width:100%;min-width:0;border:0;background:transparent;color:var(--text);font-size:11px}
      .mt5-stats{font-size:11px;color:var(--text-dim);display:flex;justify-content:space-between;gap:6px;border-top:1px solid var(--border);padding-top:6px}
      .mt5-tr-list{max-height:110px;overflow-y:auto;display:flex;flex-direction:column;gap:4px}
      .mt5-tr-row{display:flex;align-items:center;gap:5px;font-size:11px;padding:4px 6px;border-radius:5px;background:var(--panel);border:1px solid var(--border)}
      .mt5-tr-row button{border:1px solid var(--border);background:var(--bg);color:var(--text);border-radius:4px;padding:2px 5px;font-size:10px;cursor:pointer}
      @media(max-width:900px){
        #btnMt5Trade,#btnChallenge{display:none!important}
        #btt2Mt5Bar{left:8px;right:8px;width:auto;top:auto;bottom:54px}
      }
    `;
    document.head.appendChild(st);
  }

  function renderTradeBar() {
    if (IS_SUBPANE) return;
    let bar = document.getElementById('btt2Mt5Bar');
    if (!uiState.panelOpen) {
      if (bar) bar.hidden = true;
      return;
    }
    ensureMt5Styles();
    if (!bar) {
      bar = document.createElement('section');
      bar.id = 'btt2Mt5Bar';
      bar.className = 'btt2-ui';
      bar.setAttribute('aria-label', 'MT5 Order Execution');
      document.body.appendChild(bar);
    }
    bar.hidden = false;

    const fpAct = activeAccount('fundingpips');
    const normAct = activeAccount('normal');
    const act = activeAccount();
    const ctx = activeContextSymbolAndBar();
    const sp = root.BTT2Instruments?.specFor(ctx.symbol);
    const prec = sp?.precision ?? 2;
    const pxStr = Number.isFinite(ctx.currentPrice) ? ctx.currentPrice.toFixed(prec) : '—';
    const met = act ? accountMetrics(act) : null;

    let statusLine = 'No active account — click Dashboard to start';
    if (act && act.mode === 'fundingpips') {
      const phLbl = act.phase === 3 ? 'MASTER' : `Phase ${act.phase}`;
      statusLine = `FP $5K ${phLbl} · Eq ${money(met.equity)} · Daily left ${money(met.dailyRoom)}`;
    } else if (act && act.mode === 'normal') {
      statusLine = `Normal · Eq ${money(met.equity)}`;
    }

    const activeTrades = act ? act.trades.filter(t => t.status === 'open' || t.status === 'pending') : [];

    const curMinLot = sp?.minLot || 0.01;
    const curStep = sp?.lotStep || 0.01;
    const curLot = getLotForSymbol(ctx.symbol);

    bar.innerHTML = `
      <div class="mt5-head" id="mt5DragHead">
        <strong>MT5 · ${esc(ctx.symbol)}</strong>
        ${fpAct ? `<button type="button" id="mt5PickFp" class="${act?.mode === 'fundingpips' ? 'mt5-chip on' : ''}">FP $5K</button>` : ''}
        ${normAct ? `<button type="button" id="mt5PickNorm" class="${act?.mode === 'normal' ? 'mt5-chip on' : ''}">$${normAct.startBalance}</button>` : ''}
        <button type="button" id="mt5DashBtn" title="FundingPips / Normal Accounts">🏆</button>
        <button type="button" id="mt5HideBtn" title="Hide panel">✕</button>
      </div>
      <div class="mt5-body">
        <div class="mt5-row">
          <button type="button" class="mt5-chip ${uiState.orderMode !== 'pending' ? 'on' : ''}" data-mt5-ord="market">Market</button>
          <button type="button" class="mt5-chip ${uiState.orderMode === 'pending' ? 'on' : ''}" data-mt5-ord="pending">Pending (Move Entry)</button>
        </div>
        <div class="mt5-bs-row">
          <button type="button" class="mt5-sell" id="mt5SellBtn"><span>${uiState.orderMode === 'pending' ? 'SELL PENDING' : 'SELL'}</span><small>${pxStr}</small></button>
          <div class="mt5-lot-box">
            <span style="font-size:9px;color:var(--text-dim)">${uiState.sizingMode === 'risk' ? 'RISK $' : `LOT (${fmtLot(curMinLot, sp)} min)`}</span>
            <div class="mt5-lot-step">
              <button type="button" id="mt5DecBtn">−</button>
              <input type="number" id="mt5SizeInp" step="${uiState.sizingMode === 'risk' ? '0.5' : curStep}" min="${uiState.sizingMode === 'risk' ? '0.5' : curMinLot}" value="${uiState.sizingMode === 'risk' ? uiState.riskUsd : curLot}">
              <button type="button" id="mt5IncBtn">+</button>
            </div>
          </div>
          <button type="button" class="mt5-buy" id="mt5BuyBtn"><span>${uiState.orderMode === 'pending' ? 'BUY PENDING' : 'BUY'}</span><small>${pxStr}</small></button>
        </div>
        <div class="mt5-row">
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'lot' && Math.abs(curLot - curMinLot) < 1e-6 ? 'on' : ''}" data-mt5-lot="${curMinLot}">${fmtLot(curMinLot, sp)} Lot</button>
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'risk' && uiState.riskUsd === 1 ? 'on' : ''}" data-mt5-risk="1">Risk $1</button>
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'risk' && uiState.riskUsd === 2 ? 'on' : ''}" data-mt5-risk="2">Risk $2</button>
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'risk' && uiState.riskUsd === 3 ? 'on' : ''}" data-mt5-risk="3">Risk $3</button>
        </div>
        <div class="mt5-sltp">
          <label>SL (${sp?.unit || 'pips'})<input type="number" id="mt5SlPipsInp" placeholder="Drag on chart" value="${esc(uiState.slPips)}"></label>
          <label>TP (${sp?.unit || 'pips'})<input type="number" id="mt5TpPipsInp" placeholder="Drag on chart" value="${esc(uiState.tpPips)}"></label>
        </div>
        ${uiState.orderMode === 'pending' ? `<div class="mt5-sltp" style="grid-template-columns:1fr"><label>Entry Price (optional — or drag ENTRY line)<input type="number" step="any" id="mt5PendEntryInp" placeholder="Auto offset near ${pxStr}" value="${esc(uiState.pendingEntry)}"></label></div>` : ''}
        <div class="mt5-stats"><span>${esc(statusLine)}</span></div>
        ${activeTrades.length ? `<div class="mt5-tr-list">${activeTrades.map(tr => {
          if (tr.status === 'pending') {
            return `<div class="mt5-tr-row">
              <span style="flex:1"><strong>${esc(tr.symbol)}</strong> <span style="color:#f59e0b">PEND ${tr.side === 'short' ? 'SELL' : 'BUY'}</span> ${fmtLot(tr.lot, symSpec(tr.symbol))} @ ${tr.entry}</span>
              <button type="button" data-mt5-fill="${esc(tr.id)}">Fill</button>
              <button type="button" data-mt5-cancel="${esc(tr.id)}">Cancel</button>
            </div>`;
          }
          const lp = latestPriceForSymbol(tr.symbol).price ?? tr.entry;
          const pnl = tradePriceMoveUsd(tr, lp);
          const col = pnl >= 0 ? '#089981' : '#f23645';
          return `<div class="mt5-tr-row">
            <span style="flex:1"><strong>${esc(tr.symbol)}</strong> ${tr.side === 'short' ? 'SELL' : 'BUY'} ${fmtLot(tr.lot, symSpec(tr.symbol))}</span>
            <strong style="color:${col}">${signedMoney(pnl)}</strong>
            <button type="button" data-mt5-be="${esc(tr.id)}" title="Move SL to Entry">BE</button>
            <button type="button" data-mt5-close="${esc(tr.id)}">Close</button>
          </div>`;
        }).join('')}</div>` : ''}
      </div>`;

    // Drag bar on PC
    let barDrag = null;
    const head = bar.querySelector('#mt5DragHead');
    head.onpointerdown = (e) => {
      if (e.target.closest('button')) return;
      const r = bar.getBoundingClientRect();
      barDrag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      head.setPointerCapture(e.pointerId);
    };
    head.onpointermove = (e) => {
      if (!barDrag) return;
      bar.style.left = Math.max(4, Math.min(window.innerWidth - bar.offsetWidth - 4, e.clientX - barDrag.dx)) + 'px';
      bar.style.top = Math.max(4, Math.min(window.innerHeight - bar.offsetHeight - 4, e.clientY - barDrag.dy)) + 'px';
      bar.style.bottom = 'auto';
      bar.style.right = 'auto';
    };
    head.onpointerup = () => { barDrag = null; };

    bar.querySelector('#mt5HideBtn').onclick = () => { uiState.panelOpen = false; renderTradeBar(); };
    bar.querySelector('#mt5DashBtn').onclick = () => openDashboardModal();
    if (bar.querySelector('#mt5PickFp')) bar.querySelector('#mt5PickFp').onclick = () => { uiState.preferredMode = 'fundingpips'; saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.(); };
    if (bar.querySelector('#mt5PickNorm')) bar.querySelector('#mt5PickNorm').onclick = () => { uiState.preferredMode = 'normal'; saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.(); };

    const sizeInp = bar.querySelector('#mt5SizeInp');
    sizeInp.onchange = () => {
      if (uiState.sizingMode === 'risk') uiState.riskUsd = Math.max(0.1, Number(sizeInp.value) || 1);
      else setLotForSymbol(ctx.symbol, sizeInp.value);
      saveUiPrefs();
      renderTradeBar();
      root.Renderer?.render?.();
    };
    bar.querySelector('#mt5DecBtn').onclick = () => {
      if (uiState.sizingMode === 'risk') uiState.riskUsd = Math.max(0.5, Number((uiState.riskUsd - 0.5).toFixed(2)));
      else setLotForSymbol(ctx.symbol, getLotForSymbol(ctx.symbol) - curStep);
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    };
    bar.querySelector('#mt5IncBtn').onclick = () => {
      if (uiState.sizingMode === 'risk') uiState.riskUsd = Number((uiState.riskUsd + 0.5).toFixed(2));
      else setLotForSymbol(ctx.symbol, getLotForSymbol(ctx.symbol) + curStep);
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    };

    bar.querySelectorAll('[data-mt5-lot]').forEach(b => b.onclick = () => {
      uiState.sizingMode = 'lot'; setLotForSymbol(ctx.symbol, Number(b.dataset.mt5Lot));
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    });
    bar.querySelectorAll('[data-mt5-risk]').forEach(b => b.onclick = () => {
      uiState.sizingMode = 'risk'; uiState.riskUsd = Number(b.dataset.mt5Risk);
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    });

    bar.querySelectorAll('[data-mt5-ord]').forEach(b => b.onclick = () => {
      uiState.orderMode = b.dataset.mt5Ord;
      saveUiPrefs(); renderTradeBar();
    });
    if (bar.querySelector('#mt5PendEntryInp')) {
      bar.querySelector('#mt5PendEntryInp').onchange = (e) => { uiState.pendingEntry = e.target.value; saveUiPrefs(); };
    }
    bar.querySelector('#mt5SlPipsInp').onchange = (e) => { uiState.slPips = e.target.value; saveUiPrefs(); };
    bar.querySelector('#mt5TpPipsInp').onchange = (e) => { uiState.tpPips = e.target.value; saveUiPrefs(); };

    const execOrder = (side) => {
      try {
        placeMarketOrder({ side });
      } catch (err) {
        try { root.BTT2UI?.toast?.(err.message); } catch (_) {}
      }
    };
    bar.querySelector('#mt5SellBtn').onclick = () => execOrder('short');
    bar.querySelector('#mt5BuyBtn').onclick = () => execOrder('long');
    bar.querySelectorAll('[data-mt5-fill]').forEach(b => b.onclick = () => fillPendingNow(b.dataset.mt5Fill));
    bar.querySelectorAll('[data-mt5-cancel]').forEach(b => b.onclick = () => cancelPendingOrder(b.dataset.mt5Cancel));
    bar.querySelectorAll('[data-mt5-close]').forEach(b => b.onclick = () => closeTradeManually(b.dataset.mt5Close));
    bar.querySelectorAll('[data-mt5-be]').forEach(b => b.onclick = () => {
      const tr = activeTrades.find(t => t.id === b.dataset.mt5Be && t.status === 'open');
      if (tr) {
        const st = loadStore();
        for (const a of st.accounts) {
          const found = a.trades.find(t => t.id === tr.id && t.status === 'open');
          if (found) found.sl = found.entry;
        }
        saveStore(st);
      }
    });
  }

  function toggleTradeBar(force) {
    uiState.panelOpen = force !== undefined ? !!force : !uiState.panelOpen;
    renderTradeBar();
  }

  // =========================================================================
  //  CHALLENGE & ACCOUNT DASHBOARD (FUNDINGPIPS $5K + NORMAL $10 / $5)
  // =========================================================================
  function openTakeTradeDialog(shape) {
    if (!shape || !['long', 'short'].includes(shape.type)) return;
    const act = activeAccount();
    if (!act) {
      openDashboardModal(shape);
      return;
    }
    const sym = root.BTT2Instruments?.cleanSymbol(shape.symbol || (root.BTT2_APP || root.app)?.symbol || '') || String((root.BTT2_APP || root.app)?.symbol || '');
    const sp = symSpec(sym);
    const dMin = sp.minLot || 0.01;
    const dStep = sp.lotStep || 0.01;
    const initialLot = getLotForSymbol(sym);
    const dblLot = roundLotFor(dMin * 2, sp);

    const shade = document.createElement('div');
    shade.className = 'dialog-shade btt2-ui';
    let mode = uiState.sizingMode || 'lot';
    shade.innerHTML = `<div class="btt-dialog" role="dialog" aria-label="Execute Setup in MT5" style="max-width:440px">
      <div class="dialog-header"><h2>Execute ${esc(sym)} (${shape.type.toUpperCase()})</h2><button type="button" id="chgCloseX">×</button></div>
      <div class="dialog-content">
        <div class="dialog-summary">
          Account: <strong>${esc(act.planName)}</strong> · Balance: <strong>${money(act.currentBalance)}</strong>
          ${sp?.assetClass === 'synthetic' ? `<br><small>Deriv MT5 min lot: <strong>${fmtLot(dMin, sp)}</strong> (step ${dStep})</small>` : ''}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">
          <button type="button" class="template-chip" data-lot="${dMin}">Lot ${fmtLot(dMin, sp)}</button>
          <button type="button" class="template-chip" data-lot="${dblLot}">Lot ${fmtLot(dblLot, sp)}</button>
          <button type="button" class="template-chip" data-risk="1">Risk $1</button>
          <button type="button" class="template-chip" data-risk="2">Risk $2</button>
          <button type="button" class="template-chip" data-risk="3">Risk $3</button>
          <button type="button" class="template-chip" data-risk="25">Risk $25 (0.5%)</button>
          <button type="button" class="template-chip" data-risk="50">Risk $50 (1%)</button>
        </div>
        <label>Lot Size<input type="number" id="chgLotInp" step="${dStep}" min="${dMin}" value="${initialLot}"></label>
        <label>Or Risk ($ USD)<input type="number" id="chgRiskInp" step="0.5" min="0.1" value="${uiState.riskUsd || 1}"></label>
        <div class="dialog-summary" id="chgPreviewBox">Calculating…</div>
      </div>
      <div class="dialog-error" id="chgErr"></div>
      <div class="dialog-footer">
        <button type="button" id="chgCancelBtn">Cancel</button>
        <div class="spacer"></div>
        <button type="button" class="primary" id="chgConfirmBtn">${shape.type === 'short' ? 'SELL' : 'BUY'} Now</button>
      </div>
    </div>`;
    document.body.appendChild(shade);

    const riskInp = shade.querySelector('#chgRiskInp');
    const lotInp = shade.querySelector('#chgLotInp');
    const prevBox = shade.querySelector('#chgPreviewBox');
    const errBox = shade.querySelector('#chgErr');

    const refreshPreview = () => {
      const calc = root.BTT2Instruments?.calcPosition(
        sym, shape.entry, shape.sl, shape.tp, shape.type,
        mode === 'lot' ? { lot: Number(lotInp.value) } : { riskUsd: Number(riskInp.value) }
      );
      if (!calc) return;
      if (mode === 'risk') lotInp.value = calc.lot;
      else riskInp.value = Number(calc.riskUsd.toFixed(2));
      prevBox.innerHTML =
        `Lot: <strong>${calc.lot}</strong> (${calc.riskTicks} ticks) · SL: <strong>${calc.riskPips.toFixed(1)} ${calc.spec.unit}</strong> (<strong>-${money(calc.riskUsd)}</strong>)<br>`
        + `TP: <strong>${calc.rewardPips.toFixed(1)} ${calc.spec.unit}</strong> (<strong>+${money(calc.rewardUsd)}</strong>) · R/R: <strong>${calc.rr ? calc.rr.toFixed(2) : '—'}</strong> · Margin: <strong>${money(calc.marginUsd)}</strong>`;
    };
    refreshPreview();

    shade.querySelectorAll('[data-risk]').forEach(b => b.onclick = () => { mode = 'risk'; riskInp.value = b.dataset.risk; refreshPreview(); });
    shade.querySelectorAll('[data-lot]').forEach(b => b.onclick = () => { mode = 'lot'; lotInp.value = b.dataset.lot; refreshPreview(); });
    riskInp.oninput = () => { mode = 'risk'; refreshPreview(); };
    lotInp.oninput = () => { mode = 'lot'; refreshPreview(); };

    const close = () => shade.remove();
    shade.querySelector('#chgCloseX').onclick = close;
    shade.querySelector('#chgCancelBtn').onclick = close;
    shade.querySelector('#chgConfirmBtn').onclick = () => {
      try {
        uiState.sizingMode = mode;
        setLotForSymbol(sym, lotInp.value);
        uiState.riskUsd = Math.max(0.1, Number(riskInp.value) || 1);
        saveUiPrefs();
        enterTrade(shape, { lot: Number(lotInp.value) });
        close();
      } catch (e) {
        errBox.textContent = e.message;
      }
    };
  }

  function renderTradesLedger(acct) {
    const trades = acct?.trades || [];
    if (!trades.length) {
      return '<div style="font-size:11px;color:var(--text-dim);padding:6px 0">No trades taken yet on this account. Open BUY or SELL on any pair to start building history.</div>';
    }
    let html = `<div style="max-height:210px;overflow-y:auto;border:1px solid var(--border);border-radius:6px;margin-top:6px">
      <div style="display:grid;grid-template-columns:28px 1fr auto auto;gap:6px;padding:5px 8px;font-size:10px;font-weight:700;color:var(--text-dim);border-bottom:1px solid var(--border);background:var(--panel)">
        <span>#</span><span>Pair · Side · Lot</span><span>P&amp;L</span><span>Balance</span>
      </div>`;
    let runBal = acct.startBalance;
    const rows = trades.map((tr, i) => {
      const sp = root.BTT2Instruments?.specFor(tr.symbol);
      const prec = sp?.precision ?? 2;
      const sideLabel = tr.side === 'short' ? 'SELL' : 'BUY';
      let pnlVal = tr.pnlUsd;
      let statusBadge = tr.status === 'win' ? 'WIN' : tr.status === 'loss' ? 'LOSS' : tr.status.toUpperCase();
      if (tr.status === 'open') {
        const lp = latestPriceForSymbol(tr.symbol).price ?? tr.entry;
        pnlVal = Number(tradePriceMoveUsd(tr, lp).toFixed(2));
      } else if (tr.status === 'pending') {
        pnlVal = null;
      } else if (tr.balanceAfter != null) {
        runBal = tr.balanceAfter;
      } else {
        runBal = Number((runBal + (Number(pnlVal) || 0)).toFixed(2));
      }
      const pnlCol = tr.status === 'pending' ? '#f59e0b' : (pnlVal >= 0 ? '#089981' : '#f23645');
      const pxMeta = tr.exitPrice != null
        ? `${Number(tr.entry).toFixed(prec)} → ${Number(tr.exitPrice).toFixed(prec)}`
        : `@ ${Number(tr.entry).toFixed(prec)}`;
      const balText = tr.status === 'pending' ? 'Pending' : tr.status === 'open' ? 'Open' : money(tr.balanceAfter ?? runBal);
      return `<div style="display:grid;grid-template-columns:28px 1fr auto auto;gap:6px;align-items:center;padding:6px 8px;font-size:11px;border-bottom:1px solid var(--border)">
        <span style="color:var(--text-dim);font-weight:700">#${i + 1}</span>
        <div>
          <div><strong>${esc(tr.symbol)}</strong> · ${sideLabel} ${fmtLot(tr.lot, sp)} <span style="font-size:10px;color:${pnlCol};font-weight:700">${statusBadge}</span></div>
          <div style="font-size:10px;color:var(--text-dim)">${pxMeta}</div>
        </div>
        <strong style="color:${pnlCol};font-variant-numeric:tabular-nums">${pnlVal == null ? '—' : signedMoney(pnlVal)}</strong>
        <span style="font-size:10px;color:var(--text-dim);font-variant-numeric:tabular-nums">${balText}</span>
      </div>`;
    });
    html += rows.reverse().join('') + '</div>';
    return html;
  }

  function openDashboardModal(pendingShape) {
    syncOpenTrades();
    const shade = document.createElement('div');
    shade.className = 'dialog-shade btt2-ui';
    document.body.appendChild(shade);
    let activeTab = uiState.preferredMode || 'fundingpips'; // 'fundingpips' | 'normal'
    const expandedPast = new Set();

    const render = () => {
      const fpAll = allAccounts('fundingpips').slice().reverse();
      const fpAct = fpAll.find(a => a.status === 'active') || null;
      const normAll = allAccounts('normal').slice().reverse();
      const normAct = normAll.find(a => a.status === 'active') || null;

      let bodyHtml = '';
      if (activeTab === 'fundingpips') {
        if (fpAct) {
          const m = accountMetrics(fpAct);
          const phaseTitle = fpAct.phase === 1 ? 'Phase 1 · Student (+8% Target)' : fpAct.phase === 2 ? 'Phase 2 · Practitioner (+5% Target)' : 'Master · Funded Account (80% Split)';
          const progPct = fpAct.phase === 3 ? 100 : Math.max(0, Math.min(100, Math.round(((m.equity - fpAct.maxLossFloor) / ((fpAct.phase === 1 ? fpAct.phase1Target : fpAct.phase2Target) - fpAct.maxLossFloor)) * 100)));
          const daysCount = (fpAct.tradingDays || []).length;
          bodyHtml += `
            <div class="dialog-summary" style="margin-bottom:10px">
              <strong>FundingPips #${fpAct.number} · ${phaseTitle}</strong><br>
              Balance: <strong style="font-size:15px">${money(fpAct.currentBalance)}</strong> · Live Equity: <strong style="color:${m.floating >= 0 ? '#089981' : '#f23645'}">${money(m.equity)}</strong><br>
              ${fpAct.phase < 3 ? `Target: <strong>${money(m.target)}</strong> (${money(m.profitNeeded)} left) · Min Days: <strong>${daysCount}/${fpAct.minTradingDays}</strong>` : `Total Payouts Earned: <strong style="color:#089981">${money(fpAct.totalPayoutsUsd || 0)}</strong> (${fpAct.payoutCount || fpAct.payouts?.length || 0}× 80%)`}<br>
              <strong>Daily Loss (${fpAct.dailyLossPct}%):</strong> Floor <strong>${money(m.dailyFloor)}</strong> · Room Left: <strong style="color:${m.dailyRoom > 50 ? '#089981' : '#f23645'}">${money(m.dailyRoom)}</strong><br>
              <strong>Static Max Loss (10%):</strong> Floor <strong>${money(m.maxFloor)}</strong> · Room Left: <strong>${money(m.maxRoom)}</strong>
              <div style="height:7px;border-radius:4px;background:var(--border);overflow:hidden;margin-top:7px"><div style="height:100%;width:${progPct}%;background:#2962ff"></div></div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
              <button type="button" class="primary" id="dashOpenMt5">⚡ Open MT5 Buy/Sell Panel</button>
              ${fpAct.phase === 3 && (fpAct.currentBalance - fpAct.startBalance >= 50) ? `<button type="button" class="template-chip" id="dashReqPayout">💸 Request 80% Payout (${money((fpAct.currentBalance - fpAct.startBalance) * 0.8)})</button>` : ''}
              ${fpAct.phase === 3 ? `<button type="button" class="template-chip" id="dashRetireMaster">Archive Master & Start New</button>` : ''}
            </div>
            <h3 style="margin:10px 0 4px">Trade History (${fpAct.trades.length})</h3>
            ${renderTradesLedger(fpAct)}
            <small style="display:block;margin-top:6px">Locked Challenge: No delete allowed. Phase 1 (+8%) & Phase 2 (+5%) run on exact FundingPips rules until passed or blown.</small>`;
        } else {
          bodyHtml += `
            <div class="dialog-summary" style="margin-bottom:10px">
              <strong>FundingPips $5,000 · 2-Step Standard Rules</strong><br>
              • Phase 1 (Student): <strong>+8% ($5,400)</strong> · Static Max Loss <strong>10% ($4,500)</strong><br>
              • Phase 2 (Practitioner): <strong>+5% ($5,250)</strong> · Static Max Loss <strong>10% ($4,500)</strong><br>
              • Funded Master: <strong>80% Payout Split</strong> (min 1% = $50) · Resets Daily Loss at <strong>00:00 UTC+3</strong><br>
              • Leverage: FX 1:100 · Metals 1:30 · Oil 1:10 · Crypto 1:2
            </div>
            <label>Daily Loss Rule Option
              <select id="fpDailyOpt">
                <option value="5">5% Daily Loss (-$250) · 3 Min Trading Days (Standard)</option>
                <option value="3">3% Daily Loss (-$150) · 0 Min Trading Days</option>
              </select>
            </label>
            <button type="button" class="primary" id="btnStartFp" style="margin-top:8px">Start FundingPips $5,000 Challenge #${fpAll.length + 1}</button>`;
        }
        const fpHist = fpAll.filter(a => a.status !== 'active');
        if (fpHist.length) {
          bodyHtml += `<h3>Locked FundingPips History (${fpHist.length})</h3>`;
          for (const a of fpHist) {
            const isExp = expandedPast.has(a.id);
            const badge = a.status === 'passed' ? `<strong style="color:#089981">MASTER PASSED · Payouts ${money(a.totalPayoutsUsd || 0)}</strong>` : `<strong style="color:#f23645">FAILED Phase ${a.phase}</strong>`;
            bodyHtml += `<div class="dialog-summary" style="margin-bottom:6px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <span>#${a.number} (${a.dailyLossPct}% DL) · ${a.trades.length} trades</span>
                <span>${badge} <button type="button" class="template-chip" data-expand-acct="${esc(a.id)}" style="margin-left:6px;padding:2px 7px;font-size:10px">${isExp ? 'Hide ▲' : 'Trades ▾'}</button></span>
              </div>
              ${isExp ? renderTradesLedger(a) : ''}
            </div>`;
          }
        }
      } else {
        if (normAct) {
          const m = accountMetrics(normAct);
          bodyHtml += `
            <div class="dialog-summary" style="margin-bottom:10px">
              <strong>Normal Practice #${normAct.number}</strong> · Start: <strong>${money(normAct.startBalance)}</strong>${normAct.targetBalance ? ` → Goal: <strong>${money(normAct.targetBalance)}</strong>` : ''}<br>
              Balance: <strong style="font-size:15px">${money(normAct.currentBalance)}</strong> · Equity: <strong style="color:${m.floating >= 0 ? '#089981' : '#f23645'}">${money(m.equity)}</strong><br>
              <small>Normal live-style rules: trade with 0.01 lot or $1–$3 risk freely (no prop daily drawdown limit; blows at $0.00).</small>
            </div>
            <button type="button" class="primary" id="dashOpenMt5" style="margin-bottom:10px">⚡ Open MT5 Buy/Sell Panel</button>
            <h3 style="margin:6px 0 4px">Trade History (${normAct.trades.length})</h3>
            ${renderTradesLedger(normAct)}`;
        } else {
          bodyHtml += `
            <div class="dialog-summary" style="margin-bottom:10px">Start a Normal Practice Account ($10, $5, or custom). Ideal for practicing 0.01 lots & $1–$3 risk freely without prop daily rules.</div>
            <label>Starting Balance ($)<input type="number" id="normStart" value="10" min="1" max="10000" step="1"></label>
            <label>Optional Goal ($ — leave blank for open practice)<input type="number" id="normTarget" value="50" min="0" step="1"></label>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 10px">
              <button type="button" class="template-chip" data-norm="10,50">$10 → $50</button>
              <button type="button" class="template-chip" data-norm="5,25">$5 → $25</button>
              <button type="button" class="template-chip" data-norm="10,0">$10 Open Practice</button>
            </div>
            <button type="button" class="primary" id="btnStartNorm">Start Normal Account #${normAll.length + 1}</button>`;
        }
        const normHist = normAll.filter(a => a.status !== 'active');
        if (normHist.length) {
          bodyHtml += `<h3>Normal Account History (${normHist.length})</h3>`;
          for (const a of normHist) {
            const isExp = expandedPast.has(a.id);
            const badge = a.status === 'passed' ? '<strong style="color:#089981">TARGET HIT ✓</strong>' : '<strong style="color:#f23645">BLOWN ✕</strong>';
            bodyHtml += `<div class="dialog-summary" style="margin-bottom:6px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <span>#${a.number} (${money(a.startBalance)}) · ${a.trades.length} trades</span>
                <span>${badge} (${money(a.currentBalance)}) <button type="button" class="template-chip" data-expand-acct="${esc(a.id)}" style="margin-left:6px;padding:2px 7px;font-size:10px">${isExp ? 'Hide ▲' : 'Trades ▾'}</button></span>
              </div>
              ${isExp ? renderTradesLedger(a) : ''}
            </div>`;
          }
        }
      }

      if (pendingShape && ['long', 'short'].includes(pendingShape.type)) {
        bodyHtml += `<div style="margin-top:10px"><button type="button" class="primary" id="dashTakeShape">Enter Selected ${pendingShape.type.toUpperCase()} Into Active Account</button></div>`;
      }

      shade.innerHTML = `<div class="btt-dialog" role="dialog" aria-label="FundingPips & Practice Accounts" style="max-width:480px">
        <div class="dialog-header"><h2>Trading Challenge & Accounts</h2><button type="button" id="chgDashCloseX">×</button></div>
        <div class="dialog-tabs" role="tablist">
          <button type="button" role="tab" class="${activeTab === 'fundingpips' ? 'active' : ''}" data-tab="fundingpips">FundingPips $5K (2-Step)</button>
          <button type="button" role="tab" class="${activeTab === 'normal' ? 'active' : ''}" data-tab="normal">Normal Account ($10 / $5)</button>
        </div>
        <div class="dialog-content">${bodyHtml}</div>
        <div class="dialog-error" id="chgDashErr"></div>
        <div class="dialog-footer"><div class="spacer"></div><button type="button" class="primary" id="chgDashDone">Done</button></div>
      </div>`;

      shade.querySelector('#chgDashCloseX').onclick = () => shade.remove();
      shade.querySelector('#chgDashDone').onclick = () => shade.remove();
      shade.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => {
        activeTab = t.dataset.tab;
        uiState.preferredMode = activeTab;
        saveUiPrefs();
        render();
      });
      shade.querySelector('#dashOpenMt5')?.addEventListener('click', () => {
        uiState.preferredMode = activeTab;
        shade.remove();
        toggleTradeBar(true);
      });
      shade.querySelector('#btnStartFp')?.addEventListener('click', () => {
        try {
          createFundingPipsAccount({ dailyLossPct: Number(shade.querySelector('#fpDailyOpt')?.value || 5) });
          uiState.preferredMode = 'fundingpips';
          uiState.panelOpen = true;
          render();
        } catch (e) { shade.querySelector('#chgDashErr').textContent = e.message; }
      });
      shade.querySelectorAll('[data-norm]').forEach(b => b.onclick = () => {
        const [s, t] = b.dataset.norm.split(',');
        shade.querySelector('#normStart').value = s;
        shade.querySelector('#normTarget').value = t;
      });
      shade.querySelector('#btnStartNorm')?.addEventListener('click', () => {
        try {
          createNormalAccount({
            startBalance: Number(shade.querySelector('#normStart').value),
            targetBalance: Number(shade.querySelector('#normTarget').value)
          });
          uiState.preferredMode = 'normal';
          uiState.panelOpen = true;
          render();
        } catch (e) { shade.querySelector('#chgDashErr').textContent = e.message; }
      });
      shade.querySelector('#dashReqPayout')?.addEventListener('click', () => {
        try { requestMasterPayout(); render(); } catch (e) { shade.querySelector('#chgDashErr').textContent = e.message; }
      });
      shade.querySelector('#dashRetireMaster')?.addEventListener('click', () => {
        try { retireMasterAccount(); render(); } catch (e) { shade.querySelector('#chgDashErr').textContent = e.message; }
      });
      shade.querySelectorAll('[data-expand-acct]').forEach(b => b.onclick = () => {
        const id = b.dataset.expandAcct;
        if (expandedPast.has(id)) expandedPast.delete(id); else expandedPast.add(id);
        render();
      });
      shade.querySelector('#dashTakeShape')?.addEventListener('click', () => { shade.remove(); openTakeTradeDialog(pendingShape); });
    };
    render();
  }

  function updateTopButton() {
    const chBtn = document.getElementById('btnChallenge');
    const mt5Btn = document.getElementById('btnMt5Trade');
    const act = activeAccount();
    if (chBtn) {
      if (act && act.mode === 'fundingpips') {
        const eq = act.currentBalance + accountFloatingUsd(act);
        chBtn.textContent = `FP${act.phase} $${Math.round(eq).toLocaleString()}`;
        chBtn.style.background = eq >= act.startBalance ? 'rgba(8,153,129,0.16)' : 'rgba(242,54,69,0.16)';
        chBtn.style.color = eq >= act.startBalance ? '#089981' : '#f23645';
      } else if (act) {
        chBtn.textContent = money(act.currentBalance);
        chBtn.style.background = 'rgba(41,98,255,0.14)';
        chBtn.style.color = 'var(--accent,#2962ff)';
      } else {
        chBtn.textContent = '🏆';
        chBtn.style.background = '';
        chBtn.style.color = '';
      }
      chBtn.title = 'FundingPips $5K Challenge & Normal $10/$5 Accounts';
    }
    if (mt5Btn) {
      mt5Btn.classList.toggle('active', !!uiState.panelOpen);
      mt5Btn.style.background = uiState.panelOpen ? 'var(--accent,#2962ff)' : '';
      mt5Btn.style.color = uiState.panelOpen ? '#fff' : '';
    }
  }

  function mountUI() {
    if (IS_SUBPANE) return;
    ensureMt5Styles();
    const haksBtn = document.getElementById('btnHaksAnalysis');
    if (haksBtn && !document.getElementById('btnChallenge')) {
      const mt5Btn = document.createElement('button');
      mt5Btn.id = 'btnMt5Trade';
      mt5Btn.type = 'button';
      mt5Btn.className = 'top-action';
      mt5Btn.textContent = 'Trade';
      mt5Btn.title = 'Show / Hide MT5 Buy & Sell Execution Panel';
      mt5Btn.onclick = () => toggleTradeBar();

      const btn = document.createElement('button');
      btn.id = 'btnChallenge';
      btn.type = 'button';
      btn.className = 'top-action';
      btn.style.cssText = 'font-weight:700;white-space:nowrap;flex-shrink:0';
      btn.onclick = () => openDashboardModal();

      haksBtn.before(mt5Btn, btn);
      updateTopButton();
    }
    setInterval(syncOpenTrades, 1000);
  }

  root.BTT2Challenge = {
    loadStore, activeAccount, allAccounts, accountMetrics,
    createFundingPipsAccount, createNormalAccount,
    placeMarketOrder, enterTrade, updateTradeLevels, fillPendingNow, cancelPendingOrder, closeTradeManually,
    requestMasterPayout, retireMasterAccount, syncOpenTrades,
    tradeSizingDefaults, toggleTradeBar, refreshBar: renderTradeBar, openTakeTradeDialog, openDashboardModal,
    drawChartTrades, handleChartPointer, updateTopButton
  };

  if (syncChan) {
    syncChan.addEventListener('message', (ev) => {
      const d = ev?.data;
      if (!d || d.paneId === (root.BTT2_PANE_ID || 1)) return;
      if (d.type === 'trades-updated') {
        updateTopButton();
        renderTradeBar();
        try { root.Renderer?.render?.(); } catch (_) {}
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(mountUI, 300));
    else setTimeout(mountUI, 300);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
