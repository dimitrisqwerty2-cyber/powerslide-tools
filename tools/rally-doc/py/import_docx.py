"""Turns an existing WRC preview .docx into builder blocks (title, info box, tables, facts, driver cards, pictures)."""
import base64
import copy
import html
import io
import json
import os
import random
import re
import string

import docx
from docx.oxml.ns import qn

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
CODE_FIX = {'SW': 'SE', 'UK': 'GB', 'EN': 'GB', 'SP': 'ES', 'GE': 'DE', 'JA': 'JP', 'QT': 'QA', 'PO': 'PT', 'NT': ''}


def uid():
    return ''.join(random.choice(string.ascii_lowercase + string.digits) for _ in range(7))


def flag_code(t):
    t = (t or '').strip().upper()
    return CODE_FIX.get(t, t) if re.fullmatch(r'[A-Z]{2}', t) else ''


def rpr_val(r, tag, attr='val'):
    rpr = r.find(W + 'rPr')
    if rpr is None:
        return None
    e = rpr.find(W + tag)
    return None if e is None else (e.get(W + attr) if e.get(W + attr) is not None else True)


def run_bold(r):
    b = rpr_val(r, 'b')
    f = rpr_val(r, 'rFonts', 'ascii')
    f = f if isinstance(f, str) else ''
    return (b is True or b in ('1', 'true')) or 'Bold' in f


def para_html(p, skip_bold=False):
    """paragraph element -> html with b / superscript / colour spans"""
    out = ''
    for r in p.iter(W + 'r'):
        t = ''
        for c in r:
            if c.tag == W + 't':
                t += c.text or ''
            elif c.tag == W + 'tab':
                t += ' '
            elif c.tag == W + 'br' and c.get(W + 'type') not in ('page', 'column'):
                t += '\n'
        if not t:
            continue
        s = html.escape(t).replace('\n', '<br>')
        if rpr_val(r, 'vertAlign') == 'superscript':
            s = '<span style="vertical-align: super;">%s</span>' % s
        col = rpr_val(r, 'color')
        if isinstance(col, str) and len(col) == 6 and col.lower() != 'auto' and not dark(col):
            s = '<span style="color:#%s">%s</span>' % (col, s)
        if run_bold(r) and not skip_bold:
            s = '<b>%s</b>' % s
        out += s
    return re.sub(r'</b><b>', '', out)


