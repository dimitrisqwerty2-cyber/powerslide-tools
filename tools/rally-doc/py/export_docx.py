"""Turns a builder project (JSON blocks) into a .docx in the WRC preview style."""
import base64
from html import escape as html_escape
import io
import os
import re
from html.parser import HTMLParser

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

ROMAN = 'WRC Clean Roman'
BOLD = 'WRC Clean Bold'
ORANGE = 'FF6600'
# A4 like the original previews; landscape pages use slightly wider margins
PAPER = (8.27, 11.69)
MARGIN = {False: 0.43, True: 0.5}
TOP, BOTTOM = 0.85, 0.9
CONTENT_W = PAPER[0] - 2 * MARGIN[False]  # portrait width between the margins
ALIGN = {'left': WD_ALIGN_PARAGRAPH.LEFT, 'center': WD_ALIGN_PARAGRAPH.CENTER,
         'right': WD_ALIGN_PARAGRAPH.RIGHT, 'justify': WD_ALIGN_PARAGRAPH.JUSTIFY}


def data_bytes(url):
    """image data URL -> stream Word can embed (WebP, AVIF, BMP, TIFF ... are converted to PNG)"""
    raw = base64.b64decode(url.split(',', 1)[1])
    if raw[:4] == bytes([0x89, 0x50, 0x4E, 0x47]) or raw[:3] == bytes([0xFF, 0xD8, 0xFF]) or raw[:4] == b'GIF8':
        return io.BytesIO(raw)
    from PIL import Image
    out = io.BytesIO()
    im = Image.open(io.BytesIO(raw))
    im.save(out, 'PNG')
    out.seek(0)
    return out


# ---------- rich text (the editor's HTML) -> runs
class _Runs(HTMLParser):
    BLOCK = {'div', 'p', 'li'}

    def __init__(self):
        super().__init__()
        self.stack = [{}]
        self.paras = [[]]

    def handle_starttag(self, tag, attrs):
        st = dict(self.stack[-1])
        a = dict(attrs)
        if tag in ('b', 'strong'):
            st['b'] = True
        elif tag in ('i', 'em'):
            st['i'] = True
        elif tag == 'u':
            st['u'] = True
        elif tag == 'sup':
            st['sup'] = True
        elif tag == 'br':
            self.paras[-1].append({'t': '\n', **st})
            return
        if tag == 'font' and a.get('color'):
            st['color'] = a['color']
        style = a.get('style') or ''
        m = re.search(r'(?<![-\w])color:\s*([^;]+)', style)
        if m:
            st['color'] = m.group(1).strip()
        if re.search(r'font-weight:\s*(bold|[6-9]00)', style):
            st['b'] = True
        if re.search(r'font-weight:\s*(normal|[1-4]00)', style):
            st['b'] = False
        if 'font-style: italic' in style or 'font-style:italic' in style:
            st['i'] = True
        if 'vertical-align: super' in style or 'vertical-align:super' in style:
            st['sup'] = True
        if tag in self.BLOCK and self.paras[-1]:
            self.paras.append([])
        self.stack.append(st)

    def handle_endtag(self, tag):
        if tag == 'br':
            return
        if len(self.stack) > 1:
            self.stack.pop()

    def handle_data(self, data):
        self.paras[-1].append({'t': data, **self.stack[-1]})


def css_hex(c):
    if not c:
        return None
    c = c.strip()
    m = re.match(r'rgb\((\d+),\s*(\d+),\s*(\d+)\)', c)
    if m:
        return '%02X%02X%02X' % tuple(int(x) for x in m.groups())
    if c.startswith('#'):
        c = c[1:]
        if len(c) == 3:
            c = ''.join(ch * 2 for ch in c)
        return c.upper()
    return None


def parse_rich(html):
    p = _Runs()
    p.feed(html or '')
    out = []
    for para in p.paras:
        runs = []
        for r in para:
            t = r['t'].replace('\xa0', ' ')
            if t:
                runs.append({**r, 't': t})
        out.append(runs)
    while len(out) > 1 and not out[-1]:
        out.pop()
    return out


def style_run(run, size=None, bold=None, color=None, font=None):
    f = font or (BOLD if bold else ROMAN)
    run.font.name = f
    rpr = run._element.get_or_add_rPr()
    fonts = rpr.find(qn('w:rFonts'))
    if fonts is None:
        fonts = OxmlElement('w:rFonts')
        rpr.insert(0, fonts)
    for k in ('w:ascii', 'w:hAnsi', 'w:cs'):
        fonts.set(qn(k), f)
    if size:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = RGBColor.from_string(color)


