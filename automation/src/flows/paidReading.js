/**
 * 有料鑑定フロー（Stripe入金 → Discord報告 → 本鑑定の自動納品）
 * ---------------------------------------------------------------
 * 誰が払ったかは client_reference_id（= LINEのuserId）で特定する。
 * 決済リンクを送るときに必ず付けているので、ここで確実に紐付く。
 */
import { log } from "../logger.js";
import { store } from "../store.js";
import * as line from "../clients/line.js";
import * as discord from "../clients/discord.js";
import { extractOrder } from "../clients/stripe.js";
import { generate } from "../clients/claude.js";
import { render } from "../lib/prompt.js";
import { MESSAGES } from "../content/messages.js";
import { profileFacts } from "../lib/astro.js";
import { ymd, jpDateTime } from "../lib/time.js";
import { readSavedReading } from "./freeReading.js";

const HANDLED_TYPES = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

const yen = (amount, currency) =>
  currency === "JPY" ? `¥${Number(amount).toLocaleString("ja-JP")}` : `${amount} ${currency}`;

/** Stripe Webhookの1イベントを処理する。 */
export async function handleStripeEvent(event) {
  if (!HANDLED_TYPES.has(event?.type)) {
    log.debug("対象外のStripeイベント", { type: event?.type });
    return;
  }
  const order = extractOrder(event);
  if (!order.paid) {
    log.info("未入金のセッションのためスキップ", { sessionId: order.sessionId });
    return;
  }

  const lead = order.userId ? await store.getLead(order.userId) : null;
  await store.recordOrder({ ...order, name: lead?.name || order.name });

  const elapsed = lead?.lastFreeReadingAt
    ? `${Math.round((Date.now() - new Date(lead.lastFreeReadingAt).getTime()) / 60000)}分`
    : "―";

  await discord.notify({
    kind: "paid",
    title: "💰 有料鑑定が成約しました",
    description: lead ? "無料鑑定からの成約です。本鑑定を自動生成して納品します。" : "LINEユーザーと紐付きませんでした。手動で確認してください。",
    fields: [
      { name: "金額", value: yen(order.amount, order.currency) },
      { name: "お名前", value: lead?.name || order.name || "(不明)" },
      { name: "メール", value: order.email || "―" },
      { name: "無料鑑定からの経過", value: elapsed },
      { name: "相談内容", value: lead?.topic || "―", inline: false },
      { name: "userId", value: order.userId ? `\`${order.userId}\`` : "（紐付けなし）" },
      { name: "session", value: `\`${order.sessionId}\`` },
      { name: "時刻", value: jpDateTime() },
    ],
  });

  if (!lead) {
    log.warn("client_reference_id からLINEユーザーを特定できません", { sessionId: order.sessionId });
    return;
  }

  await deliverPaidReading(lead, order);
}

/** 本鑑定を生成してLINEへ納品する。 */
export async function deliverPaidReading(lead, order) {
  try {
    await line.push(lead.userId, [render(MESSAGES.paidThanks, lead)]);

    const facts = profileFacts(lead.birthday);
    const freeReading = await readSavedReading(lead.freeReadingFile);
    const text = await generate("paid-reading", {
      name: lead.name,
      birthday: lead.birthday,
      birthTime: lead.birthTime || "不明",
      topic: lead.topic,
      today: ymd(),
      freeReading: freeReading || "（無料鑑定の記録なし）",
      ...facts,
    });

    const saved = await store.saveReading({
      userId: lead.userId,
      kind: "paid",
      text,
      meta: { name: lead.name, sessionId: order?.sessionId ?? "", amount: order?.amount ?? "" },
    });
    await line.push(lead.userId, [text, MESSAGES.paidDelivered]);
    await store.upsertLead(lead.userId, { stage: "paid_delivered", paidReadingId: saved.id });

    await discord.notify({
      kind: "paid",
      title: "📦 本鑑定を納品しました",
      fields: [
        { name: "お名前", value: lead.name || "―" },
        { name: "文字数", value: `${text.length}文字` },
        { name: "ファイル", value: `\`${saved.id}\`` },
      ],
    });
    return saved;
  } catch (err) {
    log.error("有料鑑定の生成に失敗", { userId: lead.userId, err: String(err) });
    await line.push(lead.userId, [MESSAGES.failure]).catch(() => {});
    await discord.notifyError(`有料鑑定の生成 (userId: ${lead.userId})`, err);
    throw err;
  }
}
