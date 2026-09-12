/**
 * 生年月日から機械的に決まる情報を出す
 * ------------------------------------
 * 「占いの言葉」はプロンプト側（prompts/*.md）で書く。ここは計算だけを担当し、
 * 同じ生年月日なら毎回まったく同じ値を返す（＝鑑定のブレ防止）。
 */

// [その星座が始まる月, 日, 名前]。1/20より前は年をまたぐので山羊座。
const ZODIAC = [
  [1, 20, "水瓶座"], [2, 19, "魚座"], [3, 21, "牡羊座"], [4, 20, "牡牛座"],
  [5, 21, "双子座"], [6, 22, "蟹座"], [7, 23, "獅子座"], [8, 23, "乙女座"],
  [9, 23, "天秤座"], [10, 24, "蠍座"], [11, 23, "射手座"], [12, 22, "山羊座"],
];

const ETO = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];

const KYUSEI = [
  "一白水星", "二黒土星", "三碧木星", "四緑木星", "五黄土星",
  "六白金星", "七赤金星", "八白土星", "九紫火星",
];

/** 各桁を足して1桁にする。11/22/33（マスターナンバー）は残す。 */
function reduceDigits(n, keepMaster = true) {
  let value = n;
  while (value > 9) {
    if (keepMaster && [11, 22, 33].includes(value)) return value;
    value = String(value)
      .split("")
      .reduce((sum, d) => sum + Number(d), 0);
  }
  return value;
}

export function zodiacSign(month, day) {
  let current = "山羊座"; // 1/20より前（前年12/22〜）
  for (const [m, d, name] of ZODIAC) {
    if (month > m || (month === m && day >= d)) current = name;
    else break;
  }
  return current;
}

/** 数秘術のライフパスナンバー（生年月日の全桁の和）。 */
export function lifePathNumber(year, month, day) {
  const total = String(year).split("").reduce((s, d) => s + Number(d), 0) + reduceDigitsPlain(month) + reduceDigitsPlain(day);
  return reduceDigits(total);
}

function reduceDigitsPlain(n) {
  return String(n).split("").reduce((s, d) => s + Number(d), 0);
}

/**
 * 九星気学の本命星。立春（2/4頃）より前の生まれは前年扱い。
 * 星 = 11 -（年の各桁を足して1桁にした数）、9を超えたら9を引く。
 */
export function honmeisei(year, month, day) {
  const adjusted = month === 1 || (month === 2 && day <= 3) ? year - 1 : year;
  const digit = reduceDigits(reduceDigitsPlain(adjusted), false);
  let star = 11 - digit;
  if (star > 9) star -= 9;
  return KYUSEI[star - 1];
}

export function etoOf(year) {
  return `${ETO[(((year - 4) % 12) + 12) % 12]}年`;
}

export function ageAt(birthday, at = new Date()) {
  const [y, m, d] = birthday.split("-").map(Number);
  let age = at.getFullYear() - y;
  const beforeBirthday = at.getMonth() + 1 < m || (at.getMonth() + 1 === m && at.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

/** プロンプトに渡す「動かない事実」一式。 */
export function profileFacts(birthday, at = new Date()) {
  if (!birthday) return {};
  const [year, month, day] = birthday.split("-").map(Number);
  if (!year || !month || !day) return {};
  return {
    birthday,
    age: ageAt(birthday, at),
    zodiac: zodiacSign(month, day),
    eto: etoOf(year),
    lifePath: lifePathNumber(year, month, day),
    honmeisei: honmeisei(year, month, day),
  };
}
