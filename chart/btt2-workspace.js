/* BTT 2 interface. Existing candles, observations, HAKS and replay remain shared. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id), D=window.BTT2Drawing, P=window.BTT2Positions;
 const names={cursor:'Cursor',trend:'Trendline',arrow:'Arrow',hline:'Horizontal line',hray:'Horizontal ray',vline:'Vertical line',rect:'Rectangle',observation:'Observation',fib:'Fibonacci retracement',text:'Text',long:'Long position',short:'Short position'};
 const paths={cursor:'M12 3v18M3 12h18M12 10v4',trend:'M5 19L19 5M3 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M17 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0',arrow:'M5 19L19 5M12 5h7v7',hline:'M3 12h18M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',hray:'M5 12h16M3 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',vline:'M12 3v18M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',rect:'M5 5h14v14H5zM3 3h4v4H3zM17 17h4v4h-4z',observation:'M4 4h16v16H4zM8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0',fib:'M4 5h16M4 10h12M4 15h16M4 20h12',text:'M5 5h14M12 5v15M8 20h8',long:'M4 4h16v16H4zM4 14h16M8 10l4-4l4 4M12 6v6',short:'M4 4h16v16H4zM4 10h16M8 14l4 4l4-4M12 12v6',trash:'M4 7h16M9 4h6M6 7l1 13h10l1-13M10 10v7M14 10v7',undo:'M9 5L4 10l5 5M5 10h9c7 0 7 10 0 10',redo:'M15 5l5 5l-5 5M19 10h-9c-7 0-7 10 0 10',list:'M4 4h16v16H4zM8 8h8M8 12h8M8 16h5',layers:'M12 3L2 8l10 5l10-5zM3 13l9 5l9-5M3 18l9 5l9-5',settings:'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 0M9 3h6l1 3l3 1l2 5l-2 5l-3 1l-1 3H9l-1-3l-3-1l-2-5l2-5l3-1z',lock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3',unlock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0',eye:'M2 12s4-7 10-7s10 7 10 7s-4 7-10 7S2 12 2 12M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',copy:'M8 8h12v12H8zM4 16H3V3h13v1',template:'M4 4h11v11H4zM9 9h11v11H9z',more:'M4 12h.1M12 12h.1M20 12h.1',magnet:'M5 4v9a7 7 0 0 0 14 0V4h-5v9a2 2 0 0 1-4 0V4zM5 8h5M14 8h5',keep:'M4 19L16 7l3 3L7 22zM14 5l3-3l5 5l-3 3',candles:'M7 2v4M7 16v6M4 6h6v10H4zM17 2v7M17 18v4M14 9h6v9h-6z',line:'M3 17l5-8l5 4l8-10',chevron:'M7 10l5 5l5-5',home:'M4 11l8-8l8 8M6 10v11h12V10M10 21v-7h4v7',export:'M12 15V3M7 8l5-5l5 5M4 14v7h16v-7',import:'M12 3v12M7 10l5 5l5-5M4 17v4h16v-4',play:'M8 4l12 8L8 20z',step:'M5 4l10 8L5 20zM19 4v16',back:'M19 4L9 12l10 8zM5 4v16',pause:'M7 4v16M17 4v16',fit:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',search:'M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l5 5',help:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9 9a3 3 0 1 1 4 3c-1 1-1 2-1 2M12 17h.01',clock:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v6l4 2',camera:'M4 7h4l2-3h4l2 3h4v12H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',horizontalSnap:'M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4',opacityDrop:'M12 3l5.5 6.5a6.5 6.5 0 1 1-11 0z',challengeTrade:'M3 17l6-6 4 4 8-8M15 7h6v6'};
 const icon=name=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.more}"/></svg>`;
 const button=(id,label,symbol,cls='')=>{const b=document.createElement('button');b.id=id;b.type='button';b.title=label;b.setAttribute('aria-label',label);b.className=cls;b.innerHTML=icon(symbol);return b;};
 const clone=v=>JSON.parse(JSON.stringify(v));
 const clamp01=(v,fallback=1)=>{const n=(v===null||v===undefined||v==='')?NaN:Number(v);return Number.isFinite(n)?Math.max(0,Math.min(1,n)):fallback;};
 const rgbaHex=(col,a=1)=>{const alpha=clamp01(a,1),c=String(col||'#2962ff').trim();const m=c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);if(m)return `rgba(${m[1]},${m[2]},${m[3]},${alpha})`;let h=c.replace('#','');if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];if(!/^[0-9a-f]{6}$/i.test(h))return `rgba(41,98,255,${alpha})`;const n=parseInt(h,16);return `rgba(${n>>16},${n>>8&255},${n&255},${alpha})`;};
 let activeMenu=null, properties=null, dockMode=localStorage.getItem('btt2_dock_mode')||'watchlist', ready=false, keepDrawing=false, splashCanClose=false;
 const splashStarted=performance.now();
 function toast(message){let el=$('btt2Toast');if(!el){el=document.createElement('div');el.id='btt2Toast';el.className='btt-toast btt2-ui';el.setAttribute('role','status');document.body.append(el);}el.textContent=message;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.remove(),4000);}
 function dismissMenu(){if(activeMenu){try{activeMenu._onDismiss?.();}catch(_){}activeMenu.remove();activeMenu=null;}}
 function menu(items,x,y,caption){dismissMenu();const el=document.createElement('div');el.className='floating-menu btt2-ui';el.setAttribute('role','menu');if(caption){const c=document.createElement('div');c.className='menu-caption';c.textContent=caption;el.append(c);}for(const item of items){if(item==='-'){const hr=document.createElement('div');hr.className='menu-divider';el.append(hr);continue;}const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.disabled=!!item.disabled;b.classList.toggle('active',!!item.active);b.classList.toggle('danger',!!item.danger);if(item.icon)b.insertAdjacentHTML('beforeend',icon(item.icon));const span=document.createElement('span');span.textContent=item.label;b.append(span);if(item.key){const k=document.createElement('kbd');k.textContent=item.key;b.append(k);}b.onclick=()=>{dismissMenu();item.run?.();};el.append(b);}document.body.append(el);el.style.left=Math.max(7,Math.min(x,innerWidth-el.offsetWidth-7))+'px';el.style.top=Math.max(7,Math.min(y,innerHeight-el.offsetHeight-7))+'px';activeMenu=el;el.querySelector('button:not(:disabled)')?.focus({preventScroll:true});return el;}
 function anchored(items,anchor,caption){const r=anchor.getBoundingClientRect();return menu(items,r.left,r.bottom+5,caption);}
 function mutate(label,fn){return D.mutate(label,fn);}
 function setDock(mode,force=true){dockMode=mode;localStorage.setItem('btt2_dock_mode',mode);const dock=$('rightDock');if(innerWidth<=900){dock.classList.toggle('mobile-open',force);dock.classList.remove('closed');}else dock.classList.toggle('closed',!force);$('watchlist').style.display=mode==='watchlist'?'block':'none';$('objectTree').classList.toggle('visible',mode==='objects');$('symbolDetails').hidden=mode!=='watchlist';$('watchCaption').hidden=mode!=='watchlist';document.querySelectorAll('[data-dock]').forEach(b=>{b.classList.toggle('active',b.dataset.dock===mode);b.setAttribute('aria-pressed',String(b.dataset.dock===mode));});ObjectTree.render();requestAnimationFrame(()=>{try{app.chart?.resize($('chartArea').clientWidth,$('chartArea').clientHeight);Renderer.resize();Renderer.render();}catch(_){}});}
 function toggleDock(mode){const open=innerWidth<=900?$('rightDock').classList.contains('mobile-open'):!$('rightDock').classList.contains('closed');setDock(mode,!(open&&dockMode===mode));}
 function setupShell(){
  const strip=document.createElement('div');strip.id='phoneToolStrip';strip.className='btt2-ui';strip.setAttribute('aria-label','Drawing controls');$('body').before(strip);
  document.title='HAK · BTT 2';$('bttBrand').innerHTML='<span class="btt-mark"><img src="icon-192.png" alt="HAK"></span><span>HAK · <span style="color:var(--accent)">BTT 2</span><div class="btt-brand-sub">YOUR MARKET. YOUR VIEW.</div></span>';
  const label=document.createElement('button');label.id='symbolLabel';label.type='button';label.title='Search local symbols';label.setAttribute('aria-label','Search symbols');label.textContent=$('symbolLabel').textContent;$('symbolLabel').replaceWith(label);label.onclick=symbolSearch;
  const spacer=document.createElement('div');spacer.id='workspaceSpacer';$('btnChartType').after(button('btnUndo','Undo drawing edit','undo','top-action'),button('btnRedo','Redo drawing edit','redo','top-action'));$('btnUndo').onclick=()=>D.undo();$('btnRedo').onclick=()=>D.redo();
  $('btnRefreshData').before(spacer);const save=document.createElement('span');save.id='btt2Save';save.textContent='Saved locally';spacer.after(save);const shotButton=button('btnScreenshot','Screenshot chart (PNG)','camera','top-action');shotButton.onclick=captureChartScreenshot;const exportButton=button('btnExportWorkspace','Workspace backup and settings','export','top-action');$('btnTheme').after(shotButton,exportButton);exportButton.onclick=()=>anchored([{label:'Offline data & mode…',icon:'import',run:openOfflineModal},{label:'Export workspace backup',icon:'export',run:exportWorkspace},{label:'Import workspace backup…',icon:'import',run:importWorkspace},'-',{label:'Chart settings',icon:'settings',run:chartSettings},{label:'Keyboard shortcuts',icon:'help',run:help}],exportButton);
  $('btnChartType').onclick=()=>anchored([{label:'Candles',icon:'candles',active:app.chartType==='candles',run:()=>{if(window.BTT2Split?.getActivePane?.()>1)window.BTT2Split.sendActive('setChartType','candles');else applyChartType('candles');}},{label:'Line',icon:'line',active:app.chartType==='line',run:()=>{if(window.BTT2Split?.getActivePane?.()>1)window.BTT2Split.sendActive('setChartType','line');else applyChartType('line');}}],$('btnChartType'),'Chart type');
  $('btnHaksAnalysis').title='Show or hide confirmed untouched ranges';$('btnHaksAnalysis').setAttribute('aria-label','Toggle HAKS confirmed ranges');
  const dock=document.createElement('aside');dock.id='rightDock';dock.setAttribute('aria-label','Chart side panel');dock.innerHTML='<div id="dockResize" role="separator" aria-label="Resize side panel" tabindex="0"></div><div id="dockTabs"><button data-dock="watchlist">Watchlist</button><button data-dock="objects">Object tree</button><button id="dockClose" aria-label="Close side panel">×</button></div><div id="watchCaption" class="watch-caption"><strong>Your markets</strong><span>LOCAL HISTORY</span></div>';$('body').append(dock);dock.append($('watchlist'),$('objectTree'));const details=document.createElement('div');details.id='symbolDetails';dock.append(details);
  const rail=document.createElement('nav');rail.id='utilityRail';rail.setAttribute('aria-label','Workspace panels');for(const [mode,label,ic] of [['watchlist','Watchlist','list'],['objects','Object tree','layers']]){const b=button('rail-'+mode,label,ic);b.dataset.dock=mode;b.onclick=()=>toggleDock(mode);rail.append(b);}const settings=button('rail-settings','Chart settings','settings');settings.onclick=()=>anchored([{label:'Chart settings',run:chartSettings},{label:'Refresh local data',run:()=>$('btnRefreshData').click()},{label:'Export workspace backup',run:exportWorkspace},{label:'Import workspace backup…',run:importWorkspace}],settings,'Workspace');rail.append(settings);const fit=button('rail-fit','Reset chart view','fit');fit.onclick=resetView;rail.append(fit);const info=button('rail-help','Keyboard shortcuts','help','rail-bottom');info.onclick=help;rail.append(info);$('body').append(rail);
  $('dockTabs').querySelectorAll('[data-dock]').forEach(b=>b.onclick=()=>setDock(b.dataset.dock));$('dockClose').onclick=()=>setDock(dockMode,false);$('btnObjects').onclick=()=>toggleDock('objects');$('btnCloseObjects').onclick=()=>setDock('watchlist');
  let drag=null;$('dockResize').onpointerdown=e=>{drag={x:e.clientX,width:dock.offsetWidth};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();};$('dockResize').onpointermove=e=>{if(drag){const width=Math.max(215,Math.min(430,drag.width+drag.x-e.clientX));document.documentElement.style.setProperty('--dock-width',width+'px');}};$('dockResize').onpointerup=()=>{if(drag)localStorage.setItem('btt2_dock_width',dock.offsetWidth);drag=null;};$('dockResize').onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){const w=Math.max(215,Math.min(430,dock.offsetWidth+(e.key==='ArrowLeft'?10:-10)));document.documentElement.style.setProperty('--dock-width',w+'px');e.preventDefault();}};const width=Number(localStorage.getItem('btt2_dock_width'));if(width>=215&&width<=430)document.documentElement.style.setProperty('--dock-width',width+'px');
  const header=document.createElement('div');header.id='chartHeader';header.innerHTML='<strong id="chartTitle"></strong><div class="ohlc" id="chartOhlc"></div>';$('chartArea').prepend(header);
  document.querySelectorAll('.draw-btn[data-tool]').forEach(b=>{b.innerHTML=icon(b.dataset.tool);b.setAttribute('aria-label',names[b.dataset.tool]);if(b.dataset.tool!=='cursor')b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();const tool=b.dataset.tool;anchored([{label:'Use '+names[tool],run:()=>D.setTool(tool)},{label:'Stay in drawing mode',active:keepDrawing,run:()=>{$('keepDrawing').click();D.setTool(tool);}},'-',...TemplateStore.list(tool).map(t=>({label:'Template: '+t.name,run:()=>{TemplateStore.apply(tool,t.name);D.setTool(tool);}})),...(TemplateStore.list(tool).length?[]:[{label:'No saved templates for this tool',disabled:true}])],b,names[tool]);};});$('btnDelete').innerHTML=icon('trash');$('btnDelete').setAttribute('aria-label','Delete selected drawing');
  for(const key of ['trend','rect','long']){const sep=document.createElement('div');sep.className='tool-separator';document.querySelector(`[data-tool="${key}"]`).before(sep);}
  const magnet=button('magnetMode','Magnet: off','magnet','draw-btn');magnet.onclick=()=>D.toggleMagnet();magnet.oncontextmenu=e=>{e.preventDefault();anchored(['off','weak','strong'].map(v=>({label:v[0].toUpperCase()+v.slice(1)+' magnet',active:D.state().magnet===v,run:()=>D.setMagnet(v)})),magnet);};$('btnDelete').before(magnet);
  const keep=button('keepDrawing','Stay in drawing mode','keep','draw-btn');keep.onclick=()=>{keepDrawing=!keepDrawing;keep.classList.toggle('active',keepDrawing);keep.setAttribute('aria-pressed',String(keepDrawing));toast(keepDrawing?'Stay in drawing mode enabled':'Single drawing mode');};$('btnDelete').before(keep);const hide=button('hideDrawings','Hide or show drawings','eye','draw-btn');hide.onclick=()=>mutate('Toggle drawing visibility',()=>{const visible=Store.items.some(s=>s.visible!==false);Store.items.forEach(s=>s.visible=!visible);Store.save();Renderer.render();});$('btnDelete').before(hide);
  const footer=document.createElement('span');footer.className='replay-label';footer.innerHTML=icon('clock')+'REPLAY';$('replaybar').prepend(footer);for(const [id,label,ic] of [['btnStepBack','Step back','back'],['btnStepFwd','Step forward','step'],['btnPlayPause','Play or pause replay','play']]){$(id).innerHTML=icon(ic);$(id).setAttribute('aria-label',label);}const follow=button('followReplay','Follow replay candle','fit');follow.onclick=()=>{window.BTT2Replay?.setFollow(!window.BTT2Replay.follow);sync();};$('btnExitReplay').after(follow);
  const zone=document.createElement('select');zone.id='btt2Timezone';zone.setAttribute('aria-label','Chart timezone');for(const [value,text]of[['Africa/Lagos','UTC+1 Lagos'],['UTC','UTC'],['America/New_York','New York'],['Europe/London','London']]){const o=new Option(text,value);zone.add(o);}zone.value=chartTimezone;zone.onchange=()=>{setChartTimezone(zone.value);sync();};$('replaybar').append(zone);$('speedSel').querySelector('optgroup[label="Chart timezone"]')?.remove();$('speedSel').setAttribute('aria-label','Replay mode and speed');
  const toolbar=document.createElement('div');toolbar.id='selectedToolbar';toolbar.className='btt2-ui';toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Selected drawing');toolbar.innerHTML='<span class="toolbar-type" id="selectedType"></span><button type="button" id="quickColorBtn" title="Drawing color (presets & custom)" aria-label="Drawing color"><span class="color-dot" id="quickColorDot"></span></button><button type="button" id="quickOpacity" title="Color opacity (0–100%)" aria-label="Color opacity">'+icon('opacityDrop')+'<span id="quickOpacityVal">100%</span></button><select id="quickWidth" aria-label="Drawing line width"><option>1</option><option>2</option><option>3</option><option>4</option></select><button id="quickLine" title="Line style" aria-label="Line style">—</button><button id="quickHorizontal" title="Straight horizontal" aria-label="Straight horizontal" aria-pressed="false">'+icon('horizontalSnap')+'</button><button type="button" id="quickChallenge" title="Take trade in Challenge" aria-label="Take trade in Challenge" style="color:var(--up,#10b981)">'+icon('challengeTrade')+'</button><span class="toolbar-divider"></span>';
  for(const[id,label,ic]of[['quickTemplate','Drawing templates','template'],['quickSettings','Drawing settings','settings'],['quickLock','Lock or unlock drawing','lock'],['quickCopy','Duplicate drawing','copy'],['quickDelete','Delete drawing','trash'],['quickMore','More drawing actions','more']])toolbar.append(button(id,label,ic));$('chartArea').append(toolbar);placePhoneControls();
  const quick=(label,fn)=>{const s=Store.selected();if(s)mutate(label,()=>{fn(s);Store.save();});};$('quickChallenge').onclick=()=>{const s=Store.selected();if(s&&['long','short'].includes(s.type))window.BTT2Challenge?.openTakeTradeDialog(s);};$('quickColorBtn').onclick=()=>{const s=Store.selected();if(s)openColorPopover(s,$('quickColorBtn'));};$('quickOpacity').onclick=()=>{const s=Store.selected();if(s)openOpacityPopover(s,$('quickOpacity'));};$('quickWidth').onchange=e=>quick('Line width',s=>{if(['long','short'].includes(s.type))s.position.lineWidth=+e.target.value;else s.style.width=+e.target.value;});$('quickLine').onclick=()=>anchored(['solid','dashed','dotted'].map(v=>({label:v[0].toUpperCase()+v.slice(1),run:()=>quick('Line style',s=>s.lineStyle=v)})),$('quickLine'));$('quickHorizontal').onclick=()=>quick('Toggle straight horizontal',s=>setTrendHorizontal(s,!s.straight));$('quickTemplate').onclick=()=>{const s=Store.selected();if(!s)return;const list=TemplateStore.list(s.type);const items=[...list.map(t=>({label:t.name,active:TemplateStore.active[s.type]===t.name,run:()=>{mutate('Apply template',()=>{const keep={id:s.id,points:s.points,entry:s.entry,tp:s.tp,sl:s.sl,endTime:s.endTime,name:s.name};Object.assign(s,clone(t.value),keep);TemplateStore.apply(s.type,t.name);Store.save();Renderer.render();ObjectTree.render();toast('Template applied: '+t.name);});}})),...(list.length?[]:[{label:'No saved templates yet',disabled:true}]),'-',{label:'Save / manage templates…',icon:'settings',run:()=>openProperties(s,'Templates')}];anchored(items,$('quickTemplate'),(names[s.type]||s.type)+' templates');};$('quickSettings').onclick=()=>Store.selected()&&openStylePanel(Store.selected());$('quickLock').onclick=()=>quick('Toggle lock',s=>s.locked=!s.locked);$('quickCopy').onclick=()=>duplicate(Store.selected());$('quickDelete').onclick=()=>{Store.remove(Store.selectedId);Renderer.render();};$('quickMore').onclick=()=>{const r=$('quickMore').getBoundingClientRect();contextMenu(Store.selected(),r.left,r.bottom);};
  $('chartArea').addEventListener('contextmenu',e=>{if(e.target.closest('.btt2-ui,#settingsPopup'))return;e.preventDefault();const point=Interaction._pos(e);if(Interaction.tool!=='cursor'||Interaction.draft||Interaction.drag){keepDrawing=false;$('keepDrawing').classList.remove('active');D.cancel();D.setTool('cursor');}const hit=HitTest.at(point.x,point.y);if(hit)Store.select(hit.shape.id);contextMenu(hit?.shape||null,e.clientX,e.clientY,Coords.screenToPoint(point.x,point.y));});
  $('chartArea').addEventListener('dblclick',e=>{if(e.target.closest('.btt2-ui,#settingsPopup'))return;const p=Interaction._pos(e),hit=HitTest.at(p.x,p.y);if(hit){e.preventDefault();e.stopPropagation();Store.select(hit.shape.id);openStylePanel(hit.shape);}});
  const splash=$('splash');splash.innerHTML='<div class="splash-card"><div class="splash-logo"><img src="icon-192.png" alt="HAK"></div><div class="splash-title">HAK · <span>BTT 2</span></div><div class="splash-sub">Preparing your chart workspace</div><div class="splash-candles">'+Array.from({length:7},(_,i)=>`<i style="--i:${i}"></i>`).join('')+'</div><div class="splash-caption">LOCAL DATA · LIMITLESS PERSPECTIVE</div></div>';
  // One tooltip/keyboard path for each action; legacy tool events remain wired.
  openTemplatePalette=showToolTemplates;
  const setTool=Interaction.setTool;Interaction.setTool=function(tool){const previous=this.tool;setTool.call(this,tool);showToolTemplates(tool);document.querySelector('[data-tool="cursor"]').innerHTML=CursorUI.mode==='dot'?'<span style="font-size:23px">•</span>':icon('cursor');if(keepDrawing&&tool==='cursor'&&previous!=='cursor'&&!Interaction.draft){queueMicrotask(()=>{if(!properties)this.setTool(previous);});}syncSelection();};
  const cursorApply=CursorUI.apply;CursorUI.apply=function(mode){cursorApply.call(this,mode);document.querySelector('[data-tool="cursor"]').innerHTML=mode==='dot'?'<span style="font-size:23px">•</span>':icon('cursor');};
  // Cursor is chosen in its own popover, independent of selecting drawings.
  const cursorBtn=document.querySelector('[data-tool="cursor"]');cursorBtn.addEventListener('contextmenu',e=>{e.preventDefault();toggleCursorMenu();});
  setDock(dockMode,innerWidth>900);wireObjectTree();
 }
 function showToolTemplates(tool){
  $('toolTemplatePicker')?.remove();if(['cursor','observation'].includes(tool))return;
  const box=document.createElement('div');box.id='toolTemplatePicker';box.className='btt2-ui';box.setAttribute('role','group');box.setAttribute('aria-label',names[tool]+' templates');
  const label=document.createElement('label');label.textContent='Template';label.htmlFor='toolTemplateSelect';const select=document.createElement('select');select.id='toolTemplateSelect';select.setAttribute('aria-label','Template for '+names[tool]);select.add(new Option('Default style',''));for(const t of TemplateStore.list(tool))select.add(new Option(t.name,t.name));select.value=TemplateStore.active[tool]||'';
  select.onchange=()=>{if(select.value)TemplateStore.apply(tool,select.value);else{delete TemplateStore.active[tool];TemplateStore.save();}if(innerWidth>900)toast(select.value?'Template: '+select.value:'Default style selected');};
  const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','Close template picker');close.onclick=()=>box.remove();box.append(label,select,close);(innerWidth<=900?$('phoneToolStrip'):$('chartArea')).append(box);
 }
 document.addEventListener('pointerdown',e=>{if(innerWidth>900&&e.target.closest('#chartArea')&&!e.target.closest('.btt2-ui,#settingsPopup'))$('toolTemplatePicker')?.remove();},true);
 window.addEventListener('btt2-cancel-tool',()=>$('toolTemplatePicker')?.remove());
 function placePhoneControls(){const parent=innerWidth<=900?$('phoneToolStrip'):$('chartArea');if(!parent)return;for(const id of ['selectedToolbar','toolTemplatePicker']){const el=$(id);if(el&&el.parentNode!==parent)parent.append(el);}}
 window.addEventListener('resize',placePhoneControls);
 function sync(){
  if(!app.chart)return;const tf=app.tf?.label||app.tf?.key||'';const source=app.symbol.includes('INDEX')||app.symbol.startsWith('JUMP')?'Deriv':/BTC|ETH|BNB/.test(app.symbol)?'Crypto':'Forex / CFD';
  $('chartTitle').innerHTML='<span class="market-dot'+(app.replay.active?' replay':'')+'"></span>'+esc(app.symbol)+' <span class="header-source"> · '+esc(tf)+' · '+source+' · '+(app.replay.active?'Replay':'Live history')+'</span>';
  const last=app.renderedBars?.at(-1);const inspected=$('ohlcLine').textContent;if(inspected){const m=inspected.match(/O\s+([\d.,-]+)\s+H\s+([\d.,-]+)\s+L\s+([\d.,-]+)\s+C\s+([\d.,-]+)/);if(m){const cls=parseFloat(m[4])>=parseFloat(m[1])?'bull':'bear';$('chartOhlc').innerHTML=[['O',m[1]],['H',m[2]],['L',m[3]],['C',m[4]]].map(([k,v])=>`<span>${k} <b class="${cls}">${v}</b></span>`).join('');}else $('chartOhlc').textContent=inspected;}else if(last){const cls=last.close>=last.open?'bull':'bear';$('chartOhlc').innerHTML=['open','high','low','close'].map(k=>`<span>${k[0].toUpperCase()} <b class="${cls}">${formatPrice(last[k])}</b></span>`).join('');}
  const context=Observations.current()?.name||(replayNamespace(app.wlSection)==='pairs'?'Pairs':app.wlSection?.startsWith('bt')?'Backtesting':'Workspace');$('symbolDetails').innerHTML='<div class="detail-name">'+esc(app.symbol)+'<span class="detail-tag">'+esc(tf)+'</span></div><div class="detail-price">'+(last?formatPrice(last.close):'—')+'</div><small>'+esc(context)+' · '+(app.replay.active?'Replay snapshot':'Last loaded candle')+'</small><small>CSV history · '+esc(chartTimezone.replaceAll('_',' '))+'</small>';
  const chartType=$('btnChartType');chartType.innerHTML=icon(app.chartType==='line'?'line':'candles');chartType.setAttribute('aria-label','Chart type: '+app.chartType);chartType.title='Chart type: '+app.chartType;
  $('btt2Timezone').value=chartTimezone;$('followReplay').classList.toggle('active',!!window.BTT2Replay?.follow);$('followReplay').setAttribute('aria-pressed',String(!!window.BTT2Replay?.follow));
  if((window.BTT2Split?.getActivePane?.()||1)===1)$('btnPlayPause').innerHTML=icon(app.replay.playing?'pause':'play');
  if(!$('tfMore')){const more=button('tfMore','Choose chart interval','chevron');more.onclick=()=>anchored(TIMEFRAMES.map(t=>({label:({'1d':'1 day','1w':'1 week','1mo':'1 month','3mo':'3 months'})[t.key]||t.label,active:(window.BTT2Split?.getActivePaneState?.()?.tfKey||app.tf.key)===t.key,run:()=>{if(!window.BTT2Split?.routeTfClick?.(t.key))setSymbolTf(app.symbol,t.key);}})),more,'Chart interval');$('tfButtons').append(more);}
  document.querySelectorAll('#tfButtons .tf-btn').forEach(b=>b.setAttribute('aria-label','Interval '+b.textContent.trim()));syncSelection();
 }
 function opacitySpecs(s){
  if(!s)return [];
  if(['long','short'].includes(s.type))return [
    {label:'Fill opacity',path:'position.opacity',fallback:0.18},
    {label:'Border opacity',path:'position.lineOpacity',fallback:1},
  ];
  if(s.type==='text')return [{label:'Text opacity',path:'style.fontOpacity',fallback:1}];
  if(['rect','fib'].includes(s.type)){
    const out=[
      {label:'Fill opacity',path:'style.fillOpacity',fallback:0.12},
      {label:'Line opacity',path:'style.opacity',fallback:1},
    ];
    if(s.text)out.push({label:'Text opacity',path:'style.fontOpacity',fallback:1});
    return out;
  }
  const out=[{label:'Line opacity',path:'style.opacity',fallback:1}];
  if(s.text)out.push({label:'Text opacity',path:'style.fontOpacity',fallback:1});
  return out;
 }
 function quickOpacityFraction(s){
  const primary=opacitySpecs(s)[0];
  if(!primary)return 1;
  return clamp01(readPath(s,primary.path),primary.fallback);
 }
 function currentDrawingColor(s){
  if(!s)return '#2962ff';
  return s.position?.targetColor||(s.type==='text'?s.style?.fontColor:s.style?.color)||'#3974f5';
 }
 function applyDrawingColor(s,hex){
  if(!s||!hex)return;
  if(['long','short'].includes(s.type)){s.position=s.position||{};s.position.targetColor=hex;}
  else if(s.type==='text'){s.style=s.style||{};s.style.fontColor=hex;}
  else{
   s.style=s.style||{};const prev=s.style.color;s.style.color=hex;
   if(['rect','fib'].includes(s.type)&&(!s.style.fillColor||String(s.style.fillColor).toLowerCase()===String(prev||'#3974f5').toLowerCase()||s.style.fillColor==='#2962ff'))s.style.fillColor=hex;
  }
  const dot=$('quickColorDot');if(dot)dot.style.background=hex;
  Renderer.render();
 }
 const PRESET_COLORS=[
  {hex:'#2962ff',name:'Blue'},{hex:'#089981',name:'Green'},{hex:'#f23645',name:'Red'},
  {hex:'#000000',name:'Black'},{hex:'#ffffff',name:'White'},{hex:'#f59e0b',name:'Gold'},
  {hex:'#ff6d00',name:'Orange'},{hex:'#7c3aed',name:'Purple'},{hex:'#ec4899',name:'Pink'},
  {hex:'#06b6d4',name:'Cyan'},{hex:'#787b86',name:'Gray'},{hex:'#1e293b',name:'Navy'}
 ];
 function openColorPopover(s,anchor){
  if(activeMenu?.id==='quickColorMenu'){dismissMenu();return;}
  dismissMenu();
  const cur=String(currentDrawingColor(s)).toLowerCase();
  const el=document.createElement('div');
  el.id='quickColorMenu';el.className='floating-menu color-popover btt2-ui';
  el.setAttribute('role','dialog');el.setAttribute('aria-label','Drawing colors');
  const cap=document.createElement('div');cap.className='menu-caption';cap.textContent=(names[s.type]||s.type)+' color';
  el.append(cap);
  const grid=document.createElement('div');grid.className='color-swatch-grid';
  for(const c of PRESET_COLORS){
   const sw=document.createElement('button');
   sw.type='button';
   sw.className='color-swatch'+(cur===c.hex.toLowerCase()?' active':'');
   sw.style.background=c.hex;
   sw.title=c.name;
   sw.setAttribute('aria-label',c.name+' ('+c.hex+')');
   sw.onclick=()=>{
    mutate('Drawing color',()=>{applyDrawingColor(s,c.hex);Store.save();});
    dismissMenu();
   };
   grid.append(sw);
  }
  el.append(grid);
  const hr=document.createElement('div');hr.className='menu-divider';el.append(hr);
  const customRow=document.createElement('label');customRow.className='color-custom-row';
  const inp=document.createElement('input');inp.type='color';inp.id='quickColorCustom';inp.value=/^#[0-9a-f]{6}$/i.test(cur)?cur:'#2962ff';inp.setAttribute('aria-label','Custom color');
  const lbl=document.createElement('span');lbl.textContent='Custom color…';
  let txOpen=false;
  const endTx=()=>{if(txOpen){txOpen=false;D.commit();}};
  el._onDismiss=endTx;
  inp.addEventListener('pointerdown',()=>{if(!txOpen){txOpen=true;D.begin('Drawing color');}});
  inp.oninput=()=>{if(!txOpen){txOpen=true;D.begin('Drawing color');}applyDrawingColor(s,inp.value);};
  inp.onchange=()=>{applyDrawingColor(s,inp.value);if(txOpen){txOpen=false;D.commit();}else Store.save();};
  customRow.append(inp,lbl);
  el.append(customRow);
  document.body.append(el);
  const r=anchor.getBoundingClientRect();
  const topBelow=r.bottom+6,topAbove=r.top-el.offsetHeight-6;
  const top=(topBelow+el.offsetHeight>innerHeight-8&&topAbove>=8)?topAbove:Math.max(8,Math.min(topBelow,innerHeight-el.offsetHeight-8));
  el.style.left=Math.max(8,Math.min(r.left,innerWidth-el.offsetWidth-8))+'px';
  el.style.top=top+'px';
  activeMenu=el;
 }
 function openOpacityPopover(s,anchor){
  if(activeMenu?.id==='quickOpacityMenu'){dismissMenu();return;}
  dismissMenu();
  const el=document.createElement('div');
  el.id='quickOpacityMenu';el.className='floating-menu opacity-popover btt2-ui';
  el.setAttribute('role','dialog');el.setAttribute('aria-label','Color opacity');
  const cap=document.createElement('div');cap.className='menu-caption';cap.textContent=(names[s.type]||s.type)+' opacity';
  el.append(cap);
  let txOpen=false;
  const endTx=()=>{if(txOpen){txOpen=false;D.commit();}};
  el._onDismiss=endTx;
  for(const spec of opacitySpecs(s)){
   const val=clamp01(readPath(s,spec.path),spec.fallback),pct=Math.round(val*100);
   const row=document.createElement('div');row.className='opacity-row';
   const head=document.createElement('div');head.className='opacity-head';
   const lbl=document.createElement('span');lbl.textContent=spec.label;
   const out=document.createElement('output');out.className='opacity-pct';out.textContent=pct+'%';
   head.append(lbl,out);
   const slider=document.createElement('input');slider.type='range';slider.min='0';slider.max='100';slider.step='1';slider.value=String(pct);
   slider.setAttribute('aria-label',spec.label);
   const applyVal=()=>{
    const frac=clamp01(Number(slider.value)/100,spec.fallback);
    writePath(s,spec.path,frac);
    out.textContent=Math.round(frac*100)+'%';
    const qVal=$('quickOpacityVal');if(qVal)qVal.textContent=Math.round(quickOpacityFraction(s)*100)+'%';
    Renderer.render();
   };
   slider.addEventListener('pointerdown',()=>{if(!txOpen){txOpen=true;D.begin('Color opacity');}});
   slider.oninput=()=>{if(!txOpen){txOpen=true;D.begin('Color opacity');}applyVal();};
   slider.onchange=()=>{applyVal();if(txOpen){txOpen=false;D.commit();}else Store.save();Renderer.render();};
   row.append(head,slider);el.append(row);
  }
  document.body.append(el);
  const r=anchor.getBoundingClientRect();
  const topBelow=r.bottom+6,topAbove=r.top-el.offsetHeight-6;
  const top=(topBelow+el.offsetHeight>innerHeight-8&&topAbove>=8)?topAbove:Math.max(8,Math.min(topBelow,innerHeight-el.offsetHeight-8));
  el.style.left=Math.max(8,Math.min(r.left,innerWidth-el.offsetWidth-8))+'px';
  el.style.top=top+'px';
  activeMenu=el;
  el.querySelector('input[type=range]')?.focus({preventScroll:true});
 }
 function setTrendHorizontal(s,enabled){if(!['trend','arrow'].includes(s?.type))return;s.straight=!!enabled;if(s.straight&&s.points?.length>=2){const price=(s.points[0].price+s.points[1].price)/2;s.points[0].price=price;s.points[1].price=price;}}
 function syncSelection(){const s=Store.selected();const bar=$('selectedToolbar');if(!bar)return;const show=!!s&&!properties&&Interaction.tool==='cursor'&&!Interaction.draft&&D.visible(s);bar.classList.toggle('visible',show);if(!show&&['quickOpacityMenu','quickColorMenu'].includes(activeMenu?.id))dismissMenu();if(!s)return;$('quickHorizontal').hidden=!['trend','arrow'].includes(s.type);$('quickChallenge').hidden=!['long','short'].includes(s.type);$('quickHorizontal').classList.toggle('active',!!s.straight);$('quickHorizontal').setAttribute('aria-pressed',String(!!s.straight));$('selectedType').textContent=names[s.type]||s.type;const dot=$('quickColorDot');if(dot)dot.style.background=currentDrawingColor(s);$('quickOpacityVal').textContent=Math.round(quickOpacityFraction(s)*100)+'%';$('quickWidth').hidden=s.type==='text';$('quickWidth').value=String(s.position?.lineWidth||s.style?.width||2);$('quickLock').innerHTML=icon(s.locked?'unlock':'lock');$('quickLock').classList.toggle('active',!!s.locked);$('quickLine').hidden=['long','short','text'].includes(s.type);$('quickLine').textContent=s.lineStyle==='dashed'?'┄':s.lineStyle==='dotted'?'···':'—';}
 // Creation uses the same styled dialog as editing, without a native prompt or
 // an empty saved text object when the user cancels.
 const placeTool=Interaction._place;
 Interaction._place=function(point,x,y,event){
  if(this.tool!=='text')return placeTool.call(this,point,x,y,event);
  if(!Number.isFinite(point.time)||!Number.isFinite(point.price))return;
  this.setTool('cursor');keepDrawing=false;$('keepDrawing').classList.remove('active');
  let dialog;dialog=createDialog('Add text',['Text'],box=>{box.innerHTML='<label>Text</label><textarea id="newDrawingText" aria-label="New drawing text" placeholder="Add a note to your chart"></textarea>';},{cancel:()=>closeProperties(false),buttons:[{label:'Cancel',run:()=>closeProperties(false)},{spacer:true},{label:'Add text',primary:true,run:()=>{const text=$('newDrawingText').value.trim();if(!text){dialog.el.querySelector('.dialog-error').textContent='Enter some text first.';return;}const shape={type:'text',points:[{...point}],text,style:{fontColor:Theme.current==='dark'?'#d9dfeb':'#19212f',fontSize:13}};closeProperties(true);Store.add(shape);Renderer.render();}}]});properties={...dialog,drawing:false};syncSelection();dialog.el.querySelector('textarea').focus();event?.preventDefault();event?.stopPropagation();
 };
 function duplicate(s){if(!s)return;mutate('Duplicate drawing',()=>{const copy=clone(s);delete copy.id;copy.name=(s.name||names[s.type]||s.type)+' copy';const d=Math.max(1,Coords.barSecs());copy.points=copy.points.map(p=>({...p,time:p.time+d*2}));if(copy.endTime)copy.endTime+=d*2;delete copy.observationId;Store.add(copy);Renderer.render();});}
 function contextMenu(s,x,y,point){if(s){menu([{label:names[s.type]||s.type,disabled:true},'-',{label:'Settings…',icon:'settings',run:()=>openStylePanel(s)},{label:s.locked?'Unlock':'Lock',icon:s.locked?'unlock':'lock',run:()=>mutate('Toggle lock',()=>{s.locked=!s.locked;Store.save();})},{label:'Duplicate',icon:'copy',key:'Ctrl D',run:()=>duplicate(s)},{label:s.visible===false?'Show':'Hide',icon:'eye',run:()=>mutate('Toggle visibility',()=>{s.visible=s.visible===false;Store.save();})},'-',{label:'Bring to front',run:()=>mutate('Reorder drawing',()=>{Store.items=Store.items.filter(v=>v.id!==s.id).concat(s);Store.save();})},{label:'Send to back',run:()=>mutate('Reorder drawing',()=>{Store.items=[s,...Store.items.filter(v=>v.id!==s.id)];Store.save();})},'-',{label:'Remove',icon:'trash',danger:true,key:'Delete',run:()=>{Store.remove(s.id);Renderer.render();}}],x,y,'Drawing');}else{const text=point?.price!=null?formatPrice(point.price):'';const tradeEngine=()=>(window.parent&&window.parent!==window&&window.parent.BTT2Challenge)?window.parent.BTT2Challenge:window.BTT2Challenge;const curBar=app.renderedBars?.length?app.renderedBars[app.renderedBars.length-1]:null;const curPx=curBar?.close;const refT=app.replay?.active&&Number.isFinite(app.replay.clockTime)?app.replay.clockTime:curBar?.time;const symLbl=typeof BTT2Instruments!=='undefined'?BTT2Instruments.cleanSymbol(app.symbol):String(app.symbol||'');const placeAt=(side,pending,entry)=>{const eng=tradeEngine();if(!eng){toast('Trade engine not ready');return;}try{eng.placeMarketOrder({symbol:app.symbol,paneId:window.BTT2_PANE_ID||1,side,pending,entry,currentPrice:curPx,refTime:refT,barTime:curBar?.time,barHigh:curBar?.high,barLow:curBar?.low});Renderer.render();}catch(err){toast(err?.message||'Could not place order');}};const tradeItems=point?.price!=null&&symLbl?[...(Number.isFinite(curPx)?[{label:`${point.price<=curPx?'Buy Limit':'Buy Stop'} ${symLbl} @ ${text}`,run:()=>placeAt('long',true,point.price)},{label:`${point.price>=curPx?'Sell Limit':'Sell Stop'} ${symLbl} @ ${text}`,run:()=>placeAt('short',true,point.price)}]:[]),...(Number.isFinite(curPx)?[{label:`Buy ${symLbl} Market (${formatPrice(curPx)})`,run:()=>placeAt('long',false,curPx)},{label:`Sell ${symLbl} Market (${formatPrice(curPx)})`,run:()=>placeAt('short',false,curPx)}]:[]),'-']:[];menu([...tradeItems,{label:'Reset chart view',icon:'fit',key:'Alt R',run:resetView},{label:'Undo',icon:'undo',disabled:!D.state().canUndo,key:'Ctrl Z',run:()=>D.undo()},{label:'Redo',icon:'redo',disabled:!D.state().canRedo,key:'Ctrl Shift Z',run:()=>D.redo()},'-',...(text?[{label:'Copy price '+text,run:()=>navigator.clipboard?.writeText(text).then(()=>toast('Price copied')).catch(()=>toast(text))},{label:'Horizontal line at '+text,icon:'hline',run:()=>{Store.add({type:'hline',points:[point]});Renderer.render();}}]:[]),{label:'Object tree',icon:'layers',run:()=>setDock('objects')},{label:'Chart settings…',icon:'settings',run:chartSettings},'-',{label:'Remove all drawings',icon:'trash',danger:true,disabled:!Store.items.length,run:()=>{Store.clear();Renderer.render();}}],x,y,'Chart');}}
 function resetView(){app.chart?.priceScale('right').applyOptions({autoScale:true});if(app.fullData.length)centerOnBar(app.replay.active?app.replay.barIndex:app.fullData.length-1,100);Renderer.render();toast('Chart view reset');}
 function symbolSearch(){const r=$('symbolLabel').getBoundingClientRect();const el=menu([],r.left,r.bottom+5,'Local symbols');el.style.width='300px';const input=document.createElement('input');input.type='search';input.placeholder='Search symbol…';input.setAttribute('aria-label','Search local symbols');const results=document.createElement('div');results.className='symbol-results';el.append(input,results);const fill=()=>{results.replaceChildren();for(const symbol of PAIRS.filter(s=>s.toLowerCase().includes(input.value.toLowerCase()))){const b=document.createElement('button');b.type='button';b.textContent=symbol;b.onclick=()=>{dismissMenu();if(!window.BTT2Split?.routeWatchlistClick?.(symbol,'pairs'))setSymbolTf(symbol,app.tf.key,{section:'pairs'});};results.append(b);}};input.oninput=fill;input.onkeydown=e=>{if(e.key==='Enter')results.querySelector('button')?.click();};fill();input.focus();}
 function wireObjectTree(){const original=ObjectTree.render;ObjectTree.render=function(){original.call(this);$('objectList').querySelectorAll('.object-row').forEach(row=>{const s=Store.get(+row.dataset.id);if(!s)return;const name=row.querySelector('.obj-name');name.textContent=s.name||s.text||names[s.type]||s.type;row.onclick=e=>{if(e.target.closest('button,input'))return;Store.select(s.id);Interaction.mode='selected';Renderer.render();};row.ondblclick=e=>{if(e.target.closest('button,input'))return;openStylePanel(s);};row.oncontextmenu=e=>{e.preventDefault();Store.select(s.id);contextMenu(s,e.clientX,e.clientY);};const lock=button('','Lock or unlock '+(s.name||names[s.type]),s.locked?'lock':'unlock');lock.onclick=e=>{e.stopPropagation();mutate('Toggle lock',()=>{s.locked=!s.locked;Store.save();});};row.insertBefore(lock,row.querySelector('button'));});};}
 // Paint optional trend annotations from the same anchors as its hit geometry.
 const renderShape=Renderer.drawShape;
 Renderer.drawShape=function(s){
  renderShape.call(this,s);
  if(!['trend','arrow'].includes(s.type)||!D.visible(s))return;
  const a=Coords.pointToScreen(s.points[0]),b=Coords.pointToScreen(s.points[1]);
  if([a.x,a.y,b.x,b.y].some(v=>!Number.isFinite(v)))return;
  const r=D.plotRect(),col=s.style?.color||'#3974f5',lineOp=clamp01(s.style?.opacity,1),strokeCol=rgbaHex(col,lineOp);
  ctx.save();ctx.beginPath();ctx.rect(0,0,r.width,r.height);ctx.clip();ctx.fillStyle=strokeCol;ctx.strokeStyle=strokeCol;ctx.setLineDash([]);
  function arrow(at,from){const theta=Math.atan2(at.y-from.y,at.x-from.x),size=8+(s.style?.width||2);ctx.beginPath();ctx.moveTo(at.x,at.y);ctx.lineTo(at.x-Math.cos(theta-.43)*size,at.y-Math.sin(theta-.43)*size);ctx.lineTo(at.x-Math.cos(theta+.43)*size,at.y-Math.sin(theta+.43)*size);ctx.closePath();ctx.fill();}
  if(s.endMarker==='arrow'||s.endMarker==='both')arrow(b,a);if(s.endMarker==='both')arrow(a,b);
  if(s.showStats&&(s.selected||s.alwaysStats)){
   const delta=s.points[1].price-s.points[0].price,percent=s.points[0].price?delta/Math.abs(s.points[0].price)*100:0;
   const bars=Math.abs(D.coordinates.timeToLogical(s.points[1].time)-D.coordinates.timeToLogical(s.points[0].time));
   const text=`${delta>=0?'+':''}${formatPrice(delta)}  (${percent.toFixed(2)}%) · ${bars.toFixed(1)} bars`;
   ctx.font='10px -apple-system,Segoe UI,Arial,sans-serif';const width=ctx.measureText(text).width+12,x=Math.max(3,Math.min(r.right-width-3,(a.x+b.x-width)/2)),y=Math.max(16,Math.min(r.bottom-5,(a.y+b.y)/2-10));ctx.fillStyle=rgbaHex(Theme.current==='dark'?'#1e283b':'#edf3ff',0.92*lineOp);ctx.fillRect(x,y-14,width,19);ctx.fillStyle=strokeCol;ctx.fillText(text,x+6,y);
  }
  ctx.restore();if(s.showPriceLabels)for(const p of s.points){const y=Coords.priceToY(p.price);if(Number.isFinite(y)&&y>=0&&y<=r.bottom)this.priceTag(y,p.price,col,lineOp);}
 };
 Renderer.label=function(x,y,text,color,size=12,opacity=1){
  if(!text)return;const lines=String(text).split('\n'),lineHeight=size+5,op=clamp01(opacity,1);
  ctx.save();ctx.font=`${size}px -apple-system,Segoe UI,Arial,sans-serif`;ctx.textAlign='left';ctx.textBaseline='alphabetic';
  const width=Math.max(...lines.map(line=>ctx.measureText(line).width))+8;
  const bgAlpha=(Theme.current==='dark'?.92:.94)*op;
  ctx.fillStyle=Theme.current==='dark'?`rgba(23,28,40,${bgAlpha})`:`rgba(255,255,255,${bgAlpha})`;ctx.fillRect(x,y-size-4,width,(lines.length-1)*lineHeight+size+8);
  ctx.fillStyle=rgbaHex(color||(Theme.current==='dark'?'#d9dfeb':'#19212f'),op);lines.forEach((line,i)=>ctx.fillText(line,x+4,y-2+i*lineHeight));ctx.restore();
 };
 const captureAnnotationTemplate=TemplateStore.capture;
 TemplateStore.capture=function(s){const value=captureAnnotationTemplate.call(this,s);for(const key of ['endMarker','showStats','showPriceLabels'])if(s[key]!==undefined)value[key]=s[key];return value;};
 function field(label,path,value,type='number',options={}){if(type==='check')return `<label class="check"><input type="checkbox" data-path="${path}" ${value?'checked':''}>${esc(label)}</label>`;if(type==='opacity'){const pct=Math.round(clamp01(value,options.fallback??1)*100);return `<label class="opacity-field"><span>${esc(label)}</span><span class="opacity-control"><input data-path="${path}" data-opacity="1" type="range" min="0" max="100" step="1" value="${pct}" aria-label="${esc(label)}"><output class="opacity-pct">${pct}%</output></span></label>`;}if(type==='select')return `<label>${esc(label)}<select data-path="${path}">${options.values.map(v=>`<option value="${esc(Array.isArray(v)?v[0]:v)}" ${String(value)===String(Array.isArray(v)?v[0]:v)?'selected':''}>${esc(Array.isArray(v)?v[1]:v)}</option>`).join('')}</select></label>`;return `<label>${esc(label)}<input data-path="${path}" type="${type}" value="${esc(value??'')}" ${type==='number'?'step="any"':''} ${options.min!=null?'min="'+options.min+'"':''} ${options.max!=null?'max="'+options.max+'"':''}></label>`;}
 function readPath(o,path){return path.split('.').reduce((v,k)=>v?.[k],o);}
 function writePath(o,path,value){const parts=path.split('.');let current=o;for(const k of parts.slice(0,-1)){if(!current[k])current[k]={};current=current[k];}current[parts.at(-1)]=value;}
 function syncDialogViewport(){const view=window.visualViewport;document.documentElement.style.setProperty('--btt-dialog-height',(view?.height??innerHeight)+'px');document.documentElement.style.setProperty('--btt-dialog-top',Math.max(0,view?.offsetTop||0)+'px');}
 window.addEventListener('resize',syncDialogViewport);window.visualViewport?.addEventListener('resize',syncDialogViewport);window.visualViewport?.addEventListener('scroll',syncDialogViewport);syncDialogViewport();
 function createDialog(title,tabs,render,actions){syncDialogViewport();dismissMenu();if(properties)closeProperties(false);document.getElementById('settingsPopup')?.remove();const shade=document.createElement('div');shade.className='dialog-shade btt2-ui';const el=document.createElement('section');el.className='btt-dialog';el.id='drawingDialog';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label',title);el.innerHTML='<div class="dialog-header"><h2>'+esc(title)+'</h2><button aria-label="Cancel and close">×</button></div><div class="dialog-tabs" role="tablist"></div><div class="dialog-content"></div><div class="dialog-error" role="status"></div><div class="dialog-footer"></div>';shade.append(el);document.body.append(shade);let active=tabs[0];function select(name){active=name;el.querySelectorAll('[role=tab]').forEach(b=>{b.classList.toggle('active',b.textContent===name);b.setAttribute('aria-selected',String(b.textContent===name));});render(el.querySelector('.dialog-content'),name);}for(const tab of tabs){const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.textContent=tab;b.onclick=()=>select(tab);el.querySelector('.dialog-tabs').append(b);}el.querySelector('.dialog-header button').onclick=()=>actions.cancel();for(const a of actions.buttons){if(a.spacer){const s=document.createElement('span');s.className='spacer';el.querySelector('.dialog-footer').append(s);continue;}const b=document.createElement('button');b.type='button';b.textContent=a.label;b.className=a.primary?'primary':'';b.onclick=a.run;el.querySelector('.dialog-footer').append(b);}shade.addEventListener('pointerdown',e=>{if(e.target===shade)actions.cancel();});shade.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();actions.cancel();}if(e.key==='Tab'){const elements=[...el.querySelectorAll('button,input,select,textarea')].filter(x=>!x.disabled&&x.offsetParent!==null),first=elements[0],last=elements.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});select(active);el.querySelector('.dialog-header button').focus();return{shade,el,select};}
 function closeProperties(save){if(!properties)return;const p=properties;properties=null;if(p.drawing){if(save)D.commit();else D.cancel();}else if(!save)p.cancel?.();p.shade.remove();Renderer.render();syncSelection();}
 function openProperties(s,initialTab){if(!s)return;const id=s.id,namespace=Store._key();closeProperties(false);if(Store._key()!==namespace)return;s=Store.get(id);if(!s)return;const before=clone(s);D.begin('Edit '+(names[s.type]||s.type));const isPosition=['long','short'].includes(s.type);if(isPosition)P.normalize(s,app.renderedBars);s.style||={};let refs;
  function content(box,tab){let h='';if(tab==='Inputs'){
   const sp=typeof BTT2Instruments!=='undefined'?BTT2Instruments.specFor(app.symbol):null;
   const pipSz=Number(s.position.pipSize)>0?Number(s.position.pipSize):(sp?.pipSize||0.0001);
   const dir=s.type==='short'?-1:1;
   const curTpPips=Number.isFinite(s.tp)&&Number.isFinite(s.entry)?Number(((dir*(s.tp-s.entry))/pipSz).toFixed(1)):'';
   const curSlPips=Number.isFinite(s.sl)&&Number.isFinite(s.entry)?Number(((dir*(s.entry-s.sl))/pipSz).toFixed(1)):'';
   const uLbl=sp?.unit==='pts'?'pts':'pips',minLotLbl=sp?.minLot??0.01;
   h=field('Entry price','entry',s.entry)+field('Target price','tp',s.tp)+`<label>Target (${uLbl})<input id="posTpPipsInp" type="number" step="0.1" value="${curTpPips}"></label>`+field('Stop price','sl',s.sl)+`<label>Stop (${uLbl})<input id="posSlPipsInp" type="number" step="0.1" value="${curSlPips}"></label>`+field('Distance units','position.measurementUnit',s.position.measurementUnit,'select',{values:[['auto','Auto: Forex pips'],['pips','Pips'],['points','Price points']]})+field('Custom pip size','position.pipSize',s.position.pipSize)+'<small>Adjust by exact Price OR by Pips/Points — changing one updates the other automatically.</small><h3>Position sizing</h3>'+field('Sizing mode','position.riskMode',s.position.riskMode,'select',{values:[['manual','Manual Lot / Quantity'],['amount','Fixed risk ($ USD)'],['percent','Account risk %']]})+field('Account size ($)','position.accountSize',s.position.accountSize)+field('Risk ($ or %)','position.riskAmount',s.position.riskAmount)+field(`Lot size (${minLotLbl} min)`,'position.quantity',s.position.quantity)+field('Value per price unit','position.pointValue',s.position.pointValue)+field('Lot step','position.lotSize',s.position.lotSize)+field('Leverage','position.leverage',s.position.leverage)+field('Account currency','position.accountCurrency',s.position.accountCurrency,'text')+field('Quote currency','position.quoteCurrency',s.position.quoteCurrency,'text')+'<div class="dialog-summary" id="positionSummary"></div>';
  }else if(tab==='Style'){
   if(isPosition){h=field('Target colour','position.targetColor',s.position.targetColor,'color')+field('Stop colour','position.stopColor',s.position.stopColor,'color')+field('Fill opacity','position.opacity',s.position.opacity,'opacity',{fallback:0.18})+field('Border opacity','position.lineOpacity',s.position.lineOpacity??1,'opacity',{fallback:1})+field('Border width','position.lineWidth',s.position.lineWidth,'number',{min:1,max:5})+field('Compact statistics','position.compact',s.position.compact,'check')+field('Always show statistics','position.showAlways',s.position.showAlways,'check')+field('Price labels','position.showPriceLabels',s.position.showPriceLabels,'check');}
   else if(s.type==='text'){h=field('Text colour','style.fontColor',s.style.fontColor||(Theme.current==='dark'?'#d9dfeb':'#19212f'),'color')+field('Text opacity','style.fontOpacity',s.style.fontOpacity??1,'opacity',{fallback:1})+field('Font size','style.fontSize',s.style.fontSize||12,'number',{min:8,max:40});}
   else{h=field('Line colour','style.color',s.style.color||'#3974f5','color')+field('Line opacity','style.opacity',s.style.opacity??1,'opacity',{fallback:1})+field('Width','style.width',s.style.width||2,'select',{values:[1,2,3,4]})+field('Line style','lineStyle',s.lineStyle||'solid','select',{values:[['solid','Solid'],['dashed','Dashed'],['dotted','Dotted']]});if(['rect','fib'].includes(s.type))h+=field('Fill colour','style.fillColor',s.style.fillColor||s.style.color||'#3974f5','color')+field('Fill opacity','style.fillOpacity',s.style.fillOpacity??.12,'opacity',{fallback:0.12});if(s.type==='rect')h+=field('Midline','midline',!!s.midline,'check');if(['trend','arrow'].includes(s.type))h+=field('Extend left','extendLeft',!!s.extendLeft,'check')+field('Extend right','extendRight',!!s.extendRight,'check')+field('End marker','endMarker',s.endMarker||(s.type==='arrow'?'arrow':'none'),'select',{values:[['none','None'],['arrow','Arrow at end'],['both','Arrows both ends']]})+field('Show measurements','showStats',!!s.showStats,'check')+field('Price labels','showPriceLabels',!!s.showPriceLabels,'check');if(s.type==='fib')h+='<label>Levels (comma separated)<input id="fibLevels" value="'+esc((s.fibLevels||[0,.5,1]).join(', '))+'"></label>'+field('Reverse levels','fibReverse',!!s.fibReverse,'check');}
   h+=field('Lock drawing','locked',!!s.locked,'check');
  }else if(tab==='Text'){h='<label>Text</label><textarea data-path="text" aria-label="Drawing text">'+esc(s.text||'')+'</textarea>'+field('Text colour','style.fontColor',s.style.fontColor||(Theme.current==='dark'?'#d9dfeb':'#19212f'),'color')+field('Text opacity','style.fontOpacity',s.style.fontOpacity??1,'opacity',{fallback:1})+field('Font size','style.fontSize',s.style.fontSize||12,'number',{min:8,max:40})+field('Text position','textPosition',s.textPosition||'center-top','select',{values:[['left-top','Left top'],['center-top','Centre top'],['right-top','Right top'],['left-middle','Left middle'],['center-middle','Centre'],['right-middle','Right middle'],['left-bottom','Left bottom'],['center-bottom','Centre bottom'],['right-bottom','Right bottom']]});
  }else if(tab==='Coordinates'){h='<small>Exact anchors. Date and time use UTC; the chart display timezone can differ.</small>';s.points.forEach((p,i)=>{h+='<h3>Point '+(i+1)+'</h3>'+field(isPosition?'Entry price':'Price','points.'+i+'.price',p.price)+`<label>UTC date and time<input type="datetime-local" step="1" data-time="${i}" value="${new Date((p.time-BttTime.OFFSET)*1000).toISOString().slice(0,19)}"></label>`;});if(isPosition)h+=`<label>Right edge (UTC)<input type="datetime-local" step="1" id="positionEnd" value="${new Date((s.endTime-BttTime.OFFSET)*1000).toISOString().slice(0,19)}"></label>`;
  }else if(tab==='Visibility'){h=field('Show drawing','visible',s.visible!==false,'check')+'<h3>Show on intervals</h3>'+TIMEFRAMES.map(t=>`<label class="check"><input type="checkbox" data-tf="${t.key}" ${!s.timeframes||s.timeframes.includes(t.key)?'checked':''}>${esc(t.label)}</label>`).join('');
  }else if(tab==='Templates'){h=field('Drawing name','name',s.name||'','text')+'<label>Template name<input id="newTemplateName" placeholder="My drawing style"></label><button type="button" class="template-chip" id="saveNewTemplate">Save template</button><h3>Saved templates</h3><div id="templateChoices"></div><small>Templates reuse styling and sizing preferences, while keeping the current drawing anchors.</small>';}
  box.innerHTML=h;box.querySelectorAll('[data-path]').forEach(input=>{input.oninput=()=>{const path=input.dataset.path;let v=input.type==='checkbox'?input.checked:input.dataset.opacity==='1'?clamp01(Number(input.value)/100,1):input.type==='number'?input.value===''?null:Number(input.value):input.value;if(input.dataset.opacity==='1'){const out=input.parentElement?.querySelector('.opacity-pct');if(out)out.textContent=Math.round(v*100)+'%';}if(['style.width'].includes(path))v=+v;writePath(s,path,v);if(path==='entry')s.points[0].price=v;if(path==='points.0.price'&&isPosition)s.entry=v;if(isPosition&&(path==='tp'||path==='sl'||path==='entry')){const sp=typeof BTT2Instruments!=='undefined'?BTT2Instruments.specFor(app.symbol):null;const pipSz=Number(s.position.pipSize)>0?Number(s.position.pipSize):(sp?.pipSize||0.0001);const dir=s.type==='short'?-1:1;if($('posTpPipsInp')&&Number.isFinite(s.tp)&&Number.isFinite(s.entry))$('posTpPipsInp').value=Number(((dir*(s.tp-s.entry))/pipSz).toFixed(1));if($('posSlPipsInp')&&Number.isFinite(s.sl)&&Number.isFinite(s.entry))$('posSlPipsInp').value=Number(((dir*(s.entry-s.sl))/pipSz).toFixed(1));}preview();};input.onchange=input.oninput;});if(isPosition){const syncPipsInp=(el,isTp)=>{if(!el)return;el.oninput=()=>{const sp=typeof BTT2Instruments!=='undefined'?BTT2Instruments.specFor(app.symbol):null;const pipSz=Number(s.position.pipSize)>0?Number(s.position.pipSize):(sp?.pipSize||0.0001);const prec=sp?.precision??5;const dir=s.type==='short'?-1:1;const val=Number(el.value);if(Number.isFinite(val)&&val>0&&Number.isFinite(s.entry)){const px=Number((isTp?s.entry+dir*val*pipSz:s.entry-dir*val*pipSz).toFixed(prec));s[isTp?'tp':'sl']=px;const pxInp=box.querySelector(`[data-path="${isTp?'tp':'sl'}"]`);if(pxInp)pxInp.value=px;preview();}};};syncPipsInp($('posTpPipsInp'),true);syncPipsInp($('posSlPipsInp'),false);}box.querySelectorAll('[data-time]').forEach(input=>input.onchange=()=>{const v=Date.parse(input.value+'Z')/1000;if(Number.isFinite(v)){s.points[+input.dataset.time].time=v+BttTime.OFFSET;preview();}});box.querySelectorAll('[data-tf]').forEach(input=>input.onchange=()=>{s.timeframes=[...box.querySelectorAll('[data-tf]:checked')].map(x=>x.dataset.tf);preview();});if($('positionEnd'))$('positionEnd').onchange=e=>{const v=Date.parse(e.target.value+'Z')/1000;if(Number.isFinite(v)){s.endTime=v+BttTime.OFFSET;preview();}};if($('fibLevels'))$('fibLevels').onchange=e=>{const values=e.target.value.split(',').map(v=>Number(v.trim()));if(values.length&&values.length<=20&&values.every(Number.isFinite)){s.fibLevels=values;preview();}else refs.el.querySelector('.dialog-error').textContent='Enter up to 20 numeric levels, such as 0, 0.5, 1.';};
  if(tab==='Templates'){
   $('saveNewTemplate').onclick=()=>{const name=$('newTemplateName').value.trim();if(!name){toast('Enter a template name');return;}TemplateStore.put(s.type,name,TemplateStore.capture(s));toast('Template saved');content(box,'Templates');};
   for(const t of TemplateStore.list(s.type)){
    const row=document.createElement('div');row.className='template-row';
    const b=document.createElement('button');b.type='button';b.className='template-chip';b.textContent='Apply';b.setAttribute('aria-label','Apply template '+t.name);
    b.onclick=()=>{const keep={id:s.id,points:s.points,entry:s.entry,tp:s.tp,sl:s.sl,endTime:s.endTime,name:s.name};Object.assign(s,clone(t.value),keep);TemplateStore.apply(s.type,t.name);preview();toast('Template applied');};
    const name=document.createElement('input');name.value=t.name;name.setAttribute('aria-label','Template name '+t.name);name.style.cssText='width:130px;min-width:60px;flex:1;';
    const rename=document.createElement('button');rename.type='button';rename.textContent='Rename';rename.setAttribute('aria-label','Rename template '+t.name);rename.onclick=()=>{if(!name.value.trim()){toast('Enter a template name');return;}TemplateStore.rename(s.type,t.name,name.value.trim());content(box,'Templates');toast('Template renamed');};
    const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.className='danger';remove.setAttribute('aria-label','Delete template '+t.name);remove.onclick=()=>{TemplateStore.remove(s.type,t.name);content(box,'Templates');toast('Template removed');};
    row.append(b,name,rename,remove);$('templateChoices').append(row);
   }
  }updateSummary();
  }
  function updateSummary(){const el=$('positionSummary');if(!el)return;const info=P.statistics(s);el.textContent=(info.measurement?'Stop: '+info.measurement.risk.toFixed(1)+' '+info.measurement.unit+(info.riskTicks?' ('+info.riskTicks+' ticks)':'')+' · Target: '+info.measurement.reward.toFixed(1)+' '+info.measurement.unit+(info.rewardTicks?' ('+info.rewardTicks+' ticks)':'')+' · ':'')+'R/R: '+(Number.isFinite(info.rr)?info.rr.toFixed(2):'—')+' · Lot: '+(info.quantity!=null?info.quantity.toFixed(3).replace(/0$/,''):'—')+(info.riskMoney!=null?' · Risk: $'+info.riskMoney.toFixed(2):'')+(info.rewardMoney!=null?' · Reward: $'+info.rewardMoney.toFixed(2):'')+(info.missing.length?' · Needs: '+info.missing.join(', '):'')+(info.warnings.length?' · '+info.warnings.join(' · '):'');}
  function valid(){
   if(s.points.some(p=>!Number.isFinite(p.time)||!Number.isFinite(p.price)))return 'Enter valid point coordinates.';
   if(s.style.width!=null&&!(s.style.width>=1&&s.style.width<=8))return 'Line width must be between 1 and 8.';
   if(s.style.fontSize!=null&&!(s.style.fontSize>=8&&s.style.fontSize<=40))return 'Text size must be between 8 and 40.';
   if(s.style.opacity!=null&&!(s.style.opacity>=0&&s.style.opacity<=1))return 'Line opacity must be between 0% and 100%.';
   if(s.style.fillOpacity!=null&&!(s.style.fillOpacity>=0&&s.style.fillOpacity<=1))return 'Fill opacity must be between 0% and 100%.';
   if(s.style.fontOpacity!=null&&!(s.style.fontOpacity>=0&&s.style.fontOpacity<=1))return 'Text opacity must be between 0% and 100%.';
   if($('fibLevels')){const levels=$('fibLevels').value.split(',');if(!levels.length||levels.length>20||levels.some(v=>!v.trim()||!Number.isFinite(Number(v))))return 'Enter up to 20 numeric levels, such as 0, 0.5, 1.';}
   if(isPosition){const dir=s.type==='long'?1:-1;if(![s.entry,s.tp,s.sl].every(Number.isFinite)||dir*(s.tp-s.entry)<=0||dir*(s.entry-s.sl)<=0)return 'Long: stop < entry < target. Short: target < entry < stop.';if(!Number.isFinite(s.endTime)||s.endTime<s.points[0].time)return 'The right edge must be after the entry time.';if(!(s.position.opacity>=0&&s.position.opacity<=1))return 'Fill opacity must be between 0% and 100%.';if(s.position.lineOpacity!=null&&!(s.position.lineOpacity>=0&&s.position.lineOpacity<=1))return 'Border opacity must be between 0% and 100%.';if(!(s.position.lineWidth>=1&&s.position.lineWidth<=5))return 'Border width must be between 1 and 5.';for(const key of ['accountSize','riskAmount','pointValue','lotSize','leverage','pipSize'])if(s.position[key]!=null&&!(Number.isFinite(s.position[key])&&s.position[key]>0))return 'Sizing values must be positive, or left blank.';}
   return '';
  }
  function preview(){const error=valid();if(refs)refs.el.querySelector('.dialog-error').textContent=error;updateSummary();if(!error){Renderer.render();ObjectTree.render();}}
  refs=createDialog((names[s.type]||s.type)+' settings',isPosition?['Inputs','Style','Coordinates','Visibility','Templates']:['Style','Text','Coordinates','Visibility','Templates'],content,{cancel:()=>closeProperties(false),buttons:[{label:'Delete',run:()=>{closeProperties(false);Store.remove(s.id);Renderer.render();}},{spacer:true},{label:'Cancel',run:()=>closeProperties(false)},{label:'OK',primary:true,run:()=>{const error=valid();if(error){refs.el.querySelector('.dialog-error').textContent=error;return;}Store.save();closeProperties(true);ObjectTree.render();toast('Drawing updated');}}]});if(initialTab)refs.select(initialTab);properties={...refs,drawing:true,before};syncSelection();
 }
 openStylePanel=openProperties;
 closeStylePanel=()=>{if(properties)closeProperties(false);$('settingsPopup')?.remove();$('styleChip')?.remove();};
 function haksSettings(){
  const original=HaksRanges.state();let prefs={...original};
  const dialog=createDialog('HAKS range settings',['Settings'],box=>{
   box.innerHTML=field('Enable HAKS','enabled',prefs.enabled,'check')+field('Structure','structure',prefs.structure,'select',{values:[['close','Closing-price swings'],['wick','Wick swings']]})+field('Sweeps','sweeps',prefs.sweeps,'select',{values:[['both','Wicks or closes'],['wick','Wicks only'],['close','Closes only']]})+field('Reference memory','keepPivots',prefs.keepPivots,'number',{min:20,max:200})+field('Show evidence','evidence',prefs.evidence,'check')+field('Show status','panel',prefs.panel,'check')+'<small>Uses closed higher-timeframe rejections. H1 and lower use Daily; H4 uses Weekly; Daily and Weekly use Monthly. No qualifying ranges means no range lines.</small>';
   box.querySelectorAll('[data-path]').forEach(input=>input.onchange=()=>{prefs[input.dataset.path]=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;HaksRanges.configure(prefs);HaksRanges.mountSelector(picker,value=>{prefs.selectedRanks=value;});});
   const picker=document.createElement('div');box.append(picker);HaksRanges.mountSelector(picker,value=>{prefs.selectedRanks=value;});
  },{cancel:()=>closeProperties(false),buttons:[{spacer:true},{label:'Cancel',run:()=>closeProperties(false)},{label:'OK',primary:true,run:()=>{HaksRanges.configure(prefs);closeProperties(true);}}]});
  properties={...dialog,drawing:false,cancel:()=>HaksRanges.configure(original)};
 }
 function chartSettings(){const before={theme:Theme.current,timezone:chartTimezone};let dialog;const prefs=JSON.parse(localStorage.getItem('btt2_chart_appearance')||'{}');const originalPrefs=clone(prefs);function apply(){localStorage.setItem('btt2_chart_appearance',JSON.stringify(prefs));Theme.apply(prefs.theme||Theme.current);app.chart?.applyOptions({grid:{vertLines:{visible:prefs.grid!==false},horzLines:{visible:prefs.grid!==false}},rightPriceScale:{mode:prefs.scale==='log'?1:0}});if(prefs.zone)setChartTimezone(prefs.zone);Renderer.render();sync();}
  dialog=createDialog('Chart settings',['Appearance','Chart','Workspace'],(box,tab)=>{if(tab==='Appearance')box.innerHTML=field('Theme','theme',prefs.theme||Theme.current,'select',{values:[['dark','Dark'],['light','Light']]})+field('Dark style','style',prefs.style||'obsidian','select',{values:[['obsidian','HAK Obsidian (Default)'],['classic','Midnight Classic']]})+field('Show grid','grid',prefs.grid!==false,'check')+'<small>Price scale: drag vertically to stretch or compress prices. Double-click the scale to restore automatic fitting.</small>';else if(tab==='Chart')box.innerHTML=field('Price scale','scale',prefs.scale||'normal','select',{values:[['normal','Regular'],['log','Logarithmic']]})+field('Display timezone','zone',chartTimezone,'select',{values:[['Africa/Lagos','UTC+1 Lagos'],['UTC','UTC'],['America/New_York','New York'],['Europe/London','London']]})+'<small>Changing display timezone changes labels only. Local CSV timestamps and drawing anchors stay attached to their candles.</small>';else box.innerHTML='<p>Your chart data stays on this PC. Export a workspace backup to keep a portable copy of drawings, templates, observations and settings.</p><button class="template-chip" id="settingsExport">Export backup</button><button class="template-chip" id="settingsImport">Import backup…</button>';box.querySelectorAll('[data-path]').forEach(input=>input.onchange=()=>{prefs[input.dataset.path]=input.type==='checkbox'?input.checked:input.value;apply();});if($('settingsExport'))$('settingsExport').onclick=exportWorkspace;if($('settingsImport'))$('settingsImport').onclick=importWorkspace;},{cancel:()=>closeProperties(false),buttons:[{spacer:true},{label:'Cancel',run:()=>closeProperties(false)},{label:'OK',primary:true,run:()=>{apply();closeProperties(true);}}]});properties={...dialog,drawing:false,cancel:()=>{Object.keys(prefs).forEach(k=>delete prefs[k]);Object.assign(prefs,originalPrefs);prefs.theme=before.theme;prefs.zone=before.timezone;localStorage.setItem('btt2_chart_appearance',JSON.stringify(prefs));apply();}};}
 function openOfflineModal(){
  const O=typeof OfflineData!=='undefined'?OfflineData:null;if(!O){toast('Offline storage unavailable');return;}
  let ctrl=null;
  const dialog=createDialog('Offline Data & Mode',['Offline'],(box)=>{
   const renderBody=()=>{
    const st=O.state(),readyCount=Number(st.count)||0,totalCount=Number(st.total)||0;
    const isRemote=typeof isRemoteChartEnv==='function'?isRemoteChartEnv():(location.hostname!=='127.0.0.1'&&location.hostname!=='localhost');
    const when=st.downloadedAt?new Date(st.downloadedAt).toLocaleString():'Never';
    box.innerHTML=`<div class="dialog-summary" id="offlineStatusBox">`
     +`<strong>Status:</strong> ${readyCount>0?`Offline Ready ✓ (${readyCount}/${totalCount||readyCount} files saved)`:'Not downloaded yet'}<br>`
     +`<strong>Last saved:</strong> ${esc(when)}<br>`
     +`<strong>Mode:</strong> ${O.isOfflineActive()?'Using local phone storage (works with zero network)':'Online / auto-sync'}</div>`
     +(isRemote?`<label class="check" style="margin-top:12px"><input type="checkbox" id="offlineModeToggle" ${O.isOfflineActive()?'checked':''}> Activate Local Offline Mode (use saved phone data when no network)</label>`
     +`<label class="check" style="margin-top:6px"><input type="checkbox" id="offlineAutoSyncToggle" ${O.autoSyncEnabled()?'checked':''}> Auto-update new candles when online</label>`
     :`<small>Your PC desktop app already keeps all data files locally in your BTT2 folder.</small>`)
     +`<div id="offlineProgWrap" style="margin:12px 0;display:none"><div id="offlineProgText" style="font-size:11px;margin-bottom:5px">Preparing…</div><div style="height:8px;border-radius:4px;background:var(--border);overflow:hidden"><div id="offlineProgBar" style="height:100%;width:0%;background:var(--accent);transition:width .15s"></div></div></div>`
     +`<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">`
     +`<button type="button" class="template-chip" id="btnStartOfflineDl">⬇ ${readyCount>0?(totalCount&&readyCount<totalCount?'Resume / Update Offline Data':'Update New Candles Only'):'Download Full Data for Offline'}</button>`
     +(readyCount>0?`<button type="button" class="template-chip" id="btnClearOffline">Clear Offline Cache</button>`:'')
     +`</div><small>Downloads full history once, then future updates only fetch new candles from where your phone stopped (and resume automatically if interrupted).</small>`;
    const tog=$('offlineModeToggle');
    if(tog)tog.onchange=()=>{
     if(tog.checked&&!(Number(O.state().count)>0)){tog.checked=false;toast('Download full data first');return;}
     O.setOfflineMode(tog.checked);renderBody();
     toast(tog.checked?'Local Offline Mode activated ✓':'Online mode restored');
    };
    const autoTog=$('offlineAutoSyncToggle');
    if(autoTog)autoTog.onchange=()=>{
     O.setAutoSync(autoTog.checked);renderBody();
     toast(autoTog.checked?'Auto-update when online enabled ✓':'Auto-update paused');
    };
    const dlBtn=$('btnStartOfflineDl');
    if(dlBtn)dlBtn.onclick=async()=>{
     if(ctrl){ctrl.abort();return;}
     ctrl=new AbortController();dlBtn.textContent='Cancel download';
     const wrap=$('offlineProgWrap'),txt=$('offlineProgText'),bar=$('offlineProgBar');
     wrap.style.display='block';
     try{
      const res=await O.downloadAll((done,total,failed,stats)=>{
       const pct=total?Math.round(done/total*100):0;
       bar.style.width=pct+'%';
       const parts=[];
       if(stats?.skipped)parts.push(stats.skipped+' skipped');
       if(stats?.tailed)parts.push(stats.tailed+' tail');
       if(stats?.full)parts.push(stats.full+' full');
       if(failed)parts.push(failed+' failed');
       txt.textContent=`Checking ${done} / ${total} (${pct}%)${parts.length?' · '+parts.join(', '):''}…`;
      },ctrl.signal);
      ctrl=null;renderBody();
      if(res.skipped===res.total)toast(`All ${res.total} files are already up to date ✓`);
      else toast(`Offline Ready ✓ (${res.tailed} tail, ${res.full} full, ${res.skipped} skipped)`);
     }catch(err){
      ctrl=null;
      const aborted=err?.name==='AbortError'||String(err?.message||'').includes('cancelled');
      toast(aborted?'Download cancelled':(err?.message||'Download failed'));
      renderBody();
     }
    };
    const clrBtn=$('btnClearOffline');
    if(clrBtn)clrBtn.onclick=async()=>{await O.clearCache();renderBody();toast('Offline cache cleared');};
   };
   renderBody();
  },{cancel:()=>{ctrl?.abort();closeProperties(false);},buttons:[{spacer:true},{label:'Close',primary:true,run:()=>{ctrl?.abort();closeProperties(true);}}]});
  properties={...dialog,drawing:false};
 }
 async function saveScreenshotCanvas(cap){
  if(!cap||!cap.canvas){toast('Chart not ready');return;}
  const sym=String(cap.symbol||app.symbol||'CHART'),tfLabel=String(cap.tfLabel||app.tf?.label||app.tf?.key||'');
  const safeSym=sym.replace(/[^a-z0-9_+-]+/gi,'_');
  const safeTf=tfLabel.replace(/[^a-z0-9_+-]+/gi,'_');
  const stamp=new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  const fileName=`${safeSym}_${safeTf}_${stamp}.png`;
  const blob=await new Promise(resolve=>cap.canvas.toBlob(resolve,'image/png'));
  if(!blob){toast('Could not create screenshot');return;}
  if(typeof window.showSaveFilePicker==='function'){
   try{
    const handle=await window.showSaveFilePicker({suggestedName:fileName,types:[{description:'PNG Image',accept:{'image/png':['.png']}}]});
    const writable=await handle.createWritable();
    await writable.write(blob);await writable.close();
    toast(`Saved ${fileName} ✓`);
    return;
   }catch(err){
    if(err?.name==='AbortError')return;
   }
  }
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=fileName;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
  toast(`Saved ${fileName} ✓`);
 }
 async function captureChartScreenshot(){
  if(window.BTT2Split&&window.BTT2Split.getCount&&window.BTT2Split.getCount()>1){
   const st=window.BTT2Split.getActivePaneState?.()||{symbol:'Active',tfLabel:''};
   const shade=document.createElement('div');shade.className='dialog-shade btt2-ui';
   shade.innerHTML=`<div class="btt-dialog" role="dialog" aria-label="Screenshot Options" style="max-width:360px">
    <div class="dialog-header"><h2>Screenshot Chart</h2><button type="button" id="shotCloseX">×</button></div>
    <div class="dialog-content">
     <p style="margin:0 0 12px;font-size:13px">Choose what to screenshot:</p>
     <div style="display:flex;flex-direction:column;gap:8px">
      <button type="button" class="primary" id="shotAllBtn" style="min-height:42px;text-align:left;padding:8px 12px">📷 All Split Charts Together (${window.BTT2Split.getCount()} screens)</button>
      <button type="button" id="shotActiveBtn" style="min-height:42px;text-align:left;padding:8px 12px;border:1px solid var(--border);background:var(--panel);color:var(--text);border-radius:6px;cursor:pointer">🎯 Active Screen Only (${esc(st.symbol)} · ${esc(st.tfLabel)})</button>
     </div>
    </div>
    <div class="dialog-footer"><div class="spacer"></div><button type="button" id="shotCancelBtn">Cancel</button></div>
   </div>`;
   document.body.appendChild(shade);
   const close=()=>shade.remove();
   shade.querySelector('#shotCloseX').onclick=close;
   shade.querySelector('#shotCancelBtn').onclick=close;
   shade.querySelector('#shotAllBtn').onclick=async()=>{close();const cap=await window.BTT2Split.captureCombined();await saveScreenshotCanvas(cap);};
   shade.querySelector('#shotActiveBtn').onclick=async()=>{close();const cap=await window.BTT2Split.captureActive();await saveScreenshotCanvas(cap);};
   return;
  }
  const area=$('chartArea'),overlay=$('drawCanvas');
  if(!area||!app.chart){toast('Chart not ready');return;}
  const cap=window.BTT2Split?.captureOwnPaneCanvas?.({withTag:true});
  if(cap){await saveScreenshotCanvas(cap);return;}
  const w=area.clientWidth,h=area.clientHeight;
  if(w<20||h<20)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const out=document.createElement('canvas');
  out.width=Math.round(w*dpr);out.height=Math.round(h*dpr);
  const c=out.getContext('2d');
  const dark=typeof Theme!=='undefined'&&Theme.current==='dark';
  c.fillStyle=dark?'#0f1218':'#ffffff';
  c.fillRect(0,0,out.width,out.height);
  try{
   if(typeof app.chart.takeScreenshot==='function'){
    const lcCanvas=app.chart.takeScreenshot(true,false);
    if(lcCanvas)c.drawImage(lcCanvas,0,0,out.width,out.height);
   }else{
    const baseRect=area.getBoundingClientRect();
    for(const cv of $('chartContainer').querySelectorAll('canvas')){
     const r=cv.getBoundingClientRect();
     if(r.width>0&&r.height>0)c.drawImage(cv,(r.left-baseRect.left)*dpr,(r.top-baseRect.top)*dpr,r.width*dpr,r.height*dpr);
    }
   }
  }catch(_){}
  if(overlay&&overlay.width>0&&overlay.height>0){
   c.drawImage(overlay,0,0,out.width,out.height);
  }
  c.save();c.scale(dpr,dpr);
  const sym=String(app.symbol||'CHART'),tfLabel=String(app.tf?.label||app.tf?.key||'');
  const tag=`${sym} · ${tfLabel}`;
  c.font='600 13px -apple-system,Segoe UI,Arial,sans-serif';
  const tw=c.measureText(tag).width+18;
  c.fillStyle=dark?'rgba(15,18,24,0.82)':'rgba(255,255,255,0.88)';
  c.fillRect(10,10,tw,26);
  c.strokeStyle=dark?'rgba(255,255,255,0.16)':'rgba(19,23,34,0.16)';
  c.lineWidth=1;c.strokeRect(10,10,tw,26);
  c.fillStyle=dark?'#e2e8f0':'#131722';
  c.textBaseline='middle';c.fillText(tag,19,23);
  c.restore();
  await saveScreenshotCanvas({canvas:out,symbol:sym,tfLabel});
 }
 function exportWorkspace(){const storage={};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key.startsWith('btt2'))storage[key]=localStorage.getItem(key);}const blob=new Blob([JSON.stringify({format:'BTT2-workspace',version:1,created:new Date().toISOString(),storage},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='BTT-2-workspace-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Workspace backup exported');}
 function importWorkspace(){const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.onchange=async()=>{try{const file=input.files[0];if(!file||file.size>15*1024*1024)throw Error('Choose a workspace JSON smaller than 15 MB.');const p=JSON.parse(await file.text());if(p.format!=='BTT2-workspace'||p.version!==1||!p.storage||typeof p.storage!=='object')throw Error('This is not a BTT 2 workspace backup.');const entries=Object.entries(p.storage);if(entries.some(([k,v])=>!k.startsWith('btt2')||typeof v!=='string'))throw Error('Invalid storage values in backup.');const backup={};for(const[k]of entries)backup[k]=localStorage.getItem(k);try{for(const[k,v]of entries)localStorage.setItem(k,v);}catch(e){for(const[k,v]of Object.entries(backup))v==null?localStorage.removeItem(k):localStorage.setItem(k,v);throw e;}toast('Backup imported. Reloading workspace…');setTimeout(()=>location.reload(),500);}catch(e){toast(e.message);}};input.click();}
 function help(){let dialog;dialog=createDialog('Make the chart yours',['Shortcuts'],box=>{box.innerHTML='<div class="dialog-summary">Esc · Cancel drawing or close a menu<br>Ctrl Z · Undo drawing change<br>Ctrl Shift Z / Ctrl Y · Redo<br>Delete · Remove selected drawing<br>Ctrl D · Duplicate selected drawing<br>Alt T · Trendline<br>Alt H · Horizontal line<br>Alt J · Horizontal ray<br>Alt V · Vertical line<br>Alt R · Reset chart view<br>Shift while drawing · Constrain trendline angle<br>Right-click · Contextual drawing or chart actions<br>Double-click drawing · Detailed properties<br>Drag price scale · Stretch or compress prices<br>Double-click price scale · Auto fit</div><small>Cross and Dot cursor modes are available from the top of the drawing rail. Right-click Magnet to choose weak or strong snapping. The chart uses your local CSV history.</small>';},{cancel:()=>closeProperties(false),buttons:[{spacer:true},{label:'Done',primary:true,run:()=>closeProperties(true)}]});properties={...dialog,drawing:false};}
 document.addEventListener('pointerdown',e=>{if(activeMenu&&!e.target.closest('.floating-menu'))dismissMenu();},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeMenu){dismissMenu();e.preventDefault();e.stopImmediatePropagation();return;}if(activeMenu&&['ArrowDown','ArrowUp'].includes(e.key)){const list=[...activeMenu.querySelectorAll('button:not(:disabled)')],index=list.indexOf(document.activeElement);list[(index+(e.key==='ArrowDown'?1:-1)+list.length)%list.length]?.focus();e.preventDefault();}if(e.key==='Escape'&&properties){closeProperties(false);e.preventDefault();e.stopImmediatePropagation();return;}if(properties||e.target.closest('input,textarea,select,[contenteditable=true]'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate(Store.selected());}if(e.altKey){const tool={t:'trend',h:'hline',j:'hray',v:'vline'}[e.key.toLowerCase()];if(tool){e.preventDefault();D.setTool(tool);}if(e.key.toLowerCase()==='r'){e.preventDefault();resetView();}}},true);
 window.addEventListener('btt2-cancel-tool',()=>{keepDrawing=false;$('keepDrawing')?.classList.remove('active');$('keepDrawing')?.setAttribute('aria-pressed','false');});
 window.addEventListener('btt2-selection',syncSelection);window.addEventListener('btt2-history',e=>{if(!$('btnUndo'))return;$('btnUndo').disabled=!e.detail.canUndo;$('btnRedo').disabled=!e.detail.canRedo;$('magnetMode').classList.toggle('active',e.detail.magnet!=='off');$('magnetMode').title='Magnet: '+e.detail.magnet;$('magnetMode').setAttribute('aria-label','Magnet: '+e.detail.magnet);});window.addEventListener('btt2-save',e=>{const el=$('btt2Save');if(el){el.textContent=e.detail.ok?'Saved locally':'Save failed';el.classList.toggle('error',!e.detail.ok);}if(!e.detail.ok)toast(e.detail.message||'Browser storage is full. Export a backup before closing.');});
 window.addEventListener('btt2-chart-change',()=>{$('toolTemplatePicker')?.remove();dismissMenu();if(properties)closeProperties(false);sync();});window.addEventListener('btt2-replay-follow',sync);
 const originalWlItem=makeWlItem;makeWlItem=function(symbol,section){const row=originalWlItem(symbol,section);const more=document.createElement('button');more.type='button';more.className='wl-touch-menu';more.textContent='⋯';more.setAttribute('aria-label','Actions for '+symbol);more.onclick=e=>{e.stopPropagation();const r=more.getBoundingClientRect();showWlMenu(r.left,r.bottom,symbol,section||'pairs');};row.append(more);return row;};
 let narrowDock=innerWidth<=900;window.addEventListener('resize',()=>{const next=innerWidth<=900;if(next===narrowDock)return;const dock=$('rightDock');if(!dock)return;const open=narrowDock?dock.classList.contains('mobile-open'):!dock.classList.contains('closed');narrowDock=next;dock.classList.remove('mobile-open');setDock(dockMode,open);});
 setupShell();
 window.addEventListener('btt2-ready',()=>{ready=true;Theme.apply(Theme.current,false);sync();new MutationObserver(sync).observe($('ohlcLine'),{childList:true,characterData:true,subtree:true});const prefs=JSON.parse(localStorage.getItem('btt2_chart_appearance')||'{}');if(prefs.grid===false)app.chart.applyOptions({grid:{vertLines:{visible:false},horzLines:{visible:false}}});if(prefs.scale==='log')app.chart.priceScale('right').applyOptions({mode:1});const wait=matchMedia('(prefers-reduced-motion:reduce)').matches?0:Math.max(0,150-(performance.now()-splashStarted));setTimeout(()=>{splashCanClose=true;$('splash').classList.add('done');},wait);});
 // The original boot cannot dismiss the branded loading sequence too early.
 const splashObserver=new MutationObserver(()=>{if(!splashCanClose&&$('splash').classList.contains('done'))$('splash').classList.remove('done');});splashObserver.observe($('splash'),{attributes:true,attributeFilter:['class']});
 setTimeout(()=>{if(!ready){splashCanClose=true;$('splash').classList.add('done');toast('Chart startup is taking longer than expected. Check that local CSV files are available, then refresh.');}},12000);
 setInterval(()=>{if(ready&&!document.hidden)sync();},1000);window.BTT2UI={icon,toast,setDock,resetView,openProperties,chartSettings,haksSettings,openOfflineModal,captureChartScreenshot,exportWorkspace,importWorkspace};
})();
