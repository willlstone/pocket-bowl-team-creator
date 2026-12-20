// Pocket Bowl Team Creator: the pixel previews (helmet side view, player front and back) and the layered portrait
// compositor (the same layer order and colour ramps as PortraitKit). Approximations of the game's 3D look, drawn
// on small grids and scaled up whole.
"use strict";

// A small pixel buffer: cells of "#rrggbb" or null, plus a tag per cell (which part of the body it is).
class Px {
  constructor(w, h) { this.w = w; this.h = h; this.c = new Array(w * h).fill(null); this.t = new Array(w * h).fill(null); }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x, y) { return this.in(x, y) ? this.c[y * this.w + x] : null; }
  tag(x, y) { return this.in(x, y) ? this.t[y * this.w + x] : null; }
  set(x, y, col, tag) { if (this.in(x, y)) { this.c[y * this.w + x] = col; if (tag !== undefined) this.t[y * this.w + x] = tag; } }
  rect(x0, y0, x1, y1, col, tag) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, col, tag); }
  // an ink ring round every filled cell (4 ways)
  outline(ink = "#0a0a12") {
    const add = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.get(x, y)) continue;
      if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push([x, y]);
    }
    for (const [x, y] of add) this.set(x, y, ink, "ink");
  }
  mirror() {
    const o = new Px(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { o.c[y * this.w + x] = this.get(this.w - 1 - x, y); o.t[y * this.w + x] = this.tag(this.w - 1 - x, y); }
    return o;
  }
  paint(cv, bg) {
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height); }
    const k = Math.max(1, Math.floor(Math.min(cv.width / this.w, cv.height / this.h)));
    const ox = (cv.width - k * this.w) >> 1, oy = (cv.height - k * this.h) >> 1;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.c[y * this.w + x]; if (!c) continue;
      ctx.fillStyle = c; ctx.fillRect(ox + x * k, oy + y * k, k, k);
    }
  }
}

// ---------- numbers: the 5 x 7 pixel font in the three number styles
function glyphCells(ch, font, tall) {
  const art = (GAME_DATA.glyphs[ch] || "").split(" ");
  if (art.length < 7) return { w: 0, cells: [] };
  let rows = art.map(r => r.split("").map(v => v === "1"));
  if (tall) rows = [rows[0], rows[1], rows[1], rows[2], rows[3], rows[4], rows[5], rows[5], rows[6]].map(r => r.slice());
  const H = rows.length;
  let cells = new Set(), w = 5;
  rows.forEach((r, y) => r.forEach((v, x) => { if (v) cells.add(x + "," + y); }));
  // every style is bold (drawn twice, one cell apart, as the game's UI font is)
  const bold = new Set(cells); cells.forEach(k => { const [x, y] = k.split(",").map(Number); bold.add((x + 1) + "," + y); });
  cells = bold; w = 6;
  if (font === "slab") {         // slab serifs: the top and bottom rows reach one cell further each way
    const add = [];
    for (const y of [0, H - 1]) {
      const xs = [...cells].map(k => k.split(",").map(Number)).filter(([, yy]) => yy === y).map(([x]) => x);
      if (xs.length) { add.push((Math.min(...xs) - 1) + "," + y, (Math.max(...xs) + 1) + "," + y); }
    }
    add.forEach(k => cells.add(k));
    const shifted = new Set(); cells.forEach(k => { const [x, y] = k.split(",").map(Number); shifted.add((x + 1) + "," + y); });
    cells = shifted; w = 8;
  } else if (font === "round") {   // round: the corner cells of every stroke end are knocked off
    const del = [];
    cells.forEach(k => {
      const [x, y] = k.split(",").map(Number);
      const n = (dx, dy) => cells.has((x + dx) + "," + (y + dy));
      const horiz = n(-1, 0) + n(1, 0), vert = n(0, -1) + n(0, 1);
      if (horiz === 1 && vert === 1 && !n(-1, -1) && !n(1, 1) && !n(1, -1) && !n(-1, 1)) del.push(k);
    });
    del.forEach(k => cells.delete(k));
  }
  return { w, h: H, cells: [...cells].map(k => k.split(",").map(Number)) };
}
function drawNumber(px, text, cx, y, font, color, outline, tall, clipTags) {
  const gs = String(text).split("").map(ch => glyphCells(ch, font, tall));
  const total = gs.reduce((a, g) => a + g.w, 0) + Math.max(0, gs.length - 1);
  let x = Math.round(cx - total / 2);
  const pts = [];
  for (const g of gs) { for (const [gx, gy] of g.cells) pts.push([x + gx, y + gy]); x += g.w + 1; }
  const ok = (a, b) => !clipTags || clipTags.includes(px.tag(a, b));
  if (outline) {
    const on = new Set(pts.map(p => p.join(",")));
    for (const [a, b] of pts) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (!on.has((a + dx) + "," + (b + dy)) && ok(a + dx, b + dy)) px.set(a + dx, b + dy, outline);
  }
  for (const [a, b] of pts) if (ok(a, b)) px.set(a, b, color);
}

