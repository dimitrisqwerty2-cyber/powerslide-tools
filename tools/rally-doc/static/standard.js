/* =========================================================
   THE STANDARD LAYOUT: every new project looks like the Rallye Monte-Carlo 2027 document (template.json).
   Same sections in the same order, two driver cards to a page, that document's line-up of the season
   (numbers, teams, co-drivers) and its championship tables.
   ========================================================= */
let STD = null;
async function loadStd(){ try{ const t = await api('/api/template'); STD = t && t.blocks && t.blocks.length ? t : null; }catch(_){ STD = null; } return STD; }
/* one key for every way a name is written ("Joshua McErlean", "Mārtiņš Nikijs Sesks") */
const whoKey = n => { const p = dbWho(n); return hkey(p == null ? n : WRCDB.nameOf(p)); };
const stdYear = () => STD ? docYear(STD) : 0;
const stdCards = () => STD ? STD.blocks.filter(b => b.type === 'driver' && /\p{L}{2}/u.test(plain(b.drv)) && plain(b.drv) !== 'Driver Name') : [];
/* the line-up of the standard's season: name key -> {no, flag, badge, name, co, coFlag, at}. "at" is the place on the page: the
   cards in their order, and the drivers who are only in the championship table right behind the one they follow there */
function stdField(yr){
  const m = new Map(); if(!STD || (yr && stdYear() !== yr)) return m;
  stdCards().forEach((b, i) => m.set(whoKey(b.drv), {no:plain(b.num), flag:b.drvFlag, badge:b.brand, name:plain(b.drv), co:plain(b.co), coFlag:b.coFlag, at:i}));
  const t = STD.blocks.find(b => (champInfo(b) || {}).kind === 'cd'); let at = -1;
  if(t) t.rows.slice(champInfo(t).h + 1).forEach((r, i) => { const k = whoKey(r[4].html), q = m.get(k); if(q){ at = q.at; q.row = i; } else if(k) m.set(k, {no:plain(r[1].html), flag:r[2].flag, badge:r[3].badge, name:plain(r[4].html), co:'', coFlag:'', at:at += .01, row:i}); });
  return m;
}
/* cards in the order of the document; names it does not have keep their order behind the others */
function stdOrder(cards, yr){ const F = stdField(yr), at = c => (F.get(whoKey(c.drv)) || {at:999}).at; return cards.map((c, i) => [c, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(x => x[0]); }
/* number, team and co-driver of the season where a card has none */
function stdCard(b, yr){ const q = stdField(yr).get(whoKey(b.drv)); if(!q) return b; if(!/\d/.test(plain(b.num))) b.num = esc(q.no); if(!b.brand) b.brand = q.badge; if(!plain(b.co) && q.co){ b.co = esc(q.co); b.coFlag = q.coFlag; } if(!b.drvFlag) b.drvFlag = q.flag; return b; }
/* the championship tables of the season hold the document's whole line-up, and the driver cards that are not in it */
function champField(doc){ const F = stdField(docYear(doc)), L = [...F.values()].filter(q => q.row !== undefined).sort((a, b) => a.row - b.row), C = cardsInOrder(doc), card = new Map(C.map(f => [whoKey(f[3]), f]));
  return [...L.map(q => card.get(whoKey(q.name)) || [q.no, q.flag, q.badge, q.name]), ...C.filter(f => !F.has(whoKey(f[3])) || F.get(whoKey(f[3])).row === undefined)]; }
/* the constructors' rows of the standard, [flag, badge, name] */
function stdMakers(yr){ if(!STD || stdYear() !== yr) return []; const t = STD.blocks.find(b => (champInfo(b) || {}).kind === 'cm'); return t ? t.rows.slice(champInfo(t).h + 1).map(r => [r[1].flag, r[2].badge, plain(r[3].html)]) : []; }

/* ---------- winners list: two halves side by side, with the first, last and only wins ---------- */
const WIN_FILL = {F:'FFFFCC', L:'FFCCFF', O:'D9E2F3'}, WIN_SAY = {F:'first win', L:'last win', O:'only win'}, winMark = f => f ? Object.keys(WIN_FILL).find(k => WIN_FILL[k] === String(f).toUpperCase()) || (/^D9E[12]F2$|^CCCCFF$/i.test(f) ? 'O' : '') : '';
/* [year, flag, driver, badge, car, driver's colour, car's colour] of every row, or null for a table in another form */
function winRead(b){
  const h = b.rows.findIndex(r => r.some(c => plain(c.html) === 'Year')); if(h < 0) return null;
  const at = gridOfRow(b.rows[h]).filter(o => plain(o.c.html) === 'Year').map(o => o.at), out = [];
  b.rows.slice(h + 1).forEach((r, ri) => at.forEach((x, half) => { const c = [0, 1, 2, 3, 4].map(k => cellAt(r, x + k)); if(c.some(q => !q) || !YR.test(plain(c[0].html))) return; out.push({v:[plain(c[0].html), c[1].flag || '', c[2].html, c[3].badge || '', c[4].html, c[2].fill || '', c[4].fill || ''], c, k:half * 1e3 + ri}); }));
  return out.length ? out.sort((a, b) => a.v[0] - b.v[0] || a.k - b.k) : null;
}
const winMarksOf = (rid, doc) => DBL.on && rid && WRCDB.has(rid) ? WRCDB.winMarks(rid, dbCut(doc), docYear(doc)) : {};
/* the marks of one row, or null when the database has another winner that year */
function winRowMarks(v, M){ const m = M[v[0]]; return m && dbWho(v[2]) === m.p ? m : null; }
function winStd(b, rid, doc){
  const R = winRead(b); if(!R || !winIcons(b)) return b; const M = winMarksOf(rid, doc);
  const rows = R.map(({v}) => { const m = winRowMarks(v, M); return m ? [...v.slice(0, 5), WIN_FILL[m.d] || '', WIN_FILL[m.c] || ''] : v; });
  const t = winGrid2('', rows); t.rows[0].forEach(c => { if(c.fill){ c.html = b.rows[0][0].html; c.color = '000000'; } }); return t;
}
/* the marks in a list that is already in the document. The drivers' ones are set right, the cars' ones are only added */
function winMarkIn(b, doc, rep){
  const R = winRead(b), M = winMarksOf(rallyId(docRally(doc)), doc); let n = 0; if(!R) return 0;
  const say = k => WIN_SAY[k] || 'no mark';
  R.forEach(({v, c}) => { const m = winRowMarks(v, M); if(!m) return; const d = winMark(v[5]), k = winMark(v[6]);
    if(d !== m.d && (!v[5] || d)){ if(d && rep) rep.ch.push([plain(v[2]), 'Winners ' + v[0], say(d), say(m.d)]); else n++; c[1].fill = c[2].fill = WIN_FILL[m.d] || ''; }
    if(m.c && !v[6]){ n++; c[3].fill = c[4].fill = WIN_FILL[m.c]; } });
  if(rep) rep.n += n; return n;
}

/* ---------- info box ---------- */
const INFO_KEYS = [[/^round/i, 'Round'], [/base/i, 'Rally Base'], [/times held/i, 'Times Held'], [/winner/i, 'Winner'], [/^stages/i, 'Stages'], [/stage distance/i, 'Stage Distance'], [/total distance/i, 'Total Distance'], [/wdc|drivers/i, 'WDC Leader'], [/wcc|manuf|constr/i, 'WCC Leader']];
/* the nine lines of the document. Round, editions, last winner and leaders are worked out; the rest stays as it is */
function stdInfo(doc){
  const ib = doc.blocks.find(b => b.type === 'infobox'); if(!ib) return;
  const was = {}; ib.rows.forEach(r => { const t = plain(r), k = INFO_KEYS.find(([re]) => re.test(t)); if(k && !(k[1] in was)) was[k[1]] = (/:\s*(.*)$/.exec(t) || ['', ''])[1].trim(); });
  const yr = docYear(doc), rid = rallyId(docRally(doc)), v = {...was, Winner:was.Winner || ''}; let wy = yr - 1;
  v['WDC Leader'] = v['WCC Leader'] = '-';
  if(DBL.on){
    const R = WRCDB.rounds(yr), i = R.findIndex(r => roundRid(r) === rid), cut = dbCut(doc); v.Round = i >= 0 ? `${i + 1}/${R.length}` : ''; 
    const n = WRCDB.has(rid) ? WRCDB.held(rid, yr).length : 0, ed = WRCDB.lastEdition(rid, yr, 1); v['Times Held'] = n ? n + ' (in WRC)' : '-'; if(ed){ wy = ed.y; v.Winner = fixSpell(ed.rows[0].name); } else v.Winner = '-';
    const L = WRCDB.standings(yr, cut)[0], M = WRCDB.makers(yr, cut)[0]; if(L) v['WDC Leader'] = fixSpell(WRCDB.nameOf(L.p)); if(M) v['WCC Leader'] = (makerName(M.key, yr) || [])[2] || M.key; }
  ib.rows = INFO_KEYS.map(([, k]) => esc(`${k === 'Winner' ? wy + ' Winner' : k}: ${v[k] || ''}`.trimEnd())).map(r => /:$/.test(r) ? r + ' ' : r);
}
const roundRid = r => r.e ? rallyId(WRCDB.evName(r.e)) : rallyId(WRCDB.db.RN[r.r] ? WRCDB.db.RN[r.r][0] : r.r);
const makerName = (key, yr) => yr >= 2027 ? CM27[nameBadge(String(key).replace(/-2$/, ''))] : CM[key];

/* ---------- which section a block belongs to ---------- */
const SECTS = ['top', 'info', 'result', 'winners', 'facts', 'team', 'cards', 'route', 'cd', 'cm', 'res', 'start', 'lasts', 'alltime'];
function sectOf(b){
  if(b.type === 'infobox') return 'info'; if(b.type === 'facts') return 'facts'; if(b.type === 'driver') return 'cards'; if(b.type !== 'table' || !b.rows) return '';
  if(isWinT(b)) return 'winners'; if(isResultT(b) || /RALLY RESULT\b|^RALLY .*20\d\d RESULT$/i.test(titleOf(b))) return 'result'; if(isTeamT(b)) return 'team'; if(/^special stage/i.test(titleOf(b))) return 'route'; if(/^Most /.test(titleOf(b))) return 'alltime';
  const c = champInfo(b); if(c) return c.kind; const o = champOld(b); if(o) return o; const t = histHeadTxt(b); if(/\|(Best|DNFs \/SRs)\|/.test(t)) return 'res'; if(/\|Lowest\|/.test(t)) return 'start';
  return b.rows.some(r => { const x = r.map(c => plain(c.html)); return x.includes('Last Win') && x.includes('Last Podium'); }) ? 'lasts' : '';
}
/* a championship table in the earlier form, with its title in a heading above it */
function champOld(b){ const r = b.rows.find(r => plain((r[0] || {}).html) === 'Ranking'), t = r ? r.slice(1, 3).map(c => plain(c.html)).join('|') : ''; return /^Number\|/.test(t) ? 'cd' : /^(Colours|Team)\b/.test(t) ? 'cm' : ''; }
/* are there any results in a championship table? */
function champFilled(b){ const i = b.rows.findIndex(r => plain((r[0] || {}).html) === 'Ranking'), n = sectOf(b) === 'cd' ? 5 : 4; return b.rows.slice(i + 1).some(r => r.slice(n).some(c => /[1-9A-Z]/i.test(plain(c.html)))); }
/* the document's blocks by section. Headings go with what follows them; anything unknown stays with the section it stands in */
function bySect(doc){
  const out = Object.fromEntries(SECTS.map(s => [s, []])), bl = doc.blocks.filter(b => b.type !== 'pagebreak' || !b.auto); let cur = 'top';
  bl.forEach((b, i) => {
    let s = sectOf(b);
    if(b.type === 'title' || b.type === 'heading' || b.type === 'pagebreak'){ let j = i + 1; while(bl[j] && /^(title|heading|pagebreak|spacer)$/.test(bl[j].type)) j++; s = bl[j] ? sectOf(bl[j]) : '';
      if(i === 0 && b.type === 'title') s = 'top'; else if(!s && b.type !== 'pagebreak') s = /ROUTE|ITINERARY/i.test(plain(b.html)) ? 'route' : tableKind(plain(b.html)).replace('win', '');
      if(b.type === 'pagebreak'){ if(!s && bl[j]) out[cur].push(b); return; }   // a break inside a section of your own stays
    }
    if(s) cur = s; out[cur].push(b);
  });
  for(const s of SECTS) while(out[s].length && out[s][out[s].length - 1].type === 'pagebreak') out[s].pop();
  return out;
}
/* a document laid out like the standard one: its own content, in the standard's order and pages. Sections it does not have come from the standard */
function toStandard(doc){
  if(!STD) return doc;
  const own = bySect(doc), T = clone(STD), yr = docYear(doc), rn = rallyOf(doc);
  // championship tables without a result in them give way to the standard's, which have the whole line-up of the season
  if(yr === stdYear()) for(const s of ['cd', 'cm']){ const t = own[s].filter(b => b.type === 'table' && sectOf(b) === s); if(t.length && !t.some(champFilled)) own[s] = own[s].filter(b => !t.includes(b) && !/^(heading|spacer)$/.test(b.type)); } T.settings.headerLeft = 'RALLY NAME ' + yr; stdYears(T, doc); if(rn) walkText(T.blocks, s => s.replace(/RALLY NAME/g, esc(rn)));
  const std = bySect(T), brk = l => ({id:uid(), type:'pagebreak', landscape:l, auto:false}), has = s => own[s].some(b => sectOf(b) === s);
  const main = s => s === 'top' ? own.top : has(s) || s === 'route' && own.route.length ? own[s] : [...(s === 'cards' ? [] : std[s]), ...own[s]].map(b => ({...b, id:uid()}));
  const P = Object.fromEntries(SECTS.map(s => [s, main(s)]));
  const top = P.top.find(b => b.type === 'title'); if(top && !top.flag) top.flag = flagForName(plain(top.html)) || '';
  P.cards = stdOrder(P.cards.filter(b => b.type === 'driver').map(b => stdCard(b, yr)), yr).concat(P.cards.filter(b => b.type !== 'driver' && b.type !== 'pagebreak'));
  for(const b of P.route) if(b.type === 'heading' || b.type === 'title'){ b.html = b.html.replace(/(?:\s+20\d\d)?\s+ROUTE (?:INFO(?:RMATION)?|HIGHLIGHTS)\s*$/i, ` ${yr} ROUTE HIGHLIGHTS`); }
  for(const s of ['cd', 'cm']) if(P[s].some(b => b.type === 'table' && /CHAMPIONSHIP/i.test(titleOf(b)))) P[s] = P[s].filter(b => !(b.type === 'heading' && tableKind(plain(b.html)) === s));   // the title is in the table
  if(P.cd.length && P.cm.length && !P.cd.some(b => b.type === 'spacer') && P.cm[0].type !== 'spacer') P.cm.unshift({id:uid(), type:'spacer', h:14});
  doc.settings.twoCards = true;
  const page = (l, ...s) => { const L = s.flatMap(x => P[x]); return L.length ? [brk(l), ...L] : []; };
  doc.blocks = [...P.top, ...P.info, ...P.result, ...P.winners, ...page(false, 'facts'), ...page(true, 'team'), ...page(false, 'cards'), ...page(false, 'route'), ...page(true, 'cd', 'cm'), ...page(true, 'res', 'start'), ...page(true, 'lasts'), ...page(true, 'alltime')];
  return doc;
}
/* the season in the standard's own headings, and the two editions the stage comparison looks back to */
function stdYears(T, doc){
  const yr = docYear(doc), old = stdYear(), rid = rallyId(docRally(doc)), H = DBL.on && WRCDB.has(rid) ? WRCDB.held(rid, yr).slice(-2).reverse() : [], back = [H[0] || yr - 1, H[1] || yr - 2];
  T.blocks.forEach(b => { if((b.type === 'heading' || b.type === 'title') && old !== yr) b.html = b.html.replace(String(old), yr); });
  const t = T.blocks.find(b => b.type === 'table' && /^special stage/i.test(titleOf(b))); let k = 0; if(t) t.rows.slice(0, 3).forEach(r => r.forEach(c => { if(/used in 20\d\d/i.test(plain(c.html))) c.html = c.html.replace(/20\d\d/, back[k++] ?? yr - k); }));
}
/* the all-time lists in smaller text when they would not fit on the page under their heading (the document has 6.5 pt) */
function fitLists(doc){
  let land = !!doc.settings.landscape, used = 0;
  doc.blocks.forEach(b => {
    if(b.type === 'pagebreak'){ land = b.landscape === undefined ? land : !!b.landscape; used = 0; return; }
    if(b.type === 'heading' || b.type === 'title'){ used += measure(b, land, 1).h; return; }
    if(b.type === 'table' && /^Most /.test(titleOf(b))){ const room = PAGE_H[land] * .97 - used, s0 = b.size; while(b.size > 6 && measure(b, land, 1).h > room){ b.size -= .5; if(Array.isArray(b.heights)) b.heights = b.heights.map(h => h && h[0] >= 100 ? [Math.round(b.size * 20 * 1.4), h[1]] : h); } if(s0 !== b.size) b.fitted = true; }
    used = 0;
  });
}
/* the document that is open, arranged like the standard: sections, two cards a page, the marks in the winners list */
function stdArrange(){
  if(!STD) return toast('The standard layout could not be read.', true);
  commit(() => {
    const st = D.settings, own = new Set(D.blocks.map(b => b.id));
    // the season belongs in the page header. Without it, the one of the championship tables in the document counts
    if(st.headerLeft && !/20\d\d/.test(st.headerLeft)){ const ys = D.blocks.filter(b => b.type === 'heading' || b.type === 'table').map(b => /(20\d\d)[^|]*CHAMPIONSHIP/i.exec(b.type === 'table' ? titleOf(b) : plain(b.html))).filter(Boolean).map(m => +m[1]); if(ys.length) st.headerLeft += ' ' + Math.max(...ys); }
    toStandard(D);
    const w = D.blocks.findIndex(isWinT); if(w >= 0) D.blocks[w] = {...winStd(D.blocks[w], rallyId(docRally(D)), D), id:D.blocks[w].id};
    if(DBL.on){ // only the tables that were added are filled; what was in the document stays as it was typed
      const kept = D.blocks.filter(b => b.type === 'table' && own.has(b.id)); kept.forEach(b => b.type = 'kept');
      try{ syncCardTables(D); dbRenew(D); dbFillTables(D, {n:0, ch:[], check:[], none:[]}); } finally { kept.forEach(b => b.type = 'table'); }
    }
    fitLists(D);
  });
  toast('Arranged like the standard. Ctrl+Z puts it back.');
}
