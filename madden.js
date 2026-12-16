// Madden ratings import (ROSTER > IMPORT MADDEN RATINGS): a CSV export from EA's ratings site, every team in one file, read
// in the browser; the user picks a team and how to scale the ratings, and its players become this roster. Nothing is sent
// anywhere. docs/custom_teams.md ("Madden ratings") has the mapping, the scaling and a worked example.
const Madden = (() => {
  // Madden's position ids -> the game's positions. Long snappers have no place of their own and are left out.
  const POS = { QB: "QB", HB: "RB", FB: "RB", WR: "WR", TE: "TE", LT: "OT", RT: "OT", LG: "IOL", C: "IOL", RG: "IOL",
    LEDG: "DE", REDG: "DE", LE: "DE", RE: "DE", DT: "DT", SAM: "OLB", WILL: "OLB", LOLB: "OLB", ROLB: "OLB", MIKE: "MLB",
    MLB: "MLB", CB: "CB", FS: "S", SS: "S", K: "K", P: "P" };
  // Each of the game's 17 attributes from Madden's ratings: one rating, or the mean of a few.
  const ATTR = { SPD: ["SPEED"], ACC: ["ACCELERATION"], AGI: ["AGILITY"], STR: ["STRENGTH"], STA: ["STAMINA"],
    AWR: ["AWARENESS"], THP: ["THROWPOWER"], THA: ["THROWACCURACYSHORT", "THROWACCURACYMID", "THROWACCURACYDEEP"],
    CTH: ["CATCHING"], CAR: ["CARRYING"], BTK: ["BREAKTACKLE"], BLK: ["RUNBLOCK", "PASSBLOCK"], TAK: ["TACKLE"],
    COV: ["MANCOVERAGE", "ZONECOVERAGE"], BSH: ["BLOCKSHEDDING"], KPW: ["KICKPOWER"], KAC: ["KICKACCURACY"] };
  // Starters a team fields at each position (DefaultTeams.STARTER_NUMBERS): the "average starter" the game's archetypes are.
  const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, IOL: 3, DE: 2, DT: 2, OLB: 2, MLB: 1, CB: 2, S: 2, K: 1, P: 1 };
  const ROSTER = 53;
  // How far apart players are pulled (POC-210): Madden's overall spreads players about twice as far as their ratings do, and the
  // game's overall is a weighted mean of the ratings, so at 1 a team's overall moved half a point per Madden point. 2 gives Madden's
  // own gaps between teams; 3 (the default, the owner's choice 2026-12-07) wider ones. docs/custom_teams.md has the numbers.
  const SPREADS = [1, 2, 3];
  const SPREAD = 3;

  function isMadden(head) { return head.includes("Position ID") && head.includes("OVERALL") && head.includes("Team"); }

  // The file's rows as objects, with the game position and each attribute's Madden value worked out.
  function read(text) {
    const rows = parseCSV(text.replace(/^﻿/, ""));
    const head = rows[0].map(c => c.trim());
    if (!isMadden(head)) return null;
    const out = [];
    for (const r of rows.slice(1)) {
      if (r.length < head.length / 2) continue;
      const o = {}; head.forEach((k, i) => { o[k] = (r[i] ?? "").trim(); });
      const pos = POS[(o["Position ID"] || "").toUpperCase()];
      const m = {};
      for (const [a, keys] of Object.entries(ATTR)) m[a] = keys.reduce((s, k) => s + toInt(o[k], 0), 0) / keys.length;
      out.push({ o, pos: pos || null, ovr: toInt(o["OVERALL"] || o["Overall"], 0), m });
    }
    return out;
  }

  // Per game position and attribute, the mean Madden value of the league's starters (each team's best by Madden OVR, as many
  // as STARTERS says): what maps onto the game's archetype when scaling to the game.
  function reference(all) {
    const teams = {};
    for (const p of all) if (p.pos) ((teams[p.o.Team] ||= {})[p.pos] ||= []).push(p);
    const sum = {}, n = {};
    for (const t of Object.values(teams)) for (const [pos, list] of Object.entries(t)) {
      list.sort((a, b) => b.ovr - a.ovr);
      for (const p of list.slice(0, STARTERS[pos] || 1)) {
        sum[pos] ||= {}; n[pos] = (n[pos] || 0) + 1;
        for (const a of GD.attributes) sum[pos][a] = (sum[pos][a] || 0) + p.m[a];
      }
    }
    const ref = {};
    for (const pos of Object.keys(sum)) { ref[pos] = {}; for (const a of GD.attributes) ref[pos][a] = sum[pos][a] / n[pos]; }
    return ref;
  }

  // A player's attributes. "game": the game's archetype for his position plus `spread` times how far he is from the league's
  // average starter there in Madden (so an average Madden starter plays like the game's average starter); "madden": Madden's
  // numbers as they are. Either way kept to 40-99.
  function attrs(p, scale, ref, spread = SPREAD) {
    const out = {};
    for (const a of GD.attributes) {
      const v = scale === "madden" || !ref[p.pos] ? p.m[a] : GD.archetypes[p.pos][a] + spread * (p.m[a] - ref[p.pos][a]);
      out[a] = clamp(Math.round(v), 40, 99);
    }
    return out;
  }

  // Who of a team's players makes the roster: everyone, or ROSTER of them, at least the made-up roster's count at each position
  // first (best by Madden OVR), then the best of the rest; where the team has too few at a position the game adds made-up players,
  // so that many places are left for them and the roster comes to ROSTER in the game.
  function pick(list, limit) {
    const byOvr = list.slice().sort((a, b) => b.ovr - a.ovr);
    if (limit === "all") return byOvr;
    const chosen = new Set();
    let short = 0;       // places the game fills with made-up players where the team has too few (docs/custom_teams.md, "Partial")
    for (const pos of GD.positions) {
      const at = byOvr.filter(p => p.pos === pos), need = GD.made_up_counts[pos] || 0;
      at.slice(0, need).forEach(p => chosen.add(p));
      short += Math.max(0, need - at.length);
    }
    for (const p of byOvr) { if (chosen.size + short >= ROSTER) break; chosen.add(p); }
    return byOvr.filter(p => chosen.has(p));
  }

  function toPlayer(p, scale, ref, id, spread = SPREAD) {
    const q = newPlayer(p.pos, id);
    q.first_name = p.o["First Name"] || ""; q.last_name = p.o["Last Name"] || "";
    q.number = clamp(toInt(p.o["Jersey Number"], 0), 0, 99);
    q.age = clamp(toInt(p.o["Age"], 22), 14, 60);
    q.height_in = clamp(toInt(p.o["Height"], q.height_in), 48, 96);
    q.weight_lb = clamp(toInt(p.o["Weight"], q.weight_lb), 100, 450);
    q.attributes = attrs(p, scale, ref, spread);
    q.appearance.body_type = ["OT", "IOL", "DT"].includes(p.pos) ? "heavy" : (["WR", "CB", "K", "P"].includes(p.pos) ? "lean" : "standard");
    return q;
  }

  // "Arizona Cardinals" -> ["Arizona", "Cardinals"]; "NY Giants" -> ["New York", "Giants"].
  function splitName(team) {
    const words = team.trim().split(/\s+/);
    const nick = words.pop() || "";
    let city = words.join(" ");
    if (city === "NY") city = "New York";
    if (city === "LA") city = "Los Angeles";
    return [city, nick];
  }

  // The dialog: the file's teams, the scale, the roster size; IMPORT replaces this roster with the team's players.
  function open(text) {
    const all = read(text);
    if (!all) { toast("That isn't a Madden ratings CSV (it needs Team, Position ID and OVERALL columns)."); return false; }
    const ref = reference(all);
    const teams = {};
    for (const p of all) (teams[p.o.Team] ||= []).push(p);
    const names = Object.keys(teams).sort();
    const want = (S.team.city + " " + S.team.nickname).trim().toLowerCase();
    const sel = h("select", { "aria-label": "Team" }, names.map(n => h("option", { value: n }, `${n} (${teams[n].length})`)));
    const guess = names.find(n => n.toLowerCase() === want) || names.find(n => want && n.toLowerCase().endsWith(S.team.nickname.toLowerCase()));
    if (guess) sel.value = guess;
    const scale = h("select", { "aria-label": "Ratings" },
      h("option", { value: "game" }, "Scaled to the game (recommended)"), h("option", { value: "madden" }, "Madden's numbers as they are"));
    const spreadSel = h("select", { "aria-label": "Spread" }, SPREADS.map(k => h("option", { value: String(k) },
      k === 1 ? "1: ratings' own gaps (teams close together)" : k === 2 ? "2: Madden's gaps between teams" : "3: wider gaps (recommended)")));
    spreadSel.value = String(SPREAD);
    const limit = h("select", { "aria-label": "Players" },
      h("option", { value: "53" }, `Best ${ROSTER} (a full roster at every position first)`), h("option", { value: "all" }, "Everyone in the file"));
    const names2 = h("input", { type: "checkbox" }); names2.checked = !S.team.nickname;
    const info = h("p", { class: "note" });
    const showInfo = () => {
      const list = teams[sel.value] || [];
      const skipped = list.filter(p => !p.pos).length;
      info.textContent = `${list.length} players${skipped ? `, ${skipped} long snapper${skipped > 1 ? "s" : ""} left out (no such position in the game)` : ""}. ` +
        (scale.value === "game" ? "Scaled: each rating is the game's average starter at his position plus how far he is from Madden's average starter there, times the spread. The game's balance holds; a bigger spread pulls good and bad players, and so teams, further apart." :
          "As they are: Madden's numbers, kept to 40-99. Madden rates on its own scale, so teams can play faster or stronger than the game's own.");
    };
    sel.onchange = showInfo; scale.onchange = () => { spreadSel.disabled = scale.value === "madden"; showInfo(); }; showInfo();
    const dlg = h("dialog", { class: "dlg" },
      h("h2", {}, "IMPORT MADDEN RATINGS"),
      field("Team", sel), field("Ratings", scale), field("Spread", spreadSel), field("Players", limit),
      h("label", { class: "check" }, names2, h("span", {}, "Also take the team's city and nickname")),
      info,
      h("p", { class: "note" }, S.players.length ? `This replaces the ${S.players.length} players on the roster now. Portraits are made up by the game; you can set them afterwards.` : "Portraits are made up by the game; you can set them afterwards."),
      h("div", { class: "row" },
        h("button", { type: "button", class: "btn", onclick: () => { dlg.close(); dlg.remove(); } }, "CANCEL"),
        h("button", { type: "button", class: "btn primary", onclick: () => {
          const list = pick(teams[sel.value].filter(p => p.pos), limit.value);
          S.players = list.map((p, i) => toPlayer(p, scale.value, ref, i + 1, Number(spreadSel.value)));
          S.depth = {};
          if (names2.checked) { const [c, n] = splitName(sel.value); S.team.city = c; S.team.nickname = n; S.meta.abbrTouched = false; S.team.abbr = ""; }
          ui.sel = null;
          dlg.close(); dlg.remove();
          toast(`${S.players.length} players of the ${sel.value} imported (${scale.value === "game" ? "scaled to the game" : "Madden's numbers"})`);
          changed(true);
        } }, "IMPORT")));
    document.body.append(dlg);
    dlg.showModal();
    return true;
  }

  // The same import without the dialog (for scripts: examples/nfl/source/build_nfl.js): the team's players, made as IMPORT makes them.
  function importTeam(text, team, scale = "game", limit = "53", spread = SPREAD) {
    const all = read(text);
    if (!all) return null;
    const ref = reference(all);
    const list = pick(all.filter(p => p.o.Team === team && p.pos), limit);
    return list.map((p, i) => Object.assign(toPlayer(p, scale, ref, i + 1, spread), { _ovr: p.ovr }));
  }

  return { open, read, reference, attrs, isMadden, splitName, importTeam, SPREAD };
})();
