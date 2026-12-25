/* Drawing helpers shared by every template. Templates draw in their own units; `s` maps units to pixels. */
const FONTS = {
  'Mi Sans': 'MiSans,Inter', 'Han Serif': '"Han Serif","Noto Serif",serif',
  Avenir: '"Avenir Next",Inter', Helvetica: '"Helvetica Neue",Roboto', Futura: 'Futura,Inter', Optima: 'Optima,Inter',
  Baskerville: 'Baskerville,"Noto Serif",serif', Didot: 'Didot,"Noto Serif",serif', Bodoni: '"Bodoni 72 Oldstyle","Noto Serif",serif', Georgia: 'Georgia,"Noto Serif",serif',
  Typewriter: '"American Typewriter","Cutive Mono",monospace', Mono: 'Menlo,"Droid Sans Mono",monospace',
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
  d.dt = [d.date, d.time].filter(Boolean).join(' ');
  d.params = [d.focal, d.aperture, d.shutter, d.iso].filter(Boolean);
  d.full = [d.brand, d.model].filter(Boolean).join(' ');
  d.title = hidden.has('title') ? '' : v('title') || tpl.title || '';
  d.caption = hidden.has('caption') ? '' : v('caption') || tpl.caption || '';
  return d;
}

function blurred(src) {
  const w = 160, h = Math.max(8, Math.round(w * src.height / src.width));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.drawImage(src, 0, 0, w, h);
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

class Pen {
  constructor(ctx, s, photos, style, tpl) {
    Object.assign(this, { x: ctx, s, photos, style });
    this.bg = style.bg || tpl.bg || '#ffffff';
    this.ink = style.ink || tpl.ink || '#111111';
    this.accent = style.accent || tpl.accent || '#c9a25e';
    this.font = style.font || tpl.font || 'Avenir';
    this.ts = style.textScale || 1;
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
    p.blur = p.blur || blurred(p.img);
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.imageSmoothingQuality = 'high';
    const k = Math.max(w / p.blur.width, h / p.blur.height), W = p.blur.width * k, H = p.blur.height * k;
    c.drawImage(p.blur, x + (w - W) / 2, y + (h - H) / 2, W, H);
    if (this.style.mono) { c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(x, y, w, h); }
    c.restore();
  }
  fade(x, y, w, h, from, to) {
    const g = this.x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, `rgba(0,0,0,${from})`); g.addColorStop(1, `rgba(0,0,0,${to})`);
    this.rect(x, y, w, h, g);
  }
  setFont(size, o) { this.x.font = `${o.i ? 'italic ' : ''}${o.w || 400} ${size}px ${FONTS[o.f || this.font] || FONTS.Avenir}${FALLBACK}`; }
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
  wrap(str, x, y, size, max, lh, o = {}) {
    const lines = []; let cur = '';
    for (const part of String(str).split('\n')) {
      for (const word of part.split(/\s+/)) {
        const next = cur ? cur + ' ' + word : word;
        if (cur && this.width(next, size, o) > max) { lines.push(cur); cur = word; } else cur = next;
      }
      lines.push(cur); cur = '';
    }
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
    const mode = this.style.mark || 'auto', c = this.x, m = markOf(d.brand);
    if (mode === 'none') return 0;
    const place = w => o.a === 'c' ? x - w / 2 : o.a === 'r' ? x - w : x;
    if (mode === 'image' && this.style.markImg) {
      const im = this.style.markImg, w = Math.min(h * im.width / im.height, h * 5), hh = w * im.height / im.width;
      c.drawImage(im, place(w), cy - hh / 2, w, hh); return w;
    }
    if (!d.brand) return 0;
    if (!m) {
      const size = h * .5, f = { w: 700, ls: h * .03 }, w = Math.min(h * 5, this.width(d.brand.toUpperCase(), size, f));
      this.t(d.brand.toUpperCase(), place(w), cy + size * .36, size, { ...f, max: w }); return w;
    }
    const icon = !m.text || (m.icon && (mode === 'icon' || (mode !== 'text' && !o.word))), v = icon ? m.icon : m.text;
    const k = Math.min(h * v.s / 1000, h * 5 / v.w), w = v.w * k;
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
/** Renders a template to a canvas. `fit` is the preview's long edge; without it the photo keeps its own pixels. */
function renderFrame(tpl, photos, info, style, fit) {
  const ar = photos.map(p => (p.img.naturalWidth || p.img.width) / (p.img.naturalHeight || p.img.height));
  const L = tpl.layout(ar[0], ar);
  const first = photos[0].img, iw = first.naturalWidth || first.width, ih = first.naturalHeight || first.height;
  const long = Math.max(L.w, L.h);
  let s = fit ? fit / long : Math.max(2000 / long, Math.min(iw / L.pw, ih / L.ph));
  const cap = !window.AndroidHost ? photos.length > 3 ? [9000, 5e7] : [12000, 1e8] : photos.length > 1 ? [8000, 4e7] : [12000, 7e7];
  if (!fit) s = Math.min(s, cap[0] / long, Math.sqrt(cap[1] / (L.w * L.h)));
  const cv = document.createElement('canvas');
  cv.width = Math.round(L.w * s); cv.height = Math.round(L.h * s);
  const ctx = cv.getContext('2d', { willReadFrequently: !fit }); // full-size frames are too large for some phones' GPUs
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(s, s);
  const pen = new Pen(ctx, s, photos, style, tpl);
  pen.rect(0, 0, L.w + 1, L.h + 1, pen.bg);
  L.paint(pen, describe(info, tpl, style));
  return cv;
}
