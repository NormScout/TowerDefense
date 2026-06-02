/**
 * Core Defense acceptance driver.
 *
 * Modelled on smoke.mjs. Buys aggressive upgrades, cranks speed to 20×, and
 * watches the HUD until it reaches the milestone waves where new enemy
 * archetypes and events are supposed to appear. Takes a screenshot at each
 * milestone so a human/agent can eyeball the actual rendered behaviour.
 *
 *   node .claude/skills/run-towerdefense/acceptance.mjs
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
const MAX_WAVE   = parseInt(process.env.TD_MAX_WAVE || '30', 10);
const WALL_BUDGET_MS = parseInt(process.env.TD_BUDGET_MS || '240000', 10); // 4 min

mkdirSync(SHOTS, { recursive: true });

function log(...a) { console.log('[acc]', ...a); }

const startedAt = Date.now();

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
log('connected');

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
  log('shot →', name);
}

async function evalJs(expr) {
  const { result, exceptionDetails } = await call('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}

async function hudSnapshot() {
  return await evalJs(`(() => ({
    wave: +document.getElementById('hud-wave').textContent,
    gold: +document.getElementById('hud-gold').textContent,
    hp:   +document.getElementById('hud-hp').textContent,
    hpMax: +document.getElementById('hud-hp-max').textContent,
    score: +document.getElementById('hud-score').textContent,
    waveBtn: document.getElementById('btn-start').textContent.trim(),
    enemies: document.querySelectorAll('#game').length, // dummy: actual enemy count unreachable
    bannerVisible: document.getElementById('banner').classList.contains('visible'),
    bannerText: document.getElementById('banner').innerText.replace(/\\s+/g,' ').trim(),
  }))()`);
}

// ---- Drive it ------------------------------------------------------------
log('navigating to', URL);
await call('Page.navigate', { url: URL });
await call('Page.loadEventFired').catch(() => {});
await sleep(1800);
// Wait until the upgrade panel has populated (game.js IIFE has run).
for (let i = 0; i < 40; i++) {
  const n = await evalJs(`document.querySelectorAll('.upgrade-btn').length`);
  if (n >= 10) break;
  await sleep(150);
}

// Sanity: confirm the 10 upgrade rows exist (esp. SLOW/CRIT/REGN/GLD/SPL).
const rowsByKey = await evalJs(`[...document.querySelectorAll('.upgrade-btn')].map(b => b.dataset.track)`);
log('upgrade rows:', rowsByKey.join(','));
const critRow = await evalJs(`[...document.querySelectorAll('.upgrade-btn[data-track="crit"]')].length`);
log('crit row count:', critRow);

// Crank speed to 10× (1 → 2 → 5 → 10 = 3 clicks). 10× gives the polling loop
// enough wall time between wave transitions to actually buy upgrades.
for (let i = 0; i < 3; i++) {
  await evalJs(`document.getElementById('btn-speed').click()`);
  await sleep(30);
}
const speedLbl = await evalJs(`document.getElementById('btn-speed').textContent`);
log('speed now:', speedLbl);

// Helper: buy an upgrade up to a target level (only if affordable).
async function buyTo(track, targetLvl) {
  while (true) {
    if (Date.now() - startedAt > WALL_BUDGET_MS) return;
    const lvl = await evalJs(`(() => {
      // Read level out of the rendered label — the state object is closed.
      const btn = document.querySelector('.upgrade-btn[data-track="${track}"]');
      if (!btn) return 99;
      const row = btn.closest('.upgrade-row');
      const lblEl = row && row.querySelector('.upgrade-level');
      if (!lblEl) return 99;
      const m = lblEl.textContent.match(/L(\\d+)/);
      return m ? +m[1] : 99;
    })()`);
    if (lvl >= targetLvl) return;
    const ok = await evalJs(`(() => {
      const btn = document.querySelector('.upgrade-btn[data-track="${track}"]');
      if (!btn || btn.disabled) return false;
      btn.click();
      return true;
    })()`);
    if (!ok) return;
    await sleep(30);
  }
}

async function tryBuyOpportunistic() {
  // Prioritise DPS first, then survivability. Repeat until nothing affordable.
  const tracks = ['damage', 'fireRate', 'multi', 'crit', 'splash', 'range', 'armor', 'regen', 'slow', 'gold'];
  for (let pass = 0; pass < 8; pass++) {
    let bought = false;
    for (const t of tracks) {
      const ok = await evalJs(`(() => {
        const b = document.querySelector('.upgrade-btn[data-track="${t}"]');
        if (!b || b.disabled) return false;
        b.click(); return true;
      })()`);
      if (ok) { bought = true; await sleep(15); }
    }
    if (!bought) break;
  }
}

// Initial loadout to actually survive wave 8+ (starting gold is 200).
await buyTo('damage',   2);
await buyTo('fireRate', 1);
await buyTo('range',    1);
log('initial upgrades bought');

// Kick off wave 1
await evalJs(`document.getElementById('btn-start').click()`);

const milestones = {
  8:  'acceptance-w8-swarm-event',
  12: 'acceptance-w12-husk-intro',
  17: 'acceptance-w17-convoy',
  25: 'acceptance-w25-anvil',
  38: 'acceptance-w38-mender',
  46: 'acceptance-w46-bulwark',
};
const observed = {};
let lastWave = 0;
let shotForWave = -1;
let bannerShot25 = false;
let bannerShot8  = false;
let lastBannerText = '';

while (Date.now() - startedAt < WALL_BUDGET_MS) {
  const h = await hudSnapshot();
  if (h.bannerText && h.bannerText !== lastBannerText) {
    log(`[banner] "${h.bannerText}"`);
    lastBannerText = h.bannerText;
  }
  if (h.wave !== lastWave) {
    log(`[wave ${h.wave}] hp=${h.hp}/${h.hpMax} gold=${h.gold} score=${h.score} btn="${h.waveBtn}"`);
    lastWave = h.wave;
  }
  // Always try to spend any spare gold on each tick — the wave transition
  // alone leaves ~half a wall-second for shopping at 10× speed.
  if (!h.waveBtn.includes('Defeated')) {
    await tryBuyOpportunistic();
  }
  // Take milestone shot once per milestone wave.
  if (milestones[h.wave] && shotForWave !== h.wave) {
    // Grab mid-wave (~0.4 wall-second in) so enemies are visible.
    await sleep(400);
    await shoot(milestones[h.wave]);
    observed[h.wave] = { name: milestones[h.wave], hud: { ...h } };
    shotForWave = h.wave;
  }
  // Capture the Anvil banner (wave 25) — it fires from inside startWave().
  if (h.bannerText.includes('Anvil') && !bannerShot25) {
    await shoot('acceptance-w25-anvil-banner');
    bannerShot25 = true;
    log('captured Anvil banner');
  }
  if (h.wave === 8 && h.bannerVisible && !bannerShot8) {
    await shoot('acceptance-w8-banner');
    bannerShot8 = true;
  }
  // Don't skip the auto-wave countdown — at 20× speed it already elapses in
  // ~0.5 wall seconds and the pause gives us a chance to shop opportunistically.
  if (h.hp <= 0 || h.waveBtn.includes('Defeated')) {
    log(`core died at wave ${h.wave}`);
    await shoot('acceptance-defeated');
    break;
  }
  if (h.wave >= MAX_WAVE) {
    log(`reached MAX_WAVE ${MAX_WAVE} cleanly`);
    break;
  }
  await sleep(120);
}

const finalHud = await hudSnapshot();
log(`final → wave=${finalHud.wave} hp=${finalHud.hp}/${finalHud.hpMax} gold=${finalHud.gold} score=${finalHud.score}`);
log('milestones observed:', Object.keys(observed).join(',') || '(none)');

if (consoleErrors.length) {
  console.error('[acc] console errors:');
  for (const e of consoleErrors) console.error('  -', e);
  await cleanup();
  process.exit(2);
}

await cleanup();
process.exit(0);
