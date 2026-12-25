/* layout(ar) -> {w, h, pw, ph, paint}. pw × ph is the main photo's box, used to pick the export size. */
const by = (d, pre = 'Photo by  ') => d.author && pre + d.author;
const P = d => d.params.join('  ');
/** Landscape photos get a wider unit grid so caption text stays small beside them. */
const wide = ar => ar >= 1.15 ? 1350 : 1000;
/** Photo inset by `m` with a caption block below it. */
const block = (m, bh, paint, top = m) => ar => {
  const w = wide(ar), pw = w - m * 2, ph = pw / ar, B = top + ph;
  return { w, h: B + bh, pw, ph, paint: (g, d) => paint(g, d, { w, m, pw, ph, B, top, h: B + bh, cx: w / 2 }) };
};
const bar = (bh, paint) => block(0, bh, paint, 0);
const overlay = paint => ar => { const w = wide(ar), h = w / ar; return { w, h, pw: w, ph: h, paint: (g, d) => paint(g, d, { w, h, cx: w / 2 }) }; };
const fixed = (w, h, pw, ph, paint) => () => ({ w, h, pw, ph, paint });

function sideBlock(g, d, o, cy, size, lines) {
  const ws = lines.map(l => l[0] ? Math.min(o.w * .42, g.width(l[0], l[1], l[2])) : 0), tw = Math.max(...ws), x = o.w - 32 - tw;
  lines.forEach((l, i) => g.t(l[0], x, l[3], l[1], { ...l[2], max: o.w * .42 }));
  if (tw) g.line(x - 20, cy - size * .55, x - 20, cy + size * .55);
  return x - 42;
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
  { id: 'one-line', name: 'One line', cat: 'Hot', layout: bar(64, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const y = o.B + 40;
    const mw = g.mark(d, 32, o.B + 32, 38);
    let x = 32 + mw + (mw ? 14 : 0); x += g.t(mw ? d.model : d.full, x, y, 21, { w: 700, max: o.w * .24 });
    if (d.location) { if (x > 32) { g.line(x + 15, y - 20, x + 15, y + 6, g.accent, 2); x += 30; } g.t(d.location, x, y, 19, { c: g.soft(.6), max: o.w * .27 }); }
    g.t(P(d), o.w - 32, y, 20, { w: 600, a: 'r', max: o.w * .38 });
  }) },
  { id: 'camera-bar', name: 'Camera bar', cat: 'Hot', date: 'long', layout: bar(116, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph);
    const mw = g.mark(d, 37, o.B + 60, 58), l = mw ? 37 + mw + 20 : 37, room = o.w * .5 - l;
    g.t(mw ? d.model : d.full, l, o.B + 54, 27, { w: 700, max: room }); g.t(d.lens, l, o.B + 86, 17, { c: g.soft(.45), max: room });
    const a = P(d), b = [d.location, d.date].filter(Boolean).join('  ·  ');
    const tw = Math.min(o.w * .42, Math.max(g.width(a, 25, { w: 600 }), g.width(b, 17))), x = o.w - 37 - tw;
    if (a || b) g.line(x - 20, o.B + 32, x - 20, o.B + 88, g.accent, 2.5);
    g.t(a, x, o.B + 54, 25, { w: 600, max: tw }); g.t(b, x, o.B + 86, 17, { c: g.soft(.45), max: tw });
  }) },
  { id: 'red-dot', name: 'Red dot bar', cat: 'Hot', layout: bar(104, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const B = o.B, R = o.w - 32;
    g.mark(d, 32, B + 52, 62);
    const l1 = by(d, 'by  ') || d.location, rw = Math.max(g.width(l1 || '', 21, { w: 600 }), g.width(d.dt, 20));
    g.t(l1, R, B + 46, 21, { w: 600, a: 'r', max: 260 }); g.t(d.dt, R, B + 75, 20, { a: 'r', max: 260 });
    let x = R - Math.min(260, rw) - (rw ? 70 : 0);
    x -= g.t(d.focal, x, B + 66, 40, { a: 'r' }) + 26;
    g.t(d.model, x, B + 46, 21, { w: 600, a: 'r', max: x - 190 });
    g.t([d.aperture, d.shutter, d.iso].filter(Boolean).join('  '), x, B + 75, 20, { a: 'r', max: x - 190 });
  }) },
  { id: 'margin', name: 'White margin', cat: 'Hot', layout: block(40, 178, (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); const R = o.w - o.m;
    const mw = g.mark(d, o.m, o.B + 88, 76), x = o.m + mw + (mw ? 30 : 0);
    g.t(d.model, x, o.B + 82, 28, { w: 700, max: o.w * .4 }); g.t(d.params.join('   '), x, o.B + 120, 26, { ls: .6, max: o.w * .47 });
    g.t(d.location || d.author, R, o.B + 82, 28, { w: 700, a: 'r', max: o.w * .3 }); g.t(d.dt, R, o.B + 118, 22, { a: 'r', c: g.soft(.4), ls: 1, max: o.w * .3 });
  }) },
  { id: 'pills', name: 'Pills', cat: 'Hot', layout: block(40, 285, (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); const y = o.B + 82, x = g.x;
    if (d.model) { g.t(d.model, o.cx - 24, y, 30, { w: 600, a: 'r', max: 330 }); g.line(o.cx, y - 26, o.cx, y + 6); g.mark(d, o.cx + 24, y - 10, 52, { word: true }); }
    else g.mark(d, o.cx, y - 10, 52, { word: true, a: 'c' });
    const items = [[d.shutter.replace(/s$/, ''), 's'], [d.isoNum, 'ISO'], [d.focal.replace(/mm$/, ''), 'mm'], [d.aperture.replace(/^f\//i, ''), 'f']].filter(i => i[0]);
    const bw = 104, gap = 34; let bx = o.cx - (items.length * bw + (items.length - 1) * gap) / 2;
    for (const [v, l] of items) {
      x.strokeStyle = g.soft(.35); x.lineWidth = 1.8; g.round(bx, y + 40, bw, 54, 12); x.stroke();
      g.t(v, bx + bw / 2, y + 75, 22, { a: 'c', w: 500, max: bw - 14 }); g.t(l, bx + bw / 2, y + 128, 18, { a: 'c', c: g.soft(.45) }); bx += bw + gap;
    }
  }) },
  { id: 'studio', name: 'Studio', cat: 'Hot', layout: block(13, 255, (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); g.mark(d, o.cx, o.B + 82, 56, { a: 'c', word: true });
    g.row([d.model, P(d), d.location], o.cx, o.B + 162, 22, 26, o.w - 90); g.t(d.author, o.cx, o.B + 205, 22, { a: 'c', max: o.w - 90 });
  }) },
  { id: 'glass', name: 'Blur glass', cat: 'Hot', bg: '#333333', ink: '#ffffff', layout: block(28, 250, (g, d, o) => {
    if (g.style.bg) g.rect(0, 0, o.w, o.h, g.bg); else { g.blurFill(0, 0, o.w, o.h); g.rect(0, 0, o.w, o.h, 'rgba(0,0,0,.22)'); }
    g.shadow('rgba(0,0,0,.35)', 30, 0, 8); g.x.fillStyle = '#222'; g.round(o.m, o.m, o.pw, o.ph, 26); g.x.fill(); g.noShadow();
    g.photo(0, o.m, o.m, o.pw, o.ph, { r: 26 }); g.mark(d, o.cx, o.B + 76, 56, { a: 'c', word: true, mono: true });
    g.t(d.params.join('   '), o.cx, o.B + 155, 27, { a: 'c', w: 700, i: true, max: o.w - 80 });
    g.t([d.location, d.date].filter(Boolean).join('       '), o.cx, o.B + 200, 21, { a: 'c', i: true, c: g.soft(.65), max: o.w - 80 });
  }) },
  { id: 'split-bar', name: 'Split bar', cat: 'Hot', layout: bar(105, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const B = o.B;
    g.t(by(d, 'by  '), 32, B + 46, 22, { max: o.w * .35 }); g.t([d.location, d.dt].filter(Boolean).join('   '), 32, B + 76, 18, { max: o.w * .38, c: g.soft(.8) });
    const R = o.w - 32, a = P(d), w = Math.min(o.w * .4, Math.max(g.width(d.full, 21), g.width(a, 21, { w: 600 })));
    g.t(d.full, R, B + 46, 21, { a: 'r', max: w }); g.t(a, R, B + 76, 21, { a: 'r', w: 600, max: w });
    g.line(R - w - 20, B + 24, R - w - 20, B + 82); g.mark(d, R - w - 42, B + 53, 62, { a: 'r' });
  }) },
  { id: 'curl', name: 'Curled print', cat: 'Hot', bg: '#fffef6', layout: block(28, 312, (g, d, o) => {
    const c = g.x, l = o.m + 26, r = o.w - o.m - 26, y = o.B;
    g.shadow('rgba(0,0,0,.55)', 22, 0, 8); c.fillStyle = 'rgba(60,60,50,.6)'; c.beginPath(); c.moveTo(l, y - 60); c.lineTo(l - 6, y + 34); c.quadraticCurveTo(o.cx, y - 26, r + 6, y + 34); c.lineTo(r, y - 60); c.fill(); g.noShadow();
    g.photo(0, o.m, o.m, o.pw, o.ph); g.mark(d, o.cx, y + 104, 64, { a: 'c' });
    g.t(d.model, o.cx, y + 186, 28, { a: 'c', max: o.w - 80 }); g.t(d.params.join('   '), o.cx, y + 236, 27, { a: 'c', w: 700, max: o.w - 80 });
  }) },
  { id: 'classic-bar', name: 'Classic bar', cat: 'Hot', layout: bar(145, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const B = o.B;
    g.t(d.model || d.author, 44, B + 66, 29, { w: 700, max: o.w * .3 }); g.t(d.dt, 44, B + 104, 21, { c: g.soft(.42), ls: 1, max: o.w * .3 });
    const x = sideBlock(g, d, o, B + 73, 80, [[P(d), 28, { w: 700 }, B + 66], [d.location || by(d), 21, { c: g.soft(.45) }, B + 104]]);
    g.mark(d, x, B + 73, 74, { a: 'r' });
  }) },
  { id: 'floating', name: 'Floating', cat: 'Hot', layout: block(66, 330, (g, d, o) => {
    g.shadow('rgba(0,0,0,.42)', 60, 0, 34); g.rect(o.m + 10, o.top + 40, o.pw - 20, o.ph - 40, '#888'); g.noShadow();
    g.photo(0, o.m, o.top, o.pw, o.ph); g.mark(d, o.cx, o.B + 100, 64, { a: 'c' });
    g.row([d.date, P(d), d.location], o.cx, o.B + 190, 26, 36, o.w - 120); g.t(d.author && '©  ' + d.author, o.cx, o.B + 250, 24, { a: 'c', max: o.w - 120 });
  }) },

  { id: 'corner', name: 'Corner credit', cat: 'Param', ink: '#ffffff', date: 'slash', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.fade(0, o.h - 230, o.w, 230, 0, .55); const y = o.h - 62;
    const mw = g.mark(d, 32, y, 58, { word: true, mono: true }), x = mw ? 32 + mw + 54 : 32;
    if (mw) g.line(x - 27, y - 34, x - 27, y + 34, g.soft(.6));
    const w = g.t(by(d) || d.location, x, y - 6, 24, { w: 700, max: o.w * .45 }); g.t(d.date, x + w + (w ? 34 : 0), y - 6, 22, { c: g.soft(.75) });
    g.t([d.model, P(d)].filter(Boolean).join('     '), x, y + 27, 19, { w: 500, max: o.w - x - 32 });
  }) },
  { id: 'signature', name: 'Signature', cat: 'Param', ink: '#ffffff', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.fade(0, 0, o.w, 200, .4, 0); g.fade(0, o.h - 180, o.w, 180, 0, .45);
    g.mark(d, o.cx, 84, 72, { a: 'c', word: true, mono: true }); g.t(d.author && `©  ${d.author}  all rights reserved`, o.cx, o.h - 48, 24, { a: 'c', w: 600, max: o.w - 80 });
  }) },
  { id: 'spec-sheet', name: 'Spec sheet', cat: 'Param', date: 'slash', layout: ar => {
    const ph = ar >= 1 ? 660 : 960, pw = ph * ar, w = pw + 13 + 350, h = ph + 26;
    return { w, h, pw, ph, paint(g, d) {
      g.photo(0, 13, 13, pw, ph); const L = pw + 13 + 44, R = w - 36, mid = L + 112;
      const groups = [[['TakenAt', d.date], ['Location', d.location]], [['Focal', d.focal], ['Aperture', d.aperture], ['Shutter', d.shutter], ['ISO', d.isoNum]], [['PhotoBy', d.author]], [['ShotOn', d.model]]]
        .map(q => q.filter(r => r[1])).filter(q => q.length);
      let y = h - 130 - groups.reduce((n, q) => n + q.length * 37 + 26, 0) + 26;
      groups.forEach((q, i) => { if (i) { g.line(L, y - 10, R, y - 10, g.soft(.18)); y += 26; } for (const [k, v] of q) { g.t(k, mid - 9, y + 14, 20, { a: 'r', c: g.soft(.38) }); g.t(v, mid + 9, y + 14, 20, { max: R - mid - 9, w: 500 }); y += 37; } });
      g.mark(d, (L + R) / 2, h - 66, 58, { a: 'c', word: true });
    } };
  } },
  { id: 'cream-edge', name: 'Cream edge', cat: 'Param', bg: '#fffdf0', ink: '#ffffff', layout: block(20, 20, (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); g.fade(o.m, o.m, o.pw, 170, .35, 0); g.fade(o.m, o.B - 210, o.pw, 210, 0, .6);
    g.mark(d, o.cx, o.m + 54, 58, { a: 'c', mono: true }); g.t(d.location, o.cx, o.B - 84, 21, { a: 'c', i: true, c: g.soft(.75), max: o.pw - 60 });
    g.t(d.params.join('   '), o.cx, o.B - 38, 28, { a: 'c', i: true, w: 700, max: o.pw - 60 });
  }) },
  { id: 'arch', name: 'Soft card', cat: 'Param', bg: '#fffef6', layout: block(66, 330, (g, d, o) => {
    g.shadow('rgba(70,70,40,.5)', 70); g.x.fillStyle = '#999'; g.round(o.m + 6, o.top + 60, o.pw - 12, o.ph - 60, 30); g.x.fill();
    g.shadow('rgba(70,70,40,.35)', 40, 0, 10); g.rect(0, o.B, o.w, 264, g.bg); g.noShadow();
    g.photo(0, o.m, o.top, o.pw, o.ph, { r: [36, 36, 0, 0] }); g.mark(d, o.cx, o.B + 74, 56, { a: 'c', word: true });
    g.row([d.date, P(d), d.location], o.cx, o.B + 156, 26, 36, o.w - 120); g.t(d.author && '©  ' + d.author, o.cx, o.B + 216, 24, { a: 'c', max: o.w - 120 });
  }) },
  { id: 'baseline', name: 'Baseline', cat: 'Param', ink: '#ffffff', date: 'slash', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.fade(0, o.h - 210, o.w, 210, 0, .55); const y = o.h - 38;
    g.t(by(d, 'PHOTO BY  '), o.cx, y - 42, 24, { a: 'c', w: 700, max: o.w * .8 });
    g.t(d.full, 32, y, 21, { max: o.w * .25 }); g.t(P(d), o.cx, y, 21, { a: 'c', max: o.w * .42 }); g.t(d.date, o.w - 32, y, 21, { a: 'r', max: o.w * .2 });
  }) },
  { id: 'centre-mark', name: 'Centre mark', cat: 'Param', ink: '#ffffff', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.rect(0, 0, o.w, o.h, 'rgba(0,0,0,.12)'); g.shadow('rgba(0,0,0,.45)', 14); const y = o.h * .5;
    g.mark(d, o.cx, y - 40, 82, { a: 'c', word: true, mono: true });
    g.t(d.full && 'Shot on  ' + d.full, o.cx, y + 32, 25, { a: 'c', max: o.w * .8 }); g.t(by(d, 'by  '), o.cx, y + 62, 20, { a: 'c', c: g.soft(.85), max: o.w * .8 }); g.noShadow();
  }) },
  { id: 'midline', name: 'Midline', cat: 'Param', ink: '#ffffff', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.shadow('rgba(0,0,0,.6)', 12); const y = o.h * .51;
    g.t(P(d), 32, y, 24, { w: 500, max: o.w * .46 }); g.t(by(d), o.w - 32, y, 24, { a: 'r', w: 700, max: o.w * .42 }); g.t(d.location, o.w - 32, y + 30, 18, { a: 'r', c: g.soft(.85), max: o.w * .42 }); g.noShadow();
  }) },
  { id: 'strip', name: 'Caption strip', cat: 'Param', layout: bar(118, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); g.t(by(d) || d.full, o.cx, o.B + 53, 23, { a: 'c', w: 700, max: o.w - 80 });
    g.t([d.location, d.date].filter(Boolean).join('   '), o.cx, o.B + 84, 20, { a: 'c', max: o.w - 80, c: g.soft(.8) });
  }) },
  { id: 'month', name: 'Month', cat: 'Param', accent: '#d8232a', layout: bar(384, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const B = o.B, R = o.w - 54;
    g.t(d.month, 54, B + 112, 74, { max: o.w - 108 }); g.t(d.year, 54, B + 174, 36, { c: g.accent, w: 500 }); g.mark(d, 54, B + 282, 94);
    g.t([d.aperture, d.focal, d.shutter, d.iso].filter(Boolean).join(' '), R, B + 174, 37, { a: 'r', w: 600, max: o.w * .62 });
    [d.full, d.location, by(d)].filter(Boolean).forEach((t, i) => g.t(t, R, B + 226 + i * 48, 32, { a: 'r', max: o.w * .62 }));
  }) },
  { id: 'quote-band', name: 'Quote band', cat: 'Param', bg: '#575757', ink: '#ffffff', caption: '“There is always one more frame.”', layout: bar(256, (g, d, o) => {
    g.photo(0, 0, 0, o.w, o.ph); const B = o.B; g.mark(d, o.cx, B + 62, 66, { a: 'c', word: true });
    g.t(d.model, o.cx, B + 134, 20, { a: 'c', c: g.soft(.8) }); g.t(by(d), o.cx, B + 169, 21, { a: 'c', max: o.w - 80 });
    g.t(d.caption, o.cx, B + 212, 17, { a: 'c', c: g.soft(.7), max: o.w - 80 });
  }) },
  { id: 'ink-header', name: 'Ink header', cat: 'Param', accent: '#ea6a4b', layout: block(28, 28, (g, d, o) => {
    const c = g.x; c.save(); c.beginPath(); c.rect(0, 0, o.w, o.top + 330); c.clip(); c.lineCap = 'round';
    for (let i = 0; i < 8; i++) { c.globalAlpha = .1 + (i % 3) * .08; c.strokeStyle = g.accent; c.lineWidth = 46 - i * 4; c.beginPath(); c.arc(20, 90, 60 + i * 27, -.9 + i * .05, 2.2 - i * .09); c.stroke(); }
    for (const [x, y, r, a] of [[310, 180, 30, .3], [355, 120, 60, .12], [250, 70, 22, .25], [o.w - 60, 30, 90, .08]]) { c.globalAlpha = a; c.fillStyle = g.accent; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    c.restore();
    g.photo(0, o.m, o.top, o.pw, o.ph); g.mark(d, o.cx, 138, 100, { a: 'c' });
    g.t(d.model, o.cx, 226, 25, { a: 'c' }); g.row(d.params, o.cx, 290, 24, 44, o.w - 200, { sep: '/', w: 600 }); g.t(by(d, 'By  '), o.cx, 342, 24, { a: 'c', w: 700, max: o.w - 200 });
  }, 392) },

  { id: 'sand', name: 'Sand border', cat: 'Frame', bg: '#f7e5c8', ink: '#ffffff', layout: block(32, 32, (g, d, o) => {
    g.photo(0, o.m, o.m, o.pw, o.ph); g.shadow('rgba(0,0,0,.6)', 12); g.t(by(d), o.w - o.m - 28, o.B - 32, 25, { a: 'r', w: 700, max: o.pw - 60 }); g.noShadow();
  }) },
  { id: 'negative', name: 'Film negative', cat: 'Frame', bg: '#0d0c0b', ink: '#ffffff', accent: '#e9b04a', layout: block(50, 28, (g, d, o) => {
    const c = g.x; let n = 7; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 420; i++) { g.x.globalAlpha = rnd() * .35; g.rect(rnd() * o.w, rnd() * o.h, 1 + rnd() * 1.6, 1 + rnd() * 1.6, '#fff'); } c.globalAlpha = 1;
    g.photo(0, o.m, o.top, o.pw, o.ph, { r: 5 }); g.rect(o.m + 118, o.top - 1, o.pw - 236, 5, g.bg); g.rect(o.m, o.B - 3, o.pw * .84, 4, g.bg);
    for (const f of [.15, .5, .83]) { const y = o.top + o.ph * f; c.fillStyle = g.accent; c.beginPath(); c.moveTo(28, y); c.lineTo(44, y); c.lineTo(36, y + 26); c.fill(); }
    const v = (s, x, y, z, k) => { c.save(); c.translate(x, y); c.rotate(Math.PI / 2); g.t(s, 0, 0, z, k); c.restore(); };
    v((d.isoNum || '400') + '  ' + (d.year || ''), o.w - 34, o.top + o.ph * .26, 20, { c: g.accent, w: 600, ls: 4 }); v(d.focal.replace('mm', ''), o.w - 34, o.top + o.ph * .77, 20, { c: g.accent, w: 600, ls: 4 });
    g.shadow('rgba(0,0,0,.7)', 10); v(by(d), o.w - o.m - 40, o.B - 28, 24, { a: 'r', w: 700, max: o.ph - 60 }); g.noShadow();
  }, 28) },
  { id: 'gallery-wall', name: 'Gallery wall', cat: 'Frame', bg: '#efefef', date: 'slash', layout: ar => {
    const pw = Math.min(560, 470 * Math.sqrt(ar)), ph = Math.min(520, pw / ar), w2 = ph * ar, x = 500 - w2 / 2, y = 465 - ph / 2;
    return { w: 1000, h: 1000, pw: w2, ph, paint(g, d) {
      const gr = g.x.createLinearGradient(0, 0, 1000, 1000); gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.rect(0, 0, 1000, 1000, gr);
      const b = 9; g.rect(x - b, y - b, w2 + 2 * b, ph + 2 * b, '#d4d4d4'); g.rect(x - b, y - b, w2 + 2 * b, b, '#a9a9a9'); g.rect(x - b, y - b, b, ph + 2 * b, '#bdbdbd'); g.rect(x - b, y + ph, w2 + 2 * b, b, '#ffffff');
      g.photo(0, x, y, w2, ph); g.t([d.location, d.date].filter(Boolean).join('    '), 500, y + ph + 88, 25, { a: 'c', max: 860 }); g.t(d.author, 500, y + ph + 122, 25, { a: 'c', max: 860 });
    } };
  } },
  { id: 'exhibition', name: 'Exhibition', cat: 'Frame', bg: '#f8f3ea', ink: '#2c2623', font: 'Bodoni', title: 'Untitled', layout: ar => {
    const w = 1000, m = 46, pw = w - 2 * m, ph = pw / ar, B = m + ph;
    return { w, h: B + 412, pw, ph, paint(g, d) {
      g.photo(0, m, m, pw, ph); g.t(d.title === 'Untitled' && d.location ? d.location : d.title, 500, B + 116, 72, { a: 'c', max: 860 }); g.line(463, B + 158, 537, B + 158, g.accent, 3);
      const it = [[d.focal, 'FOCAL'], [d.aperture, 'APERTURE'], [d.shutter.replace(/s$/, ''), 'SHUTTER'], [d.isoNum, 'ISO']].filter(i => i[0]), cw = 227;
      it.forEach(([v, l], i) => { const x = 500 + (i - (it.length - 1) / 2) * cw; g.t(v, x, B + 252, 48, { a: 'c', max: cw - 24 }); g.t(l, x, B + 286, 14, { a: 'c', ls: 3, c: g.accent, f: 'Avenir', w: 600 }); if (i) g.line(x - cw / 2, B + 212, x - cw / 2, B + 284); });
      g.t(d.full && 'SHOT ON ' + d.full.toUpperCase().replace('Α', 'α'), 500, B + 362, 15, { a: 'c', ls: 3, f: 'Avenir', w: 500, c: g.soft(.7), max: 860 });
    } };
  } },
  { id: 'viewfinder', name: 'Viewfinder', cat: 'Frame', ink: '#ffffff', font: 'Mono', layout: overlay((g, d, o) => {
    g.photo(0, 0, 0, o.w, o.h); g.fade(0, 0, o.w, 170, .55, 0); const m = 30, L = 52, c = g.x; c.strokeStyle = g.ink; c.lineWidth = 3;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [o.w - m, m, -1, 1], [m, o.h - m, 1, -1], [o.w - m, o.h - m, -1, -1]]) { c.beginPath(); c.moveTo(x + L * sx, y); c.lineTo(x, y); c.lineTo(x, y + L * sy); c.stroke(); }
    g.t(d.full, m + 20, m + 36, 19, { w: 700, max: o.w * .36 }); g.t(P(d).replace(/f\//, 'F').replace('ISO', 'ISO '), o.w - m - 20, m + 36, 19, { w: 700, a: 'r', max: o.w * .5 });
  }) },

  { id: 'twin', name: 'Twin memory', cat: 'Collage', ink: '#ffffff', title: 'A Quiet Memory', caption: 'the light we came back for', layout: ar => {
    const w = 1000, h = w / ar; return { w, h: h * 2, pw: w, ph: h, paint(g, d) {
      g.photo(0, 0, 0, w, h); g.photo(0, 0, h, w, h, { mono: true }); g.rect(0, h, w, h, 'rgba(0,0,0,.14)'); g.shadow('rgba(0,0,0,.5)', 14); const y = h * 1.5;
      g.t(by(d, 'PHOTO BY '), 500, y - 54, 27, { a: 'c', max: 900 }); g.t(d.title, 500, y + 12, 64, { a: 'c', w: 500, max: 900 }); g.wrap(d.caption, 500, y + 62, 24, 880, 36, { a: 'c', ls: 7 }); g.noShadow();
    } };
  } },
  { id: 'inset', name: 'Inset pair', cat: 'Collage', slots: 2, layout: fixed(1000, 667, 500, 667, (g, d) => {
    g.photo(0, 500, 0, 500, 667); g.photo(1, 90, 173, 320, 320); g.t(by(d), 250, 560, 19, { a: 'c', c: g.soft(.6), max: 420 }); g.t(d.location, 250, 588, 16, { a: 'c', c: g.soft(.4), max: 420 });
  }) },
  { id: 'triptych', name: 'Triptych', cat: 'Collage', slots: 3, caption: 'Three moments from the same day, kept together so the light between them is not forgotten.', layout: fixed(1000, 2190, 800, 600, (g, d) => {
    for (let i = 0; i < 3; i++) g.photo(i, 100, i * 628, 800, 600);
    const y = g.wrap(d.caption, 100, 1906, 20, 800, 30, { c: g.soft(.6) }); g.t(by(d), 900, y + 58, 23, { a: 'r', w: 600, max: 800 }); g.t(d.location, 900, y + 88, 19, { a: 'r', max: 800 });
  }) },
  { id: 'six', name: 'Six grid', cat: 'Collage', slots: 6, bg: '#000000', ink: '#ffffff', layout: grid(3, 2, 4) },
  { id: 'nine', name: 'Nine grid', cat: 'Collage', slots: 9, bg: '#000000', ink: '#ffffff', layout: grid(3, 3, 4) },

  { id: 'corners', name: 'Four corners', cat: 'Cover', ink: '#ffffff', title: 'WILD', caption: 'See slowly.\nShoot simply.', layout: fixed(1000, 1500, 1000, 1500, (g, d) => {
    g.photo(0, 0, 0, 1000, 1500); g.fade(0, 0, 1000, 420, .35, 0); g.fade(0, 1000, 1000, 500, 0, .5);
    const word = d.title.trim().split(/\s+/)[0].toUpperCase(), n = [...word], q = Math.max(1, Math.ceil(n.length / 4));
    [[66, 320], [934, 345], [66, 1400], [934, 1400]].forEach(([x, y], i) => g.t(n.slice(i * q, i * q + q).join(''), x, y, 168, { f: 'Baskerville', a: i % 2 ? 'r' : 'l', max: 430 }));
    g.t(d.location, 934, 130, 25, { a: 'r', max: 800 }); g.t(by(d), 934, 166, 25, { a: 'r', w: 700, max: 800 });
    if (d.caption) { g.t('“', 64, 890, 76, { f: 'Georgia' }); const y = g.wrap(d.caption.toUpperCase(), 64, 930, 27, 480, 38, { w: 500 }); g.t('”', 430, y + 74, 76, { f: 'Georgia' }); }
  }) },
  { id: 'series', name: 'Series', cat: 'Cover', title: 'Stillness', caption: 'New light on old stone, like coming home.', layout: fixed(1000, 427, 665, 427, (g, d) => {
    g.photo(0, 335, 0, 665, 427); g.t('[ series ]', 315, 58, 18, { a: 'r' }); g.t(d.title, 315, 188, 44, { a: 'r', max: 285 }); g.wrap(d.caption, 315, 232, 25, 285, 36, { a: 'r', c: g.soft(.8) });
    if (d.author) { g.t('Photo by', 20, 346, 17, { c: g.soft(.7) }); g.t(d.author, 20, 376, 19, { w: 600, max: 290 }); }
  }) },
  { id: 'falling', name: 'Falling title', cat: 'Cover', ink: '#ffffff', font: 'Baskerville', title: 'PURE LIGHT', caption: 'I went out for a walk and stayed until the light was gone.', layout: fixed(1000, 1500, 1000, 1500, (g, d) => {
    g.photo(0, 0, 0, 1000, 1500); g.fade(0, 0, 1000, 900, .28, 0); g.fade(0, 1150, 1000, 350, 0, .55);
    const n = [...d.title.toUpperCase()], step = Math.min(66, 760 / Math.max(1, n.length)); let y = 190, k = 0;
    n.forEach((ch, i) => { if (ch === ' ') { y += step; return; } const big = i === 0 || i === n.length - 1; if (big && i) y += step * .75; g.t(ch, 500 + (big ? 0 : (k % 2 ? -26 : 26)), y, step * (big ? 1.9 : 1.15), { a: 'c' }); y += step * (big ? 1.15 : 1); k++; });
    g.t(d.caption.toUpperCase(), 500, 1382, 24, { a: 'c', max: 880 }); g.t(by(d), 500, 1428, 24, { a: 'c', max: 880 });
  }) },
];
