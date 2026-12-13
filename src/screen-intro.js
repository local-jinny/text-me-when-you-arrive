/* =========================================================
 * 인트로 — 메인 타이틀 화면
 * 배경: 블루아워 거리를 끝없이 걷는 주인공 (캔버스로 그리는 반복 영상)
 * 앞면: HTML 타이틀과 아이콘 버튼 (index.html #intro). 모두 가운데 정렬
 *   등장: 걷는 소녀만 → 제목(천천히) → 본문 → 출발하기 → 스크롤 안내 (index.html 의 --d 값)
 *   제목~버튼 영역은 스크롤 상자: 내리면 '이 작업의 데이터'가 한 단계씩 나타난다
 * 실제 영상 파일로 바꾸려면 mapping.js 의 INTRO.video 에 경로를 넣는다.
 * ========================================================= */
(function () {
  // 하룻밤 버튼: 기록된 밤 가운데 하나를 무작위로 (방금 걸은 밤은 피한다)
  function randomNight() {
    const ns = App.data.nights.map((n) => n.night).filter((k) => k !== App.state.lastNight);
    return ns[Math.floor(Math.random() * ns.length)];
  }
  const M = window.MAPPING, G = window.Glow, P = M.PALETTE;
  const S = {};
  const fb = new G.Feedback();
  const SPEED = 62; // px/s (u 기준)

  let W = 0, H = 0, u = 1, t = 0, camX = 0, prevCam = 0, phase = 0;
  let groundY, fh, span, far, lamps, bokehs, fgBokeh, skyStars, nearItems = null;
  let ui, video = null;

  function build() {
    u = H / 900;
    groundY = Math.round(H * 0.76);
    fh = Math.min(M.FIGURE.intro.max, H * M.FIGURE.intro.ratio);
    span = Math.max(W * 1.6, 2600 * u); // 이 길이마다 거리가 반복된다
    const r = G.rng('intro-street'); nearItems = null;
    far = Far.layout('intro-far', 0, span - 60 * u, u * M.FAR.scale);
    lamps = []; for (let x = 120 * u; x < span; x += M.STREETLIGHT.spacingPx * u) lamps.push({ x });
    bokehs = Array.from({ length: 26 }, () => ({ x: r() * span, y: groundY - (20 + r() * 260) * u, r: (12 + r() * 32) * u, ph: r() * 10, color: P.bokeh[Math.floor(r() * P.bokeh.length)] }));
    fgBokeh = Array.from({ length: 9 }, () => ({ x: r() * span, y: H * (0.55 + r() * 0.5), r: (50 + r() * 90) * u, ph: r() * 10, color: P.bokeh[Math.floor(r() * P.bokeh.length)] }));
    skyStars = Array.from({ length: 220 }, () => ({ x: r() * W, y: r() * groundY * 0.7, r: 0.4 + r() * 1.1, ph: r() * 10 }));
  }

  // 반복되는 거리: 월드 x → 화면 x 들 (시차 par)
  function each(list, par, pad, fn) {
    const off = ((camX * par) % span + span) % span;
    for (const item of list) {
      for (let k = -1; k <= 1; k++) {
        const sx = item.x - off + k * span;
        if (sx > W + pad || sx + (item.w || 0) < -pad) continue;
        fn(item, sx);
      }
    }
  }


  S.resize = (w, h, dpr) => { W = w; H = h; fb.resize(w, h, dpr); build(); };
  S.enter = () => {
    W = App.W; H = App.H;
    if (!far) build();
    ui = document.getElementById('intro');
    const D = App.data;
    document.getElementById('intro-stats').textContent =
      `${D.nights.length}개의 밤 · ${D.messages.length}개의 메시지 · 일몰 ${Data.fmtHour(D.days[0].sunset)} → ${Data.fmtHour(D.days[D.dayIndex[D.nights.map((n) => n.night).sort().at(-1)]].sunset)}`; // 마지막 기록일까지
    fillAbout(D);
    const box = document.getElementById('intro-main');
    box.scrollTop = 0; ui.classList.remove('is-reading');
    box.onscroll = () => ui.classList.toggle('is-reading', box.scrollTop > box.clientHeight * 0.35);
    ui.hidden = false;
    ui.classList.remove('is-leaving');
    void ui.offsetWidth; ui.classList.add('is-in'); // 한 번 그린 뒤 바로 등장 시작 (rAF 를 기다리지 않는다)
    if (M.INTRO.video && !video) {
      video = Object.assign(document.createElement('video'), { src: M.INTRO.video, muted: true, loop: true, playsInline: true, autoplay: true });
      video.play().catch(() => {});
    }
  };
  // 이 작업의 데이터: 스크롤하면 한 단계씩 (수집 기간 → 데이터 ① → 데이터 ② → 가공 → 그리는 법 → 개인정보). 숫자는 데이터에서 센다
  let io = null;
  function fillAbout(D) {
    const el = document.getElementById('intro-about'); if (!el) return;
    const ms = D.messages, mine = D.mine || [], f = (k) => Data.fmtShort(k);
    const dad = ms.filter((m) => m.sender === 'dad').length, mom = ms.length - dad;
    const reply = mine.filter((m) => m.kind === '답장').length, first = mine.length - reply;
    const L = M.LOCATION, R = M.RANGE, last = ms.at(-1).night;
    const step = (no, body) => `<section class="about-step"><div class="no">${no}</div>${body}</section>`;
    el.innerHTML = [
      step('ABOUT', `<h2>도착하면 연락해</h2><p>해가 짧아지는 계절, 가족 단톡방의 안부 메시지를<br>수원시의 일몰·달 데이터 위에 겹쳐 그린 귀갓길 이야기입니다.</p>`),
      step('01 · 수집 기간', `<h3>${f(ms[0].night)} – ${f(last)}의 대화</h3>
        <div class="figs"><div><strong>${D.nights.length}</strong><span>개의 밤</span></div><div><strong>${D.dayIndex[last] + 1}</strong><span>일의 하늘</span></div></div>
        <p>${f(R.start)}부터 ${f(last)}까지, ${D.nights.length}번의 밤 동안 ${ms.length + mine.length}개의 메시지가 오갔습니다.<br>또 다른 하늘은 마지막 날부터 관람자의 별로 이어집니다.</p>`),
      step('02 · 첫 번째 데이터', `<h3>가족 단톡방 내보내기</h3>
        <div class="figs"><div><strong>${ms.length}</strong><span>부모님이 나에게 보낸 메시지 (아빠 ${dad} · 엄마 ${mom})</span></div><div><strong>${mine.length}</strong><span>내가 부모님께 보낸 메시지 (답장 ${reply} · 선톡 ${first})</span></div></div>
        <p>대화 내용 텍스트 파일 안에서 <b>귀가와 안부에 관한 메시지</b>를 직접 골라 정리했습니다.</p>`),
      step('03 · 두 번째 데이터', `<h3>${L.name}시의 일몰 시각과 달의 모양</h3>
        <div class="figs"><div><strong>${Data.fmtHour(D.days[0].sunset)}</strong><span>${f(R.start)} 일몰</span></div><div><strong>${Data.fmtHour(D.days[D.dayIndex[last]].sunset)}</strong><span>${f(last)} 일몰</span></div></div>
        <p>위도 ${L.lat}°, 경도 ${L.lon}°에서 NOAA 태양 위치 근사식으로 날마다 계산했고,<br>달의 모양은 삭망월(29.53일)로 근사했습니다.</p>`),
      step('04 · 데이터 가공', `<h3>메시지마다 붙인 항목</h3>
        <div class="map">
          <span>보낸 사람</span><span>엄마 · 아빠 · 나</span>
          <span>보낸 시각</span><span>해가 지기 몇 분 전 / 진 지 몇 분 뒤</span>
          <span>분류</span><span>도착 · 안부</span>
          <span>유형</span><span>픽업 · 위치 확인 · 귀가 시각 확인 · 재촉·걱정 · 식사·날씨 안부 …</span>
          <span>말투</span><span>다정 · 걱정 · 재촉 · 확인 · 알림 · 미안 · 짧은 응답</span>
          <span>몰림</span><span>엄마가 ${M.BURST.windowMin}분 안에 ${M.BURST.minCount}번 이상 보낸 밤</span>
          <span>답장</span><span>답했는지 · 답하기까지 걸린 시간 · 내가 먼저 꺼낸 말인지</span>
          <span>그 밤의 결과</span><span>아빠·엄마 픽업 · 혼자 귀가 · 외박 · 답 없음</span>
        </div>`),
      step('05 · 시각화 규칙', `<h3>데이터가 화면에 어떻게 그려지는가</h3>
        <div class="map">
          <span>날짜</span><span>하늘 지도의 가로 자리</span>
          <span>보낸 시각</span><span>하늘 지도의 높이 · 귀갓길을 걷는 거리 · 행성계 궤도 위 자리</span>
          <span>보낸 사람</span><span>별의 모양과 색 (아빠 작은 별 · 엄마 번지는 별 · 나 흰 마름모)</span>
          <span>글자 수</span><span>별과 위성의 크기</span>
          <span>일몰 시각</span><span>분홍 일몰 선 · 하늘의 색</span>
          <span>해 진 뒤 경과</span><span>하늘의 어두움 · 알림음의 높이</span>
          <span>달의 나이</span><span>하늘의 달 모양</span>
          <span>몰림</span><span>귀갓길에서 화면이 번쩍이는 빛</span>
          <span>먼저 꺼낸 말</span><span>금빛 테두리</span>
          <span>답하지 않은 말</span><span>속이 빈 별</span>
        </div>`),
      step('06 · 개인정보', `<h3>주인공의 이름은 지니, 장소는 수원시</h3>
        <p>건강·주소처럼 민감한 메시지는 고르지 않았고, 원본 대화는 공개하지 않습니다.</p>
        <div class="intro__actions" style="margin-top:34px"><button class="btn-primary" data-go="prologue">출발하기 <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>`),
    ].join('');
    // 스크롤 상자 안에서 보이기 시작하면 나타난다 (한 번 나타나면 그대로)
    const box = document.getElementById('intro-main');
    io?.disconnect();
    io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) e.target.classList.add('is-shown'); }), { root: box, threshold: 0.35 });
    el.querySelectorAll('.about-step').forEach((sec) => io.observe(sec));
  }
  S.willLeave = () => { ui?.classList.add('is-leaving'); };
  S.leave = () => { if (ui) { ui.hidden = true; ui.classList.remove('is-in', 'is-leaving'); } };

  S.update = (dt) => {
    t += dt;
    prevCam = camX;
    camX += SPEED * u * dt;
    const before = Math.floor(phase);
    phase += SPEED * u * dt / (fh * 0.42);
    if (Math.floor(phase) !== before) Sound.step(0.35); // 배경이라 작게
    Sound.ambience(0.62 + 0.22 * Math.sin(t * 0.045)); // 그리기와 같은 하늘 어두움
  };

  function drawStreet(ctx) {
    // 하늘: 해질녘과 밤 사이를 천천히 오간다
    const dark = 0.62 + 0.22 * Math.sin(t * 0.045);
    const c = G.skyAt(dark);
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, c.top); sky.addColorStop(0.5, c.mid); sky.addColorStop(0.9, c.hor); sky.addColorStop(1, c.hor);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, groundY);
    // 오른쪽 지평선의 남은 노을
    const sun = ctx.createRadialGradient(W * 0.85, groundY, 0, W * 0.85, groundY, W * 0.6);
    sun.addColorStop(0, 'rgba(255,176,190,0.45)'); sun.addColorStop(0.5, 'rgba(190,140,220,0.15)'); sun.addColorStop(1, 'rgba(190,140,220,0)');
    ctx.fillStyle = sun; ctx.fillRect(0, 0, W, groundY);

    G.speckles(ctx, 0, 0, W, groundY * 0.95, t, 0.4, P.speckle, camX * 0.05);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const s of skyStars) G.dot(ctx, s.x, s.y, s.r, dark * (0.35 + 0.35 * Math.sin(t * 0.9 + s.ph)), '#fff6ea');
    ctx.restore();
    G.moon(ctx, W * 0.86, H * 0.16, 28 * u, 5.5, 0.9);

    // 먼 건물: 초점 밖이라 흐리게
    Motion.blurLayer(ctx, 'intro-far', M.MOTION.blur.far, W, H, (c) => {
      each(far, 0.45, 100, (b, sx) => {
        Far.draw(c, b, sx, groundY, dark, t);
      });
    });
    const fog = ctx.createLinearGradient(0, groundY - 260 * u, 0, groundY);
    fog.addColorStop(0, 'rgba(255,255,255,0)'); fog.addColorStop(1, c.hor.replace('rgb', 'rgba').replace(')', ',0.7)'));
    ctx.fillStyle = fog; ctx.fillRect(0, groundY - 260 * u, W, 260 * u);
    // 가까운 건물: 일러스트 조각이 있으면 그것으로
    if (Near.ready) {
      if (!nearItems) nearItems = Near.layout('intro-near', 0, span, H);
      const vis = []; each(nearItems, M.NEAR.parallax, 60, (it, sx) => vis.push({ it, sx }));
      vis.sort((a, b) => (a.it.b == null) - (b.it.b == null)); // 건물 먼저, 식물은 앞에
      Near.draw(ctx, vis, groundY, W, H, () => dark);
    }
    // 보케
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    each(bokehs, 1, 60, (b, sx) => G.bokeh(ctx, sx, b.y + Math.sin(t * 0.3 + b.ph) * 6 * u, b.r, 0.18, b.color));
    ctx.restore();
    // 땅
    const gg = ctx.createLinearGradient(0, groundY, 0, H);
    gg.addColorStop(0, G.mix(G.mix(P.ground.day[0], P.ground.night[0], dark), c.hor, 0.25));
    gg.addColorStop(0.35, G.mix(P.ground.day[0], P.ground.night[0], dark));
    gg.addColorStop(1, G.mix(P.ground.day[1], P.ground.night[1], dark));
    ctx.fillStyle = gg; ctx.fillRect(0, groundY, W, H - groundY);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, groundY, W, 1);
    const ry = groundY + (H - groundY) * 0.36, sp = 200 * u, off = camX % sp;
    for (let x = -off; x < W; x += sp) {
      const g2 = ctx.createLinearGradient(0, ry, 0, ry + 16 * u);
      g2.addColorStop(0, 'rgba(255,255,255,0.13)'); g2.addColorStop(1, 'rgba(255,255,255,0.02)');
      ctx.fillStyle = g2; G.roundRect(ctx, x, ry, 130 * u, 16 * u, 8 * u); ctx.fill();
    }
    // 가로등 (땅 다음: 받침과 바닥의 빛이 보이게)
    const lh = fh * M.STREETLIGHT.heightPerFigure;
    each(lamps, 1, lh, (l, sx) => G.streetLamp(ctx, sx, groundY + 4 * u, lh, dark));
  }

  S.draw = (ctx) => {
    if (video && video.readyState >= 2) {
      // 실제 영상: 화면을 덮도록 맞춘다
      const k = Math.max(W / video.videoWidth, H / video.videoHeight);
      ctx.drawImage(video, (W - video.videoWidth * k) / 2, (H - video.videoHeight * k) / 2, video.videoWidth * k, video.videoHeight * k);
    } else {
      drawStreet(ctx);
      const sx = W * M.INTRO.figureX;
      // 잔상
      const fctx = fb.step(camX - prevCam, M.WALK.trailDecay);
      fctx.globalCompositeOperation = 'lighter';
      G.glow(fctx, sx, groundY - fh * 0.42, fh * 0.3, 0.007, '#ffe6d6');
      G.glow(fctx, sx, groundY - 4, fh * 0.2, 0.022, '#ffc4cf');
      fb.drawTo(ctx);
      G.figure(ctx, sx, groundY, fh, phase, { dark: 0.62 + 0.22 * Math.sin(t * 0.045) });
      // 앞쪽의 큰 보케 (초점 밖): 크게 흐리게
      Motion.blurLayer(ctx, 'intro-fg', M.MOTION.blur.fg, W, H, (c) => {
        each(fgBokeh, 1.6, 200, (b, x) => G.bokeh(c, x, b.y + Math.sin(t * 0.25 + b.ph) * 10 * u, b.r, 0.12, b.color));
      }, 'lighter');
    }
    // 글자가 읽히도록 위(제목)·아래(버튼)를 어둡게. 가운데의 소녀는 밝게 둔다
    const lg = ctx.createLinearGradient(0, 0, 0, H * 0.5);
    lg.addColorStop(0, 'rgba(6,8,28,0.6)'); lg.addColorStop(0.75, 'rgba(6,8,28,0.18)'); lg.addColorStop(1, 'rgba(6,8,28,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H * 0.5);
    const bgr = ctx.createLinearGradient(0, H * 0.6, 0, H);
    bgr.addColorStop(0, 'rgba(6,8,28,0)'); bgr.addColorStop(1, 'rgba(6,8,28,0.55)');
    ctx.fillStyle = bgr; ctx.fillRect(0, H * 0.6, W, H * 0.4);
  };

  S.onKey = (e, down) => {
    if (!down || e.repeat) return false;
    if (e.code === 'Enter' || e.code === 'Space') { App.go('story', { kind: 'prologue' }); return true; }
    if (e.code === 'Digit2') { App.go('night', { key: randomNight() }); return true; }
    if (e.code === 'Digit3') { App.go('sky', { highlight: App.state.lastNight }); return true; }
    return false;
  };

  // 버튼
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#intro [data-go]');
    if (!b || App.name !== 'intro') return;
    const go = b.dataset.go;
    if (go === 'prologue') { App.go('story', { kind: 'prologue' }); return; }
    if (go === 'night') App.go('night', { key: randomNight() }); // 하룻밤: 기록된 밤 중 하나로 무작위 워프
    else if (go === 'sky') App.go('sky', { highlight: App.state.lastNight });
    else App.go('sky');
  });

  window.ScreenIntro = S;
})();
