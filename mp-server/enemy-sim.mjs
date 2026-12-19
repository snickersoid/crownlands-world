// Server-authoritative simulation for Crownville Survivors (shared world mobs).
// ONE shared set of mobs across the whole map, identical for every player, broadcast to all.
// Any player can damage any mob; mobs chase/attack the nearest player. Clients render only the
// mobs near their own camera (culling) so 50 shared mobs don't overheat phones.

const TYPE_DEFS = {
  regular: { speed: 2.4, hp: 30, damage: 10, xp: 1 },
  scout:   { speed: 3.8, hp: 14, damage: 7,  xp: 1 },
  brute:   { speed: 1.5, hp: 110, damage: 22, xp: 4 },
};
const TYPE_CODE = { regular: 0, scout: 1, brute: 2 };
const MAX_ALIVE = 50;              // ОБЩАЯ популяция мобов на всю карту (одна для всех игроков)
const SPAWN_INTERVAL = 0.12;       // темп добора популяции до MAX_ALIVE
const ZONE_START = 100, ZONE_END = 14, ZONE_DUR = 540; // mode-1 zone (game.ts:121)
const ZONE_DPS = 7;                // урон вне зоны (игнорит инвулн)
const DEATH_LINGER_MS = 700;       // мёртвый моб ещё виден клиенту для FX
const CONTACT_R = 1.6;             // радиус контакта моба с игроком (HIT_R)
const HIT_INVULN_MS = 800;         // инвулн игрока после удара моба (0.8с)
const CRIT_MUL = 2.2;
const AGGRO_R = 60;                // моб гонится за игроком в этом радиусе, иначе бродит (мобы распределены по карте)

function zoneRadius(elapsed) {
  const t = Math.min(1, elapsed / ZONE_DUR);
  return ZONE_START - (ZONE_START - ZONE_END) * t;
}
function pickType(minutes, r) {
  const roll = r();
  if (minutes >= 1.75) return roll < 0.55 ? 'regular' : roll < 0.85 ? 'scout' : 'brute';
  if (minutes >= 0.75) return roll < 0.65 ? 'regular' : 'scout';
  return 'regular';
}
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return Math.abs(d); }
function clamp(v, lo, hi) { v = Number(v); if (!Number.isFinite(v)) return lo; return v < lo ? lo : v > hi ? hi : v; }

export function initEnemySim(room, nowMs) {
  room.esim = { enemies: new Map(), nextEid: 1, spawnAcc: 0, startMs: nowMs, lastMs: nowMs };
  for (const p of room.players.values()) {
    if (!p.inMatch) continue;
    p.kills = 0; p.atkAcc = 0; p.invulnUntil = 0; p.combat = null; p.combatInit = false;
  }
}

export function setPlayerCombat(room, p, s) {
  if (!p) return;
  const maxHp = clamp(s.maxHp, 50, 5000);
  p.combat = {
    damage: clamp(s.damage, 0, 2000),
    interval: clamp(s.interval, 0.1, 5),
    range: clamp(s.range, 0.5, 20),
    coneHalf: clamp(s.coneHalf, 0.1, Math.PI),
    crit: clamp(s.crit, 0, 1),
    maxHp,
    atk: s.atk !== false,
  };
  p.maxHp = maxHp;
  if (!p.combatInit) { p.hp = maxHp; p.combatInit = true; }
}

