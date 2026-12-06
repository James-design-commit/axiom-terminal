import json, os, urllib.request

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
BASE = "https://api.db.nomics.world/v22/series/IMF/CPI/"
SERIES = [("jp", "Japon", "M.JP.PCPI_IX", 12), ("nz", "Nouvelle-Zelande", "Q.NZ.PCPI_IX", 4)]


def fetch(code):
    url = BASE + code + "?observations=1"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def norm(period, quarter):
    p = str(period)
    if quarter:
        y, q = p.split("-Q")
        return "%s-%02d-01" % (y, (int(q) - 1) * 3 + 1)
    if len(p) == 7:
        return p + "-01"
    return p


def main():
    for code, nom, sid, lag in SERIES:
        try:
            doc = fetch(sid)
        except Exception as e:
            print(sid, "failed", repr(e), flush=True)
            continue
        s = doc["series"]["docs"][0]
        periods = s.get("period", [])
        values = s.get("value", [])
        idx = {}
        for p, v in zip(periods, values):
            if v is None:
                continue
            try:
                idx[str(p)] = float(v)
            except (TypeError, ValueError):
                continue
        keys = sorted(idx)
        pts = []
        for i, p in enumerate(keys):
            if i < lag:
                continue
            prev = idx.get(keys[i - lag])
            if not prev:
                continue
            pts.append([norm(p, sid.startswith("Q.")), round((idx[p] / prev - 1) * 100, 3)])
        pts = [x for x in pts if x[0] >= "2022-01-01"]
        if not pts or pts[-1][0] < "2026-01-01":
            print(code, "aucune donnee 2026", flush=True)
            continue
        payload = {"id": "cpi_" + code, "nom": nom, "unite": "%", "frequence_native":
                   "trimestrielle" if sid.startswith("Q.") else "mensuelle",
                   "as_of": pts[-1][0], "source": "FMI",
                   "source_url": "https://data.imf.org/en/datasets/IMF.STA:CPI",
                   "note": "variation sur un an calculee sur l'indice", "points": pts}
        with open(os.path.join(DATA, payload["id"] + ".json"), "w") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        print(payload["id"], payload["as_of"], len(pts), flush=True)


if __name__ == "__main__":
    main()
