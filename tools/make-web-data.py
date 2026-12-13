# 웹 본편 데이터 만들기 (한 번에):
#   ① 도착 데이터시트(make_sheet.py · make_my_sheet.py 가 카카오톡 내보내기에서 만든 것) → data/messages.csv, data/mine.csv
#   ② 수원시 일몰 시각·달의 나이 → data/sun_moon.csv  (NOAA 태양 위치 근사식 · 삭망월 근사)
#   ③ 셋을 src/data-embedded.js 에 담는다 (index.html 을 파일로 바로 열어도 읽히도록)
# 받는 사람이 '나'인 메시지만, 가린 글(text_masked)만 쓴다. length 는 원문 글자 수(별 크기 = 실제 길이).
# 내 답장은 글(장소가 남아 있음)은 넣지 않고 걸린 시간만 넣는다.
# 실행: python3 prototype/tools/make-web-data.py
import csv, io, json, os, sys, math, datetime as dt

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                                   # prototype/
SHEET = os.path.join(os.path.dirname(ROOT), '02_데이터', '도착 데이터시트', '도착안부_메시지.csv')
NIGHTS = os.path.join(os.path.dirname(ROOT), '02_데이터', '도착 데이터시트', '도착안부_밤별.csv')

# 시트(make_sheet.py)는 이미 이름을 ○○, 역 이름을 [역]으로 가려 둔다. 웹에서는 가명으로 바꿔 읽기 쉽게:
#   ○○이·○○ → 지니, ○○아 → 지니야 (주인공 가명, 받침 없는 이름이라) · [역] → 수원 (공개해도 되는 도시 이름). 그 밖의 장소는 [장소] 그대로
SUBS = [('○○이', '지니'), ('○○아', '지니야'), ('○○', '지니'), ('[역]', '수원')]
def mask(s):
    for a, b in SUBS: s = s.replace(a, b)
    return s

outcome = {r['night']: r.get('outcome', '') for r in csv.DictReader(open(NIGHTS, encoding='utf-8-sig'))}

COLS = ['night', 'datetime', 'sender', 'type', 'message', 'length',
        'category', 'tone', 'ack_only', 'question', 'me_replied', 'me_reply_min', 'outcome']
buf = io.StringIO()
w = csv.writer(buf, lineterminator='\n')
w.writerow(COLS)
n = 0
for r in csv.DictReader(open(SHEET, encoding='utf-8-sig')):
    if r['to'] != '나':
        continue
    w.writerow([r['night'], r['datetime'], r['sender'], r['type'], mask(r['text_masked']), r['length'],
                r['category'], r['tone'], r['ack_only'], r['question'], r['me_replied'], r['me_reply_min'],
                outcome.get(r['night'], '')])
    n += 1
text = buf.getvalue()

# 내가 보낸 메시지 (도착안부_내메시지.csv, make_my_sheet.py 가 만든 것) — 장소는 이미 가림
MINE = os.path.join(os.path.dirname(ROOT), '02_데이터', '도착 데이터시트', '도착안부_내메시지.csv')
MCOLS = ['night', 'datetime', 'kind', 'question', 'to', 'category', 'type', 'message', 'length', 'reply_after_min']
mbuf = io.StringIO(); mw = csv.writer(mbuf, lineterminator='\n'); mw.writerow(MCOLS); nm = 0
for r in csv.DictReader(open(MINE, encoding='utf-8-sig')):
    mw.writerow([r['night'], r['datetime'], r['kind'], r['question'], r['to'], r['category'], r['type'], mask(r['text_masked']), r['length'], r['reply_after_min']])
    nm += 1
mtext = mbuf.getvalue()
with open(os.path.join(ROOT, 'data', 'mine.csv'), 'w', encoding='utf-8-sig') as f:
    f.write(mtext)

with open(os.path.join(ROOT, 'data', 'messages.csv'), 'w', encoding='utf-8-sig') as f:
    f.write(text)
# ② 일몰·달 — 원본 식: NOAA Global Monitoring Laboratory, General Solar Position Calculations
#    https://gml.noaa.gov/grad/solcalc/solareqns.PDF  (계산기: https://gml.noaa.gov/grad/solcalc/)
#    대조용 공식 값: 한국천문연구원 출몰시각 https://astro.kasi.re.kr/life/pageView/9 (보통 1~2분 안쪽 차이)
#    달: 기준 삭 2000-01-06 18:14 UTC + 평균 삭망월 29.530588일, 그날 21시(KST) 기준 달의 나이
LAT, LON = 37.263, 127.028                       # 수원시청 부근 (mapping.js LOCATION 과 같게)
SYN, REF_NEW = 29.530588, dt.datetime(2000, 1, 6, 18, 14, tzinfo=dt.timezone.utc)
START, END = dt.date(2026, 8, 31), dt.date(2026, 12, 31)
def sunset(d):
    n = (d - dt.date(d.year, 1, 1)).days + 1
    g = 2 * math.pi / 365 * (n - 1)
    eq = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g) - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    decl = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g)
            + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    lat = math.radians(LAT)
    ha = math.degrees(math.acos(math.cos(math.radians(90.833)) / (math.cos(lat) * math.cos(decl)) - math.tan(lat) * math.tan(decl)))
    return (720 - 4 * (LON - ha) - eq + 9 * 60) / 60          # KST 소수 시간
def moon_age(d):
    t = dt.datetime(d.year, d.month, d.day, 21 - 9, tzinfo=dt.timezone.utc)
    return ((t - REF_NEW).total_seconds() / 86400) % SYN
sbuf = io.StringIO(); sw = csv.writer(sbuf, lineterminator='\n'); sw.writerow(['date', 'sunset_kst', 'sunset_hour', 'moon_age'])
d = START
while d <= END:
    h = sunset(d); m = round(h * 60)
    sw.writerow([d.isoformat(), f'{m // 60:02d}:{m % 60:02d}', f'{h:.4f}', f'{moon_age(d):.3f}'])
    d += dt.timedelta(days=1)
stext = sbuf.getvalue()
with open(os.path.join(ROOT, 'data', 'sun_moon.csv'), 'w', encoding='utf-8-sig') as f:
    f.write(stext)

with open(os.path.join(ROOT, 'src', 'data-embedded.js'), 'w', encoding='utf-8') as f:
    f.write('/* tools/make-web-data.py 가 만든다. 직접 고치지 말 것 */\n')
    f.write('window.EMBEDDED_CSV = ' + json.dumps(text, ensure_ascii=False) + ';\n')
    f.write('window.EMBEDDED_MINE_CSV = ' + json.dumps(mtext, ensure_ascii=False) + ';\n')
    f.write('window.EMBEDDED_SUN_CSV = ' + json.dumps(stext, ensure_ascii=False) + ';\n')
print(n, 'messages ·', nm, 'mine ·', stext.count('\n') - 1, 'days → data/messages.csv, data/mine.csv, data/sun_moon.csv, src/data-embedded.js')
