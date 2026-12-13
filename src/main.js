/* =========================================================
 * 상태와 화면 전환: intro → (prologue) → sky → (opening) → night → (recap) → sky
 * 전역 키: S 하늘 · Esc 하늘로(하늘에서는 인트로로) (달력 화면은 12/13 삭제)
 * 주소로 바로 열기: index.html#sky, index.html#night=2026-09-02
 * ========================================================= */
(function () {
  const M = window.MAPPING;
  const cv = document.getElementById('cv');
  const ctx = cv.getContext('2d');

  const App = window.App = {
    W: 0, H: 0, DPR: 1, data: null,
    screens: { intro: window.ScreenIntro, night: window.ScreenNight, sky: window.ScreenSky, story: window.ScreenStory, archive: window.ScreenArchive },
    current: null, name: null, currentOpts: {},
    state: { walked: new Set(), lastNight: null, selected: null },
    trans: null,
    toast: null,
  };

  App.mask = (s) => s; // 이름은 데이터에서 이미 '지니'로 통일 (가리기 기능 없음)
  // 화면 전환: 이전 화면을 사진처럼 찍어 두고, 새 화면 위에서 커지며 흐려지다 사라지게 (확대 디졸브)
  // 인트로처럼 HTML이 있는 화면은 그 글자가 먼저 사라지도록 잠깐 기다린 뒤 바꾼다
  const snap = document.createElement('canvas');
  App.go = (name, opts = {}) => {
    if (App.trans) return;
    // 하룻밤으로 갈 때는 언제나 오프닝 카드를 먼저 (direct: true 면 바로)
    if (name === 'night' && !opts.direct) { opts = { kind: 'opening', key: opts.key }; name = 'story'; }
    if (!App.current) { enter(name, opts); return; }
    const wait = App.current.willLeave ? 0.3 : 0;
    App.current.willLeave?.();
    App.trans = { t: 0, name, opts, wait, switched: false };
    Sound.transition(); // 화면이 바뀌기 시작할 때 (디졸브와 함께)
  };
  App.showToast = (s) => { App.toast = { s, t: 0 }; };
  App.setCursor = (c) => { if (cv.style.cursor !== c) cv.style.cursor = c; }; // 캔버스 위 버튼에 손가락 커서
  // 스토리 장면(프롤로그·오프닝·회고·엔딩·결정·마무리)은 '아무 키나' 누르는 장면이라
  // M(소리)도 그냥 한 번의 키 입력으로 쓴다. 이때 소리는 왼쪽 아래 스피커 버튼으로 끈다
  App.keysTaken = () => App.name === 'story';

  function enter(name, opts) {
    App.current?.leave?.();
    App.setCursor('');
    App.name = name;
    App.currentOpts = opts;
    App.current = App.screens[name];
    Sound.showButton(name !== 'intro');
    Sound.scene(name === 'story' ? opts.kind : name);
    App.current.enter(opts);
    const hash = name === 'night' ? `#night=${opts.key}`
      : name === 'story' ? (opts.kind === 'opening' ? `#night=${opts.key}` : opts.kind === 'recap' ? '#sky' : `#${opts.kind}`)
      : `#${name}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }

  function resize() {
    App.DPR = Math.min(Q.dpr[App.quality], window.devicePixelRatio || 1);
    App.W = window.innerWidth; App.H = window.innerHeight;
    cv.width = Math.round(App.W * App.DPR); cv.height = Math.round(App.H * App.DPR);
    cv.style.width = App.W + 'px'; cv.style.height = App.H + 'px';
    for (const s of Object.values(App.screens)) s.resize && s.resize(App.W, App.H, App.DPR);
  }

  // ---------- 루프
  let last = performance.now();
  // ---------- 자동 화질: 어떤 컴퓨터에서도 프레임을 지키도록
  // 실제 프레임이 떨어질 때만(프레임 간격이 길 때) 해상도를 한 단계 낮추고, 다시 여유가 생기면 올린다.
  // 그리기 시간은 표시만 한다(높아도 화질을 낮추지 않음). Shift+D 로 화면에 표시
  const Q = M.MOTION.quality;
  App.quality = 0;
  const perf = { cost: 8, gap: 16.7, slow: 0, fast: 0, show: false };
  function governQuality(dt, cost) {
    if (document.hidden) return;
    perf.cost += (cost - perf.cost) * 0.05;
    perf.gap += (dt * 1000 - perf.gap) * 0.05;
    const heavy = perf.gap > Q.gapBudgetMs;
    const light = perf.gap < 17.5;
    perf.slow = heavy ? perf.slow + dt : 0;
    perf.fast = light ? perf.fast + dt : 0;
    let next = App.quality;
    if (perf.slow > Q.downAfterSec && App.quality < Q.dpr.length - 1) next++;
    else if (perf.fast > Q.upAfterSec && App.quality > 0) next--;
    if (next !== App.quality) {
      App.quality = next; perf.slow = perf.fast = 0;
      M.MOTION.layerRes = Q.layerRes[next];
      resize();
    }
  }

  // 한 화면에서 오류가 나도 루프가 멈추지 않게 (화면이 얼어붙는 대신 콘솔에 남긴다)
  let lastErr = '';
  function frame(now) {
    try { step(now); } catch (err) {
      if (String(err) !== lastErr) { lastErr = String(err); console.error(err); }
      if (App.trans && App.trans.switched) App.trans = null;
    }
    requestAnimationFrame(frame);
  }
  function step(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t0 = performance.now();
    const tr = App.trans;
    if (tr) {
      tr.t += dt;
      if (!tr.switched && tr.t >= tr.wait) {
        snap.width = cv.width; snap.height = cv.height;
        snap.getContext('2d').drawImage(cv, 0, 0);
        tr.switched = true; tr.t0 = tr.t;
        enter(tr.name, tr.opts);
      }
      if (tr.switched && tr.t - tr.t0 >= M.MOTION.transitionSec) App.trans = null;
    }
    App.current.update(dt);
    Sound.tick(dt);
    ctx.setTransform(App.DPR, 0, 0, App.DPR, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = M.COLORS.bg; ctx.fillRect(0, 0, App.W, App.H);
    App.current.draw(ctx, App.W, App.H);
    if (App.toast) {
      App.toast.t += dt;
      const a = Glow.clamp(Math.min(App.toast.t / 0.2, (2 - App.toast.t) / 0.4));
      if (a > 0) Glow.text(ctx, App.toast.s, App.W / 2, App.H - 130, { size: M.TYPE.body, weight: 600, color: M.COLORS.bright, align: 'center', alpha: a });
      else if (App.toast.t > 2) App.toast = null;
    }
    if (tr && tr.switched && App.trans) {
      const k = (tr.t - tr.t0) / M.MOTION.transitionSec, e = Glow.ease(k);
      ctx.save();
      ctx.globalAlpha = 1 - Glow.smooth(k);
      if (tr.opts.transition === 'fade') {
        // 다음 화면이 같은 하늘에서 시작하므로 움직이지 않고 겹쳐서 사라진다
      } else if (!Motion.reduced) {
        const s = 1 + 0.07 * e;
        ctx.translate(App.W / 2, App.H / 2); ctx.scale(s, s); ctx.translate(-App.W / 2, -App.H / 2);
      }
      if (tr.opts.transition !== 'fade' && !Motion.reduced) {
        // 흐림은 작은 캔버스 안에서 계산 (전체 해상도에서 흐리면 전환 동안 프레임이 떨어진다)
        Motion.blurLayer(ctx, 'transition', 10 * e, App.W, App.H, (c) => c.drawImage(snap, 0, 0, App.W, App.H));
      } else ctx.drawImage(snap, 0, 0, App.W, App.H);
      ctx.restore();
    }
    governQuality(dt, performance.now() - t0);
    if (perf.show) Glow.text(ctx, `그리기 ${perf.cost.toFixed(1)}ms · 프레임 간격 ${perf.gap.toFixed(1)}ms · 화질 ${App.quality} (해상도 ×${App.DPR})`, App.W - 20, App.H - 16, { size: 13, color: '#cfe0ff', align: 'right' });
  }

  // ---------- 입력
  const pointer = { x: -1, y: -1, down: false };
  App.pointer = pointer;
  function pos(e) { const r = cv.getBoundingClientRect(); pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; }
  // 두 손가락 확대(핀치): 손가락 사이 거리의 변화를 트랙패드 핀치와 같은 휠 이벤트(ctrlKey)로 바꿔 화면에 넘긴다
  //   두 번째 손가락이 닿으면 화면의 끌기를 취소(onCancel)하고, 손가락이 모두 떨어질 때까지 한 손가락 입력은 넘기지 않는다
  const touches = new Map();
  let pinch = null;
  const local = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pinchInfo = () => { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  cv.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, local(e));
    if (pinch) {
      if (touches.size >= 2 && !App.trans) {
        const p = pinchInfo(), ratio = p.d / Math.max(1, pinch.d);
        if (Math.abs(ratio - 1) > 0.002) App.current?.onWheel?.(p.x, p.y, { deltaY: -Math.log(ratio) / 0.01, deltaX: 0, deltaMode: 0, ctrlKey: true });
        pinch.d = p.d;
      }
      return;
    }
    pos(e); App.current?.onMove?.(pointer.x, pointer.y);
  });
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') touches.set(e.pointerId, local(e));
    if (touches.size >= 2) { // 두 번째 손가락: 핀치 시작
      if (!pinch) { App.current?.onCancel?.(); pointer.down = false; }
      pinch = { d: pinchInfo().d };
      return;
    }
    pos(e); pointer.down = true; cv.focus(); cv.setPointerCapture(e.pointerId); if (!App.trans) App.current?.onDown?.(pointer.x, pointer.y);
  });
  const up = (e) => {
    touches.delete(e.pointerId);
    if (pinch) { if (!touches.size) pinch = null; return; } // 핀치가 끝나도 '클릭'으로 처리하지 않는다
    pointer.down = false; App.current?.onUp?.(pointer.x, pointer.y);
  };
  cv.addEventListener('pointerup', up);
  // 휠·트랙패드 핀치: 화면이 처리하면(모두의 하늘·별의 확대·이동) 페이지 스크롤을 막는다
  cv.addEventListener('wheel', (e) => { pos(e); if (!App.trans && App.current?.onWheel?.(pointer.x, pointer.y, e)) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { pointer.x = pointer.y = -1; App.current?.onMove?.(-1, -1); });

  // 입력창·버튼에 포커스가 있으면 그쪽에 맡긴다 (아카이브의 메시지 입력)
  const inForm = (e) => e.target && e.target.closest && e.target.closest('input, textarea, select, button');
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (inForm(e)) { if (e.code === 'Escape') e.target.blur(); return; }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace'].includes(e.code)) e.preventDefault();
    if (App.trans) return;
    if (e.code === 'KeyD' && e.shiftKey && !e.repeat) { perf.show = !perf.show; return; } // 프레임 측정 표시
    if (App.current?.onKey?.(e, true)) return; // 화면이 처리했으면 끝
    if (e.repeat) return;
    if (e.code === 'KeyS' && App.name !== 'sky') App.go('sky', { highlight: App.state.lastNight });
    else if (e.code === 'Escape' && App.name !== 'sky' && App.name !== 'intro') App.go('sky');
    else if (e.code === 'Escape' && App.name === 'sky') App.go('intro');
  });
  window.addEventListener('keyup', (e) => { if (!inForm(e)) App.current?.onKey?.(e, false); });
  window.addEventListener('resize', resize);
  window.addEventListener('hashchange', () => routeFromHash());
  function routeFromHash() {
    const h = location.hash.slice(1);
    if (h === 'sky') App.go('sky');
    else if (h === 'prologue') App.go('story', { kind: 'prologue' });
    else if (['ending', 'decide', 'farewell'].includes(h)) App.go('story', { kind: h });
    else if (h === 'archive') App.go('archive');
    else if (h.startsWith('night=') && App.data.nightMap[h.slice(6)]) App.go('night', { key: h.slice(6) });
    else if (h === 'calendar') App.go('sky'); // 옛 주소
    else App.go('intro');
  }
  window.addEventListener('blur', () => { pointer.down = false; App.current?.onKey?.({ code: 'Blur' }, false); });

  // ---------- 시작
  (async function start() {
    App.data = await Data.load();
    const root = document.documentElement.style;
    const grainEl = document.querySelector('.fx-grain');
    if (M.PALETTE.grainOn) {
      // 그레인 타일(192px 노이즈)을 한 번 만들어 CSS 레이어 배경으로
      const tile = document.createElement('canvas'); tile.width = tile.height = 192;
      const tc = tile.getContext('2d'), id = tc.createImageData(192, 192);
      for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
      tc.putImageData(id, 0, 0);
      grainEl.style.backgroundImage = `url(${tile.toDataURL()})`;
    } else grainEl.remove(); // 꺼 두면 레이어 자체를 없애 합성 비용도 없앤다
    root.setProperty('--grain', M.PALETTE.grain); root.setProperty('--vignette', M.PALETTE.vignette);
    // 캔버스는 쓰기 전에 폰트를 불러 둬야 한다 (타이틀 서체 Dongle)
    try { await Promise.race([Promise.all(['300', '400', '700'].map((w) => document.fonts.load(`${w} 40px Dongle`, '도착하면 연락해 ABC 123'))), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* 실패하면 대체 서체로 */ }
    resize();
    routeFromHash();
    if (document.fonts) document.fonts.ready.then(() => resize());
    cv.focus();
    requestAnimationFrame(frame);
  })();
})();