// ---------- helmet, side view (64 x 52 cells), facing right: his left side
function helmetPx(u, decalGrid16, number, side) {
  const W = 64, H = 52, px = new Px(W, H);
  const shell = (x, y) => {
    const e = ((x - 30) / 25) ** 2 + ((y - 25) / 22) ** 2;
    if (e > 1 || y > 41) return false;
    if (x >= 41 && y >= 27) return false;                  // the face opening
    if (x < 13 && y > 35) return false;                    // the back of the shell curls in
    return true;
  };
  const fin = u.helmet_finish || "";
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!shell(x, y)) continue;
    let c = u.helmet;
    const hl = ((x - 28) / 15) ** 2 + ((y - 11) / 6.5) ** 2;
    if (fin === "chrome") c = (Math.floor(y / 4) % 3 === 0) ? lighten(u.helmet, 0.55) : (Math.floor(y / 4) % 3 === 2 ? darken(u.helmet, 0.35) : u.helmet);
    else if (fin !== "matte" && hl <= 1) c = lighten(u.helmet, fin === "gloss" ? 0.42 : fin === "metallic" ? 0.5 : 0.3);
    if (y >= 36 || (x < 16 && y > 30)) c = darken(c, fin === "metallic" ? 0.35 : 0.22);
    px.set(x, y, c, "shell");
  }
  if (fin === "gloss" || fin === "chrome") { px.set(24, 8, "#ffffff"); px.set(25, 8, "#ffffff"); px.set(24, 9, "#ffffff"); }
  // the centre stripe runs over the crown: from the side it is a band along the top of the shell
  const bands = { none: [], single: [1, 2], double: [1, 3], triple: [1, 2, 4] }[u.helmet_stripe] || [];
  if (bands.length) for (let x = 9; x <= 53; x++) {
    let top = -1; for (let y = 0; y < H; y++) if (shell(x, y)) { top = y; break; }
    if (top < 0) continue;
    for (const b of bands) if (shell(x, top + b) && top < 14) px.set(x, top + b, u.helmet_stripe_color, "stripe");
  }
  // the ear hole
  for (let y = 27; y <= 33; y++) for (let x = 24; x <= 30; x++) {
    const r = Math.hypot(x - 27, y - 30);
    if (r <= 1.6) px.set(x, y, "#141418"); else if (r <= 2.6) px.set(x, y, darken(u.helmet, 0.35));
  }
  // the decal (16 x 16) on the side of the shell, clipped to it
  if (decalGrid16) decalGrid16.forEach((c, i) => {
    const x = 15 + (i % 16), y = 9 + Math.floor(i / 16);
    if (c && shell(x, y)) px.set(x, y, c, "decal");
  });
  if (number !== null && number !== undefined) drawNumber(px, number, 24, 13, u.number_font, u.number, u.number_outline && u.number_outline.length === 7 ? u.number_outline : INK, false, ["shell", "stripe"]);
  px.outline();
  // the face mask: chunky bars in front of the face opening
  const mf = u.facemask_finish || "";
  const m = u.facemask, mh = mf === "chrome" || mf === "metallic" ? lighten(m, 0.4) : mf === "gloss" ? lighten(m, 0.25) : m, ms = darken(m, 0.35);
  const bar = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px.set(x, y, (y === y0 && mf) ? mh : m, "mask"); };
  bar(41, 27, 42, 41);              // where it bolts to the shell
  bar(41, 27, 56, 28);              // top bar
  bar(41, 33, 57, 34);              // middle bar
  bar(43, 39, 56, 40);              // bottom bar
  bar(55, 26, 57, 41);              // the front upright
  for (let x = 42; x <= 57; x++) { if (px.tag(x, 29) === "mask" || !px.get(x, 29)) px.set(x, 29, ms); if (!px.get(x, 35)) px.set(x, 35, ms); }
  // the chin strap and cup
  for (let x = 32; x <= 47; x++) px.set(x, 42 + (x > 40 ? 1 : 0), "#e8e8e8");
  px.rect(45, 42, 52, 44, "#f2f2f2", "chin");
  if (side === "right") return px.mirror();
  return px;
}

