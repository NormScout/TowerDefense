import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = resolve(HERE, 'screenshots');
const URL = 'http://127.0.0.1:8000/';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333 + Math.floor(Math.random() * 100);
const TMP = `${process.env.TEMP || '/tmp'}\\td-polish-${Date.now()}`;

mkdirSync(SHOTS, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
  '--disable-features=Translate,OptimizationHints','--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,`--user-data-dir=${TMP}`,
  '--window-size=1280,900','about:blank',
], { stdio: ['ignore','ignore','pipe'] });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });

let wsUrl = null;
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    if (r.ok) { wsUrl = (await r.json()).webSocketDebuggerUrl; break; }
  } catch {}
  await sleep(250);
}
if (!wsUrl) { console.error('no debug port'); process.exit(1); }

const ws = new WebSocket(wsUrl);
await new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', no); });

let nextId = 1;
const pending = new Map();
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { ok, no } = pending.get(m.id); pending.delete(m.id);
    m.error ? no(new Error(m.error.message)) : ok(m.result);
  }
});
const send = (method, params = {}, sessionId) => {
  const id = nextId++;
  return new Promise((ok, no) => {
    pending.set(id, { ok, no });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
};

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const call = (m, p) => send(m, p, sessionId);

await call('Page.enable');
await call('Runtime.enable');
await call('Page.navigate', { url: URL });
await call('Page.loadEventFired').catch(() => {});
await sleep(1500);

async function shoot(name) {
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  const out = resolve(SHOTS, `${name}.png`);
  writeFileSync(out, Buffer.from(data, 'base64'));
  console.log('shot →', out);
}
async function evalJs(expr) {
  const { result, exceptionDetails } = await call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}

await evalJs(`document.querySelector('.upgrade-btn[data-track="damage"]').click()`);
await sleep(80);
await evalJs(`document.querySelector('.upgrade-btn[data-track="fireRate"]').click()`);
await sleep(80);
await evalJs(`document.getElementById('btn-start').click()`);
await evalJs(`for (let i = 0; i < 2; i++) document.getElementById('btn-speed').click()`);
await sleep(2500);
await shoot('polish-mid-wave');

await sleep(5000);
await shoot('polish-after-wave');

chrome.kill('SIGKILL');
process.exit(0);
