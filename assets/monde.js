(function(){
"use strict";
var COLORS={USA:"#4fa3ff",EMU:"#25e6a4",GBR:"#f2b544",JPN:"#ff5d6e",CHE:"#a78bfa",CAN:"#34d3d3",AUS:"#ff9f45",NZL:"#8b95a3"};
var IND={growth:"Croissance du PIB",infl:"Inflation",unemp:"Chômage"};
var WB=null,CTY="USA",INDK="growth";
var FRED={list:null,cache:{},cur:null,cmp:null,horizon:5};

function el(t,c){var e=document.createElement(t);if(c)e.className=c;return e;}
function fmt(v,d){if(v==null||!isFinite(v))return "—";return v.toFixed(d==null?2:d).replace(".",",");}
function get(u){return fetch(u,{cache:"no-store"}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json();});}

function draw(host,series,opt){
  opt=opt||{};
  host.innerHTML="";
  host.style.position="relative";
  var W=880,H=opt.h||300,ml=54,mr=18,mt=16,mb=28;
  var pts=[];series.forEach(function(s){s.pts.forEach(function(p){if(isFinite(p[1]))pts.push(p);});});
  if(!pts.length){host.innerHTML='<div class="md-empty">[À VÉRIFIER] série indisponible</div>';return;}
  var xs=[];series.forEach(function(s){s.pts.forEach(function(p){if(isFinite(p[1])&&xs.indexOf(p[0])<0)xs.push(p[0]);});});
  xs.sort(function(a,b){return a-b;});
  var vs=pts.map(function(p){return p[1];});
  var min=Math.min.apply(null,vs),max=Math.max.apply(null,vs);
  if(opt.zero){min=Math.min(min,0);max=Math.max(max,0);}
  var pad=(max-min)*0.1||1;min-=pad;max+=pad;
  var span=(xs[xs.length-1]-xs[0])||1;
  var X=function(x){return ml+(W-ml-mr)*((x-xs[0])/span);};
  var Y=function(v){return mt+(H-mt-mb)*(1-(v-min)/((max-min)||1));};
  var svg='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" class="md-svg">';
  var g;
  for(g=0;g<=4;g++){
    var vy=min+(max-min)*g/4,yy=Y(vy);
    svg+='<line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+yy+'" y2="'+yy+'" stroke="rgba(255,255,255,.06)"/>';
    svg+='<text x="'+(ml-8)+'" y="'+(yy+3)+'" text-anchor="end" class="md-ax">'+fmt(vy,opt.dec==null?1:opt.dec)+'</text>';
  }
  var step=Math.max(1,Math.ceil(xs.length/8));
  xs.forEach(function(x,i){
    if(i%step)return;
    var lbl=opt.xfmt?opt.xfmt(x):String(x);
    svg+='<text x="'+X(x)+'" y="'+(H-8)+'" text-anchor="middle" class="md-ax">'+lbl+'</text>';
  });
  series.forEach(function(s){
    var d="",open=false;
    s.pts.forEach(function(p){
      if(!isFinite(p[1])){open=false;return;}
      d+=(open?"L":"M")+X(p[0]).toFixed(1)+" "+Y(p[1]).toFixed(1)+" ";
      open=true;
    });
    svg+='<path d="'+d+'" fill="none" stroke="'+s.color+'" stroke-width="'+(opt.thin?1.3:1.9)+'" stroke-linejoin="round"/>';
  });
  svg+='<line id="mdX" x1="0" x2="0" y1="'+mt+'" y2="'+(H-mb)+'" stroke="rgba(255,255,255,.22)" stroke-dasharray="3 3" style="display:none"/>';
  svg+='<rect x="'+ml+'" y="'+mt+'" width="'+(W-ml-mr)+'" height="'+(H-mt-mb)+'" fill="transparent" id="mdHit" style="cursor:crosshair"/></svg>';
  host.insertAdjacentHTML("beforeend",svg);
  var tip=el("div","md-tip");host.appendChild(tip);
  var svgEl=host.querySelector("svg"),line=host.querySelector("#mdX"),hit=host.querySelector("#mdHit");
  hit.addEventListener("mousemove",function(ev){
    var r=svgEl.getBoundingClientRect();
    var px=(ev.clientX-r.left)/r.width*W;
    var t=xs[0]+(px-ml)/(W-ml-mr)*span;
    var best=xs[0];
    xs.forEach(function(x){if(Math.abs(x-t)<Math.abs(best-t))best=x;});
    line.setAttribute("x1",X(best));line.setAttribute("x2",X(best));line.style.display="";
    var h='<div class="md-tt">'+(opt.xfmt?opt.xfmt(best):String(best))+'</div>';
    series.forEach(function(s){
      var v=null;s.pts.forEach(function(p){if(p[0]===best)v=p[1];});
      if(v==null)return;
      h+='<div class="md-tr"><i style="background:'+s.color+'"></i><span>'+s.name+'</span><b>'+fmt(v,opt.dec==null?1:opt.dec)+(opt.unit||"")+'</b></div>';
    });
    tip.innerHTML=h;tip.style.display="block";
    var left=(ev.clientX-r.left);left=Math.min(Math.max(left,70),r.width-120);
    tip.style.left=left+"px";tip.style.top="10px";
  });
  hit.addEventListener("mouseleave",function(){tip.style.display="none";line.style.display="none";});
}

function bars(host,rows,opt){
  host.innerHTML="";host.style.position="relative";
  var W=880,H=opt.h||260,ml=48,mr=16,mt=14,mb=26;
  var parts=[["conso","Consommation","#4fa3ff"],["invest","Investissement","#25e6a4"],["public","Dépenses publiques","#f2b544"],["net_exp","Exportations nettes","#ff5d6e"]];
  var lo=0,hi=0;
  rows.forEach(function(r){var s=0;parts.forEach(function(p){s+=r.parts[p[0]]||0;});});
  rows.forEach(function(r){
    var pos=0,neg=0;
    parts.forEach(function(p){var v=r.parts[p[0]]||0;if(v>0)pos+=v;else neg+=v;});
    hi=Math.max(hi,pos);lo=Math.min(lo,neg);
  });
  var pad=(hi-lo)*0.12||1;hi+=pad;lo-=pad;
  var bw=(W-ml-mr)/Math.max(rows.length,1)*0.62;
  var X=function(i){return ml+(W-ml-mr)*(i+0.5)/rows.length;};
  var Y=function(v){return mt+(H-mt-mb)*(1-(v-lo)/((hi-lo)||1));};
  var svg='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" class="md-svg">';
  for(var g=0;g<=4;g++){
    var vy=lo+(hi-lo)*g/4,yy=Y(vy);
    svg+='<line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+yy+'" y2="'+yy+'" stroke="rgba(255,255,255,.06)"/>';
    svg+='<text x="'+(ml-8)+'" y="'+(yy+3)+'" text-anchor="end" class="md-ax">'+fmt(vy,0)+'</text>';
  }
  svg+='<line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+Y(0)+'" y2="'+Y(0)+'" stroke="rgba(255,255,255,.25)"/>';
  rows.forEach(function(r,i){
    var pos=0,neg=0;
    parts.forEach(function(p){
      var v=r.parts[p[0]]||0;if(!v)return;
      var y0=Y(v>0?pos:neg),y1=Y(v>0?pos+v:neg+v);
      svg+='<rect x="'+(X(i)-bw/2)+'" y="'+Math.min(y0,y1)+'" width="'+bw+'" height="'+Math.max(1,Math.abs(y1-y0))+'" fill="'+p[2]+'" opacity=".85"/>';
      if(v>0)pos+=v;else neg+=v;
    });
    svg+='<text x="'+X(i)+'" y="'+(H-8)+'" text-anchor="middle" class="md-ax">'+r.y+'</text>';
  });
  svg+='</svg>';
  host.insertAdjacentHTML("beforeend",svg);
  var tip=el("div","md-tip");host.appendChild(tip);
  var svgEl=host.querySelector("svg");
  rows.forEach(function(r,i){
    var zx=(X(i)/W)*100;
    var zone=el("div","md-zone");
    var w=(bw/W)*100;
    zone.style.left=(zx-w/2)+"%";zone.style.width=w+"%";
    zone.onmousemove=function(ev){
      var h='<div class="md-tt">'+r.y+'</div>';
      parts.forEach(function(p){
        var v=r.parts[p[0]]||0;
        h+='<div class="md-tr"><i style="background:'+p[2]+'"></i><span>'+p[1]+'</span><b>'+fmt(v,1)+' pt</b></div>';
      });
      h+='<div class="md-tr md-tot"><span>Croissance PIB</span><b>'+fmt(r.croissance,1)+' %</b></div>';
      tip.innerHTML=h;tip.style.display="block";
      var br=host.getBoundingClientRect();
      var lf=ev.clientX-br.left;lf=Math.min(Math.max(lf,80),br.width-130);
      tip.style.left=lf+"px";tip.style.top="8px";
    };
    zone.onmouseleave=function(){tip.style.display="none";};
    host.querySelector("svg").parentNode.appendChild(zone);
  });
}

function wbView(root){
  root.innerHTML='<div class="mw-head"><div><h2>Économies · 8 devises majeures</h2><div class="mw-sub" id="mwSub">Source Banque mondiale (WDI)</div></div><div class="mw-tabs" id="mwInd"></div></div>'+
    '<div class="mw-grid"><div class="panel mw-chart"><div class="mw-cap" id="mwCap"></div><div id="mwPlot"></div><div class="mw-leg" id="mwLeg"></div></div></div>'+
    '<div class="panel mw-cty"><div class="mw-cap">Détail par économie · cliquez un pays</div><div class="mw-chips" id="mwChips"></div><div class="mw-cap" id="mwCtyCap"></div><div id="mwBars"></div><div id="mwTbl"></div></div>';
  var indBox=root.querySelector("#mwInd");
  Object.keys(IND).forEach(function(k){
    var b=el("button","mw-tab"+(k===INDK?" on":""));b.textContent=IND[k];b.onclick=function(){INDK=k;[].forEach.call(indBox.children,function(x){x.classList.toggle("on",x===b);});render();};
    indBox.appendChild(b);
  });
  function render(){
    if(!WB){root.querySelector("#mwPlot").innerHTML='<div class="md-empty">Chargement Banque mondiale…</div>';return;}
    var dec=1;
    root.querySelector("#mwSub").textContent="Source Banque mondiale WDI · dernière année publiée "+WB.as_of+" · fréquence annuelle";
    var series=WB.countries.filter(function(c){return true;}).map(function(c){
      return {name:c.nom,color:COLORS[c.iso]||"#fff",pts:c[INDK].map(function(p){return [p.y,p.v];})};
    });
    root.querySelector("#mwCap").textContent=IND[INDK]+" (%) · survolez la courbe";
    draw(root.querySelector("#mwPlot"),series,{unit:" %",dec:1,xfmt:function(x){return String(x);}});
    var leg=root.querySelector("#mwLeg");leg.innerHTML="";
    series.forEach(function(s){
      var d=el("span","mw-lgi");d.innerHTML='<i style="background:'+s.color+'"></i>'+s.name;leg.appendChild(d);
    });
    chips();
  }
  function chips(){
    var box=root.querySelector("#mwChips");box.innerHTML="";
    WB.countries.forEach(function(c){
      var b=el("button","mw-chip"+(c.iso===CTY?" on":""));b.innerHTML='<i style="background:'+(COLORS[c.iso]||"#fff")+'"></i>'+c.nom;
      b.onclick=function(){CTY=c.iso;[].forEach.call(box.children,function(x){x.classList.toggle("on",x===b);});detail();};
      box.appendChild(b);
    });
    detail();
  }
  function detail(){
    var c=null;WB.countries.forEach(function(x){if(x.iso===CTY)c=x;});
    if(!c)return;
    root.querySelector("#mwCtyCap").textContent=c.nom+" · contributions à la croissance (points de %) · "+WB.methode_contrib;
    var rows=c.contrib.slice(-8);
    if(!rows.length){root.querySelector("#mwBars").innerHTML='<div class="md-empty">[À VÉRIFIER] composantes non publiées pour cette économie</div>';root.querySelector("#mwTbl").innerHTML="";return;}
    bars(root.querySelector("#mwBars"),rows,{});
    var t='<table class="md-table"><thead><tr><th>Année</th><th>PIB</th><th>Conso</th><th>Invest.</th><th>Public</th><th>Net exp.</th></tr></thead><tbody>';
    rows.slice().reverse().forEach(function(r){
      t+='<tr><td>'+r.y+'</td><td>'+fmt(r.croissance,1)+'</td><td>'+fmt(r.parts.conso,1)+'</td><td>'+fmt(r.parts.invest,1)+'</td><td>'+fmt(r.parts.public,1)+'</td><td class="'+(r.parts.net_exp<0?"neg":"")+'">'+fmt(r.parts.net_exp,1)+'</td></tr>';
    });
    t+='</tbody></table>';
    root.querySelector("#mwTbl").innerHTML=t;
  }
  render();
  get("data/wb.json").then(function(d){WB=d;render();}).catch(function(){
    root.querySelector("#mwSub").textContent="[À VÉRIFIER] Banque mondiale indisponible";
    root.querySelector("#mwPlot").innerHTML='<div class="md-empty">[À VÉRIFIER] données non publiées</div>';
  });
  window.__mwRender=render;
}

var FRED_CAT=[
 ["Taux US",[["us_3m","3 mois"],["us_2y","2 ans"],["us_5y","5 ans"],["us_10y","10 ans"],["us_30y","30 ans"],["real_10y","10 ans réel"],["breakeven_10y","Breakeven 10 ans"]]],
 ["Spreads",[["spread_2s10s","2s10s"],["spread_3m10s","3m10s"]]],
 ["Liquidité",[["fed_assets","Bilan Fed"],["tga","TGA"],["rrp","RRP"],["net_liq","Liquidité nette"]]],
 ["Crédit",[["hy_spread","HY spread"],["ig_spread","IG spread"],["nfci","NFCI"]]],
 ["Positionnement",[["cot_spx","COT S&P"],["cot_dxy","COT DXY"],["cot_eur","COT EUR"],["cot_gold","COT or"],["cot_wti","COT WTI"]]],
 ["Économie US",[["gdp","PIB"],["gdp_pce","Consommation"],["gdp_inv","Investissement"],["gdp_gov","Dépenses publiques"],["gdp_net","Exportations nettes"]]]
];
var LABEL={};FRED_CAT.forEach(function(g){g[1].forEach(function(s){LABEL[s[0]]=s[1];});});

function fredView(root){
  root.innerHTML='<div class="mw-head"><div><h2>Séries FRED · explorateur</h2><div class="mw-sub" id="frSub">Source FRED · St. Louis Fed</div></div><div class="mw-tabs" id="frH"></div></div>'+
   '<div class="mw-grid2"><div class="panel fr-list" id="frList"></div><div class="panel fr-main"><div class="mw-cap" id="frCap"></div><div id="frPlot"></div>'+
   '<div class="fr-ctl"><label>Comparer <select id="frCmp"><option value="">aucune</option></select></label><span class="fr-stat" id="frStats"></span></div></div></div>';
  var hs=root.querySelector("#frH");
  [["1A",1],["3A",3],["5A",5],["10A",10],["MAX",0]].forEach(function(h){
    var b=el("button","mw-tab"+(h[1]===FRED.horizon?" on":""));b.textContent=h[0];
    b.onclick=function(){FRED.horizon=h[1];[].forEach.call(hs.children,function(x){x.classList.toggle("on",x===b);});load();};
    hs.appendChild(b);
  });
  var list=root.querySelector("#frList");list.innerHTML="";
  FRED_CAT.forEach(function(g){
    var h=el("div","fr-grp");h.textContent=g[0];list.appendChild(h);
    g[1].forEach(function(s){
      var b=el("button","fr-item");b.textContent=s[1];b.dataset.id=s[0];
      b.onclick=function(){FRED.cur=s[0];[].forEach.call(list.querySelectorAll(".fr-item"),function(x){x.classList.toggle("on",x===b);});load();};
      list.appendChild(b);
    });
  });
  var sel=root.querySelector("#frCmp");
  Object.keys(LABEL).forEach(function(k){var o=document.createElement("option");o.value=k;o.textContent=LABEL[k];sel.appendChild(o);});
  sel.onchange=function(){FRED.cmp=sel.value||null;load();};

  function pick(){
    var first=null;FRED_CAT.forEach(function(g){if(!first&&g[1].length)first=g[1][0][0];});
    if(!FRED.cur)FRED.cur=first;
    [].forEach.call(list.querySelectorAll(".fr-item"),function(x){x.classList.toggle("on",x.dataset.id===FRED.cur);});
  }

  function load(){
    pick();
    root.querySelector("#frCap").textContent=LABEL[FRED.cur]+" · survolez la courbe";
    var ids=[FRED.cur];if(FRED.cmp&&FRED.cmp!==FRED.cur)ids.push(FRED.cmp);
    Promise.all(ids.map(function(id){
      if(FRED.cache[id])return Promise.resolve(FRED.cache[id]);
      return get("data/"+id+".json").then(function(d){FRED.cache[id]=d;return d;});
    })).then(function(arr){
      var d=arr[0];
      var series=[{name:LABEL[FRED.cur]||d.id,color:"#e9eef4",pts:d.points.map(function(p){return [Date.parse(p[0]),p[1]];})}];
      if(arr[1]){
        var c=columns(arr[1]);
        series.push({name:LABEL[FRED.cmp]||arr[1].id,color:"#34d3d3",pts:c.map(function(p){return [Date.parse(p[0]),p[1]];})});
      }
      if(FRED.horizon){
        var cut=series[0].pts[series[0].pts.length-1][0]-FRED.horizon*365.25*864e5;
        series=series.map(function(s){return {name:s.name,color:s.color,pts:s.pts.filter(function(p){return p[0]>=cut;})};});
      }
      root.querySelector("#frSub").textContent="Source FRED · "+d.nom+" · as_of "+d.as_of+" · "+d.frequence_native;
      draw(root.querySelector("#frPlot"),series,{unit:"",dec:d.unite==="%"?2:1,
        xfmt:function(t){var dt=new Date(t);return dt.toLocaleDateString("fr-FR",{month:"short",year:"2-digit"});}});
      var last=series[0].pts[series[0].pts.length-1],prev=series[0].pts[series[0].pts.length-2];
      var ch=last&&prev?last[1]-prev[1]:null;
      root.querySelector("#frStats").textContent="Dernière "+fmt(last[1],2)+" · var "+fmt(ch,2)+" · "+d.as_of;
    }).catch(function(){
      root.querySelector("#frPlot").innerHTML='<div class="md-empty">[À VÉRIFIER] série non publiée</div>';
    });
  }
  function columns(d){
    if(d.points&&d.points.length)return d.points;
    if(d.rows&&d.rows.length)return d.rows.map(function(r){return [r.date,r.croissance_Md||0];});
    return [];
  }
  if(!FRED.cur)pick();
  load();
}

function build(){
  if(document.getElementById("v-world"))return;
  var sideNav=document.querySelector(".side .nav")||document.querySelector(".nav");
  var a=document.createElement("a");
  a.href="#v-world";a.setAttribute("data-v","v-world");a.innerHTML='<span class="ic">◫</span>Monde';
  function act(ev){
    if(ev)ev.preventDefault();
    var mm=document.querySelector("main");
    if(mm&&sec.parentNode!==mm){mm.insertBefore(sec,mm.firstChild);}
    var views=document.querySelectorAll(".view");
    [].forEach.call(views,function(v){v.classList.toggle("on",v.id==="v-world");});
    [].forEach.call(document.querySelectorAll(".nav a, .mnav a"),function(x){x.classList.toggle("on",x.getAttribute("data-v")==="v-world");});
    window.scrollTo(0,0);
    var sc=document.querySelector("main")||document.scrollingElement;
    if(sc)sc.scrollTop=0;
    if(history.replaceState)history.replaceState(null,"","#v-world");
  }
  a.addEventListener("click",act);
  if(sideNav){
    var anchor=sideNav.querySelector('a[data-v="v-countries"]');
    if(anchor&&anchor.parentNode)anchor.parentNode.insertBefore(a,anchor.nextSibling);
    else sideNav.appendChild(a);
  }
  var mob=document.getElementById("mnav");
  if(mob&&sideNav!==mob){
    var b=document.createElement("a");
    b.href="#v-world";b.setAttribute("data-v","v-world");b.innerHTML='<span class="ic">◫</span>Monde';
    b.addEventListener("click",act);mob.appendChild(b);
  }
  var sec=document.createElement("div");sec.className="view";sec.id="v-world";
  sec.innerHTML='<div class="mw-tabs mw-mode" id="mwMode"><button class="mw-tab on" data-m="eco">Économies</button><button class="mw-tab" data-m="fred">Séries FRED</button></div><div id="mwEco"></div><div id="mwFred" style="display:none"></div>';
  var hostSec=document.querySelector("main")||document.body;
  var firstView=hostSec.querySelector(".view");
  if(firstView)hostSec.insertBefore(sec,firstView);else hostSec.appendChild(sec);
  var eco=sec.querySelector("#mwEco"),fr=sec.querySelector("#mwFred");
  wbView(eco);fredView(fr);
  sec.querySelectorAll("#mwMode .mw-tab").forEach(function(bt){
    bt.addEventListener("click",function(){
      sec.querySelectorAll("#mwMode .mw-tab").forEach(function(x){x.classList.toggle("on",x===bt);});
      eco.style.display=bt.dataset.m==="eco"?"":"none";fr.style.display=bt.dataset.m==="fred"?"":"none";
      if(bt.dataset.m==="eco"&&window.__mwRender)window.__mwRender();
    });
  });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",build);else build();
})();
