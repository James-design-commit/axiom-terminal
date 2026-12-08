/* AXIOM â motion v14 : globe 3D WebGL
   IsolÃ© : ne remplace aucune fonction native. Le globe 2D est masquÃ©,
   la sÃ©lection pays passe par les puces .gl-chip existantes. */
(function () {
  'use strict';
  window.AxiomMotion = { version: '14' };

  var CITIES = {
    NY: [40.71, -74.01], LON: [51.51, -0.13], FRA: [50.11, 8.68],
    TYO: [35.68, 139.69], SGP: [1.35, 103.82], ZRH: [47.37, 8.54],
    SYD: [-33.87, 151.21], HKG: [22.32, 114.17]
  };
  var ARCS = [['NY','LON'],['LON','FRA'],['LON','TYO'],['NY','TYO'],['SGP','ZRH'],['LON','SGP'],['TYO','SYD'],['NY','SGP']];

  // CoordonnÃ©es gÃ©ographiques vÃ©rifiÃ©es : CTY contient des lat/lon inversÃ©es
  // pour le Canada, l'Australie et la Nouvelle-ZÃ©lande.
  var FIX = {
    US: [39.8, -98.6], EU: [51.0, 10.0], GB: [54.0, -2.0], JP: [35.7, 138.0],
    CA: [56.0, -106.0], AU: [-25.0, 134.0], NZ: [-41.0, 174.0], CH: [46.2, 8.5]
  };
  function coord(c) { return FIX[c.cc] || [c.lat, c.lon]; }

  function boot() {
    var view = document.getElementById('v-countries');
    if (!view) return;
    var stage = view.querySelector('.gl-stage');
    if (!stage) return;
    var legacy = document.getElementById('globe');
    if (legacy) legacy.style.display = 'none';
    if (stage.querySelector('canvas.ax-globe')) return;

    var canvas = document.createElement('canvas');
    canvas.className = 'ax-globe';
    stage.appendChild(canvas);

    var tip = document.createElement('div');
    tip.className = 'ax-tip';
    stage.appendChild(tip);

    var started = false;
    function ensure() {
      if (started) return; started = true;
      loadThree().then(function (T) { build(T); }).catch(function () {
        if (legacy) legacy.style.display = '';       // repli : globe 2D d'origine
        canvas.remove(); tip.remove();
      });
    }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) ensure(); });
      }, { rootMargin: '200px' });
      io.observe(stage);
    } else { ensure(); }
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-v="v-countries"]');
      if (a) ensure();
    }, true);

    function loadThree() {
      return new Promise(function (resolve, reject) {
        if (window.THREE) return resolve(window.THREE);
        var s = document.createElement('script');
        s.src = 'assets/three.min.js?v=14';
        s.async = true;
        s.onload = function () {
          if (window.THREE) resolve(window.THREE); else cdn();
        };
        s.onerror = cdn;
        document.head.appendChild(s);
        function cdn() {
          var urls = [
            'https://unpkg.com/three@0.160.0/build/three.module.js',
            'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'
          ];
          urls.reduce(function (p, u) { return p.catch(function () { return import(u); }); }, Promise.reject())
              .then(resolve).catch(reject);
        }
      });
    }

    function build(T) {
      var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
      if ('outputColorSpace' in renderer) renderer.outputColorSpace = T.SRGBColorSpace;

      var scene = new T.Scene();
      var camera = new T.PerspectiveCamera(38, 1, 0.1, 100);
      camera.position.set(0, 0, 3.45);

      // Le buffer, le ratio camÃ©ra et la boÃ®te CSS doivent toujours dÃ©crire
      // exactement le mÃªme rectangle, sinon la sphÃ¨re est Ã©tirÃ©e.
      function fit() {
        var w = canvas.clientWidth || stage.clientWidth || 300;
        var h = canvas.clientHeight || stage.clientHeight || 300;
        if (!w || !h) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      fit();

      var root = new T.Group();
      scene.add(root);

      scene.add(new T.AmbientLight(0x2a3f5f, 1.1));
      var key = new T.DirectionalLight(0x9fc6ff, 0.7);
      key.position.set(-2, 1.4, 2.4); scene.add(key);

      var tex = new T.TextureLoader().load('assets/globe/earth-night.jpg');
      if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy() || 8;

      var earth = new T.Mesh(
        new T.SphereGeometry(1, 128, 128),
        new T.MeshPhongMaterial({
          color: 0x0a121c, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.38,
          specular: 0x16324f, shininess: 22
        })
      );
      earth.scale.set(1, 1, 1);
      root.add(earth);

      // halo atmosphÃ©rique (Fresnel)
      var halo = new T.Mesh(
        new T.SphereGeometry(1.022, 96, 96),
        new T.ShaderMaterial({
          transparent: true, blending: T.AdditiveBlending, side: T.BackSide, depthWrite: false,
          uniforms: { uColor: { value: new T.Color(0x4cc9ff) } },
          vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vP=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
          fragmentShader: 'uniform vec3 uColor; varying vec3 vN; varying vec3 vP; void main(){ float f=pow(1.0-abs(dot(vN,vP)),3.0); gl_FragColor=vec4(uColor, f*1.15); }'
        })
      );
      root.add(halo);

      // v17 â champ d'Ã©toiles et anneaux orbitaux HUD (dans la scÃ¨ne, hors rotation)
      var starGeo = new T.BufferGeometry();
      var starPos = new Float32Array(1400 * 3);
      for (var si = 0; si < 1400; si++) {
        var su = Math.random() * 2 - 1, sth = Math.random() * Math.PI * 2;
        var sr = 3.0 + Math.random() * 7.5;
        var sq = Math.sqrt(1 - su * su);
        starPos[si * 3] = sr * sq * Math.cos(sth);
        starPos[si * 3 + 1] = sr * su;
        starPos[si * 3 + 2] = sr * sq * Math.sin(sth);
      }
      starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3));
      var stars = new T.Points(starGeo, new T.PointsMaterial({
        color: 0xbfe4ff, size: 0.016, transparent: true, opacity: 0.85,
        depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true
      }));
      scene.add(stars);

      function hudRing(radius, tilt, opacity) {
        var ringMesh = new T.Mesh(
          new T.TorusGeometry(radius, 0.0016, 6, 256),
          new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: opacity, blending: T.AdditiveBlending, depthWrite: false })
        );
        ringMesh.rotation.x = Math.PI / 2 - tilt;
        scene.add(ringMesh);
        return ringMesh;
      }
      var ring1 = hudRing(1.045, 0.10, 0.55);
      var ring2 = hudRing(1.12, 0.42, 0.16);

      function ll(lat, lon, r) {
        var p = (90 - lat) * Math.PI / 180, t = (lon + 180) * Math.PI / 180;
        r = r || 1;
        return new T.Vector3(-r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t));
      }

      // arcs nÃ©on + particules
      var arcs = [];
      ARCS.forEach(function (pair, ai) {
        var a = CITIES[pair[0]], b = CITIES[pair[1]];
        if (!a || !b) return;
        var p1 = ll(a[0], a[1]), p2 = ll(b[0], b[1]);
        var mid = p1.clone().add(p2).normalize().multiplyScalar(1 + 0.28 * p1.distanceTo(p2));
        var curve = new T.QuadraticBezierCurve3(p1, mid, p2);
        var tube = new T.Mesh(
          new T.TubeGeometry(curve, 64, 0.0028, 6, false),
          new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.62, blending: T.AdditiveBlending, depthWrite: false })
        );
        root.add(tube);
        var dots = [];
        for (var k = 0; k < 3; k++) {
          var dot = new T.Mesh(
            new T.SphereGeometry(0.0095, 8, 8),
            new T.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false })
          );
          root.add(dot);
          dots.push({ mesh: dot, off: k / 3 });
        }
        arcs.push({ curve: curve, dots: dots });
      });

      // balises pays
      var CTY = window.CTY || [];
      var markers = [];
      var geo = new T.SphereGeometry(0.011, 10, 10);
      CTY.forEach(function (c, i) {
        var m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: new T.Color(c.col || '#25e6a4') }));
        var xy = coord(c);
        m.position.copy(ll(xy[0], xy[1], 1.008));
        m.userData = { i: i, cc: c.cc, name: c.n, bank: c.bank };
        root.add(m);
        var ring = new T.Mesh(
          new T.RingGeometry(0.02, 0.026, 24),
          new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })
        );
        ring.position.copy(m.position); ring.lookAt(0, 0, 0);
        root.add(ring);
        markers.push({ mesh: m, ring: ring, data: c, i: i });
      });

      // rotation
      var rotX = 0.18, rotY = -0.6, vX = 0, vY = 0, drag = false, lastX = 0, lastY = 0, moved = 0, lastAct = 0;
      var sel = -1;

      canvas.addEventListener('pointerdown', function (e) {
        drag = true; moved = 0; lastX = e.clientX; lastY = e.clientY;
        canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing'; lastAct = performance.now();
      });
      canvas.addEventListener('pointermove', function (e) {
        if (drag) {
          var dx = e.clientX - lastX, dy = e.clientY - lastY;
          lastX = e.clientX; lastY = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
          rotY += dx * 0.006; rotX += dy * 0.004;
          rotX = Math.max(-1.15, Math.min(1.15, rotX));
          vY = dx * 0.0009; vX = dy * 0.0006; lastAct = performance.now();
          return;
        }
        hover(e);
      });
      function endDrag() { drag = false; canvas.style.cursor = 'grab'; lastAct = performance.now(); }
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);
      canvas.addEventListener('pointerleave', function () { if (!drag) hideTip(); });
      canvas.addEventListener('click', function (e) {
        if (moved > 8) return;
        var hit = raycast(e);
        if (hit != null) select(hit);
      });
      canvas.addEventListener('dblclick', function () { rotX = 0.18; rotY = -0.6; vX = vY = 0; });
      canvas.addEventListener('wheel', function (e) {
        e.preventDefault();
        camera.position.z = Math.max(2.7, Math.min(4.8, camera.position.z + (e.deltaY > 0 ? 0.12 : -0.12)));
      }, { passive: false });

      var ray = new T.Raycaster(), ndc = new T.Vector2(), hoverIdx = -1;
      function raycast(e) {
        var r = canvas.getBoundingClientRect();
        ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
        ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
        ray.setFromCamera(ndc, camera);
        var hits = ray.intersectObjects(markers.map(function (m) { return m.mesh; }), false);
        for (var i = 0; i < hits.length; i++) {
          var o = hits[i].object;
          if (o.position.distanceTo(camera.position) < 2.4) return o.userData.i;
        }
        return null;
      }
      var hoverT = 0;
      function hover(e) {
        var now = performance.now(); if (now - hoverT < 70) return; hoverT = now;
        var idx = raycast(e);
        if (idx === hoverIdx) { if (idx != null) moveTip(e); return; }
        hoverIdx = idx;
        canvas.style.cursor = idx != null ? 'pointer' : 'grab';
        if (idx == null) { hideTip(); return; }
        var d = markers[idx].data;
        tip.innerHTML = '<b>' + d.f + ' ' + d.n + '</b><span>' + d.bank + '</span>';
        tip.style.opacity = '1'; moveTip(e);
      }
      function moveTip(e) {
        var r = stage.getBoundingClientRect();
        tip.style.left = (e.clientX - r.left + 14) + 'px';
        tip.style.top = (e.clientY - r.top + 12) + 'px';
      }
      function hideTip() { tip.style.opacity = '0'; hoverIdx = -1; }

      function select(i) {
        sel = i;
        var chips = document.querySelectorAll('#v-countries .gl-chip');
        if (chips[i]) chips[i].click();
        markers.forEach(function (m, k) {
          m.ring.material.opacity = k === i ? 0.9 : 0;
          m.mesh.scale.setScalar(k === i ? 1.9 : 1);
        });
      }

      // boucle, pause hors viewport / onglet masquÃ©
      var visible = true, raf = 0, running = false;
      function loop(t) {
        raf = requestAnimationFrame(loop);
        if (!visible || document.hidden) return;
        if (!drag) {
          rotY += vY; rotX += vX;
          vY *= 0.95; vX *= 0.95;
          rotX = Math.max(-1.15, Math.min(1.15, rotX));
          if (performance.now() - lastAct > 2000) rotY += 0.0009;
        }
        root.rotation.set(rotX, rotY, 0);
        halo.rotation.copy(root.rotation);
        stars.rotation.y = time * 0.006;
        ring1.material.opacity = 0.42 + 0.20 * Math.abs(Math.sin(time * 0.7));
        var time = t * 0.001;
        arcs.forEach(function (a) {
          a.dots.forEach(function (d, j) {
            var u = (time * 0.12 + d.off + j * 0.11) % 1;
            var p = a.curve.getPoint(u);
            d.mesh.position.copy(p);
            d.mesh.material.opacity = 0.35 + 0.6 * Math.sin(Math.PI * u);
          });
        });
        markers.forEach(function (m) {
          var k = m.i === sel ? 1 + 0.35 * Math.sin(time * 2.4) : 1 + 0.12 * Math.sin(time * 1.6 + m.i);
          if (m.i !== sel) m.mesh.scale.setScalar(k);
          m.ring.lookAt(0, 0, 0);
        });
        renderer.render(scene, camera);
      }
      function startLoop() { if (running) return; running = true; raf = requestAnimationFrame(loop); }
      function stopLoop() { running = false; cancelAnimationFrame(raf); }

      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) {
          visible = es[0].isIntersecting;
          if (visible) startLoop(); else stopLoop();
        }, { threshold: 0.05 }).observe(stage);
      }
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopLoop(); else if (visible) startLoop();
      });
      if ('ResizeObserver' in window) {
        var ro = new ResizeObserver(function () { fit(); });
        ro.observe(stage); ro.observe(canvas);
      }
      window.addEventListener('resize', fit);
      window.addEventListener('orientationchange', function () { setTimeout(fit, 120); });
      [0, 60, 240, 800].forEach(function (d) { setTimeout(fit, d); });
      startLoop();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();


