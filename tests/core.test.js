// 幻獸日記 規則核心單元測試：node tests/core.test.js
'use strict';
const C = require('../game-core.js');
const AP_BABY = C.CONFIG.appetite.baby; C.CONFIG.appetite.baby = 1;   // 舊的數值測試都是嬰兒期、照原本的速度算；最後一個測試再驗證食量
const assert = require('assert');
const XPG = C.CONFIG.xpGain; C.CONFIG.xpGain = 1;   // 舊測試用原本的經驗數字；V1.86.7 的 ×0.7 另外測
const H = 3600000, MIN = 60000;
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' — ' + e.message); } }
const T0 = Date.parse('2026-11-16T02:00:00Z');           // 台北 10:00
function hatched(now = T0) { const s = C.fresh(now); C.hatch(s, now); s.name = '測試'; s.route = null; s.crave = { kind: 'none', until: 1e15 }; delete s.decor.placed.bed; return s; }   // V2.9 床有效果，基本數值測試先收掉床；屬性特性另外測：預設不帶屬性，數值才固定
C.CONFIG.weatherOn = false;   // 天氣另外測
C.CONFIG.runaway.off = false;   // V1.92 遊戲裡先關掉離家出走；舊的離家出走測試照樣跑
const PLANT0 = C.plant, FE = C.CONFIG.farm.energy; C.CONFIG.farm.energy = [0, 0, 0, 0];   // V1.90 澆水、體力另外測：舊測試當作種下就澆好、不花體力
C.plant = (st, i, ...a) => { const r = PLANT0(st, i, ...a); if (r.ok) delete st.plots[i].wn; return r; };
const nonNeg = s => ['hunger', 'mood', 'clean', 'energy', 'bond'].every(k => s[k] >= 0 && s[k] <= 100) && s.coins >= 0 && s.xp >= 0 && s.inv.food >= 0 && s.inv.seeds >= 0;

// 1. 全新存檔與檢查
t('全新存檔：蛋、50 金幣、3 食物、2 種子', () => { const s = C.fresh(T0); assert.equal(s.stage, 'egg'); assert.equal(s.coins, 50); assert.equal(s.inv.food, 3); assert.equal(s.inv.seeds, 2); });
t('孵化後為嬰兒期並記錄日記與圖鑑', () => { const s = hatched(); assert.equal(s.stage, 'baby'); assert.equal(s.dex.length, 1); assert.ok(s.journal.length >= 1); });
t('存檔 JSON 往返不變（檢查是冪等的）', () => { const s = C.sanitize(hatched(), T0); const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.deepStrictEqual(r, s); });

// 2. 行為扣費與加值，不會出現負數
t('餵食：先用庫存食物', () => { const s = hatched(); s.hunger = 50; const r = C.act(s, 'feed', T0); assert.ok(r.ok); assert.equal(s.inv.food, 2); assert.equal(s.coins, 50); assert.equal(s.hunger, 60); assert.equal(s.xp, 3); assert.equal(s.path.tide, 1); });
t('餵食：沒食物就花 10 金幣買蘋果', () => { const s = hatched(); s.hunger = 50; s.inv.food = 0; C.act(s, 'feed', T0); assert.equal(s.coins, 40); });
t('餵食：已滿不消耗也不給 XP', () => { const s = hatched(); s.hunger = 96; const r = C.act(s, 'feed', T0); assert.ok(!r.ok); assert.equal(s.inv.food, 3); assert.equal(s.xp, 0); });
t('玩耍：體力 < 10 不能玩', () => { const s = hatched(); s.energy = 9; assert.ok(!C.act(s, 'play', T0).ok); });
t('玩耍：心情 +15、體力 -10、會變餓變髒、XP +10', () => { const s = hatched(); s.mood = 50; s.energy = 50; s.hunger = 50; s.clean = 50; C.act(s, 'play', T0); assert.equal(s.mood, 65); assert.equal(s.hunger, 45); assert.equal(s.clean, 44); assert.equal(s.energy, 40); assert.equal(s.xp, 10); });
t('玩耍：每 30 分鐘最多 3 次給 XP', () => { const s = hatched(); s.energy = 100; for (let i = 0; i < 5; i++) { s.energy = 100; C.act(s, 'play', T0 + i * 1000); } assert.equal(s.xp, 30); s.energy = 100; C.act(s, 'play', T0 + 31 * MIN); assert.equal(s.xp, 40); });
t('睡覺時不能玩耍或冒險；叫醒無成本', () => { const s = hatched(); s.view = 'room'; C.act(s, 'sleep', T0); assert.ok(s.sleeping); assert.ok(!C.act(s, 'play', T0).ok); assert.ok(C.canAdventure(s, 1)); C.act(s, 'sleep', T0); assert.ok(!s.sleeping); });
t('隨機操作 2000 次後所有數值都不為負', () => {
  const s = hatched(); let now = T0; const acts = ['feed', 'play', 'wash', 'sleep'];
  for (let i = 0; i < 2000; i++) { now += Math.floor(Math.random() * 20 * MIN); const a = acts[i % 4]; if (i % 7 === 0) C.pet(s, now); else C.act(s, a, now); if (i % 11 === 0) C.gather(s, now); }
  assert.ok(nonNeg(s));
});

// 3. 30 分鐘冷卻不能用重新整理繞過（冷卻時間存在存檔裡）
t('V1.55 洗澡沒有冷卻：髒了就能再洗，很乾淨時不能洗', () => {
  const s = hatched(); s.clean = 20; s.coins = 99; assert.ok(C.act(s, 'wash', T0).ok); s.clean = 20; assert.ok(C.act(s, 'wash', T0 + MIN).ok); s.clean = 100; assert.ok(!C.act(s, 'wash', T0 + 2 * MIN).ok);
});
t('撫摸 30 分鐘內只有第一次有收益（重新載入也一樣）', () => {
  const s = hatched(); const a = C.pet(s, T0); assert.ok(a.reward); assert.equal(s.bond, 2); assert.equal(s.path.tide, 2);
  const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 10 * MIN); assert.ok(!C.pet(r, T0 + 10 * MIN).reward); assert.equal(r.bond, 2);
  assert.ok(C.pet(r, T0 + 30 * MIN).reward); assert.equal(r.bond, 4);
});

// 4. 離線變化上限 12 小時，年齡依真實時間
for (const [label, hrs] of [['2 小時', 2], ['24 小時', 24], ['7 天', 168]]) {
  t(`離線 ${label}：狀態最多變化 12 小時，年齡 ${hrs} 小時`, () => {
    const s = hatched(); s.hunger = 80; s.mood = 80; s.energy = 20; const now = T0 + hrs * H; C.applyTime(s, now);
    const eff = Math.min(hrs, 12); assert.equal(Math.round(s.hunger * 100) / 100, hrs >= 20 ? 0 : 80 - 4 * eff); assert.equal(s.mood, 80 - 3 * eff); assert.equal(!!s.runaway, hrs >= 32);   // 飽食用真實時間：20 小時餓到 0、再 12 小時離家出走 assert.equal(s.energy, Math.min(100, 20 + 8 * eff));
    assert.equal(C.ageHours(s, now), hrs);
  });
}
t('睡眠時體力每小時 +25', () => { const s = hatched(); s.view = 'room'; s.energy = 10; C.act(s, 'sleep', T0); C.applyTime(s, T0 + 2 * H); assert.equal(s.energy, 60); });
t('時間倒退：不回溯、記錄警告', () => { const s = hatched(); s.hunger = 50; const r = C.applyTime(s, T0 - H); assert.equal(r.warn, 'back'); assert.equal(s.hunger, 50); assert.ok(s.clockWarn); assert.equal(s.lastTick, T0); });
t('大幅快轉：照上限處理並提示', () => { const s = hatched(); const r = C.applyTime(s, T0 + 40 * 24 * H); assert.equal(r.warn, 'jump'); assert.equal(r.eff, 12); });

// 5. 進化門檻邊界
t('幼年期：4h 與 150 XP 都要達到', () => {
  const s = hatched(); s.xp = 150; assert.equal(C.checkStages(s, T0 + 4 * H - 1).length, 0);
  s.xp = 149; assert.equal(C.checkStages(s, T0 + 4 * H).length, 0); s.xp = 150; assert.equal(C.checkStages(s, T0 + 4 * H)[0].to, 'juvenile');
});
t('少年期：12h 與 450 XP 都要達到', () => {
  const s = hatched(); s.xp = 450; assert.equal(C.checkStages(s, T0 + 12 * H - 1).map(x => x.to).join(), 'juvenile');
  s.xp = 449; assert.equal(C.checkStages(s, T0 + 12 * H).length, 0); s.xp = 450; assert.equal(C.checkStages(s, T0 + 12 * H)[0].to, 'adolescent');
});
t('成年期：48h 與 1200 XP 邊界', () => { const s = hatched(); s.xp = 1199; assert.equal(C.checkStages(s, T0 + 48 * H).map(x => x.to).join(), 'juvenile,adolescent'); s.xp = 1200; assert.equal(C.checkStages(s, T0 + 48 * H)[0].to, 'adult'); });
t('一次跨越多個門檻時依序記錄', () => { const s = hatched(); s.xp = 5000; const tr = C.checkStages(s, T0 + 500 * H); assert.deepEqual(tr.map(x => x.to), ['juvenile', 'adolescent', 'adult']); assert.ok(s.journal.length >= 3); });

// 6. 三種路線與平手處理可重現
t('路線：點數最高者勝', () => { const s = hatched(); s.path = { flame: 1, tide: 2, forest: 9 }; assert.equal(C.pickRoute(s), 'forest'); s.path = { flame: 9, tide: 2, forest: 1 }; assert.equal(C.pickRoute(s), 'flame'); });
t('路線平手：先比特殊事件，再依 tide > forest > flame', () => {
  const s = hatched(); s.path = { flame: 5, tide: 5, forest: 5 }; assert.equal(C.pickRoute(s), 'tide');
  s.events.volcano = true; assert.equal(C.pickRoute(s), 'flame'); s.events.volcano = false; s.path.tide = 4; assert.equal(C.pickRoute(s), 'forest');
});
// 7. 零金幣、零食物不會卡死
t('零金幣零食物：可以採集，2 分鐘冷卻', () => {
  const s = hatched(); s.coins = 0; s.inv.food = 0; s.hunger = 10;
  assert.equal(C.act(s, 'feed', T0).code, 'nofood'); assert.ok(C.gather(s, T0).ok); assert.ok(!C.gather(s, T0 + 60000).ok || s.inv.food > 0);
  assert.ok(C.act(s, 'feed', T0 + 1000).ok); assert.ok(!C.gather(s, T0 + 60000).ok); assert.ok(C.gather(s, T0 + 2 * MIN + 1).ok);
});
t('每日保底：同一天只能領一次，時間倒退不能重領', () => {
  const s = hatched(); assert.ok(C.claimDaily(s, T0)); assert.equal(C.claimDaily(s, T0 + H), null);
  assert.equal(C.claimDaily(s, T0 - 2 * 86400000), null); assert.ok(C.claimDaily(s, T0 + 86400000));
});

// 冒險與戰鬥
t('冒險：不限次數，每次都是全額獎勵', () => {
  const s = hatched(); C.claimDaily(s, T0); const res = [];
  for (let i = 0; i < 7; i++) { s.energy = 100; const st = C.startAdventure(s, 1, T0); res.push(C.finishAdventure(s, 1, 'win', st.full, T0, () => .99)); }
  assert.equal(res[4].coins, 39); assert.equal(res[4].seeds, 1); assert.equal(res[6].coins, 39); assert.ok(res[6].xp > 5);
});
t('冒險：體力不足不能出發；失敗只給 XP +3', () => { const s = hatched(); s.energy = 19; assert.ok(!C.startAdventure(s, 1, T0).ok); s.energy = 50; C.startAdventure(s, 1, T0); const xp0 = s.xp; const r = C.finishAdventure(s, 1, 'loss', true, T0); assert.equal(s.xp - xp0, 3); assert.equal(r.coins, 0); assert.equal(s.energy, 30); });
t('首次打通新關卡＝探索發現（森林 +2、XP +10）；第 15 關觸發火山遺跡', () => {
  const s = hatched(); s.adv.stage = 15; C.claimDaily(s, T0); s.energy = 100; const st = C.startAdventure(s, 15, T0);
  const r = C.finishAdventure(s, 15, 'win', st.full, T0, () => .99); assert.ok(r.events.includes('volcano')); assert.ok(s.events.volcano); assert.equal(s.path.forest, 4); assert.equal(s.adv.stage, 16);
});
t('親密度 80：戰鬥中撐住一次', () => { const a = C.mkFighter('a', 'k', 10, 'flame', 0, 80, 0), d = C.mkFighter('b', 'k', 1, 'tide', 0, 80, 80); d.hp = 5; const r = C.damage(a, d, true, () => .5); assert.ok(r.endured); assert.equal(d.hp, 1); });
t('屬性相剋：火剋森 1.4 倍（V1.42）', () => { const a = C.mkFighter('a', 'k', 5, 'flame', 0, 80, 0), d = C.mkFighter('b', 'k', 5, 'forest', 0, 80, 0); assert.equal(C.damage(a, d, true, () => .5).mult, 1.4); });

// 步數
t('步數：每 1000 步 XP +10、每 2000 步土系 +1，同日只算增加量', () => {
  const s = hatched(); let r = C.creditSteps(s, '12,345', null, T0); assert.equal(r.delta, 12345); assert.equal(r.xp, 120); assert.equal(s.path.earth, 6);
  r = C.creditSteps(s, 12000, null, T0); assert.equal(r.delta, 0); r = C.creditSteps(s, 15000, null, T0); assert.equal(r.delta, 2655);
});
t('步數：每天上限 5 萬、只能補登 7 天、10 萬步突破 +100 金幣', () => {
  const s = hatched(); C.creditSteps(s, 999999, null, T0); assert.equal(s.steps.total, 50000); assert.ok(C.creditSteps(s, 1, '2020-01-01', T0).err);
  const c0 = s.coins; C.creditSteps(s, 50000, C.dayKey(T0 - 86400000), T0); assert.equal(C.stepTier(s), 1); assert.equal(s.coins, c0 + 100);
});

// 配對
t('配對：需要成年期、冷卻 6 小時、花 20 金幣', () => {
  const s = hatched(); s.sex = 'm'; const f = { G: C.makeGenome(5), name: '阿花', adult: true, sex: 'f' };
  assert.ok(!C.breed(s, f, T0).ok); s.stage = 'adult'; s.route = 'tide'; s.mood = 90;
  assert.ok(!C.breed(s, Object.assign({}, f, { sex: 'm' }), T0).ok); assert.ok(!C.breed(s, Object.assign({}, f, { sex: undefined }), T0).ok);
  const r = C.breed(s, f, T0); assert.ok(r.ok); assert.equal(s.coins, 30); assert.ok(s.loveEgg && s.eggs.length === 0);
  assert.ok(!C.breed(s, f, T0 + 5 * H).ok); assert.match(C.canBreed(s, f, T0 + 6 * H), /還在/); s.lastTick = T0; C.applyTime(s, T0 + 25 * H); assert.equal(s.eggs.length, 1); assert.ok(C.breed(s, f, T0 + 25 * H).ok);
});

