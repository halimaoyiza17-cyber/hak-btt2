/* Independent observation workspaces (Box 1 & Box 2). Price data and the range engine are shared;
 * drawings, replay clocks and saved views are isolated by observation ID. */
const Observations = {
  key:'btt2_observations_v1',
  collapsedKey:'btt2_obs_boxes_collapsed_v1',
  items:[],
  busy:false,
  collapsedByBox:{1:false,2:false},
  _chan: typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('btt2_sync_v1') : null,
  clone(v){return JSON.parse(JSON.stringify(v));},
  boxOf(o){return Math.max(1, Number(o?.box)||1);},
  boxNumbers(){
    const nums = new Set([1, 2]);
    for(const o of this.items) nums.add(this.boxOf(o));
    return [...nums].sort((a,b)=>a-b);
  },
  loadCollapsed(){
    try{
      const saved=JSON.parse(localStorage.getItem(this.collapsedKey)||'null');
      if(saved&&typeof saved==='object') this.collapsedByBox={1:false,2:false,...saved};
    }catch(_){}
  },
  saveCollapsed(){
    try{localStorage.setItem(this.collapsedKey,JSON.stringify(this.collapsedByBox));}catch(_){}
  },
  load(){
    try{this.items=JSON.parse(localStorage.getItem(this.key)||'[]');}
    catch(e){showHint('Could not read saved observations');}
    this.loadCollapsed();
  },
  save(){
    try{
      localStorage.setItem(this.key,JSON.stringify(this.items));
      try{this._chan?.postMessage({type:'obs-updated',paneId:window.BTT2_PANE_ID||1});}catch(_){}
      return true;
    }catch(e){
      showHint('Observation storage is full. Please free browser storage before saving more.');
      return false;
    }
  },
  current(){return this.items.find(o=>'obs:'+o.id===app.wlSection);},
  view(){let range=null;try{range=app.chart.timeScale().getVisibleRange();}catch(e){}return {tf:app.tf.key,range,chartType:app.chartType};},
  snapReplay(){
    if(typeof app==='undefined'||!app.replay?.active||!Number.isFinite(app.replay.clockTime))return null;
    return {active:true,clockTime:app.replay.clockTime,speedMs:app.replay.speedMs||400,visibleBars:app.replay.visibleBars||100};
  },
  capture(){if(this.busy||app.switching||app._restoringSession||app._offlineClearedWaiting)return;const o=this.current();if(!o)return;Object.assign(o,this.view(),{replay:this.snapReplay()});this.save();Session.save();},
  boxTitle(boxNum){return boxNum===1?'Observations':`Observations ${boxNum}`;},
  saveToBox(points, boxNum){
    const targetBox = Math.max(1, Number(boxNum)||1);
    const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8), ns='obs:'+id;
    const n=1+this.items.filter(o=>o.symbol===app.symbol).reduce((m,o)=>Math.max(m,o.number||0),0);
    const box={id:Store.nextId++,type:'rect',points:this.clone(points),style:{...DEFAULT_STYLE},visible:true,selected:false,text:'Observation '+n,observationId:id};
    persistReplayForSymbol(app.symbol,app.wlSection);
    const rpCopy=this.clone(app.replayBySection[replayNamespace(app.wlSection)]?.[app.symbol]||this.snapReplay()||null);
    const o={id,box:targetBox,symbol:app.symbol,number:n,name:app.symbol+' · '+n,boxId:box.id,created:displayBarTime(points[0].time),replay:rpCopy,...this.view()};
    this.items.push(o);
    if(!this.save()){this.items.pop();return;}
    Store.bySymbol[ns+'|'+app.symbol]=this.clone(Store.items).map(s=>({...s,id:Store.nextId++,selected:false,symbol:ns+'|'+app.symbol,observationId:undefined}));
    Store.bySymbol[ns+'|'+app.symbol].push(box);
    app.replayBySection[ns]={[app.symbol]:this.clone(rpCopy)};
    this.collapsedByBox[targetBox]=false;
    this.saveCollapsed();
    Store.save();Session.save();buildWatchlist();
    showHint('Saved '+o.name+' in '+this.boxTitle(targetBox));
  },
  pickBoxPrompt(points){
    const shade=document.createElement('div');
    shade.className='dialog-shade btt2-ui';
    const counts = this.boxNumbers().map(b=>({
      box:b,
      title:this.boxTitle(b),
      count:this.items.filter(o=>this.boxOf(o)===b).length
    }));
    shade.innerHTML=`<div class="btt-dialog" role="dialog" aria-label="Choose Observations Section" style="max-width:360px">
      <div class="dialog-header"><h2>Save Observation</h2><button type="button" id="obsBoxCloseX" aria-label="Cancel">×</button></div>
      <div class="dialog-content">
        <p style="margin:0 0 10px;font-size:13px">Choose where to save this <strong>${app.symbol}</strong> observation:</p>
        <div style="display:flex;flex-direction:column;gap:8px" id="obsBoxChoices">
          ${counts.map(c=>`<button type="button" class="primary" data-obs-box="${c.box}" style="padding:10px 12px;font-size:13px;display:flex;justify-content:space-between;align-items:center">
            <span>${c.title}</span>
            <span style="opacity:.85;font-size:12px">(${c.count})</span>
          </button>`).join('')}
        </div>
      </div>
      <div class="dialog-footer"><div class="spacer"></div><button type="button" id="obsBoxCancel">Cancel</button></div>
    </div>`;
    document.body.appendChild(shade);
    const cleanup = () => { document.removeEventListener('keydown', onKey); shade.remove(); };
    const onKey = (e) => { if(e.key==='Escape') cleanup(); };
    document.addEventListener('keydown', onKey);
    shade.querySelector('#obsBoxCloseX').onclick=cleanup;
    shade.querySelector('#obsBoxCancel').onclick=cleanup;
    shade.onclick=(e)=>{if(e.target===shade) cleanup();};
    shade.querySelectorAll('[data-obs-box]').forEach(btn=>{
      btn.onclick=()=>{
        const b=Number(btn.dataset.obsBox)||1;
        cleanup();
        this.saveToBox(points, b);
      };
    });
  },
  create(points, targetBox){
    if(!points.every(p=>Number.isFinite(p.time)&&Number.isFinite(p.price))||points[0].time===points[1].time||points[0].price===points[1].price){showHint('Draw a larger observation rectangle');return;}
    if(targetBox!=null){
      this.saveToBox(points, targetBox);
      return;
    }
    this.pickBoxPrompt(points);
  },
  async open(o){
    if(!o)return;
    if(matchMedia('(max-width:900px)').matches&&!window.BTT2_IS_SUBPANE)window.BTT2UI?.setDock?.('watchlist',false);
    if(!window.BTT2_IS_SUBPANE&&(window.BTT2Split?.getActivePane?.()||1)>1){
      window.BTT2Split.sendActive('openObservation',o.id);
      return;
    }
    if(this.busy)return;this.capture();this.busy=true;
    const range=this.clone(o.range),tf=o.tf;
    if(o.replay?.active&&Number.isFinite(o.replay.clockTime)){
      app.replayBySection['obs:'+o.id]=app.replayBySection['obs:'+o.id]||{};
      app.replayBySection['obs:'+o.id][o.symbol]=this.clone(o.replay);
    }
    try{await setSymbolTf(o.symbol,tf,{section:'obs:'+o.id});if(o.chartType!==app.chartType)applyChartType(o.chartType);
      if(range?.from!=null)app.chart.timeScale().setVisibleRange(range);
    }finally{this.busy=false;this.capture();Session.save();buildWatchlist();Renderer.render();window.BTT2Split?.syncChrome?.();}
  },
  box(o){return (Store.bySymbol['obs:'+o.id+'|'+o.symbol]||[]).find(s=>s.id===o.boxId);},
  toggle(o){const s=this.box(o);if(!s)return;s.visible=!s.visible;if(!s.visible)s.selected=false;Store.save();this.renderRows();Renderer.render();ObjectTree.render();},
  tap(shape){const o=this.current();if(!o||shape.id!==o.boxId)return false;const now=Date.now();this.taps=(this.tapId===shape.id&&now-this.tapAt<1500)?this.taps+1:1;this.tapId=shape.id;this.tapAt=now;if(this.taps===3){this.taps=0;this.toggle(o);}return true;},
  mount(parent){
    for(const boxNum of this.boxNumbers()){
      const boxItems=this.items.filter(o=>this.boxOf(o)===boxNum);
      const isCollapsed=!!this.collapsedByBox[boxNum];
      const h=document.createElement('h4');
      h.style.cursor='pointer';
      h.style.userSelect='none';
      const arrow=document.createElement('span');
      arrow.textContent=isCollapsed?'▶':'▼';
      arrow.style.display='inline-block';
      arrow.style.width='14px';
      arrow.style.fontSize='10px';
      const titleSpan=document.createElement('span');
      titleSpan.innerHTML=`${this.boxTitle(boxNum)} <span class="sec-count">(${boxItems.length})</span>`;
      h.appendChild(arrow);
      h.appendChild(titleSpan);
      h.onclick=(e)=>{
        e.stopPropagation();
        this.collapsedByBox[boxNum]=!this.collapsedByBox[boxNum];
        this.saveCollapsed();
        buildWatchlist();
      };
      parent.append(h);
      const body=document.createElement('div');
      body.id='observationRows_'+boxNum;
      body.className='observation-rows';
      body.hidden=isCollapsed;
      parent.append(body);
    }
    this.renderRows();
  },
  renderRows(){
    const activeSec=!window.BTT2_IS_SUBPANE?(window.BTT2Split?.getActivePaneState?.()?.wlSection||app.wlSection):app.wlSection;
    for(const boxNum of this.boxNumbers()){
      const body=document.getElementById('observationRows_'+boxNum);
      if(!body)continue;
      body.replaceChildren();
      const boxItems=this.items.filter(o=>this.boxOf(o)===boxNum);
      if(!boxItems.length){
        const empty=document.createElement('div');
        empty.className='wl-empty';
        empty.textContent=`Draw an observation rectangle ⊡ and choose ${this.boxTitle(boxNum)}.`;
        body.append(empty);
        continue;
      }
      const orderKey='observations_'+boxNum;
      for(const o of ListOrder.sort(orderKey,boxItems,o=>o.id)){
        const row=document.createElement('div');
        row.className='obs-row'+('obs:'+o.id===activeSec?' active':'');
        row.dataset.obsId=o.id;
        const star=document.createElement('button');
        star.className='obs-star '+(o.star||'');
        star.textContent=o.star?'★':'☆';
        star.title='Star (blue → red → black/no setup → off)';
        star.setAttribute('aria-label','Star '+o.name+(o.star?' · '+o.star:''));
        star.onclick=e=>{e.stopPropagation();o.star=!o.star?'blue':o.star==='blue'?'red':o.star==='red'?'black':null;this.save();this.renderRows();};
        const name=document.createElement('button');
        name.className='obs-name';
        name.textContent=o.name;
        name.title='Open '+o.name;
        name.onclick=()=>this.open(o);
        const eye=document.createElement('button');
        const visible=this.box(o)?.visible!==false;
        eye.className='obs-eye';
        eye.textContent=visible?'◉':'⊘';
        eye.title=visible?'Hide observation box':'Show observation box';
        eye.setAttribute('aria-label',eye.title+' '+o.name);
        eye.onclick=()=>this.toggle(o);
        const menu=document.createElement('button');
        menu.textContent='⋯';
        menu.title='Observation options '+o.name;
        const detail=document.createElement('small');
        detail.textContent=o.tf+' · '+o.created;
        const actions=document.createElement('div');
        actions.className='obs-actions';
        actions.hidden=true;
        const rename=document.createElement('button');
        rename.textContent='Rename';
        rename.onclick=()=>{
          const input=document.createElement('input');input.value=o.name;input.maxLength=80;
          const done=document.createElement('button');done.textContent='Save name';
          done.onclick=()=>{o.name=input.value.trim()||o.name;this.save();buildWatchlist();};
          actions.replaceChildren(input,done);input.focus();
        };
        const otherBox=boxNum===1?2:1;
        const moveBtn=document.createElement('button');
        moveBtn.textContent=`Move to ${this.boxTitle(otherBox)}`;
        moveBtn.onclick=()=>{o.box=otherBox;this.collapsedByBox[otherBox]=false;this.saveCollapsed();this.save();buildWatchlist();showHint(`Moved ${o.name} to ${this.boxTitle(otherBox)}`);};
        const del=document.createElement('button');
        del.textContent='Delete observation';
        del.onclick=()=>this.remove(o);
        actions.append(rename,moveBtn,del);
        menu.onclick=()=>{actions.hidden=!actions.hidden;};
        row.append(star,name,eye,menu,detail,actions);
        ListOrder.bind(row,orderKey,o.id);
        body.append(row);
      }
    }
  },
  async remove(o){
    this.capture();
    if(this.current()?.id===o.id)await setSymbolTf(o.symbol,o.tf,{section:'pairs'});
    const index=this.items.indexOf(o);
    this.items.splice(index,1);
    this.save();buildWatchlist();
    const toast=document.createElement('div');
    toast.className='obs-undo';
    toast.textContent='Observation deleted. ';
    const undo=document.createElement('button');
    undo.textContent='Undo';
    undo.onclick=()=>{this.items.splice(Math.min(index,this.items.length),0,o);this.save();buildWatchlist();toast.remove();};
    toast.append(undo);
    document.body.append(toast);
    setTimeout(()=>toast.remove(),15000);
    // Keep its isolated drawing/clock slot for Undo; never touch market data.
  }
};
Observations.load();
window.Observations = Observations;
if(Observations._chan){
  Observations._chan.addEventListener('message',ev=>{
    if(ev?.data?.type==='obs-updated'&&ev.data.paneId!==(window.BTT2_PANE_ID||1)){
      Observations.load();
      if(typeof buildWatchlist==='function')buildWatchlist();
    }
  });
}
window.addEventListener('storage',ev=>{if(ev.key===Observations.key||ev.key===Observations.collapsedKey){Observations.load();if(typeof buildWatchlist==='function')buildWatchlist();}});
window.addEventListener('pagehide',()=>{Observations.capture();Store.save();Session.save();});
window.addEventListener('beforeunload',()=>{Observations.capture();Store.save();Session.save();});
setInterval(()=>{Observations.capture();try{if(!app._restoringSession&&!app.switching&&app.fullData?.length)Session.save();}catch(_){}},1500);
