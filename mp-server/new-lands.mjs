import crypto from 'crypto';   // SG-THREE 09.11: /nl/shop-probe
// «Новые Земли» — экономика открытого мира (СТЕЙДЖ, Олег 03.10.2026).
// Концепт: docs/OPEN-WORLD-CONCEPT.md. Сервер авторитетен: склады, Gold, CROWN(тест), земля, стройка,
// работники, рынок, армия, набеги, эпохи, рождения — всё считается здесь, клиент только показывает.
// Деньги ТЕСТОВЫЕ: этот модуль не трогает ни Crownville-голду, ни TON/CROWN. Включается env NL_ENABLED=1.
// Персист — один JSON (/data/new-lands.json), атомарная запись раз в 5 с при изменениях.
import fs from 'fs';
import { sgInit, sgOps, sgView } from './sg-shop.mjs';
import { merchInit, merchOps, merchWrap, merchView } from './sg-merch.mjs';   // MERCH 10.11: странствующие торговцы (тестерам)   // SG-CORE 09.11: грейды Оружейной (каталог ./shop-grades.mjs)

// ═══════════════════════ НАСТРОЙКИ (крутить здесь) ═══════════════════════
// Решения по открытым вопросам концепта (раздел 12) — значения по умолчанию на время теста:
//  1) курс фиксированный тестовый; 2) очередь продаётся только после рождения; 3) юниты гибнут навсегда,
//  герой — нет; 4) сезон 90 дней, земля пока НЕ сбрасывается; 5) нефть — тестовые жилы (MiningCrown API нет),
//  открываются при постройке Шахты; 6) цены ×10, зарплата найма тоже ×10 (50k G/ч).
export const NL = {
  TON_CROWN_A: 2_270_000,       // 1 TON-экв. в Gold (курс CrownPay на 28.09)
  TON_CROWN: 150,            // 1 TON-экв. в тестовых CROWN
  START_CROWN_A: 5_000_000,     // тестовый старт
  START_CROWN: 300,
  FAUCET_CROWN_A: 3_000_000,    // кнопка «тестовое пополнение»
  FAUCET_CROWN: 600,
  FAUCET_RES: 2000,
  FAUCET_CD_MS: 10 * 60_000,
  TREASURY_START: 200_000_000,
  WAGE_NPC: 50_000,          // G/ч за наёмного работника-NPC
  MARKET_FEE: 0.05,          // 5% с продавца, сгорает
  MARKET_FEE_RAIL: 0.03,     // с 5+ сегментами железной дороги
  NPC_BUY_K: 0.7,            // казна выкупает по 70% опорной цены
  NPC_SELL_K: 1.5,           // и продаёт по 150%
  NPC_BUY_CAP_G: 20_000_000, // лимит выкупа казной на игрока в сутки (в Gold)
  TAX_WEEK: 0.01,            // налог на землю 1% цены в неделю
  OVERDUE_WEAK_DAYS: 3,      // долг дольше — стены слабеют (×0.6)
  OVERDUE_CAPTURE_DAYS: 7,   // долг дольше — участок можно захватить набегом
  SPEED_TON_PER_MANH: 0.1,   // ускорение стройки: 0.1 TON-экв. за человеко-час
  BURN_CROWN: 0.5,           // доля сгорания CROWN-платежей
  BIRTH_BASE_DAY: 30,        // базовые рождения мира в сутки
  BIRTH_HOUSE_DAY: 0.02,     // шанс рождения в сутки на жилой дом
  CERT_HOURS: 72,            // сколько ждёт грамота рождения
  NEWBIE_SHIELD_H: 72,       // купол новичка
  NEWBIE_SHIELD_MAX_G: 500_000,
  RAID_SHIELD_H: 8,          // купол после обороны
  RAID_CD_MS: 60_000,        // пауза между набегами одного лорда
  LOOT_FRAC: 0.2,            // уносится до 20% незащищённого
  LOOT_BURN: 0.1,            // 10% добычи сгорает
  GRANARY_PROTECT_G: 50_000, // амбар защищает 50k G стоимости каждого ресурса на уровень
  OIL_VEIN_CHANCE: 0,        // Олег 11.11: нефть только на Кагуне — на материках жил нет (было 0.25);    // шанс нефти при постройке шахты на наделе/графстве
  OIL_VEINS_SEASON: 0,       // Олег 11.11: было 100
  SEASON_DAYS: 90,
  TICK_MS: 30_000,
};
const LAND_N = 320;
// Запечённая география (geo-bake.mjs, 07.10): материк и владение каждого гектара. Два пролива режут шар на четыре материка.
const NL_GEO = {"v":1,"n":320,"region":["kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","kryazh","","kryazh","kryazh","","kryazh","","bor","kryazh","","kryazh","kryazh","bor","kryazh","niva","bor","kryazh","","kryazh","niva","bor","kryazh","niva","","kryazh","bor","kryazh","niva","bor","kryazh","niva","kryazh","kryazh","bor","kryazh","niva","bor","kryazh","isle","kryazh","niva","bor","kryazh","niva","bor","","bor","kryazh","niva","bor","kryazh","kagun","kryazh","","bor","kryazh","niva","bor","","bor","kryazh","niva","bor","kryazh","kagun","bor","","bor","kryazh","niva","bor","kryazh","kagun","kryazh","niva","bor","kryazh","niva","bor","niva","","kryazh","niva","bor","kryazh","kagun","","niva","bor","kryazh","niva","bor","","kagun","kryazh","niva","bor","kryazh","kagun","bor","niva","bor","kryazh","niva","bor","kryazh","kagun","","niva","bor","kryazh","","bor","niva","kagun","kryazh","niva","bor","kryazh","kagun","bor","niva","bor","kryazh","niva","bor","niva","kagun","","niva","bor","kryazh","kagun","bor","niva","kagun","kryazh","niva","bor","","kagun","","niva","bor","kryazh","","bor","niva","kagun","kryazh","niva","bor","kryazh","kagun","","niva","kagun","kryazh","niva","","niva","kagun","","niva","bor","kryazh","kagun","bor","niva","kagun","kryazh","niva","bor","","kagun","","niva","kagun","kryazh","","","niva","kagun","","niva","bor","kryazh","kagun","bor","niva","kagun","kryazh","niva","bor","niva","kagun","","niva","kagun","kryazh","kagun","","niva","kagun","","niva","bor","","kagun","","niva","kagun","kryazh","","bor","niva","kagun","bor","niva","bor","kryazh","kagun","bor","niva","kagun","","niva","bor","niva","kagun","bor","niva","kagun","kryazh","kagun","bor","niva","kagun","bor","niva","","","kagun","bor","niva","kagun","","kagun","bor","niva","kagun","bor","niva","kagun","","kagun","bor","niva","kagun","bor","niva","","niva","kagun","bor","niva","kagun","","kagun","bor","niva","kagun","bor","niva","kagun","niva","kagun","bor","niva","kagun","","kagun","","niva","kagun","","niva","kagun","kagun","","","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun","kagun"],"dom":[3,8,3,3,8,3,8,8,3,8,5,6,8,3,-1,5,6,-1,5,-1,26,6,-1,5,6,27,0,19,26,6,-1,5,16,26,0,19,-1,6,27,0,16,26,1,19,5,6,27,0,19,26,1,-1,2,16,25,0,19,26,-1,27,0,16,26,1,-1,2,-1,25,0,19,22,-1,27,2,16,25,1,-1,22,-1,25,0,15,20,1,-1,2,16,25,0,15,22,13,-1,2,16,20,1,-1,-1,10,25,7,15,22,-1,-1,2,16,21,4,-1,22,13,25,7,15,20,1,-1,-1,10,21,4,-1,22,13,-1,7,15,20,4,-1,22,10,21,7,15,20,13,-1,-1,10,21,4,-1,22,13,-1,7,15,20,-1,-1,-1,10,21,4,-1,22,13,-1,7,12,21,4,-1,-1,10,-1,7,15,-1,17,-1,-1,10,21,4,-1,24,17,-1,7,12,23,-1,-1,-1,10,-1,9,-1,-1,17,-1,-1,12,21,4,-1,24,11,-1,9,12,23,17,-1,-1,11,-1,9,-1,-1,17,-1,-1,12,23,-1,-1,-1,11,-1,9,-1,23,17,-1,28,12,23,9,-1,24,11,-1,-1,12,23,17,-1,28,11,-1,9,-1,23,17,-1,28,14,-1,-1,-1,24,11,-1,-1,-1,23,18,-1,28,14,-1,-1,-1,28,18,-1,28,14,-1,18,-1,28,14,-1,-1,-1,23,18,-1,28,14,-1,18,-1,28,18,-1,-1,-1,-1,18,-1,-1,14,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1],"domains":[{"id":0,"region":"kryazh","dep":true,"tier":0,"n":9,"c":[0.7449,0.6388,-0.1926],"coast":false,"name":"Королевские копи"},{"id":1,"region":"kryazh","dep":false,"tier":1,"n":7,"c":[0.7963,0.5345,0.2831],"coast":true,"name":"Железный увал"},{"id":2,"region":"kryazh","dep":false,"tier":1,"n":6,"c":[0.5684,0.5339,-0.626],"coast":true,"name":"Каменный пояс"},{"id":3,"region":"kryazh","dep":false,"tier":2,"n":6,"c":[0.2495,0.9664,-0.0622],"coast":false,"name":"Гремячий ключ"},{"id":4,"region":"kryazh","dep":false,"tier":2,"n":8,"c":[0.9959,0.0902,-0.0109],"coast":true,"name":"Медная гора"},{"id":5,"region":"kryazh","dep":false,"tier":2,"n":6,"c":[0.2148,0.8582,-0.4663],"coast":true,"name":"Кузнечная слобода"},{"id":6,"region":"kryazh","dep":false,"tier":3,"n":7,"c":[0.3844,0.8632,0.3274],"coast":true,"name":"Орлиное гнездо"},{"id":7,"region":"kryazh","dep":false,"tier":3,"n":8,"c":[0.855,0.0576,-0.5155],"coast":true,"name":"Серый перевал"},{"id":8,"region":"kryazh","dep":false,"tier":3,"n":6,"c":[-0.1423,0.9897,0.0171],"coast":true,"name":"Рудный лог"},{"id":9,"region":"kryazh","dep":false,"tier":3,"n":6,"c":[0.893,-0.3765,-0.2468],"coast":true,"name":"Штольный берег"},{"id":10,"region":"niva","dep":true,"tier":0,"n":8,"c":[0.256,0.0468,0.9655],"coast":true,"name":"Королевские поля"},{"id":11,"region":"niva","dep":false,"tier":1,"n":6,"c":[0.4041,-0.4222,0.8115],"coast":false,"name":"Златополье"},{"id":12,"region":"niva","dep":false,"tier":1,"n":7,"c":[-0.1665,-0.2352,0.9576],"coast":true,"name":"Тучные луга"},{"id":13,"region":"niva","dep":false,"tier":2,"n":6,"c":[0.656,0.134,0.7428],"coast":true,"name":"Пшеничный дол"},{"id":14,"region":"niva","dep":false,"tier":2,"n":6,"c":[0.1789,-0.6739,0.7168],"coast":true,"name":"Медовая слобода"},{"id":15,"region":"niva","dep":false,"tier":2,"n":8,"c":[-0.3876,0.2747,0.88],"coast":true,"name":"Ветряной холм"},{"id":16,"region":"niva","dep":false,"tier":3,"n":8,"c":[0.0021,0.6104,0.7921],"coast":true,"name":"Ржаной край"},{"id":17,"region":"niva","dep":false,"tier":3,"n":8,"c":[0.7899,-0.3288,0.5177],"coast":true,"name":"Заречье"},{"id":18,"region":"niva","dep":false,"tier":3,"n":7,"c":[0.6275,-0.7288,0.274],"coast":true,"name":"Тёплый стан"},{"id":19,"region":"niva","dep":false,"tier":3,"n":6,"c":[-0.3879,0.6989,0.6009],"coast":true,"name":"Жатвенный берег"},{"id":20,"region":"bor","dep":true,"tier":0,"n":6,"c":[-0.3776,0.1819,-0.9079],"coast":true,"name":"Королевский лес"},{"id":21,"region":"bor","dep":false,"tier":1,"n":8,"c":[-0.7654,0.0382,-0.6424],"coast":true,"name":"Дубрава"},{"id":22,"region":"bor","dep":false,"tier":1,"n":9,"c":[0.0694,0.2875,-0.9553],"coast":true,"name":"Соколиный лог"},{"id":23,"region":"bor","dep":false,"tier":2,"n":9,"c":[-0.3708,-0.4732,-0.7991],"coast":true,"name":"Медвежий угол"},{"id":24,"region":"bor","dep":false,"tier":2,"n":4,"c":[0.0908,-0.3564,-0.9299],"coast":true,"name":"Тихая заводь"},{"id":25,"region":"bor","dep":false,"tier":2,"n":7,"c":[-0.7521,0.4835,-0.448],"coast":true,"name":"Кедровый стан"},{"id":26,"region":"bor","dep":false,"tier":3,"n":7,"c":[-0.2931,0.7578,-0.5829],"coast":true,"name":"Ясный яр"},{"id":27,"region":"bor","dep":false,"tier":3,"n":5,"c":[-0.6492,0.7404,-0.1745],"coast":true,"name":"Волчья падь"},{"id":28,"region":"bor","dep":false,"tier":3,"n":9,"c":[0.3204,-0.6767,-0.6629],"coast":true,"name":"Сосновый берег"}],"centers":{"kryazh":[0.7472,0.6386,-0.1843],"niva":[0.2573,-0.0658,0.9641],"bor":[-0.3841,0.0966,-0.9182],"kagun":[-0.7796,-0.6005,0.1776]}};

// ═══════════════════════ ПЛАТНЫЕ УДОБСТВА (Олег 07.10) ═══════════════════════
// CROWN тратится на время и удобство, а не на силу; половина платежа сгорает (BURN_CROWN).
// Цены в TON-экв., в CROWN пересчитываются по NL.TON_CROWN. Тестерам стейджа всё бесплатно.
export const PERKS = {
  steward: { name: 'Управляющий', day: 0.15, month: 3, hint: 'Пока вас нет в игре, жители работают как при лорде.' },
  guild:   { name: 'Купеческая гильдия', month: 3, hint: 'Комиссия рынка 3% вместо 5%.' },
  charter: { name: 'Торговая грамота', ton: 1, hint: 'Право возить товар за море на своих кораблях.' },
  slot3:   { name: 'Третья очередь стройки', ton: 2, hint: 'Три стройки одновременно.' },
  slot4:   { name: 'Четвёртая очередь стройки', ton: 5, need: 'slot3', hint: 'Четыре стройки одновременно.' },
};
const BUILD_SLOTS = 2;                       // бесплатно строятся и улучшаются две постройки сразу
const SKIP_TON = (lvl) => 0.05 * lvl * lvl;  // пропуск суток улучшения до уровня lvl: 0.2 / 0.45 / 0.8 / 1.25 / 1.8 TON
// Присмотр: при лорде в игре (или при управляющем) жители работают втрое быстрее, чем без него.
const SUP_OFF = 0.5, SUP_ON = 1.5;
const SEEN_MS = 150_000;                     // лорд «в игре», если клиент отмечался не позже этого

// ═══════════════════════ КАТАЛОГИ ═══════════════════════
// Сырьё (Олег 07.10): брёвна, зерно и руду добывают и приносят; в дерево, еду и железо их превращает своя
// лесопилка, мельница или шахта. Строить и торговать выгодно только готовым.
export const RES = ['logs', 'grain', 'ore', 'wood', 'stone', 'food', 'iron', 'fur', 'coal', 'saltpeter', 'sulfur', 'powder', 'steel', 'oil', 'mazut', 'kerosene', 'gasoline'];
const RES_RU = { logs: 'брёвен', grain: 'зерна', ore: 'руды', wood: 'дерева', stone: 'камня', food: 'еды', iron: 'железа', fur: 'пушнины', coal: 'угля', saltpeter: 'селитры', sulfur: 'серы', powder: 'пороха', steel: 'стали', oil: 'нефти', mazut: 'мазута', kerosene: 'керосина', gasoline: 'бензина' };
const rr = (r) => RES_RU[r] || r;
export const REF_PRICE = { logs: 100, grain: 60, ore: 800, wood: 250, stone: 400, food: 150, iron: 2000, fur: 600, coal: 300, saltpeter: 500, sulfur: 600, powder: 3000, steel: 5000, oil: 8000, mazut: 12000, kerosene: 15000, gasoline: 25000 };
// Депозит из рюкзака героя (то, что натаскал руками): потолок в час — грубая защита от накрутки.
// С 07.10 лес, еда и руда из рюкзака ложатся на склад СЫРЬЁМ (брёвна, зерно, руда) — в готовое их превращает производство.
const DEPOSIT = { wood: ['logs', 2500], stone: ['stone', 2500], food: ['grain', 2500], ore: ['ore', 2500], fur: ['fur', 500] };

// ═══════════════════════ РЕГИОНЫ И УРОВНИ ПОСТРОЕК (Олег 07.10) ═══════════════════════
// Регион участка задаёт его главный ресурс и своё производство. Пока материков нет, регион берётся из ресурса
// участка — так же, как в поместье (kingdom-world.ts estProdKind): руда → шахта, лес → лесопилка, прочее → мельница.
export const REGIONS = {
  bor:    { name: 'Лабия', raw: 'logs', out: 'wood', prod: 'lumber', job: 'wood' },
  niva:   { name: 'Солярия', raw: 'grain', out: 'food', prod: 'mill', job: 'farm' },
  kryazh: { name: 'Понтолас', raw: 'ore', out: 'iron', prod: 'mine', job: 'iron' },
};
const RAW_RES = Object.values(REGIONS).map((r) => r.raw);   // Дрон 20.10: сырьё не продаётся — только добыть и везти на переработку
const regionOfRes = (res) => (res === 'ore' ? 'kryazh' : res === 'forest' ? 'bor' : 'niva');
const PROD_OF = { lumber: 'bor', mill: 'niva', mine: 'kryazh' };          // производство → его регион
const CORE = ['wood', 'food', 'iron'];
// Уровни: total — цена уровня в единицах готового ресурса (индекс = уровень). 1-й уровень оплачивается только своим
// ресурсом региона, дальше половина своего и по четверти двух чужих — без торговли через океан не вырасти.
// rate — переработка сырья в час; house — жителей. Цифры из прогона баланса v1 (средний игрок: максимум за ~4 месяца).
export const LEVELS = {
  townhall: { max: 6, total: [0, 0, 4_000, 16_000, 60_000, 240_000, 1_000_000], names: ['', 'Староста', 'Управа', 'Ратуша', 'Магистрат', 'Дворец совета', 'Королевская ратуша'] },
  hut:      { max: 5, total: [0, 400, 1_600, 6_000, 24_000, 100_000], house: [0, 2, 3, 5, 8, 12], names: ['', 'Сруб', 'Каменный дом', 'Дом мастера', 'Фахверковый дом', 'Усадьба'] },
  lumber:   { max: 6, total: [0, 600, 3_000, 12_000, 50_000, 200_000, 800_000], rate: [0, 150, 300, 600, 1_200, 2_400, 4_800], names: ['', 'Пильная яма', 'Лесопилка', 'Водяная лесопилка', 'Большая лесопилка', 'Лесной двор', 'Королевская лесопилка'] },
  mill:     { max: 6, total: [0, 600, 3_000, 12_000, 50_000, 200_000, 800_000], rate: [0, 150, 300, 600, 1_200, 2_400, 4_800], names: ['', 'Ветряк', 'Мельница', 'Большая мельница', 'Каменная мельница', 'Мельничный двор', 'Водяная мельница'] },
  mine:     { max: 6, total: [0, 600, 3_000, 12_000, 50_000, 200_000, 800_000], rate: [0, 150, 300, 600, 1_200, 2_400, 4_800], names: ['', 'Штольня', 'Копёр', 'Рудник', 'Большой рудник', 'Кристальный рудник', 'Королевский рудник'] },
};
const TOWNHALL6_CROWN = 20_000;      // 6-й уровень ратуши — тем, кто держит от 20 тыс. CROWN (Олег 05.10)
const HAUL_PER_H = 16;               // сырья в час на жителя-носильщика при среднем присмотре (×0.5 без лорда, ×1.5 с ним)
const CART_K = 2, RAIL_K = 4;        // телеги с ратуши 3 ур., железная дорога с ратуши 5 ур.
function levelCost(kind, lvl, region) {
  const total = LEVELS[kind].total[lvl] || 0, own = REGIONS[region].out;
  if (!total) return {};
  if (lvl <= 1) return { [own]: total };
  const c = { [own]: total / 2 }; for (const r of CORE) if (r !== own) c[r] = total / 4;
  return c;
}

export const TIERS = {
  hutor: { name: 'Хутор', ton: 0.3, maxB: 6, maxW: 3, cap: 99999 },
  nadel: { name: 'Надел', ton: 2, maxB: 15, maxW: 10, cap: 99999 },
  county: { name: 'Графство', ton: 30, maxB: 40, maxW: 30, cap: 30 },
};
const TIER_RANK = { hutor: 0, nadel: 1, county: 2 };

// Постройки. tier — минимальный тип земли; era — эпоха; req — нужные постройки на ЭТОМ участке;
// manh — человеко-часы; house — жильё (мест для работников); def — множитель обороны; job — открывает работу.
// С 07.10 у ратуши, дома и производств есть уровни (LEVELS): их цена считается по региону участка (levelCost),
// поле cost здесь для них не используется. Всё, кроме ратуши, строится только там, где ратуша уже стоит.
export const BUILDS = {
  townhall:   { name: 'Ратуша', tier: 'hutor', era: 1, cost: {}, manh: 0.1 },
  hut:        { name: 'Дом', tier: 'hutor', era: 1, cost: {}, manh: 0.5, house: 2 },
  mill:       { name: 'Мельница', tier: 'hutor', era: 1, cost: {}, manh: 1, region: 'niva' },
  stonehouse: { name: 'Каменный дом', tier: 'hutor', era: 1, cost: { wood: 200, stone: 300 }, manh: 5, house: 6 },
  farm:       { name: 'Огород', tier: 'hutor', era: 1, cost: { wood: 60, stone: 20 }, manh: 1, job: 'farm' },
  granary:    { name: 'Амбар', tier: 'hutor', era: 1, cost: { wood: 300, stone: 200 }, manh: 4 },
  lumber:     { name: 'Лесопилка', tier: 'hutor', era: 1, cost: {}, manh: 1, region: 'bor' },
  barn:       { name: 'Хлев', tier: 'hutor', era: 1, cost: { wood: 400, stone: 100 }, manh: 4 },
  fort:       { name: 'Форт (замок I)', tier: 'nadel', era: 1, cost: { wood: 3000, stone: 2000, iron: 500 }, manh: 50, house: 20, def: 2 },
  castle2:    { name: 'Замок II', tier: 'nadel', era: 1, req: ['fort'], cost: { wood: 10000, stone: 15000, iron: 3000 }, manh: 300, house: 50, def: 2.5 },
  citadel:    { name: 'Цитадель III', tier: 'county', era: 1, req: ['castle2'], cost: { wood: 35000, stone: 52500, iron: 10500 }, manh: 1000, house: 150, def: 3 },
  walls:      { name: 'Стены', tier: 'nadel', era: 1, cost: { wood: 500, stone: 2000 }, manh: 30 },
  mine:       { name: 'Шахта', tier: 'hutor', era: 1, cost: {}, manh: 1, region: 'kryazh' },
  // Судоверфь (Олег 04.10): только на участке у воды, 5 уровней (SHIPYARD), строит корабли (SHIPS).
  shipyard:   { name: 'Судоверфь', tier: 'hutor', era: 1, coast: true, cost: { wood: 300, stone: 50 }, manh: 4 },
  powdermill: { name: 'Пороховая мельница', tier: 'nadel', era: 2, req: ['mine'], cost: { wood: 2000, stone: 3000, iron: 500 }, manh: 30 },
  foundry:    { name: 'Литейня', tier: 'nadel', era: 2, cost: { stone: 5000, iron: 1000, coal: 2000 }, manh: 40 },
  bastion:    { name: 'Бастион', tier: 'nadel', era: 2, cost: { stone: 5000, iron: 200 }, manh: 60 },
  boiler:     { name: 'Паровой котёл', tier: 'nadel', era: 3, cost: { steel: 200, coal: 500 }, manh: 10 },
  steamsaw:   { name: 'Паровая лесопилка', tier: 'nadel', era: 3, req: ['boiler'], cost: { steel: 1000, stone: 3000 }, manh: 40 },
  steamhammer:{ name: 'Паровой молот', tier: 'nadel', era: 3, req: ['boiler'], cost: { steel: 1500, stone: 2000 }, manh: 40 },
  railway:    { name: 'Железная дорога (сегмент)', tier: 'hutor', era: 3, cost: { steel: 50 }, manh: 2, multi: true },
  oilpump:    { name: 'Нефтекачка', tier: 'nadel', era: 4, req: ['boiler'], oil: true, cost: { steel: 800, stone: 2000 }, manh: 40 },
  refinery:   { name: 'НПЗ', tier: 'county', era: 4, req: ['oilpump'], cost: { steel: 3000, stone: 10000, iron: 1000 }, manh: 120 },
};
// Сколько раз можно поставить на одном участке (по умолчанию 1; жильё/амбары — несколько).
const BUILD_MAX_ON_PARCEL = { hut: 6, stonehouse: 6, granary: 5, farm: 4, railway: 50 };