def add_rich(par, html, size=10, bold=False, color=None):
    """append rich text to an existing paragraph; extra paragraphs become line breaks"""
    html = re.sub(r'(?:<br\s*/?>|&nbsp;|\s)+$', '', html or '')
    paras = parse_rich(html)
    for k, runs in enumerate(paras):
        if k:
            par.add_run().add_break()
        for r in runs:
            parts = r['t'].split('\n')
            for j, part in enumerate(parts):
                if j:
                    par.add_run().add_break()
                if not part:
                    continue
                run = par.add_run(part)
                b = bold or r.get('b', False)
                if r.get('b') is False:
                    b = False
                style_run(run, size, b, css_hex(r.get('color')) or color)
                if r.get('i'):
                    run.italic = True
                if r.get('u'):
                    run.underline = True
                if r.get('sup'):
                    run.font.superscript = True


def spacing(par, before=0, after=0, line=None):
    pf = par.paragraph_format
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    if line:
        pf.line_spacing = line


# ---------- tables
def shade(cell, fill):
    tcpr = cell._tc.get_or_add_tcPr()
    for s in tcpr.findall(qn('w:shd')):
        tcpr.remove(s)
    if fill:
        sh = OxmlElement('w:shd')
        sh.set(qn('w:val'), 'clear')
        sh.set(qn('w:color'), 'auto')
        sh.set(qn('w:fill'), fill.lstrip('#').upper())
        tcpr.append(sh)


def cell_borders(cell, bd):
    tcpr = cell._tc.get_or_add_tcPr()
    for e in tcpr.findall(qn('w:tcBorders')):
        tcpr.remove(e)
    b = OxmlElement('w:tcBorders')
    for key, side in (('t', 'top'), ('l', 'left'), ('b', 'bottom'), ('r', 'right')):
        e = OxmlElement('w:' + side)
        v = bd.get(key)
        if not v:
            e.set(qn('w:val'), 'nil')
        else:
            e.set(qn('w:val'), v[2] if len(v) > 2 else 'single')
            e.set(qn('w:sz'), str(int(v[0])))
            e.set(qn('w:space'), '0')
            e.set(qn('w:color'), v[1])
        b.append(e)
    # schema order: tcW, gridSpan, vMerge, tcBorders, shd, noWrap, vAlign
    anchor = None
    for tag in ('w:shd', 'w:noWrap', 'w:vAlign'):
        anchor = tcpr.find(qn(tag))
        if anchor is not None:
            break
    if anchor is not None:
        anchor.addprevious(b)
    else:
        tcpr.append(b)


def tc_mar(cell, v):
    tcpr = cell._tc.get_or_add_tcPr()
    m = OxmlElement('w:tcMar')
    for side in ('top', 'left', 'bottom', 'right'):
        e = OxmlElement('w:' + side)
        e.set(qn('w:w'), str(v))
        e.set(qn('w:type'), 'dxa')
        m.append(e)
    anchor = None
    for tag in ('w:noWrap', 'w:vAlign'):
        anchor = tcpr.find(qn(tag))
        if anchor is not None:
            break
    anchor.addprevious(m) if anchor is not None else tcpr.append(m)


def no_wrap(cell):
    tcpr = cell._tc.get_or_add_tcPr()
    if tcpr.find(qn('w:noWrap')) is None:
        nw = OxmlElement('w:noWrap')
        va = tcpr.find(qn('w:vAlign'))
        if va is not None:
            va.addprevious(nw)
        else:
            tcpr.append(nw)


PAGE_PT = 9.3 * 72
CARD_W = [0.48, 0.72, 0.36, 1.86, 1.36, 0.555, 0.555, 0.555, 0.555]  # usable height between header and footer


def keep_together(tbl):
    """rows never split, and every row is chained to the next, so Word moves the whole table to a new page instead of breaking it"""
    trs = tbl._tbl.tr_lst
    for k, tr in enumerate(trs):
        trpr = tr.get_or_add_trPr()
        if trpr.find(qn('w:cantSplit')) is None:
            trpr.insert(0, OxmlElement('w:cantSplit'))
        if k < len(trs) - 1:
            # every underlying cell, including the hidden parts of merged cells
            for tc in tr.tc_lst:
                for p in tc.p_lst:
                    ppr = p.get_or_add_pPr()
                    if ppr.find(qn('w:keepNext')) is None:
                        ppr.insert(0, OxmlElement('w:keepNext'))


