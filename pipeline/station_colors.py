"""Each stop's real colours, in the words of its Wikipedia article: tile band, name tablet, columns, canopy, windscreen.

    python3 pipeline/station_colors.py <pages.json>      writes library/colors.json (pages.json: see station_files.py)

An article on several lines speaks for a stop only in the sections headed with its line. What an article doesn't say is
left out: build_complex.py then follows pipeline/rules.py. The shade each word is drawn in is library/paints.json."""
import json, math, os, re, sys, urllib.parse
import library
import station_files as sf

PAINTS = library.PAINTS
WORD = "(?:" + "|".join(sorted({*PAINTS["paint"], *PAINTS["tone"], "coloured", "colored"}, key=len, reverse=True)) + ")"
HUE = rf"({WORD}(?:[ -]+{WORD})*)(?:[ -]colou?red)?"
BAND = r"(?:mosaic |tile |tiled |mosaic tile )*(?:trim ?-?lines?|tile bands?|bands?)"
SAYS = {
    "trim": [rf"{HUE} {BAND}\b", r"trim ?lines? (?:is|are|of|in|consists? of) (?:an? |mostly )*" + HUE],
    "border": [rf"{BAND} (?:with|on|and|bordered by|bordered in)[^.,]{{0,24}}? {HUE}[ -]*borders?\b", rf"{BAND} (?:is |are )?bordered (?:in|by) (?:an? )?{HUE}"],
    "letters": [rf"{HUE} (?:sans[- ]?serif |serif |gothic |block )*letter(?:s|ing)\b", rf"in {HUE} (?:sans[- ]?serif|serif) (?:font|letter)"],
    "tablet": [rf"(?:letter(?:s|ing)|font)[^.]{{0,40}}? on (?:an? )?{HUE} (?:mosaic |tile )*background"],
    "columns": [rf"{HUE}(?: \([^)]*\))?,? (?:[a-z]+[- ]iron |i-beam |i-beams |steel |round |square |tiled |platform |circular )*(?:columns|pillars|i-beams)\b",
                rf"(?:columns|pillars|i-beams)\b[^.;]{{0,70}}?\b(?:painted|colou?red|(?:are|is)(?: in)?) (?:in )?(?:an? )?{HUE}"],
    "windscreen": [rf"{HUE} (?:[a-z]+ )?(?:windscreens?|wind screens?)\b"],
    "canopy": [rf"{HUE} (?:[a-z]+ )?canop(?:y|ies)\b"],
    "frame": [rf"canop(?:y|ies)\b[^.;]{{0,40}}? {HUE} (?:[a-z]+ )*(?:frames?|support)"],
}
ABOUT = {"trim": ("border",), "letters": ("tablet",)}
PAST = re.compile(r"\b(?:originally|previously|formerly|former|used to|until|were covered|was removed|replaced)\b")


def clean(text):
    text = re.sub(r"<ref[^>]*?/>|<ref.*?</ref>|<!--.*?-->|\[\[(?:File|Image):.*?\]\]\n", "", text, flags=re.S)
    text = re.sub(r"\{\{[^{}]*\}\}", "", text)
    return re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)


def sections(text):
    """[(headings above it, body)]"""
    out, path = [], []
    for part in re.split(r"\n(?==)", text):
        m = re.match(r"(=+)\s*(.*?)\s*=+\s*\n", part + "\n")
        if m:
            path = [p for p in path if p[0] < len(m[1])] + [(len(m[1]), m[2])]
        out.append((" / ".join(p[1] for p in path), part))
    return out


def colours(text):
    out = {}
    for sentence in re.split(r"(?<=[.])\s+|\n", text):
        s = re.sub(r"\((?:previously|formerly|originally)[^)]*\)\s*", "", sentence).lower().replace("–", "-")
        if PAST.search(s):
            continue
        for k, ways in SAYS.items():
            if k in out:
                continue
            m = next((m for w in ways if (m := re.search(w, s))), None)
            if m and library.shade(m[1]) and not (k in ("columns", "trim") and m[1].strip() == "black"):  # "columns ... black name plates"
                out[k] = re.sub(r"\s+", " ", m[1]).strip(" -")
    if "letters" in out and out["letters"] == out.get("tablet"):  # two sentences about two signs: no name is written in its own ground's colour
        del out["letters"]
    return out


def main(path):
    pages, web = json.load(open(path)), os.path.join(library.ROOT, "..", "web", "public", "data")
    words = lambda s: {sf.NTH.get(w, w) for w in re.findall(r"[a-z]+|\d+", re.sub(r"(\d)(st|nd|rd|th)\b", r"\1", s.lower()))} - {"line", "avenue", "av", "street", "st", "irt", "bmt", "ind", "platforms", "platform"}
    arts, src_path, out = list(sf.articles(pages)), os.path.join(library.ROOT, "sources.json"), {}
    sources = json.load(open(src_path))
    by_url = {s["url"]: k for k, s in sources.items()}
    for s in json.load(open(os.path.join(web, "system.json")))["stations"]:
        ft = lambda a: math.hypot((a["lat"] - s["lat"]) * 364600, (a["lon"] - s["lon"]) * 276500)
        line = words(s["line"])
        alike = [a for a in arts if sf.said(s["name"]) & sf.said(a["title"]) and ft(a) < 2 * sf.NEAR]
        if not alike:
            continue
        a = min(alike, key=lambda a: ft(a) - sf.NEAR * bool(line & words(a["line"])))
        text = clean(pages[a["title"]])
        if ";" in a["line"]:  # several lines: only what is said under this one's heading
            text = "\n".join(b for h, b in sections(text) if line & words(h) and s["division"].lower() in h.lower())
        said = colours(text)
        if not said:
            continue
        url = "https://en.wikipedia.org/wiki/" + urllib.parse.quote(a["title"].replace(" ", "_"), safe="_,()–")
        key = by_url.get(url)
        if not key:
            key = by_url[url] = "wp-" + re.sub(r"[^a-z0-9]+", "-", a["title"].lower()).strip("-")
            sources[key] = {"title": f"{a['title']}, Wikipedia", "url": url, "kind": "secondary"}
        out[s["id"]] = {"name": s["name"], **said, "src": key}
    rows = lambda d: "{\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in d.items()) + "\n}\n"
    open(os.path.join(library.ROOT, "colors.json"), "w").write(rows(out))
    open(src_path, "w").write(rows(sources))
    print(f"{len(out)} stops; " + ", ".join(f"{k} {sum(k in v for v in out.values())}" for k in SAYS))


if __name__ == "__main__":
    main(sys.argv[1])
