/* Drawing helpers shared by every template. Templates draw in their own units; `s` maps units to pixels. */
const FONTS = {
  'Mi Sans': 'MiSans,Inter', 'Han Serif': '"Han Serif","Noto Serif",serif',
  Avenir: '"Nunito Sans",Inter', Helvetica: 'Inter', Futura: 'Jost,Inter', Optima: 'Marcellus,Inter',
  Baskerville: '"Libre Baskerville","Han Serif",serif', Didot: '"GFS Didot","Han Serif",serif', Bodoni: '"Libre Bodoni","Han Serif",serif', Georgia: 'Gelasio,"Han Serif",serif',
  Typewriter: '"Courier Prime",monospace', Mono: '"JetBrains Mono",monospace',
};
const FALLBACK = ',"PingFang SC","Kohinoor Devanagari",sans-serif';
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

const markOf = brand => MARKS.find(m => m.match.test((brand || '').trim()));

function fmtDate(iso, style) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || '');
  if (!m) return iso || '';
  const [, y, mo, d] = m;
  return { dot: `${y}.${mo}.${d}`, slash: `${y}/${mo}/${d}`, long: `${+d} ${MONTHS[+mo - 1].slice(0, 3)} ${y}`, indian: `${d}/${mo}/${y}` }[style];
}

/** Turns the editable fields into the strings templates print; hidden fields come out empty. */
function describe(info, tpl, style) {
  const hidden = new Set(style.hidden || []);
  const v = k => hidden.has(k) ? '' : String(info[k] ?? '').trim();
  const df = style.dateFormat && style.dateFormat !== 'auto' ? style.dateFormat : (tpl.date || 'dot');
  const d = {};
  for (const k of ['brand','model','lens','focal','aperture','shutter','location','author','time']) d[k] = v(k);
  d.isoNum = v('iso').replace(/^iso\s*/i, '');
  d.iso = d.isoNum && 'ISO' + d.isoNum;
  d.date = fmtDate(v('date'), df);
  const m = /^(\d{4})-(\d\d)/.exec(v('date'));
  d.month = m ? MONTHS[+m[2] - 1] : '';
  d.year = m ? m[1] : '';
  d.day = m ? +v('date').slice(8, 10) : 0; d.monthNo = m ? +m[2] : 0;
  d.dt = [d.date, d.time].filter(Boolean).join(' ');
  d.params = [d.focal, d.aperture, d.shutter, d.iso].filter(Boolean);
  d.full = [d.brand, d.model].filter(Boolean).join(' ');
  d.title = hidden.has('title') ? '' : v('title') || tpl.title || '';
  d.caption = hidden.has('caption') ? '' : v('caption') || tpl.caption || '';
  d.hasMark = style.mark !== 'none' && !!(d.brand || (style.mark === 'image' && style.markImg));
  return d;
}

