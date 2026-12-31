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
          if (item) {
            Promise.resolve(root.Observations.open(item)).finally(() => setTimeout(emitStateToParent, 80));
            return;
          }
        }
        else if (cmd === 'toggleHaks') document.getElementById('btnHaksAnalysis')?.click();
        else if (cmd === 'replayStepFwd') { const b = document.getElementById('btnStepFwd'); if (b && (root.BTT2_APP || root.app)?.replay?.active) { b.disabled = false; b.click(); } }
        else if (cmd === 'replayStepBack') { const b = document.getElementById('btnStepBack'); if (b && (root.BTT2_APP || root.app)?.replay?.active) { b.disabled = false; b.click(); } }
        else if (cmd === 'replayPlayPause') { const b = document.getElementById('btnPlayPause'); if (b && (root.BTT2_APP || root.app)?.replay?.active) { b.disabled = false; b.click(); } }
        else if (cmd === 'replayExit') root.exitReplay?.();
        else if (cmd === 'replayPickOnChart') root.ReplayPicker?.start?.();
        else if (cmd === 'replayPickDate') root.startReplayAt?.(arg);
        else if (cmd === 'replaySpeed') {
          const sel = document.getElementById('speedSel');
          if (sel) { sel.value = String(arg); sel.dispatchEvent(new Event('change')); }
        }
        else if (cmd === 'saveSession') {
          try { root.Observations?.capture?.(); root.Store?.save?.(); root.Session?.save?.(); } catch (_) {}
        }
        else if (cmd === 'resize') {
          const area = document.getElementById('chartArea');
          if (area && st?.chart) {
            st.chart.resize(area.clientWidth, area.clientHeight);
            root.Renderer?.resize?.();
            root.Renderer?.render?.();
          }
        }
        else if (cmd === 'syncOfflineMode') {
          try {
            if (root.OfflineData && typeof root.OfflineData.setOfflineMode === 'function') {
              root.OfflineData.setOfflineMode(!!arg?.on, { fromParent: true });
            }
          } catch (_) {}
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
    syncReplay: false,   // Independent per split pane by default!
    ratios: { col2: 0.5, row2: 0.5, col3: 0.5, row3: 0.5, col4: 0.5, row4: 0.5, row5: 0.5, top5: 0.5, bot5a: 0.3333, bot5b: 0.3333 }
  };
  const DEFAULT_RATIOS = { col2: 0.5, row2: 0.5, col3: 0.5, row3: 0.5, col4: 0.5, row4: 0.5, row5: 0.5, top5: 0.5, bot5a: 0.3333, bot5b: 0.3333 };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      state.desktopVertical2 = !!saved.desktopVertical2;
      state.syncPair = !!saved.syncPair;
      state.syncCrosshair = saved.syncCrosshair !== false;
      state.syncReplay = !!saved.syncReplay;
      if (saved.ratios && typeof saved.ratios === 'object') {
        state.ratios = { ...DEFAULT_RATIOS, ...saved.ratios };
      }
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

      #chartStage.is-resizing iframe{pointer-events:none!important}
      .split-resizer{position:absolute;z-index:41;touch-action:none;user-select:none;background:rgba(41,98,255,0.14);transition:background .12s}
      .split-resizer:hover,.split-resizer.dragging{background:rgba(41,98,255,0.48)}
      .split-resizer.col{top:0;bottom:0;width:10px;margin-left:-5px;cursor:col-resize;z-index:42}
      .split-resizer.row{left:0;right:0;height:10px;margin-top:-5px;cursor:row-resize;z-index:41}
      .split-resizer::after{content:'';position:absolute;inset:0;margin:auto;border-radius:3px;background:rgba(41,98,255,0.72);opacity:.78;transition:opacity .12s,transform .12s}
      .split-resizer.col::after{width:3px;height:40px}
      .split-resizer.row::after{height:3px;width:40px}
      .split-resizer:hover::after,.split-resizer.dragging::after{opacity:1;background:#2962ff;transform:scale(1.15)}
      #chartStage:not(.split-on) .split-resizer{display:none!important}
      @media(pointer:coarse),(max-width:900px){
        .split-resizer.col{width:22px;margin-left:-11px}
        .split-resizer.row{height:22px;margin-top:-11px}
      }

      #chartStage #chartArea{order:0!important;position:relative!important;width:100%!important;height:100%!important;min-width:0;min-height:0}
      #chartStage.split-on #chartArea{overflow:hidden!important}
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

    // Mount / trim subpane cells (2..cnt) BEFORE sizing grid tracks so all panes receive explicit placement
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

    applyGridSizes();
    updateFocusClasses();
    updateTopSplitControls();
    renderResizers();
    updatePaneBadge(badge1El, (root.BTT2_APP || root.app)?.symbol || 'EURUSD', (root.BTT2_APP || root.app)?.tf?.label || (root.BTT2_APP || root.app)?.tf?.key || '15m', (root.BTT2_APP || root.app)?.wlSection || 'pairs');

    resizeAllCharts();
  }

  function clampRatio(v, min = 0.15, max = 0.85) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0.5;
  }

  function ensureRatios() {
    if (!state.ratios || typeof state.ratios !== 'object') {
      state.ratios = { ...DEFAULT_RATIOS };
    } else {
      for (const k of Object.keys(DEFAULT_RATIOS)) {
        if (!Number.isFinite(Number(state.ratios[k]))) state.ratios[k] = DEFAULT_RATIOS[k];
      }
    }
    return state.ratios;
  }

  function applyGridSizes() {
    if (!stageEl) return;
    const cnt = effectiveCount();
    const r = ensureRatios();
    if (cnt <= 1) {
      stageEl.style.gridTemplateColumns = '';
      stageEl.style.gridTemplateRows = '';
      for (const el of stageEl.children) {
        if (el.id === 'chartArea' || el.classList.contains('split-cell')) {
          el.style.gridColumn = '';
          el.style.gridRow = '';
        }
      }
      return;
    }
    // Use minmax(0, Xfr) so CSS Grid subtracts the 2px gap before splitting and never lets intrinsic content block shrink
    const trk = (frac) => `minmax(0, ${Math.max(0.02, Number(frac) || 0.02).toFixed(4)}fr)`;
    if (cnt === 2) {
      const vert = isPhone() ? isPortraitPhone() : !!state.desktopVertical2;
      if (vert) {
        const a = clampRatio(r.row2);
        stageEl.style.gridTemplateColumns = 'minmax(0, 1fr)';
        stageEl.style.gridTemplateRows = `${trk(a)} ${trk(1 - a)}`;
      } else {
        const a = clampRatio(r.col2);
        stageEl.style.gridTemplateColumns = `${trk(a)} ${trk(1 - a)}`;
        stageEl.style.gridTemplateRows = 'minmax(0, 1fr)';
      }
      for (const el of stageEl.children) {
        if (el.id === 'chartArea' || el.classList.contains('split-cell')) {
          el.style.gridColumn = '';
          el.style.gridRow = '';
        }
      }
    } else if (cnt === 3) {
      const c = clampRatio(r.col3), row = clampRatio(r.row3);
      stageEl.style.gridTemplateColumns = `${trk(c)} ${trk(1 - c)}`;
      stageEl.style.gridTemplateRows = `${trk(row)} ${trk(1 - row)}`;
      const a1 = document.getElementById('chartArea');
      if (a1) { a1.style.gridColumn = '1'; a1.style.gridRow = '1 / span 2'; }
      for (const [id, entry] of subCells) {
        entry.cell.style.gridColumn = '2';
        entry.cell.style.gridRow = id === 2 ? '1' : '2';
      }
    } else if (cnt === 4) {
      const c = clampRatio(r.col4), row = clampRatio(r.row4);
      stageEl.style.gridTemplateColumns = `${trk(c)} ${trk(1 - c)}`;
      stageEl.style.gridTemplateRows = `${trk(row)} ${trk(1 - row)}`;
      for (const el of stageEl.children) {
        if (el.id === 'chartArea' || el.classList.contains('split-cell')) {
          el.style.gridColumn = '';
          el.style.gridRow = '';
        }
      }
    } else if (cnt === 5) {
      const row = clampRatio(r.row5);
      const top = clampRatio(r.top5);
      const b1 = clampRatio(r.bot5a, 0.15, 0.70);
      const b2 = clampRatio(r.bot5b, 0.15, Math.max(0.15, 0.85 - b1));
      const pts = [0, top, b1, b1 + b2, 1].map(x => Number(x.toFixed(4))).sort((x, y) => x - y);
      const cuts = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        if (pts[i] - cuts[cuts.length - 1] >= 0.005) cuts.push(pts[i]);
      }
      if (cuts[cuts.length - 1] < 0.995) cuts[cuts.length - 1] = 1;
      const spans = [];
      for (let i = 0; i < cuts.length - 1; i++) {
        spans.push(Math.max(0.02, cuts[i + 1] - cuts[i]));
      }
      stageEl.style.gridTemplateColumns = spans.map(trk).join(' ');
      stageEl.style.gridTemplateRows = `${trk(row)} ${trk(1 - row)}`;
      const colOf = (val) => {
        let bestIdx = 0, bestDist = Infinity;
        for (let i = 0; i < cuts.length; i++) {
          const d = Math.abs(cuts[i] - val);
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        return bestIdx + 1;
      };
      const endCol = cuts.length;
      const midTop = Math.max(2, Math.min(endCol - 1, colOf(top)));
      const cB1End = Math.max(2, Math.min(endCol - 2, colOf(b1)));
      const cB2End = Math.max(cB1End + 1, Math.min(endCol - 1, colOf(b1 + b2)));
      const a1 = document.getElementById('chartArea');
      if (a1) { a1.style.gridColumn = `1 / ${midTop}`; a1.style.gridRow = '1'; }
      const p2 = subCells.get(2)?.cell; if (p2) { p2.style.gridColumn = `${midTop} / ${endCol}`; p2.style.gridRow = '1'; }
      const p3 = subCells.get(3)?.cell; if (p3) { p3.style.gridColumn = `1 / ${cB1End}`; p3.style.gridRow = '2'; }
      const p4 = subCells.get(4)?.cell; if (p4) { p4.style.gridColumn = `${cB1End} / ${cB2End}`; p4.style.gridRow = '2'; }
      const p5 = subCells.get(5)?.cell; if (p5) { p5.style.gridColumn = `${cB2End} / ${endCol}`; p5.style.gridRow = '2'; }
    }
  }

  let _resizeRafId = 0;
  function syncChartsImmediate() {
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
  }

  function resizeAllCharts(immediate = false) {
    if (immediate) syncChartsImmediate();
    if (_resizeRafId) cancelAnimationFrame(_resizeRafId);
    _resizeRafId = requestAnimationFrame(() => {
      _resizeRafId = 0;
      syncChartsImmediate();
    });
  }

  function renderResizers() {
    if (!stageEl) return;
    stageEl.querySelectorAll('.split-resizer').forEach(el => el.remove());
    const cnt = effectiveCount();
    if (cnt <= 1) return;
    const r = ensureRatios();

    const addHandle = (axis, posStyle, onMove, onReset) => {
      const h = document.createElement('div');
      h.className = `split-resizer ${axis}`;
      Object.assign(h.style, posStyle);
      h.title = 'Drag to resize panes · Double-click to reset';
      h.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        h.classList.add('dragging');
        stageEl.classList.add('is-resizing');
        try { h.setPointerCapture(e.pointerId); } catch (_) {}
        const move = (ev) => {
          const rect = stageEl.getBoundingClientRect();
          const fx = rect.width > 0 ? (ev.clientX - rect.left) / rect.width : 0.5;
          const fy = rect.height > 0 ? (ev.clientY - rect.top) / rect.height : 0.5;
          onMove(fx, fy);
          applyGridSizes();
          positionResizers();
          resizeAllCharts(true);
        };
        const up = () => {
          h.classList.remove('dragging');
          stageEl.classList.remove('is-resizing');
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          savePrefs();
          resizeAllCharts(true);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      };
      h.ondblclick = (e) => {
        e.stopPropagation();
        onReset();
        savePrefs();
        applyGridSizes();
        renderResizers();
        resizeAllCharts(true);
      };
      stageEl.appendChild(h);
      return h;
    };

    const handles = [];
    if (cnt === 2) {
      const vert = isPhone() ? isPortraitPhone() : !!state.desktopVertical2;
      if (vert) {
        handles.push({ el: addHandle('row', { top: `${r.row2 * 100}%` }, (_, fy) => { r.row2 = clampRatio(fy); }, () => { r.row2 = 0.5; }), sync: (el) => { el.style.top = `${r.row2 * 100}%`; } });
      } else {
        handles.push({ el: addHandle('col', { left: `${r.col2 * 100}%` }, (fx) => { r.col2 = clampRatio(fx); }, () => { r.col2 = 0.5; }), sync: (el) => { el.style.left = `${r.col2 * 100}%`; } });
      }
    } else if (cnt === 3) {
      handles.push({ el: addHandle('col', { left: `${r.col3 * 100}%` }, (fx) => { r.col3 = clampRatio(fx); }, () => { r.col3 = 0.5; }), sync: (el) => { el.style.left = `${r.col3 * 100}%`; } });
      handles.push({ el: addHandle('row', { top: `${r.row3 * 100}%`, left: `calc(${r.col3 * 100}% + 6px)`, right: '0' }, (_, fy) => { r.row3 = clampRatio(fy); }, () => { r.row3 = 0.5; }), sync: (el) => { el.style.top = `${r.row3 * 100}%`; el.style.left = `calc(${r.col3 * 100}% + 6px)`; } });
    } else if (cnt === 4) {
      handles.push({ el: addHandle('col', { left: `${r.col4 * 100}%` }, (fx) => { r.col4 = clampRatio(fx); }, () => { r.col4 = 0.5; }), sync: (el) => { el.style.left = `${r.col4 * 100}%`; } });
      handles.push({ el: addHandle('row', { top: `${r.row4 * 100}%` }, (_, fy) => { r.row4 = clampRatio(fy); }, () => { r.row4 = 0.5; }), sync: (el) => { el.style.top = `${r.row4 * 100}%`; } });
    } else if (cnt === 5) {
      handles.push({ el: addHandle('row', { top: `${r.row5 * 100}%` }, (_, fy) => { r.row5 = clampRatio(fy); }, () => { r.row5 = 0.5; }), sync: (el) => { el.style.top = `${r.row5 * 100}%`; } });
      handles.push({ el: addHandle('col', { left: `${r.top5 * 100}%`, bottom: `${(1 - r.row5) * 100}%` }, (fx) => { r.top5 = clampRatio(fx); }, () => { r.top5 = 0.5; }), sync: (el) => { el.style.left = `${r.top5 * 100}%`; el.style.bottom = `${(1 - r.row5) * 100}%`; } });
      handles.push({ el: addHandle('col', { left: `${r.bot5a * 100}%`, top: `${r.row5 * 100}%` }, (fx) => { r.bot5a = clampRatio(fx, 0.15, Math.min(0.7, r.bot5a + r.bot5b - 0.15)); }, () => { r.bot5a = 0.3333; r.bot5b = 0.3333; }), sync: (el) => { el.style.left = `${r.bot5a * 100}%`; el.style.top = `${r.row5 * 100}%`; } });
      handles.push({ el: addHandle('col', { left: `${(r.bot5a + r.bot5b) * 100}%`, top: `${r.row5 * 100}%` }, (fx) => { r.bot5b = clampRatio(fx - r.bot5a, 0.15, 0.85 - r.bot5a); }, () => { r.bot5a = 0.3333; r.bot5b = 0.3333; }), sync: (el) => { el.style.left = `${(r.bot5a + r.bot5b) * 100}%`; el.style.top = `${r.row5 * 100}%`; } });
    }

    function positionResizers() {
      for (const h of handles) h.sync(h.el);
    }
  }

  function closeSubpane(id) {
    const cnt = effectiveCount();
    if (cnt <= 1) return;
    if (id <= cnt) {
      for (const [pid] of subCells) sendToPane(pid, 'saveSession');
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
    document.querySelectorAll('#observationRows_1 .obs-row, #observationRows_2 .obs-row, .observation-rows .obs-row').forEach(row => {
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
    try { root.BTT2Challenge?.refreshBar?.(); } catch (_) {}
  }

  function setActivePane(id) {
    const target = Math.max(1, Math.min(effectiveCount(), Number(id) || 1));
    if (state.activePane === target) { syncChromeToActivePane(); return; }
    if (state.activePane > 1) sendToPane(state.activePane, 'saveSession');
    else try { root.Session?.save?.(); } catch (_) {}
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
    for (const [pid] of subCells) sendToPane(pid, 'saveSession');
    try { root.Session?.save?.(); } catch (_) {}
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
    items.push({ label: 'Reset split sizes', run: () => { state.ratios = { ...DEFAULT_RATIOS }; savePrefs(); applyLayout(); } });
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
    hookAction('btnPickStart', () => {
      const menu = document.getElementById('replayChoice');
      const btn = document.getElementById('btnPickStart');
      if (!menu || !btn) return;
      const b = btn.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(window.innerWidth - 220, b.left)) + 'px';
      menu.style.bottom = (window.innerHeight - b.top + 4) + 'px';
      menu.style.display = menu.style.display === 'block' ? 'none' : 'block';
    });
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