def dark(hexc):
    try:
        r, g, b = (int(hexc[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return True
    return (0.299 * r + 0.587 * g + 0.114 * b) < 70


def para_text(p):
    return ''.join(t.text or '' for t in p.iter(W + 't'))


def first_size(el, default=10):
    for r in el.iter(W + 'r'):
        sz = rpr_val(r, 'sz')
        # runs that only hold a picture are shrunk to 1 pt by the exporter: they say nothing about the text size
        if isinstance(sz, str) and para_text(r).strip():
            return int(sz) / 2
    return default


def first_color(el):
    for r in el.iter(W + 'r'):
        if para_text(r).strip():
            c = rpr_val(r, 'color')
            return c.upper() if isinstance(c, str) and c != 'auto' else ''
    return ''


def all_bold(el):
    rs = [r for r in el.iter(W + 'r') if ''.join(t.text or '' for t in r.iter(W + 't')).strip()]
    return bool(rs) and all(run_bold(r) for r in rs)


def jc(p):
    e = p.find(W + 'pPr/' + W + 'jc')
    v = e.get(W + 'val') if e is not None else 'left'
    return {'both': 'justify', 'start': 'left', 'end': 'right'}.get(v, v)


def image_url(doc, rid):
    part = doc.part.related_parts[rid]
    ext = os.path.splitext(str(part.partname))[1].lstrip('.').lower()
    mime = {'jpg': 'jpeg', 'jpeg': 'jpeg', 'gif': 'gif'}.get(ext, 'png')
    return 'data:image/%s;base64,%s' % (mime, base64.b64encode(part.blob).decode())


def blips(el):
    return el.xpath('.//a:blip/@r:embed')


# ---------------- flag / badge pictures (Word files this builder exported)
# static/icon_prints.json = every flag (both styles) and team badge as the builder draws them, shrunk to 15x10 RGB
_PRINTS = None
_ICON = {}
ICON_LIMIT = 1200   # mean squared difference per channel; real matches score < 400, anything else > 2500


def _prints():
    global _PRINTS
    if _PRINTS is None:
        _PRINTS = []
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static', 'icon_prints.json')) as f:
                p = json.load(f)
            for st, d in p['flags'].items():
                _PRINTS += [('flag', st, k, base64.b64decode(v)) for k, v in d.items()]
            _PRINTS += [('badge', '', k, base64.b64decode(v)) for k, v in p['badges'].items()]
        except Exception:
            pass
    return _PRINTS


def icon_of(doc, rid):
    """('flag', style, 'FR') / ('badge', '', 'toyota') for a picture the builder put in, else None"""
    try:
        part = doc.part.related_parts[rid]
    except KeyError:
        return None
    key = str(part.partname)
    if key not in _ICON:
        _ICON[key] = None
        refs = _prints()
        if refs:
            try:
                from PIL import Image
                im = Image.open(io.BytesIO(part.blob)).convert('RGB')
                w, h = im.size
                if 1.3 < w / h < 1.7:   # every flag and badge is 3:2
                    px = im.resize((15, 10), Image.BOX).tobytes()
                    d, best = min((sum((a - b) * (a - b) for a, b in zip(px, r[3])) / 450.0, r[:3]) for r in refs)
                    if d < ICON_LIMIT:
                        _ICON[key] = best
            except Exception:
                pass
    return _ICON[key]


def icons_in(doc, el):
    return [x for x in (icon_of(doc, rid) for rid in blips(el)) if x]


# ---------------- tables
def cell_props(tc):
    pr = tc.find(W + 'tcPr')
    span, vm, fill = 1, None, ''
    if pr is not None:
        g = pr.find(W + 'gridSpan')
        if g is not None:
            span = int(g.get(W + 'val'))
        v = pr.find(W + 'vMerge')
        if v is not None:
            vm = 'restart' if v.get(W + 'val') == 'restart' else 'cont'
        s = pr.find(W + 'shd')
        if s is not None and (s.get(W + 'fill') or 'auto') != 'auto':
            fill = s.get(W + 'fill').upper()
    return span, vm, fill


def table_grid(tbl):
    rows = []
    for tr in tbl.findall(W + 'tr'):
        cells, g = [], 0
        for tc in tr.findall(W + 'tc'):
            span, vm, fill = cell_props(tc)
            cells.append({'tc': tc, 'span': span, 'vm': vm, 'fill': fill, 'g': g})
            g += span
        rows.append(cells)
    return rows


SIDES = (('t', 'top'), ('l', 'left'), ('b', 'bottom'), ('r', 'right'))


def _bd_el(e):
    if e is None:
        return 'unset'
    v = e.get(W + 'val')
    if v in (None, 'nil', 'none'):
        return None
    c = e.get(W + 'color') or 'auto'
    out = [int(e.get(W + 'sz') or 4), '000000' if c == 'auto' else c.upper()]
    if v != 'single':
        out.append(v)
    return out


def table_border_defaults(tbl):
    """TableGrid (what every preview table uses) = single 1/2pt black grid, unless the table overrides it"""
    d = {k: [4, '000000'] for k in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV')}
    tb = tbl.find(W + 'tblPr/' + W + 'tblBorders')
    if tb is not None:
        for k in d:
            v = _bd_el(tb.find(W + k))
            if v != 'unset':
                d[k] = v
    return d


def cell_borders(tc, defaults, first_row, last_row, first_col, last_col):
    tb = tc.find(W + 'tcPr/' + W + 'tcBorders')
    out = {}
    for key, side in SIDES:
        v = _bd_el(tb.find(W + side)) if tb is not None else 'unset'
        if v == 'unset':
            edge = {'t': first_row, 'b': last_row, 'l': first_col, 'r': last_col}[key]
            v = defaults[side] if edge else defaults['insideH' if key in 'tb' else 'insideV']
        out[key] = v
    return out


def generic_table(tbl, doc=None):
    grid = [int(g.get(W + 'w') or 0) for g in tbl.findall(W + 'tblGrid/' + W + 'gridCol')]
    raw = table_grid(tbl)
    ncol = len(grid) or max(sum(c['span'] for c in r) for r in raw)
    if not grid or sum(grid) == 0:
        grid = [1] * ncol
    tot = sum(grid)
    defaults = table_border_defaults(tbl)
    trs = tbl.findall(W + 'tr')
    tsize = first_size(tbl, 8)
    rows, heights = [], []
    for ri, r in enumerate(raw):
        row = []
        th = trs[ri].find(W + 'trPr/' + W + 'trHeight')
        heights.append([int(th.get(W + 'val') or 0), th.get(W + 'hRule') or 'atLeast'] if th is not None else None)
        for c in r:
            ps = c['tc'].findall(W + 'p')
            h = '<br>'.join(x for x in (para_html(p, skip_bold=True) for p in ps) if x)
            icons = icons_in(doc, c['tc']) if doc is not None and c['vm'] != 'cont' else []
            if icons:
                h = h.strip()   # the exporter puts a space between the picture and the text
            cell = {'html': h if c['vm'] != 'cont' else '', 'span': c['span'], 'fill': c['fill'],
                    'color': first_color(c['tc']), 'bold': all_bold(c['tc']), 'align': jc(ps[0]) if ps else 'center'}
            for kind, _st, code in icons:
                cell.setdefault(kind, code)
            if cell['align'] == 'justify':
                cell['align'] = 'left'
            cell['bd'] = cell_borders(c['tc'], defaults, ri == 0, ri == len(raw) - 1, c['g'] == 0, c['g'] + c['span'] >= ncol)
            if c['tc'].find(W + 'tcPr/' + W + 'noWrap') is not None:
                cell['nw'] = True
            cs = first_size(c['tc'], tsize)
            if cs != tsize:
                cell['size'] = cs
            if c['vm'] == 'restart':
                n = 1
                for rj in range(ri + 1, len(raw)):
                    if any(x['g'] == c['g'] and x['vm'] == 'cont' for x in raw[rj]):
                        n += 1
                    else:
                        break
                if n > 1:
                    cell['rowspan'] = n
            if c['vm'] == 'cont':
                cell['hidden'] = True
            row.append(cell)
        rows.append(row)
    widths = [g / tot * 100 for g in grid]
    tw = tbl.find(W + 'tblPr/' + W + 'tblW')
    width = 100
    if tw is not None and tw.get(W + 'type') == 'dxa':
        width = max(25, min(100, round(int(tw.get(W + 'w')) / 1440 / 7.0 * 100)))
    elif tw is not None and tw.get(W + 'type') == 'pct':
        v = tw.get(W + 'w') or '5000'
        width = max(25, min(100, round(float(v.rstrip('%')) / (1 if v.endswith('%') else 50))))
    else:
        width = max(25, min(100, round(tot / 1440 / 7.0 * 100)))
    return {'type': 'table', 'width': width, 'size': tsize, 'cols': [round(w, 3) for w in widths], 'rows': rows,
            'heights': heights, 'nowrap': True}


def cell_lines(tc):
    return '<br>'.join(x for x in (para_html(p, skip_bold=True) for p in tc.findall(W + 'p')) if x.strip())


def driver_card(tbl, doc=None):
    raw = table_grid(tbl)
    r0, r1 = raw[0], raw[1]
    txt = lambda tc: para_text(tc).strip()
    b = {'type': 'driver', 'num': txt(r0[0]['tc']), 'numFill': r0[0]['fill'] or '000000',
         'numColor': first_color(r0[0]['tc']) or 'FFD400', 'drvFlagManual': True, 'coFlagManual': True,
         'headFill': 'FC4C02', 'text': ''}
    # the builder's own export: number | badge | flag picture | name | position | points
    built = doc is not None and len(r0) >= 6 and len(r1) >= 4 and not txt(r0[2]['tc']) and txt(r0[3]['tc'])
    if built:
        pic = lambda tc, kind: next((code for k, _s, code in icons_in(doc, tc) if k == kind), '')
        b.update({'brand': pic(r0[1]['tc'], 'badge'), 'drvFlag': pic(r0[2]['tc'], 'flag'), 'drv': html.escape(txt(r0[3]['tc'])),
                  'coFlag': pic(r1[2]['tc'], 'flag'), 'co': html.escape(txt(r1[3]['tc']))})
        tops = [c for c in r0 if c['g'] >= 4]
    else:
        b.update({'drvFlag': flag_code(txt(r0[1]['tc'])), 'drv': html.escape(txt(r0[2]['tc'])),
                  'coFlag': flag_code(txt(r1[1]['tc'])), 'co': html.escape(txt(r1[2]['tc']))})
        tops = [c for c in r0 if c['g'] >= 3]
    b['pos'] = html.escape(txt(tops[0]['tc'])) if tops else ''
    b['pts'] = html.escape(txt(tops[-1]['tc'])) if len(tops) > 1 else ''
    r2 = raw[2]
    b['bio'] = cell_lines(r2[0]['tc'])
    b['stats'] = cell_lines(r2[1]['tc']) if len(r2) > 1 else ''
    grids = []
    for ri in range(2, 6):
        cells = [c for c in raw[ri] if c['vm'] is None and c['g'] >= 4] if ri < len(raw) else []
        grids.append([txt(c['tc']) for c in cells][-4:])
        if ri in (2, 4) and cells and cells[0]['fill']:
            b['headFill'] = cells[0]['fill']
    b['heads'], b['res'], b['years'], b['yres'] = [(g + [''] * 4)[:4] for g in grids]
    return b


def infobox(doc, tbl):
    rows = [para_html(p, skip_bold=True) for tr in tbl.findall(W + 'tr') for p in tr.findall(W + 'tc')[-1].findall(W + 'p')
            if para_text(p).strip()]
    ids = blips(tbl)
    logo = ''
    try:
        logo = image_url(doc, ids[0]) if ids else ''
    except Exception:
        pass
    return {'type': 'infobox', 'logo': logo, 'size': 10, 'rows': rows}


def flag_style():
    """'flat' when most flag pictures in the file are the plain ones, else the graphic package"""
    st = [x[1] for x in _ICON.values() if x and x[0] == 'flag']
    return 'flat' if st and st.count('flat') > len(st) / 2 else 'tile'


def indented(p):
    ind = p.find(W + 'pPr/' + W + 'ind')
    v = ind.get(W + 'left') or ind.get(W + 'start') if ind is not None else None
    return bool(v) and v.lstrip('-').isdigit() and int(v) > 0


def keep_next(p):
    k = p.find(W + 'pPr/' + W + 'keepNext')
    return k is not None and k.get(W + 'val') not in ('0', 'false')


def typed_number(p):
    """12 for a paragraph that starts with an orange '12.' run followed by a tab (the builder's facts list)"""
    runs = list(p.iter(W + 'r'))
    for i, r in enumerate(runs):
        t = para_text(r).strip()
        if not t:
            continue
        m = re.fullmatch(r'(\d+)\.', t)
        # Word may keep the tab in the same run or split it into the next one
        tab = r.find(W + 'tab') is not None or (i + 1 < len(runs) and runs[i + 1].find(W + 'tab') is not None)
        if m and (rpr_val(r, 'color') or '').upper() == 'FF6600' and tab:
            return int(m.group(1))
        return None
    return None


# ---------------- whole document
def import_doc(path):
    doc = docx.Document(path)
    _ICON.clear()
    body = doc.element.body
    blocks = []
    text_buf = None
    facts = None
    title_done = False
    built_cards = False

    def flush():
        nonlocal text_buf, facts
        text_buf = None
        facts = None

    # orientation of every section in order (paragraph-level sectPr first, the body one last)
    sects = body.xpath('.//w:pPr/w:sectPr') + body.xpath('./w:sectPr')
    orient = [s.find(W + 'pgSz') is not None and s.find(W + 'pgSz').get(W + 'orient') == 'landscape' for s in sects]
    sec_i = 0
    cur = {'land': orient[0] if orient else False}

    def page_break(new_section=False, auto=False):
        """auto = only guessed from a run of empty lines; the builder may move it"""
        nonlocal sec_i
        if new_section:
            sec_i += 1
            cur['land'] = orient[sec_i] if sec_i < len(orient) else cur['land']
        if blocks and blocks[-1]['type'] != 'pagebreak':
            flush()
            blocks.append({'type': 'pagebreak', 'landscape': cur['land'], 'auto': auto and not new_section})
        elif blocks:
            blocks[-1]['landscape'] = cur['land']
            if new_section or not auto:
                blocks[-1]['auto'] = False

    kids = list(body)
    i = 0
    empties = 0
    while i < len(kids):
        el = kids[i]
        i += 1
        # the previews push content to the next page with runs of empty lines
        if el.tag == W + 'p' and not para_text(el).strip() and not blips(el) and not el.xpath('.//w:br[@w:type="page"]'):
            empties += 1
            ppr0 = el.find(W + 'pPr')
            if ppr0 is not None and ppr0.find(W + 'sectPr') is not None:
                page_break(True)
                empties = 0
            continue
        if empties >= 4 and blocks:
            page_break(auto=True)
        empties = 0
        if el.tag == W + 'tbl':
            flush()
            txt = para_text(el)
            if 'Championship Position' in ''.join(para_text(tc) for tc in el.find(W + 'tr').findall(W + 'tc')) and len(el.findall(W + 'tr')) >= 6:
                card = driver_card(el, doc)
                if card.get('brand'):
                    built_cards = True
                # the write-up that follows the card belongs to it: the builder's own export indents it to the
                # card's frame (any length, several paragraphs); older previews have one long paragraph
                j = i
                while j < len(kids) and kids[j].tag not in (W + 'p', W + 'tbl'):
                    j += 1
                if j < len(kids) and kids[j].tag == W + 'p' and indented(kids[j]) and para_text(kids[j]).strip():
                    parts = []
                    while j < len(kids) and kids[j].tag == W + 'p' and indented(kids[j]) and para_text(kids[j]).strip():
                        parts.append('<div>%s</div>' % para_html(kids[j]))
                        j += 1
                    card['text'] = ''.join(parts)
                    i = j
                else:
                    while i < len(kids) and ((kids[i].tag == W + 'p' and not para_text(kids[i]).strip() and not blips(kids[i]))
                                             or kids[i].tag not in (W + 'p', W + 'tbl')):
                        i += 1
                    if i < len(kids) and kids[i].tag == W + 'p' and len(para_text(kids[i])) > 60:
                        card['text'] = '<div>%s</div>' % para_html(kids[i])
                        i += 1
                blocks.append(card)
            elif re.match(r'\s*Round', txt) and len(el.find(W + 'tr').findall(W + 'tc')) == 2:
                blocks.append(infobox(doc, el))
            else:
                blocks.append(generic_table(el, doc))
            continue
        if el.tag != W + 'p':
            continue
        ppr = el.find(W + 'pPr')
        new_sec = ppr is not None and ppr.find(W + 'sectPr') is not None
        has_break = bool(el.xpath('.//w:br[@w:type="page"]')) or new_sec
        if el.xpath('.//w:br[@w:type="page"]') and not para_text(el).strip():
            page_break()
            continue
        icons = [icon_of(doc, rid) for rid in blips(el)]
        title_flag = icons[0][2] if len(icons) == 1 and icons[0] and icons[0][0] == 'flag' and all_bold(el) and keep_next(el) and para_text(el).strip() else ''
        for rid in blips(el) if not title_flag else []:
            flush()
            try:
                ext = el.xpath('.//wp:extent/@cx')
                w = int(ext[0]) / 914400 / 7.0 * 100 if ext else 100
                blocks.append({'type': 'image', 'src': image_url(doc, rid), 'width': max(15, min(100, round(w))),
                               'align': jc(el) if jc(el) != 'justify' else 'center', 'caption': ''})
            except Exception:
                pass
        t = para_text(el).strip()
        if t:
            is_list = ppr is not None and ppr.find(W + 'numPr') is not None
            typed_no = typed_number(el)   # the builder writes fact numbers out ("12.<tab>") instead of a Word list
            size = first_size(el)
            if typed_no is not None and facts is None:
                text_buf = None
                facts = {'type': 'facts', 'start': typed_no, 'size': size, 'items': []}
                blocks.append(facts)
            if typed_no is not None:
                body_p = copy.deepcopy(el)
                # drop the number and the tab after it (one run or two)
                for r in list(body_p.iter(W + 'r')):
                    has_tab = r.find(W + 'tab') is not None
                    r.getparent().remove(r)
                    if has_tab:
                        break
                rest = [r for r in body_p.iter(W + 'r') if para_text(r).strip()]
                orange = bool(rest) and all((rpr_val(r, 'color') or '').upper() == 'FF6600' for r in rest)
                h = para_html(body_p).strip()
                if orange:
                    h = re.sub(r'<span style="color:#FF6600">(.*?)</span>', r'\1', h, flags=re.I)
                facts['items'].append({'html': h, 'orange': orange})
            elif is_list:
                text_buf = None
                if facts is None:
                    facts = {'type': 'facts', 'start': 1, 'size': size, 'items': []}
                    prev = next((b for b in reversed(blocks) if b['type'] == 'facts'), None)
                    if prev:
                        facts['start'] = prev['start'] + len(prev['items'])
                    blocks.append(facts)
                orange = first_color(el) == 'FF6600' and all(
                    (rpr_val(r, 'color') or '').upper() == 'FF6600' for r in el.iter(W + 'r') if para_text(r).strip())
                h = para_html(el)
                if orange:
                    h = re.sub(r'<span style="color:#FF6600">(.*?)</span>', r'\1', h, flags=re.I)
                facts['items'].append({'html': h, 'orange': orange})
            elif all_bold(el) and keep_next(el) and len(t) < 200:
                # the builder's own titles and headings: bold, kept with what follows; size 18 = title
                flush()
                # a page title always starts a page; Word often gets there by itself (the page is full),
                # leaving no break in the file, so put a real one in
                if size >= 16 and any(b['type'] != 'pagebreak' for b in blocks):
                    page_break()
                title_done = True
                blocks.append({'type': 'title' if size >= 16 else 'heading', 'html': para_html(el, skip_bold=True),
                               'size': size, 'align': jc(el) if jc(el) != 'justify' else 'center'})
                if title_flag:
                    blocks[-1]['flag'] = title_flag
            elif all_bold(el) and len(t) < 70 and (size >= 12 or t.isupper()):
                flush()
                kind = 'title' if not title_done and not any(b['type'] in ('title', 'heading') for b in blocks) else 'heading'
                title_done = True
                blocks.append({'type': kind, 'html': html.escape(t), 'size': size if size >= 12 else 14,
                               'align': jc(el) if jc(el) != 'justify' else 'center'})
            else:
                facts = None
                if text_buf is None:
                    text_buf = {'type': 'text', 'html': '', 'size': size, 'align': jc(el) if jc(el) in ('justify', 'center') else 'left'}
                    blocks.append(text_buf)
                text_buf['html'] += '<div>%s</div>' % para_html(el)
        if has_break:
            page_break(new_sec)
    # driver cards: their own pages, two to a page, with real breaks (Word files push each pair to a new page
    # with empty lines, which would only become guessed breaks the builder re-flows)
    out, run = [], 0
    for b in blocks:
        if b['type'] == 'driver':
            prev = next((x for x in reversed(out) if x['type'] != 'pagebreak'), None)
            if prev is not None and (prev['type'] != 'driver' or run == 2):
                if out[-1]['type'] == 'pagebreak':
                    out[-1]['auto'] = False
                else:
                    out.append({'type': 'pagebreak', 'landscape': False, 'auto': False})
                run = 0
            elif out and out[-1]['type'] == 'pagebreak' and prev is not None and prev['type'] == 'driver':
                # a break inside a pair: drop it so two cards share the page
                out.pop()
            run += 1
        elif b['type'] != 'pagebreak':
            if run and out and out[-1]['type'] == 'driver':
                # what follows the last card starts a new page too
                out.append({'type': 'pagebreak', 'landscape': False, 'auto': False})
            elif run and out and out[-1]['type'] == 'pagebreak':
                out[-1]['auto'] = False
            run = 0
        out.append(b)
    blocks[:] = out
    while blocks and blocks[-1]['type'] == 'pagebreak':
        blocks.pop()
    while blocks and blocks[0]['type'] == 'pagebreak':
        blocks.pop(0)
    for b in blocks:
        b['id'] = uid()
    # header / footer text
    hl = hr = ''
    for s in doc.sections:
        for p in list(s.header.paragraphs) + list(s.first_page_header.paragraphs):
            parts = [x.strip() for x in re.split(r'\t+|\s{3,}', p.text) if x.strip()]
            if parts:
                hl, hr = parts[0], (parts[-1] if len(parts) > 1 else '')
                break
        if hl:
            break
    footer = ''
    for s in doc.sections:
        for p in s.footer.paragraphs:
            if p.text.strip():
                footer = p.text.strip()
                break
        if footer:
            break
    if hl and not any(b['type'] == 'title' for b in blocks[:2]):
        blocks.insert(0, {'id': uid(), 'type': 'title', 'html': html.escape(re.sub(r'\s*20\d\d\s*$', '', hl)), 'size': 18, 'align': 'center'})
    return {'settings': {'headerLeft': hl, 'headerRight': hr, 'footer': footer or 'DIMITRIS THEODOROU', 'footerLogo': '',
                         'flagStyle': flag_style(), 'landscape': orient[0] if orient else False,
                         'coverHeader': not doc.sections[0].different_first_page_header_footer}, 'blocks': blocks}


def blank_template(project):
    """same sections and table layouts, with the rally-specific content emptied"""
    import copy
    p = copy.deepcopy(project)
    if p.pop('blank', None):   # the page has emptied it already (blankDoc in index.html), keeping the line-up
        return p
    out, cards = [], 0
    for b in p['blocks']:
        t = b['type']
        if t == 'infobox':
            b['logo'] = ''
            b['rows'] = [re.sub(r'(:).*$', r'\1 ', re.sub(r'<[^>]+>', '', r)) for r in b['rows']]
        elif t == 'table':
            for row in b['rows']:
                head = all(c.get('fill') or c.get('bold') for c in row if not c.get('hidden'))
                for k, c in enumerate(row):
                    if not head and not (k == 0 and c.get('fill') and c.get('color')):
                        c['html'] = ''
                    c.pop('flag', None)
            # long history tables: keep a handful of empty rows
            body = [r for r in b['rows'] if not all(c.get('fill') or c.get('bold') for c in r if not c.get('hidden'))]
            if len(body) > 8:
                keep, n = [], 0
                for r in b['rows']:
                    is_body = r in body
                    if is_body:
                        n += 1
                        if n > 8 or any(c.get('rowspan') or c.get('hidden') for c in r):
                            continue
                    keep.append(r)
                b['rows'] = keep
        elif t == 'facts':
            b['items'] = [{'html': ''}]
            b['start'] = 1
        elif t == 'text':
            b['html'] = '<div></div>'
        elif t == 'driver':
            cards += 1
            if cards > 2:
                continue
            b.update({'num': '', 'drv': '', 'co': '', 'drvFlag': '', 'coFlag': '', 'pos': 'Championship Position: ', 'pts': 'Points: ',
                      'bio': '', 'stats': 'Starts: <br>Wins: <br>Podiums: <br>Stage Wins: <br>Total Points: ',
                      'res': ['', '', '', ''], 'yres': ['', '', '', ''], 'text': '<div></div>', 'drvFlagManual': False, 'coFlagManual': False})
        elif t == 'image':
            continue
        out.append(b)
    clean = []
    for b in out:
        if b['type'] == 'pagebreak' and (not clean or clean[-1]['type'] == 'pagebreak'):
            continue
        if b['type'] == 'text' and clean and clean[-1]['type'] in ('pagebreak', 'driver'):
            continue
        clean.append(b)
    p['blocks'] = clean
    rally = re.sub(r'\s*20\d\d\s*$', '', project['settings'].get('headerLeft', '')).strip()
    if rally:
        import json as _j
        txt = _j.dumps(p['blocks'], ensure_ascii=False)
        txt = re.sub(re.escape(html.escape(rally)), 'RALLY NAME', txt, flags=re.I)
        p['blocks'] = _j.loads(txt)
    p['settings']['headerLeft'] = 'RALLY NAME 2027'
    p['settings']['headerRight'] = '00 STAGES – 000KM'
    return p
