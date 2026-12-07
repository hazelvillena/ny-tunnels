"""Download every free public source in pipeline/fetch/sources.json into data_raw/.

    python3 pipeline/fetch/fetch.py [--raw data_raw] [--force] [--only id,id]

A source is fetched when its last good download (data/manifest.json) is older than its `every_days`, or when
its raw file is missing. A failed download keeps the previous raw file and is recorded in the manifest; the
run fails only when a `required` source has no usable raw file. Standard library only, so it runs anywhere.
After the run, data/sources.yaml is regenerated from the registry and the manifest.
"""
import argparse, datetime, hashlib, io, json, os, shutil, sys, time, urllib.parse, urllib.request, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
REGISTRY = os.path.join(HERE, "sources.json")
MANIFEST = os.path.join(ROOT, "data", "manifest.json")
SOURCES_YAML = os.path.join(ROOT, "data", "sources.yaml")
UA = "ny-tunnels-data-refresh/1.0 (+https://github.com/hazelvillena/ny-tunnels)"
PAGE = 50000
TODAY = datetime.date.today()


def get(url, data=None, tries=4, timeout=300):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            if i == tries - 1:
                raise
            wait = 15 * (i + 1)
            print(f"  retry in {wait}s after {e}", flush=True)
            time.sleep(wait)


def expand(where):
    """'{since:N}' -> the ISO date N days ago, so filters roll forward on their own."""
    if not where:
        return where
    while "{since:" in where:
        a = where.index("{since:")
        b = where.index("}", a)
        days = int(where[a + 7:b])
        where = where[:a] + (TODAY - datetime.timedelta(days=days)).isoformat() + where[b + 1:]
    return where


def socrata_rows(url, where=None, extra=None):
    rows, off = [], 0
    while True:
        q = {"$limit": PAGE, "$offset": off, "$order": ":id"}
        if where:
            q["$where"] = where
        q.update(extra or {})
        page = json.loads(get(url + "?" + urllib.parse.urlencode(q)))
        rows += page
        if len(page) < PAGE:
            return rows
        off += PAGE


def write(path, blob):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".part"
    with open(tmp, "wb") as f:
        f.write(blob)
    os.replace(tmp, path)


def drawn_complexes():
    """Complexes the app draws in full (web/public/data/complexes/index.json), with the anchor stop's lat/lon."""
    idx = json.load(open(os.path.join(ROOT, "web", "public", "data", "complexes", "index.json")))
    sysj = json.load(open(os.path.join(ROOT, "web", "public", "data", "system.json")))
    st = {s["id"]: s for s in sysj["stations"]}
    out = []
    for c in idx["complexes"]:
        a = st.get(c.get("anchor_stop"))
        if a:
            out.append((c["id"], a["lat"], a["lon"]))
    return out


def fetch_one(src, raw):
    kind, url, out = src["kind"], src["url"], os.path.join(raw, src["out"])
    if kind == "zip":
        blob = get(url)
        z = zipfile.ZipFile(io.BytesIO(blob))
        tmp = out + ".part"
        shutil.rmtree(tmp, ignore_errors=True)
        os.makedirs(tmp)
        names = [n for n in z.namelist() if not src.get("keep") or os.path.basename(n) in src["keep"]]
        for n in names:
            if not n.endswith("/"):
                write(os.path.join(tmp, os.path.basename(n)), z.read(n))
        shutil.rmtree(out, ignore_errors=True)
        os.replace(tmp, out)
        return blob, {"files": len(names)}
    if kind in ("json", "socrata_csv"):
        blob = get(url)
        if kind == "json":
            json.loads(blob)  # refuse to keep an HTML error page
        write(out, blob)
        if kind == "socrata_csv":
            return blob, {"rows": blob.count(b"\n") - 1}
        d = json.loads(blob)
        return blob, {"rows": len(d["features"]) if isinstance(d, dict) and "features" in d else len(d)}
    if kind == "socrata":
        rows = socrata_rows(url, expand(src.get("where")))
        blob = json.dumps(rows, separators=(",", ":")).encode()
        write(out, blob)
        return blob, {"rows": len(rows)}
    if kind == "overpass":
        last = None
        for ep in [url, *src.get("mirrors", [])]:
            try:
                blob = get(ep, data=urllib.parse.urlencode({"data": src["query"]}).encode(), tries=2)
                n = len(json.loads(blob)["elements"])
                if n == 0:
                    raise ValueError("empty result")
                write(out, blob)
                return blob, {"rows": n, "endpoint": ep}
            except Exception as e:
                last = e
                print(f"  {ep}: {e}", flush=True)
        raise last
    if kind == "per_complex":
        h, n = hashlib.sha256(), 0
        for cid, lat, lon in drawn_complexes():
            rows = socrata_rows(url, f"within_circle(the_geom,{lat},{lon},{src['radius_m']})")
            blob = json.dumps(rows, separators=(",", ":")).encode()
            write(os.path.join(out, f"{cid}.json"), blob)
            h.update(blob)
            n += len(rows)
        return h.hexdigest().encode(), {"rows": n, "complexes": len(drawn_complexes())}
    raise SystemExit(f"{src['id']}: unknown kind {kind}")


