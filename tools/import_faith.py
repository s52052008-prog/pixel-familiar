"""V1.97 陪伴第二批的圖：信紙、故事插圖、聖誕馬槽、復活節彩蛋、拍立得相框貼紙
用法：python3 tools/import_faith.py"""
import numpy as np, base64, io, json
from PIL import Image
from scipy import ndimage
S = 'art/src/faith/'
def key(path):
    a = np.asarray(Image.open(path).convert('RGBA')).copy(); r, g, b = (a[..., i].astype(int) for i in range(3))
    a[(r > 170) & (b > 170) & (g < 120) & (r - g > 80), 3] = 0; return a
def items(a, n, grow=14, split=True):
    m = a[..., 3] > 0; big = ndimage.binary_dilation(m, iterations=grow); 
    if split: big[a.shape[0] // 2 - 2:a.shape[0] // 2 + 2, :] = False   # 上下兩排分開
    lab, k = ndimage.label(big)
    sz = ndimage.sum(m, lab, range(1, k + 1)); keep = sorted(range(1, k + 1), key=lambda i: -sz[i - 1])[:n]
    boxes = []
    for i in keep:
        ys, xs = np.where((lab == i) & m); boxes.append((ys.min(), xs.min(), ys.max() + 1, xs.max() + 1, i))
    H = a.shape[0]; boxes.sort(key=lambda b: (int((b[0] + b[2]) / 2 // (H / 2.2)), b[1]))
    out = []
    for y0, x0, y1, x1, i in boxes:
        c = a[y0:y1, x0:x1].copy(); c[(lab[y0:y1, x0:x1] != i), 3] = 0; out.append(Image.fromarray(c))
    return out
def fit(im, w=None, h=None):
    W, H = im.size; k = (w / W) if w else (h / H); t = im.resize((max(1, round(W * k)), max(1, round(H * k))), Image.BOX)
    t.putalpha(t.split()[3].point(lambda v: 255 if v > 110 else 0)); return t
out = {}
# 聖誕馬槽：8 件（馬槽、聖嬰、馬利亞、約瑟、小羊、驢子、伯利恆之星、聖誕樹）
nat = items(key(S + 'nativity.png'), 8)
for nm, im, hh in zip(['stable', 'baby', 'mary', 'joseph', 'lamb', 'donkey', 'star', 'tree'], nat, [30, 14, 18, 20, 10, 13, 14, 26]):
    fit(im, h=hh).save(f'sprites/faith/n_{nm}.png')
# 復活節：8 顆彩蛋＋籃子、滿籃、路標、百合、空墳墓
ea = items(key(S + 'easter.png'), 13, grow=5)
for nm, im, hh in zip([f'egg{i}' for i in range(8)] + ['basket', 'basket_full', 'sign', 'lily', 'tomb'], ea, [9] * 8 + [16, 16, 16, 16, 28]):
    fit(im, h=hh).save(f'sprites/faith/e_{nm}.png')
# 拍立得：4 個相框（中間是洞）＋8 張貼紙
ph = items(key(S + 'photo.png'), 12, grow=6, split=False)
for i, im in enumerate(ph[:4]): fit(im, w=200).save(f'sprites/faith/frame{i}.png')
for i, im in enumerate(ph[4:]): fit(im, h=18).save(f'sprites/faith/stk{i}.png')
# 信紙
Image.open(S + 'letter.png').convert('RGB').resize((300, 400), Image.LANCZOS).quantize(64, dither=Image.NONE).convert('RGB').save('sprites/faith/letter.png', optimize=True)
# 故事插圖：放進 stories.js（要看故事時才載入）
st = {}
for k in ['noah', 'david', 'jonah', 'samaritan', 'prodigal']:
    im = Image.open(S + f'st_{k}.png').convert('RGB').resize((480, 270), Image.LANCZOS); b = io.BytesIO(); im.save(b, 'JPEG', quality=82); st[k] = 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
open('stories.js', 'w').write('window.PF_STORY_IMG=' + json.dumps(st) + ';\n')
print('ok', len(nat), len(ea), len(ph))
