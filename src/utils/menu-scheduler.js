'use strict';

/**
 * 周菜单编排器 —— 纯逻辑模块，无副作用。
 * 约束：营养均衡、不重样、慢病友好比例、成本预算、当季优先、餐别匹配。
 * 编排策略可插拔，方便替换算法。
 */

const DAYS = 7;
const MEAL_TYPES = ['BREAKFAST', 'LUNCH', 'DINNER'];

const MEAL_NUTRITION_RATIO = {
  BREAKFAST: { calories: 0.30, protein: 0.25, fat: 0.25, carbs: 0.35, sodium: 0.25, sugar: 0.30 },
  LUNCH:     { calories: 0.40, protein: 0.40, fat: 0.40, carbs: 0.35, sodium: 0.40, sugar: 0.35 },
  DINNER:    { calories: 0.30, protein: 0.35, fat: 0.35, carbs: 0.30, sodium: 0.35, sugar: 0.35 },
};

const DEFAULT_CONSTRAINTS = {
  dailyCaloriesMin: 1100,
  dailyCaloriesMax: 1900,
  dailyProteinMin: 35,
  dailyProteinMax: 80,
  dailyFatMin: 25,
  dailyFatMax: 70,
  dailyCarbsMin: 120,
  dailyCarbsMax: 220,
  dailySodiumMax: 2200,
  dailySugarMax: 30,
  repeatWindowDays: 3,
  lowSugarRatio: 0.5,
  lowSodiumRatio: 0.4,
  seasonalBonus: 1.3,
  dishesPerMeal: 1,
};

const SCHEDULING_STRATEGIES = {
  GREEDY: 'greedy',
  RANDOM_GREEDY: 'randomGreedy',
  BACKTRACK: 'backtrack',
};

function getDateRange(weekStart) {
  const [y, m, d] = weekStart.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d));
  const dates = [];
  for (let i = 0; i < DAYS; i++) {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + i);
    dates.push(day.toISOString().split('T')[0]);
  }
  return dates;
}

function isDishLowSugar(dish) {
  return dish.sugarG !== undefined ? dish.sugarG <= 8 : true;
}

function isDishLowSodium(dish) {
  return dish.sodiumMg !== undefined ? dish.sodiumMg <= 450 : true;
}

function isDishLowFat(dish) {
  return dish.fatG !== undefined ? dish.fatG <= 20 : true;
}

function isDishLight(dish) {
  const tags = (dish.tags || []).map(t => t.name || '');
  const tagStr = tags.join(',') + ',' + (dish.name || '');
  const heavyKeywords = ['红烧', '炸', '烤', '辣', '麻', '酱', '卤', '猪脚', '肥肠', '肥肉'];
  const lightKeywords = ['清', '蒸', '粥', '汤', '炖', '时蔬', '杂粮', '拌', '煮'];
  let score = 0;
  for (const kw of heavyKeywords) if (tagStr.includes(kw)) score -= 2;
  for (const kw of lightKeywords) if (tagStr.includes(kw)) score += 2;
  if (isDishLowFat(dish)) score += 2;
  if ((dish.sodiumMg !== undefined) && dish.sodiumMg <= 250) score += 1;
  return score >= 2;
}

function isDishBreakfastFriendly(dish) {
  const tags = (dish.tags || []).map(t => t.name || '');
  const tagStr = tags.join(',') + ',' + (dish.name || '');
  const breakfastKeywords = ['粥', '包', '馒头', '面', '蛋', '奶', '豆浆', '汤', '杂粮', '早餐', '粥品', '包子', '花卷'];
  let score = 0;
  for (const kw of breakfastKeywords) if (tagStr.includes(kw)) score += 3;
  if (isDishLowSugar(dish)) score += 2;
  if ((dish.caloriesKcal !== undefined) && dish.caloriesKcal >= 250 && dish.caloriesKcal <= 550) score += 2;
  return score >= 2;
}

