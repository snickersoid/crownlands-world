// Один аккаунт на всех устройствах (Дрон 03.10, пока только стейдж).
// Прогресс игрока исторически лежит в localStorage устройства. Этот слой держит его копию на
// mp-сервере по Telegram ID (/profile/sync, подпись Telegram): при входе подтягивает профиль в
// localStorage ДО запуска игры, а любые изменения отслеживает (перехват setItem/removeItem) и
// отправляет на сервер. По каждому ключу побеждает более поздняя запись. Настройки устройства
// (графика, звук, язык, управление) не синхронизируются.

const MP_PATH = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '/mp/';
const ENABLED = MP_PATH === '/lands-mp/';
const META_KEY = 'surv:sync-meta';
const BOOT_TIMEOUT = 5000;
const PUSH_DELAY = 4000;       // пауза после изменения перед отправкой
const PUSH_MIN_GAP = 10000;    // не чаще (позиция на планете пишется каждые 1.5 с)
const PULL_AFTER_HIDDEN = 30000;

// VGEAR 11.11: surv:kw-vg-eq — надетые вещи «Доспеха Странника», синхронизируется и переживает сброс так же, как surv:kw-hy-eq
const SYNC_KEYS = new Set([
  'surv:kw-nftsw', 'surv:kw-cave-wpn',   // CAVE-WPN 27.11: оружие пещеры раз в сутки   // NFT-SW2 20.11: меч-реликт в окне NFT — переживает смену устройства, сервер видит его в набегах (raid.mjs)
  'surv:owned', 'surv:skillinv', 'surv:mainHero', 'surv:body', 'surv:archerSex', 'surv:mageSex', 'surv:relic',
  'surv:kw-noob-v1', 'surv:kw-twin-mode', 'surv:kw-twin-kg', 'surv:kw-noob-reset', 'surv:kw-lvl-reset', 'surv:kw-noob-hint', 'surv:kw-main-hint', 'surv:kw-build-reset', 'surv:kw-prod-fold', 'surv:kw-sq-fold', 'surv:kw-utcomp', 'surv:kw-itcomp', 'surv:kw-newbie-v1', 'surv:kw-inv', 'surv:kw-gear', 'surv:kw-bots',
  'surv:kw-csk', 'surv:kw-horse', 'surv:kw-horse-stats', 'surv:kw-skin-lvl', 'surv:kw-wpn-pass', 'surv:kw-basil-stats', 'surv:kw-oilq-v1', 'surv:kw-basq-v1', 'surv:kw-dragon', 'surv:kw-estate-v1', 'surv:kw-wagon-v1', 'surv:kw-banner-v1', 'surv:kw-rent-v1',
  'surv:kw-bought', 'surv:kw-ferry', 'surv:kw-yard-v1', 'surv:kw-yard-bp', 'surv:kw-cname-v1', 'surv:kw-xmat-v1', 'surv:kw-hold-v1', 'surv:kw-ox-v1', 'surv:kw-packboat', 'surv:kw-maze', 'surv:kw-kgate', 'surv:kw-hunt', 'surv:kw-bear', 'surv:kw-fish', 'surv:kw-mob-kills', 'surv:kw-helm', 'surv:kw-hy-eq', 'surv:kw-allow-v1',   // PVP4 20.11: кого пускаю под купол
  'surv:kw-vg-eq', 'surv:kw-lost', 'surv:kw-cfix-gift', 'surv:craft', 'surv:kw-crf-dur', 'surv:kw-crf-wu', 'surv:kw-pet-wh', 'surv:kw-fish-wh',   // ITEM-DUR 20.11   // PET-BAG 24.11: питомцы на складе
  'surv:kw-lthp-v1', 'surv:kw-lth-eq', 'surv:kw-smelt-v1', 'surv:kw-woodp-v1', 'surv:kw-smelt-v2', 'surv:kw-woodp-v2', 'surv:kw-smelt-v3', 'surv:kw-woodp-v3',   /* ORE-CLS 15.12: Плавильня — линии руды */   // Claude 16.10 (паром): рейс в пути и «куда обратно»
  'surv:kw-food-v1',   // FOOD-SYNC 02.12: состояние еды (голод, остатки) общее для всех устройств
  'surv:kw-mine-ret', 'surv:kw-mine2-sk', 'surv:kw-chop',   // SK-SYNC 14.12: умения добычи (Лесоруб/Горняк/Земледел) — общие для всех устройств: после смены телефона обнулялись   // MINERET4 07.12: «что было в руке до инструмента добычи» — общее для всех устройств (запись оставалась в одном браузере, кирка в руке — в другом)
  'kw_sites_stage_v1', 'kw_planet_pos_stage_v1', 'kw_homes_stage_v1', 'kw_halls_stage_v1', 'kw_energy_stage_v1', 'kw_domes_stage_v2',
]);
const SYNC_PREFIXES = ['surv:equip:', 'surv:skillload:', 'surv:herotune:', 'surv:herobuild:'];
const isSynced = (k: string): boolean => SYNC_KEYS.has(k) || SYNC_PREFIXES.some((p) => k.startsWith(p));
/** Ключи Открытого мира: при первом слиянии двух устройств берутся целиком с того, где прогресс больше. */
const isWorldKey = (k: string): boolean => k.startsWith('surv:kw-') || k.startsWith('kw_');

