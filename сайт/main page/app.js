(function () {
  'use strict';

  var root = document.documentElement;
  var $ = function (sel, scope) { return (scope || document).querySelector(sel); };
  var $$ = function (sel, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(sel));
  };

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

  /* ---------- Фильтры обсуждений ---------- */
  var threads = $$('.thread');
  var tabs = $$('.tabs .tab');
  var categoryCards = $$('.category[data-filter]');
  var headerSearch = $('#headerSearch');
  var heroSearch = $('#heroSearch');
  var countEl = $('#threadsCount');
  var emptyEl = $('#threadsEmpty');
  var loadMoreBtn = $('#loadMore');
  var resetBtn = $('#resetFilters');

  var state = { category: 'all', query: '', extrasShown: false };

  function normalize(value) {
    return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  }

  function threadSearchText(thread) {
    var title = thread.querySelector('.thread__title');
    var excerpt = thread.querySelector('.thread__excerpt');
    var tags = thread.querySelector('.thread__tags');
    return normalize(
      (title ? title.textContent : '') + ' ' +
      (excerpt ? excerpt.textContent : '') + ' ' +
      (tags ? tags.textContent : '')
    );
  }

  var threadData = threads.map(function (thread) {
    return {
      el: thread,
      category: thread.dataset.category,
      isExtra: thread.classList.contains('thread--extra'),
      text: threadSearchText(thread),
    };
  });

  function applyFilters() {
    if (!threadData.length) return;

    var query = normalize(state.query);
    var collapseExtras = !state.extrasShown && state.category === 'all' && !query;
    var visible = 0;
    var hiddenExtras = 0;

    threadData.forEach(function (item) {
      var matches = (state.category === 'all' || item.category === state.category) &&
        (!query || item.text.includes(query));

      if (matches && item.isExtra && collapseExtras) {
        hiddenExtras += 1;
        item.el.hidden = true;
        return;
      }
      item.el.hidden = !matches;
      if (matches) visible += 1;
    });

    if (countEl) countEl.textContent = 'Показано: ' + visible + ' из ' + threadData.length;
    if (emptyEl) emptyEl.hidden = visible > 0;
    if (loadMoreBtn) {
      loadMoreBtn.hidden = hiddenExtras === 0;
      loadMoreBtn.textContent = 'Показать ещё ' + hiddenExtras;
    }
  }

  function updateTabs() {
    tabs.forEach(function (tab) {
      var active = tab.dataset.filter === state.category;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', String(active));
    });
  }

  function setCategory(category) {
    state.category = category;
    updateTabs();
    applyFilters();
  }

  function setQuery(value, source) {
    state.query = value;
    if (value.trim() && state.category !== 'all') {
      state.category = 'all';
      updateTabs();
    }
    if (headerSearch && headerSearch !== source) headerSearch.value = value;
    if (heroSearch && heroSearch !== source) heroSearch.value = value;
    applyFilters();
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
    var href = card.getAttribute('href') || '';
    if (href && href.charAt(0) !== '#') return;
    card.addEventListener('click', function () {
      setCategory(card.dataset.filter || 'all');
    });
  });

  $$('.chip[data-tag]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      setQuery(chip.dataset.tag || '', null);
    });
  });

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', function () {
      state.extrasShown = true;
      applyFilters();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      state.query = '';
      if (headerSearch) headerSearch.value = '';
      if (heroSearch) heroSearch.value = '';
      setCategory('all');
    });
  }

  /* ---------- Вступление в сообщества ---------- */
  $$('[data-join]').forEach(function (button) {
    button.addEventListener('click', function () {
      var joined = button.classList.toggle('is-joined');
      button.textContent = joined ? 'Вы участник' : 'Вступить';
      button.setAttribute('aria-pressed', String(joined));
    });
  });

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

  applyFilters();
})();
