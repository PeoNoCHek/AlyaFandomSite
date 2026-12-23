/* Небольшое соединение главной страницы с FastAPI. */
(function () {
  'use strict';
  var api = '/api';
  var currentUser = null;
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
    dialog.innerHTML = '<form method="dialog" class="backend-form"><button class="dialog-close" aria-label="Закрыть">×</button>' +
      '<h2>' + (register ? 'Создать аккаунт' : 'Войти') + '</h2>' +
      '<label>Имя пользователя<input name="username" required minlength="3" maxlength="32" autocomplete="username"></label>' +
      '<label>Пароль<input name="password" type="password" required minlength="8" autocomplete="' + (register ? 'new-password' : 'current-password') + '"></label>' +
      '<p data-message role="alert"></p><button class="btn btn--primary" type="submit">' + (register ? 'Зарегистрироваться' : 'Войти') + '</button>' +
      '<button class="form-switch" type="button" data-switch>' + (register ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Создать') + '</button></form>';
    dialog.showModal();
    var form = dialog.querySelector('form');
    dialog.querySelector('[data-switch]').onclick = function () { authForm(register ? 'login' : 'register'); };
    form.onsubmit = function (event) {
      event.preventDefault();
      request(register ? '/register' : '/login', { method: 'POST', body: JSON.stringify({ username: form.username.value, password: form.password.value }) })
        .then(function (user) { currentUser = user; dialog.close(); updateAccountLinks(); })
        .catch(function (error) { showError(form, error); });
    };
  }

  function updateAccountLinks() {
    document.querySelectorAll('a[href="#join"]').forEach(function (link) {
      if (!currentUser) return;
      if (link.textContent.toLowerCase().includes('аккаунт')) {
        link.textContent = 'Личный кабинет';
        link.onclick = function (event) { event.preventDefault(); showAccount(); };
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
    request('/account').then(function (data) {
      var html = '<div class="backend-form"><button class="dialog-close" aria-label="Закрыть">×</button><h2>Личный кабинет</h2><p>Вы вошли как <b>' + safe(data.user.username) + '</b> · роль: ' + safe(data.user.role) + '</p><button type="button" data-create>Написать статью</button><h3>Мои статьи (' + data.articles.length + ')</h3>';
      data.articles.forEach(function (article) { html += '<article class="account-item"><b>' + safe(article.title) + '</b><p>' + safe(article.body.slice(0, 120)) + '</p><button data-edit="' + article.id + '">Редактировать</button> <button data-remove="' + article.id + '">Удалить</button></article>'; });
      html += '<h3>Мои комментарии</h3>';
      data.comments.forEach(function (comment) { html += '<p>В статье «' + safe(comment.title) + '»: ' + safe(comment.body.slice(0, 120)) + '</p>'; });
      html += '<h3>Мои сообщества (' + data.communities.length + ')</h3>';
      data.communities.forEach(function (community) { html += '<p><button type="button" data-community="' + safe(community.slug) + '">' + safe(community.name) + '</button></p>'; });
      html += '<button type="button" data-logout>Выйти</button></div>';
      dialog.innerHTML = html; dialog.showModal();
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelector('[data-create]').onclick = articleForm;
      dialog.querySelector('[data-logout]').onclick = function () { request('/logout', { method: 'POST' }).then(function () { currentUser = null; dialog.close(); window.location.reload(); }); };
      dialog.querySelectorAll('[data-community]').forEach(function (button) { button.onclick = function () { showCommunity(button.dataset.community); }; });
      dialog.querySelectorAll('[data-edit]').forEach(function (button) { button.onclick = function () { editArticle(data.articles.find(function (a) { return String(a.id) === button.dataset.edit; })); }; });
      dialog.querySelectorAll('[data-remove]').forEach(function (button) { button.onclick = function () { if (confirm('Удалить статью?')) request('/articles/' + button.dataset.remove, { method: 'DELETE' }).then(showAccount).catch(function (error) { alert(error.message); }); }; });
    }).catch(function (error) { alert(error.message); });
  }

  function editArticle(article) {
    dialog.innerHTML = '<form class="backend-form"><button type="button" class="dialog-close">×</button><h2>Редактировать статью</h2><label>Заголовок<input name="title" required></label><label>Раздел<input name="category" required></label><label>Текст<textarea name="body" required rows="8"></textarea></label><p data-message></p><button class="btn btn--primary">Сохранить</button></form>';
    var form = dialog.querySelector('form'); form.title.value = article.title; form.category.value = article.category; form.body.value = article.body; dialog.showModal();
    dialog.querySelector('.dialog-close').onclick = function () { showAccount(); };
    form.onsubmit = function (event) { event.preventDefault(); request('/articles/' + article.id, { method: 'PUT', body: JSON.stringify({ title: form.title.value, category: form.category.value, body: form.body.value }) }).then(showAccount).catch(function (error) { showError(form, error); }); };
  }

  function showStaffPanel() {
    request('/admin/overview').then(function (data) {
      var html = '<div class="backend-form"><button class="dialog-close" aria-label="Закрыть">×</button><h2>' + (currentUser.role === 'admin' ? 'Панель администратора' : 'Панель модератора') + '</h2><p>Пользователей: ' + data.users + ' · Статей: ' + data.articles + ' · Комментариев: ' + data.comments + '</p><h3>Последние комментарии</h3>';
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
      dialog.querySelectorAll('[data-role-user]').forEach(function (select) { select.value = data.users_list.find(function (user) { return String(user.id) === select.dataset.roleUser; }).role; });
      dialog.querySelectorAll('[data-delete-comment]').forEach(function (button) { button.onclick = function () { request('/moderation/comments/' + button.dataset.deleteComment, { method: 'DELETE' }).then(showStaffPanel).catch(function (error) { alert(error.message); }); }; });
      dialog.querySelectorAll('[data-save-role]').forEach(function (button) { button.onclick = function () { var select = dialog.querySelector('[data-role-user="' + button.dataset.saveRole + '"]'); request('/admin/users/' + button.dataset.saveRole + '/role', { method: 'PATCH', body: JSON.stringify({ role: select.value }) }).then(showStaffPanel).catch(function (error) { alert(error.message); }); }; });
    }).catch(function (error) { alert(error.message); });
  }

  function articleForm() {
    dialog.innerHTML = '<form method="dialog" class="backend-form"><button class="dialog-close" aria-label="Закрыть">×</button><h2>Новая статья</h2>' +
      '<label>Заголовок<input name="title" required minlength="3" maxlength="180"></label>' +
      '<label>Раздел<select name="category"><option value="games">Игры</option><option value="software">Программы</option><option value="hardware">Железо</option><option value="mobile">Мобильные</option><option value="tech">Технологии</option><option value="cinema">Кино</option><option value="science">Наука</option><option value="offtop">Оффтоп</option></select></label>' +
      '<label>Текст<textarea name="body" required rows="7"></textarea></label><p data-message role="alert"></p><button class="btn btn--primary" type="submit">Опубликовать</button></form>';
    dialog.showModal();
    var form = dialog.querySelector('form');
    form.onsubmit = function (event) {
      event.preventDefault();
      request('/articles', { method: 'POST', body: JSON.stringify({ title: form.title.value, body: form.body.value, category: form.category.value }) })
        .then(function () { dialog.close(); window.location.reload(); }).catch(function (error) { showError(form, error); });
    };
  }

  function loadArticles() {
    request('/articles').then(function (articles) {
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
        item.innerHTML = '<div class="thread__main"><a class="thread__title" href="#article-' + article.id + '">' + safe(article.title) + '</a><p class="thread__excerpt">' + safe(article.body.slice(0, 190)) + '</p><div class="thread__meta"><a href="/profile/' + encodeURIComponent(article.author) + '" data-profile="' + safe(article.author) + '">' + safe(article.author) + '</a><span>' + article.comments + ' комментариев · ' + article.reactions + ' реакций</span><button type="button" data-open="' + article.id + '">Открыть</button></div></div>';
        list.appendChild(item);
        item.querySelector('[data-open]').onclick = function () { showArticle(article.id); };
        item.querySelector('[data-profile]').onclick = function (event) { event.preventDefault(); showProfile(article.author); };
      });
    }).catch(function (error) { console.warn('API пока недоступен:', error.message); });
  }

  function showProfile(username) {
    request('/users/' + encodeURIComponent(username)).then(function (data) {
      var html = '<div class="backend-form"><button class="dialog-close">×</button><h2>Профиль ' + safe(data.user.username) + '</h2><p>Участник с ' + safe(data.user.created_at) + '</p><h3>Публикации</h3>';
      data.articles.forEach(function (article) { html += '<p><button type="button" data-open="' + article.id + '">' + safe(article.title) + '</button> · ' + article.comments + ' комментариев</p>'; });
      html += '</div>'; dialog.innerHTML = html; dialog.showModal();
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelectorAll('[data-open]').forEach(function (button) { button.onclick = function () { showArticle(button.dataset.open); }; });
    }).catch(function (error) { alert(error.message); });
  }

  function loadCommunities() {
    request('/communities').then(function (communities) {
      var grid = document.querySelector('.communities__grid');
      if (!grid) return;
      grid.innerHTML = '';
      communities.forEach(function (community) {
        var card = document.createElement('article'); card.className = 'community';
        card.innerHTML = '<div class="community__cover cover--' + safe(community.category) + '"><span class="community__emoji">' + safe(community.emoji) + '</span><span class="community__members">' + community.members + ' участников</span></div><div class="community__body"><h3 class="community__name"><a href="#community-' + encodeURIComponent(community.slug) + '" data-community="' + safe(community.slug) + '">' + safe(community.name) + '</a></h3><p class="community__desc">' + safe(community.description) + '</p><p class="community__meta">' + community.articles + ' статей</p><button class="btn btn--ghost btn--small btn--block" type="button" data-join="' + safe(community.slug) + '" aria-pressed="' + Boolean(community.joined) + '">' + (community.joined ? 'Вы участник · выйти' : 'Вступить') + '</button></div>';
        grid.appendChild(card);
        card.querySelector('[data-community]').onclick = function (event) { event.preventDefault(); showCommunity(community.slug); };
        card.querySelector('[data-join]').onclick = function () {
          if (!currentUser) return authForm('login');
          request('/communities/' + encodeURIComponent(community.slug) + '/membership', { method: 'PUT' }).then(function () { loadCommunities(); }).catch(function (error) { alert(error.message); });
        };
      });
    }).catch(function (error) { console.warn('Не удалось загрузить сообщества:', error.message); });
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

  function showArticle(id) {
    Promise.all([request('/articles/' + id), request('/articles/' + id + '/comments')]).then(function (result) {
      var article = result[0], comments = result[1];
      var commentHtml = comments.map(function (comment) { return '<p><b>' + safe(comment.author) + ':</b> ' + safe(comment.body) + '</p>'; }).join('');
      dialog.innerHTML = '<div class="backend-form article-view"><button class="dialog-close" aria-label="Закрыть">×</button><h2>' + safe(article.title) + '</h2><p>' + safe(article.body).replace(/\n/g, '<br>') + '</p><button type="button" data-react>♥ Реакция</button><h3>Комментарии</h3><div class="comment-list">' + (commentHtml || '<p>Комментариев пока нет.</p>') + '</div><form data-comment><label>Ваш комментарий<textarea name="body" required maxlength="4000"></textarea></label><p data-message role="alert"></p><button class="btn btn--primary">Отправить</button></form></div>';
      dialog.showModal();
      dialog.querySelector('.dialog-close').onclick = function () { dialog.close(); };
      dialog.querySelector('[data-react]').onclick = function () { request('/articles/' + id + '/reaction', { method: 'PUT' }).then(function (result) { this.textContent = (result.active ? '♥ ' : '♡ ') + result.count; }.bind(this)).catch(function (error) { alert(error.message); }); };
      dialog.querySelector('[data-comment]').onsubmit = function (event) { event.preventDefault(); var form = event.currentTarget; request('/articles/' + id + '/comments', { method: 'POST', body: JSON.stringify({ body: form.body.value }) }).then(function () { showArticle(id); }).catch(function (error) { showError(form, error); }); };
    }).catch(function (error) { alert(error.message); });
  }

  var style = document.createElement('style');
  style.textContent = '.site-dialog{width:min(620px,calc(100% - 28px));max-height:88vh;overflow:auto;border:1px solid #777;border-radius:16px;padding:0;background:#171a22;color:#f5f5f5}.site-dialog::backdrop{background:#000a}.backend-form{position:relative;padding:28px;display:grid;gap:14px}.backend-form label{display:grid;gap:6px}.backend-form input,.backend-form textarea,.backend-form select{font:inherit;padding:10px;border-radius:8px;border:1px solid #777;background:#222631;color:inherit}.dialog-close{position:absolute;right:12px;top:8px;font-size:24px;background:none;color:inherit;border:0;cursor:pointer}.backend-form [role=alert]{color:#ff9b9b;min-height:1em}.form-switch{background:none;border:0;color:#a9baff;cursor:pointer}.comment-list{max-height:180px;overflow:auto}.article-view>p{white-space:normal}';
  document.head.appendChild(style);
  request('/me').then(function (user) { currentUser = user.id ? user : null; updateAccountLinks(); }).catch(function () {});
  loadArticles();
  loadCommunities();
})();
