/**
 * 内蔵スケジューラ
 * -----------------
 * cronを外に持たずに済むよう、1分ごとに「今やるべき仕事」を確認する。
 * 実行済みかどうかは store に日付で記録するので、再起動しても二重投稿しない。
 *
 * サーバーを常駐させない構成（GitHub Actions等）にしたい場合は、
 * scripts/post-now.js などを外部cronから叩く形でも同じことができる。
 */
import { log } from "./logger.js";
import { store } from "./store.js";
import { config } from "./config.js";
import { hhmm, ymd } from "./lib/time.js";
import { runScheduledPost } from "./flows/threadsPost.js";
import { replyToNewComments } from "./flows/threadsReplies.js";
import { sendDailyReport } from "./flows/report.js";
import { notifyError } from "./clients/discord.js";

const TICK_MS = 60000;

/** その日その枠を未実行なら true を返し、実行済みとして記録する。 */
async function claim(key, day = ymd()) {
  return store.update((data) => {
    data.schedule ??= {};
    if (data.schedule[key] === day) return false;
    data.schedule[key] = day;
    return true;
  });
}

async function tick(now = new Date()) {
  const time = hhmm(now);

  // --- Threadsの定期投稿 ---
  const slotIndex = config.threads.postTimes.indexOf(time);
  if (slotIndex !== -1 && (await claim(`post@${time}`))) {
    try {
      await runScheduledPost({ slotIndex });
    } catch (err) {
      log.error("定期投稿に失敗", { err: String(err) });
      await notifyError("Threadsの定期投稿", err);
    }
  }

  // --- コメントへの自動リプライ ---
  const interval = config.threads.replyIntervalMin;
  if (config.threads.autoReply && interval > 0) {
    const minutesOfDay = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    if (minutesOfDay % interval === 0) {
      try {
        await replyToNewComments();
      } catch (err) {
        log.error("自動リプライ巡回に失敗", { err: String(err) });
      }
    }
  }

  // --- 日次レポート ---
  if (time === config.dailyReportTime && (await claim(`report@${time}`))) {
    try {
      await sendDailyReport();
    } catch (err) {
      log.error("日次レポートに失敗", { err: String(err) });
    }
  }
}

export function startScheduler() {
  log.info("スケジューラを開始", {
    postTimes: config.threads.postTimes,
    dailyReportTime: config.dailyReportTime,
    autoReply: config.threads.autoReply,
    timezone: config.timezone,
  });
  // 分の頭に合わせてから1分間隔で回す
  const msToNextMinute = 60000 - (Date.now() % 60000);
  const timer = setTimeout(() => {
    tick().catch((err) => log.error("tick失敗", { err: String(err) }));
    setInterval(() => tick().catch((err) => log.error("tick失敗", { err: String(err) })), TICK_MS);
  }, msToNextMinute);
  timer.unref?.();
  return () => clearTimeout(timer);
}

export { tick };
