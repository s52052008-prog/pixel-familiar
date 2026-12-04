"""V2.7 屬性房間背景（GPT 照 128×112 格畫）→ 每格取中心顏色，1:1，不縮圖
art/src/rooms/<名字>.png → sprites/arena/room_el_<名字>.png"""
import glob, os, numpy as np
from PIL import Image
def grid(path, W=128, H=112):
    a = np.asarray(Image.open(path).convert('RGB')); cy, cx = a.shape[0] / H, a.shape[1] / W; o = np.zeros((H, W, 3), np.uint8)
    for j in range(H):
        for i in range(W):
            y, x = int((j + .5) * cy), int((i + .5) * cx); o[j, i] = np.median(a[max(0, y - 1):y + 2, max(0, x - 1):x + 2].reshape(-1, 3), 0)
    return Image.fromarray(o)
for f in sorted(glob.glob('art/src/rooms/*.png')):
    k = os.path.basename(f)[:-4]; grid(f).save(f'sprites/arena/room_el_{k}.png'); print(k)
