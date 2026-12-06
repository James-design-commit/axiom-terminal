import json, os, re, urllib.parse, urllib.request, xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone, timedelta

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
OUT = os.path.join(DATA, "banks.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
PROXY = "https://api.rss2json.com/v1/api.json?count=30&rss_url="

FEEDS = [
    ("https://think.ing.com/rss/", "ING"),
    ("https://investinglive.com/feed/", "investingLive"),
    ("https://www.poundsterlinglive.com/news?format=feed&type=rss", "Pound Sterling"),
    ("https://news.google.com/rss/search?q=site%3Amufgresearch.com&hl=en-US&gl=US&ceid=US%3Aen", "MUFG"),
    ("https://www.fxstreet.com/rss/news", "FXStreet"),
    ("https://www.bing.com/news/search?q=site%3Afxstreet.com&format=RSS", "FXStreet", 8),
]

TAG = re.compile(r"<[^>]+>")
CAP = 20


def clean(s, n=240):
    if not s:
        return ""
    s = TAG.sub(" ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s[:n]


def iso(d):
    if not d:
        return None
    d = d.strip()
    for fn in (lambda x: parsedate_to_datetime(x),
               lambda x: datetime.fromisoformat(x.replace("Z", "+00:00"))):
        try:
            v = fn(d)
            if v.tzinfo is None:
                v = v.replace(tzinfo=timezone.utc)
            return v.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
        except Exception:
            pass
    return None


def get(url, accept):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def parse(raw):
    root = ET.fromstring(raw)
    out = []
    for it in root.iter("item"):
        out.append({"t": clean(it.findtext("title") or "", 300), "l": (it.findtext("link") or "").strip(),
                    "d": iso(it.findtext("pubDate") or it.findtext("{http://purl.org/dc/elements/1.1/}date")), "x": clean(it.findtext("description") or "")})
    if out:
        return out
    ns = "{http://www.w3.org/2005/Atom}"
    for it in root.iter(ns + "entry"):
        link = ""
        for ln in it.findall(ns + "link"):
            if ln.get("rel") in (None, "alternate"):
                link = ln.get("href") or ""
                break
        out.append({"t": clean(it.findtext(ns + "title") or "", 300), "l": link,
                    "d": iso(it.findtext(ns + "published") or it.findtext(ns + "updated")),
                    "x": clean(it.findtext(ns + "summary") or "")})
    return out


def via_proxy(url):
    raw = get(PROXY + urllib.parse.quote(url, safe=""), "application/json")
    j = json.loads(raw.decode("utf-8", "replace"))
    rows = []
    for it in j.get("items") or []:
        rows.append({"t": clean(it.get("title") or "", 300), "l": (it.get("link") or "").strip(),
                     "d": iso(it.get("pubDate")), "x": clean(it.get("description") or "")})
    return rows


def main():
    items, seen, notes = [], set(), []
    for entry in FEEDS:
        url, src = entry[0], entry[1]
        off = entry[2] if len(entry) > 2 else 0
        rows, how = [], "direct"
        try:
            rows = parse(get(url, "application/rss+xml, application/xml, text/xml, */*"))
        except Exception as e:
            notes.append("%s direct: %s" % (src, str(e)[:80]))
        if not rows:
            try:
                rows = via_proxy(url)
                how = "relais"
            except Exception as e:
                notes.append("%s relais: %s" % (src, str(e)[:80]))
        n = 0
        for r in sorted(rows, key=lambda r: r.get("d") or "", reverse=True):
            if not r["l"] or not r["t"] or r["l"] in seen or n >= CAP:
                continue
            seen.add(r["l"])
            r["s"] = src
            if off and r.get("d"):
                try:
                    t2 = datetime.fromisoformat(r["d"].replace("Z", "+00:00")) + timedelta(hours=off)
                    r["d"] = t2.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
                except Exception:
                    pass
            items.append(r)
            n += 1
        print("feed %s (%s) %d -> %d" % (src, how, len(rows), n), flush=True)
    if not items:
        print("aucun element, fichier conserve", notes, flush=True)
        return
    items.sort(key=lambda r: r.get("d") or "", reverse=True)
    payload = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "items": items[:150]}
    with open(OUT, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    srcs = sorted(set(i["s"] for i in payload["items"]))
    print("banks.json", len(payload["items"]), "elements", srcs, flush=True)
    if notes:
        print("notes", notes, flush=True)


if __name__ == "__main__":
    main()