type Entry = { v: string | null; t: number };
type Meta = { t: Record<string, number>; d: string[]; u?: string };   // u — чей Telegram ID в этом localStorage (Олег 18.10)

let meta: Meta = { t: {}, d: [] };
let applying = false;
let rawSet: (k: string, v: string) => void = (k, v) => localStorage.setItem(k, v);   // Дрон 13.11: до install() — обычная запись (switchCharacter)
let rawRemove: (k: string) => void = (k) => localStorage.removeItem(k);
let pushTimer = 0;
let lastPush = 0;
let pushing = false;
let loaded = false;
let frozen = false;
let swapping = false;   // Дрон 13.11: идёт смена персонажа — прогресс устройства не пишется вовсе   // Олег 22.10: после смены профиля идёт перезагрузка — запущенная игра не должна ни писать, ни выгружать свой (чужой/старый) прогресс

const initData = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || ''); } catch { return ''; } };
// ── Сезон сохранений (31.10.2026, выход из беты): при смене SEASON прогресс на устройстве стирается, настройки остаются.
// Паки, реликты и NFT приходят с сервера (/kingdoms/access) и выдаются заново (kw-pack-v1 тоже стирается). Серверу тот же сезон: PROFILE_SEASON в mp.env.
const SEASON = 's3-20261031';
const SEASON_KEY = 'surv:season';
const RESET_PREFIXES = ['surv:', 'kw_', 'horse:', 'cit:'];
const RESET_EXTRA = ['hero_home', 'est_mine', 'meshy_mill'];
const KEEP_RE = /^(surv:(lang|vol|sfx|music|night|fullscreen|fs-opt-v2|fs-phone-v1|gfx-start-v2|welcomed|cut-seen-v1|armroom|body|archerSex|mageSex|relic|hydra|hydra-dev|sync-meta|season|kw-hy-eq|kw-vg-eq|kw-hy-n|kw-helm|kw-btnpos-v1|kw-cinv-pos-v1|kw-crownpos-v1|kw-ctl|kw-daymode2|kw-fanpins-v1|kw-fantip-v1|kw-firepos-v2|kw-fxbtn-v1|kw-hinv-pos-v1|kw-hudpos-v2|kw-ipos-v1|kw-petpins-v1|kw-pinkeep-v1|kw-rpos-v1|kw-sinv-pos-v1|kw-uiz-v1|kw-winpos-v1|kw-gpile-pos)|cit:(audio|mute|castleHint)|kw_(quality|quality_lite|quality_manual|ultra_lite))$/;
/** Возвращает true, если сезон сменился и локальный прогресс стёрт. Вызывается после install() и до первого pull. */
function seasonReset(): boolean {
  try {
    if (localStorage.getItem(SEASON_KEY) === SEASON) return false;
    const drop: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (RESET_PREFIXES.some((p) => k.startsWith(p)) || RESET_EXTRA.includes(k)) && !KEEP_RE.test(k)) drop.push(k);
    }
    applying = true;
    try { for (const k of drop) rawRemove(k); } finally { applying = false; }
    meta = { t: {}, d: [], ...(meta.u ? { u: meta.u } : {}) };
    saveMeta();
    rawSet(SEASON_KEY, SEASON);
    console.info('[season] новый сезон ' + SEASON + ': сброшено ключей ' + drop.length);
    return true;
  } catch { return false; }
}
const FRESH_IDS = new Set(['7893242212']);   // Олег 18.10: в профиль попал чужой прогресс, при первом входе на новой версии начинают с нуля
const curUid = (): string => { try { return String((window as unknown as { __kwAltId?: string }).__kwAltId || JSON.parse(new URLSearchParams(initData()).get('user') || '{}').id || ''); } catch { return ''; } };   // Дрон 13.11: второй персонаж (alt-char.ts)
const saveMeta = (): void => { try { rawSet(META_KEY, JSON.stringify(meta)); } catch { /* */ } };

