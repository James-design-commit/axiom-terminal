#!/usr/bin/env python3
"""Axiom data pipeline: official, free sources -> /data/*.json + manifest.json.

Freshness rule: each series keeps its native publication date in as_of.
A failed source never overwrites a valid value; it bumps the failure counter.
"""
import csv, hashlib, io, json, os, sys, urllib.parse, urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
UA = {"User-Agent": "axiom-data/1.0 (+https://github.com/James-design-commit/axiom-terminal)"}
FRED_KEY = os.environ.get("FRED_API_KEY", "").strip()

failures = {}


def get(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        if r.status != 200:
            raise RuntimeError("HTTP %s" % r.status)
        return r.read().decode("utf-8", "replace")


def fred_series(sid, units=None):
    if not FRED_KEY:
        raise RuntimeError("FRED_API_KEY missing")
    params = {
        "series_id": sid, "api_key": FRED_KEY, "file_type": "json",
        "observation_start": "2015-01-01",
    }
    if units:
        params["units"] = units
    q = urllib.parse.urlencode(params)
    raw = json.loads(get("https://api.stlouisfed.org/fred/series/observations?" + q))
    pts = []
    for o in raw.get("observations", []):
        v = o.get("value")
        if v in (None, "", "."):
            continue
        try:
            pts.append([o["date"], float(v)])
        except ValueError:
            continue
    if not pts:
        raise RuntimeError("empty series %s" % sid)
    return pts


def stats(pts):
    vals = [p[1] for p in pts]
    if len(vals) < 2:
        return {}
    last = vals[-1]
    prev = vals[-2]
    one_m = vals[-21] if len(vals) > 21 else vals[0]
    five = vals[-1250:]
    srt = sorted(five)
    pct = 100.0 * sum(1 for x in srt if x <= last) / len(srt)
    y = vals[-250:]
    mu = sum(y) / len(y)
    var = sum((x - mu) ** 2 for x in y) / len(y)
    sd = var ** 0.5
    return {
        "variation_1j": round(last - prev, 6),
        "variation_1m": round(last - one_m, 6),
        "percentile_5y": round(pct, 1),
        "zscore_1y": round((last - mu) / sd, 3) if sd else None,
    }


def outlier(pts):
    """Reject a last point more than 5 sigma away from the trailing year."""
    if len(pts) < 30:
        return False
    y = [p[1] for p in pts[-251:-1]]
    mu = sum(y) / len(y)
    var = sum((x - mu) ** 2 for x in y) / len(y)
    sd = var ** 0.5 or 1e-9
    return abs(pts[-1][1] - mu) / sd > 5


SERIES = [
    # id, label, unit, source, url, native frequency, fred id
    ("us_3m", "US 3M", "%", "FRED / US Treasury", "https://fred.stlouisfed.org/series/DGS3MO", "daily", "DGS3MO"),
    ("us_2y", "US 2Y", "%", "FRED / US Treasury", "https://fred.stlouisfed.org/series/DGS2", "daily", "DGS2"),
    ("us_5y", "US 5Y", "%", "FRED / US Treasury", "https://fred.stlouisfed.org/series/DGS5", "daily", "DGS5"),
    ("us_10y", "US 10Y", "%", "FRED / US Treasury", "https://fred.stlouisfed.org/series/DGS10", "daily", "DGS10"),
    ("us_30y", "US 30Y", "%", "FRED / US Treasury", "https://fred.stlouisfed.org/series/DGS30", "daily", "DGS30"),
    ("real_10y", "10Y reel (TIPS)", "%", "FRED", "https://fred.stlouisfed.org/series/DFII10", "daily", "DFII10"),
    ("breakeven_10y", "Breakeven 10Y", "%", "FRED", "https://fred.stlouisfed.org/series/T10YIE", "daily", "T10YIE"),
    ("fed_assets", "Bilan Fed (WALCL)", "M USD", "FRED / Federal Reserve", "https://fred.stlouisfed.org/series/WALCL", "weekly", "WALCL"),
    ("tga", "TGA (WTREGEN)", "M USD", "FRED / US Treasury", "https://fred.stlouisfed.org/series/WTREGEN", "weekly", "WTREGEN"),
    ("rrp", "RRP (RRPONTSYD)", "Md USD", "FRED / NY Fed", "https://fred.stlouisfed.org/series/RRPONTSYD", "daily", "RRPONTSYD"),
    ("hy_spread", "Spread HY", "pb", "FRED / ICE BofA", "https://fred.stlouisfed.org/series/BAMLH0A0HYM2", "daily", "BAMLH0A0HYM2"),
    ("ig_spread", "Spread IG", "pb", "FRED / ICE BofA", "https://fred.stlouisfed.org/series/BAMLC0A0CM", "daily", "BAMLC0A0CM"),
    ("nfci", "NFCI", "indice", "FRED / Chicago Fed", "https://fred.stlouisfed.org/series/NFCI", "weekly", "NFCI"),
    ("gdp", "PIB nominal", "Md$", "BEA via FRED", "https://fred.stlouisfed.org/series/GDP", "quarterly", "GDP"),
    ("gdp_pce", "Consommation", "Md$", "BEA via FRED", "https://fred.stlouisfed.org/series/PCEC", "quarterly", "PCEC"),
    ("gdp_inv", "Investissement", "Md$", "BEA via FRED", "https://fred.stlouisfed.org/series/GPDI", "quarterly", "GPDI"),
    ("gdp_gov", "Depenses publiques", "Md$", "BEA via FRED", "https://fred.stlouisfed.org/series/GCE", "quarterly", "GCE"),
    ("gdp_net", "Exportations nettes", "Md$", "BEA via FRED", "https://fred.stlouisfed.org/series/NETEXP", "quarterly", "NETEXP"),    ("cpi_us", "Inflation Etats-Unis", "%", "FRED / BLS", "https://fred.stlouisfed.org/series/CPIAUCSL", "monthly", "CPIAUCSL"),
    ("cpi_ca", "Inflation Canada", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPALTT01CAM659N", "monthly", "CPALTT01CAM659N"),
    ("cpi_gb", "Inflation Royaume-Uni", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPALTT01GBM659N", "monthly", "CPALTT01GBM659N"),
    ("cpi_jp", "Inflation Japon", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPALTT01JPM659N", "monthly", "CPALTT01JPM659N"),
    ("cpi_ch", "Inflation Suisse", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPALTT01CHM659N", "monthly", "CPALTT01CHM659N"),
    ("cpi_au", "Inflation Australie", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPALTT01AUM659N", "monthly", "CPALTT01AUM659N"),
    ("cpi_nz", "Inflation Nouvelle-Zelande", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPALTT01NZM659N", "monthly", "CPALTT01NZM659N"),
    ("cpi_ez", "Inflation Zone euro", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPALTT01EZM659N", "monthly", "CPALTT01EZM659N"),
    ("core_us", "Inflation sous-jacente Etats-Unis", "%", "FRED / BLS", "https://fred.stlouisfed.org/series/CPILFESL", "monthly", "CPILFESL"),
    ("core_ca", "Inflation sous-jacente Canada", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPGRLE01CAM659N", "monthly", "CPGRLE01CAM659N"),
    ("core_gb", "Inflation sous-jacente Royaume-Uni", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPGRLE01GBM659N", "monthly", "CPGRLE01GBM659N"),
    ("core_jp", "Inflation sous-jacente Japon", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPGRLE01JPM659N", "monthly", "CPGRLE01JPM659N"),
    ("core_ch", "Inflation sous-jacente Suisse", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPGRLE01CHM659N", "monthly", "CPGRLE01CHM659N"),
    ("core_au", "Inflation sous-jacente Australie", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPGRLE01AUM659N", "monthly", "CPGRLE01AUM659N"),
    ("core_nz", "Inflation sous-jacente Nouvelle-Zelande", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPGRLE01NZM659N", "monthly", "CPGRLE01NZM659N"),
    ("core_ez", "Inflation sous-jacente Zone euro", "%", "FRED / OECD", "https://fred.stlouisfed.org/series/CPGRLE01EZM659N", "monthly", "CPGRLE01EZM659N"),

]

COT_MARKETS = [
    ("spx", "S&P 500 CONSOLIDATED"),
    ("ust_10y", "UST 10Y NOTE - CHICAGO BOARD OF TRADE"),
    ("dxy", "INDEX - ICE FUTURES"),
    ("eur", "EURO FX"),
    ("gold", "GOLD - COMMODITY EXCHANGE"),
    ("wti", "CRUDE OIL, LIGHT SWEET"),
]


def build_cot():
    """Fetch 3 years of legacy COT and match markets by name fragment."""
    base = "https://publicreporting.cftc.gov/resource/6dca-aqww.json"
    q = ("?$where=report_date_as_yyyy_mm_dd>'2023-01-01'"
         "&$select=market_and_exchange_names,report_date_as_yyyy_mm_dd,"
         "noncomm_positions_long_all,noncomm_positions_short_all"
         "&$order=report_date_as_yyyy_mm_dd DESC&$limit=50000")
    rows = json.loads(get(base + urllib.parse.quote(q, safe="?$=&'(),>-")))
    acc = {}
    counts = {}
    best = {}
    for r in rows:
        nm0 = (r.get("market_and_exchange_names") or "").upper()
        for k, frag in COT_MARKETS:
            if frag in nm0:
                counts[(k, nm0)] = counts.get((k, nm0), 0) + 1
    for (k, nm0), n in counts.items():
        if k not in best or n > best[k][1]:
            best[k] = (nm0, n)
    for r in rows:
        nm = (r.get("market_and_exchange_names") or "").upper()
        key = None
        for k, frag in COT_MARKETS:
            if best.get(k) and best[k][0] == nm:
                key = k
                break
        if not key:
            continue
        d = (r.get("report_date_as_yyyy_mm_dd") or "")[:10]
        try:
            lng = float(r["noncomm_positions_long_all"])
            sht = float(r["noncomm_positions_short_all"])
        except (KeyError, TypeError, ValueError):
            continue
        acc.setdefault(key, {})[d] = lng - sht
    out = []
    for key, series in acc.items():
        pts = sorted(series.items())
        if pts:
            out.append({"id": "cot_" + key, "points": pts, "as_of": pts[-1][0]})
    if not out:
        raise RuntimeError("no COT market matched")
    return out


def load_previous(sid):
    p = os.path.join(DATA, sid + ".json")
    if os.path.exists(p):
        try:
            with open(p) as f:
                return json.load(f)
        except Exception:
            return None
    return None


def write_series(sid, label, unit, src, url, freq, pts, as_of, meta, kind="macro"):
    payload = {
        "id": sid, "nom": label, "unite": unit, "source_nom": src, "source_url": url,
        "frequence_native": freq, "kind": kind, "as_of": as_of,
        "points": pts[-1250:], "meta": meta,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "methode_percentile": "percentile_5y = 100 * (# valeurs <= derniere valeur) / n, sur les 1250 derniers points (environ 5 ans en quotidien). zscore_1y = (derniere - moyenne 250 pts) / ecart-type population 250 pts.",
    }
    with open(os.path.join(DATA, sid + ".json"), "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    return payload


def main():
    os.makedirs(DATA, exist_ok=True)
    written = []
    for sid, label, unit, src, url, freq, fred_id in SERIES:
        prev = load_previous(sid)
        try:
            pts = fred_series(fred_id, "pc1" if sid in ("cpi_us", "core_us") else None)
            if outlier(pts):
                raise RuntimeError("outlier rejected")
            as_of = pts[-1][0]
            payload = write_series(sid, label, unit, src, url, freq, pts, as_of, stats(pts))
            written.append(payload)
            failures[sid] = 0
        except Exception as e:
            failures[sid] = (prev or {}).get("meta", {}).get("failures", 0) + 1 if prev else 1
            if prev:
                prev.setdefault("meta", {})["failures"] = failures[sid]
                prev["meta"]["last_error"] = str(e)[:160]
                with open(os.path.join(DATA, sid + ".json"), "w") as f:
                    json.dump(prev, f, ensure_ascii=False, separators=(",", ":"))
                written.append(prev)
            print("FAIL %s: %s" % (sid, e), file=sys.stderr)

    # derived: 2s10s, 3m10s
    try:
        def pts_of(sid):
            with open(os.path.join(DATA, sid + ".json")) as f:
                return dict((d, v) for d, v in json.load(f)["points"])
        p10, p2, p3 = pts_of("us_10y"), pts_of("us_2y"), pts_of("us_3m")
        d2 = sorted([[d, round(p10[d] - p2[d], 3)] for d in p10 if d in p2])
        d3 = sorted([[d, round(p10[d] - p3[d], 3)] for d in p10 if d in p3])
        if d2:
            written.append(write_series("spread_2s10s", "2s10s", "pb", "Calcule (Treasury)",
                                        "https://fred.stlouisfed.org/series/T10Y2Y", "daily", d2, d2[-1][0], stats(d2)))
        if d3:
            written.append(write_series("spread_3m10s", "3m10s", "pb", "Calcule (Treasury)",
                                        "https://fred.stlouisfed.org/series/T10Y3M", "daily", d3, d3[-1][0], stats(d3)))
    except Exception as e:
        print("FAIL spreads: %s" % e, file=sys.stderr)

    # derived: net liquidity, units resolved from FRED metadata
    try:
        def units_bn(sid):
            q = urllib.parse.urlencode({"series_id": sid, "api_key": FRED_KEY, "file_type": "json"})
            raw = json.loads(get("https://api.stlouisfed.org/fred/series?" + q))
            u = (raw.get("seriess") or [{}])[0].get("units", "")
            if "Billion" in u:
                return 1.0
            if "Million" in u:
                return 0.001
            if "Trillion" in u:
                return 1000.0
            return None
        mw, mt, mr = units_bn("WALCL"), units_bn("WTREGEN"), units_bn("RRPONTSYD")
        if mw and mt and mr:
            def pts_of3(sid):
                with open(os.path.join(DATA, sid + ".json")) as f:
                    return dict((d, v) for d, v in json.load(f)["points"])
            w, t, r = pts_of3("fed_assets"), pts_of3("tga"), pts_of3("rrp")
            def lastdate(sid):
                with open(os.path.join(DATA, sid + ".json")) as f:
                    return json.load(f)["as_of"]
            fed_asof, tga_asof, rrp_asof = lastdate("fed_assets"), lastdate("tga"), lastdate("rrp")
            common = sorted(set(w) & set(t) & set(r))
            nl = [[k, round(w[k] * mw - t[k] * mt - r[k] * mr, 1)] for k in common]
            if len(nl) > 10:
                mnl = stats(nl)
                k0 = nl[-1][0]
                mnl["components"] = [
                    {"id": "fed_assets", "valeur_brute": w[k0], "unite_source": "M$", "facteur_vers_Md": mw, "contribution_Md": round(w[k0] * mw, 1), "as_of": fed_asof},
                    {"id": "tga", "valeur_brute": t[k0], "unite_source": "unite FRED", "facteur_vers_Md": mt, "contribution_Md": round(-t[k0] * mt, 1), "as_of": tga_asof},
                    {"id": "rrp", "valeur_brute": r[k0], "unite_source": "unite FRED", "facteur_vers_Md": mr, "contribution_Md": round(-r[k0] * mr, 1), "as_of": rrp_asof},
                ]
                mnl["formule"] = "net_liq = WALCL*%.3f - WTREGEN*%.3f - RRPONTSYD*%.3f (resultat en Md$)" % (mw, mt, mr)
                mnl["date_commune"] = k0
                written.append(write_series("net_liq", "Liquidite nette", "Md$",
                                            "Calcule (Fed + Treasury)", "https://fred.stlouisfed.org/series/WALCL",
                                            "weekly", nl, nl[-1][0], mnl))
        else:
            print("net_liq skipped: units unknown", file=sys.stderr)
    except Exception as e:
        print("FAIL net_liq: %s" % e, file=sys.stderr)

    # derived: contributions a la croissance du PIB (methode des depenses)
    try:
        def lvl(sid):
            with open(os.path.join(DATA, sid + ".json")) as f:
                return dict((d, v) for d, v in json.load(f)["points"])
        g = lvl("gdp")
        parts = [("Consommation", lvl("gdp_pce")), ("Investissement", lvl("gdp_inv")),
                 ("Depenses publiques", lvl("gdp_gov")), ("Exportations nettes", lvl("gdp_net"))]
        qs = sorted(set(g) & set(parts[0][1]) & set(parts[1][1]) & set(parts[2][1]) & set(parts[3][1]))
        rows = []
        for i in range(1, len(qs)):
            d0, d1 = qs[i-1], qs[i]
            dg = g[d1] - g[d0]
            if not dg:
                continue
            row = {"date": d1, "croissance_Md": round(dg, 1), "parts": []}
            for name, ser in parts:
                dx = ser[d1] - ser[d0]
                row["parts"].append({"nom": name, "variation_Md": round(dx, 1), "contribution_pct": round(100.0 * dx / dg, 1)})
            rows.append(row)
        if len(rows) > 4:
            payload = {"id": "gdp_contrib", "nom": "Contributions a la croissance du PIB", "unite": "% du PIB",
                       "source_nom": "BEA via FRED", "source_url": "https://fred.stlouisfed.org/series/GDP",
                       "frequence_native": "quarterly", "kind": "derive", "as_of": rows[-1]["date"],
                       "rows": rows[-12:], "methode": "contribution = variation du poste / variation du PIB nominal du trimestre",
                       "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
            with open(os.path.join(DATA, "gdp_contrib.json"), "w") as f:
                json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
            payload["points"] = [[r["date"], r["croissance_Md"]] for r in rows]
            written.append(payload)
    except Exception as e:
        print("FAIL gdp_contrib: %s" % e, file=sys.stderr)

    try:
        for c in build_cot():
            written.append(write_series(c["id"], "COT net " + c["id"][4:].upper(), "contrats",
                                        "CFTC", "https://publicreporting.cftc.gov/resource/6dca-aqww.json",
                                        "weekly", c["points"], c["as_of"], stats(c["points"]), kind="cot"))
    except Exception as e:
        failures["cot"] = 1
        print("FAIL cot: %s" % e, file=sys.stderr)

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "series": {},
        "failures": failures,
        "fred_key_present": bool(FRED_KEY),
    }
    for p in written:
        h = hashlib.sha256(json.dumps(p["points"][-30:], separators=(",", ":")).encode()).hexdigest()[:16]
        manifest["series"][p["id"]] = {"as_of": p["as_of"], "hash": h,
                                       "frequence_native": p["frequence_native"]}
    with open(os.path.join(DATA, "manifest.json"), "w") as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote %d series, manifest %d bytes" % (len(written), os.path.getsize(os.path.join(DATA, "manifest.json"))))


if __name__ == "__main__":
    main()
