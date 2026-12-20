/* Hockey Lineup — Practice tab (beta, v18.4+).
   Practice plans per team: timed blocks of drills, stations or notes with
   running minute ranges, a full-screen rink mode with a timer, and a PDF.
   Needs drills.js (window.DR). Like drills.js it only uses the main script's
   globals (S, T, save, render, toast, esc, nid, openModal, closeModal,
   wrapLines, tab) when called. Plans sync with the drill library code. */
(function(){
'use strict';

var P={view:'list',id:null,pick:null};
function $p(id){return document.getElementById(id);}
function practices(){if(!Array.isArray(S.practices))S.practices=[];return S.practices;}
function byId(id){var a=practices();for(var i=0;i<a.length;i++)if(a[i].id===id&&!a[i].deleted)return a[i];return null;}
function cur(){return P.id?byId(P.id):null;}
function teamPractices(){var tid=T().id;return practices().filter(function(p){return !p.deleted&&p.teamId===tid;});}
function today(){var d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}
var saveT=null;
function touchP(p,now){
 p.updatedAt=Date.now();
 clearTimeout(saveT);
 if(now){save();DR.scheduleSync();}
 else saveT=setTimeout(function(){save();DR.scheduleSync();},500);
}
function total(p){return (p.blocks||[]).reduce(function(s,b){return s+(+b.mins||0);},0);}
function ranges(p){var t=0;return (p.blocks||[]).map(function(b){var a=t;t+=(+b.mins||0);return [a,t];});}
function fmtDate(s){
 if(!s)return 'No date';
 var d=new Date(s+'T12:00:00');if(isNaN(d))return s;
 return d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
}
function drillOf(id){var d=id?DR.byId(id):null;return d&&!d.deleted?d:null;}
function blockTitle(b){
 if(b.k==='drill'){var d=drillOf(b.drillId);return d?d.name:(b.drillId?'Drill deleted':'Choose a drill');}
 if(b.k==='stations')return b.title||'Stations';
 return b.title||'Note';
}

/* ---------- list ---------- */
function renderList(){
 var t=T(),arr=teamPractices(),td=today();
 var undated=arr.filter(function(p){return !p.date;}).sort(function(a,b){return (a.title||'').localeCompare(b.title||'',undefined,{numeric:true});});
 var up=arr.filter(function(p){return p.date&&p.date>=td;}).sort(function(a,b){return (a.date+a.time).localeCompare(b.date+b.time);});
 var past=arr.filter(function(p){return p.date&&p.date<td;}).sort(function(a,b){return (b.date+b.time).localeCompare(a.date+a.time);});
 var h='<div class="drtop"><div style="flex:1;min-width:0"><div class="h2" style="margin:4px 2px 0">Practices</div><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(t.name)+'</div></div>'+
  '<button class="btn acc" data-act="prNew">&#10133; New practice</button></div>';
 if(!arr.length)h+='<div class="drempty">No practices for '+esc(t.name)+' yet.<br>Tap <b>New practice</b> to plan one from your drills.</div>';
 if(up.length)h+='<div class="h2">Upcoming</div>'+up.map(cardHTML).join('');
 if(undated.length)h+='<div class="h2">No date yet</div>'+undated.map(cardHTML).join('');
 if(past.length)h+='<div class="h2">Past</div>'+past.slice(0,15).map(cardHTML).join('');
 h+=DR.libSyncCard();
 return h;
}
function cardHTML(p){
 var tot=total(p),over=p.ice&&tot>p.ice;
 var names=(p.blocks||[]).filter(function(b){return b.k!=='note';}).map(blockTitle).slice(0,4).join(' · ');
 return '<button class="prcard" data-act="prOpen" data-id="'+p.id+'">'+
  '<span class="prdate">'+esc(fmtDate(p.date))+(p.time?' · '+esc(p.time):'')+'</span>'+
  '<span class="prtitle">'+esc(p.title||'Practice')+'</span>'+
  '<span class="prmeta"><b style="color:'+(over?'var(--danger)':'var(--pp)')+'">'+tot+'</b>'+(p.ice?' / '+p.ice:'')+' min · '+(p.blocks||[]).length+' blocks'+(names?' · '+esc(names):'')+'</span></button>';
}

/* ---------- plan editor ---------- */
function renderEdit(){
 var p=cur();if(!p){P.view='list';return renderList();}
 var tot=total(p),ice=+p.ice||0,pct=ice?Math.min(100,tot/ice*100):0,over=ice&&tot>ice,rg=ranges(p);
 var h='<div class="toolbar"><button class="btn sm" data-act="prBack">&#8249; Practices</button><span style="flex:1"></span>'+
  '<button class="btn sm acc" data-act="prRink"'+((p.blocks||[]).length?'':' disabled')+'>&#9654; Rink mode</button>'+
  '<button class="btn sm" data-act="prMenu">&#8943;</button></div>';
 h+='<div class="card"><div class="frow"><input class="inp" data-pf="title" value="'+esc(p.title||'')+'" placeholder="Practice title" style="flex:1;font-weight:600"></div>'+
  '<div class="frow"><input class="inp" type="date" data-pf="date" value="'+esc(p.date||'')+'" style="flex:1.4"><input class="inp" type="time" data-pf="time" value="'+esc(p.time||'')+'" style="flex:1"></div>'+
  '<div class="frow"><label class="price"><span>Ice time</span><input class="inp" data-pf="ice" inputmode="numeric" value="'+esc(p.ice||'')+'"><span>min</span></label></div>'+
  '<textarea class="inp" data-pf="notes" placeholder="Notes (focus, equipment, who\'s running what)" style="width:100%;min-height:54px;resize:vertical">'+esc(p.notes||'')+'</textarea></div>';
 h+='<div class="prbar"><div class="prbarfill'+(over?' over':'')+'" style="width:'+pct+'%"></div></div>'+
  '<div class="hint" style="margin:4px 2px 10px">'+(ice?('<b style="color:'+(over?'var(--danger)':'var(--txt)')+'">'+tot+' of '+ice+' min</b> planned'+(over?' · '+(tot-ice)+' min over':ice-tot?' · '+(ice-tot)+' min free':'')):tot+' min planned')+'</div>';
 (p.blocks||[]).forEach(function(b,i){h+=blockHTML(p,b,i,rg[i]);});
 if(!(p.blocks||[]).length)h+='<div class="drempty" style="padding:16px">Add drills, stations or a note below.</div>';
 h+='<div class="frow" style="margin-top:4px"><button class="btn acc" data-act="prAdd" data-k="drill" style="flex:1">&#10133; Drill</button>'+
  '<button class="btn" data-act="prAdd" data-k="stations" style="flex:1">&#10133; Stations</button>'+
  '<button class="btn" data-act="prAdd" data-k="note" style="flex:1">&#10133; Note</button></div>';
 return h;
}
function stepper(b){
 return '<span class="prstep"><button data-act="prMins" data-bid="'+b.id+'" data-d="-1">&#8722;</button><b>'+(+b.mins||0)+'</b><button data-act="prMins" data-bid="'+b.id+'" data-d="1">+</button><span>min</span></span>';
}
function thumb(d,act,extra){
 return '<button class="prthumb" data-act="'+act+'"'+(extra||'')+'>'+(d?DR.drillSVG(d):'<span class="prempty">&#10133;<br>Choose drill</span>')+'</button>';
}
function blockHTML(p,b,i,rg){
 var n=p.blocks.length;
 var h='<div class="prblock k-'+b.k+'"><div class="prbh"><span class="prrange">'+rg[0]+'–'+rg[1]+'</span>'+
  '<span class="prbt">'+esc(blockTitle(b))+'</span>'+stepper(b)+'</div>';
 if(b.k==='drill'){
  var d=drillOf(b.drillId);
  h+='<div class="prbody">'+thumb(d,d?'prOpenDrill':'prPick','data-bid="'+b.id+'"'+(d?' data-did="'+d.id+'"':''))+
   '<div class="prtext">'+(d?'<div class="meta">'+esc(d.cat)+((d.tags||[]).length?' · '+esc(d.tags.join(', ')):'')+'</div>'+(d.desc?'<div class="desc">'+esc(d.desc)+'</div>':''):'')+
   '<textarea class="inp" data-bf="notes" data-bid="'+b.id+'" placeholder="Notes for this practice">'+esc(b.notes||'')+'</textarea>'+
   '<button class="btn sm" data-act="prPick" data-bid="'+b.id+'">&#8644; '+(d?'Swap drill':'Choose drill')+'</button></div></div>';
 }else if(b.k==='stations'){
  var st=b.stations||[],rot=st.length?Math.round((+b.mins||0)/st.length*10)/10:0;
  h+='<div class="frow" style="margin:6px 0"><input class="inp" data-bf="title" data-bid="'+b.id+'" value="'+esc(b.title||'')+'" placeholder="Stations" style="flex:1;padding:7px 9px;font-size:15px"></div>';
  h+='<div class="prstations">'+st.map(function(s,j){
   var d=drillOf(s.drillId);
   return '<div class="prst"><div class="prsth"><b>Station '+(j+1)+'</b><button class="rmx" data-act="prRmSt" data-bid="'+b.id+'" data-j="'+j+'">&#10005;</button></div>'+
    thumb(d,'prPick',' data-bid="'+b.id+'" data-j="'+j+'"')+
    '<div class="prstn">'+(d?esc(d.name):'')+'</div>'+
    '<input class="inp" data-sf="notes" data-bid="'+b.id+'" data-j="'+j+'" value="'+esc(s.notes||'')+'" placeholder="Group / coach"></div>';
  }).join('')+(st.length<4?'<button class="prst addst" data-act="prAddSt" data-bid="'+b.id+'">&#10133;<br>Station</button>':'')+'</div>';
  h+='<div class="hint" style="margin:4px 0 6px">'+(st.length>1?st.length+' stations · groups rotate every '+rot+' min':st.length===1?'1 station':'Add stations')+'</div>';
  h+='<textarea class="inp" data-bf="notes" data-bid="'+b.id+'" placeholder="Notes" style="width:100%;min-height:40px">'+esc(b.notes||'')+'</textarea>';
 }else{
  h+='<div class="frow" style="margin:6px 0 6px"><input class="inp" data-bf="title" data-bid="'+b.id+'" value="'+esc(b.title||'')+'" placeholder="e.g. Water break, Warm-up laps" style="flex:1;padding:7px 9px;font-size:15px"></div>'+
   '<textarea class="inp" data-bf="notes" data-bid="'+b.id+'" placeholder="Details" style="width:100%;min-height:40px">'+esc(b.notes||'')+'</textarea>';
 }
 h+='<div class="prbf"><button class="btn sm" data-act="prMove" data-bid="'+b.id+'" data-d="-1"'+(i?'':' disabled')+'>&#8593;</button>'+
  '<button class="btn sm" data-act="prMove" data-bid="'+b.id+'" data-d="1"'+(i<n-1?'':' disabled')+'>&#8595;</button>'+
  '<button class="btn sm" data-act="prDupB" data-bid="'+b.id+'">Copy</button><span style="flex:1"></span>'+
  '<button class="btn sm danger" data-act="prDelB" data-bid="'+b.id+'">Remove</button></div></div>';
 return h;
}
function blockById(p,id){for(var i=0;i<p.blocks.length;i++)if(p.blocks[i].id===id)return p.blocks[i];return null;}

/* typing updates the plan without re-rendering (keeps the keyboard up) */
document.addEventListener('input',function(e){
 var el=e.target;if(!el||!el.dataset)return;
 var p=cur();if(!p||typeof tab==='undefined'||tab!=='practice')return;
 if(el.dataset.pf){
  var k=el.dataset.pf,v=el.value;
  if(k==='ice')p.ice=parseInt(v,10)||0;else p[k]=v;
  touchP(p);
  if(k==='ice')softRefreshBar(p);
 }else if(el.dataset.bf){
  var b=blockById(p,el.dataset.bid);if(!b)return;
  b[el.dataset.bf]=el.value;touchP(p);
 }else if(el.dataset.sf){
  var b2=blockById(p,el.dataset.bid);if(!b2)return;
  var s=b2.stations[+el.dataset.j];if(s){s[el.dataset.sf]=el.value;touchP(p);}
 }
});
document.addEventListener('change',function(e){
 /* date/time pickers on iOS fire change, not always input */
 var el=e.target;if(!el||!el.dataset||!el.dataset.pf)return;
 var p=cur();if(!p)return;
 if(el.dataset.pf==='ice')p.ice=parseInt(el.value,10)||0;else p[el.dataset.pf]=el.value;
 touchP(p,true);
});
function softRefreshBar(p){
 var tot=total(p),ice=+p.ice||0,f=document.querySelector('.prbarfill');
 if(f){f.style.width=(ice?Math.min(100,tot/ice*100):0)+'%';f.classList.toggle('over',!!(ice&&tot>ice));}
}

/* ---------- drill picker ---------- */
var pickQ='';
function pickerRows(){
 var q=pickQ.toLowerCase().split(/\s+/).filter(Boolean);
 var arr=DR.live().filter(function(d){
  if(!q.length)return true;
  var hay=(d.name+' '+(d.tags||[]).join(' ')+' '+d.cat+' '+d.desc).toLowerCase();
  return q.every(function(w){return hay.indexOf(w)>=0;});
 }).sort(function(a,b){return a.name.localeCompare(b.name);});
 if(!DR.live().length)return '<div class="hint">No drills yet. Draw some in the Drills tab first.</div>';
 if(!arr.length)return '<div class="hint">No drills match.</div>';
 return arr.map(function(d){
  return '<button class="prpick" data-act="prPicked" data-did="'+d.id+'"><span class="pt">'+DR.drillSVG(d)+'</span>'+
   '<span class="pi"><b>'+esc(d.name)+'</b><span>'+esc(d.cat)+(d.mins?' · '+d.mins+' min':'')+'</span></span></button>';
 }).join('');
}
function pickerModal(){
 pickQ='';
 openModal('<h3>Choose a drill</h3><div class="frow"><input class="inp" id="prPickQ" type="search" placeholder="Search drills" style="flex:1" autocomplete="off"></div>'+
  '<div id="prPickList" class="prpicklist">'+pickerRows()+'</div>'+
  '<div class="frow" style="margin-top:10px"><button class="btn" data-act="prPickCancel" style="flex:1">Cancel</button></div>');
}
document.addEventListener('input',function(e){
 if(e.target&&e.target.id==='prPickQ'){pickQ=e.target.value;var l=$p('prPickList');if(l)l.innerHTML=pickerRows();}
});

/* ---------- rink mode ---------- */
var R=null; /* {p, i, left, running, endAt, timer, lock, lastRot} */
function openRink(p){
 if(!p.blocks.length)return;
 var el=$p('rinkmode');
 if(!el){el=document.createElement('div');el.id='rinkmode';document.body.appendChild(el);}
 R={p:p,i:0,left:(+p.blocks[0].mins||0)*60,running:false,endAt:0,timer:null,lock:null,ding:false};
 el.classList.remove('hidden');document.body.classList.add('edopen');
 drawRink();
 R.timer=setInterval(tickRink,250);
}
function closeRink(){
 if(!R)return;
 clearInterval(R.timer);releaseLock();if(R.player)R.player.stop();R=null;
 var el=$p('rinkmode');if(el){el.classList.add('hidden');el.innerHTML='';}
 document.body.classList.remove('edopen');
 render();
}
function fmt(sec){sec=Math.max(0,Math.ceil(sec));var m=Math.floor(sec/60),s=sec%60;return m+':'+(s<10?'0':'')+s;}
function curLeft(){return R.running?(R.endAt-Date.now())/1000:R.left;}
function drawRink(){
 var p=R.p,b=p.blocks[R.i],rg=ranges(p)[R.i],nx=p.blocks[R.i+1],h='';
 h+='<div class="rmtop"><button class="btn" data-act="prRinkExit">&#10005; Exit</button><div class="rmt"><b>'+esc(p.title||'Practice')+'</b><span>'+(R.i+1)+' of '+p.blocks.length+' · min '+rg[0]+'–'+rg[1]+'</span></div></div>';
 h+='<div class="rmbody"><div class="rmh">'+esc(blockTitle(b))+'</div>';
 if(b.k==='drill'){
  var d=drillOf(b.drillId);
  if(d)h+='<div class="rmdiag" id="rmDiag"></div>';
  h+=rinkText(d,b);
 }else if(b.k==='stations'){
  var st=b.stations||[];
  h+='<div class="rmst n'+Math.min(st.length,4)+'">'+st.map(function(s,j){var d=drillOf(s.drillId);
   return '<div><div class="rmstl">Station '+(j+1)+(d?' · '+esc(d.name):'')+(s.notes?' · <span>'+esc(s.notes)+'</span>':'')+'</div>'+(d?DR.drillSVG(d):'')+'</div>';}).join('')+'</div>';
  if(st.length>1)h+='<div class="rmnote">Groups rotate every '+(Math.round((+b.mins||0)/st.length*10)/10)+' min. You\'ll hear a beep at each rotation.</div>';
  if(b.notes)h+='<div class="rmnote">'+esc(b.notes)+'</div>';
 }else{
  h+='<div class="rmnote big">'+esc(b.notes||'')+'</div>';
 }
 h+='</div>';
 h+='<div class="rmfoot"><div class="rmtime" id="rmTime">'+fmt(curLeft())+'</div>'+
  '<div class="rmctl"><button class="btn" data-act="prRinkGo" data-d="-1"'+(R.i?'':' disabled')+'>&#9664;</button>'+
  '<button class="btn acc rmplay" data-act="prRinkPlay" id="rmPlay">'+(R.running?'&#10074;&#10074; Pause':'&#9654; Start')+'</button>'+
  '<button class="btn" data-act="prRinkAdd">+1 min</button>'+
  '<button class="btn" data-act="prRinkGo" data-d="1"'+(nx?'':' disabled')+'>&#9654;</button></div>'+
  '<div class="rmnext">'+(nx?'Next: '+esc(blockTitle(nx))+' ('+(+nx.mins||0)+' min)':'Last block')+'</div></div>';
 $p('rinkmode').innerHTML=h;
 if(R.player)R.player.stop();R.player=null;
 var dg=$p('rmDiag');if(dg&&b.k==='drill')R.player=DR.mountPlayer(dg,drillOf(b.drillId));
}
function rinkText(d,b){
 var h='';
 if(d&&d.desc)h+='<div class="rmnote">'+esc(d.desc)+'</div>';
 var pts=d&&d.pts?d.pts.split('\n').map(function(s){return s.trim();}).filter(Boolean):[];
 if(pts.length)h+='<ul class="rmpts">'+pts.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul>';
 if(b.notes)h+='<div class="rmnote"><b>Note:</b> '+esc(b.notes)+'</div>';
 return h;
}
function tickRink(){
 if(!R)return;
 var left=curLeft(),el=$p('rmTime');if(!el)return;
 el.textContent=left<=0?'Time!':fmt(left);
 el.classList.toggle('done',left<=0);el.classList.toggle('soon',left>0&&left<=30);
 if(!R.running)return;
 var b=R.p.blocks[R.i],tot=(+b.mins||0)*60;
 if(b.k==='stations'&&(b.stations||[]).length>1){
  var per=tot/b.stations.length,el2=tot-left,n=Math.floor(el2/per);
  if(R.lastRot===undefined)R.lastRot=n;
  if(n>R.lastRot&&left>1){R.lastRot=n;beep(2);toast('Rotate stations');}
 }
 if(left<=0&&!R.ding){R.ding=true;beep(3);}
}
var AC=null;
function beep(times){
 try{
  AC=AC||new (window.AudioContext||window.webkitAudioContext)();
  if(AC.state==='suspended')AC.resume();
  for(var k=0;k<times;k++){
   var o=AC.createOscillator(),g=AC.createGain(),t0=AC.currentTime+k*0.32;
   o.frequency.value=880;o.connect(g);g.connect(AC.destination);
   g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(0.5,t0+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t0+0.25);
   o.start(t0);o.stop(t0+0.27);
  }
 }catch(e){}
}
function setBlock(i){
 R.i=i;R.running=false;R.ding=false;R.lastRot=undefined;R.left=(+R.p.blocks[i].mins||0)*60;
 releaseLock();drawRink();
}
function requestLock(){
 try{if(navigator.wakeLock&&!R.lock)navigator.wakeLock.request('screen').then(function(l){if(R)R.lock=l;else l.release();}).catch(function(){});}catch(e){}
}
function releaseLock(){try{if(R&&R.lock){R.lock.release();R.lock=null;}}catch(e){}}
document.addEventListener('visibilitychange',function(){if(R&&R.running&&document.visibilityState==='visible'){R.lock=null;requestLock();}});

/* ---------- PDF (drawn on canvas, wrapped in a minimal PDF; works offline) ---------- */
function loadImg(svg){
 return new Promise(function(ok){
  var im=new Image();im.onload=function(){ok(im);};im.onerror=function(){ok(null);};
  im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 });
}
function makePDF(p){
 toast('Making PDF…');
 var ids={};
 p.blocks.forEach(function(b){if(b.k==='drill'&&drillOf(b.drillId))ids[b.drillId]=1;(b.stations||[]).forEach(function(s){if(drillOf(s.drillId))ids[s.drillId]=1;});});
 var keys=Object.keys(ids),imgs={};
 Promise.all(keys.map(function(id){
  return loadImg(DR.drillSVG(drillOf(id),' width="900" height="1000"')).then(function(im){imgs[id]=im;});
 })).then(function(){
  var pages=layoutPages(p,imgs);
  var blob=pdfFromJpegs(pages.map(function(c){return c.toDataURL('image/jpeg',0.86);}),pages[0].width,pages[0].height);
  var fname='practice-'+(p.date||'plan')+'-'+(T().name||'team').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.pdf';
  var file=new File([blob],fname,{type:'application/pdf'});
  if(navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:p.title||'Practice'}).catch(function(){});return;}
  var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fname;
  document.body.appendChild(a);a.click();setTimeout(function(){a.remove();URL.revokeObjectURL(url);},300);
  toast('PDF saved');
 }).catch(function(){toast('Could not make PDF');});
}
function viewAspect(d){var v={half:[91,106],full:[91,206],zone:[91,82],neutral:[91,68]}[d.rink]||[91,106];return v[1]/v[0];}
function layoutPages(p,imgs){
 var W=1275,H=1650,M=72,CW=W-M*2,FONT='-apple-system,Helvetica,Arial,sans-serif';
 var F={t:'700 40px '+FONT,s:'500 22px '+FONT,bh:'700 25px '+FONT,b:'400 20px '+FONT,bb:'700 20px '+FONT,sm:'400 17px '+FONT};
 var pages=[],ctx,y;
 var mctx=document.createElement('canvas').getContext('2d');
 function newPage(){
  var c=document.createElement('canvas');c.width=W;c.height=H;ctx=c.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);pages.push(c);y=M;
 }
 function text(s,font,color,x,yy){ctx.font=font;ctx.fillStyle=color;ctx.fillText(s,x,yy);}
 function lines(s,font,w){return s?String(s).split('\n').reduce(function(a,ln){return a.concat(ln.trim()?wrapLines(mctx,ln,font,w):['']);},[]):[];}
 newPage();
 /* header */
 var tot=total(p),rg=ranges(p);
 text(p.title||'Practice',F.t,'#20262e',M,y+38);y+=56;
 text(T().name+' · '+fmtDate(p.date)+(p.time?' · '+p.time:'')+' · '+tot+(p.ice?' of '+p.ice:'')+' min',F.s,'#5a6470',M,y+22);y+=40;
 lines(p.notes,F.b,CW).forEach(function(l){text(l,F.b,'#20262e',M,y+20);y+=28;});
 ctx.fillStyle='#d3dbe5';ctx.fillRect(M,y+8,CW,2);y+=28;
 p.blocks.forEach(function(b,i){
  var head=rg[i][0]+'–'+rg[i][1]+' min',title=blockTitle(b)+'  ('+(+b.mins||0)+' min)',need,draw;
  if(b.k==='drill'){
   var d=drillOf(b.drillId),dw=430,dh=d?Math.min(560,dw*viewAspect(d)):0;if(d&&dh===560)dw=560/viewAspect(d);
   var tw=CW-(d?dw+28:0),tl=[];
   if(d){if(d.desc)tl=tl.concat(lines(d.desc,F.b,tw));var pts=(d.pts||'').split('\n').map(function(s){return s.trim();}).filter(Boolean);
    if(pts.length){tl.push('');pts.forEach(function(x){tl=tl.concat(wrapLines(mctx,'• '+x,F.b,tw));});}}
   if(b.notes){tl.push('');tl=tl.concat(lines('Note: '+b.notes,F.b,tw));}
   need=44+Math.max(dh,tl.length*28)+26;
   draw=function(){
    if(d&&imgs[d.id]){ctx.drawImage(imgs[d.id],M,y,dw,dh);ctx.strokeStyle='#d3dbe5';ctx.lineWidth=2;ctx.strokeRect(M,y,dw,dh);}
    var ty=y;tl.forEach(function(l){text(l,F.b,'#20262e',M+(d?dw+28:0),ty+20);ty+=28;});
    y+=Math.max(dh,tl.length*28);
   };
  }else if(b.k==='stations'){
   var st=b.stations||[],n=Math.max(1,st.length),gap=22,sw=(CW-gap*(n-1))/n,sh=Math.min(400,sw*1.17),nameL=0;
   st.forEach(function(s){var d2=drillOf(s.drillId);nameL=Math.max(nameL,lines((d2?d2.name:'')+(s.notes?' — '+s.notes:''),F.sm,sw).length);});
   var nl=lines((st.length>1?'Groups rotate every '+(Math.round((+b.mins||0)/st.length*10)/10)+' min. ':'')+(b.notes||''),F.b,CW);
   need=44+30+sh+nameL*24+12+nl.length*28+26;
   draw=function(){
    st.forEach(function(s,j){
     var x=M+j*(sw+gap),d2=drillOf(s.drillId);
     text('Station '+(j+1),F.bb,'#c93434',x,y+20);
     if(d2&&imgs[d2.id]){var a=viewAspect(d2),iw=Math.min(sw,sh/a),ih=iw*a;ctx.drawImage(imgs[d2.id],x+(sw-iw)/2,y+30,iw,ih);}
     ctx.strokeStyle='#d3dbe5';ctx.lineWidth=2;ctx.strokeRect(x,y+30,sw,sh);
     var ty=y+30+sh+6;lines((d2?d2.name:'No drill')+(s.notes?' — '+s.notes:''),F.sm,sw).forEach(function(l){text(l,F.sm,'#20262e',x,ty+18);ty+=24;});
    });
    y+=30+sh+nameL*24+12;
    nl.forEach(function(l){text(l,F.b,'#20262e',M,y+20);y+=28;});
   };
  }else{
   var tl2=lines(b.notes,F.b,CW);
   need=44+tl2.length*28+26;
   draw=function(){tl2.forEach(function(l){text(l,F.b,'#20262e',M,y+20);y+=28;});};
  }
  if(y+need>H-M-30&&y>M+10)newPage();
  ctx.fillStyle=b.k==='note'?'#f1f4f8':'#eef4ff';ctx.fillRect(M,y,CW,38);
  text(head,F.bb,'#c93434',M+12,y+26);
  ctx.font=F.bb;var hw=ctx.measureText(head).width;
  text(title,F.bh,'#20262e',M+28+hw,y+27);
  y+=44+6;draw();y+=26;
 });
 pages.forEach(function(c,i){
  var cx=c.getContext('2d');cx.font=F.sm;cx.fillStyle='#8a94a2';
  cx.fillText((p.title||'Practice')+' · page '+(i+1)+' of '+pages.length,M,H-M/2);
 });
 return pages;
}
function pdfFromJpegs(urls,pw,ph){
 /* one full-page JPEG per page, US Letter 612x792 pt */
 var enc=new TextEncoder(),parts=[],len=0,offs=[];
 function add(x){var b=typeof x==='string'?enc.encode(x):x;parts.push(b);len+=b.length;}
 function obj(n,body){offs[n]=len;add(n+' 0 obj\n');body();add('\nendobj\n');}
 var n=urls.length,kids=[];
 for(var i=0;i<n;i++)kids.push((3+i*3)+' 0 R');
 add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
 obj(1,function(){add('<< /Type /Catalog /Pages 2 0 R >>');});
 obj(2,function(){add('<< /Type /Pages /Count '+n+' /Kids ['+kids.join(' ')+'] >>');});
 urls.forEach(function(u,i){
  var bin=atob(u.split(',')[1]),img=new Uint8Array(bin.length);
  for(var k=0;k<bin.length;k++)img[k]=bin.charCodeAt(k);
  var pg=3+i*3,im=pg+1,cs=pg+2,content='q 612 0 0 792 0 0 cm /Im0 Do Q';
  obj(pg,function(){add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 '+im+' 0 R >> >> /Contents '+cs+' 0 R >>');});
  obj(im,function(){add('<< /Type /XObject /Subtype /Image /Width '+pw+' /Height '+ph+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+img.length+' >>\nstream\n');add(img);add('\nendstream');});
  obj(cs,function(){add('<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream');});
 });
 var total=3+n*3,xref=len;
 var x='xref\n0 '+total+'\n0000000000 65535 f \n';
 for(var j=1;j<total;j++)x+=('0000000000'+offs[j]).slice(-10)+' 00000 n \n';
 add(x+'trailer\n<< /Size '+total+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
 return new Blob(parts,{type:'application/pdf'});
}

/* ---------- actions ---------- */
function newBlock(k){
 var b={id:nid(),k:k,mins:k==='note'?2:10,notes:''};
 if(k==='stations'){b.stations=[{drillId:null,notes:''},{drillId:null,notes:''}];b.mins=20;b.title='Stations';}
 if(k==='note')b.title='';
 return b;
}
function menuModal(){
 openModal('<h3>&#8943; Practice</h3><div class="frow" style="flex-direction:column">'+
  '<button class="btn acc" data-act="prPDF" style="width:100%">&#128196; Share / save as PDF</button>'+
  '<button class="btn" data-act="prDup" style="width:100%">&#128203; Duplicate practice</button>'+
  '<button class="btn danger" data-act="prDel" style="width:100%">&#128465;&#65039; Delete practice</button></div>'+
  '<div class="frow" style="margin-top:6px"><button class="btn" data-act="closeModal">Close</button></div>');
}
function rerender(){render();}
function handleAct(act,el){
 if(act.indexOf('pr')!==0)return false;
 var p=cur(),b,i;
 switch(act){
  case 'prNew':
   var last=teamPractices().sort(function(a,c){return c.createdAt-a.createdAt;})[0];
   var np={id:nid(),teamId:T().id,title:'Practice',date:today(),time:'',ice:last?last.ice:60,notes:'',blocks:[],createdAt:Date.now(),updatedAt:Date.now()};
   practices().push(np);touchP(np,true);P.view='edit';P.id=np.id;rerender();window.scrollTo(0,0);break;
  case 'prOpen':P.view='edit';P.id=el.dataset.id;rerender();window.scrollTo(0,0);break;
  case 'prBack':P.view='list';P.id=null;rerender();break;
  case 'prAdd':
   if(!p)break;b=newBlock(el.dataset.k);p.blocks.push(b);touchP(p,true);
   if(b.k==='drill'){P.pick={bid:b.id,j:null,fresh:true};rerender();pickerModal();}else rerender();
   break;
  case 'prMins':
   if(!p)break;b=blockById(p,el.dataset.bid);if(!b)break;
   b.mins=Math.max(0,Math.min(180,(+b.mins||0)+(+el.dataset.d)));touchP(p,true);rerender();break;
  case 'prMove':
   if(!p)break;i=p.blocks.findIndex(function(x){return x.id===el.dataset.bid;});var j=i+(+el.dataset.d);
   if(i<0||j<0||j>=p.blocks.length)break;var tmp=p.blocks[i];p.blocks[i]=p.blocks[j];p.blocks[j]=tmp;touchP(p,true);rerender();break;
  case 'prDupB':
   if(!p)break;i=p.blocks.findIndex(function(x){return x.id===el.dataset.bid;});if(i<0)break;
   b=JSON.parse(JSON.stringify(p.blocks[i]));b.id=nid();p.blocks.splice(i+1,0,b);touchP(p,true);rerender();break;
  case 'prDelB':
   if(!p)break;p.blocks=p.blocks.filter(function(x){return x.id!==el.dataset.bid;});touchP(p,true);rerender();break;
  case 'prPick':P.pick={bid:el.dataset.bid,j:el.dataset.j!==undefined?+el.dataset.j:null};pickerModal();break;
  case 'prPicked':
   if(!p||!P.pick)break;b=blockById(p,P.pick.bid);if(!b)break;
   var dd=DR.byId(el.dataset.did);
   if(P.pick.j===null){b.drillId=el.dataset.did;if(P.pick.fresh&&dd&&dd.mins)b.mins=dd.mins;}
   else if(b.stations[P.pick.j])b.stations[P.pick.j].drillId=el.dataset.did;
   P.pick=null;touchP(p,true);closeModal();rerender();break;
  case 'prPickCancel':
   if(p&&P.pick&&P.pick.fresh){b=blockById(p,P.pick.bid);if(b&&!b.drillId){p.blocks=p.blocks.filter(function(x){return x!==b;});touchP(p,true);}}
   P.pick=null;closeModal();rerender();break;
  case 'prOpenDrill':DR.openDrill(el.dataset.did);break;
  case 'prAddSt':if(!p)break;b=blockById(p,el.dataset.bid);if(b&&b.stations.length<4){b.stations.push({drillId:null,notes:''});touchP(p,true);rerender();}break;
  case 'prRmSt':if(!p)break;b=blockById(p,el.dataset.bid);if(b){b.stations.splice(+el.dataset.j,1);touchP(p,true);rerender();}break;
  case 'prMenu':menuModal();break;
  case 'prPDF':closeModal();if(p)makePDF(p);break;
  case 'prDup':
   if(!p)break;var c=JSON.parse(JSON.stringify(p));c.id=nid();c.title=(p.title||'Practice')+' (copy)';c.date=today();c.createdAt=c.updatedAt=Date.now();
   c.blocks.forEach(function(x){x.id=nid();});practices().push(c);touchP(c,true);P.id=c.id;closeModal();rerender();window.scrollTo(0,0);toast('Duplicated');break;
  case 'prDel':
   closeModal();if(!p)break;
   if(!confirm('Delete "'+(p.title||'Practice')+'"? This can\'t be undone.'))break;
   var now=Date.now();S.practices=practices().map(function(x){return x.id===p.id?{id:p.id,deleted:true,updatedAt:now}:x;});
   save();DR.scheduleSync();P.view='list';P.id=null;rerender();toast('Practice deleted');break;
  case 'prRink':if(p)openRink(p);break;
  case 'prRinkExit':closeRink();break;
  case 'prRinkGo':if(R){var ni=R.i+(+el.dataset.d);if(ni>=0&&ni<R.p.blocks.length)setBlock(ni);}break;
  case 'prRinkPlay':
   if(!R)break;
   if(R.running){R.left=curLeft();R.running=false;releaseLock();}
   else{if(R.left<=0)R.left=60;R.endAt=Date.now()+R.left*1000;R.running=true;requestLock();beep(0);}
   /* update just the button so a drill animation that's playing isn't restarted */
   $p('rmPlay').innerHTML=R.running?'&#10074;&#10074; Pause':'&#9654; Start';tickRink();break;
  case 'prRinkAdd':
   if(!R)break;
   if(R.running)R.endAt=Math.max(R.endAt,Date.now())+60000;else R.left=Math.max(0,R.left)+60;
   R.ding=false;tickRink();break;
  default:return false;
 }
 return true;
}
function renderTab(){return P.view==='edit'&&cur()?renderEdit():(P.view='list',renderList());}
function busy(){
 if(R)return true;
 var a=document.activeElement;
 return !!(a&&a.dataset&&(a.dataset.pf||a.dataset.bf||a.dataset.sf));
}
window.PR={render:renderTab,handleAct:handleAct,busy:busy,onRemoteChange:function(){},
 onTeamChange:function(){P.view='list';P.id=null;},_test:{layoutPages:layoutPages,pdfFromJpegs:pdfFromJpegs,ranges:ranges}};
})();
