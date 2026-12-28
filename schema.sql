PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL CHECK (plan_id IN ('12h','1d','7d','30d')),
  amount_uzs INTEGER NOT NULL CHECK (amount_uzs > 0),
  amount_tiyin INTEGER NOT NULL CHECK (amount_tiyin > 0),
  promo_code TEXT,
  discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  status TEXT NOT NULL CHECK (status IN ('pending','processing','paid','cancelled','refunded')),
  transaction_id TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payme_transactions (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  amount_tiyin INTEGER NOT NULL,
  create_time INTEGER NOT NULL,
  perform_time INTEGER NOT NULL DEFAULT 0,
  cancel_time INTEGER NOT NULL DEFAULT 0,
  state INTEGER NOT NULL,
  reason INTEGER,
  granted INTEGER NOT NULL DEFAULT 0,
  account_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payme_transactions_order ON payme_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_payme_transactions_time ON payme_transactions(create_time);

CREATE TABLE IF NOT EXISTS plan_grants (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','refunded','revoked')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plan_grants_user_expiry ON plan_grants(user_id, status, expires_at);

CREATE TABLE IF NOT EXISTS video_tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  external_task_id TEXT NOT NULL UNIQUE,
  kling_task_id TEXT UNIQUE,
  task_type TEXT NOT NULL CHECK (task_type IN ('text2video','image2video')),
  status TEXT NOT NULL,
  prompt TEXT NOT NULL,
  result_url TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_video_tasks_user_created ON video_tasks(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_tasks_kling_id ON video_tasks(kling_task_id);
