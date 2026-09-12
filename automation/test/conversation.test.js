import test from "node:test";
import assert from "node:assert/strict";
import { collectFields, nextQuestion } from "../src/flows/freeReading.js";
import { MESSAGES } from "../src/content/messages.js";

const emptyLead = { userId: "U1", name: "", birthday: "", birthTime: "", topic: "", stage: "awaiting_name" };

test("名前だけの返信を名前として受け取る", () => {
  const patch = collectFields(emptyLead, "さくら");
  assert.equal(patch.name, "さくら");
  assert.equal(nextQuestion({ ...emptyLead, ...patch }).text, MESSAGES.askBirthday);
});

test("3項目を1通で送ってきた場合、その場で全部そろう", () => {
  const patch = collectFields(emptyLead, "名前：さくら\n生年月日：1990年1月2日\n相談：仕事のこと");
  assert.deepEqual(
    { name: patch.name, birthday: patch.birthday, topic: patch.topic },
    { name: "さくら", birthday: "1990-01-02", topic: "仕事のこと" },
  );
  assert.equal(nextQuestion({ ...emptyLead, ...patch }), null);
});

test("生年月日と出生時刻を同じ行で送れる", () => {
  const lead = { ...emptyLead, name: "さくら", stage: "awaiting_birthday" };
  const patch = collectFields(lead, "1990年1月2日 13:30");
  assert.equal(patch.birthday, "1990-01-02");
  assert.equal(patch.birthTime, "13:30");
});

test("生年月日が読めない返信では聞き直す", () => {
  const lead = { ...emptyLead, name: "さくら", stage: "awaiting_birthday" };
  const patch = collectFields(lead, "たしか90年くらい");
  assert.equal(patch.birthday, undefined);
  assert.equal(nextQuestion({ ...lead, ...patch }, "たしか90年くらい").text, MESSAGES.birthdayUnreadable);
});

test("名前・生年月日の後の自由文は相談内容として扱う", () => {
  const lead = { ...emptyLead, name: "さくら", birthday: "1990-01-02", stage: "awaiting_topic" };
  const patch = collectFields(lead, "転職しようか迷っています");
  assert.equal(patch.topic, "転職しようか迷っています");
  assert.equal(nextQuestion({ ...lead, ...patch }), null);
});

test("既に埋まっている項目は上書きしない", () => {
  const lead = { ...emptyLead, name: "さくら", birthday: "1990-01-02", topic: "仕事", stage: "free_delivered" };
  const patch = collectFields(lead, "名前：たろう\n生年月日：2000年5月5日");
  assert.deepEqual(patch, {});
});

test("相談内容は長すぎても200文字で切る", () => {
  const lead = { ...emptyLead, name: "さくら", birthday: "1990-01-02", stage: "awaiting_topic" };
  const patch = collectFields(lead, "あ".repeat(500));
  assert.equal(patch.topic.length, 200);
});
