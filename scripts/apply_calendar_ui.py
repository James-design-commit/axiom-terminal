#!/usr/bin/env python3
"""Idempotent patch: live economic calendar in index.html (calv4)."""
import os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
INDEX = os.path.join(ROOT, "index.html")
NEW = r'''<script>
/* calv4 */
(function(){
  var IMP={High:3,Medium:2,Low:1};
  var FLAG={USD:"🇺🇸",EUR:"🇪🇺",GBP:"🇬🇧",JPY:"🇯🇵",CHF:"🇨🇭",CAD:"🇨🇦",AUD:"🇦🇺",NZD:"🇳🇿",CNY:"🇨🇳"};
  var LIVE="https://showmytrades.com/api/public/calendar/v1?currency=USD,EUR,GBP,JPY,AUD,NZD,CAD,CHF&impact=low,medium,high&days=7";
  function $(s){return document.querySelector(s);}
  function $$(s,r){return [].slice.call((r||document).querySelectorAll(s));}
  function esc(s){return String(s==null?"":s).replace(/[&<>]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;"}[c];});}
  function dkey(d){return d.toLocaleDateString("en-CA",{timeZone:"America/Port-au-Prince"});}
  function dayLabel(d){return d.toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"short"}).toUpperCase();}
  function hhmm(d){return d.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Port-au-Prince"});}
  function hhmmss(d){return d.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/Port-au-Prince"});}
  function shortDate(d){return d.toLocaleDateString("fr-FR",{day:"numeric",month:"short"}).replace(".","");}
  function ccyOf(it){return it.ccy||it.country||"";}
  function row(it,now){
    var d=new Date(it.date);
    var imp=IMP[it.impact]||1, act=it.actual||"", ccy=ccyOf(it), t=d.getTime();
    var pend=!act && t<now-60000 && t>now-3*3600000 && imp>=2;
    var col=imp===3?"#ff5d6e":imp===2?"#f2b544":"#4b5563";
    var tip=act&&it.forecast?" title=\"publié "+esc(act)+" · prévu "+esc(it.forecast)+"\"":"";
    return '<tr class="calrow" data-imp="'+imp+'" data-cc="'+esc(ccy)+'">'
      +'<td class="tm">'+hhmm(d)+'</td>'
      +'<td style="text-align:left"><span class="ccell"><span class="fl">'+(FLAG[ccy]||"")+'</span>'+esc(ccy)+'</span></td>'
      +'<td style="text-align:left"><span class="imp" style="background:'+col+';box-shadow:0 0 8px '+col+'55"></span></td>'
      +'<td class="ev"><b>'+esc(it.title)+'</b>'+(it.period?'<span>'+esc(it.period)+'</span>':'')+'</td>'
      +'<td style="text-align:right;font-family:var(--mono)"'+tip+'>'+(act?'<b style="color:var(--grn);font-weight:600">'+esc(act)+'</b>':(pend?'<span style="color:#f2b544">attente</span>':'<span style="color:var(--dim)">—</span>'))+'</td>'
      +'<td style="text-align:right;font-family:var(--mono);color:var(--muted)">'+(it.forecast?esc(it.forecast):"—")+'</td>'
      +'<td style="text-align:right;font-family:var(--mono);color:var(--dim)">'+(it.previous?esc(it.previous):"—")+'</td></tr>';
  }
  function fill(table,items,now){
    var tb=table&&table.querySelector("tbody"); if(!tb)return;
    var html="",last="";
    for(var i=0;i<items.length;i++){
      var it=items[i], d=new Date(it.date), k=dkey(d);
      if(k!==last){html+='<tr class="daysep"><td colspan="7">'+dayLabel(d)+'</td></tr>';last=k;}
      html+=row(it,now);
    }
    tb.innerHTML=html||'<tr><td colspan="7" style="color:var(--dim);padding:14px">aucun événement</td></tr>';
  }
  var week=null, past=[], liveAt=0, lastSig="";
  function allItems(){
    var a=(week&&week.items?week.items:[]).slice();
    for(var i=0;i<past.length;i++)a.push(past[i]);
    return a;
  }
  function dedupe(items){
    var seen={},out=[];
    for(var i=0;i<items.length;i++){var it=items[i],k=it.id||(it.title+"|"+it.date);if(!seen[k]){seen[k]=1;out.push(it);}}
    return out;
  }
  function applyFilter(){
    var on=$(".tab[data-imp].on"), imp=on?on.getAttribute("data-imp"):"all";
    var cc=$("#ccsel")?$("#ccsel").value:"all";
    var need=imp==="all"?0:(+imp||0);
    ["#calWeek","#calPast"].forEach(function(sel){
      var tb=$(sel); if(!tb)return;
      $$("tr",tb).forEach(function(tr){
        if(!tr.dataset.imp)return;
        var ok=((!need)||((+tr.dataset.imp||0)>=need))&&(cc==="all"||tr.dataset.cc===cc);
        tr.style.display=ok?"":"none";
      });
      var seps=tb.querySelectorAll("tr.daysep");
      for(var i=0;i<seps.length;i++){
        var sp=seps[i],nx=sp.nextElementSibling,any=false;
        while(nx&&!nx.classList.contains("daysep")){if(nx.style.display!=="none"&&nx.classList.contains("calrow"))any=true;nx=nx.nextElementSibling;}
        sp.style.display=any?"":"none";
      }
    });
  }
  function stamp(){
    var t=$("#calWeek"); if(!t)return;
    var st=document.getElementById("calstamp");
    if(!st){st=document.createElement("div");st.id="calstamp";st.style.cssText="font-family:var(--mono);font-size:10px;color:var(--dim);padding:6px 2px";var host=(t&&t.parentNode)||document.body;host.insertBefore(st,host.firstChild);}
    var g=week&&week.generated_at?new Date(week.generated_at):null;
    var line="données "+(g?hhmmss(g):"—")+" · "+((week&&week.source)||"ShowMyTrades")+" · rafraîchi toutes les 30 s"+(liveAt?" · direct "+hhmmss(new Date(liveAt)):"");
    if(week&&week.degraded)line+=" · source de secours";
    st.textContent=line;
  }
  function startToday(){var t=Date.now()-5*3600000;return Math.floor(t/86400000)*86400000+5*3600000;}
  function render(){
    var t=$("#calWeek"),p=$("#calPast"); if(!t)return;
    var items=dedupe(allItems()).sort(function(a,b){return new Date(a.date)-new Date(b.date);});
    var now=Date.now();
    var day0=startToday();
    var fut=items.filter(function(i){return new Date(i.date).getTime()>=day0;});
    var old=items.filter(function(i){return new Date(i.date).getTime()<day0;}).reverse();
    fill(t,fut,now); fill(p,old.slice(0,700),now);
    applyFilter(); stamp();
    var cnt=document.getElementById("calcnt");
    if(cnt){var pub=fut.filter(function(i){return i.actual;}).length;cnt.textContent=fut.length+" événements cette semaine · "+pub+" publiés";}
    var tw=$("#tabWeek"),tp=$("#tabPast");
    if(tw&&fut.length)tw.textContent="Semaine · "+shortDate(new Date(fut[0].date))+" → "+shortDate(new Date(fut[fut.length-1].date))+" · "+((week&&week.source)||"ShowMyTrades");
    if(tp&&old.length)tp.textContent="Mois écoulé · "+shortDate(new Date(old[old.length-1].date))+" → "+shortDate(new Date(old[0].date));
  }
  function getJSON(url){
    return fetch(url,{cache:"no-store"}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json();});
  }
  function loadWeek(){
    getJSON("data/calendar.json?_="+Date.now()).then(function(d){
      var s=JSON.stringify(d.items||[]);
      week=d;
      if(s!==lastSig){lastSig=s;render();}else{stamp();}
    }).catch(function(){});
  }
  function loadPast(){
    getJSON("data/calendar_past.json?_="+Date.now()).then(function(d){past=d.items||[];render();}).catch(function(){});
  }
  function fromSmt(e){
    var m={high:"High",medium:"Medium",low:"Low"};
    return {id:e.id,title:(e.title||"").replace(/\s+/g," ").trim(),ccy:e.currency,country:e.currency,date:e.time,impact:m[(e.impact||"").toLowerCase()]||"Low",forecast:e.forecast||"",previous:e.previous||"",actual:e.actual||"",period:e.period||"",status:e.status||"",src:"showmytrades"};
  }
  function pollLive(){
    if(document.hidden)return;
    fetch(LIVE,{cache:"no-store"}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json();}).then(function(d){
      if(!week||!d||!d.events)return;
      var map={},changed=false;
      d.events.forEach(function(e){map[e.id]=e;});
      week.items=week.items||[];
      week.items.forEach(function(it){
        var e=map[it.id]; if(!e)return;
        ["actual","forecast","previous","status"].forEach(function(k){
          var v=(e[k]===null||e[k]===undefined)?"":String(e[k]);
          if(v&&v!==(it[k]||"")){it[k]=v;changed=true;}
        });
      });
      var have={}; week.items.forEach(function(it){have[it.id]=1;});
      d.events.forEach(function(e){if(!have[e.id]){week.items.push(fromSmt(e));changed=true;}});
      liveAt=Date.now();
      if(changed){lastSig="";render();}else{stamp();}
    }).catch(function(){});
  }
  document.addEventListener("click",function(e){
    var t=e.target&&e.target.closest?e.target.closest(".tab[data-imp]"):null;
    if(t)setTimeout(applyFilter,0);
  },true);
  document.addEventListener("change",function(e){
    if(e.target&&e.target.id==="ccsel")setTimeout(applyFilter,0);
  },true);
  function boot(){
    if(!document.getElementById("calWeek"))return;
    loadPast(); loadWeek();
    setInterval(loadWeek,30000);
    setInterval(loadPast,1800000);
    setTimeout(pollLive,1500);
    setInterval(pollLive,30000);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();
})();
</script>'''

def main():
    html = open(INDEX, encoding="utf-8").read()
    if "/* calv4 */" in html:
        print("calendar UI already at calv4")
        return
    pos = -1
    for mark in ("/* calv3 */", "/* calv2 */", "var IMP={High:3,Medium:2,Low:1};"):
        pos = html.find(mark)
        if pos >= 0:
            break
    if pos < 0:
        raise SystemExit("calendar block not found")
    start = html.rfind("<script>", 0, pos)
    end = html.find("</script>", pos)
    if start < 0 or end < 0:
        raise SystemExit("calendar script bounds not found")
    html = html[:start] + NEW + html[end + len("</script>"):]
    html = re.sub(r'(<span class="tab on" id="tabWeek">)[^<]*(</span>)',
                  r'\1Semaine à venir\2', html, count=1)
    html = re.sub(r'(<span class="tab" id="tabPast">)[^<]*(</span>)',
                  r'\1Mois écoulé\2', html, count=1)
    open(INDEX, "w", encoding="utf-8").write(html)
    print("patched index.html to calv4 (%d bytes)" % len(html))

if __name__ == "__main__":
    main()
