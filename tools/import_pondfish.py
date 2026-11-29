"""V1.95 魚池的魚：GPT 洋紅底 12 列 × 3 格（尾巴上／中／下）→ sprites/uik/pondfish.png（每格 26×15）
用法：python3 tools/import_pondfish.py"""
import numpy as np
from PIL import Image
from scipy import ndimage
im = Image.open('art/src/fish.png').convert('RGBA'); a = np.asarray(im).copy()
r, g, b = (a[..., i].astype(int) for i in range(3))
a[(r > 170) & (b > 170) & (g < 120) & (r - g > 80), 3] = 0
H, W = a.shape[:2]; ROWS, COLS, CW, CH = 12, 3, 26, 15
atlas = Image.new('RGBA', (CW * COLS, CH * ROWS), (0, 0, 0, 0))
for ri in range(ROWS):
    y0, y1 = ri * H // ROWS, (ri + 1) * H // ROWS; subs = []
    for ci in range(COLS):
        x0, x1 = ci * W // COLS, (ci + 1) * W // COLS; c = a[y0:y1, x0:x1].copy(); m = c[..., 3] > 0
        lab, n = ndimage.label(m); sz = ndimage.sum(m, lab, range(1, n + 1)); big = sz.max()
        keep = [k + 1 for k, v in enumerate(sz) if v > big * .004 and abs(ndimage.center_of_mass(m, lab, k + 1)[0] - (y1 - y0) / 2) < (y1 - y0) * .42]
        c[~np.isin(lab, keep), 3] = 0; subs.append(Image.fromarray(c))
    bbs = [s.getbbox() for s in subs]; w = max(bb[2] - bb[0] for bb in bbs); h = max(bb[3] - bb[1] for bb in bbs); k = min((CW - 1) / w, (CH - 1) / h)
    for ci, (s, bb) in enumerate(zip(subs, bbs)):
        cy = (bb[1] + bb[3]) / 2; sub = s.crop((bb[2] - w, int(cy - h / 2), bb[2], int(cy - h / 2) + h))   # 頭（右邊）對齊，尾巴才會擺
        tw, th = max(1, round(w * k)), max(1, round(h * k)); t = sub.resize((tw, th), Image.BOX)
        t.putalpha(t.split()[3].point(lambda v: 255 if v > 100 else 0)); atlas.paste(t, (ci * CW + CW - tw, ri * CH + (CH - th) // 2), t)
atlas.save('sprites/uik/pondfish.png'); print(atlas.size)
