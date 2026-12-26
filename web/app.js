const $ = id => document.getElementById(id);
const phone = !!window.AndroidHost, calls = new Map(); let callId = 0;
window.hostReply = (id, ok, value) => { const c = calls.get(id); calls.delete(id); ok ? c?.[0](value) : c?.[1](new Error(value)); };
function host(op, data = {}) {
  if (!phone) return window.webkit.messageHandlers.host.postMessage({ op, ...data });
  return new Promise((ok, no) => {
    const id = ++callId, { data: bytes, ...rest } = data; calls.set(id, [ok, no]);
    if (bytes) for (let i = 0; i < bytes.length; i += 4e6) AndroidHost.chunk(id, bytes.slice(i, i + 4e6));
    AndroidHost.call(id, JSON.stringify({ op, ...rest }));
  });
}
const FIELDS = [['brand', 'Brand'], ['model', 'Camera'], ['lens', 'Lens'], ['focal', 'Focal length'], ['aperture', 'Aperture'], ['shutter', 'Shutter'], ['iso', 'ISO'],
  ['date', 'Date'], ['time', 'Time'], ['location', 'Location'], ['author', 'Photo by'], ['title', 'Title'], ['caption', 'Caption']];
const HINT = { focal: '24mm', aperture: 'f/4.5', shutter: '1/250s', iso: '100', location: 'Place', author: 'Your name' };
const S = { photos: [], active: 0, tpl: 'one-line', cat: 'Hot', style: {}, presets: [], author: '', seq: 0, session: 0, busy: false };

const presetOf = id => S.presets.find(p => p.id === id);
const baseOf = id => TEMPLATES.find(t => t.id === (presetOf(id)?.base || id)) || TEMPLATES[0];
const tpl = () => baseOf(S.tpl);
const photo = () => S.photos[S.active];
/** Collages start from the selected photo and continue along the strip. */
const slots = (t, n = S.active) => Array.from({ length: Math.min(t.slots || 1, S.photos.length) }, (_, i) => S.photos[(n + i) % S.photos.length]);
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That photo could not be opened')); i.src = src; });
const imgURL = (path, max) => `/img?p=${encodeURIComponent(path)}&max=${max}`;
const store = () => host('store', { json: JSON.stringify({ presets: S.presets, author: S.author, style: { ...S.style, markImg: undefined }, tpl: S.tpl, cat: S.cat }) });

function toast(msg, action) {
  const t = $('toast'); t.textContent = msg;
  if (action) { const b = document.createElement('button'); b.textContent = action[0]; b.onclick = action[1]; t.append(b); }
  t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), action ? 7000 : 3500);
}
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message || String(e)); } };

async function makePhoto(p) {
  const img = await loadImg(imgURL(p.path, 1600));
  if (!p.info.author) p.info.author = S.author;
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

const BIG = { 'Mi Sans': 'MiSans', 'Han Serif': '"Han Serif"' }, loaded = {};
const fontReady = name => !BIG[name] ? null : loaded[name] ||= Promise.all([400, 700].map(w => document.fonts.load(`${w} 20px ${BIG[name]}`)));

let queued = 0;
async function draw() {
  await fontReady(S.style.font);
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => {
    const p = photo(); $('view').hidden = !p; $('empty').hidden = !!p; if (!p) return;
    const c = renderFrame(tpl(), slots(tpl()), p.info, S.style, innerWidth < 760 ? 1300 : 1800), v = $('view');
    v.width = c.width; v.height = c.height; v.getContext('2d').drawImage(c, 0, 0);
  });
}
let cardTimer = 0;
const later = () => { clearTimeout(cardTimer); cardTimer = setTimeout(cards, 400); };

