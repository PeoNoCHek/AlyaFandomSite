import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_frontend_javascript_syntax():
    for script in (ROOT / "main page" / "app.js", ROOT / "main page" / "backend-ui.js", ROOT / "main page" / "PSc.js"):
        subprocess.run(["node", "--check", str(script)], check=True)


def test_main_page_has_mobile_viewport_and_required_assets():
    page = (ROOT / "main page" / "index.html").read_text(encoding="utf-8")
    assert 'name="viewport"' in page
    assert 'href="styles.css"' in page
    assert 'src="backend-ui.js"' in page