// 9. 版本升級與損毀資料
t('V1.5 舊存檔遷移：等級轉總 XP、路線改名、成年期', () => {
  const old = { v: 5, hatched: true, name: '老露', level: 5, xp: 20, coins: 77, route: 'mist', seed: 123, care: { feed: 3, pet: 2 }, steps: { total: 10000, days: {} }, adv: { stage: 3, wins: 2 }, dex: [{ id: 'g:123', route: 'mist', petName: '老露', at: T0 }], hatchedAt: T0 - 3 * 86400000, sound: false };
  const r = C.sanitize(old, T0); assert.equal(r.xp, 50 + 100 + 150 + 200 + 20); assert.equal(r.route, 'tide'); assert.equal(r.stage, 'adult'); assert.equal(r.coins, 77);
  assert.equal(r.path.tide, 7); assert.equal(r.path.flame, 10); assert.equal(r.path.earth, 5); assert.equal(r.settings.sound, false); assert.equal(r.dex[0].route, 'tide'); assert.equal(r.inv.food, 3);
});
t('V1.2 舊存檔遷移', () => { const r = C.sanitize({ hatched: true, name: '舊', level: 3, xp: 40, coins: 77, hunger: 60, updated: T0 - H }, T0); assert.equal(r.xp, 190); assert.equal(r.stage, 'juvenile'); assert.equal(r.lastTick, T0 - H); });
t('損毀資料安全恢復：亂碼數值被修正', () => {
  const r = C.sanitize({ v: 6, hatched: true, hunger: 'abc', mood: -50, clean: 999, coins: -3, xp: NaN, stage: 'hacker', route: 'lava', inv: { food: -1 }, path: { flame: 'x' }, genes: '1.2.3', dex: 'no', eggs: [{ id: 'evil' }] }, T0);
  assert.ok(nonNeg(r)); assert.equal(r.hunger, C.CONFIG.start.hunger); assert.equal(r.mood, 0); assert.equal(r.clean, 100); assert.equal(r.stage, 'juvenile'); assert.ok(C.EL_LIST.includes(r.route)); assert.equal(r.genes, null); assert.equal(r.eggs.length, 0);
});
t('null / 非物件 → 全新存檔', () => { assert.equal(C.sanitize(null, T0).stage, 'egg'); assert.equal(C.sanitize('x', T0).stage, 'egg'); });
t('基因碼編碼／解碼可逆，非法碼被拒絕', () => { const G = C.makeGenome(42); const D = C.decodeGenome(C.encodeGenome(G)); delete G.seed; assert.deepEqual(D, G); assert.equal(C.decodeGenome('9.9.9'), null); });
t('日期以台北時區計算', () => { assert.equal(C.dayKey(Date.parse('2026-11-16T16:30:00Z')), '2026-11-17'); assert.equal(C.dayKey(Date.parse('2026-11-16T15:59:00Z')), '2026-11-16'); });

// 家園種植
t('種植：用掉種子，2 小時前不能收成，2 小時整可以', () => {
  const s = hatched(); assert.ok(C.plant(s, 0, T0, () => 0).ok); assert.equal(s.inv.seeds, 1); assert.ok(!C.plant(s, 0, T0).ok);
  assert.ok(!C.harvest(s, 0, T0 + 2 * H - 1).ok); const r = C.harvest(s, 0, T0 + 2 * H, () => .99); assert.ok(r.ok);
  assert.equal(s.inv.cranberry, 3); assert.equal(s.inv.fresh.cranberry, 3); assert.equal(s.xp, 5); assert.equal(s.path.forest, 3); assert.equal(s.harvests, 1); assert.ok(C.plotState(s, 0, T0).empty);
});
t('種植：沒種子不能種；每格只能一株；金幣買種子', () => { const s = hatched(); s.inv.seeds = 0; assert.equal(C.plant(s, 1, T0).code, 'noseed'); assert.ok(C.buySeed(s).ok); assert.equal(s.coins, 45); assert.ok(C.plant(s, 1, T0).ok); assert.ok(!C.plant(s, 9, T0).ok); });
t('種植：時間倒退不會變成負進度', () => { const s = hatched(); C.plant(s, 0, T0); const q = C.plotState(s, 0, T0 - H); assert.equal(q.progress, 0); assert.ok(!q.ripe); });
t('種植：存檔往返保留田地', () => { const s = hatched(); C.plant(s, 2, T0); const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(r.plots[2].at, T0); assert.equal(r.plots.length, 3); });
// 每日小目標
t('每日目標：每天 3 個、同一天固定、隔天換新', () => {
  const s = hatched(); C.ensureGoals(s, T0); const a = s.goals.list.map(g => g.id).join(); assert.equal(s.goals.list.length, 3);
  assert.equal(new Set(s.goals.list.map(g => g.id)).size, 3); C.ensureGoals(s, T0 + H); assert.equal(s.goals.list.map(g => g.id).join(), a);
  assert.deepEqual(C.goalsFor(C.dayKey(T0)), C.goalsFor(C.dayKey(T0)));
  C.ensureGoals(s, T0 + 86400000); assert.notEqual(s.goals.date, C.dayKey(T0));
});
t('每日目標：★／★★／★★★ 由易到難；完成才能領、只能領一次、時間倒退不重置', () => {
  const s = hatched(); C.ensureGoals(s, T0); assert.deepEqual(s.goals.list.map(g => g.tier), [0, 1, 2]);
  s.goals.list = [{ id: 'feed', tier: 0, need: 1, n: 0, claimed: false }, { id: 'steps', tier: 1, need: 4000, n: 0, claimed: false }, { id: 'plant', tier: 2, need: 4, n: 0, claimed: false }];
  assert.ok(!C.claimGoal(s, 0, T0).ok); s.hunger = 10; C.act(s, 'feed', T0); assert.equal(s.goals.list[0].n, 1);
  let c = s.coins; assert.ok(C.claimGoal(s, 0, T0).ok); assert.equal(s.coins, c + 15); assert.ok(!C.claimGoal(s, 0, T0).ok);
  C.creditSteps(s, 6500, null, T0); assert.equal(s.goals.list[1].n, 4000); c = s.coins; const sd = s.inv.seeds; C.claimGoal(s, 1, T0); assert.equal(s.coins, c + 30); assert.equal(s.inv.seeds, sd + 1);
  s.inv.seeds = 9; for (let i = 0; i < 4; i++) C.plant(s, i % 3, T0 + i * 3 * H, () => 0) || C.harvest(s, i % 3, T0 + i * 3 * H); s.goals.list[2].n = 4; c = s.coins; const r = C.claimGoal(s, 2, T0, () => .9); assert.ok(r.ok && r.up); assert.equal(s.coins, c + 50); assert.equal(s.goalLv, 1);
  C.ensureGoals(s, T0 - 3 * 86400000); assert.equal(s.goals.date, C.dayKey(T0));
});
t('任務等級越高：數量越多、獎勵越好', () => { assert.equal(C.goalNeed('steps', 0, 0), 2000); assert.equal(C.goalNeed('steps', 2, 0), 6000); assert.equal(C.goalNeed('steps', 2, 5), 8000); assert.equal(C.goalNeed('steps', 1, 5), 8000); assert.ok(C.goalNeed('feed', 2, 5) > C.goalNeed('feed', 2, 0)); assert.equal(C.goalReward(2, 0).coins, 50); assert.equal(C.goalReward(2, 5).coins, 100); assert.equal(C.goalReward(1, 5).seeds, 2);
  const s = hatched(); s.goalLv = 4; s.goals.date = ''; C.ensureGoals(s, T0); assert.ok(s.goals.list[2].need >= C.goalNeed(s.goals.list[2].id, 2, 0)); });

t('每日目標：存檔亂碼目標被過濾', () => { const r = C.sanitize({ v: 6, goals: { date: '2026-11-16', list: [{ id: 'hack', n: 9 }, { id: 'feed', n: -3 }] } }, T0); assert.equal(r.goals.list.length, 1); assert.equal(r.goals.list[0].n, 0); });

// 商店與裝飾
t('家具：買了扣錢並自動擺上、不能重複買、錢不夠不能買', () => {
  const s = hatched(); assert.ok(C.buyDecor(s, 'rug_red').ok); assert.equal(s.coins, 20); assert.equal(s.decor.placed.rug, 'rug_red');
  assert.ok(!C.buyDecor(s, 'rug_red').ok); assert.ok(!C.buyDecor(s, 'bed_cloud').ok); assert.equal(s.coins, 20); assert.ok(!C.buyDecor(s, 'hack').ok);
});
t('家具：擺放／收起、沒有的不能擺、壁紙不能拿掉', () => {
  const s = hatched(); s.coins = 999; C.buyDecor(s, 'toy_ball'); assert.ok(C.placeDecor(s, 'toy_ball').ok); assert.equal(s.decor.placed.toy, undefined);
  assert.ok(C.placeDecor(s, 'toy_ball').ok); assert.equal(s.decor.placed.toy, 'toy_ball'); assert.ok(!C.placeDecor(s, 'lamp_moon').ok); assert.ok(!C.placeDecor(s, 'paper_cream').ok);
  C.buyDecor(s, 'rug_star'); C.buyDecor(s, 'rug_red'); assert.equal(s.decor.placed.rug, 'rug_red'); C.placeDecor(s, 'rug_star'); assert.equal(s.decor.placed.rug, 'rug_star');
});
t('家具：存檔亂碼被過濾（沒買的、放錯格的、不存在的）', () => {
  const r = C.sanitize({ v: 6, decor: { owned: ['rug_red', 'hack'], placed: { rug: 'rug_red', bed: 'bed_cloud', toy: 'rug_red', paper: 'xx' } } }, T0);
  assert.deepEqual(r.decor.owned, ['paper_cream', 'bed_round', 'rug_red']); assert.deepEqual(r.decor.placed, { paper: 'paper_cream', rug: 'rug_red', bed: 'bed_round' });
});
t('道具：買食物／種子／星星糖、吃星星糖', () => {
  const s = hatched(); s.coins = 550; C.buyItem(s, 'candy'); assert.equal(s.coins, 50); assert.equal(s.inv.candy, 1); s.mood = 50; s.hunger = 50;
  const r = C.useCandy(s, T0); assert.ok(r.ok); assert.equal(s.mood, 70); assert.equal(s.hunger, 60); assert.equal(s.xp, 8); assert.ok(!C.useCandy(s, T0).ok);
  s.coins = 2; assert.ok(!C.buyItem(s, 'food').ok); assert.ok(nonNeg(s));
});

// 果核
t('果核：10 分鐘內清掉沒事；發臭後每小時心情 −4（每顆），最多算 12 小時', () => {
  const s = hatched(); s.mood = 80; C.addCore(s, 60, T0); C.applyTime(s, T0 + 10 * MIN); assert.equal(Math.round(s.mood * 100) / 100, Math.round((80 - 3 * 10 / 60) * 100) / 100);
  const m = s.mood; C.applyTime(s, T0 + 10 * MIN + H); assert.equal(Math.round((m - s.mood) * 100) / 100, 7);   // 自然 −3 + 果核 −4
  assert.ok(C.isRotten(s.cores[0], T0 + 11 * MIN)); assert.ok(C.clearCore(s, 0, T0 + 2 * H).rotten); assert.equal(s.cores.length, 0);
});
t('果核：最多 8 顆、存檔往返保留', () => { const s = hatched(); for (let i = 0; i < 11; i++) C.addCore(s, i * 10, T0); assert.equal(s.cores.length, 8); const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(r.cores.length, 8); });
t('canAct 只檢查不改變狀態', () => { const s = hatched(); s.hunger = 50; const before = JSON.stringify(s); assert.equal(C.canAct(s, 'feed', T0), null); assert.equal(JSON.stringify(s), before); s.hunger = 99; assert.ok(C.canAct(s, 'feed', T0)); });
// V1.19：難度與食物
t('多種食物：魚是水系愛吃的（心情 +10、經驗 +5），體力 +20，吃完留下魚骨', () => { const s = hatched(); s.route = 'tide'; s.hunger = 30; s.mood = 50; s.energy = 50; s.inv.fish = 1; const r = C.act(s, 'feed', T0, 'fish'); assert.ok(r.ok && r.fav); assert.equal(r.left, 'fbone'); assert.equal(s.inv.fish, 0); assert.equal(s.hunger, 50); assert.equal(s.mood, 60); assert.equal(s.energy, 70); assert.equal(s.xp, 10); });
t('火系不愛吃魚、愛吃肉排；蛋糕大家都愛', () => { const s = hatched(); s.route = 'flame'; s.hunger = 10; s.coins = 999; assert.ok(!C.act(s, 'feed', T0, 'fish').fav); assert.ok(C.act(s, 'feed', T0, 'meat').fav); assert.ok(C.act(s, 'feed', T0, 'cake').fav); });
t('自己種的水果賣 15 元、買來的蘋果只收一半 5 元；田從 3 格擴建到 9 格（90／150／300／500／700／999）', () => { const s = hatched(); s.inv.food = 1; s.inv.fresh.food = 0; s.coins = 0; { const r = C.sellFruit(s, 'food', T0); assert.ok(r.ok); assert.equal(r.price, 5); } assert.ok(!C.sellFruit(s, 'food', T0).ok); s.coins = 0; s.market = null; C.plant(s, 0, T0, () => 0); C.harvest(s, 0, T0 + 2 * H, () => 0); assert.ok(C.sellFruit(s, 'cranberry').ok); assert.ok(C.sellFruit(s, 'cranberry').ok); assert.equal(s.coins, 30); assert.ok(!C.sellFruit(s, 'cranberry').ok); s.coins = 2739; for (const p of [90, 150, 300, 500, 700, 999]) { assert.equal(C.expandPrice(s), p); assert.ok(C.expandFarm(s).ok); } assert.equal(s.plots.length, 9); assert.equal(s.coins, 0); assert.ok(!C.expandFarm(s).ok); const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(r.plots.length, 9); });
t('V2.1 市場行情：同一種一天賣超過 20 個打五折、50 個打兩五折，隔天恢復；田最多 20 格', () => {
  const s = hatched(); s.inv.strawberry = 60; s.inv.fresh.strawberry = 60; s.coins = 0;
  for (let i = 0; i < 20; i++) assert.equal(C.sellFruit(s, 'strawberry', T0).price, 30);
  for (let i = 0; i < 30; i++) assert.equal(C.sellFruit(s, 'strawberry', T0).price, 15);
  assert.equal(C.sellFruit(s, 'strawberry', T0).price, 8); assert.equal(C.sellFruit(s, 'strawberry', T0 + 24 * H).price, 30);
  const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 24 * H); assert.equal(r.market.sold.strawberry, 1);
  s.coins = 1e6; while (C.expandFarm(s).ok); assert.equal(s.plots.length, 20); assert.equal(C.expandPrice(s), null);
});
t('V1.85 經驗火種：第一次打倒第 10 關大王拿到、只有一個；交給一隻帶著，沒上場也分 70% 經驗；舊的火種換金幣', () => {
  const s = hatched(); s.energy = 100; s.adv.stage = 10; s.coins = 0; C.startAdventure(s, 10, T0); const r = C.finishAdventure(s, 10, 'win', true, T0, () => .99); assert.ok(r.ember && s.emberOwned);
  const r2 = C.finishAdventure(s, 10, 'win', true, T0, () => .99); assert.ok(!r2.ember);
  s.roster.push(Object.assign(C.snapshotPet ? {} : {}, { name: '小二', seed: 777, xp: 0, hatched: true, stage: 'baby', route: 'tide' })); assert.ok(C.giveEmber(s, 777).ok);
  const g = C.emberShare(s, 100, [s.seed]); assert.equal(g.xp, 70); assert.equal(s.roster[0].xp, 70); assert.equal(C.emberShare(s, 100, [s.seed, 777]), null);
  const o = C.sanitize(Object.assign(JSON.parse(JSON.stringify(hatched())), { inv: { ember: 3 } }), T0); assert.ok(o.emberOwned); assert.equal(o.inv.ember, 0); assert.ok(o.coins >= 150);
});
t('V1.85 出戰隊伍：從小窩挑主角和夥伴，其他回小窩；訓練階段 1～10', () => {
  const s = hatched(); s.name = '主角'; s.roster = [{ name: 'A', seed: 1, xp: 5, hatched: true, stage: 'baby', route: 'tide', hunger: 80, mood: 80, clean: 80, energy: 80, bond: 10 }, { name: 'B', seed: 2, xp: 9, hatched: true, stage: 'baby', route: 'forest', hunger: 80, mood: 80, clean: 80, energy: 80, bond: 10 }];
  assert.ok(C.setTeam(s, 'r1', 'r0', T0).ok); assert.equal(s.name, 'B'); assert.equal(s.pair.name, 'A'); assert.equal(s.roster.length, 1); assert.equal(s.roster[0].name, '主角');
  assert.ok(C.setTeam(s, 'cur', null, T0).ok); assert.equal(s.pair, null); assert.equal(s.roster.length, 2);
  assert.equal(C.trainLvOf(s, 'zen'), 1); for (let i = 0; i < 20; i++) C.trainLvUp(s, 'zen'); assert.equal(C.trainLvOf(s, 'zen'), 10); assert.equal(C.trainTier(10), 3); assert.equal(C.trainTier(5), 1);
});
t('食物沒有就用金幣買；商店可以買各種食物', () => { const s = hatched(); s.coins = 30; s.hunger = 10; s.inv.meat = 0; assert.ok(C.act(s, 'feed', T0, 'meat').ok); assert.equal(s.coins, 10); assert.ok(C.buyItem(s, 'berry').ok); assert.equal(s.inv.berry, 1); });
t('冒險會變餓變髒；輸了心情下降', () => { const s = hatched(); s.energy = 100; s.hunger = 80; s.clean = 80; s.mood = 60; C.startAdventure(s, 1, T0); assert.equal(s.hunger, 65); assert.equal(s.clean, 60); C.finishAdventure(s, 1, 'loss', true, T0); assert.equal(s.mood, 48); });
t('沒照顧好親密度會掉；心情低時摸摸不加親密度', () => { const s = hatched(); s.bond = 30; s.hunger = 10; C.applyTime(s, T0 + 2 * H); assert.ok(s.bond < 30); s.hunger = 90; s.clean = 90; s.mood = 30; C.applyTime(s, T0 + 3 * H); const b = s.bond; C.pet(s, T0 + 3 * H); assert.equal(s.bond, b); });
t('野生怪會跟著玩家等級變強', () => { assert.equal(C.foeFor(1, 20).level, 18); assert.equal(C.foeFor(1, 1).level, 1); assert.equal(C.foeFor(12, 20).level, 19); assert.equal(C.foeFor(21, 5).level, 17); assert.equal(C.foeFor(41, 5).level, 29); });
t('猜拳：贏＝0 倍（躲開）、平手 0.8、輸 1.2、沒選算輸', () => { assert.deepEqual(C.rps('rock', 'scissors'), { result: 'win', mult: 0 }); assert.deepEqual(C.rps('paper', 'paper'), { result: 'tie', mult: .8 }); assert.deepEqual(C.rps('scissors', 'rock'), { result: 'lose', mult: 1.2 }); assert.equal(C.rps(null, 'rock').mult, 1.2); });
// V1.22：屬性特性與弱點、水費、球會爆
t('洗澡要付水費 3 金幣；土系 5 金幣而且洗不太乾淨', () => { const s = hatched(); s.clean = 40; s.coins = 10; C.act(s, 'wash', T0); assert.equal(s.coins, 7); assert.equal(s.clean, 75);
  const e = hatched(); e.route = 'earth'; e.clean = 40; e.coins = 10; C.act(e, 'wash', T0); assert.equal(e.coins, 5); assert.equal(e.clean, 68); e.coins = 2; e.care.bathLastAt = 0; e.clean = 10; assert.equal(C.act(e, 'wash', T0 + 2 * H).code, 'nocoin'); });
