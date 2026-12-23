# AlyaFandomSite

Учебный сайт на обычных HTML, CSS и JavaScript с API на Python, FastAPI и SQLite.

## Запуск

1. Установите Python 3.12 или новее.
2. Откройте терминал в папке `сайт`.
3. Установите пакеты: `python -m pip install -r backend/requirements.txt`.
4. Запустите сервер: `python -m uvicorn main:app --app-dir backend --reload`.
5. Откройте `http://127.0.0.1:8000`.

При первом запуске база создаётся автоматически в `backend/data/forum.sqlite3`. Пользователи могут зарегистрироваться, публиковать статьи, комментировать и ставить реакцию. Редактирование и удаление статьи доступны её автору через API.

## Основные файлы

- `main page/` — главная страница и её CSS/JavaScript.
- `main page/backend-ui.js` — формы аккаунта, статьи, комментариев и связь с API.
- `backend/main.py` — API и создание таблиц SQLite.
- `backend/data/` — локальная база данных.
