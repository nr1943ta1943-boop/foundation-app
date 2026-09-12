/**
 * 永続化
 * -------
 * DBを立てずに済むよう、JSONファイル1本 + 鑑定本文の個別ファイルで持つ。
 * - 書き込みは「一時ファイル→rename」で原子的に行う（途中で落ちても壊れない）
 * - 書き込みは1本のPromiseチェーンに直列化する（Webhookの同時着信対策）
 *
 * 規模が大きくなったら update() の中身をSQL/KVに差し替えれば、
 * 呼び出し側（flows/*）は触らずに済む。
 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";

const EMPTY = {
  version: 1,
  leads: {},        // LINE userId -> 見込み客
  orders: {},       // Stripe session id -> 入金
  threadsPosts: [], // 投稿履歴
  repliedThreadIds: [], // 自動リプライ済みのコメントid
  processed: { line: [], stripe: [] }, // 再送イベントの重複排除
  counters: { threadsPosts: 0, freeReadings: 0, paidOrders: 0 },
};

const KEEP_PROCESSED = 500;
const KEEP_POSTS = 200;
const KEEP_REPLIES = 1000;

export class Store {
  constructor(dir = config.dataDir) {
    this.dir = dir;
    this.file = path.join(dir, "store.json");
    this.readingsDir = path.join(dir, "readings");
    this.data = null;
    this.queue = Promise.resolve();
  }

  async load() {
    if (this.data) return this.data;
    await fs.mkdir(this.readingsDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.file, "utf8");
      this.data = { ...structuredClone(EMPTY), ...JSON.parse(raw) };
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
      this.data = structuredClone(EMPTY);
    }
    return this.data;
  }

  /** 読み取り専用アクセス。 */
  async read() {
    return this.load();
  }

  /**
   * データを書き換える。fn(data) の戻り値がそのまま update() の戻り値になる。
   * 直列化されるので、同時に呼ばれても読み書きが交錯しない。
   */
  async update(fn) {
    const run = async () => {
      const data = await this.load();
      const result = await fn(data);
      this.#prune(data);
      await this.#persist(data);
      return result;
    };
    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  #prune(data) {
    for (const key of ["line", "stripe"]) {
      const arr = data.processed[key];
      if (arr.length > KEEP_PROCESSED) data.processed[key] = arr.slice(-KEEP_PROCESSED);
    }
    if (data.threadsPosts.length > KEEP_POSTS) {
      data.threadsPosts = data.threadsPosts.slice(-KEEP_POSTS);
    }
    if (data.repliedThreadIds.length > KEEP_REPLIES) {
      data.repliedThreadIds = data.repliedThreadIds.slice(-KEEP_REPLIES);
    }
  }

  async #persist(data) {
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
    await fs.rename(tmp, this.file);
  }

  // ---- 見込み客（LINEユーザー）----

  async getLead(userId) {
    const data = await this.load();
    return data.leads[userId] ?? null;
  }

  async upsertLead(userId, patch) {
    return this.update((data) => {
      const now = new Date().toISOString();
      const current = data.leads[userId] ?? {
        userId,
        displayName: "",
        name: "",
        birthday: "",
        birthTime: "",
        topic: "",
        stage: "new",
        freeReadingCount: 0,
        paidCount: 0,
        createdAt: now,
      };
      const next = { ...current, ...patch, userId, updatedAt: now };
      data.leads[userId] = next;
      return next;
    });
  }

  // ---- 重複排除（同じWebhookイベントを二度処理しない）----

  /** 未処理なら true を返して記録する。既に処理済みなら false。 */
  async markProcessed(kind, id) {
    if (!id) return true;
    return this.update((data) => {
      const arr = data.processed[kind] ?? (data.processed[kind] = []);
      if (arr.includes(id)) return false;
      arr.push(id);
      return true;
    });
  }

  // ---- 鑑定本文 ----

  /** 本文はJSONに混ぜず個別ファイルへ。ログ/通知には全文を出さない。 */
  async saveReading({ userId, kind, text, meta = {} }) {
    const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`;
    const file = path.join(this.readingsDir, `${id}.md`);
    const header = [
      `# ${kind === "paid" ? "有料鑑定" : "無料鑑定"} ${id}`,
      `- userId: ${userId}`,
      `- createdAt: ${new Date().toISOString()}`,
      ...Object.entries(meta).map(([k, v]) => `- ${k}: ${v}`),
      "",
      "---",
      "",
    ].join("\n");
    await fs.mkdir(this.readingsDir, { recursive: true });
    await fs.writeFile(file, header + text, "utf8");
    // 有料の件数は入金時（recordOrder）に数えるので、ここでは無料だけ加算する。
    if (kind !== "paid") {
      await this.update((data) => {
        data.counters.freeReadings += 1;
      });
    }
    return { id, file };
  }

  // ---- Threads ----

  async recordPost(post) {
    return this.update((data) => {
      data.threadsPosts.push({ ...post, postedAt: new Date().toISOString() });
      data.counters.threadsPosts += 1;
      return post;
    });
  }

  async hasRepliedTo(commentId) {
    const data = await this.load();
    return data.repliedThreadIds.includes(commentId);
  }

  async markReplied(commentId) {
    return this.update((data) => {
      if (!data.repliedThreadIds.includes(commentId)) data.repliedThreadIds.push(commentId);
    });
  }

  // ---- 入金 ----

  async recordOrder(order) {
    return this.update((data) => {
      data.orders[order.sessionId] = { ...order, recordedAt: new Date().toISOString() };
      data.counters.paidOrders += 1;
      const lead = data.leads[order.userId];
      if (lead) {
        lead.paidCount = (lead.paidCount ?? 0) + 1;
        lead.stage = "paid";
        lead.updatedAt = new Date().toISOString();
      }
      return data.orders[order.sessionId];
    });
  }
}

export const store = new Store();
