/* =========================================================
 * 사운드 — 모든 소리를 Web Audio API로 직접 합성한다 (소리 파일 없음)
 * 1단계: 엔진(리미터·잔향) · 음소거(M) · 메시지 알림음
 * 2단계: 배경 음악 — 노이즈 없이, 몽글한 패드 화음 + 걸음마다 울리는 피아노 멜로디
 *
 * 모든 음은 D장조 펜타토닉(D E F# A B) 위에 있어 메시지 알림음과도 어울린다.
 *
 * 메시지 알림음 (mapping.js SOUND)
 *   보낸 사람 → 음색: 아빠 = 짧고 맑은 단음 '팅' / 엄마 = 부드럽게 번지는 두 음 '띠-링'
 *   글자 수   → 울림 길이와 잔향 양 (별 크기와 같은 규칙)
 *   해 진 뒤 도착 → 음높이가 펜타토닉 한 칸씩 내려간다 (같은 "어디야"도 11월엔 더 낮게)
 *   몰림      → 겹쳐 울리되 동시에 최대 3개 (화면 flash 와 같은 큐로 초당 3회 이하)
 * 배경 음악 (SOUND.music)
 *   화음 진행 → 계속 같은 음이 울리지 않도록 6~8초마다 다음 화음으로 넘어간다. 각 음은 천천히 차올랐다 사라지며
 *               조금씩 엇갈려 들어온다. 해 진 뒤 경과(dark)에 따라 진행이 바뀐다:
 *               낮 D–G–Bm–A → 해질녘 G–D/F#–Em–A → 밤 Bm–G–Em–F#m → 깊은 밤 Em–Bm–G–A
 *   걸음      → 발이 닿을 때마다 낮은 음역(D3~B3)의 부드러운 피아노 한 음. 알림음(E4~A5)과 겹치지 않는다.
 *               밤이 깊을수록 드문드문
 *   되감기    → 화음이 살짝 늘어지고, 멜로디가 거꾸로(서서히 커지는 소리로) 되돌아간다
 *
 * 음소거(M)는 모든 소리를 멈춘다 (오디오 자체를 일시정지).
 * 스피커 시연 기준: 저음(140Hz 아래)은 자르고, 리미터로 갑자기 큰 소리를 막는다.
 * 브라우저 정책상 첫 클릭·키 입력 뒤에 소리가 켜진다.
 * ========================================================= */
