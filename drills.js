/* Hockey Lineup — Drills tab (beta, v18+).
   Drill library + full-screen touch rink editor. Loaded before the main script;
   it only touches the main script's globals (S, save, render, toast, esc, nid,
   openModal, closeModal, genCode, wrapLines, tab) when called, never at load time.

   World coordinates are feet on a vertical NHL rink: x 0..85 (width), y 0..200
   (length). Goal lines y=11 / y=189, blue lines y=75 / y=125, centre y=100.
   A drill stores only shapes and points, so each one is a few KB. */
(function(){
'use strict';

var CATS=['Warm-up','Skating','Puck handling','Passing','Shooting','Battles','Breakouts','Systems','Goalie','Small games','Conditioning','Other'];
var VIEWS={
 half:{x:-3,y:97,w:91,h:106,label:'Half ice'},
 full:{x:-3,y:-3,w:91,h:206,label:'Full ice'},
 zone:{x:-3,y:121,w:91,h:82,label:'One zone'},
 neutral:{x:-3,y:66,w:91,h:68,label:'Neutral zone'}
};
/* colours follow Hockey-Practice-Plans/diagrams/gen_diagrams.py */
var C={ice:'#f8fbff',board:'#22344c',red:'#c93434',blue:'#1f5fbf',dark:'#20262e',crease:'#bfe0ff',
 sk:{b:'#1f6feb',g:'#0f9d58',r:'#c93434'},coach:'#e07b00',cone:'#e07b00',pass:'#7a3fd1',shot:'#0f9d58'};
var LINE_DEF={
 skate:{label:'Skate',c:C.red},
 carry:{label:'With puck',c:C.red},
 back:{label:'Backward',c:C.red},
 pass:{label:'Pass',c:C.pass},
 shot:{label:'Shot',c:C.shot}
};
var LINE_COLORS=['#c93434','#20262e','#1f6feb','#7a3fd1','#0f9d58','#e07b00'];
/* most-used first, so they're on screen without scrolling the tool bar */
var TOOLS=[
 {id:'select',label:'Move'},
 {id:'p1',obj:{t:'sk',c:'b'},label:'Player'},
 {id:'skate',line:1,label:'Skate'},
 {id:'pass',line:1,label:'Pass'},
 {id:'shot',line:1,label:'Shot'},
 {id:'carry',line:1,label:'With puck'},
 {id:'back',line:1,label:'Backward'},
 {gap:1},
 {id:'p2',obj:{t:'sk',c:'g'},label:'Player 2'},
 {id:'p3',obj:{t:'sk',c:'r'},label:'Opponent'},
 {id:'goalie',obj:{t:'goalie'},label:'Goalie'},
 {id:'coach',obj:{t:'coach'},label:'Coach'},
 {id:'cone',obj:{t:'cone'},label:'Cone'},
 {id:'puck',obj:{t:'puck'},label:'Puck'},
 {id:'pucks',obj:{t:'pucks'},label:'Puck bin'},
 {id:'net',obj:{t:'net'},label:'Net'},
 {id:'target',obj:{t:'target'},label:'Target'},
 {id:'stop',obj:{t:'stop'},label:'Stop X'},
 {id:'text',obj:{t:'text'},label:'Text'},
 {gap:1},
 {id:'erase',label:'Erase'}
];
function toolById(id){for(var i=0;i<TOOLS.length;i++)if(TOOLS[i].id===id)return TOOLS[i];return null;}

/* ---------- geometry ---------- */
function r2(n){return Math.round(n*100)/100;}
function dist(a,b){var dx=a[0]-b[0],dy=a[1]-b[1];return Math.sqrt(dx*dx+dy*dy);}
function polyLen(p){var L=0;for(var i=1;i<p.length;i++)L+=dist(p[i-1],p[i]);return L;}
function chaikin(p,iter){
 for(var k=0;k<iter;k++){
  if(p.length<3)return p;
  var o=[p[0]];
  for(var i=0;i<p.length-1;i++){
   var a=p[i],b=p[i+1];
   o.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);
  }
  o.push(p[p.length-1]);p=o;
 }
 return p;
}
function resample(p,step){
 if(p.length<2)return p.slice();
 var o=[p[0].slice()],carry=0;
 for(var i=1;i<p.length;i++){
  var a=p[i-1],b=p[i],d=dist(a,b),t=step-carry;
  while(t<=d){o.push([a[0]+(b[0]-a[0])*t/d,a[1]+(b[1]-a[1])*t/d]);t+=step;}
  carry=d-(t-step);
 }
 var last=p[p.length-1];
 if(dist(o[o.length-1],last)>0.05)o.push(last.slice());
 return o;
}
function rdp(p,eps){
 if(p.length<3)return p.slice();
 var a=p[0],b=p[p.length-1],idx=0,md=0;
 for(var i=1;i<p.length-1;i++){var d=segDist(p[i],a,b);if(d>md){md=d;idx=i;}}
 if(md<=eps)return [a,b];
 var l=rdp(p.slice(0,idx+1),eps),r=rdp(p.slice(idx),eps);
 return l.slice(0,-1).concat(r);
}
function segDist(p,a,b){
 var dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy;
 var t=L?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L:0;t=Math.max(0,Math.min(1,t));
 return dist(p,[a[0]+t*dx,a[1]+t*dy]);
}
function trimEnd(p,len){
 /* drop the last `len` feet of a resampled polyline */
 var L=polyLen(p),target=L-len;if(target<=0)return [p[0],p[0]];
 var o=[p[0]],acc=0;
 for(var i=1;i<p.length;i++){
  var d=dist(p[i-1],p[i]);
  if(acc+d>=target){var t=(target-acc)/d;o.push([p[i-1][0]+(p[i][0]-p[i-1][0])*t,p[i-1][1]+(p[i][1]-p[i-1][1])*t]);return o;}
  acc+=d;o.push(p[i]);
 }
 return o;
}
function offsetPts(p,fn){
 var o=[],s=0;
 for(var i=0;i<p.length;i++){
  if(i>0)s+=dist(p[i-1],p[i]);
  var a=p[Math.max(0,i-1)],b=p[Math.min(p.length-1,i+1)];
  var dx=b[0]-a[0],dy=b[1]-a[1],L=Math.sqrt(dx*dx+dy*dy)||1;
  var off=fn(s);
  o.push([p[i][0]-dy/L*off,p[i][1]+dx/L*off]);
 }
 return o;
}
function polyD(p){
 if(!p.length)return '';
 var d='M'+r2(p[0][0])+' '+r2(p[0][1]);
 for(var i=1;i<p.length;i++)d+='L'+r2(p[i][0])+' '+r2(p[i][1]);
 return d;
}
function smoothLine(pts){return resample(chaikin(pts,3),0.4);}

/* ---------- rink ---------- */
var clipN=0;
function rinkSVG(){
 var id='rk'+(++clipN),o='';
 o+='<defs><clipPath id="'+id+'"><rect x="0" y="0" width="85" height="200" rx="28"/></clipPath></defs>';
 o+='<rect x="0" y="0" width="85" height="200" rx="28" fill="'+C.ice+'"/>';
 o+='<g clip-path="url(#'+id+')" fill="none">';
 o+='<line x1="0" y1="11" x2="85" y2="11" stroke="'+C.red+'" stroke-width=".4"/>';
 o+='<line x1="0" y1="189" x2="85" y2="189" stroke="'+C.red+'" stroke-width=".4"/>';
 o+='<line x1="0" y1="75" x2="85" y2="75" stroke="'+C.blue+'" stroke-width="1"/>';
 o+='<line x1="0" y1="125" x2="85" y2="125" stroke="'+C.blue+'" stroke-width="1"/>';
 o+='<line x1="0" y1="100" x2="85" y2="100" stroke="'+C.red+'" stroke-width="1"/>';
 o+='<path d="M36.5 189A6 6 0 0 1 48.5 189Z" fill="'+C.crease+'" stroke="'+C.red+'" stroke-width=".3"/>';
 o+='<path d="M36.5 11A6 6 0 0 0 48.5 11Z" fill="'+C.crease+'" stroke="'+C.red+'" stroke-width=".3"/>';
 [[20.5,169],[64.5,169],[20.5,31],[64.5,31]].forEach(function(c){
  o+='<circle cx="'+c[0]+'" cy="'+c[1]+'" r="15" stroke="'+C.red+'" stroke-width=".35"/>';
  o+='<circle cx="'+c[0]+'" cy="'+c[1]+'" r="1" fill="'+C.red+'"/>';
 });
 [[20.5,120],[64.5,120],[20.5,80],[64.5,80]].forEach(function(c){
  o+='<circle cx="'+c[0]+'" cy="'+c[1]+'" r="1" fill="'+C.red+'"/>';
 });
 o+='<circle cx="42.5" cy="100" r="15" stroke="'+C.blue+'" stroke-width=".35"/>';
 o+='<circle cx="42.5" cy="100" r=".6" fill="'+C.blue+'"/>';
 o+='<rect x="39.5" y="189" width="6" height="3.3" fill="#d7dde6" stroke="'+C.red+'" stroke-width=".4"/>';
 o+='<rect x="39.5" y="7.7" width="6" height="3.3" fill="#d7dde6" stroke="'+C.red+'" stroke-width=".4"/>';
 o+='</g>';
 o+='<rect x="0" y="0" width="85" height="200" rx="28" fill="none" stroke="'+C.board+'" stroke-width="1"/>';
 return o;
}

/* ---------- drill objects ---------- */
function txt(s,size,fill,extra){
 return '<text x="0" y="0" dy=".36em" text-anchor="middle" font-family="-apple-system,Helvetica,Arial,sans-serif" font-weight="700" font-size="'+size+'" fill="'+fill+'"'+(extra||'')+'>'+esc(s)+'</text>';
}
function objInner(o){
 switch(o.t){
  case 'sk':{var lab=String(o.l||'');return '<circle r="3" fill="'+(C.sk[o.c]||C.sk.b)+'" stroke="#fff" stroke-width=".55"/>'+(lab?txt(lab,lab.length>2?2:lab.length>1?2.5:3,'#fff'):'');}
  case 'goalie':return '<circle r="3.2" fill="'+C.dark+'" stroke="#fff" stroke-width=".55"/>'+txt(o.l||'G',3,'#fff');
  case 'coach':return '<circle r="3" fill="'+C.coach+'" stroke="#fff" stroke-width=".55"/>'+txt(o.l||'C',3,'#fff');
  case 'cone':return '<polygon points="0,-1.7 1.6,1.3 -1.6,1.3" fill="'+C.cone+'" stroke="#8a4a00" stroke-width=".25" stroke-linejoin="round"/>';
  case 'puck':return '<circle r=".85" fill="#111"/>';
  case 'pucks':return '<rect x="-2" y="-2" width="4" height="4" rx=".4" fill="#fff3c4" stroke="#8a6d1e" stroke-width=".3"/>'+txt('P',2.4,'#5a4610');
  case 'target':return '<rect x="-2" y="-2" width="4" height="4" rx=".4" fill="#f9d0d3" stroke="'+C.red+'" stroke-width=".3"/>'+txt('T',2.4,C.red);
  case 'net':return '<rect x="-3" y="-1.65" width="6" height="3.3" fill="#d7dde6"/><path d="M-3 -1.65V1.65H3V-1.65" fill="none" stroke="'+C.red+'" stroke-width=".55" stroke-linejoin="round"/>';
  case 'stop':return '<path d="M-1.3 -1.3L1.3 1.3M1.3 -1.3L-1.3 1.3" stroke="'+C.dark+'" stroke-width=".7" stroke-linecap="round"/>';
  case 'text':return txt(o.l||'Text',3,C.dark,' stroke="#fff" stroke-width=".9" paint-order="stroke" stroke-linejoin="round"');
 }
 return '';
}
function objSVG(o,isSel){
 var s='<g transform="translate('+r2(o.x)+' '+r2(o.y)+')'+(o.r?' rotate('+o.r+')':'')+'">';
 if(isSel)s+='<circle r="'+(o.t==='text'?Math.max(4,String(o.l||'Text').length*1):4.2)+'" fill="rgba(79,143,247,.15)" stroke="#4f8ff7" stroke-width=".4" stroke-dasharray="1 .7"/>';
 return s+objInner(o)+'</g>';
}
function lineSVG(l,isSel){
 var p=l._sm||smoothLine(l.pts);
 if(p.length<2)return '';
 var col=l.c||LINE_DEF[l.k].c,w=.7,end=l.e||'arrow',o='';
 if(isSel)o+='<path d="'+polyD(p)+'" fill="none" stroke="#4f8ff7" stroke-opacity=".35" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>';
 var ah=l.k==='shot'?2.6:2.1,aw=l.k==='shot'?1.4:1.1;
 var body=end==='arrow'?trimEnd(p,ah*.8):p;
 var L=polyLen(body),stroke=' fill="none" stroke="'+col+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"';
 if(l.k==='carry'){
  var taper=function(s){return Math.min(1,(L-s)/1.5,s/1.0);};
  o+='<path d="'+polyD(offsetPts(resample(body,.25),function(s){return .95*Math.sin(s*2*Math.PI/4.2)*Math.max(0,taper(s));}))+'"'+stroke+'/>';
 }else if(l.k==='back'){
  o+='<path d="'+polyD(offsetPts(resample(body,.2),function(s){return 1.3*Math.abs(Math.sin(s*Math.PI/3.4))*(L-s>1.2?1:Math.max(0,(L-s)/1.2));}))+'"'+stroke+'/>';
 }else if(l.k==='shot'){
  o+='<path d="'+polyD(offsetPts(body,function(){return .5;}))+'"'+stroke+'/>';
  o+='<path d="'+polyD(offsetPts(body,function(){return -.5;}))+'"'+stroke+'/>';
 }else{
  o+='<path d="'+polyD(body)+'"'+stroke+(l.k==='pass'?' stroke-dasharray="1.6 1.2"':'')+'/>';
 }
 var tip=p[p.length-1],back=trimEnd(p,Math.min(1.6,polyLen(p)*.5)),bp=back[back.length-1];
 var dx=tip[0]-bp[0],dy=tip[1]-bp[1],dl=Math.sqrt(dx*dx+dy*dy)||1;dx/=dl;dy/=dl;
 if(end==='arrow'){
  var bx=tip[0]-dx*ah,by=tip[1]-dy*ah;
  o+='<polygon points="'+r2(tip[0])+','+r2(tip[1])+' '+r2(bx-dy*aw)+','+r2(by+dx*aw)+' '+r2(bx+dy*aw)+','+r2(by-dx*aw)+'" fill="'+col+'" stroke="'+col+'" stroke-width=".2" stroke-linejoin="round"/>';
 }else if(end==='stop'){
  for(var k=0;k<2;k++){
   var cx=tip[0]-dx*k*.9,cy=tip[1]-dy*k*.9;
   o+='<path d="M'+r2(cx-dy*1.6)+' '+r2(cy+dx*1.6)+'L'+r2(cx+dy*1.6)+' '+r2(cy-dx*1.6)+'" stroke="'+col+'" stroke-width="'+w+'" stroke-linecap="round"/>';
  }
 }
 return o;
}
function drillLayer(d,selId){
 var o='',multi=stepCount(d)>1;
 (d.objs||[]).forEach(function(x){if(x.t==='l')o+=lineSVG(x,x.id===selId);});
 if(multi)(d.objs||[]).forEach(function(x){if(x.t==='l')o+=stepBadge(x,stepOf(d,x));});
 (d.objs||[]).forEach(function(x){if(x.t!=='l')o+=objSVG(x,x.id===selId);});
 return o;
}

/* ---------- steps & animation (v18.5) ----------
   Each line has a step number (l.s). Lines drawn before v18.5 have none and
   count in the order they were drawn. In playback, the player standing at a
   skating line's start moves along it, and the puck travels along passes and
   shots (a puck appears if none is placed there). Lines with the same step
   number happen at the same time. */
var MOVERS={sk:1,goalie:1,coach:1},SKATES={skate:1,carry:1,back:1};
function linesOf(d){return (d.objs||[]).filter(function(o){return o.t==='l';});}
function stepOf(d,l){if(l.s)return l.s;var a=linesOf(d);return a.indexOf(l)+1;}
function stepCount(d){var u={};linesOf(d).forEach(function(l){u[stepOf(d,l)]=1;});return Object.keys(u).length;}
function maxStep(d){var m=0;linesOf(d).forEach(function(l){m=Math.max(m,stepOf(d,l));});return m;}
function stepBadge(l,n){
 var p=l._sm||smoothLine(l.pts);if(p.length<2)return '';
 var L=polyLen(p),at=trimEnd(p,Math.max(0,L-Math.min(3,L*.4))),a=at[at.length-1],b=at[Math.max(0,at.length-2)];
 var dx=a[0]-b[0],dy=a[1]-b[1],dl=Math.sqrt(dx*dx+dy*dy)||1,x=a[0]-dy/dl*2.4,y=a[1]+dx/dl*2.4;
 return '<g transform="translate('+r2(x)+' '+r2(y)+')"><circle r="1.55" fill="#fff" stroke="#20262e" stroke-width=".3"/>'+txt(String(n),1.9,'#20262e')+'</g>';
}
function pointAt(p,dd){
 if(dd<=0)return p[0].slice();
 for(var i=1;i<p.length;i++){var seg=dist(p[i-1],p[i]);if(dd<=seg){var t=dd/seg;return [p[i-1][0]+(p[i][0]-p[i-1][0])*t,p[i-1][1]+(p[i][1]-p[i-1][1])*t];}dd-=seg;}
 return p[p.length-1].slice();
}
function prefix(p,len){var L=polyLen(p);return len>=L?p:trimEnd(p,L-len);}
function buildPlan(d){
 var pos={},virt=[],order={};
 (d.objs||[]).forEach(function(o){if(o.t!=='l'&&(MOVERS[o.t]||o.t==='puck'))pos[o.id]=[o.x,o.y];});
 var groups={};linesOf(d).forEach(function(l){var k=stepOf(d,l);(groups[k]=groups[k]||[]).push(l);});
 var ks=Object.keys(groups).map(Number).sort(function(a,b){return a-b;});
 var steps=[],snaps=[],T=0;
 function nearest(pt,ok,tol,used){
  var best=null,bd=tol;
  Object.keys(pos).forEach(function(id){if(used[id]||!ok(id))return;var dd=dist(pos[id],pt);if(dd<bd){bd=dd;best=id;}});
  return best;
 }
 var typeOf={};(d.objs||[]).forEach(function(o){typeOf[o.id]=o.t;});
 ks.forEach(function(k,si){
  snaps.push(JSON.parse(JSON.stringify(pos)));
  var used={},moves=[],dur=0.8;
  groups[k].forEach(function(l){
   var sm=smoothLine(l.pts),len=polyLen(sm),m={line:l,sm:sm,len:len,obj:null,puck:null};
   if(SKATES[l.k]){
    m.obj=nearest(sm[0],function(id){return MOVERS[typeOf[id]];},7,used);
    if(m.obj)used[m.obj]=1;
    if(l.k==='carry'){m.puck=nearest(sm[0],function(id){return typeOf[id]==='puck';},6,used);if(m.puck)used[m.puck]=1;}
    dur=Math.max(dur,len/(l.k==='back'?16:21));
   }else{
    m.puck=nearest(sm[0],function(id){return typeOf[id]==='puck';},6,used);
    if(!m.puck){m.puck='v'+virt.length;virt.push({id:m.puck,from:si});typeOf[m.puck]='puck';}
    used[m.puck]=1;
    dur=Math.max(dur,len/(l.k==='shot'?60:42));
   }
   moves.push(m);
  });
  dur=Math.min(dur,6);
  steps.push({k:k,t0:T,dur:dur,moves:moves});
  moves.forEach(function(m){
   var end=m.sm[m.sm.length-1];
   if(m.obj)pos[m.obj]=end.slice();
   if(m.puck)pos[m.puck]=end.slice();
  });
  T+=dur+0.45;
 });
 snaps.push(JSON.parse(JSON.stringify(pos)));
 return {steps:steps,snaps:snaps,virt:virt,total:T};
}
function ease(u){return u<.5?2*u*u:1-Math.pow(-2*u+2,2)/2;}
/* state: {k: step index, u: 0..1 progress within it, full: draw step k's lines whole} */
function animLayer(d,plan,st){
 var n=plan.steps.length,k=st.k,o='';
 var snap=plan.snaps[Math.min(k,n)],pos=JSON.parse(JSON.stringify(snap)),visible={};
 plan.virt.forEach(function(v){if(v.from<k||(v.from===k&&(st.u>0||st.full)))visible[v.id]=1;});
 var lines=[],mult=stepCount(d)>1;
 plan.steps.forEach(function(s,i){
  s.moves.forEach(function(m){
   if(i<k)lines.push({l:m.line,sm:m.sm,s:s.k});
   else if(i===k&&k<n){
    if(st.full)lines.push({l:m.line,sm:m.sm,s:s.k});
    else{
     var dd=ease(st.u)*m.len;
     if(dd>.4)lines.push({l:m.line,sm:prefix(m.sm,dd),s:s.k});
     var pt=pointAt(m.sm,dd);
     if(m.obj)pos[m.obj]=pt;
     if(m.puck)pos[m.puck]=m.obj?pointAt(m.sm,Math.min(m.len,dd+1.6)):pt;
    }
   }
  });
 });
 lines.forEach(function(x){var l=JSON.parse(JSON.stringify(x.l));l._sm=x.sm;o+=lineSVG(l,false);});
 if(mult)lines.forEach(function(x){o+=stepBadge({_sm:x.sm,pts:x.l.pts},x.s);});
 (d.objs||[]).forEach(function(ob){
  if(ob.t==='l')return;
  var c=ob;if(pos[ob.id]){c=JSON.parse(JSON.stringify(ob));c.x=pos[ob.id][0];c.y=pos[ob.id][1];}
  o+=objSVG(c,false);
 });
 plan.virt.forEach(function(v){if(visible[v.id]&&pos[v.id])o+=objSVG({t:'puck',x:pos[v.id][0],y:pos[v.id][1]},false);});
 return o;
}
/* A player drives a <g> layer: static view, step views, smooth playback. */
function Player(d,layer,onChange){
 this.d=d;this.layer=layer;this.onChange=onChange||function(){};
 this.plan=buildPlan(d);this.mode='static';this.k=0;this.t=0;this.speed=1;this.raf=0;
 this.draw();
}
Player.prototype.n=function(){return this.plan.steps.length;};
Player.prototype.draw=function(){
 var p=this.plan,n=this.n(),h;
 if(this.mode==='static'||!n)h=drillLayer(this.d,null);
 else if(this.mode==='step')h=animLayer(this.d,p,{k:this.k,full:true});
 else if(this.mode==='end')h=animLayer(this.d,p,{k:n,u:0});
 else{
  var k=0;for(var i=0;i<n;i++)if(this.t>=p.steps[i].t0)k=i;
  var s=p.steps[k],u=Math.max(0,Math.min(1,(this.t-s.t0)/s.dur));
  this.k=k;h=animLayer(this.d,p,{k:k,u:u});
 }
 this.layer.innerHTML=h;this.onChange(this);
};
Player.prototype.label=function(){
 var n=this.n();
 if(!n)return 'No lines to play';
 if(this.mode==='static')return n+' step'+(n>1?'s':'');
 if(this.mode==='end')return 'Done';
 return 'Step '+(this.k+1)+' of '+n;
};
Player.prototype.playing=function(){return this.mode==='play';};
Player.prototype.play=function(){
 var self=this,p=this.plan;if(!this.n())return;
 if(this.mode==='step')this.t=p.steps[this.k].t0;
 else if(this.mode!=='play')this.t=0;
 this.mode='play';var last=performance.now();
 cancelAnimationFrame(this.raf);
 (function tick(now){
  if(self.mode!=='play')return;
  self.t+=Math.min(.1,(now-last)/1000)*self.speed;last=now;
  if(self.t>=p.total){self.mode='end';self.draw();return;}
  self.draw();self.raf=requestAnimationFrame(tick);
 })(last);
 this.draw();
};
Player.prototype.pause=function(){
 if(this.mode!=='play')return;cancelAnimationFrame(this.raf);
 var p=this.plan,k=0;for(var i=0;i<this.n();i++)if(this.t>=p.steps[i].t0)k=i;
 this.mode='step';this.k=k;this.draw();
};
Player.prototype.toggle=function(){if(this.mode==='play')this.pause();else this.play();};
Player.prototype.fwd=function(){
 cancelAnimationFrame(this.raf);var n=this.n();if(!n)return;
 if(this.mode==='static')this.k=0,this.mode='step';
 else if(this.mode==='end'){this.mode='static';}
 else if(this.k<n-1){this.k++;this.mode='step';}
 else this.mode='end';
 this.draw();
};
Player.prototype.back=function(){
 cancelAnimationFrame(this.raf);var n=this.n();if(!n)return;
 if(this.mode==='end'){this.k=n-1;this.mode='step';}
 else if(this.mode==='static'){this.mode='end';}
 else if(this.k>0){this.k--;this.mode='step';}
 else this.mode='static';
 this.draw();
};
Player.prototype.reset=function(){cancelAnimationFrame(this.raf);this.mode='static';this.k=0;this.t=0;this.draw();};
Player.prototype.stop=function(){cancelAnimationFrame(this.raf);this.mode='static';};
/* only touch the controls when they change, so a tap mid-animation isn't lost */
function setHTML(el,h){if(el&&el._h!==h){el.innerHTML=h;el._h=h;}}
function playCtlHTML(pl,extra){
 var dis=pl.n()?'':' disabled';
 return '<button class="btn" data-pc="back"'+dis+' aria-label="Previous step">&#9664;&#9664;</button>'+
  '<button class="btn acc pcplay" data-pc="toggle"'+dis+'>'+(pl.playing()?'&#10074;&#10074; Pause':pl.mode==='end'?'&#8635; Replay':'&#9654; Play')+'</button>'+
  '<button class="btn" data-pc="fwd"'+dis+' aria-label="Next step">&#9654;&#9654;</button>'+
  '<button class="btn sm'+(pl.speed<1?' on':'')+'" data-pc="slow"'+dis+'>&#189;&#215;</button>'+
  '<span class="pclabel">'+esc(pl.label())+'</span>'+(extra||'');
}
function wirePlayCtl(box,pl,extraHandler){
 box.addEventListener('click',function(e){
  var b=e.target.closest('[data-pc]');if(!b)return;
  var a=b.dataset.pc;
  if(a==='toggle')pl.toggle();else if(a==='fwd')pl.fwd();else if(a==='back')pl.back();
  else if(a==='slow'){pl.speed=pl.speed<1?1:.5;pl.draw();}
  else if(extraHandler)extraHandler(a);
 });
}
/* Mount a self-contained animated diagram (used by rink mode) */
function mountPlayer(el,d){
 var v=viewOf(d),id='vc'+(++clipN);
 el.innerHTML='<div class="pldiag"><svg xmlns="http://www.w3.org/2000/svg" viewBox="'+v.x+' '+v.y+' '+v.w+' '+v.h+'" preserveAspectRatio="xMidYMid meet">'+viewClip(id,v)+'<g clip-path="url(#'+id+')">'+rinkSVG()+'<g class="pllayer"></g></g></svg></div>'+
  (linesOf(d).length?'<div class="plctl"></div>':'');
 var ctl=el.querySelector('.plctl');
 var pl=new Player(d,el.querySelector('.pllayer'),function(p){setHTML(ctl,playCtlHTML(p));});
 if(ctl)wirePlayCtl(ctl,pl);
 return pl;
}
function viewOf(d){return VIEWS[d.rink]||VIEWS.half;}
/* the root <svg> paints outside its viewBox when the box is letterboxed, so clip
   to the chosen view; otherwise "half ice" would show the other half too */
function viewClip(id,v){return '<defs><clipPath id="'+id+'"><rect x="'+v.x+'" y="'+v.y+'" width="'+v.w+'" height="'+v.h+'"/></clipPath></defs>';}
function drillSVG(d,attrs){
 var v=viewOf(d),id='vc'+(++clipN);
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+v.x+' '+v.y+' '+v.w+' '+v.h+'" preserveAspectRatio="xMidYMid meet"'+(attrs||'')+'>'+viewClip(id,v)+'<g clip-path="url(#'+id+')">'+rinkSVG()+drillLayer(d,null)+'</g></svg>';
}

/* ---------- library data ---------- */
function drills(){if(!Array.isArray(S.drills))S.drills=[];return S.drills;}
function live(){return drills().filter(function(d){return !d.deleted;});}
function byId(id){var a=drills();for(var i=0;i<a.length;i++)if(a[i].id===id)return a[i];return null;}
function newDrill(){
 var now=Date.now();
 return {id:nid(),name:'New drill',cat:'Other',tags:[],mins:10,desc:'',pts:'',rink:'half',objs:[],createdAt:now,updatedAt:now};
}
function touch(d){d.updatedAt=d.editedAt=Date.now();save();scheduleSync();}

/* ---------- list view, search & filters (v19.0) ----------
   Filters: text, category, favourites, "not used lately" (from this team's
   practices), where the drill came from (yours or a pack), rink, and sort. */
var Q='',CAT='',F={fav:false,fresh:false,src:'',rink:'',sort:'recent'};
var SOURCES=[{id:'mine',label:'My drills'},{id:'u15',label:'U15 season pack'},{id:'hb',label:'Half-ice library'},{id:'bk',label:'101 book, part 2'}];
var LATELY_DAYS=21;
function srcOf(d){var m=/^(u15|hb|bk)-/.exec(d.id);return m?m[1]:'mine';}
function isoToday(){var d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}
function isoDaysAgo(n){var d=new Date(Date.now()-n*864e5);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);}
/* drillId -> {n: practices it's in, last: latest dated use up to today} for the current team */
function usage(){
 var tm=window.T&&T()?T():null,td=isoToday(),u={};
 (Array.isArray(S.practices)?S.practices:[]).forEach(function(p){
  if(p.deleted||p.tpl||(window.PR?PR.teamOf(p)!==tm:!tm||p.teamId!==tm.id))return;
  var ids={};(p.blocks||[]).forEach(function(b){if(b.drillId)ids[b.drillId]=1;(b.stations||[]).forEach(function(s){if(s.drillId)ids[s.drillId]=1;});});
  Object.keys(ids).forEach(function(id){
   var x=u[id]||(u[id]={n:0,last:''});x.n++;
   if(p.date&&p.date<=td&&p.date>x.last)x.last=p.date;
  });
 });
 return u;
}
function usedLabel(x){
 if(!x||!x.n)return 'Not used yet';
 if(!x.last)return 'Planned';
 var d=new Date(x.last+'T12:00:00');
 return 'Used '+d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
}
function textMatch(d,q){
 if(!q)return true;
 var hay=(d.name+' '+(d.tags||[]).join(' ')+' '+d.desc+' '+d.cat+' '+(d.pts||'')).toLowerCase();
 return q.toLowerCase().split(/\s+/).filter(Boolean).every(function(w){return hay.indexOf(w)>=0;});
}
/* shared by the Drills tab and the practice drill picker */
function filterDrills(o){
 var u=o.u||usage(),since=isoDaysAgo(LATELY_DAYS);
 var arr=live().filter(function(d){
  if(o.cat&&d.cat!==o.cat)return false;
  if(o.fav&&!d.fav)return false;
  if(o.fresh){var x=u[d.id];if(x&&x.last&&x.last>=since)return false;}
  if(o.src&&srcOf(d)!==o.src)return false;
  if(o.rink&&(d.rink||'half')!==o.rink)return false;
  return textMatch(d,o.q);
 });
 var by={
  recent:function(a,b){return (b.editedAt||b.updatedAt)-(a.editedAt||a.updatedAt);},
  az:function(a,b){return a.name.localeCompare(b.name,undefined,{numeric:true});},
  least:function(a,b){var x=u[a.id]||{n:0,last:''},y=u[b.id]||{n:0,last:''};return x.n-y.n||x.last.localeCompare(y.last)||a.name.localeCompare(b.name);},
  short:function(a,b){return (+a.mins||99)-(+b.mins||99)||a.name.localeCompare(b.name);}
 }[o.sort||'recent'];
 arr.sort(by);
 if(o.favFirst)arr.sort(function(a,b){return (b.fav?1:0)-(a.fav?1:0);});   /* stable: keeps the order within each */
 return arr;
}
function star(d){return '<span class="drstar'+(d.fav?' on':'')+'" data-act="drFav" data-id="'+d.id+'" role="button" aria-label="'+(d.fav?'Remove from':'Add to')+' favourites">'+(d.fav?'&#9733;':'&#9734;')+'</span>';}
function curFilter(){return {q:Q,cat:CAT,fav:F.fav,fresh:F.fresh,src:F.src,rink:F.rink,sort:F.sort};}
function clearFilters(){Q='';CAT='';F.fav=F.fresh=false;F.src=F.rink='';}
/* the category row scrolls: keep the selected one on screen */
function showActiveChips(){
 [].forEach.call(document.querySelectorAll('.drcats'),function(c){
  var b=c.querySelector('.btn.on');if(!b)return;
  c.scrollLeft+=b.getBoundingClientRect().left-c.getBoundingClientRect().left-40;
 });
}
function filtersOn(){return !!(Q||CAT||F.fav||F.fresh||F.src||F.rink);}
function listHTML(){
 var u=usage(),arr=filterDrills(Object.assign(curFilter(),{u:u})),all=live().length;
 if(!all)return '<div class="drempty">No drills yet.<br>Tap <b>New drill</b> to draw your first one,<br>or <b>&#9881;&#xFE0E;</b> to add a ready-made drill pack.</div>';
 var h='<div class="drcount">'+(filtersOn()?arr.length+' of '+all+' drills · <button class="linkbtn" data-act="drClearF">Clear filters</button>':all+' drills')+'</div>';
 if(!arr.length)return h+'<div class="drempty">No drills match.'+(F.fav?'<br>Tap the &#9734; on a drill to make it a favourite.':'')+'</div>';
 return h+'<div class="drgrid">'+arr.map(function(d){
  return '<button class="drcard" data-act="drOpen" data-id="'+d.id+'"><span class="thumb">'+drillSVG(d)+star(d)+'</span>'+
   '<span class="info" style="display:block"><span class="nm">'+esc(d.name)+'</span>'+
   '<span class="meta" style="display:block">'+esc(d.cat)+(d.mins?' · '+esc(d.mins)+' min':'')+'</span>'+
   '<span class="meta used" style="display:block">'+usedLabel(u[d.id])+'</span></span></button>';
 }).join('')+'</div>';
}
function selBox(id,cur,opts){
 return '<select class="inp drsel'+(cur?' on':'')+'" id="'+id+'">'+opts.map(function(o){return '<option value="'+esc(o[0])+'"'+(o[0]===cur?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select>';
}
function filterBarHTML(){
 var L=live(),srcs={},rinks={};L.forEach(function(d){srcs[srcOf(d)]=1;rinks[d.rink||'half']=1;});
 var h='<div class="drcats"><button class="btn sm'+(F.fav?' on':'')+'" data-act="drF" data-f="fav">&#9733; Favourites</button>'+
  '<button class="btn sm'+(F.fresh?' on':'')+'" data-act="drF" data-f="fresh">Not used in '+(LATELY_DAYS/7)+' weeks</button></div>';
 h+='<div class="drfilters">';
 if(Object.keys(srcs).length>1)h+=selBox('drSrc',F.src,[['','All sources']].concat(SOURCES.filter(function(s){return srcs[s.id];}).map(function(s){return [s.id,s.label];})));
 if(Object.keys(rinks).length>1)h+=selBox('drRinkF',F.rink,[['','Any rink']].concat(Object.keys(VIEWS).filter(function(k){return rinks[k];}).map(function(k){return [k,VIEWS[k].label];})));
 h+=selBox('drSort',F.sort,[['recent','Recent'],['az','A–Z'],['least','Least used'],['short','Shortest']]);
 return h+'</div>';
}
function refreshList(){var el=document.getElementById('drList');if(el)el.innerHTML=listHTML();}
function renderList(){
 setTimeout(showActiveChips,0);
 var used={};live().forEach(function(d){used[d.cat]=1;});
 var cats=CATS.filter(function(c){return used[c];});
 var h='<div class="drtop"><input class="inp" id="drSearch" type="search" placeholder="Search drills" value="'+esc(Q)+'" autocomplete="off">'+
  '<button class="btn acc" data-act="drNew">&#10133; New drill</button>'+libBtn()+'</div>'+syncHint();
 if(cats.length>1||CAT)h+='<div class="drcats"><button class="btn sm'+(CAT?'':' on')+'" data-act="drCat" data-cat="">All</button>'+
  cats.map(function(c){return '<button class="btn sm'+(CAT===c?' on':'')+'" data-act="drCat" data-cat="'+esc(c)+'">'+esc(c)+'</button>';}).join('')+'</div>';
 if(live().length)h+=filterBarHTML();
 h+='<div id="drList">'+listHTML()+'</div>';
 return h;
}
document.addEventListener('input',function(e){
 if(e.target&&e.target.id==='drSearch'){Q=e.target.value;refreshList();}
});
document.addEventListener('change',function(e){
 var id=e.target&&e.target.id,k={drSrc:'src',drRinkF:'rink',drSort:'sort'}[id];
 if(!k)return;F[k]=e.target.value;e.target.classList.toggle('on',!!e.target.value&&k!=='sort');refreshList();
});

/* ---------- editor ---------- */
var E=null; /* {d, tool, sel, view, base, ptrs, mode, ...} */
function $e(id){return document.getElementById(id);}
function openEditor(d){
 E={d:d,tool:'p1',sel:null,view:null,base:null,ptrs:{},mode:null,undo:[],redo:[]};
 var ed=$e('editor');
 ed.innerHTML='<div class="edbar">'+
  '<button class="btn sm" data-act="drClose">&#8249; Drills</button>'+
  '<button class="title" data-act="drDetails" id="edTitle"></button>'+
  '<button class="btn acc" data-act="drPlay" id="edPlay" style="padding:7px 12px">&#9654; Play</button>'+
  '<button class="btn" data-act="drMenu" style="font-size:18px;padding:6px 14px">&#8943;</button></div>'+
  '<div class="edstage" id="edStage"><svg id="drSvg" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"><defs><clipPath id="edClip"><rect id="edClipR"/></clipPath></defs><g clip-path="url(#edClip)"><g id="drRink"></g><g id="drLayer"></g><g id="drLive"></g></g></svg>'+
  '<button class="btn sm edfit" data-act="drFit" id="edFit" hidden>&#10530; Fit</button>'+
  '<div class="edur"><button data-act="drUndo" id="edUndo"><b>&#8630;</b>Undo</button><button data-act="drRedo" id="edRedo"><b>&#8631;</b>Redo</button></div></div>'+
  '<div class="edsel" id="edSel"></div>'+
  '<div class="edtools" id="edTools"></div>';
 ed.classList.remove('hidden');
 document.body.classList.add('edopen');
 var svg=$e('drSvg');
 svg.addEventListener('pointerdown',onDown);
 svg.addEventListener('pointermove',onMove);
 svg.addEventListener('pointerup',onUp);
 svg.addEventListener('pointercancel',onCancel);
 setRink(d.rink||'half',true);
 wirePlayCtl($e('edSel'),{toggle:function(){if(E.pl)E.pl.toggle();},fwd:function(){if(E.pl)E.pl.fwd();},back:function(){if(E.pl)E.pl.back();},
  draw:function(){if(E.pl)E.pl.draw();},get speed(){return E.pl?E.pl.speed:1;},set speed(v){if(E.pl)E.pl.speed=v;}},function(a){if(a==='done')exitPlay();});
 renderTools();renderTitle();renderLayer();renderSel();
}
function startPlay(){
 if(!linesOf(E.d).length){toast('Draw some lines first');return;}
 E.sel=null;
 $e('editor').classList.add('playing');
 E.pl=new Player(E.d,$e('drLayer'),function(p){
  setHTML($e('edSel'),playCtlHTML(p));
 });
 $e('edPlay').innerHTML='&#9632; Done';
 E.pl.play();
}
function exitPlay(){
 if(!E||!E.pl)return;
 E.pl.stop();E.pl=null;$e('edSel')._h=null;
 $e('editor').classList.remove('playing');
 $e('edPlay').innerHTML='&#9654; Play';
 renderLayer();renderSel();
}
/* lines drawn before v18.5 have no step number: give them their implicit one */
function materializeSteps(d){linesOf(d).forEach(function(l){if(!l.s)l.s=stepOf(d,l);});}
function closeEditor(){
 if(!E)return;
 if(E.pl)E.pl.stop();
 var d=E.d;E=null;
 $e('editor').classList.add('hidden');$e('editor').innerHTML='';
 document.body.classList.remove('edopen');
 if(d&&!d.deleted&&!(d.objs||[]).length&&d.name==='New drill'&&!d.desc){
  /* untouched new drill: drop it rather than litter the library */
  S.drills=drills().filter(function(x){return x.id!==d.id;});save();
 }
 render();
}
function setRink(view,initial){
 E.d.rink=view;
 var v=VIEWS[view]||VIEWS.half;
 E.base={x:v.x,y:v.y,w:v.w,h:v.h};E.view={x:v.x,y:v.y,w:v.w,h:v.h};
 $e('drRink').innerHTML=rinkSVG();
 var cr=$e('edClipR');cr.setAttribute('x',v.x);cr.setAttribute('y',v.y);cr.setAttribute('width',v.w);cr.setAttribute('height',v.h);
 applyView();
 if(!initial)touch(E.d);
}
function applyView(){
 var v=E.view;$e('drSvg').setAttribute('viewBox',v.x+' '+v.y+' '+v.w+' '+v.h);
 $e('edFit').hidden=!(v.w<E.base.w-0.01);
}
function renderTitle(){
 var d=E.d;
 $e('edTitle').innerHTML=esc(d.name)+'<small>'+esc(d.cat)+(d.mins?' · '+esc(d.mins)+' min':'')+' · tap for details</small>';
 $e('edUndo').disabled=!E.undo.length;$e('edRedo').disabled=!E.redo.length;
}
function renderLayer(){$e('drLayer').innerHTML=drillLayer(E.d,E.sel);}
function toolIcon(t){
 if(t.line){
  var l={t:'l',k:t.id,pts:[[1.2,6.5],[6,3],[12.6,3.8]],e:'arrow'};
  return '<svg viewBox="0 0 14 10">'+lineSVG(l,false)+'</svg>';
 }
 if(t.obj){
  var o={t:t.obj.t,c:t.obj.c,x:0,y:0,l:t.obj.t==='sk'?'1':t.obj.t==='text'?'Aa':''};
  return '<svg viewBox="-5.5 -3.8 11 7.6">'+objInner(o)+'</svg>';
 }
 if(t.id==='select')return '<svg viewBox="0 0 24 16"><path d="M9 2v10l2.6-2.4 1.9 4.2 1.8-.8-1.9-4.1 3.5-.2z" fill="#ededed"/></svg>';
 if(t.id==='erase')return '<svg viewBox="0 0 24 16"><path d="M6 11l6-7 6 5-4 5H9z" fill="none" stroke="#ededed" stroke-width="1.4" stroke-linejoin="round"/><path d="M5 14.5h14" stroke="#ededed" stroke-width="1.4"/></svg>';
 return '';
}
function renderTools(){
 $e('edTools').innerHTML=TOOLS.map(function(t){
  if(t.gap)return '<span class="gap"></span>';
  return '<button data-act="drTool" data-tool="'+t.id+'" class="'+(E.tool===t.id?'on':'')+'">'+toolIcon(t)+'<span>'+t.label+'</span></button>';
 }).join('');
}
function selObj(){if(!E||!E.sel)return null;var a=E.d.objs;for(var i=0;i<a.length;i++)if(a[i].id===E.sel)return a[i];return null;}
function renderSel(){
 var o=selObj(),h='';
 if(!o){
  var t=toolById(E.tool);
  h='<span class="hint">'+(t.line?'Drag on the ice to draw a '+t.label.toLowerCase()+' line.':
   t.obj?'Tap the ice to place. Drag an item to move it.':
   t.id==='erase'?'Tap an item or line to delete it.':'Tap an item or line to select it. Drag to move. Two fingers zoom.')+'</span>';
 }else if(o.t==='l'){
  h+='<span class="edstep"><span>Step</span><button data-act="drStep" data-d="-1"'+(stepOf(E.d,o)>1?'':' disabled')+'>&#8722;</button><b>'+stepOf(E.d,o)+'</b><button data-act="drStep" data-d="1">+</button></span><span class="sep"></span>';
  h+=Object.keys(LINE_DEF).map(function(k){return '<button class="btn sm'+(o.k===k?' on':'')+'" data-act="drSetK" data-v="'+k+'">'+LINE_DEF[k].label+'</button>';}).join('');
  h+='<span class="sep"></span>';
  h+=[['arrow','&#10140; Arrow'],['stop','&#8869; Stop'],['none','No end']].map(function(x){return '<button class="btn sm'+((o.e||'arrow')===x[0]?' on':'')+'" data-act="drSetE" data-v="'+x[0]+'">'+x[1]+'</button>';}).join('');
  h+='<span class="sep"></span>';
  var cur=o.c||LINE_DEF[o.k].c;
  h+=LINE_COLORS.map(function(c){return '<button class="sw'+(cur===c?' on':'')+'" style="background:'+c+'" data-act="drSetC" data-v="'+c+'" aria-label="colour"></button>';}).join('');
  h+='<span class="sep"></span><button class="btn sm danger" data-act="drDel">Delete</button>';
 }else{
  if(o.t==='sk'||o.t==='text'||o.t==='goalie'||o.t==='coach')h+='<button class="btn sm" data-act="drLabel">&#9999;&#65039; Label</button>';
  if(o.t==='sk')h+=['b','g','r'].map(function(c){return '<button class="sw'+(o.c===c?' on':'')+'" style="background:'+C.sk[c]+'" data-act="drSetSk" data-v="'+c+'" aria-label="colour"></button>';}).join('');
  if(o.t==='net'||o.t==='text')h+='<button class="btn sm" data-act="drRot">&#8635; Rotate</button>';
  h+='<button class="btn sm" data-act="drDup">Copy</button>';
  h+='<button class="btn sm danger" data-act="drDel">Delete</button>';
 }
 $e('edSel').innerHTML=h;
}
function snap(){return JSON.stringify(E.d.objs);}
function pushUndo(){E.undo.push(snap());if(E.undo.length>60)E.undo.shift();E.redo=[];}
function changed(){touch(E.d);renderLayer();renderSel();renderTitle();}

/* pointer → world */
function toWorld(cx,cy){
 var svg=$e('drSvg'),pt=svg.createSVGPoint();pt.x=cx;pt.y=cy;
 var m=svg.getScreenCTM();if(!m)return [0,0];
 var w=pt.matrixTransform(m.inverse());return [w.x,w.y];
}
function ftPerPx(){
 var r=$e('drSvg').getBoundingClientRect();
 return Math.max(E.view.w/(r.width||1),E.view.h/(r.height||1));
}
function hitObj(w,tolFt){
 var a=E.d.objs;
 for(var i=a.length-1;i>=0;i--){
  var o=a[i];if(o.t==='l')continue;
  if(o.t==='text'){var hw=Math.max(2,String(o.l||'Text').length*.95);if(Math.abs(w[0]-o.x)<hw+tolFt&&Math.abs(w[1]-o.y)<2+tolFt)return o;continue;}
  if(dist(w,[o.x,o.y])<3+tolFt)return o;
 }
 return null;
}
function hitLine(w,tolFt){
 var a=E.d.objs,best=null,bd=1e9;
 for(var i=a.length-1;i>=0;i--){
  var o=a[i];if(o.t!=='l')continue;
  var p=smoothLine(o.pts);
  for(var j=1;j<p.length;j++){var d=segDist(w,p[j-1],p[j]);if(d<bd){bd=d;best=o;}}
 }
 return bd<1.4+tolFt?best:null;
}
function hitAny(w){var tol=ftPerPx()*14;return hitObj(w,tol)||hitLine(w,tol);}
function nextLabel(c){
 var mx=0;E.d.objs.forEach(function(o){if(o.t==='sk'&&o.c===c){var n=parseInt(o.l,10);if(n>mx)mx=n;}});
 return String(mx+1);
}
function ptrList(){return Object.keys(E.ptrs).map(function(k){return E.ptrs[k];});}
function onDown(e){
 if(!E)return;
 e.preventDefault();
 if(E.pl){E.pl.toggle();return;}
 try{e.currentTarget.setPointerCapture(e.pointerId);}catch(err){}
 E.ptrs[e.pointerId]={x:e.clientX,y:e.clientY};
 var n=ptrList().length;
 if(n===2){startPinch();return;}
 if(n>2)return;
 var w=toWorld(e.clientX,e.clientY),t=toolById(E.tool);
 E.prevSel=E.sel;
 E.down={x:e.clientX,y:e.clientY,w:w,moved:false};
 if(t.line){E.mode='draw';E.stroke=[w];return;}
 if(t.id==='erase'){
  var h=hitAny(w);
  if(h){pushUndo();E.d.objs=E.d.objs.filter(function(o){return o.id!==h.id;});E.sel=null;changed();}
  E.mode=null;return;
 }
 var hit=t.id==='select'?hitAny(w):hitObj(w,ftPerPx()*14);
 if(hit){
  E.sel=hit.id;E.mode='move';E.moveOrig=JSON.parse(JSON.stringify(hit));E.moveUndo=false;
  renderLayer();renderSel();return;
 }
 if(t.id==='select'){if(E.sel){E.sel=null;renderLayer();renderSel();}E.mode='pan';E.panView={x:E.view.x,y:E.view.y};return;}
 E.mode='place';
}
function onMove(e){
 if(!E||!E.ptrs[e.pointerId])return;
 e.preventDefault();
 E.ptrs[e.pointerId]={x:e.clientX,y:e.clientY};
 if(E.mode==='pinch'){updatePinch();return;}
 if(!E.down)return;
 if(Math.abs(e.clientX-E.down.x)>6||Math.abs(e.clientY-E.down.y)>6)E.down.moved=true;
 var w=toWorld(e.clientX,e.clientY);
 if(E.mode==='draw'){
  if(dist(w,E.stroke[E.stroke.length-1])>.5){
   E.stroke.push(w);
   $e('drLive').innerHTML=E.stroke.length>1?lineSVG({t:'l',k:E.tool,pts:E.stroke,e:'arrow'},false):'';
  }
 }else if(E.mode==='move'&&E.down.moved){
  var o=selObj();if(!o)return;
  if(!E.moveUndo){E.undo.push(JSON.stringify(E.d.objs.map(function(x){return x.id===o.id?E.moveOrig:x;})));E.redo=[];E.moveUndo=true;}
  var dx=w[0]-E.down.w[0],dy=w[1]-E.down.w[1];
  if(o.t==='l')o.pts=E.moveOrig.pts.map(function(p){return [r2(p[0]+dx),r2(p[1]+dy)];});
  else{o.x=r2(E.moveOrig.x+dx);o.y=r2(E.moveOrig.y+dy);}
  renderLayer();
 }else if(E.mode==='pan'&&E.down.moved){
  var k=ftPerPx();
  E.view.x=E.panView.x-(e.clientX-E.down.x)*k;E.view.y=E.panView.y-(e.clientY-E.down.y)*k;
  clampView();applyView();
 }
}
function onUp(e){
 if(!E||!E.ptrs[e.pointerId])return;
 delete E.ptrs[e.pointerId];
 if(E.mode==='pinch'){if(!ptrList().length)E.mode=null;return;}
 var mode=E.mode;E.mode=null;
 if(mode==='draw'){
  $e('drLive').innerHTML='';
  var raw=E.stroke;E.stroke=null;
  if(raw&&raw.length>1&&polyLen(raw)>=2.5){
   pushUndo();
   var pts=rdp(chaikin(raw,1),.3).map(function(p){return [r2(p[0]),r2(p[1])];});
   materializeSteps(E.d);
   var l={id:nid(),t:'l',k:E.tool,pts:pts,e:'arrow',s:maxStep(E.d)+1};
   E.d.objs.push(l);E.sel=l.id;changed();
  }
 }else if(mode==='place'&&!E.down.moved){
  var t=toolById(E.tool),w=E.down.w;
  var o={id:nid(),t:t.obj.t,x:r2(w[0]),y:r2(w[1])};
  if(o.t==='sk'){o.c=t.obj.c;o.l=nextLabel(o.c);}
  if(o.t==='text'){var s=prompt('Text');if(!s||!s.trim()){E.down=null;return;}o.l=s.trim().slice(0,40);}
  pushUndo();E.d.objs.push(o);E.sel=null;changed();
 }else if(mode==='move'){
  if(E.moveUndo)changed();
 }
 E.down=null;
}
function onCancel(e){
 if(!E)return;
 delete E.ptrs[e.pointerId];
 if(E.mode==='draw'){$e('drLive').innerHTML='';E.stroke=null;}
 if(E.mode==='move'&&E.moveUndo)changed();
 if(!ptrList().length)E.mode=null;
 E.down=null;
}
function startPinch(){
 if(E.mode==='draw'){$e('drLive').innerHTML='';E.stroke=null;}
 if(E.mode==='move'&&E.moveUndo)changed();
 /* a pinch that began with a finger on an item shouldn't leave it selected */
 if((E.mode==='move'&&!E.moveUndo)||E.mode==='pan'){E.sel=E.prevSel;renderLayer();renderSel();}
 var p=ptrList();
 E.mode='pinch';E.down=null;
 E.pinch={d0:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)||1,
  wm:toWorld((p[0].x+p[1].x)/2,(p[0].y+p[1].y)/2),v0:{x:E.view.x,y:E.view.y,w:E.view.w,h:E.view.h}};
}
function updatePinch(){
 var p=ptrList();if(p.length<2)return;
 var P=E.pinch,d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)||1;
 var w=Math.max(E.base.w/5,Math.min(E.base.w,P.v0.w*P.d0/d));
 E.view.w=w;E.view.h=w*E.base.h/E.base.w;
 applyView();
 var now=toWorld((p[0].x+p[1].x)/2,(p[0].y+p[1].y)/2);
 E.view.x+=P.wm[0]-now[0];E.view.y+=P.wm[1]-now[1];
 clampView();applyView();
}
function clampView(){
 var b=E.base,v=E.view;
 v.x=Math.max(b.x,Math.min(b.x+b.w-v.w,v.x));
 v.y=Math.max(b.y,Math.min(b.y+b.h-v.h,v.y));
}

/* ---------- modals ---------- */
function detailsModal(){
 var d=E.d;
 openModal('<h3>&#128221; Drill details</h3>'+
  '<label class="fl">Name</label><div class="frow"><input class="inp" id="dName" value="'+esc(d.name)+'" style="flex:1"></div>'+
  '<div class="frow"><div style="flex:2"><label class="fl">Category</label><select class="inp" id="dCat" style="width:100%">'+
  CATS.map(function(c){return '<option'+(d.cat===c?' selected':'')+'>'+esc(c)+'</option>';}).join('')+'</select></div>'+
  '<div style="flex:1"><label class="fl">Minutes</label><input class="inp" id="dMins" inputmode="numeric" value="'+esc(d.mins||'')+'" style="width:100%"></div></div>'+
  '<label class="fl">Tags (comma separated)</label><div class="frow"><input class="inp" id="dTags" value="'+esc((d.tags||[]).join(', '))+'" placeholder="U15, half ice, 2-on-1" style="flex:1"></div>'+
  '<label class="fl">Description</label><div class="frow"><textarea class="inp" id="dDesc" style="flex:1;min-height:80px;resize:vertical">'+esc(d.desc||'')+'</textarea></div>'+
  '<label class="fl">Coaching points</label><div class="frow"><textarea class="inp" id="dPts" style="flex:1;min-height:70px;resize:vertical" placeholder="One per line">'+esc(d.pts||'')+'</textarea></div>'+
  '<div class="frow" style="margin-top:10px"><button class="btn acc" data-act="drSaveDetails" style="flex:1">Save</button><button class="btn" data-act="closeModal" style="flex:1">Cancel</button></div>');
}
function menuModal(){
 var d=E.d;
 openModal('<h3>&#8943; Drill</h3>'+
  '<label class="fl">Rink</label><div class="seg" style="margin-bottom:12px">'+
  Object.keys(VIEWS).map(function(k){return '<button class="btn sm'+(d.rink===k?' on':'')+'" data-act="drRink" data-v="'+k+'">'+VIEWS[k].label+'</button>';}).join('')+'</div>'+
  '<div class="frow" style="flex-direction:column">'+
  '<button class="btn acc" data-act="drShare" style="width:100%">&#128247; Share / save as image</button>'+
  (linesOf(d).length?'<button class="btn acc" data-act="drVideo" style="width:100%">&#127916; Share as video</button>':'')+
  '<button class="btn" data-act="drDetailsFromMenu" style="width:100%">&#128221; Details</button>'+
  '<button class="btn" data-act="drDupDrill" style="width:100%">&#128203; Duplicate drill</button>'+
  '<button class="btn" data-act="drClearAll" style="width:100%">Clear drawing</button>'+
  '<button class="btn danger" data-act="drDelDrill" style="width:100%">&#128465;&#65039; Delete drill</button></div>'+
  '<div class="frow" style="margin-top:6px"><button class="btn" data-act="closeModal">Close</button></div>');
}

/* ---------- share as image ---------- */
function shareDrill(d){
 var W=1000,pad=36,v=viewOf(d),drawW=W-pad*2,drawH=drawW*v.h/v.w;
 if(drawH>1300){drawH=1300;drawW=drawH*v.w/v.h;}
 var mctx=document.createElement('canvas').getContext('2d');
 var F_T='700 34px -apple-system,Helvetica,Arial,sans-serif',F_M='500 18px -apple-system,Helvetica,Arial,sans-serif',F_B='400 21px -apple-system,Helvetica,Arial,sans-serif';
 var desc=d.desc?wrapLines(mctx,d.desc,F_B,W-pad*2):[];
 var pts=(d.pts||'').split('\n').map(function(s){return s.trim();}).filter(Boolean);
 var ptLines=[];pts.forEach(function(p){wrapLines(mctx,'• '+p,F_B,W-pad*2).forEach(function(x){ptLines.push(x);});});
 var H=pad+44+30+16+drawH+20+(desc.length?desc.length*30+14:0)+(ptLines.length?ptLines.length*30+10:0)+pad;
 var svg=drillSVG(d,' width="'+Math.round(drawW*2)+'" height="'+Math.round(drawH*2)+'"');
 var img=new Image();
 img.onload=function(){
  var cv=document.createElement('canvas');cv.width=W;cv.height=Math.ceil(H);
  var ctx=cv.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,cv.height);
  var y=pad;
  ctx.fillStyle='#20262e';ctx.font=F_T;ctx.fillText(d.name,pad,y+32);y+=44;
  ctx.fillStyle='#5a6470';ctx.font=F_M;ctx.fillText(d.cat+(d.mins?' · '+d.mins+' min':'')+((d.tags||[]).length?' · '+d.tags.join(', '):''),pad,y+20);y+=30+16;
  ctx.drawImage(img,(W-drawW)/2,y,drawW,drawH);y+=drawH+20;
  ctx.fillStyle='#20262e';ctx.font=F_B;
  desc.forEach(function(l){ctx.fillText(l,pad,y+22);y+=30;});if(desc.length)y+=14;
  ptLines.forEach(function(l){ctx.fillText(l,pad,y+22);y+=30;});
  cv.toBlob(function(blob){
   if(!blob){toast('Could not render image');return;}
   var fname='drill-'+(d.name||'drill').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.png';
   var file=new File([blob],fname,{type:'image/png'});
   if(navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:d.name}).catch(function(){});return;}
   var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fname;
   document.body.appendChild(a);a.click();setTimeout(function(){a.remove();URL.revokeObjectURL(url);},150);
   toast('Image saved');
  },'image/png');
 };
 img.onerror=function(){toast('Could not render image');};
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}

