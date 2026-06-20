'use strict';

const express = require('express');
const store = require('../data/store');
const { authRequired, requireRole } = require('../auth');
const { sendData, sendError, parseId } = require('../utils/http');
const { generateWeeklyMenu, SCHEDULING_STRATEGIES } = require('../utils/menu-scheduler');

const router = express.Router();
router.use(authRequired);

/** 静态路由必须放在 /:id 之前，避免被动态参数抢占。 */
router.get('/strategies', async (req, res, next) => {
  try {
    return sendData(res, 200, {
      strategies: Object.values(SCHEDULING_STRATEGIES),
    });
  } catch (e) { return next(e); }
});

router.get('/', async (req, res, next) => {
  try {
    const { canteenId, status } = req.query;
    const f = { status };
    if (canteenId !== undefined) f.canteenId = Number(canteenId);
    return sendData(res, 200, await store.listWeeklyMenus(f));
  } catch (e) { return next(e); }
});

router.post('/', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { canteenId, weekStart } = req.body || {};
    if (canteenId === undefined || !weekStart) return sendError(res, 400, '助餐点和开始日期不能为空');
    if (!(await store.getCanteenById(Number(canteenId)))) return sendError(res, 400, '助餐点不存在');
    return sendData(res, 201, await store.createWeeklyMenu(req.body));
  } catch (e) { return next(e); }
});

/** POST /api/menus/generate —— 智能编排周菜单。 */
router.post('/generate', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { canteenId, weekStart, budgetCents, strategy, constraints, strict = true } = req.body || {};
    if (canteenId === undefined || !weekStart) return sendError(res, 400, '助餐点和开始日期不能为空');
    if (!(await store.getCanteenById(Number(canteenId)))) return sendError(res, 400, '助餐点不存在');

    const availableDishes = await store.listDishes({ status: 'ACTIVE' });

    const result = generateWeeklyMenu({
      canteenId: Number(canteenId),
      weekStart,
      budgetCents: Number(budgetCents) || 0,
      availableDishes,
      strategy: strategy || SCHEDULING_STRATEGIES.GREEDY,
      constraints: constraints || {},
      allowPartial: !strict,
    });

    const CORE_HARD_BLOCK_TYPES = ['no_available_dishes', 'no_dishes', 'budget'];
    const CHRONIC_HARD_TYPES = ['lowSodiumRatio', 'lowSugarRatio'];
    const HARD_BLOCK_TYPES = strict
      ? [...CORE_HARD_BLOCK_TYPES, ...CHRONIC_HARD_TYPES]
      : CORE_HARD_BLOCK_TYPES;
    const NUTRITION_BLOCK_TYPE = 'nutrition';
    const hasHardBlocks = result.blockingIssues.some(b => HARD_BLOCK_TYPES.includes(b.type));
    const hasNutritionIssues = result.blockingIssues.some(b => b.type === NUTRITION_BLOCK_TYPE);
    const shouldPersist = result.success
      && !hasHardBlocks
      && (!strict || !hasNutritionIssues);

    if (!shouldPersist) {
      const hardIssues = result.blockingIssues.filter(b =>
        HARD_BLOCK_TYPES.includes(b.type) || (strict && b.type === NUTRITION_BLOCK_TYPE));
      const reasons = [];
      if (hasHardBlocks) {
        reasons.push(...result.blockingIssues.filter(b => HARD_BLOCK_TYPES.includes(b.type)).slice(0, 2).map(b => b.detail));
      }
      if (strict && hasNutritionIssues) {
        const nutritionByDay = {};
        result.blockingIssues.filter(b => b.type === NUTRITION_BLOCK_TYPE).forEach(b => {
          const d = b.day || '未知日期';
          if (!nutritionByDay[d]) nutritionByDay[d] = [];
          nutritionByDay[d].push(b.detail);
        });
        const firstDay = Object.keys(nutritionByDay)[0];
        if (firstDay) {
          reasons.push(`${firstDay} 营养不均衡：${nutritionByDay[firstDay].slice(0, 2).join('；')}`);
        }
        const extraDays = Object.keys(nutritionByDay).length - 1;
        if (extraDays > 0) reasons.push(`另有 ${extraDays} 天存在营养违规`);
      }
      return sendData(res, 200, {
        generated: false,
        success: false,
        blockingIssues: result.blockingIssues,
        evaluation: result.evaluation,
        strategy: result.strategy,
        hardIssues,
        reason: reasons.length > 0
          ? `无法生成满足${strict ? '严格' : ''}约束的菜单：${reasons.join('；')}`
          : undefined,
      });
    }

    const userId = req.user ? req.user.id : null;
    const saved = await store.createWeeklyMenu({
      ...result.menu,
      generatedBy: userId,
      status: 'DRAFT',
    });

    return sendData(res, 201, {
      generated: true,
      success: true,
      menu: saved,
      evaluation: result.evaluation,
      blockingIssues: result.blockingIssues,
      strategy: result.strategy,
    });
  } catch (e) { return next(e); }
});

/** 以上为静态路由，以下为含 :id 的动态路由。 */

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const m = await store.getWeeklyMenuById(id);
    if (!m) return sendError(res, 404, '周菜单不存在');
    return sendData(res, 200, m);
  } catch (e) { return next(e); }
});

router.put('/:id', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getWeeklyMenuById(id))) return sendError(res, 404, '周菜单不存在');
    return sendData(res, 200, await store.updateWeeklyMenu(id, req.body || {}));
  } catch (e) { return next(e); }
});

router.post('/:id/publish', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getWeeklyMenuById(id))) return sendError(res, 404, '周菜单不存在');
    return sendData(res, 200, await store.publishWeeklyMenu(id));
  } catch (e) { return next(e); }
});

router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getWeeklyMenuById(id))) return sendError(res, 404, '周菜单不存在');
    await store.deleteWeeklyMenu(id);
    return sendData(res, 200, { id });
  } catch (e) { return next(e); }
});

module.exports = router;
