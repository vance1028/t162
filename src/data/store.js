'use strict';

const { getPool } = require('../db');
const { hashPassword } = require('../utils/password');

/** 数据仓储层：SQL 集中此处，路由层只调用这些 async 方法，对外返回 camelCase。 */

/* ----------------------------- 映射 ----------------------------- */
function formatDate(d) {
  if (d === null || d === undefined) return d;
  if (d instanceof Date) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  if (typeof d === 'string') return d.split('T')[0];
  return d;
}
function mapUser(r) {
  if (!r) return null;
  return { id: r.id, username: r.username, name: r.name, role: r.role, status: r.status, createdAt: r.created_at };
}
function mapUserWithHash(r) { return r ? { ...mapUser(r), passwordHash: r.password_hash } : null; }
function mapCanteen(r) {
  if (!r) return null;
  return { id: r.id, code: r.code, name: r.name, district: r.district, address: r.address, capacity: r.capacity, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at };
}
function mapElder(r) {
  if (!r) return null;
  return { id: r.id, code: r.code, name: r.name, gender: r.gender, age: r.age, phone: r.phone, subsidyLevel: r.subsidy_level, dietary: r.dietary, canteenId: r.canteen_id, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at };
}
function mapMeal(r) {
  if (!r) return null;
  return { id: r.id, dishId: r.dish_id, canteenId: r.canteen_id, serveDate: formatDate(r.serve_date), mealType: r.meal_type, dishName: r.dish_name, priceCents: r.price_cents, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at };
}
function mapOrder(r) {
  if (!r) return null;
  return { id: r.id, elderId: r.elder_id, mealId: r.meal_id, diningType: r.dining_type, qty: r.qty, amountCents: r.amount_cents, subsidyCents: r.subsidy_cents, payCents: r.pay_cents, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at };
}

/* ----------------------------- 用户 ----------------------------- */
async function getUserByUsername(u) { const [r] = await getPool().query('SELECT * FROM users WHERE username=?', [u]); return mapUserWithHash(r[0]); }
async function getUserById(id) { const [r] = await getPool().query('SELECT * FROM users WHERE id=?', [id]); return mapUser(r[0]); }
async function listUsers() { const [r] = await getPool().query('SELECT * FROM users ORDER BY id'); return r.map(mapUser); }
async function createUser({ username, password, name, role = 'VIEWER', status = 'ACTIVE' }) {
  const [x] = await getPool().query('INSERT INTO users (username,password_hash,name,role,status) VALUES (?,?,?,?,?)', [username, hashPassword(password), name, role, status]);
  return getUserById(x.insertId);
}
async function updateUser(id, f) {
  const sets = []; const p = [];
  for (const [k, col] of Object.entries({ name: 'name', role: 'role', status: 'status' })) if (f[k] !== undefined) { sets.push(`${col}=?`); p.push(f[k]); }
  if (f.password !== undefined) { sets.push('password_hash=?'); p.push(hashPassword(f.password)); }
  if (sets.length) { p.push(id); await getPool().query(`UPDATE users SET ${sets.join(',')} WHERE id=?`, p); }
  return getUserById(id);
}
async function deleteUser(id) { const [x] = await getPool().query('DELETE FROM users WHERE id=?', [id]); return x.affectedRows > 0; }
async function countUsers() { const [r] = await getPool().query('SELECT COUNT(*) AS n FROM users'); return r[0].n; }

