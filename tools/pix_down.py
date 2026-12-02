"""V2.5.2 小圖示縮小（比 crisp 清楚）：
1. 先把原圖自己的黑描邊剝掉，只留「裡面的顏色」
2. 形狀用面積比例決定（圓的會縮成圓的）
3. 顏色用內部平均，再套回原圖的調色盤（不混出髒色）
4. 描邊畫在形狀「外面」一圈，不吃掉裡面的細節"""
import numpy as np
from PIL import Image
from scipy import ndimage
OUT = (42, 23, 10)
def palette(rgb, n=14):
    p = Image.fromarray(rgb.reshape(1, -1, 3).astype(np.uint8)).quantize(n, method=Image.Quantize.MEDIANCUT)
    return np.array(p.getpalette()[:n * 3]).reshape(-1, 3)
def down(im, W, H, circle=False, pad=1, n=14, rot=0):
    if rot: im = im.rotate(rot, Image.BICUBIC, expand=True)
    a = np.asarray(im.convert('RGBA')).astype(float); al = a[..., 3] > 128
    ys, xs = np.where(al); a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; al = a[..., 3] > 128
    lum = a[..., :3] @ [.3, .59, .11]
    rim = al & ~ndimage.binary_erosion(al, iterations=max(2, int(min(al.shape) * .05)))
    inner = al & ~(rim & (lum < 90))                       # 剝掉原圖外圈的深色描邊
    h, w = al.shape; iw, ih = W - 2 * pad, H - 2 * pad; k = min(iw / w, ih / h); tw, th = max(1, round(w * k)), max(1, round(h * k))
    def box(x): return np.asarray(Image.fromarray(x.astype(np.float32)).resize((tw, th), Image.BOX))
    cov = box(al.astype(float))
    if circle:
        yy, xx = np.mgrid[:th, :tw]; r = min(tw, th) / 2; cov = (np.hypot(xx + .5 - tw / 2, yy + .5 - th / 2) <= r - .15).astype(float)
    m = cov >= .5
    wi = box(inner.astype(float)) + 1e-6
    col = np.stack([box(a[..., i] * inner) / wi for i in range(3)], -1)
    pal = palette(a[inner][:, :3], n)
    d = ((col[..., None, :] - pal[None, None]) ** 2).sum(-1); col = pal[d.argmin(-1)]
    o = np.zeros((H, W, 4), np.uint8); ox, oy = (W - tw) // 2, (H - th) // 2
    o[oy:oy + th, ox:ox + tw, :3] = col; o[oy:oy + th, ox:ox + tw, 3] = m * 255
    M = o[..., 3] > 0; e = ndimage.binary_dilation(M) & ~M      # 外面一圈描邊（4 方向，不加斜角）
    o[e, :3] = OUT; o[e, 3] = 255
    return Image.fromarray(o)
def pearl(S=16):
    """珍珠直接用程式畫：正圓、乾淨的光影"""
    import math
    o = np.zeros((S, S, 4), np.uint8); c = (S - 1) / 2; R = S / 2 - 1.3
    for y in range(S):
        for x in range(S):
            dx, dy = x - c, y - c; r = math.hypot(dx, dy)
            if r > R: continue
            t = (dx * .6 + dy * .8) / R           # 右下比較暗
            col = (252, 246, 248) if t < -.55 else (244, 230, 238) if t < -.1 else (226, 206, 224) if t < .35 else (196, 172, 204) if t < .7 else (164, 140, 184)
            if .2 < t < .5 and dx > 0 and dy < 2: col = (214, 214, 240)    # 一點珍珠的藍紫反光
            o[y, x, :3] = col; o[y, x, 3] = 255
    o[int(c) - 3:int(c) - 1, int(c) - 3:int(c) - 1, :3] = 255           # 左上亮點
    o[int(c) - 4, int(c) - 1, :3] = 255
    M = o[..., 3] > 0; e = ndimage.binary_dilation(M) & ~M; o[e, :3] = OUT; o[e, 3] = 255
    return Image.fromarray(o)
BOTTLE = [
 '......cc........',
 '.....cCCc.......',
 '.....cCCc.......',
 '.....gGGg.......',
 '.....gwGg.......',
 '....gGwGGg......',
 '...gGGGGGGg.....',
 '..gGwGGGGGGg....',
 '..gwpPPPPpGg....',
 '..gwpRRRRpGg....',
 '..gGpPPPPpGg....',
 '..gGGsssGGsg....',
 '..gGssssssg.....',
 '...gggggggg.....',
 '................']
def bottle():
    """漂流瓶直接畫：直立玻璃瓶、軟木塞、裡面捲起來的信（紅繩）"""
    P = {'c': (196, 132, 62), 'C': (232, 176, 96), 'g': (120, 176, 168), 'G': (196, 232, 222), 'w': (248, 255, 252),
         'p': (214, 184, 132), 'P': (246, 228, 188), 'R': (214, 64, 56), 's': (226, 204, 150)}
    o = np.zeros((16, 16, 4), np.uint8)
    for y, row in enumerate(BOTTLE, 1):
        for x, ch in enumerate(row):
            if ch in P: o[y, x, :3] = P[ch]; o[y, x, 3] = 255
    M = o[..., 3] > 0; e = ndimage.binary_dilation(M) & ~M; o[e, :3] = OUT; o[e, 3] = 255
    o = np.roll(o, 1, 1)
    return Image.fromarray(o)