function scoreDish(dish, constraints, currentMonth, mealType, dayNutritionSoFar) {
  let score = 0;
  if (isDishLowSugar(dish)) score += 2;
  if (isDishLowSodium(dish)) score += 2;
  if (dish.isSeasonal) {
    const months = (dish.seasonMonths || '').split(',').map(Number);
    if (months.length === 0 || months.includes(currentMonth)) {
      score *= constraints.seasonalBonus;
    }
  }
  score -= (dish.costCents || 0) / 1000;

  if (mealType === 'BREAKFAST') {
    if (isDishBreakfastFriendly(dish)) score += 5;
  } else if (mealType === 'DINNER') {
    if (isDishLight(dish)) score += 4;
  } else if (mealType === 'LUNCH') {
    if ((dish.caloriesKcal !== undefined) && dish.caloriesKcal >= 400) score += 2;
    if ((dish.proteinG !== undefined) && dish.proteinG >= 15) score += 2;
  }

  if (dayNutritionSoFar) {
    const ratio = MEAL_NUTRITION_RATIO[mealType] || MEAL_NUTRITION_RATIO.LUNCH;
    const calBudget = constraints.dailyCaloriesMax * ratio.calories;
    const proBudget = constraints.dailyProteinMax * ratio.protein;
    const fatBudget = constraints.dailyFatMax * ratio.fat;
    const sodBudget = constraints.dailySodiumMax * ratio.sodium;
    const sugBudget = constraints.dailySugarMax * ratio.sugar;

    if (dish.caloriesKcal !== undefined) {
      const after = dayNutritionSoFar.caloriesKcal + dish.caloriesKcal;
      if (after > constraints.dailyCaloriesMax) score -= (after - constraints.dailyCaloriesMax) / 10;
      else if (dish.caloriesKcal > calBudget * 1.2) score -= 2;
    }
    if (dish.proteinG !== undefined) {
      const after = dayNutritionSoFar.proteinG + Number(dish.proteinG);
      if (after > constraints.dailyProteinMax) score -= 3;
      else if (dish.proteinG > proBudget * 1.3) score -= 1;
    }
    if (dish.fatG !== undefined) {
      const after = dayNutritionSoFar.fatG + Number(dish.fatG);
      if (after > constraints.dailyFatMax) score -= 3;
      else if (dish.fatG > fatBudget * 1.3) score -= 1;
    }
    if (dish.sodiumMg !== undefined) {
      const after = dayNutritionSoFar.sodiumMg + dish.sodiumMg;
      if (after > constraints.dailySodiumMax) score -= 4;
      else if (dish.sodiumMg > sodBudget * 1.2) score -= 2;
    }
    if (dish.sugarG !== undefined) {
      const after = dayNutritionSoFar.sugarG + Number(dish.sugarG);
      if (after > constraints.dailySugarMax) score -= 4;
      else if (dish.sugarG > sugBudget * 1.2) score -= 2;
    }
  }

  return score;
}

function sumNutrition(dishes) {
  return dishes.reduce((acc, d) => ({
    caloriesKcal: acc.caloriesKcal + (d.caloriesKcal || 0),
    proteinG: acc.proteinG + Number(d.proteinG || 0),
    fatG: acc.fatG + Number(d.fatG || 0),
    carbsG: acc.carbsG + Number(d.carbsG || 0),
    sodiumMg: acc.sodiumMg + (d.sodiumMg || 0),
    sugarG: acc.sugarG + Number(d.sugarG || 0),
    potassiumMg: acc.potassiumMg + (d.potassiumMg || 0),
    costCents: acc.costCents + (d.costCents || 0),
  }), { caloriesKcal: 0, proteinG: 0, fatG: 0, carbsG: 0, sodiumMg: 0, sugarG: 0, potassiumMg: 0, costCents: 0 });
}

function willExceedDailyLimits(dish, dayNutritionSoFar, constraints) {
  if (dish.caloriesKcal !== undefined && dayNutritionSoFar.caloriesKcal + dish.caloriesKcal > constraints.dailyCaloriesMax * 1.15) return true;
  if (dish.proteinG !== undefined && dayNutritionSoFar.proteinG + Number(dish.proteinG) > constraints.dailyProteinMax * 1.2) return true;
  if (dish.fatG !== undefined && dayNutritionSoFar.fatG + Number(dish.fatG) > constraints.dailyFatMax * 1.2) return true;
  if (dish.sodiumMg !== undefined && dayNutritionSoFar.sodiumMg + dish.sodiumMg > constraints.dailySodiumMax * 1.15) return true;
  if (dish.sugarG !== undefined && dayNutritionSoFar.sugarG + Number(dish.sugarG) > constraints.dailySugarMax * 1.2) return true;
  return false;
}

