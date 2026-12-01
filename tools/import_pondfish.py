"""魚池的魚（游泳 3 張）→ sprites/uik/pondfish.png（每格 26×15）
V2.1 換成跟釣魚圖一致的 14 種：art/src/fish14a.png（第 1～7 隻）、fish14b.png（第 8～14 隻），洋紅底 7 列 × 3 欄（尾巴上／中／下）
整張圖找每一隻魚：大塊＝魚身，小塊（鬍鬚、亮片）歸給最近的那隻魚，不會切到隔壁的魚
列順序：小溪魚 鯉魚 鯰魚 香魚 雨點魚 錦鯉 晨露魚 夕陽鱒 月光魚 雷光鰻 彩虹鱒 星空魚 暴風鯰王 金龍魚
用法：python3 tools/import_pondfish.py"""
import numpy as np
from PIL import Image
from scipy import ndimage
CW, CH, COLS = 26, 15, 3
def fishes(path, ROWS):
    a = np.asarray(Image.open(path).convert('RGBA')).copy()
    r, g, b = (a[..., i].astype(int) for i in range(3))
    a[(r > 150) & (b > 150) & (g < 140) & (r - g > 60) & (b - g > 60), 3] = 0
    m = a[..., 3] > 0; m = ndimage.binary_opening(m, iterations=1)
    ed = m & ~ndimage.binary_erosion(m, iterations=2); pink = (r - g > 40) & (b - g > 40); a[ed & pink, :3] = (42, 23, 10)   # 邊緣混到洋紅的像素改成深咖啡描邊
    a[~m, 3] = 0
    lab, n = ndimage.label(m); sz = np.array(ndimage.sum(m, lab, range(1, n + 1))); objs = ndimage.find_objects(lab)
    order = np.argsort(-sz); N = ROWS * COLS; mains = sorted(order[:N])
    assert sz[order[N - 1]] > 4 * max(sz[order[N]] if n > N else 1, 1), ('魚身跟碎片分不開', path, sz[order[N - 1]], sz[order[N]])
    def dist(bb, c):
        y, x = c; dy = max(bb[0].start - y, 0, y - bb[0].stop); dx = max(bb[1].start - x, 0, x - bb[1].stop); return (dy * dy + dx * dx) ** .5
    owner = {}
    for k in range(n):
        if sz[k] < 6: continue
        if k in mains: owner[k] = k; continue
        c = ndimage.center_of_mass(m, lab, k + 1); d, j = min((dist(objs[j], c), j) for j in mains)
        if d < 30: owner[k] = j
    cen = {j: ((objs[j][0].start + objs[j][0].stop) / 2, (objs[j][1].start + objs[j][1].stop) / 2) for j in mains}
    ys = sorted(mains, key=lambda j: cen[j][0]); rows = [sorted(ys[i * COLS:(i + 1) * COLS], key=lambda j: cen[j][1]) for i in range(ROWS)]
    out = []
    for row in rows:
        subs = []
        for j in row:
            mm = np.isin(lab, [k + 1 for k, o in owner.items() if o == j]); c = a.copy(); c[~mm, 3] = 0; im = Image.fromarray(c); subs.append(im.crop(im.getbbox()))
        out.append(subs)
    return out
rows = fishes('art/src/fish14a.png', 7) + fishes('art/src/fish14b.png', 7)
atlas = Image.new('RGBA', (CW * COLS, CH * len(rows)), (0, 0, 0, 0))
for ri, subs in enumerate(rows):
    w = max(s.width for s in subs); h = max(s.height for s in subs); k = min((CW - 1) / w, (CH - 1) / h)
    for ci, s in enumerate(subs):
        tw, th = max(1, round(s.width * k)), max(1, round(s.height * k)); t = s.convert('RGBa').resize((tw, th), Image.BOX).convert('RGBA')
        t.putalpha(t.split()[3].point(lambda v: 255 if v > 110 else 0)); atlas.paste(t, (ci * CW + CW - tw, ri * CH + (CH - th) // 2), t)   # 頭（右邊）對齊，尾巴才會擺
atlas.save('sprites/uik/pondfish.png'); print(atlas.size)
