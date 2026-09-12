/**
 * 設定の一元管理
 * ---------------
 * 環境変数はここでだけ読む。呼び出し側は config.xxx を参照する。
 * 未設定でも import 時には落とさず、実際に使う直前に requireEnv() で検査する。
 * （Threadsだけ使いたい／LINEだけ試したい、という部分起動を許すため）
 */
const bool = (v, fallback = false) => {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(v).toLowerCase());
};
const int = (v, fallback) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
};
const list = (v) =>
  String(v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const config = {
  // ---- 実行まわり ----
  port: int(process.env.PORT, 3000),
  timezone: process.env.TIMEZONE || "Asia/Tokyo",
  dataDir: process.env.DATA_DIR || "./data",
  // DRY_RUN=true なら外部APIに一切送信せず、送るはずだった内容をログに出す
  dryRun: bool(process.env.DRY_RUN, false),
  logLevel: process.env.LOG_LEVEL || "info",
  adminToken: process.env.ADMIN_TOKEN || "",

  // ---- Threads（集客・自動投稿）----
  threads: {
    userId: process.env.THREADS_USER_ID || "",
    accessToken: process.env.THREADS_ACCESS_TOKEN || "",
    apiBase: process.env.THREADS_API_BASE || "https://graph.threads.net/v1.0",
    // 投稿する時刻（TIMEZONE基準）。例: "08:00,12:30,20:00"
    postTimes: list(process.env.THREADS_POST_TIMES || "08:00,12:30,20:00"),
    // 投稿末尾に付ける導線（公式LINEの友だち追加URL）
    ctaUrl: process.env.THREADS_CTA_URL || "",
    ctaText: process.env.THREADS_CTA_TEXT || "無料鑑定はプロフィールの公式LINEから↓",
    // コメントへの自動リプライ（LINEへ誘導）
    autoReply: bool(process.env.THREADS_AUTO_REPLY, true),
    replyIntervalMin: int(process.env.THREADS_REPLY_INTERVAL_MIN, 10),
    replyTemplate:
      process.env.THREADS_REPLY_TEMPLATE ||
      "コメントありがとうございます！無料鑑定は公式LINEでお受けしています🔮 {{ctaUrl}}",
    // 1回の巡回でリプライする上限（連投防止）
    replyMaxPerRun: int(process.env.THREADS_REPLY_MAX_PER_RUN, 10),
  },

  // ---- 公式LINE（無料鑑定の受付・納品）----
  line: {
    channelSecret: process.env.LINE_CHANNEL_SECRET || "",
    accessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || "",
    apiBase: process.env.LINE_API_BASE || "https://api.line.me",
  },

  // ---- Claude（鑑定文の生成）----
  claude: {
    apiKey: process.env.ANTHROPIC_API_KEY || "",
    apiBase: process.env.ANTHROPIC_API_BASE || "https://api.anthropic.com",
    model: process.env.CLAUDE_MODEL || "claude-sonnet-5",
    maxTokens: int(process.env.CLAUDE_MAX_TOKENS, 2000),
    // 生成が詰まったときに待たせすぎない
    timeoutMs: int(process.env.CLAUDE_TIMEOUT_MS, 120000),
  },

  // ---- Stripe（有料鑑定の入金検知）----
  stripe: {
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
    secretKey: process.env.STRIPE_SECRET_KEY || "",
    apiBase: process.env.STRIPE_API_BASE || "https://api.stripe.com",
    // 決済リンク（Payment Link）。client_reference_id を付けて個別化する
    paymentLinkUrl: process.env.STRIPE_PAYMENT_LINK_URL || "",
    // Checkout Session を都度作る場合はこちら（任意）
    priceId: process.env.STRIPE_PRICE_ID || "",
    successUrl: process.env.STRIPE_SUCCESS_URL || "",
    toleranceSec: int(process.env.STRIPE_TOLERANCE_SEC, 300),
  },

  // ---- Discord（報告）----
  discord: {
    // 無料鑑定・稼働ログ用
    webhookUrl: process.env.DISCORD_WEBHOOK_URL || "",
    // 有料成約用（未設定なら上と同じ先に送る）
    salesWebhookUrl: process.env.DISCORD_SALES_WEBHOOK_URL || "",
    username: process.env.DISCORD_USERNAME || "鑑定ボット",
  },

  // ---- 日次レポート ----
  dailyReportTime: process.env.DAILY_REPORT_TIME || "21:00",

  // ---- 無料鑑定の運用 ----
  freeReading: {
    // 同一ユーザーが無料鑑定を受けられる回数
    limitPerUser: int(process.env.FREE_READING_LIMIT, 1),
    // 無料鑑定を送ったあと、有料案内を送るまでの間（分）。0なら即送信
    offerDelayMin: int(process.env.PAID_OFFER_DELAY_MIN, 0),
  },
};

/** 使う直前に必須項目を検査する。足りなければ理由付きで落とす。 */
export function requireEnv(names) {
  const missing = names.filter((name) => {
    const value = name.split(".").reduce((o, k) => (o ?? {})[k], config);
    return !value;
  });
  if (missing.length > 0) {
    throw new Error(
      `必要な設定が足りません: ${missing.join(", ")}\n` +
        `automation/.env.example を参考に .env を用意してください。`,
    );
  }
}
