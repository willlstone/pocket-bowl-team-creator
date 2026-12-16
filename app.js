// Pocket Bowl Team Creator (POC-202): makes a custom team and writes it as a pocket-bowl-team version 2 file
// (X-3: a pro team, or a college team with a `college` block and class years: docs/custom_teams.md "College teams")
// (docs/custom_teams.md). Plain DOM, no libraries; works from file://. GAME_DATA and PORTRAIT_ATLAS come from
// assets/*.js (tools/team_creator/build_assets.py).
"use strict";

const GD = window.GAME_DATA;
const STORE_KEY = "pocketbowl.teamcreator.1";
const MADE_WITH = "Pocket Bowl Team Creator 1";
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

function normPosition(p) {
  const up = String(p || "").trim().toUpperCase();
  if (GD.positions.includes(up)) return up;
  return GD.position_aliases[up] || "WR";
}
function archetype(pos, shift = 0) {
  const a = GD.archetypes[pos] || GD.archetypes.WR, out = {};
  for (const k of GD.attributes) out[k] = clamp(Math.round(a[k] + shift), 40, 99);
  return out;
}
function defaultGear() { const g = {}; for (const [k, list] of Object.entries(GD.gear_fields)) g[k] = list[0]; return g; }
function newPlayer(pos = "WR", id = 1) {
  const b = GD.position_build[pos] || [72, 210];
  return { id, first_name: "", last_name: "", number: 0, position: pos, age: 22, height_in: b[0], weight_lb: b[1],
    attributes: archetype(pos), appearance: { skin_tone: -1, body_type: "standard", face: -1, hair: "none", hair_color: 0 },
    gear: defaultGear() };
}
// A player from a file (PlayerData.from_dict's ranges); unknown keys are kept and written back.
function readPlayer(d, id) {
  d = d && typeof d === "object" ? d : {};
  const p = Object.assign(clone(d), newPlayer(normPosition(d.position), toInt(d.id, id) > 0 ? toInt(d.id, id) : id));
  p.first_name = String(d.first_name ?? ""); p.last_name = String(d.last_name ?? "");
  p.number = clamp(toInt(d.number, 0), 0, 99);
  p.age = clamp(toInt(d.age, 22), 14, 60);
  p.height_in = clamp(toInt(d.height_in, 72), 48, 96);
  p.weight_lb = clamp(toInt(d.weight_lb, 210), 100, 450);
  const at = d.attributes && typeof d.attributes === "object" ? d.attributes : {};
  for (const k of GD.attributes) p.attributes[k] = clamp(toInt(at[k], 50), 40, 99);
  const ap = d.appearance && typeof d.appearance === "object" ? d.appearance : {};
  p.appearance = Object.assign({}, ap, {
    skin_tone: clamp(toInt(ap.skin_tone, -1), -1, GD.skin_tones.length - 1),
    body_type: pick(ap.body_type, GD.body_types, "standard"), face: Math.max(-1, toInt(ap.face, -1)),
    hair: pick(ap.hair, GD.hair_styles, "none"), hair_color: clamp(toInt(ap.hair_color, 0), 0, GD.hair_colors.length - 1) });
  if (ap.portrait && typeof ap.portrait === "object" && Object.keys(ap.portrait).length) p.appearance.portrait = cleanPortrait(ap.portrait);
  else delete p.appearance.portrait;
  const g = d.gear && typeof d.gear === "object" ? d.gear : {};
  p.gear = {}; for (const [k, list] of Object.entries(GD.gear_fields)) p.gear[k] = pick(g[k], list, list[0]);
  readTerms(p, d);
  readClass(p, d);
  return p;
}
// X-3: a file player's class year as CustomTeams.class_of reads it: "FR".."SR" (any case, "RS SO" a redshirt) or 1-4 (a college
// save's roster EXPORT); `redshirt` true or "used". Kept as p.class_year ("FR".."SR") and p.redshirt (true), else no keys (AUTO).
function readClass(p, d) {
  delete p.class_year; delete p.redshirt;
  let year = "", rs = false;
  const v = d.class_year;
  if (typeof v === "number" && v >= 1 && v <= 4) year = CG.class_names[Math.round(v) - 1] || "";
  else if (typeof v === "string") {
    let s = v.trim().toUpperCase().replace(/-/g, " ");
    if (s.startsWith("RS")) { rs = true; s = s.slice(2).trim(); }
    if (CG.class_names.includes(s)) year = s;
  }
  rs = rs || d.redshirt === true || (typeof d.redshirt === "string" && d.redshirt.trim().toLowerCase() === "used");
  if (year) { p.class_year = year; if (rs) p.redshirt = true; }
}
function classText(p) { return p.class_year ? (p.redshirt ? "RS " : "") + p.class_year : ""; }
function setClass(p, text) {
  delete p.class_year; delete p.redshirt;
  const s = String(text || "");
  const year = s.replace(/^RS /, "");
  if (CG.class_names.includes(year)) { p.class_year = year; if (s.startsWith("RS ")) p.redshirt = true; }
}
// CustomTeams.class_years_by_age (Tuning.CUSTOM_COLLEGE): a class year for each of `players` (none with one) by age. All of them
// max_age or younger: clamp(age - fr_age + 1, 1, 4), RS when older than fr_age + 3. Else (a pro roster) the i-th youngest of n
// (ties in roster order) gets 1 + floor(4 i / n) and his age becomes fr_age + class - 1. Returns how many ages changed.
function classYearsByAge(players) {
  const fr = Math.round(CG.defaults.fr_age), top = Math.round(CG.defaults.max_age);
  if (players.every(p => p.age <= top)) {
    for (const p of players) setClass(p, (p.age > fr + 3 ? "RS " : "") + CG.class_names[clamp(p.age - fr + 1, 1, 4) - 1]);
    return 0;
  }
  const order = players.map((p, i) => i).sort((a, b) => players[a].age - players[b].age || a - b);
  let aged = 0;
  order.forEach((k, i) => {
    const p = players[k], year = 1 + Math.floor(4 * i / players.length);
    setClass(p, CG.class_names[year - 1]);
    if (p.age !== fr + year - 1) aged++;
    p.age = fr + year - 1;
  });
  return aged;
}
const isCollege = () => S.team.mode === "college";
// Appearance.clean_portrait: known keys of the right type only.
function cleanPortrait(d) {
  const out = {};
  for (const [k, t] of Object.entries(GD.portrait_keys)) {
    if (!(k in d)) continue;
    const v = d[k];
    if (t === "int" && Number.isInteger(v)) out[k] = v;
    else if (t === "string" && typeof v === "string") out[k] = v;
    else if (t === "bool" && typeof v === "boolean") out[k] = v;
    else if (t === "array" && Array.isArray(v)) out[k] = v.filter(x => typeof x === "string");
  }
  return out;
}
function ovr(p) {
  const w = GD.ovr_weights[p.position]; if (!w) return 0;
  let t = 0; for (const [k, v] of Object.entries(w)) t += v * clamp(p.attributes[k] ?? 50, 40, 99);
  return Math.round(t);
}

// ---------- POC-235: dev traits and franchise contracts (docs/custom_teams.md, "A player": `dev` and `contract`)
// A player's `dev` is one of GD.devs or absent (AUTO: a franchise draws it); his `contract` is {salary: tenths of $1M, years} or
// absent (AUTO: a franchise gives him one). The money is the game's Contracts in season 1's money, from GD.contracts
// (build_assets.py reads Tuning.CONTRACTS): the game checks the same rules again when it imports the file.
const CT = GD.contracts;
const CAP = Math.round(CT.cap * 10), MIN_SAL = Math.max(Math.round(CT.min_salary * 10), 1), MAX_YEARS = Math.round(CT.max_years);
// Contracts.money: 124 -> "$12.4M"
function money(t) { const a = Math.abs(t); return `${t < 0 ? "-" : ""}$${Math.floor(a / 10)}.${a % 10}M`; }
// Contracts.value_at in season 1 (inflation 1): what the game would pay a player of this position, OVR and age, in tenths
function valueAt(pos, o, age) {
  const t = clamp((o - CT.value_floor_ovr) / (CT.value_top_ovr - CT.value_floor_ovr), 0, 1);
  const raw = CT.min_salary + (GD.contract_positions[pos] ?? 0.3) * CT.top_pay * Math.pow(t, CT.value_power);
  const ageF = Math.max(CT.age_floor, 1.0 - CT.age_drop * Math.max(0, age - CT.age_full));
  return Math.max(Math.round(raw * ageF * 10.0), MIN_SAL);
}
// Contracts.asked_years: the seasons a player of this age asks for
function askedYears(age) { for (const [a, y] of GD.contract_years) if (age <= a) return y; return 1; }
// Contracts.clamp_deal: salary from the minimum to the cap, years from 1 to max_years
function clampDeal(salary, years) { return { salary: clamp(Math.round(salary), MIN_SAL, CAP), years: clamp(Math.round(years), 1, MAX_YEARS) }; }
function defaultDeal(p) { return { salary: valueAt(p.position, ovr(p), p.age), years: askedYears(p.age) }; }
// A file's dev and contract read as CustomTeams.terms_of reads them (a bad dev or contract dropped, a missing part the default)
function readTerms(p, d) {
  delete p.dev; delete p.contract;
  if (typeof d.dev === "string" && GD.devs.includes(d.dev.trim().toUpperCase())) p.dev = d.dev.trim().toUpperCase();
  const c = d.contract;
  if (c && typeof c === "object" && !Array.isArray(c)) {
    const def = defaultDeal(p);
    p.contract = clampDeal(typeof c.salary === "number" ? c.salary : def.salary, typeof c.years === "number" ? c.years : def.years);
  }
}
// What the contracts set add up to a year, and how many players have one
function payroll() { let total = 0, n = 0; for (const p of S.players) if (p.contract) { total += p.contract.salary; n++; } return { total, n }; }

// ---------- state
function blankState() {
  const home = defaultUniform();
  return {
    team: { city: "", nickname: "", abbr: "", base_front: "4-3", conference: "", division: "", climate: "auto", logo: { shape: "shield", mono: "", main: "#cc1a26", trim: "#ffffff" },
      mode: "pro", college: blankCollege() },     // X-3: "pro" or "college"; the college block (written only for a college team)
    collegeExtra: {},               // keys of an opened file's college block this page doesn't edit, written back as they were
    extra: {}, top: {},             // keys of an opened file this page doesn't edit, written back as they were
    sets: { home, away: roadOf(home), alt: clone(home) }, useAlt: false,
    players: [], depth: {},
    images: { logo: null, mark: null },
    meta: { abbrTouched: false, logo: { src: null, removeBg: true, tolerance: 12, colors: 6, ink: true },
      mark: { src: null, removeBg: true, tolerance: 12, colors: 6, ink: true }, ref: { src: null, palette: [] } },
  };
}
let S = blankState();
let ui = { tab: "team", set: "home", sel: null, sort: { key: "number", dir: 1 }, tool: { logo: null, mark: null }, previewNumber: 12, shift: 0 };
let armed = null;                     // a swatch colour waiting to be applied to the next colour field tapped
let drawers = [];                     // redraws for the current view

function save() {
  clearTimeout(save.t);
  save.t = setTimeout(() => {
    const data = JSON.stringify({ v: 1, S, ui: { tab: ui.tab, set: ui.set } });
    try { localStorage.setItem(STORE_KEY, data); }
    catch {
      try {             // over the quota: keep the team, drop the source images (the 32 x 32 results stay)
        const lite = clone(S); for (const k of Object.keys(lite.meta)) if (lite.meta[k] && "src" in lite.meta[k]) lite.meta[k].src = null;
        localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, S: lite, ui: { tab: ui.tab, set: ui.set } }));
      } catch { /* storage blocked: the page still works, without autosave */ }
    }
  }, 300);
}
function loadSaved() {
  try {
    const raw = localStorage.getItem(STORE_KEY); if (!raw) return;
    const d = JSON.parse(raw);
    if (d && d.S && d.S.team) {
      const b = blankState();
      S = Object.assign(b, d.S);
      S.meta = Object.assign(b.meta, d.S.meta || {});
      S.team = Object.assign(blankState().team, d.S.team);          // X-3: a team saved before has no mode or college block
      S.team.college = Object.assign(blankCollege(), S.team.college || {});
      S.team.college.ratings = Object.assign({ ovr: "", off: "", def: "" }, S.team.college.ratings || {});      // P4: saved before it
      for (const k of SETS) S.sets[k] = readUniform(writeUniform(Object.assign(defaultUniform(), (d.S.sets || {})[k] || {})));
      if (d.ui) { ui.tab = d.ui.tab || ui.tab; ui.set = d.ui.set || ui.set; }
    }
  } catch { /* a broken autosave starts fresh */ }
}
function changed(rerender = false) {
  save();
  if (rerender) render(); else redraw();
  drawHeader();
  if (typeof GamePreview !== "undefined") GamePreview.schedule();     // the game preview (preview.js) gets the team as it is now
}
function redraw() { for (const f of drawers) { try { f(); } catch (e) { console.error(e); } } }

// ---------- logos for the previews
function logoGrid16() { return S.images.logo ? artGrid(S.images.logo, 16) : partsLogoGrid(resolvedParts(), GD.glyphs); }
// POC-205: the helmet mark of a set: its own (S.images.mark_away / mark_alt), else the team's (S.images.mark), else the logo
function markKind(set) { return set === "home" ? "mark" : "mark_" + set; }
function markImage(set) { return S.images[markKind(set)] || S.images.mark || null; }
function markGrid16(set = ui.set) { const g = markImage(set); return g ? artGrid(g, 16) : logoGrid16(); }
function ensureMeta(kind) {
  if (!S.meta[kind]) S.meta[kind] = { src: null, removeBg: true, tolerance: 12, colors: 6, ink: true };
  if (!(kind in S.images)) S.images[kind] = null;
  return S.meta[kind];
}
function resolvedParts() {
  const l = S.team.logo;
  const mono = (l.mono || S.team.abbr || S.team.nickname || "X").toUpperCase().slice(0, l.mono ? 2 : 1);
  return { shape: GD.logo_shapes.includes(l.shape) ? l.shape : "shield", mono, main: l.main, trim: l.trim };
}
function suggestAbbr() {
  const src = (S.team.city || S.team.nickname || "").replace(/[^A-Za-z ]/g, "").trim();
  if (!src) return "";
  const words = src.split(/\s+/);
  if (words.length > 1 && S.team.city) return words.map(w => w[0]).join("").toUpperCase().slice(0, 3).padEnd(2, "X");
  return src.replace(/\s/g, "").slice(0, 3).toUpperCase();
}

