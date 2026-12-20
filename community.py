"""Pocket Bowl community teams: checks a submitted team, and adds an approved one to the gallery (or takes one out).

Runs in GitHub Actions on the public Team Creator repo (.github/workflows); standard library only.

    community.py check   --event EVENT.json --out COMMENT.md
    community.py publish --event EVENT.json --checked COMMENTS.txt --teams teams
    community.py remove  --event EVENT.json --teams teams

EVENT.json is the issue event GitHub gives the job. A submission is data from a stranger: nothing in it is ever run, put in a
shell, or written to the page as HTML. The team is REBUILT from the parts the game knows (clean), so nothing rides
along in a code: every word the game would show is in the check's comment, and what is published is the rebuilt team, not the text that was sent.

publish only takes a team the check has already listed: the check's comment carries a fingerprint of the rebuilt team and its
maker's name, and a submission edited after the check no longer matches.

The team code's format is tools/team_creator/teamcode.js and the game's team_code.gd (TeamCode), version 1.
"""
from __future__ import annotations

import argparse
import base64
import datetime
import hashlib
import json
import re
import sys
import unicodedata
import zlib
from pathlib import Path

SITE = "https://willlstone.github.io/pocket-bowl-team-creator/"
MARK = "<!-- pocket-bowl-check -->"
MAX_CODE = 30_000            # characters of a code (a college team with 85 players and three pictures is about 10,000)
MAX_JSON = 600_000           # bytes it may unpack to: more is refused before it is unpacked
MAX_NAME = 32
MAX_PLAYERS = 85
ATTRS = 17
PIX = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
B64 = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
POSITIONS = {"QB", "RB", "WR", "TE", "OT", "IOL", "DE", "DT", "OLB", "MLB", "CB", "S", "K", "P"}
UNIFORM_KEYS = {"jersey", "trim", "pants", "helmet", "socks", "number", "number_outline", "facemask", "shoes", "helmet_stripe_color",
                "pants_stripe_color", "sleeve_stripe_color", "helmet_stripe", "pants_stripe", "sleeve_stripe", "number_font",
                "helmet_finish", "facemask_finish", "jersey_finish", "pants_finish", "number_finish", "helmet_decal",
                "helmet_decal_side", "helmet_mark_mirror", "chest_word", "chest_word_color", "chest_word_outline"}
LOOK_KEYS = {"skin_tone", "body_type", "face", "hair", "hair_color"}
PORTRAIT_KEYS = {"brow_color", "ears", "expr", "eyewear", "face_extra", "facial_hair", "gear_color", "grill",
                 "hair", "hair_color", "head_shape", "headwear", "jersey", "neck", "nose", "skin"}
GEAR_KEYS = {"face_mask", "gloves", "shoes", "sleeves", "sock_height", "tape", "towel", "visor", "wristbands"}
ATTR_KEYS = {"SPD", "ACC", "AGI", "STR", "STA", "AWR", "THP", "THA", "CTH", "CAR", "BTK", "BLK", "TAK", "COV", "BSH", "KPW", "KAC"}
LAYER_KEYS = {"region", "fill", "side", "size"}

# Names that make the check say "look twice". Not a refusal: plenty of these are ordinary words, and a person decides.
REAL = """49ers Bears Bengals Bills Broncos Browns Buccaneers Cardinals Chargers Chiefs Colts Commanders Redskins Cowboys Dolphins Eagles
Falcons Giants Jaguars Jets Lions Packers Panthers Patriots Raiders Rams Ravens Saints Seahawks Steelers Texans Titans Vikings
Buckeyes Wolverines Sooners Longhorns Gators Seminoles Volunteers Hoosiers Hawkeyes Cornhuskers Badgers Spartans Boilermakers
Razorbacks Gamecocks Aggies Jayhawks Cyclones Mountaineers Hokies Cavaliers Nittany Trojans Bruins Huskies Ducks Beavers Utes
Crimson Tide Bulldogs Tigers Rebels Commodores Wildcats Tar Heels Blue Devils Wolfpack Fighting Irish Hurricanes
NFL NCAA NFLPA ESPN Madden Nike Adidas Super Bowl Alabama Auburn Clemson Michigan Ohio State Notre Dame USC LSU""".split()
REAL_PHRASES = ["crimson tide", "tar heels", "blue devils", "fighting irish", "super bowl", "ohio state", "notre dame"]
_IN_PHRASES = {w for p in REAL_PHRASES for w in p.split()}
REAL_WORDS = {w.lower() for w in REAL} - _IN_PHRASES


