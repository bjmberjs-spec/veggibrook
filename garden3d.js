/* Veggibrook — 3D garden under the 2D game (three.js r128). Own low-poly models built in code.
   A tilted orthographic camera maps the ground plane 1:1 onto the 2D screen, so the lawn cells match the game's cells exactly;
   trees, fence, house and the raised lawn get real height, light and shadows. */
(function () {
  'use strict';
  const T = window.THREE; if (!T) { window.Garden3D = null; return; }
  const A = 52 * Math.PI / 180, SA = Math.sin(A), CA = Math.cos(A);
  let R = null, scene, cam, sun, hemi, grp, W = 0, H = 0, Q = 2, gfx = 'auto';
  const store = { get(k, d) { try { const v = localStorage.getItem('veggibrook_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('veggibrook_' + k, JSON.stringify(v)); } catch (e) {} } };
  function guessQ() { const hc = navigator.hardwareConcurrency || 4, dm = navigator.deviceMemory || 4, mob = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent); if (hc <= 4 || dm <= 2) return 0; if (mob && (hc <= 6 || dm <= 4)) return 1; return 2; }
  const mats = {}; const lam = (c) => mats[c] || (mats[c] = new T.MeshLambertMaterial({ color: c }));
  const G = { box: new T.BoxGeometry(1, 1, 1), cyl: new T.CylinderGeometry(1, 1, 1, 10), cone: new T.ConeGeometry(1, 1, 8), sph: new T.SphereGeometry(1, 12, 9), ico: new T.IcosahedronGeometry(1, 0) };
  // screen (px) -> world ground
  const gx = (sx) => sx, gz = (sy) => sy / SA;
  function m(geo, mat, x, y, z, sx, sy, sz, ry) { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); if (ry) o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; grp.add(o); return o; }
  function init(canvas) {
    gfx = store.get('gfx', 'auto'); Q = gfx === 'auto' ? guessQ() : Math.max(0, ['low', 'med', 'high'].indexOf(gfx));
    try { R = new T.WebGLRenderer({ canvas, antialias: Q >= 1, alpha: true }); } catch (e) { R = null; return false; }
    if (!R.getContext()) { R = null; return false; }
    R.setClearColor(0, 0); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene();
    cam = new T.OrthographicCamera(0, 100, 0, -100, 1, 20000);
    hemi = new T.HemisphereLight(0xffffff, 0x6a8a4a, 0.7); scene.add(hemi);
    sun = new T.DirectionalLight(0xfff3dd, 0.6); scene.add(sun, sun.target);
    grp = new T.Group(); scene.add(grp);
    return true;
  }
  function setQ(v) { gfx = v; store.set('gfx', v); Q = v === 'auto' ? guessQ() : Math.max(0, ['low', 'med', 'high'].indexOf(v)); built = ''; fpsM.done = false; fpsM.n = 0; fpsM.sum = 0; if (R) R.setPixelRatio(1); }
  let built = '';
  // rebuild the whole garden for a layout + world
  function build(o) {
    const { lay, WP, rows, cols, cellRect, world, w, h, dpr } = o;
    W = w; H = h;
    R.setPixelRatio([1, Math.min(dpr, 1.5), Math.min(dpr, 2)][Q]); R.setSize(W, H, false);
    cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; cam.near = 1; cam.far = 20000;
    const D = 5000; cam.position.set(0, D * SA, D * CA); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    while (grp.children.length) grp.remove(grp.children[0]);
    const cl = lay.cell, th = cl * 0.22; // lawn thickness (lawn top sits exactly at y=0)
    // ground everywhere (a bit lower than the lawn)
    const gcol = new T.Color(WP.sky[1]).lerp(new T.Color(WP.lawn[1]), 0.35).getHex();
    m(G.box, lam(gcol), W / 2, -th - 5, gz(H / 2) + 200, W + 2000, 10, gz(H) + 2400);
    // raised lawn: checker tiles + soil sides
    const edge = new T.Color(WP.edge).getHex();
    const [bx0, by0] = cellRect(0, lay.portrait ? 8 : 0);
    m(G.box, lam(edge), gx(lay.bx + lay.bw / 2), -th / 2 - 1, gz(lay.by + lay.bh / 2), lay.bw + 14, th, gz(lay.bh + 14));
    m(G.box, lam(0x8a5a33), gx(lay.bx + lay.bw / 2), -th - 1, gz(lay.by + lay.bh / 2), lay.bw + 22, th * 0.6, gz(lay.bh + 22));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const [x, y] = cellRect(r, c); const even = (r + c) % 2 === 0;
      const t = m(G.box, lam(new T.Color(WP.lawn[even ? 0 : 1]).getHex()), gx(x + cl / 2), -cl * 0.03, gz(y + cl / 2), cl, cl * 0.06, gz(cl));
      t.castShadow = false;
    }
    // dirt path where the slimes come from
    const pc = new T.Color(WP.path).getHex();
    if (!lay.portrait) m(G.box, lam(pc), gx(lay.bx + lay.bw + cl * 0.55), -th * 0.55, gz(lay.by + lay.bh / 2), cl * 1.15, th * 0.5, gz(lay.bh + cl * 0.2));
    else m(G.box, lam(pc), gx(lay.bx + lay.bw / 2), -th * 0.55, gz(lay.by - cl * 0.4), lay.bw + cl * 0.2, th * 0.5, gz(cl * 1.1));
    // picket fence on the house side
    const fw = lam(0xfff6e6), n = 9;
    for (let i = 0; i < n * 2; i++) {
      if (!lay.portrait) { const y = lay.by + (i + 0.5) * lay.bh / (n * 2), x = lay.bx - cl * 0.3; m(G.box, fw, gx(x), cl * 0.3 - th, gz(y), cl * 0.16, cl * 0.8, gz(cl * 0.2)); }
      else { const x = lay.bx + (i + 0.5) * lay.bw / (n * 2), y = lay.by + lay.bh + cl * 0.3; m(G.box, fw, gx(x), cl * 0.3 - th, gz(y), cl * 0.2, cl * 0.8, cl * 0.16); }
    }
    if (!lay.portrait) { for (const k of [0.25, 0.75]) m(G.box, fw, gx(lay.bx - cl * 0.3), cl * 0.3 - th, gz(lay.by + 3), cl * 0.05, cl * 0.06, gz(lay.bh - 6)).position.y = cl * (0.05 + k * 0.4) - th; }
    else { for (const k of [0.25, 0.75]) m(G.box, fw, gx(lay.bx + lay.bw / 2), cl * (0.05 + k * 0.4) - th, gz(lay.by + lay.bh + cl * 0.3), lay.bw - 6, cl * 0.06, cl * 0.05); }
    // a little cottage behind the fence
    const hx = lay.portrait ? lay.bx + lay.bw * 0.5 : lay.bx - cl * 1.3, hy = lay.portrait ? lay.by + lay.bh + cl * 1.25 : lay.by + lay.bh * 0.5;
    if ((lay.portrait ? H - (lay.by + lay.bh) : lay.bx) > cl * 0.9) {
      const hs = cl * 1.1; m(G.box, lam(0xfff0d8), gx(hx), hs * 0.4 - th, gz(hy), hs, hs * 0.8, gz(hs) * 0.8);
      const roof = m(new T.ConeGeometry(1, 1, 4), lam(0xe0604a), gx(hx), hs * 1.05 - th, gz(hy), hs * 0.85, hs * 0.55, gz(hs) * 0.6, Math.PI / 4);
      m(G.box, lam(0x8a5a33), gx(hx + (lay.portrait ? 0 : hs * 0.5)), hs * 0.25 - th, gz(hy + (lay.portrait ? -hs * 0.4 : 0)), lay.portrait ? hs * 0.25 : 2, hs * 0.5, lay.portrait ? 2 : gz(hs * 0.25));
    }
    // trees, bushes, flowers, rocks and mushrooms around the lawn (deterministic)
    let s = 1234 + world * 77; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const leaf = [0x3f9a4a, 0x4fb04a, 0x2f8a3a], blossom = [0xffffff, 0xffe14a, 0xff9ad0, 0xff7a5a];
    const winter = world === 3, candy = world === 5, night = world === 4, woods = world === 1;
    const inBoard = (x, y, pad) => x > lay.bx - pad && x < lay.bx + lay.bw + pad && y > lay.by - pad && y < lay.by + lay.bh + pad;
    const N = Q === 0 ? 26 : 48;
    for (let i = 0, tries = 0; i < N && tries < 600; tries++) {
      const x = rnd() * W, y = rnd() * H; if (inBoard(x, y, cl * (lay.portrait ? 0.9 : 1.6))) continue;
      if (!lay.portrait && x > lay.bx + lay.bw - cl * 0.2 && x < lay.bx + lay.bw + cl * 1.4 && y > lay.by - cl && y < lay.by + lay.bh + cl) continue;
      i++; const k = rnd(), sc = cl * (0.35 + rnd() * 0.35);
      if (k < 0.32) { // tree
        m(G.cyl, lam(0x8a5a33), gx(x), sc * 0.5 - th, gz(y), sc * 0.12, sc, sc * 0.12);
        const col = winter ? 0xeaf6ff : candy ? [0xff9ad0, 0xc8a8ff, 0xa8f0d0][i % 3] : leaf[i % 3];
        if (woods || winter) { for (let j = 0; j < 3; j++) m(G.cone, lam(col), gx(x), sc * (1.0 + j * 0.42) - th, gz(y), sc * (0.62 - j * 0.14), sc * 0.7, sc * (0.62 - j * 0.14)); }
        else { m(G.ico, lam(col), gx(x), sc * 1.35 - th, gz(y), sc * 0.62, sc * 0.55, sc * 0.62); m(G.ico, lam(col), gx(x + sc * 0.3), sc * 1.15 - th, gz(y), sc * 0.4, sc * 0.36, sc * 0.4); }
      } else if (k < 0.62) { // bush with flowers
        const col = winter ? 0xd8ecf8 : candy ? 0xffb8e0 : leaf[(i + 1) % 3];
        m(G.sph, lam(col), gx(x), sc * 0.25 - th, gz(y), sc * 0.45, sc * 0.32, sc * 0.45);
        for (let j = 0; j < 3; j++) m(G.sph, lam(blossom[(i + j) % 4]), gx(x + (rnd() - 0.5) * sc * 0.6), sc * 0.45 - th, gz(y + (rnd() - 0.5) * sc * 0.4), sc * 0.07, sc * 0.07, sc * 0.07).castShadow = false;
      } else if (k < 0.78) { // mushroom
        m(G.cyl, lam(0xfff0d8), gx(x), sc * 0.15 - th, gz(y), sc * 0.08, sc * 0.3, sc * 0.08);
        m(new T.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam(night ? 0x7ad0ff : 0xe8443f), gx(x), sc * 0.28 - th, gz(y), sc * 0.22, sc * 0.16, sc * 0.22);
      } else if (k < 0.9) { m(G.ico, lam(winter ? 0xe8f2fa : 0xa8a8b0), gx(x), sc * 0.1 - th, gz(y), sc * 0.3, sc * 0.2, sc * 0.26); }
      else { // pumpkin / gift / snowman by world
        const col = world === 2 ? 0xff8a1f : candy ? 0xff5aa8 : winter ? 0xffffff : 0xffd23a;
        m(G.sph, lam(col), gx(x), sc * 0.2 - th, gz(y), sc * 0.3, sc * 0.22, sc * 0.3);
        if (winter) m(G.sph, lam(0xffffff), gx(x), sc * 0.5 - th, gz(y), sc * 0.2, sc * 0.2, sc * 0.2);
      }
    }
    // lights
    hemi.intensity = night ? 0.4 : 0.56; sun.intensity = night ? 0.28 : 0.5; sun.color.setHex(night ? 0x9ab0ff : world === 2 ? 0xffe0b0 : 0xfff3dd);
    sun.castShadow = Q > 0; const ms = [512, 1024, 2048][Q]; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    const cx = W / 2, cz = gz(H / 2), span = Math.max(W, gz(H)) * 0.8;
    sun.position.set(cx - span * 0.5, span * 1.2, cz - span * 0.6); sun.target.position.set(cx, 0, cz);
    const sc2 = sun.shadow.camera; sc2.left = -span * 1.4; sc2.right = span * 1.4; sc2.top = span * 1.4; sc2.bottom = -span * 1.4; sc2.near = 1; sc2.far = span * 5; sc2.updateProjectionMatrix(); sun.shadow.bias = -0.0005;
  }
  // ================= 3D actors: veggies and slimes (own models, built from primitives) =================
  // Unit space: 1 = one lawn cell. Origin = ground point under the actor. +x = toward the slimes (landscape).
  const AG = { root: null, map: new Map(), t: 0 };
  let grad = null;
  function gradTex() {
    if (grad) return grad;
    const d = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
    grad = new T.DataTexture(d, 3, 1, T.RGBAFormat); grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true; return grad;
  }
  const tm = {}; // toon materials (shared)
  function toon(c) { return tm[c] || (tm[c] = new T.MeshToonMaterial({ color: c, gradientMap: gradTex() })); }
  const INK = new T.MeshBasicMaterial({ color: 0x2a1d10, side: T.BackSide });
  const BLACK = new T.MeshBasicMaterial({ color: 0x1b1410 }), WHITE = new T.MeshBasicMaterial({ color: 0xffffff });
  const CHEEK = new T.MeshBasicMaterial({ color: 0xff8a96, transparent: true, opacity: 0.55 });
  const MOUTH = new T.MeshBasicMaterial({ color: 0x2a1d10 });
  const ICE = new T.MeshPhongMaterial({ color: 0xc8f0ff, transparent: true, opacity: 0.45, shininess: 90, depthWrite: false });
  const g2 = { hemi: new T.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), tor: new T.TorusGeometry(1, 0.18, 6, 14, Math.PI), ring: new T.TorusGeometry(1, 0.12, 6, 18), cap: new T.CylinderGeometry(1, 1, 1, 12), sph2: new T.SphereGeometry(1, 16, 12) };
  let starGeo = null;
  function starG() {
    if (starGeo) return starGeo; const s = new T.Shape();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.45 : 1; const x = Math.cos(a) * r, y = -Math.sin(a) * r; i ? s.lineTo(x, y) : s.moveTo(x, y); }
    starGeo = new T.ExtrudeGeometry(s, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 }); starGeo.center(); return starGeo;
  }
  // add a part to group: geometry, color (number) or material, position, scale, rotation; outline = inverted hull
  function P(grp, geo, col, x, y, z, sx, sy, sz, rx, ry, rz, outline) {
    const mat = typeof col === 'number' ? toon(col) : col;
    const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz == null ? sx : sz);
    o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = Q > 0; grp.add(o);
    if (outline !== false && Q >= 1 && typeof col === 'number') { const h = new T.Mesh(geo, INK); h.scale.setScalar(1.08); o.add(h); }
    return o;
  }
  // cartoon face looking along (dx, dz): two eyes, cheeks, smile. returns {eyes:[..], mouth}
  function face(grp, y, z, r, sp, dx, opts) {
    opts = opts || {}; r *= 1.45; sp *= 1.3; const f = new T.Group(); f.position.set(dx * 0.1, y + 0.03, z); f.rotation.set(-0.55, Math.atan2(dx, 1) * 0.5, 0); grp.add(f);
    const eyes = [];
    for (const s of [-1, 1]) {
      const e = new T.Group(); e.position.set(s * sp, 0, 0); f.add(e);
      const w = new T.Mesh(G.sph, WHITE); w.scale.set(r * 0.85, r, r * 0.5); e.add(w);
      const pu = new T.Mesh(G.sph, BLACK); pu.scale.set(r * 0.5, r * 0.55, r * 0.3); pu.position.set(dx * r * 0.3, -r * 0.1, r * 0.32); e.add(pu);
      const hl = new T.Mesh(G.sph, WHITE); hl.scale.setScalar(r * 0.17); hl.position.set(dx * r * 0.3 - r * 0.18, r * 0.1, r * 0.55); e.add(hl);
      if (opts.angry) { const b = new T.Mesh(G.box, BLACK); b.scale.set(r * 1.3, r * 0.22, r * 0.2); b.position.set(-s * r * 0.1, r * 1.15, r * 0.3); b.rotation.z = -s * 0.45; e.add(b); }
      eyes.push(e);
      if (!opts.noCheek) { const c = new T.Mesh(G.sph, CHEEK); c.scale.set(r * 0.55, r * 0.33, r * 0.15); c.position.set(s * (sp + r * 0.55), -r * 1.25, r * 0.05); f.add(c); }
    }
    const m = new T.Mesh(g2.tor, MOUTH); m.scale.setScalar(r * 0.65); m.rotation.z = Math.PI; m.position.set(0, -r * 1.15, r * 0.25); f.add(m);
    return { f, eyes, mouth: m };
  }
  const C = (h) => parseInt(h.slice(1), 16);
  function leaf(grp, col, x, y, z, s, rz, ry) { return P(grp, G.sph, col, x, y, z, s * 0.28, s, s * 0.2, 0, ry || 0, rz || 0); }

  // ---------- veggie models ----------
  function makePlant(type, fx) {
    const g = new T.Group(), body = new T.Group(); g.add(body); const a = { g, body, parts: {} };
    const F = (y, z, r, sp, o) => (a.face = face(body, y, z, r, sp, fx, o));
    switch (type) {
      case 'dewcap':
        P(body, G.cyl, 0xfff3dd, 0, 0.22, 0, 0.17, 0.44);
        a.parts.cap = P(body, g2.hemi, 0x3fb4e6, 0, 0.4, 0, 0.42, 0.34);
        for (const [x, z, r] of [[-0.2, 0.2, 0.07], [0.12, 0.28, 0.06], [0.24, 0.02, 0.06], [-0.05, -0.2, 0.07], [0, 0.05, 0.05]]) P(body, G.sph, WHITE, x, 0.4 + Math.sqrt(Math.max(0, 0.12 - (x * x + z * z) * 0.6)) * 0.8, z, r, r * 0.5, r, 0, 0, 0, false);
        F(0.22, 0.16, 0.055, 0.075); break;
      case 'carrot':
        P(body, G.cone, 0xf2781a, 0, 0.42, 0, 0.24, 0.62, 0.24, Math.PI);
        for (const k of [-0.5, 0, 0.5]) leaf(body, 0x4fbf3a, k * 0.12, 0.86, 0, 0.2, k);
        F(0.55, 0.16, 0.06, 0.08); break;
      case 'cabbage':
        P(body, G.sph, 0x9ee06a, 0, 0.34, 0, 0.38, 0.34);
        for (let i = 0; i < 6; i++) { const an = i / 6 * Math.PI * 2; P(body, G.sph, 0x6cc24a, Math.cos(an) * 0.18, 0.26, Math.sin(an) * 0.18, 0.28, 0.3, 0.12, 0, -an, 0.3); }
        F(0.36, 0.34, 0.065, 0.09); break;
      case 'bomb':
        a.parts.ball = P(body, G.sph, 0x5a3a9a, 0, 0.32, 0, 0.3);
        leaf(body, 0x4fbf3a, 0.05, 0.66, 0, 0.16, -0.6);
        a.parts.spark = P(body, G.sph, new T.MeshBasicMaterial({ color: 0xffe14a }), 0, 0.66, 0, 0.06);
        F(0.32, 0.27, 0.06, 0.08, { angry: true }); break;
      case 'frost':
        for (const [x, rz] of [[-0.14, 0.5], [0, 0], [0.14, -0.5]]) P(body, G.sph, 0x6fe0c8, x, 0.42, 0, 0.11, 0.36, 0.07, 0, 0, rz);
        P(body, G.sph, 0xbff6ea, 0, 0.26, 0, 0.24, 0.22);
        F(0.28, 0.2, 0.055, 0.075); break;
      case 'tomato':
        P(body, G.cyl, 0x3f9f34, 0, 0.12, 0, 0.05, 0.24);
        P(body, G.sph, 0xe8402a, 0, 0.4, 0, 0.3, 0.26);
        for (let i = 0; i < 5; i++) leaf(body, 0x3f9f34, 0, 0.66, 0, 0.1, Math.PI / 2, i * 1.25);
        F(0.4, 0.27, 0.06, 0.085); break;
      case 'corn':
        P(body, g2.cap, 0xf6c21a, 0, 0.46, 0, 0.17, 0.62); P(body, G.sph, 0xf6c21a, 0, 0.77, 0, 0.17);
        for (const s of [-1, 1]) P(body, G.sph, 0x6cc24a, s * 0.16, 0.36, 0, 0.08, 0.36, 0.12, 0, 0, s * 0.25);
        F(0.56, 0.16, 0.05, 0.07); break;
      case 'bramble': case 'kiwi': {
        const k = type === 'kiwi';
        P(body, G.cyl, k ? 0x8a6a3a : 0x3f8a3a, 0, 0.03, 0, 0.42, 0.06);
        if (k) P(body, G.cyl, 0x9de04a, 0, 0.065, 0, 0.26, 0.02, 0.26, 0, 0, 0, false);
        for (let i = 0; i < (k ? 12 : 8); i++) { const an = i / (k ? 12 : 8) * Math.PI * 2, rr = 0.22 + (i % 2) * 0.12; P(body, G.cone, k ? 0xe0f0a0 : 0x2f6a2a, Math.cos(an) * rr, 0.12, Math.sin(an) * rr, 0.045, 0.16, 0.045, 0, 0, 0, false); }
        break; }
      case 'peatwin':
        P(body, G.cyl, 0x3f9f34, 0, 0.2, 0, 0.05, 0.4);
        P(body, G.sph, 0x5fc23a, 0, 0.46, 0, 0.36, 0.16, 0.2, 0, 0, 0);
        for (const s of [-1, 1]) { P(body, G.sph, 0x8fe04a, s * 0.16, 0.5, 0.06, 0.13); }
        F(0.48, 0.22, 0.04, 0.16, { noCheek: true }); break;
      case 'potato':
        a.parts.pot = P(body, G.sph, 0xc8955a, 0, 0.12, 0, 0.3, 0.2, 0.26);
        a.parts.light = P(body, G.sph, new T.MeshBasicMaterial({ color: 0xff3a3a }), 0, 0.31, 0, 0.05);
        F(0.16, 0.24, 0.05, 0.08); break;
      case 'garlic':
        P(body, G.sph, 0xfaf4ff, 0, 0.3, 0, 0.3, 0.28);
        P(body, G.cone, 0xf0e8ff, 0, 0.66, 0, 0.12, 0.22);
        for (const r of [-0.6, 0, 0.6]) P(body, G.sph, 0xd8b8f0, Math.sin(r) * 0.2, 0.32, Math.cos(r) * 0.2, 0.05, 0.25, 0.05, 0, 0, 0, false);
        F(0.3, 0.28, 0.06, 0.08); break;
      case 'lettuce':
        for (let i = 0; i < 7; i++) { const an = i / 7 * Math.PI * 2; P(body, G.sph, i % 2 ? 0xa8f07a : 0x7fd05a, Math.cos(an) * 0.16, 0.3, Math.sin(an) * 0.16, 0.22, 0.26, 0.14, 0, -an, 0.4); }
        P(body, G.sph, 0xc8ff9a, 0, 0.36, 0, 0.24);
        P(body, G.box, 0xffffff, 0, 0.64, 0, 0.16, 0.16, 0.05); P(body, G.box, 0xe8402a, 0, 0.64, 0.03, 0.12, 0.035, 0.02, 0, 0, 0, false); P(body, G.box, 0xe8402a, 0, 0.64, 0.03, 0.035, 0.12, 0.02, 0, 0, 0, false);
        F(0.36, 0.24, 0.055, 0.08); break;
      case 'sunbloom': {
        P(body, G.cyl, 0x3f9f34, 0, 0.22, 0, 0.04, 0.44);
        const head = new T.Group(); head.position.set(0, 0.55, 0); head.rotation.x = -0.5; body.add(head); a.parts.head = head;
        for (let i = 0; i < 10; i++) { const an = i / 10 * Math.PI * 2; P(head, G.sph, 0xffd23a, Math.cos(an) * 0.24, Math.sin(an) * 0.24, 0, 0.1, 0.06, 0.03, 0, 0, an); }
        P(head, G.cyl, 0xf0901a, 0, 0, 0.01, 0.17, 0.06, 0.17, Math.PI / 2);
        a.face = face(head, 0.02, 0.06, 0.045, 0.06, fx); break; }
      case 'bean':
        P(body, G.cyl, 0x4f9f2a, 0, 0.55, 0, 0.09, 1.1);
        for (let i = 0; i < 5; i++) leaf(body, 0x6cc24a, (i % 2 ? 1 : -1) * 0.12, 0.3 + i * 0.18, 0, 0.16, (i % 2 ? -1 : 1) * 1.1);
        P(body, G.sph, 0x8fe04a, 0, 1.12, 0, 0.13);
        F(0.62, 0.09, 0.045, 0.06); break;
      case 'chili':
        a.parts.ball = P(body, G.cone, 0xe8201a, 0, 0.38, 0, 0.17, 0.6, 0.17, Math.PI, 0, 0.35);
        P(body, G.sph, 0x3f9f34, -0.08, 0.66, 0, 0.1, 0.06, 0.1);
        F(0.42, 0.15, 0.05, 0.07, { angry: true }); break;
      case 'cactus':
        P(body, g2.cap, 0x4fa83a, 0, 0.36, 0, 0.17, 0.62); P(body, G.sph, 0x4fa83a, 0, 0.67, 0, 0.17);
        for (const s of [-1, 1]) { P(body, g2.cap, 0x4fa83a, s * 0.24, 0.42, 0, 0.07, 0.22); P(body, g2.cap, 0x4fa83a, s * 0.16, 0.34, 0, 0.16, 0.06).rotation.z = Math.PI / 2; }
        P(body, G.sph, 0xff7ab8, 0.05, 0.84, 0, 0.07);
        F(0.46, 0.16, 0.05, 0.07); break;
      case 'onion':
        P(body, G.sph, 0xc87ad0, 0, 0.3, 0, 0.3, 0.28);
        P(body, G.cone, 0xb86ac0, 0, 0.64, 0, 0.12, 0.2);
        for (const s of [-1, 0, 1]) leaf(body, 0x6cc24a, s * 0.06, 0.86, 0, 0.18, s * 0.3);
        F(0.3, 0.28, 0.06, 0.08); break;
      case 'starfruit':
        P(body, G.cyl, 0x3f9f34, 0, 0.18, 0, 0.04, 0.36);
        a.parts.star = P(body, starG(), 0xffd23a, 0, 0.56, 0, 0.3, 0.3, 0.3);
        F(0.56, 0.12, 0.05, 0.07); break;
      case 'melon':
        P(body, G.sph, 0x4fae3a, 0, 0.34, 0, 0.36, 0.32);
        for (let i = 0; i < 4; i++) P(body, G.sph, 0x2f7a22, 0, 0.34, 0, 0.05, 0.325, 0.37, 0, i * Math.PI / 4, 0, false);
        leaf(body, 0x6cc24a, 0.1, 0.68, 0, 0.14, -0.8);
        F(0.36, 0.34, 0.065, 0.09); break;
      case 'pumpkin':
        pumpkin(body, 1); F(0.3, 0.38, 0.06, 0.1, { angry: false }); break;
      default:
        P(body, G.sph, 0x7fd05a, 0, 0.3, 0, 0.3);
    }
    return a;
  }
  function pumpkin(grp, s) {
    for (let i = 0; i < 6; i++) { const an = i / 6 * Math.PI * 2; P(grp, G.sph, 0xf28a1a, Math.cos(an) * 0.14 * s, 0.3 * s, Math.sin(an) * 0.14 * s, 0.22 * s, 0.28 * s, 0.22 * s); }
    P(grp, G.cyl, 0x4f8a2a, 0, 0.62 * s, 0, 0.04 * s, 0.12 * s);
  }

  // ---------- slime models ----------
  const ENC = { gloop: [0x7ddc5a, 0x2f7a2a], beetle: [0x5aa8ff, 0x1f4f9a], zippy: [0xff8ad0, 0xa8337a], hopper: [0xffb347, 0xa8581a], splitter: [0xb98cff, 0x5b2f9a], shield: [0xe8e070, 0x7a7012], balloon: [0xffa0a0, 0xa03a4a], bouncy: [0xffb070, 0xa8501a], mama: [0xa8f0b0, 0x2a7a4a], ice: [0xbfefff, 0x3a7ab0], ghost: [0xf4f4ff, 0x7a7ab0], gummy: [0xff8ac8, 0xa02a6a] };
  const BOSSC = [0xc6e84a, 0xff8a7a, 0xffb04a, 0xe8f6ff, 0xc8a8ff, 0xffa8e0];
  function makeSlime(e, fx) {
    const g = new T.Group(), body = new T.Group(); g.add(body); const a = { g, body, parts: {} };
    const king = e.type === 'king', col = king ? BOSSC[e.boss || 0] : (ENC[e.type] || ENC.gloop)[0];
    a.col = new T.Color(col);
    const ghost = e.type === 'ghost';
    const mat = new T.MeshPhongMaterial({ color: col, shininess: 70, specular: 0x666666, transparent: true, opacity: ghost ? 0.75 : 0.93 });
    a.mat = mat;
    if (e.type === 'beetle') {
      a.parts.blob = P(body, G.sph, mat, 0, 0.26, 0, 0.34, 0.27, 0.3, 0, 0, 0, false);
      for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) P(body, G.cyl, 0x1a2a4a, i * 0.14, 0.06, s * 0.2, 0.025, 0.14, 0.025, s * 0.6, 0, 0, false);
      const hat = new T.Group(); hat.position.y = 0.44; body.add(hat); a.parts.acorn = hat;
      P(hat, g2.hemi, 0x9a6230, 0, 0, 0, 0.3, 0.18, 0.28); P(hat, G.cyl, 0x6a3a12, 0, 0.2, 0, 0.03, 0.08);
      a.face = face(body, 0.34, 0.24, 0.06, 0.075, fx);
    } else {
      a.parts.blob = P(body, g2.sph2, mat, 0, 0.3, 0, 0.36, 0.32, 0.34, 0, 0, 0, false);
      const sk = new T.Mesh(g2.sph2, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })); sk.scale.set(0.05, 0.09, 0.03); sk.position.set(-0.17, 0.44, 0.24); sk.rotation.z = 0.5; body.add(sk);
      a.face = face(body, 0.42, 0.27, 0.07, 0.085, fx, { angry: king && !((e.boss || 0) > 0 && e.boss !== 2) });
      if (e.type === 'hopper') for (const s of [-1, 1]) P(body, G.sph, 0xa8581a, s * 0.18, 0.03, 0.08, 0.1, 0.05, 0.12);
      if (e.type === 'splitter') for (const [x, y, z, r] of [[0.1, 0.36, 0.15, 0.06], [0.18, 0.22, 0.05, 0.04], [-0.06, 0.18, 0.2, 0.04]]) P(body, G.sph, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }), x, y, z, r);
      if (e.type === 'bouncy') { P(body, g2.ring, 0xffffff, 0, 0.3, 0, 0.34, 0.34, 0.34, Math.PI / 2, 0, 0, false); P(body, g2.ring, 0x5078ff, 0, 0.3, 0, 0.34, 0.34, 0.34, 0, 0, 0, false); }
      if (e.type === 'mama') for (const s of [-1, 1]) P(body, G.sph, 0xff7ab8, s * 0.11, 0.62, 0, 0.11, 0.07, 0.06, 0, 0, s * 0.4);
      if (e.type === 'ice') for (let i = 0; i < 5; i++) P(body, G.cone, 0xffffff, (i - 2) * 0.08, 0.66 + (i % 2) * 0.05, 0, 0.045, 0.14 + (i % 2) * 0.08);
      if (e.type === 'gummy') for (const [c, x, y, z] of [[0xffe14a, -0.14, 0.46, 0.18], [0x7ad6ff, 0.1, 0.52, 0.1], [0xffffff, 0.2, 0.38, 0.2], [0x9de07a, -0.22, 0.3, 0.22], [0xffe14a, 0.04, 0.58, -0.05]]) P(body, g2.cap, c, x, y, z, 0.02, 0.08, 0.02, 1.2, 0, x * 9, false);
      if (e.type === 'shield') { const sh = new T.Group(); sh.position.set(fx * 0.36, 0.32, 0.12); body.add(sh); a.parts.shield = sh; P(sh, G.sph, 0x4faf3a, 0, 0, 0, 0.06, 0.34, 0.22, 0, 0, fx * 0.15); }
      if (e.type === 'balloon') {
        const b = new T.Group(); body.add(b); a.parts.balloon = b;
        P(b, G.cyl, 0x7a5a5a, 0, 0.78, 0, 0.008, 0.36, 0.008, 0, 0, 0, false);
        P(b, G.sph, 0xff4a6a, 0, 1.1, 0, 0.22, 0.26, 0.22);
      }
      if (king) {
        const h = new T.Group(); h.position.y = 0.6; body.add(h); const b = e.boss || 0;
        if (b === 0 || b === 5) { const c = b === 0 ? 0xf2b01a : 0xff8ad0; P(h, G.cyl, c, 0, 0.05, 0, 0.2, 0.1); for (let i = 0; i < 5; i++) { const an = i / 5 * Math.PI * 2; P(h, G.cone, c, Math.cos(an) * 0.17, 0.17, Math.sin(an) * 0.17, 0.05, 0.16); } P(h, G.sph, b === 0 ? 0xff4a8a : 0x7ad6ff, 0, 0.08, 0.2, 0.04); }
        else if (b === 1) { P(h, g2.hemi, 0xd0302a, 0, -0.05, 0, 0.4, 0.28); for (const [x, z] of [[-0.18, 0.18], [0.12, 0.24], [0.22, -0.05], [-0.1, -0.2]]) P(h, G.sph, WHITE, x, 0.12, z, 0.06, 0.03, 0.06); }
        else if (b === 2) { pumpkin(h, 0.55); h.position.y = 0.48; }
        else if (b === 3) { P(h, G.cone, 0x5aa8ff, 0, 0.16, 0, 0.22, 0.36); P(h, G.cyl, 0xffffff, 0, -0.02, 0, 0.24, 0.06); P(h, G.sph, 0xffffff, 0, 0.36, 0, 0.06); }
        else if (b === 4) { P(h, G.sph, 0xfff4a0, 0, 0.12, 0, 0.12); P(h, G.sph, new T.MeshBasicMaterial({ color: 0xffffcc }), 0.26, 0.05, 0, 0.04); P(h, G.sph, new T.MeshBasicMaterial({ color: 0xffffcc }), -0.26, 0.0, 0, 0.04); }
      }
    }
    // ice "slow" sparkle
    a.parts.frost = P(body, G.sph, ICE, 0, 0.3, 0, 0.42, 0.38, 0.4, 0, 0, 0, false); a.parts.frost.castShadow = false; a.parts.frost.visible = false;
    return a;
  }
  const blinkOf = (t, seed) => ((t * 0.37 + seed * 7.3) % 4.2) < 0.12;
  function dispose(a) { if (a.mat) a.mat.dispose(); }
  // per frame: sync 3D actors with game lists
  function actors(o) {
    if (!R) return false;
    if (!AG.root) { AG.root = new T.Group(); scene.add(AG.root); }
    const { plants, enemies, scr, t, cl, portrait } = o; const seen = new Set();
    const fxP = portrait ? 0 : 1, fxE = portrait ? 0 : -1;
    const S = cl * 1.18;
    for (const p of plants) {
      seen.add(p); let a = AG.map.get(p);
      if (!a) { a = makePlant(p.type, fxP); a.kind = 'p'; AG.map.set(p, a); AG.root.add(a.g); a.g.scale.setScalar(S); }
      const [x, y] = scr(p.row, p.x); a.g.position.set(gx(x), -cl * 0.02, gz(y) + cl * 0.3);
      const br = Math.sin(t * 2.6 + p.seed * 9) * 0.035, sq = p.kick > 0 ? p.kick : 0, pop = p.pop > 0 ? p.pop * 0.6 * Math.sin(p.pop * 20) : 0;
      a.body.scale.set(1 + sq * 0.12 - br * 0.5 + pop, 1 - sq * 0.12 + br + pop, 1 + sq * 0.12 - br * 0.5 + pop);
      a.body.position.x = p.hurtT > 0 ? Math.sin(t * 60) * 0.03 : 0;
      if (a.face) { const bl = blinkOf(t, p.seed) || p.frozenT > 0 || (p.type === 'potato' && p.arm > 0); for (const e of a.face.eyes) e.scale.y = bl ? 0.12 : 1; }
      if (p.type === 'bomb' || p.type === 'chili') { const sw = p.fuse >= 0 ? (1 - p.fuse / 0.9) * 0.3 + Math.sin(t * 40) * 0.03 : 0; a.body.scale.multiplyScalar(1 + sw); if (a.parts.spark) a.parts.spark.visible = Math.sin(t * 30) > 0; }
      if (p.type === 'potato') { const armed = p.arm <= 0; a.parts.light.visible = armed && Math.sin(t * 8) > 0; a.parts.pot.position.y = armed ? 0.14 : 0.06; }
      if (p.type === 'dewcap' && a.parts.cap) a.parts.cap.scale.y = 0.34 * (1 + Math.max(0, 1 - p.timer / 1.2) * 0.15);
      if (p.type === 'sunbloom' && a.parts.head) a.parts.head.rotation.z = Math.sin(t * 1.5 + p.seed * 5) * 0.15;
      if (p.type === 'starfruit' && a.parts.star) a.parts.star.rotation.y = Math.sin(t * 2 + p.seed) * 0.4;
      // pumpkin shell armor + frozen cube
      const shelled = p.shell > 0;
      if (shelled && !a.shell) { a.shell = new T.Group(); pumpkin(a.shell, 1.35); a.shell.children.forEach(m => { if (m.material !== INK) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.85; } }); a.g.add(a.shell); }
      if (a.shell) a.shell.visible = shelled;
      if (p.frozenT > 0 && !a.ice) { a.ice = new T.Mesh(G.box, ICE); a.ice.scale.set(0.8, 0.95, 0.7); a.ice.position.y = 0.45; a.g.add(a.ice); }
      if (a.ice) a.ice.visible = p.frozenT > 0;
    }
    for (const e of enemies) {
      seen.add(e); let a = AG.map.get(e);
      if (!a) { a = makeSlime(e, fxE); a.kind = 'e'; AG.map.set(e, a); AG.root.add(a.g); }
      const sc = e.type === 'king' ? 1.75 : e.small ? 0.72 : e.type === 'splitter' ? 1.25 : e.type === 'mama' ? 1.35 : e.type === 'zippy' || e.type === 'bouncy' ? 0.85 : 1;
      a.g.scale.setScalar(S * sc * (e.spawnT > 0 ? 0.6 : 1));
      const [x, y] = scr(e.vr == null ? e.row : e.vr, e.x);
      const flying = e.type === 'balloon' && e.fly !== false;
      let hop = 0;
      if (e.type === 'hopper') hop = Math.abs(Math.sin(t * 5 + e.seed)) * 0.1;
      if (e.type === 'bouncy') hop = Math.abs(Math.sin(t * 6 + e.seed)) * 0.16;
      if (flying) hop = 0.46 + Math.sin(t * 2 + e.seed * 3) * 0.05;
      if (e.jump > 0) hop = Math.sin((1 - e.jump / 0.7) * Math.PI) * 0.6;
      a.g.position.set(gx(x), -cl * 0.02 + hop * S * sc * 0.9, gz(y) + cl * 0.3);
      const wob = Math.sin(t * 7 + e.seed * 5); let sx = 1 + wob * 0.05, sy = 1 - wob * 0.05;
      if (e.eating) { const k = Math.abs(Math.sin(t * 9)); sx += k * 0.1; sy -= k * 0.1; }
      a.body.scale.set(sx, sy, sx);
      if (a.parts.balloon) a.parts.balloon.visible = flying;
      if (a.parts.shield) a.parts.shield.visible = e.shield > 0;
      if (a.parts.acorn) a.parts.acorn.visible = e.armor > 0;
      const slow = e.slowT > 0; a.parts.frost.visible = slow;
      if (a.mat) {
        if (e.flash > 0) a.mat.color.setHex(0xffffff); else if (slow) a.mat.color.setHex(0xbfefff); else a.mat.color.copy(a.col);
        const ghosty = (e.type === 'ghost' && (e.x == null || e.x > 6.5)) || e.ghostT > 0;
        a.mat.opacity = ghosty ? 0.3 + Math.sin(t * 4 + e.seed) * 0.1 : e.type === 'ghost' ? 0.75 : 0.93;
        a.g.visible = true;
      }
      if (a.face) { const bl = blinkOf(t, e.seed); for (const ey of a.face.eyes) ey.scale.y = bl ? 0.12 : 1; a.face.mouth.scale.y = (e.eating ? 1.6 : 1) * a.face.mouth.scale.x; }
    }
    for (const [k, a] of AG.map) if (!seen.has(k)) { AG.root.remove(a.g); dispose(a); AG.map.delete(k); }
    return true;
  }
  function clearActors() { if (!AG.root) return; for (const [k, a] of AG.map) { AG.root.remove(a.g); dispose(a); } AG.map.clear(); }
  // shadows flag follows quality: rebuild actors when quality changes
  let lastQ = -1;
  function syncQ() { if (lastQ !== Q) { lastQ = Q; clearActors(); } }
  // automatic quality: measure frame time for the first seconds of play
  const fpsM = { n: 0, sum: 0, last: 0, done: false };
  function autoTune() {
    if (gfx !== 'auto' || fpsM.done) return; const now = performance.now();
    if (fpsM.last) { const dt = now - fpsM.last; if (dt < 250) { fpsM.sum += dt; fpsM.n++; } }
    fpsM.last = now;
    if (fpsM.n >= 150) { const avg = fpsM.sum / fpsM.n; if (avg > 22 && Q > 0) { Q--; built = ''; fpsM.n = 0; fpsM.sum = 0; } else fpsM.done = true; }
  }

  function frame(o) {
    if (!R) return false;
    syncQ(); autoTune();
    const key = o.w + 'x' + o.h + ':' + o.lay.cell.toFixed(2) + ':' + o.lay.portrait + ':' + o.world + ':' + Q;
    if (key !== built) { built = key; build(o); }
    let act = false; if (o.plants) act = actors(o); else if (AG.root) clearActors();
    R.render(scene, cam); return act;
  }
  window.Garden3D = { init, frame, setQ, get q() { return Q; }, get gfx() { return gfx; }, get ok() { return !!R; } };
})();