def row_height(row, twips, rule='atLeast'):
    trpr = row._tr.get_or_add_trPr()
    h = OxmlElement('w:trHeight')
    h.set(qn('w:val'), str(int(twips)))
    h.set(qn('w:hRule'), rule)
    trpr.append(h)


def table_borders(tbl, color='8C8C8C', size=4, outer=None):
    tblpr = tbl._tbl.tblPr
    b = OxmlElement('w:tblBorders')
    for side in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        e = OxmlElement('w:' + side)
        if color is None:
            e.set(qn('w:val'), 'nil')
        else:
            e.set(qn('w:val'), 'single')
            e.set(qn('w:sz'), str(outer if outer and side in ('top', 'left', 'bottom', 'right') else size))
            e.set(qn('w:color'), color)
        b.append(e)
    tblpr.append(b)


def cell_margins(tbl, lr=60, tb=10):
    tblpr = tbl._tbl.tblPr
    m = OxmlElement('w:tblCellMar')
    for side, v in (('top', tb), ('left', lr), ('bottom', tb), ('right', lr)):
        e = OxmlElement('w:' + side)
        e.set(qn('w:w'), str(v))
        e.set(qn('w:type'), 'dxa')
        m.append(e)
    tblpr.append(m)


def fixed_layout(tbl, widths_in):
    tbl.autofit = False
    tblpr = tbl._tbl.tblPr
    lay = OxmlElement('w:tblLayout')
    lay.set(qn('w:type'), 'fixed')
    tblpr.append(lay)
    grid = tbl._tbl.tblGrid
    for gc, w in zip(grid.findall(qn('w:gridCol')), widths_in):
        gc.set(qn('w:w'), str(int(w * 1440)))
    for row in tbl.rows:
        for k, c in enumerate(row.cells):
            if k < len(widths_in):
                c.width = Inches(widths_in[k])


