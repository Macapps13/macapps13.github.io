// Paint: a 1-bit drawing app. The picture is a 400x260 bit array, drawn with
// the theme's ink and paper, so it flips with dark mode. Shapes and fills use
// 8x8 patterns. Saved to localStorage; Save downloads a PNG.
(() => {
  'use strict';
  const B = window.BenOS;
  if (!B) return;
  const $ = B.$, $$ = B.$$;
  const win = $('#win-paint'), cv = $('#paint-canvas'), ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, KEY = 'benos-paint';
  let bits = new Uint8Array(W * H), preview = null, undo = [], tool = 'pencil', pat = 0, size = 2;

  // Each pattern is 8 rows of 8 bits.
  const PATTERNS = [
    [255, 255, 255, 255, 255, 255, 255, 255],
    [170, 85, 170, 85, 170, 85, 170, 85],
    [136, 34, 136, 34, 136, 34, 136, 34],
    [128, 0, 8, 0, 128, 0, 8, 0],
    [1, 2, 4, 8, 16, 32, 64, 128],
    [255, 128, 128, 128, 255, 8, 8, 8],
    [255, 0, 0, 0, 255, 0, 0, 0],
    [24, 60, 126, 255, 126, 60, 24, 0],
  ];
  const patOn = (x, y, p = pat) => (PATTERNS[p][y & 7] >> (7 - (x & 7))) & 1;

  const TOOLS = [
    ['pencil', 'Pencil', 'P'], ['eraser', 'Eraser', 'E'], ['line', 'Line', 'L'], ['spray', 'Spray', 'S'],
    ['rect', 'Rectangle', 'R'], ['frect', 'Filled rectangle', 'F'], ['oval', 'Oval', 'O'], ['bucket', 'Fill', 'B'],
  ];
  const ACTIONS = [['undo', 'Undo'], ['clear', 'Clear'], ['save', 'Save PNG'], ['size', 'Brush size']];

  // ---------- Palette ----------
  let ink = [17, 17, 17], paper = [255, 255, 255];
  const rgb = c => { const m = c.trim().match(/^#([0-9a-f]{6})$/i); if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; } const r = c.match(/\d+/g); return r ? r.slice(0, 3).map(Number) : [0, 0, 0]; };
  function readPalette() { const cs = getComputedStyle(document.documentElement); ink = rgb(cs.getPropertyValue('--ink')); paper = rgb(cs.getPropertyValue('--paper')); }

  // ---------- Rendering ----------
  const img = ctx.createImageData(W, H);
  function render() {
    const d = img.data;
    for (let i = 0; i < W * H; i++) {
      const on = preview ? preview[i] : bits[i], c = on ? ink : paper, o = i * 4;
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------- Primitives ----------
  function plot(buf, x, y, v) { if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = v; }
  function stamp(buf, x, y, v, s = size) {
    const r = Math.floor(s / 2);
    for (let dy = -r; dy < s - r; dy++) for (let dx = -r; dx < s - r; dx++) plot(buf, x + dx, y + dy, v);
  }
  function line(buf, x0, y0, x1, y1, fn) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      fn(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function rect(buf, x0, y0, x1, y1, filled) {
    const [l, r] = [Math.min(x0, x1), Math.max(x0, x1)], [t, b] = [Math.min(y0, y1), Math.max(y0, y1)];
    if (filled) { for (let y = t; y <= b; y++) for (let x = l; x <= r; x++) if (patOn(x, y)) plot(buf, x, y, 1); }
    line(buf, l, t, r, t, (x, y) => stamp(buf, x, y, 1)); line(buf, r, t, r, b, (x, y) => stamp(buf, x, y, 1));
    line(buf, r, b, l, b, (x, y) => stamp(buf, x, y, 1)); line(buf, l, b, l, t, (x, y) => stamp(buf, x, y, 1));
  }
  function oval(buf, x0, y0, x1, y1) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
    const steps = Math.max(24, Math.ceil((rx + ry) * 2));
    let px = null, py = null;
    for (let i = 0; i <= steps; i++) {
      const a = i / steps * Math.PI * 2, x = Math.round(cx + rx * Math.cos(a)), y = Math.round(cy + ry * Math.sin(a));
      if (px != null) line(buf, px, py, x, y, (u, v) => stamp(buf, u, v, 1));
      px = x; py = y;
    }
  }
  function fill(x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const target = bits[y * W + x], seen = new Uint8Array(W * H), stack = [[x, y]];
    while (stack.length) {
      const [sx, sy] = stack.pop();
      let lx = sx;
      while (lx > 0 && bits[sy * W + lx - 1] === target && !seen[sy * W + lx - 1]) lx--;
      let up = false, down = false;
      for (let cx = lx; cx < W && bits[sy * W + cx] === target && !seen[sy * W + cx]; cx++) {
        seen[sy * W + cx] = 1;
        if (sy > 0) { const u = bits[(sy - 1) * W + cx] === target && !seen[(sy - 1) * W + cx]; if (u && !up) stack.push([cx, sy - 1]); up = u; }
        if (sy < H - 1) { const dn = bits[(sy + 1) * W + cx] === target && !seen[(sy + 1) * W + cx]; if (dn && !down) stack.push([cx, sy + 1]); down = dn; }
      }
    }
    for (let i = 0; i < W * H; i++) if (seen[i]) bits[i] = target ? 0 : patOn(i % W, (i / W) | 0);
  }

  // ---------- Input ----------
  let drawing = false, sx = 0, sy = 0, lx = 0, ly = 0, sprayT = 0;
  const pos = e => { const r = cv.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) / r.width * W), Math.floor((e.clientY - r.top) / r.height * H)]; };
  const pushUndo = () => { undo.push(bits.slice()); if (undo.length > 30) undo.shift(); };
  function spray(x, y) { for (let n = 0; n < 14; n++) { const a = Math.random() * Math.PI * 2, r = Math.random() * (6 + size * 3); plot(bits, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1); } }
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    const [x, y] = pos(e); pushUndo(); drawing = true; sx = lx = x; sy = ly = y;
    if (tool === 'bucket') { fill(x, y); drawing = false; changed(); return; }
    if (tool === 'pencil' || tool === 'eraser') stamp(bits, x, y, tool === 'pencil' ? 1 : 0, tool === 'eraser' ? size * 3 : size);
    if (tool === 'spray') { spray(x, y); sprayT = setInterval(() => { spray(lx, ly); render(); }, 30); }
    render();
  });
  cv.addEventListener('pointermove', e => {
    const [x, y] = pos(e);
    $('#paint-status').textContent = `${toolName()} · ${Math.max(0, Math.min(W - 1, x))}, ${Math.max(0, Math.min(H - 1, y))}`;
    if (!drawing) return;
    if (tool === 'pencil' || tool === 'eraser') line(bits, lx, ly, x, y, (u, v) => stamp(bits, u, v, tool === 'pencil' ? 1 : 0, tool === 'eraser' ? size * 3 : size));
    else if (['line', 'rect', 'frect', 'oval'].includes(tool)) {
      preview = bits.slice();
      if (tool === 'line') line(preview, sx, sy, x, y, (u, v) => stamp(preview, u, v, 1));
      else if (tool === 'oval') oval(preview, sx, sy, x, y);
      else rect(preview, sx, sy, x, y, tool === 'frect');
    }
    lx = x; ly = y; render();
  });
  const end = () => {
    if (!drawing) return;
    drawing = false; clearInterval(sprayT);
    if (preview) { bits = preview; preview = null; }
    changed();
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);

  function changed() {
    render(); save();
    B.emit('paint:draw');
  }
  function save() {
    try {
      const packed = new Uint8Array(Math.ceil(W * H / 8));
      for (let i = 0; i < W * H; i++) if (bits[i]) packed[i >> 3] |= 128 >> (i & 7);
      let s = ''; packed.forEach(b => { s += String.fromCharCode(b); });
      localStorage.setItem(KEY, btoa(s));
    } catch (e) {}
  }
  function load() {
    try {
      const s = localStorage.getItem(KEY); if (!s) return false;
      const bin = atob(s);
      for (let i = 0; i < W * H; i++) bits[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
      return true;
    } catch (e) { return false; }
  }
  // A small starter picture so the canvas isn't blank the first time.
  function starter() {
    pat = 1; rect(bits, 20, 20, 150, 110, true); pat = 0;
    const old = size; size = 3; oval(bits, 190, 40, 290, 140); size = old;
    oval(bits, 300, 120, 380, 230); pat = 4; fill(340, 175); pat = 0;
    line(bits, 30, 230, 270, 170, (u, v) => stamp(bits, u, v, 1, 2));
  }

  // ---------- Toolbar ----------
  const toolsEl = $('#paint-tools');
  const toolName = () => (TOOLS.find(t => t[0] === tool) || [0, ''])[1] + (['pencil', 'eraser', 'line', 'rect', 'frect', 'oval', 'spray'].includes(tool) ? ` · size ${size}` : '');
  TOOLS.forEach(([id, name, key]) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.tool = id; b.title = `${name} (${key})`; b.setAttribute('aria-label', name);
    b.innerHTML = B.bitmapSVG(B.BITMAPS[id] || B.BITMAPS.doc); b.addEventListener('click', () => setTool(id)); toolsEl.append(b);
  });
  const sep = document.createElement('span'); sep.className = 'sep'; toolsEl.append(sep);
  ACTIONS.forEach(([id, name]) => {
    const b = document.createElement('button'); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.dataset.act = id;
    b.innerHTML = id === 'size' ? String(size) : B.bitmapSVG(B.BITMAPS[id] || B.BITMAPS.doc);
    b.addEventListener('click', () => act(id, b)); toolsEl.append(b);
  });
  function setTool(id) { tool = id; $$('[data-tool]', toolsEl).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === id))); $('#paint-status').textContent = toolName(); }
  function act(id, btn) {
    if (id === 'undo') { if (undo.length) { bits = undo.pop(); render(); save(); } }
    if (id === 'clear') { pushUndo(); bits = new Uint8Array(W * H); render(); save(); }
    if (id === 'size') { size = size === 1 ? 2 : size === 2 ? 4 : size === 4 ? 6 : 1; btn.textContent = String(size); $('#paint-status').textContent = toolName(); }
    if (id === 'save') {
      // Export as true black on white, whatever the theme.
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'), im = x.createImageData(W, H);
      for (let i = 0; i < W * H; i++) { const v = bits[i] ? 0 : 255; im.data.set([v, v, v, 255], i * 4); }
      x.putImageData(im, 0, 0);
      const a = document.createElement('a'); a.download = 'benos-painting.png'; a.href = c.toDataURL('image/png'); a.click();
      B.emit('paint:save');
    }
  }
  const patsEl = $('#paint-pats');
  PATTERNS.forEach((p, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Pattern ' + (i + 1));
    const c = document.createElement('canvas'); c.width = 16; c.height = 8; b.append(c);
    b.addEventListener('click', () => setPat(i)); patsEl.append(b);
  });
  function drawPats() {
    $$('canvas', patsEl).forEach((c, i) => {
      const x = c.getContext('2d'), im = x.createImageData(16, 8);
      for (let y = 0; y < 8; y++) for (let xx = 0; xx < 16; xx++) im.data.set([...(patOn(xx, y, i) ? ink : paper), 255], (y * 16 + xx) * 4);
      x.putImageData(im, 0, 0);
    });
  }
  function setPat(i) { pat = i; $$('button', patsEl).forEach((b, j) => b.setAttribute('aria-pressed', String(j === i))); }

  win.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); act('undo'); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = TOOLS.find(x => x[2].toLowerCase() === e.key.toLowerCase());
    if (t) setTool(t[0]);
  });
  win.tabIndex = -1;
  win.addEventListener('winopen', () => { readPalette(); drawPats(); render(); win.focus({ preventScroll: true }); });
  document.addEventListener('benos', e => { if (e.detail.type === 'prefs') { readPalette(); drawPats(); render(); } });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readPalette(); drawPats(); render(); });

  if (!load()) starter();
  setTool('pencil'); setPat(1); readPalette(); drawPats(); render();
})();
