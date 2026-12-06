const TK = "dayflow-token";
export const getToken = () => { try { return localStorage.getItem(TK); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(TK, t) : localStorage.removeItem(TK); } catch { /* ignoré */ } };

export const ymd = (d = new Date()) => d.toLocaleDateString("sv-SE"); // YYYY-MM-DD (heure locale)
export const addDays = (s, n) => {
  const d = new Date(s + "T00:00:00");
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const hhmm = (t) => (t ? t.slice(0, 5) : "");
export const PRIO = { high: "Important", normal: "Normal", low: "Faible" };

async function req(path, opts = {}) {
  const r = await fetch("/api" + path, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() || ""}` },
  });
  if (r.status === 401 && getToken()) {
    setToken(null);
    window.dispatchEvent(new Event("auth-expired"));
  }
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(typeof e.detail === "string" ? e.detail : "Données invalides");
  }
  return r.status === 204 ? null : r.json();
}
const post = (path, body) => req(path, { method: "POST", body: JSON.stringify(body) });

export const api = {
  login: (b) => post("/auth/login", b),
  register: (b) => post("/auth/register", b),
  me: () => req("/auth/me"),
  day: (d) => req(`/tasks?date=${d}`),
  pending: (d) => req(`/tasks/pending?upto=${d}`),
  add: (t) => post("/tasks", t),
  toggle: (id) => req(`/tasks/${id}/toggle`, { method: "PUT" }),
  del: (id) => req(`/tasks/${id}`, { method: "DELETE" }),
  stats: (d, n) => req(`/stats?today=${d}&days=${n}`),
  info: () => req("/info"),
};
