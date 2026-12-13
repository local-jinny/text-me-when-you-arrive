/* =========================================================
 * 가까운 거리: 일러스트 건물·식물 조각을 이어 붙여 골목을 만든다 (비주얼 2단계)
 *   조각과 창문 위치: assets/02_background/near/near-data.js (tools/cut-near.py 가 만든다)
 *   - 건물은 길 건너편: 캐릭터보다 조금 느리게 지나간다 (시차 MAPPING.NEAR.parallax)
 *   - 밤이 될수록 건물을 남색으로 누르고(같은 곳의 해 진 정도), 창문은 세 묶음으로 차례차례 켠다
 *   - 조각을 못 불러오면 Near.ready 가 false 로 남아 지금까지의 코드 건물을 쓴다
 * ========================================================= */
(function () {
  const M = window.MAPPING, NM = M.NEAR, G = window.Glow;
  const base = `${M.ASSETS.base}02_background/near/`;
  const Near = window.Near = { ready: false };
  let man, B = [], P = [];

  const load = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src + (window.NEAR_DATA && NEAR_DATA.ver ? `?v=${NEAR_DATA.ver}` : ''); });
  // 흰 빛 마스크에 묶음 색을 입힌 캔버스 (픽셀을 읽지 않아 index.html 을 그냥 열어도 된다)
  function tinted(im, color) {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  (async function init() {
    const m = window.NEAR_DATA;
    if (!m) { console.info('[near] near-data.js 없음: 코드 건물을 씁니다'); return; }
    man = m;
    B = await Promise.all(m.buildings.map(async (b) => ({ ...b, img: await load(base + b.file), lightImgs: await Promise.all(b.lights.map((f) => (f ? load(base + f) : null))) })));
    P = await Promise.all(m.plants.map(async (p) => ({ ...p, img: await load(base + p.file) })));
    if (B.some((b) => !b.img || b.lights.some((f, g) => f && !b.lightImgs[g])) || P.some((p) => !p.img)) { console.info('[near] 조각을 다 못 불러와 코드 건물을 씁니다'); return; }
    for (const b of B) b.layers = b.lightImgs.map((im, g) => (im ? tinted(im, M.PALETTE.window[g] || '#ffd59c') : null));
    Near.ready = true;
    // 가로등 그림 (없으면 코드 가로등). 밤 모습 = 같은 그림에 남색을 덮은 판 (낮 → 밤으로 겹쳐 바꾼다)
    // 밤 모습 = 같은 그림에 남색을 덮은 판 (낮 → 밤으로 겹쳐 바꾼다)
    const night = (img, a) => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(${NM.nightRGB},${a})`; x.fillRect(0, 0, c.width, c.height);
      return c;
    };
    // 가로등 그림
    if (m.lamp) { const img = await load(base + m.lamp.file); if (img) Near.lamp = { ...m.lamp, img, night: night(img, NM.lampNight) }; }
    // 아빠 차 (픽업으로 끝나는 밤). 오른쪽을 보는 세단 옆모습, 바퀴 밑 = 그림 아래 끝
    //   head·tail: 전조등·후미등 자리 (그림 너비·높이에 대한 비율)
    const car = await load(base + 'prop-car.png');
    if (car) Near.car = { img: car, night: night(car, NM.lampNight), head: [0.935, 0.575], tail: [0.05, 0.48] };
  })();

  // 원본 px → 화면 px (2층 건물 = 화면 높이 × storyH)
  const scale = (H) => H * NM.storyH / man.ref;

  // 거리 배치: [x0, x1) 구간을 건물로 채우고, 사이사이 나무·화분을 둔다 (같은 시드 = 같은 거리)
  Near.layout = (seed, x0, x1, H) => {
    const r = G.rng(seed), s = scale(H), ps = s * NM.plantScale, bs = [], pl = [];
    const trees = P.map((p, i) => [p, i]).filter(([p]) => p.kind === 'tree'), small = P.map((p, i) => [p, i]).filter(([p]) => p.kind !== 'tree');
    let x = x0, last = -1;
    while (x < x1) {
      let i; do i = Math.floor(r() * B.length); while (i === last && B.length > 1); last = i;
      const b = B[i], w = b.w * s;
      if (x + w > x1 && bs.length) break; // 반복 구간 끝을 넘지 않게
      bs.push({ b: i, x, w, h: b.h * s, th: [0.12 + r() * 0.2, 0.32 + r() * 0.2, 0.52 + r() * 0.25] });
      // 건물 앞 화분·덤불
      if (small.length && r() < NM.potChance) {
        const [p, pi] = small[Math.floor(r() * small.length)];
        pl.push({ p: pi, x: x + r() * Math.max(0, w - p.w * ps), w: p.w * ps, h: p.h * ps });
      }
      x += w;
      const roll = r();
      if (trees.length && roll < NM.treeChance) {
        // 건물 사이 틈에 가로수 (잎은 양옆 건물 앞으로 조금 걸친다)
        const [p, pi] = trees[Math.floor(r() * trees.length)], tw = p.w * ps, gap = tw * 0.45;
        pl.push({ p: pi, x: x + gap / 2 - tw / 2, w: tw, h: p.h * ps });
        x += gap;
      } else if (roll < NM.treeChance + NM.alleyChance) x += (30 + r() * 60) * s; // 골목 틈
    }
    return [...bs, ...pl];
  };

  // 화면에 그리기. vis = [{ it, sx }] (sx = 화면 x), gy = 땅 높이, darkAt(sx) = 그 자리의 해 진 정도 0→1
  // 몽글하게: 거리 전체를 낮은 해상도(NEAR.res)에 그리고 그 안에서 살짝 흐린 뒤 키워서 얹는다
  // (길 건너편이라 초점 밖 = 인물과 분리되고, 낮은 해상도라 오히려 가볍다)
  const layer = document.createElement('canvas'), lc = layer.getContext('2d');
  const soft = document.createElement('canvas'), sc = soft.getContext('2d');
  Near.draw = (ctx, vis, gy, W, H, darkAt) => {
    const k0 = (ctx.getTransform().a || 1) * NM.res, cw = Math.ceil(W * k0), ch = Math.ceil(H * k0);
    for (const c of [layer, soft]) if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalCompositeOperation = 'source-over'; lc.globalAlpha = 1; lc.clearRect(0, 0, cw, ch);
    lc.setTransform(k0, 0, 0, k0, 0, 0); lc.imageSmoothingQuality = 'high';
    for (const { it, sx } of vis) lc.drawImage(it.b != null ? B[it.b].img : P[it.p].img, sx, gy - it.h + NM.sink, it.w, it.h);
    // 밤 색으로 누르기: 그 자리의 어둠에 따라 가로로 달라지는 남색 막을 그림 위에만
    const gr = lc.createLinearGradient(0, 0, W, 0);
    for (let k = 0; k <= 6; k++) gr.addColorStop(k / 6, `rgba(${NM.nightRGB},${NM.nightTint * darkAt(W * k / 6)})`);
    lc.globalCompositeOperation = 'source-atop'; lc.fillStyle = gr; lc.fillRect(0, 0, W, H);
    // 창문: 세 묶음이 해 진 정도에 따라 차례로 켜진다 + 번지는 빛 (같은 층에 그려 함께 흐려진다)
    for (const { it, sx } of vis) {
      if (it.b == null) continue;
      const b = B[it.b], d = darkAt(sx + it.w / 2), top = gy - it.h + NM.sink, k = it.w / b.w;
      for (let g = 0; g < 3; g++) {
        const on = G.clamp((d - it.th[g]) / 0.12);
        if (on <= 0 || !b.layers[g]) continue;
        lc.globalCompositeOperation = 'source-over'; lc.globalAlpha = on * 0.92;
        lc.drawImage(b.layers[g], sx, top, it.w, it.h);
        lc.globalCompositeOperation = 'lighter'; lc.globalAlpha = 1;
        for (const [wx, wy, ww, wh, wg] of b.windows) {
          if (wg === g) G.glow(lc, sx + (wx + ww / 2) * k, top + (wy + wh / 2) * k, Math.max(ww, wh) * k * 1.4, 0.2 * on, M.PALETTE.window[g]);
        }
      }
    }
    lc.globalCompositeOperation = 'source-over'; lc.globalAlpha = 1;
    sc.setTransform(1, 0, 0, 1, 0, 0); sc.globalCompositeOperation = 'copy';
    sc.filter = `blur(${(NM.blur * k0).toFixed(2)}px)`; sc.drawImage(layer, 0, 0); sc.filter = 'none';
    ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(soft, 0, 0, W, H); ctx.restore();
  };
})();