/** SK-SYNC 14.12: профиль с сервера получен хотя бы раз — ключам вида «больший из двух» (умения добычи) можно писать в профиль; иначе пустая запись с новой отметкой времени затёрла бы сервер. */
export const syncReady = (): boolean => loaded;

function markDirty(k: string, t: number): void {
  meta.t[k] = t;
  if (!meta.d.includes(k)) meta.d.push(k);
  saveMeta();   // SYNC-T 24.11 (Дрон: доски в кружке откатились): отметка времени пишется на каждое изменение — иначе после перезагрузки уходила старая, сервер отвергал свежее и возвращал старое поместье
  schedulePush();
}

function install(): void {
  const proto = Storage.prototype;
  const set0 = proto.setItem, rem0 = proto.removeItem;
  rawSet = (k, v) => set0.call(localStorage, k, v);
  rawRemove = (k) => rem0.call(localStorage, k);
  proto.setItem = function (this: Storage, k: string, v: string): void {
    if (held.size && this === localStorage && held.has(String(k))) return;   // PROF-KICK 24.11
    if (frozen && this === localStorage && (isSynced(String(k)) || (swapping && isCharKey(String(k))))) return;
    const track = !applying && this === localStorage && isSynced(String(k));
    const before = track ? this.getItem(k) : null;
    set0.call(this, k, v);
    if (track && before !== String(v)) markDirty(String(k), Date.now());
  };
  proto.removeItem = function (this: Storage, k: string): void {
    if (held.size && this === localStorage && held.has(String(k))) return;   // PROF-KICK 24.11
    if (frozen && this === localStorage && (isSynced(String(k)) || (swapping && isCharKey(String(k))))) return;
    const track = !applying && this === localStorage && isSynced(String(k));
    const had = track && (this.getItem(k) !== null);
    rem0.call(this, k);
    if (had) markDirty(String(k), Date.now());
  };
}

let freshReq = false;
let ppAck = 0;   // PROF-KICK 24.11: подтверждение серверу, что ключи перечитаны
const held = new Set<string>();   // PROF-KICK 24.11: ключи, которые игра до перезагрузки не перезапишет
async function call(set: Record<string, Entry>, wantKeys: boolean, timeout: number, keepalive = false): Promise<{ ok?: boolean; keys?: Record<string, Entry> } | null> {
  const ctl = new AbortController();
  const tm = window.setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(`${location.origin}${MP_PATH}profile/sync`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal, keepalive,
      body: JSON.stringify({ initData: initData(), season: SEASON, set, ret: wantKeys ? 1 : 0, ...(freshReq ? { fresh: 1 } : {}), ...(ppAck ? { pp: ppAck } : {}) }),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(tm); }
}

function dirtySet(): Record<string, Entry> {
  const set: Record<string, Entry> = {};
  for (const k of meta.d) set[k] = { v: localStorage.getItem(k), t: meta.t[k] || Date.now() };
  return set;
}

async function push(keepalive = false): Promise<boolean> {
  if (!loaded || frozen || pushing || !meta.d.length || (meta.u && meta.u !== curUid())) return false;
  // Дрон 15.11 (Иван): второй аккаунт Telegram открыл игру на том же устройстве — localStorage уже его, наша вкладка больше не пишет
  try { const su = (JSON.parse(localStorage.getItem(META_KEY) || 'null') as Meta | null)?.u; if (su && meta.u && su !== meta.u) { frozen = true; return false; } } catch { /* */ }
  pushing = true; lastPush = Date.now();
  const set = dirtySet();
  const r = await call(set, false, 15000, keepalive);
  pushing = false;
  if (r?.ok) {
    meta.d = meta.d.filter((k) => !(k in set) || meta.t[k] !== set[k]!.t);   // изменённое за время запроса остаётся в очереди
    saveMeta();
  }
  if (meta.d.length) schedulePush();
  return !!r?.ok;   // IMK 30.11: flushNow ждёт ответа
}

