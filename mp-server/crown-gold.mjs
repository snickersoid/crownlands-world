// crown-gold.mjs — единая голда: Survivors <-> Crownville.
// Источник истины по голде — основная игра Crownville. Баланс = mainGold (on-hand
// resources.gold; банк НЕ в счёт — решение Олега «банк не в счёт»).
//
// Мост совпадает с задеплоенным Crownville `server/routes/internal-cs.js`:
//   GET  {API}/gold/:id     -> { ok, player:{ exists, mainGold, ... } } | { exists:false }
//   POST {API}/grant-gold   { telegramId, amount, transferId }            (CS -> Crownville, +)
//   POST {API}/debit-gold   { telegramId, amount, transferId, source:'main' } (Crownville -> CS, -)
// Авторизация — общий секрет в заголовке X-Event-Secret (НЕ TON, игровой ресурс).
//
// Включается флагом CROWNVILLE_GOLD_SYNC=1. Выключен -> mp-server работает по-старому
// (coins.json). Выкатка обратима.
//
// ENV:
//   CROWNVILLE_GOLD_SYNC=1
//   CROWNVILLE_API=https://crownville.online/api/internal/cs
//   CROWNVILLE_BOT_SECRET=<EVENT_BRIDGE_SECRET Crownville>
//   CROWNVILLE_GOLD_TIMEOUT_MS=5000

const ENABLED = process.env.CROWNVILLE_GOLD_SYNC === '1';
const API = (process.env.CROWNVILLE_API || '').replace(/\/+$/, '');
const SECRET = process.env.CROWNVILLE_BOT_SECRET || process.env.CS_BRIDGE_SECRET || '';
const TIMEOUT = Number(process.env.CROWNVILLE_GOLD_TIMEOUT_MS || 5000);
// Bot-API base + token for reading hero levels (Supreme Commander -> CS knight).
// Read-only: GET /player-stats?id&bot_secret returns { heroes: { hero_commander: lvl, ... } }.
const GAME_API = (process.env.CROWNVILLE_GAME_API || '').replace(/\/+$/, '');
const BOT_TOKEN = process.env.CROWNVILLE_BOT_TOKEN || '';

export function goldSyncEnabled() { return ENABLED && !!API && !!SECRET; }

async function _fetch(url, opts) {
  opts = opts || {};
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), TIMEOUT);
  try {
    return await fetch(url, { ...opts, headers: { 'X-Event-Secret': SECRET, ...(opts.headers || {}) }, signal: ac.signal });
  } finally { clearTimeout(t); }
}

// Состояние игрока в Crownville: { exists, mainGold }. null при ошибке сети/сервера.
// exists:false => игрока нет в Crownville (Survivors-only новичок) — его голда локальна.
export async function getPlayer(id) {
  if (!goldSyncEnabled() || !id) return null;
  try {
    const r = await _fetch(`${API}/gold/${encodeURIComponent(id)}`);
    if (!r.ok) return null;
    const d = await r.json();
    if (!d || d.ok === false) return null;
    const exists = !(d.exists === false || (d.player && d.player.exists === false));
    const raw = d.player ? d.player.mainGold : d.mainGold;
    return { exists, mainGold: exists ? Math.max(0, Math.floor(Number(raw) || 0)) : 0 };
  } catch (_) { return null; }
}

// Combat-hero прокачка игрока в Crownville, чтобы отразить её на рыцаре CS.
// Читаем bot-API /player-stats. Supreme Commander (hero_commander) — «рыцарь» CS;
// Crown Guardian (hero_crown_guardian) — его эксклюзивный аналог (та же боевая роль).
// Возвращает { commanderLevel, guardianLevel } (0..10) или null при ошибке/выкл.
export async function getCommander(id) {
  if (!GAME_API || !BOT_TOKEN || !id) return null;
  try {
    const url = `${GAME_API}/player-stats?id=${encodeURIComponent(id)}&bot_secret=${encodeURIComponent(BOT_TOKEN)}`;
    const r = await _fetch(url);
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    if (!d || d.ok === false) return null;
    const h = d.heroes || {};
    const clamp = (v) => Math.max(0, Math.min(10, Math.floor(Number(v) || 0)));
    return { commanderLevel: clamp(h.hero_commander), guardianLevel: clamp(h.hero_crown_guardian) };
  } catch (_) { return null; }
}