t('球每玩 3 次就爆掉，下次玩要付 3 金幣買新球；沒錢就不能玩', () => { const s = hatched(); s.coins = 3; for (let i = 0; i < 3; i++) { s.energy = 100; const r = C.act(s, 'play', T0); assert.equal(!!r.popped, i === 2); } assert.ok(s.ballBroken);
  s.energy = 100; const r = C.act(s, 'play', T0); assert.ok(r.ok); assert.equal(r.bought, 3); assert.equal(s.coins, 0); assert.ok(!s.ballBroken);
  s.ballBroken = true; assert.ok(C.canAct(s, 'play', T0)); assert.equal(C.act(s, 'play', T0).code, 'noball'); });
t('火系攻擊高、心情掉得快；水系防禦高、容易餓', () => { const f = C.mkFighter('a', 'k', 5, 'flame', 0, 80, 0), n = C.mkFighter('a', 'k', 5, 'earth', 0, 80, 0), w = C.mkFighter('a', 'k', 5, 'tide', 0, 80, 0); assert.ok(f.atk > n.atk * 1.1); assert.ok(w.def > n.def * 1.1);
  const s = hatched(); s.route = 'flame'; s.mood = 80; C.applyTime(s, T0 + H); assert.equal(s.mood, 75.5); const t2 = hatched(); t2.route = 'tide'; t2.hunger = 80; C.applyTime(t2, T0 + H); assert.equal(t2.hunger, 74); });
t('森系體力恢復快但容易髒；鳥系、電系體力恢復慢', () => { const e = r => { const s = hatched(); s.route = r; s.energy = 20; s.clean = 80; C.applyTime(s, T0 + H); return s; }; assert.equal(e('forest').energy, 30.4); assert.equal(e('forest').clean, 77); assert.equal(e('bird').energy, 25.6); assert.equal(e('elec').energy, 26.4); });
t('鳥系食量小：同樣食物飽比較多', () => { const s = hatched(); s.route = 'bird'; s.hunger = 50; s.inv.food = 1; C.act(s, 'feed', T0); assert.equal(s.hunger, 63); });
t('金系經驗只吸收 7 成，戰鬥常拿 1.5 倍金幣；土系撿莓果、鳥系撿種子', () => { const s = hatched(); s.route = 'metal'; s.energy = 100; let st = C.startAdventure(s, 1, T0); let o = C.finishAdventure(s, 1, 'win', st.full, T0, () => 0); assert.equal(o.coins, 39); assert.ok(o.coinBonus); assert.equal(o.xp, Math.round(Math.round(25 * 1.3) * .7));
  const e = hatched(); e.route = 'earth'; e.energy = 100; st = C.startAdventure(e, 1, T0); o = C.finishAdventure(e, 1, 'win', st.full, T0, () => 0); assert.equal(o.berry, 1);
  const b = hatched(); b.route = 'bird'; b.energy = 100; st = C.startAdventure(b, 1, T0); o = C.finishAdventure(b, 1, 'win', st.full, T0, () => 0); assert.equal(o.bonusSeed, 1); assert.equal(b.inv.seeds, 4); });
t('電系攻擊有機會麻痺對手', () => { assert.equal(C.mkFighter('a', 'k', 5, 'elec', 0, 80, 0).stunChance, .25); assert.equal(C.mkFighter('a', 'k', 5, 'flame', 0, 80, 0).stunChance, 0); });
t('羈絆之力要花 10 金幣，之後 2 小時不能冒險', () => { const s = hatched(); s.coins = 9; assert.ok(C.canBond(s)); assert.equal(C.battleBond(s, T0), false); s.coins = 10; assert.equal(C.battleBond(s, T0), true); assert.equal(s.coins, 0); s.energy = 100; assert.ok(C.canAdventure(s, 1, T0 + H)); assert.equal(C.canAdventure(s, 1, T0 + 2 * H), null); });
t('自己種的水果吃了體力再 +5（先吃買來的）', () => { const s = hatched(); s.hunger = 10; s.energy = 50; s.inv.food = 2; s.inv.fresh = { food: 1, berry: 0 }; let r = C.act(s, 'feed', T0); assert.ok(!r.fresh); assert.equal(s.energy, 55); r = C.act(s, 'feed', T0); assert.ok(r.fresh); assert.equal(s.energy, 65); });
t('種植：長出蔓越莓／藍莓／草莓；過熟（6 小時後）還是自己種的，放 24 小時會爛掉', () => {
  const s = hatched(); s.inv.seeds = 9; C.plant(s, 0, T0, () => .7); assert.equal(C.plotState(s, 0, T0).kind, 'blueberry');
  let r = C.harvest(s, 0, T0 + 2 * H + 5 * H, () => 0); assert.equal(r.kind, 'blueberry'); assert.equal(r.n, 2); assert.equal(s.inv.fresh.blueberry, 2);
  C.plant(s, 1, T0, () => 0); r = C.harvest(s, 1, T0 + 2 * H + 7 * H, () => 0); assert.ok(r.over); assert.equal(s.inv.cranberry, 2); assert.equal(s.inv.fresh.cranberry, 2);
  C.plant(s, 2, T0, () => 0); assert.ok(C.plotState(s, 2, T0 + 27 * H).rotten); r = C.harvest(s, 2, T0 + 27 * H); assert.ok(r.rotten); assert.equal(s.inv.cranberry, 2); assert.ok(C.plotState(s, 2, T0 + 27 * H).empty); });
t('V1.71 想吃的水果：餵到頭上泡泡那種 → 飽食、心情、體力、親密度、經驗都多加，然後換想吃別的', () => {
  const s = hatched(); s.hunger = 10; s.mood = 40; s.energy = 20; s.bond = 10; s.coins = 99; s.inv.banana = 1; s.crave = { kind: 'banana', until: T0 + H };
  const r = C.act(s, 'feed', T0, 'banana'); assert.ok(r.ok && r.crave && r.power);
  assert.equal(s.hunger, 10 + 10 + 10); assert.equal(s.mood, 40 + 10 + 15); assert.equal(s.energy, 20 + 10 + 10 + 10); assert.equal(s.bond, 13); assert.equal(s.xp, 10 + 15 + 10);
  assert.equal(s.crave.kind, null); assert.equal(s.crave.until, T0 + 3 * H);   // V1.73 吃飽滿足，3 小時後才想吃別的
  const w = hatched(); w.hunger = 10; w.coins = 99; w.inv.banana = 1; w.crave = { kind: 'melon', until: T0 + H }; const r2 = C.act(w, 'feed', T0, 'banana'); assert.ok(!r2.crave && !r2.power); assert.equal(w.crave.kind, 'melon');
  const z = hatched(); z.crave = { kind: 'nut', until: T0 }; C.applyTime(z, T0 + 1000); assert.ok(z.crave.kind !== 'nut' && C.CONFIG.crave.fruits.includes(z.crave.kind));
});
t('太久沒餵：餓到 0 再過 12 小時就離家出走；走 1 萬步找回來', () => { const s = hatched(); s.hunger = 40; C.applyTime(s, T0 + 9 * H); assert.equal(s.hunger, 4); assert.equal(s.runaway, null);
  C.applyTime(s, T0 + 10 * H + 11 * H); assert.equal(s.hunger, 0); assert.equal(s.runaway, null); const r = C.applyTime(s, T0 + 10 * H + 12 * H); assert.ok(s.runaway); assert.ok(r.events.includes('runaway'));
  assert.equal(C.act(s, 'feed', T0 + 23 * H).code, 'runaway'); assert.ok(C.canAdventure(s, 1, T0 + 23 * H)); s.bond = 50;
  C.creditSteps(s, 6000, C.dayKey(T0 + 23 * H), T0 + 23 * H); assert.ok(s.runaway); const o = C.creditSteps(s, 10000, C.dayKey(T0 + 23 * H), T0 + 23 * H); assert.ok(o.found); assert.equal(s.runaway, null); assert.equal(s.hunger, 40); assert.equal(s.bond, 35); });
t('離開很久（超過 12 小時上限）也會真的餓到離家出走', () => { const s = hatched(); s.hunger = 60; C.applyTime(s, T0 + 30 * H); assert.ok(s.runaway); const k = hatched(); k.hunger = 60; C.applyTime(k, T0 + 20 * H); assert.equal(k.runaway, null); assert.equal(k.hunger, 0); });
t('餓到 0 之後餵食，飽食會正常回升，倒數取消', () => { const s = hatched(); s.hunger = 8; C.applyTime(s, T0 + 3 * H); assert.equal(s.hunger, 0); assert.ok(s.starveSince); s.inv.food = 3; C.act(s, 'feed', T0 + 3 * H); assert.equal(s.hunger, 10); C.applyTime(s, T0 + 3 * H + 60000); assert.ok(s.hunger > 9); assert.equal(s.starveSince, 0); });
// 頂球
t('頂球：結算套用玩耍規則、記錄最佳分數', () => { const s = hatched(); s.energy = 50; s.mood = 40; const r = C.finishBallGame(s, 2, T0); assert.ok(r.ok); assert.equal(s.mood, 55); assert.equal(s.ball.best, 2); assert.equal(s.ball.goals, 2); C.finishBallGame(s, 1, T0); assert.equal(s.ball.best, 2); s.energy = 5; assert.ok(!C.finishBallGame(s, 3, T0).ok); assert.equal(s.ball.best, 2); });
t('頂球：連續模式，每 3 球 1 金幣、路線最多算 5 球', () => { const s = hatched(); s.energy = 80; const c0 = s.coins; const r = C.finishBallGame(s, 12, T0); assert.ok(r.ok); assert.equal(r.coins, 4); assert.equal(s.coins, c0 + 4); assert.equal(s.ball.best, 12); assert.equal(s.ball.goals, 5); assert.equal(s.path.bird, 10); });
// 小窩
t('小窩：升級扣錢、容量變大、最高 4 級', () => { const s = hatched(); s.coins = 2000; assert.equal(C.denCap(s), 1); assert.ok(C.upgradeDen(s).ok); assert.equal(C.denCap(s), 2); assert.equal(s.coins, 1880); C.upgradeDen(s); C.upgradeDen(s); assert.equal(C.denCap(s), 4); assert.ok(!C.upgradeDen(s).ok); });
t('小窩：沒空位不能搬進去；有空位時搬進去並保留數值', () => {
  const s = hatched(); assert.ok(!C.moveToDen(s)); s.coins = 999; C.upgradeDen(s); s.name = 'A'; s.xp = 123; s.bond = 40; assert.ok(C.moveToDen(s)); assert.equal(s.roster.length, 1); assert.equal(s.roster[0].name, 'A'); assert.equal(s.roster[0].xp, 123);
});
t('小窩：交換夥伴，休息期間數值不變，存檔往返保留', () => {
  const s = hatched(); s.coins = 999; C.upgradeDen(s); s.name = 'A'; s.hunger = 30; C.moveToDen(s);
  const fresh = C.fresh(T0); Object.assign(s, { seed: fresh.seed, name: 'B', hatched: true, stage: 'juvenile', hatchedAt: T0, hunger: 90, xp: 0, bond: 0 });
  const r = C.swapPet(s, 0, T0 + 24 * H); assert.ok(r.ok); assert.equal(s.name, 'A'); assert.equal(s.hunger, 30); assert.equal(s.roster[0].name, 'B');
  const back = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 24 * H); assert.equal(back.roster.length, 1); assert.equal(back.roster[0].name, 'B'); assert.ok(nonNeg(back));
});
t('小窩：亂碼住客被過濾', () => { const r = C.sanitize({ v: 6, den: { level: 99 }, roster: [{ hatched: true, name: 'X', hunger: 'bad' }, { hatched: false }, 'junk'] }, T0); assert.equal(r.den.level, 8); assert.equal(r.roster.length, 1); assert.equal(r.roster[0].hunger, C.CONFIG.start.hunger); });

// 大便與馬桶
t('大便：吃完 40 分鐘後大便、3 分鐘沒清就發臭扣心情', () => {
  const s = hatched(); s.hunger = 50; C.act(s, 'feed', T0); assert.equal(s.digest.length, 1);
  C.applyTime(s, T0 + 39 * MIN); assert.equal(s.cores.length, 0); const r = C.applyTime(s, T0 + 40 * MIN); assert.deepEqual(r.events, ['poop']);
  assert.equal(s.cores[0].k, 'poop'); assert.ok(!C.isRotten(s.cores[0], T0 + 42 * MIN)); assert.ok(C.isRotten(s.cores[0], T0 + 43 * MIN));
  const m = s.mood; C.applyTime(s, T0 + 43 * MIN + H); assert.equal(Math.round((m - s.mood) * 100) / 100, 7.15);   // 自然 −3.15（1.05 小時）＋大便 −4（發臭 1 小時）
  assert.equal(C.clearCore(s, 0, T0 + 2 * H).kind, 'poop');
});
t('寵物馬桶：有馬桶就自己上廁所，不會留下大便', () => { const s = hatched(); s.coins = 999; assert.ok(C.buyDecor(s, 'toilet_pot').ok); s.hunger = 50; C.act(s, 'feed', T0); const r = C.applyTime(s, T0 + H); assert.deepEqual(r.events, ['toilet']); assert.equal(s.cores.length, 0); assert.equal(s.toiletUses, 1); });
t('離線時大便：一回來就算發臭的時間（最多 12 小時）', () => { const s = hatched(); s.hunger = 50; s.mood = 80; C.act(s, 'feed', T0); C.applyTime(s, T0 + 5 * H); assert.equal(s.cores.length, 1); assert.ok(s.mood < 80 - 5); });
// 回窩睡覺
t('外面不能睡覺，小窩裡可以', () => { const s = hatched(); assert.equal(C.act(s, 'sleep', T0).code, 'outside'); assert.ok(C.canAct(s, 'sleep', T0)); s.view = 'room'; assert.ok(C.act(s, 'sleep', T0).ok); assert.equal(C.canAct(s, 'sleep', T0), null); });
t('新存檔與舊存檔都有小圓床', () => { assert.equal(C.fresh(T0).decor.placed.bed, 'bed_round'); assert.equal(C.sanitize({ v: 6, decor: { owned: ['paper_cream'], placed: { paper: 'paper_cream' } } }, T0).decor.placed.bed, 'bed_round');
  const s = hatched(); s.decor.placed.bed = 'bed_round'; C.placeDecor(s, 'bed_round'); assert.equal(C.sanitize(JSON.parse(JSON.stringify(s)), T0).decor.placed.bed, undefined); });
