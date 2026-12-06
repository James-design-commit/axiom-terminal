import json, os, urllib.request
from datetime import datetime, timezone

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
BASE = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
UA = "Mozilla/5.0 (compatible; axiom-terminal/1.0)"
SERIES = [("cpi_us", "Etats-Unis", "CUUR0000SA0"), ("core_us", "Etats-Unis (sous-jacent)", "CUUR0000SA0L1E")]


def fetch(sid):
    url = "%s%s?startyear=%d&endyear=%d" % (BASE, sid, datetime.now().year - 3, datetime.now().year)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        j = json.loads(r.read().decode("utf-8", "replace"))
    if j.get("status") != "REQUEST_SUCCEEDED":
        raise RuntimeError("bls status %s" % j.get("status"))
    rows = j["Results"]["series"][0]["data"]
    vals = {}
    for d in rows:
        p = d.get("period") or ""
        if not p.startswith("M") or p == "M13":
            continue
        try:
            v = float(d["value"])
        except Exception:
            continue
        vals["%s-%s-01" % (d["year"], p[1:])] = v
    return vals


def yoy(vals):
    out = []
    for k in sorted(vals):
        prev = "%d-%s" % (int(k[:4]) - 1, k[5:])
        if prev in vals and vals[prev]:
            out.append([k, round((vals[k] / vals[prev] - 1) * 100, 2)])
    return out


def main():
    for code, nom, sid in SERIES:
        try:
            pts = yoy(fetch(sid))
        except Exception as e:
            print("skip", code, e, flush=True)
            continue
        if len(pts) < 24 or pts[-1][0] < "2026-01-01":
            print("skip", code, "serie insuffisante", pts[-1] if pts else None, flush=True)
            continue
        path = os.path.join(DATA, code + ".json")
        old = None
        if os.path.exists(path):
            try:
                with open(path) as f:
                    old = json.load(f).get("as_of")
            except Exception:
                old = None
        if old and old >= pts[-1][0]:
            print("keep", code, old, ">=", pts[-1][0], flush=True)
            continue
        payload = {"id": code, "nom": nom, "unite": "%", "frequence_native": "mensuelle",
                   "as_of": pts[-1][0], "source": "BLS (CPI)",
                   "source_url": "https://www.bls.gov/cpi/", "note": "variation sur un an, serie non corrigee des variations saisonnieres",
                   "points": pts}
        with open(path, "w") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        print("write", code, pts[-1][0], pts[-1][1], flush=True)


if __name__ == "__main__":
    main()
