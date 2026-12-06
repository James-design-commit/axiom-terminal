import json, os, re, urllib.request

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
URL = "https://www.stats.govt.nz/topics/consumers-price-index"
MON = {"Mar": 3, "Jun": 6, "Sept": 9, "Dec": 12}


def main():
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        html = r.read().decode("utf-8", "replace")
    pat = re.compile(
        r">\s*(Jun|Mar|Sept|Dec)-(\d{2})\s*</t[dh]>\s*<t[dh][^>]*>\s*(-?[\d.]+)\s*</t[dh]>\s*<t[dh][^>]*>\s*(-?[\d.]+)",
        re.I)
    seen = {}
    for m in pat.finditer(html):
        q, yy, _qoq, ann = m.group(1).capitalize(), m.group(2), m.group(3), m.group(4)
        key = "20%s-%02d-01" % (yy, MON.get(q, 0))
        if MON.get(q):
            seen[key] = round(float(ann), 3)
    pts = sorted([[k, v] for k, v in seen.items()])
    print("points", len(pts), pts[-1] if pts else None, flush=True)
    if len(pts) < 8 or pts[-1][0] < "2026-01-01":
        print("parsing insuffisant, fichier conserve", flush=True)
        return
    payload = {"id": "cpi_nz", "nom": "Nouvelle-Zelande", "unite": "%",
               "frequence_native": "trimestrielle", "as_of": pts[-1][0],
               "source": "Stats NZ (CPI)", "source_url": URL,
               "note": "variation sur un an, tous groupes", "points": pts}
    with open(os.path.join(DATA, "cpi_nz.json"), "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print("cpi_nz", payload["as_of"], len(pts), flush=True)


if __name__ == "__main__":
    main()