// 戰鬥擴充
t('藥水：開局 1 瓶、商店 40 金幣；超級藥水 100', () => { const s = hatched(); assert.equal(s.inv.potion, 1); C.buyItem(s, 'potion'); assert.equal(s.inv.potion, 2); assert.equal(s.coins, 10); s.coins = 100; assert.ok(C.buyItem(s, 'potion2').ok); assert.equal(s.inv.potion2, 1); assert.equal(s.coins, 0); });
t('V1.72 雞湯 120 金幣：飽食 +10、心情 +20、體力 +20，消除羈絆之力的休息', () => { const s = hatched(); s.coins = 300; assert.ok(C.buyItem(s, 'soup').ok); assert.equal(s.coins, 180); s.hunger = 50; s.mood = 50; s.energy = 50; s.bondRestUntil = T0 + 3600000; assert.ok(C.canAdventure(s, 1, T0)); const r = C.useSoup(s, T0); assert.ok(r.ok && r.rest); assert.equal(s.inv.soup, 0); assert.equal(C.canAdventure(s, 1, T0), null); assert.equal(Math.round(s.hunger), 60); assert.equal(Math.round(s.mood), 70); assert.equal(Math.round(s.energy), 70); C.buyItem(s, 'soup'); assert.ok(C.useSoup(s, T0).ok); });
t('V1.41 綜合種子：蔓越莓／藍莓／草莓，賣 15／20／30；優良種子收成 3～4 顆、比較容易長草莓', () => { const s = hatched(); s.coins = 13; assert.ok(C.buyItem(s, 'seeds2').ok); assert.ok(C.buyItem(s, 'seeds').ok); assert.equal(s.coins, 0);
  assert.equal(C.pickFruit(false, () => 0.1), 'cranberry'); assert.equal(C.pickFruit(false, () => 0.7), 'blueberry'); assert.equal(C.pickFruit(false, () => 0.95), 'strawberry'); assert.equal(C.pickFruit(true, () => 0.75), 'strawberry');
  assert.ok(C.plant(s, 0, T0, () => 0.95, true).ok); assert.equal(s.inv.seeds2, 0); const r = C.harvest(s, 0, T0 + 3.5 * 3600000, () => 0.99); assert.ok(r.ok && r.n === 4 && r.good && r.kind === 'strawberry'); assert.equal(s.inv.fresh.strawberry, 4);
  assert.ok(C.sellFruit(s, 'strawberry').ok); assert.equal(s.coins, 30); assert.ok(!C.plant(s, 1, T0, Math.random, true).ok);
  const t2 = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(t2.inv.fresh.strawberry, 3); });
t('V1.40 第一天不送金幣（開局 50）', () => { const s = C.fresh(T0); C.claimDaily(s, T0); assert.equal(s.coins, 50); C.claimDaily(s, T0 + 86400000); assert.equal(s.coins, 60); });
t('V1.42 能力加成：進化階段、訓練成果（V1.44 每次 +2%，最多 +20%）、大王固定等級、打贏王給金幣', () => { const s = hatched(); s.stage = 'adult'; s.trainLog = { dodge: 5, attack: 30, defense: 3 };
  const base = C.mkFighter('a', 'k', 10, s.route, 0, 80, 0), f = C.buffFighter(C.mkFighter('a', 'k', 10, s.route, 0, 80, 0), s);
  assert.ok(Math.abs(f.atk / base.atk - 1.3 * 1.2) < 1e-9); assert.ok(Math.abs(f.def / base.def - 1.3 * 1.06) < 1e-9); assert.equal(f.max, Math.round(base.max * 1.3 * 1.06)); assert.equal(f.dodge, .1);
  s.stage = 'ascended'; s.awake = true; const g = C.buffFighter(C.mkFighter('a', 'k', 10, s.route, 0, 80, 0), s); assert.ok(Math.abs(g.atk / base.atk - 1.5 * 1.2 * 2) < 1e-9);
  assert.equal(C.foeFor(30, 1).level, C.foeFor(30, 60).level); assert.equal(C.foeFor(30, 1).level, 26); assert.equal(C.foeFor(15, 40).level, 15); assert.ok(C.foeFor(12, 30).level === 29);
  const t = hatched(); t.energy = 100; t.adv.stage = 99; const st = C.startAdventure(t, 10, T0); const c0 = t.coins; const o = C.finishAdventure(t, 10, 'win', st.full, T0, () => .99); assert.equal(o.bossCoins, 30); assert.ok(t.coins - c0 >= 30 + 20);
  const p = C.snapshotPet(s); assert.equal(p.trainLog.attack, 30); });
t('V1.43 小豬撲滿 1～6 級：第 15／20／25／30 關王各掉一個核心碎片、商店核心 1000 元唯一', () => { const s = hatched(); s.xp = 8 * 81; const r1 = C.piggyRate(s), c1 = C.piggyCap(s); assert.equal(C.pigLevel(s), 1); assert.equal(c1, Math.round(r1 * 12));
  s.energy = 100; s.adv.stage = 99; for (const n of [15, 20, 25, 30, 15]) { s.energy = 100; const st = C.startAdventure(s, n, T0); C.finishAdventure(s, n, 'win', st.full, T0, () => .99); } assert.deepEqual(s.pigCores, [15, 20, 25, 30]); assert.equal(C.pigLevel(s), 5);
  s.xp = 8 * 81; assert.ok(Math.abs(C.piggyRate(s) - r1 * 2.2) < 1e-9); s.coins = 999; assert.ok(!C.buyPigCore(s).ok); s.coins = 1000; assert.ok(C.buyPigCore(s).ok); assert.equal(C.pigLevel(s), 6); assert.equal(s.coins, 0); s.coins = 2000; assert.ok(!C.buyPigCore(s).ok);
  s.xp = 8 * 81;   assert.equal(C.piggyCap(s), Math.round(r1 * 3 * 24)); const z = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(C.pigLevel(z), 6); });
t('V1.44 等級上限 30、蛋 300／700／1000、傳承之力、星之塔', () => { const s = hatched(); s.xp = 99999; assert.equal(C.level(s.xp), 30); s.inv.candy = 1; assert.ok(!C.useCandy(s, T0).ok); assert.equal(s.inv.candy, 1);
  s.coins = 3000; for (const p of [300, 700, 1000, 1000]) { assert.equal(C.eggPrice(s), p); assert.ok(C.buyEgg(s).ok); } assert.equal(s.coins, 0); assert.ok(!C.buyEgg(s).ok); assert.equal(s.eggBuys, 4);
  const a = hatched(); a.xp = 0; const x1 = C.addXP(a, 10); a.roster = [Object.assign(C.snapshotPet(hatched()), { awake: true })]; const x2 = C.addXP(a, 10); assert.equal(x2, x1 * 3);
  a.energy = 100; a.coins = 99; C.startTrain(a, 'zen', T0); C.finishTrain(a, 'zen', true, T0); assert.equal(a.trainLog.defense, 2);
  assert.ok(C.foeFighter(35, 30).tower); assert.ok(!C.foeFighter(30, 30).tower); });
t('V1.45 小窩最多 7 隻、神秘老爺爺寄養 399（每隻一次）、血繼小屋 1000', () => { const s = hatched(); assert.equal(C.CONFIG.den[C.CONFIG.den.length - 1].cap, 8);
  s.den.level = 2; s.roster = [C.snapshotPet(Object.assign(hatched(), { name: '小花' }))]; s.coins = 400;
  assert.ok(C.fosterOut(s, 0, T0).ok); assert.equal(s.coins, 1); assert.equal(s.roster.length, 0); assert.equal(s.foster.length, 1); assert.equal(C.petCount(s), 1);
  assert.ok(C.fosterBack(s, 0, T0).ok); assert.ok(C.fosterOut(s, 0, T0).ok); assert.equal(s.coins, 1);   // 付過一次就不用再付
  const z = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(z.foster.length, 1); assert.ok(z.foster[0].fosterPaid);
  s.roster = [C.snapshotPet(hatched())]; assert.ok(!C.fosterBack(s, 0, T0).ok);   // 小窩滿了
  s.coins = 1000; assert.ok(C.buyFusionHouse(s).ok); assert.ok(!C.buyFusionHouse(s).ok); });
t('V1.41 訓練場：每次 20 金幣，達成目標才有經驗', () => { const s = hatched(); s.energy = 100; s.coins = 30; s.xp = 512; const L = C.level(512);
  assert.ok(C.startTrain(s, 'dodge', T0).ok); assert.equal(s.coins, 10); assert.equal(s.energy, 85); const f = C.finishTrain(s, 'dodge', false); assert.equal(f.xp, 0); assert.equal(s.xp, 512);
  assert.ok(!C.startTrain(s, 'zen', T0).ok); s.coins = 20; assert.ok(C.startTrain(s, 'zen', T0).ok); const w = C.finishTrain(s, 'zen', true, T0); assert.equal(w.xp, Math.round(10 + 4 * L)); assert.equal(s.trainLog.defense, 1);
  s.coins = 99; s.energy = 10; assert.ok(!C.startTrain(s, 'rush', T0).ok); s.energy = 100; s.bondRestUntil = T0 + 9e6; assert.ok(C.startTrain(s, 'flash', T0).ok); assert.ok(!C.startTrain(s, 'nope', T0).ok); });
t('蓄力：下一擊 1.5 倍，用完就消失', () => { const a = C.mkFighter('a', 'k', 5, 'flame', 0, 80, 0), d = C.mkFighter('b', 'k', 5, 'flame', 0, 80, 0); const n = C.expectDamage(a, d, false); a.charged = true; assert.ok(Math.abs(C.expectDamage(a, d, false) - n * 1.5) <= 1); C.damage(a, d, false, () => .5); assert.ok(!a.charged); });
t('羈絆之力：3 秒連打，40／60／80／95／110 下＝1.5／2／3／4／5 倍，最高 5 倍', () => { assert.equal(C.CONFIG.bond.seconds, 3); assert.equal(C.bondBoost(0), 1); assert.equal(C.bondBoost(20), 1.25); assert.equal(C.bondBoost(40), 1.5); assert.equal(C.bondBoost(60), 2); assert.equal(C.bondBoost(80), 3); assert.equal(C.bondBoost(95), 4); assert.equal(C.bondBoost(110), 5); assert.equal(C.bondBoost(160), 5); const a = C.mkFighter('a', 'k', 5, 'flame', 0, 80, 0), d = C.mkFighter('b', 'k', 5, 'tide', 0, 80, 0); d.max = d.hp = 9999; const r = C.damage(a, d, false, () => .5, 3); assert.ok(r.dmg >= C.expectDamage(a, d, false) * 2.5); });
t('預估傷害與實際平均一致（隨機 0.5、無會心）', () => { const a = C.mkFighter('a', 'k', 8, 'tide', 0, 80, 0), d = C.mkFighter('b', 'k', 8, 'flame', 0, 80, 0); const e = C.expectDamage(a, d, true); const r = C.damage(a, d, true, () => .5); assert.equal(r.dmg, e); });

// 七種屬性
t('相剋表：每個屬性都有剋與被剋，而且沒有互剋', () => {
  const els = ['fire', 'water', 'leaf', 'earth', 'bird', 'elec', 'metal'];
  for (const a of els) { assert.ok(C.BEATS[a].length >= 2); assert.ok(els.some(b => C.BEATS[b].includes(a)), a + ' 沒有被剋'); for (const b of C.BEATS[a]) assert.ok(!C.BEATS[b].includes(a), a + '/' + b + ' 互剋'); }
  const f = (r) => C.mkFighter('x', 'k', 5, r, 0, 80, 0);
  assert.equal(C.elemMult(f('elec'), f('tide'), true), 1.4); assert.equal(C.elemMult(f('elec'), f('earth'), true), .75); assert.equal(C.elemMult(f('bird'), f('forest'), true), 1.4); assert.equal(C.elemMult(f('metal'), f('bird'), true), 1.4); assert.equal(C.elemMult(f('flame'), f('metal'), true), 1.4);
});
t('新路線點數來源：步數→土、進球→鳥、蓄力與羈絆→電、洗澡與清理→金', () => {
  const s = hatched(); C.creditSteps(s, 4000, null, T0); assert.equal(s.path.earth, 2);
  s.energy = 50; C.finishBallGame(s, 2, T0); assert.equal(s.path.bird, 4);
  C.battleCharge(s); C.battleBond(s, T0); assert.equal(s.path.elec, 4); assert.equal(s.bondUses, 1);
  s.clean = 10; C.act(s, 'wash', T0); C.addCore(s, 50, T0); C.clearCore(s, 0, T0); assert.equal(s.path.metal, 2); assert.equal(s.cleanups, 1);
});
t('屬性在蛋裡就決定：孵化就有屬性，長到成年、高階都不會變', () => {
  for (let i = 0; i < 30; i++) { const s = C.fresh(T0); const el = C.genomeFromId(C.gidOf(s)).el; assert.ok(C.EL_LIST.includes(el)); C.hatch(s, T0); assert.equal(s.route, el);
    s.xp = 1300; s.path.flame = 999; C.checkStages(s, T0 + 50 * H); assert.equal(s.stage, 'adult'); assert.equal(s.route, el); }
});
t('7 種屬性的蛋都會出現（分布大致平均）', () => { const c = {}; for (let i = 0; i < 7000; i++) { const el = C.makeGenome(i * 2654435761 >>> 0).el; c[el] = (c[el] || 0) + 1; } for (const el of C.EL7) assert.ok(c[el] > 800 && c[el] < 1200, el + ':' + c[el]); });
t('加上屬性不會改變舊蛋的外觀', () => { const G = C.makeGenome(12345); assert.equal(G.hue, C.makeGenome(12345).hue); const { el, ...rest } = G; assert.ok(el); assert.ok(!('el' in rest)); });
t('配對：寶寶繼承爸媽其中一方的屬性（偶爾突變）', () => { const A = Object.assign(C.makeGenome(1), { el: 'elec' }), B = Object.assign(C.makeGenome(2), { el: 'metal' }); let same = 0; for (let i = 0; i < 400; i++) { const g = C.breedGenome(A, B); if (g.el === 'elec' || g.el === 'metal') same++; } assert.ok(same > 370); });
t('基因碼帶屬性；舊的 13 碼基因也能讀', () => { const G = Object.assign(C.makeGenome(9), { el: 'bird' }); assert.equal(C.decodeGenome(C.encodeGenome(G)).el, 'bird'); const old = C.encodeGenome(G).split('.').slice(0, 13).join('.'); assert.ok(C.EL_LIST.includes(C.decodeGenome(old).el)); });
t('舊存檔：已孵化沒屬性 → 有照顧點數用點數、沒有就用基因', () => { const a = C.sanitize({ v: 7, hatched: true, seed: 5, path: { metal: 9 } }, T0); assert.equal(a.route, 'metal'); const b = C.sanitize({ v: 7, hatched: true, seed: 5 }, T0); assert.equal(b.route, C.makeGenome(5).el); });
t('冒險區域：21~40 關分別以土、鳥、電、金為主；Boss 關觸發對應事件', () => {
  const count = (from, r) => { let c = 0; for (let n = from; n < from + 5; n++) if (C.foeFor(n).route === r) c++; return c; };
  assert.ok(count(21, 'earth') >= 2); assert.ok(count(26, 'bird') >= 2); assert.ok(count(31, 'elec') >= 2); assert.ok(count(36, 'metal') >= 2);
  const s = hatched(); s.adv.stage = 30; s.energy = 100; C.claimDaily(s, T0); const st = C.startAdventure(s, 30, T0); const r = C.finishAdventure(s, 30, 'win', st.full, T0, () => .99); assert.ok(r.events.includes('skypeak'));
});
t('兩隻一起：帶出來、換照顧、第二隻狀態減半、回小窩', () => { const s = hatched(); s.den.level = 2; s.roster.push(C.snapshotPet(Object.assign(hatched(), { name: '小火' }))); const r = C.bringOut(s, 0, T0); assert.ok(r.ok); assert.equal(s.pair.name, '小火'); assert.equal(s.roster.length, 0); assert.equal(C.petCount(s), 2);
  s.hunger = 80; s.pair.hunger = 80; s.lastTick = T0; C.applyTime(s, T0 + 4 * 3600e3); const dMain = 80 - s.hunger, dPair = 80 - s.pair.hunger; assert.ok(Math.abs(dPair - dMain / 2) < 0.6, dMain + ' ' + dPair);
  const nm = s.name; assert.ok(C.switchPair(s, T0 + 4 * 3600e3).ok); assert.equal(s.name, '小火'); assert.equal(s.pair.name, nm); assert.ok(C.sendIn(s, T0 + 4 * 3600e3).ok); assert.equal(s.pair, null); assert.equal(s.roster.length, 1); });
