'use strict';

const store = require('./data/store');

/**
 * 种子数据：管理员/食堂工作人员/观察员各一个账号，
 * 外加若干助餐点、长者、餐次与订餐，以及完整的菜品库、过敏原、慢病红线、长者饮食限制、周菜单，
 * 方便本地起步与「功能迭代」类任务直接有数据可用。
 * 幂等：库中已有用户则跳过。
 */
async function seed() {
  if ((await store.countUsers()) > 0) return { skipped: true };

  const admin = await store.createUser({ username: 'admin', password: 'admin123', name: '系统管理员', role: 'ADMIN' });
  await store.createUser({ username: 'operator', password: 'operator123', name: '张师傅', role: 'OPERATOR' });
  await store.createUser({ username: 'viewer', password: 'viewer123', name: '李社工', role: 'VIEWER' });

  const a1 = await store.createAllergen({ code: 'PEANUT', name: '花生' });
  const a2 = await store.createAllergen({ code: 'SEAFOOD', name: '海鲜' });
  const a3 = await store.createAllergen({ code: 'GLUTEN', name: '麸质' });
  const a4 = await store.createAllergen({ code: 'DAIRY', name: '乳制品' });
  const a5 = await store.createAllergen({ code: 'SOY', name: '大豆' });
  const a6 = await store.createAllergen({ code: 'EGG', name: '鸡蛋' });

  const t1 = await store.createDishTag({ code: 'MEAT_PORK', name: '猪肉', category: 'INGREDIENT' });
  const t2 = await store.createDishTag({ code: 'MEAT_BEEF', name: '牛肉', category: 'INGREDIENT' });
  const t3 = await store.createDishTag({ code: 'MEAT_CHICKEN', name: '鸡肉', category: 'INGREDIENT' });
  const t4 = await store.createDishTag({ code: 'MEAT_FISH', name: '鱼肉', category: 'INGREDIENT' });
  const t5 = await store.createDishTag({ code: 'VEGETABLE', name: '蔬菜', category: 'INGREDIENT' });
  const t6 = await store.createDishTag({ code: 'SOYBEAN', name: '豆制品', category: 'INGREDIENT' });
  const t7 = await store.createDishTag({ code: 'GRAIN', name: '谷物', category: 'INGREDIENT' });
  const t8 = await store.createDishTag({ code: 'HIGH_SUGAR', name: '高糖', category: 'FEATURE' });
  const t9 = await store.createDishTag({ code: 'HIGH_SODIUM', name: '高钠', category: 'FEATURE' });
  const t10 = await store.createDishTag({ code: 'LOW_FAT', name: '低脂', category: 'FEATURE' });

  const d1 = await store.createDish({
    code: 'D-0001', name: '清蒸鲈鱼套餐', description: '清蒸鲈鱼配米饭时蔬',
    caloriesKcal: 450, proteinG: 35, fatG: 12, carbsG: 45,
    sodiumMg: 280, sugarG: 3, potassiumMg: 500, costCents: 800,
    isSeasonal: true, seasonMonths: '3,4,5,9,10,11', status: 'ACTIVE',
    allergenIds: [a2.id], tagIds: [t4.id, t5.id, t7.id, t10.id],
  });
  const d2 = await store.createDish({
    code: 'D-0002', name: '番茄牛腩面', description: '番茄炖牛腩手擀面',
    caloriesKcal: 580, proteinG: 32, fatG: 22, carbsG: 65,
    sodiumMg: 850, sugarG: 6, potassiumMg: 600, costCents: 650,
    isSeasonal: true, seasonMonths: '10,11,12,1,2,3', status: 'ACTIVE',
    allergenIds: [a3.id], tagIds: [t2.id, t5.id, t7.id],
  });
  const d3 = await store.createDish({
    code: 'D-0003', name: '香菇鸡肉饭', description: '香菇滑鸡配米饭',
    caloriesKcal: 520, proteinG: 38, fatG: 15, carbsG: 55,
    sodiumMg: 380, sugarG: 4, potassiumMg: 450, costCents: 550,
    isSeasonal: true, seasonMonths: '', status: 'ACTIVE',
    allergenIds: [], tagIds: [t3.id, t5.id, t7.id, t10.id],
  });
  const d4 = await store.createDish({
    code: 'D-0004', name: '宫保鸡丁套餐', description: '经典川菜宫保鸡丁',
    caloriesKcal: 560, proteinG: 34, fatG: 28, carbsG: 48,
    sodiumMg: 520, sugarG: 8, potassiumMg: 420, costCents: 600,
    isSeasonal: true, seasonMonths: '', status: 'ACTIVE',
    allergenIds: [a6.id], tagIds: [t3.id, t5.id, t7.id],
  });
  const d5 = await store.createDish({
    code: 'D-0005', name: '麻婆豆腐盖饭', description: '川味麻婆豆腐配米饭',
    caloriesKcal: 480, proteinG: 22, fatG: 20, carbsG: 52,
    sodiumMg: 680, sugarG: 3, potassiumMg: 380, costCents: 450,
    isSeasonal: true, seasonMonths: '', status: 'ACTIVE',
    allergenIds: [a5.id], tagIds: [t6.id, t5.id, t7.id],
  });
  const d6 = await store.createDish({
    code: 'D-0006', name: '红烧肉套餐', description: '冰糖红烧肉配米饭时蔬',
    caloriesKcal: 680, proteinG: 28, fatG: 45, carbsG: 42,
    sodiumMg: 580, sugarG: 12, potassiumMg: 350, costCents: 750,
    isSeasonal: true, seasonMonths: '9,10,11,12,1,2', status: 'ACTIVE',
    allergenIds: [], tagIds: [t1.id, t5.id, t7.id, t8.id],
  });
  const d7 = await store.createDish({
    code: 'D-0007', name: '莲子百合粥套餐', description: '养生粥配清炒时蔬',
    caloriesKcal: 380, proteinG: 12, fatG: 6, carbsG: 72,
    sodiumMg: 150, sugarG: 15, potassiumMg: 320, costCents: 350,
    isSeasonal: true, seasonMonths: '6,7,8,9', status: 'ACTIVE',
    allergenIds: [], tagIds: [t5.id, t7.id, t10.id, t8.id],
  });
  const d8 = await store.createDish({
    code: 'D-0008', name: '白粥配咸菜', description: '清淡白粥配小菜',
    caloriesKcal: 280, proteinG: 8, fatG: 4, carbsG: 55,
    sodiumMg: 1200, sugarG: 2, potassiumMg: 180, costCents: 200,
    isSeasonal: true, seasonMonths: '', status: 'ACTIVE',
    allergenIds: [], tagIds: [t7.id, t9.id],
  });
  const d9 = await store.createDish({
    code: 'D-0009', name: '虾仁滑蛋饭', description: '鲜虾滑蛋盖饭',
    caloriesKcal: 540, proteinG: 40, fatG: 22, carbsG: 48,
    sodiumMg: 420, sugarG: 3, potassiumMg: 380, costCents: 700,
    isSeasonal: true, seasonMonths: '4,5,6,9,10,11', status: 'ACTIVE',
    allergenIds: [a2.id, a6.id], tagIds: [t4.id, t5.id, t7.id],
  });
  const d10 = await store.createDish({
    code: 'D-0010', name: '花生猪脚套餐', description: '花生炖猪脚配米饭',
    caloriesKcal: 720, proteinG: 38, fatG: 52, carbsG: 40,
    sodiumMg: 650, sugarG: 5, potassiumMg: 400, costCents: 850,
    isSeasonal: true, seasonMonths: '10,11,12,1', status: 'ACTIVE',
    allergenIds: [a1.id], tagIds: [t1.id, t5.id, t7.id],
  });
  const d11 = await store.createDish({
    code: 'D-0011', name: '奶黄包套餐', description: '奶香包配小米粥',
    caloriesKcal: 420, proteinG: 10, fatG: 15, carbsG: 62,
    sodiumMg: 320, sugarG: 25, potassiumMg: 220, costCents: 300,
    isSeasonal: true, seasonMonths: '', status: 'ACTIVE',
    allergenIds: [a4.id], tagIds: [t7.id, t8.id],
  });
  const d12 = await store.createDish({
    code: 'D-0012', name: '清炒时蔬配杂粮饭', description: '时令蔬菜配藜麦杂粮饭',
    caloriesKcal: 380, proteinG: 14, fatG: 10, carbsG: 62,
    sodiumMg: 180, sugarG: 5, potassiumMg: 580, costCents: 320,
    isSeasonal: true, seasonMonths: '', status: 'ACTIVE',
    allergenIds: [], tagIds: [t5.id, t7.id, t10.id],
  });

  const c1 = await store.createChronicCondition({ code: 'DIABETES', name: '糖尿病' });
  const c2 = await store.createChronicCondition({ code: 'HYPERTENSION', name: '高血压' });
  const c3 = await store.createChronicCondition({ code: 'KIDNEY_DISEASE', name: '肾病' });
  const c4 = await store.createChronicCondition({ code: 'GOUT', name: '痛风' });

  await store.createConditionLimit({ conditionId: c1.id, nutrient: 'sugar_g', limitType: 'MAX', thresholdValue: 10, unit: 'g', description: '单餐糖含量不超过10克' });
  await store.createConditionLimit({ conditionId: c2.id, nutrient: 'sodium_mg', limitType: 'MAX', thresholdValue: 600, unit: 'mg', description: '单餐钠含量不超过600毫克' });
  await store.createConditionLimit({ conditionId: c3.id, nutrient: 'protein_g', limitType: 'MAX', thresholdValue: 20, unit: 'g', description: '单餐蛋白不超过20克' });
  await store.createConditionLimit({ conditionId: c3.id, nutrient: 'potassium_mg', limitType: 'MAX', thresholdValue: 400, unit: 'mg', description: '单餐钾不超过400毫克' });
  await store.createConditionLimit({ conditionId: c1.id, nutrient: 'carbs_g', limitType: 'MAX', thresholdValue: 60, unit: 'g', description: '单餐碳水不超过60克' });

  const canteen1 = await store.createCanteen({ code: 'CT-CG-001', name: '城关街道长者食堂', district: '城关区', address: '幸福路12号', capacity: 80, status: 'OPEN' });
  const canteen2 = await store.createCanteen({ code: 'CT-JN-002', name: '江南社区助餐点', district: '江南区', address: '滨河东路5号', capacity: 50, status: 'OPEN' });
  await store.createCanteen({ code: 'CT-GX-003', name: '高新颐养中心餐厅', district: '高新区', address: '科苑路88号', capacity: 60, status: 'CLOSED' });

  const elder1 = await store.createElder({ code: 'E-0001', name: '王秀英', gender: 'F', age: 78, phone: '13800000001', subsidyLevel: 'A', dietary: '低盐、忌花生', canteenId: canteen1.id });
  const elder2 = await store.createElder({ code: 'E-0002', name: '赵建国', gender: 'M', age: 82, phone: '13800000002', subsidyLevel: 'B', dietary: '糖尿病、少糖', canteenId: canteen1.id });
  const elder3 = await store.createElder({ code: 'E-0003', name: '陈桂兰', gender: 'F', age: 69, phone: '13800000003', subsidyLevel: 'C', dietary: '', canteenId: canteen2.id });
  const elder4 = await store.createElder({ code: 'E-0004', name: '刘德福', gender: 'M', age: 75, phone: '13800000004', subsidyLevel: 'B', dietary: '高血压、肾病，忌海鲜', canteenId: canteen1.id });

  await store.setElderAllergens(elder1.id, [{ allergenId: a1.id, severity: 'SEVERE', note: '曾发生过敏休克' }]);
  await store.setElderRestrictedTags(elder1.id, []);
  await store.setElderConditions(elder1.id, [{ conditionId: c2.id, severity: 'MODERATE', note: '原发性高血压10年' }]);

  await store.setElderAllergens(elder2.id, []);
  await store.setElderRestrictedTags(elder2.id, [{ tagId: t8.id, note: '医生建议严格控糖' }]);
  await store.setElderConditions(elder2.id, [{ conditionId: c1.id, severity: 'SEVERE', note: '2型糖尿病15年，需胰岛素' }]);

  await store.setElderAllergens(elder4.id, [{ allergenId: a2.id, severity: 'MODERATE', note: '海鲜过敏皮疹' }]);
  await store.setElderRestrictedTags(elder4.id, []);
  await store.setElderConditions(elder4.id, [
    { conditionId: c2.id, severity: 'SEVERE', note: '高血压3级' },
    { conditionId: c3.id, severity: 'MODERATE', note: '慢性肾病3期' },
  ]);

  const meal1 = await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '清蒸鲈鱼套餐', dishId: d1.id, priceCents: 1500, status: 'PUBLISHED' });
  const meal2 = await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'DINNER', dishName: '番茄牛腩面', dishId: d2.id, priceCents: 1200, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen2.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '香菇鸡肉饭', dishId: d3.id, priceCents: 1300, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '宫保鸡丁套餐', dishId: d4.id, priceCents: 1400, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '清炒时蔬配杂粮饭', dishId: d12.id, priceCents: 1000, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '奶黄包套餐', dishId: d11.id, priceCents: 800, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '花生猪脚套餐', dishId: d10.id, priceCents: 1600, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '虾仁滑蛋饭', dishId: d9.id, priceCents: 1450, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '麻婆豆腐盖饭', dishId: d5.id, priceCents: 1100, status: 'PUBLISHED' });
  await store.createMeal({ canteenId: canteen1.id, serveDate: '2026-06-18', mealType: 'LUNCH', dishName: '红烧肉套餐', dishId: d6.id, priceCents: 1550, status: 'PUBLISHED' });

  const order1 = await store.createOrder({ elderId: elder1.id, mealId: meal1.id, diningType: 'DINE_IN', qty: 1, amountCents: 1500, subsidyCents: 900, payCents: 600, status: 'RESERVED' });
  await store.updateOrder(order1.id, { status: 'SERVED' });
  await store.createOrder({ elderId: elder2.id, mealId: meal2.id, diningType: 'DELIVERY', qty: 1, amountCents: 1200, subsidyCents: 600, payCents: 600, status: 'RESERVED' });

  await store.createWeeklyMenu({
    canteenId: canteen1.id,
    weekStart: '2026-06-22',
    weekEnd: '2026-06-28',
    budgetCents: 50000,
    status: 'DRAFT',
    generatedBy: admin.id,
    note: '城关街道长者食堂第26周试排菜单',
    items: [
      { serveDate: '2026-06-22', mealType: 'BREAKFAST', dishId: d7.id, sortOrder: 0 },
      { serveDate: '2026-06-22', mealType: 'BREAKFAST', dishId: d8.id, sortOrder: 1 },
      { serveDate: '2026-06-22', mealType: 'LUNCH', dishId: d1.id, sortOrder: 0 },
      { serveDate: '2026-06-22', mealType: 'LUNCH', dishId: d3.id, sortOrder: 1 },
      { serveDate: '2026-06-22', mealType: 'LUNCH', dishId: d12.id, sortOrder: 2 },
      { serveDate: '2026-06-22', mealType: 'DINNER', dishId: d2.id, sortOrder: 0 },
      { serveDate: '2026-06-22', mealType: 'DINNER', dishId: d5.id, sortOrder: 1 },
      { serveDate: '2026-06-23', mealType: 'BREAKFAST', dishId: d7.id, sortOrder: 0 },
      { serveDate: '2026-06-23', mealType: 'LUNCH', dishId: d9.id, sortOrder: 0 },
      { serveDate: '2026-06-23', mealType: 'LUNCH', dishId: d4.id, sortOrder: 1 },
      { serveDate: '2026-06-23', mealType: 'LUNCH', dishId: d12.id, sortOrder: 2 },
      { serveDate: '2026-06-23', mealType: 'DINNER', dishId: d3.id, sortOrder: 0 },
    ],
  });

  return {
    skipped: false,
    users: 3,
    allergens: 6,
    dishTags: 10,
    dishes: 12,
    chronicConditions: 4,
    conditionLimits: 5,
    canteens: 3,
    elders: 4,
    elderAllergens: 2,
    elderConditions: 4,
    meals: 7,
    orders: 2,
    weeklyMenus: 1,
  };
}

if (require.main === module) {
  const { getPool, ensureSchema, waitForDb, close } = require('./db');
  (async () => {
    await waitForDb();
    await ensureSchema();
    getPool();
    const result = await seed();
    // eslint-disable-next-line no-console
    console.log('种子数据写入结果:', JSON.stringify(result));
    await close();
  })().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { seed };