function schedulePush(): void {
  if (pushTimer || !loaded) return;
  const wait = Math.max(PUSH_DELAY, lastPush + PUSH_MIN_GAP - Date.now());
  pushTimer = window.setTimeout(() => { pushTimer = 0; void push(); }, wait);
}
/** IMK 30.11: сразу отправить изменённые ключи и дождаться ответа (рынок вещей сверяет сумку с зеркалом профиля на сервере).
 *  true — сервер принял (или слать было нечего); false — связи нет / профиль заморожен / другой запрос не закончился вовремя. */
export async function flushNow(timeout = 8000): Promise<boolean> {
  const t0 = Date.now();
  while (pushing && Date.now() - t0 < timeout) await new Promise<void>((r) => setTimeout(r, 100));
  if (!loaded || frozen || pushing) return false;
  if (!meta.d.length) return true;
  if (pushTimer) { clearTimeout(pushTimer); pushTimer = 0; }
  return push();
}

// ── слияние при первом входе устройства (у локальных ключей ещё нет отметок времени) ──
function noobScore(raw: string | null): number[] {
  try {
    const o = JSON.parse(raw || 'null');
    if (!o || typeof o !== 'object') return [-1];
    const n = (v: unknown): number => Math.max(0, Number(v) || 0);
    return [o.ticket ? 1 : 0, o.weapon ? 1 : 0, o.cls ? 1 : 0, o.scroll ? 1 : 0, n(o.lvl), n(o.xp), n(o.store?.wood) + n(o.store?.stone) + n(o.store?.food), n(o.rabbits), o.plot ? 1 : 0];
  } catch { return [-1]; }
}
function better(a: number[], b: number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d !== 0) return d > 0; }
  return false;
}
/** Возвращает итоговое значение при расхождении «устройство ↔ сервер». */
function mergeFirst(k: string, local: string, remote: string, localWorldWins: boolean): string {
  try {
    if (k === 'surv:owned') {
      const a = JSON.parse(remote), b = JSON.parse(local);
      if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify([...new Set([...a, ...b])]);
    }
    if (k === 'surv:skillinv') {
      const a = JSON.parse(remote) as Record<string, number>, b = JSON.parse(local) as Record<string, number>;
      const o: Record<string, number> = { ...a };
      for (const [id, c] of Object.entries(b)) o[id] = Math.max(Number(o[id]) || 0, Number(c) || 0);
      return JSON.stringify(o);
    }
  } catch { /* */ }
  if (isWorldKey(k)) return localWorldWins ? local : remote;
  return remote;
}

/** Применяет профиль с сервера к localStorage. Возвращает true, если локальные данные изменились. */
function applyRemote(keys: Record<string, Entry>): boolean {
  let changed = false;
  const now = Date.now();
  // Олег 18.10: несколько аккаунтов Telegram на одном устройстве делят localStorage. Прогресс прошлого аккаунта
  // стираем с устройства и берём профиль текущего с сервера. Старая отметка без u: устройство «своё», если хоть одна
  // отметка времени совпала с профилем на сервере.
  const uid = curUid();
  if (!loaded && uid && meta.u !== uid) {
    const foreign = meta.u || FRESH_IDS.has(uid) ? true : Object.keys(meta.t).length > 0 && !Object.entries(keys).some(([k, e]) => !!e && meta.t[k] === e.t);
    if (foreign) {
      const drop: string[] = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && isSynced(k)) drop.push(k); }
      applying = true;
      try { for (const k of drop) rawRemove(k); } catch { /* */ } finally { applying = false; }
      meta = { t: {}, d: [] };
      if (drop.length) changed = true;
    }
    meta.u = uid;
  }
  const remoteNoob = keys['surv:kw-noob-v1'];
  const localWorldWins = meta.t['surv:kw-noob-v1'] === undefined
    && better(noobScore(localStorage.getItem('surv:kw-noob-v1')), noobScore(remoteNoob ? remoteNoob.v : null));
  const put = (k: string, v: string | null): void => {
    applying = true;
    try { if (v === null) rawRemove(k); else rawSet(k, v); } catch { /* */ } finally { applying = false; }
  };
  const undirty = (k: string): void => { meta.d = meta.d.filter((x) => x !== k); };
  const dirty = (k: string, t: number): void => { meta.t[k] = t; if (!meta.d.includes(k)) meta.d.push(k); };
  for (const [k, e] of Object.entries(keys)) {
    if (!isSynced(k) || !e) continue;
    const lt = meta.t[k];
    const lv = localStorage.getItem(k);
    if (lt === undefined) {
      if (lv === null) { if (e.v !== null) { put(k, e.v); changed = true; } meta.t[k] = e.t; }
      else if (e.v === null) dirty(k, now);                       // на сервере удалено, а тут ещё не синкалось — оставляем своё
      else if (lv === e.v) meta.t[k] = e.t;
      else {
        const m = mergeFirst(k, lv, e.v, localWorldWins);
        if (m !== lv) { put(k, m); changed = true; }
        if (m === e.v) meta.t[k] = e.t; else dirty(k, now);
      }
    } else if (e.t > lt || (e.t === lt && lv !== e.v && !meta.d.includes(k))) {   // Дрон 15.11 (Иван): та же отметка, а значение другое — его подменил другой аккаунт на устройстве, верно серверное
      if (lv !== e.v) { put(k, e.v); changed = true; }
      meta.t[k] = e.t; undirty(k);
    }
  }
  // чего на сервере нет вовсе — выгружаем с устройства
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && isSynced(k) && !(k in keys) && !meta.d.includes(k)) dirty(k, meta.t[k] ?? now);
  }
  saveMeta();
  return changed;
}

