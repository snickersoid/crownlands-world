// Новые Земли — сервер мира (HTTP).
import http from 'http';
import fs from 'fs';
import crypto from 'crypto';
import { reliefSteep } from './relief-srv.mjs';   // Джарвис 18.10 (рельеф): опция RELIEF_SRV
import { initAgents, agentChat, agentHttp } from './agents.mjs';
import { initHosts, hostsChat, hostsHttp, hostsPose, hostsView } from './hosts.mjs';   // ЭФИР 14.12
import { initSlaves, kgSlaves, trStock, trSold, trRevenue, whIncome, mkNotify, whHas, whTakeLot, whBackLot, whLotCap, moveWipe, whBought } from './slaves.mjs';   // CE-MER: trRevenue   // Олег 20.10: рынок рабов
import { initTreasure, kgTreasure } from './treasure.mjs';
import { initSurmag2, s2Wake, s2Pose, s2Http, s2Flying } from './surmag2.mjs';
import { initOilRig, oilHttp, oilRegen, oilNoteAdult } from './oilrig.mjs';   // OILFULL 23.11 (Олег): вышки на Кагуне, Жажда Сурмага   // S2FULL 23.11 (Олег, §18): огромный Сурмаг и Пронзатель   // Олег 02.11: Сундук кладоискателя
import { initGuild, kgGuild, guildVisit } from './guild.mjs';   // Олег 20.10: Купеческая гильдия — торговцы от игры на рынках
import { initRaid, raidHits, raidView, raidDoorView, raidDomes, raidGateHits, raidGateView, raidAllow, raidSwordDomes, raidDoorShield } from './raid.mjs';   // Дрон 29.10: склад-квадрат — дверь и взлом
import { initWChat } from './wchat.mjs';   // Claude 31.10: мировой чат
import { sgcInit, sgcHit, sgcMobN, sgcPw, sgcFs, sgcPose } from './sg-combat.mjs';
import { hbInit, hbGate, hbHeld, hbPermit, hbOn, hbNear, hbCaveRecent, hbLast } from './hero-brain.mjs';   // BRAIN-1a «Путь мозга»: телепорт позой — лорд остаётся там, где его видел мир
import { phInit, phSnap, phDiff } from './prof-hist.mjs';   // PROF-HIST «Память профиля» (Дрон 11.12): журнал изменений всех ключей профиля + суточный снимок
import { gjInit, gjSnap, gjDiff } from './goods-journal.mjs';   // BRAIN-2a «Зеркало сумки и журнал товара»: тень — разница отслеживаемых ключей в /profile/sync
import { sgOwnsById } from './sg-shop.mjs';   // SG-FIX 09.11: g:* в профиле — только своё   // SG-COMBAT 09.11: потолки боя по надетому грейду (DESIGN §11)
import { initIsleFold, isleFoldPose, isleFoldProfile } from './isle-fold.mjs';   // ISLE-FOLD 11.11 (Олег): квадрат острова сворачивается через 3 дня без входа
import { initTwin, twinReal, twinIsle, twinBears, twinOn, twinFs, twinFsr, twinStaying, twinStayDk } from './twin.mjs';   // Олег 19.10: двойник лорда — живёт в мире, пока лорд не в сети (twin.mjs)   // Олег 14.10: рыцари-агенты в мире и отчёты клиента об ошибках

// Джарвис 18.10 (дыры): страховочная СЕТЬ, не лечение. Корень класса «String()/Number() на объекте
// с чужим toString/valueOf → TypeError» закрыт в обработчиках ниже (тело запроса в try/catch).
// Здесь — последний рубеж: необработанный бросок/отказ только логируем, процесс мира НЕ роняем и
// НЕ завершаем (на бете restart: unless-stopped → иначе один запрос давал бы петлю перезапусков).
process.on('uncaughtException', (e) => { try { console.error('[mp] uncaughtException (сеть, не лечение):', (e && e.stack) || e); } catch (_) {} });
process.on('unhandledRejection', (e) => { try { console.error('[mp] unhandledRejection (сеть, не лечение):', (e && e.stack) || e); } catch (_) {} });
// Джарвис 18.10 (дыры): поле тела POST — только простой тип (строка/число/логическое/пусто), не объект/массив.
const jvPrim = (v) => v == null || typeof v !== 'object';
const PORT = Number(process.env.PORT || 3080);
// COINS_FILE: самих монет Survivors больше нет, но по этому пути считается папка данных мира (KG_DIR, PROFILE_DIR). Не менять.
const COINS_FILE = process.env.COINS_FILE || '/data/coins.json';
// ===================== КОРОЛЕВСТВА (закрытый прототип общего мира) =====================
// Общий персистентный мир: сетка тайлов-территорий, постройка/апгрейд замков, набеги между
// лордами. Доступ ТОЛЬКО по allowlist (Олег + Заря) — сервер авторитетно гейтит все запросы.
// Отдельная внутриигровая валюта «золото королевства» — НЕ трогает реальную CS-голду/TON.
// Персист — JSON рядом с coins.json. Правки безопасны: изолированный модуль, room/match не задет.
const KG_DIR = COINS_FILE.replace(/\/[^/]+$/, '');
const KG_FILE = process.env.KINGDOMS_FILE || (KG_DIR + '/kingdoms.json');
// Заря пока без Telegram-id — добавить сюда её id (или через env KINGDOMS_ALLOW="<ADMIN_TG_ID>,<zarya>").
// 446223925 — Дрон (открыт доступ на стейдж, задача Олега 2026-09-23).
// Олег 13.10 (2): играет как игрок ЗБТ (покупатель из zbt-players.json) — из разработчиков убран; вернуть — добавить id обратно.
// Дрон 31.10: KINGDOMS_NO_DEV=1 (docker-compose.yml) — после обнуления на старте игры разработчиков нет: «Модели», бесплатное и тестовые HydraNFT сняты, входят по купленным пакам.
const KG_NO_DEV = process.env.KINGDOMS_NO_DEV === '1';
const KG_ALLOW = KG_NO_DEV ? [] : String(process.env.KINGDOMS_ALLOW || '446223925').split(',').map(s => s.trim()).filter(Boolean);
const KG_W = 7, KG_H = 7, KG_MAXLVL = 5;
const KG_RAID_CD = 20000;   // CE-NOGOLD2: прототип клеток без валюты (действия claim/build/upgrade/raid выключены)
// ЗБТ: KG_ALLOW — разработчики (им всё). Игроки ЗБТ — список zbt-players.json рядом с данными (перечитывается сам,
// без перезапуска) + env KINGDOMS_PLAYERS. Игрок только играет: без «Моделей», без бесплатного, без покупки земли.
const KG_PLAYERS_ENV = String(process.env.KINGDOMS_PLAYERS || '').split(',').map(s => s.trim()).filter(Boolean);
const KG_PLAYERS_FILE = process.env.KINGDOMS_PLAYERS_FILE || (KG_DIR + '/zbt-players.json');
// Файл — { "<tg id>": "<пак>" } (wanderer | rider | founder | king) или просто список id.
// Олег 24.10: паки складываются — значение может быть списком всех оплаченных через запятую ("wanderer,king,king"); pack — старший, packs — все.
let kgPlayersSet = new Set(KG_PLAYERS_ENV), kgPlayersAt = 0, kgPlayersMt = -1, kgPacks = {};
const KG_PACK_IDS = ['wanderer', 'rider', 'founder', 'king'];
function kgPacksOf(id) { kgPlayers(); return String(kgPacks[String(id)] || '').split(',').map((s) => s.trim()).filter((p) => KG_PACK_IDS.includes(p)); }
function kgPackOf(id) { const l = kgPacksOf(id); return l.length ? KG_PACK_IDS[Math.max(...l.map((p) => KG_PACK_IDS.indexOf(p)))] : null; }
function kgPlayers() {
  const t = Date.now(); if (t - kgPlayersAt < 5000) return kgPlayersSet; kgPlayersAt = t;
  let mt = 0; try { mt = fs.statSync(KG_PLAYERS_FILE).mtimeMs; } catch (_) {}
  if (mt === kgPlayersMt) return kgPlayersSet;
  kgPlayersMt = mt;
  if (!mt) { kgPlayersSet = new Set(KG_PLAYERS_ENV); kgPacks = {}; return kgPlayersSet; }
  try { const v = JSON.parse(fs.readFileSync(KG_PLAYERS_FILE, 'utf8')); const ids = Array.isArray(v) ? v : Object.keys(v || {}); kgPacks = Array.isArray(v) ? {} : Object.fromEntries(Object.entries(v || {}).map(([k, p]) => [String(k).trim(), String(p || '')])); kgPlayersSet = new Set([...KG_PLAYERS_ENV, ...ids.map((x) => String(x).trim()).filter((x) => /^\d{3,20}$/.test(x))]); console.log('[zbt] игроков в списке: ' + kgPlayersSet.size); }
  catch (e) { console.error('[zbt] список игроков не прочитан, действует прежний:', e && e.message); }
  return kgPlayersSet;
}
// Дрон 13.11: второй персонаж Дрона (тест): id основного -> id второго (profileAuth, kgHydraOf, kgRelicOf)
const ALT_CHARS = { '446223925': '4462239250001' };
const ALT_MAIN = Object.fromEntries(Object.entries(ALT_CHARS).map(([m, a]) => [a, m]));
// hydra 30.10: вещи HydraNFT. Файл hydra-items.json — { "<tg id>": { "i": { "crown": 3, ... }, "n": всего NFT } }, пишет nft-check на 46, перечитывается сам.
const KG_HYDRA_FILE = process.env.KINGDOMS_HYDRA_FILE || (KG_DIR + '/hydra-items.json');
const HYDRA_TYPES = ['crown', 'scepter', 'staff', 'shield', 'breastplate', 'cloak', 'boots', 'amulet', 'ring', 'seal', 'tome', 'aura'];
const HYDRA_TEST_SET = { crown: 3, scepter: 2, staff: 1, shield: 1, breastplate: 1, cloak: 1, boots: 1, amulet: 1, ring: 1, seal: 1, tome: 1, aura: 1 };
const HYDRA_ITEMS_OFF = true;   // HY-OFF 19.11 (Дрон): вещи и сеты HydraNFT убраны из игры
const HYDRA_ITEM_GRANT = {};   // Дрон 03.11: бесплатных тестовых HydraNFT больше нет (было Олег, Дрон)   // тест без кошелька: Олег, Дрон
const HYDRA_HW = new Set(['breastplate', 'cloak', 'boots', 'crown']);   // LTEQ-SLOT 19.11: + кожаный сет lt:<вещь>:<сорт> (виден другим лордам после перезапуска мира)
let kgHydra = {}, kgHydraAt = 0, kgHydraMt = -1;
function kgHydraOf(id) {
  const t = Date.now();
  if (t - kgHydraAt >= 5000) {
    kgHydraAt = t;
    let mt = 0; try { mt = fs.statSync(KG_HYDRA_FILE).mtimeMs; } catch (_) {}
    if (mt !== kgHydraMt) {
      kgHydraMt = mt;
      if (!mt) kgHydra = {};
      else { try { const v = JSON.parse(fs.readFileSync(KG_HYDRA_FILE, 'utf8')); if (v && typeof v === 'object') { kgHydra = v; console.log('[zbt] держателей вещей Hydra: ' + Object.keys(v).length); } } catch (e) { console.error('[zbt] список вещей Hydra не прочитан, действует прежний:', e && e.message); } }
    }
  }
  if (ALT_MAIN[String(id)]) id = ALT_MAIN[String(id)];   // Дрон 13.11: на второго персонажа действуют все HydraNFT основного
  const r = kgHydra[String(id)], g = HYDRA_ITEM_GRANT[String(id)], items = {};
  for (const ty of HYDRA_ITEMS_OFF ? [] : HYDRA_TYPES) { const n = Math.max(Math.floor(Number(r?.i?.[ty]) || 0), g?.[ty] || 0); if (n > 0) items[ty] = n; }   // HY-OFF 19.11 (Дрон): вещей Hydra в игре нет, число n остаётся
  return { items, n: r && Number.isFinite(Number(r.n)) ? Math.max(0, Math.floor(Number(r.n))) : null };
}
// Реликтовые NFT Crownville 1.0 (Олег 13.10): файл zbt-relics.json — { "<tg id>": ["sword"|"shield", ...] }, перечитывается сам.
const KG_RELICS_FILE = process.env.KINGDOMS_RELICS_FILE || (KG_DIR + '/zbt-relics.json');
let kgRelics = {}, kgRelicsAt = 0, kgRelicsMt = -1;
// Олег 17.11: Факел Порядка — держатель в Crownville 1.0 (3 место оброка). Файл zbt-torch.json { "<tg id>": 1 } кладёт torch-live.mjs с 46.
const KG_TORCH_FILE = KG_DIR + '/zbt-torch.json';
let kgTorch = {}, kgTorchAt = 0, kgTorchMt = -1;
function kgTorchOf(id) {
  const t = Date.now();
  if (t - kgTorchAt >= 5000) {
    kgTorchAt = t; let mt = 0; try { mt = fs.statSync(KG_TORCH_FILE).mtimeMs; } catch (_) {}
    if (mt !== kgTorchMt) { kgTorchMt = mt; if (!mt) kgTorch = {}; else { try { const v = JSON.parse(fs.readFileSync(KG_TORCH_FILE, 'utf8')); if (v && typeof v === 'object') kgTorch = v; } catch (e) { console.error('[zbt] zbt-torch.json', e.message); } } }
  }
  return !!kgTorch[String(id)];
}
function kgRelicOf(id) {
  const t = Date.now();
  if (t - kgRelicsAt >= 5000) {
    kgRelicsAt = t;
    let mt = 0; try { mt = fs.statSync(KG_RELICS_FILE).mtimeMs; } catch (_) {}
    if (mt !== kgRelicsMt) {
      kgRelicsMt = mt;
      if (!mt) kgRelics = {};
      else { try { const v = JSON.parse(fs.readFileSync(KG_RELICS_FILE, 'utf8')); if (v && typeof v === 'object') { kgRelics = v; console.log('[zbt] держателей реликтов: ' + Object.keys(v).length); } } catch (e) { console.error('[zbt] список реликтов не прочитан, действует прежний:', e && e.message); } }
    }
  }
  if (ALT_MAIN[String(id)]) { const m = kgRelics[ALT_MAIN[String(id)]]; return Array.isArray(m) && m.includes('sword') ? ['sword'] : []; }   // Дрон 13.11: второму персонажу — NFT-меч основного
  const r = kgRelics[String(id)];
  return [...(Array.isArray(r) ? r.filter((x) => x === 'sword' || x === 'shield') : []), ...(kgTorchOf(id) ? ['torch'] : [])];   // Олег 17.11: + Факел Порядка К1.0
}
// Дрон 02.11: пришедшие по реферальной ссылке — файл ref-gifts.json { "<tg id>": "<id пригласившего>" } (пишет zbt-sync.sh на 46), перечитывается сам.
const KG_REF_FILE = KG_DIR + '/ref-gifts.json';
let kgRef = {}, kgRefAt = 0, kgRefMt = -1;
function kgRefOf(id) {
  const t = Date.now();
  if (t - kgRefAt >= 5000) {
    kgRefAt = t;
    let mt = 0; try { mt = fs.statSync(KG_REF_FILE).mtimeMs; } catch (_) {}
    if (mt !== kgRefMt) { kgRefMt = mt; if (!mt) kgRef = {}; else { try { const v = JSON.parse(fs.readFileSync(KG_REF_FILE, 'utf8')); if (v && typeof v === 'object') kgRef = v; } catch (e) { console.error('[zbt] список рефералов не прочитан:', e && e.message); } } }
  }
  const r = kgRef[String(id)];
  return r ? String(r) : null;
}
function kgDev(id) { return KG_ALLOW.includes(String(id)); }
// Дрон 02.11 (лошадь): разработчики видят на карте всех лордов онлайн и после обнуления (KINGDOMS_NO_DEV не снимает)
const KG_MAP_ALL = ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'];
const KG_NO_NICK = new Set(['446223925']);   // HIDE-KILL 04.12 (Дрон): его имя в ударах и гибели другим не уходит — «Лорд»
function kgMapAll(id) { return kgDev(id) || KG_MAP_ALL.includes(String(id)) || KG_MAP_ALL.includes(ALT_MAIN[String(id)] || ''); }   // Дрон 13.11: твин админа видит карту, как основной
// Открытие мира для всех (релиз 31.10.2026): WORLD_OPEN=1 в mp.env, вход любому настоящему Telegram-id; паки/реликты/NFT дают свои бонусы,
// как раньше (kgPackOf/kgPacksOf/kgRelicOf читают zbt-players.json и zbt-relics.json независимо от доступа).
const WORLD_OPEN = process.env.WORLD_OPEN === '1';
// Claude 23.11.2026 (владелец): заблокированные tg id. 973357497 — угнанный аккаунт Lidiya, прогресс перенесён на 9194054219.
// Вход, API мира, CROWN, чат, профиль — отказ (kgAllowed=false, подпись initData не принимается). Ещё id: BANNED_IDS=a,b в mp.env
const KG_BANNED = new Set(['973357497', ...String(process.env.BANNED_IDS || '').split(',').map((s) => s.trim()).filter(Boolean)]);
function kgBanned(id) { return KG_BANNED.has(String(id)); }
function kgAllowed(id) { if (kgBanned(id)) return false; return kgDev(id) || (WORLD_OPEN && /^[0-9]{3,20}$/.test(String(id))) || kgPlayers().has(String(id)); }

let kgWorld = null;
let kgGeoMod = null; import('./quests-geo.mjs').then((m) => { kgGeoMod = m; }).catch((e) => console.error('[mp] quests-geo', e && e.message));   // Дрон 23.10: гектар под декором
let ce = null;   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений
let qMod = null;   // Джарвис 17.10 (квесты): модуль квестов и кланов (quests.mjs), грузится ниже рядом с «Новыми Землями»
function kgLoad() {
  if (kgWorld) return kgWorld;
  try { kgWorld = JSON.parse(fs.readFileSync(KG_FILE, 'utf8')); } catch (_) { kgWorld = null; }
  if (!kgWorld || !Array.isArray(kgWorld.tiles) || kgWorld.tiles.length !== KG_W * KG_H) {
    kgWorld = { w: KG_W, h: KG_H, tiles: Array.from({ length: KG_W * KG_H }, () => ({ o: null, l: 0, n: '' })), players: {}, builds: [], updated: Date.now() };
  }
  if (!kgWorld.players) kgWorld.players = {};
  if (!Array.isArray(kgWorld.builds)) kgWorld.builds = [];   // персистентные постройки общего мира
  return kgWorld;
}
// Олег 30.09 (стресс-тест): общий потолок 3000 с вытеснением сносил ЧУЖИЕ постройки. Теперь лимит на игрока,
// а общий потолок — жёсткий (новые не принимаются), старые никогда не удаляются.
const KG_BUILD_MAX = 60000;
const KG_BUILD_PER_PLAYER = 600;
// Применить операцию с постройкой (add/update/remove/clear). Постройки видны всем и переживают перезаход.
// Олег 12.10: постройка на шаре — точка (d, единичный вектор) и поворот (q, кватернион); по ним её видят все лорды.
function kgBuildSphere(rec, b) {
  const ok = (a, n) => Array.isArray(a) && a.length === n && a.every((v) => Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 1.001);
  if (ok(b.d, 3)) rec.d = b.d.map((v) => Math.round(Number(v) * 1e5) / 1e5);
  if (ok(b.q, 4)) rec.q = b.q.map((v) => Math.round(Number(v) * 1e4) / 1e4);
}
function kgBuild(id, op, b) {
  const w = kgLoad(); b = b || {};
  if (op === 'add') {
    const bid = String(b.bid || '');
    if (!bid) return { ok: false, error: 'bad_build' };
    const rec = {
      bid, o: String(id), kind: String(b.kind || 'model').slice(0, 16), key: String(b.key || '').slice(0, 48),
      x: Number(b.x) || 0, z: Number(b.z) || 0, yaw: Number(b.yaw) || 0,
      s: Math.max(0.1, Math.min(10, Number(b.s) || 1)),
    };
    kgBuildSphere(rec, b);
    const i = w.builds.findIndex((x) => x.bid === bid);
    if (i >= 0) w.builds[i] = rec;
    else {
      let mine = 0; for (const x of w.builds) if (x.o === rec.o) mine++;
      if (mine >= KG_BUILD_PER_PLAYER) return { ok: false, error: 'build_limit' };
      if (w.builds.length >= KG_BUILD_MAX) return { ok: false, error: 'world_full' };
      w.builds.push(rec);
    }
    kgBuildsBump('add', rec); kgSave(); return { ok: true };
  }
  if (op === 'update') {
    const i = w.builds.findIndex((x) => x.bid === String(b.bid || ''));
    if (i < 0) return { ok: false, error: 'not_found' };
    const r = w.builds[i];
    if (b.x != null) r.x = Number(b.x) || 0;
    if (b.z != null) r.z = Number(b.z) || 0;
    if (b.yaw != null) r.yaw = Number(b.yaw) || 0;
    if (b.s != null) r.s = Math.max(0.1, Math.min(10, Number(b.s) || 1));
    kgBuildSphere(r, b);
    kgBuildsBump('add', r); kgSave(); return { ok: true };
  }
  if (op === 'remove') {
    const bid = String(b.bid || '');
    const i = w.builds.findIndex((x) => x.bid === bid);
    if (i >= 0) { w.builds.splice(i, 1); kgBuildsBump('rm', { bid }); kgSave(); }
    return { ok: true };
  }
  // Олег 12.10: «очистить» убирает только свои постройки — чужие теперь видны всем и не должны пропадать.
  if (op === 'clear') {
    const mine = w.builds.filter((x) => x.o === String(id));
    if (mine.length) { w.builds = w.builds.filter((x) => x.o !== String(id)); for (const x of mine) kgBuildsBump('rm', { bid: x.bid }); kgSave(); }
    return { ok: true };
  }
  return { ok: false, error: 'bad_op' };
}
// Версия списка построек: /kingdoms/state отдаёт постройки только если у клиента старая версия.
// Журнал изменений построек (в памяти, последние 20000): клиенту с версией bv шлём только изменения после неё.
const kgBuildLog = [];
const kgBuildView = (b) => ({ bid: b.bid, kind: b.kind, key: b.key, x: b.x, z: b.z, yaw: b.yaw, s: b.s, o: b.o, ...(b.d ? { d: b.d, q: b.q } : {}) });
function kgBuildsBump(op, b) {
  const w = kgLoad(); w.buildsV = (Number(w.buildsV) || 0) + 1;
  kgBuildLog.push({ v: w.buildsV, op, b: b ? kgBuildView(b) : null });
  if (kgBuildLog.length > 20000) kgBuildLog.splice(0, kgBuildLog.length - 20000);
}
let kgDirty = false;
function kgSave() { kgDirty = true; if (kgWorld) kgWorld.updated = Date.now(); }
setInterval(() => { if (!kgDirty || !kgWorld) return; try { fs.mkdirSync(KG_DIR, { recursive: true }); fs.writeFileSync(KG_FILE, JSON.stringify(kgWorld)); kgDirty = false; } catch (_) {} }, 3000);

function kgPlayer(id, name) {
  const w = kgLoad(); let p = w.players[id];
  if (!p) { p = w.players[id] = { name: name || 'Лорд', ts: Date.now(), raidTs: 0 }; kgSave(); }
  if (name && p.name !== name) { p.name = name; kgSave(); }
  return p;
}
// Олег 12.10: пассивный доход с клеток старого прототипа «Королевств» (+1 и +4 за уровень клетки в минуту) выключен — золото только из игры.
const KG_PASSIVE_INCOME = false;
function kgIncomeRate(id) { if (!KG_PASSIVE_INCOME) return 0; const w = kgLoad(); let r = 0; for (const t of w.tiles) if (t.o != null && String(t.o) === String(id)) r += 1 + t.l * 4; return r; }
// Живое присутствие: лорды видят друг друга в одном мире (async, без привязки по времени).
// Позицию храним в игроке (эфемерно, на диск не жмём — фильтруем по свежести seen).
const KG_ONLINE_MS = 15000;
// Шар-планета (стейдж, Олег 28.09): поза 3D (x,y,z + «вперёд» f), модель героя m, когда стрелял
// (shotAgo, с), свой купол (с TTL, переживает выход) и список, кого лорд пускает под купол (allow).
const kgNum = (v, lim = 1e6) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-lim, Math.min(lim, n)) : 0; };
// Олег 30.09 (стресс-тест): раньше каждый ответ содержал ВСЕХ игроков (107 КБ при 500) — сервер упирался в ~420 зап/с.
// Теперь: индекс онлайн-игроков + радиус видимости + потолок ближайших.
const KG_VIEW_R = 900, KG_VIEW_MAX = 60;
const kgOnlineIds = new Set();
// PVP-FALL 25.12: павший лорд не стоит в мире и удары по нему (и по питомцу) не проходят. p.down — поза «пал» (hp 0 или гибель записана, а новой позы нет).
const kgFellAt = new Map(), kgPendAt = new Map(), PVP_FELL_MS = 2000, PVP_FELL_GAP = 10000, KG_FL_MS = 60000, KG_PEND_MS = 20000;
function kgFell(id) {
  id = String(id); const p = kgLoad().players[id], now = Date.now();
  if (now - (kgFellAt.get(id) || 0) < PVP_FELL_GAP) return;   // строку гибели шлёт клиент: подделкой каждой позой неуязвимым не стать
  if (p) p.down = 1;
  if (kgFellAt.size > 5000) kgFellAt.clear();
  kgFellAt.set(id, now);
  kgHitQ.delete(id);   // недошедшие удары не догоняют возродившегося на базе
}
/** Гибель без игрока (СТАНД) клиент ещё не принял: первые позы идут со старого места — не показываем их (не дольше KG_PEND_MS) и один раз разрешаем прыжок домой. */
function kgFellPending(id) {
  const r = twinFsr(id).fsr;
  if (!r || !r.died) return false;
  let x = kgPendAt.get(id);
  if (!x || x.k !== r.k) { if (kgPendAt.size > 5000) kgPendAt.clear(); kgPendAt.set(id, x = { k: r.k, at: Date.now() }); hbPermit(id, 'stay-death', 30000); }
  return Date.now() - x.at < KG_PEND_MS;
}
const kgAllowAt = new Map(), kgAllowBack = new Map();   // PVP4 20.11: когда лорд слал allow; сохранённый список — вернуть клиенту (alw)
const kgVsSaved = new Map();   // SHIPSYNC: что уже записано на диск о судне лорда
/** BRAIN-1b W-7: купол из позы принимается, только если (1) это тот же купол, что уже стоит; (2) купол новичка — не дальше KG_DOME_AR
 * от зала своего поместья (p.es.h) или своей площадки (p.np); (3) лорд сам стоит в нём (купол ставит герой — центр под ним). Слово «где угодно» не проходит. */
