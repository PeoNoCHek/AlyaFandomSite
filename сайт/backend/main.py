"""Небольшой API форума на FastAPI и встроенной SQLite."""
import hashlib
import secrets
import sqlite3
import os
import time
import shutil
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Request, Response, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "data" / "forum.sqlite3"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
MAX_IMAGE_SIZE = 5 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}

app = FastAPI(title="AlyaFandomSite API")
app.add_middleware(CORSMiddleware, allow_origins=["http://127.0.0.1:5500", "http://localhost:5500", "http://127.0.0.1:8000", "http://localhost:8000"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
RATE_LIMIT = {}


@app.middleware("http")
async def basic_rate_limit(request: Request, call_next):
    if request.url.path in ("/api/login", "/api/register"):
        now = time.time()
        key = request.client.host if request.client else "unknown"
        recent = [stamp for stamp in RATE_LIMIT.get(key, []) if now - stamp < 60]
        if len(recent) >= 12:
            return Response(content='{"detail":"Слишком много попыток. Подождите минуту."}', status_code=429, media_type="application/json")
        recent.append(now)
        RATE_LIMIT[key] = recent
    return await call_next(request)


def connect():
    db = sqlite3.connect(DB_PATH, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA busy_timeout = 5000")
    return db


def init_db():
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user',
            avatar_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS articles (
            id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'all', author_id INTEGER NOT NULL REFERENCES users(id),
            image_url TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS comments (
            id INTEGER PRIMARY KEY, article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
            user_id INTEGER NOT NULL REFERENCES users(id), parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
            body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS reactions (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
            kind TEXT NOT NULL, PRIMARY KEY(user_id, article_id)
        );
        CREATE TABLE IF NOT EXISTS communities (
            id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
            description TEXT NOT NULL, category TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT '💬',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS community_members (
            community_id INTEGER NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(community_id, user_id)
        );
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY, reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            target_type TEXT NOT NULL, target_id INTEGER NOT NULL, reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open', reviewed_by INTEGER REFERENCES users(id),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed_at TEXT
        );
        CREATE TABLE IF NOT EXISTS moderation_log (
            id INTEGER PRIMARY KEY, staff_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            action TEXT NOT NULL, target_type TEXT NOT NULL, target_id INTEGER,
            details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        """)
        user_columns = {row["name"] for row in db.execute("PRAGMA table_info(users)")}
        if "avatar_url" not in user_columns:
            db.execute("ALTER TABLE users ADD COLUMN avatar_url TEXT")
        article_columns = {row["name"] for row in db.execute("PRAGMA table_info(articles)")}
        if "image_url" not in article_columns:
            db.execute("ALTER TABLE articles ADD COLUMN image_url TEXT")
        seeds = [
            ("games", "Игровая база", "Прохождения, билды, новости и трейлеры. Всё об играх.", "games", "🎮"),
            ("software", "Софт и код", "Программы, Linux, скрипты и ответы на вопросы по коду.", "software", "💻"),
            ("hardware", "Железный цех", "Сборки, апгрейды, разгон и диагностика компьютеров.", "hardware", "🧰"),
            ("mobile", "Мобильная планета", "Android, iOS, прошивки и смартфоны.", "mobile", "📱"),
            ("cinema", "Кино и сериалы", "Премьеры, финалы и теории с аккуратными спойлерами.", "cinema", "🎬"),
            ("server", "Домашний сервер", "Homelab, NAS, роутеры и умный дом.", "tech", "🖥️"),
        ]
        db.executemany("INSERT OR IGNORE INTO communities(slug,name,description,category,emoji) VALUES(?,?,?,?,?)", seeds)
        demo_users = ["Mira", "Rin", "Aster", "Kira", "Nika"]
        avatar_source = BASE_DIR.parent / "avatars"
        avatar_files = sorted(avatar_source.glob("*.jpe")) if avatar_source.exists() else []
        for index, username in enumerate(demo_users):
            row = db.execute("SELECT id,avatar_url FROM users WHERE username=?", (username,)).fetchone()
            if row is None:
                avatar_url = None
                if avatar_files:
                    source = avatar_files[index % len(avatar_files)]
                    target_name = "demo-" + str(index + 1) + ".jpg"
                    shutil.copy2(source, UPLOAD_DIR / target_name)
                    avatar_url = "/uploads/" + target_name
                cursor = db.execute("INSERT INTO users(username,password_hash,avatar_url) VALUES(?,?,?)", (username, password_hash(secrets.token_urlsafe(24)), avatar_url))
                user_id = cursor.lastrowid
            else:
                user_id = row["id"]
                avatar_url = row["avatar_url"]
                target_name = "demo-" + str(index + 1) + ".jpg"
                if not avatar_url and avatar_files:
                    shutil.copy2(avatar_files[index % len(avatar_files)], UPLOAD_DIR / target_name)
                    db.execute("UPDATE users SET avatar_url=? WHERE id=?", ("/uploads/" + target_name, user_id))
            db.execute("INSERT OR IGNORE INTO community_members(community_id,user_id) SELECT id,? FROM communities WHERE slug=?", (user_id, ("games", "software", "hardware", "mobile", "cinema")[index]))
        sample_articles = [
            ("Как выбрать игру на длинные выходные", "Собрала список игр, в которые удобно погружаться небольшими сессиями. Делитесь своими находками и впечатлениями.", "games", "Mira"),
            ("Настраиваю домашний сервер: заметки новичка", "Начала с резервных копий и общего хранилища. Рассказываю, что получилось и какие ошибки встретились.", "tech", "Aster"),
            ("Тихая сборка компьютера для работы", "Поделитесь советами по вентиляторам, корпусам и настройке кривых охлаждения.", "hardware", "Kira"),
            ("Полезные небольшие программы на каждый день", "Собрала несколько инструментов, которые экономят время в повседневных задачах.", "software", "Rin"),
            ("Что посмотреть вечером без спойлеров", "Ищу хорошие мини-сериалы и фильмы. Напишите пару слов о настроении и жанре.", "cinema", "Nika"),
        ]
        article_ids = {}
        for title, body, category, author in sample_articles:
            row = db.execute("SELECT id FROM articles WHERE title=?", (title,)).fetchone()
            if row:
                article_ids[title] = row["id"]
            else:
                author_id = db.execute("SELECT id FROM users WHERE username=?", (author,)).fetchone()["id"]
                cursor = db.execute("INSERT INTO articles(title,body,category,author_id) VALUES(?,?,?,?)", (title, body, category, author_id))
                article_ids[title] = cursor.lastrowid
        sample_comments = [
            ("Как выбрать игру на длинные выходные", "Спасибо за подборку! Добавлю сюда пару кооперативных игр, которые хорошо заходят короткими вечерами.", "Rin"),
            ("Настраиваю домашний сервер: заметки новичка", "Для начала советую проверить восстановление резервной копии — это помогло мне раньше заметить проблему с диском.", "Kira"),
            ("Тихая сборка компьютера для работы", "У меня помогло ограничение максимальных оборотов после настройки температуры.", "Mira"),
            ("Полезные небольшие программы на каждый день", "Добавлю ещё один инструмент для заметок, пользуюсь им уже несколько месяцев.", "Nika"),
        ]
        for title, body, author in sample_comments:
            article_id = article_ids[title]
            author_id = db.execute("SELECT id FROM users WHERE username=?", (author,)).fetchone()["id"]
            db.execute("INSERT INTO comments(article_id,user_id,body) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM comments WHERE article_id=? AND user_id=? AND body=?)", (article_id, author_id, body, article_id, author_id, body))
        admin_name = os.getenv("ADMIN_USERNAME")
        admin_password = os.getenv("ADMIN_PASSWORD")
        if admin_name and admin_password and not db.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
            found = db.execute("SELECT id FROM users WHERE username=?", (admin_name,)).fetchone()
            if found:
                db.execute("UPDATE users SET role='admin' WHERE id=?", (found["id"],))
            else:
                db.execute("INSERT INTO users(username,password_hash,role) VALUES(?,?, 'admin')", (admin_name, password_hash(admin_password)))


@app.on_event("startup")
def startup():
    init_db()


class RegisterData(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[\wА-Яа-яЁё.-]+$")
    password: str = Field(min_length=8, max_length=128)


class LoginData(BaseModel):
    username: str
    password: str


class ArticleData(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    body: str = Field(min_length=1, max_length=20000)
    category: str = Field(default="all", max_length=128)

    @field_validator("category")
    @classmethod
    def valid_categories(cls, value):
        allowed = {"games", "software", "hardware", "mobile", "tech", "cinema", "science", "offtop"}
        parts = [part.strip() for part in value.split(",") if part.strip()]
        if not parts or any(part not in allowed for part in parts):
            raise ValueError("Выберите одну или несколько доступных категорий")
        return ",".join(dict.fromkeys(parts))


class CommentData(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    parent_id: Optional[int] = None


class RoleData(BaseModel):
    role: str = Field(pattern=r"^(user|moderator|admin)$")


class ReportData(BaseModel):
    target_type: str = Field(pattern=r"^(article|comment)$")
    target_id: int = Field(gt=0)
    reason: str = Field(min_length=5, max_length=1000)


def password_hash(password: str) -> str:
    # PBKDF2 включён в Python, поэтому для простого учебного запуска не нужна библиотека.
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 310000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    salt, expected = stored.split("$", 1)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 310000).hex()
    return secrets.compare_digest(actual, expected)


def current_user(request: Request):
    token = request.cookies.get("session")
    if not token:
        return None
    with connect() as db:
        row = db.execute("SELECT users.id, username, role FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=?", (token,)).fetchone()
    return dict(row) if row else None


def require_user(request: Request):
    user = current_user(request)
    if not user:
        raise HTTPException(401, "Сначала войдите в аккаунт")
    return user


def require_staff(request: Request, admin_only: bool = False):
    user = require_user(request)
    allowed = ("admin",) if admin_only else ("admin", "moderator")
    if user["role"] not in allowed:
        raise HTTPException(403, "Недостаточно прав")
    return user


async def save_image(file: UploadFile) -> str:
    extension = IMAGE_TYPES.get(file.content_type or "")
    if not extension:
        raise HTTPException(415, "Поддерживаются JPEG, PNG, WebP и GIF")
    content = await file.read(MAX_IMAGE_SIZE + 1)
    if len(content) > MAX_IMAGE_SIZE:
        raise HTTPException(413, "Изображение должно быть не больше 5 МБ")
    signatures = {".jpg": (b"\xff\xd8\xff",), ".png": (b"\x89PNG\r\n\x1a\n",), ".gif": (b"GIF87a", b"GIF89a"), ".webp": (b"RIFF",)}
    if not any(content.startswith(signature) for signature in signatures[extension]):
        raise HTTPException(415, "Содержимое файла не похоже на изображение выбранного типа")
    if extension == ".webp" and content[8:12] != b"WEBP":
        raise HTTPException(415, "Некорректный файл WebP")
    filename = secrets.token_hex(16) + extension
    (UPLOAD_DIR / filename).write_bytes(content)
    return "/uploads/" + filename


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/home-summary")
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


@app.get("/account", response_class=HTMLResponse)
def account_page():
    page = (BASE_DIR.parent / "main page" / "index.html").read_text(encoding="utf-8")
    return page.replace("</head>", '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/PSt.css"><link rel="stylesheet" href="/pencil-site.css"></head>')


@app.get("/profile/{username}", response_class=HTMLResponse)
def profile_page(username: str):
    return account_page()


@app.get("/forums", response_class=HTMLResponse)
def forums_page():
    return (BASE_DIR.parent / "main page" / "forums.html").read_text(encoding="utf-8")


@app.post("/api/register", status_code=201)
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


@app.post("/api/login")
def login(data: LoginData, response: Response):
    with connect() as db:
        row = db.execute("SELECT * FROM users WHERE username=?", (data.username,)).fetchone()
        if not row or not verify_password(data.password, row["password_hash"]):
            raise HTTPException(401, "Неверное имя или пароль")
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO sessions(token, user_id) VALUES (?, ?)", (token, row["id"]))
    response.set_cookie("session", token, httponly=True, samesite="lax", max_age=60 * 60 * 24 * 14)
    return {"id": row["id"], "username": row["username"], "role": row["role"]}


@app.post("/api/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get("session")
    if token:
        with connect() as db:
            db.execute("DELETE FROM sessions WHERE token=?", (token,))
    response.delete_cookie("session")
    return {"ok": True}


@app.get("/api/me")
def me(request: Request):
    return current_user(request) or {"id": None, "username": None, "role": None}


@app.get("/api/users/{username}")
def public_profile(username: str):
    with connect() as db:
        user = db.execute("SELECT id,username,role,avatar_url,created_at FROM users WHERE username=?", (username,)).fetchone()
        if not user:
            raise HTTPException(404, "Пользователь не найден")
        posts = db.execute("SELECT id,title,category,created_at,(SELECT COUNT(*) FROM comments WHERE article_id=articles.id) AS comments FROM articles WHERE author_id=? ORDER BY id DESC", (user["id"],)).fetchall()
    return {"user": dict(user), "articles": [dict(row) for row in posts]}


@app.get("/api/account")
def account(request: Request):
    user = require_user(request)
    with connect() as db:
        posts = db.execute("SELECT id,title,body,category,created_at FROM articles WHERE author_id=? ORDER BY id DESC", (user["id"],)).fetchall()
        comments = db.execute("SELECT c.id,c.body,c.article_id,c.created_at,a.title FROM comments c JOIN articles a ON a.id=c.article_id WHERE c.user_id=? ORDER BY c.id DESC LIMIT 50", (user["id"],)).fetchall()
        communities = db.execute("SELECT c.slug,c.name,c.description FROM communities c JOIN community_members m ON m.community_id=c.id WHERE m.user_id=? ORDER BY c.name", (user["id"],)).fetchall()
    return {"user": user, "articles": [dict(row) for row in posts], "comments": [dict(row) for row in comments], "communities": [dict(row) for row in communities]}


@app.post("/api/me/avatar")
async def upload_avatar(request: Request, image: UploadFile = File(...)):
    user = require_user(request)
    image_url = await save_image(image)
    with connect() as db:
        old = db.execute("SELECT avatar_url FROM users WHERE id=?", (user["id"],)).fetchone()["avatar_url"]
        db.execute("UPDATE users SET avatar_url=? WHERE id=?", (image_url, user["id"]))
    if old:
        (UPLOAD_DIR / Path(old).name).unlink(missing_ok=True)
    return {"avatar_url": image_url}


@app.post("/api/articles/{article_id}/image")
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
        (UPLOAD_DIR / Path(old).name).unlink(missing_ok=True)
    return {"image_url": image_url}


@app.get("/api/communities")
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


@app.get("/api/communities/{slug}")
def community_detail(slug: str, request: Request):
    user = current_user(request)
    with connect() as db:
        row = db.execute("SELECT c.*, (SELECT COUNT(*) FROM community_members m WHERE m.community_id=c.id) AS members, EXISTS(SELECT 1 FROM community_members m WHERE m.community_id=c.id AND m.user_id=?) AS joined FROM communities c WHERE c.slug=?", (user["id"] if user else -1, slug)).fetchone()
        if not row:
            raise HTTPException(404, "Сообщество не найдено")
        posts = db.execute("SELECT a.id,a.title,a.body,a.created_at,u.username AS author FROM articles a JOIN users u ON u.id=a.author_id WHERE ',' || a.category || ',' LIKE ? ORDER BY a.id DESC LIMIT 30", ("%," + row["category"] + ",%",)).fetchall()
    return {"community": dict(row), "articles": [dict(item) for item in posts]}


@app.put("/api/communities/{slug}/membership")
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


@app.get("/api/articles")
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


@app.get("/api/articles/{article_id}")
def get_article(article_id: int):
    with connect() as db:
        row = db.execute("SELECT a.*, u.username AS author, u.avatar_url FROM articles a JOIN users u ON u.id=a.author_id WHERE a.id=?", (article_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Статья не найдена")
    return dict(row)


@app.post("/api/articles", status_code=201)
def create_article(data: ArticleData, request: Request):
    user = require_user(request)
    with connect() as db:
        cursor = db.execute("INSERT INTO articles(title, body, category, author_id) VALUES (?, ?, ?, ?)", (data.title, data.body, data.category, user["id"]))
        article_id = cursor.lastrowid
    return get_article(article_id)


@app.put("/api/articles/{article_id}")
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


@app.delete("/api/articles/{article_id}", status_code=204)
def delete_article(article_id: int, request: Request):
    user = require_user(request)
    with connect() as db:
        row = db.execute("SELECT author_id FROM articles WHERE id=?", (article_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Статья не найдена")
        if row["author_id"] != user["id"] and user["role"] not in ("admin", "moderator"):
            raise HTTPException(403, "Недостаточно прав")
        db.execute("DELETE FROM articles WHERE id=?", (article_id,))


@app.get("/api/articles/{article_id}/comments")
def list_comments(article_id: int):
    with connect() as db:
        rows = db.execute("SELECT c.id, c.article_id, c.parent_id, c.body, c.created_at, u.username AS author FROM comments c JOIN users u ON u.id=c.user_id WHERE article_id=? ORDER BY c.created_at", (article_id,)).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/articles/{article_id}/comments", status_code=201)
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


@app.put("/api/articles/{article_id}/reaction")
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


@app.get("/api/admin/overview")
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


@app.delete("/api/moderation/comments/{comment_id}", status_code=204)
def moderate_comment(comment_id: int, request: Request):
    staff = require_staff(request)
    with connect() as db:
        if not db.execute("SELECT id FROM comments WHERE id=?", (comment_id,)).fetchone():
            raise HTTPException(404, "Комментарий не найден")
        db.execute("DELETE FROM comments WHERE id=?", (comment_id,))
        db.execute("INSERT INTO moderation_log(staff_id,action,target_type,target_id) VALUES(?,?,?,?)", (staff["id"], "delete", "comment", comment_id))


@app.post("/api/reports", status_code=201)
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


@app.get("/api/moderation/reports")
def list_reports(request: Request, status: str = "open"):
    require_staff(request)
    with connect() as db:
        rows = db.execute("SELECT r.*,u.username AS reporter FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status=? ORDER BY r.id DESC", (status,)).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/moderation/reports/{report_id}/resolve")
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


@app.post("/api/moderation/reports/{report_id}/dismiss")
def dismiss_report(report_id: int, request: Request):
    staff = require_staff(request)
    with connect() as db:
        changed = db.execute("UPDATE reports SET status='dismissed',reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status='open'", (staff["id"], report_id)).rowcount
        if not changed:
            raise HTTPException(404, "Открытая жалоба не найдена")
        db.execute("INSERT INTO moderation_log(staff_id,action,target_type,target_id) SELECT ?, 'dismiss_report', target_type, target_id FROM reports WHERE id=?", (staff["id"], report_id))
    return {"ok": True}


@app.delete("/api/moderation/articles/{article_id}", status_code=204)
def moderate_article(article_id: int, request: Request):
    staff = require_staff(request)
    with connect() as db:
        if not db.execute("SELECT id FROM articles WHERE id=?", (article_id,)).fetchone():
            raise HTTPException(404, "Статья не найдена")
        db.execute("DELETE FROM articles WHERE id=?", (article_id,))
        db.execute("INSERT INTO moderation_log(staff_id,action,target_type,target_id) VALUES(?,?,?,?)", (staff["id"], "delete", "article", article_id))


@app.get("/api/admin/log")
def moderation_log(request: Request):
    require_staff(request, admin_only=True)
    with connect() as db:
        return [dict(row) for row in db.execute("SELECT l.*,u.username AS staff_username FROM moderation_log l LEFT JOIN users u ON u.id=l.staff_id ORDER BY l.id DESC LIMIT 200")]


@app.patch("/api/admin/users/{user_id}/role")
def change_role(user_id: int, data: RoleData, request: Request):
    admin = require_staff(request, admin_only=True)
    if user_id == admin["id"] and data.role != "admin":
        raise HTTPException(400, "Нельзя снять роль администратора у самого себя")
    with connect() as db:
        if not db.execute("SELECT id FROM users WHERE id=?", (user_id,)).fetchone():
            raise HTTPException(404, "Пользователь не найден")
        db.execute("UPDATE users SET role=? WHERE id=?", (data.role, user_id))
    return {"id": user_id, "role": data.role}


@app.delete("/api/admin/users/{user_id}", status_code=204)
def remove_user(user_id: int, request: Request):
    admin = require_staff(request, admin_only=True)
    if user_id == admin["id"]:
        raise HTTPException(400, "Нельзя удалить собственный аккаунт из панели")
    with connect() as db:
        if not db.execute("SELECT id FROM users WHERE id=?", (user_id,)).fetchone():
            raise HTTPException(404, "Пользователь не найден")
        db.execute("DELETE FROM users WHERE id=?", (user_id,))


# Главная и её стили отдаются тем же сервером: сайт достаточно открыть по адресу localhost:8000.
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.mount("/", StaticFiles(directory=BASE_DIR.parent / "main page", html=True), name="site")
