import test from "node:test";
import assert from "node:assert/strict";
import { fitText, TEXT_LIMIT } from "../src/clients/threads.js";
import { pickTheme, THEMES } from "../src/content/posts.js";

test("CTA付きでも500文字に収まる", () => {
  const cta = "無料鑑定は公式LINEから↓\nhttps://lin.ee/xxxxxxx";
  const text = fitText("あ".repeat(600), cta);
  assert.ok(text.length <= TEXT_LIMIT, `${text.length}文字`);
  assert.ok(text.endsWith(cta), "CTAが削られている");
});

test("短い本文はそのまま、CTAが末尾に付く", () => {
  const text = fitText("今日の運勢です。", "LINEはこちら");
  assert.equal(text, "今日の運勢です。\n\nLINEはこちら");
});

test("CTAが無くても壊れない", () => {
  assert.equal(fitText("本文だけ", ""), "本文だけ");
});

test("同じ日でも投稿枠ごとに違うテーマを選ぶ", () => {
  const day = new Date("2026-09-12T00:00:00Z");
  const picked = [0, 1, 2].map((slot) => pickTheme(day, slot));
  assert.equal(new Set(picked).size, 3, "同じ日に同じテーマが重複している");
  for (const theme of picked) assert.ok(THEMES.includes(theme));
});

test("日が変わればテーマも進む", () => {
  const a = pickTheme(new Date("2026-09-12T00:00:00Z"), 0);
  const b = pickTheme(new Date("2026-09-13T00:00:00Z"), 0);
  assert.notEqual(a, b);
});