/* ----------------------------- 助餐点 ----------------------------- */
async function listCanteens({ district, status, keyword } = {}) {
  const w = []; const p = [];
  if (district) { w.push('district=?'); p.push(district); }
  if (status) { w.push('status=?'); p.push(status); }
  if (keyword) { w.push('(code LIKE ? OR name LIKE ?)'); const k = `%${keyword}%`; p.push(k, k); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(`SELECT * FROM canteens ${c} ORDER BY id DESC`, p); return r.map(mapCanteen);
}
async function getCanteenById(id) { const [r] = await getPool().query('SELECT * FROM canteens WHERE id=?', [id]); return mapCanteen(r[0]); }
async function getCanteenByCode(code) { const [r] = await getPool().query('SELECT * FROM canteens WHERE code=?', [code]); return mapCanteen(r[0]); }
async function createCanteen(d) {
  const [x] = await getPool().query('INSERT INTO canteens (code,name,district,address,capacity,status) VALUES (?,?,?,?,?,?)', [d.code, d.name, d.district, d.address || '', d.capacity || 0, d.status || 'OPEN']);
  return getCanteenById(x.insertId);
}
async function updateCanteen(id, d) {
  const sets = []; const p = [];
  for (const [k, col] of Object.entries({ name: 'name', district: 'district', address: 'address', capacity: 'capacity', status: 'status' })) if (d[k] !== undefined) { sets.push(`${col}=?`); p.push(d[k]); }
  if (sets.length) { sets.push('updated_at=CURRENT_TIMESTAMP(3)'); p.push(id); await getPool().query(`UPDATE canteens SET ${sets.join(',')} WHERE id=?`, p); }
  return getCanteenById(id);
}
async function deleteCanteen(id) { const [x] = await getPool().query('DELETE FROM canteens WHERE id=?', [id]); return x.affectedRows > 0; }

/* ----------------------------- 长者 ----------------------------- */
async function listElders({ canteenId, subsidyLevel, status, keyword } = {}) {
  const w = []; const p = [];
  if (canteenId !== undefined) { w.push('canteen_id=?'); p.push(canteenId); }
  if (subsidyLevel) { w.push('subsidy_level=?'); p.push(subsidyLevel); }
  if (status) { w.push('status=?'); p.push(status); }
  if (keyword) { w.push('(code LIKE ? OR name LIKE ? OR phone LIKE ?)'); const k = `%${keyword}%`; p.push(k, k, k); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(`SELECT * FROM elders ${c} ORDER BY id DESC`, p); return r.map(mapElder);
}
async function getElderById(id) { const [r] = await getPool().query('SELECT * FROM elders WHERE id=?', [id]); return mapElder(r[0]); }
async function getElderByCode(code) { const [r] = await getPool().query('SELECT * FROM elders WHERE code=?', [code]); return mapElder(r[0]); }
async function createElder(d) {
  const [x] = await getPool().query('INSERT INTO elders (code,name,gender,age,phone,subsidy_level,dietary,canteen_id,status) VALUES (?,?,?,?,?,?,?,?,?)',
    [d.code, d.name, d.gender || 'U', d.age || 0, d.phone || '', d.subsidyLevel || 'C', d.dietary || '', d.canteenId ?? null, d.status || 'ACTIVE']);
  return getElderById(x.insertId);
}
async function updateElder(id, d) {
  const map = { name: 'name', gender: 'gender', age: 'age', phone: 'phone', subsidyLevel: 'subsidy_level', dietary: 'dietary', canteenId: 'canteen_id', status: 'status' };
  const sets = []; const p = [];
  for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) { sets.push(`${col}=?`); p.push(d[k]); }
  if (sets.length) { sets.push('updated_at=CURRENT_TIMESTAMP(3)'); p.push(id); await getPool().query(`UPDATE elders SET ${sets.join(',')} WHERE id=?`, p); }
  return getElderById(id);
}
async function deleteElder(id) { const [x] = await getPool().query('DELETE FROM elders WHERE id=?', [id]); return x.affectedRows > 0; }

/* ----------------------------- 餐次 ----------------------------- */
async function listMeals({ canteenId, serveDate, mealType, status } = {}) {
  const w = []; const p = [];
  if (canteenId !== undefined) { w.push('canteen_id=?'); p.push(canteenId); }
  if (serveDate) { w.push('serve_date=?'); p.push(serveDate); }
  if (mealType) { w.push('meal_type=?'); p.push(mealType); }
  if (status) { w.push('status=?'); p.push(status); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(`SELECT * FROM meals ${c} ORDER BY serve_date DESC, id DESC`, p); return r.map(mapMeal);
}
async function getMealById(id) { const [r] = await getPool().query('SELECT * FROM meals WHERE id=?', [id]); return mapMeal(r[0]); }
async function createMeal(d) {
  const [x] = await getPool().query('INSERT INTO meals (dish_id,canteen_id,serve_date,meal_type,dish_name,price_cents,status) VALUES (?,?,?,?,?,?,?)',
    [d.dishId ?? null, d.canteenId, d.serveDate, d.mealType || 'LUNCH', d.dishName, d.priceCents || 0, d.status || 'PUBLISHED']);
  return getMealById(x.insertId);
}
async function updateMeal(id, d) {
  const map = { dishId: 'dish_id', serveDate: 'serve_date', mealType: 'meal_type', dishName: 'dish_name', priceCents: 'price_cents', status: 'status' };
  const sets = []; const p = [];
  for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) { sets.push(`${col}=?`); p.push(d[k]); }
  if (sets.length) { sets.push('updated_at=CURRENT_TIMESTAMP(3)'); p.push(id); await getPool().query(`UPDATE meals SET ${sets.join(',')} WHERE id=?`, p); }
  return getMealById(id);
}
async function deleteMeal(id) { const [x] = await getPool().query('DELETE FROM meals WHERE id=?', [id]); return x.affectedRows > 0; }

/* ----------------------------- 订餐 ----------------------------- */
async function listOrders({ elderId, mealId, status } = {}) {
  const w = []; const p = [];
  if (elderId !== undefined) { w.push('elder_id=?'); p.push(elderId); }
  if (mealId !== undefined) { w.push('meal_id=?'); p.push(mealId); }
  if (status) { w.push('status=?'); p.push(status); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(`SELECT * FROM orders ${c} ORDER BY id DESC`, p); return r.map(mapOrder);
}
async function getOrderById(id) { const [r] = await getPool().query('SELECT * FROM orders WHERE id=?', [id]); return mapOrder(r[0]); }
async function createOrder(d) {
  const [x] = await getPool().query('INSERT INTO orders (elder_id,meal_id,dining_type,qty,amount_cents,subsidy_cents,pay_cents,status) VALUES (?,?,?,?,?,?,?,?)',
    [d.elderId, d.mealId, d.diningType || 'DINE_IN', d.qty || 1, d.amountCents || 0, d.subsidyCents || 0, d.payCents || 0, d.status || 'RESERVED']);
  return getOrderById(x.insertId);
}
async function updateOrder(id, d) {
  const map = { diningType: 'dining_type', qty: 'qty', amountCents: 'amount_cents', subsidyCents: 'subsidy_cents', payCents: 'pay_cents', status: 'status' };
  const sets = []; const p = [];
  for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) { sets.push(`${col}=?`); p.push(d[k]); }
  if (sets.length) { sets.push('updated_at=CURRENT_TIMESTAMP(3)'); p.push(id); await getPool().query(`UPDATE orders SET ${sets.join(',')} WHERE id=?`, p); }
  return getOrderById(id);
}

/* ----------------------------- 映射扩展 ----------------------------- */
function mapDish(r) {
  if (!r) return null;
  return {
    id: r.id, code: r.code, name: r.name, description: r.description,
    caloriesKcal: r.calories_kcal, proteinG: Number(r.protein_g), fatG: Number(r.fat_g),
    carbsG: Number(r.carbs_g), sodiumMg: r.sodium_mg, sugarG: Number(r.sugar_g),
    potassiumMg: r.potassium_mg, costCents: r.cost_cents, isSeasonal: !!r.is_seasonal,
    seasonMonths: r.season_months, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
    allergens: r._allergens || undefined, tags: r._tags || undefined,
  };
}
function mapAllergen(r) {
  if (!r) return null;
  return { id: r.id, code: r.code, name: r.name, createdAt: r.created_at };
}
function mapDishTag(r) {
  if (!r) return null;
  return { id: r.id, code: r.code, name: r.name, category: r.category, createdAt: r.created_at };
}
function mapChronicCondition(r) {
  if (!r) return null;
  return { id: r.id, code: r.code, name: r.name, createdAt: r.created_at };
}
function mapConditionLimit(r) {
  if (!r) return null;
  return {
    id: r.id, conditionId: r.condition_id, conditionName: r._condition_name,
    nutrient: r.nutrient, limitType: r.limit_type, thresholdValue: Number(r.threshold_value),
    unit: r.unit, description: r.description, createdAt: r.created_at,
  };
}
function mapWeeklyMenu(r) {
  if (!r) return null;
  return {
    id: r.id, canteenId: r.canteen_id, weekStart: formatDate(r.week_start), weekEnd: formatDate(r.week_end),
    budgetCents: r.budget_cents, status: r.status, generatedBy: r.generated_by,
    note: r.note, createdAt: r.created_at, updatedAt: r.updated_at,
    items: r._items || undefined,
  };
}
function mapWeeklyMenuItem(r) {
  if (!r) return null;
  return {
    id: r.id, menuId: r.menu_id, serveDate: formatDate(r.serve_date), mealType: r.meal_type,
    dishId: r.dish_id, dishName: r._dish_name, sortOrder: r.sort_order, createdAt: r.created_at,
  };
}
function mapElderAllergen(r) {
  if (!r) return null;
  return {
    elderId: r.elder_id, allergenId: r.allergen_id, allergenName: r._allergen_name,
    severity: r.severity, note: r.note, createdAt: r.created_at,
  };
}
function mapElderRestrictedTag(r) {
  if (!r) return null;
  return {
    elderId: r.elder_id, tagId: r.tag_id, tagName: r._tag_name,
    note: r.note, createdAt: r.created_at,
  };
}
function mapElderCondition(r) {
  if (!r) return null;
  return {
    elderId: r.elder_id, conditionId: r.condition_id, conditionName: r._condition_name,
    severity: r.severity, note: r.note, createdAt: r.created_at,
  };
}

/* ----------------------------- 过敏原字典 ----------------------------- */
async function listAllergens() {
  const [r] = await getPool().query('SELECT * FROM allergens ORDER BY id');
  return r.map(mapAllergen);
}
async function getAllergenById(id) {
  const [r] = await getPool().query('SELECT * FROM allergens WHERE id=?', [id]);
  return mapAllergen(r[0]);
}
async function createAllergen(d) {
  const [x] = await getPool().query('INSERT INTO allergens (code,name) VALUES (?,?)', [d.code, d.name]);
  return getAllergenById(x.insertId);
}

/* ----------------------------- 菜品标签 ----------------------------- */
async function listDishTags({ category } = {}) {
  const w = []; const p = [];
  if (category) { w.push('category=?'); p.push(category); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(`SELECT * FROM dish_tags ${c} ORDER BY id`, p);
  return r.map(mapDishTag);
}
async function getDishTagById(id) {
  const [r] = await getPool().query('SELECT * FROM dish_tags WHERE id=?', [id]);
  return mapDishTag(r[0]);
}
async function createDishTag(d) {
  const [x] = await getPool().query('INSERT INTO dish_tags (code,name,category) VALUES (?,?,?)',
    [d.code, d.name, d.category || 'INGREDIENT']);
  return getDishTagById(x.insertId);
}

/* ----------------------------- 菜品 ----------------------------- */
async function listDishes({ status, keyword, isSeasonal } = {}) {
  const w = []; const p = [];
  if (status) { w.push('status=?'); p.push(status); }
  if (isSeasonal !== undefined) { w.push('is_seasonal=?'); p.push(isSeasonal ? 1 : 0); }
  if (keyword) { w.push('(code LIKE ? OR name LIKE ?)'); const k = `%${keyword}%`; p.push(k, k); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(`SELECT * FROM dishes ${c} ORDER BY id DESC`, p);
  const dishes = r.map(mapDish);
  for (const d of dishes) { d.allergens = await getDishAllergens(d.id); d.tags = await getDishTags(d.id); }
  return dishes;
}
async function getDishById(id) {
  const [r] = await getPool().query('SELECT * FROM dishes WHERE id=?', [id]);
  if (!r[0]) return null;
  const dish = mapDish(r[0]);
  dish.allergens = await getDishAllergens(id);
  dish.tags = await getDishTags(id);
  return dish;
}
async function getDishByCode(code) {
  const [r] = await getPool().query('SELECT * FROM dishes WHERE code=?', [code]);
  if (!r[0]) return null;
  const dish = mapDish(r[0]);
  dish.allergens = await getDishAllergens(dish.id);
  dish.tags = await getDishTags(dish.id);
  return dish;
}
async function getDishAllergens(dishId) {
  const [r] = await getPool().query(
    'SELECT a.id, a.code, a.name FROM allergens a INNER JOIN dish_allergens da ON a.id=da.allergen_id WHERE da.dish_id=?',
    [dishId]
  );
  return r.map(mapAllergen);
}
async function getDishTags(dishId) {
  const [r] = await getPool().query(
    'SELECT t.id, t.code, t.name, t.category FROM dish_tags t INNER JOIN dish_tag_relations dtr ON t.id=dtr.tag_id WHERE dtr.dish_id=?',
    [dishId]
  );
  return r.map(mapDishTag);
}
async function createDish(d) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [x] = await conn.query(
      'INSERT INTO dishes (code,name,description,calories_kcal,protein_g,fat_g,carbs_g,sodium_mg,sugar_g,potassium_mg,cost_cents,is_seasonal,season_months,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [d.code, d.name, d.description || '', d.caloriesKcal || 0, d.proteinG || 0, d.fatG || 0, d.carbsG || 0,
        d.sodiumMg || 0, d.sugarG || 0, d.potassiumMg || 0, d.costCents || 0, d.isSeasonal ? 1 : 0,
        d.seasonMonths || '', d.status || 'ACTIVE']
    );
    const dishId = x.insertId;
    if (d.allergenIds && d.allergenIds.length) {
      for (const aid of d.allergenIds) {
        await conn.query('INSERT IGNORE INTO dish_allergens (dish_id,allergen_id) VALUES (?,?)', [dishId, aid]);
      }
    }
    if (d.tagIds && d.tagIds.length) {
      for (const tid of d.tagIds) {
        await conn.query('INSERT IGNORE INTO dish_tag_relations (dish_id,tag_id) VALUES (?,?)', [dishId, tid]);
      }
    }
    await conn.commit();
    return getDishById(dishId);
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}
async function updateDish(id, d) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const map = {
      name: 'name', description: 'description', caloriesKcal: 'calories_kcal', proteinG: 'protein_g',
      fatG: 'fat_g', carbsG: 'carbs_g', sodiumMg: 'sodium_mg', sugarG: 'sugar_g',
      potassiumMg: 'potassium_mg', costCents: 'cost_cents', isSeasonal: 'is_seasonal',
      seasonMonths: 'season_months', status: 'status'
    };
    const sets = []; const p = [];
    for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) {
      sets.push(`${col}=?`);
      p.push(k === 'isSeasonal' ? (d[k] ? 1 : 0) : d[k]);
    }
    if (sets.length) { sets.push('updated_at=CURRENT_TIMESTAMP(3)'); p.push(id); await conn.query(`UPDATE dishes SET ${sets.join(',')} WHERE id=?`, p); }
    if (d.allergenIds !== undefined) {
      await conn.query('DELETE FROM dish_allergens WHERE dish_id=?', [id]);
      for (const aid of d.allergenIds) {
        await conn.query('INSERT IGNORE INTO dish_allergens (dish_id,allergen_id) VALUES (?,?)', [id, aid]);
      }
    }
    if (d.tagIds !== undefined) {
      await conn.query('DELETE FROM dish_tag_relations WHERE dish_id=?', [id]);
      for (const tid of d.tagIds) {
        await conn.query('INSERT IGNORE INTO dish_tag_relations (dish_id,tag_id) VALUES (?,?)', [id, tid]);
      }
    }
    await conn.commit();
    return getDishById(id);
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}
async function deleteDish(id) {
  const [x] = await getPool().query('DELETE FROM dishes WHERE id=?', [id]);
  return x.affectedRows > 0;
}

