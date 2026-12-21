// The Armory Card's frame: black vellum and gold leaf, drawn in code so it is crisp at any size and needs no
// assets. The geometry is the same for every era; only the band's motif and the corner piece change. Strokes taper
// like a graver's, every repeat differs a little (seeded, so a card always draws the same), and the gold carries
// leaf texture, wear and a lamp's soft light from the upper left (sensed, not seen).

import { ERA_FRAME_GEO, eraWindow } from './keepsakeMeta';

export type EraId = 'viking' | 'medieval' | 'gothic' | 'renaissance';
type Ctx = CanvasRenderingContext2D;
type Rand = () => number;

const GOLD = '#C9A961', GOLD_HI = '#EAD7A0', GOLD_LO = '#8B6F47', VELLUM = '#121210';
const TAU = Math.PI * 2;

function rng(seed: number): Rand {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

function release(...cs: HTMLCanvasElement[]) {
  for (const c of cs) { c.width = 0; c.height = 0; }
}

// Cache the rendered frame by (era, W, H, clearChamber): the frame is purely deterministic, so renaming the blade
// blits the cached gilt frame in <0.3 ms instead of rebuilding ~2,000 tapered strokes and 4 pixel loops per keystroke.
// Holds at most 2 entries (live viewfinder + full export), releasing evicted backing stores immediately for WebKit.
const FRAME_CACHE = new Map<string, HTMLCanvasElement>();
const MAX_FRAME_CACHE = 2;

/** A stroke whose weight changes along its length: short round-capped segments, width from wf(0..1). */
function brush(g: Ctx, pts: number[][], wf: (t: number) => number) {
  const lw = g.lineWidth;
  for (let i = 0; i < pts.length - 1; i++) {
    g.lineWidth = Math.max(0.4, wf((i + 0.5) / (pts.length - 1)));
    g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); g.stroke();
  }
  g.lineWidth = lw;
}

/** A pointed leaf from its base, along angle a. */
function leaf(g: Ctx, x: number, y: number, a: number, len: number, wid: number) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.45, -wid * 1.5, len, 0); g.quadraticCurveTo(len * 0.5, wid * 1.1, 0, 0); g.fill();
  g.restore();
}

function dot(g: Ctx, x: number, y: number, r: number) {
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}

