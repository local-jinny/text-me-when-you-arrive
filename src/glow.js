/* =========================================================
 * 빛 공용 함수: 글로우, 별, 달, flash, 잔상(feedback), 말풍선, 글자
 * ========================================================= */
(function () {
  const M = window.MAPPING;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };

  const hex = (h) => {
    if (h[0] !== '#') return h.match(/[\d.]+/g).slice(0, 3).map(Number); // 'rgb(r,g,b)'
    const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], clamp(t)))).join(',')})`; };
  const rgba = (h, a) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; };

  // 시드 난수 (밤마다 같은 거리 풍경)
  function rng(seedStr) {
    let s = 0; for (const c of String(seedStr)) s = (s * 31 + c.charCodeAt(0)) | 0;
    return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // 글꼴: Pretendard, 자간 -3%
  // title=true 면 타이틀 서체(Dongle). 굵기는 Dongle에 있는 300·400·700 중 가까운 것
  function font(ctx, size, weight = 400, title = false) {
    if (title) {
      const TF = M.TITLE_FONT, w = weight >= 600 ? 700 : weight <= 300 ? 300 : 400;
      ctx.font = `${w} ${Math.round(size * TF.scale)}px ${TF.family}, Pretendard, sans-serif`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${(TF.tracking * size).toFixed(2)}px`;
      return;
    }
    ctx.font = `${weight} ${size}px Pretendard, 'Apple SD Gothic Neo', sans-serif`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(-0.03 * size).toFixed(2)}px`;
  }

  // 반경 그라데이션 글로우
  function glow(ctx, x, y, r, alpha, color = '#ffffff') {
    if (alpha <= 0.002 || r <= 0) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.25, rgba(color, alpha * 0.45));
    g.addColorStop(0.6, rgba(color, alpha * 0.12));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // 보케: 가장자리가 살짝 밝은 흐린 원
  function bokeh(ctx, x, y, r, alpha, color = '#ffffff') {
    if (alpha <= 0.002) return;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, alpha * 0.55));
    g.addColorStop(0.82, rgba(color, alpha * 0.75));
    g.addColorStop(0.92, rgba(color, alpha * 0.4));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  function dot(ctx, x, y, r, alpha, color = '#ffffff') {
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // 메시지 별: 보낸 사람·글자 수·시간 t 로 모양 결정
  function lenNorm(len) { return clamp((len - M.LENGTH.min) / (M.LENGTH.max - M.LENGTH.min)); }
  function meStar(ctx, msg, x, y, t, opts = {}) {
    const S = M.ME_STAR, k = opts.scale ?? 1, a = opts.alpha ?? 1;
    const r = lerp(S.size[0], S.size[1], lenNorm(msg.length)) * k;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(ctx, x, y, r * (opts.calm ? 3.4 : 4.2), (opts.calm ? 0.26 : 0.35) * a, S.glowColor);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = S.color; ctx.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
    ctx.strokeStyle = 'rgba(20,24,70,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44); // 밝은 낮 하늘에서도 보이게
    if (msg.kind === '먼저') { ctx.strokeStyle = S.firstColor; ctx.lineWidth = 1.6; ctx.strokeRect(-r * 1.15, -r * 1.15, r * 2.3, r * 2.3); }
    ctx.restore();
  }
  function messageStar(ctx, msg, x, y, t, opts = {}) {
    if (msg.sender === 'me') return meStar(ctx, msg, x, y, t, opts);
    const k = opts.scale ?? 1, a = opts.alpha ?? 1, ph = msg.id * 1.7;
    const L = lenNorm(msg.length), calm = !!opts.calm; // calm: 하늘 지도용 — 번짐 절반, 반짝임 약하게
    const gk = calm ? 0.72 : 1, ga = calm ? 0.78 : 1; // 12/13: 번짐 30% 올림
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (msg.sender === 'dad') {
      const S = M.STAR.dad;
      const r = lerp(S.core[0], S.core[1], L) * k;
      const amp = calm ? 0.12 : 0.45;
      const blink = opts.steady ? 1 : (1 - amp) + amp * (0.5 + 0.5 * Math.cos((t * S.blinkHz + ph) * Math.PI * 2));
      glow(ctx, x, y, r * S.glow * gk * (opts.glowBoost ?? 1), 0.6 * ga * a * blink, S.glowColor);
      dot(ctx, x, y, r, a * (0.6 + 0.4 * blink), S.color);
    } else {
      const S = M.STAR.mom;
      const r = lerp(S.core[0], S.core[1], L) * k;
      const br = lerp(S.bokeh[0], S.bokeh[1], L) * k * (opts.glowBoost ?? 1);
      const breathe = opts.steady ? 1 : calm ? 0.92 + 0.08 * Math.sin((t * S.breatheHz + ph) * Math.PI * 2) : 0.75 + 0.25 * Math.sin((t * S.breatheHz + ph) * Math.PI * 2);
      if (!calm) bokeh(ctx, x, y, br * (0.92 + 0.08 * breathe), 0.2 * a * breathe, S.glowColor);
      glow(ctx, x, y, br * 0.9 * gk, 0.34 * ga * a * breathe, S.glowColor);
      glow(ctx, x, y, br * 0.35 * gk, 0.3 * ga * a * breathe, S.color);
      dot(ctx, x, y, r, a * 0.95, S.color);
    }
    ctx.restore();
  }

  // 달: 월령 → 형태 (북반구, 차는 달은 오른쪽이 밝음)
  function moon(ctx, x, y, r, age, alpha = 1, color = '#fff1dc') {
    if (alpha <= 0.01) return;
    const ph = age / M.MOON.synodic;
    const waxing = ph < 0.5;
    const c = Math.cos(2 * Math.PI * ph); // 1 삭, -1 망
    const illum = (1 - c) / 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, x, y, r * 4.2, 0.22 * alpha * (0.25 + illum), color);
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(x, y);
    if (!waxing) ctx.scale(-1, 1);
    ctx.fillStyle = rgba('#ffffff', 0.05 * alpha); // 지구조
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    const rx = Math.abs(c) * r;
    if (c > 0) ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, -Math.PI / 2, true);
    else ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, Math.PI * 1.5, false);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // flash: 요청이 몰려도 최소 간격(초당 3회 이하)을 지켜 순서대로 터뜨린다
  class FlashQueue {
    constructor() { this.reset(); }
    reset() { this.queue = []; this.active = []; this.lastFire = -1e9; this.time = 0; }
    push(fn, strength = 1) { this.queue.push({ fn, strength }); }
    get pending() { return this.queue.length; }
    update(dt) {
      this.time += dt;
      if (this.queue.length && this.time - this.lastFire >= M.FLASH.minIntervalSec) {
        const f = this.queue.shift();
        // fn 이 false 를 돌려주면 취소 (되감기로 없던 일이 된 메시지)
        if (!f.fn || f.fn() !== false) { this.lastFire = this.time; this.active.push({ t: 0, s: f.strength }); }
      }
      for (const a of this.active) a.t += dt;
      this.active = this.active.filter((a) => a.t < M.FLASH.attackSec + M.FLASH.decaySec * 4);
    }
    // 밝기 급상승 → 천천히 감쇠
    level() {
      let v = 0;
      for (const a of this.active) {
        const e = a.t < M.FLASH.attackSec ? a.t / M.FLASH.attackSec : Math.exp(-(a.t - M.FLASH.attackSec) / M.FLASH.decaySec);
        v += e * M.FLASH.peakAlpha * a.s;
      }
      return Math.min(v, M.FLASH.maxAlpha);
    }
  }

  // 블러 잔상(feedback): 이전 프레임을 감쇠시키며 카메라 이동만큼 밀어 둔다
  class Feedback {
    constructor() { this.a = document.createElement('canvas'); this.b = document.createElement('canvas'); }
    resize(W, H, DPR) {
      for (const c of [this.a, this.b]) { c.width = Math.ceil(W * DPR); c.height = Math.ceil(H * DPR); }
      this.W = W; this.H = H; this.DPR = DPR; this.clear();
    }
    clear() { for (const c of [this.a, this.b]) c.getContext('2d').clearRect(0, 0, c.width, c.height); }
    step(dx, decay) {
      const bx = this.b.getContext('2d');
      bx.setTransform(1, 0, 0, 1, 0, 0);
      bx.clearRect(0, 0, this.b.width, this.b.height);
      bx.globalAlpha = decay;
      bx.filter = 'blur(0.6px)';
      bx.drawImage(this.a, -dx * this.DPR, 0);
      bx.filter = 'none';
      bx.globalAlpha = 1;
      [this.a, this.b] = [this.b, this.a];
      const ax = this.a.getContext('2d');
      ax.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
      return ax;
    }
    drawTo(ctx) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.a, 0, 0, this.W, this.H);
      ctx.restore();
    }
  }

  // 글자 줄바꿈 (한글: 글자 단위, 가능하면 띄어쓰기에서)
  function wrap(ctx, text, maxW) {
    const lines = []; let line = '';
    for (const word of text.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width <= maxW) { line = test; continue; }
      if (line) lines.push(line);
      line = '';
      for (const ch of word) {
        if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; } else line += ch;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  }

  // 말풍선: 카카오톡 스타일. 상대(them) = 노랑 + 이름·시각, 나(me) = 흰색.
  // anchor(x,y)는 꼬리 끝. 반환: 이름까지 포함한 영역
  function bubble(ctx, x, y, str, alpha = 1, opts = {}) {
    if (alpha <= 0.01) return null;
    const B = M.BUBBLE, me = !!opts.me;
    const size = opts.size ?? 18, maxW = opts.maxW ?? 300;
    font(ctx, size, 500);
    const lines = wrap(ctx, str, maxW);
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 1.5;
    const lh = size * 1.38, h = lines.length * lh + size * 0.95;
    const bx = me ? x - w + 22 : x - 22, by = y - h - 9;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = 'lighter';
    glow(ctx, bx + w / 2, by + h / 2, w * 0.8, 0.1 * (opts.glow ?? 1), me ? '#ffffff' : '#ffe66b');
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowColor = 'rgba(6,8,30,0.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
    const ghost = !!opts.ghost; // 관람자의 답장: 비어 있는 점선 말풍선 (기록이 아님을 보이게)
    ctx.fillStyle = ghost ? 'rgba(255,255,255,0.12)' : me ? B.me : B.them;
    roundRect(ctx, bx, by, w, h, Math.min(size * 0.95, h / 2)); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (ghost) { ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]); }
    else { ctx.beginPath(); ctx.moveTo(x - 7, by + h - 1); ctx.lineTo(x, y); ctx.lineTo(x + 7, by + h - 1); ctx.closePath(); ctx.fill(); }
    font(ctx, size, 500);
    ctx.fillStyle = ghost ? '#ffffff' : me ? B.meText : B.themText;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    lines.forEach((l, i) => ctx.fillText(l, bx + size * 0.75, by + size * 0.48 + lh * (i + 0.5)));
    let top = by;
    if (opts.name) {
      text(ctx, opts.name, me ? bx + w - 4 : bx + 4, by - 9, { size: Math.round(size * 0.8), weight: 600, color: '#f6f1ec', alpha });
      top = by - size * 0.8 - 14;
    }
    if (opts.time) {
      text(ctx, opts.time, me ? bx - 8 : bx + w + 8, by + h - 3, { size: Math.round(size * 0.72), color: 'rgba(246,241,236,0.8)', align: me ? 'right' : 'left', alpha });
    }
    ctx.restore();
    return { x: bx, y: top, w, h: by + h - top };
  }

  // 툴팁: 어두운 상자 + 여러 줄
  // 조작 안내 표: { key, desc } 는 왼쪽 키 | 오른쪽 설명 두 칸, { text } 는 한 줄 전체 (제목·읽는 법)
  function helpTable(ctx, x, y, rows, W, H) {
    const pad = 18, ks = 13, ds = 13.5, gapC = 16, rowGap = 9;
    const maxDesc = Math.min(300, W - 80 - 150);
    let kw = 0;
    font(ctx, ks, 700); for (const r of rows) if (r.key) kw = Math.max(kw, ctx.measureText(r.key).width);
    kw = Math.min(kw + 16, 170);
    // 줄 높이 미리 계산
    let dw = 0;
    const lay = rows.map((r) => {
      if (r.key) {
        font(ctx, ds, 400); const ls = wrap(ctx, r.desc, maxDesc);
        for (const l of ls) dw = Math.max(dw, ctx.measureText(l).width);
        font(ctx, ks, 700); const kl = wrap(ctx, r.key, kw - 16);
        return { r, ls, kl, h: Math.max(ls.length * ds * 1.45, kl.length * ks * 1.45 + 8) + rowGap };
      }
      const sz = r.size ?? 12.5; font(ctx, sz, r.weight ?? 400);
      return { r, sz, h: 0 };
    });
    const w = Math.max(kw + gapC + dw, 260) + pad * 2;
    for (const L of lay) if (!L.r.key) { font(ctx, L.sz, L.r.weight ?? 400); L.ls = wrap(ctx, L.r.text, w - pad * 2); L.h = L.ls.length * L.sz * 1.5 + (L.r.gap ?? 6); }
    const h = lay.reduce((a, L) => a + L.h, 0) + pad * 2 - rowGap;
    let bx = x + 16, by = y - h - 12;
    if (bx + w > W - 8) bx = Math.max(8, x - w - 16);
    if (by < 8) by = 8;
    if (by + h > H - 8) by = H - h - 8;
    ctx.save();
    ctx.fillStyle = 'rgba(16,17,30,0.94)'; ctx.strokeStyle = 'rgba(242,242,242,0.16)';
    roundRect(ctx, bx, by, w, h, 14); ctx.fill(); ctx.stroke();
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    let cy = by + pad, prevKey = false;
    for (const L of lay) {
      const r = L.r;
      if (r.key) {
        // 키 칩
        const kh = L.kl.length * ks * 1.45 + 6;
        ctx.fillStyle = 'rgba(255,255,255,0.09)'; roundRect(ctx, bx + pad, cy - 3, kw, kh, 7); ctx.fill();
        font(ctx, ks, 700); ctx.fillStyle = '#fff6d8';
        L.kl.forEach((l, i) => ctx.fillText(l, bx + pad + 8, cy + i * ks * 1.45));
        font(ctx, ds, 400); ctx.fillStyle = M.COLORS.bright;
        L.ls.forEach((l, i) => ctx.fillText(l, bx + pad + kw + gapC, cy + i * ds * 1.45));
        prevKey = true;
      } else {
        if (prevKey && r.section) { ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.moveTo(bx + pad, cy - 2); ctx.lineTo(bx + w - pad, cy - 2); ctx.stroke(); cy += 8; }
        font(ctx, L.sz, r.weight ?? 400); ctx.fillStyle = r.color ?? M.COLORS.bright;
        L.ls.forEach((l, i) => ctx.fillText(l, bx + pad, cy + i * L.sz * 1.5));
        prevKey = false;
      }
      cy += L.h;
    }
    ctx.restore();
  }
  function tooltip(ctx, x, y, lines, W, H) {
    if (lines.some((l) => l.key)) return helpTable(ctx, x, y, lines, W, H);
    const pad = 16;
    const sizes = lines.map((l) => l.size ?? 13);
    let w = 0;
    lines.forEach((l, i) => { font(ctx, sizes[i], l.weight ?? 400); w = Math.max(w, Math.min(380, ctx.measureText(l.text).width)); });
    const wrapped = lines.map((l, i) => { font(ctx, sizes[i], l.weight ?? 400); return wrap(ctx, l.text, 380); });
    const h = wrapped.reduce((s, ls, i) => s + ls.length * sizes[i] * 1.45, 0) + pad * 2 - 4;
    w += pad * 2;
    let bx = x + 16, by = y - h - 12;
    if (bx + w > W - 8) bx = x - w - 16;
    if (by < 8) by = y + 16;
    if (by + h > H - 8) by = H - h - 8;
    ctx.save();
    ctx.fillStyle = 'rgba(18,18,22,0.92)'; ctx.strokeStyle = 'rgba(242,242,242,0.18)';
    roundRect(ctx, bx, by, w, h, 10); ctx.fill(); ctx.stroke();
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    let cy = by + pad;
    wrapped.forEach((ls, i) => {
      font(ctx, sizes[i], lines[i].weight ?? 400);
      ctx.fillStyle = lines[i].color ?? M.COLORS.bright;
      for (const l of ls) { ctx.fillText(l, bx + pad, cy); cy += sizes[i] * 1.45; }
    });
    ctx.restore();
  }

  function text(ctx, s, x, y, o = {}) {
    font(ctx, o.size ?? 14, o.weight ?? 400, o.title);
    ctx.fillStyle = o.color ?? M.COLORS.sub;
    ctx.textAlign = o.align ?? 'left';
    ctx.textBaseline = o.baseline ?? 'alphabetic';
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.shadowColor = o.shadowColor ?? 'rgba(8,10,36,0.45)'; ctx.shadowBlur = o.shadow ?? 6;
    ctx.fillText(s, x, y);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }

  function dashedLine(ctx, x1, y1, x2, y2, color, width = 1, dash = [4, 5]) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore();
  }

  // ---------- 물음표 아이콘: 호버하면 조작 안내 툴팁 (세 화면 공용, 왼쪽 아래)
  function helpPos(W, H) { return { x: 52, y: H - 40, r: 15 }; }
  function helpHit(W, H, x, y) { const h = helpPos(W, H); return Math.hypot(x - h.x, y - h.y) <= h.r + 6; }
  function helpIcon(ctx, W, H, on, lines) {
    const { x, y, r } = helpPos(W, H);
    ctx.save();
    if (on) { ctx.globalCompositeOperation = 'lighter'; glow(ctx, x, y, r * 2.6, 0.35, '#ffc4d2'); ctx.globalCompositeOperation = 'source-over'; }
    ctx.fillStyle = on ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.1)';
    ctx.strokeStyle = on ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
    text(ctx, '?', x, y + 6, { size: 17, weight: 700, color: M.COLORS.bright, align: 'center', shadow: 0 });
    if (on) tooltip(ctx, x - 16, y - 6, lines, W, H);
  }

  // ---------- 주인공: 옆에서 본 걷는 사람 (하룻밤·인트로 공용)
  // 가로등: 그림이 불러와진 뒤에만 그린다 (불러오기 전 한두 프레임은 비워 둔다)
  function streetLamp(ctx, x, gy, h, dark) {
    if (window.Near && Near.lamp) spriteLamp(ctx, x, gy, h, dark);
  }

  // 가로등 그림 (assets/02_background/near/prop-streetlamp.png): x = 기둥 밑동, h = 전체 높이
  // 켜진 모습은 그림이 아니라 코드: 발광면을 밝히고, 흐린 빛(번짐 여러 겹) · 아래로 퍼지는 원뿔 · 바닥에 고이는 빛
  function spriteLamp(ctx, x, gy, h, dark) {
    const L = Near.lamp, P = M.PALETTE, d = clamp(dark), s = h / L.h;
    const x0 = x - L.pole * s, y0 = gy - h;
    ctx.save();
    ctx.drawImage(L.img, x0, y0, L.w * s, h);
    if (d > 0.01) { ctx.globalAlpha = d; ctx.drawImage(L.night, x0, y0, L.w * s, h); ctx.globalAlpha = 1; }
    if (d > 0.02) {
      const lx = x0 + L.light[0] * s, ly = y0 + L.light[1] * s, lw = L.lensW * s;
      ctx.globalCompositeOperation = 'lighter';
      // 발광면: 흐린 타원 (번짐)
      ctx.save(); ctx.filter = `blur(${Math.max(1, lw * 0.18).toFixed(1)}px)`;
      ctx.fillStyle = rgba('#fff3dc', 0.95 * d); ctx.beginPath(); ctx.ellipse(lx, ly - lw * 0.08, lw * 0.55, lw * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // 아래로 퍼지는 빛
      const spread = h * 0.3, cone = ctx.createLinearGradient(0, ly, 0, gy);
      cone.addColorStop(0, rgba(P.lamp, 0.22 * d)); cone.addColorStop(1, rgba(P.lamp, 0));
      ctx.save(); ctx.filter = `blur(${Math.max(2, h * 0.012).toFixed(1)}px)`;
      ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(lx - lw * 0.45, ly); ctx.lineTo(lx + lw * 0.45, ly); ctx.lineTo(lx + spread, gy); ctx.lineTo(lx - spread, gy); ctx.closePath(); ctx.fill();
      ctx.restore();
      glow(ctx, lx, ly, h * 0.3, 0.45 * d, P.lamp);
      glow(ctx, lx, ly, h * 0.08, 0.8 * d, '#fff6e6');
      ctx.save(); ctx.translate(lx, gy + h * 0.02); ctx.scale(1, 0.18); glow(ctx, 0, 0, h * 0.5, 0.45 * d, P.lampPool); ctx.restore();
    }
    ctx.restore();
  }

  // 인물 뒤 흐림: 캐릭터 뒤 배경을 작은 캔버스로 떠서 흐리고 살짝 어둡게 한 뒤, 가장자리가 사라지는 타원으로 다시 얹는다
  // (얕은 초점처럼 인물만 또렷해진다) 값은 mapping.js ASSETS.walk.backdrop
  const bdCv = document.createElement('canvas'), bdCtx = bdCv.getContext('2d');
  function figureBackdrop(ctx, sx, gy, h) {
    const B = M.ASSETS.walk.backdrop; if (!B || B.alpha <= 0) return;
    const w = h * B.width, hh = h * B.height, x0 = sx - w / 2, y0 = gy - hh * 0.88;
    const T = ctx.getTransform(), dx = T.a * x0 + T.e, dy = T.d * y0 + T.f, dw = T.a * w, dh = T.d * hh;
    const res = 0.5, ow = Math.max(2, Math.ceil(dw * res)), oh = Math.max(2, Math.ceil(dh * res));
    if (bdCv.width !== ow || bdCv.height !== oh) { bdCv.width = ow; bdCv.height = oh; }
    const o = bdCtx;
    o.setTransform(1, 0, 0, 1, 0, 0); o.globalCompositeOperation = 'copy';
    o.filter = `blur(${(B.blur * T.a * res).toFixed(1)}px) brightness(${B.dim}) saturate(${B.saturate})`;
    o.drawImage(ctx.canvas, dx, dy, dw, dh, 0, 0, ow, oh);
    o.filter = 'none';
    // 가운데는 진하고 가장자리로 갈수록 사라지는 타원
    o.globalCompositeOperation = 'destination-in';
    o.setTransform(ow / 2, 0, 0, oh / 2, ow / 2, oh / 2);
    const g = o.createRadialGradient(0, 0.1, 0, 0, 0.1, 1);
    g.addColorStop(0, `rgba(0,0,0,${B.alpha})`); g.addColorStop(0.55, `rgba(0,0,0,${B.alpha * 0.75})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    o.fillStyle = g; o.fillRect(-1, -1, 2, 2);
    o.setTransform(1, 0, 0, 1, 0, 0); o.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bdCv, x0, y0, w, hh);
    // 인물 뒤 은은한 빛 무리 (몽글하게 떠 보이도록)
    if (B.halo > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.translate(sx, gy - h * 0.5); ctx.scale(0.62, 1); glow(ctx, 0, 0, h * 0.62, B.halo, '#e8dcff'); }
    ctx.restore();
  }

  // 휴대폰 위치 (발끝 기준). 일러스트가 있으면 그 기준점, 없으면 코드 캐릭터의 손
  function figurePhone(h) {
    if (!window.Assets || !Assets.walk) return { x: h * 0.12, y: h * 0.54 };
    const A = M.ASSETS.walk;
    return { x: (A.phone[0] - A.foot[0]) / A.height * h, y: (A.foot[1] - A.phone[1]) / A.height * h };
  }

  // 일러스트 캐릭터: phase 2 = 두 걸음 = 프레임 한 바퀴 (되감기면 phase 가 줄어 거꾸로 재생)
  const tintCv = document.createElement('canvas'), tintCtx = tintCv.getContext('2d');
  function spriteFigure(ctx, sx, gy, h, phase, o) {
    const A = M.ASSETS.walk, ims = Assets.walk;
    const k = h / A.height, n = ims.length;
    const i = ((Math.floor(phase / 2 * n) % n) + n) % n;
    const dw = A.canvas[0] * k, dh = A.canvas[1] * k, dx = sx - A.foot[0] * k, dy = gy - A.foot[1] * k;
    // 발밑 그림자 (그림에는 넣지 않고 코드가 그린다)
    ctx.save(); ctx.translate(sx, gy); ctx.scale(1, 0.16);
    const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.24);
    sh.addColorStop(0, `rgba(6,8,28,${A.shadow})`); sh.addColorStop(1, 'rgba(6,8,28,0)');
    ctx.fillStyle = sh; ctx.fillRect(-h * 0.24, -h * 0.24, h * 0.48, h * 0.48); ctx.restore();
    const tint = A.nightTint * (o.dark || 0);
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (tint > 0.01) {
      // 작은 캔버스에서 남색을 캐릭터 모양 안에만 덧칠한 뒤 얹는다
      const s = ctx.getTransform().a || 1, w = Math.ceil(dw * s), hh = Math.ceil(dh * s);
      if (tintCv.width !== w || tintCv.height !== hh) { tintCv.width = w; tintCv.height = hh; }
      tintCtx.globalCompositeOperation = 'copy'; tintCtx.imageSmoothingQuality = 'high';
      tintCtx.drawImage(ims[i], 0, 0, w, hh);
      tintCtx.globalCompositeOperation = 'source-atop';
      tintCtx.fillStyle = `rgba(16,20,64,${tint})`; tintCtx.fillRect(0, 0, w, hh);
      ctx.drawImage(tintCv, dx, dy, dw, dh);
    } else ctx.drawImage(ims[i], dx, dy, dw, dh);
    ctx.restore();
    // 휴대폰 화면 빛 (그림 위에 더한다)
    const p = figurePhone(h), phx = sx + p.x, phy = gy - p.y;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(ctx, phx, phy, h * (0.22 + 0.5 * (o.phoneGlow || 0)), 0.12 + 0.6 * Math.max(o.phoneGlow || 0, o.pulse || 0), o.phoneColor || '#ffffff');
    ctx.restore();
    return { headY: gy - h, phx, phy };
  }

  function figure(ctx, sx, gy, h, phase, o = {}) {
    if (o.backdrop !== false) figureBackdrop(ctx, sx, gy, h);
    if (window.Assets && Assets.walk) return spriteFigure(ctx, sx, gy, h, phase, o);
    const F = M.PALETTE.figure;
    const bob = Math.abs(Math.sin(phase * Math.PI)) * h * 0.015;
    const hip = gy - h * 0.34 - bob;
    const sw = Math.sin(phase * Math.PI) * 0.38;
    ctx.save();
    ctx.lineCap = 'round'; ctx.strokeStyle = F.coat; ctx.lineWidth = h * 0.04;
    for (const s of [sw, -sw]) {
      ctx.beginPath(); ctx.moveTo(sx, hip); ctx.lineTo(sx + Math.sin(s) * h * 0.34, hip + Math.cos(s) * h * 0.34); ctx.stroke();
    }
    ctx.fillStyle = F.bag;
    roundRect(ctx, sx - h * 0.17, hip - h * 0.4, h * 0.1, h * 0.26, h * 0.04); ctx.fill();
    const coat = ctx.createLinearGradient(0, hip - h * 0.43, 0, hip + h * 0.04);
    coat.addColorStop(0, F.coat); coat.addColorStop(1, '#f6d9d6');
    ctx.fillStyle = coat;
    roundRect(ctx, sx - h * 0.095, hip - h * 0.43, h * 0.19, h * 0.47, h * 0.09); ctx.fill();
    const hy = hip - h * 0.55;
    dot(ctx, sx, hy, h * 0.1, 1, '#f7e3d6');
    ctx.fillStyle = F.hair;
    ctx.beginPath(); ctx.arc(sx, hy, h * 0.105, Math.PI * 0.95, Math.PI * 1.95); ctx.closePath(); ctx.fill();
    const phx = sx + h * 0.12, phy = hip - h * 0.2;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(ctx, phx, phy, h * (0.3 + 0.5 * (o.phoneGlow || 0)), 0.2 + 0.6 * Math.max(o.phoneGlow || 0, o.pulse || 0), o.phoneColor || '#ffffff');
    ctx.restore();
    ctx.fillStyle = '#ffffff'; roundRect(ctx, phx - h * 0.025, phy - h * 0.04, h * 0.05, h * 0.08, h * 0.012); ctx.fill();
    ctx.restore();
    return { headY: hy - h * 0.12, phx, phy };
  }

  // ---------- 무드: 그라디언트·그레인·비네팅·금빛 반짝임
  // dark(0 낮 → 1 밤), deep(밤이 깊어짐 0→1) → 하늘 세 지점 색 {top, mid, hor}
  function skyAt(dark, deep = 0) {
    const P = M.PALETTE.sky;
    const [a, b, k] = dark < 0.45 ? [P.day, P.dusk, dark / 0.45] : [P.dusk, P.night, (dark - 0.45) / 0.55];
    const c = {};
    for (const key of ['top', 'mid', 'hor']) c[key] = mix(mix(a[key], b[key], smooth(k)), P.deep[key], clamp(deep));
    return c;
  }
  // 두 색 쌍([위, 아래])을 dark 로 섞어 세로 그라디언트
  function vgrad(ctx, y0, y1, dayPair, nightPair, dark) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, mix(dayPair[0], nightPair[0], dark));
    g.addColorStop(1, mix(dayPair[1], nightPair[1], dark));
    return g;
  }
  let speckPts = null;
  function speckles(ctx, x0, y0, w, h, t, alpha, color = M.PALETTE.speckle, offsetX = 0) {
    if (alpha <= 0.01) return;
    if (!speckPts) { const r = rng('speckle'); speckPts = Array.from({ length: 420 }, () => ({ x: r(), y: r(), s: 0.5 + r() * 1.1, ph: r() * 10 })); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const p of speckPts) {
      const x = x0 + ((((p.x * w) - offsetX) % w) + w) % w, y = y0 + p.y * h;
      const a = alpha * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.7 + p.ph)));
      ctx.fillStyle = rgba(color, a); ctx.fillRect(x, y, p.s, p.s);
    }
    ctx.restore();
  }

  window.Glow = { clamp, lerp, ease, smooth, mix, rgba, rng, font, glow, bokeh, dot, messageStar, lenNorm, moon, figure, figurePhone, streetLamp, helpIcon, helpHit, skyAt, vgrad, speckles, FlashQueue, Feedback, wrap, roundRect, bubble, tooltip, text, dashedLine };
})();
