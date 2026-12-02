"""V2.5 魚池撿到的東西：art/src/pond_items.png（洋紅底 4×2）→ sprites/toys/*.png 和 sprites/items/f_clam(_b).png
用 import_gacha 的 crisp（取最多顏色縮小、補描邊）"""
import sys; sys.path.insert(0, 'tools')
from PIL import Image
import importlib.util
spec = importlib.util.spec_from_file_location('g', 'tools/import_gacha.py'); src = open('tools/import_gacha.py').read().split("names = ['clover'")[0]
g = {}; exec(src, g)
ps = g['grid'](g['pieces']('art/src/pond_items.png', 8), 4)
names = ['poop', 'pearl', 'diamond', 'chest', 'clam_c', 'clam_o', 'clam_s', 'oldbottle']
for nm, im in zip(names, ps):
    if nm in ('poop', 'pearl', 'diamond', 'chest', 'oldbottle'): g['crisp'](im, 16, 16, 'center').save(f'sprites/toys/{nm}.png')
g['crisp'](ps[6], 18, 12, 'center').save('sprites/items/f_clam.png'); g['crisp'](ps[6], 32, 21, 'center').save('sprites/items/f_clam_b.png')
sh = Image.new('RGBA', (48, 32)); sh.paste(g['crisp'](ps[4], 24, 16), (0, 0)); sh.paste(g['crisp'](ps[5], 24, 16), (24, 0)); sh.save('sprites/toys/clam_pond.png')   # 池底：關、開（有珍珠）
# V2.5.2 珍珠、漂流瓶改用 GPT 畫好的真格子圖（art/src/pond_items16.png），每格取色 1:1，不縮圖
import subprocess; subprocess.run(['python3', 'tools/grid_sample.py', 'art/src/pond_items16.png', 'sprites/toys/', 'pearl', 'oldbottle'], check=True)
print('ok')
