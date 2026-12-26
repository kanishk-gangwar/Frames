/* layout(ar, all, d) -> {w, h, pw, ph, paint}. pw × ph is the main photo's box, used to pick the export size. */
const by = (d, pre = 'Photo by  ') => d.author && pre + d.author;
const P = d => d.params.join('  ');
/** Landscape photos get a wider unit grid so caption text stays small beside them. */
const wide = ar => ar >= 1.15 ? 1350 : 1000;
/** Photo inset by `m` with a caption block below it. */
/** A value, or its fallback (the last argument if it is a number, otherwise none) when every named detail is empty. */
const when = (v, ...keys) => d => { const rest = typeof keys.at(-1) === 'number' ? keys.at(-1) : null; return keys.some(k => k === 'params' ? d.params.length : d[k]) ? v : rest; };
/** Photo inset by `m` with a caption block below it. An empty caption leaves only the margin. */
const block = (m, bh, paint, top = m) => (ar, _, d) => {
  const w = wide(ar), pw = w - m * 2, ph = pw / ar, B = top + ph, h = B + ((typeof bh === 'function' ? bh(d) : bh) ?? m);
  return { w, h, pw, ph, paint: (g, d) => paint(g, d, { w, m, pw, ph, B, top, h, cx: w / 2 }) };
};
const bar = (bh, paint) => block(0, bh, paint, 0);
const overlay = paint => ar => { const w = wide(ar), h = w / ar; return { w, h, pw: w, ph: h, paint: (g, d) => paint(g, d, { w, h, cx: w / 2 }) }; };
const fixed = (w, h, pw, ph, paint) => () => ({ w, h, pw, ph, paint });

/* Rows for stack(): empty ones are left out and the rest close up. `gap` is the space above a row that is not first. */
const CAP = .72, tint = (g, { soft, accent, ...o }) => soft ? { c: g.soft(soft), ...o } : accent ? { c: g.accent, ...o } : o;
const tx = (s, size, gap = 0, o = {}) => ({ on: s, h: size * CAP, gap, draw: (g, x, y, a, max) => g.t(s, x, y + size * CAP, size, { a, max, ...tint(g, o) }) });
const mk = (d, h, gap = 0, o = {}) => ({ on: d.hasMark, h, gap, draw: (g, x, y, a) => g.mark(d, x, y + h / 2, h, { a, ...o }) });
const rw = (items, size, gap, between, o = {}) => ({ on: items.some(Boolean), h: size * CAP, gap, draw: (g, x, y, a, max) => g.row(items, x, y + size * CAP, size, between, max, tint(g, o)) });
const wr = (s, size, gap, lh, w, o = {}) => ({ on: s, gap, h: g => size * CAP + (g.lines(s, size, w, o).length - 1) * lh, draw: (g, x, y, a) => g.wrap(s, x, y + size * CAP, size, w, lh, { a, ...tint(g, o) }) });
const live = rows => { const on = rows.filter(r => r.on); return on.filter((r, i) => !r.rule || (i && i < on.length - 1)); };
const high = (r, g) => typeof r.h === 'function' ? r.h(g) : r.h;
const tall = (rows, g) => live(rows).reduce((n, r, i) => n + high(r, g) + (i ? r.gap : 0), 0);
/** Draws the rows with their top (v 0), middle (.5) or bottom (1) at y. */
function stack(g, rows, x, y, a = 'c', max, v = 0) {
  if (v) y -= tall(rows, g) * v;
  live(rows).forEach((r, i) => { if (i) y += r.gap; r.draw(g, x, y, a, max); y += high(r, g); });
}
/** A photo over a centred stack, with a caption area only as tall as its rows. */
const stacked = (m, [above, below], rowsOf, back, top = m, none = m, width) => (ar, _, d) => {
  const w = width || wide(ar), pw = w - m * 2, ph = pw / ar, B = top + ph, rows = rowsOf(d), t = tall(rows), h = B + (t ? above + t + below : none);
  return { w, h, pw, ph, paint(g, d) {
    const o = { w, m, pw, ph, B, top, h, cx: w / 2 }; if (back) back(g, d, o); else g.photo(0, m, top, pw, ph);
    stack(g, rows, o.cx, B + above, 'c', Math.min(pw, w - 80));
  } };
};
/** One line of texts: three go left, centre and right, two go to the ends, one is centred. */
function spread(g, items, x0, x1, y, size, o = {}) {
  const on = items.filter(Boolean), n = on.length, max = (x1 - x0 - 40 * (n - 1)) / Math.max(1, n);
  const ws = on.map(s => g.width(s, size, o)), fits = ws.reduce((a, b) => a + b, 0) + 40 * (n - 1) <= x1 - x0 && (n < 3 || Math.max(ws[0], ws[2]) * 2 + ws[1] + 80 <= x1 - x0);
  on.forEach((s, i) => { const k = n === 1 ? .5 : i / (n - 1); g.t(s, x0 + (x1 - x0) * k, y, size, { ...o, a: ['l', 'c', 'r'][k * 2], max: fits ? undefined : max }); });
}
/**
 * Two groups at the ends of a bar, each a list of logos ({ m: height }), stacked lines ([[text, size, style]]) and '|' rules.
 * Missing parts close up with their rule, and a group left on its own moves to the middle. A null right group keeps the left one in place.
 */
function sides(g, d, x0, x1, cy, left, right, gap = 22, rule = 24, lines = 'l') {
  const LG = 17, make = (list, a) => {
    const on = list.map(it => {
      if (it === '|') return { rule: true, w: 0 };
      if (!Array.isArray(it)) { const { m, ...o } = it, w = d.hasMark ? g.mark(d, 0, 0, m, { ...o, measure: true }) : 0; return w && { w, draw: x => g.mark(d, x, cy, m, o) }; }
      const q = it.filter(l => l[0]); if (!q.length) return null;
      return { text: true, w: Math.max(...q.map(l => g.width(l[0], l[1], l[2]))), draw(x, solo) {
        const al = solo ? 'c' : a, X = al === 'c' ? x + this.w / 2 : al === 'r' ? x + this.w : x; let y = cy - (q.reduce((n, l) => n + l[1] * CAP, 0) + LG * (q.length - 1)) / 2;
        for (const [s, z, o] of q) { y += z * CAP; g.t(s, X, y, z, { ...o, a: al, max: this.w }); y += LG; }
      } };
    }).filter(Boolean);
    return on.filter((p, i) => !p.rule || (i && on[i + 1] && !on[i + 1].rule));
  };
  const L = make(left, 'l'), R = right ? make(right, lines) : [], solo = right && !(L.length && R.length);
  // A rule that opens the right group separates it from the left one.
  if (right && right[0] === '|' && L.length && R.length) R.unshift({ rule: true, w: 0 });
  const size = q => q.reduce((n, p) => n + p.w, 0) + gap * Math.max(0, q.length - 1), all = [...L, ...R], text = all.reduce((n, p) => n + (p.text ? p.w : 0), 0);
  const over = size(L) + size(R) + (L.length && R.length ? 50 : 0) - (x1 - x0); if (over > 0 && text) for (const p of all) if (p.text) p.w *= Math.max(.2, 1 - over / text);
  const put = (q, x) => q.forEach((p, i) => { if (p.rule) g.line(x, cy - rule, x, cy + rule); else p.draw(x, solo && q.length === 1); x += p.w + gap; });
  put(L, solo ? (x0 + x1 - size(L)) / 2 : x0); put(R, solo ? (x0 + x1 - size(R)) / 2 : x1 - size(R));
}
function grid(cols, rows, credit) {
  const gap = 11, cw = (1000 - gap * (cols - 1)) / cols, ch = cw * 1.5, h = rows * ch + (rows - 1) * gap;
  return fixed(1000, h, cw, ch, (g, d) => {
    for (let i = 0; i < cols * rows; i++) g.photo(i, (i % cols) * (cw + gap), Math.floor(i / cols) * (ch + gap), cw, ch);
    const x = 500, y = Math.floor(credit / cols) * (ch + gap) + ch * (rows === 3 ? .52 : .92);
    g.shadow('rgba(0,0,0,.6)', 10); g.t(by(d), x, y, 26, { a: 'c', w: 700, max: cw - 24 }); g.noShadow();
  });
}

