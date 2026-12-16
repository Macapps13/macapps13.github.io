// GitHub window: public profile and repositories, fetched live from
// api.github.com by the visitor's browser (no token, 60 requests an hour per
// visitor, so results are cached for 15 minutes in sessionStorage).
// Languages are drawn as 1-bit patterns instead of colours, and the avatar is
// Floyd–Steinberg dithered to match the desktop.
(() => {
  'use strict';
  const B = window.BenOS;
  if (!B) return;
  const $ = B.$, esc = B.esc;
  const USER = 'Macapps13', CACHE = 'benos-gh', TTL = 15 * 60 * 1000;
  const win = $('#win-repos'), body = $('#gh-body');
  let data = null, loading = null, showForks = false;

  const PATS = [
    [255, 255, 255, 255, 255, 255, 255, 255], [170, 85, 170, 85, 170, 85, 170, 85], [136, 0, 34, 0, 136, 0, 34, 0],
    [255, 0, 255, 0, 255, 0, 255, 0], [204, 204, 51, 51, 204, 204, 51, 51], [1, 2, 4, 8, 16, 32, 64, 128],
    [136, 136, 136, 136, 136, 136, 136, 136], [0, 0, 0, 0, 0, 0, 0, 0],
  ];
  function patCanvas(i, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const cs = getComputedStyle(document.documentElement), x = c.getContext('2d');
    const p = PATS[Math.min(i, PATS.length - 1)];
    x.fillStyle = cs.getPropertyValue('--paper'); x.fillRect(0, 0, w, h);
    x.fillStyle = cs.getPropertyValue('--ink');
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) if ((p[y & 7] >> (7 - (xx & 7))) & 1) x.fillRect(xx, y, 1, 1);
    return c;
  }

  const ago = iso => {
    const s = (Date.now() - new Date(iso)) / 1000;
    if (!isFinite(s)) return '';
    const units = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
    for (const [n, u] of units) if (s >= n) { const v = Math.floor(s / n); return `${v} ${u}${v === 1 ? '' : 's'} ago`; }
    return 'just now';
  };

  async function fetchJSON(url) {
    const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'rate' : String(r.status));
    return r.json();
  }
  function load() {
    if (loading) return loading;
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
      if (c && Date.now() - c.at < TTL) { data = c; return (loading = Promise.resolve(c)); }
    } catch (e) {}
    loading = Promise.all([
      fetchJSON(`https://api.github.com/users/${USER}`),
      fetchJSON(`https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed`),
    ]).then(([user, repos]) => {
      data = { at: Date.now(), user, repos: Array.isArray(repos) ? repos : [] };
      try { sessionStorage.setItem(CACHE, JSON.stringify(data)); } catch (e) {}
      return data;
    }).catch(err => { loading = null; throw err; });
    return loading;
  }

  function ditherAvatar(url, holder) {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => {
      try {
        const S = 56, c = document.createElement('canvas'); c.width = S; c.height = S;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, S, S);
        const d = x.getImageData(0, 0, S, S), px = d.data, g = new Float32Array(S * S);
        for (let i = 0; i < S * S; i++) g[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
        for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
          const i = y * S + xx, o = g[i], n = o < 128 ? 0 : 255, e = o - n; g[i] = n;
          if (xx + 1 < S) g[i + 1] += e * 7 / 16;
          if (y + 1 < S) { if (xx) g[i + S - 1] += e * 3 / 16; g[i + S] += e * 5 / 16; if (xx + 1 < S) g[i + S + 1] += e / 16; }
        }
        for (let i = 0; i < S * S; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g[i]; px[i * 4 + 3] = 255; }
        x.putImageData(d, 0, 0);
        holder.src = c.toDataURL();
      } catch (e) { holder.src = url; }
    };
    im.onerror = () => { holder.src = url; };
    im.src = url;
  }

  function render() {
    const { user, repos } = data;
    const list = repos.filter(r => showForks || !r.fork);
    const langs = {};
    list.forEach(r => { if (r.language) langs[r.language] = (langs[r.language] || 0) + 1; });
    const order = Object.entries(langs).sort((a, b) => b[1] - a[1]);
    const top = order.slice(0, 6), rest = order.slice(6).reduce((a, [, n]) => a + n, 0);
    if (rest) top.push(['Other', rest]);
    const total = top.reduce((a, [, n]) => a + n, 0) || 1;
    const stars = list.reduce((a, r) => a + (r.stargazers_count || 0), 0);

    body.innerHTML = `
      <div class="gh-head"><img id="gh-avatar" alt="" width="56" height="56"><div>
        <h3 class="h-pixel" style="font-size:22px">${esc(user.name || user.login)}</h3>
        <div class="gh-stats"><span><b>${user.public_repos}</b> public repos</span><span><b>${stars}</b> stars</span><span><b>${user.followers}</b> followers</span></div>
      </div></div>
      <div><div class="eyebrow" style="margin-bottom:8px">Languages, by repository</div><canvas id="gh-langs" width="520" height="20" role="img" aria-label="${esc(top.map(([l, n]) => `${l} ${n}`).join(', '))}"></canvas>
      <div class="gh-key" id="gh-key" style="margin-top:8px"></div></div>
      <div class="snake-row"><span class="eyebrow">Recently pushed</span><label style="display:flex;gap:6px;align-items:center;font:400 14px/1 var(--font-pixel)"><input type="checkbox" id="gh-forks" ${showForks ? 'checked' : ''}> Show forks</label></div>
      <ol class="repos">${list.map(r => `<li>
        <a class="rn" href="${esc(r.html_url)}" target="_blank" rel="noopener">${esc(r.name)}</a>
        ${r.description ? `<span class="rd">${esc(r.description)}</span>` : ''}
        <span class="rm">${r.language ? `<span>${esc(r.language)}</span>` : ''}${r.stargazers_count ? `<span>★ ${r.stargazers_count}</span>` : ''}${r.forks_count ? `<span>⑂ ${r.forks_count}</span>` : ''}${r.fork ? '<span>fork</span>' : ''}${r.archived ? '<span>archived</span>' : ''}<span>pushed ${ago(r.pushed_at)}</span></span>
      </li>`).join('') || '<li class="muted">No public repositories.</li>'}</ol>`;

    ditherAvatar(user.avatar_url + (user.avatar_url.includes('?') ? '&' : '?') + 's=112', $('#gh-avatar'));
    const bar = $('#gh-langs'), bx = bar.getContext('2d');
    let x = 0;
    top.forEach(([, n], i) => { const w = Math.round(n / total * bar.width); bx.drawImage(patCanvas(i, w, bar.height), x, 0); bx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink'); bx.fillRect(x + w - 1, 0, 1, bar.height); x += w; });
    const key = $('#gh-key');
    top.forEach(([l, n], i) => { const s = document.createElement('span'); const c = patCanvas(i, 14, 14); s.append(c, `${l} ${Math.round(n / total * 100)}%`); key.append(s); });
    $('#gh-forks').addEventListener('change', e => { showForks = e.target.checked; render(); });
    $('#gh-status').textContent = `Live from api.github.com · ${ago(new Date(data.at).toISOString()) || 'just now'}`;
  }

  function show() {
    if (data) return render();
    body.innerHTML = '<p class="muted">Asking GitHub…</p>';
    load().then(render).catch(err => {
      body.innerHTML = `<p>${err.message === 'rate' ? "GitHub's limit for anonymous visitors is used up for now. It resets within the hour." : "GitHub didn't answer just now."}</p>
        <div class="btn-row"><button class="btn" type="button" id="gh-retry">Try again</button><a class="btn" href="https://github.com/${USER}" target="_blank" rel="noopener">Open on GitHub ↗</a></div>`;
      $('#gh-retry').addEventListener('click', show);
      $('#gh-status').textContent = 'Offline';
    });
  }
  win.addEventListener('winopen', show);
  document.addEventListener('benos', e => { if (e.detail.type === 'prefs' && data && !win.hidden) render(); });
})();
