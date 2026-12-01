"""V2.4 扭蛋：art/src/gacha_items.png（4×3 道具）、gacha_caps.png（3×3 開蛋）、gacha_machine.png（1×3 扭蛋機）
→ sprites/toys/<道具>.png（32px 高）、sprites/toys/caps.png（3 列 × 3 格，每格 32×32）、sprites/toys/machine.png（3 格，每格 40×44）"""
import numpy as np
from PIL import Image
from scipy import ndimage
def pieces(path, n):
    a = np.asarray(Image.open(path).convert('RGBA')).copy(); r, g, b = (a[..., i].astype(int) for i in range(3))
    bg = (r > 150) & (b > 150) & (g < 140) & (r - g > 60) & (b - g > 60); m = ~bg; m = ndimage.binary_opening(m, iterations=1)
    ed = m & ~ndimage.binary_erosion(m, iterations=2); pink = (r - g > 40) & (b - g > 40) & (r > 120); a[ed & pink, :3] = (42, 23, 10); a[~m, 3] = 0
    lab, k = ndimage.label(ndimage.binary_dilation(m, iterations=10)); sz = ndimage.sum(m, lab, range(1, k + 1)); keep = np.argsort(-sz)[:n]
    objs = ndimage.find_objects(lab); out = []
    for j in keep:
        sl = objs[j]; c = a[sl].copy(); c[lab[sl] != j + 1, 3] = 0; cy = (sl[0].start + sl[0].stop) / 2; cx = (sl[1].start + sl[1].stop) / 2
        out.append((cy, cx, Image.fromarray(c)))
    return out
def grid(ps, cols):
    ps = sorted(ps, key=lambda p: p[0]); rows = [sorted(ps[i:i + cols], key=lambda p: p[1]) for i in range(0, len(ps), cols)]; return [p[2] for r in rows for p in r]
def fit(im, W, H, align='bottom', k=None):
    k = k or min(W / im.width, H / im.height); w, h = max(1, round(im.width * k)), max(1, round(im.height * k))
    t = im.convert('RGBa').resize((w, h), Image.BOX).convert('RGBA'); t.putalpha(t.split()[3].point(lambda v: 255 if v > 110 else 0))
    o = Image.new('RGBA', (W, H)); o.paste(t, ((W - w) // 2, H - h if align == 'bottom' else (H - h) // 2), t); return o
names = ['clover', 'clover4', 'bubbler', 'dye', 'mushS', 'mushB', 'firework', 'umbrella', 'notecandy', 'bottle', 'hourglass', 'gcoin']
for nm, im in zip(names, grid(pieces('art/src/gacha_items.png', 12), 4)):
    fit(im, 32, 32, 'center').save(f'sprites/toys/{nm}.png')
caps = grid(pieces('art/src/gacha_caps.png', 9), 3); sh = Image.new('RGBA', (32 * 3, 32 * 3))
for i, im in enumerate(caps):
    row = caps[(i // 3) * 3:(i // 3) * 3 + 3]; k = min(32 / max(x.width for x in row), 32 / max(x.height for x in row)); sh.paste(fit(im, 32, 32, 'center', k), ((i % 3) * 32, (i // 3) * 32))
sh.save('sprites/toys/caps.png')
ms = grid(pieces('art/src/gacha_machine.png', 3), 3); sh = Image.new('RGBA', (40 * 3, 44))
for i, im in enumerate(ms): sh.paste(fit(im, 40, 44), (i * 40, 0))
sh.save('sprites/toys/machine.png'); print('ok')
