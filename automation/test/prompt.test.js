import test from "node:test";
import assert from "node:assert/strict";
import { splitPrompt, render, loadPrompt, stripComments } from "../src/lib/prompt.js";

test("===USER=== でsystemとuserに分かれる", () => {
  const { system, user } = splitPrompt("あなたは占い師です。\n===USER===\n鑑定してください。");
  assert.equal(system, "あなたは占い師です。");
  assert.equal(user, "鑑定してください。");
});

test("区切りが無ければ全体がuserになる", () => {
  const { system, user } = splitPrompt("鑑定してください。");
  assert.equal(system, "");
  assert.equal(user, "鑑定してください。");
});

test("HTMLコメントの説明書きはプロンプトに含めない", () => {
  assert.equal(stripComments("<!-- 説明 -->\n本文"), "本文");
});

test("差し込みは変数名で置換し、未定義は空になる", () => {
  assert.equal(render("{{name}}さん（{{age}}歳）", { name: "さくら", age: 36 }), "さくらさん（36歳）");
  assert.equal(render("{{ name }}", { name: "空白あり" }), "空白あり");
  assert.equal(render("[{{unknown}}]", {}), "[]");
});

test("実際のプロンプトファイルが読み込めて、変数が埋まる", async () => {
  const { system, user } = await loadPrompt("free-reading", {
    name: "さくら",
    birthday: "1990-01-02",
    topic: "仕事",
  });
  assert.ok(system.includes("占い師"));
  assert.ok(user.includes("さくら"));
  assert.ok(user.includes("1990-01-02"));
  assert.ok(!user.includes("{{"), "未置換の変数が残っている");
  assert.ok(!system.startsWith("<!--"), "コメントが残っている");
});

test("有料・投稿用のプロンプトも壊れていない", async () => {
  for (const name of ["paid-reading", "threads-post"]) {
    const { user } = await loadPrompt(name, { theme: "テーマ", maxChars: 400, freeReading: "無料鑑定本文" });
    assert.ok(user.length > 0, `${name} が空`);
  }
});
