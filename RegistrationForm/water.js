(() => {
  const WATER_CONFIG = {
    colors: [
      [255, 255, 255],
      [130, 205, 255],
      [10, 50, 190],
    ],
    cellSize: 30,
    blur: 60,
    speed: 0.03,
    bands: 48,
    baseSpeed: 0.25,
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const canvas = document.createElement('canvas');
  canvas.id = 'waterBg';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);

  const ctx = canvas.getContext('2d');

  let noiseSource = null;
  let baseCanvas = null;
  let basePad = 0;
  let animationId = null;

  function noiseColor(t) {
    const stops = WATER_CONFIG.colors;
    const scaled = t * (stops.length - 1);
    const i = Math.min(Math.floor(scaled), stops.length - 2);
    const f = scaled - i;
    const [r1, g1, b1] = stops[i];
    const [r2, g2, b2] = stops[i + 1];
    return [
      Math.round(r1 + (r2 - r1) * f),
      Math.round(g1 + (g2 - g1) * f),
      Math.round(b1 + (b2 - b1) * f),
    ];
  }

  function generateNoise() {
    const cellSize = WATER_CONFIG.cellSize;
    const cols = Math.ceil(canvas.width / cellSize);
    const rows = Math.ceil(canvas.height / cellSize);

    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const offCtx = off.getContext('2d');
    const img = offCtx.createImageData(cols, rows);

    const seed = Math.random() * 1000;

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const n = Math.sin(x * 127.1 + y * 311.7 + seed) * 43758.5453123;
        const t = n - Math.floor(n);
        const [r, g, b] = noiseColor(t);
        const idx = (y * cols + x) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 255;
      }
    }

    offCtx.putImageData(img, 0, 0);
    noiseSource = off;
  }

  // Растянутая копия шума с запасом по краям, чтобы волны не открывали пустоту
  function buildBase() {
    const radius = WATER_CONFIG.blur;
    const pad = Math.round(Math.max(canvas.width, canvas.height) * 0.08 + radius * 2);

    const b = document.createElement('canvas');
    b.width = canvas.width + pad * 2;
    b.height = canvas.height + pad * 2;

    const bctx = b.getContext('2d');
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    bctx.filter = radius > 0 ? `blur(${radius}px)` : 'none';
    bctx.drawImage(noiseSource, 0, 0, b.width, b.height);
    bctx.filter = 'none';

    baseCanvas = b;
    basePad = pad;
  }

  function drawFrame(time) {
    const w = canvas.width;
    const h = canvas.height;
    const speed = WATER_CONFIG.speed;
    const t = time * speed * WATER_CONFIG.baseSpeed;

    const maxShift = Math.max(1, Math.floor(basePad * 0.8));
    const amp = Math.min(maxShift, Math.max(2, Math.min(w, h) * 0.02));

    const driftX = Math.sin(t * 0.25) * maxShift * 0.8;
    const driftY = Math.cos(t * 0.19) * maxShift * 0.8;

    const bands = WATER_CONFIG.bands;
    const bandH = h / bands;

    for (let i = 0; i < bands; i++) {
      const phase = (i / bands) * Math.PI * 2;
      const dx = driftX + Math.sin(t * 1.6 + phase * 3) * amp;
      const dy = driftY + Math.cos(t * 1.1 + phase * 2) * amp * 0.6;

      const sx = Math.round(basePad + dx);
      const sy = Math.round(basePad + dy + i * bandH);
      const y = Math.floor(i * bandH);
      const sh = Math.min(Math.ceil(bandH) + 1, h - y);

      ctx.drawImage(baseCanvas, sx, sy, w, sh, 0, y, w, sh);
    }
  }

  function drawStatic() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      baseCanvas,
      basePad, basePad, canvas.width, canvas.height,
      0, 0, canvas.width, canvas.height
    );
  }

  function loop(time) {
    drawFrame(time);
    animationId = requestAnimationFrame(loop);
  }

  function start() {
    if (reducedMotion) {
      drawStatic();
      return;
    }
    if (animationId === null) animationId = requestAnimationFrame(loop);
  }

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    generateNoise();
    buildBase();
    if (animationId === null) drawStatic();
  }

  resize();
  start();

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 150);
  });
})();
