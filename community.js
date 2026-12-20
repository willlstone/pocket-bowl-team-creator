// Pocket Bowl community teams (2026-12-20): the gallery of teams players sent in and a person approved. The list and the team codes
// are files in the public repo (COMMUNITY in common.js; tools/team_creator/community has the checks and the workflow): this page only
// reads them. Every word of a team goes on the page as text, never as HTML, and its pictures are drawn from their pixels.
//   community.html            the gallery: search, PRO / COLLEGE, newest first; COPY CODE and REPORT on every team
//   community.html#team=12    that team alone
//   community.html#review=12  a team sent in and not approved yet, read from its issue, with every set and every player's name
"use strict";

const PAGE = 24;                 // teams shown at a time
const GALLERY = { teams: null, shown: PAGE, find: "", mode: "all" };

// ---------- drawing a team from its file (packed pictures, no roster needed)
function lookOf(file) {
  const t = file && typeof file.team === "object" && file.team ? file.team : {};
  const im = file && typeof file.images === "object" && file.images ? file.images : {};
  const grid = (v) => { const g = TeamCode.unpackGrid(v); return g && g.w === LOGO_N && g.h === LOGO_N ? g.grid.map(c => c ? normHex(c, INK) : null) : null; };
  const sets = { home: readUniform(t.uniform) };
  const us = t.uniforms && typeof t.uniforms === "object" ? t.uniforms : {};
  sets.away = us.away ? readUniform(us.away) : roadOf(sets.home);
  if (us.alt) sets.alt = readUniform(us.alt);
  const lg = t.logo && typeof t.logo === "object" ? t.logo : {};
  const nick = String(t.nickname ?? ""), mono = String(lg.mono || t.abbr || nick || "X").toUpperCase().slice(0, lg.mono ? 2 : 1);
  const parts = { shape: pick(lg.shape, GD.logo_shapes, "shield"), mono, main: normHex(lg.main, sets.home.jersey), trim: normHex(lg.trim, sets.home.trim) };
  const logo = grid(im.logo), marks = im.marks && typeof im.marks === "object" ? im.marks : {};
  const logo16 = logo ? artGrid(logo, 16) : partsLogoGrid(parts, GD.glyphs);
  const mark = (set) => { const g = grid(marks[set]) || grid(im.mark); return g ? artGrid(g, 16) : logo16; };
  return { sets, logo, logo16, mark };
}
function canvasOf(w, h_, label) { return h("canvas", { width: w, height: h_, class: "pix", role: "img", "aria-label": label }); }
function drawTeam(look, set, cvs) {
  const u = look.sets[set], side = u.helmet_decal_side === "right" ? "right" : "left";
  const decal = u.helmet_decal === "logo" ? look.logo16 : u.helmet_decal === "mark" ? look.mark(set) : null;
  helmetPx(u, decal, u.helmet_decal === "number" ? 12 : null, side).paint(cvs.helmet, "#101a30");
  playerPx(u, "front", { number: 12, skin: "#996645" }).paint(cvs.front, "#2d5a27");
  playerPx(u, "back", { number: 12, skin: "#996645" }).paint(cvs.back, "#2d5a27");
}