/* ---------- share as video (v19.0) ----------
   Plays the drill's steps onto a canvas and records it with MediaRecorder
   (MP4 on iPhone, MP4 or WebM elsewhere). Recording runs in real time, so the
   app shows the video being made; the share sheet needs a fresh tap after. */
var VID=null; /* {cancel, url, file} */
function vidSupported(){return !!(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream);}
function vidMime(){
 var c=['video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9','video/webm'];
 for(var i=0;i<c.length;i++)if(!MediaRecorder.isTypeSupported||MediaRecorder.isTypeSupported(c[i]))return c[i];
 return '';
}
function svgImg(svg){
 return new Promise(function(ok){var im=new Image();im.onload=function(){ok(im);};im.onerror=function(){ok(null);};
  im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);});
}
function frameSVG(d,inner,w,h){
 var v=viewOf(d),id='vc'+(++clipN);
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+v.x+' '+v.y+' '+v.w+' '+v.h+'" preserveAspectRatio="xMidYMid meet">'+viewClip(id,v)+'<g clip-path="url(#'+id+')">'+inner+'</g></svg>';
}
/* what the video shows at time t (seconds): the whole drill, then each step, then a hold on the end */
var V_INTRO=1.6,V_OUTRO=2,V_SPEED=0.85;
function vidFrame(d,plan,t){
 var n=plan.steps.length;
 if(t<V_INTRO)return {h:drillLayer(d,null),label:n+' step'+(n>1?'s':'')};
 var at=(t-V_INTRO)*V_SPEED;
 if(at>=plan.total)return {h:animLayer(d,plan,{k:n,u:0}),label:'Done'};
 var k=0;for(var i=0;i<n;i++)if(at>=plan.steps[i].t0)k=i;
 var s=plan.steps[k];
 return {h:animLayer(d,plan,{k:k,u:Math.max(0,Math.min(1,(at-s.t0)/s.dur))}),label:'Step '+(k+1)+' of '+n};
}
function vidLength(plan){return V_INTRO+plan.total/V_SPEED+V_OUTRO;}
function makeVideo(d){
 if(!linesOf(d).length){toast('Draw some lines first: the video plays them step by step');return;}
 if(!vidSupported()){toast('This browser can\'t make videos. Try Share as image instead.');return;}
 var plan=buildPlan(d),v=viewOf(d),W=720,dh=Math.round(W*v.h/v.w/2)*2,HD=76,H=dh+HD,len=vidLength(plan);
 openModal('<h3>&#127916; Drill video</h3><div class="hint" id="vidMsg" style="margin:0 2px 8px">Making the video… keep the app open.</div>'+
  '<div class="vidbox" id="vidBox"></div><div class="prbar" style="margin:8px 0"><div class="prbarfill" id="vidBar" style="width:0%"></div></div>'+
  '<div class="frow" id="vidBtns"><button class="btn" data-act="drVidCancel" style="flex:1">Cancel</button></div>');
 var cv=document.createElement('canvas');cv.width=W;cv.height=H;$e('vidBox').appendChild(cv);
 var ctx=cv.getContext('2d'),FONT='-apple-system,Helvetica,Arial,sans-serif',name=d.name||'Drill';
 ctx.font='700 30px '+FONT;while(ctx.measureText(name).width>W-210&&name.length>4)name=name.slice(0,-2);if(name!==(d.name||'Drill'))name=name.replace(/\s*$/,'')+'…';
 function paint(bg,fg,label){
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#20262e';ctx.font='700 30px '+FONT;ctx.fillText(name,22,47);
  ctx.font='600 22px '+FONT;ctx.fillStyle='#c93434';var lw=ctx.measureText(label).width;ctx.fillText(label,W-22-lw,46);
  if(bg)ctx.drawImage(bg,0,HD,W,dh);if(fg)ctx.drawImage(fg,0,HD,W,dh);
 }
 var job=VID={cancel:false,url:null,file:null};
 svgImg(frameSVG(d,rinkSVG(),W,dh)).then(function(bg){
  if(!bg)throw new Error('render');
  return svgImg(frameSVG(d,drillLayer(d,null),W,dh)).then(function(first){paint(bg,first,'');return bg;});
 }).then(function(bg){
  var mime=vidMime(),stream=cv.captureStream(30),chunks=[];
  var rec=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:2500000}:{videoBitsPerSecond:2500000});
  rec.ondataavailable=function(e){if(e.data&&e.data.size)chunks.push(e.data);};
  var done=new Promise(function(ok){rec.onstop=ok;});
  rec.start(500);
  var t0=performance.now();
  return new Promise(function(ok){
   (function loop(){
    if(!$e('vidBox'))job.cancel=true;   /* dialog closed some other way */
    if(job.cancel){ok();return;}
    var t=(performance.now()-t0)/1000;
    var bar=$e('vidBar');if(bar)bar.style.width=Math.min(100,t/len*100)+'%';
    if(t>=len){ok();return;}
    var f=vidFrame(d,plan,t);
    svgImg(frameSVG(d,f.h,W,dh)).then(function(fg){paint(bg,fg,f.label);requestAnimationFrame(loop);});
   })();
  }).then(function(){rec.stop();stream.getTracks().forEach(function(x){x.stop();});return done;})
   .then(function(){
    if(job.cancel||VID!==job)return;
    var type=(rec.mimeType||mime||'video/webm').split(';')[0],ext=type.indexOf('mp4')>=0?'mp4':'webm';
    var blob=new Blob(chunks,{type:type});
    job.file=new File([blob],'drill-'+(d.name||'drill').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.'+ext,{type:type});
    job.url=URL.createObjectURL(blob);
    $e('vidBox').innerHTML='<video src="'+job.url+'" playsinline muted autoplay loop controls></video>';
    $e('vidBox').firstChild.onerror=function(){var b=$e('vidBox');if(b)b.innerHTML='<div class="hint" style="padding:30px 14px;text-align:center">The preview can\'t play in this browser, but the video is ready to share.</div>';};
    $e('vidMsg').textContent='Ready: '+Math.round(len)+' seconds, '+(blob.size/1048576).toFixed(1)+' MB.';
    var b=$e('vidBar');if(b)b.parentNode.style.display='none';
    $e('vidBtns').innerHTML='<button class="btn acc" data-act="drVidShare" style="flex:1">&#128228; Share video</button><button class="btn" data-act="drVidClose" style="flex:1">Close</button>';
   });
 }).catch(function(){if(VID===job){closeVideo();toast('Could not make the video');}});
}
function closeVideo(){if(VID){VID.cancel=true;if(VID.url)URL.revokeObjectURL(VID.url);}VID=null;closeModal();}
function shareVideo(){
 if(!VID||!VID.file)return;var f=VID.file;
 if(navigator.canShare&&navigator.canShare({files:[f]})){navigator.share({files:[f],title:f.name}).catch(function(){});return;}
 var a=document.createElement('a');a.href=VID.url;a.download=f.name;document.body.appendChild(a);a.click();setTimeout(function(){a.remove();},300);
 toast('Video saved');
}

