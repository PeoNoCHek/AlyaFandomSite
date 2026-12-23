"""Общие функции для HTML-страниц."""
import re
from html import escape

from database import BASE_DIR

PAGES_DIR = BASE_DIR.parent / "main page"


def read_page(filename: str) -> str:
    return (PAGES_DIR / filename).read_text(encoding="utf-8")


def index_with_styles() -> str:
    page = read_page("index.html")
    # на вложенных адресах (/profile/имя) относительные пути не работают
    page = re.sub(r'(src|href)="(?![a-z]+:|/|#)([^"]+)"', r'\1="/\2"', page)
    return page.replace("</head>", '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/PSt.css"><link rel="stylesheet" href="/pencil-site.css"></head>')


def stub_html(title: str, message: str) -> str:
    safe_title = escape(title)
    safe_message = escape(message)
    return f"""<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{safe_title} — ПиццаТолк</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/PSt.css">
  <link rel="stylesheet" href="/pencil-site.css">
</head>
<body class="pencil">
  <main class="container account-page">
    <section class="panel">
      <p class="eyebrow">ПиццаТолк · заглушка страницы</p>
      <h1>{safe_title}</h1>
      <p>{safe_message}</p>
      <p style="margin-top: 18px; display: flex; flex-wrap: wrap; gap: 10px;">
        <a class="btn btn--ghost" href="/">← На главную</a>
        <a class="btn btn--ghost" href="/forums">Перейти на форумы</a>
      </p>
    </section>
  </main>
</body>
</html>"""