// Уровни судоверфи. Уровень 1 ставится как обычная постройка, дальше — улучшение (op upgrade).
// tier — минимальный тип земли для этого уровня; ship — какой корабль открывает.
export const SHIPYARD = {
  1: { name: 'Лодочный сарай', tier: 'hutor', cost: { wood: 300, stone: 50 }, manh: 4, ship: 'boat' },
  2: { name: 'Причал', tier: 'hutor', cost: { wood: 1500, stone: 500, iron: 50 }, manh: 20, ship: 'longboat' },
  3: { name: 'Верфь', tier: 'nadel', cost: { wood: 5000, stone: 2000, iron: 500 }, manh: 60, ship: 'cog' },
  4: { name: 'Большая верфь', tier: 'nadel', cost: { wood: 12000, stone: 6000, iron: 2000 }, manh: 150, ship: 'carrack' },
  5: { name: 'Королевская верфь', tier: 'nadel', cost: { wood: 30000, stone: 15000, iron: 6000 }, manh: 400, ship: 'caravel' },
};
// Уровни шахты (Олег 06.10). Уровень 1 — обычная постройка, дальше — улучшение (op upgrade), как у верфи.
// k — множитель добычи работ, которым нужна шахта (руда, уголь, сера, селитра).
export const MINE = {
  1: { name: 'Штольня', k: 1 },
  2: { name: 'Копёр', tier: 'nadel', cost: { wood: 3000, stone: 5000, iron: 500 }, manh: 60, k: 1.5 },
  3: { name: 'Рудник', tier: 'nadel', cost: { wood: 8000, stone: 12000, iron: 2000 }, manh: 150, k: 2 },
  4: { name: 'Большой рудник', tier: 'nadel', cost: { wood: 20000, stone: 30000, iron: 6000 }, manh: 400, k: 2.5 },
  5: { name: 'Кристальный рудник', tier: 'nadel', cost: { wood: 50000, stone: 75000, iron: 15000 }, manh: 1000, k: 3 },
};
// Дрон 07.10: улучшение через треугольник у постройки — лорд стоит в нём, ресурсы со склада понемногу уходят в «копилку»
// улучшения (b.fund); набралось — стройка ровно сутки, здание на это время не работает и выглядит сломанным.
const UPGRADE_MS = 24 * 3_600_000;
const UP_FEED_K = 0.1;             // доля цены каждого ресурса, списываемая за один «тик» стояния в треугольнике
// Таблица уровней постройки: { уровень: { name, cost, manh, tier? } } или null, если уровней нет.
// У верфи своя таблица; у ратуши, дома и производств — LEVELS с ценой по региону участка.
function upDefs(b) {
  if (b.kind === 'shipyard') return SHIPYARD;
  const L = LEVELS[b.kind]; if (!L) return null;
  const region = PARCELS[b.pid] ? PARCELS[b.pid].region : 'niva', out = {};
  for (let l = 1; l <= L.max; l++) out[l] = { name: L.names[l], cost: levelCost(b.kind, l, region), manh: 24, ...(L.rate ? { rate: L.rate[l] } : {}), ...(L.house ? { house: L.house[l] } : {}) };
  return out;
}
// Корабли. lvl — нужный уровень верфи; seats — сколько человек (юнитов) перевозит; range — дальность
// (морские цели имеют dist; 99 = куда угодно); cargo — груз в единицах ресурса; manh — постройка в чел.-часах.
export const SHIPS = {
  boat:     { name: 'Лодка', lvl: 1, cost: { wood: 60 }, manh: 0.5, seats: 2, range: 1, cargo: 100 },
  longboat: { name: 'Ладья', lvl: 2, cost: { wood: 400, iron: 20 }, manh: 4, seats: 10, range: 3, cargo: 800 },
  cog:      { name: 'Когг', lvl: 3, cost: { wood: 1500, iron: 150, fur: 50 }, manh: 20, seats: 30, range: 6, cargo: 5000 },
  carrack:  { name: 'Каракка', lvl: 4, cost: { wood: 4000, iron: 500, fur: 150 }, manh: 60, seats: 80, range: 10, cargo: 15000 },
  caravel:  { name: 'Каравелла', lvl: 5, cost: { wood: 9000, iron: 1200, fur: 300 }, manh: 150, seats: 150, range: 99, cargo: 40000 },
};
const SHIP_QUEUE_MAX = 3;          // кораблей в очереди одной верфи
const VOYAGE_MIN_PER_DIST = 5;     // минут пути (туда-обратно) на единицу дальности — тестовый темп
const SEA_TRADE_K = 0.9;           // заморские купцы платят 90% опорной цены (казна — только 70%)
const SEA_TRADE_DIST = 4;          // до заморского рынка
const SEA_TRADE_CAP_G = 30_000_000; // лимит заморской торговли на игрока в сутки
// Морские цели — только на кораблях: нужна дальность (min range флота ≥ dist) и места под весь отряд.
const SEA_CAMPS = [
  { id: 's1', name: 'Отмель контрабандистов', dist: 1, def: 15, loot: { food: 150, fur: 30 } },
  { id: 's2', name: 'Пиратская бухта', dist: 3, def: 150, loot: { food: 1500, fur: 300, iron: 80 } },
  { id: 's3', name: 'Остров Чёрного флага', dist: 6, def: 700, loot: { iron: 500, wood: 3000, coal: 1500 } },
  { id: 's4', name: 'Форт корсаров', dist: 10, def: 2500, loot: { iron: 1500, steel: 150, sulfur: 600, saltpeter: 600 } },
  { id: 's5', name: 'Затерянный архипелаг', dist: 20, def: 6000, loot: { steel: 500, powder: 400, iron: 2500 }   /* Олег 11.11: нефти вне Кагуна нет (было oil: 100) */ },
];

// Работы. Выработка в час на 1 работника. need — постройка на участке; res — ресурс участка (основной или второй).
export const JOBS = {
  // Носильщики сырья (Олег 07.10): жители приносят главный ресурс своего региона, по HAUL_PER_H в час на человека.
  // Работа доступна только в своём регионе; телеги и железная дорога умножают её (transportK).
  wood:      { name: 'Носят брёвна', out: { logs: HAUL_PER_H }, region: 'bor' },
  farm:      { name: 'Носят зерно', out: { grain: HAUL_PER_H }, region: 'niva' },
  iron:      { name: 'Носят руду', out: { ore: HAUL_PER_H }, region: 'kryazh' },
  stone:     { name: 'Камень', out: { stone: HAUL_PER_H }, resBonus: { ore: 2 } },
  hunt:      { name: 'Охота', res: 'fur', out: { food: 200, fur: 40 } },
  fish:      { name: 'Рыбалка', res: 'water', coastAlt: 'shipyard', out: { food: 400 } },   // на любом берегу с верфью
  coal:      { name: 'Уголь', need: 'mine', out: { coal: 240 } },
  sulfur:    { name: 'Сера', need: 'mine', out: { sulfur: 60 } },
  saltpeter: { name: 'Селитра', need: 'mine', out: { saltpeter: 60 }, needAlt: 'barn' },
  powder:    { name: 'Порох', need: 'powdermill', out: { powder: 20 }, inp: { saltpeter: 40, sulfur: 20, coal: 20 } },
  steel:     { name: 'Сталь', need: 'foundry', out: { steel: 10 }, inp: { iron: 20, coal: 30 } },
  oil:       { name: 'Нефть', need: 'oilpump', out: { oil: 10 }, inp: { coal: 30 }, max: 1 },
  refine:    { name: 'Переработка нефти', need: 'refinery', out: { mazut: 2, kerosene: 2, gasoline: 1 }, inp: { oil: 5 }, max: 2 },
  build:     { name: 'Стройка', out: {} },
  ship:      { name: 'Корабелы', need: 'shipyard', out: {} },   // ускоряют постройку кораблей на верфи участка
};
const EXTRACT = new Set(['wood', 'stone', 'hunt', 'fish', 'iron', 'coal', 'sulfur', 'saltpeter']);

// Армия. crownA — цена найма; up — содержание в час; atk/def — сила; ammo — расход за бой (на юнита).
export const UNITS = {
  militia:   { name: 'Ополченец', era: 1, crownA: 20_000, up: { food: 5 }, atk: 10, def: 10, carry: 50 },
  archer:    { name: 'Лучник', era: 1, crownA: 30_000, up: { food: 6 }, atk: 14, def: 9, carry: 40 },
  knight:    { name: 'Рыцарь', era: 1, crownA: 100_000, upCrownA: 500, up: { food: 10 }, atk: 45, def: 40, carry: 100, need: 'fort' },
  musketeer: { name: 'Мушкетёр', era: 2, crownA: 150_000, up: { food: 6 }, atk: 42, def: 24, carry: 40, ammo: { powder: 1 }, dry: 0.2 },
  cannon:    { name: 'Пушка', era: 2, crownA: 800_000, cost: { iron: 100 }, up: {}, atk: 30, def: 15, siege: 3, carry: 0, ammo: { powder: 20 }, dry: 0 },
  steamram:  { name: 'Паровой таран', era: 3, crownA: 2_000_000, up: { coal: 20 }, atk: 5, def: 30, ram: true, carry: 0 },
  armoredcar:{ name: 'Броневик', era: 4, crownA: 8_000_000, up: { mazut: 5 }, atk: 260, def: 200, carry: 300, fuel: 'mazut' },
};

export const ERAS = {
  2: { name: 'Порох', ton: 1, req: ['fort', 'mine'] },
  3: { name: 'Пар', ton: 3, req: ['castle2', 'foundry'] },
  4: { name: 'Нефть', ton: 5, req: ['castle2'], oil: true },
};

// Разбойничьи лагеря — цели для набегов, пока живых лордов мало (тест). Возрождаются через час.
const CAMPS = [
  { id: 'c1', name: 'Лагерь мародёров', def: 120, loot: { wood: 600, stone: 400, food: 800 } },
  { id: 'c2', name: 'Логово браконьеров', def: 350, loot: { fur: 300, food: 1500, iron: 60 } },
  { id: 'c3', name: 'Форт дезертиров', def: 900, loot: { iron: 300, stone: 3000, wood: 2000 } },
  { id: 'c4', name: 'Шахта гоблинов', def: 2200, loot: { coal: 2000, sulfur: 400, saltpeter: 400 } },
  { id: 'c5', name: 'Цитадель Чёрного барона', def: 6000, loot: { steel: 200, iron: 1500, powder: 300 } },
];

const PACKS = {
  hutor: { name: 'Хутор', tier: 'hutor', builds: ['townhall', 'hut'], units: {}, res: { wood: 300, stone: 200, food: 500 } },
  nadel: { name: 'Надел', tier: 'nadel', builds: ['townhall', 'hut', 'fort'], units: { militia: 5 }, res: { wood: 800, stone: 600, food: 1500 } },
  barony: { name: 'Баронство', tier: 'nadel', builds: ['townhall', 'hut', 'stonehouse', 'fort', 'walls'], units: { militia: 10 }, res: { wood: 2000, stone: 2000, food: 3000, iron: 200 } },
};

// ═══════════════════════ УЧАСТКИ (та же генерация, что у клиента land-parcels.ts) ═══════════════════════
const RES_W = [['forest', 30], ['ore', 24], ['fur', 18], ['water', 18], ['rich', 10]];
function genParcels() {
  let s = 20260929;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < LAND_N; i++) { rnd(); rnd(); rnd(); rnd(); }   // семена Вороного (как в клиенте)
  const out = [];
  for (let i = 0; i < LAND_N; i++) {
    let t = rnd() * 100, res = 'forest';
    for (const [k, w] of RES_W) { if (t < w) { res = k; break; } t -= w; }
    let res2 = null;
    if (rnd() < 0.45) { const o = RES_W[Math.floor(rnd() * RES_W.length)][0]; if (o !== res) res2 = o; }
    const rich = 1 + Math.floor(rnd() * 5);
    out.push({ id: i, res, res2, rich });
  }
  // Тип земли по богатству: 1–2 хутор, 3–4 надел, 5 — графство (первые 30 по номеру, остальные «пятёрки» — наделы).
  let counties = 0;
  for (const p of out) {
    if (p.rich >= 5 && counties < TIERS.county.cap) { p.tier = 'county'; counties++; }
    else p.tier = p.rich >= 3 ? 'nadel' : 'hutor';
    // Тестовые нефтяные жилы (MiningCrown API пока нет): детерминированно, ~25% наделов/графств.
    p.oilChance = p.tier === 'hutor' ? 0 : NL.OIL_VEIN_CHANCE;
    // Материк задаёт край (Олег 07.10: три материка людей, у каждого свой главный ресурс, и Кагун без земли).
    // На Кагуне и острове экономика старых участков считается по ресурсу гектара, как раньше.
    p.cont = NL_GEO.region[p.id] || '';
    p.dom = NL_GEO.dom[p.id] >= 0 ? NL_GEO.dom[p.id] : -1;
    p.region = REGIONS[p.cont] ? p.cont : regionOfRes(p.res);
  }
  return out;
}
const PARCELS = genParcels();
// Остров Нубов (Олег 07.10): ничья земля, ни к одному материку не относится — не продаётся и не заселяется.
const isIsle = (pid) => !!PARCELS[pid] && PARCELS[pid].cont === 'isle';
// Владения (Олег 07.10: «землю увеличить, количество уменьшить, она очень дорогая; кто не может купить — селится
// на земле лорда и платит оброк»). Владение — несколько соседних гектаров одного материка, продаётся целиком за Gold.
const CONT_NAME = { bor: 'Лабия', niva: 'Солярия', kryazh: 'Понтолас', kagun: 'Кагун', isle: 'Остров Нубов' };
const DOM_PRICE = { 0: 0, 1: 1_500_000_000, 2: 1_000_000_000, 3: 800_000_000 };   // Олег 08.10: 1,5 млрд / 1 млрд / 800 млн Gold   // у центрального месторождения дороже
const DOM_TIER_NAME = { 0: 'Королевское месторождение', 1: 'У месторождения', 2: 'Срединные земли', 3: 'Окраина' };
// Сырьё берут в королевском месторождении в центре материка: чем ближе владение к центру, тем короче путь носильщиков.
const HAUL_TIER = { 0: 1.6, 1: 1.5, 2: 1.25, 3: 1 };
const haulK = (pid) => { const d = PARCELS[pid] && PARCELS[pid].dom >= 0 ? NL_GEO.domains[PARCELS[pid].dom] : null; return d ? HAUL_TIER[d.tier] || 1 : 1; };
const KING_TAX = 50, TAX_DEF = 10, TAX_MIN = 1, TAX_MAX = 70;   // Дрон 01.11: земля короля 50%, лорд 1–70%             // оброк, % готового ресурса поселенца
// Дрон 28.10: цены и пояса владений как в пресейле (public/lands.json, схема Олега 26.10): у каждого владения своя цена,
// пояс 1 — граничит с месторождением, 3 — окраина. Формат: id: [пояс, цена в Gold].
import { sgShopStopped, sgShopTester, sgPriceC } from './sg-shop.mjs';   // LAND-SHOP 09.11; SG-THREE 09.11: + тестер, цена
import { sgcOn, sgcHit } from './sg-combat.mjs';   // SG-THREE 09.11: проверка боя в /nl/shop-probe
import { landInit, landOps, landHook, landShopOn } from './sg-land.mjs';   // LAND-SHOP 09.11: владения в Оружейной за CROWN / TON / голду 1.0 (реестр — 46)
const DOM_PRESALE = {"0":[0,0],"1":[1,1350000000],"2":[1,1250000000],"3":[1,1100000000],"4":[1,1350000000],"5":[1,1200000000],"6":[1,1250000000],"7":[1,1400000000],"8":[3,950000000],"9":[3,950000000],"10":[0,0],"11":[1,1200000000],"12":[1,1300000000],"13":[1,1300000000],"14":[3,950000000],"15":[1,1300000000],"16":[1,1350000000],"17":[3,1050000000],"18":[3,1000000000],"19":[3,950000000],"20":[0,0],"21":[1,1400000000],"22":[1,1500000000],"23":[1,1400000000],"24":[3,800000000],"25":[1,1250000000],"26":[1,1250000000],"27":[3,850000000],"28":[3,1150000000]};
for (const d of NL_GEO.domains) if (DOM_PRESALE[d.id]) { d.tier = DOM_PRESALE[d.id][0]; d.price = DOM_PRESALE[d.id][1]; }
const DOMAINS = NL_GEO.domains.map((d) => ({ ...d, price: d.price ?? DOM_PRICE[d.tier], pids: PARCELS.filter((p) => p.dom === d.id).map((p) => p.id) }));
const domOwner = (dom) => (dom >= 0 && S.domains[dom] ? S.domains[dom].o : null);
// Гектары одного владения у его хозяина — одно хозяйство: ратуша одна на всё владение.
const sameEstate = (a, b, id) => a === b || (!!id && PARCELS[a] && PARCELS[b] && PARCELS[a].dom >= 0 && PARCELS[a].dom === PARCELS[b].dom && domOwner(PARCELS[a].dom) === id);
// Оброк с участка: кому и сколько процентов отдаёт поселенец (null — земля своя).
function rentOf(p, pid) {
  const l = S.land[pid]; if (l && l.o === p.id) return null;
  if (!l) return { to: null, pct: KING_TAX };                                   // земля короля
  const d = PARCELS[pid].dom, dm = d >= 0 ? S.domains[d] : null;
  return { to: l.o, pct: dm && dm.o === l.o ? (dm.tax || TAX_DEF) : (l.tax || TAX_DEF) };
}
const DOM_RENAME_CROWN_A = 10000;   // Дрон 02.11: вторая и дальше переименовки владения
function domainView(d) {
  const st = S.domains[d.id] || null;
  // SETL-CNT 03.12 (Дрон ← Дмитрий): поселенец — и тот, чей дом здесь, и тот, у кого здесь осталась постройка (она платит оброк, rentOf по b.pid)
  const setl = new Set(); for (const id in S.players) { const h = S.players[id].home; if (h && h.pid >= 0 && PARCELS[h.pid] && PARCELS[h.pid].dom === d.id) setl.add(id); }
  // SETL-CNT2 06.12 (Дрон ← Дмитрий: «пишет 6, а по факту 4»): virt-постройки — зеркало поместья из мира (syncHome). После
  // переезда поместья на другой гектар они остаются на старом призраками (дом уже в другом владении, а Ратуша, шахта и сруб — тут).
  // Призрак поселенцем не делает: virt считается только на гектаре, где дом игрока сейчас; постройка не virt — как раньше.
  for (const b of S.buildings) if (b && b.done && S.players[b.o] && PARCELS[b.pid] && PARCELS[b.pid].dom === d.id && (!b.virt || homePid(S.players[b.o]) === b.pid)) setl.add(b.o);
  if (st) setl.delete(st.o); const settlers = setl.size;
  return { id: d.id, name: (st && st.nm) || d.name, renames: st ? (st.rn || 0) : 0, region: d.region, regionName: CONT_NAME[d.region], dep: !!d.dep, haul: HAUL_TIER[d.tier] || 1, tier: d.tier, tierName: DOM_TIER_NAME[d.tier], n: d.n, coast: d.coast, price: d.price,
    free: d.pids.filter((pid) => !S.land[pid]).length, owner: st ? st.o : null, ownerName: st ? (S.players[st.o]?.name || 'Лорд') : null, tax: st ? (st.tax || TAX_DEF) : KING_TAX, settlers };
}
const TIER_TOTAL = { hutor: 0, nadel: 0, county: 0 };
for (const p of PARCELS) TIER_TOTAL[p.tier]++;

// ═══════════════════════ СОСТОЯНИЕ ═══════════════════════
let S = null, FILE = '', dirty = false, ctx = null;
const now = () => Date.now();
const H = 3_600_000;
const zeroRes = () => Object.fromEntries(RES.map((r) => [r, 0]));
const fmt = (n) => Math.round(n).toLocaleString('ru-RU');

function load() {
  try { S = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { S = null; }
  if (!S || S.v !== 1) {
    S = { v: 1, created: now(), season: { start: now(), n: 1 }, players: {}, land: {}, buildings: [], market: { orders: [], trades: [], seq: 1 },
      treasury: { crownA: NL.TREASURY_START, burnedCrownA: 0, burnedCrown: 0, fees: 0 }, births: { queue: [], certs: [], total: 0, acc: 0, day: '' },
      contracts: [], raids: [], camps: {}, oilVeins: 0, seq: 1 };
  }
  for (const k of ['players', 'land', 'camps', 'domains']) if (!S[k] || typeof S[k] !== 'object') S[k] = {};
  for (const k of ['buildings', 'contracts', 'raids']) if (!Array.isArray(S[k])) S[k] = [];
  { const T = S.treasury || (S.treasury = {}); if (T.gold !== undefined) { if (T.crownA === undefined) T.crownA = T.gold; delete T.gold; } if (T.burnedGold !== undefined) { if (T.burnedCrownA === undefined) T.burnedCrownA = T.burnedGold; delete T.burnedGold; } }   // CE-NOGOLD2: старые ключи казны
  for (const k in S.players) { const p = S.players[k]; if (p && p.gold !== undefined) { if (p.crownA === undefined) p.crownA = p.gold; delete p.gold; } }   // CE-NOGOLD2
  for (const k in S.players) { try { ceBindCrownA(S.players[k]); } catch (_) {} }   // CE-NL
}
function save() { dirty = true; }
function flush() {
  if (!dirty || !S) return;
  try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(S)); fs.renameSync(FILE + '.tmp', FILE); dirty = false; }
  catch (e) { console.error('[nl] save', e && e.message); }
}
const nid = (p) => p + (S.seq++).toString(36);

const ZBT_START_CROWN = Math.max(0, Number(process.env.ZBT_START_CROWN ?? 0) || 0);   // релиз 31.10.2026: стартовых виртуальных CROWN нет (было 300 в закрытой бете), CROWN добывается с монстров;   // Claude 16.10 (Алексей, разбор Олега)
// CE-NL: в режиме CROWN золото NL (p.crownA) — это счёт CROWN игрока в центах (1 = 0,01 CROWN = 1 старая голда). Старое число (legacy) игнорируется и не начисляется.
function ceBindCrownA(p) {
  const d0 = Object.getOwnPropertyDescriptor(p, 'crownA'); if (d0 && d0.get) return;
  let legacy = Number(p.crownA) || 0;
  const eng = () => { const ce = ctx && ctx.ce && ctx.ce(); return ce && ce.on(p.id) ? ce : null; };
  Object.defineProperty(p, 'crownA', { enumerable: true, configurable: true,
    get() { const ce = eng(); return ce ? ce.nlCents(p.id) : legacy; },
    set(v) {
      const ce = eng(); if (!ce) { legacy = Number(v) || 0; return; }
      const dlt = Math.round((Number(v) || 0) - ce.nlCents(p.id));
      if (dlt < 0) ce.nlSpendC(p.id, -dlt, 'nl'); else if (dlt > 0) ce.nlCreditC(p.id, dlt, 'nl_income');
    } });
}
function player(id, name) {
  let p = S.players[id];
  if (!p) {
    // ЗБТ: игрок начинает с нуля (всё зарабатывает сам); тестовый старт — только разработчикам.
    const dev = !!(ctx && ctx.isAdmin && ctx.isAdmin(id));
    p = S.players[id] = { id, name: name || 'Лорд', crownA: dev ? NL.START_CROWN_A : 0, crown: dev ? NL.START_CROWN : 0, res: zeroRes(), units: {}, era: 1,
      workers: {}, free: 0, created: now(), lastTick: now(), shieldUntil: 0, pack: null,
      dep: { hour: 0, got: {} }, faucetTs: 0, npcDay: '', npcSold: 0, log: [], raidTs: 0, attackedBy: {}, debt: 0, citizen: true };
    plog(p, dev ? `Добро пожаловать в Новые Земли! Тестовый старт: ${fmt(NL.START_CROWN_A)} G и ${NL.START_CROWN} CROWN.` : 'Добро пожаловать в Новые Земли! Вы начинаете с нуля: ресурсы добываются на Острове Нубов и на материке.');
    save();
  }
  ceBindCrownA(p);   // CE-NL
  if (name && p.name !== name) { p.name = String(name).slice(0, 24); save(); }
  // Claude 16.10 (Алексей, разбор Олега): стартовые виртуальные CROWN игрокам беты (один раз, и уже зашедшим); при запуске настоящего CROWN обнулить
  if (!p.crownStart) { p.crownStart = 1; if (!(ctx && ctx.isAdmin && ctx.isAdmin(p.id))) { p.crown = (Number.isFinite(p.crown) ? p.crown : 0) + ZBT_START_CROWN; plog(p, `Стартовые ${ZBT_START_CROWN} CROWN беты (виртуальные).`); } save(); }
  twinGift(p);
  for (const r of RES) if (!Number.isFinite(p.res[r])) p.res[r] = 0;
  if (!p.ships) p.ships = {}; if (!Array.isArray(p.shipq)) p.shipq = []; if (!Array.isArray(p.voyages)) p.voyages = [];
  return p;
}
function plog(p, text) { p.log.unshift({ t: now(), text }); if (p.log.length > 60) p.log.length = 60; }
const crownPrice = (ton) => Math.ceil(ton * NL.TON_CROWN);
const crownAOfTon = (ton) => Math.round(ton * NL.TON_CROWN_A);

