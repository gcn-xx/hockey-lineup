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
/* ---------- which team a practice belongs to (v19.2) ----------
   Team ids are made up per device, so a synced plan's teamId means nothing on
   the other device. Plans also carry the team's sync code and name; match on
   id, then code, then name. Plans that match nothing are listed separately. */
function normName(s){return String(s||'').trim().toLowerCase();}
function teamOf(p){
 var a=S.teams,i;
 for(i=0;i<a.length;i++)if(a[i].id===p.teamId)return a[i];
 if(p.teamCode)for(i=0;i<a.length;i++)if(a[i].syncCode===p.teamCode)return a[i];
 var n=normName(p.teamName);
 if(n)for(i=0;i<a.length;i++)if(normName(a[i].name)===n)return a[i];
 return null;
}
function setTeam(p,t){p.teamId=t.id;p.teamName=t.name;if(t.syncCode)p.teamCode=t.syncCode;else delete p.teamCode;}
/* Label the plans made on this device before they sync. updatedAt moves by 1 ms:
   enough to replace the unlabelled copy elsewhere, never a real later edit. */
function stampTeams(){
 var by={},ch=false;S.teams.forEach(function(t){by[t.id]=t;});
 practices().forEach(function(p){
  var t=!p.deleted&&!p.tpl&&by[p.teamId];if(!t)return;
  if(p.teamName===t.name&&(!t.syncCode||p.teamCode===t.syncCode))return;
  p.teamName=t.name;if(t.syncCode)p.teamCode=t.syncCode;
  p.updatedAt=(p.updatedAt||0)+1;ch=true;
 });
 return ch;
}
/* pack practices are added once per device; show one copy unless both were edited */
function packKey(p){var m=/^(u15-w\d+)-/.exec(p.id);return m?m[1]:null;}
function untouched(p){return (p.updatedAt||0)-(p.createdAt||0)<1000;}
function siblings(p){
 var k=packKey(p),t=teamOf(p);if(!k||!t)return [];
 return practices().filter(function(x){return x!==p&&!x.deleted&&packKey(x)===k&&teamOf(x)===t;});
}
function hiddenCopy(p){
 return untouched(p)&&siblings(p).some(function(x){return !untouched(x)||x.id<p.id;});
}
function teamPractices(){var t=T();return practices().filter(function(p){return !p.deleted&&!p.tpl&&teamOf(p)===t&&!hiddenCopy(p);});}
function loosePractices(){return practices().filter(function(p){return !p.deleted&&!p.tpl&&!teamOf(p);});}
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
 if(b.k==='drill'){var d=drillOf(b.drillId);return d?d.name:(b.drillId?'Drill deleted':b.hint?b.hint+' — choose a drill':'Choose a drill');}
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
  '<button class="btn acc" data-act="prNew">&#10133; New practice</button>'+DR.libBtn()+'</div>'+DR.syncHint();
 if(!arr.length)h+='<div class="drempty">No practices for '+esc(t.name)+' yet.<br>Tap <b>New practice</b> to plan one from your drills.</div>';
 if(up.length)h+='<div class="h2">Upcoming</div>'+up.map(cardHTML).join('');
 if(undated.length)h+='<div class="h2">No date yet</div>'+undated.map(cardHTML).join('');
 if(past.length)h+='<div class="h2">Past</div>'+past.slice(0,15).map(cardHTML).join('');
 var loose=loosePractices().sort(function(a,b){return (b.date||'').localeCompare(a.date||'');});
 if(loose.length)h+='<div class="h2">Not linked to a team here</div><div class="hint" style="margin:0 2px 8px">These synced from another device, or their team was deleted. Open one to add it to '+esc(t.name)+'.</div>'+loose.map(cardHTML).join('');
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
  '<button class="btn sm" data-act="prPDF"'+((p.blocks||[]).length?'':' disabled')+'>&#128196; Sheet</button>'+
  '<button class="btn sm acc" data-act="prRink"'+((p.blocks||[]).length?'':' disabled')+'>&#9654; Rink mode</button>'+
  '<button class="btn sm" data-act="prMenu">&#8943;</button></div>';
 if(!teamOf(p))h+='<div class="card"><p class="hint" style="margin:0 0 8px">This plan'+(p.teamName?' is for <b>'+esc(p.teamName)+'</b>, which':'')+' isn\'t linked to a team on this device.</p><button class="btn acc" data-act="prLink" style="width:100%">Add to '+esc(T().name)+'</button></div>';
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
/* favourites first, then A–Z; same filters as the Drills tab (v19.0) */
var PK={q:'',cat:'',fav:false,fresh:false};
function pickerRows(){
 if(!DR.live().length)return '<div class="hint">No drills yet. Draw some in the Drills tab first.</div>';
 var u=DR.usage(),arr=DR.filterDrills({q:PK.q,cat:PK.cat,fav:PK.fav,fresh:PK.fresh,sort:'az',favFirst:true,u:u});
 if(!arr.length)return '<div class="hint">No drills match.</div>';
 return arr.slice(0,150).map(function(d){
  return '<button class="prpick" data-act="prPicked" data-did="'+d.id+'"><span class="pt">'+DR.drillSVG(d)+'</span>'+
   '<span class="pi"><b>'+(d.fav?'<span style="color:#e0a100">&#9733;</span> ':'')+esc(d.name)+'</b><span>'+esc(d.cat)+(d.mins?' · '+d.mins+' min':'')+' · '+esc(DR.usedLabel(u[d.id]))+'</span></span></button>';
 }).join('')+(arr.length>150?'<div class="hint">Showing 150 of '+arr.length+'. Search to narrow it down.</div>':'');
}
function pickerChips(){
 return '<button class="btn sm'+(PK.fav?' on':'')+'" data-act="prPkF" data-f="fav">&#9733; Favourites</button>'+
  '<button class="btn sm'+(PK.fresh?' on':'')+'" data-act="prPkF" data-f="fresh">Not used in '+(DR.LATELY_DAYS/7)+' weeks</button>';
}
function pickerModal(){
 PK.q='';
 var used={};DR.live().forEach(function(d){used[d.cat]=1;});
 openModal('<h3>Choose a drill</h3><div class="frow"><input class="inp" id="prPickQ" type="search" placeholder="Search drills" style="flex:1" autocomplete="off">'+
  '<select class="inp" id="prPickCat" style="flex:none;max-width:42%"><option value="">All types</option>'+DR.CATS.filter(function(c){return used[c];}).map(function(c){return '<option'+(PK.cat===c?' selected':'')+'>'+esc(c)+'</option>';}).join('')+'</select></div>'+
  '<div class="drcats" id="prPickChips">'+pickerChips()+'</div>'+
  '<div id="prPickList" class="prpicklist">'+pickerRows()+'</div>'+
  '<div class="frow" style="margin-top:10px"><button class="btn" data-act="prPickCancel" style="flex:1">Cancel</button></div>');
}
function refreshPicker(){var l=$p('prPickList');if(l)l.innerHTML=pickerRows();var c=$p('prPickChips');if(c)c.innerHTML=pickerChips();}
document.addEventListener('input',function(e){
 if(e.target&&e.target.id==='prPickQ'){PK.q=e.target.value;refreshPicker();}
});
document.addEventListener('change',function(e){
 if(e.target&&e.target.id==='prPickCat'){PK.cat=e.target.value;refreshPicker();}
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
function makePDF(p,kind){
 toast('Making PDF…');
 var ids={};
 p.blocks.forEach(function(b){if(b.k==='drill'&&drillOf(b.drillId))ids[b.drillId]=1;(b.stations||[]).forEach(function(s){if(drillOf(s.drillId))ids[s.drillId]=1;});});
 var keys=Object.keys(ids),imgs={};
 Promise.all(keys.map(function(id){
  return loadImg(DR.drillSVG(drillOf(id),' width="900" height="1000"')).then(function(im){imgs[id]=im;});
 })).then(function(){
  var pages=kind==='card'?layoutCard(p,imgs):layoutPages(p,imgs);
  var blob=pdfFromJpegs(pages.map(function(c){return c.toDataURL('image/jpeg',0.86);}),pages[0].width,pages[0].height);
  var fname=(kind==='card'?'rink-card-':'practice-')+(p.date||'plan')+'-'+(T().name||'team').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.pdf';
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
/* One-page rink card (v19.0): every block as a row with its time, a small
   diagram and the first coaching points, scaled to fit one Letter page. Falls
   onto a second page only when rows would get too small to read. */
function layoutCard(p,imgs){
 var W=1275,H=1650,M=60,CW=W-M*2,FONT='-apple-system,Helvetica,Arial,sans-serif';
 var F={t:'700 38px '+FONT,s:'500 21px '+FONT,tm:'700 26px '+FONT,mn:'500 18px '+FONT,bt:'700 23px '+FONT,b:'400 19px '+FONT,sm:'600 16px '+FONT,ft:'400 15px '+FONT};
 var mctx=document.createElement('canvas').getContext('2d'),pages=[],ctx,y,LH=25,TC=118;
 function newPage(){var c=document.createElement('canvas');c.width=W;c.height=H;ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);pages.push(c);y=M;}
 function text(s,font,color,x,yy){ctx.font=font;ctx.fillStyle=color;ctx.fillText(s,x,yy);}
 function wrap(s,font,w){return s?String(s).split('\n').reduce(function(a,ln){return ln.trim()?a.concat(wrapLines(mctx,ln.trim(),font,w)):a;},[]):[];}
 function fit(arr,n){if(arr.length<=n)return arr;var a=arr.slice(0,Math.max(0,n));if(a.length){var l=a[a.length-1];a[a.length-1]=l.replace(/\s*\S*$/,'')+' …';}return a;}
 function ptsOf(d){return d&&d.pts?d.pts.split('\n').map(function(s){return s.trim();}).filter(Boolean):[];}
 newPage();
 var tot=total(p),rg=ranges(p),blocks=p.blocks||[];
 text(p.title||'Practice',F.t,'#20262e',M,y+36);y+=50;
 text(T().name+' · '+fmtDate(p.date)+(p.time?' · '+p.time:'')+' · '+tot+(p.ice?' of '+p.ice:'')+' min',F.s,'#5a6470',M,y+22);y+=34;
 fit(wrap(p.notes,F.b,CW),2).forEach(function(l){text(l,F.b,'#20262e',M,y+20);y+=LH;});
 y+=8;ctx.fillStyle='#20262e';ctx.fillRect(M,y,CW,3);y+=10;
 /* note rows are one line; drill and station rows share what's left (5.5 px of rule/gap per row) */
 var NOTE_H=58,nNote=blocks.filter(function(b){return b.k==='note';}).length,nBig=blocks.length-nNote;
 var avail=H-y-M-26-blocks.length*5.5-nNote*NOTE_H,rowH=nBig?Math.floor(Math.max(170,Math.min(300,avail/nBig))):0;
 blocks.forEach(function(b,i){
  var h=b.k==='note'?NOTE_H:rowH,x0=M+TC,tw;
  if(y+h>H-M-26){newPage();}
  /* time column */
  text(rg[i][0]+'–'+rg[i][1],F.tm,'#c93434',M,y+30);
  text((+b.mins||0)+' min',F.mn,'#5a6470',M,y+54);
  if(b.k==='drill'){
   var d=drillOf(b.drillId),ih=h-16,iw=d?ih/viewAspect(d):0;
   if(d&&imgs[d.id]){ctx.drawImage(imgs[d.id],x0,y+8,iw,ih);ctx.strokeStyle='#d3dbe5';ctx.lineWidth=2;ctx.strokeRect(x0,y+8,iw,ih);}
   var tx=x0+(d?iw+20:0);tw=W-M-tx;
   var tl=fit(wrap(blockTitle(b),F.bt,tw),2),ty=y+8;
   tl.forEach(function(l){text(l,F.bt,'#20262e',tx,ty+22);ty+=29;});
   if(d){text(d.cat+(d.tags&&d.tags.length?' · '+d.tags.slice(0,3).join(', '):''),F.sm,'#5a6470',tx,ty+16);ty+=26;}
   var body=[],room=Math.floor((y+h-6-ty)/LH);
   var pts=ptsOf(d);
   if(pts.length)pts.forEach(function(x){body=body.concat(wrapLines(mctx,'• '+x,F.b,tw));});
   else if(d&&d.desc)body=wrap(d.desc,F.b,tw);
   var nl=b.notes?wrap('Note: '+b.notes,F.b,tw):[];
   /* practice notes get up to 2 lines; coaching points fill the rest */
   var nRoom=Math.min(nl.length,2,Math.max(0,room));
   body=fit(body,room-nRoom).concat(fit(nl,nRoom));
   body.forEach(function(l){text(l,/^Note:/.test(l)?'italic '+F.b:F.b,'#20262e',tx,ty+19);ty+=LH;});
  }else if(b.k==='stations'){
   var st=b.stations||[],n=Math.max(1,st.length),gap=16,sw=(W-M-x0-gap*(n-1))/n;
   text(blockTitle(b)+(st.length>1?'  ·  rotate every '+(Math.round((+b.mins||0)/st.length*10)/10)+' min':''),F.bt,'#20262e',x0,y+30);
   var dy=y+44,dh=h-44-34;
   st.forEach(function(s,j){
    var d2=drillOf(s.drillId),x=x0+j*(sw+gap);
    if(d2&&imgs[d2.id]){var a=viewAspect(d2),iw2=Math.min(sw,dh/a),ih2=iw2*a;ctx.drawImage(imgs[d2.id],x+(sw-iw2)/2,dy,iw2,ih2);}
    ctx.strokeStyle='#d3dbe5';ctx.lineWidth=2;ctx.strokeRect(x,dy,sw,dh);
    var cap=fit(wrapLines(mctx,(j+1)+'. '+(d2?d2.name:'No drill')+(s.notes?' — '+s.notes:''),F.sm,sw),1)[0]||'';
    text(cap,F.sm,'#20262e',x,dy+dh+22);
   });
  }else{
   tw=W-M-x0;
   text(blockTitle(b),F.bt,'#20262e',x0,y+30);
   ctx.font=F.bt;var w0=ctx.measureText(blockTitle(b)).width+16;
   var nl2=fit(wrap(b.notes,F.b,tw-w0),1);if(nl2.length)text(nl2[0],F.b,'#5a6470',x0+w0,y+30);
  }
  y+=h;ctx.fillStyle='#d3dbe5';ctx.fillRect(M,y,CW,1.5);y+=4;   /* = 5.5 above */
 });
 pages.forEach(function(c,i){
  var cx=c.getContext('2d');cx.font=F.ft;cx.fillStyle='#8a94a2';
  cx.fillText((p.title||'Practice')+' · rink card'+(pages.length>1?' · page '+(i+1)+' of '+pages.length:''),M,H-M/2);
 });
 return pages;
}
function pdfModal(){
 openModal('<h3>&#128196; Practice sheet</h3>'+
  '<div class="prnewrow"><button class="prnew" data-act="prPDFCard"><b>One-page rink card</b><span>Every block on one page with times, small diagrams and key points. For the clipboard or bench.</span></button></div>'+
  '<div class="prnewrow"><button class="prnew" data-act="prPDFFull"><b>Full plan</b><span>Large diagrams with full descriptions and coaching points, over several pages. For coaches to read ahead.</span></button></div>'+
  '<div class="hint" style="margin:2px 2px 8px">Opens the share sheet: choose Print, Save to Files, or send it.</div>'+
  '<div class="frow"><button class="btn" data-act="closeModal" style="flex:1">Cancel</button></div>');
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

/* ---------- copies & templates (v19.0) ----------
   A saved template is a practice with tpl:true and no team, so it syncs with
   the drill library like any plan. Built-in templates are just block shapes:
   drill blocks carry a hint ("Battle drill") until a drill is chosen. */
function nb(k,mins,title,extra){var b={id:'',k:k,mins:mins,notes:''};if(k==='drill')b.hint=title;else b.title=title;
 if(extra)Object.keys(extra).forEach(function(x){b[x]=extra[x];});return b;}
function stn(n){var a=[];for(var i=0;i<n;i++)a.push({drillId:null,notes:'Group '+'ABCD'[i]});return a;}
var BUILTIN=[
 {id:'b-stations55',title:'Half-ice stations',ice:55,blocks:[
  nb('note',5,'Warm-up',{notes:'Laps, edges, stretch'}),nb('drill',8,'Skating or puck-handling drill'),
  nb('stations',21,'Skill stations',{stations:stn(3)}),nb('note',2,'Water'),
  nb('drill',9,'Battle drill (1-on-1, 2-on-1)'),nb('drill',8,'Small-area game'),nb('note',2,'Wrap-up',{notes:'Cool-down lap; one thing we did well'})]},
 {id:'b-skills60',title:'Skills then compete',ice:60,blocks:[
  nb('note',6,'Warm-up',{notes:'Laps, edges, stretch'}),nb('drill',10,'Passing drill'),nb('drill',10,'Shooting drill'),
  nb('note',2,'Water'),nb('drill',12,'Battle drill'),nb('drill',15,'Small-area game'),nb('note',5,'Wrap-up')]},
 {id:'b-pregame45',title:'Pre-game skate',ice:45,blocks:[
  nb('note',5,'Warm-up',{notes:'Easy laps and stretch'}),nb('drill',10,'Passing and timing'),nb('drill',10,'Shooting / goalie warm-up'),
  nb('drill',12,'Breakout or system'),nb('drill',6,'Game situations'),nb('note',2,'Wrap-up',{notes:'Game plan reminders'})]}
];
function savedTpls(){return practices().filter(function(p){return p.tpl&&!p.deleted;}).sort(function(a,b){return (a.title||'').localeCompare(b.title||'');});}
function addDays(s,n){var d=new Date((s||today())+'T12:00:00');d.setDate(d.getDate()+n);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}
/* copy a plan or template into a new practice for the current team */
function practiceFrom(src,o){
 o=o||{};var c=JSON.parse(JSON.stringify(src)),now=Date.now();
 c.id=nid();setTeam(c,T());delete c.tpl;delete c.deleted;
 c.title=o.title||src.title||'Practice';c.date=o.date!==undefined?o.date:today();c.time=o.time!==undefined?o.time:(src.time||'');
 c.ice=src.ice||60;c.notes=src.notes||'';c.createdAt=c.updatedAt=now;
 c.blocks=(c.blocks||[]).map(function(b){b.id=nid();return b;});
 practices().push(c);touchP(c,true);return c;
}
function newModal(){
 var recent=teamPractices().filter(function(p){return (p.blocks||[]).length;}).sort(function(a,b){return (b.date||'').localeCompare(a.date||'')||b.createdAt-a.createdAt;}).slice(0,5);
 var row=function(act,attr,title,meta,x){return '<div class="prnewrow"><button class="prnew" data-act="'+act+'" '+attr+'><b>'+esc(title)+'</b><span>'+esc(meta)+'</span></button>'+(x||'')+'</div>';};
 var meta=function(p){return total(p)+' min · '+(p.blocks||[]).length+' blocks';};
 var h='<h3>&#10133; New practice</h3>'+row('prFromBlank','','Blank practice','Start from scratch');
 if(recent.length)h+='<label class="fl">Copy a recent practice</label>'+recent.map(function(p){return row('prFrom','data-id="'+p.id+'"',p.title||'Practice',fmtDate(p.date)+' · '+meta(p));}).join('');
 var st=savedTpls();
 h+='<label class="fl">Templates</label>'+st.map(function(p){return row('prFrom','data-id="'+p.id+'"',p.title||'Template','Your template · '+meta(p),'<button class="rmx" data-act="prTplDel" data-id="'+p.id+'" aria-label="Delete template">&#10005;</button>');}).join('')+
  BUILTIN.map(function(p){return row('prFrom','data-b="'+p.id+'"',p.title,meta(p)+' · drills to choose');}).join('');
 if(!st.length)h+='<div class="hint" style="margin:4px 2px 0">Save any practice as a template from its &#8943; menu.</div>';
 h+='<div class="frow" style="margin-top:10px"><button class="btn" data-act="closeModal" style="flex:1">Cancel</button></div>';
 openModal(h);
}
function openPlan(p){P.view='edit';P.id=p.id;closeModal();rerender();window.scrollTo(0,0);}

/* ---------- actions ---------- */
function newBlock(k){
 var b={id:nid(),k:k,mins:k==='note'?2:10,notes:''};
 if(k==='stations'){b.stations=[{drillId:null,notes:''},{drillId:null,notes:''}];b.mins=20;b.title='Stations';}
 if(k==='note')b.title='';
 return b;
}
function menuModal(){
 openModal('<h3>&#8943; Practice</h3><div class="frow" style="flex-direction:column">'+
  '<button class="btn acc" data-act="prPDF" style="width:100%">&#128196; Practice sheet (PDF)</button>'+
  '<button class="btn" data-act="prNextWeek" style="width:100%">&#128197; Copy to next week</button>'+
  '<button class="btn" data-act="prDup" style="width:100%">&#128203; Copy for today</button>'+
  '<button class="btn" data-act="prSaveTpl" style="width:100%">&#11088; Save as template</button>'+
  '<button class="btn danger" data-act="prDel" style="width:100%">&#128465;&#65039; Delete practice</button></div>'+
  '<div class="frow" style="margin-top:6px"><button class="btn" data-act="closeModal">Close</button></div>');
}
function rerender(){render();}
function handleAct(act,el){
 if(act.indexOf('pr')!==0)return false;
 var p=cur(),b,i;
 switch(act){
  case 'prNew':newModal();break;
  case 'prFromBlank':
   var last=teamPractices().sort(function(a,c){return c.createdAt-a.createdAt;})[0];
   var np={id:nid(),teamId:T().id,title:'Practice',date:today(),time:'',ice:last?last.ice:60,notes:'',blocks:[],createdAt:Date.now(),updatedAt:Date.now()};
   setTeam(np,T());practices().push(np);touchP(np,true);openPlan(np);break;
  case 'prLink':if(!p)break;setTeam(p,T());touchP(p,true);rerender();toast('Added to '+T().name);break;
  case 'prFrom':
   var src=el.dataset.b?BUILTIN.filter(function(x){return x.id===el.dataset.b;})[0]:byId(el.dataset.id);if(!src)break;
   var fromTpl=!!(el.dataset.b||src.tpl);
   openPlan(practiceFrom(src,{title:fromTpl?'Practice':src.title,time:fromTpl?'':undefined}));
   toast(fromTpl?'Started from "'+src.title+'"':'Copied "'+(src.title||'Practice')+'"');break;
  case 'prTplDel':
   var tp=byId(el.dataset.id);if(!tp||!confirm('Delete the template "'+(tp.title||'Template')+'"? Practices made from it stay.'))break;
   var now2=Date.now();S.practices=practices().map(function(x){return x.id===tp.id?{id:tp.id,deleted:true,updatedAt:now2}:x;});
   save();DR.scheduleSync();newModal();break;
  case 'prNextWeek':
   if(!p)break;var nw=practiceFrom(p,{date:addDays(p.date,7)});openPlan(nw);toast('Copied to '+fmtDate(nw.date));break;
  case 'prSaveTpl':
   if(!p)break;var nm=prompt('Template name',(p.title||'Practice')+' template');if(nm===null)break;
   var tpl=JSON.parse(JSON.stringify(p));tpl.id=nid();tpl.tpl=true;tpl.teamId=null;delete tpl.teamCode;delete tpl.teamName;tpl.date='';tpl.time='';tpl.title=nm.trim()||'Template';
   tpl.blocks.forEach(function(x){x.id=nid();});tpl.createdAt=tpl.updatedAt=Date.now();
   practices().push(tpl);touchP(tpl,true);closeModal();toast('Saved template "'+tpl.title+'"');break;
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
  case 'prPkF':
   var pon=!PK[el.dataset.f];
   if(el.dataset.f==='fav'&&pon){PK.q=PK.cat='';PK.fresh=false;$p('prPickQ').value='';$p('prPickCat').value='';}   /* every favourite, as in the Drills tab */
   PK[el.dataset.f]=pon;refreshPicker();break;
  case 'prPickCancel':
   if(p&&P.pick&&P.pick.fresh){b=blockById(p,P.pick.bid);if(b&&!b.drillId){p.blocks=p.blocks.filter(function(x){return x!==b;});touchP(p,true);}}
   P.pick=null;closeModal();rerender();break;
  case 'prOpenDrill':DR.openDrill(el.dataset.did);break;
  case 'prAddSt':if(!p)break;b=blockById(p,el.dataset.bid);if(b&&b.stations.length<4){b.stations.push({drillId:null,notes:''});touchP(p,true);rerender();}break;
  case 'prRmSt':if(!p)break;b=blockById(p,el.dataset.bid);if(b){b.stations.splice(+el.dataset.j,1);touchP(p,true);rerender();}break;
  case 'prMenu':menuModal();break;
  case 'prPDF':if(p)pdfModal();break;
  case 'prPDFCard':closeModal();if(p)makePDF(p,'card');break;
  case 'prPDFFull':closeModal();if(p)makePDF(p,'full');break;
  case 'prDup':
   if(!p)break;openPlan(practiceFrom(p,{title:(p.title||'Practice')+' (copy)'}));toast('Copied for today');break;
  case 'prDel':
   closeModal();if(!p)break;
   if(!confirm('Delete "'+(p.title||'Practice')+'"? This can\'t be undone.'))break;
   var now=Date.now(),gone={};gone[p.id]=1;siblings(p).filter(untouched).forEach(function(x){gone[x.id]=1;});   /* and its hidden pack copies */
   S.practices=practices().map(function(x){return gone[x.id]?{id:x.id,deleted:true,updatedAt:now}:x;});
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
window.PR={teamOf:teamOf,stampTeams:stampTeams,setTeam:setTeam,packKey:packKey,render:renderTab,handleAct:handleAct,busy:busy,onRemoteChange:function(){},
 onTeamChange:function(){P.view='list';P.id=null;},_test:{layoutPages:layoutPages,layoutCard:layoutCard,practiceFrom:practiceFrom,BUILTIN:BUILTIN,pdfFromJpegs:pdfFromJpegs,ranges:ranges}};
})();