t('舊存檔：以前打過的屬性事件（水系除外）算通過試煉', () => { const r = C.sanitize({ v: 7, hatched: true, events: { volcano: true, moonspring: true, mine: true } }, T0); assert.ok(r.trials.flame); assert.ok(r.trials.metal); assert.ok(!r.trials.tide); });
t('存檔：pair、主人名字、性別、愛的小窩都會保留', () => { const s = hatched(); s.owner = '冠宏<b>'; s.pair = C.snapshotPet(Object.assign(hatched(), { name: '小火' })); s.loveNest = true; const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(r.owner, '冠宏b'); assert.equal(r.pair.name, '小火'); assert.ok(['m', 'f'].includes(r.sex)); assert.ok(['m', 'f'].includes(r.pair.sex)); assert.equal(r.loveNest, true); });
t('愛的小窩：要買、要成年、要一公一母，生出一顆蛋', () => { const s = hatched(); s.stage = 'adult'; s.sex = 'm'; s.mood = 80; s.coins = 500; const p = C.snapshotPet(Object.assign(hatched(), { name: '小花', stage: 'adult', sex: 'f' })); s.pair = p;
  assert.match(C.canLove(s, 'pair', T0), /愛的小窩/); assert.ok(C.buyLoveNest(s).ok); assert.equal(s.coins, 200); s.pair.sex = 'm'; assert.match(C.canLove(s, 'pair', T0), /一公一母/); s.pair.sex = 'f';
  s.pair.stage = 'teen'; assert.match(C.canLove(s, 'pair', T0), /成年/); s.pair.stage = 'adult'; s.lastTick = T0; const r = C.love(s, 'pair', T0); assert.ok(r.ok, r.msg); assert.ok(s.loveEgg && C.inNest(s.pair, T0 + 1) && C.inNest(s, T0 + 1)); assert.match(C.canLove(s, 'pair', T0 + 1000), /分鐘/); assert.equal(C.lovePartners(s).length, 1); });
t('存錢筒：等級越高存越快、最多 12 小時、心情低不存、可以領', () => { const s = hatched(); s.xp = 800; s.mood = 90; s.route = 'tide'; s.lastTick = T0; const r = C.piggyRate(s); assert.ok(Math.abs(r - (2 + 0.5 * C.level(800))) < 1e-9);
  C.applyTime(s, T0 + 2 * 3600e3); assert.ok(Math.abs(s.piggy - r * 2) < .01, s.piggy); C.applyTime(s, T0 + 40 * 3600e3); assert.ok(s.piggy <= C.piggyCap(s) + 1e-9);
  const c0 = s.coins, got = C.collectPiggy(s, T0 + 40 * 3600e3); assert.ok(got.ok); assert.equal(s.coins, c0 + got.n); assert.ok(s.piggy < 1);
  s.route = 'metal'; assert.ok(Math.abs(C.piggyRate(s) - r * 1.5) < 1e-9); s.xp = 1e6; assert.ok(Math.abs(C.piggyRate(s) - (2 + 0.5 * 30) * 1.5) < 1e-9);
  const q = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.equal(typeof q.piggy, 'number'); s.mood = 10; s.piggy = 0; s.lastTick = T0; C.applyTime(s, T0 + 3600e3); assert.equal(s.piggy, 0); });
t('高階（V1.37）：168h、3000 XP、專屬任務（成年期才開始算）、3 個終極素材', () => {
  const s = hatched(); s.xp = 3000; s.route = 'flame'; s.adv.wins = 99; const tr = C.checkStages(s, T0 + 168 * H);
  assert.deepEqual(tr.map(x => x.to), ['juvenile', 'adolescent', 'adult']); assert.equal(s.ascBase.wins, 99);   // 成年前的勝場不算
  s.inv.mats.flame = 3; assert.equal(C.checkStages(s, T0 + 168 * H).length, 0); assert.equal(C.ascendInfo(s).task.have, 0);
  s.adv.wins = 128; assert.equal(C.checkStages(s, T0 + 168 * H).length, 0); s.adv.wins = 129; s.inv.mats.flame = 2; assert.equal(C.checkStages(s, T0 + 168 * H).length, 0);
  s.inv.mats.flame = 3; assert.equal(C.checkStages(s, T0 + 168 * H)[0].to, 'ascended'); assert.equal(s.inv.mats.flame, 0);
});
t('專屬任務七屬性：水洗澡 30、草收成 30、土 6 萬步或打贏 20 隻土屬性怪…', () => {
  const need = { flame: s => { s.adv.wins += 30; }, tide: s => { s.washes += 30; }, forest: s => { s.harvests += 30; }, earth: s => { s.earthWins += 20; }, bird: s => { s.ball.goals += 30; }, elec: s => { s.bondUses += 5; s.petBond = 5; }, metal: s => { s.cleanups += 40; } };
  for (const r in need) { const s = hatched(); s.xp = 3000; s.route = r; s.inv.mats[r] = 3; C.checkStages(s, T0 + 200 * H); assert.equal(s.stage, 'adult', r); need[r](s); C.checkStages(s, T0 + 200 * H); assert.equal(s.stage, 'ascended', r); }
  const e = hatched(); e.xp = 3000; e.route = 'earth'; e.inv.mats.earth = 3; C.checkStages(e, T0 + 200 * H); e.steps.total += 60000; C.checkStages(e, T0 + 200 * H); assert.equal(e.stage, 'ascended');
  const w = hatched(); w.route = 'tide'; w.stage = 'adult'; C.checkStages(w, T0); w.clean = 10; w.coins = 99; assert.ok(C.act(w, 'wash', T0).ok); assert.equal(C.ascendInfo(w).task.have, 1);
});
t('5 關小王、10 關大王；第 10／20／30 關大王各掉一次自己屬性的終極素材', () => {
  assert.ok(C.foeFor(5).boss && !C.foeFor(5).big); assert.ok(C.foeFor(10).big); assert.ok(C.foeFor(10, 1).level > C.foeFor(5, 1).level + 2);
  const b = hatched(); b.route = 'tide'; b.adv.stage = 40; const win = n => { b.energy = 100; const st = C.startAdventure(b, n, T0); return C.finishAdventure(b, n, 'win', st.full, T0, () => .99); };
  assert.equal(win(15).mat, undefined); assert.equal(win(10).mat, 'tide'); assert.equal(win(10).mat, undefined); assert.equal(win(20).mat, 'tide'); assert.equal(win(30).matN, 3); assert.equal(b.inv.mats.tide, 3);
  b.route = 'flame'; assert.equal(win(10).mat, 'flame');   // 換一隻別的屬性，可以再拿
  const r = C.sanitize(JSON.parse(JSON.stringify(b)), T0); assert.deepEqual(r.matGot.tide, [10, 20, 30]);
});
t('第 40 關大王：星辰之心＋碎片；碎片可以抵終極素材；星辰之心讓高階星耀覺醒', () => {
  const b = hatched(); b.route = 'bird'; b.adv.stage = 41; const win = (n, rr = () => .99) => { b.energy = 100; const st = C.startAdventure(b, n, T0); return C.finishAdventure(b, n, 'win', st.full, T0, rr); };
  const o = win(40); assert.equal(o.heart, 1); assert.equal(o.shard, 1); assert.equal(b.inv.hearts, 1); assert.equal(b.inv.shards, 1);
  assert.equal(win(40).shard, undefined); assert.equal(win(40, () => .1).shard, 1); assert.equal(b.inv.shards, 2); assert.equal(b.inv.hearts, 1);
  const s = hatched(); s.xp = 3000; s.route = 'bird'; C.checkStages(s, T0 + 200 * H); s.ball.goals += 30; s.inv.mats.bird = 2; s.inv.shards = 1; C.checkStages(s, T0 + 200 * H);
  assert.equal(s.stage, 'ascended'); assert.equal(s.inv.mats.bird, 0); assert.equal(s.inv.shards, 0);
  assert.match(C.canAwaken(s), /星辰之心/); s.inv.hearts = 1; const r0 = C.piggyRate(s); assert.ok(C.awaken(s, T0).ok); assert.ok(s.awake); assert.equal(s.inv.hearts, 0); assert.ok(Math.abs(C.piggyRate(s) - r0 * 1.5) < 1e-9);
  assert.ok(C.sanitize(JSON.parse(JSON.stringify(s)), T0).awake);
});
t('新蛋不重複：優先給還沒玩過的屬性', () => { const s = hatched(); s.route = 'flame'; s.dex = [{ id: 'g:1', route: 'tide' }, { id: 'g:2', route: 'bird' }];
  const u = C.unplayedRoutes(s); assert.ok(!u.includes('flame') && !u.includes('tide') && !u.includes('bird')); assert.equal(u.length, 5);
  s.dex = C.EL_LIST.map((e, i) => ({ id: 'g:' + i, route: e })); assert.equal(C.unplayedRoutes(s).length, 8); assert.equal(C.genomeOfSeed(C.seedForEl('metal')).el, 'metal');
  const m = C.eggOfEl('moon'); assert.equal(m.seed, null); assert.equal(C.genomeFromId('x:' + m.genes).el, 'moon'); });
t('星星糖 500 金幣，吃了直接升 1 級', () => { const s = hatched(); s.coins = 700; s.xp = 50; const L = C.level(50); assert.ok(C.buyItem(s, 'candy').ok); assert.equal(s.coins, 200);
  const r = C.useCandy(s, T0); assert.ok(r.ok); assert.equal(C.level(s.xp), L + 1); assert.equal(s.xp, Math.ceil(7.5 * L * L)); });
t('第二張床：已擁有的床可以擺在右邊，存檔保留；買彈力球會換掉爆掉的球', () => { const s = hatched(); assert.ok(C.placeBed2(s, 'bed_round').ok); assert.equal(s.decor.placed.bed2, 'bed_round');
  assert.ok(!C.placeBed2(s, 'bed_cloud').ok); assert.equal(C.sanitize(JSON.parse(JSON.stringify(s)), T0).decor.placed.bed2, 'bed_round'); assert.ok(C.placeBed2(s, 'bed_round').ok); assert.equal(s.decor.placed.bed2, undefined);
  s.ballBroken = true; s.coins = 99; assert.ok(C.buyDecor(s, 'toy_ball').ok); assert.equal(s.ballBroken, false); });
t('舊存檔沒有新路線欄位也能正常讀取', () => { const r = C.sanitize({ v: 7, hatched: true, path: { flame: 3, tide: 2, forest: 1 } }, T0); assert.equal(r.path.earth, 0); assert.equal(r.path.metal, 0); assert.equal(r.events.mine, false); });
t('V1.51 自由佈置：家具位置存檔保留、亂填的值會被丟掉', () => { const s = hatched(); s.decor.pos = { bed: [20, -100], pig: [10, 40], wall: ['x', 3], hack: [1, 2], toy: [999, 1] }; const z = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.deepEqual(z.decor.pos, { bed: [20, -100], pig: [10, 40] }); assert.deepEqual(C.sanitize({ v: 7, hatched: true }, T0).decor.pos, {}); });
t('V1.52 王固定、屬性照長相；王的寶箱第一次必掉、之後 20%；寶物 2 格、可換給別隻、賣 999', () => {
  const B = { 5: ['苔石巨人', 'earth'], 10: ['熔岩犀', 'earth'], 15: ['骷髏騎士', 'metal'], 20: ['巫師幽靈', 'elec'], 25: ['小死神', 'elec'], 30: ['火鳳', 'bird'], 35: ['赤龍', 'flame'], 40: ['冰龍', 'tide'] };
  for (const n in B) { const f = C.foeFor(+n); assert.equal(f.mon, B[n][0]); assert.equal(f.route, B[n][1]); assert.ok(f.boss); }
  const s = hatched(); s.relics = []; let o = C.finishAdventure(s, 10, 'win', true, T0, () => .99); assert.equal(o.relic, 'rhinoCharm'); assert.equal(o.chest, 'gold');
  o = C.finishAdventure(s, 10, 'win', true, T0, () => .99); assert.equal(o.relic, undefined); o = C.finishAdventure(s, 10, 'win', true, T0, () => .15); assert.equal(o.relic, undefined); o = C.finishAdventure(s, 10, 'win', true, T0, () => .05); assert.equal(o.relic, 'rhinoCharm'); assert.equal(s.inv.relics.rhinoCharm, 2);
  assert.ok(C.equipRelic(s, s, 'rhinoCharm').ok); assert.ok(!C.equipRelic(s, s, 'rhinoCharm').ok); s.pair = { name: 'B', relics: [] }; assert.ok(C.equipRelic(s, s.pair, 'rhinoCharm').ok); assert.ok(!C.equipRelic(s, s, 'iceScale').ok);
  s.inv.relics.iceScale = 1; s.inv.relics.dragonFang = 1; assert.ok(C.equipRelic(s, s, 'iceScale').ok); assert.ok(!C.equipRelic(s, s, 'dragonFang').ok);
  const plain = C.buffFighter(C.mkFighter('a', 'k', 10, 'flame', 0, 80, 0), Object.assign({}, s, { relics: [] })), f = C.buffFighter(C.mkFighter('a', 'k', 10, 'flame', 0, 80, 0), s);
  assert.ok(Math.abs(f.def / plain.def - 1.1 * 1.2) < 1e-9); assert.equal(f.max, Math.round(plain.max * 1.2)); assert.ok(Math.abs(f.dodge - plain.dodge - .1) < 1e-9);
  const c0 = s.coins; assert.ok(C.sellRelic(s, 'dragonFang').ok); assert.equal(s.coins, c0 + 999); assert.ok(!C.sellRelic(s, 'dragonFang').ok);
  assert.ok(C.unequipRelic(s, s, 'iceScale').ok); assert.equal(s.inv.relics.iceScale, 1);
  const z = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.deepEqual(z.relics, ['rhinoCharm']); assert.deepEqual(z.relicGot, [10]); assert.equal(z.inv.relics.iceScale, 1);
  const d = { hp: 10, max: 100, def: 1, revive: .4 }, a = { atk: 500, el: 'fire' }; const r = C.damage(a, d, false, () => .5); assert.ok(r.revived); assert.equal(d.hp, 40); assert.ok(!C.damage(a, d, false, () => .5).revived); assert.equal(d.hp, 0);
  const cut = { hp: 1e4, max: 1e4, def: 10, dmgCut: .1 }, nc = { hp: 1e4, max: 1e4, def: 10 }; const x1 = C.damage({ atk: 100, el: 'fire' }, cut, false, () => .5).dmg, x2 = C.damage({ atk: 100, el: 'fire' }, nc, false, () => .5).dmg; assert.equal(x1, Math.round(x2 * .9)); });
t('V1.53 王雙屬性、龍屬性全抗性', () => {
  const B = { 5: ['leaf', 'earth'], 10: ['earth', 'fire'], 15: ['metal', 'leaf'], 20: ['elec', 'earth'], 25: ['elec', 'metal'], 30: ['bird', 'fire'], 35: ['fire', 'dragon'], 40: ['water', 'dragon'] };
  for (const n in B) { const f = C.foeFighter(+n, 10); assert.deepEqual([f.el2, f.el].sort(), B[n].slice().sort()); }
  const w = { el: 'water' }; assert.equal(C.elemMult(w, { el: 'earth', el2: 'fire' }, true), 1.96); assert.equal(C.elemMult(w, { el: 'fire', el2: 'dragon' }, true), 1.05);
  assert.equal(C.elemMult({ el: 'leaf' }, { el: 'water', el2: 'dragon' }, true), 1.05); assert.equal(C.elemMult({ el: 'fire' }, { el: 'water', el2: 'dragon' }, true), .563); assert.equal(C.elemMult({ el: 'fire' }, { el: 'leaf' }, false), 1); });
