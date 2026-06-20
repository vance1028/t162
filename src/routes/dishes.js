'use strict';

const express = require('express');
const store = require('../data/store');
const { authRequired, requireRole } = require('../auth');
const { sendData, sendError, parseId } = require('../utils/http');

const router = express.Router();
router.use(authRequired);

router.get('/allergens', async (req, res, next) => {
  try {
    return sendData(res, 200, await store.listAllergens());
  } catch (e) { return next(e); }
});

router.post('/allergens', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { code, name } = req.body || {};
    if (!code || !name) return sendError(res, 400, '编码和名称不能为空');
    return sendData(res, 201, await store.createAllergen({ code, name }));
  } catch (e) { return next(e); }
});

router.get('/tags', async (req, res, next) => {
  try {
    const { category } = req.query;
    return sendData(res, 200, await store.listDishTags({ category }));
  } catch (e) { return next(e); }
});

router.post('/tags', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { code, name, category } = req.body || {};
    if (!code || !name) return sendError(res, 400, '编码和名称不能为空');
    return sendData(res, 201, await store.createDishTag({ code, name, category }));
  } catch (e) { return next(e); }
});

router.get('/', async (req, res, next) => {
  try {
    const { status, keyword, isSeasonal } = req.query;
    const f = { status, keyword };
    if (isSeasonal !== undefined) f.isSeasonal = isSeasonal === 'true' || isSeasonal === '1';
    return sendData(res, 200, await store.listDishes(f));
  } catch (e) { return next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const d = await store.getDishById(id);
    if (!d) return sendError(res, 404, '菜品不存在');
    return sendData(res, 200, d);
  } catch (e) { return next(e); }
});

router.post('/', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const { code, name } = req.body || {};
    if (!code || !name) return sendError(res, 400, '编码和名称不能为空');
    if (await store.getDishByCode(code)) return sendError(res, 409, '菜品编码已存在');
    return sendData(res, 201, await store.createDish(req.body));
  } catch (e) { return next(e); }
});

router.put('/:id', requireRole('ADMIN', 'OPERATOR'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getDishById(id))) return sendError(res, 404, '菜品不存在');
    return sendData(res, 200, await store.updateDish(id, req.body || {}));
  } catch (e) { return next(e); }
});

router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!(await store.getDishById(id))) return sendError(res, 404, '菜品不存在');
    await store.deleteDish(id);
    return sendData(res, 200, { id });
  } catch (e) { return next(e); }
});

module.exports = router;
