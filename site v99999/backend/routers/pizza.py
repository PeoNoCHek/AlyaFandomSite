"""Пицца дня: восемь кусочков, подборка фиксируется на сутки."""
import json
import random
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from database import connect
from security import current_user, require_user

router = APIRouter(tags=["pizza"])

POLLS = [
    ("Что у вас сейчас на столе?", ["Ноутбук", "Настольный ПК", "Мини-ПК", "Только телефон"]),
    ("Какая система основная?", ["Windows", "Linux", "macOS", "Несколько сразу"]),
    ("Как смотрите сериалы?", ["По серии в неделю", "Сезон за вечер", "Жду финала", "Не смотрю"]),
    ("Что прокачать первым?", ["Видеокарту", "Процессор", "Память", "Монитор"]),
]
SLOTS = [("hot", "Горячая тема"), ("loved", "Любимое"), ("waiting", "Ждёт ответа"), ("fresh", "Свежее"),
         ("newcomer", "Новичок"), ("archive", "Из архива")]
SELECT = """SELECT a.id, a.title, u.username AS author, u.id AS author_id,
    (SELECT COUNT(*) FROM comments c WHERE c.article_id=a.id) AS comments,
    (SELECT COUNT(*) FROM reactions r WHERE r.article_id=a.id) AS reactions
    FROM articles a JOIN users u ON u.id=a.author_id"""


def choose(key, pool, day, avoid=None):
    if key == "hot":
        candidates = sorted([a for a in pool if a["comments"]], key=lambda a: (a["comments"], a["id"]), reverse=True)
    elif key == "loved":
        candidates = sorted([a for a in pool if a["reactions"]], key=lambda a: (a["reactions"], a["id"]), reverse=True)
    elif key == "waiting":
        candidates = [a for a in pool if not a["comments"]]
    elif key == "fresh":
        candidates = sorted(pool, key=lambda a: a["id"], reverse=True)
    elif key == "newcomer":
        candidates = sorted(pool, key=lambda a: (a["author_id"], a["id"]))
    else:
        candidates = list(pool)
    if avoid is not None:
        candidates = [a for a in candidates if a["id"] != avoid] or candidates
    if not candidates:
        return None
    if key in ("waiting", "archive"):
        seed = f"{day}-{key}" if avoid is None else f"{day}-{key}-{avoid}-{len(candidates)}"
        return random.Random(seed).choice(candidates)
    return candidates[0]


def reroll(articles, day, previous):
    picks = {}
    for key, _ in SLOTS:
        used = set(picks.values())
        old_ids = set(previous.values()) - used
        fresh_pool = [a for i, a in articles.items() if i not in used and i not in old_ids]
        found = choose(key, fresh_pool, day)
        if not found:
            pool = [a for i, a in articles.items() if i not in used]
            found = choose(key, pool, day, previous.get(key))
        if found:
            picks[key] = found["id"]
    return picks


@router.get("/api/pizza")
def pizza(request: Request):
    user = current_user(request)
    today = date.today()
    day = today.isoformat()
    with connect() as db:
        articles = {row["id"]: dict(row) for row in db.execute(SELECT)}
        saved = db.execute("SELECT picks FROM daily_pizza WHERE day=?", (day,)).fetchone()
        picks = json.loads(saved["picks"]) if saved else {}
        picks = {key: value for key, value in picks.items() if value in articles}
        for key, _ in SLOTS:
            if key not in picks:
                pool = [a for i, a in articles.items() if i not in picks.values()]
                found = choose(key, pool, day)
                if found:
                    picks[key] = found["id"]
        db.execute("INSERT OR REPLACE INTO daily_pizza(day, picks) VALUES (?, ?)", (day, json.dumps(picks)))
        communities = db.execute("SELECT slug, name, description FROM communities ORDER BY id").fetchall()
        votes = dict(db.execute("SELECT choice, COUNT(*) FROM poll_votes WHERE day=? GROUP BY choice", (day,)).fetchall())
        mine = db.execute("SELECT choice FROM poll_votes WHERE day=? AND user_id=?", (day, user["id"])).fetchone() if user else None

    slices = []
    for key, label in SLOTS:
        a = articles.get(picks.get(key))
        slices.append({"key": key, "label": label, "kind": "article" if a else "empty",
                       "id": a["id"] if a else None,
                       "name": a["title"] if a else "Этот кусочек ещё готовится",
                       "note": f"{a['author']}, комментариев: {a['comments']}" if a else ""})
    club = communities[today.toordinal() % len(communities)] if communities else None
    slices.append({"key": "community", "label": "Сообщество дня", "kind": "community" if club else "empty",
                   "id": club["slug"] if club else None, "name": club["name"] if club else "Пока нет сообществ",
                   "note": club["description"] if club else ""})
    question, options = POLLS[today.toordinal() % len(POLLS)]
    slices.append({"key": "poll", "label": "Опрос дня", "kind": "poll", "id": None, "name": question, "note": ""})
    now = datetime.now()
    next_refresh = datetime.combine(today + timedelta(days=1), time.min)
    return {"day": day, "slices": slices,
            "next_refresh": int(next_refresh.timestamp()), "server_time": int(now.timestamp()),
            "poll": {"options": options, "votes": [votes.get(i, 0) for i in range(len(options))],
                     "mine": mine["choice"] if mine else None}}


class VoteData(BaseModel):
    choice: int = Field(ge=0, le=3)


@router.post("/api/pizza/refresh")
def refresh(request: Request):
    today = date.today()
    day = today.isoformat()
    with connect() as db:
        articles = {row["id"]: dict(row) for row in db.execute(SELECT)}
        saved = db.execute("SELECT picks FROM daily_pizza WHERE day=?", (day,)).fetchone()
        previous = json.loads(saved["picks"]) if saved else {}
        previous = {key: value for key, value in previous.items() if value in articles}
        picks = reroll(articles, day, previous)
        db.execute("INSERT OR REPLACE INTO daily_pizza(day, picks) VALUES (?, ?)", (day, json.dumps(picks)))
    return pizza(request)


@router.post("/api/pizza/vote")
def vote(data: VoteData, request: Request):
    user = require_user(request)
    with connect() as db:
        db.execute("INSERT OR REPLACE INTO poll_votes(day, user_id, choice) VALUES (?, ?, ?)",
                   (date.today().isoformat(), user["id"], data.choice))
    return pizza(request)["poll"]
