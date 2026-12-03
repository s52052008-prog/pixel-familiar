"""V1.94 祕密景點插畫（GPT 畫）→ 縮成像素大小，打包成 spots.js（一個檔案，要用的時候才載入）"""
from PIL import Image
import base64, io, os
OUT = {}
import numpy as np
def grid(path, W=240, H=180):   # V2.6 GPT 照「240×180 格」畫的：每格取中心顏色，不縮圖
    a = np.asarray(Image.open(path).convert('RGB')); cy, cx = a.shape[0] / H, a.shape[1] / W; o = np.zeros((H, W, 3), np.uint8)
    for j in range(H):
        for i in range(W):
            y, x = int((j + .5) * cy), int((i + .5) * cx); o[j, i] = np.median(a[max(0, y - 1):y + 2, max(0, x - 1):x + 2].reshape(-1, 3), 0)
    return Image.fromarray(o)
for el in ['flame', 'tide', 'forest', 'earth', 'bird', 'elec', 'metal', 'moon']:
    if el == 'moon': im = grid(f'art/src/spots/{el}.png')
    else:
        im = Image.open(f'art/src/spots/{el}.png').convert('RGB').resize((240, 180), Image.BOX)
        im = im.quantize(colors=96, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGB')
    im.save(f'sprites/spots/{el}.png', optimize=True)
    b = io.BytesIO(); im.save(b, 'PNG', optimize=True); OUT[el] = base64.b64encode(b.getvalue()).decode(); print(el, len(b.getvalue()))
open('spots.js', 'w').write('window.SPOT_IMG={' + ','.join(f"{k}:'data:image/png;base64,{v}'" for k, v in OUT.items()) + '};   // 由 tools/import_spots.py 產生\n')
print('spots.js', os.path.getsize('spots.js'))
