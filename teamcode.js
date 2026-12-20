// POC-229: team codes, the Team Creator's side of game/scripts/data/team_code.gd (TeamCode). The same format, so read that file's
// notes for the details:
//   PB1-<base64url, no padding> of [compressed length: 3 bytes][CRC-32 of the compressed bytes: 4 bytes][zlib(JSON of pack(file))]
// pack: a player's attributes as "a" (17 numbers in ATTRS order), gear as "g" (only what differs from GEAR), images as
// {w, h, pal, px} (one character a pixel, "." clear). ATTRS, GEAR and PIX are fixed for version 1 and must match team_code.gd
// (team_code_test checks this file for them).
// Compression is the browser's CompressionStream("deflate") (zlib), which is what Godot's COMPRESSION_DEFLATE reads and writes.
const TeamCode = (() => {
  const PREFIX = "PB", VERSION = 1, HEAD = 7, HEAD_CHARS = 10, MAX_BYTES = 8 * 1024 * 1024, MAX_SIDE = 128;
  const ATTRS = ["SPD", "ACC", "AGI", "STR", "STA", "AWR", "THP", "THA", "CTH", "CAR", "BTK", "BLK", "TAK", "COV", "BSH", "KPW", "KAC"];
  const GEAR = { face_mask: "standard", visor: "none", gloves: "none", sleeves: "none", wristbands: "none",
    tape: "none", towel: "none", shoes: "team", sock_height: "high" };
  const PIX = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const SKIP = " \t\r\n\"'` ​‌‍⁠﻿“”‘’«»<>";
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_+/";
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

  // ---------- CRC-32 (IEEE, as zlib and PNG)
  const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xFFFFFFFF; for (const b of bytes) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  // ---------- pack / unpack
  function packPlayer(p) {
    const a = p.attributes;
    if (isObj(a) && !("a" in p) && Object.keys(a).length === ATTRS.length && ATTRS.every(k => Number.isInteger(a[k]))) {
      p.a = ATTRS.map(k => a[k]); delete p.attributes;
    }
    const g = p.gear;
    if (isObj(g) && !("g" in p) && Object.keys(g).length === Object.keys(GEAR).length && Object.keys(GEAR).every(k => typeof g[k] === "string")) {
      const out = {}; for (const k of Object.keys(GEAR)) if (g[k] !== GEAR[k]) out[k] = g[k];
      p.g = out; delete p.gear;
    }
  }
  function unpackPlayer(p) {
    if (Array.isArray(p.a) && p.a.length === ATTRS.length && !("attributes" in p)) {
      const attrs = {}; ATTRS.forEach((k, i) => { attrs[k] = p.a[i]; }); p.attributes = attrs; delete p.a;
    }
    if (isObj(p.g) && !("gear" in p)) {
      const gear = {}; for (const k of Object.keys(GEAR)) gear[k] = k in p.g ? p.g[k] : GEAR[k]; p.gear = gear; delete p.g;
    }
  }
  function eachImage(images, f) {
    for (const k of ["logo", "mark"]) if (k in images) images[k] = f(images[k]);
    if (isObj(images.marks)) for (const k of Object.keys(images.marks)) images.marks[k] = f(images.marks[k]);
  }
  // A grid (n x n of "#rrggbb" or null, as the page keeps its pictures) as a packed image.
  function packGrid(grid, n = 32) {
    const pal = [], px = [];
    for (const c of grid) {
      if (!c) { px.push("."); continue; }
      const hex = String(c).replace("#", "").toLowerCase();
      let i = pal.indexOf(hex);
      if (i < 0) { if (pal.length >= PIX.length) return null; pal.push(hex); i = pal.length - 1; }
      px.push(PIX[i]);
    }
    return { w: n, h: n, pal, px: px.join("") };
  }
  // A packed image as {w, h, grid} ("#rrggbb" or null a pixel), or null when it is not one.
  function unpackGrid(v) {
    if (!isObj(v)) return null;
    const w = v.w | 0, h = v.h | 0, px = String(v.px || ""), pal = Array.isArray(v.pal) ? v.pal : [];
    if (w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE || px.length !== w * h) return null;
    const grid = [];
    for (const ch of px) {
      if (ch === ".") { grid.push(null); continue; }
      const k = PIX.indexOf(ch);
      if (k < 0 || k >= pal.length) return null;
      grid.push("#" + String(pal[k]).toLowerCase());
    }
    return { w, h, grid };
  }
  function walk(file, playerF, imageF) {
    const d = JSON.parse(JSON.stringify(file));
    const ps = d.team && d.team.roster && d.team.roster.players;
    if (Array.isArray(ps)) for (const p of ps) if (isObj(p)) playerF(p);
    if (isObj(d.images)) eachImage(d.images, imageF);
    return d;
  }
  // Images already packed ({w, h, pal, px}: from packGrid) or data URLs pass through as they are.
  const pack = (file) => walk(file, packPlayer, v => v);
  const unpack = (file) => walk(file, unpackPlayer, v => v);

  // ---------- bytes
  async function pipe(bytes, stream) {
    const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
    return new Uint8Array(out);
  }
  function b64url(bytes) {
    let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64bytes(s) {
    let b = s.replace(/-/g, "+").replace(/_/g, "/");
    if (b.length % 4 === 1) b = b.slice(0, -1);
    while (b.length % 4) b += "=";
    const bin = atob(b), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const charsFor = (n) => Math.ceil(n * 4 / 3);

  // The code of a team file (images as data URLs or packed).
  async function encode(file) {
    const json = JSON.stringify(pack(file));
    const data = await pipe(new TextEncoder().encode(json), new CompressionStream("deflate"));
    const all = new Uint8Array(HEAD + data.length), n = data.length, crc = crc32(data);
    all.set([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff, (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff]);
    all.set(data, HEAD);
    return `${PREFIX}${VERSION}-` + b64url(all);
  }

  // A pasted code or team file: {file, code} or {error}; a code's file unpacked (its images stay packed: see unpackGrid).
  async function decode(text) {
    const t = String(text || "").trim();
    if (!t) return { error: "There's nothing to paste: copy a team code first." };
    if (t.length > MAX_BYTES) return { error: "That's too long to be a team." };
    const m = /\bPB\s*(\d+)\s*-/i.exec(t);
    if (!m) {
      let s = t; while (s && SKIP.includes(s[0])) s = s.slice(1);
      if (s.startsWith("{")) {
        while (s && SKIP.includes(s[s.length - 1])) s = s.slice(0, -1);
        try { const d = JSON.parse(s); if (isObj(d)) return { file: d, code: false }; } catch { /* below */ }
        return { error: "That looks like a team file but it isn't whole (it doesn't read as JSON). Copy all of it again." };
      }
      return { error: `That isn't a team code. A team code starts with ${PREFIX}${VERSION}-.` };
    }
    const ver = parseInt(m[1], 10);
    if (ver > VERSION) return { error: `That code is from a newer Pocket Bowl (team code version ${ver}; this page reads version ${VERSION}). Reload the page.` };
    if (ver < 1) return { error: `That isn't a team code. A team code starts with ${PREFIX}${VERSION}-.` };
    const prefixLen = `${PREFIX}${ver}-`.length;
    let body = "";
    for (const ch of t.slice(m.index + m[0].length)) {
      if (B64.includes(ch)) body += ch;
      else if (ch === "=" || SKIP.includes(ch)) continue;
      else break;
    }
    if (body.length < HEAD_CHARS) return { error: `The code is cut off: it has only ${prefixLen + body.length} characters. Copy the whole code again.` };
    const head = b64bytes(body.slice(0, HEAD_CHARS));
    const n = (head[0] << 16) | (head[1] << 8) | head[2], want = charsFor(HEAD + n);
    if (body.length < want) return { error: `The code is cut off: it should be ${prefixLen + want} characters and it's ${prefixLen + body.length}. Copy the whole code again.` };
    const bytes = b64bytes(body.slice(0, want));
    if (bytes.length !== HEAD + n) return { error: "The code is damaged. Copy it again." };
    const data = bytes.subarray(HEAD), crc = ((bytes[3] << 24) | (bytes[4] << 16) | (bytes[5] << 8) | bytes[6]) >>> 0;
    if (crc32(data) !== crc) return { error: "The code is damaged (some of its characters were changed). Copy it again." };
    try {
      const raw = await pipe(data, new DecompressionStream("deflate"));
      const d = JSON.parse(new TextDecoder().decode(raw));
      if (isObj(d)) return { file: unpack(d), code: true };
    } catch { /* below */ }
    return { error: "The code is damaged (it doesn't unpack to a team). Copy it again." };
  }

  return { PREFIX, VERSION, ATTRS, GEAR, PIX, encode, decode, pack, unpack, packGrid, unpackGrid, crc32, eachImage,
    supported: typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined" };
})();
if (typeof module !== "undefined") module.exports = TeamCode;
