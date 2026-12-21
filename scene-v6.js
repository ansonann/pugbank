"use strict";
// Original articulated pup and miniature garden. Local Three.js, no model or texture requests.
window.makeShibaScene = function (host) {
  const T = THREE,
    PI = Math.PI,
    { sin, cos, abs, max, min } = Math;
  const renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const world = new T.Scene(),
    cam = new T.OrthographicCamera(-3, 3, 2, -2, 0.01, 65);
  const materials = new Map(),
    sphere = new T.SphereGeometry(1, 24, 16),
    tiny = new T.SphereGeometry(1, 10, 7),
    box = new T.BoxGeometry(),
    cyl = new T.CylinderGeometry(1, 1, 1, 32);
  const round = (r, h) => new T.CapsuleGeometry(r, h, 6, 16);
  function mat(color) {
    if (typeof color === "object") return color;
    if (!materials.has(color))
      materials.set(
        color,
        new T.MeshStandardMaterial({ color, roughness: 0.81 }),
      );
    return materials.get(color);
  }
  function at(parent, obj, x = 0, y = 0, z = 0) {
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  }
  const group = (p, ...xyz) => at(p, new T.Group(), ...xyz);
  function piece(p, geo, color, x, y, z, w = 1, h = 1, d = 1) {
    const o = at(p, new T.Mesh(geo, mat(color)), x, y, z);
    o.scale.set(w, h, d);
    return o;
  }
  const ball = (p, c, x, y, z, w, h = w, d = w) =>
    piece(p, w < 0.12 && h < 0.2 ? tiny : sphere, c, x, y, z, w, h, d);
  const block = (p, c, x, y, z, w, h, d) => piece(p, box, c, x, y, z, w, h, d);
  const tube = (p, c, r, points) =>
    piece(
      p,
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v))),
        24,
        r,
        12,
      ),
      c,
      0,
      0,
      0,
    );
  const ring = (p, c, x, y, z, r, t) => {
    const q = piece(p, new T.TorusGeometry(r, t, 10, 32), c, x, y, z);
    q.rotation.x = PI / 2;
    return q;
  };
  function section(p, c, profiles) {
    const pts = [],
      indices = [],
      n = 32;
    profiles.forEach(([y, rx, rz, x = 0, z = 0], i) => {
      for (let j = 0; j < n; j++) {
        const a = (2 * PI * j) / n;
        pts.push(x + rx * cos(a), y, z + rz * sin(a));
        const k = i * n + j,
          l = i * n + ((j + 1) % n);
        if (i) indices.push(k - n, k, l, l, l - n, k - n);
      }
    });
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return piece(p, geo, c, 0, 0, 0);
  }
  const shade = document.createElement("canvas");
  shade.width = shade.height = 128;
  const cc = shade.getContext("2d"),
    g = cc.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#300f05bb");
  g.addColorStop(0.65, "#3b1a0a51");
  g.addColorStop(1, "#39240e00");
  cc.fillStyle = g;
  cc.fillRect(0, 0, 128, 128);
  const shadowMat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shade),
    transparent: true,
    depthWrite: false,
  });
  function shadow(p, x, z, w, d, y = 0.012) {
    const q = piece(p, new T.PlaneGeometry(w, d), shadowMat, x, y, z);
    q.rotation.x = -PI / 2;
    return q;
  }
  const hemi = at(world, new T.HemisphereLight(0xfff6f1, 0xffd2b9, 1.85));
  const sun = at(world, new T.DirectionalLight(0xffeed3, 2.15), -4, 7, 4);
  const rim = at(world, new T.DirectionalLight(0xfffacc, 2.55), 3, 4, -5);
  const fur = "#ed8639",
    cream = "#fff1d6",
    amber = "#cf5924",
    ink = "#311c22";
  const garden = group(world),
    dog = group(world),
    spine = group(dog),
    neck = group(spine, 0, 1.67, 0.34);
  const floorMat = mat("#9ad682");
  block(garden, floorMat, 0, -0.15, -1, 16, 0.3, 12);
  const pupShadow = shadow(garden, 0, 0.08, 2.7, 2.2);
  const belly = ball(spine, fur, 0, 0.81, -0.12, 0.59, 0.64, 0.81);
  ball(spine, cream, 0, 0.79, 0.32, 0.48, 0.54, 0.42);
  const legs = [];
  for (const side of [-1, 1])
    for (const front of [false, true]) {
      const leg = group(
        spine,
        side * (front ? 0.295 : 0.355),
        0.72,
        front ? 0.405 : -0.52,
      );
      piece(leg, round(0.17, 0.31), fur, 0, -0.225, 0, 1.03, 1, 1);
      ball(leg, cream, 0, -0.534, 0.05, 0.192, 0.18, 0.224);
      if (!front) ball(leg, fur, 0, -0.02, -0.015, 0.245, 0.31, 0.24);
      const paw = group(leg, 0, -0.68, 0.05);
      ball(paw, "#d77b70", 0, 0, 0, 0.08, 0.026, 0.061);
      for (const i of [-1, 0, 1])
        ball(
          paw,
          "#de9686",
          i * 0.064,
          0,
          0.09 - abs(i) * 0.017,
          0.026,
          0.022,
          0.032,
        );
      legs.push({ leg, side, front });
    }
  const tail = group(spine, 0.35, 0.831, -0.62);
  tube(tail, fur, 0.17, [
    [0, 0, 0],
    [0.34, 0.16, -0.17],
    [0.58, 0.5, -0.23],
    [0.42, 0.82, -0.13],
    [0.1, 0.79, 0.02],
    [-0.04, 0.62, 0.04],
  ]);
  tube(tail, cream, 0.155, [
    [-0.04, 0.62, 0.04],
    [0.01, 0.48, 0.1],
    [0.17, 0.45, 0.15],
    [0.25, 0.5, 0.19],
  ]);
  ball(tail, cream, 0.25, 0.5, 0.19, 0.154);
  const head = group(neck);
  // Pear-shaped face, cream urajiro, eyebrows, rounded triangular ears.
  section(head, fur, [
    [-0.676, 0.01, 0.01],
    [-0.65, 0.38, 0.32],
    [-0.58, 0.605, 0.475],
    [-0.45, 0.795, 0.6],
    [-0.26, 0.922, 0.716],
    [-0.12, 0.936, 0.751],
    [0.12, 0.898, 0.756],
    [0.35, 0.802, 0.677],
    [0.52, 0.679, 0.568],
    [0.66, 0.45, 0.38],
    [0.723, 0.23, 0.22],
    [0.746, 0.005, 0.005],
  ]);
  const ears = [],
    eyes = [],
    smiles = [],
    brows = [];
  const black = new T.MeshStandardMaterial({
    color: "#271620",
    roughness: 0.25,
  });
  const glint = new T.MeshBasicMaterial({ color: "#fffdf5" });
  for (const s of [-1, 1]) {
    const ear = group(head, s * 0.545, 0.425, -0.06);
    ears.push({ ear, s });
    ear.rotation.z = -s * 0.23;
    section(ear, amber, [
      [-0.2, 0.32, 0.24],
      [0.03, 0.344, 0.255],
      [0.27, 0.262, 0.197],
      [0.5, 0.137, 0.133],
      [0.572, 0.074, 0.082],
      [0.594, 0.003, 0.003],
    ]);
    section(ear, "#ffad8f", [
      [0.015, 0.24, 0.044, 0, 0.206],
      [0.11, 0.22, 0.057, 0, 0.19],
      [0.28, 0.149, 0.042, 0, 0.173],
      [0.435, 0.047, 0.02, 0, 0.14],
      [0.46, 0.001, 0.002, 0, 0.14],
    ]);
    ball(head, cream, 0.454 * s, -0.316, 0.503, 0.444, 0.284, 0.21).rotation.y =
      s * 0.53;
    ball(head, cream, s * 0.16, -0.271, 0.677, 0.316, 0.238, 0.194);
    const eye = group(head, s * 0.378, 0.005, 0.69);
    eye.rotation.y = s * 0.325;
    ball(eye, black, 0, 0, 0, 0.096, 0.12, 0.065);
    ball(eye, glint, -0.024, 0.046, 0.054, 0.032);
    ball(eye, "#93644b", 0.024, -0.063, 0.047, 0.019);
    eyes.push(eye);
    brows.push({
      part: ball(head, cream, s * 0.41, 0.225, 0.647, 0.122, 0.057, 0.05),
      s,
    });
    ball(
      head,
      "#ff9d8a",
      s * 0.575,
      -0.164,
      0.674,
      0.106,
      0.051,
      0.035,
    ).rotation.y = s * 0.43;
    const smile = tube(head, ink, 0.019, [
      [s * 0.272, -0.017, 0.715],
      [s * 0.349, 0.044, 0.711],
      [s * 0.41, 0.044, 0.698],
      [s * 0.476, -0.017, 0.668],
    ]);
    smiles.push(smile);
    tube(head, ink, 0.017, [
      [0, -0.31, 0.858],
      [s * 0.07, -0.361, 0.867],
      [s * 0.158, -0.361, 0.858],
      [s * 0.202, -0.327, 0.844],
    ]);
  }
  ball(head, cream, 0, -0.446, 0.56, 0.431, 0.215, 0.206);
  const tongue = group(head, 0, -0.36, 0.825);
  ball(tongue, ink, 0, -0.016, 0, 0.115, 0.092, 0.026);
  ball(tongue, "#f47179", 0, -0.083, 0.014, 0.091, 0.111, 0.034);
  tube(tongue, "#ca5056", 0.007, [
    [0, -0.063, 0.049],
    [0, -0.096, 0.05],
    [0, -0.124, 0.044],
  ]);
  tube(head, ink, 0.015, [
    [0, -0.244, 0.864],
    [0, -0.279, 0.866],
    [0, -0.31, 0.86],
  ]);
  const nose = group(head, 0, -0.21, 0.852);
  section(nose, black, [
    [-0.09, 0.02, 0.02],
    [-0.07, 0.077, 0.043],
    [0.005, 0.14, 0.092],
    [0.058, 0.116, 0.06],
    [0.08, 0.022, 0.009],
  ]);
  ball(nose, "#926e60", -0.031, 0.034, 0.078, 0.037, 0.013, 0.01);
  const scarfMat = mat("#d72041"),
    scarf = group(spine, 0, 1.105, 0.125);
  ring(scarf, scarfMat, 0, 0, 0, 0.55, 0.093).scale.z = 1.06;
  const flap = piece(
    scarf,
    new T.ConeGeometry(0.33, 0.33, 3),
    scarfMat,
    0,
    -0.166,
    0.579,
  );
  flap.rotation.z = PI;
  flap.scale.z = 0.33;
  ball(scarf, "#ffe893", 0, -0.144, 0.684, 0.075);
  const hat = group(head, 0, 0.67, 0.075);
  const hatMat = mat("#ffbe30");
  ball(hat, hatMat, 0, 0.077, 0, 0.39, 0.193, 0.345);
  ball(hat, hatMat, 0, 0.002, 0.232, 0.425, 0.046, 0.291);
  ball(hat, cream, 0, 0.269, 0, 0.055);
  const leaf = group(hat, 0, 0.26, 0);
  for (const s of [-1, 1])
    ball(leaf, "#75bf50", s * 0.082, 0.086, 0, 0.125, 0.055, 0.055).rotation.z =
      s * 0.59;
  const paper = group(head, 0, -0.526, 0.95);
  block(paper, "#fff8d8", 0, 0, 0, 0.57, 0.34, 0.021);
  for (let s of [-1, 1])
    block(
      paper,
      "#dfa65a",
      s * 0.139,
      0.069,
      0.013,
      0.33,
      0.015,
      0.01,
    ).rotation.z = s * 0.54;
  ball(paper, "#e65269", 0, 0, 0.029, 0.052, 0.054, 0.012);
  const toys = group(world);
  const toy = group(toys),
    disc = group(toy),
    baseball = group(toy);
  const discMat = mat("#ff5758");
  piece(disc, cyl, discMat, 0, 0, 0, 0.36, 0.065, 0.36);
  ring(disc, cream, 0, 0.035, 0, 0.24, 0.018);
  ring(disc, discMat, 0, 0, 0, 0.346, 0.04);
  ball(baseball, "#ef5559", 0, 0, 0, 0.183);
  ring(baseball, cream, 0, 0, 0, 0.171, 0.023).rotation.z = 0.64;
  const bowl = group(garden, -1.42, 0.005, 1.15);
  shadow(bowl, 0, 0, 1.2, 0.95);
  piece(
    bowl,
    new T.CylinderGeometry(0.319, 0.417, 0.228, 40),
    "#ea634f",
    0,
    0.114,
    0,
  );
  ring(bowl, "#ffe0b7", 0, 0.225, 0, 0.32, 0.035);
  ball(bowl, "#7c3e2f", 0, 0.215, 0, 0.29, 0.02, 0.29);
  ball(bowl, cream, 0, 0.126, 0.367, 0.056, 0.051, 0.026);
  const kibble = group(bowl);
  for (let i = 0; i < 14; i++)
    ball(
      kibble,
      i % 2 ? "#b97026" : "#e6974b",
      (0.216 * cos(i * 2.39) * i) / 14,
      0.27 + 0.075 * (1 - i / 14),
      (0.218 * sin(i * 2.39) * i) / 14,
      0.075,
      0.062,
      0.065,
    );
  const mess = group(garden, 1.42, 0, 0.84);
  for (let i = 0; i < 3; i++)
    ball(
      mess,
      "#87472b",
      i === 2 ? -0.036 : 0,
      0.085 + i * 0.116,
      0,
      0.22 - i * 0.052,
      0.106,
      0.194 - i * 0.052,
    );
  shadow(mess, 0, 0, 0.76, 0.65);
  const carton = group(garden, 0, 0, 0.25);
  block(carton, "#d19a58", 0, 0.617, 0, 1.92, 1.22, 1.48);
  block(carton, "#744027", 0, 1.23, 0, 1.82, 0.035, 1.42);
  for (const s of [-1, 1])
    block(carton, "#dfae74", s * 1.22, 1.09, 0, 0.622, 0.039, 1.45).rotation.z =
      -s * 0.45;
  block(carton, "#ffdd99", 0, 0.62, 0.758, 0.28, 1.22, 0.012);
  block(carton, "#fff2c2", 0, 0.73, 0.8, 0.86, 0.584, 0.013).rotation.z = 0.09;
  for (let i = 0; i < 3; i++)
    block(
      carton,
      "#805438",
      0,
      0.81 - i * 0.103,
      0.812,
      0.546,
      0.027,
      0.012,
    ).rotation.z = 0.09;
  // Tiny timber house, planted terrace, distant hills and changing sky.
  const house = group(garden, -1.88, 0, -1.98);
  house.rotation.y = 0.36;
  const roofMat = mat("#d95549");
  block(house, "#ffdc97", 0, 0.63, 0, 1.5, 1.26, 1.42);
  for (let i = 0; i < 6; i++)
    block(house, "#ebb586", 0, 0.13 + i * 0.2, 0.711, 1.5, 0.015, 0.017);
  for (const s of [-1, 1])
    block(house, roofMat, s * 0.464, 1.478, 0, 1.17, 0.16, 1.82).rotation.z =
      -s * 0.56;
  block(house, "#ffdb9c", 0, 1.27, 0.05, 0.8, 0.8, 1.32).rotation.z = 0.785;
  block(house, "#744234", 0, 0.33, 0.734, 0.713, 0.67, 0.06);
  ball(house, "#744234", 0, 0.666, 0.737, 0.357, 0.353, 0.031);
  ball(house, "#f69759", 0, 1.298, 0.743, 0.193, 0.193, 0.046);
  ball(house, "#ffefbb", 0, 1.282, 0.79, 0.067, 0.05, 0.02);
  for (let j = -1; j <= 1; j++)
    ball(
      house,
      cream,
      j * 0.074,
      1.363 - abs(j) * 0.027,
      0.79,
      0.028,
      0.034,
      0.019,
    );
  shadow(house, 0, 0.3, 2.9, 2.4);
  const foliage = mat("#7eb865"),
    trees = group(garden);
  for (const [x, z, h] of [
    [2.145, -2.68, 2.3],
    [3.15, -3.28, 1.62],
    [-3.19, -3.23, 2.21],
  ]) {
    const t = group(trees, x, 0, z);
    piece(t, cyl, "#9e6852", 0, h * 0.48, 0, 0.124, h * 0.96, 0.124);
    ball(t, foliage, 0, h, 0, 0.73, 0.85, 0.77);
    ball(t, foliage, -0.44, h - 0.28, 0.025, 0.573, 0.594, 0.599);
    ball(t, foliage, 0.46, h - 0.39, 0.049, 0.61, 0.555, 0.604);
    for (const [xx, yy, zz] of [
      [-0.46, -0.25, 0.601],
      [0.21, 0.16, 0.71],
      [0.59, -0.431, 0.639],
    ])
      ball(t, "#ff8355", xx, h + yy, zz, 0.084);
  }
  for (let j = -8; j <= 8; j++) {
    const x = j * 0.44;
    piece(
      garden,
      round(0.12, 0.646),
      "#ffe4ba",
      x,
      0.38,
      -3.94,
      1.45,
      1,
      0.693,
    );
    ball(
      garden,
      j % 2 ? "#64af81" : "#8ccc78",
      x,
      0.117,
      -3.49,
      0.474,
      0.25 + sin(j) * 0.122,
      0.43,
    );
  }
  block(garden, "#ffce95", 0, 0.48, -4.03, 8, 0.111, 0.11);
  const flowers = group(garden);
  for (let i = 0; i < 20; i++) {
    const x = (i % 2 ? 1 : -1) * (1.72 + 0.61 * (1 + sin(i * 16))),
      z = 2 * cos(i * 7.33) - 0.01;
    const plant = group(flowers, x, 0, z);
    for (const side of [-1, 1])
      ball(
        plant,
        "#559e59",
        side * 0.081,
        0.122,
        0,
        0.057,
        0.168,
        0.06,
      ).rotation.z = side * -0.59;
    ball(
      plant,
      ["#ffb436", "#fff8cc", "#ff8785"][i % 3],
      0,
      0.254,
      0,
      0.09,
      0.076,
      0.08,
    );
  }
  for (let i = 0; i < 21; i++) {
    const x = 2.95 * sin(i * 33.2),
      z = 2.566 * cos(i * 6.96);
    if (x * x + z * z > 1.2)
      ball(garden, "#b3de83", x, 0.006, z, 0.11, 0.011, 0.066);
  }
  for (const [x, y] of [
    [-2.06, 0.16],
    [0, -0.18],
    [2.73, 0.06],
  ])
    ball(garden, "#7ab7a2", x, y, -5.92, 2.61, 0.91, 0.83);
  const clouds = group(garden),
    stars = group(garden);
  const cloudmat = new T.MeshBasicMaterial({ color: "#fff9dc" });
  for (const x of [-2.46, 1.16])
    for (let j = -1; j <= 1; j++)
      ball(
        clouds,
        cloudmat,
        x + j * 0.352,
        1.717 + x * 0.128,
        -6.038,
        0.406,
        j ? 0.16 : 0.312,
        0.26,
      );
  for (let j = 0; j < 24; j++)
    ball(
      stars,
      glint,
      3 * sin(j * 98),
      1.6 + cos(j * 7) * 0.6,
      -5.68,
      0.016 + (j % 3) * 0.009,
    );
  ball(stars, cloudmat, -1.95, 1.857, -5.56, 0.249);
  let data = {},
    call = false,
    raf = 0,
    run = false,
    action = "",
    start = 0,
    prev = 0,
    reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function size() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const height = call ? 3.57 : 4.17,
      width = (height * w) / h;
    cam.top = height / 2;
    cam.bottom = -height / 2;
    cam.left = -width / 2;
    cam.right = width / 2;
    const center = call ? 1.54 : 1.539;
    cam.position.set(0, center + (call ? 1.05 : 3.45), 11);
    cam.lookAt(0, center, 0);
    cam.updateProjectionMatrix();
    renderer.setPixelRatio(min(devicePixelRatio, 1.85));
    renderer.setSize(w, h, false);
  }
  const observer = new ResizeObserver(size);
  observer.observe(host);
  function update(d) {
    data = d;
    const night = d.night || d.room === "moon",
      pink = d.room === "sakura";
    host.style.background = call
      ? "transparent"
      : night
        ? "linear-gradient(#303368,#b984a3 67%)"
        : pink
          ? "linear-gradient(#f7b6ad,#ffebcc 62%)"
          : "linear-gradient(#89d7e1,#fff1c9 68%)";
    floorMat.color.set(night ? "#699996" : pink ? "#b7cf79" : "#99cf77");
    foliage.color.set(pink ? "#ffa7be" : night ? "#488a86" : "#82bd50");
    roofMat.color.set(pink ? "#e56891" : night ? "#6964ad" : "#cd5142");
    stars.visible = night;
    clouds.visible = !night;
    hemi.color.set(night && !call ? "#e4e1ff" : "#fff9f5");
    hemi.intensity = night && !call ? 1.55 : 1.85;
    sun.intensity = night && !call ? 1.62 : 2.05;
    discMat.color.set(
      { sun: "#ffad19", ocean: "#2e92de" }[d.disc] || "#f75552",
    );
    scarf.visible = !!d.scarf;
    scarfMat.color.set(d.scarf === "mint" ? "#11b399" : "#cf244b");
    hat.visible = !!d.hat;
    leaf.visible = d.hat === "sprout";
    hatMat.color.set(leaf.visible ? "#a5ce37" : "#ffb619");
    mess.visible = !!d.dirty;
    carton.visible = !!d.hiding;
    const fill=Math.max(0,Math.min(1,(d.satiety??100)/100));
    kibble.visible=fill>0;
    kibble.children.forEach((piece,i)=>{piece.visible=i<Math.ceil(fill*kibble.children.length)});
    garden.visible = !call;
  }
  const durations = {
    pat: 1.7,
    grump: 1.55,
    hungry: 1.85,
    nuzzle: 1.7,
    woof: 1.2,
    scratch: 2.2,
    ball: 3,
    disc: 3,
    clean: 1.5,
    feed: 2.4,
    happy: 2.6,
    return: 3.9,
    zoom: 2.6,
    wave: 2,
    bow: 1.8,
    loo: 1.9,
  };
  // Intersect the front-most visible mesh, including obstacles. Never use a screen region.
  const ray = new T.Raycaster(),
    point = new T.Vector2(),
    candidates = [];
  let frameReady = false;
  function hit(x, y) {
    if (
      !run ||
      !frameReady ||
      call ||
      data.hiding ||
      !dog.visible ||
      renderer.getContext().isContextLost()
    )
      return null;
    const r = canvas.getBoundingClientRect();
    if (
      !r.width ||
      !r.height ||
      x < r.left ||
      x >= r.right ||
      y < r.top ||
      y >= r.bottom
    )
      return null;
    point.set(
      (2 * (x - r.left)) / r.width - 1,
      1 - (2 * (y - r.top)) / r.height,
    );
    ray.setFromCamera(point, cam);
    candidates.length = 0;
    world.traverseVisible((node) => {
      if (node.isMesh && node.material !== shadowMat) candidates.push(node);
    });
    const closest = ray.intersectObjects(candidates, false)[0];
    for (let node = closest?.object; node; node = node.parent) {
      if (node === paper || node === toy) return null;
      if (node === head) return "head";
      if (node === spine) return "body";
    }
    return null;
  }
  function animate(now) {
    if (!run) return;
    raf = requestAnimationFrame(animate);
    if (now - prev < (reduce ? 125 : 38)) return;
    prev = now;
    const t = now * 0.001,
      a = (now - start) / 1000;
    if (action && a >= durations[action]) action = "";
    const act = call ? "call" : action,
      phase = act ? min(1, a / (durations[act] || 1)) : 0,
      arc = sin(phase * PI),
      wave = reduce ? 0 : 1;
    const asleep = data.sleep && !act,
      idle = !act && !asleep,
      playing = act === "disc" || act === "ball";
    const hide = !!data.hiding && !call,
      cheer = act === "happy",
      rest = asleep ? 0.43 : 0;
    const walk = act === "return" || act === "zoom";
    const bob = abs(sin(t * 9)),
      gait = walk || playing || (call && a < 0.82),
      dance = act === "scratch" || act === "clean";
    const pop =
      wave *
      (gait
        ? 0.137 * bob
        : cheer
          ? 0.25 * arc
          : dance
            ? 0.09 * bob
            : 0.012 * sin(3 * t));
    const growth = call ? 1 : 0.918 + 0.104 * min(1, (data.age || 1) / 180);
    dog.scale.setScalar(growth);
    dog.visible = !hide;
    dog.position.set(0, pop, 0);
    dog.rotation.set(0, -0.245 + 0.084 * sin(1.72 * t) * wave, 0);
    spine.rotation.set(0, 0, 0);
    spine.position.set(0, -rest, 0);
    head.rotation.set(0.033 * sin(2.17 * t), 0.188, 0.046 * sin(2 * t) * wave);
    head.scale.setScalar(1.112 - (growth - 0.89) * 0.92);
    neck.position.y = asleep ? 1.313 : 1.74;
    tail.rotation.y =
      0.16 +
      sin(t * (data.fav ? 13.5 : asleep ? 1.4 : 6)) *
        (asleep ? 0.048 : 0.39) *
        wave;
    tail.rotation.x = asleep ? 0.86 : 0;
    tongue.visible =
      (act || data.happy || data.fed) && !asleep && !hide && act !== "return";
    tongue.scale.y = call
      ? 0.6 + 0.35 * abs(sin(a * 12))
      : 1 + 0.07 * sin(t * 4);
    paper.visible = act === "return" && phase > 0.57;
    const sad = !act && !asleep && (data.dirty || !data.fed);
    for (const { part, s } of brows) part.rotation.z = s * (sad ? -0.28 : 0.25);
    if (sad) {
      head.rotation.z = 0.08 * sin(t * 1.42);
      head.rotation.x = 0.056;
    }
    const shut = asleep || act === "pat" || dance || cheer || t % 4.12 < 0.134;
    for (const e of eyes) e.visible = !shut;
    for (const e of smiles) e.visible = shut;
    for (const { ear, s } of ears)
      ear.rotation.z =
        -s *
        (0.23 +
          (asleep
            ? 0.64
            : sad
              ? 0.17
              : act === "pat"
                ? 0.65 * arc
                : 0.07 * sin(4 * t + s)));
    for (const { leg, side, front } of legs) {
      leg.rotation.set(
        gait
          ? wave * side * (front ? 1 : -1) * 0.77 * sin(a * 17)
          : asleep
            ? front
              ? -1.37
              : 1.3
            : 0,
        0,
        0,
      );
      if (call && front && a > 0.65)
        leg.rotation.x = -1.99 + 0.65 * sin(a * 12 + side * 1.57) * wave;
      if (act === "wave" && front && side === 1) {
        leg.rotation.x = -2.51 * arc;
        leg.rotation.z = 0.43 * sin(a * 14) * arc;
      }
      if (cheer) leg.rotation.x = (front ? -1 : 1) * 0.425 * sin(a * 18);
    }
    if (asleep) {
      head.rotation.x = 0.27;
      head.rotation.z = 0.24;
    }
    if (act === "pat") head.rotation.z = 0.34 * arc;
    if (dance) head.rotation.z = 0.236 * sin(a * 15) * arc;
    if (act === "bow") {
      spine.rotation.x = 0.52 * arc;
      head.rotation.x = -0.41 * arc;
    }
    if (act === "loo") {
      dog.position.x = 0.86 * arc;
      dog.rotation.y = -1.74 * arc;
      spine.rotation.x = -0.22 * arc;
    }
    if (act === "feed") {
      dog.position.set(-0.86 * arc, pop, 0.368 * arc);
      dog.rotation.y = -0.56 * arc;
      spine.rotation.x = 0.52 * arc;
      head.rotation.x = (0.58 + 0.245 * sin(a * 14)) * arc;
      kibble.visible = a > 0.28;
    }
    if (cheer && !reduce) {
      const ease = (x) => (1 - cos(PI * min(1, max(0, x)))) * 0.5;
      const roll = PI * (ease(phase / 0.33) + ease((phase - 0.67) / 0.33));
      spine.rotation.z = roll + 0.065 * sin(a * 18) * arc;
      spine.position.y = 1.39 * (1 - cos(roll)) + 0.03 * arc;
      head.rotation.x = -0.22 * arc;
    }
    if (walk && !reduce) {
      dog.position.x =
        (act === "return" ? -1 : 1) * 4.43 * sin(PI * min(phase / 0.85, 1));
      dog.rotation.y =
        (act === "return" ? -1 : 1) *
        1.35 *
        Math.tanh(9 * (0.42 - phase)) *
        sin((min(1, phase / 0.13) * PI) / 2) *
        (1 - max(0, phase - 0.7) / 0.3);
    }
    toy.visible = playing;
    if (playing) {
      disc.visible = act === "disc";
      baseball.visible = !disc.visible;
      const k = min(1, phase * 2),
        caught = phase >= 0.5;
      dog.position.x = wave * 1.56 * arc * arc;
      dog.position.z = -0.579 * arc;
      dog.rotation.y = wave * (0.955 * arc * (caught ? -1 : 1));
      head.rotation.y = 0;
      if (caught) {
        head.localToWorld(toy.position.set(0, -0.426, 1.016));
        toy.rotation.set(0.12, dog.rotation.y, 0.095);
      } else {
        toy.position.set(
          -1.4 + 3.6 * k,
          1 + 1.57 * sin(k * PI) + 0.18 * k,
          1.339 - 1.45 * k,
        );
        toy.rotation.set(0.24, 12 * a, disc.visible ? 0.203 : 9 * a);
      }
    }
    if (call) {
      dog.position.x = -3.558 * (1 - min(1, a / 0.72)) ** 2 * wave;
      dog.rotation.y =
        wave * (1.25 * (1 - min(1, a / 0.75)) + 0.11 * sin(a * 7));
      head.rotation.y = 0;
      head.rotation.x = -0.115 + 0.086 * sin(a * 11);
      spine.rotation.x = -0.19;
    }
    pupShadow.position.x = dog.position.x;
    pupShadow.position.z = dog.position.z;
    clouds.position.x = 0.17 * sin(t * 0.3);
    if (
      act === "grump" ||
      act === "hungry" ||
      act === "nuzzle" ||
      act === "woof"
    ) {
      const angry = act === "grump",
        beg = act === "hungry",
        snuggle = act === "nuzzle";
      const pulse = wave * arc;
      head.rotation.z =
        (beg ? -0.27 : snuggle ? 0.33 : angry ? 0.045 * sin(25 * a) : 0.08) *
        pulse;
      head.rotation.x =
        (angry ? 0.24 : beg ? -0.14 : snuggle ? -0.23 : -0.18) * pulse;
      head.rotation.y += (beg ? -0.46 : snuggle ? 0.23 : 0) * pulse;
      spine.position.z += (snuggle ? 0.24 : angry ? -0.12 : 0) * pulse;
      tail.rotation.y = angry
        ? 0.05
        : sin(a * (snuggle ? 16 : 10)) * 0.43 * wave;
      tail.rotation.x = (angry ? 0.7 : beg ? 0.38 : 0) * pulse;
      for (const { part, s } of brows)
        part.rotation.z = s * (angry ? 0.82 : beg ? -0.56 : 0);
      for (const { ear, s } of ears)
        ear.rotation.z -=
          s * (snuggle ? 0.96 : angry ? 0.6 : beg ? 0.38 : 0.1) * pulse;
      eyes.forEach((e) => {
        e.visible = !snuggle;
        e.scale.y = angry ? 0.52 : beg ? 1.12 : 1;
      });
      smiles.forEach((e) => (e.visible = snuggle));
      if (beg) legs[1].leg.rotation.x = -1.35 * pulse;
      tongue.visible = !angry;
      tongue.scale.y =
        (snuggle ? 0.51 : beg ? 0.46 : 0.69) + 0.26 * wave * abs(sin(a * 12));
    } else for (const e of eyes) e.scale.y = 1;
    renderer.render(world, cam);
    frameReady = true;
  }
  function show(nextHost, isCall) {
    call = isCall;
    if (host !== nextHost) {
      host.style.background = "";
      observer.unobserve(host);
      host = nextHost;
      host.appendChild(canvas);
      observer.observe(host);
    }
    size();
    update(data);
    if (call) {
      start = performance.now();
      action = "";
    }
    if (!run) {
      run = true;
      raf = requestAnimationFrame(animate);
    }
  }
  function stop() {
    cancelAnimationFrame(raf);
    run = false;
    frameReady = false;
  }
  return {
    show,
    hit,
    update,
    stop,
    act(name) {
      action = name;
      start = performance.now();
    },
    dispose() {
      stop();
      observer.disconnect();
      canvas.remove();
      world.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      shadowMat.map.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
};
