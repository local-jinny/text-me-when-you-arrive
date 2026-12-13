/* =========================================================
 * 움직임 공통 — 비주얼 1단계 (깊이와 반응)
 *   spring : 정해진 시간에 딱 멈추지 않고 살짝 넘쳤다 돌아오는 탄성 움직임 (크기·기울기)
 *   blur   : 레이어를 반 해상도 캔버스에 그린 뒤 흐려서 얹는다 (먼 건물·앞 보케 = 초점 밖)
 *   reduced: 운영체제의 '동작 줄이기'가 켜져 있으면 확대·흐림 전환을 끈다
 * 값은 mapping.js MOTION
 * ========================================================= */
(function () {
  const MO = window.MAPPING.MOTION;
  const Motion = window.Motion = {
    reduced: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches),
  };
  const canFilter = 'filter' in CanvasRenderingContext2D.prototype;

  // ---------- 스프링: 상태 { x, v } 를 목표 쪽으로. dt 초
  Motion.spring = (s, target, dt, k = MO.springK, c = MO.springDamp) => {
    const steps = Math.ceil(dt / 0.016); // 큰 dt 에서도 튀지 않게 잘게 나눈다
    const h = dt / steps;
    for (let i = 0; i < steps; i++) { const a = k * (target - s.x) - c * s.v; s.v += a * h; s.x += s.v * h; }
    return s.x;
  };
  // 키(별·칸 등)마다 스프링 하나: Motion.springs(map).get(key, target, dt)
  Motion.springs = () => {
    const m = new Map();
    return {
      get(key, target, dt, rest = 1) {
        let s = m.get(key);
        if (!s) { s = { x: rest, v: 0 }; m.set(key, s); }
        return Motion.spring(s, target, dt);
      },
      value(key, rest = 1) { const s = m.get(key); return s ? s.x : rest; },
    };
  };

  // ---------- 흐린 레이어: draw(c) 로 그린 것을 blurPx 만큼 흐려서 ctx 에 (blend: 합성 방식)
  // 성능: 작은 캔버스에 그리고 '작은 캔버스 안에서' 흐린 뒤 키워서 얹는다 (흐림 계산량이 해상도의 제곱으로 줄어든다)
  const pool = {};
  const canvas = (key, w, h) => {
    let cv = pool[key];
    if (!cv) cv = pool[key] = document.createElement('canvas');
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return cv;
  };
  Motion.blurLayer = (ctx, key, blurPx, W, H, draw, blend = 'source-over') => {
    if (!canFilter || blurPx < 0.3) { ctx.save(); ctx.globalCompositeOperation = blend; draw(ctx); ctx.restore(); return; }
    const res = MO.layerRes, w = Math.ceil(W * res), h = Math.ceil(H * res);
    const raw = canvas(key, w, h), out = canvas(key + ':blur', w, h);
    const c = raw.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
    c.setTransform(res, 0, 0, res, 0, 0);
    draw(c);
    const o = out.getContext('2d');
    o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, w, h);
    o.filter = `blur(${(blurPx * res).toFixed(2)}px)`;
    o.drawImage(raw, 0, 0);
    o.filter = 'none';
    ctx.save();
    ctx.globalCompositeOperation = blend;
    ctx.drawImage(out, 0, 0, W, H);
    ctx.restore();
  };
})();
