/** Webhookエンドポイントの入口（署名検証・認可・ルーティング）の確認。 */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "uranai-server-"));
process.env.DRY_RUN = "true";
process.env.DATA_DIR = dataDir;
process.env.LINE_CHANNEL_SECRET = "line-secret";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_secret";
process.env.ADMIN_TOKEN = "admin-token";

const { createServer } = await import("../src/server.js");

const server = createServer();
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const lineSig = (body) => crypto.createHmac("sha256", "line-secret").update(body).digest("base64");
const stripeSig = (body) => {
  const t = Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac("sha256", "whsec_secret").update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
};

test("死活監視は誰でも叩ける", async () => {
  const res = await fetch(`${base}/healthz`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});

test("LINE: 署名が無い/違うリクエストは401で拒否", async () => {
  const body = JSON.stringify({ events: [] });
  const res = await fetch(`${base}/line/webhook`, { method: "POST", body });
  assert.equal(res.status, 401);

  const wrong = await fetch(`${base}/line/webhook`, {
    method: "POST",
    headers: { "x-line-signature": lineSig("別の本文") },
    body,
  });
  assert.equal(wrong.status, 401);
});

test("LINE: 正しい署名なら200をすぐ返す", async () => {
  const body = JSON.stringify({ events: [] });
  const res = await fetch(`${base}/line/webhook`, {
    method: "POST",
    headers: { "x-line-signature": lineSig(body) },
    body,
  });
  assert.equal(res.status, 200);
});

test("Stripe: 署名が違えば400で拒否", async () => {
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const res = await fetch(`${base}/stripe/webhook`, {
    method: "POST",
    headers: { "stripe-signature": "t=1,v1=deadbeef" },
    body,
  });
  assert.equal(res.status, 400);
});

test("Stripe: 正しい署名なら200を返す", async () => {
  const body = JSON.stringify({ id: "evt_ok", type: "customer.created", data: { object: {} } });
  const res = await fetch(`${base}/stripe/webhook`, {
    method: "POST",
    headers: { "stripe-signature": stripeSig(body) },
    body,
  });
  assert.equal(res.status, 200);
});

test("管理エンドポイントはトークンが必要", async () => {
  assert.equal((await fetch(`${base}/admin/stats`)).status, 401);
  assert.equal((await fetch(`${base}/admin/stats?token=wrong-token`)).status, 401);
  const ok = await fetch(`${base}/admin/stats?token=admin-token`);
  assert.equal(ok.status, 200);
  assert.ok("freeReadings" in (await ok.json()));
});

test("未定義のパスは404", async () => {
  assert.equal((await fetch(`${base}/nope`)).status, 404);
});
