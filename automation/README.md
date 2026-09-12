# 鑑定自動化ワーカー（Threads → 公式LINE無料鑑定 → 有料鑑定）

Threadsへの投稿から、無料鑑定、有料鑑定の成約報告までを自動で回すNodeワーカーです。
**外部パッケージをひとつも使っていない**ので、`npm install` なしで動きます（Node 20以上）。

```
  ①Threadsに自動投稿（1日3回・文面はClaudeが生成）
        │  投稿末尾に公式LINEの導線を自動で付与
        ├─ コメントが付いたら自動リプライでLINEへ誘導
        ▼
  ②公式LINEで友だち追加
        │  名前・生年月日・相談内容をチャットでヒアリング
        ▼
  ③3項目がそろった瞬間に無料鑑定を生成してLINEへ納品
        │
        ├──▶ 💬 Discordへ報告（誰に・何を・鑑定の冒頭）
        │
        ▼
  ④無料鑑定の直後にStripeの決済リンクを自動送付
        │
        ▼
  ⑤入金（Stripe Webhook）
        ├──▶ 💰 Discordへ成約報告（金額・お客様・無料鑑定からの経過時間）
        └──▶ 本鑑定を自動生成してLINEへ納品
        ▼
  ⑥21:00に当日の実績（投稿→友だち→無料→有料）をDiscordへ
```

---

## まず動かしてみる（設定ゼロ）

```bash
cd automation
npm run simulate
```

友だち追加から入金・本鑑定の納品まで、**実際に飛ぶ文面をすべてログに出して**通しで確認できます。
`DRY_RUN` で動くので、LINEにもThreadsにもDiscordにも何も送信されません。

テストも依存なしで走ります。

```bash
npm test        # 66件
```

---

## 本番で動かすための準備

`.env.example` を `.env` にコピーして、以下を埋めていきます。
**全部そろわなくても動きます**（例：Threadsだけ先に自動化する、など）。

### 1. 公式LINE（無料鑑定の受付・納品）

