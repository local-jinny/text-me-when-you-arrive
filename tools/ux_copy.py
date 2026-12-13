#!/usr/bin/env python3
"""UX 라이팅 엑셀 만들기 · 반영하기 (외부 라이브러리 없이 xlsx 를 직접 읽고 쓴다)

  python3 tools/ux_copy.py build            → UX라이팅.xlsx 만들기 (지금 소스에 적힌 문구로)
  python3 tools/ux_copy.py apply [파일.xlsx] → '수정 문구' 칸에 적은 글을 소스에 반영 (빈칸은 그대로)
  python3 tools/ux_copy.py check            → 목록의 문구가 소스에서 모두 찾아지는지 확인

엑셀의 {이름} 은 데이터 숫자가 들어가는 자리. 옮기거나 지울 수는 있지만 이름을 바꾸면 반영되지 않는다.
반영한 뒤에는 tools/ux_copy_state.json 이 새 문구를 기억하므로, 다시 build 하면 고친 문구가 '현재 문구'가 된다.
"""
import json, os, re, sys, zipfile, datetime
from xml.sax.saxutils import escape as xesc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(ROOT, 'tools', 'ux_copy_state.json')
XLSX = os.path.join(os.path.dirname(ROOT), '01_기획', 'UX라이팅.xlsx')
sys.path.insert(0, os.path.join(ROOT, 'tools'))

PH = re.compile(r'\$\{')


def split_exprs(raw):
    """raw 안의 ${...} 를 (시작, 끝, 식) 목록으로 (중괄호 짝 맞춤)"""
    out, i = [], 0
    while True:
        m = PH.search(raw, i)
        if not m: return out
        k, dep = m.end(), 1
        while dep:
            if raw[k] == '{': dep += 1
            elif raw[k] == '}': dep -= 1
            k += 1
        out.append((m.start(), k, raw[m.start():k])); i = k


def to_display(e):
    raw, parts, names = e['raw'], split_exprs(e['raw']), e['names']
    s, last = '', 0
    for (a, b, _), nm in zip(parts, names):
        s += raw[last:a] + '{' + nm + '}'; last = b
    s += raw[last:]
    return s.replace('\\`', '`').replace("\\'", "'").replace('\\"', '"')  # 소스의 이스케이프는 엑셀에서 숨긴다


def load_entries():
    if os.path.exists(STATE):
        return json.load(open(STATE, encoding='utf-8'))
    from ux_copy_registry import ENTRIES
    ents = []
    for i, e in enumerate(ENTRIES, 1):
        e = dict(e); e['id'] = f'U{i:03d}'
        assert len(split_exprs(e['raw'])) == len(e['names']), (e['id'], e['raw'], e['names'])
        assert len(set(e['names'])) == len(e['names']), (e['id'], '이름 중복')
        ents.append(e)
    return ents


def src(path): return open(os.path.join(ROOT, path), encoding='utf-8').read()


def locate(e, text):
    """소스에서 찾을 조각과 그 개수. ctx 가 없으면 따옴표로 감싼 원문"""
    if e.get('ctx'):
        return e['ctx'], text.count(e['ctx'])
    for q in ("'", '"', '`'):
        f = q + e['raw'] + q
        c = text.count(f)
        if c: return f, c
    return None, 0


def quote_kind(e, find):
    if e['file'].endswith('.html'): return 'html'
    for q in ("'", '"', '`'):
        if q + e['raw'] + q in find: return q
    return '`'  # 템플릿 문자열 안의 HTML 조각 (인트로 데이터 섹션)


def check(ents, quiet=False):
    bad = []
    cache = {}
    for e in ents:
        t = cache.setdefault(e['file'], src(e['file']))
        f, c = locate(e, t)
        if not f or c == 0: bad.append((e['id'], e['file'], to_display(e), '못 찾음'))
        elif e['raw'] not in f: bad.append((e['id'], e['file'], to_display(e), '조각 안에 원문이 없음'))
        elif e.get('count') and c != e['count']: bad.append((e['id'], e['file'], to_display(e), f'{c}곳 (예상 {e["count"]})'))
        else: e['count'] = c
    if not quiet:
        for b in bad: print('  ✗', *b)
        print(f'{len(ents) - len(bad)}/{len(ents)}개 확인')
    return not bad