/* ----------------------------- 慢病与红线 ----------------------------- */
async function listChronicConditions() {
  const [r] = await getPool().query('SELECT * FROM chronic_conditions ORDER BY id');
  return r.map(mapChronicCondition);
}
async function getChronicConditionById(id) {
  const [r] = await getPool().query('SELECT * FROM chronic_conditions WHERE id=?', [id]);
  return mapChronicCondition(r[0]);
}
async function createChronicCondition(d) {
  const [x] = await getPool().query('INSERT INTO chronic_conditions (code,name) VALUES (?,?)', [d.code, d.name]);
  return getChronicConditionById(x.insertId);
}
async function listConditionLimits(conditionId) {
  const w = []; const p = [];
  if (conditionId) { w.push('c.id=?'); p.push(conditionId); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(
    `SELECT cdl.*, c.name AS _condition_name FROM condition_diet_limits cdl INNER JOIN chronic_conditions c ON cdl.condition_id=c.id ${c} ORDER BY cdl.id`,
    p
  );
  return r.map(mapConditionLimit);
}
async function getConditionLimitsMap() {
  const limits = await listConditionLimits();
  const map = {};
  for (const l of limits) {
    if (!map[l.conditionId]) map[l.conditionId] = [];
    map[l.conditionId].push(l);
  }
  return map;
}
async function createConditionLimit(d) {
  const [x] = await getPool().query(
    'INSERT INTO condition_diet_limits (condition_id,nutrient,limit_type,threshold_value,unit,description) VALUES (?,?,?,?,?,?)',
    [d.conditionId, d.nutrient, d.limitType || 'MAX', d.thresholdValue, d.unit, d.description || '']
  );
  return (await listConditionLimits(d.conditionId)).find(l => l.id === x.insertId);
}

/* ----------------------------- 长者饮食限制 ----------------------------- */
async function getElderWithDiet(elderId) {
  const elder = await getElderById(elderId);
  if (!elder) return null;
  elder.allergens = await getElderAllergens(elderId);
  elder.restrictedTags = await getElderRestrictedTags(elderId);
  elder.conditions = await getElderConditions(elderId);
  elder.conditionLimitsMap = await getConditionLimitsMap();
  return elder;
}
async function getElderAllergens(elderId) {
  const [r] = await getPool().query(
    'SELECT ea.*, a.name AS _allergen_name FROM elder_allergens ea INNER JOIN allergens a ON ea.allergen_id=a.id WHERE ea.elder_id=?',
    [elderId]
  );
  return r.map(mapElderAllergen);
}
async function getElderRestrictedTags(elderId) {
  const [r] = await getPool().query(
    'SELECT ert.*, t.name AS _tag_name FROM elder_restricted_tags ert INNER JOIN dish_tags t ON ert.tag_id=t.id WHERE ert.elder_id=?',
    [elderId]
  );
  return r.map(mapElderRestrictedTag);
}
async function getElderConditions(elderId) {
  const [r] = await getPool().query(
    'SELECT ec.*, c.name AS _condition_name FROM elder_conditions ec INNER JOIN chronic_conditions c ON ec.condition_id=c.id WHERE ec.elder_id=?',
    [elderId]
  );
  return r.map(mapElderCondition);
}
async function setElderAllergens(elderId, allergenIds) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM elder_allergens WHERE elder_id=?', [elderId]);
    for (const a of allergenIds) {
      const aid = typeof a === 'object' ? a.allergenId : a;
      const sev = typeof a === 'object' ? (a.severity || 'MODERATE') : 'MODERATE';
      const note = typeof a === 'object' ? (a.note || '') : '';
      await conn.query('INSERT INTO elder_allergens (elder_id,allergen_id,severity,note) VALUES (?,?,?,?)',
        [elderId, aid, sev, note]);
    }
    await conn.commit();
    return getElderAllergens(elderId);
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}
async function setElderRestrictedTags(elderId, tagIds) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM elder_restricted_tags WHERE elder_id=?', [elderId]);
    for (const t of tagIds) {
      const tid = typeof t === 'object' ? t.tagId : t;
      const note = typeof t === 'object' ? (t.note || '') : '';
      await conn.query('INSERT INTO elder_restricted_tags (elder_id,tag_id,note) VALUES (?,?,?)', [elderId, tid, note]);
    }
    await conn.commit();
    return getElderRestrictedTags(elderId);
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}
async function setElderConditions(elderId, conditionIds) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM elder_conditions WHERE elder_id=?', [elderId]);
    for (const c of conditionIds) {
      const cid = typeof c === 'object' ? c.conditionId : c;
      const sev = typeof c === 'object' ? (c.severity || 'MODERATE') : 'MODERATE';
      const note = typeof c === 'object' ? (c.note || '') : '';
      await conn.query('INSERT INTO elder_conditions (elder_id,condition_id,severity,note) VALUES (?,?,?,?)',
        [elderId, cid, sev, note]);
    }
    await conn.commit();
    return getElderConditions(elderId);
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}

