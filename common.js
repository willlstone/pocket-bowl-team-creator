// Pocket Bowl Team Creator: what the creator (app.js) and the community gallery (community.js) share: the small DOM helpers, a
// uniform set read from a file and written to one, the clipboard, and where the community's teams live. GAME_DATA comes from
// assets/game_data.js (tools/team_creator/build_assets.py).
"use strict";

const GD = window.GAME_DATA;
const SETS = ["home", "away", "alt"];
const COLOR_LABELS = { jersey: "Jersey", trim: "Trim", pants: "Pants", helmet: "Helmet", socks: "Socks", number: "Number",
  number_outline: "Number outline", facemask: "Face mask", shoes: "Shoes", helmet_stripe_color: "Helmet stripe",
  pants_stripe_color: "Pants stripe", sleeve_stripe_color: "Sleeve stripe" };

// ---------- tiny DOM helper
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") el.style.cssText = v;
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const $ = (s, el = document) => el.querySelector(s);
const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toInt = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
function toast(text) {
  const t = $("#toast"); t.textContent = text; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, 2600);
}

// ---------- the data model (the file's own shapes, filled in)
function defaultUniform() {
  return { jersey: "#cc1a26", trim: "#ffffff", pants: "#e6e6e6", helmet: "#cc1a26", socks: "#cc1a26", number: "#ffffff",
    number_outline: "#000000", _outline: false, facemask: "#4d4d54", shoes: "#ebebeb",
    helmet_stripe_color: "#ffffff", pants_stripe_color: "#ffffff", sleeve_stripe_color: "#ffffff",
    helmet_stripe: "single", pants_stripe: "single", sleeve_stripe: "none", number_font: "block",
    helmet_finish: "", facemask_finish: "", jersey_finish: "", pants_finish: "", number_finish: "",
    helmet_decal: "logo", helmet_decal_side: "both", layers: [],
    // P4: the helmet decal drawn mirrored on his left side (Uniform.helmet_mark_mirror; off for letters), and the chest word
    helmet_mark_mirror: true, chest_word: "", chest_word_color: "", chest_word_outline: "" };
}
const pick = (v, allowed, fallback) => allowed.includes(v) ? v : fallback;
const CLIMATES = ["warm", "temperate", "cold"];     // the game's StadiumLook.CLIMATES
// X-3: the college block's lists and defaults (CustomTeams' COLLEGE_CONFERENCES, CLASS_NAMES, STATES, MAX_RIVALS, the college
// roster size, Tuning.CUSTOM_COLLEGE) and the 75 schools a rival can be (CollegeLooks), from build_assets.py
const CG = GD.college;
const COLLEGE_CONFERENCES = CG.conferences;
// a class year as the page shows it: "" (AUTO), "FR", "RS FR", "SO" ... "RS SR"
const CLASS_CHOICES = ["", ...CG.class_names.flatMap(c => [c, "RS " + c])];
// P4: "ratings" (the team's OVR, OFF, DEF: "" = not given) and "replaces" (a school's abbreviation, "" = none) as well
function blankCollege() { return { conference: "", division: "", prestige: Math.round(CG.defaults.prestige), state: "", rivals: [],
  ratings: { ovr: "", off: "", def: "" }, replaces: "" }; }
