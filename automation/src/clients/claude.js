/**
 * Claude API（鑑定文の生成）
 * --------------------------
 * SDKを入れずに Messages API を直接叩く（依存パッケージを増やさないため）。
 * 一時的な失敗（429 / 5xx）はバックオフ付きで再試行する。
 */
import { config, requireEnv } from "../config.js";
import { log } from "../logger.js";
import { loadPrompt } from "../lib/prompt.js";

const RETRIABLE = new Set([408, 409, 429, 500, 502, 503, 529]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * prompts/<name>.md を使って本文を生成する。
 * @returns {Promise<string>} 生成されたテキスト
 */
export async function generate(promptName, vars, { maxRetries = 3 } = {}) {
  const { system, user } = await loadPrompt(promptName, vars);

  if (config.dryRun) {
    log.info("dry-run: Claude呼び出しをスキップ", { promptName });
    return `【DRY_RUN】${promptName} の生成結果がここに入ります。\n\n${user.slice(0, 300)}`;
  }
  requireEnv(["claude.apiKey"]);

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.claude.timeoutMs);
    try {
      const res = await fetch(`${config.claude.apiBase}/v1/messages`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": config.claude.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: config.claude.model,
          max_tokens: config.claude.maxTokens,
          ...(system ? { system } : {}),
          messages: [{ role: "user", content: user }],
        }),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        if (RETRIABLE.has(res.status) && attempt < maxRetries) {
          const waitMs = 1000 * 2 ** attempt;
          log.warn("Claude API 再試行", { status: res.status, attempt, waitMs });
          await sleep(waitMs);
          continue;
        }
        throw new Error(`Claude API ${res.status}: ${detail.slice(0, 500)}`);
      }

      const body = await res.json();
      const text = (body.content ?? [])
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
      if (!text) throw new Error("Claude API がテキストを返しませんでした");
      log.info("鑑定文を生成", { promptName, chars: text.length, model: config.claude.model });
      return text;
    } catch (err) {
      lastError = err;
      const retriable = err.name === "AbortError" || err.cause?.code === "ECONNRESET";
      if (retriable && attempt < maxRetries) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new Error("Claude API 呼び出しに失敗しました");
}
