// Video Studio Cloudflare Worker
// Required binding: D1 database named DB (apply schema.sql before deploying).
// Secrets: KLING_API_KEY, PAYME_MERCHANT_SECRET, PAYME_CALLBACK_PASSWORD, PROMO_CODES_JSON.
// Optional Sheets secrets: GOOGLE_SHEETS_WEBHOOK_URL, GOOGLE_SHEETS_WEBHOOK_SECRET.
// Variables: SUPABASE_URL, SUPABASE_ANON_KEY, PAYME_MERCHANT_ID, ALLOWED_ORIGINS.

const PLANS = {
  "12h": { name: "12 soat", amount: 15000, durationMs: 12 * 60 * 60 * 1000 },
  "1d": { name: "1 kun", amount: 25000, durationMs: 24 * 60 * 60 * 1000 },
  "7d": { name: "1 hafta", amount: 99000, durationMs: 7 * 24 * 60 * 60 * 1000 },
  "30d": { name: "1 oy", amount: 299000, durationMs: 30 * 24 * 60 * 60 * 1000 }
};
const KLING_BASE = "https://api-singapore.klingai.com";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
  if (allowed.includes("*")) {
    return {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Authorization",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };
  }
  if (origin && allowed.includes(origin)) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Authorization",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };
  }
  return { "Vary": "Origin" };
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  });
}
function apiError(message, status = 400) {
  return json({ error: String(message || "So‘rov bajarilmadi.") }, status);
}
function dbOf(env) {
  if (!env.DB) throw new Error("Cloudflare D1 DB binding sozlanmagan. schema.sql ni ishga tushiring.");
  return env.DB;
}
function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a || ""));
  const y = new TextEncoder().encode(String(b || ""));
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
async function userFromRequest(request, env) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + token }
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && user.id ? user : null;
}
function promoMap(env) {
  try {
    const value = JSON.parse(env.PROMO_CODES_JSON || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}
function promoDiscount(code, env) {
  if (!code) return 0;
  const map = promoMap(env);
  const key = String(code).trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(map, key)) return null;
  const percent = Number(map[key]);
  return Number.isFinite(percent) && percent >= 0 && percent < 100 ? percent : null;
}
async function sha1(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, "0")).join("");
}
async function paymeSignature(params, secret) {
  const values = [secret];
  for (const key of Object.keys(params).filter(k => k !== "signature").sort()) {
    const value = params[key];
    if (value !== "" && value !== null && value !== undefined) values.push(String(value));
  }
  return sha1(values.join("|"));
}
async function klingFetch(path, init, env) {
  if (!env.KLING_API_KEY) throw new Error("Kling API kaliti Cloudflare Secret sifatida kiritilmagan.");
  const response = await fetch(KLING_BASE + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + env.KLING_API_KEY,
      "Content-Type": "application/json",
      ...(init && init.headers ? init.headers : {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || Number(data.code ?? 0) !== 0) {
    const reason = data.message || data.msg || ("Kling API HTTP " + response.status);
    throw new Error(reason);
  }
  return data;
}
function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message: { uz: message, ru: message, en: message } } };
}
function rpcResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
function rpcReply(payload) {
  // Payme retries callbacks unless it receives HTTP 200.
  return json(payload, 200);
}
function decodeBasic(value) {
  try {
    return atob(String(value || "").replace(/^Basic\s+/i, ""));
  } catch {
    return "";
  }
}
function scheduleSheetEvent(env, ctx, event, payload) {
  if (!env.GOOGLE_SHEETS_WEBHOOK_URL || !env.GOOGLE_SHEETS_WEBHOOK_SECRET) return;
  const task = fetch(env.GOOGLE_SHEETS_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: env.GOOGLE_SHEETS_WEBHOOK_SECRET, event, payload })
  }).then(response => {
    if (!response.ok) throw new Error("Google Sheets webhook HTTP " + response.status);
  }).catch(() => {});
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(task);
}
async function activeGrant(db, userId, now = Date.now()) {
  return db.prepare(
    "SELECT plan_id, expires_at FROM plan_grants WHERE user_id = ? AND status = 'active' AND starts_at <= ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1"
  ).bind(userId, now, now).first();
}
async function createPaymeOrder(body, user, request, env) {
  const db = dbOf(env);
  if (!env.PAYME_MERCHANT_ID || !env.PAYME_MERCHANT_SECRET) {
    throw new Error("Payme Merchant ID yoki Merchant Secret sozlanmagan.");
  }
  const planId = String(body.plan_id || "");
  const plan = PLANS[planId];
  if (!plan) throw new Error("Tarif topilmadi.");
  const promoCode = String(body.promo_code || "").trim().toUpperCase();
  let percent = 0;
  if (promoCode) {
    percent = promoDiscount(promoCode, env);
    if (percent === null) throw new Error("Promo-kod noto‘g‘ri yoki faol emas.");
  }
  const amountUZS = Math.round(plan.amount * (100 - percent) / 100);
  if (amountUZS < 100) throw new Error("Chegirmadan keyingi summa Payme minimal to‘lovidan kichik.");
  const orderId = crypto.randomUUID();
  const callbackUrl = new URL("/api/payme/callback", request.url).href;
  const params = {
    server_callback_url: callbackUrl,
    order_id: orderId,
    currency: "UZS",
    merchant_id: Number(env.PAYME_MERCHANT_ID),
    order_desc: "Video Studio — " + plan.name,
    amount: amountUZS * 100
  };
  if (!Number.isSafeInteger(params.merchant_id) || params.merchant_id <= 0) {
    throw new Error("PAYME_MERCHANT_ID noto‘g‘ri.");
  }
  params.signature = await paymeSignature(params, env.PAYME_MERCHANT_SECRET);
  await db.prepare(
    "INSERT INTO orders (id,user_id,plan_id,amount_uzs,amount_tiyin,promo_code,discount_percent,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
  ).bind(orderId, user.id, planId, amountUZS, amountUZS * 100, promoCode || null, percent, "pending", Date.now(), Date.now()).run();

  let response, data;
  try {
    response = await fetch("https://pay.payme.uz/api/checkout/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request: params })
    });
    data = await response.json().catch(() => ({}));
  } catch (e) {
    await db.prepare("DELETE FROM orders WHERE id = ? AND status = 'pending'").bind(orderId).run();
    throw new Error("Payme serveriga ulanib bo‘lmadi: " + (e.message || "tarmoq xatosi"));
  }
  const token = data.response?.token || data.token;
  if (!response.ok || !token || data.response?.response_status === "failure") {
    await db.prepare("DELETE FROM orders WHERE id = ? AND status = 'pending'").bind(orderId).run();
    throw new Error(data.response?.error_message || data.response?.message || ("Payme token yaratilmadi (HTTP " + response.status + ")."));
  }
  return { token, order_id: orderId, amount: amountUZS, plan_id: planId };
}
async function paymeCallback(request, env, ctx) {
  const body = await request.json().catch(() => null);
  const id = body?.id ?? null;
  if (!env.PAYME_CALLBACK_PASSWORD) return rpcReply(rpcError(id, -32504, "Payme callback password is not configured"));
  const authorization = decodeBasic(request.headers.get("Authorization"));
  if (!safeEqual(authorization, "Paycom:" + env.PAYME_CALLBACK_PASSWORD)) {
    return rpcReply(rpcError(id, -32504, "Unauthorized"));
  }
  try {
    const db = dbOf(env);
    if (!body || body.jsonrpc !== "2.0" || !body.method) return rpcReply(rpcError(id, -32600, "Invalid request"));
    const method = body.method;
    const params = body.params || {};
    const getOrder = orderId => db.prepare("SELECT * FROM orders WHERE id = ?").bind(String(orderId || "")).first();
    const getTransaction = transactionId => db.prepare("SELECT * FROM payme_transactions WHERE id = ?").bind(String(transactionId || "")).first();

    if (method === "CheckPerformTransaction") {
      const order = await getOrder(params.account?.order_id);
      if (!order || !["pending", "processing"].includes(order.status)) {
        return rpcReply(rpcError(id, -31050, "Buyurtma topilmadi yoki faol emas."));
      }
      if (Number(params.amount) !== Number(order.amount_tiyin)) {
        return rpcReply(rpcError(id, -31001, "To‘lov summasi noto‘g‘ri."));
      }
      return rpcReply(rpcResult(id, { allow: true }));
    }

    if (method === "CreateTransaction") {
      const orderId = String(params.account?.order_id || "");
      const transactionId = String(params.id || "");
      const order = await getOrder(orderId);
      if (!order || !transactionId) return rpcReply(rpcError(id, -31050, "Buyurtma yoki tranzaksiya topilmadi."));
      if (Number(params.amount) !== Number(order.amount_tiyin)) {
        return rpcReply(rpcError(id, -31001, "To‘lov summasi noto‘g‘ri."));
      }
      const existing = await getTransaction(transactionId);
      if (existing) {
        if (existing.order_id !== orderId || Number(existing.amount_tiyin) !== Number(params.amount)) {
          return rpcReply(rpcError(id, -31008, "Tranzaksiya identifikatori boshqa buyurtmaga bog‘langan."));
        }
        return rpcReply(rpcResult(id, {
          create_time: existing.create_time,
          transaction: existing.id,
          state: existing.state
        }));
      }
      if (order.status !== "pending") return rpcReply(rpcError(id, -31050, "Buyurtma faol emas."));
      const createTime = Number(params.time) || Date.now();
      await db.batch([
        db.prepare(
          "INSERT INTO payme_transactions (id,order_id,amount_tiyin,create_time,perform_time,cancel_time,state,reason,granted,account_json) SELECT ?,id,?,?,0,0,1,NULL,0,? FROM orders WHERE id = ? AND status = 'pending'"
        ).bind(transactionId, Number(params.amount), createTime, JSON.stringify(params.account || { order_id: orderId }), orderId),
        db.prepare(
          "UPDATE orders SET status = 'processing', transaction_id = ?, updated_at = ? WHERE id = ? AND status = 'pending' AND EXISTS (SELECT 1 FROM payme_transactions WHERE id = ? AND order_id = ?)"
        ).bind(transactionId, Date.now(), orderId, transactionId, orderId)
      ]);
      const created = await getTransaction(transactionId);
      if (!created || created.order_id !== orderId) return rpcReply(rpcError(id, -31050, "Buyurtma faol emas."));
      return rpcReply(rpcResult(id, {
        create_time: created.create_time,
        transaction: created.id,
        state: created.state
      }));
    }

    if (method === "PerformTransaction") {
      const transactionId = String(params.id || "");
      const tx = await getTransaction(transactionId);
      if (!tx) return rpcReply(rpcError(id, -31003, "Tranzaksiya topilmadi."));
      if (tx.state === 2) return rpcReply(rpcResult(id, {
        transaction: tx.id, perform_time: tx.perform_time, state: tx.state
      }));
      if (tx.state !== 1) return rpcReply(rpcError(id, -31008, "Tranzaksiyani amalga oshirib bo‘lmaydi."));
      const orderBefore = await getOrder(tx.order_id);
      if (!orderBefore || orderBefore.status !== "processing" || orderBefore.transaction_id !== transactionId) {
        return rpcReply(rpcError(id, -31008, "Buyurtma to‘lovni amalga oshirish holatida emas."));
      }
      const performTime = Date.now();
      await db.batch([
        db.prepare("UPDATE payme_transactions SET state = 2, perform_time = ? WHERE id = ? AND state = 1").bind(performTime, transactionId),
        db.prepare("UPDATE orders SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ? AND status = 'processing' AND transaction_id = ?")
          .bind(performTime, performTime, tx.order_id, transactionId),
        db.prepare(
          "INSERT OR IGNORE INTO plan_grants (order_id,user_id,plan_id,starts_at,expires_at,status,created_at) " +
          "SELECT o.id,o.user_id,o.plan_id," +
          "MAX(?,COALESCE((SELECT MAX(g.expires_at) FROM plan_grants g WHERE g.user_id=o.user_id AND g.status='active'),?))," +
          "MAX(?,COALESCE((SELECT MAX(g.expires_at) FROM plan_grants g WHERE g.user_id=o.user_id AND g.status='active'),?)) + " +
          "CASE o.plan_id WHEN '12h' THEN 43200000 WHEN '1d' THEN 86400000 WHEN '7d' THEN 604800000 WHEN '30d' THEN 2592000000 ELSE 0 END," +
          "'active',? FROM orders o JOIN payme_transactions t ON t.order_id=o.id " +
          "WHERE t.id=? AND t.state=2 AND t.granted=0 AND o.status='paid'"
        ).bind(performTime, performTime, performTime, performTime, performTime, transactionId),
        db.prepare(
          "UPDATE payme_transactions SET granted = 1 WHERE id = ? AND state = 2 AND granted = 0 AND EXISTS (SELECT 1 FROM plan_grants WHERE order_id = ?)"
        ).bind(transactionId, tx.order_id)
      ]);
      const updated = await getTransaction(transactionId);
      const order = await getOrder(tx.order_id);
      if (updated?.state !== 2 || order?.status !== "paid") {
        return rpcReply(rpcError(id, -31008, "Buyurtma to‘lov holatiga o‘tkazilmadi."));
      }
      scheduleSheetEvent(env, ctx, "payment_paid", {
        user_id: order.user_id, order_id: order.id, plan_id: order.plan_id,
        amount_uzs: order.amount_uzs, paid_at: order.paid_at
      });
      return rpcReply(rpcResult(id, {
        transaction: updated.id, perform_time: updated.perform_time, state: updated.state
      }));
    }

    if (method === "CancelTransaction") {
      const transactionId = String(params.id || "");
      const tx = await getTransaction(transactionId);
      if (!tx) return rpcReply(rpcError(id, -31003, "Tranzaksiya topilmadi."));
      if (tx.state === -1 || tx.state === -2) {
        return rpcReply(rpcResult(id, {
          transaction: tx.id, cancel_time: tx.cancel_time, state: tx.state
        }));
      }
      if (tx.state !== 1 && tx.state !== 2) return rpcReply(rpcError(id, -31008, "Tranzaksiyani bekor qilib bo‘lmaydi."));
      const cancelTime = Date.now();
      const nextState = tx.state === 1 ? -1 : -2;
      await db.batch([
        db.prepare("UPDATE payme_transactions SET state = ?, cancel_time = ?, reason = ? WHERE id = ? AND state IN (1,2)")
          .bind(nextState, cancelTime, params.reason ?? null, transactionId),
        db.prepare("UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND transaction_id = ?")
          .bind(nextState === -2 ? "refunded" : "cancelled", cancelTime, tx.order_id, transactionId),
        db.prepare("UPDATE plan_grants SET status = 'refunded' WHERE order_id = ? AND status = 'active'")
          .bind(tx.order_id)
      ]);
      const updated = await getTransaction(transactionId);
      scheduleSheetEvent(env, ctx, nextState === -2 ? "payment_refunded" : "payment_cancelled", {
        order_id: tx.order_id, transaction_id: transactionId, reason: params.reason ?? null
      });
      return rpcReply(rpcResult(id, {
        transaction: updated.id, cancel_time: updated.cancel_time, state: updated.state
      }));
    }

    if (method === "CheckTransaction") {
      const tx = await getTransaction(params.id);
      if (!tx) return rpcReply(rpcError(id, -31003, "Tranzaksiya topilmadi."));
      return rpcReply(rpcResult(id, {
        create_time: tx.create_time, perform_time: tx.perform_time,
        cancel_time: tx.cancel_time, transaction: tx.id, state: tx.state,
        reason: tx.reason
      }));
    }

    if (method === "GetStatement") {
      const from = Number(params.from) || 0;
      const to = Number(params.to) || Date.now();
      const result = await db.prepare(
        "SELECT id,order_id,amount_tiyin,create_time,perform_time,cancel_time,state,reason,account_json " +
        "FROM payme_transactions WHERE create_time >= ? AND create_time <= ? ORDER BY create_time ASC"
      ).bind(from, to).all();
      const transactions = (result.results || []).map(tx => ({
        id: tx.id, time: tx.create_time, amount: tx.amount_tiyin,
        account: JSON.parse(tx.account_json || JSON.stringify({ order_id: tx.order_id })),
        create_time: tx.create_time, perform_time: tx.perform_time,
        cancel_time: tx.cancel_time, transaction: tx.id, state: tx.state,
        reason: tx.reason
      }));
      return rpcReply(rpcResult(id, { transactions }));
    }

    return rpcReply(rpcError(id, -32601, "Method not found"));
  } catch (e) {
    return rpcReply(rpcError(id, -32400, e.message || "Internal server error"));
  }
}
async function refundVideo(db, id, userId) {
  await db.batch([
    db.prepare("UPDATE credit_wallets SET balance=balance+COALESCE((SELECT credits_charged FROM video_tasks WHERE id=? AND user_id=?),0),updated_at=? WHERE user_id=?").bind(id,userId,Date.now(),userId),
    db.prepare("UPDATE video_tasks SET credits_charged=0 WHERE id=? AND user_id=?").bind(id,userId)
  ]);
}
async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const db = dbOf(env);

  if (path === "/api/health" && request.method === "GET") {
    // Verify the D1 schema as well as the database binding.
    await Promise.all([
      db.prepare("SELECT id FROM orders LIMIT 1").first(),
      db.prepare("SELECT id FROM payme_transactions LIMIT 1").first(),
      db.prepare("SELECT order_id FROM plan_grants LIMIT 1").first(),
      db.prepare("SELECT id FROM video_tasks LIMIT 1").first()
    ]);
    return json({
      ok: true, service: "video-studio-api", database: "connected",
      schema: "ready",
      supabaseConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
      klingConfigured: Boolean(env.KLING_API_KEY),
      paymeConfigured: Boolean(env.PAYME_MERCHANT_ID && env.PAYME_MERCHANT_SECRET && env.PAYME_CALLBACK_PASSWORD),
      googleSheetsConfigured: Boolean(env.GOOGLE_SHEETS_WEBHOOK_URL && env.GOOGLE_SHEETS_WEBHOOK_SECRET)
    });
  }

  if (path === "/api/payme/callback" && request.method === "POST") {
    return paymeCallback(request, env, ctx);
  }

  if (path === "/api/audit/login" && request.method === "POST") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    const body = await request.json().catch(() => ({}));
    scheduleSheetEvent(env, ctx, "login", {
      user_id: user.id, email: user.email || null,
      provider: String(body.provider || user.app_metadata?.provider || "unknown")
    });
    return json({ ok: true });
  }

  if (path === "/api/credits/status" && request.method === "GET") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    const grant = await db.prepare("INSERT OR IGNORE INTO credit_wallets (user_id,balance,updated_at) VALUES (?,180,?)").bind(user.id,Date.now()).run();
    const wallet = await db.prepare("SELECT balance FROM credit_wallets WHERE user_id=?").bind(user.id).first();
    return json({balance:Number(wallet.balance), welcome_granted:Boolean(grant.meta?.changes)});
  }

  if (path === "/api/promo/redeem" && request.method === "POST") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    const body = await request.json().catch(() => ({}));
    const code = String(body.code || "").trim().toUpperCase();
    if (!code || code.length > 64) return apiError("Promo-kod noto‘g‘ri.");
    const id = crypto.randomUUID(), now = Date.now();
    await db.prepare("INSERT OR IGNORE INTO credit_wallets (user_id,balance,updated_at) VALUES (?,180,?)").bind(user.id,now).run();
    const results = await db.batch([
      db.prepare("INSERT INTO credit_ledger (id,user_id,delta,reason,reference,created_at) SELECT ?,?,credits,'promo',code,? FROM promo_codes WHERE code=? AND active=1 AND redeemed_by IS NULL").bind(id,user.id,now,code),
      db.prepare("UPDATE credit_wallets SET balance=balance+(SELECT delta FROM credit_ledger WHERE id=?),updated_at=? WHERE user_id=? AND EXISTS(SELECT 1 FROM credit_ledger WHERE id=?)").bind(id,now,user.id,id),
      db.prepare("UPDATE promo_codes SET redeemed_by=?,redeemed_at=?,active=0 WHERE code=? AND EXISTS(SELECT 1 FROM credit_ledger WHERE id=?)").bind(user.id,now,code,id)
    ]);
    if (!results[0].meta?.changes) return apiError("Promo-kod noto‘g‘ri yoki ishlatilgan.");
    const entry = await db.prepare("SELECT delta FROM credit_ledger WHERE id=?").bind(id).first();
    return json({credits:Number(entry.delta),message:"Kreditlar hisobingizga qo‘shildi!"});
  }

  if (path === "/api/promo/validate" && request.method === "POST") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    const body = await request.json().catch(() => ({}));
    const code = String(body.code || "").trim().toUpperCase();
    if (!code) return apiError("Promo-kodni kiriting.");
    const percent = promoDiscount(code, env);
    if (percent === null) return json({ valid: false, error: "Promo-kod noto‘g‘ri yoki faol emas." });
    return json({ valid: true, discount_percent: percent });
  }

  if (path === "/api/payme/create" && request.method === "POST") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    try {
      const body = await request.json();
      const result = await createPaymeOrder(body, user, request, env);
      scheduleSheetEvent(env, ctx, "payment_order_created", {
        user_id: user.id, order_id: result.order_id, plan_id: result.plan_id, amount_uzs: result.amount
      });
      return json(result);
    } catch (e) {
      return apiError(e.message || "Payme buyurtmasini yaratib bo‘lmadi.", 502);
    }
  }

  if (path === "/api/payme/status" && request.method === "GET") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    const orderId = url.searchParams.get("order_id");
    if (!orderId) return apiError("order_id kerak.");
    const order = await db.prepare(
      "SELECT id,user_id,plan_id,status,paid_at FROM orders WHERE id = ? AND user_id = ?"
    ).bind(orderId, user.id).first();
    if (!order) return apiError("Buyurtma topilmadi.", 404);
    return json({ paid: order.status === "paid", status: order.status, plan_id: order.status === "paid" ? order.plan_id : null });
  }

  if (path === "/api/subscription/status" && request.method === "GET") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    const grant = await activeGrant(db, user.id);
    return json({
      active: Boolean(grant),
      plan_id: grant?.plan_id || null,
      expires_at: grant?.expires_at || null,
      remaining_ms: grant ? Math.max(0, Number(grant.expires_at) - Date.now()) : 0
    });
  }

  if (path === "/api/video/create" && request.method === "POST") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Video yaratishdan oldin akkauntga kiring.", 401);

    const body = await request.json().catch(() => ({}));
    const prompt = String(body.prompt || "").trim();
    if (!prompt || prompt.length > 2500) return apiError("Video tavsifini kiriting (2500 belgigacha).");
    const duration = String(body.duration || "5");
    if (!["5", "10"].includes(duration)) return apiError("Davomiylik 5 yoki 10 soniya bo‘lishi kerak.");
    const mode = body.mode === "pro" ? "pro" : "std";
    const ratio = String(body.aspect_ratio || "16:9");
    if (!["16:9", "9:16", "1:1"].includes(ratio)) return apiError("Video nisbati noto‘g‘ri.");

    const imageData = typeof body.image_data === "string" ? body.image_data : "";
    let endpoint, taskType, payload;
    if (imageData) {
      const match = imageData.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return apiError("Faqat PNG yoki JPG rasm yuklang.");
      const rawBase64 = match[2];
      if (rawBase64.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 8) return apiError("Rasm 10 MB dan kichik bo‘lishi kerak.");
      endpoint = "/v1/videos/image2video";
      taskType = "image2video";
      payload = {
        model_name: "kling-v2-6", image: rawBase64, prompt,
        negative_prompt: "blurry, flicker, distorted face, extra limbs, inconsistent subject, unstable motion, watermark, unwanted text",
        duration, mode, sound: "off"
      };
    } else {
      endpoint = "/v1/videos/text2video";
      taskType = "text2video";
      payload = {
        model_name: "kling-v2-6", prompt,
        negative_prompt: "blurry, flicker, distorted face, extra limbs, inconsistent subject, unstable motion, watermark, unwanted text",
        duration, mode, sound: "off", aspect_ratio: ratio
      };
    }

    const cost = (duration === "10" ? 120 : 60) * (mode === "pro" ? 2 : 1);
    await db.prepare("INSERT OR IGNORE INTO credit_wallets (user_id,balance,updated_at) VALUES (?,180,?)").bind(user.id,Date.now()).run();
    const debit = await db.prepare("UPDATE credit_wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=?").bind(cost,Date.now(),user.id,cost).run();
    if (!debit.meta?.changes) return apiError("Kreditlaringiz yetarli emas.", 402);
    const localId = crypto.randomUUID();
    const externalTaskId = crypto.randomUUID();
    const now = Date.now();
    await db.prepare(
      "INSERT INTO video_tasks (id,user_id,external_task_id,task_type,status,prompt,credits_charged,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)"
    ).bind(localId, user.id, externalTaskId, taskType, "submitting", prompt, cost, now, now).run();

    try {
      payload.external_task_id = externalTaskId;
      const result = await klingFetch(endpoint, { method: "POST", body: JSON.stringify(payload) }, env);
      const data = result.data || {};
      const taskId = data.task_id || data.id;
      if (!taskId) throw new Error("Kling task ID qaytarmadi.");
      await db.prepare(
        "UPDATE video_tasks SET kling_task_id=?,status=?,updated_at=? WHERE id=? AND user_id=?"
      ).bind(taskId, data.task_status || data.status || "submitted", Date.now(), localId, user.id).run();
      scheduleSheetEvent(env, ctx, "video_task_created", {
        user_id: user.id, task_id: taskId, prompt, credits: cost
      });
      return json({ task_id: taskId, task_type: taskType, task_status: data.task_status || data.status || "submitted" });
    } catch (e) {
      await db.prepare(
        "UPDATE video_tasks SET status='failed',error_message=?,updated_at=? WHERE id=? AND user_id=?"
      ).bind(String(e.message || "Kling xatosi").slice(0, 500), Date.now(), localId, user.id).run();
      await refundVideo(db, localId, user.id);
      scheduleSheetEvent(env, ctx, "video_task_failed", {
        user_id: user.id, task_id: externalTaskId, error: String(e.message || "Kling xatosi")
      });
      return apiError(e.message || "Kling video vazifasini yuborib bo‘lmadi.", 502);
    }
  }

  if (path === "/api/video/status" && request.method === "GET") {
    const user = await userFromRequest(request, env);
    if (!user) return apiError("Avval akkauntga kiring.", 401);
    const taskId = url.searchParams.get("task_id");
    const taskType = url.searchParams.get("task_type");
    if (!taskId || !["text2video", "image2video"].includes(taskType)) return apiError("Video task ma’lumotlari noto‘g‘ri.");
    const task = await db.prepare(
      "SELECT * FROM video_tasks WHERE kling_task_id=? AND user_id=? AND task_type=?"
    ).bind(taskId, user.id, taskType).first();
    if (!task) return apiError("Video vazifasi topilmadi.", 404);
    const result = await klingFetch(
      "/v1/videos/" + taskType + "/" + encodeURIComponent(taskId),
      { method: "GET" }, env
    ).catch(e => ({ __error: e.message || "Kling status xatosi" }));
    if (result.__error) return apiError(result.__error, 502);
    const data = result.data || {};
    const status = String(data.task_status || data.status || "processing").toLowerCase();
    const videos = data.task_result?.videos || data.videos || [];
    const videoUrl = videos[0]?.url || videos[0]?.video_url || null;
    await db.prepare(
      "UPDATE video_tasks SET status=?,result_url=COALESCE(?,result_url),error_message=?,updated_at=? WHERE id=? AND user_id=?"
    ).bind(status, videoUrl, status === "failed" ? (data.task_status_msg || "Kling vazifasi bajarilmadi.") : null, Date.now(), task.id, user.id).run();
    if (status === "failed") await refundVideo(db, task.id, user.id);
    if (status === "failed" && task.status !== "failed") scheduleSheetEvent(env, ctx, "video_task_failed", {
      user_id: user.id, task_id: taskId, error: data.task_status_msg || "Kling vazifasi bajarilmadi."
    });
    if (["succeed", "success", "completed"].includes(status) && task.status !== status) {
      scheduleSheetEvent(env, ctx, "video_task_succeeded", {
        user_id: user.id, task_id: taskId, video_url: videoUrl,
        completed_at: Date.now()
      });
    }
    return json({ data, video_url: videoUrl });
  }

  return apiError("API route topilmadi.", 404);
}
export default {
  async fetch(request, env, ctx) {
    const headers = corsHeaders(request, env);
    const origin = request.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);
    const originAllowed = !origin || allowed.includes("*") || allowed.includes(origin);
    if (!originAllowed) return json({ error: "Bu manbadan so‘rovga ruxsat yo‘q." }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      const response = await handle(request, env, ctx);
      const output = new Response(response.body, response);
      for (const [key, value] of Object.entries(headers)) output.headers.set(key, value);
      return output;
    } catch (e) {
      return json({ error: e.message || "Server xatoligi." }, 500, headers);
    }
  }
};
