/* made by tools/mkbuilder.py from the results database's own code: edit it there, not here */
window.WRCDB=(()=>{'use strict';
const fold=s=>(s||'').replace(/[øØ]/g,'o').replace(/[łŁ]/g,'l').replace(/æ/gi,'ae').replace(/ß/g,'ss').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const MK2=['Renault-Alpine','Alfa Romeo','Polski-Fiat','Range Rover','Mercedes-Benz','de Tomaso'];
const _m={};const makeOf=c=>{if(!c)return'';if(c in _m)return _m[c];const t=MK2.find(m=>c.startsWith(m));let r=t||c.split(' ')[0];if(/^mercedes/i.test(r))r='Mercedes';r=r.replace(/^de Tomaso$/,'De Tomaso').replace(/^Asuka$/,'Isuzu').replace(/^Citroën$/,'Citroen').replace(/^Škoda$/,'Skoda');if(/^(mini|MINI)$/.test(r))r='Mini';return _m[c]=r;};
const nice=s=>(s||'').replace(/\bCitroen\b/g,'Citroën').replace(/\bSkoda\b/g,'Škoda').replace(/\bMoskvitsh\b/g,'Moskvitch').replace(/^de Tomaso/,'De Tomaso').replace(/^Renault-Alpine (?=A110 RGT)/,'Alpine ');

const ord=n=>n+(n%100>10&&n%100<14?'th':['th','st','nd','rd'][n%10]||'th');
function tm(s,dec=1){if(s==null)return'';const neg=s<0;s=Math.round(Math.abs(s)*10)/10;const h=Math.floor(s/3600),m=Math.floor(s%3600/60),q=(s%60).toFixed(dec).padStart(3+dec-(dec?0:1),'0');return(neg?'-':'')+(h?h+':'+String(m).padStart(2,'0')+':'+q:m?m+':'+q:String(+(s%60).toFixed(dec)).includes('.')||!dec?(s%60).toFixed(dec):(s%60).toFixed(dec));}
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
/* ---- database ---- */
let BASE,DB,IMP=[],LISTS=[];
const NEWR={roma:['Roma Capitale','IT'],usa:['USA','US'],scotland:['Scotland','GB-SCT']};
const GUESS=[['monte','monte_carlo'],['sweden','sweden'],['swedish','sweden'],['umea','sweden'],['safari','safari'],['kenya','safari'],['croatia','croatia'],['canarias','canarias'],['canary','canarias'],['portugal','portugal'],['aichi','japan'],['japan','japan'],['acropolis','acropolis'],['greece','acropolis'],['roma','roma'],['rome','roma'],['estonia','estonia'],['finland','finland'],['1000 lakes','finland'],['united states','usa'],['usa','usa'],['scotland','scotland'],['paraguay','paraguay'],['chile','chile'],['bio bio','chile'],['saudi','saudi_arabia'],['sardegna','sardinia'],['sardinia','sardinia'],['italia','sardinia'],['central european','central_european'],['latvia','latvia'],['poland','poland'],['polski','poland'],['polsk','poland'],['ypres','ypres'],['belgium','ypres'],['mexico','mexico'],['argentina','argentina'],['corse','corsica'],['corsica','corsica'],['catalun','catalunya'],['espana','catalunya'],['spain','catalunya'],['wales','great_britain'],['great britain','great_britain'],['rac rally','great_britain'],['lombard','great_britain'],['australia','australia'],['new zealand','new_zealand'],['turkey','turkey'],['turkiye','turkey'],['deutschland','deutschland'],['germany','deutschland'],['alsace','alsace'],['de france','alsace'],['sanremo','san_remo'],['san remo','san_remo'],['cyprus','cyprus'],['jordan','jordan'],['norway','norway'],['ireland','ireland'],['bulgaria','bulgaria'],['china','china'],['indonesia','indonesia'],['monza','monza'],['olympus','olympus'],['arctic','arctic']];
const guessRally=t=>{const f=' '+fold(t.replace(/[-_]/g,' '))+' ';const h=GUESS.find(([w])=>f.includes(w));return h?h[1]:'';};
const addP=(db,name,nat)=>{const f=fold(name);let i=db.byName.get(f);if(i!=null)return i;i=db.P.length;db.P.push(name);db.N.push(nat||DRIVER_FLAGS[name]||'');db.byName.set(f,i);return i;};
const cellPos=c=>{const m=/\|(?:PS\|)?(\d+)/.exec(c);return m?+m[1]:null;};
const cellPts=c=>c?parseFloat(c.replace(/[()]/g,''))||0:0;
const isEx=c=>/^\(/.test(c);
const grpOf=c=>(/\b(Rally[1-5]|WRC ?27|R5|WRC|S2000|N5)\b/i.exec(c||'')||[''])[0];
function buildDB(){
  const d={P:BASE.P.slice(),N:BASE.N.slice(),C:BASE.C,T:BASE.T,R:BASE.R,RN:{...BASE.RN},CAL:BASE.CAL,PT:{},byName:new Map()};
  Object.entries(NEWR).forEach(([k,v])=>d.RN[k]=d.RN[k]||v);
  d.P.forEach((n,i)=>{const f=fold(n);if(!d.byName.has(f))d.byName.set(f,i);});
  Object.entries(BASE.PT).forEach(([y,G])=>d.PT[y]=G.map(g=>({...g,ids:g.ids.slice(),code:g.code.slice(),rows:g.rows.map(r=>[r[0],r[1],r[2],r[3],r[4].slice()])})));
  const C=d.C=BASE.C.slice(),T=d.T=BASE.T.slice(),R=d.R=BASE.R.slice();
  const ix=(L,x)=>{let i=L.indexOf(x);if(i<0){i=L.length;L.push(x);}return i;};
  let E=BASE.EV.map(e=>({...e}));
  for(const im of IMP){
    if(im.rn)d.RN[im.r]=im.rn;
    const rows=im.rows.map(r=>({...r,p:addP(d,r.n,r.nat),c:r.co?addP(d,r.co,''):-1}));
    const tmx={st:im.st,rows:rows.map(r=>({p:r.p,nr:r.nr,car:r.car,t:r.t,tot:r.tot,pos:r.pos})),cls:im.cls||'',file:im.file};
    const old=E.find(e=>!e.other&&e.r===im.r&&e.y===im.y&&im.champ==='WRC');
    const win=im.st.map((s,i)=>{let b=Infinity,w=[];rows.forEach(r=>{const v=r.t[i];if(v==null)return;if(v<b-.0001){b=v;w=[r.p];}else if(Math.abs(v-b)<.0001)w.push(r.p);});return[s.n,s.name||((old&&old.ss||[]).find(x=>x[0]===s.n)||[])[1]||'',s.km,w,b<Infinity?b:null,...(b<Infinity?[]:[1])];});
    if(im.mode==='times'&&old){const op=new Map(old.res.map(r=>[r[2],r[0]]));tmx.rows.forEach(r=>r.pos=op.get(r.p)||null);old.tm=tmx;old.imp=im.key;if(!old.ss)old.ss=im.st.map(s=>[s.n,'',s.km,[],null]);continue;} /* part of the field only: lengths, but no stage winners */
    const e={id:(old?old.id:im.r+'_'+im.y+(im.champ==='WRC'?'':'_'+im.key)),r:im.r,y:im.y,rd:im.rd||null,name:im.name,sf:im.sf,d:im.d&&im.d[0]?im.d:null,imp:im.key,tm:tmx,kp:im.st.reduce((a,s)=>a+(s.km||0),0),cls:im.cls||''};
    if(im.champ!=='WRC')e.other=im.champ;
    e.res=rows.filter(r=>r.pos).sort((a,b)=>a.pos-b.pos).map(r=>[r.pos,r.nr,r.p,ix(C,r.car),grpOf(r.car),r.tot,0]);
    e.out=rows.filter(r=>!r.pos).map(r=>{let k=-1;r.t.forEach((v,i)=>{if(v!=null)k=i;});return[r.nr,r.p,ix(C,r.car),grpOf(r.car),im.st[k+1]?im.st[k+1].n:'',ix(R,'retired')];});
    e.ent=rows.map(r=>[r.nr,r.p,r.c,ix(C,r.car),ix(T,''),'']);e.ss=win;e.n=rows.length;e.st=rows.length;e.fi=e.res.length;
    /* leader after each stage */
    const cum=rows.map(()=>0),ok=rows.map(()=>true);e.ld=[];im.st.forEach((s,i)=>{if(win[i][5])return;let b=Infinity,l=-1;rows.forEach((r,k)=>{if(!ok[k])return;if(r.t[i]==null){ok[k]=false;return;}cum[k]+=r.t[i];if(cum[k]<b){b=cum[k];l=r.p;}});if(l<0)return;const z=e.ld[e.ld.length-1],q=s.n.replace('SS','');if(z&&z[1][0]===l)z[0]=z[0].split('-')[0]+'-'+q;else e.ld.push([q,[l]]);});
    if(old&&old.so&&!e.other)e.so=old.so;
    if(old)E[E.indexOf(old)]=e;else E.push(e);
    if(!e.other)addPoints(d,im,e,rows,old);
  }
  /* rounds of a season without an event yet */
  E.sort((a,b)=>a.y-b.y||(a.rd||99)-(b.rd||99)||((a.d||[''])[0]<(b.d||[''])[0]?-1:1));
  d.EV=E;d.lists=LISTS;index(d);DB=d;
}
function addPoints(d,im,e,rows,old){
  const y=String(im.y);if(im.y<=BASE.EV[BASE.EV.length-1].y)return; /* those seasons already have their official points */
  const G=d.PT[y]=d.PT[y]||[];
  const grp=(t,pe)=>{let g=G.find(x=>x.t===t);if(!g){g={t,ids:[],code:[],people:pe,rows:[]};if(pe)G.unshift(g);else G.splice(1,0,g);}
    let k=g.ids.indexOf(e.id);if(k<0){k=g.ids.length;g.ids.push(e.id);g.code.push((d.RN[e.r]||['',''])[1]);g.rows.forEach(r=>r[4].push(''));}return[g,k];};
  const[g,k]=grp("DRIVERS' CHAMPIONSHIP",1);
  rows.forEach(r=>{const p=+r.pts||0;let w=g.rows.find(x=>x[1]===r.p);if(!w){if(!p&&!r.keep)return;w=[0,r.p,makeOf(r.car),0,g.ids.map(()=>'')];g.rows.push(w);}w[3]+=p;w[4][k]=p+'|'+(r.pos?ord(r.pos):'R');});
  const[m,km]=grp("MANUFACTURERS' CHAMPIONSHIP",0);
  (im.mk||[]).forEach(([n,p])=>{if(!p)return;let w=m.rows.find(x=>x[1]===n);if(!w){w=[0,n,'',0,m.ids.map(()=>'')];m.rows.push(w);}w[3]+=+p;w[4][km]=String(p);});
  for(const q of[g,m]){const best=r=>r[4].map(c=>cellPos(c)||99).sort((a,b)=>a-b);q.rows.sort((a,b)=>b[3]-a[3]||best(a).reduce((s,v,i)=>s||v-best(b)[i],0)||0);q.rows.forEach((r,i)=>r[0]=i+1);}
}
/* Power stage winner. Up to 2023 the bonus gives it away (points minus the points for the position), because the power stage was not always the last one. From 2024 Sunday points blur that, and it has always been the last stage. */
/* position in the start order that counts as leg 1 */
const roadPos=(e,p)=>e.so?e.so.l[e.so.m][2].indexOf(p)+1:0;
function powerWin(e){if(e.y<2011||e.other)return[];
  if(e.y<2024){const full=e.y<2017?3:5,T=[25,18,15,12,10,8,6,4,2,1];return[...e.pt].filter(([p,x])=>cellPts(x)-(T[(cellPos(x)||99)-1]||0)===full).map(x=>x[0]);}
  const s=(e.ss||[])[(e.ss||[]).length-1];return s&&!s[5]?s[3]:[];}
/* These three rallies came with made-up lengths (every stage 1 or 11 km), so their lengths are left blank. */
/* Single stages whose time or length is clearly wrong: Mexico 2012 is two laps listed with the length of one, the others are far faster than anything else in those rallies. */
const ODD={mexico_2012:'SS18',finland_1973:'SS32',san_remo_1980:'SS22',corsica_1975:'SS10'};
const BADKM=/^(new_zealand_1979|san_remo_1981|rac_rally_1981)$/;

function index(d){
  d.ev={};d.by=new Map();d.co=new Map();d.years=[...new Set([...d.EV.filter(e=>!e.other).map(e=>e.y),...Object.keys(d.CAL).map(Number)])].sort((a,b)=>b-a);
  d.S=[];const push=(m,k,s)=>{let a=m.get(k);if(!a)m.set(k,a=[]);a.push(s);};
  let wno=0;
  d.EV.forEach((e,ei)=>{
    d.ev[e.id]=e;e.i=ei;if(e.other)return;if(ODD[e.id])(e.ss||[]).forEach(s=>{if(s[0]===ODD[e.id])s.odd=1;});if(BADKM.test(e.id))(e.ss||[]).forEach(s=>s[2]=null);
    const en=new Map();(e.ent||[]).forEach(x=>{if(!en.has(x[1]))en.set(x[1],x);});
    const sw=new Map();(e.ss||[]).forEach(s=>s[3].forEach(p=>sw.set(p,(sw.get(p)||0)+1)));(e.tl||[]).forEach(([p,n])=>sw.set(p,(sw.get(p)||0)+n));e.sw=sw;
    const g=(d.PT[e.y]||[])[0],col=g&&g.people?g.ids.indexOf(e.id):-1;
    const pt=new Map();if(col>=0)g.rows.forEach(r=>{if(r[4][col])pt.set(r[1],r[4][col]);});e.pt=pt;
    const led=new Set((e.ld||[]).flatMap(x=>x[1]));if(e.res[0])led.add(e.res[0][2]);const ps=new Set(e.ps=powerWin(e));
    const add=(p,pos,car,nr,when,why)=>{const x=en.get(p),s={e,p,pos,car:d.C[car],mk:makeOf(d.C[car]),nr,co:x?x[2]:-1,team:x?d.T[x[4]]:'',when,why,sw:sw.get(p)||0,pts:cellPts(pt.get(p)),led:led.has(p),ps:ps.has(p)};d.S.push(s);push(d.by,p,s);if(s.co>=0)push(d.co,s.co,s);};
    e.res.forEach(r=>add(r[2],r[0],r[3],r[1]));
    (e.out||[]).forEach(r=>{if(/pre-start/i.test(r[4]))return;add(r[1],null,r[2],r[0],r[4],d.R[r[5]]);});
  });
  d.last=d.EV.filter(e=>!e.other).pop();
  /* the make a private entrant drove, for the championship grid */
  d.ym=new Map();d.S.forEach(s=>d.ym.set(s.e.y+'|'+s.p,s.mk));
  /* titles */
  d.ti=new Map();d.mt=new Map();
  Object.entries(d.PT).forEach(([y,G])=>{const cal=(d.CAL[y]||[]).filter(c=>!/cancel/i.test(c[3])).length,done=d.EV.filter(e=>!e.other&&e.y===+y).length;if(done<cal)return;
    for(const g of G){if(g.people&&g.t[0]==='D'&&+y>=1979&&g.rows[0])push(d.ti,g.rows[0][1],+y);if(g.t[0]==='M'&&g.rows[0])push(d.mt,g.rows[0][1],+y);}});
  /* career points: official season totals */
  d.pts=new Map();Object.values(d.PT).forEach(G=>{const g=G[0];if(g&&g.people)g.rows.forEach(r=>d.pts.set(r[1],(d.pts.get(r[1])||0)+(r[3]||0)));});
}
const RN=r=>(DB.RN[r]||[r,''])[0],RF=r=>(DB.RN[r]||['',''])[1];
const isDnf=s=>s.pos==null,isWd=s=>/^withdrew/.test(s.why||''),isDsq=s=>/^excluded/.test(s.why||'');
const PREF=[['dani','daniel'],['gus','fergus'],['josh','joshua'],['chris','christopher'],['xevi','xavier'],['miki','massimo'],['alex','alessandro'],['alex','alexander'],['toshi','toshihiro'],['gigi','gianluigi'],['tommy','thomas'],['mads','mads']];
let SUR=null;
function findP(name){const f=fold(name);let p=DB.byName.get(f);if(p!=null&&DB.by.has(p))return{p,how:'same'};const rev=f.split(' ');const r2=DB.byName.get([...rev.slice(1),rev[0]].join(' '));if(r2!=null&&DB.by.has(r2))return{p:r2,how:'same'};
  if(!SUR||SUR.db!==DB){SUR={db:DB,m:new Map()};for(const q of DB.by.keys()){const w=fold(DB.P[q]).split(' ');for(let i=1;i<w.length;i++){const a=SUR.m.get(w[i])||[];a.push([q,w]);SUR.m.set(w[i],a);}}}
  const w=f.split(' ');if(w.length>1){const C=new Map();for(let i=1;i<w.length;i++)(SUR.m.get(w[i])||[]).forEach(([q,x])=>C.set(q,x));
    const ok=[...C].filter(([q,x])=>{const a=w[0],b=x[0],fn=a===b||PREF.some(([m,n])=>(a===m&&b===n)||(a===n&&b===m))||(a.length>2&&b.length>2&&(a.startsWith(b)||b.startsWith(a)));return fn&&(w.slice(1).every(z=>x.includes(z))||x.slice(1).every(z=>w.includes(z)));});
    if(ok.length===1)return{p:ok[0][0],how:'close'};if(ok.length>1){ok.sort((a,b)=>DB.by.get(b[0]).slice(-1)[0].e.y-DB.by.get(a[0]).slice(-1)[0].e.y);return{p:ok[0][0],how:'close'};}}
  return p!=null?{p,how:'same'}:null;}

/* ---- what the Rally Doc Builder asks of the results database ----
   Everything takes "cut": the place in the list of rallies where the document's own rally stands, so a preview of an older
   rally only counts what came before it. */
const HID={monte:'monte_carlo',sweden:'sweden',portugal:'portugal',finland:'finland',acropolis:'acropolis',sardegna:'sardinia',safari:'safari',japan:'japan',gb:'great_britain',catalunya:'catalunya',corsica:'corsica',mexico:'mexico',argentina:'argentina',poland:'poland',germany:'deutschland',chile:'chile',estonia:'estonia',croatia:'croatia',cer:'central_european',canarias:'canarias',turkey:'turkey',australia:'australia',nz:'new_zealand',paraguay:'paraguay',saudi:'saudi_arabia',sanremo:'san_remo',arctic:'arctic',monza:'monza',ypres:'ypres',liepaja:'latvia',latvia:'latvia',norway:'norway',ireland:'ireland',jordan:'jordan',cyprus:'cyprus',bulgaria:'bulgaria',alsace:'alsace',china:'china',indonesia:'indonesia',rome:'roma',usa:'usa',scotland:'scotland'};
const WRC=()=>DB.EV.filter(e=>!e.other);
/* the builder folds names its own way (it drops ø and figures), so a person is looked up both ways */
const ascii=s=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();
let NM=null;
function person(name){
  if(!DB||!name)return null;
  if(!NM||NM.db!==DB){NM={db:DB,m:new Map(),c:new Map()};const late=p=>DB.by.get(p).slice(-1)[0].e.i;for(const p of DB.by.keys())for(const k of new Set([ascii(DB.P[p]),fold(DB.P[p])])){const q=NM.m.get(k);if(q==null||late(p)>late(q))NM.m.set(k,p);}}
  if(NM.c.has(name))return NM.c.get(name);
  let p=NM.m.get(ascii(name))??NM.m.get(fold(name))??null;
  if(p==null){const w=fold(name).split(' ');for(let i=1;i<w.length&&p==null;i++)p=NM.m.get([...w.slice(i),...w.slice(0,i)].join(' '))??null;} /* "OGIER Sébastien" */
  if(p==null){const m=findP(name);if(m&&DB.by.has(m.p))p=m.p;}
  NM.c.set(name,p);return p;
}
const starts=(p,cut)=>(p==null?[]:DB.by.get(p)||[]).filter(s=>s.e.i<cut);
/* top class: a result outside it gets a star. Classes are only known from 2011 on */
const GR=new WeakMap();
function grp(e,p){let m=GR.get(e);if(!m){m=new Map();(e.out||[]).forEach(r=>m.set(r[1],r[3]));e.res.forEach(r=>m.set(r[2],r[4]));GR.set(e,m);}return m.get(p)||'';}
function isTop(e,p){const g=grp(e,p);return e.y>=2027?!/rally ?[2-5]|rc[2-5]|r5|s2000|n5/i.test(g):e.y>=2022?g==='Rally1':e.y>=2014?g==='RC1':e.y>=2011?g==='A0':true;}
const resStar=s=>{const st=isTop(s.e,s.p)?'':'*';return s.pos?s.pos+st:isDsq(s)?'DSQ':'RET'+st;};
function classOf(s){const g=grp(s.e,s.p),y=s.e.y;if(isTop(s.e,s.p))return'';return/rally ?2|rc2|r5/i.test(g)?(y===2020||y===2021?'':'WRC2'):/rally ?3|rc3/i.test(g)?(y>=2022?'WRC3':''):'';}
/* ---- rallies ---- */
let calMap={};
function calR(y,r){const k=y+'|'+r[1];if(k in calMap)return calMap[k];const e=BASE.EV.find(e=>e.y===+y&&String(e.rd)===r[0]);return calMap[k]=(r[0]!=='-'&&e&&!/cancel/i.test(r[3]))?e.r:guessRally(r[1]);}
const calOf=y=>(DB.CAL[y]||[]).filter(r=>!/cancel/i.test(r[3]));
function cutAt(hid,y){const r=HID[hid];y=+y;if(!y)return 1e9;const W=WRC(),e=r&&W.find(e=>e.r===r&&e.y===y);if(e)return e.i;
  const row=r&&calOf(y).find(c=>calR(y,c)===r),rd=row?+row[0]:99,n=W.find(e=>e.y>y||(e.y===y&&(e.rd||99)>=rd));return n?n.i:1e9;}
/* names as the documents write them */
const OLD={san_remo:'Rally Sanremo',australia:'Rally Australia',acropolis:'Acropolis Rally',catalunya:'Rallye Catalunya',corsica:'Tour de Corse',portugal:'Rallye de Portugal',great_britain:'RAC Rally',finland:'1000 Lakes Rally',safari:'Safari Rally',new_zealand:'Rally New Zealand',argentina:'Rally Argentina',sweden:'Rally Sweden'};
function evName(e){const o=OLD[e.r],n=e.name||RN(e.r);return(e.r==='monte_carlo'?'Rallye Monte-Carlo':e.r==='portugal'&&e.y>=2007?'Vodafone Rally de Portugal':e.r==='catalunya'&&e.y>=2005?'RACC Rally Catalunya':e.r==='corsica'&&e.y>=2015?'Tour de Corse':e.r==='australia'?'Rally Australia':
  o&&e.y<(e.r==='finland'?1994:e.r==='great_britain'?1998:2005)?o:n.replace(/\s*(19|20)\d\d$/,'').split(' - ')[0].replace('Forum8','FORUM8').replace(/Biobio/i,'BIOBÍO'))+' '+e.y;}
/* "Rally Chile BIOBÍO 2026" back to the event */
function evOfText(t,hidOf){const y=+((/(19|20)\d\d\s*$/.exec(t||'')||[0])[0]),r=y&&HID[hidOf(t)];return r?WRC().find(e=>e.r===r&&e.y===y)||null:null;}
const CODE={sweden:'SW',chile:'CH',sardinia:'IT'};
const evCode=e=>CODE[e.r]||RF(e.r);
/* ---- one driver ---- */
function career(p,cut){const S=starts(p,cut),yr=new Map();let pts=0;
  for(const e of WRC())yr.set(e.y,Math.max(yr.get(e.y)||0,e.i));
  for(const[y,G]of Object.entries(DB.PT)){const g=G[0];if(!g||!g.people)continue;const r=g.rows.find(r=>r[1]===p);if(!r)continue;
    pts+=(yr.get(+y)??-1)<cut?r[3]||0:g.ids.reduce((a,id,k)=>a+(DB.ev[id]&&DB.ev[id].i<cut?cellPts(r[4][k]):0),0);}
  return{starts:S.length,wins:S.filter(s=>s.pos===1).length,podiums:S.filter(s=>s.pos&&s.pos<=3).length,stages:S.reduce((a,s)=>a+s.sw,0),points:+pts.toFixed(2)};}
/* a restart after retiring is not recorded anywhere. Somebody who finished far behind the best of the same class is taken as one:
   this agreed with all but one of the drivers in the 2027 Monte-Carlo and 2026 Sardegna documents */
function restarted(s){if(!s.pos||s.e.y<2006)return false;const r=s.e.res.find(r=>r[2]===s.p);if(!r||!r[5])return false;const g=grp(s.e,s.p),b=s.e.res.find(q=>q[4]===g&&q[5]);return!!b&&r[5]/b[5]-1>(isTop(s.e,s.p)?.06:.12);}
function lasts(p,cut){const S=starts(p,cut).slice().reverse(),f=q=>(S.find(q)||{}).e||null,d=S.find(s=>!s.pos||restarted(s));
  return{'Last Win':f(s=>s.pos===1),'Last Podium':f(s=>s.pos&&s.pos<=3),'Last Points':f(s=>s.pts>0),'Last DNF/SR':d?d.e:null,'Last Rally Led':f(s=>s.led),'Last Power Stage Win':f(s=>s.ps),'Last Stage Win':f(s=>s.sw>0),'Last Start':f(()=>1),guess:!!(d&&d.pos)};}
function inRally(hid,p,y0){const r=HID[hid],m={};starts(p,1e9).forEach(s=>{if(s.e.r===r&&s.e.y<y0)m[s.e.y]=s;});return m;}
/* where a top-class driver started leg 1, from the rally's start order */
const startPos=s=>isTop(s.e,s.p)&&roadPos(s.e,s.p)||0;
const held=(hid,y0)=>WRC().filter(e=>e.r===HID[hid]&&e.y<y0).map(e=>e.y);
function lastRounds(p,cut,n=4){return WRC().filter(e=>e.i<cut).slice(-n).map(e=>{const s=(DB.by.get(p)||[]).find(s=>s.e===e);return[evCode(e),s?resStar(s):'-'];});}
/* championship table as it stood before the document's rally */
function standings(y,cut){const g=(DB.PT[y]||[])[0];if(!g||!g.people)return[];const on=g.ids.map(id=>DB.ev[id]&&DB.ev[id].i<cut);if(!on.some(Boolean))return[];
  const all=WRC().filter(e=>e.y===+y).every(e=>e.i<cut);if(all)return g.rows.map(r=>({pos:r[0],p:r[1],pts:r[3]}));
  const L=g.rows.map(r=>({p:r[1],pts:r[4].reduce((a,c,k)=>a+(on[k]?cellPts(c):0),0),best:r[4].map((c,k)=>on[k]?cellPos(c)||99:99).sort((a,b)=>a-b)})).filter(x=>x.pts>0);
  L.sort((a,b)=>b.pts-a.pts||a.best.reduce((s,v,i)=>s||v-b.best[i],0));L.forEach((x,i)=>x.pos=i+1);return L;}
const rounds=y=>{const C=calOf(y).map(r=>({rd:+r[0],r:calR(y,r)}));if(C.length)return C.map(c=>({...c,flag:RF(c.r)||(NEWR[c.r]||[])[1]||'',e:WRC().find(e=>e.y===+y&&e.r===c.r)||null}));return WRC().filter(e=>e.y===+y).map(e=>({rd:e.rd,r:e.r,flag:RF(e.r),e}));};
function seasonRow(y,p,cut){const T=standings(y,cut),t=T.find(x=>x.p===p),run=WRC().some(e=>e.y===+y&&e.i<cut);
  return{pos:t?String(t.pos):run?'-':'',total:run?String(t?t.pts:0):'',cells:rounds(y).map(c=>{if(!c.e||c.e.i>=cut)return'';const s=(DB.by.get(p)||[]).find(s=>s.e===c.e);return s?resStar(s):'';})};}
/* everybody who drove in the top class that season, for a full championship table */
const topDrivers=(y,cut)=>{const S=new Map();WRC().filter(e=>e.y===+y&&e.i<cut).forEach(e=>[...e.res.map(r=>r[2]),...(e.out||[]).map(r=>r[1])].forEach(p=>isTop(e,p)&&S.set(p,1)));return[...S.keys()];};
function makers(y,cut){const g=(DB.PT[y]||[]).find(g=>/^MANUF/.test(g.t));if(!g)return[];const R=rounds(y),on=R.map(c=>c.e&&c.e.i<cut?g.ids.indexOf(c.e.id):-1);if(!on.some(k=>k>=0))return[];
  return g.rows.map(r=>({key:String(r[1]),total:on.reduce((a,k)=>a+(k>=0?cellPts(r[4][k]):0),0),cells:on.map(k=>k<0?'':String(cellPos(r[4][k])||'RET'))})).filter(r=>r.total>0).sort((a,b)=>b.total-a.total).map((r,i)=>({...r,pos:String(i+1)}));}
/* lasts of a constructor: every top-class car of the make, or one team entry ("Toyota-2") by its points column */
function makeLasts(make,cut,second,any){const E=WRC().filter(e=>e.i<cut).reverse(),is=s=>s.mk===make&&(any?s.e.y<2000||/lancia|ph.?sport|toksport|[sš]koda/i.test(s.team||''):isTop(s.e,s.p))&&(!second||/WRT ?2|WRT NG/i.test(s.team)),by=new Map();DB.S.forEach(s=>{if(s.e.i<cut&&is(s)){const a=by.get(s.e)||[];a.push(s);by.set(s.e,a);}});
  /* a 1-2 counts for the cars registered for the manufacturers' points, not for private ones */
  const mine=n=>make==='Ford'?/^(ford|m-sport)/i.test(n):n.replace(/-2$/,'')===make,one2=e=>{if(e.y<1999)return[1,2].every(n=>(by.get(e)||[]).some(s=>s.pos===n)); /* one car scored then */const g=(DB.PT[e.y]||[]).find(g=>/^MANUF/.test(g.t)),k=g?g.ids.indexOf(e.id):-1;return k>=0&&g.rows.some(r=>mine(String(r[1]))&&(!second||/-2$/.test(r[1]))&&/\b1st\|2nd\b/.test(r[4][k]||''));};
  const f=q=>E.find(e=>(by.get(e)||[]).length&&q(by.get(e),e))||null,pt=e=>{if(any&&by.get(e).some(s=>s.pts>0))return true;const g=(DB.PT[e.y]||[]).find(g=>/^MANUF/.test(g.t)),k=g?g.ids.indexOf(e.id):-1;return k>=0&&g.rows.some(r=>String(r[1]).replace('M-Sport','Ford')===make+(second?'-2':'')&&cellPts(r[4][k])>0);};
  return{'Last Win':f(S=>S.some(s=>s.pos===1)),'Last Podium':f(S=>S.some(s=>s.pos&&s.pos<=3)),'Last Points':f((S,e)=>pt(e)),'Last DNF/SR':f(S=>S.some(s=>!s.pos||restarted(s))),'Last Rally Led':f(S=>S.some(s=>s.led)),'Last 1-2 Finish':f((S,e)=>one2(e)),'Last Power Stage Win':f(S=>S.some(s=>s.ps)),'Last Stage Win':f(S=>S.some(s=>s.sw>0))};}
/* ---- teams a driver has driven for: [first year, last year, team] ---- */
function teamName(t,car){const mk=makeOf(car);return/2c comp/i.test(t)?'2C':/hyundai/i.test(t)?'Hyundai':/m[aä]kinen/i.test(t)?'TMR':/toyota/i.test(t)?'Toyota':/qatar/i.test(t)?'Qatar':/dmack/i.test(t)?'DMACK':/m-?sport|stobart/i.test(t)?'M-Sport':/volkswagen/i.test(t)?'Volkswagen Motorsport':/kronos/i.test(t)?'Kronos':/citro.*junior/i.test(t)?'Citroën Jr':/citro|abu dhabi total/i.test(t)?'Citroën':/mini/i.test(t)?'Mini':nice(mk);}
function teams(p,y1){const Y=new Map();starts(p,1e9).forEach(s=>{if(s.e.y>y1)return;const top=s.e.y>=2011?isTop(s.e,s.p):/wrc|group a|gr\.? ?a/i.test(s.car);const a=Y.get(s.e.y)||{top:new Map(),low:new Map()};
    if(top){const t=teamName(s.team||'',s.car);a.top.set(t,(a.top.get(t)||0)+1);}else a.low.set(/s2000/i.test(s.car)&&s.e.y<=2013?'SWRC':/rc2|r5|rally ?2/i.test(grp(s.e,p))?'WRC2':'',1);Y.set(s.e.y,a);});
  const ys=[...Y.keys()].sort((a,b)=>a-b),first=ys.find(y=>Y.get(y).top.size),out=[],notes=[];if(first==null)return{spells:[],notes};
  for(const y of ys){if(y<first)continue;const a=Y.get(y);let t,n='';if(a.top.size){const L=[...a.top].sort((x,z)=>z[1]-x[1]);t=L[0][0];const all=L.reduce((s,x)=>s+x[1],0);n=L.length>1?`${nice(DB.P[p])} competed for both ${L[0][0]} and ${L[1][0]} in the ${y} season.`:all===1?`${nice(DB.P[p])} competed in just one event for ${t} in the ${y} season.`:'';}
    else t=a.low.has('SWRC')?'SWRC':a.low.has('WRC2')?'WRC2':'';if(!t)continue;
    const l=out[out.length-1];if(l&&l[2]===t&&l[1]===y-1)l[1]=y;else out.push([y,y,t]);if(n)notes.push([y,n]);}
  return{spells:out,notes};}
/* ---- lists ---- */
function alltime(cut){const A=[['Most Rallies',()=>1],['Most Wins',s=>s.pos===1?1:0],['Most Podiums',s=>s.pos&&s.pos<=3?1:0],['Most Stage Wins',s=>s.sw]],out={};
  for(const[t,f]of A){const L=[];for(const[p,S]of DB.by){let n=0;for(const s of S)if(s.e.i<cut)n+=f(s);if(n)L.push([p,n]);}L.sort((a,b)=>b[1]-a[1]||fold(DB.P[a[0]]).localeCompare(fold(DB.P[b[0]])));let r=0;out[t]=L.map(([p,n],i)=>{if(!i||L[i-1][1]!==n)r=i+1;return[r,DB.P[p],n,DB.N[p]];});}return out;}
function lastEdition(hid,y0,n=10){const e=WRC().filter(e=>e.r===HID[hid]&&e.y<y0).pop();if(!e)return null;const t0=(e.res[0]||[])[5];
  return{y:e.y,name:evName(e),rows:e.res.slice(0,n).map(r=>({pos:r[0],no:r[1],p:r[2],name:DB.P[r[2]],flag:DB.N[r[2]],car:nice(DB.C[r[3]]||''),t:r[5]?(r[0]===1||!t0?tm(r[5]):'+'+tm(r[5]-t0)):''}))};}
const winners=(hid,y0)=>Object.fromEntries(WRC().filter(e=>e.r===HID[hid]&&e.y<y0&&e.res[0]&&e.res[0][0]===1).map(e=>[e.y,[DB.P[e.res[0][2]],nice(DB.C[e.res[0][3]]||'')]]));
/* ---- first, last and only wins for a winners list: {year: {p, d, c}}, p the winner, d for the driver and c for the car: F, L, O or nothing.
   A car counts by model: yearly versions of one car (Focus RS WRC 06 to 09, Impreza WRC97 to 2005, Lancer Evo II to VI, the Group A Deltas) are one.
   A first, last or only win of the make itself goes before that of the model. Wins of the season before the document's own, or later, are never called a last win. */
const WFAM=[[/Lancia Stratos/],[/Lancia Rally 037/],[/Lancia Delta (?!S4)/],[/Audi quattro Sport/],[/Audi quattro/],[/(Datsun|Nissan) Violet|Datsun 160J/],[/Mitsubishi Lancer Evo|Mitsubishi Carisma/],[/Peugeot 20[5]/],[/Peugeot 206/],[/Peugeot 307/],[/Ford Focus RS WRC 0[6-9]/],[/Ford Focus/],[/Subaru Impreza WRC/],[/Saab 99/],[/Renault 5 (Maxi )?Turbo/]];
const carFam=c=>{const i=WFAM.findIndex(([r])=>r.test(c));return i<0?c:'#'+i;},winMake=c=>makeOf(c).replace('Datsun','Nissan');
function winMarks(hid,cut,y0){const P=new Map(),M=new Map(),K=new Map(),add=(m,k,e)=>{const a=m.get(k);a?a.push(e):m.set(k,[e]);},W=WRC().filter(e=>e.i<cut&&e.res[0]&&e.res[0][0]===1);
  for(const e of W){const c=DB.C[e.res[0][3]]||'';add(P,e.res[0][2],e);add(M,winMake(c),e);add(K,carFam(c),e);}
  const mark=(L,e)=>L.length===1?(e.y>=y0-1?'F':'O'):L[0]===e?'F':L[L.length-1]===e&&e.y<y0-1?'L':'';
  return Object.fromEntries(W.filter(e=>e.r===HID[hid]).map(e=>{const r=e.res[0],c=DB.C[r[3]]||'';return[e.y,{p:r[2],d:mark(P.get(r[2]),e),c:mark(M.get(winMake(c)),e)||mark(K.get(carFam(c)),e)}];}));}
/* what is known about somebody, for an entry list or a new card */
function about(p){if(p==null)return null;const S=DB.by.get(p)||[],l=S[S.length-1];return{name:DB.P[p],flag:DB.N[p],car:l?nice(l.car||''):'',make:l?l.mk:'',no:l?l.nr:'',co:l&&l.co>=0?DB.P[l.co]:'',coFlag:l&&l.co>=0?DB.N[l.co]:'',last:l?l.e.y:0,starts:S.length};}
const coName=n=>{const q=DB.byName.get(fold(n));return q!=null?{name:DB.P[q],flag:DB.N[q]}:null;};
/* the page is a file with the data packed in it, and the sheets imported on top */
async function load(html,kept){
  const pick=id=>{const m=new RegExp('<script[^>]*id="'+id+'"[^>]*>([\\s\\S]*?)<\\/script>').exec(html);return m?m[1].trim():'';},z=pick('db');
  if(!z)throw new Error('That is not the results database page.');
  const b=atob(z),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);
  BASE=JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  let own={};try{own=JSON.parse(pick('own')||'{}');}catch(e){}
  const o=kept&&kept.rev>=(own.rev||0)?kept:own;IMP=o.imp||[];LISTS=o.lists||[];calMap={};NM=null;buildDB();return info();}
function info(){const e=DB.last;return{n:WRC().length,last:evName(e),y:e.y,asof:BASE.asof,imports:IMP.length,lists:(DB.lists||[]).length};}

/* ---- entry lists: pasted from a page, or an Excel, CSV, Word or PDF file -> [{no,drv,drvFlag,co,coFlag,team,car,cls}] ----
   Everything is first turned into rows of cells; the columns are then recognised by their headings, or by what is in them. */
const Entries=(()=>{
  const IOC={FRA:'FR',GBR:'GB',BEL:'BE',FIN:'FI',EST:'EE',LAT:'LV',LVA:'LV',LTU:'LT',IRL:'IE',JPN:'JP',NZL:'NZ',AUS:'AU',ESP:'ES',ITA:'IT',GER:'DE',DEU:'DE',AUT:'AT',SUI:'CH',CHE:'CH',SWE:'SE',NOR:'NO',DEN:'DK',DNK:'DK',POL:'PL',CZE:'CZ',SVK:'SK',SLO:'SI',SVN:'SI',HUN:'HU',ROU:'RO',ROM:'RO',BUL:'BG',BGR:'BG',GRE:'GR',GRC:'GR',CYP:'CY',TUR:'TR',POR:'PT',PRT:'PT',NED:'NL',NLD:'NL',LUX:'LU',CRO:'HR',HRV:'HR',SRB:'RS',UKR:'UA',RUS:'RU',BLR:'BY',GEO:'GE',KAZ:'KZ',KGZ:'KG',ISR:'IL',LIB:'LB',LBN:'LB',JOR:'JO',KSA:'SA',SAU:'SA',QAT:'QA',UAE:'AE',ARE:'AE',OMA:'OM',OMN:'OM',KUW:'KW',KWT:'KW',KEN:'KE',UGA:'UG',TAN:'TZ',TZA:'TZ',RSA:'ZA',ZAF:'ZA',ZAM:'ZM',ZMB:'ZM',RWA:'RW',CIV:'CI',MAR:'MA',MEX:'MX',USA:'US',CAN:'CA',BRA:'BR',ARG:'AR',URU:'UY',URY:'UY',PAR:'PY',PRY:'PY',CHI:'CL',CHL:'CL',PER:'PE',BOL:'BO',ECU:'EC',COL:'CO',CRC:'CR',CHN:'CN',IND:'IN',INA:'ID',IDN:'ID',MAS:'MY',MYS:'MY',THA:'TH',KOR:'KR',MON:'MC',MCO:'MC',AND:'AD',SMR:'SM',MLT:'MT',ISL:'IS',ISV:'IS',MDA:'MD',MKD:'MK',BIH:'BA',ALB:'AL',ANG:'AO',AGO:'AO',MOZ:'MZ',WAL:'GB-WLS',SCO:'GB-SCT',ENG:'GB-ENG',NIR:'GB-NIR'};
  const MAKES='toyota|hyundai|ford|m-sport ford|škoda|skoda|citroën|citroen|volkswagen|vw|lancia|peugeot|renault|mitsubishi|subaru|opel|vauxhall|fiat|abarth|suzuki|project rally one|rally one|porsche|dacia|mini|proton|honda|nissan|datsun|alpine|audi|bmw|seat|mazda|alfa romeo|talbot|lada|kia|daihatsu|mg|volvo|saab|ds';
  const reMake=new RegExp('(?:^|[^\\p{L}])('+MAKES+')(?![\\p{L}])','iu'),reModel=/rally ?[1-6]\b|rally2|rally3|wrc ?27|\bwrc\b(?! ?team)|yaris|corolla|celica|i20|fiesta|focus|puma|escort|fabia|octavia|polo|golf|c3|c4|ds3|xsara|ypsilon|delta|stratos|20[5-8]\b|30[67]\b|clio|megane|lancer|impreza|corsa|adam|swift|a110|911|500|124|r5\b|evo\b|s2000|\bgt3?\b/i;
  const reTeam=/racing|team|\bwrt\d?\b|motorsport|motor sport|sport(s)?\b|sport ford|rallye?( |$)|club|junior|competi|corse|squadra|world rally|scuderia|automobil|\bs\.?r\.?l\b|\bltd\b|\bgmbh\b|technolog|performance/i;
  const CT='rc ?[1-6]\\w{0,2}|rally ?[1-6]|wrc ?(?:27|[1-3])?|jwrc|jerc|erc ?\\d?|junior|masters?|challengers?|teams?|r5|r[1-4]\\w?|s2000|n\\d|a\\d+|nat\\w*|gt|m\\d?|p[0-4]|-',reCls=new RegExp('^(?:'+CT+')(?:[ ,/&+()-]+(?:'+CT+'))*\\)?$','i');
  const HEAD=[['no',/^(car|start|door|competition)?[ -]*(no|nr|n°|nº|#|num|number|numéro|numero|αρ|αριθμός|αρ\. ?συμμ\.?)\.?$|^(car|start) ?#$/i],['crew',/crew|équipage|equipage|πλήρωμα|drivers? *[\/&+-]+ *co|^drivers$/i],['co',/co[ -]?driver|co[ -]?pilot|navigator|beifahrer|συνοδηγ|^2nd driver/i],['drv',/^(1st |first )?(driver|pilot|pilote|piloto|pilota|fahrer|conductor|οδηγ)/i],['nat',/^(nat|nationality|nationalité|country|nation|licen[cs]e|asn|εθν)/i],['team',/entrant|competitor|^team|concurrent|participant|bewerber|sponsor|συμμετέχ/i],['car',/^(car|cars|vehicle|voiture|make|model|auto|fahrzeug|coche|vettura|αυτοκίν|όχημα|marque|type|car ?model|make ?[&\/,+and ]+ ?model)/i],['cls',/^(class|classe|klasse|clase|group|groupe|gruppe|gr|cl|cat|category|κλάση|ομάδα|κατηγορ)/i],['pr',/prio|seed|champ|eligib|^fia|points/i]];
  const clean=s=>String(s??'').replace(/[\u00a0\u2007\u202f]/g,' ').replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').trim();
  let FN=null;
  function flagOf(t){t=clean(t).replace(/[()\[\].]/g,'').trim();if(!t)return'';const u=t.toUpperCase();if(IOC[u])return IOC[u];if(typeof FLAGS!=='undefined'){if(FLAGS[u])return u;if(!FN){FN=new Map();Object.entries(FLAGS).forEach(([k,v])=>FN.set(fold(v[1]),k));[['united kingdom','GB'],['uk','GB'],['czech republic','CZ'],['czechia','CZ'],['usa','US'],['united states','US'],['northern ireland','GB-NIR'],['wales','GB-WLS'],['turkiye','TR'],['korea','KR'],['uae','AE'],['holland','NL']].forEach(([n,k])=>{if(FLAGS[k]&&!FN.has(n))FN.set(n,k);});}return FN.get(fold(t))||'';}return'';}
  const isNo=s=>/^#?\s*\d{1,3}$/.test(s);
  const isCar=s=>reMake.test(' '+s)&&!/\n/.test(s.trim())&&(reModel.test(s)||!reTeam.test(s))&&!/^m-?sport/i.test(s)||/^(project )?rally ?one\b/i.test(s);
  const isName=s=>{s=s.trim();return/^[\p{L}\p{M}.'’`´ -]{4,48}$/u.test(s)&&/[\p{L}]{2,}[ -]+.*[\p{L}]{2,}/u.test(s)&&s.split(' ').length>=2&&s.split(' ').length<=6&&!reTeam.test(s)&&!isCar(s)&&!reCls.test(s)&&!(typeof FLAGS!=='undefined'&&flagOf(s));};
  const SPLIT=/\s+[-–—]\s+|\s*\/\s*|\s*\n\s*|\s+&\s+|\s*;\s*|\s*•\s*/;
  /* a flag can sit before or after a name: "FRA Sébastien OGIER", "OGIER Sébastien (FRA)" */
  function nameFlag(s){s=clean(s);let m=/^(.*?)[ ,]*[(\[]([A-Z]{2,3})[)\]]$/.exec(s)||/^(.*\S)\s+([A-Z]{3})$/.exec(s);if(m&&flagOf(m[2])&&isName(m[1]))return[m[1].trim(),flagOf(m[2])];m=/^[(\[]?([A-Z]{2,3})[)\]]?\s+(.*)$/.exec(s);if(m&&flagOf(m[1])&&isName(m[2]))return[m[2].trim(),flagOf(m[1])];return[s,''];}
  const capName=w=>w.toLowerCase().replace(/(^|[ '’`´-])(\p{L})/gu,(a,b,c)=>b+c.toUpperCase()).replace(/\bMc(\p{L})/gu,(a,c)=>'Mc'+c.toUpperCase());
  function tidyName(s){s=clean(s).replace(/\n/g,' ').replace(/^[\s,.-]+|[\s,-]+$/g,'');if(/,/.test(s)){const[a,b]=s.split(',').map(x=>x.trim());if(a&&b)s=b+' '+a;}
    const w=s.split(' '),up=x=>x.length>1&&x===x.toUpperCase()&&x!==x.toLowerCase();
    if(w.every(up))return capName(s);let n=0;while(n<w.length&&up(w[n]))n++;if(n&&n<w.length)return[...w.slice(n),...w.slice(0,n).map(capName)].join(' ');return w.map(x=>up(x)?capName(x):x).join(' ');}
  const tidyCar=s=>clean(s).replace(/\n/g,' ').replace(/\s+/g,' ');

  /* ---- rows of cells -> entries ---- */
  function parse(rows){
    rows=rows.map(r=>r.map(clean)).filter(r=>r.some(Boolean));if(!rows.length)return{entries:[],rows:0};
    const role=t=>{const s=t.replace(/\n/g,' ').trim();if(!s||s.length>34)return'';const h=HEAD.find(([,re])=>re.test(s));return h?h[0]:'';};
    let hi=-1,cols=[];rows.slice(0,60).forEach((r,i)=>{if(hi>=0)return;const k=r.map(role),n=new Set(k.filter(Boolean));if(n.size>=3&&(n.has('drv')||n.has('crew')||n.has('car')))hi=i;else if(n.size===2&&(n.has('drv')||n.has('crew'))&&r.filter(Boolean).length<=4)hi=i;});
    if(hi>=0)cols=rows[hi].map(role);
    let body=rows.slice(hi+1);
    /* without headings, or for columns whose heading says nothing: by what most cells look like */
    const W=Math.max(...body.map(r=>r.length),0),like={no:isNo,car:isCar,cls:s=>reCls.test(s.replace(/\n/g,' ')),nat:s=>s.split(SPLIT).every(x=>flagOf(x)),team:s=>reTeam.test(s)&&!isCar(s),name:s=>{const P=s.split(SPLIT).map(x=>nameFlag(x)[0]);return P.length<=2&&P.every(isName);}};
    const steady=body.length>1&&body.filter(r=>r.length===body[0].length).length>=body.length*.6||hi>=0;
    if(steady)for(let c=0;c<W;c++){if(cols[c])continue;const V=body.map(r=>r[c]||'').filter(Boolean);if(V.length<Math.max(1,body.length*.3))continue;let best='',n=0;for(const k in like){const q=V.filter(like[k]).length;if(q>n&&!(k==='no'&&cols.includes('no')&&hi>=0)){n=q;best=k;}}if(n>=V.length*.6)cols[c]=best==='name'?'name':best;}
    /* of two columns of numbers the one that only counts 1, 2, 3 … is the order; name columns are driver then co-driver */
    const nos=cols.map((k,i)=>k==='no'?i:-1).filter(i=>i>=0);if(nos.length>1){const run=c=>{const V=body.map(r=>+(r[c]||'').replace(/\D/g,'')).filter(Boolean);return V.length>1&&V.every((v,i)=>!i||v===V[i-1]+1);},o=nos.filter(run);if(o.length&&o.length<nos.length)o.forEach(c=>cols[c]='order');}
    const names=cols.map((k,i)=>k==='name'?i:-1).filter(i=>i>=0),two=c=>{const V=body.map(r=>r[c]||'').filter(Boolean);return V.filter(s=>s.split(SPLIT).filter(x=>isName(nameFlag(x)[0])).length===2).length>V.length*.5;};
    if(names.length&&!cols.includes('drv')&&!cols.includes('crew')){if(two(names[0]))cols[names[0]]='crew';else{cols[names[0]]='drv';if(names[1]!=null&&!cols.includes('co'))cols[names[1]]='co';}}else if(names.length&&!cols.includes('co')&&!cols.includes('crew'))cols[names[0]]='co';
    const dc=cols.indexOf('drv');if(dc>=0&&!cols.includes('co')&&two(dc))cols[dc]='crew';
    const out=[];let last=null;
    for(const r of body){
      if(r.filter((t,i)=>role(t)).length>=3)continue; /* headings repeated on the next page */
      const at=k=>cols.map((x,i)=>x===k?r[i]||'':'').filter(Boolean),e={no:'',drv:'',drvFlag:'',co:'',coFlag:'',team:'',car:'',cls:''},used=new Set();cols.forEach((k,i)=>k&&used.add(i));
      const person=(k,s)=>{const[n,f]=nameFlag(s);e[k]=n;if(f)e[k+'Flag']=f;};
      const crew=s=>{const P=s.split(SPLIT).map(x=>x.trim()).filter(Boolean),N=[],F=[];P.forEach(x=>{const f=flagOf(x);if(f&&!isName(x)){F.push(f);return;}N.push(x);});if(N[0])person('drv',N[0]);if(N[1])person('co',N[1]);if(F[0]&&!e.drvFlag)e.drvFlag=F[0];if(F[1]&&!e.coFlag)e.coFlag=F[1];};
      const nb=at('no').find(s=>/\d/.test(s));if(nb)e.no=nb.replace(/\D/g,'').slice(0,3);
      if(at('crew')[0])crew(at('crew')[0]);if(at('drv')[0]&&!e.drv)person('drv',at('drv')[0]);if(at('co')[0]&&!e.co)person('co',at('co')[0]);
      const nat=at('nat').flatMap(s=>s.split(SPLIT)).map(flagOf).filter(Boolean);if(nat.length){if(cols.filter(k=>k==='nat').length>1||nat.length>1){e.drvFlag=e.drvFlag||nat[0]||'';e.coFlag=e.coFlag||nat[1]||'';}else e.drvFlag=e.drvFlag||nat[0];}
      e.team=tidyCar(at('team')[0]||'');e.car=tidyCar(at('car').join(' '));e.cls=at('cls')[0]?tidyCar(at('cls').join(' ')):'';
      if(!e.car&&e.team&&isCar(e.team)){e.car=e.team;e.team='';}
      /* what the columns did not give is looked for in the other cells of the row */
      if(!steady||!e.drv||!e.car){const rest=r.map((t,i)=>[t,i]).filter(([t,i])=>t&&!(steady&&used.has(i)));
        for(const[t]of rest){if(!e.no&&isNo(t)){e.no=t.replace(/\D/g,'');continue;}const P=t.split(SPLIT).map(x=>x.trim()).filter(Boolean);
          if(P.length>=2&&P.slice(0,2).every(x=>isName(nameFlag(x)[0]))&&!e.drv){crew(t);continue;}
          const f=t.length<=24&&flagOf(t);if(f){if(!e.drvFlag)e.drvFlag=f;else if(!e.coFlag)e.coFlag=f;continue;}
          if(!e.cls&&reCls.test(t)){e.cls=t;continue;}if(!e.car&&isCar(t)){e.car=tidyCar(t);continue;}
          if(isName(nameFlag(t)[0])){if(!e.drv){person('drv',t);continue;}if(!e.co){person('co',t);continue;}}
          if(!e.team&&reTeam.test(t))e.team=tidyCar(t);}}
      if(e.drv&&!/\p{L}{2}/u.test(e.drv))e.drv='';
      if(!e.drv)continue;
      /* co-driver on a line of his own under the driver */
      if(last&&!last.co&&!e.no&&!e.car&&!e.co){last.co=e.drv;last.coFlag=last.coFlag||e.drvFlag;continue;}
      if(!e.no&&!e.car&&!e.co)continue;
      last=e;out.push(e);}
    out.forEach(e=>{e.drv=tidyName(e.drv);e.co=tidyName(e.co);e.car=nice(e.car);if(!e.cls){const m=/\b(Rally ?[1-5]|WRC ?27|R5|S2000|WRC)\b/i.exec(e.car);if(m)e.cls=m[1];}});
    const seen=new Set();return{entries:out.filter(e=>{const k=fold(e.drv);if(seen.has(k))return false;seen.add(k);return true;}),rows:rows.length};
  }
  /* a line with everything in it, as copied out of a PDF: "33 Elfyn EVANS GBR Scott MARTIN GBR Toyota Gazoo Racing WRT Toyota GR Yaris Rally1 RC1" */
  function oneLine(s){const m=/^(?:\d{1,3}[.)]?\s+(?=#?\d{1,3}[.)]?\s+\D))?#?(\d{1,3})[.)]?\s+(.*)$/.exec(s);if(!m)return null;let t=m[2];const c={no:m[1]};
    const cm=/\s((?:rc ?[1-5]|rally ?[1-5]|wrc ?\d{0,2}|jwrc|r5|p[0-3]|m)(?:\s+(?:rc ?[1-5]|rally ?[1-5]|wrc ?\d{0,2}|jwrc|p[0-3]|m|challenger))*)$/i.exec(t);
    const W=t.split(' '),N=[];for(let i=0;i<W.length;i++)if(/^[(\[]?[A-Z]{3}[)\]]?$/.test(W[i])&&flagOf(W[i])&&i)N.push(i);
    let rest;if(N.length>=2&&N[1]-N[0]>=3&&N[1]<=12){c.drv=W.slice(0,N[0]).join(' ');c.co=W.slice(N[0]+1,N[1]).join(' ');c.f1=W[N[0]];c.f2=W[N[1]];rest=W.slice(N[1]+1).join(' ');}
    else{const i=t.search(reMake),h=i>0?t.slice(0,i).trim():'';const P=h.split(SPLIT);if(P.length<2||!P.slice(0,2).every(x=>isName(nameFlag(x)[0])))return null;c.drv=P[0];c.co=P[1];rest=t.slice(i).trim();}
    /* the car starts at the last make followed by a model, and the team stands before it */
    let k=-1,r;const g=new RegExp(reMake.source,'giu');while(r=g.exec(' '+rest)){const p=Math.max(0,r.index+r[0].length-1-r[1].length);if(reModel.test(rest.slice(p))||k<0)k=p;g.lastIndex=r.index+1;}
    const car=k>=0?rest.slice(k):'',team=k>=0?rest.slice(0,k):rest,q=/^(.*?)((?:\s+(?:rc ?[1-5]|p[0-3]|jwrc|wrc[1-3]?|m|challenger))+)$/i.exec(car);
    return[c.no,c.drv+(c.f1?' ('+c.f1.replace(/\W/g,'')+')':''),c.co+(c.f2?' ('+c.f2.replace(/\W/g,'')+')':''),team.trim(),(q&&reModel.test(q[1])?q[1]:car).trim(),(q&&reModel.test(q[1])?q[2]:cm?cm[1]:'').trim()];}
  function fromText(t){
    const L=String(t||'').replace(/\r/g,'').split('\n').map(s=>s.replace(/[\u00a0]/g,' '));const full=L.filter(s=>s.trim());if(!full.length)return parse([]);
    const many=re=>full.filter(s=>re.test(s)).length>=Math.max(2,full.length*.4)||full.length===1&&re.test(full[0]);
    if(many(/\t/)){const A=[];/* a cell copied from a page can hold line breaks: lines without a tab belong to the row before, until the next number */
      full.forEach(s=>{if(/\t/.test(s)||!A.length||isNo(s.trim()))A.push(s.split('\t'));else{const r=A[A.length-1];if(r.length===1&&isNo(clean(r[0])))r.push(s);else r[r.length-1]+='\n'+s;}});return better(parse(A),()=>blocks(full.flatMap(s=>s.split('\t'))));}
    for(const d of[';','|'])if(many(new RegExp('\\'+d+'.*\\'+d)))return parse(full.map(s=>s.split(d)));
    if(many(/,.*,.*,/))return parse(csv(full.join('\n'),','));
    const one=full.map(s=>oneLine(s.trim().replace(/\s+/g,' '))).filter(Boolean);if(one.length>=Math.max(1,full.length*.3))return parse(one);
    if(many(/\S {2,}\S/))return better(parse(full.map(s=>s.trim().split(/ {2,}/))),()=>blocks(full));
    return blocks(full);}
  const score=r=>r.entries.reduce((a,e)=>a+1+(e.car?1:0)+(e.co?1:0)+(e.no?1:0),0);
  const better=(a,f)=>{const b=f();return score(b)>score(a)?b:a;};
  /* every value on a line of its own: a new entry starts at each car number */
  function blocks(L){const A=[];L.forEach(s=>{s=clean(s);if(!s)return;const m=/^#?(\d{1,3})(?:[.)]?\s+(\D.*))?$/.exec(s);if(m&&(!m[2]||isName(nameFlag(m[2].split(SPLIT)[0])[0]))){A.push([m[1],...(m[2]?[m[2]]:[])]);return;}if(A.length)A[A.length-1].push(s);else A.push([s]);});return parse(A.filter(r=>r.length>1));}
  function csv(t,d){const R=[];let r=[],c='',q=false;for(let i=0;i<t.length;i++){const x=t[i];if(q){if(x==='"'){if(t[i+1]==='"'){c+='"';i++;}else q=false;}else c+=x;}else if(x==='"')q=true;else if(x===d){r.push(c);c='';}else if(x==='\n'){r.push(c);R.push(r);r=[];c='';}else if(x!=='\r')c+=x;}if(c||r.length){r.push(c);R.push(r);}return R;}
  /* ---- pasted from a web page: its table, with the flag pictures read as countries ---- */
  function fromHtml(h){const doc=new DOMParser().parseFromString(h,'text/html');doc.querySelectorAll('script,style').forEach(x=>x.remove());
    doc.querySelectorAll('img').forEach(i=>{const s=i.getAttribute('src')||'',f=[i.title,i.alt,(/(?:flag|flags|country|countries|nat)[^"']*?[\/_-]([a-z]{2,3})\.(?:png|svg|gif|webp|jpe?g)/i.exec(s)||[])[1]].map(x=>x&&flagOf(x)).find(Boolean);i.replaceWith(doc.createTextNode(f?' ('+f+') ':' '));});
    const txt=n=>{let s='';n.childNodes.forEach(c=>{if(c.nodeType===3)s+=c.data.replace(/\s+/g,' ');else if(c.nodeType===1){const b=/^(BR|DIV|P|LI|H\d)$/.test(c.tagName);s+=(b?'\n':'')+txt(c)+(b?'\n':'');}});return s;};
    const T=[...doc.querySelectorAll('table')].map(t=>[...t.querySelectorAll('tr')].map(r=>[...r.children].flatMap(c=>[flagFix(txt(c)),...Array(Math.max(0,(+c.getAttribute('colspan')||1)-1)).fill('')])));
    let best={entries:[]};for(const t of[...T,T.flat()]){const p=parse(t);if(score(p)>score(best))best=p;}return best;}
  /* "(FR) Sébastien Ogier" -> "Sébastien Ogier (FR)" on each line of the cell */
  const flagFix=s=>s.split('\n').map(x=>x.replace(/^\s*\(([A-Z-]{2,6})\)\s*(\S.*)$/,'$2 ($1)')).join('\n').replace(/\n\s*\n+/g,'\n');
  /* ---- files ---- */
  async function unzip(buf){const u=new Uint8Array(buf),v=new DataView(buf);let i=u.length-22;while(i>=0&&v.getUint32(i,true)!==0x06054b50)i--;if(i<0)throw new Error('This file is damaged or is not a real .xlsx / .docx file.');
    const n=v.getUint16(i+10,true);let p=v.getUint32(i+16,true);const F={};for(let k=0;k<n;k++){const m=v.getUint16(p+10,true),cs=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),o=v.getUint32(p+42,true),name=new TextDecoder().decode(u.subarray(p+46,p+46+nl));
      F[name]=async()=>{const s=o+30+v.getUint16(o+26,true)+v.getUint16(o+28,true),d=u.subarray(s,s+cs);return new TextDecoder().decode(m?await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer():d);};p+=46+nl+xl+cl;}return F;}
  const xml=t=>new DOMParser().parseFromString(t,'application/xml'),tags=(n,t)=>[...n.getElementsByTagNameNS('*',t)];
  async function fromXlsx(buf){const F=await unzip(buf),ss=F['xl/sharedStrings.xml']?tags(xml(await F['xl/sharedStrings.xml']()),'si').map(s=>tags(s,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('')):[];
    let best={entries:[]};for(const k of Object.keys(F).filter(k=>/^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()){const R=tags(xml(await F[k]()),'row').map(r=>{const a=[];tags(r,'c').forEach(c=>{const ref=(/^[A-Z]+/.exec(c.getAttribute('r')||'')||[''])[0];let i=a.length;if(ref)i=[...ref].reduce((s,x)=>s*26+x.charCodeAt(0)-64,0)-1;const t=c.getAttribute('t'),val=(tags(c,'v')[0]||{}).textContent||'';a[i]=t==='s'?ss[+val]||'':t==='inlineStr'?tags(c,'t').map(x=>x.textContent).join(''):val;});return Array.from(a,x=>x??'');});const p=parse(R);if(score(p)>score(best))best=p;}return best;}
  async function fromDocx(buf){const F=await unzip(buf);if(!F['word/document.xml'])throw new Error('That Word file could not be read.');const d=xml(await F['word/document.xml']()),par=p=>tags(p,'r').map(r=>[...r.childNodes].map(c=>c.localName==='t'?c.textContent:c.localName==='tab'?'\t':c.localName==='br'?'\n':'').join('')).join('');
    const T=tags(d,'tbl').map(t=>tags(t,'tr').filter(r=>r.parentNode===t).map(r=>tags(r,'tc').filter(c=>c.parentNode===r).map(c=>tags(c,'p').map(par).join('\n'))));let best={entries:[]};for(const t of[...T,T.flat()]){const p=parse(t);if(score(p)>score(best))best=p;}
    const tx=fromText(tags(d,'p').map(par).join('\n'));return score(tx)>score(best)?tx:best;}
  /* PDF: text pieces with their places. Every car number in the number column starts an entry; empty vertical strips part the columns */
  const PDFJS='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  async function fromPdf(buf){let L;try{L=await import(PDFJS+'pdf.min.mjs');}catch(e){throw new Error('Reading a PDF needs an internet connection the first time. You can also copy the list out of the PDF and paste it.');}
    L.GlobalWorkerOptions.workerSrc=PDFJS+'pdf.worker.min.mjs';const doc=await L.getDocument({data:new Uint8Array(buf)}).promise,P=[];
    for(let i=1;i<=doc.numPages;i++){const pg=await doc.getPage(i),vp=pg.getViewport({scale:1}),c=await pg.getTextContent();P.push(c.items.filter(x=>x.str&&x.str.trim()).map(x=>{const t=L.Util.transform(vp.transform,x.transform);return{x:t[4],y:t[5],w:x.width,h:Math.abs(x.height)||8,s:x.str.trim()};}));}
    if(!P.some(p=>p.length))throw new Error('This PDF is a scan (a picture of the list), so there is no text to read in it.');return fromPieces(P);}
  function fromPieces(P){
    /* lines of text, for lists that are not laid out as a table */
    const lines=P.flatMap(p=>{const A=[];p.slice().sort((a,b)=>a.y-b.y||a.x-b.x).forEach(t=>{const l=A[A.length-1];if(l&&Math.abs(l.y-t.y)<=t.h*.45)l.t.push(t);else A.push({y:t.y,t:[t]});});return A.map(l=>{l.t.sort((a,b)=>a.x-b.x);return l.t.reduce((s,t,i)=>s+(i?(t.x-(l.t[i-1].x+l.t[i-1].w)>t.h*.9?'   ':' '):'')+t.s,'');});});
    const rows=[];let edges=null,heads=null;
    for(const p of P){const cnt=new Map();p.filter(t=>isNo(t.s)).forEach(t=>{const k=Math.round((t.x+t.w/2)/9);cnt.set(k,(cnt.get(k)||0)+1);});if(!cnt.size)continue;
      const near=k=>(cnt.get(k-1)||0)+(cnt.get(k)||0)+(cnt.get(k+1)||0),mx=Math.max(...[...cnt.keys()].map(near)),cand=[...cnt.keys()].filter(k=>near(k)>=mx*.6).sort((a,b)=>a-b);
      /* the order column ("1, 2, 3 …") can stand before the car numbers: the car numbers are the column headed No, else the first */
      const hd=p.find(t=>/^(no|nr|n°|nº|#|car ?no|start ?no)\.?$/i.test(t.s)),kx=hd?cand.reduce((a,b)=>Math.abs(b*9-(hd.x+hd.w/2))<Math.abs(a*9-(hd.x+hd.w/2))?b:a):cand[0];
      const mid=t=>Math.abs((t.x+t.w/2)/9-kx),num=p.filter(t=>isNo(t.s)&&mid(t)<=1.6&&!p.some(u=>u!==t&&isNo(u.s)&&Math.abs(u.y-t.y)<t.h*.4&&mid(u)<mid(t))).sort((a,b)=>a.y-b.y);if(!num.length)continue;
      const gaps=num.slice(1).map((t,i)=>t.y-num[i].y).sort((a,b)=>a-b),g=gaps[gaps.length>>1]||14,top=num[0].y-g*.62,bot=num[num.length-1].y+g*.62,body=p.filter(t=>t.y>top&&t.y<bot);
      const cover=new Set();body.forEach(t=>{for(let x=Math.floor(t.x);x<=Math.ceil(t.x+t.w);x++)cover.add(x);});const E=[];let on=false;for(let x=0;x<=2000;x++){const c=cover.has(x)||cover.has(x+1)&&on;if(c&&!on)E.push([x,x]);if(c)E[E.length-1][1]=x;on=c;}
      const hl=p.filter(t=>t.y<=top&&t.y>top-g*3.2);const H=E.map(([a,b])=>hl.filter(t=>t.x+t.w/2>=a-4&&t.x+t.w/2<=b+4||t.x<b&&t.x+t.w>a).sort((u,v)=>u.y-v.y).map(t=>t.s).join(' '));
      if(!rows.length||!heads)heads=H;rows.push(H.some(Boolean)?H:E.map(()=>''));
      num.forEach((n,i)=>{const a=i?(num[i-1].y+n.y)/2:top,b=i<num.length-1?(n.y+num[i+1].y)/2:bot,r=body.filter(t=>t.y>=a&&t.y<b);rows.push(E.map(([x0,x1])=>{const C=r.filter(t=>t.x>=x0-1.5&&t.x<=x1+.5).sort((u,v)=>u.y-v.y||u.x-v.x);let s='',y=null;C.forEach(t=>{s+=(y==null?'':Math.abs(t.y-y)>t.h*.45?'\n':' ')+t.s;y=t.y;});return s;}));});
      rows.cut=(rows.cut||[]).concat(rows.length);}
    /* pages can differ by a column, so each page is read on its own and joined */
    let all=[],from=0;for(const c of rows.cut||[]){const q=parse(rows.slice(from,c));all=all.concat(q.entries);from=c;}
    const seen=new Set();const a={entries:all.filter(e=>{const k=fold(e.drv);if(seen.has(k))return false;seen.add(k);return true;}),rows:rows.length},b=fromText(lines.join('\n'));return score(b)>score(a)?b:a;}
  async function read(file){const n=file.name.toLowerCase(),buf=await file.arrayBuffer(),dec=()=>{const u=new Uint8Array(buf);try{return new TextDecoder('utf-8',{fatal:true}).decode(u);}catch(e){return new TextDecoder('windows-1252').decode(u);}};
    if(/\.pdf$/.test(n))return fromPdf(buf);if(/\.xls[xm]$/.test(n))return fromXlsx(buf);if(/\.docx$/.test(n))return fromDocx(buf);if(/\.html?$/.test(n))return fromHtml(dec());
    if(/\.(csv|tsv|txt)$/.test(n)||!/\.\w+$/.test(n)){const t=dec();if(/\.csv$/.test(n)){const d=[',',';','\t'].sort((a,b)=>t.split(b).length-t.split(a).length)[0];return better(parse(csv(t,d)),()=>fromText(t));}return fromText(t);}
    if(/\.(xls|doc)$/.test(n))throw new Error('Old '+n.slice(-4).replace('.','.')+' files cannot be read. Save it as '+(/xls$/.test(n)?'.xlsx':'.docx')+' first, or paste the list.');
    throw new Error('Entry lists can be Excel, CSV, Word, PDF or text files.');}
  const paste=(text,html)=>html&&/<table|<tr/i.test(html)?better(fromHtml(html),()=>fromText(text)):fromText(text);
  /* eWRC and others write the surname first. When more of the known names fit that way round, all of them are turned */
  const spun=s=>{const w=s.split(' ');return w.length<2?[s]:w.slice(1).map((x,i)=>[...w.slice(i+1),...w.slice(0,i+1)].join(' '));};
  function turn(L){for(const k of['drv','co']){let a=0,b=0;const fit=new Map();L.forEach(e=>{const s=e[k];if(!s)return;if(strict(s)){a++;return;}const t=spun(s).find(strict);if(t){b++;fit.set(e,t);}});
      L.forEach(e=>{const s=e[k];if(!s||strict(s))return;if(fit.has(e)){e[k]=fit.get(e);return;}if(b>a){const w=s.split(' '),n=/^(de|da|di|del|van|von|la|le|el|al|dos)$/i.test(w[0])&&w.length>2?2:1;e[k]=w.length<2?s:[...w.slice(n),...w.slice(0,n)].join(' ');}});}return L;}
  const strict=s=>typeof DB!=='undefined'&&!!DB&&DB.byName.has(fold(s));
  /* the class decides; the car only when the list gives none. In 2027 a Rally2 car can be entered in WRC1, so the group alone does not rule it out */
  const isTopClass=e=>{const c=e.cls||'',top=/\b(wrc ?1|wrc ?27|rc ?1|rally ?1)\b/i;if(top.test(c))return true;if(/rally ?[2-6]|\brc ?[2-6]|wrc ?[23]|jwrc|junior|\br[1-5]\b|erc|nat/i.test(c))return false;if(/^wrc\b/i.test(c))return true;return/wrc ?27|rally ?1\b|\bwrc\b/i.test(e.car||'');};
  return{parse,fromText,fromHtml,fromPieces,read,paste,turn,isTopClass,flagOf,tidyName};
})();

return{load,info,person,starts,cutAt,career,lasts,inRally,startPos,held,lastRounds,resStar,classOf,standings,rounds,seasonRow,topDrivers,makers,makeLasts,teams,alltime,lastEdition,winners,winMarks,about,coName,evName,evCode,evOfText,restarted,isTop,Entries,
  has:hid=>!!HID[hid]&&WRC().some(e=>e.r===HID[hid]),nameOf:p=>DB.P[p],flagOf:p=>DB.N[p],lists:()=>LISTS.map(l=>({...l,hid:Object.keys(HID).find(k=>HID[k]===l.r)||''})),get db(){return DB;}};})();