/* ---------------------------------------------------------------------------
   v16 â micro-interactions marchÃ© (observation passive, aucun Ã©crasement)
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  if (window.AxiomMotion) window.AxiomMotion.version = '16';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var last = new WeakMap();

  function num(s) {
    if (!s) return null;
    var t = String(s).replace(/[\s\u00a0\u202f]/g, '').replace('%', '').replace(',', '.');
    var v = parseFloat(t);
    return isFinite(v) ? v : null;
  }

  function flash(el, value) {
    if (!el || value == null) return;
    var prev = last.get(el);
    last.set(el, value);
    if (reduce || prev == null || prev === value) return;
    var cls = value > prev ? 'ax-up' : 'ax-dn';
    el.classList.remove('ax-up', 'ax-dn');
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el.__axT);
    el.__axT = setTimeout(function () { el.classList.remove(cls); }, 140);
  }

  function scanTable() {
    var rows = document.querySelectorAll('#tv tbody tr');
    for (var i = 0; i < rows.length; i++) {
      var c = rows[i].children;
      if (c.length < 3) continue;
      flash(c[1], num(c[1].textContent));
      flash(c[2], num(c[2].textContent));
    }
  }

  function scanCards() {
    var cards = document.querySelectorAll('#v-synthese .ovcard');
    for (var i = 0; i < cards.length; i++) {
      var op = cards[i].querySelector('.op');
      if (op && op.firstChild && op.firstChild.nodeType === 3) flash(op, num(op.firstChild.nodeValue));
      var ch = cards[i].querySelector('.ot span');
      if (ch) flash(ch, num(ch.textContent));
    }
  }

  function animateBars() {
    if (reduce) return;
    var bars = document.querySelectorAll('#tv .bar i, #v-synthese .bt i');
    for (var i = 0; i < bars.length; i++) {
      var b = bars[i];
      if (b.dataset.axBar) continue;
      var w = b.style.width;
      if (!w || w === '0%') continue;
      b.dataset.axBar = '1';
      var lvl = parseFloat(String(w).replace('%', '')) || 0;
      b.classList.remove('lvl-1', 'lvl-2', 'lvl-3', 'lvl-4');
      b.classList.add(lvl >= 95 ? 'lvl-4' : lvl >= 75 ? 'lvl-3' : lvl >= 45 ? 'lvl-2' : 'lvl-1');
      b.style.width = '0%';
      (function (node, target) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { node.style.width = target; });
        });
      })(b, w);
    }
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(function () {
      queued = false;
      try { scanTable(); scanCards(); animateBars(); } catch (e) {}
    }, 40);
  }

  function countUp(el) {
    if (reduce || !el || el.dataset.axCounted) return;
    var node = el.firstChild;
    if (!node || node.nodeType !== 3) return;
    var target = num(node.nodeValue);
    if (target == null || target === 0) return;
    el.dataset.axCounted = '1';
    var dur = 350, t0 = performance.now();
    function step(t) {
      var p = Math.min(1, (t - t0) / dur);
      var v = Math.round(target * (1 - Math.pow(1 - p, 3)));
      node.nodeValue = String(v);
      if (p < 1) requestAnimationFrame(step); else node.nodeValue = String(target);
    }
    node.nodeValue = '0';
    requestAnimationFrame(step);
  }

  function reveal() {
    var panels = document.querySelectorAll('.view .panel, #v-countries .gl-wrap');
    if (!panels.length) return;
    if (reduce || !('IntersectionObserver' in window)) return;
    for (var i = 0; i < panels.length; i++) panels[i].classList.add('ax-reveal');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('ax-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -30px 0px', threshold: 0.02 });
    for (var j = 0; j < panels.length; j++) io.observe(panels[j]);
    setTimeout(function () {
      document.querySelectorAll('.ax-reveal:not(.ax-in)').forEach(function (p) { p.classList.add('ax-in'); });
    }, 2200);
  }

  function init() {
    try {
      scanTable(); scanCards(); animateBars();
      ['kv1', 'kv2', 'kv3', 'kv4'].forEach(function (id) { countUp(document.getElementById(id)); });
      reveal();

      var tv = document.querySelector('#tv tbody');
      var grid = document.querySelector('#v-synthese .ovgrid');
      var mo = new MutationObserver(schedule);
      if (tv) mo.observe(tv, { childList: true, subtree: true, characterData: true });
      if (grid) mo.observe(grid, { childList: true, subtree: true, characterData: true });
      window.AxiomMotion.observers = { table: !!tv, cards: !!grid, mutation: 1 };
    } catch (e) { /* jamais bloquant */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();


