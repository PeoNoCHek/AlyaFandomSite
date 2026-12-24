"""Комментарии к статьям."""
from fastapi import APIRouter, HTTPException, Request

from database import connect
from schemas import CommentData
from security import require_user

router = APIRouter(tags=["comments"])


@router.get("/api/articles/{article_id}/comments")
def list_comments(article_id: int):
    with connect() as db:
        rows = db.execute("SELECT c.id, c.article_id, c.parent_id, c.body, c.created_at, u.username AS author, u.avatar_url FROM comments c JOIN users u ON u.id=c.user_id WHERE article_id=? ORDER BY c.created_at", (article_id,)).fetchall()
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
        row = db.execute("SELECT c.*, u.username AS author, u.avatar_url FROM comments c JOIN users u ON u.id=c.user_id WHERE c.id=?", (cursor.lastrowid,)).fetchone()
    return dict(row)