// ---------- header
function drawHeader() {
  const t = S.team, u = S.sets.home;
  const bar = $("#banner");
  bar.style.setProperty("--tc1", u.jersey); bar.style.setProperty("--tc2", u.trim);
  bar.style.setProperty("--tcink", luminance(u.jersey) > 0.6 ? "#0a0a12" : "#ffffff");
  $("#bannerCity").textContent = t.city || "CITY";
  $("#bannerName").textContent = t.nickname || "NICKNAME";
  $("#bannerAbbr").textContent = t.abbr || suggestAbbr() || "ABC";
  const cv = $("#bannerLogo");
  if (S.images.logo) drawGrid(cv, S.images.logo, 32); else drawGrid(cv, partsLogoGrid(resolvedParts(), GD.glyphs), 16);
  drawCard();
  drawSteps();
}

// ---------- the preview card (always on screen: a column beside the step, a strip at the top on a phone)
// It shows the set the HELMET and UNIFORMS steps are on, and the home set elsewhere (as the game preview does).
function cardSet() { return (ui.tab === "helmet" || ui.tab === "uniforms") && S.sets[ui.set] ? ui.set : "home"; }
function drawCard() {
  const k = cardSet(), u = S.sets[k];
  const side = u.helmet_decal_side;
  const bg = "#101a30";
  try {
    helmetPx(u, side === "right" ? null : decalFor(u, k), side === "right" ? null : decalNumber(u), "left").paint($("#pvHelmetL"), bg);
    helmetPx(u, side === "left" ? null : decalFor(u, k), side === "left" ? null : decalNumber(u), "right").paint($("#pvHelmetR"), bg);
    const opts = { number: ui.previewNumber, skin: "#996645" };
    playerPx(u, "front", opts).paint($("#pvFront"), "#2d5a27");
    playerPx(u, "back", opts).paint($("#pvBack"), "#2d5a27");
  } catch (e) { console.error(e); }
  $("#cardSet").textContent = k.toUpperCase() + " SET" + (k === "alt" && !S.useAlt ? " (OFF)" : "");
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
function setupCard() {
  const btn = $("#cardToggle"), side = $("#side");
  const apply = (open) => {
    side.classList.toggle("mini", !open);
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-label", open ? "Hide the preview pictures" : "Show the preview pictures");
    btn.innerHTML = open ? "&#9662;" : "&#9652;";
  };
  let open = true;
  try { open = localStorage.getItem("pocketbowl.teamcreator.card") !== "mini"; } catch { /* private mode */ }
  apply(open);
  btn.onclick = () => {
    open = !open; apply(open);
    try { localStorage.setItem("pocketbowl.teamcreator.card", open ? "open" : "mini"); } catch { /* private mode */ }
  };
  $("#fileBtn").onclick = openFileDialog;
  drawWordmark();
}

// ---------- the swatch tray
function renderTray() {
  renderArmed();
  const tray = $("#tray"); if (!tray) return;           // only the steps with colour fields have one
  tray.innerHTML = "";
  const groups = [];
  const lp = S.images.logo ? gridPalette(S.images.logo) : [S.team.logo.main, S.team.logo.trim];
  groups.push(["LOGO", lp]);
  if (S.images.mark) groups.push(["MARK", gridPalette(S.images.mark)]);
  if (S.meta.ref.palette.length) groups.push(["PHOTO", S.meta.ref.palette]);
  const u = S.sets.home;
  groups.push(["TEAM", [...new Set([u.jersey, u.trim, u.pants, u.helmet, u.number, u.facemask])]]);
  const strip = h("div", { class: "traystrip" });
  for (const [name, cols] of groups) {
    const g = h("div", { class: "traygroup" }, h("span", { class: "traylabel" }, name));
    for (const c of cols) {
      g.append(h("button", { type: "button", class: "sw" + (armed === c ? " armed" : ""), style: `background:${c}`, title: c,
        "aria-label": `Swatch ${c}`, "aria-pressed": String(armed === c),
        onclick: () => { armed = armed === c ? null : c; renderTray(); } }));
    }
    strip.append(g);
  }
  tray.append(h("p", { class: "note" }, "Tap a swatch, then tap any colour field below to give it that colour."), strip);
  const file = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const img = await loadImageFile(f, 160);
      S.meta.ref.src = img.url; S.meta.ref.palette = extractPalette(img, 8);
      save(); renderTray(); toast("Photo colours added: tap one, then a colour field");
    } catch (err) { toast(err.message); }
  } });
  strip.append(h("label", { class: "btn small traybtn" }, "+ PHOTO COLOURS", file));
}
// The bar that says a swatch is waiting to be applied (fixed at the top, over everything, until DONE)
function renderArmed() {
  const banner = $("#armed");
  banner.hidden = !armed;
  if (armed) {
    banner.innerHTML = "";
    banner.append(h("span", { class: "chip", style: `background:${armed}` }), ` Tap any colour field to apply ${armed}.`,
      h("button", { type: "button", class: "btn small", onclick: () => { armed = null; renderTray(); } }, "DONE"));
  }
}

// ---------- field builders
function field(label, control, note) {
  return h("div", { class: "field" }, h("span", { class: "fl" }, label), control, note ? h("small", { class: "note" }, note) : null);
}
function colorField(label, get, set) {
  const inp = h("input", { type: "color", value: get(), "aria-label": label });
  const hex = h("input", { type: "text", class: "hex", value: get(), maxlength: "7", spellcheck: "false", autocapitalize: "off", autocomplete: "off", "aria-label": label + " hex" });
  const apply = (v) => { set(v); inp.value = v; hex.value = v; changed(); };
  const wrap = h("div", { class: "cf" }, h("span", { class: "fl" }, label), h("div", { class: "cfrow" }, inp, hex));
  wrap.addEventListener("click", (e) => { if (armed) { e.preventDefault(); e.stopPropagation(); apply(armed); } }, true);
  inp.addEventListener("input", () => apply(inp.value));
  hex.addEventListener("change", () => { const v = normHex(hex.value, null); if (v) apply(v); else hex.value = get(); });
  drawers.push(() => { const v = get(); if (document.activeElement !== hex) hex.value = v; inp.value = v; });
  return wrap;
}
function selectField(label, options, get, set, names = {}) {
  const sel = h("select", { "aria-label": label, onchange: () => { set(sel.value); changed(); } },
    options.map(o => h("option", { value: o }, names[o] ?? (o === "" ? "default (LOOK menu)" : o.replace(/_/g, " ")))));
  sel.value = get();
  drawers.push(() => { sel.value = get(); });
  return field(label, sel);
}
function segField(label, options, get, set, rerender = false, names = {}) {
  const box = h("div", { class: "seg", role: "group", "aria-label": label });
  const btns = options.map(o => {
    const b = h("button", { type: "button", onclick: () => { set(o); changed(rerender); } }, String(names[o] ?? (o === "" ? "default" : o)).toUpperCase());
    box.append(b); return [o, b];
  });
  drawers.push(() => btns.forEach(([o, b]) => b.setAttribute("aria-pressed", String(get() === o))));
  return field(label, box);
}
function textField(label, get, set, attrs = {}) {
  const inp = h("input", Object.assign({ type: "text", value: get(), "aria-label": label, autocomplete: "off" }, attrs));
  inp.addEventListener("input", () => { set(inp.value); changed(); });
  drawers.push(() => { if (document.activeElement !== inp) inp.value = get(); });
  return field(label, inp);
}
function numField(label, get, set, min, max) {
  const inp = h("input", { type: "number", inputmode: "numeric", min, max, value: get(), "aria-label": label });
  inp.addEventListener("change", () => { const v = clamp(toInt(inp.value, get()), min, max); set(v); inp.value = v; changed(); });
  drawers.push(() => { if (document.activeElement !== inp) inp.value = get(); });
  return field(label, inp);
}
function checkField(label, get, set, rerender = false) {
  const inp = h("input", { type: "checkbox" });
  inp.checked = get();
  inp.addEventListener("change", () => { set(inp.checked); changed(rerender); });
  drawers.push(() => { inp.checked = get(); });
  return h("label", { class: "check" }, inp, h("span", {}, label));
}
function panel(title, ...kids) { return h("section", { class: "panel" }, h("h2", {}, title), h("div", { class: "pbody" }, ...kids)); }
function canvas(w, h_, cls = "") { const c = document.createElement("canvas"); c.width = w; c.height = h_; c.className = "pix " + cls; return c; }
function setPicker(rerender = true) {
  const box = h("div", { class: "seg setpick", role: "tablist", "aria-label": "Uniform set" });
  for (const k of SETS) {
    const off = k === "alt" && !S.useAlt;
    box.append(h("button", { type: "button", "aria-pressed": String(ui.set === k), class: off ? "dim" : "",
      onclick: () => { ui.set = k; if (rerender) render(); } }, k.toUpperCase() + (off ? " (OFF)" : "")));
  }
  return box;
}
const cur = () => S.sets[ui.set];
// The bar at the top of HELMET and UNIFORMS: which set is being edited, and that step's set tools
function setBar(...tools) {
  return h("section", { class: "setbar" }, field("Editing the set", setPicker()), tools.length ? h("div", { class: "toolbar" }, ...tools) : null);
}
// The swatch tray (renderTray fills it): the logo's, the mark's, a photo's and the team's colours
function trayPanel() { return h("details", { class: "panel traypanel", open: ui.trayOpen !== false, ontoggle: (e) => { ui.trayOpen = e.target.open; } }, h("summary", {}, "COLOUR SWATCHES"), h("div", { id: "tray", class: "tray pbody" })); }

// X-3: the college block (team.college): conference and division, prestige, home state, rivals with their trophies
function schoolOf(abbr) { return CG.schools.find(s => s.abbr === abbr) || null; }
function collegePanel() {
  const c = S.team.college;
  const stateSel = h("select", { "aria-label": "Home state", onchange: () => { c.state = stateSel.value; changed(); } },
    h("option", { value: "" }, "— not set"), CG.states.map(s => h("option", { value: s }, s)));
  drawers.push(() => { stateSel.value = c.state || ""; });
  const rivals = h("div", { class: "rivals" }, c.rivals.map((r, i) => {
    const ab = h("input", { type: "text", value: r.abbr, maxlength: "4", autocapitalize: "characters", autocomplete: "off", list: "schoollist",
      placeholder: "ABBR", "aria-label": `Rival ${i + 1} abbreviation`, class: "abbrin" });
    const who = h("small", { class: "note who" });
    const showWho = () => { const s = schoolOf(r.abbr); who.textContent = s ? `${s.school} ${s.nickname} (${s.conference})` : r.abbr ? "not one of the 75 schools: another custom team" : ""; };
    ab.addEventListener("input", () => { ab.value = ab.value.toUpperCase().replace(/[^A-Z]/g, ""); r.abbr = ab.value; showWho(); changed(); });
    showWho();
    const tr = h("input", { type: "text", value: r.trophy, maxlength: String(CG.max_trophy), autocomplete: "off", autocapitalize: "words",
      placeholder: "e.g. The Brass Lantern", "aria-label": `Rival ${i + 1} trophy` });
    tr.addEventListener("input", () => { r.trophy = tr.value; changed(); });
    return h("div", { class: "rival" },
      h("div", { class: "field" }, h("span", { class: "fl" }, "Rival"), ab),
      h("div", { class: "field grow" }, h("span", { class: "fl" }, "Trophy (optional)"), tr),
      h("button", { type: "button", class: "btn small danger", "aria-label": `Remove rival ${i + 1}`, onclick: () => { c.rivals.splice(i, 1); changed(true); } }, "REMOVE"),
      who);
  }));
  // P4: the school it replaces (its place, conference, division and rivalries in a College Dynasty: USE MY TEAMS) and its ratings
  const repSel = h("select", { "aria-label": "Replaces", onchange: () => { c.replaces = repSel.value; changed(true); } },
    h("option", { value: "" }, "— none: placed by its conference, or by hand"),
    CG.schools.map(s => h("option", { value: s.abbr }, `${s.abbr} — ${s.school} ${s.nickname} (${s.conference}, ${"★".repeat(s.stars || 0)})`)));
  drawers.push(() => { repSel.value = c.replaces || ""; });
  const rep = schoolOf(c.replaces);
  const rateIn = (key, label) => {
    const inp = h("input", { type: "number", inputmode: "numeric", min: "40", max: "99", placeholder: "—", value: c.ratings[key], "aria-label": label });
    inp.addEventListener("change", () => { const t = inp.value.trim(); c.ratings[key] = t === "" ? "" : clamp(toInt(t, 75), 40, 99); inp.value = c.ratings[key]; changed(); });
    drawers.push(() => { if (document.activeElement !== inp) inp.value = c.ratings[key]; });
    return field(label, inp);
  };
  return panel("COLLEGE PROGRAM",
    h("datalist", { id: "schoollist" }, CG.schools.map(s => h("option", { value: s.abbr }, `${s.school} ${s.nickname}`))),
    segField("Conference", ["", ...COLLEGE_CONFERENCES], () => c.conference, v => { c.conference = v; }, false, { "": "ANY" }),
    h("div", { class: "grid2" },
      textField("Division (optional)", () => c.division, v => { c.division = v.trim().slice(0, CG.max_division); }, { maxlength: String(CG.max_division), placeholder: "blank = the game picks" }),
      field("Home state", stateSel)),
    segField("Prestige", [1, 2, 3, 4, 5], () => c.prestige, v => { c.prestige = v; }, false, { 1: "★", 2: "★★", 3: "★★★", 4: "★★★★", 5: "★★★★★" }),
    h("p", { class: "note" }, `Conference: college setup's AUTO PLACE puts the team in a school's place in this conference (ANY: wherever you put it). Prestige is the program's stars, 1 to 5 (a file without it gets ${Math.round(CG.defaults.prestige)}).`),
    field("Replaces (optional)", repSel, rep ? `In a College Dynasty, USE MY TEAMS puts it in ${rep.school}'s place: its conference, division and rivalries.` : "A school whose place it takes in a College Dynasty (LEAGUE SCHOOLS > USE MY TEAMS)."),
    rep && rep.abbr && !c.conference ? h("div", { class: "row" }, h("button", { type: "button", class: "btn small", onclick: () => {
      c.conference = COLLEGE_CONFERENCES.includes(rep.conference) ? rep.conference : ""; c.prestige = rep.stars || c.prestige; changed(true); } }, `TAKE ${rep.abbr}'S CONFERENCE AND STARS`)) : null,
    h("h3", {}, "RATINGS (OPTIONAL)"),
    h("div", { class: "grid3" }, rateIn("ovr", "OVR"), rateIn("off", "OFF"), rateIn("def", "DEF")),
    h("p", { class: "note" }, "The team's OVR, OFF and DEF on the game's scale (40-99). The players the game makes up for it (all of them when the roster is empty) are aimed at these. Blank: by its prestige. Give one or two and the game works out the rest (OVR is the average of OFF and DEF)."),
    h("h3", {}, `RIVALS (${c.rivals.length} OF ${CG.max_rivals})`),
    c.rivals.length ? rivals : h("p", { class: "empty" }, "No rivals yet."),
    h("div", { class: "row" }, h("button", { type: "button", class: "btn", disabled: c.rivals.length >= CG.max_rivals ? true : null,
      onclick: () => { c.rivals.push({ abbr: "", trophy: "" }); changed(true); } }, "+ ADD RIVAL")),
    h("p", { class: "note" }, "A rival is a school's abbreviation (type a few letters for the list) or another custom team's, with the trophy you play for. Class years are on the ROSTER step."));
}

