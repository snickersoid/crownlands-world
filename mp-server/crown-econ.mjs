// crown-econ.mjs — Claude 03.11.2026 (решения владельца 03.11, память crownlands-crown-economy.md):
// экономика CROWN «Новых Земель» под флагом crownEconomy. ПО УМОЛЧАНИЮ ВЫКЛЮЧЕНО ДЛЯ ВСЕХ.
//
// Единица счёта — «цент CROWN»: 1 единица = 0,01 CROWN = 1 старая голда (пересчёт 100 голды = 1 CROWN),
// поэтому вся арифметика золота в клиенте остаётся численно прежней, меняется источник истины (сервер) и показ.
//
// Счета игрока: dep — внесено (CROWN или GRAM, обменянный нами на DeDust); conv — «в игре» (пересчёт голды,
// доходы от игроков и купцов; не выводится); earn — добыто игрой и подтверждено сервером (кандидат к выводу,
// созревает 14 сут). Тратить можно всё; «только за игру» (items: play) — только conv+earn.
// 50% каждой траты сгорает (журнал crown-burn.jsonl; это обязательство сжечь с казны K2), 50% возвращается в фонд.
// Фонд выплат — казна K2 (300 тыс. CROWN, кошелёк НЕ развёрнут; здесь только учёт и чтение балансов).
// Вывод — отдельный флаг crownWithdraw (по умолчанию выключен; dry=true — заявки без перевода).
// Реальные свопы и переводы этот модуль НЕ делает никогда: только очереди и учёт (исполнитель — ce-chain, по «да» владельца).
//
// CE-BAG (03.11.2026, решение команды): CROWN игрока лежит в двух местах. «В сумке» (p.b) — при себе: при гибели лорда ВСЯ сумка падает
// на землю (общая кучка, лежит 1 ч, подобрать может любой рядом; подобравший получает её как «в игре»/conv, это не выводится).
// «На складе» (p.s) — в безопасности, при гибели не теряется. В каждом месте свои классы dep/conv/earn (earn с часами созревания).
// Переносы сумка<->склад пропорциональны составу места-источника (серверная операция xfer, клиенту доверия нет).
// Поступления (дроп, квесты, клад, выручка) — в сумку; пополнения (депозит) — на склад; тратится сначала сумка, затем склад (или как просит клиент).
// Файлы в /data: crown-econ-config.json (настройки, перечитываются на лету), crown-econ.json (состояние),
// crown-ledger.jsonl (все операции), crown-burn.jsonl (сжигание), crown-abuse.jsonl (подозрительное), crown-wd.jsonl (заявки вывода).
import fs from 'fs';
import crypto from 'crypto';

const DAY = 86400000, HOUR = 3600000, MIN = 60000;
const TEAM = ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'];   // Алексей, Олег, Дрон

export const DEFAULT_CFG = {
  _about: 'Экономика CROWN «Новых Земель» (Claude 03.11.2026). Суммы *_c — в центах CROWN (1 = 0,01 CROWN = 1 старая голда). Файл перечитывается на лету.',
  crownEconomy: { on: false, allow: TEAM },          // флаг экономики: on=false — выключено для всех, включая троих
  crownWithdraw: { on: false, dry: true },            // вывод: отдельный флаг; dry — заявки без перевода
  rate: 100,                                          // 100 голды = 1 CROWN
  burnPct: 0.5,                                       // сгорает доля каждой траты
  fund0: 300000,                                      // казна K2, CROWN
  k2: 'UQD4DR1P1N0jB_TY2_StwHs7VNyTdlq6uBtuRHZmZ0QcAx-h',
  jetton: 'EQAU00W6spteZHUV6UijgGkUXLT1ZP6E5NcDCYiUsGjtLzBs',
  pool: 'EQByE9rKDNG3GDrd23Gu0CzxZPVRrQCslYkG1w7smYSLqcGM',   // DeDust CROWN/GRAM
  lambda: 1,                                          // ручной множитель дропа (λ); авто: казна свободно < lamHalfAt → ×0,5
  lamHalfAt: 150000,
  drop: {
    perMin_c: 2500, perHour_c: 8000,                  // окна (25 и 80 CROWN)
    dayFull_c: 10000, dayHalf_c: 30000, dayMax_c: 25000,   // сутки: до 100 CROWN сырого — 100%, до 300 — 50%, дальше 10%; начислено не больше 250 CROWN
    posR: 90, posAgeMs: 30000,                        // заявка дропа — не дальше posR от последней позы (не старше posAgeMs)
    keyCdMs: 60000,                                   // один и тот же монстр — не чаще раза в минуту
    jumpDist: 400, jumpPauseMs: 15000,                // скачок позы > jumpDist за секунду — 15 с дроп не принимается
    bonusMax: 0.6,                                    // допуск на бонусы лута клиента (умения), сверх него срезается
    kinds: { deer: 30, wolf: 360, alpha: 630, skel: 45, bskel: 180, tguard: 768, tking: 1596, tomb: 210, other: 300 },   // потолок за одно убийство, голда (уже с ×2 луны, ×3 острова)   // WOLF-GOLD 10.12 (Дрон): wolf 120 → 360, alpha 210 → 630 — золото дневной стаи ×3
    src: { cave: 600, env: 1000, bear: 4000 },   // MOB-RARE 10.12: bear — тело медведя (легендарный ×10 — до 3 600 🪙)                    // потолок за одну заявку для пещер и монстров окружения
    // BRAIN-0 (07.12.2026, «Всё в мозгу», №1 E1 / №2 E2): потолки против скриптов — НЕ лимит добычи (лимиты сняты Олегом 23.11, drop.noLimit), а проверка темпа:
    // заявок и золота одного источника за минуту, час и сутки (по Москве) на игрока. Ставки в 3–5 раз выше лучшей честной игры за 14 дней (добыча руками):
    // env 9 заявок / 3 314 🪙 за минуту, 64 / 19 040 за час, 180 / 61 594 за сутки; cave 25 / 1 580, 212 / 16 020, 746 / 55 607; mob 30 / 5 660, 326 / 22 748, 2 074 / 195 894.
    // Честный игрок потолка не видит; скрипт упирается в него (отказ ceiling) и пишет drop_ceiling в crown-abuse.jsonl.
    // Выключить источник — обнулить его ставки в crown-econ-config.json (перечитывается за 3 с).
    ceil: {
      env: { nMin: 40, cMin: 15000, nHour: 250, cHour: 80000, nDay: 600, cDay: 250000 },
      cave: { nMin: 80, cMin: 8000, nHour: 600, cHour: 80000, nDay: 2200, cDay: 250000 },
      mob: { nMin: 90, cMin: 30000, nHour: 900, cHour: 100000, nDay: 6000, cDay: 800000 },
      bear: { nMin: 20, cMin: 20000, nHour: 200, cHour: 120000, nDay: 1000, cDay: 400000 },   // MOB-RARE 10.12
    },
    mobNull: 'reject',                                // BRAIN-0 E2: добыча с общего зверя без записи о бое (сервер не видел ударов этого лорда по нему) — отказ no_kill; 'allow' — как раньше
    mobNullGraceMs: 180000,                           // …кроме первых минут после старта мира: таблица зверей в памяти и при перезапуске пустеет, тело, убитое до перезапуска, должно дать добычу
    giftTicket_c: 5000,                               // подарок на билет с острова (один раз, в «в игре»)
  },
  quest: { earnTrust: 'T[12]' },                      // золото квестов с доверием T1/T2 — в «добыто», остальное — «в игре»
  pvp: { on: false, pct: 0.05, cap_c: 2000, burn: 0.1 },   // CE-BAG: старый PvP-налог 5% ВЫКЛЮЧЕН (вместо него при гибели падает вся сумка, второй раз не берём)
  bag: { dropLifeMs: 3600000, xferCdMs: 600, xferPerMin: 40, poseAgeMs: 45000, pvpLockMs: 12000, minDrop_c: 1, pickBigLog_c: 100000 },   // CE-BAG: кучка из сумки лежит 1 ч (с «Бережливым» 2 ч); перенос не чаще 40/мин; после удара игрока 12 с склад не принимает
  isle: { on: true, capC: 5000, ticketC: 5000, conts: ['kryazh', 'bor', 'niva'], offMs: 30000 },   // CE-ISLE: на острове сумка+склад (без внесённого dep) не больше capC; билет ticketC; оба в центах CROWN (5000 = 50 CROWN, как цена билета в игре)
  conv: { maxCrownA: 1000000, nlCrown: true },          // пересчёт голды при включении (потолок 1 млн голды = 10 тыс. CROWN); виртуальные CROWN мира 1:1
  withdraw: {
    weekMax: 300, delayDays: 14, feePct: 0.10, feeBurnShare: 0.5,
    minHours: 20, needIsland: true, minAccountDays: 14, minAmt: 10,
    investK: 0.025, investMax: 1200,                  // лимит/нед = 300 + min(1200; 2,5% вложенного)
    packGram: { traveler: 6, rider: 12, founder: 40, king: 120 }, packCrownPerGram: 1000,
  },
  stop: {
    rateDropRed: -0.25, rateDropYellow: -0.15,        // курс: сутки к 7 дням
    poolGramRed: 350, poolGramYellow: 450,
    wdOverDepRed: 1.0, wdOverDepYellow: 0.6, wdBudget7: 5000,   // вывод за 7 дн. к вводу за 7 дн. (+ бюджет казны CROWN/нед)
    treasuryRed: 60000, treasuryYellow: 150000,
    top10Red: 0.5, top10Yellow: 0.3, top10MinUsers: 20,
  },
  deposit: { watch: false, comment: 'NZ', swapLive: false, minGram: 0.5, since: 1793707000, k2raw: '0:<HEX_REDACTED>' },   // CE-DEP: since — секунды, события цепи раньше игнорируются (пополнение казны 300 тыс. и т.п.)
  monitor: { on: false, everyMin: 15 },
  // CE-PEG (решение владельца 03.11 ночью): цены в игре зафиксированы в GRAM (якорь anchor = 1000 CROWN за GRAM, под него писались все цены),
  // в CROWN пересчитываются по курсу = средняя цена пула DeDust за 24 ч (то же, что для GRAM-депозитов). Раз в everyMin курс двигается не более чем на stepPct,
  // всегда в границах floor..ceil (CROWN за 1 GRAM). fixed>0 — ручной курс (админка). on=false — цены как раньше (1 GRAM = anchor CROWN). Награды и дроп не пересчитываются.
  peg: { on: true, anchor: 1000, floor: 100, ceil: 3000, stepPct: 0.10, everyMin: 60, fixed: 0 },
  ref: { on: true, pct: 0.10, dayCapC: 200000, bot: 'NewCrownLandsBot', block: ['6522693092'] },   // CE-REF: рефереру 10% от траты приглашённого (из несжигаемой половины), потолок 2000 CROWN/сутки на реферера (центы)
  // CE-GEN (решение владельца 04.11.2026): 5% от суммы каждой траты (не transit) — держателям Genesis NFT, из несжигаемой половины после реферала:
  // итог траты 50% сжигание / 10% реферал / 5% Genesis / 35% фонд. Накопленное (t.genesis - t.genesisDone) раз в сутки уходит жетоном с казны K2
  // на кошелёк выплат хаба Crown Miner (скрипт ce-chain/genesis-k2.mjs, memo «Crown Lands: Genesis 5%»), хаб зачисляет в пул Genesis (game=lands).
  // Откат: genesis.on=false в crown-econ-config.json (перечитывается на лету).
  genesis: { on: true, pct: 0.05 },
  // GC-SPLIT 24.11 (Дрон, владелец): золото 🪙 (игровая валюта) и CROWN (токен) — раздельные счета. on: пополнение «NZ <id>» идёт на счёт CROWN игрока (p.cr),
  // в золото НЕ превращается. Выключить — on:false (перечитывается за 3 с; уже зачисленное на p.cr остаётся там). grantMax_c — потолок одной выдачи золота (админ-операция gold_grant), в 🪙.
  split: { on: false, grantMax_c: 1000000 },
  notify: { on: true, to: ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'] },
  // why траты → crown (можно за любой CROWN) | play (только за добытое игрой). Сила не продаётся (plan.md 3.1).
  items: {
    skin_reset: 'play', pass_full: 'play', wpn_reset: 'play', pet_reset: 'play', ticket: 'play',
    shop: 'crown', repair: 'crown', worker: 'crown', fold: 'crown', hz: 'crown', speed: 'crown', build: 'crown',
    cart_rent: 'crown', cart_buy: 'crown', ferry: 'crown', clan: 'crown', guild_buy: 'crown', slave: 'crown',
    market: 'crown', ship_rent: 'crown', slave_budget: 'crown', nl: 'crown', clan_treasury: 'crown', other: 'crown',
  },
  noBurn: ['market', 'ship_rent', 'slave_budget', 'clan_treasury'],   // переводы между игроками / в казну клана: не трата игре
  // BRAIN-0 E4 (07.12.2026, №19): траты с постоянной ценой — минимум называет здесь сервер (🪙 1:1), а не клиент (до этого читер платил 1 🪙 за сброс ценой 10 000).
  // Клиент прислал меньше — списывается эта цена (spend_floor в crown-abuse.jsonl). Строка — ключ таблицы цен (crown-prices-gram.json).
  // Ключи с переменной ценой (build, speed, hz, worker, cart_rent, slave, nl, market…) не тронуты: их до конца закрывает BRAIN-2.
  spendFix: { skin_reset: 10000, wpn_reset: 10000, pet_reset: 10000, pass_full: 100000, fold: 1000, ferry: 1000, ticket: 'ticket', cart_buy: 'world:cart1' },
};

const PAID_W = new Set(['skill_reset', 'pet_extra_life', 'pet_revive', 'potion_heal', 'potion_speed', 'potion_power', 'pet_food', 'tp_home', 'repair_kit']);   // CE-LAVKA 08.11: расходники Лавки (Олег #6385, да владельца)
const SHOP_W_STOP = true;   // Олег 07.11, задача 08.11 (да владельца): Оружейная лобби (трата w=shop, цену назначал клиент) закрыта и на сервере. Открыть — false, когда цены будет брать сервер   // CE-PAID: ключи таблицы GRAM = причина траты
let PTAB = null, PTABMT = -1, PTABAT = 0;   // CE-PEG: таблица якорных цен в GRAM (mp-data/crown-prices-gram.json)
/** Таблица якорных цен: { items: { ключ: { gram, note } } }. Правится командой, перечитывается за 5 с. Ключи: ticket, repair_full, pack:<id>, goods:<id>, dome:<id>, twin:<срок>, shop:<id>. */
export function pegTable() {
  const t = Date.now(); if (PTAB && t - PTABAT < 5000) return PTAB; PTABAT = t;
  let mt = 0; try { mt = fs.statSync(FILES.prices).mtimeMs; } catch (_) {}
  if (!mt) { PTAB = PTAB || { items: {} }; return PTAB; }
  if (mt !== PTABMT) { try { const j = JSON.parse(fs.readFileSync(FILES.prices, 'utf8')); PTAB = j && typeof j.items === 'object' ? j : { items: {} }; PTABMT = mt; } catch (e) { console.error('[ce] crown-prices-gram.json битый, прежние цены:', e && e.message); PTAB = PTAB || { items: {} }; } }
  return PTAB;
}
/** Якорная цена ключа в A-центах (gram x anchor x 100) или undefined. */
export function pegA(key) { const it = pegTable().items[key], g = it && Number(it.gram); return g > 0 ? Math.round(g * (Number(cfg().peg.anchor) || 1000) * 100) : undefined; }
/** Только цены ключей с gram (для клиента): { ключ: A-центы }. */
function pegPt() { const o = {}, its = pegTable().items; for (const k in its) { const g = Number(its[k] && its[k].gram); if (g > 0) o[k] = Math.round(g * (Number(cfg().peg.anchor) || 1000) * 100); } return o; }
let C = null, CFG = null, cfgMt = -1, cfgAt = 0, S = null, dirty = false, FILES = {};
const CE_BOOT = Date.now();   // BRAIN-0 E2: время старта мира — льготные минуты для добычи с тел, убитых до перезапуска
let GEO = null;   // CE-ISLE: география квестов (остров) — динамически, чтобы сбой чтения не ронял экономику
import('./quests-geo.mjs').then((m) => { GEO = m; }).catch((e) => { console.error('[ce] CE-ISLE: quests-geo не загружен, остров не определяется:', e && e.message); });

// ───────── CE-PEG: цены в GRAM, курс CROWN за GRAM ─────────
// Внутри игры (клиент и сервер мира) все цены лежат в «якорных центах» A: 1 A = 0,01 CROWN при курсе anchor (1 000 CROWN за GRAM). Реальные центы CROWN R = A x k,
// где k = текущий курс / anchor. Баланс игрока клиенту показывается в тех же A (R / k), поэтому весь код цен в игре остаётся прежним. Сервер — источник истины:
// списывает R = round(A x k) по СВОЕМУ курсу (клиентский курс сверяется и при расхождении игрок видит новую цену).
const pegS = () => (S.peg || (S.peg = { cpg: 0, raw: 0, at: 0, ver: 1, src: '', h: [] }));
export function pegK() { const f = cfg().peg; if (!f || f.on === false) return 1; const s = pegS(), a = Number(f.anchor) || 1000; return s.cpg > 0 ? s.cpg / a : 1; }
/** A (якорные центы) -> R (реальные центы CROWN), целое, не меньше 1 для положительной цены. */
export function pxR(a) { a = Number(a) || 0; if (!(a > 0)) return 0; return Math.max(1, Math.round(a * pegK())); }
/** R -> A (в меньшую сторону: клиенту нельзя показать больше, чем есть). */
export function pxA(r) { r = Number(r) || 0; if (!(r > 0)) return 0; return Math.floor(r / pegK() + 1e-9); }
const pegRC = (p, a) => { const x = a * pegK() + (p.pc || 0), r = Math.max(0, Math.floor(x + 1e-9)); p.pc = +(x - r).toFixed(6); return r; };   // начисление с переносом дробной части
const pegRS = (p, a) => { const x = a * pegK() + (p.ps || 0), r = Math.max(0, Math.round(x)); p.ps = +(x - r).toFixed(6); return r; };               // мелкое списание с переносом дробной части
export function pegView() { const f = cfg().peg || {}, s = pegS(); return { k: pegK(), cpg: s.cpg || 0, a: Number(f.anchor) || 1000, ver: s.ver || 0, src: s.src || '', raw: s.raw || 0, at: s.at || 0, on: f.on === false ? 0 : 1, ...(cfg().gold ? { g: 1 } : {}), ...(cfg().gold && splitOn() ? { sp: 1 } : {}) }; }   // GC-SPLIT: sp — счёт CROWN отдельно от золота   // GOLD2 20.11 (Олег): «gold»: 1 в crown-econ-config.json — игра показывает золото 🪙 (1 🪙 = 1 якорный цент), CROWN только при покупке
/** Текст цены в CROWN (до 2 знаков) из якорных центов — для сообщений сервера. */
export function pegText(a) { const r = pxR(a) / 100; return String(Math.round(r * 100) / 100).replace('.', ','); }
function pegUpdate(force) {
  const f = cfg().peg; if (!f || f.on === false || !S) return;
  const s = pegS(), t = Date.now();
  if (!force && s.at && t - s.at < (Number(f.everyMin) || 60) * MIN) return;
  let raw, src;
  if (Number(f.fixed) > 0) { raw = Number(f.fixed); src = 'ручной курс'; } else { const g = gramRate(); raw = g.cpg; src = g.src; }
  if (!(raw > 0)) return;   // нет данных пула — курс не трогаем
  const lo = Number(f.floor) > 0 ? Number(f.floor) : 1, hi = Number(f.ceil) > lo ? Number(f.ceil) : 1e9;
  const tgt = Math.min(hi, Math.max(lo, raw));
  let nx = tgt;
  if (s.cpg > 0) { const st = Math.max(0.001, Number(f.stepPct) || 0.1); nx = Math.min(s.cpg * (1 + st), Math.max(s.cpg * (1 - st), tgt)); nx = Math.min(hi, Math.max(lo, nx)); }
  nx = Math.round(nx * 100) / 100;
  s.raw = +raw.toFixed(2); s.at = t; s.src = src; s.tgt = +tgt.toFixed(2);
  if (nx !== s.cpg) {
    const old = s.cpg; s.cpg = nx; s.ver = (s.ver || 0) + 1;
    (s.h || (s.h = [])).push([t, nx, s.raw]); if (s.h.length > 200) s.h.splice(0, s.h.length - 200);
    jl('ledger', { k: 'peg', from: old, to: nx, raw: s.raw, tgt: s.tgt, ver: s.ver, src });
    console.log('[ce] CE-PEG курс', old, '->', nx, 'CROWN за GRAM (сырой', s.raw, src + ')');
  }
  dirty = true;
}

// ───────── файлы ─────────
function jl(file, rec) { try { fs.appendFileSync(FILES[file], JSON.stringify({ t: Date.now(), ...rec }) + '\n'); } catch (e) { console.error('[ce] journal', file, e && e.message); } }
function merge(a, b) { const o = Array.isArray(a) ? [...a] : { ...a }; for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a && typeof a[k] === 'object' && !Array.isArray(a[k])) o[k] = merge(a[k], b[k]); else o[k] = b[k]; } return o; }
export function cfg() {
  const t = Date.now();
  if (CFG && t - cfgAt < 3000) return CFG;
  cfgAt = t;
  let mt = 0; try { mt = fs.statSync(FILES.cfg).mtimeMs; } catch (_) {}
  if (!mt) { try { fs.writeFileSync(FILES.cfg, JSON.stringify(DEFAULT_CFG, null, 2)); mt = fs.statSync(FILES.cfg).mtimeMs; console.log('[ce] создан конфиг по умолчанию (выключено для всех)'); } catch (e) { console.error('[ce] cfg write', e && e.message); } }
  if (mt !== cfgMt) {
    cfgMt = mt;
    try { CFG = merge(DEFAULT_CFG, JSON.parse(fs.readFileSync(FILES.cfg, 'utf8'))); console.log('[ce] конфиг: crownEconomy', CFG.crownEconomy.on ? 'ВКЛ для ' + JSON.stringify(CFG.crownEconomy.allow) : 'выкл', '| вывод', CFG.crownWithdraw.on ? (CFG.crownWithdraw.dry ? 'вкл (сухой)' : 'ВКЛ') : 'выкл'); }
    catch (e) { console.error('[ce] cfg битый — экономика ВЫКЛЮЧЕНА до исправления:', e && e.message); CFG = merge(DEFAULT_CFG, { crownEconomy: { on: false }, crownWithdraw: { on: false } }); }
  }
  return CFG;
}
function writeCfg(patch) {
  const cur = (() => { try { return JSON.parse(fs.readFileSync(FILES.cfg, 'utf8')); } catch (_) { return {}; } })();
  const next = merge(cur, patch);
  try { fs.copyFileSync(FILES.cfg, FILES.cfg + '.prev'); } catch (_) {}
  fs.writeFileSync(FILES.cfg + '.tmp', JSON.stringify(next, null, 2)); fs.renameSync(FILES.cfg + '.tmp', FILES.cfg);
  cfgAt = 0; return cfg();
}
/** CE-BAG: старый счёт (p.dep/conv/earn) целиком уходит на склад (безопасно); сумка пуста. Идемпотентно. */
function migrateBag(p) {
  if (p.b && p.s) return;
  p.s = { dep: p.dep || 0, conv: p.conv || 0, earn: Array.isArray(p.earn) ? p.earn : [] };
  p.b = { dep: 0, conv: 0, earn: [] };
  delete p.dep; delete p.conv; delete p.earn; p.bagMig = Date.now();
  if (!Array.isArray(p.loss)) p.loss = [];
}
function load() {
  try { S = JSON.parse(fs.readFileSync(FILES.state, 'utf8')); } catch (e) { if (e && e.code !== 'ENOENT') console.error('[ce] state битый, начинаю пустой (старый — .broken):', e.message), fs.copyFileSync(FILES.state, FILES.state + '.broken-' + Date.now()); S = null; }
  if (!S || typeof S !== 'object') S = {};
  S.p = S.p || {}; S.wl = S.wl || {}; S.wd = S.wd || []; S.dep = S.dep || { seen: {}, list: [] }; S.gr = S.gr || {}; S.rm = S.rm || {};   // CE-REF: карта приглашённый -> реферер
  for (const id in S.p) migrateBag(S.p[id]);   // CE-BAG
  S.t = Object.assign({ drop: 0, quest: 0, treas: 0, conv: 0, npc: 0, dep: 0, depGram: 0, spend: 0, burn: 0, fund: 0, p2p: 0, pvp: 0, pvpBurn: 0, wdReq: 0, wdFee: 0, wdFeeBurn: 0, wdPaid: 0, wdCancel: 0, burnDone: 0, ref: 0, refOver: 0, refSkip: 0, bagLost: 0, bagTake: 0, expire: 0, genesis: 0, genesisDone: 0, genesisRetroDone: 0 }, S.t || {});   // CE-GEN
  S.gk = S.gk || {};   // CE-GEN: отметки переводов в пул Genesis (ключ = хэш транзакции)
  S.mer = S.mer || {};   // CE-MER: балансы торговцев
  S.stop = S.stop || { state: 'green', why: [], at: 0, paused: false, manual: false };
  S.chain = S.chain || { k2: null, pool: null, px: [] };
  S.seq = S.seq || 1;
}
function save() {
  if (!dirty) return;
  try { fs.writeFileSync(FILES.state + '.tmp', JSON.stringify(S)); fs.renameSync(FILES.state + '.tmp', FILES.state); dirty = false; }
  catch (e) { console.error('[ce] save', e && e.message); }
}
const touch = (p) => { dirty = true; if (p) p.v = (p.v || 0) + 1; };

