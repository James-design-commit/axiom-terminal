#!/usr/bin/env python3
"""Collecte serveur des flux RSS -> data/news.json (aucun CORS navigateur)."""
import json, os, re, sys, urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import xml.etree.ElementTree as ET

ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA=os.path.join(ROOT,"data")
UA={"User-Agent":"Mozilla/5.0 axiom-news/1.0"}
FEEDS=[("https://think.ing.com/rss/","ING"),("https://investinglive.com/feed/","investingLive"),
       ("https://www.poundsterlinglive.com/news?format=feed&type=rss","Pound Sterling"),
       ("https://news.google.com/rss/search?q=site%3Amufgresearch.com&hl=en-US&gl=US&ceid=US%3Aen","MUFG"),
       ("https://www.fxstreet.com/rss/news","FXStreet"),
       ("https://www.bing.com/news/search?q=site%3Afxstreet.com&format=RSS","FXStreet"),
       ("https://www.financialjuice.com/feed.ashx?xy=rss","FinancialJuice")]

def get(u):
    req=urllib.request.Request(u,headers=UA)
    with urllib.request.urlopen(req,timeout=25) as r:
        return r.read()

def text(el,tag):
    x=el.find(tag)
    return (x.text or "").strip() if x is not None and x.text else ""

def main():
    os.makedirs(DATA,exist_ok=True)
    items=[]; fails=[]
    for url,src in FEEDS:
        try:
            root=ET.fromstring(get(url))
            for it in root.iter("item"):
                title=re.sub(r"\s+"," ",text(it,"title"))
                link=text(it,"link")
                if not title or not link: continue
                pub=text(it,"pubDate")
                try: iso=parsedate_to_datetime(pub).astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00","Z")
                except Exception: iso=None
                desc=re.sub(r"<[^>]*>"," ",text(it,"description"))
                desc=re.sub(r"\s+"," ",desc).strip()[:400]
                items.append({"s":src,"title":title,"link":link,"pubDate":iso,"description":desc})
        except Exception as e:
            fails.append("%s: %s"%(src,str(e)[:120]))
    seen=set(); out=[]
    for i in items:
        k=i["link"] or i["title"][:80]
        if k in seen: continue
        seen.add(k); out.append(i)
    out.sort(key=lambda x:x.get("pubDate") or "",reverse=True)
    payload={"updated":datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00","Z"),
             "count":len(out),"failures":fails,"items":out[:250]}
    with open(os.path.join(DATA,"news.json"),"w") as f: json.dump(payload,f,ensure_ascii=False,separators=(",",":"))
    print("news %d items, %d flux en echec"%(len(out),len(fails)))
    if fails: print(json.dumps(fails),file=sys.stderr)

if __name__=="__main__": main()