// ---------- views
const VIEWS = {
  team() {
    const t = S.team;
    const abbr = h("input", { type: "text", value: t.abbr, maxlength: "4", autocapitalize: "characters", autocomplete: "off", "aria-label": "Abbreviation" });
    abbr.addEventListener("input", () => { abbr.value = abbr.value.toUpperCase().replace(/[^A-Z]/g, ""); t.abbr = abbr.value; S.meta.abbrTouched = abbr.value !== ""; changed(); });
    drawers.push(() => { if (document.activeElement !== abbr) abbr.value = t.abbr; });
    const autoAbbr = () => { if (!S.meta.abbrTouched) t.abbr = suggestAbbr(); };
    // a new page: say what the site does and where to start (or open a team made before)
    const welcome = !t.nickname.trim() && !S.players.length ? h("section", { class: "welcome" },
      h("h2", {}, "MAKE A TEAM FOR POCKET BOWL"),
      h("p", {}, "Name it, give it a logo, a helmet and uniforms, add players if you like, then copy its team code into the game."),
      h("ol", { class: "howto" },
        h("li", {}, h("b", {}, "TEAM"), " name and league"), h("li", {}, h("b", {}, "LOGO"), " upload a picture or build one"),
        h("li", {}, h("b", {}, "HELMET"), " and ", h("b", {}, "UNIFORMS"), " home, away, alt"),
        h("li", {}, h("b", {}, "ROSTER"), " optional: the game makes up the rest"), h("li", {}, h("b", {}, "EXPORT"), " copy the code")),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: openFileDialog }, "OPEN A TEAM OR PASTE A CODE"))) : null;
    return [
      welcome,
      panel("NAME",
        h("div", { class: "grid2" },
          textField("City", () => t.city, v => { t.city = v; autoAbbr(); }, { placeholder: "e.g. Harbor City", autocapitalize: "words" }),
          textField("Nickname (required)", () => t.nickname, v => { t.nickname = v; autoAbbr(); }, { placeholder: "e.g. Gulls", autocapitalize: "words" })),
        field("Abbreviation (2-4 capitals, the scoreboard name)", h("div", { class: "row nowrap" }, abbr,
          h("button", { type: "button", class: "btn", onclick: () => { t.abbr = suggestAbbr(); S.meta.abbrTouched = false; changed(); } }, "SUGGEST")))),
      // X-3: a pro team or a college team (the college block: conference, prestige, home state, rivals; class years on ROSTER)
      panel("PRO OR COLLEGE",
        segField("The team plays in", ["pro", "college"], () => t.mode, v => { t.mode = v; }, true, { pro: "PRO", college: "COLLEGE" }),
        h("p", { class: "note" }, t.mode === "college"
          ? "A college team: in a College Dynasty it takes a school's place (64 of the 75 schools play). It still plays in a pro league, where the college details are ignored."
          : "A pro team: in a franchise it takes a pro team's place. COLLEGE adds a conference, prestige, home state, rivals and class years.")),
      t.mode === "college" ? collegePanel() : null,
      panel("ON THE FIELD",
        segField("Base defence", ["4-3", "3-4"], () => t.base_front, v => { t.base_front = v; })),
      // the home city's weather: how often its home games rain, snow or fog
      panel("HOME CLIMATE",
        segField("Climate", ["auto", ...CLIMATES], () => t.climate || "auto", v => { t.climate = v; }),
        h("p", { class: "note" }, "The weather at home games. WARM: it never snows. TEMPERATE: some snow late in the season. COLD: the most snow. AUTO: the game picks one from the team's name.")),
      // POC-211: where the team plays: a new franchise's AUTO PLACE puts it in this conference and division
      t.mode === "college" ? null : panel("LEAGUE PLACE (OPTIONAL)",
        h("datalist", { id: "conflist" }, ["AFC", "NFC"].map(v => h("option", { value: v }))),
        h("datalist", { id: "divlist" }, ["East", "North", "South", "West"].map(v => h("option", { value: v }))),
        h("div", { class: "grid2" },
          textField("Conference", () => t.conference || "", v => { t.conference = v.trim(); }, { placeholder: "e.g. AFC", list: "conflist" }),
          textField("Division", () => t.division || "", v => { t.division = v.trim(); }, { placeholder: "e.g. East", list: "divlist" })),
        h("p", { class: "note" }, "In a new franchise, AUTO PLACE on the CUSTOM TEAMS screen puts every team in its conference and division in one tap, and names the league's conferences and divisions after them. East, North, South and West match the game's divisions.")),
    ];
  },

  logo() {
    const l = S.team.logo;
    const pv = canvas(128, 128), pv16 = canvas(16, 16), pv32 = canvas(32, 32);
    drawers.push(() => { const g = partsLogoGrid(resolvedParts(), GD.glyphs); drawGrid(pv, g, 16, "#1b2233"); drawGrid(pv16, g, 16); drawGrid(pv32, g, 16); });
    const shapes = h("div", { class: "seg wrap" });
    const sb = GD.logo_shapes.map(s => { const b = h("button", { type: "button", onclick: () => { l.shape = s; changed(); } }, s.toUpperCase()); shapes.append(b); return [s, b]; });
    drawers.push(() => sb.forEach(([s, b]) => b.setAttribute("aria-pressed", String(l.shape === s))));
    return [
      imageSection("logo"),
      trayPanel(),
      panel("LOGO FROM PARTS",
        h("p", { class: "note" }, S.images.logo
          ? "The file always carries a parts logo too: the game falls back to it if the image is ever dropped. Its colours are taken from your logo image; change them here if you like."
          : "No logo image yet, so this is the team's logo: a shape, a 1-2 letter monogram and two colours."),
        h("div", { class: "split" },
          h("div", {}, field("Shape", shapes),
            textField("Monogram (1-2 letters; blank = first letter of the abbreviation)", () => l.mono, v => { l.mono = v.toUpperCase().replace(/[^A-Z0-9&]/g, "").slice(0, 2); }, { maxlength: "2", autocapitalize: "characters" }),
            h("div", { class: "cfgrid" }, colorField("Main", () => l.main, v => { l.main = v; }), colorField("Trim", () => l.trim, v => { l.trim = v; })),
            h("div", { class: "row" },
              h("button", { type: "button", class: "btn", onclick: () => { partsFromLogo(); changed(); } }, "COLOURS FROM LOGO IMAGE"),
              h("button", { type: "button", class: "btn", onclick: () => { l.main = S.sets.home.helmet; l.trim = S.sets.home.trim; changed(); } }, "COLOURS FROM HELMET"))),
          h("div", { class: "sizes" }, figure(pv, "4x"), figure(pv32, "2x"), figure(pv16, "1x")))),
    ];
  },

  helmet() {
    const u = cur();
    return [
      setBar(h("button", { type: "button", class: "btn", onclick: () => {
        for (const k of SETS) if (k !== ui.set) for (const f of ["helmet", "facemask", "helmet_stripe", "helmet_stripe_color", "helmet_decal", "helmet_decal_side", "helmet_mark_mirror", "helmet_finish", "facemask_finish"]) S.sets[k][f] = u[f];
        changed(); toast("Helmet copied to the other sets");
      } }, "COPY HELMET TO OTHER SETS")),
      trayPanel(),
      panel("SHELL AND FACE MASK (" + ui.set.toUpperCase() + ")",
        h("div", { class: "cfgrid" }, colorField("Shell", () => cur().helmet, v => { cur().helmet = v; }),
          colorField("Face mask", () => cur().facemask, v => { cur().facemask = v; })),
        h("div", { class: "grid2" },
          selectField("Helmet finish", GD.finishes.helmet_finish, () => cur().helmet_finish, v => { cur().helmet_finish = v; }),
          selectField("Face mask finish", GD.finishes.facemask_finish, () => cur().facemask_finish, v => { cur().facemask_finish = v; }))),
      panel("STRIPE",
        segField("Stripe", GD.stripes, () => cur().helmet_stripe, v => { cur().helmet_stripe = v; }),
        h("div", { class: "cfgrid" }, colorField("Stripe colour", () => cur().helmet_stripe_color, v => { cur().helmet_stripe_color = v; }))),
      panel("DECAL",
        segField("Decal", GD.helmet_decals, () => cur().helmet_decal, v => { cur().helmet_decal = v; }),
        segField("Decal side", GD.decal_sides, () => cur().helmet_decal_side, v => { cur().helmet_decal_side = v; }),
        checkField("Mirror it on his left side (so a creature faces forward; off for letters and words, so they read)", () => cur().helmet_mark_mirror !== false, v => { cur().helmet_mark_mirror = v; }),
        h("p", { class: "note" }, "LOGO puts the team logo on the sides, MARK the helmet mark below (the logo until you add one), NUMBER his number, NONE a bare shell. The pictures are an approximation of the game's 3D helmet: 3D GAME PREVIEW shows the real one.")),
      imageSection(markKind(ui.set)),
    ];
  },

  uniforms() {
    const col = (k) => colorField(COLOR_LABELS[k] || k, () => cur()[k], v => { cur()[k] = v; });
    const fin = (k, label) => selectField(label, GD.finishes[k], () => cur()[k], v => { cur()[k] = v; });
    const altNote = ui.set === "alt" && !S.useAlt ? h("p", { class: "warn" }, "The alt set is off: the file leaves it out and the game uses the home set. Turn on USE AN ALT SET to save this set.") : null;
    return [
      setBar(
        h("button", { type: "button", class: "btn", onclick: () => {
          if (!confirm("Replace the away set with one made from the home set (white jersey, numbers in the home colour)?")) return;
          S.sets.away = roadOf(S.sets.home); ui.set = "away"; changed(true);
        } }, "MAKE AWAY FROM HOME"),
        h("button", { type: "button", class: "btn", onclick: () => { S.sets.alt = clone(S.sets.home); S.useAlt = true; ui.set = "alt"; changed(true); } }, "COPY HOME TO ALT"),
        checkField("Use an alt set", () => S.useAlt, v => { S.useAlt = v; }, true)),
      altNote,
      trayPanel(),
      panel("JERSEY (" + ui.set.toUpperCase() + ")",
        h("div", { class: "cfgrid" }, col("jersey"), col("trim"), col("sleeve_stripe_color")),
        segField("Sleeve stripes", GD.stripes, () => cur().sleeve_stripe, v => { cur().sleeve_stripe = v; }),
        h("div", { class: "grid2" }, fin("jersey_finish", "jersey finish"))),
      panel("NUMBERS",
        h("div", { class: "cfgrid" }, col("number"),
          h("div", { class: "cfwrap" }, col("number_outline"), checkField("outline on", () => cur()._outline, v => { cur()._outline = v; }))),
        segField("Number font", GD.number_fonts, () => cur().number_font, v => { cur().number_font = v; }),
        h("div", { class: "grid2" }, fin("number_finish", "number finish"),
          numField("Preview number", () => ui.previewNumber, v => { ui.previewNumber = v; }, 0, 99))),
      // P4: the chest word (Uniform.chest_word: a school or team name across the chest above the number, as college jerseys often have)
      panel("CHEST WORD",
        textField("Word across the chest (up to 12: A-Z, 0-9, space, & . -; blank = none)", () => cur().chest_word || "", v => { cur().chest_word = cleanChestWord(v); }, { maxlength: "12", autocapitalize: "characters", placeholder: "e.g. HERONS" }),
        h("div", { class: "cfgrid" },
          h("div", { class: "cfwrap" }, colorField("Word colour", () => cur().chest_word_color || cur().number, v => { cur().chest_word_color = v; }),
            checkField("as the numbers", () => !cur().chest_word_color, v => { cur().chest_word_color = v ? "" : cur().number; }, true)),
          h("div", { class: "cfwrap" }, colorField("Word outline", () => cur().chest_word_outline || cur().trim, v => { cur().chest_word_outline = v; }),
            checkField("outline on", () => !!cur().chest_word_outline, v => { cur().chest_word_outline = v ? cur().trim : ""; }, true))),
        h("p", { class: "note" }, "The game draws it in close views (the preview card doesn't: 3D GAME PREVIEW shows it).")),
      panel("PANTS",
        h("div", { class: "cfgrid" }, col("pants"), col("pants_stripe_color")),
        segField("Pants stripe", GD.stripes, () => cur().pants_stripe, v => { cur().pants_stripe = v; }),
        h("div", { class: "grid2" }, fin("pants_finish", "pants finish"))),
      panel("SOCKS AND SHOES",
        h("div", { class: "cfgrid" }, col("socks"), col("shoes")),
        h("p", { class: "note" }, "The helmet, face mask, helmet stripe and decal are on the HELMET step.")),
      layersPanel(),
    ];
  },

  roster() { return rosterView(); },
  export() { return fileView(); },
};

function figure(cv, cap) { return h("figure", {}, cv, h("figcaption", {}, cap)); }
function decalFor(u, set = ui.set) {
  if (u.helmet_decal === "logo") return logoGrid16();
  if (u.helmet_decal === "mark") return markGrid16(set);
  return null;
}
function decalNumber(u) { return u.helmet_decal === "number" ? ui.previewNumber : null; }
function partsFromLogo() {
  if (!S.images.logo) { toast("No logo image yet"); return; }
  const p = gridPalette(S.images.logo).filter(c => c !== INK);
  if (p[0]) S.team.logo.main = p[0];
  if (p[1]) S.team.logo.trim = p[1];
}

