/* =========================================================
   RESULTS DATABASE LINK
   Reads Powerslide_WRC_Results_Database.html (static/wrcstats.js does the counting) and fills this document from it:
   driver cards, results / lasts / championship / team history tables and all-time lists, for the drivers in the document.
   history.js stays the source for what the database does not have: starting positions, DNS / WD and restarts.
   ========================================================= */
'use strict';
const DBL = {on:false, state:'wait', msg:'', info:null, src:''};
/* restarts after retiring are not recorded anywhere, so the ones written down in the Monte-Carlo 2027 document count as known */
const SR_KNOWN = {'ott tanak':'Rally Saudi Arabia 2025', 'robert virves':'Vodafone Rally de Portugal 2026', 'nikolay gryazin':'Rally Chile BIOBÍO 2026', 'stephane lefebvre':'Rallye Monte-Carlo 2022'};
const linkDb = () => new Promise((ok, no) => { const q = indexedDB.open('powerslide-doc-link', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
async function linkKv(mode, fn){ const d = await linkDb(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => { d.close(); ok(r && r.result); }; t.onerror = () => no(t.error); }); }
/* sheets and entry lists imported on the database page of this same site */
function dbImports(){ return new Promise(ok => { try{ const q = indexedDB.open('powerslide-wrc-db', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onerror = () => ok(null);
  q.onsuccess = () => { const d = q.result; try{ const g = d.transaction('kv').objectStore('kv').get('imports'); g.onsuccess = () => { d.close(); ok(g.result || null); }; g.onerror = () => { d.close(); ok(null); }; }catch(_){ d.close(); ok(null); } }; }catch(_){ ok(null); } }); }
async function dbConnect(){
  DBL.state = 'wait'; let html = '', kept = null;
  try{
    const own = await linkKv('readonly', s => s.get('file')).catch(() => null);
    if(own && own.text){ html = own.text; DBL.src = own.name; DBL.own = true; }
    else {
      DBL.own = false;
      const r = await fetch(WEB ? '../wrc-results-database.html' : '/api/database', {cache:'no-cache'});
      if(!r.ok) throw new Error('not found');
      html = await r.text(); DBL.src = WEB ? 'the database on this site' : decodeURIComponent(r.headers.get('X-File') || 'the database in Downloads');
      if(WEB) kept = await dbImports();
    }
    DBL.info = await WRCDB.load(html, kept); DBL.on = true; DBL.state = 'on'; DBL.at = {};
  }catch(err){ DBL.on = false; DBL.state = 'off'; DBL.msg = err.message; }
  if(typeof D !== 'undefined' && D && !S.sel) inspector();
  return DBL.on;
}
async function dbChoose(){
  const f = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.html,.htm'; i.onchange = () => res(i.files[0] || null); i.click(); });
  if(!f) return; const text = await f.text();
  try{ await WRCDB.load(text); }catch(err){ await dbConnect(); return toast(err.message, true); }
  await linkKv('readwrite', s => s.put({name:f.name, text, at:Date.now()}, 'file'));
  if(await dbConnect()) toast('Connected to ' + f.name + ' — ' + DBL.info.last + ' is the latest rally in it');
}
async function dbForget(){ await linkKv('readwrite', s => s.delete('file')); if(await dbConnect()) toast('Using ' + DBL.src); else toast('No database found. Choose the file again.', true); }

/* ---------- who and when ---------- */
const dbWho = name => { const n = plain(name || ''); return DBL.on && n && !/^driver name$/i.test(n) ? WRCDB.person(hkey(n)) ?? WRCDB.person(n) : null; };
const dbCut = doc => WRCDB.cutAt(rallyId(docRally(doc)), docYear(doc));
const dbFlag = name => { const p = dbWho(name); return p == null ? '' : WRCDB.flagOf(p); };
const dbBadge = name => { const p = dbWho(name), a = p == null ? null : WRCDB.about(p); return a ? nameBadge(a.car) : ''; };
const cellNum = t => { const n = parseInt(t, 10); return isNaN(n) ? 0 : n; };
const isOut = t => /^(RET|DNF|DSQ)\*?$/.test(t || '');
const HCLS = v => v === 'RC2' ? 'WRC2' : v === 'RC3' ? 'WRC3' : v;

/* one rally's history: the same shape as history.js has, for any driver, up to the document's own edition */
function rallyHist(doc){
  const rid = rallyId(docRally(doc)), H = (HIST.rallies || {})[rid];
  if(!DBL.on || !rid || !WRCDB.has(rid)) return H && {...H, lo:H.hi, hi:H.lo};   // Lowest = the smallest number, as in the latest documents
  const yr = docYear(doc), held = WRCDB.held(rid, yr), years = [...new Set([...held, ...((H && H.years) || []).filter(y => y < yr)])].sort((a, b) => a - b), memo = new Map();
  // the database's start order, unless a saved position of somebody else already says the same number
  const roadOf = (s, y) => { const n = String(WRCDB.startPos(s) || ''); return n && !Object.entries((H && H.start) || {}).some(([w, v]) => v[y] === n && !/^(winner|first on the road)$/.test(w)) ? n : ''; };
  const one = k => {
    if(memo.has(k)) return memo.get(k);
    const p = WRCDB.person(k), S = p == null ? {} : WRCDB.inRally(rid, p, yr), h = (H && H.res[k]) || {}, hs = (H && H.start[k]) || {}, res = {}, start = {};
    let outs = 0, known = 0;
    years.forEach(y => {
      const s = S[y], old = (h[y] || '').replace(/^DNF/, 'RET'), v = s ? WRCDB.resStar(s) : old;
      if(v) res[y] = v;
      if(isOut(v)){ outs++; if(!(y in h)) known++; }
      const st = HCLS(hs[y] || '') || (s ? WRCDB.classOf(s) || roadOf(s, y) : '') || (!s && /^(DNS|WD)$/.test(old) ? old : '');
      if(st) start[y] = st; else if(s) start[y] = '\u00a0';   // started, but the position is not known: a white cell, not a blue one
    });
    const best = Object.values(res).filter(v => cellNum(v)).sort((a, b) => cellNum(a) - cellNum(b) || a.length - b.length)[0] || '';
    const sp = Object.values(start).filter(v => /^\d+$/.test(v)).map(Number);
    const r = {res, start, best:best || (Object.keys(res).length ? '-' : ' '), dnfs:Math.max(outs, ((H && H.dnfs[k]) || 0) + known), lo:sp.length ? String(Math.min(...sp)) : '', hi:sp.length ? String(Math.max(...sp)) : ''};
    memo.set(k, r); return r;
  };
  const view = f => new Proxy({}, {get:(_, k) => typeof k === 'string' ? one(k)[f] : undefined});
  return {name:(H && H.name) || titleCase(docRally(doc).replace(/\s*20\d\d\s*$/, '')), years, res:view('res'), start:view('start'), best:view('best'), dnfs:view('dnfs'), lo:view('lo'), hi:view('hi')};
}
/* the latest rally named in the saved lasts: what they say about restarts holds up to there */
function lastsAsOf(){ return DBL.at.asOf ??= Math.max(-1, ...((HIST.lasts || {}).drivers || []).flatMap(r => r[4].map(t => (WRCDB.evOfText(t, rallyId) || {i:-1}).i))); }
/* a driver's lasts by column heading, or null when nobody knows them. "guess" = the restart was worked out from the time lost */
function lastsOf(name, heads, doc){
  const k = hkey(name), old = ((HIST.lasts || {}).drivers || []).find(r => hkey(r[3]) === k), oldH = ['Last Win','Last Podium','Last Points','Last DNF/SR','Last Rally Led','Last Power Stage Win'];
  const was = h => old && oldH.includes(h) ? old[4][oldH.indexOf(h)] : '';
  const p = dbWho(name); if(p == null) return old ? {v:heads.map(was)} : null;
  const cut = dbCut(doc), L = WRCDB.lasts(p, cut);
  let guess = false; const asOf = lastsAsOf();
  const v = heads.map(h => {
    let e = L[h] || null;
    if(/DNF/.test(h)){ let sure = false;
      for(const t of [was(h), SR_KNOWN[k]]){ const q = t && WRCDB.evOfText(t, rallyId); if(q && q.i < cut && (!e || q.i >= e.i || (L.guess && !sure && e.i <= asOf))){ e = q; sure = true; } }
      guess = !!e && L.guess && !sure; }
    return h in L ? (e ? WRCDB.evName(e) : '') : was(h);
  });
  return {v, guess};
}
/* the winners of a rally: the saved ones, plus any the database has on top */
function winnersOf(rid){ const H = (HIST.winners || {})[rid] || {}; return DBL.on && WRCDB.has(rid) ? {...WRCDB.winners(rid, 9999), ...H} : H; }
/* all-time lists: the saved ones hold everything up to HIST.alltime.upto, so the database only adds what came after that rally, or takes
   off what came after this document's one. Old stage win counts differ between sources, which is why the saved figures stay the base */
const AT_KEY = {'Most Rallies':'Most Rallies', 'Most Wins':'Most Wins', 'Most Podium Finishes':'Most Podiums', 'Most Podiums':'Most Podiums', 'Most Stage Wins':'Most Stage Wins'};
function atBands(doc){
  const A = (HIST.alltime || {}).drivers; if(!DBL.on || !Array.isArray(A)) return A;
  const cut = dbCut(doc), up = WRCDB.evOfText(HIST.alltime.upto || 'Rally Italia Sardegna 2026', rallyId); if(!up || cut === up.i + 1 || (cut > up.i && WRCDB.db.last.i <= up.i)) return A;
  return DBL.at['at' + cut] ||= (() => { const now = WRCDB.alltime(cut), then = WRCDB.alltime(up.i + 1);
    return A.map(band => band.map(([t, list]) => { const k = AT_KEY[t]; if(!k) return [t, list];
      const a = new Map(now[k].map(r => [r[1], r])), b = new Map(then[k].map(r => [r[1], r[2]])), seen = new Set(), L = [];
      list.forEach(r => { const p = WRCDB.person(r[1]), n = p == null ? '' : WRCDB.nameOf(p); let v = r[2]; if(n && !seen.has(n)){ seen.add(n); v += (a.get(n) ? a.get(n)[2] : 0) - (b.get(n) || 0); } if(v > 0) L.push([0, r[1], v, r[3]]); });
      now[k].forEach(r => { if(!seen.has(r[1]) && !b.has(r[1])) L.push([0, r[1], r[2], r[3]]); });
      L.sort((x, y) => y[2] - x[2]); L.forEach((r, i) => r[0] = i && L[i - 1][2] === r[2] ? L[i - 1][0] : i + 1); return [t, L]; })); })();
}

/* what an all-time table in the document says: [list, name, rank, figure] */
function atRead(b){ const out = []; let H = [];
  b.rows.forEach(r => { const g = gridOfRow(r), t = new Map(g.map(o => [o.at, plain(o.c.html)])), hs = g.filter(o => /^(Most |Super Sunday|Power Stage)/.test(plain(o.c.html))); if(hs.length){ H = hs.map(o => [plain(o.c.html), o.at]); return; }
    H.forEach(([h, x]) => { if(t.get(x + 2)) out.push([h, t.get(x + 2), t.get(x), t.get(x + 3)]); }); }); return out; }
const isAtT = b => b.type === 'table' && /^Most /.test(titleOf(b)) && !b.rows[0].some(c => /constructor|titles/i.test(plain(c.html)));
/* points of the Sunday and the power stage are not in the database: what the document has goes in when it is higher */
function atTyped(A, doc){ const T = doc.blocks.filter(isAtT).flatMap(atRead).filter(r => /^(Super Sunday|Power Stage)/.test(r[0]) && cellNum(r[3])); if(!T.length || !Array.isArray(A)) return A;
  return A.map(band => band.map(([t, list]) => { const add = T.filter(r => r[0] === t); if(!add.length) return [t, list]; const L = list.map(r => [...r]); let hit = 0, rk = 0;   // these lists are only part of the field, so the ranks are taken as typed
    add.forEach(([, n, k, v]) => { rk = cellNum(k) || rk; const r = L.find(r => hkey(r[1]) === hkey(n)); if(!r){ L.push([rk, n, cellNum(v), '']); hit++; } else if(cellNum(v) > r[2]){ r[0] = rk; r[2] = cellNum(v); hit++; } });
    return [t, hit ? L.sort((x, y) => x[0] - y[0] || y[2] - x[2]) : list]; })); }

/* ---------- driver cards ---------- */
const STAT_LINES = [['Starts', 'starts'], ['Wins', 'wins'], ['Podiums', 'podiums'], ['Stage Wins', 'stages'], ['Total Points', 'points']];
const sameCode = (a, b) => a === b || [a, b].every(x => x === 'CH' || x === 'CL') || [a, b].every(x => x === 'SW' || x === 'SE');
const sameRes = (a, b) => a === b || (/^(RET|DNF)\*?$/.test(a) && /^RET\*?$/.test(b) && a.endsWith('*') === b.endsWith('*')) || (b === '-' && /^(DNS|WD|-)?$/.test(a) && a !== '');
function setStats(html, c, log){
  let hit = 0;
  const out = String(html || '').split(/(<br\s*\/?>|<\/?div[^>]*>)/i).map((line, i) => {
    if(i % 2) return line;
    const m = /^((?:<[^>]*>|&nbsp;|\s)*)(Starts|Wins|Podiums|Stage(?:\s|&nbsp;)+Wins|Total(?:\s|&nbsp;)+Points)((?:<[^>]*>|&nbsp;|\s|:)*)([\d.,]+|-)?([\s\S]*)$/i.exec(line); if(!m) return line;
    const f = STAT_LINES.find(x => x[0].toLowerCase() === m[2].replace(/&nbsp;|\s+/g, ' ').toLowerCase()); if(!f) return line;
    hit++; const v = String(c[f[1]]); if((m[4] || '') === v) return line;
    if(m[4] && m[4] !== '-') log(f[0], m[4], v); else log('', '', '');
    return m[1] + m[2] + (/:/.test(m[3]) ? m[3] : ':' + m[3]) + (/(\s|&nbsp;)((<[^>]*>)*)$/.test(m[3]) ? '' : ' ') + v + m[5];
  }).join('');
  if(hit) return out;
  log('', '', ''); return STAT_LINES.map(([t, k]) => `${t}: ${c[k]}`).join('<br>');
}
const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
/* "38 years old" from the birth date on the card, on the first day of the document's rally */
function setAge(bio, doc, log){
  const m = /\b([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+((?:19|20)\d\d)/.exec(plain((bio || '').replace(/<br[^>]*>/g, ' '))), mo = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1; if(mo < 0) return bio;
  const rid = rallyId(docRally(doc)), y = docYear(doc), r = WRCDB.rounds(y).find(r => r.e ? rallyId(WRCDB.evName(r.e)) === rid : rallyId(WRCDB.db.RN[r.r] ? WRCDB.db.RN[r.r][0] : r.r) === rid);
  let d = r && r.e && r.e.d ? new Date(r.e.d[0]) : null;
  if(!d && r){ const c = (WRCDB.db.CAL[y] || []).find(c => c[0] === String(r.rd)), q = c && /(\d+)\w\w(?: (\w{3}))? - \w+ \d+\w\w (\w{3})/.exec(c[3]); if(q) d = new Date(y, MONTHS.findIndex(x => x.startsWith((q[2] || q[3]).toLowerCase())), +q[1]); }
  if(!d) return bio;
  const age = d.getFullYear() - +m[3] - (d.getMonth() < mo || (d.getMonth() === mo && d.getDate() < +m[2]) ? 1 : 0);
  return bio.replace(/(\d+)((?:<[^>]*>|\s|&nbsp;)+years(?:\s|&nbsp;)+old)/i, (all, a, rest) => { if(+a === age) return all; log('Age', a, String(age)); return age + rest; });
}
const TEAM_LONG = {Toyota:'Toyota Gazoo Racing WRT', Hyundai:'Hyundai Shell Mobis WRT', 'M-Sport':'M-Sport Ford WRT', '2C':'Hyundai 2C Competition', TMR:'Tommi Mäkinen Racing', Qatar:'Qatar M-Sport WRT'};
/* fills one card; returns false when the database does not know the driver */
function dbFillCard(b, doc, rep){
  const p = dbWho(b.drv); if(p == null) return false;
  const who = plain(b.drv), rid = rallyId(docRally(doc)), yr = docYear(doc), cut = dbCut(doc), log = (w, a, v) => { if(!rep) return; if(w && a) rep.ch.push([who, w, a, v]); else rep.n++; };
  b.stats = setStats(b.stats, WRCDB.career(p, cut), log);
  const put = (arr, i, v, same, label) => { const t = plain(arr[i] || ''); if(same(t, v)) return; log(label, t, v); arr[i] = esc(v); };
  const R = WRCDB.lastRounds(p, cut); if(!Array.isArray(b.heads) || b.heads.length < 4) Object.assign(b, {heads:['', '', '', ''], res:['', '', '', ''], years:['', '', '', ''], yres:['', '', '', '']});
  const moved = R.some(([h], i) => !sameCode(plain(b.heads[i] || ''), h));
  R.forEach(([h, v], i) => { put(b.heads, i, h, sameCode, ''); if(moved) b.res[i] = ''; put(b.res, i, v, sameRes, 'Result ' + h); });
  const H = rallyHist(doc), held = H ? H.years.slice(-4) : [], Y = held.length === 4 ? held : [yr - 4, yr - 3, yr - 2, yr - 1], res = H ? H.res[hkey(who)] || {} : {};
  Y.forEach((y, i) => { const other = plain(b.years[i] || '') !== String(y); if(other){ b.years[i] = String(y); b.yres[i] = ''; } put(b.yres, i, res[y] || '-', sameRes, 'This rally ' + y); });
  const s = WRCDB.seasonRow(yr, p, cut);
  [['pos', s.pos, 'Championship Position'], ['pts', s.total, 'Points']].forEach(([k, v, label]) => {
    const t = plain(b[k] || ''), now = (/:\s*(.*)$/.exec(t) || ['', ''])[1].trim(); if(now === v || (!v && /^-?$/.test(now))) return;
    log(label, now, v || 'blank'); b[k] = /:/.test(b[k] || '') ? b[k].replace(/:(?:(?:&nbsp;|\s)*[\d.,-]*)/, v ? ': ' + v : ': ') : `${label}: ${v}`; });
  b.bio = setAge(b.bio, doc, log);
  if(!b.brand) b.brand = dbBadge(b.drv); if(!b.drvFlag) b.drvFlag = histPerson(b.drv).flag;
  return true;
}
/* info lines for a driver who has no saved card: the teams are known, the birthplace and date are not */
function dbBio(p, yr){ const T = WRCDB.teams(p, yr).spells.filter(s => !/^(WRC2|SWRC)$/.test(s[2])), m = new Map(); T.forEach(s => { const a = m.get(s[2]) || []; a.push(s); m.set(s[2], a); });
  const last = WRCDB.db.last.y; return ['Birthplace (date)', 'Age', ...[...m].map(([t, L]) => `${TEAM_LONG[t] || t}: ${L.map(s => s[0] === s[1] && s[1] < last ? s[0] : s[1] >= last ? s[0] + '-' : s[0] + '-' + s[1]).join(', ')}`)].map(esc).join('<br>'); }
/* cards that still have no figures are filled as soon as the driver's name is known */
const cardBlank = b => b.type === 'driver' && !/\d/.test(plain(b.stats)) && ![...(b.res || []), ...(b.yres || [])].some(x => plain(x));
function dbAutoCards(doc){ if(!DBL.on) return false; let n = 0; doc.blocks.forEach(b => { if(cardBlank(b) && dbFillCard(b, doc)){ if(/^Birthplace \(date\)/.test(plain(b.bio)) && /Team: years/.test(plain(b.bio))) b.bio = dbBio(dbWho(b.drv), docYear(doc)); n++; } }); return n > 0; }

/* ---------- championship tables ---------- */
const titleOf = b => b.type === 'table' && b.rows && b.rows[0] ? b.rows[0].map(c => plain(c.html)).find(Boolean) || '' : '';
const gridOfRow = r => { let x = 0; return r.map(c => { const o = {c, at:x}; x += c.span || 1; return o; }); };
const cellAt = (r, at) => (gridOfRow(r).find(o => o.at === at) || {}).c;
function champInfo(b){
  if(b.type !== 'table' || !b.rows || b.rows.length < 2) return null; const t = titleOf(b), y = +(/20\d\d/.exec(t) || [0])[0];
  const h = b.rows.findIndex(r => r.some(c => /^Total$/i.test(plain(c.html))) && r.filter(c => c.flag).length > 3); if(h < 0 || !/CHAMPIONSHIP/i.test(t) || !y) return null;
  const g = gridOfRow(b.rows[h]); return {y, h, kind:g.some(o => /^(Driver|Number)$/i.test(plain(o.c.html))) ? 'cd' : 'cm', flags:g.filter(o => o.c.flag), tot:g.find(o => /^Total$/i.test(plain(o.c.html))).at, lead:g.find(o => o.c.flag).at};
}
const champTitle = y => `${y} DRIVERS' CHAMPIONSHIP – ${y >= 2027 ? 'WRC1' : 'RALLY1'} DRIVERS`;
/* the calendar column a flag column stands for (two rounds can share a flag, so in order) */
function flagCols(I){ const R = WRCDB.rounds(I.y), used = new Set(); return I.flags.map(o => { const i = R.findIndex((r, k) => !used.has(k) && (r.flag === o.c.flag || (r.flag || '').slice(0, 2) === o.c.flag)); if(i >= 0) used.add(i); return [o.at, i]; }); }
const champPts = y => y >= 2010 ? 10 : 8;
function champRow(f, y, cut, posOf){ const p = dbWho(f[3]), s = p == null ? {pos:'', total:'', cells:WRCDB.rounds(y).map(() => '')} : WRCDB.seasonRow(y, p, cut); return [s.pos || posOf || '', f[0], f[1], f[2], f[3], s.cells, s.total]; }
const champSort = L => L.map((x, i) => [x, i]).sort((a, b) => (+a[0][0] || 999) - (+b[0][0] || 999) || a[1] - b[1]).map(x => x[0]);
function champDocGrid(kind, y, people){
  const was = CH_ROUNDS.slice(), R = WRCDB.rounds(y); CH_ROUNDS.splice(0, CH_ROUNDS.length, ...R.map(r => r.flag));
  let b; try{ b = kind === 'cd' ? champGrid(champTitle(y), ['Ranking', 'Number', 'Driver'], champPts(y), people) : champGrid(`${y} ${y >= 2027 ? "WRC1 CONSTRUCTORS'" : "MANUFACTURERS'"} CHAMPIONSHIP`, ['Ranking', null, 'Team'], 99, people); }
  finally{ CH_ROUNDS.splice(0, CH_ROUNDS.length, ...was); }
  b.follow = kind; b.cols = b.cols.map((w, i) => i >= (kind === 'cd' ? 5 : 4) && i < b.cols.length - 1 ? Math.min(w, 58 / R.length) : w); return b;
}
/* F: the drivers it is for, the cards when nothing else is said. A new project takes champField, the whole line-up of the season */
function champFresh(doc, F = cardsInOrder(doc)){ const y = docYear(doc), cut = dbCut(doc), L = champSort(F.map(f => champRow(f, y, cut))); if(!L.some(r => r[0])) L.forEach((r, i) => r[0] = String(i + 1)); return champDocGrid('cd', y, L); }
/* the table a new project starts with: the whole line-up of the standard's season, else the cards */
function champSeason(doc){ const g = champFresh(doc, champField(doc)); if(stdYear() === docYear(doc)){ g.follow = 'season'; const F = stdField(docYear(doc)); g.rows.slice(2).forEach(r => { if(!F.has(whoKey(plain(r[4].html)))) r[0].card = 1; }); } return g; }
/* the driver cards in the order they stand in the document */
function cardsInOrder(doc){ const at = new Map(); (doc.blocks || []).forEach(b => { if(b.type === 'driver'){ const k = hkey(b.drv); if(!at.has(k)) at.set(k, at.size); } }); return cardField(doc).sort((a, b) => (at.get(hkey(a[3])) ?? 99) - (at.get(hkey(b[3])) ?? 99)); }
/* constructors: by the database's key, and for 2027 by the logo on the cards */
const CM = {Toyota:['JP', 'toyota', 'Toyota Gazoo Racing WRT'], 'Toyota-2':['JP', 'toyota', 'Toyota Gazoo Racing WRT2'], Hyundai:['KR', 'hyundai', 'Hyundai Shell Mobis WRT'], 'M-Sport':['GB', 'ford', 'M-Sport Ford WRT']};
const CM27 = {toyota:['JP', 'toyota', 'Toyota Racing'], ford:['GB', 'ford', 'Ford Racing M-Sport'], gr:['JP', 'gr', 'Gazoo Racing Toyota'], lancia:['FR', 'lancia', 'PH-Sport-Lancia'], skoda:['DE', 'skoda', 'Toksport-Škoda'], rallyone:['BE', 'rallyone', 'Project Rally One'], hyundai:['KR', 'hyundai', 'Hyundai Shell Mobis WRT']};
function makersFresh(doc){ const y = docYear(doc), M = WRCDB.makers(y, dbCut(doc)), B = new Set(cardsInOrder(doc).map(f => f[2])), own = stdMakers(y), T = y >= 2027 ? CM27 : Object.fromEntries(Object.entries(CM).filter(([k]) => k !== 'Toyota-2').map(([, v]) => [v[1], v]));
  const rows = M.length ? M.map(m => { const c = makerName(m.key, y) || ['', nameBadge(m.key), m.key]; return [m.pos, null, c[0], c[1], c[2], m.cells, String(m.total)]; })
    : [...own, ...Object.keys(T).filter(k => B.has(k) && !own.some(o => o[1] === k)).map(k => T[k])].map((c, i) => [String(i + 1), null, ...c, WRCDB.rounds(y).map(() => ''), '']);
  return rows.length ? champDocGrid('cm', y, rows) : null; }

/* ---------- team history ---------- */
const TEAM_OF = {toyota:'Toyota', gr:'Gazoo Racing', hyundai:'Hyundai', ford:'M-Sport', lancia:'Lancia', rallyone:'Project Rally One', citroen:'Citroën', volkswagen:'Volkswagen Motorsport', mini:'Mini'};
const isTeamT = b => b.type === 'table' && b.rows && b.rows[0] && plain(b.rows[0][0].html) === '#' && b.rows[0].filter(c => /^\d{4}$/.test(plain(c.html))).length > 2 && !b.rows[0].some(c => /^(Best|Lowest|Highest|DNFs)/.test(plain(c.html)));
function teamRow(f, yr){ // [num, flag, badge, name, spells, notes]: your own tables first, then the database
  const k = hkey(f[3]); let sp = null, notes = [];
  for(const T of yr >= 2027 ? [TEAM_HIST_27, TEAM_HIST] : [TEAM_HIST, TEAM_HIST_27]){ const r = T.rows.find(r => hkey(r[3]) === k); if(!r) continue;
    sp = r[4].filter(s => s[0] <= yr).map(s => { if(s[3]) notes.push(T.notes[s[3] - 1]); return [s[0], Math.min(s[1], yr), s[2], s[3] ? T.notes[s[3] - 1] : '']; }); break; }
  const p = dbWho(f[3]);
  if(!sp && p != null){ const t = WRCDB.teams(p, yr); sp = t.spells.map(s => { let n = t.notes.find(([y]) => y >= s[0] && y <= s[1]); n = n ? n[1] : ''; let team = s[2];
      // teams that ran another maker's entry are part of its block, and the footnote names them
      if(team === 'TMR' || team === 'DMACK'){ n = `${f[3]} drove for ${team === 'TMR' ? 'Tommi Mäkinen Racing' : 'DMACK'} in the ${s[0]} season.`; team = team === 'TMR' ? 'Toyota' : 'M-Sport'; }
      return [s[0], s[1], team, n]; });
    for(let i = sp.length - 1; i > 0; i--) if(sp[i][2] === sp[i - 1][2] && sp[i][0] === sp[i - 1][1] + 1){ sp[i - 1][1] = sp[i][1]; sp[i - 1][3] = sp[i - 1][3] || sp[i][3]; sp.splice(i, 1); } }
  sp = sp || [];
  const l = sp[sp.length - 1]; if((!l || l[1] < yr) && yr > (DBL.on ? WRCDB.db.last.y : 0)){ const t = TEAM_OF[f[2]] || (BADGES[f[2]] ? BADGES[f[2]].name : ''); if(t){ if(l && l[2] === t && l[1] === yr - 1) l[1] = yr; else sp.push([yr, yr, t, '']); } }
  sp.forEach(s => { if(!TEAM_COL[s[2]]) TEAM_COL[s[2]] = ['', '000000', nameBadge(s[2])]; });
  return [f[0], f[1], f[2], f[3], sp];
}
function teamData(doc, from){ const yr = docYear(doc), notes = [], rows = cardField(doc).map(f => teamRow(f, yr)), first = Math.min(...rows.flatMap(r => r[4].map(s => s[0])), yr - 4), y0 = from || Math.max(first, yr - 21);
  rows.forEach(r => r[4] = r[4].filter(s => s[1] >= y0).map(s => { const o = [Math.max(s[0], y0), s[1], s[2]]; if(s[3]){ let i = notes.indexOf(s[3]); if(i < 0){ notes.push(s[3]); i = notes.length - 1; } o.push(i + 1); } return o; }));
  return {season:yr, from:y0, cls:yr >= 2027 ? 'WRC1' : 'RALLY1', rows, notes}; }

/* ---------- last edition's result ---------- */
const isResultT = b => b.type === 'table' && /^(20\d\d|19\d\d) RALLY RESULT$/i.test(titleOf(b));
function resultGrid(ed){ const e = [12, '000000'], all = {t:e, l:e, b:e, r:e}, w = [13.5, 12.1, 10.2, 40.5, 23.7];
  return {type:'table', width:53, size:9, cols:w, rows:[[C(`${ed.y} RALLY RESULT`, {span:5, fill:ORANGE, color:'000000', bold:true, bd:all})], ...ed.rows.map(r => [C(String(r.pos), {bd:all, nw:true}), C('', {badge:nameBadge(r.car).replace(/^gr$/, 'toyota'), bd:all, nw:true}), C('', {flag:histPerson(r.name).flag || r.flag, bd:all, nw:true}), C(fixSpell(esc(r.name)), {align:'left', bd:all, nw:true}), C(r.t, {align:'right', bd:all, nw:true})])]}; }

/* ---------- the tables that follow the driver cards ---------- */
/* championship and team history tables made here keep one row per card; what is typed in a row stays */
function syncFollow(doc){
  if(!DBL.on) return false; const F = cardField(doc); if(!F.length) return false; let changed = false;
  doc.blocks.forEach((b, i) => {
    if(b.follow === 'cd'){ const I = champInfo(b); if(!I) return; const have = new Map(b.rows.slice(I.h + 1).map(r => [hkey(r.map(c => plain(c.html)).find((t, j) => j > 1 && /\p{L}{2}/u.test(t)) || ''), r])), keys = new Set(F.map(f => hkey(f[3])));
      if(F.every(f => have.has(hkey(f[3]))) && [...have.keys()].every(k => keys.has(k))) return;
      const g = champFresh(doc), fresh = g.rows.slice(2); if(docYear(doc) !== I.y || fresh[0].length !== (b.rows[I.h + 1] || fresh[0]).length) return;
      const nm = r => hkey(plain(r[4].html)); b.rows = [...b.rows.slice(0, I.h + 1), ...fresh.map(r => have.get(nm(r)) ? (have.get(nm(r))[0].html = r[0].html, have.get(nm(r))) : r)]; if(Array.isArray(b.heights)) delete b.heights; changed = true; }
    if(b.follow === 'season'){ const I = champInfo(b); if(!I || I.y !== docYear(doc)) return;   // the line-up of the season stays; a card that is not in it gets a row
      const who = r => whoKey(plain((cellAt(r, 4) || {}).html || '')), C0 = new Set(F.map(f => whoKey(f[3]))), n0 = b.rows.length;
      b.rows = b.rows.filter((r, k) => k <= I.h || !r[0].card || C0.has(who(r)) || r.slice(5).some(c => plain(c.html)));   // a row that came with a card goes with it, as long as it is empty
      if(b.rows.length !== n0){ changed = true; if(Array.isArray(b.heights)) delete b.heights; if(!WRCDB.standings(I.y, dbCut(doc)).length) b.rows.slice(I.h + 1).forEach((r, k) => r[0].html = String(k + 1)); }
      const have = new Set(b.rows.slice(I.h + 1).map(who)), miss = F.filter(f => !have.has(whoKey(f[3]))); if(!miss.length) return;
      const g = champFresh(doc, miss), n = b.rows.length - I.h - 1, run = g.rows.slice(2); if(run[0].length !== b.rows[I.h + 1].length) return;
      run.forEach((r, j) => { r[0].card = 1; if(!WRCDB.standings(I.y, dbCut(doc)).length) r[0].html = String(n + j + 1); b.rows.push(r); }); if(Array.isArray(b.heights)) delete b.heights; changed = true; }
    if(b.follow === 'team' && isTeamT(b)){ const nm = r => hkey(plain(r[3].html)), have = new Map(b.rows.slice(1).map(r => [nm(r), r])), keys = new Set(F.map(f => hkey(f[3])));
      if(F.every(f => have.has(hkey(f[3]))) && [...have.keys()].every(k => keys.has(k))) return;
      const T = teamData(doc), g = teamHistGrid(T); g.follow = 'team'; g.id = b.id; doc.blocks[i] = g; const n = doc.blocks[i + 1]; if(n && n.type === 'text' && n.follow === 'notes') n.html = notesHtml(T.notes); changed = true; }
  });
  return changed;
}
const notesHtml = N => '<div><br></div>' + N.map((n, k) => `<div>[${k + 1}] ${esc(n)}</div>`).join('');

/* ---------- the whole document ---------- */
/* changes only the cells that are wrong or empty, so the look of a table stays. rep.ch: [who, what, was, now] */
function dbFillTables(doc, rep){
  const R = rallyHist(doc), yr = docYear(doc), cut = dbCut(doc), done = new Set();
  const put = (c, v, fill, who, what) => { const t = plain(c.html); if(t === v || (t && c.fill && c.fill === c.color)) return; if(t) rep.ch.push([who, what, t, v || 'blank']); else rep.n++; c.html = esc(v); if(fill !== null) c.fill = fill; };
  const field = cardField(doc);
  doc.blocks.slice().forEach(b => {
    const i = doc.blocks.indexOf(b); if(b.type !== 'table' || !b.rows || !b.rows.length || i < 0) return;
    const h = histHead(b), heads = h < 0 ? [] : gridOfRow(b.rows[h]), txt = heads.map(o => plain(o.c.html)), nameIn = r => r.slice(1).map(c => plain(c.html)).find(t => /\p{L}{2}/u.test(t)) || '';
    const isNew = h >= 0 && (b.rows[h][1] || {}).span === 3;
    // results and starting positions in this rally
    const kind = txt.includes('Best') ? 'res' : txt.includes('Lowest') && txt.includes('Highest') ? 'start' : '';
    if(kind && R && isNew){
      let t = b; const Y = txt.filter(x => /^\d{4}$/.test(x)).map(Number), newest = R.years[R.years.length - 1];
      if(!Y.length || !Y.includes(newest)){ // the last edition is missing: laid out again with today's years, keeping what was typed
        const F = histField(b), keys = F.map(f => hkey(f[3])), first = R.years.find(y => keys.some(k => (R.res[k] || {})[y])), ys = (first ? R.years.filter(y => y >= first) : R.years.slice(-4)).slice(-20);
        t = {...histGrid(kind, F, ys, R), id:b.id, width:b.width, size:b.size};
        t.rows.slice(1).forEach((r, k) => { const o = b.rows[h + 1 + k]; if(!o || hkey(nameIn(o)) !== hkey(nameIn(r))) return; ys.forEach((y, j) => { const at = (heads.find(q => plain(q.c.html) === String(y)) || {}).at, oc = at === undefined ? null : cellAt(o, at); if(oc && plain(oc.html) && !plain(r[4 + j].html)) Object.assign(r[4 + j], {html:oc.html, fill:oc.fill || ''}); }); });
        doc.blocks[i] = t; rep.n++; }
      else b.rows.slice(h + 1).forEach(r => { const who = nameIn(r), k = hkey(who); if(!who) return; const w = kind === 'res' ? R.res[k] || {} : R.start[k] || {}, all = {...w};
        heads.forEach(o => { const y = plain(o.c.html); if(!/^\d{4}$/.test(y)) return; const c = cellAt(r, o.at); if(!c) return; const was = plain(c.html), v = w[y] || ''; if(was) all[y] = all[y] && all[y].trim() ? all[y] : was;
          if(!v || !v.trim() || sameRes(was, v) || (/^(DNS|WD|DSQ)$/.test(was) && isOut(v)) || (was && kind === 'start' && !/\*|RET|DNF/.test(was))) { if(was) all[y] = was; return; }
          put(c, v, kind === 'res' ? histFill(v) : startFill(v, b), who, (kind === 'res' ? 'Result ' : 'Start ') + y); });
        if(kind === 'start') Object.keys(all).forEach(y => { const o = heads.find(q => plain(q.c.html) === y), c = o && cellAt(r, o.at); if(c) all[y] = plain(c.html); });
        const nums = Object.values(all).filter(v => kind === 'res' ? cellNum(v) : /^\d+$/.test(v)), tail = heads.slice(-2).map(o => cellAt(r, o.at)); if(tail.some(c => !c)) return;
        if(kind === 'res'){ const best = nums.sort((a, c) => cellNum(a) - cellNum(c) || a.length - c.length)[0] || '-', n = Math.max(R.dnfs[k] || 0, Object.values(all).filter(isOut).length), was = plain(tail[1].html);
          if(cellNum(best)) put(tail[0], best, best === '-' ? '' : histFill(best), who, 'Best'); if(n && cellNum(was) < n) put(tail[1], String(n), null, who, 'DNFs/SRs'); }
        else if(nums.length){ const N = nums.map(Number), up = b.rows.slice(h + 1).some(q => { const T = heads.slice(-2).map(o => +plain((cellAt(q, o.at) || {}).html || '')); return T[0] > T[1] && T[1]; }); put(tail[0], String(up ? Math.max(...N) : Math.min(...N)), null, who, 'Lowest'); put(tail[1], String(up ? Math.min(...N) : Math.max(...N)), null, who, 'Highest'); } });
      done.add(kind === 'res' ? 'results' : 'starting positions'); return;
    }
    // lasts
    if(txt.includes('Last Win') && txt.includes('Last Podium') && isNew){ const H = txt.slice(2);
      b.rows.slice(h + 1).forEach(r => { const who = nameIn(r); if(!who || r.length < 4 + H.length) return; const L = lastsOf(who, H, doc); if(!L) return;
        L.v.forEach((v, j) => { const c = r[4 + j], was = plain(c.html); if(!v && !was && !c.fill) c.fill = 'CCFFCC'; if(was.toLowerCase() === v.toLowerCase() || (!v && was)) return; if(/DNF/.test(H[j]) && was){ const q = WRCDB.evOfText(was, rallyId), n = WRCDB.evOfText(v, rallyId); if(q && n && q.i >= n.i && q.i < cut) return; }
          put(c, v, v ? '' : 'CCFFCC', who, H[j]); if(/DNF/.test(H[j]) && L.guess) rep.check.push(`${who}: ${v} is taken as a restart, because of the time lost there.`); }); });
      done.add('lasts'); return; }
    const tl = b.rows.findIndex(r => r.some(c => plain(c.html) === 'Team') && r.some(c => plain(c.html) === 'Last Win'));
    if(tl >= 0 && h < 0){ const H = b.rows[tl].map(c => plain(c.html)).slice(1); b.rows.slice(tl + 1).forEach(r => { if(r.length < 3 + H.length) return; const nm = plain(r[2].html), second = /WRT ?2|^gazoo racing toyota/i.test(nm), make = /hyundai/i.test(nm) ? 'Hyundai' : /toyota/i.test(nm) ? 'Toyota' : /ford|m-sport/i.test(nm) ? 'Ford' : ''; if(!make) return;
        const L = WRCDB.makeLasts(make, cut, second); H.forEach((x, j) => { const c = r[3 + j], was = plain(c.html), e = L[x]; if(!e) return; const q = WRCDB.evOfText(was, rallyId), v = WRCDB.evName(e); if(was.toLowerCase() === v.toLowerCase() || (q && q.i >= e.i && q.i < cut)) return; put(c, v, was ? null : '', nm, x); }); });
      done.add('constructor lasts'); return; }
    // championship
    const I = champInfo(b);
    if(I){ const cols = flagCols(I); if(I.kind === 'cd'){ const have = new Set(); b.rows.slice(I.h + 1).forEach(r => { const who = r.slice(2).map(c => plain(c.html)).find(t => /\p{L}{2}/u.test(t)) || ''; if(!who) return; have.add(hkey(who)); const p = dbWho(who); if(p == null) return; const s = WRCDB.seasonRow(I.y, p, I.y === yr ? cut : WRCDB.cutAt('', I.y + 1));
          cols.forEach(([at, k]) => { const c = cellAt(r, at); if(c && k >= 0 && s.cells[k] && !sameRes(plain(c.html), s.cells[k]) && plain(c.html) + '*' !== s.cells[k]) put(c, s.cells[k], resFill(s.cells[k].replace('*', ''), champPts(I.y)), who, 'Championship table'); });
          if(s.total !== ''){ put(cellAt(r, I.tot), s.total, null, who, 'Points'); put(r[0], s.pos, null, who, 'Ranking'); } });
        if(I.y === yr){ const g = champFresh(doc), miss = g.rows.slice(2).filter(r => !have.has(hkey(plain(r[4].html)))); if(miss.length && miss[0].length === b.rows[I.h + 1].length){ miss.forEach(r => { if(!/\d/.test(plain(r[6 + cols.length - 1] ? r[6 + cols.length - 1].html : ''))) r[0].html = String(b.rows.length - I.h); b.rows.push(r); rep.n++; }); if(Array.isArray(b.heights)) delete b.heights; } }
        if(WRCDB.standings(I.y, cut).length) b.rows = [...b.rows.slice(0, I.h + 1), ...champSort(b.rows.slice(I.h + 1).map(r => Object.assign([plain(r[0].html)], {r}))).map(x => x.r)]; }
      else { const M = WRCDB.makers(I.y, I.y === yr ? cut : WRCDB.cutAt('', I.y + 1)); b.rows.slice(I.h + 1).forEach(r => { const nm = r.slice(1).map(c => plain(c.html)).find(t => /\p{L}{2}/u.test(t)) || '', m = M.find(m => (makerName(m.key, I.y) || [])[2] === nm || m.key === nm); if(!m) return;
          cols.forEach(([at, k]) => { const c = cellAt(r, at); if(c && k >= 0 && m.cells[k]) put(c, m.cells[k], resFill(m.cells[k], 99), nm, 'Constructors table'); }); put(cellAt(r, I.tot), String(m.total), null, nm, 'Points'); put(r[0], m.pos, null, nm, 'Ranking'); }); }
      done.add('championship'); return; }
    // team history: drivers who have a card but no row yet
    if(isTeamT(b)){ const ys = b.rows[0].map(c => +plain(c.html)).filter(y => y > 1900), have = new Set(b.rows.slice(1).map(r => hkey(nameIn(r)))), miss = field.filter(f => !have.has(hkey(f[3])));
      if(miss.length && ys[ys.length - 1] === yr){ const T = teamData(doc, ys[0]); T.rows = T.rows.filter(r => !have.has(hkey(r[3]))); T.rows.forEach(r => r[4].forEach(s => s.length = 3)); teamHistGrid(T).rows.slice(1).forEach(r => { b.rows.push(r); rep.n++; }); if(Array.isArray(b.heights)) delete b.heights; tidyHist(b); }
      done.add('team history'); return; }
    // last year's result
    if(isResultT(b)){ const ed = WRCDB.lastEdition(rallyId(docRally(doc)), yr, Math.max(3, b.rows.length - 1)); if(!ed) return; const filled = b.rows.slice(1).some(r => r.slice(1).some(c => plain(c.html)));
      if(filled && +titleOf(b).slice(0, 4) === ed.y){ done.add('last result'); return; } doc.blocks[i] = {...resultGrid(ed), id:b.id}; rep.n++; done.add('last result'); }
  });
  return [...done];
}
function dbFillAll(doc){
  const rep = {n:0, ch:[], check:[], none:[]};
  doc.blocks.forEach(b => { if(b.type !== 'driver') return; const n = plain(b.drv); if(!/\p{L}{2}/u.test(n) || /^driver name$/i.test(n)) return; if(!dbFillCard(b, doc, rep)) rep.none.push(n); });
  syncCardTables(doc); rep.done = dbFillTables(doc, rep);
  // past winners and the all-time lists are laid out as a whole
  const wi = doc.blocks.findIndex(isWinT), rid = rallyId(docRally(doc));
  if(wi >= 0 && rid){ const cur = doc.blocks[wi], best = bestWinners(rid, docYear(doc)), same = rallyId(plain(cur.rows[0][0].html)) === rid && winYears(cur).length; if(best && (!same || winLast(cur) < winLast(best))){ doc.blocks[wi] = {...best, id:cur.id}; rep.n++; rep.done.push('past winners'); }
    else if(same && winMarkIn(cur, doc, rep)) rep.done.push('past winners'); }
  // the all-time table is only redrawn when a figure in it is out of date or a driver of this document is missing from it
  doc.blocks.forEach((b, i) => { if(!isAtT(b)) return; rep.done.push('all-time'); const g = alltimeGrid('drivers', doc); if(!g) return;
    const key = r => r[0] + '|' + hkey(r[1]), now = atRead(g), m = new Map(atRead(b).map(r => [key(r), r])), F = new Set(docField(doc).map(f => hkey(f[3]))), diff = now.filter(r => m.has(key(r)) && m.get(key(r))[3] !== r[3]), fresh = now.filter(r => !m.has(key(r)) && F.has(hkey(r[1])));
    if(!diff.length && !fresh.length) return; diff.forEach(r => rep.ch.push([r[1], r[0], m.get(key(r))[3], r[3]])); rep.n += fresh.length; doc.blocks[i] = {...sameLook(b, g), id:b.id}; });
  return rep;
}
function dbReport(rep, what){
  const list = rep.ch.length ? `<div class="it" style="margin-top:14px">Figures that were different</div><div style="max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:8px"><table style="width:100%;border-collapse:collapse;font-size:12.5px"><tr style="text-align:left;background:#f4f5f7"><th style="padding:6px 10px">Driver</th><th>Where</th><th>Was</th><th>Now</th></tr>${rep.ch.map(c => `<tr style="border-top:1px solid var(--line)"><td style="padding:5px 10px"><b>${esc(c[0])}</b></td><td>${esc(c[1])}</td><td>${esc(c[2])}</td><td><b>${esc(c[3])}</b></td></tr>`).join('')}</table></div>` : '';
  const notes = [...rep.none.map(n => DBL.on ? `${n} has no WRC starts in the database, so that card keeps what you typed.` : ''), ...new Set(rep.check)].filter(Boolean);
  openModal(what, `<div>${rep.n + rep.ch.length ? `Filled ${rep.n} empty or new ${rep.n === 1 ? 'place' : 'places'} and changed ${rep.ch.length} ${rep.ch.length === 1 ? 'figure' : 'figures'}.` : 'Everything was already up to date.'} ${DBL.on ? `Figures count up to ${esc(DBL.info.last)}${dbCut(D) < 1e9 ? ', without this rally and later ones' : ''}.` : 'The results database is not connected, so the figures on the cards stay as they are.'}</div>${list}
    ${notes.length ? `<div class="it" style="margin-top:14px">Worth a look</div><ul style="margin:0;padding-left:18px">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`,
    `<button class="btn" id="dbUndo">Undo all of it</button><button class="btn primary" id="dbOk">Keep</button>`);
  $('#dbOk').onclick = closeModal; $('#dbUndo').onclick = () => { closeModal(); undo(); toast('Put back as it was'); };
}
function dbUpdateAll(){ if(!DBL.on) return toast('The results database is not connected.', true); let rep; commit(() => { rep = dbFillAll(D); }); dbReport(rep, 'Updated from the results database'); }
function dbUpdateCard(b){ if(!DBL.on) return toast('The results database is not connected.', true); const rep = {n:0, ch:[], check:[], none:[]}; let ok; commit(() => { ok = dbFillCard(b, D, rep); });
  if(!ok) return toast(`${plain(b.drv) || 'This driver'} is not in the results database.`, true); rep.ch.length ? dbReport(rep, plain(b.drv)) : toast(rep.n ? 'Card filled from the database' : 'The card was already up to date'); }
/* every table for this document's drivers that is not in it yet, at the end */
/* a new project takes over the tables of its layout with today's figures: the championship of its own season, that season's teams
   in the lasts, and the newest all-time lists. Tables that already belong to the season stay */
function dbRenew(doc){
  const team = doc.blocks.findIndex(isTeamT); if(team >= 0 && +plain(doc.blocks[team].rows[0][doc.blocks[team].rows[0].length - 1].html) !== docYear(doc) && cardField(doc).length){   // last season's teams
    const t = teamData(doc), g = {...teamHistGrid(t), follow:'team', id:uid()}, n = doc.blocks[team + 1], h = doc.blocks[team - 1]; doc.blocks[team] = g; if(n && n.type === 'text') Object.assign(n, {html:notesHtml(t.notes), follow:'notes'}); if(h && /TEAM HISTORY/i.test(plain(h.html || ''))) h.html = `TEAM HISTORY FOR ${t.cls} DRIVERS FOR THE ${t.season} SEASON`; }
  const yr = docYear(doc), bl = doc.blocks, T = g => ({...g, id:uid()});
  if(WRCDB.rounds(yr).length) for(const [kind, g] of [['cd', champSeason(doc)], ['cm', makersFresh(doc)]]){ if(!g) continue;
    const i = bl.findIndex(b => (champInfo(b) || {}).kind === kind); if(i >= 0){ if(champInfo(bl[i]).y !== yr) bl[i] = T(g); continue; }
    const k = bl.findIndex((b, n) => b.type === 'heading' && tableKind(plain(b.html)) === kind && bl[n + 1] && bl[n + 1].type === 'table'); if(k >= 0){ bl.splice(k, 2, T(g)); if(kind === 'cm' && bl[k - 1] && bl[k - 1].type === 'table') bl.splice(k, 0, {id:uid(), type:'spacer', h:14}); } }
  const R = rallyHist(doc), F = cardField(doc), keys = F.map(f => hkey(f[3])), first = R && R.years.find(y => keys.some(k => (R.res[k] || {})[y])), ys = R ? (first ? R.years.filter(y => y >= first) : R.years.slice(-4)).slice(-20) : [];
  bl.forEach((b, i) => { if(b.type !== 'table') return; const ht = histHeadTxt(b), kind = /\|Best\|/.test(ht) ? 'res' : /\|Lowest\|/.test(ht) ? 'start' : '';
    if(kind){ if(R && F.length) bl[i] = {...T(histGrid(kind, F, ys, R)), width:b.width, size:b.size}; }   // the years these drivers were there
    else if(/Team\b[^|]*\|Last Win\|/.test(b.rows.slice(0, 2).map(r => '|' + r.map(c => plain(c.html)).join('|') + '|').join(''))){ const g = lastsGrid('', false, ['Last Win','Last Podium','Last Points','Last DNF/SR','Last Rally Led','Last 1-2 Finish'], makerLastRows(doc)); g.rows.shift(); if(g.rows.length > 1) bl[i] = T(sameLook(b, {...g, size:6.5})); }
    else if(/^Most /.test(titleOf(b))){ const g = alltimeGrid(isAtT(b) ? 'drivers' : 'teams', doc); if(g) bl[i] = T(sameLook(b, g)); } });
}
function dbAddTables(doc){
  const has = f => doc.blocks.some(f), add = [], h = (t, size = 12) => ({id:uid(), type:'heading', html:t.split('<br>').map(esc).join('<br>'), size, align:'center'}), brk = l => ({id:uid(), type:'pagebreak', ...(l === undefined ? {} : {landscape:l})}), T = (b) => ({...b, id:uid()}), made = [];
  const rn = docRally(doc).replace(/\s*20\d\d\s*$/, '').toUpperCase(), R = rallyHist(doc), F = cardField(doc), yr = docYear(doc); if(!F.length) return [];
  const hh = (b, re) => b.type === 'table' && re.test(histHeadTxt(b));
  const champ = []; if(WRCDB.rounds(yr).length){ if(!has(b => (champInfo(b) || {}).kind === 'cd')){ champ.push(T(champSeason(doc))); made.push("drivers' championship"); } if(!has(b => (champInfo(b) || {}).kind === 'cm')){ const m = makersFresh(doc); if(m){ if(champ.length) champ.push({id:uid(), type:'spacer', h:14}); champ.push(T(m)); made.push("constructors' championship"); } } }
  if(champ.length) add.push(brk(true), ...champ);
  const rl = [], tail = []; if(R){ const keys = F.map(f => hkey(f[3])), first = R.years.find(y => keys.some(k => (R.res[k] || {})[y])), ys = (first ? R.years.filter(y => y >= first) : R.years.slice(-4)).slice(-20);
    if(!has(b => hh(b, /\|Best\|/))){ rl.push(h('DRIVER RESULTS IN THIS RALLY – ' + rn), T(histGrid('res', F, ys, R))); made.push('results in this rally'); }
    if(!has(b => hh(b, /\|Lowest\|/))){ rl.push(h('DRIVER STARTING POSITION IN THIS RALLY (LEG 1) – ' + rn), T(histGrid('start', F, ys, R))); made.push('starting positions'); } }
  if(!has(b => hh(b, /\|Last Win\|/))){ const H = ['Last Win','Last Podium','Last Points','Last DNF/SR','Last Rally Led','Last Stage Win'], g = lastsGrid('', true, H, F.map(f => { const L = lastsOf(f[3], H, doc); return [f[0], f[1], f[2], f[3], L ? L.v : H.map(() => '')]; }));
    const tg = lastsGrid('', false, ['Last Win','Last Podium','Last Points','Last DNF/SR','Last Rally Led','Last 1-2 Finish'], makerLastRows(doc));
    g.rows.shift(); tg.rows.shift(); g.size = 6.5; tg.size = 6.5; rl.push(h('DRIVER AND CONSTRUCTOR LASTS'), T(g), ...(tg.rows.length > 1 ? [{id:uid(), type:'spacer', h:10}, T(tg)] : [])); made.push('lasts'); }
  if(!has(b => b.type === 'table' && /^Most /.test(titleOf(b)))){ const g = alltimeGrid('drivers', doc), c = alltimeGrid('teams', doc); if(g) tail.push(h('ALL-TIME STATISTICS<br>DRIVERS'), T(g)); if(c) tail.push(h('ALL-TIME STATISTICS<br>CONSTRUCTORS'), T(c)); made.push('all-time lists'); }
  if(rl.length) add.push(brk(true), ...rl); if(tail.length) add.push(brk(false), ...tail);
  if(!has(isTeamT)){ const t = teamData(doc), g = teamHistGrid(t); g.follow = 'team'; const L = [h(`TEAM HISTORY FOR ${t.cls} DRIVERS FOR THE ${yr} SEASON`, 18), T(g), {id:uid(), type:'text', html:notesHtml(t.notes), size:8, align:'left', follow:'notes'}];
    // on a page of its own before the driver cards
    const at = doc.blocks.findIndex(b => b.type === 'driver'), p = doc.blocks[at - 1]; if(p && p.type === 'pagebreak' && !p.auto){ if(p.landscape === undefined) p.landscape = doc.blocks.slice(0, at - 1).reduce((l, b) => b.type === 'pagebreak' && b.landscape !== undefined ? !!b.landscape : l, !!doc.settings.landscape); doc.blocks.splice(at - 1, 0, brk(true), ...L); } else doc.blocks.splice(at, 0, brk(true), ...L, brk(false)); made.push('team history'); }
  if(!has(isResultT)){ const ed = WRCDB.lastEdition(rallyId(docRally(doc)), yr, 3); if(ed){ const at = doc.blocks.findIndex(b => b.type === 'infobox'), dr = doc.blocks.findIndex(b => b.type === 'driver'); doc.blocks.splice(at >= 0 ? at + 1 : Math.max(0, dr), 0, T(resultGrid(ed))); made.push(ed.y + ' result'); } }
  doc.blocks.push(...add); return made;
}
function makerLastRows(doc){ const cut = dbCut(doc), H = ['Last Win','Last Podium','Last Points','Last DNF/SR','Last Rally Led','Last 1-2 Finish'], yr = docYear(doc), brands = [...new Set(cardsInOrder(doc).map(f => f[2]))], old = (HIST.lasts || {}).teams || [];
  const one = (c, make, second, any) => { const L = WRCDB.makeLasts(make, cut, second, any); return [null, ...c, H.map(h => L[h] ? WRCDB.evName(L[h]) : '')]; }, out = [];
  // a team in its first season has no lasts yet: soft green all along, like a driver who never won
  if(yr >= 2027){ for(const [k, make, any] of [['toyota', 'Toyota'], ['ford', 'Ford'], ['lancia', 'Lancia', true], ['skoda', 'Skoda', true], ['rallyone'], ['hyundai', 'Hyundai']]) if(brands.includes(k)) out.push(make ? one(CM27[k], make, false, any) : [null, ...CM27[k], H.map(() => '')]); }
  else { if(brands.some(b => b === 'toyota' || b === 'gr')) out.push(one(CM.Toyota, 'Toyota')); if(brands.includes('hyundai')) out.push(one(CM.Hyundai, 'Hyundai')); if(brands.includes('ford')) out.push(one(CM['M-Sport'], 'Ford')); if(yr >= 2025 && brands.includes('toyota')) out.push(one(CM['Toyota-2'], 'Toyota', true)); }
  return out; }
function dbAddAll(){ if(!DBL.on) return toast('The results database is not connected.', true); if(!cardField(D).length) return toast('Add driver cards first: the tables are made for the drivers in the document.', true);
  let made; commit(() => { made = dbAddTables(D); }); toast(made.length ? 'Added ' + made.join(', ') : 'All of them are already in this document'); }
/* the section in the Document panel */
function dbPanel(){
  const n = D.blocks.filter(b => b.type === 'driver').length;
  return DBL.state === 'on' ? `<div class="row"><button class="sbtn acc" data-act="dbAll">Update everything</button><button class="sbtn" data-act="dbTables">Add missing tables</button><button class="sbtn" data-act="elImport">Import entry list…</button></div>
      <div class="muted" style="margin-top:6px">Cards and tables are filled for the ${n} driver${n === 1 ? '' : 's'} in this document. New cards get their figures by themselves.<br>Connected to ${esc(DBL.src)}: ${DBL.info.n} rallies, the latest is ${esc(DBL.info.last)}${DBL.info.imports ? `, with ${DBL.info.imports} imported sheet${DBL.info.imports === 1 ? '' : 's'}` : ''}.</div>
      <div class="row" style="margin-top:6px"><button class="sbtn" data-act="dbFile">Use another copy…</button>${DBL.own ? '<button class="sbtn" data-act="dbForget">Back to the usual one</button>' : ''}</div>`
    : DBL.state === 'wait' ? '<div class="muted">Opening the results database…</div>'
    : `<div class="muted" style="margin-bottom:8px">Not connected. Choose Powerslide_WRC_Results_Database.html once and this browser remembers it.</div><div class="row"><button class="sbtn acc" data-act="dbFile">Choose the file…</button><button class="sbtn" data-act="elImport">Import entry list…</button></div>`;
}

/* =========================================================
   ENTRY LISTS: paste one, or open an Excel, CSV, Word or PDF file; the ticked drivers become driver cards
   ========================================================= */
let EL = null;
const elBrand = e => /gazoo racing toyota|wrt ?2|wrt ng/i.test(e.team) && docYear(D) >= 2027 ? 'gr' : (nameBadge(e.car) || nameBadge(e.team)).replace(/^gr$/, 'toyota');
/* of two spellings of one name, the one with its accents */
const elSpell = (a, b) => hkey(a) === hkey(b) && (b.match(/[^\x00-\x7f]/g) || []).length > (a.match(/[^\x00-\x7f]/g) || []).length ? b : a;
const elCard = name => { const k = hkey(name), p = dbWho(name); return D.blocks.find(b => b.type === 'driver' && (hkey(b.drv) === k || (p != null && dbWho(b.drv) === p))); };
const elLib = name => { const k = hkey(name), p = dbWho(name); return Object.values(LIBDATA.drivers || {}).find(d => hkey(d.name) === k || (p != null && dbWho(d.name) === p)); };
const elKind = e => WRCDB.Entries.isTopClass(e) ? 'Top class' : (/\b(wrc ?[23]|jwrc|junior|rally ?[2-5]|rc ?[2-5])\b/i.exec(e.cls + ' ' + e.car) || ['', 'Other'])[1].replace(/\s+/g, '').replace(/^rally/i, 'Rally').replace(/^(rc|wrc|jwrc)/i, x => x.toUpperCase());
function elPrepare(R, from){
  if(!R.entries.length) throw new Error('No drivers were found in that. Copy the whole table, with the car numbers, or try the Excel, Word or PDF file.');
  if(DBL.on) WRCDB.Entries.turn(R.entries);
  EL = {from, list:R.entries.map(e => { const p = dbWho(e.drv), a = DBL.on ? WRCDB.about(p) : null, lib = elLib(e.drv), card = elCard(e.drv), co = e.co && DBL.on ? WRCDB.coName(e.co) : null;
    const name = card ? plain(card.drv) : lib ? lib.name : a ? fixSpell(a.name) : e.drv;
    return {...e, name, drvFlag:(card && card.drvFlag) || (lib && lib.flag) || (a && a.flag) || e.drvFlag || nameFlag(e.drv), co:co ? elSpell(fixSpell(co.name), e.co) : fixSpell(e.co), coFlag:e.coFlag && !/^GB/.test(e.coFlag) ? e.coFlag : (co && co.flag) || e.coFlag || nameFlag(e.co), kind:elKind(e), a, lib, card, on:false}; })};
  const top = EL.list.some(e => e.kind === 'Top class'); EL.list.forEach(e => e.on = top ? e.kind === 'Top class' : EL.list.length <= 20 || !!e.card);
}
let ELF = false;   // the list is for a project the wizard has just made
function entryDialog(fresh){
  EL = null; ELF = fresh === true; const rid = rallyId(docRally(D)), yr = docYear(D), saved = DBL.on ? WRCDB.lists().filter(l => l.ent && l.ent.length) : [];
  openModal('Import entry list', `<div class="muted" style="margin-bottom:10px">Copy the entry list from a web page or a PDF and paste it here, or open the file. The drivers you tick become driver cards.</div>
    <textarea class="inp" id="elText" rows="7" placeholder="Paste the entry list here (Ctrl+V)" style="height:132px;flex:none;padding-top:8px;resize:vertical;font:12px/1.45 ui-monospace,Consolas,monospace"></textarea>
    <div class="row" style="margin-top:8px"><button class="btn primary" id="elRead">Read the list</button><button class="btn" id="elFile">Open a file…</button><span class="muted">Excel, CSV, Word, PDF or text</span></div>
    ${saved.length ? `<div class="it" style="margin-top:16px">Entry lists kept in the results database</div><div class="row">${saved.map((l, i) => `<button class="sbtn${l.y === yr && WRCDB.has(rid) && l.hid === rid ? ' acc' : ''}" data-els="${i}">${esc(l.title)} · ${l.ent.length}</button>`).join('')}</div>` : ''}
    <div id="elErr" style="color:var(--bad);margin-top:10px"></div>`, '', true);
  const go = async (f, from) => { try{ elPrepare(await f(), from); elReview(); }catch(err){ $('#elErr').textContent = err.message; } };
  let html = ''; const t = $('#elText'); setTimeout(() => t.focus(), 30);
  t.onpaste = e => { html = e.clipboardData.getData('text/html') || ''; const tx = e.clipboardData.getData('text/plain'); if(e.clipboardData.files.length && !tx){ e.preventDefault(); const f = e.clipboardData.files[0]; return go(() => WRCDB.Entries.read(f), f.name); } setTimeout(() => go(() => WRCDB.Entries.paste(t.value, html), 'the pasted list'), 0); };
  t.oninput = e => { if(e.inputType !== 'insertFromPaste') html = ''; };
  const file = f => { $('#elErr').textContent = ''; $('#elFile').textContent = 'Reading ' + f.name + '…'; go(() => WRCDB.Entries.read(f), f.name).then(() => { if($('#elFile')) $('#elFile').textContent = 'Open a file…'; }); };
  t.ondragover = e => e.preventDefault(); t.ondrop = e => { const f = e.dataTransfer.files[0]; if(f){ e.preventDefault(); e.stopPropagation(); file(f); } };
  $('#elRead').onclick = () => go(() => WRCDB.Entries.paste(t.value, html), 'the pasted list');
  $('#elFile').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.xlsx,.xlsm,.csv,.tsv,.txt,.docx,.pdf,.html,.htm'; i.onchange = () => i.files[0] && file(i.files[0]); i.click(); };
  $$('[data-els]').forEach(b => b.onclick = () => { const l = saved[+b.dataset.els]; go(() => ({entries:l.ent.map(x => ({...x}))}), l.title); });
}
function elReview(){
  const L = EL.list, kinds = [...new Set(L.map(e => e.kind))], tables = !D.blocks.some(b => b.type === 'table' && (champInfo(b) || isTeamT(b) || /\|(Best|Last Win)\|/.test(histHeadTxt(b)))), others = D.blocks.filter(b => b.type === 'driver' && /\p{L}{2}/u.test(plain(b.drv)) && plain(b.drv) !== 'Driver Name' && !L.some(e => e.card === b));
  openModal('Check the entry list', `<div class="muted" style="margin-bottom:8px">${L.length} drivers read from ${esc(EL.from)}. Correct anything that is wrong, then import the ticked ones.</div>
    <div class="row" style="margin-bottom:8px">${kinds.map(k => `<button class="sbtn" data-elk="${esc(k)}">${esc(k)} · ${L.filter(e => e.kind === k).length}</button>`).join('')}<button class="sbtn" data-elk="*">All</button><button class="sbtn" data-elk="">None</button><span class="muted" id="elN"></span></div>
    <div style="max-height:50vh;overflow:auto;border:1px solid var(--line);border-radius:8px"><table class="elt"><tr><th></th><th>No</th><th colspan="2">Driver</th><th colspan="2">Co-driver</th><th>Car</th><th>Class</th><th>Known from</th></tr>
      ${L.map((e, i) => `<tr><td><input type="checkbox" data-eon="${i}" ${e.on ? 'checked' : ''}></td><td><input class="inp" data-ef="${i}|no" value="${esc(e.no)}" style="width:46px"></td>
        <td>${e.drvFlag ? `<img src="${flagSrc(e.drvFlag)}" data-flagcode="${e.drvFlag}" style="width:22px">` : ''}</td><td><input class="inp" data-ef="${i}|name" value="${esc(e.name)}"></td><td>${e.coFlag ? `<img src="${flagSrc(e.coFlag)}" data-flagcode="${e.coFlag}" style="width:22px">` : ''}</td><td><input class="inp" data-ef="${i}|co" value="${esc(e.co)}"></td>
        <td title="${esc(e.team)}">${esc(e.car)}</td><td>${esc(e.cls)}</td><td class="muted">${e.card ? 'card in this document' : e.lib ? 'your driver library' : e.a ? `database: ${e.a.starts} starts, last in ${e.a.last}` : '<b style="color:#b45309">new name</b>'}</td></tr>`).join('')}</table></div>
    <label class="row" style="gap:8px;margin-top:12px"><input type="checkbox" id="elTab" ${(tables || ELF) && DBL.on ? 'checked' : ''} ${DBL.on ? '' : 'disabled'}> Also add the tables this document does not have yet (championship, results, lasts, team history, all-time)</label>
    ${others.length ? `<label class="row" style="gap:8px;margin-top:6px"><input type="checkbox" id="elDrop"> Remove the cards of drivers who are not ticked (now in the document: ${esc(others.map(b => plain(b.drv)).join(', '))})</label>` : ''}`,
    `<button class="btn" id="elBack" style="margin-right:auto">Back</button><button class="btn" id="elCancel">Cancel</button><button class="btn primary" id="elGo">Import</button>`, true);
  const n = () => { const k = L.filter(e => e.on).length; $('#elN').textContent = k + ' ticked'; $('#elGo').textContent = `Import ${k} driver${k === 1 ? '' : 's'}`; $('#elGo').disabled = !k; }; n();
  $('#mBody').onchange = e => { const t = e.target; if(t.dataset.eon !== undefined){ L[+t.dataset.eon].on = t.checked; n(); } };
  $('#mBody').oninput = e => { const t = e.target; if(t.dataset.ef){ const [i, k] = t.dataset.ef.split('|'); L[+i][k] = t.value; if(k === 'name'){ L[+i].card = elCard(t.value); L[+i].lib = elLib(t.value); } } };
  $$('[data-elk]').forEach(b => b.onclick = () => { const k = b.dataset.elk; if(k === '*' || !k) L.forEach(e => e.on = !!k); else { const g = L.filter(e => e.kind === k), on = !g.every(e => e.on); g.forEach(e => e.on = on); } $$('[data-eon]').forEach(c => c.checked = L[+c.dataset.eon].on); n(); });
  const end = () => { $('#mBody').onchange = $('#mBody').oninput = null; };
  $('#elBack').onclick = () => { end(); entryDialog(ELF); }; $('#elCancel').onclick = () => { end(); closeModal(); };
  $('#elGo').onclick = () => { const pick = L.filter(e => e.on), drop = $('#elDrop') && $('#elDrop').checked, tab = $('#elTab').checked; end(); closeModal(); elImport(pick, {drop, tab, fresh:ELF}); };
}
function elImport(pick, o){
  const rep = {n:0, ch:[], check:[], none:[]}; let made = 0, tabs = [];
  commit(() => {
    const isBlank = b => b.type === 'driver' && (!/\p{L}{2}/u.test(plain(b.drv)) || plain(b.drv) === 'Driver Name'), fresh = [], kept = new Set();
    for(const e of pick){
      let b = elCard(e.name);
      if(b){ kept.add(b.id);
        if(e.no && plain(b.num) !== e.no){ rep.ch.push([plain(b.drv), 'Car number', plain(b.num) || 'blank', e.no]); b.num = esc(e.no); }
        if(e.co && hkey(b.co) !== hkey(e.co) && !(dbCo(b.co) && dbCo(b.co) === dbCo(e.co))){ rep.ch.push([plain(b.drv), 'Co-driver', plain(b.co) || 'blank', e.co]); b.co = esc(e.co); b.coFlag = e.coFlag || ''; b.coFlagManual = !!e.coFlag; }
        if(!b.brand) b.brand = elBrand(e); dbFillCard(b, D, rep); continue; }
      const lib = elLib(e.name); b = {...PRESETS.driver(), ...(lib ? driverToBlock(lib) : {drv:esc(e.name), bio:''}), id:uid()}; made++;
      if(!lib){ const p = dbWho(e.name); b.bio = p == null ? PRESETS.driver().bio : dbBio(p, docYear(D)); }
      if(e.no) b.num = esc(e.no); if(e.co && (!lib || hkey(b.co) !== hkey(e.co))){ b.co = esc(e.co); b.coFlag = e.coFlag || ''; }
      if(!b.drvFlag) b.drvFlag = e.drvFlag || ''; b.drvFlagManual = !!b.drvFlag; b.coFlagManual = !!b.coFlag;
      const br = elBrand(e); if(br && !(b.brand === 'gr' && br === 'toyota')) b.brand = br;
      if(!dbFillCard(b, D)) { rep.none.push(e.name); Object.assign(b, {stats:PRESETS.driver().stats}); } fresh.push(b); }
    fresh.splice(0, fresh.length, ...stdOrder(fresh.map(b => stdCard(b, docYear(D))), docYear(D)));
    if(o.drop) D.blocks = D.blocks.filter(b => b.type !== 'driver' || kept.has(b.id));
    D.blocks = D.blocks.filter(b => !isBlank(b) || !fresh.length);
    const last = D.blocks.map(b => b.type).lastIndexOf('driver');
    if(last < 0) cardsInto(D, fresh);
    else { // after the last card, two to a page when the document does it that way
      const bl = D.blocks, pairs = bl.some((b, i) => b.type === 'pagebreak' && (bl[i - 1] || {}).type === 'driver' && (bl[i + 1] || {}).type === 'driver'); let on = 0; for(let i = last; i >= 0 && bl[i].type === 'driver'; i--) on++;
      const add = []; fresh.forEach(b => { if(pairs && on && on % 2 === 0) add.push({id:uid(), type:'pagebreak'}); add.push(b); on = pairs && on % 2 === 0 ? 1 : on + 1; }); bl.splice(last + 1, 0, ...add); }
    syncCardTables(D); if(DBL.on){ if(o.tab){ if(o.fresh) dbRenew(D); tabs = dbAddTables(D); } dbFillTables(D, rep); }
  });
  const say = `${pick.length} driver${pick.length === 1 ? '' : 's'} imported: ${made} new card${made === 1 ? '' : 's'}${pick.length - made ? `, ${pick.length - made} updated` : ''}${tabs.length ? `, and ${tabs.length} tables added` : ''}`;
  if(rep.ch.length || rep.none.length) dbReport(rep, say); else toast(say);
}
const dbCo = n => { const c = DBL.on ? WRCDB.coName(plain(n || '')) : null; return c ? c.name : ''; };
/* a card out of the library carries the figures of the rally it was saved at: the numbers are taken afresh */
function dbFreshCard(b, doc){ if(!DBL.on || dbWho(b.drv) == null) return false; Object.assign(b, {pos:'Championship Position: ', pts:'Points: ', heads:['', '', '', ''], res:['', '', '', ''], years:['', '', '', ''], yres:['', '', '', '']}); return dbFillCard(b, doc); }
