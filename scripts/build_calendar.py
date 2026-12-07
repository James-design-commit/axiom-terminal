#!/usr/bin/env python3
"""Economic calendar: live releases from ShowMyTrades + 45-day archive.
Stdlib only. Writes data/calendar.json (week) and data/calendar_past.json (archive)."""
import hashlib, json, os, re, sys, urllib.request
from datetime import datetime, timezone, timedelta
from html import unescape

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATA = os.path.join(ROOT, "data")
INDEX = os.path.join(ROOT, "index.html")
PAST = os.path.join(DATA, "calendar_past.json")
OUT = os.path.join(DATA, "calendar.json")

CCY = ["USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF"]
SMT = ("https://showmytrades.com/api/public/calendar/v1?currency=" + ",".join(CCY)
       + "&impact=low,medium,high&days=7")
FF = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
IMP = {"high": "High", "medium": "Medium", "low": "Low"}
CMAP = {"AU": "AUD", "DE": "EUR", "FR": "EUR", "EU": "EUR", "GB": "GBP", "JP": "JPY",
        "CA": "CAD", "CH": "CHF", "US": "USD", "NZ": "NZD", "IT": "EUR", "ES": "EUR",
        "NL": "EUR", "BE": "EUR", "AT": "EUR", "IE": "EUR", "PT": "EUR", "FI": "EUR", "GR": "EUR"}


def fetch_json(url, timeout=40):
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (compatible; axiom-terminal/2.0)",
        "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def strip_tags(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    return unescape(s).replace("\xa0", " ").strip()


def pdate(s):
    try:
        return datetime.fromisoformat((s or "").replace("Z", "+00:00"))
    except Exception:
        return None


def parse_history(html):
    i = html.find('id="calPast"')
    if i < 0:
        return []
    j = html.find("</table>", i)
    seg = html[i:j]
    items, day, seen = [], None, set()
    for kind, body in re.findall(r'<tr class="(daysep|calrow)"(.*?)</tr>', seg, re.S):
        if kind == "daysep":
            m = re.search(r"<td[^>]*>(.*?)</td>", body, re.S)
            day = strip_tags(m.group(1)) if m else None
            continue
        if not day:
            continue
        md = re.search(r"(\d+)\s+(NOV|D[ÉE]C)", day)
        if not md:
            continue
        dd = int(md.group(1))
        mo = 11 if md.group(2).startswith("N") else 12
        tm = re.search(r'class="tm">([^<]*)</td>', body)
        if not tm:
            continue
        t = tm.group(1).strip()
        tds = re.findall(r"<td[^>]*>(.*?)</td>", body, re.S)
        if len(tds) < 7:
            continue
        imp = re.search(r'data-imp="(\d)"', body)
        cc = re.search(r'data-cc="([^"]+)"', body)
        ev = tds[3]
        b = re.search(r"<b[^>]*>(.*?)</b>", ev, re.S)
        sp = re.search(r"<span>(.*?)</span>", ev, re.S)
        title = strip_tags(b.group(1)) if b else strip_tags(ev)
        period = strip_tags(sp.group(1)) if sp else ""
        vals = [strip_tags(x) for x in tds[4:7]]
        vals = ["" if v in ("—", "-", "") else v for v in vals]
        iso = "2026-%02d-%02dT%s:00-05:00" % (mo, dd, t)
        code = cc.group(1) if cc else ""
        ccy = CMAP.get(code, code)
        eid = "h-" + iso[:16].replace("-", "").replace(":", "").replace("T", "") + "-" + ccy + "-" + re.sub(r"[^a-z0-9]+", "-", title.lower())[:40]
        if eid in seen:
            continue
        seen.add(eid)
        items.append({
            "id": eid, "title": title, "ccy": ccy, "country": code, "date": iso,
            "impact": {"1": "Low", "2": "Medium", "3": "High"}.get(imp.group(1) if imp else "1", "Low"),
            "forecast": vals[1], "previous": vals[2], "actual": vals[0],
            "period": period, "status": "released" if vals[0] else "past", "src": "archive"})
    return items


