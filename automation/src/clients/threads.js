/**
 * Threads Graph API（自動投稿・コメント取得・自動リプライ）
 * ---------------------------------------------------------
 * 投稿は2段構え:
 *   1) コンテナ作成 POST /{user-id}/threads?media_type=TEXT&text=...
 *   2) 公開       POST /{user-id}/threads_publish?creation_id=...
 * 本文は500文字まで。
 */
import { config, requireEnv } from "../config.js";
import { log } from "../logger.js";

export const TEXT_LIMIT = 500;

async function request(pathname, { method = "GET", params = {} } = {}) {
  requireEnv(["threads.accessToken", "threads.userId"]);
  const url = new URL(`${config.threads.apiBase}${pathname}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  url.searchParams.set("access_token", config.threads.accessToken);

  const res = await fetch(url, { method });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = body?.error?.message ?? `HTTP ${res.status}`;
    throw new Error(`Threads API ${method} ${pathname}: ${message}`);
  }
  return body;
}

/** 500文字に収める（超える場合はCTAを守るため本文側を削る）。 */
export function fitText(body, cta = "") {
  const tail = cta ? `\n\n${cta}` : "";
  const room = TEXT_LIMIT - tail.length;
  const trimmed = body.length > room ? `${body.slice(0, room - 1).trimEnd()}…` : body;
  return `${trimmed}${tail}`;
}

/**
 * テキスト投稿。replyToId を渡すとその投稿/コメントへの返信になる。
 * @returns {Promise<{id: string, text: string}>}
 */
export async function post(text, { replyToId } = {}) {
  if (config.dryRun) {
    log.info("dry-run: Threads投稿をスキップ", { text, replyToId });
    return { id: `dryrun-${Date.now()}`, text };
  }
  const container = await request(`/${config.threads.userId}/threads`, {
    method: "POST",
    params: { media_type: "TEXT", text, reply_to_id: replyToId },
  });
  if (!container.id) throw new Error("Threads: creation_id が取得できませんでした");

  const published = await request(`/${config.threads.userId}/threads_publish`, {
    method: "POST",
    params: { creation_id: container.id },
  });
  log.info("Threadsに投稿", { id: published.id, replyToId, chars: text.length });
  return { id: published.id, text };
}

/** 直近の自分の投稿。 */
export async function listMyPosts(limit = 10) {
  if (config.dryRun) return [];
  const body = await request(`/${config.threads.userId}/threads`, {
    params: { fields: "id,text,timestamp,permalink", limit },
  });
  return body.data ?? [];
}

/** ある投稿へのコメント一覧。 */
export async function listReplies(mediaId) {
  if (config.dryRun) return [];
  const body = await request(`/${mediaId}/replies`, {
    params: { fields: "id,text,username,timestamp,replied_to,is_reply_owned_by_me,hide_status", reverse: false },
  });
  return body.data ?? [];
}
