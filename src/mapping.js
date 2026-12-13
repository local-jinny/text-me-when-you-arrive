/* =========================================================
 * 매핑 규칙 — 한곳에 모아 둔 상수
 * TouchDesigner로 옮길 때 이 표를 그대로 CHOP/DAT 상수로 옮기면 된다.
 * placeholder: true 인 항목은 아직 데이터가 없어 고정값으로 연출하는 자리.
 * ========================================================= */
window.MAPPING = {
  COLORS: {
    bg: '#0c0f24',      // 배경 (짙은 남색)
    night: '#0b0f2e',   // 밤
    day: '#7fa2df',     // 낮
    sub: '#9aa3c7',     // 보조 글자
    bright: '#f6f1ec',  // 밝은 면
  },

  // 블루아워 무드: 해 진 뒤 경과(dark 0→1)에 따라 낮 → 해질녘 → 밤 키프레임 사이를 보간
  PALETTE: {
    sky: {
      day:   { top: '#5a84d6', mid: '#82a4e4', hor: '#b4c6ec' },
      dusk:  { top: '#2c4fc0', mid: '#9a7fd6', hor: '#f7b0bc' }, // 코발트 → 분홍 지평선
      night: { top: '#090c2a', mid: '#182063', hor: '#4a3a86' },
      deep:  { top: '#05071a', mid: '#0e1345', hor: '#2a2462' },  // 해 진 지 2시간 이후
    },
    building: {
      near: { day: ['#5d74cc', '#4a5cb4'], night: ['#20286c', '#121640'] },
      far:  { day: ['#9fb4ea', '#8a9fe2'], night: ['#2c3484', '#1d235f'] },
    },
    ground: { day: ['#6079c6', '#3d529f'], night: ['#1a2058', '#0b0e2a'] },
    window: ['#ffb6c8', '#ffd59c', '#ffc6a8'],               // 분홍·호박빛 창
    lamp: '#ffd9a6', lampPool: '#ffb3c2',
    bokeh: ['#ff8fb0', '#ffc08a', '#ffe28e', '#ff5f78', '#cfe0ff', '#ffffff'],
    speckle: '#ffd86b',                                       // 금빛 반짝임
    figure: { coat: '#fbf1e4', hair: '#2b2028', bag: '#e8d5a2' },
    grain: 0.13, vignette: 0.45,
    grainOn: false,   // 그레인 레이어 (프레임이 튀어 잠시 끔. true 로 바꾸면 다시 켜진다)
  },

  // 글자 체계 (px). 중요한 것만 크게: 화면 제목·시계 > 날짜 > 핵심 정보 > 본문 > 보조 > 조작 안내
  TYPE: { clock: 56, display: 40, title: 30, lead: 20, body: 17, caption: 15, micro: 14 },

  // 타이틀 서체: 제목·날짜·영문 제목만 Dongle(Google Fonts). 본문은 Pretendard 그대로.
  // Dongle은 같은 px에서 글자가 작게 보여 scale 배로 키운다
  TITLE_FONT: { family: "'Dongle'", scale: 1.55, tracking: 0 },

  // 말풍선: 카카오톡 노랑
  BUBBLE: { them: '#fee500', themText: '#191919', me: '#ffffff', meText: '#191919' },

  // 인트로: video 에 'assets/intro.mp4' 같은 경로를 넣으면 캔버스 대신 그 영상을 배경으로 쓴다
  INTRO: { video: null, figureX: 0.5 }, // 소녀는 화면 가운데
  // 캐릭터 키 = 화면 높이 × ratio (최대 max px). 클수록 가까이 보인다
  FIGURE: { night: { ratio: 0.28, max: 300 }, intro: { ratio: 0.3, max: 320 } },

  // 공공 데이터 기준
  LOCATION: { name: '수원', lat: 37.263, lon: 127.028 },
  RANGE: { start: '2026-09-01', end: '2026-12-21', recordEnd: '2026-12-06' },
  CALENDAR_START: '2026-08-31', // 월요일. 17주 × 7일
  MOON: { synodic: 29.530588 }, // 평균 삭망월(일). 달의 나이·달 그림의 위상

  // 시간축: 모두의 하늘 세로축, 하룻밤 귀갓길 가로축
  HOUR_START: 6,   // 시트 v3에는 아침 메시지(6:53~)도 있다
  HOUR_END: 24,

  // 일몰 시각 → 달력 칸 명도 (19:05 밝은 회색 → 17:15 거의 검정)
  SUNSET_SHADE: { lateHour: 19 + 5 / 60, lightColor: '#a6bff0', earlyHour: 17 + 15 / 60, darkColor: '#10143a', duskTint: '#f0a9bb' },

  // 해 진 뒤 경과 → 하늘의 어두움 (0 = 낮, 1 = 완전한 밤)
  DUSK: { fullDarkAfterHour: 1.7 },

  // 글자 수 → 별 크기
  LENGTH: { min: 4, max: 55 },

  // 보낸 사람 → 별의 성격
  STAR: {
    dad: { label: '아빠의 메시지', core: [2.6, 5.0], glow: 5.5, blinkHz: 0.5, color: '#f2f6ff', glowColor: '#a8c2ff' },   // 작고 일정하게 깜빡이는 푸른 흰빛
    mom: { label: '엄마의 메시지', core: [3.6, 7.0], bokeh: [20, 46], breatheHz: 0.13, color: '#fff2f5', glowColor: '#ff9cb8' }, // 크게 번지는 분홍빛
  },

  // 내가 보낸 메시지: 부모님 별과 구분되는 작은 흰빛 마름모 (먼저 꺼낸 말은 금빛 테두리)
  ME_STAR: { label: '나의 메시지', size: [2.4, 4.4], color: '#ffffff', glowColor: '#fff3c4', firstColor: '#ffd27a' },

  // 몰림: 엄마 메시지가 10분 안에 3개 이상
  BURST: { windowMin: 10, minCount: 3 },

  // flash: 밝기 급상승 후 천천히 감쇠. 안전 규칙: 초당 3회 이하
  FLASH: { minIntervalSec: 0.34, attackSec: 0.05, decaySec: 1.1, peakAlpha: 0.26, maxAlpha: 0.34 },

  // 하룻밤 걷기
  WALK: { durationSec: 75, fastMultiplier: 5, rewindMultiplier: 3, trailDecay: 0.988, arriveGapSec: 1.3 }, // arriveGapSec: 메시지가 몰려도 말풍선은 이 간격(초) 이상 두고 하나씩 // 되감기는 걷기의 3배 속도

  // 아직 데이터가 없는 매핑 (기획안의 보안등·생활인구)
  STREETLIGHT: { spacingPx: 520, heightPerFigure: 1.75, placeholder: true }, // 보안등 밀도 → 가로등 간격. 높이 = 캐릭터 키 × heightPerFigure
  BOKEH: { count: 22, placeholder: true },              // 귀가 시간대 여성 생활인구 → 보케 개수

  // 답장 문구 (화면 2)
  REPLY: { dad: '지금 가는 중!', mom: '응 엄마 지금 갈게', arrive: '도착했어' },

  // 스토리 화면 (화면 사이 장면). cps = 초당 타이핑 글자 수, gap = 문장 사이 쉬는 시간(초)
  // reply: 프롤로그에서 아무 키나 누르면 한 글자씩 써지는 답장 · endingReply: 엔딩(동지)에서 내가 먼저 보내는 메시지
  STORY: { cps: 24, gap: 1.0, sender: '가족', prompt: '도착하면 연락해', reply: '네, 도착하면 연락할게요', endingReply: '집에 도착했어요. 기다려 줘서 고마워요' },

  // 비주얼 1단계: 깊이와 반응 (src/motion.js)
  //   spring: 탄성(K 클수록 빠름, Damp 클수록 덜 출렁임) · layerRes: 흐린 레이어를 그리는 해상도
  //   blur: 초점 밖 레이어 흐림(px) · hover: 마우스를 올렸을 때 커지는 배율 · transitionSec: 화면 전환(확대되며 흐려지는 디졸브)
  MOTION: {
    springK: 180, springDamp: 15, layerRes: 0.5,
    blur: { far: 2, fg: 7 },     // 먼 건물: 몽글하게, 그래도 창 줄은 어렴풋이
    hover: { cell: 1.1, star: 1.8, card: 1.04, visitor: 1.7 },
    transitionSec: 0.75,
    // 자동 화질: 기본은 최고 화질(해상도 ×2). 실제 프레임 간격이 gapBudgetMs(약 40fps)를 downAfterSec 동안 넘을 때만
    // 한 단계(×1.5) 낮추고, upAfterSec 동안 60fps 가 유지되면 다시 올린다
    quality: { dpr: [2, 1.5], layerRes: [0.5, 0.4], gapBudgetMs: 25, downAfterSec: 3, upAfterSec: 5 },
  },

  // 아카이브(모두의 별): 관람자가 보낸 메시지 → 별
  //   가로 = 보낸 날(오늘), 세로 = 직접 고른 귀가 시각, 크기 = 글자 수, 색 = 받는 사람
  //   이 기기의 브라우저에만 저장(storageKey)하고 CSV로 내보낸다
  ARCHIVE: {
    storageKey: 'arrive-archive-v1', maxLen: 30,
    recipients: [
      { id: 'mom', label: '엄마', color: '#ffd98a' },
      { id: 'dad', label: '아빠', color: '#ffd98a' },
      { id: 'family', label: '가족', color: '#ffd98a' },
      { id: 'friend', label: '친구', color: '#9ff0d8' },
      { id: 'me', label: '나에게', color: '#ffffff' },
    ],
    phrases: ['도착했어', '지금 가는 중', '조심히 와', '어디야?', '기다려 줘서 고마워'],
  },

  // 사운드 (src/sound.js, 모두 Web Audio 합성). 스피커 시연 기준
  //   volume 전체 음량 · messageGain 알림음 크기 · maxVoices 동시에 울리는 알림 수(몰림 대비)
  //   highpassHz 이 아래 저음은 자른다(스피커 웅웅거림 방지) · reverbSec 잔향 길이
  //   dad/mom: baseHz 기준음, decay [짧은 메시지, 긴 메시지] 울림 길이(초), verb 잔향 양, partials [배수, 크기, 감쇠 비율]
  //   pitch: 해 진 뒤 minutesPerStep 분마다 scale(펜타토닉, 반음 단위) 한 칸씩 내려간다
  SOUND: {
    storageKey: 'arrive-muted', volume: 0.8, messageGain: 0.32, maxVoices: 3, highpassHz: 140, reverbSec: 2.6, verbByLength: 0.25,
    dad: { baseHz: 880, decay: [0.45, 1.1], verb: 0.18, partials: [[1, 1, 1], [2.76, 0.32, 0.45], [5.4, 0.1, 0.22]] },
    mom: { baseHz: 659.3, interval: 5, gap: 0.13, decay: [0.9, 2.4], verb: 0.38, partials: [[1, 1, 1], [2, 0.28, 0.6], [3, 0.1, 0.35]] },
    pitch: { minutesPerStep: 45, scale: [0, -3, -5, -7, -10, -12] }, // 최대 한 옥타브까지만 (스피커에서 둔해지지 않게)
    // 2단계. 배경 음악 = 우주 같은 앰비언스 + 조용한 피아노 루프 (D장조, MIDI 번호: 60 = 가온 도, 62 = 레)
    //   bpm 72 · 12마디 = 40초 한 바퀴. chords: 마디별 왼손 화음 [베이스, 위로…] · melody: [마디(0부터), 박, 음, 길이(박)]
    //   leftGain/melodyGain 피아노 크기 · pianoLowpass 둥글기 · pianoVerb/pianoSpace/pianoEcho 잔향·공간·메아리 양
    //   spaceSec 공간 잔향 길이 · amb: 바람(wind)·반짝임(shimmer)·낮은 지속음(drone) 크기, level + byDark × 어두움
    //   걸음: 지금 마디 화음의 음 하나 (noteGain 크기, noteDecay 울림, restChance 쉼표 확률)
    //   scenes: 화면별 배경 음악 크기 / sceneDark: 하룻밤·인트로 밖에서 쓸 어두움
    music: {
      bpm: 72,
      chords: [
        [50, 57, 61, 64],  // Dmaj9
        [47, 54, 57, 62],  // Bm7
        [43, 55, 59, 66],  // Gmaj7
        [45, 57, 62, 64],  // Asus4
        [42, 57, 62, 64],  // D/F#
        [40, 54, 59, 62],  // Em9
        [43, 55, 62, 66],  // Gmaj9
        [45, 57, 61, 64],  // A
        [47, 57, 62, 66],  // Bm7
        [43, 55, 59, 62],  // Gmaj7
        [40, 55, 59, 62],  // Em7
        [45, 57, 62, 64],  // Asus4 → 처음으로
      ],
      melody: [
        [0, 0, 78, 2], [0, 2, 76, 1], [0, 3, 73, 1],
        [1, 0, 74, 3], [1, 3, 73, 0.5], [1, 3.5, 71, 0.5],
        [2, 0, 71, 2], [2, 2, 74, 1], [2, 3, 78, 1],
        [3, 0, 76, 3.5],
        [4, 0, 78, 1.5], [4, 1.5, 81, 0.5], [4, 2, 78, 1], [4, 3, 76, 1],
        [5, 0, 74, 2], [5, 2, 71, 2],
        [6, 0, 71, 1], [6, 1, 74, 1], [6, 2, 79, 2],
        [7, 0, 78, 2], [7, 2, 76, 2],
        [8, 0, 74, 1.5], [8, 1.5, 73, 0.5], [8, 2, 71, 2],
        [9, 0, 74, 1], [9, 1, 71, 1], [9, 2, 67, 2],
        [10, 0, 69, 2], [10, 2, 71, 1], [10, 3, 74, 1],
        [11, 0, 76, 3],
      ],
      leftGain: 0.017, melodyGain: 0.026, pianoLowpass: 2600, pianoVerb: 0.35, pianoSpace: 0.55, pianoEcho: 0.16, echoFeedback: 0.28,
      spaceSec: 7, spaceGain: 0.5,
      amb: { wind: 0.028, shimmer: 0.002, drone: 0.0035, level: 0.55, byDark: 0.45 },
      // 발걸음(실제 신발 소리를 잡음으로 합성): stepGain 크기 · stepGapSec 최소 간격 · stepTone 밝기(Hz)
      stepGain: 0.16, stepGapSec: 0.16, stepTone: 900,
      noteGain: 0.035, noteDecay: 1.4, noteLowpass: 1600, noteVerb: 0.4, restChance: 0.3, minGapSec: 0.3,
      scenes: { intro: 0.75, night: 0.7, opening: 0.6, calendar: 0.4, prologue: 0.55, recap: 0.65, sky: 0.7, ending: 0.75, decide: 0.7, archive: 0.6, farewell: 0.85 },
      sceneDark: { calendar: 0.5, prologue: 0.6, opening: 0.55, recap: 0.85, sky: 0.7, ending: 0.95, decide: 0.9, archive: 0.8, farewell: 0.95 },
    },
    // 3단계. 답장 쓰기·보내기·별 (모두 D장조 사인 음)
    //   typeScale: 답장 한 글자마다 오르내리는 오르골 음 · narrate: 내레이션 글자 '톡' (false 로 끄기)
    //   riseNotes: 별이 올라갈 때 아래→위 화음 음 · bloom: 엔딩에서 36개 별이 밝아질 때 퍼지는 화음
    //   landNote: 별이 닿을 때 음 (받는 사람별: 가족 D5 · 친구 F#5 · 나에게 A5)
    // 4단계. 회고 카드·모두의 하늘
    //   replay: 회고 카드에서 그 밤의 메시지를 replaySpacing 초 간격으로 다시 (몰린 밤은 replayMaxSec 안에)
    sky: { replaySpacing: 0.35, replayMaxSec: 3.5, replayGain: 0.35 },
    // 5단계. 작은 반응음
    //   tap: 모두의 별 칩을 고를 때 · slider: 귀가 시각 슬라이더(해 진 뒤 45분마다 알림음 규칙대로 음이 내려감) · star: 관람자 별에 올릴 때
    ui: { previewGain: 0.22, tapNote: 76, tapGain: 0.035, sliderBase: 81, sliderGain: 0.04, starGain: 0.045 },
    // 6단계. 새 반응음 — transition 화면 전환 바람 · select 하늘에서 별 고르기 · mode 별 지도↔행성계 · focus 메시지에서 멈춤(배경을 focusDuck 배로 낮춤)
    //   pass 그냥 걷기 · confirm 버튼으로 고르기 · reveal 꾹 눌러 설명 · openMsg/close 회고 행성 메시지 펼치기·닫기
    fx: {
      // transition: 화면이 바뀔 때 약 2.4초 — 바람이 위로 쓸려 오르고(transGain) 화음 음이 아래→위로 흩어진 뒤(transNotes) 높은 음 하나가 남는다
      transGain: 0.03, transNotes: [62, 66, 69, 74, 78, 81], transNoteGain: 0.03, transNote: 86, transNoteGain2: 0.022, transGlideGain: 0.018,
      selectMsgGain: 0.42, selectNotes: [81, 86], selectGain: 0.03,
      modeNotes: [69, 74, 78, 81], modeGain: 0.022,
      focusGain: 0.016, focusDuck: 0.45,
      passNotes: [76, 71], passGain: 0.03,
      confirmNotes: [74, 78, 81], confirmGain: 0.035,
      revealNote: 88, revealGain: 0.012,
      openMsgGain: 0.3, openMeNote: 81, openMeGain: 0.03, closeNote: 69, closeGain: 0.022,
    },
    reply: {
      typeScale: [74, 76, 78, 81, 83], typeGain: 0.08,
      narrate: true, narrateScale: [69, 71, 74], narrateGain: 0.014, narrateGapSec: 0.11,
      vibrateGain: 0.06, sendGain: 0.06,
      riseNotes: [62, 66, 69, 73, 76, 78, 81], riseGain: 0.045,
      bloom: [50, 57, 62, 66, 69, 73, 76, 81], bloomGain: 0.04,
      landNote: { small: 81, family: 74, friend: 78, me: 81 }, landGain: 0.06,
    },
  },

  // 먼 건물(도형 실루엣, src/far.js): 크기 배율. 가까운 건물 위로 스카이라인이 보이도록
  FAR: { scale: 1.35 },

  // 가까운 거리(일러스트 건물·식물 조각, src/near.js). 건물은 길 건너편이라 캐릭터보다 조금 느리게 지나간다
  NEAR: {
    storyH: 0.32,        // 2층 건물 높이 = 화면 높이 × 이 값 (하늘의 별이 가려지지 않게)
    plantScale: 0.85,    // 식물 크기 (건물 대비)
    parallax: 0.8,       // 1 = 캐릭터와 같은 속도 (작아진 만큼 더 멀리)
    sink: 2,             // 밑동을 땅선 아래로 살짝 (이음새 가리기)
    res: 0.6, blur: 1.1, // 몽글하게: 낮은 해상도 배율 · 흐림(px). 길 건너편이라 초점 밖 → 인물과 분리
    treeChance: 0.4, alleyChance: 0.45, potChance: 0.3, // 빽빽하지 않게: 골목 틈·나무를 더 자주
    nightRGB: '14,18,62', nightTint: 0.62, // 밤에 건물을 누르는 색과 최대 세기
    lampNight: 0.55,     // 밤에 가로등 그림을 누르는 세기 (빛은 코드가 따로 켠다)
  },

  // 일러스트 소스 (assets/). 크기·기준점은 assets/_templates 가이드 기준(px)
  ASSETS: {
    base: 'assets/',
    walk: {
      frames: 12,            // char-walk-01 … 12 : 두 걸음 한 바퀴
      canvas: [512, 640],
      foot: [256, 600],      // 발끝 중심 (바닥선)
      height: 480,           // 발끝 → 머리 꼭대기
      phone: [330, 270],     // 휴대폰 화면 빛을 얹는 자리
      nightTint: 0.2,        // 밤이 깊을수록 캐릭터를 남색으로 살짝 눌러 배경과 섞는다 (0 = 끔)
      shadow: 0.28,          // 발밑 그림자 진하기
      // 인물 뒤 흐림(배경과 분리): 크기는 캐릭터 키 기준, blur px, dim 어둡게(1=그대로), alpha 0 = 끔
      backdrop: { width: 1.9, height: 1.6, blur: 14, dim: 0.62, saturate: 0.75, alpha: 1, halo: 0.16 },
    },
  },

};