/* ---------------------------------------------------------------------------
   v17 â projecteur sous le curseur (calque DOM dÃ©diÃ©, aucun pseudo-Ã©lÃ©ment)
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  var SEL = '.kpi, .ovcard, .panel, .gl-k, .cty-kpi';

  function tag() {
    var nodes = document.querySelectorAll(SEL);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.querySelector(':scope > .ax-glow')) continue;
      el.classList.add('ax-spot');
      var glow = document.createElement('span');
      glow.className = 'ax-glow';
      glow.setAttribute('aria-hidden', 'true');
      el.insertBefore(glow, el.firstChild);
    }
  }

  var raf = 0, px = 0, py = 0, target = null;
  document.addEventListener('pointermove', function (e) {
    var t = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (!t) return;
    target = t; px = e.clientX; py = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      if (!target) return;
      var r = target.getBoundingClientRect();
      target.style.setProperty('--ax-mx', (px - r.left) + 'px');
      target.style.setProperty('--ax-my', (py - r.top) + 'px');
    });
  }, { passive: true });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tag);
  else tag();
  window.AxiomMotion = window.AxiomMotion || {};
  window.AxiomMotion.spotlight = 1;
})();

/* =====================================================================
   AXIOM v22 — Moteur de régime macro + hub Synthèse 3 zones
   Ajout isolé : ne remplace aucune fonction existante.
   ===================================================================== */
