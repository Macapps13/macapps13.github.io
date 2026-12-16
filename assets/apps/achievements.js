// Achievements: small things to find around BenOS. They listen to the
// 'benos' event bus, save to localStorage, and pop a toast when unlocked.
(() => {
  'use strict';
  const B = window.BenOS;
  if (!B) return;
  const $ = B.$, KEY = 'benos-achievements';
  // [id, title, hint, secret?]
  const LIST = [
    ['hello', 'Hello, world', 'Open the Terminal.'],
    ['explorer', 'Explorer', 'Open eight different windows.'],
    ['reader', 'Reader', 'Read a blog post.'],
    ['brain', 'Under the hood', 'Watch the network think.'],
    ['pit', 'Pit wall', 'Watch a full lap of telemetry.'],
    ['artist', 'Artist', 'Draw something in Paint.'],
    ['github', 'Open source', 'Look at the code, live.'],
    ['night', 'Night shift', 'Turn the lights off.'],
    ['trash', 'Dumpster diver', 'Some things are worth keeping.'],
    ['charmer', 'Snake charmer', 'Score 15 in Snake.app yourself.'],
    ['teacher', "Teacher's pet", 'Teach a fresh network to average 20.'],
    ['hire', 'Root access', 'There is a command that gets Ben hired.'],
    ['afk', 'Away from keyboard', 'Take a break and let the snake play.'],
    ['hidden', 'Dotfiles', 'Not every file shows up at first.', true],
    ['konami', 'Old habits', 'An old cheat code still works here.', true],
    ['chaos', 'Chaos monkey', 'Try to delete everything.', true],
    ['done', 'Completionist', 'Find everything else.'],
  ];
  let got = {};
  try { got = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  const opened = new Set(got._opened || []);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, got, { _opened: [...opened] }))); } catch (e) {} };
  const count = () => LIST.filter(([id]) => got[id]).length;

  const toasts = $('#toasts');
  function toast(title) {
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status');
    t.innerHTML = `${B.bitmapSVG(B.BITMAPS.trophy)}<div><span class="eyebrow">Achievement unlocked</span><b>${B.esc(title)}</b></div>`;
    t.addEventListener('click', () => { B.openWin('achievements'); dismiss(); });
    toasts.append(t);
    const dismiss = () => { t.classList.add('out'); setTimeout(() => t.remove(), 220); };
    setTimeout(dismiss, 4200);
  }
  function unlock(id) {
    if (got[id]) return;
    const a = LIST.find(x => x[0] === id); if (!a) return;
    got[id] = Date.now(); save(); toast(a[1]); render();
    if (id !== 'done' && LIST.every(([k]) => k === 'done' || got[k])) setTimeout(() => unlock('done'), 900);
  }

  function render() {
    const n = count();
    $('#ach-n').textContent = n; $('#ach-t').textContent = LIST.length;
    $('#ach-bar').style.width = (n / LIST.length * 100) + '%';
    $('#m-ach').textContent = `Achievements… ${n}/${LIST.length}`;
    $('#ach-list').innerHTML = LIST.map(([id, title, hint, secret]) => {
      const on = !!got[id];
      return `<li class="${on ? '' : 'locked'}">${B.bitmapSVG(B.BITMAPS[on ? 'trophy' : 'lock'])}<div><b>${on || !secret ? B.esc(title) : 'Secret'}</b><small>${on ? 'Found ' + new Date(got[id]).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) + ' · ' : ''}${B.esc(hint)}</small></div></li>`;
    }).join('');
  }
  $('#ach-reset').addEventListener('click', () => { got = {}; opened.clear(); save(); render(); });

  const OPEN = { terminal: 'hello', brain: 'brain', repos: 'github', trash: 'trash' };
  document.addEventListener('benos', e => {
    const d = e.detail;
    switch (d.type) {
      case 'open':
        if (OPEN[d.id]) unlock(OPEN[d.id]);
        if (!['find', 'achievements'].includes(d.id)) { opened.add(d.id); save(); if (opened.size >= 8) unlock('explorer'); }
        break;
      case 'prefs':
        if (d.prefs.theme === 'dark') unlock('night');
        break;
      case 'read': unlock('reader'); break;
      case 'hire': unlock('hire'); break;
      case 'secrets': unlock('hidden'); break;
      case 'rmrf': unlock('chaos'); break;
      case 'konami': unlock('konami'); break;
      case 'saver': unlock('afk'); break;
      case 'tele:lap': unlock('pit'); break;
      case 'paint:draw': case 'paint:save': unlock('artist'); break;
      case 'snake:end': if (d.mode === 'you' && d.score >= 15) unlock('charmer'); break;
      case 'snake:avg': if (d.avg >= 20) unlock('teacher'); break;
    }
  });
  render();
})();
