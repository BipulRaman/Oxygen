/* The 3D stack. createStackScene() returns { layout, render, corners } or throws if WebGL is unavailable. */
function createStackScene(canvas) {
  const T = window.THREE;
  const W = 5.4;
  const D = 4;
  const PX = 380; // texture pixels per scene unit
  const FONT = '"Mona Sans", "Segoe UI", sans-serif';
  const css = getComputedStyle(document.documentElement);
  const tone = (name) => css.getPropertyValue(`--${name}`).trim();
  const INK = tone('ink');
  const ACCENT = tone('accent');
  const SPARK = tone('spark');
  const LAYER = tone('layer');
  const LAYER_TILE = tone('layer-tile');
  const SOFT = tone('scene-soft');

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(24, 1, 1, 80);
  const root = new T.Group();
  scene.add(root);

  /* ---------- Studio lighting ---------- */

  const studio = new T.Scene();
  const panel = (x, y, z, w, h, power) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(power, power, power) }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  studio.add(new T.Mesh(new T.BoxGeometry(40, 40, 40), new T.MeshBasicMaterial({ color: 0xa2a8ac, side: T.BackSide })));
  panel(0, 17, -5, 22, 9, 5.5);
  panel(-17, 7, 7, 7, 16, 4);
  panel(16, 5, -8, 5, 18, 3);
  panel(4, 2, 18, 22, 5, 2.6);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.035).texture;
  scene.environmentIntensity = 0.56;
  pmrem.dispose();

  const key = new T.DirectionalLight(0xffffff, 1.75);
  key.position.set(-11, 25, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 6, far: 44 });
  key.shadow.radius = 9;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  scene.add(key);

  /* ---------- Building blocks ---------- */

  const metal = (color, roughness, metalness, clearcoat = 0) => new T.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat, clearcoatRoughness: 0.22 });
  const mats = {
    ceramic: metal('#f7f8f8', 0.38, 0, 0.5),
    accent: metal(ACCENT, 0.42, 0.05, 0.5),
    graphite: metal(LAYER, 0.48, 0.3, 0.3),
    slate: metal(LAYER_TILE, 0.42, 0.3, 0.35),
    spark: metal(SPARK, 0.42, 0.05, 0.5),
    aluminium: metal(tone('metal'), 0.34, 0.8),
    titanium: metal('#3b3e41', 0.3, 0.9, 0.2),
  };

  function outline(w, d, r) {
    const s = new T.Shape();
    const x = w / 2;
    const y = d / 2;
    s.moveTo(-x + r, -y);
    s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
    s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
    s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
    s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
    return s;
  }

  function texture(w, d, draw) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * PX);
    c.height = Math.round(d * PX);
    const g = c.getContext('2d');
    draw(g, c.width, c.height);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  // A rounded slab lying flat with its base at y = 0. `draw` paints the top face.
  function slab(w, d, h, r, mat, draw) {
    const b = Math.min(0.022, h / 3);
    const g = new T.Group();
    const geo = new T.ExtrudeGeometry(outline(w - b * 2, d - b * 2, Math.max(r - b, 0.01)), {
      depth: h - b * 2, bevelSize: b, bevelThickness: b, bevelSegments: 4, curveSegments: 20,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, b, 0);
    const body = new T.Mesh(geo, mat);
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    if (draw) {
      const fw = w - b * 2;
      const fd = d - b * 2;
      const face = new T.ShapeGeometry(outline(fw, fd, Math.max(r - b, 0.01)), 20);
      const p = face.attributes.position;
      const uv = face.attributes.uv;
      for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) / fw + 0.5, p.getY(i) / fd + 0.5);
      face.rotateX(-Math.PI / 2);
      const top = new T.Mesh(face, new T.MeshPhysicalMaterial({
        map: texture(fw, fd, draw), roughness: mat.roughness, metalness: mat.metalness * 0.4,
        clearcoat: mat.clearcoat, clearcoatRoughness: 0.2,
      }));
      top.position.y = h + 0.002;
      top.receiveShadow = true;
      g.add(top);
    }
    g.height = h;
    return g;
  }

  const text = (g, str, x, y, size, color, weight = 560, align = 'left') => {
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.letterSpacing = `${-size * 0.018}px`;
    g.fillText(str, x, y);
  };
  const box = (g, x, y, w, h, r, fill) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fillStyle = fill;
    g.fill();
  };

  /* ---------- Interface: a dashboard and a phone ---------- */

  function drawDashboard(g, w, h) {
    g.fillStyle = '#fbfcfc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f0f2f3'; g.fillRect(0, 0, 420, h);
    box(g, 60, 64, 64, 64, 18, SPARK);
    text(g, 'Northline', 144, 111, 44, INK, 640);
    ['Orders', 'Customers', 'Stock', 'Reports', 'Settings'].forEach((label, i) => {
      const y = 200 + i * 92;
      if (!i) box(g, 40, y, 340, 74, 18, INK);
      box(g, 66, y + 25, 24, 24, 7, i ? '#c5cad3' : SPARK);
      text(g, label, 112, y + 51, 39, i ? SOFT : '#ffffff', i ? 540 : 620);
    });
    text(g, 'Orders', 490, 138, 76, INK, 600);
    box(g, w - 340, 72, 270, 82, 20, INK);
    text(g, 'New order', w - 205, 125, 33, '#ffffff', 600, 'center');

    [['Open', '128'], ['To pack', '14'], ['Late', '2']].forEach(([label, value], i) => {
      const x = 490 + i * 500;
      text(g, label, x, 250, 40, SOFT, 540);
      text(g, value, x, 344, 94, i === 2 ? '#c93a0c' : INK, 560);
      if (i) { g.fillStyle = '#e0e4e7'; g.fillRect(x - 46, 218, 2, 130); }
    });

    const top = 440;
    const base = 800;
    const left = 490;
    const right = w - 70;
    [0, 1, 2, 3].forEach((i) => { g.fillStyle = '#e6eaec'; g.fillRect(left, top + i * 120, right - left, 2); });
    const pts = [0.28, 0.42, 0.36, 0.55, 0.5, 0.74, 0.66, 0.9].map((v, i) => [left + (i * (right - left)) / 7, base - v * (base - top)]);
    const curve = () => {
      g.beginPath(); g.moveTo(...pts[0]);
      for (let i = 1; i < pts.length; i += 1) {
        const mx = (pts[i - 1][0] + pts[i][0]) / 2;
        g.bezierCurveTo(mx, pts[i - 1][1], mx, pts[i][1], ...pts[i]);
      }
    };
    curve(); g.lineTo(right, base); g.lineTo(left, base); g.closePath();
    const wash = g.createLinearGradient(0, top, 0, base);
    wash.addColorStop(0, `${ACCENT}33`); wash.addColorStop(1, `${ACCENT}00`);
    g.fillStyle = wash; g.fill();
    curve(); g.strokeStyle = ACCENT; g.lineWidth = 9; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.arc(pts[5][0], pts[5][1], 17, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 9; g.stroke();
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d, i) => text(g, d, left + 60 + i * 205, base + 58, 36, SOFT, 540));

    [['1042', 'Alder Bakery', 'To pack', `${SPARK}88`, INK], ['1041', 'Quay Clinic', 'Sent', '#bfe3cf', '#0d3d25'], ['1040', 'Mason Print', 'Sent', '#bfe3cf', '#0d3d25'],
      ['1039', 'Riverside School', 'Sent', '#bfe3cf', '#0d3d25'], ['1038', 'Tully Hardware', 'Sent', '#bfe3cf', '#0d3d25']].forEach(([no, who, st, bg, fg], i) => {
      const y = 920 + i * 112;
      g.fillStyle = '#e6eaec'; g.fillRect(left, y, right - left, 2);
      text(g, no, left, y + 72, 41, SOFT, 540);
      text(g, who, left + 170, y + 72, 43, INK, 620);
      box(g, right - 210, y + 23, 210, 68, 18, bg);
      text(g, st, right - 105, y + 70, 38, fg, 640, 'center');
    });
  }

  function drawPhone(g, w, h) {
    g.fillStyle = '#fbfcfc'; g.fillRect(0, 0, w, h);
    box(g, w / 2 - 50, 20, 100, 24, 12, INK);
    text(g, 'Order 1042', 30, 118, 42, INK, 620);
    text(g, 'Alder Bakery', 30, 160, 31, SOFT, 540);
    [['Floor lamp', '2'], ['Oak shelf', '1'], ['Wall hook', '6']].forEach(([a, n], i) => {
      const y = 200 + i * 92;
      box(g, 24, y, w - 48, 78, 16, '#eff1f3');
      text(g, a, 42, y + 50, 32, INK, 580);
      text(g, n, w - 44, y + 50, 34, INK, 660, 'right');
    });
    box(g, 24, h - 108, w - 48, 80, 20, ACCENT);
    text(g, 'Mark packed', w / 2, h - 56, 34, '#ffffff', 660, 'center');
  }

  const face = slab(W, D, 0.15, 0.26, mats.ceramic, drawDashboard);
  const phone = slab(0.98, 1.98, 0.11, 0.17, mats.titanium);
  const glass = slab(0.9, 1.9, 0.02, 0.135, mats.ceramic, drawPhone);
  glass.position.y = 0.1;
  phone.add(glass);
  phone.position.set(2.35, 0.62, 1.15);
  face.add(phone);

  /* ---------- Logic: raised steps joined by live lines ---------- */

  const pulses = [];
  const dotGeo = new T.SphereGeometry(0.055, 16, 12);
  function wire(parent, points, y, width, mat, dotMat, offset) {
    for (let i = 1; i < points.length; i += 1) {
      const [x1, z1] = points[i - 1];
      const [x2, z2] = points[i];
      const m = new T.Mesh(new T.BoxGeometry(Math.abs(x2 - x1) + width, 0.02, Math.abs(z2 - z1) + width), mat);
      m.position.set((x1 + x2) / 2, y + 0.01, (z1 + z2) / 2);
      m.receiveShadow = true;
      parent.add(m);
    }
    const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    const dot = new T.Mesh(dotGeo, dotMat);
    dot.position.y = y + 0.045;
    parent.add(dot);
    pulses.push({ dot, points, lengths, total: lengths.reduce((a, b) => a + b, 0), offset });
  }
  const tile = (parent, x, z, w, d, h, r, y, mat, draw) => {
    const t = slab(w, d, h, r, mat, draw);
    t.position.set(x, y, z);
    parent.add(t);
    return t;
  };
  const label = (str, bg, fg, sub) => (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    text(g, str, w / 2, h / 2 + (sub ? 2 : 20), 60, fg, 620, 'center');
    if (sub) text(g, sub, w / 2, h / 2 + 58, 42, fg, 520, 'center');
  };

  const logic = slab(W, D, 0.15, 0.26, mats.accent);
  const lineMat = metal('#ffffff', 0.5, 0);
  const white = new T.MeshBasicMaterial({ color: SPARK });
  const LY = 0.15;
  wire(logic, [[-1.95, 0], [-0.55, 0]], LY, 0.035, lineMat, white, 0);
  wire(logic, [[-0.55, 0], [-0.55, -1.2], [0.95, -1.2]], LY, 0.035, lineMat, white, 0.35);
  wire(logic, [[-0.55, 0], [-0.55, 1.2], [0.95, 1.2]], LY, 0.035, lineMat, white, 0.8);
  wire(logic, [[0.95, -1.2], [2, -1.2], [2, 0]], LY, 0.035, lineMat, white, 0.6);
  wire(logic, [[0.95, 1.2], [2, 1.2], [2, 0]], LY, 0.035, lineMat, white, 0.1);
  tile(logic, -1.95, 0, 1.12, 0.74, 0.13, 0.14, LY, mats.ceramic, label('Order', '#fbfcfc', INK, 'comes in'));
  tile(logic, -0.55, 0, 1.12, 0.92, 0.2, 0.44, LY, mats.graphite, label('In stock?', LAYER, '#ffffff'));
  tile(logic, 0.95, -1.2, 1.24, 0.74, 0.13, 0.14, LY, mats.ceramic, label('Reserve', '#fbfcfc', INK, 'if yes'));
  tile(logic, 0.95, 1.2, 1.24, 0.74, 0.13, 0.14, LY, mats.ceramic, label('Reorder', '#fbfcfc', INK, 'if no'));
  tile(logic, 2, 0, 1.08, 0.74, 0.13, 0.36, LY, mats.graphite, label('Dispatch', LAYER, '#ffffff'));

  /* ---------- Data: linked records ---------- */

  const data = slab(W, D, 0.15, 0.26, mats.graphite);
  const record = (title, fields) => (g, w, h) => {
    g.fillStyle = LAYER_TILE; g.fillRect(0, 0, w, h);
    text(g, title, 40, 88, 58, '#ffffff', 620);
    box(g, w - 72, 54, 32, 32, 16, SPARK);
    fields.forEach(([a, b], i) => {
      const y = 130 + i * 122;
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(40, y, w - 80, 2);
      text(g, a, 40, y + 76, 42, 'rgba(255,255,255,.78)', 500);
      text(g, b, w - 40, y + 76, 42, '#ffffff', 580, 'right');
    });
  };
  const copper = metal(SPARK, 0.4, 0.1, 0.4);
  const hot = new T.MeshBasicMaterial({ color: '#ffffff' });
  wire(data, [[-1.6, -0.98], [0.05, -0.98], [0.05, 0]], LY, 0.035, copper, hot, 0);
  wire(data, [[-1.6, 0.98], [0.05, 0.98], [0.05, 0]], LY, 0.035, copper, hot, 0.5);
  wire(data, [[0.05, 0], [1.6, 0]], LY, 0.035, copper, hot, 0.25);
  tile(data, -1.58, -0.98, 1.72, 1.36, 0.12, 0.12, LY, mats.slate, record('Customers', [['Name', 'Alder Bakery'], ['Orders', '46'], ['Since', '2021']]));
  tile(data, -1.58, 0.98, 1.72, 1.36, 0.12, 0.12, LY, mats.slate, record('Stock', [['Floor lamp', '38'], ['Oak shelf', '12'], ['Wall hook', '204']]));
  tile(data, 1.55, 0, 1.8, 1.96, 0.12, 0.12, LY, mats.slate, record('Orders', [['Number', '1042'], ['Customer', 'Alder Bakery'], ['Items', '9'], ['Status', 'To pack'], ['Due', 'Today']]));
  tile(data, 0.05, 0, 0.36, 0.36, 0.14, 0.18, LY, mats.spark);

  /* ---------- Infrastructure: modules with status lights ---------- */

  const infra = slab(W, D, 0.15, 0.26, mats.aluminium);
  const leds = [];
  const ledGeo = new T.CircleGeometry(0.035, 20);
  ledGeo.rotateX(-Math.PI / 2);
  [['Web', 'Two copies'], ['API', 'Two copies'], ['Database', 'Replicated'], ['Backups', 'Every night'],
    ['Search', 'Indexed'], ['Email', 'Queued'], ['Releases', 'Automatic'], ['Files', 'Encrypted'],
    ['Monitoring', 'All day'], ['Alerts', 'On'], ['Logs', 'Kept'], ['Domain', 'Secured']].forEach(([a, b], i) => {
    const x = -1.92 + (i % 4) * 1.28;
    const z = -1.22 + Math.floor(i / 4) * 1.22;
    const on = i === 6;
    const m = tile(infra, x, z, 1.12, 1.04, 0.2, 0.12, LY, on ? mats.spark : mats.ceramic, (g, w, h) => {
      g.fillStyle = on ? SPARK : '#f6f7f8'; g.fillRect(0, 0, w, h);
      text(g, a, 34, h - 92, 61, INK, 620);
      text(g, b, 34, h - 38, 43, on ? INK : SOFT, 540);
    });
    const led = new T.Mesh(ledGeo, new T.MeshBasicMaterial({ color: on ? '#ffffff' : '#1f9d62' }));
    led.position.set(0.4, 0.206, -0.36);
    m.add(led);
    leds.push(led);
  });

  const layers = [face, logic, data, infra];
  layers.forEach((l) => root.add(l));

  // Soft shadow on the ground beneath the whole stack.
  const shadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, 'rgba(12,16,20,.62)'); r.addColorStop(0.45, 'rgba(12,16,20,.3)'); r.addColorStop(1, 'rgba(12,16,20,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    return new T.CanvasTexture(c);
  })();
  const ground = new T.Mesh(new T.PlaneGeometry(W * 1.6, D * 1.75), new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  root.add(ground);

  /* ---------- Poses ---------- */

  // `ys` are layer heights, `fit` lists the layers that must stay fully in view.
  const POSES = [
    { elev: 27, yaw: 36, ys: [1.62, 0.52, -0.56, -1.62], fit: [0, 1, 2, 3], ground: 0.6 },
    { elev: 47, yaw: 21, ys: [0, -0.62, -1.06, -1.5], fit: [0], ground: 0.6 },
    { elev: 47, yaw: -19, ys: [11, 0, -0.62, -1.06], fit: [1], ground: 0.5 },
    { elev: 48, yaw: 21, ys: [14, 11, 0, -0.62], fit: [2], ground: 0.6 },
    { elev: 46, yaw: -21, ys: [17, 14, 11, 0], fit: [3], ground: 0.5 },
    { elev: 29, yaw: 43, ys: [0.42, 0.12, -0.18, -0.48], fit: [0, 1, 2, 3], ground: 0.6 },
  ];
  const mix = (a, b, k) => a + (b - a) * k;
  const rad = Math.PI / 180;
  const v = new T.Vector3();
  let size = { w: 1, h: 1 };
  let views = [];

  function aim(elev, yaw, dist) {
    camera.position.set(0, Math.sin(elev * rad) * dist, Math.cos(elev * rad) * dist);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    root.rotation.set(0, yaw * rad, 0);
    root.updateMatrixWorld();
  }
  const project = (x, y, z) => {
    v.set(x, y, z).applyMatrix4(root.matrixWorld).project(camera);
    return [((v.x + 1) / 2) * size.w, ((1 - v.y) / 2) * size.h];
  };
  function bounds(pose) {
    const pts = [];
    pose.fit.forEach((n) => {
      const y = pose.ys[n];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const dy of [0, 0.32]) pts.push(project((sx * W) / 2, y + dy, (sz * D) / 2));
      if (n === 0) for (const x of [1.86, 2.84]) for (const z of [0.16, 2.14]) pts.push(project(x, y + 0.75, z));
    });
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  }

  // Finds the camera distance and offset that fit each pose inside its own region of the screen.
  function layout(w, h, regions, dpr) {
    size = { w, h };
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.clearViewOffset();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    views = POSES.map((pose, i) => {
      const r = regions[i];
      let dist = 16;
      let b;
      for (let n = 0; n < 9; n += 1) {
        aim(pose.elev, pose.yaw, dist);
        b = bounds(pose);
        dist = Math.max(7, dist * Math.max((b.r - b.l) / r.w, (b.b - b.t) / r.h));
      }
      aim(pose.elev, pose.yaw, dist);
      b = bounds(pose);
      return { dist, x: r.x + r.w / 2 - (b.l + b.r) / 2, y: r.y + r.h / 2 - (b.t + b.b) / 2 };
    });
  }

  function render({ index, k, open, swayX, swayY, time }) {
    const a = POSES[index];
    const b = POSES[index + 1];
    const va = views[index];
    const vb = views[index + 1];
    const idle = Math.sin(time / 2800);
    layers.forEach((l, n) => {
      const y = mix(a.ys[n], b.ys[n], k) * open;
      l.position.y = y + idle * 0.018 * (2 - n);
      l.visible = y < 9;
    });
    phone.position.y = 0.42 + 0.22 * open + idle * 0.03;
    const low = Math.min(...layers.filter((l) => l.visible).map((l) => l.position.y));
    ground.position.y = low - 0.75;
    ground.material.opacity = mix(a.ground, b.ground, k);

    pulses.forEach((p) => {
      let d = ((time / 2600 + p.offset) % 1) * p.total;
      let i = 0;
      while (i < p.lengths.length - 1 && d > p.lengths[i]) { d -= p.lengths[i]; i += 1; }
      const f = Math.min(1, d / p.lengths[i]);
      p.dot.position.x = mix(p.points[i][0], p.points[i + 1][0], f);
      p.dot.position.z = mix(p.points[i][1], p.points[i + 1][1], f);
    });
    leds.forEach((l, i) => l.scale.setScalar(0.85 + 0.3 * Math.max(0, Math.sin(time / 700 + i * 1.7))));

    camera.setViewOffset(size.w, size.h, -mix(va.x, vb.x, k), -mix(va.y, vb.y, k), size.w, size.h);
    aim(mix(a.elev, b.elev, k) - swayY * 5, mix(a.yaw, b.yaw, k) + swayX * 8 + idle * 0.8, mix(va.dist, vb.dist, k));
    renderer.render(scene, camera);
  }

  // Screen position of each layer's right-hand corner, used to pin the labels.
  const corners = () => layers.map((l) => project(W / 2, l.position.y + 0.08, D / 2 - 0.2)).map((p, i) => {
    const q = project(W / 2, layers[i].position.y + 0.08, -D / 2 + 0.2);
    return q[0] > p[0] ? q : p;
  });

  return { layout, render, corners };
}