// ───────── игрок ─────────
export function on(id) {
  const c = cfg().crownEconomy;
  if (!c || c.on !== true) return false;
  const a = Array.isArray(c.allow) ? c.allow.map(String) : [];
  return a.includes('*') || a.includes(String(id));
}
function P(id) {
  id = String(id);
  let p = S.p[id];
  if (!p) p = S.p[id] = { b: { dep: 0, conv: 0, earn: [] }, s: { dep: 0, conv: 0, earn: [] }, loss: [], wdn: 0, spent: 0, burned: 0, ms: 0, joined: Date.now(), ops: [], hist: [], kc: {}, win: [], day: { k: '', raw: 0, got: 0 }, v: 1, depC: 0, wallet: '' };
  return p;
}
const isInt = (n) => Number.isSafeInteger(n) && n > 0 && n <= 1e12;
const eSum = (a) => a.earn.reduce((s, x) => s + x[1], 0);
const lt = (a) => a.dep + a.conv + eSum(a);                 // CE-BAG: итог одного места (сумка или склад)
// HOLD-GOLD 02.12.2026 (Дрон ← AnykeyAM 7220299344: «нет возможности сложить золото в трюм»): трюм судна — третье место золота игрока (p.h), рядом
// с сумкой (p.b) и складом (p.s): при гибели цел, не грабится, входит в лимит острова, тратится последним. Перенос сумка <-> трюм — только
// серверной операцией xfer (dir hput / htake: ключ повтора, записи журнала парой с общим tx, сумма до == сумме после). Трюм заводится первым
// переносом (hp), у остальных игроков поля нет (ltH читает без создания). Было: CE-CROWN запрещал («хранить в трюме нельзя») — трюм был только в localStorage.
const ltH = (p) => (p.h ? lt(p.h) : 0);
const hp = (p) => p.h || (p.h = { dep: 0, conv: 0, earn: [] });
const isleUsed = (p) => ['b', 's'].reduce((u, k) => u + p[k].conv + eSum(p[k]), 0) + (p.h ? p.h.conv + eSum(p.h) : 0);   // HOLD-GOLD: и трюм
const earnSum = (p) => eSum(p.b) + eSum(p.s) + (p.h ? eSum(p.h) : 0);
const matOf = (a, t) => { const d = cfg().withdraw.delayDays * DAY; return a.earn.reduce((s, x) => s + (x[0] + HOUR + d <= t ? x[1] : 0), 0); };
const matSum = (p, t = Date.now()) => matOf(p.b, t) + matOf(p.s, t) + (p.h ? matOf(p.h, t) : 0);
const tot = (p) => lt(p.b) + lt(p.s) + ltH(p);
const rid = () => crypto.randomBytes(6).toString('hex');   // CE-BAG: был не определён для nlSpendC/nlCreditC
const placeView = (a) => ({ dep: a.dep, conv: a.conv, earn: eSum(a), tot: lt(a) });
export function bal(id) { const p = P(id); return { dep: p.b.dep + p.s.dep, conv: p.b.conv + p.s.conv, earn: earnSum(p), mat: matSum(p), tot: tot(p), bag: lt(p.b), sto: lt(p.s), hol: ltH(p), bagC: placeView(p.b), stoC: placeView(p.s), ...(p.h ? { holC: placeView(p.h) } : {}), cr: p.cr || 0 }; }   // HOLD-GOLD: hol — в трюме   // GC-SPLIT: cr — счёт CROWN (реальные центы), в золото не входит
function opSeen(p, k) { if (!k) return false; return p.ops.includes(k); }
function opNote(p, k) { if (!k) return; p.ops.push(k); if (p.ops.length > 400) p.ops.splice(0, p.ops.length - 400); }
function hist(p, k, n, w) { p.hist.unshift({ t: Date.now(), k, n, w }); if (p.hist.length > 40) p.hist.length = 40; }
function addEarn(a, n) { const h = Math.floor(Date.now() / HOUR) * HOUR, last = a.earn[a.earn.length - 1]; if (last && last[0] === h) last[1] += n; else a.earn.push([h, n]); }
function mergeEarn(dst, list) {   // CE-BAG: добытое хранится ведрами по часам [час, сумма], порядок по возрастанию часа
  const m = new Map(dst.earn.map((x) => [x[0], x[1]]));
  for (const [h, n] of list) m.set(h, (m.get(h) || 0) + n);
  dst.earn = [...m].sort((x, y) => x[0] - y[0]).filter((x) => x[1] > 0).map((x) => [x[0], x[1]]);
}
/** Снять до n с одного места в порядке классов order (добытое — новые часы первыми). Сколько снято. */
function takeFrom(a, n, order, br) {   // CE-REF: br — разбивка снятого по классам dep/conv/earn
  let left = n;
  for (const c of order) {
    if (left <= 0) break;
    if (c === 'earn') { for (let i = a.earn.length - 1; i >= 0 && left > 0; i--) { const v = Math.min(a.earn[i][1], left); a.earn[i][1] -= v; left -= v; if (br) br.earn += v; } a.earn = a.earn.filter((x) => x[1] > 0); }
    else { const v = Math.min(a[c], left); a[c] -= v; left -= v; if (br) br[c] += v; }
  }
  return n - left;
}
/** Снять n: сначала из сумки (pref 's' — сначала со склада), внутри места dep → conv → earn. play — без dep. */
function take(p, n, cur, pref, br) {
  const order = cur === 'play' ? ['conv', 'earn'] : ['dep', 'conv', 'earn'];
  const av = (a) => order.reduce((s, c) => s + (c === 'earn' ? eSum(a) : a[c]), 0);
  const places = [...(pref === 's' ? [p.s, p.b] : [p.b, p.s]), ...(p.h ? [p.h] : [])];   // HOLD-GOLD: трюм — последним
  if (places.reduce((s, a) => s + av(a), 0) < n) return false;
  let left = n;
  for (const a of places) { if (left <= 0) break; left -= takeFrom(a, left, order, br); }
  return left === 0;
}
const itemCur = (w) => (cfg().items[w] === 'play' ? 'play' : 'crown');

// ───────── CE-ISLE: Нуб-остров ─────────
// p.isl — игрок сейчас на острове (по позе, «липкий»: снимается позой вне острова дольше offMs или сразу после билета).
// Лимит: conv + добытое в сумке и на складе вместе (внесённое dep не считается). Все начисления идут через credit()/drop()/groundTake().
export function isleRoom(id) {
  const p = S && S.p[String(id)], ic = cfg().isle;
  if (!p || !p.isl || !ic || ic.on === false || cfg().drop.noLimit) return Infinity;   // GOLD-NOLIM-2311
  if (p.tk) return 0;   // билет куплен — пока лорд ещё на острове, ничего не начисляется
  const used = isleUsed(p);
  return Math.max(0, isleCapC() - used);
}
/** CE-PEG: потолок острова = ТЕКУЩАЯ цена билета в центах CROWN (следует за курсом); capFollow=false — старое фиксированное capC. */
function isleCapC() { if (cfg().drop.noLimit) return Infinity; const ic = cfg().isle; return ic.capFollow === false ? ic.capC : ticketR(); }   // GOLD-NOLIM-2311: без потолка острова
/** CE-PEG: цена билета в реальных центах: якорная (таблица, иначе isle.ticketC) x k. */
function ticketR() { const ic = cfg().isle, a = pegA('ticket'); return pxR(a != null ? a : ic.ticketC); }
const isleInfo = (p) => { const ic = cfg().isle, used = isleUsed(p); const cap = isleCapC(); return { cap, used, full: used >= cap ? 1 : 0 }; };
/** Билет: списание ticketC (только «за игру», без dep) и запись p.tk — одним синхронным шагом; повтор не списывает. Перенос на материк делает клиент по ответу/позе. */
function ticket(id, cont) {
  const p = activate(id), ic = cfg().isle, t = Date.now();
  if (p.tk) return { ok: true, dup: 1, cont: p.tk.c };
  if (!ic || !Array.isArray(ic.conts) || !ic.conts.includes(cont)) return { ok: false, err: 'bad' };
  if (!p.isl) return { ok: false, err: 'not_on_isle' };
  const price = ticketR();   // CE-PEG
  const r = spendP(id, price, 'ticket', 'tk:' + id);
  if (!r.ok) return r;
  p.tk = { t, c: cont };
  jl('ledger', { id, k: 'ticket', n: price, cont, pk: pegK() });
  if (C.heroPermit) { try { C.heroPermit(id, 'ticket'); } catch (_) {} }   // BRAIN-1a: лорд перенесётся на материк — разрешение прыжка
  touch(p); save();
  return { ok: true, cont };
}

/** Пересчёт голды при первом включении игроку (идемпотентно: p.cv). */
function activate(id) {
  const p = P(id);
  if (p.cv) return p;
  const c = cfg().conv;
  let crownA = 0, cart = 0, nl = 0, purse = 0, legacy = 0;
  { const L = legacyConv(id); crownA = L.a; purse = L.p; cart = L.g; legacy = L.hit; }   // BRAIN-0 E3 (07.12.2026, «Всё в мозгу», №3): золото первого включения — только из замороженной таблицы, профиль телефона не читается
  if (c.nlCrown && C.nlTakeCrown) { try { nl = Math.max(0, Math.floor(Number(C.nlTakeCrown(id)) || 0)); } catch (_) {} }
  const g = crownA + cart, maxA = c.maxCrownA ?? c.maxGold, capped = g > maxA;
  const gc = Math.min(g, maxA), purseC = Math.min(purse, gc), stoC = gc - purseC + nl * 100;   // CE-BAG: «при себе» остаётся в сумке, сундук/телега/виртуальные CROWN — на складе
  const centi = gc + nl * 100;
  p.b.conv += purseC; p.s.conv += stoC; S.t.conv += centi;
  p.cv = { t: Date.now(), crownA, cart, nl, centi, capped: capped ? 1 : 0, bag: purseC, sto: stoC };
  hist(p, 'conv', centi, 'conv→CROWN');
  jl('ledger', { id, k: 'conv', n: centi, crownA, cart, nl, capped: capped ? 1 : 0, bag: purseC, sto: stoC, legacy });
  if (capped) jl('abuse', { id, k: 'conv_cap', crownA: g, max: maxA });
  console.log('[ce] пересчёт', id, 'голда', g, '+ вирт. CROWN', nl, '→', (centi / 100).toFixed(2), 'CROWN');
  touch(p); save();
  return p;
}

// ───────── BRAIN-0 E3: первое включение экономики ─────────
// До 07.12.2026 сервер верил профилю телефона: сколько записано в surv:kw-inv (crownBag/crown) и телеге (surv:kw-wagon-v1.g) — столько и зачислял
// при первом включении (до потолка conv.maxCrownA), а запись в профиле делает сам телефон: новый аккаунт мог «принести» золото из ниоткуда.
// Теперь — только замороженная таблица mp-data/crown-conv-legacy.json ({ id: { a, p, g } }): её один раз собрали из профилей до выкладки
// (tools/ce-conv-legacy.mjs), позднейшие профили не читаются. Откат — вернуть чтение профиля (убрать блок с маркером BRAIN-0 E3).
let LEGACY = null;
function legacyConv(id) {
  if (LEGACY === null) { try { const j = JSON.parse(fs.readFileSync(FILES.legacy, 'utf8')); if (j && typeof j === 'object') LEGACY = j; } catch (_) {} }   // файла ещё нет или не читается — прочтём в следующий раз (null остаётся): включение без таблицы не должно списать игроку прежнее золото
  const e = LEGACY ? LEGACY[String(id)] : null;
  if (!e || typeof e !== 'object') return { a: 0, p: 0, g: 0, hit: 0 };
  const p = Math.max(0, Math.floor(Number(e.p) || 0)), a = Math.max(p, Math.max(0, Math.floor(Number(e.a) || 0))), g = Math.max(0, Math.floor(Number(e.g) || 0));
  return { a, p, g, hit: a + g > 0 ? 1 : 0 };
}

// ───────── казна и λ ─────────
function liabilities() { let s = 0; for (const id in S.p) s += tot(S.p[id]) + (S.p[id].cr || 0) /* GC-SPLIT */; for (const g of Object.values(S.gr)) s += g.q; for (const a of Object.values(S.mer || {})) s += lt(a) /* CE-MER */; for (const r of S.wd) if (r.st === 'queued' || r.st === 'approved') s += r.net; return s; }
export function book() {
  const f = cfg(), claims = liabilities() / 100, toBurn = (S.t.burn + S.t.wdFeeBurn + S.t.pvpBurn - S.t.burnDone) / 100;
  const genOut = ((S.t.genesisDone || 0) + (S.t.genesisRetroDone || 0)) / 100, genOwed = Math.max(0, (S.t.genesis || 0) - (S.t.genesisDone || 0)) / 100;   // CE-GEN
  const expected = f.fund0 + S.t.dep / 100 - S.t.wdPaid / 100 - S.t.burnDone / 100 - genOut;
  const onchain = S.chain.k2 && Number.isFinite(S.chain.k2.crown) ? S.chain.k2.crown : null;
  const free = Math.min(expected, onchain == null ? expected : onchain) - claims - toBurn - genOwed;
  return { fund0: f.fund0, expected: +expected.toFixed(2), onchain, claims: +claims.toFixed(2), toBurn: +toBurn.toFixed(2), genOwed: +genOwed.toFixed(2), free: +free.toFixed(2) };
}
function lam() { const f = cfg(); let l = Number(f.lambda); if (!(l >= 0 && l <= 2)) l = 1; if (book().free < f.lamHalfAt) l *= 0.5; return l; }

// ───────── начисления ─────────
function credit(id, n, acct, why, op, extra, place) {
  const p = P(id);
  if (!isInt(n)) return { ok: false, err: 'bad_amount' };
  if (opSeen(p, op)) return { ok: true, dup: 1, add: 0 };
  if (acct !== 'dep') {   // CE-ISLE: потолок на острове
    const room = isleRoom(id);
    if (room !== Infinity) {
      if (room <= 0) { jl('abuse', { id, k: 'isle_cap', n, w: why }); return { ok: true, add: 0, capped: 1 }; }
      if (n > room) { jl('abuse', { id, k: 'isle_cap_part', n, room, w: why }); n = room; }
    }
  }
  const pl = place === 's' ? p.s : p.b;   // CE-BAG: поступления — в сумку, пополнения — на склад
  if (acct === 'earn') addEarn(pl, n); else pl[acct === 'dep' ? 'dep' : 'conv'] += n;
  opNote(p, op); hist(p, acct === 'earn' ? 'earn' : acct, n, why);
  jl('ledger', { id, k: 'credit', acct, n, w: why, op, pl: place === 's' ? 's' : 'b', ...(extra || {}) });
  touch(p);
  return { ok: true, add: n };
}
// GC-SPLIT 24.11: счёт CROWN игрока p.cr (реальные центы CROWN) — отдельно от золота (сумка/склад). Пополнения NZ <id> идут сюда и в золото не превращаются.
// Не падает при гибели, не грабится, не бросается, золотые траты его не трогают. Тратится только на владение/замок за CROWN (nlSpendLand). Вывод — прежние правила.
const splitOn = () => { const f = cfg().split; return !!(f && f.on); };
function creditCr(id, n, why, op, extra) {
  const p = P(id);
  if (!isInt(n)) return { ok: false, err: 'bad_amount' };
  if (opSeen(p, op)) return { ok: true, dup: 1, add: 0 };
  p.cr = (p.cr || 0) + n;
  opNote(p, op); hist(p, 'cr', n, why);
  jl('ledger', { id, k: 'credit', acct: 'cr', n, w: why, op, cr: p.cr, ...(extra || {}) });
  touch(p);
  return { ok: true, add: n };
}
function spendP(id, n, why, op, opt = {}) {
  const p = P(id);
  if (!isInt(n)) return { ok: false, err: 'bad_amount' };
  if (opSeen(p, op)) return { ok: true, dup: 1 };
  const f = cfg(), cur = itemCur(why);
  const br = { dep: 0, conv: 0, earn: 0 };   // CE-REF
  if (opt.cr) { if (!((p.cr || 0) >= n)) return { ok: false, err: 'no_crown', need: n }; p.cr -= n; br.dep += n; br.cr = n; }   // GC-SPLIT: со счёта CROWN, класс как у внесённого
  else if (!take(p, n, cur, opt.pref, br)) return { ok: false, err: cur === 'play' && tot(p) >= n ? 'play_only' : 'no_crown', need: n };
  const transit = opt.transit === true || f.noBurn.includes(why);
  const burn = opt.burn != null ? Math.max(0, Math.min(n, Math.floor(opt.burn))) : transit ? 0 : Math.floor(n * f.burnPct);
  if (transit) S.t.p2p += n - burn; else { S.t.spend += n; S.t.fund += n - burn; }
  S.t.burn += burn; p.spent += n; p.burned += burn;
  let refPaid = 0;   // CE-REF: 10% рефереру из несжигаемой половины (сжигание не меняется)
  if (!transit && burn > 0) { try { refPaid = refPay(id, n, burn, br, why, op); } catch (e) { console.error('[ce] ref', e && e.message); } }
  let genPaid = 0;   // CE-GEN: 5% от траты — держателям Genesis (из несжигаемой половины, после реферала)
  if (!transit && burn > 0) { try { genPaid = genAccrue(id, n, burn, refPaid, why, op); } catch (e) { console.error('[ce] genesis', e && e.message); } }
  opNote(p, op); hist(p, 'spend', -n, why);
  jl('ledger', { id, k: transit ? 'transfer' : 'spend', n, burn, w: why, op, ...(opt.cr ? { cr: 1 } : {}), ...(refPaid ? { ref: refPaid } : {}), ...(transit ? {} : { gen: genPaid }) });   // CE-GEN: поле gen есть у всех трат после включения (по нему отделён перерасчёт задним числом)
  if (burn) jl('burn', { id, n: burn, w: why });
  touch(p);
  return { ok: true, burn, br };   // LAND-SHOP 09.11: br — разбивка снятого (для возврата nlRefundLand)
}

