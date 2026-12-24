(function () {
  'use strict';

  var byId = function (id) { return document.getElementById(id); };
  var CATEGORY_NAMES = {
    games: 'Игры',
    software: 'Программы',
    hardware: 'Железо',
    mobile: 'Мобильные',
    tech: 'Технологии',
    cinema: 'Кино',
    science: 'Наука',
    offtop: 'Оффтоп'
  };

  var match = /^\/articles\/(\d+)\/?$/.exec(window.location.pathname);
  var articleId = match ? Number(match[1]) : null;
  var state = { article: null, comments: [], me: null, reacted: false, reactionCount: 0 };

  function request(path, options) {
    options = options || {};
    options.credentials = 'include';
    options.headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    return fetch('/api' + path, options).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) {
          var error = new Error(data.detail || 'Не удалось выполнить запрос');
          error.status = response.status;
          throw error;
        }
        return data;
      });
    });
  }

  function plural(count, one, few, many) {
    var value = Math.abs(Number(count) || 0) % 100;
    var last = value % 10;
    if (value > 10 && value < 20) return many;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
  }

  function parseDate(value) {
    if (!value) return null;
    var text = String(value);
    var iso = text.indexOf('T') === -1 ? text.replace(' ', 'T') + 'Z' : text;
    var date = new Date(iso);
    return isNaN(date.getTime()) ? null : date;
  }

  function formatDate(value, withTime) {
    var date = parseDate(value);
    if (!date) return String(value || '');
    var text = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    if (withTime !== false) text += ', ' + date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return text;
  }

  function initial(name) {
    return String(name || '?').trim().charAt(0).toUpperCase() || '?';
  }

  function avatar(className, url, name) {
    if (url) {
      var img = document.createElement('img');
      img.className = className;
      img.src = url;
      img.alt = 'Аватар ' + name;
      return img;
    }
    var span = document.createElement('span');
    span.className = className;
    span.setAttribute('aria-hidden', 'true');
    span.textContent = initial(name);
    return span;
  }

  function openLogin() {
    if (window.PizzaTolkUI && typeof window.PizzaTolkUI.authForm === 'function') window.PizzaTolkUI.authForm('login');
    else window.location.href = '/#join';
  }

  function showError(error) {
    byId('articleLoading').hidden = true;
    byId('articleLayout').hidden = true;
    byId('commentsPanel').hidden = true;
    var box = byId('articleError');
    box.hidden = false;
    var notFound = !error || error.status === 404;
    byId('articleErrorTitle').textContent = notFound ? 'Статья не найдена' : 'Не удалось загрузить статью';
    byId('articleErrorMessage').textContent = notFound
      ? 'Возможно, она была удалена или ссылка устарела.'
      : (error && error.message ? error.message : 'Попробуйте обновить страницу.');
    document.title = (notFound ? 'Статья не найдена' : 'Ошибка') + ' — ПиццаТолк';
  }

  function renderBody(text) {
    var host = byId('articleBody');
    host.textContent = '';
    var normalized = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!normalized) return;
    normalized.split(/\n{2,}/).forEach(function (block) {
      var trimmed = block.replace(/^\n+|\n+$/g, '');
      if (!trimmed) return;
      var paragraph = document.createElement('p');
      paragraph.textContent = trimmed;
      host.appendChild(paragraph);
    });
  }

  function renderArticle(article) {
    state.article = article;
    document.title = article.title + ' — ПиццаТолк';
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', String(article.body || '').slice(0, 160));
    var crumb = byId('articleCrumbTitle');
    if (crumb) crumb.textContent = article.title;

    var badges = byId('articleBadges');
    badges.textContent = '';
    String(article.category || '').split(',').filter(Boolean).forEach(function (slug) {
      var badge = document.createElement('span');
      badge.className = 'thread__badge';
      badge.dataset.category = slug;
      badge.textContent = CATEGORY_NAMES[slug] || 'Общее';
      badges.appendChild(badge);
    });

    byId('articleTitle').textContent = article.title;

    var authorLink = byId('articleAuthor');
    authorLink.href = '/profile/' + encodeURIComponent(article.author);
    authorLink.onclick = function (event) {
      if (window.PizzaTolkUI && typeof window.PizzaTolkUI.showProfile === 'function') {
        event.preventDefault();
        window.PizzaTolkUI.showProfile(article.author);
      }
    };
    var avatarHost = byId('articleAuthorAvatar');
    avatarHost.textContent = '';
    avatarHost.appendChild(avatar('article-avatar', article.avatar_url, article.author));
    byId('articleAuthorName').textContent = article.author;

    var dateEl = byId('articleDate');
    dateEl.dateTime = article.created_at || '';
    dateEl.textContent = formatDate(article.created_at);

    var cover = byId('articleCover');
    cover.textContent = '';
    if (article.image_url) {
      var img = document.createElement('img');
      img.src = article.image_url;
      img.alt = 'Обложка статьи «' + article.title + '»';
      cover.appendChild(img);
      cover.hidden = false;
    } else {
      cover.hidden = true;
    }

    renderBody(article.body);

    byId('articleLoading').hidden = true;
    byId('articleError').hidden = true;
    byId('articleLayout').hidden = false;
    byId('commentsPanel').hidden = false;
  }

  function updateStats() {
    var stats = byId('articleStats');
    if (!stats) return;
    var comments = state.comments.length;
    stats.textContent = comments + ' ' + plural(comments, 'комментарий', 'комментария', 'комментариев') +
      ' · ' + state.reactionCount + ' ' + plural(state.reactionCount, 'реакция', 'реакции', 'реакций');
  }

  function renderReaction() {
    var button = byId('articleReact');
    button.textContent = (state.reacted ? '♥ ' : '♡ ') + 'Реакция · ' + state.reactionCount;
    button.setAttribute('aria-pressed', String(state.reacted));
  }

  function renderOwnerActions() {
    var host = byId('articleOwner');
    var article = state.article;
    var me = state.me;
    var canEdit = Boolean(article && me && (me.id === article.author_id || me.role === 'admin' || me.role === 'moderator'));
    host.hidden = !canEdit;
    host.textContent = '';
    if (!canEdit) return;

    var edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn btn--ghost btn--small';
    edit.textContent = 'Редактировать';
    edit.onclick = function () {
      if (window.PizzaTolkUI && typeof window.PizzaTolkUI.editArticle === 'function') window.PizzaTolkUI.editArticle(article);
    };

    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn--ghost btn--small';
    remove.textContent = 'Удалить';
    remove.onclick = function () {
      if (!window.confirm('Удалить статью «' + article.title + '»?')) return;
      request('/articles/' + article.id, { method: 'DELETE' })
        .then(function () { window.location.href = '/articles'; })
        .catch(function (error) { alert(error.message); });
    };

    host.appendChild(edit);
    host.appendChild(remove);
  }

  function renderCommentForm() {
    byId('commentForm').hidden = !state.me;
    byId('commentsLogin').hidden = Boolean(state.me);
  }

  function renderComments() {
    var list = byId('commentsList');
    list.textContent = '';
    var count = state.comments.length;
    byId('commentsCount').textContent = count ? '(' + count + ')' : '';
    byId('commentsEmpty').hidden = count > 0;

    state.comments.forEach(function (comment) {
      var item = document.createElement('article');
      item.className = 'comment';
      item.appendChild(avatar('comment-avatar', comment.avatar_url, comment.author));

      var content = document.createElement('div');
      content.className = 'comment__content';

      var head = document.createElement('div');
      head.className = 'comment__head';
      var author = document.createElement('a');
      author.className = 'comment__author';
      author.href = '/profile/' + encodeURIComponent(comment.author);
      author.textContent = comment.author;
      author.onclick = function (event) {
        if (window.PizzaTolkUI && typeof window.PizzaTolkUI.showProfile === 'function') {
          event.preventDefault();
          window.PizzaTolkUI.showProfile(comment.author);
        }
      };
      var time = document.createElement('time');
      time.className = 'comment__time';
      time.dateTime = comment.created_at || '';
      time.textContent = formatDate(comment.created_at);
      head.appendChild(author);
      head.appendChild(time);

      var body = document.createElement('p');
      body.className = 'comment__body';
      body.textContent = comment.body;

      content.appendChild(head);
      content.appendChild(body);
      item.appendChild(content);
      list.appendChild(item);
    });
  }

  function loadComments() {
    return request('/articles/' + articleId + '/comments').then(function (comments) {
      state.comments = comments;
      renderComments();
      updateStats();
    });
  }

  function loadRelated() {
    var list = byId('articleRelated');
    if (!list) return;
    request('/articles?limit=12').then(function (articles) {
      var current = state.article;
      var currentCategories = String(current.category || '').split(',');
      var others = articles.filter(function (item) { return item.id !== current.id; });
      others.sort(function (a, b) {
        var aMatch = String(a.category || '').split(',').some(function (slug) { return currentCategories.indexOf(slug) !== -1; });
        var bMatch = String(b.category || '').split(',').some(function (slug) { return currentCategories.indexOf(slug) !== -1; });
        return Number(bMatch) - Number(aMatch);
      });
      others = others.slice(0, 4);
      list.textContent = '';
      if (!others.length) {
        var empty = document.createElement('li');
        empty.className = 'article-related__empty';
        empty.textContent = 'Пока других статей нет.';
        list.appendChild(empty);
        return;
      }
      others.forEach(function (article) {
        var item = document.createElement('li');
        var link = document.createElement('a');
        link.href = '/articles/' + article.id;
        link.textContent = article.title;
        var meta = document.createElement('small');
        meta.textContent = article.author + ' · ' + formatDate(article.created_at, false);
        item.appendChild(link);
        item.appendChild(meta);
        list.appendChild(item);
      });
    }).catch(function () { /* блок «Ещё статьи» не критичен */ });
  }

  byId('articleReact').addEventListener('click', function () {
    request('/articles/' + articleId + '/reaction', { method: 'PUT' }).then(function (result) {
      state.reacted = Boolean(result.active);
      state.reactionCount = Number(result.count) || 0;
      renderReaction();
      updateStats();
    }).catch(function (error) {
      if (error.status === 401) return openLogin();
      alert(error.message);
    });
  });

  byId('articleReport').addEventListener('click', function () {
    if (!state.me) return openLogin();
    if (window.PizzaTolkUI && typeof window.PizzaTolkUI.reportForm === 'function') {
      window.PizzaTolkUI.reportForm('article', articleId);
    }
  });

  byId('commentsLoginBtn').addEventListener('click', openLogin);

  byId('commentForm').addEventListener('submit', function (event) {
    event.preventDefault();
    var textarea = byId('commentBody');
    var errorEl = byId('commentError');
    errorEl.textContent = '';
    var text = textarea.value.trim();
    if (!text) {
      errorEl.textContent = 'Напишите комментарий.';
      return;
    }
    request('/articles/' + articleId + '/comments', { method: 'POST', body: JSON.stringify({ body: text }) })
      .then(function () {
        textarea.value = '';
        return loadComments();
      })
      .catch(function (error) {
        if (error.status === 401) {
          state.me = null;
          renderCommentForm();
          errorEl.textContent = 'Сначала войдите в аккаунт.';
          return;
        }
        errorEl.textContent = error.message;
      });
  });

  document.addEventListener('tolk:auth', function (event) {
    state.me = event.detail || null;
    renderCommentForm();
    renderOwnerActions();
  });

  if (!articleId) {
    showError({ status: 404 });
    return;
  }

  Promise.all([
    request('/articles/' + articleId),
    request('/articles/' + articleId + '/comments'),
    request('/articles/' + articleId + '/reaction'),
    request('/me').catch(function () { return { id: null }; })
  ]).then(function (result) {
    var article = result[0];
    state.comments = result[1];
    state.reacted = Boolean(result[2].active);
    state.reactionCount = Number(result[2].count) || 0;
    var user = result[3];
    state.me = user && user.id ? user : null;

    renderArticle(article);
    renderReaction();
    renderOwnerActions();
    renderCommentForm();
    renderComments();
    updateStats();
    loadRelated();
  }).catch(function (error) {
    showError(error);
  });
})();
