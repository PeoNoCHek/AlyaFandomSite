(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };
  var status = byId('status');

  function request(path, options) {
    return fetch('/api' + path, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (response.ok) return data;
        var error = new Error(typeof data.detail === 'string' ? data.detail : 'Проверьте введённые данные');
        error.status = response.status;
        throw error;
      });
    });
  }
  function show(error) { status.textContent = error.message; }

  function add(parent, tag, text) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function button(parent, text, action) {
    var el = add(parent, 'button', text);
    el.type = 'button';
    el.className = 'btn btn--ghost btn--small';
    el.addEventListener('click', action);
  }
  function fill(id, items, empty, render) {
    var list = byId(id);
    list.textContent = '';
    if (!items.length) add(list, 'li', empty);
    items.forEach(function (item) { render(add(list, 'li'), item); });
  }
  function open(id) { window.PizzaTolkUI.showArticle(id); }

  function load() {
    request('/account').then(function (data) {
      byId('cabinet').hidden = false;
      byId('name').textContent = data.user.username;
      byId('summary').textContent = 'Статей: ' + data.articles.length + ', сообществ: ' + data.communities.length;
      var avatar = byId('avatar');
      avatar.textContent = '';
      avatar.textContent = data.user.avatar_url ? '' : data.user.username.charAt(0).toUpperCase();
      if (data.user.avatar_url) {
        var image = add(avatar, 'img');
        image.src = data.user.avatar_url;
        image.alt = 'Аватар ' + data.user.username;
      }

      fill('myArticles', data.articles, 'Вы пока не написали ни одной статьи.', function (li, article) {
        add(li, 'strong', article.title);
        button(li, 'Открыть', function () { open(article.id); });
        button(li, 'Изменить', function () { window.PizzaTolkUI.editArticle(article); });
        button(li, 'Удалить', function () {
          if (!window.confirm('Удалить статью «' + article.title + '»?')) return;
          fetch('/api/articles/' + article.id, { method: 'DELETE' }).then(load).catch(show);
        });
      });
      fill('myComments', data.comments, 'Комментариев пока нет.', function (li, comment) {
        add(li, 'span', '«' + comment.title + '»: ' + comment.body);
        button(li, 'К статье', function () { open(comment.article_id); });
      });
      fill('myCommunities', data.communities, 'Вы пока не вступили ни в одно сообщество.', function (li, community) {
        add(li, 'span', community.name);
        button(li, 'Открыть', function () { window.PizzaTolkUI.showCommunity(community.slug); });
      });
    }).catch(function (error) {
      if (error.status === 401) byId('guest').hidden = false; else show(error);
    });
  }

  byId('avatarInput').addEventListener('change', function (event) {
    if (!event.target.files[0]) return;
    var body = new FormData();
    body.append('image', event.target.files[0]);
    request('/me/avatar', { method: 'POST', body: body }).then(load).catch(show);
  });

  byId('passwordForm').addEventListener('submit', function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    request('/me/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ old_password: form.old_password.value, new_password: form.new_password.value })
    }).then(function () { form.reset(); status.textContent = 'Пароль изменён.'; }).catch(show);
  });

  load();
})();