// ───────── CE-GEN: доля держателей Genesis ─────────
function genAccrue(id, n, burn, refPaid, why, op) {
  const f = cfg().genesis;
  if (!f || f.on === false) return 0;
  const g = Math.min(Math.floor(n * (Number(f.pct) || 0)), n - burn - (refPaid || 0));
  if (!(g > 0)) return 0;
  S.t.genesis = (S.t.genesis || 0) + g; S.t.fund -= g;
  jl('genesis', { op, id: String(id), n, g, w: why });
  return g;
}

// ───────── CE-REF: реферальные с трат приглашённого ─────────
// Реферер = пригласивший по ссылке @NewCrownLandsBot (users.ref_by в lands.db на 46; карта подтягивается GET /world/refmap, привязка навсегда).
// С каждой траты приглашённого (spendP, не transit, т.е. там, где сгорает 50%) рефереру 10% от суммы траты ИЗ НЕСЖИГАЕМОЙ половины.
// Класс: потрачено dep/earn -> рефереру earn (созревает 14 дн), потрачено conv -> conv (не выводится). Начисление на СКЛАД реферера.
const REF_ID = /^\d{3,20}$/;
let rpAt = 0, rpBusy = false;
const refOf = (id) => { const v = S && S.rm && S.rm[String(id)]; return v ? String(v) : ''; };
const dayKey = () => Math.floor(Date.now() / DAY);
function refPay(id, n, burn, br, why, op) {
  const f = cfg().ref;
  if (!f || !f.on) return 0;
  id = String(id);
  const r = refOf(id);
  if (!r || r === id) return 0;
  const block = Array.isArray(f.block) ? f.block.map(String) : [];
  if (block.includes(r) || block.includes(id)) return 0;
  const rp = S.p[r];
  if (!rp || !on(r)) { S.t.refSkip = (S.t.refSkip || 0) + 1; return 0; }            // реферер должен существовать в мире
  const ip = P(id);
  if (rp.wallet && ip.wallet && String(rp.wallet).toLowerCase() === String(ip.wallet).toLowerCase()) { jl('abuse', { id, k: 'ref_same_wallet', ref: r }); return 0; }   // один кошелёк = один игрок
  const want = Math.min(Math.floor(n * (Number(f.pct) || 0)), n - burn);              // 10% из несжигаемой половины
  if (!(want > 0)) return 0;
  const day = dayKey(), rf = rp.rf || (rp.rf = { d: day, n: 0, tot: 0, inv: {} });
  if (rf.d !== day) { rf.d = day; rf.n = 0; }
  const room = Math.max(0, (Number(f.dayCapC) || 0) - rf.n), pay = Math.min(want, room);
  if (pay < want) { S.t.refOver = (S.t.refOver || 0) + (want - pay); jl('ledger', { id: r, k: 'ref_over', inv: id, n: want - pay, cap: f.dayCapC, w: why, op }); }
  if (pay < want) { refIk(rf, id, 0, 0, want - pay); touch(rp); }   // REF-TAB 09.11: недоначисленное из-за лимита
  if (!(pay > 0)) return 0;
  const tt = br.dep + br.conv + br.earn;
  if (!(tt > 0)) return 0;
  const earnPart = Math.floor(pay * (br.dep + br.earn) / tt), convPart = pay - earnPart;   // округление в пользу «не выводится»
  let paid = 0, pE = 0, pC = 0, pI = 0;   // REF-TAB 09.11: разбивка по другу (выводимые / игровые)
  for (const [acct, part] of [['earn', earnPart], ['conv', convPart]]) {
    if (!(part > 0)) continue;
    const cr = credit(r, part, acct, 'реферал', '', { k: 'ref', inv: id, sp: n, src: why, op, cls: br.conv > 0 && br.dep + br.earn > 0 ? 'mix' : (br.conv > 0 ? 'conv' : (br.dep > 0 ? 'dep' : 'earn')) }, 's');
    const ad = (cr && cr.add) || 0; paid += ad; if (acct === 'earn') pE += ad; else pC += ad;
    if (cr && cr.ok && !cr.dup && ad < part) pI += part - ad;   // REF-TAB: срезано потолком острова
  }
  if (paid > 0) {
    rf.n += paid; rf.tot += paid; rf.inv[id] = (rf.inv[id] || 0) + paid; rf.at = Date.now();
    const ks = Object.keys(rf.inv); if (ks.length > 600) { ks.sort((a, b) => rf.inv[a] - rf.inv[b]); for (const k of ks.slice(0, ks.length - 500)) delete rf.inv[k]; }
    S.t.ref = (S.t.ref || 0) + paid; S.t.fund -= paid;
    touch(rp);
  }
  if (paid > 0 || pI > 0) { refIk(rf, id, pE, pC, 0, pI); touch(rp); }   // REF-TAB 09.11
  return paid;
}
function refView(id) {
  const f = cfg().ref || {}, p = S.p[String(id)], rf = p && p.rf, day = dayKey();
  return { on: f.on ? 1 : 0, pct: Number(f.pct) || 0, cap: Number(f.dayCapC) || 0, today: rf && rf.d === day ? rf.n : 0, tot: rf ? rf.tot : 0, n: rf ? Object.keys(rf.inv).length : 0, by: refOf(id) ? 1 : 0, link: 'https://t.me/' + (f.bot || 'NewCrownLandsBot') + '?start=ref_' + String(id) };
}
// ───────── REF-TAB 09.11: вкладка «Рефералы» — сколько принёс КАЖДЫЙ приглашённый ─────────
// rf.ik[inv] = { e: выводимые (созревают 14 дн), c: игровые (не выводятся), k: число начислений, o: не начислено из-за дневного лимита,
//   i: не начислено из-за потолка острова (только с 09.11 — в журнале у isle_cap нет «от кого»), at }
// (центы CROWN). Прошлое — из журнала crown-ledger.jsonl (k:'ref' / 'ref_over') один раз при старте (S.refBk), дальше — в refPay.
function refIk(rf, inv, e, c, o, i = 0) {
  const ik = rf.ik || (rf.ik = {}), r = ik[inv] || (ik[inv] = { e: 0, c: 0, k: 0, o: 0, at: 0 });
  r.e += e; r.c += c; r.o += o; if (i > 0) r.i = (r.i || 0) + i; if (e + c > 0) r.k++; r.at = Date.now();
  const ks = Object.keys(ik); if (ks.length > 600) { ks.sort((a, b) => (ik[a].e + ik[a].c) - (ik[b].e + ik[b].c)); for (const k of ks.slice(0, ks.length - 500)) delete ik[k]; }
}
function refBackfill() {
  if (S.refBk) return;
  const all = {}; let n = 0, first = 0;
  try {
    const txt = fs.readFileSync(FILES.ledger, 'utf8');
    let i = 0;
    while (i < txt.length) {
      let j = txt.indexOf('\n', i); if (j < 0) j = txt.length;
      const ln = txt.slice(i, j); i = j + 1;
      if (ln.indexOf('"k":"ref') < 0) continue;
      let x; try { x = JSON.parse(ln); } catch (_) { continue; }
      if ((x.k !== 'ref' && x.k !== 'ref_over') || !x.id || !x.inv) continue;
      const a = all[x.id] || (all[x.id] = {}), r = a[x.inv] || (a[x.inv] = { e: 0, c: 0, k: 0, o: 0, at: 0 }), v = Number(x.n) || 0, t = Number(x.t) || 0;
      if (x.k === 'ref_over') r.o += v; else { if (x.acct === 'earn') r.e += v; else r.c += v; r.k++; if (!first || t < first) first = t; }
      if (t > r.at) r.at = t; n++;
    }
  } catch (e) { if (!e || e.code !== 'ENOENT') console.error('[ce] REF-TAB журнал', e && e.message); }
  let m = 0;
  for (const rid in all) { const p = S.p[rid]; if (!p) continue; const rf = p.rf || (p.rf = { d: dayKey(), n: 0, tot: 0, inv: {} }); rf.ik = all[rid]; m++; }
  S.refBk = Date.now(); S.refSince = first || S.refBk; dirty = true;
  console.log('[ce] REF-TAB: из журнала записей ' + n + ', рефереров ' + m);
}
/** Вкладка «Рефералы» (POST /kingdoms/crown op:'refs'): ссылка, итоги и список приглашённых с разбивкой начислений. */
function refList(id) {
  id = String(id);
  const v = refView(id), p = S.p[id], rf = (p && p.rf) || {}, ik = rf.ik || {}, inv = rf.inv || {};
  const ids = new Set();
  for (const k in S.rm || {}) if (String(S.rm[k]) === id) ids.add(k);
  for (const k in ik) ids.add(k);
  for (const k in inv) ids.add(k);
  const now = Date.now(), list = [], sum = { e: 0, c: 0, o: 0, i: 0, k: 0 };
  let act = 0, payers = 0;
  for (const k of ids) {
    const r = ik[k] || { e: 0, c: 0, k: 0, o: 0, at: 0 }, q = S.p[k];
    let s = 0, nm = '';
    try { s = C.seenOf ? Number(C.seenOf(k)) || 0 : 0; } catch (_) { /* */ }
    try { nm = C.nameOf ? String(C.nameOf(k) || '') : ''; } catch (_) { /* */ }
    const tot = r.e + r.c;
    sum.e += r.e; sum.c += r.c; sum.o += r.o; sum.i += r.i || 0; sum.k += r.k;
    if (s && now - s < 3 * DAY) act++;
    if (tot > 0) payers++;
    list.push({ n: nm.slice(0, 32), h: k.slice(-4), j: (q && q.joined) || 0, s, e: r.e, c: r.c, k: r.k, o: r.o, i: r.i || 0, at: r.at || 0, t: tot });
  }
  list.sort((a, b) => b.t - a.t || (b.s || b.j) - (a.s || a.j));
  return { ok: true, ...v, since: S.refSince || S.refBk || 0, all: list.length, act, payers, sum, list: list.slice(0, 300) };
}
async function pullRef(force) {
  const f = cfg().ref;
  if (!f || !f.on || rpBusy) return;
  const t = Date.now();
  if (!force && t - rpAt < 55000) return;
  const url = process.env.LANDS_NOTIFY_URL || '', sec = process.env.LANDS_NOTIFY_SECRET || '';
  if (!url || !sec) return;
  rpBusy = true; rpAt = t;
  try {
    const r = await fetch(url.replace(/\/world\/notify$/, '/world/refmap'), { headers: { 'x-world-secret': sec }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    if (!j || !j.ok || !j.map || typeof j.map !== 'object') throw new Error('bad json');
    S.rm = S.rm || {};
    let add = 0;
    for (const k in j.map) { const v = String(j.map[k]); if (REF_ID.test(k) && REF_ID.test(v) && v !== k && !S.rm[k]) { S.rm[k] = v; add++; } }   // привязка навсегда: первый реферер не меняется
    S.rmAt = Date.now(); dirty = true;
    if (add) console.log('[ce] CE-REF: карта рефереров +' + add + ', всего ' + Object.keys(S.rm).length);
  } catch (e) { console.error('[ce] CE-REF pull', e && e.message); }
  finally { rpBusy = false; }
}
/** Для бота: GET .../kingdoms/crown-admin-ref?id=<tgid> с заголовком x-world-secret. */
function refHttp(req, res, u) {
  const sec = process.env.LANDS_NOTIFY_SECRET || '', got = String(req.headers['x-world-secret'] || '');
  if (!sec || got.length !== sec.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(sec))) return J(res, 403, { ok: false, error: 'forbidden' });
  const id = String(u.searchParams.get('id') || '');
  if (!REF_ID.test(id)) return J(res, 400, { ok: false, error: 'bad_id' });
  const v = refView(id), p = S.p[id], rf = (p && p.rf) || { inv: {} };
  const list = Object.keys(rf.inv).map((k) => ({ id: k, n: rf.inv[k] })).sort((a, b) => b.n - a.n).slice(0, 30);
  let inWorld = 0; for (const k in S.rm || {}) if (S.rm[k] === id && S.p[k]) inWorld++;
  return J(res, 200, { ok: true, today: v.today, tot: v.tot, cap: v.cap, pct: v.pct, inWorld, list });
}

/** Заявка дропа (клиент только просит, сумму решает сервер). */
/** CE-UX: сколько сырой добычи за сутки (по Москве) и границы ступеней: до full — 100%, до half — 50%, дальше 10%. */
function ceDayInfo(p) {
  const D = cfg().drop, dk = new Date(Date.now() + 3 * HOUR).toISOString().slice(0, 10);
  if (D.noLimit) return { raw: p.day && p.day.k === dk ? p.day.raw : 0, full: 0, half: 0 };   // GOLD-NOLIM-2311: лимита нет — строку не показываем
  return { raw: p.day && p.day.k === dk ? p.day.raw : 0, full: D.dayFull_c, half: D.dayHalf_c };
}
// ELITE-WOLF 09.12 (Дрон): добыча элитного вожака — ровно 100 000 🪙 на вожака, поровну между бившими (их помнит server.mjs, C.ewWho),
// без дневных ступеней и потолков темпа: элитных вожаков не больше 3 в сутки (server.mjs ewKill). Первому взявшему — оружие «Эксклюзив от природы».
const EW_GOLD = 100000, EW_WPN = ['sword1h', 'bow', 'staff', 'sling'];
function ewDrop(id, p, d, key, g, t, bad) {
  const D = cfg().drop, who = C.ewWho ? C.ewWho(key) : null;
  if (!who) return bad('no_kill');
  if (!who.includes(String(id))) return bad('not_killer');
  const pos = Array.isArray(d.pos) && d.pos.length === 3 ? d.pos.map(Number) : null;
  if (!p.lp || t - p.lp.t > D.posAgeMs) return bad('no_pose');
  if (pos && pos.every(Number.isFinite)) { const dd = Math.hypot(pos[0] - p.lp.x, pos[1] - p.lp.y, pos[2] - p.lp.z); if (dd > D.posR) return bad('far', { dd: Math.round(dd) }); }
  if (p.jumpT && t - p.jumpT < D.jumpPauseMs) return bad('jump');
  if (C.heroHold && C.heroHold(id)) return bad('jump');
  if (!S.ew) S.ew = {};
  for (const k in S.ew) if (t - S.ew[k].t > 3 * 86400000) delete S.ew[k];
  const e = S.ew[key] || (S.ew[key] = { t, g: 0, u: {}, w: '', wp: '' });
  const got = e.u[id] || 0, per = Math.ceil(EW_GOLD / Math.max(1, who.length));
  const want = Math.min(g, per - got, EW_GOLD - e.g);
  if (!(want > 0)) return bad('dup_key');
  const opk = 'ew:' + key + ':' + id + ':' + got, lt = ltCut(id, p, 'mob', key, 'ealpha', want, opk);   // LAND-TAX 16.12: доля хозяину гектара или королю — из той же доли охотника
  const r = want - lt.n > 0 ? credit(id, want - lt.n, 'earn', 'drop:mob:ealpha', opk, { g, key, who: who.length, ...(lt.n ? { lt: lt.n } : {}) }) : { ok: true, add: 0 };
  if (!r.ok) return { ok: false, err: r.err || 'bad', b: bal(id), v: p.v };
  const add = r.add || 0;
  if (add > 0 || lt.n > 0) { e.g += add + lt.n; e.u[id] = got + add + lt.n; S.t.drop += add + lt.lord; }
  let wp = '';
  if (!e.w && add > 0) { e.w = String(id); e.wp = wp = EW_WPN[crypto.randomInt(EW_WPN.length)]; }
  p.kc[key] = t; dirty = true;
  try { fs.appendFileSync(C.dataDir + '/elite-wolf.jsonl', JSON.stringify({ t, ev: 'gold', k: key, id: String(id), g, add, tot: e.g, who: who.length, ...(wp ? { wpn: wp, ex: 25 } : {}) }) + '\n'); } catch (_) {}
  return { ok: true, add, ...(lt.n ? { lt: lt.v } : {}), ...(wp ? { ewp: wp } : {}), b: bal(id), v: p.v };
}
// MOB-RARE 10.12 (Дрон): редкость общего зверя от сида — то же, что client/src/mob-rare.ts rareTier (менять только вместе): 40% обычные, 50% ×3, 7% ×6, 3% ×10.
// RARE-SHARE 14.12.2026 (Дрон: «с 3 звёздами очень мало, с 2 чуть чуть больше, с 1 звездой много, обычных не менять»): было 30/20/10, стало 50/7/3; обычные и множители RARE_K не менялись.
const RARE_K = [1, 3, 6, 10];
export function rareTier(seed) { let h = Math.imul((seed >>> 0) ^ 0x5bd1e995, 0x2c1b3c6d); h ^= h >>> 15; h = Math.imul(h, 0x297a2d39); h ^= h >>> 13; const u = (h >>> 0) / 4294967296; return u < 0.4 ? 0 : u < 0.9 ? 1 : u < 0.97 ? 2 : 3; }   // RARE-SHARE 14.12.2026 (Дрон)
// LAND-TAX 16.12.2026 (Дрон): золото со зверя (волк, олень, вожак — ключ w…, медведь), взятое на чужом гектаре, — доля хозяину гектара по его ставке
// (сразу на его склад, запись credit drop:landtax с from/pid/pct), на ничьей земле — доля короля (не начисляется никому, счётчик S.t.kingG и land-tax.jsonl).
// Гектар — по последней позе на сервере (p.lp), не по слову клиента. Свой гектар, вода, Остров нубов — без налога. Добыча не растёт: охотнику add − доля, хозяину доля.
function ltCut(id, p, src, key, kind, add, opk) {
  const z = { n: 0, lord: 0, v: null };
  if (!(add > 0) || !C.landTaxAt || !(src === 'bear' || (src === 'mob' && key[0] === 'w'))) return z;
  if (isleRoom(id) !== Infinity) return z;
  let lt = null; try { lt = C.landTaxAt(id, p.lp); } catch (_) {}
  if (!lt || !(lt.pct > 0)) return z;
  const n = Math.min(add, Math.floor(add * lt.pct / 100));
  if (!(n > 0)) return z;
  let lord = 0;
  if (lt.o) { const r = credit(lt.o, n, 'earn', 'drop:landtax', 'lt:' + opk, { from: String(id), pid: lt.pid, pct: lt.pct, src, kind }, 's'); lord = r.add || 0; try { if (lord && C.landTaxGot) C.landTaxGot(lt.o, lord, false); } catch (_) {} }
  else { S.t.kingG = (S.t.kingG || 0) + n; try { if (C.landTaxGot) C.landTaxGot('', n, true); } catch (_) {} }
  try { fs.appendFileSync(C.dataDir + '/land-tax.jsonl', JSON.stringify({ t: Date.now(), id: String(id), k: 'gold', pid: lt.pid, o: lt.o || 'king', pct: lt.pct, src, kind, g: add, n, lord }) + '\n'); } catch (_) {}
  return { n, lord, v: { n, pct: lt.pct, w: lt.o ? 'lord' : 'king', nm: lt.o ? String(lt.n || '').slice(0, 24) : '' } };
}
function drop(id, d) {
  const f = cfg(), D = f.drop, p = activate(id), t = Date.now();
  const src = String(d.src || ''), key = String(d.key || '').slice(0, 20);
  let kind = String(d.kind || '').slice(0, 12);
  const g = Math.floor(Number(d.g) || 0);
  const bad = (err, x) => { jl('abuse', { id, k: 'drop_' + err, src, kind, key, g, ...(x || {}) }); return { ok: false, err, b: bal(id), v: p.v }; };
  if (!(g > 0) || g > 1e7) return { ok: false, err: 'bad', b: bal(id), v: p.v };
  if (src === 'gift_ticket') {
    if (p.giftT) return { ok: false, err: 'dup', b: bal(id), v: p.v };
    const n = Math.min(Number(d.pk) > 0 ? pxR(g) : g, D.giftTicket_c > 0 ? ticketR() : 0);   // CE-PEG: просьба клиента в A -> R, но не больше цены билета
    p.giftT = t; const r = credit(id, n, 'conv', 'gift_ticket', 'gift_ticket:' + id);
    save(); return { ok: true, add: r.add || 0, b: bal(id), v: p.v };
  }
  let cap;
  if (src === 'mob') {
    if (!/^[wmlne]\d{1,10}$/.test(key)) return bad('key');
    if (C.mobKind) { const ks = String(C.mobKind(key) || '').slice(0, 12); if (ks) kind = ks; }
    if (kind === 'ealpha') return ewDrop(id, p, d, key, g, t, bad);   // ELITE-WOLF 09.12   // BRAIN-0 E2: вид зверя — из записи боя на сервере (так его назвал клиент в ударах mb), а не из заявки добычи
    const k0 = kind.startsWith('tomb') ? 'tomb' : kind;
    cap = D.kinds[k0] != null ? D.kinds[k0] : D.kinds.other;
    if (k0 === 'tomb') { const lv = Math.max(15, Math.min(35, parseInt(kind.slice(4), 10) || 35)); cap = 3 * lv * 2; }
    if ((k0 === 'wolf' || k0 === 'deer' || k0 === 'alpha') && key[0] === 'w') cap *= RARE_K[rareTier(Number(key.slice(1)))];   // MOB-RARE 10.12: редкий зверь — потолок ×3/×6/×10 (редкость от сида, клиент назвать не может)
    const last = p.kc[key] || 0;
    if (t - last < D.keyCdMs) return bad('dup_key');
    if (C.mobDead) { const r = C.mobDead(key, id); if (r === false) return bad('not_killer');   // общий монстр жив или игрок его не бил
      // BRAIN-0 E2 (07.12.2026): записи об этом звере нет — сервер не видел ударов этого лорда по нему. Раньше проходило (null отвергался только на false),
      // теперь отказ no_kill. Льгота — первые mobNullGraceMs после старта мира (таблица зверей в памяти). Вернуть как было — drop.mobNull: "allow" в конфиге.
      if (r == null && D.mobNull !== 'allow' && t - CE_BOOT > (Number(D.mobNullGraceMs) || 0)) return bad('no_kill'); }
  } else if (D.src[src] != null) cap = D.src[src];
  else return bad('src');
  // где игрок: заявка рядом с последней позой; после скачка — пауза
  const pos = Array.isArray(d.pos) && d.pos.length === 3 ? d.pos.map(Number) : null;
  if (!p.lp || t - p.lp.t > D.posAgeMs) return bad('no_pose');
  if (pos && pos.every(Number.isFinite)) { const dd = Math.hypot(pos[0] - p.lp.x, pos[1] - p.lp.y, pos[2] - p.lp.z); if (dd > D.posR) return bad('far', { dd: Math.round(dd) }); }
  if (p.jumpT && t - p.jumpT < D.jumpPauseMs) return bad('jump');
  if (C.heroHold && C.heroHold(id)) return bad('jump');   // BRAIN-1a: лорда держат на прежнем месте — телепорт не даёт добыть
  const hy = C.hydraN ? Math.max(0, Math.min(30, Number(C.hydraN(id)) || 0)) : 0;
  const capX = Math.ceil(cap * (1 + hy / 100) * (1 + D.bonusMax));
  let raw = Math.min(g, capX);
  if (g > capX) jl('abuse', { id, k: 'drop_over', src, kind, g, cap: capX });
  // окна минута/час
  p.win = (p.win || []).filter((x) => t - x[0] < HOUR);
  const inMin = p.win.filter((x) => t - x[0] < MIN).reduce((s, x) => s + x[1], 0), inHour = p.win.reduce((s, x) => s + x[1], 0);
  if (!D.noLimit) raw = Math.min(raw, Math.max(0, D.perMin_c - inMin), Math.max(0, D.perHour_c - inHour));   // GOLD-NOLIM-2311
  if (raw <= 0) return bad('rate', { inMin, inHour });
  // сутки: убывающая отдача
  const dk = new Date(t + 3 * HOUR).toISOString().slice(0, 10);   // сутки по Москве
  if (p.day.k !== dk) p.day = { k: dk, raw: 0, got: 0 };
  // BRAIN-0: потолок темпа по источнику (DEFAULT_CFG.drop.ceil) — заявки и золото за минуту, час и сутки; честная игра в него не упирается
  { const cl = D.ceil && D.ceil[src]; if (cl) {
    let nMin = 0, cMin = 0, nHour = 0, cHour = 0;
    for (const x of p.win) { if (x[2] !== src) continue; if (t - x[0] < MIN) { nMin++; cMin += x[1]; } nHour++; cHour += x[1]; }
    const ds = (p.day.src && p.day.src[src]) || [0, 0], nDay = ds[0], cDay = ds[1];
    const win = (cl.nMin && nMin + 1 > cl.nMin) || (cl.cMin && cMin + raw > cl.cMin) ? 'min' : (cl.nHour && nHour + 1 > cl.nHour) || (cl.cHour && cHour + raw > cl.cHour) ? 'hour' : (cl.nDay && nDay + 1 > cl.nDay) || (cl.cDay && cDay + raw > cl.cDay) ? 'day' : '';
    if (win) return bad('ceiling', { win, nMin, cMin, nHour, cHour, nDay, cDay });
    if (!p.day.src) p.day.src = {}; p.day.src[src] = [nDay + 1, cDay + raw];
  } }
  let add = 0, r0 = p.day.raw;
  const seg = (a, b, k) => { const lo = Math.max(r0, a), hi = Math.min(r0 + raw, b); if (hi > lo) add += (hi - lo) * k; };
  if (D.noLimit) add = raw;   // GOLD-NOLIM-2311: всё добытое — полностью, без потолка дня и λ
  else {
  seg(0, D.dayFull_c, 1); seg(D.dayFull_c, D.dayHalf_c, 0.5); seg(D.dayHalf_c, Infinity, 0.1);
  add = Math.floor(add * lam());
  add = Math.max(0, Math.min(add, D.dayMax_c - p.day.got));
  }
  { const room = isleRoom(id); if (room !== Infinity) { if (room <= 0) return { ok: true, add: 0, cap: 'isle', b: bal(id), v: p.v }; add = Math.min(add, room); } }   // CE-ISLE: на острове — не выше потолка, дневной счётчик не тратится
  p.day.raw += raw; p.win.push([t, raw, src]); if (src === 'mob') { p.kc[key] = t; const ks = Object.keys(p.kc); if (ks.length > 300) for (const k of ks.slice(0, ks.length - 300)) delete p.kc[k]; }
  const cutP = D.noLimit ? 0 : r0 >= D.dayHalf_c ? 10 : (r0 + raw > D.dayFull_c ? 50 : 0);   // GOLD-NOLIM-2311   // CE-UX: ступень дня для подписи «½ — дневной лимит»
  if (add <= 0) { touch(p); return { ok: true, add: 0, cap: 'day', cut: cutP, day: ceDayInfo(p), b: bal(id), v: p.v }; }
  p.day.got += add;
  const opk = 'd:' + crypto.randomBytes(6).toString('hex'), lt = ltCut(id, p, src, key, kind, add, opk);   // LAND-TAX 16.12
  const r = add - lt.n > 0 ? credit(id, add - lt.n, 'earn', 'drop:' + src + (kind ? ':' + kind : ''), opk, { g, raw, ...(lt.n ? { lt: lt.n } : {}) }) : { add: 0 };
  S.t.drop += add - lt.n + lt.lord;
  return { ok: true, add: r.add || 0, ...(lt.n ? { lt: lt.v } : {}), ...(cutP ? { cut: cutP } : {}), day: ceDayInfo(p), b: bal(id), v: p.v };
}

// ───────── вывод ─────────
function investCrown(id) {
  const w = cfg().withdraw, p = P(id);
  let gram = 0; try { for (const k of (C.packsOf ? C.packsOf(id) : [])) gram += Number(w.packGram[k]) || 0; } catch (_) {}
  return p.depC / 100 + gram * w.packCrownPerGram;
}
function wdLimit(id) {
  const w = cfg().withdraw;
  let L = w.weekMax + Math.min(w.investMax, w.investK * investCrown(id));
  if (S.stop.state === 'yellow') L = L / 2;
  return Math.floor(L);
}
export function wdState(id) {
  const f = cfg(), w = f.withdraw, p = P(id), t = Date.now(), why = [];
  const hours = p.ms / HOUR, island = !!(C.island && C.island(id));
  if (p.isl) why.push('На острове вывод закрыт.');   // CE-ISLE
  if (!f.crownWithdraw.on) why.push('Вывод пока выключен (откроем после проверки).');
  if (S.stop.paused) why.push('Вывод на паузе (стоп-кран экономики).');
  if (w.needIsland && !island) why.push('Нужно пройти Нуб-остров.');
  if (hours < w.minHours) why.push(`Нужно ${w.minHours} ч в игре (сейчас ${hours.toFixed(1)} ч).`);
  if (t - p.joined < w.minAccountDays * DAY) why.push(`Счёт CROWN моложе ${w.minAccountDays} дней.`);
  if (!p.wallet) why.push('Привяжите кошелёк.');
  const week = S.wd.filter((r) => r.uid === String(id) && t - r.at < 7 * DAY && r.st !== 'cancel').reduce((s, r) => s + r.n, 0) / 100;
  const limit = wdLimit(id), weekLeft = Math.max(0, limit - week);
  const mat = matSum(p) / 100;
  if (mat < w.minAmt) why.push(`Созрело к выводу ${mat.toFixed(2)} CROWN (минимум ${w.minAmt}; добытое созревает ${w.delayDays} дней).`);
  return { can: why.length === 0, why, limit, weekLeft: +weekLeft.toFixed(2), fee: w.feePct, minHours: w.minHours, hours: +hours.toFixed(1), island, wallet: p.wallet || '', mat: +mat.toFixed(2), delayDays: w.delayDays, dry: !!f.crownWithdraw.dry };
}
function withdraw(id, nC) {
  const f = cfg(), w = f.withdraw, p = P(id), st = wdState(id);
  if (p.isl) return { ok: false, err: 'on_isle', wd: st };   // CE-ISLE: на острове выводов нет никогда
  if (!f.crownWithdraw.on) return { ok: false, err: 'wd_off', wd: st };
  if (!st.can) return { ok: false, err: 'not_allowed', wd: st };
  const n = Math.floor(Number(nC) * 100);
  if (!isInt(n) || n < w.minAmt * 100) return { ok: false, err: 'bad_amount', wd: st };
  if (n > Math.floor(st.weekLeft * 100)) return { ok: false, err: 'week_limit', wd: st };
  if (n > Math.floor(st.mat * 100)) return { ok: false, err: 'not_mature', wd: st };
  // снимаем созревшее, старое первым
  const dl = w.delayDays * DAY, t = Date.now();
  let left = n;
  for (const a of [p.s, p.b]) {   // CE-BAG: сначала со склада, затем из сумки
    for (const x of a.earn) { if (left <= 0) break; if (x[0] + HOUR + dl > t) break; const v = Math.min(x[1], left); x[1] -= v; left -= v; }
    a.earn = a.earn.filter((x) => x[1] > 0);
  }
  const fee = Math.round(n * w.feePct), feeBurn = Math.round(fee * w.feeBurnShare), net = n - fee;
  const req = { id: 'w' + (S.seq++), uid: String(id), n, fee, feeBurn, net, wallet: p.wallet, at: t, st: f.crownWithdraw.dry ? 'dry' : 'queued' };
  S.wd.push(req); if (S.wd.length > 5000) S.wd.splice(0, S.wd.length - 5000);
  S.t.wdReq += n; S.t.wdFee += fee; S.t.wdFeeBurn += feeBurn; p.wdn += n;
  hist(p, 'withdraw', -n, req.st === 'dry' ? 'вывод (сухой)' : 'вывод'); jl('wd', req); jl('ledger', { id, k: 'withdraw', n, fee, net, st: req.st, wid: req.id });
  if (feeBurn) jl('burn', { id, n: feeBurn, w: 'wd_fee' });
  touch(p); save(); evalStop();
  return { ok: true, req };
}
function wdCancel(wid, by) {
  const r = S.wd.find((x) => x.id === wid);
  if (!r || !['dry', 'queued', 'approved'].includes(r.st)) return { ok: false, err: 'bad' };
  const p = P(r.uid);
  mergeEarn(p.s, [[Math.floor((Date.now() - cfg().withdraw.delayDays * DAY - HOUR) / HOUR) * HOUR, r.n]]);   // возвращаем на склад как уже созревшее (CE-BAG)
  S.t.wdReq -= r.n; S.t.wdFee -= r.fee; S.t.wdFeeBurn -= r.feeBurn; S.t.wdCancel += r.n; p.wdn -= r.n;
  r.st = 'cancel'; r.by = by; r.ct = Date.now();
  hist(p, 'wd_cancel', r.n, 'отмена вывода'); jl('wd', { ...r }); jl('ledger', { id: r.uid, k: 'wd_cancel', n: r.n, wid });
  touch(p); save();
  return { ok: true };
}

// ───────── стоп-краны ─────────
export function metrics() {
  const f = cfg(), s = f.stop, t = Date.now(), px = S.chain.px || [];
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y[1], 0) / a.length : null);
  const p1 = avg(px.filter((x) => t - x[0] < DAY)), p7 = avg(px.filter((x) => t - x[0] < 7 * DAY));
  const rateChg = p1 && p7 ? p1 / p7 - 1 : null;   // px — GRAM за 1 CROWN
  const poolGram = S.chain.pool ? S.chain.pool.gram : null;
  const wd7 = S.wd.filter((r) => t - r.at < 7 * DAY && r.st !== 'cancel' && r.st !== 'dry').reduce((a, r) => a + r.n, 0) / 100;
  const wd7dry = S.wd.filter((r) => t - r.at < 7 * DAY && r.st === 'dry').reduce((a, r) => a + r.n, 0) / 100;
  const dep7 = (S.dep.list || []).filter((x) => t - x.t < 7 * DAY && x.credited).reduce((a, x) => a + x.c, 0) / 100;
  const by = {}; for (const r of S.wd) if (t - r.at < 7 * DAY && r.st !== 'cancel') by[r.uid] = (by[r.uid] || 0) + r.n;
  const vals = Object.values(by).sort((a, b) => b - a), all = vals.reduce((a, b) => a + b, 0);
  const top10 = all ? vals.slice(0, 10).reduce((a, b) => a + b, 0) / all : 0;
  const bk = book(), treas = bk.onchain == null ? bk.expected : Math.min(bk.onchain, bk.expected);
  const wdUse = wd7 + wd7dry;   // сухие заявки тоже считаем, чтобы стоп-краны проверялись в песочнице
  const ratio = dep7 + s.wdBudget7 > 0 ? wdUse / (dep7 + s.wdBudget7) : (wdUse > 0 ? Infinity : 0);
  const rows = [
    { k: 'rate', name: 'Курс CROWN, сутки к 7 дням', v: rateChg == null ? null : +(rateChg * 100).toFixed(1), unit: '%', y: s.rateDropYellow * 100, r: s.rateDropRed * 100, z: rateChg == null ? 'n/a' : rateChg <= s.rateDropRed ? 'red' : rateChg <= s.rateDropYellow ? 'yellow' : 'green' },
    { k: 'pool', name: 'GRAM в пуле DeDust', v: poolGram == null ? null : +poolGram.toFixed(1), unit: 'GRAM', y: s.poolGramYellow, r: s.poolGramRed, z: poolGram == null ? 'n/a' : poolGram < s.poolGramRed ? 'red' : poolGram < s.poolGramYellow ? 'yellow' : 'green' },
    { k: 'wdep', name: `Вывод за 7 дн. к вводу за 7 дн. (+${s.wdBudget7} бюджет казны)`, v: ratio === Infinity ? 'inf' : +(ratio * 100).toFixed(1), unit: '%', y: s.wdOverDepYellow * 100, r: s.wdOverDepRed * 100, z: ratio > s.wdOverDepRed ? 'red' : ratio > s.wdOverDepYellow ? 'yellow' : 'green', extra: { wd7, wd7dry, dep7 } },
    { k: 'treas', name: 'Казна K2 (меньшее из цепи и учёта), CROWN', v: +treas.toFixed(0), unit: 'CROWN', y: s.treasuryYellow, r: s.treasuryRed, z: treas < s.treasuryRed ? 'red' : treas < s.treasuryYellow ? 'yellow' : 'green' },
    { k: 'top10', name: `Доля топ-10 в выводе (считается от ${s.top10MinUsers} выводивших)`, v: +(top10 * 100).toFixed(1), unit: '%', y: s.top10Yellow * 100, r: s.top10Red * 100, z: vals.length < s.top10MinUsers ? 'n/a' : top10 > s.top10Red ? 'red' : top10 > s.top10Yellow ? 'yellow' : 'green', extra: { users: vals.length } },
  ];
  return rows;
}
export function evalStop() {
  const rows = metrics(), red = rows.filter((r) => r.z === 'red'), yel = rows.filter((r) => r.z === 'yellow');
  const state = red.length ? 'red' : yel.length ? 'yellow' : 'green';
  const prev = S.stop.state;
  S.stop.state = state; S.stop.why = (red.length ? red : yel).map((r) => r.name + ': ' + r.v + (r.unit || ''));
  if (state === 'red' && !S.stop.paused) {
    S.stop.paused = true; S.stop.manual = false; S.stop.at = Date.now();
    jl('ledger', { k: 'stop_pause', why: S.stop.why });
    notify('⛔ «Новые Земли»: вывод CROWN поставлен на паузу автоматически.\n' + S.stop.why.join('\n') + '\nСнять паузу: админка экономики, «Возобновить».');
  } else if (state !== 'red' && S.stop.paused && !S.stop.manual && prev === 'red') {
    jl('ledger', { k: 'stop_clear', state });
    notify('✅ «Новые Земли»: красных стоп-кранов больше нет (' + state + '). Пауза вывода остаётся до ручного «Возобновить» в админке.');
  }
  if (prev !== state) { dirty = true; console.log('[ce] стоп-краны', prev, '→', state, S.stop.why.join('; ')); }
  return { state, rows, paused: S.stop.paused };
}
function notify(text) {
  const f = cfg();
  jl('ledger', { k: 'notify', text });
  if (!f.notify.on || !f.crownWithdraw.on) return;   // пока вывод выключен — только журнал, без сообщений
  const tok = process.env.CE_NOTIFY_TOKEN || '';
  if (!tok) return;
  for (const to of f.notify.to || []) fetch('https://api.telegram.org/bot' + tok + '/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: String(to), text }), signal: AbortSignal.timeout(8000) }).catch((e) => console.error('[ce] notify', e && e.message));
}

// ───────── чтение цепи (только чтение) ─────────
const TONAPI = 'https://tonapi.io/v2';
const tonHdr = () => (process.env.TONAPI_KEY ? { Authorization: 'Bearer ' + process.env.TONAPI_KEY } : {});
// CE-DEP429: при 429 (лимит tonapi) повтор с паузой 2/5/10 с; если с ключом всё ещё 429 — один запрос без ключа (публичный лимит, только чтение)
const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
async function getJ(url) {
  let r;
  for (let a = 0; a < 4; a++) {
    r = await fetch(url, { headers: tonHdr(), signal: AbortSignal.timeout(15000) });
    if (r.status !== 429) break;
    if (a < 3) await sleep([2000, 5000, 10000][a]);
  }
  if (r.status === 429 && process.env.TONAPI_KEY) { await sleep(1500); r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (r.ok) tonNoKey = (tonNoKey || 0) + 1; }
  if (!r.ok) throw new Error(r.status + ' ' + url.slice(0, 80));
  return r.json();
}
let tonNoKey = 0, tonNoKeyLog = 0;
export async function readChain() {
  const f = cfg(), out = {};
  try {
    const j = await getJ(`${TONAPI}/accounts/${f.k2}/jettons/${f.jetton}`);
    const a = await getJ(`${TONAPI}/accounts/${f.k2}`);
    S.chain.k2 = { crown: Number(j.balance || 0) / 1e9, ton: Number(a.balance || 0) / 1e9, status: a.status || '', at: Date.now() };
    out.k2 = S.chain.k2;
  } catch (e) { out.k2err = e.message; if (S.chain.k2) S.chain.k2.err = e.message; }
  try {
    const m = await getJ(`${TONAPI}/blockchain/accounts/${f.pool}/methods/get_reserves`);
    const st = (m.stack || []).map((x) => Number(BigInt(x.num || '0')) / 1e9).filter((x) => x > 0);
    if (st.length >= 2) {
      const gram = Math.min(st[0], st[1]), crown = Math.max(st[0], st[1]);
      S.chain.pool = { gram, crown, at: Date.now() };
      const px = S.chain.px || (S.chain.px = []), h = Math.floor(Date.now() / HOUR) * HOUR;
      const v = gram / crown;   // GRAM за 1 CROWN
      if (px.length && px[px.length - 1][0] === h) px[px.length - 1][1] = v; else px.push([h, v]);
      if (px.length > 24 * 9) px.splice(0, px.length - 24 * 9);
      out.pool = S.chain.pool;
    }
  } catch (e) { out.poolErr = e.message; }
  dirty = true; save();
  return out;
}

// ───────── пополнения (наблюдение — только по флагу deposit.watch, по умолчанию выключено) ─────────
/** CE-DEP2: сколько CROWN за 1 GRAM: средняя цена пула за 24 ч (почасовые точки px), иначе текущая цена пула. */
function gramRate() {
  const t = Date.now(), px = (S.chain.px || []).filter((x) => t - x[0] < DAY && x[1] > 0);
  if (px.length) { const a = px.reduce((u, x) => u + x[1], 0) / px.length; return { cpg: 1 / a, src: 'средняя 24 ч' }; }
  const pl = S.chain.pool; if (pl && pl.gram > 0 && pl.crown > 0) return { cpg: pl.crown / pl.gram, src: 'цена пула' };
  return { cpg: 0, src: '' };
}
function depComment(id) { return 'New Lands: deposit · ' + cfg().deposit.comment + ' ' + id; }   // 12.12: понятная подпись, код хвостом
/** CE-DEP3: последние пополнения игрока (для окна «Пополнить»: опрос после отправки). */
function depMine(id) {
  return (S.dep.list || []).filter((x) => String(x.uid) === String(id)).slice(-5).reverse().map((x) => ({ k: String(x.key || '').slice(-16), t: x.t, kind: x.kind, amt: x.amt, c: x.c || 0, st: x.st || '', ...(x.cr ? { cr: 1 } : {}) }));   // GC-SPLIT
}
function depView(id) {
  const f = cfg(), c = depComment(id), e = encodeURIComponent(c);
  const gr = gramRate();
  return { rate: gr.cpg ? +gr.cpg.toFixed(2) : 0, rateSrc: gr.src, addr: f.k2, comment: c, jetton: f.jetton, minGram: f.deposit.minGram, mine: depMine(id),   /* CE-DEP3: ссылки ton://transfer убраны (кошелёк Telegram: «деньги временно недоступны»), отправка через TonConnect в клиенте */ note: splitOn() ? 'CROWN зачисляется автоматически на ваш счёт CROWN (отдельно от золота, в золото не обменивается), обычно за 1-3 минуты после подтверждения в сети. Комментарий обязателен. GRAM зачисляется в CROWN по курсу, показанному в окне (средняя цена пула за 24 ч).' : 'CROWN зачисляется автоматически, обычно за 1-3 минуты после подтверждения в сети. Комментарий обязателен. GRAM зачисляется в CROWN по курсу, показанному в окне (средняя цена пула за 24 ч).', ...(splitOn() ? { sp: 1 } : {}) };   // GC-SPLIT
}
/** Зачесть пополнение (из наблюдателя или песочницы). kind: crown | gram. Для GRAM без живого свопа — только очередь. */
export function depositIn(ev) {
  const f = cfg();
  if (!ev || !ev.key || S.dep.seen[ev.key]) return { ok: true, dup: 1 };
  const m = String(ev.comment || '').trim().match(new RegExp('(?:^|· )' + f.deposit.comment + '\\s+(\\d{3,15})$', 'i'));
  const rec = { key: ev.key, t: Date.now(), kind: ev.kind, amt: Number(ev.amount) || 0, from: String(ev.from || ''), uid: m ? m[1] : '', test: ev.test ? 1 : 0 };
  S.dep.seen[ev.key] = 1;
  if (!rec.uid) { rec.st = 'no_comment'; S.dep.list.push(rec); jl('ledger', { k: 'dep_unknown', ...rec }); dirty = true; save(); if (!ev.test) depNotify(`CE-DEP: перевод БЕЗ опознания игрока (комментарий «${String(ev.comment || '').slice(0, 60)}»): ${rec.amt} ${rec.kind === 'gram' ? 'GRAM' : 'CROWN'} от ${rec.from.slice(0, 20)}…, ключ ${rec.key}. Не зачислено, лежит в списке «Пополнения» админки.`); return { ok: false, err: 'no_comment' }; }
  if (!S.p[rec.uid]) { rec.st = 'unknown_player'; S.dep.list.push(rec); jl('ledger', { k: 'dep_unknown', ...rec }); dirty = true; save(); if (!ev.test) depNotify(`CE-DEP: перевод для id ${rec.uid}, а счёта такого игрока нет: ${rec.amt} ${rec.kind === 'gram' ? 'GRAM' : 'CROWN'}, ключ ${rec.key}. Не зачислено.`); return { ok: false, err: 'unknown_player' }; }
  if (rec.kind === 'crown') {
    rec.c = Math.floor(rec.amt * 100); rec.credited = 1; rec.st = 'credited';
    const p = P(rec.uid); p.depC += rec.c;
    if (splitOn()) { rec.cr = 1; creditCr(rec.uid, rec.c, 'deposit:crown', 'dep:' + ev.key, { test: rec.test }); }   // GC-SPLIT: на счёт CROWN, не в золото
    else credit(rec.uid, rec.c, 'dep', 'deposit:crown', 'dep:' + ev.key, { test: rec.test }, 's');
    S.t.dep += rec.c;
    if (!ev.test) depNotify(`CE-DEP: зачислено ${rec.amt} CROWN игроку ${rec.uid} (ключ ${rec.key}).`);
  } else {
    // CE-DEP2: GRAM остаётся в казне (свопа нет), игроку зачисляется CROWN по средней цене пула DeDust за 24 ч. В S.t.dep не добавляем: CROWN в казну не приходил, растут только обязательства.
    const r = gramRate(); rec.rate = r.cpg; rec.rateSrc = r.src;
    S.t.depGram += Math.round(rec.amt * 1e4) / 1e4;
    const w = `${rec.amt} GRAM от игрока ${rec.uid}`;
    if (!r.cpg) { rec.st = 'no_rate'; if (!ev.test) depNotify(`CE-DEP: ${w}: курс пула недоступен, НЕ зачислено, ключ ${rec.key}.`); }
    else {
      const c = Math.floor(rec.amt * r.cpg * 100); rec.c = c;
      if (c < 1) rec.st = 'too_small';
      else if (c / 100 > book().free) { rec.st = 'hold_treasury'; if (!ev.test) depNotify(`CE-DEP: ${w} = ${c / 100} CROWN больше свободной казны, НЕ зачислено (ждёт решения), ключ ${rec.key}.`); }
      else {
        rec.credited = 1; rec.st = 'credited_gram';
        P(rec.uid).depC += c;
        if (splitOn()) { rec.cr = 1; creditCr(rec.uid, c, 'deposit:gram@' + r.cpg.toFixed(2), 'dep:' + ev.key, { test: rec.test, gram: rec.amt, rate: r.cpg, src: r.src }); }   // GC-SPLIT
        else credit(rec.uid, c, 'dep', 'deposit:gram@' + r.cpg.toFixed(2), 'dep:' + ev.key, { test: rec.test, gram: rec.amt, rate: r.cpg, src: r.src }, 's');
        if (!ev.test) depNotify(`CE-DEP: ${w} зачислено ${c / 100} CROWN по курсу ${r.cpg.toFixed(2)} CROWN за 1 GRAM (${r.src}), ключ ${rec.key}.`);
      }
    }
  }
  S.dep.list.push(rec); if (S.dep.list.length > 3000) S.dep.list.splice(0, S.dep.list.length - 3000);
  jl('ledger', { k: 'deposit', ...rec });
  dirty = true; save();
  return { ok: true, rec };
}
/** CE-DEP: сообщение владельцу о пополнениях (не зависит от флага вывода). */
function depNotify(text) {
  const f = cfg();
  jl('ledger', { k: 'notify', text });
  const tok = process.env.CE_NOTIFY_TOKEN || '';
  if (!tok || !f.notify.on) return;
  for (const to of f.notify.to || []) fetch('https://api.telegram.org/bot' + tok + '/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: String(to), text }), signal: AbortSignal.timeout(8000) }).catch((e) => console.error('[ce] depNotify', e && e.message));
}
/** CE-DEP429: последние 30 входящих K2 из toncenter v3 в виде, как у tonapi (hash hex, utime, success, in_msg). Только чтение. */
async function tcTxs(acc) {
  const r = await fetch(`https://toncenter.com/api/v3/transactions?account=${encodeURIComponent(acc)}&limit=30&sort=desc`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('toncenter ' + r.status);
  const j = await r.json();
  tcUsed = (tcUsed || 0) + 1;
  return { transactions: (j.transactions || []).map((t) => { const m = t.in_msg, d = t.description || {}; return { hash: Buffer.from(String(t.hash || ''), 'base64').toString('hex'), utime: t.now, success: !d.aborted && !!(d.compute_ph && d.compute_ph.success), in_msg: m && m.source ? { value: m.value, msg_type: 'int_msg', decoded_body: { text: (m.message_content && m.message_content.decoded && m.message_content.decoded.comment) || '' }, source: { address: String(m.source).toLowerCase() } } : null }; }) };
}
let tcUsed = 0, tcLog = 0;
let depBusy = false;   // CE-DEP429: с паузами проход может идти дольше минуты: не запускать второй поверх
async function watchDeposits() {
  const f = cfg(); if (!f.deposit.watch || depBusy) return;
  depBusy = true;
  try {
    const j = await getJ(`${TONAPI}/accounts/${f.k2}/jettons/${f.jetton}/history?limit=50`);
    for (const e of (j.events || [])) { if (!e.event_id || e.in_progress || Number(e.timestamp || 0) < Number(f.deposit.since || 0)) continue; for (const a of (e.actions || [])) { const x = a.JettonTransfer; if (a.type !== 'JettonTransfer' || !x || a.status === 'failed') continue; if (f.deposit.k2raw && String((x.recipient || {}).address || '').toLowerCase() !== String(f.deposit.k2raw).toLowerCase()) continue; depositIn({ key: 'j:' + e.event_id, kind: 'crown', amount: Number(x.amount || 0) / 1e9, comment: x.comment || '', from: (x.sender || {}).address }); } }
  } catch (e) { console.error('[ce] watch', e && e.message); }
  try {   // CE-DEP429: GRAM проверяется отдельно, отказ по CROWN его не блокирует
    let tx;
    try { tx = await getJ(`${TONAPI}/blockchain/accounts/${f.k2}/transactions?limit=30`); }
    catch (e) { if (!/^429/.test(String(e && e.message))) throw e; tx = await tcTxs(f.k2); }   // CE-DEP429: tonapi упёрся в лимит — те же переводы из toncenter (хеш тот же, ключ t:<hex> не задвоится)
    for (const t of (tx.transactions || [])) { const m = t.in_msg; if (!m || !m.value || m.msg_type !== 'int_msg' || !t.success || Number(t.utime || 0) < Number(f.deposit.since || 0)) continue; const v = Number(m.value) / 1e9; if (v < f.deposit.minGram) continue; const cm = (m.decoded_body && m.decoded_body.text) || ''; depositIn({ key: 't:' + t.hash, kind: 'gram', amount: v, comment: cm, from: (m.source || {}).address }); }
  } catch (e) { console.error('[ce] watch', e && e.message); }
  finally { depBusy = false; }
  if (tonNoKey && Date.now() - tonNoKeyLog > HOUR) { tonNoKeyLog = Date.now(); console.error('[ce] tonapi: ключ отвечает 429, запросов прошло без ключа:', tonNoKey); }
  if (tcUsed && Date.now() - tcLog > HOUR) { tcLog = Date.now(); console.error('[ce] tonapi 429: GRAM-пополнения читаются из toncenter, раз:', tcUsed); }
}

// ───────── хуки игры ─────────
/** Поза лорда (/kingdoms/pos): время в игре, скачки; ответ клиенту { on, tot, v } или null (выключено — ответ как раньше). */
export function pose(id, d) {
  if (!on(id)) return null;
  const p = activate(id), t = Date.now();
  if (!refOf(id) && t - (p.joined || 0) < 3 * DAY) pullRef();   // CE-REF: новичок мог только что прийти по ссылке
  if (d && d.y != null && [d.x, d.y, d.z].every((v) => Number.isFinite(Number(v)))) {
    const x = Number(d.x), y = Number(d.y), z = Number(d.z);
    if (p.lp) {
      const dt = t - p.lp.t;
      if (dt > 0 && dt < 120000) p.ms += Math.min(dt, 60000);
      const dist = Math.hypot(x - p.lp.x, y - p.lp.y, z - p.lp.z);
      if (dist > cfg().drop.jumpDist && dt < 3000 && !(C.heroOn && C.heroOn())) { p.jumpT = t; p.jumps = (p.jumps || 0) + 1; if (!p.jumpLog || t - p.jumpLog > 10 * MIN) { p.jumpLog = t; jl('abuse', { id, k: 'jump', dist: Math.round(dist), dt }); } }
    }
    p.lp = { t, x, y, z }; dirty = true;
    if (GEO) {   // CE-ISLE: на острове ли лорд (расстояние от центра острова ISLE_RAD, как зона «isle» квестов)
      try {
        const onI = GEO.arc(GEO.norm([x, y, z]), GEO.POINTS.isle) < GEO.ISLE_RAD, ic = cfg().isle || {};
        if (onI) { if (!p.isl) { p.isl = 1; jl('ledger', { id, k: 'isle_in' }); } p.offT = 0; }
        else if (p.isl) {
          if (p.tk) { p.isl = 0; p.offT = 0; jl('ledger', { id, k: 'isle_out', tk: 1 }); }
          else { p.offT = p.offT || t; if (t - p.offT > (ic.offMs || 30000)) { p.isl = 0; p.offT = 0; jl('ledger', { id, k: 'isle_out' }); } }
        }
      } catch (e) { console.error('[ce] isle', e && e.message); }
    }
  }
  return { on: 1, tot: tot(p), bag: lt(p.b), sto: lt(p.s), hol: ltH(p), v: p.v, pv: pegS().ver || 0, ...(p.isl ? { il: isleInfo(p) } : {}), ...(p.isl && p.tk ? { tk: p.tk.c } : {}) };   // CE-ISLE: il — состояние лимита; tk — билет куплен, а лорд ещё на острове
}
/** Квест: золото — в CROWN (сервер). true — зачтено, клиенту gold не давать. */
export function questCrown(id, crownA, op, trust) {
  if (!on(id) || !(crownA > 0)) return false;
  activate(id);
  const acct = new RegExp(cfg().quest.earnTrust).test(String(trust || '')) ? 'earn' : 'conv';
  const r = credit(id, Math.floor(crownA), acct, 'quest', 'q:' + op);
  if (r.ok && r.add) S.t.quest += r.add;
  save(); return true;
}
/** Виртуальные CROWN мира (NL): квест, клад — в «добыто» по 100 центов за CROWN. */
export function nlCredit(id, n, op, why, gCenti = 0) {
  activate(id);
  const r = credit(id, Math.floor(n * 100 + (Number(gCenti) || 0)), 'earn', why, 'nl:' + op);
  if (r.ok && r.add) S.t.treas += r.add;
  save();
  return { ok: true, crown: Math.floor(tot(P(id)) / 100), ...(r.dup ? { dup: 1 } : {}) };
}
export function nlSpend(id, n, why, op, transit) {
  activate(id);
  const r = spendP(id, pxR(Math.floor(n * 100)),   /* CE-PEG: n — якорные CROWN */ why || 'nl', op || 'nls:' + crypto.randomBytes(6).toString('hex'), transit ? { transit: true } : {});
  save(); return r;
}
/** SG-CORE 09.11: списать cents РЕАЛЬНЫХ центов CROWN (без курса cpg) — грейды Оружейной и их товары. */
export function nlSpendR(id, cents, why, op) { activate(id); cents = Math.round(cents); if (!(cents > 0)) return { ok: true }; const r = spendP(id, cents, why || 'nl', op || 'nlr:' + rid()); save(); return r; }
/** LAND-SHOP 09.11: владение/замок за CROWN игрового счёта — РЕАЛЬНЫЕ центы (цена пресейла по курсу пула, считает 46). 50% сгорает, рефералка и Genesis — как с любой траты (spendP). op = 'land:<бронь 46>' — повтор не спишет дважды. */
export function nlSpendLand(id, cents, op) { const p0 = activate(id); cents = Math.round(cents); if (!(cents > 0) || !op) return { ok: false, err: 'bad_amount' }; const useCr = splitOn() && (p0.cr || 0) >= cents; const r = spendP(id, cents, 'nl', op, useCr ? { cr: true } : {}); save(); return r; }   // GC-SPLIT: хватает на счёте CROWN — платим с него целиком, иначе как раньше
/** LAND-SHOP 09.11: возврат, если 46 не подтвердил покупку (бронь истекла и т.п.): в те же классы dep/conv/earn на склад, сгорание и счётчики откатываются; уже выплаченные рефералка/Genesis остаются (за счёт фонда). Идемпотентно по op. */
export function nlRefundLand(id, cents, op, br, burn) {
  const p = P(id); cents = Math.round(cents); const k = 'rf:' + op;
  if (!(cents > 0) || opSeen(p, k)) return { ok: true, dup: 1 };
  if (br && typeof br === 'object' && Number(br.cr) > 0) {   // GC-SPLIT: платили со счёта CROWN — возврат туда же
    const bu = Math.max(0, Math.min(cents, Math.round(Number(burn) || 0)));
    p.cr = (p.cr || 0) + cents;
    S.t.spend -= cents; S.t.fund -= cents - bu; S.t.burn -= bu; p.spent -= cents; p.burned -= bu;
    opNote(p, k); hist(p, 'cr', cents, 'land_refund');
    jl('ledger', { id: String(id), k: 'refund', n: cents, burn: bu, w: 'land_refund', op: k, acct: 'cr' });
    touch(p); save();
    return { ok: true, add: cents };
  }
  const b = br && typeof br === 'object' ? br : { dep: 0, conv: cents, earn: 0 };
  let dep = Math.max(0, Math.round(Number(b.dep) || 0)), earn = Math.max(0, Math.round(Number(b.earn) || 0));
  if (dep > cents) dep = cents; if (dep + earn > cents) earn = cents - dep;
  const conv = cents - dep - earn; burn = Math.max(0, Math.min(cents, Math.round(Number(burn) || 0)));
  p.b.dep += dep; p.b.conv += conv; if (earn > 0) addEarn(p.b, earn);
  S.t.spend -= cents; S.t.fund -= cents - burn; S.t.burn -= burn; p.spent -= cents; p.burned -= burn;
  opNote(p, k); hist(p, 'conv', cents, 'land_refund');
  jl('ledger', { id: String(id), k: 'refund', n: cents, burn, w: 'land_refund', op: k, dep, conv, earn });
  touch(p); save();
  return { ok: true, add: cents };
}
export function nlCrownOf(id) { return Math.floor(pxA(tot(P(id))) / 100); }   // CE-PEG: в якорных CROWN, как цены мира
/** CE-SHOP: баланс в центах (1 = 0,01 CROWN) — клиент сравнивает с ценами «в золоте». */
export function nlCents(id) { const p = S.p[String(id)]; return p ? Math.max(0, pxA(tot(p))) : 0; }   // CE-PEG: A = R / k   // CE-NL: не заводит пустые счета
/** CE-NL: NL-золото (p.gold) в центах CROWN. Списание — как трата (50% сгорает), начисление — в «в игре» (не выводится). */
export function nlSpendC(id, cents, why) { const p0 = activate(id); cents = Math.round(cents); if (!(cents > 0)) return { ok: true }; cents = pegRS(p0, cents); if (!(cents > 0)) return { ok: true }; const r = spendP(id, cents, why || 'nl', 'nlc:' + rid()); save(); return r; }   // CE-BAG: rid был не определён
export function nlCreditC(id, cents, why) { const p0 = activate(id); cents = Math.round(cents); if (!(cents > 0)) return { ok: true }; cents = pegRC(p0, cents); if (!(cents > 0)) return { ok: true }; const r = credit(id, cents, 'conv', why || 'nl_income', 'nlc:' + rid()); save(); return r; }
/** PvP-налог 5% (старый): CE-BAG — отключён, вместо него при гибели падает вся сумка (death). Оставлен пустым, чтобы не брать дважды. */
export function pvp() { return; }

// ───────── CE-BAG: сумка и склад ─────────
/** Перенести n центов из места src в dst пропорционально составу src (dep, conv, добытое по часам). Целочисленно, ровно n. */
function moveProp(src, dst, n) {
  const T = lt(src);
  if (!(n > 0) || n > T) return false;
  const frac = (a) => Number((BigInt(a) * BigInt(n)) / BigInt(T));
  const part = { dep: frac(src.dep), conv: frac(src.conv), earn: src.earn.map((x) => frac(x[1])) };
  let rem = n - part.dep - part.conv - part.earn.reduce((u, v) => u + v, 0);
  const give = (cap, cur) => { const v = Math.min(rem, cap - cur); rem -= v; return v; };
  part.conv += give(src.conv, part.conv); part.dep += give(src.dep, part.dep);
  for (let i = part.earn.length - 1; i >= 0 && rem > 0; i--) part.earn[i] += give(src.earn[i][1], part.earn[i]);
  if (rem !== 0) return false;
  src.dep -= part.dep; dst.dep += part.dep; src.conv -= part.conv; dst.conv += part.conv;
  const mv = [];
  src.earn.forEach((x, i) => { if (part.earn[i] > 0) { mv.push([x[0], part.earn[i]]); x[1] -= part.earn[i]; } });
  src.earn = src.earn.filter((x) => x[1] > 0);
  mergeEarn(dst, mv);
  return true;
}
const XF = { put: ['b', 's', 'на склад'], take: ['s', 'b', 'со склада в сумку'], hput: ['b', 'h', 'в трюм'], htake: ['h', 'b', 'из трюма в сумку'] };   // HOLD-GOLD: hput/htake — трюм
const XF_SIDE = { b: 'bag', s: 'sto', h: 'hold' };
/** Перенос между сумкой и складом (или трюмом — HOLD-GOLD): dir 'put' | 'take' | 'hput' | 'htake'. Всё проверяет сервер. */
function xfer(id, dir, n, op) {
  const p = P(id), f = cfg().bag, t = Date.now(), xd = XF[dir];
  if (!xd) return { ok: false, err: 'bad' };
  if (!isInt(n)) return { ok: false, err: 'bad_amount' };
  if (opSeen(p, op)) return { ok: true, dup: 1 };
  p.xf = (p.xf || []).filter((x) => t - x < MIN);
  if (p.xf.length >= f.xferPerMin) return { ok: false, err: 'rate' };
  if (xd[1] !== 'b') {   // HOLD-GOLD: кладём в безопасное место (склад, трюм) — свежая поза и не сразу после удара игрока
    if (!p.lp || t - p.lp.t > f.poseAgeMs) return { ok: false, err: 'no_pose' };
    if (C.pvpHit && C.pvpHit(String(id), f.pvpLockMs)) return { ok: false, err: 'combat' };
  }
  const get = (k) => (k === 'h' ? hp(p) : p[k]), src = get(xd[0]), dst = get(xd[1]);
  if (lt(src) < n) return { ok: false, err: 'no_crown', need: n };
  const before = lt(p.b) + lt(p.s) + ltH(p), snap = JSON.stringify([p.b, p.s, p.h || null]);
  if (!moveProp(src, dst, n)) return { ok: false, err: 'bad' };
  if (lt(p.b) + lt(p.s) + ltH(p) !== before) {   // HOLD-GOLD: сумма не меняется никогда — иначе откат из снимка
    [p.b, p.s, p.h] = JSON.parse(snap); if (!p.h) delete p.h;
    jl('abuse', { id, k: 'xfer_rollback', dir, n }); return { ok: false, err: 'bad' };
  }
  p.xf.push(t);
  opNote(p, op); hist(p, 'xfer', xd[0] === 'b' ? -n : n, xd[2]);
  const tx = 'xf' + rid().slice(0, 8);   // HOLD-GOLD: пара записей «откуда → куда» с общим tx (закон сохранения), как toss/raid
  jl('ledger', { id, k: 'xfer', dir, n, op });
  jl('ledger', { k: 'xfer', tx, op, dir, side: XF_SIDE[xd[0]], id, d: -n, bal: lt(get(xd[0])) });
  jl('ledger', { k: 'xfer', tx, op, dir, side: XF_SIDE[xd[1]], id, d: n, bal: lt(get(xd[1])) });
  touch(p);
  return { ok: true };
}
/** Лорд пал (id, d = { k — время гибели, name, dir — [x,y,z] места гибели, x — «Бережливый» = 2 }): вся сумка падает кучкой на землю, склад цел. */
export function death(id, d) {
  id = String(id);
  if (!on(id) || !d) return null;
  const p = activate(id), f = cfg().bag, t = Date.now();
  const k = Math.floor(Number(d.k) || 0);
  if (!k) return null;
  const op = 'death:' + k;
  if (opSeen(p, op)) return null;
  opNote(p, op);
  const n = lt(p.b);
  if (n < f.minDrop_c) { dirty = true; return null; }
  let dir = Array.isArray(d.dir) && d.dir.length === 3 ? d.dir.map(Number) : null;
  if (!dir || !dir.every(Number.isFinite) || !(Math.hypot(dir[0], dir[1], dir[2]) > 0.5)) dir = p.lp ? [p.lp.x, p.lp.y, p.lp.z] : null;   // нет места — берём последнюю позу (деньги не остаются в сумке)
  if (!dir) { dir = [0, 1, 0]; jl('abuse', { id, k: 'death_nodir', n }); }
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const bag = p.b; p.b = { dep: 0, conv: 0, earn: [] };
  const gid = id + ':ce' + k, x = Number(d.x) === 2 ? 2 : 0;
  S.gr[gid] = { id: gid, o: id, n: String(d.name || '').slice(0, 24) || 'Лорд', d: dir.map((v) => Math.round(v / len * 1e5) / 1e5), q: n, q0: n, t, until: t + f.dropLifeMs * (x === 2 ? 2 : 1), b: 'd' + k.toString(36), ...(x ? { x } : {}) };
  S.t.bagLost += n;
  p.loss = [{ k, n, t, gid }, ...(p.loss || [])].slice(0, 5);
  hist(p, 'death', -n, 'выпало при гибели');
  jl('ledger', { id, k: 'death', n, gid, cls: { dep: bag.dep, conv: bag.conv, earn: eSum(bag) } });
  touch(p); save();
  return { gid, n };
}
function groundSweep() {
  const t = Date.now();
  for (const gid of Object.keys(S.gr)) {
    const g = S.gr[gid];
    if (g.until > t && g.q > 0) continue;
    if (g.q > 0) { S.t.expire += g.q; jl('ledger', { k: 'expire', gid, n: g.q, o: g.o }); }   // не подобрано — возвращается в казну (обязательство гасится)
    delete S.gr[gid]; dirty = true;
  }
}
/** Кучки CROWN на земле (после чистки по времени). Сервер игры отображает их как кучку-сумку. */
export function ground() { groundSweep(); return Object.values(S.gr); }
/** Подобрать из кучки gid до want центов; подобранное — «в игре» (conv) в сумку подобравшего. Сколько взято. */
export function groundTake(id, gid, want) {
  id = String(id);
  if (!on(id)) return 0;
  groundSweep();
  const g = S.gr[String(gid)];
  let q = g ? Math.min(Math.floor(Number(want) || 0), g.q) : 0;
  { const rm = isleRoom(id); if (rm !== Infinity) q = Math.min(q, rm); }   // CE-ISLE: с кучки берётся только недостающее до потолка, остаток лежит
  if (!g || !(q > 0)) return 0;
  const p = activate(id);
  g.q -= q; p.b.conv += q; S.t.bagTake += q;
  hist(p, 'pickup', q, g.o === id ? 'подобрано своё' : 'подобрано у ' + g.n);
  jl('ledger', { id, k: 'pickup', gid: g.id, n: q, from: g.o });
  if (q >= cfg().bag.pickBigLog_c) jl('abuse', { id, k: 'pickup_big', gid: g.id, n: q, from: g.o });
  if (g.q <= 0) delete S.gr[g.id];
  touch(p); save();
  return q;
}
/** CE-TOSS 11.11 (Дрон: «кровн тоже можно выкинуть из сумки»): n центов из сумки — кучкой на землю у лорда (место — последняя поза сервера).
 *  Сумма та же: сумка −n, земля +n (две записи журнала с общим tx), одним синхронным шагом, откат из снимка при расхождении; ключ повтора k.
 *  Кучка как при гибели: подобрать может любой (groundTake, «в игре»), не подобрали за dropLifeMs — уходит по сроку (expire). */
function toss(id, d) {
  const p = P(id), f = cfg().bag, t = Date.now();
  const k = String(d.k || '').replace(/[^\w:-]/g, '').slice(0, 40);
  if (!k) return { ok: false, err: 'bad' };
  const op = 'toss:' + k;
  if (opSeen(p, op)) return { ok: true, dup: 1 };
  let n = Math.floor(Number(d.n) || 0); if (Number(d.pk) > 0) n = pxR(n);   // CE-PEG: клиент шлёт якорные центы
  { const L = lt(p.b); if (n > L && n - L <= 1) n = L; }   // округление курса не должно ронять «бросить всё»
  if (!isInt(n) || n < f.minDrop_c) return { ok: false, err: 'bad_amount' };
  p.xf = (p.xf || []).filter((x) => t - x < MIN);
  if (p.xf.length >= f.xferPerMin) return { ok: false, err: 'rate' };
  if (!p.lp || t - p.lp.t > f.poseAgeMs) return { ok: false, err: 'no_pose' };
  if (lt(p.b) < n) return { ok: false, err: 'no_crown', need: n };
  const dir = [p.lp.x, p.lp.y, p.lp.z].map(Number), len = Math.hypot(dir[0], dir[1], dir[2]);
  if (!dir.every(Number.isFinite) || !(len > 0.5)) return { ok: false, err: 'no_pose' };
  const grSum = () => Object.values(S.gr).reduce((a, g) => a + (Number(g.q) || 0), 0);
  const before = lt(p.b) + grSum(), snap = JSON.stringify(p.b), out = { dep: 0, conv: 0, earn: [] };
  const gid = id + ':ct' + t.toString(36) + rid().slice(0, 4);
  if (!moveProp(p.b, out, n) || lt(out) !== n) { p.b = JSON.parse(snap); jl('abuse', { id, k: 'toss_rollback', n }); return { ok: false, err: 'bad' }; }
  S.gr[gid] = { id: gid, o: id, n: String(d.name || '').replace(/[<>&"]/g, '').slice(0, 24) || 'Лорд', d: dir.map((v) => Math.round(v / len * 1e5) / 1e5), q: n, q0: n, t, until: t + f.dropLifeMs, tz: 1 };
  if (lt(p.b) + grSum() !== before) { delete S.gr[gid]; p.b = JSON.parse(snap); jl('abuse', { id, k: 'toss_rollback', n }); return { ok: false, err: 'bad' }; }   // сумма не должна меняться никогда
  p.xf.push(t); opNote(p, op);
  S.t.bagLost += n;   // «выпало из сумки» в панели: гибель + брошенное
  hist(p, 'toss', -n, 'брошено на землю');
  const tx = 'ts' + rid();
  jl('ledger', { k: 'toss', tx, op: k, side: 'bag', id, d: -n, bal: lt(p.b), cls: { dep: out.dep, conv: out.conv, earn: eSum(out) } });
  jl('ledger', { k: 'toss', tx, op: k, side: 'ground', id, gid, d: n });
  touch(p);
  return { ok: true, n, gid };
}
/** CE-RAID 14.11 (Дрон: «кровн должен выпадать при грабеже, это главный смысл игры»): взлом склада — доля frac склада хозяина o
 *  кучкой CROWN в мешок грабежа (d.b) у квадрата d.d. Сумма та же: склад −n, земля +n (две записи журнала с общим tx), одним синхронным шагом,
 *  откат из снимка при расхождении; ключ повтора — мешок b (в p.ops хозяина). Кучка как при гибели: подобрать может любой (groundTake, «в игре»),
 *  не подобрали за d.life (как мешок грабежа, 10 мин) — уходит по сроку (expire). Сколько центов выпало (0 — ничего, −1 — экономика выключена). */
export function raidLoot(o, by, d) {
  o = String(o);
  if (!S || !on(o)) return -1;   // экономика CROWN выключена — у raid.mjs старый счётчик
  if (!d) return 0;
  const b = String(d.b || '').replace(/[^\w:-]/g, '').slice(0, 60), frac = Number(d.frac);
  if (!b || !(frac > 0 && frac <= 0.5)) return 0;
  const p = activate(o), t = Date.now(), op = 'raid:' + b;
  if (opSeen(p, op)) return 0;
  const bf = Number(d.bag) > 0 && Number(d.bag) <= 0.5 ? Number(d.bag) : 0;   // CE-RAIDBAG 18.11 (Дрон): та же доля и из сумки хозяина — CROWN в сумке от грабежа не прячется
  const ns = Math.floor(lt(p.s) * frac), nb = Math.floor(lt(p.b) * bf), n = ns + nb;
  if (!isInt(n) || n < cfg().bag.minDrop_c) return 0;
  const dir = Array.isArray(d.d) && d.d.length === 3 ? d.d.map(Number) : [], len = Math.hypot(dir[0], dir[1], dir[2]);
  if (!dir.every(Number.isFinite) || !(len > 0.5)) return 0;
  const grSum = () => Object.values(S.gr).reduce((a, g) => a + (Number(g.q) || 0), 0);
  const before = lt(p.s) + lt(p.b) + grSum(), snap = JSON.stringify(p.s), snapB = JSON.stringify(p.b), out = { dep: 0, conv: 0, earn: [] }, outB = { dep: 0, conv: 0, earn: [] };
  const back = () => { p.s = JSON.parse(snap); p.b = JSON.parse(snapB); jl('abuse', { id: o, k: 'raid_rollback', n, by }); return 0; };
  const gid = o + ':cr' + t.toString(36) + rid().slice(0, 4);
  if (ns > 0 && (!moveProp(p.s, out, ns) || lt(out) !== ns)) return back();
  if (nb > 0 && (!moveProp(p.b, outB, nb) || lt(outB) !== nb)) return back();
  S.gr[gid] = { id: gid, o, n: String(d.name || '').replace(/[<>&"]/g, '').slice(0, 24) || 'Лорд', d: dir.map((v) => Math.round(v / len * 1e5) / 1e5), q: n, q0: n, t, until: t + Math.max(60000, Math.min(Number(d.life) || 600000, 3600000)), b };
  if (lt(p.s) + lt(p.b) + grSum() !== before) { delete S.gr[gid]; return back(); }   // сумма не должна меняться никогда
  opNote(p, op);
  S.t.raid = (S.t.raid || 0) + n;
  if (ns > 0) hist(p, 'raid', -ns, 'склад ограблен');
  if (nb > 0) hist(p, 'raid', -nb, 'сумка ограблена');
  const tx = 'rd' + rid();
  if (ns > 0) jl('ledger', { k: 'raid', tx, op: b, side: 'sto', id: o, by: String(by || ''), d: -ns, bal: lt(p.s), cls: { dep: out.dep, conv: out.conv, earn: eSum(out) } });
  if (nb > 0) jl('ledger', { k: 'raid', tx, op: b, side: 'bag', id: o, by: String(by || ''), d: -nb, bal: lt(p.b), cls: { dep: outB.dep, conv: outB.conv, earn: eSum(outB) } });
  jl('ledger', { k: 'raid', tx, op: b, side: 'ground', id: o, gid, d: n });
  touch(p); save();
  return n;
}
/** Контроль целостности: сумма всех счетов + на земле + вернувшееся в казну по сроку; плюс проверка инвариантов. */
export function audit() {
  const bad = []; let bag = 0, sto = 0, hol = 0;   // HOLD-GOLD: hol — в трюмах
  const chkA = (id, w, a) => {
    for (const c of ['dep', 'conv']) if (!Number.isSafeInteger(a[c]) || a[c] < 0) bad.push(id + ':' + w + '.' + c + '=' + a[c]);
    let prev = -Infinity;
    for (const x of a.earn) { if (!Number.isSafeInteger(x[1]) || x[1] <= 0 || !Number.isFinite(x[0])) bad.push(id + ':' + w + '.earn ' + JSON.stringify(x)); if (x[0] < prev) bad.push(id + ':' + w + '.earn order'); prev = x[0]; }
  };
  let cr = 0;   // GC-SPLIT: счёт CROWN считается отдельно от золота
  for (const id in S.p) { const p = S.p[id]; chkA(id, 'b', p.b); chkA(id, 's', p.s); bag += lt(p.b); sto += lt(p.s); if (p.h) { chkA(id, 'h', p.h); hol += lt(p.h); } if (p.cr != null) { if (!Number.isSafeInteger(p.cr) || p.cr < 0) bad.push(id + ':cr=' + p.cr); else cr += p.cr; } }
  let gr = 0; for (const g of Object.values(S.gr)) { if (!Number.isSafeInteger(g.q) || g.q < 0) bad.push('gr ' + g.id); gr += g.q; }
  let mer = 0; for (const sid in (S.mer || {})) { chkA(sid, 'mer', S.mer[sid]); mer += lt(S.mer[sid]); }   // CE-MER
  return { bag, sto, hol, mer, ground: gr, expired: S.t.expire, total: bag + sto + hol + mer + gr + S.t.expire, spent: S.t.spend, p2p: S.t.p2p, imkFee: S.t.imkFee || 0, cr, grant: S.t.grant || 0, bad };   // GC-SPLIT: cr — счета CROWN, grant — выдано золота gold_grant   // CE-MER: mer — на балансах торговцев
}
/** Рынок/купцы/рабы/суда в режиме CROWN: сервер списывает и зачисляет сам. fn — исходный обработчик (без изменений, если игрок выключен). */
export function wrap(kind, id, d, fn) {
  id = String(id);
  const op = String(d && d.op || '');
  if (!on(id)) {
    const r = fn(id, d);
    // продавец выключен — как раньше; включённый покупатель платит через свой маршрут
    return r;
  }
  activate(id);
  const b0 = () => tot(P(id));
  if ((op === 'claim' || op === 'sell') && isleRoom(id) <= 0) return { ok: false, err: 'isle_cap', ce: 1 };   // CE-ISLE: торговля на острове упирается в потолок получателя
  const rid = () => kind + ':' + crypto.randomBytes(6).toString('hex');
  if (kind === 'market') {
    if (op === 'buy' && C.mktLot) {
      const lot = C.mktLot(String(d.lot || ''), String(d.m || ''));
      const n = lot ? Math.min(lot.n, Math.max(0, Math.floor(Number(d.n) || 0))) : 0;
      if (lot && n > 0 && n * lot.p > b0()) return { ok: false, err: 'no_crown', need: n * lot.p };
      const r = fn(id, d);
      if (r && r.ok && r.cost > 0) { const s = spendP(id, r.cost, 'market', rid(), { transit: true, burn: r.fg || 0 }); if (!s.ok) jl('abuse', { id, k: 'market_unpaid', cost: r.cost }); save(); }
      return { ...r, ce: 1 };
    }
    if (op === 'claim') { const r = fn(id, d); if (r && r.ok && r.g > 0) { credit(id, Math.floor(r.g), 'conv', 'market_sale', rid()); save(); } return { ...r, ce: 1 }; }
    return fn(id, d);
  }
  if (kind === 'ships') {
    if (op === 'rent' && C.shipLot) {
      const l = C.shipLot(String(d.o || '')), h = Math.max(0, Math.min(3, Math.floor(Number(d.h) || 0)));
      if (l && h && l.p * h > b0()) return { ok: false, err: 'no_crown', need: l.p * h };
      const r = fn(id, d);
      if (r && r.ok && r.cost > 0) { spendP(id, r.cost, 'ship_rent', rid(), { transit: true }); save(); }
      return { ...r, ce: 1 };
    }
    if (op === 'claim') { const r = fn(id, d); if (r && r.ok && r.g > 0) { credit(id, Math.floor(r.g), 'conv', 'ship_rent_income', rid()); save(); } return { ...r, ce: 1 }; }
    return fn(id, d);
  }
  if (kind === 'guild') {
    if (op === 'buy') {
      const r = fn(id, d);
      if (r && r.cost > 0 && r.ok !== false) { const s = spendP(id, r.cost, 'guild_buy', rid()); if (!s.ok) { try { fn(id, { op: 'undo', sid: d.sid }); } catch (_) {} save(); return { ...r, ok: false, err: 'no_crown', need: r.cost, ce: 1 }; } save(); }
      return { ...r, ce: 1 };
    }
    if (op === 'sell') { const r = fn(id, d); if (r && r.cost > 0 && r.ok !== false) { credit(id, Math.floor(r.cost), 'conv', 'guild_sale', rid()); S.t.npc += Math.floor(r.cost); save(); } return { ...r, ce: 1 }; }
    return fn(id, d);
  }
  if (kind === 'slaves') {
    if (op === 'buy') {
      const r = fn(id, d);
      if (r && r.ok !== false && r.cost > 0) { const s = spendP(id, r.cost, 'slave', rid()); if (!s.ok) { try { fn(id, { op: 'undo', sid: r.s && r.s.id, pen: d.pen }); } catch (_) {} save(); return { ok: false, err: 'no_crown', need: r.cost, ce: 1 }; } save(); }
      return { ...r, ce: 1 };
    }
    if (op === 'tr_b') {   // CE-MER: n > 0 — пополнить торговца со СКЛАДА, n < 0 — забрать на СКЛАД (n <= -1e9 — всё); из любого места, ключ повтора d.k
      const sid = String(d.sid || ''), n = Math.floor(Number(d.n) || 0);
      const v = fn(id, { op: 'view' }), s0 = v && v.own && v.own.find((o) => o.id === sid);
      if (!s0 || !s0.tr || s0.fw) return { ...v, ok: false, err: s0 && s0.fw ? 'follow' : 'bad', ce: 1 };
      if (n === 0) return { ...v, ok: false, err: 'bad_amount', ce: 1 };
      // CE-TWC: проверка «только на рынке торговца» (Дрон 11.11) снята — Дрон 13.11: забирается из любого места сразу на склад
      const r = merXfer(id, sid, n > 0 ? 'dep' : 'out', n > 0 ? n : (n <= -1e9 ? 0 : -n), d.k);
      return { ...fn(id, { op: 'view' }), ok: !!r.ok, ...(r.ok ? {} : { err: r.err }), g: r.g || 0, ...(r.dup ? { dup: 1 } : {}), ...(r.capped ? { capped: 1 } : {}), ...(r.need ? { need: r.need } : {}), b: bal(id), v: P(id).v, ce: 1 };
    }
    if (op === 'wh_cash') {   // CE-TWC: касса торгового склада -> склад игрока целиком; только у своего торговца на его рынке (как сам склад), ключ повтора d.k
      const v = fn(id, { op: 'view' }), m = String(d.at || '');
      if (!v || !v.wh) return { ...v, ok: false, err: 'nowh', ce: 1 };
      if (!m || !(v.own || []).some((o) => o.tr && !o.fw && o.tr.m === m)) return { ...v, ok: false, err: 'whfar', ce: 1 };
      const r = merXfer(id, 'wh' + id, 'out', 0, d.k);
      return { ...fn(id, { op: 'view' }), ok: !!r.ok, ...(r.ok ? {} : { err: r.err }), g: r.g || 0, ...(r.dup ? { dup: 1 } : {}), ...(r.capped ? { capped: 1 } : {}), b: bal(id), v: P(id).v, ce: 1 };
    }
    return fn(id, d);
  }
  return fn(id, d);
}


// ───────── CE-MER (Дрон 05.11.2026): баланс торговца ─────────
// Баланс нанятого торговца — отдельный счёт того же вида, что у игрока (dep/conv/earn), S.mer[sid]. Он входит в обязательства (liabilities).
// «Пополнить» берёт ТОЛЬКО со склада игрока, «Забрать» кладёт ТОЛЬКО на склад; из любого места. Каждое движение — одна синхронная операция
// (без await): снять с одного счёта, положить на другой, сверить сумму до/после (иначе откат из снимка) и пара записей журнала с общим tx.
// Ключ повтора k хранится в p.ops владельца: повтор запроса (обрыв связи) ничего не двигает второй раз. Выручка с продаж торговца
// (server.mjs, прилавок) падает прямо на его баланс как conv, закупки торговца (slaves.mjs) снимаются с него. Курс, цены, сжигание не затронуты.
const merId = (v) => (/^(?:s[0-9]{1,9}|wh[0-9]{3,20})$/.test(String(v)) ? String(v) : '');   // CE-TWC: wh<лорд> — касса торгового склада (тот же вид счёта)
function merAcct(sid, owner) { S.mer = S.mer || {}; let a = S.mer[sid]; if (!a) a = S.mer[sid] = { o: String(owner), dep: 0, conv: 0, earn: [] }; return a; }
export function merOn(owner) { try { return !!(S && FILES && on(owner)); } catch (_) { return false; } }
export function merBal(sid) { const a = S && S.mer && S.mer[sid]; return a ? lt(a) : 0; }
/** Выручка торговца sid (хозяин owner) на его баланс. true — зачислено. */
export function merSale(sid, owner, n, why) {
  n = Math.floor(Number(n) || 0); sid = merId(sid);
  if (!sid || !(n > 0) || n > 1e12 || !merOn(owner)) return false;
  const a = merAcct(sid, owner);
  if (a.o !== String(owner)) return false;
  a.conv += n; dirty = true;
  jl('ledger', { k: 'mer_sale', sid, o: String(owner), n, bal: lt(a), w: why || 'sale' });
  return true;
}
/** Торговец платит за закупку: снимает до n (dep, conv, earn). Возвращает, сколько снято. */
export function merPay(sid, n, why) {
  n = Math.floor(Number(n) || 0);
  const a = S && S.mer && S.mer[merId(sid)];
  if (!a || !(n > 0)) return 0;
  const got = takeFrom(a, n, ['dep', 'conv', 'earn']);
  if (got > 0) { dirty = true; jl('ledger', { k: 'mer_pay', sid: String(sid), o: a.o, n: got, bal: lt(a), w: why || 'buy' }); }
  return got;
}
/** dir 'dep': склад игрока -> баланс торговца; 'out': баланс торговца -> склад (n = 0 — весь баланс). */
export function merXfer(id, sid, dir, n, k) {
  id = String(id); sid = merId(sid); n = Math.floor(Number(n) || 0);
  if (!sid || (dir !== 'dep' && dir !== 'out') || !merOn(id)) return { ok: false, err: 'bad' };
  if (dir === 'dep' && sid.startsWith('wh')) return { ok: false, err: 'bad' };   // CE-TWC: кассу склада не пополняют, только забирают
  if (!/^[A-Za-z0-9_.:-]{6,48}$/.test(String(k || ''))) return { ok: false, err: 'bad_key' };
  if (dir === 'dep' && !isInt(n)) return { ok: false, err: 'bad_amount' };
  if (dir === 'out' && !(n >= 0 && n <= 1e12)) return { ok: false, err: 'bad_amount' };
  const p = activate(id), t = Date.now(), op = 'mer:' + k;
  if (opSeen(p, op)) return { ok: true, dup: 1, g: 0 };
  const ex = S.mer && S.mer[sid];
  if (ex && ex.o !== id) return { ok: false, err: 'bad' };
  p.mx = (p.mx || []).filter((x) => t - x < MIN);
  if (p.mx.length >= 60) return { ok: false, err: 'rate' };
  const a = dir === 'dep' ? merAcct(sid, id) : ex;
  let want = n;
  if (dir === 'out') {
    if (!a) return { ok: true, g: 0 };
    want = n > 0 ? Math.min(n, lt(a)) : lt(a);
    if (!(want > 0)) return { ok: true, g: 0 };
    const room = isleRoom(id);
    if (room !== Infinity) { if (room <= 0) return { ok: false, err: 'isle_cap' }; want = Math.min(want, room); }
  } else if (lt(p.s) < want) return { ok: false, err: 'no_crown', need: want, sto: lt(p.s) };
  const src = dir === 'dep' ? p.s : a, dst = dir === 'dep' ? a : p.s;
  const before = lt(p.s) + lt(a), snap = JSON.stringify([p.s, a]);
  if (!moveProp(src, dst, want) || lt(p.s) + lt(a) !== before) {
    const r = JSON.parse(snap); Object.assign(p.s, r[0]); Object.assign(a, r[1]);   // откат: сумма не должна меняться никогда
    jl('abuse', { id, k: 'mer_rollback', sid, dir, n: want });
    return { ok: false, err: 'bad' };
  }
  const tx = 'mx' + rid();
  p.mx.push(t); opNote(p, op);
  hist(p, 'mer', dir === 'dep' ? -want : want, dir === 'dep' ? 'торговцу' : 'от торговца');
  jl('ledger', { k: 'mer_xfer', tx, op: k, dir, side: 'sto', id, sid, d: dir === 'dep' ? -want : want, bal: lt(p.s) });
  jl('ledger', { k: 'mer_xfer', tx, op: k, dir, side: 'mer', id, sid, d: dir === 'dep' ? want : -want, bal: lt(a) });
  touch(p); save();
  return { ok: true, g: want, ...(dir === 'out' && n > 0 && want < n ? { capped: 1 } : {}) };
}

/** IMK 30.11 (Дрон: рынок ✨ эксклюзивов у торговцев на повозках, imk.mjs): золото из сумки покупателя в сумку продавца — одним шагом,
 *  классы пропорционально (moveProp), сумма до == сумме после (иначе откат из снимка), ключ повтора k (op 'imk:'+k — один раз),
 *  продавец на нуб-острове — не выше лимита острова. Журнал: пара imk_xfer с общим tx (buyer −n / seller +net) и imk_fee (комиссия, тот же tx).
 *  IMK-FEE 30.11 (Дрон: «Комиссия 10%»): с продажи удерживается IMK_FEE_PCT% цены (вниз до целого 🪙) — явный СТОК по закону сохранения:
 *  покупатель платит цену лота, продавец получает цену − комиссия, комиссия уходит из игры с записью в журнале (k=imk_fee, счётчик S.t.imkFee). */
export const IMK_FEE_PCT = 10;
export const imkFeeOf = (price) => Math.floor(Math.max(0, Math.floor(Number(price) || 0)) * IMK_FEE_PCT / 100);
export function imkXfer(buyer, seller, n, k) {
  buyer = String(buyer); seller = String(seller); n = Math.floor(Number(n) || 0);
  if (!buyer || buyer === seller || !isInt(n) || n > 1e9) return { ok: false, err: 'bad' };
  if (!/^[A-Za-z0-9_.:-]{6,48}$/.test(String(k || ''))) return { ok: false, err: 'bad_key' };
  if (!on(buyer) || !on(seller)) return { ok: false, err: 'bad' };
  const b = activate(buyer), s = activate(seller), t = Date.now(), op = 'imk:' + k;
  if (opSeen(b, op)) return { ok: true, dup: 1 };
  b.ix = (b.ix || []).filter((x) => t - x < MIN);
  if (b.ix.length >= 30) return { ok: false, err: 'rate' };
  if (lt(b.b) < n) return { ok: false, err: 'no_crown', need: n };
  const fee = imkFeeOf(n), net = n - fee;   // IMK-FEE: комиссия рынка (явный сток), продавцу — цена минус комиссия
  const room = isleRoom(seller);
  if (room !== Infinity && room < net) return { ok: false, err: 'isle_cap' };
  const before = lt(b.b) + lt(s.b), snap = JSON.stringify([b.b, s.b]), sink = { dep: 0, conv: 0, earn: [] };
  if ((fee > 0 && !moveProp(b.b, sink, fee)) || !moveProp(b.b, s.b, net) || lt(b.b) + lt(s.b) !== before - fee) {
    const r = JSON.parse(snap); Object.assign(b.b, r[0]); Object.assign(s.b, r[1]);   // откат: сумма меняется ровно на комиссию, иначе — ничего
    jl('abuse', { id: buyer, k: 'imk_rollback', seller, n, fee });
    return { ok: false, err: 'bad' };
  }
  const tx = 'ik' + rid();
  b.ix.push(t); opNote(b, op);
  hist(b, 'imk', -n, 'рынок вещей'); hist(s, 'imk', net, fee > 0 ? `рынок вещей (комиссия ${IMK_FEE_PCT}%)` : 'рынок вещей');
  jl('ledger', { k: 'imk_xfer', tx, op: k, side: 'buyer', id: buyer, seller, d: -n, bal: lt(b.b) });
  jl('ledger', { k: 'imk_xfer', tx, op: k, side: 'seller', id: seller, buyer, d: net, bal: lt(s.b) });
  if (fee > 0) jl('ledger', { k: 'imk_fee', tx, op: k, id: buyer, seller, n: fee, p: n, pct: IMK_FEE_PCT, w: 'imk', cls: { dep: sink.dep, conv: sink.conv, earn: eSum(sink) } });   // IMK-FEE: комиссия — явный сток
  S.t.p2p += net; S.t.imkFee = (S.t.imkFee || 0) + fee;
  touch(b); touch(s); save();
  return { ok: true, fee, net };
}

// ───────── HTTP ─────────
function readBody(req, max = 8192) { return new Promise((resolve) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > max) { try { req.destroy(); } catch (_) {} } }); req.on('end', () => { try { const d = JSON.parse(b || '{}'); resolve(d && typeof d === 'object' && !Array.isArray(d) ? d : {}); } catch (_) { resolve({}); } }); }); }
function J(res, code, o) { if (o && typeof o === 'object' && !Array.isArray(o) && (o.b || o.on === 1) && !o.pk) { try { o.pk = pegView(); } catch (_) {} }   /* CE-PEG */
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); }
export function view(id) {
  if (!on(id)) return { ok: true, on: 0 };
  const p = activate(id), f = cfg();
  return { ok: true, on: 1, wdOn: f.crownWithdraw.on ? 1 : 0, dry: f.crownWithdraw.dry ? 1 : 0, b: bal(id), items: f.items, rate: f.rate, burnPct: f.burnPct, dep: depView(id), wd: wdState(id), hist: p.hist.slice(0, 30), conv: p.cv || null, loss: (p.loss || []).slice(0, 3), bagLifeMin: Math.round(f.bag.dropLifeMs / 60000), ref: refView(id), day: ceDayInfo(p), pt: pegPt(), v: p.v };   // CE-PEG: pk добавляет J(), pt — таблица якорных цен (A-центы)
}
const JW = new Map();   // CE-DEP3
let depChk = 0;
const WALLET_RE = /^(?:[EU]Q[A-Za-z0-9_-]{46}|0:[0-9a-fA-F]{64})$/;
/** POST /kingdoms/crown — id уже подписан (signGate). */
export async function http(req, res) {
  const d = await readBody(req);
  const id = String(d.id || ''), op = String(d.op || 'view');
  if (!/^\d{3,20}$/.test(id) || (C.allowed && !C.allowed(id))) return J(res, 403, { ok: false, error: 'forbidden' });
  try {
    if (op === 'view') return J(res, 200, view(id));
    if (op === 'refs') return J(res, 200, refList(id));   // REF-TAB 09.11: вкладка «Рефералы» — всем, и без CROWN-экономики
    if (!on(id)) return J(res, 200, { ok: false, on: 0, err: 'off' });
    if (op === 'drop') { const r = drop(id, d); save(); return J(res, 200, r); }
    if (op === 'xfer') { activate(id); const k = String(d.k || '').slice(0, 40); if (!k) return J(res, 200, { ok: false, err: 'bad' }); const r = xfer(id, XF[d.d] ? d.d : 'put', typeof d.n === 'number' ? d.n : NaN, 'x:' + k); save(); return J(res, 200, { ...r, b: bal(id), v: P(id).v }); }   // CE-BAG
    if (op === 'toss') { activate(id); const r = toss(id, d); save(); return J(res, 200, { ...r, b: bal(id), v: P(id).v }); }   // CE-TOSS 11.11
    if (op === 'spend') {
      const ops = Array.isArray(d.ops) ? d.ops.slice(0, 30) : [], done = [], bad = [], chg = [];
      activate(id);
      for (const o of ops) {
        const k = String(o && o.k || '').slice(0, 40), n = Math.floor(Number(o && o.n) || 0), w = String(o && o.w || 'other').replace(/[^\w:-]/g, '').slice(0, 24) || 'other';
        if (!k || !(n > 0)) { bad.push({ k, err: 'bad' }); continue; }
        if (w === 'shop' && SHOP_W_STOP) { bad.push({ k, err: 'off' }); continue; }   // Оружейная на стопе
        const pegged = Number(d.pk) > 0;   // CE-PEG: новый клиент шлёт суммы в якорных центах и свой курс pk; старый (без pk) — в реальных
        if (o.t === 'x') { const ck = Number(d.pk), sk = pegK(); let nr = pegged ? (ck > sk / 4 && ck < sk * 4 ? Math.max(1, Math.round(n * ck)) : pxR(n)) : n; { const pp = P(id), srcL = lt(o.d === 'take' ? pp.s : o.d === 'htake' ? hp(pp) : pp.b); if (nr > srcL && nr - srcL <= 1) nr = srcL; } /* CE-XPK: перенос — по курсу клиента (им посчитана сумма в A), чтобы смена курса не давала ложное no_crown */ const r = xfer(id, XF[o.d] ? o.d : 'put', nr, 'x:' + k); if (r.ok) done.push(k); else bad.push({ k, err: r.err }); continue; }   // CE-BAG
        if (PAID_W.has(w)) {   // CE-PAID: платная услуга мира — цену берёт сервер (таблица GRAM x свой курс), а не клиент; ключ повтора хранится 30 сут.
          if (o.t === 'x') { bad.push({ k, err: 'bad' }); continue; }
          const pa = pegA(w); if (!(pa > 0)) { bad.push({ k, err: 'off' }); continue; }
          const pp = P(id), pd = pp.pd || (pp.pd = {});
          if (pd[k]) { done.push(k); continue; }
          const pr = pxR(pa), r = spendP(id, pr, w, 's:' + k, { pref: 'b' });
          if (!r.ok) { bad.push({ k, err: r.err }); continue; }
          if (!r.dup) {
            pd[k] = Date.now();
            const ks = Object.keys(pd); if (ks.length > 200) { ks.sort((a, b) => pd[a] - pd[b]); for (const x of ks.slice(0, ks.length - 200)) delete pd[x]; }
            for (const x of ks) if (Date.now() - pd[x] > 30 * DAY) delete pd[x];
            if (pegged) { const exp = Math.max(1, Math.round(n * Number(d.pk))); if (exp !== pr) chg.push({ k, exp, got: pr }); }
          }
          done.push(k); continue;
        }
        let nr = pegged ? pxR(n) : n; { const tt = tot(P(id)); if (nr > tt && nr - tt <= 1) nr = tt; }   // CE-PEG: округление не должно ронять трату «на всё»
        { const f0 = cfg().spendFix[w], fx = typeof f0 === 'string' ? pegA(f0) : f0; if (fx != null) { const fr = pxR(fx); if (nr < fr) { jl('abuse', { id, k: 'spend_floor', w, n: nr, floor: fr }); nr = fr; } } }   // BRAIN-0 E4 (07.12.2026): у трат с постоянной ценой цену называет сервер (DEFAULT_CFG.spendFix); клиент прислал меньше — списываем по цене
        const r = spendP(id, nr, w, 's:' + k, { pref: Number(o.ns) > Number(o.nb) ? 's' : 'b' });
        if (r.ok) { done.push(k); if (pegged && !r.dup && Math.abs(Number(d.pk) - pegK()) > 1e-9) { const exp = Math.max(1, Math.round(n * Number(d.pk))); if (exp !== nr) chg.push({ k, exp, got: nr }); } } else bad.push({ k, err: r.err });
      }
      if (bad.length) jl('abuse', { id, k: 'spend_bad', bad });
      save();
      return J(res, 200, { ok: true, done, bad, ...(chg.length ? { chg } : {}), b: bal(id), v: P(id).v });   // CE-PEG: chg — цена пересчитана по новому курсу
    }
    if (op === 'wallet') {
      const a = String(d.addr || '').trim();
      if (!WALLET_RE.test(a)) return J(res, 200, { ok: false, err: 'bad_addr' });
      const k = a.toLowerCase(), own = S.wl[k];
      if (own && own !== id) { jl('abuse', { id, k: 'wallet_taken', addr: a, owner: own }); return J(res, 200, { ok: false, err: 'taken' }); }
      const p = P(id); if (p.wallet && p.wallet.toLowerCase() !== k) delete S.wl[p.wallet.toLowerCase()];
      S.wl[k] = id; p.wallet = a; touch(p); jl('ledger', { id, k: 'wallet', addr: a }); save();
      return J(res, 200, { ok: true, wd: wdState(id) });
    }
    if (op === 'ticket') { activate(id); const r = ticket(id, String(d.cont || '')); return J(res, 200, { ...r, b: bal(id), v: P(id).v }); }   // CE-ISLE
    if (op === 'jw') {   // CE-DEP3: адрес кошелька жетона CROWN у игрока (нужен для jetton transfer через TonConnect) и его баланс
      const a = String(d.owner || '').trim();
      if (!WALLET_RE.test(a)) return J(res, 200, { ok: false, err: 'bad_addr' });
      const ck = a.toLowerCase(), c = JW.get(ck);
      if (c && Date.now() - c.t < 60000) return J(res, 200, c.v);
      let v;
      try { const j = await getJ(`${TONAPI}/accounts/${encodeURIComponent(a)}/jettons/${cfg().jetton}`); const w = (j.wallet_address || {}).address; v = w ? { ok: true, jw: w, bal: Number(j.balance || 0) / 1e9 } : { ok: false, err: 'no_jetton' }; }
      catch (e) { v = { ok: false, err: /^404/.test(String(e && e.message)) ? 'no_jetton' : 'tonapi' }; console.error('[ce] jw tonapi', id, String(e && e.message).slice(0, 60)); }
      if (!v.ok) {   // CE-JWFB 08.11: tonapi не ответил (лимит/сбой) или 404 — сверяем по toncenter, иначе игрок видит «Не удалось получить ваш кошелёк CROWN»
        try {
          const r = await fetch(`https://toncenter.com/api/v3/jetton/wallets?owner_address=${encodeURIComponent(a)}&jetton_address=${cfg().jetton}&limit=1`, { signal: AbortSignal.timeout(12000) });
          if (!r.ok) throw new Error(String(r.status));
          const w = ((await r.json()).jetton_wallets || [])[0];
          v = w && w.address ? { ok: true, jw: String(w.address).toLowerCase(), bal: Number(w.balance || 0) / 1e9 } : { ok: false, err: 'no_jetton' };
        } catch (e) { console.error('[ce] jw toncenter', id, String(e && e.message).slice(0, 60)); }
      }
      if (JW.size > 500) JW.clear();
      if (v.ok || v.err === 'no_jetton') JW.set(ck, { t: Date.now(), v });   // CE-JWFB: сбой не кэшируем, «попробуйте ещё раз» сразу идёт в сеть
      return J(res, 200, v);
    }
    if (op === 'depcheck') {   // CE-DEP3: окно «Пополнить» просит сверить цепь сейчас (не чаще раза в 12 с на весь сервер), ответ как у view
      if (cfg().deposit.watch && Date.now() - depChk > 12000) { depChk = Date.now(); await watchDeposits(); }
      return J(res, 200, view(id));
    }
    if (op === 'withdraw') return J(res, 200, withdraw(id, d.n));
    return J(res, 400, { ok: false, err: 'op' });
  } catch (e) { console.error('[ce] http', op, e && e.stack); return J(res, 500, { ok: false }); }
}

// ───────── админка (ключ CE_ADMIN_KEY) ─────────
function adminOk(key) { const k = process.env.CE_ADMIN_KEY || ''; return k.length >= 16 && typeof key === 'string' && key.length === k.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(k)); }
function tail(file, n) { try { const s = fs.readFileSync(FILES[file], 'utf8').trim().split('\n'); return s.slice(-n).reverse().map((l) => { try { return JSON.parse(l); } catch (_) { return { raw: l }; } }); } catch (_) { return []; } }
export function report() {
  const f = cfg(), rows = [];
  for (const id in S.p) { const p = S.p[id], b = bal(id); rows.push({ id, name: C.nameOf ? C.nameOf(id) : '', on: on(id) ? 1 : 0, bag: b.bag / 100, sto: b.sto / 100, hol: (b.hol || 0) / 100, dep: b.dep / 100, conv: b.conv / 100, earn: b.earn / 100, mat: b.mat / 100, tot: b.tot / 100, cr: b.cr / 100, spent: p.spent / 100, burned: p.burned / 100, wd: p.wdn / 100, hours: +(p.ms / HOUR).toFixed(1), island: C.island && C.island(id) ? 1 : 0, wallet: p.wallet || '', jumps: p.jumps || 0, cv: p.cv || null, today: p.day }); }
  rows.sort((a, b) => b.tot - a.tot);
  const T = {}; for (const k in S.t) T[k] = S.t[k] / (k === 'depGram' ? 1 : 100);
  return { at: Date.now(), flags: { crownEconomy: f.crownEconomy, crownWithdraw: f.crownWithdraw, depositWatch: f.deposit.watch, swapLive: f.deposit.swapLive, monitor: f.monitor.on }, totals: T, book: book(), peg: { ...pegView(), h: (pegS().h || []).slice(-24), tgt: pegS().tgt }, stop: { ...S.stop, rows: metrics() }, chain: S.chain.k2 || S.chain.pool ? { k2: S.chain.k2, pool: S.chain.pool, pxN: (S.chain.px || []).length } : null, players: rows, audit: audit(), ground: Object.values(S.gr), wd: S.wd.slice(-100).reverse(), deposits: (S.dep.list || []).slice(-50).reverse(), ledger: tail('ledger', 80), burn: tail('burn', 40), abuse: tail('abuse', 60), cfg: f };
}
export async function adminHttp(req, res) {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'GET' && u.pathname.endsWith('/crown-admin-ref')) return refHttp(req, res, u);   // CE-REF
  if (req.method === 'GET') {
    if (!adminOk(u.searchParams.get('key') || '')) return J(res, 403, { ok: false, error: 'forbidden' });
    if (u.searchParams.get('fmt') === 'json') return J(res, 200, report());
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });
    return res.end(ADMIN_HTML);
  }
  const d = await readBody(req, 16384);
  if (!adminOk(String(d.key || ''))) return J(res, 403, { ok: false, error: 'forbidden' });
  const op = String(d.op || '');
  try {
    if (op === 'pause') { S.stop.paused = true; S.stop.manual = true; S.stop.at = Date.now(); dirty = true; save(); jl('ledger', { k: 'admin_pause' }); return J(res, 200, { ok: true }); }
    if (op === 'resume') { S.stop.paused = false; S.stop.manual = false; dirty = true; save(); jl('ledger', { k: 'admin_resume' }); return J(res, 200, { ok: true, stop: evalStop() }); }
    if (op === 'cancel_wd') return J(res, 200, wdCancel(String(d.wid || ''), 'admin'));
    if (op === 'flag') {   // { on, allow } — флаг экономики
      const patch = { crownEconomy: {} };
      if (typeof d.on === 'boolean') patch.crownEconomy.on = d.on;
      if (Array.isArray(d.allow)) patch.crownEconomy.allow = d.allow.map(String).filter((x) => x === '*' || /^\d{3,20}$/.test(x));
      jl('ledger', { k: 'admin_flag', patch });
      const c = writeCfg(patch); return J(res, 200, { ok: true, crownEconomy: c.crownEconomy });
    }
    if (op === 'wdflag') { const patch = { crownWithdraw: {} }; if (typeof d.on === 'boolean') patch.crownWithdraw.on = d.on; if (typeof d.dry === 'boolean') patch.crownWithdraw.dry = d.dry; jl('ledger', { k: 'admin_wdflag', patch }); const c = writeCfg(patch); return J(res, 200, { ok: true, crownWithdraw: c.crownWithdraw }); }
    if (op === 'chain') return J(res, 200, { ok: true, r: await readChain(), stop: evalStop() });
    if (op === 'peg') {   // CE-PEG: { fixed } — ручной курс (0 = снять), { refresh:true } — обновить сейчас, { on } — включить/выключить пересчёт
      const patch = { peg: {} };
      if (typeof d.on === 'boolean') patch.peg.on = d.on;
      if (d.fixed != null) patch.peg.fixed = Math.max(0, Number(d.fixed) || 0);
      if (Object.keys(patch.peg).length) { jl('ledger', { k: 'admin_peg', patch }); writeCfg(patch); }
      pegUpdate(true); save();
      return J(res, 200, { ok: true, peg: pegView() });
    }
    if (op === 'sim_deposit') {   // только песочница: CE_SANDBOX=1
      if (process.env.CE_SANDBOX !== '1') return J(res, 403, { ok: false, error: 'sandbox_only' });
      return J(res, 200, depositIn({ key: 'sim:' + crypto.randomBytes(6).toString('hex'), kind: d.kind === 'gram' ? 'gram' : 'crown', amount: Number(d.amount) || 0, comment: cfg().deposit.comment + ' ' + String(d.uid || ''), test: 1, simCredit: true }));
    }
    if (op === 'sim') {   // песочница: подвинуть время созревания / часы / остров для проверки вывода
      if (process.env.CE_SANDBOX !== '1') return J(res, 403, { ok: false, error: 'sandbox_only' });
      const uid = String(d.uid || ''); if (!/^\d{3,20}$/.test(uid)) return J(res, 400, { ok: false, error: 'uid' });
      const p = P(uid); if (d.age) { p.joined -= Number(d.age) * DAY; for (const a of [p.b, p.s]) a.earn.forEach((x) => { x[0] -= Number(d.age) * DAY; }); } if (d.hours) p.ms += Number(d.hours) * HOUR;
      if (d.expireGround) for (const g of Object.values(S.gr)) g.until = Date.now() - 1;   // CE-BAG: песочница — кучка сгорела по времени
      if (d.clearLock) { delete p.xf; }
      if (d.chain) S.chain = merge(S.chain, d.chain);
      if (Array.isArray(d.px)) S.chain.px = d.px;
      touch(p); save();
      return J(res, 200, { ok: true, b: bal(uid), wd: wdState(uid), stop: evalStop() });
    }
    // CE-BURN 04.11.2026: отметка реального сжигания с казны K2 (скрипт ce-chain/burn-k2.mjs); key = хэш транзакции, повтор не прибавляется
    if (op === 'burn_done') {
      const n = Math.floor(Number(d.n)), key = String(d.tx || '');
      if (!(n > 0) || key.length < 8) return J(res, 400, { ok: false, error: 'n/key' });
      S.bk = S.bk || {};
      if (S.bk[key]) return J(res, 200, { ok: true, dup: true, burnDone: S.t.burnDone });
      S.bk[key] = n; S.t.burnDone += n; dirty = true; save();
      jl('ledger', { k: 'burn_done', n, key });
      return J(res, 200, { ok: true, burnDone: S.t.burnDone, toBurn: book().toBurn });
    }
    // CE-GEN 04.11.2026: отметка перевода доли Genesis с казны K2 в хаб (скрипт ce-chain/genesis-k2.mjs); key = хэш транзакции, повтор не прибавляется
    if (op === 'genesis_done') {
      const n = Math.floor(Number(d.n)), key = String(d.tx || ''), retro = d.kind === 'retro';
      if (!(n > 0) || key.length < 8) return J(res, 400, { ok: false, error: 'n/key' });
      S.gk = S.gk || {};
      if (S.gk[key]) return J(res, 200, { ok: true, dup: true, genesis: S.t.genesis, genesisDone: S.t.genesisDone, genesisRetroDone: S.t.genesisRetroDone });
      S.gk[key] = { n, kind: retro ? 'retro' : 'run', at: Date.now() };
      if (retro) S.t.genesisRetroDone = (S.t.genesisRetroDone || 0) + n; else S.t.genesisDone = (S.t.genesisDone || 0) + n;
      dirty = true; save();
      jl('ledger', { k: 'genesis_done', n, key, kind: retro ? 'retro' : 'run' });
      return J(res, 200, { ok: true, genesis: S.t.genesis, genesisDone: S.t.genesisDone, genesisRetroDone: S.t.genesisRetroDone, owed: S.t.genesis - S.t.genesisDone });
    }
    // GC-SPLIT 24.11: выдача/возврат ЗОЛОТА игроку (игровая валюта, не финансы; решение владельца 24.11): на СКЛАД, класс «в игре» (conv, не выводится).
    // Ключ повтора gkey (key — ключ админки) хранится навсегда (S.gg): повтор ничего не начисляет. n — в 🪙 (как цены игры). Не больше split.grantMax_c за раз. check:true — только проверка.
    if (op === 'gold_grant') {
      const uid = String(d.uid || ''), a = Math.floor(Number(d.n)), key = String(d.gkey || ''), why = String(d.why || '').slice(0, 120);
      if (!/^\d{3,20}$/.test(uid) || !S.p[uid]) return J(res, 400, { ok: false, error: 'uid' });
      if (!/^[A-Za-z0-9_.:-]{6,64}$/.test(key)) return J(res, 400, { ok: false, error: 'gkey' });
      const max = Number((cfg().split || {}).grantMax_c) || 1000000;
      if (!(a > 0) || a > max) return J(res, 400, { ok: false, error: 'n', max });
      S.gg = S.gg || {};
      if (S.gg[key]) return J(res, 200, { ok: true, dup: 1, rec: S.gg[key], now: bal(uid) });
      const r = pxR(a);
      if (d.check) return J(res, 200, { ok: true, check: 1, uid, a, n: r, now: bal(uid), max });
      const p = P(uid), b0 = bal(uid), au0 = audit();
      p.s.conv += r; S.t.grant = (S.t.grant || 0) + r;
      S.gg[key] = { uid, a, n: r, t: Date.now(), w: why, by: String(d.by || '').slice(0, 40) };
      opNote(p, 'gg:' + key); hist(p, 'conv', r, why ? 'возврат: ' + why : 'выдача золота');
      jl('ledger', { id: uid, k: 'gold_grant', n: r, a, key, w: why, by: S.gg[key].by, sto: lt(p.s) });
      touch(p); dirty = true; save();
      const b1 = bal(uid), au1 = audit();
      return J(res, 200, { ok: true, uid, a, n: r, before: b0, after: b1, delta: b1.tot - b0.tot, crSame: b1.cr === b0.cr, auditBad: au1.bad.length, goldTotalDelta: au1.total - au0.total });
    }
    // PAIR-RET 28.11.2026 (закон сохранения, решение владельца): парный ВОЗВРАТ золота к ранее снятому (gold_take, S.gg[pair].n < 0). НЕ эмиссия: S.t.grant не растёт.
    // Возврат не больше снятого минус уже возвращённое; ключ повтора rkey (S.gv) хранится навсегда. Зачисляется на склад, класс «в игре» (conv).
    if (op === 'gold_return') {
      const uid = String(d.uid || ''), n = Math.floor(Number(d.n)), rkey = String(d.rkey || ''), pair = String(d.pair || ''), why = String(d.why || '').slice(0, 160), by = String(d.by || '').slice(0, 40);
      if (!/^\d{3,20}$/.test(uid) || !S.p[uid]) return J(res, 400, { ok: false, error: 'uid' });
      if (!/^[A-Za-z0-9_.:-]{6,64}$/.test(rkey) || !/^[A-Za-z0-9_.:-]{6,64}$/.test(pair)) return J(res, 400, { ok: false, error: 'key' });
      if (!(n > 0)) return J(res, 400, { ok: false, error: 'n' });
      S.gv = S.gv || {};
      if (S.gv[rkey]) return J(res, 200, { ok: true, dup: 1, rec: S.gv[rkey], now: bal(uid) });
      const tk = (S.gg || {})[pair]; if (!tk || !(tk.n < 0)) return J(res, 400, { ok: false, error: 'no_take' });
      const given = Object.values(S.gv).filter((x) => x.pair === pair).reduce((s, x) => s + x.n, 0);
      if (n > -tk.n - given) return J(res, 400, { ok: false, error: 'over', left: -tk.n - given });
      if (d.check) return J(res, 200, { ok: true, check: 1, uid, n, left: -tk.n - given, now: bal(uid) });
      const p = P(uid), b0 = bal(uid), au0 = audit();
      p.s.conv += n; S.t.give = (S.t.give || 0) + n;
      S.gv[rkey] = { uid, n, pair, t: Date.now(), w: why, by };
      opNote(p, 'gv:' + rkey); hist(p, 'conv', n, 'возврат: ' + why);
      jl('ledger', { id: uid, k: 'gold_return', n, key: rkey, pair, w: why, by, sto: lt(p.s) });
      touch(p); dirty = true; save();
      const b1 = bal(uid), au1 = audit();
      return J(res, 200, { ok: true, uid, n, before: b0, after: b1, delta: b1.tot - b0.tot, auditBad: au1.bad.length, goldTotalDelta: au1.total - au0.total, grantSame: au1.grant === au0.grant });
    }
    return J(res, 400, { ok: false, error: 'op' });
  } catch (e) { console.error('[ce] admin', op, e && e.stack); return J(res, 500, { ok: false, error: String(e && e.message) }); }
}

