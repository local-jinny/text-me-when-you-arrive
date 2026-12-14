/* =========================================================
 * 스토리 화면 — 화면과 화면 사이에 끼는 짧은 장면
 *   prologue : 인트로 → 모두의 하늘. 휴대폰 잠금화면에 "도착하면 연락해" 알림.
 *              아무 키나 누르면 정해진 답장이 한 글자씩 타이핑된다.
 *   opening  : 모두의 하늘 → 하룻밤. 그 밤의 날짜·일몰·메시지 수를 미리 보여 준다.
 *   recap    : 하룻밤 → 그 밤의 기록을 일기처럼 정리한 뒤 고른다: 다른 밤도 걷기(모두의 하늘) / 동지로 가기(엔딩)
 *   ending   : 20번의 밤을 다 걸으면. 동지, 이번에는 내가 먼저 "도착했어요"를 보낸다 → decide
 *   decide   : 내 별을 모두의 하늘에 보낼지 고른다 → 모두의 별(보내기 / 바라보기)
 *   farewell : 모든 선택 뒤 짧은 응원과 크레딧 → 처음으로 (다음 관람자를 위해 걸은 밤을 비운다)
 * 화자는 -니다/-요체. 문장 속 숫자는 모두 데이터에서 계산한다.
 * 조작: 아무 키·클릭 = 다음 (타이핑 중이면 문장 끝까지) · Esc = 모두의 하늘로
 * ========================================================= */