/** Продвинуть симуляцию. Возвращает { eDeaths:[{eid,x,z,xp,by}], pDeaths:[pid] }. */
export function stepEnemySim(room, nowMs) {
  const s = room.esim;
  if (!s) return { eDeaths: [], pDeaths: [] };
  const dt = Math.min(0.1, Math.max(0, (nowMs - s.lastMs) / 1000));
  s.lastMs = nowMs;
  const elapsed = (nowMs - s.startMs) / 1000;
  const minutes = elapsed / 60;
  const zr = zoneRadius(elapsed);

  const players = [];
  for (const p of room.players.values()) if (p.inMatch && p.alive) players.push(p);
  const eDeaths = [];
  const pDeaths = [];

  // ── убрать давно мёртвых ──
  for (const [eid, e] of s.enemies) {
    if (!e.alive && nowMs - e.diedAt > DEATH_LINGER_MS) s.enemies.delete(eid);
  }
  if (!players.length) return { eDeaths, pDeaths };

  // ── поддержание ОБЩЕЙ популяции мобов по всей карте (равномерно в диске зоны, НЕ вокруг игроков) ──
  let aliveCount = 0;
  for (const e of s.enemies.values()) if (e.alive) aliveCount++;
  s.spawnAcc += dt;
  while (s.spawnAcc >= SPAWN_INTERVAL && aliveCount < MAX_ALIVE) {
    s.spawnAcc -= SPAWN_INTERVAL;
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * Math.max(6, zr - 2); // равномерно по диску карты
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const type = pickType(minutes, Math.random);
    const def = TYPE_DEFS[type];
    const elite = Math.random() < 0.06;
    const sizeVar = 0.92 + Math.random() * 0.2;
    const hpMul = (1 + minutes * 0.18) * (0.7 + sizeVar * 0.4) * (elite ? 3 : 1);
    const speedMul = (1 + Math.min(0.5, minutes * 0.08)) / (0.85 + sizeVar * 0.2) / (elite ? 1.3 : 1);
    const eid = s.nextEid++;
    const hp = def.hp * hpMul;
    s.enemies.set(eid, {
      eid, type, x, z, hp, maxHp: hp, speed: def.speed * speedMul, damage: def.damage, xp: def.xp,
      elite: elite ? 1 : 0, sizeVar: Math.round(sizeVar * 100) / 100, tint: (Math.random() * 8) | 0,
      alive: true, born: nowMs, diedAt: 0, wanderAng: Math.random() * Math.PI * 2,
    });
    aliveCount++;
  }
  if (s.spawnAcc > SPAWN_INTERVAL) s.spawnAcc = SPAWN_INTERVAL;

  // ── движение: если игрок в радиусе агро — к ближайшему; иначе лёгкое блуждание (мобы держатся по карте) ──
  for (const e of s.enemies.values()) {
    if (!e.alive) continue;
    let tx = e.x, tz = e.z, best = Infinity;
    for (const p of players) {
      const dd = (p.x - e.x) * (p.x - e.x) + (p.z - e.z) * (p.z - e.z);
      if (dd < best) { best = dd; tx = p.x; tz = p.z; }
    }
    const dist = Math.sqrt(best);
    if (dist > 0.01) {
      const step = Math.min(e.speed * dt, dist);
      e.x += ((tx - e.x) / dist) * step;
      e.z += ((tz - e.z) / dist) * step;
    }
    const d = Math.hypot(e.x, e.z);
    if (d > zr) { const k = zr / d; e.x *= k; e.z *= k; }
  }

  // ── авто-атаки игроков (сервер владеет уроном/киллами; любой игрок бьёт общих мобов) ──
  for (const p of players) {
    const c = p.combat;
    if (!c) continue;
    if (c.atk === false) { p.atkAcc = 0; continue; } // игрок выключил атаку
    p.atkAcc = (p.atkAcc || 0) + dt;
    if (p.atkAcc < c.interval) continue;
    p.atkAcc -= c.interval;
    const r2 = c.range * c.range;
    let nearest = null, nb = r2;
    for (const e of s.enemies.values()) {
      if (!e.alive) continue;
      const dd = (e.x - p.x) * (e.x - p.x) + (e.z - p.z) * (e.z - p.z);
      if (dd <= nb) { nb = dd; nearest = e; }
    }
    if (room.bots) for (const bt of room.bots) {
      if (!bt.alive) continue;
      const dd = (bt.x - p.x) * (bt.x - p.x) + (bt.z - p.z) * (bt.z - p.z);
      if (dd <= nb) { nb = dd; nearest = bt; }
    }
    for (const p2 of players) {
      if (p2 === p) continue;
      const dd = (p2.x - p.x) * (p2.x - p.x) + (p2.z - p.z) * (p2.z - p.z);
      if (dd <= nb) { nb = dd; nearest = p2; }
    }
    if (!nearest) { p.atkAcc = 0; continue; }
    const aim = Math.atan2(nearest.z - p.z, nearest.x - p.x);
    for (const e of s.enemies.values()) {
      if (!e.alive) continue;
      const dx = e.x - p.x, dz = e.z - p.z;
      if (dx * dx + dz * dz > r2) continue;
      if (angDiff(Math.atan2(dz, dx), aim) > c.coneHalf) continue;
      let dmg = c.damage;
      if (c.crit > 0 && Math.random() < c.crit) dmg *= CRIT_MUL;
      e.hp -= dmg;
      if (e.hp <= 0) {
        e.alive = false; e.diedAt = nowMs;
        p.kills = (p.kills || 0) + 1;
        eDeaths.push({ eid: e.eid, x: Math.round(e.x * 100) / 100, z: Math.round(e.z * 100) / 100, xp: e.xp, by: p.pid });
      }
    }
    if (room.bots) for (const bt of room.bots) {
      if (!bt.alive) continue;
      const dx = bt.x - p.x, dz = bt.z - p.z;
      if (dx * dx + dz * dz > r2) continue;
      if (angDiff(Math.atan2(dz, dx), aim) > c.coneHalf) continue;
      let dmg = c.damage;
      if (c.crit > 0 && Math.random() < c.crit) dmg *= CRIT_MUL;
      bt.hp -= dmg;
      if (bt.hp <= 0 && !bt.dead) { bt.dead = true; bt.killerName = p.name || 'Игрок'; p.kills = (p.kills || 0) + 1; }
    }
    for (const p2 of players) {
      if (p2 === p) continue;
      const dx = p2.x - p.x, dz = p2.z - p.z;
      if (dx * dx + dz * dz > r2) continue;
      if (angDiff(Math.atan2(dz, dx), aim) > c.coneHalf) continue;
      if (nowMs < (p2.invulnUntil || 0)) continue;
      let dmg = c.damage;
      if (c.crit > 0 && Math.random() < c.crit) dmg *= CRIT_MUL;
      const was = p2.hp || 0;
      p2.hp = Math.max(0, was - dmg);
      p2.invulnUntil = nowMs + HIT_INVULN_MS;
      p2.lastHitBy = p.pid;
      if (was > 0 && p2.hp <= 0) p.kills = (p.kills || 0) + 1;
    }
  }

  // ── контактный урон мобов по игрокам (общие мобы бьют всех игроков) ──
  const inGrace = (nowMs - s.startMs) < 5000;
  for (const e of s.enemies.values()) {
    if (!e.alive) continue;
    let tgt = null, best = Infinity;
    for (const p of players) {
      if (!p.alive) continue;
      const dd = (p.x - e.x) * (p.x - e.x) + (p.z - e.z) * (p.z - e.z);
      if (dd < best) { best = dd; tgt = p; }
    }
    if (!inGrace && tgt && best <= CONTACT_R * CONTACT_R && nowMs >= (tgt.invulnUntil || 0)) {
      tgt.hp = Math.max(0, (tgt.hp || 0) - e.damage);
      tgt.invulnUntil = nowMs + HIT_INVULN_MS;
      tgt.lastHitBy = -1;
    }
  }

  // ── урон зоны + смерти игроков ──
  for (const p of players) {
    const d = Math.hypot(p.x, p.z);
    if (!inGrace && d > zr) p.hp = Math.max(0, (p.hp || 0) - ZONE_DPS * dt);
    if (p.hp <= 0 && p.alive) { p.alive = false; pDeaths.push(p.pid); }
  }

  return { eDeaths, pDeaths };
}