/* ---------- library sync (own code, merged per drill) ---------- */
var syncing=false,syncT=null;
function lib(){if(!S.drillLib)S.drillLib={code:null,version:0,lastSynced:0};return S.drillLib;}
function url(code){return './api/drills/'+encodeURIComponent(code);}
function scheduleSync(){if(!lib().code)return;clearTimeout(syncT);syncT=setTimeout(function(){sync(false);},4000);}
/* newest edit of each drill wins; deletions are kept as small tombstones */
/* drills and practice plans travel together under the library code (v18.4+) */
/* Favourites merge on their own time (favAt, v19.3), so a newer copy of a drill
   from another device can't drop a star, and starring can't undo an edit.
   Stars from before v19.3 have no time and count as older than any tap. */
var keptFav=false;   /* a star here was newer than the copy we received: send it back */
function favTime(d){return d.favAt||(d.fav?1:0);}
function mergeFav(to,from){
 if(to.deleted||from.deleted||favTime(from)<=favTime(to))return false;
 var ch=!!to.fav!==!!from.fav;to.fav=!!from.fav;to.favAt=favTime(from);return ch;
}
function mergeList(key,remote){
 var local=Array.isArray(S[key])?S[key]:[],map={},changedLocal=false;
 local.forEach(function(d){map[d.id]=d;});
 (remote||[]).forEach(function(r){
  var l=map[r.id];
  if(!l||r.updatedAt>l.updatedAt){if(l&&mergeFav(r,l))keptFav=true;map[r.id]=r;changedLocal=true;}
  else if(mergeFav(l,r))changedLocal=true;
 });
 S[key]=Object.keys(map).map(function(k){return map[k];});
 return changedLocal;
}
function merge(data){
 data=data||{};
 var a=mergeList('drills',data.drills),b=mergeList('practices',data.practices);
 if(b&&window.PR)PR.onRemoteChange();
 return a||b;
}
function payload(){return {drills:drills(),practices:Array.isArray(S.practices)?S.practices:[]};}
/* auto-sync (v18.9): only write when this device has unsent changes
   (L.sig = fingerprint of the library as last sent/received); otherwise just
   check for newer data from the other device. */
