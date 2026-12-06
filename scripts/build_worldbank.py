import json, os, time, urllib.request
from datetime import datetime, timezone

DATA = os.path.join(os.path.dirname(__file__), "..", "data")
BASE = "https://api.worldbank.org/v2/country/%s/indicator/%s?format=json&per_page=5000&date=2005:2026"

COUNTRIES = [
    ("USA", "Etats-Unis"), ("EMU", "Zone euro"), ("GBR", "Royaume-Uni"),
    ("JPN", "Japon"), ("CHE", "Suisse"), ("CAN", "Canada"),
    ("AUS", "Australie"), ("NZL", "Nouvelle-Zelande"),
]

IND = {
    "growth": "NY.GDP.MKTP.KD.ZG",
    "gdp": "NY.GDP.MKTP.KD",
    "infl": "FP.CPI.TOTL.ZG",
    "unemp": "SL.UEM.TOTL.ZS",
    "cons": "NE.CON.PRVT.KD",
    "gov": "NE.CON.GOVT.KD",
    "gcf": "NE.GDI.TOTL.KD",
    "exp": "NE.EXP.GNFS.KD",
    "imp": "NE.IMP.GNFS.KD",
}


def fetch_codes(ind, codes):
    url = BASE % (";".join(codes), ind)
    last_err = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "axiom-terminal/1.0"})
            with urllib.request.urlopen(req, timeout=90) as r:
                raw = json.loads(r.read().decode("utf-8"))
            if not isinstance(raw, list) or len(raw) < 2 or raw[1] is None:
                return {}, None
            out = {}
            last = None
            for row in raw[1]:
                if row.get("value") is None:
                    continue
                iso = row.get("countryiso3code")
                y = int(row["date"])
                out.setdefault(iso, {})[y] = float(row["value"])
                if last is None or row["date"] > last:
                    last = row["date"]
            return out, last
        except Exception as e:
            last_err = e
            time.sleep(2 + attempt * 2)
    raise last_err


def fetch(ind):
    codes = [c for c, _ in COUNTRIES]
    out, last = fetch_codes(ind, codes)
    if len(out) < len(codes):
        for iso in codes:
            if iso in out:
                continue
            try:
                part, lu = fetch_codes(ind, [iso])
                out.update(part)
                if lu and (last is None or lu > last):
                    last = lu
            except Exception as e:
                print("FAIL %s %s: %s" % (ind, iso, e))
    return out, last


def main():
    series = {}
    as_of = None
    failures = {}
    for key, ind in IND.items():
        try:
            series[key], lu = fetch(ind)
            if lu and (as_of is None or lu > as_of):
                as_of = lu
        except Exception as e:
            failures[key] = str(e)[:120]
            series[key] = {}
            print("FAIL %s: %s" % (key, e))

    countries = []
    for iso, nom in COUNTRIES:
        g = series["growth"].get(iso, {})
        row = {
            "iso": iso,
            "nom": nom,
            "growth": [{"y": y, "v": round(v, 3)} for y, v in sorted(g.items())],
            "infl": [{"y": y, "v": round(v, 3)} for y, v in sorted(series["infl"].get(iso, {}).items())],
            "unemp": [{"y": y, "v": round(v, 3)} for y, v in sorted(series["unemp"].get(iso, {}).items())],
            "niveau": [{"y": y, "v": round(v / 1e9, 1)} for y, v in sorted(series["gdp"].get(iso, {}).items())],
            "contrib": [],
        }
        gdp = series["gdp"].get(iso, {})
        parts = {k: series[k].get(iso, {}) for k in ("cons", "gov", "gcf", "exp", "imp")}
        for y in sorted(gdp.keys()):
            prev = y - 1
            if prev not in gdp or gdp[prev] == 0:
                continue
            need = [parts[k].get(y) for k in parts] + [parts[k].get(prev) for k in parts]
            if any(v is None for v in need):
                continue
            d = gdp[prev]
            c = {
                "conso": (parts["cons"][y] - parts["cons"][prev]) / d * 100,
                "invest": (parts["gcf"][y] - parts["gcf"][prev]) / d * 100,
                "public": (parts["gov"][y] - parts["gov"][prev]) / d * 100,
                "net_exp": ((parts["exp"][y] - parts["exp"][prev]) - (parts["imp"][y] - parts["imp"][prev])) / d * 100,
            }
            row["contrib"].append({"y": y, "parts": {k: round(v, 2) for k, v in c.items()},
                                   "croissance": round((gdp[y] - gdp[prev]) / d * 100, 2)})
        countries.append(row)

    payload = {
        "id": "wb",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "World Bank WDI",
        "source_url": "https://data.worldbank.org",
        "as_of": as_of,
        "frequence_native": "annuelle",
        "unite": {"growth": "%", "infl": "%", "unemp": "%", "niveau": "Md$ constants 2015", "contrib": "points de %"},
        "methode_contrib": "contribution = (composante_t - composante_t-1 en volume) / PIB_t-1 x 100",
        "failures": failures,
        "countries": countries,
    }
    path = os.path.join(DATA, "wb.json")
    with open(path, "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    n = sum(1 for c in countries if c["growth"]) 
    print("wrote wb.json %d bytes, %d/%d pays avec croissance, as_of %s" % (
        os.path.getsize(path), n, len(countries), as_of))


if __name__ == "__main__":
    main()
