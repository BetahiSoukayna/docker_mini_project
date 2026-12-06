import os
import socket
import time as _time
from contextlib import contextmanager
from datetime import date, time, timedelta
from typing import Literal, Optional

import bcrypt
import jwt
import psycopg2
from psycopg2.extras import RealDictCursor
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field

JWT_SECRET = os.environ["JWT_SECRET"]
TOKEN_TTL = 7 * 24 * 3600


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
EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


# ---------- auth
class Credentials(BaseModel):
    email: str = Field(pattern=EMAIL, max_length=120)
    password: str = Field(min_length=8, max_length=72)  # 72 = limite de bcrypt


def make_token(uid: int) -> str:
    return jwt.encode({"sub": str(uid), "exp": int(_time.time()) + TOKEN_TTL}, JWT_SECRET, algorithm="HS256")


def current_user(authorization: str = Header(default="")) -> int:
    try:
        return int(jwt.decode(authorization.removeprefix("Bearer "), JWT_SECRET, algorithms=["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Session invalide ou expirée")


@router.post("/auth/register", status_code=201)
def register(c: Credentials):
    email = c.email.strip().lower()
    pw = bcrypt.hashpw(c.password.encode(), bcrypt.gensalt()).decode()
    with cursor() as cur:
        cur.execute("SELECT 1 FROM users WHERE email = %s", (email,))
        if cur.fetchone():
            raise HTTPException(409, "Cet email est déjà utilisé")
        cur.execute("INSERT INTO users (email, password_hash) VALUES (%s, %s) RETURNING id", (email, pw))
        uid = cur.fetchone()["id"]
        if not _has_other_users(cur, uid):
            # Le premier compte récupère les tâches créées avant l'authentification
            cur.execute("UPDATE tasks SET user_id = %s WHERE user_id IS NULL", (uid,))
    return {"token": make_token(uid), "email": email}


def _has_other_users(cur, uid):
    cur.execute("SELECT 1 FROM users WHERE id <> %s LIMIT 1", (uid,))
    return cur.fetchone() is not None


@router.post("/auth/login")
def login(c: Credentials):
    email = c.email.strip().lower()
    with cursor() as cur:
        cur.execute("SELECT id, password_hash FROM users WHERE email = %s", (email,))
        u = cur.fetchone()
    if not u or not bcrypt.checkpw(c.password.encode(), u["password_hash"].encode()):
        raise HTTPException(401, "Email ou mot de passe incorrect")
    return {"token": make_token(u["id"]), "email": email}


@router.get("/auth/me")
def me(uid: int = Depends(current_user)):
    with cursor() as cur:
        cur.execute("SELECT email FROM users WHERE id = %s", (uid,))
        u = cur.fetchone()
    if not u:
        raise HTTPException(401, "Utilisateur introuvable")
    return u


# ---------- tâches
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
            "CREATE TABLE IF NOT EXISTS users ("
            "id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, "
            "created_at TIMESTAMPTZ NOT NULL DEFAULT now())"
        )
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
            "user_id INT REFERENCES users(id) ON DELETE CASCADE",
        ):
            cur.execute(f"ALTER TABLE tasks ADD COLUMN IF NOT EXISTS {col}")
        cur.execute("CREATE INDEX IF NOT EXISTS tasks_user_date ON tasks (user_id, due_date)")


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/info")
def info():
    return {"served_by": socket.gethostname()}


@router.get("/tasks")
def tasks_of_day(day: date = Query(alias="date"), uid: int = Depends(current_user)):
    with cursor() as cur:
        cur.execute(
            f"SELECT {COLS} FROM tasks WHERE user_id = %s AND due_date = %s "
            "ORDER BY due_time NULLS LAST, id", (uid, day))
        return cur.fetchall()


@router.get("/tasks/pending")
def pending(upto: date, uid: int = Depends(current_user)):
    """Tâches non exécutées dont la date est <= upto (retards + aujourd'hui)."""
    with cursor() as cur:
        cur.execute(
            f"SELECT {COLS} FROM tasks WHERE user_id = %s AND NOT done AND due_date <= %s "
            "ORDER BY due_date, due_time NULLS LAST, id", (uid, upto))
        return cur.fetchall()


@router.post("/tasks", status_code=201)
def create_task(t: TaskIn, uid: int = Depends(current_user)):
    with cursor() as cur:
        cur.execute(
            "INSERT INTO tasks (user_id, title, description, priority, due_date, due_time, duration_min) "
            f"VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING {COLS}",
            (uid, t.title, t.description, t.priority, t.due_date, t.due_time, t.duration_min))
        return cur.fetchone()


@router.put("/tasks/{task_id}/toggle")
def toggle(task_id: int, uid: int = Depends(current_user)):
    with cursor() as cur:
        cur.execute(
            "UPDATE tasks SET done = NOT done, done_at = CASE WHEN done THEN NULL ELSE now() END "
            f"WHERE id = %s AND user_id = %s RETURNING {COLS}", (task_id, uid))
        row = cur.fetchone()
        if not row:
            raise HTTPException(404, "Task not found")
        return row


@router.delete("/tasks/{task_id}", status_code=204)
def delete(task_id: int, uid: int = Depends(current_user)):
    with cursor() as cur:
        cur.execute("DELETE FROM tasks WHERE id = %s AND user_id = %s", (task_id, uid))


@router.get("/stats")
def stats(today: date, days: int = Query(7, ge=1, le=90), uid: int = Depends(current_user)):
    start = today - timedelta(days=days - 1)
    with cursor() as cur:
        cur.execute(
            "SELECT count(*) AS total, count(*) FILTER (WHERE done) AS done, "
            "count(*) FILTER (WHERE NOT done AND due_date < %s) AS missed, "
            "count(*) FILTER (WHERE NOT done AND due_date >= %s) AS pending "
            "FROM tasks WHERE user_id = %s AND due_date BETWEEN %s AND %s",
            (today, today, uid, start, today))
        totals = cur.fetchone()
        cur.execute(
            "SELECT due_date, count(*) AS total, count(*) FILTER (WHERE done) AS done "
            "FROM tasks WHERE user_id = %s AND due_date BETWEEN %s AND %s GROUP BY due_date",
            (uid, start, today))
        by = {r["due_date"]: r for r in cur.fetchall()}
        cur.execute(
            "SELECT priority, count(*) AS total, count(*) FILTER (WHERE done) AS done "
            "FROM tasks WHERE user_id = %s AND due_date BETWEEN %s AND %s GROUP BY priority",
            (uid, start, today))
        prio = cur.fetchall()
        cur.execute(
            f"SELECT {COLS} FROM tasks WHERE user_id = %s AND NOT done AND due_date < %s AND due_date >= %s "
            "ORDER BY due_date DESC, due_time NULLS LAST LIMIT 30", (uid, today, start))
        missed = cur.fetchall()
    series = []
    for i in range(days):
        d = start + timedelta(days=i)
        r = by.get(d)
        series.append({"date": d, "total": r["total"] if r else 0, "done": r["done"] if r else 0})
    return {"totals": totals, "by_day": series, "by_priority": prio, "missed": missed}


app.include_router(router)
