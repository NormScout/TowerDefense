/**
 * Core Defense smoke driver.
 *
 * Uses Chrome DevTools Protocol over Node's built-in WebSocket (Node 22+).
 * No npm dependencies required.
 *
 *   node .claude/skills/run-towerdefense/smoke.mjs
 *
 * Launches headless Chrome, opens the game, buys a couple of upgrades,
 * starts a wave at 10× speed, takes four screenshots, and reports the HUD.
 * Exits non-zero on failure.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const HERE   = dirname(fileURLToPath(import.meta.url));
const SHOTS  = resolve(HERE, 'screenshots');
const URL    = process.env.TD_URL || 'http://127.0.0.1:8000/';
const CHROME = process.env.CHROME ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DEBUG_PORT = 9222 + Math.floor(Math.random() * 100);
const TMP_DIR    = `${process.env.TEMP || '/tmp'}\\td-driver-${Date.now()}`;

mkdirSync(SHOTS, { recursive: true });

function log(...a) { console.log('[driver]', ...a); }

// ---- Launch headless Chrome ----------------------------------------------
log(`launching chrome on debug port ${DEBUG_PORT}`);
const chrome = spawn(CHROME, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-features=Translate,OptimizationHints',
  '--hide-scrollbars',
  `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${TMP_DIR}`,
  '--window-size=1280,900',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

let cleanup = async () => { try { chrome.kill('SIGKILL'); } catch {} };
process.on('exit',   () => cleanup());
process.on('SIGINT', () => { cleanup(); process.exit(130); });

// ---- Wait for the debug port ---------------------------------------------
let wsUrl = null;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    if (r.ok) { wsUrl = (await r.json()).webSocketDebuggerUrl; break; }
  } catch {}
  await sleep(250);
}
if (!wsUrl) { console.error('chrome never opened the debug port'); process.exit(1); }
log('connected to', wsUrl);

// ---- CDP client ----------------------------------------------------------
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });

let nextId = 1;
const pending = new Map();
const sessionListeners = new Set();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { resolve: ok, reject: no } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? no(new Error(m.error.message)) : ok(m.result);
  } else if (m.method && m.params) {
    for (const fn of sessionListeners) fn(m);
  }
});
function send(method, params = {}, sessionId) {
  const id = nextId++;
  return new Promise((ok, no) => {
    pending.set(id, { resolve: ok, reject: no });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
}

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const call = (m, p) => send(m, p, sessionId);

await call('Page.enable');
await call('Runtime.enable');
await call('Log.enable');

const consoleErrors = [];
sessionListeners.add((m) => {
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
  }
  if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(m.params.exceptionDetails.text);
  }
});

async function shoot(name) {
  const out = resolve(SHOTS, `${name}.png`);
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(out, Buffer.from(data, 'base64'));
  log('shot →', out);
}

async function evalJs(expr) {
  const { result, exceptionDetails } = await call('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}

// ---- Drive it ------------------------------------------------------------
log('navigating to', URL);
await call('Page.navigate', { url: URL });
await call('Page.loadEventFired').catch(() => {});
await sleep(900);

await shoot('drive-1-idle');

// Buy a damage upgrade and a fire-rate upgrade.
await evalJs(`document.querySelector('.upgrade-btn[data-track="damage"]').click()`);
await sleep(80);
await evalJs(`document.querySelector('.upgrade-btn[data-track="fireRate"]').click()`);
await sleep(80);
await shoot('drive-2-upgrades-bought');

// Start the wave and crank to 10× speed (default 1× → click speed 3 times).
await evalJs(`document.getElementById('btn-start').click()`);
await evalJs(`for (let i = 0; i < 3; i++) document.getElementById('btn-speed').click()`);
await sleep(1500);
await shoot('drive-3-wave-running');

await sleep(2000);
await shoot('drive-4-mid-wave');

const wave  = await evalJs(`document.getElementById('hud-wave').textContent`);
const gold  = await evalJs(`document.getElementById('hud-gold').textContent`);
const hp    = await evalJs(`document.getElementById('hud-hp').textContent`);
const score = await evalJs(`document.getElementById('hud-score').textContent`);
log(`hud → wave=${wave} hp=${hp} gold=${gold} score=${score}`);

if (consoleErrors.length) {
  console.error('[driver] console errors:');
  for (const e of consoleErrors) console.error('  -', e);
  await cleanup();
  process.exit(2);
}

log('OK — screenshots in', SHOTS);
await cleanup();
process.exit(0);
