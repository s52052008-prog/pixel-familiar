"""V1.95 魚池的魚：GPT 洋紅底 12 列 × 3 格（尾巴上／中／下）→ sprites/uik/pondfish.png（每格 26×15）
V2.1 改成「整張圖找每一隻魚」：大塊＝魚身，小塊（亮晶晶、魚鰭碎片）歸給最近的那隻魚，不會再切到隔壁的魚
用法：python3 tools/import_pondfish.py"""
import numpy as np
from PIL import Image
from scipy import ndimage
im = Image.open('art/src/fish.png').convert('RGBA'); a = np.asarray(im).copy()
r, g, b = (a[..., i].astype(int) for i in range(3))
a[(r > 170) & (b > 170) & (g < 120) & (r - g > 80), 3] = 0
ROWS, COLS, CW, CH = 12, 3, 26, 15
m = a[..., 3] > 0
lab, n = ndimage.label(m); idx = range(1, n + 1)
sz = np.array(ndimage.sum(m, lab, idx)); objs = ndimage.find_objects(lab)
order = np.argsort(-sz); mains = sorted(order[:ROWS * COLS])
assert sz[order[ROWS * COLS - 1]] > 8 * max(sz[order[ROWS * COLS]], 1), '魚身跟碎片分不開'
owner = {}
def dist(bb, c):
    y, x = c; dy = max(bb[0].start - y, 0, y - bb[0].stop); dx = max(bb[1].start - x, 0, x - bb[1].stop); return (dy * dy + dx * dx) ** .5
for k in range(n):
    if k in mains: owner[k] = k; continue
    c = ndimage.center_of_mass(m, lab, k + 1); d, j = min((dist(objs[j], c), j) for j in mains)
    if d < 40: owner[k] = j
cen = {j: ((objs[j][0].start + objs[j][0].stop) / 2, (objs[j][1].start + objs[j][1].stop) / 2) for j in mains}
ys = sorted(mains, key=lambda j: cen[j][0]); rows = [sorted(ys[i * COLS:(i + 1) * COLS], key=lambda j: cen[j][1]) for i in range(ROWS)]
atlas = Image.new('RGBA', (CW * COLS, CH * ROWS), (0, 0, 0, 0))
for ri, row in enumerate(rows):
    subs = []
    for j in row:
        ks = [k for k, o in owner.items() if o == j]; mm = np.isin(lab, [k + 1 for k in ks]); c = a.copy(); c[~mm, 3] = 0
        subs.append(Image.fromarray(c).crop(Image.fromarray(c).getbbox()))
    w = max(s.width for s in subs); h = max(s.height for s in subs); k = min((CW - 1) / w, (CH - 1) / h)
    for ci, s in enumerate(subs):
        tw, th = max(1, round(s.width * k)), max(1, round(s.height * k)); t = s.resize((tw, th), Image.BOX)
        t.putalpha(t.split()[3].point(lambda v: 255 if v > 100 else 0)); atlas.paste(t, (ci * CW + CW - tw, ri * CH + (CH - th) // 2), t)   # 頭（右邊）對齊，尾巴才會擺
atlas.save('sprites/uik/pondfish.png'); print(atlas.size)
