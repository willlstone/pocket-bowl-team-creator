// The game preview: the game's own 3D player and helmets, drawn by a web build of the game (preview/, exported from the
// "Team Preview Web" preset: game/scripts/tools/team_preview.gd). It loads only when asked (it is about 10 MB to fetch) and is
// sent the team as it is now whenever something changes: the set the HELMET and UNIFORMS tabs are on, and on ROSTER the
// player picked. It needs the page served over http(s) (GitHub Pages, or a local server): a browser will not run it from disk.
const GamePreview = (() => {
  const KEY = "pocketbowl.teamcreator.preview";
  let frame = null, ready = false, timer = null, box = null;

  function wanted() { try { return localStorage.getItem(KEY) === "on"; } catch { return false; } }
  function remember(on) { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode */ } }

  function mount() {
    box = document.getElementById("gamepreview");
    window.addEventListener("message", (e) => {
      if (!frame || e.source !== frame.contentWindow) return;
      let d = null;
      try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      if (d && d.type === "pocket-bowl-preview-ready") { ready = true; send(); }
      if (d && d.type === "pocket-bowl-preview-shown") { console.log("preview shows", d.set); }
    });
    paint();
    if (wanted()) open();
  }

  // The toggle sits in the preview card's foot (#gpToggle, always on screen); the box under the card holds the frame, or a line
  // saying what the preview is while it's off.
  function paint() {
    box.innerHTML = "";
    const slot = document.getElementById("gpToggle") || box;
    const local = location.protocol === "file:";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn small" + (frame ? " on" : "");
    btn.setAttribute("aria-pressed", String(!!frame));
    btn.innerHTML = frame ? '<span class="long">HIDE </span>3D' : '3D<span class="long"> VIEW</span>';
    btn.title = "The real 3D player and helmets, drawn by a web build of the game (about 10 MB, once)";
    btn.onclick = () => (frame ? close() : open());
    btn.disabled = local;
    if (slot !== box) slot.innerHTML = "";
    slot.append(btn);
    document.getElementById("side")?.classList.toggle("has3d", !!frame);
    if (local) {
      const p = document.createElement("p");
      p.className = "note";
      p.textContent = "The 3D game preview needs this page served over http: open it from GitHub Pages, or run `python -m http.server` in this folder and go to http://localhost:8000.";
      box.append(p);
      return;
    }
    if (frame) box.append(frame);
    else {
      const p = document.createElement("p");
      p.className = "note gpnote";
      p.textContent = "3D GAME PREVIEW shows the team as the game itself draws it: the real 3D player in the retro look and both sides of the helmet (about 10 MB to load, once).";
      box.append(p);
    }
  }

  function open() {
    if (location.protocol === "file:") return;
    frame = document.createElement("iframe");
    frame.className = "gpframe";
    frame.title = "Game preview";
    frame.src = "preview/index.html";
    frame.setAttribute("allow", "fullscreen");
    ready = false;
    remember(true);
    paint();
  }

  function close() {
    frame = null;
    ready = false;
    remember(false);
    paint();
  }

  // Sends the team a moment after the last change (typing in a field sends once, not per key).
  function schedule() {
    if (!frame) return;
    clearTimeout(timer);
    timer = setTimeout(send, 250);
  }

  function send() {
    if (!frame || !ready) return;
    const sets = S.useAlt ? ["home", "away", "alt"] : ["home", "away"];
    const set = (ui.tab === "helmet" || ui.tab === "uniforms") && sets.includes(ui.set) ? ui.set : "home";
    const player = ui.tab === "roster" ? S.players.findIndex(p => p.id === ui.sel) : -1;
    frame.contentWindow.postMessage(JSON.stringify({ type: "team", file: buildFile(), set, player }), "*");
  }

  return { mount, schedule, send, state: () => ({ ready, frame: !!frame }) };
})();
