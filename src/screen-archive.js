/* =========================================================
 * 화면 4. 모두의 별 (아카이브) — 관람자가 직접 별을 보낸다 (결정 페이지에서 '보내기' / '바라보기'로 들어온다)
 *   mode: compose(작성) → sending → browse(보낸 뒤) / look(바라보기만). 마치면 마무리 페이지로
 * 모두의 하늘과 같은 축 위에, 마지막 기록일 다음 날부터 오늘까지 이어진 구역에 관람자의 별이 쌓인다.
 *   가로 = 보낸 날(오늘), 세로 = 직접 고른 귀가 시각, 크기 = 글자 수, 색 = 받는 사람
 * 저장: 이 기기의 브라우저(localStorage)에만. [CSV 내보내기]로 꺼낸다.
 * 입력 패널은 index.html 의 #archive (HTML), 하늘과 별은 캔버스.
 * ========================================================= */
(function () {
  const M = window.MAPPING, A = M.ARCHIVE, C = M.COLORS, G = window.Glow, T = M.TYPE;
  const S = {};
  const $ = (id) => document.getElementById(id);
  const root = $('archive'), form = $('arc-form'), bar = $('arc-bar');
  const elTo = $('arc-to'), elPh = $('arc-phrases'), elTime = $('arc-time'), elTimeOut = $('arc-time-out'), elTimeSub = $('arc-time-sub');
  const elText = $('arc-text'), elCount = $('arc-count'), elSend = $('arc-send'), elKeep = $('arc-keep');

  let D, base, W = 0, H = 0, t = 0;
  const V = () => ScreenSky.view; // 모두의 하늘과 같은 카메라 (드래그·확대)
  let stars = [], to = 'mom', mode = 'compose', sentNow = false, flying = null, landed = null, hover = null, mineId = null, helpHover = false;

  // ---------- 날짜·시각
  const pad = (n) => String(n).padStart(2, '0');
  const kstNow = () => new Date(Date.now() + 9 * 3600e3);
  const todayKey = () => kstNow().toISOString().slice(0, 10);
  const hhmm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`; // 1440 → 24:00
  const korDur = (min) => { min = Math.abs(Math.round(min)); const a = Math.floor(min / 60), b = min % 60; return a ? (b ? `${a}시간 ${b}분` : `${a}시간`) : `${b}분`; };
  const fromSunset = (st) => Math.round((st.home / 60 - Data.Astro.sunset(st.day)) * 60);
  const sunsetPhrase = (min) => (min < 0 ? `해가 지기 ${korDur(min)} 전` : `해가 진 지 ${korDur(min)} 뒤`);
  // 범위 밖의 날은 가장 가까운 끝 열에 쌓는다
  const dayIndexOf = (key) => Math.max(0, Data.dayDiff(M.RANGE.start, key));
  // 축의 끝: 오늘과 가장 늦게 온 별 중 늦은 날
  // 축 끝: 오늘에서 45일 뒤까지 (관객의 별이 쌓일 앞날을 넉넉히 보여 준다)
  const AHEAD = 45;
  const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number), t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const endKey = () => [addDays(todayKey(), AHEAD), ...load().map((s) => s.day)].sort().at(-1);
  const recipient = (id) => A.recipients.find((r) => r.id === id) || A.recipients[0];

  // ---------- 저장 (이 기기에만)
  function load() {
    try { const v = JSON.parse(localStorage.getItem(A.storageKey) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(A.storageKey, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  // 전화번호·긴 숫자는 가린다
  const clean = (s) => s.replace(/\s+/g, ' ').trim().replace(/\d[\d\s-]{6,}\d/g, '•••').slice(0, A.maxLen);
  const norm = (s) => s.replace(/[\s.,!?~…·'"“”‘’^ㅎㅋ]/g, '');

  // ---------- 별 위치 (같은 날 별은 열 양옆으로 살짝 흩어진다)
  function place(st) {
    const r = G.rng(st.id);
    const i = dayIndexOf(st.day);
    const cw = base.colW();
    st.x = base.X(i) + (r() - 0.5) * cw * 2.6;
    st.y = base.Y(G.clamp(st.home / 60, M.HOUR_START, M.HOUR_END)) + (r() - 0.5) * 6;
    st.len = [...st.text].length;
    st.color = recipient(st.to).color;
    return st;
  }

  function drawVisitorStar(ctx, st, x, y, o = {}) {
    const L = G.lenNorm(Math.max(st.len, 2));
    const r = G.lerp(2.6, 5.6, L) * (o.scale ?? 1), a = o.alpha ?? 1;
    const tw = 0.8 + 0.2 * Math.sin(t * 1.6 + (st.x || 0) * 0.07);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    G.glow(ctx, x, y, r * 7 * (o.glow ?? 1), 0.42 * a * tw, st.color);
    // 네 갈래 빛: 가족이 보낸 별과 구분되는 '답장'의 별
    ctx.strokeStyle = G.rgba(st.color, 0.55 * a * tw); ctx.lineWidth = 1;
    const k = r * 3.2;
    ctx.beginPath(); ctx.moveTo(x - k, y); ctx.lineTo(x + k, y); ctx.moveTo(x, y - k); ctx.lineTo(x, y + k); ctx.stroke();
    G.dot(ctx, x, y, r, a, '#ffffff');
    ctx.restore();
  }

  // ---------- 화면
  S.resize = (w, h, dpr) => {
    W = w; H = h;
    if (!D) return;
    base = ScreenSky.base(w, h, endKey());
    stars.forEach(place);
  };

  S.enter = (opts = {}) => {
    D = App.data; W = App.W; H = App.H; t = 0;
    S.resize(W, H, App.DPR);
    stars = load().map(place);
    flying = landed = hover = null; sentNow = false;
    root.hidden = false;
    setMode(opts.mode === 'look' ? 'look' : 'compose');
    buildChips();
    syncTime(); syncText(); syncRoom(); syncClock();
    // 들어올 때: 숨겼다가 1.2초 뒤 아래에서 윗부분만 올라온다
    setOpen(false); dock.classList.add('is-hidden');
    clearTimeout(S._peek); S._peek = setTimeout(() => dock.classList.remove('is-hidden'), 1200);
  };
  S.leave = () => { root.hidden = true; elText.blur(); };

  // 휴대폰: 처음엔 접힌 채(윗부분만) 아래에서 올라오고, 버튼·윗부분을 누르면 펼치기/접기
  const dock = $('arc-dock'), pull = $('arc-pull'), pullLabel = $('arc-pull-label');
  function setOpen(on) {
    dock.classList.toggle('is-open', on); pull.setAttribute('aria-expanded', String(on));
    pullLabel.textContent = on ? '접기' : '별 보내기';
    if (!on) elText.blur();
  }
  pull.addEventListener('click', () => { setOpen(!dock.classList.contains('is-open')); Sound.tap(); });
  form.addEventListener('click', (e) => { if (!dock.classList.contains('is-open')) { e.preventDefault(); setOpen(true); Sound.tap(); } });
  function setMode(m) {
    mode = m;
    form.classList.toggle('is-away', m !== 'compose');
    bar.hidden = m !== 'browse' && m !== 'look'; // 보낸 뒤·바라볼 때: [마무리하기]
  }
  const finish = () => App.go('story', { kind: 'farewell', sent: sentNow });
  S.count = () => load().length; // 결정 페이지에서 쓰는 지금까지의 별 수

  const grow = Motion.springs();
  let lastDt = 0.016;
  S.update = (dt) => {
    t += dt; lastDt = dt;
    V().apply(W, H, dt);
    if (flying) {
      flying.t += dt;
      if (flying.t >= 1.7) {
        const st = flying.st; flying = null;
        if (st.keep) { stars.push(st); save(stars.map(({ id, ts, day, to, home, text }) => ({ id, ts, day, to, home, text }))); }
        sentNow = true;
        landed = { st, t: 0 };
        Sound.land(st.to === 'friend' ? 'friend' : st.to === 'me' ? 'me' : 'family');
        setMode('browse');
      }
    }
    if (landed) landed.t += dt;
  };

  S.draw = (ctx) => {
    ScreenSky.drawBg(ctx, W, H, 'archive');
    const g = base.g(), vp = base.vp();
    stars.forEach(place); // 확대·이동하면 자리가 바뀐다
    V().clip(ctx);

    // 오늘 열
    const ti = dayIndexOf(todayKey()), cw = base.colW();
    ctx.fillStyle = 'rgba(255,231,176,0.08)'; ctx.fillRect(g.x0 + ti * cw, g.y0, cw, g.y1 - g.y0);
    ctx.restore();
    if (base.X(ti) > vp.x0 && base.X(ti) < vp.x1) ScreenSky.chipText(ctx, `오늘 ${Data.fmtShort(todayKey())}`, G.clamp(base.X(ti), 90, W - 90), ScreenSky.HEAD_Y + 106 + (ScreenSky.narrow(W) ? 56 : 0), { size: T.caption, weight: 700, color: '#ffe7b0', align: 'center' });

    V().clip(ctx);
    // 가족이 보낸 별 (조금 흐리게)
    for (const m of D.messages) G.messageStar(ctx, m, base.X(m.dayIndex), base.Y(m.hour), t, { alpha: 0.55, calm: true });

    // 같은 말을 보낸 별끼리 별자리로
    const groups = new Map();
    for (const st of stars) { const k = norm(st.text); if (!k) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(st); }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const ls = [...list].sort((a, b) => a.x - b.x);
      ctx.save(); ctx.strokeStyle = G.rgba(ls[0].color, 0.28); ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ls.forEach((s, i) => (i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y))); ctx.stroke(); ctx.restore();
      if (ls.length >= 3) {
        const cx = ls.reduce((a, s) => a + s.x, 0) / ls.length, cy = Math.min(...ls.map((s) => s.y)) - 22;
        G.text(ctx, `‘${ls[0].text}’자리`, cx, cy, { size: T.micro, weight: 700, color: G.rgba(ls[0].color, 0.9), align: 'center', shadow: 8 });
      }
    }

    // 관람자의 별
    for (const st of stars) {
      const mine = st.id === mineId;
      const g = grow.get(st.id, hover === st && !Motion.reduced ? M.MOTION.hover.visitor : 1, lastDt);
      drawVisitorStar(ctx, st, st.x, st.y, { scale: g, glow: (mine ? 1.3 + 0.3 * Math.sin(t * 3) : 1) * (1 + (g - 1) * 0.5) });
    }
    const phoneOpen = dock.classList.contains('is-open'); // 안내 글은 휴대폰을 펼쳤을 때만
    if (!stars.length && !flying && phoneOpen) {
      const fx = g.x0 + (ScreenSky.lastIndex() + 1) * cw;
      G.font(ctx, T.lead, 600); const ew = ctx.measureText('아직 도착한 별이 없어요').width;
      const ex = G.clamp((fx + Math.min(g.x1, W)) / 2, ew / 2 + 12, W - ew / 2 - 12);
      G.text(ctx, '아직 도착한 별이 없어요', ex, (g.y0 + g.y1) / 2 - 8, { size: T.lead, weight: 600, color: 'rgba(246,241,236,0.75)', align: 'center' });
      G.text(ctx, '첫 번째 별을 보내 주세요', ex, (g.y0 + g.y1) / 2 + 20, { size: T.caption, color: 'rgba(246,241,236,0.6)', align: 'center' });
    }

    // 미리보기: 지금 고른 값이면 별이 뜰 자리
    if (mode === 'compose' && phoneOpen) {
      const st = place({ id: 'preview', day: todayKey(), to, home: +elTime.value, text: elText.value || '도착' });
      const a = 0.45 + 0.35 * Math.sin(t * 3);
      drawVisitorStar(ctx, st, base.X(ti), st.y, { alpha: a });
      ctx.save(); ctx.strokeStyle = `rgba(255,231,176,${0.5 * a})`; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.arc(base.X(ti), st.y, 16, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      G.text(ctx, '여기에 떠요', base.X(ti) - 24, st.y + 5, { size: T.micro, weight: 700, color: '#ffe7b0', align: 'right', alpha: 0.6 + 0.4 * a });
    }

    // 보내는 중: 입력창에서 자리까지 날아간다
    if (flying) {
      const k = G.ease(flying.t / 1.7), st = flying.st;
      const x = G.lerp(flying.x0, st.x, k), y = G.lerp(flying.y0, st.y, k) - Math.sin(k * Math.PI) * H * 0.2;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 1; i < 12; i++) {
        const kk = G.ease(Math.max(0, flying.t - i * 0.03) / 1.7);
        G.dot(ctx, G.lerp(flying.x0, st.x, kk), G.lerp(flying.y0, st.y, kk) - Math.sin(kk * Math.PI) * H * 0.2, 2.4 - i * 0.18, 0.35 * (1 - i / 12), st.color);
      }
      ctx.restore();
      drawVisitorStar(ctx, st, x, y, { scale: 1.4, glow: 1.6 });
    }

    // 도착한 별의 고리와 문장
    if (landed) {
      const st = landed.st, lt = landed.t;
      const pulse = Math.exp(-lt * 0.9);
      ctx.save(); ctx.strokeStyle = G.rgba(st.color, 0.6 * pulse); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(st.x, st.y, 10 + lt * 90, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      if (!st.keep) drawVisitorStar(ctx, st, st.x, st.y, { alpha: G.clamp(1 - lt / 2.5) });
      const a = G.clamp(Math.min(lt / 0.4, (6 - lt) / 0.8));
      if (a > 0) {
        const msg = `당신의 별은 ${sunsetPhrase(fromSunset(st))}에 떴습니다.`;
        const sub = st.keep ? `지금까지 ${stars.length}개의 별이 도착했어요.` : '이 별은 저장하지 않고 사라집니다.';
        const tx = Math.min(st.x, W - 260);
        G.text(ctx, msg, tx, st.y - 34, { size: T.body, weight: 700, color: C.bright, align: 'center', alpha: a, shadow: 12 });
        G.text(ctx, sub, tx, st.y - 12, { size: T.caption, weight: 600, color: '#ffe7b0', align: 'center', alpha: a, shadow: 12 });
      }
    }

    ctx.restore(); // 창 자르기 끝
    ScreenSky.drawAxes(ctx, W, H);
    ScreenSky.drawNav(ctx, W, H, D.messages);
    // 머리말
    const tk = todayKey(), sun = Data.Astro.sunset(tk), { m, d } = Data.ymd(tk);
    ScreenSky.drawHeader(ctx, '또 다른 하늘');
    // 범례 (라벨, 달 띠 아래)
    const nw = ScreenSky.narrow(W);
    ctx.save(); ctx.translate(16, ScreenSky.HEAD_Y - 24 + (nw ? 44 : 0)); // 휴대폰: 제목 아래 줄로
    const groupsLegend = [['가족에게', A.recipients[0].color], ['친구에게', recipient('friend').color], ['나에게', recipient('me').color]];
    let lx = W - 44;
    for (let i = groupsLegend.length - 1; i >= 0; i--) {
      const [label, col] = groupsLegend[i];
      G.font(ctx, T.caption, 400); const w = ctx.measureText(label).width;
      ScreenSky.bare(ctx, label, lx, 50, { size: T.caption, weight: 600, align: 'right' });
      drawVisitorStar(ctx, { len: 6, color: col, x: lx }, lx - w - 14, 45, { scale: 0.8 });
      lx -= w + 44;
    }
    ctx.restore();

    // 툴팁
    if (hover) {
      const st = hover, min = fromSunset(st);
      G.tooltip(ctx, st.x, st.y, [
        { text: `${Data.fmtShort(st.day)}에 보냄 · ${recipient(st.to).label}${st.to === 'me' ? '' : '에게'} · ${hhmm(st.home)} 귀가`, size: T.micro, color: C.sub },
        { text: `“${st.text}”`, size: T.lead, weight: 700 },
        { text: `${sunsetPhrase(min)}${st.id === mineId ? ' · 방금 보낸 별' : ''}`, size: T.micro, color: '#ffe7b0' },
      ], W, H);
    }
    G.helpIcon(ctx, W, H, helpHover, HELP);
  };

  const HELP = [
    { text: '조작 안내', size: 16, weight: 700, gap: 12 },
    { key: '별 보내기', desc: '받는 사람 · 귀가 시각 · 문장을 고르고 전송' },
    { key: '별에 마우스', desc: '문장 보기' },
    { key: '드래그', desc: '옮기기' },
    { key: '휠 · 핀치 · + / −', desc: '확대 · 축소' },
    { key: '0', desc: '전체 보기' },
    { key: 'Shift + E', desc: '이 기기의 별을 CSV로 내보내기' },
    { key: 'Shift + Delete', desc: '이 기기의 별 모두 지우기 (확인 후)' },
    { text: '가로는 보낸 날, 세로는 귀가 시각 · 같은 말은 별자리로 이어져요', size: 12.5, color: '#ffe7b0', section: true },
    { text: '작은 점·번지는 별 = 가족이 보낸 메시지 · 네 갈래 별 = 모두가 보낸 답장', size: 12.5, color: '#ffe7b0' },
  ];

  // ---------- 입력 패널
  function buildChips() {
    elTo.innerHTML = '';
    for (const r of A.recipients) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.to = r.id;
      b.setAttribute('aria-pressed', String(r.id === to));
      b.innerHTML = `<span class="dot" style="background:${r.color};color:${r.color}"></span>${r.label}`;
      elTo.appendChild(b);
    }
    elPh.innerHTML = '';
    for (const p of A.phrases) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.phrase = p; b.textContent = p;
      elPh.appendChild(b);
    }
  }
  // 휴대폰 화면: 방 이름 = 받는 사람, 상태 바 = 지금 시각
  const elRoom = $('arc-room'), elClock = $('arc-clock'), elDate = $('arc-date');
  function syncRoom() { const r = A.recipients.find((x) => x.id === to); if (r) elRoom.textContent = r.label; }
  function syncClock() {
    const n = new Date(); elClock.textContent = `${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}`;
    elDate.textContent = `${n.getFullYear()}년 ${n.getMonth() + 1}월 ${n.getDate()}일`;
  }
  setInterval(() => { if (!root.hidden) syncClock(); }, 15000);
  function syncTime() {
    const v = +elTime.value;
    elTimeOut.textContent = hhmm(v);
    elTimeSub.textContent = `오늘 ${sunsetPhrase(Math.round(v - Data.Astro.sunset(todayKey()) * 60))}`;
  }
  function syncText() {
    const n = [...elText.value].length;
    elCount.textContent = `${n}/${A.maxLen}`;
    elSend.disabled = !clean(elText.value);
    for (const b of elPh.children) b.setAttribute('aria-pressed', String(b.dataset.phrase === elText.value.trim()));
  }
  elTo.addEventListener('click', (e) => {
    const b = e.target.closest('[data-to]'); if (!b) return;
    to = b.dataset.to; Sound.tap();
    for (const c of elTo.children) c.setAttribute('aria-pressed', String(c.dataset.to === to));
    syncRoom();
  });
  elPh.addEventListener('click', (e) => {
    const b = e.target.closest('[data-phrase]'); if (!b) return;
    elText.value = b.dataset.phrase; syncText(); elText.focus(); Sound.tap();
  });
  elTime.addEventListener('input', () => { syncTime(); Sound.slider(+elTime.value - Data.Astro.sunset(todayKey()) * 60); });
  elText.addEventListener('input', syncText);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = clean(elText.value);
    if (!text || flying || App.name !== 'archive') return;
    const st = place({ id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ts: new Date().toISOString(), day: todayKey(), to, home: +elTime.value, text, keep: elKeep.checked });
    const r = elSend.getBoundingClientRect();
    flying = { st, t: 0, x0: r.left + r.width / 2, y0: r.top + r.height / 2 };
    Sound.send(); setTimeout(() => Sound.rise(1.5), 150);
    if (st.keep) mineId = st.id;
    landed = null;
    setMode('sending');
    elText.blur();
  });
  bar.addEventListener('click', (e) => { if (e.target.closest('[data-arc="finish"]') && App.name === 'archive') finish(); });

  // ---------- CSV 내보내기
  function exportCSV() {
    if (!stars.length) return;
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [['id', 'sent_at', 'day', 'recipient', 'home_time', 'sunset', 'min_after_sunset', 'length', 'message']];
    for (const st of stars) {
      rows.push([st.id, st.ts, st.day, st.to, hhmm(st.home), Data.fmtHour(Data.Astro.sunset(st.day)), fromSunset(st), st.len, st.text]);
    }
    const csv = '﻿' + rows.map((r) => r.map(q).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `arrivals-archive-${todayKey()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    App.showToast(`별 ${stars.length}개를 CSV로 내보냈습니다`);
  }

  // ---------- 캔버스 입력
  function pick(x, y) {
    hover = null; let best = 16 * 16;
    for (const st of stars) { const d2 = (st.x - x) ** 2 + (st.y - y) ** 2; if (d2 < best) { best = d2; hover = st; } }
    Sound.starHover(hover);
  }
  S.onMove = (x, y) => { helpHover = G.helpHit(W, H, x, y); if (V().move(x, y)) { hover = null; return; } pick(x, y); };
  S.onDown = (x, y) => { if (!V().down(x, y)) pick(x, y); };
  S.onUp = () => { V().up(); };
  S.onWheel = (x, y, e) => V().wheel(x, y, e);
  S.onCancel = () => V().cancel();
  S.onKey = (e, down) => {
    if (down && !e.repeat && document.activeElement?.closest?.('input, textarea, select') == null && V().key(e)) return true;
    if (down && e.shiftKey && (e.code === 'Delete' || e.code === 'Backspace') && !e.repeat) {
      if (stars.length && window.confirm(`이 기기에 저장된 별 ${stars.length}개를 모두 지웁니다. 되돌릴 수 없어요. 먼저 CSV로 내보냈는지 확인하세요.`)) {
        stars = []; save([]); mineId = null; landed = null; setMode(mode === 'sending' ? 'compose' : mode);
        App.showToast('이 기기의 별을 모두 지웠습니다');
      }
      return true;
    }
    if (down && e.shiftKey && e.code === 'KeyE' && !e.repeat) { exportCSV(); return true; } // 전시 운영용
    // 보낸 뒤·바라볼 때는 아무 키나 → 마무리
    if (down && !e.repeat && (mode === 'browse' || mode === 'look') && !/Shift|Control|Alt|Meta/.test(e.code)) { finish(); return true; }
    return false;
  };

  // 점검용: ScreenArchive.debug()
  S.debug = () => ({ mode, stars: stars.length, flying: !!flying, today: todayKey() });

  window.ScreenArchive = S;
})();
