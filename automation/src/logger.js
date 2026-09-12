/**
 * 1行1JSONのログ。Render/Fly/journald どこでもそのまま読める形にしておく。
 */
import { config } from "./config.js";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function emit(level, message, extra) {
  if (LEVELS[level] < (LEVELS[config.logLevel] ?? 20)) return;
  const line = { ts: new Date().toISOString(), level, message, ...extra };
  const text = JSON.stringify(line, (_k, v) => (v instanceof Error ? { name: v.name, message: v.message } : v));
  if (level === "error") console.error(text);
  else console.log(text);
}

export const log = {
  debug: (message, extra) => emit("debug", message, extra),
  info: (message, extra) => emit("info", message, extra),
  warn: (message, extra) => emit("warn", message, extra),
  error: (message, extra) => emit("error", message, extra),
};
