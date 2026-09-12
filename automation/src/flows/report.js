/**
 * 日次レポート
 * -------------
 * 「投稿 → 友だち追加 → 無料鑑定 → 有料成約」のどこで詰まっているかを
 * 1日1回Discordに出す。数字を見て投稿内容や案内文を直すための材料。
 */
import { store } from "../store.js";
import * as discord from "../clients/discord.js";
import { ymd } from "../lib/time.js";

const onDay = (iso, day) => Boolean(iso) && ymd(new Date(iso)) === day;
const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 1000) / 10}%` : "―");

/** その日の集計値を返す（通知はしない）。 */
export async function collectStats(day = ymd()) {
  const data = await store.read();
  const leads = Object.values(data.leads);
  const orders = Object.values(data.orders);

  const posts = data.threadsPosts.filter((p) => onDay(p.postedAt, day));
  const newLeads = leads.filter((l) => onDay(l.createdAt, day));
  const freeReadings = leads.filter((l) => onDay(l.lastFreeReadingAt, day));
  const paid = orders.filter((o) => onDay(o.recordedAt, day));
  const revenue = paid.reduce((sum, o) => sum + (o.amount ?? 0), 0);

  return {
    day,
    posts: posts.length,
    newLeads: newLeads.length,
    freeReadings: freeReadings.length,
    paidOrders: paid.length,
    revenue,
    totals: {
      leads: leads.length,
      freeReadings: data.counters.freeReadings,
      paidOrders: data.counters.paidOrders,
      posts: data.counters.threadsPosts,
    },
  };
}

export async function sendDailyReport(day = ymd()) {
  const s = await collectStats(day);
  await discord.notify({
    kind: "report",
    title: `📊 ${s.day} の実績`,
    description:
      `Threads投稿 ${s.posts}件 → 友だち追加 ${s.newLeads}人 → 無料鑑定 ${s.freeReadings}件 → 有料 ${s.paidOrders}件`,
    fields: [
      { name: "Threads投稿", value: `${s.posts}件` },
      { name: "新規友だち", value: `${s.newLeads}人` },
      { name: "無料鑑定", value: `${s.freeReadings}件` },
      { name: "有料成約", value: `${s.paidOrders}件` },
      { name: "売上", value: `¥${s.revenue.toLocaleString("ja-JP")}` },
      { name: "無料→有料 転換率", value: pct(s.paidOrders, s.freeReadings) },
      { name: "追加→鑑定 実施率", value: pct(s.freeReadings, s.newLeads) },
      { name: "累計（友だち/無料/有料）", value: `${s.totals.leads} / ${s.totals.freeReadings} / ${s.totals.paidOrders}`, inline: false },
    ],
  });
  return s;
}
