# Core Defense — Integration Spec (v1)

Source of truth: `static/game.js`, `static/index.html`, `static/style.css`, `site-style/SKILL.md`. All line refs are 1-based against game.js as read on 2026-06-02.

Ground-truth corrections to the proposals before we start:
- Current `hpScale = 1 + (n-1)*0.13` (steeper than Proposal 1 claims). Keep current curve for waves 1-30; Proposal 1's 0.085 makes wave 30 trivially easy at L3 DMG.
- Current spawn interval `max(0.16, 0.65 - n*0.012)`. Keep, don't replace.
- `e.baseSpeed` (not `e.speed`) is the field actually read in update(). Lance accel + SLOW both touch baseSpeed.
- CORE.maxHp = 30 (HTML stub showing 20 is just static markup).
- `slowTimer` + hardcoded `*0.5` slow already exist (line 265) — SLOW just parameterises it.

Scope target: **wave-1 of upgrades + 4 of 5 new enemies + top-5 polish**, ships in one pass each.

---

## 1. Verdicts

### Proposal 1 — Wave Escalation

| Item | Verdict | Notes |
|---|---|---|
| 6-phase framing 1–120 | DEFER | Keep as design context; we ship enemies + scaling that *support* phases, not the phase UI. |
| husk (hexagon, armor 4) | SHIP | Intro wave 12. |
| splitter | SHIP | Intro wave 24. Children = drone stats, 0 reward, no further splits. |
| mender | MODIFY | Intro wave 38. Drop enemy-heal entirely (see §2). Self-regen only: 3 %/s maxHp. |
| bulwark (shield 6 hits) | SHIP | Intro wave 46. See §2 for chain/splash interaction. |
| lance (accel near core) | SHIP | Intro wave 70. |
| Composition formulas | MODIFY | Use Proposal 1 numbers but **keep existing drone/swarm/bomber base formulas** for waves <12 so wave 1-11 balance is unchanged. New types append additively. |
| hpScale rewrite | CUT | Keep current `1 + (n-1)*0.13`. Add Proposal 1's late-game bump: `+ max(0, n-60)*0.04`. |
| speedScale `+max(0,n-30)*0.004` cap 1.30 | SHIP | Apply to baseSpeed at spawn. |
| Reward `*0.6` after wave 50 | SHIP | See §2 GLD interaction. |
| Spawn interval rewrite | CUT | Keep current floor 0.16; lowering to 0.10 + 80-swarm event = renderer choke. |
| Boss dmg 10 → 6 | SHIP | Necessary because boss count grows (+1 at 15, +30) and hull stays small. |
| `warden` boss (every 7 from w21) | SHIP | |
| `swarm-mother` (every 11 from w33) | MODIFY | Spawns 3 swarms every 5s (not 4 every 4s) to protect spawn floor. |
| Named "The Anvil" w25 | SHIP | |
| Named "Hivebreak" w60 | DEFER | Scripted 90s timeline is its own integration; ship after v1. |
| Named "Twin Cores" w100 | DEFER | Two simultaneous bosses needs targeting/render review. |
| Event wave 8 Swarm | SHIP | 60 swarms (not 80), +1.2× speed, normal gold bonus to keep economy honest. |
| Event wave 17 Convoy | SHIP | |
| Event wave 33 Eclipse | DEFER | Opacity-on-distance touches the render hot path; ship after polish lands. |
| Event wave 54 Bulwark Line | SHIP | |
| Event wave 77 Heal Chain | CUT | Mender heal-others is cut, so the event loses its hook. |
| Event wave 108 Acceleration | DEFER | Past v1 horizon (we tune to wave ~60). |

### Proposal 2 — Upgrades

| Item | Verdict | Notes |
|---|---|---|
| SLOW | SHIP | baseCost 80, mult 1.45, factor `max(0.3, 1 - 0.08*lvl)`. Replace `*0.5` at line 265 with `e.slowFactor ?? 0.5`. |
| CRIT | SHIP | baseCost 70, mult 1.40, cap L12, chance `min(0.6, 0.05*lvl)`. |
| REGN | SHIP | baseCost 120, mult 1.50, `0.5 HP/s/lvl`, clamp to maxHp. Tick in update(). |
| GLD | MODIFY | baseCost 100, mult **1.55** (not 1.45 or 1.60). See §2 math. |
| SPL | SHIP (wave-2 of two) | baseCost 110, mult 1.55, radius `18*lvl`, 60 % damage to others. |
| CHN | DEFER | Line-segment render + falloff logic doubles wave-2 surface; ship after SPL proves out. |
| TGT | DEFER | Adds 5th nav button + priority state machine — UI risk. Ship after panel reflows for new tracks. |
| CMUL / SHLD / BURN / PLSE / ORB | CUT (for v1) | Already deferred by Proposal 2; confirm. |

