// cindynhi.com: paints the scenes on the canvas, pans between them as you scroll, and runs the pop-ups, cows and music.
(() => {
  const cv = document.getElementById('scene');
  const screen = cv.getContext('2d');
  let ctx = screen;   // where the painting functions draw: the screen, or now and then a canvas off to one side
  const hit = document.createElement('canvas').getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- helpers ----------
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  let R = rng(7);
  const rand = (a, b) => a + (b - a) * R();
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const jit = (c, j) => [c[0] + rand(-j, j), c[1] + rand(-j, j), c[2] + rand(-j, j)];
  const pick = arr => arr[(R() * arr.length) | 0];
  function noise1(seed) {
    const r = rng(seed), v = [];
    for (let i = 0; i < 512; i++) v.push(r() * 2 - 1);
    return x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return lerp(v[i & 511], v[(i + 1) & 511], s); };
  }
  const nA = noise1(11), nB = noise1(23);
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

  // ---------- palette: Monet-style broken colour ----------
  const P = {
    skyTop: hex('#e2ebef'), skyLow: hex('#f8f6ee'),
    skyDabs: ['#dbe7ee', '#f6f1e2', '#f2e6e1', '#e5e4ef', '#fbfaf4', '#e3eee9'].map(hex),
    seaHaze: hex('#c9dcdc'), seaMid: hex('#8bbab5'), seaDeep: hex('#4f8a8b'),
    seaDabs: ['#7fb3ad', '#9cc7c0', '#5f9a98', '#b5d6d0', '#5b85a0', '#6fa7a0', '#e7f1ec'].map(hex),
    grass: ['#7c8a4c', '#93a052', '#a9ad5e', '#6c7d48', '#b8b46e', '#5f7346', '#8fa067', '#c2b672', '#7d9470', '#6f8656'].map(hex),
    grassLight: ['#cfcb7e', '#d9d08a', '#bcc27a'].map(hex),
    grassCool: ['#6d7f6a', '#7d8293', '#68796f'].map(hex),
    haze: hex('#c0c9b2'),
    scrub: ['#55653a', '#4c5b34', '#64733f', '#4f6247'].map(hex),
    chalkLit: ['#fbf9f2', '#f5f3ea', '#fdf6e3', '#eef0ec'].map(hex),
    chalkShade: ['#cbd3e0', '#b7c1d4', '#d6dbe6', '#c2c6d8', '#aebbc9'].map(hex),
      };

  let W, H, DPR, S, G;
  let skyC, cloudC, seaC, sceneC, slopeC, A, aboutC, L, lakeC, LF, seamC, maskC, F, fieldC;
  let cam = 0;   // 0 = the clifftop; then each screen of scroll pans one painting further left: 1 the meadow, 2 the lake, 3 the clouds
  let buckets = [], aboutBuckets = [], lakeBuckets = [], fieldBuckets = [], glints = [], surf = [], waveRows = [], gulls = [], streaks = [], mists = [];

  // Where each painting sits for a camera position: every one is a screen to the left of the
  // last, except that the lake overlaps the meadow's left edge a little, so a sliver of water
  // shows beside the cows; the overlap closes up as the lake pans in.
  function lanes(c, w = W) {
    // partway across, the lake and the meadow overlap by a good part of the screen so one can dissolve into the other
    // (it peaks early and dies away as the lake settles, so the lake never pulls clear of the screen's left edge)
    const peek = Math.max(w * 0.12, 56), u = clamp(c - 1, 0, 1), bump = 6.75 * u * (1 - u) * (1 - u);
    const lx = (c - 2) * w + peek * clamp(2 - c, 0, 1) + w * 0.38 * bump;
    return { hx: c * w, mx: (c - 1) * w, lx, bx: lx - w, blend: clamp(bump * 3, 0, 1) };
  }
  function makeCanvas() {
    const c = document.createElement('canvas');
    c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
    const x = c.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0); x.lineCap = 'round';
    return [c, x];
  }

  // A painted dab: a short, slightly bent brush stroke.
  function dab(c, x, y, col, a, len, w, ang, bend = 0) {
    c.strokeStyle = rgba(col, a); c.lineWidth = w;
    const dx = Math.cos(ang) * len / 2, dy = Math.sin(ang) * len / 2;
    c.beginPath(); c.moveTo(x - dx, y - dy);
    c.quadraticCurveTo(x - dy * bend, y + dx * bend, x + dx, y + dy);
    c.stroke();
  }
  function paint(c, path, n, box, fn) {
    for (let i = 0; i < n; i++) {
      const x = rand(box[0], box[2]), y = rand(box[1], box[3]);
      if (path && !hit.isPointInPath(path, x, y)) continue;
      const s = fn(x, y); if (!s) continue;
      dab(c, x, y, s.col, s.a, s.len, s.w, s.ang, s.bend || 0);
    }
  }

  // ---------- geometry ----------
  // Like the photo: the down climbs to a high headland on the left, its cliff edge steps
  // down toward the sea in a run of chalk bluffs, the lighthouse stands on its own low
  // shelf of chalk at the bottom, and the ground you stand on rises again in front.
  // Each bluff is a triangle of chalk: a turf-capped top (a→b), a steep side dropping to
  // the sea (b→c), and below it, from a back to c, the green slope that hides its base.
  const BLUFFS = [
    [[0.400, 0.306], [0.445, 0.318], [0.452, 0.352]],
    [[0.462, 0.356], [0.528, 0.378], [0.538, 0.445]],
    [[0.545, 0.448], [0.596, 0.458], [0.606, 0.538]],
  ];
  function buildGeo() {
    const g = {};
    g.hz = H * 0.40;
    const J = [W * 0.36, H * 0.302];
    g.ridge = x => H * (0.312 - 0.010 * Math.pow(clamp(x / J[0], 0, 1), 1.5)) + nA(x * 0.015) * H * 0.004;
    g.depth = y => clamp((y - H * 0.30) / (H * 0.70), 0, 1);
    const P2 = q => [q[0] * W, q[1] * H];
    // a slightly ragged line between two points, bowed sideways by `bow`
    const line = (a, b, n, rough, bow, seed) => {
      const out = [], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      for (let i = 0; i <= n; i++) {
        const u = i / n, k = Math.sin(Math.PI * u) * bow * len + (i && i < n ? nB(u * 9 + seed) * rough : 0);
        out.push([a[0] + dx * u + nx * k, a[1] + dy * u + ny * k]);
      }
      return out;
    };
    g.bluffs = []; g.edge = []; g.t = []; g.tops = [];
    const chalk = new Path2D();
    BLUFFS.forEach((bf, i) => {
      const [a, b, c] = bf.map(P2);
      const top = line(a, b, 24, H * 0.002, 0, i * 7 + 1), side = line(b, c, 24, W * 0.0025, 0, i * 7 + 3);
      const slope = line(a, c, 40, H * 0.003, 0.1, i * 7 + 5);   // bows down and left, into the grass
      const path = new Path2D(); path.moveTo(a[0], a[1]);
      for (const p of top) path.lineTo(p[0], p[1]);
      for (const p of side) path.lineTo(p[0], p[1]);
      for (let k = slope.length - 1; k >= 0; k--) path.lineTo(slope[k][0], slope[k][1]);
      path.closePath(); chalk.addPath(path);
      g.bluffs.push({ a, b, c, top, side, slope, path, i });
      for (const p of slope) { g.edge.push(p); g.t.push((i + p[0] / W) / BLUFFS.length); }
      for (const p of top) g.tops.push([p[0], p[1], i]);
    });
    g.chalk = chalk;

    // the crest of the near rise: low on the left, climbing to the right, bushy where it meets the sea
    g.crest = x => {
      const u = clamp(x / (W * 0.66), 0, 1), sm = u * u * (3 - 2 * u);
      const base = x < W * 0.66 ? lerp(0.70, 0.568, sm) : 0.568 + 0.018 * (x - W * 0.66) / (W * 0.34);
      return H * base + nA(x * 0.03 / S + 4) * H * 0.006 * clamp((x / W - 0.55) * 5, 0, 1);
    };
    const xe = g.edge[g.edge.length - 1][0];
    const land = new Path2D(); land.moveTo(-30, g.ridge(-30));
    for (let x = -30; x < J[0]; x += 6) land.lineTo(x, g.ridge(x));
    for (const p of g.edge) land.lineTo(p[0], p[1]);
    for (let x = xe; x <= W + 30; x += 4) land.lineTo(x, g.crest(x));
    land.lineTo(W + 30, H + 40); land.lineTo(-30, H + 40); land.closePath();
    g.land = land;
    const near = new Path2D(); near.moveTo(-30, g.crest(-30));
    for (let x = -30; x <= W + 30; x += 4) near.lineTo(x, g.crest(x));
    near.lineTo(W + 30, H + 40); near.lineTo(-30, H + 40); near.closePath();
    g.near = near;

    // the low shelf of chalk at the bottom that the lighthouse stands on (wider on a tall phone screen)
    g.wide = W < H ? 1.6 : 1;
    g.shelfPts = [[0.604, 0.548], [0.611, 0.530], [0.627, 0.5225], [0.664, 0.5255], [0.688, 0.537], [0.703, 0.551], [0.713, 0.59], [0.598, 0.59]].map(([u, v]) => P2([0.604 + (u - 0.604) * g.wide, v]));
    const shelf = new Path2D(); shelf.moveTo(...g.shelfPts[0]);
    for (const p of g.shelfPts) shelf.lineTo(p[0], p[1]);
    shelf.closePath(); g.shelf = shelf;
    g.lh = { h: Math.min(H * 0.062, W * 0.12), x: W * (0.604 + 0.041 * g.wide), base: H * 0.5243 };

    // where the sea meets chalk: the feet of the two nearer bluffs, then round the shelf
    g.shore = [];
    for (const bf of g.bluffs.slice(1)) {
      const sc = bf.i === 2 ? 1.6 : 1, w = H * 0.006 * sc;
      for (let k = 30; k <= 40; k++) g.shore.push({ x: bf.slope[k][0], y: bf.slope[k][1], w, s: sc, start: k === 30 });
      for (let k = 1; k <= 3; k++) g.shore.push({ x: bf.c[0] + k * w * 0.8, y: bf.c[1] + k * w * 0.1, w, s: sc });
    }
    for (let i = 0; i <= 8; i++) {
      const a = g.shelfPts[4], b = g.shelfPts[5], c2 = g.shelfPts[6], u = i / 8;
      const p = u < 0.5 ? [lerp(a[0], b[0], u * 2), lerp(a[1], b[1], u * 2)] : [lerp(b[0], c2[0], (u - 0.5) * 0.6), lerp(b[1], c2[1], (u - 0.5) * 0.6)];
      g.shore.push({ x: p[0] + 1, y: p[1] + H * 0.004, w: H * 0.009, s: 1.7, start: i === 0 });
    }
    return g;
  }

  // ---------- static layers ----------
  function paintSky() {
    const [c, x] = makeCanvas(); const g = G;
    const gr = x.createLinearGradient(0, 0, 0, g.hz);
    gr.addColorStop(0, rgba(P.skyTop, 1)); gr.addColorStop(1, rgba(P.skyLow, 1));
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    paint(x, null, W * H * 0.008, [-40, -20, W + 40, g.hz + H * 0.05], (px, py) => {
      const f = clamp(py / g.hz, 0, 1);
      const base = mix(P.skyTop, P.skyLow, f);
      return { col: jit(mix(base, pick(P.skyDabs), 0.6), 4), a: rand(0.2, 0.45), len: rand(14, 44) * S, w: rand(6, 15) * S, ang: rand(-0.5, 0.5), bend: rand(-0.4, 0.4) };
    });
    return c;
  }

  function paintClouds() {
    const [c, x] = makeCanvas();
    const light = hex('#fdfcf7'), shade = hex('#d9dbe8');
    for (let k = 0; k < 8; k++) {
      const cx = R() * W, cy = H * rand(0.05, 0.27), rx = rand(80, 210) * S, ry = rx * rand(0.22, 0.38);
      for (let i = 0; i < 150; i++) {
        const a = R() * Math.PI * 2, r = Math.sqrt(R());
        const dx = Math.cos(a) * r * rx, dy = Math.sin(a) * r * ry;
        const col = dy > ry * 0.15 ? shade : light;
        for (const off of [-W, 0, W]) dab(x, cx + dx + off, cy + dy, jit(col, 4), rand(0.12, 0.3), rand(12, 34) * S, rand(6, 14) * S, rand(-0.6, 0.6), 0.4);
      }
    }
    return c;
  }

  function paintLighthouse(x, lh) {
    const { x: cx, base, h } = lh;
    const bw = h * 0.27, tw = h * 0.19, towerTop = base - h * 0.74;
    // its shadow falls across the turf of the shelf
    x.fillStyle = 'rgba(52,66,40,0.3)';
    x.beginPath(); x.ellipse(cx + bw * 0.9, base + h * 0.01, bw * 1.3, h * 0.03, -0.08, 0, Math.PI * 2); x.fill();
    for (let i = 0; i < 20; i++) dab(x, cx + rand(-bw * 0.9, bw * 0.9), base + rand(-h * 0.01, h * 0.02), jit(hex('#5d6e3c'), 8), rand(0.4, 0.7), rand(2, 6) * S, rand(1.5, 3) * S, rand(-0.3, 0.3));
    const tower = new Path2D();
    tower.moveTo(cx - bw / 2, base); tower.lineTo(cx - tw / 2, towerTop); tower.lineTo(cx + tw / 2, towerTop); tower.lineTo(cx + bw / 2, base); tower.closePath();
    x.save(); x.clip(tower);
    const y = f => base - (base - towerTop) * f;
    x.fillStyle = '#f3f0e8'; x.fillRect(cx - bw, towerTop, bw * 2, base - towerTop);
    x.fillStyle = '#c03b31'; x.fillRect(cx - bw, y(0.64), bw * 2, y(0.30) - y(0.64));
    for (let i = 0; i < 70; i++) {
      const py = rand(towerTop, base), f = (base - py) / (base - towerTop);
      const red = f > 0.30 && f < 0.64;
      dab(x, cx + rand(-bw / 2, bw / 2), py, jit(hex(red ? '#d0493c' : '#fbf8f0'), 8), 0.35, rand(2, 6) * S, rand(1, 2) * S, Math.PI / 2 + rand(-0.2, 0.2));
    }
    const sh = x.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0);
    sh.addColorStop(0, 'rgba(255,250,235,0.2)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(70,80,110,0.35)');
    x.fillStyle = sh; x.fillRect(cx - bw, towerTop, bw * 2, base - towerTop);
    x.restore();
    const gw = tw * 1.45, gh = h * 0.035;
    x.fillStyle = '#2f3533'; x.fillRect(cx - gw / 2, towerTop - gh, gw, gh);
    const lw = tw * 0.82, lhgt = h * 0.11, ly = towerTop - gh - lhgt;
    x.fillStyle = '#a63229'; x.fillRect(cx - lw / 2, ly, lw, lhgt);
    x.fillStyle = 'rgba(220,228,226,0.9)'; x.fillRect(cx - lw * 0.32, ly + lhgt * 0.15, lw * 0.64, lhgt * 0.6);
    x.fillStyle = '#b8382f'; x.beginPath(); x.ellipse(cx, ly, lw * 0.62, h * 0.07, 0, Math.PI, 0); x.fill();
    lh.lantern = [cx, ly + lhgt * 0.45];
  }

  function paintSea() {
    const [c, x] = makeCanvas(); const g = G;
    const sg = x.createLinearGradient(0, g.hz, 0, H);
    sg.addColorStop(0, '#c9dad9'); sg.addColorStop(0.06, '#a4c5c1'); sg.addColorStop(0.45, '#6ea3a1'); sg.addColorStop(1, '#3f7a7e');
    x.fillStyle = sg; x.fillRect(0, g.hz, W, H - g.hz);
    // long, flat strokes: the sea's surface lies flat, so its marks do too
    paint(x, null, W * H * 0.004, [0, g.hz, W, H], (px, py) => {
      const d = (py - g.hz) / (H - g.hz);
      return { col: jit(mix(P.seaHaze, pick(P.seaDabs), clamp(d * 3, 0, 1)), 4), a: rand(0.1, 0.22), len: lerp(12, 90, d) * S * rand(0.6, 1.3), w: lerp(1, 5, d) * S, ang: rand(-0.03, 0.03) };
    });
    // turquoise shallows over the chalk seabed along the foot of the cliffs
    for (const sp of g.shore) {
      for (let j = 0; j < 6; j++) {
        const u = rand(0.6, 3);
        dab(x, sp.x + sp.w * u, sp.y + sp.w * u * 0.22 + rand(-2, 2) * sp.s, jit(hex('#8fcdc0'), 6), rand(0.12, 0.28) * (3.2 - u) / 2.4, rand(10, 30) * S * sp.s, rand(3, 7) * S * sp.s, rand(-0.06, 0.06));
      }
    }
    for (let i = 0; i < W * 0.3; i++) dab(x, rand(0, W), g.hz + rand(-H * 0.006, H * 0.008), jit(hex('#e3ece9'), 4), rand(0.15, 0.3), rand(20, 70) * S, rand(1.5, 4) * S, rand(-0.02, 0.02));
    return c;
  }

  function paintScene() {
    const [c, x] = makeCanvas(); const g = G;
    const N = g.edge.length - 1;

    // chalk faces, painted as vertical columns so their flutes and gullies run straight down
    // like real chalk. Each face is lit where it fronts you and turns cool and blue where it
    // wraps round toward the sea; a band of shadow sits under the turf cap, and its foot
    // darkens into the shadow of the slope in front.
    const lit = hex('#fbf9f2'), warm = hex('#fff4dc'), shade = hex('#aeb8c8'), deep = hex('#8a95a6'), green = hex('#7d8a6e');
    for (const bf of g.bluffs) {
      const { a, b, c } = bf, colW = Math.max(1.5, 1.6 * S), stepY = 1;
      const x0 = Math.min(a[0], c[0]) - 4, x1 = Math.max(b[0], c[0]) + 6, yTop = Math.min(a[1], b[1]) - 6;
      for (let cx = x0; cx <= x1; cx += colW) {
        const flute = nB(cx * 0.12 / S + bf.i * 5) * 0.6 + nB(cx * 0.37 / S + 9) * 0.4;
        let y = yTop;
        while (y < c[1] + 6 && !hit.isPointInPath(bf.path, cx + colW / 2, y)) y += stepY;
        if (y >= c[1] + 6) continue;
        const y0 = y;
        while (y < c[1] + 6 && hit.isPointInPath(bf.path, cx + colW / 2, y)) y += stepY;
        const y1 = y;
        const u = clamp((cx - a[0]) / (b[0] - a[0]), 0, 1.2);
        // round the corner the face turns away: the last fifth fades into cool shadow
        const s = clamp(0.06 + 0.85 * Math.pow(clamp((u - 0.68) / 0.36, 0, 1), 1.3) + 0.12 * (1 - clamp(u * 4, 0, 1)) - flute * 0.28, 0, 1);
        const top = mix(mix(lit, warm, 0.3 * (1 - s)), shade, s);
        const bottom = mix(mix(top, deep, 0.45), green, 0.35);
        const gr = x.createLinearGradient(0, y0, 0, y1);
        const lip = Math.min(0.35, 5 * S / Math.max(1, y1 - y0));
        gr.addColorStop(0, rgba(mix(top, deep, 0.7), 1));
        gr.addColorStop(lip, rgba(top, 1));
        gr.addColorStop(0.6, rgba(mix(top, bottom, 0.35), 1));
        gr.addColorStop(1, rgba(bottom, 1));
        x.fillStyle = gr; x.fillRect(cx, y0 - 1, colW + 0.6, y1 - y0 + 1.5);
      }
      // brush texture: short vertical strokes and dark cracks, all running straight down
      const area = (x1 - x0) * (c[1] - yTop);
      for (let i = 0; i < area * 0.05; i++) {
        const px = rand(x0, x1), py = rand(yTop, c[1]);
        if (!hit.isPointInPath(bf.path, px, py)) continue;
        const u = clamp((px - a[0]) / (b[0] - a[0]), 0, 1.2), sh = clamp((u - 0.68) / 0.36, 0, 1);
        const base = mix(lit, shade, sh * 0.8);
        const r = R(), d = g.depth(py);
        const col = r < 0.55 ? mix(base, lit, 0.6) : r < 0.92 ? mix(base, deep, 0.45) : mix(deep, hex('#5f6873'), 0.5);
        dab(x, px, py, jit(col, 3), r < 0.92 ? rand(0.2, 0.4) : 0.5, rand(4, 16) * S * (0.5 + d), rand(1, 2.4) * S * (0.5 + d), Math.PI / 2 + rand(-0.05, 0.05));
      }
      // a crisp shadow line down the turn of the corner
      for (let i = 0; i < 40; i++) {
        const f = R(), p = bf.side[Math.min(24, (f * 25) | 0)];
        dab(x, p[0] - rand(1, 4) * S, p[1], jit(deep, 4), 0.25, rand(4, 10) * S, rand(1, 2.5) * S, Math.PI / 2 + rand(-0.05, 0.05));
      }
    }
    // the turf cap on each bluff, curling over the chalk
    for (const [px, py, i] of g.tops) {
      const sc = 0.6 + i * 0.35;
      for (let j = 0; j < 4; j++) dab(x, px + rand(-2, 2) * S, py + rand(-0.5, 2) * S * sc, jit(pick(R() < 0.6 ? P.scrub : P.grass), 6), 0.75, rand(3, 7) * S * sc, rand(1.5, 3) * S * sc, rand(-0.4, 0.4), 0.3);
    }
    // foam-dark wet chalk where the sea meets it
    for (const sp of g.shore) dab(x, sp.x, sp.y - 1.5 * sp.s, jit(hex('#8b9590'), 6), 0.4, rand(4, 9) * S * sp.s, rand(2, 3) * S * sp.s, rand(-0.3, 0.3));

    // the shelf: a low block of chalk with a cap of turf, lit on its front, shaded on its seaward side
    {
      const sp = g.shelfPts, top = sp[2][1], bot = sp[6][1];
      x.save(); x.clip(g.shelf);
      const sg = x.createLinearGradient(0, top, 0, bot);
      sg.addColorStop(0, '#e9e8e0'); sg.addColorStop(0.5, '#d3d6d6'); sg.addColorStop(1, '#8f9a92');
      x.fillStyle = sg; x.fillRect(sp[7][0] - 4, top - 4, sp[6][0] - sp[7][0] + 8, bot - top + 8);
      const side = x.createLinearGradient(sp[3][0], 0, sp[6][0], 0);
      side.addColorStop(0, 'rgba(120,134,150,0)'); side.addColorStop(1, 'rgba(120,134,150,0.55)');
      x.fillStyle = side; x.fillRect(sp[3][0], top - 4, sp[6][0] - sp[3][0] + 4, bot - top + 8);
      for (let i = 0; i < 260; i++) {
        const px = rand(sp[7][0], sp[6][0]), py = rand(top, bot);
        const r = R();
        dab(x, px, py, jit(hex(r < 0.55 ? '#f6f4ec' : r < 0.9 ? '#aab2b8' : '#6f7a76'), 4), rand(0.2, 0.45), rand(2, 7) * S, rand(1, 2.2) * S, Math.PI / 2 + rand(-0.1, 0.1));
      }
      // the turf cap, its edge curling over
      for (let i = 0; i < 160; i++) {
        const u = R(), a = sp[1 + Math.min(3, (u * 4) | 0)], b = sp[2 + Math.min(3, (u * 4) | 0)], f = (u * 4) % 1;
        const px = lerp(a[0], b[0], f), py = lerp(a[1], b[1], f) + rand(-0.5, 3.5) * S;
        dab(x, px, py, jit(pick(R() < 0.6 ? P.scrub : P.grass), 6), rand(0.55, 0.85), rand(3, 7) * S, rand(1.5, 3) * S, rand(-0.5, 0.5), 0.3);
      }
      x.restore();
      // tumbled chalk and weedy rocks at its seaward foot
      for (let i = 0; i < 26; i++) {
        const px = rand(sp[4][0], sp[6][0] + W * 0.012), py = lerp(sp[4][1], sp[6][1], rand(0.5, 1)) + rand(0, H * 0.012);
        dab(x, px, py, jit(hex(R() < 0.5 ? '#c9cdcc' : '#56604e'), 8), 0.75, rand(2, 5) * S, rand(2, 4) * S, rand(0, 3), 0.3);
      }
    }
    paintLighthouse(x, g.lh);

    // the down: one continuous clifftop, hazy far away, rich near you
    const lg = x.createLinearGradient(0, H * 0.30, 0, H);
    lg.addColorStop(0, '#b3b98f'); lg.addColorStop(0.35, '#93a05e'); lg.addColorStop(1, '#5f6f3d');
    x.fillStyle = lg; x.fill(g.land);
    paint(x, g.land, W * H * 0.03, [-30, H * 0.29, W + 30, H + 20], (px, py) => {
      const d = g.depth(py);
      let col = pick(P.grass);
      const r = R();
      if (r < 0.12) col = pick(P.grassLight); else if (r < 0.2) col = pick(P.grassCool);
      if (nA(px * 0.006 + py * 0.02) > 0.35) col = mix(col, hex('#56683a'), 0.35);
      const big = lerp(3, 26, Math.pow(d, 1.2));
      return { col: jit(mix(col, P.haze, Math.pow(1 - d, 2) * 0.6), 6), a: rand(0.35, 0.7), len: big * S * rand(0.6, 1.3), w: big * 0.35 * S * rand(0.7, 1.3) + 1, ang: d > 0.35 && R() < 0.55 ? -Math.PI / 2 + rand(-0.6, 0.6) : rand(-0.4, 0.4), bend: rand(-0.4, 0.4) };
    });
    // scrub and gorse along the top of each green slope, thickening toward you
    for (let i = 0; i < 700; i++) {
      const k = (R() * g.edge.length) | 0, p = g.edge[k], t = 0.4 + g.t[k];
      const px = p[0] - rand(0, W * 0.02) * t, py = p[1] + Math.pow(R(), 2) * H * 0.02 * t;
      if (!hit.isPointInPath(g.land, px, py)) continue;
      dab(x, px, py, jit(mix(pick(P.scrub), pick(P.grass), 0.4), 6), rand(0.3, 0.6), rand(3, 7) * S * t, rand(2, 5) * S * t, rand(0, 3), 0.4);
    }

    // the near rise: the down falls away into a dip, then climbs again toward you.
    // A soft shadow lies in the hollow behind the crest; the crest itself catches the light.
    for (let x0 = -30; x0 <= W + 30; x0 += 3 * S) {
      const cy = g.crest(x0), str = clamp((x0 / W - 0.05) * 2.2, 0, 1);
      if (str <= 0 || !hit.isPointInPath(g.land, x0, cy - 2)) continue;
      const dep = g.depth(cy), band = lerp(H * 0.02, H * 0.06, dep);
      for (let j = 0; j < 3; j++) {
        const u = Math.pow(R(), 1.6);
        dab(x, x0 + rand(-4, 4) * S, cy - u * band, jit(hex('#4a5a30'), 6), 0.22 * str * (1 - u), rand(10, 30) * S, rand(4, 10) * S, rand(-0.2, 0.2), 0.2);
      }
      for (let j = 0; j < 2; j++) dab(x, x0 + rand(-4, 4) * S, cy + rand(0, H * 0.012), jit(pick(P.grassLight), 6), 0.3 * str, rand(8, 20) * S, rand(3, 6) * S, rand(-0.15, 0.15), 0.2);
    }
    paint(x, g.near, W * H * 0.004, [-30, H * 0.55, W + 30, H * 0.75], (px, py) => {
      const cy = g.crest(px);
      if (py - cy > H * 0.08) return null;
      return { col: jit(pick(P.grassLight), 6), a: rand(0.15, 0.35) * (1 - (py - cy) / (H * 0.08)) * clamp((px / W - 0.05) * 2.2, 0, 1), len: rand(10, 26) * S, w: rand(3, 7) * S, ang: rand(-0.3, 0.3), bend: rand(-0.3, 0.3) };
    });
    // gorse and bramble along the crest where it meets the sea, like the photo
    for (let i = 0; i < 2600; i++) {
      const px = rand(W * 0.58, W + 20), cy = g.crest(px);
      const f = clamp((px / W - 0.58) * 6, 0, 1);
      const py = cy + rand(-H * 0.004, H * 0.034) * f * f;
      if (!hit.isPointInPath(g.land, px, py + 2)) continue;
      const r = R();
      const col = r < 0.75 ? pick(P.scrub) : r < 0.9 ? hex('#3d4a2a') : hex('#7d8a4a');
      dab(x, px, py, jit(col, 6), rand(0.5, 0.85), rand(4, 11) * S, rand(4, 9) * S, rand(0, 3), 0.5);
    }

    return c;
  }

  // The middle of the down: the clifftop rolls over a soft shoulder and runs down into the
  // dip in front of you. The shading builds slowly and the brush marks lie along the
  // contours, so it reads as a long natural slope, not a wall.
  function paintSlope() {
    const [c, x] = makeCanvas(); const g = G;
    const brk = px => {
      const u = clamp(px / (W * 0.46), 0, 1), sm = u * u * (3 - 2 * u);
      const y = px < W * 0.46 ? 0.385 - 0.03 * sm : 0.355 + 0.9 * (px / W - 0.46);
      return H * y + nA(px * 0.006 / S + 2) * H * 0.01;
    };
    x.save(); x.clip(g.land);
    const step = 3;
    for (let px = -10; px < W + 10; px += step) {
      const b = brk(px), cr = g.crest(px);
      if (cr - b < H * 0.02) continue;
      const gr = x.createLinearGradient(0, b, 0, cr);
      gr.addColorStop(0, 'rgba(52,68,36,0)');
      gr.addColorStop(0.5, 'rgba(52,68,36,0.06)');
      gr.addColorStop(0.85, 'rgba(46,62,34,0.15)');
      gr.addColorStop(1, 'rgba(46,62,34,0.18)');
      x.fillStyle = gr; x.fillRect(px, b, step + 0.5, cr - b);
    }
    // marks lying along the slope's contours, tilted like the crest in front
    for (let i = 0; i < W * H * 0.004; i++) {
      const px = rand(-10, W + 10), b = brk(px), cr = g.crest(px);
      if (cr - b < H * 0.02) continue;
      const f = Math.pow(R(), 0.8), py = lerp(b, cr, f), d = g.depth(py);
      const light = R() < 0.35;
      dab(x, px, py, jit(hex(light ? '#d4d8a4' : '#4a5c32'), 6), light ? 0.1 * (1 - f) : 0.05 + 0.1 * f, lerp(14, 50, d) * S, lerp(2, 6, d) * S, -0.12 + rand(-0.12, 0.12), rand(-0.15, 0.15));
    }
    x.restore();
    // leave the near rise in front untouched
    x.save(); x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000';
    x.translate(0, H * 0.004); x.fill(g.near);
    x.translate(0, -H * 0.004);
    const fade = x.createLinearGradient(0, 0, W * 0.18, 0);
    fade.addColorStop(0, '#000'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = fade; x.fillRect(0, 0, W * 0.18, H);
    x.restore();
    return c;
  }

  // ---------- the meadow, one screen to the left ----------
  // From the second photo: a misty, scrub-crowned hill above a flat meadow, an old
  // five-bar gate and a line of fence posts. On its right it climbs up to meet the
  // clifftop, so panning between the two paintings feels like one walk.
  function buildAbout() {
    const a = {}, g = G;
    const seam = x => G.ridge(x - W);   // the clifftop's own ridge, carried across the join
    a.sky = x => {
      if (x >= W) return seam(x);
      const u = clamp((x - W * 0.42) / (W * 0.58), 0, 1), sm = u * u * (3 - 2 * u);
      const hill = H * (0.495 + 0.012 * Math.sin(x / W * 5)) + nA(x * 0.01 / S + 40) * H * 0.006;
      return lerp(hill, seam(x), sm);
    };
    a.hedge = x => H * (0.588 + 0.006 * Math.sin(x / W * 7 + 1)) + nB(x * 0.02 / S + 7) * H * 0.004;
    const land = new Path2D(); land.moveTo(-30, a.sky(-30));
    for (let x = -30; x <= W + 30; x += 4) land.lineTo(x, a.sky(x));
    land.lineTo(W + 30, H + 40); land.lineTo(-30, H + 40); land.closePath();
    a.land = land;
    const far = new Path2D(); far.moveTo(-30, H);
    for (let x = -30; x <= W * 0.6; x += 6) far.lineTo(x, H * (0.474 + 0.01 * Math.sin(x / W * 9 + 2)) + nA(x * 0.008 + 90) * H * 0.006);
    far.lineTo(W * 0.6, H); far.closePath();
    a.far = far;
    a.gate = { x0: W * 0.2, x1: W * 0.37, base: H * 0.7, h: H * 0.075 };
    a.posts = [];
    for (let x = W * 0.44; x < W * 0.93; x += Math.max(W * rand(0.038, 0.05), 34 * S)) a.posts.push({ x: x + rand(-4, 4) * S, base: H * lerp(0.697, 0.672, (x / W - 0.44) / 0.5) + rand(-2, 2) * S, h: H * rand(0.05, 0.064), lean: rand(-0.06, 0.06) });
    // a mixed herd standing about in the long grass, like Cindy's photo: dark brown, black,
    // chestnut, blonde, cream, dun, and a couple of patched ones. Two wander slowly about.
    // four cows, each one plain colour, spread out behind the fence
    const herd = [[0.3, 0.606, 1, 'brown'], [0.5, 0.632, -1, 'blonde', 1], [0.67, 0.6, 1, 'black'], [0.84, 0.585, -1, 'chestnut']];
    a.cows = herd.map(([fx, fy, dir, coat0, walk], i) => {
      const looker = 0, lying = 0, cc = COATS[coat0];
      const y = H * fy, d = g.depth(y), L = lerp(24, 86, d) * S * 1.1;
      // the red coat: over the back and down the sides, with a ragged lower edge
      const coat = [[-0.62, -0.95], [0.5, -0.95]];
      for (let u = 0.5; u >= -0.62; u -= 0.08) coat.push([u, -0.5 + rand(-0.07, 0.06) + (u < -0.3 ? 0.04 : 0)]);
      // and a ragged white break across the middle of the back
      const bu = rand(0.12, 0.24), gap = Array.from({ length: 14 }, (_, k) => { const a = k / 14 * Math.PI * 2, r = rand(0.55, 1.3); return [bu + Math.cos(a) * 0.06 * r, -0.66 + Math.sin(a) * 0.15 * r]; });
      return { x: W * fx, y, d, L, dir, ph: R() * 20, looker: !!looker, lying: !!lying, walk: !!walk, coat, gap, bu, cc,
        dabs: Array.from({ length: 90 }, () => [rand(-0.55, 0.55), rand(-0.84, -0.34), rand(-0.6, 0.6), R()]),
        tufts: Array.from({ length: 22 }, () => ({ u: rand(-0.6, 0.9), h: rand(0.06, 0.2), lean: rand(-0.4, 0.4), col: pick(P.grass), ph: R() * 6 })) };
    }).sort((p, q) => p.y - q.y);
    return a;
  }

  // grass blades growing up in front of something standing in the meadow
  function drawTufts(tufts, x, y, size, t) {
    ctx.lineCap = 'round';
    for (const b of tufts) {
      const bx = x + b.u * size, sw = reduce ? 0 : Math.sin(t * 1.4 + b.ph) * 0.12;
      ctx.strokeStyle = rgba(b.col, 0.9); ctx.lineWidth = Math.max(1, size * 0.012);
      ctx.beginPath(); ctx.moveTo(bx, y + size * 0.02);
      ctx.quadraticCurveTo(bx + (b.lean + sw) * size * 0.05, y - b.h * size * 0.5, bx + (b.lean + sw * 1.5) * size * 0.1, y - b.h * size); ctx.stroke();
    }
  }
  // a closed shape drawn smoothly through a list of points
  function smoothPath(pts) {
    const p = new Path2D(), n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]); p.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) { const m2 = mid(pts[i], pts[(i + 1) % n]); p.quadraticCurveTo(pts[i][0], pts[i][1], m2[0], m2[1]); }
    p.closePath(); return p;
  }
  // A cow's outline, side on and facing right, one body-length wide, standing on y = 0:
  // the back with its hip bones and withers, a deep chest, legs with knees and hocks, and the
  // neck and head either down in the grass or lifted.
  const COW = {
    body: [[-0.5, -0.74], [-0.42, -0.79], [-0.3, -0.8], [-0.12, -0.77], [0.1, -0.78], [0.3, -0.83], [0.44, -0.76], [0.52, -0.6], [0.5, -0.46], [0.42, -0.38],
      [0.2, -0.35], [0, -0.34], [-0.18, -0.38], [-0.3, -0.42], [-0.44, -0.46], [-0.53, -0.56], [-0.53, -0.66]],
    graze: [[0.26, -0.82], [0.42, -0.76], [0.5, -0.64], [0.54, -0.54], [0.57, -0.46], [0.61, -0.37], [0.64, -0.25], [0.66, -0.17], [0.62, -0.13], [0.58, -0.17], [0.55, -0.24], [0.52, -0.32], [0.49, -0.4], [0.45, -0.46]],
    look: [[0.26, -0.82], [0.42, -0.86], [0.54, -0.92], [0.62, -0.98], [0.67, -1], [0.72, -0.95], [0.78, -0.84], [0.82, -0.74], [0.79, -0.68], [0.72, -0.7], [0.66, -0.74], [0.59, -0.68], [0.54, -0.58], [0.48, -0.48]],
    hind: [[-0.36, -0.52], [-0.2, -0.46], [-0.25, -0.3], [-0.325, -0.19], [-0.33, -0.04], [-0.33, 0], [-0.39, 0], [-0.39, -0.04], [-0.405, -0.2], [-0.45, -0.34], [-0.49, -0.5]],
    fore: [[0.29, -0.52], [0.43, -0.52], [0.405, -0.3], [0.39, -0.2], [0.39, -0.04], [0.395, 0], [0.335, 0], [0.34, -0.04], [0.335, -0.2], [0.315, -0.32]],
  };
  const shift = (pts, dx) => pts.map(([px, py]) => [px + dx, py]);
  // coats, from the herd in Cindy's photo: a base colour, an optional patch colour and the nose
  const COATS = {
    black: { base: '#2e2926', nose: '#3c322d' },
    brown: { base: '#563828', nose: '#45362f' },
    chestnut: { base: '#8a4d2c', nose: '#b98a7c' },
    blonde: { base: '#c9a679', nose: '#d4a194' },
    cream: { base: '#eee7d8', nose: '#d9a69a' },
    dun: { base: '#8e8476', nose: '#5d5049' },
    piebald: { base: '#f1ebdf', patch: '#2b2624', nose: '#d9a69a' },
    redwhite: { base: '#f5efe3', patch: '#a5552a', nose: '#d9a69a' },
  };
  for (const c of Object.values(COATS)) {
    const b = hex(c.base), dk = [30, 22, 18], lt = [255, 250, 240];
    c.hi = mix(b, lt, 0.22); c.mid = b; c.lo = mix(b, dk, 0.3);
    c.leg = mix(b, dk, 0.12); c.legFar = mix(b, dk, 0.32);
    c.tail = mix(c.patch ? hex(c.patch) : b, dk, 0.2); c.tip = mix(b, dk, 0.55);
    c.ear = mix(c.patch ? hex(c.patch) : b, dk, 0.1);
    c.light = (b[0] + b[1] + b[2]) / 3 > 150;
  }
  // a brown-and-white cow, painted from life: rust-red patches over white, a white face, short
  // pale horns, a pink nose, shaded round its belly and lit along its back. It grazes, and now
  // and then lifts its head to look round, flicking an ear and swishing its tail.
  function drawCalf(c, t) {
    const { y, L } = c, k = ctx;
    // a walker ambles back and forth, turning round where it slows to a stop
    const wp = t * 0.035 + c.ph, x = c.walk && !reduce ? c.x + Math.sin(wp) * W * 0.035 : c.x;
    const speed = c.walk && !reduce ? Math.abs(Math.cos(wp)) : 0, dir = c.walk && !reduce ? (Math.cos(wp) >= 0 ? 1 : -1) : c.dir;
    const swing = Math.sin(t * 3.2 + c.ph) * 0.2 * Math.min(1, speed * 2.5);
    const haze = Math.pow(1 - c.d, 2) * 0.55, tone = (h, a = 1) => rgba(mix(typeof h === 'string' ? hex(h) : h, P.haze, haze), a), cc = c.cc;
    // the head stays up, nodding slowly up and down, and bobbing in step when walking
    const nod = reduce ? 0 : Math.sin(t * 0.7 + c.ph) * 0.035 + Math.sin(t * 6.4 + c.ph) * 0.008 * Math.min(1, speed * 2.5);
    const up = 1;
    const head = COW.look.map(([hx0, hy0], i) => [hx0, hy0 + (i >= 3 && i <= 11 ? nod * (i <= 7 ? (i - 2) / 5 : (12 - i) / 5) : 0)]);
    const legAt = (pts, pivot, a) => { k.save(); k.translate(pivot[0], pivot[1]); k.rotate(a); k.translate(-pivot[0], -pivot[1]); const lp = smoothPath(pts); return lp; };
    const poll = head[4], muzzle = head[7], jaw = head[10];
    const ax = muzzle[0] - poll[0], ay = muzzle[1] - poll[1], al = Math.hypot(ax, ay), ux = ax / al, uy = ay / al;
    k.save(); k.translate(x, y); k.scale(dir * L, L); k.lineCap = 'round'; k.lineJoin = 'round';
    // soft shadow on the grass
    k.fillStyle = `rgba(40,52,28,${0.3 * (1 - haze)})`; k.beginPath(); k.ellipse(0, 0, 0.55, 0.04, 0, 0, Math.PI * 2); k.fill();
    // lying down, the whole cow sits low in the grass with its legs folded under
    if (c.lying) k.translate(0, 0.27);
    // far legs, in shade
    if (!c.lying) {
      for (const [pts, pv, a] of [[shift(COW.hind, 0.08), [-0.26, -0.5], swing], [shift(COW.fore, -0.07), [0.29, -0.52], -swing]]) {
        const lp = legAt(pts, pv, a);
        k.fillStyle = tone(cc.legFar); k.fill(lp);
        k.save(); k.clip(lp); k.fillStyle = tone('#4a3c34'); k.fillRect(-1, -0.035, 2, 0.04); k.restore();
        k.restore();
      }
    }
    // tail
    const sw = reduce ? 0 : Math.sin(t * 1.3 + c.ph) * 0.03;
    k.strokeStyle = tone(cc.tail); k.lineWidth = 0.022;
    k.beginPath(); k.moveTo(-0.5, -0.74); k.quadraticCurveTo(-0.56, -0.6, -0.55 - sw, -0.34); k.stroke();
    k.fillStyle = tone(cc.tip); k.beginPath(); k.ellipse(-0.55 - sw, -0.3, 0.022, 0.05, sw, 0, Math.PI * 2); k.fill();
    // body, neck and head in white, washed with shade underneath
    const body = smoothPath(COW.body), neck = smoothPath(head);
    const base = k.createLinearGradient(0, -0.84, 0, -0.32);
    base.addColorStop(0, tone(cc.hi)); base.addColorStop(0.6, tone(cc.mid)); base.addColorStop(1, tone(cc.lo));
    k.fillStyle = tone(cc.mid); k.fill(neck); k.fillStyle = base; k.fill(body);
    // patches, laid on in soft layers so their edges blur
    if (cc.patch) {
    k.save(); k.clip(body);
    const coat = smoothPath(c.coat);
    for (const [dy, a] of [[0.02, 0.3], [0.01, 0.45], [0, 0.85]]) { k.save(); k.translate(0, -dy); k.fillStyle = tone(cc.patch, a); k.fill(coat); k.restore(); }
    const gap = smoothPath(c.gap);
    for (const [f, a] of [[1.15, 0.35], [1, 0.9]]) { k.save(); k.translate(c.bu * (1 - f), -0.66 * (1 - f)); k.scale(f, f); k.fillStyle = tone(cc.mid, a); k.fill(gap); k.restore(); }
    k.restore();
    k.save(); k.clip(neck);
    for (const [f, a] of [[1.1, 0.35], [1, 0.55], [0.88, 0.85]]) { k.fillStyle = tone(cc.patch, a); k.beginPath(); k.ellipse(0.4, -0.72, 0.13 * f, 0.13 * f, 0, 0, Math.PI * 2); k.fill(); }
    k.restore();
    }
    // light along the back and on the hip and shoulder, shadow under the belly
    for (const path of [body, neck]) {
      k.save(); k.clip(path);
      const lg = path === neck ? k.createLinearGradient(0, -1, 0, 0.6) : k.createLinearGradient(0, -0.84, 0, -0.3);
      lg.addColorStop(0, `rgba(255,246,226,${cc.light ? 0.28 : 0.14})`); lg.addColorStop(0.45, 'rgba(255,246,226,0)'); lg.addColorStop(0.8, 'rgba(70,50,36,0.12)'); lg.addColorStop(1, 'rgba(60,42,30,0.35)');
      k.fillStyle = lg; k.fillRect(-0.7, -1.1, 1.6, 1.1);
      for (const [hx2, hy2, r] of [[-0.32, -0.72, 0.16], [0.36, -0.7, 0.13]]) {
        const hg = k.createRadialGradient(hx2, hy2, 0, hx2, hy2, r);
        hg.addColorStop(0, 'rgba(255,240,215,0.22)'); hg.addColorStop(1, 'rgba(255,240,215,0)');
        k.fillStyle = hg; k.fillRect(hx2 - r, hy2 - r, r * 2, r * 2);
      }
      for (const [u, v, a, r] of c.dabs) dab(k, u, v, r < 0.5 ? [255, 248, 236] : [90, 60, 40], 0.08, 0.06, 0.014, a);
      k.restore();
    }
    // udder
    if (!c.lying && cc.light) { k.fillStyle = tone('#e3b9ab'); k.beginPath(); k.ellipse(-0.2, -0.355, 0.05, 0.03, 0, 0, Math.PI * 2); k.fill(); }
    // lying down: one foreleg stretched out along the ground, the other folded at the knee,
    // and a hind leg folded under the belly with its hoof showing
    if (c.lying) {
      const limb = pts => { const lp = smoothPath(pts); const lg = k.createLinearGradient(0, -0.22, 0, 0.05); lg.addColorStop(0, tone('#f6efe4')); lg.addColorStop(1, tone('#cfc3b4')); k.fillStyle = lg; k.fill(lp); k.strokeStyle = tone('#9a8c7e', 0.6); k.lineWidth = 0.01; k.stroke(lp); };
      const hoof = (hx, hy, a) => { k.fillStyle = tone('#3e322b'); k.beginPath(); k.ellipse(hx, hy, 0.038, 0.03, a, 0, Math.PI * 2); k.fill(); };
      k.save(); k.translate(0, -0.27);   // the legs lie on the ground itself
      // the hind leg folded under, hock out behind, hoof tucked forward under the belly
      limb([[-0.4, -0.24], [-0.22, -0.2], [-0.08, -0.1], [-0.02, -0.03], [-0.06, 0.04], [-0.26, 0.02], [-0.42, -0.04], [-0.46, -0.14]]); hoof(-0.02, 0.01, 0);
      // a foreleg folded at the knee, and the other stretched out in front
      limb([[0.26, -0.16], [0.42, -0.14], [0.5, -0.08], [0.47, 0.03], [0.32, 0.03], [0.26, -0.06]]); hoof(0.47, 0.01, 0.3);
      limb([[0.36, -0.12], [0.58, -0.08], [0.74, -0.06], [0.77, -0.005], [0.58, 0.03], [0.38, 0.0]]); hoof(0.78, -0.02, 0);
      k.restore();
    }
    // near legs: white, the thigh still red, shaded on the inside, dark hooves
    if (!c.lying) for (const pts of [COW.hind, COW.fore]) {
      const lp = legAt(pts, pts === COW.hind ? [-0.34, -0.5] : [0.36, -0.52], pts === COW.hind ? -swing : swing);
      const lg = k.createLinearGradient(0, -0.52, 0, 0); lg.addColorStop(0, tone(cc.mid)); lg.addColorStop(1, tone(cc.leg));
      k.fillStyle = lg; k.fill(lp);
      k.save(); k.clip(lp);
      if (pts === COW.hind && cc.patch) { k.fillStyle = tone(cc.patch, 0.85); k.beginPath(); k.ellipse(-0.36, -0.5, 0.14, 0.1, 0, 0, Math.PI * 2); k.fill(); }
      k.fillStyle = tone('#4a3c34'); k.fillRect(-1, -0.035, 2, 0.04);
      k.restore();
      k.restore();
    }
    // the face: horns, ears, a pink nose and a dark eye
    const flick = reduce ? 0 : Math.max(0, Math.sin(t * 2.1 + c.ph * 3)) ** 10 * 0.5;
    const ea = lerp(0.9, -0.25, up) - flick;
    k.fillStyle = tone(cc.ear); k.beginPath(); k.ellipse(poll[0] - 0.035, poll[1] + 0.035, 0.065, 0.025, ea, 0, Math.PI * 2); k.fill();
    const ha = lerp(0.6, -1.2, up);
    k.strokeStyle = tone('#ddd0b4'); k.lineWidth = 0.016;
    k.beginPath(); k.moveTo(poll[0], poll[1] + 0.01); k.quadraticCurveTo(poll[0] + Math.cos(ha) * 0.03, poll[1] + Math.sin(ha) * 0.03, poll[0] + Math.cos(ha + 0.6) * 0.05, poll[1] + Math.sin(ha + 0.6) * 0.05); k.stroke();
    k.fillStyle = tone(cc.nose); k.beginPath(); k.ellipse(muzzle[0] - ux * 0.03, muzzle[1] - uy * 0.03, 0.04, 0.034, Math.atan2(uy, ux), 0, Math.PI * 2); k.fill();
    const eyx = lerp(poll[0], jaw[0], 0.4) + ux * 0.03, eyy = lerp(poll[1], jaw[1], 0.4) + uy * 0.03;
    k.fillStyle = tone('#241a16'); k.beginPath(); k.arc(eyx, eyy, 0.012, 0, Math.PI * 2); k.fill();
    k.restore();
    c.sx = x; c.sdir = dir;
    drawTufts(c.tufts, x, y, L, t);
  }




  function paintAbout() {
    const [c, x] = makeCanvas(); const a = A, g = G;
    // a far, misty hill behind on the left
    x.fillStyle = 'rgba(176,190,178,0.55)'; x.fill(a.far);
    paint(x, a.far, W * H * 0.002, [-30, H * 0.44, W * 0.6, H * 0.52], () => ({ col: jit(hex('#b8c4b6'), 5), a: rand(0.2, 0.4), len: rand(14, 34) * S, w: rand(4, 9) * S, ang: rand(-0.2, 0.2) }));
    // the land, painted the same way as the clifftop so the join disappears
    const lg = x.createLinearGradient(0, H * 0.30, 0, H);
    lg.addColorStop(0, '#b3b98f'); lg.addColorStop(0.35, '#93a05e'); lg.addColorStop(1, '#5f6f3d');
    x.fillStyle = lg; x.fill(a.land);
    paint(x, a.land, W * H * 0.03, [-30, H * 0.29, W + 30, H + 20], (px, py) => {
      const d = g.depth(py);
      let col = pick(P.grass);
      const r = R();
      if (r < 0.12) col = pick(P.grassLight); else if (r < 0.2) col = pick(P.grassCool);
      if (nA(px * 0.006 + py * 0.02) > 0.35) col = mix(col, hex('#56683a'), 0.35);
      // the meadow floor is a little brighter and yellower than the hillside above it
      if (py > a.hedge(px) && px < W * 0.9) col = mix(col, hex('#a9b46a'), 0.25);
      const big = lerp(3, 26, Math.pow(d, 1.2));
      return { col: jit(mix(col, P.haze, Math.pow(1 - d, 2) * 0.6), 6), a: rand(0.35, 0.7), len: big * S * rand(0.6, 1.3), w: big * 0.35 * S * rand(0.7, 1.3) + 1, ang: d > 0.35 && R() < 0.55 ? -Math.PI / 2 + rand(-0.6, 0.6) : rand(-0.4, 0.4), bend: rand(-0.4, 0.4) };
    });
    // the hillside is cooler and in soft shadow, dotted with dark gorse
    x.save(); x.clip(a.land);
    for (let px = -10; px < W * 0.95; px += 3) {
      const top = a.sky(px), hy = a.hedge(px), fade = clamp((W * 0.95 - px) / (W * 0.3), 0, 1);
      if (hy - top < 4) continue;
      const gr = x.createLinearGradient(0, top, 0, hy);
      gr.addColorStop(0, 'rgba(70,88,60,0.04)'); gr.addColorStop(1, `rgba(60,78,48,${0.16 * fade})`);
      x.fillStyle = gr; x.fillRect(px, top, 3.5, hy - top);
    }
    x.restore();
    for (let i = 0; i < 70; i++) {
      const px = rand(W * 0.05, W * 0.85), top = a.sky(px), hy = a.hedge(px);
      const py = lerp(top + H * 0.012, hy - H * 0.006, R()), d = g.depth(py);
      for (let j = 0; j < 6; j++) dab(x, px + rand(-5, 5) * S, py + rand(-2, 2) * S, jit(hex(R() < 0.7 ? '#4b5b37' : '#5c6c42'), 6), rand(0.5, 0.8), lerp(3, 9, d) * S, lerp(2, 6, d) * S, rand(0, 3), 0.5);
    }
    // the dark crown of scrub along the hilltop, softened by mist
    for (let i = 0; i < 1400; i++) {
      const px = rand(W * 0.16, W * 0.5), f = clamp(1 - Math.abs(px / W - 0.32) / 0.17, 0, 1);
      if (R() > f) continue;
      const py = a.sky(px) - Math.pow(R(), 1.5) * H * 0.028 * f + H * 0.004;
      dab(x, px, py, jit(hex(R() < 0.6 ? '#3f4c35' : '#55624a'), 6), rand(0.45, 0.8), rand(4, 10) * S, rand(4, 9) * S, rand(0, 3), 0.5);
    }
    // bushes at the far left edge, and the hedge line where the hill meets the meadow
    for (let i = 0; i < 700; i++) {
      const ang = R() * Math.PI * 2, rr = Math.sqrt(R());
      const px = W * 0.02 + Math.cos(ang) * rr * W * 0.09, py = H * 0.56 + Math.sin(ang) * rr * H * 0.05 * (Math.sin(ang) < 0 ? 1 : 0.6);
      dab(x, px, py, jit(hex(R() < 0.6 ? '#3e4c32' : '#56653f'), 6), rand(0.5, 0.85), rand(5, 12) * S, rand(5, 10) * S, rand(0, 3), 0.5);
    }
    for (let i = 0; i < 900; i++) {
      const px = rand(W * 0.08, W * 0.85), fade = clamp((W * 0.85 - px) / (W * 0.25), 0, 1);
      if (R() > fade * (0.4 + 0.6 * Math.max(0, nB(px * 0.015 / S + 3)))) continue;
      const py = a.hedge(px) - Math.pow(R(), 1.4) * H * 0.014;
      dab(x, px, py, jit(hex(R() < 0.65 ? '#4d5d40' : '#62714a'), 6), rand(0.3, 0.6), rand(4, 9) * S, rand(3, 7) * S, rand(0, 3), 0.5);
    }
    // low fog lying on the hill
    for (let i = 0; i < 6; i++) {
      const fx = rand(-0.1, 0.8) * W, fy = H * rand(0.47, 0.53), rx = rand(160, 360) * S, ry = rand(16, 34) * S;
      x.save(); x.translate(fx, fy); x.scale(rx, ry);
      const fg = x.createRadialGradient(0, 0, 0, 0, 0, 1);
      fg.addColorStop(0, 'rgba(244,244,238,0.5)'); fg.addColorStop(1, 'rgba(244,244,238,0)');
      x.fillStyle = fg; x.beginPath(); x.arc(0, 0, 1, 0, Math.PI * 2); x.fill(); x.restore();
    }
    // the fence: weathered posts with a sagging wire
    x.lineCap = 'round';
    const wood = hex('#8b8273'), woodLit = hex('#b9b09e'), woodDark = hex('#5e574c');
    let prev = null;
    for (const p of a.posts) {
      const top = [p.x + p.lean * p.h, p.base - p.h], w = Math.max(1.6, p.h * 0.07);
      x.strokeStyle = rgba(woodDark, 0.9); x.lineWidth = w;
      x.beginPath(); x.moveTo(p.x, p.base); x.lineTo(top[0], top[1]); x.stroke();
      x.strokeStyle = rgba(woodLit, 0.8); x.lineWidth = w * 0.45;
      x.beginPath(); x.moveTo(p.x - w * 0.2, p.base); x.lineTo(top[0] - w * 0.2, top[1]); x.stroke();
      if (prev) {
        x.strokeStyle = 'rgba(90,90,84,0.45)'; x.lineWidth = Math.max(0.6, 0.8 * S);
        for (const f of [0.35, 0.75]) {
          const ax = lerp(prev.x, prev.tx, f), ay = lerp(prev.base, prev.ty, f), bx = lerp(p.x, top[0], f), by = lerp(p.base, top[1], f);
          x.beginPath(); x.moveTo(ax, ay); x.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + 3 * S, bx, by); x.stroke();
        }
      }
      prev = { x: p.x, base: p.base, tx: top[0], ty: top[1] };
    }
    // the old five-bar gate, hung between two heavier posts, with its diagonal brace
    const gt = a.gate, gh = gt.h, pw = Math.max(3, gh * 0.12);
    for (const px of [gt.x0, gt.x1]) {
      x.fillStyle = rgba(woodDark, 0.95); x.fillRect(px - pw / 2, gt.base - gh * 1.25, pw, gh * 1.25);
      x.fillStyle = rgba(woodLit, 0.7); x.fillRect(px - pw / 2, gt.base - gh * 1.25, pw * 0.35, gh * 1.25);
    }
    const gx0 = gt.x0 + pw * 0.6, gx1 = gt.x1 - pw * 0.6, bar = Math.max(1.4, gh * 0.06);
    x.strokeStyle = rgba(wood, 0.95);
    for (let i = 0; i < 5; i++) {
      const y = gt.base - gh * (0.12 + 0.2 * i);
      x.lineWidth = bar; x.beginPath(); x.moveTo(gx0, y); x.lineTo(gx1, y); x.stroke();
      x.strokeStyle = rgba(woodLit, 0.55); x.lineWidth = bar * 0.4; x.beginPath(); x.moveTo(gx0, y - bar * 0.3); x.lineTo(gx1, y - bar * 0.3); x.stroke();
      x.strokeStyle = rgba(wood, 0.95);
    }
    x.lineWidth = bar; x.beginPath(); x.moveTo(gx0, gt.base - gh * 0.12); x.lineTo(gx1, gt.base - gh * 0.92); x.stroke();
    for (const f of [0.3, 0.62]) { const sx = lerp(gx0, gx1, f); x.beginPath(); x.moveTo(sx, gt.base - gh * 0.1); x.lineTo(sx, gt.base - gh * 0.94); x.stroke(); }
    // grass grows up through the bottom rail
    for (let i = 0; i < 160; i++) {
      const px = rand(gt.x0 - pw, W * 0.93), py = (px < gt.x1 ? gt.base : lerp(0.697, 0.672, (px / W - 0.44) / 0.5) * H) + rand(-3, 4) * S;
      dab(x, px, py, jit(pick(P.grass), 6), rand(0.5, 0.8), rand(4, 10) * S, rand(1, 2.5) * S, -Math.PI / 2 + rand(-0.4, 0.4), 0.2);
    }
    return c;
  }

  // ---------- the lake, one screen below the meadow ----------
  // From the third photo: a still, misty lake under the downs, a grassy bank curling
  // round its left side with a pebbly shore, reeds and old posts in the shallows,
  // and swans drifting about.
  function buildLake() {
    const k = {};
    k.bankY = H * 0.575;
    // the shoreline of the near bank, sweeping from the far bank down to the bottom of the screen
    k.shore = y => W * (0.36 + 0.55 * Math.pow(clamp((y - k.bankY) / (H - k.bankY), 0, 1), 1.4)) + nA(y * 0.02 / S + 60) * W * 0.008;
    const bank = new Path2D(); bank.moveTo(-30, H * 0.552);
    for (let x = -30; x <= W * 0.36; x += 6) bank.lineTo(x, H * 0.552 + (x / W) * H * 0.02 + nB(x * 0.02 / S + 30) * H * 0.004);
    for (let y = k.bankY; y <= H + 40; y += 4) bank.lineTo(k.shore(y), y);
    bank.lineTo(-30, H + 40); bank.closePath();
    k.land = bank;
    k.swans = [
      [0.66, 0.655, 0.1, 0.022, 0.05], [0.82, 0.725, 0.075, 0.03, -0.065], [0.79, 0.875, 0.055, 0.022, 0.04],
    ].map(([cx, cy, rx, ry, sp]) => ({ cx: cx * W, cy: cy * H, rx: rx * W, ry: ry * H, sp, ph: R() * 6.28 }));
    k.stumps = [[0.775, 0.8, 0.07], [0.945, 0.83, 0.085]].map(([x, y, h]) => ({ x: x * W, y: y * H, h: h * H }));
    k.ripples = [];
    for (let i = 0; i < 90; i++) {
      const y = rand(H * 0.585, H), x = rand(k.shore(y) + 10, W);
      const d = G.depth(y);
      k.ripples.push({ x, y, len: lerp(6, 40, d) * S * rand(0.6, 1.4), w: lerp(0.6, 2, d) * S, ph: R() * 6.28, sp: rand(0.5, 1.2) });
    }
    return k;
  }

  function paintLake() {
    const [c, x] = makeCanvas(); const k = L, g = G;
    x.drawImage(skyC, 0, 0, W, H);
    // the misty downs across the water, with a round clump of trees
    const hills = new Path2D(); hills.moveTo(-30, H);
    for (let px = -30; px <= W + 30; px += 6) hills.lineTo(px, H * (0.49 - 0.012 * Math.sin(px / W * 3 + 0.5)) + nA(px * 0.006 + 120) * H * 0.006);
    hills.lineTo(W + 30, H); hills.closePath();
    x.fillStyle = '#b9c2a6'; x.fill(hills);
    paint(x, hills, W * H * 0.006, [-30, H * 0.46, W + 30, H * 0.58], () => ({ col: jit(mix(pick(P.grass), P.haze, 0.62), 5), a: rand(0.25, 0.5), len: rand(10, 28) * S, w: rand(3, 7) * S, ang: rand(-0.2, 0.2) }));
    for (let i = 0; i < 260; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R());
      dab(x, W * 0.52 + Math.cos(a) * r * W * 0.045, H * 0.497 + Math.sin(a) * r * H * 0.018 * (Math.sin(a) < 0 ? 1 : 0.4), jit(hex('#7f8e78'), 5), rand(0.3, 0.55), rand(5, 12) * S, rand(4, 9) * S, rand(0, 3), 0.5);
    }
    // the water
    const wg = x.createLinearGradient(0, H * 0.56, 0, H);
    wg.addColorStop(0, '#b4c0c0'); wg.addColorStop(0.4, '#9aacac'); wg.addColorStop(1, '#7f9696');
    x.fillStyle = wg; x.fillRect(0, H * 0.56, W, H * 0.44);
    // the far bank and its reflection
    for (let i = 0; i < 1600; i++) {
      const px = rand(-20, W + 20), py = H * 0.565 + rand(-H * 0.012, H * 0.008);
      const bush = nB(px * 0.012 / S + 5) > 0.25;
      dab(x, px, py - (bush ? rand(0, H * 0.015) : 0), jit(hex(bush ? '#4f5d43' : '#6f7d56'), 6), rand(0.4, 0.75), rand(4, 10) * S, rand(3, 6) * S, rand(0, 3), 0.4);
      if (R() < 0.5) dab(x, px, H * 0.582 + rand(0, H * 0.02), jit(hex('#6a7a66'), 6), rand(0.12, 0.25), rand(10, 26) * S, rand(2, 4) * S, rand(-0.03, 0.03));
    }
    // flat strokes across the surface
    paint(x, null, W * H * 0.004, [0, H * 0.58, W, H], (px, py) => {
      const d = g.depth(py);
      return { col: jit(hex(pick(['#c3cfcd', '#8ea4a3', '#aab9b8', '#d4dcd8', '#93a7a2'])), 4), a: rand(0.12, 0.28), len: lerp(12, 80, d) * S * rand(0.6, 1.3), w: lerp(1, 4, d) * S, ang: rand(-0.03, 0.03) };
    });
    // algae-green shallows along the near shore
    for (let y = k.bankY; y < H; y += 3) {
      const sx = k.shore(y), d = g.depth(y), wide = lerp(10, 110, d) * S;
      for (let j = 0; j < 3; j++) dab(x, sx + rand(0, wide), y + rand(-2, 2), jit(hex(R() < 0.6 ? '#b5b88a' : '#9fae86'), 6), rand(0.15, 0.35) * (1 - j * 0.2), rand(8, 26) * S * (0.4 + d), rand(2, 5) * S * (0.4 + d), rand(-0.05, 0.05));
    }
    // old posts standing in the water, with their reflections
    for (const st of k.stumps) {
      const w = Math.max(2, st.h * 0.07);
      x.strokeStyle = 'rgba(80,74,66,0.95)'; x.lineWidth = w; x.lineCap = 'round';
      x.beginPath(); x.moveTo(st.x, st.y); x.lineTo(st.x + st.h * 0.12, st.y - st.h); x.stroke();
      x.strokeStyle = 'rgba(80,74,66,0.3)';
      x.beginPath(); x.moveTo(st.x, st.y + 2); x.lineTo(st.x + st.h * 0.08, st.y + st.h * 0.6); x.stroke();
    }
    // the near bank
    const lg = x.createLinearGradient(0, H * 0.55, 0, H);
    lg.addColorStop(0, '#9fa877'); lg.addColorStop(1, '#5f6f3d');
    x.fillStyle = lg; x.fill(k.land);
    paint(x, k.land, W * H * 0.025, [-30, H * 0.54, W, H + 20], (px, py) => {
      const d = g.depth(py);
      let col = pick(P.grass);
      if (R() < 0.15) col = pick(P.grassLight);
      const big = lerp(3, 26, Math.pow(d, 1.2));
      return { col: jit(mix(col, P.haze, Math.pow(1 - d, 2) * 0.5), 6), a: rand(0.35, 0.7), len: big * S * rand(0.6, 1.3), w: big * 0.35 * S * rand(0.7, 1.3) + 1, ang: R() < 0.5 ? -Math.PI / 2 + rand(-0.6, 0.6) : rand(-0.4, 0.4), bend: rand(-0.4, 0.4) };
    });
    // a pebbly strip of shore along the water's edge
    for (let y = k.bankY; y < H + 10; y += 2) {
      const sx = k.shore(y), d = g.depth(y), wide = lerp(3, 46, d) * S;
      for (let j = 0; j < 3; j++) dab(x, sx - rand(0, wide), y + rand(-1, 1), jit(hex(pick(['#cfc6b2', '#b8ae99', '#ddd5c4', '#a39a87'])), 6), rand(0.5, 0.85), rand(2, 7) * S * (0.4 + d), rand(1.5, 4) * S * (0.4 + d), rand(-0.6, 0.6));
    }
    // reeds in the shallows
    for (let i = 0; i < 40; i++) {
      const y = rand(H * 0.62, H * 0.98), sx = k.shore(y) + rand(4, 60) * S * (0.4 + g.depth(y)), d = g.depth(y);
      for (let j = 0; j < 6; j++) dab(x, sx + rand(-6, 6) * S, y - rand(2, 10) * S * d, jit(hex('#6f7d4c'), 6), rand(0.5, 0.85), rand(6, 18) * S * (0.4 + d), rand(1, 2) * S, -Math.PI / 2 + rand(-0.3, 0.3), 0.1);
    }
    // dark shrubs on the bank, and a fence post
    for (const [fx, fy, r] of [[0.33, 0.6, 0.045], [0.18, 0.57, 0.025], [0.02, 0.58, 0.05], [0.2, 0.585, 0.02]]) {
      for (let i = 0; i < 260; i++) {
        const a = R() * Math.PI * 2, rr = Math.sqrt(R());
        dab(x, W * fx + Math.cos(a) * rr * H * r * 0.9, H * fy + Math.sin(a) * rr * H * r * (Math.sin(a) < 0 ? 1.1 : 0.5), jit(hex(R() < 0.6 ? '#3f4c32' : '#55643f'), 6), rand(0.5, 0.85), rand(4, 10) * S, rand(4, 8) * S, rand(0, 3), 0.5);
      }
    }
    const fp = { x: W * 0.39, y: H * 0.89, h: H * 0.18 };
    x.fillStyle = '#6e6658'; x.fillRect(fp.x - fp.h * 0.045, fp.y - fp.h, fp.h * 0.09, fp.h);
    x.fillStyle = 'rgba(190,180,160,0.6)'; x.fillRect(fp.x - fp.h * 0.045, fp.y - fp.h, fp.h * 0.03, fp.h);
    return c;
  }

  // The right-hand strip of the lake, laid over the meadow's left edge: below the meadow's hedge the
  // water comes in as a little bay, its shore curving out toward you, edged with pebbles, reeds and
  // grass so the field runs down into it. Above the hedge the meadow carries on as it was.
  function lakeFade() {
    const F = Math.round(Math.max(W * 0.12, 56)), c = document.createElement('canvas');
    c.width = Math.round(F * DPR); c.height = Math.round(H * DPR);
    const x = c.getContext('2d');
    x.drawImage(lakeC, lakeC.width - c.width, 0, c.width, c.height, 0, 0, c.width, c.height);
    const top = A.hedge(F * 0.5) + H * 0.006;
    const edge = y => { const t = clamp((y - top) / (H - top), 0, 1); return F * (0.28 + 0.6 * Math.pow(t, 0.75)) + nA(y * 0.03 / S + 5) * F * 0.07 + nB(y * 0.12 / S) * F * 0.025; };
    const mask = document.createElement('canvas'); mask.width = c.width; mask.height = c.height;
    const m = mask.getContext('2d'); m.setTransform(DPR, 0, 0, DPR, 0, 0);
    for (let y = top; y < H; y += 2) {
      const e = edge(y), v = clamp((y - top) / (H * 0.012), 0, 1);
      const g = m.createLinearGradient(e - 10 * S, 0, e + 3 * S, 0);
      g.addColorStop(0, `rgba(0,0,0,${v})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      m.fillStyle = g; m.fillRect(0, y, F, 2.5);
    }
    x.globalCompositeOperation = 'destination-in'; x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(mask, 0, 0);
    x.globalCompositeOperation = 'source-over';
    // the water's edge, painted on a layer of its own so it can also edge the lake while it slides in:
    // green shallows, then pebbles, then grass running down to it, and a few reeds
    const dec = document.createElement('canvas'); dec.width = c.width; dec.height = c.height;
    const k = dec.getContext('2d'); k.setTransform(DPR, 0, 0, DPR, 0, 0); k.lineCap = 'round';
    for (let y = top; y < H + 6; y += 2) {
      const e = edge(y), d = G.depth(y), wide = lerp(4, 40, d) * S;
      dab(k, e - rand(0, wide * 1.2), y + rand(-1, 1), jit(hex(R() < 0.6 ? '#b5b88a' : '#9fae86'), 6), rand(0.12, 0.28), rand(8, 22) * S * (0.4 + d), rand(2, 4) * S * (0.4 + d), rand(-0.05, 0.05));
      for (let j = 0; j < 2; j++) dab(k, e + rand(-wide * 0.2, wide * 0.5), y + rand(-1, 1), jit(hex(pick(['#cfc6b2', '#b8ae99', '#ddd5c4', '#a39a87'])), 6), rand(0.45, 0.8), rand(2, 6) * S * (0.4 + d), rand(1.5, 3.5) * S * (0.4 + d), rand(-0.6, 0.6));
      for (let j = 0; j < 3; j++) {
        const big = lerp(3, 22, Math.pow(d, 1.2));
        dab(k, e + rand(wide * 0.1, wide * 1.4), y + rand(-2, 2), jit(mix(pick(P.grass), P.haze, Math.pow(1 - d, 2) * 0.5), 6), rand(0.4, 0.75), big * S * rand(0.6, 1.2), big * 0.35 * S + 1, -Math.PI / 2 + rand(-0.5, 0.5), rand(-0.4, 0.4));
      }
      if (R() < 0.18) for (let j = 0; j < 5; j++) dab(k, e - rand(2, 14) * S * (0.4 + d), y - rand(2, 10) * S * d, jit(hex('#6f7d4c'), 6), rand(0.5, 0.85), rand(6, 18) * S * (0.4 + d), rand(1, 2) * S, -Math.PI / 2 + rand(-0.3, 0.3), 0.1);
    }
    x.drawImage(dec, 0, 0);
    c.dec = dec; c.top = top; c.edge = edge;
    return c;
  }

  // ---------- the last screen, one past the lake: a wide green field of long grass ----------
  // Misty downs far off under the same pale sky, then the field rolling gently toward you,
  // its long grass moving in the wind like the clifftop's. "Experience" sits in the sky.
  function buildField() {
    const f = {};
    f.top = x => H * (0.555 + 0.018 * Math.sin(x / W * 2.4 + 0.8)) + nA(x * 0.008 / S + 200) * H * 0.006;
    const land = new Path2D(); land.moveTo(-30, f.top(-30));
    for (let x = -30; x <= W + 30; x += 6) land.lineTo(x, f.top(x));
    land.lineTo(W + 30, H + 40); land.lineTo(-30, H + 40); land.closePath();
    f.land = land;
    return f;
  }
  function paintField() {
    const [c, x] = makeCanvas(); const g = G, f = F;
    x.drawImage(skyC, 0, 0, W, H);
    // two rows of misty downs, the far one paler
    for (const [y0, amp, ph, hz, sd] of [[0.47, 0.03, 1.7, 0.72, 140], [0.515, 0.022, 4.1, 0.52, 160]]) {
      const hills = new Path2D(); hills.moveTo(-30, H);
      for (let px = -30; px <= W + 30; px += 6) hills.lineTo(px, H * (y0 - amp * Math.sin(px / W * 2.2 + ph)) + nA(px * 0.006 + sd) * H * 0.008);
      hills.lineTo(W + 30, H); hills.closePath();
      x.fillStyle = rgba(mix(hex('#93a05e'), P.haze, hz), 1); x.fill(hills);
      paint(x, hills, W * H * 0.004, [-30, H * (y0 - amp - 0.02), W + 30, H * 0.6], () => ({ col: jit(mix(pick(P.grass), P.haze, hz), 5), a: rand(0.25, 0.5), len: rand(10, 28) * S, w: rand(3, 7) * S, ang: rand(-0.2, 0.2) }));
    }
    // a hedge of round trees along the foot of the downs
    for (let i = 0; i < 900; i++) {
      const px = rand(-20, W + 20), py = f.top(px) - rand(0, H * 0.012) * (nB(px * 0.01 / S + 8) > 0.1 ? 1.8 : 0.4);
      dab(x, px, py, jit(hex(R() < 0.7 ? '#56653f' : '#6f7d56'), 6), rand(0.35, 0.7), rand(4, 10) * S, rand(3, 7) * S, rand(0, 3), 0.4);
    }
    // the field itself, hazy far away, rich and warm near you
    const lg = x.createLinearGradient(0, H * 0.54, 0, H);
    lg.addColorStop(0, '#a7b27d'); lg.addColorStop(0.4, '#8c9b55'); lg.addColorStop(1, '#5f6f3d');
    x.fillStyle = lg; x.fill(f.land);
    paint(x, f.land, W * H * 0.03, [-30, H * 0.52, W + 30, H + 20], (px, py) => {
      const d = g.depth(py);
      let col = pick(P.grass);
      const r = R();
      if (r < 0.14) col = pick(P.grassLight); else if (r < 0.2) col = pick(P.grassCool);
      if (nA(px * 0.005 + py * 0.015 + 30) > 0.35) col = mix(col, hex('#56683a'), 0.3);
      const big = lerp(3, 26, Math.pow(d, 1.2));
      return { col: jit(mix(col, P.haze, Math.pow(1 - d, 2) * 0.5), 6), a: rand(0.35, 0.7), len: big * S * rand(0.6, 1.3), w: big * 0.35 * S * rand(0.7, 1.3) + 1, ang: d > 0.35 && R() < 0.55 ? -Math.PI / 2 + rand(-0.6, 0.6) : rand(-0.4, 0.4), bend: rand(-0.4, 0.4) };
    });
    return c;
  }

  // a swan gliding on the water: white body, curved neck, orange bill, a soft reflection and wake
  function drawSwan(sw, t) {
    const th = sw.ph + (reduce ? 0 : t) * sw.sp;
    const x = sw.cx + Math.cos(th) * sw.rx, y = sw.cy + Math.sin(th) * sw.ry;
    const dir = -Math.sin(th) * Math.sign(sw.sp) >= 0 ? 1 : -1;   // which way it is swimming
    const d = G.depth(y), Ls = lerp(12, 50, d) * S, bob = reduce ? 0 : Math.sin(t * 1.3 + sw.ph) * Ls * 0.015;
    const yy = y + bob;
    // wake
    ctx.strokeStyle = 'rgba(232,238,236,0.35)'; ctx.lineWidth = Math.max(0.6, Ls * 0.03);
    for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x - dir * Ls * 0.4, yy + 1); ctx.lineTo(x - dir * Ls * 1.6, yy + k * Ls * 0.12 + 2); ctx.stroke(); }
    swanShape(ctx, x, yy, Ls, dir);
  }

  // a swan and its reflection, facing dir (1 = right), floating at x, yy
  function swanShape(c, x, yy, Ls, dir) {
    for (const flip of [1, -1]) {
      c.save(); c.translate(x, yy); c.scale(dir, flip);
      if (flip < 0) c.globalAlpha = 0.22;
      // body
      c.fillStyle = flip > 0 ? '#f8f6ef' : '#e8ecea';
      c.beginPath(); c.moveTo(-Ls * 0.55, -Ls * 0.22);
      c.quadraticCurveTo(-Ls * 0.2, -Ls * 0.32, Ls * 0.35, -Ls * 0.12);
      c.quadraticCurveTo(Ls * 0.5, 0, Ls * 0.3, 0); c.lineTo(-Ls * 0.45, 0);
      c.quadraticCurveTo(-Ls * 0.6, -Ls * 0.08, -Ls * 0.55, -Ls * 0.22); c.fill();
      c.fillStyle = 'rgba(150,160,170,0.35)'; c.fillRect(-Ls * 0.45, -Ls * 0.07, Ls * 0.8, Ls * 0.07);
      // neck and head
      c.strokeStyle = flip > 0 ? '#f8f6ef' : '#e8ecea'; c.lineWidth = Ls * 0.09; c.lineCap = 'round';
      c.beginPath(); c.moveTo(Ls * 0.25, -Ls * 0.15); c.bezierCurveTo(Ls * 0.45, -Ls * 0.3, Ls * 0.18, -Ls * 0.55, Ls * 0.32, -Ls * 0.72); c.stroke();
      c.fillStyle = flip > 0 ? '#f8f6ef' : '#e8ecea'; c.beginPath(); c.ellipse(Ls * 0.36, -Ls * 0.73, Ls * 0.08, Ls * 0.055, 0.2, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#e0773a'; c.beginPath(); c.moveTo(Ls * 0.42, -Ls * 0.75); c.lineTo(Ls * 0.56, -Ls * 0.68); c.lineTo(Ls * 0.42, -Ls * 0.69); c.fill();
      c.fillStyle = '#2b2a28'; c.beginPath(); c.arc(Ls * 0.41, -Ls * 0.735, Ls * 0.022, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }

  // ---------- living things ----------
  function makeBlades(land, hScale = () => 1, keepOut = () => false, depth = G.depth, y0 = 0.30) {
    const all = [];
    const n = clamp(Math.round(W * H / 110), 1800, 12000);
    let tries = 0;
    for (let i = 0; i < n && tries < n * 5; tries++) {
      const y = H * y0 + Math.pow(R(), 0.85) * H * (1.02 - y0);
      const x = rand(-20, W + 20);
      if (!hit.isPointInPath(land, x, y) || keepOut(x, y)) continue;
      const d = depth(y);
      const band = d < 0.3 ? 0 : d < 0.55 ? 1 : d < 0.8 ? 2 : 3;
      const bl = { x, y, d, h: lerp(2.5, 90, Math.pow(d, 1.5)) * S * rand(0.55, 1.25) * hScale(x, y), w: lerp(0.8, 5.8, d) * S * rand(0.7, 1.2), ci: (R() * P.grass.length) | 0, band, b: 0, v: 0, ph: R() * 6.28, flex: rand(0.7, 1.25), wp: Math.log(d + 0.08) * 5.5 };
      all.push(bl);
      i++;
    }
    const hazeFor = [0.4, 0.15, 0.03, 0], darkFor = [0, 0, 0.05, 0.16];
    const dark = hex('#33421f');
    const out = [];
    for (let band = 0; band < 4; band++) {
      for (let ci = 0; ci < P.grass.length; ci++) {
        const col = mix(mix(P.grass[ci], P.haze, hazeFor[band]), dark, darkFor[band]);
        const list = all.filter(b => b.band === band && b.ci === ci);
        if (list.length) out.push({ col: rgba(col, 0.95), list });
      }
    }
    return out;
  }

  function makeAmbient() {
    const g = G;
    glints = [];
    for (let i = 0, tries = 0; i < 140 && tries < 4000; tries++) {
      const x = rand(0, W), y = rand(g.hz + 3, H);
      if (hit.isPointInPath(g.land, x, y) || hit.isPointInPath(g.chalk, x, y) || hit.isPointInPath(g.shelf, x, y)) continue;
      const d = (y - g.hz) / (H - g.hz);
      glints.push({ x, y, len: lerp(5, 30, d) * S * rand(0.6, 1.4), w: lerp(0.8, 2.4, d) * S, ph: R() * 6.28, sp: rand(0.6, 1.4) });
      i++;
    }
    // surf washing against the foot of the cliffs and round the shelf
    surf = g.shore.map((sp, k) => ({ x: sp.x + sp.w * 0.6, y: sp.y + sp.w * 0.13, run: sp.w * 0.6, len: rand(8, 18) * S * sp.s, w: rand(1.4, 2.4) * S * sp.s, k }));
    // rows of swell, packed tighter toward the horizon
    waveRows = [];
    const rows = 48;
    for (let i = 0; i < rows; i++) {
      const d = Math.pow((i + 0.5) / rows, 1.7), dn = Math.pow((i + 1.5) / rows, 1.7);
      waveRows.push({ i, y: g.hz + d * (H - g.hz), gap: (dn - d) * (H - g.hz), sp: lerp(26, 170, d) * S, amp: lerp(0.5, 8, d * d) * S, lw: lerp(0.6, 3, d) * S, v: lerp(3, 34, d) * S, a: lerp(0.2, 0.5, d), ph: R() * 1000 });
    }
    gulls = [0, 1, 2, 3].map(() => ({ x: rand(0, W), y: H * rand(0.08, 0.28), sp: rand(14, 24) * S, ph: R() * 6.28, fr: rand(2.4, 3.2), s: rand(8, 12) * S, lo: 0.08, hi: 0.28 }));
    mists = [0, 1, 2, 3].map(() => ({ x: rand(0, W), y: rand(g.hz - H * 0.015, H * 0.43), rx: rand(180, 380) * S, ry: rand(14, 30) * S, sp: rand(4, 10) * S }));
    streaks = [0, 1, 2, 3, 4, 5].map(() => newStreak(true));
  }
  function newStreak(init) {
    return { x: init ? rand(-W * 0.2, W) : rand(-W * 0.4, -W * 0.05), y: H * rand(0.08, 0.95), len: rand(120, 300) * S, sp: rand(160, 280) * S, amp: rand(4, 12) * S, ph: R() * 6.28, life: 0, max: rand(2.5, 5) };
  }

  const mistGrad = (() => { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(250,250,246,0.35)'); g.addColorStop(1, 'rgba(250,250,246,0)'); return g; })();

  // red hearts float up from a cow when you click it
  const hearts = [];
  function heartBurst(hx, hy, size) {
    for (let i = 0; i < 7; i++) hearts.push({ x: hx + rand(-0.3, 0.3) * size, y: hy + rand(-0.1, 0.1) * size, vx: rand(-0.6, 0.6) * size, vy: -rand(0.9, 1.6) * size, s: size * rand(0.1, 0.17), r: rand(-0.4, 0.4), life: -i * 0.06 });
  }
  function drawHearts(dt) {
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i]; h.life += dt / 1.8;
      if (h.life >= 1) { hearts.splice(i, 1); continue; }
      if (h.life < 0) continue;
      h.x += h.vx * dt; h.y += h.vy * dt; h.vx *= 0.98; h.r += Math.sin(h.life * 12) * dt * 0.8;
      const a = h.life < 0.15 ? h.life / 0.15 : 1 - (h.life - 0.15) / 0.85, sc = h.s * (0.6 + 0.4 * Math.min(1, h.life * 5));
      ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.r); ctx.scale(sc, sc);
      ctx.beginPath(); ctx.moveTo(0, 0.35); ctx.bezierCurveTo(-0.55, -0.05, -0.45, -0.55, 0, -0.25); ctx.bezierCurveTo(0.45, -0.55, 0.55, -0.05, 0, 0.35); ctx.closePath();
      ctx.fillStyle = `rgba(184,56,47,${a * 0.95})`; ctx.fill();
      ctx.restore();
    }
  }
  // which cow, if any, is under a point on the screen
  function cowAt(cx, cy) {
    if (!A || cam > 1.5) return null;
    const px = cx - lanes(cam).mx, py = cy;
    return A.cows.find(c => c.sx != null && Math.abs(px - (c.sx + c.sdir * 0.12 * c.L)) < 0.7 * c.L && py < c.y + 0.05 * c.L && py > c.y - 1.05 * c.L) || null;
  }
  addEventListener('click', e => {
    if (e.target.closest && e.target.closest('a, button, .cowpop, .sheet, .zoom, .clouds, nav')) return;
    const c = cowAt(e.clientX, e.clientY);
    if (c) { heartBurst(c.sx + c.sdir * 0.62 * c.L, c.y - 0.95 * c.L, c.L); moo(A.cows.indexOf(c)); }
  });
  // a cartoon "MOOO": a voice humming "mm" that opens into a big round "ooo", recorded into a tiny mp3 right here
  // so there is nothing to download; each cow plays it a little higher or lower
  const MOO = 'data:audio/mpeg;base64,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';
  let ac = null, mooBuf = null;
  function moo(n) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const play = () => {
        const s = ac.createBufferSource(), g = ac.createGain();
        s.buffer = mooBuf; s.playbackRate.value = [1, 0.9, 1.1, 0.84][n % 4] * (0.97 + Math.random() * 0.06);
        g.gain.value = 0.7; s.connect(g); g.connect(ac.destination); s.start();
      };
      if (mooBuf) return play();
      fetch(MOO).then(r => r.arrayBuffer()).then(d => new Promise((ok, no) => ac.decodeAudioData(d, ok, no))).then(b => { mooBuf = b; play(); }).catch(() => {});
    } catch (err) {}
  }
  addEventListener('pointermove', e => { document.documentElement.classList.toggle('over-cow', !!cowAt(e.clientX, e.clientY)); }, { passive: true });

  // ---------- input ----------
  const mouse = { x: -9999, y: -9999, vx: 0, active: false, lt: 0 };
  function onMove(e) {
    const now = performance.now(), dt = Math.max(8, now - mouse.lt);
    const vx = mouse.active ? (e.clientX - mouse.x) / dt * 1000 : 0;
    mouse.vx = lerp(mouse.vx, clamp(vx, -3000, 3000), 0.5);
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.lt = now; mouse.active = true;
  }
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', onMove, { passive: true });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') mouse.active = false; });
  document.addEventListener('mouseleave', () => { mouse.active = false; });
  addEventListener('blur', () => { mouse.active = false; });

  // ---------- frame ----------
  let env = 0.6;
  // Gusts roll through the grass from the front of the page toward the cliff top.
  // Phase runs on log(depth), so the bands bunch up with distance like real perspective.
  const windAt = (bl, t) => {
    const g = 0.5 + 0.5 * Math.sin(bl.wp + t * 2.0 + bl.x * 0.0015);
    const wave = Math.sin(bl.wp * 2.3 + t * 3.6 + bl.x * 0.004);
    return 0.1 + env * (0.34 * g * g + 0.07 * wave);
  };
  const hash = (n, i) => { const v = Math.sin(n * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };

  function drawWaves(t) {
    for (const r of waveRows) {
      const shift = (reduce ? 0 : t * r.v) + r.ph;        // swell travels left, in toward the cliffs
      const n0 = Math.floor((shift - r.sp) / r.sp), n1 = Math.ceil((shift + W + r.sp) / r.sp);
      const hl = new Path2D(), tr = new Path2D();
      for (let n = n0; n <= n1; n++) {
        const h = hash(n, r.i); if (h < 0.2) continue;
        const len = r.sp * (0.35 + 0.45 * h);
        const x0 = n * r.sp - shift + (h - 0.5) * r.sp * 0.5;
        const bob = reduce ? 0 : Math.sin(t * 1.3 + n * 1.7 + r.i * 0.6);
        const y = r.y + (hash(n + 31, r.i) - 0.5) * r.gap * 0.8 + bob * r.amp * 0.5;
        const lift = r.amp * (0.7 + 0.5 * bob);
        // a crest that rises, curls over at its leading (left) end, with a dark trough behind it
        tr.moveTo(x0 - len * 0.1, y + r.amp * 1.2); tr.bezierCurveTo(x0 + len * 0.3, y + r.amp * 2.4, x0 + len * 0.7, y + r.amp * 2.2, x0 + len * 1.1, y + r.amp * 1.1);
        hl.moveTo(x0 + len, y + r.amp * 0.3); hl.bezierCurveTo(x0 + len * 0.65, y - lift * 1.2, x0 + len * 0.25, y - lift * 1.3, x0, y - lift * 0.2);
        if (r.amp > 2.5 * S) hl.quadraticCurveTo(x0 - len * 0.08, y + lift * 0.2, x0 + len * 0.05, y + lift * 0.4);
      }
      ctx.lineWidth = r.lw * 1.5; ctx.strokeStyle = `rgba(36,88,94,${r.a * 0.45})`; ctx.stroke(tr);
      ctx.lineWidth = r.lw; ctx.strokeStyle = `rgba(222,238,234,${r.a})`; ctx.stroke(hl);
    }
  }

  // wind sheen: the lighter undersides of the grass catch the light as each gust rolls back
  function drawSheen(land, t) {
    ctx.save(); ctx.clip(land);
    for (let m = -1; m <= 4; m++) {
      const wp = Math.PI / 2 + Math.PI * 2 * m - (reduce ? 0 : t) * 2.0;
      const d = Math.exp(wp / 5.5) - 0.08;
      if (d < -0.02 || d > 1.1) continue;
      const y = H * 0.30 + d * H * 0.70, half = Math.max(3, (d + 0.08) / 5.5 * H * 0.70 * 1.3);
      const sg = ctx.createLinearGradient(0, y - half, 0, y + half);
      sg.addColorStop(0, 'rgba(236,236,196,0)'); sg.addColorStop(0.5, `rgba(236,236,196,${0.1 + 0.12 * env})`); sg.addColorStop(1, 'rgba(236,236,196,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, y - half, W, half * 2);
    }
    ctx.restore();
  }

  function render(t, dt) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    env = reduce ? 0.25 : 0.55 + 0.45 * Math.sin(t * 0.31) * Math.sin(t * 0.17 + 1);
    // the sky is far away, so it stays put while the land pans beneath it
    ctx.drawImage(skyC, 0, 0, W, H);
    const co = reduce ? 0 : (t * 24 * S) % W;
    ctx.drawImage(cloudC, co, 0, W, H); ctx.drawImage(cloudC, co - W, 0, W, H);
    ctx.lineCap = 'round';
    const p = lanes(cam), on = x => x > -W + 0.5 && x < W - 0.5;
    if (on(p.bx)) panel(p.bx, 0, () => renderBeach(t, dt, p.bx, 0));
    if (p.hx < W - 0.5) panel(p.hx, 0, () => renderHome(t, dt, p.hx, 0));
    if (on(p.mx)) panel(p.mx, 0, () => renderAbout(t, dt, p.mx, 0));
    if (on(p.lx)) {
      // The lake reaches over the meadow's left edge. At rest it shows there as a little bay with a
      // shore of its own; while it slides across, the bay's shore travels with the meadow and the
      // skies above dissolve into each other, so there is no line where they meet.
      const ov = p.lx + W - p.mx, F = LF.width / DPR, m = p.blend;
      if (m < 0.01) {
        ctx.save(); ctx.beginPath(); ctx.rect(p.lx - 0.5, -0.5, W - ov + 1, H + 1); ctx.clip();
        panel(p.lx, 0, () => renderLake(t, dt, p.lx, 0)); ctx.restore();
        if (ov > 0.5) ctx.drawImage(LF, p.lx + W - F, 0, F, H);
      } else {
        if (!seamC || seamC.width !== cv.width || seamC.height !== cv.height) { seamC = document.createElement('canvas'); seamC.width = cv.width; seamC.height = cv.height; }
        const off = seamC.getContext('2d');
        off.setTransform(1, 0, 0, 1, 0, 0); off.globalCompositeOperation = 'source-over'; off.clearRect(0, 0, seamC.width, seamC.height);
        off.setTransform(DPR, 0, 0, DPR, 0, 0); off.lineCap = 'round';
        // the lake's grass is only needed left of the bay's shore; its swans are drawn afterwards, on the water alone
        let edgeMax = 0; for (let y = LF.top; y <= H; y += 8) edgeMax = Math.max(edgeMax, LF.edge(y));
        cullR = p.mx + edgeMax; hideSwans = true;
        ctx = off; panel(p.lx, 0, () => renderLake(t, dt, p.lx, 0)); ctx = screen;
        cullR = Infinity; hideSwans = false;
        // Which part of the lake to keep. Below the meadow's hedge, the water stays solid right up to
        // the bay's shore, so no grass ever shows through it; above, the far hills and sky of the two
        // paintings dissolve into each other across the overlap.
        if (!maskC || maskC.width !== cv.width || maskC.height !== cv.height) { maskC = document.createElement('canvas'); maskC.width = cv.width; maskC.height = cv.height; }
        const mk = maskC.getContext('2d');
        mk.setTransform(1, 0, 0, 1, 0, 0); mk.clearRect(0, 0, maskC.width, maskC.height); mk.setTransform(DPR, 0, 0, DPR, 0, 0);
        const top = LF.top, reach = Math.max(1, ov * m);
        const g = mk.createLinearGradient(p.mx, 0, p.mx + reach, 0);
        for (let k = 0; k <= 6; k++) { const u = k / 6; g.addColorStop(u, `rgba(0,0,0,${(1 - u * u * (3 - 2 * u)).toFixed(3)})`); }
        mk.fillStyle = g; mk.fillRect(-1, -1, W + 2, top + 3);
        // the shore's edge is feathered a little, so the two grasses meet softly instead of along a line
        mk.filter = `blur(${Math.round(6 * S * DPR)}px)`;
        mk.fillStyle = '#000'; mk.beginPath(); mk.moveTo(-40, top - 1); mk.lineTo(p.mx + LF.edge(top), top - 1);
        for (let y = top; y <= H + 40; y += 4) mk.lineTo(p.mx + LF.edge(Math.min(y, H)), y);
        mk.lineTo(-40, H + 40); mk.closePath(); mk.fill();
        mk.filter = 'none';
        off.setTransform(1, 0, 0, 1, 0, 0); off.globalCompositeOperation = 'destination-in'; off.drawImage(maskC, 0, 0);
        off.globalCompositeOperation = 'source-over';
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(seamC, 0, 0); ctx.restore();
        // swans only where there is water: never over the meadow's grass or its far hills
        ctx.save(); ctx.beginPath(); ctx.moveTo(-1, -1); ctx.lineTo(p.mx + LF.edge(top), -1);
        for (let y = top; y <= H + 4; y += 4) ctx.lineTo(p.mx + LF.edge(y), y);
        ctx.lineTo(-1, H + 4); ctx.closePath(); ctx.clip();
        panel(p.lx, 0, () => { for (const sw of L.swans) drawSwan(sw, t); });
        ctx.restore();
        // and the same pebbly, reedy shore along its edge
        ctx.drawImage(LF.dec, p.mx, 0, F, H);
      }
    }
    if (p.lx > 0.5 && p.lx < W - 0.5) {
      // mist drifts across the join between the lake and the clouds, fading as either settles
      ctx.save(); ctx.globalAlpha = clamp(Math.min(p.lx, W - p.lx) / (W * 0.15), 0, 1);
      const f = ctx.createLinearGradient(p.lx - W * 0.22, 0, p.lx + W * 0.22, 0);
      f.addColorStop(0, 'rgba(244,244,238,0)'); f.addColorStop(0.42, 'rgba(244,244,238,0.97)'); f.addColorStop(0.58, 'rgba(244,244,238,0.97)'); f.addColorStop(1, 'rgba(244,244,238,0)');
      ctx.fillStyle = f; ctx.fillRect(p.lx - W * 0.22, 0, W * 0.44, H); ctx.restore();
    }
    renderAir(t, dt);
    mouse.vx *= Math.pow(0.02, dt);
  }
  function panel(ox, oy, fn) {
    ctx.save(); ctx.translate(ox, oy);
    ctx.beginPath(); ctx.rect(-0.5, -0.5, W + 1, H + 1); ctx.clip();
    fn(); ctx.restore();
  }
  function renderLake(t, dt, ox, oy) {
    ctx.drawImage(lakeC, 0, 0, W, H);
    const co = reduce ? 0 : (t * 24 * S) % W;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H * 0.56); ctx.clip();
    ctx.drawImage(cloudC, co, 0, W, H); ctx.drawImage(cloudC, co - W, 0, W, H); ctx.restore();
    for (const r of L.ripples) {
      const a = Math.pow(Math.max(0, Math.sin(t * r.sp + r.ph)), 3) * 0.4;
      if (a < 0.02) continue;
      ctx.strokeStyle = `rgba(236,242,240,${a})`; ctx.lineWidth = r.w;
      ctx.beginPath(); ctx.moveTo(r.x - r.len / 2, r.y); ctx.lineTo(r.x + r.len / 2, r.y); ctx.stroke();
    }
    if (!hideSwans) for (const sw of L.swans) drawSwan(sw, t);
    drawSheen(L.land, t);
    drawGrass(lakeBuckets, t, dt, ox, oy);
  }
  function renderBeach(t, dt, ox, oy) {
    ctx.drawImage(fieldC, 0, 0, W, H);
    const co = reduce ? 0 : (t * 24 * S) % W;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H * 0.5); ctx.clip();
    ctx.drawImage(cloudC, co, 0, W, H); ctx.drawImage(cloudC, co - W, 0, W, H); ctx.restore();
    drawSheen(F.land, t);
    drawGrass(fieldBuckets, t, dt, ox, oy);
  }
  function renderAbout(t, dt, ox, oy) {
    ctx.drawImage(aboutC, 0, 0, W, H);
    drawSheen(A.land, t);
    drawGrass(aboutBuckets, t, dt, ox, oy);
    for (const c of A.cows) drawCalf(c, t);
    drawHearts(dt);
  }

  function renderHome(t, dt, ox, oy) {
    const g = G;
    ctx.drawImage(seaC, 0, 0, W, H);
    drawWaves(t);
    for (const s of glints) {
      const a = Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 4) * 0.45;
      if (a < 0.02) continue;
      ctx.strokeStyle = `rgba(240,248,244,${a})`; ctx.lineWidth = s.w;
      ctx.beginPath(); ctx.moveTo(s.x - s.len / 2, s.y); ctx.lineTo(s.x + s.len / 2, s.y); ctx.stroke();
    }
    // breakers: dashed lines of foam that roll in toward the foot of the cliffs and fade
    for (let j = 0; j < 3; j++) {
      const p = ((reduce ? 0.3 : t * 0.12) + j / 3) % 1;
      const a = Math.sin(Math.PI * p) * 0.65;
      ctx.strokeStyle = `rgba(246,250,247,${a * 0.8})`;
      ctx.setLineDash([(12 + j * 5) * S, (6 + j * 2) * S]);
      ctx.beginPath();
      g.shore.forEach((sp, k) => {
        const off = sp.w * (1 + (1 - p) * 3.2);
        const wob = Math.sin(k * 0.5 + j * 2 + (reduce ? 0 : t)) * sp.w * 0.15;
        const px = sp.x + off + wob, py = sp.y + (off + wob) * 0.22;
        sp.start ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      });
      ctx.lineWidth = 3 * S; ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.drawImage(sceneC, 0, 0, W, H);
    drawSheen(g.land, t);

    // surf surges against the chalk and slides back, sweeping along the shore
    for (const s of surf) {
      const p = 0.5 + 0.5 * Math.sin((reduce ? 0 : t) * 0.9 - s.k * 0.16);
      const a = 0.25 + 0.55 * p * p;
      const dx = -s.run * p * p;
      ctx.strokeStyle = `rgba(248,251,248,${a})`; ctx.lineWidth = s.w;
      ctx.beginPath(); ctx.moveTo(s.x + dx - s.len / 2, s.y + dx * 0.22); ctx.lineTo(s.x + dx + s.len / 2, s.y + dx * 0.22 + s.len * 0.1); ctx.stroke();
    }


    drawGrass(buckets, t, dt, ox, oy);
    ctx.drawImage(slopeC, 0, 0, W, H);
  }

  // gulls, drifting mist and wind lines belong to the air, not to either painting
  function renderAir(t, dt) {
    // gulls
    ctx.strokeStyle = 'rgba(58,66,70,0.75)';
    for (const b of gulls) {
      if (!reduce) { b.x += (b.sp + env * 20 * S) * dt; if (b.x > W + 30) { b.x = -30; b.y = H * rand(b.lo, b.hi); } }
      // steady flapping, with the odd short glide
      const burst = 0.5 + 0.5 * Math.sin(t * 0.7 + b.ph * 3);
      const f = Math.sin(t * b.fr * 3.2 + b.ph) * (burst > 0.15 ? 1 : 0.2);
      const by = b.y + Math.sin(t * 0.6 + b.ph) * 6 * S - f * b.s * 0.12, s = b.s;
      const tipY = by - s * 0.75 * f, elbowY = by - s * 0.35 * (0.4 + f * 0.8);
      ctx.lineWidth = 1.6 * S;
      ctx.beginPath(); ctx.moveTo(b.x - s, tipY);
      ctx.quadraticCurveTo(b.x - s * 0.45, elbowY, b.x, by);
      ctx.quadraticCurveTo(b.x + s * 0.45, elbowY, b.x + s, tipY);
      ctx.stroke();
    }

    for (const m of mists) {
      if (!reduce) { m.x += m.sp * (0.6 + env) * dt; if (m.x - m.rx > W) m.x = -m.rx; }
      ctx.save(); ctx.translate(m.x, m.y); ctx.scale(m.rx, m.ry);
      ctx.fillStyle = mistGrad; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }

    // wind lines
    if (!reduce) {
      ctx.lineWidth = 1.2 * S;
      for (let i = 0; i < streaks.length; i++) {
        const k = streaks[i];
        k.life += dt; k.x += k.sp * (0.6 + env) * dt;
        if (k.life > k.max) { streaks[i] = newStreak(false); continue; }
        const fade = Math.sin(Math.PI * k.life / k.max);
        ctx.strokeStyle = `rgba(252,252,246,${0.36 * fade})`;
        ctx.beginPath();
        for (let j = 0; j <= 12; j++) {
          const px = k.x - k.len * (j / 12);
          const py = k.y + Math.sin(px * 0.011 + k.ph) * k.amp;
          j ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.stroke();
      }
    }
  }

  let cullR = Infinity, hideSwans = false;   // set while the lake is drawn under the meadow's edge
  function drawGrass(bks, t, dt, ox, oy) {
    const Rr = 130 * S, R2 = Rr * Rr, mx = mouse.x - ox, my = mouse.y - oy, act = mouse.active;
    const mvx = mouse.vx;
    // only the blades that can be seen are moved and drawn: while two paintings share the screen,
    // the parts that have slid away (or are hidden under the other painting) cost nothing
    const xl = -ox - 140 * S, xr = Math.min(W, cullR) - ox + 140 * S;
    for (const bk of bks) {
      ctx.fillStyle = bk.col; ctx.beginPath();
      for (const bl of bk.list) {
        if (bl.x < xl || bl.x > xr) continue;
        let force = 0;
        if (act) {
          const dx = bl.x - mx, dy = bl.y - bl.h * 0.6 - my, d2 = dx * dx + dy * dy;
          const sc = 0.3 + 0.7 * bl.d, rr = R2 * sc * sc;
          if (d2 < rr) {
            let f = 1 - Math.sqrt(d2 / rr); f *= f;
            force = (dx >= 0 ? 1 : -1) * f * 75 + mvx * f * 0.05;
          }
        }
        const target = windAt(bl, t) * bl.flex * (0.9 + 0.1 * bl.d) + 0.05 * Math.sin(t * 5 + bl.ph) * env;
        bl.v += (55 * (target - bl.b) - 7 * bl.v + force) * dt;
        bl.b = clamp(bl.b + bl.v * dt, -1.3, 1.3);
        const a = bl.b, h = bl.h, w = bl.w;
        const tx = bl.x + Math.sin(a) * h, ty = bl.y - Math.cos(a) * h;
        const cx = bl.x + Math.sin(a * 0.45) * h * 0.55, cy = bl.y - Math.cos(a * 0.45) * h * 0.55;
        ctx.moveTo(bl.x - w / 2, bl.y);
        ctx.quadraticCurveTo(cx - w * 0.3, cy, tx, ty);
        ctx.quadraticCurveTo(cx + w * 0.3, cy, bl.x + w / 2, bl.y);
      }
      ctx.fill();
    }
  }

  // ---------- setup ----------
  function grain() {
    const c = document.createElement('canvas'); c.width = c.height = 180;
    const x = c.getContext('2d'), img = x.createImageData(180, 180), r = rng(5);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 195 + r() * 60; img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v - 5; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    document.getElementById('grain').style.backgroundImage = `url(${c.toDataURL()})`;
  }

  function setup() {
    W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
    S = clamp(Math.min(H / 900, W / 700), 0.45, 1.6);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    R = rng(7);
    G = buildGeo();
    skyC = paintSky(); cloudC = paintClouds(); seaC = paintSea(); sceneC = paintScene(); slopeC = paintSlope();
    buckets = makeBlades(G.land); makeAmbient();
    A = buildAbout(); aboutC = paintAbout();
    L = buildLake(); lakeC = paintLake(); LF = lakeFade(); F = buildField(); fieldC = paintField();
    fieldBuckets = makeBlades(F.land);
    // shorter grass on the bank, kept back from the water so the pebbly shore shows
    lakeBuckets = makeBlades(L.land, x => 0.55, (x, y) => x > L.shore(y) - (10 + 70 * G.depth(y)) * S);
    // the meadow is grazed short, growing back to full height toward the clifftop
    aboutBuckets = makeBlades(A.land, x => { const u = clamp((x - W * 0.5) / (W * 0.45), 0, 1); return lerp(0.5, 1, u * u * (3 - 2 * u)); },
      (x, y) => x > A.gate.x0 - W * 0.01 && x < W * 0.93 && y > A.gate.base - A.gate.h * 1.3 && y < A.gate.base + H * 0.012);
  }

  // ---------- pages ----------
  const pages = ['about', 'journal', 'contact', ...[...document.querySelectorAll('.cowpop.wide')].map(el => el.id.slice(5))];
  function showPage(focus = true) {
    const id = location.hash.slice(1);
    for (const p of pages) document.getElementById('page-' + p).hidden = p !== id;
    document.querySelectorAll('nav a').forEach(a => {
      if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const open = pages.includes(id) && document.getElementById('page-' + id);
    if (open && open.classList.contains('wide')) sizeWideCards();
    if (id === 'about') sizeAbout();
    if (open && focus) open.querySelector('.close').focus({ preventScroll: true });
  }
  function closePage() { if (location.hash) history.pushState(null, '', location.pathname + location.search); showPage(); }
  document.querySelectorAll('.sheet .close, .cowpop .close').forEach(b => b.addEventListener('click', closePage));
  // the song: the full instrumental from YouTube, looped, from a player kept out of sight.
  // The button pauses and plays it.
  const SONG = 'Hl9ccwb9CzU';
  const tune = document.getElementById('tune'), player = document.getElementById('player'), tuneIcon = document.getElementById('tune-icon');
  let yt = null, ytWanted = false;
  const setPlaying = on => {
    tune.setAttribute('aria-expanded', String(on));
    tuneIcon.innerHTML = on ? '&#10074;&#10074;' : '&#9834;';
    tune.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + 'Someday We Will Dream About Today');
  };
  const songFailed = () => {
    player.classList.add('failed');
    player.innerHTML = '<p class="fallback">This song can&rsquo;t play here. <a href="https://www.youtube.com/watch?v=' + SONG + '" target="_blank" rel="noopener">Listen on YouTube</a></p>';
  };
  // Browsers never let a page play sound before the visitor interacts with it. So the song
  // starts straight away with the sound off, and the sound comes on at the first click,
  // tap or key press anywhere.
  let heard = false;
  function makePlayer() {
    yt = new YT.Player('yt', {
      videoId: SONG, width: 200, height: 200,
      playerVars: { autoplay: 1, mute: 1, loop: 1, playlist: SONG, playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: e => { e.target.setVolume(70); if (heard) e.target.unMute(); else e.target.mute(); e.target.playVideo(); },
        onStateChange: e => { if (e.data === YT.PlayerState.PLAYING) setPlaying(true); else if (e.data === YT.PlayerState.PAUSED) setPlaying(false); },
        onError: songFailed,
      },
    });
  }
  let ytApi = null;
  const loadApi = () => ytApi || (ytApi = new Promise((ok, fail) => {
    if (window.YT && YT.Player) return ok();
    window.onYouTubeIframeAPIReady = ok;
    const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; sc.onerror = fail;
    document.head.appendChild(sc);
  }));
  function startSong() {
    if (ytWanted) return;
    ytWanted = true;
    loadApi().then(makePlayer, songFailed);
  }
  startSong();
  const soundOn = () => {
    heard = true;
    if (yt && yt.unMute) { yt.unMute(); yt.setVolume(70); yt.playVideo(); }
  };
  tune.addEventListener('click', () => {
    if (!yt || !yt.getPlayerState) return;
    if (!heard) return soundOn();
    if (yt.getPlayerState() === YT.PlayerState.PLAYING) yt.pauseVideo(); else { yt.playVideo(); setPlaying(true); }
  });
  const firstTouch = e => {
    for (const ev of ['pointerdown', 'keydown', 'touchend']) removeEventListener(ev, firstTouch, true);
    if (e.target.closest && e.target.closest('#tune')) return;
    soundOn();
  };
  for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, firstTouch, true);
  // the loading screen: clouds drift in from the edges until they cover everything; once the
  // page is ready a click (or Enter) starts the song and the clouds drift apart again
  const clouds = document.getElementById('clouds'), enter = document.getElementById('enter');
  document.documentElement.classList.add('locked'); scrollTo(0, 0);
  const puffs = [];
  for (let i = 0; i < 26; i++) {
    const el = document.createElement('div'); el.className = 'puff';
    const size = rand(38, 70), fx = rand(-10, 90), fy = rand(-10, 90);
    const ang = Math.atan2(fy - 40, fx - 40) + rand(-0.5, 0.5), far = rand(90, 130);
    el.style.width = el.style.height = size + 'vmax';
    el.style.left = `calc(${fx}vw - ${size / 2}vmax)`; el.style.top = `calc(${fy}vh - ${size / 2}vmax)`;
    const from = `translate(${(Math.cos(ang) * far).toFixed(1)}vmax, ${(Math.sin(ang) * far).toFixed(1)}vmax)`;
    el.style.transform = reduce ? 'none' : from; el.style.transitionDelay = (reduce ? 0 : rand(0, 0.9)).toFixed(2) + 's';
    clouds.firstElementChild.appendChild(el); puffs.push([el, ang]);
  }
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const [el] of puffs) el.style.transform = 'none'; }));
  setTimeout(() => clouds.classList.add('covered'), reduce ? 0 : 1200);
  const loaded = new Promise(ok => document.readyState === 'complete' ? ok() : addEventListener('load', ok, { once: true }));
  // While it loads, a swan like the ones on the lake swims round and round a little pond, and a
  // thin bar underneath fills up with how far along the page is.
  const pond = document.getElementById('pond'), pc = pond.getContext('2d');
  const bar = clouds.querySelector('.bar i'), pct = clouds.querySelector('.pct');
  // the bar starts as the clouds close in, and takes at least three seconds to fill
  const t0 = performance.now() + (reduce ? 0 : 1200), fill = reduce ? 0 : 3000, rings = [];
  let shown = 0, allDone = false, lastT = performance.now(), lastRing = 0, th = Math.PI / 2;
  Promise.all([loaded, new Promise(ok => setTimeout(ok, reduce ? 0 : 4200))]).then(() => { allDone = true; });
  function progress(now) {
    const timeP = fill ? clamp((now - t0) / fill, 0, 1) : 1;
    if (allDone) return 1;
    if (document.readyState === 'complete') return Math.min(timeP, 0.97);
    const imgs = [...document.images], done = imgs.filter(i => i.complete).length / Math.max(1, imgs.length);
    return Math.min(timeP, 0.3 + 0.6 * done);
  }
  function swim(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    const goal = progress(now);
    shown = reduce ? goal : Math.min(goal, shown + Math.max(0.12 * dt, (goal - shown) * (1 - Math.exp(-dt * 3))));
    if (allDone && 1 - shown < 0.004) shown = 1;
    bar.style.transform = `scaleX(${shown.toFixed(3)})`; pct.textContent = Math.round(shown * 100) + '%';
    const cw = pond.clientWidth, ch = pond.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (pond.width !== Math.round(cw * dpr)) { pond.width = Math.round(cw * dpr); pond.height = Math.round(ch * dpr); }
    pc.setTransform(dpr, 0, 0, dpr, 0, 0); pc.clearRect(0, 0, cw, ch);
    const cx = cw / 2, cy = ch * 0.58, rx = cw * 0.28, ry = ch * 0.2;
    // the pond: soft still water
    pc.save(); pc.translate(cx, cy); pc.scale(rx * 1.4, ry * 1.8);
    const wg = pc.createRadialGradient(0, 0, 0, 0, 0, 1);
    wg.addColorStop(0, 'rgba(150,170,170,0.42)'); wg.addColorStop(0.65, 'rgba(150,170,170,0.28)'); wg.addColorStop(1, 'rgba(150,170,170,0)');
    pc.fillStyle = wg; pc.beginPath(); pc.arc(0, 0, 1, 0, Math.PI * 2); pc.fill(); pc.restore();
    // round and round it goes at an easy pace
    if (!reduce) th += dt * 0.9;
    const x = cx + Math.cos(th) * rx, y = cy + Math.sin(th) * ry, dir = -Math.sin(th) >= 0 ? 1 : -1;
    // now and then a soft ring spreads out from where it is
    if (!reduce && now - lastRing > 900) { rings.push({ x, y, b: now }); lastRing = now; }
    pc.lineWidth = 1;
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i], age = (now - r.b) / 2400;
      if (age >= 1) { rings.splice(i, 1); continue; }
      const rad = 4 + Math.pow(age, 0.6) * cw * 0.09;
      pc.strokeStyle = `rgba(96,122,124,${(0.3 * (1 - age)).toFixed(3)})`;
      pc.beginPath(); pc.ellipse(r.x, r.y + 1, rad, rad * 0.3, 0, 0, Math.PI * 2); pc.stroke();
    }
    // the same swan as on the lake, with its little wake, a touch bigger nearer the front
    const Ls = ch * 0.42 * (0.85 + 0.15 * (Math.sin(th) + 1) / 2), yy = y + (reduce ? 0 : Math.sin(now / 760) * Ls * 0.015);
    pc.strokeStyle = 'rgba(232,238,236,0.6)'; pc.lineWidth = Math.max(0.8, Ls * 0.03); pc.lineCap = 'round';
    for (const k of [-1, 1]) { pc.beginPath(); pc.moveTo(x - dir * Ls * 0.4, yy + 1); pc.lineTo(x - dir * Ls * 1.6, yy + k * Ls * 0.12 + 2); pc.stroke(); }
    swanShape(pc, x, yy, Ls, dir);
    if (shown >= 1 && !clouds.classList.contains('ready')) { clouds.classList.add('ready'); enter.disabled = false; enter.focus({ preventScroll: true }); }
    if (clouds.isConnected) requestAnimationFrame(swim);
  }
  requestAnimationFrame(swim);
  function begin() {
    if (!clouds.classList.contains('ready') || clouds.classList.contains('leave')) return;
    soundOn();
    for (const [el, ang] of puffs) { el.style.transitionDelay = rand(0, 0.4).toFixed(2) + 's'; el.style.transform = `translate(${(Math.cos(ang) * 140).toFixed(1)}vmax, ${(Math.sin(ang) * 140).toFixed(1)}vmax)`; }
    clouds.classList.add('leave'); document.documentElement.classList.remove('locked');
    setTimeout(() => clouds.remove(), 2600);
  }
  clouds.addEventListener('click', begin);

  // the snapshots open up big when clicked
  const zoom = document.getElementById('zoom'), zoomImg = zoom.querySelector('img');
  const closeZoom = () => { zoom.hidden = true; };
  document.querySelectorAll('.snap img, .shots img, .shot img').forEach(im => {
    im.tabIndex = 0; im.setAttribute('role', 'button');
    const open = () => { zoomImg.src = im.dataset.full || im.src; zoomImg.alt = im.alt; zoom.hidden = false; zoom.querySelector('.zoom-close').focus({ preventScroll: true }); };
    im.addEventListener('click', open);
    im.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  zoom.addEventListener('click', closeZoom);
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!zoom.hidden) closeZoom(); else closePage(); });
  const RABBIT = 'M93 22C92 18 89 15 84 14C80 10 70 3 60 2C66 6 72 11 76 15C68 14 58 10 46 11C34 12 26 15 21 21C18 25 18 29 20 31C14 34 6 37 1 40C6 41 13 40 20 37C28 38 40 39 52 37C60 37 68 37 76 40C80 41 85 43 88 43C84 40 78 37 74 34C78 32 82 29 86 28C89 27 92 25 93 22Z';
  // the little charms round the About pop-up, drawn in wax crayon: black, white and a little red
  function paintCharms() {
    const ink = '#211d1b', red = '#c0392b', paper = '#fdfbf6';
    const scale = Math.max(2, devicePixelRatio || 1);
    // each line goes down a few times, slightly off, like a crayon
    const crayon = (k, draw, col, w, passes = 4) => {
      for (let i = 0; i < passes; i++) {
        k.save(); k.translate(rand(-0.5, 0.5), rand(-0.5, 0.5)); k.globalAlpha = rand(0.45, 0.75);
        k.strokeStyle = col; k.lineWidth = w * rand(0.6, 1); k.beginPath(); draw(k); k.stroke(); k.restore();
      }
    };
    // a patch filled in with scribbles
    const scribble = (k, draw, col, w, gap = 1.6) => {
      k.save(); k.beginPath(); draw(k); k.clip();
      k.fillStyle = col; k.globalAlpha = 0.75; k.fill();
      k.globalAlpha = 0.5; k.strokeStyle = col; k.lineWidth = w;
      for (let i = -60; i < 160; i += gap) { k.beginPath(); k.moveTo(i, -10); k.lineTo(i + 30 + rand(-3, 3), 170); k.stroke(); }
      k.restore();
    };
    const grain = (k, w, h) => {
      k.save(); k.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < w * h * 0.12; i++) { k.fillStyle = `rgba(0,0,0,${rand(0.15, 0.6)})`; k.fillRect(rand(0, w), rand(0, h), 0.6, 0.6); }
      k.restore();
    };
    const ell = (cx, cy, rx, ry, a = 0) => k => k.ellipse(cx, cy, rx, ry, a, 0, Math.PI * 2);
    // a round little cow, side on, facing right, with a big snout: drawn in a 120 x 90 box
    const cow = k => {
      const body = k => k.roundRect(14, 30, 76, 36, 17), head = ell(96, 42, 20, 17);
      k.fillStyle = paper;
      for (const lx of [24, 36, 68, 80]) k.fillRect(lx - 4, 56, 8, 26);
      k.beginPath(); body(k); k.fill(); k.beginPath(); head(k); k.fill();
      k.beginPath(); ell(79, 31, 7, 4, -0.5)(k); ell(114, 30, 7, 4, 0.5)(k); k.fill();
      k.save(); k.beginPath(); body(k); k.clip();
      for (const [x, y, rx, ry] of [[30, 38, 11, 8], [60, 60, 9, 7], [72, 33, 6, 5]]) scribble(k, ell(x, y, rx, ry, 0.4), ink, 1.2);
      k.restore();
      k.save(); k.beginPath(); head(k); k.clip(); scribble(k, ell(84, 32, 9, 8, 0.3), ink, 1.2); k.restore();
      for (const lx of [24, 36, 68, 80]) scribble(k, k => k.rect(lx - 4.5, 77, 9, 6), ink, 1);
      crayon(k, k => { for (const lx of [24, 36, 68, 80]) { k.moveTo(lx - 4, 60); k.lineTo(lx - 4, 82); k.moveTo(lx + 4, 60); k.lineTo(lx + 4, 82); } }, ink, 1.8);
      crayon(k, body, ink, 2.2); crayon(k, head, ink, 2.2);
      crayon(k, k => { ell(79, 31, 7, 4, -0.5)(k); }, ink, 1.8); crayon(k, k => { ell(114, 30, 7, 4, 0.5)(k); }, ink, 1.8);
      crayon(k, k => { k.moveTo(89, 27); k.quadraticCurveTo(88, 21, 92, 21); k.moveTo(103, 26); k.quadraticCurveTo(105, 20, 101, 20); }, ink, 1.8);
      k.fillStyle = paper; k.beginPath(); ell(100, 49, 11, 7.5)(k); k.fill();
      crayon(k, ell(100, 49, 11, 7.5), ink, 2);
      k.fillStyle = ink; for (const [x, y, r] of [[96, 49, 1.6], [104, 49, 1.6], [90, 39, 1.8], [108, 38, 1.8]]) { k.beginPath(); k.arc(x, y, r, 0, Math.PI * 2); k.fill(); }
      crayon(k, k => { k.moveTo(14, 40); k.quadraticCurveTo(6, 50, 8, 64); }, ink, 1.8);
      scribble(k, ell(8, 66, 2.6, 4), ink, 1);
      crayon(k, k => { k.moveTo(38, 66); k.quadraticCurveTo(44, 74, 50, 66); }, ink, 1.6);
    };
    const heartPath = k => {
      k.moveTo(50, 84); k.bezierCurveTo(22, 64, 6, 48, 8, 30); k.bezierCurveTo(10, 12, 36, 6, 50, 26);
      k.bezierCurveTo(64, 6, 90, 12, 92, 30); k.bezierCurveTo(94, 48, 78, 64, 50, 84); k.closePath();
    };
    const painters = {
      heart: [100, 92, k => {
        crayon(k, heartPath, red, 2.6);
        // a cow's face, a bit smug
        const head = ell(50, 47, 21, 16);
        k.fillStyle = paper; k.beginPath(); head(k); ell(26, 40, 7, 4, -0.4)(k); ell(74, 40, 7, 4, 0.4)(k); k.fill();
        k.save(); k.beginPath(); head(k); k.clip(); scribble(k, ell(38, 40, 10, 8, 0.4), ink, 1.1); k.restore();
        crayon(k, head, ink, 2); crayon(k, ell(26, 40, 7, 4, -0.4), ink, 1.6); crayon(k, ell(74, 40, 7, 4, 0.4), ink, 1.6);
        crayon(k, k => { k.moveTo(42, 32); k.quadraticCurveTo(40, 25, 44, 25); k.moveTo(58, 32); k.quadraticCurveTo(60, 25, 56, 25); }, ink, 1.6);
        k.fillStyle = paper; k.beginPath(); ell(50, 54, 12, 7.5)(k); k.fill(); crayon(k, ell(50, 54, 12, 7.5), ink, 1.9);
        k.fillStyle = ink; for (const x of [46, 54]) { k.beginPath(); k.arc(x, 54, 1.5, 0, Math.PI * 2); k.fill(); }
        crayon(k, k => { k.moveTo(38, 43); k.lineTo(44, 44); k.moveTo(56, 44); k.lineTo(62, 43); }, ink, 1.8);
      }],
      balloon: [100, 150, k => {
        scribble(k, ell(56, 34, 23, 26), red, 1.4, 2.2);
        crayon(k, ell(56, 34, 23, 26), red, 2.2);
        crayon(k, k => { k.moveTo(56, 60); k.bezierCurveTo(50, 76, 62, 88, 54, 104); }, red, 1.2, 3);
        k.save(); k.translate(-6, 68); k.scale(0.85, 0.85); cow(k); k.restore();
      }],
      bunny: [100, 48, k => {
        // a wild rabbit mid-leap: brown fur darker along the back, a pale belly, white scut
        const body = new Path2D(RABBIT);
        // white fur with black patches, like the cows: dark ears and eye patch, a patch on the back
        const g = k.createLinearGradient(0, 2, 0, 44); g.addColorStop(0, '#fdfbf7'); g.addColorStop(0.7, '#f1ece4'); g.addColorStop(1, '#d9d2c8');
        k.fillStyle = g; k.fill(body);
        k.save(); k.clip(body);
        k.fillStyle = '#26211f';
        for (const [px, py, rx, ry, a] of [[66, 8, 13, 6, 0.55], [83, 18, 6, 5, 0.3], [40, 16, 11, 7, -0.1], [30, 20, 7, 6, 0.4], [50, 21, 6, 4, 0]]) { k.beginPath(); k.ellipse(px, py, rx, ry, a, 0, Math.PI * 2); k.fill(); }
        for (let i = 0; i < 220; i++) {
          const fx = rand(0, 95), fy = rand(0, 44);
          k.strokeStyle = R() < 0.5 ? 'rgba(120,110,104,0.22)' : 'rgba(255,255,255,0.3)';
          k.lineWidth = 0.5; k.beginPath(); k.moveTo(fx, fy); k.lineTo(fx - 2.2, fy + rand(-0.4, 0.6)); k.stroke();
        }
        k.restore();
        k.strokeStyle = 'rgba(60,44,36,0.6)'; k.lineWidth = 0.7; k.stroke(body);
        k.fillStyle = '#fbf8f2'; k.beginPath(); k.arc(19, 22, 4.2, 0, Math.PI * 2); k.fill();
        k.fillStyle = '#0e0b0a'; k.beginPath(); k.arc(84, 19, 1.7, 0, Math.PI * 2); k.fill();
        k.fillStyle = 'rgba(255,255,255,0.8)'; k.beginPath(); k.arc(84.5, 18.4, 0.5, 0, Math.PI * 2); k.fill();
        k.strokeStyle = 'rgba(235,225,210,0.6)'; k.lineWidth = 0.6; k.beginPath(); k.arc(84, 19, 2.4, 0, Math.PI * 2); k.stroke();
        k.fillStyle = 'rgba(214,140,146,0.9)'; k.beginPath(); k.arc(92.5, 22, 1, 0, Math.PI * 2); k.fill();
      }],
    };
    document.querySelectorAll('canvas[data-charm]').forEach(cv => {
      const [w, h, fn] = painters[cv.dataset.charm];
      cv.width = w * scale; cv.height = h * scale;
      const k = cv.getContext('2d'); k.scale(scale, scale); k.lineCap = 'round'; k.lineJoin = 'round';
      fn(k); grain(k, w, h);
    });
  }

  // a scroll, as in cut paper or wrought iron: a gentle stem that winds into a spiral
  function curl(x0, y0, x1, y1, bend, r, turns, dir) {
    const mx = (x0 + x1) / 2 - (y1 - y0) * bend, my = (y0 + y1) / 2 + (x1 - x0) * bend;
    let d = `M${x0} ${y0}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x1} ${y1}`;
    const a0 = Math.atan2(y1 - my, x1 - mx) - dir * Math.PI / 2;
    const cx = x1 - r * Math.cos(a0), cy = y1 - r * Math.sin(a0), n = Math.round(turns * 40);
    for (let i = 1; i <= n; i++) {
      const f = i / n, a = a0 + dir * f * turns * Math.PI * 2, rr = r * (1 - 0.75 * f);
      d += `L${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
    }
    return d;
  }
  const mirrors = (id, w, h, both = true) => `<use href="#${id}"/><use href="#${id}" transform="matrix(-1 0 0 1 ${w} 0)"/>` +
    (both ? `<use href="#${id}" transform="matrix(1 0 0 -1 0 ${h})"/><use href="#${id}" transform="matrix(-1 0 0 -1 ${w} ${h})"/>` : '');
  // the About card: a white paper doily with a mesh of tiny holes, swirls laid over it, a plain
  // panel in the middle and cut filigree rising above and below
  // w and h are the card's size in its own units (the About card is 600 x 420); the lace border
  // keeps its width while a bigger card stretches, and the centre ornaments stay centred.
  function laceCard(w = 600, h = 420, id = '') {
    const X0 = 40, X1 = w - 40, Y0 = 72, Y1 = h - 72, PX0 = 120, PX1 = w - 120, PY0 = 112, PY1 = h - 112, dx = w / 2 - 300, ex = w - 600;
    let picots = '';
    for (let x = X0; x <= X1; x += 10) picots += `<circle cx="${x}" cy="${Y0}" r="4.5"/><circle cx="${x}" cy="${Y1}" r="4.5"/>`;
    for (let y = Y0 + 10; y < Y1; y += 10) picots += `<circle cx="${X0}" cy="${y}" r="4.5"/><circle cx="${X1}" cy="${y}" r="4.5"/>`;
    let pin = '';
    for (let x = X0; x <= X1; x += 10) pin += `<circle cx="${x}" cy="${Y0 - 1}" r="1.4"/><circle cx="${x}" cy="${Y1 + 1}" r="1.4"/>`;
    for (let y = Y0 + 10; y < Y1; y += 10) pin += `<circle cx="${X0 - 1}" cy="${y}" r="1.4"/><circle cx="${X1 + 1}" cy="${y}" r="1.4"/>`;
    const swirls = [curl(48, 80, 92, 104, -0.25, 9, 1.2, 1), curl(128, 80, 160, 104, 0.25, 7, 1.15, -1), curl(196, 80, 228, 104, 0.25, 7, 1.15, -1),
      curl(296 + dx, 104, 262 + dx, 84, 0.2, 7, 1.15, 1), curl(48, 128, 84, 150, 0.2, 9, 1.15, -1), curl(48, 196, 86, 178, -0.2, 9, 1.15, 1), curl(112, 210, 92, 196, 0, 6, 1, -1)].join('');
    const crown = [curl(300 + dx, 74, 320 + dx, 34, -0.3, 12, 1.15, -1), curl(332 + dx, 74, 374 + dx, 30, 0.25, 14, 1.2, 1), curl(396 + dx, 74, 440 + dx, 38, 0.2, 12, 1.15, 1),
      curl(460 + dx, 74, 500 + dx, 50, 0.2, 10, 1.1, 1), curl(524 + ex, 74, 556 + ex, 56, 0.15, 8, 1.1, 1), curl(562 + ex, 116, 588 + ex, 96, 0.3, 8, 1.1, -1),
      curl(562 + ex, 168, 590 + ex, 184, -0.3, 8, 1.1, 1), curl(374 + dx, 30, 420 + dx, 14, -0.15, 6, 1, 1)].join('');
    return `<svg viewBox="0 0 ${w} ${h}"><defs>
      <pattern id="mesh${id}" width="4.6" height="4.6" patternUnits="userSpaceOnUse"><circle cx="2.3" cy="2.3" r="1.15" fill="#000"/></pattern>
      <path id="sw${id}" d="${swirls}"/><path id="cr${id}" d="${crown}"/>
      <mask id="lace${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}">
        <g fill="#fff"><rect x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}"/>${picots}</g>
        <rect x="${X0 + 9}" y="${Y0 + 9}" width="${X1 - X0 - 18}" height="${Y1 - Y0 - 18}" fill="url(#mesh${id})"/>
        <g fill="#000">${pin}</g>
        <rect x="${PX0 - 9}" y="${PY0 - 9}" width="${PX1 - PX0 + 18}" height="${PY1 - PY0 + 18}" rx="10" fill="#fff"/>
        <g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round">${mirrors('sw' + id, w, h)}</g>
      </mask></defs>
      <rect width="${w}" height="${h}" fill="#fbfaf5" mask="url(#lace${id})"/>
      <g fill="none" stroke="#fbfaf5" stroke-width="6" stroke-linecap="round">${mirrors('cr' + id, w, h)}</g>
      <rect x="${PX0 - 2}" y="${PY0 - 2}" width="${PX1 - PX0 + 4}" height="${PY1 - PY0 + 4}" rx="6" fill="none" stroke="rgba(120,110,95,0.18)"/>
    </svg>`;
  }
  // Size the big pop-ups to the screen: as wide as fits (up to 820px) and as tall as fits under
  // the menu, with the lace drawn at the About card's scale, or finer on a narrow phone.
  function sizeWideCards() {
    const cw = Math.min(innerWidth - 20, 880), most = Math.max(340, Math.min(innerHeight - 112, cw * 1.9));
    const k = Math.max(600 / 640, 760 / cw), w = Math.round(cw * k);
    const pct = v => (v * 100).toFixed(2) + '%';
    document.querySelectorAll('.cowpop.wide').forEach((pop, i) => {
      if (pop.hidden) return;
      const st = pop.style, set = ch => {
        const h = Math.round(ch * k);
        st.setProperty('--cw', cw + 'px'); st.setProperty('--ar', `${w} / ${h}`);
        st.setProperty('--pl', pct(120 / w)); st.setProperty('--pr', pct(120 / w));
        st.setProperty('--pt', pct(112 / h)); st.setProperty('--pb', pct(112 / h));
        return h;
      };
      set(most);
      // then shrink the card to its words, so a short entry gets a smaller card
      const sc = pop.querySelector('.pop-scroll'); sc.style.height = 'auto';
      const need = sc.offsetHeight + 2 * 112 / k + 4; sc.style.height = '';
      const h = set(Math.min(most, Math.max(Math.min(most, 360), need)));
      pop.querySelector('[data-lace]').innerHTML = laceCard(w, h, 'w' + i);
    });
  }
  // a little lace doily to tuck behind a snapshot
  function doily(id) {
    let edge = '';
    for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; edge += `<circle cx="${(100 + 92 * Math.cos(a)).toFixed(1)}" cy="${(70 + 62 * Math.sin(a)).toFixed(1)}" r="7"/>`; }
    let petals = '';
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; petals += curl(+(100 + 60 * Math.cos(a)).toFixed(1), +(70 + 40 * Math.sin(a)).toFixed(1), +(100 + 78 * Math.cos(a + 0.2)).toFixed(1), +(70 + 52 * Math.sin(a + 0.2)).toFixed(1), 0.2, 5, 1, 1); }
    return `<svg viewBox="0 0 200 140"><defs>
      <pattern id="m${id}" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.3" fill="#000"/></pattern>
      <mask id="d${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="140">
        <g fill="#fff"><ellipse cx="100" cy="70" rx="92" ry="62"/>${edge}</g>
        <ellipse cx="100" cy="70" rx="86" ry="56" fill="url(#m${id})"/>
        <path d="${petals}" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
        <ellipse cx="100" cy="70" rx="86" ry="56" fill="none" stroke="#fff" stroke-width="3"/>
      </mask></defs>
      <rect width="200" height="140" fill="#e9e3d6" mask="url(#d${id})"/></svg>`;
  }
  // white filigree drawn over each snapshot
  function blueFrame() {
    const d = [curl(46, 20, 150, 16, -0.04, 9, 1.15, 1), curl(18, 46, 16, 130, 0.04, 9, 1.15, -1), curl(34, 34, 22, 22, 0, 7, 1.2, 1),
      curl(200, 34, 214, 18, -0.3, 8, 1.1, -1), curl(160, 16, 178, 30, 0.3, 5, 1, 1)].join('');
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="none"><defs><path id="bf" d="${d}"/></defs>
      <g fill="none" stroke="#fdfcf8" stroke-width="4.5" stroke-linecap="round" style="filter: drop-shadow(0 1px 1.5px rgba(40,40,30,0.45))">${mirrors('bf', 400, 300)}</g></svg>`;
  }
  // the About card grows taller when its words need the room, so they always sit on the paper
  function sizeAbout() {
    const pop = document.getElementById('page-about'), body = pop.querySelector('.pop-body');
    if (pop.hidden) return;
    const k = 600 / Math.max(1, pop.offsetWidth);
    body.style.bottom = 'auto'; body.style.top = '0';
    const need = body.offsetHeight * k;
    body.style.bottom = body.style.top = '';
    const h = Math.round(Math.max(420, need + 2 * 112 + 28));
    pop.style.setProperty('--ah', `${600} / ${h}`);
    pop.style.setProperty('--apt', (112 / h * 100).toFixed(2) + '%');
    if (pop.dataset.h !== String(h)) { pop.dataset.h = String(h); document.getElementById('lace-card').innerHTML = laceCard(600, h, 'a'); }
  }
  document.getElementById('lace-card').innerHTML = laceCard();
  addEventListener('resize', () => requestAnimationFrame(sizeAbout));
  let wt; addEventListener('resize', () => { clearTimeout(wt); wt = setTimeout(sizeWideCards, 180); });
  document.querySelectorAll('.snap .doily').forEach((el, i) => { el.innerHTML = doily(i); });
  document.querySelectorAll('.snap .frame').forEach(el => { el.innerHTML = blueFrame(); });
  paintCharms();
  addEventListener('hashchange', showPage);
  showPage();

  grain(); setup();
  // Scrolling. Each painting gets a long stretch of scroll (SEG screens' worth), so a scroll wheel or
  // trackpad moves gently instead of flicking straight past a page. At the start and end of each
  // stretch the view rests on its painting for a while (HOLD), and when the scrolling stops partway
  // between two paintings it glides to the nearer one. No CSS scroll-snap: it fought trackpads.
  const SCREENS = 4, HOLD = 0.18;
  const SEG = () => (innerWidth < 700 ? 1.6 : 2.4);
  const track = document.querySelector('.track');
  let unit = innerHeight;   // the height one stretch is measured in; kept steady while a phone's address bar slides
  const fitTrack = () => { unit = H; track.style.height = Math.round(unit * (1 + (SCREENS - 1) * SEG())) + 'px'; };
  const topOf = n => Math.round(n * SEG() * unit);
  fitTrack();
  // a phone's address bar showing or hiding changes only the height a little: don't repaint everything for that
  let rt; addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (innerWidth === W && Math.abs(innerHeight - H) < 160) return;
      const at = scrollTarget(); setup(); fitTrack(); scrollTo(0, topOf(Math.round(at)));
    }, 180);
  });
  // where the camera should be: whole numbers are the paintings themselves
  function scrollTarget() {
    const s = clamp(scrollY / Math.max(1, SEG() * unit), 0, SCREENS - 1), i = Math.min(Math.floor(s), SCREENS - 2), f = s - i;
    const u = clamp((f - HOLD) / (1 - 2 * HOLD), 0, 1);
    return i + u * u * (3 - 2 * u);
  }
  const intro = document.querySelector('.intro'), label = document.querySelector('footer .label');
  const lakeCopy = document.getElementById('lake-copy'), beachCopy = document.getElementById('beach-copy');
  const glide = n => scrollTo({ top: topOf(n), behavior: reduce ? 'auto' : 'smooth' });
  const goAbout = () => { if (Math.abs(scrollTarget() - 1) > 0.01) glide(1); };
  for (const [href, n] of [['#work', 2], ['#experience', 3]])
    document.querySelectorAll(`a[href="${href}"]`).forEach(a => a.addEventListener('click', e => { e.preventDefault(); closePage(); glide(n); }));
  addEventListener('hashchange', () => { if (location.hash === '#about') goAbout(); });
  if (location.hash === '#about') requestAnimationFrame(goAbout);
  // When the scrolling stops partway between two paintings, finish the move in the direction it was
  // going (or back, if it was going back). Resting inside a painting's own stretch changes nothing.
  let settleT, touching = false, lastY = scrollY, dir = 1;
  const settle = () => {
    clearTimeout(settleT);
    settleT = setTimeout(() => {
      if (touching) return;
      const c = scrollTarget(), i = Math.floor(c + 1e-6);
      const f = c - i;
      if (f < 0.02) return;   // still resting on this painting
      glide(f > 0.98 || dir > 0 ? i + 1 : i);
    }, 450);
  };
  addEventListener('scroll', () => { if (scrollY !== lastY) dir = Math.sign(scrollY - lastY); lastY = scrollY; settle(); }, { passive: true });
  addEventListener('wheel', settle, { passive: true });
  addEventListener('touchstart', () => { touching = true; clearTimeout(settleT); }, { passive: true });
  addEventListener('touchend', () => { touching = false; settle(); }, { passive: true });
  // arrow keys, Page Up/Down and space move one whole painting at a time
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || document.documentElement.classList.contains('locked')) return;
    if (e.target.closest && e.target.closest('input, textarea, .cowpop.wide, .sheet, .notes, .zoom')) return;
    if (e.key === ' ' && e.target.closest && e.target.closest('a, button')) return;
    const d = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowRight: 1, ArrowUp: -1, PageUp: -1, ArrowLeft: -1 }[e.key];
    if (d === undefined && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? SCREENS - 1 : clamp(Math.round(scrollTarget()) + (e.shiftKey && e.key === ' ' ? -1 : d), 0, SCREENS - 1);
    glide(n);
  });
  cam = scrollTarget();
  function placeWords(goal) {
    // the greeting belongs to the clifftop alone: it slides off with the cliffs and is gone by the first step
    const k = clamp(cam * 6, 0, 1), j = clamp((cam - 1.5) * 2.5, 0, 1), b = clamp((cam - 2.3) * 2, 0, 1);
    // each page's words ride along with their painting, so they slide away with it
    const { lx } = lanes(cam, innerWidth);
    intro.style.opacity = label.style.opacity = String(1 - k);
    intro.style.visibility = label.style.visibility = k >= 1 ? 'hidden' : '';
    intro.style.transform = `translateX(${cam * innerWidth}px)`;
    lakeCopy.style.opacity = String(j);
    lakeCopy.style.visibility = j > 0 ? '' : 'hidden';
    lakeCopy.style.pointerEvents = j > 0.6 ? 'auto' : 'none';   // the project links only take clicks once the lake is in view
    lakeCopy.style.transform = `translateX(${lx}px)`;
    beachCopy.style.opacity = String(b);
    beachCopy.style.visibility = b > 0 ? '' : 'hidden';
    beachCopy.style.pointerEvents = b > 0.6 ? 'auto' : 'none';
    beachCopy.style.transform = `translateX(${lx - innerWidth}px)`;
  }
  let last = performance.now(), T = 0, wasInMeadow = false;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt;
    const goal = scrollTarget();
    cam = reduce ? goal : cam + (goal - cam) * (1 - Math.exp(-dt * 7));
    if (Math.abs(goal - cam) < 0.0005) cam = goal;
    placeWords(goal);
    // the About card fades as the meadow slides away, instead of vanishing halfway across
    const aboutPop = document.getElementById('page-about');
    if (!aboutPop.hidden && location.hash === '#about') aboutPop.style.opacity = String(clamp(1.6 - Math.abs(cam - 1) * 3.2, 0, 1));
    else if (aboutPop.style.opacity) aboutPop.style.opacity = '';
    const inMeadow = goal > 0.5 && goal < 1.5;
    if (inMeadow !== wasInMeadow) {
      if (inMeadow && !location.hash) { history.replaceState(null, '', '#about'); showPage(false); }
      if (!inMeadow && location.hash === '#about') { history.replaceState(null, '', location.pathname + location.search); showPage(false); }
      wasInMeadow = inMeadow;
    }
    render(T, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
