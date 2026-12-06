import { useEffect, useState } from "react";
import { api, hhmm, PRIO } from "../api.js";

const C = { done: "var(--ok)", missed: "var(--bad)", pending: "var(--warn)" };

function Donut({ parts, center }) {
  const total = parts.reduce((a, p) => a + p.v, 0) || 1;
  let off = 0;
  return (
    <svg viewBox="0 0 100 100" width="170" height="170">
      <circle cx="50" cy="50" r="40" fill="none" stroke="var(--line)" strokeWidth="14" />
      {parts.map((p) => {
        const len = (p.v / total) * 251.2;
        const el = <circle key={p.k} cx="50" cy="50" r="40" fill="none" stroke={C[p.k]} strokeWidth="14"
          strokeDasharray={`${len} ${251.2 - len}`} strokeDashoffset={-off} transform="rotate(-90 50 50)" />;
        off += len;
        return el;
      })}
      <text x="50" y="55" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--ink)">{center}</text>
    </svg>
  );
}

export default function Report({ today }) {
  const [days, setDays] = useState(7);
  const [s, setS] = useState(null);
  useEffect(() => { api.stats(today, days).then(setS); }, [days, today]);
  if (!s) return <p className="muted">Chargement…</p>;

  const { total, done, missed, pending } = s.totals;
  const rate = total ? Math.round((done / total) * 100) : 0;
  const max = Math.max(1, ...s.by_day.map((d) => d.total));

  return (
    <>
      <div className="daybar">
        <h2>Rapport</h2>
        {[7, 30].map((n) => <button key={n} className={`ghost ${days === n ? "on" : ""}`} onClick={() => setDays(n)}>{n} jours</button>)}
      </div>

      <div className="kpis">
        <div className="card kpi"><b>{total}</b>Tâches</div>
        <div className="card kpi ok"><b>{done}</b>Exécutées</div>
        <div className="card kpi bad"><b>{missed}</b>Non exécutées</div>
        <div className="card kpi warn"><b>{pending}</b>En cours</div>
      </div>

      <div className="grid2">
        <div className="card center">
          <h3>Taux de réussite</h3>
          <Donut center={rate + "%"} parts={[{ k: "done", v: done }, { k: "missed", v: missed }, { k: "pending", v: pending }]} />
        </div>
        <div className="card">
          <h3>Par jour</h3>
          <div className="bars">
            {s.by_day.map((d) => {
              const rest = d.total - d.done;
              return (
                <div key={d.date} className="bar" title={`${d.date} : ${d.done}/${d.total}`}>
                  <div className="stack" style={{ height: (d.total / max) * 100 + "%" }}>
                    <i style={{ flex: rest, background: d.date < today ? C.missed : C.pending }} />
                    <i style={{ flex: d.done, background: C.done }} />
                  </div>
                  {days <= 7 && <span>{d.date.slice(5)}</span>}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card">
        <h3>Par priorité</h3>
        {s.by_priority.length === 0 && <p className="muted">Pas de données.</p>}
        {["high", "normal", "low"].map((p) => {
          const r = s.by_priority.find((x) => x.priority === p);
          if (!r) return null;
          return (
            <div key={p} className="prow">
              <span>{PRIO[p]}</span>
              <div className="progress"><div style={{ width: (r.done / r.total) * 100 + "%" }} /></div>
              <span className="muted">{r.done}/{r.total}</span>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>Tâches non exécutées ({missed})</h3>
        {s.missed.length === 0 && <p className="muted">Rien d'oublié 🎉</p>}
        <ul className="plain">
          {s.missed.map((t) => (
            <li key={t.id}><span className={`badge ${t.priority}`}>{PRIO[t.priority]}</span> {t.title}
              <span className="muted"> — {t.due_date} {hhmm(t.due_time)}</span></li>
          ))}
        </ul>
      </div>
    </>
  );
}