function checkDailyNutrition(nutrition, constraints) {
  const violations = [];
  if (nutrition.caloriesKcal < constraints.dailyCaloriesMin) {
    violations.push({ type: 'calories', direction: 'low', actual: nutrition.caloriesKcal, min: constraints.dailyCaloriesMin });
  }
  if (nutrition.caloriesKcal > constraints.dailyCaloriesMax) {
    violations.push({ type: 'calories', direction: 'high', actual: nutrition.caloriesKcal, max: constraints.dailyCaloriesMax });
  }
  if (nutrition.proteinG < constraints.dailyProteinMin) {
    violations.push({ type: 'protein', direction: 'low', actual: nutrition.proteinG, min: constraints.dailyProteinMin });
  }
  if (nutrition.proteinG > constraints.dailyProteinMax) {
    violations.push({ type: 'protein', direction: 'high', actual: nutrition.proteinG, max: constraints.dailyProteinMax });
  }
  if (nutrition.fatG < constraints.dailyFatMin) {
    violations.push({ type: 'fat', direction: 'low', actual: nutrition.fatG, min: constraints.dailyFatMin });
  }
  if (nutrition.fatG > constraints.dailyFatMax) {
    violations.push({ type: 'fat', direction: 'high', actual: nutrition.fatG, max: constraints.dailyFatMax });
  }
  if (nutrition.carbsG < constraints.dailyCarbsMin) {
    violations.push({ type: 'carbs', direction: 'low', actual: nutrition.carbsG, min: constraints.dailyCarbsMin });
  }
  if (nutrition.carbsG > constraints.dailyCarbsMax) {
    violations.push({ type: 'carbs', direction: 'high', actual: nutrition.carbsG, max: constraints.dailyCarbsMax });
  }
  if (nutrition.sodiumMg > constraints.dailySodiumMax) {
    violations.push({ type: 'sodium', direction: 'high', actual: nutrition.sodiumMg, max: constraints.dailySodiumMax });
  }
  if (nutrition.sugarG > constraints.dailySugarMax) {
    violations.push({ type: 'sugar', direction: 'high', actual: nutrition.sugarG, max: constraints.dailySugarMax });
  }
  return violations;
}

function checkRepetition(dishId, scheduledDishes, dateIndex, mealType, constraints) {
  const start = Math.max(0, dateIndex - constraints.repeatWindowDays);
  for (let i = start; i <= dateIndex; i++) {
    for (const mt of MEAL_TYPES) {
      if (i === dateIndex && mt === mealType) continue;
      if (scheduledDishes[i] && scheduledDishes[i][mt]) {
        if (scheduledDishes[i][mt].some(d => d.id === dishId)) {
          return { violated: true, repeatedAt: i, window: constraints.repeatWindowDays };
        }
      }
    }
  }
  return { violated: false };
}

function checkChronicRatio(allScheduled, constraints) {
  const issues = [];
  const allDishes = [];
  for (let i = 0; i < DAYS; i++) {
    for (const mt of MEAL_TYPES) {
      if (allScheduled[i] && allScheduled[i][mt]) {
        allDishes.push(...allScheduled[i][mt]);
      }
    }
  }
  if (allDishes.length === 0) return issues;

  const lowSugarCount = allDishes.filter(isDishLowSugar).length;
  const lowSodiumCount = allDishes.filter(isDishLowSodium).length;
  const lowSugarActual = lowSugarCount / allDishes.length;
  const lowSodiumActual = lowSodiumCount / allDishes.length;

  if (lowSugarActual < constraints.lowSugarRatio) {
    issues.push({
      type: 'lowSugarRatio',
      actual: lowSugarActual,
      required: constraints.lowSugarRatio,
      missing: Math.ceil((constraints.lowSugarRatio - lowSugarActual) * allDishes.length),
      detail: `低糖比例不达标：需要${Math.round(constraints.lowSugarRatio * 100)}%，实际${Math.round(lowSugarActual * 100)}%，还差${Math.ceil((constraints.lowSugarRatio - lowSugarActual) * allDishes.length)}道低糖菜品`,
    });
  }
  if (lowSodiumActual < constraints.lowSodiumRatio) {
    issues.push({
      type: 'lowSodiumRatio',
      actual: lowSodiumActual,
      required: constraints.lowSodiumRatio,
      missing: Math.ceil((constraints.lowSodiumRatio - lowSodiumActual) * allDishes.length),
      detail: `低钠比例不达标：需要${Math.round(constraints.lowSodiumRatio * 100)}%，实际${Math.round(lowSodiumActual * 100)}%，还差${Math.ceil((constraints.lowSodiumRatio - lowSodiumActual) * allDishes.length)}道低钠菜品`,
    });
  }
  return issues;
}

