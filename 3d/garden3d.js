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
  function setQ(v) { gfx = v; store.set('gfx', v); Q = v === 'auto' ? guessQ() : Math.max(0, ['low', 'med', 'high'].indexOf(v)); built = ''; }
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
      if (!lay.portrait) { const y = lay.by + (i + 0.5) * lay.bh / (n * 2), x = lay.bx - cl * 0.3; m(G.box, fw, gx(x), cl * 0.2 - th, gz(y), cl * 0.09, cl * 0.62, gz(cl * 0.18)); }
      else { const x = lay.bx + (i + 0.5) * lay.bw / (n * 2), y = lay.by + lay.bh + cl * 0.3; m(G.box, fw, gx(x), cl * 0.2 - th, gz(y), cl * 0.18, cl * 0.62, cl * 0.09); }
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
    hemi.intensity = night ? 0.45 : 0.72; sun.intensity = night ? 0.3 : 0.62; sun.color.setHex(night ? 0x9ab0ff : world === 2 ? 0xffe0b0 : 0xfff3dd);
    sun.castShadow = Q > 0; const ms = [512, 1024, 2048][Q]; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    const cx = W / 2, cz = gz(H / 2), span = Math.max(W, gz(H)) * 0.8;
    sun.position.set(cx - span * 0.5, span * 1.2, cz - span * 0.6); sun.target.position.set(cx, 0, cz);
    const sc2 = sun.shadow.camera; sc2.left = -span * 1.4; sc2.right = span * 1.4; sc2.top = span * 1.4; sc2.bottom = -span * 1.4; sc2.near = 1; sc2.far = span * 5; sc2.updateProjectionMatrix(); sun.shadow.bias = -0.0005;
  }
  function frame(o) {
    if (!R) return;
    const key = o.w + 'x' + o.h + ':' + o.lay.cell.toFixed(2) + ':' + o.lay.portrait + ':' + o.world + ':' + Q;
    if (key !== built) { built = key; build(o); }
    R.render(scene, cam);
  }
  window.Garden3D = { init, frame, setQ, get gfx() { return gfx; }, get ok() { return !!R; } };
})();
