/**
 * Threadsのコメントを拾って、公式LINEへ誘導する自動リプライ
 * ------------------------------------------------------------
 * 「投稿 → コメント → 無料鑑定はLINEで」という導線を人手なしで回すための処理。
 * 同じコメントに二度返さないよう、返信済みIDを保存する。
 */
import { config } from "../config.js";
import { log } from "../logger.js";
import { store } from "../store.js";
import * as threads from "../clients/threads.js";
import * as discord from "../clients/discord.js";
import { render } from "../lib/prompt.js";

/**
 * 直近の自分の投稿に付いた未返信コメントへ、順にリプライする。
 * @param {{lookbackPosts?: number}} opts 何件前の投稿まで見るか
 */
export async function replyToNewComments({ lookbackPosts = 5 } = {}) {
  if (!config.threads.autoReply) {
    log.debug("自動リプライは無効");
    return { replied: 0, skipped: 0 };
  }
  if (!config.threads.ctaUrl) {
    log.warn("THREADS_CTA_URL が未設定のため自動リプライを見送り");
    return { replied: 0, skipped: 0 };
  }

  const posts = await threads.listMyPosts(lookbackPosts);
  let replied = 0;
  let skipped = 0;
  const samples = [];

  for (const post of posts) {
    if (replied >= config.threads.replyMaxPerRun) break;
    let comments = [];
    try {
      comments = await threads.listReplies(post.id);
    } catch (err) {
      log.warn("コメント取得に失敗", { postId: post.id, err: String(err) });
      continue;
    }

    for (const comment of comments) {
      if (replied >= config.threads.replyMaxPerRun) break;
      if (comment.is_reply_owned_by_me) continue; // 自分の返信
      if (comment.hide_status === "HIDDEN") continue;
      if (await store.hasRepliedTo(comment.id)) {
        skipped += 1;
        continue;
      }
      const text = render(config.threads.replyTemplate, {
        ctaUrl: config.threads.ctaUrl,
        username: comment.username ?? "",
      });
      try {
        await threads.post(text, { replyToId: comment.id });
        await store.markReplied(comment.id);
        replied += 1;
        if (samples.length < 5) samples.push(`@${comment.username ?? "?"}: ${String(comment.text ?? "").slice(0, 60)}`);
      } catch (err) {
        log.error("自動リプライに失敗", { commentId: comment.id, err: String(err) });
        await store.markReplied(comment.id); // 同じコメントで失敗し続けないよう記録
      }
    }
  }

  if (replied > 0) {
    await discord.notify({
      kind: "post",
      title: "💬 コメントに自動リプライしました",
      description: samples.join("\n") || undefined,
      fields: [
        { name: "リプライ数", value: `${replied}件` },
        { name: "対象投稿", value: `直近${posts.length}件` },
      ],
    });
  }
  log.info("自動リプライ巡回が完了", { replied, skipped });
  return { replied, skipped };
}