class Builder:
    def __init__(self, doc, flags, badges=None):
        self.d = Document()
        self.p = doc
        self.flags = flags or {}
        self.badges = badges or {}
        self.settings = doc.get('settings', {})
        self._setup()

    def _setup(self):
        d = self.d
        st = d.styles['Normal']
        st.font.name = ROMAN
        st.font.size = Pt(10)
        st.element.rPr.rFonts.set(qn('w:hAnsi'), ROMAN)
        st.paragraph_format.space_after = Pt(0)
        self.landscape = bool(self.settings.get('landscape'))
        sec = d.sections[0]
        self.page_setup(sec, self.landscape)
        if not self.settings.get('coverHeader', False):
            # cover page: no running header, same footer
            sec.different_first_page_header_footer = True
            fp = sec.first_page_footer.paragraphs[0]
            fp.style = d.styles['Normal']
            fp.paragraph_format.tab_stops.add_tab_stop(Inches(self.cw), WD_TAB_ALIGNMENT.RIGHT)
            style_run(fp.add_run(self.settings.get('footer', '')), 14, True)
            if self.settings.get('footerLogo'):
                fp.add_run('	').add_picture(data_bytes(self.settings['footerLogo']), height=Inches(0.36))

    def page_setup(self, sec, landscape):
        """paper, margins and its own header/footer (the right-hand tab follows the page width)"""
        w, h = PAPER
        sec.orientation = WD_ORIENT.LANDSCAPE if landscape else WD_ORIENT.PORTRAIT
        sec.page_width, sec.page_height = (Inches(h), Inches(w)) if landscape else (Inches(w), Inches(h))
        m = MARGIN[landscape]
        sec.left_margin = sec.right_margin = Inches(m)
        sec.top_margin, sec.bottom_margin = Inches(TOP), Inches(BOTTOM)
        sec.header_distance, sec.footer_distance = Inches(0.45), Inches(0.42)
        self.cw = (h if landscape else w) - 2 * m
        self.page_pt = ((w if landscape else h) - TOP - BOTTOM) * 72 - 6
        s = self.settings
        for part in (sec.header, sec.footer):
            part.is_linked_to_previous = False
            for p in part.paragraphs[1:]:
                p._element.getparent().remove(p._element)
            p = part.paragraphs[0]
            for r in list(p.runs):
                r._element.getparent().remove(r._element)
            p.style = self.d.styles['Normal']
            p.paragraph_format.tab_stops.add_tab_stop(Inches(self.cw), WD_TAB_ALIGNMENT.RIGHT)
        hp = sec.header.paragraphs[0]
        r = hp.add_run(s.get('headerLeft', ''))
        style_run(r, 10, True)
        r = hp.add_run('\t' + s.get('headerRight', ''))
        style_run(r, 10, True)
        fp = sec.footer.paragraphs[0]
        r = fp.add_run(s.get('footer', ''))
        style_run(r, 14, True)
        logo = s.get('footerLogo')
        if logo:
            fp.add_run('\t').add_picture(data_bytes(logo), height=Inches(0.36))

    def flag_run(self, par, code, h_pt, space=True):
        u = self.flags.get(code)
        if not u:
            return
        par.add_run().add_picture(data_bytes(u), height=Pt(h_pt))
        if space:
            par.add_run(' ')

    def build(self, out):
        import json as _json
        rally = re.sub(r'\s*20\d\d\s*$', '', self.settings.get('headerLeft', '')).strip()
        if rally and rally.upper() != 'RALLY NAME':
            # template placeholders take the rally's name
            self.p = _json.loads(_json.dumps(self.p).replace('RALLY NAME', html_escape(rally)))
        blocks = self.p.get('blocks', [])
        self.pending = []      # heading paragraphs waiting for the block they introduce
        self.last_break = None  # the most recent hard page-break paragraph
        # one look for every driver card in the document
        cards = [b for b in blocks if b['type'] == 'driver']
        names = [x for b in cards for x in (b.get('drv', ''), b.get('co', ''))]
        self.card_name_size = min([10] + [fit_size(n, 10, CARD_W[3] - MARGIN_IN, True) for n in names])
        most = max([5] + [len(split_lines(b.get(k, ''))) for b in cards for k in ('bio', 'stats')])
        lh = min(15, (4 * 22 - 4) / most)
        sz = min(10, lh / 1.25)
        for b in cards:
            for k, wid in (('bio', sum(CARD_W[:4])), ('stats', CARD_W[4])):
                for l in split_lines(b.get(k, '')):
                    sz = min(sz, fit_size(l, sz, wid - MARGIN_IN))
        self.card_lines = (lh, sz)
        self.auto_land = False
        for i, b in enumerate(blocks):
            # an automatic landscape stretch ends when ordinary content comes back
            if self.auto_land and b['type'] in ('facts', 'driver', 'text', 'image', 'infobox'):
                self.go_landscape(False)
            if b['type'] == 'pagebreak' and not b.get('auto'):
                self.auto_land = False
            getattr(self, 'b_' + b['type'], self.b_unknown)(b)
            if b['type'] not in ('title', 'heading', 'pagebreak', 'spacer'):
                self.pending = []
                self.last_break = None
        # Word needs a paragraph after a final table
        body = self.d.element.body
        kids = [k for k in body if k.tag != qn('w:sectPr')]
        if kids and kids[-1].tag == qn('w:tbl'):
            self.d.add_paragraph()
        self.d.save(out)

    def b_unknown(self, b):
        pass

    def gap(self, pts):
        p = self.d.add_paragraph()
        spacing(p, 0, 0)
        p.paragraph_format.line_spacing = Pt(max(1, pts))
        return p

    def b_title(self, b):
        p = self.d.add_paragraph()
        p.alignment = ALIGN.get(b.get('align', 'center'))
        spacing(p, b.get('before', 6), b.get('after', 10))
        p.paragraph_format.keep_with_next = True
        add_rich(p, b.get('html', ''), b.get('size', 18), True)
        if b.get('flag') and self.flags.get(b['flag']):
            r = p.add_run(' ')
            r.font.size = Pt(b.get('size', 18))
            p.add_run().add_picture(data_bytes(self.flags[b['flag']]), height=Pt(float(b.get('size', 18)) * 0.78))
        self.pending.append(p._element)

    def b_heading(self, b):
        p = self.d.add_paragraph()
        p.alignment = ALIGN.get(b.get('align', 'left'))
        spacing(p, 10, 4)
        p.paragraph_format.keep_with_next = True
        add_rich(p, b.get('html', ''), b.get('size', 12), True)
        self.pending.append(p._element)

    def b_text(self, b):
        for runs_html in split_paras(b.get('html', '')):
            p = self.d.add_paragraph()
            p.alignment = ALIGN.get(b.get('align', 'justify'))
            spacing(p, 0, b.get('after', 6), 1.1)
            add_rich(p, runs_html, b.get('size', 10))

    def b_facts(self, b):
        n = int(b.get('start', 1) or 1)
        for it in b.get('items', []):
            p = self.d.add_paragraph()
            pf = p.paragraph_format
            pf.left_indent = Inches(0.32)
            pf.first_line_indent = Inches(-0.32)
            pf.tab_stops.add_tab_stop(Inches(0.32))
            spacing(p, 0, 2, 1.1)
            r = p.add_run('%d.\t' % n)
            style_run(r, b.get('size', 10), False, ORANGE)
            add_rich(p, it.get('html', ''), b.get('size', 10), False, ORANGE if it.get('orange') else None)
            n += 1

    def b_spacer(self, b):
        self.gap(b.get('h', 12))

    def b_pagebreak(self, b):
        want = bool(b.get('landscape', self.landscape))
        if b.get('hard') and want == self.landscape:
            # between two pairs of driver cards: a hairline paragraph that starts the page, so the card stands at the top
            p = self.d.add_paragraph()
            f = p.paragraph_format
            f.page_break_before = True
            f.space_before = f.space_after = Pt(0)
            f.line_spacing = Pt(1)
            self.last_break = p._element
            self.pending = []
            return
        if b.get('auto') and want == self.landscape:
            # automatic breaks are the editor's preview of where pages end; Word flows the real
            # pages itself (tables, cards and headings are kept together), so no hard break here
            return
        if want != self.landscape:
            from docx.enum.section import WD_SECTION
            sec = self.d.add_section(WD_SECTION.NEW_PAGE)
            sec.different_first_page_header_footer = False
            self.landscape = want
            self.page_setup(sec, want)
            return
        p = self.d.add_paragraph()
        p.add_run().add_break(WD_BREAK.PAGE)
        self.last_break = p._element
        self.pending = []

    def go_landscape(self, land=True):
        """start a new section in the given orientation; headings waiting for the next block move with it"""
        from docx.enum.section import WD_SECTION
        body = self.d.element.body
        moving = list(self.pending)
        for el in moving:
            el.getparent().remove(el)
        if self.last_break is not None and self.last_break.getparent() is not None:
            self.last_break.getparent().remove(self.last_break)   # the section break already starts a page
        sec = self.d.add_section(WD_SECTION.NEW_PAGE)
        sec.different_first_page_header_footer = False   # only the cover page goes without a header
        self.landscape = land
        self.auto_land = land
        self.page_setup(sec, land)
        end = body.find(qn('w:sectPr'))
        for el in moving:
            end.addprevious(el)
        self.last_break = None

    def b_image(self, b):
        if not b.get('src'):
            return
        p = self.d.add_paragraph()
        p.alignment = ALIGN.get(b.get('align', 'center'))
        spacing(p, 4, 2 if b.get('caption') else 8)
        p.add_run().add_picture(data_bytes(b['src']), width=Inches(self.cw * b.get('width', 100) / 100))
        if b.get('caption'):
            c = self.d.add_paragraph()
            c.alignment = ALIGN.get(b.get('align', 'center'))
            spacing(c, 0, 8)
            add_rich(c, b['caption'], 8, False, '595959')

    # generic grid --------------------------------------------------------
    def b_table(self, b):
        rows = b.get('rows', [])
        cols = b.get('cols') or []
        ncol = len(cols)
        if not rows or not ncol:
            return
        if not self.landscape and self.settings.get('autoLandscape', True):
            # championship-style grids (12+ columns) always get a landscape page; other tables
            # only when they would really have to shrink to fit a portrait page
            _, s_port = autofit(b, self.cw * b.get('width', 100) / 100, b.get('size', 8), self.cw)
            lw = PAPER[1] - 2 * MARGIN[True]
            _, s_land = autofit(b, lw * b.get('width', 100) / 100, b.get('size', 8), lw)
            if ncol >= 12 or (s_port < b.get('size', 8) - 1.0 and s_land > s_port + 0.5):
                self.go_landscape(True)
        width = self.cw * b.get('width', 100) / 100
        if b.get('fit'):   # laid out to the page by the builder already (team history): same widths and text size here
            tot = sum(b['cols'])
            widths, base_size = [width * c / tot for c in b['cols']], b.get('size', 8)
        else:
            widths, base_size = autofit(b, width, b.get('size', 8), self.cw)
        b = dict(b, size=base_size)
        t = self.d.add_table(rows=len(rows), cols=ncol)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        bcol = (b.get('border') or '000000').lstrip('#')
        style = b.get('borders', 'grid')
        table_borders(t, None)
        cell_margins(t, 25 if b.get('fit') else 57, 0)
        fixed_layout(t, widths)
        size = b.get('size', 8)
        merges = []
        for ri, row in enumerate(rows):
            ci = 0
            for cell in row:
                span = max(1, int(cell.get('span', 1)))
                if ci >= ncol:
                    break
                if not cell.get('hidden'):
                    merges.append((ri, ci, span, int(cell.get('rowspan', 1) or 1), cell))
                ci += span
        heights = b.get('heights') or []
        base = [max((heights[ri][0] if ri < len(heights) and heights[ri] else 0), int(size * 20 * 1.45)) for ri in range(len(rows))]
        # a table never gets taller than a page (less room for a heading): shrink rows and text together.
        # real rows come out ~15% taller than set (borders, font ascent), so plan with that
        scale = min(1.0, (self.page_pt - 70) * 20 / max(1, sum(base) * 1.15))
        size = max(5.5, round(size * scale * 2) / 2) if scale < 1 else size
        for ri, r in enumerate(t.rows):
            row_height(r, max(150, int(base[ri] * scale)), 'exact' if scale < 1 else 'atLeast')
        self._scale = scale
        size = min(size, base_size)
        nrow = len(rows)
        for ri, ci, span, rs, cell in merges:
            c = t.cell(ri, ci)
            last_r = min(len(rows) - 1, ri + rs - 1)
            last_c = min(ncol - 1, ci + span - 1)
            if span > 1 or last_r > ri:
                c = c.merge(t.cell(last_r, last_c))
                for extra in c.paragraphs[1:]:
                    extra._element.getparent().remove(extra._element)
            self.fill_cell(c, cell, (cell.get('size') if b.get('fit') else None) or size, sum(widths[ci:last_c + 1]) - 0.08)
            bd = cell.get('bd') or default_bd(style, bcol, ri == 0, last_r == nrow - 1, ci == 0, last_c == ncol - 1)
            cell_borders(c, bd)
            if b.get('nowrap', True) or cell.get('nw'):
                no_wrap(c)
        keep_together(t)
        self.gap(b.get('after', 8))

    def fill_cell(self, c, cell, size, width_in=None):
        shade(c, cell.get('fill'))
        c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        p = c.paragraphs[0]
        p.alignment = ALIGN.get(cell.get('align', 'center'))
        spacing(p, 0, 0, 1.0)
        has_text = bool(re.sub(r'<[^>]+>|&nbsp;|\s', '', cell.get('html', '') or ''))
        icons = []
        if cell.get('badge') and self.badges.get(cell['badge']):
            r = p.add_run()
            r.add_picture(data_bytes(self.badges[cell['badge']]), height=Pt(size * (1.25 if has_text else 1.35)))
            icons.append(r)
            if has_text:
                # a logo next to text: lowered so its middle is level with the letters
                pos = OxmlElement('w:position')
                pos.set(qn('w:val'), str(-int(round(size * 0.27 * 2))))
                r._r.get_or_add_rPr().append(pos)
            if cell.get('flag') or has_text:
                icons.append(p.add_run(' '))
                if has_text:
                    icons[-1].font.size = Pt(size)
        if cell.get('flag') and self.flags.get(cell['flag']):
            r = p.add_run()
            r.add_picture(data_bytes(self.flags[cell['flag']]), height=Pt(size * 1.15))
            icons.append(r)
            if has_text:
                p.add_run(' ')
        if icons and not has_text:
            # icon-only cell: shrink the text line to nothing so the picture sits dead centre, both ways
            for r in icons:
                r.font.size = Pt(1)
            ppr = p._p.get_or_add_pPr()
            rpr = OxmlElement('w:rPr')
            for tag in ('w:sz', 'w:szCs'):
                e = OxmlElement(tag)
                e.set(qn('w:val'), '2')
                rpr.append(e)
            ppr.append(rpr)
            return
        if not has_text:
            # empty cell: its paragraph mark takes the table's text size, not Word's 11 pt default
            ppr = p._p.get_or_add_pPr()
            rpr = OxmlElement('w:rPr')
            for tag in ('w:sz', 'w:szCs'):
                e = OxmlElement(tag)
                e.set(qn('w:val'), str(int(round(size * 2))))
                rpr.append(e)
            ppr.append(rpr)
        sz = size
        add_rich(p, cell.get('html', ''), sz, cell.get('bold', False),
                 (cell.get('color') or '').lstrip('#') or None)

    def b_infobox(self, b):
        rows = b.get('rows', [])
        n = max(1, len(rows))
        t = self.d.add_table(rows=n, cols=2)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        table_borders(t, '000000', 4, 12)
        cell_margins(t, 90, 0)
        fixed_layout(t, [3.0, 3.6])
        left = t.cell(0, 0).merge(t.cell(n - 1, 0)) if n > 1 else t.cell(0, 0)
        left.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        lp = left.paragraphs[0]
        lp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        if b.get('logo'):
            lp.add_run().add_picture(data_bytes(b['logo']), width=Inches(2.6))
        for i, r in enumerate(rows):
            c = t.cell(i, 1)
            c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            p = c.paragraphs[0]
            spacing(p, 1, 1)
            add_rich(p, r, b.get('size', 10), True)
        self.gap(10)

    def b_driver(self, b):
        """every card is identical in size: fixed column widths and exact row heights.
        columns: number | badge | flag | name | stats | 4 results"""
        size = 8
        w = CARD_W
        N = len(w)
        t = self.d.add_table(rows=6, cols=N)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        table_borders(t, None)
        cell_margins(t, 70, 0)
        fixed_layout(t, w)
        for ri, row in enumerate(t.rows):
            row_height(row, 380 if ri < 2 else 440, 'exact')
        C = t.cell
        inner, outer = [4, 'A6A6A6'], [8, '000000']

        def box(c, fill=None):
            shade(c, fill)
            c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            p = c.paragraphs[0]
            spacing(p, 0, 0, 1.0)
            for extra in c.paragraphs[1:]:
                extra._element.getparent().remove(extra._element)
            return p

        num = C(0, 0).merge(C(1, 0))
        p = box(num, b.get('numFill', '000000'))
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        add_rich(p, b.get('num', ''), 16, True, b.get('numColor', 'FFD400').lstrip('#'))
        badge = C(0, 1).merge(C(1, 1))
        p = box(badge)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.line_spacing = None
        tc_mar(badge, 0)
        if b.get('brand') and self.badges.get(b['brand']):
            p.add_run().add_picture(data_bytes(self.badges[b['brand']]), height=Pt(32))
        for ri, (fk, nk, bold) in enumerate((('drvFlag', 'drv', True), ('coFlag', 'co', False))):
            fp = box(C(ri, 2))
            fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
            fp.paragraph_format.line_spacing = None
            if b.get(fk):
                self.flag_run(fp, b[fk], 10, space=False)
            nc = C(ri, 3)
            np_ = box(nc)
            no_wrap(nc)
            add_rich(np_, b.get(nk, ''), self.card_name_size, bold)
        for (c0, c1, k) in ((4, 6, 'pos'), (7, 8, 'pts')):
            c = C(0, c0).merge(C(1, c1))
            p = box(c)
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            no_wrap(c)
            add_rich(p, b.get(k, ''), 10.5, True)
        for (c0, c1, k) in ((0, 3, 'bio'), (4, 4, 'stats')):
            c = C(2, c0).merge(C(5, c1))
            box(c)
            lines = split_lines(b.get(k, ''))
            lh, sz = self.card_lines
            ls = Pt(lh)
            first = True
            for line in lines:
                p = c.paragraphs[0] if first else c.add_paragraph()
                first = False
                spacing(p, 0, 0, ls)
                add_rich(p, line, sz)
        grids = [('heads', True), ('res', False), ('years', True), ('yres', False)]
        for gi, (k, head) in enumerate(grids):
            vals = (b.get(k) or []) + [''] * 4
            for j in range(4):
                c = C(2 + gi, 5 + j)
                p = box(c, b.get('headFill', 'FC4C02') if head else None)
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                no_wrap(c)
                add_rich(p, vals[j], 10, head)
        keep_together(t)
        for c in t.rows[-1].cells:
            for p in c.paragraphs:
                p.paragraph_format.keep_with_next = bool(b.get('text'))
        # borders on every underlying cell (merged ones included) so the frame never has gaps
        for ri, tr in enumerate(t._tbl.tr_lst):
            g = 0
            for tc in tr.tc_lst:
                span = tc.grid_span
                cell = type(C(0, 0))(tc, t)
                cell_borders(cell, {'t': outer if ri == 0 else inner, 'b': outer if ri == 5 else inner,
                                    'l': outer if g == 0 else inner, 'r': outer if g + span >= N else inner})
                g += span
        if b.get('text'):
            inset = Inches(max(0, (self.cw - sum(CARD_W)) / 2))   # the card is centred: line the text up with its frame
            for h in split_paras(b['text']):
                p = self.d.add_paragraph()
                p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                p.paragraph_format.left_indent = inset
                p.paragraph_format.right_indent = inset
                spacing(p, 3, 2, 1.05)
                add_rich(p, h, 8.5)
        self.gap(b.get('after', 12))