### Proposal 3 — Polish

| # | Item | Verdict |
|---|---|---|
| 2 | Projectile trail | SHIP |
| 10 | Wave-start shockwave | SHIP |
| 1 | Core fire pulse | SHIP |
| 9 | Countdown ring around core | SHIP |
| 12 | Banner fade-up | SHIP |
| 3 | Hull damage flash | DEFER |
| 4 | Low-hull rotating dashed ring | DEFER |
| 5 | Death implosion | DEFER |
| 6 | Gold tick-up animation | DEFER |
| 7 | Upgrade-row invert flash | DEFER |
| 8 | Range circle pulse on fire | CUT (already pulses-ish via cooldown; redundant) |
| 11 | Wave-number watermark | SHIP-ADJACENT | Cheap, on-style. Add it — 220px Barlow 800 @ 0.04, behind core. |
| 13 | Core-breached cinematic | DEFER |
| 14 | Per-archetype stroke variance | CUT (see §2) |

---

## 2. Conflict resolution

**Mender heals enemies in core range — runaway?** CUT enemy-heal. Mender keeps only self-regen at **3 %/s of maxHp** (down from 4). Rationale: with bulwark and husk arriving in the same band, a heal-chain pylon stacks unwinnable states unless we also ship priority targeting (TGT — deferred). Cleaner to drop the mechanic than half-ship it.