(function () {
  const M = window.MAPPING, C = M.COLORS, G = window.Glow, T = M.TYPE, ST = M.STORY;
  const S = {};
  let D, N, W = 0, H = 0, kind, t, narr, phase, phaseT;
  // 프롤로그 전용
  let stages, ends, typedIdx, shown, sentT, rise, oldNarr;
  // 휴대폰 대화 설정 (프롤로그·엔딩이 같이 쓴다)
  let replyText, phoneDay, clock, endStars, notified = false;

  // ---------- 숫자 → 문장
  const hm = (h) => { const m = Math.round(h * 60); return [Math.floor(m / 60), m % 60]; };
  const korTime = (h) => { const [a, b] = hm(h); return b ? `${a}시 ${b}분` : `${a}시`; };
  const korDur = (min) => { min = Math.abs(Math.round(min)); const a = Math.floor(min / 60), b = min % 60; return a ? (b ? `${a}시간 ${b}분` : `${a}시간`) : `${b}분`; };
  const korDate = (k) => { const { m, d } = Data.ymd(k); return `${m}월 ${d}일 ${Data.WD[Data.weekday(k)]}요일`; };
  const korMD = (k) => { const { m, d } = Data.ymd(k); return `${m}월 ${d}일`; };
  const chars = (s) => [...s];

  // ---------- 타이핑되는 내레이션
  // push 한 문장은 차례로 한 글자씩 나타난다. skip(): 타이핑 중이면 끝까지, 아니면 다음 문장.
  function Narr(delay = 0) { this.lines = []; this.queue = []; this.cur = null; this.wait = -delay; }
  Narr.prototype.push = function (s, o = {}) { this.queue.push({ s, o, n: 0, len: chars(s).length }); return this; };
  Narr.prototype.typing = function () { return this.cur && this.cur.n < this.cur.len; };
  Narr.prototype.idle = function () { return !this.typing() && !this.queue.length; };
  Narr.prototype.next = function () { this.cur = this.queue.shift(); this.lines.push(this.cur); this.wait = 0; };
  Narr.prototype.update = function (dt) {
    if (this.typing()) { const b = Math.floor(this.cur.n); this.cur.n += dt * ST.cps; if (Math.floor(this.cur.n) !== b) Sound.narrate(); return; }
    this.wait += dt;
    const gap = this.cur ? (this.cur.o.gap ?? ST.gap) : 0;
    if (this.queue.length && this.wait >= gap) this.next();
  };
  Narr.prototype.skip = function () {
    if (this.typing()) { this.cur.n = this.cur.len; return true; }
    if (this.queue.length) { this.next(); return true; }
    return false;
  };
  // 다 나왔을 때의 전체 높이 (아직 안 나온 문장 포함): 글 블록을 세로 가운데에 놓을 때 쓴다
  // 한 문장 = 한 줄: 넓이가 모자라면 글자를 조금(최대 fitMin 배까지) 줄여서 한 줄에 넣는다. 그래도 넘치면(휴대폰) 그때만 줄바꿈
  function fitSize(ctx, s, sz, wt, maxW, o) {
    if (o.oneLine === false) return sz;
    G.font(ctx, sz, wt);
    const w = ctx.measureText(s).width;
    return w <= maxW ? sz : Math.max(sz * (o.fitMin ?? 0.78), sz * maxW / w);
  }
  // 문장마다 크기가 달라 보이지 않게: 가장 긴 문장에 맞춘 크기 하나를 모든 문장에 쓴다
  Narr.prototype.fit = function (ctx, maxW, o) {
    const size = o.size ?? 26;
    if (o.oneLine === false) return size;
    return Math.min(size, ...[...this.lines, ...this.queue].map((l) => fitSize(ctx, l.s, l.o.size ?? size, l.o.weight ?? 500, maxW, o) * size / (l.o.size ?? size)));
  };
  Narr.prototype.height = function (ctx, maxW, o = {}) {
    const size = this.fit(ctx, maxW, o), gapY = o.gapY ?? size * 0.7;
    let h = 0;
    for (const l of [...this.lines, ...this.queue]) { const sz = l.o.size ? l.o.size * size / (o.size ?? 26) : size; G.font(ctx, sz, l.o.weight ?? 500); h += G.wrap(ctx, l.s, maxW).length * sz * 1.5 + gapY - sz * 0.5; }
    return h;
  };
  // 왼쪽 정렬로 쌓는다. 지난 문장은 흐리게. 반환: 마지막 줄 아래 y
  Narr.prototype.draw = function (ctx, x, y, maxW, o = {}) {
    const size = this.fit(ctx, maxW, o), gapY = o.gapY ?? size * 0.7;
    const L = o.last ? this.lines.slice(-o.last) : this.lines; // 좁은 화면: 최근 몇 문장만
    L.forEach((l, i) => {
      const last = i === L.length - 1;
      const wt = l.o.weight ?? 500, sz = l.o.size ? l.o.size * size / (o.size ?? 26) : size;
      G.font(ctx, sz, wt);
      const full = G.wrap(ctx, l.s, maxW); // 줄바꿈은 완성된 문장 기준으로 고정 (타이핑 중에 글자가 튀지 않게)
      let left = Math.floor(l.n), cur = null;
      for (const line of full) {
        const cs = chars(line);
        const part = cs.slice(0, Math.max(0, left)).join('');
        if (left > 0) cur = { part, y, lx: o.center ? x - ctx.measureText(line).width / 2 : x };
        left -= cs.length + 1;
        const lx = o.center ? x - ctx.measureText(line).width / 2 : x; // center: 줄마다 가운데 (타이핑 중에도 자리가 고정)
        if (part) G.text(ctx, part, lx, y, { size: sz, weight: wt, color: l.o.color ?? C.bright, alpha: (last || o.keepBright ? 1 : 0.5) * (o.fade ?? 1), shadow: 10 });
        y += sz * 1.5;
      }
      if (last && this.typing() && Math.floor(t * 2.4) % 2 === 0) {
        G.font(ctx, sz, wt);
        const cx = (cur ? cur.lx : x) + (cur ? ctx.measureText(cur.part).width + 4 : 0), cy = cur ? cur.y : y - sz * 1.5 * full.length;
        ctx.fillStyle = 'rgba(255,196,210,0.9)'; ctx.fillRect(cx, cy - sz * 0.82, 2, sz * 0.98);
      }
      y += gapY - sz * 0.5;
    });
    return y;
  };

  // ---------- 공통 그림
  function skyFill(ctx, sky) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, sky.top); g.addColorStop(0.62, sky.mid); g.addColorStop(1, sky.hor);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function hint(ctx, s, on = true) {
    if (!on) return;
    const a = 0.5 + 0.35 * Math.sin(t * 2.4);
    G.text(ctx, s, W / 2, H - 54, { size: T.body, weight: 600, color: C.bright, align: 'center', alpha: a });
  }
  const eyebrow = (ctx, s, x, y, a = 1) => {
    G.font(ctx, T.caption, 700, true);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0.08em';
    ctx.fillStyle = '#ffc4d2'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = a;
    ctx.fillText(s, x, y); ctx.globalAlpha = 1;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };

  S.resize = (w, h) => { W = w; H = h; };

  S.enter = (opts = {}) => {
    D = App.data; W = App.W; H = App.H;
    kind = opts.kind || 'prologue';
    t = 0; phase = 'narr'; phaseT = 0;
    N = opts.key ? D.nightMap[opts.key] : null;
    if (kind === 'prologue') enterPrologue();
    else if (kind === 'ending') enterEnding();
    else if (kind === 'opening') enterOpening();
    else if (kind === 'decide') enterDecide();
    else if (kind === 'farewell') enterFarewell(opts);
    else enterRecap(opts);
  };

  S.update = (dt) => {
    t += dt; phaseT += dt;
    narr.update(dt);
    if (kind === 'prologue' || kind === 'ending') updatePrologue(dt);
  };

  S.draw = (ctx) => {
    if (kind === 'prologue') drawPrologue(ctx);
    else if (kind === 'ending') drawEnding(ctx);
    else if (kind === 'opening') drawOpening(ctx);
    else if (kind === 'decide') drawDecide(ctx);
    else if (kind === 'farewell') drawFarewell(ctx);
    else drawRecap(ctx);
  };

  // =========================================================
  // 프롤로그: 휴대폰 잠금화면 → 알림 → 답장 타이핑 → 별
  // =========================================================
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  // 한글을 자모가 조립되는 순서대로 펼친다: 도 → ㄷ, 도 / 착 → ㅊ, 차, 착
  function stagesOf(str) {
    const out = [], endIdx = []; let pre = '';
    for (const ch of str) {
      const c = ch.charCodeAt(0) - 0xac00;
      if (c >= 0 && c < 11172) {
        const cho = Math.floor(c / 588), jung = Math.floor((c % 588) / 28), jong = c % 28;
        out.push(pre + CHO[cho]);
        out.push(pre + String.fromCharCode(0xac00 + cho * 588 + jung * 28));
        if (jong) out.push(pre + ch);
      } else out.push(pre + ch);
      pre += ch; endIdx.push(out.length);
    }
    return { out, endIdx };
  }

  // 데이터의 마지막 기록일 (숫자는 이 날까지로만 말한다. 동지는 엔딩의 상징으로만)
  const lastDay = () => D.days[D.dayIndex[D.nights.map((n) => n.night).sort().at(-1)]];
  function enterPrologue() {
    const d0 = D.days[0], d1 = lastDay();
    const shorter = Math.round((d0.sunset - d1.sunset) * 60);
    const short = D.messages.filter((m) => m.length <= 15).length;
    narr = new Narr(1.8)
      .push(`9월, 늦여름. 수원시의 해는 아직 느긋하게 지고 있습니다.`)
      .push(`겨울이 가까워질수록 해는 조금씩, 하지만 분명하게 일찍 저물어요.`)
      .push(`그 사이, 집으로 돌아가는 길마다 가족의 메시지가 도착하네요.`)
      .push(`대부분 아주 짧은 안부였어요.`)
      .push('오늘은 그 말에 먼저 답장을 보내 볼까요?', { gap: 1.2 });
    setupPhone(ST.reply, d0);
  }
  function setupPhone(text, day) {
    replyText = text; phoneDay = day.key; clock = Data.fmtHour(day.sunset + 0.42);
    const st = stagesOf(text);
    stages = st.out; ends = st.endIdx; typedIdx = 0; shown = 0; sentT = null; rise = null; oldNarr = null; notified = false;
  }

  function updatePrologue(dt) {
    if (kind === 'prologue' && !notified && t >= 1.0) { notified = true; Sound.vibrate(); setTimeout(() => Sound.message({ sender: 'mom', length: 8 }), 380); }
    if (phase === 'narr' && narr.idle() && narr.wait > 1.2) { phase = 'chat'; phaseT = 0; }
    if (phase === 'chat' && phaseT > 0.8) { phase = 'compose'; phaseT = 0; }
    // 화면에 보이는 자모 단계가 목표까지 빠르게 따라간다 (한 글자 ≈ 0.1초)
    const target = typedIdx ? ends[typedIdx - 1] : 0;
    if (shown < target) shown = Math.min(target, shown + dt * 32);
    if (phase === 'sent') {
      sentT += dt;
      if (sentT > 0.9 && !rise) { rise = { t: 0 }; Sound.rise(2.2); }
      if (rise) { const b = rise.t; rise.t += dt; if (b < 2.2 && rise.t >= 2.2) Sound.land(kind === 'ending' ? 'ending' : 'small'); }
    }
  }

  function typeNext() {
    const chs = chars(replyText);
    if (typedIdx >= chs.length) return false;
    typedIdx++;
    while (typedIdx < chs.length && chs[typedIdx] === ' ') typedIdx++; // 띄어쓰기는 함께
    Sound.type(typedIdx);
    return true;
  }

  function prologueKey() {
    if (phase === 'narr') { if (!narr.skip()) { phase = 'chat'; phaseT = 0; } return; }
    if (phase === 'chat') { phase = 'compose'; phaseT = 0; return; }
    if (phase === 'compose') {
      if (!typeNext() && shown >= stages.length) {
        phase = 'sent'; phaseT = 0; sentT = 0;
        Sound.send();
        // 앞의 내레이션은 흐려지고, 새 문장 두 줄만 남는다
        oldNarr = narr;
        if (kind === 'ending') {
          narr = new Narr(2.2).push('마지막 별은 내가 보낸 별입니다.').push('오늘 밤도, 무사히 도착했습니다.', { color: '#ffd6e0' });
        } else {
          App.state.replyText = replyText;
          narr = new Narr(1.6).push('보낸 답장은 별이 되어 하늘로 올라갑니다.').push('이제 첫 번째 밤으로 걸어가 볼까요?');
        }
      }
      return;
    }
    if (phase === 'sent') {
      if (narr.skip()) return;
      if (narr.lines.length >= 2 && narr.idle()) {
        if (kind === 'ending') App.go('story', { kind: 'decide' });
        else App.go('sky', { tutorial: true }); // 프롤로그 → 모두의 하늘: 처음 안내
      }
    }
  }

  function phoneGeom() {
    if (W < 600) { // 휴대폰 화면: 글은 위, 휴대폰은 아래로 작게
      const ph = Math.min(H * 0.56, 500), pw = ph * 0.49, cx = W / 2, cy = H - ph / 2 - 72;
      return { ph, pw, x: cx - pw / 2, y: cy - ph / 2, cx, cy };
    }
    const ph = Math.min(H * 0.74, 680), pw = ph * 0.49;
    const cx = W > 980 ? W * 0.7 : W / 2, cy = H * 0.5;
    return { ph, pw, x: cx - pw / 2, y: cy - ph / 2, cx, cy };
  }

  function drawPrologue(ctx) {
    const sky = G.skyAt(1, 0.55);
    skyFill(ctx, sky);
    G.speckles(ctx, 0, 0, W, H * 0.7, t, 0.25);
    const P = phoneGeom();
    const appear = G.ease((t - 0.2) / 1.2);

    // 휴대폰 뒤의 빛
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const notifK = G.ease((t - 1.0) / 0.6);
    const pulse = notifK * Math.exp(-Math.max(0, t - 1.0) * 1.4);
    G.glow(ctx, P.cx, P.cy, P.ph * 0.9, 0.12 * appear + 0.35 * pulse, '#ff9cb8');
    if (rise) G.glow(ctx, P.cx, P.cy, P.ph, 0.25 * Math.exp(-rise.t * 1.5), '#ffffff');
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = appear;
    ctx.translate(0, (1 - appear) * 40);
    drawPhone(ctx, P, clock, notifK);
    ctx.restore();

    // 답장이 별이 되어 올라간다
    if (rise) {
      const k = G.ease(rise.t / 2.2);
      const sx = P.x + P.pw * 0.78, sy0 = P.y + P.ph * 0.56;
      const y = G.lerp(sy0, H * 0.1, k), x = sx + Math.sin(rise.t * 1.3) * 18 * k;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      G.glow(ctx, x, y, 70, 0.55, '#fff4d6');
      G.glow(ctx, x, y, 22, 0.9, '#ffffff');
      G.dot(ctx, x, y, 5, 1, '#ffffff');
      for (let i = 1; i < 14; i++) G.dot(ctx, x - Math.sin((rise.t - i * 0.04) * 1.3) * 18 * k * 0.2, y + i * 9 * k, 2.2 - i * 0.14, 0.4 * (1 - i / 14), '#ffe9c4');
      ctx.restore();
    }

    // 내레이션 (왼쪽)
    const nx = W > 980 ? Math.max(96, W * 0.13) : 36;
    const maxW = W > 980 ? P.x - nx - 56 : W - 72; // 휴대폰 왼쪽까지 (한 문장 한 줄)
    const ny = W > 980 ? H * 0.3 : W < 600 ? 64 : H * 0.1;
    if (W > 980) eyebrow(ctx, 'PROLOGUE', nx, ny - 46, G.clamp((t - 1.4) / 0.6));
    const ns = W < 600 ? 20 : 26;
    if (oldNarr && phaseT < 0.8) oldNarr.draw(ctx, nx, ny, maxW, { size: ns, fade: 1 - G.smooth(phaseT / 0.8), last: W < 600 ? 3 : 0 });
    narr.draw(ctx, nx, ny, maxW, { size: ns, last: W < 600 ? 3 : 0 });

    if (phase === 'compose') {
      const done = shown >= stages.length;
      hint(ctx, done ? '키를 한 번 더 누르면 답장을 보냅니다' : '키보드의 아무 키나 눌러 답장을 써 보세요');
    } else if (phase === 'narr' && narr.idle() === false && t > 3) {
      hint(ctx, '아무 키나 누르면 다음으로', true);
    } else if (phase === 'sent' && narr.lines.length >= 2 && narr.idle()) {
      hint(ctx, '아무 키나 누르면 하늘 지도로');
    }
  }

  function drawPhone(ctx, P, clock, notifK) {
    const { x, y, pw, ph } = P, r = pw * 0.15;
    // 몸체
    ctx.save();
    ctx.shadowColor = 'rgba(4,5,20,0.6)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20;
    ctx.fillStyle = '#0a0c20'; G.roundRect(ctx, x - 7, y - 7, pw + 14, ph + 14, r + 7); ctx.fill();
    ctx.restore();
    ctx.save();
    G.roundRect(ctx, x, y, pw, ph, r); ctx.clip();

    const chatK = kind === 'ending' ? 1 : phase === 'narr' ? 0 : phase === 'chat' ? G.smooth(phaseT / 0.7) : 1;
    // 잠금화면 배경: 해질녘 하늘
    const sk = G.skyAt(0.62, 0.1);
    const g = ctx.createLinearGradient(0, y, 0, y + ph);
    g.addColorStop(0, sk.top); g.addColorStop(0.6, sk.mid); g.addColorStop(1, sk.hor);
    ctx.fillStyle = g; ctx.fillRect(x, y, pw, ph);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    G.glow(ctx, x + pw * 0.5, y + ph * 1.02, pw * 0.9, 0.35, '#ffb3c6');
    ctx.restore();

    if (chatK < 1) {
      ctx.save(); ctx.globalAlpha = 1 - chatK;
      G.text(ctx, korDate(phoneDay), x + pw / 2, y + ph * 0.15, { size: Math.round(pw * 0.055), weight: 600, color: 'rgba(255,255,255,0.9)', align: 'center', alpha: 1 - chatK });
      G.text(ctx, clock, x + pw / 2, y + ph * 0.3, { size: Math.round(pw * 0.25), weight: 700, color: '#ffffff', align: 'center', alpha: 1 - chatK, shadow: 18 });
      // 알림
      if (notifK > 0) {
        const nx = x + pw * 0.05, nw = pw * 0.9, nh = pw * 0.24;
        const ny = y + ph * 0.38 - (1 - notifK) * 30;
        ctx.globalAlpha = (1 - chatK) * notifK;
        ctx.fillStyle = 'rgba(245,242,250,0.82)';
        G.roundRect(ctx, nx, ny, nw, nh, pw * 0.06); ctx.fill();
        const is = nh * 0.46, ix = nx + nh * 0.27, iy = ny + (nh - is) / 2;
        ctx.fillStyle = M.BUBBLE.them; G.roundRect(ctx, ix, iy, is, is, is * 0.24); ctx.fill();
        ctx.fillStyle = '#3a2a12';
        ctx.beginPath(); ctx.ellipse(ix + is / 2, iy + is * 0.47, is * 0.3, is * 0.23, 0, 0, Math.PI * 2); ctx.fill();
        const tx = ix + is + nh * 0.22;
        const fs = Math.round(pw * 0.05);
        G.text(ctx, ST.sender, tx, ny + nh * 0.42, { size: fs, weight: 700, color: '#191919', shadow: 0, alpha: ctx.globalAlpha });
        G.text(ctx, '지금', nx + nw - nh * 0.22, ny + nh * 0.42, { size: Math.round(fs * 0.85), color: 'rgba(25,25,25,0.55)', align: 'right', shadow: 0, alpha: ctx.globalAlpha });
        G.text(ctx, ST.prompt, tx, ny + nh * 0.75, { size: fs, weight: 500, color: '#191919', shadow: 0, alpha: ctx.globalAlpha });
      }
      ctx.restore();
    }

    if (chatK > 0) {
      ctx.save(); ctx.globalAlpha = chatK;
      // 대화방: 어둑한 파랑
      const cg = ctx.createLinearGradient(0, y, 0, y + ph);
      cg.addColorStop(0, '#3b4f93'); cg.addColorStop(1, '#5d6fae');
      ctx.fillStyle = cg; ctx.fillRect(x, y, pw, ph);
      ctx.fillStyle = 'rgba(8,10,36,0.25)'; ctx.fillRect(x, y, pw, ph * 0.14);
      // 대화방 이름: 카메라 구멍 아래로 여유를 두고
      G.text(ctx, ST.sender, x + pw / 2, y + ph * 0.112, { size: Math.round(pw * 0.058), weight: 700, color: '#ffffff', align: 'center', alpha: chatK });
      ctx.globalAlpha = 1;
      const fs = Math.round(pw * 0.056);
      G.bubble(ctx, x + pw * 0.14, y + ph * 0.32, ST.prompt, chatK, { name: ST.sender, time: clock, size: fs, maxW: pw * 0.62 });
      if (sentT != null) {
        const k = G.ease(sentT / 0.35);
        G.bubble(ctx, x + pw * 0.88, y + ph * 0.48 + (1 - k) * 16, replyText, k, { me: true, time: clock, size: fs, maxW: pw * 0.62, glow: 1 + 2 * Math.exp(-sentT * 2) });
      }
      // 입력창
      const bh = ph * 0.07, by = y + ph - bh - ph * 0.05, bx = x + pw * 0.05, bw = pw * 0.7;
      ctx.globalAlpha = chatK;
      ctx.fillStyle = 'rgba(255,255,255,0.94)'; G.roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
      let typed = sentT != null ? '' : (shown >= 1 ? stages[Math.ceil(shown) - 1] : '');
      G.font(ctx, Math.round(pw * 0.054), 500);
      while (typed && ctx.measureText(typed).width > bw - bh * 0.9) typed = chars(typed).slice(1).join(''); // 긴 답장은 앞부분이 밀려난다
      const ifs = Math.round(pw * 0.054);
      G.font(ctx, ifs, 500);
      const tx = bx + bh * 0.45;
      if (typed) G.text(ctx, typed, tx, by + bh * 0.66, { size: ifs, weight: 500, color: '#191919', shadow: 0, alpha: chatK });
      else G.text(ctx, '메시지 입력', tx, by + bh * 0.66, { size: ifs, color: 'rgba(25,25,25,0.4)', shadow: 0, alpha: chatK });
      if (phase === 'compose' && Math.floor(t * 2.2) % 2 === 0) {
        G.font(ctx, ifs, 500);
        ctx.fillStyle = '#191919'; ctx.fillRect(tx + (typed ? ctx.measureText(typed).width + 2 : 0), by + bh * 0.25, 2, bh * 0.5);
      }
      // 보내기 버튼
      const ready = phase === 'compose' && shown >= stages.length;
      const sr = bh * 0.5, sx = x + pw * 0.95 - sr, sy = by + bh / 2;
      if (ready) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; G.glow(ctx, sx, sy, sr * 3.4, 0.35 + 0.2 * Math.sin(t * 5), '#ffe66b'); ctx.restore(); }
      ctx.fillStyle = typed || ready ? M.BUBBLE.them : 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#191919'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy + sr * 0.42); ctx.lineTo(sx, sy - sr * 0.42); ctx.moveTo(sx - sr * 0.36, sy - sr * 0.06); ctx.lineTo(sx, sy - sr * 0.42); ctx.lineTo(sx + sr * 0.36, sy - sr * 0.06); ctx.stroke();
      ctx.restore();
    }
    // 다이내믹 아일랜드
    ctx.fillStyle = '#05060f'; G.roundRect(ctx, x + pw / 2 - pw * 0.15, y + ph * 0.018, pw * 0.3, ph * 0.04, ph * 0.02); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1.5;
    G.roundRect(ctx, x, y, pw, ph, r); ctx.stroke();
  }

  // =========================================================
  // 엔딩: 동지. 모든 별(부모님 + 나)이 모인 하늘 아래에서, 기록이 아닌 '앞으로 보낼 말'을 보낸다
  //   비교는 메시지가 10개 이상인 첫 달과 마지막 달 (12월은 6일까지라 4개뿐)
  //   묻는 쪽이 뒤바뀐 밤: 내가 먼저 부모님의 귀가를 물은 메시지 (type 기다림·귀가시각확인)
  // 하늘 배치는 모두의 하늘과 같다: 가로 = 날짜, 세로 = 시각(늦을수록 위)
  // =========================================================
  const endX = (i) => G.lerp(W * 0.06, W * 0.94, i / (D.days.length - 1));
  const endY = (h) => G.lerp(H * 0.9, H * 0.1, (Math.min(h, M.HOUR_END) - M.HOUR_START) / (M.HOUR_END - M.HOUR_START));

  function enterEnding() {
    const d0 = D.days[0], d1 = D.days.at(-1), dl = lastDay(); // d1 = 동지 (상징), dl = 마지막 기록일 (숫자)
    const ms = D.messages, mom = ms.filter((m) => m.sender === 'mom').length;
    const after = (m) => m.hour > Data.Astro.sunset(m.night);
    const mon = (m) => Data.ymd(m.night).m;
    const months = [...new Set(ms.map(mon))].filter((k) => ms.filter((m) => mon(m) === k).length >= 10);
    const m0 = months[0], m1 = months.at(-1);
    const A = ms.filter((m) => mon(m) === m0), B = ms.filter((m) => mon(m) === m1);
    const a = A.filter(after).length, b = B.filter(after).length;
    const pct = (x, n) => Math.round((x / n) * 100);
    const mine = D.mine || [], mineFirst = mine.filter((m) => m.kind === '먼저').length;
    narr = new Narr(1.6)
      .push(`가을이 지나는 동안, 해는 눈에 띄게 일찍 저물었어요.`)
      .push(`마지막 기록인 ${korMD(dl.key)}, 해는 ${korTime(dl.sunset)}에 졌어요.`)
      .push(`${korMD(d0.key)}보다 ${korDur((d0.sunset - dl.sunset) * 60)} 일러요.`) // 한 문장 = 한 줄
      .push(`${D.nights.length}번의 밤 동안 휴대폰은 ${ms.length}번 울렸어요. 엄마 ${mom}번, 아빠 ${ms.length - mom}번.`)
      .push(`${m0}월에는 ${pct(a, A.length)}%, ${m1}월에는 ${pct(b, B.length)}%가 해가 진 뒤에 도착했습니다.`);
    if (m1 !== m0 && b / B.length > a / A.length) narr.push('해가 짧아질수록, 걱정은 어둠 속에서 도착했어요.');
    if (mine.length) narr.push(`내 메시지는 ${mine.length}개. 그중 ${mineFirst}번은 내가 먼저 말을 꺼냈어요.`);
    setupPhone(ST.endingReply, d1);
    const r = G.rng('ending');
    endStars = ms.concat(D.mine || []).map((m) => ({ m, delay: 0.3 + r() * 2.4 }));
  }

  function drawEnding(ctx) {
    skyFill(ctx, G.skyAt(1, 0.85));
    G.speckles(ctx, 0, 0, W, H * 0.85, t, 0.2);

    // 일몰 곡선과 모든 별
    ctx.save(); ctx.globalAlpha = 0.5 * G.ease(t / 2.5);
    ctx.strokeStyle = '#ffaac3'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 6]); ctx.beginPath();
    D.days.forEach((d, i) => { const x = endX(i), y = endY(d.sunset); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke(); ctx.restore();
    const landed = rise && rise.t > 2.2;
    const pulse = landed ? Math.exp(-(rise.t - 2.2) * 0.7) : 0;
    for (const s of endStars) {
      const k = G.ease((t - s.delay) / 1.4);
      if (k > 0) G.messageStar(ctx, s.m, endX(s.m.dayIndex), endY(s.m.hour), t, { alpha: k * 0.85, glowBoost: 1 + pulse });
    }

    // 왼쪽을 어둡게 (내레이션이 읽히도록)
    const lg = ctx.createLinearGradient(0, 0, W * 0.62, 0);
    lg.addColorStop(0, 'rgba(5,6,24,0.82)'); lg.addColorStop(0.6, 'rgba(5,6,24,0.6)'); lg.addColorStop(1, 'rgba(5,6,24,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);

    // 휴대폰
    const P = phoneGeom();
    const pa = phase === 'narr' ? 0 : phase === 'chat' ? G.ease(phaseT / 0.8) : 1;
    if (pa > 0.01) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      G.glow(ctx, P.cx, P.cy, P.ph * 0.9, 0.14 * pa, '#ff9cb8');
      ctx.restore();
      ctx.save(); ctx.globalAlpha = pa; ctx.translate(0, (1 - pa) * 40);
      drawPhone(ctx, P, clock, 0);
      ctx.restore();
    }

    // 내 별: 휴대폰에서 동지의 자리(맨 오른쪽, 귀가 시각)로 날아간다
    const tx = endX(D.days.length - 1), ty = endY(D.days.at(-1).sunset + 0.42);
    if (rise) {
      const k = G.ease(rise.t / 2.2);
      const sx = P.x + P.pw * 0.78, sy = P.y + P.ph * 0.56;
      const x = G.lerp(sx, tx, k), y = G.lerp(sy, ty, k) - Math.sin(k * Math.PI) * H * 0.18;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      G.glow(ctx, x, y, 80 + 40 * pulse, 0.5 + 0.3 * pulse, '#ffe2a8');
      G.glow(ctx, x, y, 24, 0.9, '#ffffff');
      G.dot(ctx, x, y, 5.5, 1, '#ffffff');
      if (landed) {
        const rr = (rise.t - 2.2) * 120;
        ctx.strokeStyle = `rgba(255,236,200,${0.5 * pulse})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    // 내레이션
    const nx = W > 980 ? Math.max(96, W * 0.13) : 36;
    const maxW = W > 980 ? P.x - nx - 56 : W - 72;
    const ny = W > 980 ? H * 0.28 : W < 600 ? 96 : H * 0.1;
    eyebrow(ctx, 'EPILOGUE', nx, ny - 46, G.clamp((t - 0.6) / 0.6));
    const ns = W < 600 ? 20 : 26;
    if (oldNarr && phaseT < 0.8 && phase === 'sent') oldNarr.draw(ctx, nx, ny, maxW, { size: ns, fade: 1 - G.smooth(phaseT / 0.8), last: W < 600 ? 3 : 0 });
    narr.draw(ctx, nx, ny, maxW, { size: ns, last: W < 600 ? 3 : 0 });

    if (phase === 'compose') hint(ctx, shown >= stages.length ? '키를 한 번 더 누르면 답장을 보냅니다' : '키보드의 아무 키나 눌러 답장을 써 보세요');
    else if (phase === 'narr' && t > 3) hint(ctx, '아무 키나 누르면 다음으로');
    else if (phase === 'sent' && narr.lines.length >= 2 && narr.idle()) hint(ctx, '아무 키나 누르면 다음으로');
  }

  // 작은 영문 제목 + "도착하면 연락해" (가운데)
  // 마지막 화면 제목: 인트로와 같은 로고(SVG)를 그림으로 만들어 캔버스에 그린다
  let logoImg = null;
  function logo() {
    if (logoImg) return logoImg;
    const svg = document.querySelector('.intro__logo');
    if (!svg) return null;
    const c = svg.cloneNode(true);
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.removeAttribute('class');
    logoImg = new Image();
    logoImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c));
    return logoImg;
  }
  function titleBlock(ctx, cy, a) {
    const img = logo();
    if (!img || !img.complete || !img.naturalWidth) return;
    const vb = img.naturalWidth / img.naturalHeight || 434 / 310;
    const h = Math.min(230, H * 0.25, (W - 60) / vb), w = h * vb;
    ctx.save(); ctx.globalAlpha = a;
    ctx.shadowColor = 'rgba(255,170,200,0.35)'; ctx.shadowBlur = 28;
    ctx.drawImage(img, W / 2 - w / 2, cy - h / 2, w, h);
    ctx.restore();
  }

  // =========================================================
  // 밤 오프닝 카드: 그 밤의 일몰과 메시지를 미리 보여 준다
  // =========================================================
  // 일몰이 이를수록 화면이 어둡다 (달력 칸 명도와 같은 매핑)
  const earlyness = () => G.clamp((M.SUNSET_SHADE.lateHour - N.sunset) / (M.SUNSET_SHADE.lateHour - M.SUNSET_SHADE.earlyHour));

  function enterOpening() {
    const ms = N.messages;
    // 스포일러 없이 평범한 일상 문장 세 줄 (몇 번 울리는지·언제 오는지는 걸으면서 알게 된다)
    narr = new Narr(0.9)
      .push(`오늘도 하루를 마치고, 집으로 가는 길입니다.`)
      .push('주머니 속 휴대폰은 아직 조용해요.')
      .push('천천히 걸어가 볼까요?');
    // 미니 타임라인에 별이 찍히는 순간 그 메시지 음을 작게 미리 (drawMiniTimeline 의 k = ease((t - 0.5) / 1.2) 와 같은 시각)
    for (const m of ms) {
      const fx = (Math.min(m.hour, M.HOUR_END) - M.HOUR_START) / (M.HOUR_END - M.HOUR_START);
      Sound.messageAt(m, 0.5 + 1.2 * (1 - Math.cbrt(1 - G.clamp(fx))));
    }
  }


  function drawOpening(ctx) {
    const e = earlyness();
    skyFill(ctx, G.skyAt(0.5 + 0.38 * e, 0.25 * e));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    G.glow(ctx, W * 0.5, H * 1.08, W * 0.75, 0.3 * (1 - e * 0.6), '#ffb0c2');
    ctx.restore();
    G.speckles(ctx, 0, 0, W, H * 0.6, t, 0.12 + 0.2 * e);

    const x = Math.max(96, W * 0.14), a0 = G.ease(t / 0.8);
    const idx = D.nights.indexOf(N) + 1;
    eyebrow(ctx, `${idx}번째 밤 · ${D.nights.length}개의 밤 중`, x, H * 0.24, a0);
    G.text(ctx, korDate(N.night), x, H * 0.24 + 86, { size: 64, weight: 800, color: '#ffffff', alpha: a0, shadow: 22, title: true });
    narr.draw(ctx, x, H * 0.24 + 186, W - x - 60, { size: 26, keepBright: true });

    drawMiniTimeline(ctx, x, W - x, H * 0.76);
    hint(ctx, narr.idle() ? '아무 키나 누르면 출발합니다' : '아무 키나 누르면 다음으로', t > 1.2);
  }

  // 11시 → 24시 귀갓길을 한 줄로: 해가 지는 지점과 메시지가 오는 지점
  function drawMiniTimeline(ctx, x0, x1, y) {
    const H0 = M.HOUR_START, H1 = M.HOUR_END;
    const X = (h) => x0 + (h - H0) / (H1 - H0) * (x1 - x0);
    const k = G.ease((t - 0.5) / 1.2);
    const xe = G.lerp(x0, x1, k);
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    const ss = (N.sunset - H0) / (H1 - H0);
    g.addColorStop(0, 'rgba(200,215,255,0.55)');
    g.addColorStop(G.clamp(ss - 0.04), 'rgba(255,190,205,0.75)');
    g.addColorStop(G.clamp(ss + 0.1), 'rgba(90,100,190,0.6)');
    g.addColorStop(1, 'rgba(40,44,120,0.6)');
    ctx.fillStyle = g; G.roundRect(ctx, x0, y - 2, xe - x0, 4, 2); ctx.fill();
    for (let h = 12; h <= 24; h += 3) {
      if (X(h) > xe) break;
      G.text(ctx, `${h}시`, X(h), y + 30, { size: T.micro, weight: 500, color: 'rgba(246,241,236,0.6)', align: 'center' });
    }
    // 해
    const sx = X(N.sunset);
    if (xe >= sx) {
      const a = G.clamp((xe - sx) / 60);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      G.glow(ctx, sx, y, 60, 0.6 * a, '#ffb38a');
      G.dot(ctx, sx, y, 7, a, '#ffe3c4');
      ctx.restore();
      G.text(ctx, `일몰 ${Data.fmtHour(N.sunset)}`, sx, y - 22, { size: T.caption, weight: 700, color: '#ffd9c4', align: 'center', alpha: a });
    }
    // 메시지
    N.messages.forEach((m, i) => {
      const mx = X(Math.min(m.hour, H1));
      if (mx > xe) return;
      const a = G.clamp((xe - mx) / 40);
      const off = (i % 2 ? -1 : 1) * (m.burst ? 6 + (i % 3) * 5 : 0);
      G.messageStar(ctx, m, mx, y - 70 + off, t, { alpha: a, scale: 0.9 });
    });
  }

  function openingKey() {
    if (t < 0.25 || narr.skip()) return;
    App.go('night', { key: N.night, direct: true });
  }

  // =========================================================
  // 회고: 오늘의 행성계 — 그 밤의 기록 → 모두의 하늘
  //   가운데 = 부모 행성(엄마·아빠가 있는 집). 그 밤의 결말에 따라 빛이 켜지거나(집) 꺼진다(빈 집)
  //   부모님의 메시지 = 부모 행성을 도는 위성 (안쪽 궤도 엄마, 바깥 궤도 아빠)
  //   가장 바깥 궤도 = 내 행성과 내 메시지. 외박인 밤엔 내 궤도가 멀어진다
  //   궤도 위 자리(각도) = 시각 (10시에서 자정까지 한 바퀴) · 구 크기 = 글자 수
  //   금빛 곡선 = 답장 (부모님 위성 → 내 메시지) · 속 빈 구 = 답하지 않은 말
  //   궤도는 기울어져 있고, 행성계 전체가 같은 빠르기로 천천히 공전한다 (서로의 시각 차이는 그대로)
  //   궤도면은 3D로 계산: 앞뒤로 젖혀지는 기울기(x축)와 화면 안에서 도는 기울기(z축)가 궤도마다 다른 박자로 천천히 흔들린다
  //   지금은 그라디언트 구 + 그레인으로 임시 표현. 일러스트 소스가 오면 구를 이미지로 바꾼다
  // =========================================================
  const ORBIT = {
    ring: { mom: 0.46, dad: 0.72, me: 1 }, awayMe: 1.22,
    inc: { mom: -0.12, dad: -0.2, me: -0.28 }, tilt: { mom: 0.5, dad: 0.46, me: 0.42 }, // 궤도마다 조금씩 다른 기울기
    sway: { pitch: 0.1, roll: 0.16, sp: 0.19, sr: 0.13, ph: { mom: 0, dad: 2.1, me: 4.2 } }, // 궤도면의 흔들림 (rad, rad/s)
    spin: 0.16, fly: 1.3, stagger: 0.09, linkSec: 0.9, h0: 10, h1: 24, minSep: 0.11,
    color: { mom: ['#ffe3ec', '#ff8fb1', '#8a3a6a'], dad: ['#eef3ff', '#8fb0ff', '#3a4a9a'], me: ['#fffdf2', '#ffe08a', '#b07a2a'] },
  };
  let recapStars, recapFrom, orb, leaving = null;
  const openMsgs = new Set(); let bodyHits = []; // 회고: 눌러서 펼친 메시지 (기본은 모두 닫힘)
  const clockAng = (h) => ((G.clamp(h, ORBIT.h0, ORBIT.h1) - ORBIT.h0) / (ORBIT.h1 - ORBIT.h0)) * Math.PI * 2 - Math.PI / 2;
  function orbitGeom() {
    if (W < 600) return { cx: W * 0.5, cy: H * 0.23, R: Math.min(W * 0.3, H * 0.15) }; // 휴대폰: 행성계 위, 글 아래
    const R = Math.min(W * 0.2, H * 0.34);
    return { cx: W * 0.63, cy: H * 0.4, R }; // 왼쪽 카드와 간격을 두고
  }
  // 행성계 둘러보기: 휠로 확대·축소, 끌어서 이동 (제목·범례는 고정). 네비게이션 없이 범위만 정한다
  const cam = { z: 1, x: 0, y: 0, tz: 1, tx: 0, ty: 0, drag: null }, CAM = { min: 0.6, max: 3.2 };
  function camReset() { cam.tz = 1; cam.tx = cam.ty = 0; }
  function camClamp() {
    cam.tz = G.clamp(cam.tz, CAM.min, CAM.max);
    const { R } = orbitGeom(), lim = R * (0.4 + cam.tz * 0.9);
    cam.tx = G.clamp(cam.tx, -lim, lim); cam.ty = G.clamp(cam.ty, -lim * 0.8, lim * 0.8);
  }
  function camDown(x, y) { cam.drag = { x, y, tx: cam.tx, ty: cam.ty, moved: 0 }; }
  function camMove(x, y) {
    const d = cam.drag; if (!d) return false;
    d.moved = Math.max(d.moved, Math.hypot(x - d.x, y - d.y));
    cam.tx = d.tx + (x - d.x); cam.ty = d.ty + (y - d.y); camClamp(); cam.x = cam.tx; cam.y = cam.ty; // 끌 때는 바로 따라온다
    return true;
  }
  function camUp() { const d = cam.drag; cam.drag = null; return !!d && d.moved < 6; } // true = 끌지 않은 클릭
  function camWheel(x, y, e) {
    const { cx, cy } = orbitGeom();
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)); // 트랙패드 핀치는 ctrlKey 와 함께 온다
    const nz = G.clamp(cam.tz * f, CAM.min, CAM.max);
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { cam.tx -= e.deltaX; camClamp(); return; } // 가로 스크롤 = 옆으로
    // 커서 아래 점이 그대로 있게
    const px = (x - cx - cam.tx) / cam.tz, py = (y - cy - cam.ty) / cam.tz;
    cam.tz = nz; cam.tx = x - cx - px * nz; cam.ty = y - cy - py * nz; camClamp();
  }
  function enterRecap(opts = {}) {
    recapFrom = opts.from || null; leaving = null;
    camReset(); cam.z = 1; cam.x = cam.y = 0; cam.drag = null; openMsgs.clear(); bodyHits = [];
    const ms = N.messages, mine = N.mine || [], mom = N.mom_count, dad = N.dad_count;
    const all = ms.concat(mine).sort((a, b) => a.hour - b.hour);
    const who = [mom && `엄마 ${mom}번`, dad && `아빠 ${dad}번`].filter(Boolean).join(', ');
    const lastD = N.after_sunset_min;
    const lastLine = lastD >= 0 ? `마지막 메시지는 해가 진 지 ${korDur(lastD)} 뒤에 왔습니다.` : `모든 메시지가 해가 지기 전에 왔습니다.`;
    const reps = ms.filter((m) => m.replied && m.replyMin != null);
    const unans = ms.filter((m) => !m.ack && !m.replied).length;
    const myLine = mine.length
      ? (reps.length ? `나는 ${mine.length}번 말했고, 답장까지 평균 ${Math.round(reps.reduce((a, m) => a + m.replyMin, 0) / reps.length)}분이 걸렸어요.` : `나는 ${mine.length}번 말했어요.`)
      : '이 밤에 나는 아무 말도 남기지 않았어요.';
    const end = ScreenNight.endingOf(N);
    narr = new Narr(1.8)
      .push(`오늘 휴대폰은 ${ms.length}번 울렸어요. ${who}.`)
      .push(lastLine)
      .push(myLine)
      .push(unans ? `답하지 않은 말 ${unans}개는 속이 빈 별로 남았어요.` : end.line + '.', { color: '#ffd6e0' });
    choice = 0;
    const leave = (fn) => () => { if (!leaving) leaving = { t: 0, fn }; };
    choices = [
      { title: '다른 밤도 걷기', desc: ['이 별자리를 하늘에 걸고', '다른 밤을 골라요.'], go: leave(() => App.go('sky', { fromNight: N.night })) },
      { title: '엔딩으로 가기', desc: ['이야기를 마무리하고', '내 별을 보낼지 정해요.'], go: leave(() => App.go('story', { kind: 'ending' })) },
    ];
    // 별: 하룻밤에서 올라온 자리(없으면 집 = 가운데)에서 궤도의 제자리로
    const fromStar = new Map((recapFrom?.stars || []).map((f) => [f.id, f]));
    recapStars = all.map((m, i) => {
      const unanswered = m.sender !== 'me' && !m.ack && !m.replied;
      return { m, i, key: m.sender, ang: clockAng(m.hour), delay: 0.25 + i * ORBIT.stagger, from: fromStar.get(m.id), unanswered };
    });
    for (const key of ['mom', 'dad', 'me']) {
      let prev = -Infinity; const sep = ORBIT.minSep / ORBIT.ring[key]; // 몰린 메시지는 조금씩 밀어 겹치지 않게
      for (const st of recapStars.filter((x) => x.key === key)) { if (st.ang < prev + sep) st.ang = prev + sep; prev = st.ang; }
    }
    // 답장 잇기: 답한 부모님 메시지 → 그 뒤 가장 가까운 내 답장
    const links = [];
    for (const s of recapStars) {
      if (s.m.sender === 'me' || !s.m.replied) continue;
      const to = recapStars.find((o) => o.m.sender === 'me' && o.m.kind === '답장' && o.m.hour >= s.m.hour - 1e-6);
      if (to) links.push([s, to]);
    }
    const lastIn = 0.25 + (all.length - 1) * ORBIT.stagger + ORBIT.fly;
    orb = { end, links, lineAt: lastIn * 0.6, linkAt: lastIn, nameAt: lastIn + 0.6, unans, myAng: clockAng(Math.max(...all.map((m) => m.hour))) + 0.25 };
    Sound.replay(ms, { delay: 0.3 });
  }

  // 그레인 (한 번 만들어 두고 덮는다)
  let grainCv = null;
  function grain() {
    if (grainCv) return grainCv;
    grainCv = document.createElement('canvas'); grainCv.width = grainCv.height = 220;
    const g = grainCv.getContext('2d'), im = g.createImageData(220, 220), r = G.rng('grain');
    for (let i = 0; i < im.data.length; i += 4) { const v = 200 + r() * 55; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = r() < 0.5 ? r() * 70 : 0; }
    g.putImageData(im, 0, 0); return grainCv;
  }
  // ---------- 행성 표면: 한 번 만들어 둔 흑백 무늬(256px)를 구 안에 잘라 덮는다
  //   bands 줄무늬(가스 행성) · blots 수채 얼룩 · craters 크레이터 · stipple 점묘 음영(왼쪽 위 빛, 오른쪽 아래로 짙어짐)
  const SURF = {};
  function surface(kind, px = 256) {
    // 점묘는 화면에 그려질 크기(px)에 맞춰 만든다 (확대해도 점이 굵어지지 않게). 2의 거듭제곱으로 묶어 재사용
    const N = kind === 'stipple' ? Math.min(1024, Math.max(32, 2 ** Math.ceil(Math.log2(px)))) : 256, key = kind + N;
    if (SURF[key]) return SURF[key];
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), r = G.rng('surf-' + kind);
    if (kind === 'bands') {
      for (let y = 0; y < N; ) {
        const h = 6 + r() * 22, light = r() < 0.5, a = 0.12 + r() * 0.22, wob = 2 + r() * 5, ph = r() * 6;
        g.fillStyle = light ? `rgba(255,255,255,${a})` : `rgba(20,10,40,${a})`;
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= N; x += 8) g.lineTo(x, y + Math.sin(x / 30 + ph) * wob);
        for (let x = N; x >= 0; x -= 8) g.lineTo(x, y + h + Math.sin(x / 26 + ph + 1) * wob);
        g.closePath(); g.fill(); y += h + r() * 10;
      }
    } else if (kind === 'blots') {
      for (let i = 0; i < 26; i++) {
        const x = r() * N, y = r() * N, rr = 10 + r() * 46, light = r() < 0.45;
        const gr = g.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, light ? 'rgba(255,255,255,0.22)' : 'rgba(30,10,50,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rr * (1 + r() * 0.8), rr, r() * 3, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === 'craters') {
      for (let i = 0; i < 18; i++) {
        const x = r() * N, y = r() * N, rr = 4 + Math.pow(r(), 2) * 30;
        g.fillStyle = 'rgba(40,20,10,0.2)'; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,240,0.3)'; g.lineWidth = Math.max(1, rr * 0.18);
        g.beginPath(); g.arc(x - rr * 0.12, y - rr * 0.12, rr, Math.PI * 0.75, Math.PI * 1.75); g.stroke();
      }
    } else if (kind === 'stipple') {
      const im = g.createImageData(N, N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = x / N - 0.31, dy = y / N - 0.29, dist = Math.hypot(dx, dy);    // 빛 받는 점에서 멀수록 어둡게
        const i = (y * N + x) * 4, dark = r() < G.clamp(dist * 0.85 - 0.12) * 0.55, lit = !dark && r() < G.clamp(0.35 - dist) * 0.35;
        if (dark) { im.data[i] = 15; im.data[i + 1] = 8; im.data[i + 2] = 40; im.data[i + 3] = 90 + r() * 90; }
        else if (lit) { im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = 120 + r() * 100; }
      }
      g.putImageData(im, 0, 0);
    }
    return (SURF[key] = c);
  }
  // 그라디언트 구 (왼쪽 위에서 빛을 받는다) + 바깥 번짐
  //   opt.surf: 표면 무늬 종류, opt.spin: 무늬가 천천히 도는 정도, opt.seed: 천체마다 다른 기울기
  function sphere(ctx, x, y, r, cols, a = 1, opt = {}) {
    if (r <= 0.3 || a <= 0.01) return;
    ctx.save(); ctx.globalAlpha *= a;
    if (opt.glow !== 0) { ctx.globalCompositeOperation = 'lighter'; G.glow(ctx, x, y, r * (opt.glow || 3.2), 0.28, cols[1]); ctx.globalCompositeOperation = 'source-over'; }
    if (opt.hollow) {
      ctx.strokeStyle = cols[1]; ctx.lineWidth = Math.max(1.2, r * 0.18); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    } else {
      const g = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.05, x, y, r);
      g.addColorStop(0, cols[0]); g.addColorStop(0.55, cols[1]); g.addColorStop(1, cols[2]);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (r > 2.5) { // 작은 점에는 무늬를 넣지 않는다
        ctx.save(); ctx.clip();
        const seed = opt.seed || 0;
        if (opt.surf) {
          ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35 + (seed % 7) * 0.09);
          const tex = surface(opt.surf), sz = r * 2.4, off = ((t * (opt.spin || 0.03) + seed * 0.37) % 1) * sz;
          ctx.globalAlpha *= 0.9;
          ctx.drawImage(tex, -sz / 2 - off, -sz / 2, sz, sz); ctx.drawImage(tex, sz / 2 - off, -sz / 2, sz, sz); // 옆으로 흘러 자전하는 듯
          ctx.restore();
        }
        ctx.globalAlpha *= opt.surf ? 0.75 : 0.55;
        ctx.drawImage(surface('stipple', r * 2 * Math.abs(ctx.getTransform().a)), x - r, y - r, r * 2, r * 2);
        ctx.restore();
        // 테두리 빛 (오른쪽 아래 가장자리에 반사광)
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.35;
        ctx.strokeStyle = cols[0]; ctx.lineWidth = Math.max(0.8, r * 0.06);
        ctx.beginPath(); ctx.arc(x, y, r - ctx.lineWidth / 2, Math.PI * 0.05, Math.PI * 0.55); ctx.stroke(); ctx.restore();
      }
    }
    ctx.restore();
  }
  // 고리: 기울어진 납작한 띠. 뒤 반쪽은 행성보다 먼저, 앞 반쪽은 나중에 그린다
  function ring(ctx, x, y, r, col, a, front) {
    ctx.save(); const base = ctx.globalAlpha * a; ctx.translate(x, y); ctx.rotate(-0.32); ctx.scale(1, 0.24);
    ctx.lineCap = 'round';
    for (const [k, w, al] of [[1.75, r * 0.14, 0.35], [1.98, r * 0.05, 0.55], [2.15, r * 0.03, 0.3]]) {
      ctx.strokeStyle = col; ctx.globalAlpha = base * al; ctx.lineWidth = w * 1.6;
      ctx.beginPath(); ctx.arc(0, 0, r * k, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  const SURF_OF = { mom: 'blots', dad: 'bands', me: 'craters' };
  function drawOrbit(ctx) {
    const { cx, cy, R } = orbitGeom();
    const lk = leaving ? G.smooth(leaving.t / 0.8) : 0;
    const rot = t * ORBIT.spin; // 공전
    const away = orb.end.kind === 'away', dark = orb.end.kind === 'empty';
    const rf = (k) => (k === 'me' && away ? ORBIT.awayMe : ORBIT.ring[k]);
    // 궤도면: x축 기울기(pitch, 앞뒤로 젖힘)와 z축 기울기(roll, 화면 안에서 돌림)가 시간에 따라 흔들린다
    const SW = ORBIT.sway, plane = {};
    for (const k of ['mom', 'dad', 'me']) {
      const ph = SW.ph[k], pitch = Math.asin(ORBIT.tilt[k]) + SW.pitch * Math.sin(t * SW.sp + ph), roll = ORBIT.inc[k] + SW.roll * Math.sin(t * SW.sr + ph * 1.3);
      plane[k] = { sp: Math.sin(pitch), cr: Math.cos(roll), sr: Math.sin(roll) };
    }
    // 궤도 위 한 점(u = 궤도면 안의 각도) → 화면 + 앞뒤(depth: 1 = 앞, -1 = 뒤)
    const projU = (k, u) => {
      const P = plane[k], r = R * rf(k), x0 = Math.cos(u) * r, y0 = Math.sin(u) * r * P.sp;
      return { x: cx + x0 * P.cr - y0 * P.sr, y: cy + x0 * P.sr + y0 * P.cr, d: Math.sin(u) };
    };
    const proj = (k, ang) => projU(k, ang + rot);
    ctx.save();
    if (lk) { ctx.translate(G.lerp(cx, W * 0.5, lk), G.lerp(cy, -H * 0.1, lk)); ctx.scale(1 - 0.85 * lk, 1 - 0.85 * lk); ctx.translate(-cx, -cy); ctx.globalAlpha = 1 - lk * 0.6; }
    const appear = G.ease((t - 0.15) / 1.2);
    // 카메라 (제목·범례 전까지만)
    const ck = Math.min(1, 7 / 60);
    cam.z = G.lerp(cam.z, cam.tz, ck); if (!cam.drag) { cam.x = G.lerp(cam.x, cam.tx, ck); cam.y = G.lerp(cam.y, cam.ty, ck); }
    ctx.save(); ctx.translate(cx + cam.x, cy + cam.y); ctx.scale(cam.z, cam.z); ctx.translate(-cx, -cy);
    // 뒤쪽 성운: 보랏빛 번짐
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    G.glow(ctx, cx - R * 0.3, cy + R * 0.25, R * 1.6, 0.12 * appear, '#7a5cff');
    G.glow(ctx, cx + R * 0.5, cy - R * 0.3, R * 1.2, 0.08 * appear, '#ff7fb6');
    ctx.restore();
    // 궤도 선: 뒤 반쪽 / 앞 반쪽을 나눠 그린다 (행성이 그 사이에 들어가게)
    const orbitArc = (k, front) => {
      ctx.save(); ctx.globalAlpha *= appear;
      ctx.strokeStyle = k === 'me' ? 'rgba(255,236,190,0.55)' : 'rgba(255,255,255,0.32)'; ctx.lineWidth = k === 'me' ? 1.4 : 1;
      const u0 = front ? 0 : Math.PI, n = 72;
      ctx.beginPath(); for (let i = 0; i <= n; i++) { const p = projU(k, u0 + Math.PI * i / n); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke();
      ctx.restore();
    };
    // 해 진 뒤 구간: 내 궤도에서 일몰 → 자정 부분만 조금 더 밝게 (시간의 단서)
    const nightArc = () => {
      ctx.save(); ctx.globalAlpha *= appear * 0.9; ctx.strokeStyle = 'rgba(140,150,255,0.6)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      const a0 = clockAng(N.sunset), a1 = clockAng(24), n = 48;
      ctx.beginPath(); for (let i = 0; i <= n; i++) { const p = proj('me', G.lerp(a0, a1, i / n)); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } ctx.stroke();
      ctx.restore();
    };
    // 천체 목록: 메시지 + 내 행성
    const bodies = recapStars.map((st) => {
      const p = proj(st.key, st.ang), k = G.ease((t - st.delay) / ORBIT.fly);
      const fx = st.from ? st.from.x1 * W : cx, fy = st.from ? st.from.y1 * H : cy;
      const size = (st.key === 'me' ? 4 : st.key === 'mom' ? 5 : 4.5) + Math.min(9, Math.sqrt(st.m.length || 1) * 1.6);
      return { st, x: G.lerp(fx, p.x, k), y: G.lerp(fy, p.y, k), d: p.d, k, r: size * (0.82 + 0.24 * (p.d + 1) / 2), px: p.x, py: p.y };
    });
    const me = proj('me', orb.myAng), meIn = G.ease((t - 0.6) / 1.2);
    const drawBody = (b) => {
      if (b.k <= 0 && !b.st.from) return;
      const cols = ORBIT.color[b.st.key], dim = 0.75 + 0.25 * (b.d + 1) / 2;
      const boost = t > b.st.delay ? 1 + 0.6 * Math.exp(-(t - b.st.delay) * 3) : 1;
      sphere(ctx, b.x, b.y, b.r * boost * (b.st.m.kind === '먼저' ? 1.1 : 1), cols, dim * (b.st.from ? 1 : G.clamp(b.k * 3)), { hollow: b.st.unanswered && b.k >= 1, glow: b.st.key === 'mom' ? 3.6 : 2.6, surf: SURF_OF[b.st.key], seed: b.st.i + 1 });
      if (b.st.m.kind === '먼저' && b.k >= 1) { ctx.save(); ctx.globalAlpha *= 0.8; ctx.strokeStyle = ORBIT.color.me[1]; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.7, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    };
    const myPlanet = () => {
      sphere(ctx, me.x, me.y, R * 0.075 * (0.85 + 0.2 * (me.d + 1) / 2), ['#fffef6', '#ffd98a', '#8a5a2a'], meIn, { glow: 3, surf: 'craters', spin: 0.015, seed: 3 });
      G.text(ctx, '내 행성', me.x, me.y - R * 0.12, { size: 17 / cam.z, weight: 700, title: true, color: '#ffe7b0', align: 'center', alpha: meIn * (1 - lk) });
    };
    const keys = ['me', 'dad', 'mom'];
    // 1) 뒤쪽 궤도 · 뒤쪽 천체
    keys.forEach((k) => orbitArc(k, false));
    bodies.filter((b) => b.d < 0).forEach(drawBody);
    if (me.d < 0) myPlanet();
    // 2) 부모 행성 (집)
    const pr = R * 0.2, pa = appear;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (!dark) G.glow(ctx, cx, cy, pr * 4, 0.35 * pa, '#ffc9a0');
    ctx.restore();
    const ringCol = dark ? 'rgba(170,170,210,0.8)' : 'rgba(255,220,190,0.9)';
    ring(ctx, cx, cy, pr, ringCol, pa * 0.8, false);
    sphere(ctx, cx, cy, pr, dark ? ['#8a8aa8', '#3c3c5a', '#16162a'] : ['#fff4e0', '#ffb98a', '#a2506a'], pa, { glow: 0, surf: 'bands', spin: 0.012, seed: 1 });
    ring(ctx, cx, cy, pr, ringCol, pa * 0.8, true);
    // 3) 앞쪽 궤도 · 해 진 뒤 구간 · 답장 곡선 · 앞쪽 천체
    keys.forEach((k) => orbitArc(k, true));
    nightArc();
    const kp = G.clamp((t - orb.linkAt) / ORBIT.linkSec);
    if (kp > 0) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,214,122,0.55)'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
      for (const [a, b] of orb.links) {
        const A = bodies[a.i], B = bodies[b.i], mx = (A.px + B.px) / 2 * 0.7 + cx * 0.3, my = (A.py + B.py) / 2 * 0.7 + (cy - R * 0.25) * 0.3;
        ctx.beginPath(); ctx.moveTo(A.px, A.py);
        const n = 24; for (let i = 1; i <= n * kp; i++) { const u2 = i / n; ctx.lineTo((1 - u2) ** 2 * A.px + 2 * (1 - u2) * u2 * mx + u2 * u2 * B.px, (1 - u2) ** 2 * A.py + 2 * (1 - u2) * u2 * my + u2 * u2 * B.py); }
        ctx.stroke();
      }
      ctx.restore();
    }
    bodies.filter((b) => b.d >= 0).forEach(drawBody);
    if (me.d >= 0) myPlanet();
    // 일몰 표시: 내 궤도 위 (함께 돈다)
    const sp = proj('me', clockAng(N.sunset));
    G.dot(ctx, sp.x, sp.y, 4, appear, '#ff9fb6');
    G.text(ctx, `일몰 ${Data.fmtHour(N.sunset)}`, sp.x, sp.y + 22 / cam.z, { size: 16 / cam.z, weight: 700, title: true, color: '#ffd3dd', align: 'center', alpha: appear * 0.85 * (1 - lk) });
    G.text(ctx, '엄마와 아빠 행성', cx, cy - pr - 12 / cam.z, { size: 17 / cam.z, weight: 700, title: true, color: dark ? 'rgba(246,241,236,0.5)' : '#ffe2c8', align: 'center', alpha: pa * (1 - lk) });
    // 그레인
    ctx.save(); ctx.globalAlpha *= 0.5 * appear; ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = ctx.createPattern(grain(), 'repeat'); ctx.fillRect(cx - R * 1.6, cy - R * 1.1, R * 3.2, R * 2.2);
    ctx.restore();
    ctx.restore(); // 카메라 끝
    // 누를 수 있는 천체의 화면 위치 (카메라 적용 후)
    const toS = (x, y) => ({ x: cx + cam.x + (x - cx) * cam.z, y: cy + cam.y + (y - cy) * cam.z });
    bodyHits = lk ? [] : bodies.filter((b) => b.k >= 1).map((b) => ({ id: b.st.m.id ?? b.st.i, b, ...toS(b.x, b.y), r: b.r * cam.z + 8 }));
    // 펼친 메시지: 행성 위에 말풍선 (앞쪽 천체가 위에 오게 depth 순)
    const who = { mom: '엄마', dad: '아빠', me: '나' };
    for (const h of [...bodyHits].sort((a, b) => a.b.d - b.b.d)) {
      if (!openMsgs.has(h.id)) continue;
      const m = h.b.st.m, a = appear;
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4; ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r - 2, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      G.bubble(ctx, h.x, h.y - h.r + 2, m.text.trim() || '…', a, { me: m.sender === 'me', name: `${who[m.sender] || ''} · ${Data.fmtHour(m.hour)}`, size: W < 600 ? 14 : 16, maxW: W < 600 ? 180 : 240, glow: 0.6 });
    }
    // 이름
    const na = G.ease((t - orb.nameAt) / 0.8) * (1 - lk);
    const { m, d } = Data.ymd(N.night), ny = cy + R * 0.72 + 28; // 제목·통계: 행성계 아래로 조금 띄운다
    // 그날의 숫자: 누구의 말인지 행성 색으로 (엄마 분홍 · 아빠 파랑 · 나 금빛), 이 밤의 결말은 아래 줄에
    const stat = [
      { k: '엄마', n: N.mom_count, c: ORBIT.color.mom[1] },
      { k: '아빠', n: N.dad_count, c: ORBIT.color.dad[1] },
      { k: '나', n: (N.mine || []).length, c: ORBIT.color.me[1] },
      ...(orb.unans ? [{ k: '답 없는 말', n: orb.unans, c: '#ffc4d2' }] : []),
    ];
    if (W < 600) { // 휴대폰: 제목은 작게 위쪽에, 범례는 생략(도움말 몫)
      G.text(ctx, `${m}월 ${d}일의 행성계`, cx, 54, { size: 26, weight: 700, color: C.bright, align: 'center', alpha: na, title: true, shadow: 14 });
      drawStats(ctx, cx, cy + R * 0.62 + 44, stat, null, 14, na);
    } else {
      G.text(ctx, `${m}월 ${d}일의 행성계`, cx, ny + 40, { size: T.title, weight: 700, color: C.bright, align: 'center', alpha: na, title: true, shadow: 14 });
      drawStats(ctx, cx, ny + 84, stat, orb.end.line, 16, na);
      drawOrbitLegend(ctx, W - 150, Math.max(156, H * 0.15 + 26), na); // 기울인 글자가 오른쪽 위로 뻗으므로 넉넉히 띄운다
    }
    ctx.restore();
  }

  // 가운데 정렬 통계 줄: ● 엄마 1   ● 아빠 3   ● 나 2   ● 답 없는 말 1  (+ 아래 줄에 결말)
  function drawStats(ctx, cx, y, items, line, fs, a) {
    if (a <= 0.01) return;
    const gap = fs * 1.4, dotR = fs * 0.24;
    const parts = items.map((it) => { G.font(ctx, fs, 500); const kw = ctx.measureText(it.k + ' ').width; G.font(ctx, fs, 800); const nw = ctx.measureText(String(it.n)).width; return { ...it, kw, nw, w: dotR * 2 + 7 + kw + nw }; });
    const total = parts.reduce((s, p) => s + p.w, 0) + gap * (parts.length - 1);
    let x = cx - total / 2;
    for (const p of parts) {
      G.dot(ctx, x + dotR, y - fs * 0.32, dotR, a, p.c);
      G.text(ctx, p.k, x + dotR * 2 + 7, y, { size: fs, weight: 500, color: 'rgba(246,241,236,0.72)', alpha: a, shadow: 0 });
      G.text(ctx, String(p.n), x + dotR * 2 + 7 + p.kw, y, { size: fs, weight: 800, color: p.c, alpha: a, shadow: 8 });
      x += p.w + gap;
    }
    if (line) G.text(ctx, line, cx, y + fs * 1.75, { size: fs - 1, weight: 500, color: '#ffe2c8', align: 'center', alpha: a * 0.9, shadow: 8 });
  }
  // 회고 도움말 (왼쪽 아래 ? 버튼): 화면에 흩어져 있던 조작 안내를 한곳에
  let helpHover = false;
  const RECAP_HELP = [
    { text: '조작 안내', size: 16, weight: 700, gap: 12 },
    { key: '행성 클릭', desc: '그 메시지 보기 · 다시 누르면 닫기' },
    { key: '휠 · 핀치', desc: '확대 · 축소' },
    { key: '드래그', desc: '행성계 둘러보기' },
    { key: '0', desc: '원래 크기로' },
    { key: '← → · Enter', desc: '버튼 고르기 · 누르기' },
    { key: '버튼에 마우스', desc: '자세한 설명 보기' },
    { text: '오른쪽 위 기호가 읽는 법이에요. 자리 = 시각, 크기 = 글자 수', size: 12.5, color: '#fff3c4', section: true },
  ];

  // 읽는 법: 기호 한 줄 + 위로 비스듬히 선 라벨 (행성계 오른쪽 위). right = 마지막 기호의 오른쪽 끝, y = 기호 줄의 중심
  function drawOrbitLegend(ctx, right, y, a) {
    if (a <= 0.01) return;
    const items = [
      ['dot', 'mom', '엄마'], ['dot', 'dad', '아빠'], ['dot', 'me', '나'],
      ['hollow', 'mom', '답하지 않은 말'], ['ring', 'me', '내가 먼저 보낸 말'],
      ['link', null, '답장'], ['night', null, '해 진 뒤'], ['size', null, '크기 = 글자 수'], ['clock', null, '자리 = 시각'],
    ];
    const step = 34, r = 9, x0 = right - r - (items.length - 1) * step;
    items.forEach(([kind, key, label], i) => {
      const x = x0 + i * step, k = G.ease(G.clamp(a * 1.6 - i * 0.06)); // 왼쪽부터 차례로
      if (k <= 0) return;
      ctx.save(); ctx.globalAlpha = k;
      // 기호 바탕 원
      ctx.fillStyle = 'rgba(14,16,44,0.55)'; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.fill();
      if (kind === 'dot') sphere(ctx, x, y, r, ORBIT.color[key], 1, { glow: 1.8 });
      else if (kind === 'hollow') sphere(ctx, x, y, r - 1, ORBIT.color[key], 1, { glow: 0, hollow: true });
      else if (kind === 'ring') { sphere(ctx, x, y, r - 4, ORBIT.color.me, 1, { glow: 0 }); ctx.strokeStyle = ORBIT.color.me[1]; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
      else if (kind === 'link') { ctx.strokeStyle = 'rgba(255,214,122,0.95)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 7, y + 4); ctx.quadraticCurveTo(x - 1, y - 9, x + 7, y + 1); ctx.stroke(); }
      else if (kind === 'night') { ctx.strokeStyle = 'rgba(150,160,255,0.95)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(x, y + 6, 9, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
      else if (kind === 'size') { sphere(ctx, x - 4, y + 2, 2.6, ORBIT.color.dad, 1, { glow: 0 }); sphere(ctx, x + 3, y - 1, 5, ORBIT.color.dad, 1, { glow: 0 }); }
      else if (kind === 'clock') { ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, r - 2, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 5); ctx.moveTo(x, y); ctx.lineTo(x + 4, y + 1); ctx.stroke(); }
      // 라벨: 기호 오른쪽 위에서 시작해 위로 비스듬히
      ctx.translate(x + 3, y - r - 7); ctx.rotate(-Math.PI / 3);
      G.font(ctx, T.micro, 700); ctx.fillStyle = 'rgba(246,241,236,0.92)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(8,10,36,0.7)'; ctx.shadowBlur = 6; ctx.fillText(label, 0, 0);
      ctx.restore();
    });
  }

  function drawRecap(ctx) {
    const F = recapFrom;
    if (leaving) { leaving.t += 1 / 60; if (leaving.t > 0.85 && !leaving.done) { leaving.done = true; leaving.fn(); } }
    if (F) {
      const up = Math.max(1, F.up * H), g = ctx.createLinearGradient(0, 0, 0, up);
      g.addColorStop(0, F.deep); g.addColorStop(1, F.top);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, up);
      ctx.fillStyle = F.top; ctx.fillRect(0, up - 1, W, H - up + 1);
      G.speckles(ctx, 0, 0, W, up, t, 0.5, M.PALETTE.speckle, F.off);
      if (F.house) {
        const fade = 1 - 0.6 * G.smooth(t / 3);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const l of F.house.lights) G.glow(ctx, F.house.x * W, F.house.y * H, l.r * H, l.a * fade, l.color);
        ctx.restore();
      }
    } else {
      skyFill(ctx, G.skyAt(1, 0.7));
      G.speckles(ctx, 0, 0, W, H * 0.55, t, 0.22);
    }
    // 글이 읽히도록 전체를 조금 어둡게
    ctx.fillStyle = `rgba(5,6,24,${0.35 * G.ease(t / 1.2)})`; ctx.fillRect(0, 0, W, H);
    drawOrbit(ctx);
    const a0 = G.ease(t / 0.8) * (leaving ? 1 - G.smooth(leaving.t / 0.5) : 1);
    if (W < 600) { // 휴대폰: 행성계 아래로 글 · 카드를 쌓는다
      const og = orbitGeom(), x = 24, y = og.cy + og.R * 0.62 + 86;
      eyebrow(ctx, `${korMD(N.night)}의 기록`, x, y, a0);
      narr.draw(ctx, x, y + 40, W - 48, { size: 19, keepBright: true, gapY: 8, oneLine: false });
      if (!leaving) drawChoices(ctx, Math.max(y + 180, H - 2 * 104 - 10 - 60), { x, w: W - 48, short: true });
    } else {
      // 글 + 버튼 블록 전체를 세로 가운데에 (다 나왔을 때 높이 기준이라 글이 나오는 동안 흔들리지 않는다)
      const x = Math.max(80, W * 0.1), nw = Math.min(540, W * 0.34), no = { size: 24, keepBright: true, gapY: 14, oneLine: false }; // 회고: 행성계 옆 좁은 칸이라 줄바꿈 유지
      const nh = narr.height(ctx, nw, no), btnH = 2 * BTN.h + BTN.gap, gapB = 44;
      const y = Math.max(H * 0.1, (H - (50 + nh + gapB + btnH)) / 2);
      eyebrow(ctx, `${korMD(N.night)}의 기록`, x, y, a0);
      narr.draw(ctx, x, y + 50, nw, no);
      if (!leaving) drawChoices(ctx, y + 50 + nh + gapB, { x, w: Math.min(420, W * 0.34) });
    }
    if (!narr.idle()) hint(ctx, '아무 키나 누르면 다음으로', t > 1.6);
    if (W >= 600 && !leaving) G.helpIcon(ctx, W, H, helpHover, RECAP_HELP);
  }

  // =========================================================
  // 결정: 내 별을 모두의 하늘에 보낼까? (엔딩 다음, 새 페이지)
  // =========================================================
  // 두 장의 선택 카드 (결정 페이지·회고 카드가 함께 쓴다). 내레이션이 끝나면 나타난다
  let choice = 0, cards = [], choices = null, mouse = { x: -1, y: -1 };
  const cardGrow = Motion.springs();
  // col 을 주면 그 세로 단에 위아래로 쌓는다 (회고: 오른쪽에 궤도가 있어서)
  // 출발하기 버튼처럼 단순한 알약 버튼. 자세한 설명은 마우스를 올리거나 꾹 누르면 나타난다
  //   col 을 주면 그 세로 단에 위아래로 쌓는다 (회고: 오른쪽에 궤도가 있어서 · 휴대폰)
  let press = null; const descA = [0, 0];
  const BTN = { h: 54, fs: 26, gap: 12 };
  function drawChoices(ctx, cy, col = null) {
    if (!col && W < 600) { col = { x: 24, w: W - 48 }; cy = Math.max(cy, H - 2 * BTN.h - BTN.gap - 110); } // 휴대폰: 위아래로 쌓는다
    const a = narr.idle() ? G.ease(narr.wait / 0.6) : 0;
    const fs = !col ? 23 : BTN.fs; // 가로로 나란한 버튼(결정 페이지)은 조금 더 작게
    G.font(ctx, fs, 700, true);
    const ws = choices.map((c) => ctx.measureText(c.title).width + 28 + 30 + 34); // 글자 + 좌우 여백 + 화살표
    const bw = Math.max(...ws, 180), h = BTN.h, gap = BTN.gap;
    cards = choices.map((c, i) => col ? { x: col.x, y: cy + i * (h + gap), w: bw, h } : { x: W / 2 - bw - gap / 2 + i * (bw + gap), y: cy, w: bw, h });
    if (a <= 0) return;
    const hov = cardAt(mouse.x, mouse.y), held = press && t - press.t0 > 0.42 ? press.i : -1;
    if (held >= 0 && !press.revealed) { press.revealed = true; Sound.reveal(); } // 꾹 눌러 설명이 열리는 순간
    cards.forEach((r, i) => {
      const on = i === choice, c = choices[i];
      const g = cardGrow.get(i, (on || hov === i) && !Motion.reduced ? M.MOTION.hover.card : 1, 1 / 60);
      const cxr = r.x + r.w / 2, cyr = r.y + r.h / 2;
      ctx.save(); ctx.globalAlpha = a;
      ctx.translate(cxr, cyr); ctx.scale(g, g); ctx.translate(-cxr, -cyr);
      if (on) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; G.glow(ctx, cxr, cyr, r.w * 0.7, 0.16, '#ffe66b'); ctx.restore(); }
      ctx.shadowColor = 'rgba(6,8,30,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
      ctx.fillStyle = on ? M.BUBBLE.them : 'rgba(255,255,255,0.1)';
      G.roundRect(ctx, r.x, r.y, r.w, r.h, r.h / 2); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      if (!on) { ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.2; G.roundRect(ctx, r.x, r.y, r.w, r.h, r.h / 2); ctx.stroke(); }
      const ink = on ? M.BUBBLE.themText : C.bright;
      // 세로로 쌓인 버튼은 왼쪽 정렬, 가로로 나란한 버튼은 화살표를 뺀 자리의 가운데
      if (col) G.text(ctx, c.title, r.x + 28, cyr + 8, { size: fs, weight: 700, color: ink, title: true, shadow: 0, alpha: a });
      else G.text(ctx, c.title, r.x + (r.w - 40) / 2 + 6, cyr + 7, { size: fs, weight: 700, color: ink, title: true, shadow: 0, alpha: a, align: 'center' });
      // 화살표 →
      const ax = r.x + r.w - 32 + (on ? 3 * Math.sin(t * 3) : 0);
      ctx.strokeStyle = ink; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(ax - 9, cyr); ctx.lineTo(ax + 8, cyr); ctx.moveTo(ax + 2, cyr - 6); ctx.lineTo(ax + 8, cyr); ctx.lineTo(ax + 2, cyr + 6); ctx.stroke();
      ctx.restore();
      descA[i] = G.lerp(descA[i], hov === i || held === i ? 1 : 0, 0.18);
    });
    // 자세한 설명: 버튼 옆(오른쪽에 자리가 있으면) 또는 아래에 떠오른다
    cards.forEach((r, i) => {
      const k = descA[i] * a; if (k < 0.02) return;
      const lines = choices[i].desc, fs = T.body, lh = fs * 1.5;
      G.font(ctx, fs, 500); const tw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 32, th = lines.length * lh + 22;
      let bx, by;
      if (col && r.x + r.w + 16 + tw < W - 16) { bx = r.x + r.w + 16; by = r.y + r.h / 2 - th / 2; }
      else { bx = G.clamp(r.x + r.w / 2 - tw / 2, 12, W - tw - 12); by = r.y + r.h + 10; }
      by += (1 - k) * 8;
      ctx.save(); ctx.globalAlpha = k;
      ctx.fillStyle = 'rgba(14,16,40,0.92)'; ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
      G.roundRect(ctx, bx, by, tw, th, 14); ctx.fill(); ctx.stroke();
      ctx.restore();
      lines.forEach((l, j) => G.text(ctx, l, bx + 16, by + 11 + lh * (j + 0.5) + fs * 0.35, { size: fs, weight: 500, color: 'rgba(246,241,236,0.9)', alpha: k, shadow: 0 }));
    });
    if (W < 600) hint(ctx, '꾹 누르면 설명 · 눌러서 고르기', true);
    else if (kind !== 'recap') hint(ctx, '← → 로 고르고 Enter · 마우스를 올리면 설명', true);
  }
  const choose = (i = choice) => { if (narr.idle()) { Sound.confirm(); choices[i].go(); } };
  function choiceKey(e) {
    if (t < 0.3) return;
    if (!narr.idle()) { narr.skip(); return; }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) { choice = 1 - choice; Sound.tap(); return; }
    if (e.code === 'Enter' || e.code === 'Space') choose();
  }
  const cardAt = (x, y) => cards.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);

  function backdropStars() { const r = G.rng('backdrop'); endStars = D.messages.map((m) => ({ m, delay: r() * 1.5 })); }
  function drawBackdrop(ctx, alpha) {
    skyFill(ctx, G.skyAt(1, 0.9));
    G.speckles(ctx, 0, 0, W, H * 0.85, t, 0.2);
    for (const s of endStars) { const k = G.ease((t - s.delay) / 1.4); if (k > 0) G.messageStar(ctx, s.m, endX(s.m.dayIndex), endY(s.m.hour), t, { alpha: k * alpha }); }
    ctx.fillStyle = 'rgba(5,6,24,0.45)'; ctx.fillRect(0, 0, W, H);
  }
  function enterDecide() {
    const n = ScreenArchive.count();
    backdropStars(); choice = 0;
    choices = [
      { title: '별 보내기', desc: ['누군가에게 “도착했어”를 남겨요.', '별이 되어 또 다른 하늘에 쌓여요.'], go: () => App.go('archive', { mode: 'compose' }) },
      { title: '바라보기만 할게요', desc: ['별을 남기지 않고', '다른 사람들의 별만 보고 갈게요.'], go: () => App.go('archive', { mode: 'look' }) },
    ];
    narr = new Narr(0.8)
      .push(`${D.nights.length}번의 밤, 한 가족의 걱정이 ${D.messages.length}개의 별이 되었습니다.`)
      .push(n ? `이 하늘에는 다른 사람들의 “도착했어”도 ${n}개 쌓여 있어요.` : '이 하늘에는 이제 다른 사람들의 “도착했어”가 쌓여 갑니다.')
      .push('오늘 돌아가는 길에, 당신도 누군가에게 별을 보내 볼까요?', { color: '#ffd6e0' });
  }
  function drawDecide(ctx) {
    drawBackdrop(ctx, 0.5);
    // 글을 버튼 바로 위로 내려 붙인다 (다 나왔을 때 높이 기준이라 글이 나오는 동안 움직이지 않는다)
    const bw = Math.min(900, W - 72), bx = (W - bw) / 2, by = H * 0.56, no = { size: 26, keepBright: true };
    const ny = Math.max(H * 0.18, by - 64 - narr.height(ctx, bw, no) + 26 * 0.5);
    eyebrow(ctx, 'MY STAR', bx, ny - 46, G.ease(t / 0.8));
    narr.draw(ctx, bx, ny, bw, no);
    drawChoices(ctx, by);
  }

  // =========================================================
  // 마무리: 모든 선택 뒤 짧은 응원 → 처음으로
  // =========================================================
  function enterFarewell(opts) {
    homeBtn = null; homeHover = false;
    backdropStars();
    narr = new Narr(1.6);
    if (opts.sent) narr.push('보낸 별은 또 다른 하늘에 남았어요.').push('오늘 밤에는 당신이 먼저 “도착했어”라고 말해 보세요.').push('누군가는 그 한마디를 기다리고 있을 테니까요.', { color: '#ffd6e0' });
    else narr.push('별을 남기지 않아도 괜찮아요.').push('당신의 귀갓길에도 누군가의 마음이 함께 걷고 있어요.').push('오늘도 무사히 도착하길 바랄게요.', { color: '#ffd6e0' });
    setTimeout(() => Sound.land('ending'), 600); // 마지막 화음
  }
  function drawFarewell(ctx) {
    drawBackdrop(ctx, 0.6);
    titleBlock(ctx, H * 0.24, G.ease(t / 1.2));
    // 가장 긴 문장 기준으로 문단을 가운데에 (제목과 축을 맞춘다)
    G.font(ctx, 26, 500);
    const bw = Math.min(W - 72, Math.max(...[...narr.lines, ...narr.queue].map((l) => ctx.measureText(l.s).width)));
    narr.draw(ctx, W / 2, H * 0.5, bw + 4, { size: 26, keepBright: true, center: true }); // 줄마다 가운데 정렬
    // 자료 출처
    const L = M.LOCATION;
    [`일몰 시각 · NOAA Global Monitoring Laboratory 태양 위치 계산식(General Solar Position Calculations), ${L.name}시(북위 ${L.lat}°, 동경 ${L.lon}°) 기준으로 날마다 계산`,
      `달의 모양 · 평균 삭망월 ${M.MOON.synodic}일, 기준 신월 2000년 1월 6일 18:14(UTC)로 근사    메시지 · 가족 카카오톡 단톡방 대화 내보내기에서 직접 선별`,
      '2026 데이터기반디자인스튜디오 · Final Project']
      .filter((l, i, all) => W >= 700 || i === all.length - 1) // 좁은 화면: 출처 두 줄은 생략하고 마지막 줄만
      .forEach((l, i) => { G.font(ctx, T.micro, 400); const fs = Math.max(8, Math.min(T.micro, T.micro * (W - 40) / ctx.measureText(l).width)); // 좁은 화면에선 글자를 줄여 한 줄에
        G.text(ctx, l, W / 2, (W >= 700 ? H - 150 : H - 102) + i * 24, { size: fs, color: '#cfd6f2', align: 'center', alpha: 0.8 * G.clamp((t - 2) / 1) }); });
    if (narr.idle()) drawHomeButton(ctx, G.ease(narr.wait / 0.6));
    else hint(ctx, '아무 키나 누르면 다음으로', t > 2);
  }
  // '처음으로' 버튼: 마지막 화면은 아무 키가 아니라 이 버튼(클릭 또는 Enter)으로만 처음으로 돌아간다
  let homeBtn = null, homeHover = false;
  const homeGrow = Motion.springs();
  function drawHomeButton(ctx, a) {
    const label = '처음으로 돌아가기', bh = 56;
    G.font(ctx, 26, 700, true);
    const bw = ctx.measureText(label).width + 92, bx = (W - bw) / 2, by = Math.min(H * 0.7, H - 210);
    homeBtn = { x: bx, y: by, w: bw, h: bh };
    if (a <= 0.01) return;
    const k = homeGrow.get('home', homeHover && !Motion.reduced ? M.MOTION.hover.card : 1, 1 / 60);
    ctx.save(); ctx.globalAlpha = a;
    ctx.translate(W / 2, by + bh / 2); ctx.scale(k, k); ctx.translate(-W / 2, -(by + bh / 2));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; G.glow(ctx, W / 2, by + bh / 2, bw * 0.7, homeHover ? 0.22 : 0.12, '#ffe66b'); ctx.restore();
    ctx.shadowColor = 'rgba(6,8,30,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fee500'; G.roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; // 버튼 그림자가 글자에 번지지 않게
    // 집 아이콘
    const ix = bx + 34, iy = by + bh / 2;
    ctx.strokeStyle = '#191919'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ix - 9, iy - 1); ctx.lineTo(ix, iy - 9); ctx.lineTo(ix + 9, iy - 1);
    ctx.moveTo(ix - 6.5, iy - 3); ctx.lineTo(ix - 6.5, iy + 8); ctx.lineTo(ix + 6.5, iy + 8); ctx.lineTo(ix + 6.5, iy - 3); ctx.stroke();
    G.text(ctx, label, ix + 20, iy + 4, { size: 26, weight: 700, color: '#191919', shadow: 0, alpha: a, title: true }); // Dongle 은 기준선이 낮아 보여 4px 올림
    ctx.restore();
  }
  const onHome = (x, y) => homeBtn && x >= homeBtn.x && x <= homeBtn.x + homeBtn.w && y >= homeBtn.y && y <= homeBtn.y + homeBtn.h;
  function farewellKey(e = {}) {
    if (t < 0.4 || narr.skip()) return;
    if (e.code === 'Enter' && narr.idle()) goHome(); // 다른 키로는 처음으로 가지 않는다 (버튼으로만)
  }
  function goHome() {
    // 다음 관람자를 위해 처음 상태로
    Sound.tap();
    App.state.walked.clear(); App.state.lastNight = null;
    App.go('intro');
  }

  // ---------- 입력: 아무 키나 (Esc·N은 전역에 넘긴다)
  function anyKey(e) {
    if (kind === 'prologue' || kind === 'ending') prologueKey();
    else if (kind === 'opening') openingKey();
    else if (kind === 'decide' || kind === 'recap') choiceKey(e || {});
    else if (kind === 'farewell') farewellKey(e || {});
  }
  S.onKey = (e, down) => {
    if (e.code === 'Escape' || e.code === 'Blur') return false; // M 도 '아무 키'로 쓴다 (App.keysTaken)
    if (!down) return true;
    // 답장을 쓰는 동안에는 키를 누르고 있어도 계속 타이핑된다
    if (e.repeat && !((kind === 'prologue' || kind === 'ending') && phase === 'compose' && shown < stages.length)) return true;
    if (kind === 'recap' && e.code === 'Digit0') { camReset(); return true; }
    anyKey(e);
    return true;
  };
  const hasChoices = () => kind === 'decide' || kind === 'recap';
  S.onDown = (x, y) => {
    if (hasChoices()) {
      const i = cardAt(x, y);
      if (i >= 0 && narr.idle()) { choice = i; press = { i, t0: t }; return; } // 떼는 순간 고른다 (꾹 누르면 설명만)
      if (kind === 'recap') { camDown(x, y); return; }
      if (!narr.idle()) narr.skip(); return;
    }
    if ((kind === 'prologue' || kind === 'ending') && phase === 'compose') return; // 답장은 키보드로만 쓴다
    if (kind === 'farewell') { if (!narr.idle()) narr.skip(); else if (onHome(x, y)) goHome(); return; }
    anyKey();
  };
  S.onUp = (x, y) => {
    if (press) { const p = press; press = null; if (t - p.t0 <= 0.42 && cardAt(x, y) === p.i) choose(p.i); return; }
    if (kind === 'recap' && cam.drag) {
      if (!camUp()) return;
      const h = bodyAt(x, y);
      if (h) { if (openMsgs.has(h.id)) { openMsgs.delete(h.id); Sound.closeMsg(); } else { openMsgs.add(h.id); Sound.openMsg(h.b.st.m); } return; }
      if (!narr.idle()) narr.skip();
    }
  };
  S.onCancel = () => { cam.drag = null; press = null; };
  // 누른 자리에서 가장 가까운 천체 (앞쪽 우선)
  function bodyAt(x, y) {
    let best = null, bd = Infinity;
    for (const h of bodyHits) { const d = Math.hypot(h.x - x, h.y - y) - h.b.d * 2; if (Math.hypot(h.x - x, h.y - y) <= Math.max(14, h.r) && d < bd) { bd = d; best = h; } }
    return best;
  }
  S.onWheel = (x, y, e) => { if (kind !== 'recap' || leaving) return false; camWheel(x, y, e); return true; };
  S.onMove = (x, y) => { if (kind === 'recap' && camMove(x, y)) { mouse = { x: -1, y: -1 }; return; } mouse = { x, y }; if (kind === 'recap' && !leaving) { helpHover = W >= 600 && G.helpHit(W, H, x, y); App.setCursor(bodyAt(x, y) || helpHover ? 'pointer' : ''); } if (kind === 'farewell') { const on = narr.idle() && onHome(x, y); if (on && !homeHover) Sound.tap(); homeHover = on; App.setCursor(on ? 'pointer' : ''); } if (hasChoices() && narr.idle()) { const i = cardAt(x, y); if (i >= 0 && i !== choice) { choice = i; Sound.tap(); } } };

  // 점검용: ScreenStory.debug(), ScreenStory.ff(3) → 3초 빨리 감기
  S.debug = () => ({ kind, phase, t: +t.toFixed(2), lines: narr.lines.length, queue: narr.queue.length, shown, typedIdx, open: [...openMsgs], hits: bodyHits.map((h) => [Math.round(h.x), Math.round(h.y), h.id]) });
  S.ff = (sec) => { for (let i = 0; i < sec * 30; i++) S.update(1 / 30); return S.debug(); };

  window.ScreenStory = S;
})();
