/* BD 3D Map — MapLibre-based 3D navigation for Bangladesh */
{
const $ = id => document.getElementById(id);
const BN = '০১২৩৪৫৬৭৮৯';
const bn = v => String(v).replace(/\d/g, d => BN[d]);
const Cap = window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins : {};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- settings ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('bd3d.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('bd3d.' + k, JSON.stringify(v)); } catch (e) {} }
};
const cfg = Object.assign({ signals: true, police: true, cams: true, trees: true, buildings: true, terrain: true,
  traffic: false, radar: false, wxfx: true, voice: true, awake: true, limit: 80, ttKey: '' }, store.get('cfg', {}));
const saveCfg = () => store.set('cfg', cfg);

/* ---------- helpers ---------- */
const R = 6371000, rad = Math.PI / 180;
function dist(a, b) {
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function brg(a, b) {
  const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
  const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
function offset(p, m, deg) { // move point p by m meters toward deg
  const dx = m * Math.sin(deg * rad), dy = m * Math.cos(deg * rad);
  return [p[0] + dx / (111320 * Math.cos(p[1] * rad)), p[1] + dy / 110540];
}
function circle(p, r, n) { const c = []; for (let i = 0; i <= n; i++) c.push(offset(p, r, i * 360 / n)); return [c]; }
function fmtDist(m) { return m < 1000 ? bn(Math.round(m / 10) * 10) + ' মি' : bn((m / 1000).toFixed(m < 10000 ? 1 : 0)) + ' কিমি'; }
function fmtDur(s) { const m = Math.round(s / 60); return m < 60 ? bn(m) + ' মিনিট' : bn(Math.floor(m / 60)) + ' ঘ ' + bn(m % 60) + ' মি'; }
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function getJSON(url, opt) { const r = await fetch(url, opt); if (!r.ok) throw new Error(r.status); return r.json(); }

let toastT;
function toast(msg, warn, ms) {
  const t = $('toast'); t.textContent = msg; t.className = 'card' + (warn ? ' warn' : ''); t.style.display = 'block';
  clearTimeout(toastT); toastT = setTimeout(() => t.style.display = 'none', ms || 3500);
}
function speak(text) {
  if (!cfg.voice) return;
  try {
    if (Cap.TextToSpeech) { Cap.TextToSpeech.speak({ text, lang: 'bn-BD', rate: 1.0 }).catch(() => {}); return; }
    if (window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(text); u.lang = 'bn-BD';
      const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith('bn')); if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    }
  } catch (e) {}
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (Cap.KeepAwake) { on && cfg.awake ? await Cap.KeepAwake.keepAwake() : await Cap.KeepAwake.allowSleep(); return; }
    if (on && cfg.awake && navigator.wakeLock && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => wakeLock = null); }
    if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}

/* ---------- map ---------- */
const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: store.get('center', [90.4125, 23.8103]), zoom: 15.6, pitch: 62, bearing: -25,
  maxBounds: [[85.5, 19.5], [94.5, 27.6]], maxPitch: 85,
  attributionControl: { compact: true }, canvasContextAttributes: { antialias: true }
});
map.touchPitch.enable();
map.dragRotate.enable();

function firstSymbol() { const l = map.getStyle().layers.find(l => l.type === 'symbol'); return l && l.id; }

function makeIcon(name, draw) {
  const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
  const x = c.getContext('2d'); draw(x, s);
  if (!map.hasImage(name)) map.addImage(name, x.getImageData(0, 0, s, s), { pixelRatio: 2 });
}
function rr(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
function badge(x, col) { x.beginPath(); x.arc(32, 32, 27, 0, 7); x.fillStyle = '#fff'; x.fill(); x.beginPath(); x.arc(32, 32, 23, 0, 7); x.fillStyle = col; x.fill(); }
function camShape(x) { x.fillStyle = '#fff'; rr(x, 17, 24, 24, 17, 3); x.fill(); x.beginPath(); x.moveTo(41, 29); x.lineTo(49, 25); x.lineTo(49, 40); x.lineTo(41, 36); x.fill(); x.beginPath(); x.arc(29, 32.5, 5, 0, 7); x.fillStyle = '#222'; x.fill(); }
function addIcons() {
  makeIcon('sig', x => { rr(x, 20, 4, 24, 56, 7); x.fillStyle = '#fff'; x.fill(); rr(x, 23, 7, 18, 50, 5); x.fillStyle = '#1b1b1b'; x.fill();
    [['#ff3b30', 17], ['#ffcc00', 32], ['#34c759', 47]].forEach(([c, y]) => { x.beginPath(); x.arc(32, y, 6, 0, 7); x.fillStyle = c; x.fill(); }); });
  makeIcon('pol', x => { badge(x, '#1f4fd1'); x.fillStyle = '#fff'; x.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 6 : 14; x.lineTo(32 + r * Math.cos(a), 33 + r * Math.sin(a)); } x.fill(); });
  makeIcon('cam', x => { badge(x, '#e0262f'); camShape(x); });
  makeIcon('ai', x => { badge(x, '#8a2be2'); camShape(x); });
  makeIcon('cctv', x => { badge(x, '#4a5560'); camShape(x); });
}