// One repeat of the band, in a cell c wide and 2h tall, centred on y = 0. The caller sets stroke and fill.
const MOTIF: Record<EraId, (g: Ctx, c: number, h: number, R: Rand) => void> = {
  // Vine scroll: a swelling stem; in each hollow a tapering spiral ending in a trefoil, leaf or bud; a leaf in each spare corner.
  gothic(g, c, h, R) {
    const base = g.lineWidth;
    const half = (flip: boolean) => {
      g.save();
      if (flip) { g.translate(c / 2, 0); g.scale(1, -1); }
      const A = h * (0.8 + (R() - 0.5) * 0.1), stem: number[][] = [];
      for (let i = 0; i <= 16; i++) { const x = (i / 16) * (c / 2); stem.push([x, -Math.sin((x / c) * TAU) * A]); }
      brush(g, stem, (t) => base * (0.7 + 0.75 * Math.sin(t * Math.PI)));
      const cx = c * (0.25 + (R() - 0.5) * 0.02), cy = h * (0.05 + (R() - 0.5) * 0.1), sx = c * 0.06, sy = -Math.sin(0.12 * Math.PI) * A;
      const r0 = Math.hypot(sx - cx, sy - cy), a0 = Math.atan2(sy - cy, sx - cx), turn = Math.PI * (1.7 + (R() - 0.5) * 0.35), sp: number[][] = [];
      for (let i = 0; i <= 34; i++) {
        const t = i / 34, r = r0 * (1 - t) * (1 - t * 0.25) + h * 0.2 * t, a = a0 - t * turn;
        sp.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      brush(g, sp, (t) => base * (1.15 - 0.8 * t));
      const [ex, ey] = sp[sp.length - 1], [px, py] = sp[sp.length - 4], ea = Math.atan2(ey - py, ex - px), kind = R();
      if (kind < 0.5) {
        for (let k = 0; k < 3; k++) { const a = ea + (k - 1) * 1.25; g.beginPath(); g.ellipse(ex + Math.cos(a) * h * 0.15, ey + Math.sin(a) * h * 0.15, h * 0.15, h * 0.1, a, 0, TAU); g.fill(); }
      } else if (kind < 0.8) leaf(g, ex, ey, ea, h * 0.34, h * 0.13);
      else dot(g, ex, ey, h * 0.13);
      // a side shoot off the tendril, on most repeats
      if (R() < 0.75) {
        const [qx, qy] = sp[12], [q0x, q0y] = sp[10], qa = Math.atan2(qy - q0y, qx - q0x) + 1.1 + (R() - 0.5) * 0.4;
        leaf(g, qx, qy, qa, h * (0.3 + R() * 0.12), h * 0.1);
      }
      // the spare corner above the falling stem: one of three leaves, on a short stalk
      const lx = c * (0.44 + (R() - 0.5) * 0.03), ly = -h * (0.64 + (R() - 0.5) * 0.1), la = -0.45 + (R() - 0.5) * 0.5, lk = R();
      const bx = lx - Math.cos(la) * h * 0.2, by = ly - Math.sin(la) * h * 0.2;
      brush(g, [[c * 0.36, -A * 0.72], [c * 0.385, -h * 0.72], [bx, by]], (t) => base * (0.8 - 0.45 * t));
      if (lk < 0.4) leaf(g, bx, by, la, h * 0.5, h * 0.17);
      else if (lk < 0.75) { leaf(g, bx, by, la - 0.5, h * 0.36, h * 0.12); leaf(g, bx, by, la + 0.55, h * 0.4, h * 0.12); }
      else {
        for (let k = 0; k < 3; k++) { const a = la + (k - 1) * 1.1; g.beginPath(); g.ellipse(lx + Math.cos(a) * h * 0.14, ly + Math.sin(a) * h * 0.14, h * 0.16, h * 0.1, a, 0, TAU); g.fill(); }
      }
      if (R() < 0.7) dot(g, c * (0.03 + R() * 0.02), -h * (0.7 + R() * 0.1), h * (0.07 + R() * 0.05));
      g.restore();
    };
    half(false); half(true);
  },
  // Two-strand braid, over and under.
  viking(g, c, h) {
    const strand = (ph: number, a: number, b: number) => {
      g.beginPath();
      for (let i = 0; i <= 16; i++) { const x = a + ((b - a) * i) / 16, y = Math.sin((x / c) * TAU + ph) * h * 0.62; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    };
    const lw = g.lineWidth;
    for (const [a, b, over] of [[0, c / 2, 0], [c / 2, c, Math.PI]]) {
      g.save(); g.beginPath(); g.rect(a, -h * 1.2, b - a, h * 2.4); g.clip();
      strand(over + Math.PI, a - c * 0.1, b + c * 0.1); g.lineWidth = lw * 1.5; g.stroke();
      g.save(); g.globalCompositeOperation = 'destination-out'; strand(over, a - c * 0.1, b + c * 0.1); g.lineWidth = lw * 4.2; g.stroke(); g.restore();
      strand(over, a - c * 0.1, b + c * 0.1); g.lineWidth = lw * 1.5; g.stroke(); g.restore();
    }
    g.lineWidth = lw;
  },
  // Lozenges and pellets.
  medieval(g, c, h) {
    g.beginPath(); g.moveTo(c * 0.5, -h * 0.78); g.lineTo(c * 0.82, 0); g.lineTo(c * 0.5, h * 0.78); g.lineTo(c * 0.18, 0); g.closePath(); g.stroke();
    dot(g, c * 0.5, 0, h * 0.2);
    for (const y of [-h * 0.62, h * 0.62]) { g.beginPath(); g.arc(0, y, h * 0.13, 0, TAU); g.arc(c, y, h * 0.13, 0, TAU); g.fill(); }
    g.beginPath(); g.arc(0, 0, h * 0.1, 0, TAU); g.arc(c, 0, h * 0.1, 0, TAU); g.fill();
  },
  // Guilloche: two crossing waves with a ringed boss in each eye.
  renaissance(g, c, h) {
    for (const ph of [0, Math.PI]) {
      g.beginPath();
      for (let i = 0; i <= 24; i++) { const x = (i / 24) * c, y = Math.sin((i / 24) * TAU + ph) * h * 0.7; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    }
    for (const cx of [c * 0.25, c * 0.75]) { g.beginPath(); g.arc(cx, 0, h * 0.3, 0, TAU); g.stroke(); dot(g, cx, 0, h * 0.1); }
  },
};

const CORNER: Record<EraId, (g: Ctx, r: number) => void> = {
  gothic(g, r) {
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, r * 0.27, r * 0.19, a, 0, TAU); g.fill(); }
    g.save(); g.fillStyle = VELLUM; dot(g, 0, 0, r * 0.1); g.restore();
  },
  viking(g, r) {
    g.beginPath(); g.arc(0, 0, r * 0.52, 0, TAU); g.stroke();
    g.save(); g.rotate(Math.PI / 4); g.strokeRect(-r * 0.42, -r * 0.42, r * 0.84, r * 0.84); g.restore();
    dot(g, 0, 0, r * 0.12);
  },
  medieval(g, r) {
    g.beginPath(); g.moveTo(0, -r * 0.6); g.lineTo(r * 0.6, 0); g.lineTo(0, r * 0.6); g.lineTo(-r * 0.6, 0); g.closePath(); g.stroke();
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) dot(g, x * r * 0.55, y * r * 0.55, r * 0.1);
    dot(g, 0, 0, r * 0.14);
  },
  renaissance(g, r) {
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, r * 0.22, r * 0.1, a, 0, TAU); g.stroke(); }
    dot(g, 0, 0, r * 0.14);
  },
};

