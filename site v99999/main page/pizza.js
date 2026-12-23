(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };
  var eaten = [], key = '', data;
  var timerId = null, noteTimer = null, clockOffset = 0, loading = false, lastAuto = 0;

  function add(parent, tag, text) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function shape(parent, tag, attrs) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach(function (name) { el.setAttribute(name, attrs[name]); });
    parent.appendChild(el);
    return el;
  }
  function point(radius, turn) {
    var angle = turn * Math.PI / 4 - Math.PI / 2;
    return (radius * Math.cos(angle)).toFixed(1) + ' ' + (radius * Math.sin(angle)).toFixed(1);
  }

  function open(slice) {
    if (slice.kind === 'empty') return;
    if (slice.kind === 'article') window.PizzaTolkUI.showArticle(slice.id);
    if (slice.kind === 'community') window.PizzaTolkUI.showCommunity(slice.id);
    if (slice.kind === 'poll') byId('poll').scrollIntoView({ behavior: 'smooth' });
    if (eaten.indexOf(slice.key) === -1) eaten.push(slice.key);
    try { localStorage.setItem(key, JSON.stringify(eaten)); } catch (e) { /* хранилище недоступно */ }
    draw();
  }

  function draw() {
    var pie = byId('pie'), list = byId('slices');
    pie.textContent = '';
    list.textContent = '';
    data.slices.forEach(function (slice, i) {
      var done = eaten.indexOf(slice.key) !== -1;
      var piece = shape(pie, 'g', { 'class': done ? 'slice is-eaten' : 'slice', tabindex: 0, role: 'button', 'aria-label': slice.label });
      var edge = 'M0 0 L' + point(100, i) + ' A100 100 0 0 1 ' + point(100, i + 1) + ' Z';
      shape(piece, 'path', { d: edge, 'class': 'slice__base' });
      [[72, 0.35], [48, 0.68], [78, 0.72]].forEach(function (spot) {
        var xy = point(spot[0], i + spot[1]).split(' ');
        shape(piece, 'circle', { cx: xy[0], cy: xy[1], r: 7, 'class': 'slice__topping' });
      });
      var at = point(28, i + 0.5).split(' ');
      shape(piece, 'text', { x: at[0], y: at[1] }).textContent = done ? '✓' : i + 1;
      piece.addEventListener('click', function () { open(slice); });
      piece.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(slice); }
      });

      var button = add(add(list, 'li'), 'button');
      button.type = 'button';
      add(button, 'small', slice.label + (done ? ', съедено' : ''));
      add(button, 'strong', slice.name);
      add(button, 'span', slice.note);
      button.addEventListener('click', function () { open(slice); });
    });
    byId('eaten').textContent = eaten.length === 8 ? 'Пицца съедена. Новая будет завтра.' : 'Съедено кусочков: ' + eaten.length + ' из 8';
  }

  function drawPoll() {
    var box = byId('options'), poll = data.poll;
    var total = poll.votes.reduce(function (a, b) { return a + b; }, 0);
    box.textContent = '';
    poll.options.forEach(function (name, i) {
      var share = poll.mine === null || !total ? '' : ': ' + Math.round(poll.votes[i] / total * 100) + '%';
      var button = add(box, 'button', name + share);
      button.type = 'button';
      button.className = poll.mine === i ? 'btn btn--primary' : 'btn btn--ghost';
      button.addEventListener('click', function () { vote(i); });
    });
  }

  function vote(choice) {
    fetch('/api/pizza/vote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice: choice }) })
      .then(function (response) {
        if (response.status === 401) return window.PizzaTolkUI.authForm('login');
        if (!response.ok) throw new Error();
        return response.json().then(function (poll) {
          data.poll = poll;
          byId('pollNote').textContent = 'Голос учтён.';
          drawPoll();
        });
      }).catch(function () { byId('pollNote').textContent = 'Не удалось проголосовать. Попробуйте ещё раз.'; });
  }

  function note(text) {
    var box = byId('pizzaNote');
    box.textContent = text || '';
    if (noteTimer) clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(function () { box.textContent = ''; }, 4000);
  }

  function formatRemaining(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var parts = [Math.floor(total / 3600), Math.floor(total % 3600 / 60), total % 60];
    return parts.map(function (part) { return part < 10 ? '0' + part : String(part); }).join(':');
  }

  function tick() {
    if (!data) return;
    var remaining = data.next_refresh * 1000 - (Date.now() + clockOffset);
    if (remaining > 0) {
      byId('timerLabel').textContent = 'До новой пиццы:';
      byId('timer').textContent = formatRemaining(remaining);
      return;
    }
    byId('timerLabel').textContent = 'Новая пицца';
    byId('timer').textContent = 'готовится…';
    if (!loading && Date.now() - lastAuto > 15000) {
      lastAuto = Date.now();
      load(false);
    }
  }

  function setBusy(busy) {
    var button = byId('refreshPizza');
    button.disabled = busy;
    button.classList.toggle('is-loading', busy);
  }

  function selectionKey(day) {
    var parts = data.slices.map(function (slice) {
      return slice.kind + '-' + (slice.id === null || slice.id === undefined ? slice.key : slice.id);
    });
    return 'tolk:pizza:' + day + ':' + parts.join('.');
  }

  function clearDayEaten(day) {
    try {
      var base = 'tolk:pizza:' + day;
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var name = localStorage.key(i);
        if (name === base || name.indexOf(base + ':') === 0) localStorage.removeItem(name);
      }
    } catch (e) { /* хранилище недоступно */ }
  }

  function load(manual) {
    if (loading) return;
    loading = true;
    setBusy(true);
    var request = manual
      ? fetch('/api/pizza/refresh', { method: 'POST' })
      : fetch('/api/pizza');
    request.then(function (response) {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(function (result) {
      var previousDay = data ? data.day : '';
      data = result;
      if (typeof data.server_time === 'number') clockOffset = data.server_time * 1000 - Date.now();
      var newDay = previousDay && previousDay !== data.day;
      if (manual || newDay) clearDayEaten(data.day);
      key = selectionKey(data.day);
      try { eaten = JSON.parse(localStorage.getItem(key)) || []; } catch (e) { eaten = []; }
      if (!Array.isArray(eaten)) eaten = [];
      byId('question').textContent = data.slices[7].name;
      byId('poll').hidden = false;
      byId('pollNote').textContent = '';
      draw();
      drawPoll();
      tick();
      if (timerId) clearInterval(timerId);
      timerId = setInterval(tick, 1000);
      if (newDay) note('Новая пицца готова!');
      else if (manual) note('Пицца обновлена — новая подборка.');
    }).catch(function () {
      if (!data) byId('eaten').textContent = 'Не удалось приготовить пиццу. Обновите страницу.';
      else note('Не удалось обновить пиццу. Попробуйте ещё раз.');
    }).then(function () {
      loading = false;
      setBusy(false);
    });
  }

  byId('refreshPizza').addEventListener('click', function () { load(true); });
  load(false);
})();