let ready = false;
function setupLayers() {
  ready = true;
  addIcons();
  const sym = firstSymbol();
  const omt = (map.getLayer('building') && map.getLayer('building').source) || 'openmaptiles';

  // terrain + hillshade
  map.addSource('dem', { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 14 });
  map.addSource('dem2', { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 14 });
  map.addLayer({ id: 'hills', type: 'hillshade', source: 'dem2', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#3c4a40' } }, sym);

  // ---- Apple-Maps-style world ----
  OMT = omt;
  try { map.getLayer('water') && map.setPaintProperty('water', 'fill-color', '#5aa7e0'); } catch (e) {}
  try { map.getLayer('background') && map.setPaintProperty('background', 'background-color', '#efece4'); } catch (e) {}

  // forest canopy seen from far away (individual trees take over when close)
  map.addLayer({ id: 'wood3d', type: 'fill-extrusion', source: omt, 'source-layer': 'landcover', minzoom: 12, maxzoom: 15.6,
    filter: ['==', ['get', 'class'], 'wood'],
    paint: { 'fill-extrusion-color': '#4a8a3f', 'fill-extrusion-height': 9, 'fill-extrusion-opacity': 0.85 } }, sym);

  addRoads(omt, sym);

  // 3D buildings: window walls + roof cap (replace the style's own)
  ['building-3d', 'building'].forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', 'none'));
  addFacades(false);
  const H = ['let', 'h', ['coalesce', ['get', 'render_height'], 5],
    ['case', ['<=', ['var', 'h'], 5.5], ['+', 7, ['*', ['%', ['abs', ['to-number', ['coalesce', ['id'], 0]]], 5], 3.3]], ['var', 'h']]];
  const zH = ['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, H];
  const B = ['coalesce', ['get', 'render_min_height'], 0];
  map.addLayer({ id: 'b3d', type: 'fill-extrusion', source: omt, 'source-layer': 'building', minzoom: 13,
    paint: {
      'fill-extrusion-pattern': ['case', ['>', H, 30], 'fa-glass', ['>', H, 14], 'fa-white', ['==', ['%', ['abs', ['to-number', ['coalesce', ['id'], 0]]], 2], 0], 'fa-cream', 'fa-peach'],
      'fill-extrusion-height': zH, 'fill-extrusion-base': B, 'fill-extrusion-vertical-gradient': true
    } }, sym);
  map.addLayer({ id: 'b3d-roof', type: 'fill-extrusion', source: omt, 'source-layer': 'building', minzoom: 14.2,
    paint: {
      'fill-extrusion-color': ['case', ['>', H, 30], '#8e9aa6', '#d9d3c7'],
      'fill-extrusion-base': H, 'fill-extrusion-height': ['+', H, 0.5], 'fill-extrusion-vertical-gradient': false
    } }, sym);

  // trees (OSM trees + trees filling parks and forests)
  map.addSource('trees', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'trunk', type: 'fill-extrusion', source: 'trees', minzoom: 15, filter: ['==', ['get', 'p'], 't'],
    paint: { 'fill-extrusion-color': '#6b4a2b', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0 } }, sym);
  map.addLayer({ id: 'crown', type: 'fill-extrusion', source: 'trees', minzoom: 15, filter: ['==', ['get', 'p'], 'c'],
    paint: { 'fill-extrusion-color': ['get', 'col'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-vertical-gradient': true } }, sym);

  // trail + route
  map.addSource('trail', { type: 'geojson', data: line([]) });
  map.addLayer({ id: 'trail', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#f42a41', 'line-width': 4, 'line-opacity': 0.7, 'line-dasharray': [1, 1.5] } });
  map.addSource('route', { type: 'geojson', data: line([]) });
  map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b3d91', 'line-width': 13 } });
  map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f80ff', 'line-width': 8 } });

  // 3D car
  map.addSource('car', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'car', type: 'fill-extrusion', source: 'car', minzoom: 16,
    paint: { 'fill-extrusion-color': ['get', 'col'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 1 } });

  // POIs
  map.addSource('poi', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'poi', type: 'symbol', source: 'poi', minzoom: 13.5,
    layout: { 'icon-image': ['get', 'k'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.75, 18, 1.1],
      'icon-allow-overlap': true, 'icon-pitch-alignment': 'viewport', 'icon-anchor': 'bottom' } });

  map.on('click', 'poi', e => {
    const p = e.features[0].properties;
    new maplibregl.Popup({ closeButton: false, offset: 30 }).setLngLat(e.lngLat)
      .setHTML(`<b style="color:#111">${esc(LABEL[p.k])}</b>${p.n ? `<br><span style="color:#333">${esc(p.n)}</span>` : ''}`).addTo(map);
  });
  map.on('mouseenter', 'poi', () => map.getCanvas().style.cursor = 'pointer');
  map.on('mouseleave', 'poi', () => map.getCanvas().style.cursor = '');

  applyCfg();
  updateSky();
}
/* ---------- realistic roads ---------- */
let OMT = 'openmaptiles';
const PXM = z => 2 ** z / (156543.03 * Math.cos(23.8 * rad)); // screen px per metre
const mw = (m, min) => ['interpolate', ['exponential', 2], ['zoom'], 10, min * 0.5, 14, ['max', ['*', m, PXM(14)], min], 22, ['*', m, PXM(22)]];
function addRoads(src, before) {
  for (const l of map.getStyle().layers)
    if (l['source-layer'] === 'transportation' && l.type === 'line' && !/rail|transit|ferry|cable|aerial|pier/.test(l.id)) map.setLayoutProperty(l.id, 'visibility', 'none');
  const C = ['get', 'class'];
  const ROADS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track', 'busway'];
  const W = ['match', C, ['motorway', 'trunk'], 22, 'primary', 17, 'secondary', 13, 'tertiary', 10, 'minor', 7, 'service', 4.5, 3.5];
  const MIN = ['match', C, ['motorway', 'trunk'], 3, 'primary', 2.6, 'secondary', 2.1, 'tertiary', 1.7, 'minor', 1.2, 0.8];
  const isRoad = ['match', C, ROADS, true, false];
  const major = ['match', C, ['motorway', 'trunk', 'primary', 'secondary'], true, false];
  const bridge = ['==', ['get', 'brunnel'], 'bridge'];
  const sort = ['+', ['case', bridge, 10, 0], ['match', C, 'motorway', 7, 'trunk', 6, 'primary', 5, 'secondary', 4, 'tertiary', 3, 'minor', 2, 1]];
  const L = { 'line-cap': 'butt', 'line-join': 'round', 'line-sort-key': sort };
  const add = (id, filter, paint, extra) => map.addLayer(Object.assign({ id, type: 'line', source: src, 'source-layer': 'transportation', filter, layout: L, paint }, extra || {}), before);
  add('r-shadow', ['all', isRoad, bridge], { 'line-color': 'rgba(20,25,30,.35)', 'line-width': mw(['+', W, 5], 4), 'line-blur': 6, 'line-translate': [0, 7], 'line-translate-anchor': 'viewport' }, { minzoom: 14 });
  add('r-curb', isRoad, { 'line-color': ['case', bridge, '#b9b4aa', '#d4cec2'], 'line-width': mw(['+', W, ['match', C, ['motorway', 'trunk', 'primary', 'secondary'], 4, 2.4]], 1.4) }, { minzoom: 13 });
  add('r-asph', isRoad, {
    'line-color': ['interpolate', ['linear'], ['zoom'],
      12.5, ['match', C, ['motorway', 'trunk'], '#f5a54a', 'primary', '#ffd27a', 'secondary', '#fff1b8', '#ffffff'],
      15.5, ['match', C, ['motorway', 'trunk', 'primary'], '#52565d', ['secondary', 'tertiary'], '#5a5e65', '#686c72']],
    'line-width': mw(W, MIN), 'line-opacity': ['case', ['==', ['get', 'brunnel'], 'tunnel'], 0.45, 1] });
  add('r-edge', major, { 'line-color': 'rgba(255,255,255,.85)', 'line-width': mw(0.16, 0.7), 'line-gap-width': mw(['-', W, 1.4], 0) }, { minzoom: 16 });
  add('r-lane', ['match', C, ['motorway', 'trunk', 'primary'], true, false], { 'line-color': 'rgba(255,255,255,.8)', 'line-width': mw(0.15, 0.7), 'line-gap-width': mw(['/', W, 2], 0), 'line-dasharray': [12, 20] }, { minzoom: 16.5 });
  add('r-center', ['match', C, ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], true, false],
    { 'line-color': ['case', ['==', ['get', 'oneway'], 1], 'rgba(255,255,255,.85)', '#f4c542'], 'line-width': mw(0.2, 0.9), 'line-dasharray': ['literal', [10, 14]] }, { minzoom: 15.5 });
  add('r-path', ['==', C, 'path'], { 'line-color': '#e6dcc3', 'line-width': mw(2.2, 0.8) }, { minzoom: 15 });
}

/* ---------- building facades (windows) ---------- */
const FACADES = {
  'fa-cream': { wall: '#efe5d3', trim: '#d9ccb4', cols: 2, glass: false },
  'fa-peach': { wall: '#f1d9c4', trim: '#d8bca3', cols: 2, glass: false },
  'fa-white': { wall: '#f4f4f1', trim: '#d6d8d9', cols: 3, glass: false },
  'fa-glass': { wall: '#8fb2cc', trim: '#c9dbe8', cols: 4, glass: true }
};
let factNight = null;
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16) * k | 0},${(n >> 8 & 255) * k | 0},${(n & 255) * k | 0})`; }
function addFacades(night) {
  factNight = night;
  for (const [name, f] of Object.entries(FACADES)) {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = night ? shade(f.wall, 0.3) : f.wall; x.fillRect(0, 0, S, S);
    x.fillStyle = f.trim; x.fillRect(0, S / 2 - 2, S, 3); x.fillRect(0, S - 3, S, 3);
    const cw = S / f.cols;
    for (let row = 0; row < 2; row++) for (let col = 0; col < f.cols; col++) {
      const lit = night && ((row * 7 + col * 3 + name.length) % 5 !== 0);
      const X = col * cw + cw * 0.18, Y = row * S / 2 + 7, w = cw * 0.64, h = S / 2 - 15;
      if (f.glass) { x.fillStyle = lit ? '#ffdf8a' : night ? '#24344a' : '#5d86a8'; x.fillRect(col * cw + 1, row * S / 2 + 2, cw - 2, S / 2 - 6); continue; }
      x.fillStyle = night ? '#1d2229' : '#ffffff'; x.fillRect(X - 1.5, Y - 1.5, w + 3, h + 3);
      x.fillStyle = lit ? '#ffdf8a' : night ? '#2b3340' : '#7f9bb3'; x.fillRect(X, Y, w, h);
      if (!night) { x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(X, Y, w * 0.35, h); }
    }
    const data = x.getImageData(0, 0, S, S);
    if (map.hasImage(name)) map.updateImage(name, data); else map.addImage(name, data, { pixelRatio: 2 });
  }
}

/* ---------- trees filling parks and forests ---------- */
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 10000 / 10000; }
function inRing(p, r) { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) o = !o; } return o; }
let synth = [], synthKey = '';
function synthTrees() {
  if (!ready) return;
  if (!cfg.trees || map.getZoom() < 15.3) { if (synth.length) { synth = []; synthKey = ''; drawTrees(); } return; }
  const b = map.getBounds(), c = map.getCenter();
  const vb = [Math.max(b.getWest(), c.lng - 0.012), Math.max(b.getSouth(), c.lat - 0.01), Math.min(b.getEast(), c.lng + 0.012), Math.min(b.getNorth(), c.lat + 0.01)];
  const key = vb.map(v => v.toFixed(3)).join();
  if (key === synthKey) return;
  let feats = [];
  try {
    feats = map.querySourceFeatures(OMT, { sourceLayer: 'landcover', filter: ['==', ['get', 'class'], 'wood'] }).map(f => [f, 8])
      .concat(map.querySourceFeatures(OMT, { sourceLayer: 'park' }).map(f => [f, 14]));
  } catch (e) { return; }
  synthKey = key;
  let wet = [];
  try { wet = map.querySourceFeatures(OMT, { sourceLayer: 'water' }).flatMap(w => w.geometry.type === 'Polygon' ? [w.geometry.coordinates[0]] : w.geometry.type === 'MultiPolygon' ? w.geometry.coordinates.map(q => q[0]) : []); } catch (e) {}
  const out = [], seen = new Set();
  outer: for (const [f, sp] of feats) {
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) {
      let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
      for (const q of poly[0]) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
      x0 = Math.max(x0, vb[0]); y0 = Math.max(y0, vb[1]); x1 = Math.min(x1, vb[2]); y1 = Math.min(y1, vb[3]);
      if (x0 >= x1 || y0 >= y1) continue;
      const dy = sp / 110540, dx = sp / (111320 * Math.cos(y0 * rad));
      for (let gy = Math.ceil(y0 / dy); gy * dy < y1; gy++) for (let gx = Math.ceil(x0 / dx); gx * dx < x1; gx++) {
        const k = sp + ':' + gx + ':' + gy; if (seen.has(k)) continue; seen.add(k);
        const px = (gx + (hash(k) - 0.5) * 0.8) * dx, py = (gy + (hash(k + 'y') - 0.5) * 0.8) * dy;
        if (!inRing([px, py], poly[0]) || poly.slice(1).some(r => inRing([px, py], r)) || wet.some(r => inRing([px, py], r))) continue;
        out.push([px, py, null]);
        if (out.length >= 1600) break outer;
      }
    }
  }
  synth = out; drawTrees();
}

const line = c => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: {} });
const LABEL = { sig: 'ট্রাফিক সিগন্যাল', pol: 'পুলিশ', cam: 'স্পিড ক্যামেরা', ai: 'AI / নম্বরপ্লেট ক্যামেরা', cctv: 'CCTV ক্যামেরা' };

function vis(id, on) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }
function applyCfg() {
  if (!map.getLayer('b3d')) return;
  vis('b3d', cfg.buildings);
  vis('b3d-roof', cfg.buildings);
  vis('trunk', cfg.trees); vis('crown', cfg.trees); vis('wood3d', cfg.trees);
  synthKey = ''; synthTrees();
  const kinds = [];
  if (cfg.signals) kinds.push('sig'); if (cfg.police) kinds.push('pol'); if (cfg.cams) kinds.push('cam', 'ai', 'cctv');
  map.setFilter('poi', ['in', ['get', 'k'], ['literal', kinds]]);
  try { map.setTerrain(cfg.terrain ? { source: 'dem', exaggeration: 1.4 } : null); } catch (e) {}
  vis('hills', cfg.terrain);
  setTraffic(); setRadar();
  if (!cfg.wxfx) { fxStop(); $('glow').style.opacity = 0; $('fog').style.opacity = 0; } else applyWeatherFx();
  updateSky();
}

/* ---------- live traffic (TomTom) ---------- */
function setTraffic() {
  const has = map.getSource('traffic');
  if (has) { map.removeLayer('traffic'); map.removeSource('traffic'); }
  if (!cfg.traffic || !cfg.ttKey) return;
  map.addSource('traffic', { type: 'raster', tileSize: 256, maxzoom: 18,
    tiles: [`https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=${encodeURIComponent(cfg.ttKey)}&tileSize=256&thickness=8`] });
  map.addLayer({ id: 'traffic', type: 'raster', source: 'traffic', paint: { 'raster-opacity': 0.9 } }, 'route-case');
}

/* ---------- rain radar (RainViewer) ---------- */
let radarT;
async function setRadar() {
  clearTimeout(radarT);
  if (map.getSource('radar')) { map.removeLayer('radar'); map.removeSource('radar'); }
  if (!cfg.radar) return;
  try {
    const j = await getJSON('https://api.rainviewer.com/public/weather-maps.json');
    const f = j.radar.past[j.radar.past.length - 1];
    if (map.getSource('radar') || !cfg.radar) return;
    map.addSource('radar', { type: 'raster', tileSize: 256, maxzoom: 7, tiles: [`${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`] });
    map.addLayer({ id: 'radar', type: 'raster', source: 'radar', paint: { 'raster-opacity': 0.6 } }, 'route-case');
    radarT = setTimeout(setRadar, 10 * 60e3);
  } catch (e) { toast('রাডার লোড হয়নি'); }
}

/* ---------- OSM: signals, police, cameras, trees ---------- */
const poiMap = new Map(), treeMap = new Map();
let poiBox = null, poiBusy = false;
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
async function loadPOI() {
  if (map.getZoom() < 14 || poiBusy) return;
  const c = map.getCenter(), h = 0.022, w = 0.026;
  if (poiBox && c.lat - h / 2 > poiBox[0] && c.lat + h / 2 < poiBox[2] && c.lng - w / 2 > poiBox[1] && c.lng + w / 2 < poiBox[3]) return;
  const box = [c.lat - h, c.lng - w, c.lat + h, c.lng + w], bb = box.map(v => v.toFixed(5)).join(',');
  const q = `[out:json][timeout:25];(node["highway"="traffic_signals"](${bb});node["highway"="speed_camera"](${bb});node["enforcement"](${bb});node["man_made"="surveillance"](${bb});nwr["amenity"="police"](${bb});node["natural"="tree"](${bb}););out center 4000;`;
  poiBusy = true;
  for (const ep of OVERPASS) {
    try {
      const j = await getJSON(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      ingest(j.elements || []); poiBox = box; break;
    } catch (e) {}
  }
  poiBusy = false;
}
function kindOf(t) {
  if (t.highway === 'traffic_signals') return 'sig';
  if (t.amenity === 'police') return 'pol';
  if (t.highway === 'speed_camera' || t.enforcement === 'maxspeed' || t.enforcement === 'traffic_signals') return 'cam';
  if (t.man_made === 'surveillance') {
    const ty = (t['surveillance:type'] || '').toLowerCase(), z = (t['surveillance:zone'] || '').toLowerCase();
    if (ty === 'alpr' || ty === 'anpr' || /ai|anpr|alpr/.test((t.description || '').toLowerCase())) return 'ai';
    return z === 'traffic' ? 'cam' : 'cctv';
  }
  if (t.natural === 'tree') return 'tree';
  return null;
}
function ingest(els) {
  let nt = 0;
  for (const e of els) {
    const t = e.tags || {}, k = kindOf(t); if (!k) continue;
    const lon = e.lon != null ? e.lon : e.center && e.center.lon, lat = e.lat != null ? e.lat : e.center && e.center.lat;
    if (lon == null) continue;
    const id = e.type + e.id;
    if (k === 'tree') { if (!treeMap.has(id)) { treeMap.set(id, [lon, lat, t.height]); nt++; } continue; }
    poiMap.set(id, { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { k, n: t['name:bn'] || t.name || '' } });
  }
  map.getSource('poi').setData({ type: 'FeatureCollection', features: [...poiMap.values()] });
  if (nt) drawTrees();
}
function drawTrees() {
  const f = [], greens = ['#2e6b2a', '#3a7d32', '#2f5f27', '#468c3a', '#3c7330', '#55913f'];
  const poly = (p, r, n) => ({ type: 'Polygon', coordinates: circle(p, r, n) });
  const all = [...treeMap.values(), ...synth];
  for (const [lon, lat, ht] of all) {
    const s = hash(lon.toFixed(6) + lat.toFixed(6)), p = [lon, lat];
    const h = Math.min(Math.max(parseFloat(ht) || 7 + s * 8, 4), 25), r = 1.7 + h * 0.2, g = greens[Math.floor(s * 6)];
    const lift = ['#4f8f3f', '#5ea24a'];
    f.push({ type: 'Feature', properties: { p: 't', h: h * 0.4 }, geometry: poly(p, 0.32, 6) });
    f.push({ type: 'Feature', properties: { p: 'c', b: h * 0.3, h: h * 0.66, col: g }, geometry: poly(p, r, 10) });
    f.push({ type: 'Feature', properties: { p: 'c', b: h * 0.66, h: h * 0.86, col: s > 0.5 ? lift[0] : g }, geometry: poly(p, r * 0.78, 9) });
    f.push({ type: 'Feature', properties: { p: 'c', b: h * 0.86, h, col: lift[s > 0.5 ? 1 : 0] }, geometry: poly(p, r * 0.45, 8) });
  }
  map.getSource('trees') && map.getSource('trees').setData({ type: 'FeatureCollection', features: f });
}
/* ---------- vehicle marker ---------- */
const puckEl = document.createElement('div');
puckEl.innerHTML = '<svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="22" fill="rgba(47,128,255,.18)"/><path d="M24 6 37 38 24 31 11 38z" fill="#2f80ff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>';
const puck = new maplibregl.Marker({ element: puckEl, rotationAlignment: 'map', pitchAlignment: 'map' });
let puckOn = false;
function drawCar(p, hd) {
  const box = (l, w, f, b) => { // l: length ahead offset, w: half width
    const c = offset(p, f, hd), r = offset(p, -b, hd);
    return [[offset(c, w, hd + 90), offset(c, w, hd - 90), offset(r, w, hd - 90), offset(r, w, hd + 90), offset(c, w, hd + 90)]];
  };
  const fc = [
    { col: '#d62839', h: 1.0, b: 0.25, g: box(0, 0.95, 2.3, 2.3) },
    { col: '#1c2a38', h: 1.55, b: 1.0, g: box(0, 0.85, 0.9, 1.3) },
    { col: '#111', h: 0.5, b: 0, g: box(0, 1.0, 1.7, -1.1) },
    { col: '#111', h: 0.5, b: 0, g: box(0, 1.0, -1.1, 1.7) }
  ].map(o => ({ type: 'Feature', properties: { col: o.col, h: o.h, b: o.b }, geometry: { type: 'Polygon', coordinates: o.g } }));
  map.getSource('car') && map.getSource('car').setData({ type: 'FeatureCollection', features: fc });
}

/* ---------- views ---------- */
const VIEWS = ['3d', 'drive', 'side', 'top'], VLBL = { '3d': '3D', drive: 'ড্রাইভ', side: 'পাশ', top: 'উপর' };
let view = store.get('view', '3d'), follow = false, me = null, heading = 0;
$('btnView').textContent = VLBL[view];
function camFor(v, center, hd) {
  const H = innerHeight, B = route ? 290 : 150;
  if (v === 'top') return { center, zoom: 16.5, pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } };
  if (v === 'drive') return { center, zoom: 17.6, pitch: 72, bearing: hd, padding: { top: H * 0.45, bottom: B, left: 0, right: 0 } };
  if (v === 'side') return { center, zoom: 18, pitch: 78, bearing: (hd + 90) % 360, padding: { top: H * 0.25, bottom: B, left: 0, right: 0 } };
  return { center, zoom: 16.8, pitch: 60, bearing: follow ? hd : map.getBearing(), padding: { top: H * 0.2, bottom: B, left: 0, right: 0 } };
}
function applyView(dur) {
  const c = me ? [me[0], me[1]] : map.getCenter().toArray();
  map.easeTo(Object.assign(camFor(view, c, heading), { duration: dur == null ? 900 : dur, essential: true }));
}
$('btnView').onclick = () => {
  view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]; store.set('view', view);
  $('btnView').textContent = VLBL[view]; applyView();
};
$('btnCompass').onclick = () => map.easeTo({ bearing: 0, duration: 600 });
map.on('rotate', () => $('needle').style.transform = `rotate(${-map.getBearing()}deg)`);
function setFollow(on) { follow = on; $('btnLocate').className = 'ib ' + (on ? 'on' : 'off'); }
['dragstart', 'rotatestart', 'pitchstart'].forEach(ev => map.on(ev, e => { if (e.originalEvent && follow) setFollow(false); }));
$('btnLocate').onclick = () => {
  if (watchId == null && !sim) startGPS();
  setFollow(true);
  if (me) applyView(); else toast('GPS খোঁজা হচ্ছে…');
};

/* ---------- GPS ---------- */
let watchId = null, last = null, spd = 0, overWarned = 0;
let trail = store.get('trail', []), trip = store.get('trip', { d: 0, max: 0, t: 0 });
function startGPS() {
  if (!navigator.geolocation) { toast('এই ডিভাইসে GPS পাওয়া যায়নি', true); return; }
  watchId = navigator.geolocation.watchPosition(p => {
    if (sim) return;
    onPos({ lon: p.coords.longitude, lat: p.coords.latitude, acc: p.coords.accuracy, speed: p.coords.speed, heading: p.coords.heading, t: p.timestamp || Date.now() });
  }, e => { $('gpsDot').className = ''; toast(e.code === 1 ? 'লোকেশন অনুমতি দিন (সেটিংস → অ্যাপ → লোকেশন)' : 'GPS সিগন্যাল পাওয়া যাচ্ছে না', true); },
  { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  keepAwake(true);
}
function onPos(f) {
  const p = [f.lon, f.lat];
  $('gpsDot').className = 'ok';
  let v = 0, d = 0;
  if (last) {
    d = dist(last.p, p); const dt = (f.t - last.t) / 1000;
    v = f.speed != null && f.speed >= 0 ? f.speed * 3.6 : (dt > 0 ? d / dt * 3.6 : 0);
    if (f.heading != null && !isNaN(f.heading) && v > 3) heading = f.heading;
    else if (d > 4) heading = brg(last.p, p);
    if (f.acc == null || f.acc < 50) {
      if (v < 250) { trip.d += d; trip.t += dt; if (v > trip.max) trip.max = v; }
    }
  } else if (f.speed != null) v = f.speed * 3.6;
  spd = last ? spd * 0.4 + v * 0.6 : v;
  last = { p, t: f.t }; me = p;

  if (!puckOn) { puck.setLngLat(p).addTo(map); puckOn = true; if (!follow) { setFollow(true); } }
  puck.setLngLat(p).setRotation(heading);
  drawCar(p, heading);

  if (!trail.length || dist(trail[trail.length - 1], p) > 5) {
    trail.push([+p[0].toFixed(6), +p[1].toFixed(6)]); if (trail.length > 6000) trail.shift();
    map.getSource('trail') && map.getSource('trail').setData(line(trail));
    if (trail.length % 10 === 0) { store.set('trail', trail); store.set('trip', trip); }
  }
  showSpeed();
  if (follow) map.easeTo(Object.assign(camFor(view, p, heading), { duration: 950, easing: t => t }));
  if (route) navTick(p);
  alertsTick(p);
  if (!wxAt || dist(wxAt, p) > 5000) loadWeather(p);
}
function showSpeed() {
  const s = Math.round(spd < 1.5 ? 0 : spd);
  $('spd').textContent = bn(s);
  const frac = Math.min(s / 140, 1), over = s > cfg.limit;
  $('arc').setAttribute('stroke-dasharray', `${(207 * frac).toFixed(1)} 300`);
  $('arc').setAttribute('stroke', over ? '#f42a41' : s > cfg.limit * 0.85 ? '#ffb020' : '#2ecc71');
  $('speedo').classList.toggle('over', over);
  if (over && Date.now() - overWarned > 45000) { overWarned = Date.now(); speak('গতি কমান'); toast(`স্পিড ${bn(s)} — সীমা ${bn(cfg.limit)} কিমি/ঘণ্টা`, true); }
  $('stDist').textContent = bn((trip.d / 1000).toFixed(1));
  $('stMax').textContent = bn(Math.round(trip.max));
  $('stAvg').textContent = bn(trip.t > 0 ? Math.round(trip.d / trip.t * 3.6) : 0);
}
if (trail.length) map.once('load', () => map.getSource('trail') && map.getSource('trail').setData(line(trail)));

/* camera / police ahead alerts */
const alerted = new Set();
function alertsTick(p) {
  if (spd < 8) return;
  for (const [id, f] of poiMap) {
    const k = f.properties.k; if (k === 'sig' || k === 'cctv' || alerted.has(id)) continue;
    const q = f.geometry.coordinates, d = dist(p, q); if (d > 400) continue;
    const diff = Math.abs(((brg(p, q) - heading + 540) % 360) - 180);
    if (diff < 50) {
      alerted.add(id);
      const what = k === 'pol' ? 'পুলিশ' : k === 'ai' ? 'এআই ক্যামেরা' : 'স্পিড ক্যামেরা';
      toast(`সামনে ${what} — ${fmtDist(d)}`, true, 5000); speak(`সামনে ${what}`);
    }
  }
}

/* ---------- search ---------- */
let sT, dest = null, destMk = null;
$('q').addEventListener('input', () => { clearTimeout(sT); const v = $('q').value.trim(); if (v.length < 3) { $('results').style.display = 'none'; return; } sT = setTimeout(() => search(v), 650); });
$('sbox').addEventListener('submit', e => { e.preventDefault(); clearTimeout(sT); const v = $('q').value.trim(); if (v) search(v); $('q').blur(); });
async function search(v) {
  const c = me || map.getCenter().toArray();
  const vb = [c[0] - 0.6, c[1] + 0.6, c[0] + 0.6, c[1] - 0.6].join(',');
  try {
    const j = await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=bd&accept-language=bn,en&viewbox=${vb}&q=${encodeURIComponent(v)}`);
    const box = $('results');
    if (!j.length) { box.innerHTML = '<p style="padding:10px;margin:0;color:#a9bdb6">কিছু পাওয়া যায়নি</p>'; box.style.display = 'block'; return; }
    box.innerHTML = j.map((r, i) => {
      const parts = (r.display_name || '').split(','); const d = dist(c, [+r.lon, +r.lat]);
      return `<button data-i="${i}"><b>${esc(r.name || parts[0])}</b><small>${esc(fmtDist(d))} · ${esc(parts.slice(1, 4).join(','))}</small></button>`;
    }).join('');
    box.style.display = 'block';
    box.querySelectorAll('button').forEach(b => b.onclick = () => { const r = j[+b.dataset.i]; box.style.display = 'none'; pickPlace([+r.lon, +r.lat], r.name || r.display_name.split(',')[0]); });
  } catch (e) { toast('সার্চ কাজ করছে না, ইন্টারনেট দেখুন'); }
}
function pickPlace(p, name) {
  dest = { p, name };
  if (!destMk) destMk = new maplibregl.Marker({ color: '#f42a41' });
  destMk.setLngLat(p).addTo(map);
  setFollow(false);
  map.flyTo({ center: p, zoom: 16.5, pitch: 55, duration: 1500, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
  $('plName').textContent = name || 'নির্বাচিত স্থান';
  $('plInfo').textContent = me ? 'আপনার থেকে সোজা দূরত্ব ' + fmtDist(dist(me, p)) : 'রুট দেখতে GPS চালু করুন';
  $('place').style.display = 'block';
}
$('btnPlClose').onclick = () => { $('place').style.display = 'none'; if (!route && destMk) destMk.remove(); dest = route ? dest : null; };
// long press to drop a destination
let lpT = null, lpPt = null;
map.on('touchstart', e => { if (e.originalEvent.touches.length !== 1) return; lpPt = e.point; const ll = e.lngLat; lpT = setTimeout(() => pickPlace(ll.toArray(), 'ম্যাপে বাছাই করা স্থান'), 650); });
map.on('touchmove', e => { if (lpPt && (Math.abs(e.point.x - lpPt.x) > 8 || Math.abs(e.point.y - lpPt.y) > 8)) clearTimeout(lpT); });
map.on('touchend', () => clearTimeout(lpT));
map.on('contextmenu', e => pickPlace(e.lngLat.toArray(), 'ম্যাপে বাছাই করা স্থান'));

/* ---------- routing & navigation ---------- */
let route = null, steps = [], stepIdx = 0, cum = [], said = {}, offCount = 0, lastReroute = 0;
$('btnGo').onclick = async () => {
  if (!dest) return;
  if (!me) { startGPS(); toast('GPS চালু হচ্ছে, তারপর আবার চাপুন'); return; }
  await makeRoute(me, dest.p, true);
};
async function makeRoute(from, to, fit) {
  try {
    const j = await getJSON(`https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson&steps=true`);
    if (!j.routes || !j.routes.length) throw 0;
    route = j.routes[0]; steps = route.legs[0].steps; stepIdx = 0; said = {}; offCount = 0;
    const co = route.geometry.coordinates; cum = [0];
    for (let i = 1; i < co.length; i++) cum.push(cum[i - 1] + dist(co[i - 1], co[i]));
    map.getSource('route').setData(route.geometry);
    $('place').style.display = 'none'; $('nav').style.display = 'block';
    if (fit) {
      const b = new maplibregl.LngLatBounds(co[0], co[0]); co.forEach(c => b.extend(c));
      map.fitBounds(b, { padding: { top: 120, bottom: 260, left: 40, right: 70 }, pitch: 40, duration: 1200 });
      setTimeout(() => { setFollow(true); if (view === 'top' || view === '3d') { view = 'drive'; $('btnView').textContent = VLBL[view]; } applyView(1200); }, 2600);
      speak(`রুট পাওয়া গেছে। ${fmtDist(route.distance)}, প্রায় ${fmtDur(route.duration)}`);
    }
    showStep(me || from);
  } catch (e) { toast('রুট পাওয়া যায়নি, আবার চেষ্টা করুন', true); }
}
const MOD = { left: 'বামে', right: 'ডানে', 'slight left': 'হালকা বামে', 'slight right': 'হালকা ডানে', 'sharp left': 'বেশি বামে', 'sharp right': 'বেশি ডানে', straight: 'সোজা', uturn: 'ইউ-টার্ন নিন' };
const ANG = { straight: 0, 'slight right': 40, right: 90, 'sharp right': 135, uturn: 180, 'sharp left': -135, left: -90, 'slight left': -40 };
function instr(s) {
  const m = s.maneuver, mod = MOD[m.modifier] || '', road = s.name ? ` — ${s.name}` : '';
  switch (m.type) {
    case 'depart': return 'যাত্রা শুরু' + road;
    case 'arrive': return 'গন্তব্যে পৌঁছাবেন';
    case 'roundabout': case 'rotary': case 'roundabout turn': return `গোলচত্বরে ${m.exit ? bn(m.exit) + ' নম্বর এক্সিট' : 'ঢুকুন'}` + road;
    case 'fork': return `${mod} দিকে থাকুন` + road;
    case 'end of road': return `রাস্তার শেষে ${mod}` + road;
    case 'merge': return `${mod} মিশে যান` + road;
    case 'on ramp': case 'off ramp': return `${mod} র‍্যাম্পে উঠুন` + road;
    case 'continue': case 'new name': return (m.modifier === 'straight' ? 'সোজা চলুন' : `${mod} চলুন`) + road;
    default: return (m.modifier === 'uturn' ? 'ইউ-টার্ন নিন' : m.modifier === 'straight' ? 'সোজা যান' : `${mod} ঘুরুন`) + road;
  }
}
function nearestIdx(p) {
  const co = route.geometry.coordinates; let bi = 0, bd = 1e12;
  const kx = Math.cos(p[1] * rad);
  for (let i = 0; i < co.length - 1; i++) {
    const ax = co[i][0] * kx, ay = co[i][1], bx = co[i + 1][0] * kx, by = co[i + 1][1], px = p[0] * kx, py = p[1];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const qx = ax + t * dx - px, qy = ay + t * dy - py, d = qx * qx + qy * qy;
    if (d < bd) { bd = d; bi = i; }
  }
  return { i: bi, d: Math.sqrt(bd) * 111320 };
}
function showStep(p) {
  const nx = steps[Math.min(stepIdx + 1, steps.length - 1)];
  const d = dist(p, nx.maneuver.location);
  $('navDist').textContent = fmtDist(d);
  $('navText').textContent = instr(nx);
  $('navSvg').style.transform = `rotate(${ANG[nx.maneuver.modifier] || 0}deg)`;
  return { nx, d };
}
function navTick(p) {
  const { i, d: off } = nearestIdx(p);
  if (off > 60) offCount++; else offCount = 0;
  if (offCount >= 3 && Date.now() - lastReroute > 15000 && dest) { lastReroute = Date.now(); offCount = 0; toast('নতুন রুট খোঁজা হচ্ছে…'); speak('রুট পরিবর্তন'); makeRoute(p, dest.p, false); return; }
  for (let k = stepIdx + 1; k < steps.length; k++) if (dist(p, steps[k].maneuver.location) < 25) { stepIdx = k; break; }
  const { nx, d } = showStep(p);
  const key = stepIdx + 1;
  if (d < 320 && d > 120 && !said[key + 'a']) { said[key + 'a'] = 1; speak(`${bn(Math.round(d / 50) * 50)} মিটার পর ${instr(nx)}`); }
  if (d < 50 && !said[key + 'b']) { said[key + 'b'] = 1; speak(instr(nx)); }
  const left = Math.max(route.distance - cum[i], 0), secs = left / (route.distance / Math.max(route.duration, 1));
  const eta = new Date(Date.now() + secs * 1000);
  $('navEta').textContent = fmtDur(secs);
  $('navLeft').textContent = `· ${fmtDist(left)} · পৌঁছাবেন ${bn(eta.getHours() % 12 || 12)}:${bn(String(eta.getMinutes()).padStart(2, '0'))}`;
  if (dest && dist(p, dest.p) < 30) { speak('আপনি গন্তব্যে পৌঁছে গেছেন'); toast('গন্তব্যে পৌঁছেছেন'); endNav(); }
}
function endNav() {
  route = null; steps = []; $('nav').style.display = 'none';
  map.getSource('route') && map.getSource('route').setData(line([]));
  if (destMk) destMk.remove(); dest = null; stopSim();
}
$('btnEnd').onclick = endNav;

/* ---------- demo drive ---------- */
let sim = null;
function stopSim() { if (sim) { clearInterval(sim); sim = null; $('btnDemo').textContent = 'ডেমো ড্রাইভ চালান'; } }
$('btnDemo').onclick = async () => {
  if (sim) { stopSim(); return; }
  if (!route) {
    if (!dest) { closeSheets(); toast('আগে একটি গন্তব্য খুঁজুন বা ম্যাপে চেপে ধরে রাখুন'); return; }
    await makeRoute(me || map.getCenter().toArray(), dest.p, false);
    if (!route) return;
  }
  closeSheets();
  const co = route.geometry.coordinates; let s = 0, t = Date.now();
  setFollow(true); view = 'drive'; $('btnView').textContent = VLBL[view];
  $('btnDemo').textContent = 'ডেমো থামান';
  sim = setInterval(() => {
    const v = 28 + 14 * Math.sin(Date.now() / 9000); s += v / 3.6; t += 1000;
    let k = cum.findIndex(c => c > s); if (k < 0) { stopSim(); return; }
    const a = co[k - 1] || co[0], b = co[k], seg = cum[k] - (cum[k - 1] || 0), f = seg ? (s - (cum[k - 1] || 0)) / seg : 0;
    onPos({ lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f, speed: v / 3.6, heading: brg(a, b), t, acc: 5 });
  }, 1000);
};

/* ---------- weather ---------- */
let wxAt = null, wx = { rain: 0, storm: false, wind: 0, cloud: 0, fog: false, day: true, code: 0 };
const WX = c => c === 0 ? 'পরিষ্কার আকাশ' : c <= 2 ? 'আংশিক মেঘলা' : c === 3 ? 'মেঘলা' : c <= 48 ? 'কুয়াশা' : c <= 57 ? 'গুঁড়ি গুঁড়ি বৃষ্টি'
  : c <= 67 ? 'বৃষ্টি' : c <= 77 ? 'তুষার' : c <= 82 ? 'ঝুম বৃষ্টি' : c <= 86 ? 'তুষার' : 'বজ্রসহ বৃষ্টি';
async function loadWeather(p) {
  wxAt = p;
  try {
    const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${p[1].toFixed(3)}&longitude=${p[0].toFixed(3)}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,is_day&timezone=auto`);
    const c = j.current, code = c.weather_code;
    const rainy = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
    wx = { rain: rainy ? Math.max(c.precipitation || 0.4, 0.4) : 0, storm: code >= 95, wind: c.wind_speed_10m || 0, windDir: c.wind_direction_10m || 0,
      cloud: c.cloud_cover || 0, fog: code === 45 || code === 48, day: !!c.is_day, code };
    $('wxT').textContent = bn(Math.round(c.temperature_2m)) + '°';
    $('wxD').textContent = `${WX(code)} · আর্দ্রতা ${bn(c.relative_humidity_2m)}%`;
    $('wxIcon').innerHTML = wxIcon(wx);
    $('wx').hidden = false;
    applyWeatherFx(); updateSky();
  } catch (e) {}
}
function wxIcon(w) {
  const sun = w.day ? '<circle cx="15" cy="14" r="7" fill="#ffc83d"/>' : '<path d="M19 6a9 9 0 1 0 9 12 7 7 0 0 1-9-12z" fill="#e8e3c6"/>';
  const cloud = '<path d="M11 31h19a6 6 0 0 0 0-12 8 8 0 0 0-15 1 5.5 5.5 0 0 0-4 11z" fill="#dfe7ee"/>';
  const drops = '<path d="M14 34l-2 4M21 34l-2 4M28 34l-2 4" stroke="#5fb4ff" stroke-width="2.4" stroke-linecap="round"/>';
  const bolt = '<path d="M22 30l-4 7h4l-2 5 6-8h-4l2-4z" fill="#ffd400"/>';
  if (w.rain) return cloud + drops + (w.storm ? bolt : '');
  if (w.fog) return cloud + '<path d="M8 35h24M11 39h18" stroke="#c9d3db" stroke-width="2.4" stroke-linecap="round"/>';
  return sun + (w.cloud > 30 ? cloud : '');
}
setInterval(() => { if (wxAt) loadWeather(wxAt); }, 10 * 60e3);

/* sun position → 3D light, sky colour, day/night */
function sunPos(date, lat, lon) {
  const d = (date - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const H = ((gmst * 15 + lon) * rad - ra), phi = lat * rad;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(H));
  return { alt: alt / rad, az: (az / rad + 360) % 360 };
}
function updateSky() {
  if (!ready) return;
  const c = map.getCenter(), s = sunPos(Date.now(), c.lat, c.lng);
  const night = s.alt < -4, dusk = !night && s.alt < 10, grey = wx.rain || wx.cloud > 75 || wx.fog;
  try {
    map.setLight({ anchor: 'map', position: [1.5, s.az, Math.min(Math.max(90 - s.alt, 15), 88)],
      color: night ? '#d8deff' : dusk ? '#ffc28a' : '#ffffff', intensity: night ? 0.4 : grey ? 0.3 : 0.5 });
  } catch (e) {}
  const sky = !cfg.wxfx ? ['#8fd0ff', '#e3f3ff', '#eef6ff'] : night ? ['#081127', '#1d2a4a', '#18213a'] : dusk ? ['#5f7fbf', '#ffb37a', '#f6d2b0'] : grey ? ['#8c98a4', '#c3cad1', '#cdd3d8'] : ['#5fb5ff', '#d8eeff', '#e8f4ff'];
  try { map.setSky({ 'sky-color': sky[0], 'horizon-color': sky[1], 'fog-color': sky[2], 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': wx.fog && cfg.wxfx ? 0.2 : 0.75, 'atmosphere-blend': 0.6 }); } catch (e) {}
  $('map').style.background = sky[0];
  if (factNight !== (night && cfg.wxfx)) {
    const n = night && cfg.wxfx; addFacades(n);
    try { map.setPaintProperty('b3d-roof', 'fill-extrusion-color', n ? '#2c323c' : ['case', ['>', ['coalesce', ['get', 'render_height'], 5], 30], '#8e9aa6', '#d9d3c7']); } catch (e) {}
    try { map.getLayer('background') && map.setPaintProperty('background', 'background-color', n ? '#3a3f46' : '#efece4'); } catch (e) {}
  }
  const filt = !cfg.wxfx ? '' : night ? 'brightness(.82) saturate(.9)' : dusk ? 'sepia(.25) saturate(1.1) brightness(.92)' : grey ? 'brightness(.86) saturate(.75)' : '';
  map.getCanvas().style.filter = filt;
  $('glow').style.opacity = cfg.wxfx && !night && !grey ? (dusk ? 0.9 : 0.6) : 0;
}
setInterval(updateSky, 60e3);

/* rain / storm particles */
const fx = $('fx'), fctx = fx.getContext('2d'); let drops = [], fxRaf = null, flash = 0;
function fxSize() { const d = Math.min(devicePixelRatio || 1, 2); fx.width = innerWidth * d; fx.height = innerHeight * d; fctx.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', fxSize); fxSize();
function applyWeatherFx() {
  $('fog').style.opacity = cfg.wxfx && wx.fog ? 1 : 0;
  if (!cfg.wxfx || !wx.rain) { fxStop(); return; }
  const n = Math.round(Math.min(120 + wx.rain * 90, 650) * (reduced ? 0.4 : 1));
  drops = Array.from({ length: n }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, l: 10 + Math.random() * 18, v: 14 + Math.random() * 10 }));
  if (reduced) { fxDraw(); return; }
  if (!fxRaf) fxLoop();
}
function fxStop() { cancelAnimationFrame(fxRaf); fxRaf = null; fctx.clearRect(0, 0, innerWidth, innerHeight); }
function fxDraw() {
  const W = innerWidth, H = innerHeight, slant = Math.min(wx.wind / 8, 4) * (Math.sin(((wx.windDir || 0) - map.getBearing()) * rad) || 0.3);
  fctx.clearRect(0, 0, W, H);
  if (wx.storm && Math.random() < 0.004) flash = 1;
  if (flash > 0) { fctx.fillStyle = `rgba(235,240,255,${flash * 0.55})`; fctx.fillRect(0, 0, W, H); flash -= 0.06; }
  fctx.strokeStyle = 'rgba(200,220,240,.55)'; fctx.lineWidth = 1.2; fctx.beginPath();
  for (const d of drops) {
    fctx.moveTo(d.x, d.y); fctx.lineTo(d.x + slant * d.l / 6, d.y + d.l);
    d.y += d.v; d.x += slant; if (d.y > H) { d.y = -20; d.x = Math.random() * W; } if (d.x > W) d.x = 0; if (d.x < 0) d.x = W;
  }
  fctx.stroke();
}
function fxLoop() { fxDraw(); fxRaf = requestAnimationFrame(fxLoop); }

/* ---------- sheets / settings ---------- */
function openSheet(id) { closeSheets(); $(id).classList.add('open'); $('shade').style.display = 'block'; }
function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.classList.remove('open')); $('shade').style.display = 'none'; }
$('btnLayers').onclick = () => openSheet('sheetLayers');
$('btnMenu').onclick = () => openSheet('sheetSet');
$('shade').onclick = closeSheets;
document.querySelectorAll('.sheet .x').forEach(b => b.onclick = closeSheets);
document.querySelectorAll('input[data-k]').forEach(i => {
  i.checked = !!cfg[i.dataset.k];
  i.onchange = () => {
    cfg[i.dataset.k] = i.checked; saveCfg();
    if (i.dataset.k === 'traffic' && i.checked && !cfg.ttKey) { toast('লাইভ ট্রাফিকের জন্য সেটিংসে TomTom কী দিন'); openSheet('sheetSet'); $('inTT').focus(); }
    if (i.dataset.k === 'awake') keepAwake(watchId != null);
    applyCfg();
  };
});
$('inLimit').value = cfg.limit;
$('inLimit').onchange = () => { const v = parseInt($('inLimit').value, 10); if (v >= 10 && v <= 200) { cfg.limit = v; saveCfg(); } };
$('inTT').value = cfg.ttKey;
$('inTT').onchange = () => { cfg.ttKey = $('inTT').value.trim(); if (cfg.ttKey) cfg.traffic = true; saveCfg(); document.querySelector('input[data-k=traffic]').checked = cfg.traffic; applyCfg(); };
$('btnTripReset').onclick = () => { trip = { d: 0, max: 0, t: 0 }; store.set('trip', trip); showSpeed(); };
$('btnTrail').onclick = () => { trail = []; store.set('trail', trail); map.getSource('trail') && map.getSource('trail').setData(line([])); };
document.addEventListener('click', e => { if (!$('results').contains(e.target) && e.target !== $('q')) $('results').style.display = 'none'; });

/* ---------- updates (GitHub Releases) ---------- */
const BUILD = window.APP_BUILD || 0, REPO = window.UPDATE_REPO || '';
$('ver').textContent = 'ভার্সন ১.০.' + bn(BUILD);
async function checkUpdate(manual) {
  if (!REPO) { if (manual) toast('এটা লোকাল কপি, আপডেট সার্ভার সেট নেই'); return; }
  try {
    const j = await getJSON(`https://api.github.com/repos/${REPO}/releases/latest`);
    const b = parseInt(String(j.tag_name || '').replace(/\D/g, ''), 10) || 0;
    const a = (j.assets || []).find(a => /\.apk$/i.test(a.name));
    if (b > BUILD && a) {
      $('updVer').textContent = '১.০.' + bn(b); $('updLink').href = a.browser_download_url; $('upd').style.display = 'flex';
    } else if (manual) toast('আপনি সর্বশেষ ভার্সন ব্যবহার করছেন');
  } catch (e) { if (manual) toast('আপডেট চেক করা যায়নি'); }
}
$('btnUpd').onclick = () => checkUpdate(true);
$('updX').onclick = () => $('upd').style.display = 'none';
$('updLink').onclick = e => {
  e.preventDefault(); const url = $('updLink').href;
  if (Cap.Browser) Cap.Browser.open({ url }); else window.open(url, '_system') || (location.href = url);
};

/* ---------- boot ---------- */
map.on('load', () => {
  setupLayers();
  loadWeather(map.getCenter().toArray());
  loadPOI();
  startGPS();
  setTimeout(() => checkUpdate(false), 4000);
});
map.on('idle', synthTrees);
map.on('moveend', () => {
  loadPOI();
  store.set('center', map.getCenter().toArray().map(v => +v.toFixed(5)));
  if (!me && (!wxAt || dist(wxAt, map.getCenter().toArray()) > 20000)) loadWeather(map.getCenter().toArray());
});
map.on('styleimagemissing', () => {});
let netWarn = 0;
map.on('error', e => { if (e && e.error && /Failed to fetch|NetworkError/.test(String(e.error.message)) && !navigator.onLine && Date.now() - netWarn > 30000) { netWarn = Date.now(); toast('ইন্টারনেট সংযোগ নেই'); } });
map.on('zoom', () => { puckEl.style.opacity = map.getZoom() > 16.4 ? 0.35 : 1; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && watchId != null) keepAwake(true); });
}
