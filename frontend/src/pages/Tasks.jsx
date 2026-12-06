import { useEffect, useState } from "react";
import { api, addDays, hhmm, PRIO } from "../api.js";

function Card({ t, onToggle, onDelete, showDate }) {
  return (
    <li className={`card task ${t.priority} ${t.done ? "done" : ""}`}>
      <button className="check" onClick={() => onToggle(t.id)} title="Exécutée / non exécutée">{t.done ? "✓" : ""}</button>
      <div className="body">
        <div className="title">{t.title}</div>
        <div className="meta">
          {t.priority !== "normal" && <span className={`badge ${t.priority}`}>{PRIO[t.priority]}</span>}
          {showDate && <span className="badge">{t.due_date}</span>}
          {t.due_time && <span className="badge">🕐 {hhmm(t.due_time)}</span>}
          {t.duration_min && <span className="badge">⏱ {t.duration_min} min</span>}
        </div>
        {t.description && <p>{t.description}</p>}
      </div>
      <button className="del" onClick={() => onDelete(t.id)} title="Supprimer">🗑</button>
    </li>
  );
}

const empty = { title: "", description: "", priority: "normal", due_time: "", duration_min: "" };

export default function Tasks({ today, overdue, onChange }) {
  const [day, setDay] = useState(today);
  const [tasks, setTasks] = useState([]);
  const [f, setF] = useState(empty);
  const load = () => api.day(day).then(setTasks);
  useEffect(() => { load(); }, [day]);
  const after = () => { load(); onChange(); };

  const submit = async (e) => {
    e.preventDefault();
    if (!f.title.trim()) return;
    await api.add({
      ...f,
      due_date: day,
      due_time: f.due_time || null,
      duration_min: f.duration_min ? Number(f.duration_min) : null,
    });
    setF(empty);
    after();
  };
  const toggle = (id) => api.toggle(id).then(after);
  const del = (id) => api.del(id).then(after);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const done = tasks.filter((t) => t.done).length;
  const label = new Date(day + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <div className="daybar">
        <button className="ghost" onClick={() => setDay(addDays(day, -1))}>‹</button>
        <h2>{day === today ? "Aujourd'hui" : label}<small>{day === today ? label : ""}</small></h2>
        <button className="ghost" onClick={() => setDay(addDays(day, 1))}>›</button>
        {day !== today && <button className="ghost" onClick={() => setDay(today)}>Aujourd'hui</button>}
      </div>

      <form className="card form" onSubmit={submit}>
        <input placeholder="Que dois-tu faire ?" value={f.title} onChange={set("title")} maxLength={120} />
        <textarea placeholder="Détails (optionnel)" rows={2} value={f.description} onChange={set("description")} />
        <div className="row">
          <label>Heure <input type="time" value={f.due_time} onChange={set("due_time")} /></label>
          <label>Durée (min) <input type="number" min="1" max="1440" value={f.duration_min} onChange={set("duration_min")} /></label>
          <label>Priorité
            <select value={f.priority} onChange={set("priority")}>
              <option value="low">Faible</option><option value="normal">Normal</option><option value="high">★ Important</option>
            </select>
          </label>
          <button className="primary">Ajouter</button>
        </div>
      </form>

      {day === today && overdue.length > 0 && (
        <section>
          <h3 className="late-h">⚠ En retard ({overdue.length})</h3>
          <ul>{overdue.map((t) => <Card key={t.id} t={t} showDate onToggle={toggle} onDelete={del} />)}</ul>
        </section>
      )}

      <section>
        <div className="progress"><div style={{ width: tasks.length ? (done / tasks.length) * 100 + "%" : 0 }} /></div>
        <p className="muted">{done} / {tasks.length} exécutée(s)</p>
        <ul>
          {tasks.map((t) => <Card key={t.id} t={t} onToggle={toggle} onDelete={del} />)}
          {tasks.length === 0 && <li className="muted empty">Aucune tâche pour ce jour.</li>}
        </ul>
      </section>
    </>
  );
}