function tabs() {
  $('tabs').replaceChildren(...['Hot', 'Param', 'Frame', 'Collage', 'Cover', 'Mine'].map(c => {
    const b = document.createElement('button'); b.textContent = c; b.className = c === S.cat ? 'on' : ''; b.onclick = () => { S.cat = c; tabs(); cards(); }; return b;
  }));
}
/** Cards draw the user's own photo; built-in cards show the template's own look, not the current overrides. */
let cardRun = 0;
async function cards() {
  const run = ++cardRun, list = S.cat === 'Mine' ? S.presets : TEMPLATES.filter(t => t.cat === S.cat);
  const made = list.map(item => {
    const b = document.createElement('div'); b.className = 'card' + (item.id === S.tpl ? ' on' : ''); b.dataset.id = item.id; b.tabIndex = 0; b.setAttribute('role', 'button');
    b.onclick = () => pick(item.id); b.onkeydown = e => { if (e.key === 'Enter') pick(item.id); };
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
  if (!photo()) return;
  for (const { cv, item } of made) {
    await fontReady(item.style?.font); if (run !== cardRun) return;
    const t = baseOf(item.id), mark = { mark: S.style.mark, markImg: S.style.markImg };
    const c = renderFrame(t, slots(t), photo().info, item.style ? await hydrate(item.style) : mark, innerWidth < 760 ? 400 : 560);
    cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0);
    await new Promise(r => setTimeout(r));
  }
}
async function hydrate(style) {
  const s = { ...style, hidden: [...(style.hidden || [])], markImg: null };
  if (s.markSrc) s.markImg = await loadImg(s.markSrc).catch(() => null);
  return s;
}
const pick = guard(async (id, old = S.style, keepCards = false) => {
  const p = presetOf(id); S.tpl = id;
  const style = p ? await hydrate(p.style) : { mark: old.mark, markSrc: old.markSrc, markImg: old.markImg, hidden: old.hidden, dateFormat: old.dateFormat };
  if (S.tpl !== id) return;
  S.style = style; store(); document.querySelectorAll('.card').forEach(c => c.classList.toggle('on', c.dataset.id === id)); refresh(keepCards);
});
/** Templates that need more photos than are loaded are skipped. Passing through a preset must not leak its logo or hidden fields into the next template. */
let ownStyle = null;
async function flip(dir) {
  const all = [...TEMPLATES, ...S.presets].filter(t => (baseOf(t.id).slots || 1) <= S.photos.length || t.id === S.tpl);
  const next = all[(all.findIndex(t => t.id === S.tpl) + dir + all.length) % all.length];
  const from = presetOf(S.tpl) ? ownStyle || S.style : ownStyle = S.style;
  const cat = presetOf(next.id) ? 'Mine' : next.cat, same = cat === S.cat; S.cat = cat;
  await pick(next.id, from, same);
  document.querySelector('.card.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
function field(label, el, eye) {
  const r = document.createElement('div'); r.className = 'f'; const l = document.createElement('label'); l.textContent = label; el.id = el.id || 'i-' + label.replace(/\W/g, ''); l.htmlFor = el.id;
  r.append(l, el); if (eye) r.append(eye); else el.style.gridColumn = '2 / 4'; return r;
}
function infoPanel() {
  const p = photo(), t = tpl(), hidden = new Set(S.style.hidden || []);
  logoButton();
  $('fields').replaceChildren(...FIELDS.map(([k, label]) => {
    const i = document.createElement(k === 'caption' ? 'textarea' : 'input'); i.id = 'f-' + k; i.disabled = !p;
    if (k === 'date' || k === 'time') i.type = k;
    i.value = p?.info[k] ?? ''; i.placeholder = t[k] || HINT[k] || ''; i.classList.toggle('blank', !i.value);
    i.oninput = () => { p.info[k] = i.value; i.classList.toggle('blank', !i.value); if (k === 'brand') logoButton(); if (k === 'author') { S.author = i.value; store(); } draw(); later(); };
    const e = document.createElement('button'), off = hidden.has(k); e.className = 'eye'; e.title = off ? 'Show on frame' : 'Hide on frame'; e.setAttribute('aria-label', `${e.title}: ${label}`); e.innerHTML = EYE + (off ? '<path d="M4 20L20 4"/>' : '') + '</svg>';
    e.onclick = () => { off ? hidden.delete(k) : hidden.add(k); S.style.hidden = [...hidden]; store(); infoPanel(); draw(); later(); };
    const row = field(label, i, e); if (off) row.classList.add('off'); return row;
  }));
  if (p?.gps && !p.info.location) {
    const b = document.createElement('button'); b.className = 'wide'; b.textContent = 'Look up place from GPS'; b.title = 'Sends the coordinates to Apple Maps';
    b.onclick = guard(async () => { p.info.location = await host('place', { gps: p.gps }); refresh(); }); $('fields').append(b);
  }
}
const FONT_LIST = phone ? [['Mi Sans', 'Mi Sans'], ['Han Serif', 'Han Serif'], ['Avenir', 'Clean'], ['Helvetica', 'Roboto'], ['Baskerville', 'Serif'], ['Typewriter', 'Typewriter'], ['Mono', 'Mono']] : Object.keys(FONTS).map(f => [f, f]);
function select(opts, value, on) {
  const s = document.createElement('select'); for (const [v, l] of opts) s.add(new Option(l, v, false, v === value)); s.onchange = () => on(s.value); return s;
}
function range(min, max, step, value, on) { const r = document.createElement('input'); Object.assign(r, { type: 'range', min, max, step, value }); r.oninput = () => on(+r.value); return r; }
function stylePanel() {
  const st = S.style, t = tpl(), set = (k, v) => { st[k] = v; draw(); store(); };
  const col = (k, def) => { const c = document.createElement('input'); c.type = 'color'; c.value = st[k] || t[k] || def; c.oninput = () => set(k, c.value); return c; };
  const rows = [
    field('Background', col('bg', '#ffffff')), field('Text colour', col('ink', '#111111')), field('Accent', col('accent', '#c9a25e')),
    field('Font', select(FONT_LIST, st.font || t.font || 'Avenir', v => set('font', v))),
    field('Text size', range(.7, 1.5, .05, st.textScale || 1, v => set('textScale', v))),
    field('Date', select([['auto', 'Template default'], ['long', '20 Dec 2026'], ['dot', '2026.12.20'], ['slash', '2026/12/20'], ['indian', '20/12/2026']], st.dateFormat || 'auto', v => set('dateFormat', v))),
    field('Photo', select([['', 'Colour'], ['1', 'Black and white']], st.mono ? '1' : '', v => set('mono', !!v))),
  ];
  $('style').replaceChildren(...rows);
  const p = photo(); $('cropbox').hidden = !p; if (!p) return;
  const c = p.crop, on = k => v => { c[k] = v; draw(); };
  $('crop').replaceChildren(field('Zoom', range(1, 3, .01, c.z, on('z'))), field('Left / right', range(0, 1, .01, c.x, on('x'))), field('Up / down', range(0, 1, .01, c.y, on('y'))));
}
function strip() {
  const add = document.createElement('button'); add.textContent = 'Add photos'; add.onclick = actions.open;
  const lib = document.createElement('button'); lib.textContent = 'From LightCraft'; lib.onclick = actions.library; lib.hidden = phone;
  $('strip').replaceChildren(add, lib, ...S.photos.map((p, i) => {
    const d = document.createElement('div'); d.className = 'shot' + (i === S.active ? ' on' : ''); const im = document.createElement('img'); im.src = p.img.src; im.alt = p.name; im.onclick = () => { S.active = i; refresh(); };
    const x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Remove ' + p.name); x.onclick = () => { S.photos.splice(i, 1); S.active = Math.max(0, Math.min(S.active - (i < S.active), S.photos.length - 1)); refresh(); };
    d.append(im, x); return d;
  }));
}
function refresh(keepCards = false) {
  tabs(); infoPanel(); stylePanel(); strip(); draw(); if (!keepCards) cards();
  $('flip').hidden = !photo(); $('flipname').textContent = (presetOf(S.tpl) || tpl()).name;
  const n = S.photos.length; for (const id of ['export', 'savepreset', 'reset']) $(id).disabled = !n;
  $('exportall').hidden = n < 2 || (tpl().slots || 1) > 1; $('exportall').textContent = `Export all ${n}`;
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
  const t = tpl(), src = slots(t, index), list = []; await fontReady(S.style.font);
  // Six- and nine-photo grids print each photo small, so they load at the size they need.
  const max = src.length > 3 ? (phone ? 3000 : 4500) : 0, once = {};
  for (const p of src) list.push({ ...p, blur: null, img: await (once[p.path] ||= loadImg(imgURL(p.path, max))) });
  const cv = renderFrame(t, list, src[0].info, S.style);
  if (await lostPhoto(cv, t, list, src)) throw new Error('This phone ran out of memory for that photo. Close other apps and try again');
  let data = '';
  for (const q of [1, .95]) {
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
    if (blob?.size) data = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result?.split(',')[1] || ''); f.onerror = () => r(''); f.readAsDataURL(blob); });
    if (data) break;
  }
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
const setBusy = on => { S.busy = on; for (const id of ['flipback', 'flipnext']) $(id).disabled = on; };
const actions = {
  open: guard(async () => { const l = await host('open'); if (l.length) await addPhotos(l); }),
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
$('flipback').onclick = () => flip(-1); $('flipnext').onclick = () => flip(1);
$('reset').onclick = () => { photo().info = { ...photo().original }; refresh(); };
$('restyle').onclick = () => { S.style = {}; store(); refresh(); };
$('savepreset').onclick = () => { $('pname').value = ''; $('namer').returnValue = ''; $('namer').showModal(); };
$('ncancel').onclick = () => $('namer').close('');
$('namer').onclose = () => {
  if ($('namer').returnValue !== 'ok') return;
  const { markImg, ...style } = S.style, p = { id: 'my-' + Date.now(), name: $('pname').value.trim() || 'My preset', base: tpl().id, style: structuredClone(style) };
  S.presets.push(p); S.tpl = p.id; S.cat = 'Mine'; store(); refresh(); toast(`Saved ${p.name}`);
};
$('export').onclick = guard(async () => {
  sheet(''); const path = await host('saveTo', { name: `${photo().name}-${tpl().id}.jpg` }); if (!path) return;
  $('export').disabled = true; $('export').textContent = 'Exporting'; setBusy(true);
  try { const out = await host('write', { ...await full(S.active), path }); toast(phone ? 'Saved to Pictures' : 'Exported', [phone ? 'Share' : 'Show in Finder', () => host('reveal', { paths: [out] })]); }
  finally { setBusy(false); $('export').disabled = false; $('export').textContent = 'Export'; }
});
$('exportall').onclick = guard(async () => {
  sheet(''); const dir = await host('folder'); if (!dir) return; const b = $('exportall'); b.disabled = true; setBusy(true); const done = [];
  try { for (let i = 0; i < S.photos.length; i++) { b.textContent = `Exporting ${i + 1} of ${S.photos.length}`; done.push(await host('write', { ...await full(i), path: `${dir}/${S.photos[i].name}-${tpl().id}.jpg`, unique: true })); }
    toast(`Exported ${S.photos.length} photos`, [phone ? 'Share' : 'Show in Finder', () => host('reveal', { paths: done })]); }
  finally { setBusy(false); b.disabled = false; refresh(); }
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
function brandGrid() {
  const q = $('brandq').value.trim().toLowerCase(), g = $('brandgrid'), p = photo(), out = [];
  const tile = (label, on, fn, paint) => {
    const b = document.createElement('button'), s = document.createElement('span'); b.className = 'brand' + (on ? ' on' : ''); s.textContent = label;
    const c = document.createElement(paint ? 'canvas' : 'i'); if (paint) paint(c); else c.textContent = label === 'No logo' ? '∅' : label === 'My own image' ? '+' : 'Auto';
    b.append(c, s); b.onclick = fn; return b;
  };
  const choose = (mark, brand) => { S.style.mark = mark; if (brand !== undefined) p.info.brand = brand; $('brands').close(); store(); refresh(); };
  const head = t => { const h = document.createElement('h3'); h.textContent = t; out.push(h); };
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
$('brandq').oninput = brandGrid; $('brandsclose').onclick = () => $('brands').close();

const sheet = name => { document.body.dataset.sheet = name || ''; };
document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => sheet(document.body.dataset.sheet === b.dataset.open ? '' : b.dataset.open));
$('scrim').onclick = () => sheet('');
window.goBack = () => { const d = document.querySelector('dialog[open]'); if (d) { d.close(''); return true; } if (document.body.dataset.sheet) { sheet(''); return true; } return S.busy ? 'busy' : false; };
/** The phone calls this each time the app is opened again; the template, presets and name are kept. */
window.startFresh = () => {
  if (S.busy) return;
  document.querySelectorAll('dialog[open]').forEach(d => d.close('')); sheet(''); $('toast').classList.remove('on');
  S.session++; S.photos = []; S.active = 0; refresh();
};
if (phone) { document.querySelectorAll('[data-act="library"]').forEach(b => b.remove()); document.querySelector('[data-act="open"]').className = 'primary'; document.querySelector('#empty p').textContent = 'Choose photos here, or share them to this app from your gallery.'; }

var booted = (async () => {
  try { const s = JSON.parse(await host('load')); Object.assign(S, { presets: s.presets || [], author: s.author || '', tpl: s.tpl || S.tpl, cat: s.cat || S.cat, style: await hydrate(s.style || {}) }); }
  catch (e) { toast('Saved presets could not be read'); }
  await Promise.all([400, 500, 700].map(w => document.fonts.load(`${w} 20px Inter`))).catch(() => {});
  refresh(); if (phone) host('ready');
})();
