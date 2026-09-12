import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verifyLineSignature, verifyStripeSignature } from "../src/lib/signature.js";

const SECRET = "test-channel-secret";
const body = Buffer.from(JSON.stringify({ events: [{ type: "message" }] }), "utf8");

test("LINE: 正しい署名を受け入れる", () => {
  const signature = crypto.createHmac("sha256", SECRET).update(body).digest("base64");
  assert.equal(verifyLineSignature(body, signature, SECRET), true);
});

test("LINE: 本文が改ざんされたら弾く", () => {
  const signature = crypto.createHmac("sha256", SECRET).update(body).digest("base64");
  assert.equal(verifyLineSignature(Buffer.from("{}"), signature, SECRET), false);
});

test("LINE: 署名やシークレットが無ければ弾く", () => {
  assert.equal(verifyLineSignature(body, "", SECRET), false);
  assert.equal(verifyLineSignature(body, "abc", ""), false);
});

const stripeSecret = "whsec_testsecret";
const stripeBody = Buffer.from(JSON.stringify({ id: "evt_1", type: "checkout.session.completed" }), "utf8");
const sign = (timestamp, secret = stripeSecret, payload = stripeBody) =>
  crypto.createHmac("sha256", secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), payload])).digest("hex");

test("Stripe: 正しい署名を受け入れる", () => {
  const t = Math.floor(Date.now() / 1000);
  const header = `t=${t},v1=${sign(t)}`;
  assert.deepEqual(verifyStripeSignature(stripeBody, header, stripeSecret), { ok: true });
});

test("Stripe: 複数のv1のうち1つ合っていれば受け入れる（鍵ローテーション中）", () => {
  const t = Math.floor(Date.now() / 1000);
  const header = `t=${t},v1=${"0".repeat(64)},v1=${sign(t)}`;
  assert.equal(verifyStripeSignature(stripeBody, header, stripeSecret).ok, true);
});

test("Stripe: 古いタイムスタンプはリプレイとして弾く", () => {
  const t = Math.floor(Date.now() / 1000) - 3600;
  const header = `t=${t},v1=${sign(t)}`;
  const result = verifyStripeSignature(stripeBody, header, stripeSecret, { toleranceSec: 300 });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "timestamp_out_of_tolerance");
});

test("Stripe: 署名が違えば弾く", () => {
  const t = Math.floor(Date.now() / 1000);
  const header = `t=${t},v1=${sign(t, "wrong-secret")}`;
  assert.equal(verifyStripeSignature(stripeBody, header, stripeSecret).reason, "signature_mismatch");
});

test("Stripe: 本文が1バイトでも違えば弾く", () => {
  const t = Math.floor(Date.now() / 1000);
  const header = `t=${t},v1=${sign(t)}`;
  const tampered = Buffer.from(JSON.stringify({ id: "evt_2", type: "checkout.session.completed" }));
  assert.equal(verifyStripeSignature(tampered, header, stripeSecret).ok, false);
});

test("Stripe: ヘッダが欠けていれば弾く", () => {
  assert.equal(verifyStripeSignature(stripeBody, "", stripeSecret).reason, "missing_signature");
  assert.equal(verifyStripeSignature(stripeBody, "t=123", stripeSecret).reason, "missing_v1");
  assert.equal(verifyStripeSignature(stripeBody, "v1=abc", stripeSecret).reason, "missing_timestamp");
});
