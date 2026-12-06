import json, os, re, urllib.request, xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
OUT = os.path.join(DATA, "banks.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"

FEEDS = [
    ("https://think.ing.com/rss/", "ING"),
    ("https://investinglive.com/feed/", "investingLive"),
    ("https://www.poundsterlinglive.com/news?format=feed&type=rss", "Pound Sterling"),
    ("https://news.google.com/rss/search?q=site%3Amufgresearch.com&hl=en-US&gl=US&ceid=US%3Aen", "MUFG"),
    ("https://www.fxstreet.com/rss/news", "FXStreet"),
    ("https://www.fxstreet.com/rss/analysis", "FXStreet"),
]

TAG = re.compile(r"<[^>]+>")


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
    try:
        return parsedate_to_datetime(d).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except Exception:
        pass
    try:
        return datetime.fromisoformat(d.replace("Z", "+00:00")).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except Exception:
        return None


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def parse(raw):
    root = ET.fromstring(raw)
    out = []
    for it in root.iter("item"):
        out.append({
            "t": clean((it.findtext("title") or ""), 300),
            "l": (it.findtext("link") or "").strip(),
            "d": iso(it.findtext("pubDate")),
            "x": clean(it.findtext("description") or ""),
        })
    if out:
        return out
    ns = "{http://www.w3.org/2005/Atom}"
    for it in root.iter(ns + "entry"):
        link = ""
        for ln in it.findall(ns + "link"):
            if ln.get("rel") in (None, "alternate"):
                link = ln.get("href") or ""
                break
        out.append({
            "t": clean(it.findtext(ns + "title") or "", 300),
            "l": link,
            "d": iso(it.findtext(ns + "published") or it.findtext(ns + "updated")),
            "x": clean(it.findtext(ns + "summary") or it.findtext(ns + "content") or ""),
        })
    return out


def main():
    items, seen, fails = [], set(), []
    for url, src in FEEDS:
        try:
            rows = parse(fetch(url))
        except Exception as e:
            fails.append("%s: %s" % (src, e))
            continue
        n = 0
        for r in rows:
            if not r["l"] or not r["t"] or r["l"] in seen:
                continue
            seen.add(r["l"])
            r["s"] = src
            items.append(r)
            n += 1
        print("feed", src, len(rows), "->", n, flush=True)
    if not items:
        print("aucun element, fichier conserve", fails, flush=True)
        return
    items.sort(key=lambda r: r.get("d") or "", reverse=True)
    payload = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "items": items[:120]}
    with open(OUT, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print("banks.json", len(payload["items"]), "elements", payload["updated"], flush=True)
    if fails:
        print("echecs", fails, flush=True)


if __name__ == "__main__":
    main()
