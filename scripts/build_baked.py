#!/usr/bin/env python3
"""v24 - recalcule les instruments disponibles (Yahoo puis Stooq), conserve les
autres valeurs datees, et regenere le bloc axiom-baked + data/chart/*.json."""
import csv, io, json, os, re, sys, time, urllib.request, urllib.parse
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
CHARTS = os.path.join(DATA, "chart")
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36"}

LEGS = {"EUR":"EURUSD=X","GBP":"GBPUSD=X","JPY":"USDJPY=X","CHF":"USDCHF=X","CAD":"USDCAD=X","AUD":"AUDUSD=X","NZD":"NZDUSD=X"}
OTHER = {"XAUUSD":"GC=F","BTCUSD":"BTC-USD","ETHUSD":"ETH-USD","DXY":"DX-Y.NYB","SPX":"^GSPC","NDX":"^NDX","DJI":"^DJI","RUT":"^RUT","STOXX":"^STOXX","GDAXI":"^GDAXI","FCHI":"^FCHI","FTSE":"^FTSE","N225":"^N225"}
STOOQ = {"EURUSD=X":"eurusd","GBPUSD=X":"gbpusd","USDJPY=X":"usdjpy","USDCHF=X":"usdchf","USDCAD=X":"usdcad","AUDUSD=X":"audusd","NZDUSD=X":"nzdusd"}
KEYS = ["AUDCAD","AUDCHF","AUDJPY","AUDNZD","AUDUSD","BTCUSD","CADCHF","CADJPY","CHFJPY","DJI","DXY","ETHUSD","EURAUD","EURCAD","EURCHF","EURGBP","EURJPY","EURNZD","EURUSD","FCHI","FTSE","GBPAUD","GBPCAD","GBPCHF","GBPJPY","GBPNZD","GBPUSD","GDAXI","N225","NDX","NZDCAD","NZDCHF","NZDJPY","NZDUSD","RUT","SPX","STOXX","USDCAD","USDCHF","USDJPY","XAUUSD"]