// ---------- logo / mark image section
function imageSection(kind) {
  const m = ensureMeta(kind);
  const setOf = kind.startsWith("mark_") ? kind.slice(5) : (kind === "mark" ? "home" : "");
  const title = kind === "logo" ? "LOGO IMAGE" : `HELMET MARK IMAGE (${setOf.toUpperCase()}${setOf === "home" ? ", AND ANY SET WITHOUT ITS OWN" : ""})`;
  const big = canvas(320, 320, "paint");
  const at1 = canvas(32, 32), at2 = canvas(64, 64), c16 = canvas(16, 16), c16x2 = canvas(32, 32), c16x4 = canvas(64, 64), light = canvas(64, 64);
  const srcImg = h("img", { class: "srcthumb", alt: "Source image" });
  const notes = h("p", { class: "note" });
  const tools = h("div", { class: "tools" });
  const stats = h("p", { class: "note mono" });
  const redrawImg = () => {
    const g = S.images[kind];
    srcImg.hidden = !m.src; if (m.src) srcImg.src = m.src;
    if (!g) {
      for (const c of [big, at1, at2, c16, c16x2, c16x4, light]) c.getContext("2d").clearRect(0, 0, c.width, c.height);
      const ctx = big.getContext("2d"); ctx.fillStyle = "#151c2c"; ctx.fillRect(0, 0, 320, 320);
      ctx.fillStyle = "#8d9bb8"; ctx.font = "16px sans-serif"; ctx.textAlign = "center"; ctx.fillText("No image yet", 160, 165);
      stats.textContent = ""; tools.innerHTML = ""; return;
    }
    drawGrid(big, g, 32, "#151c2c");
    const ctx = big.getContext("2d"); ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.lineWidth = 1;
    for (let i = 1; i < 32; i++) { ctx.beginPath(); ctx.moveTo(i * 10 + 0.5, 0); ctx.lineTo(i * 10 + 0.5, 320); ctx.moveTo(0, i * 10 + 0.5); ctx.lineTo(320, i * 10 + 0.5); ctx.stroke(); }
    drawGrid(at1, g, 32); drawGrid(at2, g, 32, "#1b2233"); drawGrid(light, g, 32, "#e9e4d4");
    const g16 = artGrid(g, 16); drawGrid(c16, g16, 16); drawGrid(c16x2, g16, 16); drawGrid(c16x4, g16, 16, "#1b2233");
    const pal = gridPalette(g);
    stats.textContent = `${pal.length} colours (8 at most) | ${g.filter(Boolean).length} of 1024 cells filled`;
    // touch-up tools: each colour of the logo, the ink, an eraser and a custom colour
    tools.innerHTML = "";
    const choices = [...new Set([...pal, INK])];
    const tool = ui.tool[kind];
    for (const c of choices) tools.append(h("button", { type: "button", class: "sw", style: `background:${c}`, title: c, "aria-label": `Paint ${c}`,
      "aria-pressed": String(tool === c), onclick: () => { ui.tool[kind] = tool === c ? null : c; redrawImg(); } }));
    tools.append(h("button", { type: "button", class: "btn small", "aria-pressed": String(tool === "erase"), onclick: () => { ui.tool[kind] = tool === "erase" ? null : "erase"; redrawImg(); } }, "ERASE"));
    const custom = h("input", { type: "color", value: typeof tool === "string" && tool.startsWith("#") ? tool : "#ffffff", "aria-label": "Paint a new colour",
      oninput: (e) => { ui.tool[kind] = e.target.value; } });
    tools.append(h("label", { class: "btn small" }, "NEW ", custom));
    tools.append(h("span", { class: "note" }, tool ? (tool === "erase" ? "Tap or drag on the big logo to erase." : `Tap or drag on the big logo to paint ${tool}.`) : "Pick a colour to touch up pixels."));
  };
  drawers.push(redrawImg);
  // painting on the big canvas
  let painting = false;
  const paintAt = (e) => {
    const g = S.images[kind], tool = ui.tool[kind];
    if (!g || !tool) return;
    const r = big.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * 32), y = Math.floor((e.clientY - r.top) / r.height * 32);
    if (x < 0 || y < 0 || x >= 32 || y >= 32) return;
    const v = tool === "erase" ? null : tool;
    if (v && !gridPalette(g).includes(v) && gridPalette(g).length >= 8) { toast("The logo already has 8 colours, the most the game allows."); painting = false; return; }
    if (g[y * 32 + x] === v) return;
    g[y * 32 + x] = v;
    m.edited = true;
    if (kind === "logo") renderTray();
    changed();
  };
  big.addEventListener("pointerdown", (e) => { if (!ui.tool[kind] || !S.images[kind]) return; painting = true; try { big.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ } paintAt(e); e.preventDefault(); });
  big.addEventListener("pointermove", (e) => { if (painting) paintAt(e); });
  big.addEventListener("pointerup", () => { painting = false; });
  big.addEventListener("pointercancel", () => { painting = false; });

  const reprocess = async (fresh = false) => {
    if (!m.src) return;
    if (!fresh && S.images[kind] && m.edited && !confirm("Redo the transform? Your pixel touch-ups will be lost.")) return;
    try {
      const img = await loadImageURL(m.src, 512);
      const res = processLogo(img, m);
      S.images[kind] = res.grid; m.edited = false;
      notes.textContent = res.notes.join(" ");
      if (kind === "logo") { partsFromLogo(); renderTray(); }
      changed(fresh);
    } catch (err) { toast(err.message); }
  };
  const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/svg+xml,image/webp,image/gif,image/*", hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const img = await loadImageFile(f, 512); m.src = img.url; await reprocess(true); toast((kind === "logo" ? "Logo" : "Mark") + " transformed to 32 x 32"); if (kind.startsWith("mark") && cur().helmet_decal !== "mark") toast("Set this set's helmet decal to MARK to put it on the helmet."); }
    catch (err) { toast(err.message); }
    e.target.value = "";
  } });
  const slider = (label, key, min, max, step = 1) => {
    const out = h("output", {}, String(m[key]));
    const r = h("input", { type: "range", min, max, step, value: m[key], "aria-label": label });
    r.addEventListener("input", () => { out.textContent = r.value; });
    r.addEventListener("change", () => { m[key] = toInt(r.value, m[key]); reprocess(); });
    return field(label, h("div", { class: "row" }, r, out));
  };
  const check = (label, key) => {
    const c = h("input", { type: "checkbox" }); c.checked = !!m[key];
    c.addEventListener("change", () => { m[key] = c.checked; reprocess(); });
    return h("label", { class: "check" }, c, h("span", {}, label));
  };
  const has = !!S.images[kind];
  const upload = h("label", { class: "btn primary" }, has ? "UPLOAD ANOTHER" : "UPLOAD AN IMAGE", file);
  const about = h("p", { class: "note" }, kind === "logo"
      ? "Upload any image (PNG, JPG, SVG, WebP). It is trimmed, its background removed, fitted into a square and cut to the game's 32 x 32 pixel style with a few hard colours and a dark ink edge."
      : (kind === "mark"
        ? "The helmet's second mark, drawn on the sides when a set's decal is MARK. The away and alternate sets use it too, unless you give them their own (pick the set at the top). Same transform as the logo."
        : `The ${setOf} set's own helmet mark (for an alternate helmet, say), drawn when its decal is MARK. Leave it empty to use the home set's mark${S.images.mark ? "" : " (or the logo, until there is one)"}.`));
  const settings = h("details", { class: "sub", open: has ? true : null }, h("summary", {}, "TRANSFORM SETTINGS"),
    h("div", { class: "subbody" },
      check("Remove the background (flood fill from the corners)", "removeBg"),
      slider("Background tolerance", "tolerance", 0, 60),
      slider("Colours (the ink edge counts as one of the 8)", "colors", 2, 8),
      check("1-pixel ink edge (#0a0a12)", "ink"),
      check("Keep edge-blend colours (off: soft-edge mixes are merged into the colours they mix)", "keepBlends")));
  if (!has) {
    // the empty state: one clear action
    return panel(title,
      h("div", { class: "dropzone" }, h("b", {}, kind === "logo" ? "NO LOGO IMAGE YET" : "NO MARK IMAGE YET"), about, h("div", { class: "row center" }, upload),
        kind === "logo" ? h("p", { class: "note" }, "No picture? The logo from parts below is the team's logo until you add one.") : null),
      h("div", { class: "row" }, srcImg), settings);
  }
  return panel(title,
    about,
    h("div", { class: "split" },
      h("div", { class: "paintwrap" }, big, tools, stats, notes),
      h("div", { class: "stack" },
        h("div", { class: "row" }, upload,
          h("button", { type: "button", class: "btn", onclick: () => reprocess() }, "REDO TRANSFORM"),
          h("button", { type: "button", class: "btn danger", onclick: () => { if (!confirm("Remove this image?")) return; S.images[kind] = null; m.src = null; renderTray(); changed(true); } }, "REMOVE")),
        h("div", { class: "row" }, srcImg),
        settings,
        h("h3", {}, "AT GAME SIZES"),
        h("div", { class: "sizes" }, figure(at2, "32 cells 2x"), figure(at1, "32 cells 1x"), figure(c16x4, "16-cell cut 4x"),
          figure(c16x2, "16-cell cut 2x"), figure(c16, "16-cell 1x"), figure(light, "on light")),
        h("p", { class: "note" }, "Small logos in the game (scoreboard, lists) use the 16-cell cut: each cell takes the colour covering most of its 2 x 2 pixels, and is clear when less than half covered."))));
}

// ---------- layers
function layersPanel() {
  const u = cur();
  const regions = allRegions();
  const list = h("div", { class: "layers" });
  u.layers.forEach((l, i) => {
    const reg = h("select", { "aria-label": "Region", onchange: () => { l.region = reg.value; changed(); } },
      GD.parts.map(part => h("optgroup", { label: part.toUpperCase() },
        regions.filter(r => r.part === part).map(r => h("option", { value: r.key }, r.name + (r.lab ? " (LAB)" : ""))))));
    reg.value = l.region;
    const fill = h("select", { "aria-label": "Fill", onchange: () => { l.fill = fill.value; changed(); } }, GD.fills.map(f => h("option", { value: f.key }, f.name)));
    fill.value = l.fill;
    const side = h("select", { "aria-label": "Side", onchange: () => { l.side = side.value; changed(); } }, GD.layer_sides.map(s => h("option", { value: s }, s)));
    side.value = l.side;
    const size = h("select", { "aria-label": "Size", onchange: () => { l.size = size.value; changed(); } }, GD.layer_sizes.map(s => h("option", { value: s }, s)));
    size.value = l.size;
    const move = (d) => { const j = i + d; if (j < 0 || j >= u.layers.length) return; [u.layers[i], u.layers[j]] = [u.layers[j], u.layers[i]]; changed(true); };
    list.append(h("div", { class: "layer" },
      h("div", { class: "lhead" }, h("b", {}, `LAYER ${i + 1}`),
        h("button", { type: "button", class: "btn small", "aria-label": "Move up", onclick: () => move(-1) }, "UP"),
        h("button", { type: "button", class: "btn small", "aria-label": "Move down", onclick: () => move(1) }, "DOWN"),
        h("button", { type: "button", class: "btn small danger", onclick: () => { u.layers.splice(i, 1); changed(true); } }, "DELETE")),
      h("div", { class: "grid4" }, field("Region", reg), field("Fill", fill), field("Side", side), field("Size", size)),
      h("div", { class: "cfgrid" }, [0, 1, 2].map(k => colorField("ABC"[k], () => l.colors[k], v => { l.colors[k] = v; }))),
      regions.find(r => r.key === l.region && r.lab) ? h("small", { class: "note" }, "A Uniform Lab piece: the game draws it; this preview leaves it out.") : null));
  });
  return panel("LAYERS (" + u.layers.length + " of " + GD.max_layers + ")",
    h("p", { class: "note" }, "Colour blocks and patterns drawn over the set's colours, in order (stripes, numbers and the helmet decal stay on top). The preview approximates the built-in regions."),
    list,
    h("button", { type: "button", class: "btn", disabled: u.layers.length >= GD.max_layers ? true : null, onclick: () => {
      u.layers.push({ region: "yoke", fill: "solid", colors: [u.trim, u.jersey, u.number], side: "both", size: "bold" }); changed(true);
    } }, "+ ADD LAYER"));
}

// ---------- roster
function nextId() { return S.players.reduce((m, p) => Math.max(m, p.id || 0), 0) + 1; }
function live(el, text) { const f = () => { el.textContent = text(); }; f(); drawers.push(f); return el; }
function heightText(n) { return `${Math.floor(n / 12)}'${n % 12}"`; }
function rosterView() {
  const counts = {}; for (const p of S.players) counts[p.position] = (counts[p.position] || 0) + 1;
  const summary = h("div", { class: "possum" }, GD.positions.map(pos => {
    const have = counts[pos] || 0, need = GD.made_up_counts[pos] || 0;
    const st = have === 0 ? "none" : have < need ? "part" : "full";
    return h("div", { class: "pos " + st, title: `${pos}: ${have} in the file, the made-up roster has ${need}` },
      h("b", {}, pos), h("span", {}, `${have}/${need}`), h("small", {}, st === "none" ? "made up" : st === "part" ? `+${need - have} made up` : "yours"));
  }));
  const dupes = new Set(S.players.map(p => p.number).filter((n, i, a) => a.indexOf(n) !== i));
  const college = isCollege();
  const cols = [["number", "#"], ["last_name", "NAME"], ["position", "POS"], ["age", "AGE"], ["height_in", "HT"], ["weight_lb", "WT"], ["ovr", "OVR"],
    ["dev", "DEV"], ...(college ? [["class", "CLASS"]] : [["salary", "SALARY $M"], ["years", "YRS"]])];
  const sortVal = (p, k) => k === "ovr" ? ovr(p) : k === "position" ? GD.positions.indexOf(p.position) : k === "dev" ? GD.devs.indexOf(p.dev ?? "")
    : k === "class" ? CLASS_CHOICES.indexOf(classText(p))
    : k === "salary" ? (p.contract ? p.contract.salary : -1) : k === "years" ? (p.contract ? p.contract.years : -1) : p[k];
  const sorted = S.players.slice().sort((a, b) => {
    const k = ui.sort.key, va = sortVal(a, k), vb = sortVal(b, k);
    return (va < vb ? -1 : va > vb ? 1 : 0) * ui.sort.dir || a.id - b.id;
  });
  const table = h("table", { class: "roster" },
    h("thead", {}, h("tr", {}, h("th", {}, ""), cols.map(([k, n]) => h("th", {},
      h("button", { type: "button", class: "sortbtn", "aria-sort": ui.sort.key === k ? (ui.sort.dir > 0 ? "ascending" : "descending") : null,
        onclick: () => { ui.sort = { key: k, dir: ui.sort.key === k ? -ui.sort.dir : 1 }; render(); } }, n + (ui.sort.key === k ? (ui.sort.dir > 0 ? " ▲" : " ▼") : "")))), h("th", {}, ""))),
    h("tbody", {}, sorted.map(p => {
      const face = canvas(32, 32, "face");
      if (p.appearance.portrait && Portrait.isReady()) Portrait.draw(face, p.appearance.portrait, S.sets.home, true);
      return h("tr", { class: (ui.sel === p.id ? "sel" : ""), onclick: (e) => { if (e.target.closest("button.rowbtn, .rowedit")) return; ui.sel = p.id; render(); showEditor(); } },
        h("td", {}, face),
        live(h("td", { class: dupes.has(p.number) ? "dupe" : "" }), () => String(p.number)),
        live(h("td", {}), () => (p.first_name + " " + p.last_name).trim() || "(no name)"),
        h("td", {}, p.position), live(h("td", {}), () => String(p.age)), live(h("td", {}), () => heightText(p.height_in)),
        live(h("td", {}), () => String(p.weight_lb)), live(h("td", { class: "mono" }), () => String(ovr(p))),
        ...(college ? [devCell(p), classCell(p)] : termCells(p)),
        h("td", { class: "rowbtns" },
          h("button", { type: "button", class: "btn small rowbtn", onclick: () => {
            const c = clone(p); c.id = nextId(); c.first_name = c.first_name; S.players.push(c); ui.sel = c.id; changed(true); showEditor();
          } }, "DUP"),
          h("button", { type: "button", class: "btn small danger rowbtn", onclick: () => {
            if (!confirm(`Delete ${(p.first_name + " " + p.last_name).trim() || "this player"}?`)) return;
            S.players = S.players.filter(q => q !== p); if (ui.sel === p.id) ui.sel = null; changed(true);
          } }, "DEL")));
    })));
  const addPos = h("select", { "aria-label": "Position for the new player" }, GD.positions.map(p => h("option", { value: p }, p)));
  const csvIn = h("input", { type: "file", accept: ".csv,text/csv,text/plain", hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const text = await f.text(); e.target.value = "";
    if (typeof Madden !== "undefined" && Madden.isMadden((parseCSV(text.replace(/^﻿/, ""))[0] || []).map(c => c.trim()))) Madden.open(text);
    else importCSV(text);
  } });
  // POC-205: a Madden ratings export (madden.js): every team in one file, pick one
  const maddenIn = h("input", { type: "file", accept: ".csv,text/csv,text/plain", hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const text = await f.text(); e.target.value = "";
    Madden.open(text);
  } });
  const sel = S.players.find(p => p.id === ui.sel);
  return [
    panel("ROSTER (OPTIONAL)",
      h("p", {}, h("b", {}, "You don't have to make any players. "),
        "Leave the roster empty and the game makes up a whole one. Add only some (your starters, a few stars) and the game fills the rest with made-up players, position by position, up to the counts below. Made-up players whose number one of yours wears get another number."),
      college ? h("p", { class: "note" }, `A college team carries up to ${CG.roster_size} players; in a College Dynasty the league fills the rest of its roster to the college shape.`) : null,
      summary),
    panel(college ? `PLAYERS (${S.players.length} OF ${CG.roster_size})` : `PLAYERS (${S.players.length})`,
      h("div", { class: "toolbar" }, h("div", { class: "row nowrap" }, addPos,
        h("button", { type: "button", class: "btn primary", onclick: () => {
          const p = newPlayer(addPos.value, nextId());
          const used = new Set(S.players.map(q => q.number)); let n = 1; while (used.has(n) && n < 99) n++; p.number = n;
          S.players.push(p); ui.sel = p.id; changed(true); showEditor();
        } }, "+ ADD PLAYER")),
        h("button", { type: "button", class: "btn danger", disabled: S.players.length ? null : true, onclick: () => {
          if (confirm(`Remove all ${S.players.length} players? (The game will make up the roster.)`)) { S.players = []; ui.sel = null; changed(true); }
        } }, "CLEAR ROSTER")),
      S.players.length ? h("p", { class: "note" }, "Tap a player to edit him. The table scrolls sideways on a narrow screen.") : null,
      S.players.length ? h("div", { class: "tablewrap" }, table) : h("p", { class: "empty" }, "No players: the game will make up the whole roster. + ADD PLAYER makes one; IMPORT below brings in many.")),
    sel ? playerEditor(sel) : null,
    S.players.length && !college ? panel("CONTRACTS AND DEV TRAITS", termsBar()) : null,
    S.players.length && college ? panel("CLASS YEARS", classBar()) : null,
    panel("IMPORT AND EXPORT",
      h("div", { class: "toolbar" },
        h("label", { class: "btn" }, "IMPORT CSV", csvIn),
        h("label", { class: "btn" }, "IMPORT MADDEN RATINGS", maddenIn),
        h("button", { type: "button", class: "btn", onclick: exportCSV }, "EXPORT CSV")),
      h("p", { class: "note" }, "CSV columns: first_name, last_name, position, number, age, height_in, weight_lb, then " + GD.attributes.join(", ") + ", and optionally skin_tone, body_type, dev, salary_m (a year, in $M) and years" + (college ? ", and class_year (FR, SO, JR, SR; RS SO for a redshirt)" : "") + ". Missing attributes take the position's average starter."),
      h("p", { class: "note" }, "IMPORT MADDEN RATINGS reads a ratings CSV with every team in it: pick a team and how to scale its ratings.")),
  ];
}

// POC-235: a row's DEV, SALARY and YRS: AUTO (blank) leaves it to the franchise
function termCells(p) {
  const dev = h("select", { class: "rowedit", "aria-label": "Dev trait", onchange: () => { if (dev.value) p.dev = dev.value; else delete p.dev; changed(); } },
    h("option", { value: "" }, "AUTO"), GD.devs.map(d => h("option", { value: d }, d)));
  const sal = h("input", { class: "rowedit money", type: "number", inputmode: "decimal", step: "0.1", min: MIN_SAL / 10, max: CAP / 10, placeholder: "auto", "aria-label": "Salary a year, $M" });
  const yrs = h("input", { class: "rowedit yrs", type: "number", inputmode: "numeric", step: "1", min: 1, max: MAX_YEARS, placeholder: "auto", "aria-label": "Years left" });
  // a blank box clears the contract (AUTO); a number sets it, the other half his current one or the default
  const edit = (box, put) => box.addEventListener("change", () => {
    const v = box.value.trim();
    if (v === "" || !Number.isFinite(Number(v))) delete p.contract;
    else { const c = Object.assign({}, p.contract || defaultDeal(p)); put(c, Number(v)); p.contract = clampDeal(c.salary, c.years); }
    changed();
  });
  edit(sal, (c, v) => { c.salary = Math.round(v * 10); });
  edit(yrs, (c, v) => { c.years = v; });
  drawers.push(() => {
    dev.value = p.dev || "";
    const c = p.contract, mv = defaultDeal(p);
    if (document.activeElement !== sal) sal.value = c ? (c.salary / 10).toFixed(1) : "";
    if (document.activeElement !== yrs) yrs.value = c ? String(c.years) : "";
    sal.title = yrs.title = `Market value ${money(mv.salary)} a year; he asks for ${mv.years} year${mv.years > 1 ? "s" : ""}. Blank = the franchise gives him a contract.`;
  });
  return [h("td", {}, dev), h("td", {}, sal), h("td", {}, yrs)];
}
// X-3: a college row's DEV (as termCells' first cell) and CLASS (AUTO: the game gives one by age)
function devCell(p) { return termCells(p)[0]; }
function classSelect(p, cls, label) {
  const sel = h("select", { class: cls, "aria-label": label, onchange: () => { setClass(p, sel.value); changed(); } },
    CLASS_CHOICES.map(c => h("option", { value: c }, c || "AUTO")));
  drawers.push(() => { sel.value = classText(p); });
  return sel;
}
function classCell(p) { return h("td", {}, classSelect(p, "rowedit", "Class year")); }
// X-3: every class year at once: BY AGE (the game's rule for players on AUTO), CLEAR; and how many there are of each
function classBar() {
  const out = h("span", { class: "payroll" });
  drawers.push(() => {
    const n = {}; for (const p of S.players) { const c = p.class_year || "AUTO"; n[c] = (n[c] || 0) + 1; }
    const rs = S.players.filter(p => p.redshirt).length;
    out.textContent = [...CG.class_names, "AUTO"].map(c => `${c} ${n[c] || 0}`).join(" · ") + (rs ? ` (${rs} RS)` : "");
  });
  return h("div", { class: "terms" },
    h("div", { class: "toolbar" },
      h("button", { type: "button", class: "btn primary", onclick: () => {
        const auto = S.players.filter(p => !p.class_year);
        if (!auto.length) { toast("Every player has a class year"); return; }
        const top = Math.round(CG.defaults.max_age);
        if (auto.some(p => p.age > top) && !confirm(`Some players on AUTO are older than ${top}: they are cut into four even classes by age, youngest first, and each is given his class's age (FR ${Math.round(CG.defaults.fr_age)} ... SR ${Math.round(CG.defaults.fr_age) + 3}). Go on?`)) return;
        const aged = classYearsByAge(auto);
        toast(`${auto.length} class years by age` + (aged ? `, ${aged} ages changed` : "")); changed();
      } }, "CLASS YEARS BY AGE"),
      h("button", { type: "button", class: "btn", onclick: () => {
        for (const p of S.players) setClass(p, ""); toast("Class years cleared: the game gives each player one by age"); changed();
      } }, "CLEAR CLASS YEARS"),
      out),
    h("p", { class: "note" }, `CLASS is FR, SO, JR or SR, and RS when he has used his redshirt year. AUTO leaves it to the game, which goes by age: ${Math.round(CG.defaults.fr_age)} or younger a freshman, a year older a sophomore, and so on; a roster with anyone older than ${Math.round(CG.defaults.max_age)} (a pro roster) is cut into four even classes by age instead. CLASS YEARS BY AGE does the same here for the players on AUTO. A college league has no contracts, so there are none on this step; DEV still counts.`));
}

// POC-235: the contracts and dev traits all at once: the payroll against the cap, FILL WITH DEFAULTS, every dev trait, CLEAR
function termsBar() {
  const out = h("span", { class: "payroll" });
  drawers.push(() => {
    const { total, n } = payroll();
    out.textContent = n ? `PAYROLL ${money(total)} OF THE ${money(CAP)} CAP (${n} of ${S.players.length} contracts set)` : `NO CONTRACTS SET: A FRANCHISE GIVES EVERY PLAYER ONE (CAP ${money(CAP)})`;
    out.classList.toggle("over", total > CAP);
    if (total > CAP) out.textContent += ` — OVER BY ${money(total - CAP)}`;
  });
  const allDev = h("select", { "aria-label": "Every player's dev trait", onchange: () => {
    if (allDev.value === "-") return;
    for (const p of S.players) { if (allDev.value) p.dev = allDev.value; else delete p.dev; }
    toast(`Every dev trait ${allDev.value || "AUTO"}`); allDev.value = "-"; changed();
  } }, h("option", { value: "-" }, "SET EVERY DEV TRAIT…"), h("option", { value: "" }, "AUTO"), GD.devs.map(d => h("option", { value: d }, d)));
  return h("div", { class: "terms" },
    h("div", { class: "toolbar" },
      h("button", { type: "button", class: "btn primary", onclick: () => {
        if (S.players.some(p => p.contract || p.dev) && !confirm("Set every player's contract to what the game would pay him (his market value, for the years he asks for) and his dev trait to NORMAL?")) return;
        for (const p of S.players) { p.contract = defaultDeal(p); p.dev = "NORMAL"; }
        toast(`${S.players.length} contracts at market value, every dev trait NORMAL`); changed();
      } }, "FILL WITH DEFAULTS"),
      allDev,
      h("button", { type: "button", class: "btn", onclick: () => {
        for (const p of S.players) delete p.contract;
        toast("Contracts cleared: a franchise gives each player one"); changed();
      } }, "CLEAR CONTRACTS"),
      out),
    h("p", { class: "note" }, `DEV and the contract (SALARY a year in $M, YRS left) are for a franchise; quick play ignores contracts. AUTO or blank leaves it to the game: it draws the dev trait and gives the contract. FILL WITH DEFAULTS sets each contract to the game's market value for his position, OVR and age (Contracts.value_at), for the years he asks for, and every dev trait to NORMAL. The game keeps a salary between ${money(MIN_SAL)} and the cap and ${MAX_YEARS} years at most; a team whose contracts add up to more than the cap is over it in the franchise.`));
}

function playerEditor(p) {
  const ap = p.appearance;
  const ovrOut = h("b", { class: "ovr" });
  drawers.push(() => { ovrOut.textContent = "OVR " + ovr(p); });
  const attrs = h("div", { class: "attrs" }, GD.attributes.map(a => {
    const num = h("input", { type: "number", inputmode: "numeric", min: 40, max: 99, value: p.attributes[a], "aria-label": a });
    const rng = h("input", { type: "range", min: 40, max: 99, value: p.attributes[a], "aria-label": a + " slider" });
    const set = (v) => { p.attributes[a] = clamp(toInt(v, p.attributes[a]), 40, 99); num.value = rng.value = p.attributes[a]; changed(); };
    rng.addEventListener("input", () => set(rng.value));
    num.addEventListener("change", () => set(num.value));
    drawers.push(() => { if (document.activeElement !== num) num.value = p.attributes[a]; rng.value = p.attributes[a]; });
    const w = (GD.ovr_weights[p.position] || {})[a];
    return h("div", { class: "attr" + (w ? " counts" : "") }, h("span", { title: w ? `${Math.round(w * 100)}% of ${p.position} OVR` : "" }, a), rng, num);
  }));
  const shiftOut = h("output", {}, (ui.shift > 0 ? "+" : "") + ui.shift);
  const shift = h("input", { type: "range", min: -15, max: 15, value: ui.shift, "aria-label": "Quality shift" });
  shift.addEventListener("input", () => { ui.shift = toInt(shift.value, 0); shiftOut.textContent = (ui.shift > 0 ? "+" : "") + ui.shift; });
  const ft = h("input", { type: "number", inputmode: "numeric", min: 4, max: 8, value: Math.floor(p.height_in / 12), "aria-label": "Height feet" });
  const inch = h("input", { type: "number", inputmode: "numeric", min: 0, max: 11, value: p.height_in % 12, "aria-label": "Height inches" });
  const setH = () => { p.height_in = clamp(toInt(ft.value, 6) * 12 + clamp(toInt(inch.value, 0), 0, 11), 48, 96); ft.value = Math.floor(p.height_in / 12); inch.value = p.height_in % 12; changed(); };
  ft.addEventListener("change", setH); inch.addEventListener("change", setH);
  const skin = h("div", { class: "seg wrap" });
  const skinBtns = [-1, ...GD.skin_tones.map((_, i) => i)].map(i => {
    const b = h("button", { type: "button", class: i < 0 ? "" : "sw", style: i < 0 ? "" : `background:${GD.skin_tones[i]}`, "aria-label": i < 0 ? "Random skin tone" : `Skin tone ${i}`,
      onclick: () => { ap.skin_tone = i; changed(); } }, i < 0 ? "RANDOM" : "");
    skin.append(b); return [i, b];
  });
  drawers.push(() => skinBtns.forEach(([i, b]) => b.setAttribute("aria-pressed", String(ap.skin_tone === i))));
  const hairCol = h("div", { class: "seg wrap" });
  const hcBtns = GD.hair_colors.map((c, i) => { const b = h("button", { type: "button", class: "sw", style: `background:${c}`, "aria-label": GD.hair_color_names[i], title: GD.hair_color_names[i], onclick: () => { ap.hair_color = i; changed(); } }); hairCol.append(b); return [i, b]; });
  drawers.push(() => hcBtns.forEach(([i, b]) => b.setAttribute("aria-pressed", String(ap.hair_color === i))));
  const ed = panel(`PLAYER: ${(p.first_name + " " + p.last_name).trim().toUpperCase() || "NEW PLAYER"}`,
    h("div", { class: "grid3" },
      textField("First name", () => p.first_name, v => { p.first_name = v; }),
      textField("Last name", () => p.last_name, v => { p.last_name = v; }),
      selectField("Position", GD.positions, () => p.position, v => { p.position = v; render(); }),
      numField("Number (0-99)", () => p.number, v => { p.number = v; }, 0, 99),
      numField("Age", () => p.age, v => { p.age = v; }, 14, 60),
      field("Height", h("div", { class: "row nowrap" }, ft, h("span", {}, "ft"), inch, h("span", {}, "in"))),
      numField("Weight (lb)", () => p.weight_lb, v => { p.weight_lb = v; }, 100, 450),
      isCollege() ? field("Class year (AUTO: by age)", classSelect(p, "", "Class year")) : null),
    h("h3", {}, "ATTRIBUTES ", ovrOut),
    h("div", { class: "toolbar" },
      h("button", { type: "button", class: "btn primary", onclick: () => { p.attributes = archetype(p.position, ui.shift); changed(); toast(`${p.position} average starter ${ui.shift ? (ui.shift > 0 ? "+" : "") + ui.shift : ""}`); } }, "ARCHETYPE"),
      field("Quality shift", h("div", { class: "row" }, shift, shiftOut)),
      h("button", { type: "button", class: "btn", onclick: () => { for (const a of GD.attributes) p.attributes[a] = clamp(p.attributes[a] + 1, 40, 99); changed(); } }, "ALL +1"),
      h("button", { type: "button", class: "btn", onclick: () => { for (const a of GD.attributes) p.attributes[a] = clamp(p.attributes[a] - 1, 40, 99); changed(); } }, "ALL -1")),
    h("p", { class: "note" }, `ARCHETYPE fills the ${p.position} average starter (Tuning.ARCHETYPES), moved by the quality shift. Highlighted attributes count toward ${p.position} OVR (Tuning.OVR_WEIGHTS).`),
    attrs,
    h("h3", {}, "APPEARANCE"),
    field("Skin tone (the 3D model)", skin),
    h("div", { class: "grid3" },
      selectField("Body type", GD.body_types, () => ap.body_type, v => { ap.body_type = v; }),
      selectField("Hair under the helmet", GD.hair_styles, () => ap.hair, v => { ap.hair = v; })),
    field("Hair colour", hairCol),
    h("h3", {}, "GEAR"),
    h("div", { class: "grid3" }, Object.entries(GD.gear_fields).map(([k, list]) => selectField(k === "tape" ? "turf tape" : k.replace("_", " "), list, () => p.gear[k], v => { p.gear[k] = v; }))),
    portraitEditor(p));
  ed.id = "editor";
  ed.querySelector("h2").append(h("button", { type: "button", class: "btn small", onclick: () => {
    ui.sel = null; render(); $(".tablewrap")?.scrollIntoView({ block: "start" });
  } }, "CLOSE"));
  return ed;
}
// After a player is picked: bring his editor into view (on a phone it is below the whole table)
function showEditor() { const ed = $("#editor"); if (ed) ed.scrollIntoView({ block: "start" }); }

// ---------- the portrait recipe editor
function portraitEditor(p) {
  const ap = p.appearance;
  const big = canvas(240, 258), head = canvas(48, 48), small = canvas(80, 86);
  drawers.push(() => {
    if (!Portrait.isReady()) return;
    const r = ap.portrait;
    for (const c of [big, head, small]) c.getContext("2d").clearRect(0, 0, c.width, c.height);
    if (!r) { const ctx = big.getContext("2d"); ctx.fillStyle = "#151c2c"; ctx.fillRect(0, 0, 240, 258); ctx.fillStyle = "#8d9bb8"; ctx.font = "15px sans-serif"; ctx.textAlign = "center"; ctx.fillText("Made up by the game", 120, 130); return; }
    const bg = darken(S.sets.home.jersey, 0.65);
    Portrait.draw(big, r, S.sets.home, false, bg); Portrait.draw(small, r, S.sets.home, false, bg); Portrait.draw(head, r, S.sets.home, true, bg);
  });
  if (!ap.portrait) {
    return panel("PORTRAIT",
      h("div", { class: "split" }, h("div", {}, big),
        h("div", {}, h("p", {}, "No portrait set: the game makes one up for him (stable, from who he is)."),
          h("button", { type: "button", class: "btn primary", onclick: () => { ap.portrait = Portrait.random(); changed(true); } }, "DESIGN A PORTRAIT"))));
  }
  const r = ap.portrait;
  const sel = (label, key, options, names = {}) => selectField(label, options, () => r[key] ?? options[0], v => { r[key] = v; }, names);
  const chips = (label, key, opts) => {
    const box = h("div", { class: "seg wrap" });
    const bs = opts.map(([v, n]) => { const b = h("button", { type: "button", onclick: () => {
      if (key === "face_extra") { const l = r.face_extra = r.face_extra || []; const i = l.indexOf(v); if (i >= 0) l.splice(i, 1); else l.push(v); }
      else if (key === "grill") r.grill = !r.grill;
      else r[key] = v;
      changed();
    } }, n.toUpperCase()); box.append(b); return [v, b]; });
    drawers.push(() => bs.forEach(([v, b]) => b.setAttribute("aria-pressed", String(key === "face_extra" ? (r.face_extra || []).includes(v) : key === "grill" ? !!r.grill : (r[key] ?? "") === v))));
    return field(label, box);
  };
  const M = Portrait.manifest();
  const skinRow = h("div", { class: "seg wrap" });
  const skinBs = M.ramps.skin.map((ramp, i) => { const b = h("button", { type: "button", class: "sw", style: `background:${rgbToHex(...ramp[3].map(v => v * 255))}`, "aria-label": `Portrait skin ${i}`, onclick: () => { r.skin = i; changed(); } }); skinRow.append(b); return [i, b]; });
  drawers.push(() => skinBs.forEach(([i, b]) => b.setAttribute("aria-pressed", String(r.skin === i))));
  const hc = Object.keys(M.ramps.hair);
  const hcRow = h("div", { class: "seg wrap" });
  const hcBs = hc.map(k => { const b = h("button", { type: "button", class: "sw", style: `background:${rgbToHex(...M.ramps.hair[k][3].map(v => v * 255))}`, title: k, "aria-label": `Hair colour ${k}`, onclick: () => { r.hair_color = k; changed(); } }); hcRow.append(b); return [k, b]; });
  drawers.push(() => hcBs.forEach(([k, b]) => b.setAttribute("aria-pressed", String(r.hair_color === k))));
  const none = { "": "none" };
  return panel("PORTRAIT",
    h("div", { class: "split" },
      h("div", { class: "portraitplate" }, big, h("div", { class: "sizes" }, figure(small, "1x"), figure(head, "row")),
        h("div", { class: "row" },
          h("button", { type: "button", class: "btn primary", onclick: () => { ap.portrait = Portrait.random(); changed(true); } }, "RANDOM"),
          h("button", { type: "button", class: "btn", onclick: () => { const g = Portrait.random(r.skin); for (const k of ["hair", "hair_color", "expr", "head_shape", "nose", "facial_hair"]) r[k] = g[k]; changed(); } }, "NEW FACE, SAME GEAR"),
          h("button", { type: "button", class: "btn", onclick: () => { Portrait.syncAppearance(ap, r); changed(); toast("3D skin tone, helmet hair and hair colour now match the portrait"); } }, "MATCH 3D LOOK"),
          h("button", { type: "button", class: "btn danger", onclick: () => { delete ap.portrait; changed(true); } }, "LET THE GAME MAKE IT UP")),
        h("p", { class: "note" }, "Drawn in the home set's colours. The recipe keys are the game's (Appearance.PORTRAIT_KEYS).")),
      h("div", {},
        field("Skin", skinRow),
        h("div", { class: "grid2" },
          sel("Jaw", "head_shape", Portrait.ids("head")),
          sel("Nose", "nose", Portrait.ids("nose")),
          sel("Expression", "expr", GD.portrait.expressions),
          sel("Hair", "hair", ["", ...Portrait.ids("hair")], none),
          sel("Facial hair", "facial_hair", ["", ...Portrait.ids("facial_hair")], none),
          sel("Brows and beard colour", "brow_color", ["", ...hc], { "": "same as hair" }),
          sel("Jersey cut", "jersey", Portrait.ids("jersey"))),
        field("Hair colour", hcRow),
        chips("Headwear", "headwear", [["", "none"], ...Portrait.ids("headwear").map(i => [i, i])]),
        chips("Gear colour", "gear_color", [...Object.keys(M.ramps.gear).map(k => [k, k]), ["team", "team"]]),
        chips("Face", "face_extra", Portrait.ids("face_extra").map(i => [i, i.replace("eyeblack", "eye black").replace("_", " ")])),
        chips("Eyewear", "eyewear", [["", "none"], ...Portrait.ids("eyewear").map(i => [i, i])]),
        chips("Ears", "ears", [["", "none"], ...Portrait.ids("ears").map(i => [i, i])]),
        chips("Neck", "neck", [["", "none"], ...Portrait.ids("neck").map(i => [i, i.replace("_", " ")])]),
        chips("Mouth", "grill", [["grill", "grill"]]))));
}

// ---------- CSV
const CSV_COLS = ["first_name", "last_name", "position", "number", "age", "height_in", "weight_lb", ...GD.attributes, "skin_tone", "body_type", "dev", "salary_m", "years"];
function csvCell(v) { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function exportCSV() {
  const college = isCollege();       // X-3: a college team's CSV has a class_year column too
  const rows = [(college ? [...CSV_COLS, "class_year"] : CSV_COLS).join(",")];
  for (const p of S.players) rows.push([p.first_name, p.last_name, p.position, p.number, p.age, p.height_in, p.weight_lb,
    ...GD.attributes.map(a => p.attributes[a]), p.appearance.skin_tone, p.appearance.body_type,
    p.dev || "", p.contract ? (p.contract.salary / 10).toFixed(1) : "", p.contract ? p.contract.years : "", ...(college ? [classText(p)] : [])].map(csvCell).join(","));
  download(rows.join("\n") + "\n", `${fileBase()}-roster.csv`, "text/csv");
}
function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}
function parseHeight(v) {
  const s = String(v).trim();
  const m = s.match(/^(\d)\s*['\-ft ]+\s*(\d{1,2})/);
  if (m) return toInt(m[1], 6) * 12 + toInt(m[2], 0);
  return toInt(s, NaN);
}
function importCSV(text) {
  const rows = parseCSV(text.replace(/^﻿/, ""));
  if (rows.length < 2) { toast("That CSV has no players (a header row and then one row a player)."); return; }
  const head = rows[0].map(c => c.trim().toLowerCase());
  const col = (name) => head.indexOf(name.toLowerCase());
  if (col("position") < 0) { toast("The CSV needs a header row with at least a position column."); return; }
  const replace = S.players.length > 0 && confirm(`Replace the ${S.players.length} players already here? (Cancel adds the CSV's players to them.)`);
  // a row naming a player already here (same first and last name) updates him, keeping his portrait, gear and id
  const old = S.players;
  if (replace) S.players = [];
  const key = (f, l) => (f + "|" + l).toLowerCase();
  let added = 0, updated = 0;
  for (const r of rows.slice(1)) {
    const get = (name) => { const i = col(name); return i >= 0 ? (r[i] ?? "").trim() : ""; };
    const pos = normPosition(get("position"));
    const match = old.find(o => key(o.first_name, o.last_name) === key(get("first_name"), get("last_name")) && (o.first_name || o.last_name));
    const p = match ? Object.assign(clone(match), { position: pos, attributes: archetype(pos) }) : newPlayer(pos, nextId());
    if (match && !replace) S.players = S.players.filter(q => q !== match);
    if (match) updated++;
    p.first_name = get("first_name"); p.last_name = get("last_name");
    p.number = clamp(toInt(get("number"), 0), 0, 99);
    p.age = clamp(toInt(get("age"), 22), 14, 60);
    const ht = parseHeight(get("height_in")); if (Number.isFinite(ht)) p.height_in = clamp(ht, 48, 96);
    const wt = toInt(get("weight_lb"), NaN); if (Number.isFinite(wt)) p.weight_lb = clamp(wt, 100, 450);
    for (const a of GD.attributes) { const v = toInt(get(a), NaN); if (Number.isFinite(v)) p.attributes[a] = clamp(v, 40, 99); }
    const st = toInt(get("skin_tone"), NaN); if (Number.isFinite(st)) p.appearance.skin_tone = clamp(st, -1, GD.skin_tones.length - 1);
    const bt = get("body_type"); if (GD.body_types.includes(bt)) p.appearance.body_type = bt;
    // POC-235: dev, salary_m and years (blank: left as they were, AUTO for a new player)
    const dv = get("dev").toUpperCase(); if (GD.devs.includes(dv)) p.dev = dv; else if (dv === "AUTO") delete p.dev;
    const sm = get("salary_m"), yr = get("years");
    if (sm !== "" || yr !== "") {
      const def = p.contract || defaultDeal(p);
      p.contract = clampDeal(sm !== "" && Number.isFinite(Number(sm)) ? Math.round(Number(sm) * 10) : def.salary, yr !== "" && Number.isFinite(Number(yr)) ? Number(yr) : def.years);
    }
    // X-3: class_year ("FR".."SR", "RS SO"; blank: left as it was, AUTO for a new player)
    const cy = get("class_year"); if (cy !== "") readClass(p, { class_year: cy });
    S.players.push(p); added++;
  }
  toast(`${added} players from the CSV` + (updated ? ` (${updated} already here: updated, portraits kept)` : ""));
  changed(true);
}

// ---------- the file
function fileBase() {
  const s = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return [s(S.team.abbr || suggestAbbr()), s(S.team.nickname)].filter(Boolean).join("-") || "team";
}
function buildFile() {
  const t = Object.assign(clone(S.extra), {
    city: S.team.city.trim(), nickname: S.team.nickname.trim(), abbr: S.team.abbr || suggestAbbr(), base_front: S.team.base_front,
    ...((S.team.conference || S.team.division) ? { league_place: { conference: S.team.conference || "", division: S.team.division || "" } } : {}),
    logo: { shape: resolvedParts().shape, mono: resolvedParts().mono, main: S.team.logo.main, trim: S.team.logo.trim },
    uniform: writeUniform(S.sets.home),
    uniforms: Object.assign({ away: writeUniform(S.sets.away) }, S.useAlt ? { alt: writeUniform(S.sets.alt) } : {}),
  });
  // the home stadium: only a chosen climate is written (AUTO: no key, so a team without one reads as before)
  const st = Object.assign({}, t.stadium && typeof t.stadium === "object" && !Array.isArray(t.stadium) ? t.stadium : {});
  delete st.climate;
  if (CLIMATES.includes(S.team.climate)) st.climate = S.team.climate;
  if (Object.keys(st).length) t.stadium = st; else delete t.stadium;
  // X-3: the college block, a college team's only (a pro team's file is as it always was)
  delete t.college;
  if (isCollege()) t.college = collegeBlock();
  if (S.players.length) {
    const used = new Set(); let next = nextId();
    const players = S.players.map(p => {
      const o = clone(p);
      if (!(o.id > 0) || used.has(o.id)) o.id = next++;
      used.add(o.id);
      if (o.appearance.portrait) o.appearance.portrait = cleanPortrait(o.appearance.portrait);
      if (!GD.devs.includes(o.dev)) delete o.dev;          // POC-235: AUTO is no key at all
      if (o.contract) o.contract = clampDeal(o.contract.salary, o.contract.years); else delete o.contract;
      // X-3: a college team's players carry their class year ("FR".."SR", and "redshirt": true for an RS); a pro team's none
      delete o.class_year; delete o.redshirt;
      if (isCollege() && p.class_year) { o.class_year = p.class_year; if (p.redshirt) o.redshirt = true; }
      return o;
    });
    t.roster = { players };
    const ids = new Set(players.map(p => p.id)), depth = {};
    for (const [slot, list] of Object.entries(S.depth || {})) if (Array.isArray(list)) { const l = list.filter(i => ids.has(i)); if (l.length) depth[slot] = l; }
    t.depth = depth;
  } else { delete t.roster; t.depth = {}; }
  const out = Object.assign(clone(S.top), { kind: "pocket-bowl-team", version: 2, made_with: MADE_WITH, team: t });
  const images = {};
  if (S.images.logo) images.logo = gridToDataURL(S.images.logo);
  if (S.images.mark) images.mark = gridToDataURL(S.images.mark);
  const marks = {};
  for (const set of ["away", "alt"]) if (S.images["mark_" + set] && (set !== "alt" || S.useAlt)) marks[set] = gridToDataURL(S.images["mark_" + set]);
  if (Object.keys(marks).length) images.marks = marks;
  if (Object.keys(images).length) out.images = images; else delete out.images;
  return out;
}
// X-3: team.college as written: prestige always; conference, division, state and rivals when set (docs/custom_teams.md)
function collegeBlock() {
  const c = S.team.college, out = clone(S.collegeExtra || {});
  if (c.conference) out.conference = c.conference;
  if (c.division.trim()) out.division = c.division.trim();
  out.prestige = clamp(toInt(c.prestige, 3), 1, 5);
  if (c.state) out.state = c.state;
  const rivals = c.rivals.filter(r => r.abbr).map(r => Object.assign({ abbr: r.abbr }, r.trophy.trim() ? { trophy: r.trophy.trim() } : {}));
  if (rivals.length) out.rivals = rivals;
  // P4: the ratings given (each a whole number 40-99) and the school it replaces, only when set
  const rt = {};
  for (const k of ["ovr", "off", "def"]) if (c.ratings && c.ratings[k] !== "" && c.ratings[k] != null) rt[k] = clamp(Math.round(Number(c.ratings[k])), 40, 99);
  if (Object.keys(rt).length) out.ratings = rt; else delete out.ratings;
  if (c.replaces && schoolOf(c.replaces)) out.replaces = c.replaces; else delete out.replaces;
  return out;
}
function validate() {
  const errs = [], warns = [];
  const t = S.team;
  if (!t.nickname.trim()) errs.push("The team needs a nickname (TEAM step).");
  const ab = t.abbr || suggestAbbr();
  if (!/^[A-Z]{2,4}$/.test(ab)) errs.push(`The abbreviation "${ab}" must be 2 to 4 capital letters (TEAM step).`);
  if (!t.city.trim()) warns.push("No city: the team is just its nickname.");
  for (const k of ["logo", "mark", "mark_away", "mark_alt"]) if (S.images[k] && gridPalette(S.images[k]).length > 8) errs.push(`The ${k.replace("_", " ")} image has more than 8 colours.`);
  const byNum = {};
  for (const p of S.players) {
    if (!(p.number >= 0 && p.number <= 99)) errs.push(`${p.first_name} ${p.last_name}: number ${p.number} is outside 0-99.`);
    (byNum[p.number] = byNum[p.number] || []).push(p);
    if (!(p.first_name + p.last_name).trim()) warns.push(`A ${p.position} wearing ${p.number} has no name.`);
  }
  for (const [n, ps] of Object.entries(byNum)) if (ps.length > 1) warns.push(`Number ${n} is worn by ${ps.length} players (${ps.map(p => p.last_name || p.position).join(", ")}).`);
  if (!S.players.length) warns.push("No players: the game makes up the whole roster (that's fine).");
  const pr = payroll();
  if (isCollege()) {         // X-3: the college block and roster
    const c = S.team.college, seen = new Set();
    if (S.players.length > CG.roster_size) errs.push(`A college roster carries ${CG.roster_size} players at most: this one has ${S.players.length} (ROSTER step).`);
    for (const r of c.rivals) {
      if (!r.abbr) { warns.push("A rival without an abbreviation is left out (TEAM step)."); continue; }
      if (!/^[A-Z]{2,4}$/.test(r.abbr)) errs.push(`The rival "${r.abbr}" must be 2 to 4 capital letters (TEAM step).`);
      else if (r.abbr === ab) errs.push(`The team can't be its own rival (${r.abbr}, TEAM step).`);
      else if (seen.has(r.abbr)) errs.push(`${r.abbr} is a rival twice (TEAM step).`);
      seen.add(r.abbr);
    }
    if (!c.conference && !c.replaces) warns.push("No conference: at college setup the team goes wherever you put it.");
    // P4: ratings (40-99 each, or left empty: the game aims at the prestige) and the school it replaces (one of the game's)
    for (const k of ["ovr", "off", "def"]) {
      const v = (c.ratings || {})[k];
      if (v !== "" && v != null && !(Number.isInteger(+v) && +v >= 40 && +v <= 99)) errs.push(`The ${k.toUpperCase()} rating ${v} must be a whole number from 40 to 99 (TEAM step).`);
    }
    if (c.replaces && !CG.schools.some(x => x.abbr === c.replaces)) errs.push(`"${c.replaces}" is none of the game's schools (TEAM step, REPLACES).`);
    if (c.replaces && c.replaces === ab) warns.push(`The abbreviation ${ab} is the school it replaces: the game tells them apart, but you may not.`);
    const auto = S.players.filter(p => !p.class_year).length;
    if (auto) warns.push(`${auto} player${auto > 1 ? "s have" : " has"} no class year: the game gives one by age.`);
  }
  if (pr.total > CAP && !isCollege()) warns.push(`The contracts add up to ${money(pr.total)}, ${money(pr.total - CAP)} over the ${money(CAP)} cap: in a franchise the team starts over the cap (it can't sign or re-sign anyone it has no room for).`);
  return { errs, warns };
}
// POC-229: the file for a team code: buildFile() with the pictures packed straight from their grids (TeamCode.packGrid)
function buildCodeFile() {
  const out = buildFile();
  if (!out.images) return out;
  const pk = (grid, url) => (grid && TeamCode.packGrid(grid, LOGO_N)) || url;
  if (out.images.logo) out.images.logo = pk(S.images.logo, out.images.logo);
  if (out.images.mark) out.images.mark = pk(S.images.mark, out.images.mark);
  if (out.images.marks) for (const set of Object.keys(out.images.marks)) out.images.marks[set] = pk(S.images["mark_" + set], out.images.marks[set]);
  return out;
}
// The code of the team as it is now, made once per change (the FILE tab shows it; COPY CODE needs it at once, because Safari only
// lets a tap write the clipboard if nothing is awaited first).
const codeCache = { key: null, code: null, job: null };
function teamCode() {
  const f = buildCodeFile(), key = JSON.stringify(f);
  if (codeCache.key !== key) { codeCache.key = key; codeCache.code = null; codeCache.job = TeamCode.encode(f).then(c => { if (codeCache.key === key) codeCache.code = c; return c; }); }
  return codeCache.job;
}
async function copyCode(box) {
  const done = (c) => { box.value = c; toast(`COPIED — ${c.length} characters. In the game: CUSTOM TEAMS > IMPORT > PASTE TEAM CODE`); };
  try {
    if (codeCache.code && codeCache.key === JSON.stringify(buildCodeFile())) { await navigator.clipboard.writeText(codeCache.code); done(codeCache.code); return; }
    if (window.ClipboardItem && navigator.clipboard.write) {      // Safari: the item may wait for the code
      const job = teamCode();
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": job.then(c => new Blob([c], { type: "text/plain" })) })]);
      done(await job); return;
    }
    const c = await teamCode(); await navigator.clipboard.writeText(c); done(c);
  } catch {
    try { const c = await teamCode(); box.value = c; box.focus(); box.select(); if (document.execCommand("copy")) { done(c); return; } } catch { /* below */ }
    toast("The browser wouldn't copy: the code is selected in the box below, copy it from there");
  }
}
// OPEN PASTED: a team code or a team file's text. A code's packed pictures become data URLs for openTeam.
async function openPasted(text) {
  const r = await TeamCode.decode(text);
  if (r.error) { toast(r.error); return false; }
  if (r.code && r.file.images && typeof r.file.images === "object") TeamCode.eachImage(r.file.images, (v) => {
    const g = TeamCode.unpackGrid(v);
    if (!g) return v;
    const cv = document.createElement("canvas"); cv.width = g.w; cv.height = g.h;
    const ctx = cv.getContext("2d");
    g.grid.forEach((c, i) => { if (c) { ctx.fillStyle = c; ctx.fillRect(i % g.w, Math.floor(i / g.w), 1, 1); } });
    return cv.toDataURL("image/png");
  });
  return openTeam(JSON.stringify(r.file));
}
function download(text, name, type) {
  const blob = new Blob([text], { type });
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// P4: a team pack (docs/custom_teams.md "Team packs": {"kind": "pocket-bowl-teams", "teams": [team files]}): pick one of its teams
function openPack(d) {
  const teams = Array.isArray(d.teams) ? d.teams.filter(t => t && typeof t === "object" && t.team && typeof t.team === "object") : [];
  if (!teams.length) { toast("That pack has no teams in it."); return false; }
  const dlg = h("dialog", { class: "dlg filedlg", "aria-label": "Pick a team from the pack" });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  const find = h("input", { type: "search", placeholder: "Find a team", "aria-label": "Find a team", autocomplete: "off" });
  const list = h("div", { class: "packlist" });
  const draw = () => {
    const q = find.value.trim().toLowerCase();
    list.replaceChildren(...teams.map((t, i) => [t, i]).filter(([t]) => !q || `${t.team.city} ${t.team.nickname} ${t.team.abbr}`.toLowerCase().includes(q))
      .map(([t, i]) => h("button", { type: "button", class: "btn packteam", onclick: () => { close(); openTeam(JSON.stringify(teams[i])); } },
        h("b", {}, `${t.team.abbr || ""}`), ` ${t.team.city || ""} ${t.team.nickname || ""}`, t.team.college ? h("small", {}, " COLLEGE") : null)));
  };
  find.addEventListener("input", draw);
  draw();
  dlg.append(h("div", { class: "dlghead" }, h("h2", {}, `A PACK OF ${teams.length} TEAMS`), h("button", { type: "button", class: "btn small", onclick: close }, "CLOSE")),
    h("p", { class: "note" }, "Pick the team to open. (The game imports the whole pack at once: put the file in its import folder.)"), find, list);
  document.body.append(dlg);
  dlg.showModal();
  return true;
}
function openTeam(text) {
  let d;
  try { d = JSON.parse(text); } catch { toast("That isn't a JSON file."); return false; }
  if (d && d.kind === "pocket-bowl-teams") return openPack(d);
  if (!d || d.kind !== "pocket-bowl-team" || !d.team || typeof d.team !== "object") { toast("That isn't a Pocket Bowl team file (kind pocket-bowl-team)."); return false; }
  const t = d.team, b = blankState();
  const known = ["city", "nickname", "abbr", "base_front", "logo", "uniform", "uniforms", "roster", "depth", "league_place", "college"];
  b.extra = {}; for (const [k, v] of Object.entries(t)) if (!known.includes(k)) b.extra[k] = v;
  b.top = {}; for (const [k, v] of Object.entries(d)) if (!["kind", "version", "made_with", "team", "images"].includes(k)) b.top[k] = v;
  b.team.city = String(t.city ?? ""); b.team.nickname = String(t.nickname ?? ""); b.team.abbr = String(t.abbr ?? "").toUpperCase().slice(0, 4);
  b.meta.abbrTouched = !!b.team.abbr;
  b.team.base_front = pick(t.base_front, ["4-3", "3-4"], "4-3");
  const lp = t.league_place && typeof t.league_place === "object" ? t.league_place : {};
  b.team.conference = String(lp.conference ?? "").trim(); b.team.division = String(lp.division ?? "").trim();
  // X-3: the college block, read as CustomTeams.college_of reads it (a college save's roster EXPORT: its team "prestige")
  const cb = t.college && typeof t.college === "object" && !Array.isArray(t.college) ? t.college : null;
  const savePrestige = clamp(toInt(t.prestige, 0), 0, 5);
  if (cb || savePrestige > 0) {
    const c = cb || {};
    b.team.mode = "college";
    b.collegeExtra = {}; for (const [k, v] of Object.entries(c)) if (!["conference", "division", "prestige", "state", "rivals", "ratings", "replaces"].includes(k)) b.collegeExtra[k] = v;
    const conf = COLLEGE_CONFERENCES.find(x => x.toLowerCase() === String(c.conference ?? "").trim().toLowerCase());
    const stars = toInt(c.prestige, savePrestige);
    const st = String(c.state ?? "").trim().toUpperCase();
    const own = b.team.abbr, seen = new Set();
    const rivals = (Array.isArray(c.rivals) ? c.rivals : []).filter(r => r && typeof r === "object").map(r => ({
      abbr: String(r.abbr ?? "").trim().toUpperCase(), trophy: String(r.trophy ?? "").trim().slice(0, CG.max_trophy) }))
      .filter(r => r.abbr.length >= 2 && r.abbr.length <= 4 && r.abbr !== own && !seen.has(r.abbr) && seen.add(r.abbr)).slice(0, CG.max_rivals);
    // P4: ratings as CollegeRoster.clean_ratings reads them (a number, rounded and kept to 40-99) and "replaces" (one of the 75)
    const rr = c.ratings && typeof c.ratings === "object" && !Array.isArray(c.ratings) ? c.ratings : {};
    const ratings = {}; for (const k of ["ovr", "off", "def"]) ratings[k] = typeof rr[k] === "number" && isFinite(rr[k]) ? clamp(Math.round(rr[k]), 40, 99) : "";
    const repAb = String(c.replaces ?? "").trim().toUpperCase();
    b.team.college = { conference: conf || "", division: String(c.division ?? "").trim().slice(0, CG.max_division),
      prestige: stars > 0 ? clamp(stars, 1, 5) : Math.round(CG.defaults.prestige), state: CG.states.includes(st) ? st : "", rivals,
      ratings, replaces: schoolOf(repAb) ? repAb : "" };
  }
  // the home stadium's climate (team.stadium.climate; the rest of "stadium" stays in extra as it was)
  b.team.climate = pick(t.stadium && typeof t.stadium === "object" ? t.stadium.climate : "", CLIMATES, "auto");
  b.sets.home = readUniform(t.uniform);
  const us = t.uniforms && typeof t.uniforms === "object" ? t.uniforms : {};
  b.sets.away = us.away ? readUniform(us.away) : roadOf(b.sets.home);
  b.useAlt = !!us.alt; b.sets.alt = us.alt ? readUniform(us.alt) : clone(b.sets.home);
  const lg = t.logo && typeof t.logo === "object" ? t.logo : {};
  b.team.logo = { shape: pick(lg.shape, GD.logo_shapes, "shield"), mono: String(lg.mono ?? "").toUpperCase().slice(0, 2),
    main: normHex(lg.main, luminance(b.sets.home.helmet) < 0.7 ? b.sets.home.helmet : b.sets.home.jersey), trim: normHex(lg.trim, b.sets.home.trim) };
  const players = t.roster && Array.isArray(t.roster.players) ? t.roster.players : [];
  b.players = players.map((p, i) => readPlayer(p, i + 1));
  b.depth = t.depth && typeof t.depth === "object" ? t.depth : {};
  S = b; ui.sel = null;
  // images: a 32 x 32 one is taken as it is; anything else goes through the game's cut
  const imgs = d.images && typeof d.images === "object" ? d.images : {};
  const srcs = { logo: imgs.logo, mark: imgs.mark };
  const fileMarks = imgs.marks && typeof imgs.marks === "object" ? imgs.marks : {};
  for (const set of ["away", "alt"]) srcs["mark_" + set] = fileMarks[set];
  if (typeof fileMarks.home === "string" && !srcs.mark) srcs.mark = fileMarks.home;
  const jobs = Object.keys(srcs).filter(k => typeof srcs[k] === "string" && srcs[k].startsWith("data:image")).map(async k => {
    ensureMeta(k);
    try {
      const im = await loadImageURL(srcs[k], 512);
      if (im.w === 32 && im.h === 32) S.images[k] = gridFromImage(im);
      else { S.meta[k].src = im.url; S.images[k] = processLogo(im, S.meta[k]).grid; }
    } catch { toast(`The file's ${k} image couldn't be read.`); }
  });
  Promise.all(jobs).then(() => { renderTray(); changed(true); });
  toast(`Opened ${b.team.city} ${b.team.nickname} (${b.team.mode === "college" ? "college, " : ""}version ${d.version ?? "?"}, ${b.players.length} players)`);
  changed(true);
  return true;
}
function fileView() {
  const { errs, warns } = validate();
  const json = JSON.stringify(buildFile(), null, 2);
  const kb = (new Blob([json]).size / 1024).toFixed(1);
  const codeBox = h("textarea", { rows: "3", readonly: true, class: "code", "aria-label": "The team code", onfocus: (e) => e.target.select() });
  const codeNote = h("span", {}, "making the code…");
  if (!errs.length && TeamCode.supported) teamCode().then(c => { codeBox.value = c; codeNote.textContent = `${c.length} characters`; })
    .catch(() => { codeNote.textContent = "this browser can't make codes: use DOWNLOAD or COPY FILE"; });
  const canShare = !!(navigator.canShare && window.File && navigator.canShare({ files: [new File(["x"], "x.json", { type: "application/json" })] }));
  const name = fileBase() + ".json";
  const fixes = { "TEAM": "team" };
  return [
    h("section", { class: "panel exportcard" + (errs.length ? " notready" : " ready") },
      h("h2", {}, errs.length ? "NOT READY YET" : "READY FOR THE GAME"),
      h("div", { class: "pbody" },
        errs.length ? h("ul", { class: "errs" }, errs.map(e => h("li", {}, e))) : null,
        errs.length && errs.some(e => e.includes("TEAM")) ? h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: () => go(fixes.TEAM) }, "GO TO THE TEAM STEP")) : null,
        errs.length ? null : h("button", { type: "button", class: "btn primary big", disabled: !TeamCode.supported ? true : null, onclick: () => copyCode(codeBox) }, "COPY TEAM CODE"),
        errs.length ? null : h("ol", { class: "howto" },
          h("li", {}, "Press ", h("b", {}, "COPY TEAM CODE"), " (", codeNote, ")."),
          h("li", {}, "Get it to the phone any way you like: Messages, Notes, Universal Clipboard."),
          h("li", {}, "In the game: ", h("b", {}, "CUSTOM TEAMS > IMPORT > PASTE TEAM CODE"), ".")),
        errs.length ? null : h("div", { class: "codewrap" },
          h("p", { class: "note" }, "If COPY can't reach the clipboard, copy the code from this box:"), codeBox),
        warns.length ? h("ul", { class: "warns" }, warns.map(e => h("li", {}, e))) : null)),
    panel("OR AS A FILE",
      h("p", {}, "The file: ", h("b", { class: "mono" }, name), ` (${kb} KB).`),
      h("div", { class: "toolbar" },
        h("button", { type: "button", class: "btn", disabled: errs.length ? true : null, onclick: () => { download(JSON.stringify(buildFile(), null, 2) + "\n", name, "application/json"); toast("Downloaded " + name); } }, "DOWNLOAD .JSON"),
        h("button", { type: "button", class: "btn", disabled: errs.length ? true : null, onclick: async () => {
          const text = JSON.stringify(buildFile(), null, 2);
          try { await navigator.clipboard.writeText(text); toast("Copied the file: paste it in the game's CUSTOM TEAMS screen (PASTE TEAM CODE)"); }
          catch { const ta = h("textarea", {}, text); document.body.append(ta); ta.select(); try { document.execCommand("copy"); toast("Copied"); } catch { toast("Copy failed: select the text below"); } ta.remove(); }
        } }, "COPY FILE"),
        canShare ? h("button", { type: "button", class: "btn", disabled: errs.length ? true : null, onclick: async () => {
          const f = new File([JSON.stringify(buildFile(), null, 2) + "\n"], name, { type: "application/json" });
          try { await navigator.share({ files: [f], title: name }); } catch { /* cancelled */ }
        } }, "SHARE / AIRDROP") : null),
      h("p", { class: "note" }, "Put the file in Files > On My iPhone > Pocket Bowl > import (IMPORT FOLDER in the game), or COPY FILE and paste it the same way as a code."),
      h("details", { class: "sub" }, h("summary", {}, "SHOW THE FILE"), h("pre", { class: "json" }, json))),
    panel("OPEN OR START OVER",
      h("p", { class: "note" }, "Open a team file or a team code, or start a new team: OPEN / NEW at the top of the page, on every step. Your work is saved in this browser as you go."),
      h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: openFileDialog }, "OPEN / NEW"))),
  ];
}