function checkBudget(allScheduled, budgetCents) {
  let total = 0;
  for (let i = 0; i < DAYS; i++) {
    for (const mt of MEAL_TYPES) {
      if (allScheduled[i] && allScheduled[i][mt]) {
        total += allScheduled[i][mt].reduce((s, d) => s + (d.costCents || 0), 0);
      }
    }
  }
  return {
    totalCents: total,
    budgetCents,
    overBudget: total > budgetCents,
    delta: total - budgetCents,
  };
}

function buildSchedulingContext(options) {
  const constraints = { ...DEFAULT_CONSTRAINTS, ...(options.constraints || {}) };
  const currentMonth = new Date(options.weekStart).getMonth() + 1;

  const availableDishes = (options.availableDishes || []).map(d => ({
    ...d,
    _baseScore: scoreDish(d, constraints, currentMonth),
  }));

  const dates = getDateRange(options.weekStart);

  return {
    constraints,
    availableDishes,
    dates,
    weekStart: options.weekStart,
    weekEnd: dates[dates.length - 1],
    budgetCents: options.budgetCents || 0,
    canteenId: options.canteenId,
    currentMonth,
  };
}

function countChronicRatio(scheduled) {
  const allDishes = [];
  for (let i = 0; i < DAYS; i++) {
    for (const mt of MEAL_TYPES) {
      if (scheduled[i] && scheduled[i][mt]) {
        allDishes.push(...scheduled[i][mt]);
      }
    }
  }
  if (allDishes.length === 0) return { lowSugar: 0, lowSodium: 0, total: 0 };
  return {
    lowSugar: allDishes.filter(isDishLowSugar).length / allDishes.length,
    lowSodium: allDishes.filter(isDishLowSodium).length / allDishes.length,
    total: allDishes.length,
  };
}

