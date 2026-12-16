// Screensaver: the trained Snake DQN plays on a board the size of your screen.
// The network only sees 11 relative features, so it works on any board size.
// Starts after the idle time set in Appearance (never on phones, in list view,
// or with reduced motion), from the BenOS menu, from Terminal, or with an old
// cheat code. Any key, click or real mouse move brings the desktop back.
(() => {
  'use strict';
  const B = window.BenOS, S = window.SnakeAI;
  if (!B || !S || !window.SNAKE_MODEL) return;
  const el = B.$('#saver'), cv = B.$('#saver-canvas'), ctx = cv.getContext('2d');
  const CELL = 16;
  let net = null, game = null, raf = 0, last = 0, acc = 0, startedAt = 0, startXY = null, best = 0, runs = 0;
  let label = { x: 40, y: 40, dx: 0.6, dy: 0.45 };
  const clockFmt = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', hour: 'numeric', minute: '2-digit' });

  function size() {
    const even = n => n - (n % 2);
    const cols = Math.max(12, even(Math.floor(innerWidth / CELL))), rows = Math.max(10, even(Math.floor(innerHeight / CELL)));
    cv.width = cols * CELL; cv.height = rows * CELL;
    cv.style.width = '100%'; cv.style.height = '100%'; cv.style.objectFit = 'contain';
    game = new S.SnakeGame(cols, rows);
  }
  function draw() {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#1c1c1c';
    for (let y = 0; y < game.rows; y++) for (let x = 0; x < game.cols; x++) ctx.fillRect(x * CELL + 7, y * CELL + 7, 2, 2);
    ctx.fillStyle = '#f0f0f0';
    const f = game.food;
    ctx.beginPath(); ctx.arc((f.x + 0.5) * CELL, (f.y + 0.5) * CELL, CELL * 0.36, 0, Math.PI * 2); ctx.fill();
    game.snake.forEach((p, i) => {
      ctx.globalAlpha = Math.max(0.35, 1 - i / (game.snake.length + 20));
      ctx.fillRect(p.x * CELL + 1, p.y * CELL + 1, CELL - 2, CELL - 2);
    });
    ctx.globalAlpha = 1;
    // A slowly drifting label, so nothing sits in one place for long.
    const text = `BenOS · ${clockFmt.format(new Date())} · score ${game.score} · best ${best}`;
    ctx.font = '500 18px "Pixelify Sans", monospace';
    const w = ctx.measureText(text).width + 24, h = 34;
    label.x += label.dx; label.y += label.dy;
    if (label.x < 8 || label.x + w > cv.width - 8) label.dx *= -1;
    if (label.y < 8 || label.y + h > cv.height - 8) label.dy *= -1;
    label.x = Math.max(8, Math.min(cv.width - w - 8, label.x)); label.y = Math.max(8, Math.min(cv.height - h - 8, label.y));
    ctx.fillStyle = '#000'; ctx.fillRect(label.x, label.y, w, h);
    ctx.strokeStyle = '#f0f0f0'; ctx.lineWidth = 1; ctx.strokeRect(label.x + 0.5, label.y + 0.5, w - 1, h - 1);
    ctx.fillStyle = '#f0f0f0'; ctx.textBaseline = 'middle'; ctx.fillText(text, label.x + 12, label.y + h / 2 + 1);
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(100, t - last) : 0; last = t; acc += dt;
    let n = 0;
    while (acc >= 40 && n < 6) {
      acc -= 40; n++;
      const r = game.step(S.argmax(net.predict(game.getState())));
      if (r.done) { best = Math.max(best, r.score); runs++; game.reset(); }
    }
    draw();
  }
  function start() {
    if (!el.hidden) return;
    net = net || (B.snake && B.snake.trained) || S.QNet.fromExport(window.SNAKE_MODEL);
    el.hidden = false; size(); startedAt = performance.now(); startXY = null; last = 0; acc = 0;
    raf = requestAnimationFrame(frame);
    B.emit('saver');
  }
  function stop() {
    if (el.hidden) return;
    cancelAnimationFrame(raf); raf = 0; el.hidden = true; idleSince = Date.now();
  }
  B.saver = { start, stop };

  // Exit on real input. Ignore the first half second, and tiny mouse jitter.
  const wake = e => {
    if (el.hidden || performance.now() - startedAt < 500) return;
    if (e.type === 'pointermove') {
      if (!startXY) { startXY = [e.clientX, e.clientY]; return; }
      if (Math.hypot(e.clientX - startXY[0], e.clientY - startXY[1]) < 10) return;
    }
    if (e.type === 'keydown') e.preventDefault();
    stop();
  };
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(t => addEventListener(t, wake, { capture: true, passive: t !== 'keydown' }));
  addEventListener('resize', () => { if (!el.hidden) size(); });

  // Idle timer
  let idleSince = Date.now();
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'].forEach(t => addEventListener(t, () => { if (el.hidden) idleSince = Date.now(); }, { capture: true, passive: true }));
  setInterval(() => {
    const mins = parseFloat(B.prefs.saver);
    if (!mins || B.reduce || B.isList() || document.hidden) return;
    const v = document.getElementById('snake-video');
    if (v && !v.paused) return;
    if (Date.now() - idleSince > mins * 60000) start();
  }, 5000);

  // ↑ ↑ ↓ ↓ ← → ← → B A
  const CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let pos = 0;
  addEventListener('keydown', e => {
    if (!el.hidden) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    pos = k === CODE[pos] ? pos + 1 : (k === CODE[0] ? 1 : 0);
    if (pos === CODE.length) { pos = 0; B.emit('konami'); setTimeout(start, 200); }
  });
})();
