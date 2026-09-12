import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Store } from "../src/store.js";

async function tempStore() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "uranai-store-"));
  return { store: new Store(dir), dir };
}

test("見込み客を作成・更新できる", async () => {
  const { store } = await tempStore();
  await store.upsertLead("U1", { name: "さくら" });
  await store.upsertLead("U1", { birthday: "1990-01-02" });
  const lead = await store.getLead("U1");
  assert.equal(lead.name, "さくら");
  assert.equal(lead.birthday, "1990-01-02");
  assert.equal(lead.freeReadingCount, 0);
});

test("同じイベントIDは一度しか処理しない", async () => {
  const { store } = await tempStore();
  assert.equal(await store.markProcessed("line", "evt-1"), true);
  assert.equal(await store.markProcessed("line", "evt-1"), false);
  assert.equal(await store.markProcessed("stripe", "evt-1"), true, "種別が違えば別扱い");
});

test("同時に書き込んでも取りこぼさない", async () => {
  const { store } = await tempStore();
  await Promise.all(
    Array.from({ length: 50 }, (_, i) => store.update((data) => {
      data.counters.freeReadings += 1;
      data.leads[`U${i}`] = { userId: `U${i}` };
    })),
  );
  const data = await store.read();
  assert.equal(data.counters.freeReadings, 50);
  assert.equal(Object.keys(data.leads).length, 50);
});

test("保存したデータは読み直せる（プロセス再起動を想定）", async () => {
  const { store, dir } = await tempStore();
  await store.upsertLead("U1", { name: "さくら" });
  const reopened = new Store(dir);
  assert.equal((await reopened.getLead("U1")).name, "さくら");
});

test("鑑定本文はJSONではなく個別ファイルに保存する", async () => {
  const { store, dir } = await tempStore();
  const saved = await store.saveReading({ userId: "U1", kind: "free", text: "鑑定の本文", meta: { name: "さくら" } });
  const body = await fs.readFile(saved.file, "utf8");
  assert.ok(body.includes("鑑定の本文"));
  assert.ok(saved.file.startsWith(path.join(dir, "readings")));
  const json = await fs.readFile(path.join(dir, "store.json"), "utf8");
  assert.ok(!json.includes("鑑定の本文"), "本文がstore.jsonに混ざっている");
  assert.equal((await store.read()).counters.freeReadings, 1);
});

test("入金を記録すると見込み客も成約状態になる", async () => {
  const { store } = await tempStore();
  await store.upsertLead("U1", { name: "さくら" });
  await store.recordOrder({ sessionId: "cs_1", userId: "U1", amount: 5000, currency: "JPY" });
  const lead = await store.getLead("U1");
  assert.equal(lead.paidCount, 1);
  assert.equal(lead.stage, "paid");
  assert.equal((await store.read()).counters.paidOrders, 1);
});

test("返信済みコメントを覚えている", async () => {
  const { store } = await tempStore();
  assert.equal(await store.hasRepliedTo("c1"), false);
  await store.markReplied("c1");
  assert.equal(await store.hasRepliedTo("c1"), true);
});