function replaceWorstViolations(ctx, scheduled, dailyNutrition) {
  const { constraints, availableDishes, dates, currentMonth } = ctx;
  let improved = true;
  let iterations = 0;
  const maxIter = 20;

  while (improved && iterations < maxIter) {
    improved = false;
    iterations++;

    for (let dayIdx = 0; dayIdx < DAYS; dayIdx++) {
      for (const mealType of MEAL_TYPES) {
        const mealDishes = scheduled[dayIdx]?.[mealType] || [];
        if (mealDishes.length === 0) continue;

        for (let i = 0; i < mealDishes.length; i++) {
          const currentDish = mealDishes[i];
          const currentNut = sumNutrition([currentDish]);

          const nutritionWithout = { ...dailyNutrition[dayIdx] };
          for (const k of Object.keys(nutritionWithout)) {
            nutritionWithout[k] -= currentNut[k] || 0;
          }

          const scoredCandidates = availableDishes
            .filter(d => d.id !== currentDish.id)
            .map(d => ({
              ...d,
              _score: d._baseScore + scoreDish(d, constraints, currentMonth, mealType, nutritionWithout),
            }))
            .sort((a, b) => b._score - a._score);

          const candidates = scoredCandidates.filter(d => {
            if (mealDishes.some(md => md.id === d.id)) return false;
            const saved = scheduled[dayIdx][mealType][i];
            scheduled[dayIdx][mealType][i] = null;
            const rep = checkRepetition(d.id, scheduled, dayIdx, mealType, constraints);
            scheduled[dayIdx][mealType][i] = saved;
            if (rep.violated) return false;
            if (willExceedDailyLimits(d, nutritionWithout, constraints)) return false;
            return true;
          });

          if (candidates.length === 0) continue;

          const oldRatio = countChronicRatio(scheduled);
          const oldNutrition = { ...dailyNutrition[dayIdx] };
          const oldViolations = checkDailyNutrition(oldNutrition, constraints).length;

          const oldScore = (isDishLowSugar(currentDish) ? 1 : 0) + (isDishLowSodium(currentDish) ? 1 : 0);
          const best = candidates[0];
          const newScore = (isDishLowSugar(best) ? 1 : 0) + (isDishLowSodium(best) ? 1 : 0);

          const newNut = sumNutrition([best]);
          const newNutrition = { ...dailyNutrition[dayIdx] };
          for (const k of Object.keys(newNutrition)) {
            newNutrition[k] = newNutrition[k] - currentNut[k] + newNut[k];
          }
          const newViolations = checkDailyNutrition(newNutrition, constraints).length;

          mealDishes[i] = best;
          const newRatio = countChronicRatio(scheduled);
          mealDishes[i] = currentDish;

          const chronicBetter = (newRatio.lowSugar >= oldRatio.lowSugar && newRatio.lowSodium >= oldRatio.lowSodium)
            && (newRatio.lowSugar > oldRatio.lowSugar || newRatio.lowSodium > oldRatio.lowSodium);
          const violationBetter = newViolations < oldViolations;
          const scoreBetter = newScore > oldScore;

          if (chronicBetter || violationBetter || scoreBetter) {
            mealDishes[i] = best;
            for (const k of Object.keys(dailyNutrition[dayIdx])) {
              dailyNutrition[dayIdx][k] = dailyNutrition[dayIdx][k] - currentNut[k] + newNut[k];
            }
            improved = true;
          }
        }
      }
    }
  }
  return scheduled;
}

