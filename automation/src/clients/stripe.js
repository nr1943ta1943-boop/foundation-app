/**
 * Stripe（有料鑑定の決済リンク発行と入金検知）
 * ---------------------------------------------
 * 入金の紐付けは client_reference_id（= LINEのuserId）で行う。
 * これがあるので「誰が払ったか」をWebhook側で確実に特定できる。
 */
import { config, requireEnv } from "../config.js";
import { log } from "../logger.js";

/** client_reference_id に使える文字だけ残す（Stripeの制約: 英数と - _ ）。 */
export function safeReference(userId) {
  return String(userId).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 200);
}

/**
 * 決済URLを用意する。
 * - STRIPE_SECRET_KEY と STRIPE_PRICE_ID があれば Checkout Session を都度作成
 * - 無ければ Payment Link に client_reference_id を付けて返す
 */
export async function createPaymentUrl({ userId, metadata = {} }) {
  const reference = safeReference(userId);

  if (config.stripe.secretKey && config.stripe.priceId && !config.dryRun) {
    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("line_items[0][price]", config.stripe.priceId);
    form.set("line_items[0][quantity]", "1");
    form.set("client_reference_id", reference);
    if (config.stripe.successUrl) form.set("success_url", config.stripe.successUrl);
    for (const [key, value] of Object.entries(metadata)) {
      form.set(`metadata[${key}]`, String(value));
    }
    const res = await fetch(`${config.stripe.apiBase}/v1/checkout/sessions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.stripe.secretKey}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Stripe checkout.sessions ${res.status}: ${body?.error?.message ?? ""}`);
    log.info("Checkout Sessionを作成", { sessionId: body.id });
    return body.url;
  }

  if (config.dryRun && !config.stripe.paymentLinkUrl) {
    return `https://buy.stripe.com/dry-run?client_reference_id=${reference}`;
  }
  requireEnv(["stripe.paymentLinkUrl"]);
  const url = new URL(config.stripe.paymentLinkUrl);
  url.searchParams.set("client_reference_id", reference);
  return url.toString();
}

/** Webhookのイベント本体から、必要な情報だけ取り出す。 */
export function extractOrder(event) {
  const session = event?.data?.object ?? {};
  return {
    eventId: event?.id ?? "",
    type: event?.type ?? "",
    sessionId: session.id ?? "",
    userId: session.client_reference_id ?? "",
    amount: session.amount_total ?? 0,
    currency: (session.currency ?? "jpy").toUpperCase(),
    email: session.customer_details?.email ?? "",
    name: session.customer_details?.name ?? "",
    metadata: session.metadata ?? {},
    // status:"complete" だけでは0円セッション等も通ってしまうので支払状態で判定する
    paid: session.payment_status === "paid" || session.payment_status === "no_payment_required",
  };
}
