"""Комментарии к статьям."""
from fastapi import APIRouter, HTTPException, Request

from database import connect
from schemas import CommentData
from security import require_user

router = APIRouter(tags=["comments"])


@router.get("/api/articles/{article_id}/comments")
def list_comments(article_id: int):
    with connect() as db:
        rows = db.execute("SELECT c.id, c.article_id, c.parent_id, c.body, c.created_at, u.username AS author, EXISTS(SELECT 1 FROM helpful h WHERE h.comment_id=c.id) AS helpful FROM comments c JOIN users u ON u.id=c.user_id WHERE article_id=? ORDER BY c.created_at", (article_id,)).fetchall()
    return [dict(row) for row in rows]


@router.post("/api/articles/{article_id}/comments", status_code=201)
def add_comment(article_id: int, data: CommentData, request: Request):
    user = require_user(request)
    with connect() as db:
        if not db.execute("SELECT id FROM articles WHERE id=?", (article_id,)).fetchone():
            raise HTTPException(404, "Статья не найдена")
        if data.parent_id and not db.execute("SELECT id FROM comments WHERE id=? AND article_id=?", (data.parent_id, article_id)).fetchone():
            raise HTTPException(404, "Комментарий для ответа не найден")
        cursor = db.execute("INSERT INTO comments(article_id, user_id, parent_id, body) VALUES (?, ?, ?, ?)", (article_id, user["id"], data.parent_id, data.body))
        row = db.execute("SELECT c.*, u.username AS author FROM comments c JOIN users u ON u.id=c.user_id WHERE c.id=?", (cursor.lastrowid,)).fetchone()
    return dict(row)

@router.put("/api/comments/{comment_id}/helpful")
def toggle_helpful(comment_id: int, request: Request):
    user = require_user(request)
    with connect() as db:
        row = db.execute("SELECT c.article_id, c.user_id, a.author_id FROM comments c JOIN articles a ON a.id=c.article_id WHERE c.id=?", (comment_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Комментарий не найден")
        if row["author_id"] != user["id"]:
            raise HTTPException(403, "Отметить ответ может только автор статьи")
        if row["user_id"] == user["id"]:
            raise HTTPException(400, "Нельзя отметить свой комментарий")
        removed = db.execute("DELETE FROM helpful WHERE article_id=? AND comment_id=?", (row["article_id"], comment_id)).rowcount
        if not removed:
            db.execute("INSERT OR REPLACE INTO helpful(article_id, comment_id) VALUES (?, ?)", (row["article_id"], comment_id))
    return {"helpful": not removed}


# Считаются только действия, связанные с другими людьми; накрутить числом сообщений нельзя.
HELPED = """SELECT COUNT(DISTINCT a.author_id) FROM helpful h JOIN comments c ON c.id=h.comment_id
    JOIN articles a ON a.id=h.article_id WHERE c.user_id=:id AND a.author_id<>:id"""
INGREDIENTS = [
    ("dough", "Тесто", "Зарегистрироваться", 1, "SELECT 1"),
    ("sauce", "Томатный соус", "Прокомментировать чужую статью", 1,
     "SELECT COUNT(*) FROM comments c JOIN articles a ON a.id=c.article_id WHERE c.user_id=:id AND a.author_id<>:id"),
    ("mushroom", "Грибы", "Первым ответить в трёх чужих статьях", 3,
     """SELECT COUNT(*) FROM comments c WHERE c.user_id=:id AND c.id=(SELECT MIN(f.id) FROM comments f
        JOIN articles a ON a.id=f.article_id WHERE f.article_id=c.article_id AND f.user_id<>a.author_id)"""),
    ("pepperoni", "Пепперони", "Получить реакции от пяти разных людей", 5,
     "SELECT COUNT(DISTINCT r.user_id) FROM reactions r JOIN articles a ON a.id=r.article_id WHERE a.author_id=:id AND r.user_id<>:id"),
    ("cheese", "Сыр", "Помочь одному человеку", 1, HELPED),
    ("basil", "Базилик", "Помочь трём разным людям", 3, HELPED),
    ("truffle", "Трюфель", "Помочь десяти разным людям", 10, HELPED),
]


@router.get("/api/users/{username}/ingredients")
def ingredients(username: str):
    with connect() as db:
        user = db.execute("SELECT id FROM users WHERE username=?", (username,)).fetchone()
        if not user:
            raise HTTPException(404, "Пользователь не найден")
        result = []
        for key, name, how, need, query in INGREDIENTS:
            count = db.execute(query, {"id": user["id"]}).fetchone()[0]
            result.append({"key": key, "name": name, "how": how, "need": need,
                           "count": min(count, need), "have": count >= need})
    return result