function blurred(src) {
  const w = 160, h = Math.max(8, Math.round(w * src.height / src.width));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h);
  const im = x.getImageData(0, 0, w, h), a = im.data, r = 14;
  const pass = (n, lines, step, jump) => {
    const buf = new Float32Array(n);
    for (let l = 0; l < lines; l++) for (let ch = 0; ch < 3; ch++) {
      const o = l * jump + ch; let sum = 0;
      const at = i => a[o + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { buf[i] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
      for (let i = 0; i < n; i++) a[o + i * step] = buf[i];
    }
  };
  for (let i = 0; i < 3; i++) { pass(w, h, 4, w * 4); pass(h, w, w * 4, 4); }
  x.putImageData(im, 0, 0);
  return c;
}

const hex = (h, s, l) => '#' + [0, 8, 4].map(n => { const k = (n + h * 12) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
/** Five colours found in the photo, dark to light, and quiet tints of its strongest one. */
function colours(src) {
  const n = 40, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, n, n);
  const a = x.getImageData(0, 0, n, n).data, px = [], lum = p => p[0] * .3 + p[1] * .59 + p[2] * .11;
  for (let i = 0; i < a.length; i += 4) px.push([a[i], a[i + 1], a[i + 2]]);
  px.sort((p, q) => lum(p) - lum(q));
  let mid = [.08, .3, .5, .7, .94].map(q => px[Math.floor(q * (px.length - 1))]), size = [];
  for (let r = 0; r < 8; r++) {
    const sum = mid.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let best = 0, d = Infinity; mid.forEach((m, i) => { const e = (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2; if (e < d) { d = e; best = i; } });
      const s = sum[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    mid = mid.map((m, i) => sum[i][3] ? sum[i].slice(0, 3).map(v => v / sum[i][3]) : m); size = sum.map(s => s[3]);
  }
  let hue = 0, sat = 0, top = -1;
  mid.forEach((m, i) => {
    const [r, g, b] = m.map(v => v / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const score = d * Math.sqrt(size[i]); if (score <= top) return;
    top = score; sat = s; hue = d ? ((hi === r ? (g - b) / d + 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6) / 6 : 0;
  });
  const list = mid.sort((p, q) => lum(p) - lum(q)).map(m => '#' + m.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
  return { list, light: hex(hue, Math.min(sat, .32), .9), mid: hex(hue, Math.min(sat, .26), .74), dark: hex(hue, Math.min(sat, .3), .15) };
}

class Pen {
  constructor(ctx, s, photos, style, tpl) {
    Object.assign(this, { x: ctx, s, photos, style });
    this.bg = style.bg || tpl.bg || '#ffffff';
    this.ink = style.ink || tpl.ink || '#111111';
    this.accent = style.accent || tpl.accent || '#c9a25e';
    this.font = style.font || tpl.font || 'Mi Sans';
    this.ts = style.textScale || 1;
  }
  get tone() { const p = this.photos[0]; return p.tone ||= colours(p.img); }
  /** Paints the whole frame in a tint of the photo, unless the user chose a background. */
  tint(w, h, shade = 'light') {
    const dark = shade === 'dark'; this.bg = this.style.bg || this.tone[shade]; if (!this.style.ink) this.ink = this.style.bg ? this.ink : dark ? this.tone.light : this.tone.dark;
    this.rect(0, 0, w + 1, h + 1, this.bg);
  }
  turned(str, x, y, size, o = {}) { const c = this.x; c.save(); c.translate(x, y); c.rotate(-Math.PI / 2); this.t(str, 0, 0, size, o); c.restore(); }
  /** Bars derived from the text, so the same photo always prints the same code. It is decoration, not a scannable barcode. */
  bars(text, x, y, w, h, c = this.ink) {
    let n = 17; for (const ch of text) n = (n * 31 + ch.codePointAt(0)) % 2147483647;
    for (let i = x; i < x + w - 6;) { n = n * 16807 % 2147483647; const b = 1.6 + n % 4 * 1.5; this.rect(i, y, b, h, c); i += b + 2 + (n >> 5) % 3 * 1.7; }
  }
  soft(a = .5) { const n = parseInt(this.ink.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; }
  rect(x, y, w, h, c) { this.x.fillStyle = c; this.x.fillRect(x, y, w, h); }
  line(x1, y1, x2, y2, c = this.soft(.25), w = 1.5) {
    const c2 = this.x; c2.strokeStyle = c; c2.lineWidth = w; c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2); c2.stroke();
  }
  round(x, y, w, h, r) { this.x.beginPath(); this.x.roundRect(x, y, w, h, r); }
  /** Canvas shadows ignore the transform, so they are scaled by hand. */
  shadow(c, blur, dx = 0, dy = 0) { Object.assign(this.x, { shadowColor: c, shadowBlur: blur * this.s, shadowOffsetX: dx * this.s, shadowOffsetY: dy * this.s }); }
  noShadow() { this.shadow('transparent', 0); }
  photo(i, x, y, w, h, o = {}) {
    const p = this.photos[i % this.photos.length], im = p.img, c = this.x;
    const crop = p.crop || { z: 1, x: .5, y: .5 };
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const k = Math.max(w / iw, h / ih) * crop.z * (o.zoom || 1), sw = w / k, sh = h / k;
    const t = c.getTransform(), snap = !t.b && !t.c && Math.abs(t.a / k - 1) < .001;
    c.save();
    if (!snap || o.r) { this.round(x, y, w, h, o.r || 0); c.clip(); }
    if (snap) { // At full size the photo keeps its own pixels instead of being resampled between them.
      const W = Math.min(iw, Math.round(w * t.a)), H = Math.min(ih, Math.round(h * t.d));
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(im, Math.round((iw - W) * crop.x), Math.round((ih - H) * crop.y), W, H, Math.round(x * t.a + t.e), Math.round(y * t.d + t.f), W, H);
      c.setTransform(t);
    } else c.drawImage(im, (iw - sw) * crop.x, (ih - sh) * crop.y, sw, sh, x, y, w, h);
    if (o.mono || this.style.mono) { c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(x, y, w, h); }
    c.restore();
  }
  blurFill(x, y, w, h) {
    const p = this.photos[0], c = this.x;
    p.blur = p.blur || blurred(p.preview || p.img);
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.imageSmoothingQuality = 'high';
    const k = Math.max(w / p.blur.width, h / p.blur.height), W = p.blur.width * k, H = p.blur.height * k;
    // Smooth scaling from the tiny blur straight to full size takes over a second on phones, so the last step is a plain one.
    let src = p.blur; const mid = 1200 / p.blur.width;
    if (W * this.s > 1600) { src = document.createElement('canvas'); src.width = 1200; src.height = Math.round(p.blur.height * mid); const m = src.getContext('2d', { willReadFrequently: true }); m.imageSmoothingQuality = 'high'; m.drawImage(p.blur, 0, 0, src.width, src.height); c.imageSmoothingQuality = 'low'; }
    c.drawImage(src, x + (w - W) / 2, y + (h - H) / 2, W, H);
    if (this.style.mono) { c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(x, y, w, h); }
    c.restore();
  }
  fade(x, y, w, h, from, to) {
    const g = this.x.createLinearGradient(0, y, 0, y + h); for (let i = 0; i <= 12; i++) { const k = i / 12; g.addColorStop(k, `rgba(0,0,0,${from + (to - from) * k * k * (3 - 2 * k)})`); } // eased, so no edge shows
    this.rect(x, y, w, h, g);
  }
  setFont(size, o) { this.x.font = `${o.i ? 'italic ' : ''}${o.w || 400} ${size}px ${FONTS[o.f || this.font] || FONTS['Mi Sans']}${FALLBACK}`; }
  width(str, size, o = {}) { this.setFont(size * this.ts, o); return this.x.measureText(str).width + (o.ls || 0) * Math.max(0, [...str].length - 1); }
  /** Draws one line at baseline y, shrinking to `max` units; returns its width. */
  t(str, x, y, size, o = {}) {
    if (!str) return 0;
    let ls = o.ls || 0, w = this.width(str, size, o);
    if (o.max && w > o.max) { const q = o.max / w; size *= q; ls *= q; w = o.max; }
    this.setFont(size * this.ts, o);
    const c = this.x; c.fillStyle = o.c || this.ink; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    let cx = o.a === 'c' ? x - w / 2 : o.a === 'r' ? x - w : x;
    if (!ls) c.fillText(str, cx, y);
    else for (const ch of str) { c.fillText(ch, cx, y); cx += c.measureText(ch).width + ls; }
    return w;
  }
  lines(str, size, max, o = {}) {
    const lines = []; let cur = '';
    for (const part of String(str).split('\n')) {
      for (const word of part.split(/\s+/)) {
        const next = cur ? cur + ' ' + word : word;
        if (cur && this.width(next, size, o) > max) { lines.push(cur); cur = word; } else cur = next;
      }
      lines.push(cur); cur = '';
    }
    return lines;
  }
  wrap(str, x, y, size, max, lh, o = {}) {
    if (!str) return y;
    const lines = this.lines(str, size, max, o);
    lines.forEach((l, i) => this.t(l, x, y + i * lh, size, { ...o, max }));
    return y + (lines.length - 1) * lh;
  }
  /** Centred items separated by thin rules or a character. */
  row(items, cx, y, size, gap, max, o = {}) {
    items = items.filter(Boolean); if (!items.length) return;
    const sep = o.sep ?? '|', sw = sep === '|' ? 0 : this.width(sep, size, o);
    const total = z => items.reduce((n, i) => n + this.width(i, size * z, o), 0) + (items.length - 1) * (gap * 2 + sw) * z;
    const z = Math.min(1, max / total(1)); let x = cx - total(z) / 2;
    items.forEach((it, i) => {
      if (i) {
        x += gap * z;
        if (sep === '|') this.line(x, y - size * z * .85, x, y + size * z * .2); else this.t(sep, x, y, size * z, o);
        x += (sw + gap) * z;
      }
      x += this.t(it, x, y, size * z, o);
    });
  }
  mark(d, x, cy, h, o = {}) {
    if (d.hasMark === false) return 0;
    const mode = this.style.mark || 'auto', c = this.x;
    const place = w => o.a === 'c' ? x - w / 2 : o.a === 'r' ? x - w : x;
    if (mode === 'image' && this.style.markImg) {
      const im = this.style.markImg, w = Math.min(h * im.width / im.height, h * 5), hh = w * im.height / im.width; if (o.measure) return w;
      c.drawImage(im, place(w), cy - hh / 2, w, hh); return w;
    }
    if (!d.brand) return 0;
    const m = markOf(d.brand);
    if (!m) {
      const size = h * .5, f = { w: 700, ls: h * .03 }, w = Math.min(h * 5, this.width(d.brand.toUpperCase(), size, f)); if (o.measure) return w;
      this.t(d.brand.toUpperCase(), place(w), cy + size * .36, size, { ...f, max: w }); return w;
    }
    const icon = !m.text || (m.icon && (mode === 'icon' || (mode !== 'text' && !o.word))), v = icon ? m.icon : m.text;
    const k = Math.min(h * v.s / 1000, h * 5 / v.w), w = v.w * k; if (o.measure) return w;
    v.paths ||= v.p.map(([col, path, rule]) => [col, new Path2D(path), rule || 'nonzero']);
    c.save(); c.translate(place(w), cy - 500 * k); c.scale(k, k);
    for (const [col, path, rule] of v.paths) {
      if (col === 'ink' || (o.mono && !icon)) c.fillStyle = this.ink;
      else if (Array.isArray(col)) { const g = c.createLinearGradient(...col.slice(0, 4)); for (let i = 4; i < col.length; i += 2) g.addColorStop(col[i], col[i + 1]); c.fillStyle = g; }
      else c.fillStyle = col;
      c.fill(path, rule);
    }
    c.restore(); return w;
  }
}
/** Android's GPU canvas can drop fills, so canvases there are drawn in software. */
const SOFT = { willReadFrequently: !!window.AndroidHost };
/** Renders a template to a canvas. `fit` is the preview's long edge; without it the photo keeps its own pixels. */
/** Older iPhones draw nothing on a canvas above 16 megapixels, so the limit is tried once. */
let iosArea = 0;
function iosLimit() {
  if (iosArea) return iosArea;
  const c = document.createElement('canvas'); c.width = c.height = 8000; const x = c.getContext('2d', { willReadFrequently: true });
  if (x) x.fillRect(7999, 7999, 1, 1);
  iosArea = x && x.getImageData(7999, 7999, 1, 1).data[3] ? 6.4e7 : 1.6e7; c.width = c.height = 0;
  return iosArea;
}
const PRINTS = { params: ['focal', 'aperture', 'shutter', 'iso'], isoNum: ['iso'], dt: ['date', 'time'], full: ['brand', 'model'], month: ['date'], year: ['date'], day: ['date'], monthNo: ['date'] };
/** With `use`, also collects the names of the fields the template reads. */
function renderFrame(tpl, photos, info, style, fit, use) {
  const ar = photos.map(p => (p.img.naturalWidth || p.img.width) / (p.img.naturalHeight || p.img.height));
  let d = describe(info, tpl, style);
  if (use) d = new Proxy(d, { get(o, k) {
    if (k === 'hasMark') { use.add('mark'); if (style.mark !== 'none' && style.mark !== 'image') use.add('brand'); } else for (const f of PRINTS[k] || [k]) use.add(f);
    return o[k];
  } });
  const L = tpl.layout(ar[0], ar, d);
  const first = photos[0].img, iw = first.naturalWidth || first.width, ih = first.naturalHeight || first.height;
  const long = Math.max(L.w, L.h);
  let s = fit ? fit / long : Math.max(2000 / long, Math.min(iw / L.pw, ih / L.ph));
  const cap = window.IOSHost && !fit ? [photos.length > 1 ? 8000 : 12000, Math.min(iosLimit(), photos.length > 1 ? 4e7 : 6.4e7)] : !window.AndroidHost ? photos.length > 3 ? [9000, 5e7] : [12000, 1e8] : photos.length > 1 ? [8000, 4e7] : [12000, 7e7];
  if (!fit) s = Math.min(s, cap[0] / long, Math.sqrt(cap[1] / (L.w * L.h)));
  const cv = document.createElement('canvas');
  cv.width = Math.round(L.w * s); cv.height = Math.round(L.h * s);
  const ctx = cv.getContext('2d', { willReadFrequently: !fit || SOFT.willReadFrequently }); // full-size frames are too large for some phones' GPUs
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(s, s);
  const pen = new Pen(ctx, s, photos, style, tpl);
  pen.rect(0, 0, L.w + 1, L.h + 1, pen.bg);
  L.paint(pen, d);
  return cv;
}