function libSig(){var s=JSON.stringify(payload()),h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return h;}
function pull(){
 var L=lib();syncing=true;
 fetch(url(L.code),{cache:'no-store'}).then(function(r){return r.json().then(function(j){return {status:r.status,body:j};});})
  .then(function(res){
   if(res.status!==200||!res.body.exists||res.body.version<=(L.version||0))return;
   if(E||(window.PR&&PR.busy()))return;   /* not while editing; next check picks it up */
   var clean=libSig()===L.sig;
   keptFav=false;var ch=merge(res.body.data);if(keptFav)clean=false;
   L.version=res.body.version;L.lastSynced=res.body.updatedAt;
   if(clean)L.sig=libSig();
   syncing=false;save();
   if(ch){refreshIfList();toast('Drills updated from your other device');}
   if(!clean)sync(false);
  })
  .catch(function(){})
  .then(function(){syncing=false;});
}
function sync(manual,retry){
 var L=lib();
 if(!L.code||syncing)return;
 if(window.PR&&PR.stampTeams())save();
 if(!manual&&!retry&&libSig()===L.sig){pull();return;}
 syncing=true;
 var data=payload(),sig=libSig();
 fetch(url(L.code),{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({baseVersion:L.version||0,data:data})})
  .then(function(r){return r.json().then(function(j){return {status:r.status,body:j};});})
  .then(function(res){
   syncing=false;
   if(res.status===200){
    L.version=res.body.version;L.lastSynced=res.body.updatedAt;L.sig=sig;save();refreshLib();
    if(manual)toast('Drills synced');
    refreshIfList();
   }else if(res.status===409){
    var ch=merge(res.body.data);
    L.version=res.body.version;save();
    if(ch){refreshIfList();if(E&&!byId(E.d.id))closeEditor();}
    if(!retry)sync(manual,true);
   }else if(manual)toast('Sync failed');
  })
  .catch(function(){syncing=false;if(manual)toast('Sync failed — offline?');});
}
function refreshIfList(){if(typeof tab!=='undefined'&&(tab==='drills'||tab==='practice')&&!E&&!(window.PR&&PR.busy()))render();}
/* ---------- drill packs (v18.6) ----------
   A pack is a script that sets window.DRILL_PACKS[id] = {name, drills, practices}.
   Adding a pack skips anything already in the library, so tapping it again only
   brings back items that were deleted. Practices go to the selected team. */
