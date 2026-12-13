/* =========================================================
 * 화면 2. 하룻밤 — 귀갓길을 걷는다
 * 한 번 누르면 저절로 걷는다. 가로축 = 그 밤의 첫 메시지 30분 전 → 마지막 메시지 30분 뒤.
 * 메시지가 없는 시간은 빨리 지나가고(시간 압축), 부모님 메시지가 오면 멈춰 서서
 * '답장할까, 그냥 걸을까'를 고른다. 고르는 건 '척'일 뿐, 그 뒤에는 그날 실제로 한 일(데이터)이 보인다.
 * 결말은 그 밤의 결과(outcome)에 따라: 집 도착 / 픽업 / 외박 / 먼저 왔는데 빈 집 / 답 없음
 * ========================================================= */
(function () {
  const M = window.MAPPING, C = M.COLORS, G = window.Glow, T = M.TYPE, P = M.PALETTE;
  const MH0 = M.HOUR_START, MH1 = M.HOUR_END; // 별 높이 기준(모든 밤 공통)
  let H0 = MH0, H1 = MH1;                       // 이 밤의 걷기 구간 (enter 에서 정함)
  // 걷기 일정: 메시지 사이 간격과 상관없이 짧게. 초 단위
  const PACE = { lead: 0.5, tail: 0.5, startSec: 2.4, endSec: 2.2, gapMin: 0.8, gapMax: 2.6, gapPerHour: 0.9, mergeMin: 2, groupMin: 10, fast: 3, rewind: 2 };
  const S = {};
  const fb = new G.Feedback();

  let D, N, W = 0, H = 0, u = 1;
  let L, startX, endX, houseX, groundY, fh, nearItems = null;
  let p, t, camX, prevCamX, walkPhase, fast, everWalked, keyBack = false, rewindAmt = 0;
  let tau = 0, keys = [], total = 0, mode = 'idle', stopG = null, stopT = 0, choice = 0, choiceBtns = [], truth = null, groups = [], ending = null;
  let events, stars, bubbles, phoneGlow, phoneColor = '#ffffff', arrived, flashQ = new G.FlashQueue();
  let far, lamps, bokehs, fgBokeh, skyStars, replyBtn, bubbleRects;

  const hourAt = () => H0 + p * (H1 - H0);
  // ---------- 일정: tau(재생 초) → 시각. 열쇠 시각들(메시지)을 잇는 구간마다 부드럽게 (메시지 앞에서 느려진다)
  function buildSchedule() {
    const hs = [];
    for (const e of events) if (!hs.length || e.m.hour - hs.at(-1) > PACE.mergeMin / 60) hs.push(e.m.hour);
    H0 = Math.max(0, hs[0] - PACE.lead); H1 = Math.min(24, hs.at(-1) + PACE.tail);
    if (H1 - H0 < 1) H1 = Math.min(24, H0 + 1);
    keys = [{ h: H0, tau: 0 }];
    let at = PACE.startSec;
    hs.forEach((h, i) => {
      if (i) at += G.clamp(PACE.gapMin + (h - hs[i - 1]) * PACE.gapPerHour, PACE.gapMin, PACE.gapMax);
      keys.push({ h, tau: at });
    });
    at += PACE.endSec; keys.push({ h: H1, tau: at });
    total = at;
  }
  function hourAtTau(x) {
    if (x <= 0) return H0;
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1], b = keys[i];
      if (x <= b.tau) { const k = (x - a.tau) / (b.tau - a.tau); return G.lerp(a.h, b.h, 0.45 * k + 0.55 * G.smooth(k)); }
    }
    return H1;
  }
  function tauAtHour(h) { let lo = 0, hi = total; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (hourAtTau(mid) < h) lo = mid; else hi = mid; } return lo; }
  // 부모님 메시지 묶음(10분 안) = 멈춰 서는 자리. 확인만 하는 말(ack)뿐인 묶음은 멈추지 않는다
  function buildGroups() {
    groups = [];
    for (const e of events) {
      if (e.m.sender === 'me') continue;
      const g = groups.at(-1);
      if (g && e.m.hour - g.h0 <= PACE.groupMin / 60) { g.ms.push(e.m); g.h1 = e.m.hour; }
      else groups.push({ h0: e.m.hour, h1: e.m.hour, ms: [e.m], done: false });
    }
    groups = groups.filter((g) => g.ms.some((m) => !m.ack));
  }
  // 그날 실제로 한 일 (선택과 상관없이)
  function truthOf(g) {
    const rs = g.ms.filter((m) => m.replied && m.replyMin != null);
    if (rs.length) {
      const mn = Math.min(...rs.map((m) => m.replyMin));
      return mn <= 1 ? '그날의 나는 바로 답했어요' : `그날의 나는 ${Math.round(mn)}분 뒤에 답했어요`;
    }
    if (g.ms.some((m) => m.replied)) return '그날의 나는 답했어요';
    return '그날의 나는 답하지 않았어요';
  }
  // 결말: 그 밤의 결과(outcome)와 내 메시지로 정한다
  function endingOf(N) {
    const o = N.outcome || '', mine = N.mine || [];
    if (mine.some((m) => m.kind === '먼저' && m.type === '기다림')) return { kind: 'empty', line: '집에 먼저 왔는데, 아무도 없었어요', home: true, dark: true };
    if (o.includes('픽업')) { const who = o.startsWith('엄마') ? '엄마' : '아빠'; return { kind: 'pickup', who, line: `역 앞에서 ${who} 차를 탔어요`, home: false }; }
    if (o === '외박') return { kind: 'away', line: '오늘은 집에 들어가지 않았어요', home: false };
    if (o === '답 없음') return { kind: 'home', line: '답하지 않은 별을 데리고 집에 왔어요', home: true };
    if (o === '이미 집') return { kind: 'home', line: '이미 집이었어요', home: true };
    if (o.includes('늦음')) return { kind: 'home', line: '늦게, 혼자 집에 도착했어요', home: true };
    return { kind: 'home', line: '혼자 집에 도착했어요', home: true };
  }
  const hourToX = (h) => startX + (h - H0) / (H1 - H0) * (endX - startX);
  const xToHour = (x) => H0 + (x - startX) / (endX - startX) * (H1 - H0);
  const darkAt = (h) => G.smooth((h - N.sunset) / M.DUSK.fullDarkAfterHour);
  const darkX = (x) => darkAt(G.clamp(xToHour(x), H0 - 1, H1 + 1));
  const playerX = () => hourToX(hourAt());

  // ---------- 거리 만들기 (밤마다 같은 시드)
  function buildWorld() {
    u = H / 900;
    groundY = Math.round(H * 0.72);
    fh = Math.min(M.FIGURE.night.max, H * M.FIGURE.night.ratio);
    L = Math.max(W * 4.4, 5600 * u);
    startX = W * 0.36;
    houseX = L - W * 0.24;
    endX = houseX - 150 * u;
    const r = G.rng(N.night);
    nearItems = null; // 일러스트 거리는 그릴 때 만든다 (조각이 늦게 불러와질 수 있어서)

    far = Far.layout('far' + N.night, -200, L * 0.6 + W, u * M.FAR.scale); // 도형 도시 실루엣 (src/far.js)
    lamps = []; for (let x = startX - 200 * u; x < endX; x += M.STREETLIGHT.spacingPx * u) lamps.push({ x: x + r() * 30 * u });
    // 앞쪽의 큰 보케 (초점 밖, 카메라보다 빨리 지나간다)
    fgBokeh = Array.from({ length: 10 }, () => ({ x: r() * L * 1.6, y: H * (0.5 + r() * 0.55), r: (60 + r() * 100) * u, ph: r() * 10, color: P.bokeh[Math.floor(r() * P.bokeh.length)] }));
    bokehs = Array.from({ length: M.BOKEH.count }, () => ({
      x: r() * L, y: groundY - (30 + r() * 230) * u, r: (12 + r() * 30) * u, ph: r() * 10, v: (4 + r() * 10) * u, color: P.bokeh[Math.floor(r() * P.bokeh.length)],
    }));
    skyStars = Array.from({ length: 240 }, () => ({ x: -W + r() * (L + W), y: r() * groundY * 0.6, r: 0.4 + r() * 1.1, ph: r() * 10 }));
  }

  S.resize = (w, h, dpr) => {
    W = w; H = h; fb.resize(w, h, dpr);
    if (N) { const keepP = p; buildWorld(); p = keepP; camX = prevCamX = cam(); }
  };
  const cam = () => G.clamp(playerX() - W * 0.36, 0, L - W);

  S.enter = (opts = {}) => {
    D = App.data;
    N = D.nightMap[opts.key] || D.nights[0]; // 날짜가 없으면 기록 첫날
    W = App.W; H = App.H;
    buildWorld();
    t = 0; walkPhase = 0; fast = keyBack = false; everWalked = false; rewindAmt = 0;
    skyKey = '';
    events = N.messages.concat(N.mine || []).sort((a, b) => a.hour - b.hour).map((m) => ({ m, fired: false }));
    lastArrive = -99;
    buildSchedule(); buildGroups(); ending = endingOf(N);
    tau = 0; p = 0; mode = 'idle'; stopG = null; truth = null; choice = 0; choiceBtns = [];
    stars = []; bubbles = []; phoneGlow = 0; arrived = null; replyBtn = null; bubbleRects = [];
    flashQ.reset(); fb.clear();
    camX = prevCamX = cam();
    App.state.lastNight = N.night;
  };

  // ---------- 메시지 이벤트
  function spawnStar(m) {
    const px = playerX();
    const k = G.clamp((m.hour - MH0) / (MH1 - MH0)); // 메시지 시각 → 별의 높이 (늦을수록 높이, 모든 밤 공통)
    const r = G.rng(m.id + N.night);
    const jitter = m.burst ? 70 : 24;
    const ph = G.figurePhone(fh); // 별은 휴대폰에서 나온다
    const s = {
      m, wx: px + ph.x, wy: groundY - ph.y,
      sx0: px + ph.x, sy0: groundY - ph.y,
      tx: px + (r() - 0.3) * 120 * u, ty: G.lerp(groundY * 0.58, H * 0.12, k) + (r() - 0.5) * jitter * u,
      state: 'rise', t: 0, replied: false, slot: 0, a: 1,
    };
    stars.push(s);
    return s;
  }
  function fire(e) {
    const m = e.m;
    if (m.sender === 'me') {
      bubbles.push({ m, text: m.text, t: 0, life: 5.4, kind: 'me', time: m.time, first: m.kind === '먼저' });
      if (m.kind === '답장') pending().forEach((s, i) => { s.replied = true; s.repliedBy = m; s.replyT = -i * 0.1; if (s.state === 'follow') s.state = 'settled'; });
      return;
    }
    if (m.sender === 'dad') {
      phoneGlow = 1; phoneColor = M.STAR.dad.glowColor;
      spawnStar(m);
      Sound.message(m);
      bubbles.push({ m, text: m.text, t: 0, life: 6, kind: 'dad', time: m.time });
    } else {
      // 엄마: flash 큐로 (몰려 와도 초당 3회 이하)
      flashQ.push(() => {
        if (!e.fired) return false; // 그 사이 되감겨서 아직 오지 않은 메시지
        phoneGlow = 1; phoneColor = M.STAR.mom.glowColor;
        spawnStar(m);
        Sound.message(m); // flash 와 같은 큐 → 초당 3회 이하
        bubbles.push({ m, text: m.text, t: 0, life: m.burst ? 3.6 : 5.4, kind: 'mom', time: m.time });
      }, m.burst ? 0.85 : 1);
    }
  }
  // 되감기: 지금 시각보다 뒤에 온 메시지는 '아직 오지 않은' 상태로 되돌린다
  function unfireAfter(h) {
    for (const e of events) {
      if (e.fired && e.m.hour > h) {
        e.fired = false;
        Sound.unfire(e.m); // 거꾸로 들리는 짧은 종소리
        stars = stars.filter((s) => s.m !== e.m);
        for (const s of stars) if (s.repliedBy === e.m) { s.replied = false; s.repliedBy = null; s.replyT = null; }
        bubbles = bubbles.filter((b) => b.m !== e.m);
      }
    }
    for (const g of groups) if (g.done && g.h1 > h) g.done = false;
  }
  const pending = () => stars.filter((s) => !s.replied);
  // 멈춘 자리에서 고르기: 0 = 답장 보내기(관람자의 점선 말풍선), 1 = 그냥 걷기. 어느 쪽이든 다음엔 그날의 사실을 보여 준다
  function choose(i) {
    if (mode !== 'stop' || stopT < 0.5) return;
    choice = i;
    if (i === 0) {
      const hasMom = stopG.ms.some((m) => m.sender === 'mom');
      bubbles.push({ text: hasMom ? M.REPLY.mom : M.REPLY.dad, t: 0, life: 2.8, kind: 'viewer' }); // 관람자가 보낸 답장 (기록 아님, 별은 그대로)
      Sound.send();
    } else Sound.pass();
    Sound.focus(false);
    truth = { text: truthOf(stopG), t: 0 };
    stopG.done = true; mode = 'after'; stopT = 0;
  }

  // ---------- 도착 연출: 멈춤·확대 없이, 카메라가 위로 올라가며 별을 따라 하늘로
  //   riseAt 에 별이 떠오르기 시작하고, 카메라는 그 순간부터 panSec 동안 화면 높이만큼 위로 올라간다.
  //   거리(건물·땅·캐릭터)는 아래로 빠지고, 위쪽의 깊은 밤하늘이 드러난다. endAt 에 회고 카드로 (위로 밀리며 이어진다)
  const ARRIVE = { riseAt: 2.6, riseSec: 2.6, panSec: 3.2, endAt: 6.0 }; // riseAt 전까지 결말 한 줄을 보여 준다
  const camUp = () => (arrived ? H * 0.95 * G.smooth((arrived.t - ARRIVE.riseAt) / ARRIVE.panSec) : 0);
  // 회고 카드로: 카메라가 올라간 마지막 하늘(색·반짝임·별 자리)을 그대로 넘겨 회고가 그 위에서 시작한다
  const toRecap = () => {
    if (!arrived.rose) { arrived.rose = true; startAscend(); } // 일찍 넘겨도 별의 도착 자리는 정해 둔다
    const h = hourAt();
    App.go('story', {
      kind: 'recap', key: N.night, transition: 'fade',
      from: {
        deep: G.skyAt(1, 1).top, top: G.skyAt(darkAt(h), G.smooth((h - N.sunset - 2) / 4)).top,
        up: camUp() / H, off: camX * 0.3,
        // 집 창문 빛 (화면 좌표, 카메라가 올라간 만큼 아래)
        house: !ending.home ? null : { x: (houseX - camX) / W, y: (groundY - 250 * u + 250 * u * 0.42 + camUp()) / H, lights: houseLight(darkX(houseX), houseGrow()).map((l) => ({ ...l, r: l.r / H })) }, // 집에 가지 않은 밤은 집 빛 없음
        stars: stars.map((s) => ({ id: s.m.id, x: s.sx / W, y: s.sy / H, x1: s.ax1 / W, y1: s.ay1 / H, k: G.smooth((s.t - s.delay) / ARRIVE.riseSec) })),
      },
    });
  };
  function startAscend() {
    const n = stars.length, r = G.rng('ascend' + N.night);
    stars.forEach((s, i) => {
      s.state = 'ascend'; s.t = 0; s.delay = i * 0.06;
      s.ax0 = s.wx - camX; s.ay0 = s.wy;                     // 지금 화면 자리에서
      s.ax1 = W * (0.18 + 0.64 * (i + 0.5) / n) + (r() - 0.5) * 60 * u; // 위쪽 하늘에 고르게 흩어진 자리로
      s.ay1 = H * (0.1 + r() * 0.22); s.sway = (r() - 0.5) * 80 * u; // 회고 카드의 글(화면 40% 아래)과 겹치지 않는 높이
      s.sx = s.ax0; s.sy = s.ay0;
    });
  }

  // ---------- 업데이트
  let lastDt = 0.016, focusA = 0, lastArrive = -99;
  const GAP = () => M.WALK.arriveGapSec * (fast ? 1.15 : 1); // 메시지와 메시지 사이 최소 간격(초). 빨리 걸을 때 조금 더
  S.update = (dt) => {
    lastDt = dt;
    focusA = G.lerp(focusA, mode === 'stop' ? 1 : 0, Math.min(1, dt * (mode === 'stop' ? 2.2 : 3.5))); // 멈추면 서서히 어두워지고, 걸으면 빠르게 걷힌다
    t += dt;
    const rewinding = keyBack && !arrived && tau > 0;
    rewindAmt = G.clamp(rewindAmt + (rewinding ? dt * 4 : -dt * 3));
    if (truth) truth.t += dt;
    if (mode === 'stop' || mode === 'after') stopT += dt;
    if (mode === 'after' && stopT > 1.9) { mode = 'play'; truth = null; }
    const walking = mode === 'play' && !arrived && !rewinding;
    const move = (dTau) => {
      const p0 = p;
      tau = G.clamp(tau + dTau, 0, total);
      p = (hourAtTau(tau) - H0) / (H1 - H0);
      const before = Math.floor(walkPhase);
      // 다리는 일정한 빠르기 이상 돌지 않게 (시간이 압축되는 구간에서도 걸음은 자연스럽게)
      const dPh = (p - p0) * (endX - startX) / (fh * 0.42);
      walkPhase += Math.sign(dPh) * Math.min(Math.abs(dPh), dt * 2.6 * (fast ? 1.6 : 1));
      if (Math.floor(walkPhase) !== before) Sound.step(dTau < 0 ? 0.8 : fast ? 0.75 : 1, dTau < 0 ? { reverse: true } : undefined);
    };
    if (rewinding) {
      if (mode !== 'play') { mode = 'play'; stopG = null; truth = null; }
      move(-dt * PACE.rewind * (fast ? PACE.fast : 1));
      unfireAfter(hourAt());
    }
    if (walking) {
      // 메시지가 몰려 와도 한꺼번에 뜨지 않게: 직전 메시지 뒤 arriveGapSec 이 지나기 전엔 다음 메시지 바로 앞까지만 걷는다
      let d = dt * (fast ? PACE.fast : 1);
      const nx = events.find((e) => !e.fired);
      if (nx && t - lastArrive < GAP() && hourAtTau(Math.min(total, tau + d)) >= nx.m.hour - 1e-6) {
        let lo = 0, hi = d;
        for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (hourAtTau(Math.min(total, tau + mid)) < nx.m.hour - 1e-6) lo = mid; else hi = mid; }
        d = lo;
      }
      move(d);
    }
    // 소리: 되감기, 지금 하늘의 어두움에 맞춘 앰비언스 (도착하면 2.5초에 걸쳐 잦아든다)
    Sound.rewind(rewindAmt);
    Sound.ambience(darkAt(hourAt()), arrived ? Math.max(0, 1 - arrived.t / 2.5) : 1);
    const h = hourAt();
    for (const e of events) {
      if (e.fired || h < e.m.hour - 1e-6) continue;
      if (!rewinding && t - lastArrive < GAP()) break; // 한 번에 하나씩, 간격을 두고
      e.fired = true; fire(e); lastArrive = t;
      if (!rewinding) break;
    }
    // 멈춤: 묶음의 마지막 메시지가 오면 선다 (엄마 메시지는 flash 큐가 비면)
    if (mode === 'play' && !rewinding && !arrived) {
      const g = groups.find((g) => !g.done && h >= g.h1 - 1e-6 && events.every((e) => e.fired || e.m.hour > g.h1 + 1e-6));
      if (g) { mode = 'stop'; stopG = g; stopT = 0; choice = 0; Sound.focus(true); }
    }
    if (mode === 'stop' && flashQ.pending) stopT = Math.min(stopT, 0.2);
    flashQ.update(dt);
    phoneGlow = Math.max(0, phoneGlow - dt * 0.55);

    // 별
    const px = playerX();
    let slot = 0;
    for (const s of stars) {
      s.t += dt;
      if (s.state === 'rise') {
        const k = G.ease(s.t / 1.2);
        s.wx = G.lerp(s.sx0, s.tx, k); s.wy = G.lerp(s.sy0, s.ty, k);
        if (s.t >= 1.2) s.state = s.replied ? 'settled' : 'follow';
      } else if (s.state === 'follow') {
        // 답하지 않은 별은 깜빡이며 따라온다
        const tx = px - (70 + slot * 46) * u;
        s.wx = G.lerp(s.wx, tx, Math.min(1, dt * 2.2));
        s.wy = G.lerp(s.wy, s.ty + Math.sin(t * 1.3 + s.m.id) * 6 * u, Math.min(1, dt * 2));
        slot++;
      } else if (s.state === 'ascend') {
        const k = G.smooth((s.t - s.delay) / ARRIVE.riseSec);
        s.sx = G.lerp(s.ax0, s.ax1, k) + Math.sin(k * Math.PI) * s.sway;
        s.sy = G.lerp(s.ay0, s.ay1, k);
      }
      if (s.replyT != null) s.replyT += dt;
    }
    // 네 개를 넘으면 오래된 말풍선은 잘라 내지 않고 천천히 사라지게
    const keep = bubbles.length - 4;
    bubbles.forEach((b, i) => { if (i < keep && !b.dying) { b.dying = true; b.life = Math.min(b.life, b.t + BUB_OUT); } });
    for (const b of bubbles) if (mode !== 'stop' || b.kind === 'viewer' || b.t < 1.4 || b.dying) b.t += dt; // 멈춰 선 동안 받은 말은 사라지지 않는다
    bubbles = bubbles.filter((b) => b.t < b.life);

    // 도착
    if (tau >= total && mode === 'play' && !arrived) {
      arrived = { t: 0, said: false, rose: false };
      App.state.walked.add(N.night);
    }
    if (arrived) {
      arrived.t += dt;
      if (!arrived.said && arrived.t > 0.3) { arrived.said = true; Sound.tap(); }
      if (ending.kind === 'away') walkPhase += dt * 1.6; // 계속 걸어간다
      if (!arrived.rose && arrived.t > ARRIVE.riseAt) { arrived.rose = true; startAscend(); }
      if (arrived.t > ARRIVE.endAt) toRecap();
    }

    prevCamX = camX; camX = cam();
  };

  // 물음표 아이콘 안내
  let helpHover = false;
  const HELP = [
    { text: '조작 안내', size: 16, weight: 700, gap: 12 },
    { key: '스페이스바 · 클릭', desc: '출발 (저절로 걷다가 메시지에서 멈춤)' },
    { key: '← → · Enter', desc: '멈춘 자리에서 고르기 (답장 보내기 / 그냥 걷기)' },
    { key: '⌫ 누르고 있기', desc: '되감기' },
    { key: 'Shift 누르고 있기', desc: '빠르게' },
    { key: 'Esc · S', desc: '하늘 지도' },
    { text: '타임라인 색은 그날의 하늘 · 점은 메시지가 온 시각', size: 12.5, color: '#ffc4d2', section: true },
  ];

  // ---------- 그리기
  // 하늘: 가로 위치(= 시각)마다 위·가운데·지평선 색이 다르다.
  // 띠를 여러 개 그리면 경계가 줄무늬로 보여서, 작은 이미지(192×64)에 색을 계산한 뒤 화면 크기로 부드럽게 늘린다
  const skyCv = document.createElement('canvas'); skyCv.width = 192; skyCv.height = 64;
  const skyCtx = skyCv.getContext('2d'), skyImg = skyCtx.createImageData(192, 64);
  const rgbOf = (s) => s.match(/\d+/g).map(Number);
  let skyKey = '';
  function drawSky(ctx) {
    // 서 있는 동안(카메라가 그대로면) 다시 계산하지 않는다
    const key = Math.round(camX) + '|' + W;
    if (key !== skyKey) { skyKey = key; paintSky(); }
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(skyCv, 0, 0, W, groundY);
    ctx.restore();
  }
  function paintSky() {
    const cw = skyCv.width, chh = skyCv.height, d = skyImg.data;
    for (let x = 0; x < cw; x++) {
      const h = xToHour(camX + (x + 0.5) / cw * W);
      const c = G.skyAt(darkAt(h), G.smooth((h - N.sunset - 2) / 4));
      const top = rgbOf(c.top), mid = rgbOf(c.mid), hor = rgbOf(c.hor);
      for (let y = 0; y < chh; y++) {
        const f = (y + 0.5) / chh;
        const [a, b, k] = f < 0.45 ? [top, mid, f / 0.45] : f < 0.85 ? [mid, hor, (f - 0.45) / 0.4] : [hor, hor, 0];
        const i = (y * cw + x) * 4;
        d[i] = a[0] + (b[0] - a[0]) * k; d[i + 1] = a[1] + (b[1] - a[1]) * k; d[i + 2] = a[2] + (b[2] - a[2]) * k; d[i + 3] = 255;
      }
    }
    skyCtx.putImageData(skyImg, 0, 0);
  }

  function drawSkyStars(ctx) {
    const dNow = darkAt(hourAt());
    // 금빛 반짝임 (해질녘부터 서서히)
    G.speckles(ctx, 0, 0, W, groundY * 0.95, t, 0.1 + 0.45 * dNow, P.speckle, camX * 0.3);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const s of skyStars) {
      const sx = s.x - camX; if (sx < -10 || sx > W + 10) continue;
      const a = darkX(s.x) * (0.4 + 0.35 * Math.sin(t * 0.9 + s.ph));
      if (a > 0.02) G.dot(ctx, sx, s.y, s.r, a, '#fff6ea');
    }
    ctx.restore();
    // 달: 월령 → 형태. 해 진 뒤에만
    G.moon(ctx, W * 0.84, H * 0.15, 26 * u, N.moon_age, dNow);
  }


  function drawCity(ctx) {
    // 먼 건물 (시차 0.55): 아파트·탑·상가 실루엣. 하늘에 묻히는 옅은 푸른빛, 초점 밖이라 살짝 흐리게
    const fx = camX * 0.55;
    Motion.blurLayer(ctx, 'night-far', M.MOTION.blur.far, W, H, (c) => {
      for (const b of far) {
        const sx = b.x - fx; if (sx > W + 100 || sx + b.w < -100) continue;
        Far.draw(c, b, sx, groundY, darkX(camX + sx + b.w / 2), t);
      }
    });
    // 지평선 안개 (분홍빛이 건물 아래를 감싼다)
    const hc = G.skyAt(darkAt(hourAt())).hor;
    const fog = ctx.createLinearGradient(0, groundY - 260 * u, 0, groundY);
    fog.addColorStop(0, G.rgba('#ffffff', 0)); fog.addColorStop(1, hc.replace('rgb', 'rgba').replace(')', ',0.7)'));
    ctx.fillStyle = fog; ctx.fillRect(0, groundY - 260 * u, W, 260 * u);
    // 가까운 건물: 일러스트 조각이 있으면 그것으로 (길 건너편, 시차 NEAR.parallax)
    if (Near.ready) {
      const par = M.NEAR.parallax, nx = camX * par;
      if (!nearItems) nearItems = Near.layout('near' + N.night, -300, L * par + W + 300, H);
      const vis = [];
      for (const it of nearItems) { const sx = it.x - nx; if (sx < W + 60 && sx + it.w > -60) vis.push({ it, sx }); }
      Near.draw(ctx, vis, groundY, W, H, (sx) => darkX(camX + sx));
    }
  }
  // 앞 보케: 가장 가까운 층. 크게 흐리고, 카메라보다 1.6배 빨리
  function drawForeground(ctx) {
    const d = darkAt(hourAt()); if (d < 0.05) return;
    Motion.blurLayer(ctx, 'night-fg', M.MOTION.blur.fg, W, H, (c) => {
      for (const b of fgBokeh) {
        const span = L * 1.6, x = ((b.x - camX * 1.6) % span + span) % span - 200;
        if (x < -300 || x > W + 300) continue;
        G.bokeh(c, x, b.y + Math.sin(t * 0.25 + b.ph) * 10 * u, b.r, 0.1 * d, b.color);
      }
    }, 'lighter');
  }

  function drawLampsAndBokeh(ctx) {
    // 가로등: 캐릭터가 걷는 쪽 보도에 (땅을 그린 다음이라 받침과 바닥의 빛이 보인다)
    const lh = fh * M.STREETLIGHT.heightPerFigure;
    for (const l of lamps) {
      const sx = l.x - camX; if (sx < -lh * 0.6 || sx > W + lh * 0.2) continue;
      G.streetLamp(ctx, sx, groundY + 4 * u, lh, darkX(l.x));
    }
    // 흐린 보케 (같은 밤을 걷는 사람들)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const b of bokehs) {
      const x = b.x - camX + Math.sin(t * 0.2 + b.ph) * b.v * 3;
      if (x < -60 || x > W + 60) continue;
      const d = darkX(b.x);
      G.bokeh(ctx, x, b.y + Math.sin(t * 0.3 + b.ph) * 6 * u, b.r, 0.05 + 0.2 * d, b.color);
    }
    ctx.restore();
  }

  // 집 창문 빛: 도착하면 화면 가득 번진다 (회고 카드도 같은 빛을 이어받는다)
  const houseGrow = () => (arrived && ending.home && !ending.dark ? G.ease(arrived.t / 2.4) : 0);
  const houseLight = (d, grow) => [
    { r: (120 + grow * Math.max(W, H) * 0.7) * u, a: 0.25 + 0.35 * d + grow * 0.45, color: '#ffc9a8' },
    { r: 140 * u, a: 0.3 * d + grow * 0.4, color: '#ffe2b8' },
  ];
  function drawHouse(ctx) {
    if (!ending.home) return; // 픽업·외박인 밤에는 길 끝에 집이 없다
    const sx = houseX - camX; if (sx < -500 || sx > W + 500) return;
    const w = 300 * u, h = 250 * u, x = sx - w / 2, y = groundY - h;
    const d = darkX(houseX);
    ctx.fillStyle = G.vgrad(ctx, y - 110 * u, groundY, P.building.near.day, P.building.near.night, d);
    ctx.fillRect(x, y, w, h + 40 * u);
    ctx.beginPath(); ctx.moveTo(x - 30 * u, y + 2); ctx.lineTo(sx, y - 110 * u); ctx.lineTo(x + w + 30 * u, y + 2); ctx.closePath(); ctx.fill();
    const wy = y + h * 0.42, grow = houseGrow();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (!ending.dark) for (const l of houseLight(d, grow)) G.glow(ctx, sx, wy, l.r, l.a, l.color);
    ctx.restore();
    if (ending.dark) G.dot(ctx, sx, wy, 30 * u, 0.9, '#1a1a33'); // 아무도 없는 집: 불 꺼진 창
    else G.dot(ctx, sx, wy, 30 * u, 0.5 + 0.5 * Math.max(d, grow), '#fff0d8');
  }

  function drawGround(ctx) {
    const d = darkAt(hourAt());
    // 땅: 지평선 색이 스며든 위쪽 → 깊은 남색 아래쪽
    const hc = G.skyAt(d).hor;
    const gg = ctx.createLinearGradient(0, groundY, 0, H);
    gg.addColorStop(0, G.mix(G.mix(P.ground.day[0], P.ground.night[0], d), hc, 0.25));
    gg.addColorStop(0.35, G.mix(P.ground.day[0], P.ground.night[0], d));
    gg.addColorStop(1, G.mix(P.ground.day[1], P.ground.night[1], d));
    ctx.fillStyle = gg; ctx.fillRect(0, groundY, W, H - groundY);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, groundY, W, 1);
    // 흐린 횡단보도 줄무늬
    const ry = groundY + (H - groundY) * 0.36, sp = 200 * u;
    for (let x = Math.floor(camX / sp) * sp; x < camX + W; x += sp) {
      const g2 = ctx.createLinearGradient(0, ry, 0, ry + 16 * u);
      g2.addColorStop(0, 'rgba(255,255,255,0.13)'); g2.addColorStop(1, 'rgba(255,255,255,0.02)');
      ctx.fillStyle = g2; G.roundRect(ctx, x - camX, ry, 130 * u, 16 * u, 8 * u); ctx.fill();
    }
  }

  // 일몰 표시: 그날 해가 진 자리. 건물 앞을 지나는 점선 + 위쪽 라벨(알약 모양)
  function drawSunsetLine(ctx) {
    const sx = hourToX(N.sunset) - camX;
    if (N.sunset < H0 || N.sunset > H1 || sx < -120 || sx > W + 120) return;
    const top = H * 0.17, label = `일몰 ${Data.fmtHour(N.sunset)}`;
    // 점선: 어두운 그림자 위에 밝은 선 (밝은 건물 앞에서도 보이게)
    G.dashedLine(ctx, sx, top + 18, sx, groundY, 'rgba(20,16,48,0.35)', 3, [4, 6]);
    G.dashedLine(ctx, sx, top + 18, sx, groundY, 'rgba(255,236,242,0.95)', 1.5, [4, 6]);
    G.dot(ctx, sx, groundY, 4, 1, '#ffd3dd');
    // 라벨
    G.font(ctx, 15, 700);
    const tw = ctx.measureText(label).width, pw = tw + 34, ph = 32, px = sx - pw / 2, py = top - ph / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(10,8,40,0.35)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#ffd3dd'; G.roundRect(ctx, px, py, pw, ph, ph / 2); ctx.fill();
    ctx.restore();
    G.dot(ctx, px + 14, top, 4.5, 1, '#ff7f9f'); // 지는 해
    G.text(ctx, label, px + 24, top + 5.5, { size: 15, weight: 700, color: '#3a1d35', shadow: 0 });
  }

  function drawFigure(ctx, sx, gy) {
    const pulse = pending().length ? 0.35 + 0.25 * Math.sin(t * 3) : 0;
    const opt = { phoneGlow, phoneColor, pulse, dark: darkAt(hourAt()) };
    if (arrived && ending.kind === 'away') {
      // 외박: 길 끝에 집이 없다. 멈추지 않고 계속 걸어 화면 밖으로 (집이 아닌 곳으로)
      const fwd = G.ease(arrived.t / 3.2) * W * 0.5;
      return G.figure(ctx, sx + fwd, gy, fh, walkPhase, opt);
    }
    if (arrived && ending.kind === 'pickup' && arrived.t > 1.6) {
      // 픽업: 차에 타며 사라진다
      ctx.save(); ctx.globalAlpha = 1 - G.ease((arrived.t - 1.6) / 0.6);
      const f = G.figure(ctx, sx, gy, fh, walkPhase, opt); ctx.restore(); return f;
    }
    return G.figure(ctx, sx, gy, fh, walkPhase, opt);
  }
  // 픽업: 아빠 차가 오른쪽에서 와서 캐릭터 앞에 서고, 태운 뒤 왼쪽(지나온 길)으로 떠난다
  //   차 그림은 오른쪽을 보므로 뒤집어 그린다. 전조등·후미등은 밤일수록 코드로 켠다
  function drawPickup(ctx, sx) {
    if (!arrived || ending.kind !== 'pickup') return;
    const C = Near.car, tt = arrived.t;
    const h = fh * 0.62, w = C ? h * C.img.width / C.img.height : 240 * u;
    const stop = sx - w * 0.3;                                  // 뒷문이 캐릭터 앞에 오도록
    const come = G.ease(tt / 1.4), go = tt > 2.6 ? Math.pow((tt - 2.6) / 1.6, 2) : 0;
    const x = G.lerp(W + 60 * u, stop, come) - go * (stop + w + 80 * u);
    if (x > W + 80 * u || x + w < -80 * u) return;
    const gy = groundY + 18 * u, d = darkAt(hourAt());
    if (!C) return;
    ctx.save();
    ctx.translate(x + w, gy - h); ctx.scale(-1, 1);              // 왼쪽을 보게
    // 바닥 그림자
    ctx.fillStyle = 'rgba(10,10,30,0.28)'; ctx.beginPath(); ctx.ellipse(w / 2, h, w * 0.48, 6 * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(C.img, 0, 0, w, h);
    if (d > 0.01) { ctx.globalAlpha = d; ctx.drawImage(C.night, 0, 0, w, h); ctx.globalAlpha = 1; }
    // 불빛: 전조등(앞 = 화면 왼쪽)과 후미등. 낮에도 살짝, 밤에는 번진다
    const on = 0.35 + 0.65 * d, [hx, hy] = C.head, [tx, ty] = C.tail;
    ctx.globalCompositeOperation = 'lighter';
    G.glow(ctx, hx * w, hy * h, 26 * u, 0.9 * on, '#fff6dc');
    G.glow(ctx, hx * w + 70 * u, hy * h + 10 * u, 140 * u, 0.28 * on * d + 0.04, '#fff1c9');
    G.glow(ctx, tx * w, ty * h, 18 * u, 0.8 * on, '#ff6b6b');
    ctx.restore();
    // 전조등이 비추는 길 (뒤집지 않은 좌표계에서 차 앞쪽 = 왼쪽)
    if (d > 0.05) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x - 80 * u, gy + 4 * u); ctx.scale(1, 0.16);
      G.glow(ctx, 0, 0, 220 * u, 0.3 * d, '#fff1c9');
      ctx.restore();
    }
  }

  function drawStars(ctx, fctx, sky = false) {
    for (const s of stars) {
      if ((s.state === 'ascend') !== sky) continue;
      const sx = sky ? s.sx : s.wx - camX, sy = sky ? s.sy : s.wy;
      if (sx < -80 || sx > W + 80 || s.a <= 0) continue;
      const steady = s.state === 'settled' || s.state === 'ascend';
      const boost = s.replyT != null && s.replyT > 0 ? 1 + 1.2 * Math.exp(-s.replyT * 2.5) : 1;
      G.messageStar(ctx, s.m, sx, sy, t, { alpha: s.a, steady, glowBoost: boost, scale: s.state === 'follow' ? 1.25 : 1.1 });
      // 잔상 레이어에도 (빛의 궤적)
      if (fctx && (s.state === 'follow' || s.state === 'rise')) G.glow(fctx, sx, sy, (s.m.sender === 'mom' ? 12 : 7) * u, 0.06 * s.a, M.STAR[s.m.sender].glowColor);
    }
  }

  // 카카오톡 시각 표기: 18:50 → 오후 6:50
  function kakaoTime(hhmm) {
    let [hh, mm] = hhmm.split(':').map(Number);
    const ap = hh < 12 || hh === 24 ? '오전' : '오후';
    hh = hh % 12 || 12;
    return `${ap} ${hh}:${String(mm).padStart(2, '0')}`;
  }

  const BUB_IN = 0.75, BUB_OUT = 0.9; // 12/13: 천천히 떠오르고, 천천히 사라진다
  function drawBubbles(ctx, fig, sx) {
    bubbleRects = [];
    let y = fig.headY - 6;
    const k = Math.max(0.9, u);
    const visible = bubbles.slice(-6).reverse();
    let live = 0;
    visible.forEach((b, i) => {
      const dimT = 1 - Math.min(live, 3) * 0.16; if (!b.dying) live++;
      b.dim = b.dim == null ? dimT : G.lerp(b.dim, dimT, Math.min(1, lastDt * 5)); // 뒤로 밀릴 때 밝기도 부드럽게
      const kin = G.ease(b.t / BUB_IN), kout = G.smooth(G.clamp((b.life - b.t) / BUB_OUT));
      const a = Math.min(kin, kout) * b.dim;
      y += (1 - kin) * 16; // 아래에서 살짝 떠오르며 나타난다
      const me = b.kind === 'me' || b.kind === 'viewer', viewer = b.kind === 'viewer';
      const rect = G.bubble(ctx, me ? sx - 10 : sx + 14, y, App.mask(b.text), a, {
        size: 18 * k, maxW: 320 * k, me, ghost: viewer,
        name: viewer ? '관람자의 답장' : me ? null : (b.kind === 'dad' ? '아빠' : '엄마'),
        time: b.time ? kakaoTime(b.time) : null,
        glow: b.kind === 'mom' ? 2 : 1,
      });
      if (rect) { bubbleRects.push(rect); y = rect.y - 10; }
    });
  }

  // 멈춘 자리: 캐릭터 주변만 남기고 어둡게 (빛이 캐릭터로 모인다)
  function drawFocus(ctx, sx) {
    if (focusA < 0.01) return;
    const cx = sx, cy = groundY - fh * 0.5, r0 = fh * 0.38, r1 = Math.max(W, H) * 0.55;
    ctx.save();
    const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    g.addColorStop(0, 'rgba(4,5,22,0)'); g.addColorStop(0.2, `rgba(4,5,22,${0.5 * focusA})`); g.addColorStop(0.55, `rgba(4,5,22,${0.76 * focusA})`); g.addColorStop(1, `rgba(4,5,22,${0.86 * focusA})`);
    ctx.fillStyle = g; ctx.fillRect(-W, -H, W * 3, H * 3);
    ctx.globalCompositeOperation = 'lighter';
    G.glow(ctx, cx, cy, fh * 0.8, 0.16 * focusA, '#ffe2c8');
    ctx.restore();
  }

  // 멈춘 자리: 두 갈래 버튼 (답장 보내기 / 그냥 걷기). 고른 뒤에는 그날의 사실 한 줄
  function drawChoice(ctx, sx) {
    choiceBtns = [];
    const y = groundY + 22 * u;
    if (mode === 'stop' && stopT > 0.5) {
      const a = G.ease((stopT - 0.5) / 0.3), labels = ['답장 보내기', '그냥 걷기'];
      G.font(ctx, 21, 700, true);
      const ws = labels.map((l) => ctx.measureText(l).width + 44), gap = 14, h = 44;
      let x = sx - (ws[0] + ws[1] + gap) / 2;
      labels.forEach((l, i) => {
        const on = choice === i, r = { x, y, w: ws[i], h };
        ctx.save(); ctx.globalAlpha = a;
        ctx.shadowColor = 'rgba(6,8,30,0.4)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
        ctx.fillStyle = on ? M.BUBBLE.them : 'rgba(12,15,42,0.7)'; G.roundRect(ctx, x, y, ws[i], h, h / 2); ctx.fill();
        ctx.restore();
        if (!on) { ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2; G.roundRect(ctx, x, y, ws[i], h, h / 2); ctx.stroke(); ctx.restore(); }
        G.text(ctx, l, x + ws[i] / 2, y + h / 2 + 7, { size: 21, weight: 700, color: on ? M.BUBBLE.themText : C.bright, align: 'center', alpha: a, shadow: 0, title: true });
        choiceBtns.push(r); x += ws[i] + gap;
      });
      G.text(ctx, '← → 고르고 Enter, 또는 클릭', sx, y + h + 26, { size: T.caption, color: 'rgba(246,241,236,0.7)', align: 'center', alpha: a });
    }
    if (truth) {
      const a = G.ease(truth.t / 0.3) * (1 - G.smooth((truth.t - 1.5) / 0.4));
      G.text(ctx, truth.text, sx, y + 30, { size: T.lead, weight: 700, color: '#ffd6e0', align: 'center', alpha: a, shadow: 12 });
    }
  }

  function drawHud(ctx) {
    const h = hourAt(), d = (h - N.sunset) * 60;
    // 위: 날짜(제목) · 시계(가장 크게)
    G.text(ctx, Data.fmtDate(N.night), 36, 58, { size: T.title, weight: 700, color: C.bright, title: true });
    G.text(ctx, `일몰 ${Data.fmtHour(N.sunset)} · 월령 ${N.moon_age.toFixed(1)}일 · 아빠 ${N.dad_count} · 엄마 ${N.mom_count} · 나 ${(N.mine || []).length}`, 36, 104, { size: T.body, color: 'rgba(246,241,236,0.8)' });
    G.text(ctx, Data.fmtHour(h), W - 36, 78, { size: T.clock, weight: 300, color: C.bright, align: 'right' });
    if (rewindAmt > 0.01) G.text(ctx, '◀◀ 되감는 중', W - 36, 140, { size: T.body, weight: 700, color: '#cfe0ff', align: 'right', alpha: rewindAmt * (0.7 + 0.3 * Math.sin(t * 6)) });
    G.text(ctx, d < 0 ? `해 지기 ${Math.round(-d)}분 전` : `해 진 지 ${Math.round(d)}분`, W - 36, 110, { size: T.body, weight: 600, color: d < 0 ? 'rgba(246,241,236,0.85)' : '#ffc4d2', align: 'right' });

    // 아래: 타임라인. 막대 자체가 그날 하늘색(낮 → 해질녘 → 밤)
    const bx0 = 56, bx1 = W - 56, by = H - 92, th = 10;
    const bxAt = (hh) => bx0 + (hh - H0) / (H1 - H0) * (bx1 - bx0); // 이 밤의 걷기 구간
    const tg = ctx.createLinearGradient(bx0, 0, bx1, 0);
    for (let hh = H0; hh <= H1 + 1e-6; hh += 0.25) {
      const c = G.skyAt(darkAt(hh), G.smooth((hh - N.sunset - 2) / 4));
      tg.addColorStop((hh - H0) / (H1 - H0), G.mix(c.mid, c.hor, 0.35));
    }
    ctx.save();
    ctx.fillStyle = 'rgba(5,7,24,0.45)';
    G.roundRect(ctx, bx0 - 10, by - th / 2 - 10, bx1 - bx0 + 20, th + 20, (th + 20) / 2); ctx.fill();
    ctx.fillStyle = tg; ctx.globalAlpha = 0.4;
    G.roundRect(ctx, bx0, by - th / 2, bx1 - bx0, th, th / 2); ctx.fill();
    ctx.globalAlpha = 1;
    const cx = bxAt(h);
    ctx.save(); ctx.beginPath(); ctx.rect(bx0 - 2, by - 20, cx - bx0 + 2, 40); ctx.clip();
    G.roundRect(ctx, bx0, by - th / 2, bx1 - bx0, th, th / 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
    G.roundRect(ctx, bx0, by - th / 2, bx1 - bx0, th, th / 2); ctx.stroke();
    ctx.restore();
    // 시각 눈금
    const span = H1 - H0, every = span <= 4 ? 1 : span <= 9 ? 2 : 3;
    for (let hh = Math.ceil(H0); hh <= Math.floor(H1); hh++) {
      const x = bxAt(hh), major = hh % every === 0;
      ctx.fillStyle = `rgba(246,241,236,${major ? 0.7 : 0.3})`;
      ctx.fillRect(x - 0.5, by + th / 2 + 6, 1, major ? 8 : 5);
      if (major) G.text(ctx, `${hh}시`, x, by + 40, { size: T.caption, weight: 600, color: h >= hh ? C.bright : 'rgba(246,241,236,0.6)', align: 'center' });
    }
    // 일몰
    const ssx = bxAt(N.sunset);
    ctx.fillStyle = '#ffd3dd'; ctx.fillRect(ssx - 1, by - 22, 2, 34);
    G.text(ctx, `일몰 ${Data.fmtHour(N.sunset)}`, ssx, by - 30, { size: T.caption, weight: 700, color: '#ffd3dd', align: 'center' });
    // 메시지
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const e of events) {
      const x = bxAt(e.m.hour), a = e.fired ? 1 : 0.5;
      if (e.m.sender === 'me') { G.dot(ctx, x, by, 3, a, '#ffffff'); }
      else if (e.m.sender === 'dad') { G.glow(ctx, x, by, 12, 0.5 * a, M.STAR.dad.glowColor); G.dot(ctx, x, by, 4.5, a, M.STAR.dad.color); }
      else { G.glow(ctx, x, by, 16, 0.7 * a, M.STAR.mom.glowColor); G.dot(ctx, x, by, 3.5, a, M.STAR.mom.color); }
    }
    // 현재 위치
    G.glow(ctx, cx, by, 34, 0.75, '#ffffff');
    ctx.restore();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, by, 12, 0, Math.PI * 2); ctx.stroke();
    G.dot(ctx, cx, by, 6.5, 1, '#ffffff');

    G.helpIcon(ctx, W, H, helpHover, HELP);
  }

  S.draw = (ctx) => {
    const up = camUp();
    if (up > 0.5) drawUpperSky(ctx, up);
    // 거리 전체(하늘 띠·건물·땅·캐릭터)는 카메라가 올라간 만큼 아래로
    ctx.save(); ctx.translate(0, up);
    drawSky(ctx);
    drawSkyStars(ctx);
    drawCity(ctx);
    drawHouse(ctx);
    drawGround(ctx);
    drawLampsAndBokeh(ctx);

    const sx = playerX() - camX;
    if (!arrived) {
      // 잔상 레이어: 이전 프레임을 감쇠시키고 카메라 이동만큼 민다
      const fctx = fb.step(camX - prevCamX, M.WALK.trailDecay);
      fctx.globalCompositeOperation = 'lighter';
      if (mode === 'play') {
        G.glow(fctx, sx, groundY - fh * 0.42, fh * 0.3, 0.007, '#ffe6d6');
        G.glow(fctx, sx, groundY - 4, fh * 0.2, 0.022, '#ffc4cf');
      }
      drawStars(ctx, fctx); fb.drawTo(ctx);
    } else drawStars(ctx, null);

    const fig = drawFigure(ctx, sx, groundY);
    drawForeground(ctx);
    drawSunsetLine(ctx); // 일몰 표시는 건물·캐릭터보다 앞에
    drawPickup(ctx, sx);
    drawFocus(ctx, sx);
    drawBubbles(ctx, fig, sx);
    drawChoice(ctx, sx);
    ctx.restore();

    // 하늘로 올라가는 별 (화면 좌표)
    if (arrived) drawStars(ctx, null, true);

    // flash (엄마)
    const fl = flashQ.level();
    if (fl > 0.002) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,214,228,${fl * 0.22})`; ctx.fillRect(0, 0, W, H);
      G.glow(ctx, fig.phx, fig.phy + up, Math.max(W, H) * 0.55, fl * 1.1, '#ffc2d4');
      ctx.restore();
    }

    if (rewindAmt > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(120,150,255,${0.08 * rewindAmt})`; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(220,230,255,${0.05 * rewindAmt})`;
      const off = (t * 220) % 6;
      for (let y = off; y < H; y += 6) ctx.fillRect(0, y, W, 1);
      ctx.restore();
    }
    // 화면 글자(날짜·시계·타임라인)는 카메라가 올라가기 시작하면 서서히 사라진다
    const hudA = arrived ? 1 - G.smooth((arrived.t - ARRIVE.riseAt) / 0.8) : 1;
    if (hudA > 0.01) {
      if (hudA < 1) ctx.filter = `opacity(${hudA.toFixed(2)})`;
      drawHud(ctx);
      ctx.filter = 'none';
    }
    if (mode === 'idle') {
      const a = 0.55 + 0.35 * Math.sin(t * 2.2);
      G.text(ctx, '스페이스바나 화면을 누르면 출발합니다', sx, groundY + 54, { size: T.lead, weight: 600, color: C.bright, align: 'center', alpha: a });
    }
    // 결말 한 줄
    if (arrived) {
      const a = G.ease((arrived.t - 0.3) / 0.6) * (1 - G.smooth((arrived.t - ARRIVE.riseAt - 0.4) / 0.8));
      if (a > 0.01) G.text(ctx, ending.line, W / 2, H * 0.3, { size: T.title, weight: 700, color: C.bright, align: 'center', alpha: a, shadow: 18, title: true });
    }
  };

  // 카메라가 올라가며 드러나는 위쪽 하늘: 깊은 밤 → 거리 하늘의 윗색으로 이어지는 그라디언트 + 반짝임
  function drawUpperSky(ctx, up) {
    const h = hourAt(), top = G.skyAt(darkAt(h), G.smooth((h - N.sunset - 2) / 4)).top, deep = G.skyAt(1, 1).top;
    const g = ctx.createLinearGradient(0, 0, 0, up + 2);
    g.addColorStop(0, deep); g.addColorStop(1, top);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, up + 2);
    G.speckles(ctx, 0, 0, W, up, t, 0.5, P.speckle, camX * 0.3);
  }

  // ---------- 입력
  const inRect = (r, x, y) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const start = () => { if (mode !== 'idle') return; mode = 'play'; everWalked = true; };
  S.onDown = (x, y) => {
    if (arrived) { if (arrived.t > 0.8) toRecap(); return; }
    if (G.helpHit(W, H, x, y)) return;
    if (mode === 'stop') { const i = choiceBtns.findIndex((r) => inRect(r, x, y)); if (i >= 0) choose(i); return; }
    start();
  };
  S.onUp = () => {};
  S.onMove = (x, y) => {
    helpHover = G.helpHit(W, H, x, y);
    if (mode === 'stop') { const i = choiceBtns.findIndex((r) => inRect(r, x, y)); if (i >= 0) choice = i; }
  };
  S.onKey = (e, down) => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { fast = down; return true; }
    if (e.code === 'Backspace') { keyBack = down; return true; } // 누르고 있는 동안 걸어온 길을 되감는다
    if (e.code === 'Blur') { fast = keyBack = false; return true; }
    if (!down || e.repeat) return e.code === 'Space';
    if (arrived) { if ((e.code === 'Space' || e.code === 'Enter') && arrived.t > 0.8) toRecap(); return e.code === 'Space' || e.code === 'Enter'; }
    if (mode === 'stop') {
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { choice = 1 - choice; Sound.tap(); return true; }
      if (e.code === 'Digit1') { choose(0); return true; }
      if (e.code === 'Digit2') { choose(1); return true; }
      if (e.code === 'Space' || e.code === 'Enter') { choose(choice); return true; }
    }
    if (e.code === 'Space' || e.code === 'Enter') { start(); return true; }
    return false;
  };

  // 시연·점검용: 콘솔에서 ScreenNight.jump(22) → 22시 직전으로 (지난 메시지는 조용히 건너뜀)
  S.jump = (hour) => {
    tau = tauAtHour(G.clamp(hour, H0, H1)); p = (hourAtTau(tau) - H0) / (H1 - H0);
    for (const e of events) if (e.m.hour < hour) e.fired = true;
    for (const g of groups) if (g.h1 < hour) g.done = true;
    if (mode === 'idle') { mode = 'play'; everWalked = true; }
    camX = prevCamX = cam(); fb.clear();
  };
  S.debug = () => ({ mode, tau, total, H0, H1, ending: ending.kind, stops: groups.length, hour: hourAt(), stars: stars.length, pending: pending().length, flashQueue: flashQ.pending, flashLevel: flashQ.level(), fired: events.filter((e) => e.fired).length });

  S.endingOf = endingOf; // 회고(궤도)도 같은 결말 분류를 쓴다
  window.ScreenNight = S;
})();
