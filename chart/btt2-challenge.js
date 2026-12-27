/* BTT 2 $10-$50 Challenge Account Simulator (permanent locked ledger, zero delete). */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'btt2_challenge_accounts_v1';

  const money = (v) => Number.isFinite(Number(v)) ? '$' + Number(v).toFixed(2) : '$0.00';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));

  function loadStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw && Array.isArray(raw.accounts)) return raw;
    } catch (_) {}
    return { accounts: [] };
  }

  function saveStore(store) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (_) {}
    updateTopButton();
  }

  function activeAccount() {
    const st = loadStore();
    return st.accounts.find(a => a.status === 'active') || null;
  }

  function allAccounts() {
    return loadStore().accounts.slice();
  }

  function createAccount(opts) {
    const st = loadStore();
    if (st.accounts.some(a => a.status === 'active')) {
      throw new Error('Finish your active account (reach target or blow it) before opening a new one.');
    }
    const startBalance = Math.max(1, Math.min(100000, Number(opts?.startBalance) || 10));
    const targetBalance = Math.max(startBalance + 1, Math.min(1000000, Number(opts?.targetBalance) || 50));
    const blowBalance = Math.max(0, Math.min(startBalance - 0.5, Number(opts?.blowBalance) || 0));
    const defaultRiskUsd = Math.max(0.1, Math.min(startBalance, Number(opts?.defaultRiskUsd) || 1));
    const acct = {
      id: 'chg_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      number: st.accounts.length + 1,
      startBalance,
      targetBalance,
      blowBalance,
      currentBalance: startBalance,
      peakBalance: startBalance,
      lowestBalance: startBalance,
      defaultRiskUsd,
      defaultLot: Math.max(0.01, Number(opts?.defaultLot) || 0.01),
      status: 'active',
      createdAt: Date.now(),
      closedAt: null,
      trades: []
    };
    st.accounts.push(acct);
    saveStore(st);
    return acct;
  }

  function finalizeOutcomeIfReached(acct) {
    if (!acct || acct.status !== 'active') return acct;
    acct.peakBalance = Math.max(acct.peakBalance ?? acct.startBalance, acct.currentBalance);
    acct.lowestBalance = Math.min(acct.lowestBalance ?? acct.startBalance, acct.currentBalance);
    if (acct.currentBalance >= acct.targetBalance) {
      acct.status = 'passed';
      acct.closedAt = Date.now();
    } else if (acct.currentBalance <= acct.blowBalance + 0.005) {
      acct.currentBalance = Math.max(0, Number(acct.currentBalance.toFixed(2)));
      acct.status = 'blown';
      acct.closedAt = Date.now();
    }
    return acct;
  }

  /** Record a chart Long/Short position into the active Challenge Account. */
  function enterTrade(shape, opts) {
    if (!shape || !['long', 'short'].includes(shape.type)) throw new Error('Select a Long or Short position first.');
    const st = loadStore();
    const acct = st.accounts.find(a => a.status === 'active');
    if (!acct) throw new Error('Open a $10 Challenge Account first.');
    if (acct.trades.some(t => t.shapeId === shape.id && t.status === 'open')) {
      throw new Error('This position is already active inside your Challenge Account.');
    }
    const sym = root.BTT2Instruments?.cleanSymbol(shape.symbol || root.app?.symbol || '') || String(root.app?.symbol || '');
    const calc = root.BTT2Instruments?.calcPosition(sym, shape.entry, shape.sl, shape.tp, shape.type, opts);
    if (!calc || !Number.isFinite(calc.riskUsd) || calc.riskUsd <= 0) {
      throw new Error('Invalid Entry / Stop Loss levels.');
    }

    const bars = root.app?.renderedBars || [];
    const evalOut = root.PositionTools?.evaluate(shape, bars) || null;
    const trade = {
      id: 'tr_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      shapeId: shape.id,
      symbol: sym,
      side: shape.type,
      entry: shape.entry,
      sl: shape.sl,
      tp: shape.tp,
      entryTime: shape.points?.[0]?.time || null,
      lot: calc.lot,
      riskUsd: Number(calc.riskUsd.toFixed(2)),
      rewardUsd: Number(calc.rewardUsd.toFixed(2)),
      rr: calc.rr ? Number(calc.rr.toFixed(2)) : null,
      usdPerPricePerLot: calc.spec.pointValueQuote * calc.usdRate,
      status: 'open',
      pnlUsd: 0,
      exitPrice: null,
      openedAt: Date.now(),
      closedAt: null
    };

    // If the trade already hit TP or SL on visible/replayed bars, settle immediately!
    if (evalOut && ['Target hit', 'Stop hit'].includes(evalOut.status) && Number.isFinite(evalOut.pnl)) {
      const pnl = Number((evalOut.pnl * trade.lot * trade.usdPerPricePerLot).toFixed(2));
      trade.status = evalOut.status === 'Target hit' ? 'win' : 'loss';
      trade.pnlUsd = pnl;
      trade.exitPrice = evalOut.price;
      trade.closedAt = Date.now();
      acct.currentBalance = Number((acct.currentBalance + pnl).toFixed(2));
    }

    acct.trades.push(trade);
    const prevStatus = acct.status;
    finalizeOutcomeIfReached(acct);
    saveStore(st);
    if (prevStatus === 'active' && acct.status !== 'active') {
      notifyOutcome(acct);
    }
    return { acct, trade };
  }

  /** Settle any open challenge trades whose chart Long/Short hit TP/SL during Replay. */
  function syncOpenTrades() {
    const st = loadStore();
    const acct = st.accounts.find(a => a.status === 'active');
    if (!acct) return false;
    const shapes = root.Store?.items || [];
    const bars = root.app?.renderedBars || [];
    let changed = false;
    for (const tr of acct.trades) {
      if (tr.status !== 'open') continue;
      const sh = shapes.find(s => s.id === tr.shapeId);
      if (!sh || !bars.length) continue;
      const ev = root.PositionTools?.evaluate(sh, bars);
      if (ev && ['Target hit', 'Stop hit'].includes(ev.status) && Number.isFinite(ev.pnl)) {
        const pnl = Number((ev.pnl * tr.lot * tr.usdPerPricePerLot).toFixed(2));
        tr.status = ev.status === 'Target hit' ? 'win' : 'loss';
        tr.pnlUsd = pnl;
        tr.exitPrice = ev.price;
        tr.closedAt = Date.now();
        acct.currentBalance = Number((acct.currentBalance + pnl).toFixed(2));
        changed = true;
      }
    }
    if (changed) {
      const prev = acct.status;
      finalizeOutcomeIfReached(acct);
      saveStore(st);
      if (prev === 'active' && acct.status !== 'active') notifyOutcome(acct);
    }
    return changed;
  }

  function closeTradeManually(tradeId) {
    const st = loadStore();
    const acct = st.accounts.find(a => a.status === 'active');
    if (!acct) return;
    const tr = acct.trades.find(t => t.id === tradeId && t.status === 'open');
    if (!tr) return;
    const shapes = root.Store?.items || [];
    const bars = root.app?.renderedBars || [];
    const sh = shapes.find(s => s.id === tr.shapeId);
    const lastPrice = (sh && bars.length) ? (root.PositionTools?.evaluate(sh, bars)?.price ?? bars[bars.length - 1]?.close) : bars[bars.length - 1]?.close;
    const closePx = Number.isFinite(lastPrice) ? lastPrice : tr.entry;
    const dir = tr.side === 'short' ? -1 : 1;
    const pnl = Number((dir * (closePx - tr.entry) * tr.lot * tr.usdPerPricePerLot).toFixed(2));
    tr.status = pnl >= 0 ? 'win' : 'loss';
    tr.pnlUsd = pnl;
    tr.exitPrice = closePx;
    tr.closedAt = Date.now();
    acct.currentBalance = Number((acct.currentBalance + pnl).toFixed(2));
    finalizeOutcomeIfReached(acct);
    saveStore(st);
    if (acct.status !== 'active') notifyOutcome(acct);
  }

  function notifyOutcome(acct) {
    const msg = acct.status === 'passed'
      ? `🎉 Challenge #${acct.number} PASSED! Reached ${money(acct.currentBalance)} (Target ${money(acct.targetBalance)})`
      : `💥 Challenge #${acct.number} BLOWN at ${money(acct.currentBalance)} — Permanently recorded in History.`;
    try { root.BTT2UI?.toast?.(msg); } catch (_) {}
  }

  function updateTopButton() {
    const btn = document.getElementById('btnChallenge');
    if (!btn) return;
    const st = loadStore();
    const act = st.accounts.find(a => a.status === 'active');
    if (act) {
      btn.textContent = `${money(act.currentBalance)} / ${money(act.targetBalance)}`;
      btn.style.background = act.currentBalance >= act.startBalance ? 'rgba(8,153,129,0.16)' : 'rgba(242,54,69,0.16)';
      btn.style.color = act.currentBalance >= act.startBalance ? '#089981' : '#f23645';
      btn.title = `Active Challenge #${act.number} · Click to view ledger or take trade`;
    } else if (st.accounts.length > 0) {
      const last = st.accounts[st.accounts.length - 1];
      btn.textContent = last.status === 'passed' ? `Passed ✓ #${last.number}` : `Blown ✕ #${last.number}`;
      btn.style.background = last.status === 'passed' ? 'rgba(8,153,129,0.14)' : 'rgba(242,54,69,0.14)';
      btn.style.color = last.status === 'passed' ? '#089981' : '#f23645';
      btn.title = 'Challenge finished — click to open next account or view locked history';
    } else {
      btn.textContent = '$10 Challenge';
      btn.style.background = '';
      btn.style.color = '';
      btn.title = 'Start $10 Challenge Account Simulator';
    }
  }

  function openTakeTradeDialog(shape) {
    const act = activeAccount();
    if (!act) {
      openDashboardModal(shape);
      return;
    }
    const sym = root.BTT2Instruments?.cleanSymbol(shape.symbol || root.app?.symbol || '') || String(root.app?.symbol || '');
    const sp = root.BTT2Instruments?.specFor(sym);
    const isSynthOrMetal = sp && ['synthetic', 'metal'].includes(sp.assetClass);
    const initialRisk = isSynthOrMetal ? 2 : (act.defaultRiskUsd || 1);

    const shade = document.createElement('div');
    shade.className = 'dialog-shade btt2-ui';
    let mode = 'risk'; // 'risk' | 'lot'
    let riskVal = initialRisk;
    let lotVal = sp ? Math.max(0.01, sp.minLot) : 0.01;

    shade.innerHTML = `<div class="btt-dialog" role="dialog" aria-label="Take Challenge Trade" style="max-width:440px">
      <div class="dialog-header"><h2>Take Trade · Account #${act.number}</h2><button type="button" id="chgCloseX">×</button></div>
      <div class="dialog-content">
        <div class="dialog-summary">
          <strong>${esc(sym)}</strong> (${shape.type.toUpperCase()}) · Balance: <strong>${money(act.currentBalance)}</strong> / Goal: <strong>${money(act.targetBalance)}</strong>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:12px 0">
          <button type="button" class="template-chip" data-risk="1">Risk $1</button>
          <button type="button" class="template-chip" data-risk="2">Risk $2</button>
          <button type="button" class="template-chip" data-risk="3">Risk $3</button>
          <button type="button" class="template-chip" data-lot="0.01">Lot 0.01</button>
        </div>
        <label>Risk ($ USD)<input type="number" id="chgRiskInp" step="0.5" min="0.1" value="${riskVal}"></label>
        <label>Lot Size (min ${sp?.minLot ?? 0.01})<input type="number" id="chgLotInp" step="${sp?.lotStep ?? 0.01}" min="${sp?.minLot ?? 0.01}" value="${lotVal}"></label>
        <div class="dialog-summary" id="chgPreviewBox">Calculating…</div>
      </div>
      <div class="dialog-error" id="chgErr"></div>
      <div class="dialog-footer">
        <button type="button" id="chgCancelBtn">Cancel</button>
        <div class="spacer"></div>
        <button type="button" class="primary" id="chgConfirmBtn">Confirm Trade</button>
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
        `Lot: <strong>${calc.lot}</strong> · SL: <strong>${calc.riskPips.toFixed(1)} ${calc.spec.unit}</strong> (<strong>-${money(calc.riskUsd)}</strong>)<br>`
        + `TP: <strong>${calc.rewardPips.toFixed(1)} ${calc.spec.unit}</strong> (<strong>+${money(calc.rewardUsd)}</strong>) · R/R: <strong>${calc.rr ? calc.rr.toFixed(2) : '—'}</strong>`;
    };
    refreshPreview();

    shade.querySelectorAll('[data-risk]').forEach(b => b.onclick = () => { mode = 'risk'; riskInp.value = b.dataset.risk; refreshPreview(); });
    shade.querySelectorAll('[data-lot]').forEach(b => b.onclick = () => { mode = 'lot'; lotInp.value = Math.max(sp?.minLot || 0.01, Number(b.dataset.lot)); refreshPreview(); });
    riskInp.oninput = () => { mode = 'risk'; refreshPreview(); };
    lotInp.oninput = () => { mode = 'lot'; refreshPreview(); };

    const close = () => shade.remove();
    shade.querySelector('#chgCloseX').onclick = close;
    shade.querySelector('#chgCancelBtn').onclick = close;
    shade.querySelector('#chgConfirmBtn').onclick = () => {
      try {
        const opts = mode === 'lot' ? { lot: Number(lotInp.value) } : { riskUsd: Number(riskInp.value) };
        const { trade } = enterTrade(shape, opts);
        close();
        root.BTT2UI?.toast?.(trade.status === 'open'
          ? `Entered ${trade.symbol} (${trade.lot} lot · risk ${money(trade.riskUsd)})`
          : `Settled ${trade.symbol}: ${trade.pnlUsd >= 0 ? '+' : ''}${money(trade.pnlUsd)}`);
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

    const render = () => {
      const accounts = allAccounts().slice().reverse();
      const act = accounts.find(a => a.status === 'active') || null;

      let bodyHtml = '';
      if (act) {
        const wins = act.trades.filter(t => t.status === 'win').length;
        const closed = act.trades.filter(t => t.status !== 'open').length;
        const wr = closed ? Math.round((wins / closed) * 100) + '%' : '—';
        const pct = Math.max(0, Math.min(100, Math.round(((act.currentBalance - act.blowBalance) / Math.max(1, act.targetBalance - act.blowBalance)) * 100)));
        bodyHtml += `<div class="dialog-summary" style="margin-bottom:12px">
          <strong>Active Account #${act.number}</strong> · Balance: <strong style="font-size:14px">${money(act.currentBalance)}</strong> / Target: <strong>${money(act.targetBalance)}</strong><br>
          Started: ${money(act.startBalance)} · Default Risk: ${money(act.defaultRiskUsd)} · Win Rate: <strong>${wr}</strong> (${wins}/${closed})
          <div style="height:7px;border-radius:4px;background:var(--border);overflow:hidden;margin-top:7px"><div style="height:100%;width:${pct}%;background:#089981"></div></div>
        </div>
        <small>Account is locked until you hit <strong>${money(act.targetBalance)}</strong> or blow it to <strong>${money(act.blowBalance)}</strong>. No account can be deleted.</small>`;

        if (pendingShape && ['long', 'short'].includes(pendingShape.type)) {
          bodyHtml += `<div style="margin:10px 0"><button type="button" class="primary" id="chgTakePending">Enter Selected ${pendingShape.type.toUpperCase()} Into Account #${act.number}</button></div>`;
        }

        const openTrades = act.trades.filter(t => t.status === 'open');
        if (openTrades.length) {
          bodyHtml += `<h3>Open Trades (${openTrades.length})</h3>`;
          for (const tr of openTrades) {
            bodyHtml += `<div class="dialog-summary" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span><strong>${esc(tr.symbol)}</strong> ${tr.side.toUpperCase()} · ${tr.lot} lot · Risk ${money(tr.riskUsd)} / TP +${money(tr.rewardUsd)}</span>
              <button type="button" class="template-chip chg-close-tr" data-id="${esc(tr.id)}">Close Now</button>
            </div>`;
          }
        }
        const recent = act.trades.filter(t => t.status !== 'open').slice(-8).reverse();
        if (recent.length) {
          bodyHtml += `<h3>Recent Trades (${act.trades.length} total)</h3>`;
          for (const tr of recent) {
            const col = tr.pnlUsd >= 0 ? '#089981' : '#f23645';
            bodyHtml += `<div style="display:flex;justify-content:space-between;font-size:11px;padding:4px 0;border-bottom:1px solid var(--border)">
              <span>${esc(tr.symbol)} ${tr.side.toUpperCase()} (${tr.lot} lot)</span>
              <strong style="color:${col}">${tr.pnlUsd >= 0 ? '+' : ''}${money(tr.pnlUsd)}</strong>
            </div>`;
          }
        }
      } else {
        bodyHtml += `<div class="dialog-summary" style="margin-bottom:12px">Start a locked Challenge Account. Once created, it cannot be deleted — play it until you hit your Target or blow the account.</div>
          <label>Start Balance ($)<input type="number" id="newStartBal" value="10" min="1" max="500" step="1"></label>
          <label>Target Balance ($)<input type="number" id="newTargetBal" value="50" min="2" max="50000" step="1"></label>
          <label>Default Risk ($ per trade)<input type="number" id="newDefRisk" value="1" min="0.1" max="50" step="0.5"></label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 12px">
            <button type="button" class="template-chip" data-preset="10,50,1">$10 → $50 ($1 risk)</button>
            <button type="button" class="template-chip" data-preset="10,30,1">$10 → $30 ($1 risk)</button>
            <button type="button" class="template-chip" data-preset="50,200,2">$50 → $200 ($2 risk)</button>
          </div>
          <button type="button" class="primary" id="btnCreateChallenge">Start Locked Account #${accounts.length + 1}</button>`;
      }

      const past = accounts.filter(a => a.status !== 'active');
      if (past.length) {
        bodyHtml += `<h3>Permanent Account History (${past.length})</h3>`;
        for (const a of past) {
          const wins = a.trades.filter(t => t.status === 'win').length;
          const badge = a.status === 'passed' ? '<strong style="color:#089981">PASSED ✓</strong>' : '<strong style="color:#f23645">BLOWN ✕</strong>';
          bodyHtml += `<div class="dialog-summary" style="margin-bottom:6px;display:flex;justify-content:space-between">
            <span>Account #${a.number} (${money(a.startBalance)} → ${money(a.targetBalance)}) · ${a.trades.length} trades (${wins}W)</span>
            <span>${badge} (${money(a.currentBalance)})</span>
          </div>`;
        }
      }

      shade.innerHTML = `<div class="btt-dialog" role="dialog" aria-label="$10 Challenge Simulator">
        <div class="dialog-header"><h2>$10 Challenge Simulator</h2><button type="button" id="chgDashCloseX">×</button></div>
        <div class="dialog-content">${bodyHtml}</div>
        <div class="dialog-error" id="chgDashErr"></div>
        <div class="dialog-footer"><div class="spacer"></div><button type="button" class="primary" id="chgDashDone">Done</button></div>
      </div>`;

      shade.querySelector('#chgDashCloseX').onclick = () => shade.remove();
      shade.querySelector('#chgDashDone').onclick = () => shade.remove();
      shade.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
        const [s, t, r] = b.dataset.preset.split(',');
        shade.querySelector('#newStartBal').value = s;
        shade.querySelector('#newTargetBal').value = t;
        shade.querySelector('#newDefRisk').value = r;
      });
      const createBtn = shade.querySelector('#btnCreateChallenge');
      if (createBtn) createBtn.onclick = () => {
        try {
          createAccount({
            startBalance: Number(shade.querySelector('#newStartBal').value),
            targetBalance: Number(shade.querySelector('#newTargetBal').value),
            defaultRiskUsd: Number(shade.querySelector('#newDefRisk').value)
          });
          render();
          if (pendingShape && ['long', 'short'].includes(pendingShape.type)) {
            shade.remove();
            openTakeTradeDialog(pendingShape);
          }
        } catch (e) {
          shade.querySelector('#chgDashErr').textContent = e.message;
        }
      };
      const takePending = shade.querySelector('#chgTakePending');
      if (takePending) takePending.onclick = () => { shade.remove(); openTakeTradeDialog(pendingShape); };
      shade.querySelectorAll('.chg-close-tr').forEach(b => b.onclick = () => { closeTradeManually(b.dataset.id); render(); });
    };

    render();
  }

  function mountUI() {
    const haksBtn = document.getElementById('btnHaksAnalysis');
    if (haksBtn && !document.getElementById('btnChallenge')) {
      const btn = document.createElement('button');
      btn.id = 'btnChallenge';
      btn.type = 'button';
      btn.className = 'top-action';
      btn.style.cssText = 'font-weight:600;white-space:nowrap;flex-shrink:0';
      btn.onclick = () => openDashboardModal();
      haksBtn.before(btn);
      updateTopButton();
    }
    setInterval(syncOpenTrades, 1800);
  }

  root.BTT2Challenge = {
    loadStore, activeAccount, allAccounts, createAccount, enterTrade,
    syncOpenTrades, closeTradeManually, openTakeTradeDialog, openDashboardModal, updateTopButton
  };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(mountUI, 300));
    else setTimeout(mountUI, 300);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
