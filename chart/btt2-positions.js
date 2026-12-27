/* BTT 2 position drawings: deterministic measurements, not executable orders. */
(function(root){
 'use strict';
 const defaults={targetColor:'#089981',stopColor:'#f23645',opacity:.18,lineOpacity:1,lineWidth:1,
  showAlways:false,compact:false,showPriceLabels:true,accountSize:null,riskMode:'manual',
  riskAmount:null,quantity:null,pointValue:null,lotSize:null,leverage:null,
  accountCurrency:'',quoteCurrency:'',measurementUnit:'auto',pipSize:null};
 const positive=v=>v!==null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
 const validColor=v=>/^#[0-9a-f]{6}$/i.test(v||'');
 function isPosition(s){return s&&(s.type==='long'||s.type==='short');}
 const forexCurrencies=new Set(['USD','EUR','GBP','JPY','CHF','AUD','CAD','NZD','CNH','CNY','HKD','NOK','SEK','SGD','DKK','MXN','ZAR','TRY','PLN','HUF','CZK','ILS','THB','INR','RUB','BRL','KRW']);
 function measurement(s,symbol,outcome){
  const p={...defaults,...s.position},requested=['auto','pips','points'].includes(p.measurementUnit)?p.measurementUnit:'auto';
  const dir=s.type==='short'?-1:1;
  const I=root.BTT2Instruments;
  if(I&&typeof I.specFor==='function'){
   const sp=I.specFor(symbol||s.symbol||'');
   const custom=positive(p.pipSize);
   const pipSize=requested==='points'?null:(custom||(sp.pipSize!==1?sp.pipSize:sp.assetClass==='forex'||sp.assetClass==='metal'?sp.pipSize:null));
   const divisor=pipSize||1;
   return {unit:pipSize?'pips':sp.unit==='pts'?'pts':'points',pipSize,source:pipSize?(custom?'custom':sp.assetClass):sp.assetClass,
    risk:dir*(s.entry-s.sl)/divisor,reward:dir*(s.tp-s.entry)/divisor,pnl:outcome?.pnl!=null?outcome.pnl/divisor:null,
    note:''};
  }
  const instrument=String(symbol||s.symbol||'').split('|').at(-1).split(':').at(-1).toUpperCase().trim().replace('/','');
  const forex=instrument.length===6&&instrument.slice(0,3)!==instrument.slice(3)&&forexCurrencies.has(instrument.slice(0,3))&&forexCurrencies.has(instrument.slice(3));
  const custom=positive(p.pipSize),resolved=custom||(forex?(instrument.endsWith('JPY') ? .01 : .0001):null);
  const pipSize=requested==='points'?null:resolved;
  const divisor=pipSize||1;
  return {unit:pipSize?'pips':'points',pipSize,source:pipSize?(custom?'custom':'forex'):'points',
   risk:dir*(s.entry-s.sl)/divisor,reward:dir*(s.tp-s.entry)/divisor,pnl:outcome?.pnl!=null?outcome.pnl/divisor:null,
   note:!pipSize&&requested==='pips'?'Pip size is undefined for this instrument; showing price points. Enter a custom pip size.':''};
 }
 function containingTime(time,bars){
  if(!Number.isFinite(time)||!bars?.length||time<bars[0].time||time>bars[bars.length-1].time)return time;
  let a=0,z=bars.length;while(a<z){const m=(a+z)>>1;if(bars[m].time<=time)a=m+1;else z=m;}
  return bars[Math.max(0,a-1)].time;
 }
 function normalize(s,bars){
  if(!isPosition(s))return s;
  const previous=s.position||{};
  s.position={...defaults,...previous};
  const p=s.position;
  p.targetColor=validColor(p.targetColor)?p.targetColor:defaults.targetColor;
  p.stopColor=validColor(p.stopColor)?p.stopColor:defaults.stopColor;
  p.opacity=(previous.opacity===undefined||previous.opacity===''||previous.opacity===null||!Number.isFinite(Number(previous.opacity)))?defaults.opacity:Math.max(0,Math.min(1,Number(previous.opacity)));
  p.lineOpacity=(previous.lineOpacity===undefined||previous.lineOpacity===''||previous.lineOpacity===null||!Number.isFinite(Number(previous.lineOpacity)))?defaults.lineOpacity:Math.max(0,Math.min(1,Number(previous.lineOpacity)));
  p.lineWidth=Math.max(1,Math.min(5,positive(p.lineWidth)||1));
  p.showAlways=previous.showAlways==null?!!previous.alwaysStats:!!previous.showAlways;p.compact=!!p.compact;p.showPriceLabels=p.showPriceLabels!==false;
  p.riskMode=['manual','amount','percent'].includes(p.riskMode)?p.riskMode:'manual';
  p.measurementUnit=['auto','pips','points'].includes(p.measurementUnit)?p.measurementUnit:'auto';
  for(const k of ['accountSize','riskAmount','quantity','pointValue','lotSize','leverage','pipSize'])p[k]=positive(p[k]);
  p.accountCurrency=String(p.accountCurrency||'').toUpperCase().trim();p.quoteCurrency=String(p.quoteCurrency||'').toUpperCase().trim();
  if(s.points?.[0]){
   s.points[0].price=s.entry;
   if(bars)p.startBarTime=containingTime(s.points[0].time,bars);
   if(!Number.isFinite(s.endTime)&&Number.isFinite(s.points[0].time)){
    const interval=typeof Coords!=='undefined'?Coords.barSecs():bars?.length>1?bars[1].time-bars[0].time:900;
    s.endTime=s.points[0].time+Math.max(1,interval)*30;
   }
  }
  return s;
 }
 // Pure helper. quantity is instrument units; lotSize is the quantity step.
 // pointValue is quote-currency value per 1.0 price move per quantity unit.
 function statistics(s,bars,evaluator,symbol){
  const p={...defaults,...s.position},dir=s.type==='short'?-1:1;
  const I=root.BTT2Instruments, sym=symbol||s.symbol||'';
  const sp=I&&typeof I.specFor==='function'?I.specFor(sym):null;
  p.quoteCurrency=String(p.quoteCurrency||sp?.quoteCurrency||'USD').toUpperCase().trim();
  p.accountCurrency=String(p.accountCurrency||'USD').toUpperCase().trim();
  p.riskMode=['manual','amount','percent'].includes(p.riskMode)?p.riskMode:'manual';
  const risk=dir*(s.entry-s.sl),reward=dir*(s.tp-s.entry);
  const missing=[],warnings=[];
  let pv=positive(p.pointValue),step=positive(p.lotSize)||sp?.lotStep||null,account=positive(p.accountSize),lev=positive(p.leverage)||sp?.leverage||null;
  let rate=1;
  const _appRef=typeof root.BTT2_APP!=='undefined'?root.BTT2_APP:(typeof app!=='undefined'?app:null);
  const refTime=s.points?.[0]?.time??(_appRef?.replay?.active?_appRef.replay.clockTime:null);
  if(!pv&&sp){
   pv=sp.pointValueQuote;
   if(p.accountCurrency==='USD'&&sp.quoteCurrency&&sp.quoteCurrency!=='USD'&&I?.usdRateFor){
    rate=I.usdRateFor(sp.quoteCurrency,sym,s.entry,refTime);
   }
  }
  const effectivePv=pv?(pv*rate):null;
  let quantity=positive(p.quantity),requestedRisk=null;
  const minLot=sp?.minLot||0.01,defLot=sp?.defaultLot||minLot;
  // When untouched Long/Short defaults are used and MT5/Challenge mode is active, mirror the active account sizing identically.
  const activeSizing=p.riskMode==='manual'&&!quantity&&root.BTT2Challenge?.tradeSizingDefaults?root.BTT2Challenge.tradeSizingDefaults(sym):null;
  if(activeSizing){
   if(!account&&activeSizing.accountBalance>0)account=activeSizing.accountBalance;
   if(activeSizing.mode==='risk'&&activeSizing.riskUsd>0){
    requestedRisk=activeSizing.riskUsd;
    const est=effectivePv&&risk>0?requestedRisk/(risk*effectivePv):0;
    quantity=Math.max(minLot,step?Math.floor((est+step*1e-9)/step)*step:Number(est.toFixed(3)));
   }else{
    quantity=Math.max(minLot,activeSizing.lot||defLot);
   }
  }else if(p.riskMode==='manual'&&!quantity){
   // Default to each pair's real MT5 minimum/default lot (e.g. 0.50 on V25, 4.00 on V50, 0.01 on FX/Gold/BTC).
   quantity=defLot;
  }
  const validLevels=[s.entry,s.tp,s.sl,risk,reward].every(Number.isFinite)&&risk>0&&reward>0;
  if(!validLevels)warnings.push('Invalid price levels');
  if(p.riskMode!=='manual'){
   if(!effectivePv)missing.push('pointValue');
   if(p.riskMode==='percent'&&!account)missing.push('accountSize');
   const amount=positive(p.riskAmount);if(!amount)missing.push('riskAmount');
   requestedRisk=p.riskMode==='percent'&&account&&amount?account*amount/100:p.riskMode==='amount'?amount:null;
   quantity=validLevels&&effectivePv&&requestedRisk?requestedRisk/(risk*effectivePv):null;
   if(quantity!=null&&!Number.isFinite(quantity)){quantity=null;warnings.push('Sizing exceeds the supported numeric range');}
   if(quantity&&step)quantity=Math.max(minLot,Math.floor((quantity+step*1e-9)/step)*step);
   if(quantity===0){quantity=null;warnings.push('Risk budget is smaller than one quantity step');}
  }
  const monetary=validLevels&&quantity&&effectivePv;
  const outcome=evaluator?evaluator(s,bars||[]):null;
  const distance=measurement(s,symbol,outcome);
  if(distance.note)warnings.push(distance.note);
  const riskMoney=monetary&&risk>0?risk*quantity*effectivePv:null;
  const rewardMoney=monetary&&reward>0?reward*quantity*effectivePv:null;
  const pnlMoney=monetary&&outcome?.pnl!=null?outcome.pnl*quantity*effectivePv:null;
  const notional=monetary?Math.abs(s.entry)*quantity*effectivePv:null;
  const tickSize=sp?.tickSize||(distance.pipSize?distance.pipSize/10:0.01);
  return {risk,reward,rr:risk>0?reward/risk:null,quantity,accountSize:account,requestedRisk,riskMoney,rewardMoney,pnlMoney,
   riskTicks:risk>0?Math.round(risk/tickSize):0,rewardTicks:reward>0?Math.round(reward/tickSize):0,
   measurement:distance,riskPips:distance.pipSize?distance.risk:null,rewardPips:distance.pipSize?distance.reward:null,pnlPips:distance.pipSize?distance.pnl:null,
   notional,margin:lev&&notional!=null?notional/lev:null,currency:p.accountCurrency||'USD',
   riskPercent:account&&riskMoney!=null?riskMoney/account*100:null,
   missing:[...new Set(missing)],warnings,outcome};
 }
 const api={defaults,fields:Object.keys(defaults),normalize,statistics,containingTime,measurement};
 if(typeof module==='object'&&module.exports)module.exports=api;
 root.BTT2Positions=api;
 if(typeof Renderer==='undefined'||typeof Store==='undefined')return;
 const bars=()=>typeof app!=='undefined'?app.renderedBars||[]:[];
 const evaluate=(s,b)=>typeof PositionTools!=='undefined'?PositionTools.evaluate(s,b):null;
 api.statistics=(s,b)=>statistics(s,b||bars(),evaluate,typeof app!=='undefined'?app.symbol:undefined);
 const baseCapture=TemplateStore.capture;
 TemplateStore.capture=function(s){const t=baseCapture.call(this,s);if(isPosition(s)){
  const p={...defaults,...s.position};t.position=Object.fromEntries(Object.keys(defaults).map(k=>[k,p[k]]));
 }return t;};
 const baseAdd=Store.add;
 Store.add=function(s){if(isPosition(s)){
  const prefs=TemplateStore.activeFor(s.type)?.position;
  if(prefs)s.position={...prefs,...s.position};normalize(s,bars());
 }return baseAdd.call(this,s);};
 const baseLoad=Store.load;
 Store.load=function(){const result=baseLoad.call(this);for(const shapes of Object.values(this.bySymbol))for(const s of shapes||[])normalize(s);return result;};
 function rgba(hex,a){
  const alpha=Math.max(0,Math.min(1,Number.isFinite(Number(a))?Number(a):1));
  let h=String(hex||'#2962ff').trim().replace('#','');
  if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
  if(!/^[0-9a-f]{6}$/i.test(h))return `rgba(41,98,255,${alpha})`;
  const n=parseInt(h,16);return `rgba(${n>>16},${n>>8&255},${n&255},${alpha})`;
 }
 const textPrice=v=>typeof formatPrice==='function'?formatPrice(v):Number(v).toFixed(5);
 function short(v,d=2){return Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d}):'—';}
 Renderer.drawPosition=function(s){
  // Rendering may sanitize legacy fields for display, but must not change
  // saved objects or create history entries merely because the chart repaints.
  s=normalize({...s,points:s.points?.map(point=>({...point})),position:{...s.position}},bars());const p=s.position;
  const ctx=canvas.getContext('2d');
  const x0=Coords.positionXAtTime(s.points?.[0]?.time),x1=Coords.positionXAtTime(s.endTime);
  const ye=Coords.priceToY(s.entry),yt=Coords.priceToY(s.tp),ys=Coords.priceToY(s.sl);
  if([x0,x1,ye,yt,ys].some(v=>!Number.isFinite(v)))return;
  const pane=root.BTT2Drawing?.plotRect?.();
  const plotRight=pane?.right??app.chart?.timeScale().width?.()??Math.max(1,canvas.clientWidth-65);
  const plotBottom=pane?.bottom??app.chart?.paneSize?.(0)?.height??Math.max(1,canvas.clientHeight-28);
  const left=Math.min(x0,x1),right=Math.max(x0,x1),width=Math.max(1,right-left);
  ctx.save();ctx.beginPath();ctx.rect(0,0,plotRight,plotBottom);ctx.clip();
  ctx.setLineDash([]);ctx.lineWidth=p.lineWidth;
  for(const [y,color] of [[yt,p.targetColor],[ys,p.stopColor]]){
   ctx.fillStyle=rgba(color,p.opacity);ctx.fillRect(left,Math.min(ye,y),width,Math.abs(y-ye));
   ctx.strokeStyle=rgba(color,p.lineOpacity*0.45);
   ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();
  }
  const dark=typeof Theme!=='undefined'&&Theme.current==='dark';
  ctx.strokeStyle=rgba(dark?'#d1d4dc':'#363a45',p.lineOpacity*0.85);
  ctx.beginPath();ctx.moveTo(left,ye);ctx.lineTo(right,ye);ctx.stroke();
  const info=api.statistics(s),o=info.outcome||{},r=info.rr;
  if(o.entryTime!=null&&o.exitTime!=null&&o.exitPrice!=null&&['Open','Target hit','Stop hit','Ambiguous'].includes(o.status)){
   const rawEx0=Coords.positionXAtTime(o.entryTime),rawEx1=Coords.positionXAtTime(o.exitTime),ey1=Coords.priceToY(o.exitPrice);
   if([rawEx0,rawEx1,ey1].every(Number.isFinite)){
    const ex0=Math.max(left,Math.min(right,rawEx0)),ex1=Math.max(left,Math.min(right,rawEx1));
    const win=(o.pnl??0)>=0,progCol=win?p.targetColor:p.stopColor,zoneY=win?yt:ys;
    const brightAlpha=Math.min(0.42,Math.max(0.22,(p.opacity||0.18)+0.16));
    const pw=Math.max(2,ex1-ex0);
    ctx.fillStyle=rgba(progCol,brightAlpha);
    ctx.fillRect(ex0,Math.min(ye,zoneY),pw,Math.abs(zoneY-ye));
    ctx.save();
    ctx.strokeStyle=rgba(dark?'#b2b5be':'#787b86',Math.max(0.75,p.lineOpacity*0.9));
    ctx.lineWidth=1.3;
    ctx.setLineDash([4,4]);
    ctx.beginPath();ctx.moveTo(ex0,ye);ctx.lineTo(ex1,ey1);ctx.stroke();
    ctx.setLineDash([]);
    const ang=Math.atan2(ey1-ye,ex1-ex0),alen=7;
    if(Math.hypot(ex1-ex0,ey1-ye)>8){
     ctx.beginPath();
     ctx.moveTo(ex1-Math.cos(ang-0.5)*alen,ey1-Math.sin(ang-0.5)*alen);
     ctx.lineTo(ex1,ey1);
     ctx.lineTo(ex1-Math.cos(ang+0.5)*alen,ey1-Math.sin(ang+0.5)*alen);
     ctx.stroke();
    }
    ctx.restore();
   }
  }
  if(!s.selected&&!p.showAlways){ctx.restore();return;}
  const pct=v=>s.entry?short(v/Math.abs(s.entry)*100)+'%':'—';
  const distance=info.measurement,units=distance.unit;
  const distanceText=value=>short(value,units==='pips'?1:2);
  const priceDelta=v=>Number.isFinite(v)?textPrice(Math.abs(v)):'—';
  const stopBal=info.accountSize!=null&&info.riskMoney!=null?`, Amount: ${short(Math.max(0,info.accountSize-info.riskMoney))}`:'';
  const tgtBal=info.accountSize!=null&&info.rewardMoney!=null?`, Amount: ${short(info.accountSize+info.rewardMoney)}`:'';
  const stopAmt=info.riskMoney!=null?`, Risk: -$${short(info.riskMoney)}${stopBal}`:'';
  const tgtAmt=info.rewardMoney!=null?`, Profit: +$${short(info.rewardMoney)}${tgtBal}`:'';
  const riskText=`Stop: ${priceDelta(info.risk)} (${pct(info.risk)}) ${distanceText(distance.risk)}`+(p.compact?'':`${stopAmt}`);
  const rewardText=`Target: ${priceDelta(info.reward)} (${pct(info.reward)}) ${distanceText(distance.reward)}`+(p.compact?'':`${tgtAmt}`);
  const state=o.status==='Target hit'?'Closed PnL':o.status==='Stop hit'?'Closed PnL':o.status==='Open'?'Open PnL':o.status||'Waiting';
  const centerCol=(o.status==='Target hit'||(o.status==='Open'&&(o.pnl??0)>=0))?p.targetColor:(o.status==='Stop hit'||(o.status==='Open'&&(o.pnl??0)<0))?p.stopColor:'#434651';
  const pnlMoneyStr=info.pnlMoney!=null?` (${info.pnlMoney>=0?'+$':'-$'}${short(Math.abs(info.pnlMoney))})`:'';
  const center=`${state}${o.pnl!=null?': '+priceDelta(o.pnl):''}${info.quantity?', Lot '+short(info.quantity,3):''}${pnlMoneyStr}\nRisk/reward ratio: ${short(r)}`;
  const rows=[{text:rewardText,color:p.targetColor,y:yt,side:yt<ye?-1:1},{text:center,color:centerCol,y:ye,side:0},{text:riskText,color:p.stopColor,y:ys,side:ys<ye?-1:1}];
  if(info.missing.length)rows.push({text:'Sizing needs '+info.missing.join(', '),color:'#6b5b24',y:ye+45,side:1});
  if(info.warnings.length)rows.push({text:info.warnings.join(' · '),color:'#8d4b25',y:ye+66,side:1});
  ctx.font='600 11px -apple-system,Segoe UI,Arial,sans-serif';ctx.textBaseline='middle';ctx.textAlign='left';
  const padding=8,rowHeight=19,maxWidth=Math.max(60,Math.min(410,plotRight-12));
  const placed=[];
  for(const row of rows){
   const lines=[];
   for(const para of String(row.text).split('\n')){
    const words=para.split(' ');let line='';
    for(const word of words){const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>maxWidth-2*padding){lines.push(line);line=word;}else line=next;}
    if(line)lines.push(line);
   }
   const w=Math.min(maxWidth,Math.max(45,...lines.map(t=>ctx.measureText(t).width+padding*2))),h=lines.length*rowHeight+4;
   let lx=(left+right-w)/2,ly=row.side<0?row.y-h-9:row.side>0?row.y+9:row.y-h/2;
   if(row.side===0){if(right+w+14<plotRight)lx=right+12;else if(left-w-14>0)lx=left-w-12;else ly=ye+10;}
   lx=Math.max(4,Math.min(plotRight-w-4,lx));ly=Math.max(3,Math.min(plotBottom-h-3,ly));
   const collides=(x,y)=>placed.some(b=>x<b.x+b.w+3&&x+w+3>b.x&&y<b.y+b.h+3&&y+h+3>b.y);
   if(collides(lx,ly)){let found=false;for(let n=1;n<60&&!found;n++){for(const sign of [1,-1]){const y=ly+sign*n*(rowHeight+3);if(y>=3&&y+h<=plotBottom-3&&!collides(lx,y)){ly=y;found=true;break;}}}}
   placed.push({x:lx,y:ly,w,h});
   ctx.fillStyle=row.color;
   if(typeof ctx.roundRect==='function'){ctx.beginPath();ctx.roundRect(lx,ly,w,h,5);ctx.fill();}
   else ctx.fillRect(lx,ly,w,h);
   ctx.fillStyle='#fff';
   lines.forEach((line,i)=>ctx.fillText(line,lx+padding,ly+2+rowHeight*(i+.5)));
  }
  ctx.restore();
  // Draw price tags in the scale margin after restoring the pane clip.
  if(p.showPriceLabels){
   ctx.save();ctx.font='10px -apple-system,Segoe UI,Arial,sans-serif';ctx.textBaseline='middle';ctx.textAlign='left';
   const tags=[{y:yt,value:s.tp,color:p.targetColor},{y:ye,value:s.entry,color:'#434651'},{y:ys,value:s.sl,color:p.stopColor}].sort((a,b)=>a.y-b.y);
   let last=-Infinity;
   for(const tag of tags){if(tag.y<0||tag.y>plotBottom)continue;const ty=Math.max(9,Math.min(plotBottom-9,Math.max(tag.y,last+19)));last=ty;
    const t=textPrice(tag.value),w=ctx.measureText(t).width+10;ctx.fillStyle=tag.color;ctx.fillRect(Math.max(plotRight,canvas.clientWidth-w),ty-9,w,18);ctx.fillStyle='#fff';ctx.fillText(t,Math.max(plotRight,canvas.clientWidth-w)+5,ty);
   }ctx.restore();
  }
 };
})(typeof globalThis!=='undefined'?globalThis:this);
