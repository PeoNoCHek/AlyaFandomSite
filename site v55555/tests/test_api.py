import asyncio
import sys
from pathlib import Path

import httpx
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
import main as api


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DB_PATH", tmp_path / "test.sqlite3")
    monkeypatch.setattr(api, "UPLOAD_DIR", tmp_path / "uploads")
    api.UPLOAD_DIR.mkdir()
    api.init_db()

    async def make_client():
        transport = httpx.ASGITransport(app=api.app)
        return httpx.AsyncClient(transport=transport, base_url="http://test")

    return asyncio.run(make_client())


@pytest.mark.asyncio
async def test_register_article_comment_reaction_and_profile(client):
    async with client:
        registered = await client.post("/api/register", json={"username": "reader1", "password": "strong-pass-123"})
        assert registered.status_code == 201
        article = await client.post("/api/articles", json={"title": "Тестовая статья", "body": "Текст", "category": "games"})
        assert article.status_code == 201
        article_id = article.json()["id"]
        comment = await client.post(f"/api/articles/{article_id}/comments", json={"body": "Хороший материал"})
        assert comment.status_code == 201
        reaction = await client.put(f"/api/articles/{article_id}/reaction")
        assert reaction.json()["active"] is True
        profile = await client.get("/api/users/reader1")
        assert profile.json()["articles"][0]["title"] == "Тестовая статья"
        account = await client.get("/api/account")
        assert len(account.json()["comments"]) == 1


@pytest.mark.asyncio
async def test_community_join_and_report_queue_permissions(client):
    async with client:
        await client.post("/api/register", json={"username": "reader2", "password": "strong-pass-123"})
        article = await client.post("/api/articles", json={"title": "Публикация", "body": "Текст", "category": "games"})
        article_id = article.json()["id"]
        membership = await client.put("/api/communities/games/membership")
        assert membership.json()["joined"] is True
        report = await client.post("/api/reports", json={"target_type": "article", "target_id": article_id, "reason": "Проверочная причина"})
        assert report.status_code == 201
        assert (await client.get("/api/moderation/reports")).status_code == 403


@pytest.mark.asyncio
async def test_moderator_can_resolve_report_and_action_is_logged(client):
    async with client:
        await client.post("/api/register", json={"username": "moderator1", "password": "strong-pass-123"})
        with api.connect() as db:
            user_id = db.execute("SELECT id FROM users WHERE username='moderator1'").fetchone()[0]
            db.execute("UPDATE users SET role='moderator' WHERE id=?", (user_id,))
        article = await client.post("/api/articles", json={"title": "На удаление", "body": "Текст", "category": "games"})
        article_id = article.json()["id"]
        report = await client.post("/api/reports", json={"target_type": "article", "target_id": article_id, "reason": "Проверка очереди"})
        resolved = await client.post(f"/api/moderation/reports/{report.json()['id']}/resolve")
        assert resolved.status_code == 200
        assert (await client.get(f"/api/articles/{article_id}")).status_code == 404
        assert (await client.get("/api/moderation/reports")).json() == []


@pytest.mark.asyncio
async def test_home_summary_uses_database_counts(client):
    async with client:
        await client.post("/api/register", json={"username": "summaryuser", "password": "strong-pass-123"})
        await client.post("/api/articles", json={"title": "Сводка", "body": "Текст", "category": "games"})
        summary = (await client.get("/api/home-summary")).json()
        assert summary["stats"]["users"] >= 6
        assert summary["stats"]["articles"] >= 6
        assert summary["stats"]["communities"] == 6


@pytest.mark.asyncio
async def test_article_can_have_multiple_categories_and_filter_matches_them(client):
    async with client:
        await client.post("/api/register", json={"username": "multicatuser", "password": "strong-pass-123"})
        created = await client.post("/api/articles", json={"title": "Железо и игры", "body": "Сборка для игр", "category": "games,hardware"})
        assert created.status_code == 201
        assert created.json()["category"] == "games,hardware"
        hardware = await client.get("/api/articles", params={"category": "hardware"})
        assert any(article["title"] == "Железо и игры" for article in hardware.json())


@pytest.mark.asyncio
async def test_forums_page_is_served(client):
    async with client:
        response = await client.get("/forums")
        assert response.status_code == 200
        assert "Форумы" in response.text
        assert "forums.js" in response.text
        assert "forums.css" in response.text


@pytest.mark.asyncio
async def test_default_admin_can_login(client):
    async with client:
        login = await client.post("/api/login", json={"username": "admin", "password": "admin"})
        assert login.status_code == 200
        assert login.json()["role"] == "admin"
        overview = await client.get("/api/admin/overview")
        assert overview.status_code == 200


@pytest.mark.asyncio
async def test_default_admin_password_is_kept_after_change(client):
    async with client:
        await client.post("/api/login", json={"username": "admin", "password": "admin"})
        changed = await client.post("/api/me/password", json={"old_password": "admin", "new_password": "new-strong-pass-123"})
        assert changed.status_code == 200
        api.init_db()
        assert (await client.post("/api/login", json={"username": "admin", "password": "admin"})).status_code == 401
        assert (await client.post("/api/login", json={"username": "admin", "password": "new-strong-pass-123"})).status_code == 200


@pytest.mark.asyncio
async def test_article_page_and_reaction_state(client):
    async with client:
        articles = (await client.get("/api/articles")).json()
        article_id = articles[0]["id"]
        page = await client.get(f"/articles/{article_id}")
        assert page.status_code == 200
        assert "article.js" in page.text
        assert "article.css" in page.text
        missing = await client.get("/articles/999999")
        assert missing.status_code == 404

        await client.post("/api/register", json={"username": "pageuser", "password": "strong-pass-123"})
        created = (await client.post("/api/articles", json={"title": "Страница статьи", "body": "Текст", "category": "games"})).json()
        new_id = created["id"]
        assert (await client.get(f"/api/articles/{new_id}/reaction")).json() == {"active": False, "count": 0}
        await client.put(f"/api/articles/{new_id}/reaction")
        assert (await client.get(f"/api/articles/{new_id}/reaction")).json() == {"active": True, "count": 1}
        assert (await client.get("/api/articles/999999/reaction")).status_code == 404


def test_app_has_separate_page_modules_and_stubs():
    from pages import account, articles, communities, forums, home, new, profile, rules

    paths = set(api.app.openapi()["paths"])
    expected = {"/", "/index.html", "/forums", "/account", "/profile/{username}", "/communities", "/new", "/articles", "/rules"}
    assert expected <= paths
    assert "forums.js" in forums.forums_page()
    assert "styles.css" in account.account_page()
    assert "styles.css" in profile.profile_page("Mira")
    assert "index.html" in home.home_page()

    for page, title in (
        (communities.communities_page(), "Сообщества"),
        (new.new_page(), "Что нового"),
        (articles.articles_page(), "Статьи"),
        (rules.rules_page(), "Правила форума"),
    ):
        assert title in page
        assert 'href="/"' in page


def test_database_override_from_main_module(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DB_PATH", tmp_path / "override.sqlite3")
    monkeypatch.setattr(api, "UPLOAD_DIR", tmp_path / "uploads")
    api.init_db()

    assert (tmp_path / "override.sqlite3").exists()
    assert (tmp_path / "uploads").is_dir()
    with api.connect() as db:
        assert db.execute("SELECT COUNT(*) FROM communities").fetchone()[0] == 6
