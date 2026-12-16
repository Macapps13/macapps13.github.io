// Telemetry.app: a simulated lap of an electric Formula SAE car, in the spirit
// of the M26's wireless telemetry. Nothing here is real car data. It's a
// quasi-steady-state lap-time model on a made-up circuit:
//   1. sample a closed spline every metre and measure its curvature
//   2. cap speed in each corner by lateral grip: v = sqrt(a_lat / k)
//   3. forward pass: accelerate out of corners, limited by traction (friction
//      circle), the 80 kW power cap and drag
//   4. backward pass: brake into corners, limited by grip
// The CAN frames in the log are encoded from the simulated channels with an
// example ID layout, not the car's real DBC.
(() => {
  'use strict';
  const B = window.BenOS;
  if (!B) return;
  const $ = B.$, $$ = B.$$;
  const win = $('#win-telemetry');
  const G = 9.81;
  const CAR = { m: 280, cda: 1.25, rho: 1.2, power: 80000, accG: 1.25, brakeG: 1.55, latG: 1.55, vmax: 31, wheelR: 0.228, ratio: 4.4, packKWh: 7.0, cells: 140, rPack: 0.22, track: 1.2 };

  // ---------- Track ----------
  // Control points in metres. A tight autocross-style loop, about 1.1 km.
  const CTRL = [[0, 0], [70, -4], [130, 0], [168, 18], [178, 56], [156, 84], [118, 88], [92, 104], [96, 140], [130, 158], [182, 152], [224, 122], [246, 76], [262, 24], [252, -30], [214, -62], [160, -74], [104, -60], [70, -78], [30, -96], [-14, -84], [-40, -48], [-44, -12], [-26, 6]];

  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return [0, 1].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
  }
  function buildTrack() {
    const n = CTRL.length, dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = CTRL[(i - 1 + n) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
      for (let s = 0; s < 60; s++) dense.push(catmull(p0, p1, p2, p3, s / 60));
    }
    // Resample every metre by arc length.
    const pts = [dense[0]];
    let acc = 0;
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1], b = dense[i % dense.length];
      let seg = Math.hypot(b[0] - a[0], b[1] - a[1]), t0 = 0;
      while (acc + seg * (1 - t0) >= 1) {
        const need = 1 - acc, t = t0 + need / seg;
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        t0 = t; acc = 0;
      }
      acc += seg * (1 - t0);
    }
    if (Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) < 0.5) pts.pop();
    const N = pts.length, k = new Float64Array(N);
    // Signed Menger curvature over a +-6 m window, then smoothed.
    for (let i = 0; i < N; i++) {
      const a = pts[(i - 6 + N) % N], b = pts[i], c = pts[(i + 6) % N];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const den = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) * Math.hypot(c[0] - a[0], c[1] - a[1]);
      k[i] = den ? 2 * cross / den : 0;
    }
    const ks = new Float64Array(N);
    for (let i = 0; i < N; i++) { let s = 0; for (let j = -4; j <= 4; j++) s += k[(i + j + N) % N]; ks[i] = s / 9; }
    return { pts, k: ks, N };
  }
  const T = buildTrack();

  // ---------- Lap simulation ----------
  let sim = null;
  function simulate(grip) {
    const { N, k } = T, lat = CAR.latG * G * grip, acc = CAR.accG * G * grip, brk = CAR.brakeG * G * grip;
    const drag = v => 0.5 * CAR.rho * CAR.cda * v * v;
    const vc = new Float64Array(N);
    for (let i = 0; i < N; i++) vc[i] = Math.min(CAR.vmax, Math.sqrt(lat / Math.max(1e-4, Math.abs(k[i]))));
    const ellipse = (v, i, lim) => lim * Math.sqrt(Math.max(0, 1 - Math.pow(v * v * Math.abs(k[i]) / lat, 2)));
    // Two laps forward so the start isn't a standing start, keep the second.
    const v = new Float64Array(N);
    let cur = Math.min(...vc);
    for (let lap = 0; lap < 2; lap++) for (let i = 0; i < N; i++) {
      const traction = ellipse(cur, i, acc), powerLim = CAR.power / Math.max(cur, 1) / CAR.m;
      const a = Math.min(traction, powerLim) - drag(cur) / CAR.m;
      v[i] = cur = Math.min(vc[i], cur);
      cur = Math.sqrt(Math.max(0.01, cur * cur + 2 * a));
    }
    for (let lap = 0; lap < 2; lap++) for (let i = N - 1; i >= 0; i--) {
      const nx = v[(i + 1) % N], d = ellipse(nx, (i + 1) % N, brk) + drag(nx) / CAR.m;
      v[i] = Math.min(v[i], Math.sqrt(nx * nx + 2 * d));
    }
    const t = new Float64Array(N + 1), along = new Float64Array(N), alat = new Float64Array(N), thr = new Float64Array(N), brake = new Float64Array(N), power = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const a = v[i], b = v[(i + 1) % N];
      t[i + 1] = t[i] + 2 / (a + b);
      along[i] = (b * b - a * a) / 2;
      alat[i] = a * a * k[i];
      const force = CAR.m * along[i] + drag(a), fmax = Math.min(CAR.m * acc, CAR.power / Math.max(a, 1));
      thr[i] = force > 0 ? Math.min(1, force / fmax) : 0;
      brake[i] = force < 0 ? Math.min(1, -force / (CAR.m * brk)) : 0;
      power[i] = force * a; // W, negative while braking (some is regenerated)
    }
    return { v, t, along, alat, thr, brake, power, lapTime: t[N], grip };
  }

  // ---------- State ----------
  const st = { time: 0, lap: 1, best: null, soc: 1, temp: 42, speed: 1, playing: true, canT: 0, canI: 0, log: [], lastI: 0, trail: [] };
  function setGrip(g) {
    sim = simulate(g);
    st.time = 0; st.lap = 1; st.best = null; st.trail = [];
    $$('[data-tgrip]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.tgrip === g)));
    pushLog(`<span class="dim">— driver: ${g < 1 ? 'cautious' : g > 1 ? 'qualifying' : 'pushing'} · predicted lap ${sim.lapTime.toFixed(2)} s —</span>`);
    drawStaticMap(); drawTrace(0);
  }
  function indexAt(time) {
    const t = sim.t;
    let lo = 0, hi = T.N;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (t[mid] <= time) lo = mid; else hi = mid - 1; }
    const i = Math.min(lo, T.N - 1), f = Math.min(1, (time - t[i]) / Math.max(1e-6, t[i + 1] - t[i]));
    return { i, f };
  }
  const lerp = (arr, i, f) => arr[i] + (arr[(i + 1) % T.N] - arr[i]) * f;

  // ---------- Palette ----------
  let pal = {};
  function readPalette() {
    const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
    pal = { ink: v('--ink'), paper: v('--paper'), muted: v('--muted'), rule: v('--rule'), desk: v('--desk'), pixel: v('--font-pixel'), mono: v('--font-mono') };
  }

  // ---------- Map ----------
  const map = $('#tele-map'), mctx = map.getContext('2d');
  const mapBg = document.createElement('canvas'); mapBg.width = map.width; mapBg.height = map.height;
  let toPx;
  function drawStaticMap() {
    readPalette();
    const xs = T.pts.map(p => p[0]), ys = T.pts.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pad = 60, sc = Math.min((map.width - pad * 2) / (maxX - minX), (map.height - pad * 2) / (maxY - minY));
    const ox = (map.width - (maxX - minX) * sc) / 2, oy = (map.height - (maxY - minY) * sc) / 2;
    toPx = p => [ox + (p[0] - minX) * sc, map.height - (oy + (p[1] - minY) * sc)];
    const c = mapBg.getContext('2d');
    c.fillStyle = pal.paper; c.fillRect(0, 0, map.width, map.height);
    // Dotted ground, like the desktop.
    c.fillStyle = pal.rule;
    for (let y = 8; y < map.height; y += 16) for (let x = 8; x < map.width; x += 16) c.fillRect(x, y, 2, 2);
    const path = () => { c.beginPath(); T.pts.forEach((p, i) => { const [x, y] = toPx(p); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.closePath(); };
    c.lineJoin = c.lineCap = 'round';
    path(); c.strokeStyle = pal.ink; c.lineWidth = 34; c.stroke();
    path(); c.strokeStyle = pal.paper; c.lineWidth = 28; c.stroke();
    // Braking zones as a dashed line down the middle of the road.
    c.lineWidth = 6; c.strokeStyle = pal.ink; c.setLineDash([4, 6]);
    for (let i = 0; i < T.N; i++) if (sim.brake[i] > 0.15) { const a = toPx(T.pts[i]), b = toPx(T.pts[(i + 1) % T.N]); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); }
    c.setLineDash([]);
    // Start/finish: a checkered strip across the track.
    const p0 = toPx(T.pts[0]), p1 = toPx(T.pts[3]), ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    c.save(); c.translate(...p0); c.rotate(ang);
    for (let r = 0; r < 2; r++) for (let q = -3; q < 3; q++) { c.fillStyle = (r + q) % 2 ? pal.ink : pal.paper; c.fillRect(r * 5 - 5, q * 5, 5, 5); }
    c.restore();
    c.fillStyle = pal.ink; c.font = `500 26px ${pal.pixel}`; c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText('Test loop · ' + T.N + ' m', 18, 16);
    c.fillStyle = pal.muted; c.font = `400 20px ${pal.mono}`;
    c.fillText('- - braking zones', 18, 48);
  }
  function drawMap(i, f) {
    mctx.drawImage(mapBg, 0, 0);
    const a = T.pts[i], b = T.pts[(i + 1) % T.N];
    const pos = toPx([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    st.trail.push(pos); if (st.trail.length > 40) st.trail.shift();
    mctx.fillStyle = pal.ink;
    st.trail.forEach((q, n) => { if (n % 3 === 0) mctx.fillRect(q[0] - 2, q[1] - 2, 4, 4); });
    const ahead = toPx(T.pts[(i + 4) % T.N]), ang = Math.atan2(ahead[1] - pos[1], ahead[0] - pos[0]);
    mctx.save(); mctx.translate(...pos); mctx.rotate(ang);
    mctx.fillStyle = pal.ink; mctx.strokeStyle = pal.paper; mctx.lineWidth = 3;
    mctx.beginPath(); mctx.moveTo(16, 0); mctx.lineTo(-11, -10); mctx.lineTo(-6, 0); mctx.lineTo(-11, 10); mctx.closePath(); mctx.stroke(); mctx.fill();
    mctx.restore();
  }

  // ---------- Trace ----------
  const trace = $('#tele-trace'), tctx = trace.getContext('2d');
  const traceBg = document.createElement('canvas'); traceBg.width = trace.width; traceBg.height = trace.height;
  const TL = 64, TR = 16, TT = 16, TSPD = 160, TPED = 28;
  function drawTraceBg() {
    const c = traceBg.getContext('2d'), W = trace.width, pw = W - TL - TR;
    c.fillStyle = pal.paper; c.fillRect(0, 0, W, trace.height);
    const top = 120 / 3.6, y = v => TT + TSPD - (v / top) * TSPD, x = i => TL + (i / T.N) * pw;
    c.font = `400 18px ${pal.mono}`; c.textAlign = 'right'; c.textBaseline = 'middle';
    [0, 40, 80, 120].forEach(kmh => { c.fillStyle = pal.rule; c.fillRect(TL, Math.round(y(kmh / 3.6)), pw, 1); c.fillStyle = pal.muted; c.fillText(kmh, TL - 10, y(kmh / 3.6)); });
    c.save(); c.translate(16, TT + TSPD / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText('km/h', 0, 0); c.restore();
    // Throttle and brake strips
    const ty = TT + TSPD + 14, by = ty + TPED + 6;
    c.fillStyle = pal.muted; c.textAlign = 'right';
    c.fillText('thr', TL - 10, ty + TPED / 2); c.fillText('brk', TL - 10, by + TPED / 2);
    c.strokeStyle = pal.ink; c.lineWidth = 1; c.strokeRect(TL + 0.5, ty + 0.5, pw, TPED); c.strokeRect(TL + 0.5, by + 0.5, pw, TPED);
    for (let i = 0; i < T.N; i++) {
      const xx = x(i), w = pw / T.N + 0.6;
      if (sim.thr[i] > 0) { c.fillStyle = pal.ink; c.globalAlpha = 0.25 + 0.75 * sim.thr[i]; c.fillRect(xx, ty + TPED * (1 - sim.thr[i]), w, TPED * sim.thr[i]); }
      if (sim.brake[i] > 0) { c.globalAlpha = 1; c.fillStyle = pal.ink; for (let yy = 0; yy < TPED * sim.brake[i]; yy += 4) c.fillRect(xx, by + TPED - yy - 2, w, 2); }
    }
    c.globalAlpha = 1;
    c.strokeStyle = pal.ink; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath();
    for (let i = 0; i < T.N; i++) { const yy = y(sim.v[i]); if (i) c.lineTo(x(i), yy); else c.moveTo(x(i), yy); }
    c.stroke();
  }
  function drawTrace(i) {
    if (!traceBg.dataset.ok || traceBg.dataset.sim !== String(sim.grip) || traceBg.dataset.pal !== pal.ink) { drawTraceBg(); traceBg.dataset.ok = 1; traceBg.dataset.sim = String(sim.grip); traceBg.dataset.pal = pal.ink; }
    tctx.drawImage(traceBg, 0, 0);
    const pw = trace.width - TL - TR, xx = TL + (i / T.N) * pw;
    tctx.fillStyle = pal.ink; tctx.fillRect(Math.round(xx) - 1, TT - 6, 3, trace.height - TT);
    const y = TT + TSPD - (sim.v[i] * 3.6 / 120) * TSPD;
    tctx.beginPath(); tctx.arc(xx, y, 8, 0, Math.PI * 2); tctx.fillStyle = pal.paper; tctx.fill(); tctx.lineWidth = 3; tctx.strokeStyle = pal.ink; tctx.stroke();
  }

  // ---------- Friction circle ----------
  const gg = $('#tele-gg'), gctx = gg.getContext('2d'), ggTrail = [];
  function drawGG(lat, lon) {
    const W = gg.width, c = W / 2, r = W / 2 - 14, sc = r / 2;
    gctx.fillStyle = pal.paper; gctx.fillRect(0, 0, W, W);
    gctx.strokeStyle = pal.rule; gctx.lineWidth = 2;
    [1, 2].forEach(g => { gctx.beginPath(); gctx.arc(c, c, g * sc, 0, Math.PI * 2); gctx.stroke(); });
    gctx.fillStyle = pal.rule; gctx.fillRect(c - r, c, r * 2, 1); gctx.fillRect(c, c - r, 1, r * 2);
    gctx.fillStyle = pal.muted; gctx.font = `400 18px ${pal.mono}`; gctx.textAlign = 'left'; gctx.textBaseline = 'top';
    gctx.fillText('1g', c + sc + 4, c + 4); gctx.fillText('2g', c + 2 * sc - 26, c + 4);
    ggTrail.push([lat, lon]); if (ggTrail.length > 30) ggTrail.shift();
    gctx.fillStyle = pal.ink;
    ggTrail.forEach(([a, b], n) => { gctx.globalAlpha = (n + 1) / ggTrail.length * 0.6; gctx.fillRect(c + a * sc - 3, c - b * sc - 3, 6, 6); });
    gctx.globalAlpha = 1;
    gctx.beginPath(); gctx.arc(c + lat * sc, c - lon * sc, 10, 0, Math.PI * 2); gctx.fill();
  }

  // ---------- CAN log ----------
  const canEl = $('#t-can');
  const hex = n => (n & 255).toString(16).toUpperCase().padStart(2, '0');
  const u16 = n => { n = Math.max(0, Math.min(65535, Math.round(n))); return [n & 255, n >> 8]; };
  const s16 = n => { n = Math.max(-32768, Math.min(32767, Math.round(n))); if (n < 0) n += 65536; return [n & 255, n >> 8]; };
  function pushLog(html) {
    st.log.push(html); if (st.log.length > 5) st.log.shift();
    canEl.innerHTML = '<span class="dim">  time     id    data (hex)                decoded · example layout</span>\n' + st.log.join('\n');
  }
  function canFrame(ch) {
    const kinds = ['vcu', 'inv', 'bms', 'whl'], kind = kinds[st.canI++ % 4];
    let id, bytes, txt;
    if (kind === 'vcu') { const tq = ch.thr * 230 - ch.brk * 60; id = 0x0C0; bytes = [Math.round(ch.thr * 100), Math.round(ch.brk * 100), ...s16(tq * 10), 0, 0, 0, st.canI & 255]; txt = `VCU thr ${Math.round(ch.thr * 100)}% brk ${Math.round(ch.brk * 100)}% tq ${tq.toFixed(0)} Nm`; }
    if (kind === 'inv') { id = 0x1A5; bytes = [...u16(ch.rpm), ...u16(st.temp * 10), ...s16(ch.amps * 10), 0, 0]; txt = `INV ${Math.round(ch.rpm)} rpm ${st.temp.toFixed(1)}°C ${ch.amps.toFixed(0)} A`; }
    if (kind === 'bms') { id = 0x3B0; bytes = [...u16(ch.volts * 10), Math.round(st.soc * 200), Math.round(28 + (st.temp - 40) * 0.3), 0, 0, 0, 0]; txt = `BMS ${ch.volts.toFixed(1)} V soc ${(st.soc * 100).toFixed(1)}%`; }
    if (kind === 'whl') { const kmh = ch.v * 3.6, dk = 1 + ch.k * CAR.track / 2, dk2 = 1 - ch.k * CAR.track / 2; id = 0x4D0; bytes = [...u16(kmh * dk2 * 100), ...u16(kmh * dk * 100), ...u16(kmh * dk2 * 100), ...u16(kmh * dk * 100)]; txt = `WHL FL ${(kmh * dk2).toFixed(1)} FR ${(kmh * dk).toFixed(1)}`; }
    pushLog(`${st.time.toFixed(3).padStart(8)}  0x${id.toString(16).toUpperCase().padStart(3, '0')}  ${bytes.map(hex).join(' ')}  <span class="dim">${txt}</span>`);
  }

  // ---------- Loop ----------
  const els = {}; ['speed', 'rpm', 'volt', 'amps', 'soc', 'temp', 'thr', 'brk', 'thr-v', 'brk-v', 'lap', 'time', 'best', 'g', 'dist'].forEach(k => { els[k] = $('#t-' + k); });
  let raf = 0, prev = 0, palDirty = false;
  document.addEventListener('benos', e => { if (e.detail.type === 'prefs') palDirty = true; });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { palDirty = true; });
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0; prev = now;
    if (palDirty) { palDirty = false; drawStaticMap(); traceBg.dataset.ok = ''; }
    const sdt = st.playing ? dt * st.speed : 0;
    st.time += sdt;
    if (st.time >= sim.lapTime) {
      st.time -= sim.lapTime;
      st.best = st.best == null ? sim.lapTime : Math.min(st.best, sim.lapTime);
      B.emit('tele:lap', { lap: st.lap, time: sim.lapTime });
      pushLog(`<span class="dim">— lap ${st.lap} · ${sim.lapTime.toFixed(2)} s —</span>`);
      st.lap++;
    }
    const { i, f } = indexAt(st.time);
    const v = lerp(sim.v, i, f), thr = sim.thr[i], brk = sim.brake[i], power = sim.power[i];
    const ocv = CAR.cells * (3.35 + 0.8 * st.soc);
    const amps = power > 0 ? power / 0.93 / ocv : power * 0.35 / ocv;
    const volts = ocv - amps * CAR.rPack;
    st.soc = Math.max(0, st.soc - amps * volts * sdt / (CAR.packKWh * 3.6e6));
    st.temp += (Math.max(0, power) * 1.5e-5 - (st.temp - 38) * 0.02) * sdt;
    if (st.soc < 0.12) { st.soc = 1; pushLog('<span class="dim">— BMS: low charge, fresh pack fitted (demo) —</span>'); }
    const rpm = v / (2 * Math.PI * CAR.wheelR) * 60 * CAR.ratio;
    const lat = sim.alat[i] / G, lon = sim.along[i] / G;
    if (st.playing) { st.canT += sdt; while (st.canT > 0.05) { st.canT -= 0.05; canFrame({ thr, brk, rpm, amps, volts, v, k: T.k[i] }); } }

    els.speed.textContent = Math.round(v * 3.6);
    els.rpm.textContent = Math.round(rpm / 10) * 10;
    els.volt.textContent = volts.toFixed(0) + ' V';
    els.amps.textContent = (amps >= 0 ? '' : 'regen ') + Math.abs(amps).toFixed(0) + ' A';
    els.soc.textContent = (st.soc * 100).toFixed(1) + '%';
    els.temp.textContent = `motor ${st.temp.toFixed(0)} °C`;
    els.thr.style.width = thr * 100 + '%'; els['thr-v'].textContent = Math.round(thr * 100) + '%';
    els.brk.style.width = brk * 100 + '%'; els['brk-v'].textContent = Math.round(brk * 100) + '%';
    els.lap.textContent = st.lap; els.time.textContent = st.time.toFixed(2) + ' s';
    els.best.textContent = st.best == null ? '–' : st.best.toFixed(2) + ' s';
    els.g.textContent = Math.hypot(lat, lon).toFixed(2);
    els.dist.textContent = `${i} / ${T.N} m`;
    drawMap(i, f); drawTrace(i); drawGG(lat, lon);
  }
  const playBtn = $('#t-play');
  const setPlaying = p => { st.playing = p; playBtn.textContent = p ? 'Pause' : 'Play'; };
  playBtn.addEventListener('click', () => setPlaying(!st.playing));
  $$('[data-tspeed]').forEach(b => b.addEventListener('click', () => { st.speed = +b.dataset.tspeed; $$('[data-tspeed]').forEach(o => o.setAttribute('aria-pressed', String(o === b))); }));
  $$('[data-tgrip]').forEach(b => b.addEventListener('click', () => setGrip(+b.dataset.tgrip)));
  function start() { if (!sim) setGrip(1); if (!raf) { prev = 0; raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  win.addEventListener('winopen', () => { if (B.reduce) setPlaying(false); start(); });
  win.addEventListener('winclose', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (!win.hidden) start(); });
  B.telemetry = { simulate, track: T };
})();