MARGIN_IN = 2 * 57 / 1440 + 0.03


def cell_need(cell, size):
    w = max([text_width(l, size, cell.get('bold', False)) for l in split_lines(cell.get('html', ''))] or [0])
    if cell.get('flag'):
        w += size * 1.15 * 1.5 / 72 + size * 0.3 / 72
    if cell.get('badge'):
        w += size * 1.5 * 1.5 / 72 + size * 0.3 / 72
    return w + MARGIN_IN


def autofit(b, width, size, limit=CONTENT_W):
    """Column widths sized to their content (like Word's autofit) inside `width` inches.
    Columns that started out equal stay equal. If the content can't fit even at full page width,
    the whole table's text gets one smaller size - never cell by cell."""
    cols, rows = b['cols'], b['rows']
    n = len(cols)
    tot = sum(cols)
    orig = [width * c / tot for c in cols]

    def needs(sz):
        need = [0.18] * n
        spans = []
        for row in rows:
            ci = 0
            for cell in row:
                sp = max(1, int(cell.get('span', 1)))
                if not cell.get('hidden') and ci < n:
                    if sp == 1:
                        need[ci] = max(need[ci], cell_need(cell, sz))
                    else:
                        spans.append((ci, min(n, ci + sp), cell_need(cell, sz)))
                ci += sp
        # equal columns in the source stay equal
        groups = {}
        for i, c in enumerate(cols):
            groups.setdefault(round(c, 2), []).append(i)
        for g in groups.values():
            if len(g) > 2:
                m = max(need[i] for i in g)
                for i in g:
                    need[i] = m
        for a, z, w in spans:
            have = sum(need[a:z])
            if have < w:
                for i in range(a, z):
                    need[i] += (w - have) / (z - a)
        return need

    need = needs(size)
    if sum(need) > width:
        width = min(limit, sum(need))
    while sum(need) > width and size > 5.5:
        size -= 0.25
        need = needs(size)
    spare = width - sum(need)
    if spare > 0:
        # hand the spare room out in proportion to the original layout
        weights = [max(0.0, o - nd) for o, nd in zip(orig, need)]
        ws = sum(weights)
        if ws <= 0:
            weights, ws = need, sum(need)
        need = [nd + spare * wt / ws for nd, wt in zip(need, weights)]
    return need, size


