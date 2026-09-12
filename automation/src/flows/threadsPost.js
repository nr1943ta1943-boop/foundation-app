/**
 * Threadsへの自動投稿
 * --------------------
 * テーマを1つ選び、prompts/threads-post.md で本文を作り、CTA（公式LINE導線）を
 * 付けて投稿する。Claudeが使えないときは固定文にフォールバックして投稿を止めない。
 */
import { config } from "../config.js";
import { log } from "../logger.js";
import { store } from "../store.js";
import * as threads from "../clients/threads.js";
import * as discord from "../clients/discord.js";
import { generate } from "../clients/claude.js";
import { THEMES, FALLBACK_POSTS, pickTheme } from "../content/posts.js";
import { ymd } from "../lib/time.js";

/** CTA行（末尾に付ける導線）。 */
export function ctaLine() {
  const { ctaText, ctaUrl } = config.threads;
  if (!ctaUrl) return ctaText ?? "";
  return `${ctaText}\n${ctaUrl}`;
}

/**
 * 1回分の投稿を作って公開する。
 * @param {{slotIndex?: number, theme?: string, dryText?: string}} opts
 */
export async function runScheduledPost({ slotIndex = 0, theme } = {}) {
  const cta = ctaLine();
  const chosenTheme = theme ?? pickTheme(new Date(), slotIndex, THEMES);
  const maxChars = Math.max(120, threads.TEXT_LIMIT - (cta ? cta.length + 2 : 0));

  let body;
  let generated = true;
  try {
    body = await generate("threads-post", {
      theme: chosenTheme,
      today: ymd(),
      maxChars,
      zodiacOfDay: "",
    });
  } catch (err) {
    generated = false;
    log.warn("投稿文の生成に失敗したため固定文を使用", { err: String(err) });
    body = FALLBACK_POSTS[Math.floor(Math.random() * FALLBACK_POSTS.length)];
  }

  const text = threads.fitText(body.trim(), cta);
  const posted = await threads.post(text);
  await store.recordPost({ id: posted.id, theme: chosenTheme, chars: text.length, generated });

  await discord.notify({
    kind: "post",
    title: "📝 Threadsに投稿しました",
    description: text,
    fields: [
      { name: "テーマ", value: chosenTheme, inline: false },
      { name: "文字数", value: `${text.length}/500` },
      { name: "生成", value: generated ? "Claude" : "固定文（フォールバック）" },
      { name: "投稿ID", value: `\`${posted.id}\`` },
    ],
  });
  return { id: posted.id, text, theme: chosenTheme };
}
