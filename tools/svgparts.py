"""Reads an SVG into flat parts: absolute paths with their fill. Scripts, text, images and links are ignored."""
import math, re
import xml.etree.ElementTree as ET

SKIP = {'defs', 'clipPath', 'mask', 'symbol', 'style', 'metadata', 'title', 'desc', 'text', 'image', 'script', 'linearGradient', 'radialGradient', 'namedview', 'i:pgf'}
NUM = re.compile(r'[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?')
ARGS = dict(M=2, L=2, H=1, V=1, C=6, S=4, Q=4, T=2, A=7, Z=0)
NAMED = dict(black='#000000', white='#ffffff', red='#ff0000')


def mul(a, b):
    return (a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5])


def at(m, x, y):
    return m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]


def matrix(s):
    m = (1, 0, 0, 1, 0, 0)
    for name, body in re.findall(r'(\w+)\s*\(([^)]*)\)', s or ''):
        v = [float(n) for n in NUM.findall(body)]
        if name == 'matrix': t = tuple(v)
        elif name == 'translate': t = (1, 0, 0, 1, v[0], v[1] if len(v) > 1 else 0)
        elif name == 'scale': t = (v[0], 0, 0, v[-1], 0, 0)
        elif name == 'rotate':
            c, n = math.cos(math.radians(v[0])), math.sin(math.radians(v[0])); t = (c, n, -n, c, 0, 0)
            if len(v) == 3: t = mul(mul((1, 0, 0, 1, v[1], v[2]), t), (1, 0, 0, 1, -v[1], -v[2]))
        else: raise ValueError(name)
        m = mul(m, t)
    return m


def arc(x1, y1, rx, ry, phi, large, sweep, x2, y2):
    if not rx or not ry or (x1, y1) == (x2, y2): return [(x1, y1, x2, y2, x2, y2)]
    p = math.radians(phi); c, s = math.cos(p), math.sin(p)
    dx, dy = (x1-x2)/2, (y1-y2)/2; a, b = c*dx+s*dy, -s*dx+c*dy
    rx, ry = abs(rx), abs(ry); k = a*a/rx/rx+b*b/ry/ry
    if k > 1: rx *= math.sqrt(k); ry *= math.sqrt(k)
    q = max(0, (rx*rx*ry*ry-rx*rx*b*b-ry*ry*a*a)/(rx*rx*b*b+ry*ry*a*a)); q = math.sqrt(q)*(-1 if large == sweep else 1)
    cx, cy = q*rx*b/ry, -q*ry*a/rx
    t1 = math.atan2((b-cy)/ry, (a-cx)/rx); d = math.atan2((-b-cy)/ry, (-a-cx)/rx)-t1
    if sweep and d < 0: d += 2*math.pi
    if not sweep and d > 0: d -= 2*math.pi
    n = max(1, math.ceil(abs(d)/(math.pi/2)-1e-9)); d /= n; h = 4/3*math.tan(d/4); out = []
    mx, my = (x1+x2)/2, (y1+y2)/2
    f = lambda u, v: (c*(rx*u+cx)-s*(ry*v+cy)+mx, s*(rx*u+cx)+c*(ry*v+cy)+my)
    for i in range(n):
        a1, a2 = t1+i*d, t1+(i+1)*d; c1, s1, c2, s2 = math.cos(a1), math.sin(a1), math.cos(a2), math.sin(a2)
        out.append((*f(c1-h*s1, s1+h*c1), *f(c2+h*s2, s2-h*c2), *f(c2, s2)))
    return out


def tokens(d):
    """Yields (command, args); arc flags may be written without separators."""
    i, cmd = 0, None
    while True:
        while i < len(d) and d[i] in ' ,\t\r\n': i += 1
        if i >= len(d): return
        if d[i].isalpha(): cmd = d[i]; i += 1
        elif cmd in 'zZ': raise ValueError('path')
        n, v = ARGS[cmd.upper()], []
        for k in range(n):
            while d[i] in ' ,\t\r\n': i += 1
            if cmd in 'aA' and k in (3, 4): v.append(int(d[i])); i += 1; continue
            m = NUM.match(d, i); v.append(float(m.group())); i = m.end()
        yield cmd, v
        if cmd == 'M': cmd = 'L'
        elif cmd == 'm': cmd = 'l'


