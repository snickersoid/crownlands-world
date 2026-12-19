import { WebSocket } from 'ws';
// Два игрока в одной комнате: проверяем, что серверные враги ИДЕНТИЧНЫ у обоих, а киллы раздельные.
const U = 'ws://127.0.0.1:3080/';
function mk(id, name) {
  const p = { id, name, ws: new WebSocket(U), self: 0, enemies: new Map(), kills: 0, hp: null, x: 0, z: 0 };
  return p;
}
const A = mk('<ADMIN_TG_ID>', 'A'); A.x = 0;  A.z = 0;
const B = mk('<ADMIN_TG_ID>', 'B'); B.x = 24; B.z = 0;
let code = null;
function wire(p, onJoined) {
  p.ws.on('message', (d) => {
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m.t === 'roomcreated') { code = m.code; p.ws.send(JSON.stringify({ t: 'join', id: p.id, name: p.name, hero: 'knight', room: code })); }
    if (m.t === 'joined') { p.self = m.self; onJoined && onJoined(); }
    if (m.t === 'start') {
      p.ws.send(JSON.stringify({ t: 'cstats', damage: 60, interval: 0.4, range: 9, coneHalf: 3.14, crit: 0.1, maxHp: 300 }));
      setInterval(() => p.ws.send(JSON.stringify({ t: 'state', x: p.x, z: p.z, yaw: 0, anim: '' })), 100);
    }
    if (m.t === 'enemies') { p.enemies = new Map((m.e || []).map((r) => [r[0], r])); }
    if (m.t === 'states') { const me = (m.players || []).find((q) => q.pid === p.self); if (me) { p.kills = me.kills || 0; p.hp = me.hp; } }
  });
  p.ws.on('error', (e) => console.log(p.name, 'WS err', e.message));
}
wire(A, () => { /* A joined first via create */ });
wire(B);
A.ws.on('open', () => A.ws.send(JSON.stringify({ t: 'createroom', id: A.id, name: A.name, hero: 'knight', mobs: true, maxPlayers: 2, entry: 0, winners: 1 })));
// B ждёт код, потом присоединяется; когда оба в лобби — A форсит старт
let started = false;
const waitJoin = setInterval(() => {
  if (code && B.ws.readyState === 1 && !B.self && !started) { B.ws.send(JSON.stringify({ t: 'join', id: B.id, name: B.name, hero: 'knight', room: code })); }
  if (A.self && B.self && !started) { started = true; setTimeout(() => A.ws.send(JSON.stringify({ t: 'forcestart' })), 300); clearInterval(waitJoin); }
}, 200);

setTimeout(() => {
  // сверяем множества врагов у A и B
  const ka = [...A.enemies.keys()].sort((x, y) => x - y);
  const kb = [...B.enemies.keys()].sort((x, y) => x - y);
  const same = ka.length === kb.length && ka.every((v, i) => v === kb[i]);
  let posMatch = true, checked = 0;
  for (const eid of ka) { const ra = A.enemies.get(eid), rb = B.enemies.get(eid); if (rb) { checked++; if (Math.abs(ra[1] - rb[1]) > 0.001 || Math.abs(ra[2] - rb[2]) > 0.001) posMatch = false; } }
  console.log('=== ИТОГ Phase 1-4 (2 игрока) ===');
  console.log('A врагов=' + ka.length + ' B врагов=' + kb.length + ' | одинаковый набор eid=' + same);
  console.log('позиции совпадают у общих eid (' + checked + ' шт)=' + posMatch);
  console.log('killsA=' + A.kills + ' killsB=' + B.kills + ' (раздельные, оба должны >0) | hpA=' + A.hp + ' hpB=' + B.hp);
  process.exit(0);
}, 14000);
