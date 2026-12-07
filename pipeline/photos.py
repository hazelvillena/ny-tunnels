"""Reference photos for typology types (docs/typology-protocol.md).

A type names a Wikimedia Commons file in `photo.file`. This fills in `credit`, `license` and
`page` from Commons and caches a thumbnail at web/public/img/ref/<family>/<id>.jpg.
Run: python3 pipeline/photos.py [--refresh]
"""
import html, json, os, re, sys, time, urllib.parse, urllib.request
import library

API = "https://commons.wikimedia.org/w/api.php"
UA = "ny-tunnels-reference/0.1 (typology reference photos)"
WIDTH = 500  # a Commons standard thumbnail width
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "public", "img", "ref")
OPEN = ("CC0", "Public domain", "CC BY", "CC BY-SA")


def fetch(url, tries=8):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA})).read()
        except Exception as e:
            if i == tries - 1:
                raise
            time.sleep(30 * (i + 1))


def info(files):
    """{file: (thumb url, {credit, license, page})} for up to 50 Commons files, in one request."""
    q = {"action": "query", "titles": "|".join(files), "prop": "imageinfo", "iiprop": "url|extmetadata",
         "iiurlwidth": WIDTH, "format": "json", "formatversion": 2}
    r = json.loads(fetch(API + "?" + urllib.parse.urlencode(q)))["query"]
    names = {n["to"]: n["from"] for n in r.get("normalized", [])}
    text = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()
    out = {}
    for page in r["pages"]:
        if "imageinfo" not in page:
            sys.exit(f"{names.get(page['title'], page['title'])}: not found on Commons")
        ii = page["imageinfo"][0]
        meta = {k: v.get("value", "") for k, v in ii["extmetadata"].items()}
        credit = re.sub(r"\s*\((talk|contribs)\)", "", text(meta.get("Artist", "")))
        out[names.get(page["title"], page["title"])] = (ii["thumburl"], {"credit": credit or "unknown",
                                                         "license": text(meta.get("LicenseShortName", "")), "page": ii["descriptionurl"]})
    return out


def thumb_path(family, tid):
    return os.path.join(OUT, family, f"{tid}.jpg")


def main(refresh=False):
    doc = library.load()["typology"]
    todo = [(fam, t) for fam, f in doc["families"].items() for t in f.get("types", [])
            if t.get("photo") and (refresh or not t["photo"].get("license") or not os.path.exists(thumb_path(fam, t["id"])))]
    if not todo:
        return
    found = info(sorted({t["photo"]["file"] for _, t in todo}))
    for fam, t in todo:
        url, meta = found[t["photo"]["file"]]
        if not meta["license"].startswith(OPEN):
            sys.exit(f"{fam}.{t['id']}: {t['photo']['file']} is {meta['license']}, not openly licensed")
        path = thumb_path(fam, t["id"])
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, "wb").write(fetch(url))
        t["photo"] = {"file": t["photo"]["file"], **meta}
        library.save_typology(doc)  # after each, so an interruption keeps what was fetched
        print(f"{fam}.{t['id']}: {meta['license']}, {meta['credit']}")
        time.sleep(3)


if __name__ == "__main__":
    main("--refresh" in sys.argv)