const TEMPLATES = [
  { id: 'one-line', name: 'One line', cat: 'Hot', layout: bar(when(76, 'hasMark', 'model', 'location', 'params'), (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph);
    sides(g, d, 34, o.w - 34, o.B + 38, [{ m: 36 }, [[d.model, 19, { w: 600 }]], '|', [[d.location, 17, { c: g.soft(.5) }]]], [[[d.params.join('   '), 19]]], 16, 12);
  }) },
  { id: 'camera-bar', name: 'Camera bar', cat: 'Hot', date: 'long', layout: bar(when(132, 'hasMark', 'model', 'lens', 'params', 'location', 'date'), (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const soft = { c: g.soft(.45) };
    sides(g, d, 40, o.w - 40, o.B + 66, [{ m: 54 }, [[d.hasMark ? d.model : d.full, 25, { w: 600 }], [d.lens, 16, soft]]], ['|', [[P(d), 23], [[d.location, d.date].filter(Boolean).join('  ·  '), 16, soft]]], 22, 25);
  }) },
  { id: 'red-dot', name: 'Red dot bar', cat: 'Hot', layout: bar(when(104, 'hasMark', 'model', 'params', 'location', 'author', 'dt'), (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const b = { w: 600 };
    sides(g, d, 32, o.w - 32, o.B + 52, [{ m: 62 }], [[[d.model, 21, b], [[d.aperture, d.shutter, d.iso].filter(Boolean).join('  '), 20]], [[d.focal, 40]], [[by(d, 'by  ') || d.location, 21, b], [d.dt, 20]]], 30, 24, 'r');
  }) },
  { id: 'margin', name: 'White margin', cat: 'Hot', layout: block(40, when(178, 'hasMark', 'model', 'params', 'location', 'author', 'dt'), (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph);
    sides(g, d, o.m, o.w - o.m, o.B + 89, [{ m: 76 }, [[d.model, 25, { w: 600 }], [d.params.join('   '), 21, { c: g.soft(.6) }]]], [[[d.location || d.author, 23], [d.dt, 19, { c: g.soft(.4) }]]], 30, 28, 'r');
  }) },
  { id: 'pills', name: 'Pills', cat: 'Hot', layout: stacked(40, [46, 60], d => {
    const items = [[d.shutter.replace(/s$/, ''), 's'], [d.isoNum, 'ISO'], [d.focal.replace(/mm$/, ''), 'mm'], [d.aperture.replace(/^f\//i, ''), 'f']].filter(i => i[0]);
    return [{ on: d.model || d.hasMark, h: 52, gap: 0, draw: (g, x, y, a, max) => sides(g, d, x - max / 2, x + max / 2, y + 26, [[[d.model, 30, { w: 600 }]], '|', { m: 52, word: true }], [], 24, 18) },
      { on: items.length, h: 88, gap: 26, draw(g, cx, y) {
        const bw = 104, gap = 34, x = g.x; let bx = cx - (items.length * bw + (items.length - 1) * gap) / 2;
        for (const [v, l] of items) { x.strokeStyle = g.soft(.35); x.lineWidth = 1.8; g.round(bx, y, bw, 54, 12); x.stroke(); g.t(v, bx + bw / 2, y + 35, 22, { a: 'c', w: 500, max: bw - 14 }); g.t(l, bx + bw / 2, y + 88, 18, { a: 'c', c: g.soft(.45) }); bx += bw + gap; }
      } }];
  }) },
  { id: 'studio', name: 'Studio', cat: 'Hot', layout: stacked(13, [54, 50], d => [mk(d, 56, 0, { word: true }), rw([d.model, P(d), d.location], 22, 36, 26), tx(d.author, 22, 27)]) },
  { id: 'glass', name: 'Blur glass', cat: 'Hot', bg: '#333333', ink: '#ffffff', layout: stacked(28, [48, 50], d => [mk(d, 56, 0, { word: true, mono: true }), tx(d.params.join('   '), 24, 34, { w: 600 }), tx([d.location, d.date].filter(Boolean).join('       '), 21, 30, { soft: .65 })], (g, d, o) => {
    if (g.style.bg) g.rect(0, 0, o.w, o.h, g.bg); else { g.blurFill(0, 0, o.w, o.h); g.rect(0, 0, o.w, o.h, 'rgba(0,0,0,.22)'); }
    g.shadow('rgba(0,0,0,.35)', 30, 0, 8); g.x.fillStyle = '#222'; g.round(o.m, o.m, o.pw, o.ph, 26); g.x.fill(); g.noShadow(); g.photo(0, o.m, o.m, o.pw, o.ph, { r: 26 });
  }) },
  { id: 'split-bar', name: 'Split bar', cat: 'Hot', layout: bar(when(105, 'hasMark', 'full', 'params', 'location', 'author', 'dt'), (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph);
    sides(g, d, 32, o.w - 32, o.B + 53, [[[by(d, 'by  '), 22], [[d.location, d.dt].filter(Boolean).join('   '), 18, { c: g.soft(.8) }]]], [{ m: 62 }, '|', [[d.full, 21], [P(d), 21, { w: 600 }]]], 21, 29, 'r');
  }) },
  { id: 'curl', name: 'Curled print', cat: 'Hot', bg: '#fffef6', layout: stacked(28, [72, 64], d => [mk(d, 64), tx(d.model, 28, 30), tx(d.params.join('   '), 27, 31, { w: 700 })], (g, d, o) => {
    const c = g.x, l = o.m + 26, r = o.w - o.m - 26, y = o.B;
    g.shadow('rgba(0,0,0,.55)', 22, 0, 8); c.fillStyle = 'rgba(60,60,50,.6)'; c.beginPath(); c.moveTo(l, y - 60); c.lineTo(l - 6, y + 34); c.quadraticCurveTo(o.cx, y - 26, r + 6, y + 34); c.lineTo(r, y - 60); c.fill(); g.noShadow(); g.photo(0, o.m, o.m, o.pw, o.ph);
  }, 28, 64) },
  { id: 'classic-bar', name: 'Classic bar', cat: 'Hot', layout: bar(when(145, 'hasMark', 'model', 'params', 'location', 'author', 'dt'), (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph);
    sides(g, d, 44, o.w - 32, o.B + 73, [[[d.model || d.author, 29, { w: 700 }], [d.dt, 21, { c: g.soft(.42), ls: 1 }]]], [{ m: 74 }, '|', [[P(d), 28, { w: 700 }], [d.location || by(d), 21, { c: g.soft(.45) }]]], 21, 42);
  }) },
  { id: 'floating', name: 'Floating', cat: 'Hot', layout: stacked(66, [68, 68], d => [mk(d, 64), rw([d.date, P(d), d.location], 26, 39, 36), tx(d.author && '©  ' + d.author, 24, 38)], (g, d, o) => {
    g.shadow('rgba(0,0,0,.42)', 60, 0, 34); g.rect(o.m + 10, o.top + 40, o.pw - 20, o.ph - 40, '#888'); g.noShadow(); g.photo(0, o.m, o.top, o.pw, o.ph);
  }, 66, 90) },

  { id: 'tone', name: 'Tone', cat: 'Hot', layout: stacked(84, [74, 80], d => [tx(d.full, 25, 0, { w: 600 }), rw([P(d), d.location], 19, 28, 24, { soft: .7 })], (g, d, o) => { g.tint(o.w, o.h); g.photo(0, o.m, o.m, o.pw, o.ph, { r: 4 }); }) },
  { id: 'palette', name: 'Palette', cat: 'Hot', layout: block(56, when(268, 'full', 'params', 190), (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); const gap = 12, n = 5, sw = (o.pw - gap * (n - 1)) / n, y = o.B + 34;
    g.tone.list.forEach((c, i) => { const x = o.m + i * (sw + gap); g.rect(x, y, sw, 78, c); g.t(c.toUpperCase(), x, y + 106, 15, { c: g.soft(.45), ls: .8 }); });
    sides(g, d, o.m, o.w - o.m, o.B + 200, [[[d.full, 21, { w: 600 }]]], [[[d.params.join('   '), 18, { c: g.soft(.6) }]]]);
  }) },
  { id: 'columns', name: 'Columns', cat: 'Hot', layout: stacked(40, [66, 48], d => {
    const it = [[d.focal.replace(/mm$/, ''), 'FOCAL  MM'], [d.aperture, 'APERTURE'], [d.shutter.replace(/s$/, ''), 'SHUTTER  S'], [d.isoNum, 'ISO']].filter(i => i[0]);
    return [{ on: it.length, h: 74, gap: 0, draw(g, cx, top, a, max) {
      const cw = max / it.length, L = cx - max / 2, y = top + 38;
      it.forEach(([v, l], i) => { const one = it.length === 1, x = one ? cx : L + i * cw + (i ? 26 : 0), al = one ? 'c' : 'l'; if (i) g.line(x - 26, y - 46, x - 26, y + 40, g.soft(.15)); g.t(v, x, y, 50, { a: al, max: cw - 40 }); g.t(l, x, y + 36, 14, { a: al, ls: 2, c: g.soft(.42) }); });
    } }, { on: d.hasMark || d.location || d.date, h: 48, gap: 94, draw(g, cx, y, a, max) {
      const L = cx - max / 2; if (it.length) g.line(L, y - 36, L + max, y - 36, g.soft(.15));
      sides(g, d, L, L + max, y + 24, [{ m: 48, word: true }], [[[[d.location, d.date].filter(Boolean).join('    '), 18, { c: g.soft(.55) }]]]);
    } }];
  }) },

  { id: 'corner', name: 'Corner credit', cat: 'Param', ink: '#ffffff', date: 'slash', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); if (when(1, 'hasMark', 'author', 'location', 'date', 'model', 'params')(d)) g.fade(0, o.h - 280, o.w, 280, 0, .6);
    sides(g, d, 32, o.w - 32, o.h - 62, [{ m: 58, word: true, mono: true }, '|', [[[by(d) || d.location, d.date].filter(Boolean).join('      '), 22, { w: 600 }], [[d.model, P(d)].filter(Boolean).join('     '), 17, { c: g.soft(.85) }]]], null, 26, 34);
  }) },
  { id: 'signature', name: 'Signature', cat: 'Param', ink: '#ffffff', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); if (d.hasMark) g.fade(0, 0, o.w, 280, .3, 0); if (d.author) g.fade(0, o.h - 240, o.w, 240, 0, .5);
    g.mark(d, o.cx, 84, 72, { a: 'c', word: true, mono: true }); g.t(d.author && `©  ${d.author}  all rights reserved`, o.cx, o.h - 48, 20, { a: 'c', ls: 1, max: o.w - 80 });
  }) },
  { id: 'spec-sheet', name: 'Spec sheet', cat: 'Param', date: 'slash', layout: ar => {
    const ph = ar >= 1 ? 660 : 960, pw = ph * ar, w = pw + 13 + 350, h = ph + 26;
    return { w, h, pw, ph, paint(g, d) {
      g.photo(0, 13, 13, pw, ph); const L = pw + 13 + 44, R = w - 36, mid = L + 112;
      const groups = [[['TakenAt', d.date], ['Location', d.location]], [['Focal', d.focal], ['Aperture', d.aperture], ['Shutter', d.shutter], ['ISO', d.isoNum]], [['PhotoBy', d.author]], [['ShotOn', d.model]]]
        .map(q => q.filter(r => r[1])).filter(q => q.length);
      if (!groups.length) { g.mark(d, (L + R) / 2, h / 2, 58, { a: 'c', word: true }); return; }
      const G = groups.reduce((n, q) => n + q.length * 37 + 26, -26), T = G + (d.hasMark ? 90 : 0); let y = (h - T) / 2;
      groups.forEach((q, i) => { if (i) { g.line(L, y - 10, R, y - 10, g.soft(.18)); y += 26; } for (const [k, v] of q) { g.t(k, mid - 9, y + 14, 20, { a: 'r', c: g.soft(.38) }); g.t(v, mid + 9, y + 14, 20, { max: R - mid - 9, w: 500 }); y += 37; } });
      g.mark(d, (L + R) / 2, (h + T) / 2 - 29, 58, { a: 'c', word: true });
    } };
  } },
  { id: 'cream-edge', name: 'Cream edge', cat: 'Param', bg: '#fffdf0', ink: '#ffffff', layout: block(20, 20, (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); if (d.hasMark) g.fade(o.m, o.m, o.pw, 240, .26, 0); if (d.location || d.params.length) g.fade(o.m, o.B - 260, o.pw, 260, 0, .6);
    g.mark(d, o.cx, o.m + 54, 58, { a: 'c', mono: true }); stack(g, [tx(d.location, 21, 0, { soft: .75 }), tx(d.params.join('    '), 24, 25, { w: 600 })], o.cx, o.B - 42, 'c', o.pw - 60, 1);
  }) },
  { id: 'arch', name: 'Soft card', cat: 'Param', bg: '#fffef6', layout: stacked(66, [46, 48], d => [mk(d, 56, 0, { word: true }), rw([d.date, P(d), d.location], 26, 35, 36), tx(d.author && '©  ' + d.author, 24, 36)], (g, d, o) => {
    g.shadow('rgba(70,70,40,.5)', 70); g.x.fillStyle = '#999'; g.round(o.m + 6, o.top + 60, o.pw - 12, o.ph - 60, 30); g.x.fill(); g.noShadow(); g.photo(0, o.m, o.top, o.pw, o.ph, { r: [36, 36, 0, 0] });
  }) },
  { id: 'baseline', name: 'Baseline', cat: 'Param', ink: '#ffffff', date: 'slash', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); const low = when(1, 'full', 'params', 'date')(d), y = o.h - 38; if (low || d.author) g.fade(0, o.h - 250, o.w, 250, 0, .6);
    g.t(by(d, 'PHOTO BY  '), o.cx, low ? y - 42 : y, 24, { a: 'c', w: 700, max: o.w * .8 }); spread(g, [d.full, P(d), d.date], 32, o.w - 32, y, 21);
  }) },
  { id: 'centre-mark', name: 'Centre mark', cat: 'Param', ink: '#ffffff', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.rect(0, 0, o.w, o.h, 'rgba(0,0,0,.12)'); g.shadow('rgba(0,0,0,.45)', 14);
    stack(g, [mk(d, 82, 0, { word: true, mono: true }), tx(d.full && 'Shot on  ' + d.full, 25, 13), tx(by(d, 'by  '), 20, 16, { soft: .85 })], o.cx, o.h / 2, 'c', o.w * .8, .5); g.noShadow();
  }) },
  { id: 'midline', name: 'Midline', cat: 'Param', ink: '#ffffff', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.shadow('rgba(0,0,0,.6)', 12);
    sides(g, d, 32, o.w - 32, o.h / 2, [[[P(d), 24, { w: 500 }]]], [[[by(d), 24, { w: 700 }], [d.location, 18, { c: g.soft(.85) }]]], 22, 28, 'r'); g.noShadow();
  }) },
  { id: 'strip', name: 'Caption strip', cat: 'Param', layout: stacked(0, [36, 36], d => [tx(by(d) || d.full, 23, 0, { w: 700 }), tx([d.location, d.date].filter(Boolean).join('   '), 20, 17, { soft: .8 })]) },
  { id: 'month', name: 'Month', cat: 'Param', accent: '#d8232a', layout: (ar, _, d) => {
    const L = [tx(d.month, 74), tx(d.year, 36, 36, { accent: true, w: 500 }), mk(d, 94, 58)], R = [tx([d.aperture, d.focal, d.shutter, d.iso].filter(Boolean).join(' '), 37, 0, { w: 600 }), ...[d.full, d.location, by(d)].map(t => tx(t, 32, 26))];
    const l = tall(L), r = tall(R), t = Math.max(l, r);
    return bar(t ? t + 116 : 0, (g, d, o) => {
      g.photo(0, 0, 0, o.w, o.ph); const y = o.h - 58, both = l && r;
      stack(g, L, both ? 54 : o.cx, y, both ? 'l' : 'c', both ? o.w * .4 : o.w - 108, 1); stack(g, R, both ? o.w - 54 : o.cx, y, both ? 'r' : 'c', both ? o.w * .5 : o.w - 108, 1);
    })(ar);
  } },
  { id: 'quote-band', name: 'Quote band', cat: 'Param', bg: '#575757', ink: '#ffffff', caption: '“There is always one more frame.”', layout: stacked(0, [34, 42], d => [mk(d, 66, 0, { word: true }), tx(d.model, 20, 22, { soft: .8 }), tx(by(d), 21, 20), tx(d.caption, 17, 30, { soft: .7 })]) },
  { id: 'ink-header', name: 'Ink header', cat: 'Param', accent: '#ea6a4b', layout: (ar, _, d) => {
    const rows = [mk(d, 100), tx(d.model, 25, 20), rw(d.params, 24, 42, 44, { sep: '/', w: 600 }), tx(by(d, 'By  '), 24, 35, { w: 700 })], t = tall(rows), top = t ? t + 134 : 28;
    return block(28, 28, (g, d, o) => {
      const c = g.x; c.save(); c.beginPath(); c.rect(0, 0, o.w, o.top + 330); c.clip(); c.lineCap = 'round';
      for (let i = 0; i < 8; i++) { c.globalAlpha = .1 + (i % 3) * .08; c.strokeStyle = g.accent; c.lineWidth = 46 - i * 4; c.beginPath(); c.arc(20, 90, 60 + i * 27, -.9 + i * .05, 2.2 - i * .09); c.stroke(); }
      for (const [x, y, r, a] of [[310, 180, 30, .3], [355, 120, 60, .12], [250, 70, 22, .25], [o.w - 60, 30, 90, .08]]) { c.globalAlpha = a; c.fillStyle = g.accent; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
      c.restore(); g.photo(0, o.m, o.top, o.pw, o.ph); stack(g, rows, o.cx, (top + 14) / 2, 'c', o.w - 200, .5);
    }, top)(ar);
  } },

  { id: 'museum', name: 'Museum', cat: 'Frame', serif: true, bg: '#f4f1ea', ink: '#26231f', title: 'Untitled', layout: (ar, _, d) => {
    const w = wide(ar), m = w * .13, pw = w - 2 * m, ph = pw / ar, B = m + ph;
    const rows = [tx(d.title === 'Untitled' && d.location ? d.location : d.title, 34, 0, { f: 'Han Serif' }), tx([d.author, d.year].filter(Boolean).join(',  '), 18, 29, { soft: .6 }), tx(P(d), 15, 19, { ls: 1, soft: .4 })], t = tall(rows);
    return { w, h: B + (t ? 76 + t + m - 66 : m), pw, ph, paint(g, d) {
      g.rect(m - 26, m - 26, pw + 52, ph + 52, '#fffdf9'); g.x.strokeStyle = g.soft(.2); g.x.lineWidth = 1.2; g.x.strokeRect(m - 26, m - 26, pw + 52, ph + 52);
      g.photo(0, m, m, pw, ph); stack(g, rows, w / 2, B + 76, 'c', pw);
    } };
  } },
  { id: 'darkroom', name: 'Darkroom', cat: 'Frame', bg: '#0c0c0c', ink: '#f1ede6', layout: block(44, when(138, 'hasMark', 'model', 'params'), (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph, { r: 3 });
    sides(g, d, o.m, o.w - o.m, o.B + 70, [{ m: 44, word: true, mono: true }, '|', [[d.model, 19, { c: g.soft(.8) }]]], [[[d.params.join('    '), 18, { c: g.soft(.6) }]]], 20, 14);
  }) },
  { id: 'filmstrip', name: 'Film strip', cat: 'Frame', bg: '#100e0c', ink: '#e8a64c', layout: ar => {
    const w = wide(ar), side = 26, pw = w - side * 2, ph = pw / ar, band = 118;
    return { w, h: ph + band * 2, pw, ph, paint(g, d) {
      const n = Math.round(w / 74), step = w / n, B = band + ph;
      for (const y of [48, B + 18]) for (let i = 0; i < n; i++) { g.x.fillStyle = '#f6f1e8'; g.round(i * step + step / 2 - 19, y, 38, 52, 9); g.x.fill(); }
      g.photo(0, side, band, pw, ph, { r: 6 });
      const s = { ls: 2, w: 600 }; spread(g, [d.full.toUpperCase(), d.isoNum && 'ISO ' + d.isoNum, d.date], side + 12, w - side - 12, 32, 17, s);
      spread(g, ['▸ 24', [d.focal, d.aperture, d.shutter].filter(Boolean).join('   '), '24A'], side + 12, w - side - 12, B + 100, 17, s);
    } };
  } },
  { id: 'stamp', name: 'Postage stamp', cat: 'Frame', serif: true, title: 'Postcard', layout: (ar, _, d) => {
    const text = [(d.location || d.title).toUpperCase(), d.year], w = 1000, m = 110, e = 44, pw = w - 2 * (m + e), ph = pw / ar, h = ph + 2 * (m + e) + (text.some(Boolean) ? 48 : 0);
    return { w, h, pw, ph, paint(g, d) {
      g.tint(w, h, 'mid'); const W = w - 2 * m, H = h - 2 * m, r = 11;
      g.shadow('rgba(0,0,0,.28)', 34, 0, 14); g.rect(m, m, W, H, '#fffdf8'); g.noShadow();
      g.x.save(); g.x.beginPath(); g.x.rect(m, m, W, H); g.x.clip();
      const hole = (x, y) => { g.x.fillStyle = g.bg; g.x.beginPath(); g.x.arc(x, y, r, 0, 7); g.x.fill(); };
      const nx = Math.round(W / 34), ny = Math.round(H / 34);
      for (let i = 0; i <= nx; i++) { hole(m + i * W / nx, m); hole(m + i * W / nx, m + H); } for (let i = 1; i < ny; i++) { hole(m, m + i * H / ny); hole(m + W, m + i * H / ny); }
      g.x.restore(); g.photo(0, m + e, m + e, pw, ph); spread(g, text, m + e, m + e + pw, m + e + ph + 48, 23, { f: 'Han Serif', w: 600, ls: 2, c: '#2a2622' });
    } };
  } },
  { id: 'instant', name: 'Instant film', cat: 'Frame', serif: true, ink: '#2a2622', title: '', layout: fixed(1000, 1190, 700, 700, (g, d) => {
    const ink = g.ink; g.tint(1000, 1190, 'mid'); g.shadow('rgba(0,0,0,.3)', 46, 0, 20); g.rect(100, 100, 800, 990, '#fcfbf7'); g.noShadow();
    g.photo(0, 150, 150, 700, 700); g.x.strokeStyle = 'rgba(0,0,0,.12)'; g.x.lineWidth = 1.5; g.x.strokeRect(150, 150, 700, 700);
    stack(g, [tx(d.title || d.location || d.full, 36, 0, { f: 'Han Serif', c: ink }), tx([d.author, d.date].filter(Boolean).join('    '), 18, 30, { c: 'rgba(42,38,34,.5)' })], 500, 968, 'c', 690, .5);
  }) },
  { id: 'deep-mat', name: 'Deep mat', cat: 'Frame', bg: '#faf9f6', layout: ar => {
    const w = wide(ar), f = 22, m = w * .11, pw = w - 2 * m, ph = pw / ar, h = ph + 2 * m;
    return { w, h, pw, ph, paint(g, d) {
      const c = g.x; g.rect(0, 0, w, h, '#1b1917'); g.shadow('rgba(0,0,0,.55)', 26, 0, 8); g.rect(f, f, w - 2 * f, h - 2 * f, g.bg); g.noShadow(); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 6; c.strokeRect(f + 2, f + 2, w - 2 * f - 4, h - 2 * f - 4);
      const b = 11, x = m - b, y = m - b, W = pw + 2 * b, H = ph + 2 * b;
      for (const [col, p] of [['#d9d6cf', [[x, y], [x + W, y], [x + W - b, y + b], [x + b, y + b]]], ['#e6e3dc', [[x, y], [x + b, y + b], [x + b, y + H - b], [x, y + H]]], ['#ffffff', [[x, y + H], [x + b, y + H - b], [x + W - b, y + H - b], [x + W, y + H]]], ['#f3f1ec', [[x + W, y], [x + W, y + H], [x + W - b, y + H - b], [x + W - b, y + b]]]]) { c.fillStyle = col; c.beginPath(); p.forEach(q => c.lineTo(...q)); c.fill(); }
      g.photo(0, m, m, pw, ph); g.t([d.full, P(d)].filter(Boolean).join('     '), w / 2, h - m * .5 + 2, 16, { a: 'c', ls: 1, c: g.soft(.5), max: pw });
    } };
  } },
  { id: 'scrapbook', name: 'Scrapbook', cat: 'Frame', serif: true, bg: '#dccbb0', ink: '#3a3026', title: 'Keep this one', layout: (ar, _, d) => {
    const rows = [tx(d.title, 38, 0, { f: 'Han Serif' }), tx([d.location, d.date].filter(Boolean).join('    '), 19, 28, { soft: .65 })], t = tall(rows);
    const w = 1000, m = 96, e = 24, pw = w - 2 * (m + e), ph = pw / ar, h = ph + 2 * (m + e) + (t ? t + 42 : 0);
    return { w, h, pw, ph, paint(g, d) {
      const c = g.x; let n = 11; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
      for (let i = 0; i < 1400; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,.2)' : 'rgba(90,60,20,.13)'; c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 5, 1); }
      g.shadow('rgba(50,30,0,.32)', 24, 0, 9); g.rect(m, m, pw + 2 * e, ph + 2 * e, '#fffdf8'); g.noShadow(); g.photo(0, m + e, m + e, pw, ph);
      for (const [x, y, a] of [[m + 26, m + 20, -.72], [w - m - 26, m + 20, .72]]) { c.save(); c.translate(x, y); c.rotate(a); g.rect(-84, -21, 168, 42, 'rgba(246,232,190,.72)'); for (const q of [-84, 82]) g.rect(q, -21, 2, 42, 'rgba(160,130,70,.25)'); c.restore(); }
      stack(g, rows, w / 2, m + 2 * e + ph + 50, 'c', pw);
    } };
  } },
  { id: 'sand', name: 'Sand border', cat: 'Frame', bg: '#f7e5c8', ink: '#ffffff', layout: block(32, 32, (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); g.shadow('rgba(0,0,0,.6)', 12); g.t(by(d), o.w - o.m - 28, o.B - 32, 25, { a: 'r', w: 700, max: o.pw - 60 }); g.noShadow();
  }) },
  { id: 'negative', name: 'Film negative', cat: 'Frame', bg: '#0d0c0b', ink: '#ffffff', accent: '#e9b04a', layout: block(50, 28, (g, d, o) => {
    const c = g.x; let n = 7; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 420; i++) { g.x.globalAlpha = rnd() * .35; g.rect(rnd() * o.w, rnd() * o.h, 1 + rnd() * 1.6, 1 + rnd() * 1.6, '#fff'); } c.globalAlpha = 1;
    g.photo(0, o.m, o.top, o.pw, o.ph, { r: 5 }); g.rect(o.m + 118, o.top - 1, o.pw - 236, 5, g.bg); g.rect(o.m, o.B - 3, o.pw * .84, 4, g.bg);
    for (const f of [.15, .5, .83]) { const y = o.top + o.ph * f; c.fillStyle = g.accent; c.beginPath(); c.moveTo(28, y); c.lineTo(44, y); c.lineTo(36, y + 26); c.fill(); }
    const v = (s, x, y, z, k) => { c.save(); c.translate(x, y); c.rotate(Math.PI / 2); g.t(s, 0, 0, z, k); c.restore(); };
    v([d.isoNum, d.year].filter(Boolean).join('  '), o.w - 34, o.top + o.ph * .26, 20, { c: g.accent, w: 600, ls: 4 }); v(d.focal.replace('mm', ''), o.w - 34, o.top + o.ph * .77, 20, { c: g.accent, w: 600, ls: 4 });
    g.shadow('rgba(0,0,0,.7)', 10); v(by(d), o.w - o.m - 40, o.B - 28, 24, { a: 'r', w: 700, max: o.ph - 60 }); g.noShadow();
  }, 28) },
  { id: 'gallery-wall', name: 'Gallery wall', cat: 'Frame', bg: '#efefef', date: 'slash', layout: (ar, _, d) => {
    const rows = [tx([d.location, d.date].filter(Boolean).join('    '), 25), tx(d.author, 25, 16)], t = tall(rows);
    const pw = Math.min(560, 470 * Math.sqrt(ar)), ph = Math.min(520, pw / ar), w2 = ph * ar, x = 500 - w2 / 2, y = 500 - (ph + (t ? 70 + t : 0)) / 2;
    return { w: 1000, h: 1000, pw: w2, ph, paint(g, d) {
      const gr = g.x.createLinearGradient(0, 0, 1000, 1000); gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.rect(0, 0, 1000, 1000, gr);
      const b = 9; g.rect(x - b, y - b, w2 + 2 * b, ph + 2 * b, '#d4d4d4'); g.rect(x - b, y - b, w2 + 2 * b, b, '#a9a9a9'); g.rect(x - b, y - b, b, ph + 2 * b, '#bdbdbd'); g.rect(x - b, y + ph, w2 + 2 * b, b, '#ffffff');
      g.photo(0, x, y, w2, ph); stack(g, rows, 500, y + ph + 70, 'c', 860);
    } };
  } },
  { id: 'exhibition', serif: true, name: 'Exhibition', cat: 'Frame', bg: '#f8f3ea', ink: '#2c2623', font: 'Bodoni', title: 'Untitled', layout: (ar, a, d) => {
    const it = [[d.focal, 'FOCAL'], [d.aperture, 'APERTURE'], [d.shutter.replace(/s$/, ''), 'SHUTTER'], [d.isoNum, 'ISO']].filter(i => i[0]), cw = 227;
    return stacked(46, [64, 52], d => [tx(d.title === 'Untitled' && d.location ? d.location : d.title, 72), { rule: true, on: true, h: 3, gap: 42, draw: (g, x, y) => g.line(x - 37, y, x + 37, y, g.accent, 3) },
      { on: it.length, h: 72, gap: 52, draw: (g, cx, y) => it.forEach(([v, l], i) => { const x = cx + (i - (it.length - 1) / 2) * cw; g.t(v, x, y + 38, 48, { a: 'c', max: cw - 24 }); g.t(l, x, y + 72, 14, { a: 'c', ls: 3, c: g.accent, f: 'Mi Sans', w: 600 }); if (i) g.line(x - cw / 2, y - 2, x - cw / 2, y + 70); }) },
      tx(d.full && 'SHOT ON ' + d.full.toUpperCase().replace('Α', 'α'), 15, 62, { ls: 3, f: 'Mi Sans', w: 500, soft: .7 })], null, 46, 46, 1000)(ar, a, d);
  } },
  { id: 'viewfinder', name: 'Viewfinder', cat: 'Frame', ink: '#ffffff', font: 'Mono', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.fade(0, 0, o.w, 220, .55, 0); const m = 30, L = 52, c = g.x; c.strokeStyle = g.ink; c.lineWidth = 3;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [o.w - m, m, -1, 1], [m, o.h - m, 1, -1], [o.w - m, o.h - m, -1, -1]]) { c.beginPath(); c.moveTo(x + L * sx, y); c.lineTo(x, y); c.lineTo(x, y + L * sy); c.stroke(); }
    spread(g, [d.full, P(d).replace(/f\//, 'F').replace('ISO', 'ISO ')], m + 20, o.w - m - 20, m + 36, 19, { w: 700 });
  }) },

  { id: 'twin', name: 'Twin memory', cat: 'Collage', ink: '#ffffff', title: 'A Quiet Memory', caption: 'the light we came back for', layout: ar => {
    const w = 1000, h = w / ar; return { w, h: h * 2, pw: w, ph: h, paint(g, d) {
      g.photo(0, 0, 0, w, h); g.photo(0, 0, h, w, h, { mono: true }); g.rect(0, h, w, h, 'rgba(0,0,0,.14)'); g.shadow('rgba(0,0,0,.5)', 14);
      stack(g, [tx(by(d, 'PHOTO BY '), 27), tx(d.title, 64, 22, { w: 500 }), wr(d.caption, 24, 32, 36, 880, { ls: 7 })], 500, h * 1.5, 'c', 900, .5); g.noShadow();
    } };
  } },
  { id: 'inset', name: 'Inset pair', cat: 'Collage', slots: 2, layout: fixed(1000, 667, 500, 667, (g, d) => {
    const rows = [tx(by(d), 19, 0, { soft: .6 }), tx(d.location, 16, 16, { soft: .4 })], t = tall(rows), y = 333 - (320 + (t ? 52 + t : 0)) / 2;
    g.photo(0, 500, 0, 500, 667); g.photo(1, 90, y, 320, 320); stack(g, rows, 250, y + 372, 'c', 420);
  }) },
  { id: 'triptych', name: 'Triptych', cat: 'Collage', slots: 3, caption: 'Three moments from the same day, kept together so the light between them is not forgotten.', layout: (ar, _, d) => {
    const foot = [tx(by(d), 23, 0, { w: 600 }), tx(d.location, 19, 16)], n = d.caption ? Math.ceil(d.caption.length / 78) : 0, cap = n ? 15 + (n - 1) * 30 : 0, f = tall(foot);
    return { w: 1000, h: 1856 + (cap || f ? 36 + cap + (cap && f ? 44 : 0) + f + 90 : 0), pw: 800, ph: 600, paint(g, d) {
      for (let i = 0; i < 3; i++) g.photo(i, 100, i * 628, 800, 600);
      const y = d.caption ? g.wrap(d.caption, 100, 1906, 20, 800, 30, { c: g.soft(.6) }) + 44 : 1892; stack(g, foot, 900, y, 'r', 800);
    } };
  } },
  { id: 'contact', name: 'Contact sheet', cat: 'Collage', upTo: 12, bg: '#0b0b0b', ink: '#e8a64c', layout: fixed(1000, 1090, 284, 189, (g, d) => {
    const s = { ls: 1.5, w: 600 }, zoom = [1, 1.5, 1.15, 2, 1, 1.3, 1.7, 1, 1.2, 1.4, 1, 1.8];
    for (let r = 0; r < 4; r++) {
      const y = 34 + r * 252; for (let i = 0; i < 40; i++) for (const q of [y + 5, y + 224]) { g.x.fillStyle = 'rgba(244,240,232,.82)'; g.round(22 + i * 24.4, q, 12, 9, 2.5); g.x.fill(); }
      for (let c = 0; c < 3; c++) { const i = r * 3 + c, x = 40 + c * 312; g.photo(i, x, y + 25, 296, 189, { zoom: g.photos.length > i ? 1 : zoom[i], mono: true }); g.t(`${i + 1}`, x + 2, y + 246, 11, s); g.t(`▸ ${i + 1}A`, x + 150, y + 246, 11, s); }
    }
    const c = g.x; c.strokeStyle = '#d8372b'; c.lineWidth = 6; c.lineJoin = c.lineCap = 'round'; c.beginPath(); c.moveTo(346, 305); c.lineTo(655, 297); c.lineTo(661, 505); c.lineTo(341, 511); c.lineTo(347, 292); c.stroke();
    spread(g, [[d.full, d.isoNum && 'ISO ' + d.isoNum].filter(Boolean).join('   '), [d.author, d.date].filter(Boolean).join('   ')], 40, 960, 1062, 15, s);
  }) },
  { id: 'diptych', name: 'Diptych', cat: 'Collage', slots: 2, serif: true, bg: '#f4f1ea', ink: '#26231f', title: 'Side by side', layout: (ar, _, d) => fixed(1350, when(1026, 'title', 'author', 'location', 944)(d), 560, 747, (g, d) => {
    g.photo(0, 90, 90, 573, 764); g.photo(1, 687, 90, 573, 764);
    sides(g, d, 90, 1260, 940, [[[d.title, 38, { f: 'Han Serif' }]]], [[[[d.author, d.location].filter(Boolean).join('   '), 18, { c: g.soft(.55) }]]]);
  })() },
  { id: 'quad', name: 'Four up', cat: 'Collage', slots: 4, layout: (ar, _, d) => fixed(1000, when(1116, 'author', 'location', 'date', 1000)(d), 440, 440, (g, d) => {
    for (let i = 0; i < 4; i++) g.photo(i, 50 + (i % 2) * 455, 50 + (i >> 1) * 455, 445, 445);
    sides(g, d, 50, 950, 1034, [[[by(d) || d.location, 21, { w: 600 }], [d.author && d.location, 17, { c: g.soft(.5) }]]], [[[d.date, 19, { c: g.soft(.5) }]]]);
  })() },
  { id: 'six', name: 'Six grid', cat: 'Collage', slots: 6, bg: '#000000', ink: '#ffffff', layout: grid(3, 2, 4) },
  { id: 'nine', name: 'Nine grid', cat: 'Collage', slots: 9, bg: '#000000', ink: '#ffffff', layout: grid(3, 3, 4) },

  { id: 'player', name: 'Now playing', cat: 'Cover', bg: '#222222', ink: '#ffffff', title: 'Golden hour', layout: (ar, _, d) => {
    const rows = [tx(d.title, 46, 0, { w: 600 }), tx([d.author, d.location].filter(Boolean).join('  ·  ') || d.full, 26, 29, { soft: .65 })], t = tall(rows), y0 = 930 + (t ? 68 + t : 0), a = [d.focal, d.aperture].filter(Boolean).join('  '), b = [d.shutter, d.iso].filter(Boolean).join('  '), y = y0 + (a || b ? 236 : 190), H = y + 144;
    return { w: 1000, h: H, pw: 840, ph: 840, paint(g, d) {
      const c = g.x; if (g.style.bg) g.rect(0, 0, 1000, H, g.bg); else { g.blurFill(0, 0, 1000, H); g.rect(0, 0, 1000, H, 'rgba(0,0,0,.38)'); }
      g.shadow('rgba(0,0,0,.4)', 60, 0, 24); c.fillStyle = '#222'; g.round(80, 90, 840, 840, 30); c.fill(); g.noShadow(); g.photo(0, 80, 90, 840, 840, { r: 30 }); stack(g, rows, 80, 998, 'l', 840);
      const p = y0 + 60; c.fillStyle = g.soft(.25); g.round(80, p, 840, 7, 4); c.fill(); c.fillStyle = g.ink; g.round(80, p, 330, 7, 4); c.fill(); c.beginPath(); c.arc(410, p + 3.5, 12, 0, 7); c.fill();
      spread(g, [a, b], 80, 920, p + 50, 20, { c: g.soft(.6) });
      c.fillStyle = g.ink; for (const x of [468, 510]) { g.round(x, y - 42, 24, 84, 6); c.fill(); }
      for (const k of [-1, 1]) for (const q of [0, 40]) { const x = 500 + k * (190 + q); c.beginPath(); c.moveTo(x - k * 20, y - 28); c.lineTo(x + k * 20, y); c.lineTo(x - k * 20, y + 28); c.closePath(); c.fill(); }
    } };
  } },
  { id: 'ticket', name: 'Ticket', cat: 'Cover', serif: true, ink: '#26231f', title: 'One fine day', layout: fixed(1350, 660, 560, 500, (g, d) => {
    const ink = g.ink, c = g.x; g.tint(1350, 660, 'mid'); g.ink = ink; g.shadow('rgba(0,0,0,.26)', 40, 0, 16); c.fillStyle = '#fffdf8'; g.round(80, 80, 1190, 500, 22); c.fill(); g.noShadow();
    g.photo(0, 80, 80, 540, 500, { r: [22, 0, 0, 22] }); c.fillStyle = g.bg; for (const y of [80, 580]) { c.beginPath(); c.arc(1080, y, 24, 0, 7); c.fill(); }
    c.setLineDash([9, 9]); g.line(1080, 116, 1080, 544, g.soft(.35), 2); c.setLineDash([]);
    const small = [['DATE', d.date], ['TIME', d.time], ['CAMERA', d.model || d.full]].filter(q => q[1]), pairs = []; while (small.length) pairs.push(small.splice(0, 2));
    const rows = [[['PLACE', d.location]], ...pairs, [['SETTINGS', P(d)]]].filter(q => q[0][1]).map(q => ({ on: true, h: 34, gap: 24, draw: (g, x, y) => q.forEach(([k, v], i) => { g.t(k, x + i * 200, y + 9, 12, { ls: 2, c: g.soft(.45) }); g.t(v, x + i * 200, y + 34, 20, { max: q.length > 1 ? 180 : 380 }); }) }));
    g.t('ADMIT ONE', 664, 148, 15, { ls: 4, c: g.soft(.5) });
    if (rows.length) { stack(g, [wr(d.title, 48, 0, 58, 380, { f: 'Han Serif' })], 664, 184, 'l', 380); stack(g, rows, 664, d.title ? 542 : 366, 'l', 380, d.title ? 1 : .5); } else stack(g, [wr(d.title, 60, 0, 72, 380, { f: 'Han Serif' })], 664, 350, 'l', 380, .5);
    const name = [d.author, d.year].filter(Boolean).join('  '); c.save(); c.translate(name ? 1122 : 1136, 540); c.rotate(-Math.PI / 2); g.bars(d.full + d.date, 0, 0, 420, 78, g.ink); g.t(name, 0, 112, 16, { ls: 1, c: g.soft(.6), max: 420 }); c.restore();
  }) },
  { id: 'calendar', name: 'Calendar', cat: 'Cover', serif: true, bg: '#fbf9f4', ink: '#26231f', accent: '#cf4a32', layout: (ar, _, d) => {
    const now = new Date(), y = +d.year || now.getFullYear(), m = d.monthNo || now.getMonth() + 1, first = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate(), end = 996 + Math.floor((first + days - 1) / 7) * 58, foot = [[d.location, by(d)].filter(Boolean).join('    '), P(d)];
    return { w: 1000, h: end + (foot.some(Boolean) ? 128 : 64), pw: 1000, ph: 740, paint(g, d) {
      g.photo(0, 0, 0, 1000, 740); g.t(MONTHS[m - 1], 70, 862, 72, { f: 'Han Serif', max: 640 }); g.t(String(y), 930, 860, 34, { f: 'Han Serif', a: 'r', c: g.soft(.5) });
      const cw = 860 / 7, X = i => 70 + cw * (i + .5); [...'MTWTFSS'].forEach((t, i) => g.t(t, X(i), 936, 17, { a: 'c', c: g.soft(.4) }));
      for (let n = 1; n <= days; n++) { const i = first + n - 1, x = X(i % 7), yy = 996 + Math.floor(i / 7) * 58, on = n === d.day; if (on) { g.x.fillStyle = g.accent; g.x.beginPath(); g.x.arc(x, yy - 8, 25, 0, 7); g.x.fill(); } g.t(String(n), x, yy, 22, { a: 'c', c: on ? '#ffffff' : g.soft(i % 7 > 4 ? .45 : .85) }); }
      spread(g, foot, 70, 930, end + 76, 17, { c: g.soft(.5) });
    } };
  } },
  { id: 'receipt', name: 'Receipt', cat: 'Cover', ink: '#2b2926', title: 'THANK YOU', layout: (ar, _, d) => {
    const list = [['CAMERA', d.model], ['LENS', d.lens], ['FOCAL', d.focal], ['APERTURE', d.aperture], ['SHUTTER', d.shutter], ['ISO', d.isoNum], ['PLACE', d.location]].filter(q => q[1]);
    const top = d.dt ? 250 : 212, sign = [d.title.toUpperCase(), d.author.toUpperCase()].filter(Boolean).join('  '), E = top + 562 + (list.length ? list.length * 41 + 38 : 0) + 72 + (sign ? 124 : 82), H = E + 100;
    return { w: 1000, h: H, pw: 560, ph: 420, paint(g, d) {
      const ink = g.ink, c = g.x, L = 220, R = 780; g.tint(1000, H, 'mid'); g.ink = ink; const F = { f: 'Mono' };
      g.shadow('rgba(0,0,0,.24)', 36, 0, 14); c.fillStyle = '#fdfcf9'; c.beginPath(); c.moveTo(170, 90); c.lineTo(830, 90); c.lineTo(830, E); for (let i = 0; i < 22; i++) { c.lineTo(830 - i * 30 - 15, E + 18); c.lineTo(830 - (i + 1) * 30, E); } c.closePath(); c.fill(); g.noShadow();
      g.t((d.brand || 'PHOTO').toUpperCase(), 500, 172, 40, { a: 'c', w: 600, ls: 5, max: 560 }); g.t(d.dt, 500, 212, 18, { ...F, a: 'c', c: g.soft(.6) }); g.photo(0, L, top, 560, 420);
      let y = top + 460; const dash = () => { c.setLineDash([8, 7]); g.line(L, y, R, y, g.soft(.45)); c.setLineDash([]); y += 48; }; dash();
      for (const [k, v] of list) { g.t(k, L, y, 20, { ...F, c: g.soft(.65) }); g.t(v, R, y, 20, { ...F, a: 'r', max: 380 }); y += 41; }
      if (list.length) { y -= 10; dash(); } g.t('TOTAL', L, y, 26, { ...F, w: 700 }); g.t('1 PHOTO', R, y, 26, { ...F, w: 700, a: 'r' }); y += 34; dash();
      g.bars(d.full + d.dt, L, y - 20, 560, 74, g.ink); g.t(sign, 500, y + 92, 18, { ...F, a: 'c', ls: 2, max: 560 });
    } };
  } },
  { id: 'magazine', name: 'Magazine', cat: 'Cover', serif: true, ink: '#ffffff', title: 'WANDER', caption: 'The long way round is usually the better story.', layout: fixed(1000, 1333, 1000, 1333, (g, d) => {
    g.photo(0, 0, 0, 1000, 1333); if (d.title || d.date || d.location) g.fade(0, 0, 1000, 520, .45, 0); if (d.caption || d.author || d.params.length) g.fade(0, 780, 1000, 553, 0, .65);
    const T = d.title.toUpperCase(), z = T ? Math.min(230, 200 * 884 / g.width(T, 200, { f: 'Han Serif', w: 600 })) : 0, y = T ? 70 + z * .8 : 20, sub = [[d.month, d.year].filter(Boolean).join(' '), d.location];
    g.t(T, 500, y, z, { f: 'Han Serif', w: 600, a: 'c' }); if (T && sub.some(Boolean)) g.line(60, y + 36, 940, y + 36, g.soft(.7)); spread(g, sub, 60, 940, y + 70, 19);
    const foot = [tx(P(d), 16, 0, { soft: .75 }), tx(by(d), 18, 17)]; stack(g, [wr(d.caption, 42, 0, 54, tall(foot) ? 560 : 800, { f: 'Han Serif' })], 60, 1262, 'l', 800, 1); stack(g, foot, d.caption ? 940 : 500, 1262, d.caption ? 'r' : 'c', 300, 1);
  }) },
  { id: 'journal', name: 'Journal', cat: 'Cover', serif: true, bg: '#f4f0e8', ink: '#26231f', title: 'Slow days', caption: 'Nothing much happened, and it was the best part of the trip.', layout: (ar, _, d) => {
    const n = d.caption ? Math.ceil(d.caption.length / 46) : 0, rows = [tx(d.title, 78, 0, { f: 'Han Serif' }), { ...wr(d.caption, 23, 45, 38, 560, { soft: .7 }), h: 17 + Math.max(0, n - 1) * 38 }, { rule: true, on: true, h: 2, gap: 52, draw: (g, x, y) => g.line(x, y, x + 60, y, g.accent, 2) }, tx([d.author, d.date].filter(Boolean).join('    '), 18, 34, { soft: .6 })], t = tall(rows), side = d.location || d.year ? 160 : 0;
    return { w: 1000, h: 930 + (t ? t + 150 : side || 0), pw: 840, ph: 930, paint(g, d) {
      g.photo(0, side, 0, 1000 - side, 930); g.turned(d.location, 92, d.year ? 930 : 465 + Math.min(620, g.width(d.location, 18, { ls: 2 })) / 2, 18, { ls: 2, c: g.soft(.6), max: 620 }); g.turned(d.year, 92, d.location ? 60 : 465, 18, { ls: 2, c: g.soft(.6), a: d.location ? 'r' : 'c' }); stack(g, rows, side || 70, 1004, 'l', 760);
    } };
  } },
  { id: 'cinema', name: 'Cinema', cat: 'Cover', bg: '#000000', ink: '#ffffff', caption: 'Some places wait for you.', layout: fixed(1350, 765, 1350, 565, (g, d) => {
    g.photo(0, 0, 100, 1350, 565); if (d.caption) g.fade(0, 465, 1350, 200, 0, .55); g.shadow('rgba(0,0,0,.7)', 8); g.t(d.caption, 675, 632, 29, { a: 'c', max: 1200 }); g.noShadow();
    spread(g, [d.location.toUpperCase(), d.params.join('    ')], 44, 1306, 57, 15, { ls: 2, c: g.soft(.5) }); g.t(by(d), 675, 722, 15, { a: 'c', ls: 1, c: g.soft(.5) });
  }) },
  { id: 'side-note', name: 'Side note', cat: 'Cover', serif: true, title: 'A place to return to', layout: fixed(1350, 900, 860, 900, (g, d) => {
    g.tint(1350, 900); g.photo(0, 490, 0, 860, 900);
    stack(g, [wr(d.title, 54, 0, 68, 370, { f: 'Han Serif' }), { rule: true, on: true, h: 2, gap: 46, draw: (g, x, y) => g.line(x, y, x + 60, y, g.soft(.5), 2) }, tx(d.location, 20, 36, { soft: .75 }), tx(P(d), 16, 20, { soft: .5 })], 60, 450, 'l', 370, .5);
    g.t(by(d), 60, 840, 17, { c: g.soft(.7), max: 370 }); g.t(d.full, 60, 92, 17, { w: 600, max: 370 });
  }) },
  { id: 'corners', serif: true, name: 'Four corners', cat: 'Cover', ink: '#ffffff', title: 'WILD', caption: 'See slowly.\nShoot simply.', layout: fixed(1000, 1500, 1000, 1500, (g, d) => {
    g.photo(0, 0, 0, 1000, 1500); if (d.title || d.location || d.author) g.fade(0, 0, 1000, 480, .38, 0); if (d.title) g.fade(0, 960, 1000, 540, 0, .5);
    const word = d.title.trim().split(/\s+/)[0].toUpperCase(), n = [...word], q = Math.max(1, Math.ceil(n.length / 4)), top = d.location || d.author ? 0 : -110;
    [[66, 320 + top], [934, 345 + top], [66, 1400], [934, 1400]].forEach(([x, y], i) => g.t(n.slice(i * q, i * q + q).join(''), x, y, 168, { f: 'Baskerville', a: i % 2 ? 'r' : 'l', max: 430 }));
    stack(g, [tx(d.location, 25), tx(by(d), 25, 18, { w: 700 })], 934, 112, 'r', 800);
    if (d.caption) { const at = d.title ? 890 : 1300; g.t('“', 64, at, 76, { f: 'Georgia' }); const y = g.wrap(d.caption.toUpperCase(), 64, at + 40, 27, 480, 38, { w: 500 }); g.t('”', 430, y + 74, 76, { f: 'Georgia' }); }
  }) },
  { id: 'series', name: 'Series', cat: 'Cover', title: 'Stillness', caption: 'New light on old stone, like coming home.', layout: fixed(1000, 427, 665, 427, (g, d) => {
    g.photo(0, 335, 0, 665, 427); g.t('[ series ]', 315, 58, 18, { a: 'r' }); stack(g, [tx(d.title, 44), wr(d.caption, 25, 26, 36, 285, { soft: .8 })], 315, d.author ? 210 : 235, 'r', 285, .5);
    if (d.author) { g.t('Photo by', 20, 346, 17, { c: g.soft(.7) }); g.t(d.author, 20, 376, 19, { w: 600, max: 290 }); }
  }) },
  { id: 'falling', serif: true, name: 'Falling title', cat: 'Cover', ink: '#ffffff', font: 'Baskerville', title: 'PURE LIGHT', caption: 'I went out for a walk and stayed until the light was gone.', layout: fixed(1000, 1500, 1000, 1500, (g, d) => {
    g.photo(0, 0, 0, 1000, 1500); if (d.title) g.fade(0, 0, 1000, 900, .28, 0); if (d.caption || d.author) g.fade(0, 1100, 1000, 400, 0, .6);
    const n = [...d.title.toUpperCase()], step = Math.min(66, 760 / Math.max(1, n.length)); let y = 190, k = 0;
    n.forEach((ch, i) => { if (ch === ' ') { y += step; return; } const big = i === 0 || i === n.length - 1; if (big && i) y += step * .75; g.t(ch, 500 + (big ? 0 : (k % 2 ? -26 : 26)), y, step * (big ? 1.9 : 1.15), { a: 'c' }); y += step * (big ? 1.15 : 1); k++; });
    stack(g, [tx(d.caption.toUpperCase(), 24), tx(by(d), 24, 28)], 500, 1428, 'c', 880, 1);
  }) },
];
