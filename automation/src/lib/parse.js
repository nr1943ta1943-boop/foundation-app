/**
 * LINEの自由入力から鑑定に必要な項目を拾う
 * ------------------------------------------
 * 相手はフォームではなくチャットで書いてくるので、
 * 「ラベル付き（生年月日：1990/1/2）」も「素の一行（1990年1月2日）」も拾えるようにする。
 * 拾えなかった項目は無理に推測せず、呼び出し側が聞き直す。
 */

const ERA_BASE = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018, M: 1867, T: 1911, S: 1925, H: 1988, R: 2018 };

const FULLWIDTH_DIGITS = /[０-９]/g;

/** 全角数字・全角記号をASCIIへ。以降の正規表現を1本に保つための下ごしらえ。 */
export function normalize(text) {
  return String(text ?? "")
    .replace(FULLWIDTH_DIGITS, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[：]/g, ":")
    .replace(/[／]/g, "/")
    .replace(/[－ー―‐]/g, "-")
    .replace(/[　]/g, " ")
    .trim();
}

function isRealDate(y, m, d) {
  if (!(y >= 1900 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const pad = (n) => String(n).padStart(2, "0");

/**
 * 生年月日を "YYYY-MM-DD" で返す。見つからなければ null。
 * 対応: 1990/1/2, 1990-01-02, 1990年1月2日, 19900102, 平成2年1月2日, S40.5.3
 */
export function parseBirthday(input) {
  const text = normalize(input);

  // 和暦（昭和64年 など元号ごとの実在年数までは見ない。西暦換算後に実在日付チェック）
  const era = text.match(/(明治|大正|昭和|平成|令和|[MTSHR])\s*(\d{1,2})\s*[年.\-/]\s*(\d{1,2})\s*[月.\-/]\s*(\d{1,2})\s*日?/);
  if (era) {
    const base = ERA_BASE[era[1]];
    const y = base + Number(era[2]);
    const m = Number(era[3]);
    const d = Number(era[4]);
    if (isRealDate(y, m, d)) return `${y}-${pad(m)}-${pad(d)}`;
  }

  // 西暦（区切りあり）
  const western = text.match(/((?:19|20)\d{2})\s*[年.\-/]\s*(\d{1,2})\s*[月.\-/]\s*(\d{1,2})\s*日?/);
  if (western) {
    const [y, m, d] = [Number(western[1]), Number(western[2]), Number(western[3])];
    if (isRealDate(y, m, d)) return `${y}-${pad(m)}-${pad(d)}`;
  }

  // 8桁（19900102）。電話番号などと紛れないよう前後が数字でない場合のみ。
  const compact = text.match(/(?<![\d-])((?:19|20)\d{2})(\d{2})(\d{2})(?![\d-])/);
  if (compact) {
    const [y, m, d] = [Number(compact[1]), Number(compact[2]), Number(compact[3])];
    if (isRealDate(y, m, d)) return `${y}-${pad(m)}-${pad(d)}`;
  }

  return null;
}

/** 出生時刻 "HH:MM"。分からなければ null（占術によっては任意項目）。 */
export function parseBirthTime(input) {
  const text = normalize(input);
  if (/(不明|わからない|分からない|未定)/.test(text)) return null;
  const m = text.match(/(?:午前|午後)?\s*(\d{1,2})\s*(?::|時)\s*(\d{1,2})?\s*分?/);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (/午後/.test(text) && hour < 12) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

const LABELS = {
  name: /(?:お?名前|ニックネーム|呼び方|name)\s*[:：]?\s*(.+)/i,
  birthday: /(?:生年月日|誕生日|birth\w*)\s*[:：]?\s*(.+)/i,
  topic: /(?:相談|悩み|お悩み|知りたいこと|鑑定内容|テーマ)\s*[:：]?\s*(.+)/i,
};

/** ラベル付きで書かれた項目だけを抜き出す（1メッセージに複数行あってもOK）。 */
export function extractLabeled(input) {
  const out = {};
  for (const line of normalize(input).split(/\r?\n/)) {
    for (const [key, re] of Object.entries(LABELS)) {
      if (out[key]) continue;
      const m = line.match(re);
      if (m && m[1].trim()) out[key] = m[1].trim();
    }
  }
  if (out.birthday) {
    const parsed = parseBirthday(out.birthday);
    if (parsed) out.birthday = parsed;
    else delete out.birthday;
  }
  return out;
}

/** 名前として受け取ってよさそうか（長文・日付だけの行を弾く）。 */
export function looksLikeName(input) {
  const text = normalize(input);
  if (!text || text.length > 20) return false;
  if (parseBirthday(text)) return false;
  if (/^\d+$/.test(text)) return false;
  return true;
}

/** LINEのテキストは1通5000文字まで。区切りの良いところで分割する。 */
export function chunkText(text, limit = 4800) {
  const source = String(text ?? "").trim();
  if (source.length <= limit) return source ? [source] : [];
  const chunks = [];
  let rest = source;
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    // 段落 → 改行 → 句点 の順に、できるだけ自然な位置で切る
    let cut = window.lastIndexOf("\n\n");
    if (cut < limit * 0.5) cut = window.lastIndexOf("\n");
    if (cut < limit * 0.5) cut = window.lastIndexOf("。");
    if (cut < limit * 0.5) cut = limit;
    else if (window[cut] === "。") cut += 1;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
