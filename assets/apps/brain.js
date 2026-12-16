// QNet Inspector: draws the Snake network live while Snake.app plays.
// Inputs (11) on the left, the 256 hidden ReLU units as a dithered 16x16 grid,
// and the three Q-values on the right. Lines show the strongest contributions
// for the current state: active inputs into hidden units, and hidden units into
// the move the network picks.
(() => {
  'use strict';
  const B = window.BenOS, S = window.SnakeAI;
  if (!B || !S) return;
  const win = B.$('#win-brain'), cv = B.$('#brain-canvas'), ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const IN_X = 268, IN_Y0 = 98, IN_DY = 40, NODE = 20;
  const GX = 372, GY = 152, CELL = 18, GN = 16;
  const OUT_X = 760, OUT_Y = [200, 296, 392];
  // 4x4 Bayer matrix, used to dither each hidden unit's activation into 1-bit dots.
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
  let ink = '#111', paper = '#fff', muted = '#5a5a5a', rule = '#d6d6d6', pixel = 'monospace', mono = 'monospace';
  let inkRGB = [17, 17, 17], paperRGB = [255, 255, 255], ruleRGB = [214, 214, 214], dirtyPal = true, lastKey = '', raf = 0;

  const rgb = c => {
    const m = c.trim().match(/^#([0-9a-f]{6})$/i);
    if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
    const r = c.match(/\d+/g); return r ? r.slice(0, 3).map(Number) : [0, 0, 0];
  };
  function readPalette() {
    const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
    ink = v('--ink'); paper = v('--paper'); muted = v('--muted'); rule = v('--rule');
    pixel = v('--font-pixel') || 'monospace'; mono = v('--font-mono') || 'monospace';
    inkRGB = rgb(ink); paperRGB = rgb(paper); ruleRGB = rgb(rule); dirtyPal = false;
  }

  const inPos = i => [IN_X, IN_Y0 + i * IN_DY];
  const cellPos = j => [GX + (j % GN) * CELL + CELL / 2, GY + Math.floor(j / GN) * CELL + CELL / 2];

  function draw() {
    const snake = B.snake;
    if (!snake) return;
    if (dirtyPal) readPalette();
    const net = snake.net, x = snake.game.getState();
    const { h, q } = net.forward(x);
    const { w1, w2 } = net.params;
    const best = S.argmax(q);

    ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';

    // Column headings
    ctx.fillStyle = muted; ctx.font = `500 24px ${pixel}`; ctx.textAlign = 'left';
    ctx.fillText('Inputs', 20, 44);
    ctx.fillText('Hidden · 256', GX, 44);
    ctx.fillText('Q-values', OUT_X - 12, 44);

    // Connections: active input -> its 5 strongest hidden units (that are firing).
    ctx.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      if (!x[i]) continue;
      const scored = [];
      for (let j = 0; j < 256; j++) if (h[j] > 0) scored.push([j, w1[j * 11 + i]]);
      scored.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
      const [ax, ay] = inPos(i);
      scored.slice(0, 5).forEach(([j, w]) => {
        const [bx, by] = cellPos(j);
        ctx.strokeStyle = ink; ctx.globalAlpha = 0.5; ctx.lineWidth = 1 + Math.min(3, Math.abs(w) * 2);
        ctx.setLineDash(w < 0 ? [6, 6] : []);
        ctx.beginPath(); ctx.moveTo(ax + NODE / 2, ay); ctx.bezierCurveTo(ax + 70, ay, bx - 80, by, bx, by); ctx.stroke();
      });
    }
    // Hidden -> chosen output: the 8 units pushing hardest for that move.
    const contrib = [];
    for (let j = 0; j < 256; j++) if (h[j] > 0) contrib.push([j, h[j] * w2[best * 256 + j]]);
    contrib.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    contrib.slice(0, 8).forEach(([j, c]) => {
      const [ax, ay] = cellPos(j), by = OUT_Y[best];
      ctx.strokeStyle = ink; ctx.globalAlpha = 0.5; ctx.lineWidth = 1 + Math.min(3, Math.abs(c) / 2);
      ctx.setLineDash(c < 0 ? [6, 6] : []);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.bezierCurveTo(ax + 120, ay, OUT_X - 120, by, OUT_X - NODE, by); ctx.stroke();
    });
    ctx.setLineDash([]); ctx.globalAlpha = 1;

    // Hidden grid, dithered per pixel block.
    let maxH = 1e-6, firing = 0;
    for (let j = 0; j < 256; j++) { if (h[j] > maxH) maxH = h[j]; if (h[j] > 0) firing++; }
    const size = GN * CELL, img = ctx.createImageData(size, size), d = img.data, DOT = 2;
    for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
      const j = Math.floor(py / CELL) * GN + Math.floor(px / CELL);
      const inner = px % CELL > 0 && py % CELL > 0;
      const level = Math.sqrt(h[j] / maxH);
      const t = BAYER[((py / DOT | 0) % 4) * 4 + ((px / DOT | 0) % 4)];
      const on = !inner || (h[j] > 0 && level > t);
      const c = on ? (inner ? inkRGB : ruleRGB) : paperRGB;
      const o = (py * size + px) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    ctx.putImageData(img, GX, GY);
    ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(GX - 1, GY - 1, size + 2, size + 2);

    // Re-draw the lines' endpoints over the grid so you can see which units they hit.
    contrib.slice(0, 8).forEach(([j]) => { const [cx, cy] = cellPos(j); ctx.strokeStyle = paper; ctx.lineWidth = 3; ctx.strokeRect(cx - 9, cy - 9, 18, 18); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(cx - 9, cy - 9, 18, 18); });

    ctx.fillStyle = muted; ctx.font = `400 19px ${mono}`; ctx.textAlign = 'left';
    ctx.fillText(`${firing} firing · max ${maxH.toFixed(2)}`, GX, GY - 22);
    ctx.fillText('□ = voting for the move', GX, GY + size + 26);

    // Input nodes and labels
    ctx.font = `400 21px ${mono}`;
    S.STATE_LABELS.forEach((label, i) => {
      const [nx, ny] = inPos(i);
      ctx.fillStyle = x[i] ? ink : muted; ctx.textAlign = 'right';
      ctx.fillText(label, nx - 16, ny);
      ctx.fillStyle = x[i] ? ink : paper; ctx.fillRect(nx - NODE / 2, ny - NODE / 2, NODE, NODE);
      ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(nx - NODE / 2, ny - NODE / 2, NODE, NODE);
    });

    // Output nodes, with a bar for each Q-value.
    const mx = Math.max(...q), mn = Math.min(...q), sp = Math.max(1e-6, mx - mn);
    S.ACTIONS.forEach((name, k) => {
      const y = OUT_Y[k], isBest = k === best;
      ctx.beginPath(); ctx.arc(OUT_X, y, NODE / 2 + 2, 0, Math.PI * 2);
      ctx.fillStyle = isBest ? ink : paper; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = 'left'; ctx.fillStyle = isBest ? ink : muted;
      ctx.font = `${isBest ? 700 : 400} 26px ${pixel}`; ctx.fillText(name, OUT_X + 24, y - 14);
      ctx.font = `400 20px ${mono}`; ctx.fillText(q[k].toFixed(2), OUT_X + 24, y + 16);
      const bw = 8 + 72 * (q[k] - mn) / sp;
      ctx.strokeRect(OUT_X + 100, y + 8, 80, 14);
      if (isBest) ctx.fillRect(OUT_X + 100, y + 8, bw, 14); else { ctx.fillStyle = rule; ctx.fillRect(OUT_X + 101, y + 9, bw - 2, 12); }
    });

    B.$('#b-fire').textContent = firing;
    B.$('#b-move').textContent = S.ACTIONS[best];
    B.$('#b-src').textContent = snake.mode === 'learn' ? 'Learning' : 'Trained';
    B.$('#b-note').textContent = snake.mode === 'learn' ? 'Weights change as it trains' : snake.mode === 'you' ? 'What it would do in your place' : 'Follows whatever Snake.app is playing';
  }

  function loop() {
    raf = 0;
    if (win.hidden || !B.snake) return;
    const g = B.snake.game;
    const key = `${g.frame}|${g.score}|${g.snake.length}|${g.head.x},${g.head.y}|${B.snake.mode}`;
    if (key !== lastKey || dirtyPal) { lastKey = key; draw(); }
    raf = requestAnimationFrame(loop);
  }
  // Sit beside Snake.app rather than on top of it, when there's room.
  function besideSnake() {
    const sw = document.getElementById('win-snake');
    if (B.isList() || !sw || sw.hidden) return;
    const desk = document.getElementById('desktop'), icons = document.querySelector('.icons');
    const room = desk.clientWidth - icons.offsetWidth - 32, ww = win.offsetWidth;
    let x = sw.offsetLeft + sw.offsetWidth + 20;
    if (x + ww > room) x = sw.offsetLeft - ww - 20;
    if (x < 8) {
      // Neither side fits: slide Snake.app to the left edge and sit beside it.
      const fit = room - (16 + sw.offsetWidth + 20);
      if (fit >= 480) { sw.style.left = '16px'; x = 16 + sw.offsetWidth + 20; if (fit < ww) win.style.width = fit + 'px'; }
      else x = Math.max(8, room - ww);
    }
    win.style.left = Math.round(x) + 'px';
    win.style.top = Math.max(12, Math.min(sw.offsetTop, desk.clientHeight - win.offsetHeight - 16)) + 'px';
  }
  win.addEventListener('winopen', () => { besideSnake(); dirtyPal = true; lastKey = ''; if (!raf) raf = requestAnimationFrame(loop); });
  win.addEventListener('winclose', () => { cancelAnimationFrame(raf); raf = 0; });
  document.addEventListener('benos', e => { if (e.detail.type === 'prefs') dirtyPal = true; });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { dirtyPal = true; });
  // List view shows the window without an open event.
  if (!win.hidden) raf = requestAnimationFrame(loop);
})();
