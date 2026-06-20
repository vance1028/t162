'use strict';

const express = require('express');
const store = require('../data/store');
const { authRequired, requireRole } = require('../auth');
const { sendData, sendError, parseId } = require('../utils/http');
const { validateDishForElder } = require('../utils/dietary-validator');

const router = express.Router();
router.use(authRequired);

router.get('/conditions', async (req, res, next) => {
  try {
    return sendData(res, 200, await store.listChronicConditions());
  } catch (e) { return next(e); }
});

router.post('/conditions', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { code, name } = req.body || {};
    if (!code || !name) return sendError(res, 400, '编码和名称不能为空');
    return sendData(res, 201, await store.createChronicCondition({ code, name }));
  } catch (e) { return next(e); }
});

router.get('/condition-limits', async (req, res, next) => {
  try {
    const { conditionId } = req.query;
    const cid = conditionId !== undefined ? Number(conditionId) : undefined;
    return sendData(res, 200, await store.listConditionLimits(cid));
  } catch (e) { return next(e); }
});

router.post('/condition-limits', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { conditionId, nutrient, thresholdValue, unit } = req.body || {};
    if (conditionId === undefined || !nutrient || thresholdValue === undefined || !unit) {
      return sendError(res, 400, '慢病、营养素、阈值、单位不能为空');
    }
    return sendData(res, 201, await store.createConditionLimit(req.body));
  } catch (e) { return next(e); }
});

router.get('/elders/:elderId', async (req, res, next) => {
  try {
    const elderId = parseId(req.params.elderId);
    const elder = await store.getElderWithDiet(elderId);
    if (!elder) return sendError(res, 404, '长者不存在');
    return sendData(res, 200, elder);
  } catch (e) { return next(e); }
});

router.put('/elders/:elderId/allergens', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const elderId = parseId(req.params.elderId);
    if (!(await store.getElderById(elderId))) return sendError(res, 404, '长者不存在');
    const { allergenIds } = req.body || [];
    return sendData(res, 200, await store.setElderAllergens(elderId, allergenIds));
  } catch (e) { return next(e); }
});

router.put('/elders/:elderId/restricted-tags', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const elderId = parseId(req.params.elderId);
    if (!(await store.getElderById(elderId))) return sendError(res, 404, '长者不存在');
    const { tagIds } = req.body || [];
    return sendData(res, 200, await store.setElderRestrictedTags(elderId, tagIds));
  } catch (e) { return next(e); }
});

router.put('/elders/:elderId/conditions', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const elderId = parseId(req.params.elderId);
    if (!(await store.getElderById(elderId))) return sendError(res, 404, '长者不存在');
    const { conditionIds } = req.body || [];
    return sendData(res, 200, await store.setElderConditions(elderId, conditionIds));
  } catch (e) { return next(e); }
});

router.post('/validate', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { elderId, dishId, mealId } = req.body || {};
    if (elderId === undefined) return sendError(res, 400, '长者ID不能为空');
    const elder = await store.getElderWithDiet(Number(elderId));
    if (!elder) return sendError(res, 400, '长者不存在');
    let dish;
    if (dishId !== undefined) {
      dish = await store.getDishById(Number(dishId));
    } else if (mealId !== undefined) {
      const meal = await store.getMealWithDish(Number(mealId));
      if (!meal) return sendError(res, 400, '餐次不存在');
      dish = meal.dish;
      if (!dish) return sendError(res, 400, '餐次未关联菜品');
    } else {
      return sendError(res, 400, '菜品ID或餐次ID不能为空');
    }
    if (!dish) return sendError(res, 400, '菜品不存在');
    const result = validateDishForElder({ dish, elder });
    return sendData(res, 200, result);
  } catch (e) { return next(e); }
});

module.exports = router;
