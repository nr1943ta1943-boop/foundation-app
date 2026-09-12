/**
 * 無料鑑定フロー（公式LINE）
 * ---------------------------
 * 友だち追加 → 3項目（名前・生年月日・相談内容）を集める → 鑑定生成 → 納品
 * → Discordへ報告 → 有料鑑定の案内、までを自動で行う。
 *
 * 会話の状態は store の lead.stage に持つ。
 *   new → awaiting_name → awaiting_birthday → awaiting_topic
 *       → generating → free_delivered → offered → paid
 */
import fs from "node:fs/promises";
import { config } from "../config.js";
import { log } from "../logger.js";
import { store } from "../store.js";
import * as line from "../clients/line.js";
import * as discord from "../clients/discord.js";
import { createPaymentUrl } from "../clients/stripe.js";
import { generate } from "../clients/claude.js";
import { render } from "../lib/prompt.js";
import { MESSAGES } from "../content/messages.js";
import { extractLabeled, parseBirthday, parseBirthTime, looksLikeName, normalize } from "../lib/parse.js";
import { profileFacts } from "../lib/astro.js";
import { ymd, jpDateTime } from "../lib/time.js";

// 同じ人の連投で二重に生成しないための、プロセス内ロック
const generating = new Set();

const excerpt = (text, n = 180) => (text.length > n ? `${text.slice(0, n)}…` : text);

/** LINE Webhookの1イベントを処理する。 */
export async function handleLineEvent(event) {
  const userId = event?.source?.userId;
  if (!userId) return;

  if (event.type === "follow") return onFollow(event, userId);
  if (event.type === "unfollow") {
    await store.upsertLead(userId, { stage: "unfollowed" });
    return;
  }
  if (event.type === "message" && event.message?.type === "text") {
    return onTextMessage(event, userId, event.message.text ?? "");
  }
  if (event.type === "message") {
    // スタンプ・画像など。ヒアリング中の人にだけ、やり方をもう一度案内する。
    const lead = await store.getLead(userId);
    if (!lead || String(lead.stage).startsWith("awaiting")) {
      await line.respond({ userId, replyToken: event.replyToken, texts: [MESSAGES.welcome] });
    }
  }
}

async function onFollow(event, userId) {
  const profile = await line.getProfile(userId).catch(() => ({ displayName: "" }));
  const lead = await store.upsertLead(userId, {
    displayName: profile.displayName ?? "",
    stage: "awaiting_name",
    source: "line",
  });
  await line.respond({ userId, replyToken: event.replyToken, texts: [MESSAGES.welcome] });
  await discord.notify({
    kind: "free",
    title: "👋 公式LINEに新規登録",
    fields: [
      { name: "表示名", value: lead.displayName || "(取得できず)" },
      { name: "userId", value: `\`${userId}\`` },
      { name: "時刻", value: jpDateTime() },
    ],
  });
}

async function onTextMessage(event, userId, rawText) {
  const text = normalize(rawText);
  const lead = (await store.getLead(userId)) ?? (await store.upsertLead(userId, { stage: "awaiting_name" }));

  if (generating.has(userId)) {
    log.info("生成中のためメッセージを保留", { userId });
    return;
  }

  // 既に購入済みの人への案内は不要（個別対応に回す）
  const PAID_STAGES = new Set(["paid", "paid_delivered"]);
  if (PAID_STAGES.has(lead.stage)) {
    log.info("購入済みユーザーからのメッセージ（自動応答なし）", { userId });
    return;
  }

  // 無料鑑定を受け取り済みの人には、有料の案内だけ返す
  if (lead.freeReadingCount >= config.freeReading.limitPerUser) {
    const paymentUrl = await safePaymentUrl(lead);
    await line.respond({
      userId,
      replyToken: event.replyToken,
      texts: [render(MESSAGES.alreadyFree, { paymentUrl })],
    });
    return;
  }

  const patch = collectFields(lead, text);
  const merged = { ...lead, ...patch };

  // まだ足りない項目があれば聞き直す
  const question = nextQuestion(merged, text);
  if (question) {
    await store.upsertLead(userId, { ...patch, stage: question.stage });
    await line.respond({ userId, replyToken: event.replyToken, texts: [render(question.text, merged)] });
    return;
  }

  await store.upsertLead(userId, { ...patch, stage: "generating" });
  await line.respond({
    userId,
    replyToken: event.replyToken,
    texts: [render(MESSAGES.generating, merged)],
  });
  await deliverFreeReading({ ...merged, stage: "generating" });
}

