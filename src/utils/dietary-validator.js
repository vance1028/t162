'use strict';

/**
 * 饮食冲突校验器 —— 纯逻辑模块，无副作用。
 * 输入：长者画像（过敏原、忌口标签、慢病红线）+ 菜品（营养、过敏原、标签）
 * 输出：冲突列表 + 违规详情 + 替代建议筛选条件。
 */

const CONFLICT_TYPES = {
  ALLERGEN: 'ALLERGEN',
  RESTRICTED_TAG: 'RESTRICTED_TAG',
  CONDITION_LIMIT: 'CONDITION_LIMIT',
};

const SEVERITY_LEVELS = {
  MILD: 1,
  MODERATE: 2,
  SEVERE: 3,
  LIFE_THREATENING: 4,
};

function checkAllergenConflict(dish, elderAllergens) {
  const conflicts = [];
  const dishAllergenIds = (dish.allergens || []).map(a => a.id);
  for (const ea of elderAllergens) {
    if (dishAllergenIds.includes(ea.allergenId)) {
      const allergen = (dish.allergens || []).find(a => a.id === ea.allergenId);
      conflicts.push({
        type: CONFLICT_TYPES.ALLERGEN,
        severity: ea.severity || 'MODERATE',
        severityLevel: SEVERITY_LEVELS[ea.severity || 'MODERATE'] || 2,
        allergenId: ea.allergenId,
        allergenName: allergen ? allergen.name : `过敏原#${ea.allergenId}`,
        message: `菜品「${dish.name}」含过敏原「${allergen ? allergen.name : ea.allergenId}」，与长者忌口冲突${ea.note ? `（${ea.note}）` : ''}`,
      });
    }
  }
  return conflicts;
}

function checkRestrictedTagConflict(dish, elderRestrictedTags) {
  const conflicts = [];
  const dishTagIds = (dish.tags || []).map(t => t.id);
  for (const ert of elderRestrictedTags) {
    if (dishTagIds.includes(ert.tagId)) {
      const tag = (dish.tags || []).find(t => t.id === ert.tagId);
      conflicts.push({
        type: CONFLICT_TYPES.RESTRICTED_TAG,
        severity: 'MODERATE',
        severityLevel: 2,
        tagId: ert.tagId,
        tagName: tag ? tag.name : `标签#${ert.tagId}`,
        message: `菜品「${dish.name}」含忌口食材类别「${tag ? tag.name : ert.tagId}」${ert.note ? `（${ert.note}）` : ''}`,
      });
    }
  }
  return conflicts;
}

function checkConditionLimitConflict(dish, elderConditions, conditionLimitsMap) {
  const conflicts = [];
  for (const ec of elderConditions) {
    const limits = conditionLimitsMap[ec.conditionId] || [];
    for (const limit of limits) {
      const nutrientValue = getDishNutrient(dish, limit.nutrient);
      if (nutrientValue === null || nutrientValue === undefined) continue;
      const isOver = limit.limitType === 'MAX' && nutrientValue > limit.thresholdValue;
      const isUnder = limit.limitType === 'MIN' && nutrientValue < limit.thresholdValue;
      if (isOver || isUnder) {
        conflicts.push({
          type: CONFLICT_TYPES.CONDITION_LIMIT,
          severity: ec.severity || 'MODERATE',
          severityLevel: SEVERITY_LEVELS[ec.severity || 'MODERATE'] || 2,
          conditionId: ec.conditionId,
          conditionName: limit.conditionName || `慢病#${ec.conditionId}`,
          nutrient: limit.nutrient,
          limitType: limit.limitType,
          threshold: limit.thresholdValue,
          unit: limit.unit,
          actualValue: nutrientValue,
          message: `菜品「${dish.name}」${limit.nutrient}含量${nutrientValue}${limit.unit}，${limit.limitType === 'MAX' ? '超过' : '低于'}「${limit.conditionName || ec.conditionId}」${limit.limitType === 'MAX' ? '上限' : '下限'}${limit.thresholdValue}${limit.unit}${ec.note ? `（${ec.note}）` : ''}`,
        });
      }
    }
  }
  return conflicts;
}

