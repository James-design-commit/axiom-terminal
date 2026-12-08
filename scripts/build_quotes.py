#!/usr/bin/env python3
"""Quote tape snapshot: Stooq CSV first, Yahoo chart as fallback.
Writes data/quotes.json with a true timestamp. Never marks delayed data as live.
"""
import csv, io, json, os, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept": "text/csv,application/json,*/*"}

SYMBOLS = [
    ("eurusd", "EUR/USD", "eurusd", "EURUSD=X"),
    ("gbpusd", "GBP/USD", "gbpusd", "GBPUSD=X"),
    ("usdjpy", "USD/JPY", "usdjpy", "USDJPY=X"),
    ("usdchf", "USD/CHF", "usdchf", "USDCHF=X"),
    ("usdcad", "USD/CAD", "usdcad", "USDCAD=X"),
    ("audusd", "AUD/USD", "audusd", "AUDUSD=X"),
    ("nzdusd", "NZD/USD", "nzdusd", "NZDUSD=X"),
    ("dxy", "DXY", "dx.f", "DX-Y.NYB"),
    ("xau", "Or", "xauusd", "GC=F"),
    ("spx", "SPX", "spx", "^GSPC"),
    ("ndx", "NDX", "ndx", "^NDX"),
    ("dji", "DJI", "^dji", "^DJI"),
    ("us10y", "US 10Y", "10usy.b", "^TNX"),
    ("wti", "WTI", "cl.f", "CL=F"),
    ("btc", "BTC", "btcusd", "BTC-USD"),
    ("eth", "ETH", "ethusd", "ETH-USD"),
    ("vix", "VIX", "^vix", "^VIX"),
    ("copper", "Cuivre", "hg.f", "HG=F"),
    ("bund10y", "Bund 10Y", "10dey.b", "^TMBMKDE-10Y"),
    ("us2y", "US 2Y", "2usy.b", "2YY=F"),
]


def get(url, timeout=20):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        if r.status != 200:
            raise RuntimeError("HTTP %s" % r.status)
        return r.read().decode("utf-8", "replace")


def stooq(sym):
    url = "https://stooq.com/q/l/?s=" + urllib.parse.quote(sym) + "&f=sd2t2ohlcv&h&e=csv"
    rows = list(csv.DictReader(io.StringIO(get(url))))
    if not rows:
        raise RuntimeError("empty stooq row")
    r = rows[0]
    last = float(r["Close"])
    op = float(r["Open"])
    if last <= 0:
        raise RuntimeError("bad close")
    return {"last": last, "prev": op, "ts": r.get("Date", "") + " " + r.get("Time", ""),
            "source": "Stooq", "source_url": "https://stooq.com/q/?s=" + sym}


def yahoo(sym):
    url = ("https://query2.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(sym)
           + "?interval=1d&range=5d")
    raw = json.loads(get(url))
    res = raw["chart"]["result"][0]
    q = (res["indicators"].get("quote") or [{}])[0]
    closes = [c for c in (q.get("close") or []) if c is not None]
    if closes:
        last = float(closes[-1])
        prev = float(closes[-2]) if len(closes) > 1 else last
    else:
        meta = res.get("meta") or {}
        mp = meta.get("regularMarketPrice")
        if mp is None:
            raise RuntimeError("empty yahoo series")
        last = float(mp)
        pc = meta.get("chartPreviousClose")
        prev = float(pc) if pc else last
    ts = datetime.fromtimestamp(res["meta"].get("regularMarketTime", 0), timezone.utc)
    return {"last": last, "prev": prev, "ts": ts.isoformat(timespec="minutes"),
            "source": "Yahoo", "source_url": "https://finance.yahoo.com/quote/" + sym}


BBK_URL = ("https://api.statistiken.bundesbank.de/rest/data/BBSIS/"
           "D.I.ZST.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A?format=csv&lang=en")


def bundesbank():
    """Bund 10Y yield, official Deutsche Bundesbank daily series."""
    txt = get(BBK_URL, timeout=30)
    vals = []
    for line in txt.splitlines():
        parts = line.split(",")
        if len(parts) < 2 or len(parts[0]) < 8 or parts[0][4] != "-":
            continue
        try:
            vals.append((parts[0], float(parts[1])))
        except ValueError:
            continue
    if not vals:
        raise RuntimeError("empty bundesbank series")
    last_d, last = vals[-1]
    prev = vals[-2][1] if len(vals) > 1 else last
    return {"last": last, "prev": prev, "ts": last_d + " 00:00",
            "source": "Bundesbank", "source_url": BBK_URL}


def fred_file(sid):
    """Use the daily FRED snapshot already stored in data/<sid>.json."""
    path = os.path.join(DATA, sid + ".json")
    with open(path, "r", encoding="utf-8") as f:
        raw = json.load(f)
    pts = raw.get("points") or []
    if not pts:
        raise RuntimeError("empty fred file")
    last_d, last = pts[-1]
    prev = pts[-2][1] if len(pts) > 1 else last
    return {"last": float(last), "prev": float(prev), "ts": str(last_d) + " 00:00",
            "source": raw.get("source_nom") or "FRED",
            "source_url": raw.get("source_url") or "https://fred.stlouisfed.org"}


def us2y_fred():
    return fred_file("us_2y")


def main():
    os.makedirs(DATA, exist_ok=True)
    out = []
    errors = []
    for sid, label, sq, yh in SYMBOLS:
        row = None
        chain = (stooq, yahoo)
        if sid == "bund10y":
            chain = (bundesbank, stooq, yahoo)
        elif sid == "us2y":
            chain = (us2y_fred, stooq, yahoo)
        for fn in chain:
            try:
                row = fn() if fn in (bundesbank, us2y_fred) else fn(sq if fn is stooq else yh)
                break
            except Exception as e:
                errors.append("%s/%s: %s" % (sid, fn.__name__, str(e)[:80]))
        if not row:
            time.sleep(0.12)
            continue
        chg = None
        if row["prev"]:
            chg = round((row["last"] - row["prev"]) / row["prev"] * 100, 2)
        out.append({"id": sid, "label": label, "last": row["last"],
                    "change_pct": chg, "as_of": row["ts"],
                    "source": row["source"], "source_url": row["source_url"]})
        time.sleep(0.12)
    if not out:
        print("no quote at all", file=sys.stderr)
        print(json.dumps(errors), file=sys.stderr)
        sys.exit(1)
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "mode": "snapshot",
        "delayed": True,
        "as_of": max(q["as_of"] for q in out),
        "quotes": out,
        "errors": errors,
    }
    with open(os.path.join(DATA, "quotes.json"), "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote %d/%d quotes" % (len(out), len(SYMBOLS)))
    if errors:
        print(json.dumps(errors), file=sys.stderr)


if __name__ == "__main__":
    main()