/** Компактная сериализация: [eid, x, z, typeCode, alive, elite, born, tint, size]. */
export function serializeEnemies(room) {
  const s = room.esim;
  if (!s) return null;
  const arr = [];
  for (const e of s.enemies.values()) {
    arr.push([e.eid, Math.round(e.x * 100) / 100, Math.round(e.z * 100) / 100,
      TYPE_CODE[e.type], e.alive ? 1 : 0, e.elite, e.born, e.tint, e.sizeVar]);
  }
  return arr;
}

export function applyEnemyHit(room, eid, dmg, nowMs) {
  const s = room.esim;
  if (!s) return null;
  const e = s.enemies.get(eid);
  if (!e || !e.alive) return null;
  e.hp -= Math.max(0, Number(dmg) || 0);
  if (e.hp <= 0) {
    e.alive = false; e.diedAt = nowMs;
    return { eid: e.eid, x: Math.round(e.x * 100) / 100, z: Math.round(e.z * 100) / 100, xp: e.xp };
  }
  return null;
}

export function clearEnemySim(room) { if (room) room.esim = null; }

// ===================== BATTLE-ROYALE BOTS (server-authoritative) =====================
const BOT_NAMES = ['Ragnar', 'Bjorn', 'Astrid', 'Ivar', 'Freya', 'Thorin', 'Helga', 'Knut', 'Sigurd', 'Lagertha', 'Erik', 'Gunnar'];