def path(d, m):
    """Returns subpaths as lists of (op, points) in absolute, transformed coordinates."""
    subs, x, y, sx, sy, ctrl, last = [], 0, 0, 0, 0, None, ''
    def add(op, *p): subs[-1].append((op, [at(m, p[i], p[i+1]) for i in range(0, len(p), 2)]))
    for c, v in tokens(d):
        rel, C = c.islower(), c.upper()
        if rel and C not in 'HVAZ': v = [n+(y if i % 2 else x) for i, n in enumerate(v)]
        if C == 'Z': add('Z'); x, y = sx, sy; last = 'Z'; continue
        if C != 'M' and last == 'Z': subs.append([]); add('M', x, y)
        if C == 'M': subs.append([]); x, y = v; sx, sy = v; add('M', x, y)
        elif C in 'LHV':
            if C == 'H': v = [v[0]+(x if rel else 0), y]
            if C == 'V': v = [x, v[0]+(y if rel else 0)]
            x, y = v; add('L', x, y)
        elif C in 'CS':
            if C == 'S': v = [*((2*x-ctrl[0], 2*y-ctrl[1]) if last in 'CS' and ctrl else (x, y)), *v]
            add('C', *v); ctrl = v[2:4]; x, y = v[4:]
        elif C in 'QT':
            if C == 'T': v = [*((2*x-ctrl[0], 2*y-ctrl[1]) if last in 'QT' and ctrl else (x, y)), *v]
            add('Q', *v); ctrl = v[:2]; x, y = v[2:]
        elif C == 'A':
            if rel: v[5] += x; v[6] += y
            for s in arc(x, y, *v): add('C', *s)
            x, y = v[5:]
        last = C
    return subs


def bounds(subs):
    p = [q for s in subs for _, pts in s for q in pts]
    return min(a for a, _ in p), min(b for _, b in p), max(a for a, _ in p), max(b for _, b in p)


def read(file):
    root = ET.parse(file).getroot(); css, grads, parts = {}, {}, []
    tag = lambda e: e.tag.split('}')[-1] if isinstance(e.tag, str) else 'script'
    decl = lambda s: {k.strip(): v.strip() for k, v in (r.split(':', 1) for r in (s or '').split(';') if ':' in r)}
    for e in root.iter():
        if tag(e) == 'style':
            for names, body in re.findall(r'([^{}]+)\{([^}]*)\}', e.text or ''):
                for n in names.split(','): css.setdefault(n.strip().lstrip('.'), {}).update(decl(body))
        if tag(e).endswith('Gradient'): grads[e.get('id')] = e
    def shape(e):
        g = lambda k: float(re.sub('[a-z%]+$', '', e.get(k) or '0'))
        t = tag(e)
        if t == 'path': return e.get('d')
        if t in ('polygon', 'polyline'): return 'M' + e.get('points') + 'Z'
        if t == 'rect':
            x, y, w, h = g('x'), g('y'), g('width'), g('height'); r = min(g('rx') or g('ry'), w/2, h/2)
            return f'M{x+r} {y}H{x+w-r}A{r} {r} 0 0 1 {x+w} {y+r}V{y+h-r}A{r} {r} 0 0 1 {x+w-r} {y+h}H{x+r}A{r} {r} 0 0 1 {x} {y+h-r}V{y+r}A{r} {r} 0 0 1 {x+r} {y}Z' if r else f'M{x} {y}H{x+w}V{y+h}H{x}Z'
        if t in ('circle', 'ellipse'):
            rx, ry = g('r') or g('rx'), g('r') or g('ry'); x, y = g('cx'), g('cy')
            return f'M{x-rx} {y}A{rx} {ry} 0 0 1 {x+rx} {y}A{rx} {ry} 0 0 1 {x-rx} {y}Z'
    def gradient(ref, m):
        e = grads[ref]; src = e
        while not len(src): src = grads[next(v for k, v in src.attrib.items() if k.endswith('href'))[1:]]
        stops = []
        for s in src:
            st = {**s.attrib, **decl(s.get('style'))}; o = st.get('offset', '0')
            stops.append((float(o[:-1])/100 if o.endswith('%') else float(o), colour(st.get('stop-color', '#000')), float(st.get('stop-opacity', 1))))
        if tag(e) != 'linearGradient' or e.get('gradientUnits') != 'userSpaceOnUse': raise ValueError('unsupported gradient')
        m = mul(m, matrix(e.get('gradientTransform')))
        return at(m, float(e.get('x1')), float(e.get('y1'))), at(m, float(e.get('x2')), float(e.get('y2'))), stops
    def colour(c):
        c = NAMED.get(c.strip().lower(), c.strip().lower())
        if c.startswith('rgb'): c = '#%02x%02x%02x' % tuple(round(float(n)*(2.55 if '%' in c else 1)) for n in NUM.findall(c)[:3])
        if len(c) == 4: c = '#' + ''.join(k*2 for k in c[1:])
        return c
    def walk(e, m, st):
        if tag(e) in SKIP: return
        st = {**st, **{k: e.get(k) for k in ('fill', 'fill-rule', 'display', 'opacity', 'stroke') if e.get(k)}}
        for c in (e.get('class') or '').split(): st.update(css.get(c, {}))
        st.update(decl(e.get('style')))
        if st.get('display') == 'none': return
        m = mul(m, matrix(e.get('transform'))); d = shape(e)
        if d and st.get('fill') != 'none':
            f = st.get('fill') or '#000'; subs = path(d, m)
            fill = gradient(re.search(r'#([^)"\']+)', f).group(1), m) if f.startswith('url') else colour(f)
            parts.append(dict(fill=fill, even=st.get('fill-rule') == 'evenodd', subs=subs, box=bounds(subs)))
        elif d and st.get('stroke', 'none') != 'none': print('stroke only, skipped:', file)
        for k in e: walk(k, m, st)
    walk(root, (1, 0, 0, 1, 0, 0), {})
    return parts