// OPEN / NEW (the button at the top): open a team file, paste a team code or a file's text, or start a new team
function openFileDialog() {
  const openIn = h("input", { type: "file", accept: ".json,application/json,text/plain", hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return; e.target.value = "";
    if (openTeam(await f.text())) close();
  } });
  const paste = h("textarea", { rows: "4", placeholder: "Paste a team code (PB1-...) or a team file's text here", "aria-label": "Paste a team code or file" });
  const dlg = h("dialog", { class: "dlg filedlg", "aria-label": "Open or start a team" });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  dlg.append(
    h("div", { class: "dlghead" }, h("h2", {}, "OPEN OR START OVER"), h("button", { type: "button", class: "btn small", onclick: close }, "CLOSE")),
    h("h3", {}, "OPEN A TEAM"),
    h("div", { class: "row" }, h("label", { class: "btn primary" }, "OPEN A TEAM FILE", openIn)),
    paste,
    h("div", { class: "row" }, h("button", { type: "button", class: "btn", onclick: async () => { if (paste.value.trim() && await openPasted(paste.value)) close(); } }, "OPEN PASTED")),
    h("p", { class: "note" }, "Opens team codes, version 1 files (the roster screen's EXPORT), version 2 and team packs (pick a team from one). Opening replaces the team on this page."),
    h("h3", {}, "START OVER"),
    h("div", { class: "row" }, h("button", { type: "button", class: "btn danger", onclick: () => {
      if (!confirm("Start a new team? The current one is lost unless you exported it.")) return;
      S = blankState(); ui.sel = null; ui.set = "home"; close(); go("team"); renderTray(); changed(true); toast("New team");
    } }, "NEW TEAM")),
    h("p", { class: "note" }, "Your work is saved in this browser as you go."));
  document.body.append(dlg);
  dlg.showModal();
}

