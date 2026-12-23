"""Разделы сообществ и вступление в них."""
from fastapi import APIRouter, HTTPException, Request

from database import connect
from security import current_user, require_user

router = APIRouter(tags=["communities"])


@router.get("/api/communities")
def list_communities(request: Request):
    user = current_user(request)
    with connect() as db:
        rows = db.execute("""SELECT c.slug,c.name,c.description,c.category,c.emoji,
            COUNT(DISTINCT m.user_id) AS members,
            COUNT(DISTINCT a.id) AS articles,
            MAX(CASE WHEN m.user_id=? THEN 1 ELSE 0 END) AS joined
            FROM communities c LEFT JOIN community_members m ON m.community_id=c.id
            LEFT JOIN articles a ON a.category=c.category
            GROUP BY c.id ORDER BY c.name""", (user["id"] if user else -1,)).fetchall()
    return [dict(row) for row in rows]


@router.get("/api/communities/{slug}")
def community_detail(slug: str, request: Request):
    user = current_user(request)
    with connect() as db:
        row = db.execute("SELECT c.*, (SELECT COUNT(*) FROM community_members m WHERE m.community_id=c.id) AS members, EXISTS(SELECT 1 FROM community_members m WHERE m.community_id=c.id AND m.user_id=?) AS joined FROM communities c WHERE c.slug=?", (user["id"] if user else -1, slug)).fetchone()
        if not row:
            raise HTTPException(404, "Сообщество не найдено")
        posts = db.execute("SELECT a.id,a.title,a.body,a.created_at,u.username AS author FROM articles a JOIN users u ON u.id=a.author_id WHERE ',' || a.category || ',' LIKE ? ORDER BY a.id DESC LIMIT 30", ("%," + row["category"] + ",%",)).fetchall()
    return {"community": dict(row), "articles": [dict(item) for item in posts]}


@router.put("/api/communities/{slug}/membership")
def toggle_community_membership(slug: str, request: Request):
    user = require_user(request)
    with connect() as db:
        community = db.execute("SELECT id FROM communities WHERE slug=?", (slug,)).fetchone()
        if not community:
            raise HTTPException(404, "Сообщество не найдено")
        existing = db.execute("SELECT 1 FROM community_members WHERE community_id=? AND user_id=?", (community["id"], user["id"])).fetchone()
        if existing:
            db.execute("DELETE FROM community_members WHERE community_id=? AND user_id=?", (community["id"], user["id"]))
            joined = False
        else:
            db.execute("INSERT INTO community_members(community_id,user_id) VALUES(?,?)", (community["id"], user["id"]))
            joined = True
        count = db.execute("SELECT COUNT(*) FROM community_members WHERE community_id=?", (community["id"],)).fetchone()[0]
    return {"joined": joined, "members": count}