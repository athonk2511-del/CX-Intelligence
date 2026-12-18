// VERSI: LIVE33 (2026-12-18)
// GlobalXtreme BI — customer map on OpenStreetMap tiles (Leaflet).
// Points are painted on one canvas per redraw, so ~100k accounts stay fast.
const LV = '1.9.4';
let leaflet;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leaflet) return leaflet;
  leaflet = new Promise((res, rej) => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@' + LV + '/dist/leaflet.css'; document.head.appendChild(l);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@' + LV + '/dist/leaflet.js';
    s.onload = () => res(window.L); s.onerror = () => { leaflet = null; rej(new Error('Could not load the map library')); };
    document.head.appendChild(s);
  });
  return leaflet;
}
const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtDate = v => { if (v == null || v === '') return '—'; const d = v instanceof Date ? v : null; return d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : esc(v); };

// Fixed work-area grid. Web Mercator metres, corrected to true metres at 5°S, anchored at 95°E / 6°N
// so every cell keeps the same ID forever (independent of zoom, branch or filters).
const RE = 6378137, SEC = 1 / Math.cos(5 * Math.PI / 180);
const mx = lng => RE * lng * Math.PI / 180, my = lat => RE * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
const lngOf = x => x / RE * 180 / Math.PI, latOf = y => (2 * Math.atan(Math.exp(y / RE)) - Math.PI / 2) * 180 / Math.PI;
const X0 = mx(95), Y0 = my(6);
export function cellOf(lat, lng, size) { const s = size * SEC; return [Math.floor((mx(lng) - X0) / s), Math.floor((Y0 - my(lat)) / s)]; }
export function cellKey(lat, lng, size) { const c = cellOf(lat, lng, size); return c[0] + ',' + c[1]; }
export function cellBounds(c, r, size) { const s = size * SEC; return [[latOf(Y0 - (r + 1) * s), lngOf(X0 + c * s)], [latOf(Y0 - r * s), lngOf(X0 + (c + 1) * s)]]; }
const colName = c => { let n = c + 1, out = ''; while (n > 0) { const m = (n - 1) % 26; out = String.fromCharCode(65 + m) + out; n = Math.floor((n - 1) / 26); } return out; };
export function cellLabel(key) { const p = String(key).split(','); return colName(+p[0]) + '-' + (+p[1] + 1); }

