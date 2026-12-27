/* BTT 2 Split-Screen Dual Chart: 2 timeframes or 2 pairs, synced Replay, PC + Phone layout. */
(function (root) {
  'use strict';

  const STATE_KEY = 'btt2_split_state_v1';
  let state = { enabled: false, symbol: 'EURUSD', tf: '4h', syncPair: true, verticalDesktop: false, splitPct: 50, activePane: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (saved && typeof saved === 'object') state = { ...state, ...saved };
  } catch (_) {}

  let stageEl = null, pane2El = null, resizerEl = null, chart2Container = null, canvas2 = null;
  let chart2 = null, series2 = null, devSeries2 = null, fullData2 = [], renderedBars2 = [];
  let lastClockSeen = null, lastMainSym = null, lastTheme = null, loadSeq2 = 0, syncingCrosshair = false;

  const isMobileLayout = () => matchMedia('(max-width: 900px) and (orientation: portrait)').matches || matchMedia('(max-width: 680px)').matches;
  const saveState = () => { try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (_) {} };

  function injectStyles() {
    if (document.getElementById('btt2SplitStyles')) return;
    const st = document.createElement('style');
    st.id = 'btt2SplitStyles';
    st.textContent = `
      #chartStage { order: 1; flex: 1; display: flex; flex-direction: row; min-width: 0; min-height: 0; position: relative; overflow: hidden; }
      #chartStage #chartArea { order: 0 !important; flex: 1; }
      #chartStage.stack-vertical { flex-direction: column; }
      #chartStage.split-on #chartArea, #chartStage.split-on #chartPane2 { outline: 1px solid transparent; }
      #chartStage.split-on.focus-1 #chartArea { box-shadow: inset 0 0 0 1.5px var(--accent, #2962ff); }
      #chartStage.split-on.focus-2 #chartPane2 { box-shadow: inset 0 0 0 1.5px var(--accent, #2962ff); }
      #chartPane2 { display: none; position: relative; min-width: 0; min-height: 0; background: var(--bg); flex: 1 1 50%; flex-direction: column; }
      #chartStage.split-on #chartPane2 { display: flex; }
      #splitResizer { display: none; flex: 0 0 5px; background: var(--border, #2a3140); cursor: col-resize; z-index: 25; transition: background .15s; }
      #splitResizer:hover, #splitResizer.dragging { background: var(--accent, #2962ff); }
      #chartStage.split-on #splitResizer { display: block; }
      #chartStage.stack-vertical #splitResizer { cursor: row-resize; flex: 0 0 5px; }
      #pane2Bar { display: flex; align-items: center; gap: 6px; padding: 4px 8px; min-height: 34px; border-bottom: 1px solid var(--border); background: var(--panel-2, var(--panel)); font-size: 11px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; z-index: 15; }
      #pane2Bar select { background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 4px; padding: 3px 6px; font-size: 11px; min-height: 26px; }
      #pane2Bar button, #pane2Bar label { font-size: 11px; color: var(--text); background: none; border: 1px solid var(--border); border-radius: 4px; padding: 3px 7px; cursor: pointer; white-space: nowrap; min-height: 26px; display: inline-flex; align-items: center; gap: 4px; }
      #pane2Bar button.active { background: var(--accent, #2962ff); color: #fff; border-color: var(--accent, #2962ff); }
      #pane2Body { position: relative; flex: 1; min-height: 0; min-width: 0; }
      #chart2Container, #drawCanvas2 { position: absolute; inset: 0; width: 100%; height: 100%; }
      #drawCanvas2 { pointer-events: none; z-index: 5; }
      #pane2Ohlc { margin-left: auto; color: var(--text-dim); font-size: 10px; white-space: nowrap; font-variant-numeric: tabular-nums; }
      @media (max-width: 900px) {
        #pane2Ohlc { display: none; }
        #pane2Bar { padding: 3px 6px; gap: 4px; min-height: 30px; }
        #pane2Bar button, #pane2Bar select, #pane2Bar label { min-height: 24px; padding: 2px 5px; font-size: 10px; }
      }
    `;
    document.head.appendChild(st);
  }

  function applyStageLayout() {
    if (!stageEl || !pane2El) return;
    const area1 = document.getElementById('chartArea');
    const useVert = isMobileLayout() || !!state.verticalDesktop;
    stageEl.classList.toggle('split-on', !!state.enabled);
    stageEl.classList.toggle('stack-vertical', useVert);
    stageEl.classList.toggle('focus-1', state.activePane === 1);
    stageEl.classList.toggle('focus-2', state.activePane === 2);

    if (area1) {
      if (state.enabled) {
        area1.style.flex = `0 0 ${Math.max(25, Math.min(75, state.splitPct))}%`;
        pane2El.style.flex = '1 1 0%';
      } else {
        area1.style.flex = '1 1 auto';
      }
    }
    requestAnimationFrame(() => {
      resizeCharts();
    });
  }

  function resizeCharts() {
    try {
      const area1 = document.getElementById('chartArea');
      if (area1 && root.app?.chart) {
        root.app.chart.resize(area1.clientWidth, area1.clientHeight);
        root.Renderer?.resize?.();
        root.Renderer?.render?.();
      }
      if (state.enabled && pane2El && chart2 && chart2Container) {
        const bw = Math.max(10, chart2Container.clientWidth);
        const bh = Math.max(10, chart2Container.clientHeight);
        chart2.resize(bw, bh);
        if (canvas2) {
          const dpr = window.devicePixelRatio || 1;
          canvas2.width = Math.round(bw * dpr);
          canvas2.height = Math.round(bh * dpr);
        }
        drawPane2Overlay();
      }
    } catch (_) {}
  }

  function ensureChart2() {
    if (chart2 || !chart2Container || typeof LightweightCharts === 'undefined') return;
    const dark = typeof Theme !== 'undefined' && Theme.current === 'dark';
    lastTheme = dark ? 'dark' : 'light';
    const isNy = () => (typeof hasNyDailySession === 'function' ? hasNyDailySession(state.symbol) : false);
    const tz = () => (typeof chartTimezone !== 'undefined' ? chartTimezone : 'UTC');
    chart2 = LightweightCharts.createChart(chart2Container, {
      layout: { background: { type: 'solid', color: dark ? '#0f1218' : '#ffffff' }, textColor: dark ? '#dfe3eb' : '#131722' },
      localization: { locale: 'en-GB', timeFormatter: (t) => typeof BttTime !== 'undefined' ? BttTime.crosshair(t, state.tf, isNy(), tz()) : String(t) },
      grid: { vertLines: { color: dark ? '#202631' : '#eef0f3' }, horzLines: { color: dark ? '#202631' : '#eef0f3' } },
      timeScale: {
        borderColor: dark ? '#2a3140' : '#e0e3eb',
        timeVisible: true, secondsVisible: false, rightOffset: 0, barSpacing: 6, minBarSpacing: 0.5,
        tickMarkFormatter: (t, type) => typeof BttTime !== 'undefined' ? BttTime.tick(t, type, state.tf, isNy(), tz()) : ''
      },
      rightPriceScale: { borderColor: dark ? '#2a3140' : '#e0e3eb', autoScale: true, scaleMargins: { top: 0.1, bottom: 0.1 } },
      crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
      handleScroll: true,
      handleScale: true,
    });
    series2 = chart2.addSeries(LightweightCharts.CandlestickSeries, {
      upColor: '#26a69a', downColor: '#ef5350',
      borderVisible: true, borderUpColor: '#26a69a', borderDownColor: '#ef5350',
      wickUpColor: '#26a69a', wickDownColor: '#ef5350'
    });
    devSeries2 = chart2.addSeries(LightweightCharts.CandlestickSeries, {
      upColor: 'rgba(38,166,154,0.45)', downColor: 'rgba(239,83,80,0.45)',
      borderVisible: true, borderUpColor: 'rgba(38,166,154,0.55)', borderDownColor: 'rgba(239,83,80,0.55)',
      wickUpColor: 'rgba(38,166,154,0.55)', wickDownColor: 'rgba(239,83,80,0.55)'
    });

    chart2.timeScale().subscribeVisibleLogicalRangeChange(() => requestAnimationFrame(drawPane2Overlay));
    chart2.subscribeCrosshairMove(param => {
      const box = document.getElementById('pane2Ohlc');
      if (box && param?.time) {
        const d = param.seriesData?.get(series2) || param.seriesData?.get(devSeries2) || renderedBars2.find(b => b.time === param.time);
        if (d && d.open != null) {
          const p = typeof BTT2Instruments !== 'undefined' ? BTT2Instruments.precisionFor(state.symbol) : 2;
          box.textContent = `O ${d.open.toFixed(p)}  H ${d.high.toFixed(p)}  L ${d.low.toFixed(p)}  C ${d.close.toFixed(p)}`;
        }
      } else if (box) box.textContent = '';

      if (!syncingCrosshair && param?.time && root.app?.chart?.setCrosshairPosition) {
        syncingCrosshair = true;
        try {
          const d = renderedBars2.find(b => b.time === param.time);
          if (d && typeof activePriceSeries === 'function') {
            root.app.chart.setCrosshairPosition(d.close, param.time, activePriceSeries());
          }
        } catch (_) {}
        syncingCrosshair = false;
      }
    });

    if (root.app?.chart?.subscribeCrosshairMove) {
      root.app.chart.subscribeCrosshairMove(param => {
        if (!state.enabled || syncingCrosshair || !chart2 || !series2 || !param?.time) return;
        syncingCrosshair = true;
        try {
          const target = nearestBar(renderedBars2, param.time);
          if (target) chart2.setCrosshairPosition(target.close, target.time, series2);
        } catch (_) {}
        syncingCrosshair = false;
      });
    }
  }

  function nearestBar(bars, time) {
    if (!bars || !bars.length) return null;
    let best = null;
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i].time <= time) { best = bars[i]; break; }
    }
    return best || bars[0];
  }

  async function loadPane2Data() {
    if (!state.enabled) return;
    ensureChart2();
    const seq = ++loadSeq2;
    try {
      const sym = state.syncPair && root.app?.symbol ? root.app.symbol : state.symbol;
      state.symbol = sym;
      const rows = await root.loadCsv(sym, state.tf, { full: !!root.app?.replay?.active });
      if (seq !== loadSeq2) return;
      fullData2 = rows || [];
      const prec = typeof BTT2Instruments !== 'undefined' ? BTT2Instruments.precisionFor(sym) : 2;
      const pf = { type: 'price', precision: prec, minMove: Math.pow(10, -prec) };
      series2?.applyOptions({ priceFormat: pf });
      devSeries2?.applyOptions({ priceFormat: pf });
      renderPane2Bars(true);
      updatePane2Header();
    } catch (_) {}
  }

  function renderPane2Bars(fit) {
    if (!state.enabled || !series2 || !fullData2.length) return;
    const isRep = !!root.app?.replay?.active && Number.isFinite(root.app?.replay?.clockTime);
    let bars = fullData2;
    let devBar = null;
    if (isRep) {
      const clk = root.app.replay.clockTime;
      bars = fullData2.filter(b => b.time <= clk);
      if (bars.length > 1) {
        const lastIdx = bars.length - 1;
        const last = bars[lastIdx];
        const tfObj = (root.TIMEFRAMES || []).find(t => t.key === state.tf);
        const end = tfObj?.secs ? last.time + tfObj.secs : last.time + 86400;
        if (clk < end && root.app.replay.bars?.length) {
          // Approximate forming bar from sub-bars matching replay clock cleanly
          const sub = root.app.replay.bars;
          if (sub && sub.length && sub[sub.length - 1].time >= last.time) {
            let hi = last.open, lo = last.open, cl = last.close;
            for (const s of sub) {
              if (s.time >= last.time && s.time <= clk) {
                hi = Math.max(hi, s.high); lo = Math.min(lo, s.low); cl = s.close;
              }
            }
            devBar = { time: last.time, open: last.open, high: hi, low: lo, close: cl };
            bars = bars.slice(0, -1);
          }
        }
      }
    }
    renderedBars2 = devBar ? [...bars, devBar] : bars;
    try {
      series2.setData(bars);
      devSeries2.setData(devBar ? [devBar] : []);
      if (fit && renderedBars2.length) {
        const n = renderedBars2.length;
        chart2.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 90), to: n + 4 });
      }
    } catch (_) {}
    drawPane2Overlay();
  }

  function drawPane2Overlay() {
    if (!state.enabled || !canvas2 || !chart2 || !series2) return;
    const ctx2 = canvas2.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas2.width / dpr, h = canvas2.height / dpr;
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2.clearRect(0, 0, w, h);

    // Draw saved drawings matching Pane 2's symbol cleanly
    const sym = state.symbol;
    const shapes = [];
    try {
      const bySym = root.Store?.bySymbol || {};
      for (const [k, list] of Object.entries(bySym)) {
        if (k === sym || k.endsWith('|' + sym)) {
          for (const s of list || []) shapes.push(s);
        }
      }
    } catch (_) {}
    if (!shapes.length) return;

    const ts = chart2.timeScale();
    const xAt = t => {
      let x = ts.timeToCoordinate(t);
      if (x == null && renderedBars2.length >= 2) {
        const step = renderedBars2[1].time - renderedBars2[0].time || 900;
        const last = renderedBars2[renderedBars2.length - 1];
        const lx = ts.timeToCoordinate(last.time);
        if (lx != null) x = lx + ((t - last.time) / step) * 6;
      }
      return x;
    };
    const yAt = p => series2.priceToCoordinate(p);

    ctx2.save();
    for (const s of shapes) {
      if (s.visible === false) continue;
      if (Array.isArray(s.timeframes) && s.timeframes.length && !s.timeframes.includes(state.tf)) continue;
      const col = s.style?.color || '#2962ff';
      const lw = s.style?.width || 2;
      ctx2.strokeStyle = col; ctx2.fillStyle = col; ctx2.lineWidth = lw;
      ctx2.setLineDash(s.lineStyle === 'dashed' ? [8, 5] : s.lineStyle === 'dotted' ? [2, 4] : []);
      if ((s.type === 'trend' || s.type === 'arrow') && s.points?.length >= 2) {
        const x0 = xAt(s.points[0].time), y0 = yAt(s.points[0].price), x1 = xAt(s.points[1].time), y1 = yAt(s.points[1].price);
        if ([x0, y0, x1, y1].every(Number.isFinite)) {
          ctx2.beginPath(); ctx2.moveTo(x0, y0); ctx2.lineTo(x1, y1); ctx2.stroke();
        }
      } else if (s.type === 'hline' && s.points?.[0]) {
        const y = yAt(s.points[0].price);
        if (Number.isFinite(y)) { ctx2.beginPath(); ctx2.moveTo(0, y); ctx2.lineTo(w, y); ctx2.stroke(); }
      } else if (s.type === 'hray' && s.points?.[0]) {
        const x = xAt(s.points[0].time), y = yAt(s.points[0].price);
        if (Number.isFinite(x) && Number.isFinite(y)) { ctx2.beginPath(); ctx2.moveTo(x, y); ctx2.lineTo(w, y); ctx2.stroke(); }
      } else if (s.type === 'rect' && s.points?.length >= 2) {
        const x0 = xAt(s.points[0].time), y0 = yAt(s.points[0].price), x1 = xAt(s.points[1].time), y1 = yAt(s.points[1].price);
        if ([x0, y0, x1, y1].every(Number.isFinite)) {
          ctx2.globalAlpha = 0.14; ctx2.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
          ctx2.globalAlpha = 1; ctx2.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
        }
      }
    }
    ctx2.restore();
  }

  function updatePane2Header() {
    if (!pane2El) return;
    const symSel = pane2El.querySelector('#pane2Sym');
    const syncChk = pane2El.querySelector('#pane2Sync');
    if (symSel) symSel.value = state.symbol;
    if (syncChk) syncChk.checked = !!state.syncPair;
    pane2El.querySelectorAll('.p2-tf').forEach(b => b.classList.toggle('active', b.dataset.tf === state.tf));
    const flipBtn = pane2El.querySelector('#pane2Flip');
    if (flipBtn) flipBtn.hidden = isMobileLayout();
  }

  function syncTheme() {
    if (!chart2) return;
    const dark = typeof Theme !== 'undefined' && Theme.current === 'dark';
    const cur = dark ? 'dark' : 'light';
    if (cur === lastTheme) return;
    lastTheme = cur;
    chart2.applyOptions({
      layout: { background: { type: 'solid', color: dark ? '#0f1218' : '#ffffff' }, textColor: dark ? '#dfe3eb' : '#131722' },
      grid: { vertLines: { color: dark ? '#202631' : '#eef0f3' }, horzLines: { color: dark ? '#202631' : '#eef0f3' } },
      timeScale: { borderColor: dark ? '#2a3140' : '#e0e3eb' },
      rightPriceScale: { borderColor: dark ? '#2a3140' : '#e0e3eb' },
    });
  }

  function buildDOM() {
    const area1 = document.getElementById('chartArea');
    const body = document.getElementById('body');
    if (!area1 || !body || document.getElementById('chartStage')) return;

    injectStyles();
    stageEl = document.createElement('div');
    stageEl.id = 'chartStage';
    area1.before(stageEl);
    stageEl.appendChild(area1);

    resizerEl = document.createElement('div');
    resizerEl.id = 'splitResizer';
    stageEl.appendChild(resizerEl);

    pane2El = document.createElement('div');
    pane2El.id = 'chartPane2';
    const pairs = root.PAIRS || ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD'];
    const tfs = root.TIMEFRAMES || [{ key: '15m', label: '15m' }, { key: '1h', label: '1h' }, { key: '4h', label: '4h' }, { key: '1d', label: 'D' }];
    pane2El.innerHTML = `<div id="pane2Bar">
      <select id="pane2Sym" aria-label="Second chart symbol">${pairs.map(p => `<option value="${p}">${p}</option>`).join('')}</select>
      ${tfs.map(t => `<button type="button" class="p2-tf" data-tf="${t.key}">${t.label}</button>`).join('')}
      <label><input type="checkbox" id="pane2Sync"> Sync Pair</label>
      <button type="button" id="pane2Flip" title="Flip Left/Right vs Top/Bottom">◫</button>
      <span id="pane2Ohlc"></span>
      <button type="button" id="pane2Close" title="Close split view">✕</button>
    </div>
    <div id="pane2Body"><div id="chart2Container"></div><canvas id="drawCanvas2"></canvas></div>`;
    stageEl.appendChild(pane2El);

    chart2Container = document.getElementById('chart2Container');
    canvas2 = document.getElementById('drawCanvas2');

    area1.addEventListener('pointerdown', () => { state.activePane = 1; applyStageLayout(); saveState(); }, true);
    pane2El.addEventListener('pointerdown', () => { state.activePane = 2; applyStageLayout(); saveState(); }, true);

    pane2El.querySelector('#pane2Sym').onchange = (e) => {
      state.symbol = e.target.value;
      state.syncPair = false;
      saveState(); updatePane2Header(); loadPane2Data();
    };
    pane2El.querySelectorAll('.p2-tf').forEach(b => b.onclick = () => {
      state.tf = b.dataset.tf; saveState(); updatePane2Header(); loadPane2Data();
    });
    pane2El.querySelector('#pane2Sync').onchange = (e) => {
      state.syncPair = !!e.target.checked;
      if (state.syncPair && root.app?.symbol) state.symbol = root.app.symbol;
      saveState(); updatePane2Header(); loadPane2Data();
    };
    pane2El.querySelector('#pane2Flip').onclick = () => {
      state.verticalDesktop = !state.verticalDesktop; saveState(); applyStageLayout();
    };
    pane2El.querySelector('#pane2Close').onclick = () => setEnabled(false);

    let dragging = false;
    resizerEl.onpointerdown = (e) => { dragging = true; resizerEl.classList.add('dragging'); resizerEl.setPointerCapture(e.pointerId); e.preventDefault(); };
    resizerEl.onpointermove = (e) => {
      if (!dragging) return;
      const r = stageEl.getBoundingClientRect();
      const useVert = isMobileLayout() || !!state.verticalDesktop;
      const pct = useVert ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100;
      state.splitPct = Math.max(25, Math.min(75, Math.round(pct)));
      applyStageLayout();
    };
    resizerEl.onpointerup = () => { dragging = false; resizerEl.classList.remove('dragging'); saveState(); };

    // Topbar Split button
    const shotBtn = document.getElementById('btnScreenshot');
    const anchor = shotBtn || document.getElementById('btnTheme');
    if (anchor && !document.getElementById('btnSplitView')) {
      const btn = document.createElement('button');
      btn.id = 'btnSplitView';
      btn.type = 'button';
      btn.className = 'top-action';
      btn.textContent = '◫ 2×';
      btn.title = 'Toggle 2-Chart Split Screen';
      btn.onclick = () => toggle();
      anchor.before(btn);
    }

    window.addEventListener('resize', applyStageLayout);
    setInterval(() => {
      if (!state.enabled) return;
      syncTheme();
      const curSym = root.app?.symbol;
      if (state.syncPair && curSym && curSym !== lastMainSym) {
        lastMainSym = curSym;
        state.symbol = curSym;
        loadPane2Data();
      }
      const clk = root.app?.replay?.active ? root.app.replay.clockTime : 'live';
      if (clk !== lastClockSeen) {
        lastClockSeen = clk;
        renderPane2Bars(false);
      }
    }, 250);

    if (state.enabled) {
      applyStageLayout();
      updatePane2Header();
      setTimeout(loadPane2Data, 900);
    }
    updateSplitBtn();
  }

  function updateSplitBtn() {
    const btn = document.getElementById('btnSplitView');
    if (btn) {
      btn.classList.toggle('active', !!state.enabled);
      btn.style.background = state.enabled ? 'var(--accent, #2962ff)' : '';
      btn.style.color = state.enabled ? '#fff' : '';
    }
  }

  function setEnabled(on) {
    state.enabled = !!on;
    if (state.enabled && state.syncPair && root.app?.symbol) state.symbol = root.app.symbol;
    saveState();
    updateSplitBtn();
    applyStageLayout();
    updatePane2Header();
    if (state.enabled) loadPane2Data();
  }

  function toggle() { setEnabled(!state.enabled); }

  root.BTT2Split = {
    state: () => ({ ...state }),
    isEnabled: () => !!state.enabled,
    setEnabled,
    toggle,
    reload: loadPane2Data
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(buildDOM, 350));
    else setTimeout(buildDOM, 350);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
