/* Небольшое соединение главной страницы с FastAPI. */
(function () {
  'use strict';
  var api = '/api';
  var currentUser = null;
  var loadedArticles = [];
  var activeCategory = 'all';
  var activeQuery = '';
  var dialog = document.createElement('dialog');
  dialog.className = 'site-dialog';
  document.body.appendChild(dialog);

  function request(path, options) {
    options = options || {};
    options.credentials = 'include';
    options.headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    return fetch(api + path, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) throw new Error(data.detail || 'Не удалось выполнить запрос');
        return data;
      });
    });
  }

  function safe(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function showError(form, error) {
    var message = form.querySelector('[data-message]');
    if (message) message.textContent = error.message;
  }

  function authForm(mode) {
    var register = mode === 'register';
    dialog.innerHTML = '<form class="backend-form"><button type="button" class="dialog-close" aria-label="Закрыть">×</button>' +
      '<h2>' + (register ? 'Создать аккаунт' : 'Войти') + '</h2>' +
      '<label>Имя пользователя<input name="username" required minlength="3" maxlength="32" autocomplete="username"></label>' +
      '<label>Пароль<input name="password" type="password" required minlength="8" autocomplete="' + (register ? 'new-password' : 'current-password') + '"></label>' +
      '<p data-message role="alert"></p><button class="btn btn--primary" type="submit">' + (register ? 'Зарегистрироваться' : 'Войти') + '</button>' +
      '<button class="form-switch" type="button" data-switch>' + (register ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Создать') + '</button></form>';
    dialog.showModal();
    var form = dialog.querySelector('form');
    dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
    dialog.querySelector('[data-switch]').onclick = function () { authForm(register ? 'login' : 'register'); };
    form.onsubmit = function (event) {
      event.preventDefault();
      request(register ? '/register' : '/login', { method: 'POST', body: JSON.stringify({ username: form.username.value, password: form.password.value }) })
        .then(function (user) { currentUser = user; dialog.close(); updateAccountLinks(); if (document.body.dataset.page === 'account') window.location.reload(); })
        .catch(function (error) { showError(form, error); });
    };
  }

  function updateAccountLinks() {
    if (currentUser) {
      ['.topbar__actions', '.subnav__auth'].forEach(function (selector) {
        var area = document.querySelector(selector);
        if (!area) return;
        area.querySelectorAll('a[href="#join"]').forEach(function (link) { link.remove(); });
        if (!area.querySelector('[data-logged-create]')) {
          var createButton = document.createElement('button'); createButton.type = 'button'; createButton.className = 'btn btn--primary' + (selector === '.subnav__auth' ? ' btn--small' : ''); createButton.textContent = 'Создать'; createButton.dataset.loggedCreate = 'true'; createButton.onclick = articleForm; area.insertBefore(createButton, area.querySelector('#themeToggle'));
          var logoutButton = document.createElement('button'); logoutButton.type = 'button'; logoutButton.className = 'btn btn--ghost' + (selector === '.subnav__auth' ? ' btn--small' : ''); logoutButton.textContent = 'Выйти'; logoutButton.dataset.loggedLogout = 'true'; logoutButton.onclick = function () { request('/logout', { method: 'POST' }).then(function () { currentUser = null; window.location.href = '/'; }).catch(function (error) { alert(error.message); }); }; area.insertBefore(logoutButton, area.querySelector('#themeToggle'));
        }
      });
    }
    document.querySelectorAll('a[href="#join"]').forEach(function (link) {
      if (!currentUser) return;
      if (link.textContent.toLowerCase().includes('аккаунт')) {
        link.textContent = 'Личный кабинет';
        link.href = '/account';
      }
    });
    if (currentUser && currentUser.role !== 'user') {
      var nav = document.querySelector('#primaryNav');
      if (nav && !nav.querySelector('[data-staff-panel]')) {
        var staffLink = document.createElement('a');
        staffLink.href = '#staff'; staffLink.textContent = currentUser.role === 'admin' ? 'Панель администратора' : 'Панель модератора';
        staffLink.dataset.staffPanel = 'true'; staffLink.onclick = function (event) { event.preventDefault(); showStaffPanel(); };
        nav.appendChild(staffLink);
      }
    }
    document.querySelectorAll('a[href="#join"]').forEach(function (link) {
      link.onclick = function (event) {
        event.preventDefault();
        if (currentUser && link.textContent.toLowerCase().includes('личный кабинет')) { window.location.href = '/account'; return; }
        if (!currentUser) return authForm(link.textContent.toLowerCase().includes('аккаунт') ? 'register' : 'login');
        if (link.textContent.toLowerCase().includes('создать тему') || link.textContent.toLowerCase().includes('сообщество')) return articleForm();
        dialog.innerHTML = '<div class="backend-form"><button class="dialog-close" aria-label="Закрыть">×</button><h2>Привет, ' + safe(currentUser.username) + '!</h2><button class="btn btn--primary" data-new>Создать статью</button> <button class="btn" data-logout>Выйти</button></div>';
        dialog.showModal();
        dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
        dialog.querySelector('[data-new]').onclick = articleForm;
        dialog.querySelector('[data-logout]').onclick = function () { request('/logout', { method: 'POST' }).then(function () { currentUser = null; dialog.close(); }); };
      };
    });
    document.querySelectorAll('a').forEach(function (link) {
      if (link.textContent.toLowerCase().includes('создать тему')) link.onclick = function (event) {
        event.preventDefault();
        if (!currentUser) return authForm('login');
        articleForm();
      };
    });
  }

  function showAccount() {
    if (document.body.dataset.page === 'account') { window.location.reload(); return; }
    if (window.location.pathname === '/account') return renderAccountPage();
    request('/account').then(function (data) {
      var html = '<div class="backend-form"><button class="dialog-close" aria-label="Закрыть">×</button><h2>Личный кабинет</h2>' + (data.user.avatar_url ? '<img class="user-avatar" src="' + safe(data.user.avatar_url) + '" alt="Аватар ' + safe(data.user.username) + '">' : '') + '<p>Вы вошли как <b>' + safe(data.user.username) + '</b> · роль: ' + safe(data.user.role) + '</p><form data-avatar><label>Аватар (JPEG, PNG, WebP или GIF, до 5 МБ)<input type="file" name="image" accept="image/jpeg,image/png,image/webp,image/gif" required></label><button>Загрузить аватар</button><p data-message></p></form><button type="button" data-create>Написать статью</button><h3>Мои статьи (' + data.articles.length + ')</h3>';
      data.articles.forEach(function (article) { html += '<article class="account-item"><b>' + safe(article.title) + '</b><p>' + safe(article.body.slice(0, 120)) + '</p><button data-edit="' + article.id + '">Редактировать</button> <button data-remove="' + article.id + '">Удалить</button></article>'; });
      html += '<h3>Мои комментарии</h3>';
      data.comments.forEach(function (comment) { html += '<p>В статье «' + safe(comment.title) + '»: ' + safe(comment.body.slice(0, 120)) + '</p>'; });
      html += '<h3>Мои сообщества (' + data.communities.length + ')</h3>';
      data.communities.forEach(function (community) { html += '<p><button type="button" data-community="' + safe(community.slug) + '">' + safe(community.name) + '</button></p>'; });
      html += '<button type="button" data-logout>Выйти</button></div>';
      dialog.innerHTML = html; dialog.showModal();
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelector('[data-create]').onclick = articleForm;
      dialog.querySelector('[data-avatar]').onsubmit = function (event) { event.preventDefault(); uploadFile('/me/avatar', event.currentTarget.image.files[0]).then(showAccount).catch(function (error) { showError(event.currentTarget, error); }); };
      dialog.querySelector('[data-logout]').onclick = function () { request('/logout', { method: 'POST' }).then(function () { currentUser = null; dialog.close(); window.location.reload(); }); };
      dialog.querySelectorAll('[data-community]').forEach(function (button) { button.onclick = function () { showCommunity(button.dataset.community); }; });
      dialog.querySelectorAll('[data-edit]').forEach(function (button) { button.onclick = function () { editArticle(data.articles.find(function (a) { return String(a.id) === button.dataset.edit; })); }; });
      dialog.querySelectorAll('[data-remove]').forEach(function (button) { button.onclick = function () { if (confirm('Удалить статью?')) request('/articles/' + button.dataset.remove, { method: 'DELETE' }).then(showAccount).catch(function (error) { alert(error.message); }); }; });
    }).catch(function (error) { alert(error.message); });
  }

  function renderAccountPage() {
    document.querySelectorAll('main > section, main > .container, main > div').forEach(function (node) { node.hidden = true; });
    var host = document.createElement('main'); host.className = 'container account-page'; host.innerHTML = '<p>Загружаю кабинет…</p>'; document.body.insertBefore(host, document.querySelector('.site-footer'));
    request('/account').then(function (data) {
      var html = '<section class="panel"><h1>Личный кабинет</h1>' + (data.user.avatar_url ? '<img class="user-avatar" src="' + safe(data.user.avatar_url) + '" alt="Аватар">' : '') + '<p>Вы вошли как <b>' + safe(data.user.username) + '</b> · ' + safe(data.user.role) + '</p><button data-new>Написать статью</button> <button data-logout>Выйти</button><h2>Мои статьи</h2>';
      data.articles.forEach(function (article) { html += '<article><h3>' + safe(article.title) + '</h3><p>' + safe(article.body.slice(0, 180)) + '</p><button data-edit="' + article.id + '">Изменить</button> <button data-delete="' + article.id + '">Удалить</button></article>'; });
      html += '<h2>Мои сообщества</h2>'; data.communities.forEach(function (community) { html += '<p>' + safe(community.name) + '</p>'; });
      html += '<h2>Комментарии</h2>'; data.comments.forEach(function (comment) { html += '<p>«' + safe(comment.title) + '»: ' + safe(comment.body) + '</p>'; }); html += '</section>'; host.innerHTML = html;
      host.querySelector('[data-new]').onclick = articleForm;
      host.querySelector('[data-logout]').onclick = function () { request('/logout', { method: 'POST' }).then(function () { window.location.href = '/'; }); };
      host.querySelectorAll('[data-edit]').forEach(function (button) { button.onclick = function () { editArticle(data.articles.find(function (a) { return String(a.id) === button.dataset.edit; })); }; });
      host.querySelectorAll('[data-delete]').forEach(function (button) { button.onclick = function () { request('/articles/' + button.dataset.delete, { method: 'DELETE' }).then(renderAccountPage).catch(function (error) { alert(error.message); }); }; });
    }).catch(function () { host.innerHTML = '<section class="panel"><h1>Войдите в аккаунт</h1><button data-login>Войти</button></section>'; host.querySelector('[data-login]').onclick = function () { authForm('login'); }; });
  }

  function editArticle(article) {
    dialog.innerHTML = '<form class="backend-form"><button type="button" class="dialog-close">×</button><h2>Редактировать статью</h2><label>Заголовок<input name="title" required></label><fieldset class="category-choices"><legend>Категории</legend>' + categoryOptions(article.category.split(',')) + '</fieldset><label>Текст<textarea name="body" required rows="8"></textarea></label><p data-message></p><button class="btn btn--primary">Сохранить</button></form>';
    var form = dialog.querySelector('form'); form.title.value = article.title; form.body.value = article.body; dialog.showModal();
    dialog.querySelector('.dialog-close').onclick = function () { showAccount(); };
    form.onsubmit = function (event) { event.preventDefault(); var categories = selectedCategories(form); if (!categories.length) { showError(form, new Error('Выберите хотя бы одну категорию')); return; } request('/articles/' + article.id, { method: 'PUT', body: JSON.stringify({ title: form.title.value, category: categories.join(','), body: form.body.value }) }).then(showAccount).catch(function (error) { showError(form, error); }); };
  }

  function showStaffPanel() {
    Promise.all([request('/admin/overview'), request('/moderation/reports')]).then(function (result) {
      var data = result[0], reports = result[1];
      var html = '<div class="backend-form"><button class="dialog-close" aria-label="Закрыть">×</button><h2>' + (currentUser.role === 'admin' ? 'Панель администратора' : 'Панель модератора') + '</h2><p>Пользователей: ' + data.users + ' · Статей: ' + data.articles + ' · Комментариев: ' + data.comments + '</p><h3>Последние комментарии</h3>';
      html += '<h3>Жалобы (' + reports.length + ')</h3>';
      reports.forEach(function (report) { html += '<p>' + safe(report.reporter) + ' · ' + safe(report.target_type) + ' #' + report.target_id + ': ' + safe(report.reason) + ' <button data-resolve="' + report.id + '">Удалить материал</button> <button data-dismiss="' + report.id + '">Отклонить</button></p>'; });
      html += '<h3>Статьи</h3>';
      data.recent_articles.forEach(function (article) { html += '<p>' + safe(article.title) + ' — ' + safe(article.author) + ' <button data-remove-article="' + article.id + '">Удалить</button></p>'; });
      data.recent_comments.forEach(function (comment) {
        html += '<p><b>' + safe(comment.author) + '</b>: ' + safe(comment.body.slice(0, 180)) + ' <button type="button" data-delete-comment="' + comment.id + '">Удалить</button></p>';
      });
      if (currentUser.role === 'admin') {
        html += '<h3>Пользователи и роли</h3>';
        data.users_list.forEach(function (user) {
          html += '<p>' + safe(user.username) + ' (' + safe(user.role) + ') <select data-role-user="' + user.id + '"><option value="user">Пользователь</option><option value="moderator">Модератор</option><option value="admin">Администратор</option></select> <button type="button" data-save-role="' + user.id + '">Сохранить роль</button></p>';
        });
      }
      html += '</div>';
      dialog.innerHTML = html; dialog.showModal();
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelectorAll('[data-resolve]').forEach(function (button) { button.onclick = function () { request('/moderation/reports/' + button.dataset.resolve + '/resolve', { method: 'POST' }).then(showStaffPanel).catch(function (error) { alert(error.message); }); }; });
      dialog.querySelectorAll('[data-dismiss]').forEach(function (button) { button.onclick = function () { request('/moderation/reports/' + button.dataset.dismiss + '/dismiss', { method: 'POST' }).then(showStaffPanel).catch(function (error) { alert(error.message); }); }; });
      dialog.querySelectorAll('[data-remove-article]').forEach(function (button) { button.onclick = function () { if (confirm('Удалить статью?')) request('/moderation/articles/' + button.dataset.removeArticle, { method: 'DELETE' }).then(showStaffPanel).catch(function (error) { alert(error.message); }); }; });
      dialog.querySelectorAll('[data-role-user]').forEach(function (select) { select.value = data.users_list.find(function (user) { return String(user.id) === select.dataset.roleUser; }).role; });
      dialog.querySelectorAll('[data-delete-comment]').forEach(function (button) { button.onclick = function () { request('/moderation/comments/' + button.dataset.deleteComment, { method: 'DELETE' }).then(showStaffPanel).catch(function (error) { alert(error.message); }); }; });
      dialog.querySelectorAll('[data-save-role]').forEach(function (button) { button.onclick = function () { var select = dialog.querySelector('[data-role-user="' + button.dataset.saveRole + '"]'); request('/admin/users/' + button.dataset.saveRole + '/role', { method: 'PATCH', body: JSON.stringify({ role: select.value }) }).then(showStaffPanel).catch(function (error) { alert(error.message); }); }; });
      if (currentUser.role === 'admin') { var log = document.createElement('button'); log.textContent = 'Журнал действий'; log.onclick = function () { request('/admin/log').then(function (items) { dialog.innerHTML = '<div class="backend-form"><button class="dialog-close">×</button><h2>Журнал действий</h2>' + items.map(function (item) { return '<p>' + safe(item.created_at) + ' · ' + safe(item.staff_username || 'удалённый сотрудник') + ' · ' + safe(item.action) + ' ' + safe(item.target_type) + ' #' + item.target_id + '</p>'; }).join('') + '</div>'; dialog.showModal(); dialog.querySelector('.dialog-close').onclick = showStaffPanel; }); }; dialog.querySelector('.backend-form').appendChild(log); }
    }).catch(function (error) { alert(error.message); });
  }

  function articleForm() {
    dialog.innerHTML = '<form class="backend-form"><button type="button" class="dialog-close" aria-label="Закрыть">×</button><h2>Новая статья</h2>' +
      '<label>Заголовок<input name="title" required minlength="3" maxlength="180"></label>' +
      '<fieldset class="category-choices"><legend>Категории (можно выбрать несколько)</legend>' + categoryOptions() + '</fieldset>' +
        '<label>Текст<textarea name="body" required rows="7"></textarea></label><label>Обложка (необязательно, до 5 МБ)<input type="file" name="image" accept="image/jpeg,image/png,image/webp,image/gif"></label><p data-message role="alert"></p><button class="btn btn--primary" type="submit">Опубликовать</button></form>';
    dialog.showModal();
    var form = dialog.querySelector('form');
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
    form.onsubmit = function (event) {
      event.preventDefault();
      var categories = selectedCategories(form);
      if (!categories.length) { showError(form, new Error('Выберите хотя бы одну категорию')); return; }
      request('/articles', { method: 'POST', body: JSON.stringify({ title: form.title.value, body: form.body.value, category: categories.join(',') }) })
          .then(function (article) { return form.image.files[0] ? uploadFile('/articles/' + article.id + '/image', form.image.files[0]) : article; })
          .then(function () { dialog.close(); window.location.reload(); }).catch(function (error) { showError(form, error); });
    };
  }

  function categoryOptions(selected) {
    var options = [['games','Игры'],['software','Программы'],['hardware','Железо'],['mobile','Мобильные'],['tech','Технологии'],['cinema','Кино'],['science','Наука'],['offtop','Оффтоп']];
    return options.map(function (item) { return '<label><input type="checkbox" name="categories" value="' + item[0] + '"' + ((selected || []).includes(item[0]) ? ' checked' : '') + '> ' + item[1] + '</label>'; }).join('');
  }

  function selectedCategories(form) { return Array.prototype.map.call(form.querySelectorAll('input[name="categories"]:checked'), function (input) { return input.value; }); }

  function uploadFile(path, file) {
    var formData = new FormData(); formData.append('image', file);
    return fetch(api + path, { method: 'POST', credentials: 'include', body: formData }).then(function (response) { return response.json().catch(function () { return {}; }).then(function (data) { if (!response.ok) throw new Error(data.detail || 'Не удалось загрузить изображение'); return data; }); });
  }

  function loadArticles() {
    request('/articles').then(function (articles) {
      loadedArticles = articles;
      var list = document.querySelector('.threads');
      if (!list) return;
      var old = list.querySelectorAll('.thread');
      old.forEach(function (item) { item.remove(); });
      if (!articles.length) {
        var empty = document.createElement('li'); empty.className = 'thread';
        empty.innerHTML = '<p>Пока нет статей. Войдите и создайте первую.</p>';
        list.appendChild(empty); return;
      }
      articles.forEach(function (article) {
        var item = document.createElement('li');
        item.className = 'thread'; item.dataset.category = article.category;
        item.innerHTML = '<div class="thread__main">' + (article.image_url ? '<img class="article-cover" src="' + safe(article.image_url) + '" alt="Обложка статьи">' : '') + '<a class="thread__title" href="#article-' + article.id + '">' + safe(article.title) + '</a><p class="thread__excerpt">' + safe(article.body.slice(0, 190)) + '</p><div class="thread__meta">' + (article.avatar_url ? '<img class="user-avatar user-avatar--small" src="' + safe(article.avatar_url) + '" alt=""> ' : '') + '<a href="/profile/' + encodeURIComponent(article.author) + '" data-profile="' + safe(article.author) + '">' + safe(article.author) + '</a><span>' + article.comments + ' комментариев · ' + article.reactions + ' реакций</span><button type="button" data-open="' + article.id + '">Открыть</button></div></div>';
        list.appendChild(item);
        item.querySelector('[data-open]').onclick = function () { showArticle(article.id); };
        item.querySelector('[data-profile]').onclick = function (event) { event.preventDefault(); showProfile(article.author); };
      });
      bindArticleFilters();
      applyArticleFilters();
    }).catch(function (error) { console.warn('API пока недоступен:', error.message); });
  }

  function bindArticleFilters() {
    document.querySelectorAll('.tabs .tab, .category[data-filter]').forEach(function (control) {
      if (control.dataset.apiFilterBound) return;
      control.dataset.apiFilterBound = 'true';
      control.addEventListener('click', function (event) {
        if (control.classList.contains('category')) {
          var href = control.getAttribute('href') || '';
          if (href && href.charAt(0) !== '#') return;
          event.preventDefault();
        }
        activeCategory = control.dataset.filter || 'all';
        document.querySelectorAll('.tabs .tab').forEach(function (tab) { var on = tab.dataset.filter === activeCategory; tab.classList.toggle('is-active', on); tab.setAttribute('aria-pressed', String(on)); });
        applyArticleFilters();
        if (control.classList.contains('category')) document.querySelector('#discussions').scrollIntoView({ behavior: 'smooth' });
      });
    });
    document.querySelectorAll('#headerSearch,#heroSearch').forEach(function (input) {
      if (input.dataset.apiSearchBound) return;
      input.dataset.apiSearchBound = 'true';
      input.addEventListener('input', function () { activeQuery = input.value.trim().toLowerCase(); document.querySelectorAll('#headerSearch,#heroSearch').forEach(function (other) { if (other !== input) other.value = input.value; }); applyArticleFilters(); });
    });
  }

  function applyArticleFilters() {
    var list = document.querySelector('.threads'); if (!list) return;
    var rows = Array.prototype.slice.call(list.querySelectorAll('.thread'));
    var shown = 0;
    rows.forEach(function (row) {
      var cats = (row.dataset.category || '').split(',');
      var matchesCategory = activeCategory === 'all' || cats.includes(activeCategory);
      var matchesQuery = !activeQuery || row.textContent.toLowerCase().includes(activeQuery);
      row.hidden = !(matchesCategory && matchesQuery);
      if (!row.hidden) shown += 1;
    });
    var count = document.querySelector('#threadsCount');
    if (count) count.textContent = 'Показано: ' + shown + ' из ' + loadedArticles.length;
    var empty = document.querySelector('#threadsEmpty');
    if (empty) empty.hidden = shown > 0;
    if (!shown && loadedArticles.length) {
      var note = list.querySelector('[data-filter-empty]');
      if (!note) { note = document.createElement('li'); note.className = 'thread'; note.dataset.filterEmpty = 'true'; list.appendChild(note); }
      note.hidden = false; note.textContent = 'В этой категории пока нет статей.';
    } else { var note = list.querySelector('[data-filter-empty]'); if (note) note.hidden = true; }
  }

  function showProfile(username) {
    if (window.location.pathname.indexOf('/profile/') === 0) return renderProfilePage(decodeURIComponent(window.location.pathname.slice('/profile/'.length)));
    request('/users/' + encodeURIComponent(username)).then(function (data) {
      var html = '<div class="backend-form"><button class="dialog-close">×</button><h2>Профиль ' + safe(data.user.username) + '</h2><p>Участник с ' + safe(data.user.created_at) + '</p><h3>Публикации</h3>';
      data.articles.forEach(function (article) { html += '<p><button type="button" data-open="' + article.id + '">' + safe(article.title) + '</button> · ' + article.comments + ' комментариев</p>'; });
      html += '</div>'; dialog.innerHTML = html; dialog.showModal();
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelectorAll('[data-open]').forEach(function (button) { button.onclick = function () { showArticle(button.dataset.open); }; });
    }).catch(function (error) { alert(error.message); });
  }

  function renderProfilePage(username) {
    document.querySelectorAll('main > section, main > .container, main > div').forEach(function (node) { node.hidden = true; });
    var host = document.createElement('main'); host.className = 'container account-page'; host.innerHTML = '<section class="panel">Загружаю профиль…</section>'; document.body.insertBefore(host, document.querySelector('.site-footer'));
    request('/users/' + encodeURIComponent(username)).then(function (data) {
      var html = '<section class="panel"><a href="/">← На главную</a><h1>Профиль ' + safe(data.user.username) + '</h1>' + (data.user.avatar_url ? '<img class="user-avatar" src="' + safe(data.user.avatar_url) + '" alt="Аватар ' + safe(data.user.username) + '">' : '') + '<p>На сайте с ' + safe(data.user.created_at) + '</p><h2>Публикации</h2>';
      data.articles.forEach(function (article) { html += '<article><h3>' + safe(article.title) + '</h3><p>' + safe(article.category) + ' · ' + article.comments + ' комментариев</p></article>'; }); host.innerHTML = html + '</section><section class="panel" style="margin-top:16px"></section>';
      showIngredients(host.lastChild, data.user.username);
    }).catch(function (error) { host.innerHTML = '<section class="panel"><h1>Профиль не найден</h1><p>' + safe(error.message) + '</p><a href="/">На главную</a></section>'; });
  }

  function loadCommunities() {
    var pictures = { server: 'домашний сервер.jpe', hardware: 'железный цех.jpe', games: 'Игровая база.jpe', cinema: 'кино и сериалы.jpe', mobile: 'мобильная база.jpe', software: 'софт и код.jpe' };
    request('/communities').then(function (communities) {
      var grid = document.querySelector('.communities__grid');
      if (!grid) return;
      grid.innerHTML = '';
      communities.forEach(function (community) {
        var card = document.createElement('article'); card.className = 'community';
        var picture = pictures[community.slug];
        card.innerHTML = '<div class="community__cover cover--' + safe(community.category) + '">' + (picture ? '<img src="' + encodeURIComponent(picture).replace(/%2F/g, '/') + '" alt="" loading="lazy">' : '<span class="community__emoji">' + safe(community.emoji) + '</span>') + '<span class="community__members">' + community.members + ' участников</span></div><div class="community__body"><h3 class="community__name"><a href="#community-' + encodeURIComponent(community.slug) + '" data-community="' + safe(community.slug) + '">' + safe(community.name) + '</a></h3><p class="community__desc">' + safe(community.description) + '</p><p class="community__meta">' + community.articles + ' статей</p><button class="btn btn--ghost btn--small btn--block" type="button" data-join="' + safe(community.slug) + '" aria-pressed="' + Boolean(community.joined) + '">' + (community.joined ? 'Вы участник · выйти' : 'Вступить') + '</button></div>';
        grid.appendChild(card);
        card.querySelector('[data-community]').onclick = function (event) { event.preventDefault(); showCommunity(community.slug); };
        card.querySelector('[data-join]').onclick = function () {
          if (!currentUser) return authForm('login');
          request('/communities/' + encodeURIComponent(community.slug) + '/membership', { method: 'PUT' }).then(function () { loadCommunities(); }).catch(function (error) { alert(error.message); });
        };
      });
    }).catch(function (error) { console.warn('Не удалось загрузить сообщества:', error.message); });
  }

  function loadHomeSummary() {
    request('/home-summary').then(function (data) {
      var heroStats = document.querySelectorAll('.hero__stat strong');
      if (heroStats[0]) heroStats[0].textContent = data.stats.articles;
      if (heroStats[1]) heroStats[1].textContent = data.stats.comments;
      if (heroStats[2]) heroStats[2].textContent = data.stats.communities;
      if (heroStats[3]) heroStats[3].textContent = data.stats.users;
      var heroLabels = document.querySelectorAll('.hero__stat dt');
      if (heroLabels[0]) heroLabels[0].textContent = 'Статей';
      if (heroLabels[1]) heroLabels[1].textContent = 'Комментариев';
      if (heroLabels[2]) heroLabels[2].textContent = 'Сообществ';
      if (heroLabels[3]) heroLabels[3].textContent = 'Участников';
      var boxes = document.querySelectorAll('.stats-grid .stat-box strong');
      [data.stats.users, data.stats.articles, data.stats.comments, data.stats.communities].forEach(function (value, index) { if (boxes[index]) boxes[index].textContent = value; });
      var boxLabels = document.querySelectorAll('.stats-grid .stat-box span');
      ['участников', 'статей', 'комментариев', 'сообществ'].forEach(function (label, index) { if (boxLabels[index]) boxLabels[index].textContent = label; });
      var online = document.querySelector('.online'); if (online) online.remove();
      var categoryCounts = {};
      data.categories.forEach(function (row) { categoryCounts[row.category] = row.articles; });
      document.querySelectorAll('.category[data-filter]').forEach(function (card) {
        var label = card.querySelector('.category__count');
        if (label) label.textContent = (categoryCounts[card.dataset.filter] || 0) + ' статей';
      });
      var trending = document.querySelector('.trending');
      if (trending) {
        trending.innerHTML = '';
        if (!data.trending.length) trending.innerHTML = '<li><p>Пока нет обсуждений</p></li>';
        data.trending.forEach(function (article, index) {
          var item = document.createElement('li'); item.innerHTML = '<span class="trending__rank">' + (index + 1) + '</span><div><button class="trending__title" type="button" data-open="' + article.id + '">' + safe(article.title) + '</button><p class="trending__meta">' + article.comments + ' комментариев · ' + article.reactions + ' реакций</p></div>';
          item.querySelector('[data-open]').onclick = function () { showArticle(article.id); }; trending.appendChild(item);
        });
      }
      var authors = document.querySelector('.authors');
      if (authors) {
        authors.innerHTML = '';
        if (!data.active_users.length) authors.innerHTML = '<li>Пока нет активности участников</li>';
        data.active_users.forEach(function (user) {
          var item = document.createElement('li'); item.innerHTML = (user.avatar_url ? '<img class="user-avatar user-avatar--small" src="' + safe(user.avatar_url) + '" alt="">' : '<span class="avatar avatar--sm" aria-hidden="true">' + safe(user.username.slice(0, 1).toUpperCase()) + '</span>') + '<span class="authors__name">' + safe(user.username) + '</span><span class="authors__count">' + user.activity + '</span>';
          item.querySelector('.authors__name').onclick = function () { window.location.href = '/profile/' + encodeURIComponent(user.username); }; authors.appendChild(item);
        });
      }
    }).catch(function (error) { console.warn('Не удалось загрузить сводку:', error.message); });
  }

  function showCommunity(slug) {
    request('/communities/' + encodeURIComponent(slug)).then(function (data) {
      var c = data.community;
      var html = '<div class="backend-form"><button class="dialog-close">×</button><h2>' + safe(c.emoji) + ' ' + safe(c.name) + '</h2><p>' + safe(c.description) + '</p><p>Участников: ' + c.members + '</p><button type="button" data-membership>' + (c.joined ? 'Выйти из сообщества' : 'Вступить') + '</button><h3>Статьи сообщества</h3>';
      if (!data.articles.length) html += '<p>Пока нет статей. Создайте первую публикацию в этом разделе.</p>';
      data.articles.forEach(function (article) { html += '<p><button type="button" data-open="' + article.id + '">' + safe(article.title) + '</button> · ' + safe(article.author) + '</p>'; });
      html += '</div>'; dialog.innerHTML = html; dialog.showModal();
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelector('[data-membership]').onclick = function () {
        if (!currentUser) return authForm('login');
        request('/communities/' + encodeURIComponent(slug) + '/membership', { method: 'PUT' }).then(function () { showCommunity(slug); loadCommunities(); }).catch(function (error) { alert(error.message); });
      };
      dialog.querySelectorAll('[data-open]').forEach(function (button) { button.onclick = function () { showArticle(button.dataset.open); }; });
    }).catch(function (error) { alert(error.message); });
  }

  // Пицца участника: каждый заработанный ингредиент добавляет свой слой
  function showIngredients(host, username) {
    request('/users/' + encodeURIComponent(username) + '/ingredients').then(function (items) {
      var have = {};
      items.forEach(function (item) { have[item.key] = item.have; });
      function circle(x, y, r, color) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color + '"/>'; }
      function scatter(count, radius, shift, size, color) {
        var out = '';
        for (var i = 0; i < count; i += 1) {
          var angle = shift + i * 2 * Math.PI / count;
          out += circle(Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle)), size, color);
        }
        return out;
      }
      var art = circle(0, 0, 100, have.dough ? '#d9a15c' : 'none');
      if (have.sauce) art += circle(0, 0, 86, '#b8432f');
      if (have.cheese) art += circle(0, 0, 78, '#f2c65c');
      if (have.pepperoni) art += scatter(6, 52, 0, 11, '#98291f');
      if (have.mushroom) art += scatter(5, 30, 0.6, 9, '#e8dcc2');
      if (have.basil) art += scatter(4, 66, 0.4, 7, '#3f7d3a');
      if (have.truffle) art += scatter(7, 40, 0.2, 5, '#2e2018');
      host.innerHTML = '<h2>Пицца участника</h2><svg class="my-pizza" viewBox="-104 -104 208 208" role="img" aria-label="Пицца из заработанных ингредиентов">' + art + '</svg><ul>' + items.map(function (item) {
        return '<li><strong>' + (item.have ? '✓ ' : '') + safe(item.name) + '</strong>: ' + safe(item.how) + ' (' + item.count + ' из ' + item.need + ')</li>';
      }).join('') + '</ul>';
    }).catch(function () { host.innerHTML = '<p>Не удалось загрузить ингредиенты.</p>'; });
  }

  function showArticle(id) {
    Promise.all([request('/articles/' + id), request('/articles/' + id + '/comments')]).then(function (result) {
      var article = result[0], comments = result[1];
      var commentHtml = comments.map(function (comment) { var canMark = currentUser && currentUser.username === article.author && comment.author !== article.author;
        return '<p><b>' + safe(comment.author) + ':</b> ' + safe(comment.body) + (comment.helpful ? ' <strong>✓ Помогло автору</strong>' : '') + (canMark ? ' <button type="button" data-helpful="' + comment.id + '">' + (comment.helpful ? 'Снять отметку' : 'Помогло') + '</button>' : '') + '</p>'; }).join('');
      dialog.innerHTML = '<div class="backend-form article-view"><button class="dialog-close" aria-label="Закрыть">×</button>' + (article.image_url ? '<img class="article-cover" src="' + safe(article.image_url) + '" alt="Обложка статьи">' : '') + '<h2>' + safe(article.title) + '</h2><p>' + safe(article.body).replace(/\n/g, '<br>') + '</p><button type="button" data-report>Пожаловаться</button> <button type="button" data-react>♥ Реакция</button><h3>Комментарии</h3><div class="comment-list">' + (commentHtml || '<p>Комментариев пока нет.</p>') + '</div><form data-comment><label>Ваш комментарий<textarea name="body" required maxlength="4000"></textarea></label><p data-message role="alert"></p><button class="btn btn--primary">Отправить</button></form></div>';
      dialog.showModal();
      dialog.querySelectorAll('[data-helpful]').forEach(function (button) {
        button.onclick = function () {
          request('/comments/' + button.dataset.helpful + '/helpful', { method: 'PUT' }).then(function () { dialog.close(); showArticle(id); }).catch(function (error) { alert(error.message); });
        };
      });
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelector('[data-report]').onclick = function () { reportForm('article', id); };
      dialog.querySelector('[data-react]').onclick = function () { request('/articles/' + id + '/reaction', { method: 'PUT' }).then(function (result) { this.textContent = (result.active ? '♥ ' : '♡ ') + result.count; }.bind(this)).catch(function (error) { alert(error.message); }); };
      dialog.querySelector('[data-comment]').onsubmit = function (event) { event.preventDefault(); var form = event.currentTarget; request('/articles/' + id + '/comments', { method: 'POST', body: JSON.stringify({ body: form.body.value }) }).then(function () { showArticle(id); }).catch(function (error) { showError(form, error); }); };
    }).catch(function (error) { alert(error.message); });
  }

  function reportForm(type, id) {
    dialog.innerHTML = '<form class="backend-form"><button type="button" class="dialog-close">×</button><h2>Пожаловаться</h2><label>Причина<textarea name="reason" minlength="5" maxlength="1000" required></textarea></label><p data-message role="alert"></p><button class="btn btn--primary">Отправить жалобу</button></form>';
    dialog.showModal(); var form = dialog.querySelector('form');
    dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
    form.onsubmit = function (event) { event.preventDefault(); request('/reports', { method: 'POST', body: JSON.stringify({ target_type: type, target_id: Number(id), reason: form.reason.value }) }).then(function () { dialog.close(); alert('Жалоба отправлена'); }).catch(function (error) { showError(form, error); }); };
  }

  var style = document.createElement('style');
  style.textContent = '.my-pizza{display:block;width:220px;max-width:100%;margin:8px 0 12px}.site-dialog{width:min(620px,calc(100% - 28px));max-height:88vh;overflow:auto;border:1px solid #777;border-radius:16px;padding:0;background:#171a22;color:#f5f5f5}.site-dialog::backdrop{background:#000a}.backend-form{position:relative;padding:28px;display:grid;gap:14px}.backend-form label{display:grid;gap:6px}.backend-form input,.backend-form textarea,.backend-form select{font:inherit;padding:10px;border-radius:8px;border:1px solid #777;background:#222631;color:inherit}.dialog-close{position:absolute;right:12px;top:8px;font-size:24px;background:none;color:inherit;border:0;cursor:pointer}.backend-form [role=alert]{color:#ff9b9b;min-height:1em}.form-switch{background:none;border:0;color:#a9baff;cursor:pointer}.comment-list{max-height:180px;overflow:auto}.article-view>p{white-space:normal}.article-cover{display:block;width:100%;max-height:330px;object-fit:cover;border-radius:12px}.user-avatar{width:88px;height:88px;object-fit:cover;border-radius:50%}.user-avatar--small{width:28px;height:28px;vertical-align:middle}.backend-form .category-choices{margin:0;padding:10px 16px 14px;border:1px solid #777;border-radius:8px;min-width:0;display:grid;gap:2px}.backend-form .category-choices label{display:flex;align-items:center;gap:10px;cursor:pointer}.backend-form input[type=checkbox]{width:auto;margin:0;padding:0;border:0;background:none}';
  document.head.appendChild(style);
  request('/me').then(function (user) { currentUser = user.id ? user : null; updateAccountLinks(); }).catch(function () {});
  if (window.location.pathname === '/account' && document.body.dataset.page !== 'account') renderAccountPage();
  if (window.location.pathname.indexOf('/profile/') === 0) renderProfilePage(decodeURIComponent(window.location.pathname.slice('/profile/'.length)));
  window.PizzaTolkUI = {
    showArticle: showArticle,
    showProfile: showProfile,
    showIngredients: showIngredients,
    editArticle: editArticle,
    showCommunity: showCommunity,
    authForm: authForm,
    getCurrentUser: function () { return currentUser; }
  };
  if (document.body.dataset.page !== 'forums') {
    loadArticles();
    loadCommunities();
    loadHomeSummary();
  }
})();