function scheduleGreedy(ctx) {
  const { constraints, availableDishes, dates, currentMonth } = ctx;
  const scheduled = Array(DAYS).fill(null).map(() => ({}));
  const dailyNutrition = Array(DAYS).fill(null).map(() => ({
    caloriesKcal: 0, proteinG: 0, fatG: 0, carbsG: 0, sodiumMg: 0, sugarG: 0, potassiumMg: 0, costCents: 0,
  }));
  const blockingIssues = [];
  const usedInCycle = new Set();

  const totalSlots = DAYS * MEAL_TYPES.length * constraints.dishesPerMeal;
  const lowSugarNeed = Math.ceil(totalSlots * constraints.lowSugarRatio);
  const lowSodiumNeed = Math.ceil(totalSlots * constraints.lowSodiumRatio);
  let lowSugarUsed = 0;
  let lowSodiumUsed = 0;

  for (let dayIdx = 0; dayIdx < DAYS; dayIdx++) {
    for (const mealType of MEAL_TYPES) {
      const mealDishes = [];
      let attempts = 0;
      const maxAttempts = availableDishes.length * 4;

      while (mealDishes.length < constraints.dishesPerMeal && attempts < maxAttempts) {
        attempts++;
        const nutritionSoFar = dailyNutrition[dayIdx];
        const remainingSlots = totalSlots - (dayIdx * MEAL_TYPES.length + MEAL_TYPES.indexOf(mealType)) * constraints.dishesPerMeal - mealDishes.length;
        const needLowSugar = lowSugarUsed < lowSugarNeed - remainingSlots + 1;
        const needLowSodium = lowSodiumUsed < lowSodiumNeed - remainingSlots + 1;

        const scoredCandidates = availableDishes
          .map(d => {
            let bonus = 0;
            if (needLowSugar && isDishLowSugar(d)) bonus += 15;
            if (needLowSodium && isDishLowSodium(d)) bonus += 15;
            if (isDishLowSugar(d)) bonus += 3;
            if (isDishLowSodium(d)) bonus += 3;
            return {
              ...d,
              _score: d._baseScore + scoreDish(d, constraints, currentMonth, mealType, nutritionSoFar) + bonus,
            };
          })
          .sort((a, b) => b._score - a._score);

        let candidates = scoredCandidates.filter(d => {
          if (mealDishes.some(md => md.id === d.id)) return false;
          const rep = checkRepetition(d.id, scheduled, dayIdx, mealType, constraints);
          if (rep.violated) return false;
          if (willExceedDailyLimits(d, nutritionSoFar, constraints)) return false;
          return true;
        });

        if (needLowSugar || needLowSodium) {
          const priorityCandidates = candidates.filter(d =>
            (!needLowSugar || isDishLowSugar(d)) && (!needLowSodium || isDishLowSodium(d)));
          if (priorityCandidates.length > 0) {
            candidates = priorityCandidates;
          }
        }

        if (candidates.length === 0) {
          const softCandidates = scoredCandidates.filter(d => {
            if (mealDishes.some(md => md.id === d.id)) return false;
            const rep = checkRepetition(d.id, scheduled, dayIdx, mealType, constraints);
            if (rep.violated) return false;
            return true;
          });

          if (softCandidates.length === 0) {
            blockingIssues.push({
              type: 'no_available_dishes',
              day: dates[dayIdx],
              mealType,
              detail: `${dates[dayIdx]} ${mealType === 'BREAKFAST' ? '早餐' : mealType === 'LUNCH' ? '午餐' : '晚餐'}无可用菜品（全部菜品在${constraints.repeatWindowDays}天重复窗口内或已选）`,
            });
            break;
          } else {
            const candidate = softCandidates[0];
            usedInCycle.add(candidate.id);
            mealDishes.push(candidate);
            if (isDishLowSugar(candidate)) lowSugarUsed++;
            if (isDishLowSodium(candidate)) lowSodiumUsed++;
            const nutAdd = sumNutrition([candidate]);
            for (const k of Object.keys(dailyNutrition[dayIdx])) {
              dailyNutrition[dayIdx][k] += nutAdd[k] || 0;
            }
            continue;
          }
        }

        let candidate;
        const freshCandidates = candidates.filter(d => !usedInCycle.has(d.id));
        if (freshCandidates.length > 0) {
          candidate = freshCandidates[0];
        } else {
          candidate = candidates[0];
        }
        usedInCycle.add(candidate.id);
        mealDishes.push(candidate);
        if (isDishLowSugar(candidate)) lowSugarUsed++;
        if (isDishLowSodium(candidate)) lowSodiumUsed++;
        const nutAdd = sumNutrition([candidate]);
        for (const k of Object.keys(dailyNutrition[dayIdx])) {
          dailyNutrition[dayIdx][k] += nutAdd[k] || 0;
        }
      }

      scheduled[dayIdx][mealType] = mealDishes;
    }
    if (dayIdx % constraints.repeatWindowDays === constraints.repeatWindowDays - 1) {
      usedInCycle.clear();
    }
  }

  const improved = replaceWorstViolations(ctx, scheduled, dailyNutrition);
  return { scheduled: improved, blockingIssues };
}

function scheduleRandomGreedy(ctx) {
  const ctxCopy = {
    ...ctx,
    availableDishes: [...ctx.availableDishes].map(d => ({
      ...d,
      _score: d._score + Math.random() * 0.5,
    })).sort((a, b) => b._score - a._score),
  };
  return scheduleGreedy(ctxCopy);
}