// ── платные удобства ──
const isTester = (p) => !!(ctx && ctx.isAdmin && ctx.isAdmin(p.id));
const payFree = (p) => false;   // Дрон 03.11: «убрать всё бесплатное, будем покупать как все» — разработчики платят за всё (isTester остаётся только для доступа)
const perksOf = (p) => p.perks || (p.perks = {});
// Списать CROWN (половина сгорает). Тестеру — бесплатно. Возвращает null или ответ с ошибкой.
function chargeCrown(p, c) {
  if (!Number.isSafeInteger(c) || c <= 0) return { ok: false, error: 'bad_amount' };   // Claude 16.10 (Алексей, разбор Олега): сумма — только целое > 0: NaN, ноль, минус и дробь не дают бесплатно и не создают CROWN
  if (payFree(p)) return null;
  { const ce = ctx && ctx.ce && ctx.ce(); if (ce && ce.on(p.id)) { const r = ce.nlSpend(p.id, c, 'nl'); if (!r.ok) return { ok: false, error: 'no_crown', need: c }; S.treasury.burnedCrown += c * NL.BURN_CROWN; if (ctx.qev) { try { ctx.qev(p.id, { t: 'crown_spend', n: c }); } catch (_) {} } return null; } }   // CE-CROWN: включённому — со счёта CROWN
  if (!(p.crown >= c)) return { ok: false, error: 'no_crown', need: c };   // Claude 16.10: и при испорченном p.crown (NaN) — отказ
  p.crown -= c; S.treasury.burnedCrown += c * NL.BURN_CROWN;
  if (ctx && ctx.qev) { try { ctx.qev(p.id, { t: 'crown_spend', n: c }); } catch (_) {} }   // Джарвис 17.10 (квесты): трата CROWN — в пул «капли» квестов
  return null;
}
// CE-SHOP: цены «Хозтоваров» и т.п. в золоте мира в режиме CROWN списываются CROWN со счёта (100 золота = 1 CROWN). null — режим выключен.
function ceCrownAPay(p, g, why) {
  const ce = ctx && ctx.ce && ctx.ce(); if (!(ce && ce.on(p.id))) return null;
  const r = ce.nlSpend(p.id, Math.ceil(g / 100), 'nl', 'shop:' + why + ':' + p.id + ':' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  return r && r.ok ? { ok: true } : { ok: false, error: 'no_crownA', need: g };
}
const ceMoney = (cp, g, p) => { if (!cp) return `${fmt(g)} G`; const rt = p ? cePegTxt(p, g) : null; return rt != null ? `${rt} CROWN` : `${fmt(Math.ceil(g / 100))} CROWN`; };   // CE-SHOP; CE-PEG: реальная сумма
const cePegTxt = (p, a) => { try { const ce = ctx && ctx.ce && ctx.ce(); if (ce && ce.on(p.id) && ce.pegText) return ce.pegText(a); } catch (_) {} return null; };   // CE-PEG: сообщения в реальных CROWN
const paidTxt = (p, c) => { if (payFree(p)) return 'бесплатно для тестера'; const rt = cePegTxt(p, c * 100); return rt != null ? `за ${rt} CROWN (половина сгорела)` : `за ${c} CROWN (${Math.round(c * NL.BURN_CROWN)} сгорело)`; };   // CE-PEG
// Олег 15.10: «Хозтовары» Оружейной за Gold мира. Олегу и Дрону бесплатно (тесты); 588645451 повозку получил ещё тестером 14.10.
const SHOP_STOP = true;   // Олег 07.11: магазин (Оружейная, Хозтовары, купола, двойник) на стопе — покупки не принимаем. Открыть — false (и в client/src/game.ts)
export const GOODS = { wagon: { crownA: 125000, name: 'Повозка' }, banner: { crownA: 75000, name: 'Баннер' }, cart2: { crownA: 1000000000, name: 'Телега 2 ур.' }, cart3: { crownA: 3000000000, name: 'Телега 3 ур.' }, sparrow: { crownA: 24000000, name: 'Воробей-разведчик' } /* CE-PACKSHOP: из пака Короля, 20 000 CROWN */ };   // Олег 21.10 (ночь): воробей-разведчик   // Олег 21.10 (вечер): телега 3 ур. дороже 1 и 2 ур.   // Олег 21.10: телега 2 ур. — для теста, остальным неподъёмно
const CART2_FREE = new Set([]);   // Дрон 03.11: разработчики тоже платят (было: владелец, Олег, Дрон)   // Олег 21.10: телега 2 ур. бесплатно владельцу, Олегу и Дрону
const GOODS_FREE = new Set([]);   // Дрон 03.11: было Олег, Дрон
const GOODS_GRANT = { '588645451': ['wagon'] };
// Олег 21.10 (ночь): воробья можно потерять (орёл съел), поэтому он не «вечный» даже у разработчиков: им покупка бесплатная, но её надо сделать
const SPARROW_FREE = new Set([]);   // Дрон 03.11: было владелец, Олег, Дрон
function goodsOf(id) {
  id = String(id); const p = S.players[id];
  return Object.keys(GOODS).filter((k) => (GOODS_FREE.has(id) && k !== 'sparrow') || ((k === 'cart2' || k === 'cart3') && CART2_FREE.has(id)) || (GOODS_GRANT[id] || []).includes(k) || !!(p && p.goods && p.goods[k]));
}
// Олег 26.10: купола в Хозтоварах — расходник: покупка продлевает shieldUntil (защита от набегов). Разработчикам бесплатно, как воробей.
// SG-CORE 09.11 (DESIGN §6): купола 0.10/0.19/0.27 GRAM, повозка 1.25, баннер 0.75, воробей 240, двойник 0.6/2.0/18
export const DOMES = { dome1: { crownA: 10000, h: 24, name: 'Малый купол' }, dome2: { crownA: 19000, h: 48, name: 'Средний купол' }, dome3: { crownA: 27000, h: 72, name: 'Городской купол' } };
export function nlHasGood(id, k) { return goodsOf(id).includes(k); }
// Олег 24.10: воробей-разведчик в подарок к королевскому паку — по одному на каждый оплаченный «Король». Выдаётся покупкой (p.goods),
// поэтому орёл может его съесть; новый придёт, только если у лорда есть ещё не «потраченный» королевский пак.
function sparrowPack(p) {
  const kings = (ctx.packsOf ? ctx.packsOf(p.id) : []).filter((x) => x === 'king').length;
  if (kings <= (p.sparrowPack || 0) || (p.goods && p.goods.sparrow) || goodsOf(p.id).includes('sparrow')) return;
  (p.goods || (p.goods = {})).sparrow = now(); p.sparrowPack = (p.sparrowPack || 0) + 1; save();
  plog(p, '🐦 Воробей-разведчик — подарок к королевскому паку. Поставьте его в слот. Осторожно: в полёте рядом с орлом воробья могут схватить.');
}
// Олег 21.10: подписка на «Двойника» в магазине (вкладка «Двойник»). Двойник работает, пока лорд не в сети (twin.mjs):
// в 4 раза медленнее человека на недельной, месячная ×1.25 к качеству, годовая ×1.5. Стройка и серьёзные задания — только сам лорд.
// Цены за Gold мира: неделя 10 000; месяц (30 дн.) ~в 1.5 раза дешевле недели в пересчёте на день; год (365 дн.) — вдвое дешевле.
export const TWIN_PLANS = {
  week: { crownA: 60000, days: 7, work: 0.25, name: 'Двойник на неделю' },
  month: { crownA: 200000, days: 30, work: 0.3125, name: 'Двойник на месяц' },
  year: { crownA: 1800000, days: 365, work: 0.375, name: 'Двойник на год' },
};
const TWIN_RANK = { week: 1, month: 2, year: 3 };
// Олег 24.10: подарок беты — каждому лорду ЗБТ один раз «Двойник на неделю», как купленный (зашедшим раньше — при запуске сервера).
// Лучший действующий тариф не трогаем; та же неделя — продлевается на 7 дней. Новым лордам — до TWIN_GIFT_TILL.
const TWIN_GIFT_TILL = Date.UTC(2026, 10, 8);
function twinGift(p) {   // Дрон 31.10 (вечер): подарок беты вернули всем до TWIN_GIFT_TILL (08.11), купленный не трогаем
  const t = now();
  if (!p || p.twinGift2 || t > TWIN_GIFT_TILL) return;
  const cur = twinOf(p, t);
  if (cur && !(p.twin && p.twin.gift) && cur.until >= TWIN_GIFT_TILL) { p.twinGift2 = t; save(); return; }
  p.twinGift2 = t;
  if (!cur || (p.twin && p.twin.gift)) p.twin = { tier: 'week', until: TWIN_GIFT_TILL, at: t, gift: 1 };
  else p.twin.until = TWIN_GIFT_TILL;
  plog(p, '🪞 Подарок беты вернули: двойник снова работает бесплатно до 08.11. Пока вы не в сети, он собирает сырьё и бьётся с чудовищами.');
  save();
  save();
}
function twinOf(p, t = now()) { const w = p && p.twin; return w && TWIN_PLANS[w.tier] && w.until > t ? { tier: w.tier, until: w.until } : null; }
/** Действующие подписки на двойника: { id: тариф } — читает twin.mjs. */
export function nlTwinSubs() {
  const out = {}, t = now(); if (!S) return out;
  for (const id in S.players) { const w = twinOf(S.players[id], t); if (w) out[id] = w.tier; }
  return out;
}
// Олег 21.10: «Хозяйство» в «Стройке» — предметы мира за Gold, разработчикам бесплатно. Зовёт server.mjs (/kingdoms/decor); dry — только проверка.
export function nlPayCrownA(id, n, why, dry) {
  if (!S) return { ok: false, error: 'off' };
  if (!Number.isSafeInteger(n) || n <= 0) return { ok: false, error: 'bad_amount' };
  const p = player(String(id));
  if (payFree(p)) return { ok: true, crownA: p.crownA, free: true };
  if (!(p.crownA >= n)) return { ok: false, error: 'no_crownA', need: n };
  if (dry) return { ok: true, crownA: p.crownA };
  p.crownA -= n; S.treasury.crownA += n;
  plog(p, `🧺 ${why} — ${fmt(n)} G.`); save();
  return { ok: true, crownA: p.crownA };
}
// Джарвис 17.10 (квесты): виртуальный CROWN квестов и казны кланов (quests.mjs, clans.mjs). Только целое > 0, ключ операции
// (повтор с тем же ключом не проводится; последние 200 в p.qops), строка в журнале игрока. Выводов и переводов между игроками нет.
const qopsOf = (p) => (Array.isArray(p.qops) ? p.qops : (p.qops = []));
function qopNote(p, op) { const a = qopsOf(p); a.push(op); if (a.length > 200) a.splice(0, a.length - 200); }
const qopOk = (op) => typeof op === 'string' && /^[\w:|#.-]{4,128}$/.test(op);
/** Награда задания: +n виртуальных CROWN (пул «капли» и лимиты считает quests.mjs). */
export function nlQuestCrown(id, n, op) {
  { const ce = ctx && ctx.ce && ctx.ce(); if (ce && ce.on(id) && Number.isSafeInteger(n) && n > 0 && n <= 1000 && qopOk(op)) return ce.nlCredit(id, n, op, 'quest_crown'); }   // CE-CROWN
  const p = S && S.players[String(id)]; if (!p) return { ok: false, error: 'no_player' };
  if (!Number.isSafeInteger(n) || n <= 0 || n > 1000) return { ok: false, error: 'bad_amount' };
  if (!qopOk(op)) return { ok: false, error: 'bad_op' };
  if (qopsOf(p).includes(op)) return { ok: true, dup: 1, crown: p.crown };
  p.crown = (Number.isFinite(p.crown) ? p.crown : 0) + n; qopNote(p, op);
  plog(p, `📜 Награда задания: +${n} CROWN (виртуальные, тестовые, не выводятся).`); save();
  return { ok: true, crown: p.crown };
}
/** Олег 02.11: находка клада из Сундука кладоискателя (treasure.mjs): +n виртуальных CROWN, op — ключ места. */
export function nlTreasureCrown(id, n, op, g = 0) {   // Олег 02.11 (3): g — игровое золото вместе с CROWN
  { const ce = ctx && ctx.ce && ctx.ce(); if (ce && ce.on(id) && Number.isSafeInteger(n) && n > 0 && n <= 100 && Number.isSafeInteger(g) && g >= 0 && g <= 1_000_000 && qopOk(op)) { const r = ce.nlCredit(id, n, op, 'treasure', g); return { ...r, crownA: 0, ceGold: g }; } }   // CE-CROWN
  if (!S) return { ok: false, error: 'off' };
  if (!Number.isSafeInteger(n) || n <= 0 || n > 100) return { ok: false, error: 'bad_amount' };
  if (!Number.isSafeInteger(g) || g < 0 || g > 1_000_000) return { ok: false, error: 'bad_amount' };
  if (!qopOk(op)) return { ok: false, error: 'bad_op' };
  const p = player(String(id));
  if (qopsOf(p).includes(op)) return { ok: true, dup: 1, crown: p.crown, crownA: p.crownA };
  p.crown = (Number.isFinite(p.crown) ? p.crown : 0) + n; qopNote(p, op);
  if (g) p.crownA = (Number.isFinite(p.crownA) ? p.crownA : 0) + g;
  plog(p, `🗝 Клад: +${n} CROWN${g ? ` и +${fmt(g)} G` : ''}.`); save();
  return { ok: true, crown: p.crown, crownA: p.crownA };
}
/** Взнос в казну клана: снять n CROWN целиком (сжигание — при тратах казны, clans.mjs). */
export function nlCrownTake(id, n, op) {
  { const ce = ctx && ctx.ce && ctx.ce(); if (ce && ce.on(id) && Number.isSafeInteger(n) && n > 0 && n <= 100000 && qopOk(op)) { const r = ce.nlSpend(id, n, 'clan_treasury', 'nlt:' + op, true); return r.ok ? { ok: true, crown: ce.nlCrownOf(id), ...(r.dup ? { dup: 1 } : {}) } : { ok: false, error: 'no_crown', need: n }; } }   // CE-CROWN
  const p = S && S.players[String(id)]; if (!p) return { ok: false, error: 'no_crown', need: n };
  if (!Number.isSafeInteger(n) || n <= 0 || n > 100000) return { ok: false, error: 'bad_amount' };
  if (!qopOk(op)) return { ok: false, error: 'bad_op' };
  if (qopsOf(p).includes(op)) return { ok: true, dup: 1, crown: p.crown };
  if (!(p.crown >= n)) return { ok: false, error: 'no_crown', need: n };
  p.crown -= n; qopNote(p, op);
  plog(p, `🛡 В казну клана: −${n} CROWN.`); save();
  return { ok: true, crown: p.crown };
}
/** CORPSE-SCR 11.11 (Дрон): снять из сумки до n свитков заточки (Infinity — все; склад bpWh не трогается). { n, m } — сколько и каких (ключ → шт). */
export function nlBpTake(id, n) {
  const p = S && S.players[String(id)], bp = p && p.sgGoods && p.sgGoods.bp;
  if (!bp || typeof bp !== 'object') return { n: 0, m: {} };
  let left = n === Infinity ? Infinity : Math.max(0, Math.floor(Number(n) || 0)), got = 0;
  const m = {};
  for (const k of Object.keys(bp).sort((a, b) => (a === 'U' ? -1 : b === 'U' ? 1 : 0))) {
    if (!(left > 0)) break;
    const have = Math.floor(Number(bp[k]) || 0);
    if (!(have > 0)) continue;
    const a = Math.min(have, left);
    bp[k] = have - a; if (!bp[k]) delete bp[k];
    m[k] = a; got += a; left -= a;
  }
  if (got) save();
  return { n: got, m };
}
/** CORPSE-SCR 11.11: положить в сумку свитки { ключ: шт } (подняли с земли). Сколько положено (0 — нет профиля). */
export function nlBpGive(id, m) {
  const p = S && S.players[String(id)];
  if (!p) return 0;
  const g = p.sgGoods && typeof p.sgGoods === 'object' ? p.sgGoods : (p.sgGoods = {});
  g.bp = g.bp && typeof g.bp === 'object' ? g.bp : {};
  let n = 0;
  for (const k of Object.keys(m || {})) { const a = Math.floor(Number(m[k]) || 0); if (a > 0 && a < 1e5 && /^(U|[DCBA][1-9][0-9]?)$/.test(k)) { g.bp[k] = (Math.floor(Number(g.bp[k])) || 0) + a; n += a; } }
  if (n) save();
  return n;
}
/** CE-CROWN: перенос виртуальных CROWN мира на счёт CROWN при включении (один раз). */
export function nlTakeCrown(id) { const p = S && S.players[String(id)]; if (!p || !(p.crown > 0)) return 0; const n = Math.floor(p.crown); p.crown = 0; plog(p, `👑 ${n} CROWN мира перенесены на ваш счёт CROWN.`); save(); return n; }
/** Дрон 06.11: запись в «📖 Журнал» лорда (сводка двойника за отсутствие). */
export function nlLog(id, text) { const p = S && S.players[String(id)]; if (!p || !Array.isArray(p.log) || !text) return false; plog(p, String(text).slice(0, 400)); save(); return true; }
export function nlCrownOf(id) { { const ce = ctx && ctx.ce && ctx.ce(); if (ce && ce.on(id)) return ce.nlCrownOf(id); }   // CE-CROWN
  const p = S && S.players[String(id)]; return p && Number.isFinite(p.crown) ? p.crown : 0; }
/** Сжечь CROWN (половина траты казны клана). */
export function nlCrownBurn(n) { if (!S || !(Number(n) > 0)) return; S.treasury.burnedCrown += Number(n); save(); }
// Доля отрезка [t0, t], когда жители были под присмотром: лорд в игре сейчас или действовал управляющий.
function supervisedFrac(p, t0, t) {
  if (t - (p.seenTs || 0) < SEEN_MS) return 1;
  const st = perksOf(p).stewardUntil || 0;
  return t > t0 ? Math.max(0, Math.min(1, (st - t0) / (t - t0))) : (st > t ? 1 : 0);
}
const supK = (frac) => SUP_OFF + (SUP_ON - SUP_OFF) * frac;
const buildSlots = (p) => BUILD_SLOTS + (perksOf(p).slot3 ? 1 : 0) + (perksOf(p).slot4 ? 1 : 0);
const busyBuilds = (p) => S.buildings.filter((b) => b.o === p.id && (!b.done || b.up) && b.kind !== 'railway').length;

// ── земля ──
function myParcels(id) { const out = []; for (const k in S.land) if (S.land[k].o === id) out.push(Number(k)); return out; }
// Поселенец (Олег 04.10 / 07.10): у кого нет своей земли, живёт на участке своей Ратуши (поместье) — на земле короля
// или лорда — и строит там же. Участок поместья сообщает клиент (p.home.pid); налог с добычи берёт само поместье.
const homePid = (p) => (p.home && p.home.pid >= 0 && p.home.pid < LAND_N ? p.home.pid : -1);
const canUse = (p, pid) => (S.land[pid] && S.land[pid].o === p.id) || homePid(p) === pid;
function usableParcels(p) { const out = myParcels(p.id), h = homePid(p); if (h >= 0 && !out.includes(h)) out.push(h); return out; }
const tierOf = (pid) => (S.land[pid] ? S.land[pid].tier : 'hutor');   // у поселенца на чужой земле — права хутора
const thLvl = (pid, id) => { const b = S.buildings.find((x) => sameEstate(x.pid, pid, id) && x.kind === 'townhall' && x.done && (!id || x.o === id)); return b ? (b.lvl || 1) : 0; };
const transportK = (pid, id) => { const l = thLvl(pid, id); return l >= 5 ? RAIL_K : l >= 3 ? CART_K : 1; };
const buildCost = (kind, pid) => (LEVELS[kind] ? levelCost(kind, 1, PARCELS[pid].region) : BUILDS[kind].cost);
function parcelWorkerCap(p, pid) {
  let h = 0;
  for (const b of S.buildings) if (b.o === p.id && b.pid === pid && b.done) h += b.kind === 'hut' ? LEVELS.hut.house[Math.min(b.lvl || 1, LEVELS.hut.max)] : (BUILDS[b.kind].house || 0);
  return Math.max(TIERS[tierOf(pid)].maxW, h);
}
const prodRate = (b) => (LEVELS[b.kind] && LEVELS[b.kind].rate ? LEVELS[b.kind].rate[Math.min(b.lvl || 1, LEVELS[b.kind].max)] : 0);
function tierPriceTon(tier) {
  let sold = 0; for (const k in S.land) if (PARCELS[k] && PARCELS[k].tier === tier) sold++;
  const steps = Math.floor((sold / Math.max(1, TIER_TOTAL[tier])) * 10);
  return TIERS[tier].ton * Math.pow(1.1, steps);
}
function parcelView(pid) {
  const p = PARCELS[pid], l = S.land[pid];
  const tier = p.tier, ton = l ? l.ton : tierPriceTon(tier);
  const dm = p.dom >= 0 ? DOMAINS[p.dom] : null;
  return { id: pid, res: p.res, res2: p.res2, rich: p.rich, region: p.region, regionName: REGIONS[p.region].name, cont: p.cont, contName: CONT_NAME[p.cont] || '', domain: dm ? domainView(dm) : null, tier, tierName: TIERS[tier].name, ton: +ton.toFixed(3), crown: crownPrice(ton),
    owner: l ? l.o : null, ownerName: l ? (S.players[l.o]?.name || 'Лорд') : null, oil: !!(l && l.oil), debtDays: l ? overdueDays(l) : 0, coast: isCoast(pid) };
}
function overdueDays(l) { return l.overdueSince ? (now() - l.overdueSince) / (24 * H) : 0; }
function syncLandToWorld(pid) {
  // Владение видно в 3D: границы/пилюля участка берут owners из мира королевств (/kingdoms/pos → land).
  const l = S.land[pid];
  try { if (l) ctx.setLandOwner(pid, { o: l.o, n: S.players[l.o]?.name || 'Лорд', ts: l.ts, price: crownAOfTon(l.ton) }); else ctx.setLandOwner(pid, null); } catch (_) {}
}

// ── постройки ──
function parcelBuilds(pid, doneOnly = true) { return S.buildings.filter((b) => b.pid === pid && (!doneOnly || b.done)); }
function hasBuild(pid, kind) { return S.buildings.some((b) => b.pid === pid && b.kind === kind && b.done && !b.up); }   // на время улучшения здание не работает
function countBuild(id, kind) { let n = 0; for (const b of S.buildings) if (b.o === id && b.kind === kind && b.done) n++; return n; }
function housing(id) {
  let h = 0;
  for (const b of S.buildings) {
    if (b.o !== id || !b.done) continue;
    if (b.kind === 'hut') h += LEVELS.hut.house[Math.min(b.lvl || 1, LEVELS.hut.max)];   // дом растёт с уровнем: 2, 3, 5, 8, 12 жителей
    else if (BUILDS[b.kind].house) h += BUILDS[b.kind].house;
  }
  return h;
}
function workersTotal(p) { let n = 0; for (const k in p.workers) for (const j in p.workers[k]) n += p.workers[k][j] || 0; return n; }
function workersOn(p, pid) { let n = 0; const w = p.workers[pid] || {}; for (const j in w) n += w[j] || 0; return n; }
function railSegs(id) { return countBuild(id, 'railway'); }
function unitCap(id) { return 20 + 50 * countBuild(id, 'fort') + 150 * countBuild(id, 'castle2') + 400 * countBuild(id, 'citadel'); }
function unitsTotal(p) { let n = 0; for (const k in p.units) n += p.units[k] || 0; return n; }

function canPay(p, cost) { for (const r in cost) if ((p.res[r] || 0) < cost[r]) return r; return null; }
function pay(p, cost) { for (const r in cost) p.res[r] -= cost[r]; }

// ── оценка имущества (для купола новичка и рейтинга) ──
function worth(p) {
  let v = p.crownA; for (const r of RES) v += (p.res[r] || 0) * REF_PRICE[r];
  for (const k in p.units) v += (p.units[k] || 0) * UNITS[k].crownA;
  for (const pid of myParcels(p.id)) v += crownAOfTon(S.land[pid].ton);
  for (const b of S.buildings) if (b.o === p.id && b.done) { const c = BUILDS[b.kind].cost; for (const r in c) v += c[r] * REF_PRICE[r]; }
  return v;
}
function power(p, mode) {
  let a = 0, d = 0;
  for (const k in p.units) {
    const n = p.units[k] || 0; if (!n) continue; const u = UNITS[k];
    const fuelOk = !u.fuel || (p.res[u.fuel] || 0) > 0;
    a += n * (fuelOk ? u.atk : 0); d += n * (fuelOk ? u.def : 0);
  }
  return mode === 'atk' ? a : d;
}
function defenseMult(p, vsCannon) {
  let m = 1;
  for (const pid of myParcels(p.id)) for (const b of parcelBuilds(pid)) { const df = BUILDS[b.kind].def; if (df && df > m) m = df; }
  const walls = countBuild(p.id, 'walls') > 0, bast = countBuild(p.id, 'bastion') > 0;
  if (bast) m *= vsCannon ? 2.5 : 1.6; else if (walls) m *= vsCannon ? 1.1 : 1.5;
  let maxDebt = 0; for (const pid of myParcels(p.id)) maxDebt = Math.max(maxDebt, overdueDays(S.land[pid]));
  if (maxDebt > NL.OVERDUE_WEAK_DAYS) m *= 0.6;
  return m;
}

// ═══════════════════════ ТИК: производство, содержание, налоги, стройка, рождения ═══════════════════════
function tickPlayer(p, t) {
  const dtH = Math.min(24, Math.max(0, (t - (p.lastTick || t)) / H));
  p.lastTick = t;
  if (dtH <= 0) return;
  // 1) зарплата наёмных NPC. С 07.10 жители своих домов работают без жалованья (их кормит поместье),
  //    платить нужно только за тех, кого больше, чем жилья, — а assign такого не допускает.
  const hired = Math.max(0, workersTotal(p) - Math.max(p.free || 0, housing(p.id)));
  if (hired > 0) {
    const due = hired * NL.WAGE_NPC * dtH;
    if (p.crownA >= due) { p.crownA -= due; S.treasury.crownA += due; }
    else { // денег нет — наёмные уходят (снимаем с работ по очереди)
      const canKeep = Math.floor((p.crownA / (NL.WAGE_NPC * dtH)) || 0) + (p.free || 0);
      S.treasury.crownA += p.crownA; p.crownA = 0; trimWorkers(p, canKeep);
      plog(p, '⚠️ Не хватило Gold на зарплату — часть наёмных работников ушла.');
    }
  }
  // 2) работы (присмотр: при лорде или управляющем жители работают втрое быстрее, чем без него)
  const sk = supK(supervisedFrac(p, t - dtH * H, t));
  const occ = occupationsOn(p.id, t);
  for (const pidS in p.workers) {
    const pid = Number(pidS), parcel = PARCELS[pid], land = S.land[pid];
    if (!parcel || !canUse(p, pid)) { delete p.workers[pidS]; continue; }   // своя земля или участок своего поместья
    const rk = 0.8 + 0.1 * parcel.rich;
    const w = p.workers[pidS];
    for (const j in w) {
      const n = w[j] || 0; if (!n || j === 'build' || j === 'ship') continue;
      const job = JOBS[j]; if (!job || !jobAllowed(p.id, pid, j)) continue;
      let k = n * dtH * sk;
      if (EXTRACT.has(j)) {
        k *= rk;
        if (job.resBonus) { const b = job.resBonus[parcel.res] || (parcel.res2 && job.resBonus[parcel.res2] ? (job.resBonus[parcel.res2] + 1) / 2 : 1); k *= b; }
      }
      if (job.region) k *= transportK(pid, p.id) * haulK(pid);   // телеги (ратуша 3 ур.) и железная дорога (ратуша 5 ур.)
      if (job.need === 'mine') k *= mineK(pid);
      if (j === 'wood' && hasBuild(pid, 'steamsaw')) {
        const coal = 20 * dtH; if ((p.res.coal || 0) >= coal) { p.res.coal -= coal; k *= 5; }
      }
      if (j === 'fish' && hasBuild(pid, 'shipyard')) k *= 2;
      if (job.inp) { // переработка: ограничена сырьём
        let lim = 1; for (const r in job.inp) lim = Math.min(lim, (p.res[r] || 0) / (job.inp[r] * k || 1));
        k *= Math.max(0, Math.min(1, lim));
        for (const r in job.inp) p.res[r] -= job.inp[r] * k;
      }
      let share = 1; // захваченная в набеге нефть: 50% выработки уходит захватчику
      const oc = (j === 'oil' || j === 'refine') && occ;
      if (oc) share = 0.5;
      for (const r in job.out) {
        const v = job.out[r] * k;
        p.res[r] += v * share;
        if (oc && S.players[oc.by]) S.players[oc.by].res[r] += v * (1 - share);
      }
    }
  }
  // 2а) переработка (Олег 07.10): своя лесопилка, мельница или шахта превращает сырьё со склада в готовый ресурс —
  //     не быстрее своей мощности по уровню. На время улучшения производство стоит.
  for (const b of S.buildings) {
    if (b.o !== p.id || !b.done || b.up) continue;
    const reg = PROD_OF[b.kind]; if (!reg) continue;
    const { raw, out } = REGIONS[reg], q = Math.min(p.res[raw] || 0, prodRate(b) * dtH);
    if (q <= 0) continue;
    p.res[raw] -= q;
    // оброк: поселенец на чужой земле отдаёт долю готового лорду владения, на земле короля — десятину в казну
    const rent = rentOf(p, b.pid), cut = rent ? q * rent.pct / 100 : 0;
    p.res[out] += q - cut;
    if (cut > 0) {
      const lord = rent.to ? S.players[rent.to] : null, g = cut * (REF_PRICE[out] || 0);
      if (lord) { lord.res[out] = (lord.res[out] || 0) + cut; lord.rentGot = (lord.rentGot || 0) + g; }
      p.rentPaid = (p.rentPaid || 0) + g;
    }
  }
  // 3) стройка
  for (const b of S.buildings) {
    if (b.o !== p.id || b.done) continue;
    const builders = 1 + ((p.workers[b.pid] || {}).build || 0);   // +1 — сам лорд с семьёй
    let rate = builders;
    if (hasBuild(b.pid, 'steamhammer')) { const coal = 30 * dtH; if ((p.res.coal || 0) >= coal) { p.res.coal -= coal; rate *= 2; } }
    b.prog = Math.min(b.manh, (b.prog || 0) + rate * dtH);
    if (b.prog >= b.manh - 1e-9) finishBuild(p, b);
  }
  // 3а) улучшение верфи/шахты: ровно сутки (Дрон 07.10), здание всё это время не работает
  for (const b of S.buildings) {
    if (b.o !== p.id || !b.done || !b.up) continue;
    if (!b.up.until) { b.up.t0 = t; b.up.until = t + UPGRADE_MS; }   // улучшение, начатое до 07.10
    b.up.prog = b.up.manh * Math.max(0, Math.min(1, 1 - (b.up.until - t) / UPGRADE_MS));
    if (t >= b.up.until) finishUpgrade(p, b);
  }
  // 3б) корабли на стапелях: на каждой верфи строится первый в очереди (+1 мастер верфи + корабелы)
  if (p.shipq && p.shipq.length) {
    const budget = {};   // человеко-часы верфи за этот шаг; остаток переходит на следующий корабль в очереди
    for (const q of p.shipq) {
      if (!(q.pid in budget)) budget[q.pid] = hasBuild(q.pid, 'shipyard') ? (1 + ((p.workers[q.pid] || {}).ship || 0)) * dtH : 0;
      const add = Math.min(budget[q.pid], q.manh - (q.prog || 0));
      q.prog = (q.prog || 0) + add; budget[q.pid] -= add;
    }
    for (const q of p.shipq.filter((x) => x.prog >= x.manh - 1e-9)) {
      p.ships[q.type] = (p.ships[q.type] || 0) + 1;
      plog(p, `⚓ Спущен на воду: ${SHIPS[q.type].name} (верфь участка №${q.pid + 1}).`);
    }
    p.shipq = p.shipq.filter((x) => x.prog < x.manh - 1e-9);
  }
  // 3в) возвращение из плаваний
  if (p.voyages && p.voyages.length) {
    for (const v of p.voyages.filter((x) => x.until <= t)) {
      for (const k in v.ships) p.ships[k] = (p.ships[k] || 0) + v.ships[k];
      if (v.kind === 'trade') {
        const g = Math.min(v.crownA, Math.max(0, S.treasury.crownA));
        p.crownA += g; S.treasury.crownA -= g;
        plog(p, `⛵ Флот вернулся из-за моря: продано ${fmt(v.qty)} ${rr(v.res)} за ${fmt(g)} G.`);
      } else plog(p, `⛵ Флот вернулся из похода на «${v.name}».`);
    }
    p.voyages = p.voyages.filter((x) => x.until > t);
  }
  // 4) содержание армии
  for (const k in p.units) {
    const n = p.units[k] || 0; if (!n) continue; const u = UNITS[k];
    let ok = true;
    for (const r in u.up) { const need = u.up[r] * n * dtH; if ((p.res[r] || 0) >= need) p.res[r] -= need; else { p.res[r] = 0; ok = false; } }
    if (u.upCrownA) { const g = u.upCrownA * n * dtH; if (p.crownA >= g) { p.crownA -= g; S.treasury.crownA += g; } else ok = false; }
    if (!ok && !u.fuel) { // голод/без жалования — дезертирство 10% в час
      const lost = Math.min(n, Math.ceil(n * 0.1 * dtH)); p.units[k] = n - lost;
      if (lost) plog(p, `⚠️ ${lost} × ${u.name} дезертировали: не хватает содержания.`);
    }
  }
  // 5) налог на землю (1%/нед, нефтяные — 2%)
  for (const pid of myParcels(p.id)) {
    const l = S.land[pid];
    const due = crownAOfTon(l.ton) * NL.TAX_WEEK * (l.oil ? 2 : 1) * (dtH / (24 * 7));
    l.debt = (l.debt || 0) + due;
    if (p.crownA >= l.debt) { p.crownA -= l.debt; S.treasury.crownA += l.debt; l.debt = 0; l.overdueSince = 0; }
    else if (l.debt > 1 && !l.overdueSince) { l.overdueSince = t; plog(p, `⚠️ Налог за участок №${pid + 1} не оплачен — пополните Gold, иначе стены ослабнут.`); }
  }
  for (const r of RES) if (p.res[r] < 1e-6) p.res[r] = 0;
}
function trimWorkers(p, keep) {
  let total = workersTotal(p);
  for (const pid in p.workers) for (const j in p.workers[pid]) {
    while (total > keep && p.workers[pid][j] > 0) { p.workers[pid][j]--; total--; }
  }
}
function jobAllowed(id, pid, j) {
  const job = JOBS[j], parcel = PARCELS[pid]; if (!job) return false;
  if (job.region && parcel.region !== job.region) return false;   // сырьё носят только в своём регионе
  if (job.res && parcel.res !== job.res && parcel.res2 !== job.res && !(job.coastAlt && isCoast(pid) && hasBuild(pid, job.coastAlt))) return false;
  if (job.need && !hasBuild(pid, job.need) && !(job.needAlt && hasBuild(pid, job.needAlt))) return false;
  if (j === 'oil' && !(S.land[pid] && S.land[pid].oil)) return false;
  return true;
}
// Берег: какие участки выходят к океану, знает клиент (геометрия планеты). Список один раз присылает
// клиент тестера (op coast_report) и он хранится на сервере; пока списка нет — верфи строить нельзя.
function isCoast(pid) { return !!(S.coast && S.coast[pid]); }
function mineK(pid) { const b = S.buildings.find((x) => x.pid === pid && x.kind === 'mine' && x.done && !x.up); return b ? 1 + 0.5 * ((b.lvl || 1) - 1) : 1; }
function shipyardLvl(pid) { const b = S.buildings.find((x) => x.pid === pid && x.kind === 'shipyard' && x.done && !x.up); return b ? (b.lvl || 1) : 0; }
function fleetOf(p, pick) { // проверить и собрать выбранные корабли: { ships, seats, cargo, range } или ошибка
  const ships = {}; let seats = 0, cargo = 0, range = 99, n = 0;
  for (const k in pick || {}) {
    const c = Math.floor(Number(pick[k]) || 0); if (!SHIPS[k] || c <= 0) continue;
    if ((p.ships[k] || 0) < c) return { error: 'no_ships' };
    ships[k] = c; n += c; seats += SHIPS[k].seats * c; cargo += SHIPS[k].cargo * c; range = Math.min(range, SHIPS[k].range);
  }
  if (!n) return { error: 'no_ships' };
  return { ships, seats, cargo, range };
}
function finishUpgrade(p, b) {
  b.lvl = (b.lvl || 1) + 1; delete b.up; delete b.fund; bldViewT = 0;
  if (b.kind === 'shipyard') { plog(p, `⚓ Судоверфь улучшена до уровня ${b.lvl} «${SHIPYARD[b.lvl].name}» (участок №${b.pid + 1}). Доступен корабль: ${SHIPS[SHIPYARD[b.lvl].ship].name}.`); return; }
  const L = LEVELS[b.kind], extra = L.rate ? ` Переработка ${fmt(L.rate[b.lvl])} в час.` : L.house ? ` Жителей: ${L.house[b.lvl]}.` : '';
  plog(p, `🏗️ ${BUILDS[b.kind].name}: уровень ${b.lvl} «${L.names[b.lvl]}» (участок №${b.pid + 1}).${extra}`);
}
function finishBuild(p, b) {
  b.done = true; b.doneTs = now();
  const def = BUILDS[b.kind];
  if ((b.kind === 'shipyard' || LEVELS[b.kind]) && !b.lvl) b.lvl = 1;
  plog(p, `🏗️ Построено: ${def.name} (участок №${b.pid + 1}).`);
  if (b.kind === 'mine') { // гномы MiningCrown копают: шанс нефтяной жилы
    const l = S.land[b.pid], parcel = PARCELS[b.pid];
    if (l && !l.oil && S.oilVeins < NL.OIL_VEINS_SEASON && parcel.oilChance > 0) {
      const roll = ((b.pid * 2654435761 + S.season.n * 97) >>> 0) % 1000 / 1000;   // детерминированно на сезон
      if (roll < parcel.oilChance) { l.oil = true; S.oilVeins++; plog(p, `🛢️ Гномы MiningCrown докопались до НЕФТИ на участке №${b.pid + 1}! Налог на нефтяную землю — двойной.`); }
    }
  }
}
// Захват нефти: { [victimId]: { by, until } }
function occupationsOn(id, t) { const o = S.occupy && S.occupy[id]; return o && o.until > t ? o : null; }

function tickBirths(t) {
  const b = S.births;
  // Жилые дома: сруб/каменный дом у лорда, у которого есть еда.
  const homes = [];
  for (const x of S.buildings) if (x.done && (x.kind === 'hut' || x.kind === 'stonehouse')) {
    const p = S.players[x.o]; if (p && (p.res.food || 0) > 10) homes.push(x);
  }
  const perDay = homes.length ? NL.BIRTH_BASE_DAY + homes.length * NL.BIRTH_HOUSE_DAY : 0;
  const dtH = Math.min(1, (t - (b.lastT || t)) / H); b.lastT = t;
  b.acc = (b.acc || 0) + perDay * dtH / 24;
  while (b.acc >= 1 && homes.length) {
    b.acc -= 1; b.total++;
    const home = homes[Math.floor(Math.random() * homes.length)], lord = S.players[home.o];
    const certExpire = t + NL.CERT_HOURS * H;
    // Очередь «нерождённых душ»: первому — грамота рождения (72 ч: войти или продать). Иначе — вольный житель лорду.
    const q = b.queue.shift();
    if (q) {
      b.certs.push({ id: nid('cert'), holder: q, pid: home.pid, lord: home.o, ts: t, until: certExpire, state: 'new' });
      if (S.players[q]) plog(S.players[q], `👶 Родилась душа в поселении лорда ${lord.name} (участок №${home.pid + 1}). У вас 72 часа: войти в мир или продать грамоту.`);
    } else if (lord) {
      const room = housing(lord.id) - workersTotal(lord) - (lord.idle || 0);
      if (room > 0) { lord.idle = (lord.idle || 0) + 1; lord.free = (lord.free || 0) + 1; plog(lord, `👶 В вашем поселении родился житель — бесплатный работник (назначьте ему работу).`); }
    }
  }
  // Просроченные грамоты: переходят следующему в очереди, иначе сгорают.
  for (const c of b.certs) if (c.state === 'new' && c.until < t) { c.state = 'expired'; const nx = b.queue.shift(); if (nx) b.certs.push({ ...c, id: nid('cert'), holder: nx, ts: t, until: t + NL.CERT_HOURS * H, state: 'new' }); }
  if (b.certs.length > 400) b.certs = b.certs.filter((c) => c.state === 'new' || c.state === 'sale').concat(b.certs.filter((c) => c.state !== 'new' && c.state !== 'sale').slice(-100));
}
function tickContracts(t) {
  for (const c of S.contracts) {
    if (c.state !== 'active') continue;
    const dtH = Math.min(24, (t - (c.lastPay || t)) / H); c.lastPay = t;
    const pay = Math.min(c.escrow, c.wage * dtH);
    c.escrow -= pay; c.paid = (c.paid || 0) + pay;
    const w = S.players[c.worker]; if (w) w.crownA += pay;
    if (c.escrow <= 1 || t > c.until) { c.state = 'done'; const lord = S.players[c.lord]; if (lord && c.escrow > 0) { lord.crownA += c.escrow; c.escrow = 0; } if (w) plog(w, `📜 Контракт с ${lord ? lord.name : 'лордом'} завершён. Заработано ${fmt(c.paid)} G.`); }
  }
  if (S.contracts.length > 300) S.contracts = S.contracts.filter((c) => c.state === 'open' || c.state === 'active').concat(S.contracts.filter((c) => c.state === 'done').slice(-100));
}
function tick() {
  const t = now();
  for (const id in S.players) tickPlayer(S.players[id], t);
  tickBirths(t); tickContracts(t);
  save();
}

// ═══════════════════════ РЫНОК (книга заявок, эскроу, комиссия сгорает) ═══════════════════════
function marketFee(id) {
  const g = S.players[id] && (perksOf(S.players[id]).guildUntil || 0) > now();   // купеческая гильдия: 3% вместо 5%
  return g || railSegs(id) >= 5 ? NL.MARKET_FEE_RAIL : NL.MARKET_FEE;
}
function placeOrder(p, side, res, qty, price) {
  if (!RES.includes(res)) return { ok: false, error: 'bad_res' };
  qty = Math.floor(Number(qty)); price = Math.round(Number(price));
  if (!(qty >= 1 && qty <= 10_000_000) || !(price >= 1 && price <= 10_000_000)) return { ok: false, error: 'bad_qty' };
  if (S.market.orders.filter((o) => o.o === p.id).length >= 40) return { ok: false, error: 'too_many_orders' };
  if (side === 'sell' && RAW_RES.includes(res)) return { ok: false, error: 'raw' };
  if (side === 'sell') { if ((p.res[res] || 0) < qty) return { ok: false, error: 'no_res' }; p.res[res] -= qty; }
  else if (side === 'buy') { const g = qty * price; if (p.crownA < g) return { ok: false, error: 'no_crownA' }; p.crownA -= g; }
  else return { ok: false, error: 'bad_side' };
  const o = { id: nid('o'), o: p.id, side, res, qty, price, ts: now() };
  // Сведение: покупка берёт самые дешёвые продажи ≤ цены, продажа — самые дорогие покупки ≥ цены. Цена сделки — цена мейкера.
  const book = S.market.orders.filter((x) => x.res === res && x.side !== side && x.o !== p.id && (side === 'buy' ? x.price <= price : x.price >= price))
    .sort((a, b) => side === 'buy' ? a.price - b.price || a.ts - b.ts : b.price - a.price || a.ts - b.ts);
  let filled = 0;
  for (const m of book) {
    if (o.qty <= 0) break;
    const q = Math.min(o.qty, m.qty), px = m.price;
    const buyer = side === 'buy' ? p : S.players[m.o], seller = side === 'sell' ? p : S.players[m.o];
    const gross = q * px, fee = Math.round(gross * marketFee(seller.id));
    buyer.res[res] += q; seller.crownA += gross - fee;
    if (side === 'buy') buyer.crownA += (price - px) * q;   // покупатель зарезервировал по своей цене — возврат разницы
    S.treasury.burnedCrownA += fee; S.treasury.fees += fee;
    o.qty -= q; m.qty -= q; filled += q;
    S.market.trades.unshift({ t: now(), res, q, px, b: buyer.id, s: seller.id });
    plog(buyer, `🛒 Куплено ${fmt(q)} ${rr(res)} по ${fmt(px)} G.`); plog(seller, `💰 Продано ${fmt(q)} ${rr(res)} по ${fmt(px)} G (комиссия ${fmt(fee)} G сгорела).`);
  }
  S.market.orders = S.market.orders.filter((x) => x.qty > 0);
  if (S.market.trades.length > 300) S.market.trades.length = 300;
  if (o.qty > 0) S.market.orders.push(o);
  save();
  return { ok: true, filled, rest: o.qty };
}
function cancelOrder(p, oid) {
  const i = S.market.orders.findIndex((o) => o.id === oid && o.o === p.id); if (i < 0) return { ok: false, error: 'not_found' };
  const o = S.market.orders[i]; S.market.orders.splice(i, 1);
  if (o.side === 'sell') p.res[o.res] += o.qty; else p.crownA += o.qty * o.price;
  save(); return { ok: true };
}
function npcTrade(p, side, res, qty) {
  if (!RES.includes(res)) return { ok: false, error: 'bad_res' };
  qty = Math.floor(Number(qty)); if (!(qty >= 1 && qty <= 1_000_000)) return { ok: false, error: 'bad_qty' };
  const day = new Date().toISOString().slice(0, 10);
  if (p.npcDay !== day) { p.npcDay = day; p.npcSold = 0; }
  if (side === 'sell' && RAW_RES.includes(res)) return { ok: false, error: 'raw' };
  if (side === 'sell') { // казна выкупает: по 70%, лимит в сутки, только если в казне есть Gold (мир не печатает голду)
    if ((p.res[res] || 0) < qty) return { ok: false, error: 'no_res' };
    const px = Math.floor(REF_PRICE[res] * NL.NPC_BUY_K), g = px * qty;
    if (p.npcSold + g > NL.NPC_BUY_CAP_G) return { ok: false, error: 'npc_cap', left: Math.max(0, NL.NPC_BUY_CAP_G - p.npcSold) };
    if (S.treasury.crownA < g) return { ok: false, error: 'treasury_empty' };
    p.res[res] -= qty; p.crownA += g; S.treasury.crownA -= g; p.npcSold += g;
    plog(p, `🏛️ Казна выкупила ${fmt(qty)} ${rr(res)} по ${fmt(px)} G.`);
  } else { // казна продаёт по 150%
    const px = Math.ceil(REF_PRICE[res] * NL.NPC_SELL_K), g = px * qty;
    if (p.crownA < g) return { ok: false, error: 'no_crownA' };
    p.crownA -= g; S.treasury.crownA += g; p.res[res] += qty;
    plog(p, `🏛️ Куплено у казны ${fmt(qty)} ${rr(res)} по ${fmt(px)} G.`);
  }
  save(); return { ok: true };
}
function bookView(res) {
  const agg = (side) => {
    const m = new Map();
    for (const o of S.market.orders) if (o.res === res && o.side === side) m.set(o.price, (m.get(o.price) || 0) + o.qty);
    return [...m.entries()].map(([price, qty]) => ({ price, qty })).sort((a, b) => side === 'sell' ? a.price - b.price : b.price - a.price).slice(0, 12);
  };
  return { res, asks: agg('sell'), bids: agg('buy'), trades: S.market.trades.filter((x) => x.res === res).slice(0, 15).map((x) => ({ t: x.t, q: x.q, px: x.px })),
    npcBuy: Math.floor(REF_PRICE[res] * NL.NPC_BUY_K), npcSell: Math.ceil(REF_PRICE[res] * NL.NPC_SELL_K), ref: REF_PRICE[res] };
}

// ═══════════════════════ НАБЕГИ ═══════════════════════
function raid(p, targetId, send) {
  const t = now();
  if (t - (p.raidTs || 0) < NL.RAID_CD_MS) return { ok: false, error: 'cooldown' };
  const army = {}; let n = 0;
  for (const k in send || {}) { const c = Math.floor(Number(send[k])); if (UNITS[k] && c > 0) { if ((p.units[k] || 0) < c) return { ok: false, error: 'no_units' }; army[k] = c; n += c; } }
  if (!n) return { ok: false, error: 'no_units' };
  // Атака отряда: боеприпасы списываются, без пороха мушкет почти бесполезен, пушки без пороха молчат.
  let atk = 0, siege = 0, ram = false;
  for (const k in army) {
    const u = UNITS[k], c = army[k]; let a = u.atk;
    if (u.ammo) { let ok = true; for (const r in u.ammo) { const need = u.ammo[r] * c; if ((p.res[r] || 0) >= need) p.res[r] -= need; else ok = false; } if (!ok) a *= u.dry; }
    if (u.fuel && (p.res[u.fuel] || 0) <= 0) a = 0;
    atk += a * c; if (u.siege && a > 0) siege += c; if (u.ram) ram = true;
  }
  const camp = CAMPS.find((c) => c.id === targetId);
  let D, M, defender = null, lootSrc;
  if (camp) {
    const st = S.camps[camp.id] || {}; if (st.until && st.until > t) return { ok: false, error: 'camp_empty' };
    D = camp.def; M = 1; lootSrc = camp.loot;
  } else {
    defender = S.players[targetId]; if (!defender || defender.id === p.id) return { ok: false, error: 'bad_target' };
    if ((defender.shieldUntil || 0) > t) return { ok: false, error: 'shield', until: defender.shieldUntil };
    if (newbieShield(defender, t)) return { ok: false, error: 'newbie', until: defender.created + NL.NEWBIE_SHIELD_H * H };
    const myPow = power(p, 'atk') + power(p, 'def'), hisPow = power(defender, 'atk') + power(defender, 'def');
    const provoked = (p.attackedBy[defender.id] || 0) > t - 24 * H;
    if (hisPow * 2 < myPow && !provoked) return { ok: false, error: 'bully' };   // анти-травля
    // Пушки против средневековых: нельзя бить эпоху I, пока она вдвое слабее.
    if (siege && defender.era === 1 && hisPow * 2 < myPow && !provoked) return { ok: false, error: 'bully' };
    D = power(defender, 'def') + 30;   // +30 — вооружённые крестьяне
    M = defenseMult(defender, siege > 0);
    if (ram) M = Math.max(1, M * 0.5);
    if (siege) M = Math.max(1, M / (1 + siege * 0.15));
    lootSrc = defender.res;
  }
  const roll = 0.85 + Math.random() * 0.3;
  const A = atk * roll, DM = D * M;
  const win = A > DM;
  p.raidTs = t;
  // Потери (юниты гибнут навсегда).
  const ratio = DM / Math.max(1, A);
  const myLoss = win ? Math.min(0.6, Math.max(0.05, 0.3 * ratio)) : Math.min(0.9, Math.max(0.3, 0.5 * ratio));
  const lostA = {};
  for (const k in army) { const l = Math.min(army[k], Math.round(army[k] * myLoss)); if (l) { p.units[k] -= l; lostA[k] = l; } }
  const lostD = {};
  let loot = {}, burned = {}, captured = null;
  if (defender) {
    const dl = win ? Math.min(0.8, Math.max(0.2, 0.5 / Math.max(0.5, ratio))) : Math.min(0.4, 0.15 / Math.max(0.3, ratio));
    for (const k in defender.units) { const c = defender.units[k] || 0; const l = Math.min(c, Math.round(c * dl)); if (l) { defender.units[k] -= l; lostD[k] = l; } }
    defender.attackedBy = defender.attackedBy || {}; defender.attackedBy[p.id] = t;   // ответный удар разрешён
    defender.shieldUntil = Math.max(defender.shieldUntil || 0, t + NL.RAID_SHIELD_H * H);
  }
  if (win) {
    let cap = 0; for (const k in army) cap += (army[k] - (lostA[k] || 0)) * (UNITS[k].carry || 0);
    const gran = defender ? countBuild(defender.id, 'granary') : 0;
    // Сначала уносим самое ценное на единицу веса (железо/порох раньше еды).
    for (const r of [...RES].sort((a, b) => REF_PRICE[b] - REF_PRICE[a])) {
      const have = lootSrc[r] || 0; if (!have) continue;
      const prot = defender ? (gran * NL.GRANARY_PROTECT_G) / REF_PRICE[r] : 0;
      let take = camp ? have : Math.max(0, have - prot) * NL.LOOT_FRAC;
      take = Math.floor(Math.min(take, cap)); if (take <= 0) continue;
      cap -= take;
      const burn = Math.floor(take * NL.LOOT_BURN);
      if (defender) defender.res[r] -= take;
      p.res[r] += take - burn; loot[r] = take - burn; if (burn) burned[r] = burn;
    }
    if (camp) S.camps[camp.id] = { until: t + H };
    if (defender) {
      // Захват участка-должника (долг > 7 дней).
      const pidDebt = myParcels(defender.id).find((pid) => overdueDays(S.land[pid]) > NL.OVERDUE_CAPTURE_DAYS);
      if (pidDebt != null) { transferLand(pidDebt, p.id); captured = pidDebt; }
      // Захват нефти: 24 ч забираем 50% выработки нефтекачки/НПЗ.
      if (countBuild(defender.id, 'oilpump') || countBuild(defender.id, 'refinery')) { S.occupy = S.occupy || {}; S.occupy[defender.id] = { by: p.id, until: t + 24 * H }; }
    }
  }
  const rec = { id: nid('r'), t, a: p.id, an: p.name, d: defender ? defender.id : camp.id, dn: defender ? defender.name : camp.name, win, A: Math.round(A), D: Math.round(DM), lostA, lostD, loot, burned, captured };
  S.raids.unshift(rec); if (S.raids.length > 200) S.raids.length = 200;
  const lootTxt = Object.entries(loot).map(([r, v]) => `${fmt(v)} ${rr(r)}`).join(', ') || 'ничего';
  plog(p, win ? `⚔️ Победа над «${rec.dn}»! Добыча: ${lootTxt}.${captured != null ? ` Захвачен участок №${captured + 1}!` : ''}` : `💀 Набег на «${rec.dn}» отбит. Сила ${fmt(A)} против обороны ${fmt(DM)}.`);
  if (defender) plog(defender, win ? `🔥 Лорд ${p.name} разграбил ваш склад (${lootTxt}). Купол на ${NL.RAID_SHIELD_H} ч.` : `🛡️ Вы отбили набег лорда ${p.name}! Купол на ${NL.RAID_SHIELD_H} ч.`);
  save();
  return { ok: true, raid: rec };
}
// Морской набег: цель за водой, нужны корабли — дальность флота ≥ dist цели, мест ≥ бойцов в отряде.
// Бой решается сразу; корабли возвращаются через dist × VOYAGE_MIN_PER_DIST минут. Добыча ограничена и ношей бойцов, и трюмом.
function seaRaid(p, campId, send, pick) {
  const t = now();
  const camp = SEA_CAMPS.find((c) => c.id === campId); if (!camp) return { ok: false, error: 'bad_target' };
  if (t - (p.raidTs || 0) < NL.RAID_CD_MS) return { ok: false, error: 'cooldown' };
  if ((S.camps[camp.id] || {}).until > t) return { ok: false, error: 'camp_empty' };
  const fl = fleetOf(p, pick); if (fl.error) return { ok: false, error: fl.error };
  if (fl.range < camp.dist) return { ok: false, error: 'too_far', need: camp.dist };
  const army = {}; let n = 0;
  for (const k in send || {}) { const c = Math.floor(Number(send[k])); if (UNITS[k] && c > 0) { if ((p.units[k] || 0) < c) return { ok: false, error: 'no_units' }; army[k] = c; n += c; } }
  if (!n) return { ok: false, error: 'no_units' };
  if (n > fl.seats) return { ok: false, error: 'no_seats', max: fl.seats };
  let atk = 0;
  for (const k in army) {
    const u = UNITS[k], c = army[k]; let a = u.atk;
    if (u.ammo) { let ok = true; for (const r in u.ammo) { const need = u.ammo[r] * c; if ((p.res[r] || 0) >= need) p.res[r] -= need; else ok = false; } if (!ok) a *= u.dry; }
    if (u.fuel && (p.res[u.fuel] || 0) <= 0) a = 0;
    atk += a * c;
  }
  const A = atk * (0.85 + Math.random() * 0.3), D = camp.def, win = A > D, ratio = D / Math.max(1, A);
  p.raidTs = t;
  const myLoss = win ? Math.min(0.6, Math.max(0.05, 0.3 * ratio)) : Math.min(0.9, Math.max(0.3, 0.5 * ratio));
  const lostA = {}, loot = {}, burned = {};
  for (const k in army) { const l = Math.min(army[k], Math.round(army[k] * myLoss)); if (l) { p.units[k] -= l; lostA[k] = l; } }
  if (win) {
    let cap = 0; for (const k in army) cap += (army[k] - (lostA[k] || 0)) * (UNITS[k].carry || 0);
    cap = Math.min(cap, fl.cargo);
    for (const r of [...RES].sort((a, b) => REF_PRICE[b] - REF_PRICE[a])) {
      const take = Math.floor(Math.min(camp.loot[r] || 0, cap)); if (take <= 0) continue;
      cap -= take; const burn = Math.floor(take * NL.LOOT_BURN);
      p.res[r] += take - burn; loot[r] = take - burn; if (burn) burned[r] = burn;
    }
    S.camps[camp.id] = { until: t + H };
  }
  for (const k in fl.ships) p.ships[k] -= fl.ships[k];
  const until = t + camp.dist * VOYAGE_MIN_PER_DIST * 60_000;
  p.voyages.push({ id: nid('v'), kind: 'raid', name: camp.name, ships: fl.ships, start: t, until });
  const rec = { id: nid('r'), t, a: p.id, an: p.name, d: camp.id, dn: camp.name, sea: true, win, A: Math.round(A), D: Math.round(D), lostA, lostD: {}, loot, burned, captured: null };
  S.raids.unshift(rec); if (S.raids.length > 200) S.raids.length = 200;
  const lootTxt = Object.entries(loot).map(([r, v]) => `${fmt(v)} ${rr(r)}`).join(', ') || 'ничего';
  plog(p, win ? `⛵ Морской набег на «${camp.name}» удался! Добыча: ${lootTxt}. Флот вернётся через ${camp.dist * VOYAGE_MIN_PER_DIST} мин.` : `💀 Морской набег на «${camp.name}» отбит: ${fmt(A)} против ${fmt(D)}.`);
  save();
  return { ok: true, raid: rec, until };
}
// Купол новичка: первые 72 ч, пока имущество дешевле 500k G (раздел 4 концепта).
function newbieShield(p, t) { return p.created + NL.NEWBIE_SHIELD_H * H > t && worth(p) < NL.NEWBIE_SHIELD_MAX_G; }
function transferLand(pid, to) {
  const l = S.land[pid]; if (!l) return;
  const from = l.o; l.o = to; l.debt = 0; l.overdueSince = 0; l.ts = now();
  S.buildings.forEach((b) => { if (b.pid === pid) b.o = to; });
  const fp = S.players[from]; if (fp && fp.workers[pid]) delete fp.workers[pid];
  syncLandToWorld(pid);
}

// Можно ли поднять постройку на уровень next: null или ответ с ошибкой. Ратуша задаёт потолок остальным:
// дом и склад — не выше ратуши, производство — на уровень выше. 6-й уровень ратуши — держателям CROWN.
function upgradeGate(p, b, next) {
  if (b.kind === 'shipyard') return null;
  const L = LEVELS[b.kind]; if (!L || next > L.max) return { ok: false, error: 'max_level' };
  if (b.kind === 'townhall') {
    if (next === 6 && !payFree(p) && nlCrownOf(p.id) < TOWNHALL6_CROWN)   /* CE-CROWN */ return { ok: false, error: 'need_crown_hold', need: TOWNHALL6_CROWN };
    return null;
  }
  const need = PROD_OF[b.kind] ? next - 1 : next;
  if (thLvl(b.pid, p.id) < need) return { ok: false, error: 'need_townhall', need };
  return null;
}

// Цена ускорения в CROWN. Улучшение идёт ровно сутки: цена по уровню, пропорционально оставшемуся времени.
// Обычная стройка — по оставшимся человеко-часам, как раньше.
function speedPrice(b) {
  if (b.done && b.up) {
    const leftFrac = b.up.until ? Math.max(0, Math.min(1, (b.up.until - now()) / UPGRADE_MS)) : 1;
    return Math.max(1, Math.ceil(SKIP_TON((b.lvl || 1) + 1) * leftFrac * NL.TON_CROWN));
  }
  return Math.max(1, Math.ceil((b.manh - (b.prog || 0)) * NL.SPEED_TON_PER_MANH * NL.TON_CROWN));
}

// ═══════════════════════ ПАРОМ НА ОХОТУ (Олег 16.10, Claude 16.10) ═══════════════════════
// Ладью с причала материка в Могильник и обратно ведёт клиент (причалы и маршруты — client/src/environment/ferry.ts).
// Здесь — оплата CROWN из виртуального учёта (chargeCrown: половина сгорает, тестеру бесплатно) и журнал рейсов
// (/data/ferry-journal.jsonl и строка [ferry] в логе). Сумма — только константа сервера, от клиента не берётся.
// Золото (1000) клиентское: сервер его не видит, рейс за золото только записывается («со слов клиента»).
// Один ключ рейса — одно списание: повтор того же ключа (обрыв связи) отвечает dup, но только для того же рейса
// (вид оплаты и маршрут сверяются). Чаще раза в 3 с — отказ; больше 30 оплат CROWN в час — отказ.
// Окно «на пароме» (поза fv, для проверки скорости в квестах) сервер признаёт только по своей записи: рейс за золото
// начинается с записи, за CROWN — с ferry_go; окно — WIN_MS. Реальных денег нет: ни CrownPay, ни TON.
// FERRY_ENABLED=0 в env выключает серверную часть парома.
export const FERRY = { CROWN: 100, RETURN_CROWN: 100, CROWN_A: 1000, RETURN_CROWN_A: 1000, CD_MS: 3000, HOUR_MAX: 30, KEYS: 24, WIN_MS: 110_000 };
const FERRY_ON = process.env.FERRY_ENABLED !== '0';
const ferryPriceOk = (c) => Number.isSafeInteger(c) && c > 0;   // цена — только константа сервера, целое > 0 (от клиента сумму не берём)
if (!ferryPriceOk(FERRY.CROWN) || !ferryPriceOk(FERRY.RETURN_CROWN)) console.error('[ferry] цена CROWN не целое > 0 — оплата CROWN выключена');
const FERRY_NAME = { bor: 'Лабия', niva: 'Солярия', kryazh: 'Понтолас', kagun: 'Кагун', tomb: 'Могильник', maze: 'Лабиринт' };   // Олег 21.10: вторая остановка — Лабиринт
const ferryHunt = (x) => x === 'tomb' || x === 'maze';
const ferryOf = (p) => (p.ferry && Array.isArray(p.ferry.keys) ? p.ferry : (p.ferry = { keys: [], win: 0 }));
function ferryLog(rec) {
  console.log('[ferry]', JSON.stringify(rec));
  try { fs.appendFile(ctx.dataDir + '/ferry-journal.jsonl', JSON.stringify(rec) + '\n', () => {}); } catch (_) {}
}
function ferryPay(p, d) {
  if (!FERRY_ON) return { ok: false, error: 'ferry_off' };
  const key = String(d.key || ''), from = String(d.from || ''), to = String(d.to || ''), pay = d.pay === 'crownA' ? 'crownA' : 'crown';
  if (!/^[\w-]{6,64}$/.test(key)) return { ok: false, error: 'ferry_bad_key' };
  if (!Object.hasOwn(FERRY_NAME, from) || !Object.hasOwn(FERRY_NAME, to) || ferryHunt(from) === ferryHunt(to)) return { ok: false, error: 'ferry_bad_route' };
  const f = ferryOf(p), t = now();
  const old = f.keys.find((x) => x.k === key);
  if (old) {   // тот же рейс — второго списания нет; ключ чужого рейса (другой маршрут или вид оплаты) — отказ
    if (old.p !== pay || old.f !== from || old.d !== to) return { ok: false, error: 'ferry_key_mismatch' };
    return { ok: true, dup: 1, crown: old.c, pay: old.p };
  }
  const last = f.keys.length ? f.keys[f.keys.length - 1].t : 0;
  if (t - last < FERRY.CD_MS) return { ok: false, error: 'ferry_cooldown', wait: FERRY.CD_MS - (t - last) };
  if (pay === 'crown' && f.keys.filter((x) => x.p === 'crown' && t - x.t < H).length >= FERRY.HOUR_MAX) return { ok: false, error: 'ferry_limit', max: FERRY.HOUR_MAX };
  const back = ferryHunt(from);
  let c = 0;
  if (pay === 'crown') {
    c = back ? FERRY.RETURN_CROWN : FERRY.CROWN;
    if (!ferryPriceOk(c)) return { ok: false, error: 'ferry_price' };
    const bad = chargeCrown(p, c); if (bad) return bad;
    plog(p, `⛵ Паром ${FERRY_NAME[from]} → ${FERRY_NAME[to]}: ${paidTxt(p, c)}.`);
  }
  const free = payFree(p) ? 1 : 0, paid = pay === 'crown' && !free ? c : 0;
  const k = { k: key, t, c: paid, p: pay, f: from, d: to };
  if (pay === 'crownA') { k.go = t; f.win = t + FERRY.WIN_MS; }   // рейс за золото начинается с этой записи
  f.keys.push(k); if (f.keys.length > FERRY.KEYS) f.keys.splice(0, f.keys.length - FERRY.KEYS);
  ferryLog({ t, id: p.id, key, from, to, pay, crown: paid, crownA: pay === 'crownA' ? (back ? FERRY.RETURN_CROWN_A : FERRY.CROWN_A) : 0, free });   // crownA — со слов клиента
  if (ctx.qev) { try { ctx.qev(p.id, { t: 'ferry', key, from, to, pay, crown: paid }); } catch (_) {} }   // Джарвис 17.10 (квесты): рейс для заданий
  return { ok: true, crown: paid, pay };
}
/** Рейс за CROWN начался (лорд сел в ладью): с этого момента окно «на пароме» (WIN_MS). */
function ferryGo(p, d) {
  if (!FERRY_ON) return { ok: false, error: 'ferry_off' };
  const f = ferryOf(p), x = f.keys.find((y) => y.k === String(d.key || '')), t = now();
  if (!x) return { ok: false, error: 'ferry_no_trip' };
  if (x.go && t - x.go > FERRY.WIN_MS) return { ok: false, error: 'ferry_used' };
  if (!x.go) { x.go = t; ferryLog({ t, id: p.id, key: x.k, go: 1 }); }
  if (ctx.qev) { try { ctx.qev(p.id, { t: 'ferry_go', key: x.k }); } catch (_) {} }   // Джарвис 17.10 (квесты)
  f.win = Math.max(f.win || 0, x.go + FERRY.WIN_MS);
  return { ok: true };
}
/** Лорд сейчас на пароме по записи сервера (записанный или оплаченный рейс): только тогда поза «на пароме» (fv) признаётся. */
export function nlShieldUntil(id) { const p = S && S.players[String(id)]; return p ? Number(p.shieldUntil) || 0 : 0; }   // DOME-PAID 01.12: срок купленного у Хозяйственника купола — купол над землёй (server.mjs kgDomes)
export function nlFerryOn(id) { const p = S && S.players[String(id)]; return !!(p && p.ferry && Number(p.ferry.win) > now()); }

// ═══════════════════════ ОПЕРАЦИИ ИГРОКА ═══════════════════════
const OPS = {
  ferry_pay: ferryPay,   // Claude 16.10 (паром): { key, from, to, pay: 'crown' | 'crownA' }
  ferry_go: ferryGo,     // Claude 16.10 (паром): { key } — рейс за CROWN начался
  // Купить платное удобство: { perk, term: 'day' | 'month' } — срочные продлеваются от текущего конца.
  perk_buy(p, d) {
    const k = String(d.perk || ''), def = PERKS[k]; if (!def) return { ok: false, error: 'bad_perk' };
    const pk = perksOf(p), t = now();
    if (def.ton) {
      if (pk[k]) return { ok: false, error: 'already' };
      if (def.need && !pk[def.need]) return { ok: false, error: 'req_perk', need: def.need };
      const c = crownPrice(def.ton), bad = chargeCrown(p, c); if (bad) return bad;
      pk[k] = t; plog(p, `💎 ${def.name}: куплено ${paidTxt(p, c)}.`);
      return { ok: true };
    }
    const term = d.term === 'day' && def.day ? 'day' : 'month', days = term === 'day' ? 1 : 30;
    const c = crownPrice(def[term]), bad = chargeCrown(p, c); if (bad) return bad;
    const key = k + 'Until'; pk[key] = Math.max(pk[key] || 0, t) + days * 24 * H;
    plog(p, `💎 ${def.name}: ${days === 1 ? 'сутки' : '30 дней'} ${paidTxt(p, c)}.`);
    return { ok: true };
  },
  goods_buy(p, d) {
    if (SHOP_STOP && sgShopStopped(p.id)) return { ok: false, error: 'shop_stop' };   // SG-THREE 09.11: открыто тестерам (SG_SHOP_TESTERS) и всем при SG_SHOP_OPEN=1   // Олег 07.11: магазин на стопе
    const k = String(d.item || ''), g = GOODS[k]; if (!g) return { ok: false, error: 'bad_item' };
    if (goodsOf(p.id).includes(k)) return { ok: false, error: 'already' };
    const free = k === 'sparrow' && SPARROW_FREE.has(String(p.id));   // Олег 21.10 (ночь): разработчикам воробей — бесплатная тестовая покупка
    const cp = free ? null : ceCrownAPay(p, g.crownA, k);   // CE-SHOP
    if (cp && !cp.ok) return cp;
    if (!cp && !free && p.crownA < g.crownA) return { ok: false, error: 'no_crownA', need: g.crownA };
    if (!cp && !free) { p.crownA -= g.crownA; S.treasury.crownA += g.crownA; }
    (p.goods || (p.goods = {}))[k] = now();
    plog(p, `🛒 ${g.name} — куплено в Хозтоварах ${free ? 'бесплатно (тест разработчика)' : `за ${ceMoney(cp, g.crownA, p)}`}.`);
    return { ok: true, item: k };
  },
  dome_buy(p, d) {
    if (SHOP_STOP && sgShopStopped(p.id)) return { ok: false, error: 'shop_stop' };   // SG-THREE 09.11: открыто тестерам (SG_SHOP_TESTERS) и всем при SG_SHOP_OPEN=1   // Олег 07.11: магазин на стопе   // Олег 26.10: купол на 24/48/72 ч за Gold мира, время складывается с уже стоящим куполом
    const k = String(d.item || ''), g = DOMES[k]; if (!g) return { ok: false, error: 'bad_item' };
    const free = SPARROW_FREE.has(String(p.id)), t = now();
    const cp = free ? null : ceCrownAPay(p, g.crownA, k);   // CE-SHOP
    if (cp && !cp.ok) return cp;
    if (!cp && !free && !(p.crownA >= g.crownA)) return { ok: false, error: 'no_crownA', need: g.crownA };
    if (!cp && !free) { p.crownA -= g.crownA; S.treasury.crownA += g.crownA; }
    p.shieldUntil = Math.max(p.shieldUntil || 0, t) + g.h * H;
    plog(p, `🛡️ ${g.name} на ${g.h} ч — куплено в Хозтоварах ${free ? 'бесплатно (тест разработчика)' : `за ${ceMoney(cp, g.crownA, p)}`}.`);
    return { ok: true, item: k, shieldUntil: p.shieldUntil };
  },
  goods_lost(p, d) {   // Олег 21.10 (ночь): орёл схватил и съел воробья — покупка пропадает, деньги не возвращаются
    const k = String(d.item || ''); if (k !== 'sparrow') return { ok: false, error: 'bad_item' };
    if (!p.goods || !p.goods[k]) return { ok: false, error: 'none' };
    delete p.goods[k];
    plog(p, '🦅 Орёл схватил и съел воробья-разведчика. Деньги за него не возвращаются.');
    return { ok: true, item: k };
  },
  twin_buy(p, d) {
    if (SHOP_STOP && sgShopStopped(p.id)) return { ok: false, error: 'shop_stop' };   // SG-THREE 09.11: открыто тестерам (SG_SHOP_TESTERS) и всем при SG_SHOP_OPEN=1   // Олег 07.11: магазин на стопе   // Олег 21.10: подписка на двойника за Gold мира, разработчикам бесплатно
    const k = String(d.term || ''), pl = TWIN_PLANS[k]; if (!pl) return { ok: false, error: 'bad_item' };
    const t = now(), cur = twinOf(p, t);
    if (cur && TWIN_RANK[k] < TWIN_RANK[cur.tier]) return { ok: false, error: 'twin_better' };   // уже есть тариф лучше — дешёвый поверх не кладём
    const free = payFree(p);
    const cp = free ? null : ceCrownAPay(p, pl.crownA, 'twin_' + k);   // CE-SHOP
    if (cp && !cp.ok) return cp;
    if (!cp && !free && !(p.crownA >= pl.crownA)) return { ok: false, error: 'no_crownA', need: pl.crownA };
    if (!cp && !free) { p.crownA -= pl.crownA; S.treasury.crownA += pl.crownA; }
    p.twin = { tier: k, until: Math.max(cur ? cur.until : 0, t) + pl.days * 24 * H, at: t };
    plog(p, `🪞 ${pl.name} — ${free ? 'бесплатно для тестера' : `за ${ceMoney(cp, pl.crownA, p)}`}. Действует до ${new Date(p.twin.until).toLocaleDateString('ru-RU')}.`);
    return { ok: true, twin: twinOf(p, t) };
  },
  pack(p, d) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };   // ЗБТ: пакеты, пополнение и покупка земли — только разработчикам
    if (p.pack) return { ok: false, error: 'pack_taken' };
    const pk = PACKS[d.pack]; if (!pk) return { ok: false, error: 'bad_pack' };
    p.pack = d.pack; p.voucher = { tier: pk.tier, builds: pk.builds };
    for (const k in pk.units) p.units[k] = (p.units[k] || 0) + pk.units[k];
    for (const r in pk.res) p.res[r] += pk.res[r];
    plog(p, `🎁 Стартовый пакет «${pk.name}»: займите свободный участок типа «${TIERS[pk.tier].name}» — он ваш бесплатно, постройки появятся сразу.`);
    return { ok: true };
  },
  faucet(p) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };
    if (now() - (p.faucetTs || 0) < NL.FAUCET_CD_MS) return { ok: false, error: 'cooldown', wait: NL.FAUCET_CD_MS - (now() - p.faucetTs) };
    p.faucetTs = now(); p.crownA += NL.FAUCET_CROWN_A; p.crown += NL.FAUCET_CROWN;
    for (const r of ['wood', 'stone', 'food', 'iron']) p.res[r] += NL.FAUCET_RES;
    plog(p, `🧪 Тестовое пополнение: +${fmt(NL.FAUCET_CROWN_A)} G, +${NL.FAUCET_CROWN} CROWN, +${NL.FAUCET_RES} дерева/камня/еды/железа.`);
    return { ok: true };
  },
  deposit(p, d) { // из рюкзака героя на склад (с потолком в час)
    const hr = Math.floor(now() / H); if (p.dep.hour !== hr) p.dep = { hour: hr, got: {} };
    const took = {}, back = {};
    for (const k in d.items || {}) {
      const map = DEPOSIT[k]; const q = Math.max(0, Math.floor(Number(d.items[k]) || 0)); if (!map || !q) continue;
      const [res, cap] = map, used = p.dep.got[res] || 0, ok = Math.max(0, Math.min(q, cap - used));
      if (ok) { p.res[res] += ok; p.dep.got[res] = used + ok; took[k] = ok; }
      if (q - ok > 0) back[k] = q - ok;
    }
    if (Object.keys(took).length) plog(p, `📦 На склад сдано: ${Object.entries(took).map(([k, v]) => `${fmt(v)} ${rr(DEPOSIT[k][0])}`).join(', ')}.`);
    // Сдача по контракту найма: ресурсы уходят лорду-нанимателю.
    const c = S.contracts.find((x) => x.state === 'active' && x.worker === p.id);
    if (c && S.players[c.lord]) { const lord = S.players[c.lord]; for (const k in took) { const r = DEPOSIT[k][0]; p.res[r] -= took[k]; lord.res[r] += took[k]; } plog(lord, `📦 Работник ${p.name} сдал на ваш склад: ${Object.entries(took).map(([k, v]) => `${fmt(v)} ${rr(DEPOSIT[k][0])}`).join(', ')}.`); }
    return { ok: true, took, back };
  },
  land_buy(p, d) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };
    const pid = Math.floor(Number(d.pid)); if (!(pid >= 0 && pid < LAND_N)) return { ok: false, error: 'bad_parcel' };
    if (d.ocean) return { ok: false, error: 'ocean' };
    if (isIsle(pid)) return { ok: false, error: 'isle' };
    if (S.land[pid]) return { ok: false, error: 'taken' };
    // С 07.10 земля продаётся только целыми владениями (op domain_buy); гектар из стартового пакета — исключение.
    if (!(p.voucher && PARCELS[pid].tier === p.voucher.tier)) return { ok: false, error: 'domain_only' };
    const parcel = PARCELS[pid]; const ton = tierPriceTon(parcel.tier);
    let voucher = false;
    if (p.voucher && parcel.tier === p.voucher.tier) voucher = true;   // пакет даёт землю ровно своего типа
    if (!voucher) { const bad = chargeCrown(p, crownPrice(ton)); if (bad) return bad; }
    S.land[pid] = { o: p.id, tier: parcel.tier, ton, ts: now(), debt: 0, overdueSince: 0, oil: false };
    if (voucher) { for (const k of p.voucher.builds) S.buildings.push({ id: nid('b'), o: p.id, pid, kind: k, manh: BUILDS[k].manh, prog: BUILDS[k].manh, done: true, ts: now(), doneTs: now(), ...(LEVELS[k] ? { lvl: 1 } : {}) }); p.voucher = null; }
    plog(p, `🏳️ Ваш участок №${pid + 1} — ${TIERS[parcel.tier].name}${voucher ? ' (стартовый пакет)' : ` ${paidTxt(p, crownPrice(ton))}`}. Налог ${fmt(crownAOfTon(ton) * NL.TAX_WEEK)} G в неделю.`);
    syncLandToWorld(pid);
    return { ok: true, pid };
  },
  // Купить владение целиком: все свободные гектары переходят лорду. Цена в Gold, тестеру бесплатно.
  // Гектары, уже купленные другими до 07.10, остаются у прежних хозяев.
  domain_buy(p, d) {
    if (!isTester(p)) return { ok: false, error: 'zbt_closed' };
    if (landShopOn()) return { ok: false, error: 'land_shop' };   // LAND-SHOP 09.11: владения продаёт только реестр 46 (op land_buy), иначе двойная продажа
    const dm = DOMAINS[Math.floor(Number(d.dom))]; if (!dm) return { ok: false, error: 'bad_domain' };
    if (dm.dep) return { ok: false, error: 'royal' };                      // королевское месторождение не продаётся
    if (S.domains[dm.id]) return { ok: false, error: 'taken' };
    const free = dm.pids.filter((pid) => !S.land[pid] || S.land[pid].o === p.id);
    if (!free.length) return { ok: false, error: 'taken' };
    if (!payFree(p)) {
      if (p.crownA < dm.price) return { ok: false, error: 'no_crownA', need: dm.price };
      p.crownA -= dm.price; S.treasury.crownA += dm.price;
    }
    S.domains[dm.id] = { o: p.id, ts: now(), tax: TAX_DEF, price: dm.price };
    for (const pid of free) {
      if (!S.land[pid]) S.land[pid] = { o: p.id, tier: PARCELS[pid].tier, ton: 0, ts: now(), debt: 0, overdueSince: 0, oil: false, dom: dm.id };
      syncLandToWorld(pid);
    }
    plog(p, `🏰 Владение «${dm.name}» (${CONT_NAME[dm.region]}, гектаров: ${free.length}) теперь ваше — ${payFree(p) ? 'бесплатно для тестера' : `за ${fmt(dm.price)} G`}. Оброк с поселенцев ${TAX_DEF}%.`);
    bldViewT = 0;
    return { ok: true, dom: dm.id };
  },
  domain_tax(p, d) {
    const dm = DOMAINS[Math.floor(Number(d.dom))], st = dm ? S.domains[dm.id] : null;
    if (!st || st.o !== p.id) return { ok: false, error: 'not_yours' };
    const tax = Math.floor(Number(d.tax)); if (!(tax >= TAX_MIN && tax <= TAX_MAX)) return { ok: false, error: 'bad_tax' };
    st.tax = tax; plog(p, `📜 Оброк во владении «${dm.name}»: ${tax}% готового ресурса поселенцев.`);
    return { ok: true };
  },
  // Дрон 02.11: переименовать владение — первый раз бесплатно, дальше 10 000 Gold (в казну).
  domain_rename(p, d) {
    const dm = DOMAINS[Math.floor(Number(d.dom))], st = dm ? S.domains[dm.id] : null;
    if (!st || st.o !== p.id) return { ok: false, error: 'not_yours' };
    const nm = String(d.name || '').replace(/[\u0000-\u001f<>"`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (nm.length < 2) return { ok: false, error: 'bad_name' };
    if (nm === (st.nm || dm.name)) return { ok: true };
    const cost = st.rn ? DOM_RENAME_CROWN_A : 0;
    const cp = cost ? ceCrownAPay(p, cost, 'rename') : null;   // CE-SHOP
    if (cp && !cp.ok) return cp;
    if (!cp && p.crownA < cost) return { ok: false, error: 'no_crownA', need: cost };
    if (!cp && cost) { p.crownA -= cost; S.treasury.crownA += cost; }
    const old = st.nm || dm.name; st.nm = nm; st.rn = (st.rn || 0) + 1; bldViewT = 0;
    plog(p, `✏️ Владение «${old}» теперь называется «${nm}»${cost ? ` (${fmt(cost)} G)` : ' (бесплатно)'}.`);
    return { ok: true };
  },
  build(p, d) {
    const pid = Math.floor(Number(d.pid)), kind = String(d.kind || ''), def = BUILDS[kind];
    if (!def || kind === 'hut' || kind === 'stonehouse') return { ok: false, error: 'bad_build' };   // Олег 14.10: старые дома заменены домом на квадрате
    if (!PARCELS[pid] || !canUse(p, pid)) return { ok: false, error: 'not_yours' };   // своя земля или участок своего поместья
    const l = S.land[pid] && S.land[pid].o === p.id ? S.land[pid] : null, tier = l ? l.tier : 'hutor';
    if (TIER_RANK[tier] < TIER_RANK[def.tier]) return { ok: false, error: 'tier', need: def.tier };
    if (p.era < def.era) return { ok: false, error: 'era', need: def.era };
    if (kind !== 'townhall' && !thLvl(pid, p.id)) return { ok: false, error: 'req', need: 'townhall' };   // сначала ратуша
    if (kind === 'townhall' && thLvl(pid, p.id)) return { ok: false, error: 'already' };                  // ратуша одна на владение
    if (def.region && def.region !== PARCELS[pid].region) return { ok: false, error: 'region', need: REGIONS[PARCELS[pid].region].prod };
    for (const r of def.req || []) if (!hasBuild(pid, r)) return { ok: false, error: 'req', need: r };
    if (def.oil && !(l && l.oil)) return { ok: false, error: 'no_oil' };
    if (def.coast && !isCoast(pid)) return { ok: false, error: 'no_coast' };
    const onP = S.buildings.filter((b) => b.pid === pid && b.o === p.id);
    if (onP.length >= TIERS[tier].maxB && kind !== 'railway') return { ok: false, error: 'parcel_full' };
    const same = onP.filter((b) => b.kind === kind).length;
    if (same >= (BUILD_MAX_ON_PARCEL[kind] || 1)) return { ok: false, error: 'already' };
    if (kind !== 'railway' && busyBuilds(p) >= buildSlots(p)) return { ok: false, error: 'slots', max: buildSlots(p) };
    const cost = buildCost(kind, pid);
    const lack = canPay(p, cost); if (lack) return { ok: false, error: 'no_res', res: lack };
    pay(p, cost);
    const b = { id: nid('b'), o: p.id, pid, kind, manh: def.manh, prog: 0, done: false, ts: now(), ...(kind === 'shipyard' || LEVELS[kind] ? { lvl: 1 } : {}) };
    S.buildings.push(b);
    plog(p, `🧱 Начата стройка: ${def.name} (${def.manh} чел.-ч, участок №${pid + 1}).`);
    return { ok: true, id: b.id };
  },
  speed(p, d) {
    const b = S.buildings.find((x) => x.id === d.id && x.o === p.id && (!x.done || x.up)); if (!b) return { ok: false, error: 'not_found' };
    const job = b.done ? b.up : b;   // ускоряем либо стройку, либо улучшение верфи
    const c = speedPrice(b);
    const bad = chargeCrown(p, c); if (bad) return bad;
    if (b.done) finishUpgrade(p, b); else { b.prog = b.manh; finishBuild(p, b); }
    plog(p, `⚡ Стройка ускорена ${paidTxt(p, c)}.`);
    return { ok: true };
  },
  // ── судоверфь и флот ──
  coast_report(p, d) { // клиент сообщает, какие участки у воды (геометрию берега знает только он)
    const ids = Array.isArray(d.ids) ? d.ids.map((x) => Math.floor(Number(x))).filter((x) => x >= 0 && x < LAND_N) : [];
    if (ids.length < 5 || ids.length > LAND_N) return { ok: false, error: 'bad_list' };
    if (S.coast && S.coastBy && !(ctx.isAdmin && ctx.isAdmin(p.id))) return { ok: true, kept: true };   // список уже есть; переписать может только тестер
    S.coast = Object.fromEntries(ids.map((x) => [x, 1])); S.coastBy = p.id; S.coastTs = now();
    return { ok: true, n: ids.length };
  },
  upgrade(p, d) {
    const b = S.buildings.find((x) => x.id === d.id && x.o === p.id && upDefs(x) && x.done); if (!b) return { ok: false, error: 'not_found' };
    if (b.virt) return { ok: false, error: 'estate_up' };   // Олег 23.10: постройки поместья улучшаются кружком в мире
    if (b.up) return { ok: false, error: 'already' };
    if (busyBuilds(p) >= buildSlots(p)) return { ok: false, error: 'slots', max: buildSlots(p) };
    const next = (b.lvl || 1) + 1, def = upDefs(b)[next]; if (!def) return { ok: false, error: 'max_level' };
    const gate = upgradeGate(p, b, next); if (gate) return gate;
    if (def.tier && TIER_RANK[tierOf(b.pid)] < TIER_RANK[def.tier]) return { ok: false, error: 'tier', need: def.tier };
    const rest = {}; for (const r in def.cost) rest[r] = Math.max(0, def.cost[r] - ((b.fund || {})[r] || 0));   // уже внесённое в треугольнике засчитывается
    const lack = canPay(p, rest); if (lack) return { ok: false, error: 'no_res', res: lack };
    pay(p, rest); delete b.fund; b.up = { manh: def.manh, prog: 0, t0: now(), until: now() + UPGRADE_MS };
    plog(p, `🧱 ${BUILDS[b.kind].name}: начато улучшение до уровня ${next} «${def.name}» (стройка 24 ч, здание пока не работает).`);
    return { ok: true };
  },
  upfeed(p, d) { // Дрон 07.10: лорд стоит в треугольнике у постройки — со склада уходит по доле цены за раз
    const b = S.buildings.find((x) => x.id === d.id && x.o === p.id && upDefs(x) && x.done); if (!b) return { ok: false, error: 'not_found' };
    if (b.virt) return { ok: false, error: 'estate_up' };
    if (b.up) return { ok: false, error: 'already' };
    if (busyBuilds(p) >= buildSlots(p)) return { ok: false, error: 'slots', max: buildSlots(p) };
    const next = (b.lvl || 1) + 1, def = upDefs(b)[next]; if (!def) return { ok: false, error: 'max_level' };
    const gate = upgradeGate(p, b, next); if (gate) return gate;
    if (def.tier && TIER_RANK[tierOf(b.pid)] < TIER_RANK[def.tier]) return { ok: false, error: 'tier', need: def.tier };
    const fund = b.fund || (b.fund = {}), took = {}, rest = {}; let moved = 0, left = 0, lack = null;
    for (const r in def.cost) {
      const need = def.cost[r] - (fund[r] || 0); if (need <= 0) continue;
      const take = Math.max(0, Math.min(need, Math.ceil(def.cost[r] * UP_FEED_K), Math.floor(p.res[r] || 0)));
      if (take > 0) { p.res[r] -= take; fund[r] = (fund[r] || 0) + take; moved += take; took[r] = take; } else lack = lack || r;
      left += need - take; rest[r] = need - take;
    }
    if (left <= 0) {
      delete b.fund; b.up = { manh: def.manh, prog: 0, t0: now(), until: now() + UPGRADE_MS };
      plog(p, `🧱 ${BUILDS[b.kind].name}: ресурсы внесены, начато улучшение до уровня ${next} «${def.name}» (стройка 24 ч, здание пока не работает).`);
      return { ok: true, started: true, took };
    }
    if (!moved) return { ok: false, error: 'no_res', res: lack };
    return { ok: true, started: false, took, need: rest };
  },
  ship_build(p, d) {
    const pid = Math.floor(Number(d.pid)), type = String(d.type || ''), sh = SHIPS[type]; if (!sh) return { ok: false, error: 'bad_ship' };
    const l = S.land[pid]; if (!l || l.o !== p.id) return { ok: false, error: 'not_yours' };
    const lvl = shipyardLvl(pid); if (!lvl) return { ok: false, error: 'req', need: 'shipyard' };
    if (lvl < sh.lvl) return { ok: false, error: 'yard_level', need: sh.lvl };
    if (p.shipq.filter((q) => q.pid === pid).length >= SHIP_QUEUE_MAX) return { ok: false, error: 'queue_full', max: SHIP_QUEUE_MAX };
    const lack = canPay(p, sh.cost); if (lack) return { ok: false, error: 'no_res', res: lack };
    pay(p, sh.cost); p.shipq.push({ id: nid('q'), pid, type, manh: sh.manh, prog: 0 });
    plog(p, `⚓ Заложен корабль: ${sh.name} (верфь участка №${pid + 1}, ${sh.manh} чел.-ч).`);
    return { ok: true };
  },
  ship_cancel(p, d) {
    const i = p.shipq.findIndex((q) => q.id === d.id); if (i < 0) return { ok: false, error: 'not_found' };
    const q = p.shipq[i]; p.shipq.splice(i, 1);
    const c = SHIPS[q.type].cost; for (const r in c) p.res[r] += Math.floor(c[r] * 0.5);
    return { ok: true };
  },
  sea_raid(p, d) { return seaRaid(p, String(d.target || ''), d.units, d.ships); },
  sea_trade(p, d) { // заморская торговля: груз в трюмы, флот уходит и возвращается с Gold
    return { ok: false, error: 'npc_cap' };   // BRAIN-0 L-2 (07.12.2026, «Всё в мозгу», №10): заморская торговля приостановлена — казна платит золото за товар, которого сервер не видит (до 30 млн 🪙 в сутки), ни разу не использовалась. Открыть с серверским складом (BRAIN-2) — убрать эту строку (маркер BRAIN-0 L-2); клиент покажет «Казна сегодня больше не выкупает»
    const res = String(d.res || ''), qty = Math.floor(Number(d.qty)); if (!RES.includes(res) || !(qty >= 1)) return { ok: false, error: 'bad_qty' };
    if (RAW_RES.includes(res)) return { ok: false, error: 'raw' };
    if (!perksOf(p).charter) return { ok: false, error: 'need_charter' };   // право возить товар за море (Олег 07.10)
    const fl = fleetOf(p, d.ships); if (fl.error) return { ok: false, error: fl.error };
    if (fl.range < SEA_TRADE_DIST) return { ok: false, error: 'too_far', need: SEA_TRADE_DIST };
    if (qty > fl.cargo) return { ok: false, error: 'no_cargo', max: fl.cargo };
    if ((p.res[res] || 0) < qty) return { ok: false, error: 'no_res', res };
    const day = new Date().toISOString().slice(0, 10); if (p.seaDay !== day) { p.seaDay = day; p.seaSold = 0; }
    const crownA = Math.floor(REF_PRICE[res] * SEA_TRADE_K) * qty;
    if (p.seaSold + crownA > SEA_TRADE_CAP_G) return { ok: false, error: 'npc_cap' };
    p.seaSold += crownA; p.res[res] -= qty;
    for (const k in fl.ships) p.ships[k] -= fl.ships[k];
    const until = now() + SEA_TRADE_DIST * VOYAGE_MIN_PER_DIST * 60_000;
    p.voyages.push({ id: nid('v'), kind: 'trade', name: 'Заморский рынок', ships: fl.ships, res, qty, crownA, start: now(), until });
    plog(p, `⛵ Флот ушёл за море с грузом: ${fmt(qty)} ${rr(res)}. Вернётся через ${SEA_TRADE_DIST * VOYAGE_MIN_PER_DIST} мин с ${fmt(crownA)} G.`);
    return { ok: true, until };
  },
  demolish(p, d) {
    const i = S.buildings.findIndex((x) => x.id === d.id && x.o === p.id); if (i < 0) return { ok: false, error: 'not_found' };
    const b = S.buildings[i];
    if (b.virt) return { ok: false, error: 'estate_build' };   // Ратушу и добычу поместья сносят в самом мире, не здесь
    S.buildings.splice(i, 1);
    if (!b.done) { const c = buildCost(b.kind, b.pid); for (const r in c) p.res[r] += Math.floor(c[r] * 0.5); }   // отмена стройки — 50% возврат
    return { ok: true };
  },
  assign(p, d) { // { pid, job, n } — сколько работников на этой работе (свои вольные + наёмные NPC)
    const pid = Math.floor(Number(d.pid)), job = String(d.job || ''), n = Math.max(0, Math.floor(Number(d.n) || 0));
    if (!PARCELS[pid] || !canUse(p, pid)) return { ok: false, error: 'not_yours' };
    if (!JOBS[job]) return { ok: false, error: 'bad_job' };
    if (n > 0 && job !== 'build' && !jobAllowed(p.id, pid, job)) return { ok: false, error: 'job_locked' };
    const cur = (p.workers[pid] || {})[job] || 0;
    if (JOBS[job].max && n > JOBS[job].max * Math.max(1, countBuildOn(pid, JOBS[job].need))) return { ok: false, error: 'job_max' };
    const parcelW = workersOn(p, pid) - cur + n;
    const capW = parcelWorkerCap(p, pid);   // на участке работает не меньше людей, чем живёт в домах лорда на нём
    if (parcelW > capW) return { ok: false, error: 'parcel_workers', max: capW };
    const total = workersTotal(p) - cur + n;
    if (total > housing(p.id) + 0) return { ok: false, error: 'housing', max: housing(p.id) };
    p.workers[pid] = p.workers[pid] || {}; p.workers[pid][job] = n;
    if (!n) delete p.workers[pid][job];
    p.idle = Math.max(0, (p.free || 0) - workersTotal(p));
    return { ok: true };
  },
  recruit(p, d) {
    const k = String(d.unit || ''), u = UNITS[k], n = Math.max(1, Math.floor(Number(d.n) || 1));
    if (!u) return { ok: false, error: 'bad_unit' };
    if (p.era < u.era) return { ok: false, error: 'era', need: u.era };
    if (u.need && !countBuild(p.id, u.need)) return { ok: false, error: 'req', need: u.need };
    if (unitsTotal(p) + n > unitCap(p.id)) return { ok: false, error: 'unit_cap', max: unitCap(p.id) };
    const g = u.crownA * n; if (p.crownA < g) return { ok: false, error: 'no_crownA', need: g };
    const cost = {}; for (const r in u.cost || {}) cost[r] = u.cost[r] * n;
    const lack = canPay(p, cost); if (lack) return { ok: false, error: 'no_res', res: lack };
    p.crownA -= g; S.treasury.crownA += g; pay(p, cost);
    p.units[k] = (p.units[k] || 0) + n;
    plog(p, `🛡️ Нанято: ${n} × ${u.name} за ${fmt(g)} G.`);
    return { ok: true };
  },
  disband(p, d) { const k = String(d.unit || ''), n = Math.max(1, Math.floor(Number(d.n) || 1)); if (!UNITS[k] || (p.units[k] || 0) < n) return { ok: false, error: 'no_units' }; p.units[k] -= n; return { ok: true }; },
  raid(p, d) { return raid(p, String(d.target || ''), d.units); },
  era(p) {
    const to = p.era + 1, e = ERAS[to]; if (!e) return { ok: false, error: 'max_era' };
    for (const r of e.req) if (!countBuild(p.id, r)) return { ok: false, error: 'req', need: r };
    if (e.oil && !myParcels(p.id).some((pid) => S.land[pid].oil)) return { ok: false, error: 'no_oil' };
    const c = crownPrice(e.ton), bad = chargeCrown(p, c); if (bad) return bad;
    p.era = to;
    plog(p, `📜 Грамота эпохи «${e.name}» получена ${paidTxt(p, c)}! Открыты новые постройки и войска.`);
    return { ok: true };
  },
  // Олег 20.10: торговля только в шатрах рынков на материках (guild.mjs), заявки и казна из веера закрыты
  order() { return { ok: false, error: 'market_tents' }; },
  cancel(p, d) { return cancelOrder(p, String(d.id || '')); },
  npc() { return { ok: false, error: 'market_tents' }; },
  queue_join(p) {
    if (S.births.queue.includes(p.id)) return { ok: false, error: 'already' };
    S.births.queue.push(p.id); plog(p, `⏳ Вы в очереди нерождённых душ: место ${S.births.queue.length}.`); return { ok: true };
  },
  queue_leave(p) { S.births.queue = S.births.queue.filter((x) => x !== p.id); return { ok: true }; },
  cert_enter(p, d) {
    const c = S.births.certs.find((x) => x.id === d.id && x.holder === p.id && x.state === 'new'); if (!c) return { ok: false, error: 'not_found' };
    c.state = 'used'; p.citizen = true; p.bornAt = c.pid; plog(p, `🌅 Вы родились в поселении №${c.pid + 1}. Голым и с пустыми руками — удачи!`); return { ok: true, pid: c.pid };
  },
  cert_sell(p, d) {
    const c = S.births.certs.find((x) => x.id === d.id && x.holder === p.id && x.state === 'new'); if (!c) return { ok: false, error: 'not_found' };
    const price = Math.floor(Number(d.price)); if (!(price >= 1 && price <= 100000)) return { ok: false, error: 'bad_price' };
    c.state = 'sale'; c.price = price; plog(p, `🏷️ Грамота рождения выставлена за ${price} CROWN.`); return { ok: true };
  },
  cert_buy(p, d) {
    const c = S.births.certs.find((x) => x.id === d.id && x.state === 'sale'); if (!c) return { ok: false, error: 'not_found' };
    if (c.holder === p.id) return { ok: false, error: 'own' };
    if (p.crown < c.price) return { ok: false, error: 'no_crown', need: c.price };
    const seller = S.players[c.holder], lord = S.players[c.lord];
    p.crown -= c.price;
    const toSeller = Math.floor(c.price * 0.9), toLord = Math.floor(c.price * 0.05), burn = c.price - toSeller - toLord;
    if (seller) { seller.crown += toSeller; plog(seller, `💰 Грамота рождения продана за ${c.price} CROWN (вам ${toSeller}).`); }
    if (lord) { lord.crown += toLord; plog(lord, `👑 +${toLord} CROWN: продана грамота души, рождённой в вашем поселении.`); }
    S.treasury.burnedCrown += burn;
    c.holder = p.id; c.state = 'new'; c.until = now() + NL.CERT_HOURS * H;
    plog(p, `📜 Куплена грамота рождения за ${c.price} CROWN.`);
    return { ok: true };
  },
  contract_post(p, d) { // лорд нанимает живого игрока: эскроу сразу блокируется
    const wage = Math.floor(Number(d.wage)), hours = Math.floor(Number(d.hours));
    if (!(wage >= 1000 && wage <= 1_000_000) || !(hours >= 1 && hours <= 168)) return { ok: false, error: 'bad_terms' };
    const esc = wage * hours; if (p.crownA < esc) return { ok: false, error: 'no_crownA', need: esc };
    if (S.contracts.filter((c) => c.lord === p.id && (c.state === 'open' || c.state === 'active')).length >= 10) return { ok: false, error: 'too_many' };
    p.crownA -= esc;
    S.contracts.push({ id: nid('k'), lord: p.id, wage, hours, escrow: esc, state: 'open', ts: now(), note: String(d.note || '').slice(0, 80) });
    plog(p, `📜 Вакансия: ${fmt(wage)} G/ч на ${hours} ч (заблокировано ${fmt(esc)} G).`); return { ok: true };
  },
  contract_accept(p, d) {
    const c = S.contracts.find((x) => x.id === d.id && x.state === 'open'); if (!c) return { ok: false, error: 'not_found' };
    if (c.lord === p.id) return { ok: false, error: 'own' };
    if (S.contracts.some((x) => x.state === 'active' && x.worker === p.id)) return { ok: false, error: 'busy' };
    c.state = 'active'; c.worker = p.id; c.start = now(); c.lastPay = now(); c.until = now() + c.hours * H;
    plog(p, `🤝 Вы наняты лордом ${S.players[c.lord]?.name}: ${fmt(c.wage)} G/ч. Всё, что сдаёте на склад, уходит ему.`);
    if (S.players[c.lord]) plog(S.players[c.lord], `🤝 ${p.name} принял вашу вакансию.`);
    return { ok: true };
  },
  contract_cancel(p, d) {
    const c = S.contracts.find((x) => x.id === d.id && (x.lord === p.id || x.worker === p.id) && (x.state === 'open' || x.state === 'active'));
    if (!c) return { ok: false, error: 'not_found' };
    tickContracts(now());
    if (c.state !== 'done') { c.state = 'done'; const lord = S.players[c.lord]; if (lord) { lord.crownA += c.escrow; c.escrow = 0; } }
    return { ok: true };
  },
};
function countBuildOn(pid, kind) { return kind ? S.buildings.filter((b) => b.pid === pid && b.kind === kind && b.done).length : 1; }

// ═══════════════════════ ВЫДАЧА СОСТОЯНИЯ ═══════════════════════
function meView(p) {
  const t = now();
  const parcels = usableParcels(p).map((pid) => {
    const own = !!(S.land[pid] && S.land[pid].o === p.id), reg = PARCELS[pid].region;
    return {
      ...parcelView(pid), debt: own ? Math.round(S.land[pid].debt || 0) : 0, taxWeek: own ? Math.round(crownAOfTon(S.land[pid].ton) * NL.TAX_WEEK * (S.land[pid].oil ? 2 : 1)) : 0,
      tenant: !own,   // поселенец: участок своего поместья на земле короля или другого лорда
      rent: (() => { const r = rentOf(p, pid); return r ? { pct: r.pct, to: r.to ? (S.players[r.to]?.name || 'Лорд') : null } : null; })(),
      th: thLvl(pid, p.id), transport: transportK(pid, p.id), workerCap: parcelWorkerCap(p, pid), maxB: TIERS[own ? S.land[pid].tier : 'hutor'].maxB,
      costs: Object.fromEntries(Object.keys(LEVELS).map((k) => [k, levelCost(k, 1, reg)])),
      builds: S.buildings.filter((b) => b.pid === pid && b.o === p.id).map((b) => {
        const defs = upDefs(b), lvl = b.lvl || 1, nx = defs && b.done ? defs[lvl + 1] : null, gate = nx && !b.up ? upgradeGate(p, b, lvl + 1) : null;
        return { id: b.id, kind: b.kind, done: !!b.done, prog: +(b.prog || 0).toFixed(2), manh: b.manh, virt: !!b.virt,
          ...(defs ? { lvl, lname: (defs[lvl] || {}).name || '', rate: (defs[lvl] || {}).rate || 0, house: (defs[lvl] || {}).house || 0,
            up: b.up ? { prog: +(b.up.prog || 0).toFixed(2), manh: b.up.manh, until: b.up.until || 0 } : null, fund: b.fund || null,
            next: nx ? { lvl: lvl + 1, name: nx.name, cost: nx.cost, rate: nx.rate || 0, house: nx.house || 0, lock: gate ? gate.error : null, need: gate ? gate.need : null } : null } : {}) };
      }),
      workers: p.workers[pid] || {},
      jobs: Object.keys(JOBS).filter((j) => j === 'build' || jobAllowed(p.id, pid, j)),
      yard: shipyardLvl(pid),
    };
  });
  const supNow = supK(supervisedFrac(p, t, t));
  const rates = zeroRes(); // выработка в час (оценка, без расхода сырья)
  for (const x of parcels) for (const j in x.workers) {
    if (j === 'build' || j === 'ship') continue; const job = JOBS[j], n = x.workers[j]; const parcel = PARCELS[x.id];
    let k = n * supNow; if (EXTRACT.has(j)) { k *= 0.8 + 0.1 * parcel.rich; if (job.resBonus) k *= job.resBonus[parcel.res] || (parcel.res2 && job.resBonus[parcel.res2] ? (job.resBonus[parcel.res2] + 1) / 2 : 1); }
    if (job.region) k *= transportK(x.id, p.id) * haulK(x.id);
    if (job.need === 'mine') k *= mineK(x.id);
    for (const r in job.out) rates[r] += job.out[r] * k;
    for (const r in job.inp || {}) rates[r] -= job.inp[r] * k;
  }
  // переработка: производство берёт сырьё со склада не быстрее своей мощности
  for (const b of S.buildings) {
    if (b.o !== p.id || !b.done || b.up || !PROD_OF[b.kind]) continue;
    const { raw, out } = REGIONS[PROD_OF[b.kind]], cap = prodRate(b);
    const q = (p.res[raw] || 0) > cap ? cap : Math.min(cap, Math.max(0, rates[raw]));   // запас есть — мощность полная; иначе столько, сколько приносят
    rates[raw] -= q; rates[out] += q;
  }
  for (const k in p.units) { const u = UNITS[k], n = p.units[k] || 0; for (const r in u.up) rates[r] -= u.up[r] * n; }
  const hired = Math.max(0, workersTotal(p) - Math.max(p.free || 0, housing(p.id)));
  let upCrownA = 0; for (const k in p.units) upCrownA += (UNITS[k].upCrownA || 0) * (p.units[k] || 0);
  return {
    id: p.id, name: p.name, crownA: ((ctx && ctx.ce && ctx.ce() && ctx.ce().on(p.id)) ? ctx.ce().nlCents(p.id) : Math.floor(p.crownA)) /* CE-SHOP: в режиме CROWN «золото» = центы счёта */, crown: Math.floor(nlCrownOf(p.id)) /* CE-CROWN */, res: Object.fromEntries(RES.map((r) => [r, Math.floor(p.res[r] || 0)])),
    rates: Object.fromEntries(RES.map((r) => [r, Math.round(rates[r])])), crownAPerH: -Math.round(hired * NL.WAGE_NPC + upCrownA),
    units: p.units, unitCap: unitCap(p.id), era: p.era, pack: p.pack, voucher: p.voucher || null,
    housing: housing(p.id), workers: workersTotal(p), free: p.free || 0, hired,
    shieldUntil: p.shieldUntil > t ? p.shieldUntil : 0, newbieUntil: newbieShield(p, t) ? p.created + NL.NEWBIE_SHIELD_H * H : 0, faucetIn: Math.max(0, NL.FAUCET_CD_MS - (t - (p.faucetTs || 0))),
    dep: p.dep.hour === Math.floor(t / H) ? p.dep.got : {}, worth: Math.round(worth(p)),
    atk: power(p, 'atk'), def: Math.round(power(p, 'def') * defenseMult(p, false)), parcels, log: p.log.slice(0, 30),
    orders: S.market.orders.filter((o) => o.o === p.id),
    certs: S.births.certs.filter((c) => c.holder === p.id && (c.state === 'new' || c.state === 'sale')),
    queuePos: S.births.queue.indexOf(p.id) + 1,
    contracts: S.contracts.filter((c) => (c.lord === p.id || c.worker === p.id) && c.state !== 'done').map((c) => ({ ...c, lordName: S.players[c.lord]?.name, workerName: c.worker ? S.players[c.worker]?.name : null })),
    raidCd: Math.max(0, NL.RAID_CD_MS - (t - (p.raidTs || 0))),
    ships: p.ships, shipq: p.shipq.map((q) => ({ ...q, prog: +(q.prog || 0).toFixed(2) })), voyages: p.voyages,
    needCoast: !S.coast,   // сервер ещё не знает, какие участки у воды — клиент пришлёт список
    // платные удобства (Олег 07.10)
    domains: DOMAINS.filter((d) => domOwner(d.id) === p.id).map(domainView), rentGot: Math.round(p.rentGot || 0), taxGot: ctx && ctx.taxGot ? ctx.taxGot(p.id) : {}, taxDue: ctx && ctx.taxDue ? ctx.taxDue(p.id) : {}, rentPaid: Math.round(p.rentPaid || 0),
    ...sgView(p),   // SG-CORE 09.11: arms, armsEq, sgGoods, sgSet, grades
    merch: (() => { try { return merchView(p); } catch (e) { console.error('[merch] view', e && e.message); return { on: false }; } })(),   // MERCH 10.11
    goods: goodsOf(p.id),   // Олег 15.10: купленное в «Хозтоварах»
    twin: twinOf(p, t),   // Олег 21.10: подписка на двойника { tier, until } или null
    tester: payFree(p), zbt: !isTester(p), supervised: supervisedFrac(p, t, t) > 0, supK: supK(supervisedFrac(p, t, t)),
    slots: buildSlots(p), slotsBusy: busyBuilds(p),
    perks: { stewardUntil: Math.max(0, perksOf(p).stewardUntil || 0) > t ? perksOf(p).stewardUntil : 0, guildUntil: (perksOf(p).guildUntil || 0) > t ? perksOf(p).guildUntil : 0,
      charter: !!perksOf(p).charter, slot3: !!perksOf(p).slot3, slot4: !!perksOf(p).slot4 },
    speed: Object.fromEntries(S.buildings.filter((b) => b.o === p.id && (!b.done || b.up)).map((b) => [b.id, speedPrice(b)])),
  };
}
function worldView(p) {
  const t = now();
  const lords = Object.values(S.players).map((x) => ({ id: x.id, name: x.name, worth: Math.round(worth(x) - (isTester(x) ? (x.crownA || 0) : 0)) /* тестовое золото разработчиков в рейтинг не идёт (Олег 02.11) */, era: x.era, parcels: myParcels(x.id).length,
    pow: Math.round(power(x, 'atk') + power(x, 'def')), shield: Math.max(x.shieldUntil > t ? x.shieldUntil : 0, newbieShield(x, t) ? x.created + NL.NEWBIE_SHIELD_H * H : 0) })).sort((a, b) => b.worth - a.worth).slice(0, 50);
  const tiers = {}; for (const k in TIERS) { let sold = 0; for (const pid in S.land) if (PARCELS[pid].tier === k) sold++; tiers[k] = { name: TIERS[k].name, total: TIER_TOTAL[k], sold, ton: +tierPriceTon(k).toFixed(3), crown: crownPrice(tierPriceTon(k)) }; }
  return {
    lords, tiers, camps: CAMPS.map((c) => ({ id: c.id, name: c.name, def: c.def, loot: c.loot, until: (S.camps[c.id] || {}).until > t ? S.camps[c.id].until : 0 })),
    raids: S.raids.slice(0, 25), treasury: { crownA: Math.round(S.treasury.crownA), burnedCrownA: Math.round(S.treasury.burnedCrownA), burnedCrown: Math.round(S.treasury.burnedCrown) },
    births: { total: S.births.total, queue: S.births.queue.length, perDay: (() => { let h = 0; for (const x of S.buildings) if (x.done && (x.kind === 'hut' || x.kind === 'stonehouse')) h++; return h ? +(NL.BIRTH_BASE_DAY + h * NL.BIRTH_HOUSE_DAY).toFixed(1) : 0; })() },
    certsForSale: S.births.certs.filter((c) => c.state === 'sale').map((c) => ({ id: c.id, price: c.price, pid: c.pid, seller: S.players[c.holder]?.name })),
    contracts: S.contracts.filter((c) => c.state === 'open').map((c) => ({ id: c.id, wage: c.wage, hours: c.hours, lordName: S.players[c.lord]?.name, note: c.note })),
    seaCamps: SEA_CAMPS.map((c) => ({ id: c.id, name: c.name, dist: c.dist, def: c.def, loot: c.loot, until: (S.camps[c.id] || {}).until > t ? S.camps[c.id].until : 0 })),
    domains: DOMAINS.map(domainView),
    oilVeins: S.oilVeins, season: { n: S.season.n, day: Math.floor((t - S.season.start) / (24 * H)) + 1, days: NL.SEASON_DAYS },
  };
}
const CATALOG = () => ({ cfg: { TON_CROWN_A: NL.TON_CROWN_A, TON_CROWN: NL.TON_CROWN, WAGE_NPC: NL.WAGE_NPC, MARKET_FEE: NL.MARKET_FEE, TAX_WEEK: NL.TAX_WEEK, SPEED_TON_PER_MANH: NL.SPEED_TON_PER_MANH, FAUCET_CD_MS: NL.FAUCET_CD_MS },
  res: RES, ref: REF_PRICE, tiers: TIERS, builds: BUILDS, bmax: BUILD_MAX_ON_PARCEL, jobs: Object.fromEntries(Object.entries(JOBS).map(([k, j]) => [k, { name: j.name, need: j.need, res: j.res, out: j.out, inp: j.inp }])),
  units: UNITS, eras: ERAS, packs: PACKS, shipyard: SHIPYARD, mine: MINE, ships: SHIPS,
  sea: { minPerDist: VOYAGE_MIN_PER_DIST, tradeK: SEA_TRADE_K, tradeDist: SEA_TRADE_DIST, queueMax: SHIP_QUEUE_MAX },
  perks: Object.fromEntries(Object.entries(PERKS).map(([k, d]) => [k, { name: d.name, hint: d.hint, need: d.need || null,
    crown: d.ton ? crownPrice(d.ton) : 0, day: d.day ? crownPrice(d.day) : 0, month: d.month ? crownPrice(d.month) : 0 }])),
  sup: { off: SUP_OFF, on: SUP_ON }, slotsBase: BUILD_SLOTS,
  conts: CONT_NAME, tax: { king: KING_TAX, min: TAX_MIN, max: TAX_MAX },
  regions: REGIONS, levels: LEVELS, core: CORE, haul: { perH: HAUL_PER_H, cart: CART_K, rail: RAIL_K }, th6Crown: TOWNHALL6_CROWN });

// ── постройки в 3D (Олег 05.10): общий список для мира — клиент ставит их на гектаре моделями из «Моделей» ──
// Запись: [id, участок, вид, готово 0/1, уровень, место на участке, владелец]. Место (slot) закрепляется за постройкой,
// чтобы после сноса соседней остальные не «переезжали». Версия — хэш списка: клиент шлёт свою и получает список только при изменении.
const NO_MODEL = new Set(['railway', 'walls']);
let bldView = null, bldViewT = 0;
function buildsPublic() {
  const t = now();
  if (bldView && t - bldViewT < 2000 && t >= bldViewT) return bldView;
  const used = {}; let ch = false;
  for (const b of S.buildings) if (b.slot != null) (used[b.pid] || (used[b.pid] = new Set())).add(b.slot);
  for (const b of S.buildings) {
    if (b.slot != null || NO_MODEL.has(b.kind) || b.virt) continue;   // virt — постройку уже показывает поместье
    const u = used[b.pid] || (used[b.pid] = new Set()); let n = 0; while (u.has(n)) n++;
    b.slot = n; u.add(n); ch = true;
  }
  if (ch) save();
  // 8-е поле — только у верфи: сколько лодок хозяина стоит у причала (Олег 06.10; в 3D рисуем не больше трёх).
  const nlb = S.buildings.filter((b) => b.slot != null && !b.virt).map((b) => { const r = [b.id, b.pid, b.kind, b.done ? 1 : 0, b.lvl || 1, b.slot, b.o]; if (b.kind === 'shipyard') { const sh = S.players[b.o]?.ships; r.push(Math.min(3, Math.max(0, Math.floor(sh?.boat || 0))), Math.min(2, Math.max(0, Math.floor(sh?.longboat || 0))), Math.min(1, Math.max(0, Math.floor(sh?.cog || 0))), Math.min(1, Math.max(0, Math.floor(sh?.carrack || 0))), Math.min(1, Math.max(0, Math.floor(sh?.caravel || 0)))); }
    // 13-е поле — до какого времени (сек) идёт улучшение (0 — не идёт); 14-е — сколько ещё внести до следующего уровня (треугольник у постройки).
    const defs = upDefs(b), nx = defs && b.done && !b.up ? defs[(b.lvl || 1) + 1] : null;
    if (b.up || nx) {
      while (r.length < 12) r.push(0);
      r.push(b.up ? Math.round((b.up.until || now() + UPGRADE_MS) / 1000) : 0);
      if (nx && (!nx.tier || TIER_RANK[tierOf(b.pid)] >= TIER_RANK[nx.tier])) { const need = {}; for (const k in nx.cost) need[k] = Math.max(0, nx.cost[k] - ((b.fund || {})[k] || 0)); r.push(need); }
    }
    return r; });
  const str = JSON.stringify(nlb); let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  bldView = { nlb, nlV: h.toString(36) + '.' + nlb.length }; bldViewT = t;
  return bldView;
}
/** Дрон 08.10 (14): квадрат лорда ставится только на продаваемых землях (владение без королевского месторождения). */
export function nlParcelCont(pid) { const p = PARCELS[Number(pid)]; return p ? p.cont : null; }   // S2FULL 23.11: материк гектара (огромный Сурмаг)
export function nlSquareOk(pid) { const p = PARCELS[pid], dm = p && p.dom >= 0 ? NL_GEO.domains[p.dom] : null; return !!dm && !dm.dep; }
export function nlBuilds(ver) { const v = buildsPublic(); return String(ver) === v.nlV ? {} : v; }

// ── поместье (Дрон 04.10) → экономика (Олег 07.10) ──
// Клиент сообщает, где стоит Ратуша его поместья и есть ли добыча и склад. Участок поместья становится «домом»
// игрока: там он строит как поселенец, даже если земля не его. Ратуша и добыча поместья уже стоят в мире,
// поэтому в экономике они появляются сами, первого уровня и бесплатно, и второй раз моделью не рисуются (virt).
// Олег 23.10: уровень построек поместья (Ратуша lv, переработка plv, дом hl) берётся из мира — там они улучшаются кружком;
// в панели у них нет своего улучшения (upgrade / upfeed отвечают estate_up), начатое панелью отменяется.
function syncHome(p, e) {
  if (!e || typeof e !== 'object') { if (p.home) { p.home = null; save(); } return; }
  const pid = Math.floor(Number(e.pid)); if (!(pid >= 0 && pid < LAND_N) || isIsle(pid)) return;
  const prod = { mine: 'mine', saw: 'lumber', mill: 'mill' }[String(e.prod || '')] || null;
  const lv = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const h = { pid, hall: !!e.hall, prod, wh: !!e.wh, lv: lv(e.lv) || 1, plv: lv(e.plv) || 1, hl: lv(e.hl) };
  if (JSON.stringify(h) !== JSON.stringify(p.home || null)) { p.home = h; save(); }
  const grant = (kind, l) => {
    l = Math.max(1, Math.min(LEVELS[kind].max, l || 1));
    const b = S.buildings.find((x) => x.o === p.id && x.pid === pid && x.kind === kind && (x.virt || kind !== 'hut'));   // дом — только свой виртуальный, построенные панелью не трогаем
    if (b) {
      if (!b.virt || b.lvl !== l || b.up || b.fund || !b.done) {
        b.virt = true; b.done = true; b.lvl = l; delete b.up; delete b.fund; bldViewT = 0; save();
      }
      return;
    }
    S.buildings.push({ id: nid('b'), o: p.id, pid, kind, manh: 0, prog: 0, done: true, lvl: l, virt: true, ts: now(), doneTs: now() });
    plog(p, `🏛️ ${BUILDS[kind].name} вашего поместья на участке №${pid + 1} учтена в экономике: ${l} уровень, как в мире. Улучшается кружком у постройки в мире.`);
    bldViewT = 0; save();
  };
  if (h.hall) grant('townhall', h.lv);
  if (h.hall && h.prod) grant(h.prod, h.plv);
  if (h.hall && h.hl > 0) grant('hut', h.hl);
}

// ═══════════════════════ HTTP ═══════════════════════
const rate = new Map();
function limited(id) { const t = now(); const r = rate.get(id) || { t, n: 0 }; if (t - r.t > 1000 || t < r.t) { r.t = t; r.n = 0; } r.n++; rate.set(id, r); return r.n > 12; }
function tgName(initData) { try { const _q = new URLSearchParams(String(initData || '')), _an = _q.get('kwalt'); if (_an) return _an.slice(0, 24); const u = JSON.parse(_q.get('user') || '{}');   /* Дрон 13.11: ник второго персонажа */ return String(([u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.username || 'Лорд')).slice(0, 24); } catch (_) { return 'Лорд'; } }

// ── Владения из пресейла (31.10.2026, Олег): покупатели земли на сервере пресейла получают её в игре, с замком у тех, кто его купил ──
// Файл mp-data/land-owners.json копирует с сервера 46 owners_pull.sh (раз в 2 мин и перед обнулением). Выполняется при старте и при смене файла.
const CASTLE_SPOTS = {"1":{"d":[0.83006,0.54534,0.11662],"q":[0.0514,-0.0277,-0.474,0.8786]},"2":{"d":[0.75042,0.38202,-0.53938],"q":[-0.2396,0.1469,-0.5016,0.8182]},"3":{"d":[0.29708,0.93421,-0.19747],"q":[-0.0981,0.0152,-0.1526,0.9833]},"4":{"d":[0.97724,0.01066,-0.21187],"q":[-0.0757,0.0749,-0.6992,0.7069]},"5":{"d":[0.35951,0.79026,-0.49623],"q":[-0.2509,0.0544,-0.2048,0.9445]},"6":{"d":[0.552,0.78992,0.26708],"q":[0.1286,-0.0405,-0.2975,0.9452]},"7":{"d":[0.89171,0.31668,-0.32336],"q":[-0.1339,0.0945,-0.569,0.8059]},"8":{"d":[-0.06397,0.98976,0.1276],"q":[0.0639,0.0021,0.0322,0.9974]},"9":{"d":[0.83405,-0.45009,-0.31903],"q":[-0.0828,0.1388,-0.8475,0.5057]},"11":{"d":[0.47387,-0.25132,0.84397],"q":[-0.2482,0.4126,0.751,-0.4518]},"12":{"d":[-0.05727,-0.17937,0.98211],"q":[0.0981,0.6295,0.7616,0.1186]},"13":{"d":[0.66804,0.19374,0.71847],"q":[0.3119,-0.2343,-0.553,0.7362]},"14":{"d":[0.05556,-0.51062,0.85801],"q":[-0.0267,0.4924,0.8687,-0.0471]},"15":{"d":[-0.12817,0.22726,0.96536],"q":[0.588,0.1544,0.2016,0.768]},"16":{"d":[-0.14815,0.48649,0.86103],"q":[0.4903,0.073,0.1279,0.859]},"17":{"d":[0.65329,-0.19969,0.7303],"q":[0.2368,-0.32,-0.7374,0.5457]},"18":{"d":[0.60883,-0.64,0.46875],"q":[-0.0896,0.2243,0.9011,-0.3601]},"19":{"d":[-0.26668,0.68708,0.67587],"q":[0.3564,0.0667,0.1715,0.916]},"21":{"d":[-0.67491,0.25202,-0.69352],"q":[-0.3072,-0.2132,0.5288,0.762]},"22":{"d":[0.01771,0.39203,-0.91978],"q":[-0.551,0.0124,-0.0188,0.8342]},"23":{"d":[-0.51736,-0.37815,-0.76769],"q":[-0.1919,-0.3779,0.8076,0.4101]},"24":{"d":[0.12562,-0.53485,-0.83556],"q":[0.0546,-0.4715,0.8743,-0.1013]},"25":{"d":[-0.5621,0.65558,-0.50424],"q":[-0.245,-0.0906,0.335,0.9053]},"26":{"d":[-0.21492,0.68655,-0.6946],"q":[-0.3703,-0.0566,0.1401,0.9166]},"27":{"d":[-0.599,0.75214,-0.27475],"q":[-0.1309,-0.0458,0.3268,0.9349]},"28":{"d":[0.36764,-0.64984,-0.66524],"q":[0.0906,-0.3442,0.9037,-0.2379]}};
let ownersMtime = 0;
function seedOwners() {
  const file = ctx.dataDir + '/land-owners.json';
  let st; try { st = fs.statSync(file); } catch (_) { return; }
  if (st.mtimeMs === ownersMtime) return;
  let rows; try { rows = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('[nl] land-owners.json не читается:', e.message); return; }
  if (!Array.isArray(rows)) return;
  ownersMtime = st.mtimeMs;
  nlApplyOwners(rows, 'land-owners.json');
}
/** LAND-SHOP 09.11: выдать владения/замки по списку проданных с 46 (файл land-owners.json, вебхук /nl/land-hook, список после покупки в Оружейной). Только добавляет. */
export function nlApplyOwners(rows, src) {
  if (!S || !Array.isArray(rows)) return;
  let doms = 0, castles = 0, skipped = 0;
  const kl = (ctx.getLand && ctx.getLand()) || {};
  for (const r of rows) {
    const dom = Math.floor(Number(r && r.domain)), o = String((r && r.tgid) || '');
    const dm = Number.isFinite(dom) ? DOMAINS[dom] : null;
    if (!dm || dm.dep || !/^[0-9]{3,20}$/.test(o)) { skipped++; continue; }
    const cur = S.domains[dom];
    if (cur && cur.o !== o) { console.warn('[nl] владение ' + dom + ' уже занято игроком ' + cur.o + ', покупатель пресейла ' + o + ' — пропуск'); skipped++; continue; }
    if (!cur) { S.domains[dom] = { o, ts: Number(r.paid_at) || now(), tax: TAX_DEF, price: dm.price, presale: true, ...(r.via ? { via: String(r.via).slice(0, 16) } : {}) }; doms++; }
    for (const pid of dm.pids) {
      if (!S.land[pid]) S.land[pid] = { o, tier: PARCELS[pid].tier, ton: 0, ts: now(), debt: 0, overdueSince: 0, oil: false, dom: dm.id };
      if (S.land[pid].o === o && (!kl[pid] || kl[pid].o !== o)) syncLandToWorld(pid);
    }
    const sp = CASTLE_SPOTS[dom];
    if (r.castle_at && sp && ctx.addBuild) { try { if (ctx.addBuild({ bid: 'castle-d' + dom + '-' + o, kind: 'industrial', key: 'castle_3', d: sp.d, q: sp.q, s: 1 })) castles++; } catch (e) { console.error('[nl] замок владения ' + dom + ':', e && e.message); } }
  }
  if (doms) { save(); bldViewT = 0; }
  if (doms || castles || src === 'land-owners.json') console.log('[nl] владения из пресейла (' + (src || 'файл') + '): строк ' + rows.length + ', новых ' + doms + ', замков ' + castles + ', пропущено ' + skipped);
}

export function nlInit(c) {
  ctx = c; FILE = c.dataDir + '/new-lands.json';
  try { sgInit({ dataDir: c.dataDir, shopStop: () => SHOP_STOP, ce: () => ctx && ctx.ce && ctx.ce(), S: () => S, plog, hydraOf: (id) => (ctx && ctx.hydraOf ? ctx.hydraOf(id) : null), ownedOf: (id) => (ctx && ctx.ownedOf ? ctx.ownedOf(id) : null) }); Object.assign(OPS, sgOps()); } catch (e) { console.error('[sg] init', e && e.message); }   // SG-CORE 09.11
  try { landInit({ S: () => S, DOMAINS, ce: () => ctx && ctx.ce && ctx.ce(), plog, save, applyOwners: nlApplyOwners, stopped: sgShopStopped, flush: () => flush() }); const nlParcelBuy = OPS.land_buy, lo = landOps(), sgLandBuy = lo.land_buy; Object.assign(OPS, lo); OPS.land_buy = function (p, d) { return d && d.pid != null && d.domain == null && nlParcelBuy ? nlParcelBuy.call(this, p, d) : sgLandBuy.call(lo, p, d); }; } catch (e) { console.error('[land] init', e && e.message); }   // LAND-SHOP 09.11
  try { merchInit({ dataDir: ctx && ctx.dataDir, ce: () => ctx && ctx.ce && ctx.ce(), S: () => S, plog, posOf: (id) => (ctx && ctx.posOf ? ctx.posOf(id) : null), ownedOf: (id) => (ctx && ctx.ownedOf ? ctx.ownedOf(id) : null), stoppedFor: (id) => sgShopStopped(id), tester: (id) => sgShopTester(id), hz: () => ({ goods: GOODS, domes: DOMES, twin: TWIN_PLANS }) }); Object.assign(OPS, merchOps()); merchWrap(OPS); } catch (e) { console.error('[merch] init', e && e.message); }   // MERCH 10.11: торговцы — после sgOps/landOps (оборачивает покупки)
  { // CE-PEG: цены хозтоваров, куполов и двойника — из таблицы якорных цен в GRAM (mp-data/crown-prices-gram.json); нет ключа — прежняя цена из кода
    const ORIG = {};
    const apply = () => { try {
      const ce = ctx && ctx.ce && ctx.ce(); if (!ce || !ce.pegA) return;
      for (const [pre, obj] of [['goods:', GOODS], ['dome:', DOMES], ['twin:', TWIN_PLANS]]) for (const k in obj) { const key = pre + k; if (ORIG[key] == null) ORIG[key] = obj[k].crownA; const a = ce.pegA(key); obj[k].crownA = a != null ? a : ORIG[key]; }
    } catch (_) {} };
    setTimeout(apply, 3000).unref?.(); setInterval(apply, 10000).unref?.();
  }
  load();
  // Перенос уже купленных гектаров (старый бесплатный тест) в Новые Земли — бесплатно, без долга.
  try {
    const old = c.getLand() || {};
    for (const k in old) {
      const pid = Number(k); if (S.land[pid] || !PARCELS[pid] || isIsle(pid)) continue;
      const o = String(old[k].o); player(o, old[k].n);
      S.land[pid] = { o, tier: PARCELS[pid].tier, ton: tierPriceTon(PARCELS[pid].tier), ts: old[k].ts || now(), debt: 0, overdueSince: 0, oil: false, migrated: true };
    }
  } catch (_) {}
  // Края теперь идут по материкам (07.10): производство, построенное по старому ресурсу гектара, становится
  // производством своего края с тем же уровнем, а носильщики переходят на сырьё края. Делается один раз.
  if (!S.geoV) {
    for (const b of S.buildings) {
      const parcel = PARCELS[b.pid]; if (!parcel || !PROD_OF[b.kind] || PROD_OF[b.kind] === parcel.region) continue;
      const to = REGIONS[parcel.region].prod;
      if (S.buildings.some((x) => x !== b && x.pid === b.pid && x.o === b.o && x.kind === to)) continue;
      const pl = S.players[b.o]; if (pl) plog(pl, `🗺️ Участок №${b.pid + 1} теперь в крае «${REGIONS[parcel.region].name}»: ${BUILDS[b.kind].name} стала постройкой «${BUILDS[to].name}» того же уровня.`);
      b.kind = to;
    }
    for (const id in S.players) {
      const w = S.players[id].workers || {};
      for (const pidS in w) {
        const parcel = PARCELS[Number(pidS)]; if (!parcel) continue; const mine = REGIONS[parcel.region].job;
        for (const j of ['wood', 'farm', 'iron']) if (j !== mine && w[pidS][j] > 0) { w[pidS][mine] = (w[pidS][mine] || 0) + w[pidS][j]; delete w[pidS][j]; }
      }
    }
    S.geoV = 1; save();
  }
  // Гектары как отдельная земля отменены (Олег 07.10): кто купил гектар до владений, получает всё владение, где он лежит.
  for (const id in S.players) twinGift(S.players[id]);   // Олег 24.10: подарок беты уже зашедшим
  if (S.geoV < 2) {
    for (const k of Object.keys(S.land)) {
      const pid = Number(k), l = S.land[k], parcel = PARCELS[pid]; if (!parcel || l.dom != null || parcel.dom < 0) continue;
      const dm = DOMAINS[parcel.dom]; if (dm.dep || S.domains[dm.id]) continue;
      S.domains[dm.id] = { o: l.o, ts: now(), tax: TAX_DEF, price: 0, granted: true };
      for (const q of dm.pids) { if (!S.land[q]) S.land[q] = { o: l.o, tier: PARCELS[q].tier, ton: 0, ts: now(), debt: 0, overdueSince: 0, oil: false, dom: dm.id }; try { syncLandToWorld(q); } catch (_) {} }
      const pl = S.players[l.o]; if (pl) plog(pl, '🏰 Гектары отменены: вместо участка №' + (pid + 1) + ' вам передано всё владение «' + dm.name + '» (' + CONT_NAME[dm.region] + ').');
    }
    S.geoV = 2; save();
  }
  // Остров Нубов ничей (Олег 07.10): гектар острова снимается с владельца, его постройки переезжают в поместье
  // или на другую землю хозяина.
  if (S.geoV < 3) {
    for (const k of Object.keys(S.land)) {
      const pid = Number(k); if (!isIsle(pid)) continue;
      const o = S.land[k].o, pl = S.players[o];
      delete S.land[k];
      if (!pl) continue;
      const to = homePid(pl) >= 0 && !isIsle(homePid(pl)) ? homePid(pl) : (myParcels(o)[0] ?? -1);
      if (to >= 0) {
        const used = new Set(S.buildings.filter((b) => b.pid === to && b.slot != null).map((b) => b.slot));
        for (const b of S.buildings) if (b.pid === pid && b.o === o) { b.pid = to; if (b.slot != null) { if (used.has(b.slot)) delete b.slot; else used.add(b.slot); } }
        if (pl.workers && pl.workers[pid]) { if (!pl.workers[to]) pl.workers[to] = pl.workers[pid]; delete pl.workers[pid]; }
      }
      plog(pl, '🏝 Остров Нубов теперь ничья земля: участок №' + (pid + 1) + ' больше не ваш' + (to >= 0 ? ', постройки с него перенесены на участок №' + (to + 1) + '.' : '.'));
    }
    for (const id in S.players) { const pl = S.players[id]; if (pl.home && isIsle(pl.home.pid)) pl.home = null; }
    S.geoV = 3; save();
  }
  try { const old = c.getLand() || {}; for (const k in old) if (isIsle(Number(k))) c.setLandOwner(Number(k), null); } catch (_) {}
  try { seedOwners(); } catch (e) { console.error('[nl] seedOwners', e && e.stack); }   // 31.10.2026: владения и замки из пресейла
  setInterval(() => { try { seedOwners(); } catch (e) { console.error('[nl] seedOwners', e && e.message); } }, 30000);
  setInterval(() => { try { tick(); } catch (e) { console.error('[nl] tick', e && e.stack); } }, NL.TICK_MS);
  setInterval(flush, 5000);
  process.on('SIGTERM', () => { try { flush(); } catch (_) {} });
  console.log(`[nl] Новые Земли: ${Object.keys(S.players).length} лордов, ${Object.keys(S.land).length} участков, ${S.buildings.length} построек`);
}

// ── Друзья (Дрон 04.11): заявка → подтверждение → дружба; друзья не бьют друг друга в PvP (проверка в клиенте у обоих). Разрыв — сразу снова можно.
// Свой файл mp-data/friends.json, чтобы обнуление экономики дружбу не стирало. FR.f[a][b] = время дружбы (у обоих), FR.q[кому][от кого] = время заявки.
let FR = null;
const FR_MAX = 100, FR_Q_MAX = 50;
function frLoad() {
  if (FR) return FR;
  try { FR = JSON.parse(fs.readFileSync(ctx.dataDir + '/friends.json', 'utf8')); } catch (_) { FR = null; }
  if (!FR || typeof FR !== 'object') FR = {};
  for (const k of ['f', 'q']) if (!FR[k] || typeof FR[k] !== 'object') FR[k] = {};
  return FR;
}
function frSave() { try { const f = ctx.dataDir + '/friends.json'; fs.writeFileSync(f + '.tmp', JSON.stringify(FR)); fs.renameSync(f + '.tmp', f); } catch (e) { console.error('[nl] friends save', e && e.message); } }
const frName = (id) => (S.players[id] && S.players[id].name) || 'Лорд';
function frView(p) {
  const F = frLoad(), me = p.id, t = now();
  const on = (id) => !!(S.players[id] && t - (S.players[id].seenTs || 0) < 3 * 60_000);
  const out = [];
  for (const to in F.q) if (F.q[to][me]) out.push({ id: to, name: frName(to) });
  return { ok: true,
    friends: Object.keys(F.f[me] || {}).map((id) => ({ id, name: frName(id), on: on(id) })),
    inc: Object.keys(F.q[me] || {}).map((id) => ({ id, name: frName(id), t: F.q[me][id] })),
    out };
}
function frLink(a, b) { const F = FR; (F.f[a] ||= {})[b] = now(); (F.f[b] ||= {})[a] = now(); if (F.q[a]) delete F.q[a][b]; if (F.q[b]) delete F.q[b][a]; }
export function nlAreFriends(a, b) { if (!ctx || !ctx.dataDir) return false; const F = frLoad(), x = F.f[String(a)]; return !!(x && x[String(b)]); }   // FR-RAID 07.12 (Дрон ← AnykeyAM): друзья не ломают ворота и склад друг друга
function friendsOp(p, d) {
  const F = frLoad(), me = p.id, op = String(d.op || 'list'), x = String(d.id || '').replace(/[^0-9]/g, '').slice(0, 20);
  if (op === 'list') return frView(p);
  if (!x || x === me) return { ok: false, error: 'fr_bad' };
  const nf = (id) => Object.keys(F.f[id] || {}).length;
  if (op === 'ask') {
    if (!S.players[x]) return { ok: false, error: 'fr_bad' };
    if (F.f[me] && F.f[me][x]) return { ...frView(p), msg: 'already' };
    if (nf(me) >= FR_MAX || nf(x) >= FR_MAX) return { ok: false, error: 'fr_max' };
    if (F.q[me] && F.q[me][x]) { frLink(me, x); frSave(); console.log(`[nl] friends ${me}+${x}`); return { ...frView(p), msg: 'linked' }; }   // он уже звал меня — сразу друзья
    let n = 0; for (const to in F.q) if (F.q[to][me]) n++;
    if (n >= FR_Q_MAX) return { ok: false, error: 'fr_max' };
    (F.q[x] ||= {})[me] = now(); frSave();
    return { ...frView(p), msg: 'sent' };
  }
  if (op === 'accept') {
    if (!(F.q[me] && F.q[me][x])) return { ok: false, error: 'fr_none' };
    if (nf(me) >= FR_MAX || nf(x) >= FR_MAX) return { ok: false, error: 'fr_max' };
    frLink(me, x); frSave(); console.log(`[nl] friends ${me}+${x}`);
    return { ...frView(p), msg: 'linked' };
  }
  if (op === 'decline') { if (F.q[me]) { delete F.q[me][x]; if (!Object.keys(F.q[me]).length) delete F.q[me]; } frSave(); return frView(p); }
  if (op === 'cancel') { if (F.q[x]) { delete F.q[x][me]; if (!Object.keys(F.q[x]).length) delete F.q[x]; } frSave(); return frView(p); }
  if (op === 'remove') {
    if (F.f[me]) delete F.f[me][x]; if (F.f[x]) delete F.f[x][me];
    frSave(); console.log(`[nl] friends ${me}-${x}`);
    return { ...frView(p), msg: 'removed' };
  }
  return { ok: false, error: 'bad_op' };
}

// SG-THREE 09.11 (Джарвис): проверка открытия магазина по id — для deploy3.sh и песочницы. Ключ CE_ADMIN_KEY в заголовке x-admin-key.
// Ничего не меняет: операции покупки вызываются на временном объекте игрока (не из S) с заведомо неверным товаром —
// ответ shop_stop (закрыто) или ошибка товара (открыто). Игроков не создаёт.
async function shopProbe(headers, d) {
  const k = String(process.env.CE_ADMIN_KEY || ''), got = String((headers && headers['x-admin-key']) || '');
  if (k.length < 16 || got.length !== k.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(k))) return { code: 403, body: { ok: false, error: 'auth' } };
  const ids = (Array.isArray(d.ids) ? d.ids : []).map(String).filter((x) => /^\d{1,15}$/.test(x)).slice(0, 8), out = {};
  for (const id of ids) {
    const fp = () => ({ id, name: '', crownA: 0, log: [], arms: {}, armsEq: { w: null, b: null }, sgGoods: {}, goods: {} });
    const call = async (op, a) => { try { const fn = OPS[op]; if (!fn) return 'no_op'; const x = await fn(fp(), a); return x && x.ok ? 'OK' : String(x && x.error); } catch (e) { return 'throw:' + (e && e.message); } };
    const r = { tester: sgShopTester(id), stop: sgShopStopped(id), priceE1: sgPriceC('g:bow:E1') };
    r.ops = {
      grade_buy: await call('grade_buy', { item: 'g:x:Z0' }), grade_repair: await call('grade_repair', { id: 'g:x:Z0' }), sg_buy: await call('sg_buy', { item: 'sg:none' }),
      goods_buy: await call('goods_buy', { item: '_none' }), dome_buy: await call('dome_buy', { item: '_none' }), twin_buy: await call('twin_buy', { term: '_none' }),
      land_buy: await call('land_buy', { domain: 1, cur: '_none' }), land_castle: await call('land_castle', { cur: '_none' }),
    };
    try { const L = OPS.land_list ? await OPS.land_list(fp()) : null; const l = L && L.land; r.land = !L ? null : !L.ok ? { error: L.error } : { on: !!l.on, open: !!l.open, stop: !!l.stop, sale: !!l.sale, n: (l.domains || []).length, crown: (l.domains || []).filter((x) => x.crown > 0).length, minCrown: Math.min(...(l.domains || []).map((x) => x.crown || Infinity)) }; } catch (e) { r.land = { error: String(e && e.message) }; }
    try { r.combat = { on: sgcOn(id), hit1500vs1000hp: sgcHit(id, '0', { k: 'a', dmg: 1500 }, { [id]: {}, 0: { mhp: 1000 } }) }; } catch (e) { r.combat = { error: String(e && e.message) }; }
    out[id] = r;
  }
  console.log('[sg] shop-probe ' + ids.join(','));
  return { code: 200, body: { ok: true, shopStop: SHOP_STOP, open: String(process.env.SG_SHOP_OPEN || '') === '1', testers: String(process.env.SG_SHOP_TESTERS || '').split(/[\s,;]+/).filter(Boolean).length, probe: out } };
}

export function nlHttp(req, res) {
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  let body = '', dead = false;
  req.on('data', (ch) => { body += ch; if (body.length > 20000) { dead = true; try { req.destroy(); } catch (_) {} } });
  req.on('end', () => {
    if (dead) return;
    let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
    if ((req.url || '').split('?')[0] === '/nl/land-hook') { const h = landHook(req.headers, d); return json(h.code, h.body); }
    if ((req.url || '').split('?')[0] === '/nl/shop-probe') { shopProbe(req.headers, d).then((h) => json(h.code, h.body), (e) => json(500, { ok: false, error: String(e && e.message) })); return; }   // SG-THREE 09.11   // LAND-SHOP 09.11: вебхук реестра земли (46), секрет X-Land-Secret
    const id = ctx.auth(d.initData);
    if (!id) return json(403, { ok: false, error: 'auth' });
    if (ctx.isAllowed && !ctx.isAllowed(id)) return json(403, { ok: false, error: 'closed' });   // ЗБТ: только разработчики и игроки из списка
    if (limited(id)) return json(429, { ok: false, error: 'rate' });
    const p = player(id, tgName(d.initData));
    tickPlayer(p, now());
    try { sparrowPack(p); } catch (e) { console.error('[nl] sparrowPack', e && e.message); }
    p.seenTs = now();   // лорд в игре: клиент отмечается раз в минуту (/nl/ping) и при любом действии
    if (d.est !== undefined) { try { syncHome(p, d.est); } catch (e) { console.error('[nl] home', e && e.message); } }
    const path = (req.url || '').split('?')[0];
    try {
      if (path === '/nl/ping') return json(200, { ok: true });
      if (path === '/nl/me') return json(200, { ok: true, me: meView(p), ...(d.cat ? { cat: CATALOG() } : {}), ...(d.world ? { world: worldView(p) } : {}) });
      if (path === '/nl/world') return json(200, { ok: true, world: worldView(p) });
      if (path === '/nl/market') return json(200, { ok: true, book: bookView(String(d.res || 'wood')) });
      if (path === '/nl/parcels') return json(200, { ok: true, parcels: PARCELS.map((x) => { const l = S.land[x.id]; return [x.tier[0], l ? l.o : 0, l && l.oil ? 1 : 0]; }), tiers: worldView(p).tiers });
      if (path === '/nl/parcel') { const pid = Math.floor(Number(d.pid)); if (!(pid >= 0 && pid < LAND_N)) return json(400, { ok: false, error: 'bad_parcel' }); return json(200, { ok: true, parcel: { ...parcelView(pid), builds: S.buildings.filter((b) => b.pid === pid && b.done).map((b) => b.kind) } }); }
      if (path === '/nl/friends') return json(200, friendsOp(p, d));   // Дрон 04.11: друзья
      if (path === '/nl/act') {
        const op = OPS[String(d.op || '')]; if (!op) return json(400, { ok: false, error: 'bad_op' });
        const fin = (r) => { r = r || { ok: false }; if (r.ok) { save(); bldViewT = 0; } console.log(`[nl] ${id} ${d.op} -> ${r.ok ? 'ok' : r.error}`); return json(200, { ...r, me: meView(p) }); };
        const r0 = op(p, d);
        if (r0 && typeof r0.then === 'function') { r0.then(fin, (e) => { console.error('[nl] act', d.op, e && e.stack); json(500, { ok: false, error: 'server' }); }); return; }   // LAND-SHOP 09.11: операции с сетью (46) — асинхронные
        return fin(r0);
      }
      return json(404, { ok: false, error: 'not_found' });
    } catch (e) { console.error('[nl] http', e && e.stack); return json(500, { ok: false, error: 'server' }); }
  });
}