async function pull(reloadOnChange: boolean): Promise<boolean> {
  const r = await call(loaded ? dirtySet() : {}, true, loaded ? 15000 : BOOT_TIMEOUT);
  if (!r?.ok || !r.keys) return false;
  const changed = applyRemote(r.keys);
  loaded = true;
  if (changed && reloadOnChange) { frozen = true; location.reload(); return true; }
  if (meta.d.length) schedulePush();
  return true;
}

// PROF-KICK 24.11 (Дрон): админ поправил профиль на сервере (mp-server/prof-kick.mjs), пока игрок в игре. Эти ключи берутся
// с сервера поверх устройства, игра их больше не пишет и сама перезагружается в мир — ждать выхода игрока не нужно.
let ppBusy = 0;
export async function forcePull(pp: unknown): Promise<void> {
  const o = (pp && typeof pp === 'object' ? pp : {}) as { ts?: unknown; keys?: unknown };
  const ts = Number(o.ts) || 0;
  const keys = Array.isArray(o.keys) ? o.keys.map(String).filter(isSynced) : [];
  if (!ENABLED || !loaded || frozen || !ts || ppBusy === ts) return;
  ppBusy = ts;
  if (pushTimer) { clearTimeout(pushTimer); pushTimer = 0; }
  for (let i = 0; i < 30 && pushing; i++) await new Promise((r) => setTimeout(r, 500));
  for (const k of keys) { held.add(k); meta.t[k] = 0; }   // отметка 0: серверная запись новее при любом исходе, и после перезагрузки тоже
  meta.d = meta.d.filter((k) => !keys.includes(k));
  saveMeta();
  ppAck = ts;
  const set = dirtySet();
  const r = await call(set, true, 15000);
  ppAck = 0;
  let changed = true;
  if (r?.ok && r.keys) {
    meta.d = meta.d.filter((k) => !(k in set) || meta.t[k] !== set[k]!.t);
    changed = applyRemote(r.keys);
  }
  console.info('[prof-kick]', ts, keys.join(','), changed ? 'reload' : 'same');
  if (!changed) { held.clear(); ppBusy = 0; if (meta.d.length) schedulePush(); return; }
  try {
    const el = document.createElement('div');
    el.textContent = '🔄 Пришли изменения от администрации, мир обновится';
    el.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:2147483647;background:rgba(20,16,10,.92);color:#f3dca0;border:1px solid #c9a24a;border-radius:10px;padding:10px 16px;font:600 15px system-ui,sans-serif;pointer-events:none';
    document.body.appendChild(el);
  } catch { /* */ }
  await new Promise((r) => setTimeout(r, 2500));
  frozen = true;
  try { sessionStorage.setItem('surv:hv-reenter', '1'); } catch { /* */ }   // как после выкладки: сразу обратно в мир (game.ts)
  try { location.reload(); } catch { /* */ }
}

