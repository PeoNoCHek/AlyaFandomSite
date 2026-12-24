"""Публикации, реакции и изображения статей."""
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Request, UploadFile

from database import connect, get_upload_dir
from schemas import ArticleData
from security import current_user, require_user
from storage import save_image

router = APIRouter(tags=["articles"])


@router.get("/api/articles")
def list_articles(q: str = "", category: str = "all", limit: int = 100, offset: int = 0):
    limit = max(1, min(limit, 100))
    with connect() as db:
        rows = db.execute("""SELECT a.id, a.title, a.body, a.category, a.image_url, a.created_at, u.username AS author, u.avatar_url,
          (SELECT COUNT(*) FROM comments c WHERE c.article_id=a.id) AS comments,
          (SELECT COUNT(*) FROM reactions r WHERE r.article_id=a.id) AS reactions
          FROM articles a JOIN users u ON u.id=a.author_id
          WHERE (?='' OR ',' || a.category || ',' LIKE ?) AND (?='' OR a.title LIKE ? OR a.body LIKE ?)
          ORDER BY a.created_at DESC LIMIT ? OFFSET ?""",
          (category if category != "all" else "", "%," + category + ",%", q, f"%{q}%", f"%{q}%", limit, offset)).fetchall()
    return [dict(row) for row in rows]


@router.get("/api/articles/{article_id}")
def get_article(article_id: int):
    with connect() as db:
        row = db.execute("SELECT a.*, u.username AS author, u.avatar_url FROM articles a JOIN users u ON u.id=a.author_id WHERE a.id=?", (article_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Статья не найдена")
    return dict(row)


@router.post("/api/articles", status_code=201)
def create_article(data: ArticleData, request: Request):
    user = require_user(request)
    with connect() as db:
        cursor = db.execute("INSERT INTO articles(title, body, category, author_id) VALUES (?, ?, ?, ?)", (data.title, data.body, data.category, user["id"]))
        article_id = cursor.lastrowid
    return get_article(article_id)


@router.put("/api/articles/{article_id}")
def update_article(article_id: int, data: ArticleData, request: Request):
    user = require_user(request)
    with connect() as db:
        row = db.execute("SELECT author_id FROM articles WHERE id=?", (article_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Статья не найдена")
        if row["author_id"] != user["id"] and user["role"] not in ("admin", "moderator"):
            raise HTTPException(403, "Недостаточно прав")
        db.execute("UPDATE articles SET title=?, body=?, category=? WHERE id=?", (data.title, data.body, data.category, article_id))
    return get_article(article_id)


@router.delete("/api/articles/{article_id}", status_code=204)
def delete_article(article_id: int, request: Request):
    user = require_user(request)
    with connect() as db:
        row = db.execute("SELECT author_id FROM articles WHERE id=?", (article_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Статья не найдена")
        if row["author_id"] != user["id"] and user["role"] not in ("admin", "moderator"):
            raise HTTPException(403, "Недостаточно прав")
        db.execute("DELETE FROM articles WHERE id=?", (article_id,))


@router.post("/api/articles/{article_id}/image")
async def upload_article_image(article_id: int, request: Request, image: UploadFile = File(...)):
    user = require_user(request)
    with connect() as db:
        row = db.execute("SELECT author_id,image_url FROM articles WHERE id=?", (article_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Статья не найдена")
        if row["author_id"] != user["id"] and user["role"] not in ("admin", "moderator"):
            raise HTTPException(403, "Недостаточно прав")
        old = row["image_url"]
    image_url = await save_image(image)
    with connect() as db:
        db.execute("UPDATE articles SET image_url=? WHERE id=?", (image_url, article_id))
    if old:
        (get_upload_dir() / Path(old).name).unlink(missing_ok=True)
    return {"image_url": image_url}


@router.get("/api/articles/{article_id}/reaction")
def get_reaction(article_id: int, request: Request):
    user = current_user(request)
    with connect() as db:
        if not db.execute("SELECT id FROM articles WHERE id=?", (article_id,)).fetchone():
            raise HTTPException(404, "Статья не найдена")
        count = db.execute("SELECT COUNT(*) FROM reactions WHERE article_id=?", (article_id,)).fetchone()[0]
        active = bool(user and db.execute("SELECT 1 FROM reactions WHERE user_id=? AND article_id=?", (user["id"], article_id)).fetchone())
    return {"active": active, "count": count}


@router.put("/api/articles/{article_id}/reaction")
def set_reaction(article_id: int, request: Request):
    user = require_user(request)
    with connect() as db:
        if not db.execute("SELECT id FROM articles WHERE id=?", (article_id,)).fetchone():
            raise HTTPException(404, "Статья не найдена")
        old = db.execute("SELECT kind FROM reactions WHERE user_id=? AND article_id=?", (user["id"], article_id)).fetchone()
        if old:
            db.execute("DELETE FROM reactions WHERE user_id=? AND article_id=?", (user["id"], article_id))
            active = False
        else:
            db.execute("INSERT INTO reactions(user_id, article_id, kind) VALUES (?, ?, 'like')", (user["id"], article_id))
            active = True
        count = db.execute("SELECT COUNT(*) FROM reactions WHERE article_id=?", (article_id,)).fetchone()[0]
    return {"active": active, "count": count}