"""V2.6 月系正式圖（GPT 照指定格數畫）→ 每格取色 1:1，不縮圖"""
import sys, shutil; sys.path.insert(0, 'tools')
from grid_sample import sample
from PIL import Image
T = '/tmp/gs/'; import os; os.makedirs(T, exist_ok=True)
sample('art/src/moon_egg.png', T, ['egg'], spec=[(34, 40)])
sample('art/src/moon_badges.png', T, ['badge', 'tal1', 'tal2', 'ctr', 'sp', 'ult', 'life'], spec=[(32, 32)] * 7)
sample('art/src/moon_icons.png', T, ['ic', 'pend'], join=40, spec=[(12, 16), (16, 12)])
sample('art/src/pond_small.png', T + 'pd_', ['poop', 'pearl', 'diamond', 'chest', 'oldbottle', 'seeds'], spec=[(9, 8), (7, 7), (9, 8), (12, 10), (8, 12), (6, 7)])
e = Image.open(T + 'egg.png'); o = Image.new('RGBA', (48, 48)); o.paste(e, (6, 46 - e.height), e); o.save('sprites/egg_moon.png')
for k in ['badge', 'tal1', 'tal2', 'ctr', 'sp', 'ult', 'life']: shutil.copy(T + k + '.png', f'sprites/sk/moon_{k}.png')
shutil.copy(T + 'ic.png', 'sprites/items/ic_el_moon.png'); shutil.copy(T + 'pend.png', 'sprites/acc/moonpend.png')
for k in ['poop', 'pearl', 'diamond', 'chest', 'oldbottle', 'seeds']: shutil.copy(T + 'pd_' + k + '.png', f'sprites/toys/{k}_pd.png')
sample('art/src/den8.png', T, ['den8'], join=30, spec=[(60, 68)])
import numpy as np
im = Image.open(T + 'den8.png'); a = np.asarray(im); ys, xs = np.where(a[..., 3] > 0); im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)).save('sprites/items/den8.png')
