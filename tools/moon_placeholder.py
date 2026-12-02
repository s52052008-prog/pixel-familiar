"""V2.6 月系暫用圖示（等 GPT 的真格子圖來了就換掉）：一格一格用程式點，不縮圖"""
import math, numpy as np
from PIL import Image
from scipy import ndimage
OUT = (42, 23, 10); Y1, Y2, Y3 = (255, 226, 110), (232, 176, 48), (255, 246, 196)
def outline(o):
    M = o[..., 3] > 0; e = ndimage.binary_dilation(M) & ~M; o[e, :3] = OUT; o[e, 3] = 255; return o
def crescent(o, cx, cy, R, cut=.55, dx=.45):
    for y in range(o.shape[0]):
        for x in range(o.shape[1]):
            if math.hypot(x + .5 - cx, y + .5 - cy) <= R and math.hypot(x + .5 - (cx + R * dx), y + .5 - (cy - R * .25)) > R * cut + R * .25:
                t = (x - cx + y - cy) / (2 * R); o[y, x, :3] = Y3 if t < -.45 else Y1 if t < .15 else Y2; o[y, x, 3] = 255
def badge(W=31, H=32, bg=(58, 46, 110), bg2=(92, 78, 160)):
    o = np.zeros((H, W, 4), np.uint8); cx, cy, R = W / 2, H / 2, min(W, H) / 2 - 2
    for y in range(H):
        for x in range(W):
            a = math.atan2(y + .5 - cy, x + .5 - cx); r = R / max(abs(math.cos((a % (math.pi / 3)) - math.pi / 6)) / math.cos(math.pi / 6), .9)
            if math.hypot(x + .5 - cx, y + .5 - cy) <= R * .97: o[y, x, :3] = bg2 if y < cy - 2 else bg; o[y, x, 3] = 255
    crescent(o, cx, cy, R * .62); return outline(o)
def icon(W=12, H=16):
    o = np.zeros((H, W, 4), np.uint8); crescent(o, W / 2, H / 2, 5.2); return outline(o)
def pend():
    o = np.zeros((11, 13, 4), np.uint8)
    for x in range(1, 12): y = int(round(2.2 * math.sin(math.pi * (x - 1) / 10))); o[y, x, :3] = (232, 204, 120); o[y, x, 3] = 255
    crescent(o, 6.5, 6.5, 3.6); o = outline(o); return o
def egg(src='sprites/egg_metal.png'):
    a = np.asarray(Image.open(src).convert('RGBA')).copy(); r, g, b = (a[..., i].astype(int) for i in range(3)); al = a[..., 3] > 0
    grey = al & (abs(r - g) < 28) & (abs(g - b) < 28) & (r > 70)
    L = (r * .3 + g * .59 + b * .11) / 255
    a[grey, 0] = (40 + L[grey] * 70).astype(np.uint8); a[grey, 1] = (32 + L[grey] * 58).astype(np.uint8); a[grey, 2] = (70 + L[grey] * 120).astype(np.uint8)
    green = al & (g > r + 30) & (g > b)
    a[green, :3] = Y1
    crescent(a, 24, 28, 5); return a
for k in ['badge', 'tal1', 'tal2', 'ctr', 'sp', 'ult', 'life']:
    Image.fromarray(badge()).save(f'sprites/sk/moon_{k}.png')
Image.fromarray(icon()).save('sprites/items/ic_el_moon.png'); Image.fromarray(pend()).save('sprites/acc/moonpend.png'); Image.fromarray(egg()).save('sprites/egg_moon.png')
print('ok')