// ───────── запуск ─────────
export function initCrownEcon(ctx) {
  C = ctx || {};
  const dir = C.dataDir || '/data';
  FILES = { cfg: dir + '/crown-econ-config.json', state: dir + '/crown-econ.json', prices: dir + '/crown-prices-gram.json', ledger: dir + '/crown-ledger.jsonl', burn: dir + '/crown-burn.jsonl', abuse: dir + '/crown-abuse.jsonl', wd: dir + '/crown-wd.jsonl', genesis: dir + '/crown-genesis.jsonl', legacy: dir + '/crown-conv-legacy.json' };   // CE-GEN   // BRAIN-0 E3: замороженная таблица золота первого включения
  cfg(); load();
  try { pegUpdate(true); } catch (e) { console.error('[ce] peg init', e && e.message); }   // CE-PEG: курс сразу из накопленной истории пула
  try { refBackfill(); } catch (e) { console.error('[ce] REF-TAB backfill', e && e.message); }   // REF-TAB 09.11
  setInterval(save, 2000).unref?.();
  let lastChain = 0;
  setInterval(() => {
    try {
      const f = cfg();
      if ((f.monitor.on || f.crownEconomy.on) && Date.now() - lastChain > f.monitor.everyMin * MIN) { lastChain = Date.now(); readChain().then(() => evalStop()).catch((e) => console.error('[ce] chain', e && e.message)); }
      pegUpdate(false);   // CE-PEG: раз в час, не более ±stepPct
      if (f.deposit.watch) watchDeposits();
      if (f.ref && f.ref.on && f.crownEconomy.on) pullRef();   // CE-REF
    } catch (e) { console.error('[ce] tick', e && e.message); }
  }, 60000).unref?.();
  setTimeout(() => { pullRef(true); }, 8000).unref?.();   // CE-REF
  console.log('[ce] экономика CROWN загружена: игроков', Object.keys(S.p).length, '| флаг', cfg().crownEconomy.on ? 'ВКЛ' : 'выкл');
  return { refSet: (m) => { S.rm = Object.assign(S.rm || {}, m); dirty = true; }, refView, on, pose, http, adminHttp, death, ground, groundTake, audit, xfer, questCrown, nlCredit, nlSpend, nlSpendR, nlSpendLand, nlRefundLand, nlCrownOf, nlCents, nlSpendC, nlCreditC, pegText, pegA, pegK, pxR, pxA, pegView, pvp, wrap, view, report, evalStop, readChain, depositIn, bal, lastPose };
}
/** BRAIN-0 B-2 (07.12.2026): последняя серверная поза лорда { t, x, y, z } или null — клад копается там, где сервер видит лорда, а не где говорит запрос. */
export function lastPose(id) { const p = S && S.p && S.p[String(id)]; return p && p.lp && Number.isFinite(p.lp.t) ? { t: p.lp.t, x: p.lp.x, y: p.lp.y, z: p.lp.z } : null; }