t('V1.54 王的絕招設定齊全；骸骨鐵壁傷害減半並反彈 30%', () => { for (const n of [5, 10, 15, 20, 25, 30, 35, 40]) { const U = C.CONFIG.bossUlt[n]; assert.ok(U && U.key && U.name && U.tip); }
  const w = { hp: 1e4, max: 1e4, def: 10, wallT: 2, wallCut: .5, wallReflect: .3 }, n0 = { hp: 1e4, max: 1e4, def: 10 }, a = { atk: 200, el: 'fire' };
  const r1 = C.damage(a, w, false, () => .5), r0 = C.damage(a, n0, false, () => .5); assert.equal(r1.dmg, Math.round(r0.dmg * .5)); assert.equal(r1.reflect, Math.round(r1.dmg * .3)); assert.equal(r0.reflect, 0); });
t('V1.55 反擊技設定、大地壁壘／烈焰護盾／鋼鐵反擊的傷害計算；熔岩犀與冰龍絕招調弱、其他王變強', () => {
  for (const el of ['fire', 'water', 'leaf', 'earth', 'bird', 'elec', 'metal', 'none']) assert.ok(C.CONFIG.counter[el].name);
  const a = { atk: 200, el: 'fire' }, base = () => ({ hp: 1e4, max: 1e4, def: 10 }), d0 = C.damage(a, base(), false, () => .5).dmg;
  assert.equal(C.damage(a, Object.assign(base(), { roundCut: .7 }), false, () => .5).dmg, Math.round(d0 * .3));
  const h = Object.assign(base(), { halfNext: true }); assert.equal(C.damage(a, h, false, () => .5).dmg, Math.round(d0 * .5)); assert.equal(h.halfNext, false);
  const m = Object.assign(base(), { counterRefl: .6 }), rm = C.damage(a, m, false, () => .5); assert.equal(rm.reflect, Math.round(rm.dmg * .6)); assert.equal(m.counterRefl, 0);
  assert.equal(C.CONFIG.bossUlt[10].mult, 2.2); assert.equal(C.CONFIG.bossUlt[40].mult, 1.7);
  const f15 = C.foeFighter(15, 10), raw = C.mkFighter('x', 'k', f15.level, 'metal', 0, 80, 0); assert.equal(f15.max, Math.round(Math.round(raw.max * 1.5) * 1.05)); });
t('V1.64 頂球進球有經驗：每球 +3、一場最多 30', () => { const s = hatched(); s.energy = 100; const x0 = s.xp, r = C.finishBallGame(s, 4, T0); assert.ok(r.ok); assert.equal(r.goalXp, 12); assert.ok(s.xp - x0 >= 12);
  const s2 = hatched(); s2.energy = 100; assert.equal(C.finishBallGame(s2, 20, T0).goalXp, 30); });

t('V1.67 天氣：同一時段固定、四種都會出現；在外面淋雨會變髒變不開心、在小窩裡不會', () => {
  const seen = new Set(); for (let i = 0; i < 400; i++) seen.add(C.weatherAt(T0 + i * 3 * H));
  assert(['clear', 'breeze', 'rain', 'storm'].every(k => seen.has(k)), [...seen]);
  assert.strictEqual(C.weatherAt(T0), C.weatherAt(T0 + 1000));
  let tr = T0; while (C.weatherAt(tr) !== 'rain') tr += 3 * H;
  C.CONFIG.weatherOn = true;
  const a = hatched(tr), b = hatched(tr); a.view = 'yard'; b.view = 'room'; a.mood = b.mood = 80; a.clean = b.clean = 80;
  C.applyTime(a, tr + H); C.applyTime(b, tr + H);
  C.CONFIG.weatherOn = false;
  assert(a.clean < b.clean && a.mood < b.mood, [a.clean, b.clean, a.mood, b.mood]);
});
t('V1.72 家園水果只能自己種：沒有就不能用金幣買來餵', () => { const s = hatched(); s.hunger = 10; s.coins = 999; s.crave = { kind: 'strawberry', until: T0 + H }; const r = C.act(s, 'feed', T0, 'strawberry'); assert.ok(!r.ok); assert.equal(s.coins, 999); s.inv.strawberry = 1; assert.ok(C.act(s, 'feed', T0, 'strawberry').crave); });
t('V1.73 能力水果商店不賣、餵不到；打王必掉能力水果和稀有種子；稀有種子 30% 長出能力水果', () => {
  const s = hatched(); s.coins = 999; assert.ok(!C.buyItem(s, 'banana').ok); s.hunger = 10; assert.ok(!C.act(s, 'feed', T0, 'banana').ok); assert.equal(s.coins, 999);
  const b = hatched(); b.adv.stage = 6; const out = C.finishAdventure(b, 5, 'win', true, T0, () => .99); assert.ok(out.power && C.CONFIG.foods[out.power].power && b.inv[out.power] === 1); assert.equal(out.seeds3, 1); assert.equal(b.inv.seeds3, 1);
  const n = hatched(); const o2 = C.finishAdventure(n, 1, 'win', true, T0, () => .99); assert.ok(!o2.power && !o2.seeds3);
  const f = hatched(); f.inv.seeds3 = 1; assert.ok(C.plant(f, 0, T0, () => .5, 'mystery').ok); assert.equal(f.inv.seeds3, 0); assert.equal(f.plots[0].g, 2);
  const h = C.harvest(f, 0, T0 + 6 * H + 60000, () => .1); assert.ok(h.ok && h.myst && h.bonus && h.bonusN >= 1); assert.equal(f.inv[h.bonus], h.bonusN);
  const z = hatched(); z.crave = { kind: null, until: T0 + H }; C.applyTime(z, T0 + 1000); assert.equal(z.crave.kind, null); C.applyTime(z, T0 + H + 1000); assert.ok(z.crave.kind && !C.CONFIG.foods[z.crave.kind].power);
});
t('V1.76 蘋果樹：每 3 小時長 1 顆、最多 3 顆；掉下來撿起來免費', () => {
  const s = hatched(); s.tree = { n: 0, ground: 0, at: T0 }; s.inv.food = 0;
  C.applyTime(s, T0 + 7 * H); assert.equal(s.tree.n, 2); C.applyTime(s, T0 + 20 * H); assert.equal(s.tree.n, 3);
  assert.equal(C.dropApple(s, false, T0 + 20 * H), 1); assert.equal(s.tree.ground, 1); assert.ok(C.pickApple(s, T0 + 20 * H).ok); assert.equal(s.inv.food, 1); assert.equal(s.coins, C.CONFIG.start.coins);
  assert.ok(!C.pickApple(s, T0 + 20 * H).ok); assert.equal(C.dropApple(s, true, T0 + 20 * H), 2); assert.equal(s.tree.n, 0);
  const z = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 20 * H); assert.equal(z.tree.ground, 2);
});
t('V1.77 稀有種子比較容易長草莓、神奇種子一定長能力水果、過熟還是自己種的', () => {
  const f = hatched(); f.inv.seeds4 = 1; f.inv.seeds3 = 1; assert.ok(C.plant(f, 0, T0, () => .1, 'magic').ok); assert.ok(C.plant(f, 1, T0, () => .9, 'mystery').ok);
  assert.ok(C.CONFIG.foods[f.plots[0].k].power); assert.equal(f.plots[1].k, 'strawberry');
  const h = C.harvest(f, 0, T0 + 12 * H + 1000, () => .1); assert.ok(h.ok && h.magic && C.CONFIG.foods[h.kind].power && h.n >= 1); assert.equal(f.inv[h.kind], h.n);
  const g = hatched(); g.inv.seeds = 1; C.plant(g, 0, T0, () => .1); const o = C.harvest(g, 0, T0 + 2 * H + 8 * H, () => .1); assert.ok(o.over); assert.equal(g.inv.fresh[o.kind], o.n);
  const b = hatched(); b.adv.stage = 11; const out = C.finishAdventure(b, 10, 'win', true, T0, () => .99); assert.equal(out.seeds4, 1); assert.equal(b.inv.seeds4, 1);
  const n = hatched(); const o2 = C.finishAdventure(n, 1, 'win', true, T0, () => .01); assert.ok(!o2.seeds4);
});

t('V1.83 釣魚：時段天氣決定魚種、魚餌、拉條成功才拿到、吃魚、烤魚、賣魚、存檔', () => {
  const s = hatched(), D = Date.UTC(2026, 10, 20, 23, 0);   // 台灣早上 7 點
  assert.equal(C.fishSlot(D), 'morning'); assert.equal(C.fishSlot(Date.UTC(2026, 10, 20, 12, 0)), 'night');
  const pool = C.fishPool(s, D); assert.ok(pool.includes('f_creek')); assert.ok(!pool.includes('f_dragon'));
  assert.equal(C.castLine(s, D).code, 'nobait'); s.coins = 100; assert.ok(C.buyBait(s, 'normal', 2).ok); assert.equal(s.coins, 90); assert.equal(s.fish.bait, 2);
  const c = C.castLine(s, D, () => 0); assert.ok(c.ok && c.key === pool[0] && c.bar === .2 && !c.zap && !c.heavy); assert.equal(s.fish.bait, 1);
  assert.ok(!C.landFish(s, 'f_creek', false).ok); assert.ok(!s.fish.raw.f_creek);
  const l = C.landFish(s, 'f_creek', true); assert.ok(l.ok && l.first); assert.equal(s.fish.raw.f_creek, 1); assert.equal(s.fish.dex.f_creek, 1);
  s.hunger = 50; s.energy = 50; assert.equal(C.eatFish(s, 'f_creek', T0 + 1000).code, 'raw'); s.coins += 5; assert.ok(C.cookFish(s, 'f_creek').ok); s.coins -= 0; const e = C.eatFish(s, 'f_creek', T0 + 1000); assert.ok(e.ok && e.cooked); assert.equal(Math.round(s.hunger), 70); assert.equal(Math.round(s.energy), 60);
  C.landFish(s, 'f_koi', true); assert.ok(C.cookFish(s, 'f_koi').ok); assert.equal(s.coins, 85); assert.equal(s.fish.cooked.f_koi, 1);
  s.hunger = 10; s.energy = 10; assert.ok(C.eatFish(s, 'f_koi', T0 + 2000).cooked); assert.equal(Math.round(s.hunger), 10 + (10 + 10) * 2); assert.equal(Math.round(s.energy), 10 + (5 + 10) * 2);
  C.landFish(s, 'f_moon', true); assert.ok(C.sellFish(s, 'f_moon').ok); assert.equal(s.coins, 125); C.landFish(s, 'j_can', true); assert.equal(s.fish.junk.j_can, 1);
  assert.ok(!C.buyRod(s, 'gold').ok); s.coins = 2000; assert.ok(C.buyRod(s, 'carbon').ok); assert.ok(!C.buyRod(s, 'bamboo').ok); assert.equal(C.rodOf(s).bar, .3); assert.ok(C.selectRod(s, 'bamboo').ok); assert.equal(C.rodOf(s).bar, .2); assert.ok(!C.selectRod(s, 'gold').ok);
  const r = C.sanitize(JSON.parse(JSON.stringify(s))); assert.equal(r.fish.rod, 'bamboo'); assert.deepEqual(r.fish.rods, ['bamboo', 'carbon']); assert.equal(r.fish.junk.j_can, 1); assert.equal(r.fish.dex.f_koi, 1);
  const st2 = C.fishPool(s, Date.UTC(2026, 10, 20, 10, 0)); assert.ok(st2.every(k => C.FISH[k].star >= 1 && C.FISH[k].mv));
  const cnt = pw => { const q = C.hatched ? null : null; const z = hatched(); z.fish = { bait: 4000 }; let good = 0; let x = 1; const rr = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; for (let i = 0; i < 2000; i++) { const o = C.castLine(z, D, rr, false, pw); if (o.star >= 2) good++; } return good; };
  assert.ok(cnt(1) > cnt(0) * 1.2, '甩越遠好魚越多');
});
t('V1.83 生活技能：成年才有、同系不疊加、每天一次；水系免水費、草系長快、雷系電魚、岩系化石加掉寶', () => {
  const s = hatched(); s.route = 'tide'; s.stage = 'adolescent'; assert.equal(C.runSkills(s, T0), null); assert.equal(C.washCost(s) > 0, true);
  s.stage = 'adult'; assert.equal(C.washCost(s), 0); s.pair = { name: '二號', route: 'tide', stage: 'adult', hatched: true }; assert.equal(C.skillPets(s).length, 1);
  const o = C.runSkills(s, T0, () => .1); assert.ok(o && o.list.length === 1); assert.ok(Object.values(s.fish.raw).reduce((a, b) => a + b, 0) >= 1); assert.equal(C.runSkills(s, T0 + 1000), null); assert.ok(C.runSkills(s, T0 + 24 * H, () => .1));
  const f = hatched(); f.route = 'forest'; f.stage = 'adult'; f.inv.seeds = 1; C.plant(f, 0, T0); assert.ok(C.plotState(f, 0, T0 + 1.7 * H).ripe);
  const e = hatched(); e.route = 'elec'; e.stage = 'adult'; e.fish = { bait: 5 }; const z = [0, 1, 2, 3].map(() => C.castLine(e, T0, () => .5).zap); assert.deepEqual(z, [true, true, true, false]);
  const k = hatched(); k.route = 'earth'; k.stage = 'adult'; const ko = C.runSkills(k, T0, () => .01); assert.ok(ko.list[0].got.length >= 2); assert.ok(Math.abs(C.fossilLuck(k) - .02) < 1e-9);
  const m = hatched(); m.route = 'metal'; m.stage = 'ascended'; C.landFish(m, 'j_boot', true); C.landFish(m, 'j_can', true); C.runSkills(m, T0, () => .1); assert.equal(m.loot.scrap, 2); assert.equal(m.loot.amulet, 1); assert.ok(C.sellFish(m, 'scrap').ok);
  const fl = hatched(); fl.route = 'flame'; fl.stage = 'adult'; C.landFish(fl, 'f_carp', true); C.runSkills(fl, T0, () => .1); assert.equal(fl.fish.cooked.f_carp, 1); assert.ok(C.cookFish(fl, 'f_carp').ok === false);
});

