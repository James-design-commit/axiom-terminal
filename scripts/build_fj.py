import json, os, re, urllib.request, xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
OUT = os.path.join(DATA, "fj.json")
URL = "https://www.financialjuice.com/feed.ashx?xy=rss"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
TAG = re.compile(r"<[^>]+>")


def clean(s, n=300):
    if not s:
        return ""
    s = TAG.sub(" ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s[:n]


def iso(d):
    if not d:
        return None
    try:
        return parsedate_to_datetime(d.strip()).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except Exception:
        return None


def main():
    req = urllib.request.Request(URL, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml, */*"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read()
    root = ET.fromstring(raw)
    items = []
    for it in root.iter("item"):
        title = clean(it.findtext("title") or "").replace("FinancialJuice: ", "")
        link = (it.findtext("link") or "").strip()
        if not title or not link:
            continue
        items.append({"title": title, "link": link, "pubDate": iso(it.findtext("pubDate"))})
    if not items:
        print("flux vide, fichier conserve", flush=True)
        return
    items.sort(key=lambda x: x.get("pubDate") or "", reverse=True)
    payload = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "items": items[:100]}
    with open(OUT, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print("fj.json", len(payload["items"]), "elements, plus recent", items[0]["pubDate"], flush=True)


if __name__ == "__main__":
    main()