var PACKS=[{id:'u15',file:'pack-u15.js',name:'U15 half-ice season',blurb:'14 station drills from your Weeks 1–4 and 9–11 plans, with coaching points and steps that play, plus the 7 weekly 55-minute practices.'},
 {id:'hb',file:'pack-library.js',name:'Half-ice drill library',blurb:'23 more half-ice drills: 1-on-1s and 2-on-1s, breakouts, passing, shooting, races and warm-ups, redrawn from the 101 Half-Ice Drills book and your 55-minute U15 plan. Drills only.'},
 {id:'bk',file:'pack-book.js',name:'101 Half-Ice Drills, part 2',blurb:'83 more drills, the rest of the 101 Half-Ice Drills book, redrawn: races, 1-on-1s, 2-on-1s and 3-on-1s, cycling and passing patterns, shooting series, skating, stickhandling and half-ice games. Drills only.'}];
function packHas(pk){
 return (S.drills||[]).filter(function(d){return !d.deleted&&d.id.indexOf(pk.id+'-')===0;}).length;
}
function packCard(){
 return PACKS.map(function(pk){
  var n=packHas(pk);
  return '<div class="card" style="margin-top:14px"><h3>&#128230; '+esc(pk.name)+'</h3>'+
   '<p class="hint" style="margin:0 0 10px">'+esc(pk.blurb)+(n?' <b style="color:var(--txt)">'+n+' of these drills are in your library.</b>':'')+'</p>'+
   '<button class="btn'+(n?'':' acc')+'" data-act="drPack" data-id="'+pk.id+'" style="width:100%">'+(n?'Add missing items':pk.id==='u15'?'Add to my drills &amp; practices':'Add to my drills')+'</button></div>';
 }).join('');
}
function loadPack(pk,cb){
 if(window.DRILL_PACKS&&window.DRILL_PACKS[pk.id])return cb(window.DRILL_PACKS[pk.id]);
 var s=document.createElement('script');s.src=pk.file;
 s.onload=function(){cb(window.DRILL_PACKS&&window.DRILL_PACKS[pk.id]);};
 s.onerror=function(){cb(null);};
 document.head.appendChild(s);
}
function addPack(pack,team){
 var now=Date.now(),nd=0,np=0;
 S.drills=S.drills||[];S.practices=S.practices||[];
 function put(list,item){
  var i=list.findIndex(function(x){return x.id===item.id;});
  if(i>=0&&!list[i].deleted)return false;
  item.createdAt=item.updatedAt=now;
  if(i>=0)list[i]=item;else list.push(item);
  return true;
 }
 pack.drills.forEach(function(d){if(put(S.drills,JSON.parse(JSON.stringify(d))))nd++;});
 if(team)pack.practices.forEach(function(p){
  var c=JSON.parse(JSON.stringify(p));c.id=p.key+'-'+team.id;delete c.key;
  c.teamId=team.id;c.teamName=team.name;if(team.syncCode)c.teamCode=team.syncCode;c.date='';c.time='';
  /* already here from another device? */
  if(window.PR&&S.practices.some(function(x){return !x.deleted&&PR.packKey(x)===p.key&&PR.teamOf(x)===team;}))return;
  if(put(S.practices,c))np++;
 });
 return {drills:nd,practices:np};
}
function libSyncCard(){
 var L=lib();
 if(!L.code)return '<div class="card" style="margin-top:14px"><h3>&#128225; Drill &amp; practice sync</h3>'+
  '<p class="hint" style="margin:0 0 10px">Keep your drills and practice plans on more than one device (iPhone and iPad). This uses its own code, separate from team sync, and doesn\'t share your lineups.</p>'+
  '<div class="frow"><button class="btn acc" data-act="drSyncStart" style="flex:1">Start syncing</button><button class="btn" data-act="drSyncJoin" style="flex:1">Join with a code</button></div></div>';
 return '<div class="card" style="margin-top:14px"><h3>&#128225; Drill &amp; practice sync</h3>'+
  '<p class="hint" style="margin:0 0 6px">Library code: <b style="color:var(--txt);letter-spacing:.08em;font-size:16px">'+esc(L.code)+'</b></p>'+
  '<p class="hint" style="margin:0 0 10px">Auto-sync is on: changes go out a few seconds after you make them, and your other device picks them up within about a minute while it\'s open. Last synced: '+(L.lastSynced?new Date(L.lastSynced).toLocaleString():'never')+'</p>'+
  '<div class="frow"><button class="btn acc" data-act="drSyncNow" style="flex:1">&#128260; Sync now</button><button class="btn danger" data-act="drSyncStop">Stop</button></div></div>';
}
/* ---------- library panel (v19.1) ----------
   Drill packs and drill sync live behind a gear button on the Drills and
   Practice tabs instead of under the lists. A one-line hint appears in the
   lists only when sync is set up but hasn't worked for a couple of days. */