// ---------- a player, front or back (40 x 60 cells)
const PLAYER_W = 40, PLAYER_H = 60;
// The zones of the body (tags) a layer region may cover, and which cells the regions are.
function inRegion(region, x, y, tag, view) {
  const jer = tag === "jersey" || tag === "sleeve" || tag === "collar";
  switch (region) {
    case "yoke": return jer && y <= 16;
    case "sleeve": return tag === "sleeve";
    case "cuff": return tag === "sleeve" && y >= 20;
    case "collar": return tag === "collar";
    case "chest_band": return tag === "jersey" && y >= 20 && y <= 22;
    case "side_panel": return tag === "jersey" && y >= 18 && (x <= 13 || x >= 26);
    case "jersey": return jer;
    case "pants_panel": return tag === "pants" && (x <= 13 || x >= 26);
    case "knee_band": return tag === "pants" && y >= 41 && y <= 43;
    case "pants": return tag === "pants";
    case "helmet_side": return tag === "shell" && (x <= 15 || x >= 24);
    case "helmet_band": return tag === "shell" && x >= 18 && x <= 21;
    case "helmet_back": return view === "back" && tag === "shell" && y >= 5;
    case "sock_band": return tag === "sock" && y >= 47 && y <= 48;
  }
  return false;     // Uniform Lab pieces: drawn in the game only
}
function fillColor(l, x, y, box, hisRight) {
  let [a, b, c] = l.colors;
  if (l.side === "swap" && hisRight) [a, b] = [b, a];
  const u = { bold: 2, medium: 2, fine: 1 }[l.size] || 2;
  switch (l.fill) {
    case "stripes": return Math.floor(y / u) % 2 ? b : a;
    case "checks": return (Math.floor(x / u) + Math.floor(y / u)) % 2 ? b : a;
    case "split": return hisRight ? b : a;
    case "diagonal": return Math.floor((x + y) / u) % 2 ? b : a;
    case "fade": { const t = (y - box[1]) / Math.max(1, box[3] - box[1]); return t < 0.25 ? a : t < 0.5 ? mixHex(a, b, 0.33) : t < 0.75 ? mixHex(a, b, 0.66) : b; }
    case "pinstripe": { const k = Math.floor(x / u) % 4; return k === 1 ? b : k === 3 ? c : a; }
  }
  return a;
}
function playerPx(u, view, opts = {}) {
  const px = new Px(PLAYER_W, PLAYER_H);
  const skin = opts.skin || "#996645", back = view === "back";
  // helmet
  for (let y = 0; y <= 11; y++) for (let x = 12; x <= 27; x++) {
    if (((x - 19.5) / 6.6) ** 2 + ((y - 6) / 6.2) ** 2 <= 1) {
      let c = u.helmet;
      if (u.helmet_finish !== "matte" && ((x - 17) / 2.5) ** 2 + ((y - 2.5) / 1.6) ** 2 <= 1) c = lighten(u.helmet, 0.35);
      px.set(x, y, c, "shell");
    }
  }
  const hs = { none: [], single: [19, 20], double: [18, 21], triple: [17, 19, 20, 22] }[u.helmet_stripe] || [];
  if (!back) {
    for (let y = 5; y <= 10; y++) for (let x = 16; x <= 23; x++) px.set(x, y, skin, "face");
    px.set(17, 6, "#1a1a1a", "face"); px.set(22, 6, "#1a1a1a", "face");
  }
  // neck, shoulders, torso
  px.rect(17, 12, 22, 12, skin, "skin");
  px.rect(10, 13, 29, 16, u.jersey, "jersey");
  px.rect(12, 17, 27, 30, u.jersey, "jersey");
  px.rect(6, 14, 9, 21, u.jersey, "sleeve"); px.rect(30, 14, 33, 21, u.jersey, "sleeve");
  px.rect(8, 13, 9, 13, u.jersey, "sleeve"); px.rect(30, 13, 31, 13, u.jersey, "sleeve");
  px.rect(17, 13, 22, 13, u.trim, "collar");
  if (!back) px.rect(18, 14, 21, 14, u.trim, "collar"), px.set(19, 15, u.trim, "collar"), px.set(20, 15, u.trim, "collar");
  // arms and hands
  px.rect(6, 22, 8, 29, skin, "skin"); px.rect(31, 22, 33, 29, skin, "skin");
  px.rect(6, 30, 8, 31, opts.gloves || skin, "hand"); px.rect(31, 30, 33, 31, opts.gloves || skin, "hand");
  // pants, socks, shoes
  px.rect(12, 31, 27, 36, u.pants, "pants");
  px.rect(12, 37, 18, 44, u.pants, "pants"); px.rect(21, 37, 27, 44, u.pants, "pants");
  px.rect(13, 45, 18, 54, u.socks, "sock"); px.rect(21, 45, 26, 54, u.socks, "sock");
  px.rect(12, 55, 18, 57, u.shoes, "shoe"); px.rect(21, 55, 27, 57, u.shoes, "shoe");
  // layers, in order, over the colours (the stripes, numbers and decal stay on top)
  for (const l of u.layers || []) {
    const cells = [];
    for (let y = 0; y < PLAYER_H; y++) for (let x = 0; x < PLAYER_W; x++) {
      const t = px.tag(x, y); if (!t) continue;
      if (!inRegion(l.region, x, y, t, view)) continue;
      const hisRight = back ? x >= 20 : x < 20;      // facing us, his right is on our left
      if (l.side === "left" && hisRight) continue;
      if (l.side === "right" && !hisRight) continue;
      cells.push([x, y, hisRight]);
    }
    if (!cells.length) continue;
    const box = [Math.min(...cells.map(c => c[0])), Math.min(...cells.map(c => c[1])), Math.max(...cells.map(c => c[0])), Math.max(...cells.map(c => c[1]))];
    for (const [x, y, hr] of cells) px.set(x, y, fillColor(l, x, y, box, hr));
  }
  // stripes
  for (const x of hs) for (let y = 0; y <= (back ? 10 : 4); y++) if (px.tag(x, y) === "shell") px.set(x, y, u.helmet_stripe_color);
  const ss = { none: [], single: [19, 20], double: [17, 19], triple: [16, 18, 20] }[u.sleeve_stripe] || [];
  for (const y of ss) { px.rect(6, y, 9, y, u.sleeve_stripe_color); px.rect(30, y, 33, y, u.sleeve_stripe_color); }
  const ps = { none: [], single: [[12, 13]], double: [[12], [14]], triple: [[12], [14], [16]] }[u.pants_stripe] || [];
  for (const cols of ps) for (const x of cols) for (let y = 31; y <= 44; y++) {
    if (px.tag(x, y) === "pants") px.set(x, y, u.pants_stripe_color);
    const mx = PLAYER_W - 1 - x; if (px.tag(mx, y) === "pants") px.set(mx, y, u.pants_stripe_color);
  }
  // the number, then the face mask on top
  const outline = u.number_outline && u.number_outline.length === 7 ? u.number_outline : null;
  if (opts.number !== undefined && opts.number !== null && opts.number !== "") {
    const fc = u.number_finish === "foil" ? lighten(u.number, 0.2) : u.number;
    drawNumber(px, opts.number, 20, back ? 16 : 18, u.number_font, fc, outline, back, ["jersey", "collar"]);
  }
  if (!back) {
    for (const y of [8, 10]) px.rect(15, y, 24, y, u.facemask, "mask");
    for (const x of [16, 23]) px.rect(x, 8, x, 11, u.facemask, "mask");
  }
  px.outline();
  return px;
}

