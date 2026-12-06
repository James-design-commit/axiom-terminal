import json, os, re, urllib.parse, urllib.request

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
APP = os.environ.get("ESTAT_APP_ID", "41436a7b96e69c129d5624470fb17255597c1d55")
BASE = "https://api.e-stat.go.jp/rest/3.0/app/json/"
TABLES = ["0004052037", "0003427113"]


def get(method, **params):
    params["appId"] = APP
    url = BASE + method + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def time_map(tid):
    doc = get("getMetaInfo", statsDataId=tid)
    objs = doc["GET_META_INFO"]["METADATA_INF"]["CLASS_INF"]["CLASS_OBJ"]
    if isinstance(objs, dict):
        objs = [objs]
    for o in objs:
        key = o.get("@id") or o.get("@code")
        if key != "time":
            continue
        cls = o.get("CLASS", [])
        if isinstance(cls, dict):
            cls = [cls]
        m = {}
        for c in cls:
            code = c.get("@code") or c.get("@id")
            name = c.get("@name", "")
            g = re.search(r"(\d{4})\D+(\d{1,2})", name)
            if code and g:
                m[str(code)] = "%s-%02d-01" % (g.group(1), int(g.group(2)))
        return m
    return {}


def main():
    for tid in TABLES:
        try:
            tm = time_map(tid)
            doc = get("getStatsData", statsDataId=tid, cdTab="3", cdCat01="0001",
                      cdArea="00000", limit="1200")
        except Exception as e:
            print(tid, "erreur", repr(e), flush=True)
            continue
        vals = doc.get("GET_STATS_DATA", {}).get("STATISTICAL_DATA", {}).get("DATA_INF", {}).get("VALUE", [])
        if isinstance(vals, dict):
            vals = [vals]
        pts = []
        for v in vals:
            p = tm.get(str(v.get("@time")))
            raw = v.get("$")
            if not p or raw in (None, "", "-"):
                continue
            try:
                pts.append([p, round(float(raw), 3)])
            except ValueError:
                continue
        pts.sort()
        print(tid, "pts", len(pts), pts[-1] if pts else None, flush=True)
        if not pts or pts[-1][0] < "2026-01-01" or len(pts) < 13:
            continue
        payload = {"id": "cpi_jp", "nom": "Japon", "unite": "%",
                   "frequence_native": "mensuelle", "as_of": pts[-1][0],
                   "source": "e-Stat (Statistics Bureau of Japan)",
                   "source_url": "https://www.e-stat.go.jp/",
                   "note": "variation sur un an, ensemble des menages", "points": pts}
        with open(os.path.join(DATA, "cpi_jp.json"), "w") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        print("cpi_jp", payload["as_of"], len(pts), flush=True)
        return
    print("aucune table 2026", flush=True)


if __name__ == "__main__":
    main()