class Bad(Exception):
    """Why a submission can't be taken, as a sentence its sender can act on."""


# ---------------------------------------------------------------- team codes

def decode(text: str) -> dict:
    """The team file in a team code found anywhere in `text`."""
    m = re.search(r"\bPB\s*(\d+)\s*-", text or "", re.I)
    if not m:
        raise Bad("There is no team code here. A team code starts with PB1-. Press COPY TEAM CODE in the Team Creator and paste it.")
    if int(m.group(1)) != 1:
        raise Bad("This code is from another version of Pocket Bowl (only PB1- codes can be shared).")
    body = []
    for ch in text[m.end():]:
        if ch in B64:
            body.append(ch)
            if len(body) > MAX_CODE:
                raise Bad("The code is too long to be a team.")
        elif ch.isspace() or ch in "=\u200b\u200c\u200d\u2060\ufeff":
            continue
        else:
            break
    s = "".join(body)
    if len(s) < 10:
        raise Bad("The code is cut off. Copy the whole code again.")
    head = _b64(s[:10])
    n = int.from_bytes(head[:3], "big")
    want = -(-(7 + n) * 4 // 3)
    if len(s) < want:
        raise Bad("The code is cut off. Copy the whole code again.")
    raw = _b64(s[:want])
    data = raw[7:7 + n]
    if len(data) != n or zlib.crc32(data) != int.from_bytes(raw[3:7], "big"):
        raise Bad("The code is damaged (some of its characters were changed). Copy it again.")
    try:
        d = zlib.decompressobj()
        out = d.decompress(data, MAX_JSON)
        if d.unconsumed_tail or not d.eof:
            raise Bad("The team is too big.")
        file = json.loads(out.decode("utf-8"))
    except (zlib.error, ValueError, RecursionError):
        raise Bad("The code is damaged (it doesn't unpack to a team). Copy it again.") from None
    if not isinstance(file, dict):
        raise Bad("The code doesn't hold a team.")
    return file


def _b64(s: str) -> bytes:
    if len(s) % 4 == 1:
        s = s[:-1]
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def encode(file: dict) -> str:
    data = zlib.compress(json.dumps(file, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), 9)
    head = len(data).to_bytes(3, "big") + zlib.crc32(data).to_bytes(4, "big")
    return "PB1-" + base64.urlsafe_b64encode(head + data).decode("ascii").rstrip("=")


# ---------------------------------------------------------------- the team rebuilt from what the game knows

def text_of(v, most: int, what: str) -> str:
    """One line of plain text: no control, direction or invisible characters."""
    if v is None:
        return ""
    if not isinstance(v, (str, int)) or isinstance(v, bool):
        raise Bad(f"The {what} isn't text.")
    s = "".join(" " if c.isspace() else c for c in unicodedata.normalize("NFC", str(v)) if c.isspace() or unicodedata.category(c)[0] != "C")
    s = re.sub(r" +", " ", s).strip()
    if len(s) > most:
        raise Bad(f"The {what} is too long ({len(s)} characters, {most} at most).")
    return s


def num(v, low: int, high: int, default: int) -> int:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
        return default
    return int(max(low, min(high, v)))


def word(v) -> bool:
    """An option's name or a colour, as the game writes them."""
    return isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9_#.\-]{0,40}", v) is not None


def options(d, keys: set) -> dict:
    """The options in `d` under `keys` (names, colours, numbers, on/off, short lists of names): anything else is left out."""
    out = {}
    if isinstance(d, dict):
        for k, v in list(d.items())[:60]:
            if k not in keys:
                continue
            if isinstance(v, bool) or (isinstance(v, int) and abs(v) < 100_000) or word(v):
                out[k] = v
            elif isinstance(v, list) and len(v) <= 8 and all(word(x) for x in v):
                out[k] = v
    return out


def uniform(d) -> dict:
    if not isinstance(d, dict):
        raise Bad("A uniform is missing.")
    out = options(d, UNIFORM_KEYS - {"chest_word"})
    w = re.sub(r"[^A-Z0-9 &.\-]", "", text_of(d.get("chest_word"), 40, "chest word").upper())[:12].strip()
    if w:
        out["chest_word"] = w
    layers = []
    for l in d.get("layers", [])[:8] if isinstance(d.get("layers"), list) else []:
        if isinstance(l, dict):
            one = options(l, LAYER_KEYS)
            one["colors"] = [c for c in l.get("colors", []) if word(c)][:3] if isinstance(l.get("colors"), list) else []
            layers.append(one)
    if layers:
        out["layers"] = layers
    return out


def picture(v, what: str) -> dict:
    if not isinstance(v, dict):
        raise Bad(f"The {what} picture isn't in the Team Creator's format: open the team there, then COPY TEAM CODE again.")
    w, h, pal, px = v.get("w"), v.get("h"), v.get("pal"), v.get("px")
    ok = (isinstance(w, int) and isinstance(h, int) and w == 32 and h == 32 and isinstance(px, str) and len(px) == w * h
          and isinstance(pal, list) and len(pal) <= len(PIX) and all(isinstance(c, str) and re.fullmatch(r"[0-9a-fA-F]{6}", c) for c in pal))
    if not ok or any(c != "." and (c not in PIX or PIX.index(c) >= len(pal)) for c in px):
        raise Bad(f"The {what} picture is damaged or isn't 32 x 32: open the team in the Team Creator, then COPY TEAM CODE again.")
    return {"w": w, "h": h, "pal": [c.lower() for c in pal], "px": px}


def player(p, i: int) -> dict:
    if not isinstance(p, dict) or p.get("position") not in POSITIONS:
        raise Bad(f"Player {i + 1} has no position the game knows.")
    out = {"id": num(p.get("id"), 1, 99_999, i + 1), "first_name": text_of(p.get("first_name"), MAX_NAME, "player's first name"),
           "last_name": text_of(p.get("last_name"), MAX_NAME, "player's last name"), "number": num(p.get("number"), 0, 99, 0),
           "position": p["position"], "age": num(p.get("age"), 16, 60, 24), "height_in": num(p.get("height_in"), 48, 96, 74),
           "weight_lb": num(p.get("weight_lb"), 100, 500, 220)}
    a = p.get("a")
    if isinstance(a, list) and len(a) == ATTRS:
        out["a"] = [num(x, 0, 99, 50) for x in a]
    elif isinstance(p.get("attributes"), dict):
        out["attributes"] = options(p["attributes"], ATTR_KEYS)
    looks = options(p.get("appearance"), LOOK_KEYS)
    if isinstance(p.get("appearance"), dict) and isinstance(p["appearance"].get("portrait"), dict):
        looks["portrait"] = options(p["appearance"]["portrait"], PORTRAIT_KEYS)
    out["appearance"] = looks
    for k in ("g", "gear"):
        if isinstance(p.get(k), dict):
            out[k] = options(p[k], GEAR_KEYS)
    if isinstance(p.get("contract"), dict):
        out["contract"] = options(p["contract"], {"salary", "years"})
    for k in ("dev", "class_year", "redshirt"):
        if k in p:
            out.update(options({k: p[k]}, {k}) if k != "class_year" else {k: text_of(p[k], 8, "class year")})
    return out


def clean(file: dict) -> dict:
    """The team file rebuilt from the parts the game knows. Raises Bad when there is no team in it."""
    if file.get("kind") != "pocket-bowl-team" or not isinstance(file.get("team"), dict):
        raise Bad("The code isn't one team. (Team packs can't be shared: send one team at a time.)")
    t = file["team"]
    team = {"city": text_of(t.get("city"), MAX_NAME, "city"), "nickname": text_of(t.get("nickname"), MAX_NAME, "nickname"),
            "abbr": text_of(t.get("abbr"), 8, "abbreviation").upper(), "base_front": t.get("base_front") if t.get("base_front") in ("4-3", "3-4") else "4-3"}
    if not team["nickname"]:
        raise Bad("The team has no nickname.")
    if not re.fullmatch(r"[A-Z]{2,4}", team["abbr"]):
        raise Bad("The abbreviation must be 2 to 4 letters.")
    lg = t.get("logo") if isinstance(t.get("logo"), dict) else {}
    team["logo"] = options(lg, {"shape", "main", "trim"})
    team["logo"]["mono"] = text_of(lg.get("mono"), 2, "logo letters")
    team["uniform"] = uniform(t.get("uniform"))
    sets = t.get("uniforms") if isinstance(t.get("uniforms"), dict) else {}
    team["uniforms"] = {k: uniform(sets[k]) for k in ("away", "alt") if isinstance(sets.get(k), dict)}
    if isinstance(t.get("league_place"), dict):
        team["league_place"] = {k: text_of(t["league_place"].get(k), MAX_NAME, k) for k in ("conference", "division")}
    if isinstance(t.get("stadium"), dict) and t["stadium"].get("climate") in ("warm", "temperate", "cold"):
        team["stadium"] = {"climate": t["stadium"]["climate"]}
    c = t.get("college")
    if isinstance(c, dict):
        col = {"prestige": num(c.get("prestige"), 1, 5, 3)}
        for k, most in (("conference", MAX_NAME), ("division", MAX_NAME), ("state", 2), ("replaces", 4)):
            if c.get(k):
                col[k] = text_of(c[k], most, f"college {k}")
        if isinstance(c.get("ratings"), dict):
            col["ratings"] = {k: num(v, 40, 99, 70) for k, v in options(c["ratings"], {"ovr", "off", "def"}).items()}
        rivals = [r for r in c.get("rivals", []) if isinstance(r, dict)][:6] if isinstance(c.get("rivals"), list) else []
        if rivals:
            col["rivals"] = []
            for r in rivals:
                one = {"abbr": text_of(r.get("abbr"), 4, "rival").upper()}
                if r.get("trophy"):
                    one["trophy"] = text_of(r["trophy"], 40, "trophy")
                col["rivals"].append(one)
        team["college"] = col
    roster = t.get("roster", {}).get("players") if isinstance(t.get("roster"), dict) else None
    if isinstance(roster, list) and roster:
        if len(roster) > MAX_PLAYERS:
            raise Bad(f"The team has {len(roster)} players ({MAX_PLAYERS} at most).")
        team["roster"] = {"players": [player(p, i) for i, p in enumerate(roster)]}
    depth = t.get("depth") if isinstance(t.get("depth"), dict) else {}
    team["depth"] = {k: [i for i in v if isinstance(i, int) and not isinstance(i, bool)][:20] for k, v in list(depth.items())[:60]
                     if word(k) and isinstance(v, list)} if "roster" in team else {}
    out = {"kind": "pocket-bowl-team", "version": 2, "made_with": "Pocket Bowl Team Creator 1", "team": team}
    im = file.get("images")
    if isinstance(im, dict):
        pics = {k: picture(im[k], "logo" if k == "logo" else "helmet mark") for k in ("logo", "mark") if k in im}
        marks = im.get("marks") if isinstance(im.get("marks"), dict) else {}
        marks = {k: picture(marks[k], f"{k} helmet mark") for k in ("home", "away", "alt") if k in marks}
        if marks:
            pics["marks"] = marks
        if pics:
            out["images"] = pics
    return out


# ---------------------------------------------------------------- a submission

def section(body: str, title: str) -> str:
    """What the issue form put under a heading."""
    m = re.search(r"^### " + re.escape(title) + r"\s*\n(.*?)(?=^### |\Z)", body.replace("\r\n", "\n"), re.S | re.M)
    s = m.group(1).strip() if m else ""
    return "" if s == "_No response_" else s


def submission(event: dict) -> dict:
    issue = event["issue"]
    body = issue.get("body") or ""
    file = clean(decode(section(body, "Team code") or body))
    by = text_of(section(body, "Your name in the gallery").split("\n")[0], 24, "name in the gallery")
    code = encode(file)
    return {"id": int(issue["number"]), "file": file, "by": by, "code": code,
            "print": hashlib.sha256((code + "\n" + by).encode("utf-8")).hexdigest()[:20]}


def words_of(s: dict) -> list:
    """Every piece of free text in the team but the players' names, as (what, text)."""
    t = s["file"]["team"]
    out = [("City", t["city"]), ("Nickname", t["nickname"]), ("Abbreviation", t["abbr"]), ("Logo letters", t["logo"]["mono"]), ("Maker", s["by"])]
    for name, u in [("home", t["uniform"])] + list(t["uniforms"].items()):
        out.append((f"Chest word ({name})", u.get("chest_word", "")))
    out += [(k.capitalize(), v) for k, v in t.get("league_place", {}).items()]
    c = t.get("college", {})
    out += [(f"College {k}", c.get(k, "")) for k in ("conference", "division", "state")]
    for r in c.get("rivals", []):
        out.append(("Rival", " ".join(filter(None, [r["abbr"], r.get("trophy", "")]))))
    return [(a, b) for a, b in out if b]


def look_twice(words: list) -> list:
    hits = []
    for what, text in words:
        low = text.lower()
        found = [p for p in REAL_PHRASES if p in low] + [w for w in re.findall(r"[a-z0-9]+", low) if w in REAL_WORDS]
        hits += [(what, f) for f in found]
    return hits


def code_text(s: str) -> str:
    """As inline code in a comment: no mention, link or picture in it works."""
    return "`" + (s.replace("`", "'") or " ") + "`"


def comment(event: dict) -> str:
    """The check's comment: what is in the team, for its sender and for the person who approves it."""
    try:
        s = submission(event)
    except Bad as e:
        return f"{MARK}\n**This team can't be added yet.** {e}\n\nEdit the post above to fix it, and it's checked again.\n"
    t = s["file"]["team"]
    players = t.get("roster", {}).get("players", [])
    out = [MARK, f"**Checked: the code works.** It's a {'college' if 'college' in t else 'pro'} team. It goes in the gallery once a person has looked at it.", "",
           f"[See the team]({SITE}community.html#review={s['id']})", "", "Every word in it:", ""]
    out += [f"- {a}: {code_text(b)}" for a, b in words_of(s)]
    hits = look_twice(words_of(s))
    if hits:
        out += ["", "**Look twice:** " + ", ".join(f"{code_text(f)} ({w.lower()})" for w, f in hits) + " may be a real team, league or brand. Real ones can't be shared."]
    if players:
        out += ["", f"**{len(players)} players.** Check that none is a real person:", "", "<details><summary>Names</summary>", "", "```"]
        out += [f"{p['number']:>2} {p['position']:<3} {p['first_name']} {p['last_name']}".replace("`", "'") for p in players]
        out += ["```", "", "</details>"]
    else:
        out += ["", "No players: the game makes up the roster."]
    out += ["", "For the owner: the label `approved` adds it, closing the post turns it down, the label `removed` takes it out again.", f"<!-- print:{s['print']} -->", ""]
    return "\n".join(out)


def read_index(teams: Path) -> dict:
    p = teams / "index.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"version": 1, "teams": []}


def write_index(teams: Path, index: dict) -> None:
    rows = ",\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in sorted(index["teams"], key=lambda e: -e["id"]))
    (teams / "index.json").write_text('{"version":1,"teams":[\n' + rows + ("\n" if rows else "") + "]}\n", encoding="utf-8", newline="\n")


def publish(event: dict, checked: str, teams: Path, today: str) -> str:
    """Adds the team (or puts it again in place of itself). Returns its name."""
    s = submission(event)
    prints = re.findall(r"<!-- print:([0-9a-f]{20}) -->", checked)
    if not prints or prints[-1] != s["print"]:
        raise Bad("The team was changed after it was checked. Wait for the new check, look at it again, then take the label off and put it back.")
    t = s["file"]["team"]
    look = json.loads(json.dumps(s["file"]))
    look["team"].pop("roster", None)
    look["team"].pop("depth", None)
    entry = {"id": s["id"], "city": t["city"], "nickname": t["nickname"], "abbr": t["abbr"], "mode": "college" if "college" in t else "pro",
             "by": s["by"], "players": len(t.get("roster", {}).get("players", [])), "added": today, "look": look}
    teams.mkdir(parents=True, exist_ok=True)
    index = read_index(teams)
    index["teams"] = [e for e in index["teams"] if e["id"] != s["id"]] + [entry]
    (teams / f"{s['id']}.txt").write_text(s["code"] + "\n", encoding="ascii", newline="\n")
    write_index(teams, index)
    return f"{t['city']} {t['nickname']}".strip()


def remove(number: int, teams: Path) -> bool:
    index = read_index(teams)
    left = [e for e in index["teams"] if e["id"] != number]
    had = len(left) != len(index["teams"])
    (teams / f"{number}.txt").unlink(missing_ok=True)
    if had:
        index["teams"] = left
        write_index(teams, index)
    return had


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["check", "publish", "remove"])
    ap.add_argument("--event", required=True, type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--checked", type=Path)
    ap.add_argument("--teams", type=Path, default=Path("teams"))
    a = ap.parse_args()
    event = json.loads(a.event.read_text(encoding="utf-8"))
    if a.what == "check":
        a.out.write_text(comment(event), encoding="utf-8")
    elif a.what == "publish":
        try:
            publish(event, a.checked.read_text(encoding="utf-8"), a.teams, datetime.datetime.now(datetime.timezone.utc).date().isoformat())
        except Bad as e:
            if a.out:
                a.out.write_text(f"**Not added.** {e}\n", encoding="utf-8")
            print(e)
            return 3
    else:
        remove(int(event["issue"]["number"]), a.teams)
    return 0


if __name__ == "__main__":
    sys.exit(main())