// Дрон 08.11: вещи купленных потом паков (Основатель: petskin-royal, skin-warrior) из списка убраны — иначе облик и конь слетали при каждом входе.
// Олег 15.10: вещи, взятые игроками ЗБТ в Оружейной бесплатно (до 15.10 11:31 UTC), снимаются при каждом входе;
// купленное за золото мира (surv:kw-bought) остаётся. Список: mp-data/zbt-revoke-20261015.json. Олег 15.10 (позже): 1349742679 бонусом только ишак, его вещи тоже сняты.
const REVOKE: Record<string, string[]> = {"1349742679":["armor-paladin-shield","skin-arch-forest","petskin-stallion","petskin-royal","skin-arch-beregina","skin-body-commander","skin-body-crownguard","skin-body-regent","skin-body-witch","skin-warrior","skin-rider","armor-knight-shield","bowforest","crossbow","dagger","topbow","axe","sword2h","steelsword","shield","axe2h","wand","spellbook","staff2","topsword"],"1317239556":["bowforest","topbow"],"1436201218":["toparmor-knight","toparmor-archer","skillslot1","skillslot2"],"382115724":["toparmor-knight","toparmor-archer","skillslot1","steelsword","armor-knight-shield","topbow","topsword","dagger","axe2h","crossbow","shield","petskin-royal","wand","skin-body-commander"],"410917964":["skillslot1","skillslot2","topbow","armor-knight-shield","skin-body-crownguard"],"5198089167":["wand","petskin-stallion","skin-arch-forest"],"5351850379":["topsword","topbow","bowforest","crossbow","dagger","axe","steelsword","armor-paladin-shield","skin-body-commander","skin-arch-beregina","shield","staff2","spellbook","wand","axe2h","armor-knight-shield","skin-body-crownguard","skin-body-regent","skin-body-witch","skin-arch-forest","skin-warrior","skin-rider"],"5444131001":["skillslot1","axe","armor-paladin-shield","skin-arch-forest","toparmor-knight","toparmor-archer","crossbow","dagger","armor-knight-shield"],"5490758098":["topbow","staff2","spellbook","wand","dagger","crossbow","axe2h","bowforest","axe","topsword","shield","steelsword","sword2h","armor-knight-shield","skin-arch-forest","skin-arch-beregina","skin-body-commander","skin-body-crownguard","skin-body-regent","skin-body-witch","skin-warrior","skin-rider","petskin-stallion","petskin-royal"],"5504716880":["toparmor-knight","toparmor-archer","skillslot1","armor-paladin-shield","skin-arch-beregina","skin-body-commander","skin-body-crownguard","skin-arch-forest","bowforest","crossbow","dagger","topbow","axe","sword2h","steelsword","axe2h","shield","wand","spellbook","skin-rider","armor-knight-shield","topsword","staff2"],"558247379":["topbow","skin-body-crownguard","petskin-royal","petskin-stallion"],"5623067621":["steelsword","shield","topsword","armor-paladin-shield","skin-body-commander","petskin-royal"],"580823545":["topbow"],"588645451":["skin-body-witch","sword2h","steelsword"],"652614590":["topsword","topbow","crossbow","shield","axe2h","spellbook","skin-rider"],"6721267190":["petskin-royal","skin-body-witch","staff2","spellbook","wand","armor-knight-shield","armor-paladin-shield"],"6816816392":["toparmor-knight","toparmor-archer","skillslot1","skillslot2","skin-warrior","skin-rider","armor-knight-shield","dagger","crossbow","topbow","axe","spellbook","staff2","bowforest","wand","axe2h","skin-body-witch","steelsword","sword2h","petskin-stallion","skin-body-commander","skin-arch-beregina","skin-arch-forest"],"683688904":["skillslot1","bowforest","crossbow","dagger","topbow","axe","sword2h","steelsword","shield","axe2h","wand","spellbook","staff2","topsword","armor-paladin-shield","armor-knight-shield","skin-arch-forest","skin-arch-beregina","skin-body-commander","skin-body-crownguard","skin-body-regent","skin-body-witch","skin-warrior","skin-rider","petskin-stallion","petskin-royal"],"6869677611":["toparmor-knight","toparmor-archer","skillslot1","skillslot2","crossbow","armor-knight-shield","bowforest","dagger","topbow","axe","sword2h","steelsword","shield","axe2h","wand","spellbook","staff2","topsword"],"752121697":["petskin-stallion","petskin-royal","skin-warrior","skin-rider","skin-body-regent","skin-body-crownguard","skin-body-commander","sword2h","steelsword","topsword"],"817768819":["skillslot1","skillslot2","skillslot3","shield","steelsword","sword2h","topsword","axe","bowforest","axe2h","crossbow","dagger","wand","spellbook","staff2","topbow","armor-paladin-shield","armor-knight-shield","skin-arch-forest","skin-arch-beregina","skin-body-commander","skin-body-crownguard","skin-body-regent","skin-body-witch","petskin-stallion","petskin-royal"],"8274756263":["sword2h","shield","axe","bowforest","crossbow","axe2h","spellbook","wand","staff2","topbow"],"866564269":["toparmor-knight","toparmor-archer","skillslot1","skillslot2","topsword","topbow","armor-paladin-shield","skin-body-crownguard"],"8779876615":["toparmor-knight","toparmor-archer","skillslot1","skillslot2","bowforest","crossbow","dagger","axe","topbow","sword2h","shield","staff2","skin-arch-beregina","skin-arch-forest","armor-knight-shield","skin-body-commander","skin-body-crownguard","skin-body-regent","skin-body-witch","steelsword","axe2h","wand","spellbook","topsword"],"944660664":["skin-arch-forest"],"973357497":["topsword","topbow","bowforest","crossbow","dagger","axe","steelsword","shield","axe2h","wand","spellbook","staff2"]};
function revokeFree(): void {
  return;   // REVOKE-OFF 20.11 (Дрон: оружие слетает): сезон 31.10 стёр всё, вещи из списка у этих игроков уже честно добыты в новом сезоне (крафт, дроп, квесты) — отзыв ЗБТ больше не нужен
  try {
    const id = String(JSON.parse(new URLSearchParams(initData()).get('user') || '{}').id || '');
    const list = REVOKE[id];
    if (!list) return;
    let bought: string[] = []; try { const b = JSON.parse(localStorage.getItem('surv:kw-bought') || '[]'); if (Array.isArray(b)) bought = b.map(String); } catch { /* */ }
    try { const m = JSON.parse(localStorage.getItem('sg:merch') || 'null'); if (m && Array.isArray(m.looks)) bought.push(...m.looks.map(String)); } catch { /* */ }   // REVOKE-MERCH 20.11 (жалоба Ивана): купленное у торговцев не снимать — лук слетал из рук после каждой перезагрузки
    // Олег 21.10: Боевой посох (staff2) взят за лабиринт (surv:kw-maze.s) — не снимать, а потерянный вернуть.
    let maze = false; try { maze = !!(JSON.parse(localStorage.getItem('surv:kw-maze') || 'null') || {}).s; } catch { /* */ }
    const drop = new Set(list.filter((x) => !bought.includes(x) && !(maze && x === 'staff2')));
    const own = JSON.parse(localStorage.getItem('surv:owned') || '[]');
    if (!Array.isArray(own)) return;
    const left = own.filter((x: string) => !drop.has(x));
    if (maze && !left.includes('staff2')) left.push('staff2');
    if (left.length !== own.length || !own.includes('staff2') && left.includes('staff2')) localStorage.setItem('surv:owned', JSON.stringify(left));
    const g = JSON.parse(localStorage.getItem('surv:kw-gear') || 'null');   // облик питомца, которого больше нет, снимается
    if (g && typeof g.skin === 'string' && drop.has('petskin-' + g.skin) && !left.includes('petskin-' + g.skin)) { g.skin = null; localStorage.setItem('surv:kw-gear', JSON.stringify(g)); }
  } catch { /* */ }
}

