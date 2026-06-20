'use strict';

const express = require('express');
const store = require('../data/store');
const { authRequired, requireRole } = require('../auth');
const { sendData, sendError, parseId } = require('../utils/http');
const { validateOrder } = require('../utils/dietary-validator');

const router = express.Router();
router.use(authRequired);

router.get('/', async (req, res, next) => {
  try {
    const { elderId, mealId, status } = req.query;
    const f = { status };
    if (elderId !== undefined) f.elderId = Number(elderId);
    if (mealId !== undefined) f.mealId = Number(mealId);
    return sendData(res, 200, await store.listOrders(f));
  } catch (e) { return next(e); }
});

/** POST /api/orders —— 长者订餐（含饮食冲突校验与替代建议）。 */
router.post('/', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { elderId, mealId, diningType = 'DINE_IN', qty = 1, ignoreWarning = false } = req.body || {};
    if (elderId === undefined || mealId === undefined) return sendError(res, 400, '长者和餐次不能为空');
    const elder = await store.getElderWithDiet(Number(elderId));
    if (!elder) return sendError(res, 400, '长者不存在');
    const meal = await store.getMealWithDish(Number(mealId));
    if (!meal) return sendError(res, 400, '餐次不存在');
    if (meal.status !== 'PUBLISHED') return sendError(res, 409, '该餐次未开放订餐');

    const allMealsOfType = await store.listMealsWithDish({
      canteenId: meal.canteenId,
      serveDate: meal.serveDate,
      mealType: meal.mealType,
      status: 'PUBLISHED',
    });

    const validation = validateOrder({ elder, meal, allMealsOfType });

    if (!validation.allowed) {
      return sendData(res, 409, {
        blocked: true,
        reason: validation.reason,
        conflicts: validation.validation.conflicts,
        alternatives: validation.alternatives?.suggestions || [],
        allValidAlternatives: validation.alternatives?.allValid?.length || 0,
      });
    }

    if (validation.validation.hasConflict && !ignoreWarning) {
      return sendData(res, 200, {
        warning: true,
        reason: validation.reason,
        conflicts: validation.validation.conflicts,
        alternatives: validation.alternatives?.suggestions || [],
        message: '存在饮食冲突警告，如需强制下单请传入 ignoreWarning=true',
      });
    }

    const amount = meal.priceCents * (Number(qty) || 1);
    const order = await store.createOrder({
      elderId: Number(elderId), mealId: Number(mealId), diningType, qty: Number(qty) || 1,
      amountCents: amount, subsidyCents: 0, payCents: amount, status: 'RESERVED',
    });
    return sendData(res, 201, order, {
      warnings: validation.validation.warnings || [],
    });
  } catch (e) { return next(e); }
});

/** POST /api/orders/validate —— 预校验订餐是否有冲突（不实际下单）。静态路由需在 /:id 之前。 */
router.post('/validate', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { elderId, mealId } = req.body || {};
    if (elderId === undefined || mealId === undefined) return sendError(res, 400, '长者和餐次不能为空');
    const elder = await store.getElderWithDiet(Number(elderId));
    if (!elder) return sendError(res, 400, '长者不存在');
    const meal = await store.getMealWithDish(Number(mealId));
    if (!meal) return sendError(res, 400, '餐次不存在');

    const allMealsOfType = await store.listMealsWithDish({
      canteenId: meal.canteenId,
      serveDate: meal.serveDate,
      mealType: meal.mealType,
      status: 'PUBLISHED',
    });

    const result = validateOrder({ elder, meal, allMealsOfType });
    return sendData(res, 200, result);
  } catch (e) { return next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const o = await store.getOrderById(id);
    if (!o) return sendError(res, 404, '订餐记录不存在');
    return sendData(res, 200, o);
  } catch (e) { return next(e); }
});

/** POST /api/orders/:id/serve —— 核销（取餐/送达）。 */
router.post('/:id/serve', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const o = await store.getOrderById(id);
    if (!o) return sendError(res, 404, '订餐记录不存在');
    if (o.status !== 'RESERVED') return sendError(res, 409, '该订餐已核销或已取消');
    return sendData(res, 200, await store.updateOrder(id, { status: 'SERVED' }));
  } catch (e) { return next(e); }
});

/** POST /api/orders/:id/cancel —— 取消订餐。 */
router.post('/:id/cancel', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const o = await store.getOrderById(id);
    if (!o) return sendError(res, 404, '订餐记录不存在');
    if (o.status === 'SERVED') return sendError(res, 409, '已核销的订餐不能取消');
    return sendData(res, 200, await store.updateOrder(id, { status: 'CANCELLED' }));
  } catch (e) { return next(e); }
});

module.exports = router;
