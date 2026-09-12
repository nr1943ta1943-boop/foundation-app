/**
 * LINE Messaging API（無料鑑定の受付と納品）
 */
import { config, requireEnv } from "../config.js";
import { log } from "../logger.js";
import { chunkText } from "../lib/parse.js";

const MAX_MESSAGES_PER_REQUEST = 5;

function toMessages(texts) {
  return []
    .concat(texts)
    .flatMap((t) => chunkText(t))
    .map((text) => ({ type: "text", text }));
}

async function call(pathname, payload) {
  if (config.dryRun) {
    log.info("dry-run: LINE送信をスキップ", { pathname, payload });
    return { dryRun: true };
  }
  requireEnv(["line.accessToken"]);
  const res = await fetch(`${config.line.apiBase}${pathname}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.line.accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`LINE API ${pathname} ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res.json().catch(() => ({}));
}

/** 受信への返信。replyTokenは1回きり・約1分で失効する。 */
export async function reply(replyToken, texts) {
  const messages = toMessages(texts);
  if (messages.length === 0) return;
  // 5通を超える分は push で送る（replyは1リクエストのみ有効）
  const head = messages.slice(0, MAX_MESSAGES_PER_REQUEST);
  await call("/v2/bot/message/reply", { replyToken, messages: head });
  return messages.slice(MAX_MESSAGES_PER_REQUEST);
}

/** こちらから送る（鑑定結果の納品・有料案内など）。 */
export async function push(userId, texts) {
  const messages = toMessages(texts);
  for (let i = 0; i < messages.length; i += MAX_MESSAGES_PER_REQUEST) {
    await call("/v2/bot/message/push", {
      to: userId,
      messages: messages.slice(i, i + MAX_MESSAGES_PER_REQUEST),
    });
  }
}

/** replyToken があればreply、無ければpush。溢れた分はpushで補う。 */
export async function respond({ userId, replyToken, texts }) {
  if (replyToken) {
    try {
      const overflow = await reply(replyToken, texts);
      if (overflow?.length) {
        await push(userId, overflow.map((m) => m.text));
      }
      return;
    } catch (err) {
      log.warn("reply失敗のためpushに切り替え", { err: String(err) });
    }
  }
  await push(userId, texts);
}

export async function getProfile(userId) {
  if (config.dryRun) return { displayName: "(dry-run)", userId };
  requireEnv(["line.accessToken"]);
  const res = await fetch(`${config.line.apiBase}/v2/bot/profile/${encodeURIComponent(userId)}`, {
    headers: { authorization: `Bearer ${config.line.accessToken}` },
  });
  if (!res.ok) {
    log.warn("LINEプロフィール取得に失敗", { status: res.status });
    return { displayName: "", userId };
  }
  return res.json();
}