function libBtn(){return '<button class="btn drgear" data-act="drLib" aria-label="Drill packs and sync" title="Drill packs and sync">&#9881;&#xFE0E;</button>';}
var STALE_MS=2*864e5;
function syncHint(){
 var L=lib();if(!L.code||!L.lastSynced||Date.now()-L.lastSynced<STALE_MS)return '';
 var days=Math.floor((Date.now()-L.lastSynced)/864e5);
 return '<button class="drhint" data-act="drLib">&#9888;&#xFE0E; Drill sync last worked '+days+' day'+(days===1?'':'s')+' ago. Tap to check.</button>';
}
function libPanelHTML(){
 return libSyncCard().replace('margin-top:14px','margin-top:0')+
  '<div class="h2" style="margin:16px 2px 4px">Drill packs</div>'+packCard();
}
function libraryModal(){
 openModal('<div class="frow" style="align-items:center;margin:0 0 10px"><h3 style="margin:0;flex:1">&#9881;&#xFE0E; Drill library</h3><button class="btn sm" data-act="closeModal">Done</button></div>'+
  '<div id="libPanel">'+libPanelHTML()+'</div>');
}
/* keep the panel current after a pack is added or sync changes */
function refreshLib(){var el=document.getElementById('libPanel');if(el)el.innerHTML=libPanelHTML();}
function rr(){render();refreshLib();}
function syncStart(){
 toast('Setting up drill sync…');
 (function tryCode(n){
  if(n>5){toast('Could not set up sync — try again');return;}
  var code=genCode();
  fetch(url(code)).then(function(r){
   if(r.status===404){var L=lib();L.code=code;L.version=0;save();rr();sync(true);}
   else tryCode(n+1);
  }).catch(function(){toast('Could not reach sync server');});
 })(0);
}
function syncJoin(){
 var code=prompt('Enter your drill library code:');
 if(!code||!code.trim())return;
 code=code.trim().toLowerCase();
 fetch(url(code)).then(function(r){return r.json().then(function(j){return {status:r.status,body:j};});})
  .then(function(res){
   if(res.status!==200||!res.body.exists){toast('No drill library found for that code');return;}
   merge(res.body.data);
   var L=lib();L.code=code;L.version=res.body.version;L.lastSynced=res.body.updatedAt;save();rr();
   sync(false);toast('Joined drill sync');
  }).catch(function(){toast('Could not reach sync server');});
}