export function initBots(room, count, nowMs) {
  const bots = [];
  const n = Math.max(0, Math.min(24, count | 0));
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * (ZONE_START * 0.82);
    bots.push({
      bid: i + 1,
      x: Math.cos(ang) * rad, z: Math.sin(ang) * rad, yaw: 0,
      hp: 300, maxHp: 300,
      hero: (Math.random() * 4) | 0,          // 0 knight,1 paladin,2 archer,3 mage
      name: BOT_NAMES[i % BOT_NAMES.length],
      alive: true,
      speed: 3.4 + Math.random() * 1.6,
      wanderAng: Math.random() * Math.PI * 2,
      // разнесённое во времени выбывание -> поле редеет к топ-3 (как реальная королевская битва)
      dieAt: 35000 + Math.random() * (ZONE_DUR * 1000 - 35000),
    });
  }
  room.bots = bots;
  room.botsLastMs = nowMs;
}

/** Advance bots. Returns array of bids that died this step. `totalAliveExclThis` = alive real players. */
export function stepBots(room, nowMs, aliveRealCount) {
  const bots = room.bots;
  if (!bots) return [];
  const dt = Math.min(0.1, Math.max(0, (nowMs - (room.botsLastMs || nowMs)) / 1000));
  room.botsLastMs = nowMs;
  const elapsedMs = nowMs - (room.esim ? room.esim.startMs : nowMs);
  const zr = zoneRadius(elapsedMs / 1000);
  const deaths = [];
  let aliveBots = 0; for (const b of bots) if (b.alive) aliveBots++;
  let total = aliveRealCount + aliveBots;
  for (const b of bots) {
    if (!b.alive) continue;
    if (b.hp <= 0) { b.alive = false; aliveBots--; total--; deaths.push({ bid: b.bid, x: Math.round(b.x * 100) / 100, z: Math.round(b.z * 100) / 100, name: b.name, by: b.killerName || 'Зона' }); continue; }
    b.atkCd = Math.max(0, (b.atkCd || 0) - dt);
    const d = Math.hypot(b.x, b.z) || 0.0001;
    const outside = d > zr - 1;
    const lowHp = b.hp < b.maxHp * 0.3;
    const AGGRO = 26, ATK_R = 2.2;
    // ближайшая цель: моб / другой бот / реальный игрок
    let tx = 0, tz = 0, tbest = Infinity, tkind = '', tref = null;
    if (room.esim) for (const e of room.esim.enemies.values()) { if (!e.alive) continue; const q = (e.x - b.x) * (e.x - b.x) + (e.z - b.z) * (e.z - b.z); if (q < tbest) { tbest = q; tx = e.x; tz = e.z; tkind = 'mob'; tref = e; } }
    for (const o of bots) { if (o === b || !o.alive) continue; const q = (o.x - b.x) * (o.x - b.x) + (o.z - b.z) * (o.z - b.z); if (q < tbest) { tbest = q; tx = o.x; tz = o.z; tkind = 'bot'; tref = o; } }
    for (const p of room.players.values()) { if (!p.inMatch || !p.alive) continue; const q = (p.x - b.x) * (p.x - b.x) + (p.z - b.z) * (p.z - b.z); if (q < tbest) { tbest = q; tx = p.x; tz = p.z; tkind = 'player'; tref = p; } }
    const tdist = Math.sqrt(tbest);
    let mvx = 0, mvz = 0;
    if (outside) { mvx = -b.x; mvz = -b.z; } // назад в зону
    else if (lowHp && tref && tkind !== 'mob' && tdist < 11) { mvx = b.x - tx; mvz = b.z - tz; } // убегаем при низком HP
    else if (tref && tdist <= AGGRO) {
      if (tdist <= ATK_R) {
        if (b.atkCd <= 0) {
          b.atkCd = 0.7 + Math.random() * 0.4;
          if (tkind === 'mob') { tref.hp -= 55; if (tref.hp <= 0) { tref.alive = false; tref.diedAt = nowMs; } }
          else if (tkind === 'bot') { tref.hp -= 22; if (tref.hp <= 0) tref.killerName = b.name; }
          else { tref.hp = Math.max(0, (tref.hp || 0) - 16); tref.invulnUntil = nowMs + 400; tref.lastHitBy = -2; }
        }
      } else { mvx = tx - b.x; mvz = tz - b.z; }
    } else { b.wanderAng += (Math.random() - 0.5) * 1.4 * dt; mvx = Math.cos(b.wanderAng); mvz = Math.sin(b.wanderAng); }
    const ml = Math.hypot(mvx, mvz);
    if (ml > 0.01) {
      const sp = b.speed * (lowHp ? 1.15 : 1) * dt;
      const nx = b.x + (mvx / ml) * sp, nz = b.z + (mvz / ml) * sp;
      if (!outside && Math.hypot(nx, nz) > zr - 1) { b.wanderAng = (b.wanderAng || 0) + Math.PI; } else { b.x = nx; b.z = nz; }
      b.yaw = Math.atan2(mvx, mvz) * 57.2958;
    }
    if (outside) b.hp -= ZONE_DPS * 2 * dt; // урон зоны
    if (total > 3 && elapsedMs >= b.dieAt) b.hp = 0; // бэкстоп прореживания до топ-3
    if (b.hp <= 0) { b.alive = false; aliveBots--; total--; deaths.push({ bid: b.bid, x: Math.round(b.x * 100) / 100, z: Math.round(b.z * 100) / 100, name: b.name, by: b.killerName || 'Зона' }); }
  }
  return deaths;
}

export function serializeBots(room) {
  const bots = room.bots;
  if (!bots) return [];
  return bots.map((b) => [b.bid, Math.round(b.x * 100) / 100, Math.round(b.z * 100) / 100, Math.round(b.yaw), Math.round(b.hp), b.alive ? 1 : 0, b.hero, b.name]);
}

export function aliveBots(room) {
  const bots = room.bots;
  if (!bots) return 0;
  let n = 0; for (const b of bots) if (b.alive) n++;
  return n;
}

export function clearBots(room) { if (room) { room.bots = null; } }