const KG_DOME_AR = 150;
function kgDomeOk(id, p, nd) {
  const o = p.dome;
  if (o && o.defId === nd.defId && !!o.nb === !!nd.nb && Math.abs(o.s - nd.s) < 1e-3 && Math.abs(o.x - nd.x) < 0.5 && Math.abs(o.y - nd.y) < 0.5 && Math.abs(o.z - nd.z) < 0.5) return true;   // тот же купол (координаты — с запасом на округление клиента)
  const u = [Number(nd.x) / KG_PLANET_R, Number(nd.y) / KG_PLANET_R, Number(nd.z) / KG_PLANET_R];
  if (nd.nb) for (const a of [p.es && p.es.h, p.np]) { if (Array.isArray(a) && a.length === 3 && kgArc(u, a) <= KG_DOME_AR) return true; }
  if (p.y == null) return false;
  return Math.hypot((p.x || 0) - nd.x, (p.y || 0) - nd.y, (p.z || 0) - nd.z) <= Math.max((PVP_DOME_R[nd.defId] || 58) * (Number(nd.s) || 1) + 40, 150);
}
function kgPose(id, name, x, z, yaw, d) {
  const p = kgPlayer(id, name);
  kgOnlineIds.add(String(id));
  p.x = Number(x) || 0; p.z = Number(z) || 0; p.yaw = Number(yaw) || 0; p.seen = Date.now();
  d = d || {};
  if (d.y != null) {
    p.y = kgNum(d.y);
    p.f = [kgNum(d.fx, 2), kgNum(d.fy, 2), kgNum(d.fz, 2)];
    p.m = String(d.m || '').slice(0, 40);
    p.shotAt = Date.now() - Math.max(0, Math.min(3600, Number(d.shotAgo) || 3600)) * 1000;
    if (Array.isArray(d.allow)) {   // PVP4 20.11: первая поза после входа шлёт allow:[] — сохранённый список не затираем, а отдаём клиенту (alw)
      const a = d.allow.map((v) => String(v).slice(0, 20)).filter(Boolean).slice(0, 30), now = Date.now(), ss = kgAllowAt.get(String(id));
      const st = !ss || now - ss.l > 60000 ? now : ss.s;
      if (kgAllowAt.size > 20000) kgAllowAt.clear();
      kgAllowAt.set(String(id), { s: st, l: now });
      if (!a.length && now - st < 10000 && (p.allow || []).length) kgAllowBack.set(String(id), p.allow);
      else if (JSON.stringify(a) !== JSON.stringify(p.allow || [])) { p.allow = a; kgSave(); }
    }
    // Лошадь без седока (Дрон 29.09): направление/«вперёд»/уровень — видна всем, эфемерно.
    const h = d.h;
    p.h = (h && typeof h === 'object' && Array.isArray(h.d) && h.d.length === 3 && Array.isArray(h.f) && h.f.length === 3)
      ? { d: h.d.map((v) => kgNum(v, 4)), f: h.f.map((v) => kgNum(v, 4)), l: Math.max(1, Math.min(9999, Math.floor(Number(h.l) || 1))),
          r: h.r ? 1 : 0, dn: h.dn ? 1 : 0, hp: Math.max(0, Math.round(kgNum(h.hp, 1e5))), mx: Math.max(1, Math.round(kgNum(h.mx, 1e5)) || 1), df: Math.max(0, Math.round(kgNum(h.df, 1e4))), bs: h.bs ? 1 : 0,
          sn: h.sn === 'stallion' || h.sn === 'royal' || h.sn === 'king' || h.sn === 'spirit' ? h.sn : 0 } : null;   // Дрон 05.10: облик ишака виден всем
    // Дрон 22.10: телега лорда видна всем (место, «вперёд», модель 1–3 ур., мешков 0–100, в упряжке) — эфемерно.
    const wg = d.wg;
    p.wg = (wg && typeof wg === 'object' && Array.isArray(wg.d) && wg.d.length === 3 && Array.isArray(wg.f) && wg.f.length === 3)
      ? { d: wg.d.map((v) => kgNum(v, 4)), f: wg.f.map((v) => kgNum(v, 4)), c: wg.c === 3 ? 3 : wg.c === 2 ? 2 : 1, s: Math.max(0, Math.min(100, Math.round(kgNum(wg.s, 100)))), ...(wg.h ? { h: 1 } : {}) } : null;
    // SHIPSYNC 10.11: судно лорда (лодка/ладья/когг/каракка/каравелла: у причала, на стоянке, под парусом) видно всем.
    // Раньше судно жило только в клиенте хозяина (localStorage), другие его не видели вообще. На стоянке хранится (kingdoms.json),
    // под парусом (s:1) — эфемерно. vs:null — судна нет; поле не пришло (старый клиент) — прежнее не трогаем.
    if (d.vs !== undefined) {
      const vs = d.vs;
      const nv = (vs && typeof vs === 'object' && SHIP_TYPES.includes(vs.t) && Array.isArray(vs.d) && vs.d.length === 3 && Array.isArray(vs.f) && vs.f.length === 3
        && vs.d.every((v) => Number.isFinite(Number(v))) && vs.f.every((v) => Number.isFinite(Number(v))))
        ? { t: vs.t, d: vs.d.map((v) => Math.round(kgNum(v, 2) * 1e5) / 1e5), f: vs.f.map((v) => Math.round(kgNum(v, 2) * 1e5) / 1e5), ...(vs.s ? { s: 1 } : {}), ...(typeof vs.h === 'string' && vs.h ? { h: vs.h.slice(0, 40) } : {}) } : null;
      p.vs = nv;
      if (!nv || !nv.s) {   // на стоянке — на диск (один раз на смену места); под парусом — только в память
        const k = nv ? JSON.stringify([nv.t, nv.d, nv.f, nv.h || '']) : '';
        if (kgVsSaved.get(String(id)) !== k) { kgVsSaved.set(String(id), k); kgSave(); }
      }
    }
    // Дрон 04.10: визуальные эффекты видны всем — надетое (оружие в руке, броня на спине, горение HydraNFT)
    // и выстрелы/взмахи (sh: [время клиента, тип, направление]) — эфемерно, только картинка, урон не считается.
    const g = d.g;
    p.g = (g && typeof g === 'object') ? {
      w: g.w ? String(g.w).slice(0, 40) : null, ws: Math.max(0.01, Math.min(20, Number(g.ws) || 1)),
      wr: Array.isArray(g.wr) && g.wr.length === 3 ? g.wr.map((v) => kgNum(v, 360)) : [0, 0, 0], wg: kgNum(g.wg, 5), lh: g.lh ? 1 : 0,
      b: g.b ? String(g.b).slice(0, 40) : null, hy: Math.max(0, Math.min(100, Math.floor(Number(g.hy) || 0))), ...(g.hf ? { hf: Math.max(1, Math.min(10, Math.floor(Number(g.hf) || 1))) } : {}), bow: g.bow ? 1 : 0, rg: g.rg ? 1 : 0, ...(g.ns ? { ns: 1 } : {}), ...sgcPose(id, g), ...(Array.isArray(g.hw) ? { hw: g.hw.map(String).filter((x) => HYDRA_HW.has(x) || /^lt:(cap|coat|glv|boot|shl):[1-4](:(knt|stl|chn|lth|rlt))?$/.test(x)).slice(0, 8) } : {}) } : null;
    if (Array.isArray(d.sh) && d.sh.length) {
      const now = Date.now();
      const keep = (p.sh || []).filter((s) => now - s.at < 3000);
      for (const s of d.sh.slice(0, 8)) {
        if (!Array.isArray(s) || s.length !== 5) continue;
        keep.push({ at: now, s: [kgNum(s[0], 1e14), String(s[1]).slice(0, 1), kgNum(s[2], 2), kgNum(s[3], 2), kgNum(s[4], 2)] });
      }
      p.sh = keep.slice(-16);
    }
    // Дрон 16.10: с кем лорд сейчас бьётся (ft: точка цели на шаре + id лорда, если это PvP) — видно всем рядом, эфемерно.
    p.cf = Math.max(0, Math.min(999, Math.floor(Number(d.cf) || 0)));   // Дрон 02.11: пещера материка и этаж (0 — поверхность)
    const ft = d.ft;
    p.ft = (ft && typeof ft === 'object' && Array.isArray(ft.d) && ft.d.length === 3 && ft.d.every((v) => Number.isFinite(Number(v))))
      ? { d: ft.d.map((v) => Math.round(kgNum(v, 1e4) * 100) / 100), l: ft.l ? String(ft.l).slice(0, 20) : '', at: Date.now() } : null;
    // Дрон 29.09 (PvP): здоровье лорда — видно атакующему.
    p.down = d.hp !== undefined && Number(d.hp) <= 0 ? 1 : 0;   // PVP-FALL
    p.hp = Math.max(0, Math.round(kgNum(d.hp, 1e5))); p.mhp = Math.max(1, Math.round(kgNum(d.mhp, 1e5)) || 1);
    if (d.pw && typeof d.pw === 'object') { const w = d.pw; p.a = Math.max(1, Math.round(kgNum(w.a, 1e5))); p.pa = Math.max(1, Math.round(kgNum(w.pa, 1e5))); p.fi = Math.max(0.2, Math.min(5, kgNum(w.fi, 5))); p.df = Math.max(0, Math.round(kgNum(w.df, 1e5))); sgcPw(id, p); }   // Дрон 08.11: сила лорда — его двойнику для боя (twin.mjs)
    p.fv = d.fv && nlMod && nlMod.nlFerryOn && nlMod.nlFerryOn(id) ? 1 : 0;   // Claude 16.10 (паром): «на пароме» — только по записи сервера о рейсе (проверка скорости позы в квестах его пропускает)
    const dm = d.dome;
    if (dm && typeof dm === 'object' && Number(dm.exp) > Date.now()) {
      // Олег 14.10: купол новичка (nb) — 74 ч с первой установки земли на материке, один раз на лорда (метка nbd).
      const nd = { defId: String(dm.defId || '').slice(0, 24), x: kgNum(dm.x), y: kgNum(dm.y), z: kgNum(dm.z), s: Math.max(0.1, Math.min(10, Number(dm.s) || 1)), exp: Math.min(Number(dm.exp), dm.nb ? Math.max((p.nbd || Date.now()) + 74 * 3600 * 1000, kgPaidDome(id)) : Date.now() + 24 * 3600 * 1000) };   // DOME-PAID: купол новичка держится и весь купленный срок   // BRAIN-1b W-7: обычный купол — не дольше суток (самый долгий в игре — Городской, 24 ч; было 48 ч)
      if (dm.nb) nd.nb = 1;
      if (!kgDomeOk(id, p, nd)) kgAbuseLog('dome', id, { defId: nd.defId, x: Math.round(nd.x), y: Math.round(nd.y), z: Math.round(nd.z), s: nd.s, ...(nd.nb ? { nb: 1 } : {}) });   // BRAIN-1b W-7: чужое место на слово — купол не принимается, журнал hero-abuse
      else { if (dm.nb && !p.nbd) p.nbd = Date.now(); if (JSON.stringify(nd) !== JSON.stringify(p.dome || null)) { p.dome = nd; kgSave(); } }   // BRAIN-1b W-7: купол принимается, только если он тот же, что стоит, купол новичка над своей землёй/площадкой или лорд сам стоит в нём (kgDomeOk)
    } else if (d.dome === null && p.dome) { p.dome = null; kgSave(); }
    // Дрон 04.10: квадрат-склад Острова Нубов виден всем (и когда хозяин офлайн) — направление на шаре, персист.
    if (Array.isArray(d.np) && d.np.length === 3 && d.np.every((v) => Number.isFinite(Number(v)))) {
      const np = d.np.map((v) => Math.round(kgNum(v, 1) * 1e5) / 1e5);
      if (JSON.stringify(np) !== JSON.stringify(p.np || null)) { p.np = np; kgSave(); }
    } else if (d.np === null && p.np) { delete p.np; kgSave(); }
    { const ny = Math.round((Number(d.ny) || 0) * 10) / 10 % 360; if (Number.isFinite(ny) && ny !== (p.ny || 0)) { if (ny) p.ny = ny; else delete p.ny; kgSave(); } }   // Дрон 02.11: поворот квадрата из редактора
    // Дрон 14.10 (3): сколько ресурсов лежит на квадрате (брёвна, камень/руда, еда) — над квадратом видно всем.
    if (Array.isArray(d.nr) && d.nr.length === 3 && d.nr.every((v) => Number.isFinite(Number(v)))) {
      const nr = d.nr.map((v) => Math.max(0, Math.min(1e9, Math.floor(Number(v)))));
      if (JSON.stringify(nr) !== JSON.stringify(p.nr || null)) { p.nr = nr; kgSave(); }
    } else if (d.nr === null && p.nr) { delete p.nr; kgSave(); }
    // Дрон 29.10: уровень склада-квадрата (1…5) — от него вид квадрата и прочность двери, видно всем
    if (d.sl != null) { const sl = Math.max(1, Math.min(5, Math.floor(Number(d.sl) || 1))); if (p.sl !== sl) { p.sl = sl; kgSave(); } }
  }
}
// Дрон 03.11 (4): «Игроки» — лорды вокруг того, за кем смотрит админ (KG_MAP_ALL); было kgDev — после обнуления (KINGDOMS_NO_DEV) пусто, и самого игрока не было видно
function kgOthers(id, from, eye) {
  const w = kgLoad(); const now = Date.now(); const out = [];
  const me0 = w.players[String(id)];
  const me = from && w.players[from] && w.players[from].y != null ? w.players[from] : me0;   // Дрон 03.11: «Игроки» — разработчик видит лордов вокруг того, за кем смотрит
  const my = eye || (me && me.y != null ? [Number(me.x) || 0, Number(me.y) || 0, Number(me.z) || 0] : null);   // ЭФИР 14.12: зритель эфира видит лордов вокруг ведущих
  const near = [];
  for (const pid of kgOnlineIds) {
    const p = w.players[pid];
    if (!p || !p.seen || now - p.seen > KG_ONLINE_MS) { kgOnlineIds.delete(pid); continue; }
    if (pid === String(id)) continue;
    if (p.down) continue;   // PVP-FALL: павший (и его питомец, телега) из мира убран — остаётся только тело
    if (me && ((p.cf || 0) > 0 || (me.cf || 0) > 0)) continue;   // Дрон 07.11: пещера личная — в пещере не видно других лордов и тебя не видно (было: лорды своего этажа)
    let d2 = 0;
    if (my && p.y != null) {
      const dx = (p.x || 0) - my[0], dy = (p.y || 0) - my[1], dz = (p.z || 0) - my[2];
      d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > KG_VIEW_R * KG_VIEW_R) continue;
    }
    near.push([d2, pid]);
  }
  if (near.length > KG_VIEW_MAX) { near.sort((a, b) => a[0] - b[0]); near.length = KG_VIEW_MAX; }
  for (const [, pid] of near) {
    const p = w.players[pid];
    const o = { id: String(pid), name: p.name || 'Лорд', x: p.x || 0, z: p.z || 0, yaw: p.yaw || 0 };
    { const fl = kgFellAt.get(String(pid)); if (fl && now - fl < KG_FL_MS) o.fl = fl; }   // PVP-FALL: клиент пересоздаёт аватар — без прежнего прогноза ХП и цели
    if (p.y != null) { o.pt = p.seen; o.pa = now - p.seen; o.y = p.y; o.f = p.f || [0, 0, 1]; o.m = p.m || ''; o.shotAgo = Math.round((now - (p.shotAt || 0)) / 1000); o.allow = p.allow || []; o.h = p.h || null; if (p.wg) o.wg = p.wg; o.hp = p.hp; o.mhp = p.mhp; if (p.g) o.g = p.g; if (p.ft && now - p.ft.at < 3000) o.ft = { d: p.ft.d, l: p.ft.l }; if (p.sh && p.sh.length) { const sh = p.sh.filter((s) => now - s.at < 3000).map((s) => s.s); if (sh.length) o.sh = sh; } }
    { const sy = kgSayMap.get(String(pid)); if (sy) { if (sy.until > now) o.say = sy.t; else kgSayMap.delete(String(pid)); } }   // Олег 13.10 (26): «Письмо»
    out.push(o);
  }
  return out;
}
// SHIPSYNC 10.11: суда лордов рядом с тем, кто спрашивает (по месту СУДНА, а не лорда: стоянка видна и когда хозяин далеко или не в сети).
// Хозяин не в сети — судно считается стоящим (s убирается). До KG_VIEW_R от спрашивающего, не больше 40 ближайших.
function kgVessels(id) {
  const w = kgLoad(); const now = Date.now(); const me = w.players[String(id)];
  if (!me || me.y == null) return [];
  const R = 2400, mx = Number(me.x) || 0, my = Number(me.y) || 0, mz = Number(me.z) || 0, out = [];
  if ((me.cf || 0) > 0) return out;
  for (const pid in w.players) {
    const p = w.players[pid];
    if (!p || !p.vs || pid === String(id)) continue;
    const dx = p.vs.d[0] * R - mx, dy = p.vs.d[1] * R - my, dz = p.vs.d[2] * R - mz, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > KG_VIEW_R * KG_VIEW_R) continue;
    const on = kgOnlineIds.has(pid) && p.seen && now - p.seen <= KG_ONLINE_MS;
    out.push([d2, { o: pid, t: p.vs.t, d: p.vs.d, f: p.vs.f, ...(on && p.vs.s ? { s: 1 } : {}), ...(p.vs.h ? { h: p.vs.h } : {}) }]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.slice(0, 40).map((x) => x[1]);
}
// Дрон 14.10 (53): на карту — все лорды онлайн (без ограничения дальности), только позиция и ник. Дрон 16.10 (позже): снова только разработчикам (kgDev), игроки видят лордов только рядом (kgOthers, KG_VIEW_R).
function kgOnlineAll(id) {
  const w = kgLoad(); const now = Date.now(); const out = [];
  for (const pid of kgOnlineIds) {
    const p = w.players[pid];
    if (!p || !p.seen || now - p.seen > KG_ONLINE_MS || pid === String(id) || p.y == null) continue;
    out.push({ id: String(pid), name: p.name || 'Лорд', x: p.x || 0, y: p.y, z: p.z || 0 });
  }
  // Дрон 13.11: основной и твин (ALT_CHARS) в сети не бывают одновременно — каждому на карте второй, где он остался
  const sib = ALT_CHARS[String(id)] || ALT_MAIN[String(id)];
  if (sib && !out.some((o) => o.id === sib)) { const p = w.players[sib]; if (p && p.y != null) out.push({ id: sib, name: '🪞 ' + (p.name || 'Лорд'), x: p.x || 0, y: p.y, z: p.z || 0 }); }
  return out;
}
// Дрон 03.11: список «Игроки» у админов — все лорды со статусом: on — играет сам, tw — за него ходит двойник, off — не в сети
function kgAllLords(id) {
  const w = kgLoad(); const now = Date.now(); const out = [];
  for (const [pid, p] of Object.entries(w.players)) {
    if (!p || pid === String(id) || p.y == null) continue;
    const st = twinOn(pid) ? 'tw' : (kgOnlineIds.has(pid) && p.seen && now - p.seen <= KG_ONLINE_MS ? 'on' : 'off');
    out.push({ id: String(pid), name: p.name || 'Лорд', x: p.x || 0, y: p.y, z: p.z || 0, st, seen: p.seen || 0 });
  }
  return out;
}
// DOME-PAID 01.12 (Дрон ← AnykeyAM: «купол куплен, а в игре не действует»): купленный у Хозяйственника купол (nl shieldUntil) — купол над своей землёй до конца срока
const kgPaidDome = (id) => { try { return nlMod && nlMod.nlShieldUntil ? nlMod.nlShieldUntil(id) : 0; } catch (_) { return 0; } };
// Купола всех лордов на шаре (и офлайн — купол держится по времени) + их allow-списки.
function kgDomes(id) {
  const w = kgLoad(); const now = Date.now(); const out = [];
  const me = id != null ? w.players[String(id)] : null;
  const my = me && me.y != null ? [Number(me.x) || 0, Number(me.y) || 0, Number(me.z) || 0] : null;
  const R2 = (KG_VIEW_R + 200) * (KG_VIEW_R + 200);
  for (const pid in w.players) {
    const p = w.players[pid];
    if (!p || !p.dome || (!(p.dome.exp > now) && !(p.dome.nb && String(pid) === String(id)))) continue;   // свой истёкший купол новичка отдаём хозяину: клиент снимет его по сроку сервера
    if (my && String(pid) !== String(id)) {
      const dx = (p.dome.x || 0) - my[0], dy = (p.dome.y || 0) - my[1], dz = (p.dome.z || 0) - my[2];
      if (dx * dx + dy * dy + dz * dz > R2) continue;
    }
    out.push({ o: String(pid), ...p.dome, allow: [...(p.allow || []), ...(raidAllow(id, pid) ? [String(id)] : [])] });   // hydra3 30.10: мечник-реликт входит под купол новичка
  }
  if (me && me.es && Array.isArray(me.es.h) && me.es.h.length === 3) {   // DOME-PAID: свой купленный купол — хозяину как купол новичка с купленным сроком (клиент поставит и пришлёт позой)
    const pu = kgPaidDome(id);
    if (pu > now) {
      const i = out.findIndex((r) => r.o === String(id) && r.nb), h = me.es.h;
      const base = i >= 0 ? out[i] : { o: String(id), defId: 'dome_l', x: h[0] * KG_PLANET_R, y: h[1] * KG_PLANET_R, z: h[2] * KG_PLANET_R, s: 1, allow: [...(me.allow || [])] };
      const rec = { ...base, nb: 1, exp: Math.max(Number(base.exp) || 0, pu), ...(now >= (Number(me.nbd) || 0) + 74 * 3600 * 1000 ? { pd: 1 } : {}) };
      if (i >= 0) out[i] = rec; else out.push(rec);
    }
  }
  // Дрон 29.10 (3): купол после грабежа по границе участка (клиент строит его по форме участка): внутрь только хозяин, грабитель — пока лежит мешок
  try {
    for (const r of raidDomes()) {
      const p = w.players[r.o];
      if (!p || !Array.isArray(p.np)) continue;
      if (my && r.o !== String(id)) { const dx = p.np[0] * KG_PLANET_R - my[0], dy = p.np[1] * KG_PLANET_R - my[1], dz = p.np[2] * KG_PLANET_R - my[2]; if (dx * dx + dy * dy + dz * dz > R2) continue; }
      out.push({ o: r.o, rr: 1, defId: 'dome_l', x: p.np[0] * KG_PLANET_R, y: p.np[1] * KG_PLANET_R, z: p.np[2] * KG_PLANET_R, s: 1, exp: r.exp, allow: raidAllow(id, r.o) ? [String(id)] : [] });   // Дрон 29.10 (4): купол встаёт после 10 мин — внутрь только хозяин
    }
    for (const r of raidSwordDomes(id)) {   // hydra3 30.10: 24 ч после пробоя щита мечом — купол только для мечников
      const p = w.players[r.o];
      if (p && Array.isArray(p.np)) out.push({ o: r.o, rr: 1, defId: 'dome_l', x: p.np[0] * KG_PLANET_R, y: p.np[1] * KG_PLANET_R, z: p.np[2] * KG_PLANET_R, s: 1, exp: r.exp, allow: [] });
    }
  } catch (e) { console.error('[raid] domes', e && e.message); }
  return out;
}
// Квадраты-склады Острова Нубов всех лордов (кроме своего) с ником хозяина — только тем, кто рядом с островом.
const KG_PLOT_R = 500, KG_PLOT_MAX = 150;
function kgPlots(id) {
  const w = kgLoad(); const out = [];
  const me = w.players[String(id)];
  if (!me || me.y == null) return out;
  const l = Math.hypot(Number(me.x) || 0, Number(me.y) || 0, Number(me.z) || 0);
  if (l < 1) return out;
  const cosR = Math.cos(KG_PLOT_R / l);
  for (const pid in w.players) {
    const p = w.players[pid];
    if (!p || !Array.isArray(p.np) || pid === String(id)) continue;
    if ((p.np[0] * me.x + p.np[1] * me.y + p.np[2] * me.z) / l < cosR) continue;
    out.push({ o: String(pid), n: p.name || 'Лорд', d: p.np, sl: p.sl || 1, ...(p.ny ? { ny: p.ny } : {}), dr: raidDoorView(pid, p, String(id)), ...(raidDoorShield(pid) ? { rs: 1 } : {}), ...(raidGateView(pid, p) ? { fg: raidGateView(pid, p) } : {}), ...(Array.isArray(p.nr) ? { r: p.nr } : {}), ...(p.es && p.es.s && p.es.hl && kgHouseOnSq(p.es) ? { h: 1 } : {}) });
    if (out.length >= KG_PLOT_MAX) break;
  }
  return out;
}
// Дрон 04.10 (2): поместья видны всем — Ратуша (направление на шаре, поворот, уровень), добыча и склад; персист в игроке.
// Ратуша занимает землю вокруг себя (радиус растёт с уровнем): чужая Ратуша в занятой земле не принимается (esBad).
// Список отдаётся целиком, только когда у клиента старая версия (w.estV), — Ратуши на карте мира видят все.
const KG_EST_MAX = 500, KG_PLANET_R = 2400;
const kgEstR = (lv, s) => s ? 50 : 60 + 20 * Math.max(1, Math.min(6, Math.floor(Number(lv) || 1)));   // Дрон 08.10 (13): территория квадрата — круг 50 м
// Дрон 08.10 (15): участок квадрата бывает гибкой формы — 32 радиуса (м) по кругу в касательном базисе центра (как tangentBasis на клиенте).
// Между участками обязателен проход в клетку (4 м); площадь гибкого участка не больше круга 50 м.
const KG_SQ_N = 32, KG_SQ_RMAX = 80, KG_SQ_CELL = 4;
const kgSqShape = (f) => Array.isArray(f) && f.length === KG_SQ_N && f.every((v) => Number.isFinite(Number(v)) && v >= 0 && v <= KG_SQ_RMAX)
  && f.reduce((s, v) => s + v * v, 0) <= 50 * 50 * KG_SQ_N * 1.02 ? f.map((v) => Math.floor(Number(v))) : null;
function kgEstBasis(h) {
  let t1 = [-h[0] * h[1], 1 - h[1] * h[1], -h[2] * h[1]];
  if (t1[0] * t1[0] + t1[1] * t1[1] + t1[2] * t1[2] < 1e-4) t1 = [1 - h[0] * h[0], -h[1] * h[0], -h[2] * h[0]];
  const l = Math.hypot(t1[0], t1[1], t1[2]) || 1; t1 = t1.map((v) => v / l);
  return [t1, [h[1] * t1[2] - h[2] * t1[1], h[2] * t1[0] - h[0] * t1[2], h[0] * t1[1] - h[1] * t1[0]]];
}
/** Радиус занятой земли поместья в сторону точки d (единичный вектор). */
function kgEstRAt(es, d) {
  if (!es.f) return kgEstR(es.lv, es.s);
  const [t1, t2] = kgEstBasis(es.h);
  const a = Math.atan2(d[0] * t2[0] + d[1] * t2[1] + d[2] * t2[2], d[0] * t1[0] + d[1] * t1[1] + d[2] * t1[2]);
  const x = ((a / (Math.PI * 2)) % 1 + 1) % 1 * KG_SQ_N, i = Math.floor(x) % KG_SQ_N, k = x - Math.floor(x);
  return es.f[i] * (1 - k) + es.f[(i + 1) % KG_SQ_N] * k;
}
/** Точки границы поместья (единичные векторы) — для проверки, не залезло ли оно на соседа. */
function kgEstRim(es) {
  const [t1, t2] = kgEstBasis(es.h), out = [];
  for (let i = 0; i < KG_SQ_N; i++) {
    const a = i / KG_SQ_N * Math.PI * 2, g = (es.f ? es.f[i] : kgEstR(es.lv, es.s)) / KG_PLANET_R, c = Math.cos(a), s = Math.sin(a);
    out.push([0, 1, 2].map((j) => es.h[j] * Math.cos(g) + (t1[j] * c + t2[j] * s) * Math.sin(g)));
  }
  return out;
}
const kgArc = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * KG_PLANET_R;
/** Пересекаются ли два поместья (с учётом прохода, если хотя бы одно — гибкий участок). */
function kgEstClash(a, b) {
  const gap = kgArc(a.h, b.h);
  if (!a.f && !b.f) return gap < kgEstR(a.lv, a.s) + kgEstR(b.lv, b.s) - 1;
  if (gap > KG_SQ_RMAX * 2 + 200) return false;
  const need = KG_SQ_CELL - 2.5;   // клиент шагает лучами по 2 м — допуск на шаг
  if (gap < kgEstRAt(a, b.h) + need || gap < kgEstRAt(b, a.h) + need) return true;
  for (const [x, y] of [[a, b], [b, a]]) for (const p of kgEstRim(x)) if (kgArc(p, y.h) < kgEstRAt(y, p) + need) return true;
  return false;
}
const kgV3 = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(Number(v))) ? a.map((v) => Math.round(kgNum(v, 1) * 1e5) / 1e5) : null;
/** Дрон 14.10 (45): дом стоит на самом квадрате (квадрат стал домом); Дом 1 в выбранном месте участка — квадрат остаётся. */
function kgHouseOnSq(es) {
  if (!Array.isArray(es.hh) || !Array.isArray(es.h)) return true;
  const la = Math.hypot(...es.hh), lb = Math.hypot(...es.h);
  return !(la > 0 && lb > 0) || (es.hh[0] * es.h[0] + es.hh[1] * es.h[1] + es.hh[2] * es.h[2]) / (la * lb) > Math.cos(5 / KG_PLANET_R);
}
function kgEstClean(e) {
  if (!e || typeof e !== 'object') return null;
  const h = kgV3(e.h); if (!h) return null;
  const out = { h, lv: Math.max(1, Math.min(6, Math.floor(Number(e.lv) || 1))) };
  if (e.s) out.s = 1;
  if (e.s) { const f = kgSqShape(e.f); if (f) out.f = f; }
  if (e.s && Number.isInteger(e.pd) && e.pd >= 0 && e.pd < KG_LAND_N) out.pd = e.pd;   // гектар, на котором стоит квадрат   // Дрон 08.10 (6): у лорда не Ратуша, а выкупленный квадрат
  if (Array.isArray(e.q) && e.q.length === 4 && e.q.every((v) => Number.isFinite(Number(v)))) out.q = e.q.map((v) => Math.round(kgNum(v, 1) * 1e4) / 1e4);
  const p = kgV3(e.p); if (p && ['mine', 'saw', 'mill'].includes(e.pk)) { out.p = p; out.pk = e.pk; out.py = Math.round(kgNum(e.py, 1e4)); }
  const wh = kgV3(e.w); if (wh) { out.w = wh; out.wy = Math.round(kgNum(e.wy, 1e4)); }
  const hh = kgV3(e.hh), hl = Math.floor(Number(e.hl) || 0);   // Дрон 14.10: дом на квадрате (уровень 1-5 и место)
  if (e.s && hh && hl >= 1 && hl <= 5) { out.hl = hl; out.hh = hh; if (Number.isFinite(Number(e.hy))) out.hy = Math.round(Number(e.hy) * 100) / 100; }   // 14.10 (3): hy — куда вход дома на квадрате
  const kh = kgV3(e.kh); if (e.s && kh) { out.kh = kh; if (Number.isFinite(Number(e.ky))) out.ky = Math.round(Number(e.ky) * 100) / 100; const kl = Math.floor(Number(e.kl) || 0); if (kl >= 1 && kl <= 5) out.kl = kl; }   // Дрон 04.11: kl — уровень замка короля (для заданий «дом»)   // Дрон 01.11: Угодья короля на участке
  const yd = kgV3(e.yd), yf = kgV3(e.yf); if (yd && yf) { out.yd = yd; out.yf = yf; }
  if (out.yd) { const yl = Math.floor(Number(e.yl) || 1); if (yl >= 2 && yl <= 5) out.yl = yl; }   // Дрон 20.10: уровень своей верфи
  if (e.s) { const fl = Math.floor(Number(e.fl) || 0); if (fl >= 1 && fl <= 5) { out.fl = fl; const fa = Number(e.fa); if (fa > 0 && fa < 360) out.fa = Math.round(fa * 10) / 10; const fb = Number(e.fb); if (e.fb != null && fb >= 0 && fb < 360) out.fb = Math.round(fb * 10) / 10; } }   // GATE2 25.11: fb — вторые ворота вручную   // Дрон 30.10: fa — где ворота забора   // Дрон 29.10 (8): уровень забора участка
  if (out.p) { const pl = Math.floor(Number(e.pl) || 1); if (pl >= 2 && pl <= 6) out.pl = pl; }   // Дрон 20.10: уровень переработки   // Олег 19.10: своя судоверфь на берегу (место и сторона к воде)
  const bn = kgBannerClean(e.bn); if (bn) out.bn = bn;   // Олег 15.10: баннер из «Хозтоваров» на краю участка
  // EST-SEE (Дрон ← Дмитрий, 08.12.2026): мастерские участка (tb) и детёныш Василиска под куполом (bb) — видны всем лордам
  if (e.s && Array.isArray(e.tb)) { const tb = e.tb.slice(0, 8).map((b) => { const d = b && kgV3(b.d); return d && typeof b.k === 'string' && /^ind_[a-z0-9_]{1,24}$/.test(b.k) ? { k: b.k, d, y: Math.round(kgNum(b.y, 1e4)) } : null; }).filter(Boolean); if (tb.length) out.tb = tb; }
  if (e.bb && typeof e.bb === 'object') { const c = kgV3(e.bb.c), l = Math.floor(Number(e.bb.l) || 0), r = Number(e.bb.r); if (c && l >= 1 && l <= 50 && r > 0 && r <= 1000) out.bb = { l, a: Math.floor(kgNum(e.bb.a, 1e13)), c, r: Math.round(r) }; }
  return out;
}
// Олег 15.10: баннер лорда — своя надпись (до 60 знаков) и ссылка только на Telegram (t.me), угол места на краю участка.
const KG_BANNER_MAX = 60;
function kgBannerUrl(u) {
  let s = String(u || '').trim();
  if (/^@[A-Za-z0-9_]{4,64}$/.test(s)) s = 'https://t.me/' + s.slice(1);
  if (/^(t|telegram)\.me\//i.test(s)) s = 'https://' + s;
  s = s.replace(/^http:\/\//i, 'https://').replace(/^https:\/\/telegram\.me\//i, 'https://t.me/');
  return /^https:\/\/t\.me\/[A-Za-z0-9_+\-\/?=&%.]{1,200}$/.test(s) ? s : '';
}
function kgBannerClean(b) {
  if (!b || typeof b !== 'object') return null;
  const tx = Array.from(String(b.t || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, KG_BANNER_MAX).join('').trim();
  const u = kgBannerUrl(b.u), a = Number(b.a);
  if (!tx || !u) return null;
  return { t: tx, u, a: Number.isFinite(a) ? Math.round(a * 1000) / 1000 : 0 };
}
/** Записать поместье игрока. false — Ратуша встала в чужую занятую землю (не принята). */
function kgEstSet(id, raw) {
  const w = kgLoad(); const p = w.players[String(id)]; if (!p) return true;
  const es = kgEstClean(raw);
  if (es && es.bn && !(nlMod && nlMod.nlHasGood && nlMod.nlHasGood(id, 'banner'))) delete es.bn;   // баннер только у купивших
  if (JSON.stringify(es) === JSON.stringify(p.es || null)) return true;
  if (es && es.s && es.pd != null && nlMod && !nlMod.nlSquareOk(es.pd)) return false;
  if (es && es.s && (!p.es || JSON.stringify(es.h) !== JSON.stringify(p.es.h) || JSON.stringify(es.f) !== JSON.stringify(p.es.f)) && reliefSteep(es)) return false;   // Джарвис 18.10 (рельеф): RELIEF_SRV=1 — «слишком круто»   // Дрон 08.10 (14): квадрат только на продаваемых землях
  if (es && (!p.es || JSON.stringify(es.h) !== JSON.stringify(p.es.h))) {
    for (const pid in w.players) {
      const o = w.players[pid];
      if (!o || !o.es || pid === String(id)) continue;
      if (kgEstClash(es, o.es)) return false;
    }
  }
  if (es) p.es = es; else delete p.es;
  if (qMod) qMod.onEstate(id, p.es || null);   // Джарвис 17.10 (квесты): квадрат, переработка, дом
  w.estV = (Number(w.estV) || 0) + 1; kgSave();
  return true;
}
function kgEsts(id) {
  const w = kgLoad(); const out = [];
  for (const pid in w.players) {
    const p = w.players[pid];
    if (!p || !p.es || pid === String(id)) continue;
    out.push({ o: String(pid), n: p.name || 'Лорд', ...p.es });
    if (out.length >= KG_EST_MAX) break;
  }
  return { ests: out, esV: Number(w.estV) || 0 };
}
// Олег 13.10 (26): «Письмо» — короткая надпись над головой лорда (до 20 знаков, без ссылок), висит 2 минуты.
// Эфемерно, в памяти; уходит соседям вместе с /kingdoms/pos (поле say).
const KG_SAY_MS = 120000, KG_SAY_MAX = 20;
const KG_SAY_LINK = /(:\/\/|www\.|t\.me(?![a-zа-яё0-9])|\.(?:ru|com|net|org|io|me|online|xyz|app|gg|cc|top|site|link|ly|рф)(?![a-zа-яё0-9]))/i;
const kgSayMap = new Map();
function kgSay(id, text) {
  id = String(id);
  const s = Array.from(String(text || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, KG_SAY_MAX).join('').trim();
  if (!s) { kgSayMap.delete(id); return { ok: true, text: '' }; }
  if (KG_SAY_LINK.test(s)) return { ok: false, err: 'link' };
  kgSayMap.set(id, { t: s, until: Date.now() + KG_SAY_MS });
  return { ok: true, text: s, ms: KG_SAY_MS };
}
// Олег 19.10: рынок под шатром на каждом материке. Товар с рук продавца снимает его клиент, сервер хранит лот;
// покупатель платит золотом своего баланса (списывает его клиент после ответа ok), выручка копится продавцу в owed
// и забирается его клиентом (op claim). Лоты и выручка — в /data/market.json. Часы работы рынка проверяет клиент.
const MKT_FILE = KG_DIR + '/market.json';
const MKT_KEYS = ['bor', 'niva', 'kryazh', 'kagun'];
const MKT_GOODS = ['mat:mine', 'mat:saw', 'mat:mill'];   // Дрон 20.10: сырьё (wood / ore / food) не продаётся — только добыть и везти на переработку
// MKT-CRS (Дрон 24.11: «на рынке будет продаваться всё переработанное, 4 вида каждого ресурса»): ресурсы II…IV сорта и кожа всех сортов.
// Лежат в сумке игрока (craftSt().rs на клиенте): лот выставляется из сумки, купленное и снятое — в сумку; торговый склад их не хранит.
const MKT_CRS = ['steel', 'bulat', 'mithril', 'oak', 'yew', 'ebony', 'cheese', 'honey', 'spice', 'sheep', 'goat', 'cow', 'deer'].map((k) => 'crs:' + k);
const MKT_ALL = [...MKT_GOODS, ...MKT_CRS];
const MKT_MAX_LOTS = 5, MKT_MAX_N = 1000000000, MKT_MAX_PRICE = 1000000;   // Дрон 07.11: в лоте любое количество (потолок только от переполнения)
const MKT_FEE = 0.005;   // Олег 19.10: игра берёт 1% со сделки — 0.5% товара у покупателя и 0.5% золота у продавца (округление до целого)
let mkt = { lots: [], owed: {}, seq: 1 };
try { mkt = { ...mkt, ...JSON.parse(fs.readFileSync(MKT_FILE, 'utf8')) }; } catch (_) {}
let mktDirty = false;
setInterval(() => { if (!mktDirty) return; try { fs.writeFileSync(MKT_FILE + '.tmp', JSON.stringify(mkt)); fs.renameSync(MKT_FILE + '.tmp', MKT_FILE); mktDirty = false; } catch (e) { console.error('[mp] market save', e && e.message); } }, 2000);
// MKT-LOG 28.11 (закон сохранения, владелец/Дрон): журнал сделок рынка и торговцев /data/market-ledger.jsonl. ТОЛЬКО запись; на игру не влияет.
const MKT_LOG = KG_DIR + '/market-ledger.jsonl';
function mlog(r) { try { fs.appendFileSync(MKT_LOG, JSON.stringify({ t: Date.now(), ...r }) + '\n'); } catch (_) {} }
const mktInt = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 1 && n <= max ? n : 0; };
function kgMarket(id, d) {
  id = String(id);
  const op = String(d.op || ''), owed = mkt.owed[id];
  // Дрон 20.10: старые лоты сырья видит только продавец — чтобы снять
  const lotsOf = (m) => mkt.lots.filter((l) => l.m === m && (MKT_ALL.includes(l.g) || l.s === id)).map((l) => ({ id: l.id, s: l.s === id ? 1 : 0, nm: l.nm, g: l.g, n: l.n, p: l.p, ...(l.tr && l.s === id ? { tr: 1 } : {}), ...(l.w && l.s === id ? { w: 1 } : {}) }));
  if (op === 'claim') {
    if (!owed || !(owed.g > 0)) return { ok: true, g: 0, sold: [] };
    delete mkt.owed[id]; mktDirty = true;
    return { ok: true, g: owed.g, sold: owed.sold || [] };
  }
  // Дрон 09.11: «Мои лоты» во вкладке «Рынок» веера — все свои лоты (кроме лотов торговцев) на всех рынках; там только смена цены
  const mine = () => mkt.lots.filter((l) => l.s === id && !l.tr).map((l) => ({ id: l.id, m: l.m, g: l.g, n: l.n, p: l.p, ...(l.w ? { w: 1 } : {}) }));
  if (op === 'mine') return { ok: true, mine: mine() };
  // Дрон 10.11 (MV-WIPE): переезд на другой материк — товар лорда пропадает: свои лоты, прилавки торговцев, торговый склад. Выручка (owed, касса торговцев) остаётся.
  if (op === 'move') {
    try { hbPermit(id, 'move'); } catch (_) {}   // BRAIN-1a: лорд перенесётся на другой материк — разрешение прыжка
    const w = moveWipe(id), was = mkt.lots.filter((l) => l.s === id).map((l) => [l.id, l.m, l.g, l.n]);
    for (const w0 of was) mlog({ type: 'delist', lot: w0[0], m: w0[1], g: w0[2], qty: w0[3], seller: id, lot_before: w0[3], lot_after: 0, src: 'move_wipe' });
    mkt.lots = mkt.lots.filter((l) => l.s !== id); mktDirty = true;
    console.log('[market] move_wipe', id, JSON.stringify({ lots: was, ...w }));
    return { ok: true, lots: was.length };
  }
  if (op === 'price') {
    const lot = mkt.lots.find((l) => l.id === String(d.lot || '')), p = mktInt(d.p, MKT_MAX_PRICE);
    if (!lot || lot.s !== id || lot.tr) return { ok: false, err: 'gone', mine: mine() };
    if (!p) return { ok: false, err: 'bad', mine: mine() };
    if (lot.p !== p) { console.log('[market] price', id, lot.m, lot.id, lot.g, lot.p, '->', p); mlog({ type: 'reprice', lot: lot.id, m: lot.m, g: lot.g, seller: id, price_before: lot.p, price: p, lot_before: lot.n, lot_after: lot.n }); lot.p = p; mktDirty = true; }
    return { ok: true, p, mine: mine() };
  }
  const m = String(d.m || '');
  if (!MKT_KEYS.includes(m)) return { ok: false, err: 'bad' };
  if (op === 'view') return { ok: true, lots: lotsOf(m) };
  const hasWh = whHas(id);
  if (op === 'list') {
    const g = String(d.g || ''), n = mktInt(d.n, MKT_MAX_N), p = mktInt(d.p, MKT_MAX_PRICE);
    if (!MKT_ALL.includes(g) || !n || !p) return { ok: false, err: 'bad' };
    const crs = MKT_CRS.includes(g);   // MKT-CRS: из сумки, мимо торгового склада
    // Дрон 08.11: с торговым складом лот выставляется только со склада (d.w — клиент знает об этом; ношу из рук не берём).
    // Без склада — из рук, лимиты по складу на участке (ниже).
    if (!crs && hasWh && !d.w && !d.bag) return { ok: false, err: 'whsrc' };   // WH-CRS: сорт из сумки при складе — d.bag (клиент), иначе whTakeLot ниже снимет со склада
   // MKT-BAGMAT (Дрон 25.11): металл/доски/еда своего материка — и из сумки, как сталь
    if (!crs && !hasWh && d.w) return { ok: false, err: 'nowh' };
    // Дрон 09.11 (4): без торгового склада размер лота и число лотов — по складу на участке (whLotCap); торговый склад — по своим правилам, без этих лимитов
    const wc = hasWh ? null : whLotCap(id, (kgLoad().players[id] || {}).sl);
    if (wc && n > wc.cap) return { ok: false, err: 'cap', cap: wc.cap, wl: wc.sl, sq: 1 };
    if (wc && mkt.lots.filter((l) => l.s === id && !l.tr).length >= wc.k) return { ok: false, err: 'max', k: wc.k, wl: wc.sl, sq: 1 };
    const bw = hasWh && !d.bag;   // MKT-BAGMAT: лот со склада (не из сумки)   // WH-CRS 30.11: сорта — тоже со склада, из сумки — с d.bag, как металл/доски
    const same = bw ? mkt.lots.find((l) => l.s === id && l.m === m && !l.tr && l.g === g && l.p === p && l.n + n <= MKT_MAX_N) : null;   // та же цена — в свой лот
    if (!same && mkt.lots.filter((l) => l.s === id && l.m === m && !l.tr).length >= MKT_MAX_LOTS) return { ok: false, err: 'max' };   // Олег 20.10: лоты торговцев-рабов не в счёт
    const k = bw ? whTakeLot(id, g, n) : n;
    if (k < 1) return { ok: false, err: k < 0 ? 'whmy' : 'whnone' };   // OWN-SELL (Дрон 24.11): со склада в лот — только своё, скупленное не выставляется
    if (same) { const n0 = same.n; same.n += k; same.w = 1; mktDirty = true; mlog({ type: 'list', lot: same.id, m, g, qty: k, price: p, seller: id, lot_before: n0, lot_after: same.n, src: 'wh+' }); console.log('[market] list', id, m, g, k, p, 'wh+', same.id); return { ok: true, g, n: k, w: 1, lots: lotsOf(m) }; }
    const nm = Array.from(String(d.nm || '').replace(/[\u0000-\u001f<>]/g, ' ').trim()).slice(0, 24).join('') || 'Лорд';
    const lw = bw;
    const lot = { id: 'l' + (mkt.seq++), m, s: id, nm, g, n: k, p, ts: Date.now(), ...(lw ? { w: 1 } : {}) };
    mkt.lots.push(lot); mktDirty = true;
    mlog({ type: 'list', lot: lot.id, m, g, qty: k, price: p, seller: id, lot_before: 0, lot_after: k, src: lw ? 'wh' : crs || d.bag ? 'bag' : 'hands' });
    console.log('[market] list', id, m, g, k, p, lw ? 'wh' : crs || d.bag ? 'bag' : 'hands');
    return { ok: true, g, n: k, ...(lw ? { w: 1 } : {}), lots: lotsOf(m) };
  }
  const lot = mkt.lots.find((l) => l.id === String(d.lot || '') && l.m === m);
  if (!lot) return { ok: false, err: 'gone', lots: lotsOf(m) };
  if (op === 'add') {   // Дрон 07.11: свой лот можно пополнить тем же товаром (цена лота не меняется; лоты торговцев — нет)
    const n = mktInt(d.n, MKT_MAX_N);
    if (lot.s !== id || lot.tr || !MKT_ALL.includes(lot.g) || String(d.g || '') !== lot.g || !n) return { ok: false, err: 'bad', lots: lotsOf(m) };
    if (hasWh && !d.bag) return { ok: false, err: 'whsrc', lots: lotsOf(m) };   // WH-CRS: со складом пополнение лота — со склада (op list той же ценой), из сумки — d.bag
   // Дрон 08.11: со складом пополнение — со склада (op list с той же ценой)
    const wc = whLotCap(id, (kgLoad().players[id] || {}).sl);   // Дрон 09.11 (4): лот из рук — до размера по складу на участке
    if (lot.n + n > wc.cap) return { ok: false, err: 'cap', cap: wc.cap, wl: wc.sl, sq: 1, lots: lotsOf(m) };
    if (lot.n + n > MKT_MAX_N) return { ok: false, err: 'full', lots: lotsOf(m) };
    mlog({ type: 'list', lot: lot.id, m, g: lot.g, qty: n, price: lot.p, seller: id, lot_before: lot.n, lot_after: lot.n + n, src: 'add' });
    lot.n += n; mktDirty = true;
    console.log('[market] add', id, m, lot.id, lot.g, n, lot.n);
    return { ok: true, g: lot.g, n, lots: lotsOf(m) };
  }
  if (op === 'cancel') {
    if (lot.s !== id) return { ok: false, err: 'bad' };
    if (lot.w && d.w && !lot.tr && whBackLot(id, lot.g, lot.n)) {   // Дрон 08.11: лот со склада снимается целиком обратно на склад
      const n = lot.n;
      mlog({ type: 'delist', lot: lot.id, m, g: lot.g, qty: n, seller: id, lot_before: n, lot_after: 0, src: 'cancel_to_wh' });
      mkt.lots = mkt.lots.filter((l) => l !== lot); mktDirty = true;
      console.log('[market] cancel', id, m, lot.id, lot.g, n, 'to wh');
      return { ok: true, g: lot.g, n, w: 1, lots: lotsOf(m) };
    }
    const n = Math.min(lot.n, mktInt(d.n, MKT_MAX_N) || lot.n);   // Дрон 20.10: снимается столько, сколько влезет в руки, остальное лежит
    mlog({ type: 'delist', lot: lot.id, m, g: lot.g, qty: n, seller: id, lot_before: lot.n, lot_after: lot.n - n, src: 'cancel' });
    lot.n -= n;
    if (lot.n <= 0) mkt.lots = mkt.lots.filter((l) => l !== lot);
    mktDirty = true;
    return { ok: true, g: lot.g, n, lots: lotsOf(m) };
  }
  if (op === 'buy') {
    if (lot.s === id) return { ok: false, err: 'own' };
    if (!MKT_ALL.includes(lot.g)) return { ok: false, err: 'raw', lots: lotsOf(m) };
    const n = Math.min(lot.n, mktInt(d.n, MKT_MAX_N));
    if (!n) return { ok: false, err: 'bad' };
    const cost = n * lot.p, fn = Math.round(n * MKT_FEE), fg = Math.round(cost * MKT_FEE);
    const lotN0 = lot.n; let trSt0 = null; try { trSt0 = lot.tr ? trStock(lot) : null; } catch (_) {}   // MKT-LOG
    lot.n -= n;
    if (lot.n <= 0) mkt.lots = mkt.lots.filter((l) => l !== lot);
    const merIn = lot.tr ? trRevenue(lot, cost - fg) : whIncome(lot.s, cost - fg, 'mkt');   // CE-TWC: у продавца торговый склад — выручка в кассу склада   // CE-MER: в режиме CROWN выручка торговца идёт прямо на его баланс
    if (!merIn) {
    const ow = lot.tr ? 'tr:' + lot.tr : lot.s;   // Дрон 05.11: выручка лота торговца лежит у торговца, лорд забирает её на этом рынке (slaves.mjs tr_cash)
    const o = mkt.owed[ow] || (mkt.owed[ow] = { g: 0, sold: [] });
    o.g += cost - fg; o.sold.push([lot.g, n, cost - fg]); if (o.sold.length > 20) o.sold = o.sold.slice(-20);
    }
    const fee = mkt.fee || (mkt.fee = { g: 0 }); fee.g += fg; if (fn) fee[lot.g] = (fee[lot.g] || 0) + fn;   // сколько забрала игра
    mktDirty = true;
    console.log('[market] buy', id, 'from', lot.s, m, lot.g, n, cost, 'fee', fn, fg);
    mlog({ type: 'buy', lot: lot.id, m, g: lot.g, qty: n, price: lot.p, cost, fee_gold: fg, fee_goods: fn, buyer: id, seller: lot.s, trader: lot.tr || null, trader_before: trSt0, trader_after: lot.tr ? lot.n : null, lot_before: lotN0, lot_after: lot.n, cashed: !!merIn });
    if (lot.tr) { try { trSold(lot, n, cost - fg, id); } catch (e) { console.error('[slaves] trSold', e && e.message); } }   // Дрон 05.11: о продаже с прилавка торговца — хозяину в бот
    else { try { const bp = kgLoad().players[id]; mkNotify(lot.s, 'sell', lot.g, n, cost - fg, m, bp ? String(bp.name || '') : ''); } catch (e) { console.error('[market] tg', e && e.message); } }   // Дрон 06.11: продавцу — о каждой продаже его лота
    return { ok: true, g: lot.g, n: n - fn, cost, fn, fg, lots: lotsOf(m) };
  }
  return { ok: false, err: 'bad' };
}
// Дрон 20.10: аренда судов. Хозяин у своей пристани сдаёт судно своей верфи (op list: тип, место у причала, цена за час),
// другой лорд арендует на 1–3 ч (op rent): платит золотом кошеля (списывает его клиент после ok), плата копится хозяину в owed
// и забирается его клиентом (op claim). Пока судно в аренде, хозяин его не снимает и сам не плавает. Всё в /data/ships.json.
const SHIP_FILE = KG_DIR + '/ships.json';
const SHIP_TYPES = ['boat', 'longboat', 'cog', 'carrack', 'caravel'];
const SHIP_MAX_PRICE = 1000000, SHIP_H = 3600 * 1000;
let ships = { lots: {}, owed: {} };
try { ships = { ...ships, ...JSON.parse(fs.readFileSync(SHIP_FILE, 'utf8')) }; } catch (_) {}
let shipsDirty = false;
setInterval(() => { if (!shipsDirty) return; try { fs.writeFileSync(SHIP_FILE + '.tmp', JSON.stringify(ships)); fs.renameSync(SHIP_FILE + '.tmp', SHIP_FILE); shipsDirty = false; } catch (e) { console.error('[mp] ships save', e && e.message); } }, 2000);
const shipDir = (s) => { const a = String(s || '').split(',').map(Number); const l = Math.hypot(a[0], a[1], a[2]); return a.length === 3 && a.every(Number.isFinite) && l > 0.5 ? a.map((v) => Math.round(v / l * 1e5) / 1e5) : null; };
const shipNm = (v) => Array.from(String(v || '').replace(/[\u0000-\u001f<>]/g, ' ').trim()).slice(0, 24).join('') || 'Лорд';
/** BRAIN-0 E10 (07.12.2026): уровень верфи лорда из зеркала профиля (surv:kw-yard-v1.l; нет записи — 1): 0 лодка … 4 каравелла.
 *  Тип судна, сдаваемого в аренду, называет эта запись, а не запрос (клиент и так берёт его из той же записи — kingdom-world.ts yardVessel). */
function kgYardMax(id) { try { const e = profileLoad(String(id)).keys['surv:kw-yard-v1'], o = e && typeof e.v === 'string' ? JSON.parse(e.v) : null; return Math.max(1, Math.min(5, Math.floor(Number(o && o.l) || 1))) - 1; } catch (_) { return 0; } }
function kgShips(id, d) {
  id = String(id);
  const op = String(d.op || ''), now = Date.now();
  // r: 0 — свободно, 1 — в аренде у другого, 2 — арендовано мной; u (конец аренды) и rn (арендатор) видят только хозяин и арендатор
  const view = () => Object.entries(ships.lots).map(([o, l]) => ({ o, nm: l.nm, t: l.t, d: l.d, f: l.f, p: l.p, r: l.u > now ? (l.r === id ? 2 : 1) : 0,
    rn: l.u > now && o === id ? l.rn : '', u: l.u > now && (o === id || l.r === id) ? l.u : 0,
    ...(l.u > now && l.r === id && l.ld ? { ld: l.ld, lf: l.lf } : {}) }));   // Дрон 24.10 (3): где арендатор оставил судно — видит только он
  if (op === 'view') return { ok: true, lots: view() };
  if (op === 'claim') {
    const ow = ships.owed[id];
    if (!ow || !(ow.g > 0)) return { ok: true, g: 0 };
    delete ships.owed[id]; shipsDirty = true;
    return { ok: true, g: ow.g };
  }
  const mine = ships.lots[id];
  if (op === 'list') {
    const t = String(d.t || ''), p = mktInt(d.p, SHIP_MAX_PRICE), dd = shipDir(d.d), ff = shipDir(d.f);
    if (!SHIP_TYPES.includes(t) || !p || !dd || !ff) return { ok: false, err: 'bad' };
    if (SHIP_TYPES.indexOf(t) > kgYardMax(id)) return { ok: false, err: 'bad' };   // BRAIN-0 E10: тип судна — не выше записи о верфи
    if (mine && mine.u > now) return { ok: false, err: 'busy', lots: view() };
    ships.lots[id] = { nm: shipNm(d.nm), t, d: dd, f: ff, p, r: '', rn: '', u: 0, ts: now }; shipsDirty = true;
    console.log('[ships] list', id, t, p);
    return { ok: true, lots: view() };
  }
  if (op === 'unlist') {
    if (mine && mine.u > now) return { ok: false, err: 'busy', lots: view() };
    if (mine) { delete ships.lots[id]; shipsDirty = true; }
    return { ok: true, lots: view() };
  }
  if (op === 'park') {   // Дрон 24.10 (3): арендатор оставил судно — запоминаем где (с любого устройства стоит там же)
    const l = ships.lots[String(d.o || '')], dd = shipDir(d.d), ff = shipDir(d.f);
    if (!l || l.r !== id || !(l.u > now) || !dd || !ff) return { ok: false, err: 'bad' };
    l.ld = dd; l.lf = ff; shipsDirty = true;
    return { ok: true };
  }
  if (op === 'rent') {
    const o = String(d.o || ''), h = mktInt(d.h, 3), l = ships.lots[o];
    if (!l) return { ok: false, err: 'gone', lots: view() };
    if (o === id || !h) return { ok: false, err: 'bad' };
    if (l.u > now) return { ok: false, err: 'busy', lots: view() };
    if (Object.values(ships.lots).some((x) => x.r === id && x.u > now)) return { ok: false, err: 'have', lots: view() };   // одно арендованное судно на лорда
    const cost = l.p * h;
    l.r = id; l.rn = shipNm(d.nm); l.u = now + h * SHIP_H; delete l.ld; delete l.lf;
    const ow = ships.owed[o] || (ships.owed[o] = { g: 0 }); ow.g += cost;
    shipsDirty = true;
    console.log('[ships] rent', id, 'from', o, l.t, h + 'h', cost);
    return { ok: true, cost, h, u: l.u, o, t: l.t, d: l.d, f: l.f, nm: l.nm, lots: view() };
  }
  return { ok: false, err: 'bad' };
}
// Чат лордов (эфемерно, в памяти): входящие по получателю, забираются вместе с /kingdoms/pos.
const kgInbox = new Map();
function kgChat(from, name, to, text) {
  if (hostsChat(from, name, to, text)) return true;   // ЭФИР 14.12
  if (agentChat(from, name, to, text)) { if (qMod) qMod.onTalk(from, to); return true; }   // Джарвис 17.10 (квесты): письмо рыцарю — цель talk;   // написали рыцарю-агенту — он отвечает сам, по «вики»
  to = String(to || ''); text = String(text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
  if (!to || !text || to === String(from)) return false;
  const q = kgInbox.get(to) || [];
  q.push({ from: String(from), name: String(name || 'Лорд').slice(0, 24), text, ts: Date.now() });
  while (q.length > 40) q.shift();
  kgInbox.set(to, q);
  return true;
}
// Дрон 29.09 (PvP): попадания по другому лорду/его лошади — очередь жертве, забирается с /kingdoms/pos.
// PVP4 20.11 (Олег: «переделай PvP»): сервер сам сверяет каждый удар по тем же правилам, что клиент жертвы (kingdom-world.ts applyPvpHitsNow,
// heroSafe, pvpCalm) — по последним позам обоих: один этаж пещеры, не дальше PVP_SEE_R, не Остров Нубов, не у месторождения (у нападающего и жертвы);
// жертва в своей зоне — только ответ (бил нападающего ≤ 60 с назад) или NFT-меч; на чужом участке — только хозяин участка, ответ или NFT-меч;
// под куполом — нет (купол нападающего не спасает; свой — не спасает при ответе; NFT-меч пробивает обычный купол, но не купол новичка и не купол после грабежа).
// Темп — не больше 24 ударов разом и 8 в секунду (герой, питомец, кровь, ожог вместе). Потолок урона — прежний (sgcHit, 2000).
// Сон в доме, полёт, друзья — состояние клиента, их по-прежнему проверяет клиент жертвы.
const kgHitQ = new Map();
const PVP_SEE_R = 130 + 10, PVP_ISLE_R = 190, PVP_DEP_R = 34, PVP_REV_MS = 60000, PVP_EDGE = 1.5;   // клиент: PVP_SEE_R 130 (+10 на задержку позы), ISLE_R + 40, DEP_R, PVP_REVENGE_MS
const PVP_DOME_R = { dome_s: 22, dome_m: 38, dome_l: 58, dome_city: 85 };   // DOME_PROJECTS клиента
const PVP_TOK = 24, PVP_TOK_PS = 8;
const pvpTok = new Map(), pvpLogAt = new Map();
const pvpDir = (p) => { const x = Number(p.x) || 0, y = Number(p.y) || 0, z = Number(p.z) || 0, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
function pvpLog(why, from, to) {
  const now = Date.now(), k = why + '|' + from;
  if (now - (pvpLogAt.get(k) || 0) < 10000) return;
  if (pvpLogAt.size > 3000) pvpLogAt.clear();
  pvpLogAt.set(k, now);
  console.log('[pvp] удар отброшен:', why, from, '->', to);
}
const pvpInDep = (d) => { const P = kgGeoMod && kgGeoMod.POINTS; if (P && P.dep) for (const k in P.dep) if (kgArc(d, P.dep[k]) < PVP_DEP_R - PVP_EDGE) return true; return false; };
/** Чей участок под точкой d: id хозяина или ''. */
function pvpPlotOf(d, w) {
  const cosR = Math.cos((KG_SQ_RMAX + 200) / KG_PLANET_R);
  for (const pid in w.players) {
    const es = w.players[pid] && w.players[pid].es;
    if (!es || !Array.isArray(es.h) || es.h[0] * d[0] + es.h[1] * d[1] + es.h[2] * d[2] < cosR) continue;
    if (kgArc(d, es.h) < kgEstRAt(es, d) - PVP_EDGE) return String(pid);
  }
  return '';
}
/** Жертва в точке vd под куполом, который её спасает от from (heroSafe клиента). */
function pvpDomed(vd, from, to, rev, nft, w) {
  const now = Date.now(), cosR = Math.cos(400 / KG_PLANET_R);
  for (const pid in w.players) {
    const o = w.players[pid], dm = o && o.dome;
    if (!dm || !(Number(dm.exp) > now) || pid === from || (pid === to && rev)) continue;
    if (nft && !dm.nb) continue;   // NFT-меч пробивает обычный купол
    const c = pvpDir(dm);
    if (c[0] * vd[0] + c[1] * vd[1] + c[2] * vd[2] < cosR) continue;
    const r = dm.nb && o.es && o.es.f ? kgEstRAt({ h: c, f: o.es.f }, vd) : (PVP_DOME_R[dm.defId] || 58) * (Number(dm.s) || 1);
    if (kgArc(vd, c) < r - PVP_EDGE) return true;
  }
  try {
    for (const r of raidDomes()) {   // купол после грабежа (его и NFT-меч не пробивает)
      if (r.o === from || (r.o === to && rev) || !(r.exp > now)) continue;
      const es = w.players[r.o] && w.players[r.o].es;
      if (es && Array.isArray(es.h) && kgArc(vd, es.h) < kgEstRAt(es, vd) - PVP_EDGE) return true;
    }
  } catch (_) {}
  return false;
}
/** Почему удар from → to не засчитывается ('' — засчитывается). k: 'l' — по лорду, 'h' — по питомцу. */
function pvpWhy(w, from, A, to, k, nft, now) {
  const V = w.players[to];
  if (!V || V.y == null || !V.seen || now - V.seen > KG_ONLINE_MS) return 'жертвы нет в мире';
  if (V.down || now - (kgFellAt.get(String(to)) || 0) < PVP_FELL_MS) return 'жертва пала';   // PVP-FALL: ни по лорду, ни по питомцу
  if ((V.cf || 0) !== (A.cf || 0)) return 'разные пещеры';
  const dist = Math.hypot((V.x || 0) - (A.x || 0), (V.y || 0) - (A.y || 0), (V.z || 0) - (A.z || 0));
  if (dist > PVP_SEE_R) return 'далеко ' + Math.round(dist) + ' м';
  if (A.cf) return '';   // в пещере участков, куполов и острова нет
  const ad = pvpDir(A), vd = pvpDir(V), P = kgGeoMod && kgGeoMod.POINTS;
  if (P && P.isle && (kgArc(ad, P.isle) < PVP_ISLE_R || kgArc(vd, P.isle) < PVP_ISLE_R)) return 'Остров Нубов';
  if (pvpInDep(ad) || pvpInDep(vd)) return 'у месторождения';
  if (k === 'h') return pvpPlotOf(vd, w) === to && pvpGuard(to, w) === 2 ? 'жертва за забором' : '';   // PVP5: за целым забором и питомец цел
  const rev = now - (kgHitAt.get(from + '|' + to) || 0) < PVP_REV_MS;   // жертва сама била нападающего — ответ
  const vPlot = pvpPlotOf(vd, w);
  if (vPlot === to) { const g = pvpGuard(to, w); if (g === 2) return 'жертва за забором'; if (g === 1 && !rev && !nft) return 'жертва в своей зоне'; }   // PVP5
  if (vPlot && vPlot !== to && vPlot !== from && !rev && !nft) return 'жертва на чужом участке';
  if (pvpPlotOf(ad, w) === from && vPlot !== from) { const g = pvpGuard(from, w); if (g === 2 || (g === 1 && !rev)) return 'нападающий в своей зоне'; }   // PVP5: из-за своего забора по чужим не бьют
  if (pvpDomed(vd, from, to, rev, nft, w)) return 'жертва под куполом';
  return '';
}
// PVP5 24.11 (Дрон: «забор защищает от всех нападений, даже NFT-меча, пока его не сломали»): защита лорда на своём участке.
// 2 — забор есть и ворота целы: не бьёт никто (ни ответом, ни NFT-мечом); 1 — забора нет: только ответ или NFT-меч (как раньше);
// 0 — ворота забора сломаны (raid.mjs, 1 ч): участок не защищает. Сам хозяин из-за целого забора бьёт только чужаков на своём участке.
function pvpGuard(pid, w) {
  const p = w.players[pid];
  if (!(Number(p && p.es && p.es.s && p.es.fl) > 0)) return 1;
  const g = raidGateView(pid, p);
  return g && g.st === 1 ? 0 : 2;
}
/** PVP5: почему удар не прошёл — коротким кодом нападающему (клиент покажет 🛡 и причину). */
const PVP_WHY_CODE = [['жертва за забором', 'wall'], ['жертва в своей зоне', 'zone'], ['жертва на чужом участке', 'plot'], ['нападающий в своей зоне', 'me'], ['жертва под куполом', 'dome'], ['Остров Нубов', 'isle'], ['у месторождения', 'dep'], ['далеко', 'far']];
const pvpCode = (why) => { for (const [p, c] of PVP_WHY_CODE) if (why.startsWith(p)) return c; return ''; };
function pvpRate(from, now) {
  const b = pvpTok.get(from) || { n: PVP_TOK, at: now };
  b.n = Math.min(PVP_TOK, b.n + (now - b.at) / 1000 * PVP_TOK_PS); b.at = now;
  if (pvpTok.size > 5000) pvpTok.clear();
  pvpTok.set(from, b);
  if (b.n < 1) return false;
  b.n -= 1;
  return true;
}
function kgHits(from, name, list) {
  const rej = [];   // PVP5: отказы нападающему [{ to, w: код }] — по одному на жертву
  if (!Array.isArray(list)) return rej;
  from = String(from);
  const w = kgLoad(), A = w.players[from], now = Date.now();
  if (!A || A.y == null) return rej;   // PVP4: без позы нападающего удары не засчитываются
  for (const x of list.slice(0, 12)) {
    const to = String((x && x.to) || '');
    if (!to || to === from) continue;
    const k = x.k === 'h' ? 'h' : 'l', nft = !!x.nft && k !== 'h' && kgNftSword(from, w), stun = nft && !!x.st && kgStunOk(from, now);   // BRAIN-1b S-3: NFT-меч — по записи сервера (владение + меч в руке в позе), стан — не чаще раза в 3 с
    const why = pvpWhy(w, from, A, to, k, nft, now);   // PVP4
    if (why) { pvpLog(why, from, to); const c = pvpCode(why); if (c && !rej.some((r) => r.to === to)) rej.push({ to, w: c }); continue; }
    if (!pvpRate(from, now)) { pvpLog('темп', from, to); continue; }
    const sgd = sgcHit(from, to, x, w.players);   // SG-COMBAT 09.11: 0 — удар не засчитан (далеко/часто), иначе урон с потолком грейда
    if (!sgd) continue;
    const q = kgHitQ.get(to) || [];
    if (k !== 'h') { kgHitAt.set(to + '|' + from, now); if (kgHitAt.size > 3000) { const old = now - KG_KILL_MS; for (const [hk, ht] of kgHitAt) if (ht < old) kgHitAt.delete(hk); } }   // Дрон 31.10: кто бил лорда — для счёта убийств
    q.push({ from, name: KG_NO_NICK.has(from) ? 'Лорд' : String(name || 'Лорд').slice(0, 24), k, dmg: sgd, crit: x.crit ? 1 : 0, ...(x.f === 'a' || x.f === 'm' || x.f === 's' ? { f: x.f } : {}), ...(nft ? { nft: 1 } : {}), ...(stun ? { st: 1 } : {}), ...(x.sl && k !== 'h' && x.f === 's' ? { sl: 1 } : {}) });   // PVP-LAT 25.11: sl — удар мечом замедляет жертву (−30% бега на 1,5 с, у жертвы)   // Дрон 07.11: «Стан» NFT-меча   // Дрон 05.11: удар NFT-мечом пробивает купол
    while (q.length > 60) q.shift();
    kgHitQ.set(to, q);
  }
  return rej;
}
/** PVP4: двойник забирает удары позже — сверить ещё раз с нынешними позами (ушёл в свою зону, под купол, далеко). */
function kgPvpOk(to, h) {
  const w = kgLoad(), from = String((h && h.from) || ''), A = w.players[from];
  if (!A || A.y == null) return false;
  const why = pvpWhy(w, from, A, String(to), h.k === 'h' ? 'h' : 'l', !!h.nft && h.k !== 'h', Date.now());
  if (why) pvpLog('двойник: ' + why, from, to);
  return !why;
}
// Дрон 31.10: рейтинг и счёт боёв лорда. Смерти присылает сам павший (dth: [{k, by}]) с /kingdoms/pos;
// убийство засчитывается лорду by, только если он бил павшего за последние KG_KILL_MS. Хранится в /data/player-stats.json.
const KG_STATS_FILE = KG_DIR + '/player-stats.json', KG_KILL_MS = 60000;
const kgHitAt = new Map();   // 'жертва|напавший' -> когда был последний удар по лорду
const kgHitRecent = (id, ms) => { const pre = String(id) + '|', now = Date.now(); for (const [hk, ht] of kgHitAt) if (hk.startsWith(pre) && now - ht < ms) return true; return false; };   // BRAIN-1a: били ли лорда за последние ms
const kgAbuseAt = new Map();
/** BRAIN-1b: журнал подозрительного в позе (тот же файл, что у пути героя): не чаще раза в 5 минут на игрока и вид записи. */
function kgAbuseLog(k, id, o) { try { const key = String(id) + '|' + k, now = Date.now(); if (now - (kgAbuseAt.get(key) || 0) < 300000) return; if (kgAbuseAt.size > 5000) kgAbuseAt.clear(); kgAbuseAt.set(key, now); fs.appendFileSync(KG_DIR + '/hero-abuse.jsonl', JSON.stringify({ ts: now, id: String(id), k, ...o }) + '\n'); } catch (_) { /* журнал не должен мешать позе */ } }
/** BRAIN-1b S-3: NFT-меч нападающего по записям сервера: владение — zbt-relics.json (kgRelicOf), «в руке» — поза лорда (g.ns или меч sword2h). Слову о мече не верим. */
function kgNftSword(id, w) { const p = w.players[id], g = p && p.g; return !!g && (g.ns === 1 || g.w === 'sword2h') && (kgRelicOf(id) || []).includes('sword'); }
const kgStunAt = new Map();
function kgStunOk(id, now) { const t = kgStunAt.get(String(id)) || 0; if (now - t < 2500) return false; if (kgStunAt.size > 5000) kgStunAt.clear(); kgStunAt.set(String(id), now); return true; }   // в игре стан NFT-мечом раз в 3 с (NFT_STUN_CD); здесь 2,5 с — с запасом на разбег часов телефона и сервера
const KG_DTH_NEAR_R = 80;   // м — место кучи при гибели верим, только если мир видел лорда там за последние 30 с
/** BRAIN-1b C-7: «Бережливый» у лорда (тело держит золото 2 ч вместо 1) — по записи умений в его профиле на сервере (surv:kw-skin-lvl синхронизируется с телефоном). */
function kgThrifty(id) {
  try {
    const e = profileLoad(id).keys['surv:kw-skin-lvl'], v = e ? e.v : null, o = typeof v === 'string' ? JSON.parse(v) : v;
    const s = o && typeof o === 'object' ? o['@hero'] : null;   // HERO-LVL 13.11: уровень и умения — у персонажа ('@hero'); записи остальных обликов не читаем
    if (!s || !Array.isArray(s.p)) return false;
    const l = Number(s.l) || 0, k = Number(s.k) || 0;
    if (l < 10 && !k) return false;   // как в клиенте (skinPass): умения открываются на 10 ур., закреплённые (первые k) — с любого уровня
    return s.p.slice(0, l < 10 ? k : 3).some((q) => /^thrifty[1-3]?$/.test(String(q)));
  } catch (_) { /* записи нет — умения нет */ }
  return false;
}
let kgStatsC = null;
function kgStats() { if (!kgStatsC) { try { kgStatsC = JSON.parse(fs.readFileSync(KG_STATS_FILE, 'utf8')) || {}; } catch (_) { kgStatsC = {}; } } return kgStatsC; }
function kgStatsSave() { try { fs.writeFileSync(KG_STATS_FILE + '.tmp', JSON.stringify(kgStatsC || {})); fs.renameSync(KG_STATS_FILE + '.tmp', KG_STATS_FILE); } catch (e) { console.error('[stats]', e && e.message); } }
function kgSt(id) { const s = kgStats(); return s[id] || (s[id] = { k: 0, kb: 0, d: 0, dk: [] }); }
function kgKd(id) { const s = kgStats()[String(id)]; return { k: s ? s.k : 0, kb: s ? s.kb : 0, d: s ? s.d : 0, kt: (s && s.kt) || 0 }; }   // Дрон 01.11: kt — убил двойников
function kgDeaths(id, list, srv) {   // BRAIN-1b: srv — гибель записал сам сервер (двойник/СТАНД): месту верим; «Бережливый» и для него — по записи умения, не по слову
  const ok = [];
  if (!Array.isArray(list)) return ok;
  const me = kgSt(String(id)); let ch = false;
  for (const x of list.slice(0, 10)) {
    const k = Math.floor(Number(x && x.k) || 0);
    if (!k) continue;
    ok.push(k);
    if (me.dk.includes(k) || Math.abs(Date.now() - k) > 7 * 86400000) continue;
    { const sd = x && x.tw ? 0 : twinStayDk(id); if (sd && k !== sd && Math.abs(k - sd) < 3 * 60_000) continue; }   // STAND 24.11: сервер уже записал гибель стоявшего лорда — клиентская за тот же бой не вторая
    me.dk.push(k); if (me.dk.length > 30) me.dk.shift();
    ch = true;
    kgFell(id);   // PVP-FALL: в том числе когда игра свёрнута (поза не обновляется, а гибель пришла)
    const by = String((x && x.by) || ''), hk = String(id) + '|' + by;
    const at = by && by !== String(id) ? kgHitAt.get(hk) : 0;
    if (x && x.tw) {   // Дрон 01.11: пал двойник — убийце в «Убил двойников» (kt), не в PvP; лорду смерть не пишется
      if (at && Date.now() - at < KG_KILL_MS) { const ks = kgSt(by); ks.kt = (ks.kt || 0) + 1; kgHitAt.delete(hk); console.log('[stats] twin kill ' + by + ' -> ' + id); }
      continue;
    }
    me.d++;
    if (at && Date.now() - at < KG_KILL_MS) { me.kb++; kgSt(by).k++; kgHitAt.delete(hk); console.log('[stats] kill ' + by + ' -> ' + id); }
    if (ce) { try { const dd = Array.isArray(x && x.d) ? x.d.map(Number) : null, far = !srv && !!dd && !hbCaveRecent(id) && hbNear(id, dd) > KG_DTH_NEAR_R;   // BRAIN-1b C-7: место кучи — верим клиенту, только если мир видел лорда там за последние 30 с; иначе куча по последней принятой позе
      if (far) kgAbuseLog('dth_dir', id, { r: Math.round(hbNear(id, dd)) });
      ce.death(String(id), { k, name: String((kgLoad().players[String(id)] || {}).name || 'Лорд'), dir: far ? null : dd, x: kgThrifty(id) ? 2 : 0 }); } catch (e) { console.error('[ce] death', e && e.message); } }   // BRAIN-1b: «Бережливый» (тело 2 ч) — по записи умения в профиле сервера
    try { kgBpDeath(String(id), k, x); } catch (e) { console.error('[bp] death', e && e.message); }   // CORPSE-SCR 11.11: свитки из сумки — туда же   // CE-BAG: вся сумка CROWN падает кучкой, склад цел; старый PvP-налог 5% не берём   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений
  }
  if (ch) kgStatsSave();
  return ok;
}
// Рейтинг: Gold (сундук + кошель), уровень питомца — из профилей лордов; убийства — из player-stats.json. Пересчёт не чаще раза в 30 с.
let kgRateC = null, kgRateAt = 0;
// TESTERS 25.11 (Дрон): рейтинг тестеров — балл за каждое сообщение игрока, которое Дрон переслал автопилоту. Счёт ведёт бот пресейла (GET /world/testers на 46), подтягиваем раз в 10 мин.
let kgTst = {};
async function kgTstPull() {
  const url = process.env.LANDS_NOTIFY_URL || '', sec = process.env.LANDS_NOTIFY_SECRET || '';
  if (!url || !sec) return;
  try {
    const r = await fetch(url.replace(/\/world\/notify$/, '/world/testers'), { headers: { 'x-world-secret': sec }, signal: AbortSignal.timeout(15000) });
    const j = r.ok ? await r.json() : null;
    if (j && j.ok && j.sc && typeof j.sc === 'object') { kgTst = j.sc; kgRateC = null; console.log('[testers] ' + Object.keys(kgTst).length + ' тестеров'); }
  } catch (e) { console.error('[testers] pull', e && e.message); }
}
setTimeout(kgTstPull, 5000); setInterval(kgTstPull, 10 * 60 * 1000);
function kgRating() {
  if (kgRateC && Date.now() - kgRateAt < 30000) return kgRateC;
  const pl = kgLoad().players || {}, st = kgStats(), rows = [];
  let files = []; try { files = fs.readdirSync(PROFILE_DIR).filter((f) => /^\d+\.json$/.test(f)); } catch (_) {}
  for (const id of new Set([...files.map((f) => f.slice(0, -5)), ...Object.keys(st)])) {
    if (!kgAllowed(id)) continue;
    const kv = profileLoad(id).keys;
    const val = (k) => { try { const o = JSON.parse((kv[k] && kv[k].v) || 'null'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } };
    const inv = val('surv:kw-inv'), hs = val('surv:kw-horse-stats'), mk = val('surv:kw-mob-kills');   // Дрон 02.11: + убитые мобы
    rows.push({ id, n: String((pl[id] && pl[id].name) || 'Лорд').slice(0, 24), g: Math.max(0, Math.floor((Number(inv.crown ?? inv.gold) || 0) + (Number(inv.crownBag ?? inv.purse) || 0))), p: Math.max(0, Math.floor(Number(hs.lvl) || 0)), k: st[id] ? st[id].k : 0, m: Math.max(0, Math.floor(Number(mk.n) || 0)), t: Math.max(0, Math.floor(Number(kgTst[id]) || 0)) });
  }
  const top = (f) => rows.filter((r) => r[f] > 0).sort((a, b) => b[f] - a[f]).map((r) => ({ id: r.id, n: r.n, v: r[f] }));
  kgRateC = { crown: top('g'), pet: top('p'), kills: top('k'), mobs: top('m'), tests: top('t') }; kgRateAt = Date.now();
  return kgRateC;
}
function kgRatingFor(id) {
  const r = kgRating(), out = { kd: kgKd(id) };
  for (const f of ['crown', 'pet', 'kills', 'mobs', 'tests']) { const i = r[f].findIndex((x) => x.id === String(id)); out[f] = r[f].slice(0, 30); out[f + 'Me'] = i >= 0 ? { place: i + 1, v: r[f][i].v } : null; }
  return out;
}
// Дрон 10.10: тело павшего лорда лежит 10 минут, в нём золото из его кошеля — забрать может любой (и сам хозяин).
// Дрон 16.10: тело лежит 15 минут; когда из него всё забрали — пропадает через 5 минут (KG_CORPSE_EMPTY_MS).
// Эфемерно, в памяти. Выдача золота держится в очереди, пока клиент не подтвердит (ca), — не теряется при обрыве ответа.
const KG_CORPSE_MS = 15 * 60 * 1000, KG_CORPSE_LOOT_R = 14, KG_CORPSE_EMPTY_MS = 5 * 60 * 1000;
const KG_CORPSE_CROWN_MS = 30 * 60 * 1000;   // Дрон 20.10: тело с золотом лежит 30 минут (любая смерть, любое место)
const kgCorpses = new Map();      // id тела -> { id, o, n, d:[x,y,z], g, m, until }
const kgCorpseGrant = new Map();  // id лорда -> [{ id, g }]
// XMARK-ALL 08.12.2026 (Дрон ← AnykeyAM: «крестики на всех телах, а то если второй раз погибаешь, то первый крестик пропадает»): крестик живёт, пока лежит тело —
// куча гибели этого лорда (вещи или золото, b 'd'+время гибели ±2 мин) в kgPiles; новая гибель прежние крестики с телом не стирает.
function kgCorpseBody(c) { const k = Number(String(c.id).split(':')[1]) || 0; if (!k) return false; const now = Date.now(); for (const p of kgPiles.values()) if (p.o === c.o && typeof p.b === 'string' && p.b[0] === 'd' && p.q > 0 && p.until > now && Math.abs(parseInt(p.b.slice(1), 36) - k) < 120000) return true; return false; }   // XMARK-ALL
function kgCorpseSweep() { const now = Date.now(); for (const [k, c] of kgCorpses) if (c.until <= now && !(c.g <= 0 && now - (Number(String(c.id).split(':')[1]) || 0) < 3 * 3600 * 1000 && kgCorpseBody(c))) kgCorpses.delete(k); }   // XMARK-ALL
// DTH-POS 07.12.2026 (Дрон ← AnykeyAM: «крестик о местонахождении тела в другом месте, и его там нет»): при гибели с «перелётом» позы (BRAIN-1b C-7)
// золото тела ложится по последней принятой позе, а крестик (kgCorpses) и вещи (кучи с b 'd…') ложились по месту с телефона — в разных местах.
// Теперь крестик и вещи тела берут место золотого тела этого лорда (ce.ground: тот же b, у крестика — время гибели ±2 мин); золота в теле нет —
// то же правило C-7: мир не видел лорда в 80 м от этого места за 30 с — последняя принятая поза. Возвращает единичный вектор, округлённый как раньше.
function kgDthDir(o, b, k, d) {
  const len = Math.hypot(d[0], d[1], d[2]) || 1;
  let u = d.map((v) => v / len);
  try {
    const gs = ce && typeof ce.ground === 'function' ? ce.ground() : [];
    const g = gs.find((x) => x && x.o === String(o) && typeof x.b === 'string' && x.b[0] === 'd' && (b ? x.b === b : Math.abs(parseInt(x.b.slice(1), 36) - k) < 120000));
    if (g && Array.isArray(g.d) && g.d.length === 3 && g.d.every((v) => Number.isFinite(Number(v)))) u = g.d.map(Number);
    else if (!hbCaveRecent(o)) { const r = hbNear(o, d); if (Number.isFinite(r) && r > KG_DTH_NEAR_R) { const l = hbLast(o); if (l) { u = l; kgAbuseLog('dth_pos', o, { r: Math.round(r), b: b || 'cp' }); } } }
  } catch (_) { /* место с телефона */ }
  return u.map((v) => Math.round(v * 1e5) / 1e5);
}
function kgCorpseAdd(o, name, cp) {
  if (ce && cp && typeof cp === 'object' && ce.on(o)) cp.g = 0;   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений: в режиме CROWN золото в тело не кладётся
  if (!cp || typeof cp !== 'object' || !Array.isArray(cp.d) || cp.d.length !== 3) return null;
  const k = Math.floor(Number(cp.k) || 0), d = cp.d.map(Number);
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!k || !(len > 0.5) || !d.every(Number.isFinite)) return k || null;
  const id = String(o) + ':' + k;
  kgCorpseSweep();
  if (!kgCorpses.has(id)) {
    for (const [ck, c] of kgCorpses) if (c.o === String(o) && c.g <= 0 && !kgCorpseBody(c)) kgCorpses.delete(ck);   // пустые прежние тела того же лорда не копим   // XMARK-ALL: тело ещё лежит — крестик остаётся
    kgCorpses.set(id, { id, o: String(o), n: String(name || 'Лорд').slice(0, 24), d: kgDthDir(o, '', k, d),   // DTH-POS 07.12: крестик тела — там же, где тело с золотом и вещами
      g: Math.max(0, Math.min(1e9, Math.floor(Number(cp.g) || 0))), m: String(cp.m || '').slice(0, 40), cv: Math.max(0, Math.min(999, Math.floor(Number(cp.cv) || 0))), until: Date.now() + (Math.floor(Number(cp.g) || 0) > 0 ? KG_CORPSE_CROWN_MS : KG_CORPSE_MS) * (Number(cp.x) === 2 ? 2 : 1) });   // x:2 — умение «Бережливый»
  }
  return k;
}
function kgCorpseLoot(id, cid, d) {
  kgCorpseSweep();
  const c = kgCorpses.get(String(cid || ''));
  if (!c || c.g <= 0) return;
  if (ce && ce.on(id)) return;   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений: включённый не берёт голду из тел
  const len = Math.hypot(Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0);
  if (!(len > 1)) return;
  const dot = (d.x * c.d[0] + d.y * c.d[1] + d.z * c.d[2]) / len;
  if (Math.acos(Math.max(-1, Math.min(1, dot))) * KG_PLANET_R > KG_CORPSE_LOOT_R) return;
  const q = kgCorpseGrant.get(String(id)) || [];
  q.push({ id: c.id, g: c.g });
  kgCorpseGrant.set(String(id), q);
  c.g = 0;
  c.until = Math.min(c.until, Date.now() + KG_CORPSE_EMPTY_MS);
}
function kgCorpseAck(id, list) {
  const q = kgCorpseGrant.get(String(id));
  if (!q || !Array.isArray(list)) return;
  const done = new Set(list.slice(0, 40).map(String));
  const rest = q.filter((x) => !done.has(x.id));
  if (rest.length) kgCorpseGrant.set(String(id), rest); else kgCorpseGrant.delete(String(id));
}
function kgCorpseView(id, d) {
  const out = {};
  if (d.cp) { const k = kgCorpseAdd(id, d.name, d.cp); if (k) out.cpOk = k; }
  if (d.ca) kgCorpseAck(id, d.ca);
  if (d.cl) kgCorpseLoot(id, d.cl, d);
  kgCorpseSweep();
  const now = Date.now();
  out.cps = [...kgCorpses.values()].slice(-60).map((c) => ({ id: c.id, o: c.o, n: c.n, d: c.d, g: c.g, m: c.m, t: c.until - now, ...(c.cv ? { cv: c.cv } : {}) }));   // Дрон 02.11: cv — тело лежит в пещере (материк и этаж)
  const q = kgCorpseGrant.get(String(id));
  if (q && q.length) out.cg = q.slice(0, 20);
  Object.assign(out, kgPileView(id, d));   // Дрон 21.10: груз на земле
  return out;
}
// Дрон 21.10: груз на земле. «Оставить телегу» и гибель лорда — груз телеги и ноша в руках ложатся на землю (gp), лежат час.
// Набрать может любой лорд рядом (gt: { id, q }) — сколько просит, но не больше, чем лежит; выдача в очереди до подтверждения (ga).
// Дрон 23.10 (3): брошенное золото — тоже общая кучка (r: 'gold'): видят все, забрать может любой, лежит сутки; рядом с другой кучкой золота ссыпается в неё.
// Дрон 23.10 (4): из сумки на землю бросается всё, кроме квадрата (шкуры по сортам pelt0..2, шкура-трофей rug); брошенное из сумки, золото тоже, лежит 30 минут и сгорает.
const KG_PILE_CROWN_MS = 30 * 60 * 1000, KG_PILE_CROWN_MERGE = 1.1, kgPileSeen = new Map();   // seen: id броска -> время (повтор того же броска не удваивает)
// Дрон 23.10 (7): сумка на земле — всё, что было у лорда при гибели, и груз телеги, уехавшей на стоянку: у всех частей один ключ b,
// клиент рисует их одной сумкой и открывает окном. Лежит час (с «Бережливым» x:2 — вдвое дольше), золото в сумке ни с чем не ссыпается.
const KG_PILE_RAID_MS = 10 * 60 * 1000;   // Дрон 29.10 (3): мешок из взломанного склада — 10 мин, потом сгорает
const KG_PILE_BAG = ['crown', 'pelt0', 'pelt1', 'pelt2', 'rug', 'scroll', 'item'], kgPileMs = (r, b, x) => (b && b.startsWith('raid-') ? KG_PILE_RAID_MS : b ? KG_PILE_MS * (x === 2 ? 2 : 1) : KG_PILE_BAG.includes(r) ? KG_PILE_CROWN_MS : KG_PILE_MS);
const kgPileB = (b) => (typeof b === 'string' ? b.replace(/[^\w:-]/g, '').slice(0, 40) : '');
const KG_PILE_MS = 60 * 60 * 1000, KG_PILE_R = 10, KG_PILE_RES = ['wood', 'stone', 'food', 'crown', 'pelt0', 'pelt1', 'pelt2', 'rug', 'scroll', 'item'], KG_PILE_FILE = KG_DIR + '/ground-piles.json';
const kgPiles = new Map();      // id -> { id, o, n, d:[x,y,z], r, m, q, until }
const kgPileGrant = new Map();  // id лорда -> [{ id, r, m, q }]
let kgPileDirty = false, kgPileSeq = 0;
try { const a = JSON.parse(fs.readFileSync(KG_PILE_FILE, 'utf8')); if (Array.isArray(a)) for (const p of a) if (p && p.id && p.until > Date.now() && p.q > 0) { if (p.r === 'gold') p.r = 'crown'; p.until = Math.min(p.until, Date.now() + kgPileMs(p.r, p.b, p.x)); kgPiles.set(p.id, p); } } catch (_) {}
setInterval(() => { if (!kgPileDirty) return; try { fs.writeFileSync(KG_PILE_FILE + '.tmp', JSON.stringify([...kgPiles.values()])); fs.renameSync(KG_PILE_FILE + '.tmp', KG_PILE_FILE); kgPileDirty = false; } catch (e) { console.error('[mp] piles save', e && e.message); } }, 3000);
// CE-BAG: кучки CROWN на земле ведёт crown-econ (там сумма и срок), здесь только их показ как кучки-сумки
function kgCeSync() {
  if (!ce) return;
  let gr = []; try { gr = ce.ground(); } catch (e) { console.error('[ce] ground', e && e.message); return; }
  const live = new Set();
  for (const g of gr) {
    live.add(g.id);
    const p = kgPiles.get(g.id);
    if (!p) { kgPiles.set(g.id, { id: g.id, o: g.o, n: g.n, d: g.d, r: 'crown', m: 0, q: g.q, until: g.until, b: g.b, ...(g.x ? { x: g.x } : {}), ce: 1 }); kgPileDirty = true; }
    else if (p.q !== g.q || p.until !== g.until || !p.ce) { p.q = g.q; p.until = g.until; p.ce = 1; kgPileDirty = true; }
  }
  for (const [k, p] of kgPiles) if (p.ce && !live.has(k)) { kgPiles.delete(k); kgPileDirty = true; }
}
function kgPileSweep() { const now = Date.now(); for (const [k, t] of kgPileSeen) if (now - t > 2 * KG_PILE_MS) kgPileSeen.delete(k); for (const [k, p] of kgPiles) if (p.until <= now || p.q <= 0) { if (p.it) kgItemLog('expire', p); kgPiles.delete(k); kgPileDirty = true; } }   // DTH-GEAR 06.12: сгоревшая вещь — в журнал
// DTH-GEAR 06.12 (Дрон ← AnykeyAM: «убили два раза, около трупов нет своего снаряжения»): журнал вещей на земле — кто уронил, кто поднял, что сгорело.
// Только для чтения (разбор жалоб), на игру не влияет. Файл mp-data/item-piles.jsonl, без ротации.
function kgItemLog(ev, p, by) { try { fs.appendFileSync(KG_DIR + '/item-piles.jsonl', JSON.stringify({ ts: Date.now(), ev, id: p.id, o: p.o, ...(by ? { by } : {}), ...(p.b ? { b: p.b } : {}), it: p.it }) + '\n'); } catch (e) { console.error('[mp] item-piles log', e && e.message); } }
// CORPSE-SCR 11.11 (Дрон: «заточки выпадают при смерти как кровн, их можно выкинуть из сумки»): свитки на земле — кучка r:'scroll'.
// Снимает с сумки и кладёт в сумку сервер (профиль new-lands, nlBpTake/nlBpGive), клиенту не верим; bpm — какие свитки лежат { ключ: шт }.
function kgBpPart(p, q, take) {
  const src = p.bpm && typeof p.bpm === 'object' ? p.bpm : { U: p.q }, m = {};
  let left = q;
  for (const k of Object.keys(src)) { if (left <= 0) break; const a = Math.min(left, Math.floor(Number(src[k]) || 0)); if (a > 0) { m[k] = a; left -= a; } }
  if (left > 0) m.U = (m.U || 0) + left;
  if (take) { for (const k in m) { src[k] = (Math.floor(Number(src[k]) || 0)) - m[k]; if (!(src[k] > 0)) delete src[k]; } p.bpm = src; }
  return m;
}
/** Лорд пал: все свитки из сумки — частью той же сумки на земле (ключ b как у CROWN из crown-econ), лежат как она. Места нет — остаются в сумке. */
function kgBpDeath(id, k, x) {
  if (!nlMod || !nlMod.nlBpTake) return;
  const pid = String(id) + ':sd' + k;
  if (kgPiles.has(pid)) return;
  const pl = kgLoad().players[String(id)] || {};
  let d = Array.isArray(x && x.d) && x.d.length === 3 ? x.d.map(Number) : null;
  if (!d || !d.every(Number.isFinite) || !(Math.hypot(d[0], d[1], d[2]) > 0.5)) d = pl.y != null ? [Number(pl.x) || 0, Number(pl.y) || 0, Number(pl.z) || 0] : null;
  if (!d || !(Math.hypot(d[0], d[1], d[2]) > 0.5)) return;
  const r = nlMod.nlBpTake(id, Infinity);
  if (!r || !(r.n > 0)) return;
  const len = Math.hypot(d[0], d[1], d[2]), b = 'd' + k.toString(36), xx = x && Number(x.x) === 2 ? 2 : 0;
  kgPiles.set(pid, { id: pid, o: String(id), n: String(pl.name || 'Лорд').slice(0, 24), d: d.map((v) => Math.round(v / len * 1e5) / 1e5), r: 'scroll', m: 0, q: r.n, bpm: r.m, until: Date.now() + kgPileMs('scroll', b, xx), b, ...(xx ? { x: xx } : {}) });
  kgPileDirty = true;
  console.log('[bp] death ' + id + ' scrolls ' + r.n);
}
function kgPileAdd(o, name, gp, bad) {   // DTH-GEAR 06.12: bad — массив, сюда уходят ключи вещей, которые на землю НЕ легли (клиент вернёт их в сумку)
  if (!gp || typeof gp !== 'object') return null;
  if (gp.r === 'gold') gp = { ...gp, r: 'crown' };   // CE-NOGOLD2: кэш старого клиента
  if (ce && gp.r === 'crown' && ce.on(o)) return Math.floor(Number(gp.k) || 0) || null;   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений: CROWN на землю не бросается
  const k = Math.floor(Number(gp.k) || 0);
  if (!k) return null;
  const d = Array.isArray(gp.d) && gp.d.length === 3 ? gp.d.map(Number) : [0, 0, 0], len = Math.hypot(d[0], d[1], d[2]);
  let q = Math.floor(Number(gp.q) || 0);
  const b = kgPileB(gp.b), x = b && Number(gp.x) === 2 ? 2 : 0;
  const id = String(o) + ':' + k;
  if (!(len > 0.5) || !d.every(Number.isFinite) || !KG_PILE_RES.includes(gp.r) || !(q > 0) || Date.now() - k > kgPileMs(gp.r, b, x)) { if (gp.r === 'item' && bad && !kgPiles.has(id) && !kgPileSeen.has(id)) bad.push(k); return k; }   // DTH-GEAR 06.12: отвергнутая вещь, которой на земле нет, — в gpBad (клиент вернёт её в сумку)
  if (KG_PILE_BAG.includes(gp.r)) {   // Дрон 23.10 (3)
    if (kgPiles.has(id) || kgPileSeen.has(id)) return k;
    kgPileSeen.set(id, Date.now());
  }
  let bpm = null, it = null;
  // ITEMS-2011 20.11 (Дрон: «все вещи кроме NFT выпадают при смерти; вещи можно выкинуть на землю»): вещь — r 'item', q 1, it — описание (JSON от клиента, ≤ 400 знаков).
  // Вещи живут в профиле клиента (surv:owned / surv:craft), сервер их только хранит на земле и выдаёт подобравшему (gg с it).
  if (gp.r === 'item') {
    it = typeof gp.it === 'string' && gp.it.length <= 400 && /^\{"(o|c)":/.test(gp.it) ? gp.it : null;
    if (!it || !b || kgPiles.size >= 2000) { kgPileSeen.delete(id); if (bad) bad.push(k); return k; }   // DTH-GEAR 06.12: не легла — клиент вернёт вещь в сумку; отметку «видено» снимаем, повтор записи проверится заново
    q = 1;
  }
  if (gp.r === 'scroll') {   // CORPSE-SCR 11.11: бросил свитки — снимает сервер из сумки профиля (сколько есть), не больше 1000
    if (kgPiles.size >= 2000) return k;
    const r = nlMod && nlMod.nlBpTake ? nlMod.nlBpTake(o, Math.min(q, 1000)) : null;
    if (!r || !(r.n > 0)) return k;
    q = r.n; bpm = r.m;
  }
  if (gp.r === 'crown' && !b) {
    const u = d.map((v) => v / len);
    for (const p of kgPiles.values()) {
      if (p.r !== 'crown' || p.b) continue;   // в сумку на земле не ссыпается
      const dot = u[0] * p.d[0] + u[1] * p.d[1] + u[2] * p.d[2];
      if (Math.acos(Math.max(-1, Math.min(1, dot))) * KG_PLANET_R > KG_PILE_CROWN_MERGE) continue;
      p.q = Math.min(p.q + q, 1e9); p.until = Date.now() + KG_PILE_CROWN_MS; kgPileDirty = true;
      return k;
    }
  }
  if (!kgPiles.has(id) && kgPiles.size < 2000) {
    kgPiles.set(id, { id, o: String(o), n: String(name || 'Лорд').slice(0, 24), d: b && b[0] === 'd' ? kgDthDir(o, b, 0, d) : d.map((v) => Math.round(v / len * 1e5) / 1e5), r: gp.r, m: gp.m ? 1 : 0, q: Math.min(q, gp.r === 'crown' ? 1e9 : KG_PILE_BAG.includes(gp.r) ? 1e4 : 1e7), until: Date.now() + kgPileMs(gp.r, b, x), ...(b ? { b } : {}), ...(x ? { x } : {}), ...(bpm ? { bpm } : {}), ...(it ? { it } : {}) });
    kgPileDirty = true;
    if (it) kgItemLog('add', kgPiles.get(id));   // DTH-GEAR 06.12: вещь легла на землю — в журнал
  } else if (bpm && nlMod && nlMod.nlBpGive) nlMod.nlBpGive(o, bpm);   // CORPSE-SCR: не легло — свитки обратно в сумку
  return k;
}
function kgPileTake(id, gt, d) {
  if (!gt || typeof gt !== 'object') return;
  const p = kgPiles.get(String(gt.id || ''));
  const want = Math.floor(Number(gt.q) || 0);
  if (!p || p.q <= 0 || !(want > 0)) return;
  if (p.ce && !(ce && ce.on(id))) return;   // CE-BAG: кучку CROWN подбирают только игроки в режиме CROWN
  if (!p.ce && ce && p.r === 'crown' && ce.on(id)) return;   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений: включённый не берёт кучки голды
  const len = Math.hypot(Number(d.x) || 0, Number(d.y) || 0, Number(d.z) || 0);
  if (!(len > 1)) return;
  const dot = (d.x * p.d[0] + d.y * p.d[1] + d.z * p.d[2]) / len;
  if (Math.acos(Math.max(-1, Math.min(1, dot))) * KG_PLANET_R > KG_PILE_R) return;
  if (p.ce) { try { ce.groundTake(id, p.id, want); } catch (e) { console.error('[ce] groundTake', e && e.message); } kgCeSync(); return; }   // CE-BAG: количество решает сервер экономики, зачисление — в сумку как «в игре»
  const q = Math.min(want, p.q);
  if (p.r === 'scroll') { const m = kgBpPart(p, q, false); if (!(nlMod && nlMod.nlBpGive && nlMod.nlBpGive(id, m) > 0)) return; kgBpPart(p, q, true); }   // CORPSE-SCR 11.11: свитки — сразу в сумку профиля, клиенту выдача только для показа
  p.q -= q; kgPileDirty = true;
  if (p.it) kgItemLog('take', p, id);   // DTH-GEAR 06.12: кто поднял вещь — в журнал
  const g = kgPileGrant.get(String(id)) || [];
  g.push({ id: p.id + ':' + Date.now() + ':' + (++kgPileSeq), r: p.r, m: p.m, q, ...(p.it ? { it: p.it } : {}) });   // ITEMS-2011: вещь
  kgPileGrant.set(String(id), g);
  if (p.q <= 0) kgPiles.delete(p.id);
}
function kgPileView(id, d) {
  const out = {};
  kgCeSync();   // CE-BAG
  if (Array.isArray(d.gp)) { const ok = [], bad = []; for (const gp of d.gp.slice(0, 12)) { const k = kgPileAdd(id, d.name, gp, bad); if (k && !bad.includes(k)) ok.push(k); } if (ok.length) out.gpOk = ok; if (bad.length) out.gpBad = bad; }   // DTH-GEAR 06.12: gpBad — вещи, которые на землю не легли (клиент вернёт их в сумку)
  if (Array.isArray(d.ga)) {
    const q = kgPileGrant.get(String(id));
    if (q) { const done = new Set(d.ga.slice(0, 40).map(String)), rest = q.filter((x) => !done.has(x.id)); if (rest.length) kgPileGrant.set(String(id), rest); else kgPileGrant.delete(String(id)); }
  }
  if (Array.isArray(d.gt)) for (const x of d.gt.slice(0, 16)) kgPileTake(id, x, d);   // Дрон 23.10 (7): из сумки — несколько частей разом
  else if (d.gt) kgPileTake(id, d.gt, d);
  kgCeSync();   // CE-BAG
  kgPileSweep();
  const now = Date.now();
  out.gps = [...kgPiles.values()].slice(-300).map((p) => ({ id: p.id, o: p.o, n: p.n, d: p.d, r: p.r, ...(p.m ? { m: 1 } : {}), ...(p.b ? { b: p.b } : {}), ...(p.it ? { it: p.it } : {}), q: p.q, t: p.until - now }));
  out.gpi = 1;   // ITEMS-2011: сервер принимает вещи на землю
  const g = kgPileGrant.get(String(id));
  if (g && g.length) out.gg = g.slice(0, 20);
  return out;
}
function kgTakeHits(id) { const q = kgHitQ.get(String(id)); if (!q || !q.length) return []; kgHitQ.delete(String(id)); return q; }
// Тёмные земли (Олег 03.10): Сурмаг — общий запас ХП на всех лордов. Клиенты шлют свой урон с /kingdoms/pos (sm),
// сервер восстанавливает ХП по времени: четверо лучших героев не перебивают восстановление, пятеро прокачанных — да.
const KG_SM_MAX = 20000, KG_SM_REGEN = 0, KG_SM_RESPAWN = 30 * 60 * 1000, KG_SM_HIT_MAX = 400;   // Олег 20.11: запас 20 000 и больше не пополняется (было 24 000, +330/с)
// Дрон 10.10: бить можно толпой, но награда и опыт — одному: тому, кто нанёс больше урона (dmg по игрокам, top — победитель).
const kgSm = { hp: KG_SM_MAX, at: Date.now(), deadUntil: 0, dmg: new Map(), top: '', who: [] };
function kgSurmag(dmg, id) {
  const now = Date.now();
  if (kgSm.deadUntil) {
    try { if (kgSm.s2w) { if (s2Flying()) kgSm.deadUntil = Math.max(kgSm.deadUntil, now + 60000); else { kgSm.deadUntil = Math.min(kgSm.deadUntil, now + 60000); kgSm.s2w = 0; } } } catch (_) {}   // OILFULL 23.11 (Олег): маленький и огромный — один Сурмаг-оборотень: пока демон в небе, руины пусты; облёт кончился — через минуту он снова маленький в руинах
    if (now < kgSm.deadUntil) return { hp: 0, max: KG_SM_MAX, dead: kgSm.deadUntil - now, win: kgSm.who.includes(String(id)) ? kgSm.who.length : 0 };
    kgSm.deadUntil = 0; kgSm.hp = KG_SM_MAX; kgSm.at = now; kgSm.top = ''; kgSm.who = [];
  }
  { let rg = KG_SM_REGEN; try { rg = oilRegen(now); } catch (_) {} kgSm.hp = Math.min(KG_SM_MAX, kgSm.hp + rg * (now - kgSm.at) / 1000); } kgSm.at = now;   // OILFULL 23.11: Жажда Сурмага
  if (kgSm.hp >= KG_SM_MAX) kgSm.dmg.clear();   // отлечился полностью — счёт урона заново
  const n = Math.max(0, Math.min(KG_SM_HIT_MAX, Number(dmg) || 0));
  if (n > 0) {
    kgSm.hp -= n;
    kgSm.dmg.set(String(id), (kgSm.dmg.get(String(id)) || 0) + n);
    if (kgSm.hp <= 0) {
      kgSm.hp = 0; kgSm.deadUntil = now + KG_SM_RESPAWN;
      // Олег 14.10: награда — всем, кто бил, поровну (win — на скольких делить; 0 — не бил)
      kgSm.who = [...kgSm.dmg.keys()];
      if (qMod) qMod.onSurmag(kgSm.who);
      try { s2Wake(kgSm.who, 'surmag'); } catch (e) { console.error('[s2] wake', e && e.message); } try { kgSm.s2w = s2Flying() ? 1 : 0; } catch (_) {}   // OILFULL 23.11: обернулся демоном   // S2FULL 23.11: прогнали маленького — встаёт огромный (каждый раз)   // Джарвис 17.10 (квесты): рейд на Сурмага — только отсюда; ключ 'surmag' в mb не засчитывается (раунд 1, TEST-1 B2)
      kgSm.dmg.clear();
      return { hp: 0, max: KG_SM_MAX, dead: KG_SM_RESPAWN, win: kgSm.who.includes(String(id)) ? kgSm.who.length : 0 };
    }
  }
  let rgv = 0; try { rgv = Math.round(oilRegen(now)); } catch (_) {}
  return { hp: Math.round(kgSm.hp), max: KG_SM_MAX, dead: 0, rg: rgv };   // OILFULL 23.11: rg — лечение в секунду
}
// Дрон 10.10 (4): монстры планеты общие для всех лордов. Клиенты шлют свой урон (mb: [ключ, урон, макс. жизни, добил]),
// сервер копит урон по игрокам; на смерти лучший по урону получает win — добыча и опыт только ему.
// Запись живёт, пока идёт бой: минута без ударов — монстр отлечился; убитый виден всем 20 с.
// Олег 14.10: «награда за убитого делится на тех, кто с ним воевал, поровну» — на смерти запоминаем всех, кто бил
// (m.who), и каждому отвечаем числом участников: клиент делит добычу на него. Убитый помнится, пока не возродится
// (у каждого вида своё время), — зашедший позже видит тело, а не живого. Ответ — только изменения после mbv клиента.
const KG_MOB_RESP = { w: 900000, m: 900000, l: 900000, n: 600000, e: 900000, b: 360000 };   // Дрон 08.11: монстры материков встают через 15 мин (n — нафты Кагуна, как было)   // COOP-BEAR 24.12: b — медведи, тело лежит до возрождения (6 мин)
const kgMobs = new Map(); let kgMobF = Date.now(), kgMobU = Date.now();   // SYNC-2512: версия изменений не начинается с нуля после перезапуска — клиенты со старым mbv получают всё
/** CE-CROWN: общий монстр key убит и id его бил — true; жив или не бил — false; записи нет — null. */
function kgMobDeadFor(key, id) { const m = kgMobs.get(String(key)); if (!m) return null; if (!m.dead) return false; return m.who.includes(String(id)); }
/** BRAIN-0 E2 (07.12.2026): вид зверя из записи боя (так его назвал клиент в ударах mb), '' — записи нет. */
function kgMobKindFor(key) { const m = kgMobs.get(String(key)); return (m && m.kind) || ''; }
/** BRAIN-0 E2: кого вытеснить из полной таблицы зверей: сначала давно убитых (тела отлежались), потом отлечившихся, в конце — тех, по кому давно не били. */
function kgMobStalest() { let bk = null, bs = Infinity; for (const [k, m] of kgMobs) { const s = (m.dead ? 0 : m.heal ? 1 : 2) * 1e15 + m.at; if (s < bs) { bs = s; bk = k; } } return bk; }
/** BRAIN-1b S-1: минимальные жизни общего зверя по виду — 90% честного минимума клиента (всё ×2, олень без ×2).
 * Гробницы 15–30 — зона охоты (лучники — с «a», ×0,65), tomb35 — босс кладбища. По первой букве ключа: l — люмины, m — мораки, n — нафты, e — орлы.
 * Вид не назван — по первой букве ключа; незнакомый — как у оленя. Клиент не может назвать «1 жизнь» и уложить вожака одним ударом. */
const KG_MOB_HP = { '': 820, deer: 820, wolf: 2300, alpha: 9300, ealpha: 279000, skel: 2000, bskel: 10600, tomb15: 2200, tomb15a: 1400, tomb20: 2300, tomb20a: 1500, tomb25: 2600, tomb25a: 1690, tomb30: 2800, tomb30a: 1820, tomb35: 13500, tomb35a: 8700, tguard: 21600, tking: 61200 };
const KG_MOB_HP_K = { l: 1300, m: 3300, n: 5200, e: 1250, b: 1890 };   // COOP-BEAR 24.12: медведь 15 ур. — 2100, 90%
function kgMobFloor(k, kind) {
  if (kind && KG_MOB_HP[kind] != null) return KG_MOB_HP[kind];
  return KG_MOB_HP_K[String(k)[0]] || KG_MOB_HP[''];   // вид не назван или незнакомый — по букве ключа, иначе как у оленя
}
// ELITE-WOLF 09.12 (Дрон): элитные вожаки дневных стай — раз в сутки (МСК) по одному на материк. Сервер помнит убитых сегодня (не больше EW_DAY_MAX)
// и кто их бил: 100 000 🪙 добычи crown-econ.mjs отдаёт только им и не больше одного раза на вожака. Файл mp-data/elite-wolf.json, журнал elite-wolf.jsonl.
const EW_DAY_MAX = 3, EW_FILE = KG_DIR + '/elite-wolf.json', EW_LOG = KG_DIR + '/elite-wolf.jsonl';
const ewDk = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
let ewSt = null;
function ewSave() { try { fs.writeFileSync(EW_FILE + '.tmp', JSON.stringify(ewSt)); fs.renameSync(EW_FILE + '.tmp', EW_FILE); } catch (e) { console.error('[elite-wolf] save', e && e.message); } }
function ewState() {
  if (!ewSt) { try { ewSt = JSON.parse(fs.readFileSync(EW_FILE, 'utf8')); } catch (_) { ewSt = null; } if (!ewSt || typeof ewSt !== 'object' || !ewSt.k || !ewSt.keys) ewSt = { k: ewDk(), keys: {} }; }
  if (ewSt.k !== ewDk()) { ewSt.prev = { k: ewSt.k, keys: ewSt.keys }; ewSt.k = ewDk(); ewSt.keys = {}; ewSave(); }
  return ewSt;
}
function ewKill(k, who) {
  const s = ewState();
  if (s.keys[k]) return;
  const ws = who.map(String);
  if (Object.keys(s.keys).length >= EW_DAY_MAX) { try { fs.appendFileSync(EW_LOG, JSON.stringify({ t: Date.now(), ev: 'over', k, who: ws }) + '\n'); } catch (_) {} return; }
  s.keys[k] = { t: Date.now(), who: ws }; ewSave();
  try { fs.appendFileSync(EW_LOG, JSON.stringify({ t: Date.now(), ev: 'kill', k, who: ws }) + '\n'); } catch (_) {}
}
/** Кто бил элитного вожака k (убит сегодня или вчера по МСК); null — не элитный или не убит. */
function ewWho(k) { const s = ewState(), e = s.keys[k] || (s.prev && s.prev.keys && s.prev.keys[k]); return e ? e.who : null; }
function ewOut() { const ks = Object.keys(ewState().keys); return ks.length ? { mbe: ks } : {}; }
function kgMobHits(list, id, since) {
  const now = Date.now(); id = String(id);
  for (const [k, m] of kgMobs) {
    if (m.dead) { if (now - m.dead > (KG_MOB_RESP[k[0]] || 60000)) kgMobs.delete(k); }
    else if (now - m.at > 60000) {
      // минуту без ударов — отлечился: сначала говорим всем «жизни полные», потом забываем
      if (m.heal) kgMobs.delete(k); else { m.heal = 1; m.hp = m.max; m.dmg.clear(); m.at = now - 30000; m.u = ++kgMobU; }
    }
  }
  if (Array.isArray(list)) for (const r of list.slice(0, 16)) {
    if (!Array.isArray(r)) continue;
    const k = String(r[0] || '').slice(0, 16), kind = r[4] ? String(r[4]).slice(0, 8) : '', twS = id.startsWith('tw'), n = sgcMobN(id, Math.max(0, Math.min(5000, Number(r[1]) || 0))), max = Math.max(1, Math.min(1e6, Number(r[2]) || 1), twS ? 0 : kgMobFloor(k, kind));   // BRAIN-1b S-1: жизни зверя — не меньше таблицы сервера по виду
    const ewH = Math.max(0, Number(r[5]) || 0);   // ELITE-WOLF 09.12: лечение вожака лекарем стаи (только элитному, не больше 3% за раз)
    if (!k || !(n > 0 || r[3] || ewH)) continue;
    let m = kgMobs.get(k);
    if (ewH && !(n > 0 || r[3])) { if (m && !m.dead && m.kind === 'ealpha') { m.hp = Math.min(m.max, m.hp + Math.min(ewH, m.max * 0.03)); m.at = now; m.u = ++kgMobU; } continue; }
    if (m && m.dead) {
      if (now - m.dead < 15000) continue;   // уже убит — опоздавший урон не в счёт
      kgMobs.delete(k); m = undefined;      // бьют снова — у них он уже возродился (скелеты встают раньше волков): новый бой
    }
    if (!m) { if (kgMobs.size > 3000) { const old = kgMobStalest(); if (old) kgMobs.delete(old); } m = { hp: max, max, at: now, dmg: new Map(), dead: 0, who: [], f: ++kgMobF, u: 0 }; kgMobs.set(k, m); }   // BRAIN-0 E2: таблица полна — вытесняем самую ненужную запись (иначе новый бой не запишется и добыча с тела получит отказ)
    if (m.heal) { m.heal = 0; m.hp = m.max; }
    m.at = now; m.hp -= n; m.u = ++kgMobU;
    if (ewH && m.kind === 'ealpha') m.hp = Math.min(m.max, m.hp + Math.min(ewH, m.max * 0.03));   // ELITE-WOLF
    if (kind && kind !== m.kind) { const f2 = twS ? 0 : kgMobFloor(k, kind); if (f2 > m.max) { m.hp += f2 - m.max; m.max = f2; } m.kind = kind; }   // Джарвис 17.10 (квесты): вид монстра — пятый элемент mb (wolf, alpha, tomb15a, tguard…)   // BRAIN-1b S-1: вид пришёл позже первой строки — жизни дополняем до таблицы
    if (n > 0) m.dmg.set(id, (m.dmg.get(id) || 0) + n);
    if (m.hp <= 0 || (r[3] && m.hp <= m.max * 0.15)) {
      m.hp = 0; m.dead = now;
      if (!m.dmg.size) m.dmg.set(id, 1);
      m.who = [...m.dmg.keys()];
      if (m.kind === 'ealpha') ewKill(k, m.who);   // ELITE-WOLF 09.12
      if (qMod) qMod.onKill(m.who, k, m.kind || '', m.max, m.f);   // Джарвис 17.10 (квесты): смерть — каждому из бивших
      m.dmg.clear();
    }
  }
  const s = Number(since) || 0, out = {};
  for (const [k, m] of kgMobs) {
    if (s && m.u <= s) continue;
    // [жизни, убит, на скольких делить добычу (0 — ты не бил), номер смерти, сколько секунд лежит]
    out[k] = [Math.round(m.hp), m.dead ? 1 : 0, m.dead && m.who.includes(id) ? m.who.length : 0, m.f, m.dead ? Math.round((now - m.dead) / 1000) : 0];
  }
  return { mb: out, mbv: kgMobU, ...ewOut() };   // ELITE-WOLF: mbe — убитые сегодня элитные вожаки
}
// Олег 14.10: «все видят одних и тех же мобов». Монстра в бою ведёт один клиент — тот, на кого он напал первым
// (его ИИ и решает, куда бежать и кого кусать). Он шлёт положение (mp), остальные рядом получают его и рисуют
// монстра там же. Ведущий пропал на 1.5 с — монстра подхватывает следующий.
const KG_MP_TTL = 1500, KG_MP_R = 420;
const kgMpFight = (m) => m === 'chase' || m === 'attack' || m === 'charge' || m === 'grab';   // MOB-OWN 17.12   // COOP-BEAR 24.12: рывок и хватка медведя — тоже бой
// SYNC-2512 (MOB-OWN): боевые режимы Мораков, Люминов, нафтов и орлов (по первой букве ключа) — как в их файлах клиента.
const KG_MP_FIGHT2 = { m: ['scream', 'leap', 'pounce', 'spit'], l: ['scream'], n: ['rise', 'dive'], e: ['stalk', 'dive', 'strike', 'hover', 'latch', 'climb'] };
const kgMpFightK = (k, m) => kgMpFight(m) || !!KG_MP_FIGHT2[k[0]]?.includes(m);
const kgMobPos = new Map();   // ключ → { o: id ведущего, at, s: [dx,dy,dz, fx,fy,fz, режим, скорость, подъём] }
function kgMobPose(list, id, d) {
  const now = Date.now(); id = String(id);
  if (Array.isArray(list)) for (const r of list.slice(0, 12)) {
    if (!Array.isArray(r) || r.length < 10) continue;
    const k = String(r[0] || '').slice(0, 16);
    if (!k) continue;
    const e = kgMobPos.get(k);
    if (e && e.o !== id && now - e.at < KG_MP_TTL && !(kgMpFightK(k, r[7]) && !kgMpFightK(k, e.s[6]))) continue;   // уже ведёт другой   // MOB-OWN 17.12: ведущего без боя (возврат, маршрут) перебивает тот, с кем зверь дерётся
    const s = r.slice(1, 10).map((v, i) => i === 6 ? String(v).slice(0, 8) : Math.round(Number(v) || 0));
    kgMobPos.set(k, { o: id, at: now, s });
  }
  if (kgMobPos.size > 1500) for (const [k, e] of kgMobPos) if (now - e.at > KG_MP_TTL) kgMobPos.delete(k);
  const px = Number(d.x) || 0, py = Number(d.y) || 0, pz = Number(d.z) || 0;
  const pl = Math.hypot(px, py, pz) || 1, out = [];
  for (const [k, e] of kgMobPos) {
    if (e.o === id || now - e.at > KG_MP_TTL) continue;
    const s = e.s, ml = Math.hypot(s[0], s[1], s[2]) || 1;
    const cos = (px * s[0] + py * s[1] + pz * s[2]) / (pl * ml);
    if (cos < Math.cos(KG_MP_R / 2400)) continue;
    out.push([k, ...s, now - e.at]);   // SYNC-2512: 11-й элемент — возраст точки, мс (старый клиент лишнее не читает)
    if (out.length >= 40) break;
  }
  return out;
}
function kgTakeInbox(id) { const q = kgInbox.get(String(id)); if (!q || !q.length) return []; kgInbox.delete(String(id)); return q; }
// Гектары планеты (Олег 29.09): владельцы участков { [pid]: { o, n, ts, price } } + версия landV.
// Геометрию/цену считает клиент детерминированно; сервер держит владение и не даёт купить дешевле 1 млрд.
const KG_LAND_N = 320;
function kgLand() { const w = kgLoad(); if (!w.land || typeof w.land !== 'object') w.land = {}; if (!Number.isFinite(w.landV)) w.landV = 1; return w; }
function kgLandView() { const w = kgLand(); const tx = w.landTax || {}; const out = {}; for (const k in w.land) { const r = w.land[k]; out[k] = { o: r.o, n: (w.players[r.o] && w.players[r.o].name) || r.n || 'Лорд', ...(tx[k] ? { t: tx[k] } : {}) }; } return { land: out, landV: w.landV }; }
// Дрон 04.10: налог с дохода чужих ратуш на участке. Ничья земля — земля короля, 10%; владелец ставит свои 1–50%.
// Ставки лежат отдельно от w.land (записи владения переписывают «Новые Земли»); доля копится владельцу в w.taxDue
// и уходит ему со следующим /kingdoms/pos, доля короля — в w.kingTax.
const KG_TAX_MIN = 1, KG_TAX_MAX = 70, KG_TAX_RES = ['wood', 'ore', 'food'];
function kgLandTax(id, pid, pct) {
  const w = kgLand(); pid = Math.floor(Number(pid)); pct = Math.round(Number(pct));
  const r = w.land[pid];
  if (!r || String(r.o) !== String(id)) return { ok: false, error: 'not_owner' };
  if (!(pct >= KG_TAX_MIN && pct <= KG_TAX_MAX)) return { ok: false, error: 'bad_tax' };
  if (!w.landTax || typeof w.landTax !== 'object') w.landTax = {};
  w.landTax[pid] = pct; w.landV++; kgSave();
  return { ok: true };
}
// Дрон 08.10 (11): лорд земли убирает чужой квадрат со своего участка. Хозяин квадрата узнаёт об этом в ответе на позу
// (evict) и сам снимает квадрат, сохранив ресурсы; пока он не подтвердил (es:null, np:null), его квадрат не принимается.
function kgEvict(id, name, pid, target) {
  const w = kgLand(); pid = Math.floor(Number(pid)); target = String(target || '');
  const r = w.land[pid];
  if (!r || String(r.o) !== String(id)) return { ok: false, error: 'not_owner' };
  const tp = target !== String(id) ? w.players[target] : null;
  if (!tp || !tp.es || !tp.es.s || (tp.es.pd != null && tp.es.pd !== pid)) return { ok: false, error: 'no_square' };
  tp.evict = { n: String(name || 'Лорд').slice(0, 24) };
  delete tp.es; delete tp.np; delete tp.nr;
  w.estV = (Number(w.estV) || 0) + 1; kgSave();
  return { ok: true };
}
// BRAIN-0 W-3 (07.12.2026, «Всё в мозгу», №8): налог за переработку и десятина приходят в позе ЧИСЛОМ ОТ КЛИЕНТА — участок и сумму до BRAIN-2 называет телефон
// (одной командой можно было принести 3 000 000 сырья). Потолок на лорда за сутки по Москве: KG_TAX_DAY каждого сырья для налога и столько же для десятины,
// за одну позу налога — не больше KG_TAX_POSE. Честные потолки (по коду клиента): после 8 ч отсутствия одна поза несёт до ~60 000 налога
// (переработка 6 ур., богатые работники, ставка 70%), за сутки непрерывной переработки — до ~160 000, десятина с добычи 15 работников — до ~100 000;
// в жизни владельцы получали единицы тысяч в сутки. Ставки в 2–2,5 раза выше честных. Срезанное — в KG_DIR/tax-abuse.jsonl.
// Вернуть как было — удалить вызов kgTaxCap (маркер BRAIN-0 W-3).
const KG_TAX_DAY = 400000, KG_TAX_POSE = 200000;
function kgTaxCap(id, tx) {
  const w = kgLoad(), pr = w.players[String(id)] || (w.players[String(id)] = { name: 'Лорд', ts: Date.now(), raidTs: 0 });
  const dk = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);   // сутки по Москве
  if (!pr.taxDay || pr.taxDay.k !== dk) pr.taxDay = { k: dk };
  const out = { p: tx.p }; let cut = false;
  for (const box of ['r', 'k']) {
    const src = tx[box]; if (!src || typeof src !== 'object') continue; const o = {};
    for (const k of KG_TAX_RES) {
      let n = Math.floor(Number(src[k]) || 0); if (!(n > 0)) continue;
      const ck = box + '_' + k, c = Math.min(n, box === 'r' ? KG_TAX_POSE : Infinity, Math.max(0, KG_TAX_DAY - (pr.taxDay[ck] || 0)));
      if (c !== n) cut = true;
      if (c > 0) { o[k] = c; pr.taxDay[ck] = (pr.taxDay[ck] || 0) + c; }
    }
    out[box] = o;   // пустой объект остаётся: дальнейший код читает tx.r[k] (07.12.2026, правка после выкладки: поза «только десятина» роняла запрос)
  }
  kgSave();
  if (cut) { console.log('[tax] потолок налога', id, JSON.stringify(tx)); try { fs.appendFileSync(KG_DIR + '/tax-abuse.jsonl', JSON.stringify({ t: Date.now(), id: String(id), k: 'tax_cut', tx, out }) + '\n'); } catch (_) {} }
  return out;
}
function kgTaxPay(id, tx) {
  if (!tx || typeof tx !== 'object' || !tx.r || typeof tx.r !== 'object') return false;
  const w = kgLand(); const pid = Math.floor(Number(tx.p));
  if (!(pid >= 0 && pid < KG_LAND_N)) return false;
  const own = w.land[pid] ? String(w.land[pid].o) : '';
  tx = kgTaxCap(id, tx); if (!tx.r && !tx.k) return true;   // BRAIN-0 W-3: всё срезано суточным потолком — клиент считает налог отправленным
  // Дрон 08.10 (5): tx.k — десятина королю с добычи на его месторождениях (берётся и со своей земли)
  if (tx.k && typeof tx.k === 'object') {
    const kb = w.kingTax && typeof w.kingTax === 'object' ? w.kingTax : (w.kingTax = {}); let any = false;
    for (const k of KG_TAX_RES) { const n = Math.min(1e6, Math.max(0, Math.floor(Number(tx.k[k]) || 0))); if (n) { kb[k] = (kb[k] || 0) + n; any = true; } }
    if (any && own === String(id)) kgSave();
    if (any && qMod) qMod.onTithe(id, tx.k);   // Джарвис 17.10 (квесты): десятина Королю
  }
  if (own === String(id)) return true;   // своя земля — налога за переработку нет
  let box;
  if (own) { if (!w.taxDue || typeof w.taxDue !== 'object') w.taxDue = {}; box = w.taxDue[own] || (w.taxDue[own] = {}); }
  else box = w.kingTax && typeof w.kingTax === 'object' ? w.kingTax : (w.kingTax = {});
  for (const k of KG_TAX_RES) { const n = Math.min(1e6, Math.max(0, Math.floor(Number(tx.r[k]) || 0))); if (n) box[k] = (box[k] || 0) + n; }
  if (own) {   // Дрон 06.11: копилка «получено за всё время» — показывается владельцу во вкладке «Земля»
    if (!w.taxGot || typeof w.taxGot !== 'object') w.taxGot = {};
    const got = w.taxGot[own] || (w.taxGot[own] = {});
    for (const k of KG_TAX_RES) { const n = Math.min(1e6, Math.max(0, Math.floor(Number(tx.r[k]) || 0))); if (n) got[k] = (got[k] || 0) + n; }
  }
  kgSave();
  return true;
}
function kgTaxTake(id) {
  const w = kgLoad(); const box = w.taxDue && w.taxDue[String(id)];
  if (!box) return null;
  delete w.taxDue[String(id)]; kgSave();
  return KG_TAX_RES.some((k) => box[k] > 0) ? box : null;
}
// TAXCLAIM 21.11 (Дрон): налог копится в w.taxDue, пока лорд сам не нажмёт «Забрать на склад» (клиент шлёт ключ заявки tc).
// На тот же ключ (обрыв связи, повтор позы) сервер отдаёт тот же налог, а не новый — клиент зачисляет его один раз.
function kgTaxClaim(id, key) {
  id = String(id); key = String(key || '').slice(0, 40);
  if (!key) return null;
  const w = kgLoad();
  if (!w.taxClm || typeof w.taxClm !== 'object') w.taxClm = {};
  const last = w.taxClm[id];
  if (last && last.k === key) return { k: key, box: last.box || {} };
  const box = (w.taxDue && w.taxDue[id]) || {}, out = {};
  for (const k of KG_LT_RES) { const n = Math.max(0, Math.floor(Number(box[k]) || 0)); if (n) out[k] = n; }   // LAND-TAX 16.12: было KG_TAX_RES (без сортов и шкур)
  if (w.taxDue) delete w.taxDue[id];
  w.taxClm[id] = { k: key, box: out, ts: Date.now() };
  kgSave();
  console.log('[taxclaim]', id, key, JSON.stringify(out));
  return { k: key, box: out };
}
// LAND-TAX 16.12.2026 (Дрон): налог с добычи и охоты лорда на чужом гектаре. Поза несёт lt = { [гектар]: { ресурс: штук } } — долю, которую
// клиент уже не положил добытчику (ставка гектара landTax, как за переработку; на ничьей земле — 50% королю, LAND-TAX-50). Хозяину гектара — в «Налог к сбору»
// (w.taxDue) и «получено» (w.taxGot), ничья земля — король (w.kingTax), свой гектар — ничего. Потолок — KG_TAX_DAY в сутки на ресурс. Журнал land-tax.jsonl.
const KG_LT_RES = ['wood', 'ore', 'food', 'oak', 'yew', 'ebony', 'ore_steel', 'ore_silver', 'ore_gold', 'log_oak', 'log_yew', 'log_ebony', 'pelt0', 'pelt1', 'pelt2', 'rug'], KG_KING_HUNT = 50;   // LAND-TAX-50 16.12.2026 (Дрон): на ничьей земле короля 50%, было 10
function kgLandTaxIn(id, lt) {
  if (!lt || typeof lt !== 'object' || Array.isArray(lt)) return false;
  id = String(id); const w = kgLand(), pr = w.players[id] || (w.players[id] = { name: 'Лорд', ts: Date.now(), raidTs: 0 });
  const dk = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  if (!pr.taxDay || pr.taxDay.k !== dk) pr.taxDay = { k: dk };
  const log = [];
  for (const k of Object.keys(lt).slice(0, 8)) {
    const pid = Math.floor(Number(k)), src = lt[k];
    if (!(pid >= 0 && pid < KG_LAND_N) || String(pid) !== k || !src || typeof src !== 'object') continue;
    const own = w.land[pid] ? String(w.land[pid].o) : '';
    if (own === id) continue;
    let box, got = null;
    if (own) { if (!w.taxDue || typeof w.taxDue !== 'object') w.taxDue = {}; box = w.taxDue[own] || (w.taxDue[own] = {}); if (!w.taxGot || typeof w.taxGot !== 'object') w.taxGot = {}; got = w.taxGot[own] || (w.taxGot[own] = {}); }
    else box = w.kingTax && typeof w.kingTax === 'object' ? w.kingTax : (w.kingTax = {});
    const o = {};
    for (const r of KG_LT_RES) {
      const ck = 'l_' + r, n = Math.min(Math.floor(Number(src[r]) || 0), 100000, Math.max(0, KG_TAX_DAY - (pr.taxDay[ck] || 0)));
      if (!(n > 0)) continue;
      pr.taxDay[ck] = (pr.taxDay[ck] || 0) + n; box[r] = (box[r] || 0) + n; if (got) got[r] = (got[r] || 0) + n; o[r] = n;
    }
    if (Object.keys(o).length) log.push({ pid, o: own || 'king', r: o });
  }
  kgSave();
  if (log.length) try { fs.appendFileSync(KG_DIR + '/land-tax.jsonl', JSON.stringify({ t: Date.now(), id, lt: log }) + '\n'); } catch (_) {}
  return true;
}
// LAND-TAX 16.12: гектар под последней позой лорда (для золота со зверя, crown-econ.mjs ltCut): null — свой гектар или вода.
function kgLandTaxAt(id, lp) {
  if (!kgGeoMod || !lp) return null;
  const l = Math.hypot(Number(lp.x), Number(lp.y), Number(lp.z)); if (!(l > 0.5)) return null;
  const pid = kgGeoMod.parcelAt([lp.x / l, lp.y / l, lp.z / l]);
  if (!(pid >= 0 && pid < KG_LAND_N)) return null;
  const w = kgLand(), r = w.land[pid], own = r ? String(r.o) : '';
  if (own === String(id)) return null;
  if (!own) return { pid, pct: KG_KING_HUNT };
  return { pid, o: own, pct: Math.max(KG_TAX_MIN, Math.min(KG_TAX_MAX, Math.round(Number((w.landTax || {})[pid]) || 10))), n: (w.players[own] && w.players[own].name) || r.n || 'Лорд' };
}
function kgLandTaxGot(own, n, king) {
  const w = kgLand();
  if (king) { if (!w.kingTax || typeof w.kingTax !== 'object') w.kingTax = {}; w.kingTax.gold = (w.kingTax.gold || 0) + n; }
  else { if (!w.taxGot || typeof w.taxGot !== 'object') w.taxGot = {}; const g = w.taxGot[own] || (w.taxGot[own] = {}); g.gold = (g.gold || 0) + n; }
  kgSave();
}
function kgAccrue(id) {
  const w = kgLoad(); const p = w.players[id]; if (!p) return;
  const now = Date.now(); const dtMin = (now - (p.ts || now)) / 60000;
  if (dtMin > 0) { p.ts = now; kgSave(); }
}
// Постройки для клиента: ничего (версия совпала) / только изменения (журнал) / полный список.
function kgBuildsPart(w, bv) {
  const cur = Number(w.buildsV) || 0, have = bv == null || bv === '' ? NaN : Number(bv);
  if (Number.isFinite(have)) {
    if (have === cur) return {};
    if (have < cur && kgBuildLog.length && have >= kgBuildLog[0].v - 1) {
      let i = kgBuildLog.length; while (i > 0 && kgBuildLog[i - 1].v > have) i--;
      return { buildsDelta: kgBuildLog.slice(i).map((e) => ({ op: e.op, b: e.b })) };
    }
  }
  return { builds: (w.builds || []).map(kgBuildView) };
}
function kgSnapshot(id, bv) {
  const w = kgLoad(); kgAccrue(id); const p = kgPlayer(id);
  return {
    w: w.w, h: w.h, maxLvl: KG_MAXLVL,
    tiles: w.tiles.map(t => ({ o: t.o, l: t.l, n: t.n || '' })),
    me: { id: String(id), name: p.name, rate: kgIncomeRate(id), raidCd: Math.max(0, KG_RAID_CD - (Date.now() - (p.raidTs || 0))) },
    others: kgOthers(id),
    buildsV: Number(w.buildsV) || 0,
    ...kgBuildsPart(w, bv),
    costs: { claim: 0, build: 0, raid: 0, upgradeBase: 0 },
  };
}
// ── Профиль игрока (Дрон 03.10): один аккаунт на всех устройствах. Прогресс, который клиент держал
// в localStorage (покупки, экипировка, Открытый мир), хранится здесь по Telegram ID: /data/profiles/<id>.json.
// Каждый ключ — { v: строка|null, t: мс последнего изменения }; побеждает более поздняя запись.
// Запись/чтение — только с подписью Telegram (Ed25519, публичный ключ Telegram — токен бота не нужен).
const PROFILE_DIR = process.env.PROFILE_DIR || (COINS_FILE.replace(/\/[^/]+$/, '') + '/profiles');
const PROFILE_BOT_IDS = String(process.env.PROFILE_BOT_IDS || '8895618585,8944887746').split(',').map((x) => x.trim()).filter(Boolean);
const PROFILE_BOT_TOKEN = process.env.PROFILE_BOT_TOKEN || '';   // необязательно: проверка по HMAC, если подписи Ed25519 нет
const PROFILE_SEASON = String(process.env.PROFILE_SEASON || '');   // метка сезона сохранений; должна совпадать с SEASON в client/src/profile-sync.ts; пусто: не проверять
const PROFILE_KEY_RE = /^(surv:|kw_)[\w:.\-]{1,60}$/;
const PROFILE_MAX_KEYS = 300, PROFILE_MAX_VAL = 200000, PROFILE_MAX_BODY = 1500000, PROFILE_AUTH_TTL = 7 * 86400;
const TG_PUBKEY = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(process.env.TG_PUBKEY_HEX || '<HEX_REDACTED>', 'hex')]), format: 'der', type: 'spki' });
/** Проверяет Telegram initData, возвращает id пользователя или '' . */
// RT-OPEN-1213: «последний заход в мини-приложение @NewCrownLandsBot» (только tg-id и unix-секунды), ставится ТОЛЬКО после проверки подписи в profileAuth0.
const RT_BOT_ID = String(process.env.RT_BOT_ID || '9120125116');
const RT_FILE = KG_DIR + '/rt-seen.json';
const RT_KEY = (() => { try { return Buffer.from(fs.readFileSync(process.env.RT_KEY_FILE || '/run/secrets/rt-open.key', 'utf8').trim()); } catch (_) { return null; } })();
const rtLast = new Map();
try { const o = JSON.parse(fs.readFileSync(RT_FILE, 'utf8')); for (const k of Object.keys(o || {})) if (/^\d{3,20}$/.test(k) && Number(o[k]) > 0) rtLast.set(k, Number(o[k])); } catch (_) {}
let rtTimer = null;
function rtSave() {
  rtTimer = null;
  try {
    const cut = Date.now() / 1000 - 40 * 86400, o = {};
    for (const [k, v] of rtLast) { if (v < cut) rtLast.delete(k); else o[k] = v; }
    fs.writeFileSync(RT_FILE + '.tmp', JSON.stringify(o), { mode: 0o600 });
    fs.renameSync(RT_FILE + '.tmp', RT_FILE);
  } catch (e) { console.error('[rt-open] save', e && e.message); }
}
function rtSeen(uid) {
  try {
    uid = String(uid); const now = Math.floor(Date.now() / 1000), was = rtLast.get(uid) || 0;
    if (now - was < 20) return;
    rtLast.set(uid, now);
    if (!rtTimer) { rtTimer = setTimeout(rtSave, 15000); if (rtTimer.unref) rtTimer.unref(); }
  } catch (_) {}
}
let rtWin = 0, rtCnt = 0;
function rtOpenHttp(req, res) {
  const out = (c, o) => { res.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  const nowMs = Date.now();
  if (nowMs - rtWin >= 60000) { rtWin = nowMs; rtCnt = 0; }
  if (++rtCnt > 120) return out(429, { ok: false });
  if (!RT_KEY) return out(503, { ok: false });
  const k = Buffer.from(String(req.headers['x-rt-key'] || ''));
  if (k.length !== RT_KEY.length || !crypto.timingSafeEqual(k, RT_KEY)) return out(401, { ok: false });
  let tg = '', since = '';
  try { const u = new URL(req.url, 'http://x'); tg = u.searchParams.get('tg') || ''; since = u.searchParams.get('since') || ''; } catch (_) {}
  if (!/^\d{3,20}$/.test(tg) || !/^\d{1,12}$/.test(since)) return out(400, { ok: false });
  const at = rtLast.get(tg) || 0;
  out(200, { ok: true, opened: at > 0 && at >= Number(since), at: at || null });
}
// Дрон 13.11: второй персонаж (только Дрон, тест). Клиент (alt-char.ts) дописывает к подписанному initData «&kwalt=<ник>»:
// подпись проверяется без хвоста, id подменяется на id второго персонажа; у кого его нет в ALT_CHARS — отказ.
function profileAuth(initData) {
  let s = String(initData || ''), alt = false;
  const am = s.match(/&kwalt=([^&]*)$/);
  if (am) { s = s.slice(0, am.index); alt = true; if (!am[1]) return ''; }
  const id = profileAuth0(s);
  return alt ? (id && ALT_CHARS[id]) || '' : id;
}
function profileAuth0(initData) {
  try {
    const p = new URLSearchParams(String(initData || ''));
    const lines = []; for (const [k, v] of p) if (k !== 'hash' && k !== 'signature') lines.push(k + '=' + v);
    lines.sort();
    const age = Date.now() / 1000 - Number(p.get('auth_date') || 0);
    if (!(age < PROFILE_AUTH_TTL)) return '';
    let ok = false, okBot = '';
    const sig = p.get('signature');
    if (sig) { const sb = Buffer.from(sig, 'base64url'); for (const bot of PROFILE_BOT_IDS) { if (crypto.verify(null, Buffer.from(bot + ':WebAppData\n' + lines.join('\n')), TG_PUBKEY, sb)) { ok = true; okBot = bot; break; } } }
    if (!ok && PROFILE_BOT_TOKEN && p.get('hash')) {
      const sk = crypto.createHmac('sha256', 'WebAppData').update(PROFILE_BOT_TOKEN).digest();
      ok = crypto.createHmac('sha256', sk).update(lines.join('\n')).digest('hex') === p.get('hash');
      if (ok) okBot = 'hmac';
    }
    if (!ok) return '';
    const id = String(JSON.parse(p.get('user') || '{}').id || '');
    if (/^\d{3,20}$/.test(id) && !kgBanned(id)) { if (age < 3 * 86400 && (okBot === RT_BOT_ID || (okBot === 'hmac' && PROFILE_BOT_TOKEN))) rtSeen(id); return id; }   // RT-OPEN-1213: отметка «открывал мини-приложение» только после проверки подписи
    return '';   // Claude 23.11: заблокированные id
  } catch (_) { return ''; }
}
// PROF-KICK 24.11 (Дрон: «выкинь игрока, чтобы ему сразу всё пришло»): флаг /data/prof-pull-<id>.json {ts, keys} кладёт
// mp-server/prof-kick.mjs. Пока флаг лежит, эти ключи с устройства не принимаются (правка с сервера не затирается),
// в ответе позы игра получает pp и тут же перечитывает их из профиля; подтверждение (pp: ts в /profile/sync) снимает флаг.
const ppFile = (id) => KG_DIR + '/prof-pull-' + String(id).replace(/[^0-9a-zA-Z_-]/g, '') + '.json';
function ppLoad(id) {
  try {
    const f = ppFile(id); if (!fs.existsSync(f)) return null;
    const o = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!o || !(Number(o.ts) > 0) || !Array.isArray(o.keys)) return null;
    if (Date.now() - o.ts > 7 * 864e5) { fs.unlinkSync(f); return null; }   // неделю не заходил — профиль и так возьмётся при входе
    return { ts: Number(o.ts), keys: o.keys.map(String) };
  } catch (_) { return null; }
}
function profileLoad(id) { try { const o = JSON.parse(fs.readFileSync(PROFILE_DIR + '/' + id + '.json', 'utf8')); return o && o.keys && typeof o.keys === 'object' ? o : { keys: {} }; } catch (_) { return { keys: {} }; } }
/** Вливает присланные ключи (новее — побеждает). Возвращает число принятых. */
const NG_PROFILE_KEYS = new Set(['surv:kw-inv', 'surv:kw-estate-v1', 'surv:kw-rent-v1', 'surv:kw-noob-v1']);
// CE-NOGOLD2: старый клиент (кэш браузера) ещё шлёт gold/purse — в профиль ложатся уже новые имена crown/crownBag
const ngNorm = (k, v) => (typeof v === 'string' && NG_PROFILE_KEYS.has(k) && (v.includes('"gold"') || v.includes('"purse"'))) ? v.replace(/"gold":/g, '"crown":').replace(/"purse":/g, '"crownBag":') : v;
// PROF-JOURNAL 11.12.2026 (Дрон: «хранить всю информацию, какой был закреп и уровень»): журнал изменений уровней, умений и закрепов
// (оружие, облик, питомцы) в mp-data/profile-journal.jsonl. Строка: ts, id, k (ключ профиля), loss (true — закреп, уровень или закреплённое умение стали меньше/другими),
// old/new — только изменившиеся записи {l уровень, k сколько закреплено, lk, p умения (первые k — закреплённые)}; опыт и прочность в журнал не пишутся.
const PJ_KEYS = new Set(['surv:kw-wpn-pass', 'surv:kw-skin-lvl', 'surv:kw-horse-stats', 'surv:kw-basil-stats']);
const PJ_FILE = '/data/profile-journal.jsonl';
function pjBrief(v) {
  const out = {};
  try {
    const o = JSON.parse(v || 'null');
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    for (const [id, r] of Object.entries(o)) {
      if (!r || typeof r !== 'object' || Array.isArray(r) || /~/.test(id)) continue;
      const b = {};
      if (r.l != null) b.l = r.l;
      if (r.k) b.k = r.k;
      if (r.lk) b.lk = 1;
      if (Array.isArray(r.p)) b.p = r.p;
      out[id] = b;
    }
  } catch (_) { /* не JSON — не пишем */ }
  return out;
}
function pjLog(id, k, oldV, newV, t) {
  try {
    const a = pjBrief(oldV), b = pjBrief(newV), oa = {}, nb = {};
    let loss = false;
    for (const rid of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[rid], y = b[rid];
      if (JSON.stringify(x) === JSON.stringify(y)) continue;
      oa[rid] = x === undefined ? null : x; nb[rid] = y === undefined ? null : y;
      if (x && (!y || (y.l || 1) < (x.l || 1) || (y.k || 0) < (x.k || 0) || JSON.stringify((y.p || []).slice(0, x.k || 0)) !== JSON.stringify((x.p || []).slice(0, x.k || 0)))) loss = true;
    }
    if (!Object.keys(oa).length) return;
    fs.appendFileSync(PJ_FILE, JSON.stringify({ ts: Date.now(), id, k, ct: t, loss, old: oa, new: nb }) + '\n');
  } catch (_) { /* журнал не должен ломать синхронизацию */ }
}
function profileMerge(prof, set, now, pjId) {
  let n = 0;
  for (const [k, e] of Object.entries(set && typeof set === 'object' ? set : {})) {
    if (!PROFILE_KEY_RE.test(k) || !e || typeof e !== 'object') continue;
    const v = e.v === null ? null : typeof e.v === 'string' && e.v.length <= PROFILE_MAX_VAL ? e.v : undefined;
    const t = Math.min(Math.floor(Number(e.t) || 0), now + 60000);
    if (v === undefined || !(t > 0)) continue;
    const cur = prof.keys[k];
    if (cur && cur.t >= t) continue;
    if (!cur && Object.keys(prof.keys).length >= PROFILE_MAX_KEYS) continue;
    if (pjId && PJ_KEYS.has(k)) pjLog(pjId, k, cur ? cur.v : null, v, t);   // PROF-JOURNAL 11.12
    prof.keys[k] = { v: ngNorm(k, v), t }; n++;
  }
  return n;
}
// hydra3 30.10, ОБТ: true. Реликты К1.0 (NFT-меч, NFT-щит) у игрока только по kgRelicOf: с клиента они не принимаются.
const RELIC_SHOP_LOCK = true;
const RELIC_OF = { sword2h: 'sword', 'armor-paladin-shield': 'shield', 'torch-order': 'torch' };
function relicProfileStrip(id, set) {
  if (!set || typeof set !== 'object') return;
  const mine = kgRelicOf(id) || [];
  const list = Array.isArray(set) ? set.map((e) => [e && e.k, e]) : Object.keys(set).map((k) => [k, set[k]]);
  for (const [k, e] of list) {
    if (k !== 'surv:owned' || !e || typeof e.v !== 'string') continue;
    try { const a = JSON.parse(e.v); if (Array.isArray(a)) { const b = a.filter((x) => !RELIC_OF[x] || mine.includes(RELIC_OF[x])); if (b.length !== a.length) e.v = JSON.stringify(b); } } catch (_) {}
  }
}
// SG-FIX 09.11 (DESIGN §11 «Владение в профиле»): грейды g:* в surv:owned — только те, что есть у сервера (p.arms).
function sgProfileStrip(id, set) {
  if (!set || typeof set !== 'object') return;
  const list = Array.isArray(set) ? set.map((e) => [e && e.k, e]) : Object.keys(set).map((k) => [k, set[k]]);
  for (const [k, e] of list) {
    if (k !== 'surv:owned' || !e || typeof e.v !== 'string') continue;
    try { const a = JSON.parse(e.v); if (Array.isArray(a)) { const b = a.filter((x) => !/^g:/.test(String(x)) || sgOwnsById(id, String(x))); if (b.length !== a.length) e.v = JSON.stringify(b); } } catch (_) {}
  }
}
/** SG-FIX 09.11: купленное в профиле (surv:owned) — для сетов грейдов (облик/броня). */
function profileOwnedSet(id) { try { const e = profileLoad(id).keys['surv:owned']; const a = e && typeof e.v === 'string' ? JSON.parse(e.v) : []; return new Set(Array.isArray(a) ? a.map(String) : []); } catch (_) { return new Set(); } }
function profileHttp(req, res) {
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  let body = '', dead = false;
  req.on('data', (c) => { body += c; if (body.length > PROFILE_MAX_BODY) { dead = true; try { req.destroy(); } catch (_) {} } });
  req.on('end', () => {
    if (dead) return;
    let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
    try {   // Джарвис 18.10 (дыры): битое поле тела (Number(e.t) и т.п.) не роняет процесс мира
    const id = profileAuth(d.initData);
    if (!id) { console.warn('[profile] auth failed'); return json(403, { ok: false, error: 'auth' }); }
    if (PROFILE_SEASON && String(d.season || '') !== PROFILE_SEASON) return json(409, { ok: false, error: 'season', season: PROFILE_SEASON });   // сезон 31.10.2026: старый клиент не вернёт в профиль прежний прогресс
    twinReal(id);   // Олег 19.10: двойник лорда — живёт в мире, пока лорд не в сети (twin.mjs)
    const now = Date.now();
    let prof = profileLoad(id);
    if (d.fresh && !prof.freshDone) { prof = { keys: {}, freshDone: now, upd: now }; try { const f = PROFILE_DIR + '/' + id + '.json'; fs.writeFileSync(f + '.tmp', JSON.stringify(prof)); fs.renameSync(f + '.tmp', f); } catch (_) {} console.log('[profile] fresh', id); }   // Олег 18.10: одноразовый сброс чужого прогресса (FRESH_IDS в profile-sync.ts)
    try { isleFoldProfile(id, prof); } catch (e) { console.error('[isle-fold] profile', e && e.message); }   // ISLE-FOLD 11.11: место свёрнутого квадрата занято — перенос plot до слияния
    const pp = ppLoad(id);   // PROF-KICK 24.11
    if (pp && d.set && typeof d.set === 'object' && !Array.isArray(d.set)) for (const k of pp.keys) delete d.set[k];
    if (RELIC_SHOP_LOCK) relicProfileStrip(id, d.set);
    sgProfileStrip(id, d.set);   // SG-FIX 09.11   // hydra3 30.10: покупка в Оружейной клиентская, поэтому закрыта здесь: чужого реликта в профиле не будет
    const phSnap0 = phSnap(prof, d.set);   // PROF-HIST
    const gjSnap0 = gjSnap(prof, d.set);   // BRAIN-2a «Зеркало сумки»: снимок отслеживаемых ключей до слияния (тень)
    const n = profileMerge(prof, d.set, now, id);
    if (n) {
      prof.upd = now;
      try { fs.mkdirSync(PROFILE_DIR, { recursive: true }); const f = PROFILE_DIR + '/' + id + '.json'; fs.writeFileSync(f + '.tmp', JSON.stringify(prof)); fs.renameSync(f + '.tmp', f); }
      catch (e) { console.error('[profile] save', e && e.message); return json(500, { ok: false, error: 'save' }); }
      phDiff(id, prof, phSnap0);   // PROF-HIST
      gjDiff(id, prof, d.set, gjSnap0);   // BRAIN-2a: журнал товара — разница после успешного сохранения (не мешает синхронизации)
    }
    if (pp && Number(d.pp) === pp.ts && d.ret !== 0) { try { fs.unlinkSync(ppFile(id)); console.log('[profile] prof-kick done', id, pp.keys.join(',')); } catch (_) {} }   // PROF-KICK 24.11
    json(200, { ok: true, now, saved: n, ...(d.ret === 0 ? {} : { keys: prof.keys }) });
    } catch (_jvPr) { console.error('[mp] profile', _jvPr && _jvPr.stack); try { if (!res.headersSent) json(500, { ok: false, error: 'server' }); } catch (_) {} }
  });
}
// «Новые Земли» — экономика открытого мира (СТЕЙДЖ, Олег 03.10). Только при NL_ENABLED=1: прод модуль не грузит.
// Авторизация — подпись Telegram initData (profileAuth), а не id из тела. Деньги тестовые.
let nlMod = null;
try { sgcInit({ dataDir: KG_DIR, hydraN: (id) => { const h = kgHydraOf(id); return Math.max(Number(h && h.n) || 0, Object.keys((h && h.items) || {}).length); } }); } catch (e) { console.error('[sgc] init', e && e.message); }   // SG-COMBAT 09.11
if (process.env.NL_ENABLED === '1') {
  try {
    nlMod = await import('./new-lands.mjs');
    nlMod.nlInit({
      dataDir: KG_DIR, auth: profileAuth, isAdmin: (id) => kgDev(id), isAllowed: (id) => kgAllowed(id),
      hydraOf: (id) => kgHydraOf(id),
      posOf: (id) => { const q = kgLoad().players[String(id)]; return q && q.y != null && q.seen ? { x: q.x, y: q.y, z: q.z, seen: q.seen, cf: q.cf || 0 } : null; },   // DROP2 11.11: + cf (этаж пещеры)   // MERCH 10.11: поза лорда — торговец рядом?
      ownedOf: (id) => profileOwnedSet(id),   // SG-FIX 09.11: облик/броня для сетов грейдов   // SG-CORE 09.11: HydraNFT на кошельке — сеты грейдов
      packsOf: (id) => kgPacksOf(id),   // Олег 24.10: паки лорда (воробей к королевскому паку)
      qev: (id, ev) => { if (qMod) qMod.onEvent(id, ev); },
      ce: () => ce,   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений   // Джарвис 17.10 (квесты): события парома и трат CROWN
      getLand: () => kgLand().land,
      taxDue: (id) => { const g = kgLoad().taxDue; return (g && g[String(id)]) || {}; },   // TAXCLAIM 21.11: налог к сбору в окне «Земля»
      taxGot: (id) => { const g = kgLoad().taxGot; return (g && g[String(id)]) || {}; },   // Дрон 06.11: налог за переработку, полученный за всё время
      addBuild: (b) => { if (kgLoad().builds.some((x) => x.bid === b.bid)) return true; return kgBuild('castle', 'add', b).ok; },   // 31.10.2026: замки владений из пресейла (new-lands.mjs seedOwners)
      setLandOwner: (pid, rec) => { const w = kgLand(); if (rec) w.land[pid] = rec; else delete w.land[pid]; w.landV++; kgSave(); },
    });
  } catch (e) { console.error('[nl] init failed', e && e.stack); nlMod = null; }
}
// Джарвис 17.10 (квесты): квестовый движок и кланы (quests.mjs, clans.mjs; проект /root/work/quests/ENGINE.md). Выключатель QUESTS_ENABLED=0.
if (process.env.QUESTS_ENABLED !== '0') {
  try { qMod = await import('./quests.mjs'); qMod.initQuests({ dataDir: KG_DIR, auth: profileAuth, isAdmin: kgDev, isAllowed: kgAllowed, kgLoad, kgChat, nl: () => nlMod, ce: () => ce }); /* CE-CROWN: + ce */ }
  catch (e) { console.error('[quests] не запущены:', e && e.message); qMod = null; }
}
try { initAgents({ kgPose, kgChat, kgLoad, kgTakeInbox, kgTakeHits, onlineIds: () => kgOnlineIds, dataDir: KG_DIR }); } catch (e) { console.error('[agents] не запустились:', e && e.message); }
try { initSlaves({ file: KG_DIR + '/slaves.json', kgMarket, mkt: () => mkt, dirty: () => { mktDirty = true; }, nameOf: (id) => { const p = kgLoad().players[String(id)]; return p ? String(p.name || '') : ''; },
  homeOf: (id) => { const C3 = ['bor', 'niva', 'kryazh'], k = profileLoad(String(id)).keys, j = (x) => { try { return JSON.parse((k[x] && k[x].v) || 'null'); } catch (_) { return null; } };   // HOME-SELL (Дрон 24.11): родной материк лорда — как sqHome клиента
    const n = j('surv:kw-noob-v1'); if (n && C3.includes(n.cont)) return n.cont;
    const e = j('surv:kw-estate-v1'), c = e && nlMod && nlMod.nlParcelCont ? nlMod.nlParcelCont(e.pid) : ''; return C3.includes(c) ? c : ''; } }); } catch (e) { console.error('[slaves] не запустился:', e && e.message); }   // Олег 20.10: рынок рабов (slaves.mjs)
try { hbInit({ dataDir: KG_DIR, dev: (id) => kgDev(id) || kgMapAll(id), hit: kgHitRecent }); } catch (e) { console.error('[hero-brain] не запустился:', e && e.message); }   // BRAIN-1a «Путь мозга»
try { phInit({ dir: KG_DIR + '/prof-hist', profileDir: PROFILE_DIR, cfgFile: KG_DIR + '/prof-hist-config.json' }); } catch (e) { console.error('[prof-hist] не запустился:', e && e.message); }   // PROF-HIST
try { gjInit({ file: KG_DIR + '/goods-journal.jsonl', cfgFile: KG_DIR + '/goods-journal-config.json' }); } catch (e) { console.error('[goods-journal] не запустился:', e && e.message); }   // BRAIN-2a «Зеркало сумки и журнал товара»
try {   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений
  const ceMod = await import('./crown-econ.mjs');
  ce = ceMod.initCrownEcon({ dataDir: KG_DIR, allowed: kgAllowed, profileKeys: (id) => profileLoad(String(id)).keys, packsOf: kgPacksOf,
    island: (id) => { const p = kgLoad().players[String(id)]; return !!(p && (p.nbd || p.es)); },
    hydraN: (id) => { try { const h = kgHydraOf(id); return h && h.n != null ? h.n : Object.keys((h && h.items) || {}).length; } catch (_) { return 0; } },
    nameOf: (id) => { const p = kgLoad().players[String(id)]; return p ? String(p.name || '') : ''; },
    seenOf: (id) => { const p = kgLoad().players[String(id)]; return p ? Number(p.seen || p.ts) || 0 : 0; },   // REF-TAB 09.11: вкладка «Рефералы» — активен ли друг
    nlTakeCrown: (id) => (nlMod && nlMod.nlTakeCrown ? nlMod.nlTakeCrown(id) : 0), mobDead: kgMobDeadFor, mobKind: kgMobKindFor, ewWho,   /* ELITE-WOLF */   // BRAIN-0 E2: + вид зверя из записи боя
    pvpHit: (id, ms) => { const pre = String(id) + '|', now = Date.now(); for (const [hk, ht] of kgHitAt) if (hk.startsWith(pre) && now - ht < ms) return true; return false; },   // CE-BAG: после удара игрока склад 12 с не принимает
    mktLot: (lid, m) => mkt.lots.find((l) => l.id === lid && l.m === m) || null, shipLot: (o) => ships.lots[o] || null,
    heroHold: (id) => hbHeld(id), heroPermit: (id, w) => hbPermit(id, w), heroOn: () => hbOn(), landTaxAt: kgLandTaxAt, landTaxGot: kgLandTaxGot });   // BRAIN-1a: пока лорда держат на прежнем месте, добыча «на месте» не принимается; билет и переезд разрешают прыжок
} catch (e) { console.error('[ce] экономика CROWN не запустилась (игра работает без неё):', e && e.message); ce = null; }
try { initIsleFold({ dataDir: KG_DIR, profileDir: PROFILE_DIR, kgLoad, kgSave }); } catch (e) { console.error('[isle-fold] не запустился:', e && e.message); }   // ISLE-FOLD 11.11
try { initOilRig({ dataDir: KG_DIR }); } catch (e) { console.error('[oil] не запустился:', e && e.message); }   // OILFULL 23.11
try { initSurmag2({ dataDir: KG_DIR, kgLoad, kgSave, isAdmin: kgDev, nl: () => nlMod, ce: () => ce }); } catch (e) { console.error('[s2] не запустился:', e && e.message); }   // S2FULL 23.11
try { initTreasure({ dataDir: KG_DIR, nl: () => nlMod, ce: () => ce }); } catch (e) { console.error('[treasure] не запустился:', e && e.message); }   // Олег 02.11: Сундук кладоискателя
try {   // Олег 20.10: Купеческая гильдия (guild.mjs): ночь над рынком — по месторождениям geo.json и центру Кагуна из NL_GEO
  const geo = JSON.parse(fs.readFileSync(new URL('./quests-data/geo.json', import.meta.url), 'utf8'));
  const kg = (fs.readFileSync(new URL('./new-lands.mjs', import.meta.url), 'utf8').match(/"kagun":\[([^\]]+)\]/) || [])[1];
  initGuild({ file: KG_DIR + '/guild.json', kgMarket, mkt: () => mkt, dirty: () => { mktDirty = true; }, geo, kagun: kg ? kg.split(',').map(Number) : null });
} catch (e) { console.error('[guild] не запустилась:', e && e.message); }
try { initRaid({ kgLoad, kgPileAdd, planetR: KG_PLANET_R, dataDir: KG_DIR, profileDir: PROFILE_DIR, kgRelicOf, areFr: (a, b) => { try { return !!(nlMod && nlMod.nlAreFriends && nlMod.nlAreFriends(a, b)); } catch (_) { return false; } } }); } catch (e) { console.error('[raid] не запустился:', e && e.message); }   // Дрон 29.10: склад-квадрат — дверь и взлом
try { initTwin({ kgPose, kgChat, kgSay, kgLoad, kgMarket, kgTakeHits, kgHits, pvpOk: kgPvpOk, kgDeaths, lastHitBy: (id, ms) => { const pre = String(id) + '|', now = Date.now(); let b = '', bt = 0; for (const [hk, ht] of kgHitAt) if (hk.startsWith(pre) && now - ht < ms && ht > bt) { bt = ht; b = hk.slice(pre.length); } return b; }, kgPileAdd, kgMobHits, mobState: () => kgMobs, mobPos: () => kgMobPos, peekInbox: (id) => kgInbox.get(String(id)) || [], onlineIds: () => kgOnlineIds, dataDir: KG_DIR, profileDir: PROFILE_DIR }); } catch (e) { console.error('[twin] не запустился:', e && e.message); }   // Олег 19.10: двойник лорда — живёт в мире, пока лорд не в сети (twin.mjs)
try { initHosts({ kgLoad, kgChat, onlineIds: () => kgOnlineIds, isTwin: twinOn, dataDir: KG_DIR, others: (eye) => kgOthers('watch', null, eye) /* ЭФИР-ВИДИК 15.12 */ }); } catch (e) { console.error('[hosts] не запустились:', e && e.message); }   // ЭФИР 14.12
// ── Подпись запросов (31.10.2026): изменяющие /kingdoms/* и /buy принимают id только из подписанного Telegram initData (заголовок x-tg-init).
// Включение: SIGN_ENFORCE=1 (по умолчанию включается вместе с WORLD_OPEN=1). id из тела и квери при этом подменяется на подписанный.
const SIGN_ENFORCE = process.env.SIGN_ENFORCE === '1' || (process.env.SIGN_ENFORCE !== '0' && process.env.WORLD_OPEN === '1');
const SIGN_RE = /^\/(kingdoms\/(state|pos|say|guild|slaves|treasure|market|ships|chat|land|act|crown)|buy)(\?|$)/;   // CE-CROWN: + crown
const { Readable: SignReadable } = await import('node:stream');
const signCache = new Map();
function signId(h) {
  h = String(h || '');
  if (!h || h.length > 4096) return '';
  const now = Date.now(), c = signCache.get(h);
  if (c && c.until > now) return c.id;
  const id = profileAuth(h);
  if (id) { if (signCache.size > 5000) signCache.clear(); signCache.set(h, { id, until: now + 60000 }); }
  return id;
}
/** true — запрос обработан здесь (отказ или передан дальше уже с подписанным id). */
function signGate(req, res, next) {
  if (!SIGN_ENFORCE || req._signed || !req.url || !SIGN_RE.test(req.url)) return false;
  const deny = () => { try { res.writeHead(403, { 'content-type': 'application/json' }); res.end('{"ok":false,"error":"auth"}'); } catch (_) {} };
  const sid = signId(req.headers['x-tg-init']);
  if (!sid) { deny(); try { req.resume(); } catch (_) {} return true; }
  if (req.method !== 'POST') {
    try { const u = new URL(req.url, 'http://x'); u.searchParams.set('id', sid); req.url = u.pathname + u.search; } catch (_) {}
    req._signed = true; next(req, res); return true;
  }
  let body = '', dead = false;
  req.on('data', (c) => { if (dead) return; body += c; if (body.length > 8192) { dead = true; try { res.writeHead(413); res.end(); } catch (_) {} try { req.destroy(); } catch (_) {} } });
  req.on('end', () => {
    if (dead) return;
    let nb = body;
    try { const d = JSON.parse(body || '{}'); if (d && typeof d === 'object' && !Array.isArray(d)) { d.id = sid; nb = JSON.stringify(d); } else return deny(); } catch (_) { return deny(); }
    const r2 = new SignReadable({ read() {} }); r2.push(nb); r2.push(null);
    r2.method = req.method; r2.url = req.url; r2.headers = req.headers; r2.socket = req.socket; r2._signed = true;
    next(r2, res);
  });
  return true;
}
let wchat = null; try { wchat = initWChat({ dataDir: KG_DIR, profileAuth, allowed: kgAllowed, packOf: kgPackOf, relicOf: kgRelicOf, hydraOf: kgHydraOf }); } catch (e) { console.error('[wchat] не запустился:', e && e.message); }
const server = http.createServer(async function srvHandler(req, res) {
  if (req.url === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (req.method === 'GET' && req.url && req.url.split('?')[0] === '/rt-open') { rtOpenHttp(req, res); return; }   // RT-OPEN-1213
  if (req.url && req.url.startsWith('/kingdoms/hosts/') && hostsHttp(req, res)) return;   // ЭФИР 14.12
  if (wchat && req.method === 'POST' && req.url === '/kingdoms/wchat') { wchat.handle(req, res); return; }   // Claude 31.10: мировой чат
  if (signGate(req, res, srvHandler)) return;   // 31.10.2026: подпись запросов (SIGN_ENFORCE)
  if (ce && req.url && req.url.startsWith('/kingdoms/crown-admin')) { ce.adminHttp(req, res).catch((e) => { console.error('[ce] admin', e && e.message); try { res.writeHead(500); res.end(); } catch (_) {} }); return; }   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений
  if (ce && req.method === 'POST' && req.url === '/kingdoms/crown') { ce.http(req, res).catch((e) => { console.error('[ce] http', e && e.message); try { res.writeHead(500); res.end(); } catch (_) {} }); return; }
  if (req.url && (req.url.startsWith('/kingdoms/agents/') || req.url === '/kingdoms/err') && agentHttp(req, res)) return;
  if (nlMod && req.method === 'POST' && req.url && req.url.startsWith('/nl/')) { nlMod.nlHttp(req, res); return; }
  if (qMod && req.url && /^\/(q|quests|clan)\//.test(req.url)) { qMod.qHttp(req, res); return; }   // Джарвис 17.10 (квесты): /q/*, /clan/*
  if (req.method === 'POST' && req.url === '/profile/sync') { profileHttp(req, res); return; }
  // ЗБТ: кто этот id — разработчик, игрок или посторонний (клиент решает, что показать; сервер гейтит сам).
  if (req.url && req.url.startsWith('/kingdoms/access')) {
    let id = ''; try { id = String(new URL(req.url, 'http://x').searchParams.get('id') || ''); } catch (_) {}
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ allowed: kgAllowed(id), dev: kgDev(id), pack: kgPackOf(id), packs: kgPacksOf(id), relic: kgRelicOf(id), rf: kgRefOf(id), ...(() => { const h = kgHydraOf(id); return { hy: h.items, ...(h.n === null ? {} : { hyN: h.n }) }; })() })); return;
  }
  // Дрон 31.10: рейтинг лордов (Gold, уровень питомца, убийства) и свой счёт боёв. ?id=<tgId>
  if (req.url && req.url.startsWith('/kingdoms/rating')) {
    let id = ''; try { id = String(new URL(req.url, 'http://x').searchParams.get('id') || ''); } catch (_) {}
    if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
    try { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(kgRatingFor(id))); }
    catch (e) { console.error('[rating]', e && e.stack); try { if (!res.headersSent) res.writeHead(500); res.end('{}'); } catch (_) {} }
    return;
  }
  // Королевства: состояние мира для лорда (за allowlist). ?id=<tgId>&name=<имя>.
  if (req.url && req.url.startsWith('/kingdoms/state')) {
    let id = '', name = '', bv = null;
    try { const u = new URL(req.url, 'http://x'); id = String(u.searchParams.get('id') || ''); name = String(u.searchParams.get('name') || '').slice(0, 24); bv = u.searchParams.get('bv'); } catch (_) {}
    if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
    kgPlayer(id, name);
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(kgSnapshot(id, bv))); return;
  }
  // Королевства: присутствие лорда — шлём позицию, получаем других онлайн-лордов.
  // Тело { id, name, x, z, yaw }. Лёгкий канал (эфемерно, без записи на диск).
  if (req.method === 'POST' && req.url === '/kingdoms/pos') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 8192) { try { req.destroy(); } catch (_) {} } });   // Олег 14.10: + положения монстров (mp)
    req.on('end', () => {   // Джарвис 18.10 (фазз): битое поле позы не роняет процесс мира (kgPose/kgMobHits/kgSurmag/kgEstSet вне try)
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      let evict = null;
      { const ep = kgLoad().players[id];
        if (ep && ep.evict) { if (d.y != null && d.es === null && d.np === null) { delete ep.evict; kgSave(); } else { evict = ep.evict; delete d.es; delete d.np; } } }
      try { isleFoldPose(id, d); } catch (e) { console.error('[isle-fold] pose', e && e.message); }   // ISLE-FOLD 11.11: вернулся хозяин свёрнутого квадрата
      // Дрон 24.10: разовый перенос лорда к его арендованному судну — автопилот кладёт пустой файл /data/tp-rent-<id>;
      // флаг отдаём, пока клиент не подтвердит (tpOk) — старая сборка его не поймёт и не съест
      let tpRent = false;
      try { const tf = KG_DIR + '/tp-rent-' + id.replace(/[^0-9a-zA-Z_-]/g, ''); if (fs.existsSync(tf)) { const hired = Object.values(ships.lots).some((l) => l && String(l.r) === id && l.u > Date.now()); if (d.tpOk || !hired) { fs.unlinkSync(tf); console.log('[ships] tp-rent', d.tpOk ? 'done' : 'drop (no rent)', id); } else tpRent = true; } } catch (_) {}
      const ppo = ppLoad(id);   // PROF-KICK 24.11: игре — перечитать эти ключи профиля
      twinReal(id);   // Олег 19.10: двойник лорда — живёт в мире, пока лорд не в сети (twin.mjs)
      if (d.y != null) { try { twinFs(id, sgcFs(id, d.fs), d.fsa, d.hid ? 1 : 0); } catch (_) {} }   // Дрон 08.11 (2): закрыл игру в бою — бой идёт дальше на сервере (twin.mjs)
      if (d.nz) { try { twinIsle(d.nz); } catch (_) {} }
      if (d.bd) { try { twinBears(d.bd); } catch (_) {} }   // BEAR-TW 25.11: логова медведей — двойники охотятся и на медведей   // Дрон 01.11: зоны Острова Нубов — для двойников на острове
      kgAllowBack.delete(id);
      if (!d.hid) { try { hbGate(id, d, { tpRent }, kgLoad().players[id]); } catch (e) { console.error('[hero-brain] pose', e && e.message); } kgPose(id, String(d.name || '').slice(0, 24), d.x, d.z, d.yaw, d); }   // BRAIN-1a «Путь мозга»: без разрешения лорд остаётся там, где его видел мир   // STAND 24.11: свёрнут и за него стоит сервер — его жизни и поза серверные
      if (!d.hid && d.y != null && kgFellPending(id)) { const fp = kgLoad().players[id]; if (fp) fp.down = 1; }   // PVP-FALL
      const planet = d.y != null;
      let hRej = null; if (planet) { try { hRej = kgHits(id, String(d.name || ''), d.hits); } catch (e) { console.error('[pvp] pose', e && e.message); } }   // PVP5: отказы — нападающему (hr)
      const qv = planet && qMod ? qMod.onPose(id, d) : 0;   // Джарвис 17.10 (квесты): зоны, ночь, рейс; q — версия журнала
      let txOk = false; if (planet && d.tx) { try { txOk = kgTaxPay(id, d.tx); } catch (e) { console.error('[tax] pose', e && e.message); } }   // BRAIN-1: ошибка одной проверки не отбивает лорду позу
      let ltOk = false; if (planet && d.lt) { try { ltOk = kgLandTaxIn(id, d.lt); } catch (e) { console.error('[ltax] pose', e && e.message); } }   // LAND-TAX 16.12
      let taxCl = null; if (planet && d.tc) { try { taxCl = kgTaxClaim(id, d.tc); } catch (e) { console.error('[tax] claim', e && e.message); } }   // TAXCLAIM 21.11: было kgTaxTake(id) — налог уходил сам при входе
      const landUpd = planet && Number(d.landV) !== kgLand().landV ? kgLandView() : {};
      let esBad = false; if (planet && d.es !== undefined) { try { esBad = !kgEstSet(id, d.es); } catch (e) { console.error('[est] pose', e && e.message); esBad = true; } }
      const estUpd = planet && d.esV != null && Number(d.esV) !== (Number(kgLoad().estV) || 0) ? kgEsts(id) : {};
      let rdh = null, rgh = null, rv = {}; if (planet) { try { rdh = raidHits(id, String(d.name || ''), d); rgh = raidGateHits(id, d); rv = raidView(id, d, kgLoad().players[id]); } catch (e) { console.error('[raid]', e && e.message); } }   // Дрон 29.10: двери складов
      let nlUpd = {}; if (planet && nlMod && d.nlV != null) { try { nlUpd = nlMod.nlBuilds(d.nlV); } catch (_) {} }   // постройки «Новых Земель» в 3D (Олег 05.10)
      let dthOk = false; if (d.dth) { try { dthOk = kgDeaths(id, d.dth); } catch (e) { console.error('[dth] pose', e && e.message); } } const kdOut = { ...(d.dth ? { dthOk } : {}), kd: kgKd(id) };   // Дрон 31.10: смерти лорда и счёт боёв
      let ceOut = null; if (ce) { try { ceOut = ce.pose(id, d); } catch (e) { console.error('[ce] pose', e && e.message); } }   // CE-CROWN Claude 03.11: экономика CROWN под флагом (crown-econ.mjs), выключено — без изменений
      res.writeHead(200, { 'content-type': 'application/json' }); let s2o = null; try { s2o = s2Pose(id, d); } catch (e) { console.error('[s2] pose', e && e.message); } try { if (d.s2b) oilNoteAdult(id); } catch (_) {}   // OILFULL 23.11: взрослый Василиск — Сурмагу меньше лечения   // S2FULL 23.11
      res.end(JSON.stringify({ ok: true, ...(ppo ? { pp: ppo } : {}), ...(hRej && hRej.length ? { hr: hRej } : {}), ...(s2o ? { s2: s2o } : {}), ...(d.y != null ? twinFsr(id) : {}), ...(ceOut ? { ce: ceOut } : {}), ...kdOut, ...(qv ? { q: qv } : {}), others: kgOthers(id, d.wt && kgMapAll(id) ? String(d.wt) : null, hostsView(id, d.wt)), ...(planet ? (() => { try { const ho = hostsPose(id, d); return ho ? { ho } : {}; } catch (_) { return {}; } })() : {}), ...(planet ? { vsl: kgVessels(id), ...(kgMapAll(id) ? { onl: kgOnlineAll(id), ...(d.sa ? { all: kgAllLords(id) } : {}) } : {}), domes: kgDomes(id), plots: kgPlots(id), msgs: kgTakeInbox(id), hits: d.hid ? [] : kgTakeHits(id), ...(d.sm != null ? { sm: kgSurmag(d.sm, id) } : {}), ...(d.mb != null ? kgMobHits(d.mb, id, d.mbv) : {}), ...(d.mp != null ? { mp: kgMobPose(d.mp, id, d), st: Date.now() } : {}), ...(txOk ? { txOk: true } : {}), ...(ltOk ? { ltOk: true } : {}), ...(taxCl ? { taxIn: taxCl.box, tcK: taxCl.k } : {}), ...landUpd, ...estUpd, ...nlUpd, ...(esBad ? { esBad: true } : {}), ...(evict && planet ? { evict } : {}), ...(tpRent ? { tpRent: 1 } : {}), ...(kgAllowBack.has(id) ? { alw: kgAllowBack.get(id) } : {}), ...(d.cps ? kgCorpseView(id, d) : {}), ...(rdh ? { dhr: rdh } : {}), ...(rgh ? { ghr: rgh } : {}), ...rv } : {}) }));
    } catch (_jvPos) { console.error('[mp] pos', _jvPos && _jvPos.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  // Олег 13.10 (26): «Письмо» — надпись над головой. Тело { id, text }; пустой text убирает надпись.
  if (req.method === 'POST' && req.url === '/kingdoms/say') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1024) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {   // Джарвис 18.10 (дыры): тело запроса обрабатываем в try — битый тип поля не роняет процесс мира
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!jvPrim(d.id) || !jvPrim(d.text)) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }   // Джарвис 18.10 (дыры): поля тела — простые типы, не объекты
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(kgSay(id, d.text)));
    } catch (_jv) { console.error('[mp] say', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }   // Джарвис 18.10 (дыры): битое поле тела не роняет процесс мира
    });
    return;
  }
  // Олег 20.10: Купеческая гильдия (guild.mjs). Тело { id, op: view|sell|buy|haggle|undo, sid, g, n }.
  if (req.method === 'POST' && req.url === '/kingdoms/guild') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!d || typeof d !== 'object' || !['id', 'op', 'sid', 'g', 'n'].every((k) => jvPrim(d[k]))) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(ce ? ce.wrap('guild', id, d, kgGuild) : kgGuild(id, d)));   // CE-CROWN
    } catch (_jv) { console.error('[mp] guild', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  // Олег 02.11: Сундук кладоискателя (treasure.mjs). Тело { id, op, i, pos }.
  // S2FULL 23.11: Пронзатель и огромный Сурмаг. Тело { id, initData, op: view|give|spear|fire|wake|reset|fast, n }. Всё — только с подписью Telegram (в ответе баланс золота).
  if (req.method === 'POST' && req.url === '/kingdoms/oil') {   // OILFULL 23.11: вышки на пятнах Кагуна (только с подписью)
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!d || typeof d !== 'object' || !['id', 'op', 'i', 'f', 'g', 'initData'].every((k) => jvPrim(d[k]))) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      if (profileAuth(d.initData) !== id) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, err: 'auth' })); return; }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(oilHttp(id, d)));
    } catch (_jv) { console.error('[mp] oil', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/kingdoms/s2') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 8192) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!d || typeof d !== 'object' || !['id', 'op', 'n', 'initData'].every((k) => jvPrim(d[k]))) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      if (profileAuth(d.initData) !== id) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, err: 'auth' })); return; }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(s2Http(id, d)));
    } catch (_jv) { console.error('[mp] s2', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/kingdoms/treasure') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!d || typeof d !== 'object' || !['id', 'op', 'i'].every((k) => jvPrim(d[k]))) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(kgTreasure(id, d)));
    } catch (_jv) { console.error('[mp] treasure', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  // Олег 20.10: рынок рабов (slaves.mjs). Тело { id, op, pen, sid, m, g, n, ps, pb, nm }.
  if (req.method === 'POST' && req.url === '/kingdoms/slaves') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!d || typeof d !== 'object' || !['id', 'op', 'pen', 'sid', 'm', 'g', 'n', 'ps', 'pb', 'nm'].every((k) => jvPrim(d[k]))) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(ce ? ce.wrap('slaves', id, d, kgSlaves) : kgSlaves(id, d)));   // CE-CROWN
    } catch (_jv) { console.error('[mp] slaves', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  // Олег 19.10: рынок под шатром. Тело { id, op: view|list|buy|cancel|claim, m, g, n, p, lot, nm }.
  if (req.method === 'POST' && req.url === '/kingdoms/market') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!d || typeof d !== 'object' || !['id', 'op', 'm', 'g', 'n', 'p', 'lot', 'nm', 'w'].every((k) => jvPrim(d[k]))) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      if (d.op === 'view') guildVisit(id, String(d.m || ''));   // Олег 20.10: посещаемость рынка — в цену купцов гильдии
      const lot0 = d.op === 'buy' ? mkt.lots.find((l) => l.id === String(d.lot || '')) : null, lnm = lot0 ? String(lot0.nm || '') : '';
      const mr = ce ? ce.wrap('market', id, d, kgMarket) : kgMarket(id, d);   // CE-CROWN
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(mr));
      if (d.op === 'buy' && mr && mr.ok) { try { whBought(id, mr.g, Number(mr.n) || 0, lot0 ? lot0.m : String(d.m || '')); } catch (e) { console.error('[market] whBought', e && e.message); } }   // OWN-SELL: купленное в руки — скупленное
      if (d.op === 'buy' && mr && mr.ok) { try { mkNotify(id, 'buy', mr.g, mr.n, mr.cost, String(d.m || ''), lnm); } catch (_) {} }   // Дрон 06.11: покупателю — о каждой покупке
    } catch (_jv) { console.error('[mp] market', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  // Дрон 20.10: аренда судов. Тело { id, op: view|list|unlist|rent|claim, t, d, f, p, o, h, nm } (d, f — "x,y,z").
  if (req.method === 'POST' && req.url === '/kingdoms/ships') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!d || typeof d !== 'object' || !['id', 'op', 't', 'd', 'f', 'p', 'o', 'h', 'nm'].every((k) => jvPrim(d[k]))) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(ce ? ce.wrap('ships', id, d, kgShips) : kgShips(id, d)));   // CE-CROWN
    } catch (_jv) { console.error('[mp] ships', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }
    });
    return;
  }
  // Королевства (шар): сообщение другому лорду. Тело { id, name, to, text }.
  if (req.method === 'POST' && req.url === '/kingdoms/chat') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {   // Джарвис 18.10 (дыры): тело запроса обрабатываем в try — битый тип поля не роняет процесс мира
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!jvPrim(d.id) || !jvPrim(d.name) || !jvPrim(d.to) || !jvPrim(d.text)) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }   // Джарвис 18.10 (дыры): поля тела — простые типы, не объекты
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      const ok = kgChat(id, String(d.name || ''), d.to, d.text);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok }));
    } catch (_jv) { console.error('[mp] chat', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }   // Джарвис 18.10 (дыры): битое поле тела не роняет процесс мира
    });
    return;
  }
  // Королевства (шар): покупка гектара. Тело { id, name, op:'buy', p, price }.
  if (req.method === 'POST' && req.url === '/kingdoms/land') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2048) { try { req.destroy(); } catch (_) {} } });
    req.on('end', async () => {
    try {   // Джарвис 18.10 (дыры): тело запроса обрабатываем в try — битый тип поля не роняет процесс мира
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!jvPrim(d.id) || !jvPrim(d.name) || !jvPrim(d.op) || !jvPrim(d.p) || !jvPrim(d.tax) || !jvPrim(d.price) || !jvPrim(d.o)) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }   // Джарвис 18.10 (дыры): поля тела — простые типы, не объекты
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      // Дрон 04.10: владелец ставит налог с ратуш на своём участке (1–50%). Тело { id, op:'tax', p, tax }.
      if (d.op === 'tax') {
        const r = kgLandTax(id, d.p, d.tax);
        console.log('[mp] LAND tax p=' + d.p + ' by "' + id + '" tax=' + d.tax + ' -> ' + (r.ok ? 'ok' : 'fail ' + r.error));
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ...r, ...kgLandView() })); return;
      }
      if (d.op === 'evict') {
        const r = kgEvict(id, d.name, d.p, d.o);
        console.log('[mp] LAND evict p=' + d.p + ' by "' + id + '" target=' + d.o + ' -> ' + (r.ok ? 'ok' : 'fail ' + r.error));
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ...r, ...kgLandView() })); return;
      }
      // С Новыми Землями земля покупается только через /nl (за CROWN, с подписью Telegram).
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: nlMod ? 'use_nl' : 'bad_op', ...kgLandView() }));
    } catch (_jv) { console.error('[mp] LAND', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }   // Джарвис 18.10 (дыры): битое поле тела не роняет процесс мира
    });
    return;
  }
  // Королевства: постройки общего мира (add/update/remove/clear). Тело { id, name, op, build }.
  // Персистятся в kingdoms.json → переживают перезаход и видны всем лордам.
  if (req.method === 'POST' && req.url === '/kingdoms/build') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    try {   // Джарвис 18.10 (дыры): тело запроса обрабатываем в try — битый тип поля не роняет процесс мира
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      if (!jvPrim(d.id) || !jvPrim(d.name) || !jvPrim(d.op)) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'bad_type' })); return; }   // Джарвис 18.10 (дыры): поля тела — простые типы, не объекты
      const id = String(d.id || '');
      if (!kgAllowed(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'forbidden' })); return; }
      if (!kgDev(id)) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'forbidden' })); return; }   // «Модели» — только разработчикам
      if (profileAuth(d.initData) !== id) { res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: 'auth' })); return; }   // Claude 16.10 (Алексей, разбор Олега): id разработчика без подписи Telegram больше не пускает
      kgPlayer(id, String(d.name || '').slice(0, 24));
      const r = kgBuild(id, String(d.op || ''), d.build);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(r));
    } catch (_jv) { console.error('[mp] build', _jv && _jv.stack); try { if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"ok":false}'); } } catch (_) {} }   // Джарвис 18.10 (дыры): битое поле тела не роняет процесс мира
    });
    return;
  }
  // Дрон 23.10: точка d на земле игрока — в его поместье (участке квадрата) или на его гектаре (гектар — quests-geo.mjs).
  function kgDecorMine(id, dd) {
    const l = Math.hypot(...dd.map(Number)); if (!(l > 0.5)) return false;
    const d = dd.map((v) => Number(v) / l), w = kgLoad(), pl = w.players && w.players[id], es = pl && pl.es;
    if (es && Array.isArray(es.h) && kgArc(d, es.h) < kgEstRAt(es, d) + 1) return true;
    const pid = kgGeoMod ? kgGeoMod.parcelAt(d) : -1;
    return pid >= 0 && !!w.land && !!w.land[pid] && String(w.land[pid].o) === String(id);
  }
  // Олег 21.10: «Хозяйство» — игрок ставит мелкий предмет (наборы dk_ и hz_) в общий мир за 10 Gold Новых Земель, разработчикам бесплатно.
  // Тело { id, name, initData, build: { bid, key, d, q } }. Предмет пишется в общие постройки (kingdoms.json), как «Модели».
  if (req.method === 'POST' && req.url === '/kingdoms/decor') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
    const out = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    try {
      let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
      const b = d.build;
      if (!jvPrim(d.id) || !jvPrim(d.name) || !b || typeof b !== 'object') return out(400, { ok: false, error: 'bad_type' });
      const id = String(d.id || '');
      if (!kgAllowed(id)) return out(403, { ok: false, error: 'forbidden' });
      if (profileAuth(d.initData) !== id) return out(403, { ok: false, error: 'auth' });
      if (d.op === 'rm') {   // Олег 21.10 (ночь): «🗑 Удалить» у предмета «Хозяйства»: свой — хозяину, любой — разработчикам. Gold не возвращается.
        const rb = String(b.bid || ''), rec = kgLoad().builds.find((x) => x.bid === rb);
        if (!rec || !/^(dk|hz)_/.test(String(rec.key || ''))) return out(200, { ok: false, error: 'not_found' });
        if (rec.o !== id && !kgDev(id)) return out(200, { ok: false, error: 'not_yours' });
        kgBuild(id, 'remove', { bid: rb });
        console.log('[mp] DECOR rm ' + rec.key + ' bid=' + rb + ' by "' + id + '"');
        return out(200, { ok: true });
      }
      const key = String(b.key || ''), bid = String(b.bid || '').slice(0, 64);
      if (!/^(dk|hz)_[0-9]{1,3}b?$/.test(key) || !bid || !Array.isArray(b.d) || b.d.length !== 3 || !Array.isArray(b.q) || b.q.length !== 4) return out(400, { ok: false, error: 'bad_item' });
      if (kgLoad().builds.some((x) => x.bid === bid)) return out(400, { ok: false, error: 'bad_build' });   // чужую запись не перезаписать
      if (!kgDev(id) && !kgDecorMine(id, b.d)) return out(200, { ok: false, error: 'not_mine' });   // Дрон 23.10: игроки — только на своём участке
      // Олег 21.10 (вечер): 10 🪙 платит кошель 👛 мира в клиенте (как вся стройка), не Gold экономики «Новых Земель»
      kgPlayer(id, String(d.name || '').slice(0, 24));
      const r = kgBuild(id, 'add', { bid, kind: 'industrial', key, d: b.d, q: b.q, s: Math.max(0.5, Math.min(3, Number(b.s) || 1)) });   // Олег 22.10: размер − / +
      if (!r.ok) return out(200, r);
      console.log('[mp] DECOR ' + key + ' by "' + id + '"' + (kgDev(id) ? ' dev' : ''));
      out(200, { ok: true, free: false });   // Дрон 03.11: разработчики платят за «Хозяйство»
    } catch (_jv) { console.error('[mp] decor', _jv && _jv.stack); try { if (!res.headersSent) out(500, { ok: false }); } catch (_) {} }
    });
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain' }); res.end('Lands world server.');
});
server.listen(PORT, () => console.log('[mp] Lands world server on :' + PORT));