// Полная выжимка героев/прогресса игрока из Crownville для экрана «Параметры»
// главного героя в CS. Читает тот же bot-API /player-stats. Возвращает
// { name, heroes:{hero_id:level}, commanderLevel, guardianLevel, power,
//   totalTroops, city, battles, packs, relic } либо null при ошибке/выкл.
// relic != null => у игрока есть эксклюзивный «реликт» (Crown Guardian) —
// подсветка аватара и слот NFT на входном экране.
export async function getHeroStats(id) {
  if (!GAME_API || !BOT_TOKEN || !id) return null;
  try {
    const url = `${GAME_API}/player-stats?id=${encodeURIComponent(id)}&bot_secret=${encodeURIComponent(BOT_TOKEN)}`;
    const r = await _fetch(url);
    if (!r.ok) return null;
    const d = await r.json().catch(() => null);
    if (!d || d.ok === false) return null;
    const clamp = (v) => Math.max(0, Math.min(10, Math.floor(Number(v) || 0)));
    const heroesRaw = (d.heroes && typeof d.heroes === 'object') ? d.heroes : {};
    const heroes = {};
    for (const [hid, lvl] of Object.entries(heroesRaw)) { const l = clamp(lvl); if (l > 0) heroes[hid] = l; }
    const guardianLevel = clamp(heroesRaw.hero_crown_guardian);
    const commanderLevel = clamp(heroesRaw.hero_commander);
    const power = Math.max(0, Math.floor(Number(d.army && d.army.power) || 0));
    const totalTroops = Math.max(0, Math.floor(Number(d.army && d.army.totalTroops) || 0));
    return {
      name: String(d.name || ''),
      heroes, commanderLevel, guardianLevel, power, totalTroops,
      city: d.city || null,
      battles: d.battles || null,
      packs: Array.isArray(d.packs) ? d.packs : [],
      // «Реликт» — эксклюзивный Crown Guardian (не добывается иначе). Основа для
      // подсветки аватара и NFT-слота. Расширяемо под будущий реальный NFT-модуль.
      relic: guardianLevel > 0 ? { kind: 'crown_guardian', level: guardianLevel } : null,
    };
  } catch (_) { return null; }
}

// Баланс (mainGold) игрока Crownville. Целое, либо null при ошибке. exists:false -> 0.
export async function getGold(id) {
  const p = await getPlayer(id);
  return p == null ? null : p.mainGold;
}

// Изменить голду на delta (+ grant / - debit из main). ref — ключ идемпотентности.
// Один сетевой ретрай. { ok, gold } | { ok:false, error, gold? }.
// error:'player_not_found' -> нет аккаунта Crownville; 'insufficient_gold' -> не хватает.
export async function adjustGold(id, delta, reason, ref) {
  if (!goldSyncEnabled() || !id) return { ok: false, error: 'disabled' };
  const d = Math.floor(Number(delta) || 0);
  if (d === 0) { const g = await getGold(id); return { ok: true, gold: g == null ? 0 : g }; }
  const transferId = ref || (reason || 'sv') + ':' + id + ':' + Date.now();
  const pos = d > 0;
  const url = `${API}/${pos ? 'grant-gold' : 'debit-gold'}`;
  const body = pos
    ? { telegramId: String(id), amount: d, transferId, source: reason || 'survivors' }
    : { telegramId: String(id), amount: -d, transferId, source: 'main', reason: reason || 'survivors' };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await _fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 409 || j.error === 'insufficient_gold') return { ok: false, error: 'insufficient_gold', gold: Math.max(0, Math.floor(Number(j.have) || 0)) };
      if (r.status === 404 || j.error === 'player_not_found') return { ok: false, error: 'player_not_found' };
      if (!r.ok || j.ok === false) return { ok: false, error: j.error || ('http_' + r.status) };
      return { ok: true, gold: Math.max(0, Math.floor(Number(j.gold) || 0)) };
    } catch (_) { if (attempt === 1) return { ok: false, error: 'network' }; }
  }
  return { ok: false, error: 'network' };
}