/** A straight run of the motif, len long and t thick; one seeded stream per run. */
function run(g: Ctx, x0: number, y0: number, len: number, t: number, vertical: boolean, era: EraId, seed: number) {
  const h = t / 2, n = Math.max(1, Math.round(len / (t * (era === 'medieval' ? 1.5 : era === 'gothic' ? 2.4 : 2.3)))), c = len / n;
  g.save(); g.translate(x0, y0); if (vertical) g.rotate(Math.PI / 2);
  g.beginPath(); g.rect(0, -h, len, t); g.clip();
  const R = rng(seed);
  for (let i = 0; i < n; i++) { g.save(); g.translate(i * c, 0); MOTIF[era](g, c, h * 0.78, R); g.restore(); }
  g.restore();
}

/** Near-black skin with slow mottling, a fine grain and darker edges. */
function drawVellum(ctx: Ctx, W: number, H: number, seed: number) {
  const u = W / 1800, r = rng(seed);
  ctx.fillStyle = VELLUM; ctx.fillRect(0, 0, W, H);
  const [m, mc] = canvas(90, 120), id = mc.createImageData(90, 120);
  for (let i = 0; i < 90 * 120; i++) {
    const v = r();
    id.data[i * 4] = id.data[i * 4 + 1] = v > 0.5 ? 60 : 0; id.data[i * 4 + 2] = v > 0.5 ? 46 : 0; id.data[i * 4 + 3] = Math.abs(v - 0.5) * 2 * 70;
  }
  mc.putImageData(id, 0, 0);
  ctx.save(); ctx.filter = `blur(${14 * u}px)`; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(m, -20 * u, -20 * u, W + 40 * u, H + 40 * u); ctx.restore();
  const [gr, gc] = canvas(256, 256), gd = gc.createImageData(256, 256);
  for (let i = 0; i < 65536; i++) {
    const v = r();
    gd.data[i * 4] = gd.data[i * 4 + 1] = gd.data[i * 4 + 2] = v > 0.5 ? 255 : 0; gd.data[i * 4 + 3] = Math.pow(Math.abs(v - 0.5) * 2, 3) * 26;
  }
  gc.putImageData(gd, 0, 0);
  ctx.fillStyle = ctx.createPattern(gr, 'repeat')!; ctx.fillRect(0, 0, W, H);
  release(m, gr);
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

/** Leaf texture and wear on a finished gold layer. */
function gild(g: Ctx, W: number, H: number, seed: number) {
  const u = W / 1800, r = rng(seed);
  // tone: the leaf is laid in small squares, so its colour drifts in soft patches
  const [m, mc] = canvas(60, 80), id = mc.createImageData(60, 80);
  for (let i = 0; i < 4800; i++) {
    const v = r(), dark = v < 0.5;
    id.data[i * 4] = dark ? 70 : 255; id.data[i * 4 + 1] = dark ? 48 : 236; id.data[i * 4 + 2] = dark ? 18 : 190; id.data[i * 4 + 3] = Math.abs(v - 0.5) * 2 * 150;
  }
  mc.putImageData(id, 0, 0);
  g.save(); g.globalCompositeOperation = 'source-atop'; g.imageSmoothingQuality = 'high'; g.globalAlpha = 0.4; g.drawImage(m, 0, 0, W, H); g.restore();
  // grain: fine, slightly streaked, like burnished leaf
  const [gr, gc] = canvas(256, 64), gd = gc.createImageData(256, 64);
  for (let i = 0; i < 256 * 64; i++) {
    const v = r();
    gd.data[i * 4] = gd.data[i * 4 + 1] = gd.data[i * 4 + 2] = v > 0.5 ? 255 : 30; gd.data[i * 4 + 3] = Math.pow(Math.abs(v - 0.5) * 2, 2) * 80;
  }
  gc.putImageData(gd, 0, 0);
  g.save(); g.globalCompositeOperation = 'source-atop'; g.scale(2.2 * u, 0.9 * u); g.fillStyle = g.createPattern(gr, 'repeat')!; g.fillRect(0, 0, W / (2.2 * u), H / (0.9 * u)); g.restore();
  // wear: specks and small flakes rubbed out of the leaf
  g.save(); g.globalCompositeOperation = 'destination-out';
  const [wr, wc] = canvas(256, 256), wd = wc.createImageData(256, 256);
  for (let i = 0; i < 65536; i++) { const v = r(); wd.data[i * 4 + 3] = v > 0.8 ? (v - 0.8) * 5 * 235 : v * 60; }
  wc.putImageData(wd, 0, 0);
  g.scale(1.7 * u, 1.7 * u); g.fillStyle = g.createPattern(wr, 'repeat')!; g.fillRect(0, 0, W / (1.7 * u), H / (1.7 * u));
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.3; g.scale(5.3 * u, 5.3 * u); g.fillStyle = g.createPattern(wr, 'repeat')!; g.fillRect(0, 0, W / (5.3 * u), H / (5.3 * u));
  g.restore();
  release(m, gr, wr);
}

// Lamp light on the gilt, applied to the gold layer only (source-atop), so every edge stays sharp. The key sits
// upper left, like the key on the sword in the chamber; the darkest stretch stays at about 78 % of the peak.
const LIGHT = {
  key: { x: 0.2, y: 0.1, radius: 1.05, hi: 'rgba(255, 238, 192, 0.47)', mid: 0.45, lo: 'rgba(22, 13, 3, 0.26)' },  // centre and radius in card heights
  pools: { cols: 4, rows: 6, bright: 0.2, dark: 0.24 },
  sheen: { angle: -0.6, bands: 9, alpha: [0.04, 0.14], width: [0.012, 0.05] },  // width in card heights
};

function lightGilt(g: Ctx, W: number, H: number, seed: number) {
  const r = rng(seed), K = LIGHT.key, P = LIGHT.pools, S = LIGHT.sheen;
  g.save(); g.globalCompositeOperation = 'source-atop';
  const kg = g.createRadialGradient(K.x * W, K.y * H, 0, K.x * W, K.y * H, K.radius * H);
  kg.addColorStop(0, K.hi); kg.addColorStop(K.mid, 'rgba(120, 96, 50, 0)'); kg.addColorStop(1, K.lo);
  g.fillStyle = kg; g.fillRect(0, 0, W, H);
  const [m, mc] = canvas(P.cols, P.rows), id = mc.createImageData(P.cols, P.rows);
  for (let i = 0; i < P.cols * P.rows; i++) {
    const v = r(), up = v > 0.5, k = Math.pow(Math.abs(v - 0.5) * 2, 1.4);
    id.data[i * 4] = up ? 255 : 30; id.data[i * 4 + 1] = up ? 236 : 20; id.data[i * 4 + 2] = up ? 188 : 6; id.data[i * 4 + 3] = k * 255 * (up ? P.bright : P.dark);
  }
  mc.putImageData(id, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(m, -W * 0.1, -H * 0.1, W * 1.2, H * 1.2);
  release(m);
  g.translate(W / 2, H / 2); g.rotate(S.angle);
  const D = Math.hypot(W, H);
  for (let i = 0; i < S.bands; i++) {
    const y = (r() - 0.5) * D, w = (S.width[0] + r() * (S.width[1] - S.width[0])) * H, a = S.alpha[0] + r() * (S.alpha[1] - S.alpha[0]);
    const sg = g.createLinearGradient(0, y - w, 0, y + w);
    sg.addColorStop(0, 'rgba(255, 244, 214, 0)'); sg.addColorStop(0.5, `rgba(255, 244, 214, ${a})`); sg.addColorStop(1, 'rgba(255, 244, 214, 0)');
    g.fillStyle = sg; g.fillRect(-D, y - w, 2 * D, 2 * w);
  }
  g.restore();
}

/**
 * Draws the card's frame over the whole of ctx. The windows are filled near-black, or left clear
 * (`clearChamber`) so a live view can show through the chamber.
 */
export function drawEraFrame(ctx: Ctx, W: number, H: number, era: EraId, opts: { clearChamber?: boolean } = {}) {
  const key = `${era}|${W}|${H}|${opts.clearChamber ? 1 : 0}`;
  const hit = FRAME_CACHE.get(key);
  if (hit) {
    // Refresh LRU order and blit straight to ctx.
    FRAME_CACHE.delete(key);
    FRAME_CACHE.set(key, hit);
    if (opts.clearChamber) ctx.clearRect(0, 0, W, H);
    ctx.drawImage(hit, 0, 0);
    return;
  }

  const [cached, out] = canvas(W, H);
  const u = W / 1800;
  // Each era's own vellum, leaf and light (seeded by its name, so a card always draws the same).
  const seed = [...era].reduce((hash, ch) => Math.imul(hash ^ ch.charCodeAt(0), 16777619), 2166136261);
  drawVellum(out, W, H, seed + 13);
  // Gold, on its own layer so it can be gilded, worn and lit afterwards.
  const [L, g] = canvas(W, H);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const bi = ERA_FRAME_GEO.bandIn * W, bw = ERA_FRAME_GEO.bandW * W;
  const [cl, ct, cw, chh] = eraWindow('chamber', W, H), [pl, pt, pw, ph] = eraWindow('plaque', W, H);
  const cr = cl + cw, cb = ct + chh, pr = pl + pw, pb = pt + ph;
  g.strokeStyle = GOLD; g.fillStyle = GOLD;
  const fr = (d: number, w: number) => { g.lineWidth = w * u; g.strokeRect(bi - d * u, bi - d * u, W - 2 * bi + 2 * d * u, H - 2 * bi + 2 * d * u); };
  fr(12, 5); fr(4, 1.2); fr(-bw / u - 4, 1.2); fr(-bw / u - 11, 3.5);  // thick, thin | band | thin, thick
  g.lineWidth = 2.7 * u;
  run(g, bi + bw, bi + bw / 2, W - 2 * (bi + bw), bw, false, era, 11);
  run(g, bi + bw, H - bi - bw / 2, W - 2 * (bi + bw), bw, false, era, 23);
  run(g, bi + bw / 2, bi + bw, H - 2 * (bi + bw), bw, true, era, 37);
  run(g, W - bi - bw / 2, bi + bw, H - 2 * (bi + bw), bw, true, era, 51);
  for (const [x, y] of [[bi + bw / 2, bi + bw / 2], [W - bi - bw / 2, bi + bw / 2], [bi + bw / 2, H - bi - bw / 2], [W - bi - bw / 2, H - bi - bw / 2]]) {
    g.save(); g.translate(x, y);
    g.lineWidth = 1.2 * u; g.strokeRect(-bw / 2 + 2 * u, -bw / 2 + 2 * u, bw - 4 * u, bw - 4 * u);
    g.lineWidth = 2.3 * u; CORNER[era](g, bw / 2);
    g.restore();
  }
  // windows: a firm rule and a faint one outside it
  for (const [l, t, rr, b] of [[cl, ct, cr, cb], [pl, pt, pr, pb]]) {
    g.lineWidth = 4.5 * u; g.strokeRect(l - 8 * u, t - 8 * u, rr - l + 16 * u, b - t + 16 * u);
    g.lineWidth = 1.2 * u; g.strokeRect(l - 1.5 * u, t - 1.5 * u, rr - l + 3 * u, b - t + 3 * u);
  }
  // divider between the windows
  const dy0 = (cb + pt) / 2, dh = ERA_FRAME_GEO.dividerH * H;
  g.lineWidth = 1 * u; g.beginPath();
  g.moveTo(cl, dy0 - dh / 2 - 5 * u); g.lineTo(cr, dy0 - dh / 2 - 5 * u); g.moveTo(cl, dy0 + dh / 2 + 5 * u); g.lineTo(cr, dy0 + dh / 2 + 5 * u);
  g.stroke();
  g.lineWidth = 1.8 * u; run(g, cl, dy0, cr - cl, dh, false, era, 67);
  // a brighter pass across the diagonal gives the leaf its sheen
  g.save(); g.globalCompositeOperation = 'source-atop';
  const sh = g.createLinearGradient(0, 0, W, H);
  sh.addColorStop(0, GOLD_HI); sh.addColorStop(0.3, GOLD_LO); sh.addColorStop(0.55, GOLD_HI); sh.addColorStop(0.8, GOLD); sh.addColorStop(1, GOLD_LO);
  g.fillStyle = sh; g.globalAlpha = 0.6; g.fillRect(0, 0, W, H); g.restore();
  gild(g, W, H, seed + 7);
  lightGilt(g, W, H, seed + 3);
  // Raised gold: a shadow under the leaf, then the leaf.
  out.save(); out.shadowColor = 'rgba(0,0,0,.85)'; out.shadowBlur = 3 * u; out.shadowOffsetX = 1.2 * u; out.shadowOffsetY = 1.6 * u; out.drawImage(L, 0, 0); out.restore();
  release(L);
  out.fillStyle = '#060504';
  if (opts.clearChamber) out.clearRect(cl, ct, cw, chh); else out.fillRect(cl, ct, cw, chh);
  out.fillRect(pl, pt, pw, ph);

  if (FRAME_CACHE.size >= MAX_FRAME_CACHE) {
    const oldest = FRAME_CACHE.keys().next().value;
    if (oldest !== undefined) {
      const dead = FRAME_CACHE.get(oldest);
      FRAME_CACHE.delete(oldest);
      if (dead) release(dead);
    }
  }
  FRAME_CACHE.set(key, cached);
  if (opts.clearChamber) ctx.clearRect(0, 0, W, H);
  ctx.drawImage(cached, 0, 0);
}
