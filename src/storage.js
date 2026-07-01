/**
 * Storage adapter
 * -----------------
 * The app talks to this tiny async interface (get/set) instead of calling
 * localStorage directly. That keeps App.jsx unaware of *how* data is saved.
 *
 * Today: browser localStorage (per-device, per-browser, no login).
 *
 * For a real production app you'll want to swap the body of get()/set()
 * for calls to your own backend, e.g.:
 *
 *   async get(key) {
 *     const res = await fetch(`/api/storage/${key}`, { credentials: "include" });
 *     if (!res.ok) throw new Error("not found");
 *     const value = await res.text();
 *     return { key, value };
 *   },
 *   async set(key, value) {
 *     await fetch(`/api/storage/${key}`, {
 *       method: "PUT",
 *       credentials: "include",
 *       headers: { "Content-Type": "application/json" },
 *       body: value,
 *     });
 *     return { key, value };
 *   },
 *
 * That's also where you'd add real per-user accounts (so each admin/担当者
 * only sees their own sites, or everyone shares one company-wide list),
 * and where "アラート" could turn into a real push notification / email /
 * LINE message sent to the assignee instead of just a badge in the UI.
 */
export const storage = {
  async get(key) {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      // Mirrors the "throw when missing" behavior the app expects.
      throw new Error(`storage key "${key}" not found`);
    }
    return { key, value: raw };
  },

  async set(key, value) {
    window.localStorage.setItem(key, value);
    return { key, value };
  },

  async delete(key) {
    window.localStorage.removeItem(key);
    return { key, deleted: true };
  },
};