t('V1.83 野莓叢：每 3 小時 1 顆、最多 4 顆、摘完重新計時', () => {
  const s = hatched(); s.bush = { at: T0 }; assert.equal(C.bushBerries(s, T0 + 2 * H), 0); assert.ok(!C.pickBerries(s, T0 + 2 * H).ok);
  assert.equal(C.bushBerries(s, T0 + 3 * H), 1); assert.equal(C.bushBerries(s, T0 + 30 * H), 4); const b0 = s.inv.berry || 0; const r = C.pickBerries(s, T0 + 30 * H); assert.ok(r.ok && r.n === 4); assert.equal(s.inv.berry, b0 + 4); assert.equal(C.bushBerries(s, T0 + 31 * H), 0);
  assert.equal(C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 31 * H).bush.at, T0 + 30 * H);
});
t('V1.84 遊戲紀錄：自動記帳（來源／去向）、計次、遊玩時間、連續天數、每週回顧、成就徽章', () => {
  const s = hatched(); s.coins = 500; s.hunger = 50; s.inv.food = 0;
  C.buySeed(s); assert.equal(s.stats.spend.item, C.CONFIG.farm.seedPrice);
  const f = C.act(s, 'feed', T0 + 1000, 'food'); assert.ok(f.ok); assert.equal(s.stats.cnt.feed, 1); assert.ok(s.stats.spend.food > 0);
  C.fishOf(s).raw.f_koi = 1; C.sellFish(s, 'f_koi'); assert.equal(s.stats.earn.sellFish, 35);
  C.playTick(s, 60000, T0); C.playTick(s, 60000, T0 + 24 * H); assert.equal(s.stats.days, 2); assert.equal(s.stats.streak, 2); assert.equal(s.stats.today.ms, 60000);
  const rc = C.playTick(s, 1000, T0 + 8 * 24 * H); assert.ok(rc && rc.d.play >= 61000); assert.equal(s.stats.streak, 1);
  s.stats.cnt.feed = 100; const got = C.checkBadges(s, T0); assert.ok(got.some(b => b.id === 'feed1' && b.name === '很會餵的人')); assert.ok(!C.checkBadges(s, T0).length);
  const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 9 * 24 * H); assert.equal(r.stats.cnt.feed, 100); assert.ok(r.badges.feed1); assert.equal(r.stats.earn.sellFish, 35);
  const w = hatched(); delete w.stats; w.washes = 7; assert.equal(C.statsOf(w).cnt.wash, 7);
});
t('V1.86 戰鬥天賦、魔王天賦、萬靈藥、魔王圖鑑', () => {
  assert.equal(C.talLv('juvenile'), 0); assert.equal(C.talLv('adolescent'), 1); assert.equal(C.talLv('ascended'), 2);
  const a = C.mkFighter('a', 'k', 10, 'flame', 0, 80, 0), d = C.mkFighter('d', 'k', 10, 'earth', 0, 80, 0); C.talentOn(d, 'earth', 2); assert.equal(d.critRes, 1);
  a.critUp = 1; const r0 = () => .5; const hit = C.damage(a, d, false, r0); const d2 = C.mkFighter('d', 'k', 10, 'earth', 0, 80, 0); const hit2 = C.damage(a, d2, false, r0); assert.ok(hit.crit && hit2.crit && hit.dmg < hit2.dmg);
  const g = C.mkFighter('g', 'k', 10, 'forest', 0, 80, 0); C.talentOn(g, 'leaf', 2); g.hp = 1; const s1 = C.damage(a, g, false, r0); assert.ok(s1.sprouted && g.hp === 1); const s2 = C.damage(a, g, false, r0); assert.ok(!s2.sprouted && g.hp === 0);
  const boss = C.foeFighter(5, 10); assert.deepEqual(boss.bt, ['shell']); assert.ok(boss.boss && !boss.big); C.bossTalOn(boss); const w = C.foeFighter(5, 10);
  w.boss = false; boss.max = boss.hp = w.max = w.hp = 99999; const sp1 = C.damage(a, boss, true, r0).dmg, sp2 = C.damage(a, w, true, r0).dmg; assert.ok(sp1 < sp2 * .5);
  assert.ok(C.foeFighter(10, 10).big); assert.deepEqual(C.foeFighter(3, 10).bt, []);
  const s = hatched(); s.coins = 100; assert.ok(C.buyItem(s, 'elixir').ok); assert.equal(s.inv.elixir, 1);
  C.bossSeen(s, 5, 'seen', T0); C.bossSeen(s, 5, 'loss', T0); C.bossSeen(s, 10, 'win', T0); C.bossSeen(s, 3, 'win', T0);
  const r = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 1000); assert.deepEqual(r.bossDex[5], { s: 1, l: 1, w: 0, at: 0 }); assert.equal(r.bossDex[10].w, 1); assert.equal(r.bossDex[3], undefined); assert.equal(r.inv.elixir, 1);
  const e = hatched(); const c0 = e.coins, eb = C.eliteBonus(e, { coins: 40, xp: 20 }); assert.equal(eb.coins, 20); assert.equal(e.coins, c0 + 20);
});
t('V1.86.2 蛋要等一陣子、小窩滿了去老爺爺家、找回告別的幻獸', () => {
  const s = hatched(); s.stage = 'adult'; s.route = 'tide'; s.mood = 90; s.coins = 100; const f = { name: 'F', adult: true, sex: s.sex === 'm' ? 'f' : 'm', G: C.makeGenome(5) };
  s.lastTick = T0; const r = C.breed(s, f, T0); assert.ok(r.ok); assert.equal(s.eggs.length, 0); assert.ok(C.inNest(s, T0 + H)); const h0 = s.hunger;
  C.applyTime(s, T0 + 12 * H); assert.equal(s.hunger, h0); assert.equal(s.eggs.length, 0); const k = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 12 * H); assert.equal(k.loveEgg.end, T0 + 24 * H); assert.equal(k.nestUntil, T0 + 24 * H);
  C.applyTime(s, T0 + 25 * H); assert.equal(s.eggs.length, 1); assert.ok(!C.inNest(s, T0 + 25 * H)); assert.ok(s.loveNote); assert.ok(!C.eggReady(s.eggs[0], T0 + 29 * H)); assert.ok(C.eggReady(s.eggs[0], T0 + 30 * H)); assert.ok(s.hunger < h0);
  const n0 = s.name, id0 = C.gidOf(s); s.den.level = 1; assert.equal(C.moveOut(s, T0), 'foster'); assert.equal(s.foster[0].name, n0); assert.ok(s.foster[0].fosterPaid);
  const s2 = hatched(); s2.stage = 'adult'; s2.route = 'flame'; s2.name = '金細細'; const gid = C.gidOf(s2); s2.dex = [{ id: gid, route: 'flame', stage: 'adult', petName: '金細細', at: T0 }];
  s2.seed = 99999; s2.genes = undefined; assert.equal(C.lostPets(s2).length, 1); const q = C.recallLost(s2, gid, T0 + 5); assert.ok(q.ok, q.msg); assert.equal(s2.foster[0].name, '金細細'); assert.equal(s2.foster[0].stage, 'adult'); assert.equal(C.gidOf(s2.foster[0]), gid); assert.equal(C.lostPets(s2).length, 0);
});
t('V1.86.3 從老爺爺家直接換出來、圖鑑顯示在哪裡', () => {
  const s = hatched(); s.stage = 'adult'; s.route = 'flame'; s.name = '火哥'; const idA = C.gidOf(s);
  const q = JSON.parse(JSON.stringify(s)); q.seed = 4321; q.name = '金細細'; q.route = 'metal'; s.foster = [C.sanitizePet(q, T0)]; const idB = C.gidOf(s.foster[0]);
  assert.equal(C.whereIs(s, idB), 'foster'); s.lastTick = T0; const r = C.fosterSwap(s, 0, T0 + 1); assert.ok(r.ok, r.msg); assert.equal(s.name, '金細細');
  assert.equal(s.foster.length, 1); assert.equal(s.foster[0].name, '火哥'); assert.equal(C.whereIs(s, idA), 'foster'); assert.equal(C.whereIs(s, idB), 'cur');
  s.den.level = 3; const r2 = C.fosterSwap(s, 0, T0 + 2); assert.ok(r2.ok); assert.equal(s.name, '火哥'); assert.equal(s.roster[0].name, '金細細'); assert.equal(C.whereIs(s, idB), 'den'); assert.equal(C.whereIs(s, 'g:1'), 'gone');
});
t('V1.86.4 新手手冊', () => {
  const s = C.fresh(T0); assert.equal(C.guideStep(s).k, 'hatch'); assert.equal(C.guideDo(s, 'feed', T0), null); const c0 = s.coins;
  const r = C.guideDo(s, 'hatch', T0); assert.equal(r.n, 1); assert.equal(s.coins, c0 + 50); assert.equal(C.guideStep(s).k, 'feed'); const f0 = s.inv.food || 0; C.guideDo(s, 'feed', T0); assert.equal(s.inv.food, f0 + 3);
  const k = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 1); assert.equal(k.guide.i, 2); s.guide.off = true; assert.equal(C.guideStep(s), null);
});
t('V1.86.6 肉骨頭、魚骨存檔後還是骨頭', () => {
  const s = hatched(); C.addCore(s, 30, T0, 'yard', 'bone'); C.addCore(s, 50, T0, 'yard', 'fbone'); const k = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 1);
  assert.deepEqual(k.cores.map(c => c.k), ['bone', 'fbone']); assert.equal(C.clearCore(k, 1, T0 + 2).kind, 'fbone');
});
t('V1.86.7 經驗 ×0.7、存錢筒用最高等的那隻算', () => {
  C.CONFIG.xpGain = XPG; const s = hatched(); const x0 = s.xp; C.addXP(s, 100); assert.equal(s.xp - x0, 70); C.CONFIG.xpGain = 1;
  const a = hatched(); a.xp = 0; const big = JSON.parse(JSON.stringify(a)); big.xp = 5000; a.roster = [C.sanitizePet(big, T0)]; const r1 = C.piggyRate(a); a.roster = []; const r0 = C.piggyRate(a); assert.ok(r1 > r0 * 2, [r0, r1]);
});
t('V1.86.7 放生', () => {
  const s = hatched(); const q = JSON.parse(JSON.stringify(s)); q.seed = 555; q.name = '阿福'; const p = C.sanitizePet(q, T0); s.roster = [p]; const id = C.gidOf(p); s.dex.push({ id, route: null, stage: 'adult', petName: '阿福', at: T0 });
  const r = C.releasePet(s, 'den', 0, T0); assert.ok(r.ok); assert.equal(s.roster.length, 0); assert.equal(C.whereIs(s, id), 'released'); assert.ok(!C.lostPets(s).some(e => e.id === id));
  const k = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 1); assert.equal(C.whereIs(k, id), 'released');
});
t('V1.88 裝飾＝裝備：加成、套裝、強化五級、存檔', () => {
  const s = hatched(); s.accOwned = ['crown', 'fedora', 'glasses', 'cigar', 'necklace']; s.acc = ['crown', 'fedora', 'glasses', 'cigar', 'necklace'];
  const a = C.buffFighter(C.mkFighter('a', 'k', 10, null, 1, 80, 0), s), b = C.buffFighter(C.mkFighter('a', 'k', 10, null, 1, 80, 0), s, s.accLv);
  assert.ok(b.atk > a.atk && b.critUp > (a.critUp || 0) && b.eqScare > 0 && b.eqStun > 0, '老大套＋皇冠');
  s.coins = 600; s.inv.mush = 3; let r = C.accUpgrade(s, 'crown'); assert.ok(r.ok); assert.equal(s.accLv.crown, 1); assert.equal(s.inv.mush, 3); assert.equal(s.coins, 100);   // V1.91.2 只要金幣
  r = C.accUpgrade(s, 'crown'); assert.ok(!r.ok, '金幣不夠');
  s.coins = 99999; C.accUpgrade(s, 'crown'); C.accUpgrade(s, 'crown'); C.accUpgrade(s, 'crown'); assert.equal(s.accLv.crown, 4); assert.ok(!C.accUpgrade(s, 'crown').ok);
  const c = C.buffFighter(C.mkFighter('a', 'k', 10, null, 1, 80, 0), s, s.accLv); assert.ok(c.atk > b.atk, '超級皇冠更強');
  const k = C.sanitize(JSON.parse(JSON.stringify(s)), T0 + 1); assert.equal(k.accLv.crown, 4);
  s.acc = ['necklace', 'gradcap']; s.accOwned.push('gradcap'); s.energy = 100; const st = C.startAdventure(s, 1, T0); const out = C.finishAdventure(s, 1, 'win', st.full, T0, () => .99); assert.ok(out.eqCoinN > 0 && out.eqXp);
  const h = C.mkFighter('h', 'k', 10, null, 1, 80, 0); h.eqEndure = 1; h.hp = 1; const r2 = C.damage({ atk: 999, el: 'none', hp: 1, max: 1 }, h, false, () => .5); assert.ok(r2.haloed && h.hp === 1, '天使光環撐住');
});
t('V1.88 打王掉裝飾：小王 15% 掉咬玫瑰／海盜眼罩，最終大王必掉天使光環', () => {
  const s = hatched(); let n = 1; while (!(C.foeFor(n).boss && !C.foeFor(n).big)) n++;
  s.adv.stage = 41; s.energy = 100; let st = C.startAdventure(s, n, T0); let o = C.finishAdventure(s, n, 'win', st.full, T0, () => .01);
  assert.ok(['rose', 'eyepatch'].includes(o.accDrop) && s.accOwned.includes(o.accDrop));
  s.energy = 100; st = C.startAdventure(s, 40, T0); o = C.finishAdventure(s, 40, 'win', st.full, T0, () => .99); assert.equal(o.accDrop, 'halo'); assert.ok(s.accOwned.includes('halo'));
});
t('V1.90 種田：種子花體力（3／5／7／10）、要澆水才長、長到一半再口渴、自動灑水器要田 6 格', () => {
  C.CONFIG.farm.energy = FE; const s = hatched(); s.energy = 50; s.inv.seeds = 3; s.inv.seeds2 = 1;
  let r = PLANT0(s, 0, T0); assert.ok(r.ok); assert.equal(s.energy, 47);
  r = PLANT0(s, 1, T0, Math.random, true); assert.ok(r.ok); assert.equal(s.energy, 42);
  let q = C.plotState(s, 0, T0 + 5 * H); assert.ok(q.thirsty && q.progress === 0);   // 沒澆水不會長
  assert.ok(C.water(s, 0, T0 + 5 * H).ok); assert.equal(s.energy, 40); assert.ok(!C.water(s, 0, T0 + 5 * H).ok);
  q = C.plotState(s, 0, T0 + 6.5 * H); assert.ok(q.thirsty && q.progress === .5);   // 長到一半口渴、停住
  assert.ok(C.water(s, 0, T0 + 8 * H).ok); q = C.plotState(s, 0, T0 + 9 * H); assert.ok(q.ripe && !q.thirsty);
  s.energy = 2; assert.equal(PLANT0(s, 2, T0).code, 'tired');
  s.coins = 5000; assert.ok(!C.buySprinkler(s).ok); while (s.plots.length < 6) C.expandFarm(s);
  assert.ok(C.buySprinkler(s).ok); assert.ok(!C.plotState(s, 1, T0 + 9 * H).thirsty);
  const b = C.sanitize ? C.sanitize(JSON.parse(JSON.stringify(s))) : null; if (b) assert.ok(b.sprinkler);
  C.CONFIG.farm.energy = [0, 0, 0, 0];
});

t('V1.90 新蘑菇：樹上猴頭菇、草岩系聞松露、休息室出去找松露、晚上墨汁鬼傘 2 小時化掉；烤過吃有戰鬥效果', () => {
  const s = hatched(); s.route = 'earth'; s.mush = []; s.mushChk = T0; s.mushDays = {};
  const T = T0 + 2 * H;   // 台北 12:00
  C.mushTick(s, T, () => 0); assert.ok(s.mush.some(m => m.k === 'mushL' && m.on === 'tree1')); assert.ok(s.mush.some(m => m.k === 'mushR' && m.on === 'tree2')); assert.ok(s.mush.some(m => m.k === 'mushB' && m.dig));
  const n0 = s.mush.length; C.mushTick(s, T + H, () => 0); assert.equal(s.mush.filter(m => m.on === 'tree1').length, 1);   // 一天只長一次
  const i = s.mush.findIndex(m => m.dig); assert.ok(C.pickMush(s, i, T + H).ok); assert.equal(s.inv.mushB, 1);
  const r = hatched(); r.mush = []; r.mushChk = T0 - 2 * H; r.mushDays = {}; r.roster = [{ name: '小岩', route: 'earth', seed: 7, hatched: true, xp: 0 }];
  C.mushTick(r, T0 + 4 * H, () => 0); assert.equal(r.inv.mushB || 0, 1); assert.ok(r.tripDone && r.tripDone.name === '小岩');   // 10 點出門、1 小時後叼回來
  const k = hatched(); k.mush = []; k.mushDays = {}; const N = Date.parse('2026-11-16T12:30:00Z'); k.mushChk = N - H;   // 台北 20:30
  C.mushTick(k, N, () => 0); const ink = k.mush.filter(m => m.k === 'mushK'); assert.ok(ink.length >= 1 && ink[0].life === 2);
  C.mushTick(k, N + 2.5 * H, () => .99); assert.equal(k.mush.filter(m => m.k === 'mushK').length, 0);
  const e = hatched(); e.inv.mushT = 1; assert.ok(C.mushCook(e, 'mushT').ok); const x = C.mushEat(e, 'mushT_c', T0); assert.ok(x.ok && x.buff === 'crit' && e.mushBuff.crit === 1);
  const b = C.sanitize(JSON.parse(JSON.stringify(e)), T0); assert.equal(b.mushBuff.crit, 1); assert.equal(b.inv.mushT_c, 0);
});

t('V1.92 離家出走關掉：餓很久也不會跑掉；之前跑掉的自己回家', () => {
  C.CONFIG.runaway.off = true; const s = hatched(); s.hunger = 0; s.lastTick = T0; s.starveSince = T0 - 30 * H;
  C.applyTime(s, T0 + 2 * H); assert.ok(!s.runaway);
  s.runaway = { at: T0, got: 0 }; C.applyTime(s, T0 + 3 * H); assert.ok(!s.runaway); assert.ok(s.hunger >= C.CONFIG.runaway.back.hunger - 5);
  C.CONFIG.runaway.off = false;
});

