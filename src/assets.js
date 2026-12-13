/* =========================================================
 * 일러스트 소스 불러오기 — 비주얼 2단계
 *   assets/ 의 PNG 를 미리 불러 둔다. 하나라도 못 불러오면 그 자리는 지금처럼 코드 그림을 쓴다.
 *   목록·기준점은 mapping.js ASSETS, 만드는 규칙은 assets/00_제작목록.md
 * ========================================================= */
(function () {
  const A = window.MAPPING.ASSETS;
  const Assets = window.Assets = { walk: null };

  const load = (src) => new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = src;
  });

  // 걷기 프레임: 전부 불러와야 쓴다 (한 장이라도 빠지면 걸음이 튀므로)
  const W = A.walk;
  const files = Array.from({ length: W.frames }, (_, i) => `${A.base}01_character/char-walk-${String(i + 1).padStart(2, '0')}.png`);
  Promise.all(files.map(load)).then((ims) => {
    if (ims.every(Boolean)) Assets.walk = ims;
    else console.info('[assets] 걷기 프레임이 다 없어 코드 캐릭터를 씁니다');
  });
})();
