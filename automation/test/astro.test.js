import test from "node:test";
import assert from "node:assert/strict";
import { zodiacSign, honmeisei, etoOf, lifePathNumber, ageAt, profileFacts } from "../src/lib/astro.js";

test("星座は境界日で正しく切り替わる", () => {
  const cases = [
    [1, 19, "山羊座"], [1, 20, "水瓶座"], [2, 18, "水瓶座"], [2, 19, "魚座"],
    [3, 20, "魚座"], [3, 21, "牡羊座"], [6, 21, "双子座"], [6, 22, "蟹座"],
    [10, 23, "天秤座"], [10, 24, "蠍座"], [11, 22, "蠍座"], [11, 23, "射手座"],
    [12, 21, "射手座"], [12, 22, "山羊座"], [12, 31, "山羊座"],
  ];
  for (const [month, day, expected] of cases) {
    assert.equal(zodiacSign(month, day), expected, `${month}/${day}`);
  }
});

test("九星の本命星は9年周期で1つずつ戻る", () => {
  assert.equal(honmeisei(1985, 8, 23), "六白金星");
  assert.equal(honmeisei(1986, 8, 23), "五黄土星");
  assert.equal(honmeisei(1990, 6, 1), "一白水星");
  assert.equal(honmeisei(1994, 8, 23), "六白金星"); // 9年後は同じ星
});

test("立春より前の生まれは前年扱い", () => {
  assert.equal(honmeisei(1990, 1, 10), honmeisei(1989, 6, 1));
  assert.equal(honmeisei(1990, 2, 3), honmeisei(1989, 6, 1));
  assert.notEqual(honmeisei(1990, 2, 5), honmeisei(1989, 6, 1));
});

test("干支", () => {
  assert.equal(etoOf(1990), "午年");
  assert.equal(etoOf(1985), "丑年");
  assert.equal(etoOf(2024), "辰年");
});

test("ライフパスナンバー（マスターナンバーは残す）", () => {
  assert.equal(lifePathNumber(1990, 1, 2), 22);
  assert.equal(lifePathNumber(1985, 8, 23), 9);
  assert.ok(lifePathNumber(2001, 3, 4) <= 33);
});

test("年齢は誕生日前なら1つ少ない", () => {
  assert.equal(ageAt("1990-06-15", new Date("2026-06-14T00:00:00Z")), 35);
  assert.equal(ageAt("1990-06-15", new Date("2026-06-15T00:00:00Z")), 36);
});

test("同じ生年月日なら常に同じ結果（鑑定のブレ防止）", () => {
  const a = profileFacts("1990-01-02", new Date("2026-09-12T00:00:00Z"));
  const b = profileFacts("1990-01-02", new Date("2026-09-12T00:00:00Z"));
  assert.deepEqual(a, b);
  assert.equal(a.zodiac, "山羊座");
});

test("生年月日が無ければ空のまま返す", () => {
  assert.deepEqual(profileFacts(""), {});
  assert.deepEqual(profileFacts(null), {});
});
