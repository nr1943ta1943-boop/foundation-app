#!/usr/bin/env node
/**
 * 通し動作の確認（DRY_RUN固定・外部送信なし）
 * ---------------------------------------------
 * 認証情報を1つも用意していない状態でも、
 * 「友だち追加 → 3項目のヒアリング → 無料鑑定 → Discord報告 → 有料案内 → 入金 → 本鑑定」
 * の流れを最後まで通して、どんな文面が飛ぶかをログで確認できる。
 *
 *   npm run simulate
 */
process.env.DRY_RUN = "true";
process.env.DATA_DIR = process.env.DATA_DIR ?? "./data/simulate";

const { handleLineEvent } = await import("../src/flows/freeReading.js");
const { handleStripeEvent } = await import("../src/flows/paidReading.js");
const { sendDailyReport } = await import("../src/flows/report.js");

const USER_ID = "Usimulate0000000000000000000000001";
const lineEvent = (extra) => ({
  replyToken: `reply-${Date.now()}`,
  source: { type: "user", userId: USER_ID },
  webhookEventId: `evt-${Math.random().toString(36).slice(2)}`,
  ...extra,
});
const message = (text) => lineEvent({ type: "message", message: { type: "text", text } });

const step = (title) => console.log(`\n\x1b[36m===== ${title} =====\x1b[0m`);

step("1. 友だち追加");
await handleLineEvent(lineEvent({ type: "follow" }));

step("2. 名前を送信");
await handleLineEvent(message("さくら"));

step("3. 生年月日を送信（読めない形式）");
await handleLineEvent(message("たしか90年くらい"));

step("4. 生年月日を送信（正しい形式）");
await handleLineEvent(message("1990年1月2日 13:30"));

step("5. 相談内容を送信 → 無料鑑定の生成・納品・Discord報告・有料案内");
await handleLineEvent(message("転職しようか迷っています"));

step("6. Stripe入金 → Discord報告 → 本鑑定の自動納品");
await handleStripeEvent({
  id: `evt_${Date.now()}`,
  type: "checkout.session.completed",
  data: {
    object: {
      id: `cs_test_${Date.now()}`,
      client_reference_id: USER_ID,
      amount_total: 5000,
      currency: "jpy",
      payment_status: "paid",
      customer_details: { email: "test@example.com", name: "テスト 太郎" },
    },
  },
});

step("7. 日次レポート");
await sendDailyReport();

console.log("\n\x1b[32m通し確認が完了しました（DRY_RUNのため外部送信は行っていません）\x1b[0m");
