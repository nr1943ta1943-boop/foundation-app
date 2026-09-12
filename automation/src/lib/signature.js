/**
 * Webhook署名の検証
 * ------------------
 * LINEもStripeも「本文の生バイト列」に対する署名なので、
 * JSON.parse する前の Buffer をそのまま渡すこと（整形すると必ず落ちる）。
 */
import crypto from "node:crypto";

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * LINE: X-Line-Signature = Base64(HMAC-SHA256(channelSecret, rawBody))
 * @param {Buffer|string} rawBody
 */
export function verifyLineSignature(rawBody, signature, channelSecret) {
  if (!signature || !channelSecret) return false;
  const expected = crypto.createHmac("sha256", channelSecret).update(rawBody).digest("base64");
  return timingSafeEqualStr(expected, signature);
}

/**
 * Stripe: Stripe-Signature: t=<unix>,v1=<hex>[,v1=<hex>...]
 * 署名対象は `${t}.${rawBody}`。tolerance 秒より古いものは弾く（リプレイ対策）。
 */
export function verifyStripeSignature(rawBody, header, secret, { toleranceSec = 300, now = Date.now() } = {}) {
  if (!header || !secret) return { ok: false, reason: "missing_signature" };
  const parts = Object.create(null);
  const v1 = [];
  for (const item of String(header).split(",")) {
    const idx = item.indexOf("=");
    if (idx === -1) continue;
    const key = item.slice(0, idx).trim();
    const value = item.slice(idx + 1).trim();
    if (key === "v1") v1.push(value);
    else parts[key] = value;
  }
  const timestamp = Number.parseInt(parts.t ?? "", 10);
  if (!Number.isFinite(timestamp)) return { ok: false, reason: "missing_timestamp" };
  if (v1.length === 0) return { ok: false, reason: "missing_v1" };

  const ageSec = Math.abs(Math.floor(now / 1000) - timestamp);
  if (toleranceSec > 0 && ageSec > toleranceSec) return { ok: false, reason: "timestamp_out_of_tolerance" };

  const payload = Buffer.concat([Buffer.from(`${timestamp}.`, "utf8"), Buffer.from(rawBody)]);
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  const matched = v1.some((candidate) => timingSafeEqualStr(expected, candidate));
  return matched ? { ok: true } : { ok: false, reason: "signature_mismatch" };
}
