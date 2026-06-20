'use strict';

const express = require('express');
const store = require('../data/store');
const { authRequired, requireRole } = require('../auth');
const { sendData, sendError, parseId } = require('../utils/http');
const { generateWeeklyMenu, SCHEDULING_STRATEGIES } = require('../utils/menu-scheduler');

const router = express.Router();
router.use(authRequired);

router.get('/', async (req, res, next) => {
  try {
    const { canteenId, status } = req.query;
    const f = { status };
    if (canteenId !== undefined) f.canteenId = Number(canteenId);
    return sendData(res, 200, await store.listWeeklyMenus(f));
  } catch (e) { return next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const m = await store.getWeeklyMenuById(id);
    if (!m) return sendError(res, 404, '周菜单不存在');
    return sendData(res, 200, m);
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

router.post('/generate', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { canteenId, weekStart, budgetCents, strategy, constraints } = req.body || {};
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
      allowPartial: true,
    });

    if (!result.success) {
      return sendData(res, 200, result, { generated: false });
    }

    const userId = req.user ? req.user.id : null;
    const saved = await store.createWeeklyMenu({
      ...result.menu,
      generatedBy: userId,
      status: 'DRAFT',
    });

    return sendData(res, 201, {
      menu: saved,
      evaluation: result.evaluation,
      blockingIssues: result.blockingIssues,
      strategy: result.strategy,
    });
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

router.get('/strategies', async (req, res, next) => {
  try {
    return sendData(res, 200, {
      strategies: Object.values(SCHEDULING_STRATEGIES),
    });
  } catch (e) { return next(e); }
});

module.exports = router;