(function () {
  const M = window.MAPPING;
  const S = M.SOUND;
  const Sound = window.Sound = { ctx: null, muted: false };
  try { Sound.muted = localStorage.getItem(S.storageKey) === '1'; } catch (e) { /* 저장소 없음 */ }

  let bus = null;          // 실시간 재생용 출력 묶음
  const voices = [];       // 지금 울리는 메시지 소리 (동시 발음 제한)
  const hzOf = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  // ---------- 출력 묶음: 소리 → [건조 / 잔향] → 마스터 → 저음 컷 → 리미터 → 스피커
  function impulse(ctx, sec) {
    const n = Math.round(ctx.sampleRate * sec), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        lp += 0.25 * ((Math.random() * 2 - 1) - lp); // 고음을 덜어 낸 부드러운 잔향
        d[i] = lp * Math.pow(1 - t, 3.2) * (i < 40 ? i / 40 : 1);
      }
    }
    return buf;
  }
  function makeBus(ctx, out) {
    const master = ctx.createGain(); master.gain.value = S.volume;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = S.highpassHz; hp.Q.value = 0.7;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.25;
    master.connect(hp); hp.connect(lim); lim.connect(out);
    const verb = ctx.createConvolver(); verb.buffer = impulse(ctx, S.reverbSec);
    const verbIn = ctx.createGain(); verbIn.gain.value = 1;
    verbIn.connect(verb); verb.connect(master);
    const dry = ctx.createGain(); dry.connect(master);
    return { ctx, master, dry, verbIn };
  }
  const gainNode = (ctx, v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filt = (ctx, type, hz, q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };

  // ---------- 종소리 한 음: 배음마다 사인파 + 감쇠 envelope
  // partials: [배수, 크기, 감쇠 길이 비율]
  function bell(B, t0, hz, o) {
    const { ctx } = B;
    const v = ctx.createGain(); v.gain.value = o.gain;
    const tone = filt(ctx, 'lowpass', o.lowpass || 7000);
    v.connect(tone); tone.connect(B.dry);
    const send = gainNode(ctx, o.verb); tone.connect(send); send.connect(B.verbIn);
    let end = t0;
    for (const [ratio, amp, dk] of o.partials) {
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.value = hz * ratio;
      if (o.detune) osc.detune.value = (Math.random() - 0.5) * o.detune;
      const g = ctx.createGain();
      const d = o.dur * dk, te = t0 + o.attack + d;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(amp, t0 + o.attack);
      g.gain.exponentialRampToValueAtTime(0.0001, te);
      osc.connect(g); g.connect(v);
      osc.start(t0); osc.stop(te + 0.05);
      end = Math.max(end, te);
    }
    return { gain: v, end };
  }

  // ---------- 메시지 → 소리 값
  const lenNorm = (len) => Math.max(0, Math.min(1, ((len || 8) - M.LENGTH.min) / (M.LENGTH.max - M.LENGTH.min)));
  function semitones(m) {
    if (!m || m.hour == null || !m.night) return 0;
    const min = (m.hour - Data.Astro.sunset(m.night)) * 60;
    const step = Math.round(Math.max(0, Math.min(S.pitch.scale.length - 1, min / S.pitch.minutesPerStep)));
    return S.pitch.scale[step];
  }
  function messageVoice(B, t0, m, gainMul = 1) {
    const L = lenNorm(m.length), st = semitones(m);
    const P = m.sender === 'dad' ? S.dad : S.mom;
    const hz = P.baseHz * Math.pow(2, st / 12);
    const dur = P.decay[0] + (P.decay[1] - P.decay[0]) * L;
    const verb = P.verb + S.verbByLength * L;
    const g = S.messageGain * gainMul;
    const parts = [];
    if (m.sender === 'dad') {
      parts.push(bell(B, t0, hz, { gain: g, dur, attack: 0.003, verb, partials: P.partials, lowpass: 6500 }));
    } else {
      parts.push(bell(B, t0, hz, { gain: g * 0.8, dur: dur * 0.45, attack: 0.012, verb, partials: P.partials, lowpass: 5000, detune: 6 }));
      parts.push(bell(B, t0 + P.gap, hz * Math.pow(2, P.interval / 12), { gain: g, dur, attack: 0.015, verb: verb * 1.15, partials: P.partials, lowpass: 5000, detune: 6 }));
    }
    return { parts, end: Math.max(...parts.map((p) => p.end)), hz, st };
  }

  // =========================================================
  // 2단계: 배경 음악 — 우주 같은 앰비언스 + 40초 피아노 루프 (D장조, 72BPM, 12마디)
  //   앰비언스: 아주 작게 숨 쉬는 바람(걸러 낸 갈색 잡음) · 먼 곳의 높은 사인 반짝임 · 낮은 지속음
  //             모두 7초짜리 긴 잔향(공간)을 지나간다. 밤이 깊을수록 앰비언스가 조금 커지고 피아노는 둥글어진다
  //   피아노: 왼손 = 화음을 펼친 8분음 반주 / 오른손 = 느린 멜로디. 한 바퀴(40초)마다 조금씩 다르게
  //           (박자를 살짝 흔들고, 가끔 음을 빼거나 위 옥타브를 겹친다)
  //   걸음: 발이 닿을 때 지금 마디의 화음 음 하나를 작게 (반주와 늘 어울린다)
  // =========================================================
  const MU = S.music;
  const BEAT = 60 / MU.bpm, BAR = BEAT * 4, LOOP = BAR * MU.chords.length;
  // 한 바퀴의 음 목록: [시작(초), midi, 세기, 길이(초), 손]
  function loopEvents() {
    const ev = [];
    MU.chords.forEach((ch, b) => {
      const t0 = b * BAR;
      // 왼손: 8분음 자리 [0, 2, 3, 5, 6] 에 화음 음을 펼친다 (베이스 → 위로 → 되돌아옴)
      [[0, 0, 0.9, 2.6], [2, 1, 0.55, 1.4], [3, 2, 0.5, 1.2], [5, 3, 0.45, 1.2], [6, 2, 0.42, 1.0]].forEach(([e8, k, v, len]) => {
        if (ch[k] != null) ev.push([t0 + e8 * BEAT / 2, ch[k], v, len * BEAT, 'L']);
      });
    });
    for (const [bar, beat, midi, len] of MU.melody) ev.push([bar * BAR + beat * BEAT, midi, 0.8, len * BEAT, 'R']);
    return ev.sort((a, b) => a[0] - b[0]);
  }
  const EVENTS = loopEvents();

  function makeMusic(B) {
    const { ctx } = B;
    // 공간: 긴 잔향 + 느린 메아리 (음악·앰비언스 전용)
    const space = ctx.createConvolver(); space.buffer = impulse(ctx, MU.spaceSec);
    const spaceIn = gainNode(ctx, 1), spaceOut = gainNode(ctx, MU.spaceGain);
    spaceIn.connect(space); space.connect(spaceOut); spaceOut.connect(B.master);
    B.spaceIn = spaceIn; // 반응음도 같은 공간으로
    const dl = ctx.createDelay(2), fb = gainNode(ctx, MU.echoFeedback), dlf = filt(ctx, 'lowpass', 1800), dlIn = gainNode(ctx, 1);
    dl.delayTime.value = BEAT * 1.5; // 점4분 메아리
    dlIn.connect(dl); dl.connect(dlf); dlf.connect(fb); fb.connect(dl); dlf.connect(spaceIn); dlf.connect(B.dry);
    // 피아노 묶음: 크기(장면) → 둥글기(밤) → 건조 · 잔향 · 공간 · 메아리
    const out = gainNode(ctx, 0), lp = filt(ctx, 'lowpass', MU.pianoLowpass, 0.5);
    out.connect(lp); lp.connect(B.dry);
    const sv = gainNode(ctx, MU.pianoVerb); lp.connect(sv); sv.connect(B.verbIn);
    const ss = gainNode(ctx, MU.pianoSpace); lp.connect(ss); ss.connect(spaceIn);
    const se = gainNode(ctx, MU.pianoEcho); lp.connect(se); se.connect(dlIn);
    // 앰비언스
    const amb = gainNode(ctx, 0); amb.connect(spaceIn); const ambDry = gainNode(ctx, 0.35); amb.connect(ambDry); ambDry.connect(B.dry);
    const A = MU.amb, srcs = [];
    // 바람: 갈색 잡음을 띠 필터로 걸러 느리게 오르내리게 (좌우 따로)
    const nb = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate), nd = nb.getChannelData(0);
    let br = 0; for (let i = 0; i < nd.length; i++) { br = (br + 0.02 * (Math.random() * 2 - 1)) / 1.02; nd[i] = br * 3.2; }
    for (const [pan, rate, f0, lfoHz] of [[-0.7, 1, 520, 0.031], [0.7, 0.93, 760, 0.023]]) {
      const n = ctx.createBufferSource(); n.buffer = nb; n.loop = true; n.playbackRate.value = rate;
      const bp = filt(ctx, 'bandpass', f0, 0.7), g = gainNode(ctx, A.wind);
      const lfo = ctx.createOscillator(); lfo.frequency.value = lfoHz; const lg = gainNode(ctx, f0 * 0.5); lfo.connect(lg); lg.connect(bp.frequency);
      const glfo = ctx.createOscillator(); glfo.frequency.value = lfoHz * 1.7; const gg = gainNode(ctx, A.wind * 0.6); glfo.connect(gg); gg.connect(g.gain);
      n.connect(bp); bp.connect(g);
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(amb); } else g.connect(amb);
      srcs.push(n, lfo, glfo);
    }
    // 먼 반짝임: 아주 높은 사인 두 쌍이 천천히 나타났다 사라진다
    for (const [midi, lfoHz, ph] of [[86, 0.05, 0], [93, 0.037, 2], [90, 0.029, 4]]) {
      const o = ctx.createOscillator(); o.frequency.value = hzOf(midi); o.detune.value = (Math.random() - 0.5) * 8;
      const g = gainNode(ctx, 0), lfo = ctx.createOscillator(); lfo.frequency.value = lfoHz;
      const lg = gainNode(ctx, A.shimmer); lfo.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(amb); srcs.push(o, lfo);
      lfo.start(ctx.currentTime + ph);
    }
    // 낮은 지속음 (D3 + A3), 숨 쉬듯
    const dlp = filt(ctx, 'lowpass', 420), dg = gainNode(ctx, A.drone); dlp.connect(dg); dg.connect(amb);
    for (const [midi, det] of [[50, -5], [57, 4], [62, 0]]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hzOf(midi); o.detune.value = det; o.connect(dlp); srcs.push(o); }
    const dlfo = ctx.createOscillator(); dlfo.frequency.value = 0.045; const dlg = gainNode(ctx, A.drone * 0.7); dlfo.connect(dlg); dlg.connect(dg.gain); srcs.push(dlfo);
    srcs.forEach((s) => { try { s.start(); } catch (e) { /* 이미 시작 */ } });
    return { ctx, B, out, lp, amb, spaceIn, origin: null, idx: 0, loops: 0, level: 0, dark: 0.5, bend: 0, duck: 1 };
  }
  // 피아노 한 음: 망치 소리(짧은 고음) + 배음마다 다른 속도로 사라지는 사인. 손을 떼면(len) 댐퍼로 줄어든다
  function pianoNote(mu, t0, midi, vel, len, gain) {
    const { ctx } = mu, hz = hzOf(midi);
    const v = gainNode(ctx, 0.0001), lp = filt(ctx, 'lowpass', 900 + 2600 * vel * Math.pow(hz / 440, 0.3), 0.3);
    v.connect(lp); lp.connect(mu.out);
    const tau = Math.max(0.9, 3.4 - (midi - 48) * 0.06); // 낮은 음일수록 길게 울린다
    const peak = gain * vel, off = t0 + len, end = off + 0.9;
    v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
    v.gain.setTargetAtTime(peak * 0.0001, t0 + 0.006, tau);
    v.gain.setTargetAtTime(0.0001, off, 0.28); // 댐퍼
    for (const [r, a, dk, det] of [[1, 1, 1, -3], [1, 0.45, 1, 4], [2, 0.42, 0.5, 0], [3, 0.16, 0.32, 1], [4.01, 0.07, 0.22, 0]]) {
      const o = ctx.createOscillator(); o.frequency.value = hz * r; o.detune.value = det;
      const g = gainNode(ctx, a);
      if (dk < 1) { g.gain.setValueAtTime(a, t0); g.gain.setTargetAtTime(a * 0.02, t0 + 0.01, tau * dk); }
      o.connect(g); g.connect(v); o.start(t0); o.stop(end);
    }
  }
  function scheduleMusic(mu, until) {
    if (mu.origin == null) mu.origin = mu.ctx.currentTime + 0.1;
    for (let guard = 0; guard < 64; guard++) {
      const e = EVENTS[mu.idx], at = mu.origin + mu.loops * LOOP + e[0];
      if (at > until) return;
      if (at > mu.ctx.currentTime - 0.02 && mu.level > 0.02) {
        const r = G_rand(mu.loops * 997 + mu.idx);
        const hand = e[4], odd = mu.loops % 2 === 1;
        const skip = hand === 'L' ? r < 0.1 : r < 0.06;
        if (!skip) {
          const swing = (r - 0.5) * 0.03;
          const vel = e[2] * (0.85 + 0.3 * r) * (hand === 'R' ? 1 - 0.25 * mu.dark : 1 - 0.1 * mu.dark);
          pianoNote(mu, at + swing, e[1], vel, e[3], hand === 'R' ? MU.melodyGain : MU.leftGain);
          if (hand === 'R' && odd && r > 0.55) pianoNote(mu, at + swing + 0.012, e[1] + 12, vel * 0.5, e[3] * 0.8, MU.melodyGain * 0.6); // 두 번째 바퀴엔 가끔 위 옥타브
        }
      }
      mu.idx++; if (mu.idx >= EVENTS.length) { mu.idx = 0; mu.loops++; }
    }
  }
  const G_rand = (seed) => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };
  function setMusic(mu, level, dark, bend = 0, tc = 1.2) {
    const t = mu.ctx.currentTime;
    mu.out.gain.setTargetAtTime(level * mu.duck, t, tc);
    mu.amb.gain.setTargetAtTime(Math.min(1, level * 1.4 + 0.25) * (MU.amb.level + MU.amb.byDark * dark) * (level > 0.02 ? 1 : 0), t, tc * 1.5);
    // 밤이 깊을수록 피아노가 둥글고 어둡게, 되감기 중엔 더 먹먹하게
    mu.lp.frequency.setTargetAtTime(MU.pianoLowpass * (1 - 0.35 * dark) * (1 - 0.55 * bend), t, tc);
    mu.level = level; mu.dark = dark; mu.bend = bend;
  }

  // 피아노 한 음 (몽글한 전자 피아노 느낌): 사인 + 살짝 어긋난 사인 + 약한 2배음, 부드러운 필터
  // reverse: 서서히 커지다 뚝 끊기는 소리 (되감기)
  function keyNote(B, t0, midi, gain, o = {}) {
    const { ctx } = B, hz = hzOf(midi), dur = o.dur || MU.noteDecay;
    const v = gainNode(ctx, 0.0001);
    const lp = filt(ctx, 'lowpass', o.lowpass || MU.noteLowpass, 0.4);
    v.connect(lp); lp.connect(B.dry);
    const send = gainNode(ctx, MU.noteVerb); lp.connect(send); send.connect(B.verbIn);
    if (o.reverse) {
      v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(gain, t0 + 0.28); v.gain.linearRampToValueAtTime(0.0001, t0 + 0.31);
    } else {
      v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(gain, t0 + 0.012); v.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }
    const end = t0 + (o.reverse ? 0.32 : dur) + 0.05;
    for (const [ratio, amp, det] of [[1, 1, -4], [1, 0.6, 5], [2, 0.35, 0], [3, 0.1, 0]]) { // 낮은 음도 작은 스피커에서 들리도록 2·3배음
      const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = hz * ratio; osc.detune.value = det;
      const g = gainNode(ctx, amp); osc.connect(g); g.connect(v);
      osc.start(t0); osc.stop(end);
    }
  }

  // 되감겨서 '아직 오지 않은' 상태로 돌아간 메시지: 그 메시지 음이 거꾸로
  function unfireBlip(B, t0, m) {
    const P = m && m.sender === 'dad' ? S.dad : S.mom;
    const midi = 69 + 12 * Math.log2(P.baseHz * Math.pow(2, semitones(m) / 12) / 440);
    keyNote(B, t0, midi, S.messageGain * 0.3, { reverse: true, lowpass: 3000 });
  }

  // ---------- 실시간 재생
  let music = null, lastStep = 0, lastScene = null;
  const scene = { level: 0, dark: 0.5, bend: 0 };
  const running = () => Sound.ctx && Sound.ctx.state === 'running';
  const ready = () => running() && !Sound.muted;
  function ensure() {
    if (Sound.ctx) return Sound.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    Sound.ctx = new AC();
    bus = makeBus(Sound.ctx, Sound.ctx.destination);
    music = makeMusic(bus);
    setMusic(music, scene.level, scene.dark, 0, 2);
    if (Sound.muted) Sound.ctx.suspend();
    return Sound.ctx;
  }
  // 첫 클릭·키 입력에서 오디오 시작 (음소거 중이면 시작하지 않는다)
  Sound.unlock = () => { const c = ensure(); if (c && c.state === 'suspended' && !Sound.muted) c.resume(); };

  // m: 메시지(sender, length, hour, night). opts.gain: 배율 (인트로처럼 배경에서 울릴 때 작게)
  Sound.message = (m, opts = {}) => {
    if (!ready()) return null;
    const ctx = Sound.ctx, t0 = ctx.currentTime + 0.01;
    while (voices.length >= S.maxVoices) {
      const old = voices.shift();
      for (const p of old.parts) { p.gain.gain.cancelScheduledValues(t0); p.gain.gain.setTargetAtTime(0, t0, 0.04); }
    }
    const v = messageVoice(bus, t0, m, opts.gain ?? 1);
    voices.push(v);
    setTimeout(() => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); }, (v.end - ctx.currentTime + 0.1) * 1000);
    return v;
  };

  // 화면이 바뀔 때: 그 화면에서 배경 음악을 얼마나 틀지 (main.js 가 부른다). 화면이 바뀌면 바람이 한 번 스친다
  Sound.scene = (name) => {
    scene.level = MU.scenes[name] ?? 0; scene.bend = 0;
    if (MU.sceneDark[name] != null) scene.dark = MU.sceneDark[name];
    if (music) { music.duck = 1; setMusic(music, scene.level, scene.dark, 0, 1.5); }
    lastScene = name;
  };
  // 매 프레임: 지금 하늘의 어두움 (하룻밤·인트로가 부른다). level 을 주면 그 화면 안에서 크기 조절(도착 뒤 잦아듦 등)
  Sound.ambience = (dark, level) => {
    scene.dark = dark; if (level != null) scene.level = level;
    if (!music || !ready()) return;
    if (Math.abs(music.dark - dark) > 0.01 || music.level !== scene.level || music.bend !== scene.bend) setMusic(music, scene.level, dark, scene.bend);
  };
  // 매 프레임 (main.js): 앞으로 0.6초 안의 피아노 음을 미리 예약한다
  Sound.tick = () => {
    if (!music || !ready()) return;
    scheduleMusic(music, Sound.ctx.currentTime + 0.6);
  };
  // 발이 닿을 때마다: 신발 소리 (뒤꿈치 '탁' + 앞꿈치 '슥'). 왼발·오른발이 조금씩 좌우·높낮이가 다르다
  //   opts.reverse: 되감기 중 — 소리가 거꾸로(서서히 커지다 끊김)
  let noiseBuf = null, foot = 0;
  function stepNoise(ctx) {
    if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate && noiseBuf.__ctx === ctx) return noiseBuf;
    const n = Math.round(ctx.sampleRate * 0.5), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.06 ? 1.6 : 1); // 가끔 튀는 알갱이 = 바닥의 모래
    b.__ctx = ctx; noiseBuf = b; return b;
  }
  function footstep(B, t0, gain, o = {}) {
    const { ctx } = B, buf = stepNoise(ctx), side = (foot++ % 2) ? 1 : -1, vary = 0.85 + Math.random() * 0.3;
    const out = gainNode(ctx, 1);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = side * 0.12; out.connect(p); p.connect(B.dry); } else out.connect(B.dry);
    const send = gainNode(ctx, 0.12); out.connect(send); send.connect(B.verbIn);
    // [시작, 띠 중심 Hz, Q, 크기, 길이]: 뒤꿈치(둔탁) → 앞꿈치(살짝 끌림)
    const parts = [[0, MU.stepTone * vary * (side > 0 ? 1 : 0.92), 1.1, 1, 0.075], [0.05 + Math.random() * 0.02, MU.stepTone * 2.1 * vary, 0.8, 0.45, 0.09]];
    for (const [dt, hz, q, a, len] of parts) {
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
      const bp = filt(ctx, 'bandpass', hz, q), lp = filt(ctx, 'lowpass', 3200), g = gainNode(ctx, 0.0001), t = t0 + dt, pk = gain * a;
      if (o.reverse) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + len); g.gain.linearRampToValueAtTime(0.0001, t + len + 0.01); }
      else { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len); }
      src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(out);
      src.start(t, Math.random() * 0.4); src.stop(t + len + 0.03);
    }
    // 바닥에 닿는 낮은 '툭' (작은 스피커에서도 들리게 170Hz 근처)
    const th = ctx.createOscillator(), tg = gainNode(ctx, 0.0001);
    th.frequency.setValueAtTime(190 * vary, t0); th.frequency.exponentialRampToValueAtTime(120, t0 + 0.06);
    tg.gain.setValueAtTime(0.0001, t0); tg.gain.exponentialRampToValueAtTime(gain * 0.5, t0 + 0.005); tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);
    th.connect(tg); tg.connect(out); th.start(t0); th.stop(t0 + 0.1);
  }
  Sound.step = (gainMul = 1, opts = {}) => {
    if (!ready()) return;
    const now = Sound.ctx.currentTime;
    if (now - lastStep < MU.stepGapSec) return; // 빨리 걸어도 너무 촘촘해지지 않게
    lastStep = now;
    footstep(bus, now + 0.005, MU.stepGain * gainMul * (0.8 + Math.random() * 0.2) * (1 - 0.3 * scene.dark), { reverse: opts.reverse });
  };
  // 되감기 정도 0→1: 피아노가 먹먹해진다
  Sound.rewind = (amount) => {
    const b = Math.round(amount * 10) / 10;
    if (b === scene.bend) return;
    scene.bend = b;
    if (music && ready()) setMusic(music, scene.level, scene.dark, b);
  };
  Sound.unfire = (m) => { if (ready()) unfireBlip(bus, Sound.ctx.currentTime + 0.01, m); };
  // =========================================================
  // 3단계: 답장 쓰기 · 보내기 · 별이 올라가기 · 닿기 (모두 노이즈 없는 사인 음)
  // =========================================================
  const T3 = S.reply;
  // 짧고 둥근 한 음 (keyNote 보다 짧고 가볍게)
  function pluck(B, t0, midi, gain, decay, lowpass = 2400, verb = 0.3) {
    const { ctx } = B, hz = hzOf(midi);
    const v = gainNode(ctx, 0.0001), lp = filt(ctx, 'lowpass', lowpass, 0.4);
    v.connect(lp); lp.connect(B.dry);
    const send = gainNode(ctx, verb); lp.connect(send); send.connect(B.verbIn);
    v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(gain, t0 + 0.006); v.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    for (const [r, a] of [[1, 1], [2, 0.22]]) {
      const o = ctx.createOscillator(); o.frequency.value = hz * r; const g = gainNode(ctx, a);
      o.connect(g); g.connect(v); o.start(t0); o.stop(t0 + decay + 0.05);
    }
  }
  const now = () => Sound.ctx.currentTime + 0.01;
  let lastTick = 0;

  // 답장 한 글자: 키를 누를 때마다 작은 오르골 음이 오르내리며 짧은 선율이 된다
  function typeSound(B, t0, i) {
    const sc = T3.typeScale, k = i % (sc.length * 2 - 2), idx = k < sc.length ? k : sc.length * 2 - 2 - k;
    pluck(B, t0, sc[idx], T3.typeGain, 0.32, 2600, 0.25);
  }
  Sound.type = (i) => { if (ready()) typeSound(bus, now(), i); };
  // 내레이션이 한 글자씩 써질 때: 아주 작은 '톡' (너무 촘촘하지 않게)
  Sound.narrate = () => {
    if (!ready() || !T3.narrate) return;
    const t = Sound.ctx.currentTime;
    if (t - lastTick < T3.narrateGapSec) return;
    lastTick = t;
    const sc = T3.narrateScale;
    pluck(bus, now(), sc[Math.floor(Math.random() * sc.length)], T3.narrateGain, 0.14, 1800, 0.15);
  };
  // 휴대폰 진동: 낮고 둥근 '웅-웅' 두 번 (거친 잡음 없이)
  Sound.vibrate = () => { if (ready()) vibrateSound(bus, now()); };
  function vibrateSound(B, t0) {
    const { ctx } = B;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 190;
    const lp = filt(ctx, 'lowpass', 520), g = gainNode(ctx, 0.0001);
    o.connect(lp); lp.connect(g); g.connect(B.dry);
    for (let k = 0; k < 2; k++) {
      const a = t0 + k * 0.32;
      g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(T3.vibrateGain, a + 0.04);
      g.gain.setValueAtTime(T3.vibrateGain, a + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, a + 0.24);
    }
    o.start(t0); o.stop(t0 + 0.7);
  };
  // 보내기: 부드럽게 위로 미끄러지는 '슝'
  Sound.send = () => { if (ready()) sendSound(bus, now()); };
  function sendSound(B, t0) {
    const { ctx } = B;
    const v = gainNode(ctx, 0.0001), lp = filt(ctx, 'lowpass', 3000);
    v.connect(lp); lp.connect(B.dry); const send = gainNode(ctx, 0.35); lp.connect(send); send.connect(B.verbIn);
    v.gain.exponentialRampToValueAtTime(T3.sendGain, t0 + 0.05); v.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    for (const r of [1, 0.5]) {
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(hzOf(69) * r, t0); o.frequency.exponentialRampToValueAtTime(hzOf(86) * r, t0 + 0.28);
      o.connect(v); o.start(t0); o.stop(t0 + 0.5);
    }
  };
  // 별이 올라간다: 화음 음들이 아래에서 위로 한 음씩 (dur 초 동안)
  Sound.rise = (dur = 2.2) => { if (ready()) riseSound(bus, now(), dur); };
  function riseSound(B, t0, dur) {
    const notes = T3.riseNotes;
    notes.forEach((m, i) => pluck(B, t0 + (i / (notes.length - 1)) * dur * Math.pow(i / (notes.length - 1), 0.4), m, T3.riseGain * (0.7 + 0.3 * i / notes.length), 1.6, 3200, 0.45));
  };
  // 별이 닿는다. kind: 'small'(프롤로그) · 'ending'(36개 별이 함께 밝아짐) · 'family'/'friend'/'me'(모두의 별, 받는 사람별 음)
  Sound.land = (kind = 'small') => { if (ready()) landSound(bus, now(), kind); };
  function landSound(B, t0, kind) {
    if (kind === 'ending') {
      T3.bloom.forEach((m, i) => pluck(B, t0 + i * 0.09, m, T3.bloomGain, 4.5, 2600, 0.6));
      return;
    }
    const top = T3.landNote[kind] ?? T3.landNote.small;
    pluck(B, t0, top, T3.landGain, 2.4, 3400, 0.5);
    pluck(B, t0 + 0.07, top - 5, T3.landGain * 0.6, 2.0, 2600, 0.5);
  }

  // =========================================================
  // 4단계: 회고 카드 · 모두의 하늘 · 엔딩
  // =========================================================
  const T4 = S.sky;
  // 메시지들을 차례로 다시 울린다 (회고 카드: 그 밤의 메시지를 느린 아르페지오로)
  function replaySound(B, t0, list, spacing, gain) {
    list.forEach((m, i) => messageVoice(B, t0 + i * spacing, m, gain));
  }
  Sound.replay = (list, opts = {}) => {
    if (!ready() || !list.length) return;
    // 몰린 밤도 너무 길어지지 않게: 전체 길이를 maxSec 안으로
    const spacing = Math.min(opts.spacing ?? T4.replaySpacing, T4.replayMaxSec / Math.max(1, list.length));
    replaySound(bus, now() + (opts.delay ?? 0), list, spacing, opts.gain ?? T4.replayGain);
  };
  // =========================================================
  // 5단계: 달력 · 오프닝 카드 · 모두의 별의 작은 반응음
  // =========================================================
  const T5 = S.ui;
  // 메시지 하나를 delay 초 뒤에 (오프닝 카드: 미니 타임라인에 별이 찍히는 순간)
  Sound.messageAt = (m, delay, gain = T5.previewGain) => { if (ready()) messageVoice(bus, now() + delay, m, gain); };
  // 모두의 별: 칩을 고를 때 작은 '톡'
  Sound.tap = () => { if (ready()) pluck(bus, now(), T5.tapNote, T5.tapGain, 0.18, 2200, 0.15); };
  // 귀가 시각 슬라이더: 해 진 뒤 몇 분인지에 따라 알림음과 같은 규칙으로 음이 내려간다 (칸이 바뀔 때만)
  let lastSlider = null;
  Sound.slider = (minAfterSunset) => {
    const step = Math.round(Math.max(0, Math.min(S.pitch.scale.length - 1, minAfterSunset / S.pitch.minutesPerStep)));
    if (step === lastSlider) return;
    lastSlider = step;
    if (ready()) pluck(bus, now(), T5.sliderBase + S.pitch.scale[step], T5.sliderGain, 0.5, 2600, 0.3);
  };
  // 모두의 별: 관람자의 별에 마우스를 올리면 받는 사람별 음 (같은 별에서는 한 번만)
  let lastStar = null;
  Sound.starHover = (st) => {
    if (st === lastStar) return;
    lastStar = st;
    if (!st || !ready()) return;
    const kind = st.to === 'friend' ? 'friend' : st.to === 'me' ? 'me' : 'family';
    pluck(bus, now(), S.reply.landNote[kind], T5.starGain, 1.4, 3000, 0.4);
  };

  // =========================================================
  // 6단계: 새 화면·인터랙션의 반응음 (모두 D장조 · 사인 · 긴 공간 잔향)
  // =========================================================
  const T6 = S.fx;
  // 공간 잔향으로 보내는 둥근 한 음 (pluck 보다 멀리서 들린다)
  function airNote(B, t0, midi, gain, decay = 2.2, lowpass = 3200) {
    pluck(B, t0, midi, gain, decay, lowpass, 0.5);
    if (B.spaceIn) { // 같은 음을 공간에도 아주 조금
      const { ctx } = B, o = ctx.createOscillator(), g = gainNode(ctx, 0.0001);
      o.frequency.value = hzOf(midi); o.connect(g); g.connect(B.spaceIn);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain * 0.6, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      o.start(t0); o.stop(t0 + decay + 0.05);
    }
  }
  // 바람이 한 번 스친다: 걸러 낸 잡음이 높은 곳에서 낮은 곳으로 (화면이 바뀔 때)
  function whoosh(B, t0, gain, dur = 1.4, f0 = 2400, f1 = 500) {
    const { ctx } = B, n = ctx.createBufferSource(), len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    n.buffer = buf;
    const bp = filt(ctx, 'bandpass', f0, 1.2), g = gainNode(ctx, 0.0001);
    bp.frequency.setValueAtTime(f0, t0); bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    n.connect(bp); bp.connect(g); g.connect(B.dry);
    if (B.spaceIn) { const sg = gainNode(ctx, 1.2); g.connect(sg); sg.connect(B.spaceIn); }
    n.start(t0); n.stop(t0 + dur + 0.05);
  }
  // 화면 전환 (약 2.4초): 답장을 보낼 때처럼 — 바람이 위로 쓸려 오르고, 부드러운 '슝'이 미끄러지고,
  //   화음 음이 아래에서 위로 흩어진 뒤 높은 음 하나가 공간에 남는다
  function transitionSound(B, t0) {
    const { ctx } = B;
    whoosh(B, t0, T6.transGain, 1.6, 400, 3200);
    const v = gainNode(ctx, 0.0001), lp = filt(ctx, 'lowpass', 2600);
    v.connect(lp); lp.connect(B.dry); const sv = gainNode(ctx, 0.6); lp.connect(sv); sv.connect(B.spaceIn || B.verbIn);
    v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(T6.transGlideGain, t0 + 0.5); v.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5);
    for (const [r, det] of [[1, -5], [1, 5], [0.5, 0]]) {
      const o = ctx.createOscillator(); o.detune.value = det;
      o.frequency.setValueAtTime(hzOf(62) * r, t0); o.frequency.exponentialRampToValueAtTime(hzOf(81) * r, t0 + 1.2);
      o.connect(v); o.start(t0); o.stop(t0 + 1.6);
    }
    const ns = T6.transNotes;
    ns.forEach((m, i) => airNote(B, t0 + 0.25 + i * 0.17 + Math.random() * 0.03, m, T6.transNoteGain * (0.75 + 0.25 * i / ns.length), 2.2, 3000));
    airNote(B, t0 + 0.25 + ns.length * 0.17 + 0.12, T6.transNote, T6.transNoteGain2, 3.2, 3600);
  }
  let lastTrans = 0;
  Sound.transition = () => {
    if (!ready()) return;
    const t = Sound.ctx.currentTime; if (t - lastTrans < 1.2) return; lastTrans = t;
    transitionSound(bus, now());
  };
  // 모두의 하늘에서 별(또는 날짜 열·행성계)을 골랐을 때: 그 메시지 음 + 위로 반짝이는 두 음
  Sound.select = (m) => {
    if (!ready()) return;
    const t0 = now();
    if (m && m.sender !== 'me') messageVoice(bus, t0, m, T6.selectMsgGain);
    T6.selectNotes.forEach((n, i) => airNote(bus, t0 + 0.06 + i * 0.09, n, T6.selectGain * (1 - i * 0.15), 1.8));
  };
  // 별 지도 ↔ 행성계: 화음이 아래(별 지도) 또는 위(행성계)로 펼쳐진다
  Sound.mode = (planets) => {
    if (!ready()) return;
    const ns = planets ? T6.modeNotes : [...T6.modeNotes].reverse();
    ns.forEach((n, i) => airNote(bus, now() + i * 0.07, n, T6.modeGain, 1.6, 2600));
  };
  // 하룻밤: 메시지에서 멈춰 빛이 모일 때 — 낮게 차오르는 숨 (배경 음악은 잠시 물러난다)
  Sound.focus = (on) => {
    if (!music) return;
    music.duck = on ? T6.focusDuck : 1;
    setMusic(music, scene.level, scene.dark, scene.bend, on ? 0.6 : 1.2);
    if (!on || !ready()) return;
    const { ctx } = bus, t0 = now(), g = gainNode(ctx, 0.0001), lp = filt(ctx, 'lowpass', 900);
    lp.connect(g); g.connect(bus.dry); const sg = gainNode(ctx, 1); g.connect(sg); sg.connect(music.spaceIn);
    for (const [m, det] of [[62, -6], [69, 5], [74, 0]]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hzOf(m); o.detune.value = det; o.connect(lp); o.start(t0); o.stop(t0 + 3.4); }
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(T6.focusGain, t0 + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.3);
  };
  // 그냥 걷기: 두 음이 내려앉는다
  Sound.pass = () => { if (ready()) T6.passNotes.forEach((n, i) => airNote(bus, now() + i * 0.14, n, T6.passGain, 1.6, 2200)); };
  // 버튼으로 고르기(다른 밤도 걷기·동지로 가기·별 보내기·처음으로 등): 위로 퍼지는 세 음
  Sound.confirm = () => { if (ready()) T6.confirmNotes.forEach((n, i) => airNote(bus, now() + i * 0.075, n, T6.confirmGain * (1 - i * 0.12), 2.4)); };
  // 꾹 눌러 설명이 열릴 때: 아주 작은 반짝임
  Sound.reveal = () => { if (ready()) airNote(bus, now(), T6.revealNote, T6.revealGain, 1.2, 4000); };
  // 회고: 행성을 눌러 메시지를 펼침 / 닫음
  Sound.openMsg = (m) => {
    if (!ready()) return;
    if (m && m.sender !== 'me') messageVoice(bus, now(), m, T6.openMsgGain);
    else airNote(bus, now(), T6.openMeNote, T6.openMeGain, 1.6);
  };
  Sound.closeMsg = () => { if (ready()) airNote(bus, now(), T6.closeNote, T6.closeGain, 0.7, 1600); };

  // ---------- 음소거: 오디오 자체를 일시정지해서 모든 소리(패드·멜로디·알림·잔향)를 멈춘다
  const btn = document.getElementById('sound-btn');
  function syncUI() {
    if (!btn) return;
    btn.classList.toggle('is-muted', Sound.muted);
    btn.setAttribute('aria-pressed', String(!Sound.muted));
    btn.setAttribute('aria-label', Sound.muted ? '소리 켜기 (M)' : '소리 끄기 (M)');
    btn.title = Sound.muted ? '소리 켜기 (M)' : '소리 끄기 (M)';
  }
  Sound.setMuted = (v) => {
    Sound.muted = v;
    try { localStorage.setItem(S.storageKey, v ? '1' : '0'); } catch (e) { /* 저장소 없음 */ }
    const c = ensure();
    if (c) {
      if (v) {
        bus.master.gain.cancelScheduledValues(c.currentTime);
        bus.master.gain.setValueAtTime(0, c.currentTime);
        c.suspend();
      } else {
        bus.master.gain.cancelScheduledValues(c.currentTime);
        bus.master.gain.setValueAtTime(S.volume, c.currentTime);
        c.resume().then(() => {
          if (Sound.muted) { c.suspend(); return; } // 그 사이 다시 껐으면
          if (music) { music.origin = null; music.idx = 0; music.loops = 0; setMusic(music, scene.level, scene.dark, scene.bend, 0.8); }
        });
      }
    }
    syncUI();
  };
  Sound.toggle = () => { Sound.setMuted(!Sound.muted); return Sound.muted; };
  Sound.showButton = (on) => { if (btn) btn.hidden = !on; };
  if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); const muted = Sound.toggle(); window.App && App.showToast(muted ? '소리를 껐습니다 (M)' : '소리를 켰습니다 (M)'); btn.blur(); });
  syncUI();

  // 키 입력의 맨 앞단에서 처리한다: 버튼을 누른 뒤 그 버튼에 포커스가 남아 있어도 M이 먹히도록
  const typing = (e) => e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e) && !(window.App && App.keysTaken && App.keysTaken())) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      const muted = Sound.toggle();
      if (window.App) App.showToast(muted ? '소리를 껐습니다 (M)' : '소리를 켰습니다 (M)');
      return;
    }
    Sound.unlock();
  }, true);
  window.addEventListener('pointerdown', () => Sound.unlock(), true);

})();
