/* =========================================================
 * 화면 3. 모두의 하늘 — 걱정이 어둠 속에 쌓인다
 * 가로 = 날짜(9/1 → 시트의 마지막 기록일), 세로 = 시각(위 → 24:00 아래)
 *   모두의 별에서는 마지막 기록일 다음 날부터 오늘(또는 가장 늦게 온 별의 날)까지 이어져, 관람자의 별이 그 자리에 기록된다
 * 시점 이동: 드래그 = 옮기기 · 휠·핀치·+/- = 확대·축소 · 0 = 전체 보기 · 오른쪽 아래 미니맵을 눌러 이동
 *   카메라(view)는 모두의 별(screen-archive.js)과 함께 쓴다. 축 글자는 늘 화면 가장자리에 붙어 있다
 * ========================================================= */
(function () {
  const M = window.MAPPING, C = M.COLORS, G = window.Glow, T = M.TYPE;
  const H0 = M.HOUR_START, H1 = M.HOUR_END;
  const S = {};
  let DAYS = [], LAST = 0, MODE = 'sky'; // 이 화면이 보여 주는 날들 · 마지막 기록일의 위치
  let D, g, vp, t = 0, hover = null, hoverCol = -1, intro = null, highlight = null;

  // vp = 화면에 보이는 그래프 창 (고정). g = 확대·이동한 전체 그래프 (창보다 클 수 있다)
  // 좁은 화면(휴대폰): 머리말 아래에 범례가 한 줄 더 들어가고, 맨 아래 줄은 [별 보내기] 자리로 비운다
  const narrow = (W) => W < 600;
  const liftB = (W) => (narrow(W) ? 46 : 0), liftT = (W) => (narrow(W) ? 50 : 0);
  S.narrow = narrow;
  function geom(W, H) {
    // 하늘은 화면 끝까지 채우고, 이 창은 '전체 보기'에서 데이터가 라벨에 가리지 않게 맞추는 틀
    const top = Math.max(168, H * 0.18) + liftT(W), bottom = Math.max(152, H * 0.17) + liftB(W);
    return { x0: 78, x1: W - 36, y0: top, y1: H - bottom };
  }
  // ---------- 카메라 (두 화면이 함께 쓴다)
  const view = { z: 1, cx: 0.5, cy: 0.5, tz: 1, tcx: 0.5, tcy: 0.5 }; // t* = 목표 (부드럽게 따라간다)
  const ZMAX = 12;
  function clampView(v) {
    v.tz = G.clamp(v.tz, 1, ZMAX);
    const hx = 0.5 / v.tz; v.tcx = G.clamp(v.tcx, hx, 1 - hx); v.tcy = G.clamp(v.tcy, hx, 1 - hx);
  }
  function applyView(W, H, dt = 0) {
    vp = geom(W, H);
    const k = dt ? 1 - Math.exp(-dt * 14) : 1;
    view.z += (view.tz - view.z) * k; view.cx += (view.tcx - view.cx) * k; view.cy += (view.tcy - view.cy) * k;
    const w = (vp.x1 - vp.x0) * view.z, h = (vp.y1 - vp.y0) * view.z;
    const mx = (vp.x0 + vp.x1) / 2, my = (vp.y0 + vp.y1) / 2;
    g = { x0: mx - view.cx * w, y0: my - view.cy * h }; g.x1 = g.x0 + w; g.y1 = g.y0 + h;
  }
  // 화면의 한 점을 붙잡은 채로 확대·축소
  function zoomAt(x, y, f) {
    const u = (x - g.x0) / (g.x1 - g.x0), v = (y - g.y0) / (g.y1 - g.y0);
    const nz = G.clamp(view.tz * f, 1, ZMAX), w = (vp.x1 - vp.x0) * nz, h = (vp.y1 - vp.y0) * nz;
    const mx = (vp.x0 + vp.x1) / 2, my = (vp.y0 + vp.y1) / 2;
    view.tz = nz; view.tcx = (mx - (x - u * w)) / w; view.tcy = (my - (y - v * h)) / h; clampView(view);
  }
  const inVp = (x, y) => x >= 0 && x <= App.W && y >= 0 && y <= App.H; // 화면 어디서나 끌 수 있다
  // 미니맵 (오른쪽 아래)
  const navRect = (W, H) => { const w = narrow(W) ? 150 : 196, h = narrow(W) ? 46 : 54; return { x: W - (narrow(W) ? 16 : 48) - w, y: H - h - 18 - liftB(W), w, h }; };
  // 오른쪽부터: [−] [+] [전체] | 미니맵 (같은 간격)
  const navBtns = (W, H) => {
    const n = navRect(W, H), s = 30, gap = 8, ws = [s, s, s + 18];
    let x = n.x - 14 - ws.reduce((a, b) => a + b, 0) - gap * 2;
    if (narrow(W)) return [{ l: '전체', f: 0, x: n.x - 14 - 48, y: n.y + (n.h - s) / 2, w: 48, h: s }]; // 휴대폰: 확대·축소는 핀치로
    return [['−', 1 / 1.6], ['+', 1.6], ['전체', 0]].map(([l, f], i) => { const b = { l, f, x, y: n.y + (n.h - s) / 2, w: ws[i], h: s }; x += ws[i] + gap; return b; });
  };
  let drag = null;
  const V = {
    apply: applyView,
    reset() { view.tz = 1; view.tcx = view.tcy = 0.5; },
    wheel(x, y, e) {
      if (!inVp(x, y) && !(navOn() && inRect(navRect(App.W, App.H), x, y))) return false;
      const pan = !e.ctrlKey && (Math.abs(e.deltaX) > 0.5 || (e.deltaMode === 0 && !Number.isInteger(e.deltaY)));
      if (pan) { view.tcx += e.deltaX / (g.x1 - g.x0); view.tcy += e.deltaY / (g.y1 - g.y0); clampView(view); }
      else zoomAt(x, y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
      return true;
    },
    // 눌렀을 때: 미니맵·버튼이면 처리하고 true. 아니면 끌기 준비
    down(x, y) {
      const n = navRect(App.W, App.H);
      if (navOn()) for (const b of navBtns(App.W, App.H)) if (inRect(b, x, y)) { if (b.f) zoomAt((vp.x0 + vp.x1) / 2, (vp.y0 + vp.y1) / 2, b.f); else V.reset(); Sound.tap(); return true; }
      if (navOn() && inRect(n, x, y)) { drag = { nav: true }; V.navTo(x, y); return true; }
      drag = inVp(x, y) ? { x, y, cx: view.tcx, cy: view.tcy, moved: false } : null;
      return false;
    },
    navTo(x, y) { const n = navRect(App.W, App.H); view.tcx = (x - n.x) / n.w; view.tcy = (y - n.y) / n.h; clampView(view); },
    // 움직일 때: 끄는 중이면 true (별 고르기를 하지 않는다)
    move(x, y) {
      if (!drag) return false;
      if (drag.nav) { V.navTo(x, y); return true; }
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 5) return false;
      drag.moved = true;
      view.tcx = drag.cx - (x - drag.x) / (g.x1 - g.x0); view.tcy = drag.cy - (y - drag.y) / (g.y1 - g.y0); clampView(view);
      view.cx = view.tcx; view.cy = view.tcy; // 끌 때는 바로 따라온다
      return true;
    },
    // 뗄 때: 끌지 않은 클릭이었으면 true
    up() { const d = drag; drag = null; return !!d && !d.nav && !d.moved; },
    cancel() { drag = null; }, // 두 손가락이 닿으면 끌기를 버린다
    dragging: () => !!(drag && (drag.moved || drag.nav)),
    key(e) {
      if (e.code === 'Equal' || e.code === 'NumpadAdd') { zoomAt((vp.x0 + vp.x1) / 2, (vp.y0 + vp.y1) / 2, 1.5); return true; }
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') { zoomAt((vp.x0 + vp.x1) / 2, (vp.y0 + vp.y1) / 2, 1 / 1.5); return true; }
      if (e.code === 'Digit0') { V.reset(); return true; }
      const step = 0.12 / view.tz, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.code];
      if (d) { view.tcx += d[0]; view.tcy += d[1]; clampView(view); return true; }
      return false;
    },
    clip(c) { c.save(); },
    get vp() { return vp; },
  };
  // 라벨: 하늘 위에 얹는 반투명 바탕
  function chip(c, x, y, w, h, r = Math.min(h / 2, 12)) {
    c.save(); c.fillStyle = 'rgba(40,48,104,0.26)'; c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 1;
    G.roundRect(c, x, y, w, h, r); c.fill(); c.stroke(); c.restore();
  }
  // 글자 + 바탕 (y = 글자 기준선)
  // 글자 높이: 한글·숫자가 섞여도 같은 높이가 되도록 기준 글자로 잰다
  const metricCache = {};
  function lineBox(c, size, weight, title) {
    const k = `${size}|${weight}|${title ? 1 : 0}`;
    if (metricCache[k]) return metricCache[k];
    G.font(c, size, weight, title); c.textBaseline = 'alphabetic'; const m = c.measureText('가힣Ag09'), box = { asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent };
    if (document.fonts?.status === 'loaded') metricCache[k] = box; // 글꼴을 다 받은 뒤에만 기억
    return box;
  }
  // 바탕 없는 라벨: 흰 글자 + 진한 그림자 두 겹 (넓게 한 번, 가까이 한 번)
  function bare(c, s2, x, y, o = {}) {
    const col = o.color ?? '#fff', a = o.alpha;
    G.text(c, s2, x, y, { ...o, color: col, alpha: a, shadow: 14, shadowColor: 'rgba(6,8,30,0.6)' });
    G.text(c, s2, x, y, { ...o, color: col, alpha: a, shadow: 4, shadowColor: 'rgba(6,8,30,0.6)' });
  }
  function chipText(c, s2, x, y, o = {}) {
    if (o.bare) return bare(c, s2, x, y, o);
    const size = o.size ?? T.caption, weight = o.weight ?? 400;
    const { asc, desc } = lineBox(c, size, weight, o.title);
    G.font(c, size, weight, o.title);
    const w = c.measureText(s2).width, px = o.px ?? 8, py = o.py ?? 5;
    const left = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    if ((o.alpha ?? 1) > 0.02) { c.save(); c.globalAlpha = o.alpha ?? 1; chip(c, left - px, y - asc - py, w + px * 2, asc + desc + py * 2); c.restore(); }
    G.text(c, s2, x, y, { ...o, shadow: 0 });
  }
  const inRect = (r, x, y) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  // 보여 줄 날: 9/1 → 마지막 기록일 (아카이브는 endKey 까지 더 이어진다)
  function setDays(endKey) {
    const lastKey = D.nights.map((n) => n.night || n.key).sort().at(-1);
    LAST = D.dayIndex[lastKey];
    const days = D.days.slice(0, LAST + 1);
    for (let k = Data.addDays(lastKey, 1), i = LAST + 1; endKey && k <= endKey; k = Data.addDays(k, 1), i++)
      days.push(D.days[i] && D.days[i].key === k ? D.days[i] : { key: k, index: i, sunset: Data.Astro.sunset(k), moon: Data.Astro.moon(k) });
    DAYS = days;
  }
  S.lastIndex = () => LAST;
  const colW = () => (g.x1 - g.x0) / DAYS.length;
  const X = (i) => g.x0 + (i + 0.5) * colW();
  const Y = (h) => g.y0 + (h - H0) / (H1 - H0) * (g.y1 - g.y0);
  const hourAt = (y) => H0 + (y - g.y0) / (g.y1 - g.y0) * (H1 - H0);

  // 배경: 낮/밤 영역, 눈금선, 일몰 곡선, 기록 예정 — 화면 끝까지 하늘로 채운다
  function drawBg(c, W, H, mode) {
    const cw = colW(), span = H1 - H0, last = DAYS.length - 1;
    const iA = G.clamp(Math.floor(-g.x0 / cw) - 1, 0, last), iB = G.clamp(Math.ceil((W - g.x0) / cw) + 1, 0, last);
    // 낮 → 해질녘 → 밤 (날짜 열마다). 그래프 위·아래 바깥은 끝 색이 이어진다
    for (let i = iA; i <= iB; i++) {
      const d = DAYS[i];
      let xL = g.x0 + i * cw, xR = xL + cw + 0.7;
      if (i === 0) xL = Math.min(xL, 0);
      if (i === last) xR = Math.max(xR, W);
      const gr = c.createLinearGradient(0, g.y0, 0, g.y1);
      const at = (h) => G.clamp((h - H0) / span);
      gr.addColorStop(0, '#6f96de');
      gr.addColorStop(at(d.sunset - 1.0), '#9db8ec');
      gr.addColorStop(at(d.sunset - 0.25), '#f2c2c6');
      gr.addColorStop(at(d.sunset + 0.15), '#e59fbd');
      gr.addColorStop(at(d.sunset + 0.55), '#7d6fd0');
      gr.addColorStop(at(d.sunset + 1.0), '#2b3a9c');
      gr.addColorStop(at(d.sunset + M.DUSK.fullDarkAfterHour), '#141a4e');
      gr.addColorStop(1, '#080b24');
      c.fillStyle = gr; c.fillRect(xL, 0, xR - xL, H);
    }
    // 눈금선 (가로 = 시각, 세로 = 달의 첫날 / 확대하면 주·날)
    const tk = timeStep();
    c.strokeStyle = 'rgba(255,255,255,0.05)'; c.lineWidth = 1;
    for (let h = Math.ceil(H0 / tk) * tk; h <= H1 + 1e-6; h += tk) { const y = Y(h); c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    for (let i = iA; i <= iB; i++) {
      if (!dayTick(i)) continue;
      const x = g.x0 + i * cw; c.strokeStyle = `rgba(242,242,242,${Data.ymd(DAYS[i].key).d === 1 ? 0.08 : 0.035})`;
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke();
    }
    // 일몰 곡선 (양 끝은 화면 가장자리까지 잇는다)
    c.save();
    c.strokeStyle = 'rgba(255,244,236,0.85)'; c.lineWidth = 1.4; c.shadowColor = 'rgba(255,190,200,0.9)'; c.shadowBlur = 8;
    c.beginPath();
    if (iA === 0) c.moveTo(0, Y(DAYS[0].sunset));
    for (let i = iA; i <= iB; i++) { const x = X(i), y = Y(DAYS[i].sunset); (i === iA && iA !== 0) ? c.moveTo(x, y) : c.lineTo(x, y); }
    if (iB === last) c.lineTo(W, Y(DAYS[last].sunset));
    c.stroke(); c.shadowBlur = 0; c.restore();
    // 일몰 시각: 보이는 구간의 양 끝
    const sa = DAYS[G.clamp(Math.ceil((vp.x0 - g.x0) / cw), 0, last)]; // 일몰 시각은 왼쪽 끝 하나만
    if (sa) chipText(c, `일몰 ${Data.fmtHour(sa.sunset)}`, vp.x0 + 8, Y(sa.sunset) - 12, { size: T.micro, weight: 700, bare: true });
    // 모두의 별: 마지막 기록일 다음 날부터 = 관람자의 별이 기록되는 자리
    if (mode === 'archive' && LAST < DAYS.length - 1) {
      const fx = g.x0 + (LAST + 1) * cw;
      // 관객의 구역: 같은 하늘을 살짝 어둡게 (가족의 하늘과 구분)
      const zw = Math.max(g.x1, W) - fx;
      if (zw > 0) {
        const zg = c.createLinearGradient(0, 0, 0, H);
        // 원래 하늘 위에 반투명 검은 막을 덮어 구분한다
        zg.addColorStop(0, 'rgba(0,0,0,0.26)'); zg.addColorStop(1, 'rgba(0,0,0,0.34)');
        c.fillStyle = zg; c.fillRect(fx, 0, zw, H);
        // 경계: 안쪽으로 살짝 빛나며 번지게
        const eg = c.createLinearGradient(fx, 0, fx + 60, 0);
        eg.addColorStop(0, 'rgba(255,214,200,0.16)'); eg.addColorStop(1, 'rgba(255,214,200,0)');
        c.fillStyle = eg; c.fillRect(fx, 0, Math.min(60, zw), H);
      }
      c.save(); c.strokeStyle = 'rgba(255,226,214,0.75)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(fx, 0); c.lineTo(fx, H); c.stroke(); c.restore();
      // 구역이 좁으면 화면 오른쪽 끝에 맞춘다
      const l1 = '여기부터 또 다른 하늘';
      G.font(c, T.caption, 700); const tw = c.measureText(l1).width;
      const lx = G.clamp(fx + 12, vp.x0 + 10, W - 20 - tw);
      chipText(c, l1, lx, vp.y0 + 40, { size: T.caption, weight: 700, color: '#ffe7b0', bare: true });
    }
  }
  // 확대 정도에 따른 눈금 간격
  const timeStep = () => (view.z < 2.5 ? 6 : view.z < 5 ? 3 : view.z < 9 ? 1 : 0.5); // 전체 보기 = 6·12·18·24시만
  function dayTick(i) {
    const { d, } = Data.ymd(DAYS[i].key), wd = Data.weekday(DAYS[i].key);
    if (view.z < 2.2) return d === 1;
    if (view.z < 6) return d === 1 || wd === 1; // 월요일
    return true;
  }
  // 축: 하늘 위 가장자리에 라벨로 붙는다 (왼쪽 = 시각, 아래 = 날짜, 위 = 달)
  const axisY = (H) => H - 124 - liftB(App.W); // 날짜 라벨 줄 (아래 버튼·미니맵 위)
  function drawAxes(c, W, H) {
    const tk = timeStep(), cw = colW(), topLimit = 108, botLimit = axisY(H) - 24;
    for (let h = Math.ceil(H0 / tk) * tk; h <= H1 + 1e-6; h += tk) {
      const y = Y(h); if (y < topLimit || y > botLimit) continue;
      const hh = Math.floor(h), mm = Math.round((h - hh) * 60), major = mm === 0 && hh % 6 === 0;
      chipText(c, `${hh}:${String(mm).padStart(2, '0')}`, 16, y + 5, { size: T.micro, weight: major ? 700 : 500, color: major ? '#fff' : 'rgba(255,255,255,0.85)', bare: true });
    }
    const iA = G.clamp(Math.floor(-g.x0 / cw), 0, DAYS.length - 1), iB = G.clamp(Math.floor((W - g.x0) / cw), 0, DAYS.length - 1);
    const ay = axisY(H);
    let lastX = -1e9;
    for (let i = iA; i <= iB; i++) {
      const dk = DAYS[i].key, { m, d } = Data.ymd(dk), x = X(i);
      const end = i === DAYS.length - 1;
      if (!(dayTick(i) || end) || x < 40 || x > W - 40) continue;
      const label = end ? `${m}/${d}` : d === 1 ? `${m}월` : view.z < 6 ? `${m}/${d}` : `${d}`;
      if (x - lastX < (d === 1 ? 46 : 40)) continue;
      lastX = x;
      chipText(c, label, x, ay, { size: T.micro, weight: d === 1 || end ? 700 : 500, align: 'center', color: d === 1 || end ? C.bright : 'rgba(246,241,236,0.8)', px: 7 });
    }
    // 달 (월령): 위쪽에 한 줄 라벨
    const my = 20, step = view.z < 2 ? 4 : view.z < 4 ? 2 : 1, mr = G.clamp(cw * 0.3, 2, 5.5); // 하나 건너 하나씩, 작게
    for (let i = iA; i <= iB; i++) { const x = X(i); if (i % step === 0 && x > 20 && x < W - 18) G.moon(c, x, my, mr, DAYS[i].moon, i <= LAST ? 0.75 : 0.45); }
  }
  // 내비게이션: 미니맵(전체 범위 + 지금 보는 창) · −/+/전체 · 배율과 보는 범위
  // 미니맵·버튼은 확대했을 때만 (전체 보기에서는 숨김)
  const navOn = () => view.z > 1.04;
  let navA = 0;
  function drawNav(c, W, H, dots) {
    navA = G.lerp(navA, navOn() ? 1 : 0, 0.15);
    if (navA < 0.02) return;
    const n = navRect(W, H);
    c.save(); c.globalAlpha = navA;
    c.fillStyle = 'rgba(24,30,74,0.42)'; c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 1;
    G.roundRect(c, n.x - 4, n.y - 4, n.w + 8, n.h + 8, 8); c.fill(); c.stroke();
    // 일몰 곡선
    c.strokeStyle = 'rgba(255,190,200,0.8)'; c.beginPath();
    DAYS.forEach((d, i) => { const x = n.x + (i + 0.5) / DAYS.length * n.w, y = n.y + (d.sunset - H0) / (H1 - H0) * n.h; i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke();
    for (const m of dots) c.fillRect(n.x + (m.dayIndex + 0.5) / DAYS.length * n.w - 0.6, n.y + (m.hour - H0) / (H1 - H0) * n.h - 0.6, 1.3, 1.3);
    // 지금 보는 창
    const rw = n.w / view.z, rh = n.h / view.z, rx = n.x + view.cx * n.w - rw / 2, ry = n.y + view.cy * n.h - rh / 2;
    c.fillStyle = 'rgba(254,229,0,0.12)'; c.fillRect(rx, ry, rw, rh);
    c.strokeStyle = '#fee500'; c.lineWidth = 1.5; c.strokeRect(rx, ry, rw, rh);
    c.restore();
    for (const b of navBtns(W, H)) {
      c.save(); c.globalAlpha = navA; c.fillStyle = 'rgba(40,48,104,0.3)'; c.strokeStyle = 'rgba(255,255,255,0.2)'; G.roundRect(c, b.x, b.y, b.w, b.h, b.h / 2); c.fill(); c.stroke(); c.restore();
      G.text(c, b.l, b.x + b.w / 2, b.y + b.h / 2 + 5, { size: b.l === '전체' ? T.micro : T.body, weight: 700, color: C.bright, align: 'center', alpha: navA });
    }
  }
  S.view = V;
  S.drawBg = (c, W, H, mode) => drawBg(c, W, H, mode);
  S.drawAxes = drawAxes; S.drawNav = drawNav; S.chip = chip; S.chipText = chipText;
  // 머리말 라벨: 제목 + 한 줄 설명 (두 화면 공용)
  // 머리말 라벨: 제목만 (달 띠 아래)
  S.bare = bare;
  S.HEAD_Y = 50; // 머리말·범례 라벨 윗선
  S.drawHeader = (c, title) => {
    const size = 26, h = 46; G.font(c, size, 700, true); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; // 잴 때도 왼쪽 정렬 기준
    const m = c.measureText(title), asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
    const tw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, px = 14;
    // 바탕 없이 흰 글자 + 그림자
    bare(c, title, 12 + px + m.actualBoundingBoxLeft, S.HEAD_Y + h / 2 + (asc - desc) / 2, { size, weight: 700, title: true });
  };

  S.resize = (W, H) => { if (!D) return; applyView(W, H); };
  // 아카이브 화면이 같은 축·배경·카메라를 쓴다 (g 는 프레임마다 바뀌므로 함수로 넘긴다)
  S.base = (W, H, endKey) => {
    D = App.data; setDays(endKey); applyView(W, H);
    return { g: () => g, vp: () => vp, X, Y, colW, hourAt };
  };
  S.enter = (opts = {}) => {
    D = App.data; setDays(null);
    S.resize(App.W, App.H, App.DPR);
    hover = null; hoverCol = -1;
    highlight = opts.fromNight || opts.highlight || App.state.lastNight || null;
    intro = opts.fromNight ? { key: opts.fromNight, t: 0 } : null;
    // (들어올 때 메시지를 훑던 소리는 시끄러워서 뺐다. 별을 고를 때만 소리가 난다)
    // 프롤로그에서 처음 넘어왔을 때만: 짧은 안내
    tut = opts.tutorial ? { i: 0, t: -1.2, a: 0 } : null;
    if (tut) V.reset();
  };
  const grow = Motion.springs();
  let ripple = null, lastDt = 0.016;
  S.update = (dt) => { pA = G.lerp(pA, skyMode === 'planets' ? 1 : 0, Math.min(1, dt * 6)); if (tut) { tut.t += dt; tut.a = G.clamp(tut.a + dt * 3); } t += dt; lastDt = dt; if (intro) intro.t += dt; if (ripple) ripple.t += dt; applyView(App.W, App.H, dt); };

  // =========================================================
  // 행성계로 보기 — 회고의 행성계를 가볍게 다시 그린다 (37개를 한 화면에)
  //   자리: 가로 = 날짜, 세로 = 그 밤 마지막 메시지 시각. 겹치면 위아래로 조금씩 민다
  //   멀리서는 궤도 하나 + 가운데 행성, 가까이 갈수록 세 궤도 · 메시지 별 · 내 행성 · 날짜
  // =========================================================
  let skyMode = 'stars', pA = 0, pHover = null, pHoverX = 0, pHoverY = 0, pHoverR = 0, sysCache = [];
  const ORBIT_COL = { mom: ['#ffe3ec', '#ff8fb1', '#8a3a6a'], dad: ['#eef3ff', '#8fb0ff', '#3a4a9a'], me: ['#fffdf2', '#ffe08a', '#b07a2a'] };
  const RING = { mom: 0.46, dad: 0.72, me: 1 };
  const clockA = (h) => ((G.clamp(h, 10, 24) - 10) / 14) * Math.PI * 2 - Math.PI / 2;
  function setMode(m) {
    if (m === skyMode) return;
    skyMode = m; hover = null; hoverCol = -1; pHover = null; Sound.mode(m === 'planets');
  }
  function layoutSystems() {
    const R = G.clamp(colW() * 1.45, 9, 260), out = [];
    const list = D.nights.map((n) => {
      const all = n.messages.concat(n.mine || []);
      // 밤마다 궤도 기울기·돌리는 각·공전 방향을 다르게 (날짜로 고정된 랜덤이라 매번 같다)
      const r = G.rng('orbit-' + n.night);
      return { n, key: n.night, x: X(D.dayIndex[n.night]), y0: Y(Math.max(...all.map((m) => m.hour))), R,
        tilt: 0.3 + r() * 0.18, roll: (r() - 0.5) * 0.6, /* 살짝씩만: 기울기 0.30–0.48, 돌림 ±17° */ dir: r() < 0.5 ? -1 : 1, ph: r() * Math.PI * 2, sp: 0.08 + r() * 0.1 };
    }).sort((a, b) => a.x - b.x);
    const d = R * 0.95, tries = [0, d, -d, 2 * d, -2 * d, 3 * d, -3 * d];
    for (const s of list) {
      let y = s.y0;
      for (const o of tries) {
        const yy = s.y0 + o;
        if (!out.some((p) => Math.abs(p.x - s.x) < R * 1.7 && Math.abs(p.y - yy) < d)) { y = yy; break; }
      }
      s.y = y; out.push(s);
    }
    return out;
  }
  // 기울어진 궤도(타원) 위 한 점
  function ringPt(s, k, u) {
    const r = s.R * RING[k], ex = Math.cos(u) * r, ey = Math.sin(u) * r * s.tilt, cr = Math.cos(s.roll), sr = Math.sin(s.roll);
    return { x: s.x + ex * cr - ey * sr, y: s.y + ex * sr + ey * cr, d: Math.sin(u) };
  }
  function drawSystems(c, W, H) {
    sysCache = layoutSystems();
    const a = pA;
    // 날짜 줄 아래(미니맵·버튼 자리)로는 넘치지 않게
    c.save(); c.beginPath(); c.rect(0, 0, W, axisY(H) - 16); c.clip();
    for (const s of sysCache) {
      if (s.x < -s.R * 2 || s.x > W + s.R * 2 || s.y < -s.R * 2 || s.y > H + s.R * 2) continue;
      const n = s.n, R = s.R, on = pHover === s.key, dark = !n.messages.length;
      const lod = R < 22 ? 0 : R < 70 ? 1 : 2; // 자세함 단계
      const rot = s.dir * t * s.sp + s.ph;
      // 원래 시각에서 밀려났으면 가는 선으로 잇는다
      if (Math.abs(s.y - s.y0) > 1) { c.save(); c.globalAlpha = 0.25 * a; c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.moveTo(s.x, s.y0); c.lineTo(s.x, s.y); c.stroke(); G.dot(c, s.x, s.y0, 1.6, 0.6 * a, '#fff'); c.restore(); }
      // 궤도
      c.save(); c.globalAlpha = a * (on ? 1 : 0.85);
      for (const k of lod ? ['mom', 'dad', 'me'] : ['me']) {
        c.strokeStyle = k === 'me' ? `rgba(255,236,190,${on ? 0.8 : 0.45})` : `rgba(255,255,255,${on ? 0.5 : 0.22})`; c.lineWidth = k === 'me' ? 1.1 : 0.8;
        c.beginPath(); c.ellipse(s.x, s.y, R * RING[k], R * RING[k] * s.tilt, s.roll, 0, Math.PI * 2); c.stroke();
      }
      c.restore();
      // 가운데: 엄마와 아빠 행성 (크기 = 그 밤 메시지 수)
      const pr = R * (0.1 + 0.035 * Math.sqrt(n.messages.length));
      c.save(); c.globalCompositeOperation = 'lighter';
      G.glow(c, s.x, s.y, pr * (on ? 4.5 : 3.2), (dark ? 0.1 : 0.28) * a, '#ffc9a0');
      c.restore();
      c.save(); c.globalAlpha = a;
      if (lod === 0) { c.fillStyle = dark ? '#5a5a78' : '#ffb98a'; c.beginPath(); c.arc(s.x, s.y, Math.max(1.6, pr), 0, Math.PI * 2); c.fill(); }
      else {
        const gr = c.createRadialGradient(s.x - pr * 0.38, s.y - pr * 0.42, pr * 0.05, s.x, s.y, pr);
        const cols = dark ? ['#8a8aa8', '#3c3c5a', '#16162a'] : ['#fff4e0', '#ffb98a', '#a2506a'];
        gr.addColorStop(0, cols[0]); gr.addColorStop(0.55, cols[1]); gr.addColorStop(1, cols[2]);
        c.fillStyle = gr; c.beginPath(); c.arc(s.x, s.y, pr, 0, Math.PI * 2); c.fill();
      }
      c.restore();
      // 메시지 별 (가까이 갔을 때): 궤도 위 시각 자리
      const all = n.messages.concat(n.mine || []);
      if (lod >= 1) {
        for (const m of all) {
          const k = m.sender, p = ringPt(s, k, clockA(m.hour) + rot);
          const r = Math.max(1.2, R * (0.018 + 0.006 * Math.min(6, Math.sqrt(m.length || 1)))) * (0.85 + 0.2 * (p.d + 1) / 2);
          const col = ORBIT_COL[k][1], unans = k !== 'me' && !m.ack && !m.replied;
          c.save(); c.globalAlpha = a * (0.75 + 0.25 * (p.d + 1) / 2);
          if (unans) { c.strokeStyle = col; c.lineWidth = Math.max(1, r * 0.35); c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2); c.stroke(); }
          else { c.fillStyle = col; c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2); c.fill(); }
          if (m.kind === '먼저') { c.strokeStyle = ORBIT_COL.me[1]; c.lineWidth = 0.8; c.beginPath(); c.arc(p.x, p.y, r * 1.8, 0, Math.PI * 2); c.stroke(); }
          c.restore();
        }
        // 내 행성 + 일몰 자리
        const mp = ringPt(s, 'me', clockA(Math.max(...all.map((m) => m.hour))) + 0.25 + rot);
        c.save(); c.globalAlpha = a; c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(mp.x, mp.y, Math.max(1.8, R * 0.05), 0, Math.PI * 2); c.fill(); c.restore();
        const sp = ringPt(s, 'me', clockA(n.sunset) + rot);
        G.dot(c, sp.x, sp.y, Math.max(1.4, R * 0.025), a, '#ff9fb6');
      } else {
        // 멀리서: 메시지 수만큼 작은 점이 내 궤도를 돈다
        all.forEach((m, i) => { const p = ringPt(s, 'me', clockA(m.hour) + rot); G.dot(c, p.x, p.y, 1, a * 0.7, ORBIT_COL[m.sender][1]); });
      }
      // 날짜 (충분히 가까울 때)
      if (lod === 2 || (lod === 1 && on)) {
        const { m: mo, d: da } = Data.ymd(n.night);
        bare(c, `${mo}/${da}`, s.x, s.y + R * Math.max(s.tilt, Math.abs(Math.sin(s.roll))) + 22, { size: T.caption, weight: 700, align: 'center', alpha: a });
      }
    }    c.restore();
  }
  function pickSystem(x, y) {
    pHover = null; let best = Infinity;
    if (y > axisY(App.H) - 16) return;
    for (const s of sysCache) {
      const dx = (x - s.x) / (s.R * 1.05), dy = (y - s.y) / (s.R * 1.05 * 0.75), d2 = dx * dx + dy * dy;
      if (d2 < 1 && d2 < best) { best = d2; pHover = s.key; pHoverX = s.x; pHoverY = s.y; pHoverR = s.R; }
    }
  }
  // [별 지도 | 행성계] 전환 (위쪽 가운데)
  function modeRects(W) {
    const w = 84, h = 30, y = S.HEAD_Y + 8 + (narrow(W) ? 92 : 0), x0 = W / 2 - w;
    return [{ m: 'stars', l: '별 지도', x: x0, y, w, h }, { m: 'planets', l: '행성계', x: x0 + w, y, w, h }];
  }
  function modeHit(x, y) { for (const r of modeRects(App.W)) if (inRect(r, x, y)) return r.m; return null; }
  function drawModeToggle(c, W) {
    const rs = modeRects(W), r0 = rs[0];
    c.save(); c.fillStyle = 'rgba(20,24,64,0.35)'; c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 1;
    G.roundRect(c, r0.x, r0.y, r0.w * 2, r0.h, r0.h / 2); c.fill(); c.stroke();
    const on = rs.find((r) => r.m === skyMode);
    c.fillStyle = 'rgba(255,255,255,0.9)'; G.roundRect(c, on.x + 3, on.y + 3, on.w - 6, on.h - 6, (on.h - 6) / 2); c.fill();
    c.restore();
    for (const r of rs) G.text(c, r.l, r.x + r.w / 2, r.y + r.h / 2 + 5, { size: T.caption, weight: 700, align: 'center', color: r.m === skyMode ? '#1a1d44' : '#fff', shadow: r.m === skyMode ? 0 : 6 });
  }

  function minutesFromSunset(m) { return Math.round((m.hour - DAYS[m.dayIndex].sunset) * 60); }
  function sunsetPhrase(m) {
    const d = minutesFromSunset(m);
    return d < 0 ? `해 지기 ${-d}분 전` : `해 진 지 ${d}분`;
  }

  S.draw = (ctx, W, H) => {
    drawBg(ctx, W, H, 'sky');
    V.clip(ctx);
    const cw = colW();

    // 걸어온 밤의 열
    for (const k of App.state.walked) {
      const i = D.dayIndex[k]; if (i == null) continue;
      ctx.fillStyle = 'rgba(255,230,236,0.07)'; ctx.fillRect(g.x0 + i * cw, g.y0, cw, g.y1 - g.y0);
    }
    if (highlight && D.dayIndex[highlight] != null) {
      const i = D.dayIndex[highlight];
      const a = intro ? G.smooth(intro.t / 1.2) : 1;
      const x = g.x0 + i * cw;
      const gr = ctx.createLinearGradient(0, g.y0, 0, g.y1);
      gr.addColorStop(0, `rgba(255,240,245,${0.2 * a})`); gr.addColorStop(0.6, `rgba(255,180,205,${0.12 * a})`); gr.addColorStop(1, `rgba(255,180,205,${0.04 * a})`);
      ctx.fillStyle = gr; ctx.fillRect(x, g.y0, cw, g.y1 - g.y0);
      ctx.restore(); // 글자는 창 밖(아래)에
      chipText(ctx, `걸어온 밤 ${Data.fmtShort(highlight)}`, G.clamp(x + cw / 2, 90, W - 90), axisY(H) - 34, { size: T.caption, weight: 700, color: '#ffd6e0', align: 'center', alpha: a });
      V.clip(ctx);
    }

    // 마우스가 있는 열
    if (hoverCol >= 0 && !hover) {
      const d = DAYS[hoverCol], x = X(hoverCol);
      ctx.fillStyle = 'rgba(242,242,242,0.04)'; ctx.fillRect(g.x0 + hoverCol * cw, g.y0, cw, g.y1 - g.y0);
      const n = D.nightMap[d.key];
      ctx.restore();
      chipText(ctx, `${Data.fmtShort(d.key)} · 일몰 ${Data.fmtHour(d.sunset)}${n ? ` · 메시지 ${n.messages.length}` : ''}`, G.clamp(x, 140, W - 140), S.HEAD_Y + 106, { size: T.caption, weight: 700, color: C.bright, align: 'center' });
      V.clip(ctx);
    }

    // 별 (별 지도 모드에서만)
    if (skyMode === 'stars') for (const m of D.messages) {
      let x = X(m.dayIndex), y = Y(m.hour), a = 1, k = 1;
      if (intro && m.night === intro.key) {
        const order = D.nightMap[m.night].messages.indexOf(m);
        const p = G.ease((intro.t - 0.25 - order * 0.12) / 1.3);
        y = G.lerp(H + 30, y, p); a = p; k = 1 + (1 - p) * 1.5;
      }
      const sg = grow.get(m.id, hover === m && !Motion.reduced ? M.MOTION.hover.star : 1, lastDt); // 별 크기 (바깥의 g = 배치와 이름이 겹치지 않게)
      G.messageStar(ctx, m, x, y, t, { alpha: a, scale: sg * k, glowBoost: 1 + (sg - 1) * 0.6, calm: true });
    }


    // 나의 메시지 (답장·먼저 꺼낸 말) — 같은 축 위에 작은 흰빛 마름모
    if (skyMode === 'stars') for (const m of D.mine) {
      let a = 1;
      if (intro && m.night === intro.key) a = G.smooth((intro.t - 1.2) / 0.8);
      const sg = grow.get(m.id, hover === m && !Motion.reduced ? M.MOTION.hover.star : 1, lastDt);
      G.messageStar(ctx, m, X(m.dayIndex) + colW() * 0.28, Y(m.hour), t, { alpha: a * 0.9, scale: sg, calm: true });
    }

    // 행성계로 보기: 밤 하나 = 작은 행성계 하나
    if (pA > 0.01) drawSystems(ctx, W, H);
    ctx.restore(); // 창 자르기 끝
    drawAxes(ctx, W, H);
    drawNav(ctx, W, H, D.messages);
    // 머리말
    S.drawHeader(ctx, '하늘 지도');
    // 범례 (라벨, 달 띠 아래)
    drawModeToggle(ctx, W, H);
    if (pHover) {
      const n = D.nightMap[pHover], last = Math.max(...n.messages.concat(n.mine || []).map((m) => m.hour));
      // 별 지도와 같은 상자로, 행성계 바로 옆에
      G.tooltip(ctx, pHoverX + pHoverR * 0.7, pHoverY - pHoverR * 0.2, [
        { text: `${Data.fmtDate(pHover)}의 행성계`, size: T.micro, color: C.sub },
        { text: `엄마 ${n.mom_count} · 아빠 ${n.dad_count} · 나 ${(n.mine || []).length}`, size: T.lead, weight: 700 },
        { text: `마지막 메시지 ${Data.fmtHour(last)} · 누르면 회고`, size: T.micro, color: '#ffc4d2' },
      ], W, H);
    }
    // 범례: 한 줄 (자세한 뜻은 ? 도움말)
    if (skyMode === 'planets') {
      const items = [['me', '나'], ['dad', '아빠'], ['mom', '엄마']];
      let lx = W - 30; const ly = S.HEAD_Y + 28 + (narrow(W) ? 44 : 0);
      bare(ctx, '행성계 하나 = 하룻밤', lx, ly, { size: T.caption, weight: 600, align: 'right' });
      G.font(ctx, T.caption, 600); lx -= ctx.measureText('행성계 하나 = 하룻밤').width + 22;
      for (const [k, label] of items) {
        G.font(ctx, T.caption, 600); const w = ctx.measureText(label).width;
        bare(ctx, label, lx, ly, { size: T.caption, weight: 600, align: 'right' });
        ctx.save(); ctx.fillStyle = ORBIT_COL[k][1]; ctx.strokeStyle = 'rgba(20,24,70,0.5)'; ctx.beginPath(); ctx.arc(lx - w - 10, ly - 5, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
        lx -= w + 30;
      }
    } else {
      const items = [['dad', `아빠 ${D.messages.filter((m) => m.sender === 'dad').length}`], ['mom', `엄마 ${D.messages.filter((m) => m.sender === 'mom').length}`], ['me', `나 ${D.mine.length}`]];
      let lx = W - 30; const ly = S.HEAD_Y + 28 + (narrow(W) ? 44 : 0);
      for (let i = items.length - 1; i >= 0; i--) {
        const [who, label] = items[i];
        G.font(ctx, T.caption, 600); const w = ctx.measureText(label).width;
        bare(ctx, label, lx, ly, { size: T.caption, weight: 600, align: 'right' });
        G.messageStar(ctx, { id: i + 1, sender: who, length: 8 }, lx - w - 12, ly - 5, t, { scale: who === 'mom' ? 0.7 : 1.1, steady: true, calm: true });
        lx -= w + 40;
      }
    }

    // 별에 올린 순간 둘레로 퍼지는 물결
    if (ripple && ripple.t < 1.2) {
      const m = ripple.m, e = G.ease(ripple.t / 1.2);
      const rc = m.sender === 'me' ? M.ME_STAR.glowColor : M.STAR[m.sender].glowColor;
      ctx.save(); ctx.strokeStyle = G.rgba(rc, 0.55 * (1 - e)); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mx(m), Y(m.hour), 8 + 46 * e, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    // 툴팁
    if (hover) {
      const m = hover, d = DAYS[m.dayIndex];
      const who = m.sender === 'me'
        ? `나 → ${m.to} · ${m.kind === '답장' ? (m.replyAfter != null ? `${Math.round(m.replyAfter)}분 만에 답장` : '답장') : (m.question ? '내가 먼저 물음' : '내가 먼저 알림')}`
        : (m.sender === 'dad' ? '아빠' : '엄마');
      G.tooltip(ctx, mx(m), Y(m.hour), [
        { text: `${Data.fmtDate(m.night)} ${m.time} · ${who}`, size: T.micro, color: C.sub },
        { text: `“${App.mask(m.text)}”`, size: T.lead, weight: 700 },
        { text: `일몰 ${Data.fmtHour(d.sunset)} · ${sunsetPhrase(m)}${m.burst ? ' · 몰림' : ''}`, size: T.micro, color: '#ffc4d2' },
      ], W, H);
    }

    G.helpIcon(ctx, W, H, helpHover, HELP);
    if (tut && tut.t > 0) drawTut(ctx, W, H);
  };

  // ---------- 처음 안내 (프롤로그 → 모두의 하늘): 어둡게 덮고 한 곳만 비춘다. 다음 = Enter·→·클릭, 건너뛰기 = Esc
  let tut = null;
  const tutNight = () => D.nights[0].night; // 처음 안내 뒤엔 기록 첫날부터 걷는다
  function tutSteps(W, H) {
    const cw = colW(), mins = DAYS.map((d) => d.sunset);
    const sunTop = Y(Math.min(...mins)) - 26, sunBot = Y(Math.max(...mins)) + 26;
    const star = D.messages.filter((m) => m.sender === 'mom').sort((a, b) => b.length - a.length)[0];
    const n = navRect(W, H), bt = navBtns(W, H)[0], ni = D.dayIndex[tutNight()], tm = Data.ymd(tutNight());
    return [
      { title: '하늘 지도', body: ['가로는 날짜(9/1 → 12/2), 세로는 하루의 시각이에요.', '하늘의 색은 그날 그 시각의 하늘색입니다.'], rect: null },
      { title: '분홍 선 = 그날 해가 진 시각', body: ['9월에는 19시, 12월에는 17시 무렵.', '선 아래로 갈수록 어두운 밤이에요.'], rect: { x: vp.x0 - 10, y: sunTop, w: vp.x1 - vp.x0 + 20, h: sunBot - sunTop } },
      { title: '별 하나 = 메시지 한 통', body: ['작은 별은 아빠, 번지는 별은 엄마, 마름모는 나.', '별이 클수록 긴 메시지예요. 마우스를 올리면 원문이 보여요.'], circle: { x: mx(star), y: Y(star.hour), r: 46 } },
      { title: '옮기고, 확대하기', body: ['드래그로 옮기고 휠·핀치(또는 +/−)로 확대해요.', '확대하면 오른쪽 아래에 지금 보는 곳의 지도가 나타나요.'], rect: null },
      { title: '그 밤의 귀갓길 걷기', body: ['별이나 날짜 열을 누르면 그 밤을 걸어요.', `${tm.m}월 ${tm.d}일부터 걸어 볼까요?`], rect: { x: X(ni) - Math.max(18, cw * 2), y: vp.y0, w: Math.max(36, cw * 4), h: vp.y1 - vp.y0 }, last: true },
    ];
  }
  function drawTut(ctx, W, H) {
    const steps = tutSteps(W, H), st = steps[tut.i], a = G.ease(G.clamp(tut.t / 0.5)) * tut.a;
    // 어둡게 + 구멍
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(6,8,28,0.72)';
    ctx.beginPath(); ctx.rect(0, 0, W, H);
    if (st.rect) ctx.roundRect(st.rect.x, st.rect.y, st.rect.w, st.rect.h, 14); // G.roundRect 는 새 경로를 시작하므로 여기선 쓰지 않는다
    if (st.circle) { ctx.moveTo(st.circle.x + st.circle.r, st.circle.y); ctx.arc(st.circle.x, st.circle.y, st.circle.r, 0, Math.PI * 2, true); }
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255,214,224,0.9)'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    const pulse = 1 + 0.04 * Math.sin(t * 4);
    if (st.rect) { ctx.beginPath(); G.roundRect(ctx, st.rect.x, st.rect.y, st.rect.w, st.rect.h, 14); ctx.stroke(); }
    if (st.circle) { ctx.beginPath(); ctx.arc(st.circle.x, st.circle.y, st.circle.r * pulse, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    // 카드: 비춘 곳과 겹치지 않는 쪽에
    const cw = 400, pad = 24, lh = 24;
    const ch = pad * 2 + 18 + 34 + st.body.length * lh + 58;
    let cx = W / 2 - cw / 2, cy = H / 2 - ch / 2;
    const tg = st.rect || (st.circle && { x: st.circle.x - st.circle.r, y: st.circle.y - st.circle.r, w: st.circle.r * 2, h: st.circle.r * 2 });
    if (tg) {
      const below = tg.y + tg.h + 18, above = tg.y - 18 - ch;
      if (st.last || tg.h > H * 0.5) { cx = tg.x + tg.w + 24 + cw < W - 20 ? tg.x + tg.w + 24 : tg.x - 24 - cw; cy = H / 2 - ch / 2; }
      else { cy = below + ch < H - 20 ? below : Math.max(20, above); cx = G.clamp(tg.x + tg.w / 2 - cw / 2, 20, W - 20 - cw); }
    }
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(20,24,64,0.92)'; ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    G.roundRect(ctx, cx, cy, cw, ch, 18); ctx.fill(); ctx.stroke();
    ctx.restore();
    let y = cy + pad + 12;
    G.text(ctx, `${tut.i + 1} / ${steps.length}`, cx + pad, y, { size: T.micro, weight: 700, color: '#ffaac3', alpha: a, shadow: 0 });
    y += 34; G.text(ctx, st.title, cx + pad, y, { size: T.lead, weight: 700, color: '#fff', alpha: a, shadow: 0 });
    st.body.forEach((l) => { y += lh; G.text(ctx, l, cx + pad, y, { size: T.caption, color: 'rgba(246,241,236,0.85)', alpha: a, shadow: 0 }); });
    // 버튼: 건너뛰기 · 다음
    const by = cy + ch - pad - 34, nextL = st.last ? '걸어 보기 →' : '다음 →';
    G.font(ctx, 19, 700, true); const nw = ctx.measureText(nextL).width + 32;
    tut.next = { x: cx + cw - pad - nw, y: by, w: nw, h: 34 };
    tut.skip = { x: cx + pad - 8, y: by, w: 90, h: 34 };
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#fee500'; G.roundRect(ctx, tut.next.x, by, nw, 34, 17); ctx.fill(); ctx.restore();
    G.text(ctx, nextL, tut.next.x + nw / 2, by + 23, { size: 19, weight: 700, color: '#1a1a2e', align: 'center', alpha: a, shadow: 0, title: true });
    G.text(ctx, st.last ? '둘러보기' : '건너뛰기 (Esc)', cx + pad, by + 22, { size: T.micro, color: 'rgba(246,241,236,0.6)', alpha: a, shadow: 0 });
    // 점 표시
    for (let k = 0; k < steps.length; k++) G.dot(ctx, cx + cw / 2 - (steps.length - 1) * 7 + k * 14, by + 17, 3, a * (k === tut.i ? 1 : 0.35), '#ffd6e0');
  }
  function tutNext() {
    if (!tut) return;
    const last = tut.i >= tutSteps(App.W, App.H).length - 1;
    Sound.tap();
    if (last) { tut = null; App.go('night', { key: tutNight() }); return; }
    tut.i++; tut.t = 0.3; tut.a = 0.4;
  }
  function tutEnd() { tut = null; Sound.tap(); }
  const tutHit = (r, x, y) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

  let helpHover = false;
  const HELP = [
    { text: '조작 안내', size: 16, weight: 700, gap: 12 },
    { key: '드래그', desc: '옮기기' },
    { key: '휠 · 핀치 · + / −', desc: '확대 · 축소' },
    { key: '0', desc: '전체 보기' },
    { key: '미니맵', desc: '누르거나 끌어서 이동 (확대했을 때)' },
    { key: '별에 마우스', desc: '원문 보기' },
    { key: '별 · 날짜 열 클릭', desc: '그 밤 걷기' },
    { key: 'P · 별 지도 | 행성계', desc: '행성계로 보기 · 행성계를 누르면 그 밤의 회고' },
    { key: 'E', desc: '엔딩 바로 보기 (시연용)' },
    { key: 'Esc', desc: '처음으로' },
    { text: '일몰 곡선 위는 낮, 아래는 밤 · 작은 별 아빠, 번지는 별 엄마', size: 12.5, color: '#ffc4d2', section: true },
    { text: '흰 마름모 = 나의 메시지 · 금빛 테두리 = 내가 먼저 꺼낸 말', size: 12.5, color: '#fff3c4' },
    { text: '아빠 87 · 엄마 46 · 나 86 (답장 55 · 먼저 31) · 위쪽 줄 = 그날의 달', size: 12.5, color: '#fff3c4' },
  ];

  const mx = (m) => X(m.dayIndex) + (m.sender === 'me' ? colW() * 0.28 : 0); // 나의 별은 그 날 열의 오른쪽에 살짝 비켜 놓는다
  function pick(x, y) {
    hover = null; hoverCol = -1;
    if (!inVp(x, y)) return;
    hoverCol = Math.floor((x - g.x0) / colW());
    let best = 18 * 18;
    for (const m of D.messages.concat(D.mine)) {
      const dx = mx(m) - x, dy = Y(m.hour) - y, d2 = dx * dx + dy * dy;
      if (d2 < best) { best = d2; hover = m; }
    }
    if (hover && (!ripple || ripple.m !== hover)) ripple = { m: hover, t: 0 };
  }
  S.onMove = (x, y) => {
    if (tut) return;
    helpHover = G.helpHit(App.W, App.H, x, y);
    if (V.move(x, y)) { hover = null; hoverCol = -1; pHover = null; return; }
    if (skyMode === 'planets') { hover = null; hoverCol = -1; pickSystem(x, y); return; }
    pHover = null;
    pick(x, y);
  };
  S.onDown = (x, y) => {
    if (tut) { if (tut.t < 0.4) return; if (tutHit(tut.skip, x, y)) tutEnd(); else tutNext(); return; }
    const mb = modeHit(x, y); if (mb) { setMode(mb); return; }
    V.down(x, y);
  };
  // 끌지 않고 뗐을 때만 '클릭' = 그 밤 걷기
  S.onUp = (x, y) => {
    if (tut) return;
    if (!V.up()) return;
    if (skyMode === 'planets') { pickSystem(x, y); if (pHover) { Sound.select(null); App.go('story', { kind: 'recap', key: pHover }); } return; }
    pick(x, y);
    const key = hover ? hover.night : (hoverCol >= 0 ? DAYS[hoverCol]?.key : null);
    if (key && D.nightMap[key]) { Sound.select(hover); App.go('night', { key }); } // 고른 별의 메시지 음 + 반짝임
  };
  S.onCancel = () => V.cancel();
  S.onWheel = (x, y, e) => { if (tut) return true; const r = V.wheel(x, y, e); if (r) pick(x, y); return r; };
  S.onKey = (e, down) => {
    if (tut) {
      if (!down || e.repeat) return true;
      if (e.code === 'Escape') tutEnd();
      else if (['Enter', 'Space', 'ArrowRight'].includes(e.code)) tutNext();
      else if (e.code === 'ArrowLeft' && tut.i > 0) { tut.i--; tut.t = 0.3; }
      return true;
    }
    if (down && !e.repeat && e.code === 'KeyP') { setMode(skyMode === 'stars' ? 'planets' : 'stars'); return true; } // 별 지도 ↔ 행성계
    if (down && V.key(e)) return true;
    if (down && e.code === 'KeyE' && !e.repeat) { App.go('story', { kind: 'ending' }); return true; } // 엔딩 바로 보기 (시연용)
    return false;
  };

  // 발표 자료용: 화면 위 요소 좌표 (그림에 설명선을 긋는 데 쓴다)
  window.ScreenSky = S;
})();
