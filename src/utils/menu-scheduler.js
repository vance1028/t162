'use strict';

/**
 * 周菜单编排器 —— 纯逻辑模块，无副作用。
 * 约束：营养均衡、不重样、慢病友好比例、成本预算、当季优先。
 * 编排策略可插拔，方便替换算法。
 */

const DAYS = 7;
const MEAL_TYPES = ['BREAKFAST', 'LUNCH', 'DINNER'];

const DEFAULT_CONSTRAINTS = {
  dailyCaloriesMin: 1200,
  dailyCaloriesMax: 1800,
  dailyProteinMin: 40,
  dailyProteinMax: 70,
  dailyFatMin: 30,
  dailyFatMax: 60,
  dailyCarbsMin: 130,
  dailyCarbsMax: 200,
  dailySodiumMax: 2000,
  dailySugarMax: 25,
  repeatWindowDays: 3,
  lowSugarRatio: 0.6,
  lowSodiumRatio: 0.5,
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
  return dish.sugarG !== undefined ? dish.sugarG <= 5 : true;
}

function isDishLowSodium(dish) {
  return dish.sodiumMg !== undefined ? dish.sodiumMg <= 300 : true;
}

function scoreDish(dish, constraints, currentMonth) {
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
    });
  }
  if (lowSodiumActual < constraints.lowSodiumRatio) {
    issues.push({
      type: 'lowSodiumRatio',
      actual: lowSodiumActual,
      required: constraints.lowSodiumRatio,
      missing: Math.ceil((constraints.lowSodiumRatio - lowSodiumActual) * allDishes.length),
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
    _score: scoreDish(d, constraints, currentMonth),
  })).sort((a, b) => b._score - a._score);

  const dates = getDateRange(options.weekStart);

  return {
    constraints,
    availableDishes,
    dates,
    weekStart: options.weekStart,
    weekEnd: dates[dates.length - 1],
    budgetCents: options.budgetCents || 0,
    canteenId: options.canteenId,
  };
}

function scheduleGreedy(ctx) {
  const { constraints, availableDishes, dates } = ctx;
  const scheduled = Array(DAYS).fill(null).map(() => ({}));
  const blockingIssues = [];
  const usedInCycle = new Set();

  for (let dayIdx = 0; dayIdx < DAYS; dayIdx++) {
    for (const mealType of MEAL_TYPES) {
      const mealDishes = [];
      let attempts = 0;
      const maxAttempts = availableDishes.length * 2;

      while (mealDishes.length < constraints.dishesPerMeal && attempts < maxAttempts) {
        attempts++;
        const candidates = availableDishes.filter(d => {
          if (mealDishes.some(md => md.id === d.id)) return false;
          const rep = checkRepetition(d.id, scheduled, dayIdx, mealType, constraints);
          if (rep.violated) return false;
          return true;
        });

        if (candidates.length === 0) {
          blockingIssues.push({
            day: dates[dayIdx],
            mealType,
            issue: 'no_available_dishes',
            detail: `无可用菜品（可能全部在${constraints.repeatWindowDays}天重复窗口内）`,
          });
          break;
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
      }

      scheduled[dayIdx][mealType] = mealDishes;
    }
    if (dayIdx % constraints.repeatWindowDays === constraints.repeatWindowDays - 1) {
      usedInCycle.clear();
    }
  }

  return { scheduled, blockingIssues };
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