# ---------------------------------------------------------------- xlsx 쓰기
COLS = [('A', '번호', 7), ('B', '페이지', 20), ('C', '구분', 9), ('D', '위치', 30), ('E', '현재 문구', 56), ('F', '수정 문구', 56), ('G', '메모', 22), ('H', '데이터 자리', 22)]


def cell(ref, v, style):
    if v is None or v == '': return f'<c r="{ref}" s="{style}"/>'
    return f'<c r="{ref}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{xesc(str(v))}</t></is></c>'


def sheet_xml(rows, widths, header_style=1, body_styles=None, freeze=True):
    cols = ''.join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths, 1))
    body = []
    for r, row in enumerate(rows, 1):
        cs = []
        for c, v in enumerate(row):
            L = chr(65 + c)
            st = header_style if r == 1 and freeze else (body_styles[c] if body_styles else 2)
            cs.append(cell(f'{L}{r}', v, st))
        body.append(f'<row r="{r}">{"".join(cs)}</row>')
    pane = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' if freeze else ''
    auto = f'<autoFilter ref="A1:{chr(64 + len(widths))}{len(rows)}"/>' if freeze else ''
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            f'{pane}<cols>{cols}</cols><sheetData>{"".join(body)}</sheetData>{auto}</worksheet>')


STYLES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          '<fonts count="3"><font><sz val="11"/><name val="Apple SD Gothic Neo"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Apple SD Gothic Neo"/></font><font><sz val="10"/><color rgb="FF777777"/><name val="Apple SD Gothic Neo"/></font></fonts>'
          '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FF2B2F63"/><bgColor indexed="64"/></patternFill></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF6C8"/><bgColor indexed="64"/></patternFill></fill></fills>'
          '<borders count="2"><border/><border><left style="thin"><color rgb="FFDDDDDD"/></left><right style="thin"><color rgb="FFDDDDDD"/></right><top style="thin"><color rgb="FFDDDDDD"/></top><bottom style="thin"><color rgb="FFDDDDDD"/></bottom></border></borders>'
          '<cellStyleXfs count="1"><xf/></cellStyleXfs>'
          '<cellXfs count="5">'
          '<xf/>'
          '<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'
          '<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
          '<xf fillId="3" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
          '<xf fontId="2" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
          '</cellXfs></styleSheet>')

GUIDE = [
    ['UX 라이팅 수정 파일 · 읽는 법'],
    [''],
    ['1. ‘문구’ 시트의 노란 칸(F열 · 수정 문구)에 바꿀 글을 적어 주세요. 비워 두면 지금 문구 그대로 둡니다.'],
    ['2. {중괄호} 는 데이터 숫자가 들어가는 자리예요. 문장 안에서 옮기거나 지울 수는 있지만, 중괄호 안 이름은 바꾸지 마세요.'],
    ['    예) 오늘 휴대폰은 {메시지 수}번 울렸어요.  →  {메시지 수}번, 오늘 휴대폰이 울렸어요.'],
    ['3. <br> 은 줄바꿈, <b>…</b> 는 굵게, <small>…</small> 은 작은 글씨예요. 칸 안에서 줄을 바꾸면(Alt/Option+Enter) HTML 문구에서는 <br> 로 바뀌어요.'],
    ['4. 같은 문구가 화면 여러 곳에 쓰이면 한 줄로 묶었어요 (위치 칸에 적어 둠). 고치면 모든 곳이 함께 바뀝니다.'],
    ['5. 메모(G열)는 자유롭게 쓰세요. 반영에는 쓰이지 않아요. 행 순서를 바꾸거나 필터를 써도 괜찮아요 (번호로 찾습니다).'],
    ['6. 다 고친 뒤 이 파일을 저장하고 알려 주세요. 그대로 화면에 반영합니다.'],
    [''],
    ['넣지 않은 것: 데이터 값 · 범례 · ? 조작 안내 · 화면 아래 안내(힌트) · 처음 안내 카드 본문 · 하룻밤 결말 한 줄'],
]


