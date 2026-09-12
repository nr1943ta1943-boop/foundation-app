/** タイムゾーン絡みの小道具（TIMEZONE基準の「今の時刻」「今日の日付」）。 */
import { config } from "../config.js";

/** その時刻を TIMEZONE で見たときの "HH:MM"。 */
export function hhmm(date = new Date(), timezone = config.timezone) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** その時刻を TIMEZONE で見たときの "YYYY-MM-DD"。 */
export function ymd(date = new Date(), timezone = config.timezone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** 「9/12(金) 20:00」のような表示用文字列。 */
export function jpDateTime(date = new Date(), timezone = config.timezone) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: timezone,
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