/* ----------------------------- 餐次（带菜品信息） ----------------------------- */
async function getMealWithDish(id) {
  const meal = await getMealById(id);
  if (!meal) return null;
  if (meal.dishId) meal.dish = await getDishById(meal.dishId);
  return meal;
}
async function listMealsWithDish({ canteenId, serveDate, mealType, status } = {}) {
  const meals = await listMeals({ canteenId, serveDate, mealType, status });
  for (const m of meals) {
    if (m.dishId) m.dish = await getDishById(m.dishId);
  }
  return meals;
}

/* ----------------------------- 周菜单 ----------------------------- */
async function listWeeklyMenus({ canteenId, status } = {}) {
  const w = []; const p = [];
  if (canteenId !== undefined) { w.push('canteen_id=?'); p.push(canteenId); }
  if (status) { w.push('status=?'); p.push(status); }
  const c = w.length ? `WHERE ${w.join(' AND ')}` : '';
  const [r] = await getPool().query(`SELECT * FROM weekly_menus ${c} ORDER BY week_start DESC`, p);
  const menus = r.map(mapWeeklyMenu);
  for (const m of menus) m.items = await getWeeklyMenuItems(m.id);
  return menus;
}
async function getWeeklyMenuById(id) {
  const [r] = await getPool().query('SELECT * FROM weekly_menus WHERE id=?', [id]);
  if (!r[0]) return null;
  const menu = mapWeeklyMenu(r[0]);
  menu.items = await getWeeklyMenuItems(id);
  return menu;
}
async function getWeeklyMenuItems(menuId) {
  const [r] = await getPool().query(
    'SELECT wmi.*, d.name AS _dish_name FROM weekly_menu_items wmi INNER JOIN dishes d ON wmi.dish_id=d.id WHERE wmi.menu_id=? ORDER BY wmi.serve_date, wmi.meal_type, wmi.sort_order',
    [menuId]
  );
  return r.map(mapWeeklyMenuItem);
}
async function createWeeklyMenu(d) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [x] = await conn.query(
      'INSERT INTO weekly_menus (canteen_id,week_start,week_end,budget_cents,status,generated_by,note) VALUES (?,?,?,?,?,?,?)',
      [d.canteenId, d.weekStart, d.weekEnd, d.budgetCents || 0, d.status || 'DRAFT', d.generatedBy || null, d.note || '']
    );
    const menuId = x.insertId;
    if (d.items && d.items.length) {
      for (const item of d.items) {
        await conn.query(
          'INSERT IGNORE INTO weekly_menu_items (menu_id,serve_date,meal_type,dish_id,sort_order) VALUES (?,?,?,?,?)',
          [menuId, item.serveDate, item.mealType || 'LUNCH', item.dishId, item.sortOrder || 0]
        );
      }
    }
    await conn.commit();
    return getWeeklyMenuById(menuId);
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}
async function updateWeeklyMenu(id, d) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const map = { weekStart: 'week_start', weekEnd: 'week_end', budgetCents: 'budget_cents', status: 'status', note: 'note' };
    const sets = []; const p = [];
    for (const [k, col] of Object.entries(map)) if (d[k] !== undefined) { sets.push(`${col}=?`); p.push(d[k]); }
    if (sets.length) { sets.push('updated_at=CURRENT_TIMESTAMP(3)'); p.push(id); await conn.query(`UPDATE weekly_menus SET ${sets.join(',')} WHERE id=?`, p); }
    if (d.items !== undefined) {
      await conn.query('DELETE FROM weekly_menu_items WHERE menu_id=?', [id]);
      for (const item of d.items) {
        await conn.query(
          'INSERT IGNORE INTO weekly_menu_items (menu_id,serve_date,meal_type,dish_id,sort_order) VALUES (?,?,?,?,?)',
          [id, item.serveDate, item.mealType || 'LUNCH', item.dishId, item.sortOrder || 0]
        );
      }
    }
    await conn.commit();
    return getWeeklyMenuById(id);
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}
async function deleteWeeklyMenu(id) {
  const [x] = await getPool().query('DELETE FROM weekly_menus WHERE id=?', [id]);
  return x.affectedRows > 0;
}
async function publishWeeklyMenu(id) {
  return updateWeeklyMenu(id, { status: 'PUBLISHED' });
}

