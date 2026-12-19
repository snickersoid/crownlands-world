# -*- coding: utf-8 -*-
# Phase 2: server owns combat (auto-attacks/kills), player HP (contact+zone), player death.
import io, sys
F = '/root/projects/crownville/survivors/mp-server/server.mjs'
def read(p):
    with io.open(p,'r',encoding='utf-8') as f: return f.read()
def write(p,s):
    with io.open(p,'w',encoding='utf-8',newline='') as f: f.write(s)
def rep(s, old, new, tag):
    if old not in s:
        print('MISS: '+tag); sys.exit(1)
    if s.count(old) != 1:
        print('AMBIG('+str(s.count(old))+'): '+tag); sys.exit(1)
    return s.replace(old, new, 1)

s = read(F)
if 'setPlayerCombat' in s:
    print('already phase-2 patched'); sys.exit(0)

# 1) import setPlayerCombat
s = rep(s,
  "import { initEnemySim, stepEnemySim, serializeEnemies, applyEnemyHit, clearEnemySim } from './enemy-sim.mjs';",
  "import { initEnemySim, stepEnemySim, serializeEnemies, applyEnemyHit, clearEnemySim, setPlayerCombat } from './enemy-sim.mjs';",
  'import')

# 2) room.srvCombat on start
s = rep(s,
  "  if (srvEnemies) { try { initEnemySim(room, Date.now()); } catch (e) { console.error('[esim] init', e.message); } }",
  "  room.srvCombat = srvEnemies;\n  if (srvEnemies) { try { initEnemySim(room, Date.now()); } catch (e) { console.error('[esim] init', e.message); } }",
  'srvCombat init')

# 3) ehit: bail under srvCombat; add cstats handler after
s = rep(s,
  "    if (m.t === 'ehit') { if (room.esim) { try { const d = applyEnemyHit(room, Number(m.eid), Number(m.dmg), Date.now()); if (d) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp }); } catch (e) { /* */ } } return; }",
  "    if (m.t === 'ehit') { if (!room.srvCombat && room.esim) { try { const d = applyEnemyHit(room, Number(m.eid), Number(m.dmg), Date.now()); if (d) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp }); } catch (e) { /* */ } } return; }\n    if (m.t === 'cstats') { if (room.srvCombat && room.esim) { try { setPlayerCombat(room, self, m); } catch (e) { /* */ } } return; }",
  'ehit+cstats')

# 4) state: server owns hp/alive under srvCombat
s = rep(s,
  "    if (m.t === 'state') { self.x = m.x; self.z = m.z; self.yaw = m.yaw; self.hp = m.hp; self.maxHp = m.maxHp || self.maxHp; self.anim = m.anim || ''; if (m.alive === false) self.alive = false; return; }",
  "    if (m.t === 'state') { self.x = m.x; self.z = m.z; self.yaw = m.yaw; self.anim = m.anim || ''; if (!room.srvCombat) { self.hp = m.hp; self.maxHp = m.maxHp || self.maxHp; if (m.alive === false) self.alive = false; } return; }",
  'state')

# 5) damage (PvP): apply to server hp under srvCombat
s = rep(s,
  "    if (m.t === 'damage') { const tgt = room.players.get(m.target); if (tgt) { tgt.lastHitBy = self.pid; tgt.lastHitAt = Date.now(); send(tgt.ws, { t: 'damage', from: self.pid, dmg: m.dmg }); } return; }",
  "    if (m.t === 'damage') { const tgt = room.players.get(m.target); if (tgt) { tgt.lastHitBy = self.pid; tgt.lastHitAt = Date.now(); if (room.srvCombat) tgt.hp = Math.max(0, (tgt.hp || 0) - (Number(m.dmg) || 0)); send(tgt.ws, { t: 'damage', from: self.pid, dmg: m.dmg }); } return; }",
  'damage')

# 6) dead: server declares under srvCombat
s = rep(s,
  "    if (m.t === 'dead') { self.alive = false; self.place = aliveReal(room) + 1; broadcast(room, { t: 'player_dead', pid: self.pid }); endIfDone(room); return; }",
  "    if (m.t === 'dead') { if (room.srvCombat) return; self.alive = false; self.place = aliveReal(room) + 1; broadcast(room, { t: 'player_dead', pid: self.pid }); endIfDone(room); return; }",
  'dead')

# 7) result: kills from server under srvCombat
s = rep(s,
  "      const kills = Math.max(0, Math.min(30, Number(m.kills) || 0));",
  "      const kills = Math.max(0, Math.min(30, room.srvCombat ? (self.kills || 0) : (Number(m.kills) || 0)));",
  'result kills')

# 8) states loop: run sim first, handle player deaths, add kills to states
OLD = """    const states = [...room.players.values()].filter((p) => p.inMatch).map((p) => ({ pid: p.pid, x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive }));
    broadcast(room, { t: 'states', players: states });
    if (room.esim) {
      try {
        const deaths = stepEnemySim(room, Date.now());
        for (const d of deaths) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp });
        broadcast(room, { t: 'enemies', e: serializeEnemies(room) });
      } catch (e) { console.error('[esim] step', e.message); }
    }"""
NEW = """    if (room.esim) {
      try {
        const { eDeaths, pDeaths } = stepEnemySim(room, Date.now());
        for (const d of eDeaths) broadcast(room, { t: 'edead', eid: d.eid, x: d.x, z: d.z, xp: d.xp, by: d.by });
        for (const pid of pDeaths) { const pp = room.players.get(pid); if (pp) pp.place = aliveReal(room) + 1; broadcast(room, { t: 'player_dead', pid }); }
        broadcast(room, { t: 'enemies', e: serializeEnemies(room) });
        if (pDeaths.length) endIfDone(room);
      } catch (e) { console.error('[esim] step', e.message); }
    }
    const states = [...room.players.values()].filter((p) => p.inMatch).map((p) => ({ pid: p.pid, x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive, kills: p.kills || 0 }));
    broadcast(room, { t: 'states', players: states });"""
s = rep(s, OLD, NEW, 'states loop')

write(F, s)
print('server.mjs Phase-2 wired OK')