function evaluateSchedule(scheduled, ctx) {
  const { constraints, budgetCents, dates } = ctx;
  const evaluation = {
    dailyNutrition: [],
    dailyViolations: [],
    weeklySummary: null,
    chronicIssues: [],
    budgetCheck: null,
    overallScore: 0,
  };

  let weeklyNutrition = { caloriesKcal: 0, proteinG: 0, fatG: 0, carbsG: 0, sodiumMg: 0, sugarG: 0, potassiumMg: 0, costCents: 0 };

  for (let i = 0; i < DAYS; i++) {
    const dayDishes = [];
    for (const mt of MEAL_TYPES) {
      if (scheduled[i] && scheduled[i][mt]) {
        dayDishes.push(...scheduled[i][mt]);
      }
    }
    const nutrition = sumNutrition(dayDishes);
    weeklyNutrition = sumNutrition([weeklyNutrition, nutrition]);
    const violations = checkDailyNutrition(nutrition, constraints);
    evaluation.dailyNutrition.push({ date: dates[i], ...nutrition });
    evaluation.dailyViolations.push({ date: dates[i], violations });
  }

  evaluation.weeklySummary = weeklyNutrition;
  evaluation.chronicIssues = checkChronicRatio(scheduled, constraints);
  evaluation.budgetCheck = checkBudget(scheduled, budgetCents);

  const totalViolations = evaluation.dailyViolations.reduce((s, d) => s + d.violations.length, 0);
  evaluation.overallScore = Math.max(0, 100 - totalViolations * 5 - evaluation.chronicIssues.length * 10 - (evaluation.budgetCheck.overBudget ? 20 : 0));

  return evaluation;
}

function generateWeeklyMenu(options) {
  const ctx = buildSchedulingContext(options);
  const strategy = options.strategy || SCHEDULING_STRATEGIES.GREEDY;

  if (ctx.availableDishes.length === 0) {
    return {
      success: false,
      menu: null,
      blockingIssues: [{ type: 'no_dishes', detail: '菜品库为空，无法编排' }],
      evaluation: null,
    };
  }

  let scheduler;
  switch (strategy) {
    case SCHEDULING_STRATEGIES.RANDOM_GREEDY:
      scheduler = scheduleRandomGreedy;
      break;
    case SCHEDULING_STRATEGIES.BACKTRACK:
      scheduler = scheduleGreedy;
      break;
    default:
      scheduler = scheduleGreedy;
  }

  const { scheduled, blockingIssues } = scheduler(ctx);
  const evaluation = evaluateSchedule(scheduled, ctx);

  const allBlocking = [
    ...blockingIssues,
    ...evaluation.chronicIssues.map(i => ({ type: i.type, detail: `${i.type}不达标：需要${Math.round(i.required * 100)}%，实际${Math.round(i.actual * 100)}%，还差${i.missing}道` })),
    ...(evaluation.budgetCheck.overBudget ? [{ type: 'budget', detail: `超出预算${evaluation.budgetCheck.delta / 100}元` }] : []),
    ...evaluation.dailyViolations.flatMap((d, idx) =>
      d.violations.map(v => ({ type: 'nutrition', day: ctx.dates[idx], mealType: 'daily', detail: `${ctx.dates[idx]} ${v.type}${v.direction === 'high' ? '过高' : '过低'}：${v.actual}${v.max ? `，上限${v.max}` : `，下限${v.min}`}` }))
    ),
  ];

  const HARD_BLOCK_TYPES = ['no_available_dishes', 'no_dishes'];
  const success = allBlocking.length === 0 ||
    (options.allowPartial && allBlocking.every(b => !HARD_BLOCK_TYPES.includes(b.type)));

  const items = [];
  for (let dayIdx = 0; dayIdx < DAYS; dayIdx++) {
    for (const mealType of MEAL_TYPES) {
      const dishes = scheduled[dayIdx]?.[mealType] || [];
      dishes.forEach((dish, sortOrder) => {
        items.push({
          serveDate: ctx.dates[dayIdx],
          mealType,
          dishId: dish.id,
          dishName: dish.name,
          sortOrder,
        });
      });
    }
  }

  return {
    success,
    strategy,
    menu: {
      canteenId: ctx.canteenId,
      weekStart: ctx.weekStart,
      weekEnd: ctx.weekEnd,
      budgetCents: ctx.budgetCents,
      items,
    },
    blockingIssues: allBlocking,
    evaluation,
  };
}

module.exports = {
  SCHEDULING_STRATEGIES,
  DEFAULT_CONSTRAINTS,
  DAYS,
  MEAL_TYPES,
  getDateRange,
  isDishLowSugar,
  isDishLowSodium,
  scoreDish,
  sumNutrition,
  checkDailyNutrition,
  checkRepetition,
  checkChronicRatio,
  checkBudget,
  buildSchedulingContext,
  scheduleGreedy,
  scheduleRandomGreedy,
  evaluateSchedule,
  generateWeeklyMenu,
};
