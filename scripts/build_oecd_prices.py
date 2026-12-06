import csv, io, json, os, urllib.request

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
URL = ("https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/"
       "USA+CAN+GBR+JPN+CHE+AUS+NZL+EA20.M.......?startPeriod=2021-01&format=csvfile")
MAP = {"USA": ("us", "Etats-Unis"), "CAN": ("ca", "Canada"), "GBR": ("gb", "Royaume-Uni"),
       "JPN": ("jp", "Japon"), "CHE": ("ch", "Suisse"), "AUS": ("au", "Australie"),
       "NZL": ("nz", "Nouvelle-Zelande"), "EA20": ("ez", "Zone euro")}
FLOOR = "2026-01-01"


def fetch(url, attempts=3):
    last = None
    for i in range(attempts):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
                "Accept": "text/csv,*/*"})
            with urllib.request.urlopen(req, timeout=180) as r:
                body = r.read()
                print("http", r.status, "bytes", len(body), flush=True)
                return body.decode("utf-8", "replace")
        except Exception as e:
            last = e
            print("attempt", i + 1, "failed:", repr(e), flush=True)
    raise SystemExit("download failed: %r" % (last,))


def main():
    raw = fetch(URL)
    rows = list(csv.DictReader(io.StringIO(raw)))
    print("rows", len(rows), flush=True)
    out = {}
    for row in rows:
        iso = row.get("REF_AREA")
        if iso not in MAP:
            continue
        if row.get("MEASURE") != "CPI" or row.get("ADJUSTMENT") != "N":
            continue
        if row.get("UNIT_MEASURE") not in ("PA", "PD", "PC"):
            continue
        if row.get("TRANSFORMATION") not in ("GY", "GOY"):
            continue
        exp = row.get("EXPENDITURE")
        kind = "head" if exp == "_T" else ("core" if exp == "_TXNRG_01_02" else None)
        if kind is None:
            continue
        val = row.get("OBS_VALUE")
        per = row.get("TIME_PERIOD")
        if not val or not per:
            continue
        try:
            v = float(val)
        except ValueError:
            continue
        if len(per) == 7:
            per = per + "-01"
        out.setdefault((iso, kind), []).append([per, round(v, 3)])
    if not out:
        raise SystemExit("no series matched")
    n = 0
    for (iso, kind), pts in out.items():
        code, nom = MAP[iso]
        pts.sort()
        if len(pts) < 13 or pts[-1][0] < FLOOR:
            print("skip", code, kind, "last", pts[-1][0], "n", len(pts), flush=True)
            continue
        payload = {"id": ("core_" if kind == "core" else "cpi_") + code, "nom": nom,
                   "unite": "%", "frequence_native": "mensuelle", "as_of": pts[-1][0],
                   "source": "OCDE", "source_url": URL,
                   "note": "variation sur un an, ensemble des menages", "points": pts}
        with open(os.path.join(DATA, payload["id"] + ".json"), "w") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        print(payload["id"], payload["as_of"], len(pts), flush=True)
        n += 1
    print("written", n, flush=True)


if __name__ == "__main__":
    main()
