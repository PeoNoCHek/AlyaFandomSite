(function () {
  'use strict';
  var root = document.documentElement;
  var themeToggle = document.getElementById('themeToggle');
  var navToggle = document.getElementById('navToggle');

  if (themeToggle) themeToggle.addEventListener('click', function () {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('tolk:theme', root.dataset.theme); } catch (e) { /* хранилище недоступно */ }
  });
  if (navToggle) navToggle.addEventListener('click', function () {
    navToggle.setAttribute('aria-expanded', String(document.body.classList.toggle('nav-open')));
  });

  // Поиск в шапке (на странице статей этим занимается backend-ui.js)
  var search = document.getElementById('headerSearch');
  if (search && document.body.dataset.page !== 'articles') {
    search.addEventListener('input', function () {
      var query = search.value.trim().toLowerCase();
      document.querySelectorAll('.community, .feed-item, .rules li').forEach(function (item) {
        item.style.display = item.textContent.toLowerCase().indexOf(query) === -1 ? 'none' : '';
      });
    });
  }

  var feed = document.getElementById('feed');
  if (!feed) return;

  function add(tag, text, parent) {
    var el = document.createElement(tag);
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  fetch('/api/articles?limit=50').then(function (response) {
    if (!response.ok) throw new Error(response.status);
    return response.json();
  }).then(function (articles) {
    var lastDay = '';
    feed.textContent = '';
    if (!articles.length) add('p', 'Пока нет публикаций. Создайте первую на странице «Статьи».', feed);
    articles.forEach(function (article) {
      var date = new Date(article.created_at.replace(' ', 'T') + 'Z');
      var day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
      if (day !== lastDay) add('h2', lastDay = day, feed);
      var item = add('button', article.title, feed);
      item.type = 'button';
      item.className = 'feed-item';
      add('small', article.author + ', ' + date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ', комментариев: ' + article.comments, item);
      item.addEventListener('click', function () { window.PizzaTolkUI.showArticle(article.id); });
    });
  }).catch(function () {
    feed.textContent = 'Не удалось загрузить ленту. Обновите страницу.';
  });
})();
