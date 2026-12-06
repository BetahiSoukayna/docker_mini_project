import { useCallback, useEffect, useState } from "react";
import { api, ymd, hhmm, getToken, setToken } from "./api.js";
import { ask, markNotified, permission, push, wasNotified } from "./notify.js";
import Tasks from "./pages/Tasks.jsx";
import Report from "./pages/Report.jsx";
import Login from "./pages/Login.jsx";

const dueAt = (t) => {
  const [y, m, d] = t.due_date.split("-").map(Number);
  const [h, mi] = t.due_time ? t.due_time.split(":").map(Number) : [23, 59];
  return new Date(y, m - 1, d, h, mi);
};

function Planner({ email, onLogout }) {
  const [page, setPage] = useState("tasks");
  const [pending, setPending] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [perm, setPerm] = useState(permission());
  const [host, setHost] = useState("");
  const today = ymd();

  const refresh = useCallback(() => api.pending(ymd()).then(setPending).catch(() => {}), []);

  useEffect(() => {
    refresh();
    api.info().then((i) => setHost(i.served_by)).catch(() => {});
    const id = setInterval(refresh, 30000);
    return () => clearInterval(id);
  }, [refresh]);

  // Rappels pour les tâches importantes : 10 min avant l'heure, puis en retard
  useEffect(() => {
    const check = () => {
      const now = new Date();
      pending.filter((t) => t.priority === "high").forEach((t) => {
        const diff = (dueAt(t) - now) / 60000;
        const kind = diff < 0 ? "late" : t.due_time && diff <= 10 ? "soon" : null;
        const key = `${t.id}-${kind}`;
        if (!kind || wasNotified(key)) return;
        markNotified(key);
        const text = kind === "late" ? `En retard : ${t.title}` : `Bientôt (${hhmm(t.due_time)}) : ${t.title}`;
        push("TO DO 🫵🏻", text);
        setToasts((l) => [...l, { id: key, text, kind }]);
      });
    };
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [pending]);

  const importantCount = pending.filter((t) => t.priority === "high").length;

  return (
    <>
      <header className="top">
        <div className="brand">✔ TO DO 🫵🏻</div>
        <nav>
          <button className={page === "tasks" ? "on" : ""} onClick={() => setPage("tasks")}>Mes tâches</button>
          <button className={page === "report" ? "on" : ""} onClick={() => setPage("report")}>Rapport</button>
        </nav>
        <div className="right">
          {importantCount > 0 && <span className="badge high">★ {importantCount} importante(s)</span>}
          {perm === "default" && <button className="ghost" onClick={() => ask().then(setPerm)}>🔔 Activer les notifications</button>}
          {perm === "granted" && <span className="muted">🔔 Notifications actives</span>}
          {perm === "denied" && <span className="muted">🔕 Notifications bloquées</span>}
          <span className="muted">👤 {email}</span>
          <button className="ghost" onClick={onLogout}>Déconnexion</button>
        </div>
      </header>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <span>{t.text}</span>
            <button onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))}>✕</button>
          </div>
        ))}
      </div>

      <main>
        {page === "tasks" ? <Tasks today={today} overdue={pending.filter((t) => t.due_date < today)} onChange={refresh} /> : <Report today={today} />}
      </main>
      <footer className="muted">Servi par le conteneur : {host}</footer>
    </>
  );
}

export default function App() {
  const [email, setEmail] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const out = () => setEmail(null);
    window.addEventListener("auth-expired", out);
    if (getToken()) api.me().then((u) => setEmail(u.email)).catch(() => {}).finally(() => setReady(true));
    else setReady(true);
    return () => window.removeEventListener("auth-expired", out);
  }, []);

  if (!ready) return null;
  if (!email) return <Login onAuth={(t, e) => { setToken(t); setEmail(e); }} />;
  return <Planner key={email} email={email} onLogout={() => { setToken(null); setEmail(null); }} />;
}
