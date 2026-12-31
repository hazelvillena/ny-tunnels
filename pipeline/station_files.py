"""Station files from Wikipedia infoboxes: the platforms and tracks of every station or complex that has none yet.

    python3 pipeline/station_files.py <pages.json>            what it would write, and what it can't read
    python3 pipeline/station_files.py <pages.json> --write    library/stations/<id>.json and library/sources.json
    python3 pipeline/station_files.py <pages.json> --fares    which stations pay at platform level, by their articles; --write to save

pages.json is {article title: wikitext}, as the MediaWiki API gives them (action=query, prop=revisions, 25 titles a
request). An infobox belongs to the station it is most like
in name and line, near the MTA's coordinates. A station whose
infobox can't be read into platforms and tracks is listed, never guessed: write its file by hand.
"""
import json, math, os, re, sys, urllib.parse
import hub, library, template

NEAR = 1000.0  # ft between the article's coordinates and the MTA's
WORDS = {"one": 1, "two": 2, "three": 3, "four": 4}
NTH = {w: str(i + 1) for i, w in enumerate("first second third fourth fifth sixth seventh eighth ninth tenth".split())}
PLAIN = {"station", "street", "st", "avenue", "av", "line", "staten", "island", "railway", "new", "york", "city", "subway", "s"}


def said(name):
    """The words that tell a station's name from another's: "Seventh Avenue station (IND lines)" is {7}."""
    words = re.findall(r"[a-z]+|\d+", re.sub(r"(\d)(st|nd|rd|th)\b", r"\1", re.sub(r"\(.*?\)", "", name).lower()))
    words = {NTH.get(w, w) for w in words}
    return words - PLAIN or words - {"station", "street", "st"}  # York St


def field(text, name):
    m = re.search(rf"^\s*\|\s*{name}\s*=[ \t]*(.*(?:\n(?!\s*\||\}}\}}).*)*)", text, re.M)
    t = re.sub(r"<ref[^>]*?/>|<ref.*?</ref>|<!--.*?-->", "", m[1], flags=re.S) if m else ""
    t = re.sub(r"<br\s*/?>", "; ", t)
    t = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", t)
    return re.sub(r"\s+", " ", re.sub(r"\{\{[^{}]*\}\}|'''?|<[^>]+>", "", t)).strip(" ;")


def coordinates(text):
    m = re.search(r"\{\{coord\|([^}]*)\}\}", text, re.I)
    p = [x.strip() for x in m[1].split("|")] if m else []
    if not p:
        return None
    if "N" in p and "W" in p:
        dms = lambda xs: sum(float(x) / 60 ** i for i, x in enumerate(xs))
        n, w = p.index("N"), p.index("W")
        return dms(p[:n]), -dms(p[n + 1:w])
    return float(p[0]), float(p[1])


def for_riders(text):
    """A platforms field without those riders can't use: "3 island platforms (1 disused)", "2 side platforms (unused)"."""
    out = []
    for part in re.split(r"[;,]\s*(?![^()]*\))", text):
        n, note = re.search(r"\d+", part), " ".join(re.findall(r"\(([^)]*)\)", part))
        run = re.search(r"(\d+) (on (?:upper|lower) level )?in (?:regular |passenger |revenue )?service", note)
        gone = re.findall(r"(\d+) (?:disused|abandoned|unused|demolished|closed)", note)
        left = int(run[1]) if run else int(n[0]) - sum(map(int, gone)) if n and gone else 0 if re.search(r"disused|abandoned|unused|demolished|closed|presently used for|airtrain", note) else None
        if left != 0:
            out.append(part if left is None else re.sub(r"\([^)]*\)", "", re.sub(r"\d+", str(left), part, count=1)) if n else part)
    return "; ".join(out)


