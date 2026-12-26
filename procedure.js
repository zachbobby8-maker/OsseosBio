/**
 * OSSEOS BIO // FIVE-STEP PROCEDURE
 * Scan → Incise → Weave → Calcify → Close, played inside the 3D bay.
 * createProcedure()   runs the timeline and its controls.
 * createProcedureFx() draws each step at the surgical site.
 * Visual simulation only.
 */
const STEPS = [
  { id: 'scan', seconds: 4 },
  { id: 'incise', seconds: 4.5 },
  { id: 'weave', seconds: 6.5 },
  { id: 'calcify', seconds: 5 },
  { id: 'close', seconds: 5 },
];
const TOTAL = STEPS.reduce((sum, s) => sum + s.seconds, 0);

/** Where each protocol operates: just above the bone, half = half length of the cut */
export const SITES = {
  cranial: { pos: [-1.45, 0.58, 0], half: 0.26 },
  spinal: { pos: [-0.15, 0.52, 0], half: 0.44 },
  orthopedic: { pos: [1.2, 0.26, 0.22], half: 0.4 },
};

const clamp01 = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => { const x = clamp01(n); return x * x * (3 - 2 * x); };

export function createProcedure({ t }) {
  const $ = (id) => document.getElementById(id);
  const playBtn = $('procPlay');
  const resetBtn = $('procReset');
  const status = $('procStatus');
  const bar = $('procBar');
  const stepBtns = Array.from(document.querySelectorAll('[data-proc-step]'));

  // phase: idle | playing | paused | done
  const state = { phase: 'idle', step: 0, p: 0 };

  const paintBar = () => {
    if (!bar) return;
    let elapsed = 0;
    if (state.phase === 'done') elapsed = TOTAL;
    else if (state.phase !== 'idle') {
      for (let i = 0; i < state.step; i++) elapsed += STEPS[i].seconds;
      elapsed += STEPS[state.step].seconds * state.p;
    }
    bar.style.transform = `scaleX(${(elapsed / TOTAL).toFixed(4)})`;
  };

  // Leave the text alone until its wording has loaded
  const say = (el, key) => {
    const text = t(key);
    if (el && text !== key) el.textContent = text;
  };
  const paint = () => {
    const { phase, step } = state;
    say(playBtn, `bay.proc.btn.${phase}`);
    if (resetBtn) resetBtn.disabled = phase === 'idle';
    say(status, `bay.proc.say.${phase === 'idle' || phase === 'done' ? phase : STEPS[step].id}`);
    stepBtns.forEach((btn, i) => {
      const live = phase === 'playing' || phase === 'paused';
      btn.classList.toggle('is-done', phase === 'done' || (live && i < step));
      if (live && i === step) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
    paintBar();
  };

  const go = (phase, step = state.step, p = state.p) => {
    Object.assign(state, { phase, step, p });
    paint();
  };
  const play = () => (state.phase === 'paused' ? go('playing') : go('playing', 0, 0));

  playBtn?.addEventListener('click', () => (state.phase === 'playing' ? go('paused') : play()));
  resetBtn?.addEventListener('click', () => {
    go('idle', 0, 0);
    playBtn?.focus();
  });
  stepBtns.forEach((btn, i) => btn.addEventListener('click', () => go('playing', i, 0)));
  document.querySelectorAll('[data-proc-play]').forEach((el) => {
    el.addEventListener('click', () => { if (state.phase !== 'playing') play(); });
  });
  paint();

  return {
    state,
    refresh: paint,
    /** A new protocol means a new site: start over there, or clear a finished run */
    siteChanged() {
      if (state.phase === 'playing') go('playing', 0, 0);
      else if (state.phase !== 'idle') go('idle', 0, 0);
    },
    tick(dt) {
      if (state.phase !== 'playing') return;
      state.p += dt / STEPS[state.step].seconds;
      if (state.p < 1) { paintBar(); return; }
      if (state.step === STEPS.length - 1) go('done', state.step, 1);
      else go('playing', state.step + 1, 0);
    },
  };
}

export function createProcedureFx(THREE, scene, C) {
  const color = (hex) => new THREE.Color(hex);
  const glow = (hex, opacity) => new THREE.MeshBasicMaterial({
    color: color(hex), transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
  });
  const LASER = [C.cyan, C.amber, C.violet, C.bone, C.cyan].map(color);

  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  // Scan: a sheet of light that travels the length of the bed
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), glow(C.cyan, 0.16));
  sheet.rotation.y = Math.PI / 2;
  sheet.add(new THREE.LineSegments(
    new THREE.EdgesGeometry(sheet.geometry),
    new THREE.LineBasicMaterial({ color: color(C.cyan), transparent: true, opacity: 0.9 }),
  ));
  root.add(sheet);

  // Everything below is unit length on x, then scaled to the site
  const site = new THREE.Group();
  root.add(site);

  // Two tissue flaps hinged on their outer edges
  const FLAP = 0.17;
  const makeFlap = (side) => {
    const hinge = new THREE.Group();
    hinge.position.z = side * FLAP;
    const geo = new THREE.PlaneGeometry(2, FLAP, 10, 3);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -side * FLAP / 2);
    const mat = glow(C.tissue, 0.4);
    hinge.add(new THREE.Mesh(geo, mat));
    hinge.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: color(C.tissue), transparent: true, opacity: 0.8 }),
    ));
    site.add(hinge);
    return { hinge, side };
  };
  const flaps = [makeFlap(-1), makeFlap(1)];

  // Glowing incision, grows from the left
  const cutGeo = new THREE.BoxGeometry(2, 0.008, 0.012);
  cutGeo.translate(1, 0, 0);
  const cut = new THREE.Mesh(cutGeo, glow(C.amber, 1));
  cut.position.set(-1, 0.006, 0);
  site.add(cut);

  // Weave: three strands printed left to right
  const braidMat = new THREE.MeshStandardMaterial({ color: color(C.violet), emissive: color(C.violet), emissiveIntensity: 0.8, roughness: 0.55 });
  const strandPoint = (u, k, out) => {
    const a = u * Math.PI * 6 + (k * Math.PI * 2) / 3;
    return out.set(-0.88 + u * 1.76, -0.075 + Math.sin(a * 2) * 0.022, Math.sin(a) * 0.055);
  };
  const strands = [0, 1, 2].map((k) => {
    const pts = [];
    for (let i = 0; i <= 90; i++) pts.push(strandPoint(i / 90, k, new THREE.Vector3()));
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.014, 7, false);
    const mesh = new THREE.Mesh(geo, braidMat);
    site.add(mesh);
    return mesh;
  });

  // Calcify: solid bone fills in around the braid
  const boneGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.72, 20, 1);
  boneGeo.rotateZ(Math.PI / 2);
  boneGeo.translate(0.86, 0, 0);
  const boneMat = new THREE.MeshStandardMaterial({ color: color(C.bone), roughness: 0.8, transparent: true, opacity: 0 });
  const bone = new THREE.Mesh(boneGeo, boneMat);
  bone.position.set(-0.86, -0.075, 0);
  site.add(bone);

  // Close: stitches across the seam
  const STITCHES = 9;
  const stitchMat = glow(C.cyan, 1);
  const stitches = Array.from({ length: STITCHES }, (_, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.09), stitchMat);
    m.position.set(-0.88 + (i / (STITCHES - 1)) * 1.76, 0.014, 0);
    m.rotation.y = i % 2 ? 0.35 : -0.35;
    site.add(m);
    return m;
  });

  const violet = color(C.violet);
  const boneColor = color(C.bone);
  const dark = color(C.void);
  const aim = new THREE.Vector3();

  /**
   * Draw the current moment. Returns the laser aim point and colour while the
   * robot is operating, or null when the user is free to guide it.
   */
  return function update(state, modeId, time) {
    const { phase, step, p } = state;
    root.visible = phase !== 'idle';
    if (phase === 'idle') return null;

    const { pos, half } = SITES[modeId] || SITES.spinal;
    site.position.set(pos[0], pos[1], pos[2]);
    site.scale.set(half, 1, 1);

    // Progress of each step: 0 before it, 1 after it
    const at = (i) => (step > i ? 1 : step === i ? clamp01(p) : 0);
    const scan = at(0), incise = at(1), weave = at(2), calcify = at(3), close = at(4);

    sheet.visible = step === 0 && phase !== 'done';
    const sweep = 0.5 - 0.5 * Math.cos(scan * Math.PI * 2);
    const scanX = -1.85 + sweep * 3.5;
    sheet.position.set(scanX, 0.32, 0);

    // First 60% of the incision cuts, the rest opens the flaps
    const cutting = clamp01(incise / 0.6);
    const open = ease((incise - 0.6) / 0.4) * (1 - ease(close / 0.35));
    site.visible = step > 0;
    flaps.forEach(({ hinge, side }) => { hinge.rotation.x = side * open * 1.9; });
    cut.scale.x = Math.max(0.001, cutting);
    cut.visible = step >= 1 && open < 0.05 && close < 1;

    strands.forEach((mesh) => {
      const count = mesh.geometry.index.count;
      mesh.geometry.setDrawRange(0, Math.floor((count * weave) / 6) * 6);
      mesh.visible = weave > 0;
    });
    braidMat.color.lerpColors(violet, boneColor, calcify);
    braidMat.emissive.lerpColors(violet, dark, calcify);

    const fill = ease(calcify);
    bone.visible = calcify > 0;
    bone.scale.x = Math.max(0.001, fill);
    boneMat.opacity = 0.85 * fill;

    const sewing = clamp01((close - 0.35) / 0.65);
    stitches.forEach((m, i) => { m.visible = close > 0.35 && sewing >= i / (STITCHES - 1) - 0.001; });

    if (phase === 'done') return null;

    const along = (u) => pos[0] + (-0.88 + u * 1.76) * half;
    if (step === 0) aim.set(scanX, 0.3, 0);
    else if (step === 1) aim.set(pos[0] + (-1 + cutting * 2) * half, pos[1], pos[2]);
    else if (step === 2) {
      strandPoint(weave, Math.floor(time * 4) % 3, aim);
      aim.set(pos[0] + aim.x * half, pos[1] + aim.y, pos[2] + aim.z);
    } else if (step === 3) aim.set(along(fill), pos[1] - 0.03, pos[2] + Math.sin(time * 6) * 0.03);
    else aim.set(along(sewing), pos[1], pos[2] + Math.sin(time * 9) * 0.04);
    return { point: aim, color: LASER[step] };
  };
}