// Дрон 31.10: Василиска убрали у всех — карточка и облик снимаются при каждом входе (лошадь остаётся).
function stripBasil(): void {
  try {
    const g = JSON.parse(localStorage.getItem('surv:kw-gear') || 'null');
    if (!g || !(g.fx === 'basilisk' || (Array.isArray(g.cards) && g.cards.includes('basilisk')))) return;
    g.fx = null; g.cards = Array.isArray(g.cards) ? g.cards.filter((c: unknown) => c !== 'basilisk') : [];
    localStorage.setItem('surv:kw-gear', JSON.stringify(g));
  } catch { /* */ }
}

// ── Дрон 13.11: второй персонаж на том же устройстве. Весь прогресс устройства (surv:, kw_, horse:, cit: и т.п., кроме настроек
// устройства) текущего персонажа откладывается в kwalt:stash:<id>, на его место встаёт отложенный прогресс другого (у нового — пусто,
// игра начинается с нуля и тянет его профиль с сервера). Перед сменой несохранённое отправляется на сервер; не ушло — смены нет.
const DEVICE_RE = /^(surv:(lang|vol|sfx|music|night|fullscreen|fs-opt-v2|fs-phone-v1|gfx-start-v2|welcomed|cut-seen-v1|armroom|season|kw-btnpos-v1|kw-cinv-pos-v1|kw-crownpos-v1|kw-ctl|kw-daymode2|kw-fanpins-v1|kw-fantip-v1|kw-firepos-v2|kw-fxbtn-v1|kw-hinv-pos-v1|kw-hudpos-v2|kw-ipos-v1|kw-petpins-v1|kw-pinkeep-v1|kw-rpos-v1|kw-sinv-pos-v1|kw-uiz-v1|kw-winpos-v1|kw-gpile-pos)|cit:(audio|mute|castleHint)|kw_(quality|quality_lite|quality_manual|ultra_lite))$/;
function isCharKey(k: string): boolean { return (RESET_PREFIXES.some((p) => k.startsWith(p)) || RESET_EXTRA.includes(k)) && !DEVICE_RE.test(k); }
const STASH = 'kwalt:stash:';
/** Сменить персонажа: toId — id другого персонажа, setFlags — записать выбор (kwalt:on). 'ok' — уходим на перезагрузку. */
export async function switchCharacter(toId: string, setFlags: () => void): Promise<'ok' | 'same' | 'push' | 'err'> {
  const fromId = curUid();
  if (!fromId || !toId || fromId === toId) return 'same';
  if (ENABLED && initData()) {
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = 0; }
    for (let i = 0; i < 30 && pushing; i++) await new Promise((r) => setTimeout(r, 500));
    if (loaded && meta.d.length) await push();
    if (!loaded || meta.d.length) return 'push';
  }
  frozen = true; swapping = true;
  try {
    const cur: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && isCharKey(k)) cur[k] = localStorage.getItem(k) ?? ''; }
    rawSet(STASH + fromId, JSON.stringify(cur));
    let next: Record<string, string> = {};
    try { const o = JSON.parse(localStorage.getItem(STASH + toId) || '{}'); if (o && typeof o === 'object') next = o; } catch { /* */ }
    for (const k of Object.keys(cur)) rawRemove(k);
    for (const [k, v] of Object.entries(next)) if (isCharKey(k) && typeof v === 'string') rawSet(k, v);
    rawRemove(STASH + toId);
    setFlags();
  } catch (e) { console.warn('[alt] смена персонажа', e); frozen = false; swapping = false; return 'err'; }
  try { location.reload(); } catch { /* */ }
  return 'ok';
}

