const $ = id => document.getElementById(id);
const android = !!window.AndroidHost, ios = !!window.IOSHost, phone = android || ios, calls = new Map(); let callId = 0;
window.hostReply = (id, ok, value) => { const c = calls.get(id); calls.delete(id); ok ? c?.[0](value) : c?.[1](new Error(value)); };
function host(op, data = {}) {
  if (!android) return window.webkit.messageHandlers.host.postMessage({ op, ...data });
  return new Promise((ok, no) => {
    const id = ++callId, { data: bytes, ...rest } = data; calls.set(id, [ok, no]);
    if (bytes) for (let i = 0; i < bytes.length; i += 4e6) AndroidHost.chunk(id, bytes.slice(i, i + 4e6));
    AndroidHost.call(id, JSON.stringify({ op, ...rest }));
  });
}
const FIELDS = [['brand', 'Brand'], ['model', 'Camera'], ['lens', 'Lens'], ['focal', 'Focal length'], ['aperture', 'Aperture'], ['shutter', 'Shutter'], ['iso', 'ISO'],
  ['date', 'Date'], ['time', 'Time'], ['location', 'Location'], ['author', 'Photo by'], ['title', 'Title'], ['caption', 'Caption']];
const HINT = { focal: '24mm', aperture: 'f/4.5', shutter: '1/250s', iso: '100', location: 'Place', author: 'Your name' };
const S = { photos: [], active: 0, tpl: 'one-line', cat: 'Hot', style: {}, off: {}, presets: [], author: '', seq: 0, session: 0, busy: false, saved: false };

const presetOf = id => S.presets.find(p => p.id === id);
const baseOf = id => TEMPLATES.find(t => t.id === (presetOf(id)?.base || id)) || TEMPLATES[0];
const tpl = () => baseOf(S.tpl);
const photo = () => S.photos[S.active];
const small = () => innerWidth < 760, open = () => document.body.dataset.sheet;
const LABEL = { Hot: 'Popular', Param: 'Minimal', Frame: 'Frames', Collage: 'Collage', Cover: 'Covers', Mine: 'Mine' };
/** Collages start from the selected photo and continue along the strip. */
const slots = (t, n = S.active) => Array.from({ length: Math.min(t.slots || t.upTo || 1, S.photos.length) }, (_, i) => S.photos[(n + i) % S.photos.length]);
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That photo could not be opened')); i.src = src; });
const imgURL = (path, max) => `/img?p=${encodeURIComponent(path)}&max=${max}`;
const store = () => host('store', { json: JSON.stringify({ presets: S.presets, author: S.author, off: S.off, style: { ...S.style, markImg: undefined }, tpl: S.tpl, cat: S.cat }) });

function toast(msg, action) {
  const t = $('toast'); t.textContent = msg;
  if (action) { const b = document.createElement('button'); b.textContent = action[0]; b.onclick = action[1]; t.append(b); }
  t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), action ? 7000 : 3500);
}
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message || String(e)); } };

async function makePhoto(p) {
  const img = await loadImg(imgURL(p.path, 1600));
  if (!p.info.author) p.info.author = S.author;
  // Some cameras store their file name, such as DSC_0001, as the title.
  if (/^[a-z_]{2,4}[_-]?\d{3,}$/i.test(p.info.title || '')) p.info.title = '';
  return { ...p, id: ++S.seq, img, info: { ...p.info }, original: { ...p.info }, crop: { z: 1, x: .5, y: .5 } };
}
async function addPhotos(list) {
  const was = S.photos.length, session = S.session; let bad = 0;
  for (const p of list) {
    let made; try { made = await makePhoto(p); } catch { bad++; }
    if (session !== S.session) return;
    if (made) S.photos.push(made);
  }
  if (S.photos.length > was) S.active = was;
  if (bad || !list.length) toast(bad ? `${bad} file${bad > 1 ? 's' : ''} could not be opened` : 'No photos found there');
  refresh();
}

const HAN = '"Han Serif"', BIG = { 'Mi Sans': 'MiSans', 'Han Serif': HAN, Baskerville: HAN, Didot: HAN, Bodoni: HAN, Georgia: HAN }, loaded = {};
const fontReady = (t, style = {}) => Promise.all([style.font || t.font || 'Mi Sans', t.serif && 'Han Serif'].filter(Boolean).map(bigFont));
const bigFont = name => !BIG[name] ? null : loaded[name] ||= Promise.all([400, 700].map(w => document.fonts.load(`${w} 20px ${BIG[name]}`)));

let queued = 0;
async function draw() {
  S.saved = false;
  await fontReady(tpl(), S.style);
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => {
    const p = photo(); $('view').hidden = !p; $('empty').hidden = !!p; if (!p) return;
    const c = renderFrame(tpl(), slots(tpl()), p.info, S.style, innerWidth < 760 ? 1300 : 1800), v = $('view');
    v.width = c.width; v.height = c.height; v.getContext('2d', SOFT).drawImage(c, 0, 0);
  });
}
let cardTimer = 0;
const later = () => { clearTimeout(cardTimer); cardTimer = setTimeout(cards, 400); };

