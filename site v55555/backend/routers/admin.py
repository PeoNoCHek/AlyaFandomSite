"""Модерация, жалобы и панель администратора."""
from fastapi import APIRouter, HTTPException, Request

from database import connect
from schemas import ReportData, RoleData
from security import require_staff, require_user

router = APIRouter(tags=["admin"])


@router.get("/api/admin/overview")
def admin_overview(request: Request):
    require_staff(request)
    with connect() as db:
        return {
            "users": db.execute("SELECT COUNT(*) FROM users").fetchone()[0],
            "articles": db.execute("SELECT COUNT(*) FROM articles").fetchone()[0],
            "comments": db.execute("SELECT COUNT(*) FROM comments").fetchone()[0],
            "recent_articles": [dict(row) for row in db.execute("SELECT a.id,a.title,a.created_at,u.username AS author FROM articles a JOIN users u ON u.id=a.author_id ORDER BY a.id DESC LIMIT 30")],
            "recent_comments": [dict(row) for row in db.execute("SELECT c.id,c.article_id,c.body,c.created_at,u.username AS author FROM comments c JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 50")],
            "users_list": [dict(row) for row in db.execute("SELECT id,username,role,created_at FROM users ORDER BY id")]
        }


@router.delete("/api/moderation/comments/{comment_id}", status_code=204)
def moderate_comment(comment_id: int, request: Request):
    staff = require_staff(request)
    with connect() as db:
        if not db.execute("SELECT id FROM comments WHERE id=?", (comment_id,)).fetchone():
            raise HTTPException(404, "Комментарий не найден")
        db.execute("DELETE FROM comments WHERE id=?", (comment_id,))
        db.execute("INSERT INTO moderation_log(staff_id,action,target_type,target_id) VALUES(?,?,?,?)", (staff["id"], "delete", "comment", comment_id))


@router.post("/api/reports", status_code=201)
def create_report(data: ReportData, request: Request):
    user = require_user(request)
    table = "articles" if data.target_type == "article" else "comments"
    with connect() as db:
        if not db.execute(f"SELECT id FROM {table} WHERE id=?", (data.target_id,)).fetchone():
            raise HTTPException(404, "Материал не найден")
        duplicate = db.execute("SELECT id FROM reports WHERE reporter_id=? AND target_type=? AND target_id=? AND status='open'", (user["id"], data.target_type, data.target_id)).fetchone()
        if duplicate:
            raise HTTPException(409, "Вы уже отправили жалобу на этот материал")
        cursor = db.execute("INSERT INTO reports(reporter_id,target_type,target_id,reason) VALUES(?,?,?,?)", (user["id"], data.target_type, data.target_id, data.reason))
    return {"id": cursor.lastrowid, "status": "open"}


@router.get("/api/moderation/reports")
def list_reports(request: Request, status: str = "open"):
    require_staff(request)
    with connect() as db:
        rows = db.execute("SELECT r.*,u.username AS reporter FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status=? ORDER BY r.id DESC", (status,)).fetchall()
    return [dict(row) for row in rows]


@router.post("/api/moderation/reports/{report_id}/resolve")
def resolve_report(report_id: int, request: Request):
    staff = require_staff(request)
    with connect() as db:
        report = db.execute("SELECT * FROM reports WHERE id=? AND status='open'", (report_id,)).fetchone()
        if not report:
            raise HTTPException(404, "Открытая жалоба не найдена")
        if report["target_type"] == "article":
            db.execute("DELETE FROM articles WHERE id=?", (report["target_id"],))
        else:
            db.execute("DELETE FROM comments WHERE id=?", (report["target_id"],))
        db.execute("UPDATE reports SET status='resolved',reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?", (staff["id"], report_id))
        db.execute("INSERT INTO moderation_log(staff_id,action,target_type,target_id,details) VALUES(?,?,?,?,?)", (staff["id"], "resolve_report", report["target_type"], report["target_id"], report["reason"]))
    return {"ok": True}


@router.post("/api/moderation/reports/{report_id}/dismiss")
def dismiss_report(report_id: int, request: Request):
    staff = require_staff(request)
    with connect() as db:
        changed = db.execute("UPDATE reports SET status='dismissed',reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status='open'", (staff["id"], report_id)).rowcount
        if not changed:
            raise HTTPException(404, "Открытая жалоба не найдена")
        db.execute("INSERT INTO moderation_log(staff_id,action,target_type,target_id) SELECT ?, 'dismiss_report', target_type, target_id FROM reports WHERE id=?", (staff["id"], report_id))
    return {"ok": True}


@router.delete("/api/moderation/articles/{article_id}", status_code=204)
def moderate_article(article_id: int, request: Request):
    staff = require_staff(request)
    with connect() as db:
        if not db.execute("SELECT id FROM articles WHERE id=?", (article_id,)).fetchone():
            raise HTTPException(404, "Статья не найдена")
        db.execute("DELETE FROM articles WHERE id=?", (article_id,))
        db.execute("INSERT INTO moderation_log(staff_id,action,target_type,target_id) VALUES(?,?,?,?)", (staff["id"], "delete", "article", article_id))


@router.get("/api/admin/log")
def moderation_log(request: Request):
    require_staff(request, admin_only=True)
    with connect() as db:
        return [dict(row) for row in db.execute("SELECT l.*,u.username AS staff_username FROM moderation_log l LEFT JOIN users u ON u.id=l.staff_id ORDER BY l.id DESC LIMIT 200")]


@router.patch("/api/admin/users/{user_id}/role")
def change_role(user_id: int, data: RoleData, request: Request):
    admin = require_staff(request, admin_only=True)
    if user_id == admin["id"] and data.role != "admin":
        raise HTTPException(400, "Нельзя снять роль администратора у самого себя")
    with connect() as db:
        if not db.execute("SELECT id FROM users WHERE id=?", (user_id,)).fetchone():
            raise HTTPException(404, "Пользователь не найден")
        db.execute("UPDATE users SET role=? WHERE id=?", (data.role, user_id))
    return {"id": user_id, "role": data.role}


@router.delete("/api/admin/users/{user_id}", status_code=204)
def remove_user(user_id: int, request: Request):
    admin = require_staff(request, admin_only=True)
    if user_id == admin["id"]:
        raise HTTPException(400, "Нельзя удалить собственный аккаунт из панели")
    with connect() as db:
        if not db.execute("SELECT id FROM users WHERE id=?", (user_id,)).fetchone():
            raise HTTPException(404, "Пользователь не найден")
        db.execute("DELETE FROM users WHERE id=?", (user_id,))