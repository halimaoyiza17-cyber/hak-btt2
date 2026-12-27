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
    sizingMode: 'lot', // 'lot' | 'risk'
    lot: 0.01,
    riskUsd: 1,
    slPips: '',
    tpPips: '',
    preferredMode: 'fundingpips' // 'fundingpips' | 'normal'
  };
  try {
    const p = JSON.parse(localStorage.getItem(PANEL_PREF_KEY) || 'null');
    if (p && typeof p === 'object') {
      uiState = { ...uiState, ...p, panelOpen: false }; // Keep panel hidden on startup until user activates
    }
  } catch (_) {}
  const saveUiPrefs = () => {
    try { localStorage.setItem(PANEL_PREF_KEY, JSON.stringify({ ...uiState, panelOpen: false })); } catch (_) {}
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

  function latestPriceForSymbol(sym) {
    const cur = activeContextSymbolAndBar();
    if (cur.symbol === sym && Number.isFinite(cur.currentPrice)) return { price: cur.currentPrice, bar: cur.lastBar, time: cur.refTime };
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

    // Phase advancement only cleanly completes when target hit and no active open breach risk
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

  /** Place a live MT5 Market Order (BUY or SELL) cleanly from current candle or explicit Entry/SL/TP. */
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
    const entry = Number.isFinite(opts?.entry) ? opts.entry : ctx.currentPrice;
    if (!Number.isFinite(entry)) throw new Error('Chart price not ready.');
    const side = opts?.side === 'short' ? 'short' : 'long';
    const dir = side === 'short' ? -1 : 1;

    const sp = root.BTT2Instruments?.specFor(sym);
    let sl = Number.isFinite(opts?.sl) ? opts.sl : null;
    let tp = Number.isFinite(opts?.tp) ? opts.tp : null;
    if (sl == null && Number(uiState.slPips) > 0 && sp) {
      sl = Number((entry - dir * Number(uiState.slPips) * sp.pipSize).toFixed(sp.precision));
    }
    if (tp == null && Number(uiState.tpPips) > 0 && sp) {
      tp = Number((entry + dir * Number(uiState.tpPips) * sp.pipSize).toFixed(sp.precision));
    }

    const calcOpts = uiState.sizingMode === 'risk' && sl != null
      ? { riskUsd: Math.max(0.1, Number(uiState.riskUsd) || 1) }
      : { lot: Math.max(0.01, Number(opts?.lot ?? uiState.lot) || 0.01) };
    const calc = root.BTT2Instruments?.calcPosition(sym, entry, sl, tp, side, calcOpts, ctx.refTime);
    const lot = calc?.lot || 0.01;

    // Official FundingPips margin check on $5K account
    const neededMargin = calc?.marginUsd || 0;
    const usedMargin = acct.trades.filter(t => t.status === 'open').reduce((s, t) => s + (t.marginUsd || 0), 0);
    const eq = acct.currentBalance + accountFloatingUsd(acct);
    if (acct.mode === 'fundingpips' && usedMargin + neededMargin > eq) {
      throw new Error(`Insufficient FundingPips free margin (${sym} 1:${sp?.leverage || 100} requires ${money(neededMargin)}, free ${money(eq - usedMargin)}). Reduce lot size.`);
    }

    ensureDailyAnchor(acct, ctx.refTime);
    if (acct.mode === 'fundingpips') {
      const dk = utcPlus3DayKey(ctx.refTime);
      if (!acct.tradingDays.includes(dk)) acct.tradingDays.push(dk);
    }

    const trade = {
      id: 'mt5_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      shapeId: opts?.shapeId || null,
      symbol: sym,
      side,
      entry,
      sl,
      tp,
      lot,
      usdPerPricePerLot: calc.usdPerPricePerLot,
      marginUsd: Number(neededMargin.toFixed(2)),
      openedBarTime: ctx.lastBar?.time ?? ctx.refTime,
      lastCheckedBarTime: ctx.lastBar?.time ?? ctx.refTime,
      status: 'open',
      pnlUsd: 0,
      exitPrice: null,
      phaseOpened: acct.phase || 1,
      openedAt: Date.now(),
      closedAt: null
    };
    acct.trades.push(trade);
    const note = checkProgressionAndBreach(acct, ctx.refTime);
    saveStore(st);
    try { root.BTT2UI?.toast?.(note || `${sym} ${side === 'long' ? 'BUY' : 'SELL'} ${lot.toFixed(2)} lot @ ${entry.toFixed(sp?.precision ?? 2)}`); } catch (_) {}
    return { acct, trade };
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
      const tr = acct.trades.find(t => t.id === tradeId && t.status === 'open');
      if (!tr) continue;
      const dir = tr.side === 'short' ? -1 : 1;
      if (patch.sl !== undefined) {
        if (patch.sl === null || (dir * (tr.entry - patch.sl) > 0)) tr.sl = patch.sl;
      }
      if (patch.tp !== undefined) {
        if (patch.tp === null || (dir * (patch.tp - tr.entry) > 0)) tr.tp = patch.tp;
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
    if (IS_SUBPANE) return false;
    const st = loadStore();
    const ctx = activeContextSymbolAndBar();
    let changed = false;
    let notifyMsg = null;

    for (const acct of st.accounts) {
      if (acct.status !== 'active') continue;
      if (acct.mode === 'fundingpips') ensureDailyAnchor(acct, ctx.refTime);

      for (const tr of acct.trades) {
        if (tr.status !== 'open') continue;
        // Scan newly arrived bars for active symbol
        if (tr.symbol === ctx.symbol && ctx.bars.length) {
          const dir = tr.side === 'short' ? -1 : 1;
          for (const b of ctx.bars) {
            if (b.time <= (tr.lastCheckedBarTime ?? tr.openedBarTime)) continue;
            tr.lastCheckedBarTime = b.time;
            if (acct.mode === 'fundingpips') ensureDailyAnchor(acct, b.time);

            const hitSl = tr.sl != null && (dir === 1 ? b.low <= tr.sl : b.high >= tr.sl);
            const hitTp = tr.tp != null && (dir === 1 ? b.high >= tr.tp : b.low <= tr.tp);
            if (hitSl || hitTp) {
              // Conservative: if both hit in same bar, SL hits first unless open-to-TP check
              const exitPx = hitSl ? tr.sl : tr.tp;
              const pnl = Number(tradePriceMoveUsd(tr, exitPx).toFixed(2));
              tr.status = hitSl ? 'loss' : 'win';
              tr.pnlUsd = pnl;
              tr.exitPrice = exitPx;
              tr.closedAt = Date.now();
              acct.currentBalance = Number((acct.currentBalance + pnl).toFixed(2));
              changed = true;
              break;
            }
          }
        }
      }

      const msg = checkProgressionAndBreach(acct, ctx.refTime);
      if (msg) { changed = true; notifyMsg = msg; }
    }

    if (changed) {
      saveStore(st);
      if (notifyMsg) try { root.BTT2UI?.toast?.(notifyMsg); } catch (_) {}
    } else if (uiState.panelOpen) {
      renderTradeBar();
    }
    return changed;
  }

  /** Provide live sizing defaults to BTT2Positions so Long/Short box matches active account & MT5 lot/risk. */
  function tradeSizingDefaults(symbol) {
    const act = activeAccount();
    if (!act && !uiState.panelOpen) return null;
    const sp = root.BTT2Instruments?.specFor(symbol || '');
    return {
      active: true,
      accountBalance: act ? act.currentBalance : 5000,
      mode: uiState.sizingMode,
      lot: Math.max(0.01, Number(uiState.lot) || sp?.defaultLot || 0.01),
      riskUsd: Math.max(0.1, Number(uiState.riskUsd) || 1)
    };
  }

  // =========================================================================
  //  ON-CHART DRAGGABLE ENTRY / SL / TP LINES & HANDLES (ALL PANES 1..5)
  // =========================================================================
  let dragState = null; // { tradeId, field: 'sl'|'tp', startY, previewPrice }

  function visibleChartTrades() {
    const act = activeAccount();
    if (!act) return [];
    const curSym = root.BTT2Instruments?.cleanSymbol((root.BTT2_APP || root.app)?.symbol || '') || '';
    return act.trades.filter(t => t.status === 'open' && t.symbol === curSym);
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
      const slPx = (isDragThis && dragState.field === 'sl') ? dragState.previewPrice : tr.sl;
      const tpPx = (isDragThis && dragState.field === 'tp') ? dragState.previewPrice : tr.tp;
      const ySl = slPx != null ? root.Coords.priceToY(slPx) : null;
      const yTp = tpPx != null ? root.Coords.priceToY(tpPx) : null;

      // Entry line + Live P&L Tag
      const livePnl = tradePriceMoveUsd(tr, curPx);
      const entryCol = livePnl >= 0 ? '#089981' : '#f23645';
      ctx2d.strokeStyle = '#2962ff';
      ctx2d.lineWidth = 1.5;
      ctx2d.setLineDash([4, 3]);
      ctx2d.beginPath();
      ctx2d.moveTo(0, coords.yEntry);
      ctx2d.lineTo(right, coords.yEntry);
      ctx2d.stroke();

      ctx2d.setLineDash([]);
      const label = `${tr.side === 'short' ? 'SELL' : 'BUY'} ${tr.lot.toFixed(2)} · ${signedMoney(livePnl)}`;
      ctx2d.font = '700 11px -apple-system,Segoe UI,Arial,sans-serif';
      const lw = ctx2d.measureText(label).width + 14;
      const lx = Math.max(8, right - lw - 12);
      ctx2d.fillStyle = entryCol;
      ctx2d.fillRect(lx, coords.yEntry - 10, lw, 20);
      ctx2d.fillStyle = '#fff';
      ctx2d.textBaseline = 'middle';
      ctx2d.fillText(label, lx + 7, coords.yEntry);

      // Drag quick pills right left of Entry badge if SL or TP not yet placed
      if (ySl == null) {
        ctx2d.fillStyle = 'rgba(242,54,69,0.88)';
        ctx2d.fillRect(lx - 44, coords.yEntry - 10, 40, 20);
        ctx2d.fillStyle = '#fff';
        ctx2d.fillText('+SL', lx - 35, coords.yEntry);
      }
      if (yTp == null) {
        ctx2d.fillStyle = 'rgba(8,153,129,0.88)';
        ctx2d.fillRect(lx - (ySl == null ? 88 : 44), coords.yEntry - 10, 40, 20);
        ctx2d.fillStyle = '#fff';
        ctx2d.fillText('+TP', lx - (ySl == null ? 79 : 35), coords.yEntry);
      }

      // Draw SL horizontal line
      if (ySl != null && Number.isFinite(ySl)) {
        const slPnl = tradePriceMoveUsd(tr, slPx);
        const slPips = Math.abs(tr.entry - slPx) / (sp?.pipSize || 1);
        ctx2d.strokeStyle = '#f23645';
        ctx2d.lineWidth = isDragThis && dragState.field === 'sl' ? 2 : 1.3;
        ctx2d.setLineDash([6, 4]);
        ctx2d.beginPath(); ctx2d.moveTo(0, ySl); ctx2d.lineTo(right, ySl); ctx2d.stroke();
        ctx2d.setLineDash([]);
        const tSl = `SL ${slPx.toFixed(prec)} · ${slPips.toFixed(1)}${sp?.unit || 'p'} (${signedMoney(slPnl)})`;
        const sw = ctx2d.measureText(tSl).width + 12;
        ctx2d.fillStyle = '#f23645';
        ctx2d.fillRect(Math.max(8, right - sw - 12), ySl - 9, sw, 18);
        ctx2d.fillStyle = '#fff';
        ctx2d.fillText(tSl, Math.max(8, right - sw - 12) + 6, ySl);
      }

      // Draw TP horizontal line
      if (yTp != null && Number.isFinite(yTp)) {
        const tpPnl = tradePriceMoveUsd(tr, tpPx);
        const tpPips = Math.abs(tpPx - tr.entry) / (sp?.pipSize || 1);
        ctx2d.strokeStyle = '#089981';
        ctx2d.lineWidth = isDragThis && dragState.field === 'tp' ? 2 : 1.3;
        ctx2d.setLineDash([6, 4]);
        ctx2d.beginPath(); ctx2d.moveTo(0, yTp); ctx2d.lineTo(right, yTp); ctx2d.stroke();
        ctx2d.setLineDash([]);
        const tTp = `TP ${tpPx.toFixed(prec)} · ${tpPips.toFixed(1)}${sp?.unit || 'p'} (${signedMoney(tpPnl)})`;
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
      if (!trades.length || !root.Coords) return false;
      const r = root.BTT2Drawing?.plotRect?.() || { right: 9999 };
      const right = r.right || 9999;
      for (const tr of trades) {
        const coords = tradeLineCoords(tr);
        if (!coords) continue;
        // Hit SL line
        if (coords.ySl != null && Math.abs(p.y - coords.ySl) <= 10) {
          dragState = { tradeId: tr.id, field: 'sl', previewPrice: tr.sl, dir: tr.side === 'short' ? -1 : 1, entry: tr.entry };
          inter?._pan?.(false);
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
          return true;
        }
        // Hit TP line
        if (coords.yTp != null && Math.abs(p.y - coords.yTp) <= 10) {
          dragState = { tradeId: tr.id, field: 'tp', previewPrice: tr.tp, dir: tr.side === 'short' ? -1 : 1, entry: tr.entry };
          inter?._pan?.(false);
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
          return true;
        }
        // Hit Entry line or +SL / +TP tag to spawn & drag SL/TP directly off Entry!
        if (Math.abs(p.y - coords.yEntry) <= 12 && p.x >= Math.max(0, right - 320)) {
          const curPx = tr.entry;
          const livePnl = tradePriceMoveUsd(tr, (root.BTT2_APP || root.app)?.renderedBars?.at(-1)?.close ?? tr.entry);
          const lblW = 140; // approximate area for +SL / +TP chips
          const field = tr.sl == null ? 'sl' : tr.tp == null ? 'tp' : null;
          if (field) {
            dragState = { tradeId: tr.id, field, previewPrice: curPx, dir: tr.side === 'short' ? -1 : 1, entry: tr.entry };
            inter?._pan?.(false);
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
            return true;
          }
        }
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
      const valid = ds.field === 'sl'
        ? (ds.dir * (ds.entry - ds.previewPrice) > 0)
        : (ds.dir * (ds.previewPrice - ds.entry) > 0);
      if (valid) {
        updateTradeLevels(ds.tradeId, { [ds.field]: ds.previewPrice });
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
      #btt2Mt5Bar{position:fixed;top:52px;left:56px;z-index:180;width:min(358px,calc(100vw - 24px));background:var(--panel-2,#11151d);color:var(--text,#dfe3eb);border:1px solid var(--border,#2a3140);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.42);font:12px/1.3 -apple-system,Segoe UI,Arial,sans-serif;overflow:hidden}
      #btt2Mt5Bar[hidden]{display:none!important}
      .mt5-head{display:flex;align-items:center;gap:6px;padding:7px 9px;background:var(--panel,#171b24);border-bottom:1px solid var(--border,#2a3140);cursor:move;user-select:none}
      .mt5-head strong{font-size:11px;letter-spacing:.02em;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mt5-head button{border:1px solid var(--border);background:none;color:var(--text);border-radius:4px;padding:2px 7px;cursor:pointer;font-size:11px;min-height:24px}
      .mt5-body{padding:8px 9px;display:flex;flex-direction:column;gap:7px}
      .mt5-bs-row{display:grid;grid-template-columns:1fr 104px 1fr;gap:6px;align-items:stretch}
      .mt5-sell,.mt5-buy{border:0;border-radius:6px;padding:7px 6px;color:#fff;font-weight:700;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
      .mt5-sell{background:#ef4444}
      .mt5-buy{background:#089981}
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

    const openTrades = act ? act.trades.filter(t => t.status === 'open') : [];

    bar.innerHTML = `
      <div class="mt5-head" id="mt5DragHead">
        <strong>MT5 · ${esc(ctx.symbol)}</strong>
        ${fpAct ? `<button type="button" id="mt5PickFp" class="${act?.mode === 'fundingpips' ? 'mt5-chip on' : ''}">FP $5K</button>` : ''}
        ${normAct ? `<button type="button" id="mt5PickNorm" class="${act?.mode === 'normal' ? 'mt5-chip on' : ''}">$${normAct.startBalance}</button>` : ''}
        <button type="button" id="mt5DashBtn" title="FundingPips / Normal Accounts">🏆</button>
        <button type="button" id="mt5HideBtn" title="Hide panel">✕</button>
      </div>
      <div class="mt5-body">
        <div class="mt5-bs-row">
          <button type="button" class="mt5-sell" id="mt5SellBtn"><span>SELL</span><small>${pxStr}</small></button>
          <div class="mt5-lot-box">
            <span style="font-size:9px;color:var(--text-dim)">${uiState.sizingMode === 'risk' ? 'RISK $' : 'LOT SIZE'}</span>
            <div class="mt5-lot-step">
              <button type="button" id="mt5DecBtn">−</button>
              <input type="number" id="mt5SizeInp" step="${uiState.sizingMode === 'risk' ? '0.5' : '0.01'}" min="${uiState.sizingMode === 'risk' ? '0.5' : '0.01'}" value="${uiState.sizingMode === 'risk' ? uiState.riskUsd : uiState.lot}">
              <button type="button" id="mt5IncBtn">+</button>
            </div>
          </div>
          <button type="button" class="mt5-buy" id="mt5BuyBtn"><span>BUY</span><small>${pxStr}</small></button>
        </div>
        <div class="mt5-row">
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'lot' && uiState.lot === 0.01 ? 'on' : ''}" data-mt5-lot="0.01">0.01 Lot</button>
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'risk' && uiState.riskUsd === 1 ? 'on' : ''}" data-mt5-risk="1">Risk $1</button>
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'risk' && uiState.riskUsd === 2 ? 'on' : ''}" data-mt5-risk="2">Risk $2</button>
          <button type="button" class="mt5-chip ${uiState.sizingMode === 'risk' && uiState.riskUsd === 3 ? 'on' : ''}" data-mt5-risk="3">Risk $3</button>
        </div>
        <div class="mt5-sltp">
          <label>SL (${sp?.unit || 'pips'})<input type="number" id="mt5SlPipsInp" placeholder="Drag on chart" value="${esc(uiState.slPips)}"></label>
          <label>TP (${sp?.unit || 'pips'})<input type="number" id="mt5TpPipsInp" placeholder="Drag on chart" value="${esc(uiState.tpPips)}"></label>
        </div>
        <div class="mt5-stats"><span>${esc(statusLine)}</span></div>
        ${openTrades.length ? `<div class="mt5-tr-list">${openTrades.map(tr => {
          const lp = latestPriceForSymbol(tr.symbol).price ?? tr.entry;
          const pnl = tradePriceMoveUsd(tr, lp);
          const col = pnl >= 0 ? '#089981' : '#f23645';
          return `<div class="mt5-tr-row">
            <span style="flex:1"><strong>${esc(tr.symbol)}</strong> ${tr.side === 'short' ? 'SELL' : 'BUY'} ${tr.lot.toFixed(2)}</span>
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
      else uiState.lot = Math.max(0.01, Number(Number(sizeInp.value).toFixed(2)) || 0.01);
      saveUiPrefs();
      root.Renderer?.render?.();
    };
    bar.querySelector('#mt5DecBtn').onclick = () => {
      if (uiState.sizingMode === 'risk') uiState.riskUsd = Math.max(0.5, Number((uiState.riskUsd - 0.5).toFixed(2)));
      else uiState.lot = Math.max(0.01, Number((uiState.lot - 0.01).toFixed(2)));
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    };
    bar.querySelector('#mt5IncBtn').onclick = () => {
      if (uiState.sizingMode === 'risk') uiState.riskUsd = Number((uiState.riskUsd + 0.5).toFixed(2));
      else uiState.lot = Number((uiState.lot + 0.01).toFixed(2));
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    };

    bar.querySelectorAll('[data-mt5-lot]').forEach(b => b.onclick = () => {
      uiState.sizingMode = 'lot'; uiState.lot = Math.max(0.01, Number(b.dataset.mt5Lot));
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    });
    bar.querySelectorAll('[data-mt5-risk]').forEach(b => b.onclick = () => {
      uiState.sizingMode = 'risk'; uiState.riskUsd = Number(b.dataset.mt5Risk);
      saveUiPrefs(); renderTradeBar(); root.Renderer?.render?.();
    });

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
    bar.querySelectorAll('[data-mt5-close]').forEach(b => b.onclick = () => closeTradeManually(b.dataset.mt5Close));
    bar.querySelectorAll('[data-mt5-be]').forEach(b => b.onclick = () => {
      const tr = openTrades.find(t => t.id === b.dataset.mt5Be);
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
    const sp = root.BTT2Instruments?.specFor(sym);
    const initialLot = Math.max(0.01, Number(uiState.lot) || 0.01);

    const shade = document.createElement('div');
    shade.className = 'dialog-shade btt2-ui';
    let mode = uiState.sizingMode || 'lot';
    shade.innerHTML = `<div class="btt-dialog" role="dialog" aria-label="Execute Setup in MT5" style="max-width:440px">
      <div class="dialog-header"><h2>Execute ${esc(sym)} (${shape.type.toUpperCase()})</h2><button type="button" id="chgCloseX">×</button></div>
      <div class="dialog-content">
        <div class="dialog-summary">
          Account: <strong>${esc(act.planName)}</strong> · Balance: <strong>${money(act.currentBalance)}</strong>
          ${sp?.derivMinLot && sp.derivMinLot > 0.01 ? `<br><small>Deriv MT5 min lot: ${sp.derivMinLot} (simulation allows down to 0.01)</small>` : ''}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">
          <button type="button" class="template-chip" data-lot="0.01">Lot 0.01</button>
          <button type="button" class="template-chip" data-lot="0.05">Lot 0.05</button>
          <button type="button" class="template-chip" data-risk="1">Risk $1</button>
          <button type="button" class="template-chip" data-risk="2">Risk $2</button>
          <button type="button" class="template-chip" data-risk="3">Risk $3</button>
          <button type="button" class="template-chip" data-risk="25">Risk $25 (0.5%)</button>
          <button type="button" class="template-chip" data-risk="50">Risk $50 (1%)</button>
        </div>
        <label>Lot Size<input type="number" id="chgLotInp" step="0.01" min="0.01" value="${initialLot}"></label>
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
        uiState.lot = Math.max(0.01, Number(lotInp.value) || 0.01);
        uiState.riskUsd = Math.max(0.1, Number(riskInp.value) || 1);
        saveUiPrefs();
        enterTrade(shape, { lot: Number(lotInp.value) });
        close();
      } catch (e) {
        errBox.textContent = e.message;
      }
    };
  }

  function openDashboardModal(pendingShape) {
    syncOpenTrades();
    const shade = document.createElement('div');
    shade.className = 'dialog-shade btt2-ui';
    document.body.appendChild(shade);
    let activeTab = uiState.preferredMode || 'fundingpips'; // 'fundingpips' | 'normal'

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
            <small>Locked Challenge: No delete allowed. Phase 1 (+8%) & Phase 2 (+5%) run on exact FundingPips rules until passed or blown.</small>`;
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
            const badge = a.status === 'passed' ? `<strong style="color:#089981">MASTER PASSED · Payouts ${money(a.totalPayoutsUsd || 0)}</strong>` : `<strong style="color:#f23645">FAILED Phase ${a.phase}</strong>`;
            bodyHtml += `<div class="dialog-summary" style="margin-bottom:6px;display:flex;justify-content:space-between;gap:8px"><span>#${a.number} (${a.dailyLossPct}% DL) · ${a.trades.length} trades</span><span>${badge}</span></div>`;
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
            <button type="button" class="primary" id="dashOpenMt5" style="margin-bottom:10px">⚡ Open MT5 Buy/Sell Panel</button>`;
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
            const badge = a.status === 'passed' ? '<strong style="color:#089981">TARGET HIT ✓</strong>' : '<strong style="color:#f23645">BLOWN ✕</strong>';
            bodyHtml += `<div class="dialog-summary" style="margin-bottom:6px;display:flex;justify-content:space-between"><span>#${a.number} (${money(a.startBalance)}) · ${a.trades.length} trades</span><span>${badge} (${money(a.currentBalance)})</span></div>`;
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
    placeMarketOrder, enterTrade, updateTradeLevels, closeTradeManually,
    requestMasterPayout, retireMasterAccount, syncOpenTrades,
    tradeSizingDefaults, toggleTradeBar, openTakeTradeDialog, openDashboardModal,
    drawChartTrades, handleChartPointer, updateTopButton
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(mountUI, 300));
    else setTimeout(mountUI, 300);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