**GLD × post-50 reward `*0.6` — math.** Multiplicative, GLD applied last:
```
reward = baseReward(typeKey, wave) * (wave > 50 ? 0.6 : 1.0) * (1 + 0.15 * goldLvl)
```
Floor on payout. GLD L4 (mult 1.60) exactly cancels the late-game tax — intentional: late-game GLD is a *recovery* lever, not free money. (Proposal 2's self-fund flag at 1.45 is moot once the *0.6 tax exists.)

**SLOW × lance acceleration.** SLOW multiplies whatever the *current* effective speed is. Compute: `effective = baseSpeed * (lance && distToCore < 180 ? 1.6 : 1) * (slowTimer > 0 ? slowFactor : 1)`. Slowed lance inside 180 px is still faster than slowed drone — preserves identity.

**Husk armor × CRIT.** Crit multiplies first, armor subtracts after. `applied = max(1, dmg * (crit ? 2 : 1) - armor)`. Rationale: armor is meant to make trickle damage useless, not to neuter crits.

**Bulwark shield × CHN/SPL.** Each *individual* hit on the bulwark consumes one shield charge regardless of source (direct, chained link, splash collateral). 6 hits total. CHN is deferred so the only v1 collateral source is SPL — keep semantics simple.

**Polish #14 stroke variance vs hairline rule.** CUT. The site-style hairline rule does apply to canvas — `drawEnemy()` already commits to `lineWidth = 1` (line 502). Shape, not weight, is the differentiation channel here. Husk = hexagon, splitter = diamond, mender = ring, bulwark = double-outlined square, lance = tall triangle. That's already enough.

---

## 3. Cut list with rationale

- **Mender heal-others** — unwinnable phase risk; no TGT to counter.
- **Event 77 Heal Chain** — depends on cut mechanic.
- **CHN / TGT / CMUL / SHLD / BURN / PLSE / ORB** — each is ≥1 day of integration on its own; we ship SLOW/CRIT/REGN/GLD + SPL only.
- **Named bosses Hivebreak + Twin Cores** — scripted timelines and multi-boss spawn need their own pass.
- **Event 33 Eclipse + 108 Acceleration** — render-path or out-of-horizon.
- **Spawn interval lowering** — collision with 60-swarm event.
- **Polish #14 stroke variance** — site-style violation.
- **Polish #8 range pulse** — redundant with existing range circle.
- **Polishes #3/#4/#5/#6/#7/#13** — defer; not in top-5.
- **Phase UI / 120-wave HUD** — design framing only, no UI.

---

## 4. Acceptance criteria (verifier checklist)

**Enemies (3a):**
- By wave 12 the threat-legend panel shows a "Husk" row; husk hexagons appear in spawns. With L0 DMG (18) on husk (97 HP), each shot deals 18-4=14 → 7 hits to kill, observable via HP bar.
- By wave 24 splitters (diamond) appear; on death exactly 2 drone-shaped children spawn at the death point; killing the children awards **0 gold** (watch gold counter).
- By wave 38 menders (ring) appear; mender HP visibly ticks back up between hits (no nearby ally heal).
- By wave 46 bulwarks appear; first 6 projectile impacts on a bulwark show effect ring but no HP bar drop, 7th hit begins damage.
- By wave 70 lances appear; visible speed jump when crossing ~180 px from core (countdown ring is at r+24, well inside — won't collide visually).

**Bosses / events (3a):**
- Wave 21: a warden (HP ~2125 at w21, spd 24) spawns alongside the standard boss.
- Wave 25 banner pre-wave reads "Wave 25 — The Anvil" (use existing `flashBanner`); clearing it grants +50 bonus on top of the normal wave bonus.
- Wave 8: composition is swarm-only, 60 swarms, baseSpeed ×1.2.
- Wave 17: 1 boss (HP ×1.5) + 8 drones spawned within the first 2s.
- Wave 54: 12 bulwarks in the queue.

**Upgrades (3a):**
- Upgrade panel shows 9 rows (DMG, RNG, ROF, MUL, HUL, SLOW, CRIT, REGN, GLD, SPL). L0 costs: 40/35/50/120/60/80/70/120/100/110. Panel scrolls if needed.
- Buying SLOW L1 visibly slows the next-hit enemy for 1.5 s (compare to current `*0.5` baseline at L1: factor=0.92, so *less* slow than baseline — confirm hardcoded `*0.5` is gone).
- Buying CRIT L1: roughly 1 in 20 hits draws a **thicker (2px)** impact ring and deals 2× listed damage. Cost shows "+70" then "+98".
- REGN L1: with core at 25/30 HP and no enemies, HP climbs 0.5/s back to 30.
- GLD L1: kill a drone (reward 5 at w1) → +6 gold (5 × 1.15 = 5.75 → 6). At wave 51, same drone awards `floor(5*0.6*1.15) = 3` gold.
- SPL L1: splash radius 18 px, 60 % of damage to neighbors; visible single-frame ring at impact.

**Polish (3b):**
- Each projectile drags a 14 px hairline (alpha ~0.35) one frame behind its head.
- Pressing Start Wave triggers a 1 px ring expanding from core to canvas edge over ~700 ms.
- Each core shot: outer ring (r+6 → r+10) flares and fades over 180 ms; body briefly inverts (white → black fill, 1 frame or short tween).
- During the auto-wave countdown, a 1 px arc at radius `r+24` sweeps clockwise, completing as the timer hits 0.
- Wave-cleared and game-over banners fade up (opacity 0→1, translateY 24→0) over ~0.7 s.
- A 220 px Barlow 800 wave number sits behind the core at alpha 0.04, never overlapping HUD.

---

## 5. File map

All edits in `static/game.js` unless noted.

| Item | Location |
|---|---|
| New enemy archetypes | `ENEMY_TYPES` (line 35) + `drawEnemy()` (line 498) — add `hexagon`/`diamond`/`outlined-square` shape branches. |
| Husk armor | `damageEnemy()` (line 360) — `d = max(1, d - (e.armor||0))` after crit step. |
| Splitter death | `damageEnemy()` (line 360) — on `e.dead = true`, if `e.typeKey==='splitter'`, push 2 drone clones at `e.x,e.y` with `reward=0`. |
| Mender regen | `update()` enemies loop (line 260) — `if (e.regenRate) e.hp = min(e.maxHp, e.hp + e.regenRate*e.maxHp*dt)`. |
| Bulwark shield | `damageEnemy()` (line 360) — if `e.shieldHits>0`, decrement and return before damage. |
| Lance accel | `update()` enemies loop, replace `speed` calc at line 265. |
| Wave composition | `waveComposition()` (line 113) — extend with new types using existing append-and-shuffle pattern. |
| hpScale + speedScale | `hpScale()` (line 137) add `+ max(0,wave-60)*0.04`; new `speedScale()` consumed in `spawnEnemy()`. |
| Boss schedule | `waveComposition()` boss block (line 125) — extend with warden / swarm-mother + named-wave overrides. |
| Reward post-50 tax + GLD | `damageEnemy()` reward line (line 364) — `state.gold += floor(e.reward * (state.wave>50?0.6:1) * (1+0.15*state.core.upgrades.gold))`. |
| Event-wave overrides | new `eventOverride(n)` returning a composition; called from `startWave()` (line 161). |
| UPGRADE_TRACKS additions | `UPGRADE_TRACKS` (line 21). |
| SLOW factor | `update()` line 265 — read `e.slowFactor ?? 0.5`. `fireAtTarget`/`damageEnemy` set `e.slowFactor` + `slowTimer` on hit. |
| CRIT | `update()` core-firing block (line 287) — roll once per shot, pass damage to `fireAtTarget`. Mark projectile `p.crit=true` so impact ring thickens. |
| REGN | new tick in `update()` after core firing — `state.core.hp = min(maxHp(), state.core.hp + 0.5*upg.regen*dt)`. |
| SPL | `damageEnemy()` — after primary, iterate nearby enemies within `18*lvl`, apply `0.6*d`. |
| Legend HTML rows | `static/index.html` lines 45-49 — add husk/splitter/mender/bulwark/lance `<li>` + matching `.swatch.*` rules in `static/style.css` after line 421. |
| Projectile trail | `render()` projectile loop (line 413) — store prev pos on projectile or draw segment from `p.x - vx*dt*0.04` to `p.x`. |
| Wave-start shockwave | `startWave()` (line 161) — `state.effects.push({type:'shockwave', ...})`; extend effects render block (line 431). |
| Core fire pulse | `update()` core-firing block (line 287) — on shot, set `state.core.pulse = 0.18`. `drawCore()` reads it. |
| Countdown ring | `drawCore()` (line 453) — extra arc when `!waveActive && autoWaveTimer>0`. |
| Banner fade-up | `static/style.css` `.banner` (line 171) — add opacity/transform transition; `flashBanner()` adds/removes a `.visible` class. |
| Wave watermark | `render()` background block (line 388) — draw `state.wave` text at alpha 0.04 before crosshairs. |

---

## 6. Integrator split

**3a Gameplay** owns: every row in §5 above the polish section, plus the legend HTML/CSS rows. Must verify wave 1-12 baseline is byte-identical in behaviour (current formulas preserved for early waves).

**3b Polish** owns: projectile trail, core fire pulse, countdown ring, banner fade-up, wave watermark.

**Awkward seam: wave-start shockwave.** It needs a 1-line hook in `startWave()` (push an effect descriptor). **3a adds the hook** as part of the gameplay pass (it's a 1-liner and 3a is editing `startWave` anyway for event-wave overrides). **3b owns the effect's render branch and lifecycle.** Contract: 3a guarantees `state.effects.push({ kind: 'shockwave', x: cx, y: cy, life: 0.7, maxLife: 0.7 })` is called at the top of `startWave()` after wave increment.

**Other seam: core fire pulse.** 3a is not editing `drawCore` or the firing block's render side; 3b owns both the `pulse` decay and the draw branch. 3a just leaves `state.core.pulse` alone.

---

## 7. Risk register

1. **GLD curve still too generous despite 0.6 tax.** GLD L8 = mult 2.14, which beats the 0.6 tax by 28 %. Combined with REGN tanking, late game may snowball. Watch wave-60 gold/min in smoke test; if >2× baseline, bump GLD costMult to 1.65 or cap the bonus at +120 % (L8).
2. **Bulwark + boss waves stall.** A bulwark (shield 6) showing up on a 5-boss wave with low DMG = projectiles soaked while bosses walk in. Mitigation: bulwark intro is wave 46, but wave 50 has 2 bosses + bulwarks. If verifier sees core death at wave 50 with default play, drop shield to 4 hits or push bulwark intro to 48.
3. **Spawn-queue starvation on event 8 (60 swarms).** Spawn floor is 0.16 s → 9.6 s to drain the queue, then ~10 s of combat = ~20 s wave. Fine. But if a future tuning lowers the floor, 80 swarms on screen at once tanks fps and SPL splash iteration becomes O(n²). Keep the floor; revisit only after profiling.