def platforms(text, rails=""):
    """"2 side", "1 island", "2 island, stacked", ... in the template's words, or None."""
    t = re.sub(r"\b(one|two|three|four)\b", lambda m: str(WORDS[m[1].lower()]), text, flags=re.I).lower()
    t = for_riders(t)
    head = re.sub(r"\([^)]*\)", " ", t)
    n = {k: sum(int(x) for x in re.findall(rf"(\d+)\s+(?:[a-z-]+\s+)*?{k}\b", head)) for k in ("side", "island")}
    if not any(n.values()):
        return None
    parts = [f"{n[k]} {k}" for k in ("side", "island") if n[k]]
    if n == {"side": 1, "island": 1}:
        parts.reverse()
    return ", ".join(parts) + (", stacked" if re.search(r"each level|per level|on each|different level|separate level|stacked|split|upper level|lower level", t) or "each level" in rails else "")


def tracks(text):
    m = re.match(r"\D{0,3}(\d+)", text)
    return int(m[1]) if m and not re.search(r"\babove\b|\bbelow\b", text) else None  # (a track on a level of its own: not these platforms')


def in_use(text, tracks=0):
    """How many of the tracks trains stop or pass on, where the infobox counts others too: "4 (2 in regular service)"."""
    m = re.search(r"\((\d+) in (?:regular|passenger|revenue) service", text)
    out = re.search(r"\((\d+) not (?:in|for) (?:regular|passenger|revenue) service", text)
    return {"in_use": int(m[1])} if m else {"in_use": tracks - int(out[1])} if out else {}


def articles(pages):
    """Every infobox with platforms: an article on a transfer complex has one a station, placed where the article is."""
    for title, text in pages.items():
        boxes = ["{{Infobox" + b for b in text.split("{{Infobox")[1:]]
        xy = next(filter(None, (coordinates(field_raw(b)) for b in boxes)), None)
        for box in boxes:
            if field(box, "platforms"):
                yield {"title": title, "at": xy, "name": field(box, "name"), "platforms": field(box, "platforms"), "tracks": field(box, "tracks"),
                       "line": field(box, "line"), "depth": field(box, "depth")}


def field_raw(box):
    m = re.search(r"^\s*\|\s*coordinates\s*=(.*)$", box, re.M)
    return m[1] if m else ""


def alike(a, b):
    return len(a & b) / len(a | b) if a and b else 0


def match(stops, name, arts):
    """Each stop's infobox: the pairs most alike in name and line first, each box used once."""
    line = lambda t: {NTH.get(w, w) for w in re.findall(r"[a-z]+|\d+", re.sub(r"(\d)(st|nd|rd|th|av)\b", r"\1", t.lower()))} - PLAIN - {"irt", "bmt", "ind", "rd", "road", "blvd", "boulevard"}
    pairs = []
    for s in stops:
        for i, a in enumerate(arts):
            ft = math.hypot((a["at"][0] - s["lat"]) * 364600, (a["at"][1] - s["lon"]) * 276500) if a["at"] else 0 if said(name) == said(a["title"]) else NEAR + 1
            if ft <= NEAR and (said(s["name"]) | said(name)) & said(a["title"]):
                pairs.append((2 * alike(said(s["name"]), said(a["name"])) + alike(line(s["line"]), line(a["line"])) - ft / NEAR / 2, s["id"], i))
    got, used, title = {}, set(), arts[max(pairs)[2]]["title"] if pairs else None  # one article for the whole complex
    for _, s, i in sorted(pairs, reverse=True):
        if arts[i]["title"] == title and s not in got and i not in used:
            got[s] = arts[i]
            used.add(i)
    return got


AT_PLATFORM = re.compile(r"fare control\b[^.;]*\bat platform level|same-level fare control|platform-level fare control", re.I)


def pays_at_platform(text):
    """The sentence of an article that puts the turnstiles on the platforms' own level, or None: none where the article
    has a mezzanine too, or is unsure of itself (a page's words outrank a rule only where they are plain)."""
    text = re.sub(r"<ref[^>]*?/>|<ref.*?</ref>|<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", re.sub(r"\{\{[^{}]*\}\}|'''?", "", text))
    said = next((t.strip(" *|") for t in re.split(r"(?<=\.)\s+|\n", text) if AT_PLATFORM.search(t)), None)
    return said if said and not re.search(r"mezzanine", text, re.I) else None


