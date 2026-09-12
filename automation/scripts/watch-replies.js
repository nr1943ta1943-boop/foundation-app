#!/usr/bin/env node
/** 直近の投稿に付いたコメントへ、公式LINEの案内を自動リプライする。 */
import { replyToNewComments } from "../src/flows/threadsReplies.js";
import { log } from "../src/logger.js";

try {
  const result = await replyToNewComments();
  log.info("完了", result);
} catch (err) {
  log.error("自動リプライに失敗", { err: String(err) });
  process.exitCode = 1;
}
