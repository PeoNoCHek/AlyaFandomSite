import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_frontend_javascript_syntax():
    for script in (ROOT / "main page" / "app.js", ROOT / "main page" / "backend-ui.js", ROOT / "main page" / "PSc.js", ROOT / "main page" / "forums.js", ROOT / "main page" / "subpages.js", ROOT / "main page" / "account.js"):
        subprocess.run(["node", "--check", str(script)], check=True)


def test_main_page_has_mobile_viewport_and_required_assets():
    page = (ROOT / "main page" / "index.html").read_text(encoding="utf-8")
    assert 'name="viewport"' in page
    assert 'href="styles.css"' in page
    assert 'src="backend-ui.js"' in page
    assert 'href="/forums"' in page


def test_forums_page_has_mobile_viewport_and_required_assets():
    page = (ROOT / "main page" / "forums.html").read_text(encoding="utf-8")
    assert 'name="viewport"' in page
    assert 'href="styles.css"' in page
    assert 'href="forums.css"' in page
    assert 'src="forums.js"' in page
    assert 'src="backend-ui.js"' in page
    assert "Форумы" in page


def test_subpages_have_assets_and_navigation():
    for slug in ("communities", "new", "articles", "rules"):
        page = (ROOT / "main page" / f"{slug}.html").read_text(encoding="utf-8")
        assert 'name="viewport"' in page
        assert 'href="/subpages.css"' in page
        assert 'src="/backend-ui.js"' in page
        assert f'href="/{slug}" aria-current="page"' in page


def test_article_page_has_full_layout_and_absolute_assets():
    page = (ROOT / "main page" / "article.html").read_text(encoding="utf-8")
    assert 'name="viewport"' in page
    assert 'href="/article.css"' in page
    assert 'href="/styles.css"' in page
    assert 'src="/article.js"' in page
    assert 'src="/backend-ui.js"' in page
    assert 'id="articleLayout"' in page
    assert 'id="commentsPanel"' in page
    assert 'href="/articles" aria-current="page"' in page
