// Pocket Bowl Team Creator: colours, palettes and the logo transform (an image -> the game's 32 x 32 pixel logo).
// Pure functions on plain arrays; nothing here touches the page.
"use strict";

const INK = "#0a0a12";          // the game's logo ink edge (TeamLogoArt.INK, 0.04 0.04 0.07)
const LOGO_N = 32;              // a logo image's cells across and down (TeamLogoArt.ART_G)

// ---------- colour helpers
function hexToRgb(h) {
  h = String(h || "").replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}
function normHex(h, fallback = "#000000") {
  if (typeof h !== "string") return fallback;
  const m = h.trim().match(/^#?([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/) || h.trim().match(/^#?([0-9a-fA-F]{3})$/);
  if (!m) return fallback;
  let s = m[1].toLowerCase();
  if (s.length === 3) s = s.split("").map(c => c + c).join("");
  return "#" + s;
}
// Godot's Color.get_luminance (on the stored, not linear, values).
function luminance(hex) { const [r, g, b] = hexToRgb(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
function mixHex(a, b, t) { const x = hexToRgb(a), y = hexToRgb(b); return rgbToHex(...x.map((v, i) => v + (y[i] - v) * t)); }
function darken(h, k) { return mixHex(h, "#000000", k); }
function lighten(h, k) { return mixHex(h, "#ffffff", k); }

// Oklab: a perceptual-ish space for distances and averaging.
function srgbToLinear(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function linearToSrgb(v) { v = Math.max(0, Math.min(1, v)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }
function toOklab(r, g, b) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function fromOklab(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)];
}
function labDist(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }

// ---------- k-means in Oklab, on weighted colours. Deterministic: seeded by the most common colour, then the
// colour farthest (weighted) from the picked ones. Returns [{hex, lab, count}], most used first.
function kmeans(colors /* [{lab, w}] */, k, iters = 16) {
  if (!colors.length) return { clusters: [], assign: [], pts: [] };
  const pts = colors.slice().sort((a, b) => b.w - a.w);
  k = Math.min(k, pts.length);
  const cents = [pts[0].lab.slice()];
  const best = pts.map(p => labDist(p.lab, cents[0]));
  while (cents.length < k) {
    let bi = 0, bv = -1;
    for (let i = 0; i < pts.length; i++) { const v = best[i] * Math.sqrt(pts[i].w); if (v > bv) { bv = v; bi = i; } }
    if (bv <= 0) break;
    cents.push(pts[bi].lab.slice());
    for (let i = 0; i < pts.length; i++) best[i] = Math.min(best[i], labDist(pts[i].lab, pts[bi].lab));
  }
  const assign = new Int32Array(pts.length);
  for (let it = 0; it < iters; it++) {
    const sum = cents.map(() => [0, 0, 0, 0]);
    let moved = false;
    for (let i = 0; i < pts.length; i++) {
      let bj = 0, bd = Infinity;
      for (let j = 0; j < cents.length; j++) { const d = labDist(pts[i].lab, cents[j]); if (d < bd) { bd = d; bj = j; } }
      if (assign[i] !== bj) { assign[i] = bj; moved = true; }
      const s = sum[bj], w = pts[i].w; s[0] += pts[i].lab[0] * w; s[1] += pts[i].lab[1] * w; s[2] += pts[i].lab[2] * w; s[3] += w;
    }
    sum.forEach((s, j) => { if (s[3] > 0) cents[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    if (!moved && it > 0) break;
  }
  const counts = cents.map(() => 0);
  for (let i = 0; i < pts.length; i++) counts[assign[i]] += pts[i].w;
  const out = cents.map((c, j) => ({ lab: c, count: counts[j], hex: rgbToHex(...fromOklab(...c)) }))
    .filter(c => c.count > 0).sort((a, b) => b.count - a.count);
  return { clusters: out, assign, pts };
}

// The palette of an image (an ImageData-like {w, h, data}): ~n swatches, most used first, near-duplicates merged.
function extractPalette(img, n = 8) {
  const map = new Map();
  for (let o = 0; o < img.data.length; o += 4) {
    if (img.data[o + 3] < 128) continue;
    // 5 bits a channel keeps the count of distinct colours small
    const key = (img.data[o] >> 3) << 10 | (img.data[o + 1] >> 3) << 5 | (img.data[o + 2] >> 3);
    const e = map.get(key);
    if (e) { e.r += img.data[o]; e.g += img.data[o + 1]; e.b += img.data[o + 2]; e.w++; }
    else map.set(key, { r: img.data[o], g: img.data[o + 1], b: img.data[o + 2], w: 1 });
  }
  const colors = [...map.values()].map(e => ({ lab: toOklab(e.r / e.w, e.g / e.w, e.b / e.w), w: e.w }));
  const km = kmeans(colors, n + 2);
  const out = [];
  for (const c of km.clusters) if (!out.some(o => labDist(o.lab, c.lab) < 0.06)) out.push(c);
  return out.slice(0, n).map(c => c.hex);
}

// ---------- the logo transform
// opts: {removeBg, tolerance (0-100), colors (2-8), ink (bool)}. img: {w, h, data (RGBA)}.
// Returns {grid: 1024 entries of "#rrggbb" or null, palette: [hex] most used first, notes: [text]}.
function processLogo(img, opts) {
  const w = img.w, h = img.h;
  const d = new Float32Array(w * h * 4);
  for (let i = 0; i < d.length; i++) d[i] = img.data[i];
  const notes = [];
  let opaqueSrc = true;
  for (let o = 3; o < d.length; o += 4) if (d[o] < 250) { opaqueSrc = false; break; }

  // 1. background removal: flood fill from the corners (and border pixels like them) within the tolerance
  const tol = (opts.tolerance ?? 12) / 100 * 0.5;            // in Oklab units
  const corners = [0, w - 1, (h - 1) * w, h * w - 1];
  const bgLab = corners.map(i => toOklab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]));
  if (opts.removeBg) {
    const removed = new Uint8Array(w * h);
    const near = (i) => {
      if (d[i * 4 + 3] < 128) return 0;
      const lab = toOklab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      let best = Infinity, bi = 0;
      bgLab.forEach((b, j) => { const v = labDist(lab, b); if (v < best) { best = v; bi = j; } });
      return [best, bi];
    };
    const stack = [];
    const seed = (i) => { if (!removed[i]) { const n = near(i); if (n === 0 || n[0] <= tol) { removed[i] = 1; stack.push(i); } } };
    for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (y > 0) seed(i - w); if (y < h - 1) seed(i + w);
    }
    // de-fringe: soft edge pixels next to the removed background lose the background's share (un-blended)
    const fringe = [];
    for (let i = 0; i < w * h; i++) {
      if (removed[i]) continue;
      const x = i % w, y = (i / w) | 0;
      if (!((x > 0 && removed[i - 1]) || (x < w - 1 && removed[i + 1]) || (y > 0 && removed[i - w]) || (y < h - 1 && removed[i + w]))) continue;
      const n = near(i);
      if (n === 0 || n[0] > tol * 3) continue;
      fringe.push([i, n]);
    }
    for (const [i, [dist, bi]] of fringe) {
      const a = Math.max(0, Math.min(1, (dist - tol) / (tol * 2)));
      const bg = fromOklab(...bgLab[bi]);
      if (a > 0.02) for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.max(0, Math.min(255, (d[i * 4 + c] - (1 - a) * bg[c]) / a));
      d[i * 4 + 3] *= a;
    }
    for (let i = 0; i < w * h; i++) if (removed[i]) d[i * 4 + 3] = 0;
  }

  // 2. auto-trim: the box round everything at least half opaque (and, on an opaque image left with its background,
  // round everything unlike the corner colour)
  const keepBg = !opts.removeBg && opaqueSrc;
  const filled = (i) => {
    if (d[i * 4 + 3] < 128) return false;
    if (!keepBg) return true;
    const lab = toOklab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    return labDist(lab, bgLab[0]) > Math.max(tol, 0.02);
  };
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (filled(y * w + x)) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) { notes.push("Nothing left after removing the background: lower the tolerance."); return { grid: new Array(1024).fill(null), palette: [], notes }; }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;

  // 3. fit into a square (leaving a ring of 1 cell for the ink edge) and 4. area-average down to it
  const inner = opts.ink ? LOGO_N - 2 : LOGO_N;
  const side = Math.max(bw, bh);
  const s = inner / side;                                     // destination cells per source pixel
  const ox = (LOGO_N - bw * s) / 2, oy = (LOGO_N - bh * s) / 2;
  const small = new Float32Array(LOGO_N * LOGO_N * 4);        // r g b a (a 0..1)
  for (let Y = 0; Y < LOGO_N; Y++) for (let X = 0; X < LOGO_N; X++) {
    const sx0 = (X - ox) / s + x0, sx1 = (X + 1 - ox) / s + x0, sy0 = (Y - oy) / s + y0, sy1 = (Y + 1 - oy) / s + y0;
    const area = (sx1 - sx0) * (sy1 - sy0);
    let sa = 0, sr = 0, sg = 0, sb = 0;
    for (let sy = Math.max(y0, Math.floor(sy0)); sy < Math.min(y1 + 1, Math.ceil(sy1)); sy++) {
      const hy = Math.min(sy1, sy + 1) - Math.max(sy0, sy);
      if (hy <= 0) continue;
      for (let sx = Math.max(x0, Math.floor(sx0)); sx < Math.min(x1 + 1, Math.ceil(sx1)); sx++) {
        const cov = hy * (Math.min(sx1, sx + 1) - Math.max(sx0, sx));
        if (cov <= 0) continue;
        const o = (sy * w + sx) * 4;
        let a = d[o + 3] / 255;
        if (keepBg) a = 1;
        const wa = a * cov;
        sa += wa; sr += d[o] * wa; sg += d[o + 1] * wa; sb += d[o + 2] * wa;
      }
    }
    const o = (Y * LOGO_N + X) * 4;
    small[o + 3] = area > 0 ? sa / area : 0;
    if (sa > 0) { small[o] = sr / sa; small[o + 1] = sg / sa; small[o + 2] = sb / sa; }
  }

  // 5. hard alpha: half opaque or more is opaque, the rest clear
  const opaque = new Uint8Array(LOGO_N * LOGO_N);
  for (let i = 0; i < opaque.length; i++) opaque[i] = small[i * 4 + 3] >= 0.5 ? 1 : 0;

  // 6. reduce to N colours (one fewer when the ink edge takes a place of the 8)
  const k = Math.max(1, Math.min(opts.colors ?? 6, opts.ink ? 7 : 8));
  const uniq = new Map();
  for (let i = 0; i < opaque.length; i++) if (opaque[i]) {
    const hex = rgbToHex(small[i * 4], small[i * 4 + 1], small[i * 4 + 2]);
    const e = uniq.get(hex); if (e) e.w++; else uniq.set(hex, { hex, w: 1, lab: toOklab(...hexToRgb(hex)) });
  }
  const list = [...uniq.values()];
  const km = kmeans(list, k);
  // antialias blends: a small cluster lying on the line between two bigger ones is an edge mix of them, not a colour
  // of the logo, so it goes (its pixels take the nearer of the two). opts.keepBlends keeps them.
  let clusters = km.clusters;
  if (!opts.keepBlends && clusters.length > 2) {
    const total = clusters.reduce((a, c) => a + c.count, 0);
    const segDist = (p, a, b) => {
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
      const t = Math.max(0, Math.min(1, (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / Math.max(1e-9, ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
      return { d: labDist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]), t };
    };
    const blends = new Set();
    for (const c of clusters) {
      if (c.count > total * 0.15) continue;
      const big = clusters.filter(o => o !== c && o.count > c.count && !blends.has(o));
      for (let i = 0; i < big.length && !blends.has(c); i++) for (let j = i + 1; j < big.length; j++) {
        const s = segDist(c.lab, big[i].lab, big[j].lab);
        if (s.d < 0.07 && s.t > 0.06 && s.t < 0.94) { blends.add(c); notes.push(`Dropped ${c.hex}, an edge blend.`); break; }
      }
    }
    clusters = clusters.filter(c => !blends.has(c));
  }
  // every source colour takes its nearest centroid
  const grid = new Array(LOGO_N * LOGO_N).fill(null);
  for (let i = 0; i < opaque.length; i++) if (opaque[i]) {
    const lab = uniq.get(rgbToHex(small[i * 4], small[i * 4 + 1], small[i * 4 + 2])).lab;
    let best = null, bd = Infinity;
    for (const c of clusters) { const v = labDist(lab, c.lab); if (v < bd) { bd = v; best = c.hex; } }
    grid[i] = best;
  }

  // 7. the ink edge: every clear cell beside (4 ways) an opaque one
  if (opts.ink) addInk(grid);
  return { grid, palette: gridPalette(grid), notes };
}

function addInk(grid) {
  const n = LOGO_N, edge = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (grid[i] !== null) continue;
    if ((x > 0 && grid[i - 1] && grid[i - 1] !== INK) || (x < n - 1 && grid[i + 1] && grid[i + 1] !== INK) ||
      (y > 0 && grid[i - n] && grid[i - n] !== INK) || (y < n - 1 && grid[i + n] && grid[i + n] !== INK)) edge.push(i);
  }
  for (const i of edge) grid[i] = INK;
}

// The colours of a grid, most used first.
function gridPalette(grid) {
  const c = new Map();
  for (const v of grid) if (v) c.set(v, (c.get(v) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
}

// TeamLogoArt.art_grid for a 32 grid cut to n cells (16: each cell 2 x 2): the colour covering most of the cell
// (the first one found wins a tie, as in the game), clear when less than half of it is covered.
function artGrid(grid, n) {
  const w = LOGO_N, out = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const votes = new Map(); let cover = 0, total = 0;
    const X0 = x * w / n, X1 = (x + 1) * w / n, Y0 = y * w / n, Y1 = (y + 1) * w / n;
    for (let sy = Math.floor(Y0); sy < Math.ceil(Y1); sy++) {
      const hy = Math.min(Y1, sy + 1) - Math.max(Y0, sy);
      for (let sx = Math.floor(X0); sx < Math.ceil(X1); sx++) {
        const a = hy * (Math.min(X1, sx + 1) - Math.max(X0, sx));
        if (a <= 0) continue;
        total += a;
        const c = grid[sy * w + sx];
        if (!c) continue;
        cover += a;
        votes.set(c, (votes.get(c) || 0) + a);
      }
    }
    let best = null;
    if (cover * 2 >= total && votes.size) {
      let top = null;
      for (const [k, v] of votes) if (top === null || v > votes.get(top)) top = k;
      best = top;
    }
    out.push(best);
  }
  return out;
}

// A grid -> RGBA bytes / a PNG data URL (fully opaque or fully clear pixels only).
function gridToImageData(grid, n = LOGO_N) {
  const img = new ImageData(n, n);
  grid.forEach((c, i) => { if (c) { const [r, g, b] = hexToRgb(c); img.data.set([r, g, b, 255], i * 4); } });
  return img;
}
function gridToDataURL(grid) {
  const cv = document.createElement("canvas"); cv.width = cv.height = LOGO_N;
  cv.getContext("2d").putImageData(gridToImageData(grid), 0, 0);
  return cv.toDataURL("image/png");
}
// Draws a grid (n x n) into a canvas at whole-number cells.
function drawGrid(cv, grid, n, bg) {
  const ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height); }
  const cell = Math.max(1, Math.floor(Math.min(cv.width, cv.height) / n));
  const o = [(cv.width - cell * n) >> 1, (cv.height - cell * n) >> 1];
  grid.forEach((c, i) => { if (c) { ctx.fillStyle = c; ctx.fillRect(o[0] + (i % n) * cell, o[1] + Math.floor(i / n) * cell, cell, cell); } });
}

// A 32 x 32 grid from an image that is already 32 x 32 (an opened file): pixels under half opacity are clear.
function gridFromImage(img) {
  const grid = new Array(img.w * img.h).fill(null);
  for (let i = 0; i < grid.length; i++) if (img.data[i * 4 + 3] >= 128) grid[i] = rgbToHex(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
  return grid;
}

// ---------- the logo from parts: a port of TeamLogoArt.runs (16 x 16 cells)
function shapePoly(shape) {
  const P = (arr) => arr.map(([x, y]) => [x, y]);
  switch (shape) {
    case "shield": return P([[-0.86, -0.86], [0.86, -0.86], [0.86, 0.15], [0, 0.92], [-0.86, 0.15]]);
    case "diamond": return P([[0, -0.95], [0.95, 0], [0, 0.95], [-0.95, 0]]);
    case "star": { const p = []; for (let i = 0; i < 10; i++) { const r = i % 2 === 0 ? 0.98 : 0.62, a = -Math.PI / 2 + i * Math.PI / 5; p.push([Math.cos(a) * r, (Math.sin(a) * 1.02 + 0.06) * r]); } return p; }
    case "bolt": return P([[-0.2, -0.95], [0.9, -0.95], [0.45, -0.25], [0.95, -0.25], [0.95, 0.35], [0.1, 0.95], [0.25, 0.35], [-0.95, 0.35], [-0.95, -0.25]]);
    case "wing": return P([[-0.95, -0.7], [0.95, -0.9], [0.95, 0.55], [0.3, 0.9], [-0.6, 0.6], [-0.95, 0.1]]);
    case "hex": { const p = []; for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; p.push([Math.cos(a) * 0.98, Math.sin(a) * 0.98]); } return p; }
    case "pennant": return P([[-0.95, -0.8], [0.95, -0.8], [0.95, 0.55], [0, 0.95], [-0.95, 0.55]]);
  }
  return [];
}
function inPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function partsLogoGrid(l, glyphs) {
  const G = 16, inside = [];
  const poly = shapePoly(l.shape);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const px = (x + 0.5) / G * 2 - 1, py = (y + 0.5) / G * 2 - 1;
    inside.push(l.shape === "circle" ? Math.hypot(px, py) <= 0.97 : inPoly(px, py, poly));
  }
  const at = (x, y) => x >= 0 && y >= 0 && x < G && y < G && inside[y * G + x];
  const grid = new Array(G * G).fill(null);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    if (at(x, y)) grid[y * G + x] = dirs.some(([dx, dy]) => !at(x + dx, y + dy)) ? l.trim : l.main;
    else if (dirs.some(([dx, dy]) => at(x + dx, y + dy))) grid[y * G + x] = INK;
  }
  const mono = String(l.mono || "").toUpperCase().slice(0, 2);
  const w = mono.length * 6 - 1, ox = Math.floor((G - w) / 2);
  const oy = Math.floor((G - 7) / 2) + (["shield", "pennant"].includes(l.shape) ? 1 : 0);
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < mono.length; i++) {
    const art = glyphs[mono[i]]; if (!art) continue;
    const rows = art.split(" ");
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) {
      if (rows[gy][gx] !== "1") continue;
      const cx = ox + i * 6 + gx + (pass === 0 ? 1 : 0), cy = oy + gy + (pass === 0 ? 1 : 0);
      if (cx >= 0 && cx < G && cy >= 0 && cy < G) grid[cy * G + cx] = pass === 0 ? INK : l.trim;
    }
  }
  return grid;
}

// Loads a File/Blob into {w, h, data}, scaled to at most `max` on the long side. SVGs without a size get 512.
function loadImageFile(file, max = 512) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      let w = im.naturalWidth || 512, h = im.naturalHeight || 512;
      const k = Math.min(1, max / Math.max(w, h));
      if (/svg/.test(file.type) && Math.max(w, h) < max) { const s = max / Math.max(w, h); w *= s; h *= s; }
      else { w *= k; h *= k; }
      w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(im, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve({ w, h, data: ctx.getImageData(0, 0, w, h).data, url: cv.toDataURL("image/png") });
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file isn't an image this browser can read.")); };
    im.src = url;
  });
}
// The same from a data: URL (autosaved sources, opened files).
function loadImageURL(src, max = 512) {
  return fetchBlob(src).then(b => loadImageFile(b, max));
}
function fetchBlob(dataUrl) {
  const [head, body] = dataUrl.split(",");
  const mime = (head.match(/data:([^;]+)/) || [])[1] || "image/png";
  const bin = head.includes("base64") ? atob(body) : decodeURIComponent(body);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return Promise.resolve(new Blob([arr], { type: mime }));
}
