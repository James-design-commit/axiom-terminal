import json, os, re, urllib.parse, urllib.request

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
APP = os.environ.get("ESTAT_APP_ID", "41436a7b96e69c129d5624470fb17255597c1d55")
BASE = "https://api.e-stat.go.jp/rest/3.0/app/json/"


def call(method, **params):
    params["appId"] = APP
    url = BASE + method + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def tables():
    doc = call("getStatsList", statsCode="00200573", limit="100")
    inf = doc.get("GET_STATS_LIST", {}).get("DATALIST_INF", {}).get("TABLE_INF", [])
    if isinstance(inf, dict):
        inf = [inf]
    out = []
    for t in inf:
        name = json.dumps(t.get("STATISTICS_NAME", ""), ensure_ascii=False)
        out.append((t.get("@id"), name))
    return out


def pick_tables():
    cands = []
    for tid, name in tables():
        m = re.search(r"(20\d\d)\u5e74\u57fa\u6e96", name)
        if m:
            cands.append((int(m.group(1)), tid))
    cands.sort(reverse=True)
    print("tables", cands, flush=True)
    return [c[1] for c in cands]


def meta(tid):
    doc = call("getMetaInfo", statsDataId=tid)
    objs = doc["GET_META_INFO"]["METADATA_INF"]["CLASS_INF"]["CLASS_OBJ"]
    if isinstance(objs, dict):
        objs = [objs]
    info = {}
    for o in objs:
        cls = o.get("CLASS", [])
        if isinstance(cls, dict):
            cls = [cls]
        info[o.get("@id")] = [(c.get("@id"), c.get("@name", "")) for c in cls]
    return info


def yoy_code(info):
    for code, name in info.get("tab", []):
        if "\u524d\u5e74\u540c\u6708\u6bd4" in name or "\u524d\u5e74\u6bd4" in name:
            return code, name
    return None, None


def area_code(info):
    for code, name in info.get("area", []):
        if "\u5168\u56fd" == name.strip():
            return code
    return info.get("area", [("00000", "")])[0][0]


def total_code(info):
    for code, name in info.get("cat01", []):
        if name.strip() in ("\u7dcf\u5408", "\u7dcf\u5408\uff08\u751f\u9bae\u98df\u54c1\u3092\u9664\u304f\uff09"):
            return code
    return "0001"


def norm_time(t):
    t = str(t)
    d = re.sub(r"\D", "", t)
    if len(d) >= 6:
        return "%s-%s-01" % (d[0:4], d[4:6])
    return None


def series(tid):
    inf = meta(tid)
    tab, tabname = yoy_code(inf)
    if not tab:
        print("no yoy axis in", tid, flush=True)
        return None
    ar = area_code(inf)
    cat = total_code(inf)
    doc = call("getStatsData", statsDataId=tid, cdTab=tab, cdCat01=cat, cdArea=ar,
               cdTimeFrom="2021-01", limit="1000")
    vals = doc.get("GET_STATS_DATA", {}).get("STATISTICAL_DATA", {}).get("DATA_INF", {}).get("VALUE", [])
    if isinstance(vals, dict):
        vals = [vals]
    pts = []
    for v in vals:
        p = norm_time(v.get("@time"))
        raw = v.get("$")
        if not p or raw in (None, "", "-"):
            continue
        try:
            pts.append([p, round(float(raw), 3)])
        except ValueError:
            continue
    print(tid, tabname, "cat", cat, "area", ar, "pts", len(pts),
          pts[-1] if pts else None, flush=True)
    pts.sort()
    return pts


def main():
    for tid in pick_tables():
        pts = series(tid)
        if not pts or pts[-1][0] < "2026-01-01":
            continue
        payload = {"id": "cpi_jp", "nom": "Japon", "unite": "%",
                   "frequence_native": "mensuelle", "as_of": pts[-1][0],
                   "source": "e-Stat / Statistics Bureau of Japan",
                   "source_url": "https://www.e-stat.go.jp/",
                   "note": "variation sur un an, ensemble des menages", "points": pts}
        with open(os.path.join(DATA, "cpi_jp.json"), "w") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        print("cpi_jp", payload["as_of"], len(pts), flush=True)
        return
    print("aucune table 2026", flush=True)


if __name__ == "__main__":
    main()
