/**
 * Discord Webhook（報告）
 * -----------------------
 * 通知は「見て判断できる最小限」に絞る。鑑定本文の全文は送らず抜粋のみ。
 */
import { config } from "../config.js";
import { log } from "../logger.js";

export const COLORS = {
  free: 0x5865f2,   // 無料鑑定：青
  paid: 0x57f287,   // 有料成約：緑
  post: 0x9b59b6,   // Threads投稿：紫
  report: 0xfee75c, // 日次レポート：黄
  error: 0xed4245,  // エラー：赤
};

/** Discordの制限に合わせて切り詰める。 */
const clip = (text, max) => {
  const s = String(text ?? "");
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
};

/**
 * @param {object} opts
 * @param {"free"|"paid"|"post"|"report"|"error"} [opts.kind] 送り先と色の選択
 */
export async function notify({ kind = "free", title, description = "", fields = [], url }) {
  const target =
    kind === "paid" && config.discord.salesWebhookUrl
      ? config.discord.salesWebhookUrl
      : config.discord.webhookUrl;

  const embed = {
    title: clip(title, 256),
    description: clip(description, 4000),
    color: COLORS[kind] ?? COLORS.free,
    timestamp: new Date().toISOString(),
    fields: fields
      .filter((f) => f && f.value !== undefined && f.value !== "")
      .slice(0, 25)
      .map((f) => ({ name: clip(f.name, 256), value: clip(f.value, 1024), inline: f.inline ?? true })),
    ...(url ? { url } : {}),
  };

  if (!target || config.dryRun) {
    log.info("dry-run/未設定: Discord通知をスキップ", { kind, title, fields: embed.fields });
    return;
  }

  const res = await fetch(target, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: config.discord.username, embeds: [embed] }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    log.error("Discord通知に失敗", { status: res.status, detail: detail.slice(0, 200) });
  }
}

/** 例外をDiscordに流す。通知の失敗で本処理を巻き込まないよう握りつぶす。 */
export async function notifyError(context, err) {
  try {
    await notify({
      kind: "error",
      title: `⚠️ エラー: ${context}`,
      description: `\`\`\`\n${clip(err?.stack ?? String(err), 1500)}\n\`\`\``,
    });
  } catch (nested) {
    log.error("エラー通知自体に失敗", { err: String(nested) });
  }
}
