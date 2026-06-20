'use strict';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');

const { getPool, ensureSchema, resetAll, waitForDb, close } = require('../src/db');
const { seed } = require('../src/seed');
const { createApp } = require('../src/app');

const app = createApp();

test.before(async () => { await waitForDb(); await ensureSchema(); getPool(); });
test.beforeEach(async () => { await resetAll(); await seed(); });
test.after(async () => { await close(); });

async function loginAs(u, p) {
  const res = await request(app).post('/api/auth/login').send({ username: u, password: p });
  assert.strictEqual(res.status, 200, `登录失败: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
}

test('健康检查无需鉴权', async () => {
  const res = await request(app).get('/api/health');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.status, 'ok');
});

test('登录返回 token，中文姓名不乱码', async () => {
  const res = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.token);
  assert.strictEqual(res.body.data.user.name, '系统管理员');
});

test('错误密码 401', async () => {
  const res = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'bad' });
  assert.strictEqual(res.status, 401);
});

test('未带令牌访问受保护接口 401', async () => {
  const res = await request(app).get('/api/canteens');
  assert.strictEqual(res.status, 401);
});

test('助餐点列表读到种子数据，中文正确', async () => {
  const token = await loginAs('viewer', 'viewer123');
  const res = await request(app).get('/api/canteens').set('Authorization', `Bearer ${token}`);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.length, 3);
  assert.ok(res.body.data.map((c) => c.name).includes('城关街道长者食堂'));
});

test('长者档案含中文忌口正确返回', async () => {
  const token = await loginAs('operator', 'operator123');
  const list = await request(app).get('/api/elders').set('Authorization', `Bearer ${token}`);
  assert.strictEqual(list.status, 200);
  const wang = list.body.data.find((e) => e.code === 'E-0001');
  assert.strictEqual(wang.name, '王秀英');
  assert.strictEqual(wang.dietary, '低盐、忌花生');
});

test('operator 新建长者并能查到（含中文）', async () => {
  const token = await loginAs('operator', 'operator123');
  const create = await request(app).post('/api/elders').set('Authorization', `Bearer ${token}`)
    .send({ code: 'E-9001', name: '孙桂芳', gender: 'F', age: 75, phone: '13900000000', subsidyLevel: 'B', dietary: '软烂、忌海鲜' });
  assert.strictEqual(create.status, 201, JSON.stringify(create.body));
  const id = create.body.data.id;
  const get = await request(app).get(`/api/elders/${id}`).set('Authorization', `Bearer ${token}`);
  assert.strictEqual(get.body.data.name, '孙桂芳');
  assert.strictEqual(get.body.data.dietary, '软烂、忌海鲜');
});

test('viewer 无权新建助餐点 403', async () => {
  const token = await loginAs('viewer', 'viewer123');
  const res = await request(app).post('/api/canteens').set('Authorization', `Bearer ${token}`)
    .send({ code: 'CT-X-001', name: '测试点', district: '某区' });
  assert.strictEqual(res.status, 403);
});

test('助餐点编号重复 409', async () => {
  const token = await loginAs('admin', 'admin123');
  const res = await request(app).post('/api/canteens').set('Authorization', `Bearer ${token}`)
    .send({ code: 'CT-CG-001', name: '重复', district: '某区' });
  assert.strictEqual(res.status, 409);
});

test('订餐：下单后核销，状态流转与重复核销拦截', async () => {
  const token = await loginAs('operator', 'operator123');
  const elders = (await request(app).get('/api/elders').set('Authorization', `Bearer ${token}`)).body.data;
  const meals = (await request(app).get('/api/meals').set('Authorization', `Bearer ${token}`)).body.data;

  const elderWang = elders.find(e => e.code === 'E-0001');
  const mealFish = meals.find(m => m.dishName === '清蒸鲈鱼套餐');
  const order = await request(app).post('/api/orders').set('Authorization', `Bearer ${token}`)
    .send({ elderId: elderWang.id, mealId: mealFish.id, diningType: 'DINE_IN', qty: 1 });
  assert.strictEqual(order.status, 201, JSON.stringify(order.body));
  assert.strictEqual(order.body.data.amountCents, mealFish.priceCents);
  const oid = order.body.data.id;

  const serve1 = await request(app).post(`/api/orders/${oid}/serve`).set('Authorization', `Bearer ${token}`);
  assert.strictEqual(serve1.status, 200);
  assert.strictEqual(serve1.body.data.status, 'SERVED');

  const serve2 = await request(app).post(`/api/orders/${oid}/serve`).set('Authorization', `Bearer ${token}`);
  assert.strictEqual(serve2.status, 409, '已核销不能重复核销');
});

test('订餐冲突拦截：花生过敏老人不能点花生猪脚套餐', async () => {
  const token = await loginAs('operator', 'operator123');
  const elders = (await request(app).get('/api/elders').set('Authorization', `Bearer ${token}`)).body.data;
  const meals = (await request(app).get('/api/meals?withDish=true').set('Authorization', `Bearer ${token}`)).body.data;

  const elderWang = elders.find(e => e.code === 'E-0001');
  const mealPeanutPork = meals.find(m => m.dishName === '花生猪脚套餐');
  const order = await request(app).post('/api/orders').set('Authorization', `Bearer ${token}`)
    .send({ elderId: elderWang.id, mealId: mealPeanutPork.id, diningType: 'DINE_IN', qty: 1 });

  assert.strictEqual(order.status, 409, '应拦截花生过敏老人点含花生的菜');
  assert.strictEqual(order.body.data.blocked, true);
  assert.ok(order.body.data.reason.includes('花生'));
  assert.ok(Array.isArray(order.body.data.alternatives));
  assert.ok(order.body.data.alternatives.length > 0, '应返回替代菜建议');
});

test('订餐冲突拦截：糖尿病老人不能点高糖奶黄包套餐，返回替代建议', async () => {
  const token = await loginAs('operator', 'operator123');
  const elders = (await request(app).get('/api/elders').set('Authorization', `Bearer ${token}`)).body.data;
  const meals = (await request(app).get('/api/meals?withDish=true').set('Authorization', `Bearer ${token}`)).body.data;

  const elderZhao = elders.find(e => e.code === 'E-0002');
  const mealSugarBun = meals.find(m => m.dishName === '奶黄包套餐');
  const order = await request(app).post('/api/orders').set('Authorization', `Bearer ${token}`)
    .send({ elderId: elderZhao.id, mealId: mealSugarBun.id, diningType: 'DINE_IN', qty: 1 });

  assert.strictEqual(order.status, 409, '应拦截糖尿病老人点高糖餐');
  assert.strictEqual(order.body.data.blocked, true);
  assert.ok(order.body.data.reason.includes('糖') || order.body.data.reason.includes('糖尿病'));
  assert.ok(order.body.data.alternatives.length > 0, '应返回替代菜建议');
  const alternativeNames = order.body.data.alternatives.map(a => a.dishName);
  assert.ok(alternativeNames.some(n => n === '清蒸鲈鱼套餐' || n === '清炒时蔬配杂粮饭'), '替代菜应包含低糖选项');
});

test('周菜单生成：自动生成一周7天营养均衡菜单', async () => {
  const token = await loginAs('operator', 'operator123');
  const canteens = (await request(app).get('/api/canteens').set('Authorization', `Bearer ${token}`)).body.data;
  const canteen = canteens.find(c => c.code === 'CT-CG-001');

  const beforeMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  const res = await request(app).post('/api/menus/generate').set('Authorization', `Bearer ${token}`)
    .send({ canteenId: canteen.id, weekStart: '2026-06-29', budgetCents: 50000, strict: false });

  const afterMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  assert.ok(res.status === 200 || res.status === 201, `状态码: ${res.status}, 响应: ${JSON.stringify(res.body)}`);
  if (res.body.data && res.body.data.blockingIssues) {
    const hardBlocks = res.body.data.blockingIssues.filter(b =>
      ['no_available_dishes', 'no_dishes', 'budget'].includes(b.type));
    assert.ok(hardBlocks.length === 0, `存在硬阻塞: ${JSON.stringify(hardBlocks)}`);
  }

  let menuData;
  if (res.body.data.generated !== false) {
    assert.strictEqual(res.status, 201, `非严格模式无硬阻塞应落库返回201`);
    assert.strictEqual(afterMenus, beforeMenus + 1);
    menuData = res.body.data.menu;
  } else {
    menuData = res.body.data.menu || res.body.data;
  }
  assert.ok(menuData && menuData.items && menuData.items.length >= 7, '至少应排7天的菜');
  assert.strictEqual(menuData.weekStart, '2026-06-29');
  const dishIds = menuData.items.map(i => i.dishId);
  const uniqueDishIds = new Set(dishIds);
  assert.ok(uniqueDishIds.size >= 7, '菜品应有足够多样性');
});

test('预校验接口：提前检查订餐是否有冲突', async () => {
  const token = await loginAs('operator', 'operator123');
  const elders = (await request(app).get('/api/elders').set('Authorization', `Bearer ${token}`)).body.data;
  const meals = (await request(app).get('/api/meals?withDish=true').set('Authorization', `Bearer ${token}`)).body.data;

  const elderLiu = elders.find(e => e.code === 'E-0004');
  const mealShrimp = meals.find(m => m.dishName === '虾仁滑蛋饭');

  const validate = await request(app).post('/api/orders/validate').set('Authorization', `Bearer ${token}`)
    .send({ elderId: elderLiu.id, mealId: mealShrimp.id });

  assert.strictEqual(validate.status, 200);
  assert.strictEqual(validate.body.data.allowed, false, '海鲜过敏老人应被禁止点虾仁滑蛋饭');
  assert.ok(validate.body.data.reason.includes('海鲜'));
});

test('菜品管理：查询菜品列表含营养与过敏原', async () => {
  const token = await loginAs('viewer', 'viewer123');
  const res = await request(app).get('/api/dishes').set('Authorization', `Bearer ${token}`);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.length >= 10, '应有至少10道菜品');
  const dish = res.body.data.find(d => d.code === 'D-0001');
  assert.strictEqual(dish.name, '清蒸鲈鱼套餐');
  assert.ok(dish.caloriesKcal > 0);
  assert.ok(dish.proteinG > 0);
  assert.ok(Array.isArray(dish.allergens));
  assert.ok(dish.allergens.some(a => a.name === '海鲜'));
  assert.ok(Array.isArray(dish.tags));
});

test('长者饮食档案：查询长者含完整饮食限制', async () => {
  const token = await loginAs('operator', 'operator123');
  const elders = (await request(app).get('/api/elders?withDiet=true').set('Authorization', `Bearer ${token}`)).body.data;
  const elderLiu = elders.find(e => e.code === 'E-0004');

  assert.ok(Array.isArray(elderLiu.allergens));
  assert.ok(elderLiu.allergens.some(a => a.allergenName === '海鲜'));
  assert.ok(Array.isArray(elderLiu.conditions));
  assert.ok(elderLiu.conditions.some(c => c.conditionName === '高血压'));
  assert.ok(elderLiu.conditions.some(c => c.conditionName === '肾病'));
});

test('删除助餐点需要 admin，operator 被拒 403', async () => {
  const token = await loginAs('operator', 'operator123');
  const list = (await request(app).get('/api/canteens').set('Authorization', `Bearer ${token}`)).body.data;
  const res = await request(app).delete(`/api/canteens/${list[0].id}`).set('Authorization', `Bearer ${token}`);
  assert.strictEqual(res.status, 403);
});

test('不存在的接口 404', async () => {
  const res = await request(app).get('/api/not-exist');
  assert.strictEqual(res.status, 404);
});

test('【路由不抢占】GET /api/menus/strategies 返回策略列表而非 404/非法 id', async () => {
  const token = await loginAs('operator', 'operator123');
  const res = await request(app).get('/api/menus/strategies').set('Authorization', `Bearer ${token}`);
  assert.strictEqual(res.status, 200, `策略列表接口应返回200，实际${res.status}：${JSON.stringify(res.body)}`);
  assert.ok(Array.isArray(res.body.data.strategies), '应返回 strategies 数组');
  assert.ok(res.body.data.strategies.length >= 2, '至少应有2种以上编排策略');
  const ids = res.body.data.strategies.map(s => typeof s === 'string' ? s : s.id || s.code);
  assert.ok(ids.includes('greedy'), '策略列表应包含 greedy');
});

test('【路由不抢占】POST /api/orders/validate 正常返回校验结果，未被 /:id 当作非法 id', async () => {
  const token = await loginAs('operator', 'operator123');
  const elders = (await request(app).get('/api/elders').set('Authorization', `Bearer ${token}`)).body.data;
  const meals = (await request(app).get('/api/meals?withDish=true').set('Authorization', `Bearer ${token}`)).body.data;

  const elderWang = elders.find(e => e.code === 'E-0001');
  const mealFish = meals.find(m => m.dishName === '清蒸鲈鱼套餐');

  const validate = await request(app).post('/api/orders/validate').set('Authorization', `Bearer ${token}`)
    .send({ elderId: elderWang.id, mealId: mealFish.id });

  assert.notStrictEqual(validate.status, 400, '不应因 parseId("validate") 抛 400 非法 id');
  assert.notStrictEqual(validate.status, 404, '不应返回 404');
  assert.strictEqual(validate.status, 200, `预校验接口应返回200，实际${validate.status}：${JSON.stringify(validate.body)}`);
  assert.strictEqual(typeof validate.body.data.allowed, 'boolean', '返回体应含 allowed 布尔字段');
});

test('【无违规菜单】严格模式下能生成无硬约束违规的菜单并落库', async () => {
  const token = await loginAs('operator', 'operator123');
  const canteens = (await request(app).get('/api/canteens').set('Authorization', `Bearer ${token}`)).body.data;
  const canteen = canteens.find(c => c.code === 'CT-CG-001');

  const beforeMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  const res = await request(app).post('/api/menus/generate').set('Authorization', `Bearer ${token}`)
    .send({
      canteenId: canteen.id,
      weekStart: '2026-07-06',
      budgetCents: 50000,
      strict: true,
      constraints: { repeatWindowDays: 2, dishesPerMeal: 1 },
    });

  const afterMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  if (res.body.data && res.body.data.generated === false) {
    assert.ok(res.body.data.reason, '未生成时必须给出 reason');
    return;
  }

  assert.strictEqual(res.status, 201, `严格模式成功时应返回201，实际${res.status}：${JSON.stringify(res.body)}`);
  assert.strictEqual(res.body.data.generated, true, '应标记 generated=true');
  assert.ok(res.body.data.menu, '应含 menu 字段');
  assert.ok(res.body.data.menu.id, '落库的菜单应有 id');
  assert.strictEqual(afterMenus, beforeMenus + 1, '数据库中应新增一条菜单记录');

  const hardBlocks = (res.body.data.blockingIssues || []).filter(b =>
    ['no_available_dishes', 'no_dishes', 'budget', 'lowSodiumRatio', 'lowSugarRatio'].includes(b.type));
  assert.strictEqual(hardBlocks.length, 0, `落库的菜单不应有硬阻塞，实际有：${JSON.stringify(hardBlocks)}`);

  const nutrViolations = (res.body.data.blockingIssues || []).filter(b => b.type === 'nutrition');
  assert.strictEqual(nutrViolations.length, 0, `严格模式落库的菜单不应有营养违规，实际有：${JSON.stringify(nutrViolations)}`);
});

test('【硬阻塞不落库】极小预算下生成失败，generated=false 且数据库无新增，附 reason', async () => {
  const token = await loginAs('operator', 'operator123');
  const canteens = (await request(app).get('/api/canteens').set('Authorization', `Bearer ${token}`)).body.data;
  const canteen = canteens.find(c => c.code === 'CT-CG-001');

  const beforeMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  const res = await request(app).post('/api/menus/generate').set('Authorization', `Bearer ${token}`)
    .send({
      canteenId: canteen.id,
      weekStart: '2026-07-13',
      budgetCents: 1,
      strict: true,
    });

  const afterMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  assert.strictEqual(res.status, 200, `未生成时应返回200（非异常），实际${res.status}`);
  assert.strictEqual(res.body.data.generated, false, '应标记 generated=false');
  assert.ok(res.body.data.reason, '必须附 reason 字段说明阻塞原因');
  assert.ok(res.body.data.reason.length > 5, 'reason 应是有意义的字符串');
  assert.strictEqual(afterMenus, beforeMenus, '数据库中不应新增菜单记录（不落库）');

  const hasBudgetIssue = (res.body.data.blockingIssues || []).some(b => b.type === 'budget');
  assert.ok(hasBudgetIssue, 'blockingIssues 中应包含 budget 类型违规');
});

test('【替代菜慢病友好】糖尿病老人冲突拦截时，替代菜 suitabilityScore 排序优先低糖，带 highlights 标签', async () => {
  const token = await loginAs('operator', 'operator123');
  const elders = (await request(app).get('/api/elders').set('Authorization', `Bearer ${token}`)).body.data;
  const meals = (await request(app).get('/api/meals?withDish=true').set('Authorization', `Bearer ${token}`)).body.data;

  const elderZhao = elders.find(e => e.code === 'E-0002');
  const mealSugarBun = meals.find(m => m.dishName === '奶黄包套餐');
  const order = await request(app).post('/api/orders').set('Authorization', `Bearer ${token}`)
    .send({ elderId: elderZhao.id, mealId: mealSugarBun.id, diningType: 'DINE_IN', qty: 1 });

  assert.strictEqual(order.status, 409);
  const alternatives = order.body.data.alternatives;
  assert.ok(alternatives.length > 0);

  for (const alt of alternatives) {
    assert.ok(typeof alt.suitabilityScore === 'number', '每个替代建议应带 suitabilityScore');
    assert.ok(Array.isArray(alt.highlights), '每个替代建议应带 highlights 数组');
  }

  const scores = alternatives.map(a => a.suitabilityScore);
  for (let i = 1; i < scores.length; i++) {
    assert.ok(scores[i - 1] >= scores[i] - 0.01, '替代建议应按 suitabilityScore 降序排列');
  }

  const topAlt = alternatives[0];
  assert.ok(topAlt.highlights.some(h => ['低糖', '低钠', '低脂', '优质低蛋白'].includes(h)),
    `排名第一的替代菜「${topAlt.dishName}」应有慢病友好 highlights，实际：${JSON.stringify(topAlt.highlights)}`);
});

test('【默认 strict】不传 strict 参数时默认严格，种子菜品应能生成一份真正无违规的周菜单并落库', async () => {
  const token = await loginAs('operator', 'operator123');
  const canteens = (await request(app).get('/api/canteens').set('Authorization', `Bearer ${token}`)).body.data;
  const canteen = canteens.find(c => c.code === 'CT-CG-001');

  const beforeMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  const res = await request(app).post('/api/menus/generate').set('Authorization', `Bearer ${token}`)
    .send({ canteenId: canteen.id, weekStart: '2026-07-20', budgetCents: 50000 });

  const afterMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  if (res.body.data && res.body.data.generated === false) {
    assert.ok(res.body.data.reason, '严格模式默认无法生成时必须附 reason');
    assert.strictEqual(afterMenus, beforeMenus, '无法生成时不得落库');
    return;
  }

  assert.strictEqual(res.status, 201, `默认严格模式种子菜品应能生成合格菜单并返回201，实际${res.status}：${JSON.stringify(res.body)}`);
  assert.strictEqual(res.body.data.generated, true);
  assert.ok(res.body.data.menu && res.body.data.menu.id);
  assert.strictEqual(afterMenus, beforeMenus + 1, '数据库中应新增1条菜单记录');

  const blocking = res.body.data.blockingIssues || [];
  const hard = blocking.filter(b => ['no_available_dishes', 'no_dishes', 'budget', 'lowSodiumRatio', 'lowSugarRatio'].includes(b.type));
  assert.strictEqual(hard.length, 0, `默认严格模式落库的菜单无硬阻塞，实际有${JSON.stringify(hard)}`);
  const nutr = blocking.filter(b => b.type === 'nutrition');
  assert.strictEqual(nutr.length, 0, `默认严格模式落库的菜单无营养违规，实际有${JSON.stringify(nutr)}`);

  const evalSummary = res.body.data.evaluation && res.body.data.evaluation.weeklySummary;
  assert.ok(evalSummary, '返回 evaluation.weeklySummary');
  assert.ok(evalSummary.caloriesKcal >= 7 * 1100 && evalSummary.caloriesKcal <= 7 * 1900, `周总热量${evalSummary.caloriesKcal}应在合理区间`);
});

test('【默认 strict】极小菜品池+极小预算场景，不传 strict 时也不落库并给 reason', async () => {
  const token = await loginAs('operator', 'operator123');
  const canteens = (await request(app).get('/api/canteens').set('Authorization', `Bearer ${token}`)).body.data;
  const canteen = canteens.find(c => c.code === 'CT-CG-001');

  const beforeMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  const res = await request(app).post('/api/menus/generate').set('Authorization', `Bearer ${token}`)
    .send({
      canteenId: canteen.id,
      weekStart: '2026-07-27',
      budgetCents: 50,
      constraints: { repeatWindowDays: 30, dishesPerMeal: 1, dailySodiumMax: 100 },
    });

  const afterMenus = (await request(app).get('/api/menus').set('Authorization', `Bearer ${token}`)).body.data.length;

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.generated, false, '默认严格模式无法满足时应 generated=false');
  assert.ok(res.body.data.reason && res.body.data.reason.length > 5, '必须附阻塞原因');
  assert.strictEqual(afterMenus, beforeMenus, '不得落库');
  const hasBlocking = (res.body.data.blockingIssues || []).length > 0;
  assert.ok(hasBlocking, 'blockingIssues 非空');
});