def get(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")

def safe(sym):
    return re.sub(r"[^A-Za-z0-9]", "_", sym)

def from_rows(rows):
    raw = {"chart": {"result": [{"timestamp": [x[0] for x in rows],
            "indicators": {"quote": [{"open": [x[1] for x in rows], "high": [x[2] for x in rows],
                                      "low": [x[3] for x in rows], "close": [x[4] for x in rows]}]}}]}}
    return {"raw": raw, "rows": rows}

def yahoo(sym):
    url = "https://query2.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(sym) + "?range=2y&interval=1d"
    raw = json.loads(get(url))
    res = raw["chart"]["result"][0]
    q = res["indicators"]["quote"][0]
    rows = []
    for i, t in enumerate(res.get("timestamp") or []):
        o, h, l, c = q["open"][i], q["high"][i], q["low"][i], q["close"][i]
        if None in (o, h, l, c) or (h == l == c == o):
            continue
        rows.append([int(t), float(o), float(h), float(l), float(c)])
    if len(rows) < 60:
        raise RuntimeError("court")
    return from_rows(rows)

def stooq(sym):
    sq = STOOQ.get(sym)
    if not sq:
        raise RuntimeError("pas de repli")
    txt = get("https://stooq.com/q/d/l/?s=" + urllib.parse.quote(sq) + "&i=d")
    rows = []
    for r in csv.DictReader(io.StringIO(txt)):
        try:
            dt = datetime.strptime(r["Date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            o, h, l, c = float(r["Open"]), float(r["High"]), float(r["Low"]), float(r["Close"])
        except Exception:
            continue
        if o and c:
            rows.append([int(dt.timestamp()), o, h, l, c])
    if len(rows) < 60:
        raise RuntimeError("court")
    return from_rows(rows)

def chart(sym):
    for fn in (yahoo, stooq):
        for attempt in range(2):
            try:
                return fn(sym)
            except Exception as e:
                if attempt == 0:
                    time.sleep(2)
                else:
                    print("source %s %s: %s" % (fn.__name__, sym, str(e)[:70]), file=sys.stderr)
    return None

def atr(rows, n=14):
    trs = []
    for i in range(1, len(rows)):
        h, l, pc = rows[i][2], rows[i][3], rows[i - 1][4]
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    return sum(trs[-n:]) / float(n)

def metrics(rows, dec):
    closes = [r[4] for r in rows]
    c = closes[-1]
    chg = (c / closes[-2] - 1) * 100 if len(closes) > 1 else 0
    m1 = (c / closes[-22] - 1) * 100 if len(closes) > 22 else 0
    a = atr(rows)
    used = (rows[-1][2] - rows[-1][3]) / a * 100 if a else 0
    hist = []
    for i in range(max(15, len(rows) - 250), len(rows)):
        hist.append(atr(rows[max(0, i - 15):i + 1]))
    pctl = 100.0 * sum(1 for x in hist if x <= a) / len(hist) if hist else 50
    lows = [r[3] for r in rows[-250:]]
    highs = [r[2] for r in rows[-250:]]
    wk = (c - min(lows)) / (max(highs) - min(lows)) * 100 if max(highs) > min(lows) else 50
    return {"c": round(c, 10), "chg": round(chg, 3), "atr": round(a, 8),
            "used": round(used, 1), "left": round(max(0, 100 - used), 1),
            "up": round(c + a, 10), "down": round(c - a, 10), "wk": round(wk, 0),
            "pctl": int(round(pctl)), "m1": round(m1, 1), "dec": dec,
            "sp": [round(x, 6) for x in closes[-60:]]}

def cross_rows(a, b):
    da = {r[0]: r for r in a}
    db = {r[0]: r for r in b}
    out = []
    for t in sorted(set(da) & set(db)):
        x, y = da[t], db[t]
        if y[1] == 0 or y[4] == 0:
            continue
        out.append([t, x[1] / y[1], x[2] / y[2], x[3] / y[3], x[4] / y[4]])
    return out

def main():
    os.makedirs(CHARTS, exist_ok=True)
    html_path = os.path.join(ROOT, "index.html")
    html = open(html_path, encoding="utf-8").read()
    m = re.search(r'<script id="axiom-baked"[^>]*>([\s\S]*?)</script>', html)
    if not m:
        raise RuntimeError("bloc axiom-baked introuvable")
    prev = json.loads(m.group(1))
    base, others, charts = {}, {}, {}
    for c, sym in LEGS.items():
        r = chart(sym)
        if r:
            base[c] = r
            charts[sym] = r
    for k, sym in OTHER.items():
        r = chart(sym)
        if r:
            others[k] = r
            charts[sym] = r
    instruments = {}
    last_ts = 0
    for c in base:
        rows = base[c]["rows"]
        if c in ("EUR", "GBP", "AUD", "NZD"):
            key, rr = c + "USD", rows
        else:
            key, rr = "USD" + c, [[t, 1/o, 1/h, 1/l, 1/cl] for t, o, h, l, cl in rows if o and h and l and cl]
        instruments[key] = metrics(rr, 3 if c == "JPY" else 5)
        last_ts = max(last_ts, rows[-1][0])
    for k in others:
        instruments[k] = metrics(others[k]["rows"], 2)
        last_ts = max(last_ts, others[k]["rows"][-1][0])
    for k in KEYS:
        if k in instruments:
            continue
        b, q = k[:3], k[3:]
        if b in base and q in base:
            instruments[k] = metrics(cross_rows(base[b]["rows"], base[q]["rows"]), 3 if q == "JPY" else 5)
    ordered = {}
    for k in KEYS:
        if k in instruments:
            ordered[k] = instruments[k]
        elif k in prev.get("i", {}):
            ordered[k] = prev["i"][k]
        else:
            raise RuntimeError("instrument absent: " + k)
    refreshed = sum(1 for k in KEYS if k in instruments)
    as_of = datetime.fromtimestamp(last_ts, timezone.utc).strftime("%Y-%m-%d") if last_ts else prev.get("as_of")
    payload = {"as_of": as_of, "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "i": ordered}
    for sym, data in charts.items():
        with open(os.path.join(CHARTS, safe(sym) + ".json"), "w") as f:
            json.dump(data["raw"], f, separators=(",", ":"))
    blob = "<script id=\"axiom-baked\" type=\"application/json\">" + json.dumps(payload, separators=(",", ":")) + "</script>"
    new, n = re.subn(r'<script id="axiom-baked"[^>]*>[\s\S]*?</script>', lambda x: blob, html)
    if n == 0:
        raise RuntimeError("bloc introuvable")
    open(html_path, "w", encoding="utf-8").write(new)
    print("baked %d/%d recalcules, %d conserves, as_of %s, %d blocs" % (refreshed, len(KEYS), len(KEYS) - refreshed, as_of, n))

if __name__ == "__main__":
    main()
