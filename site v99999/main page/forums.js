(function () {
  'use strict';

  var root = document.documentElement;
  var $ = function (sel, scope) { return (scope || document).querySelector(sel); };
  var $$ = function (sel, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(sel));
  };

  var CATEGORY_NAMES = {
    games: 'Игры',
    software: 'Программы',
    hardware: 'Железо',
    mobile: 'Мобильные',
    tech: 'Технологии',
    cinema: 'Кино и ТВ',
    science: 'Наука',
    offtop: 'Оффтоп'
  };
  var PAGE_SIZE = 10;

  /* ---------- Тема ---------- */
  var THEME_KEY = 'tolk:theme';
  var themeToggle = $('#themeToggle');
  var themeColor = $('#themeColor');

  function applyTheme(theme) {
    var light = theme === 'light';
    root.dataset.theme = theme;
    if (themeToggle) {
      themeToggle.setAttribute('aria-pressed', String(light));
      themeToggle.setAttribute('aria-label', light ? 'Включить тёмную тему' : 'Включить светлую тему');
    }
    if (themeColor) themeColor.setAttribute('content', light ? '#f6f7fb' : '#0b0d12');
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* хранилище недоступно */ }
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      applyTheme(root.dataset.theme === 'light' ? 'dark' : 'light');
    });
  }
  applyTheme(root.dataset.theme === 'light' ? 'light' : 'dark');

  /* ---------- Мобильное меню ---------- */
  var navToggle = $('#navToggle');
  var nav = $('#primaryNav');

  if (navToggle && nav) {
    navToggle.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a') && window.matchMedia('(max-width: 900px)').matches) {
        document.body.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------- Тень шапки при скролле ---------- */
  var header = $('.site-header');
  function onScroll() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 6);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Появление блоков ---------- */
  var revealEls = $$('.reveal');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

    revealEls.forEach(function (el) { observer.observe(el); });
  }

  /* ---------- Год в подвале ---------- */
  var yearEl = $('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- Данные форума ---------- */
  var listEl = $('#forumsList');
  var countEl = $('#threadsCount');
  var emptyEl = $('#threadsEmpty');
  var loadMoreBtn = $('#loadMore');
  var resetBtn = $('#resetFilters');
  var tabs = $$('.tabs .tab');
  var categoryCards = $$('.category[data-filter]');
  var sectionLinks = $$('#forumSections a[data-filter]');
  var headerSearch = $('#headerSearch');
  var heroSearch = $('#heroSearch');
  var sortSelect = $('#forumSort');
  var hintEl = $('#forumHint');

  var state = {
    category: 'all',
    query: '',
    sort: 'new',
    shown: PAGE_SIZE,
    articles: [],
    loading: true,
    usingFallback: false,
    apiLoaded: false
  };

  function safe(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function normalize(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  }

  function formatNumber(value) {
    var number = Number(value || 0);
    return isNaN(number) ? '0' : number.toLocaleString('ru-RU');
  }

  function plural(value, one, few, many) {
    var mod100 = Math.abs(Number(value) || 0) % 100;
    var mod10 = mod100 % 10;
    if (mod100 > 10 && mod100 < 20) return many;
    if (mod10 === 1) return one;
    if (mod10 >= 2 && mod10 <= 4) return few;
    return many;
  }

  function parseDate(value) {
    if (!value) return null;
    var text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(text) && !/([zZ]|[+-]\d{2}:?\d{2})$/.test(text)) {
      text = text.replace(' ', 'T') + 'Z';
    }
    var date = new Date(text);
    return isNaN(date.getTime()) ? null : date;
  }

  function formatRelative(value) {
    var date = parseDate(value);
    if (!date) return '';
    var diff = Math.max(0, Date.now() - date.getTime());
    var minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'только что';
    if (minutes < 60) return minutes + ' мин назад';
    var hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' ч назад';
    var days = Math.floor(hours / 24);
    if (days < 7) return days + ' дн назад';
    return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function articleCategories(article) {
    return String(article.category || '').split(',').map(function (part) {
      return part.trim();
    }).filter(function (part) {
      return part && part !== 'all';
    });
  }

  function readFallbackArticles() {
    if (!listEl) return [];
    return $$('.thread', listEl).map(function (item) {
      var title = item.querySelector('.thread__title');
      var excerpt = item.querySelector('.thread__excerpt');
      return {
        id: item.dataset.openId ? Number(item.dataset.openId) : null,
        title: title ? title.textContent.trim() : '',
        body: excerpt ? excerpt.textContent.trim() : '',
        category: item.dataset.category || 'offtop',
        author: item.dataset.author || '',
        avatar_url: null,
        comments: Number(item.dataset.comments || 0),
        reactions: Number(item.dataset.reactions || 0),
        created_at: item.dataset.created || ''
      };
    });
  }

  var fallbackArticles = readFallbackArticles();
  state.articles = fallbackArticles;
  state.usingFallback = fallbackArticles.length > 0;

  function readUrlState() {
    var params = new URLSearchParams(window.location.search);
    var category = params.get('category') || 'all';
    if (category !== 'all' && !CATEGORY_NAMES[category]) category = 'all';
    var sort = params.get('sort') || 'new';
    if (['new', 'discussed', 'popular'].indexOf(sort) === -1) sort = 'new';
    state.category = category;
    state.query = params.get('q') || '';
    state.sort = sort;
    state.shown = PAGE_SIZE;
    if (headerSearch) headerSearch.value = state.query;
    if (heroSearch) heroSearch.value = state.query;
    if (sortSelect) sortSelect.value = state.sort;
  }

  function syncUrl() {
    var params = new URLSearchParams();
    if (state.category !== 'all') params.set('category', state.category);
    if (state.query.trim()) params.set('q', state.query.trim());
    if (state.sort !== 'new') params.set('sort', state.sort);
    var query = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
  }

  function filteredArticles() {
    var query = normalize(state.query);
    return state.articles.filter(function (article) {
      var categories = articleCategories(article);
      var matchesCategory = state.category === 'all' || categories.indexOf(state.category) !== -1;
      var haystack = normalize(
        (article.title || '') + ' ' + (article.body || '') + ' ' + (article.author || '')
      );
      var matchesQuery = !query || haystack.indexOf(query) !== -1;
      return matchesCategory && matchesQuery;
    }).sort(function (a, b) {
      if (state.sort === 'discussed') {
        return (Number(b.comments) - Number(a.comments)) || (Number(b.reactions) - Number(a.reactions)) || (Number(b.id) - Number(a.id));
      }
      if (state.sort === 'popular') {
        return (Number(b.reactions) - Number(a.reactions)) || (Number(b.comments) - Number(a.comments)) || (Number(b.id) - Number(a.id));
      }
      var dateA = parseDate(a.created_at);
      var dateB = parseDate(b.created_at);
      if (dateA && dateB) return (dateB.getTime() - dateA.getTime()) || (Number(b.id) - Number(a.id));
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }

  function threadHtml(article) {
    var categories = articleCategories(article);
    var badges = (categories.length ? categories : ['offtop']).map(function (slug) {
      return '<span class="thread__badge" data-category="' + safe(slug) + '">' +
        safe(CATEGORY_NAMES[slug] || 'Общее') + '</span>';
    }).join('');

    var initial = String(article.author || '?').trim().charAt(0).toUpperCase() || '?';
    var avatar = article.avatar_url
      ? '<img class="avatar avatar--img" src="' + safe(article.avatar_url) + '" alt="" aria-hidden="true">'
      : '<span class="avatar avatar--v' + ((Number(article.id) || 0) % 6 + 1) + '" aria-hidden="true">' + safe(initial) + '</span>';

    var title = article.id
      ? '<button class="thread__title" type="button" data-open="' + safe(article.id) + '">' + safe(article.title) + '</button>'
      : '<span class="thread__title">' + safe(article.title) + '</span>';

    var excerpt = article.body
      ? '<p class="thread__excerpt">' + safe(String(article.body).slice(0, 190)) + '</p>'
      : '';

    var author = article.author
      ? '<span class="thread__author">Автор: <a href="/profile/' + encodeURIComponent(article.author) +
        '" data-profile="' + safe(article.author) + '">' + safe(article.author) + '</a></span>'
      : '';

    var time = article.created_at
      ? '<time class="thread__time" datetime="' + safe(article.created_at) + '">' + safe(formatRelative(article.created_at)) + '</time>'
      : '';

    return '<li class="thread" data-category="' + safe(categories.join(',')) + '" data-id="' + safe(article.id || '') + '">' +
      avatar +
      '<div class="thread__body">' +
        '<div class="thread__top">' + badges + '</div>' +
        title + excerpt +
        (author ? '<div class="thread__meta">' + author + '</div>' : '') +
      '</div>' +
      '<div class="thread__stats">' +
        '<span class="thread__stat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2 .8-6A8.5 8.5 0 1 1 21 11.5Z"/></svg>' + safe(formatNumber(article.comments)) + '</span>' +
        '<span class="thread__stat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-4.4-9.3-8.4C.9 9.4 2.6 5.5 6.2 5.5c2 0 3.4 1 4.3 2.4.9-1.4 2.3-2.4 4.3-2.4 3.6 0 5.3 3.9 3.5 7.1C19 16.6 12 21 12 21Z"/></svg>' + safe(formatNumber(article.reactions)) + '</span>' +
        time +
      '</div>' +
    '</li>';
  }

  function updateCategoryHighlights() {
    tabs.forEach(function (tab) {
      var active = tab.dataset.filter === state.category;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    });
    categoryCards.forEach(function (card) {
      card.classList.toggle('is-active', card.dataset.filter === state.category);
    });
    sectionLinks.forEach(function (link) {
      var active = link.dataset.filter === state.category;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    if (sortSelect) sortSelect.value = state.sort;
  }

  function renderHint(total) {
    if (!hintEl) return;
    if (state.loading) {
      hintEl.textContent = 'Загружаю темы с сервера…';
    } else if (state.query.trim()) {
      hintEl.textContent = 'Поиск: «' + state.query.trim() + '» · найдено тем: ' + formatNumber(total) + '.';
    } else if (state.category !== 'all') {
      hintEl.textContent = 'Раздел «' + (CATEGORY_NAMES[state.category] || state.category) + '» · тем: ' + formatNumber(total) + '.';
    } else if (state.usingFallback && !state.apiLoaded) {
      hintEl.textContent = 'Сервер недоступен — показаны демонстрационные темы.';
    } else {
      hintEl.textContent = 'Все темы форума из базы сайта.';
    }
  }

  function bindThreadEvents() {
    if (!listEl) return;
    $$('[data-open]', listEl).forEach(function (button) {
      button.onclick = function () { openArticle(button.dataset.open); };
    });
    $$('[data-profile]', listEl).forEach(function (link) {
      link.onclick = function (event) {
        event.preventDefault();
        openProfile(link.dataset.profile);
      };
    });
  }

  function render() {
    if (!listEl) return;
    var filtered = filteredArticles();
    var total = filtered.length;
    var visible = filtered.slice(0, state.shown);

    listEl.innerHTML = visible.map(threadHtml).join('');

    if (countEl) {
      countEl.textContent = 'Показано тем: ' + formatNumber(visible.length) + ' из ' + formatNumber(total) +
        (total !== state.articles.length ? ' (всего на форуме: ' + formatNumber(state.articles.length) + ')' : '');
    }

    if (emptyEl) {
      emptyEl.hidden = total > 0;
      var emptyTitle = $('.threads__empty-title', emptyEl);
      var emptyText = $('.threads__empty-text', emptyEl);
      if (total === 0) {
        if (emptyTitle) emptyTitle.textContent = state.articles.length ? 'Ничего не нашлось' : 'Пока нет тем';
        if (emptyText) {
          emptyText.textContent = state.articles.length
            ? 'Попробуйте изменить запрос или сбросить фильтр раздела.'
            : 'Станьте первым, кто начнёт обсуждение в этом разделе.';
        }
      }
    }

    if (loadMoreBtn) {
      var remaining = total - visible.length;
      loadMoreBtn.hidden = remaining <= 0;
      loadMoreBtn.textContent = 'Показать ещё ' + formatNumber(remaining);
    }

    updateCategoryHighlights();
    bindThreadEvents();
    renderHint(total);
  }

  function setCategory(category) {
    state.category = category && CATEGORY_NAMES[category] ? category : 'all';
    state.shown = PAGE_SIZE;
    syncUrl();
    render();
  }

  function setQuery(value, source) {
    state.query = value || '';
    state.shown = PAGE_SIZE;
    if (headerSearch && headerSearch !== source) headerSearch.value = state.query;
    if (heroSearch && heroSearch !== source) heroSearch.value = state.query;
    syncUrl();
    render();
  }

  function setSort(value) {
    state.sort = ['new', 'discussed', 'popular'].indexOf(value) === -1 ? 'new' : value;
    state.shown = PAGE_SIZE;
    syncUrl();
    render();
  }

  if (headerSearch) {
    headerSearch.addEventListener('input', function (event) { setQuery(event.target.value, headerSearch); });
  }
  if (heroSearch) {
    heroSearch.addEventListener('input', function (event) { setQuery(event.target.value, heroSearch); });
  }

  $$('form[data-search-form]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var input = form.querySelector('input[type="search"]');
      if (input) setQuery(input.value, input);
      var target = $('#discussions');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { setCategory(tab.dataset.filter); });
  });

  categoryCards.forEach(function (card) {
    card.addEventListener('click', function (event) {
      event.preventDefault();
      setCategory(card.dataset.filter || 'all');
      var target = $('#discussions');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  sectionLinks.forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault();
      setCategory(link.dataset.filter || 'all');
      var target = $('#discussions');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  if (sortSelect) {
    sortSelect.addEventListener('change', function (event) { setSort(event.target.value); });
  }

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', function () {
      state.shown += PAGE_SIZE;
      render();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      state.category = 'all';
      state.query = '';
      state.sort = 'new';
      state.shown = PAGE_SIZE;
      if (headerSearch) headerSearch.value = '';
      if (heroSearch) heroSearch.value = '';
      if (sortSelect) sortSelect.value = 'new';
      syncUrl();
      render();
    });
  }

  window.addEventListener('popstate', function () {
    readUrlState();
    render();
  });

  /* ---------- Открытие статьи и профиля ---------- */
  function openArticle(id) {
    if (!id) return;
    if (window.PizzaTolkUI && typeof window.PizzaTolkUI.showArticle === 'function') {
      window.PizzaTolkUI.showArticle(id);
    }
  }

  function openProfile(username) {
    if (!username) return;
    if (window.PizzaTolkUI && typeof window.PizzaTolkUI.showProfile === 'function') {
      window.PizzaTolkUI.showProfile(username);
    } else {
      window.location.href = '/profile/' + encodeURIComponent(username);
    }
  }

  /* ---------- Горячая клавиша поиска ---------- */
  document.addEventListener('keydown', function (event) {
    var active = document.activeElement;
    var typing = active && (active.matches('input, textarea, select') || active.isContentEditable);
    if (event.key === '/' && !typing && headerSearch && headerSearch.offsetParent !== null) {
      event.preventDefault();
      headerSearch.focus();
      headerSearch.select();
    }
  });

  /* ---------- Загрузка с API ---------- */
  function fetchJson(path) {
    return fetch(path, {
      credentials: 'include',
      headers: { 'Accept': 'application/json' }
    }).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    });
  }

  function setText(selector, text) {
    var el = $(selector);
    if (el) el.textContent = text;
  }

  function renderSummary(data) {
    var stats = data.stats || {};
    setText('#statArticles', formatNumber(stats.articles));
    setText('#statComments', formatNumber(stats.comments));
    setText('#statCommunities', formatNumber(stats.communities));
    setText('#statUsers', formatNumber(stats.users));
    setText('#statArticlesSide', formatNumber(stats.articles));
    setText('#statCommentsSide', formatNumber(stats.comments));
    setText('#statCommunitiesSide', formatNumber(stats.communities));
    setText('#statUsersSide', formatNumber(stats.users));

    (data.categories || []).forEach(function (row) {
      var count = Number(row.articles || 0);
      var card = $('.category[data-filter="' + row.category + '"] .category__count');
      if (card) card.textContent = formatNumber(count) + ' ' + plural(count, 'тема', 'темы', 'тем');
      var side = $('.forum-sections__count[data-count="' + row.category + '"]');
      if (side) side.textContent = formatNumber(count);
    });

    var trending = $('#forumTrending');
    if (trending) {
      trending.innerHTML = '';
      if (!data.trending || !data.trending.length) {
        trending.innerHTML = '<li><p>Пока нет обсуждений</p></li>';
      } else {
        data.trending.forEach(function (article, index) {
          var item = document.createElement('li');
          item.innerHTML = '<span class="trending__rank" aria-hidden="true">' + (index + 1) + '</span>' +
            '<div><button class="trending__title" type="button">' + safe(article.title) + '</button>' +
            '<p class="trending__meta">' + safe(formatNumber(article.comments)) + ' ' +
            safe(plural(article.comments, 'комментарий', 'комментария', 'комментариев')) + ' · ' +
            safe(formatNumber(article.reactions)) + ' ' +
            safe(plural(article.reactions, 'реакция', 'реакции', 'реакций')) + '</p></div>';
          var button = item.querySelector('button');
          if (button) button.onclick = function () { openArticle(article.id); };
          trending.appendChild(item);
        });
      }
    }

    var authors = $('#forumAuthors');
    if (authors) {
      authors.innerHTML = '';
      if (!data.active_users || !data.active_users.length) {
        authors.innerHTML = '<li>Пока нет активности участников</li>';
      } else {
        data.active_users.forEach(function (user) {
          var item = document.createElement('li');
          item.innerHTML = (user.avatar_url
            ? '<img class="user-avatar user-avatar--small" src="' + safe(user.avatar_url) + '" alt="">'
            : '<span class="avatar avatar--sm" aria-hidden="true">' + safe(String(user.username || '?').slice(0, 1).toUpperCase()) + '</span>') +
            '<span><span class="authors__name">' + safe(user.username) + '</span>' +
            '<span class="authors__role">Активность участника</span></span>' +
            '<span class="authors__count">' + safe(formatNumber(user.activity)) + '</span>';
          var name = item.querySelector('.authors__name');
          if (name) {
            name.style.cursor = 'pointer';
            name.onclick = function () { openProfile(user.username); };
          }
          authors.appendChild(item);
        });
      }
    }
  }

  function loadForums() {
    fetchJson('/api/articles?limit=100').then(function (articles) {
      if (!Array.isArray(articles)) throw new Error('Некорректный ответ сервера');
      state.articles = articles;
      state.loading = false;
      state.usingFallback = false;
      state.apiLoaded = true;
      render();
    }).catch(function (error) {
      console.warn('Не удалось загрузить темы форума:', error.message);
      state.loading = false;
      state.usingFallback = true;
      state.articles = fallbackArticles;
      render();
    });

    fetchJson('/api/home-summary').then(function (data) {
      renderSummary(data || {});
    }).catch(function (error) {
      console.warn('Не удалось загрузить сводку форума:', error.message);
    });
  }

  readUrlState();
  render();
  loadForums();
})();