1. [LINE Developers](https://developers.line.biz/) で Messaging API チャネルを作成
2. `LINE_CHANNEL_SECRET`（チャネル基本設定）と `LINE_CHANNEL_ACCESS_TOKEN`（Messaging API設定）を取得
3. Webhook URL に `https://あなたのドメイン/line/webhook` を設定し、Webhookを「利用する」に
4. 「応答メッセージ」はオフ、「Webhook」はオンにする（自動応答が二重になるため）

### 2. Threads（自動投稿）

1. [Meta for Developers](https://developers.facebook.com/) でアプリを作り、Threads APIを追加
2. 長期アクセストークンと Threads ユーザーIDを取得 → `THREADS_ACCESS_TOKEN` / `THREADS_USER_ID`
3. `THREADS_CTA_URL` に公式LINEの友だち追加URL（`https://lin.ee/xxxx`）を入れる
   - これが投稿の末尾とコメント返信に自動で入り、集客の導線になります

### 3. Claude（鑑定文の生成）

1. [Anthropic Console](https://console.anthropic.com/) でAPIキーを発行 → `ANTHROPIC_API_KEY`
2. モデルは `CLAUDE_MODEL`（既定 `claude-sonnet-5`）で変更できます

### 4. Stripe（有料鑑定の入金検知）

1. 商品を作り、**Payment Link** を1本発行 → `STRIPE_PAYMENT_LINK_URL`
2. Webhookを追加：送信先 `https://あなたのドメイン/stripe/webhook`、イベントは
   `checkout.session.completed`（分割払い等を使うなら `checkout.session.async_payment_succeeded` も）
3. 署名シークレット（`whsec_...`）を `STRIPE_WEBHOOK_SECRET` に

> **誰が払ったかの紐付け**は `client_reference_id` で行います。
> LINEに決済リンクを送るとき、そのお客様のLINE userId を自動で付けているので、
> 入金Webhookが来た瞬間に「無料鑑定を受けたあの人が買った」と特定できます。

### 5. Discord（報告）

1. 報告したいチャンネル → 連携サービス → ウェブフックを作成 → URLを `DISCORD_WEBHOOK_URL`
2. 売上だけ別チャンネルに分けたい場合は `DISCORD_SALES_WEBHOOK_URL` も設定

---

## 起動

```bash
cd automation
node --env-file=.env src/server.js     # または npm start
```

これ1本で「Webhookの受付」と「定期実行（投稿・コメント巡回・日次レポート）」の両方が動きます。

| エンドポイント | 用途 |
| --- | --- |
| `POST /line/webhook` | 公式LINEからのイベント |
| `POST /stripe/webhook` | Stripeの入金イベント |
| `GET /healthz` | 死活監視 |
| `GET /admin/stats?token=...` | 当日の実績をJSONで確認 |
| `POST /admin/post?token=...` | いますぐ1本投稿 |
| `POST /admin/report?token=...` | いますぐ日次レポート |

Webhookは「署名を検証 → すぐ200を返す → 裏で鑑定を生成」という順で処理します。
鑑定の生成に数十秒かかっても、LINEやStripeがタイムアウトして同じイベントを再送してくることはありません
（再送が来ても、イベントIDで重複を弾きます）。

### 常駐させる（systemdの例）

```ini
[Unit]
Description=uranai automation
After=network.target

[Service]
WorkingDirectory=/opt/uranai/automation
ExecStart=/usr/bin/node --env-file=/opt/uranai/automation/.env src/server.js
Restart=always
User=uranai

[Install]
WantedBy=multi-user.target
```

### サーバーを常駐させない構成

投稿・巡回・レポートは単発でも実行できるので、外部のcronやGitHub Actionsから叩く形でも運用できます
（ただしLINEとStripeのWebhookを受けるには常駐が必要です）。

```bash
npm run post              # いますぐ1本投稿（テーマ自動）
npm run post "満月の話"    # テーマ指定
npm run replies           # コメントへの自動リプライを1巡
npm run report            # 日次レポートを送信
```

---

## 運用で触るところ

日々の改善は、**コードではなくこの3か所**を書き換えます。

| 変えたいもの | 触るファイル |
| --- | --- |
| 鑑定の作風・長さ・構成 | `prompts/free-reading.md` / `prompts/paid-reading.md` |
| Threads投稿の書き方 | `prompts/threads-post.md` |
| 投稿のネタ（テーマ一覧） | `src/content/posts.js` |
| LINEの案内文・質問文・有料案内 | `src/content/messages.js` |
| 投稿時刻・無料鑑定の回数制限など | `.env` |

プロンプトは**毎回ファイルから読み直す**ので、書き換えたら再起動なしで次の鑑定から反映されます。

プロンプトで使える差し込み変数（生年月日から機械的に計算した値です）:
`{{name}}` `{{birthday}}` `{{birthTime}}` `{{topic}}` `{{age}}` `{{zodiac}}` `{{eto}}`
`{{lifePath}}` `{{honmeisei}}` `{{today}}`

---

## データとプライバシー

- 保存先は `data/`（`.gitignore` 済み）。DBは不要です。
  - `data/store.json` … お客様の状態、入金、投稿履歴
  - `data/readings/*.md` … 鑑定の本文（1件1ファイル）
- **鑑定の本文はDiscordにもログにも全文は出しません**（Discordは冒頭300文字の抜粋のみ）。
- お客様の識別はLINEのuserIdのみで、メールアドレスはStripeから来たものだけを扱います。
- バックアップは `data/` ごとコピーすれば足ります。

---

## 気をつける点

- **Threadsの投稿は500文字まで。** CTAを守ったうえで本文側を自動で切り詰めます。
- **自動リプライは連投に見えやすい**ので、`THREADS_REPLY_MAX_PER_RUN`（既定10件/巡回）で上限をかけています。
  アカウントの安全のため、最初は `THREADS_AUTO_REPLY=false` で様子を見るのも手です。
- **無料鑑定は1人1回**（`FREE_READING_LIMIT`）。2回目以降は有料案内を返します。
- Claudeの生成が失敗したときは、お客様には「確認してお送りします」と返し、**Discordにエラーを飛ばして人が拾えるように**しています（黙って落ちません）。
- Threadsの投稿文の生成に失敗したときは、`src/content/posts.js` の固定文で投稿を続けます（アカウントを止めない）。
- 占いの内容として、断定的な不幸の予言や医療・法律・投資の助言をしないよう、プロンプト側で禁止しています。書き換える際も残すことをおすすめします。

---

## ファイル構成

```
automation/
├── prompts/            # 鑑定・投稿のプロンプト（ここを編集して育てる）
├── src/
│   ├── server.js       # Webhookサーバー（LINE / Stripe / 管理用）
│   ├── scheduler.js    # 定期実行（投稿・コメント巡回・日次レポート）
│   ├── config.js       # 環境変数の一元管理
│   ├── store.js        # 永続化（JSONファイル／原子的書き込み）
│   ├── clients/        # 外部API（line / threads / discord / claude / stripe）
│   ├── flows/          # 業務の流れ（無料鑑定・有料鑑定・投稿・リプライ・レポート）
│   ├── lib/            # 署名検証・入力解析・占術計算・プロンプト差し込み
│   └── content/        # 投稿テーマ・LINEの定型文
├── scripts/            # 単発実行用CLI（post / replies / report / simulate）
└── test/               # テスト（node:test・66件）
```
