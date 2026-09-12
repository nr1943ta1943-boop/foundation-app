#!/usr/bin/env node
/** その日の実績をDiscordに送る。引数で日付(YYYY-MM-DD)を指定できる。 */
import { sendDailyReport } from "../src/flows/report.js";
import { log } from "../src/logger.js";

try {
  const stats = await sendDailyReport(process.argv[2]);
  log.info("レポートを送信", stats);
} catch (err) {
  log.error("レポート送信に失敗", { err: String(err) });
  process.exitCode = 1;
}
