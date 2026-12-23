"""Вход, регистрация, профиль и личный кабинет."""
import secrets
import sqlite3
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile

from database import connect, get_upload_dir
from schemas import LoginData, PasswordData, RegisterData
from security import current_user, password_hash, require_user, verify_password
from storage import save_image

router = APIRouter(tags=["users"])


@router.post("/api/register", status_code=201)
def register(data: RegisterData, response: Response):
    with connect() as db:
        try:
            result = db.execute("INSERT INTO users(username, password_hash) VALUES (?, ?)", (data.username, password_hash(data.password)))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Это имя уже занято")
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO sessions(token, user_id) VALUES (?, ?)", (token, result.lastrowid))
    response.set_cookie("session", token, httponly=True, samesite="lax", max_age=60 * 60 * 24 * 14)
    return {"id": result.lastrowid, "username": data.username, "role": "user"}


@router.post("/api/login")
def login(data: LoginData, response: Response):
    with connect() as db:
        row = db.execute("SELECT * FROM users WHERE username=?", (data.username,)).fetchone()
        if not row or not verify_password(data.password, row["password_hash"]):
            raise HTTPException(401, "Неверное имя или пароль")
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO sessions(token, user_id) VALUES (?, ?)", (token, row["id"]))
    response.set_cookie("session", token, httponly=True, samesite="lax", max_age=60 * 60 * 24 * 14)
    return {"id": row["id"], "username": row["username"], "role": row["role"]}


@router.post("/api/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get("session")
    if token:
        with connect() as db:
            db.execute("DELETE FROM sessions WHERE token=?", (token,))
    response.delete_cookie("session")
    return {"ok": True}


@router.get("/api/me")
def me(request: Request):
    return current_user(request) or {"id": None, "username": None, "role": None}


@router.get("/api/users/{username}")
def public_profile(username: str):
    with connect() as db:
        user = db.execute("SELECT id,username,role,avatar_url,created_at FROM users WHERE username=?", (username,)).fetchone()
        if not user:
            raise HTTPException(404, "Пользователь не найден")
        posts = db.execute("SELECT id,title,category,created_at,(SELECT COUNT(*) FROM comments WHERE article_id=articles.id) AS comments FROM articles WHERE author_id=? ORDER BY id DESC", (user["id"],)).fetchall()
    return {"user": dict(user), "articles": [dict(row) for row in posts]}


@router.get("/api/account")
def account(request: Request):
    user = require_user(request)
    with connect() as db:
        posts = db.execute("SELECT id,title,body,category,created_at FROM articles WHERE author_id=? ORDER BY id DESC", (user["id"],)).fetchall()
        comments = db.execute("SELECT c.id,c.body,c.article_id,c.created_at,a.title FROM comments c JOIN articles a ON a.id=c.article_id WHERE c.user_id=? ORDER BY c.id DESC LIMIT 50", (user["id"],)).fetchall()
        communities = db.execute("SELECT c.slug,c.name,c.description FROM communities c JOIN community_members m ON m.community_id=c.id WHERE m.user_id=? ORDER BY c.name", (user["id"],)).fetchall()
    return {"user": user, "articles": [dict(row) for row in posts], "comments": [dict(row) for row in comments], "communities": [dict(row) for row in communities]}


@router.post("/api/me/avatar")
async def upload_avatar(request: Request, image: UploadFile = File(...)):
    user = require_user(request)
    image_url = await save_image(image)
    with connect() as db:
        old = db.execute("SELECT avatar_url FROM users WHERE id=?", (user["id"],)).fetchone()["avatar_url"]
        db.execute("UPDATE users SET avatar_url=? WHERE id=?", (image_url, user["id"]))
    if old:
        (get_upload_dir() / Path(old).name).unlink(missing_ok=True)
    return {"avatar_url": image_url}

@router.post("/api/me/password")
def change_password(data: PasswordData, request: Request):
    user = require_user(request)
    with connect() as db:
        row = db.execute("SELECT password_hash FROM users WHERE id=?", (user["id"],)).fetchone()
        if not verify_password(data.old_password, row["password_hash"]):
            raise HTTPException(400, "Текущий пароль указан неверно")
        db.execute("UPDATE users SET password_hash=? WHERE id=?", (password_hash(data.new_password), user["id"]))
        # остальные устройства выходят из аккаунта, текущая сессия остаётся
        db.execute("DELETE FROM sessions WHERE user_id=? AND token<>?", (user["id"], request.cookies.get("session")))
    return {"ok": True}