def build(path=XLSX):
    ents = load_entries()
    if not check(ents, quiet=True):
        check(ents); sys.exit('목록과 소스가 맞지 않아 만들지 않았습니다.')
    rows = [[c[1] for c in COLS]]
    for e in ents:
        rows.append([e['id'], e['page'], e['kind'], e['where'] + (f' · {e["count"]}곳' if e['count'] > 1 else ''), to_display(e), '', '', ', '.join('{' + n + '}' for n in e['names'])])
    sheet1 = sheet_xml(rows, [c[2] for c in COLS], body_styles=[2, 2, 2, 4, 2, 3, 2, 4])
    sheet2 = sheet_xml(GUIDE, [120], freeze=False, body_styles=[2])
    files = {
        '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="문구" sheetId="1" r:id="rId1"/><sheet name="읽는 법" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'문구\'!$A$1:$H$' + str(len(rows)) + '</definedName></definedNames></workbook>',
        'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
        'xl/styles.xml': STYLES,
        'xl/worksheets/sheet1.xml': sheet1,
        'xl/worksheets/sheet2.xml': sheet2,
    }
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for k, v in files.items(): z.writestr(k, v)
    if not os.path.exists(STATE): save_state(ents)
    print(f'{path} · 문구 {len(ents)}개')


def save_state(ents):
    json.dump(ents, open(STATE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


# ---------------------------------------------------------------- xlsx 읽기 (Excel · Numbers · 구글 시트가 저장한 파일)
NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
RNS = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'


def read_rows(path, want='문구'):
    import xml.etree.ElementTree as ET
    z = zipfile.ZipFile(path)
    names = z.namelist()
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
    rmap = {r.get('Id'): r.get('Target') for r in rels}
    target = None
    for sh in wb.iter(NS + 'sheet'):
        if sh.get('name') == want or target is None:
            t = rmap[sh.get(RNS + 'id')]
            target = t.lstrip('/') if t.startswith('/') else 'xl/' + t
            if sh.get('name') == want: break
    shared = []
    if 'xl/sharedStrings.xml' in names:
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).iter(NS + 'si'):
            shared.append(''.join(t.text or '' for t in si.iter(NS + 't') if not any(True for _ in [])) )
        # 발음(rPh) 안의 글자는 빼고 다시
        shared = []
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(NS + 'si'):
            parts = []
            for ch in si:
                if ch.tag == NS + 't': parts.append(ch.text or '')
                elif ch.tag == NS + 'r':
                    for t in ch.iter(NS + 't'): parts.append(t.text or '')
            shared.append(''.join(parts))
    rows = []
    for row in ET.fromstring(z.read(target)).iter(NS + 'row'):
        vals = {}
        for c in row.iter(NS + 'c'):
            col = re.match(r'[A-Z]+', c.get('r')).group(0)
            t = c.get('t')
            if t == 's': v = shared[int(c.find(NS + 'v').text)]
            elif t == 'inlineStr': v = ''.join(x.text or '' for x in c.iter(NS + 't'))
            else:
                ve = c.find(NS + 'v'); v = ve.text if ve is not None else ''
            vals[col] = v or ''
        rows.append(vals)
    return rows


def to_raw(e, text, kind):
    """엑셀 글 → 소스 글. {이름} 은 원래 식으로, 따옴표·줄바꿈은 그 자리에 맞게"""
    exprs = {nm: ex for (_, _, ex), nm in zip(split_exprs(e['raw']), e['names'])}
    text = text.replace('\r\n', '\n').replace('\r', '\n').strip('\n')
    unknown = [m for m in re.findall(r'\{([^{}]+)\}', text) if m not in exprs]
    if unknown: raise ValueError(f'모르는 데이터 자리 {{{"}, {".join(unknown)}}} (쓸 수 있는 것: {", ".join("{" + n + "}" for n in e["names"]) or "없음"})')
    if kind == 'html' or kind == '`' and e['file'].endswith('screen-intro.js'):
        text = text.replace('\n', '<br>')
    elif '\n' in text:
        text = text.replace('\n', ' ')
    # 자리표시를 잠시 빼 두고 글자만 이스케이프
    keep = []
    def hold(m): keep.append(exprs[m.group(1)]); return f'\x00{len(keep) - 1}\x00'
    text = re.sub(r'\{([^{}]+)\}', hold, text)
    if kind == "'": text = text.replace('\\', '\\\\').replace("'", "\\'")
    elif kind == '"': text = text.replace('\\', '\\\\').replace('"', '\\"')
    elif kind == '`': text = text.replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')
    return re.sub(r'\x00(\d+)\x00', lambda m: keep[int(m.group(1))], text)


def apply(path=XLSX):
    ents = load_entries()
    if not check(ents, quiet=True): check(ents); sys.exit('소스가 목록과 맞지 않습니다. 먼저 확인이 필요해요.')
    rows = read_rows(path)
    head = rows[0] if rows else {}
    col = {v: k for k, v in head.items()}
    cid, cnew = col.get('번호', 'A'), col.get('수정 문구', 'F')
    edits = {r.get(cid, '').strip(): r.get(cnew, '') for r in rows[1:] if r.get(cnew, '').strip()}
    byid = {e['id']: e for e in ents}
    texts, changed, errors, same = {}, [], [], 0
    for id_, new in edits.items():
        e = byid.get(id_)
        if not e: errors.append((id_, '목록에 없는 번호')); continue
        if new.strip() == to_display(e): same += 1; continue
        t = texts.setdefault(e['file'], src(e['file']))
        find, c = locate(e, t)
        kind = quote_kind(e, find)
        try: newraw = to_raw(e, new.strip(), kind)
        except ValueError as er: errors.append((id_, str(er))); continue
        newfind = find.replace(e['raw'], newraw, 1)
        if c != e['count']: errors.append((id_, f'소스에서 {c}곳 (예상 {e["count"]})')); continue
        texts[e['file']] = t.replace(find, newfind)
        if e.get('ctx'): e['ctx'] = newfind
        old = to_display(e); e['raw'] = newraw
        changed.append((id_, e['page'], old, to_display(e)))
    for id_, msg in errors: print('  ✗', id_, msg)
    if errors and '--force' not in sys.argv:
        sys.exit(f'고칠 것 {len(errors)}개가 있어 아무것도 반영하지 않았습니다. (바뀌는 것 {len(changed)}개)')
    for f, t in texts.items(): open(os.path.join(ROOT, f), 'w', encoding='utf-8').write(t)
    # 바뀐 스크립트는 캐시 번호를 올린다
    html = src('index.html')
    for f in {e['file'] for e in ents if any(e['id'] == c[0] for c in changed)}:
        if f.startswith('src/'):
            html = re.sub(re.escape(f) + r'\?v=(\d+)', lambda m: f'{f}?v={int(m.group(1)) + 1}', html)
    open(os.path.join(ROOT, 'index.html'), 'w', encoding='utf-8').write(html)
    save_state(ents)
    log = os.path.join(ROOT, 'tools', 'ux_copy_log.md')
    with open(log, 'a', encoding='utf-8') as L:
        L.write(f'\n## {datetime.datetime.now():%Y-%m-%d %H:%M} · {os.path.basename(path)} · {len(changed)}개\n\n')
        for id_, pg, a, b in changed: L.write(f'- {id_} ({pg}) {a} → {b}\n')
    for id_, pg, a, b in changed: print(f'  ✓ {id_} {a}  →  {b}')
    print(f'반영 {len(changed)}개 · 같아서 건너뜀 {same}개 · 기록: tools/ux_copy_log.md')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'check'
    arg = next((a for a in sys.argv[2:] if not a.startswith('--')), None)
    if cmd == 'build': build(arg or XLSX)
    elif cmd == 'apply': apply(arg or XLSX)
    else: check(load_entries())
