import test from "node:test";
import assert from "node:assert/strict";
import { parseBirthday, parseBirthTime, extractLabeled, looksLikeName, chunkText } from "../src/lib/parse.js";

test("生年月日: よくある書き方を拾える", () => {
  const expected = "1990-01-02";
  for (const input of [
    "1990年1月2日",
    "1990/1/2",
    "1990-01-02",
    "1990.1.2",
    "19900102",
    "１９９０年１月２日",
    "生年月日は1990年1月2日です",
  ]) {
    assert.equal(parseBirthday(input), expected, `失敗: ${input}`);
  }
});

test("生年月日: 和暦も西暦に変換する", () => {
  assert.equal(parseBirthday("昭和40年5月3日"), "1965-05-03");
  assert.equal(parseBirthday("平成2年1月2日"), "1990-01-02");
  assert.equal(parseBirthday("令和2年4月1日"), "2020-04-01");
});

test("生年月日: 存在しない日付や無関係な数字は拾わない", () => {
  assert.equal(parseBirthday("2000/2/30"), null);
  assert.equal(parseBirthday("1990年13月1日"), null);
  assert.equal(parseBirthday("こんにちは"), null);
  assert.equal(parseBirthday("090-1234-5678"), null);
});

test("出生時刻", () => {
  assert.equal(parseBirthTime("1990年1月2日 13:30"), "13:30");
  assert.equal(parseBirthTime("午後3時30分"), "15:30");
  assert.equal(parseBirthTime("10時"), "10:00");
  assert.equal(parseBirthTime("時間はわからない"), null);
  assert.equal(parseBirthTime("1990年1月2日"), null);
});

test("ラベル付き入力をまとめて拾える", () => {
  const got = extractLabeled("お名前：さくら\n生年月日：1990年1月2日\n相談：仕事のこと");
  assert.deepEqual(got, { name: "さくら", birthday: "1990-01-02", topic: "仕事のこと" });
});

test("ラベルの生年月日が読めなければ、その項目だけ落とす", () => {
  const got = extractLabeled("名前: さくら\n生年月日: わかりません");
  assert.equal(got.name, "さくら");
  assert.equal(got.birthday, undefined);
});

test("名前らしさの判定", () => {
  assert.equal(looksLikeName("さくら"), true);
  assert.equal(looksLikeName("1990年1月2日"), false);
  assert.equal(looksLikeName("12345"), false);
  assert.equal(looksLikeName("あ".repeat(30)), false);
});

test("長文はLINEの上限内に分割される", () => {
  const text = Array.from({ length: 60 }, (_, i) => `これは${i}番目の段落です。`).join("\n\n");
  const chunks = chunkText(text, 200);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) assert.ok(chunk.length <= 200, `長すぎる: ${chunk.length}`);
  assert.equal(chunks.join("").replace(/\s/g, ""), text.replace(/\s/g, ""));
});

test("短い文は分割しない", () => {
  assert.deepEqual(chunkText("こんにちは", 100), ["こんにちは"]);
  assert.deepEqual(chunkText("", 100), []);
});
