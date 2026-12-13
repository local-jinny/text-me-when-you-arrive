/* =========================================================
 * 먼 건물: 그림 대신 도형으로 그린 도시 실루엣 (흐리게 깔리는 뒤쪽 층)
 *   아파트(가로 발코니 줄) · 오피스텔 탑(항공 장애등) · 상가 블록(옥상 간판틀) · 계단형 건물 · 박공지붕 집
 *   모양은 밤마다 같은 시드로 한 번 만들어 Path2D 로 들고 있다가, 그릴 때는 채우기만 한다 (가볍다)
 *   창문은 두 묶음으로 나눠 해 진 정도에 따라 차례로 켜진다
 * ========================================================= */
(function () {
  const M = window.MAPPING, G = window.Glow;
  const Far = window.Far = {};

  // 원점 = 건물 왼쪽 아래(땅), 위쪽이 음수
  function make(type, r, u) {
    const shape = new Path2D(), rim = new Path2D(), lit = [new Path2D(), new Path2D()], dim = new Path2D();
    const rect = (p, x, y, w, h) => p.rect(x, y, w, h);
    const edge = (x0, y, x1) => { rim.moveTo(x0, y + 0.5); rim.lineTo(x1, y + 0.5); };
    // 창 하나: 일부는 일찍, 일부는 늦게 켜지고, 나머지는 꺼진 채
    const win = (x, y, w, h) => { const k = r(); (k < 0.2 ? lit[0] : k < 0.38 ? lit[1] : dim).rect(x, y, w, h); };
    const grid = (x0, x1, y0, y1, cw, ch, ww, wh) => {
      for (let y = y0; y + wh <= y1; y += ch) for (let x = x0; x + ww <= x1; x += cw) win(x, y, ww, wh);
    };
    let w, h, mast = null;
    if (type === 'apt') {            // 판상형 아파트: 넓고 높다, 층마다 발코니 줄
      w = (150 + r() * 100) * u; h = (220 + r() * 120) * u;
      rect(shape, 0, -h, w, h + 40 * u); edge(0, -h, w);
      const fl = 17 * u;
      for (let y = -h + 22 * u; y < -10 * u; y += fl) { rim.moveTo(4 * u, y + fl - 3 * u); rim.lineTo(w - 4 * u, y + fl - 3 * u); }
      grid(9 * u, w - 6 * u, -h + 24 * u, -12 * u, 19 * u, fl, 10 * u, 7 * u);
      const bx = w * (0.12 + r() * 0.2), bw = w * 0.22; rect(shape, bx, -h - 16 * u, bw, 16 * u); edge(bx, -h - 16 * u, bx + bw); // 옥탑
      const tx = w * (0.62 + r() * 0.15); rect(shape, tx, -h - 22 * u, 24 * u, 14 * u); rect(shape, tx + 3 * u, -h - 8 * u, 2 * u, 8 * u); rect(shape, tx + 19 * u, -h - 8 * u, 2 * u, 8 * u); // 물탱크
    } else if (type === 'tower') {   // 오피스텔 탑: 좁고 높다, 위가 들어가고 안테나
      w = (70 + r() * 50) * u; h = (280 + r() * 140) * u;
      rect(shape, 0, -h, w, h + 40 * u); edge(0, -h, w);
      const cw = w * 0.66, cx = (w - cw) / 2; rect(shape, cx, -h - 26 * u, cw, 26 * u); edge(cx, -h - 26 * u, cx + cw);
      rect(shape, w / 2 - 1.2 * u, -h - 66 * u, 2.4 * u, 40 * u);
      mast = [w / 2, -h - 66 * u];
      for (let y = -h + 18 * u; y < -10 * u; y += 26 * u) { rim.moveTo(3 * u, y); rim.lineTo(w - 3 * u, y); }
      grid(7 * u, w - 5 * u, -h + 22 * u, -12 * u, 13 * u, 13 * u, 7 * u, 8 * u);
    } else if (type === 'block') {   // 상가 블록: 낮고 넓다, 옥상 간판틀
      w = (110 + r() * 90) * u; h = (110 + r() * 80) * u;
      rect(shape, 0, -h, w, h + 40 * u); edge(0, -h, w);
      const sx = w * 0.2, sw = w * 0.55, sh = 28 * u;
      rim.rect(sx, -h - sh - 6 * u, sw, sh); rect(shape, sx + 4 * u, -h - 6 * u, 2.5 * u, 6 * u); rect(shape, sx + sw - 6 * u, -h - 6 * u, 2.5 * u, 6 * u);
      for (let y = -h + 16 * u; y < -30 * u; y += 30 * u) win(8 * u, y, w - 16 * u, 12 * u); // 가로로 긴 창
      for (let x = 10 * u; x < w - 20 * u; x += 34 * u) rect(shape, x, -h - 10 * u, 14 * u, 10 * u); // 실외기
    } else if (type === 'stepped') { // 계단형: 아래는 넓고 위는 좁다
      w = (120 + r() * 80) * u; h = (180 + r() * 100) * u;
      const h1 = h * (0.45 + r() * 0.15), tw = w * (0.5 + r() * 0.2), tx = r() < 0.5 ? 0 : w - tw;
      rect(shape, 0, -h1, w, h1 + 40 * u); rect(shape, tx, -h, tw, h - h1 + 1); edge(0, -h1, w); edge(tx, -h, tx + tw);
      grid(8 * u, w - 6 * u, -h1 + 14 * u, -12 * u, 16 * u, 18 * u, 9 * u, 8 * u);
      grid(tx + 8 * u, tx + tw - 6 * u, -h + 14 * u, -h1 - 6 * u, 16 * u, 18 * u, 9 * u, 8 * u);
    } else {                         // 박공지붕 집
      w = (80 + r() * 60) * u; h = (80 + r() * 50) * u;
      const rh = 30 * u;
      rect(shape, 0, -h, w, h + 40 * u);
      shape.moveTo(-6 * u, -h + 1); shape.lineTo(w / 2, -h - rh); shape.lineTo(w + 6 * u, -h + 1); shape.closePath();
      rim.moveTo(-6 * u, -h); rim.lineTo(w / 2, -h - rh); rim.lineTo(w + 6 * u, -h);
      grid(12 * u, w - 10 * u, -h + 18 * u, -14 * u, 26 * u, 30 * u, 13 * u, 11 * u);
    }
    const top = h + (type === 'tower' ? 66 : type === 'house' ? 30 : type === 'block' ? 34 : 22) * u;
    return { type, w, h: top, shape, rim, lit, dim, mast, th: [0.15 + r() * 0.2, 0.4 + r() * 0.3], color: [r(), r()].map((k) => M.PALETTE.window[Math.floor(k * M.PALETTE.window.length)]) };
  }

  // [x0, x1) 를 건물로 채운다
  const TYPES = [['apt', 0.3], ['tower', 0.18], ['block', 0.22], ['stepped', 0.18], ['house', 0.12]];
  Far.layout = (seed, x0, x1, u) => {
    const r = G.rng(seed), list = [];
    let x = x0, last = '';
    while (x < x1) {
      let type;
      do { let k = r(); type = TYPES.find(([, p]) => (k -= p) < 0)?.[0] || 'apt'; } while (type === last && type === 'tower');
      last = type;
      const b = make(type, r, u); b.x = x; list.push(b);
      x += b.w + (24 + r() * 60) * u; // 빽빽하지 않게 사이를 띄운다
    }
    return list;
  };

  // c 에 건물 하나 (sx = 화면 x, gy = 땅, d = 해 진 정도 0→1, t = 시간)
  Far.draw = (c, b, sx, gy, d, t) => {
    const B = M.PALETTE.building.far;
    c.save(); c.translate(sx, gy);
    c.fillStyle = G.vgrad(c, -b.h, 0, B.day, B.night, d); c.fill(b.shape);
    c.strokeStyle = `rgba(255,255,255,${0.22 * (1 - d) + 0.07})`; c.lineWidth = 1; c.stroke(b.rim);   // 윗면·층 줄
    c.fillStyle = `rgba(255,255,255,${0.1 * (1 - d) + 0.04})`; c.fill(b.dim);                        // 꺼진 창
    for (let g = 0; g < 2; g++) {
      const on = G.clamp((d - b.th[g]) / 0.15);
      c.fillStyle = on > 0 ? G.rgba(b.color[g], 0.12 + 0.78 * on) : `rgba(255,255,255,${0.1 * (1 - d) + 0.04})`;
      c.fill(b.lit[g]);
    }
    // 탑 꼭대기 항공 장애등: 밤에 천천히 깜빡 (초당 1번 미만)
    if (b.mast && d > 0.3) G.dot(c, b.mast[0], b.mast[1], 2.2, (d - 0.3) * (0.45 + 0.45 * Math.sin(t * 2.4)), '#ff5f78');
    c.restore();
  };
})();
