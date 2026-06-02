/* Core Defense — radial wave-survival. */
(() => {
  'use strict';

  // ----------------------------------------------------------------------
  // Config
  // ----------------------------------------------------------------------
  const STARTING_GOLD = 200;
  const AUTO_WAVE_DELAY = 10;

  const CORE = {
    radius: 30,
    damage: 18,
    range: 200,
    fireRate: 2.0,
    projectileSpeed: 540,
    pierce: 1,
    maxHp: 30,
  };

  const UPGRADE_TRACKS = {
    damage:   { label: 'Damage',    short: 'DMG', baseCost: 40,  costMult: 1.42, bonus: 0.25, get: (b, lvl) => b.damage * (1 + 0.25 * lvl) },
    range:    { label: 'Range',     short: 'RNG', baseCost: 35,  costMult: 1.40, bonus: 0.10, get: (b, lvl) => b.range * (1 + 0.10 * lvl) },
    fireRate: { label: 'Fire Rate', short: 'ROF', baseCost: 50,  costMult: 1.45, bonus: 0.15, get: (b, lvl) => b.fireRate * (1 + 0.15 * lvl) },
    multi:    { label: 'Multi-shot', short: 'MUL', baseCost: 120, costMult: 1.85, bonus: 1,   get: (b, lvl) => 1 + lvl },
    armor:    { label: 'Hull',      short: 'HUL', baseCost: 60,  costMult: 1.50, bonus: 5,   get: (b, lvl) => b.maxHp + 5 * lvl },
    slow:     { label: 'Slow',      short: 'SLOW', baseCost: 80,  costMult: 1.45, bonus: 0.08, get: (b, lvl) => Math.max(0.3, 1 - 0.08 * lvl) },
    crit:     { label: 'Crit',      short: 'CRIT', baseCost: 70,  costMult: 1.40, bonus: 0.05, get: (b, lvl) => Math.min(0.6, 0.05 * lvl), maxLevel: 12 },
    regen:    { label: 'Regen',     short: 'REGN', baseCost: 120, costMult: 1.50, bonus: 0.5, get: (b, lvl) => 0.5 * lvl },
    gold:     { label: 'Gold',      short: 'GLD', baseCost: 100, costMult: 1.55, bonus: 0.15, get: (b, lvl) => 1 + 0.15 * lvl },
    splash:   { label: 'Splash',    short: 'SPL', baseCost: 110, costMult: 1.55, bonus: 18,  get: (b, lvl) => 18 * lvl },
  };

  function upgradeCost(track, level) {
    const t = UPGRADE_TRACKS[track];
    return Math.round(t.baseCost * Math.pow(t.costMult, level));
  }

  // Enemy archetypes — colour palette stays monochrome by site-style.
  const ENEMY_TYPES = {
    drone:       { name: 'Drone',        hp: 30,  speed: 70,  reward: 5,  radius: 9,  damage: 1, shape: 'circle' },
    bomber:      { name: 'Bomber',       hp: 140, speed: 38,  reward: 14, radius: 16, damage: 3, shape: 'square' },
    swarm:       { name: 'Swarm',        hp: 14,  speed: 110, reward: 3,  radius: 6,  damage: 1, shape: 'triangle' },
    boss:        { name: 'Boss',         hp: 900, speed: 28,  reward: 90, radius: 22, damage: 6, shape: 'ring' },
    husk:        { name: 'Husk',         hp: 90,  speed: 44,  reward: 9,  radius: 12, damage: 2, shape: 'hexagon', armor: 4, rewardScale: 0.5 },
    splitter:    { name: 'Splitter',     hp: 70,  speed: 60,  reward: 8,  radius: 11, damage: 2, shape: 'diamond', rewardScale: 0.4 },
    mender:      { name: 'Mender',       hp: 200, speed: 34,  reward: 18, radius: 12, damage: 2, shape: 'mender-ring', regenRate: 0.03, rewardScale: 0.6 },
    bulwark:     { name: 'Bulwark',      hp: 260, speed: 36,  reward: 22, radius: 16, damage: 3, shape: 'outlined-square', shieldHits: 6, rewardScale: 0.7 },
    lance:       { name: 'Lance',        hp: 60,  speed: 120, reward: 10, radius: 10, damage: 3, shape: 'tall-triangle', accelNear: 180, accelMult: 1.6, lanceSpeedBonusPerWave: 1, rewardScale: 0.5 },
    warden:      { name: 'Warden',       hp: 1600, speed: 24, reward: 140, radius: 24, damage: 4, shape: 'ring' },
    swarmMother: { name: 'Swarm Mother', hp: 1200, speed: 30, reward: 160, radius: 22, damage: 3, shape: 'ring', spawnerTimer: 5, spawnerInterval: 5 },
  };

  function baseHpFor(typeKey, wave) {
    const t = ENEMY_TYPES[typeKey];
    // Type-specific HP curves take precedence so wave-aware HP scales beyond the simple flat formula.
    switch (typeKey) {
      case 'husk':        return 90  + 7 * wave;
      case 'splitter':    return 70  + 5 * wave;
      case 'mender':      return 200 + 9 * wave;
      case 'bulwark':     return 260 + 11 * wave;
      case 'lance':       return 60  + 4 * wave;
      case 'warden':      return 1600 + 25 * wave;
      case 'swarmMother': return 1200 + 20 * wave;
      default:            return t.hp;
    }
  }

  function baseSpeedFor(typeKey, wave) {
    const t = ENEMY_TYPES[typeKey];
    if (typeKey === 'lance') return 120 + wave;
    return t.speed;
  }

  function baseRewardFor(typeKey, wave) {
    const t = ENEMY_TYPES[typeKey];
    const perWave = t.rewardScale != null ? t.rewardScale : 0.4;
    return t.reward + perWave * wave;
  }

  // ----------------------------------------------------------------------
  // DOM
  // ----------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const hud = {
    gold:  document.getElementById('hud-gold'),
    hp:    document.getElementById('hud-hp'),
    hpMax: document.getElementById('hud-hp-max'),
    wave:  document.getElementById('hud-wave'),
    score: document.getElementById('hud-score'),
  };
  const upgradesEl = document.getElementById('upgrades');
  const bannerEl = document.getElementById('banner');
  const btnStart = document.getElementById('btn-start');
  const btnSpeed = document.getElementById('btn-speed');
  const btnNew   = document.getElementById('btn-new');

  // Site-style palette
  const C = {
    black: '#0a0a0a',
    white: '#f5f4f0',
    dim:   'rgba(245,244,240,0.6)',
    line:  'rgba(245,244,240,0.12)',
  };

  // ----------------------------------------------------------------------
  // State
  // ----------------------------------------------------------------------
  const state = makeState();

  function makeState() {
    return {
      core: {
        x: canvas.width / 2,
        y: canvas.height / 2,
        radius: CORE.radius,
        hp: CORE.maxHp,
        maxHp: CORE.maxHp,
        cooldown: 0,
        pulse: 0,
        upgrades: { damage: 0, range: 0, fireRate: 0, multi: 0, armor: 0, slow: 0, crit: 0, regen: 0, gold: 0, splash: 0 },
      },
      gold: STARTING_GOLD,
      score: 0,
      wave: 0,
      speed: 1,
      gameOver: false,
      enemies: [],
      projectiles: [],
      effects: [],
      waveActive: false,
      spawnQueue: [],
      spawnTimer: 0,
      autoWaveTimer: 0,
      spawnSpeedMul: 1,
      spawnHpMul: 1,
      waveClearBonusExtra: 0,
    };
  }

  function coreStat(name) {
    return UPGRADE_TRACKS[name === 'maxHp' ? 'armor' : name].get(CORE, state.core.upgrades[name === 'maxHp' ? 'armor' : name]);
  }

  // Convenience getters
  function dmg()        { return UPGRADE_TRACKS.damage.get(CORE, state.core.upgrades.damage); }
  function rng()        { return UPGRADE_TRACKS.range.get(CORE, state.core.upgrades.range); }
  function rof()        { return UPGRADE_TRACKS.fireRate.get(CORE, state.core.upgrades.fireRate); }
  function multi()      { return UPGRADE_TRACKS.multi.get(CORE, state.core.upgrades.multi); }
  function maxHp()      { return UPGRADE_TRACKS.armor.get(CORE, state.core.upgrades.armor); }
  function slowFactor() {
    const lvl = state.core.upgrades.slow;
    if (lvl <= 0) return 1; // no slow upgrade purchased — leave enemy untouched
    return UPGRADE_TRACKS.slow.get(CORE, lvl);
  }
  function critChance() { return UPGRADE_TRACKS.crit.get(CORE, state.core.upgrades.crit); }
  function regenPerSec(){ return UPGRADE_TRACKS.regen.get(CORE, state.core.upgrades.regen); }
  function goldMult()   { return UPGRADE_TRACKS.gold.get(CORE, state.core.upgrades.gold); }
  function splashRadius(){ return UPGRADE_TRACKS.splash.get(CORE, state.core.upgrades.splash); }

  // ----------------------------------------------------------------------
  // Waves
  // ----------------------------------------------------------------------
  function waveComposition(n) {
    const out = [];
    const drones = 4 + Math.floor(n * 1.3);
    for (let i = 0; i < drones; i++) out.push('drone');
    if (n >= 3) {
      const swarm = 3 + Math.floor(n * 1.1);
      for (let i = 0; i < swarm; i++) out.push('swarm');
    }
    if (n >= 4) {
      const bombers = Math.max(1, Math.floor(n * 0.45));
      for (let i = 0; i < bombers; i++) out.push('bomber');
    }
    if (n >= 12) {
      const husks = 1 + Math.floor((n - 12) * 0.35);
      for (let i = 0; i < husks; i++) out.push('husk');
    }
    if (n >= 24) {
      const splitters = 1 + Math.floor((n - 24) * 0.30);
      for (let i = 0; i < splitters; i++) out.push('splitter');
    }
    if (n >= 38) {
      const menders = Math.min(6, 1 + Math.floor((n - 38) * 0.12));
      for (let i = 0; i < menders; i++) out.push('mender');
    }
    if (n >= 46) {
      const bulwarks = 1 + Math.floor((n - 46) * 0.25);
      for (let i = 0; i < bulwarks; i++) out.push('bulwark');
    }
    if (n >= 70) {
      const lances = 1 + Math.floor((n - 70) * 0.45);
      for (let i = 0; i < lances; i++) out.push('lance');
    }
    if (n % 5 === 0) {
      out.push('boss');
      if (n >= 15) out.push('boss');
      if (n >= 30) out.push('boss');
    }
    if (n >= 21 && n % 7 === 0) out.push('warden');
    if (n >= 33 && n % 11 === 0) out.push('swarmMother');
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function hpScale(wave) {
    return 1 + (wave - 1) * 0.13 + Math.max(0, wave - 60) * 0.04;
  }

  function speedScale(wave) {
    return Math.min(1.30, 1 + Math.max(0, wave - 30) * 0.004);
  }

  function eventOverride(n) {
    if (n === 8) {
      const q = [];
      for (let i = 0; i < 60; i++) q.push('swarm');
      return { queue: q, speedMul: 1.2 };
    }
    if (n === 17) {
      const q = ['boss'];
      for (let i = 0; i < 8; i++) q.push('drone');
      return { queue: q, bossHpMul: 1.5 };
    }
    if (n === 25) {
      return {
        queue: ['warden', 'husk', 'husk', 'husk'],
        banner: { text: 'Wave 25 — The Anvil', sub: '', ms: 1300 },
        bonusBonus: 50,
      };
    }
    if (n === 54) {
      const q = [];
      for (let i = 0; i < 12; i++) q.push('bulwark');
      return { queue: q };
    }
    return null;
  }

  function spawnEnemy(typeKey, opts) {
    opts = opts || {};
    const t = ENEMY_TYPES[typeKey];
    const spawnRadius = Math.hypot(canvas.width, canvas.height) * 0.55;
    const theta = Math.random() * Math.PI * 2;
    let sx, sy;
    if (opts.x != null && opts.y != null) {
      sx = opts.x; sy = opts.y;
    } else {
      sx = state.core.x + Math.cos(theta) * spawnRadius;
      sy = state.core.y + Math.sin(theta) * spawnRadius;
    }
    let baseHp = baseHpFor(typeKey, state.wave);
    // Apply the standard hpScale only to the original four legacy types so the wave 1-11 balance is preserved.
    if (typeKey === 'drone' || typeKey === 'bomber' || typeKey === 'swarm' || typeKey === 'boss') {
      baseHp = t.hp * hpScale(state.wave);
    }
    let hp = baseHp;
    // Convoy boss HP override.
    if (typeKey === 'boss' && state.spawnHpMul !== 1) {
      hp *= state.spawnHpMul;
      state.spawnHpMul = 1;
    }
    let baseSpeed = baseSpeedFor(typeKey, state.wave) * speedScale(state.wave) * (state.spawnSpeedMul || 1);
    const reward = (opts.reward != null)
      ? opts.reward
      : Math.floor(baseRewardFor(typeKey, state.wave));
    const e = {
      typeKey,
      x: sx, y: sy,
      hp, maxHp: hp,
      speed: baseSpeed,
      baseSpeed: baseSpeed,
      radius: t.radius,
      damage: t.damage,
      reward,
      shape: t.shape,
      slowTimer: 0,
      slowFactor: undefined,
      dead: false,
    };
    if (t.armor)       e.armor = t.armor;
    if (t.shieldHits)  e.shieldHits = t.shieldHits;
    if (t.regenRate)   e.regenRate = t.regenRate;
    if (t.accelNear)   e.accelNear = t.accelNear;
    if (t.accelMult)   e.accelMult = t.accelMult;
    if (t.spawnerInterval) {
      e.spawnerInterval = t.spawnerInterval;
      e.spawnerTimer = t.spawnerTimer || t.spawnerInterval;
    }
    state.enemies.push(e);
  }

  function startWave() {
    if (state.waveActive || state.gameOver) return;
    state.wave += 1;
    // Reset per-wave modifiers.
    state.spawnSpeedMul = 1;
    state.spawnHpMul = 1;
    state.waveClearBonusExtra = 0;

    const override = eventOverride(state.wave);
    if (override) {
      state.spawnQueue = override.queue.slice();
      if (override.speedMul) state.spawnSpeedMul = override.speedMul;
      if (override.bossHpMul) state.spawnHpMul = override.bossHpMul;
      if (override.bonusBonus) state.waveClearBonusExtra = override.bonusBonus;
      if (override.banner) flashBanner(override.banner.text, override.banner.sub, override.banner.ms);
    } else {
      state.spawnQueue = waveComposition(state.wave);
    }
    state.spawnTimer = 0;
    state.waveActive = true;
    state.autoWaveTimer = 0;

    // Wave-start shockwave hook (effect lifecycle + render owned by polish pass).
    const cx = state.core.x, cy = state.core.y;
    state.effects.push({ kind: 'shockwave', x: cx, y: cy, life: 0.7, maxLife: 0.7 });

    updateHUD();
    updateButtons();
  }

  function checkWaveEnd() {
    if (!state.waveActive) return;
    if (state.spawnQueue.length === 0 && state.enemies.length === 0) {
      state.waveActive = false;
      const bonus = 30 + state.wave * 8 + (state.waveClearBonusExtra || 0);
      state.gold += bonus;
      flashBanner(`Wave ${state.wave} cleared`, `+${bonus} gold`, 1300);
      state.autoWaveTimer = AUTO_WAVE_DELAY;
      state.waveClearBonusExtra = 0;
      updateHUD();
      updateButtons();
    }
  }

  // ----------------------------------------------------------------------
  // Upgrades
  // ----------------------------------------------------------------------
  function buyUpgrade(track) {
    const meta = UPGRADE_TRACKS[track];
    if (!meta) return;
    const lvl = state.core.upgrades[track];
    if (meta.maxLevel != null && lvl >= meta.maxLevel) return;
    const cost = upgradeCost(track, lvl);
    if (state.gold < cost) return;
    state.gold -= cost;
    state.core.upgrades[track] = lvl + 1;
    if (track === 'armor') {
      // Refill missing HP by the gained amount so the upgrade feels good.
      const newMax = maxHp();
      const gained = newMax - state.core.maxHp;
      state.core.maxHp = newMax;
      state.core.hp = Math.min(newMax, state.core.hp + gained);
    }
    updateHUD();
    updateUpgrades();
  }

  // ----------------------------------------------------------------------
  // Targeting / firing
  // ----------------------------------------------------------------------
  function nearestEnemiesToCore(n, withinRange) {
    const r2 = withinRange * withinRange;
    const cx = state.core.x, cy = state.core.y;
    const list = [];
    for (const e of state.enemies) {
      if (e.dead) continue;
      const dx = e.x - cx, dy = e.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      list.push({ e, d2 });
    }
    list.sort((a, b) => a.d2 - b.d2);
    return list.slice(0, n).map(x => x.e);
  }

  function fireAtTarget(target, damage, crit) {
    state.projectiles.push({
      x: state.core.x, y: state.core.y,
      prevX: state.core.x, prevY: state.core.y,
      target,
      damage,
      crit: !!crit,
      speed: CORE.projectileSpeed,
      pierce: CORE.pierce,
      hits: new Set(),
      ttl: 2.5,
      dead: false,
    });
  }

  // ----------------------------------------------------------------------
  // Update loop
  // ----------------------------------------------------------------------
  let last = performance.now();
  const MAX_STEP = 0.033;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (!state.gameOver) {
      let remaining = dt * state.speed;
      while (remaining > 0 && !state.gameOver) {
        const step = Math.min(remaining, MAX_STEP);
        update(step);
        remaining -= step;
      }
    }
    render();
    requestAnimationFrame(frame);
  }

  function update(dt) {
    // Enemies — fly straight toward the core.
    const cx = state.core.x, cy = state.core.y;
    for (const e of state.enemies) {
      if (e.dead) continue;
      if (e.slowTimer > 0) e.slowTimer -= dt;
      // Mender self-regen.
      if (e.regenRate) e.hp = Math.min(e.maxHp, e.hp + e.regenRate * e.maxHp * dt);
      // Swarm-mother periodic spawner.
      if (e.spawnerInterval) {
        e.spawnerTimer -= dt;
        if (e.spawnerTimer <= 0) {
          e.spawnerTimer += e.spawnerInterval;
          for (let i = 0; i < 3; i++) spawnEnemy('swarm', { x: e.x, y: e.y });
        }
      }
      const dx = cx - e.x, dy = cy - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      // Lance acceleration near the core, then optional SLOW factor on top.
      const accelMul = (e.accelNear && dist < e.accelNear) ? (e.accelMult || 1.6) : 1;
      const slowMul = e.slowTimer > 0 ? (e.slowFactor != null ? e.slowFactor : 0.5) : 1;
      const speed = e.baseSpeed * accelMul * slowMul;
      const step = speed * dt;
      if (dist - step <= state.core.radius + e.radius) {
        // Impact!
        e.dead = true;
        state.core.hp -= e.damage;
        spawnEffect(e.x, e.y, 14, true);
        if (state.core.hp <= 0) {
          state.core.hp = 0;
          state.gameOver = true;
          showBanner('Core breached', `You reached wave ${state.wave}`);
        }
        updateHUD();
      } else {
        e.x += (dx / dist) * step;
        e.y += (dy / dist) * step;
      }
    }
    state.enemies = state.enemies.filter(e => !e.dead);

    // Core firing
    state.core.cooldown -= dt;
    if (state.core.cooldown <= 0) {
      const targets = nearestEnemiesToCore(multi(), rng());
      if (targets.length > 0) {
        for (const tgt of targets) {
          const isCrit = Math.random() < critChance();
          fireAtTarget(tgt, dmg(), isCrit);
        }
        state.core.cooldown = 1 / rof();
        state.core.pulse = 0.18;
      }
    }
    if (state.core.pulse > 0) {
      state.core.pulse -= dt;
      if (state.core.pulse < 0) state.core.pulse = 0;
    }

    // Core regen (REGN tick).
    if (state.core.upgrades.regen > 0 && state.core.hp > 0 && !state.gameOver) {
      state.core.hp = Math.min(maxHp(), state.core.hp + regenPerSec() * dt);
    }

    // Projectiles — homing
    for (const p of state.projectiles) {
      if (p.dead) continue;
      p.ttl -= dt;
      if (p.ttl <= 0) { p.dead = true; continue; }
      let tx, ty;
      if (p.target && !p.target.dead) {
        tx = p.target.x; ty = p.target.y;
      } else {
        const candidate = nearestEnemy(p.x, p.y, 220);
        if (candidate) { p.target = candidate; tx = candidate.x; ty = candidate.y; }
        else { p.dead = true; continue; }
      }
      const dx = tx - p.x, dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      const step = p.speed * dt;
      p.prevX = p.x;
      p.prevY = p.y;
      if (dist <= step + 4) {
        damageEnemy(p.target, p.damage, { crit: p.crit, source: 'projectile' });
        state.effects.push({ x: tx, y: ty, radius: 10, hostile: false, life: 0.35, maxLife: 0.35, thick: !!p.crit });
        p.dead = true;
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
      }
    }
    state.projectiles = state.projectiles.filter(p => !p.dead);

    // Effects — tick lifetimes regardless of `kind` so the polish-owned
    // shockwave still expires on schedule.
    for (const e of state.effects) e.life -= dt;
    state.effects = state.effects.filter(e => e.life > 0);

    checkWaveEnd();

    // Spawn from queue
    if (state.waveActive && state.spawnQueue.length > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const type = state.spawnQueue.shift();
        spawnEnemy(type);
        const isHeavy = (type === 'boss' || type === 'warden' || type === 'swarmMother');
        state.spawnTimer = isHeavy ? 1.2 : Math.max(0.16, 0.65 - state.wave * 0.012);
      }
    }

    // Auto-wave countdown
    if (!state.waveActive && state.autoWaveTimer > 0 && !state.gameOver) {
      state.autoWaveTimer -= dt;
      if (state.autoWaveTimer <= 0) {
        state.autoWaveTimer = 0;
        startWave();
      } else {
        updateButtons();
      }
    }
  }

  function nearestEnemy(x, y, maxDist) {
    let best = null, bestD = maxDist;
    for (const e of state.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  function awardKill(e) {
    const rawReward = e.reward * (state.wave > 50 ? 0.6 : 1.0) * goldMult();
    state.gold += Math.floor(rawReward);
    state.score += Math.floor(e.maxHp);
  }

  function damageEnemy(e, d, opts) {
    if (!e || e.dead) return;
    opts = opts || {};
    const crit = !!opts.crit;
    // Bulwark shield consumes one charge per hit and absorbs the damage entirely.
    if (e.shieldHits && e.shieldHits > 0) {
      e.shieldHits -= 1;
      spawnEffect(e.x, e.y, 12, false);
      // Apply SLOW even on a shielded hit so SLOW remains useful vs bulwarks.
      if (state.core.upgrades.slow > 0) {
        e.slowTimer = 1.5;
        e.slowFactor = slowFactor();
      }
      return;
    }
    // Crit first, then armor.
    const armor = e.armor || 0;
    const applied = Math.max(1, d * (crit ? 2 : 1) - armor);
    e.hp -= applied;
    // Apply SLOW from upgrade if purchased.
    if (state.core.upgrades.slow > 0) {
      e.slowTimer = 1.5;
      e.slowFactor = slowFactor();
    }
    // Splash on primary projectile hits only — chain hits won't recurse.
    if (opts.source === 'projectile' && state.core.upgrades.splash > 0) {
      const r = splashRadius();
      const r2 = r * r;
      const splashDamage = applied * 0.6;
      for (const other of state.enemies) {
        if (other === e || other.dead) continue;
        const dx = other.x - e.x, dy = other.y - e.y;
        if (dx * dx + dy * dy <= r2) {
          damageEnemy(other, splashDamage, { crit: false, source: 'splash' });
        }
      }
      // Single-frame splash ring for visual feedback.
      state.effects.push({ x: e.x, y: e.y, radius: r, hostile: false, life: 0.18, maxLife: 0.18 });
    }
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      awardKill(e);
      spawnEffect(e.x, e.y, 18, false);
      // Splitter death-split: 2 drone clones at the death point with reward=0.
      if (e.typeKey === 'splitter') {
        for (let i = 0; i < 2; i++) {
          const jitter = 4;
          const ox = e.x + (Math.random() * 2 - 1) * jitter;
          const oy = e.y + (Math.random() * 2 - 1) * jitter;
          spawnEnemy('drone', { x: ox, y: oy, reward: 0 });
        }
      }
      updateHUD();
    }
  }

  function spawnEffect(x, y, radius, hostile) {
    state.effects.push({ x, y, radius, hostile, life: 0.35, maxLife: 0.35 });
  }

  // ----------------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------------
  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Background — solid black with concentric guide rings around the core
    ctx.fillStyle = C.black;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cx = state.core.x, cy = state.core.y;

    // Subtle distance rings (every 80px, fades with distance)
    for (let r = 80; r < 600; r += 80) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245,244,240,0.04)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Crosshair lines through the center
    ctx.strokeStyle = 'rgba(245,244,240,0.06)';
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(canvas.width, cy);
    ctx.moveTo(cx, 0); ctx.lineTo(cx, canvas.height);
    ctx.stroke();

    // Range circle (current core range)
    ctx.beginPath();
    ctx.arc(cx, cy, rng(), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(245,244,240,0.18)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    // Wave-number watermark.
    if (state.wave > 0) {
      ctx.fillStyle = 'rgba(245,244,240,0.04)';
      ctx.font = '800 220px "Barlow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(state.wave), cx, cy - 60);
    }

    // Projectiles (two-tone so visible on either surface)
    for (const p of state.projectiles) {
      const tdx = p.x - p.prevX, tdy = p.y - p.prevY;
      const tlen = Math.hypot(tdx, tdy);
      if (tlen > 0.001) {
        const k = 14 / tlen;
        const tailX = p.x - tdx * k;
        const tailY = p.y - tdy * k;
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = C.white;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = C.black;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = C.white;
      ctx.fill();
    }

    // Enemies
    for (const e of state.enemies) drawEnemy(e);

    // Core (drawn on top so projectile origin reads cleanly)
    drawCore();

    // Effects (impact rings + polish-owned kinds).
    for (const e of state.effects) {
      if (e.kind === 'shockwave') {
        const t = 1 - e.life / e.maxLife;
        const easeOut = 1 - Math.pow(1 - t, 2);
        const r0 = state.core.radius + 12;
        const r1 = Math.max(canvas.width, canvas.height) / 2;
        const radius = r0 + (r1 - r0) * easeOut;
        ctx.globalAlpha = 0.45 * (1 - t);
        ctx.beginPath();
        ctx.arc(e.x, e.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = C.white;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      if (e.kind) continue;
      const t = 1 - e.life / e.maxLife;
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius * (0.6 + t * 1.0), 0, Math.PI * 2);
      ctx.strokeStyle = C.white;
      ctx.lineWidth = e.thick ? 2 : (e.hostile ? 2 : 1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Auto-wave countdown overlay
    if (!state.waveActive && state.autoWaveTimer > 0 && !state.gameOver) {
      const secs = Math.ceil(state.autoWaveTimer);
      ctx.fillStyle = 'rgba(245,244,240,0.30)';
      ctx.font = '600 11px "Barlow", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`NEXT WAVE IN ${secs}s`, cx, 18);
    }
  }

  function drawCore() {
    const cx = state.core.x, cy = state.core.y;
    const r = state.core.radius;
    const pulse = state.core.pulse || 0;

    // Outer ring — replaced by an expanding pulse ring while pulse > 0.
    if (pulse > 0) {
      const ringR = r + 6 + 4 * (1 - pulse / 0.18);
      ctx.globalAlpha = pulse / 0.18;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Countdown ring at r + 24 during the inter-wave countdown.
    if (!state.waveActive && state.autoWaveTimer > 0 && !state.gameOver) {
      const sweep = (1 - state.autoWaveTimer / AUTO_WAVE_DELAY) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 24, -Math.PI / 2, -Math.PI / 2 + sweep);
      ctx.strokeStyle = 'rgba(245,244,240,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Body — briefly inverted to white-dim during the first ~33 ms of the pulse.
    ctx.fillStyle = pulse > 0.15 ? C.dim : C.white;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Inner glyph: a small "+" sigil
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy);
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8);
    ctx.stroke();

    // HP bar — arc along the top of the core
    const frac = Math.max(0, state.core.hp / state.core.maxHp);
    const startA = Math.PI + 0.35;
    const endA   = 2 * Math.PI - 0.35;
    const arcSpan = endA - startA;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 12, startA, endA);
    ctx.strokeStyle = 'rgba(245,244,240,0.2)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 12, startA, startA + arcSpan * frac);
    ctx.strokeStyle = C.white;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function drawEnemy(e) {
    const x = e.x, y = e.y, r = e.radius;
    ctx.fillStyle = C.white;
    ctx.strokeStyle = C.black;
    ctx.lineWidth = 1;

    if (e.shape === 'square') {
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.strokeRect(x - r + 0.5, y - r + 0.5, r * 2 - 1, r * 2 - 1);
    } else if (e.shape === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r * 0.85);
      ctx.lineTo(x - r, y + r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'ring') {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (e.shape === 'hexagon') {
      // 6-sided polygon with points at top and bottom.
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + i * (Math.PI / 3);
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'diamond') {
      // 4-sided rotated square (point up).
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'mender-ring') {
      // Outer white outline + hollow inner — smaller inner radius.
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = C.white;
      ctx.fill();
      ctx.strokeStyle = C.black;
      ctx.stroke();
      // Inner hollow: punch with black fill at r * 0.6.
      ctx.beginPath();
      ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = C.black;
      ctx.fill();
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (e.shape === 'outlined-square') {
      // Solid white square + second hairline square at r+3 as the "shield" visual.
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.strokeRect(x - r + 0.5, y - r + 0.5, r * 2 - 1, r * 2 - 1);
      if (e.shieldHits && e.shieldHits > 0) {
        const r2 = r + 3;
        ctx.strokeStyle = C.white;
        ctx.lineWidth = 1;
        ctx.strokeRect(x - r2 + 0.5, y - r2 + 0.5, r2 * 2 - 1, r2 * 2 - 1);
      }
    } else if (e.shape === 'tall-triangle') {
      // Triangle scaled to r * 1.4 height vs r * 0.85 width.
      const hh = r * 1.4;
      const hw = r * 0.85;
      ctx.beginPath();
      ctx.moveTo(x, y - hh);
      ctx.lineTo(x + hw, y + hh * 0.6);
      ctx.lineTo(x - hw, y + hh * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // HP bar (only if damaged)
    if (e.hp < e.maxHp) {
      const w = r * 2;
      const h = 2.5;
      const bx = x - r, by = y - r - 6;
      ctx.fillStyle = 'rgba(245,244,240,0.25)';
      ctx.fillRect(bx, by, w, h);
      ctx.fillStyle = C.white;
      ctx.fillRect(bx, by, w * Math.max(0, e.hp / e.maxHp), h);
    }
  }

  // ----------------------------------------------------------------------
  // HUD / Upgrade panel
  // ----------------------------------------------------------------------
  function updateHUD() {
    hud.gold.textContent  = state.gold;
    hud.hp.textContent    = Math.ceil(state.core.hp);
    hud.hpMax.textContent = state.core.maxHp;
    hud.wave.textContent  = state.wave;
    hud.score.textContent = state.score;
    updateUpgrades();
  }

  function fmt(track, v, lvl) {
    if (track === 'fireRate') return v.toFixed(2) + '/s';
    if (track === 'damage')   return v.toFixed(1);
    if (track === 'range')    return Math.round(v).toString();
    if (track === 'multi')    return Math.round(v).toString();
    if (track === 'armor')    return Math.round(v).toString();
    if (track === 'slow') {
      // Display the slow strength as a percentage: L0 = 0 %, L1 = 8 %, capped at 70 % (factor 0.3).
      const pct = (lvl != null && lvl > 0) ? Math.round((1 - v) * 100) : 0;
      return pct + '%';
    }
    if (track === 'crit')   return Math.round(v * 100) + '%';
    if (track === 'regen')  return v.toFixed(1) + ' HP/s';
    if (track === 'gold')   return '+' + Math.round((v - 1) * 100) + '%';
    if (track === 'splash') return Math.round(v) + 'px';
    return v.toString();
  }

  function currentValue(track) {
    return UPGRADE_TRACKS[track].get(CORE, state.core.upgrades[track]);
  }
  function nextValue(track) {
    return UPGRADE_TRACKS[track].get(CORE, state.core.upgrades[track] + 1);
  }

  function updateUpgrades() {
    const rows = Object.entries(UPGRADE_TRACKS).map(([key, meta]) => {
      const lvl = state.core.upgrades[key];
      const atMax = meta.maxLevel != null && lvl >= meta.maxLevel;
      const cost = atMax ? null : upgradeCost(key, lvl);
      const can = !atMax && state.gold >= cost && !state.gameOver;
      const cur = currentValue(key);
      const next = atMax ? cur : nextValue(key);
      const btnLabel = atMax ? 'MAX' : `+${cost}<span class="arrow">→</span>`;
      const nextLabel = atMax ? '' : ` <span class="upgrade-next">→ ${fmt(key, next, lvl + 1)}</span>`;
      return `
        <div class="upgrade-row">
          <div class="upgrade-meta">
            <div class="upgrade-label">${meta.short} <span class="upgrade-level">L${lvl}</span></div>
            <div class="upgrade-value">${fmt(key, cur, lvl)}${nextLabel}</div>
          </div>
          <button class="ghost upgrade-btn" data-track="${key}" ${can ? '' : 'disabled'}>${btnLabel}</button>
        </div>
      `;
    }).join('');
    upgradesEl.innerHTML = rows;
    upgradesEl.querySelectorAll('.upgrade-btn').forEach(btn => {
      if (btn.disabled) return;
      btn.addEventListener('click', () => buyUpgrade(btn.dataset.track));
    });
  }

  function updateButtons() {
    btnStart.disabled = state.waveActive || state.gameOver;
    let label;
    if (state.gameOver)             label = 'Defeated';
    else if (state.waveActive)      label = `Wave ${state.wave}`;
    else if (state.autoWaveTimer>0) label = `Next in ${Math.ceil(state.autoWaveTimer)}s — Skip`;
    else if (state.wave === 0)      label = 'Start Wave';
    else                            label = `Start Wave ${state.wave + 1}`;
    btnStart.innerHTML = `${label} <span class="arrow">→</span>`;
  }

  // ----------------------------------------------------------------------
  // Banner
  // ----------------------------------------------------------------------
  let bannerTimer = null;
  let bannerHideTimer = null;
  function showBanner(text, sub = '') {
    bannerEl.innerHTML = `${text}${sub ? `<div class="sub">${sub}</div>` : ''}`;
    bannerEl.classList.remove('hidden');
    requestAnimationFrame(() => bannerEl.classList.add('visible'));
  }
  function flashBanner(text, sub, ms) {
    clearTimeout(bannerHideTimer);
    showBanner(text, sub || '');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      if (state.gameOver) return;
      bannerEl.classList.remove('visible');
      bannerHideTimer = setTimeout(() => {
        if (!bannerEl.classList.contains('visible')) bannerEl.classList.add('hidden');
      }, 700);
    }, ms);
  }

  // ----------------------------------------------------------------------
  // Controls
  // ----------------------------------------------------------------------
  const SPEEDS = [1, 2, 5, 10, 20];
  btnSpeed.addEventListener('click', () => {
    const i = SPEEDS.indexOf(state.speed);
    state.speed = SPEEDS[(i + 1) % SPEEDS.length];
    btnSpeed.textContent = `Speed ${state.speed}×`;
  });
  btnStart.addEventListener('click', startWave);
  btnNew.addEventListener('click', () => restart());

  document.addEventListener('keydown', (e) => {
    if (e.key === ' ') { e.preventDefault(); if (!state.waveActive) startWave(); }
    else if (e.key === '1') buyUpgrade('damage');
    else if (e.key === '2') buyUpgrade('range');
    else if (e.key === '3') buyUpgrade('fireRate');
    else if (e.key === '4') buyUpgrade('multi');
    else if (e.key === '5') buyUpgrade('armor');
  });

  function restart() {
    Object.assign(state, makeState());
    clearTimeout(bannerTimer);
    clearTimeout(bannerHideTimer);
    bannerEl.classList.remove('visible');
    bannerEl.classList.add('hidden');
    updateHUD();
    updateButtons();
  }

  // ----------------------------------------------------------------------
  // Boot
  // ----------------------------------------------------------------------
  updateHUD();
  updateButtons();
  requestAnimationFrame(now => { last = now; frame(now); });
})();