(function () {
  'use strict';
  if (window.__axRegime22) return;
  window.__axRegime22 = 1;

  var CITIES = {
    NY: { lat: 40.71, lon: -74.01, nom: 'New York' },
    LON: { lat: 51.51, lon: -0.13, nom: 'Londres' },
    FRA: { lat: 50.11, lon: 8.68, nom: 'Francfort' },
    TYO: { lat: 35.68, lon: 139.69, nom: 'Tokyo' },
    SGP: { lat: 1.35, lon: 103.82, nom: 'Singapour' },
    ZRH: { lat: 47.37, lon: 8.54, nom: 'Zurich' },
    SYD: { lat: -33.87, lon: 151.21, nom: 'Sydney' },
    HKG: { lat: 22.32, lon: 114.17, nom: 'Hong Kong' }
  };

  var state = { quotes: {}, u2: null, u10: null, hy: null, reg: null, ready: false };

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function lin(v, lo, hi) { return clamp((v - lo) / (hi - lo) * 100, 0, 100); }
  function round(x, d) { var p = Math.pow(10, d || 1); return Math.round(x * p) / p; }
  function num(x) { return typeof x === 'number' && isFinite(x); }
  function getJSON(p) {
    return fetch(p + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(p + ' ' + r.status);
      return r.json();
    });
  }

  /* ---------- Moteur : fonction pure, testable ---------- */
  function calcMacroRegime(inp) {
    var vix = num(inp.vix) ? inp.vix : 20;
    var spx = num(inp.spx) ? inp.spx : 0;
    var ndx = num(inp.ndx) ? inp.ndx : 0;
    var copper = num(inp.copper) ? inp.copper : 0;
    var gold = num(inp.gold) ? inp.gold : 0;
    var wti = num(inp.wti) ? inp.wti : 0;
    var dxy = num(inp.dxy) ? inp.dxy : 0;
    var us10 = num(inp.us10y) ? inp.us10y : null;
    var us2 = num(inp.us2y) ? inp.us2y : null;
    var hy = num(inp.hy) ? inp.hy : null;

    var vixScore = lin(vix, 35, 12);
    var mom = (spx + ndx) / 2;
    var momScore = lin(mom, -3, 3);
    var vol = 0.6 * vixScore + 0.4 * momScore;

    var cg = ((1 + copper / 100) / (1 + gold / 100) - 1) * 100;
    var cgScore = lin(cg, -3, 3);
    var wtiScore = lin(wti, -3, 3);
    var growth = 0.65 * cgScore + 0.35 * wtiScore;

    var slope = (us10 !== null && us2 !== null) ? (us10 - us2) * 100 : null;
    var slopeScore = slope === null ? 50 : lin(slope, -50, 150);
    var hyScore = hy === null ? 50 : lin(hy, 6.0, 2.5);
    var rates = 0.5 * slopeScore + 0.5 * hyScore;

    var strength = lin(dxy, -1, 1);
    var breadth = num(inp.usdUpRatio) ? inp.usdUpRatio : 0.5;
    var dollar = 0.6 * (100 - strength) + 0.4 * (100 - breadth * 100);

    var score = 0.30 * vol + 0.25 * growth + 0.25 * rates + 0.20 * dollar;
    var regime = score > 60 ? 'RISK-ON' : (score < 40 ? 'RISK-OFF' : 'NEUTRE');
    var commoUp = ((copper + wti) / 2) > 0;
    var curveUp = slope !== null && slope > 0;
    var reflation = commoUp && curveUp;
    var stagflation = commoUp && !curveUp && mom < 0;

    return {
      score: round(score, 1),
      regime: regime,
      pillars: {
        vol: round(vol, 1), growth: round(growth, 1),
        rates: round(rates, 1), dollar: round(dollar, 1)
      },
      slope: slope === null ? null : round(slope, 1),
      cg: round(cg, 2),
      reflation: reflation,
      stagflation: stagflation,
      inputs: { vix: vix, spx: spx, ndx: ndx, copper: copper, gold: gold, wti: wti, dxy: dxy, us10y: us10, us2y: us2, hy: hy }
    };
  }
  window.AxiomRegime = { calc: calcMacroRegime, last: null };

  function quotesMap(list) { var o = {}; (list || []).forEach(function (q) { o[q.id] = q; }); return o; }
  function chg(id) { var q = state.quotes[id]; return q && num(q.change_pct) ? q.change_pct : 0; }
  function last(id) { var q = state.quotes[id]; return q && num(q.last) ? q.last : null; }

  function compute() {
    var majors = ['eurusd', 'gbpusd', 'usdjpy', 'usdchf', 'usdcad', 'audusd', 'nzdusd'];
    var up = 0, n = 0;
    majors.forEach(function (id) {
      var c = chg(id);
      if (state.quotes[id]) {
        n++;
        var usdUp = id === 'usdjpy' || id === 'usdchf' || id === 'usdcad' ? c > 0 : c < 0;
        if (usdUp) up++;
      }
    });
    var u10 = last('us10y') !== null ? last('us10y') : (state.u10 && state.u10.points ? state.u10.points[state.u10.points.length - 1][1] : null);
    var u2 = last('us2y') !== null ? last('us2y') : (state.u2 && state.u2.points ? state.u2.points[state.u2.points.length - 1][1] : null);
    state.reg = calcMacroRegime({
      vix: last('vix'), spx: chg('spx'), ndx: chg('ndx'),
      copper: chg('copper'), gold: chg('xau'), wti: chg('wti'), dxy: chg('dxy'),
      us10y: u10, us2y: u2, hy: state.hy, usdUpRatio: n ? up / n : 0.5
    });
    window.AxiomRegime.last = state.reg;
    return state.reg;
  }

  /* ---------- Formatage ---------- */
  function f(v, id) {
    if (!num(v)) return '—';
    if (id === 'us10y' || id === 'us2y' || id === 'bund10y') return v.toFixed(2) + '%';
    if (id === 'xau') return v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' $';
    if (id === 'spx' || id === 'ndx' || id === 'dji') return v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
    if (id === 'vix' || id === 'copper' || id === 'wti') return v.toFixed(2);
    if (id === 'dxy') return v.toFixed(2);
    return v.toFixed(4);
  }
  function pct(v) { return num(v) ? (v > 0 ? '+' : '') + v.toFixed(2) + '%' : '—'; }
  function cls(v) { return num(v) && v < 0 ? 'dn' : 'up'; }

  /* ---------- Squelette 3 zones ---------- */
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html !== undefined) n.innerHTML = html;
    return n;
  }

  function buildLayout() {
    var view = document.getElementById('v-synthese');
    if (!view || view.querySelector('.ax-syn')) return;
    var hero = view.querySelector('.hero');
    var grid4 = view.querySelector('.grid4');
    var oldPanel = view.querySelector('.panel');

    var syn = el('div', 'ax-syn');
    var left = el('div', 'ax-col ax-left');
    var mid = el('div', 'ax-col ax-mid');
    var right = el('div', 'ax-col ax-right');
    syn.appendChild(left); syn.appendChild(mid); syn.appendChild(right);
    if (hero && hero.parentNode) hero.parentNode.insertBefore(syn, hero.nextSibling);
    else view.insertBefore(syn, view.firstChild);

    var regime = el('section', 'panel ax-regime');
    regime.innerHTML = '<div class="ph"><h2>Régime macro<span>moteur déterministe · 4 piliers</span></h2><div class="sp"></div><div class="meta" id="axRegAsOf">calcul…</div></div>' +
      '<div class="ax-reg-body">' +
        '<div class="ax-reg-badge ax-neutral" id="axRegBadge">CALCUL…</div>' +
        '<div class="ax-score-row"><div class="ax-score" id="axRegScore">—</div><div class="ax-score-lab">score<br><span>0–100</span></div></div>' +
        '<div class="ax-gauge"><i id="axRegFill" style="width:0%"></i><u style="left:40%"></u><u style="left:60%"></u></div>' +
        '<div class="ax-pillars" id="axPillars">' +
          pillar('vol', 'Volatilité', '30%') + pillar('growth', 'Croissance', '25%') +
          pillar('rates', 'Taux', '25%') + pillar('dollar', 'Dollar / Liquidité', '20%') +
        '</div>' +
        '<div class="ax-reg-note" id="axRegNote">Lecture des séries…</div>' +
      '</div>';
    left.appendChild(regime);

    var sess = el('section', 'panel ax-sessions');
    sess.innerHTML = '<div class="ph"><h2>Sessions<span>horloge locale + UTC</span></h2><div class="sp"></div><div class="meta" id="axClock">—</div></div><div class="ax-sess-body" id="axSessBody"></div>';
    left.appendChild(sess);

    if (grid4) left.appendChild(grid4);

    var hub = el('section', 'panel ax-hub');
    hub.innerHTML = '<div class="ph"><h2>Hub géopolitique<span>globe 3D · différentiels</span></h2><div class="sp"></div><div class="meta" id="axHubNote">glisser pour tourner</div></div>' +
      '<div class="ax-globe-stage" id="axGlobeStage"></div>' +
      '<div class="ax-diff" id="axDiff"></div>';
    mid.appendChild(hub);

    var matrix = el('section', 'panel ax-matrix');
    matrix.innerHTML = '<div class="ph"><h2>Matrice cross-asset<span>taux · devises · matières premières · actions</span></h2><div class="sp"></div><div class="meta" id="axMxAsOf">—</div></div><div id="axMxBody"></div>';
    right.appendChild(matrix);

    if (oldPanel && oldPanel !== regime && oldPanel !== sess && oldPanel !== hub && oldPanel !== matrix) oldPanel.style.display = 'none';
    return syn;
  }

  function pillar(key, label, weight) {
    return '<div class="ax-pillar" data-p="' + key + '">' +
      '<div class="ax-pl-top"><span>' + label + '</span><b><i id="axPv-' + key + '">—</i> · ' + weight + '</b></div>' +
      '<div class="ax-track"><i id="axPf-' + key + '" style="width:0%"></i></div></div>';
  }

  /* ---------- Rendu régime ---------- */
  function renderRegime() {
    var r = state.reg; if (!r) return;
    var badge = document.getElementById('axRegBadge');
    var fill = document.getElementById('axRegFill');
    var scoreEl = document.getElementById('axRegScore');
    if (!badge) return;
    var label = r.regime === 'RISK-ON' ? 'RISK-ON / EXPANSION' : (r.regime === 'RISK-OFF' ? 'RISK-OFF / DÉFENSIF' : 'NEUTRE / TRANSITION');
    badge.textContent = label;
    badge.className = 'ax-reg-badge ' + (r.regime === 'RISK-ON' ? 'ax-on' : (r.regime === 'RISK-OFF' ? 'ax-off' : 'ax-neutral'));
    if (scoreEl) scoreEl.textContent = String(r.score);
    if (fill) fill.style.width = clamp(r.score, 0, 100) + '%';
    ['vol', 'growth', 'rates', 'dollar'].forEach(function (k) {
      var v = document.getElementById('axPv-' + k), b = document.getElementById('axPf-' + k);
      if (v) v.textContent = String(r.pillars[k]);
      if (b) b.style.width = clamp(r.pillars[k], 0, 100) + '%';
    });
    var note = document.getElementById('axRegNote');
    var flags = [];
    if (r.reflation) flags.push('Biais reflation');
    if (r.stagflation) flags.push('Risque stagflation');
    if (note) note.innerHTML = 'VIX ' + r.inputs.vix.toFixed(2) + ' · S&P ' + pct(r.inputs.spx) + ' · Nasdaq ' + pct(r.inputs.ndx) +
      ' · Cu/Au ' + pct(r.cg) + ' · pente ' + (r.slope === null ? 'n/d' : (r.slope > 0 ? '+' : '') + r.slope + ' pb') +
      (flags.length ? ' · <b>' + flags.join(' · ') + '</b>' : '');
    var asof = document.getElementById('axRegAsOf');
    var q = state.quotes.vix;
    if (asof) asof.textContent = 'as of ' + (q ? String(q.as_of).replace('T', ' ').slice(0, 16) : '—') + ' UTC';
  }

  /* ---------- Sessions ---------- */
  function renderSessions() {
    var body = document.getElementById('axSessBody'); if (!body) return;
    var now = new Date();
    var m = now.getUTCHours() * 60 + now.getUTCMinutes();
    function open(a, b) { return a < b ? (m >= a && m < b) : (m >= a || m < b); }
    var defs = [
      ['Tokyo', 0, 540], ['Londres', 480, 1020], ['New York', 870, 1260]
    ];
    function hm(v) { var h = Math.floor(v / 60), mm = v % 60; return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); }
    var local = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    var utc = String(now.getUTCHours()).padStart(2, '0') + ':' + String(now.getUTCMinutes()).padStart(2, '0');
    body.innerHTML = defs.map(function (d) {
      var o = open(d[1], d[2]);
      return '<div class="ax-sess"><span class="ax-sess-name">' + d[0] + '</span><span class="ax-sess-h">' + hm(d[1]) + '–' + hm(d[2]) + ' UTC</span><span class="ax-sess-st ' + (o ? 'ax-open' : 'ax-closed') + '">' + (o ? 'OUVERTE' : 'FERMÉE') + '</span></div>';
    }).join('');
    var c = document.getElementById('axClock');
    if (c) c.textContent = local + ' locale · ' + utc + ' UTC';
  }

  /* ---------- Matrice ---------- */
  function group(title, ids, extra) {
    var rows = ids.map(function (id) {
      var q = state.quotes[id];
      if (!q) return '';
      return '<div class="ax-mx-row"><span class="ax-mx-l">' + q.label + '</span><b>' + f(q.last, id) + '</b><span class="' + cls(q.change_pct) + '">' + pct(q.change_pct) + '</span></div>';
    }).join('');
    return '<div class="ax-mx-group"><div class="ax-mx-h">' + title + '</div>' + rows + (extra || '') + '</div>';
  }

  function renderMatrix() {
    var body = document.getElementById('axMxBody'); if (!body) return;
    var u10 = last('us10y'), u2 = last('us2y'), bund = last('bund10y');
    var slope = (num(u10) && num(u2)) ? (u10 - u2) * 100 : null;
    var usBund = (num(u10) && num(bund)) ? (u10 - bund) * 100 : null;
    var tax = '<div class="ax-spread"><span>US 2s10s</span><b class="' + (slope >= 0 ? 'up' : 'dn') + '">' + (slope === null ? '—' : (slope > 0 ? '+' : '') + slope.toFixed(1) + ' pb') + '</b></div>' +
      '<div class="ax-spread"><span>US 10Y − Bund</span><b>' + (usBund === null ? '—' : (usBund > 0 ? '+' : '') + usBund.toFixed(1) + ' pb') + '</b></div>';
    var gold = last('xau'), cu = last('copper');
    var ratio = (num(gold) && num(cu)) ? (cu / gold * 1000) : null;
    var comd = '<div class="ax-spread"><span>Cuivre / Or ×1000</span><b>' + (ratio === null ? '—' : ratio.toFixed(2)) + '</b></div>';
    body.innerHTML =
      group('Taux souverains', ['us10y', 'us2y', 'bund10y'], tax) +
      group('Devises G10', ['eurusd', 'gbpusd', 'usdjpy', 'usdchf', 'usdcad', 'audusd', 'nzdusd', 'dxy']) +
      group('Énergie & métaux', ['wti', 'xau', 'copper'], comd) +
      group('Actions & volatilité', ['spx', 'ndx', 'dji', 'vix']);
    var a = document.getElementById('axMxAsOf');
    if (a) a.textContent = 'as of ' + String((state.quotes.us10y || {}).as_of || '').replace('T', ' ').slice(0, 16) + ' UTC';
  }

  function renderDiff() {
    var d = document.getElementById('axDiff'); if (!d) return;
    var u10 = last('us10y'), u2 = last('us2y'), bund = last('bund10y');
    var slope = (num(u10) && num(u2)) ? (u10 - u2) * 100 : null;
    var usBund = (num(u10) && num(bund)) ? (u10 - bund) * 100 : null;
    d.innerHTML =
      '<div><span>2s10s US</span><b>' + (slope === null ? '—' : (slope > 0 ? '+' : '') + slope.toFixed(1) + ' pb') + '</b></div>' +
      '<div><span>10Y US − Bund</span><b>' + (usBund === null ? '—' : (usBund > 0 ? '+' : '') + usBund.toFixed(1) + ' pb') + '</b></div>' +
      '<div><span>DXY</span><b>' + (num(last('dxy')) ? last('dxy').toFixed(2) : '—') + '</b></div>';
  }

  /* ---------- Globe 3D compact ---------- */
  function mountGlobe() {
    var stage = document.getElementById('axGlobeStage');
    if (!stage || stage.getAttribute('data-init') === '1') return;
    stage.setAttribute('data-init', '1');
    function fail() { stage.innerHTML = '<div class="ax-gl-fallback">Globe indisponible<br><small>three.js non chargé</small></div>'; }
    loadThree().then(function (T) {
      var canvas = document.createElement('canvas');
      canvas.className = 'ax-globe2';
      stage.appendChild(canvas);
      var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      var scene = new T.Scene();
      var cam = new T.PerspectiveCamera(40, 1, 0.1, 100);
      cam.position.set(0, 0, 3.2);
      var root = new T.Group(); scene.add(root);
      scene.add(new T.AmbientLight(0x2a3f5f, 1.2));
      var key = new T.DirectionalLight(0xa8ccff, 0.75); key.position.set(-2, 1.2, 2.2); scene.add(key);
      var tex = new T.TextureLoader().load('assets/globe/earth-night.jpg');
      if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace;
      var earth = new T.Mesh(new T.SphereGeometry(1, 64, 64), new T.MeshPhongMaterial({ color: 0x0a121c, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.25, specular: 0x16324f, shininess: 18 }));
      root.add(earth);
      var halo = new T.Mesh(new T.SphereGeometry(1.035, 48, 48), new T.MeshBasicMaterial({ color: 0x4cc9ff, transparent: true, opacity: 0.12, side: T.BackSide }));
      root.add(halo);
      var ring = new T.Mesh(new T.RingGeometry(1.16, 1.17, 128), new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: T.DoubleSide }));
      ring.rotation.x = Math.PI / 2; root.add(ring);
      var starGeo = new T.BufferGeometry();
      var pos = [];
      for (var i = 0; i < 900; i++) {
        var r = 8 + Math.random() * 14, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
        pos.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
      }
      starGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      scene.add(new T.Points(starGeo, new T.PointsMaterial({ color: 0x9fd4ff, size: 0.035, transparent: true, opacity: 0.7 })));
      var markers = [];
      Object.keys(CITIES).forEach(function (k) {
        var c = CITIES[k], phi = (90 - c.lat) * Math.PI / 180, theta = (c.lon + 180) * Math.PI / 180;
        var p = new T.Vector3(-Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
        var dot = new T.Mesh(new T.SphereGeometry(0.018, 10, 10), new T.MeshBasicMaterial({ color: 0x38f5c8 }));
        dot.position.copy(p.multiplyScalar(1.01));
        dot.userData.city = k; root.add(dot); markers.push(dot);
      });
      var dragging = false, lx = 0, ly = 0, vx = 0.0016;
      canvas.addEventListener('pointerdown', function (e) { dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); });
      canvas.addEventListener('pointerup', function () { dragging = false; });
      canvas.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        root.rotation.y += (e.clientX - lx) * 0.006;
        root.rotation.x = clamp(root.rotation.x + (e.clientY - ly) * 0.004, -0.9, 0.9);
        lx = e.clientX; ly = e.clientY;
      });
      function fit() {
        var w = stage.clientWidth || 320, h = stage.clientHeight || 320;
        renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
      }
      fit(); window.addEventListener('resize', fit);
      var ray = new T.Raycaster(), mouse = new T.Vector2();
      canvas.addEventListener('click', function (e) {
        var r = canvas.getBoundingClientRect();
        mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
        mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
        ray.setFromCamera(mouse, cam);
        var hit = ray.intersectObjects(markers)[0];
        var note = document.getElementById('axHubNote');
        if (hit && note) {
          var k = hit.object.userData.city;
          var now = new Date().toLocaleTimeString('fr-FR', { timeZone: { NY: 'America/New_York', LON: 'Europe/London', FRA: 'Europe/Berlin', TYO: 'Asia/Tokyo', SGP: 'Asia/Singapore', ZRH: 'Europe/Zurich', SYD: 'Australia/Sydney', HKG: 'Asia/Hong_Kong' }[k], hour: '2-digit', minute: '2-digit' });
          var extra = '';
          var u10 = last('us10y'), bund = last('bund10y');
          if (k === 'FRA' && num(u10) && num(bund)) extra = ' · US 10Y − Bund ' + ((u10 - bund) * 100).toFixed(0) + ' pb';
          note.textContent = CITIES[k].nom + ' · ' + now + extra;
        }
      });
      var visible = true;
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe(stage);
      }
      function loop() {
        requestAnimationFrame(loop);
        if (!visible) return;
        if (!dragging) root.rotation.y += vx;
        renderer.render(scene, cam);
      }
      loop();
      window.AxiomMotion = window.AxiomMotion || {};
      window.AxiomMotion.globe2 = 1;
    }).catch(fail);
  }

  function loadThree() {
    return new Promise(function (resolve, reject) {
      if (window.THREE) return resolve(window.THREE);
      var s = document.createElement('script');
      s.src = 'assets/three.min.js?v=14'; s.async = true;
      s.onload = function () { window.THREE ? resolve(window.THREE) : reject(); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  /* ---------- Routage par hash ---------- */
  var SLUG = { 'v-synthese': 'synthese', 'v-vol': 'volatilite', 'v-cot': 'cot', 'v-rates': 'taux', 'v-banks': 'banques', 'v-season': 'saisonnalite', 'v-force': 'force', 'v-calendar': 'calendrier', 'v-countries': 'economies', 'v-news': 'actualites', 'v-world': 'monde' };
  var ID = {}; Object.keys(SLUG).forEach(function (k) { ID[SLUG[k]] = k; });

  function activate(id) {
    if (!document.getElementById(id)) return;
    var views = document.querySelectorAll('.view');
    for (var i = 0; i < views.length; i++) views[i].classList.toggle('on', views[i].id === id);
    var links = document.querySelectorAll('.nav a, .mnav a');
    for (var j = 0; j < links.length; j++) links[j].classList.toggle('on', links[j].getAttribute('data-v') === id);
    var sc = document.querySelector('main') || document.scrollingElement;
    if (sc) sc.scrollTop = 0;
  }
  function currentId() {
    var h = (location.hash || '').replace('#', '');
    if (!h) return null;
    if (ID[h]) return ID[h];
    if (document.getElementById(h)) return h;
    return null;
  }
  function syncHash(id) {
    var slug = SLUG[id] || id;
    if (history.replaceState) history.replaceState(null, '', '#' + slug);
    else location.hash = slug;
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[data-v]') : null;
    if (a) setTimeout(function () { syncHash(a.getAttribute('data-v')); }, 0);
  }, true);
  window.addEventListener('hashchange', function () {
    var id = currentId(); if (id) activate(id);
  });

  /* ---------- Boot ---------- */
  function boot() {
    if (!document.getElementById('v-synthese')) return;
    buildLayout();
    renderSessions();
    setInterval(renderSessions, 60000);

    var id = currentId();
    if (id) activate(id); else syncHash('v-synthese');

    Promise.all([
      getJSON('data/quotes.json').then(function (d) { return d.quotes || []; }).catch(function () { return []; }),
      getJSON('data/us_2y.json').catch(function () { return null; }),
      getJSON('data/us_10y.json').catch(function () { return null; }),
      getJSON('data/hy_spread.json').catch(function () { return null; })
    ]).then(function (arr) {
      state.quotes = quotesMap(arr[0]);
      state.u2 = arr[1]; state.u10 = arr[2];
      var hy = arr[3];
      if (hy && hy.points && hy.points.length) state.hy = hy.points[hy.points.length - 1][1];
      compute();
      renderRegime(); renderMatrix(); renderDiff();
      state.ready = true;
      window.AxiomRegime.state = state;
    });

    var stage = document.getElementById('axGlobeStage');
    if (stage && 'IntersectionObserver' in window) {
      var seen = false;
      new IntersectionObserver(function (es) {
        if (es[0].isIntersecting && !seen) { seen = true; mountGlobe(); }
      }, { rootMargin: '200px' }).observe(stage);
    } else mountGlobe();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* =====================================================================
   AXIOM v23 — Yield curve engine · divergence G10 · stress & liquidité
   Données : uniquement data/*.json + cartes CTY déjà présentes.
   ===================================================================== */
(function () {
  'use strict';
  if (window.__axRates23) return;
  window.__axRates23 = 1;

  var S = { q: {}, y: {}, cpi: {} };

  function get(p) {
    return fetch(p + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(p);
      return r.json();
    }).catch(function () { return null; });
  }
  function last(d) { return d && d.points && d.points.length ? d.points[d.points.length - 1] : null; }
  function at(pts, date) {
    var b = null;
    for (var i = 0; i < pts.length; i++) { if (pts[i][0] <= date) b = pts[i]; else break; }
    return b;
  }
  function n(v) { return typeof v === 'number' && isFinite(v); }
  function f(v, d) { return n(v) ? v.toFixed(d == null ? 2 : d) : '—'; }
  function signed(v, d) { return n(v) ? (v > 0 ? '+' : '') + v.toFixed(d == null ? 1 : d) : '—'; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function buildHost() {
    var host = document.getElementById('v-rates');
    if (!host || host.querySelector('.ax-rates')) return null;
    var wrap = document.createElement('div');
    wrap.className = 'ax-rates';
    wrap.innerHTML =
      '<section class="panel ax-yc">' +
        '<div class="ph"><h2>Courbe US · 3M → 30Y<span>actuelle vs J-30</span></h2><div class="sp"></div><div class="meta" id="axYcMeta">FRED · chargement</div></div>' +
        '<div class="ax-yc-wrap" id="axYcWrap"></div>' +
        '<div class="ax-spreads" id="axSpreads"></div>' +
      '</section>' +
      '<section class="panel ax-g10p">' +
        '<div class="ph"><h2>Divergence monétaire G10<span>taux réel = directeur − CPI</span></h2><div class="sp"></div><div class="meta">centralbank.watch · 07/12</div></div>' +
        '<div class="ax-g10-wrap" id="axG10Wrap"><div class="ax-empty">chargement…</div></div>' +
        '<div class="ax-src">Taux directeur : fiches banques centrales. CPI : série FRED data/cpi_*.json si publiée après 06/2026, sinon indicateur CTY daté.</div>' +
      '</section>' +
      '<section class="panel ax-stressp">' +
        '<div class="ph"><h2>Stress financier & liquidité<span>jauges FRED</span></h2><div class="sp"></div><div class="meta">as_of propre à chaque série</div></div>' +
        '<div class="ax-stress" id="axStress"><div class="ax-empty">chargement…</div></div>' +
      '</section>';
    host.insertBefore(wrap, host.firstChild);

    var panels = host.querySelectorAll('.panel');
    for (var i = 0; i < panels.length; i++) {
      var h2 = panels[i].querySelector('h2');
      if (h2 && /^Courbe US/.test(h2.textContent) && panels[i] !== wrap.firstChild) {
        panels[i].style.display = 'none';
        break;
      }
    }
    return wrap;
  }

  function renderCurve() {
    var wrap = document.getElementById('axYcWrap');
    if (!wrap) return;
    var order = ['us3m', 'us2y', 'us5y', 'us10y', 'us30y'];
    var labels = ['3M', '2Y', '5Y', '10Y', '30Y'];
    var cur = [], old = [];
    order.forEach(function (k) { var p = last(S.y[k]); cur.push(p ? p[1] : null); });
    var lastDate = (last(S.y.us10y) || [''])[0];
    if (!lastDate) { wrap.innerHTML = '<div class="ax-empty">[À VÉRIFIER] courbe indisponible</div>'; return; }
    var target = new Date(Date.parse(lastDate) - 30 * 864e5).toISOString().slice(0, 10);
    order.forEach(function (k) { var d = S.y[k]; var p = d && d.points ? at(d.points, target) : null; old.push(p ? p[1] : null); });
    var oldDate = (order.map(function (k) { return at((S.y[k] || {}).points || [], target); }).filter(Boolean)[0] || [''])[0];

    var vals = cur.concat(old).filter(n);
    var mn = Math.min.apply(null, vals) - 0.08, mx = Math.max.apply(null, vals) + 0.08;
    var W = 680, H = 300, L = 54, R = 22, T = 26, B = 40;
    function X(i) { return L + (W - L - R) * i / 4; }
    function Y(v) { return T + (H - T - B) * (1 - (v - mn) / (mx - mn)); }
    function line(arr) {
      return arr.map(function (v, i) { return n(v) ? X(i).toFixed(1) + ',' + Y(v).toFixed(1) : ''; }).filter(Boolean).join(' ');
    }
    var grid = '';
    for (var g = 0; g <= 3; g++) {
      var v = mn + (mx - mn) * g / 3, y = Y(v);
      grid += '<line x1="' + L + '" y1="' + y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y.toFixed(1) + '" stroke="rgba(120,170,220,.12)"/>' +
              '<text x="' + (L - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="#5d7695" font-size="9">' + v.toFixed(2) + '%</text>';
    }
    var xlab = labels.map(function (l, i) { return '<text x="' + X(i) + '" y="' + (H - 16) + '" text-anchor="middle" fill="#7f97b8" font-size="10">' + l + '</text>'; }).join('');
    var dots = cur.map(function (v, i) { return n(v) ? '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="3.2" fill="#38bdf8"><title>' + labels[i] + ' · ' + v.toFixed(2) + '%</title></circle>' : ''; }).join('');
    var dots2 = old.map(function (v, i) { return n(v) ? '<circle cx="' + X(i) + '" cy="' + Y(v) + '" r="2.6" fill="#f2b544"><title>' + labels[i] + ' · ' + v.toFixed(2) + '% (J-30)</title></circle>' : ''; }).join('');
    wrap.innerHTML = '<svg viewBox="0 0 680 300" role="img" aria-label="Courbe des taux US actuelle et à J-30">' +
      grid +
      '<polyline points="' + line(old) + '" fill="none" stroke="#f2b544" stroke-width="1.6" stroke-dasharray="5 4" opacity=".9"/>' +
      '<polyline points="' + line(cur) + '" fill="none" stroke="#38bdf8" stroke-width="2.2"/>' +
      dots2 + dots + xlab +
      '<text x="' + L + '" y="14" fill="#38bdf8" font-size="10">● Actuelle ' + esc(lastDate) + '</text>' +
      '<text x="' + (L + 150) + '" y="14" fill="#f2b544" font-size="10">┄ J-30 ' + esc(oldDate || target) + '</text>' +
      '</svg>';

    var u10 = S.q.us10y && n(S.q.us10y.last) ? S.q.us10y.last : cur[3];
    var u2 = S.q.us2y && n(S.q.us2y.last) ? S.q.us2y.last : cur[1];
    var u3m = cur[0], bund = S.q.bund10y && n(S.q.bund10y.last) ? S.q.bund10y.last : null;
    var s2 = (n(u10) && n(u2)) ? (u10 - u2) * 100 : null;
    var s3 = (n(u10) && n(u3m)) ? (u10 - u3m) * 100 : null;
    var st = (n(u10) && n(bund)) ? (u10 - bund) * 100 : null;
    var s2old = (n(cur[3]) && n(old[1])) ? (cur[3] - old[1]) * 100 : null;
    var s2oldm = (n(old[3]) && n(old[1])) ? (old[3] - old[1]) * 100 : null;
    var delta = (s2 !== null && s2oldm !== null) ? s2 - s2oldm : null;

    document.getElementById('axSpreads').innerHTML =
      tile('2s10s', s2, delta) + tile('3m10s', s3, null) + tile('US 10Y − Bund', st, null);

    var meta = document.getElementById('axYcMeta');
    if (meta) meta.textContent = 'FRED · ' + lastDate + ' vs ' + (oldDate || target);
  }

  function tile(label, v, d) {
    return '<div class="ax-spt"><span>' + label + '</span><b>' + (v === null ? '—' : signed(v, 1) + ' pb') + '</b>' +
      (d === null ? '<small>niveau</small>' : '<small class="' + (d >= 0 ? 'up' : 'dn') + '">' + (d >= 0 ? 'pentification ' : 'aplatissement ') + signed(d, 1) + ' pb / 30j</small>') + '</div>';
  }

  var BANKS = [
    { cc: 'US', nom: 'Fed', cpi: 'cpi_us' },
    { cc: 'EU', nom: 'BCE', cpi: 'cpi_ez' },
    { cc: 'GB', nom: 'BoE', cpi: 'cpi_gb' },
    { cc: 'JP', nom: 'BoJ', cpi: 'cpi_jp' },
    { cc: 'CH', nom: 'SNB', cpi: 'cpi_ch' },
    { cc: 'CA', nom: 'BoC', cpi: 'cpi_ca' },
    { cc: 'AU', nom: 'RBA', cpi: 'cpi_au' },
    { cc: 'NZ', nom: 'RBNZ', cpi: 'cpi_nz' }
  ];

  function cardRates() {
    var out = {}, host = document.getElementById('v-rates');
    if (!host) return out;
    var cards = host.querySelectorAll('.cb');
    for (var i = 0; i < cards.length; i++) {
      var nm = (cards[i].querySelector('.bn') || {}).textContent || '';
      var rt = (cards[i].querySelector('.rt') || {}).textContent || '';
      var v = parseFloat(rt.replace(',', '.'));
      for (var j = 0; j < BANKS.length; j++) {
        if (nm.indexOf(BANKS[j].nom) >= 0 && n(v)) out[BANKS[j].cc] = v;
      }
    }
    return out;
  }

  function ctyPolicy(cc) {
    var cty = window.CTY || [];
    for (var i = 0; i < cty.length; i++) {
      if (cty[i].cc !== cc) continue;
      var inds = cty[i].inds || [];
      for (var j = 0; j < inds.length; j++) {
        if (/Fed Funds|Bank Rate|Cash Rate|Policy Rate/i.test(inds[j].n)) {
          var v = parseFloat(String(inds[j].v).replace(',', '.'));
          if (n(v)) return v;
        }
      }
    }
    return null;
  }

  function cpiFor(b) {
    var d = S.cpi[b.cpi], p = last(d);
    if (p && p[0] >= '2026-06-01') return { v: p[1], date: p[0], src: 'FRED' };
    var cty = window.CTY || [];
    for (var i = 0; i < cty.length; i++) {
      if (cty[i].cc !== b.cc) continue;
      var inf = cty[i].kpi && cty[i].kpi.inf;
      var v = inf ? parseFloat(String(inf.v).replace(',', '.')) : NaN;
      if (n(v)) return { v: v, date: inf.per || '', src: 'CTY' };
    }
    return null;
  }

  function renderTable() {
    var wrap = document.getElementById('axG10Wrap');
    if (!wrap) return;
    var rates = cardRates();
    var rows = BANKS.map(function (b) {
      var nominal = n(rates[b.cc]) ? rates[b.cc] : ctyPolicy(b.cc);
      var cpi = cpiFor(b);
      var real = (n(nominal) && cpi && n(cpi.v)) ? nominal - cpi.v : null;
      var bias = real === null ? null : (real >= 1 ? 'Hawkish' : (real <= -1 ? 'Dovish' : 'Neutral'));
      return { b: b, nominal: nominal, cpi: cpi, real: real, bias: bias };
    });
    var tr = rows.map(function (r) {
      var cls = r.real === null ? '' : (r.real >= 0 ? 'up' : 'dn');
      var bl = r.bias || 'n/d';
      var bcls = bl === 'Hawkish' ? 'ax-hawk' : (bl === 'Dovish' ? 'ax-dove' : 'ax-neu');
      return '<tr><td><b>' + esc(r.b.nom) + '</b><span class="ax-cc">' + esc(r.b.cc) + '</span></td>' +
        '<td>' + (n(r.nominal) ? f(r.nominal, 2) + '%' : '<em>[À VÉRIFIER]</em>') + '</td>' +
        '<td>' + (r.cpi ? f(r.cpi.v, 2) + '%<small>' + esc(r.cpi.date) + ' · ' + esc(r.cpi.src) + '</small>' : '<em>[À VÉRIFIER]</em>') + '</td>' +
        '<td class="' + cls + '">' + (r.real === null ? '—' : signed(r.real, 2) + '%') + '</td>' +
        '<td><span class="ax-bias ' + bcls + '">' + bl + '</span></td></tr>';
    }).join('');
    wrap.innerHTML = '<table class="ax-g10"><thead><tr><th>Banque</th><th>Taux directeur</th><th>CPI officiel</th><th>Taux réel</th><th>Biais</th></tr></thead><tbody>' + tr + '</tbody></table>';
    window.AxiomRates = { banks: rows };
  }

  function stressTile(label, val, unit, date, width, color) {
    return '<div class="ax-st"><span>' + label + '</span><b>' + val + '<i>' + unit + '</i></b>' +
      '<div class="ax-stbar"><u style="width:' + Math.max(2, Math.min(100, width)) + '%;background:' + color + '"></u></div>' +
      '<small>' + date + '</small></div>';
  }

  function renderStress() {
    var wrap = document.getElementById('axStress');
    if (!wrap) return;
    var r = last(S.y.real10), be = last(S.y.be10), hy = last(S.y.hy), nf = last(S.y.nfci), nl = last(S.y.netliq);
    var html = '';
    html += stressTile('TIPS 10Y', r ? f(r[1], 2) : '—', '%', r ? 'FRED · ' + r[0] : '—', r ? r[1] / 3 * 100 : 0, '#38bdf8');
    html += stressTile('Breakeven 10Y', be ? f(be[1], 2) : '—', '%', be ? 'FRED · ' + be[0] : '—', be ? be[1] / 3 * 100 : 0, '#f2b544');
    html += stressTile('HY OAS', hy ? f(hy[1], 2) : '—', '%', hy ? 'FRED · ' + hy[0] : '—', hy ? (hy[1] - 2) / 6 * 100 : 0, hy && hy[1] < 4 ? '#25e6a4' : '#ff5d6e');
    html += stressTile('NFCI Chicago', nf ? f(nf[1], 3) : '—', '', nf ? 'FRED · ' + nf[0] : '—', nf ? (nf[1] + 1) / 2 * 100 : 0, nf && nf[1] < 0 ? '#25e6a4' : '#ff5d6e');
    html += stressTile('Liquidité nette', nl ? nl[1].toLocaleString('fr-FR', { maximumFractionDigits: 0 }) : '—', ' Md$', nl ? 'FRED · ' + nl[0] : '—', 100, '#4cc9ff');
    wrap.innerHTML = html;
  }

  function boot() {
    var host = buildHost();
    if (!host) return;
    Promise.all([
      get('data/quotes.json'),
      get('data/us_3m.json'), get('data/us_2y.json'), get('data/us_5y.json'), get('data/us_10y.json'), get('data/us_30y.json'),
      get('data/real_10y.json'), get('data/breakeven_10y.json'), get('data/hy_spread.json'), get('data/nfci.json'), get('data/net_liq.json'),
      get('data/cpi_us.json'), get('data/cpi_ez.json'), get('data/cpi_gb.json'), get('data/cpi_jp.json'),
      get('data/cpi_ch.json'), get('data/cpi_ca.json'), get('data/cpi_au.json'), get('data/cpi_nz.json')
    ]).then(function (a) {
      S.q = {}; ((a[0] || {}).quotes || []).forEach(function (q) { S.q[q.id] = q; });
      S.y = { us3m: a[1], us2y: a[2], us5y: a[3], us10y: a[4], us30y: a[5], real10: a[6], be10: a[7], hy: a[8], nfci: a[9], netliq: a[10] };
      S.cpi = { cpi_us: a[11], cpi_ez: a[12], cpi_gb: a[13], cpi_jp: a[14], cpi_ch: a[15], cpi_ca: a[16], cpi_au: a[17], cpi_nz: a[18] };
      renderCurve(); renderTable(); renderStress();
    }).catch(function () {
      var w = document.getElementById('axG10Wrap');
      if (w) w.innerHTML = '<div class="ax-empty">[À VÉRIFIER] séries indisponibles</div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();


/* ===== AXIOM v24 - donnees locales, zero CORS, zero valeur inventee ===== */
(function () {
  if (window.__axV24) return; window.__axV24 = 1;
  var orig = window.fetch ? window.fetch.bind(window) : null;
  function jr(o) { return new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
  if (orig) {
    window.fetch = function (input, init) {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      try {
        if (u.indexOf('api.rss2json.com') > -1) {
          return orig('data/news.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
            return jr({ status: 'ok', items: (j.items || []).map(function (i) { return { title: i.title, link: i.link, pubDate: i.pubDate, description: i.description || '' }; }) });
          });
        }
        if (u.indexOf('showmytrades.com/api/public/calendar') > -1) {
          return orig('data/calendar.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
            return jr({ events: (j.items || []).map(function (e) { return { id: e.id, title: e.title, currency: e.ccy, time: e.date, impact: (e.impact || 'low').toLowerCase(), forecast: e.forecast, previous: e.previous, actual: e.actual, period: e.period, status: e.status }; }) });
          });
        }
        if (u.indexOf('finance.yahoo.com/v8/finance/chart/') > -1) {
          return Promise.resolve({ chart: { result: [] } });
        }
      } catch (e) {}
      return orig(input, init);
    };
  }
  // Donnees economiques reelles (World Bank / FRED) chargees avant le rendu des vues
  try {
    var x = new XMLHttpRequest();
    x.open('GET', 'data/econ.json?t=' + Date.now(), false);
    x.send(null);
    if (x.status === 200) {
      var E = JSON.parse(x.responseText); window.AXECON = E;
      function fmt(v, d) { return (v == null) ? null : Number(v).toFixed(d).replace('.', ','); }
      if (window.CTY && E.countries) {
        for (var i = 0; i < CTY.length; i++) {
          var c = CTY[i], e = E.countries[c.cc]; if (!e) continue;
          c.kpi = c.kpi || {};
          if (e.cpi) c.kpi.inf = { v: e.cpi.v, d: e.cpi.as_of, src: e.cpi.src };
          if (e.unemployment) c.kpi.unemp = { v: e.unemployment.v, d: e.unemployment.as_of, src: e.unemployment.src };
          if (e.gdp) c.kpi.gdp = { v: e.gdp.v, d: e.gdp.as_of, src: e.gdp.src };
          if (e.policy) c.kpi.policy = { v: e.policy.v, d: e.policy.as_of, src: e.policy.src };
        }
      }
      document.addEventListener('DOMContentLoaded', function () {
        var names = { 'Fed': 'US', 'BCE': 'EU', 'BoE': 'GB', 'BoJ': 'JP', 'SNB': 'CH', 'BoC': 'CA', 'RBA': 'AU', 'RBNZ': 'NZ' };
        var cards = document.querySelectorAll('#v-rates .cb');
        for (var k = 0; k < cards.length; k++) {
          var card = cards[k], h = card.querySelector('h3'), rt = card.querySelector('.rt');
          if (!h || !rt) continue;
          var key = null, txt = h.textContent || '';
          for (var n in names) if (txt.indexOf(n) > -1) { key = names[n]; break; }
          var ec = key && E.countries[key];
          if (!ec || !ec.policy) continue;
          rt.textContent = String(ec.policy.v).replace('.', ',') + ' %';
          rt.title = 'Taux directeur officiel - ' + ec.policy.src + ' - ' + ec.policy.as_of;
          card.setAttribute('data-asof', ec.policy.as_of);
        }
      });
    }
  } catch (e) {}
})();


/* ===== AXIOM v25 — quadrants de volatilité, radar carry, textes dynamiques ===== */
(function(){
'use strict';
if(window.__ax25)return; window.__ax25=1;
var B=null; try{B=JSON.parse(document.getElementById('axiom-baked').textContent).i;}catch(e){}
var E=null;
function loadEcon(cb){ if(window.AXECON){E=window.AXECON;cb();return;} fetch('data/econ.json?t='+Date.now()).then(function(r){return r.json();}).then(function(j){E=j;cb();}).catch(function(){}); }
function el(t,c,h){var n=document.createElement(t); if(c)n.className=c; if(h!=null)n.innerHTML=h; return n; }
var MAJ=['EURUSD','GBPUSD','USDJPY','USDCHF','USDCAD','AUDUSD','NZDUSD'];
var IDX=['SPX','NDX','DJI','RUT','N225','GDAXI','FCHI','FTSE','STOXX'];
var CRY=['BTCUSD','ETHUSD'], COMM=['XAUUSD'];
function klass(k){ if(k==='DXY')return 'dxy'; if(CRY.indexOf(k)>=0)return 'crypto'; if(COMM.indexOf(k)>=0)return 'commod'; if(IDX.indexOf(k)>=0)return 'index'; if(MAJ.indexOf(k)>=0)return 'major'; if(/^[A-Z]{6}$/.test(k))return 'cross'; return 'other'; }
function lab(k){ if(k==='DXY')return 'DXY'; if(/^[A-Z]{6}$/.test(k))return k.slice(0,3)+'/'+k.slice(3); return k; }
function nf(v,d){ if(v==null||!isFinite(v))return '—'; return Number(v).toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d}); }
function pc(v){ if(v==null||!isFinite(v))return '—'; return (v>0?'+':'')+Number(v).toFixed(2).replace('.',',')+' %'; }
function quad(x){ var u=x.used,p=x.pctl; if(u>120)return 'over'; if(p<25||u<50)return 'compression'; if(u>=80&&u<=115)return 'expansion'; return 'range'; }
var CATS=[['all','Tous'],['major','FX Majors'],['cross','FX Croisés'],['index','Indices'],['commod','Matières'],['crypto','Crypto'],['dxy','Dollar index']];
var mode='dense', filt='all';

function buildVol(){
  var vol=document.getElementById('v-vol'); if(!vol||!B||vol.querySelector('.axq-bar'))return;
  var panel=vol.querySelector('.panel'); if(!panel)return;
  var bar=el('div','axq-bar','<button class="axq-tab on" data-m="dense">Vue tableur dense</button><button class="axq-tab" data-m="quad">Vue quadrants de régime</button>');
  panel.insertBefore(bar,panel.firstChild);
  var fl=el('div','axq-filters'); panel.insertBefore(fl,bar.nextSibling);
  var wrap=el('div','axq-wrap'); panel.appendChild(wrap);
  function count(c){ var n=0; Object.keys(B).forEach(function(k){ if(c==='all'||klass(k)===c)n++; }); return n; }
  CATS.forEach(function(c,i){ var b=el('button','axq-f'+(i===0?' on':''),c[1]+' ('+count(c[0])+')'); b.setAttribute('data-c',c[0]); fl.appendChild(b); });
  fl.addEventListener('click',function(e){ var b=e.target.closest('.axq-f'); if(!b)return; filt=b.getAttribute('data-c'); [].forEach.call(fl.children,function(x){x.classList.toggle('on',x===b);}); render(); });
  bar.addEventListener('click',function(e){ var b=e.target.closest('.axq-tab'); if(!b)return; mode=b.getAttribute('data-m'); [].forEach.call(bar.children,function(x){x.classList.toggle('on',x===b);}); vol.classList.toggle('axq-mode',mode==='quad'); if(mode==='quad')render(); });

  function render(){
    var Q={compression:{t:'COMPRESSION / SQUEEZE',b:'cyan',d:'percentile < 25 ou ATR < 50 %'},expansion:{t:'EXPANSION / BREAKOUT',b:'vert',d:'ATR 80–115 %'},over:{t:'SUR-EXTENSION / CLIMAX',b:'rouge',d:'ATR > 120 %'},range:{t:'RANGE / NEUTRE',b:'ambre',d:'reste de la grille'}};
    var groups={compression:[],expansion:[],over:[],range:[]};
    Object.keys(B).forEach(function(k){ if(filt!=='all'&&klass(k)!==filt)return; groups[quad(B[k])].push(k); });
    wrap.innerHTML='';
    var grid=el('div','axq-grid');
    ['compression','expansion','over','range'].forEach(function(q){
      var box=el('div','axq-box'); box.setAttribute('data-q',q);
      var h=el('div','axq-h','<b>'+Q[q].t+'</b><span class="axq-b">'+Q[q].b.toUpperCase()+'</span><span>'+groups[q].length+' actifs · '+Q[q].d+'</span>');
      box.appendChild(h);
      if(!groups[q].length){ box.appendChild(el('div','axq-empty','Aucun actif dans ce quadrant pour ce filtre.')); }
      else { var cards=el('div','axq-cards');
        groups[q].sort(function(a,b){return B[b].used-B[a].used;}).forEach(function(k){
          var x=B[k], dec=(x.dec!=null?x.dec:(klass(k)==='index'?2:(klass(k)==='crypto'?0:4)));
          var c=el('div','axq-card');
          c.innerHTML='<div class="axq-t"><b>'+lab(k)+'</b><span class="'+(x.chg>=0?'up':'dn')+'">'+pc(x.chg)+'</span></div>'+
            '<div class="axq-p">'+nf(x.c,dec)+'</div>'+
            '<div class="axq-g"><i style="width:'+Math.min(100,Math.max(2,x.used/1.6))+'%"></i></div>'+
            '<div class="axq-m"><span>ATR '+Number(x.used).toFixed(0)+' %</span><span>PCTL '+Math.round(x.pctl)+'</span></div>';
          cards.appendChild(c);
        });
        box.appendChild(cards);
      }
      grid.appendChild(box);
    });
    wrap.appendChild(grid);
  }
  render();
}

function buildRadar(){
  var mid=document.querySelector('#v-synthese .ax-mid'); if(!mid||!E||!E.countries||document.getElementById('axCarry'))return;
  var CUR={US:'USD',EU:'EUR',GB:'GBP',JP:'JPY',CH:'CHF',CA:'CAD',AU:'AUD',NZ:'NZD'};
  var rr=[];
  Object.keys(E.countries).forEach(function(c){ var o=E.countries[c]||{}; if(CUR[c]&&o.policy&&o.cpi&&isFinite(o.policy.v)&&isFinite(o.cpi.v)){ rr.push({c:CUR[c],v:o.policy.v-o.cpi.v,pol:o.policy.v,cpi:o.cpi.v}); } });
  if(rr.length<2)return;
  rr.sort(function(a,b){return b.v-a.v;});
  var pairs=[],used={};
  function add(a,b){var k=a.c+'/'+b.c;if(used[k])return;used[k]=1;pairs.push({a:a,b:b,d:(a.v-b.v)*100});}
  add(rr[0],rr[rr.length-1]); add(rr[0],rr[rr.length-2]); add(rr[1],rr[rr.length-1]);
  var max=Math.max.apply(null,pairs.map(function(p){return Math.abs(p.d);}))||1;
  var p=el('section','panel axr'); p.id='axCarry';
  var html='<div class="axr-h"><b>RADAR DE CARRY &amp; DIVERGENCES FX</b><span>taux réels · écart de politique</span></div>';
  pairs.slice(0,3).forEach(function(x){
    var key=x.a.c+x.b.c,chg=null;
    if(B&&B[key])chg=B[key].chg; else if(B&&B[x.b.c+x.a.c])chg=-B[x.b.c+x.a.c].chg;
    html+='<div class="axr-row"><div class="axr-p">'+x.a.c+'/'+x.b.c+'<small>'+x.a.c+' '+nf(x.a.v,2)+' % · '+x.b.c+' '+nf(x.b.v,2)+' %</small></div>'+
      '<div class="axr-bar"><i style="width:'+Math.max(6,Math.abs(x.d)/max*100)+'%"></i></div>'+
      '<div class="axr-d">'+(x.d>=0?'+':'')+Math.round(x.d)+' pb<small style="display:block;color:#8b95a3;font-weight:500">'+(chg==null?'—':pc(chg))+'</small></div></div>';
  });
  var dxy=B&&B.DXY?B.DXY.chg:null,basket=[];
  ['EURUSD','GBPUSD','USDJPY','USDCHF','USDCAD','AUDUSD','NZDUSD'].forEach(function(k){ if(!B||!B[k])return; var s=(k.indexOf('USD')===0)?B[k].chg:-B[k].chg; basket.push(s); });
  var avg=basket.length?basket.reduce(function(a,b){return a+b;},0)/basket.length:0;
  var score=(dxy==null)?50:Math.max(0,Math.min(100,50+(dxy-avg)*12));
  html+='<div class="axr-usd"><span>Force USD</span><div class="bar"><i style="width:'+score+'%"></i></div><b style="font-family:var(--mono);color:#e9eef4">'+Math.round(score)+'/100</b><span>DXY '+pc(dxy)+' vs panier G10 '+pc(avg)+'</span></div>';
  p.innerHTML=html;
  var hub=mid.querySelector('.ax-hub'); if(hub&&hub.nextSibling)mid.insertBefore(p,hub.nextSibling); else mid.appendChild(p);
}

function dynamicText(){
  setInterval(function(){
    var r=window.AxiomRegime&&window.AxiomRegime.last, note=document.getElementById('axRegNote');
    if(r&&note){ var bias=r.reflation?'reflation':(r.stagflation?'stagflation':'neutre'); var lg=r.regime==='RISK-ON'?'RISK-ON':(r.regime==='RISK-OFF'?'RISK-OFF':'NEUTRE');
      note.innerHTML='<b>Score '+String(r.score).replace('.',',')+'</b> · régime '+lg+' · biais '+bias+' · pente 2s10s '+(r.slope==null?'n/d':(r.slope>0?'+':'')+String(r.slope).replace('.',',')+' pb'); }
    if(E&&E.countries&&E.countries.US&&E.countries.US.cpi){ var d=E.countries.US.cpi.as_of, v=document.getElementById('v-countries');
      if(d&&v){ var mo=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'],q=d.split('-'),txt=mo[(+q[1])-1]+' '+q[0];
        var w=document.createTreeWalker(v,NodeFilter.SHOW_TEXT),n; while(n=w.nextNode()){ if(/^Nov. 2026$/.test(n.nodeValue.trim()))n.nodeValue=n.nodeValue.replace('Nov. 2026',txt); } } }
  },1200);
}

function init(){
  if(!B){ try{B=JSON.parse(document.getElementById('axiom-baked').textContent).i;}catch(e){} }
  buildVol();
  if(window.AXECON){E=window.AXECON;buildRadar();} else loadEcon(buildRadar);
  if(document.querySelector('#v-synthese .ax-mid')&&!document.getElementById('axCarry'))buildRadar();
}
dynamicText();
var n=0,t=setInterval(function(){ init(); if(++n>40||(document.querySelector('#v-vol .axq-bar')&&document.getElementById('axCarry')))clearInterval(t); },800);
})();