function getDishNutrient(dish, nutrient) {
  const map = {
    calories: dish.caloriesKcal,
    calories_kcal: dish.caloriesKcal,
    protein: dish.proteinG,
    protein_g: dish.proteinG,
    fat: dish.fatG,
    fat_g: dish.fatG,
    carbs: dish.carbsG,
    carbs_g: dish.carbsG,
    sodium: dish.sodiumMg,
    sodium_mg: dish.sodiumMg,
    sugar: dish.sugarG,
    sugar_g: dish.sugarG,
    potassium: dish.potassiumMg,
    potassium_mg: dish.potassiumMg,
  };
  const key = nutrient.toLowerCase().replace(/[-_\s]/g, '_');
  return map[key] !== undefined ? map[key] : dish[nutrient];
}

function validateDishForElder({ dish, elder }) {
  const elderAllergens = elder.allergens || [];
  const elderRestrictedTags = elder.restrictedTags || [];
  const elderConditions = elder.conditions || [];
  const conditionLimitsMap = elder.conditionLimitsMap || {};

  const conflicts = [
    ...checkAllergenConflict(dish, elderAllergens),
    ...checkRestrictedTagConflict(dish, elderRestrictedTags),
    ...checkConditionLimitConflict(dish, elderConditions, conditionLimitsMap),
  ].sort((a, b) => b.severityLevel - a.severityLevel);

  const hasConflict = conflicts.length > 0;
  const hasAllergenConflict = conflicts.some(c => c.type === CONFLICT_TYPES.ALLERGEN);
  const hasHighSeverityConflict = conflicts.some(c => c.severityLevel >= 3);
  const blocked = hasAllergenConflict || hasHighSeverityConflict;

  return {
    isValid: !hasConflict,
    hasConflict,
    blocked,
    conflicts,
    warnings: conflicts.filter(c => c.severityLevel <= 2 && c.type !== CONFLICT_TYPES.ALLERGEN),
    errors: conflicts.filter(c => c.severityLevel >= 3 || c.type === CONFLICT_TYPES.ALLERGEN),
  };
}

function findAlternativeDishes({ targetDish, candidateDishes, elder, mealType }) {
  const candidates = candidateDishes.filter(d => {
    const result = validateDishForElder({ dish: d, elder });
    return result.isValid;
  });

  const sameType = candidates.filter(d => d.mealType === mealType || !d.mealType);

  return {
    alternatives: sameType,
    allValid: candidates,
    totalCount: candidateDishes.length,
    validCount: candidates.length,
    sameTypeCount: sameType.length,
  };
}

function buildAlternativeSuggestion({ dish, elder, allMealsOfType }) {
  const candidateDishes = allMealsOfType
    .filter(m => m.dish && m.id !== dish.mealId)
    .map(m => ({ ...m.dish, mealId: m.id, mealType: m.mealType, serveDate: m.serveDate }));

  const result = findAlternativeDishes({
    targetDish: { ...dish, mealId: dish.mealId },
    candidateDishes,
    elder,
    mealType: dish.mealType,
  });

  return {
    ...result,
    suggestions: (result.alternatives || []).slice(0, 5).map(d => ({
      mealId: d.mealId,
      dishId: d.id,
      dishName: d.name,
      serveDate: d.serveDate,
      mealType: d.mealType,
    })),
  };
}

function validateOrder({ elder, meal, allMealsOfType }) {
  const dish = meal.dish || { ...meal, name: meal.dishName };
  const validation = validateDishForElder({ dish, elder });

  if (!validation.hasConflict) {
    return { allowed: true, validation };
  }

  const alternatives = buildAlternativeSuggestion({
    dish: { ...dish, mealId: meal.id, mealType: meal.mealType, serveDate: meal.serveDate },
    elder,
    allMealsOfType,
  });

  return {
    allowed: !validation.blocked,
    validation,
    alternatives,
    reason: validation.conflicts.map(c => c.message).join('；'),
  };
}

module.exports = {
  CONFLICT_TYPES,
  SEVERITY_LEVELS,
  checkAllergenConflict,
  checkRestrictedTagConflict,
  checkConditionLimitConflict,
  getDishNutrient,
  validateDishForElder,
  findAlternativeDishes,
  buildAlternativeSuggestion,
  validateOrder,
};
