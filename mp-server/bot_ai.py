# -*- coding: utf-8 -*-
# Lifelike bot AI: hunt mobs, fight other bots + real players (PvP), flee when low HP / outside zone.
import io, sys
F = '/root/projects/crownville/survivors/mp-server/enemy-sim.mjs'
s = io.open(F, encoding='utf-8').read()

OLD = (
"    const d = Math.hypot(b.x, b.z) || 0.0001;\n"
"    const targetR = Math.max(2, zr * 0.55);\n"
"    const inZone = d < zr - 4;\n"
"    if (!inZone && d > 0.01) {\n"
"      const step = Math.min(b.speed * dt, d);\n"
"      b.x -= (b.x / d) * step; b.z -= (b.z / d) * step;\n"
"      b.yaw = Math.atan2(-b.x, -b.z) * 57.2958;\n"
"    } else {\n"
"      b.wanderAng += (Math.random() - 0.5) * 1.4 * dt;\n"
"      const sp = b.speed * 0.85;\n"
"      const nx = b.x + Math.cos(b.wanderAng) * sp * dt;\n"
"      const nz = b.z + Math.sin(b.wanderAng) * sp * dt;\n"
"      if (Math.hypot(nx, nz) > zr - 4) { b.wanderAng += Math.PI; } else { b.x = nx; b.z = nz; }\n"
"      b.yaw = b.wanderAng * 57.2958;\n"
"    }\n"
"    if (Math.hypot(b.x, b.z) > zr) b.hp -= ZONE_DPS * 2 * dt; // вне зоны — урон\n"
"    // прореживание до топ-3\n"
"    if (total > 3 && elapsedMs >= b.dieAt) b.hp = 0;\n"
"    if (b.hp <= 0) { b.alive = false; aliveBots--; total--; deaths.push(b.bid); }"
)

NEW = (
"    b.atkCd = Math.max(0, (b.atkCd || 0) - dt);\n"
"    const d = Math.hypot(b.x, b.z) || 0.0001;\n"
"    const outside = d > zr - 1;\n"
"    const lowHp = b.hp < b.maxHp * 0.3;\n"
"    const AGGRO = 26, ATK_R = 2.2;\n"
"    // ближайшая цель: моб / другой бот / реальный игрок\n"
"    let tx = 0, tz = 0, tbest = Infinity, tkind = '', tref = null;\n"
"    if (room.esim) for (const e of room.esim.enemies.values()) { if (!e.alive) continue; const q = (e.x - b.x) * (e.x - b.x) + (e.z - b.z) * (e.z - b.z); if (q < tbest) { tbest = q; tx = e.x; tz = e.z; tkind = 'mob'; tref = e; } }\n"
"    for (const o of bots) { if (o === b || !o.alive) continue; const q = (o.x - b.x) * (o.x - b.x) + (o.z - b.z) * (o.z - b.z); if (q < tbest) { tbest = q; tx = o.x; tz = o.z; tkind = 'bot'; tref = o; } }\n"
"    for (const p of room.players.values()) { if (!p.inMatch || !p.alive) continue; const q = (p.x - b.x) * (p.x - b.x) + (p.z - b.z) * (p.z - b.z); if (q < tbest) { tbest = q; tx = p.x; tz = p.z; tkind = 'player'; tref = p; } }\n"
"    const tdist = Math.sqrt(tbest);\n"
"    let mvx = 0, mvz = 0;\n"
"    if (outside) { mvx = -b.x; mvz = -b.z; } // назад в зону\n"
"    else if (lowHp && tref && tkind !== 'mob' && tdist < 11) { mvx = b.x - tx; mvz = b.z - tz; } // убегаем при низком HP\n"
"    else if (tref && tdist <= AGGRO) {\n"
"      if (tdist <= ATK_R) {\n"
"        if (b.atkCd <= 0) {\n"
"          b.atkCd = 0.7 + Math.random() * 0.4;\n"
"          if (tkind === 'mob') { tref.hp -= 55; if (tref.hp <= 0) { tref.alive = false; tref.diedAt = nowMs; } }\n"
"          else if (tkind === 'bot') { tref.hp -= 22; }\n"
"          else { tref.hp = Math.max(0, (tref.hp || 0) - 16); tref.invulnUntil = nowMs + 400; tref.lastHitBy = -2; }\n"
"        }\n"
"      } else { mvx = tx - b.x; mvz = tz - b.z; }\n"
"    } else { b.wanderAng += (Math.random() - 0.5) * 1.4 * dt; mvx = Math.cos(b.wanderAng); mvz = Math.sin(b.wanderAng); }\n"
"    const ml = Math.hypot(mvx, mvz);\n"
"    if (ml > 0.01) {\n"
"      const sp = b.speed * (lowHp ? 1.15 : 1) * dt;\n"
"      const nx = b.x + (mvx / ml) * sp, nz = b.z + (mvz / ml) * sp;\n"
"      if (!outside && Math.hypot(nx, nz) > zr - 1) { b.wanderAng = (b.wanderAng || 0) + Math.PI; } else { b.x = nx; b.z = nz; }\n"
"      b.yaw = Math.atan2(mvx, mvz) * 57.2958;\n"
"    }\n"
"    if (outside) b.hp -= ZONE_DPS * 2 * dt; // урон зоны\n"
"    if (total > 3 && elapsedMs >= b.dieAt) b.hp = 0; // бэкстоп прореживания до топ-3\n"
"    if (b.hp <= 0) { b.alive = false; aliveBots--; total--; deaths.push(b.bid); }"
)

if s.count(OLD) != 1:
    print('anchor count', s.count(OLD)); sys.exit(1)
s = s.replace(OLD, NEW, 1)
io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('bot AI (hunt/pvp/flee) OK')