def fares(path, write):
    """Marks the station files of one stop whose article says its fare control is at platform level."""
    pages, sources, n = json.load(open(path)), json.load(open(os.path.join(library.ROOT, "sources.json"))), 0
    for f in sorted(os.listdir(os.path.join(library.ROOT, "stations"))):
        p = os.path.join(library.ROOT, "stations", f)
        d = json.load(open(p))
        url = sources.get(d.get("src_default"), {}).get("url", "")
        text = pages.get(urllib.parse.unquote(url.split("/wiki/")[-1]).replace("_", " "))
        said = pays_at_platform(text) if text and len(d["stations"]) == 1 else None
        if not said:
            continue
        n += 1
        fact = next(iter(d["stations"].values()))
        print(f"{f[:-5]}: {said[:160]}")
        if write:
            fact["fare"], fact["facts"] = "platform level", [t for t in fact.get("facts", []) if not t.startswith("Fare control")] + ["Fare control: at platform level"]
            with open(p, "w") as out:
                json.dump(d, out, ensure_ascii=False, indent=1)
                out.write("\n")
    print(n, "pay at platform level")


def main(path, write):
    arts = list(articles(json.load(open(path))))
    system = {s["id"]: s for s in json.load(open(os.path.join(template.HERE, "..", "web", "public", "data", "system.json")))["stations"]}
    index = json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"]
    drawn = {s for c in json.load(open(os.path.join(template.OPEN, "..", "complexes", "index.json")))["complexes"] for s in c["stops"]}
    src_path = os.path.join(library.ROOT, "sources.json")
    sources, bad, n = json.load(open(src_path)), [], 0
    for c in sorted(index, key=lambda c: -(c.get("riders_12mo") or 0)):
        stops = [system[s] for s in c["stops"] if s in system]
        if not stops or set(c["stops"]) & drawn or template.hub_file(str(c["id"])):
            continue
        name = re.sub(r"\s*\(.*$", "", c["name"])
        lid = hub.slug(name if len(stops) > 1 else f"{name} {''.join(c['routes'])}")
        got, facts = match(stops, name, arts), {}
        mrn = {x["gtfs_stop_id"]: str(x["station_mrn"]) for x in json.load(open(os.path.join(template.OPEN, "complexes", f"{c['id']}.json")))["stops"]}
        for s in stops:
            a = got.get(s["id"])
            p, t = (platforms(a["platforms"], a["tracks"]), tracks(a["tracks"])) if a else (None, None)
            if p not in template.FACT_KIND or not t:
                bad.append(f"{lid}, {s['name']} ({s['line']}): " + (f"{a['title']}: platforms \"{a['platforms']}\", tracks \"{a['tracks']}\"" if a else "no article"))
                continue
            says = f"Infobox: {a['platforms']}; tracks {a['tracks']}" + (f"; depth {a['depth']}" if a["depth"] else "")
            facts[mrn[s["id"]]] = {"routes": s["routes"], "platform": p, "tracks": t, **in_use(a["tracks"], t), "facts": [says]}
            if not write:
                print(f"{lid}, {s['name']} ({s['line']}): {a['title']}, {a['line']}: {p}, {t} | {says}")
        if len(facts) < len(stops):
            continue
        n += 1
        if not write:
            continue
        key, title = f"wp-{lid}", got[stops[0]["id"]]["title"]
        sources.setdefault(key, {"title": f"{title}, Wikipedia", "url": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"), safe="_,()–"), "kind": "secondary"})
        with open(os.path.join(library.ROOT, "stations", f"{lid}.json"), "w") as f:
            json.dump({"complex": str(c["id"]), "name": name, "src_default": key, "stations": facts}, f, ensure_ascii=False, indent=1)
            f.write("\n")
    if write:  # one source a line, as the file is kept
        with open(src_path, "w") as f:
            f.write("{\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in sources.items()) + "\n}\n")
    print(f"{n} read; {len(bad)} by hand:", *bad, sep="\n")


if __name__ == "__main__":
    (fares if "--fares" in sys.argv else main)(sys.argv[1], "--write" in sys.argv)
