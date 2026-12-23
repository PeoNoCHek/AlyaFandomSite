// Pencil Kit — «цветные карандаши на бумаге A4».
// Подключение: <script src="PSc.js" defer></script> + <body class="pencil">.
// Генерирует SVG-фильтры и переменные темы; визуалка живёт в PSt.css.
// API: Pencil.refresh(root?) — раздать варианты края новым элементам
// (например, после динамической вставки контента).

(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var EDGE_VARIANTS = 4; // сколько вариантов «дрожащего» края сделать
  var EDGE_SELECTOR = '.p-panel, .p-btn, .p-chip, .p-card, .p-img--sketch, .pencil button';

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function makeEl(name, attrs) {
    var el = document.createElementNS(SVG_NS, name);
    for (var key in attrs) el.setAttribute(key, attrs[key]);
    return el;
  }

  // Невидимый <svg> с фильтрами: зерно бумаги + дрожание краёв
  function injectFilters() {
    if (document.getElementById('pencil-grain')) return; // уже внедрены

    var svg = makeEl('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
    svg.style.position = 'absolute';
    var defs = makeEl('defs', {});

    // Зерно бумаги: feTurbulence рисует шум сам, содержимое элемента не нужно
    var grain = makeEl('filter', { id: 'pencil-grain', x: '0', y: '0', width: '100%', height: '100%' });
    grain.appendChild(makeEl('feTurbulence', {
      type: 'fractalNoise',
      baseFrequency: '0.85',
      numOctaves: '2',
      seed: Math.floor(rand(1, 1000)),
      result: 'noise'
    }));
    grain.appendChild(makeEl('feColorMatrix', {
      in: 'noise',
      type: 'matrix',
      values: '0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.12 0'
    }));
    defs.appendChild(grain);

    // Дрожащий карандашный край: несколько вариантов с разными seed,
    // чтобы одинаковые элементы не выглядели копипастой
    for (var i = 0; i < EDGE_VARIANTS; i++) {
      var edge = makeEl('filter', { id: 'pencil-edge-' + i });
      edge.appendChild(makeEl('feTurbulence', {
        type: 'fractalNoise',
        baseFrequency: rand(0.02, 0.04).toFixed(3),
        numOctaves: '3',
        seed: Math.floor(rand(1, 1000)),
        result: 'noise'
      }));
      edge.appendChild(makeEl('feDisplacementMap', {
        in: 'SourceGraphic',
        in2: 'noise',
        scale: rand(0.8, 1.6).toFixed(1),
        xChannelSelector: 'R',
        yChannelSelector: 'G'
      }));
      defs.appendChild(edge);
    }

    svg.appendChild(defs);
    document.body.appendChild(svg);
  }

  // Раздаём элементам разные варианты края через CSS-переменную --p-edge
  function scatterEdges(root) {
    var items = (root || document).querySelectorAll(EDGE_SELECTOR);
    Array.prototype.forEach.call(items, function (el, i) {
      el.style.setProperty('--p-edge', 'url(#pencil-edge-' + (i % EDGE_VARIANTS) + ')');
    });
  }

  // Параметры темы — CSS читает их через var()
  function setVars() {
    var root = document.documentElement.style;
    root.setProperty('--p-grain', '0.25');
    root.setProperty('--p-sketch-blur', '1.5px');
  }

  function init() {
    injectFilters();
    setVars();
    scatterEdges();
  }

  window.Pencil = { init: init, refresh: scatterEdges };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();