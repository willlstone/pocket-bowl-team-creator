# Pocket Bowl Team Creator

A page for making a custom team and saving it as a `pocket-bowl-team` version 2 file
(the format is in `docs/custom_teams.md`), which the game imports on the CUSTOM TEAMS screen.

## Opening it

Double-click `tools/team_creator/index.html`, or open it in Chrome or Safari. It runs straight from disk: nothing is
downloaded, there's no server, and everything it needs is in this folder (`assets/` holds the game data and the portrait
parts). On the iPhone, copy the whole `team_creator` folder into the Files app and open `index.html` from there, or open
it on the desktop and send the finished file to the phone.

Your work is saved in the browser as you go (localStorage). OPEN / NEW (top right) > NEW TEAM starts over.

## The page

Six steps, in order: **TEAM > LOGO > HELMET > UNIFORMS > ROSTER > EXPORT**. The step bar is at the bottom of a phone held
upright (under the thumb) and across the top of a wider screen; each step ends with BACK and NEXT. Every step has its own
address (`#team`, `#logo`, `#helmet`, `#uniforms`, `#roster`, `#export`), so the browser's back button works and a link can
open a step. A tick on the bar means a step has what it needs (a nickname, a logo image), ROSTER shows how many players there
are, and EXPORT shows ! while the team can't be exported yet.

