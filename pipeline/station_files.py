"""Station files from Wikipedia infoboxes: the platforms and tracks of every one-stop station that has none yet.

    python3 pipeline/station_files.py <pages.json>            what it would write, and what it can't read
    python3 pipeline/station_files.py <pages.json> --write    library/stations/<id>.json and library/sources.json

pages.json is {article title: wikitext}, as the MediaWiki API gives them (action=query, prop=revisions, 25 titles a
request). An article belongs to the station it names whose MTA coordinates its own come closest to. A station whose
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


def platforms(text, rails=""):
    """"2 side", "1 island", "2 island, stacked", ... in the template's words, or None."""
    t = re.sub(r"\b(one|two|three|four)\b", lambda m: str(WORDS[m[1].lower()]), text, flags=re.I).lower()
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
    for title, text in pages.items():
        box = text[text.find("{{Infobox"):] if "{{Infobox" in text else ""
        xy = coordinates(field_raw(box)) if box else None
        if xy:
            yield {"title": title, "lat": xy[0], "lon": xy[1], "platforms": field(box, "platforms"), "tracks": field(box, "tracks"),
                   "line": field(box, "line"), "depth": field(box, "depth")}


def field_raw(box):
    m = re.search(r"^\s*\|\s*coordinates\s*=(.*)$", box, re.M)
    return m[1] if m else ""


def main(path, write):
    arts = list(articles(json.load(open(path))))
    system = {s["id"]: s for s in json.load(open(os.path.join(template.HERE, "..", "web", "public", "data", "system.json")))["stations"]}
    index = json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"]
    drawn = {s for c in json.load(open(os.path.join(template.OPEN, "..", "complexes", "index.json")))["complexes"] for s in c["stops"]}
    src_path = os.path.join(library.ROOT, "sources.json")
    sources, bad, n = json.load(open(src_path)), [], 0
    for c in sorted(index, key=lambda c: -(c.get("riders_12mo") or 0)):
        if len(c["stops"]) != 1 or c["stops"][0] in drawn or c["stops"][0] not in system or template.hub_file(str(c["id"])):
            continue
        s, name = system[c["stops"][0]], re.sub(r"\s*\(.*$", "", c["name"])
        lid = hub.slug(f"{name} {''.join(c['routes'])}")
        ft = lambda a: math.hypot((a["lat"] - s["lat"]) * 364600, (a["lon"] - s["lon"]) * 276500)
        # where two lines' stations share a corner, the article that names this one's line
        line = set(re.findall(r"[a-z0-9]+", s["line"].lower())) - {"line", "av", "st"}
        alike = [a for a in arts if said(name) & said(a["title"])]
        if not alike:
            bad.append(f"{lid}: no article")
            continue
        a = min(alike, key=lambda a: ft(a) - NEAR * bool(line & set(re.findall(r"[a-z0-9]+", a["line"].lower()))))
        if ft(a) > NEAR:
            bad.append(f"{lid}: no article (nearest {a['title']}, {ft(a):.0f} ft)")
            continue
        p, t = platforms(a["platforms"], a["tracks"]), tracks(a["tracks"])
        if p not in template.FACT_KIND or not t:
            bad.append(f"{lid}: {a['title']}: platforms \"{a['platforms']}\", tracks \"{a['tracks']}\"")
            continue
        mrn = next(x["station_mrn"] for x in json.load(open(os.path.join(template.OPEN, "complexes", f"{c['id']}.json")))["stops"] if x["gtfs_stop_id"] == s["id"])
        says = f"Infobox: {a['platforms']}; tracks {a['tracks']}" + (f"; depth {a['depth']}" if a["depth"] else "")
        key = f"wp-{lid}"
        n += 1
        if not write:
            print(f"{lid}: {a['title']} ({ft(a):.0f} ft): {p}, {t} | {says}")
            continue
        sources.setdefault(key, {"title": f"{a['title']}, Wikipedia", "url": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(a["title"].replace(" ", "_"), safe="_,()–"), "kind": "secondary"})
        doc = {"complex": str(c["id"]), "name": name, "src_default": key,
               "stations": {str(mrn): {"routes": s["routes"], "platform": p, "tracks": t, **in_use(a["tracks"], t), "facts": [says]}}}
        with open(os.path.join(library.ROOT, "stations", f"{lid}.json"), "w") as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)
            f.write("\n")
    if write:  # one source a line, as the file is kept
        with open(src_path, "w") as f:
            f.write("{\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in sources.items()) + "\n}\n")
    print(f"{n} read; {len(bad)} by hand:", *bad, sep="\n")


if __name__ == "__main__":
    main(sys.argv[1], "--write" in sys.argv)