// ---------- one team
function teamCard(e, look, ...extra) {
  const name = `${e.city} ${e.nickname}`.trim(), home = look.sets.home;
  const logo = canvasOf(64, 64, `${name} logo`);
  if (look.logo) drawGrid(logo, look.logo, 32); else drawGrid(logo, look.logo16, 16);
  const cvs = { helmet: canvasOf(320, 260, `${name} helmet`), front: canvasOf(200, 300, "Uniform, front"), back: canvasOf(200, 300, "Uniform, back") };
  const sets = Object.keys(look.sets);
  const keys = sets.map(k => h("button", { type: "button", "aria-pressed": String(k === "home"), onclick: () => show(k) }, k.toUpperCase()));
  const show = (k) => { drawTeam(look, k, cvs); keys.forEach((b, i) => b.setAttribute("aria-pressed", String(sets[i] === k))); };
  show("home");
  const head = h("div", { class: "tchead" }, logo, h("div", { class: "bname" }, h("span", {}, e.city || " "), h("b", {}, e.nickname)), h("span", { class: "abbr" }, e.abbr));
  head.style.setProperty("--tc1", home.jersey); head.style.setProperty("--tc2", home.trim);
  head.style.setProperty("--tcink", luminance(home.jersey) > 0.6 ? "#0a0a12" : "#ffffff");
  const facts = [e.mode === "college" ? "COLLEGE" : "PRO", e.players ? `${e.players} PLAYERS` : "ROSTER MADE UP BY THE GAME", e.by ? `BY ${e.by}` : null].filter(Boolean);
  return h("article", { class: "teamcard" }, head,
    h("div", { class: "tcpics" }, cvs.front, cvs.back, cvs.helmet),
    h("div", { class: "seg" }, keys),
    h("p", { class: "facts" }, facts.join("  ·  ")), ...extra);
}
function reportLink(e) {
  return issueLink({ template: "report.yml", title: `Report: team ${e.id}`, team: `${e.id}: ${e.city} ${e.nickname}` });
}
async function codeOfTeam(id) {
  const r = await fetch(`${COMMUNITY.data}${id}.txt`, { cache: "no-cache" });
  if (!r.ok) throw new Error("gone");
  const c = (await r.text()).trim();
  if (!/^PB\d+-[\w-]+$/.test(c)) throw new Error("not a code");
  return c;
}
async function copyTeam(e, box) {
  const job = codeOfTeam(e.id);
  try { await copyText(null, job); toast("COPIED. In the game: CUSTOM TEAMS > IMPORT > PASTE TEAM CODE"); }
  catch {
    try { box.value = await job; box.hidden = false; box.focus(); box.select(); toast("The browser wouldn't copy: copy the code from the box"); }
    catch { toast("That team's code couldn't be loaded. Check your connection and try again."); }
  }
}
function galleryCard(e) {
  const box = h("textarea", { rows: "3", readonly: true, class: "code", hidden: true, "aria-label": `The team code of the ${e.nickname}`, onfocus: (ev) => ev.target.select() });
  return teamCard(e, lookOf(e.look), h("div", { class: "row tckeys" },
    h("button", { type: "button", class: "btn primary", onclick: () => copyTeam(e, box) }, "COPY CODE"),
    h("a", { class: "btn small report", href: reportLink(e), target: "_blank", rel: "noopener" }, "REPORT")), box);
}

// ---------- the gallery
function cleanEntry(e) {
  if (!e || typeof e !== "object" || !Number.isInteger(e.id) || !e.look) return null;
  const s = (v, n) => String(v ?? "").slice(0, n);
  return { id: e.id, city: s(e.city, 32), nickname: s(e.nickname, 32), abbr: s(e.abbr, 4), mode: e.mode === "college" ? "college" : "pro",
    by: s(e.by, 24), players: toInt(e.players, 0), look: e.look };
}
async function loadTeams() {
  const r = await fetch(COMMUNITY.data + "index.json", { cache: "no-cache" });
  if (!r.ok) throw new Error(String(r.status));
  const d = await r.json();
  return (Array.isArray(d.teams) ? d.teams : []).map(cleanEntry).filter(Boolean).sort((a, b) => b.id - a.id);
}
function found() {
  const words = GALLERY.find.toLowerCase().split(/\s+/).filter(Boolean);
  return GALLERY.teams.filter(e => (GALLERY.mode === "all" || e.mode === GALLERY.mode)
    && words.every(w => `${e.city} ${e.nickname} ${e.abbr} ${e.by}`.toLowerCase().includes(w)));
}
function headOf(title, about) { return h("div", { class: "stephead" }, h("h1", {}, title), h("p", {}, about)); }
function message(title, text, ...keys) { return h("section", { class: "welcome" }, h("h2", {}, title), h("p", {}, text), h("div", { class: "row" }, keys)); }
const makeKey = (text = "MAKE A TEAM") => h("a", { class: "btn primary", href: "index.html" }, text);

