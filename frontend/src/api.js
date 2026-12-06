const J = (r) => r.json();
const H = { "Content-Type": "application/json" };

export const ymd = (d = new Date()) => d.toLocaleDateString("sv-SE"); // YYYY-MM-DD (heure locale)
export const addDays = (s, n) => {
  const d = new Date(s + "T00:00:00");
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const hhmm = (t) => (t ? t.slice(0, 5) : "");
export const PRIO = { high: "Important", normal: "Normal", low: "Faible" };

export const api = {
  day: (d) => fetch(`/api/tasks?date=${d}`).then(J),
  pending: (d) => fetch(`/api/tasks/pending?upto=${d}`).then(J),
  add: (t) => fetch("/api/tasks", { method: "POST", headers: H, body: JSON.stringify(t) }).then(J),
  toggle: (id) => fetch(`/api/tasks/${id}/toggle`, { method: "PUT" }).then(J),
  del: (id) => fetch(`/api/tasks/${id}`, { method: "DELETE" }),
  stats: (d, n) => fetch(`/api/stats?today=${d}&days=${n}`).then(J),
  info: () => fetch("/api/info").then(J),
};