/** メッセージ本文から拾えるものを拾う（ラベル付き優先、次に現在の質問への回答として解釈）。 */
export function collectFields(lead, text) {
  const patch = {};
  const labeled = extractLabeled(text);

  if (!lead.name && labeled.name) patch.name = labeled.name;
  if (!lead.birthday && labeled.birthday) patch.birthday = labeled.birthday;
  if (!lead.topic && labeled.topic) patch.topic = labeled.topic;

  const birthday = patch.birthday ?? lead.birthday;
  if (!birthday) {
    const parsed = parseBirthday(text);
    if (parsed) patch.birthday = parsed;
  }
  // 出生時刻は生年月日と同じメッセージに書かれることが多い
  if (!lead.birthTime && (patch.birthday || birthday)) {
    const time = parseBirthTime(text);
    if (time) patch.birthTime = time;
  }
  if (!lead.name && !patch.name && lead.stage === "awaiting_name" && looksLikeName(text)) {
    patch.name = text;
  }
  const hasName = patch.name ?? lead.name;
  const hasBirthday = patch.birthday ?? lead.birthday;
  if (hasName && hasBirthday && !lead.topic && !patch.topic && !parseBirthday(text)) {
    const topic = text.slice(0, 200).trim();
    if (topic) patch.topic = topic;
  }
  return patch;
}

/** 次に聞くべき質問。全部そろっていれば null。 */
export function nextQuestion(lead, lastText = "") {
  if (!lead.name) return { stage: "awaiting_name", text: MESSAGES.askName };
  if (!lead.birthday) {
    // 生年月日を書こうとして形式が崩れている場合は、その旨を伝える
    const looksLikeAttempt = /\d/.test(lastText) && lastText.length <= 40;
    return {
      stage: "awaiting_birthday",
      text: looksLikeAttempt ? MESSAGES.birthdayUnreadable : MESSAGES.askBirthday,
    };
  }
  if (!lead.topic) return { stage: "awaiting_topic", text: MESSAGES.askTopic };
  return null;
}

/** 鑑定を生成してLINEに送り、Discordへ報告し、有料案内まで出す。 */
export async function deliverFreeReading(lead) {
  const userId = lead.userId;
  if (generating.has(userId)) return;
  generating.add(userId);
  const startedAt = Date.now();
  try {
    const facts = profileFacts(lead.birthday);
    const text = await generate("free-reading", {
      name: lead.name,
      birthday: lead.birthday,
      birthTime: lead.birthTime || "不明",
      topic: lead.topic,
      today: ymd(),
      ...facts,
    });

    const saved = await store.saveReading({
      userId,
      kind: "free",
      text,
      meta: { name: lead.name, birthday: lead.birthday, topic: lead.topic },
    });
    await line.push(userId, [text]);
    const updated = await store.upsertLead(userId, {
      stage: "free_delivered",
      freeReadingCount: (lead.freeReadingCount ?? 0) + 1,
      lastFreeReadingAt: new Date().toISOString(),
      freeReadingId: saved.id,
      freeReadingFile: saved.file,
    });

    await discord.notify({
      kind: "free",
      title: "🔮 無料鑑定を納品しました",
      description: excerpt(text, 300),
      fields: [
        { name: "お名前", value: lead.name },
        { name: "生年月日", value: `${lead.birthday}（${facts.age}歳・${facts.zodiac}）` },
        { name: "本命星 / 数秘", value: `${facts.honmeisei} / ${facts.lifePath}` },
        { name: "相談内容", value: lead.topic, inline: false },
        { name: "文字数", value: `${text.length}文字` },
        { name: "生成時間", value: `${Math.round((Date.now() - startedAt) / 1000)}秒` },
        { name: "userId", value: `\`${userId}\`` },
      ],
    });

    await offerPaidReading(updated);
    return saved;
  } catch (err) {
    log.error("無料鑑定の生成に失敗", { userId, err: String(err) });
    await store.upsertLead(userId, { stage: "failed" });
    await line.push(userId, [MESSAGES.failure]).catch(() => {});
    await discord.notifyError(`無料鑑定の生成 (userId: ${userId})`, err);
    throw err;
  } finally {
    generating.delete(userId);
  }
}

/** 有料鑑定の案内を送る。決済リンクが未設定なら黙って飛ばす。 */
export async function offerPaidReading(lead) {
  const paymentUrl = await safePaymentUrl(lead);
  if (!paymentUrl) {
    log.warn("決済リンクが未設定のため有料案内をスキップ", { userId: lead.userId });
    return;
  }
  const delayMs = config.freeReading.offerDelayMin * 60000;
  const send = async () => {
    try {
      await line.push(lead.userId, [render(MESSAGES.paidOffer, { ...lead, paymentUrl })]);
      await store.upsertLead(lead.userId, { stage: "offered", paymentUrl });
    } catch (err) {
      log.error("有料案内の送信に失敗", { userId: lead.userId, err: String(err) });
    }
  };
  if (delayMs > 0) setTimeout(send, delayMs).unref?.();
  else await send();
}

async function safePaymentUrl(lead) {
  try {
    return await createPaymentUrl({
      userId: lead.userId,
      metadata: { name: lead.name ?? "", birthday: lead.birthday ?? "" },
    });
  } catch (err) {
    log.warn("決済リンクの生成に失敗", { err: String(err) });
    return "";
  }
}

/** 保存した無料鑑定の本文（有料鑑定のプロンプトで参照する）。 */
export async function readSavedReading(file) {
  if (!file) return "";
  try {
    const raw = await fs.readFile(file, "utf8");
    const idx = raw.indexOf("\n---\n");
    return idx === -1 ? raw : raw.slice(idx + 5).trim();
  } catch {
    return "";
  }
}
