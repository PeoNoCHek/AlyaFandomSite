"""Служебные маршруты и сводка главной."""
from fastapi import APIRouter

from database import connect

router = APIRouter(tags=["system"])


@router.get("/api/health")
def health():
    return {"status": "ok"}


@router.get("/api/home-summary")
def home_summary():
    with connect() as db:
        stats = {
            "users": db.execute("SELECT COUNT(*) FROM users").fetchone()[0],
            "articles": db.execute("SELECT COUNT(*) FROM articles").fetchone()[0],
            "comments": db.execute("SELECT COUNT(*) FROM comments").fetchone()[0],
            "communities": db.execute("SELECT COUNT(*) FROM communities").fetchone()[0],
        }
        category_names = ("games", "software", "hardware", "mobile", "tech", "cinema", "science", "offtop")
        categories = [{"category": name, "articles": db.execute("SELECT COUNT(*) FROM articles WHERE ',' || category || ',' LIKE ?", ("%," + name + ",%",)).fetchone()[0]} for name in category_names]
        trending = [dict(row) for row in db.execute("SELECT a.id,a.title,a.category,COUNT(DISTINCT c.id) AS comments,COUNT(DISTINCT r.user_id) AS reactions FROM articles a LEFT JOIN comments c ON c.article_id=a.id LEFT JOIN reactions r ON r.article_id=a.id GROUP BY a.id ORDER BY comments DESC,reactions DESC,a.id DESC LIMIT 5")]
        active_users = [dict(row) for row in db.execute("SELECT u.username,u.avatar_url,COUNT(DISTINCT a.id)+COUNT(DISTINCT c.id) AS activity FROM users u LEFT JOIN articles a ON a.author_id=u.id LEFT JOIN comments c ON c.user_id=u.id GROUP BY u.id HAVING activity>0 ORDER BY activity DESC LIMIT 5")]
    return {"stats": stats, "categories": categories, "trending": trending, "active_users": active_users}