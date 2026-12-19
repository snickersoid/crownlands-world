# -*- coding: utf-8 -*-
# Server-side match recording for replay: capture player+mob snapshots ~10Hz, store last N matches,
# expose GET /replay/<id>, send replayId in the 'end' message.
import io, sys
F = '/root/projects/crownville/survivors/mp-server/server.mjs'
s = io.open(F, encoding='utf-8').read()
def rep(old, new, tag):
    global s
    if s.count(old) != 1:
        print('FAIL', tag, 'count=', s.count(old)); sys.exit(1)
    s = s.replace(old, new, 1)

if 'const replays = new Map()' in s:
    print('already replay-patched'); sys.exit(0)

# D) module state: replays store
rep("const server = http.createServer(async (req, res) => {",
    "const replays = new Map(); // id -> { id, roster, results, frames, at }\nconst REPLAY_KEEP = 8;\n\nconst server = http.createServer(async (req, res) => {",
    'replays map')

# E) HTTP route /replay/<id>
rep("  if (req.url && req.url.startsWith('/balance/')) {",
    "  if (req.url && req.url.startsWith('/replay/')) {\n"
    "    const id = decodeURIComponent(req.url.slice('/replay/'.length));\n"
    "    const r = replays.get(id);\n"
    "    if (!r) { res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'not_found' })); return; }\n"
    "    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(r)); return;\n"
    "  }\n"
    "  if (req.url && req.url.startsWith('/balance/')) {",
    'replay route')

# A) init room.replay on match start (srvEnemies)
rep("  room.srvCombat = srvEnemies;\n  if (srvEnemies) { try { initEnemySim(room, Date.now()); } catch (e) { console.error('[esim] init', e.message); } }",
    "  room.srvCombat = srvEnemies;\n  if (srvEnemies) { try { initEnemySim(room, Date.now()); } catch (e) { console.error('[esim] init', e.message); } }\n"
    "  if (srvEnemies) { room.replay = { id: room.code + ':' + Date.now(), startMs: Date.now(), acc: 999, frames: [], roster: roster(room) }; }",
    'replay init')

# B) record frame in states loop
rep("    const states = [...room.players.values()].filter((p) => p.inMatch).map((p) => ({ pid: p.pid, x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive, kills: p.kills || 0 }));\n    broadcast(room, { t: 'states', players: states });",
    "    const states = [...room.players.values()].filter((p) => p.inMatch).map((p) => ({ pid: p.pid, x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp, anim: p.anim, alive: p.alive, kills: p.kills || 0 }));\n"
    "    broadcast(room, { t: 'states', players: states });\n"
    "    if (room.replay) {\n"
    "      room.replay.acc += NET_TICK_MS;\n"
    "      if (room.replay.acc >= 100 && room.replay.frames.length < 4200) {\n"
    "        room.replay.acc = 0;\n"
    "        room.replay.frames.push({\n"
    "          t: Date.now() - room.replay.startMs,\n"
    "          p: states.map((st) => [st.pid, Math.round(st.x * 100) / 100, Math.round(st.z * 100) / 100, Math.round(st.yaw * 100) / 100, Math.round(st.hp), st.alive ? 1 : 0]),\n"
    "          e: serializeEnemies(room) || [],\n"
    "        });\n"
    "      }\n"
    "    }",
    'replay record')

# C) finalize + send replayId in end
rep("    for (const p of room.players.values()) send(p.ws, { t: 'end', results, coins: getBal(p.id) });",
    "    let replayId = null;\n"
    "    if (room.replay && room.replay.frames.length > 5) {\n"
    "      replayId = room.replay.id;\n"
    "      replays.set(replayId, { id: replayId, roster: room.replay.roster, results, frames: room.replay.frames, at: Date.now() });\n"
    "      while (replays.size > REPLAY_KEEP) { const k = replays.keys().next().value; replays.delete(k); }\n"
    "    }\n"
    "    room.replay = null;\n"
    "    for (const p of room.players.values()) send(p.ws, { t: 'end', results, coins: getBal(p.id), replayId });",
    'replay finalize')

io.open(F, 'w', encoding='utf-8', newline='').write(s)
print('server replay recording wired OK')
