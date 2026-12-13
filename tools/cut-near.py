# 건물·식물·가로등 그림(미드저니, 평면 + 가는 선)을 한 채(한 그루)씩 잘라
# 투명 PNG + 창문 빛 마스크 + 목록(near-data.js)으로 만든다.
#   python3 tools/cut-near.py <원본 폴더> assets/02_background/near
# 원본: 43.webp·44.webp(건물 4채씩) · 41.webp(식물 5) · 42.webp(가로등 4종 → 세 번째)
# 새 그림의 창문은 '켜진' 크림색이라, 본 그림에서는 꺼진 유리색으로 바꾸고 크림색 자리를 빛 마스크로 쓴다.
import sys, json, random, time
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT = sys.argv[1], sys.argv[2]
REF = 500  # 이 원본 크기에서 '2층 건물 높이'로 보는 px (새 건물은 4–5층이라 화면 높이가 예전과 비슷해지게)
BUILD = [  # (파일, 밑동 y(땅선 바로 위), [(x0,x1) 대략]) — 실제 좌우 끝은 그림에서 찾는다
  ('43.webp', 706, [(40, 380), (425, 725), (760, 1040), (1090, 1410)]),
  ('44.webp', 683, [(55, 350), (395, 700), (725, 1065), (1095, 1410)]),
]
PLANT = ('41.webp', 676, [(120, 340, 'tree'), (380, 655, 'tree'), (695, 865, 'pots'), (905, 1030, 'shrub'), (1075, 1335, 'pots')])
LAMP = ('42.webp', 1258, (455, 615))
GLASS = np.array([70, 76, 108])  # 꺼진 창 유리색 (남회색)