// ---------- the layered portrait (a port of PortraitKit.layer_files / compose_files)
const Portrait = (() => {
  const W = 80, H = 86;
  let M = null, layers = null, ready = null;
  function load() {
    if (ready) return ready;
    M = GAME_DATA.portrait.manifest;
    ready = new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        const cv = document.createElement("canvas"); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(im, 0, 0);
        const all = ctx.getImageData(0, 0, cv.width, cv.height).data;
        layers = new Map();
        for (const [file, p] of Object.entries(PORTRAIT_ATLAS.layers)) {
          const out = new Uint8ClampedArray(W * H * 4);
          if (p) {
            const [ax, ay, w, h, dx, dy] = p;
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
              const s = ((ay + y) * cv.width + ax + x) * 4, o = ((dy + y) * W + dx + x) * 4;
              out[o] = all[s]; out[o + 1] = all[s + 1]; out[o + 2] = all[s + 2]; out[o + 3] = all[s + 3];
            }
          }
          layers.set(file, out);
        }
        resolve();
      };
      im.onerror = () => reject(new Error("The portrait parts didn't load."));
      im.src = PORTRAIT_ATLAS.png;
    });
    return ready;
  }
  const part = (kind, id) => (M.parts[kind] || []).find(p => p.id === id) || null;
  const ids = (kind) => (M.parts[kind] || []).map(p => p.id);
  function rgb01(hex) { return hexToRgb(hex).map(v => v / 255); }
  function teamRamp(hex) {
    const c = rgb01(hex);
    const out = [0.35, 0.6, 0.78, 0.9, 1.0].map(k => c.map(v => v * k));
    out.push(c.map(v => v + (1 - v) * 0.3));
    return out;
  }
  function natural(r) {
    if (r.brow_color) return r.brow_color;
    const hc = r.hair_color || "black";
    return GAME_DATA.portrait.dyed.includes(hc) ? "dark_brown" : hc;
  }
  function layerFiles(r) {
    const files = [];
    const jer = part("jersey", r.jersey || "plain_trim") || M.parts.jersey[0];
    const hw = r.headwear ? part("headwear", r.headwear) || {} : {};
    const shape = part("head", r.head_shape) ? r.head_shape : "standard";
    const sub = (p, f) => p.per_head_shape ? f.replace("%s", shape) : f;
    files.push(sub(jer, jer.back), `head_${shape}.png`, `nose_${r.nose || "standard"}.png`);
    if (r.ears) { const p = part("ears", r.ears); if (p) files.push(...p.files); }
    if (hw.under_jersey) files.push(sub(hw, hw.file));
    files.push(sub(jer, jer.file));
    const fh = r.facial_hair ? part("facial_hair", r.facial_hair) : null;
    if (fh && !hw.hides_facial_hair) files.push(fh.file.replace("%s", shape));
    if (r.neck) { const nk = part("neck", r.neck); if (nk) files.push(sub(nk, nk.file)); }
    const extras = hw.hides_face_extra ? [] : (r.face_extra || []).map(fx => part("face_extra", fx)).filter(Boolean);
    for (const p of extras) if (p.under_eyes) files.push(...p.files);
    files.push(`eyes_${r.expr || "neutral"}.png`);
    if (!hw.hides_mouth) { files.push(`mouth_${r.expr || "neutral"}.png`); if (r.grill) files.push("mouthextra_grill.png"); }
    for (const p of extras) if (!p.under_eyes) files.push(...p.files);
    if (r.eyewear) files.push(`eyewear_${r.eyewear}.png`);
    if (!hw.hides_hair && r.hair) files.push(`hair_${r.hair}.png`);
    if (hw.file && !hw.under_jersey) files.push(sub(hw, hw.file));
    return files;
  }
  // r: a recipe; u: the uniform set ({jersey, trim, sleeve_stripe_color}). Returns ImageData (80 x 86).
  function compose(r, u) {
    const hair = M.ramps.hair;
    const ramps = [
      M.ramps.skin[Math.max(0, Math.min(4, r.skin ?? 2))],
      hair[r.hair_color] || hair.black,
      teamRamp(u.jersey), teamRamp(u.trim), teamRamp(u.sleeve_stripe_color || u.trim),
      r.gear_color === "team" ? teamRamp(u.jersey) : (M.ramps.gear[r.gear_color] || M.ramps.gear.white),
      hair[natural(r)] || hair.dark_brown,
    ];
    const img = new ImageData(W, H), out = img.data;
    for (const f of layerFiles(r)) {
      const d = layers.get(f); if (!d) continue;
      for (let o = 0; o < d.length; o += 4) {
        const a = d[o + 3];
        if (a === 0) continue;
        if (a >= 250 && a < 255) {        // keyed: R = ramp, G = shade (a canvas may round 254 a step)
          const c = ramps[d[o]] && ramps[d[o]][Math.min(5, d[o + 1])];
          if (!c) continue;
          out[o] = Math.round(c[0] * 255); out[o + 1] = Math.round(c[1] * 255); out[o + 2] = Math.round(c[2] * 255);
        } else { out[o] = d[o]; out[o + 1] = d[o + 1]; out[o + 2] = d[o + 2]; }
        out[o + 3] = 255;
      }
    }
    return img;
  }
  const work = document.createElement("canvas"); work.width = W; work.height = H;
  // Draws the recipe into a canvas: the whole bust, or the head crop (head = true), on bg.
  function draw(cv, r, u, head = false, bg = null) {
    if (!layers) return;
    work.getContext("2d").putImageData(compose(r, u), 0, 0);
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height); }
    const [sx, sy, sw, sh] = head ? GAME_DATA.portrait.head_crop : [0, 0, W, H];
    const k = Math.min(cv.width / sw, cv.height / sh);
    ctx.imageSmoothingEnabled = k < 1;
    const dw = sw * (k >= 1 ? Math.floor(k) : k), dh = sh * (k >= 1 ? Math.floor(k) : k);
    ctx.drawImage(work, sx, sy, sw, sh, Math.floor((cv.width - dw) / 2), Math.floor((cv.height - dh) / 2), dw, dh);
  }
  // A random recipe with the game's weights (PortraitKit._seed_recipe's odds; Math.random, not a player seed).
  function pickW(ids_, ws) { let t = Math.random() * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < ids_.length; i++) { t -= ws[i]; if (t < 0) return ids_[i]; } return ids_[ids_.length - 1]; }
  const TEXTURED = ["dreads_long", "buzz", "twists", "freeform", "fade", "caesar", "high_top", "afro", "locs_short", "locs_long",
    "cornrows", "curly_top", "topknot", "curls", "box_braids", "short_dreads", "red_curls", "long_curls", "sponge",
    "tipped_locs", "short_twists", "locs_swept", "big_afro", "curly_mullet", "dyed_crop"];
  function random(skin) {
    const r = {};
    r.skin = skin ?? Math.floor(Math.random() * 5);
    const hairs = ids("hair");
    const hw = hairs.map(h => TEXTURED.includes(h) ? [0.4, 0.6, 1, 1.6, 1.8][r.skin] : [1.6, 1.4, 1, 0.3, 0.2][r.skin]);
    r.hair = Math.random() < 0.06 ? "" : pickW(hairs, hw);
    r.hair_color = pickW(["black", "dark_brown", "brown", "blond", "red", "gray"],
      [[14, 28, 26, 22, 7, 3], [22, 34, 26, 12, 4, 2], [45, 38, 14, 1, 1, 1], [72, 26, 1, 0, 0, 1], [80, 19, 0, 0, 0, 1]][r.skin]);
    r.expr = GAME_DATA.portrait.calm[Math.floor(Math.random() * GAME_DATA.portrait.calm.length)];
    const js = ids("jersey"); r.jersey = js[Math.floor(Math.random() * js.length)];
    const h = Math.random(); r.headwear = h < 0.10 ? "headband" : h < 0.13 ? "balaclava" : "";
    r.gear_color = ["white", "black", "team", "white"][Math.floor(Math.random() * 4)];
    r.neck = Math.random() < 0.08 ? "chain" : Math.random() < 0.04 ? "chain_cross" : "";
    r.grill = Math.random() < 0.04;
    r.face_extra = []; if (Math.random() < 0.22) r.face_extra.push("eyeblack"); if (Math.random() < 0.08) r.face_extra.push("nosestrip");
    r.head_shape = pickW(["standard", "wide", "heavy", "narrow"], [40, 25, 20, 15]);
    r.nose = pickW(["standard", "wide", "narrow", "button", "long"], [35, 25, 15, 15, 10]);
    r.facial_hair = pickW(["", "stubble", "full_short", "full", "rounded", "patchy", "chinstrap", "moustache", "long",
      "shadow_goatee", "goatee", "viking", "circle", "light_full", "handlebar", "pencil_strap", "big_full"],
      [48, 10, 9, 7, 5, 6, 6, 5, 4, 5, 6, 2, 5, 5, 2, 3, 4]);
    r.eyewear = Math.random() < 0.02 ? "shades" : "";
    r.ears = Math.random() < 0.12 ? "studs" : "";
    return r;
  }
  // PortraitKit.sync_appearance: the 3D look (skin tone, helmet hair, hair colour) that matches a recipe.
  function syncAppearance(app, r) {
    if (r.skin !== undefined) {
      const ramp = M.ramps.skin[Math.max(0, Math.min(4, r.skin))][3];
      const lum = 0.2126 * ramp[0] + 0.7152 * ramp[1] + 0.0722 * ramp[2];
      let best = 0;
      GAME_DATA.skin_tones.forEach((h, i) => { if (Math.abs(luminance(h) - lum) < Math.abs(luminance(GAME_DATA.skin_tones[best]) - lum)) best = i; });
      app.skin_tone = best;
    }
    // (PortraitKit.HELMET_HAIR: the portrait styles that wear the 3D curls or flow)
    const HELMET_HAIR = { long_curls: "curls", curly_mullet: "curls", mullet: "flow", mullet_blond: "flow", long_wavy: "flow", surfer: "flow" };
    if (r.hair !== undefined) app.hair = r.hair === "" ? "none" : (HELMET_HAIR[r.hair] || (part("hair", r.hair) || {}).helmet_hair || "short");
    if (GAME_DATA.hair_color_names.includes(r.hair_color)) app.hair_color = GAME_DATA.hair_color_names.indexOf(r.hair_color);
  }
  return { load, draw, compose, random, ids, part, syncAppearance, manifest: () => M, isReady: () => !!layers };
})();