/* ---------- actions (called from the main click handler) ---------- */
function handleAct(act,el){
 if(act.indexOf('dr')!==0)return false;
 var o,d;
 if(E&&E.pl&&['drMenu','drShare','drVideo','drVidShare','drVidCancel','drVidClose','drDetails','drDetailsFromMenu','drSaveDetails','drPlay'].indexOf(act)<0)exitPlay();
 switch(act){
  case 'drNew':d=newDrill();drills().push(d);save();openEditor(d);break;
  case 'drOpen':d=byId(el.dataset.id);if(d)openEditor(d);break;
  case 'drCat':CAT=el.dataset.cat||'';render();break;
  case 'drLib':libraryModal();break;
  case 'drF':
   var on=!F[el.dataset.f];
   if(el.dataset.f==='fav'&&on)clearFilters();   /* show every favourite; narrow down from there */
   F[el.dataset.f]=on;render();break;
  case 'drClearF':clearFilters();render();break;
  case 'drFav':
   d=byId(el.dataset.id);if(!d)break;
   d.fav=!d.fav;d.favAt=Date.now();save();scheduleSync();   /* not an edit: updatedAt stays, so "Recent" order does too */
   if(el.closest('#drList'))refreshList();else el.outerHTML=star(d);
   break;
  case 'drClose':closeEditor();break;
  case 'drTool':E.tool=el.dataset.tool;E.sel=null;renderTools();renderLayer();renderSel();break;
  case 'drUndo':if(E.undo.length){E.redo.push(snap());E.d.objs=JSON.parse(E.undo.pop());E.sel=null;changed();}break;
  case 'drRedo':if(E.redo.length){E.undo.push(snap());E.d.objs=JSON.parse(E.redo.pop());E.sel=null;changed();}break;
  case 'drFit':E.view={x:E.base.x,y:E.base.y,w:E.base.w,h:E.base.h};applyView();break;
  case 'drDetails':case 'drDetailsFromMenu':detailsModal();break;
  case 'drMenu':menuModal();break;
  case 'drPack':
   var pk=PACKS.filter(function(x){return x.id===el.dataset.id;})[0];if(!pk)break;
   el.disabled=true;el.textContent='Adding…';
   loadPack(pk,function(pack){
    if(!pack){toast('Couldn\'t load the pack. Check your connection and try again.');el.disabled=false;el.textContent='Try again';return;}
    var t=window.T?T():null,r=addPack(pack,t);
    save();scheduleSync();if(window.render)rr();
    toast(r.drills||r.practices?'Added '+r.drills+' drill'+(r.drills===1?'':'s')+(pack.practices.length?' and '+r.practices+' practice'+(r.practices===1?'':'s')+(t&&r.practices?' for '+t.name:''):''):'Everything in this pack is already here');
   });
   break;
  case 'drPlay':if(E.pl)exitPlay();else startPlay();break;
  case 'drStep':
   o=selObj();if(!o||o.t!=='l')break;
   pushUndo();materializeSteps(E.d);o.s=Math.max(1,o.s+(+el.dataset.d));changed();break;
  case 'drSaveDetails':
   d=E.d;d.name=$e('dName').value.trim()||'Untitled drill';d.cat=$e('dCat').value;
   d.mins=parseInt($e('dMins').value,10)||0;
   d.tags=$e('dTags').value.split(',').map(function(s){return s.trim();}).filter(Boolean);
   d.desc=$e('dDesc').value.trim();d.pts=$e('dPts').value.trim();
   touch(d);closeModal();renderTitle();break;
  case 'drRink':setRink(el.dataset.v);renderLayer();closeModal();break;
  case 'drShare':closeModal();shareDrill(E.d);break;
  case 'drVideo':closeModal();makeVideo(E.d);break;
  case 'drVidShare':shareVideo();break;
  case 'drVidCancel':case 'drVidClose':closeVideo();break;
  case 'drDupDrill':
   d=JSON.parse(JSON.stringify(E.d));d.id=nid();d.name=E.d.name+' (copy)';d.createdAt=d.updatedAt=Date.now();
   drills().push(d);save();scheduleSync();closeModal();E=null;openEditor(d);toast('Duplicated');break;
  case 'drClearAll':
   closeModal();if(!E.d.objs.length)break;
   if(!confirm('Clear everything drawn on this drill? You can undo this.'))break;
   pushUndo();E.d.objs=[];E.sel=null;changed();break;
  case 'drDelDrill':
   closeModal();
   if(!confirm('Delete "'+E.d.name+'"? This can\'t be undone.'))break;
   d=E.d;var now=Date.now();
   S.drills=drills().map(function(x){return x.id===d.id?{id:d.id,deleted:true,updatedAt:now}:x;});
   save();scheduleSync();E=null;
   $e('editor').classList.add('hidden');$e('editor').innerHTML='';document.body.classList.remove('edopen');
   render();toast('Drill deleted');break;
  case 'drSetK':o=selObj();if(o){pushUndo();o.k=el.dataset.v;delete o.c;changed();}break;
  case 'drSetE':o=selObj();if(o){pushUndo();o.e=el.dataset.v;changed();}break;
  case 'drSetC':o=selObj();if(o){pushUndo();o.c=el.dataset.v;changed();}break;
  case 'drSetSk':o=selObj();if(o){pushUndo();o.c=el.dataset.v;changed();}break;
  case 'drRot':o=selObj();if(o){pushUndo();o.r=((o.r||0)+(o.t==='net'?90:45))%360;changed();}break;
  case 'drLabel':
   o=selObj();if(!o)break;
   var s=prompt('Label',o.l||'');if(s===null)break;
   pushUndo();o.l=s.trim().slice(0,o.t==='text'?40:3);changed();break;
  case 'drDup':
   o=selObj();if(!o)break;
   pushUndo();var c=JSON.parse(JSON.stringify(o));c.id=nid();
   if(c.t==='l')c.pts=c.pts.map(function(p){return [p[0]+3,p[1]+3];});else{c.x+=4;c.y+=4;}
   if(c.t==='sk')c.l=nextLabel(c.c);
   E.d.objs.push(c);E.sel=c.id;changed();break;
  case 'drDel':
   o=selObj();if(!o)break;
   pushUndo();E.d.objs=E.d.objs.filter(function(x){return x.id!==o.id;});E.sel=null;changed();break;
  case 'drSyncStart':syncStart();break;
  case 'drSyncJoin':syncJoin();break;
  case 'drSyncNow':sync(true);break;
  case 'drSyncStop':
   if(!confirm('Stop syncing drills on this device? Your drills stay here.'))break;
   lib().code=null;save();rr();break;
  default:return false;
 }
 return true;
}

window.DR={ver:'v19.3',mountPlayer:mountPlayer,renderList:renderList,handleAct:handleAct,sync:function(m){sync(!!m);},
 /* used by practice.js */
 drillSVG:drillSVG,byId:byId,live:live,CATS:CATS,libBtn:libBtn,syncHint:syncHint,filterDrills:filterDrills,usage:usage,usedLabel:usedLabel,star:star,LATELY_DAYS:LATELY_DAYS,scheduleSync:scheduleSync,libSyncCard:libSyncCard,
 openDrill:function(id){var d=byId(id);if(d&&!d.deleted)openEditor(d);},
 _test:{addPack:addPack,smoothLine:smoothLine,rdp:rdp,merge:merge,drillSVG:drillSVG,buildPlan:buildPlan,animLayer:animLayer,Player:Player,vidFrame:vidFrame,vidLength:vidLength,makeVideo:makeVideo,vid:function(){return VID;}}};
})();