module.exports = {
  mapUser, mapCanteen, mapElder, mapMeal, mapOrder, mapDish, mapAllergen, mapDishTag,
  mapChronicCondition, mapConditionLimit, mapWeeklyMenu, mapWeeklyMenuItem,
  mapElderAllergen, mapElderRestrictedTag, mapElderCondition,
  getUserByUsername, getUserById, listUsers, createUser, updateUser, deleteUser, countUsers,
  listCanteens, getCanteenById, getCanteenByCode, createCanteen, updateCanteen, deleteCanteen,
  listElders, getElderById, getElderByCode, createElder, updateElder, deleteElder,
  listMeals, getMealById, createMeal, updateMeal, deleteMeal,
  listOrders, getOrderById, createOrder, updateOrder,
  listAllergens, getAllergenById, createAllergen,
  listDishTags, getDishTagById, createDishTag,
  listDishes, getDishById, getDishByCode, createDish, updateDish, deleteDish,
  getDishAllergens, getDishTags,
  listChronicConditions, getChronicConditionById, createChronicCondition,
  listConditionLimits, getConditionLimitsMap, createConditionLimit,
  getElderWithDiet, getElderAllergens, getElderRestrictedTags, getElderConditions,
  setElderAllergens, setElderRestrictedTags, setElderConditions,
  getMealWithDish, listMealsWithDish,
  listWeeklyMenus, getWeeklyMenuById, createWeeklyMenu, updateWeeklyMenu, deleteWeeklyMenu,
  publishWeeklyMenu, getWeeklyMenuItems,
};
