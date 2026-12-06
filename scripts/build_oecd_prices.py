import csv, io, json, os, urllib.request
from datetime import datetime, timezone

DATA = os.path.join(os.path.dirname(__file__), "..", "data")
URL = ("https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/"
       "USA+CAN+GBR+JPN+CHE+AUS+NZL+EA20.M.......?startPeriod=2021-01&format=csvfile")
MAP = {"USA": ("us", "Etats-Unis"), "CAN": ("ca", "Canada"), "GBR": ("gb", "Royaume-Uni"),
       "JPN": ("jp", "Japon"), "CHE": ("ch", "Suisse"), "AUS": ("au", "Australie"),
       "NZL": ("nz", "Nouvelle-Zelande"), "EA20": ("ez", "Zone euro")}


def main():
    req = urllib.request.Request(URL, headers={"User-Agent": "axiom-terminal/1.0", "Accept": "text/csv"})
    with urllib.request.urlopen(req, timeout=120) as r:
        raw = r.read().decode("utf-8", "replace")
    rows = list(csv.DictReader(io.StringIO(raw)))
    print("rows", len(rows))
    out = {}
    for row in rows:
        iso = row.get("REF_AREA")
        if iso not in MAP:
            continue
        if row.get("MEASURE") != "CPI" or row.get("UNIT_MEASURE") not in ("PA", "PD", "PC"):
            continue
        if row.get("TRANSFORMATION") not in ("GY", "GOY") or row.get("ADJUSTMENT") != "N":
            continue
        exp = row.get("EXPENDITURE")
        kind = "head" if exp == "_T" else ("core" if exp == "_TXNRG_01_02" else None)
        if kind is None:
            continue
        val = row.get("OBS_VALUE")
        if not val:
            continue
        try:
            v = float(val)
        except ValueError:
            continue
        out.setdefault((iso, kind), []).append([row["TIME_PERIOD"], round(v, 3)])
    for (iso, kind), pts in out.items():
        code, nom = MAP[iso]
        pts.sort()
        payload = {
            "id": ("core_" if kind == "core" else "cpi_") + code,
            "nom": nom,
            "unite": "%",
            "frequence_native": "mensuelle",
            "as_of": pts[-1][0],
            "source": "OCDE",
            "source_url": URL,
            "note": "variation sur un an, ensemble des menages",
            "points": pts,
        }
        with open(os.path.join(DATA, payload["id"] + ".json"), "w") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        print(payload["id"], payload["as_of"], len(pts))


if __name__ == "__main__":
    main()
