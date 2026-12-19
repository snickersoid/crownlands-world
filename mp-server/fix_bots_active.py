# -*- coding: utf-8 -*-
# Bots: active roaming + attackable by players (kills count toward the battle-royale).
import io, sys
F = '/root/projects/crownville/survivors/mp-server/enemy-sim.mjs'
s = io.open(F, encoding='utf-8').read()
def rep(old, new, tag):
    global s
    if s.count(old) != 1: print('FAIL', tag, s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

# 1) active roaming
rep(
"    if (d > targetR) {\n"
"      const step = Math.min(b.speed * dt, d - targetR);\n"
"      b.x -= (b.x / d) * step; b.z -= (b.z / d) * step;\n"
"      b.yaw = Math.atan2(-b.x, -b.z) * 57.2958;\n"
"    } else {\n"
"      b.wanderAng += (Math.random() - 0.5) * 0.6 * dt;\n"
"      b.x += Math.cos(b.wanderAng) * b.speed * 0.3 * dt;\n"
"      b.z += Math.sin(b.wanderAng) * b.speed * 0.3 * dt;\n"
"      b.yaw = b.wanderAng * 57.2958;\n"
"    }",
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
"    }",
'active roaming')

# 2) attackable bots: include bots in nearest + hit loop
rep(
"    let nearest = null, nb = c.range * c.range;\n"
"    for (const e of s.enemies.values()) {\n"
"      if (!e.alive) continue;\n"
"      const dd = (e.x - p.x) * (e.x - p.x) + (e.z - p.z) * (e.z - p.z);\n"
"      if (dd <= nb) { nb = dd; nearest = e; }\n"
"    }\n"
"    if (!nearest) { p.atkAcc = 0; continue; }\n"
"    const aim = Math.atan2(nearest.z - p.z, nearest.x - p.x);\n"
"    const r2 = c.range * c.range;",
"    const r2 = c.range * c.range;\n"
"    let nearest = null, nb = r2;\n"
"    for (const e of s.enemies.values()) {\n"
"      if (!e.alive) continue;\n"
"      const dd = (e.x - p.x) * (e.x - p.x) + (e.z - p.z) * (e.z - p.z);\n"
"      if (dd <= nb) { nb = dd; nearest = e; }\n"
"    }\n"
"    if (room.bots) for (const bt of room.bots) {\n"
"      if (!bt.alive) continue;\n"
"      const dd = (bt.x - p.x) * (bt.x - p.x) + (bt.z - p.z) * (bt.z - p.z);\n"
"      if (dd <= nb) { nb = dd; nearest = bt; }\n"
"    }\n"
"    if (!nearest) { p.atkAcc = 0; continue; }\n"
"    const aim = Math.atan2(nearest.z - p.z, nearest.x - p.x);",
'attackable bots nearest')

# add bot-hit loop after the mob-hit loop (anchor on end of mob hit loop)
rep(
"        eDeaths.push({ eid: e.eid, x: Math.round(e.x * 100) / 100, z: Math.round(e.z * 100) / 100, xp: e.xp, by: p.pid });\n"
"      }\n"
"    }\n"
"  }",
"        eDeaths.push({ eid: e.eid, x: Math.round(e.x * 100) / 100, z: Math.round(e.z * 100) / 100, xp: e.xp, by: p.pid });\n"
"      }\n"
"    }\n"
"    if (room.bots) for (const bt of room.bots) {\n"
"      if (!bt.alive) continue;\n"
"      const dx = bt.x - p.x, dz = bt.z - p.z;\n"
"      if (dx * dx + dz * dz > r2) continue;\n"
"      if (angDiff(Math.atan2(dz, dx), aim) > c.coneHalf) continue;\n"
"      let dmg = c.damage;\n"
"      if (c.crit > 0 && Math.random() < c.crit) dmg *= CRIT_MUL;\n"
"      bt.hp -= dmg;\n"
"      if (bt.hp <= 0 && bt.alive) { bt.alive = false; p.kills = (p.kills || 0) + 1; }\n"
"    }\n"
"  }",
'attackable bots hit')

io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('bots active + attackable OK')
