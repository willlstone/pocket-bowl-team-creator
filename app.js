// Pocket Bowl Team Creator (POC-202): makes a custom team and writes it as a pocket-bowl-team version 2 file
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
    helmet_decal: "logo", helmet_decal_side: "both", layers: [] };
}
const pick = (v, allowed, fallback) => allowed.includes(v) ? v : fallback;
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
  return p;
}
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
    team: { city: "", nickname: "", abbr: "", base_front: "4-3", conference: "", division: "", logo: { shape: "shield", mono: "", main: "#cc1a26", trim: "#ffffff" } },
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
}

// ---------- the swatch tray
function renderTray() {
  const tray = $("#tray"); tray.innerHTML = "";
  const groups = [];
  const lp = S.images.logo ? gridPalette(S.images.logo) : [S.team.logo.main, S.team.logo.trim];
  groups.push(["LOGO", lp]);
  if (S.images.mark) groups.push(["MARK", gridPalette(S.images.mark)]);
  if (S.meta.ref.palette.length) groups.push(["PHOTO", S.meta.ref.palette]);
  const u = S.sets.home;
  groups.push(["TEAM", [...new Set([u.jersey, u.trim, u.pants, u.helmet, u.number, u.facemask])]]);
  for (const [name, cols] of groups) {
    tray.append(h("span", { class: "traylabel" }, name));
    for (const c of cols) {
      tray.append(h("button", { type: "button", class: "sw" + (armed === c ? " armed" : ""), style: `background:${c}`, title: c,
        "aria-label": `Swatch ${c}`, "aria-pressed": String(armed === c),
        onclick: () => { armed = armed === c ? null : c; renderTray(); } }));
    }
  }
  const file = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const img = await loadImageFile(f, 160);
      S.meta.ref.src = img.url; S.meta.ref.palette = extractPalette(img, 8);
      save(); renderTray(); toast("Photo colours added: tap one, then a colour field");
    } catch (err) { toast(err.message); }
  } });
  tray.append(h("label", { class: "btn small traybtn" }, "+ PHOTO COLOURS", file));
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
function segField(label, options, get, set, rerender = false) {
  const box = h("div", { class: "seg", role: "group", "aria-label": label });
  const btns = options.map(o => {
    const b = h("button", { type: "button", onclick: () => { set(o); changed(rerender); } }, (o === "" ? "default" : o).toUpperCase());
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

// ---------- views
const VIEWS = {
  team() {
    const t = S.team;
    const abbr = h("input", { type: "text", value: t.abbr, maxlength: "4", autocapitalize: "characters", autocomplete: "off", "aria-label": "Abbreviation" });
    abbr.addEventListener("input", () => { abbr.value = abbr.value.toUpperCase().replace(/[^A-Z]/g, ""); t.abbr = abbr.value; S.meta.abbrTouched = abbr.value !== ""; changed(); });
    drawers.push(() => { if (document.activeElement !== abbr) abbr.value = t.abbr; });
    const autoAbbr = () => { if (!S.meta.abbrTouched) t.abbr = suggestAbbr(); };
    const card = canvas(260, 210);
    const lg = canvas(128, 128);
    drawers.push(() => {
      helmetPx(S.sets.home, decalFor(S.sets.home), decalNumber(S.sets.home), "left").paint(card);
      if (S.images.logo) drawGrid(lg, S.images.logo, 32); else drawGrid(lg, partsLogoGrid(resolvedParts(), GD.glyphs), 16);
    });
    return [
      panel("TEAM",
        textField("City", () => t.city, v => { t.city = v; autoAbbr(); }, { placeholder: "e.g. Dallas" }),
        textField("Nickname (required)", () => t.nickname, v => { t.nickname = v; autoAbbr(); }, { placeholder: "e.g. Stars" }),
        field("Abbreviation (2-4 capitals, the scoreboard name)", h("div", { class: "row" }, abbr,
          h("button", { type: "button", class: "btn", onclick: () => { t.abbr = suggestAbbr(); S.meta.abbrTouched = false; changed(); } }, "SUGGEST"))),
        segField("Base defence", ["4-3", "3-4"], () => t.base_front, v => { t.base_front = v; }),
        // POC-211: where the team plays: a new franchise's AUTO PLACE puts it in this conference and division
        h("datalist", { id: "conflist" }, ["AFC", "NFC"].map(v => h("option", { value: v }))),
        h("datalist", { id: "divlist" }, ["East", "North", "South", "West"].map(v => h("option", { value: v }))),
        h("div", { class: "cfgrid" },
          textField("Conference", () => t.conference || "", v => { t.conference = v.trim(); }, { placeholder: "e.g. AFC", list: "conflist" }),
          textField("Division", () => t.division || "", v => { t.division = v.trim(); }, { placeholder: "e.g. East", list: "divlist" })),
        h("p", { class: "note" }, "Optional. In a new franchise, AUTO PLACE on the CUSTOM TEAMS screen puts every team in its conference and division in one tap, and names the league's conferences and divisions after them. East, North, South and West match the game's divisions.")),
      panel("THE LOOK SO FAR", h("div", { class: "cardrow" }, lg, card),
        h("p", { class: "note" }, "Logo on the LOGO tab, helmet on HELMET, the three uniform sets on UNIFORMS. Players are optional (ROSTER). When you're done, FILE exports the team for the game.")),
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
    const left = canvas(320, 260), right = canvas(320, 260);
    drawers.push(() => {
      const u = cur();
      const side = u.helmet_decal_side;
      helmetPx(u, side === "right" ? null : decalFor(u), side === "right" ? null : decalNumber(u), "left").paint(left, "#151c2c");
      helmetPx(u, side === "left" ? null : decalFor(u), side === "left" ? null : decalNumber(u), "right").paint(right, "#151c2c");
    });
    return [
      h("div", { class: "toolbar" }, setPicker(), h("button", { type: "button", class: "btn", onclick: () => {
        for (const k of SETS) if (k !== ui.set) for (const f of ["helmet", "facemask", "helmet_stripe", "helmet_stripe_color", "helmet_decal", "helmet_decal_side", "helmet_finish", "facemask_finish"]) S.sets[k][f] = u[f];
        changed(); toast("Helmet copied to the other sets");
      } }, "COPY HELMET TO OTHER SETS")),
      panel("HELMET (" + ui.set.toUpperCase() + ")",
        h("div", { class: "split" },
          h("div", { class: "previews" }, figure(left, "his left side"), figure(right, "his right side")),
          h("div", {},
            h("div", { class: "cfgrid" }, colorField("Shell", () => cur().helmet, v => { cur().helmet = v; }),
              colorField("Face mask", () => cur().facemask, v => { cur().facemask = v; }),
              colorField("Stripe", () => cur().helmet_stripe_color, v => { cur().helmet_stripe_color = v; })),
            segField("Stripe", GD.stripes, () => cur().helmet_stripe, v => { cur().helmet_stripe = v; }),
            segField("Decal", GD.helmet_decals, () => cur().helmet_decal, v => { cur().helmet_decal = v; }),
            segField("Decal side", GD.decal_sides, () => cur().helmet_decal_side, v => { cur().helmet_decal_side = v; }),
            selectField("Helmet finish", GD.finishes.helmet_finish, () => cur().helmet_finish, v => { cur().helmet_finish = v; }),
            selectField("Face mask finish", GD.finishes.facemask_finish, () => cur().facemask_finish, v => { cur().facemask_finish = v; }),
            h("p", { class: "note" }, "LOGO puts the team logo on the sides, MARK the helmet mark below (the logo until you add one), NUMBER his number, NONE a bare shell. The preview is an approximation of the game's 3D helmet.")))),
      imageSection(markKind(ui.set)),
    ];
  },

  uniforms() {
    const front = canvas(200, 300), back = canvas(200, 300);
    drawers.push(() => {
      const u = cur();
      const opts = { number: ui.previewNumber, skin: "#996645" };
      playerPx(u, "front", opts).paint(front, "#2d5a27");
      playerPx(u, "back", opts).paint(back, "#2d5a27");
    });
    const colors = h("div", { class: "cfgrid" });
    for (const k of GD.uniform_colors) {
      if (k === "number_outline") {
        colors.append(h("div", { class: "cfwrap" }, colorField(COLOR_LABELS[k], () => cur().number_outline, v => { cur().number_outline = v; }),
          checkField("outline on", () => cur()._outline, v => { cur()._outline = v; })));
      } else colors.append(colorField(COLOR_LABELS[k] || k, () => cur()[k], v => { cur()[k] = v; }));
    }
    const altNote = ui.set === "alt" && !S.useAlt ? h("p", { class: "warn" }, "The alt set is off: the file leaves it out and the game uses the home set. Turn it on to save this set.") : null;
    return [
      h("div", { class: "toolbar" }, setPicker(),
        h("button", { type: "button", class: "btn", onclick: () => {
          if (!confirm("Replace the away set with one made from the home set (white jersey, numbers in the home colour)?")) return;
          S.sets.away = roadOf(S.sets.home); ui.set = "away"; changed(true);
        } }, "MAKE AWAY FROM HOME"),
        h("button", { type: "button", class: "btn", onclick: () => { S.sets.alt = clone(S.sets.home); S.useAlt = true; ui.set = "alt"; changed(true); } }, "COPY HOME TO ALT"),
        checkField("Use an alt set", () => S.useAlt, v => { S.useAlt = v; }, true)),
      altNote,
      panel(ui.set.toUpperCase() + " SET",
        h("div", { class: "split" },
          h("div", {},
            h("div", { class: "previews" }, figure(front, "front"), figure(back, "back")),
            numField("Preview number", () => ui.previewNumber, v => { ui.previewNumber = v; }, 0, 99)),
          h("div", {},
            h("h3", {}, "COLOURS"), colors,
            h("h3", {}, "STRIPES"),
            segField("Helmet stripe", GD.stripes, () => cur().helmet_stripe, v => { cur().helmet_stripe = v; }),
            segField("Sleeve stripes", GD.stripes, () => cur().sleeve_stripe, v => { cur().sleeve_stripe = v; }),
            segField("Pants stripe", GD.stripes, () => cur().pants_stripe, v => { cur().pants_stripe = v; }),
            h("h3", {}, "NUMBERS AND HELMET"),
            segField("Number font", GD.number_fonts, () => cur().number_font, v => { cur().number_font = v; }),
            segField("Helmet decal", GD.helmet_decals, () => cur().helmet_decal, v => { cur().helmet_decal = v; }),
            segField("Decal side", GD.decal_sides, () => cur().helmet_decal_side, v => { cur().helmet_decal_side = v; }),
            h("h3", {}, "FINISHES"),
            h("div", { class: "grid2" }, Object.keys(GD.finishes).map(k => selectField(k.replace("_", " "), GD.finishes[k], () => cur()[k], v => { cur()[k] = v; })))))),
      layersPanel(),
    ];
  },

  roster() { return rosterView(); },
  file() { return fileView(); },
};

function figure(cv, cap) { return h("figure", {}, cv, h("figcaption", {}, cap)); }
function decalFor(u) {
  if (u.helmet_decal === "logo") return logoGrid16();
  if (u.helmet_decal === "mark") return markGrid16();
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
  return panel(title,
    h("p", { class: "note" }, kind === "logo"
      ? "Upload any image (PNG, JPG, SVG, WebP). It is trimmed, its background removed, fitted into a square and cut to the game's 32 x 32 pixel style with a few hard colours and a dark ink edge."
      : (kind === "mark"
        ? "The helmet's second mark, drawn on the sides when a set's decal is MARK. The away and alternate sets use it too, unless you give them their own here (pick the set above). Same transform as the logo."
        : `The ${setOf} set's own helmet mark (for an alternate helmet, say), drawn when its decal is MARK. Leave it empty to use the home set's mark${S.images.mark ? "" : " (or the logo, until there is one)"}.`)),
    h("div", { class: "split" },
      h("div", { class: "paintwrap" }, big, tools, stats, notes),
      h("div", {},
        h("div", { class: "row" }, h("label", { class: "btn primary" }, "UPLOAD IMAGE", file),
          h("button", { type: "button", class: "btn", onclick: () => reprocess() }, "REDO TRANSFORM"),
          h("button", { type: "button", class: "btn", onclick: () => { if (!confirm("Remove this image?")) return; S.images[kind] = null; m.src = null; renderTray(); changed(true); } }, "REMOVE")),
        h("div", { class: "row" }, srcImg),
        check("Remove the background (flood fill from the corners)", "removeBg"),
        slider("Background tolerance", "tolerance", 0, 60),
        slider("Colours (the ink edge counts as one of the 8)", "colors", 2, 8),
        check("1-pixel ink edge (#0a0a12)", "ink"),
    check("Keep edge-blend colours (off: soft-edge mixes are merged into the colours they mix)", "keepBlends"),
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
  const cols = [["number", "#"], ["last_name", "NAME"], ["position", "POS"], ["age", "AGE"], ["height_in", "HT"], ["weight_lb", "WT"], ["ovr", "OVR"],
    ["dev", "DEV"], ["salary", "SALARY $M"], ["years", "YRS"]];
  const sortVal = (p, k) => k === "ovr" ? ovr(p) : k === "position" ? GD.positions.indexOf(p.position) : k === "dev" ? GD.devs.indexOf(p.dev ?? "")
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
      return h("tr", { class: (ui.sel === p.id ? "sel" : ""), onclick: (e) => { if (e.target.closest("button.rowbtn, .rowedit")) return; ui.sel = p.id; render(); } },
        h("td", {}, face),
        live(h("td", { class: dupes.has(p.number) ? "dupe" : "" }), () => String(p.number)),
        live(h("td", {}), () => (p.first_name + " " + p.last_name).trim() || "(no name)"),
        h("td", {}, p.position), live(h("td", {}), () => String(p.age)), live(h("td", {}), () => heightText(p.height_in)),
        live(h("td", {}), () => String(p.weight_lb)), live(h("td", { class: "mono" }), () => String(ovr(p))),
        ...termCells(p),
        h("td", { class: "rowbtns" },
          h("button", { type: "button", class: "btn small rowbtn", onclick: () => {
            const c = clone(p); c.id = nextId(); c.first_name = c.first_name; S.players.push(c); ui.sel = c.id; changed(true);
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
      summary,
      h("div", { class: "toolbar" }, addPos,
        h("button", { type: "button", class: "btn primary", onclick: () => {
          const p = newPlayer(addPos.value, nextId());
          const used = new Set(S.players.map(q => q.number)); let n = 1; while (used.has(n) && n < 99) n++; p.number = n;
          S.players.push(p); ui.sel = p.id; changed(true);
        } }, "+ ADD PLAYER"),
        h("label", { class: "btn" }, "IMPORT CSV", csvIn),
        h("label", { class: "btn" }, "IMPORT MADDEN RATINGS", maddenIn),
        h("button", { type: "button", class: "btn", onclick: exportCSV }, "EXPORT CSV"),
        h("button", { type: "button", class: "btn danger", disabled: S.players.length ? null : true, onclick: () => {
          if (confirm(`Remove all ${S.players.length} players? (The game will make up the roster.)`)) { S.players = []; ui.sel = null; changed(true); }
        } }, "CLEAR ROSTER")),
      h("p", { class: "note" }, "CSV columns: first_name, last_name, position, number, age, height_in, weight_lb, then " + GD.attributes.join(", ") + ", and optionally skin_tone, body_type, dev, salary_m (a year, in $M) and years. Missing attributes take the position's average starter."),
      S.players.length ? termsBar() : null,
      S.players.length ? h("div", { class: "tablewrap" }, table) : h("p", { class: "empty" }, "No players: the game will make up the whole roster.")),
    sel ? playerEditor(sel) : null,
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
  return panel(`PLAYER: ${(p.first_name + " " + p.last_name).trim().toUpperCase() || "NEW PLAYER"}`,
    h("div", { class: "grid3" },
      textField("First name", () => p.first_name, v => { p.first_name = v; }),
      textField("Last name", () => p.last_name, v => { p.last_name = v; }),
      selectField("Position", GD.positions, () => p.position, v => { p.position = v; render(); }),
      numField("Number (0-99)", () => p.number, v => { p.number = v; }, 0, 99),
      numField("Age", () => p.age, v => { p.age = v; }, 14, 60),
      field("Height", h("div", { class: "row nowrap" }, ft, h("span", {}, "ft"), inch, h("span", {}, "in"))),
      numField("Weight (lb)", () => p.weight_lb, v => { p.weight_lb = v; }, 100, 450)),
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
}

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
  const rows = [CSV_COLS.join(",")];
  for (const p of S.players) rows.push([p.first_name, p.last_name, p.position, p.number, p.age, p.height_in, p.weight_lb,
    ...GD.attributes.map(a => p.attributes[a]), p.appearance.skin_tone, p.appearance.body_type,
    p.dev || "", p.contract ? (p.contract.salary / 10).toFixed(1) : "", p.contract ? p.contract.years : ""].map(csvCell).join(","));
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
  if (S.players.length) {
    const used = new Set(); let next = nextId();
    const players = S.players.map(p => {
      const o = clone(p);
      if (!(o.id > 0) || used.has(o.id)) o.id = next++;
      used.add(o.id);
      if (o.appearance.portrait) o.appearance.portrait = cleanPortrait(o.appearance.portrait);
      if (!GD.devs.includes(o.dev)) delete o.dev;          // POC-235: AUTO is no key at all
      if (o.contract) o.contract = clampDeal(o.contract.salary, o.contract.years); else delete o.contract;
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
function validate() {
  const errs = [], warns = [];
  const t = S.team;
  if (!t.nickname.trim()) errs.push("The team needs a nickname (TEAM tab).");
  const ab = t.abbr || suggestAbbr();
  if (!/^[A-Z]{2,4}$/.test(ab)) errs.push(`The abbreviation "${ab}" must be 2 to 4 capital letters.`);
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
  if (pr.total > CAP) warns.push(`The contracts add up to ${money(pr.total)}, ${money(pr.total - CAP)} over the ${money(CAP)} cap: in a franchise the team starts over the cap (it can't sign or re-sign anyone it has no room for).`);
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
function openTeam(text) {
  let d;
  try { d = JSON.parse(text); } catch { toast("That isn't a JSON file."); return false; }
  if (!d || d.kind !== "pocket-bowl-team" || !d.team || typeof d.team !== "object") { toast("That isn't a Pocket Bowl team file (kind pocket-bowl-team)."); return false; }
  const t = d.team, b = blankState();
  const known = ["city", "nickname", "abbr", "base_front", "logo", "uniform", "uniforms", "roster", "depth", "league_place"];
  b.extra = {}; for (const [k, v] of Object.entries(t)) if (!known.includes(k)) b.extra[k] = v;
  b.top = {}; for (const [k, v] of Object.entries(d)) if (!["kind", "version", "made_with", "team", "images"].includes(k)) b.top[k] = v;
  b.team.city = String(t.city ?? ""); b.team.nickname = String(t.nickname ?? ""); b.team.abbr = String(t.abbr ?? "").toUpperCase().slice(0, 4);
  b.meta.abbrTouched = !!b.team.abbr;
  b.team.base_front = pick(t.base_front, ["4-3", "3-4"], "4-3");
  const lp = t.league_place && typeof t.league_place === "object" ? t.league_place : {};
  b.team.conference = String(lp.conference ?? "").trim(); b.team.division = String(lp.division ?? "").trim();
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
  toast(`Opened ${b.team.city} ${b.team.nickname} (version ${d.version ?? "?"}, ${b.players.length} players)`);
  changed(true);
  return true;
}
function fileView() {
  const { errs, warns } = validate();
  const json = JSON.stringify(buildFile(), null, 2);
  const kb = (new Blob([json]).size / 1024).toFixed(1);
  const openIn = h("input", { type: "file", accept: ".json,application/json,text/plain", hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return; openTeam(await f.text()); e.target.value = "";
  } });
  const paste = h("textarea", { rows: "4", placeholder: "Or paste a team code or a team file's text here and press OPEN PASTED", "aria-label": "Paste a team code or file" });
  const codeBox = h("textarea", { rows: "3", readonly: true, class: "code", "aria-label": "The team code", onfocus: (e) => e.target.select() });
  const codeNote = h("span", {}, "making the code…");
  if (!errs.length && TeamCode.supported) teamCode().then(c => { codeBox.value = c; codeNote.textContent = `${c.length} characters`; })
    .catch(() => { codeNote.textContent = "this browser can't make codes: use DOWNLOAD or COPY FILE"; });
  const canShare = !!(navigator.canShare && window.File && navigator.canShare({ files: [new File(["x"], "x.json", { type: "application/json" })] }));
  const name = fileBase() + ".json";
  return [
    panel("EXPORT",
      h("p", {}, "The file: ", h("b", { class: "mono" }, name), ` (${kb} KB). `,
        errs.length ? h("span", { class: "bad" }, "Fix the problems below first.") : h("span", { class: "good" }, "Ready for the game.")),
      errs.length ? h("ul", { class: "errs" }, errs.map(e => h("li", {}, e))) : null,
      warns.length ? h("ul", { class: "warns" }, warns.map(e => h("li", {}, e))) : null,
      h("div", { class: "toolbar" },
        h("button", { type: "button", class: "btn primary", disabled: errs.length || !TeamCode.supported ? true : null, onclick: () => copyCode(codeBox) }, "COPY CODE"),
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
      errs.length ? null : h("div", { class: "codewrap" },
        h("p", { class: "note" }, h("b", {}, "The team code"), " (", codeNote, "): COPY CODE, then in the game press CUSTOM TEAMS > IMPORT > PASTE TEAM CODE. ",
          "Send it to the phone any way you like (Messages, Notes, Universal Clipboard). If COPY CODE can't reach the clipboard, copy it from this box:"),
        codeBox),
      h("p", { class: "note" }, "Or the file: put it in Files > On My iPhone > Pocket Bowl > import (IMPORT FOLDER in the game), or COPY FILE and paste it the same way as a code."),
      h("details", {}, h("summary", {}, "Show the file"), h("pre", { class: "json" }, json))),
    panel("OPEN OR START OVER",
      h("div", { class: "toolbar" },
        h("label", { class: "btn" }, "OPEN A TEAM FILE", openIn),
        h("button", { type: "button", class: "btn danger", onclick: () => {
          if (!confirm("Start a new team? The current one is lost unless you exported it.")) return;
          S = blankState(); ui.sel = null; ui.set = "home"; renderTray(); changed(true); toast("New team");
        } }, "NEW TEAM")),
      paste,
      h("button", { type: "button", class: "btn", onclick: () => { if (paste.value.trim()) openPasted(paste.value); } }, "OPEN PASTED"),
      h("p", { class: "note" }, "Opens team codes, version 1 files (the roster screen's EXPORT) and version 2. Your work is saved in this browser as you go.")),
  ];
}

// ---------- tabs and render
const TABS = [["team", "TEAM"], ["logo", "LOGO"], ["helmet", "HELMET"], ["uniforms", "UNIFORMS"], ["roster", "ROSTER"], ["file", "FILE"]];
function render() {
  drawers = [];
  const nav = $("#tabs"); nav.innerHTML = "";
  for (const [k, n] of TABS) nav.append(h("button", { type: "button", role: "tab", "aria-selected": String(ui.tab === k), onclick: () => { ui.tab = k; save(); render(); window.scrollTo(0, 0); } }, n));
  const view = $("#view"); view.innerHTML = "";
  const kids = VIEWS[ui.tab]();
  for (const k of [].concat(kids)) if (k) view.append(k);
  redraw(); drawHeader(); renderTray();
  if (typeof GamePreview !== "undefined") GamePreview.schedule();     // a tab, set or player picked changes what it shows
}

function start() {
  loadSaved();
  render();
  Portrait.load().then(() => render()).catch(e => toast(e.message));
  // window.TC: the page's state for testing from the console
  window.TC = { get S() { return S; }, buildFile, buildCodeFile, teamCode, openTeam, openPasted, importCSV, exportCSV, validate, render, processLogo };
}
start();
