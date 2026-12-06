import json, os, urllib.request
from datetime import datetime, timezone

DATA = os.path.join(os.path.dirname(__file__), "..", "data")
URLS = [
    "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
    "https://nfs.faireconomy.media/ff_calendar_nextweek.json",
    "https://nfs.faireconomy.media/ff_calendar_lastweek.json",
]
CCY = {"USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD"}


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "axiom-terminal/1.0"})
    with urllib.request.urlopen(req, timeout=45) as r:
        return json.loads(r.read().decode("utf-8"))


def main():
    items = []
    seen = set()
    failures = []
    for u in URLS:
        try:
            for it in fetch(u):
                if it.get("country") not in CCY:
                    continue
                key = (it.get("title"), it.get("date"))
                if key in seen:
                    continue
                seen.add(key)
                items.append({
                    "title": it.get("title"),
                    "country": it.get("country"),
                    "date": it.get("date"),
                    "impact": it.get("impact"),
                    "forecast": it.get("forecast") or "",
                    "previous": it.get("previous") or "",
                    "actual": it.get("actual") or "",
                })
        except Exception as e:
            failures.append(str(e)[:120])
            print("FAIL %s: %s" % (u, e))
    items.sort(key=lambda x: x["date"] or "")
    payload = {
        "id": "calendar",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "ForexFactory calendar",
        "source_url": "https://www.forexfactory.com/calendar",
        "frequence_native": "temps reel",
        "timezone": "America/Port-au-Prince",
        "failures": failures,
        "items": items,
    }
    path = os.path.join(DATA, "calendar.json")
    with open(path, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    withA = sum(1 for i in items if i["actual"])
    print("wrote calendar.json %d bytes, %d events, %d avec valeur publiee" % (
        os.path.getsize(path), len(items), withA))


if __name__ == "__main__":
    main()