// ---------- the steps and render
// [key, label, what the step is for]. Each step's address is #key, so the browser's back button and links work.
const TABS = [["team", "TEAM", "Name, abbreviation, pro or college, and where the team plays."],
  ["logo", "LOGO", "Upload a picture (it's cut to the game's pixel style), or build a logo from a shape and letters."],
  ["helmet", "HELMET", "Shell, face mask, stripe and decal for each set, and the helmet mark."],
  ["uniforms", "UNIFORMS", "Home, away and alt sets: jersey, numbers, pants, socks and layers."],
  ["roster", "ROSTER", "Optional: your players. The game makes up any it needs."],
  ["export", "EXPORT", "Copy the team code, or save the file, and import it in the game."]];
const TAB_ALIASES = { file: "export" };
function tabKey(k) { k = TAB_ALIASES[k] || k; return TABS.some(t => t[0] === k) ? k : null; }
// Goes to a step (from the step bar, NEXT and BACK, or a link): the address changes, and hashchange draws it
function go(k) {
  k = tabKey(k) || "team";
  if (location.hash.slice(1) === k) { ui.tab = k; save(); render(); }
  else location.hash = k;
  window.scrollTo(0, 0);
}
function stepState(k) {
  if (k === "team") return S.team.nickname.trim() ? "done" : "";
  if (k === "logo") return S.images.logo ? "done" : "";
  if (k === "roster") return S.players.length ? String(S.players.length) : "";
  if (k === "export") return validate().errs.length ? "!" : "";
  return "";
}
function renderSteps() {
  const nav = $("#steps"); nav.innerHTML = "";
  TABS.forEach(([k, n], i) => {
    nav.append(h("a", { href: "#" + k, class: "step", "data-step": k, "aria-current": ui.tab === k ? "step" : null },
      h("span", { class: "num" }, String(i + 1)), h("span", { class: "lbl" }, n), h("span", { class: "mark" })));
  });
  drawSteps();
}
// the marks on the step bar: a tick when a step has what it needs, the roster's size, ! when the export has a problem
function drawSteps() {
  for (const a of document.querySelectorAll("#steps .step")) {
    const st = stepState(a.dataset.step), mk = a.querySelector(".mark");
    mk.textContent = st === "done" ? "✓" : st;
    mk.className = "mark" + (st === "done" ? " ok" : st === "!" ? " bad" : st ? " count" : "");
  }
}
function render() {
  drawers = [];
  ui.tab = tabKey(ui.tab) || "team";
  renderSteps();
  const view = $("#view"); view.innerHTML = "";
  const i = TABS.findIndex(t => t[0] === ui.tab), [, name, about] = TABS[i];
  view.append(h("div", { class: "stephead" }, h("span", { class: "stepno" }, `STEP ${i + 1} OF ${TABS.length}`), h("h1", {}, name), h("p", {}, about)));
  const kids = VIEWS[ui.tab]();
  for (const k of [].concat(kids)) if (k) view.append(k);
  const prev = TABS[i - 1], next = TABS[i + 1];
  view.append(h("div", { class: "stepfoot" },
    prev ? h("button", { type: "button", class: "btn", onclick: () => go(prev[0]) }, "‹ " + prev[1]) : h("span", {}),
    next ? h("button", { type: "button", class: "btn primary", onclick: () => go(next[0]) }, "NEXT: " + next[1] + " ›") : null));
  document.title = `${name} · Pocket Bowl Team Creator`;
  redraw(); drawHeader(); renderTray();
  if (typeof GamePreview !== "undefined") GamePreview.schedule();     // a tab, set or player picked changes what it shows
}

function start() {
  loadSaved();
  ui.tab = tabKey(location.hash.slice(1)) || tabKey(ui.tab) || "team";
  if (location.hash.slice(1) !== ui.tab) history.replaceState(null, "", "#" + ui.tab);
  window.addEventListener("hashchange", () => {
    const k = tabKey(location.hash.slice(1));
    if (!k || k === ui.tab) return;
    ui.tab = k; save(); render(); window.scrollTo(0, 0);
  });
  setupCard();
  render();
  Portrait.load().then(() => render()).catch(e => toast(e.message));
  // window.TC: the page's state for testing from the console
  window.TC = { get S() { return S; }, buildFile, buildCodeFile, teamCode, openTeam, openPasted, importCSV, exportCSV, validate, render, processLogo, go,
    classYearsByAge, readClass, collegeBlock };
}
start();
