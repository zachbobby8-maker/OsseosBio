/**
 * OSSEOS BIO // RESONANCE BRIDGE
 * Summonable HUD that shows the hand-off from the chromatin console to Braid Mesh.
 * Tw, Wr and strain live in the Bio-Lock console; this HUD reads and drives those
 * same sliders, so both views always agree.
 * The Bio-PUF signature is an illustrative fingerprint, not a security feature.
 */
const SEED_KEY = 'bioPufSeed';
const TRANSIT_MS = 2400;

function hash32(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

export function initBridge({ t, launch }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('bridge');
  const canvas = $('brCanvas');
  const source = { tw: $('blSliderTw'), wr: $('blSliderWr'), strain: $('blSliderStrain') };
  if (!dialog || !canvas || !source.tw || !source.wr || !source.strain) return null;

  const ctx = canvas.getContext('2d');
  const local = { tw: $('brTw'), wr: $('brWr'), strain: $('brStrain') };
  const nodes = [...dialog.querySelectorAll('[data-bridge-node]')];
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  const COL = { primary: color('--primary'), accent: color('--accent'), line: color('--line'), text: color('--text') };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  let seed = String(Math.random()).slice(2);
  let phase = 'idle'; // idle | transit | ready
  let transitStart = 0;
  let signedShape = '';
  let lastShape = '';
  let activeNode = 'bio';
  let raf = 0;
  let clock = 0;
  let lastFrame = 0;

  (async () => {
    const store = window.miniappsAI?.storage;
    if (!store) return;
    try {
      const saved = await store.getItem(SEED_KEY);
      if (saved) seed = saved;
      else await store.setItem(SEED_KEY, seed, { sync: false });
      if (dialog.open) render();
    } catch (e) { /* the session seed still works */ }
  })();

  const read = () => {
    const tw = parseFloat(source.tw.value) || 0;
    const wr = parseFloat(source.wr.value) || 0;
    const strain = parseFloat(source.strain.value) || 0;
    return { tw, wr, strain, lk: tw + wr };
  };
  const token = (s = read()) => [s.tw.toFixed(2), s.wr.toFixed(2), s.strain.toFixed(2)].join('_');
  const signature = (shape) => [2166136261, 3339675911]
    .map((n) => hash32(`${seed}|${shape}`, n).toString(16).padStart(8, '0')).join('');

  function renderPrint(sig) {
    const cells = $('brPrint').children;
    for (let i = 0; i < cells.length; i++) {
      const bit = sig ? (parseInt(sig[i >> 2], 16) >> (i & 3)) & 1 : 0;
      cells[i].classList.toggle('on', Boolean(bit));
    }
  }

  function render() {
    const s = read();
    const shape = token(s);
    lastShape = shape;
    // A signature belongs to one exact shape: moving a slider makes it stale
    if (phase !== 'idle' && shape !== signedShape) phase = 'idle';

    Object.keys(local).forEach((k) => { local[k].value = s[k]; });
    $('brTwVal').textContent = s.tw.toFixed(2);
    $('brWrVal').textContent = s.wr.toFixed(2);
    $('brStrainVal').textContent = `${s.strain.toFixed(2)}c`;
    $('brLk').textContent = s.lk.toFixed(2);

    const sig = phase === 'idle' ? '' : signature(shape);
    $('brToken').textContent = `lk=${shape}`;
    $('brSig').textContent = sig ? sig.toUpperCase().match(/.{4}/g).join('-') : t('bridge.unsigned');
    renderPrint(sig);

    const status = $('brStatus');
    status.textContent = t(`bridge.status.${phase}`);
    status.classList.toggle('is-accent', phase === 'transit');
    $('brEmit').disabled = phase === 'transit';
    $('brEmitLabel').textContent = t(phase === 'transit' ? 'bridge.emitting' : 'bridge.emit');
    $('brLaunch').disabled = phase !== 'ready';

    nodes.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bridgeNode === activeNode)));
    $('brNodeTitle').textContent = t(`bridge.${activeNode}.title`);
    $('brNodeBody').textContent = t(`bridge.${activeNode}.body`);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(progress) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const s = read();
    const x0 = w * 0.1;
    const span = w * 0.8;
    const mid = h * 0.45;
    const amp = Math.min(34, h * 0.13) * (1 - s.strain * 0.3);
    const coil = s.wr * h * 0.018;
    ctx.clearRect(0, 0, w, h);

    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = COL.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0.5; x < w; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 0.5; y < h; y += 40) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();

    // The braid pinches at both nodes; writhe bends its axis, twist sets the crossings
    const axis = (u) => mid + Math.sin(u * Math.PI * 2.4 - clock * 0.7) * coil * Math.sin(u * Math.PI);
    const at = (u, k) => {
      const a = u * s.tw * Math.PI * 0.9 - clock * 1.3 + (k * Math.PI * 2) / 3;
      return { y: axis(u) + Math.sin(a) * amp * Math.sqrt(Math.sin(u * Math.PI)), depth: Math.cos(a) };
    };
    const steps = 150;
    const segments = [];
    for (let k = 0; k < 3; k++) {
      let prev = at(0, k);
      for (let i = 1; i <= steps; i++) {
        const u = Math.min(i / steps, 0.99999);
        const next = at(u, k);
        segments.push({ k, i, y0: prev.y, y1: next.y, depth: next.depth });
        prev = next;
      }
    }
    segments.sort((a, b) => a.depth - b.depth);
    const strands = [COL.primary, COL.accent, COL.text];
    segments.forEach((g) => {
      const near = (g.depth + 1) / 2;
      const passed = progress > 0 && g.i / steps <= progress;
      ctx.globalAlpha = Math.min(1, 0.18 + near * 0.6 + (passed ? 0.22 : 0));
      ctx.strokeStyle = strands[g.k];
      ctx.lineWidth = 1 + near * 1.8;
      ctx.beginPath();
      ctx.moveTo(x0 + ((g.i - 1) / steps) * span, g.y0);
      ctx.lineTo(x0 + (g.i / steps) * span, g.y1);
      ctx.stroke();
    });

    if (phase === 'transit') {
      for (let i = 0; i < 9; i++) {
        const u = Math.max(0, Math.min(0.99999, progress - i * 0.014));
        ctx.globalAlpha = 1 - i / 9;
        ctx.fillStyle = COL.accent;
        ctx.beginPath();
        ctx.arc(x0 + u * span, axis(u), 7 - i * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    if (!dialog.open) { raf = 0; return; }
    const dt = Math.min(0.05, (now - lastFrame) / 1000 || 0);
    lastFrame = now;
    if (!calm.matches) clock += dt;
    if (phase === 'transit' && now - transitStart >= TRANSIT_MS) {
      phase = 'ready';
      activeNode = 'mesh';
      render();
    } else if (token() !== lastShape) {
      render();
    }
    let progress = 0;
    if (phase === 'transit') progress = Math.max(0, Math.min(1, (now - transitStart) / TRANSIT_MS));
    if (phase === 'ready') progress = 1;
    draw(progress);
    raf = requestAnimationFrame(frame);
  }

  function open() {
    if (!dialog.open) dialog.showModal();
    resize();
    render();
    if (!raf) {
      lastFrame = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  function emit() {
    if (phase === 'transit') return;
    signedShape = token();
    phase = 'transit';
    activeNode = 'bio';
    transitStart = performance.now();
    render();
  }

  for (let i = 0; i < 64; i++) $('brPrint').appendChild(document.createElement('i'));

  Object.keys(local).forEach((k) => {
    local[k].addEventListener('input', () => {
      source[k].value = local[k].value;
      source[k].dispatchEvent(new Event('input', { bubbles: true }));
      render();
    });
  });
  nodes.forEach((b) => b.addEventListener('click', () => {
    activeNode = b.dataset.bridgeNode;
    render();
  }));
  $('brEmit').addEventListener('click', emit);
  $('brClose').addEventListener('click', () => dialog.close());
  $('brLaunch').addEventListener('click', () => {
    if (phase !== 'ready') return;
    const shape = token();
    dialog.close();
    launch({ lk: shape, puf: signature(shape).slice(0, 8) });
  });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { if (phase === 'transit') phase = 'idle'; });
  window.addEventListener('resize', () => { if (dialog.open) resize(); });
  document.querySelectorAll('[data-bridge-open]').forEach((b) => b.addEventListener('click', open));

  return { open, emit };
}
