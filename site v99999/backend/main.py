"""Точка входа FastAPI и сборка приложения из роутеров."""
import time

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

# Реэкспорт общих объектов: тесты и внешние импорты по-прежнему работают через main.
from database import BASE_DIR, DB_PATH, UPLOAD_DIR, connect, init_db
from schemas import ArticleData, CommentData, LoginData, RegisterData, ReportData, RoleData
from security import current_user, password_hash, require_staff, require_user, verify_password
from storage import IMAGE_TYPES, MAX_IMAGE_SIZE, save_image

from pages import account as account_pages
from pages import articles as articles_pages
from pages import communities as communities_pages
from pages import forums as forums_pages
from pages import home as home_pages
from pages import new as new_pages
from pages import pizza as pizza_pages
from pages import profile as profile_pages
from pages import rules as rules_pages
from routers import admin as admin_api
from routers import articles as articles_api
from routers import comments as comments_api
from routers import communities as communities_api
from routers import pizza as pizza_api
from routers import system as system_api
from routers import users as users_api

app = FastAPI(title="AlyaFandomSite API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5500", "http://localhost:5500", "http://127.0.0.1:8000", "http://localhost:8000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
RATE_LIMIT = {}


@app.middleware("http")
async def basic_rate_limit(request: Request, call_next):
    if request.url.path in ("/api/login", "/api/register", "/api/me/password"):
        now = time.time()
        key = request.client.host if request.client else "unknown"
        recent = [stamp for stamp in RATE_LIMIT.get(key, []) if now - stamp < 60]
        if len(recent) >= 12:
            return Response(content='{"detail":"Слишком много попыток. Подождите минуту."}', status_code=429, media_type="application/json")
        recent.append(now)
        RATE_LIMIT[key] = recent
    return await call_next(request)


@app.middleware("http")
async def revalidate_frontend_assets(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.endswith((".js", ".css", ".svg", ".jpe")) or response.headers.get("content-type", "").startswith("text/html"):
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.on_event("startup")
def startup():
    init_db()


# API
app.include_router(system_api.router)
app.include_router(users_api.router)
app.include_router(communities_api.router)
app.include_router(articles_api.router)
app.include_router(comments_api.router)
app.include_router(admin_api.router)
app.include_router(pizza_api.router)

# HTML-страницы: у каждой подстраницы свой модуль в backend/pages/.
app.include_router(home_pages.router)
app.include_router(forums_pages.router)
app.include_router(account_pages.router)
app.include_router(profile_pages.router)
app.include_router(communities_pages.router)
app.include_router(new_pages.router)
app.include_router(articles_pages.router)
app.include_router(rules_pages.router)
app.include_router(pizza_pages.router)

# Главная и её стили отдаются тем же сервером: сайт достаточно открыть по адресу localhost:8000.
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.mount("/", StaticFiles(directory=BASE_DIR.parent / "main page", html=True), name="site")