function tabs() {
  $('tabs').replaceChildren(...['Hot', 'Param', 'Frame', 'Collage', 'Cover', 'Mine'].map(c => {
    const b = document.createElement('button'); b.textContent = LABEL[c]; b.className = c === S.cat ? 'on' : ''; b.onclick = () => { S.cat = c; tabs(); cards(); $('scroller').scrollTop = 0; }; return b;
  }));
}
/** Cards draw the user's own photo; built-in cards show the template's own look, not the current overrides. */
let cardRun = 0;
async function cards() {
  if (small() && photo() && open() !== 'templates') return;
  const run = ++cardRun, list = S.cat === 'Mine' ? S.presets : TEMPLATES.filter(t => t.cat === S.cat);
  const made = list.map(item => {
    const b = document.createElement('div'); b.className = 'card' + (item.id === S.tpl ? ' on' : ''); b.dataset.id = item.id; b.tabIndex = 0; b.setAttribute('role', 'button');
    b.onclick = () => choose(item.id); b.onkeydown = e => { if (e.key === 'Enter') choose(item.id); };
    const cv = document.createElement('canvas'), s = document.createElement('span'); s.textContent = item.name; cv.width = 260; cv.height = 180; b.append(cv, s);
    if (presetOf(item.id)) {
      const d = document.createElement('button'); d.className = 'del'; d.textContent = 'Delete';
      d.onclick = e => { e.stopPropagation(); S.presets = S.presets.filter(p => p !== item); if (S.tpl === item.id) S.tpl = item.base; store(); cards();
        toast(`Deleted ${item.name}`, ['Undo', () => { S.presets.push(item); store(); cards(); }]); };
      b.append(d);
    }
    return { b, cv, item };
  });
  $('cards').replaceChildren(...made.map(m => m.b));
  if (!list.length) { const p = document.createElement('p'); p.className = 'none'; p.textContent = 'No presets yet. Style any template, then choose Save as my preset.'; $('cards').append(p); }
  let at = 0;
  for (const { cv, item } of made) {
    await fontReady(baseOf(item.id), item.style); if (run !== cardRun) return;
    const t = baseOf(item.id);
    const own = photo(), shots = own ? slots(t) : samples(at++, t.slots || 1);
    const c = renderFrame(t, shots, shots[0].info, item.style ? await hydrate(item.style) : logoFor(item.id, S.style), small() ? 620 : 560);
    cv.replaceWith(c); // a canvas resized in place can stay partly unpainted on Android
    await new Promise(r => setTimeout(r));
  }
}
/** Without a photo the gallery shows drawn landscapes, so every template can be judged before choosing one. */
let scenes;
function samples(at, n) {
  scenes ||= [
    { sky: ['#27345f', '#b0607a', '#f6b27a'], sun: ['#ffe2b0', .62, .5, 46], hills: ['#8d5670', '#5d3f63', '#392c50', '#1d1a33'], info: { location: 'Spiti Valley, India', title: 'Last light' } },
    { sky: ['#7fa9b5', '#c5d8d2', '#f3e6cf'], sun: ['#fff8e6', .3, .42, 34], hills: ['#a3bdb8', '#6f9696', '#44706f', '#22484c'], info: { location: 'Munnar, India', title: 'Quiet hills' } },
    { sky: ['#e3cdb0', '#efd9bb', '#f8ead2'], sun: ['#fffaf0', .72, .3, 40], hills: ['#d9ab7a', '#c4824e', '#9a5733', '#5f3323'], info: { location: 'Jaisalmer, India', title: 'Warm sand' } },
  ].map((s, k) => {
    const c = document.createElement('canvas'), w = c.width = 1200, h = c.height = 800, x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, h * .75);
    s.sky.forEach((v, i) => g.addColorStop(i / 2, v)); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const [col, sx, sy, r] = s.sun, glow = x.createRadialGradient(sx * w, sy * h, r * .5, sx * w, sy * h, r * 7); glow.addColorStop(0, col + '99'); glow.addColorStop(1, col + '00'); x.fillStyle = glow; x.fillRect(0, 0, w, h);
    x.fillStyle = col; x.beginPath(); x.arc(sx * w, sy * h, r, 0, 7); x.fill();
    s.hills.forEach((v, i) => {
      const f = x.createLinearGradient(0, h * (.45 + i * .13), 0, h); f.addColorStop(0, v); f.addColorStop(1, s.hills[Math.min(3, i + 1)]); x.fillStyle = f; x.beginPath(); x.moveTo(0, h);
      for (let q = 0; q <= w; q += 6) { const a = q / w * 6.28; x.lineTo(q, h * (.54 + i * .125) - 58 * Math.sin(a * (.8 + i * .22) + k * 2 + i * 1.9) - 24 * Math.sin(a * (2.3 + i * .4) + i + k)); }
      x.lineTo(w, h); x.fill();
    });
    return { img: c, crop: { z: 1, x: .5, y: .5 }, info: { brand: ['Leica', 'FUJIFILM', 'SONY'][k], model: ['M11', 'X-T5', 'α6100'][k], lens: ['Summilux 35mm f/1.4', 'XF 23mm f/2', 'E 35mm f/1.8'][k], focal: ['35mm', '23mm', '35mm'][k], aperture: ['f/1.4', 'f/5.6', 'f/1.8'][k], shutter: ['1/500s', '1/125s', '1/250s'][k], iso: ['100', '160', '100'][k], date: ['2026-10-18', '2026-08-02', '2026-12-05'][k], time: ['17:42', '06:20', '16:55'][k], author: '', ...s.info } };
  });
  return Array.from({ length: n }, (_, i) => scenes[(at + i) % 3]);
}
const choose = async id => {
  if (!small()) return pick(id);
  if (photo()) { sheet(''); return pick(id); }
  await pick(id, undefined, true); actions.open();
};
async function hydrate(style) {
  const s = { ...style, hidden: [...(style.hidden || [])], markImg: null };
  if (s.markSrc) s.markImg = await loadImg(s.markSrc).catch(() => null);
  return s;
}
/** Each template remembers what was turned off on it, so details hidden on one frame still show on the next. Presets carry their own style. */
const turnOff = change => { if (!presetOf(S.tpl)) S.off[S.tpl] = { ...S.off[S.tpl], ...change }; };
/** The logo that follows the user between templates; "No logo" stays with the template it was chosen on. */
const logoFor = (id, old) => { const shown = old.mark === 'none' ? old.shownMark : old.mark; return { mark: S.off[id]?.logo ? 'none' : shown, shownMark: shown, markSrc: old.markSrc, markImg: old.markImg }; };
const pick = guard(async (id, old = S.style, keepCards = false) => {
  const p = presetOf(id); S.tpl = id;
  const style = p ? await hydrate(p.style) : { ...logoFor(id, old), hidden: [...(S.off[id]?.hidden || [])], dateFormat: old.dateFormat };
  if (S.tpl !== id) return;
  S.style = style; store(); document.querySelectorAll('.card').forEach(c => c.classList.toggle('on', c.dataset.id === id)); refresh(keepCards);
});
/** Templates that need more photos than are loaded are skipped. Passing through a preset must not leak its logo into the next template. */
let ownStyle = null;
async function flip(dir) {
  // On a phone the categories take turns, so each tap looks different from the last.
  const cats = ['Hot', 'Frame', 'Cover', 'Param', 'Collage'], turn = t => TEMPLATES.filter(q => q.cat === t.cat).indexOf(t) * 10 + cats.indexOf(t.cat);
  const order = small() ? [...TEMPLATES].sort((a, b) => turn(a) - turn(b)) : TEMPLATES;
  const all = [...order, ...S.presets].filter(t => (baseOf(t.id).slots || 1) <= S.photos.length || t.id === S.tpl);
  const next = all[(all.findIndex(t => t.id === S.tpl) + dir + all.length) % all.length];
  const from = presetOf(S.tpl) ? ownStyle || S.style : ownStyle = S.style;
  const cat = presetOf(next.id) ? 'Mine' : next.cat, same = cat === S.cat; S.cat = cat;
  await pick(next.id, from, same);
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches) $('view').animate([{ opacity: .2, transform: `translateX(${dir * 26}px)` }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
  document.querySelector('.card.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
function field(label, el, eye) {
  const r = document.createElement('div'); r.className = 'f'; const l = document.createElement('label'); l.textContent = label; el.id = el.id || 'i-' + label.replace(/\W/g, ''); l.htmlFor = el.id;
  r.append(l, el); if (eye) r.append(eye); else el.style.gridColumn = '2 / 4'; return r;
}
/** Shows only the fields that end up on this frame. */
function printed() {
  const p = photo(); if (!p) return;
  // The second pass shows everything, so a hidden or empty detail stays listed and can be turned back on.
  const use = new Set(), full = Object.fromEntries(FIELDS.map(([k]) => [k, p.info[k] || (k === 'date' ? '2026-01-01' : 'x')]));
  renderFrame(tpl(), slots(tpl()), p.info, S.style, 160, use); renderFrame(tpl(), slots(tpl()), full, { ...S.style, hidden: [] }, 160, use);
  document.querySelectorAll('#fields [data-k]').forEach(r => { r.hidden = !use.has(r.dataset.k); });
  $('logo').hidden = document.querySelector('[data-tab=logo]').hidden = !use.has('mark');
  S.dated = use.has('date');
}
/** Tries two colours; a setting that changes nothing on this frame is not worth showing. */
function matters(k) {
  const p = photo(); if (!p) return true;
  const [a, b] = ['#ff00ff', '#00ff00'].map(v => { const c = renderFrame(tpl(), slots(tpl()), p.info, { ...S.style, [k]: v }, 300); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; });
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 8) return true;
  return false;
}
function infoPanel() {
  const p = photo(), t = tpl(), hidden = new Set(S.style.hidden || []);
  logoButton();
  $('fields').replaceChildren(...FIELDS.map(([k, label]) => {
    const i = document.createElement(k === 'caption' ? 'textarea' : 'input'); i.id = 'f-' + k; i.disabled = !p;
    if (k === 'date' || k === 'time') i.type = k;
    i.value = p?.info[k] ?? ''; i.placeholder = t[k] || HINT[k] || ''; i.classList.toggle('blank', !i.value);
    i.oninput = () => { p.info[k] = i.value; i.classList.toggle('blank', !i.value); if (k === 'brand') logoButton(); if (k === 'author') { S.author = i.value; store(); } printed(); draw(); later(); };
    const e = document.createElement('button'), off = hidden.has(k); e.className = 'eye'; e.title = off ? 'Show on frame' : 'Hide on frame'; e.setAttribute('aria-label', `${e.title}: ${label}`); e.innerHTML = EYE + (off ? '<path d="M4 20L20 4"/>' : '') + '</svg>';
    e.onclick = () => { off ? hidden.delete(k) : hidden.add(k); S.style.hidden = [...hidden]; turnOff({ hidden: [...hidden] }); store(); infoPanel(); draw(); later(); };
    const row = field(label, i, e); row.dataset.k = k; if (off) row.classList.add('off'); return row;
  }));
  printed();
  if (p?.gps && !p.info.location && !$('f-location').parentElement.hidden) {
    const b = document.createElement('button'); b.className = 'wide'; b.textContent = 'Look up place from GPS'; b.title = 'Sends the coordinates to Apple Maps';
    b.onclick = guard(async () => { p.info.location = await host('place', { gps: p.gps }); refresh(); }); $('fields').append(b);
  }
}
const FONT_LIST = Object.entries({ 'Mi Sans': 'Mi Sans', 'Han Serif': 'Han Serif', Avenir: 'Nunito Sans', Helvetica: 'Inter', Futura: 'Jost', Optima: 'Marcellus', Baskerville: 'Libre Baskerville', Didot: 'GFS Didot', Bodoni: 'Libre Bodoni', Georgia: 'Gelasio', Typewriter: 'Courier Prime', Mono: 'JetBrains Mono' });
function select(opts, value, on) {
  const s = document.createElement('select'); for (const [v, l] of opts) s.add(new Option(l, v, false, v === value)); s.onchange = () => on(s.value); return s;
}
function range(min, max, step, value, on) { const r = document.createElement('input'); Object.assign(r, { type: 'range', min, max, step, value }); r.oninput = () => on(+r.value); return r; }
function stylePanel() {
  if (small() && !['style', 'crop'].includes(open())) return;
  const st = S.style, t = tpl(), set = (k, v) => { st[k] = v; draw(); store(); };
  const col = (k, def) => { const c = document.createElement('input'); c.type = 'color'; c.value = st[k] || t[k] || def; c.oninput = () => set(k, c.value); return c; };
  const dark = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 < 120; };
  // A dark background needs light text, unless the text colour was chosen by hand.
  const paper = v => { if (!st.ink || st.autoInk) { st.ink = v && dark(v) !== dark(t.bg || '#ffffff') ? dark(v) ? '#f4f0e8' : '#1c1a18' : undefined; st.autoInk = !!st.ink; } set('bg', v); stylePanel(); };
  const swatches = () => {
    const w = document.createElement('div'); w.className = 'swatches'; const tone = photo() ? new Pen(null, 1, [photo()], {}, t).tone : null;
    for (const [v, name] of [['', 'Original'], ['#ffffff', 'White'], ['#f4f1ea', 'Ivory'], ['#e6d8c3', 'Sand'], ...(tone ? [[tone.light, 'Photo tint'], [tone.dark, 'Dark photo tint']] : []), ['#2b2a28', 'Charcoal'], ['#000000', 'Black']]) {
      const b = document.createElement('button'); b.title = name; b.setAttribute('aria-label', name); b.className = (st.bg || '') === v ? 'on' : ''; if (v) b.style.background = v; else b.textContent = 'Auto'; b.onclick = () => paper(v || undefined); w.append(b);
    }
    const c = col('bg', '#ffffff'); c.onchange = () => paper(c.value); c.title = 'Custom colour'; w.append(c); return w;
  };
  const ink = col('ink', '#111111'); ink.addEventListener('input', () => { st.autoInk = false; });
  const rows = [
    matters('bg') && field('Background', swatches()), matters('ink') && field('Text colour', ink), matters('accent') && field('Accent', col('accent', '#c9a25e')),
    field('Font', select(FONT_LIST, st.font || t.font || 'Mi Sans', v => set('font', v))),
    field('Text size', range(.7, 1.5, .05, st.textScale || 1, v => set('textScale', v))),
    S.dated !== false && field('Date', select([['auto', 'Template default'], ['long', '20 Dec 2026'], ['dot', '2026.12.20'], ['slash', '2026/12/20'], ['indian', '20/12/2026']], st.dateFormat || 'auto', v => set('dateFormat', v))),
    field('Photo', select([['', 'Colour'], ['1', 'Black and white']], st.mono ? '1' : '', v => set('mono', !!v))),
  ];
  $('style').replaceChildren(...rows.filter(Boolean));
  const p = photo(); $('cropbox').hidden = !p; if (!p) return;
  const c = p.crop, on = k => v => { c[k] = v; draw(); };
  $('crop').replaceChildren(field('Zoom', range(1, 3, .01, c.z, on('z'))), field('Left / right', range(0, 1, .01, c.x, on('x'))), field('Up / down', range(0, 1, .01, c.y, on('y'))));
}
function strip() {
  const add = document.createElement('button'); add.textContent = 'Add photos'; add.onclick = actions.open;
  const lib = document.createElement('button'); lib.textContent = 'From LightCraft'; lib.onclick = actions.library; lib.hidden = phone;
  $('strip').hidden = small() && S.photos.length < 2;
  $('strip').replaceChildren(add, lib, ...S.photos.map((p, i) => {
    const d = document.createElement('div'); d.className = 'shot' + (i === S.active ? ' on' : ''); const im = document.createElement('img'); im.src = p.img.src; im.alt = p.name; im.onclick = () => { S.active = i; refresh(); };
    const x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Remove ' + p.name); x.onclick = () => { S.photos.splice(i, 1); S.active = Math.max(0, Math.min(S.active - (i < S.active), S.photos.length - 1)); refresh(); };
    d.append(im, x); return d;
  }));
}
function refresh(keepCards = false) {
  document.body.classList.toggle('home', !photo());
  tabs(); infoPanel(); stylePanel(); strip(); draw(); if (!keepCards) cards();
  $('flip').hidden = !photo(); $('flipname').textContent = $('topname').textContent = (presetOf(S.tpl) || tpl()).name;
  const n = S.photos.length; for (const id of ['export', 'savepreset', 'savepreset2', 'reset']) $(id).disabled = !n;
  $('exportall').hidden = n < 2 || (tpl().slots || 1) > 1; $('exportall').textContent = small() ? `Save all ${n} photos` : `Export all ${n}`; if (small()) $('export').textContent = 'Save this photo';
  if (small() && open() === 'logo') brandGrid($('logogrid'));
}

/** Compares the finished frame with a small preview of it; a photo that failed to draw shows up as a large difference. */
async function lostPhoto(cv, t, list, src) {
  const small = c => { const o = document.createElement('canvas'); o.width = o.height = 24; const x = o.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, 24, 24); return x.getImageData(0, 0, 24, 24).data; };
  const a = small(cv), b = small(renderFrame(t, src, src[0].info, S.style, 1200)); let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length > 24;
}
/** Full-size render; only the photos in this frame are decoded, then released. */
async function full(index) {
  const t = tpl(), src = slots(t, index), list = []; await fontReady(t, S.style);
  // Six- and nine-photo grids print each photo small, so they load at the size they need.
  const max = src.length > 3 ? (phone ? 3000 : 4500) : 0, once = {};
  for (const p of src) list.push({ ...p, preview: p.img, img: await (once[p.path] ||= loadImg(imgURL(p.path, max))) });
  const cv = renderFrame(t, list, src[0].info, S.style);
  if (await lostPhoto(cv, t, list, src)) throw new Error('This phone ran out of memory for that photo. Close other apps and try again');
  // toBlob waits for idle moments, which a phone may not have for over ten seconds; this encodes straight away.
  let data = '';
  for (const q of [1, .95]) { data = cv.toDataURL('image/jpeg', q).split(',')[1] || ''; if (data) break; }
  cv.width = cv.height = 0;
  if (!data) throw new Error('This frame is too large to export');
  const hidden = new Set(S.style.hidden || []);
  return { data, info: Object.fromEntries(Object.entries(src[0].info).filter(([k, v]) => v && !hidden.has(k)).map(([k, v]) => [k, String(v)])) };
}
async function renderOnce(photos, id, set) {
  S.style = {}; await addPhotos(photos); if (!photo()) throw new Error('no photo');
  if (!presetOf(id) && !TEMPLATES.some(t => t.id === id)) throw new Error('templates: ' + TEMPLATES.map(t => t.id).join(' '));
  S.tpl = id; if (presetOf(id)) S.style = await hydrate(presetOf(id).style);
  const known = new Set(FIELDS.map(f => f[0])); for (const [k, v] of Object.entries(set)) known.has(k) ? photo().info[k] = v : S.style[k] = v;
  return full(S.active = 0);
}
const SAVED = ios ? 'Saved to Photos' : android ? 'Saved to Pictures' : 'Exported';
/** The loader only moves by transform and opacity, so it keeps going while the page is busy drawing. Resolves once it is on screen. */
const setBusy = (on, text = 'Saving your frame') => { S.busy = on; if (on) $('saving').querySelector('p').textContent = text; $('saving').classList.toggle('on', on); document.querySelectorAll('#top button, #mob button, #flip button').forEach(b => { b.disabled = on; }); $('mobsave').lastElementChild.textContent = on ? 'Saving' : 'Save'; return new Promise(r => { requestAnimationFrame(() => setTimeout(r, 60)); setTimeout(r, 250); }); };
/** On phones a finished export offers what usually comes next. */
const saved = (paths, msg) => { if (!small()) return toast(msg, [phone ? 'Share' : 'Show in Finder', () => host('reveal', { paths })]); S.last = paths; $('done').querySelector('span').textContent = paths.length > 1 ? `${paths.length} photos saved` : SAVED; sheet('done'); };
const actions = {
  open: guard(async () => { const l = await host('open'); if (l.length) await addPhotos(l); }),
  change: guard(async () => { const l = await host('open'); if (!l.length) return; sheet(''); S.session++; S.photos = []; S.active = 0; await addPhotos(l); }),
  library: guard(async () => {
    const g = $('libgrid'); g.innerHTML = '<p>Reading your LightCraft library</p>'; $('lib').showModal();
    let items; try { items = await host('library'); } catch (e) { g.innerHTML = '<p></p>'; g.firstChild.textContent = e.message; return; }
    if (!items.length) { g.innerHTML = '<p>There are no photos of yours in LightCraft yet. Import some there, or use Add photos here.</p>'; return; }
    g.replaceChildren(...items.map(it => { const b = document.createElement('button'), im = document.createElement('img'); im.src = imgURL(it.thumb, 360); im.alt = ''; b.append(im, it.name);
      b.onclick = guard(async () => { b.disabled = true; try { await addPhotos([await host('libraryOpen', { item: it })]); $('lib').close(); } finally { b.disabled = false; } }); return b; }));
  }),
};
document.querySelectorAll('[data-act]').forEach(b => b.onclick = actions[b.dataset.act]);
$('libclose').onclick = () => $('lib').close();
$('flipback').onclick = () => flip(-1); $('flipnext').onclick = $('mobflip').onclick = () => flip(1);
$('mobphoto').onclick = $('another').onclick = () => actions.change();
$('mobsave').onclick = () => S.photos.length > 1 && (tpl().slots || 1) < 2 ? sheet('export') : $('export').click();
$('share').onclick = () => host('reveal', { paths: S.last });
$('savepreset2').onclick = () => $('savepreset').click();
$('leave').onclick = () => leave();
{ let from = null;
  $('stage').addEventListener('touchstart', e => { from = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  $('stage').addEventListener('touchend', e => { if (!from || !photo() || S.busy) return; const t = e.changedTouches[0], dx = t.clientX - from[0], dy = t.clientY - from[1]; from = null; if (Math.abs(dx) > 48 && Math.abs(dx) > 2 * Math.abs(dy)) flip(dx < 0 ? 1 : -1); }, { passive: true }); }
$('reset').onclick = () => { photo().info = { ...photo().original }; refresh(); };
$('restyle').onclick = () => { S.style = {}; delete S.off[S.tpl]; store(); refresh(); };
$('savepreset').onclick = () => { $('pname').value = ''; $('namer').returnValue = ''; $('namer').showModal(); };
$('ncancel').onclick = () => $('namer').close('');
$('namer').onclose = () => {
  if ($('namer').returnValue !== 'ok') return;
  const { markImg, ...style } = S.style, p = { id: 'my-' + Date.now(), name: $('pname').value.trim() || 'My preset', base: tpl().id, style: structuredClone(style) };
  S.presets.push(p); S.tpl = p.id; S.cat = 'Mine'; store(); refresh(); toast(`Saved ${p.name}`);
};
$('export').onclick = guard(async () => {
  sheet(''); const path = await host('saveTo', { name: `${photo().name}-${tpl().id}.jpg` }); if (!path) return;
  $('export').disabled = true; $('export').textContent = 'Exporting';
  try { await setBusy(true); const out = await host('write', { ...await full(S.active), path }); S.saved = true; saved([out], SAVED); }
  finally { setBusy(false); $('export').disabled = false; $('export').textContent = small() ? 'Save this photo' : 'Export'; }
});
$('exportall').onclick = guard(async () => {
  sheet(''); const dir = await host('folder'); if (!dir) return; const b = $('exportall'); b.disabled = true; setBusy(true); const done = [];
  try { for (let i = 0; i < S.photos.length; i++) { b.textContent = `Exporting ${i + 1} of ${S.photos.length}`; await setBusy(true, `Saving ${i + 1} of ${S.photos.length}`); done.push(await host('write', { ...await full(i), path: `${dir}/${S.photos[i].name}-${tpl().id}.jpg`, unique: true })); }
    S.saved = true; saved(done, `Exported ${S.photos.length} photos`); }
  finally { const saved = S.saved; setBusy(false); b.disabled = false; refresh(); S.saved = saved; }
});

function drawMark(cv, brand, mark, ink = '#111111', word) {
  const d = Math.min(3, devicePixelRatio || 1), w = 104, h = 52; cv.width = w * d; cv.height = h * d;
  const x = cv.getContext('2d'); x.scale(d, d);
  const pen = new Pen(x, d, [], { mark, markImg: S.style.markImg, ink }, {}), size = 34;
  const probe = new Pen(document.createElement('canvas').getContext('2d'), 1, [], pen.style, {}).mark({ brand }, 0, 0, size, { word });
  pen.mark({ brand }, w / 2, h / 2, probe > 92 ? size * 92 / probe : size, { a: 'c', word });
}
function logoButton() {
  const p = photo(), mode = S.style.mark || 'auto', b = $('logo'), has = p && mode !== 'none' && (p.info.brand || mode === 'image');
  b.disabled = !p; b.classList.toggle('empty', !has); b.lastElementChild.textContent = has ? 'Change logo' : 'Choose a logo';
  if (p) drawMark(b.firstElementChild, p.info.brand, mode);
}
function brandGrid(g = $('brandgrid')) {
  const q = g.id === 'brandgrid' ? $('brandq').value.trim().toLowerCase() : '', p = photo(), out = [];
  const tile = (label, on, fn, paint) => {
    const b = document.createElement('button'), s = document.createElement('span'); b.className = 'brand' + (on ? ' on' : ''); s.textContent = label;
    const c = document.createElement(paint ? 'canvas' : 'i'); if (paint) paint(c); else c.textContent = label === 'No logo' ? '∅' : label === 'My own image' ? '+' : 'Auto';
    b.append(c, s); b.onclick = fn; return b;
  };
  const choose = (mark, brand) => { if (mark !== 'none') S.style.shownMark = mark; else if (S.style.mark !== 'none') S.style.shownMark = S.style.mark; S.style.mark = mark; turnOff({ logo: mark === 'none' }); if (brand !== undefined) p.info.brand = brand; $('brands').close(); store(); refresh(); };
  const head = t => { if (g.id !== 'brandgrid') return; const h = document.createElement('h3'); h.textContent = t; out.push(h); };
  const mode = S.style.mark || 'auto', mine = markOf(p.info.brand);
  if (!q) out.push(tile('Match photo', mode === 'auto', () => choose('auto', p.original.brand)), tile('No logo', mode === 'none', () => choose('none')),
    tile('My own image', mode === 'image', guard(async () => { const src = await host('logo'); if (!src) return; S.style.markSrc = src; S.style.markImg = await loadImg(src); choose('image'); })));
  for (const group of ['Cameras', 'Phones']) {
    const list = MARKS.filter(m => m.group === group && m.label.toLowerCase().includes(q)); if (!list.length) continue;
    head(group);
    for (const m of list) for (const kind of ['icon', 'text'].filter(k => m[k]))
      out.push(tile(m.icon && m.text ? `${m.label} ${kind}` : m.label, m === mine && mode === kind, () => choose(kind, BRAND_NAME[m.key] || m.label), c => drawMark(c, BRAND_NAME[m.key] || m.label, kind)));
  }
  if (!out.length) { const n = document.createElement('p'); n.textContent = 'No brand by that name. Type it in the Brand field to print it as text.'; out.push(n); }
  g.replaceChildren(...out);
}
const BRAND_NAME = { sony: 'SONY', lumix: 'Panasonic', ricoh: 'RICOH', google: 'Google' };
$('logo').onclick = () => { $('brandq').value = ''; brandGrid(); $('brands').showModal(); $('brands').focus(); };
$('brandq').oninput = () => brandGrid(); $('brandsclose').onclick = () => $('brands').close();

const sheet = name => {
  document.body.dataset.sheet = name || ''; document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'templates') { S.cat = presetOf(S.tpl) ? 'Mine' : tpl().cat; tabs(); cards(); }
  if (name === 'style' || name === 'crop') stylePanel();
  if (name === 'logo') brandGrid($('logogrid'));
};
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => sheet(b.dataset.tab));
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => sheet(''));
/** Back to the gallery; the photo can still be brought back. */
function leave() {
  const { photos, active } = S; startFresh();
  toast('Photo closed', ['Undo', () => { S.photos = photos; S.active = active; refresh(); }]);
}
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => sheet(document.body.dataset.sheet === b.dataset.open ? '' : b.dataset.open));
// iPhones shrink the page for the keyboard but leave the field being typed in out of sight.
if (ios) for (const e of ['resize', 'focusin']) addEventListener(e, () => setTimeout(() => document.activeElement?.closest('.f')?.scrollIntoView({ block: 'center' }), 350));
window.goBack = () => { const d = document.querySelector('dialog[open]'); if (d) { d.close(''); return true; } if (document.body.dataset.sheet) { sheet(''); return true; } if (S.busy) return 'busy'; if (photo() && small()) { leave(); return true; } return false; };
/** The phone calls this each time the app is opened again; the template, presets and name are kept. */
window.startFresh = () => {
  if (S.busy) return;
  document.querySelectorAll('dialog[open]').forEach(d => d.close('')); sheet(''); $('toast').classList.remove('on');
  S.session++; S.photos = []; S.active = 0; refresh();
};
/** iPhones do not say whether the app was reopened or switched back to, so unexported work survives a short absence. */
window.resumed = away => { const fresh = !S.busy && (S.saved || away > 300); if (fresh) startFresh(); return fresh; };
if (phone) { document.querySelectorAll('[data-act="library"]').forEach(b => b.remove()); document.querySelector('#empty [data-act="open"]').className = 'primary'; document.querySelector('#empty p').textContent = 'Choose photos here, or share them to this app from your gallery.'; }

