/* BTT 2 Multi-Chart Split Screen: Tap-to-Activate, 1-5x PC / 1-2x Phone (Top-Bottom or Left-Right), Combined & Active Screenshots. */
(function (root) {
  'use strict';

  const PANE_ID = Number(root.BTT2_PANE_ID) || Number(new URLSearchParams(location.search).get('pane')) || 1;
  const IS_SUBPANE = PANE_ID > 1;
  const STORAGE_KEY = 'btt2_split_v2';
  const SYNC_CHAN_NAME = 'btt2_sync_v1';
  const MAX_PC_PANES = 5;
  const MAX_PHONE_PANES = 2;

  const syncChan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(SYNC_CHAN_NAME) : null;
  const getApp = () => root.BTT2_APP || (typeof app !== 'undefined' ? app : (root.BTT2_APP || root.app));
  const isPhone = () => matchMedia('(max-width: 900px)').matches;
  const isPortraitPhone = () => matchMedia('(max-width: 950px) and (orientation: portrait)').matches;

  function cleanSectionTag(sec) {
    const s = String(sec || 'pairs');
    if (s.startsWith('btForex') || s === 'btForex') return 'BT·FX';
    if (s.startsWith('btOther') || s === 'btOther') return 'BT·IDX';
    if (s === 'replay') return 'Replay';
    return '';
  }

  function updatePaneBadge(el, sym, tfLabel, sec, bar) {
    if (!el) return;
    const tag = cleanSectionTag(sec);
    let txt = tag ? `${sym} · ${tfLabel} · ${tag}` : `${sym} · ${tfLabel}`;
    if (bar && Number.isFinite(bar.close)) {
      const prec = typeof root.pricePrecisionForSymbol === 'function' ? root.pricePrecisionForSymbol(sym) : 2;
      txt += ` · O ${bar.open.toFixed(prec)} H ${bar.high.toFixed(prec)} L ${bar.low.toFixed(prec)} C ${bar.close.toFixed(prec)}`;
    }
    el.textContent = txt;
  }

  /** Capture a pane's visible LightweightCharts + overlay + HAKS canvases onto an offscreen canvas. */
  function captureOwnPaneCanvas(opts) {
    const area = document.getElementById('chartArea');
    const overlay = document.getElementById('drawCanvas');
    const haksCanvas = document.getElementById('haksCanvas');
    if (!area || !(root.BTT2_APP || root.app)?.chart) return null;
    const w = area.clientWidth, h = area.clientHeight;
    if (w < 10 || h < 10) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const out = document.createElement('canvas');
    out.width = Math.round(w * dpr);
    out.height = Math.round(h * dpr);
    const c = out.getContext('2d');
    const dark = typeof root.Theme !== 'undefined' && root.Theme.current === 'dark';
    c.fillStyle = dark ? '#0f1218' : '#ffffff';
    c.fillRect(0, 0, out.width, out.height);

    try {
      if (typeof (root.BTT2_APP || root.app).chart.takeScreenshot === 'function') {
        const lcCanvas = (root.BTT2_APP || root.app).chart.takeScreenshot(true, false);
        if (lcCanvas) c.drawImage(lcCanvas, 0, 0, out.width, out.height);
      } else {
        const baseRect = area.getBoundingClientRect();
        for (const cv of document.getElementById('chartContainer')?.querySelectorAll('canvas') || []) {
          const r = cv.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            c.drawImage(cv, (r.left - baseRect.left) * dpr, (r.top - baseRect.top) * dpr, r.width * dpr, r.height * dpr);
          }
        }
      }
    } catch (_) {}

    if (haksCanvas && haksCanvas.width > 0 && haksCanvas.height > 0 && root.HaksRanges?.state?.().enabled) {
      try { c.drawImage(haksCanvas, 0, 0, out.width, out.height); } catch (_) {}
    }
    if (overlay && overlay.width > 0 && overlay.height > 0) {
      try { c.drawImage(overlay, 0, 0, out.width, out.height); } catch (_) {}
    }

    if (!opts || opts.withTag !== false) {
      c.save();
      c.scale(dpr, dpr);
      const sym = String((root.BTT2_APP || root.app).symbol || 'CHART');
      const tfLabel = String((root.BTT2_APP || root.app).tf?.label || (root.BTT2_APP || root.app).tf?.key || '');
      const tag = `${sym} · ${tfLabel}`;
      c.font = '600 13px -apple-system,Segoe UI,Arial,sans-serif';
      const tw = c.measureText(tag).width + 18;
      c.fillStyle = dark ? 'rgba(15,18,24,0.84)' : 'rgba(255,255,255,0.90)';
      c.fillRect(10, 10, tw, 26);
      c.strokeStyle = dark ? 'rgba(255,255,255,0.18)' : 'rgba(19,23,34,0.18)';
      c.lineWidth = 1;
      c.strokeRect(10, 10, tw, 26);
      c.fillStyle = dark ? '#e2e8f0' : '#131722';
      c.textBaseline = 'middle';
      c.fillText(tag, 19, 23);
      c.restore();
    }

    return {
      canvas: out,
      symbol: String((root.BTT2_APP || root.app).symbol || 'CHART'),
      tfKey: String((root.BTT2_APP || root.app).tf?.key || ''),
      tfLabel: String((root.BTT2_APP || root.app).tf?.label || (root.BTT2_APP || root.app).tf?.key || ''),
      wlSection: String((root.BTT2_APP || root.app).wlSection || 'pairs')
    };
  }

  // =========================================================================
  //  SUBPANE MODE (?pane=2..5)
  // =========================================================================
  if (IS_SUBPANE) {
    let badgeEl = null;
    let syncingCrosshair = false;
    let syncingReplay = false;
    let lastEmitSig = '';

    function emitStateToParent() {
      const a = (root.BTT2_APP || root.app);
      if (!a) return;
      const sym = a.symbol || 'EURUSD';
      const tfKey = a.tf?.key || '15m';
      const tfLabel = a.tf?.label || tfKey;
      const wlSection = a.wlSection || 'pairs';
      const tool = root.Interaction?.tool || 'cursor';
      const rp = {
        active: !!a.replay?.active,
        playing: !!a.replay?.playing,
        clockTime: a.replay?.clockTime ?? null,
        status: document.getElementById('replayStatus')?.textContent || (a.replay?.active ? 'Replay active' : 'Live view')
      };
      const lastBar = a.renderedBars?.at(-1);
      updatePaneBadge(badgeEl, sym, tfLabel, wlSection, lastBar);
      const sig = `${sym}|${tfKey}|${wlSection}|${tool}|${rp.active}|${rp.playing}|${rp.clockTime}|${rp.status}`;
      if (sig === lastEmitSig) return;
      lastEmitSig = sig;
      try {
        window.parent?.postMessage({
          type: 'btt2-pane-state', paneId: PANE_ID, symbol: sym, tfKey, tfLabel, wlSection, tool, replay: rp
        }, '*');
      } catch (_) {}
    }

    function initSubpane() {
      const area = document.getElementById('chartArea');
      if (area && !document.getElementById('paneSelfBadge')) {
        const st = document.createElement('style');
        st.textContent = `
          #paneSelfBadge{position:absolute;top:8px;left:10px;z-index:22;pointer-events:none;font:700 11px/1.2 -apple-system,Segoe UI,Arial,sans-serif;padding:4px 8px;border-radius:5px;background:rgba(17,21,29,.72);color:#e2e8f0;border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(4px);letter-spacing:.02em}
          body:not(.theme-dark) #paneSelfBadge{background:rgba(255,255,255,.86);color:#131722;border-color:rgba(19,23,34,.14)}
        `;
        document.head.appendChild(st);
        badgeEl = document.createElement('div');
        badgeEl.id = 'paneSelfBadge';
        badgeEl.textContent = '…';
        area.appendChild(badgeEl);
      }

      document.addEventListener('pointerdown', () => {
        try { window.parent?.postMessage({ type: 'btt2-pane-focus', paneId: PANE_ID }, '*'); } catch (_) {}
      }, true);

      window.addEventListener('btt2-chart-change', () => setTimeout(emitStateToParent, 30));
      window.addEventListener('btt2-selection', () => setTimeout(emitStateToParent, 20));
      setInterval(emitStateToParent, 400);

      // Crosshair + Replay Sync listener
      if (syncChan) {
        syncChan.addEventListener('message', (ev) => {
          const d = ev?.data;
          if (!d || d.paneId === PANE_ID) return;
          if (d.type === 'crosshair' && (root.BTT2_APP || root.app)?.chart && typeof root.activePriceSeries === 'function') {
            if (syncingCrosshair || !d.enabled) return;
            syncingCrosshair = true;
            try {
              const bars = (root.BTT2_APP || root.app).renderedBars || [];
              if (bars.length && Number.isFinite(d.time)) {
                let best = bars[0];
                for (let i = bars.length - 1; i >= 0; i--) {
                  if (bars[i].time <= d.time) { best = bars[i]; break; }
                }
                if (best) (root.BTT2_APP || root.app).chart.setCrosshairPosition(best.close, best.time, root.activePriceSeries());
              }
            } catch (_) {}
            syncingCrosshair = false;
          } else if (d.type === 'replay-clock' && d.enabled && (root.BTT2_APP || root.app)) {
            if (syncingReplay) return;
            syncingReplay = true;
            try {
              if (d.active && Number.isFinite(d.clockTime)) {
                if (!(root.BTT2_APP || root.app).replay.active) {
                  root.startReplayAt?.(d.clockTime, { exactClockRestore: true });
                } else {
                  (root.BTT2_APP || root.app).replay.clockTime = d.clockTime;
                  root.syncReplayBarIndexFromClock?.();
                  root.syncReplayFineIndexFromClock?.();
                  root.renderReplayFrame?.({ forceMedium: true });
                }
              } else if (!d.active && (root.BTT2_APP || root.app).replay.active) {
                root.exitReplay?.();
              }
            } catch (_) {}
            syncingReplay = false;
          } else if (d.type === 'theme') {
            root.Theme?.apply?.(d.theme, false);
          } else if (d.type === 'trades-updated') {
            root.Renderer?.render?.();
          }
        });
      }

      const hookCrosshair = () => {
        if (!(root.BTT2_APP || root.app)?.chart?.subscribeCrosshairMove) { setTimeout(hookCrosshair, 300); return; }
        (root.BTT2_APP || root.app).chart.subscribeCrosshairMove((param) => {
          if (syncingCrosshair || !param?.time) return;
          try {
            const st = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            if (st.syncCrosshair !== false) {
              syncChan?.postMessage({ type: 'crosshair', paneId: PANE_ID, time: param.time, enabled: true });
            }
          } catch (_) {}
        });
      };
      hookCrosshair();
      emitStateToParent();
    }

    const selfApi = {
      paneId: PANE_ID,
      getState: () => {
        const a = (root.BTT2_APP || root.app);
        return {
          paneId: PANE_ID,
          symbol: a?.symbol || 'EURUSD',
          tfKey: a?.tf?.key || '15m',
          tfLabel: a?.tf?.label || a?.tf?.key || '15m',
          wlSection: a?.wlSection || 'pairs',
          tool: root.Interaction?.tool || 'cursor',
          chartType: a?.chartType || 'candles',
          magnet: root.BTT2Drawing?.state?.().magnet || 'off',
          replay: {
            active: !!a?.replay?.active,
            playing: !!a?.replay?.playing,
            clockTime: a?.replay?.clockTime ?? null,
            status: document.getElementById('replayStatus')?.textContent || (a?.replay?.active ? 'Replay active' : 'Live view')
          }
        };
      },
      exec(cmd, arg) {
        const st = (root.BTT2_APP || root.app);
        if (!st) return;
        if (cmd === 'setTf') root.setSymbolTf?.(st.symbol, arg, { section: st.wlSection, clockMode: 'isolated' });
        else if (cmd === 'selectWlItem') root.setSymbolTf?.(arg.symbol, st.tf?.key || '15m', { clockMode: 'isolated', section: arg.section });
        else if (cmd === 'setSymbolTf') root.setSymbolTf?.(arg.symbol, arg.tfKey || st.tf?.key || '15m', arg.opts || {});
        else if (cmd === 'setTool') root.Interaction?.setTool?.(arg);
        else if (cmd === 'setCursor') root.CursorUI?.apply?.(arg);
        else if (cmd === 'setMagnet') root.BTT2Drawing?.setMagnet?.(arg);
        else if (cmd === 'toggleMagnet') root.BTT2Drawing?.toggleMagnet?.();
        else if (cmd === 'undo') root.BTT2Drawing?.undo?.();
        else if (cmd === 'redo') root.BTT2Drawing?.redo?.();
        else if (cmd === 'deleteSelected') { if (root.Store?.selectedId != null) { root.Store.remove(root.Store.selectedId); root.Renderer?.render?.(); } }
        else if (cmd === 'toggleHide') {
          root.BTT2Drawing?.mutate?.('Toggle visibility', () => {
            const vis = root.Store.items.some(s => s.visible !== false);
            root.Store.items.forEach(s => { s.visible = !vis; });
            root.Store.save(); root.Renderer?.render?.();
          });
        }
        else if (cmd === 'setChartType') root.applyChartType?.(arg);
        else if (cmd === 'resetView') root.BTT2UI?.resetView?.();
        else if (cmd === 'openObservation') {
          root.Observations?.load?.();
          const item = root.Observations?.items?.find(x => x.id === arg);
          if (item) root.Observations.open(item);
        }
        else if (cmd === 'toggleHaks') document.getElementById('btnHaksAnalysis')?.click();
        else if (cmd === 'replayStepFwd') document.getElementById('btnStepFwd')?.click();
        else if (cmd === 'replayStepBack') document.getElementById('btnStepBack')?.click();
        else if (cmd === 'replayPlayPause') document.getElementById('btnPlayPause')?.click();
        else if (cmd === 'replayExit') root.exitReplay?.();
        else if (cmd === 'replayPickOnChart') root.ReplayPicker?.start?.();
        else if (cmd === 'replayPickDate') root.startReplayAt?.(arg);
        else if (cmd === 'replaySpeed') {
          const sel = document.getElementById('speedSel');
          if (sel) { sel.value = String(arg); sel.dispatchEvent(new Event('change')); }
        }
        else if (cmd === 'resize') {
          const area = document.getElementById('chartArea');
          if (area && st?.chart) {
            st.chart.resize(area.clientWidth, area.clientHeight);
            root.Renderer?.resize?.();
            root.Renderer?.render?.();
          }
        }
        setTimeout(emitStateToParent, 60);
      },
      getReplayBounds() {
        const st = (root.BTT2_APP || root.app);
        if (!st?.fullData?.length) return null;
        const minDate = root.displayBarDate ? root.displayBarDate(st.fullData[0].time) : '';
        const lockCtx = root.BtWeekLock?.activeContext?.();
        const latest = lockCtx ? lockCtx.capEnd - 1 : ((st.renderedBars?.length ? st.renderedBars.at(-1) : st.fullData.at(-1))?.time);
        const maxDate = root.displayBarDate && latest ? root.displayBarDate(latest) : '';
        return { minDate, maxDate };
      },
      captureCanvas: captureOwnPaneCanvas
    };

    root.BTT2SplitSelf = selfApi;
    window.addEventListener('message', (ev) => {
      if (ev?.data?.type === 'btt2-cmd') selfApi.exec(ev.data.cmd, ev.data.arg);
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(initSubpane, 200));
    else setTimeout(initSubpane, 200);

    root.BTT2Split = {
      isSubpane: true, paneId: PANE_ID, isEnabled: () => false, getCount: () => 1, getActivePane: () => PANE_ID,
      captureOwnPaneCanvas
    };
    return;
  }

  // =========================================================================
  //  PARENT WORKSPACE MODE (Pane 1 + Optional Subpanes 2..5)
  // =========================================================================
  let state = {
    count: 1,
    activePane: 1,
    desktopVertical2: false,
    syncPair: false,
    syncCrosshair: true,
    syncReplay: false   // Independent per split pane by default!
  };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      state.desktopVertical2 = !!saved.desktopVertical2;
      state.syncPair = !!saved.syncPair;
      state.syncCrosshair = saved.syncCrosshair !== false;
      state.syncReplay = !!saved.syncReplay;
      const savedCnt = Number(saved.count) || 1;
      state.count = Math.max(1, Math.min(isPhone() ? MAX_PHONE_PANES : MAX_PC_PANES, savedCnt));
      state.activePane = Math.max(1, Math.min(state.count, Number(saved.activePane) || 1));
    }
  } catch (_) {}

  const savePrefs = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  };

  let stageEl = null;
  let badge1El = null;
  const subCells = new Map(); // paneId (2..5) -> { cell, iframe, state }
  let syncingCrosshair = false;
  let lastClockSig = '';
  let lastThemeSig = '';

  function effectiveCount() {
    const cap = isPhone() ? MAX_PHONE_PANES : MAX_PC_PANES;
    return Math.max(1, Math.min(cap, Number(state.count) || 1));
  }

  function injectStyles() {
    if (document.getElementById('btt2SplitStyles')) return;
    const st = document.createElement('style');
    st.id = 'btt2SplitStyles';
    st.textContent = `
      #chartStage{order:1;flex:1 1 auto;display:grid;min-width:0;min-height:0;position:relative;overflow:hidden;gap:2px;background:var(--border,#2a3140)}
      #chartStage.layout-1{grid-template-columns:1fr;grid-template-rows:1fr;gap:0;background:transparent}
      #chartStage.layout-2-lr{grid-template-columns:1fr 1fr;grid-template-rows:1fr}
      #chartStage.layout-2-tb{grid-template-columns:1fr;grid-template-rows:1fr 1fr}
      #chartStage.layout-3{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
      #chartStage.layout-3 > #chartArea{grid-row:1 / span 2}
      #chartStage.layout-4{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
      #chartStage.layout-5{grid-template-columns:repeat(6,1fr);grid-template-rows:1fr 1fr}
      #chartStage.layout-5 > #chartArea{grid-column:span 3}
      #chartStage.layout-5 > .split-cell:nth-of-type(1){grid-column:span 3}
      #chartStage.layout-5 > .split-cell:nth-of-type(n+2){grid-column:span 2}

      #chartStage #chartArea{order:0!important;position:relative!important;width:100%!important;height:100%!important;min-width:0;min-height:0}
      .split-cell{position:relative;width:100%;height:100%;min-width:0;min-height:0;background:var(--bg);overflow:hidden}
      .split-cell iframe{width:100%;height:100%;border:0;display:block;background:var(--bg)}
      .split-cell .split-close{position:absolute;top:7px;right:74px;z-index:25;width:24px;height:24px;border-radius:5px;border:1px solid var(--border);background:var(--panel-2);color:var(--text);cursor:pointer;font:700 14px/1 sans-serif;opacity:.75;display:grid;place-items:center}
      .split-cell .split-close:hover{opacity:1;color:#ef5350;border-color:#ef5350}
      #chartStage:not(.split-on) .split-cell,
      #chartStage:not(.split-on) #pane1Badge{display:none!important}
      #pane1Badge{position:absolute;top:8px;left:10px;z-index:22;pointer-events:none;font:700 11px/1.2 -apple-system,Segoe UI,Arial,sans-serif;padding:4px 8px;border-radius:5px;background:rgba(17,21,29,.72);color:#e2e8f0;border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(4px);letter-spacing:.02em}
      body:not(.theme-dark) #pane1Badge{background:rgba(255,255,255,.86);color:#131722;border-color:rgba(19,23,34,.14)}

      #btnSplitAdd,#btnSplitSync{min-height:36px}
      @media(max-width:900px){
        #btnSplitAdd,#btnSplitSync,.split-cell .split-close{display:none!important}
        #btnSplitView{display:none!important}
      }
    `;
    document.head.appendChild(st);
  }

  function applyLayout() {
    if (!stageEl) return;
    const cnt = effectiveCount();
    if (cnt !== state.count) state.count = cnt;
    if (state.activePane > cnt) state.activePane = 1;

    stageEl.classList.toggle('split-on', cnt > 1);
    stageEl.classList.remove('layout-1', 'layout-2-lr', 'layout-2-tb', 'layout-3', 'layout-4', 'layout-5');
    if (cnt === 1) stageEl.classList.add('layout-1');
    else if (cnt === 2) {
      const vert = isPhone() ? isPortraitPhone() : !!state.desktopVertical2;
      stageEl.classList.add(vert ? 'layout-2-tb' : 'layout-2-lr');
    } else {
      stageEl.classList.add(`layout-${cnt}`);
    }

    // Mount / trim subpane cells (2..cnt)
    for (let id = 2; id <= cnt; id++) {
      if (!subCells.has(id)) {
        const cell = document.createElement('div');
        cell.className = 'split-cell';
        cell.dataset.pane = String(id);
        const iframe = document.createElement('iframe');
        iframe.src = `index.html?pane=${id}`;
        iframe.setAttribute('title', `Chart pane ${id}`);
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'split-close';
        closeBtn.title = `Close screen ${id}`;
        closeBtn.textContent = '×';
        closeBtn.onclick = (e) => { e.stopPropagation(); closeSubpane(id); };
        cell.append(iframe, closeBtn);
        stageEl.appendChild(cell);
        subCells.set(id, {
          cell, iframe,
          state: { paneId: id, symbol: (root.BTT2_APP || root.app)?.symbol || 'EURUSD', tfKey: id === 2 ? '4h' : '1h', tfLabel: id === 2 ? '4h' : '1h', wlSection: (root.BTT2_APP || root.app)?.wlSection || 'pairs', tool: 'cursor' }
        });
      }
    }
    for (const [id, entry] of [...subCells.entries()]) {
      if (id > cnt) {
        entry.cell.remove();
        subCells.delete(id);
      }
    }

    updateFocusClasses();
    updateTopSplitControls();
    updatePaneBadge(badge1El, (root.BTT2_APP || root.app)?.symbol || 'EURUSD', (root.BTT2_APP || root.app)?.tf?.label || (root.BTT2_APP || root.app)?.tf?.key || '15m', (root.BTT2_APP || root.app)?.wlSection || 'pairs');

    requestAnimationFrame(() => {
      try {
        const a = document.getElementById('chartArea');
        if (a && (root.BTT2_APP || root.app)?.chart) {
          (root.BTT2_APP || root.app).chart.resize(a.clientWidth, a.clientHeight);
          root.Renderer?.resize?.();
          root.Renderer?.render?.();
        }
        for (const [, entry] of subCells) {
          entry.iframe.contentWindow?.BTT2SplitSelf?.exec?.('resize');
        }
      } catch (_) {}
    });
  }

  function closeSubpane(id) {
    const cnt = effectiveCount();
    if (cnt <= 1) return;
    if (id <= cnt) {
      // Collapse highest pane or move cleanly down 1
      setCount(cnt - 1);
      if (state.activePane > cnt - 1) setActivePane(cnt - 1);
    }
  }

  function updateFocusClasses() {
    const a = document.getElementById('chartArea');
    if (a) a.classList.toggle('split-active-pane', state.activePane === 1);
    for (const [id, entry] of subCells) {
      entry.cell.classList.toggle('split-active-pane', state.activePane === id);
    }
    syncChromeToActivePane();
  }

  function getActivePaneState() {
    if (state.activePane === 1 || effectiveCount() <= 1) {
      const a = (root.BTT2_APP || root.app);
      return {
        paneId: 1,
        symbol: a?.symbol || 'EURUSD',
        tfKey: a?.tf?.key || '15m',
        tfLabel: a?.tf?.label || a?.tf?.key || '15m',
        wlSection: a?.wlSection || 'pairs',
        tool: root.Interaction?.tool || 'cursor',
        replay: {
          active: !!a?.replay?.active,
          playing: !!a?.replay?.playing,
          clockTime: a?.replay?.clockTime ?? null,
          status: a?.replay?.active ? (root._pane1ReplayStatus || 'Replay active') : 'Live view'
        }
      };
    }
    const entry = subCells.get(state.activePane);
    const live = entry?.iframe?.contentWindow?.BTT2SplitSelf?.getState?.();
    if (live) entry.state = { ...entry.state, ...live };
    return entry?.state || { paneId: state.activePane, symbol: 'EURUSD', tfKey: '15m', tfLabel: '15m', wlSection: 'pairs', tool: 'cursor' };
  }

  /** Make ONE Top Timeframe Bar, ONE Watchlist highlight, and ONE Left Toolbar mirror the focused pane. */
  function syncChromeToActivePane() {
    const st = getActivePaneState();
    const symLbl = document.getElementById('symbolLabel');
    if (symLbl && (root.BTT2_APP || root.app) && effectiveCount() > 1 && state.activePane > 1) {
      symLbl.textContent = `${st.symbol} · ${st.tfLabel}`;
    } else if (symLbl && (root.BTT2_APP || root.app) && typeof root.formatSymbolHeader === 'function') {
      // let regular sync handle Pane 1 cleanly
    } else if (symLbl && state.activePane === 1 && (root.BTT2_APP || root.app)) {
      const lbl = `${(root.BTT2_APP || root.app).symbol} · ${(root.BTT2_APP || root.app).tf?.label || ''}`;
      if (symLbl.textContent && symLbl.textContent !== lbl && !symLbl.textContent.includes('error')) {
        symLbl.textContent = lbl;
      }
    }

    document.querySelectorAll('#tfButtons .tf-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tf === st.tfKey);
    });
    const ns = typeof root.replayNamespace === 'function' ? root.replayNamespace(st.wlSection) : 'pairs';
    document.querySelectorAll('#watchlist .wl-item').forEach(el => {
      const elNs = typeof root.replayNamespace === 'function' ? root.replayNamespace(el.dataset.section) : 'pairs';
      const active = el.dataset.symbol === st.symbol && elNs === ns;
      el.classList.toggle('active', active);
      el.setAttribute('aria-current', active ? 'true' : 'false');
    });
    document.querySelectorAll('#observationRows .obs-row').forEach(row => {
      const oid = row.dataset.obsId;
      row.classList.toggle('active', !!oid && st.wlSection === 'obs:' + oid);
    });
    document.querySelectorAll('#leftToolbar .draw-btn[data-tool]').forEach(b => {
      b.classList.toggle('active', b.dataset.tool === st.tool);
    });

    // Sync Replay footer controls to the currently active split pane
    const rp = st.replay || {};
    const on = !!rp.active;
    ['btnStepBack', 'btnPlayPause', 'btnStepFwd', 'btnExitReplay'].forEach(id => {
      const el = document.getElementById(id);
      if (el && effectiveCount() > 1) el.disabled = !on;
    });
    const statusEl = document.getElementById('replayStatus');
    if (statusEl && state.activePane === 1) {
      if (!(root.BTT2_APP || root.app)?.replay?.active) statusEl.textContent = 'Live view';
      else if (root._pane1ReplayStatus) statusEl.textContent = root._pane1ReplayStatus;
    } else if (statusEl && effectiveCount() > 1 && state.activePane > 1) {
      statusEl.textContent = rp.status || (on ? 'Replay active' : 'Live view');
    }
    const playBtn = document.getElementById('btnPlayPause');
    if (playBtn && effectiveCount() > 1 && root.BTT2UI?.icon) {
      playBtn.innerHTML = root.BTT2UI.icon(rp.playing ? 'pause' : 'play');
    }
  }

  function setActivePane(id) {
    const target = Math.max(1, Math.min(effectiveCount(), Number(id) || 1));
    if (state.activePane === target) { syncChromeToActivePane(); return; }
    // Preserve Pane 1's exact replay status label when switching focus away
    if (state.activePane === 1) {
      root._pane1ReplayStatus = document.getElementById('replayStatus')?.textContent || 'Live view';
    }
    // If user armed a drawing tool on previous pane (no draft started yet), seamlessly carry it to the tapped pane!
    const prevPane = state.activePane;
    let carriedTool = 'cursor';
    if (prevPane === 1 && root.Interaction && root.Interaction.tool !== 'cursor' && !root.Interaction.draft) {
      carriedTool = root.Interaction.tool;
      root.Interaction.setTool('cursor');
    } else if (prevPane > 1) {
      const prevSt = subCells.get(prevPane)?.iframe?.contentWindow?.BTT2SplitSelf?.getState?.();
      if (prevSt && prevSt.tool && prevSt.tool !== 'cursor') {
        carriedTool = prevSt.tool;
        sendToPane(prevPane, 'setTool', 'cursor');
      }
    }
    state.activePane = target;
    savePrefs();
    updateFocusClasses();
    if (carriedTool !== 'cursor') {
      sendActive('setTool', carriedTool);
    }
  }

  function sendToPane(paneId, cmd, arg) {
    if (paneId === 1) {
      if (cmd === 'setTf') root.setSymbolTf?.((root.BTT2_APP || root.app).symbol, arg, { section: (root.BTT2_APP || root.app).wlSection, clockMode: 'isolated' });
      else if (cmd === 'selectWlItem') root.setSymbolTf?.(arg.symbol, (root.BTT2_APP || root.app).tf?.key || '15m', { clockMode: 'isolated', section: arg.section });
      else if (cmd === 'setTool') root.Interaction?.setTool?.(arg);
      else if (cmd === 'setCursor') root.CursorUI?.apply?.(arg);
      else if (cmd === 'setMagnet') root.BTT2Drawing?.setMagnet?.(arg);
      else if (cmd === 'toggleMagnet') root.BTT2Drawing?.toggleMagnet?.();
      else if (cmd === 'undo') root.BTT2Drawing?.undo?.();
      else if (cmd === 'redo') root.BTT2Drawing?.redo?.();
      else if (cmd === 'deleteSelected') { if (root.Store?.selectedId != null) { root.Store.remove(root.Store.selectedId); root.Renderer?.render?.(); } }
      else if (cmd === 'setChartType') root.applyChartType?.(arg);
      else if (cmd === 'resetView') root.BTT2UI?.resetView?.();
      else if (cmd === 'replayStepFwd') document.getElementById('btnStepFwd')?.click();
      else if (cmd === 'replayStepBack') document.getElementById('btnStepBack')?.click();
      else if (cmd === 'replayPlayPause') document.getElementById('btnPlayPause')?.click();
      else if (cmd === 'replayExit') root.exitReplay?.();
      else if (cmd === 'replayPickOnChart') root.ReplayPicker?.start?.();
      else if (cmd === 'replayPickDate') root.startReplayAt?.(arg);
      return;
    }
    const entry = subCells.get(paneId);
    if (!entry?.iframe) return;
    if (entry.iframe.contentWindow?.BTT2SplitSelf) {
      entry.iframe.contentWindow.BTT2SplitSelf.exec(cmd, arg);
    } else {
      try { entry.iframe.contentWindow?.postMessage({ type: 'btt2-cmd', cmd, arg }, '*'); } catch (_) {}
    }
  }

  function sendActive(cmd, arg) {
    sendToPane(state.activePane, cmd, arg);
  }

  function setCount(n) {
    const cap = isPhone() ? MAX_PHONE_PANES : MAX_PC_PANES;
    state.count = Math.max(1, Math.min(cap, Number(n) || 1));
    if (state.count === 1) state.activePane = 1;
    savePrefs();
    applyLayout();
  }

  function toggle() {
    setCount(effectiveCount() > 1 ? 1 : 2);
  }

  function updateTopSplitControls() {
    const cnt = effectiveCount();
    const btn = document.getElementById('btnSplitView');
    const addBtn = document.getElementById('btnSplitAdd');
    const syncBtn = document.getElementById('btnSplitSync');
    if (btn) {
      btn.classList.toggle('active', cnt > 1);
      btn.style.background = cnt > 1 ? 'var(--accent, #2962ff)' : '';
      btn.style.color = cnt > 1 ? '#fff' : '';
      btn.title = cnt > 1 ? 'Close Split Screen (back to 1 chart)' : 'Split Screen';
    }
    if (addBtn) {
      addBtn.hidden = !(cnt > 1 && cnt < MAX_PC_PANES && !isPhone());
      addBtn.title = `Add screen (${cnt}/${MAX_PC_PANES})`;
    }
    if (syncBtn) {
      syncBtn.hidden = !(cnt > 1 && !isPhone());
    }
  }

  function openSyncMenu(anchor) {
    const cnt = effectiveCount();
    const items = [
      { label: (state.syncPair ? '✓ ' : '') + 'Sync pair across screens', run: () => { state.syncPair = !state.syncPair; savePrefs(); if (state.syncPair && (root.BTT2_APP || root.app)?.symbol) { for (const [id] of subCells) sendToPane(id, 'selectWlItem', { symbol: (root.BTT2_APP || root.app).symbol, section: (root.BTT2_APP || root.app).wlSection }); } } },
      { label: (state.syncCrosshair ? '✓ ' : '') + 'Sync crosshair', run: () => { state.syncCrosshair = !state.syncCrosshair; savePrefs(); } },
      { label: (state.syncReplay ? '✓ ' : '') + 'Sync Replay candles', run: () => { state.syncReplay = !state.syncReplay; savePrefs(); } }
    ];
    if (cnt === 2 && !isPhone()) {
      items.push('-');
      items.push({ label: state.desktopVertical2 ? 'Switch to Left / Right' : 'Switch to Top / Bottom', run: () => { state.desktopVertical2 = !state.desktopVertical2; savePrefs(); applyLayout(); } });
    }
    items.push('-');
    items.push({ label: 'Close all split screens', run: () => setCount(1) });
    if (root.BTT2UI?.anchored && anchor) root.BTT2UI.anchored(items, anchor, 'Split Options');
  }

  /** Route Watchlist click when Split Screen is active. Returns true if handled cleanly for subpane/sync. */
  function routeWatchlistClick(symbol, section) {
    if (effectiveCount() <= 1) return false;
    if (state.syncPair) {
      for (const [id] of subCells) {
        sendToPane(id, 'selectWlItem', { symbol, section });
      }
      return false; // Let Pane 1 also load normally!
    }
    if (state.activePane > 1) {
      sendToPane(state.activePane, 'selectWlItem', { symbol, section });
      return true;
    }
    return false;
  }

  /** Route Timeframe click when Split Screen is active. Returns true if handled for subpane. */
  function routeTfClick(tfKey) {
    if (effectiveCount() <= 1 || state.activePane === 1) return false;
    sendToPane(state.activePane, 'setTf', tfKey);
    return true;
  }

  /** Capture EITHER all visible split charts stitched together OR active pane only. */
  async function captureActive() {
    if (state.activePane === 1 || effectiveCount() <= 1) {
      return captureOwnPaneCanvas({ withTag: true });
    }
    const entry = subCells.get(state.activePane);
    const cap = entry?.iframe?.contentWindow?.BTT2SplitSelf?.captureCanvas?.({ withTag: true });
    return cap || captureOwnPaneCanvas({ withTag: true });
  }

  async function captureCombined() {
    const cnt = effectiveCount();
    if (cnt <= 1 || !stageEl) return captureOwnPaneCanvas({ withTag: true });
    const stageRect = stageEl.getBoundingClientRect();
    const w = Math.max(20, stageRect.width), h = Math.max(20, stageRect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const out = document.createElement('canvas');
    out.width = Math.round(w * dpr);
    out.height = Math.round(h * dpr);
    const c = out.getContext('2d');
    const dark = typeof root.Theme !== 'undefined' && root.Theme.current === 'dark';
    c.fillStyle = dark ? '#2a3140' : '#d8dce6';
    c.fillRect(0, 0, out.width, out.height);

    const pieces = [];
    const area1 = document.getElementById('chartArea');
    const c1 = captureOwnPaneCanvas({ withTag: true });
    if (area1 && c1) pieces.push({ rect: area1.getBoundingClientRect(), info: c1 });
    for (let id = 2; id <= cnt; id++) {
      const entry = subCells.get(id);
      if (!entry) continue;
      const cap = entry.iframe?.contentWindow?.BTT2SplitSelf?.captureCanvas?.({ withTag: true });
      if (cap) pieces.push({ rect: entry.cell.getBoundingClientRect(), info: cap });
    }

    const syms = [], tfs = [];
    for (const p of pieces) {
      const dx = (p.rect.left - stageRect.left) * dpr;
      const dy = (p.rect.top - stageRect.top) * dpr;
      const dw = p.rect.width * dpr;
      const dh = p.rect.height * dpr;
      c.drawImage(p.info.canvas, dx, dy, dw, dh);
      if (!syms.includes(p.info.symbol)) syms.push(p.info.symbol);
      tfs.push(p.info.tfLabel || p.info.tfKey);
    }

    return {
      canvas: out,
      symbol: syms.join('-') || 'SPLIT',
      tfLabel: tfs.join('+') || String(cnt) + 'charts'
    };
  }

  function wireParentToolbarRouting() {
    if (window._btt2SplitToolbarWired) return;
    window._btt2SplitToolbarWired = true;

    // Intercept leftToolbar drawing tools, undo/redo/delete/magnet/hide when Pane > 1 is active
    const patchTool = () => {
      if (!root.Interaction || root.Interaction._btt2SplitPatched) return;
      root.Interaction._btt2SplitPatched = true;
      const origSetTool = root.Interaction.setTool;
      root.Interaction.setTool = function (tool) {
        if (effectiveCount() > 1 && state.activePane > 1 && tool !== 'cursor') {
          sendToPane(state.activePane, 'setTool', tool);
          document.querySelectorAll('#leftToolbar .draw-btn[data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
          return;
        }
        return origSetTool.call(this, tool);
      };
    };
    patchTool();

    const hookAction = (id, fn) => {
      const el = document.getElementById(id);
      if (!el || el._splitHooked) return;
      el._splitHooked = true;
      el.addEventListener('click', (e) => {
        if (effectiveCount() > 1 && state.activePane > 1) {
          e.stopImmediatePropagation();
          e.preventDefault();
          fn();
        }
      }, true);
    };
    hookAction('btnUndo', () => sendActive('undo'));
    hookAction('btnRedo', () => sendActive('redo'));
    hookAction('btnDelete', () => sendActive('deleteSelected'));
    hookAction('magnetMode', () => sendActive('toggleMagnet'));
    hookAction('hideDrawings', () => sendActive('toggleHide'));
    hookAction('btnHaksAnalysis', () => sendActive('toggleHaks'));
    hookAction('rail-fit', () => sendActive('resetView'));
    hookAction('cursorMenu', null);
    document.querySelectorAll('[data-cursor]').forEach(b => {
      b.addEventListener('click', (e) => {
        if (effectiveCount() > 1 && state.activePane > 1) {
          e.stopImmediatePropagation();
          sendActive('setCursor', b.dataset.cursor);
        }
      }, true);
    });

    // Route bottom Replay bar to whichever split pane is active (so Replay stays independent per box!)
    const routeReplayBtn = (id, cmd) => {
      const el = document.getElementById(id);
      if (!el || el._replaySplitHooked) return;
      el._replaySplitHooked = true;
      el.addEventListener('click', (e) => {
        if (effectiveCount() > 1 && state.activePane > 1 && !state.syncReplay) {
          e.stopImmediatePropagation();
          e.preventDefault();
          sendActive(cmd);
        }
      }, true);
    };
    routeReplayBtn('btnStepFwd', 'replayStepFwd');
    routeReplayBtn('btnStepBack', 'replayStepBack');
    routeReplayBtn('btnPlayPause', 'replayPlayPause');
    routeReplayBtn('btnExitReplay', 'replayExit');

    const pickOnChartBtn = document.getElementById('replayOnChart');
    if (pickOnChartBtn && !pickOnChartBtn._replaySplitHooked) {
      pickOnChartBtn._replaySplitHooked = true;
      pickOnChartBtn.addEventListener('click', (e) => {
        if (effectiveCount() > 1 && state.activePane > 1 && !state.syncReplay) {
          e.stopImmediatePropagation();
          e.preventDefault();
          document.getElementById('replayChoice').style.display = 'none';
          sendActive('replayPickOnChart');
        }
      }, true);
    }

    const pickDateBtn = document.getElementById('replayByDate');
    const dateInp = document.getElementById('replayDateInput');
    if (pickDateBtn && dateInp && !pickDateBtn._replaySplitHooked) {
      pickDateBtn._replaySplitHooked = true;
      pickDateBtn.addEventListener('click', (e) => {
        if (effectiveCount() > 1 && state.activePane > 1 && !state.syncReplay) {
          e.stopImmediatePropagation();
          e.preventDefault();
          document.getElementById('replayChoice').style.display = 'none';
          const entry = subCells.get(state.activePane);
          const bounds = entry?.iframe?.contentWindow?.BTT2SplitSelf?.getReplayBounds?.();
          if (bounds?.minDate) dateInp.min = bounds.minDate;
          if (bounds?.maxDate) dateInp.max = bounds.maxDate;
          if (dateInp.showPicker) dateInp.showPicker(); else dateInp.click();
        }
      }, true);
      dateInp.addEventListener('change', (e) => {
        if (effectiveCount() > 1 && state.activePane > 1 && !state.syncReplay) {
          e.stopImmediatePropagation();
          const v = dateInp.value;
          if (v) sendActive('replayPickDate', Math.floor(new Date(v + 'T00:00:00Z').getTime() / 1000));
        }
      }, true);
    }

    const speedEl = document.getElementById('speedSel');
    if (speedEl && !speedEl._replaySplitHooked) {
      speedEl._replaySplitHooked = true;
      speedEl.addEventListener('change', (e) => {
        const v = speedEl.value;
        if (effectiveCount() > 1 && state.activePane > 1 && !state.syncReplay && !v.startsWith('tz:')) {
          e.stopImmediatePropagation();
          sendActive('replaySpeed', v);
        }
      }, true);
    }
  }

  function buildParentDOM() {
    const area1 = document.getElementById('chartArea');
    const body = document.getElementById('body');
    if (!area1 || !body || document.getElementById('chartStage')) return;

    injectStyles();
    stageEl = document.createElement('div');
    stageEl.id = 'chartStage';
    area1.before(stageEl);
    stageEl.appendChild(area1);

    badge1El = document.createElement('div');
    badge1El.id = 'pane1Badge';
    area1.appendChild(badge1El);

    area1.addEventListener('pointerdown', () => {
      if (effectiveCount() > 1) setActivePane(1);
    }, true);

    // Clean layout SVG icon button in Topbar (NO "2x" text!)
    const shotBtn = document.getElementById('btnScreenshot');
    const anchor = shotBtn || document.getElementById('btnTheme');
    if (anchor && !document.getElementById('btnSplitView')) {
      const btn = document.createElement('button');
      btn.id = 'btnSplitView';
      btn.type = 'button';
      btn.className = 'top-action';
      btn.title = 'Split Screen';
      btn.setAttribute('aria-label', 'Split Screen');
      btn.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="4" x2="12" y2="20"/></svg>`;
      btn.onclick = () => toggle();

      const addBtn = document.createElement('button');
      addBtn.id = 'btnSplitAdd';
      addBtn.type = 'button';
      addBtn.className = 'top-action';
      addBtn.textContent = '+';
      addBtn.hidden = true;
      addBtn.style.fontWeight = '800';
      addBtn.onclick = () => setCount(effectiveCount() + 1);

      const syncBtn = document.createElement('button');
      syncBtn.id = 'btnSplitSync';
      syncBtn.type = 'button';
      syncBtn.className = 'top-action';
      syncBtn.textContent = 'Sync';
      syncBtn.hidden = true;
      syncBtn.onclick = () => openSyncMenu(syncBtn);

      anchor.before(btn, addBtn, syncBtn);
    }

    window.addEventListener('message', (ev) => {
      const d = ev?.data;
      if (!d) return;
      if (d.type === 'btt2-pane-focus' && d.paneId >= 2) {
        setActivePane(d.paneId);
      } else if (d.type === 'btt2-pane-state' && d.paneId >= 2) {
        const entry = subCells.get(d.paneId);
        if (entry) {
          entry.state = { ...entry.state, ...d };
          if (state.activePane === d.paneId) syncChromeToActivePane();
        }
      }
    });

    window.addEventListener('btt2-chart-change', () => {
      if (effectiveCount() > 1) {
        updatePaneBadge(badge1El, (root.BTT2_APP || root.app)?.symbol || 'EURUSD', (root.BTT2_APP || root.app)?.tf?.label || (root.BTT2_APP || root.app)?.tf?.key || '15m', (root.BTT2_APP || root.app)?.wlSection || 'pairs');
        syncChromeToActivePane();
      }
    });

    const hookPane1Crosshair = () => {
      if (!(root.BTT2_APP || root.app)?.chart?.subscribeCrosshairMove) { setTimeout(hookPane1Crosshair, 300); return; }
      (root.BTT2_APP || root.app).chart.subscribeCrosshairMove((param) => {
        if (effectiveCount() <= 1 || !state.syncCrosshair || syncingCrosshair || !param?.time) return;
        syncChan?.postMessage({ type: 'crosshair', paneId: 1, time: param.time, enabled: true });
      });
    };
    hookPane1Crosshair();

    if (syncChan) {
      syncChan.addEventListener('message', (ev) => {
        const d = ev?.data;
        if (!d || d.paneId === 1) return;
        if (d.type === 'crosshair' && effectiveCount() > 1 && state.syncCrosshair && (root.BTT2_APP || root.app)?.chart && typeof root.activePriceSeries === 'function') {
          if (syncingCrosshair) return;
          syncingCrosshair = true;
          try {
            const bars = (root.BTT2_APP || root.app).renderedBars || [];
            if (bars.length && Number.isFinite(d.time)) {
              let best = bars[0];
              for (let i = bars.length - 1; i >= 0; i--) {
                if (bars[i].time <= d.time) { best = bars[i]; break; }
              }
              if (best) (root.BTT2_APP || root.app).chart.setCrosshairPosition(best.close, best.time, root.activePriceSeries());
            }
          } catch (_) {}
          syncingCrosshair = false;
        } else if (d.type === 'trades-updated') {
          root.Renderer?.render?.();
        }
      });
    }

    setInterval(() => {
      const cnt = effectiveCount();
      if (cnt <= 1) return;
      const themeCur = typeof root.Theme !== 'undefined' ? root.Theme.current : 'dark';
      if (themeCur !== lastThemeSig) {
        lastThemeSig = themeCur;
        syncChan?.postMessage({ type: 'theme', paneId: 1, theme: themeCur });
      }
      if (state.syncReplay && (root.BTT2_APP || root.app)?.replay) {
        const sig = `${(root.BTT2_APP || root.app).replay.active}|${(root.BTT2_APP || root.app).replay.clockTime}`;
        if (sig !== lastClockSig) {
          lastClockSig = sig;
          syncChan?.postMessage({
            type: 'replay-clock', paneId: 1, enabled: true,
            active: !!(root.BTT2_APP || root.app).replay.active, clockTime: (root.BTT2_APP || root.app).replay.clockTime
          });
        }
      }
      updatePaneBadge(badge1El, (root.BTT2_APP || root.app)?.symbol || 'EURUSD', (root.BTT2_APP || root.app)?.tf?.label || (root.BTT2_APP || root.app)?.tf?.key || '15m', (root.BTT2_APP || root.app)?.wlSection || 'pairs');
    }, 250);

    window.addEventListener('resize', () => { if (effectiveCount() > 1 || subCells.size > 0) applyLayout(); });
    wireParentToolbarRouting();
    applyLayout();
  }

  root.BTT2Split = {
    isSubpane: false,
    paneId: 1,
    state: () => ({ ...state, count: effectiveCount() }),
    isEnabled: () => effectiveCount() > 1,
    getCount: effectiveCount,
    getActivePane: () => state.activePane,
    getActivePaneState,
    setActivePane,
    setCount,
    toggle,
    syncChrome: syncChromeToActivePane,
    getSubpaneApps: () => {
      const list = [];
      for (const [id, entry] of subCells) {
        const w = entry?.iframe?.contentWindow;
        const a = w?.BTT2_APP || w?.app;
        if (a) list.push({ paneId: id, win: w, app: a });
      }
      return list;
    },
    routeWatchlistClick,
    routeTfClick,
    sendActive,
    sendToPane,
    openSyncMenu,
    captureActive,
    captureCombined,
    captureOwnPaneCanvas
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(buildParentDOM, 320));
    else setTimeout(buildParentDOM, 320);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
