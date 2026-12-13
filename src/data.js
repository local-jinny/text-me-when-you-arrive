/* =========================================================
 * 데이터: CSV 셋을 읽어 메시지, 날짜(일몰·달), 밤 단위 표(nights)를 만든다
 *   data/messages.csv · data/mine.csv · data/sun_moon.csv ← tools/make-web-data.py 한 번으로 모두 만든다
 * ========================================================= */
(function () {
  const M = window.MAPPING;
  const pad = (n) => String(n).padStart(2, '0');

  // ---------- 날짜 유틸 (모두 날짜 문자열 'YYYY-MM-DD' 기준, 시간대 영향 없음)
  const ymd = (k) => { const [y, m, d] = k.split('-').map(Number); return { y, m, d }; };
  const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const utc = (k) => { const { y, m, d } = ymd(k); return Date.UTC(y, m - 1, d); };
  const addDays = (k, n) => { const t = new Date(utc(k) + n * 864e5); return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
  const dayDiff = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  const weekday = (k) => new Date(utc(k)).getUTCDay(); // 0=일
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const fmtHour = (h) => { const t = Math.round(h * 60); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
  const fmtDate = (k) => { const { m, d } = ymd(k); return `${m}월 ${d}일 (${WD[weekday(k)]})`; };
  const fmtShort = (k) => { const { m, d } = ymd(k); return `${m}/${d}`; };

  // ---------- 일몰·달
  // 기록 기간(8/31–12/31)은 data/sun_moon.csv 값을 쓴다. 그 밖의 날(모두의 별에서 관람자가 남기는 오늘 등)은
  // 같은 식으로 그 자리에서 계산한다. 표와 이 식은 tools/make-web-data.py 의 식과 같다
  // 일몰: NOAA 태양 위치 근사 (https://gml.noaa.gov/grad/solcalc/solareqns.PDF), 수원, KST 소수 시간
  function sunsetCalc(k) {
    const { y, m, d } = ymd(k);
    const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1;
    const g = 2 * Math.PI / 365 * (n - 1);
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const lat = M.LOCATION.lat * Math.PI / 180, lon = M.LOCATION.lon;
    const ha = Math.acos(Math.cos(90.833 * Math.PI / 180) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl)) * 180 / Math.PI;
    return (720 - 4 * (lon - ha) - eq + 9 * 60) / 60;
  }
  // 달의 나이(일): 기준 신월 2000-01-06 18:14 UTC + 평균 삭망월, 그날 21시(KST) 기준
  function moonCalc(k) {
    const t = utc(k) + 12 * 3600e3, s = M.MOON.synodic;
    return (((t - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % s + s) % s;
  }
  const Astro = {
    table: {},
    useTable(rows) { for (const r of rows) this.table[r.date] = { sunset: Number(r.sunset_hour), moon: Number(r.moon_age) }; },
    sunset(k) { return this.table[k]?.sunset ?? sunsetCalc(k); },
    moon(k) { return this.table[k]?.moon ?? moonCalc(k); },
  };

  // ---------- CSV
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(f); f = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    const head = rows.shift().map((h) => h.trim());
    return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
  }

  // CSV 읽기: 서버로 열면 data/ 의 파일, 파일로 바로 열면 src/data-embedded.js 에 담긴 같은 내용
  async function loadCSV(file, embedded) {
    if (location.protocol.startsWith('http')) {
      try { const r = await fetch(file, { cache: 'no-store' }); if (r.ok) return { text: await r.text(), source: file }; } catch (e) { /* 내장으로 */ }
    }
    return { text: window[embedded] || '', source: `src/data-embedded.js (${embedded})` };
  }
  function buildMine(rows, D) {
    const mine = rows.map((r, i) => {
      const [date, time] = r.datetime.split(' ');
      const [hh, mm, ss] = time.split(':').map(Number);
      let hour = hh + mm / 60 + (ss || 0) / 3600;
      if (date !== r.night) hour += 24 * dayDiff(r.night, date);
      return {
        id: 1000 + i, night: r.night, date, time: time.slice(0, 5), hour, sender: 'me',
        kind: r.kind, question: r.question === '1', to: r.to, category: r.category, type: r.type,
        text: r.message, length: Number(r.length) || [...r.message].length,
        replyAfter: r.reply_after_min === '' ? null : Number(r.reply_after_min),
        dayIndex: D.dayIndex[r.night],
      };
    }).filter((m) => m.dayIndex != null).sort((a, b) => a.night.localeCompare(b.night) || a.hour - b.hour);
    for (const n of D.nights) n.mine = mine.filter((m) => m.night === n.night);
    return mine;
  }

  // ---------- 표 만들기
  function build(rows) {
    const messages = rows.map((r, i) => {
      const [date, time] = r.datetime.split(' ');
      const [hh, mm, ss] = time.split(':').map(Number);
      let hour = hh + mm / 60 + (ss || 0) / 3600;
      if (date !== r.night) hour += 24 * dayDiff(r.night, date); // 새벽 메시지는 전날 밤 24시 이후
      return {
        id: i, night: r.night, date, time: time.slice(0, 5), hour,
        sender: r.sender, type: r.type, text: r.message,
        length: Number(r.length) || [...r.message].length,
        // 시트 v3 추가 열
        category: r.category || '', tone: r.tone || '',
        ack: r.ack_only === '1', question: r.question === '1',
        replied: r.me_replied === '1', replyMin: r.me_reply_min === '' || r.me_reply_min == null ? null : Number(r.me_reply_min),
        outcome: r.outcome || '',
        burst: false,
      };
    }).sort((a, b) => a.night.localeCompare(b.night) || a.hour - b.hour);

    const days = [];
    for (let k = M.RANGE.start, i = 0; dayDiff(k, M.RANGE.end) >= 0; k = addDays(k, 1), i++) {
      days.push({ key: k, index: i, sunset: Astro.sunset(k), moon: Astro.moon(k), recorded: dayDiff(k, M.RANGE.recordEnd) >= 0 });
    }
    const dayIndex = Object.fromEntries(days.map((d) => [d.key, d.index]));

    const byNight = new Map();
    for (const m of messages) { if (!byNight.has(m.night)) byNight.set(m.night, []); byNight.get(m.night).push(m); }

    const nights = [...byNight.entries()].map(([key, ms]) => {
      const sunset = Astro.sunset(key);
      const mom = ms.filter((m) => m.sender === 'mom');
      // 몰림: 10분 창 안에 3개 이상
      let burst = false;
      for (let i = 0; i < mom.length; i++) {
        let j = i;
        while (j + 1 < mom.length && (mom[j + 1].hour - mom[i].hour) * 60 <= M.BURST.windowMin) j++;
        if (j - i + 1 >= M.BURST.minCount) { burst = true; for (let x = i; x <= j; x++) mom[x].burst = true; }
      }
      const first = ms[0].hour, last = ms[ms.length - 1].hour;
      return {
        night: key, sunset, moon_age: Astro.moon(key),
        dad_count: ms.length - mom.length, mom_count: mom.length,
        first_msg: first, last_msg: last,
        after_sunset_min: Math.round((last - sunset) * 60),
        burst, messages: ms, dayIndex: dayIndex[key],
        outcome: ms[0].outcome,
        unanswered: ms.filter((m) => !m.ack && !m.replied).length,
      };
    });
    for (const m of messages) m.dayIndex = dayIndex[m.night];
    return { messages, days, dayIndex, nights, nightMap: Object.fromEntries(nights.map((n) => [n.night, n])) };
  }

  function verify(D, source) {
    const log = (ok, msg) => console[ok ? 'log' : 'warn'](`${ok ? '✓' : '✗'} ${msg}`);
    console.groupCollapsed(`[data] ${source}`);
    console.table(D.nights.map((n) => ({
      night: n.night, sunset: fmtHour(n.sunset), moon_age: n.moon_age.toFixed(1),
      dad: n.dad_count, mom: n.mom_count, first: fmtHour(n.first_msg), last: fmtHour(n.last_msg),
      after_sunset_min: n.after_sunset_min, burst: n.burst,
    })));
    console.groupEnd();
    const dad = D.messages.filter((m) => m.sender === 'dad').length;
    log(D.messages.length === 133, `메시지 ${D.messages.length}개 (아빠 ${dad}, 엄마 ${D.messages.length - dad})`);
    log(D.nights.length === 37, `밤 ${D.nights.length}개`);
    log(D.days.length === 112, `날짜 ${D.days.length}일, 일몰 ${fmtHour(D.days[0].sunset)} → ${fmtHour(D.days.at(-1).sunset)}`);
    const gap = Math.max(...D.days.map((d) => Math.abs(d.sunset - sunsetCalc(d.key)) * 3600));
    log(gap < 1, `sun_moon.csv 와 계산식 일몰 차이 최대 ${gap.toFixed(2)}초`);
    const a = D.messages.find((m) => m.night === '2026-09-28' && m.time === '18:08');
    const b = D.messages.find((m) => m.night === '2026-11-14' && m.time === '18:25');
    log(a.hour < Astro.sunset(a.night), `9/28 18:08 → 일몰 ${fmtHour(Astro.sunset(a.night))}, 해 지기 전`);
    log(b.hour > Astro.sunset(b.night), `11/14 18:25 → 일몰 ${fmtHour(Astro.sunset(b.night))}, 해 진 뒤 ${Math.round((b.hour - Astro.sunset(b.night)) * 60)}분`);
  }

  async function load() {
    Astro.useTable(parseCSV((await loadCSV('data/sun_moon.csv', 'EMBEDDED_SUN_CSV')).text));
    const { text, source } = await loadCSV('data/messages.csv', 'EMBEDDED_CSV');
    const D = build(parseCSV(text));
    D.source = source;
    const mineText = (await loadCSV('data/mine.csv', 'EMBEDDED_MINE_CSV')).text;
    D.mine = mineText ? buildMine(parseCSV(mineText), D) : [];
    for (const n of D.nights) n.mine = n.mine || [];
    console.log(`✓ 내 메시지 ${D.mine.length}개 (답장 ${D.mine.filter((m) => m.kind === '답장').length}, 먼저 ${D.mine.filter((m) => m.kind === '먼저').length})`);
    verify(D, source);
    return D;
  }

  window.Data = { load, Astro, addDays, dayDiff, weekday, fmtHour, fmtDate, fmtShort, ymd, WD };
})();
