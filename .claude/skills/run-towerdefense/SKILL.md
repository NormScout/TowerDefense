---
name: run-towerdefense
description: Build, launch, screenshot, and drive the Core Defense game (Python uv + FastAPI + HTML5 Canvas served on localhost:8000). Radial wave-survival with a central core and edge-spawning enemies. Use when asked to run, start, screenshot, smoke-test, or verify changes to this project.
---

# Core Defense — run

Web app. FastAPI server (`main.py`) is a static-file host only — the
game is a single-file HTML5 Canvas app under `static/`. All paths are
relative to `<repo-root>/`.

The agent path is **`node .claude/skills/run-towerdefense/smoke.mjs`** —
it launches headless Chrome, opens the game, buys two upgrades, starts a
wave at 10× speed, takes four progression screenshots, and reports the
HUD. Use that to confirm a change works.

## Prerequisites

Confirmed on this Windows host:

- `uv 0.11.x` at `C:\Users\<you>\.local\bin\uv.exe`
  (install: `irm https://astral.sh/uv/install.ps1 | iex`)
- Google Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`
- Node 22+ (`node --version` → `v22.x` — only needed for `smoke.mjs`,
  which uses Node's built-in `WebSocket` + `fetch`; no npm install needed)

First time only (already done in this repo — `pyproject.toml`, `.venv/`,
`uv.lock` are committed):
```powershell
$env:Path = "$env:USERPROFILE\.local\bin;" + $env:Path
uv sync
```

## Run (agent path)

```powershell
# 1. Start the server in the background.
$env:Path = "$env:USERPROFILE\.local\bin;" + $env:Path
Start-Process -NoNewWindow -FilePath uv -ArgumentList 'run','uvicorn','main:app','--host','127.0.0.1','--port','8000'

# 2. Poll until it answers.
do { Start-Sleep -Milliseconds 300; $r = try { (Invoke-WebRequest http://127.0.0.1:8000/ -UseBasicParsing).StatusCode } catch { 0 } } while ($r -ne 200)

# 3. Drive it. Writes screenshots to .claude/skills/run-towerdefense/screenshots/.
node .claude/skills/run-towerdefense/smoke.mjs
```

The driver exits 0 on success, prints the final HUD line
(`hud → wave=… hp=… gold=… score=…`), and exits 2 if the page logged
any console errors.

Screenshots produced (overwritten on each run):

- `screenshots/drive-1-idle.png` — fresh map, core in the center,
  5 upgrade tracks shown
- `screenshots/drive-2-upgrades-bought.png` — DMG L1 + ROF L1
- `screenshots/drive-3-wave-running.png` — wave 1 at 10× speed
- `screenshots/drive-4-mid-wave.png` — a few seconds later

### Stopping the server

```powershell
Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
```

## Run (human path)

```powershell
$env:Path = "$env:USERPROFILE\.local\bin;" + $env:Path
uv run uvicorn main:app --host 127.0.0.1 --port 8000
```

Then open <http://127.0.0.1:8000/> in any browser.

**Gameplay:**
- The core sits at canvas center. Enemies spawn from a circle outside
  the visible area and fly straight inward.
- The core auto-fires at the closest enemies in range. Each impact
  damages or kills the enemy; kills pay gold. An enemy that reaches
  the core deals damage to its hull and dies.
- Five upgrade tracks, no cap:
  - **DMG** — projectile damage (+25 %/lvl)
  - **RNG** — fire radius (+10 %/lvl)
  - **ROF** — fire rate (+15 %/lvl)
  - **MUL** — simultaneous targets per volley (+1/lvl)
  - **HUL** — max hull and immediate heal (+5/lvl)
- Costs scale geometrically: `baseCost × costMult^level`.
- Waves auto-start 8 game-seconds after a clear. The start button
  doubles as a "skip the countdown" button during the pause.

**Keyboard:**
- `Space` — start the next wave (or skip the countdown)
- `1`–`5` — buy DMG / RNG / ROF / MUL / HUL upgrade
- The speed button cycles `1× → 2× → 5× → 10× → 20×`

## Gotchas

- **Chrome debug port collisions.** `smoke.mjs` picks a random port in
  `[9222, 9322)`. Two concurrent runs will *probably* not collide but
  could — re-run if it does.
- **Restart the server after Python edits.** Uvicorn runs without
  `--reload` here (snappier startup, no file-watcher noise). Static
  files (`static/*`) refresh on browser reload; `main.py` requires
  a restart.
- **Stale endpoints survive in-memory.** If you delete a FastAPI route
  but don't restart, `curl /api/old-route` still returns 200 until the
  process restarts. Always kill + relaunch when touching `main.py`.
- **PowerShell stderr-merge bug.** `& chrome.exe … 2>&1` makes
  PowerShell wrap stderr as `NativeCommandError` and set `$?` to false
  even on exit 0. The driver works around this by spawning Chrome via
  `child_process.spawn` from Node, not from PS.
- **Auto-wave timer uses game-time seconds, not real-time** — at
  `Speed 20×` the 8 s countdown elapses in 0.4 s of wall clock. This
  is intentional so high-speed mode feels fast.
- **Per-track upgrade costs grow as `baseCost × costMult^level`** — if
  you tune `UPGRADE_TRACKS` in `static/game.js` nothing else needs
  changing; the HUD reads costs through the same helper.
- **Sub-stepping** — the update loop slices each frame into ≤33 ms
  pieces so projectile collision math stays accurate at 20× speed.
  Don't remove `MAX_STEP` without re-testing fast speeds, or shots
  start teleporting past targets.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `uv : not recognized` | `$env:Path = "$env:USERPROFILE\.local\bin;" + $env:Path` (uv installs there, but doesn't always touch the user PATH for the current shell). |
| `chrome never opened the debug port` | The launcher couldn't find `chrome.exe`. Set `$env:CHROME = 'C:\path\to\chrome.exe'` and re-run. |
| `Address already in use` on `:8000` | Stale uvicorn. `Get-NetTCPConnection -LocalPort 8000 \| ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`. |
| Driver exits 2 with console errors | Open `screenshots/drive-1-idle.png` first — if it's white/blank, Google Fonts probably failed and the page is mid-load. Increase the post-`load` `sleep(900)` in `smoke.mjs`. |
| Canvas is blank but no JS error | The board container collapsed (e.g. someone removed the explicit `width`/`height` on `<canvas id="game">`). Re-add them. |
| Enemies don't appear | The wave never started. Confirm `drive-3` HUD reads `WAVE 1` — if it's still 0, the Start button click never fired. The driver clicks `#btn-start` directly; check the element id wasn't renamed. |