/** Вызывается до загрузки игры: подтягивает профиль аккаунта в localStorage. Никогда не бросает. */
export async function initProfileSync(): Promise<void> {
  try {
    if (!ENABLED || !initData()) return;
    try { const m = JSON.parse(localStorage.getItem(META_KEY) || 'null') as Meta | null; if (m && m.t && Array.isArray(m.d)) meta = m; } catch { /* */ }
    install();
    seasonReset();   // сезон 31.10.2026: до первого pull, иначе старый прогресс устройства уйдёт обратно на сервер
    freshReq = !meta.u && FRESH_IDS.has(curUid());
    const ok = await pull(false);
    freshReq = false;
    revokeFree();
    stripBasil();
    // Сервер не ответил вовремя — играем с локальными данными, профиль дотянем фоном.
    if (!ok) { const again = window.setInterval(() => { void pull(true).then((done) => { if (done) clearInterval(again); }); }, 20000); }
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); void push(true); }
      else if (loaded && hiddenAt && Date.now() - hiddenAt > PULL_AFTER_HIDDEN) { hiddenAt = 0; void pull(true); }   // играли на другом устройстве → обновляемся
    });
    window.addEventListener('pagehide', () => { void push(true); });
  } catch (e) { console.warn('[profile-sync]', e); }
}
