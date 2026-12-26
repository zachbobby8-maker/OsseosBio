/**
 * BRAID MESH // OSSEOS BIO TOKEN RECEIVER
 *
 * This file belongs on braidmesh.com. Osseos Bio does not load it.
 *
 * Install:
 *   1. Save this file as osseos_receiver.js next to flux_console.html.
 *   2. In flux_console.html, add this line just before </body>:
 *      <script type="module" src="osseos_receiver.js"></script>
 *
 * It reads the hand-off link, prints the readings in the Flux Terminal and
 * pulses the mesh field. Other Braid Mesh code can use the result through
 * window.OsseosToken or the "osseos:token" event.
 *
 * Link values are untrusted: anyone can edit a link. Every value is checked and
 * printed as plain text. The Bio-PUF is a demo label, so never use it to unlock
 * anything.
 */
const WAIT_MS = 10000;
const POLL_MS = 100;

function readNumber(text, min, max) {
  if (!/^-?\d{1,6}(\.\d{1,6})?$/.test(text || '')) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
}

/** lk = Tw_Wr_strain */
function readShape(raw) {
  const parts = (raw || '').split('_');
  if (parts.length !== 3) return null;
  const tw = readNumber(parts[0], 2, 13);
  const wr = readNumber(parts[1], 0, 7);
  const strain = readNumber(parts[2], 0.1, 1);
  if (tw === null || wr === null || strain === null) return null;
  return { tw, wr, strain, lk: Number((tw + wr).toFixed(2)) };
}

/** ness = phi_height_geodesic_psi_state */
function readNess(raw) {
  const parts = (raw || '').split('_');
  if (parts.length !== 5 || !['A', 'G'].includes(parts[4])) return null;
  const values = parts.slice(0, 4).map((part) => readNumber(part, 0, 1000));
  if (values.includes(null)) return null;
  const [phi, height, geodesic, psi] = values;
  return { phi, height, geodesic, psi, state: parts[4] === 'A' ? 'autophagy' : 'growth' };
}

/** lkb = t1_t2_I1_I2_I3, where p means +1 and m means -1 */
function readLkb(raw) {
  const parts = (raw || '').split('_');
  if (parts.length !== 5 || !parts.slice(0, 2).every((part) => part === 'p' || part === 'm')) return null;
  const intertwiner = parts.slice(2).map((part) => readNumber(part, -1, 1));
  if (intertwiner.includes(null)) return null;
  const [t1, t2] = parts.slice(0, 2).map((part) => (part === 'p' ? 1 : -1));
  return { t1, t2, intertwiner, gate: t1 === 1 && t2 === 1 ? 0 : 1 };
}

function readToken(search) {
  const params = new URLSearchParams(search);
  if (params.get('node') !== 'osseos') return null;
  const puf = params.get('puf') || '';
  const token = {
    shape: readShape(params.get('lk')),
    ness: readNess(params.get('ness')),
    lkb: readLkb(params.get('lkb')),
    puf: /^[0-9a-f]{8}$/i.test(puf) ? puf.toUpperCase() : null,
  };
  token.rejected = ['lk', 'ness', 'lkb', 'puf'].filter((name) => {
    const parsed = name === 'lk' ? token.shape : token[name];
    return params.has(name) && parsed === null;
  });
  return token;
}

function describe({ shape, ness, lkb, puf, rejected }) {
  const signed = (value) => (value > 0 ? '+1' : '-1');
  const received = Boolean(shape || ness || lkb || puf);
  const lines = [received
    ? ['OSSEOS BIO / TOKEN RECEIVED (SIMULATED)', 'mesh-success']
    : ['OSSEOS BIO / LINK OPENED WITHOUT A READABLE TOKEN', 'mesh-warn']];
  if (shape) {
    lines.push([`Chromatin: Tw ${shape.tw.toFixed(2)} + Wr ${shape.wr.toFixed(2)} = Lk ${shape.lk.toFixed(2)}`, 'mesh-system']);
    lines.push([`Piezo strain: ${shape.strain.toFixed(2)}c`, 'mesh-system']);
  }
  if (ness) {
    lines.push([`NESS: phi ${ness.phi} / height ${ness.height} / geodesic ${ness.geodesic} / psi ${ness.psi} mV / ${ness.state}`, 'mesh-system']);
  }
  if (lkb) {
    lines.push([`LKB: v_in (${signed(lkb.t1)}, ${signed(lkb.t2)}, 1) / I [${lkb.intertwiner.map((x) => x.toFixed(2)).join(', ')}] / NAND ${lkb.gate}`, 'mesh-system']);
  }
  if (puf) lines.push([`Bio-PUF: ${puf} (demo label, not verified)`, 'mesh-system']);
  if (rejected.length) lines.push([`Skipped unreadable values: ${rejected.join(', ')}`, 'mesh-warn']);
  return lines;
}

function printToken(token) {
  const log = document.querySelector('[data-mesh-log]');
  if (!log) return;
  describe(token).forEach(([text, className]) => {
    const line = document.createElement('div');
    line.className = `mesh-terminal-line ${className}`;
    line.textContent = text;
    log.appendChild(line);
  });
  log.scrollTop = log.scrollHeight;
}

/** The terminal starts asynchronously, so wait for it before printing. */
async function waitForTerminal() {
  const deadline = Date.now() + WAIT_MS;
  while (!window.FluxMeshTerminal && Date.now() < deadline) {
    await new Promise((resolve) => { setTimeout(resolve, POLL_MS); });
  }
  return window.FluxMeshTerminal || null;
}

async function receive() {
  const token = readToken(window.location.search);
  if (!token) return;
  window.OsseosToken = token;
  const terminal = await waitForTerminal();
  printToken(token);
  if (token.shape || token.ness || token.lkb) terminal?.pulse?.();
  window.dispatchEvent(new CustomEvent('osseos:token', { detail: token }));
}

receive().catch((error) => console.warn('Osseos token could not be read:', error));
