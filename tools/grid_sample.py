"""V2.5.2 GPT 畫的「真格子」像素圖：自動量出每格大小，每格取中心顏色，1:1 還原（不縮圖、不重畫）
用法：python3 tools/grid_sample.py 圖檔 輸出前綴 名稱1 名稱2 …（由左到右、由上到下）"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage
def is_bg(a): r, g, b = (a[..., i].astype(int) for i in range(3)); return (r > 180) & (b > 180) & (g < 110)
def cell_size(a, x0, x1, y0, y1):
    """每格大小：試各種格寬，看「格子裡面顏色有多一致」；取夠一致裡面最大的格（避免把半格當一格）"""
    band = a[y0:y1, x0:x1].astype(float); res = []
    for c in np.arange(14, 80, .25):
        n = max(1, round((x1 - x0) / c)); cs = (x1 - x0) / n; v = 0
        for i in range(n):
            blk = band[:, int(i * cs) + 2:max(int(i * cs) + 3, int((i + 1) * cs) - 2)]; v += blk.std(1).mean()
        res.append((v / n, cs))
    mn = min(r[0] for r in res); return max(cs for v, cs in res if v <= mn * 2.5 + 1)
def sample(im_path, out_prefix, names, size=None, join=0, spec=None, cell=None):
    """spec＝提示詞裡寫的每個物件格數 [(寬,高),…]：用它算出整張圖的每格大小（比自動量準）"""
    a = np.asarray(Image.open(im_path).convert('RGB')); bg = is_bg(a); m = ~bg
    m = ndimage.binary_opening(m, iterations=2)
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=join) if join else m); lab = lab * m; sl = ndimage.find_objects(lab); sz = ndimage.sum(m, lab, range(1, n + 1))
    objs = sorted([s for s, z in zip(sl, sz) if z > 2000], key=lambda s: (round((s[0].start + s[0].stop) / 2 / (a.shape[0] / 2)), s[1].start))
    C = cell   # V2.9 量好的每格大小（自相關找格距）
    if spec:
        r = [(s[1].stop - s[1].start) / w for s, (w, h) in zip(objs, spec)] + [(s[0].stop - s[0].start) / h for s, (w, h) in zip(objs, spec)]
        C = float(np.median(r)); print('cell(spec)', round(C, 2))
    for nm, s in zip(names, objs):
        y0, y1, x0, x1 = s[0].start, s[0].stop, s[1].start, s[1].stop
        c = C or cell_size(a, x0, x1, y0, y1); W, H = round((x1 - x0) / c), round((y1 - y0) / c); cw, ch = (x1 - x0) / W, (y1 - y0) / H
        o = np.zeros((H, W, 4), np.uint8)
        for j in range(H):
            for i in range(W):
                yy, xx = int(y0 + (j + .5) * ch), int(x0 + (i + .5) * cw)
                blk = a[yy - 3:yy + 4, xx - 3:xx + 4].reshape(-1, 3); bgb = is_bg(blk[None])[0]
                if bgb.mean() > .5: continue
                o[j, i, :3] = np.median(blk[~bgb], 0); o[j, i, 3] = 255
        S = size or max(W, H); out = Image.new('RGBA', (S, S)); t = Image.fromarray(o); out.paste(t, ((S - W) // 2, (S - H) // 2), t)
        out.save(f'{out_prefix}{nm}.png'); print(nm, W, H, 'cell', round(c, 2))
if __name__ == '__main__':
    import os; sample(sys.argv[1], sys.argv[2], sys.argv[3:], join=int(os.environ.get('JOIN', 0)))