def due(src, man, raw, force):
    m = man.get(src["id"], {})
    if force or not os.path.exists(os.path.join(raw, src["out"])) or not m.get("retrieved"):
        return True
    if src["kind"] == "per_complex" and any(not os.path.exists(os.path.join(raw, src["out"], f"{c}.json")) for c, _, _ in drawn_complexes()):
        return True  # a complex was added to the app since the last fetch
    age = (TODAY - datetime.date.fromisoformat(m["retrieved"])).days
    return age >= src["every_days"]


def write_sources_yaml(reg, man):
    q = lambda s: json.dumps(str(s))
    lines = ["# GENERATED by pipeline/fetch/fetch.py from pipeline/fetch/sources.json and data/manifest.json. Edit the registry, not this file.",
             "# One entry per source: url, publisher, licence, when it was last fetched, its checksum and what it is used for."]
    for s in reg["sources"] + reg.get("static", []):
        m = man.get(s["id"], {})
        lines += [f"- id: {s['id']}", f"  name: {q(s['title'])}", f"  url: {q(s['url'])}", f"  publisher: {q(s['publisher'])}",
                  f"  license: {q(s['license'])}", f"  used_for: {q(s['used_for'])}"]
        if "every_days" in s:
            lines.append(f"  refresh_every_days: {s['every_days']}")
        if m.get("retrieved"):
            lines += [f"  accessed: {m['retrieved']}", f"  checksum: sha256:{m['sha256']}"]
        if s.get("note"):
            lines.append(f"  note: {q(s['note'])}")
    write(SOURCES_YAML, ("\n".join(lines) + "\n").encode())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default=os.path.join(ROOT, "data_raw"))
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    reg = json.load(open(REGISTRY))
    man = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
    only = set(filter(None, a.only.split(",")))
    failed_required = []
    for src in reg["sources"]:
        if only and src["id"] not in only:
            continue
        if not due(src, man, a.raw, a.force):
            print(f"{src['id']}: fresh ({man[src['id']]['retrieved']})")
            continue
        print(f"{src['id']}: fetching", flush=True)
        t0 = time.time()
        try:
            blob, info = fetch_one(src, a.raw)
            prev = man.get(src["id"], {})
            sha = hashlib.sha256(blob).hexdigest()
            man[src["id"]] = {"url": src["url"], "retrieved": TODAY.isoformat(), "sha256": sha, "bytes": len(blob),
                              "changed": sha != prev.get("sha256"), "status": "ok", **info}
            print(f"  ok {len(blob):,} bytes {info} in {time.time() - t0:.0f}s" + ("" if man[src["id"]]["changed"] else " (unchanged)"))
        except Exception as e:
            m = man.setdefault(src["id"], {"url": src["url"]})
            m.update({"status": "error", "error": str(e)[:300], "failed_on": TODAY.isoformat()})
            have = os.path.exists(os.path.join(a.raw, src["out"]))
            print(f"  FAILED: {e}" + (" (keeping previous raw file)" if have else " (no raw file)"))
            if src.get("required") and not have:
                failed_required.append(src["id"])
    write(MANIFEST, (json.dumps(dict(sorted(man.items())), indent=1) + "\n").encode())
    write_sources_yaml(reg, man)
    if failed_required:
        sys.exit(f"required sources unavailable: {', '.join(failed_required)}")


if __name__ == "__main__":
    main()
