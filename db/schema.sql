-- 社区长者助餐运营管理平台 表结构（全程 utf8mb4，确保中文正常）
-- 建表顺序：按外键依赖排序，避免 MySQL 初始化时 FK 报错
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  username      VARCHAR(64) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  name          VARCHAR(64) NOT NULL,
  role          VARCHAR(16) NOT NULL DEFAULT 'VIEWER',
  status        VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 助餐点（社区食堂）
CREATE TABLE IF NOT EXISTS canteens (
  id          INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code        VARCHAR(32) NOT NULL UNIQUE,
  name        VARCHAR(128) NOT NULL,
  district    VARCHAR(64) NOT NULL,
  address     VARCHAR(255) NOT NULL DEFAULT '',
  capacity    INT NOT NULL DEFAULT 0,
  status      VARCHAR(16) NOT NULL DEFAULT 'OPEN',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 长者档案
CREATE TABLE IF NOT EXISTS elders (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code          VARCHAR(32) NOT NULL UNIQUE,
  name          VARCHAR(64) NOT NULL,
  gender        VARCHAR(8) NOT NULL DEFAULT 'U',
  age           INT NOT NULL DEFAULT 0,
  phone         VARCHAR(32) NOT NULL DEFAULT '',
  subsidy_level VARCHAR(8) NOT NULL DEFAULT 'C',
  dietary       VARCHAR(255) NOT NULL DEFAULT '',
  canteen_id    INT UNSIGNED NULL,
  status        VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_elder_canteen FOREIGN KEY (canteen_id) REFERENCES canteens(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==================== 菜品与营养（先于 meals 建表，满足 FK 依赖） ====================

-- 过敏原类型字典
CREATE TABLE IF NOT EXISTS allergens (
  id         INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code       VARCHAR(32) NOT NULL UNIQUE,
  name       VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 菜品标签（食材类别：肉类、蔬菜、豆制品等）
CREATE TABLE IF NOT EXISTS dish_tags (
  id         INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code       VARCHAR(32) NOT NULL UNIQUE,
  name       VARCHAR(64) NOT NULL,
  category   VARCHAR(32) NOT NULL DEFAULT 'INGREDIENT',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 菜品库（带营养成分、成本、当季标记）
CREATE TABLE IF NOT EXISTS dishes (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code          VARCHAR(32) NOT NULL UNIQUE,
  name          VARCHAR(128) NOT NULL,
  description   VARCHAR(500) NOT NULL DEFAULT '',
  calories_kcal INT NOT NULL DEFAULT 0,
  protein_g     DECIMAL(8,2) NOT NULL DEFAULT 0,
  fat_g         DECIMAL(8,2) NOT NULL DEFAULT 0,
  carbs_g       DECIMAL(8,2) NOT NULL DEFAULT 0,
  sodium_mg     INT NOT NULL DEFAULT 0,
  sugar_g       DECIMAL(8,2) NOT NULL DEFAULT 0,
  potassium_mg  INT NOT NULL DEFAULT 0,
  cost_cents    INT NOT NULL DEFAULT 0,
  is_seasonal   TINYINT(1) NOT NULL DEFAULT 1,
  season_months VARCHAR(32) NOT NULL DEFAULT '',
  status        VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_dish_status (status),
  INDEX idx_dish_seasonal (is_seasonal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 菜品-过敏原关联
CREATE TABLE IF NOT EXISTS dish_allergens (
  dish_id    INT UNSIGNED NOT NULL,
  allergen_id INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (dish_id, allergen_id),
  CONSTRAINT fk_da_dish FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
  CONSTRAINT fk_da_allergen FOREIGN KEY (allergen_id) REFERENCES allergens(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 菜品-标签关联
CREATE TABLE IF NOT EXISTS dish_tag_relations (
  dish_id    INT UNSIGNED NOT NULL,
  tag_id     INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (dish_id, tag_id),
  CONSTRAINT fk_dtr_dish FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
  CONSTRAINT fk_dtr_tag FOREIGN KEY (tag_id) REFERENCES dish_tags(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 餐次（某助餐点某日某餐别提供的菜品，关联菜品库）
CREATE TABLE IF NOT EXISTS meals (
  id          INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  dish_id     INT UNSIGNED NULL,
  canteen_id  INT UNSIGNED NOT NULL,
  serve_date  DATE NOT NULL,
  meal_type   VARCHAR(16) NOT NULL DEFAULT 'LUNCH',
  dish_name   VARCHAR(128) NOT NULL,
  price_cents INT NOT NULL DEFAULT 0,
  status      VARCHAR(16) NOT NULL DEFAULT 'PUBLISHED',
  created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_meal_canteen FOREIGN KEY (canteen_id) REFERENCES canteens(id) ON DELETE CASCADE,
  CONSTRAINT fk_meal_dish FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE SET NULL,
  INDEX idx_meal_date (serve_date),
  INDEX idx_meal_canteen (canteen_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 订餐
CREATE TABLE IF NOT EXISTS orders (
  id           INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  elder_id     INT UNSIGNED NOT NULL,
  meal_id      INT UNSIGNED NOT NULL,
  dining_type  VARCHAR(16) NOT NULL DEFAULT 'DINE_IN',
  qty          INT NOT NULL DEFAULT 1,
  amount_cents INT NOT NULL DEFAULT 0,
  subsidy_cents INT NOT NULL DEFAULT 0,
  pay_cents    INT NOT NULL DEFAULT 0,
  status       VARCHAR(16) NOT NULL DEFAULT 'RESERVED',
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_order_elder FOREIGN KEY (elder_id) REFERENCES elders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_meal FOREIGN KEY (meal_id) REFERENCES meals(id) ON DELETE CASCADE,
  INDEX idx_order_status (status),
  INDEX idx_order_elder (elder_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==================== 长者饮食限制 ====================

-- 慢病类型字典
CREATE TABLE IF NOT EXISTS chronic_conditions (
  id         INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  code       VARCHAR(32) NOT NULL UNIQUE,
  name       VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 慢病-饮食红线标准
CREATE TABLE IF NOT EXISTS condition_diet_limits (
  id             INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  condition_id   INT UNSIGNED NOT NULL,
  nutrient       VARCHAR(32) NOT NULL,
  limit_type     VARCHAR(16) NOT NULL DEFAULT 'MAX',
  threshold_value DECIMAL(10,2) NOT NULL,
  unit           VARCHAR(16) NOT NULL,
  description    VARCHAR(255) NOT NULL DEFAULT '',
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_cdl_condition FOREIGN KEY (condition_id) REFERENCES chronic_conditions(id) ON DELETE CASCADE,
  UNIQUE KEY uk_condition_nutrient (condition_id, nutrient)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 长者-过敏原忌口
CREATE TABLE IF NOT EXISTS elder_allergens (
  elder_id   INT UNSIGNED NOT NULL,
  allergen_id INT UNSIGNED NOT NULL,
  severity   VARCHAR(16) NOT NULL DEFAULT 'MODERATE',
  note       VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (elder_id, allergen_id),
  CONSTRAINT fk_ea_elder FOREIGN KEY (elder_id) REFERENCES elders(id) ON DELETE CASCADE,
  CONSTRAINT fk_ea_allergen FOREIGN KEY (allergen_id) REFERENCES allergens(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 长者-忌口食材/标签
CREATE TABLE IF NOT EXISTS elder_restricted_tags (
  elder_id   INT UNSIGNED NOT NULL,
  tag_id     INT UNSIGNED NOT NULL,
  note       VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (elder_id, tag_id),
  CONSTRAINT fk_ert_elder FOREIGN KEY (elder_id) REFERENCES elders(id) ON DELETE CASCADE,
  CONSTRAINT fk_ert_tag FOREIGN KEY (tag_id) REFERENCES dish_tags(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 长者-慢病记录
CREATE TABLE IF NOT EXISTS elder_conditions (
  elder_id     INT UNSIGNED NOT NULL,
  condition_id INT UNSIGNED NOT NULL,
  severity     VARCHAR(16) NOT NULL DEFAULT 'MODERATE',
  note         VARCHAR(255) NOT NULL DEFAULT '',
  created_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (elder_id, condition_id),
  CONSTRAINT fk_ec_elder FOREIGN KEY (elder_id) REFERENCES elders(id) ON DELETE CASCADE,
  CONSTRAINT fk_ec_condition FOREIGN KEY (condition_id) REFERENCES chronic_conditions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==================== 周菜单 ====================

-- 周菜单主表
CREATE TABLE IF NOT EXISTS weekly_menus (
  id             INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  canteen_id     INT UNSIGNED NOT NULL,
  week_start     DATE NOT NULL,
  week_end       DATE NOT NULL,
  budget_cents   INT NOT NULL DEFAULT 0,
  status         VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
  generated_by   INT UNSIGNED NULL,
  note           VARCHAR(500) NOT NULL DEFAULT '',
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_wm_canteen FOREIGN KEY (canteen_id) REFERENCES canteens(id) ON DELETE CASCADE,
  CONSTRAINT fk_wm_user FOREIGN KEY (generated_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uk_canteen_week (canteen_id, week_start),
  INDEX idx_wm_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 周菜单明细
CREATE TABLE IF NOT EXISTS weekly_menu_items (
  id            INT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  menu_id       INT UNSIGNED NOT NULL,
  serve_date    DATE NOT NULL,
  meal_type     VARCHAR(16) NOT NULL DEFAULT 'LUNCH',
  dish_id       INT UNSIGNED NOT NULL,
  sort_order    INT NOT NULL DEFAULT 0,
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_wmi_menu FOREIGN KEY (menu_id) REFERENCES weekly_menus(id) ON DELETE CASCADE,
  CONSTRAINT fk_wmi_dish FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
  INDEX idx_wmi_date (serve_date),
  UNIQUE KEY uk_menu_date_type_dish (menu_id, serve_date, meal_type, dish_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