def default_bd(style, color, top, bottom, left, right):
    line = [4, color]
    if style == 'none':
        return {}
    if style == 'outer':
        return {'t': line if top else None, 'b': line if bottom else None, 'l': line if left else None, 'r': line if right else None}
    if style == 'rows':
        return {'t': line, 'b': line, 'l': line if left else None, 'r': line if right else None}
    return {'t': line, 'b': line, 'l': line, 'r': line}


_FONTS = {}


def text_width(html, size, bold=False):
    """width in inches of html text set in WRC Clean at `size` pt (measured with the real font)"""
    from PIL import ImageFont
    here = os.path.dirname(os.path.abspath(__file__))
    plain = re.sub(r'<[^>]+>', '', html or '').replace('&amp;', '&').replace('&nbsp;', ' ').replace('&lt;', '<')
    sup = sum(len(m) for m in re.findall(r'vertical-align:\s*super[^>]*>([^<]*)<', html or ''))
    bold = bold or bool(re.search(r'<b>|font-weight:\s*(bold|[6-9]00)', html or ''))
    key = 'bold' if bold else 'roman'
    if key not in _FONTS:
        _FONTS[key] = ImageFont.truetype(os.path.join(here, 'static', 'wrc-bold.ttf' if bold else 'wrc-roman.ttf'), 100)
    w = _FONTS[key].getlength(plain) * size / 100 / 72
    return w * 1.03 - sup * size * 0.2 / 72


def fit_size(html, size, width_in, bold=False):
    """largest size (down to 6pt) at which the text stays on one line in width_in"""
    while size > 5.5 and text_width(html, size, bold) > width_in:
        size -= 0.25
    return size


def split_paras(html):
    """editor HTML -> list of HTML strings, one per paragraph"""
    html = html or ''
    parts = re.split(r'</?(?:div|p)[^>]*>', html)
    out = [x for x in parts if re.sub(r'<[^>]+>|\s|&nbsp;', '', x)]
    return out or ([''] if not html else [html])


def split_lines(html):
    html = re.sub(r'(?:<br\s*/?>|&nbsp;|\s)+$', '', html or '')
    html = re.sub(r'</(div|p)>', '<br>', html)
    html = re.sub(r'<(div|p)[^>]*>', '', html)
    return [x for x in re.split(r'<br\s*/?>', html) if re.sub(r'<[^>]+>|\s|&nbsp;', '', x)]


def export(project, flags, out, badges=None):
    Builder(project, flags, badges).build(out)