// Technician marker animations, added to the page once.
function techCss() {
  if (typeof document === 'undefined' || document.getElementById('gx-tech-css')) return;
  const st = document.createElement('style'); st.id = 'gx-tech-css';
  st.textContent = [
    '.gx-tech{position:relative;width:22px;height:22px}',
    '.gx-tech-dot{position:absolute;inset:0;box-sizing:border-box;border-radius:50%;border:2px solid;display:flex;align-items:center;justify-content:center;font:700 8.5px/1 Inter,system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.35)}',
    '.gx-tech-on .gx-tech-dot{animation:gxBeat 1.4s ease-in-out infinite}',
    '.gx-tech-wave{position:absolute;inset:-2px;border-radius:50%;border:2px solid var(--gx-ring);animation:gxWave 1.4s ease-out infinite;pointer-events:none}',
    '@keyframes gxBeat{0%,40%,100%{transform:scale(1)}10%{transform:scale(1.22)}20%{transform:scale(1)}30%{transform:scale(1.14)}}',
    '@keyframes gxWave{0%{transform:scale(.9);opacity:.85}70%,100%{transform:scale(2.1);opacity:0}}',
    '.gx-siren{position:relative;width:34px;height:34px}',
    '.gx-siren-core{position:absolute;inset:3px;border-radius:50%;background:#D9483B;border:2px solid #FFFFFF;box-sizing:border-box;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #D9483B,0 2px 6px rgba(0,0,0,.45);animation:gxSiren .8s steps(1,end) infinite}',
    '.gx-siren-ring{position:absolute;inset:0;border-radius:50%;background:rgba(217,72,59,.45);animation:gxWave 1s ease-out infinite}',
    '@keyframes gxSiren{0%{background:#D9483B}50%{background:#7A1610}}',
    '.gx-locate-ring{animation:gxLoc 1.2s ease-in-out 4}',
    '@keyframes gxLoc{50%{stroke-opacity:.2}}',
    '.gx-dark-tiles{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.7)}',
    '@media (prefers-reduced-motion:reduce){.gx-tech-on .gx-tech-dot,.gx-tech-wave,.gx-siren-core,.gx-siren-ring,.gx-locate-ring{animation:none}}',
  ].join('\n');
  document.head.appendChild(st);
}
// Plus Code (Open Location Code) of a point, 10 digits (same as plusCode in gxdispatch.js).
const OLC = '23456789CFGHJMPQRVWX';
export function plusCode(lat, lng) {
  if (lat == null || lng == null || lat === '' || lng === '') return null;
  lat = +lat; lng = +lng;
  if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return null;
  lat = Math.min(Math.max(lat, -90), 90); lng = ((lng + 180) % 360 + 360) % 360 - 180;
  let a = Math.min(Math.floor((lat + 90) * 8000 + 1e-9), 180 * 8000 - 1), b = Math.floor((lng + 180) * 8000 + 1e-9), s = '';
  for (let i = 4; i >= 0; i--) { const p = Math.pow(20, i); s += OLC[Math.floor(a / p) % 20] + OLC[Math.floor(b / p) % 20]; }
  const full = s.slice(0, 8) + '+' + s.slice(8);
  return { full, short: full.slice(4) };
}
// Base maps to choose from (top right of every map). The choice is kept in this browser. No traffic layer: every traffic
// tile service needs a paid key (Google, TomTom, HERE).
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const BASES = [
  { id: 'street', name: 'Street (OSM)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', o: { maxZoom: 19, attribution: OSM_ATTR } },
  // Satellite photo with road and place names on top (Esri World Imagery, no key needed).
  { id: 'sat', name: 'Satellite', url: ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', o: { maxZoom: 19, maxNativeZoom: 18, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics' },
    labels: [ESRI + 'Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', ESRI + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'] },
  // Night: the same OSM map, darkened in the browser (class gx-dark-tiles in techCss).
  { id: 'dark', name: 'Dark / night', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', o: { maxZoom: 19, attribution: OSM_ATTR, className: 'gx-dark-tiles' } },
];
function addBases(L, map) {
  const layers = {}, by = {};
  if (!map.getPane('gxLabels')) { const p = map.createPane('gxLabels'); p.style.zIndex = 250; p.style.pointerEvents = 'none'; }
  BASES.forEach(b => {
    const t = L.tileLayer(b.url, { updateWhenZooming: false, keepBuffer: 4, ...b.o }), l = b.labels ? L.layerGroup([t].concat(b.labels.map(u => L.tileLayer(u, { pane: 'gxLabels', maxZoom: 19, maxNativeZoom: 18 })))) : t;
    layers[b.name] = l; by[b.id] = l; l._gxId = b.id;
  });
  let pick = 'street'; try { pick = localStorage.getItem('gx.map.base') || 'street'; } catch (e) {}
  (by[pick] || by.street).addTo(map);
  L.control.layers(layers, null, { position: 'topleft', collapsed: true }).addTo(map);
  map.on('baselayerchange', ev => { try { localStorage.setItem('gx.map.base', ev.layer._gxId || 'street'); } catch (e) {} });
}
export async function createMap(el, data, opts) {
  const L = await loadLeaflet();
  // The mouse wheel zooms at once again (2026-12-01): the IDS map now has its own view.
  const map = L.map(el, { zoomControl: true, worldCopyJump: false, minZoom: 4, scrollWheelZoom: true });
  // 2026-12-18: IDS cells, routes and rings are painted on one canvas instead of hundreds of SVG elements (smoother zoom/pan).
  const CV = L.canvas({ padding: 0.5, tolerance: 3 });
  // Tell the page when the map moves, so it can wait with redrawing the board until the move ends.
  if (opts && opts.onMove) { map.on('movestart zoomstart', () => opts.onMove(true)); map.on('moveend zoomend', () => opts.onMove(false)); }
  addBases(L, map);
  map.setView([-2.5, 117], 5);
  let F = { colorBy: 'status', status: [true, true, true], hide: {}, branch: -1, wd: [true, true, false], wdOnly: false, display: 'points', heatCat: 'all', heatR: 20, ptA: 1, heatA: 0.8, areaA: 1 };
  let hitX = new Float32Array(0), hitY = new Float32Array(0), hitI = new Int32Array(0), hitN = 0, radius = 2;
  const canvas = L.DomUtil.create('canvas', '');
  canvas.style.position = 'absolute'; canvas.style.pointerEvents = 'none';
  const pane = map.getPanes().overlayPane; pane.appendChild(canvas);
  const base = i => !F.hide[data.product[i]] && (F.branch < 0 || data.branch[i] === F.branch);
  const ringOn = i => data.wd[i] >= 0 && F.wd[data.wd[i]];
  const visible = i => base(i) && (F.wdOnly ? ringOn(i) : F.status[data.status[i]]);
  const colorOf = i => F.colorBy === 'status' ? data.statuses[data.status[i]].color : data.products[data.product[i]].color;
  const groupOf = i => F.colorBy === 'status' ? data.status[i] : data.product[i];
  // Heatmap: bin visible points per few pixels, stamp a blurred sprite per bin, then colourise by intensity.
  let heatCv = null, sprite = null, spriteR = 0;
  const pals = {};
  const rgbOf = c => { const k = document.createElement('canvas'); k.width = k.height = 1; const g = k.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return g.getImageData(0, 0, 1, 1).data; };
  function heatPal(color) {
    const key = color || '_';
    if (pals[key]) return pals[key];
    const k = document.createElement('canvas'); k.width = 256; k.height = 1;
    const g = k.getContext('2d'), gr = g.createLinearGradient(0, 0, 256, 0);
    if (color) {
      const c = rgbOf(color), m = (t, a) => 'rgb(' + [0, 1, 2].map(j => Math.round(c[j] + (t - c[j]) * a)).join(',') + ')';
      gr.addColorStop(0, m(255, 0.6)); gr.addColorStop(0.55, color); gr.addColorStop(1, m(0, 0.55));
    } else {
      gr.addColorStop(0, '#2F6FB3'); gr.addColorStop(0.35, '#13A08A'); gr.addColorStop(0.6, '#F2C230'); gr.addColorStop(0.82, '#E8730C'); gr.addColorStop(1, '#B42318');
    }
    g.fillStyle = gr; g.fillRect(0, 0, 256, 1);
    return (pals[key] = g.getImageData(0, 0, 256, 1).data);
  }
  function heatSpec() {
    const c = F.heatCat || 'all', n = +c.slice(1), inBr = i => F.branch < 0 || data.branch[i] === F.branch;
    if (c[0] === 's' && data.statuses[n]) return { pred: i => inBr(i) && !F.hide[data.product[i]] && data.status[i] === n, color: data.statuses[n].color };
    if (c[0] === 'w' && data.wdStatuses[n]) return { pred: i => inBr(i) && !F.hide[data.product[i]] && F.status[data.status[i]] && data.wd[i] === n, color: data.wdStatuses[n].color };
    if (c[0] === 'p' && data.products[n]) return { pred: i => inBr(i) && F.status[data.status[i]] && data.product[i] === n, color: data.products[n].color };
    return { pred: visible, color: null };
  }
  function drawHeat(ctx, sz) {
    const W = sz.x, H = sz.y; if (!W || !H) return;
    const r = Math.max(6, F.heatR || 20), cell = Math.max(2, Math.round(r / 4));
    if (spriteR !== r) {
      sprite = document.createElement('canvas'); sprite.width = sprite.height = r * 2;
      const g = sprite.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2); spriteR = r;
    }
    const cw = Math.ceil((W + 2 * r) / cell) + 1, ch = Math.ceil((H + 2 * r) / cell) + 1, bins = new Float32Array(cw * ch);
    const b = map.getBounds().pad(0.15), S = b.getSouth(), N = b.getNorth(), Wl = b.getWest(), E = b.getEast(), spec = heatSpec();
    for (let i = 0; i < data.count; i++) {
      const a = data.lat[i], o = data.lng[i];
      if (a < S || a > N || o < Wl || o > E || !spec.pred(i)) continue;
      const p = map.latLngToContainerPoint([a, o]);
      if (p.x < -r || p.y < -r || p.x > W + r || p.y > H + r) continue;
      bins[Math.floor((p.y + r) / cell) * cw + Math.floor((p.x + r) / cell)]++;
    }
    const nz = []; for (let k = 0; k < bins.length; k++) if (bins[k]) nz.push(bins[k]);
    if (!nz.length) return;
    nz.sort((x, y) => x - y);
    const max = Math.max(1, nz[Math.floor(nz.length * 0.97)]);
    if (!heatCv) heatCv = document.createElement('canvas');
    heatCv.width = W; heatCv.height = H;
    const hc = heatCv.getContext('2d'); hc.clearRect(0, 0, W, H);
    for (let k = 0; k < bins.length; k++) {
      const v = bins[k]; if (!v) continue;
      hc.globalAlpha = Math.min(1, Math.max(0.06, v / max));
      hc.drawImage(sprite, (k % cw) * cell - r + cell / 2 - r, Math.floor(k / cw) * cell - r + cell / 2 - r);
    }
    const img = hc.getImageData(0, 0, W, H), d = img.data, pal = heatPal(spec.color);
    for (let j = 0; j < d.length; j += 4) {
      const a = d[j + 3]; if (!a) continue;
      const o = a * 4; d[j] = pal[o]; d[j + 1] = pal[o + 1]; d[j + 2] = pal[o + 2]; d[j + 3] = Math.min(255, a * 1.6);
    }
    hc.putImageData(img, 0, 0);
    ctx.globalAlpha = F.heatA == null ? 0.8 : F.heatA; ctx.drawImage(heatCv, 0, 0, W, H); ctx.globalAlpha = 1;
  }
  let G = { size: 1000, show: true, cells: {}, teams: {}, focus: null, edit: null }, onPaint = null, painting = null;

  function drawGrid(ctx, sz) {
    const s = G.size * SEC, b = map.getBounds(), ctr = b.getCenter();
    const c0 = Math.floor((mx(b.getWest()) - X0) / s), c1 = Math.floor((mx(b.getEast()) - X0) / s);
    const r0 = Math.floor((Y0 - my(b.getNorth())) / s), r1 = Math.floor((Y0 - my(b.getSouth())) / s);
    const X = c => map.latLngToContainerPoint([ctr.lat, lngOf(X0 + c * s)]).x;
    const Y = r => map.latLngToContainerPoint([latOf(Y0 - r * s), ctr.lng]).y;
    const px = X(c0 + 1) - X(c0), aA = F.areaA == null ? 1 : F.areaA;
    if (aA <= 0) return;
    const inView = [];
    for (const k in G.cells) {
      const t = G.teams[G.cells[k]]; if (!t) continue;
      const p = k.split(','), c = +p[0], r = +p[1];
      if (c < c0 || c > c1 || r < r0 || r > r1) continue;
      inView.push([c, r, G.cells[k], t]);
    }
    // Team fills, then team borders on edges where the neighbour belongs to another team (or none).
    inView.forEach(([c, r, id, t]) => {
      ctx.globalAlpha = (G.focus == null ? 0.22 : G.focus === id ? 0.34 : 0.1) * aA;
      ctx.fillStyle = t.color; const x = X(c), y = Y(r);
      ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(X(c + 1) - x) + 1, Math.ceil(Y(r + 1) - y) + 1);
    });
    if (G.show && px >= 5) {
      ctx.globalAlpha = (px >= 24 ? 0.22 : 0.12) * aA; ctx.strokeStyle = '#1F1F1D'; ctx.lineWidth = 1; ctx.beginPath();
      for (let c = c0; c <= c1 + 1; c++) { const x = Math.round(X(c)) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, sz.y); }
      for (let r = r0; r <= r1 + 1; r++) { const y = Math.round(Y(r)) + 0.5; ctx.moveTo(0, y); ctx.lineTo(sz.x, y); }
      ctx.stroke();
    }
    ctx.globalAlpha = aA; ctx.lineWidth = px >= 12 ? 2 : 1.2;
    inView.forEach(([c, r, id, t]) => {
      const x0 = X(c), x1 = X(c + 1), y0 = Y(r), y1 = Y(r + 1), nb = (dc, dr) => G.cells[(c + dc) + ',' + (r + dr)] !== id;
      ctx.strokeStyle = t.color; ctx.beginPath();
      if (nb(0, -1)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
      if (nb(0, 1)) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
      if (nb(-1, 0)) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
      if (nb(1, 0)) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
      ctx.stroke();
    });
    if (G.show && px >= 64) {
      ctx.font = "500 10px 'IBM Plex Mono',monospace"; ctx.textBaseline = 'top';
      for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
        const k = c + ',' + r, t = G.teams[G.cells[k]], x = X(c) + 5, y = Y(r) + 5;
        ctx.globalAlpha = 0.75 * aA; ctx.fillStyle = '#3A3A37'; ctx.fillText(cellLabel(k), x, y);
        if (t && px >= 90) { ctx.globalAlpha = aA; ctx.fillStyle = t.color; ctx.font = "600 11px 'IBM Plex Sans',system-ui,sans-serif"; ctx.fillText(t.name, x, y + 14); ctx.font = "500 10px 'IBM Plex Mono',monospace"; }
      }
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    const sz = map.getSize(), dpr = window.devicePixelRatio || 1;
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    canvas.style.width = sz.x + 'px'; canvas.style.height = sz.y + 'px';
    canvas.width = Math.round(sz.x * dpr); canvas.height = Math.round(sz.y * dpr);
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, sz.x, sz.y);
    drawGrid(ctx, sz);
    if (F.display !== 'points') drawHeat(ctx, sz);
    if (F.display === 'heat') { hitN = 0; return; }
    const pA = F.ptA == null ? 1 : F.ptA;
    const z = map.getZoom();
    radius = z < 9 ? 1.3 : z < 11 ? 1.8 : z < 13 ? 2.6 : z < 15 ? 3.6 : 5;
    const b = map.getBounds().pad(0.05), S = b.getSouth(), N = b.getNorth(), W = b.getWest(), E = b.getEast();
    const groups = new Map();
    for (let i = 0; i < data.count; i++) {
      const a = data.lat[i], o = data.lng[i];
      if (a < S || a > N || o < W || o > E || !visible(i)) continue;
      const g = groupOf(i); let arr = groups.get(g); if (!arr) groups.set(g, arr = []); arr.push(i);
    }
    // Status: terminated underneath, blocked on top. Package: biggest group underneath.
    const order = F.colorBy === 'status' ? [2, 0, 1].filter(g => groups.has(g)) : [...groups.keys()].sort((x, y) => groups.get(y).length - groups.get(x).length);
    let total = 0; groups.forEach(a => { total += a.length; });
    if (hitX.length < total) { hitX = new Float32Array(total); hitY = new Float32Array(total); hitI = new Int32Array(total); }
    hitN = 0;
    const r = radius, big = r >= 2.5;
    ctx.globalAlpha = (big ? 0.85 : 0.75) * pA;
    order.forEach(g => {
      const ids = groups.get(g);
      ctx.fillStyle = colorOf(ids[0]); ctx.beginPath();
      for (const i of ids) {
        const p = map.latLngToContainerPoint([data.lat[i], data.lng[i]]);
        if (big) { ctx.moveTo(p.x + r, p.y); ctx.arc(p.x, p.y, r, 0, 6.2832); } else ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
        hitX[hitN] = p.x; hitY[hitN] = p.y; hitI[hitN] = i; hitN++;
      }
      ctx.fill();
      if (z >= 14) { ctx.globalAlpha = pA; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 0.75; ctx.stroke(); ctx.globalAlpha = 0.85 * pA; }
    });
    // Wiredown overlay: hollow rings drawn above every dot, closed first so open stays on top.
    const rr = Math.max(r + 2.5, 4), rings = [[], [], []];
    for (let i = 0; i < data.count; i++) {
      const a = data.lat[i], o = data.lng[i];
      if (a < S || a > N || o < W || o > E || !ringOn(i) || !base(i)) continue;
      rings[data.wd[i]].push(i);
    }
    ctx.globalAlpha = pA; ctx.lineWidth = z < 11 ? 1.4 : 2;
    [2, 1, 0].forEach(s => {
      if (!rings[s].length) return;
      ctx.strokeStyle = data.wdStatuses[s].color; ctx.beginPath();
      for (const i of rings[s]) {
        const p = map.latLngToContainerPoint([data.lat[i], data.lng[i]]);
        ctx.moveTo(p.x + rr, p.y); ctx.arc(p.x, p.y, rr, 0, 6.2832);
        if (!visible(i)) { if (hitN >= hitX.length) { const g = n => { const x = new (n.constructor)(n.length * 2 + 16); x.set(n); return x; }; hitX = g(hitX); hitY = g(hitY); hitI = g(hitI); } hitX[hitN] = p.x; hitY[hitN] = p.y; hitI[hitN] = i; hitN++; }
      }
      ctx.stroke();
    });
  }
  function hit(pt) {
    const lim = (radius + 5) ** 2; let best = -1, bd = lim;
    for (let k = hitN - 1; k >= 0; k--) { const dx = hitX[k] - pt.x, dy = hitY[k] - pt.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = hitI[k]; } }
    return best;
  }
  map.on('moveend zoomend resize viewreset', draw);
  map.on('zoomstart', () => { canvas.style.opacity = 0; });
  map.on('zoomend', () => { canvas.style.opacity = 1; });
  let raf = 0;
  map.on('mousemove', e => { if (G.edit || raf) return; raf = requestAnimationFrame(() => { raf = 0; el.style.cursor = hit(e.containerPoint) >= 0 ? 'pointer' : ''; }); });
  map.on('click', e => { if (G.edit) return; if (focus) setFocus(null); const i = hit(e.containerPoint); if (i >= 0) { openAt(i); return; } if (adm && adm.onClick) { const a = adm.areas.find(x => adm.contains(x, e.latlng.lat, e.latlng.lng)); if (a) adm.onClick(a.code, e.latlng); } });
  map.createPane('gxAdmin').style.zIndex = 350; map.getPane('gxAdmin').style.pointerEvents = 'none';
  let adm = null, admLayer = null, admKey = null;
  function drawAdmin(a) {
    if (admLayer) { map.removeLayer(admLayer); admLayer = null; }
    adm = a; if (!a || !a.show) return;
    admLayer = L.layerGroup().addTo(map);
    const label = a.areas.length <= 90;
    a.areas.forEach(x => {
      const sel = x.code === a.sel || x.code === a.hi;
      if (sel) L.geoJSON(x.fill, { pane: 'gxAdmin', interactive: false, style: { stroke: false, fillColor: '#1F1F1D', fillOpacity: 0.08 } }).addTo(admLayer);
      const ly = L.geoJSON(x.geometry, { pane: 'gxAdmin', interactive: false, style: { color: sel ? '#1F1F1D' : '#3A3A37', weight: sel ? 2.5 : 1, opacity: sel ? 1 : 0.7, fill: false } }).addTo(admLayer);
      if (label && (!a.sel || sel)) L.tooltip({ permanent: true, direction: 'center', className: 'gx-adm-label', interactive: false }).setLatLng(x.center).setContent(esc(x.name.replace(/^(Kel|Kec|Kab|Kota|Desa)\.?\s+/i, ''))).addTo(admLayer);
    });
    if (a.parent) L.geoJSON(a.parent, { pane: 'gxAdmin', interactive: false, style: { color: '#1F1F1D', weight: 2, opacity: 0.9, fill: false, dashArray: '6 4' } }).addTo(admLayer);
  }
  if (!document.getElementById('gx-adm-css')) { const s = document.createElement('style'); s.id = 'gx-adm-css'; s.textContent = '.gx-adm-label{background:rgba(255,255,255,.82);border:0;box-shadow:none;padding:1px 4px;border-radius:2px;font:500 10.5px \'IBM Plex Sans\',system-ui,sans-serif;color:#1F1F1D;white-space:nowrap}.gx-adm-label:before{display:none}'; document.head.appendChild(s); }
  let pRaf = 0;
  const redrawSoon = () => { if (!pRaf) pRaf = requestAnimationFrame(() => { pRaf = 0; draw(); }); };
  function paintAt(ev) {
    const ll = map.containerPointToLatLng(map.mouseEventToContainerPoint(ev)), cr = cellOf(ll.lat, ll.lng, G.size), k0 = cr.join(',');
    if (painting.last === k0) return; painting.last = k0;
    const n = (G.edit.brush - 1) / 2, v = G.edit.erase ? null : G.edit.team;
    for (let dc = -n; dc <= n; dc++) for (let dr = -n; dr <= n; dr++) {
      const k = (cr[0] + dc) + ',' + (cr[1] + dr);
      if ((G.cells[k] || null) === v) continue;
      if (v) G.cells[k] = v; else delete G.cells[k];
      painting.changes[k] = v;
    }
    redrawSoon();
  }
  const onDown = ev => {
    if (!G.edit || ev.button !== 0 || ev.target.closest('.leaflet-control')) return;
    painting = { changes: {}, last: null }; el.setPointerCapture(ev.pointerId); ev.preventDefault(); ev.stopPropagation(); paintAt(ev);
  };
  const onMove = ev => { if (painting) paintAt(ev); };
  const onUp = () => { if (!painting) return; const ch = painting.changes; painting = null; if (Object.keys(ch).length && onPaint) onPaint(ch); };
  el.addEventListener('pointerdown', onDown, true); el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp);
  function gridRows(i) {
    const row = (k, v) => '<div style="display:flex;justify-content:space-between;gap:16px"><span style="color:#5F5F5B">' + k + '</span><span style="text-align:right">' + v + '</span></div>';
    const k = cellKey(data.lat[i], data.lng[i], G.size), t = G.teams[G.cells[k]];
    return row('Grid cell', esc(cellLabel(k))) + row('Work area', t ? '<span style="color:' + t.color + ';font-weight:600">' + esc(t.name) + '</span>' : 'Unassigned');
  }
  // Coordinates and a link that opens the same point in Google Maps, to compare the pin with Google (2026-12-04).
  function gmapRow(lat, lng, area) {
    const ll = (+lat).toFixed(6) + ',' + (+lng).toFixed(6), pc = plusCode(lat, lng);
    const pcRow = pc ? '<div style="display:flex;justify-content:space-between;gap:16px"><span style="color:#5F5F5B">Plus Code</span><span title="' + pc.full + '" style="color:#1F1F1D;font:600 11.5px \'IBM Plex Mono\',monospace;text-align:right;user-select:all">' + esc(pc.short + (area ? ' ' + area : '')) + '</span></div>' : '';
    return pcRow + '<div style="border-top:1px solid #DCDCD8;margin:4px 0 1px"></div><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span style="font:500 11px \'IBM Plex Mono\',monospace;color:#5F5F5B">' + ll +
      '</span><a href="https://www.google.com/maps?q=' + ll + '" target="_blank" rel="noopener noreferrer" style="color:#1F5FBF;font-weight:600;white-space:nowrap">Buka di Google Maps ↗</a></div>';
  }
  function openAt(i) {
    const st = data.statuses[data.status[i]], pr = data.products[data.product[i]];
    const row = (k, v) => '<div style="display:flex;justify-content:space-between;gap:16px"><span style="color:#5F5F5B">' + k + '</span><span style="text-align:right">' + v + '</span></div>';
    const head = '<div style="font:600 13px \'IBM Plex Sans\',system-ui,sans-serif;color:#1F1F1D;margin-bottom:6px">';
    const base = row('CID', esc(data.cid[i])) + row('UID', esc(data.uid[i] || '—')) + row('Status', '<span style="color:' + st.color + ';font-weight:600">' + esc(st.key) + '</span>') + row('Package', esc(pr.key)) + row('Branch', esc(data.branches[data.branch[i]]));
    const w = data.wdInfo[i];
    const wdRows = w ? '<div style="border-top:1px solid #DCDCD8;margin:4px 0 1px"></div>' + row('Wiredown WO', '<span style="color:' + data.wdStatuses[w.state].color + ';font-weight:600">' + esc(data.wdStatuses[w.state].key) + '</span>')
      + row('Latest WO', esc(w.wo)) + row('WO date', w.t ? new Date(w.t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—') + (w.n > 1 ? row('Wiredown WOs', esc(w.n)) : '') : '';
    const wrap = h => '<div style="font:400 12px \'IBM Plex Sans\',system-ui,sans-serif;color:#1F1F1D;min-width:220px;display:flex;flex-direction:column;gap:3px">' + h + '</div>';
    const popup = L.popup({ maxWidth: 320 }).setLatLng([data.lat[i], data.lng[i]])
      .setContent(wrap(head + esc(data.name[i] || 'Customer') + '</div>' + base + row('Plan', esc(data.variant[i] || '—')) + row('Area', esc(data.area[i] || '—')) + gridRows(i) + wdRows + gmapRow(data.lat[i], data.lng[i], data.area[i]))).openOn(map);
    return popup;
  }
  let ring = null;
  const techLayer = L.layerGroup().addTo(map), routeLayer = L.layerGroup().addTo(map), techMarkers = new Map();
  let replayM = null, onTech = null, routeKey = null;
  const planLayer = L.layerGroup().addTo(map); let planKey = null;
  // Focus (2026-12-05): a click on a technician or a WO pin keeps that team (technician, its WO and its route) clear and
  // fades every other team, so you see where the team is and which WO it still has. Click it again, click an empty spot
  // of the map or the x in the label to see everything again.
  const DIM = 0.2;
  let planItems = [], focus = null, focusCtl = null, techTeam = new Map();
  const tagged = (ly, team, tech) => { planItems.push({ ly, team, tech }); return ly; };
  const inFocus = it => !focus || (it.team != null && it.team === focus.team) || (it.tech != null && it.tech === focus.tech);
  const fade = (ly, on) => {
    if (ly.setOpacity) { ly.setOpacity(on ? 1 : DIM); return; }
    if (ly.setStyle) {
      if (!ly._gxBase) ly._gxBase = { opacity: ly.options.opacity, fillOpacity: ly.options.fillOpacity };
      ly.setStyle(on ? ly._gxBase : { opacity: (ly._gxBase.opacity ?? 1) * DIM, fillOpacity: (ly._gxBase.fillOpacity ?? 0.2) * DIM });
    }
  };
  const applyFocus = () => {
    planItems.forEach(it => fade(it.ly, inFocus(it)));
    techMarkers.forEach((mk, id) => fade(mk, inFocus({ team: techTeam.get(id), tech: id })));
    if (focus && !focusCtl) {
      focusCtl = L.control({ position: 'bottomleft' });
      focusCtl.onAdd = () => {
        const d = L.DomUtil.create('div', '');
        d.style.cssText = 'display:flex;align-items:center;gap:8px;padding:5px 6px 5px 12px;background:#1F1F1D;color:#FFFFFF;border-radius:999px;font:600 12px \'IBM Plex Sans\',system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.35)';
        L.DomEvent.disableClickPropagation(d);
        d.addEventListener('click', ev => { if (ev.target.closest('[data-unfocus]')) setFocus(null); });
        return d;
      };
      focusCtl.addTo(map);
    }
    if (!focus && focusCtl) { focusCtl.remove(); focusCtl = null; }
    if (focus && focusCtl) focusCtl.getContainer().innerHTML = '<span style="width:10px;height:10px;border-radius:50%;background:' + esc(focus.color || '#F9C900') + ';border:1.5px solid #FFFFFF"></span><span>Fokus: ' + esc(focus.label) + '</span>' +
      '<button type="button" data-unfocus aria-label="Show all teams again" title="Tampilkan semua lagi" style="width:24px;height:24px;border:0;border-radius:50%;background:#3A3A37;color:#FFFFFF;font:600 13px system-ui;cursor:pointer;line-height:24px;padding:0">✕</button>';
  };
  const setFocus = f => {
    if (f && focus && f.team === focus.team && f.tech === focus.tech) f = null;   // the same click again: back to all
    focus = f; applyFocus();
  };
  const initials = n => String(n || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  // A tracker of an IDS team is filled with the team colour. Names and phone details are in the tooltip only.
  // 2026-12-04: online = heartbeat pulse; stale = still, a little faded; offline = grey and see-through; an open technician
  // alarm (stopped too long at a WO, or away from any WO during working hours) = red flashing siren.
  techCss();
  const SIREN = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#FFFFFF" d="M12 5a6 6 0 0 0-6 6v5h12v-5a6 6 0 0 0-6-6zm-8 13h16v3H4zM11 1h2v3h-2zM3.2 4.6l1.4-1.4 2.1 2.1-1.4 1.4zm14.1.7 2.1-2.1 1.4 1.4-2.1 2.1z"/><rect x="10.3" y="8" width="3.4" height="6" rx="1.2" fill="#D9483B"/></svg>';
  const techIcon = (d, sel, colors) => {
    if (d.alarm) return L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17],
      html: '<div class="gx-siren" title="' + esc(d.alarm) + '"><span class="gx-siren-ring"></span><span class="gx-siren-core">' + SIREN + '</span></div>' });
    const off = d.state === 'offline', stale = d.state === 'stale';
    const ring = off ? '#9A9A95' : colors[d.state] || '#9A9A95', bg = off ? '#B8B8B3' : sel ? '#1F1F1D' : d.fill || '#FFFFFF', fg = off ? '#FFFFFF' : sel || d.fill ? '#FFFFFF' : '#1F1F1D';
    return L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11],
      html: '<div class="gx-tech' + (d.state === 'online' ? ' gx-tech-on' : '') + '" style="--gx-ring:' + ring + ';opacity:' + (off ? 0.45 : stale ? 0.85 : 1) + '">' +
        (d.state === 'online' ? '<span class="gx-tech-wave"></span>' : '') +
        '<span class="gx-tech-dot" style="border-color:' + ring + ';background:' + bg + ';color:' + fg + '">' + esc(initials(d.name)) + '</span></div>' });
  };
  const ago = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 1 ? 'baru saja' : m < 60 ? m + ' menit lalu' : m < 1440 ? Math.floor(m / 60) + ' jam' + (m % 60 ? ' ' + m % 60 + ' menit' : '') + ' lalu' : Math.floor(m / 1440) + ' hari lalu'; };
  // Tooltip of a technician: name, team, battery and charger, phone, age of the position.
  const techTip = d => {
    const low = d.battery != null && d.battery <= 20 && d.charging !== true, L = ['<b>' + esc(d.name) + '</b>' + (d.tag && d.tag !== d.name ? ' · ' + esc(d.tag) : '')];
    if (d.battery != null) L.push('Baterai ' + (low ? '<b style="color:#C92A2A">' + esc(d.battery) + '%</b>' : esc(d.battery) + '%') + (d.charging === true ? ' · sedang di-charge' : d.charging === false ? ' · tidak di-charge' : ''));
    else if (d.charging != null) L.push(d.charging ? 'Sedang di-charge' : 'Tidak di-charge');
    if (d.model) L.push('Device: ' + esc(d.model));
    if (d.last) L.push('Posisi ' + ago(Date.now() - d.last) + (d.state ? ' · ' + esc(d.state) : ''));
    return L.join('<br>');
  };
  // mark: 'done' = checked out (grey, 20 % opacity, green tick); 'revisit' = visited but the customer asks to reschedule.
  const woIcon = (n, color, mark) => {
    const done = mark === 'done', rv = mark === 'revisit';
    const bg = done ? 'rgba(140,140,136,.2)' : rv ? '#FCC419' : color, fg = done ? 'rgba(31,31,29,.45)' : rv ? '#1F1F1D' : '#FFFFFF', bd = done ? 'rgba(31,31,29,.25)' : '#1F1F1D';
    const badge = (c, t, txt) => '<span style="position:absolute;right:-7px;top:-7px;width:12px;height:12px;border-radius:50%;background:' + c + ';border:1.5px solid #FFFFFF;color:' + t + ';font:700 8px sans-serif;line-height:12px;text-align:center">' + txt + '</span>';
    return L.divIcon({
      className: '', iconSize: [20, 20], iconAnchor: [10, 10],
      html: '<div style="position:relative;width:20px;height:20px;box-sizing:border-box;border-radius:3px;border:2px solid ' + bd + ';background:' + bg + ';color:' + fg + ';display:flex;align-items:center;justify-content:center;font:600 10px \'IBM Plex Mono\',monospace">' + n +
        (done ? badge('#2B8A3E', '#FFFFFF', '✓') : rv ? badge('#1F1F1D', '#FCC419', '↻') : '') + '</div>',
    });
  };
  function fit() {
    const la = [], lo = [];
    for (let i = 0; i < data.count; i++) if (visible(i)) { la.push(data.lat[i]); lo.push(data.lng[i]); }
    if (!la.length) return;
    la.sort((a, b) => a - b); lo.sort((a, b) => a - b);
    const q = (arr, p) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(p * (arr.length - 1))))];
    map.fitBounds([[q(la, 0.01), q(lo, 0.01)], [q(la, 0.99), q(lo, 0.99)]], { padding: [24, 24], maxZoom: 14 });
  }
  draw();
  return {
    set(next) { F = { ...F, ...next }; if (next.fit) fit(); draw(); },
    find(q) {
      const s = String(q || '').trim().toLowerCase(); if (!s) return -1;
      for (let i = 0; i < data.count; i++) if (String(data.cid[i]) === s || String(data.uid[i] || '').toLowerCase() === s) return i;
      return -1;
    },
    focus(i) {
      const ll = [data.lat[i], data.lng[i]];
      if (ring) ring.remove();
      ring = L.circleMarker(ll, { radius: 11, color: '#1F1F1D', weight: 2, fill: false, interactive: false }).addTo(map);
      map.setView(ll, Math.max(map.getZoom(), 17));
      setTimeout(() => openAt(i), 300);
    },
    setTechs(list, o) {
      onTech = o.onClick;
      if (!o.show) { techLayer.clearLayers(); techMarkers.clear(); return; }
      const seen = new Set();
      list.forEach(d => {
        if (d.lat == null) return;
        seen.add(d.id);
        const sel = o.sel === d.id, sig = d.state + '|' + sel + '|' + d.name + '|' + (d.fill || '') + '|' + (d.alarm || '');
        let mk = techMarkers.get(d.id);
        if (!mk) {
          mk = L.marker([d.lat, d.lng], { icon: techIcon(d, sel, o.colors), zIndexOffset: d.alarm ? 3000 : sel ? 2000 : 1000 }).addTo(techLayer);
          mk.bindTooltip(techTip(d), { direction: 'top', offset: [0, -11] });
          mk.on('click', () => { const dv = mk._gxDev || d; setFocus(dv.team != null ? { team: dv.team, label: dv.tag || dv.name, color: dv.fill } : { tech: dv.id, label: dv.name, color: '#F9C900' }); onTech && onTech(dv.id); });
          mk._sig = sig; techMarkers.set(d.id, mk);
        } else {
          mk.setLatLng([d.lat, d.lng]);
          const tip = techTip(d); if (mk._tip !== tip) { mk.setTooltipContent(tip); mk._tip = tip; }
          if (mk._sig !== sig) { mk.setIcon(techIcon(d, sel, o.colors)); mk.setZIndexOffset(d.alarm ? 3000 : sel ? 2000 : 1000); mk._sig = sig; }
        }
      });
      techMarkers.forEach((mk, id) => { if (!seen.has(id)) { techLayer.removeLayer(mk); techMarkers.delete(id); } });
      list.forEach(d => { const mk = techMarkers.get(d.id); if (mk) { mk._gxDev = d; techTeam.set(d.id, d.team); } });
      if (focus) applyFocus();
    },
    showRoute(r) {
      const k = r ? r.key : null;
      if (k === routeKey) return;
      routeKey = k; routeLayer.clearLayers();
      if (!r || !r.points.length) return;
      const ll = r.points.map(p => [p.lat, p.lng]);
      L.polyline(ll, { renderer: CV, color: '#FFFFFF', weight: 6, opacity: 0.9, interactive: false }).addTo(routeLayer);
      L.polyline(ll, { renderer: CV, color: '#1F1F1D', weight: 3, opacity: 0.85, interactive: false }).addTo(routeLayer);
      r.wos.forEach((w, n) => {
        if (w.lat == null) return;
        L.circle([w.lat, w.lng], { radius: r.radius, color: r.colors[w.type] || '#1F1F1D', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(routeLayer);
        L.marker([w.lat, w.lng], { icon: woIcon(n + 1, r.colors[w.type] || '#1F1F1D'), zIndexOffset: 500 })
          .bindTooltip(esc(w.wo) + ' · ' + esc(w.name || w.cid), { direction: 'top', offset: [0, -10] }).addTo(routeLayer);
      });
      if (r.fit) map.fitBounds(L.latLngBounds(ll), { padding: [40, 40], maxZoom: 16 });
    },
    setReplay(p) {
      if (!p) { if (replayM) { replayM.remove(); replayM = null; } return; }
      if (!replayM) replayM = L.circleMarker([p.lat, p.lng], { radius: 8, color: '#1F1F1D', weight: 2, fillColor: '#F2C230', fillOpacity: 1, interactive: false }).addTo(map);
      else replayM.setLatLng([p.lat, p.lng]);
    },
    setGrid(g, cb) {
      onPaint = cb;
      G = { size: g.size, show: g.show, cells: { ...g.cells }, teams: g.teams, focus: g.focus, edit: g.edit };
      if (G.edit) { map.dragging.disable(); map.doubleClickZoom.disable(); el.style.cursor = 'crosshair'; }
      else { map.dragging.enable(); map.doubleClickZoom.enable(); el.style.cursor = ''; }
      draw();
    },
    fitCells(keys) {
      if (!keys.length) return;
      let b = null;
      keys.forEach(k => { const p = k.split(','), cb = cellBounds(+p[0], +p[1], G.size); b = b ? b.extend(cb) : L.latLngBounds(cb); });
      map.fitBounds(b, { padding: [40, 40], maxZoom: 16 });
    },
    setAdmin(a) {
      const k = a ? [a.key, a.sel, a.hi, a.show].join('|') : null;
      if (a && adm) adm.onClick = a.onClick;
      if (k === admKey) return; admKey = k; drawAdmin(a);
      if (a && a.fit && a.show) { const fb = L.geoJSON({ type: 'FeatureCollection', features: a.areas.filter(x => !a.sel || x.code === a.sel).map(x => ({ type: 'Feature', geometry: x.fill })) }).getBounds(); if (fb.isValid()) map.fitBounds(fb, { padding: [30, 30], maxZoom: 15 }); }
    },
    adminPopup(latlng, html, onAction) {
      const p = L.popup({ maxWidth: 340, minWidth: 260 }).setLatLng(latlng).setContent(html).openOn(map);
      const box = p.getElement();
      if (box) box.addEventListener('click', ev => { const b = ev.target.closest('[data-adm-act]'); if (b) { map.closePopup(p); onAction && onAction(b.getAttribute('data-adm-act')); } });
      return p;
    },
    // IDS dispatch plan: 3 km cells with jobs, one coloured route per team from the base, deferred jobs as rings.
    setPlan(p) {
      const k = p ? p.key : null;
      if (k === planKey) return;
      planKey = k; planLayer.clearLayers(); planItems = [];
      if (!p) { if (focus) setFocus(null); return; }
      const BS = p.bases || [p.base], all = BS.map(b => [b.lat, b.lng]);
      p.cells.forEach(c => {
        const q = c.key.split(','), b = cellBounds(+q[0], +q[1], p.size);
        tagged(L.rectangle(b, { renderer: CV, color: c.color, weight: 1.2, opacity: 0.9 * Math.min(1, (p.cellA ?? 0.36) * 2.5), fillColor: c.color, fillOpacity: p.cellA ?? 0.36 })
          .bindTooltip(c.tip.map(esc).join('<br>'), { sticky: true, direction: 'top' }).addTo(planLayer), null);
        if (c.rank <= 40) tagged(L.marker([(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2], { interactive: false, zIndexOffset: 400, icon: L.divIcon({ className: '', iconSize: [34, 16], iconAnchor: [17, 8],
          html: '<div style="text-align:center;font:600 10.5px \'IBM Plex Mono\',ui-monospace,monospace;color:#FFFFFF;background:' + c.color + ';border:1px solid #FFFFFF;border-radius:3px;line-height:14px">#' + c.rank + '</div>' }) }).addTo(planLayer), null);
      });
      p.teams.forEach(t => {
        const ll = t.line;
        if (ll) {
          tagged(L.polyline(ll, { renderer: CV, color: '#FFFFFF', weight: 6, opacity: 0.85 * (p.routeA ?? 1), interactive: false }).addTo(planLayer), t.n);
          tagged(L.polyline(ll, { renderer: CV, color: t.color, weight: 3, opacity: 0.95 * (p.routeA ?? 1), interactive: false }).addTo(planLayer), t.n);
        }
        t.pts.forEach((x, n) => {
          all.push([x.lat, x.lng]);
          const mk = L.marker([x.lat, x.lng], { icon: woIcon(n + 1, t.color, x.mark), zIndexOffset: x.mark === 'done' ? 500 : x.mark ? 650 : 600 }).bindTooltip(esc(x.title), { direction: 'top', offset: [0, -10] }).addTo(planLayer);
          mk.on('click', () => setFocus({ team: t.n, label: t.label, color: t.color }));
          tagged(mk, t.n);
        });
      });
      p.next.forEach(x => { all.push([x.lat, x.lng]); tagged(L.circleMarker([x.lat, x.lng], { renderer: CV, radius: 6, color: '#D9480F', weight: 2.5, fillColor: '#FFFFFF', fillOpacity: 1 }).bindTooltip(esc(x.title), { direction: 'top' }).addTo(planLayer), null); });
      // Mass outages: red warning marker ringed in the team colour, dashed circle = the area that checks the team in/out.
      (p.mass || []).forEach(o => {
        all.push([o.lat, o.lng]);
        if (o.live && o.r > 0) tagged(L.circle([o.lat, o.lng], { renderer: CV, radius: o.r, color: '#B42318', weight: 1.5, dashArray: '5 4', fillColor: '#B42318', fillOpacity: 0.08, interactive: false }).addTo(planLayer), o.team);
        tagged(L.marker([o.lat, o.lng], { zIndexOffset: 900, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15],
          html: '<div style="width:30px;height:30px;box-sizing:border-box;border-radius:50%;background:' + (o.live ? '#B42318' : '#9A9A95') + ';border:3px solid ' + o.color + ';box-shadow:0 0 0 2px #FFFFFF,0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:700 15px \'IBM Plex Sans\',system-ui,sans-serif;color:#FFFFFF;opacity:' + (o.live ? 1 : 0.7) + '">!</div>' }) })
          .bindTooltip(esc(o.title), { direction: 'top', offset: [0, -14] }).addTo(planLayer), o.team);
      });
      BS.forEach(bb => L.marker([bb.lat, bb.lng], { zIndexOffset: 700, icon: L.divIcon({ className: '', iconSize: [16, 16], iconAnchor: [8, 8], html: '<div style="width:16px;height:16px;box-sizing:border-box;background:#1F1F1D;border:2px solid #E8B400;border-radius:2px"></div>' }) })
        .bindTooltip(esc(bb.title), { direction: 'top', offset: [0, -8] }).addTo(planLayer));
      if (p.fit && all.length > 1) map.fitBounds(L.latLngBounds(all), { padding: [40, 40], maxZoom: 15 });
      if (focus) { if (focus.team != null && !p.teams.some(t => t.n === focus.team)) setFocus(null); else applyFocus(); }
    },
    clearFocus() { if (focus) setFocus(null); },
    panTo(lat, lng, z) { map.setView([lat, lng], Math.max(map.getZoom(), z || 15)); },
    // Locate team: centre on the technician and open their label; a ring marks the spot for a few seconds.
    focusTech(id, lat, lng) {
      const mk = techMarkers.get(id), ll = mk ? mk.getLatLng() : L.latLng(lat, lng);
      map.setView(ll, Math.max(map.getZoom(), 17));
      if (ring) ring.remove();
      ring = L.circleMarker(ll, { radius: 20, color: '#F9C900', weight: 3, fill: false, interactive: false, className: 'gx-locate-ring' }).addTo(map);
      const r0 = ring; setTimeout(() => { if (ring === r0) { ring.remove(); ring = null; } }, 6000);
      if (mk) setTimeout(() => mk.openTooltip(), 350);
    },
    resize() { map.invalidateSize(); },
    destroy() { map.remove(); },
  };
}
