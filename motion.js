/* AXIOM — motion v14 : globe 3D WebGL
   Isolé : ne remplace aucune fonction native. Le globe 2D est masqué,
   la sélection pays passe par les puces .gl-chip existantes. */
(function () {
  'use strict';
  window.AxiomMotion = { version: '14' };

  var CITIES = {
    NY: [40.71, -74.01], LON: [51.51, -0.13], FRA: [50.11, 8.68],
    TYO: [35.68, 139.69], SGP: [1.35, 103.82], ZRH: [47.37, 8.54],
    SYD: [-33.87, 151.21], HKG: [22.32, 114.17]
  };
  var ARCS = [['NY','LON'],['LON','FRA'],['LON','TYO'],['NY','TYO'],['SGP','ZRH'],['LON','SGP'],['TYO','SYD'],['NY','SGP']];

  // Coordonnées géographiques vérifiées : CTY contient des lat/lon inversées
  // pour le Canada, l'Australie et la Nouvelle-Zélande.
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

      // Le buffer, le ratio caméra et la boîte CSS doivent toujours décrire
      // exactement le même rectangle, sinon la sphère est étirée.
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

      // halo atmosphérique (Fresnel)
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

      // v17 — champ d'étoiles et anneaux orbitaux HUD (dans la scène, hors rotation)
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

      // arcs néon + particules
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

      // boucle, pause hors viewport / onglet masqué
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
   v16 — micro-interactions marché (observation passive, aucun écrasement)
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
   v17 — projecteur sous le curseur (calque DOM dédié, aucun pseudo-élément)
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
