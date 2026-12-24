"""Общие настройки SQLite и начальные данные форума."""
import os
import secrets
import shutil
import sqlite3
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "data" / "forum.sqlite3"
UPLOAD_DIR = BASE_DIR / "uploads"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_ADMIN_USERNAME = "admin"
DEFAULT_ADMIN_PASSWORD = "admin"


def _main_attr(name, default):
    """main.py может переопределить путь (например, тесты подменяют DB_PATH)."""
    for module_name in ("main", "backend.main"):
        module = sys.modules.get(module_name)
        if module is not None and hasattr(module, name):
            return getattr(module, name)
    return default


def get_db_path() -> Path:
    return Path(_main_attr("DB_PATH", DB_PATH))


def get_upload_dir() -> Path:
    return Path(_main_attr("UPLOAD_DIR", UPLOAD_DIR))


def connect():
    path = get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA busy_timeout = 5000")
    return db


def init_db():
    from security import password_hash

    upload_dir = get_upload_dir()
    upload_dir.mkdir(parents=True, exist_ok=True)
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
        CREATE TABLE IF NOT EXISTS app_meta (
            key TEXT PRIMARY KEY, value TEXT NOT NULL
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
            target_name = "demo-" + str(index + 1) + ".jpg"
            bundled_avatar = upload_dir / target_name
            row = db.execute("SELECT id,avatar_url FROM users WHERE username=?", (username,)).fetchone()
            if row is None:
                avatar_url = None
                if bundled_avatar.is_file():
                    avatar_url = "/uploads/" + target_name
                elif avatar_files:
                    source = avatar_files[index % len(avatar_files)]
                    shutil.copy2(source, bundled_avatar)
                    avatar_url = "/uploads/" + target_name
                cursor = db.execute("INSERT INTO users(username,password_hash,avatar_url) VALUES(?,?,?)", (username, password_hash(secrets.token_urlsafe(24)), avatar_url))
                user_id = cursor.lastrowid
            else:
                user_id = row["id"]
                avatar_url = row["avatar_url"]
                if not avatar_url and bundled_avatar.is_file():
                    db.execute("UPDATE users SET avatar_url=? WHERE id=?", ("/uploads/" + target_name, user_id))
                elif not avatar_url and avatar_files:
                    shutil.copy2(avatar_files[index % len(avatar_files)], bundled_avatar)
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
        if admin_name and admin_password:
            if not db.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
                found = db.execute("SELECT id FROM users WHERE username=?", (admin_name,)).fetchone()
                if found:
                    db.execute("UPDATE users SET role='admin' WHERE id=?", (found["id"],))
                else:
                    db.execute("INSERT INTO users(username,password_hash,role) VALUES(?,?, 'admin')", (admin_name, password_hash(admin_password)))
        else:
            seeded = db.execute("SELECT 1 FROM app_meta WHERE key='default_admin_seeded'").fetchone()
            has_admin = db.execute("SELECT 1 FROM users WHERE role='admin'").fetchone()
            if not seeded or not has_admin:
                found = db.execute("SELECT id FROM users WHERE username=?", (DEFAULT_ADMIN_USERNAME,)).fetchone()
                if found:
                    db.execute("UPDATE users SET role='admin', password_hash=? WHERE id=?", (password_hash(DEFAULT_ADMIN_PASSWORD), found["id"]))
                else:
                    db.execute("INSERT INTO users(username,password_hash,role) VALUES(?,?, 'admin')", (DEFAULT_ADMIN_USERNAME, password_hash(DEFAULT_ADMIN_PASSWORD)))
                db.execute("INSERT OR REPLACE INTO app_meta(key,value) VALUES('default_admin_seeded','1')")
