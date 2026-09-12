/**
 * 無料鑑定→有料鑑定の通し確認（DRY_RUN、外部送信なし）
 * configは読み込み時に環境変数を読むので、importより前に設定する。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "uranai-flow-"));
process.env.DRY_RUN = "true";
process.env.DATA_DIR = dataDir;
process.env.FREE_READING_LIMIT = "1";

const { handleLineEvent } = await import("../src/flows/freeReading.js");
const { handleStripeEvent } = await import("../src/flows/paidReading.js");
const { collectStats } = await import("../src/flows/report.js");
const { store } = await import("../src/store.js");

const USER = "Utestuser0000000000000000000000001";
const event = (extra) => ({ replyToken: `r-${Math.random()}`, source: { userId: USER }, ...extra });
const message = (text) => event({ type: "message", message: { type: "text", text } });

test("① 友だち追加でヒアリングが始まる", async () => {
  await handleLineEvent(event({ type: "follow" }));
  const lead = await store.getLead(USER);
  assert.equal(lead.stage, "awaiting_name");
});

test("② 3項目がそろうまで聞き返す", async () => {
  await handleLineEvent(message("さくら"));
  assert.equal((await store.getLead(USER)).stage, "awaiting_birthday");

  await handleLineEvent(message("わかりません"));
  assert.equal((await store.getLead(USER)).stage, "awaiting_birthday", "読めない返信で先へ進まない");

  await handleLineEvent(message("1990年1月2日 13:30"));
  const lead = await store.getLead(USER);
  assert.equal(lead.stage, "awaiting_topic");
  assert.equal(lead.birthday, "1990-01-02");
  assert.equal(lead.birthTime, "13:30");
});

test("③ 相談内容が届いた時点で無料鑑定が納品され、有料案内まで進む", async () => {
  await handleLineEvent(message("転職しようか迷っています"));
  const lead = await store.getLead(USER);
  assert.equal(lead.topic, "転職しようか迷っています");
  assert.equal(lead.freeReadingCount, 1);
  assert.equal(lead.stage, "offered", "有料案内まで送られていない");
  assert.ok(lead.freeReadingFile, "鑑定ファイルが記録されていない");
  const body = await fs.readFile(lead.freeReadingFile, "utf8");
  assert.ok(body.includes("さくら"));
});

test("④ 無料鑑定の後にもう一度送っても、再生成せず有料案内を返す", async () => {
  await handleLineEvent(message("もう一度お願いします"));
  const lead = await store.getLead(USER);
  assert.equal(lead.freeReadingCount, 1, "無料鑑定が二重に生成された");
});

test("⑤ 入金イベントで成約が記録され、本鑑定が納品される", async () => {
  await handleStripeEvent({
    id: "evt_test_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_1",
        client_reference_id: USER,
        amount_total: 5000,
        currency: "jpy",
        payment_status: "paid",
        customer_details: { email: "test@example.com", name: "テスト" },
      },
    },
  });
  const lead = await store.getLead(USER);
  assert.equal(lead.paidCount, 1);
  assert.equal(lead.stage, "paid_delivered");
  const data = await store.read();
  assert.equal(data.orders["cs_test_1"].amount, 5000);
});

test("⑥ 未入金のセッションでは成約にしない", async () => {
  await handleStripeEvent({
    id: "evt_test_2",
    type: "checkout.session.completed",
    data: { object: { id: "cs_test_2", client_reference_id: USER, payment_status: "unpaid", status: "open" } },
  });
  const data = await store.read();
  assert.equal(data.orders["cs_test_2"], undefined);
});

test("⑦ 対象外のイベントは無視する", async () => {
  await handleStripeEvent({ id: "evt_test_3", type: "invoice.paid", data: { object: { id: "in_1" } } });
  assert.equal((await store.read()).counters.paidOrders, 1);
});

test("⑧ 日次レポートの数字が集計できる", async () => {
  const stats = await collectStats();
  assert.equal(stats.newLeads, 1);
  assert.equal(stats.freeReadings, 1);
  assert.equal(stats.paidOrders, 1);
  assert.equal(stats.revenue, 5000);
});

test("⑨ 購入済みの人には自動応答を返さない（個別対応に回す）", async () => {
  const before = await store.getLead(USER);
  await handleLineEvent(message("ありがとうございました！"));
  const after = await store.getLead(USER);
  assert.equal(after.stage, before.stage);
  assert.equal(after.freeReadingCount, before.freeReadingCount);
});
