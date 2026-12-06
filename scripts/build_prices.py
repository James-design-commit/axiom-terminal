import json, os, urllib.parse, urllib.request
from datetime import datetime, timezone

DATA = os.path.join(os.path.dirname(__file__), "..", "data")
KEY = os.environ.get("FRED_API_KEY", "")
BASE = "https://api.stlouisfed.org/fred"

C = [
    ("us", "Etats-Unis", "Consumer Price Index for All Urban Consumers", "Consumer Price Index for All Urban Consumers: All Items Less Food and Energy"),
    ("ca", "Canada", "Consumer Price Index: All Items for Canada", "Consumer Price Index: All Items Less Food and Energy for Canada"),
    ("gb", "Royaume-Uni", "Consumer Price Index: All Items for United Kingdom", "Consumer Price Index: All Items Less Food and Energy for United Kingdom"),
    ("jp", "Japon", "Consumer Price Index: All Items for Japan", "Consumer Price Index: All Items Less Food and Energy for Japan"),
    ("ch", "Suisse", "Consumer Price Index: All Items for Switzerland", "Consumer Price Index: All Items Less Food and Energy for Switzerland"),
    ("au", "Australie", "Consumer Price Index: All Items for Australia", "Consumer Price Index: All Items Less Food and Energy for Australia"),
    ("nz", "Nouvelle-Zelande", "Consumer Price Index: All Items for New Zealand", "Consumer Price Index: All Items Less Food and Energy for New Zealand"),
    ("ez", "Zone euro", "Harmonized Index of Consumer Prices: All Items for Euro area", "Harmonized Index of Consumer Prices: All Items Less Food and Energy for Euro area"),
]


def get(path, **params):
    params["api_key"] = KEY
    params["file_type"] = "json"
    url = BASE + path + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "axiom-terminal/1.0"})
    with urllib.request.urlopen(req, timeout=45) as r:
        return json.loads(r.read().decode("utf-8"))


def by_id(sid):
    try:
        obs = get("/series/observations", series_id=sid, units="pc1", observation_start="2022-01-01")
    except Exception as e:
        print("OBS FAIL", sid, e)
        return None
    pts = [[o["date"], float(o["value"])] for o in obs.get("observations", []) if o.get("value") not in (".", "", None)]
    if len(pts) < 24:
        return None
    return (sid, pts, pts[-1][0])


def best(term):
    try:
        res = get("/series/search", search_text=term, limit=25, order_by="search_rank")
    except Exception as e:
        print("SEARCH FAIL", term, e)
        return None
    cands = []
    for s in res.get("seriess", []):
        if s.get("frequency_short") != "M":
            continue
        t = (s.get("title") or "").lower()
        if "consumer price index" not in t and "harmonized index of consumer prices" not in t:
            continue
        if "pce" in t or "less" in t or "except" in t:
            continue
        if "all items" not in t:
            continue
        cands.append(s["id"])
    newest = None
    for sid in cands[:12]:
        try:
            obs = get("/series/observations", series_id=sid, units="pc1",
                      observation_start="2022-01-01")
        except Exception:
            continue
        pts = [[o["date"], float(o["value"])] for o in obs.get("observations", [])
               if o.get("value") not in (".", "", None)]
        if len(pts) < 24:
            continue
        if newest is None or pts[-1][0] > newest[2]:
            newest = (sid, pts, pts[-1][0])
    return newest


def write(code, nom, data, kind):
    if not data or data[2] < "2026-01-01":
        payload = {"id": ("core_" if kind == "core" else "cpi_") + code, "nom": nom,
                   "unite": "%", "frequence_native": "mensuelle", "as_of": None,
                   "source": "FRED", "source_url": "", "note": "aucune serie mensuelle a jour",
                   "points": []}
        with open(os.path.join(DATA, payload["id"] + ".json"), "w") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        print("%s %s -> AUCUNE SERIE A JOUR" % (payload["id"], nom))
        return False
    sid, pts, last = data
    payload = {
        "id": ("core_" if kind == "core" else "cpi_") + code,
        "nom": nom,
        "unite": "%",
        "frequence_native": "mensuelle",
        "as_of": last,
        "source": "FRED",
        "source_url": "https://fred.stlouisfed.org/series/" + sid,
        "note": "variation sur un an (pc1)",
        "points": pts,
    }
    with open(os.path.join(DATA, payload["id"] + ".json"), "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print("%s %s -> %s (%s)" % (payload["id"], nom, last, sid))
    return True


def main():
    if not KEY:
        print("NO KEY")
        return
    ok = 0
    for code, nom, t1, t2 in C:
        if write(code, nom, (by_id("CPIAUCSL") if code == "us" else by_id("CP0000CHM086NEST") if code == "ch" else best(t1)), "head"):
            ok += 1
        write(code, nom, (by_id("CPILFESL") if code == "us" else by_id("CPGRLE01CHM659N") if code == "ch" else best(t2)), "core")
    print("headline ok %d/8" % ok)


if __name__ == "__main__":
    main()
