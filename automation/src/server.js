/**
 * Webhookサーバー（LINE受付 / Stripe入金）
 * ------------------------------------------
 * 外部フレームワークを使わず node:http だけで動かす（依存ゼロ・起動が速い）。
 *
 *   POST /line/webhook    公式LINEからのイベント
 *   POST /stripe/webhook  Stripeの入金イベント
 *   GET  /healthz         死活監視
 *   GET  /admin/stats     当日の実績（ADMIN_TOKEN必須）
 *   POST /admin/post      いますぐThreadsに投稿（ADMIN_TOKEN必須）
 *   POST /admin/report    いますぐ日次レポート（ADMIN_TOKEN必須）
 *
 * Webhookは「検証 → すぐ200 → 裏で処理」。鑑定の生成に数十秒かかっても
 * LINE/Stripe側がタイムアウトして再送してくることを防ぐ。
 */
import http from "node:http";
import crypto from "node:crypto";
import { config } from "./config.js";
import { log } from "./logger.js";
import { store } from "./store.js";
import { verifyLineSignature, verifyStripeSignature } from "./lib/signature.js";
import { handleLineEvent } from "./flows/freeReading.js";
import { handleStripeEvent } from "./flows/paidReading.js";
import { runScheduledPost } from "./flows/threadsPost.js";
import { collectStats, sendDailyReport } from "./flows/report.js";
import { startScheduler } from "./scheduler.js";
import { notifyError } from "./clients/discord.js";

const MAX_BODY_BYTES = 1_000_000;

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function send(res, status, payload) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload ?? {});
  res.writeHead(status, { "content-type": typeof payload === "string" ? "text/plain; charset=utf-8" : "application/json" });
  res.end(body);
}

/** 裏で走らせる。失敗はログとDiscordに出すが、レスポンスには影響させない。 */
function background(name, fn) {
  Promise.resolve()
    .then(fn)
    .catch(async (err) => {
      log.error(`${name} の処理に失敗`, { err: String(err), stack: err?.stack });
      await notifyError(name, err).catch(() => {});
    });
}

function isAdmin(url) {
  const token = url.searchParams.get("token") ?? "";
  if (!config.adminToken) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(config.adminToken);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleLineWebhook(req, res, raw) {
  const signature = req.headers["x-line-signature"];
  if (!verifyLineSignature(raw, signature, config.line.channelSecret)) {
    log.warn("LINE署名の検証に失敗");
    return send(res, 401, { error: "invalid signature" });
  }
  send(res, 200, { ok: true }); // 先に200を返す

  let body;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    log.warn("LINE Webhookのボディが不正");
    return;
  }
  // 1リクエストに複数イベントが載る。同じ人の連投で状態が競合しないよう順に処理する。
  const events = body.events ?? [];
  background("LINEイベント", async () => {
    for (const event of events) {
      const fresh = await store.markProcessed("line", event.webhookEventId);
      if (!fresh) {
        log.info("重複したLINEイベントをスキップ", { id: event.webhookEventId });
        continue;
      }
      await handleLineEvent(event);
    }
  });
}

async function handleStripeWebhook(req, res, raw) {
  const result = verifyStripeSignature(raw, req.headers["stripe-signature"], config.stripe.webhookSecret, {
    toleranceSec: config.stripe.toleranceSec,
  });
  if (!result.ok) {
    log.warn("Stripe署名の検証に失敗", { reason: result.reason });
    return send(res, 400, { error: result.reason });
  }
  send(res, 200, { received: true });

  let event;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    log.warn("Stripe Webhookのボディが不正");
    return;
  }
  background("Stripeイベント", async () => {
    const fresh = await store.markProcessed("stripe", event.id);
    if (!fresh) {
      log.info("重複したStripeイベントをスキップ", { id: event.id });
      return;
    }
    await handleStripeEvent(event);
  });
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const route = `${req.method} ${url.pathname}`;

    try {
      if (route === "GET /healthz" || route === "GET /") {
        return send(res, 200, { ok: true, dryRun: config.dryRun, time: new Date().toISOString() });
      }
      if (route === "POST /line/webhook") {
        return handleLineWebhook(req, res, await readRawBody(req));
      }
      if (route === "POST /stripe/webhook") {
        return handleStripeWebhook(req, res, await readRawBody(req));
      }

      if (url.pathname.startsWith("/admin/")) {
        if (!isAdmin(url)) return send(res, 401, { error: "unauthorized" });
        if (route === "GET /admin/stats") return send(res, 200, await collectStats());
        if (route === "POST /admin/post") {
          background("手動投稿", () => runScheduledPost({}));
          return send(res, 202, { accepted: true });
        }
        if (route === "POST /admin/report") {
          background("手動レポート", () => sendDailyReport());
          return send(res, 202, { accepted: true });
        }
      }

      return send(res, 404, { error: "not found" });
    } catch (err) {
      log.error("リクエスト処理に失敗", { route, err: String(err) });
      if (!res.headersSent) send(res, 500, { error: "internal error" });
    }
  });
}

// 直接起動されたときだけサーバーを立ち上げる（テストからのimportでは起動しない）
if (import.meta.url === `file://${process.argv[1]}`) {
  await store.load();
  const server = createServer();
  server.listen(config.port, () => {
    log.info("サーバーを起動しました", { port: config.port, dryRun: config.dryRun });
  });
  startScheduler();

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      log.info("終了します", { signal });
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 5000).unref();
    });
  }
  process.on("unhandledRejection", (err) => log.error("未処理のPromise拒否", { err: String(err) }));
}