/** Updates come from the project's GitHub releases. Android installs them itself; an iPhone or Mac can only be sent to the release page. */
const APK = 'Frames-Android.apk', U = { version: '', latest: null, state: '', error: '', done: 0 };
const newer = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(n => parseInt(n) || 0)); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function updatePanel() {
  const l = U.latest, has = l && newer(l.version, U.version), loading = U.state === 'download', b = $('upgo');
  $('updated').textContent = has ? `Update to ${l.version}` : `Version ${U.version}`; $('updated').classList.toggle('new', !!has); $('updated').setAttribute('aria-label', has ? `Update to version ${l.version}` : `Version ${U.version}, check for updates`);
  $('uptitle').textContent = U.state === 'check' ? 'Checking for updates' : has ? `Version ${l.version} is available` : U.error ? 'Could not check' : 'You have the latest version';
  $('uptext').textContent = U.error || (!has || (android && l.apk) ? `This is version ${U.version}` : ios ? `This is version ${U.version}. Install the new one the same way you installed this one.` : android ? `This is version ${U.version}. Get the new one from the download page.` : `This is version ${U.version}. On a Mac, get the latest code and run build.sh again.`);
  $('upnotes').textContent = has ? l.notes : '';
  $('upbar').hidden = !loading; $('upbar').value = U.done;
  b.disabled = loading || U.state === 'check'; b.textContent = loading ? `Downloading ${U.done}%` : !has ? 'Check again' : !android || !l.apk ? 'Open download page' : U.state === 'ready' ? 'Install' : 'Download and install';
}
window.updateProgress = n => { U.done = n; updatePanel(); };
async function checkUpdates() {
  if (U.state) return;
  U.state = 'check'; U.error = ''; updatePanel();
  try {
    const r = JSON.parse(await host('latest')), apk = (r.assets || []).find(a => a.name === APK), lines = (r.body || '').replace(/\r/g, '').replace(/\*\*|`/g, '').trim().split('\n'), points = lines.filter(s => /^[-*] /.test(s));
    U.latest = { version: r.tag_name.replace(/^v/i, ''), page: r.html_url, notes: (points.length ? points.map(s => '•' + s.slice(1)) : lines).join('\n'), apk: apk && { url: apk.browser_download_url, sha256: (apk.digest || '').replace('sha256:', '') } };
  } catch (e) { U.error = 'Check your internet connection and try again.'; }
  U.state = ''; updatePanel();
}
async function getUpdate() {
  const l = U.latest;
  if (!l || !newer(l.version, U.version)) return checkUpdates();
  if (!android || !l.apk) return host('link', { url: l.page });
  U.error = '';
  try {
    if (U.state !== 'ready') { U.state = 'download'; U.done = 0; updatePanel(); await host('download', l.apk); U.state = 'ready'; updatePanel(); }
    // Closing the panel during the download keeps the file, and Install waits for the user.
    if ($('updates').open) await host('install');
  } catch (e) { U.state = ''; U.error = e.message; updatePanel(); }
}
$('updated').onclick = () => { updatePanel(); $('updates').showModal(); if (!U.latest || !newer(U.latest.version, U.version)) checkUpdates(); };
$('upclose').onclick = () => $('updates').close(); $('upgo').onclick = guard(getUpdate);

var booted = (async () => {
  try { const s = JSON.parse(await host('load')); Object.assign(S, { presets: s.presets || [], author: s.author || '', off: s.off || {}, tpl: s.tpl || S.tpl, cat: s.cat || S.cat, style: await hydrate(s.style || {}) }); }
  catch (e) { toast('Saved presets could not be read'); }
  const small = ['Inter', 'Libre Bodoni', 'GFS Didot', 'Libre Baskerville', 'Gelasio', 'Jost', 'Nunito Sans', 'Marcellus', 'Courier Prime', 'JetBrains Mono'];
  await Promise.all(small.flatMap(f => [400, 500, 700].map(w => document.fonts.load(`${w} 20px "${f}"`)))).catch(() => {});
  refresh(); if (phone) host('ready');
  host('version').then(v => { U.version = v; updatePanel(); checkUpdates(); }).catch(() => {});
})();
