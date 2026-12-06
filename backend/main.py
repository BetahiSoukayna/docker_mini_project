import os
import socket
from contextlib import contextmanager
from datetime import date, time, timedelta
from typing import Literal, Optional

import psycopg2
from psycopg2.extras import RealDictCursor
from fastapi import APIRouter, FastAPI, HTTPException, Query
from pydantic import BaseModel, Field


def get_conn():
    return psycopg2.connect(
        host=os.getenv("POSTGRES_HOST", "db"),
        dbname=os.getenv("POSTGRES_DB"),
        user=os.getenv("POSTGRES_USER"),
        password=os.getenv("POSTGRES_PASSWORD"),
    )


@contextmanager
def cursor():
    conn = get_conn()
    try:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                yield cur
    finally:
        conn.close()


app = FastAPI(title="DayFlow API")
router = APIRouter(prefix="/api")
COLS = "id, title, description, priority, due_date, due_time, duration_min, done, done_at"


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = ""
    priority: Literal["low", "normal", "high"] = "normal"
    due_date: date
    due_time: Optional[time] = None
    duration_min: Optional[int] = Field(None, ge=1, le=1440)


@app.on_event("startup")
def init_db():
    with cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(42)")  # évite les conflits entre réplicas
        cur.execute(
            "CREATE TABLE IF NOT EXISTS tasks ("
            "id SERIAL PRIMARY KEY, title TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT FALSE)"
        )
        for col in (
            "description TEXT NOT NULL DEFAULT ''",
            "priority TEXT NOT NULL DEFAULT 'normal'",
            "due_date DATE NOT NULL DEFAULT CURRENT_DATE",
            "due_time TIME",
            "duration_min INT",
            "done_at TIMESTAMPTZ",
            "created_at TIMESTAMPTZ NOT NULL DEFAULT now()",
        ):
            cur.execute(f"ALTER TABLE tasks ADD COLUMN IF NOT EXISTS {col}")


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/info")
def info():
    return {"served_by": socket.gethostname()}


@router.get("/tasks")
def tasks_of_day(day: date = Query(alias="date")):
    with cursor() as cur:
        cur.execute(
            f"SELECT {COLS} FROM tasks WHERE due_date = %s ORDER BY due_time NULLS LAST, id", (day,)
        )
        return cur.fetchall()


@router.get("/tasks/pending")
def pending(upto: date):
    """Tâches non exécutées dont la date est <= upto (retards + aujourd'hui)."""
    with cursor() as cur:
        cur.execute(
            f"SELECT {COLS} FROM tasks WHERE NOT done AND due_date <= %s "
            "ORDER BY due_date, due_time NULLS LAST, id",
            (upto,),
        )
        return cur.fetchall()


@router.post("/tasks", status_code=201)
def create_task(t: TaskIn):
    with cursor() as cur:
        cur.execute(
            "INSERT INTO tasks (title, description, priority, due_date, due_time, duration_min) "
            f"VALUES (%s,%s,%s,%s,%s,%s) RETURNING {COLS}",
            (t.title, t.description, t.priority, t.due_date, t.due_time, t.duration_min),
        )
        return cur.fetchone()


@router.put("/tasks/{task_id}/toggle")
def toggle(task_id: int):
    with cursor() as cur:
        cur.execute(
            "UPDATE tasks SET done = NOT done, done_at = CASE WHEN done THEN NULL ELSE now() END "
            f"WHERE id = %s RETURNING {COLS}",
            (task_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(404, "Task not found")
        return row


@router.delete("/tasks/{task_id}", status_code=204)
def delete(task_id: int):
    with cursor() as cur:
        cur.execute("DELETE FROM tasks WHERE id = %s", (task_id,))


@router.get("/stats")
def stats(today: date, days: int = Query(7, ge=1, le=90)):
    start = today - timedelta(days=days - 1)
    with cursor() as cur:
        cur.execute(
            "SELECT count(*) AS total, count(*) FILTER (WHERE done) AS done, "
            "count(*) FILTER (WHERE NOT done AND due_date < %s) AS missed, "
            "count(*) FILTER (WHERE NOT done AND due_date >= %s) AS pending "
            "FROM tasks WHERE due_date BETWEEN %s AND %s",
            (today, today, start, today),
        )
        totals = cur.fetchone()
        cur.execute(
            "SELECT due_date, count(*) AS total, count(*) FILTER (WHERE done) AS done "
            "FROM tasks WHERE due_date BETWEEN %s AND %s GROUP BY due_date",
            (start, today),
        )
        by = {r["due_date"]: r for r in cur.fetchall()}
        cur.execute(
            "SELECT priority, count(*) AS total, count(*) FILTER (WHERE done) AS done "
            "FROM tasks WHERE due_date BETWEEN %s AND %s GROUP BY priority",
            (start, today),
        )
        prio = cur.fetchall()
        cur.execute(
            f"SELECT {COLS} FROM tasks WHERE NOT done AND due_date < %s AND due_date >= %s "
            "ORDER BY due_date DESC, due_time NULLS LAST LIMIT 30",
            (today, start),
        )
        missed = cur.fetchall()
    series = []
    for i in range(days):
        d = start + timedelta(days=i)
        r = by.get(d)
        series.append({"date": d, "total": r["total"] if r else 0, "done": r["done"] if r else 0})
    return {"totals": totals, "by_day": series, "by_priority": prio, "missed": missed}


app.include_router(router)