// P4: Uniform.chest_word's letters (ChestWordFont.sanitize: A-Z, 0-9, space, & . -; at most 12)
const cleanChestWord = (v) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9 &.\-]/g, "").replace(/\s+/g, " ").slice(0, 12);
// A uniform set from a file (Uniform.from_dict's rules: unknown names = the default, stripes take the trim when unset).
function readUniform(d) {
  const u = defaultUniform();
  d = d && typeof d === "object" ? d : {};
  for (const k of GD.uniform_colors) if (k !== "number_outline") u[k] = normHex(d[k], u[k]);
  for (const k of ["helmet_stripe_color", "pants_stripe_color"]) if (!(k in d)) u[k] = u.trim;
  if (typeof d.number_outline === "string") {
    const m = d.number_outline.trim().replace("#", "");
    u.number_outline = normHex(m.slice(0, 6), "#000000");
    u._outline = !(m.length === 8 && m.slice(6).toLowerCase() === "00");
  }
  u.number_font = pick(d.number_font, GD.number_fonts, "block");
  for (const k of ["helmet_stripe", "pants_stripe", "sleeve_stripe"]) u[k] = pick(d[k], GD.stripes, u[k]);
  for (const [k, list] of Object.entries(GD.finishes)) u[k] = pick(d[k], list, "");
  u.helmet_decal = pick(d.helmet_decal, GD.helmet_decals, "logo");
  u.helmet_decal_side = pick(d.helmet_decal_side, GD.decal_sides, "both");
  u.layers = (Array.isArray(d.layers) ? d.layers : []).filter(l => l && typeof l === "object").slice(0, GD.max_layers).map(readLayer);
  u.helmet_mark_mirror = d.helmet_mark_mirror !== false;           // P4: missing or anything but false = mirrored, as the game reads it
  u.chest_word = cleanChestWord(d.chest_word).trim();
  for (const k of ["chest_word_color", "chest_word_outline"]) u[k] = typeof d[k] === "string" ? (normHex(d[k].slice(0, 7), "") || "") : "";
  return u;
}
function allRegions() {
  return GD.regions.map(r => ({ ...r, lab: false })).concat(GD.lab_pieces.map(p => ({ key: p.key, name: p.name, part: p.part, lab: true })));
}
function readLayer(d) {
  const keys = allRegions().map(r => r.key);
  const cs = Array.isArray(d.colors) ? d.colors : [];
  return { region: pick(d.region, keys, "yoke"), fill: pick(d.fill, GD.fills.map(f => f.key), "solid"),
    colors: [0, 1, 2].map(i => normHex(cs[i], ["#f7c21a", "#121214", "#f2f2f2"][i])),
    side: pick(d.side, GD.layer_sides, "both"), size: pick(d.size, GD.layer_sizes, "bold") };
}
// A uniform set as the file writes it (Uniform.to_dict: finishes, decal and layers only when set).
function writeUniform(u) {
  const out = { number_font: u.number_font, helmet_stripe: u.helmet_stripe, pants_stripe: u.pants_stripe, sleeve_stripe: u.sleeve_stripe };
  for (const k of GD.uniform_colors) out[k] = u[k];
  out.number_outline = u._outline ? u.number_outline : u.number_outline + "00";
  for (const k of Object.keys(GD.finishes)) if (u[k]) out[k] = u[k];
  if (u.helmet_decal !== "logo") out.helmet_decal = u.helmet_decal;
  if (u.helmet_decal_side !== "both") out.helmet_decal_side = u.helmet_decal_side;
  if (u.layers.length) out.layers = u.layers.map(l => ({ region: l.region, fill: l.fill, colors: l.colors.slice(), side: l.side, size: l.size }));
  if (u.helmet_mark_mirror === false) out.helmet_mark_mirror = false;     // P4: written only when off, as the game writes it
  const word = cleanChestWord(u.chest_word).trim();
  if (word) {
    out.chest_word = word;
    if (u.chest_word_color) out.chest_word_color = u.chest_word_color;
    if (u.chest_word_outline) out.chest_word_outline = u.chest_word_outline;
  }
  return out;
}
// Uniform.road(): white jersey, numbers and sleeve stripes in the home jersey colour; light pants take the jersey colour.
function roadOf(home) {
  const u = clone(home);
  u.jersey = "#f2f2f2";
  u.number = home.jersey;
  u.sleeve_stripe_color = home.jersey;
  if (luminance(home.pants) > 0.8) { u.pants = home.jersey; u.pants_stripe_color = "#f2f2f2"; }
  return u;
}

// The wordmark in the game's own 5 x 7 pixel letters (GD.glyphs), gold on a dark drop shadow
function drawWordmark() {
  const cv = $("#brandMark"), text = "POCKET BOWL";
  cv.width = text.length * 6; cv.height = 9;
  const ctx = cv.getContext("2d");
  const put = (dx, dy, color) => {
    ctx.fillStyle = color;
    [...text].forEach((ch, i) => {
      const rows = (GD.glyphs[ch] || GD.glyphs[" "]).split(" ");
      rows.forEach((row, y) => [...row].forEach((b, x) => { if (b === "1") ctx.fillRect(i * 6 + x + dx, y + dy, 1, 1); }));
    });
  };
  put(1, 1, "#04070f"); put(0, 0, "#f4b630");
}

// ---------- the clipboard
// Copies a text that may still be being made (`job`, a promise): Safari only lets a tap write the clipboard, so the copy starts in
// the tap and waits for the text. Resolves to the text; rejects when the browser won't copy.
async function copyText(ready, job) {
  if (ready) { await navigator.clipboard.writeText(ready); return ready; }
  if (window.ClipboardItem && navigator.clipboard.write) {
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": job.then(c => new Blob([c], { type: "text/plain" })) })]);
    return job;
  }
  const c = await job; await navigator.clipboard.writeText(c); return c;
}

// ---------- the community gallery (tools/team_creator/community: the public repo's "community" branch)
// Teams are sent in as issues there (nothing on this site stores them), a person approves each one, and the repo's workflow adds it
// to teams/index.json and teams/<id>.txt. Served from this computer, the page reads the folder beside it instead.
const COMMUNITY = (() => {
  const repo = "willlstone/pocket-bowl-team-creator";
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  return { repo, page: "community.html", local, issues: `https://github.com/${repo}/issues`,
    data: local ? "community/teams/" : `https://raw.githubusercontent.com/${repo}/community/teams/`,
    api: `https://api.github.com/repos/${repo}/issues/` };
})();
// GitHub answers an address much longer than this with an error for somebody who still has to sign in (measured 2026-12-20: 5,600
// characters went through, 7,000 didn't), so a longer code is left out of it and pasted by hand.
const MAX_LINK = 5600;
function issueLink(fields) {
  return `${COMMUNITY.issues}/new?` + Object.entries(fields).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}
// The address that opens the "Share a team" form filled in: {url, whole} (whole: the code fitted in it).
function shareLink(name, code, by) {
  const f = Object.assign({ template: "team.yml", title: `Team: ${name}` }, by ? { by } : {});
  const url = issueLink(Object.assign({}, f, { code }));
  return url.length <= MAX_LINK ? { url, whole: true } : { url: issueLink(f), whole: false };
}
