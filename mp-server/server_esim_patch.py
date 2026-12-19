# -*- coding: utf-8 -*-
# Wire server-authoritative enemy sim into mp server.mjs behind SERVER_ENEMIES (Phase 1).
import io, sys
F = '/root/projects/crownville/survivors/mp-server/server.mjs'
def read(p):
    with io.open(p,'r',encoding='utf-8') as f: return f.read()
def write(p,s):
    with io.open(p,'w',encoding='utf-8',newline='') as f: f.write(s)
def must(c,m):
    if not c: print('FAIL: '+m); sys.exit(1)

s = read(F)
must('enemy-sim.mjs' not in s, 'already patched')

# 1) import
a = "import { goldSyncEnabled, getPlayer, adjustGold, getCommander, getHeroStats } from './crown-gold.mjs';"
must(a in s, 'crown-gold import anchor')
s = s.replace(a, a + "\nimport { initEnemySim, stepEnemySim, serializeEnemies, applyEnemyHit, clearEnemySim } from './enemy-sim.mjs';", 1)

# 2) flag
a = "const ECONOMY = process.env.ECONOMY === '1';"
must(a in s, 'ECONOMY flag anchor')
s = s.replace(a, a + "\nconst SERVER_ENEMIES = process.env.SERVER_ENEMIES === '1';", 1)

# 3) start broadcast + init
a = "  broadcast(room, { t: 'start', seed: room.seed, botFill, players: roster(room), pool: room.pool, mobs: room.mobs, maxPlayers: room.maxPlayers, participants: room.players.size, winners: room.winners });"
must(a in s, 'start broadcast anchor')
NEW = """  const srvEnemies = SERVER_ENEMIES && !!room.mobs;
  if (srvEnemies) { try { initEnemySim(room, Date.now()); } catch (e) { console.error('[esim] init', e.message); } }
  broadcast(room, { t: 'start', seed: room.seed, botFill, players: roster(room), pool: room.pool, mobs: room.mobs, maxPlayers: room.maxPlayers, participants: room.players.size, winners: room.winners, srvEnemies });"""
s = s.replace(a, NEW, 1)

# 4) ehit handler (after attack handler)
a = "    if (m.t === 'attack') { broadcast(room, { t: 'attack', pid: self.pid, yaw: m.yaw }, self.pid); return; }"
must(a in s, 'attack handler anchor')
s = s.replace(a, a + "\n    if (m.t === 'ehit') { if (room.esim) { try { const d = applyEnemyHit(room, Number(m.eid), Number(m.dmg), Date.now()); if (d) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp }); } catch (e) { /* */ } } return; }", 1)

# 5) enemy step + broadcast in states loop
a = """    const states = [...room.players.values()].filter((p) => p.inMatch).map((p) => ({ pid: p.pid, x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive }));
    broadcast(room, { t: 'states', players: states });"""
must(a in s, 'states loop anchor')
NEW = a + """
    if (room.esim) {
      try {
        const deaths = stepEnemySim(room, Date.now());
        for (const d of deaths) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp });
        broadcast(room, { t: 'enemies', e: serializeEnemies(room) });
      } catch (e) { console.error('[esim] step', e.message); }
    }"""
s = s.replace(a, NEW, 1)

# 6) clear on match end
a = "    room.status = 'ended';"
must(a in s, 'ended anchor')
s = s.replace(a, a + "\n    try { clearEnemySim(room); } catch (e) { /* */ }", 1)

write(F, s)
print('server.mjs wired: SERVER_ENEMIES enemy sim (init/step/broadcast/ehit/clear)')