function galleryView(view) {
  const grid = h("div", { class: "teamgrid" }), more = h("div", { class: "row center" }), count = h("p", { class: "note", role: "status" });
  const fill = () => {
    const list = found();
    grid.replaceChildren(...list.slice(0, GALLERY.shown).map(galleryCard));
    count.textContent = list.length === 1 ? "1 team" : `${list.length} teams`;
    more.replaceChildren(...(list.length > GALLERY.shown ? [h("button", { type: "button", class: "btn", onclick: () => { GALLERY.shown += PAGE; fill(); } }, "SHOW MORE")] : []));
  };
  const find = h("input", { type: "search", value: GALLERY.find, placeholder: "Team, city or maker", "aria-label": "Find a team", autocomplete: "off" });
  find.addEventListener("input", () => { GALLERY.find = find.value; GALLERY.shown = PAGE; fill(); });
  const modes = [["all", "ALL"], ["pro", "PRO"], ["college", "COLLEGE"]];
  const keys = modes.map(([k, n]) => h("button", { type: "button", "aria-pressed": String(GALLERY.mode === k), onclick: () => {
    GALLERY.mode = k; GALLERY.shown = PAGE; keys.forEach((b, i) => b.setAttribute("aria-pressed", String(modes[i][0] === k))); fill();
  } }, n));
  view.append(headOf("COMMUNITY TEAMS", "Teams other players made. COPY CODE, then in the game: CUSTOM TEAMS > IMPORT > PASTE TEAM CODE."));
  if (!GALLERY.teams.length) {
    view.append(message("NO TEAMS HERE YET", "Make one, then press SHARE TO THE GALLERY on its EXPORT step.", makeKey()));
    return;
  }
  view.append(h("div", { class: "findbar" }, find, h("div", { class: "seg" }, keys)), count, grid, more);
  fill();
}
function oneView(view, id) {
  const e = GALLERY.teams.find(t => t.id === id);
  view.append(headOf("COMMUNITY TEAMS", "COPY CODE, then in the game: CUSTOM TEAMS > IMPORT > PASTE TEAM CODE."));
  view.append(e ? h("div", { class: "teamgrid" }, galleryCard(e))
    : message("THAT TEAM ISN'T HERE", "It may have been taken out, or added less than five minutes ago."),
    h("div", { class: "row" }, h("a", { class: "btn", href: COMMUNITY.page + "#" }, "ALL TEAMS")));
}

// ---------- a team waiting to be approved: what the person who approves it needs to see
async function reviewView(view, id) {
  const r = await fetch(COMMUNITY.local ? `${COMMUNITY.data}review-${id}.json` : COMMUNITY.api + id, { cache: "no-cache" });
  if (!r.ok) throw new Error(String(r.status));
  const issue = await r.json(), d = await TeamCode.decode(String(issue.body || ""));
  view.append(headOf(`SENT IN: NUMBER ${id}`, "Not in the gallery until it's approved on GitHub."));
  if (d.error) { view.append(message("NO TEAM IN IT", d.error, h("a", { class: "btn", href: `${COMMUNITY.issues}/${id}` }, "OPEN ON GITHUB"))); return; }
  const t = d.file.team || {}, players = t.roster && Array.isArray(t.roster.players) ? t.roster.players : [];
  const e = { id, city: String(t.city ?? ""), nickname: String(t.nickname ?? ""), abbr: String(t.abbr ?? ""), mode: t.college ? "college" : "pro", by: "", players: players.length };
  view.append(h("div", { class: "teamgrid" }, teamCard(e, lookOf(d.file),
    h("div", { class: "row tckeys" }, h("a", { class: "btn primary", href: `${COMMUNITY.issues}/${id}` }, "OPEN ON GITHUB")))));
  if (players.length) view.append(h("section", { class: "panel" }, h("h2", {}, `PLAYERS (${players.length})`), h("div", { class: "pbody" },
    h("ul", { class: "names" }, players.map(p => h("li", {}, `${p.number ?? ""} ${p.position ?? ""} ${p.first_name ?? ""} ${p.last_name ?? ""}`))))));
}

// ---------- the page
let turn = 0;
async function renderPage() {
  const mine = ++turn, view = $("#view"), next = document.createDocumentFragment();
  const m = /^#(team|review)=(\d{1,9})$/.exec(location.hash);
  view.replaceChildren(h("p", { class: "empty" }, "Loading…"));
  try {
    if (m && m[1] === "review") await reviewView(next, Number(m[2]));
    else {
      if (!GALLERY.teams) GALLERY.teams = await loadTeams();
      if (m) oneView(next, Number(m[2])); else galleryView(next);
    }
  } catch {
    next.replaceChildren(headOf("COMMUNITY TEAMS", ""), message("COULDN'T LOAD THE TEAMS", "Check your connection, then try again.",
      h("button", { type: "button", class: "btn primary", onclick: renderPage }, "TRY AGAIN"), makeKey()));
  }
  if (mine === turn) view.replaceChildren(next);
}
drawWordmark();
window.addEventListener("hashchange", () => { renderPage(); window.scrollTo(0, 0); });
renderPage();
