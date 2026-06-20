'use strict';

const express = require('express');
const store = require('../data/store');
const { authRequired, requireRole } = require('../auth');
const { sendData, sendError, parseId } = require('../utils/http');

const router = express.Router();
router.use(authRequired);

router.get('/', async (req, res, next) => {
  try {
    const { canteenId, subsidyLevel, status, keyword, withDiet } = req.query;
    const f = { subsidyLevel, status, keyword };
    if (canteenId !== undefined) f.canteenId = Number(canteenId);
    const elders = await store.listElders(f);
    if (withDiet === 'true' || withDiet === '1') {
      for (const e of elders) {
        e.allergens = await store.getElderAllergens(e.id);
        e.restrictedTags = await store.getElderRestrictedTags(e.id);
        e.conditions = await store.getElderConditions(e.id);
      }
    }
    return sendData(res, 200, elders);
  } catch (e) { return next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const { withDiet } = req.query;
    const el = (withDiet === 'true' || withDiet === '1')
      ? await store.getElderWithDiet(id)
      : await store.getElderById(id);
    if (!el) return sendError(res, 404, '长者档案不存在');
    return sendData(res, 200, el);
  } catch (e) { return next(e); }
});

router.post('/', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { code, name } = req.body || {};
    if (!code || !name) return sendError(res, 400, '编号和姓名不能为空');
    if (await store.getElderByCode(code)) return sendError(res, 409, '长者编号已存在');
    if (req.body.canteenId !== undefined && req.body.canteenId !== null && !(await store.getCanteenById(Number(req.body.canteenId)))) {
      return sendError(res, 400, '所属助餐点不存在');
    }
    return sendData(res, 201, await store.createElder(req.body));
  } catch (e) { return next(e); }
});

router.put('/:id', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getElderById(id))) return sendError(res, 404, '长者档案不存在');
    return sendData(res, 200, await store.updateElder(id, req.body || {}));
  } catch (e) { return next(e); }
});

router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getElderById(id))) return sendError(res, 404, '长者档案不存在');
    await store.deleteElder(id);
    return sendData(res, 200, { id });
  } catch (e) { return next(e); }
});

router.get('/:id/diet', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const el = await store.getElderWithDiet(id);
    if (!el) return sendError(res, 404, '长者档案不存在');
    return sendData(res, 200, {
      allergens: el.allergens,
      restrictedTags: el.restrictedTags,
      conditions: el.conditions,
    });
  } catch (e) { return next(e); }
});

router.put('/:id/diet/allergens', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getElderById(id))) return sendError(res, 404, '长者档案不存在');
    const { allergenIds } = req.body || [];
    return sendData(res, 200, await store.setElderAllergens(id, allergenIds));
  } catch (e) { return next(e); }
});

router.put('/:id/diet/restricted-tags', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getElderById(id))) return sendError(res, 404, '长者档案不存在');
    const { tagIds } = req.body || [];
    return sendData(res, 200, await store.setElderRestrictedTags(id, tagIds));
  } catch (e) { return next(e); }
});

router.put('/:id/diet/conditions', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getElderById(id))) return sendError(res, 404, '长者档案不存在');
    const { conditionIds } = req.body || [];
    return sendData(res, 200, await store.setElderConditions(id, conditionIds));
  } catch (e) { return next(e); }
});

module.exports = router;