def from_smt(e):
    return {
        "id": e.get("id") or "",
        "title": re.sub(r"\s+", " ", e.get("title") or "").strip(),
        "ccy": e.get("currency") or "",
        "country": e.get("currency") or "",
        "date": e.get("time") or "",
        "impact": IMP.get((e.get("impact") or "").lower(), "Low"),
        "forecast": str(e.get("forecast") or ""),
        "previous": str(e.get("previous") or ""),
        "actual": str(e.get("actual") or ""),
        "period": e.get("period") or "",
        "status": e.get("status") or "",
        "src": "showmytrades",
    }


def from_ff(it):
    iso = it.get("date") or ""
    return {
        "id": "ff-" + re.sub(r"[^a-z0-9]+", "-", (it.get("title") or "").lower())[:40] + "-" + iso[:16].replace("-", "").replace(":", ""),
        "title": it.get("title") or "", "ccy": it.get("country") or "", "country": it.get("country") or "",
        "date": iso, "impact": it.get("impact") or "Low",
        "forecast": it.get("forecast") or "", "previous": it.get("previous") or "",
        "actual": "", "period": "", "status": "", "src": "forexfactory",
    }


def sig(items):
    return json.dumps([{k: v for k, v in i.items()} for i in items], ensure_ascii=False, sort_keys=True)


def main():
    now = datetime.now(timezone.utc)
    failures, degraded, source, source_url = [], False, "ShowMyTrades", "https://showmytrades.com/tools/economic-calendar"
    week, lo, hi = [], None, None
    try:
        d = fetch_json(SMT)
        week = [from_smt(e) for e in d.get("events", []) if e.get("currency") in CCY]
        lo, hi = d.get("from"), d.get("to")
        if not week:
            raise RuntimeError("empty calendar")
    except Exception as e:
        failures.append("ShowMyTrades: " + str(e)[:140])
        degraded = True
        source, source_url = "ForexFactory", "https://www.forexfactory.com/calendar"
        try:
            raw = fetch_json(FF)
            week = [from_ff(it) for it in raw if it.get("country") in CCY]
        except Exception as e2:
            failures.append("ForexFactory: " + str(e2)[:140])

    safe = [i for i in week if i.get("date") and pdate(i["date"])]
    safe.sort(key=lambda x: x["date"])

    past = []
    if os.path.exists(PAST):
        try:
            past = json.load(open(PAST, encoding="utf-8")).get("items", [])
        except Exception:
            past = []
    arch = parse_history(open(INDEX, encoding="utf-8").read()) if os.path.exists(INDEX) else []

    idx = {}
    for p in arch + past:
        if p.get("id"):
            idx[p["id"]] = p
    for it in safe:
        dt = pdate(it["date"])
        if dt and dt < now - timedelta(hours=2):
            idx[it["id"]] = it
    cut = now - timedelta(days=45)
    past = [p for p in idx.values() if (pdate(p.get("date")) or now) >= cut]
    past.sort(key=lambda x: x.get("date") or "")

    payload = {
        "id": "calendar", "generated_at": now.isoformat(timespec="seconds"),
        "source": source, "source_url": source_url,
        "timezone": "America/Port-au-Prince",
        "window": {"from": lo, "to": hi},
        "count": len(safe), "actuals": sum(1 for i in safe if i.get("actual")),
        "degraded": degraded, "failures": failures,
        "items": safe,
    }
    past_payload = {"generated_at": payload["generated_at"], "count": len(past), "items": past}
    state = hashlib.sha1((sig(safe) + "|" + sig(past)).encode("utf-8")).hexdigest()[:16]
    payload["state"] = state

    old = None
    if os.path.exists(OUT):
        try:
            old = json.load(open(OUT, encoding="utf-8"))
        except Exception:
            old = None
    if old and old.get("state") == state and old.get("source") == source:
        print("calendar unchanged (%d week, %d past, %d actuals)" % (len(safe), len(past), payload["actuals"]))
        return
    oldpast = None
    if os.path.exists(PAST):
        try:
            oldpast = json.load(open(PAST, encoding="utf-8")).get("items", [])
        except Exception:
            oldpast = None
    if oldpast is None or sig(oldpast) != sig(past):
        with open(PAST, "w", encoding="utf-8") as f:
            json.dump(past_payload, f, ensure_ascii=False, separators=(",", ":"))
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote %d week events (%d with actual), %d archived, source %s%s" % (
        len(safe), payload["actuals"], len(past), source, " DEGRADED" if degraded else ""))


if __name__ == "__main__":
    main()
