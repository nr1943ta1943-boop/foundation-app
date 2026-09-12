#!/usr/bin/env node
/**
 * いますぐThreadsに1本投稿する。
 * 外部cron（GitHub Actions等）から叩く運用にも使える。
 *   node scripts/post-now.js                      # テーマは自動選択
 *   node scripts/post-now.js "今日のテーマ"        # テーマ指定
 */
import { runScheduledPost } from "../src/flows/threadsPost.js";
import { log } from "../src/logger.js";

const theme = process.argv[2];
try {
  const result = await runScheduledPost(theme ? { theme } : {});
  log.info("投稿しました", { id: result.id, theme: result.theme });
  console.log(result.text);
} catch (err) {
  log.error("投稿に失敗", { err: String(err) });
  process.exitCode = 1;
}