def comps(mask):
    H, W = mask.shape; seen = np.zeros_like(mask, bool); out = []
    for y0, x0 in np.argwhere(mask):
        if seen[y0, x0]: continue
        st = [(y0, x0)]; seen[y0, x0] = True; pts = []
        while st:
            y, x = st.pop(); pts.append((y, x))
            for yy, xx in ((y+1,x),(y-1,x),(y,x+1),(y,x-1)):
                if 0 <= yy < H and 0 <= xx < W and mask[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True; st.append((yy, xx))
        out.append(np.array(pts))
    return out

def soft_cut(a, base, x0, x1, lo=14, span=26):
    """흰(밝은) 바탕에서 부드럽게 떼어 낸다 — 가는 선 그림(가지, 가로등)용"""
    bg = np.median(a[:30].reshape(-1, 3), 0); diff = np.abs(a - bg).max(2)
    al = np.clip((diff[:base + 1, x0:x1] - lo) / span, 0, 1)
    # 바탕 얼룩(작은 점) 지우기: 큰 덩어리에 붙지 않은 점은 버린다
    keep = np.zeros(al.shape, bool)
    for c in comps(al > 0.35):
        if len(c) >= 120: keep[c[:, 0], c[:, 1]] = True
    keep = np.asarray(Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    al = al * keep
    ys, xs = np.nonzero(al > 0.35); top, l, r = ys.min(), xs.min(), xs.max() + 1
    rgba = Image.fromarray(a[top:base + 1, x0 + l:x0 + r].astype(np.uint8)).convert('RGBA')
    rgba.putalpha(Image.fromarray((al[top:, l:r] * 255).astype(np.uint8)))
    return rgba

man = {'ref': REF, 'ver': time.strftime('%m%d%H%M'), 'buildings': [], 'plants': []}  # ver: 그림을 바꾸면 브라우저가 새로 받게
rnd = random.Random(7); bi = 0
for name, base, cuts in BUILD:
    a = np.asarray(Image.open(f'{SRC}/{name}').convert('RGB')).astype(int)
    bg = np.median(a[:30].reshape(-1, 3), 0); hit = np.abs(a - bg).max(2) > 30
    for cx0, cx1 in cuts:
        sub = hit[:base + 1, cx0:cx1]
        dense = np.nonzero(sub[base - 120:base].mean(0) > 0.6)[0]      # 아래쪽이 꽉 찬 열 = 건물 몸
        l, r = dense.min(), dense.max() + 1
        # 위쪽 돌출(물탱크·난간·간판)도 포함: 몸 좌우로 조금 넓힌 범위에서 열마다 첫 '두꺼운' 선부터 아래
        l2, r2 = max(0, l - 26), min(sub.shape[1], r + 26)
        alpha = np.zeros(sub.shape, np.uint8)
        thick = sub & np.roll(sub, -1, 0) & np.roll(sub, -2, 0)
        for x in range(l2, r2):
            ys = np.nonzero(thick[:, x])[0]
            if not len(ys): continue
            if x < l or x >= r:                                          # 몸 바깥 열: 붙어 있는 덩어리만 (전선 제외)
                if sub[base - 4, x] and ys[0] < base - 30: alpha[ys[0]:, x] = 255
            else: alpha[ys[0]:, x] = 255
        # 지붕 위 가는 것(안테나·난간 기둥)도 그림 그대로: 몸 범위 안의 선 픽셀은 살린다
        alpha[:, l:r] = np.maximum(alpha[:, l:r], (sub[:, l:r] * 255).astype(np.uint8))
        ys, xs = np.nonzero(alpha); top, xl, xr = ys.min(), xs.min(), xs.max() + 1
        rgb = a[top:base + 1, cx0 + xl:cx0 + xr].copy(); al = alpha[top:, xl:xr]
        # 켜진 창(크림색) 찾기
        R_, G_, B_ = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        cream = (R_ > 222) & (G_ > 192) & (B_ > 140) & (B_ < 200) & (R_ - B_ > 40) & (al > 200)
        cm = np.asarray(Image.fromarray((cream * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))) > 0
        wins, light = [], np.zeros(cm.shape + (3,), np.uint8)
        lum = rgb.mean(2)
        for c in comps(cm):
            if len(c) < 40: continue
            yy, xx = c[:, 0], c[:, 1]; x_, y_, w_, h_ = int(xx.min()), int(yy.min()), int(np.ptp(xx)) + 1, int(np.ptp(yy)) + 1
            g = rnd.randrange(3)
            # 창 상자 안의 유리 전체 (종이 결 때문에 크림 판정에서 빠진 점까지): 밝고 따뜻한 픽셀, 창틀 선은 남긴다
            by0, by1, bx0, bx1 = max(0, y_ - 2), y_ + h_ + 2, max(0, x_ - 2), x_ + w_ + 2
            box = (lum[by0:by1, bx0:bx1] > 150) & (R_[by0:by1, bx0:bx1] - B_[by0:by1, bx0:bx1] > 18)
            cream[by0:by1, bx0:bx1] |= box
            light[by0:by1, bx0:bx1, g] = np.maximum(light[by0:by1, bx0:bx1, g], box * 255)
            wins.append([x_, y_, w_, h_, g])
        # 마스크는 크림 픽셀 전체(얇은 조각 포함)를 가장 가까운 창 묶음에 — 간단히: 작은 조각은 묶음 0
        rest = cream & ~light.any(2); light[rest, 0] = 255
        # 본 그림: 크림 자리를 꺼진 유리색으로 (종이 결은 살린다)
        lum = rgb.mean(2, keepdims=True); grain = lum - lum[cream].mean() if cream.any() else 0
        off = np.clip(GLASS + grain * 0.5, 0, 255)
        rgb[cream] = off[cream] if np.ndim(off) == 3 else off
        rgba = Image.fromarray(rgb.astype(np.uint8)).convert('RGBA')
        rgba.putalpha(Image.fromarray(al).filter(ImageFilter.GaussianBlur(0.4)))
        bi += 1; f = f'near-bld-{bi:02d}'; rgba.save(f'{OUT}/{f}.png')
        lights = []
        for g in range(3):
            if not light[..., g].any(): lights.append(None); continue
            m_ = np.zeros(cm.shape + (4,), np.uint8); m_[..., :3] = 255
            m_[..., 3] = np.asarray(Image.fromarray(light[..., g]).filter(ImageFilter.GaussianBlur(0.6)))
            Image.fromarray(m_, 'RGBA').save(f'{OUT}/{f}-light-{"abc"[g]}.png'); lights.append(f'{f}-light-{"abc"[g]}.png')
        man['buildings'].append({'file': f + '.png', 'lights': lights, 'w': rgba.width, 'h': rgba.height, 'windows': wins})
        print(f, rgba.size, 'windows', len(wins))

name, base, cuts = PLANT
a = np.asarray(Image.open(f'{SRC}/{name}').convert('RGB')).astype(int)
for i, (x0, x1, kind) in enumerate(cuts, 1):
    rgba = soft_cut(a, base, x0, x1)
    f = f'near-plant-{i:02d}'; rgba.save(f'{OUT}/{f}.png')
    man['plants'].append({'file': f + '.png', 'w': rgba.width, 'h': rgba.height, 'kind': kind})
    print(f, kind, rgba.size)

# 가로등 (세 번째): 등갓 발광면 자리 = 빛이 나오는 점
name, base, (x0, x1) = LAMP
a = np.asarray(Image.open(f'{SRC}/{name}').convert('RGB')).astype(int)
rgba = soft_cut(a, base, x0, x1)
px = np.asarray(rgba).astype(int); R_, G_, B_, A_ = px[..., 0], px[..., 1], px[..., 2], px[..., 3]
lens = (R_ > 225) & (G_ > 195) & (B_ < 210) & (R_ - B_ > 25) & (A_ > 200)
ys, xs = np.nonzero(lens)
lamp = {'file': 'prop-streetlamp.png', 'w': rgba.width, 'h': rgba.height,
        'light': [float(xs.mean()), float(ys.max())] if len(xs) else [rgba.width * 0.7, rgba.height * 0.05],
        'lensW': int(np.ptp(xs)) + 1 if len(xs) else 30, 'pole': float(np.nonzero(np.asarray(rgba)[-30:, :, 3].mean(0) > 128)[0].mean())}
rgba.save(f'{OUT}/prop-streetlamp.png'); man['lamp'] = lamp
print('lamp', rgba.size, lamp)
open(f'{OUT}/near-data.js', 'w').write('/* tools/cut-near.py 가 만든 목록. 직접 고치지 말 것 */\nwindow.NEAR_DATA = ' + json.dumps(man, ensure_ascii=False) + ';\n')