The **preview card** is always on screen: a strip pinned to the top of a phone (the arrow folds it down to the team's name), a
column beside the step on a wider screen. It shows the team's name and logo, both sides of the helmet and the front and back
of the player, in the set HELMET and UNIFORMS are on (the home set on the other steps). These are approximations drawn by the
page; 3D VIEW in the card swaps them for the game preview below.

**OPEN / NEW** (top right, on every step) opens a team file, opens a pasted team code or file text, or starts a new team.

The page is mobile first: one column on a phone, controls at least 44 px tall, 16 px inputs (so iOS doesn't zoom), and no
sideways scrolling except the roster table, which scrolls inside its box.

## The game preview

3D VIEW (in the preview card) shows the team as the game itself draws it: the real 3D
player in the retro sprite look, turning (swipe to turn him, tap to stop), and the helmet from both sides. It's a web build of
the game (`preview/`, from `game/scripts/tools/team_preview.gd`), so stripes, layers, Uniform Lab pieces, finishes, numbers and
the helmet logo or mark are exactly what you'll see on the phone. It follows the set you're on in HELMET and UNIFORMS, and the
player you picked in ROSTER. It loads only when you press 3D VIEW (about 13 MB to download, once), and it needs the page served
over http: from GitHub Pages, or `python -m http.server` in this folder. Opened straight from disk, the rest of the page works
but the preview doesn't.

`preview/` isn't in git: `publish.sh` builds it (see below).

## Steps

- **TEAM**: city, nickname, abbreviation (suggested from the city), PRO or COLLEGE, base defence (4-3 or 3-4), the home climate
  (AUTO, WARM, TEMPERATE or COLD: `team.stadium.climate`, how often home games rain or snow; AUTO writes no key), and the conference
  and division it plays in (AFC, East...): a new franchise's AUTO PLACE puts every team there in one tap.
  **COLLEGE** (X-3) adds the `college` block instead of the pro conference and division: the conference (one of the college
  league's four, or ANY), an optional division, prestige stars 1-5, the home state, and up to 6 rivals (a school's abbreviation,
  picked from the 75 schools as you type, or another custom team's) with the trophy each game is played for. On ROSTER a college
  team has a CLASS column (AUTO, FR, RS FR ... SR, RS SR; the player editor has it too), CLASS YEARS BY AGE (the game's own rule
  for the players on AUTO) and CLEAR CLASS YEARS, a limit of 85 players, and no contracts (DEV still counts). P4 adds REPLACES (optional: one of the
  game's 75 schools, by its fictional name and stars; in a College Dynasty, USE MY TEAMS puts the team in that school's place and
  it plays that school's rivalries too; TAKE X'S CONFERENCE AND STARS copies them) and RATINGS (optional OVR, OFF and DEF, 40-99:
  the players the game makes up for the team are aimed at them). A pro team's file is exactly as before. The format is in `docs/custom_teams.md` ("College teams").
- **LOGO**: upload any image. It is cut to the game's style: trimmed, background removed (flood fill from the corners,
  with a tolerance slider), fitted into a square, area-averaged down to 32 x 32, cut to 2-8 hard colours (edge blends of
  two colours are merged away unless you keep them) with fully clear or fully solid pixels, and given a 1-pixel ink edge
  (`#0a0a12`). Shown at game sizes, including the 16-cell cut small logos use. Tap a colour, then tap or drag on the big
  logo to touch up pixels. Below it, the logo from parts (shape, monogram, two colours) that the file always carries as a
  fallback.
- **HELMET**: per set (home, away, alt): shell, face mask, stripe, decal (logo / mark / number / none) and side, finishes,
  and the set's own helmet mark image (an alternate helmet can have a different decal; a set without one uses the home mark).
  "Mirror it on his left side" (on by default, as the game reads a set without it): the decal faces forward on both sides; off for a
  word or letters, which should read the same way round on both.
- **UNIFORMS**: home, away and alt sets, grouped by garment (JERSEY, NUMBERS, PANTS, SOCKS AND SHOES; the helmet's fields are
  on HELMET only), layers (up to 8), MAKE AWAY FROM HOME (the game's own road-set rule), COPY HOME TO ALT and USE AN ALT SET.
  CHEST WORD (P4, the game's `Uniform.chest_word`): a word across the chest above the number, with its colour and outline.
  The preview card shows the front and back; it approximates the 3D players, and Uniform Lab pieces are listed but only the
  game draws them.
- **ROSTER** (optional): an empty or partial roster is fine, because the game makes up the missing players. Add, duplicate
  and delete players and edit them: attributes (ARCHETYPE fills the position's average starter, with a quality shift),
  OVR, appearance, gear and a layered portrait. CSV import and export are for entering a lot of players at once.
  IMPORT MADDEN RATINGS reads a Madden ratings CSV (every team in one file), lets you pick a team, and brings its players in
  with their ratings scaled to the game (or as they are), ready to adjust. SPREAD (3 by default) sets how far apart good and
  bad players, and so teams, end up. The mapping and scaling are in `docs/custom_teams.md`.
  Each row also has the player's DEV trait (AUTO, NORMAL, STAR, SUPERSTAR) and his franchise contract, SALARY a year in $M and
  YRS left (blank = AUTO: a franchise gives him one). FILL WITH DEFAULTS sets every contract to what the game would pay him
  (`Contracts.value_at` by position, OVR and age, for the years he asks for) and every dev trait to NORMAL; SET EVERY DEV TRAIT
  and CLEAR CONTRACTS change them all; the payroll is shown against the cap. The game clamps contracts to its rules on import
  and says which players it changed (`docs/custom_teams.md`, "Dev traits and contracts"). Madden imports leave both on AUTO.
- **EXPORT**: says whether the team is ready (and what to fix if not), COPY TEAM CODE (the team as a team code, shown in a box
  too), and download, copy or share the file. Opening an existing team file (version 1 or 2) or pasting a file or a team code
  in is under OPEN / NEW at the top. A team pack (many teams in one file, `docs/custom_teams.md` "Team packs") opens to a list:
  pick the team to open.

COLOUR SWATCHES (on LOGO, HELMET and UNIFORMS) offers the logo's colours, the mark's, the team's, and colours picked from a
photo (+ PHOTO COLOURS). Tap a swatch, then tap any colour field to apply it; tap DONE in the bar at the top when you've finished.

## Getting the team onto the phone

- **Team code** (the easy way): EXPORT > COPY TEAM CODE puts the team on the clipboard as one line of text (`PB1-...`, about 5,000
  characters for a team with a 53-man roster, under 1,200 without one). Get it to the phone any way you like (Universal
  Clipboard, Messages, Notes), copy it there, and press CUSTOM TEAMS > IMPORT > PASTE TEAM CODE. If the browser won't write the
  clipboard, the code is in the box under the keys to copy by hand. The format is in `docs/custom_teams.md` ("Team codes");
  `teamcode.js` is this page's side of it and `game/scripts/data/team_code.gd` the game's.
- **AirDrop / Files**: DOWNLOAD .JSON (or SHARE / AIRDROP on the phone), then put the file in
  **Files > On My iPhone > Pocket Bowl > import**. Then on the title's CUSTOM TEAMS screen press IMPORT > IMPORT FOLDER.
  (The game makes the `import` folder the first time CUSTOM TEAMS opens. On a desktop, IMPORT > FILES opens a file picker.)
- **Paste the file**: COPY FILE, then PASTE TEAM CODE on the title's CUSTOM TEAMS screen reads it as a file. This works on the
  phone itself or with Universal Clipboard from a Mac.

## Examples

`examples/college/tws-herons.json` is a college team (partial roster, class years, two rivals) made with this page.

`examples/nfl/` has all 32 NFL teams, made with this page by `examples/nfl/source/build_nfl.js` (run in the page with
`nfl_teams.js` loaded):

- **Rosters**: from a Madden ratings export through IMPORT MADDEN RATINGS (scaled to the game, best 53).
- **Uniforms**: home and away sets in each team's colours, from memory and approximate (`nfl_teams.js`).
- **Logos**: the game's parts logo (a shape and letters in team colours) as a placeholder; four teams have a simple stand-in
  drawing. None is club artwork. Drop real logo images in `examples/nfl/source/logos/<ABBR>.png` (e.g. `KC.png`) and run the
  build again: each goes through the logo transform. Or upload them team by team on the LOGO step.
- **Portraits**: 85 stars have a portrait set to a broad likeness from memory (`NFL_FACES` in `nfl_teams.js`); everyone else's
  face is made up by the game.

`examples/college/real/` (if it is there) is the owner's private pack of college teams, one standing in for each of the game's
75 schools, with its own README for building and importing it.

They're test data and aren't on the public site (`publish.sh` leaves `examples/` out).

## Putting it on GitHub Pages

`publish.sh` exports the preview and force-pushes this folder, with the build, as a single commit to a Pages branch:

    tools/team_creator/publish.sh                       # build only, to try locally
    tools/team_creator/publish.sh origin                # to this repo's gh-pages branch
    tools/team_creator/publish.sh <url-of-a-site-repo>  # to another repo's gh-pages branch

Then set the repo's Settings > Pages to deploy from `gh-pages`, `/ (root)`. GitHub Pages from a private repo needs a paid plan,
and the site is public either way. The preview build contains the game's data and scripts (its `index.pck`), so anyone with the
link could download them.

## For the developer

- `build_assets.py` rebuilds `assets/game_data.js` (regions, fills, Lab pieces, archetypes, OVR weights, option lists,
  skin tones, made-up roster counts, the pixel font, the portrait manifest) and `assets/portraits.js` (every portrait
  layer packed into one PNG atlas as a data: URL, because a canvas can't read pixels from an image loaded off disk).
  Run `python tools/team_creator/build_assets.py` after the game's data changes.
- `check_team.py team.json` checks a team file against `docs/custom_teams.md` (kind, version, ranges, option names, and that
  the images are 32 x 32 RGBA PNGs with at most 8 opaque colours and only 0 / 255 alpha), and a college team's block, class
  years and 85-player limit (the lists are read from the game's `custom_teams.gd`).
- In the page's console, `TC` holds the state and the main functions (`TC.buildFile()`, `TC.openTeam(text)`...).
