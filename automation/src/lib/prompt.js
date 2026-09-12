/**
 * プロンプトの読み込みと差し込み
 * --------------------------------
 * 鑑定の「中身」は prompts/*.md に置き、コードからは変数を差し込むだけにする。
 * 文言を変えたいときはmdを編集するだけでよく、再起動もいらない（毎回読み直す）。
 *
 * ファイル書式:
 *   1) 先頭から `===USER===` の行まで … system プロンプト
 *   2) `===USER===` 以降        … user メッセージ
 *   区切り行が無ければ、ファイル全体を user メッセージとして扱う。
 *
 * 差し込みは {{変数名}}。未定義の変数は空文字になる。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROMPT_DIR = process.env.PROMPT_DIR
  ? path.resolve(process.env.PROMPT_DIR)
  : path.resolve(fileURLToPath(new URL("../../prompts", import.meta.url)));

const SEPARATOR = /^===\s*USER\s*===\s*$/m;

/** ファイル冒頭の <!-- 説明 --> はプロンプトに含めない。 */
export function stripComments(text) {
  return String(text).replace(/<!--[\s\S]*?-->/g, "").trim();
}

export function splitPrompt(input) {
  const text = stripComments(input);
  const match = text.match(SEPARATOR);
  if (!match) return { system: "", user: text.trim() };
  return {
    system: text.slice(0, match.index).trim(),
    user: text.slice(match.index + match[0].length).trim(),
  };
}

export function render(template, vars = {}) {
  return String(template).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_all, key) => {
    const value = key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), vars);
    return value === undefined || value === null ? "" : String(value);
  });
}

/** prompts/<name>.md を読み、変数を差し込んで {system, user} を返す。 */
export async function loadPrompt(name, vars = {}) {
  const file = path.join(PROMPT_DIR, `${name}.md`);
  const raw = await fs.readFile(file, "utf8");
  const { system, user } = splitPrompt(raw);
  return { system: render(system, vars), user: render(user, vars), file };
}

export { PROMPT_DIR };