t('V1.93.1 下雨天作物自己喝水（離線也算）、下雨種下去不用澆', () => {
  const H = 3600e3; let r = Date.UTC(2026, 10, 1); while (!C.isWet(C.weatherAt(r))) r += 3 * H;
  let d = r - 30 * H; while (C.isWet(C.weatherAt(d)) || C.isWet(C.weatherAt(d + 3 * H))) d -= 3 * H;
  const st = C.fresh(d); st.plots = [{}, {}]; st.inv.seeds = 5;
  C.CONFIG.weatherOn = true; PLANT0(st, 0, d); assert.ok(C.plotState(st, 0, d + 60e3).thirsty, '晴天種下要澆水');
  st.lastTick = d; const o = C.applyTime(st, r + 60e3); assert.ok(o.events.includes('rainwater')); assert.ok(!C.plotState(st, 0, r + 60e3).thirsty);
  const p = PLANT0(st, 1, r + 2 * 60e3); assert.match(p.msg, /下雨天/); assert.equal(C.plotState(st, 1, r + 3 * 60e3).wn, 1);
  C.CONFIG.weatherOn = false;
});

t('V1.94 祕密景點：親密度 60、對的時段才去；第一次拿專屬裝飾、祝福 +1、7 天後才能再去；祝福讓能力變強', () => {
  const s = hatched(); s.route = 'flame'; s.bond = 70; s.accOwned = []; const H = 3600e3;
  const tw = new Date('2026-11-26T18:00:00+08:00').getTime(), bad = new Date('2026-11-26T12:00:00+08:00').getTime();
  assert.equal(C.spotReady(s, bad), null); assert.equal(C.spotReady(s, tw), 'flame');
  s.bond = 50; assert.equal(C.spotReady(s, tw), null); s.bond = 70;
  const f0 = C.buffFighter(C.mkFighter('a', 'k', 10, 'flame', 0, 80, 70), s, null).atk;
  const r = C.visitSpot(s, tw, () => .9); assert.ok(r.ok && r.first); assert.ok(s.accOwned.includes('campscarf')); assert.equal(s.spot.bless, 1);
  assert.equal(C.spotReady(s, tw + 24 * H), null); assert.equal(C.spotReady(s, tw + 7 * 24 * H), 'flame');
  const f1 = C.buffFighter(C.mkFighter('a', 'k', 10, 'flame', 0, 80, 70), s, null).atk; assert.ok(Math.abs(f1 / f0 - 1.02) < 1e-9);
  const sn = C.sanitizePet(s, tw); assert.equal(sn.spot.bless, 1);
  const s2 = hatched(); s2.route = 'tide'; s2.bond = 61; const n2 = new Date('2026-11-26T21:00:00+08:00').getTime(); assert.ok(C.visitSpot(s2, n2, () => .9).ok); assert.ok(s2.events.moonspring);
});
t('V1.94 同屬性只能養一隻：生蛋一定是還沒有的屬性；七種都有就不能買蛋', () => {
  const s = hatched(); s.route = 'flame'; s.roster = ['tide', 'forest', 'earth', 'bird', 'elec'].map(e => Object.assign(C.sanitizePet(Object.assign({}, s, { route: e, seed: C.seedForEl(e) }), T0)));
  assert.deepEqual(C.freeEls(s), ['metal', 'moon']); s.roster.push(C.sanitizePet(Object.assign({}, s, { route: 'moon', seed: null, genes: C.eggOfEl('moon').genes }), T0)); assert.deepEqual(C.freeEls(s), ['metal']); const G = C.makeGenome(C.seedForEl('flame')); C.fixEggEl(s, G); assert.equal(G.el, 'metal');
  s.coins = 99999; s.roster.push(C.sanitizePet(Object.assign({}, s, { route: 'metal', seed: C.seedForEl('metal') }), T0)); assert.equal(C.freeEls(s).length, 0); assert.ok(!C.buyEgg(s).ok);
});
t('V1.94 親密度 40 每日小禮物、100 存錢筒 +10%', () => { const s = hatched(); s.bond = 45; s.mood = 90; s.daily.date = C.dayKey(T0); s.care.petLastRewardAt = 0; const r = C.pet(s, T0); assert.ok(r.gift && r.gift.name);
  const a = C.piggyRateOf(Object.assign({}, s, { bond: 99 })), b = C.piggyRateOf(Object.assign({}, s, { bond: 100 })); assert.ok(Math.abs(b / a - 1.1) < 1e-9); });

t('V1.94.2 小窩／第二隻的幻獸讀檔後身上的裝飾還在', () => { const s = hatched(); s.accOwned = ['crown', 'scarf']; const p = C.sanitizePet(Object.assign({}, s, { acc: ['crown', 'scarf'] }), T0); assert.deepEqual(p.acc, ['crown', 'scarf']);
  s.roster = [p]; const back = C.sanitize(JSON.parse(JSON.stringify(s)), T0); assert.deepEqual(back.roster[0].acc, ['crown', 'scarf']); });

t('V1.95 廚餘機：清掉的果皮骨頭滿 50 個做出肥料；灑肥料 24 小時收成加倍', () => { const s = hatched(); s.coins = 2000; assert.ok(C.buyComposter(s).ok); s.compost = 49; s.cores = [{ k: 'core', at: T0, x: 50 }];
  const r = C.clearCore(s, 0, T0); assert.ok(r.fert); assert.equal(s.inv.fert, 1); assert.equal(s.compost, 0);
  assert.ok(C.useFert(s, T0).ok); assert.ok(C.fertOn(s, T0 + 23 * H)); assert.ok(!C.fertOn(s, T0 + 25 * H)); assert.ok(!C.useFert(s, T0).ok); });
t('V1.95 生活技能：小窩裡有成年火系也能免費烤魚', () => { const s = hatched(); s.route = 'tide'; s.stage = 'baby'; const f = Object.assign(C.sanitizePet(Object.assign({}, s, { route: 'flame', stage: 'adult', seed: C.seedForEl('flame') }), T0)); s.roster = [f]; assert.ok(C.hasSkill(s, 'flame')); });

t('V1.95 赤龍／冰龍每場隨機多一個被動', () => { for (let k = 0; k < 20; k++) { const a = C.foeFighter(35, 30), b = C.foeFighter(40, 30); assert(a.bt.length === 2 && ['hoard','roar','lavafloor'].includes(a.bt[1])); assert(b.bt.length === 3 && ['mirror','freezemv','blizzard'].includes(b.bt[2])); } assert(C.foeFighter(30, 30).bt.length === 2); });

t('V1.95 等級壓制最多算到 Lv.30', () => { const mk = (lv) => ({ atk: 50, def: 20, spd: 10, hp: 500, max: 500, el: 'fire', level: lv }); let a = 0, b = 0; for (let k = 0; k < 50; k++) { a += C.damage(mk(30), mk(30), false, () => .5).dmg; b += C.damage(mk(30), mk(45), false, () => .5).dmg; } assert(a === b, a + ' vs ' + b); });

t('V1.95 血量保留、看醫生、打輸掉錢', () => { const now = Date.now(); const st = C.sanitize({ hatched: true, xp: C.lvBase ? C.lvBase(25) : 7.5 * 24 * 24, coins: 1000 }, now); assert(C.hpNow(st, now) === 1); C.setHp(st, 0, now); assert(typeof C.canAdventure(st, 1, now) === 'string' && C.canAdventure(st, 1, now).includes('受傷')); assert(Math.abs(C.hpNow(st, now + 3 * 3600e3) - .5) < .01); const L = C.level(st.xp), r = C.clinic(st, 'main', now); assert(r.ok && r.price === C.clinicPrice(L) && st.coins === 1000 - r.price && C.hpNow(st, now) === 1); assert(C.clinicPrice(10) === 50 && C.clinicPrice(25) === 250 && C.clinicPrice(30) === 600); const c0 = st.coins; const o = C.finishAdventure(st, 1, 'loss', true, now); assert(o.lostCoins === Math.floor(c0 * .05) && st.coins === c0 - o.lostCoins); });

t('V1.95 長大食量變大', () => { C.CONFIG.appetite.baby = AP_BABY; const now = Date.now(), mk = stg => { const st = C.sanitize({ hatched: true, stage: stg, hunger: 100, route: 'flame', lastTick: now - 3600e3 }, now - 3600e3); st.stage = stg; st.lastTick = now - 3600e3; st.hunger = 100; C.applyTime(st, now); return 100 - st.hunger; }; const b = mk('baby'), a = mk('adult'), z = mk('ascended'); assert(Math.abs(a / b - 1.4 / .8) < .05 && Math.abs(z / b - 2) < .05, [b, a, z].join(',')); });

t('V1.95 魚池：放魚、生小魚、撈回、擴建', () => { const now = Date.now(), st = C.sanitize({ hatched: true, coins: 1000 }, now); st.fish.raw = { f_creek: 2 }; assert(C.pondPut(st, 'f_creek', now).ok && C.pondPut(st, 'f_creek', now).ok && !C.pondPut(st, 'f_creek', now).ok); assert(C.pondBreed(st, now + 7 * 3600e3).length === 0); assert(C.pondBreed(st, now + 8.1 * 3600e3).length === 1 && st.pond.fish.length === 3 && st.pond.fish[2].b === 1); assert(C.pondTake(st, 0).ok && st.fish.raw.f_creek === 1); assert(C.pondExpand(st).ok && st.pond.cap === 7 && st.coins === 700); const z = C.sanitize(JSON.parse(JSON.stringify(st)), now + 9 * 3600e3); assert(z.pond.cap === 7 && z.pond.fish.length === 2); });

t('V2.6 月系：夜晚判斷、月相、晚上摸摸加月系傾向、守夜撿魚池、月剋電、鋼剋月', () => {
  const nightT = Date.parse('2026-12-02T14:00:00Z'), dayT = Date.parse('2026-12-02T04:00:00Z');   // 台北 22:00、12:00
  assert.ok(C.isNight(nightT)); assert.ok(!C.isNight(dayT));
  assert.equal(C.moonName(Date.parse('2026-11-24T12:00:00Z')), '滿月'); assert.ok(C.moonUltPow(Date.parse('2026-11-24T12:00:00Z')) > C.moonUltPow(Date.parse('2026-12-09T00:00:00Z')));
  const s = hatched(); s.care.petLastRewardAt = 0; const p0 = s.path.moon || 0; C.pet(s, nightT); assert.ok(s.path.moon > p0); assert.equal(s.nightPets, 1);
  const s2 = hatched(); s2.care.petLastRewardAt = 0; C.pet(s2, dayT); assert.ok(!(s2.path.moon > 0));
  assert.ok(C.BEATS.moon.includes('elec')); assert.ok(C.BEATS.metal.includes('moon'));
  const a = C.sanitize(JSON.parse(JSON.stringify(Object.assign(hatched(), { route: 'moon', nightPets: 3 }))), T0); assert.equal(a.route, 'moon'); assert.equal(a.nightPets, 3);
});

t('V2.6 月影替身：下一下（連王）一定打在影子上，影子反咬', () => {
  const a = { atk: 50, def: 10, el: 'fire', level: 10, hp: 100, max: 100 }, d = { atk: 30, def: 10, el: 'moon', level: 10, hp: 80, max: 80, shadeT: 3, shadeBite: 24 };
  const r = C.damage(a, d, true, () => .5, 3); assert.equal(r.dmg, 0); assert.ok(r.shaded); assert.equal(r.reflect, 24); assert.equal(d.hp, 80); assert.equal(d.shadeT, 0);
  const r2 = C.damage(a, d, false, () => .5); assert.ok(r2.dmg > 0); assert.ok(!r2.shaded);
});

// V2.9 家具效果、能力水果、種子回收器
t('V2.9 床：醒著體力每小時多回 4、睡覺回快 20%；玩具心情多 5；書櫃經驗 +5%', () => { const a = hatched(); a.energy = 20; C.applyTime(a, T0 + H); const b = hatched(); b.decor.placed.bed = 'bed_round'; b.energy = 20; C.applyTime(b, T0 + H); assert.equal(b.energy - a.energy, 4);
  const z = hatched(); z.decor.placed.bed = 'bed_round'; z.view = 'room'; z.energy = 10; C.act(z, 'sleep', T0); C.applyTime(z, T0 + 2 * H); assert.equal(z.energy, 70);
  const m1 = hatched(), m2 = hatched(); m2.decor.placed.rug = 'rug_red'; m2.decor.placed.tank = 'tank_bowl'; m1.mood = m2.mood = 80; C.applyTime(m1, T0 + 2 * H); C.applyTime(m2, T0 + 2 * H); assert.ok(m2.mood > m1.mood);
  const x = hatched(); x.decor.placed.shelf = 'shelf_book'; const x0 = x.xp; C.addXP(x, 100); assert.equal(x.xp - x0, Math.round(100 * C.CONFIG.xpGain * 1.05)); });
t('V2.9 魚缸每天產魚便便、盆栽有機會掉種子（第一次只記日子）', () => { const s = hatched(); s.decor.placed.tank = 'tank_bowl'; s.decor.placed.plant = 'plant_pot'; assert.equal(C.decorDaily(s, T0), null); const p0 = s.inv.poop || 0, s0 = s.inv.seeds;
  const r = C.decorDaily(s, T0 + 24 * H, () => 0); assert.ok(r.poop >= 1); assert.equal(s.inv.poop, p0 + r.poop); assert.equal(s.inv.seeds2, 1); assert.equal(C.decorDaily(s, T0 + 24 * H), null); });
t('V2.9 能力水果：各自效果、同屬性加倍＋經驗、賣 60', () => { const s = hatched(); s.route = 'flame'; s.hunger = 10; s.inv.dragon = 2; const r = C.act(s, 'feed', T0, 'dragon'); assert.ok(r.fruitFx.own); assert.equal(s.fbuff.atk, .3);
  const w = hatched(); w.route = 'flame'; w.hunger = 10; w.clean = 20; w.inv.melonw = 1; C.act(w, 'feed', T0, 'melonw'); assert.equal(w.clean, 50); assert.equal(w.fbuff.heal, .15);
  const c = hatched(); c.hunger = 10; c.inv.coconut = 1; C.act(c, 'feed', T0, 'coconut'); assert.equal(C.coinFx(c, T0), .2); assert.equal(C.sellPrice(c, 'dragon', false, T0), 60);
  const g = hatched(); g.route = 'moon'; g.hunger = 10; g.inv.mgrape = 1; C.act(g, 'feed', T0, 'mgrape'); assert.equal(g.fbuff.miss, 2); const q = C.sanitize(JSON.parse(JSON.stringify(g)), T0); assert.equal(q.fbuff.miss, 2); });
t('V2.9 種子回收器：能力水果果皮 40% 變專屬種子，種了一定長那種水果', () => { const s = hatched(); s.coins = 800; assert.ok(C.buyRecycler(s).ok); const R0 = Math.random; Math.random = () => 0;
  C.addCore(s, 60, T0, 'yard', 'dragon'); const o = C.clearCore(s, s.cores.length - 1, T0); Math.random = R0; assert.equal(o.esd, 'dragon'); assert.equal(s.inv.esd.dragon, 1);
  s.energy = 100; const p = C.plant(s, 0, T0, () => 0, 'esd:dragon'); assert.ok(p.ok, p.msg); assert.equal(s.plots[0].k, 'dragon'); assert.equal(s.inv.esd.dragon, undefined); });

t('V2.9 送禮：背包、寶石、專屬種子、裝飾家具（買一份，有了換半價金幣）、神秘禮盒', () => { const a = hatched(), b = hatched(); a.coins = 2000; a.inv.diamond = 2; a.inv.esd = { dragon: 1 };
  assert.ok(C.giftTake(a, 'diamond', 1)); assert.equal(a.inv.diamond, 1); C.giftGive(b, 'diamond', 1); assert.equal(b.inv.diamond, 1);
  assert.ok(C.giftTake(a, 'esd:dragon', 1)); assert.equal(C.giftHave(a, 'esd:dragon'), 0); C.giftGive(b, 'esd:dragon', 1); assert.equal(b.inv.esd.dragon, 1);
  assert.equal(C.giftKind('acc:halo'), null); assert.ok(C.giftTake(a, 'acc:glasses', 1)); assert.equal(a.coins, 1600); assert.ok(!C.giftGive(b, 'acc:glasses', 1).dup); assert.equal(C.giftGive(b, 'acc:glasses', 1).dup, 200);
  assert.ok(C.giftTake(a, 'dec:tank_bowl', 1)); C.giftGive(b, 'dec:tank_bowl', 1); assert.ok(b.decor.owned.includes('tank_bowl'));
  assert.ok(C.giftTake(a, 'box', 1)); const g = C.giftGive(b, 'box', 1, () => 0); assert.equal(g.got[0][0], 'seeds4'); assert.equal(b.inv.seeds4, 1); assert.equal(C.giftGive(b, 'hack', 1), null); });

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