const ADMIN_HTML = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CROWN НЗ — админка</title>
<style>
:root{--bg:#f6f4ef;--fg:#1d1b16;--mut:#6b665c;--card:#fff;--bd:#e3ded3;--g:#2f7d32;--y:#b7791f;--r:#c62828;--acc:#7a5a00}
@media (prefers-color-scheme:dark){:root{--bg:#15130f;--fg:#ece6da;--mut:#a39b8b;--card:#1f1c17;--bd:#353027;--g:#66bb6a;--y:#e0a43a;--r:#ef5350;--acc:#f0c040}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:1180px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:4px 0 12px}h2{font-size:15px;margin:0 0 8px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.card{background:var(--card);border:1px solid var(--bd);border-radius:10px;padding:12px;margin-bottom:12px}
.k{color:var(--mut);font-size:12px}.v{font-size:18px;font-weight:600;font-variant-numeric:tabular-nums}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}td,th{border-bottom:1px solid var(--bd);padding:5px 6px;text-align:left;vertical-align:top;font-size:13px}th{color:var(--mut);font-weight:500}
.wrap{overflow-x:auto}.z-green{color:var(--g)}.z-yellow{color:var(--y)}.z-red{color:var(--r)}.z-n\\/a{color:var(--mut)}
button{background:var(--acc);color:#111;border:0;border-radius:8px;padding:7px 12px;font-weight:600;cursor:pointer;margin:2px}button.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}
code{font-size:12px;word-break:break-all}.pill{display:inline-block;padding:2px 8px;border-radius:99px;border:1px solid var(--bd);font-size:12px}
</style></head><body><main>
<h1>👑 CROWN «Новые Земли»: экономика</h1><div id="app">Загрузка…</div></main>
<script>
const key=new URLSearchParams(location.search).get('key')||'';
const fmt=(n,d=2)=>n==null||n===''?'—':typeof n==='number'?n.toLocaleString('ru-RU',{maximumFractionDigits:d}):n;
const dt=t=>t?new Date(t).toLocaleString('ru-RU'):'—';
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function post(o){const r=await fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({key,...o})});return r.json();}
async function act(o,ask){if(ask&&!confirm(ask))return;const r=await post(o);alert(JSON.stringify(r).slice(0,400));load();}
window.act=act;
async function load(){
 const r=await fetch(location.pathname+'?fmt=json&key='+encodeURIComponent(key));if(!r.ok){document.getElementById('app').textContent='Нет доступа';return;}
 const d=await r.json(),F=d.flags,T=d.totals,B=d.book;
 const c=(k,v,s)=>'<div class="card"><div class="k">'+k+'</div><div class="v">'+v+'</div>'+(s?'<div class="k">'+s+'</div>':'')+'</div>';
 let h='<div class="card"><h2>Флаги</h2>'+
 '<p>Экономика CROWN: <b>'+(F.crownEconomy.on?'ВКЛЮЧЕНА':'выключена')+'</b> · список: <code>'+esc((F.crownEconomy.allow||[]).join(', '))+'</code></p>'+
 '<p>Вывод: <b>'+(F.crownWithdraw.on?(F.crownWithdraw.dry?'включён (сухой, без переводов)':'ВКЛЮЧЁН'):'выключен')+'</b> · наблюдение пополнений: '+(F.depositWatch?'вкл':'выкл')+' · живой своп: '+(F.swapLive?'ВКЛ':'выкл')+'</p>'+
 '<button onclick="act({op:\\'flag\\',on:true,allow:[\\'<ADMIN_TG_ID>\\',\\'<ADMIN_TG_ID>\\',\\'446223925\\']},\\'Включить экономику CROWN для троих?\\')">Включить троим</button>'+
 '<button class="sec" onclick="act({op:\\'flag\\',on:false},\\'Выключить экономику CROWN для всех?\\')">Выключить всем</button>'+
 '<button class="sec" onclick="act({op:\\'flag\\',on:true,allow:[\\'*\\']},\\'Включить экономику CROWN ВСЕМ игрокам?\\')">Включить всем</button>'+
 '<button class="sec" onclick="act({op:\\'chain\\'})">Обновить цепь</button>'+
 (d.stop.paused?'<button onclick="act({op:\\'resume\\'},\\'Снять паузу вывода?\\')">Возобновить вывод</button>':'<button class="sec" onclick="act({op:\\'pause\\'},\\'Поставить вывод на паузу?\\')">Пауза вывода</button>')+'</div>';
 h+='<div class="grid">'+c('Казна K2 в цепи',fmt(B.onchain,0)+' CROWN',d.chain&&d.chain.k2?('GRAM '+fmt(d.chain.k2.ton,3)+' · '+esc(d.chain.k2.status||'')+' · '+dt(d.chain.k2.at)):'не читалась')+c('Казна по учёту',fmt(B.expected,0),'старт '+fmt(B.fund0,0)+' + ввод − выплачено')+c('Обязательства игрокам',fmt(B.claims),'все счета + заявки')+c('К сжиганию',fmt(B.toBurn),'сожжено в цепи: '+fmt(T.burnDone))+c('Свободно в казне',fmt(B.free,0))+c('Пул DeDust',d.chain&&d.chain.pool?fmt(d.chain.pool.gram,1)+' GRAM':'—',d.chain&&d.chain.pool?fmt(d.chain.pool.crown,0)+' CROWN':'')+'</div>';
 h+='<div class="grid">'+c('Дроп (сервер)',fmt(T.drop))+c('Квесты',fmt(T.quest))+c('Клад/вирт.',fmt(T.treas))+c('Пересчёт голды',fmt(T.conv))+c('Купцы (продажи)',fmt(T.npc))+c('Внесено CROWN',fmt(T.dep),'GRAM внесено: '+fmt(T.depGram,3))+c('Потрачено',fmt(T.spend))+c('Сожжено (учёт)',fmt(T.burn+T.wdFeeBurn+T.pvpBurn))+c('Вернулось в фонд',fmt(T.fund))+c('Genesis 5%',fmt(T.genesis),'в хаб ушло '+fmt(T.genesisDone)+' · задним числом '+fmt(T.genesisRetroDone))+c('Переводы игрокам',fmt(T.p2p))+c('PvP',fmt(T.pvp))+c('Вывод: заявки',fmt(T.wdReq),'комиссия '+fmt(T.wdFee)+' · выплачено '+fmt(T.wdPaid))+c('Сумка/склад (CE-BAG)',fmt(d.audit.bag/100)+' / '+fmt(d.audit.sto/100),'на земле '+fmt(d.audit.ground/100)+' · у торговцев '+fmt((d.audit.mer||0)/100)+' · выпало всего '+fmt(T.bagLost)+' · подобрано '+fmt(T.bagTake)+' · сгорело по сроку '+fmt(T.expire)+(d.audit.bad.length?' · ОШИБКИ '+d.audit.bad.length:''))+'</div>';
 h+='<div class="card"><h2>Стоп-краны: <span class="z-'+d.stop.state+'">'+d.stop.state+'</span>'+(d.stop.paused?' · вывод на ПАУЗЕ':'')+'</h2><div class="wrap"><table><tr><th>Метрика</th><th>Сейчас</th><th>Жёлтая</th><th>Красная</th><th></th></tr>'+d.stop.rows.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+fmt(x.v,1)+' '+esc(x.unit||'')+'</td><td>'+fmt(x.y)+'</td><td>'+fmt(x.r)+'</td><td class="z-'+x.z+'">'+x.z+'</td></tr>').join('')+'</table></div></div>';
 h+='<div class="card"><h2>Игроки ('+d.players.length+')</h2><div class="wrap"><table><tr><th>id</th><th>имя</th><th>вкл</th><th>в сумке</th><th>на складе</th><th>внесено</th><th>в игре</th><th>добыто</th><th>созрело</th><th>всего</th><th>потрачено</th><th>сожжено</th><th>вывод</th><th>часы</th><th>остров</th><th>кошелёк</th><th>пересчёт</th></tr>'+d.players.map(p=>'<tr><td>'+p.id+'</td><td>'+esc(p.name)+'</td><td>'+(p.on?'✓':'')+'</td><td>'+fmt(p.bag)+'</td><td>'+fmt(p.sto)+'</td><td>'+fmt(p.dep)+'</td><td>'+fmt(p.conv)+'</td><td>'+fmt(p.earn)+'</td><td>'+fmt(p.mat)+'</td><td><b>'+fmt(p.tot)+'</b></td><td>'+fmt(p.spent)+'</td><td>'+fmt(p.burned)+'</td><td>'+fmt(p.wd)+'</td><td>'+p.hours+'</td><td>'+(p.island?'✓':'')+'</td><td><code>'+esc(p.wallet)+'</code></td><td>'+(p.cv?fmt(p.cv.crownA+p.cv.cart,0)+' 🪙 + '+p.cv.nl+' → '+fmt(p.cv.centi/100):'')+'</td></tr>').join('')+'</table></div></div>';
 h+='<div class="card"><h2>Заявки на вывод</h2><div class="wrap"><table><tr><th>№</th><th>игрок</th><th>сумма</th><th>комиссия</th><th>к выплате</th><th>кошелёк</th><th>когда</th><th>статус</th><th></th></tr>'+d.wd.map(w=>'<tr><td>'+w.id+'</td><td>'+w.uid+'</td><td>'+fmt(w.n/100)+'</td><td>'+fmt(w.fee/100)+'</td><td>'+fmt(w.net/100)+'</td><td><code>'+esc(w.wallet)+'</code></td><td>'+dt(w.at)+'</td><td>'+w.st+'</td><td>'+(['dry','queued','approved'].includes(w.st)?'<button class="sec" onclick="act({op:\\'cancel_wd\\',wid:\\''+w.id+'\\'},\\'Отменить и вернуть на счёт?\\')">Отменить</button>':'')+'</td></tr>').join('')+'</table></div></div>';
 h+='<div class="card"><h2>Пополнения</h2><div class="wrap"><table><tr><th>когда</th><th>игрок</th><th>чем</th><th>сумма</th><th>CROWN</th><th>статус</th></tr>'+d.deposits.map(x=>'<tr><td>'+dt(x.t)+'</td><td>'+esc(x.uid)+'</td><td>'+x.kind+'</td><td>'+fmt(x.amt,4)+'</td><td>'+fmt((x.c||0)/100)+(x.quote?' (котировка '+fmt(x.quote)+')':'')+'</td><td>'+esc(x.st)+(x.test?' · тест':'')+'</td></tr>').join('')+'</table></div></div>';
 const lg=a=>'<div class="wrap"><table>'+a.map(x=>'<tr><td>'+dt(x.t)+'</td><td><code>'+esc(JSON.stringify(Object.fromEntries(Object.entries(x).filter(([k])=>k!=='t'))))+'</code></td></tr>').join('')+'</table></div>';
 h+='<div class="card"><h2>Журнал операций</h2>'+lg(d.ledger)+'</div><div class="card"><h2>Сжигание</h2>'+lg(d.burn)+'</div><div class="card"><h2>Подозрительное (анти-абуз)</h2>'+lg(d.abuse)+'</div>';
 document.getElementById('app').innerHTML=h;
}
load();setInterval(load,30000);
</script></body></html>`;
