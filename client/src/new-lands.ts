import { fmtCe, ceGramTxt } from './crown-econ';   // CE-NL2
import { landHtml, landEnter, landLeave, landAct, type LandHost } from './shop-land-ui';   // MERCH2 10.11: «Купить землю» в «Земле» веера
import { sgUiCss } from './shop-grades-ui';
// «Новые Земли» — панель экономики открытого мира (СТЕЙДЖ, Олег 03.10.2026).
// Всё авторитетно на сервере (mp-server/new-lands.mjs, /mps/nl/*, подпись Telegram initData).
// Панель — обычный DOM поверх мира: 3D не нагружает, опрос сервера идёт только пока панель открыта.
// Деньги тестовые (Gold и CROWN стейджа), реальные балансы не затрагиваются.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { SCROLL_IMG, scrollIco } from './scroll-icon';
import { buildIco, shipIco, unitIco } from './build-thumb';
import { LAND_GEO } from './environment/land-geo';
import { GRAVE_PID, MAZE_PID } from './environment/land-parcels';
import { hydraDevInfo, setHydraDev } from './kingdom-world';
import { tx } from './nl-i18n';
import { FOOD_TIER_H } from './food';   // FOOD30 23.11: подсказка «Еда» берёт цифры из расхода
import { t } from './i18n';
import { questsOn, questsToggle } from './environment/quests';   // Олег 18.10: «Эпохи» → «Задания», отдельная кнопка «Кланы»
import { setGoodsCache } from './weapons';
import { setSgCache } from './weapons';   // SG-CORE 09.11
import { effZoom } from './ui/ui-zoom';
import { HZ_SLOTS, HZ_PRICE, hzThumb, dkLabel } from './environment/dungeon-kit';   // Олег 21.10: «Хозяйство» в «Стройке»   // Дрон 19.10: размер интерфейса

/** Олег 25.11: реферальная ссылка пресейла для раздела «Друзья» (тот же формат, что в Оружейной: ?start=ref_<tg id>). */
function frRefLink(): string {
  const id = (window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id;
  return id ? 'https://t.me/NewCrownLandsBot?start=ref_' + id : 'https://t.me/NewCrownLandsBot';
}

type Res = Record<string, number>;
interface Build {
  id: string; kind: string; done: boolean; prog: number; manh: number; lvl?: number; up?: { prog: number; manh: number } | null;
  // уровни (Олег 07.10): название уровня, что он даёт, следующий уровень с ценой и причиной блокировки; virt — постройка поместья
  lname?: string; rate?: number; house?: number; virt?: boolean;
  next?: { lvl: number; name: string; cost: Res; rate: number; house: number; lock: string | null; need: number | null } | null;
}
/** Владение: несколько соседних гектаров одного материка, продаётся целиком (Олег 07.10). */
export interface Dom { id: number; name: string; region: string; regionName: string; dep?: boolean; haul?: number; tier: number; tierName: string; n: number; coast: boolean; price: number; free: number; owner: string | null; ownerName: string | null; tax: number; settlers: number; renames?: number }
interface MyParcel {
  id: number; res: string; res2: string | null; rich: number; tier: string; tierName: string; ton: number; crown: number;
  owner: string | null; ownerName: string | null; oil: boolean; debtDays: number; debt: number; taxWeek: number;
  builds: Build[]; workers: Record<string, number>; jobs: string[]; coast?: boolean; yard?: number;
  // регион и поселенец (Олег 07.10)
  region?: string; regionName?: string; cont?: string; contName?: string; domain?: Dom | null; rent?: { pct: number; to: string | null } | null; tenant?: boolean; th?: number; transport?: number; workerCap?: number; maxB?: number; costs?: Record<string, Res>;
}
interface Me {
  id: string; name: string; crownA: number; crown: number; res: Res; rates: Res; crownAPerH: number; units: Res; unitCap: number; era: number;
  pack: string | null; voucher: { tier: string; builds: string[] } | null; housing: number; workers: number; free: number; hired: number;
  shieldUntil: number; newbieUntil: number; faucetIn: number; dep: Res; worth: number; atk: number; def: number; parcels: MyParcel[];
  log: { t: number; text: string }[]; orders: any[]; certs: any[]; queuePos: number; contracts: any[]; raidCd: number;
  ships: Res; shipq: { id: string; pid: number; type: string; manh: number; prog: number }[]; voyages: any[]; needCoast?: boolean;
  // платные удобства (Олег 07.10)
  domains?: Dom[]; rentGot?: number; rentPaid?: number; taxGot?: Record<string, number>; taxDue?: Record<string, number>;
  tester?: boolean; zbt?: boolean; supervised?: boolean; supK?: number; slots?: number; slotsBusy?: number; speed?: Record<string, number>;
  perks?: { stewardUntil: number; guildUntil: number; charter: boolean; slot3: boolean; slot4: boolean };
}
interface Cat { cfg: any; res: string[]; ref: Res; tiers: any; builds: any; jobs: any; units: any; eras: any; packs: any; shipyard: any; ships: any; sea: any; bmax?: Record<string, number>; mine?: any; perks?: any; sup?: { off: number; on: number }; slotsBase?: number; regions?: Record<string, { name: string; raw: string; out: string; prod: string; job: string }>; levels?: any; haul?: { perH: number; cart: number; rail: number } }
interface Deps {
  root: HTMLElement;                                  // куда вешать панель (#kg-ov)
  mpBase: () => string;                               // https://host/mps
  currentParcel: () => { id: number; ocean: boolean } | null;
  takeBackpack: () => Res;                            // забрать wood/stone/food/ore/fur из рюкзака героя (обнуляет)
  returnBackpack: (r: Res) => void;                   // вернуть то, что склад не принял (потолок в час)
  backpack: () => Res;
  coastParcels: () => number[];                       // номера участков у воды (геометрию берега знает только клиент)
  /** Поместье игрока (Ратуша в мире): на каком оно участке, есть ли добыча и склад. null — поместья нет. */
  estate?: () => { pid: number; hall: boolean; prod: string | null; wh: boolean; lv?: number; plv?: number; hl?: number } | null;
  /** Дрон 08.10: работники лорда в мире и их задачи (вкладка «Люди»). */
  workers?: () => { n: number; max: number; cost: number; crown: number; hall: boolean; sq: boolean; full: boolean; dep: { name: string; icon: string; dist: number } | null; prod: { name: string; raw: string; mat: string; matName: string } | null; jobs: (string | null)[]; status: string[]; tier: string[]; names?: string[]; carry?: string[]; night: boolean; left: number; isle?: boolean; stock: number; pin: number; pout: number; mat: number; cap: number; auto?: number;
    eat?: number[]; tn?: number[]; eatNext?: number; food?: { on: boolean; grain: number; bread: number; hero: number; workers: number; tot: number; hours: number; heroHungry: boolean; workersHungry: boolean; leaveIn: number } } | null;   // FOOD 20.11
  workerJob?: (i: number, job: string | null) => string;
  workerHire?: () => string;
  workerFire?: (i: number) => string;   // Дрон 04.11: уволить работника
  twin?: () => { mode: string; isle: boolean; prod: boolean } | null;   // Дрон 01.11 (2): работа двойника, пока лорд не в сети
  twinMode?: (m: string) => string;
  /** Олег 20.10: раздел «Рабы» (и переименование спутника) в «Люди» — slave-market.ts. */
  slavesHtml?: () => string;
  slaveAct?: (a: string, v: string, root: HTMLElement) => Promise<void>;
  /** Олег 20.10: доска котировок рынков в разделе «Рынок» — guild.ts. */
  boardHtml?: () => string;
  boardAct?: (a: string, v: string) => void;
  boardDraw?: () => void;
  tradersHtml?: () => string;   // Дрон 05.11 (7): нанятые торговцы под котировками во вкладке «Рынок»
  onLand: (land: Record<string, { o: string; n: string }>) => void;
  taxClaim?: () => string;                           // TAXCLAIM 20.11: забрать накопленный налог на склад (мир)
  toast: (msg: string, good?: boolean) => void;
  /** Дрон 04.11: «Друзья» — лорды рядом (позвать в друзья) и список друзей для мира (друзей нельзя атаковать). */
  nearby?: () => { id: string; name: string }[];
  onFriends?: (ids: string[]) => void;
  /** Олег 21.10: «Хозяйство» — выбранный предмет встаёт перед лордом полупрозрачным; '' — получилось, иначе причина. */
  hzPick?: (key: string) => string;
}

const RES_UI: Record<string, [string, string]> = {
  logs: ['🌲', 'Брёвна'], grain: ['🌾', 'Зерно'], ore: ['⛏️', 'Руда'],
  wood: ['🪵', 'Брёвна'], stone: ['🪨', 'Камень'], food: ['🍖', 'Еда'], iron: ['⛓️', 'Железо'], fur: ['🦊', 'Пушнина'],
  coal: ['⚫', 'Уголь'], saltpeter: ['🧂', 'Селитра'], sulfur: ['🟡', 'Сера'], powder: ['💥', 'Порох'], steel: ['🔩', 'Сталь'],
  oil: ['🛢️', 'Нефть'], mazut: ['🟤', 'Мазут'], kerosene: ['🔥', 'Керосин'], gasoline: ['⛽', 'Бензин'],
};
const UNIT_ICON: Record<string, string> = { militia: '🗡️', archer: '🏹', knight: '🐎', musketeer: '🔫', cannon: '💣', steamram: '🚂', armoredcar: '🚙' };
const uIco = (k: string): string => unitIco(k, UNIT_ICON[k] || '');
const BUILD_ICON: Record<string, string> = {
  townhall: '🏛️', mill: '🌬️', hut: '🛖', stonehouse: '🏠', farm: '🌾', granary: '🏚️', lumber: '🪚', barn: '🐄', fort: '🏯', castle2: '🏰', citadel: '👑', walls: '🧱', mine: '⛏️',
  shipyard: '⚓', powdermill: '💥', foundry: '🔥', bastion: '🛡️', boiler: '♨️', steamsaw: '⚙️', steamhammer: '🔨', railway: '🛤️', oilpump: '🛢️', refinery: '🏭',
};
const ERR: Record<string, string> = {
  auth: 'Откройте игру через Telegram-бота — нужна подпись Telegram.', zbt_closed: 'В закрытом тесте это недоступно: землю берут в аренду, ресурсы добывают сами.', closed: 'Закрытый тест: доступ только по списку.', rate: 'Слишком часто, секунду…', no_crownA: 'Не хватает Gold.', no_crown: 'Не хватает CROWN.',
  raw: 'Сырьё не продаётся: его добывают, везут на свой квадрат и на переработку.', no_res: 'Не хватает ресурсов.', taken: 'Участок уже занят.', ocean: 'Это океан — не продаётся.', tier: 'Нужна земля выше рангом.', era: 'Нужна другая эпоха.',
  req: 'Сначала нужна другая постройка на этом участке.', no_oil: 'Нужна нефтяная жила на участке.', parcel_full: 'На участке нет места.',
  already: 'Уже построено (лимит на участке).', not_yours: 'Это не ваш участок.', housing: 'Не хватает жилья: стройте срубы и дома.',
  parcel_workers: 'На этом участке больше работников не поместится.', job_locked: 'Эта работа здесь недоступна.', job_max: 'Лимит работников на эту постройку.',
  unit_cap: 'Предел армии: стройте форт/замок.', cooldown: 'Подождите немного.', shield: 'У цели купол.', newbie: 'Цель — новичок под защитой.',
  bully: 'Нельзя нападать на того, кто вдвое слабее.', camp_empty: 'Лагерь разграблен, вернутся через час.', no_units: 'Выберите войска.',
  pack_taken: 'Пакет уже получен.', npc_cap: 'Казна сегодня больше не выкупает.', treasury_empty: 'В казне нет Gold.', bad_qty: 'Неверное количество.',
  too_many_orders: 'Слишком много заявок.', max_era: 'Это последняя эпоха.', busy: 'У вас уже есть работа.', own: 'Это ваше.', bad_terms: 'Неверные условия.',
  royal: 'Это королевское месторождение: оно общее и не продаётся.', isle: 'Остров Нубов ничей: земля здесь не продаётся.', domain_only: 'Земля продаётся целыми владениями: раздел «Земля».', bad_domain: 'Нет такого владения.', bad_tax: 'Оброк ставится от 1 до 70%.', bad_name: 'Название — от 2 до 24 знаков.',
  net: 'Нет связи с сервером.', bad_parcel: 'Встаньте на участок суши.',
  no_coast: 'Судоверфь строится только на участке у воды.', max_level: 'Это максимальный уровень.', yard_level: 'Нужна верфь выше уровнем.',
  queue_full: 'Стапели заняты: очередь верфи полна.', no_ships: 'Выберите корабли (свободные, не в плавании).', too_far: 'Этим кораблям туда не дойти: мала дальность.',
  region: 'На этой земле такое производство не ставят.', need_townhall: 'Сначала улучшите ратушу.', need_crown_hold: 'Для этого уровня нужно держать CROWN.',
  estate_build: 'Это постройка вашего поместья: она стоит в мире, из панели её не снести.',
  estate_up: 'Это постройка вашего поместья: она улучшается кружком у постройки в мире.',
  slots: 'Все очереди стройки заняты: дождитесь окончания или откройте ещё одну в разделе «Удобства».',
  need_charter: 'Нужна торговая грамота: раздел «Удобства».', req_perk: 'Сначала нужно другое удобство.', bad_perk: 'Нет такого удобства.',
  no_seats: 'На кораблях не хватает мест для отряда.', no_cargo: 'Груз не помещается в трюмы.', bad_ship: 'Нет такого корабля.',
};
// Олег 14.10: «Дом» и «Каменный дом» старой экономики заменены домом на квадрате — в «Построить» их больше нет (поставленные остаются).
const OLD_HOUSE = new Set(['hut', 'stonehouse']);
// Олег 20.10: значок «?» у построек в «Стройке» — что делает здание и что даёт каждый уровень (цифры как на сервере).
const BUILD_HELP: Record<string, string> = {
  townhall: 'Сердце участка: без ратуши остальное не строится. Её уровень — потолок для других: дом не выше уровня ратуши, лесопилка, мельница и шахта — на один уровень выше. С 3 уровня носильщики возят сырьё телегами (×2), с 5 уровня — по железной дороге (×4). 6 уровень — только тем, кто держит 20 000 CROWN.',
  hut: 'Жильё: чем выше уровень, тем больше жителей. Жители работают носильщиками, строителями и на промыслах (раздел «Люди»).',
  stonehouse: 'Жильё старого образца: +6 жителей.',
  granary: 'Бережёт добро от набегов: каждый амбар закрывает от грабежа каждого ресурса на 50 000 G. На участке до 5 амбаров.',
  barn: 'Открывает добычу селитры на участке и без шахты.',
  fort: 'Замок I: +20 жителей, оборона ×2, армия больше на 50 бойцов.',
  castle2: 'Замок II: +50 жителей, оборона ×2,5, армия больше на 150 бойцов.',
  citadel: 'Цитадель III: +150 жителей, оборона ×3, армия больше на 400 бойцов.',
  walls: 'Оборона при набеге ×1,5 (против пушек только ×1,1).',
  bastion: 'Оборона при набеге ×1,6, против пушек ×2,5. Сильнее стен.',
  shipyard: 'Только у воды. Строит корабли, вдвое ускоряет рыбалку на участке. Каждый уровень открывает корабль больше; улучшение и корабли — во вкладке «⚓ Флот».',
  powdermill: 'Открывает работу «Порох»: 40 селитры, 20 серы и 20 угля → 20 пороха в час на работника.',
  foundry: 'Открывает работу «Сталь»: 20 железа и 30 угля → 10 стали в час на работника.',
  boiler: 'Нужен для паровой лесопилки, парового молота и нефтекачки.',
  steamsaw: 'Носильщики брёвен на участке работают ×5, пока на складе есть уголь (20 в час).',
  steamhammer: 'Стройка на участке идёт вдвое быстрее, пока на складе есть уголь (30 в час).',
  oilpump: 'Только на нефтяной жиле. Открывает работу «Нефть»: 30 угля → 10 нефти в час (1 работник).',
  refinery: 'Открывает переработку нефти: 5 нефти → 2 мазута, 2 керосина и 1 бензина в час на работника (до 2 работников).',
};
const bHelpTxt = (k: string, cat: Cat): string => {
  const L = cat.levels?.[k], pr = Object.values(cat.regions || {}).find((r) => r.prod === k);
  let s = pr ? tx('Берёт со склада сырьё ({r}) и делает из него {o} один к одному: сколько сырья приняла за час, столько готового и дала. Больше своей мощности не принимает. Сырьё приносят носильщики (раздел «Люди»): один — около {h} в час, с телегами ×2, по железной дороге ×4. Пока идёт улучшение (сутки), не работает.',
    { r: rn(pr.raw).toLowerCase(), o: rn(pr.out).toLowerCase(), h: cat.haul?.perH ?? 16 }) : BUILD_HELP[k] ? tx(BUILD_HELP[k]) : '';
  if (L?.rate) s += ' ' + tx('Мощность по уровням, сырья в час: {l}.', { l: L.rate.slice(1).map(fmt).join(' → ') });
  else if (L?.house) s += ' ' + tx('Жителей по уровням: {l}.', { l: L.house.slice(1).join(' → ') });
  return s;
};
const SHIP_ICON: Record<string, string> = { boat: '🛶', longboat: '🚣', cog: '⛵', carrack: '🚢', caravel: '🏴‍☠️' };
// Олег 07.10: вместо эмодзи — мини-рендеры самих моделей (где модель есть)
const bIco = (k: string, lvl?: number): string => buildIco(k, BUILD_ICON[k] || '', lvl);
const sIco = (k: string): string => shipIco(k, SHIP_ICON[k] || '⛵');
const fmt = (n: number): string => Math.round(n).toLocaleString('ru-RU');
const big = (n: number): string => (n >= 1e9 ? tx('{n} млрд', { n: +(n / 1e9).toFixed(2) }) : n >= 1e6 ? tx('{n} млн', { n: +(n / 1e6).toFixed(1) }) : fmt(n));
const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const ri = (r: string): string => (RES_UI[r] ?? ['•', r])[0];
const rn = (r: string): string => tx((RES_UI[r] ?? ['', r])[1]);
/** Дрон 04.11: правка разметки на месте — одинаковые узлы остаются, меняются только текст, атрибуты и отличающиеся ветки. */
function patchKids(dst: Element, html: string): void {
  const t = document.createElement('template'); t.innerHTML = html;
  const patch = (o: Node, n: Node): void => {
    const a = Array.from(o.childNodes), b = Array.from(n.childNodes);
    b.forEach((nn, i) => {
      const on = a[i];
      if (!on) { o.appendChild(nn); return; }
      if (on.nodeType !== nn.nodeType || on.nodeName !== nn.nodeName) { o.replaceChild(nn, on); return; }
      if (on.nodeType !== 1) { if (on.nodeValue !== nn.nodeValue) on.nodeValue = nn.nodeValue; return; }
      const oe = on as Element, ne = nn as Element;
      for (const at of Array.from(oe.attributes)) if (!ne.hasAttribute(at.name)) oe.removeAttribute(at.name);
      for (const at of Array.from(ne.attributes)) if (oe.getAttribute(at.name) !== at.value) oe.setAttribute(at.name, at.value);
      patch(oe, ne);
    });
    for (let i = a.length - 1; i >= b.length; i--) a[i]!.parentNode?.removeChild(a[i]!);
  };
  patch(dst, t.content);
}
const left = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? tx('{h} ч {m} мин', { h, m }) : m ? tx('{m} мин {s} с', { m, s: s % 60 }) : tx('{s} с', { s }); };
const initData = (): string => { try { return String((window as any).Telegram?.WebApp?.initData || ''); } catch { return ''; } };

// Олег 13.10 (12): значки вкладок — золотые рельефы «Ампир» вместо эмодзи.
const EI = (k: string): string => `<img class="nl-ei" src="assets/icons/empire/${k}.webp?v=c20261018" alt="" draggable="false">`;
// Олег 18.10: «Эпохи» спрятаны (tab_era остался в коде), на их месте с той же картинкой «Задания» — журнал заданий; кланы — своей кнопкой.
const CLANS_N = (): string => (t('q.tab.clan') === 'Клан' ? 'Кланы' : t('q.tab.clan'));
const JOURNAL_TABS = new Set(['quests', 'clans']);
// Дрон 30.10: вкладки «Земля», «Стройка», «Армия», «Флот», «Кланы», «Удобства» убраны из панели и веера (код разделов остался).
// Олег 02.11: «Обзор» убран из панели и веера — для рейтинга есть свой раздел; по умолчанию открываются «Люди».
const NL_OFF = new Set(['home', 'land', 'build', 'army', 'fleet', 'clans', 'perks']);
const TABS: [string, string][] = ([['home', EI('home') + tx('Обзор')], ['land', EI('land') + tx('Земля')], ['build', EI('build') + tx('Стройка')], ['people', EI('people') + tx('Люди')], ['market', EI('market') + tx('Рынок')], ['friends', '<span class="nl-ei nl-fr-ei">🤝</span>' + tx('Друзья')],
  ['army', EI('army') + tx('Армия')], ['fleet', EI('fleet') + tx('Флот')], ['own', EI('land') + tx('Земля')], ['quests', EI('era') + t('q.ui.journal_h')], ['clans', EI('banner') + CLANS_N()], ['perks', EI('perks') + tx('Удобства')], ['log', EI('log') + tx('Журнал')]] as [string, string][]).filter(([k]) => !NL_OFF.has(k));

// Веер разделов (Олег 07.10: «не с одной кнопки-короны, разложи по разным кнопочкам»).
// Тап по короне раскрывает кнопки дугой вокруг неё, каждая открывает свой раздел панели.
// Порядок = важность: ближний ряд занимают первые в списке.
// Олег 19.10: «Задания» убраны из веера — тот же журнал открывает свиток «Квесты» (#kg-noob-btn)
const FAN: [string, string, string][] = ([
  ['build', '🏗️', tx('Стройка')], ['people', '👷', tx('Люди')], ['home', '🏛️', tx('Склад')], ['own', '🗺️', tx('Земля')], ['land', '🗺️', tx('Земля')], ['market', '⚖️', tx('Рынок')], ['friends', '🤝', tx('Друзья')],
  ['army', '⚔️', tx('Армия')], ['fleet', '⚓', tx('Флот')], ['clans', '🛡️', CLANS_N()], ['perks', '💎', tx('Удобства')], ['log', '📖', tx('Журнал')],
] as [string, string, string][]).filter(([k]) => !NL_OFF.has(k));
// Олег 13.10: «зачем так много кнопок игрокам» — кнопки открываются по мере развития, открытое остаётся открытым.
const GATE_KEY = 'surv:kw-unlock-v1';
const GATE_KEYS = ['nl:build', 'nl:people', 'nl:home', 'nl:land', 'nl:log', 'nl:market', 'nl:era', 'nl:perks', 'nl:army', 'nl:fleet', 'kg-daynight'];
const DOCK_MAX = 6;              // кнопок на экране, включая «Ещё»
const DOCK_ON = false;          // Олег 07.10 (2): «сверни все иконки как раньше в одну кнопку с Короной» — ряд кнопок выключен, разделы снова в веере короны
const FAN_R0 = 96;              // радиус ближнего ряда, px
const FAN_STEP = 72;            // шаг между рядами
const FAN_GAP = 62;             // место под одну кнопку на дуге
const FAN_EDGE = 130;           // ближе этого к краю экрана — считаем, что корона «у края»

export class NewLands {
  private el: HTMLDivElement;
  private fan: HTMLDivElement;
  private pingTimer = 0;
  private closeT = 0;
  private body!: HTMLDivElement;
  private me: Me | null = null;
  private cat: Cat | null = null;
  private world: any = null;
  private tab = 'people';
  private sel = -1;              // выбранный свой участок (стройка/люди)
  private selDom = -1;           // раскрытое владение в списке раздела «Земля»
  private bHelp = new Set<string>();   // Олег 20.10: раскрытые «?» построек в «Стройке»
  private dock!: HTMLDivElement; // постоянные кнопки разделов на экране игры
  private here: any = null;      // участок под ногами (с сервера)
  private mres = 'wood';
  private raidTarget: string | null = null;
  private timer = 0;
  private busy = false;
  private lastWorld = 0;
  private fr: { friends: { id: string; name: string; on: boolean }[]; inc: { id: string; name: string }[]; out: { id: string; name: string }[] } | null = null;   // Дрон 04.11: друзья
  private frQ = '';
  private frRm = '';
  private frInc: Set<string> | null = null;
  private frTimer = 0;
  private mktShape = '';   // Дрон 13.11: строение вкладки «Рынок» без текста — фон меняет только цифры
  private drawnTab = '';   // Дрон 04.11: какая вкладка сейчас нарисована (для «Люди» — правка на месте, без рывков)
  private touchAt = 0;      // Дрон 04.11: последнее касание/прокрутка панели — фоновое обновление ждёт
  private coastSent = false;
  private seaTarget: string | null = null;   // выбранная морская цель или 'trade'
  private gate: { on: boolean; hall: boolean; free: boolean } | null = null;
  private gateOpen: Set<string> | null = null;
  private gateSig = '';

  constructor(private d: Deps) {
    injectStyle();
    this.el = document.createElement('div');
    this.el.id = 'nl-root';
    this.el.innerHTML = `<div class="nl-card">
      <div class="nl-head"><b>👑 ${tx('Новые Земли')}</b><span class="nl-bal" id="nl-bal"></span></div>
      <div class="nl-tabrow"><div class="nl-tabs">${TABS.map(([k, n]) => `<button type="button" data-t="${k}">${n}</button>`).join('')}</div><button class="nl-x" type="button">✕</button></div>
      <div class="nl-body"></div>
      <div class="nl-foot"></div></div>`;   // Олег 23.10: строка про тестовую экономику стейджа убрана, отступ под вырез экрана остался
    this.body = this.el.querySelector('.nl-body') as HTMLDivElement;
    // Панель перехватывает касания — мир под ней не крутится.
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel', 'keydown']) this.el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'wheel' } as any);
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) this.close(); });
    this.el.querySelector('.nl-x')!.addEventListener('click', () => this.close());
    this.el.querySelectorAll<HTMLButtonElement>('.nl-tabs button').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.t || 'people')));
    this.body.addEventListener('click', (e) => { if (this.ldTapGhost(e)) return; this.onClick(e); });
    this.ldTapInit();   // MERCH3 11.11: «Купить землю» и витрина владений — на отпускании пальца (первое касание не теряется)
    for (const ev of ['pointerdown', 'touchmove', 'scroll', 'wheel']) this.body.addEventListener(ev, () => { this.touchAt = performance.now(); }, { passive: true });   // Дрон 04.11
    d.root.appendChild(this.el);

    this.fan = document.createElement('div');
    this.fan.id = 'nl-fan';
    this.fan.innerHTML = FAN.map(([k, icon, name], i) =>
      `<button type="button" class="nl-fan-b" data-t="${k}" style="--i:${i}"><span class="nl-fan-i">${icon}</span><span class="nl-fan-n">${name}</span></button>`).join('');
    // «Лорд в игре»: раз в минуту отмечаемся на сервере, пока вкладка видима, — при лорде жители работают втрое быстрее.
    const ping = (): void => { if (!document.hidden && initData()) void this.post('/nl/ping').catch(() => { /* нет связи — не страшно */ }); };
    ping(); this.pingTimer = window.setInterval(ping, 60_000);
    // Дрон 04.11: список друзей нужен миру всегда (друзей нельзя бить), а не только при открытой вкладке
    const frPoll = (): void => { if (!document.hidden && initData()) void this.frFetch(); };
    window.setTimeout(frPoll, 3000); this.frTimer = window.setInterval(frPoll, 20_000);
    for (const ev of ['pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel']) this.fan.addEventListener(ev, (e) => e.stopPropagation(), { passive: true } as any);
    this.fan.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.nl-fan-b');
      this.closeFan();
      if (b) {
        e.preventDefault(); this.open(b.dataset.t || 'people');
        // Олег 21.10: раздел открывается на pointerdown, и click того же нажатия падал на слот под пальцем («Стройка» ставила предмет «Хозяйства») — гасим его
        const eat = (ev: Event): void => { ev.preventDefault(); ev.stopPropagation(); };
        window.addEventListener('click', eat, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', eat, true), 700);
      }
    });
    d.root.appendChild(this.fan);

    // Постоянные кнопки разделов: главные видны на экране всегда, остальные раскрывает «Ещё».
    this.dock = document.createElement('div');
    this.dock.id = 'nl-dock';
    for (const ev of ['pointermove', 'pointerup', 'touchstart', 'touchmove']) this.dock.addEventListener(ev, (e) => e.stopPropagation(), { passive: true } as any);
    this.dock.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.nl-dock-b');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.dataset.t === 'more') this.toggleFan(b); else { this.closeFan(); this.open(b.dataset.t || 'people'); }
    });
    d.root.appendChild(this.dock);
    this.layoutDock();
    window.addEventListener('resize', this.onResize);
    this.applyOwn();   // Дрон 02.11: «Земля» скрыта, пока не знаем, что игрок владелец
    window.setTimeout(() => { void this.preload(); }, 3000);   // владения нужны карте мира ещё до открытия панели
    window.setInterval(() => { if (this.world && !this.isOpen() && !document.hidden && Date.now() - this.lastWorld > 60_000) void this.preload(true); }, 20_000);   // Дрон 02.11: новые названия владений доходят до карты у всех
  }

  private onResize = (): void => this.layoutDock();
  /** Дрон 02.11: переименованные владения — подписи на картах берут имя из LAND_GEO, подставляем серверное. */
  private applyDomNames(): void {
    let ch = false;
    for (const d of this.world?.domains || []) { const g = LAND_GEO.domains[d.id]; if (g && d.name && g.name !== d.name) { g.name = d.name; ch = true; } }
    if (ch) { const w = window as any; w.__nlDomNamesV = (w.__nlDomNamesV || 0) + 1; }
  }
  /** Тихо подгрузить мир (владения и лорды) — без сообщений об ошибке, если связи нет. */
  private async preload(force = false): Promise<void> {
    if ((this.world && !force) || !initData()) return;
    try { const r = await this.post('/nl/me', { cat: this.cat ? 0 : 1, world: 1 }); if (r.ok) { this.me = r.me; if (r.cat) this.cat = r.cat; if (r.world) { this.world = r.world; this.lastWorld = Date.now(); this.applyDomNames(); } this.applyGate(); this.applyOwn(); } } catch { /* */ }
  }
  /** Сколько кнопок помещается между компасом и кнопкой выстрела, столько и показываем; остальные — в «Ещё». */
  private layoutDock(): void {
    if (!DOCK_ON) { this.dock.innerHTML = ''; return; }
    const z = effZoom(this.dock), W = window.innerWidth / z, H = window.innerHeight / z;   // Дрон 19.10: px слоя (размер интерфейса)
    const top = 232, bottom = H - 222, step = 60;
    const fit = Math.max(2, Math.min(DOCK_MAX, Math.floor((bottom - top) / step) + 1));
    const main = FAN.slice(0, fit - 1);
    this.dock.innerHTML = [...main, ['more', '⋯', tx('Ещё')] as [string, string, string]].map(([k, icon, name], i) =>
      `<button type="button" class="nl-dock-b${k === 'more' ? ' more' : ''}" data-t="${k}" style="--i:${i}"><span class="nl-fan-i">${icon}</span><span class="nl-fan-n">${name}</span></button>`).join('');
    // дуга: центр окружности далеко справа за экраном, поэтому середина ряда выступает влево сильнее краёв
    const mid = (top + Math.min(bottom, top + (fit - 1) * step)) / 2, RAD = 300;
    this.dock.querySelectorAll<HTMLButtonElement>('.nl-dock-b').forEach((b, i) => {
      const y = mid + (i - (fit - 1) / 2) * step, dy = y - mid;
      const x = W - 38 - (Math.sqrt(RAD * RAD - dy * dy) - Math.sqrt(RAD * RAD - Math.pow((fit - 1) / 2 * step, 2)));
      b.style.left = `${x}px`; b.style.top = `${y}px`;
    });
    const inDock = new Set(main.map((x) => x[0]));
    this.fan.querySelectorAll<HTMLButtonElement>('.nl-fan-b').forEach((b) => b.classList.toggle('in-dock', inDock.has(b.dataset.t || '')));
  }
  private lastPlace = '';
  /** Название места под ногами для плашки в мире: владение или материк. Пустая строка — место то же, что в прошлый раз. */
  placeName(pid: number): string {
    const dom = LAND_GEO.dom[pid] ?? -1, reg = LAND_GEO.region[pid] || '';
    const name = pid === GRAVE_PID ? '⚰️ ' + tx('Могильник') : pid === MAZE_PID ? '🌀 ' + tx('Лабиринт') : dom >= 0 ? `«${tx(LAND_GEO.domains[dom]!.name)}»` : reg === 'kagun' ? '☠️ ' + tx('Кагун') : reg === 'isle' ? tx('Остров Нубов') : tx('Ничья земля');
    if (name === this.lastPlace) return '';
    this.lastPlace = name;
    return name;
  }
  /** Владение для карты мира (подпись и карточка). */
  domainInfo(id: number): Dom | null { return (this.world?.domains || []).find((d: Dom) => d.id === id) || null; }
  domainsAll(): Dom[] { return this.world?.domains || []; }
  /** С карты мира: открыть раздел «Земля» на выбранном владении. */
  openDomain(id: number): void { this.selDom = id; this.open('land'); }

  /** Олег 12.10: в веер короны складываются и кнопки мира (карта, рюкзак, питомец…), не только разделы Новых Земель. */
  fanAdd(el: HTMLElement): void { this.fan.appendChild(el); }
  isFanOpen(): boolean { return this.fan.classList.contains('open'); }
  closeFan(): void {
    if (this.isFanOpen()) this.d.root.querySelectorAll('.kg-fb.kg-newb').forEach((b) => b.classList.remove('kg-newb'));
    this.fan.classList.remove('open'); this.d.root.classList.remove('kg-fan-on');
  }
  /** Олег 13.10: что уже открыто игроку. on=false (разработчик выключил) — видно всё. hall — стоит Ратуша, free — квесты Острова Нубов пройдены. */
  setGate(g: { on: boolean; hall: boolean; free: boolean }): void { this.gate = g; this.applyGate(); }
  private applyGate(): void {
    const g = this.gate; if (!g) return;
    const me = this.me, root = this.d.root;
    let had = true;
    if (!this.gateOpen) {
      this.gateOpen = new Set(); had = false;
      try { const v = JSON.parse(localStorage.getItem(GATE_KEY) || 'null'); if (Array.isArray(v)) { this.gateOpen = new Set(v.map(String)); had = true; } } catch { /* */ }
    }
    const open = this.gateOpen, n0 = open.size;
    const builds = new Set<string>(); let coast = false;
    for (const p of me?.parcels || []) { if (p.coast) coast = true; for (const b of p.builds || []) if (b.done) builds.add(b.kind); }
    const any = (o?: Res): boolean => Object.values(o || {}).some((v) => v > 0);
    const era2 = (me?.era || 1) > 1;
    const hall = g.hall || builds.has('townhall') || (me?.parcels.length || 0) > 0;
    const prod = era2 || [...builds].some((k) => k !== 'townhall' && k !== 'hut');
    const rule: Record<string, boolean> = {
      'nl:build': hall, 'nl:people': hall, 'nl:home': hall, 'nl:land': hall, 'nl:log': hall,
      'nl:market': prod, 'nl:era': prod, 'nl:perks': prod,
      'nl:army': era2 || any(me?.units) || builds.has('fort') || (prod && (me?.crownA || 0) >= 20000),
      'nl:fleet': era2 || any(me?.ships) || builds.has('shipyard') || (prod && coast),
      'kg-daynight': g.free || hall,
    };
    const fresh: string[] = [];
    for (const k of GATE_KEYS) if (rule[k] && !open.has(k)) { open.add(k); fresh.push(k); }
    if (open.size !== n0 || !had) { try { localStorage.setItem(GATE_KEY, JSON.stringify([...open])); } catch { /* */ } }
    const sig = `${g.on ? 1 : 0}|${[...open].join(',')}`;
    if (sig === this.gateSig) return;
    this.gateSig = sig;
    for (const k of GATE_KEYS) {
      const lock = g.on && !open.has(k), isNew = g.on && had && fresh.includes(k);
      const els = k.startsWith('nl:') ? root.querySelectorAll(`.nl-fan-b[data-t="${k.slice(3)}"],.nl-tabs button[data-t="${k.slice(3)}"]`) : root.querySelectorAll('#' + k);
      els.forEach((b) => { b.classList.toggle('kg-lock', lock); if (isNew && !b.closest('.nl-tabs')) b.classList.add('kg-newb'); });
    }
    if (g.on && had && fresh.some((k) => !NL_OFF.has(k.slice(3)))) root.querySelector('#kg-nl-btn')?.classList.add('kg-newb');
  }
  /** Дрон 02.11: окно «Земля» (own) в короне — только у владельцев земли (владение куплено). */
  private isOwner(): boolean { return (this.me?.domains?.length || 0) > 0; }
  /** MERCH2 10.11: сервер открыл магазин этому игроку (тестеры: me.grades.stop === false) — в «Земле» есть «Купить землю». Не localStorage. */
  private landShopOn(): boolean { return (this.me as unknown as { grades?: { stop?: boolean } } | null)?.grades?.stop === false; }
  private ownSub = '';   // MERCH2 10.11: '' — мои владения, 'buy' — купить землю
  private ldConf: { txt: string; ok: string; run: () => Promise<void> } | null = null;
  private ldHost(): LandHost {
    return { post: (b) => this.post('/nl/act', b), toast: (m) => this.d.toast(m), render: () => { if (this.tab === 'own' && this.ownSub === 'buy') this.render(); },
      ask: (txt, ok, run) => { this.ldConf = { txt, ok, run }; this.render(); },
      balance: () => { try { return Number(JSON.parse(localStorage.getItem('sg:merch') || 'null')?.bal) || 0; } catch { return 0; } }, crown: () => true };
  }
  /** MERCH3 11.11: делегат касаний для «Мои владения / 🏰 Купить землю» и витрины владений (ownsub, ld*) — срабатывает на отпускании без сдвига. */
  private ldTapT = 0;
  private static readonly LD_TAP = /^(ownsub|ldyes|ldno|ld(flt|sel|buy|cas|chk|fgt|pay)(:|$))/;
  private ldTapInit(): void {
    this.body.addEventListener('pointerdown', (ev) => {
      const d = ev as PointerEvent; if (d.button > 0) return;
      const a0 = (d.target as Element | null)?.closest?.('[data-a]') as HTMLElement | null, key = a0?.dataset.a || '';
      if (!a0 || !NewLands.LD_TAP.test(key)) return;
      const val = a0.dataset.v || '', pid = d.pointerId, sx = d.clientX, sy = d.clientY, lim = d.pointerType === 'mouse' ? 8 : 12, tg = d.target as HTMLElement;
      let moved = false;
      const mv = (e: PointerEvent): void => { if (e.pointerId === pid && Math.hypot(e.clientX - sx, e.clientY - sy) > lim) moved = true; };
      const end = (e: PointerEvent): void => {
        if (e.pointerId !== pid) return;
        window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', end, true); window.removeEventListener('pointercancel', end, true);
        if (e.type !== 'pointerup' || moved || Math.hypot(e.clientX - sx, e.clientY - sy) > lim) return;
        let el: HTMLElement | null = a0.isConnected && this.body.contains(a0) ? a0 : null, t0: HTMLElement | null = el ? tg : null;
        if (!el) {   // панель перерисовалась между касанием и отпусканием — та же кнопка под пальцем
          const at = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null, b = at?.closest('[data-a]') as HTMLElement | null;
          if (b && b.dataset.a === key && (b.dataset.v || '') === val && this.body.contains(b)) { el = b; t0 = at; }
        }
        if (!el || (el as HTMLButtonElement).disabled) return;
        this.ldTapT = performance.now();
        this.onClick({ target: t0 || el } as unknown as Event);
      };
      window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
    });
  }
  /** click после касания, уже обработанного делегатом, — гасим (иначе сработает дважды). */
  private ldTapGhost(e: Event): boolean {
    const b = (e.target as HTMLElement | null)?.closest?.('[data-a]') as HTMLElement | null, key = b?.dataset.a || '';
    if (!b || !NewLands.LD_TAP.test(key)) return false;
    return performance.now() - this.ldTapT < 900;
  }
  /** «Земля» веера: у кого открыт магазин — вкладки «Мои владения» и «🏰 Купить землю» (витрина владений shop-land-ui.ts: голда 1.0 / TON / CROWN, замок). */
  private tab_ownX(): string {
    if (!this.landShopOn()) { if (this.ownSub) { this.ownSub = ''; landLeave(); } return this.tab_own(); }
    const sub = `<div class="nl-chips"><button type="button" class="nl-chip${this.ownSub !== 'buy' ? ' on' : ''}" data-a="ownsub" data-v="">👑 ${esc(t('sg.mr_own_my'))}</button>` +
      `<button type="button" class="nl-chip${this.ownSub === 'buy' ? ' on' : ''}" data-a="ownsub" data-v="buy">🏰 ${esc(t('sg.mr_fan_land'))}</button></div>`;
    if (this.ownSub !== 'buy') return sub + (this.isOwner() ? this.tab_own() : `<div class="nl-empty">${esc(t('sg.mr_own_none'))}</div>`);
    sgUiCss(); landEnter(this.ldHost());
    const cf = this.ldConf ? `<div class="sg-conf" data-a="ldno"><div class="sg-cbox"><div class="sg-ctxt">${this.ldConf.txt}</div><div class="sg-cbtns"><button class="sg-b1" data-a="ldyes">${esc(this.ldConf.ok)}</button><button class="sg-b2" data-a="ldno">${esc(t('sg.ui_cancel'))}</button></div></div></div>` : '';
    return sub + `<div class="sg-full nl-ld"><div class="sg-main sg-m-land">${landHtml()}</div>${cf}</div>`;
  }
  private applyOwn(): void {
    const on = this.isOwner();
    this.d.root.querySelectorAll<HTMLElement>('.nl-fan-b[data-t="own"],.nl-tabs button[data-t="own"]').forEach((b) => { b.style.display = on || this.landShopOn() ? '' : 'none'; });   // MERCH2 10.11: и у кого открыт магазин (покупка земли)
  }
  private tabLocked(k: string): boolean { if (k === 'own' && !this.isOwner() && !this.landShopOn()) return true; return !!this.gate?.on && GATE_KEYS.includes('nl:' + k) && !this.gateOpen?.has('nl:' + k); }
  /** Раскрыть или свернуть веер разделов вокруг кнопки-короны. */
  toggleFan(anchor: HTMLElement): void {
    if (this.isFanOpen()) { this.closeFan(); return; }
    this.close();
    anchor.classList.remove('kg-newb');
    // Дрон 19.10: размер интерфейса — считаем в px слоя веера (экран / zoom): кнопки крупнее, дуги шире, на экран входит меньше
    const z = effZoom(this.fan);
    const r = anchor.getBoundingClientRect(), ax = (r.left + r.width / 2) / z, ay = (r.top + r.height / 2) / z;
    const W = window.innerWidth / z, H = window.innerHeight / z;
    // Куда раскрывать: от ближних краёв экрана внутрь. В углу — четверть круга, у края — полукруг.
    const nx = ax < FAN_EDGE ? 1 : ax > W - FAN_EDGE ? -1 : 0, ny = ay < FAN_EDGE ? 1 : ay > H - FAN_EDGE ? -1 : 0;
    const mid = nx || ny ? Math.atan2(ny, nx) : Math.PI / 2;
    const spread = nx && ny ? Math.PI / 2 : nx || ny ? Math.PI * 0.9 : Math.PI * 2;
    // Ряды заполняются по очереди: в ряд входит столько кнопок, сколько помещается на дуге без наложения.
    const full = spread > Math.PI * 1.9;
    const btns = Array.from(this.fan.querySelectorAll<HTMLButtonElement>('button')).filter((x) => !x.classList.contains('in-dock') && !x.classList.contains('kg-lock') && x.style.display !== 'none');
    // Олег 12.10: в веере теперь и кнопки мира (их больше 20) — место на дуге занимаем, только если оно целиком на экране,
    // дальние ряды в углу дают короткие дуги вдоль длинной стороны экрана.
    const lowH = H < 520, fGap = lowH ? 82 : FAN_GAP, fStep = lowH ? 86 : FAN_STEP;   // FAN-SPREAD 01.12 (Дрон): в горизонте подписи не наезжают на соседей
    let placed = 0;
    for (let row = 0; placed < btns.length && row < 14; row++) {
      const rad = FAN_R0 + row * fStep;
      const n = Math.max(1, Math.floor((rad * spread) / fGap));
      for (let k = 0; k < n && placed < btns.length; k++) {
        const a = mid + (full ? (k / n) * spread : ((k + 0.5) / n - 0.5) * spread);
        const x = ax + Math.cos(a) * rad, y = ay + Math.sin(a) * rad;
        if (x < 34 || x > W - 34 || y < 34 || y > H - 44) continue;
        const b = btns[placed]!;
        b.style.left = `${x}px`; b.style.top = `${y}px`;
        b.style.setProperty('--dx', `${ax - x}px`); b.style.setProperty('--dy', `${ay - y}px`);
        b.style.setProperty('--i', String(placed));
        placed++;
      }
    }
    for (; placed < btns.length; placed++) { const b = btns[placed]!; b.style.left = `${34 + (placed % 10) * 62}px`; b.style.top = '40px'; }
    this.fan.classList.add('open'); this.d.root.classList.add('kg-fan-on');   // Олег 13.10 (22): вынесенные кнопки видны только при раскрытом веере
  }

  isOpen(): boolean { return this.el.classList.contains('open'); }
  /** Дрон 13.10: геймпад листает вкладки панели (левый стик влево/вправо) и прокручивает раздел (вверх/вниз). */
  padTab(dir: number): void {
    let i = Math.max(0, TABS.findIndex((x) => x[0] === this.tab)), k = this.tab;
    for (let n = 0; n < TABS.length; n++) { i = (i + dir + TABS.length) % TABS.length; k = TABS[i]![0]; if (!this.tabLocked(k) && !JOURNAL_TABS.has(k)) break; }
    this.show(k);
    this.el.querySelector(`.nl-tabs button[data-t="${k}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  padScroll(dy: number): void { this.body.scrollTop += dy; }
  open(tab?: string): void {
    if (tab && this.toJournal(tab)) return;
    this.closeFan();
    if (this.closeT) { clearTimeout(this.closeT); this.closeT = 0; }   // открыли заново, пока панель ещё уезжала
    this.el.classList.remove('closing');
    this.el.classList.add('open');
    if (tab) this.tab = NL_OFF.has(tab) ? 'people' : tab;
    this.openedAt = performance.now();   // Олег 21.10 (ночь): клик того же нажатия по слоту «Хозяйства» не считаем выбором
    void this.load(true);
    if (!this.timer) this.timer = window.setInterval(() => { if (this.isOpen() && !document.hidden) void this.load(false); }, 4000);
    this.render();
  }
  /** Тап по плашке участка в мире — сразу вкладка «Земля» с этим участком. */
  openParcel(): void { this.here = null; this.open('land'); void this.loadHere(); }
  close(): void {
    landLeave();   // MERCH2 10.11: опрос витрины владений — только пока «Земля» открыта
    if (this.timer) { clearInterval(this.timer); this.timer = 0; }
    if (!this.isOpen() || this.el.classList.contains('closing')) return;
    // Мягкое закрытие: панель уезжает вниз, затем скрывается (Олег 07.10: «чтобы всё всплывало мягко и плавно»).
    this.el.classList.add('closing');
    this.closeT = window.setTimeout(() => { this.closeT = 0; this.el.classList.remove('open', 'closing'); }, 190);
  }
  destroy(): void { this.close(); this.closeFan(); if (this.pingTimer) clearInterval(this.pingTimer); if (this.frTimer) clearInterval(this.frTimer); window.removeEventListener('resize', this.onResize); this.el.remove(); this.fan.remove(); this.dock.remove(); }

  // ───────── сеть ─────────
  private async post(path: string, body: Record<string, unknown> = {}): Promise<any> {
    const r = await fetch(`${this.d.mpBase()}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ initData: initData(), ...body }) });
    const j = await r.json();
    if (j?.me?.goods) setGoodsCache(j.me.goods);
    if (j?.me?.arms) setSgCache(j.me);   // SG-CORE 09.11: грейды с сервера   // Олег 15.10: купленные хозтовары — для Оружейной и мира
    return j;
  }
  /** Дрон 07.10: лорд стоит в треугольнике у постройки — сервер списывает очередную долю цены улучшения. */
  async feedUpgrade(id: string): Promise<any> {
    try {
      const r = await this.post('/nl/act', { op: 'upfeed', id });
      if (r && r.me) { this.me = r.me; this.applyGate(); if (this.isOpen()) this.render(false); }
      return r;
    } catch { return null; }
  }
  /** Claude 16.10 (паром): оплата рейса парома (op ferry_pay: CROWN списывает сервер, золото — только журнал). null — нет связи. */
  async ferryPay(body: Record<string, unknown>): Promise<any> {
    try {
      const r = await this.post('/nl/act', body);
      if (r && r.me) { this.me = r.me; if (this.isOpen()) this.render(false); }
      return r;
    } catch { return null; }
  }
  /** CROWN игрока по последнему ответу сервера (null — ещё не загружен). */
  crownNow(): number | null { return this.me ? this.me.crown : null; }
  private async load(full: boolean): Promise<void> {
    try {
      const wantWorld = full || Date.now() - this.lastWorld > 15000;
      // Поместье (Ратуша в мире) сообщаем серверу: его участок — «дом» поселенца, а Ратуша и добыча учитываются в экономике.
      const est = this.d.estate ? this.d.estate() : undefined;
      const r = await this.post('/nl/me', { cat: this.cat ? 0 : 1, world: wantWorld ? 1 : 0, ...(est !== undefined ? { est } : {}) });
      if (!r.ok) { this.fail(r.error); return; }
      this.me = r.me; if (r.cat) this.cat = r.cat; if (r.world) { this.world = r.world; this.lastWorld = Date.now(); this.applyDomNames(); }
      if (this.me!.needCoast && !this.coastSent) {   // сервер ещё не знает берег — присылаем список один раз
        const ids = this.d.coastParcels();
        if (ids.length >= 5) { this.coastSent = true; void this.post('/nl/act', { op: 'coast_report', ids }).catch(() => { this.coastSent = false; }); }
      }
      if (this.tab === 'land' && !this.here) await this.loadHere();
      if (this.tab === 'friends') await this.frFetch();
      this.render(full);   // фоновое обновление не сбивает ввод числа
    } catch { this.fail('net'); }
  }
  private async loadHere(): Promise<void> {
    const c = this.d.currentParcel();
    if (!c) { this.here = { none: true }; this.render(); return; }
    try { const r = await this.post('/nl/parcel', { pid: c.id }); this.here = r.ok ? { ...r.parcel, ocean: c.ocean } : { none: true }; } catch { this.here = { none: true }; }
    this.render();
  }
  private async act(op: string, extra: Record<string, unknown> = {}, okMsg?: string): Promise<any> {
    if (this.busy) return null;
    this.busy = true;
    try {
      const r = await this.post('/nl/act', { op, ...extra });
      if (r.me) this.me = r.me;
      if (r.ok) { if (okMsg) this.d.toast(okMsg, true); }
      else this.fail(r.error, r);
      if ((op === 'domain_buy' || op === 'domain_rename') && r.ok) { this.lastWorld = 0; void this.load(true); }
      if ((op === 'land_buy' || op === 'domain_buy') && r.ok) { this.here = null; void this.loadHere(); void this.syncLand(); }
      this.render();
      return r;
    } catch { this.fail('net'); return null; } finally { this.busy = false; }
  }
  private fail(code: string, r?: any): void {
    let m = tx(ERR[code] || code);
    if (code === 'land_shop') m = t('sg.land_err_land_shop');   // LAND-SHOP 09.11: владения — во вкладке «Земля» Оружейной
    if (r?.need && code === 'no_crown') m += ' ' + tx('Нужно {n} CROWN.', { n: fmtCe(r.need * 100) });   // CE-PEG
    if (r?.need && code === 'no_crownA') m += ' ' + tx('Нужно {n} G.', { n: fmt(r.need) });
    if (r?.res && code === 'no_res') m = tx('Не хватает: {r}.', { r: rn(r.res) });
    if (r?.need && code === 'req') m = tx('Сначала постройте: {b}.', { b: tx(this.cat?.builds[r.need]?.name || r.need) });
    if (r?.need && code === 'tier') m = tx('Нужна земля: {t}.', { t: tx(this.cat?.tiers[r.need]?.name || r.need) });
    if (r?.max != null && (code === 'housing' || code === 'parcel_workers' || code === 'unit_cap')) m += ' ' + tx('Предел: {n}.', { n: r.max });
    if (r?.need != null && code === 'yard_level') m = tx('Нужна судоверфь {n} уровня.', { n: r.need });
    if (r?.need != null && code === 'too_far') m += ' ' + tx('Нужна дальность {n}.', { n: r.need });
    if (r?.max != null && code === 'no_seats') m += ' ' + tx('Мест: {n}.', { n: r.max });
    if (r?.max != null && code === 'no_cargo') m += ' ' + tx('Трюм: {n}.', { n: fmt(r.max) });
    if (r?.max != null && code === 'slots') m += ' ' + tx('Сейчас очередей: {n}.', { n: r.max });
    if (r?.need != null && code === 'need_townhall') m = tx('Нужна ратуша {n} уровня.', { n: r.need });
    if (r?.need != null && code === 'need_crown_hold') m = tx('Для этого уровня нужно держать {n} CROWN.', { n: fmt(r.need) });
    if (r?.need && code === 'region') m = tx('На этой земле ставят другое производство: {b}.', { b: tx(this.cat?.builds[r.need]?.name || r.need) });
    if (r?.wait) m += ' ' + tx('Через {t}.', { t: left(r.wait) });
    this.d.toast(m);
  }
  /** После покупки земли — обновить владельцев в 3D (границы/пилюля). */
  private async syncLand(): Promise<void> {
    try {
      const r = await this.post('/nl/parcels');
      if (!r.ok) return;
      const land: Record<string, { o: string; n: string }> = {};
      const names: Record<string, string> = {}; for (const l of this.world?.lords || []) names[l.id] = l.name;
      r.parcels.forEach((x: any, i: number) => { if (x[1]) land[String(i)] = { o: String(x[1]), n: names[x[1]] || (String(x[1]) === this.me?.id ? this.me!.name : tx('Лорд')) }; });
      this.d.onLand(land);
    } catch { /* */ }
  }

  // ───────── отрисовка ─────────
  /** Олег 18.10: «Задания» и «Кланы» открывают журнал заданий (environment/quests.ts), а не раздел панели. */
  private toJournal(k: string): boolean {
    if (!JOURNAL_TABS.has(k)) return false;
    this.closeFan(); this.close();
    if (!questsOn()) { this.d.toast(tx('Задания ещё загружаются, попробуйте чуть позже.')); return true; }
    questsToggle(true, undefined, k === 'clans');
    return true;
  }
  private show(t: string): void {
    if (this.toJournal(t)) return;
    if (NL_OFF.has(t)) t = 'people';
    this.tab = t; this.raidTarget = null; this.seaTarget = null;
    this.body.classList.remove('nl-swap'); void this.body.offsetWidth; this.body.classList.add('nl-swap');   // плавная смена раздела
    if (t === 'land') { this.here = null; void this.loadHere(); }
    this.render();
    void this.load(false).then(() => this.render());   // свежие данные сразу при смене вкладки, не ждём 4 с
  }
  private render(force = true): void {
    if (!this.isOpen()) return;
    if (force && document.activeElement instanceof HTMLInputElement && this.body.contains(document.activeElement)) document.activeElement.blur();
    this.el.querySelectorAll<HTMLButtonElement>('.nl-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === this.tab));
    const bal = this.el.querySelector('#nl-bal') as HTMLElement;
    if (this.me) bal.innerHTML = `🪙 ${fmt(this.me.crownA)} <i>·</i> 👑 ${fmtCe(this.me.crown * 100)}`;   // CE-PEG: CROWN мира в якорных единицах -> реальные
    if (!this.me || !this.cat) { this.body.innerHTML = `<div class="nl-empty">${tx('Загрузка…')}</div>`; return; }
    this.applyGate(); this.applyOwn();
    if (!this.me.parcels.some((p) => p.id === this.sel)) this.sel = this.me.parcels[0]?.id ?? -1;   // новый/потерянный участок
    const keep = this.body.scrollTop;
    const focus = document.activeElement instanceof HTMLInputElement && this.body.contains(document.activeElement) ? (document.activeElement as HTMLInputElement) : null;
    if (focus) return;   // игрок вводит число — не перерисовываем под пальцем
    if (!force && (this.raidTarget || this.seaTarget)) return;   // открыта форма отправки — фоновое обновление не сбрасывает введённое
    const TAB_FN: Record<string, () => string> = {
      home: () => this.tab_home(), land: () => this.tab_land(), own: () => this.tab_ownX(), build: () => this.tab_build(), people: () => this.tab_people(), market: () => this.tab_market(),
      army: () => this.tab_army(), fleet: () => this.tab_fleet(), era: () => this.tab_era(), souls: () => this.tab_souls(), log: () => this.tab_log(),
      perks: () => this.tab_perks(), friends: () => this.tab_friends(),
    };
    // Дрон 04.11: «окно рабы прыгает» — вкладка «Люди» каждые 4 с пересоздавалась целиком (сбивала прокрутку и касание).
    // Теперь фоновое обновление ждёт, пока палец на панели, а «Люди» правятся на месте: меняются только изменившиеся строки.
    if (!force && performance.now() - this.touchAt < 1500) return;
    const html = (TAB_FN[this.tab] ?? TAB_FN.home!)();
    // Дрон 05.11 (2): «в Людях опять всё прыгает» — строки выше видимой меняют высоту (статус, «переработка заполнена», кнопки),
    // и всё ниже съезжало. Запоминаем первую видимую строку и после обновления ставим её на то же место экрана.
    // Дрон 05.11 (8): «вкладка Рынок прыгает» — под котировками теперь торговцы (длинно, картинки, поля); правим на месте, как «Люди».
    const same = (this.tab === 'people' || this.tab === 'market') && this.drawnTab === this.tab, top = this.body.getBoundingClientRect().top;
    // Дрон 13.11: «окно рынка до сих пор прыгает». Причины: (1) фоновое обновление раз в 4 с меняло строение вкладки (лоты, кнопки «Забрать»,
    // склад, котировки), (2) patchKids правит узлы по порядку — при вставке строки выше «якорь» оставался тем же узлом, но с чужим содержимым.
    // Теперь в фоне «Рынок» меняет только текст (цифры); новое строение — по нажатию, смене вкладки или когда список прокручен в самый верх.
    // Якорь прокрутки ищется по data-k (стабильный ключ блока), а не по номеру строки.
    if (same && !force && this.tab === 'market') {
      const shape = (h: string): string => h.replace(/>[^<]*</g, '><').replace(/ value="[^"]*"/g, '');
      if (this.body.scrollTop > 4 && shape(html) !== this.mktShape) return;
    }
    const ak = same ? Array.from(this.body.querySelectorAll<HTMLElement>('[data-k]')).find((e) => e.getBoundingClientRect().top >= top - 2) : undefined;
    const akKey = ak?.dataset.k || '', akY = ak ? ak.getBoundingClientRect().top : 0;
    const anc = same ? Array.from(this.body.querySelectorAll<HTMLElement>('.nl-li,h4,.nl-chips,.nl-row')).find((e) => e.getBoundingClientRect().bottom > top + 4) : undefined;
    const ancY = anc ? anc.getBoundingClientRect().top : 0;
    const ancI = anc ? Array.from(this.body.querySelectorAll<HTMLElement>('.nl-li,h4,.nl-chips,.nl-row')).indexOf(anc) : -1;   // Дрон 07.11: строка заменилась целиком — берём ту же по счёту
    // Дрон 05.11 (3): «всё так же прыгает» — фоновое обновление «Людей» больше не трогает разметку: меняется только текст
    // статуса работника и «Работать ещё» (у них постоянная высота). Всё остальное обновляется по нажатию и при смене вкладки.
    if (same && !force && this.tab === 'people') {
      const t = document.createElement('template'); t.innerHTML = html;
      const nw = t.content.querySelectorAll('.nl-wst,.nl-wst2'), od = this.body.querySelectorAll('.nl-wst,.nl-wst2');
      if (nw.length === od.length) od.forEach((e, i) => { if (e.innerHTML !== nw[i]!.innerHTML) e.innerHTML = nw[i]!.innerHTML; });
      return;
    }
    if (same) patchKids(this.body, html); else this.body.innerHTML = html;
    if (this.tab === 'market') this.mktShape = html.replace(/>[^<]*</g, '><').replace(/ value="[^"]*"/g, '');
    this.drawnTab = this.tab;
    if (this.tab === 'market') this.d.boardDraw?.();   // Олег 20.10: графики котировок мелом
    const anc2 = anc?.isConnected ? anc : ancI >= 0 ? this.body.querySelectorAll<HTMLElement>('.nl-li,h4,.nl-chips,.nl-row')[ancI] : undefined;
    const ak2 = akKey ? this.body.querySelector<HTMLElement>(`[data-k="${CSS.escape(akKey)}"]`) : null;
    const st = keep + (ak2 ? ak2.getBoundingClientRect().top - akY : anc2 ? anc2.getBoundingClientRect().top - ancY : 0);
    if (Math.abs(this.body.scrollTop - st) >= 1) this.body.scrollTop = st;   // Дрон 09.11: лишняя установка прокрутки на iPhone дёргает список
  }
  private resRow(cost: Res, have?: Res): string {
    // Олег 14.10: тап по ресурсу в цене — памятка «что это и где взять» (res-help.ts)
    return Object.entries(cost).map(([r, v]) => `<span class="nl-c${have && (have[r] || 0) < v ? ' bad' : ''}" data-res="nl:${r}">${ri(r)} ${fmt(v)}</span>`).join(' ');
  }
  private parcelPicker(): string {
    const me = this.me!;
    if (!me.parcels.length) return `<div class="nl-empty">${tx('У вас пока нет земли. Откройте «🗺️ Земля» и займите участок.')}</div>`;
    return `<div class="nl-chips">${me.parcels.map((p) => `<button type="button" class="nl-chip${p.id === this.sel ? ' on' : ''}" data-a="sel" data-v="${p.id}">${p.domain ? esc(tx(p.domain.name)) + ' · ' : ''}${tx('двор {n}', { n: me.parcels.filter((x) => x.id <= p.id && (x.domain?.id ?? -1) === (p.domain?.id ?? -1)).length })}${p.tenant ? ' (' + tx('поселенец') + ')' : ''}${p.coast ? ' 🌊' : ''}${p.oil ? ' 🛢️' : ''}</button>`).join('')}</div>`;
  }

  // Раздел «Удобства» (Олег 07.10): за что тратится CROWN. Половина каждого платежа сгорает; тестерам бесплатно.
  private tab_perks(): string {
    const me = this.me!, cat = this.cat!, t = Date.now();
    const pk = me.perks || ({} as NonNullable<Me['perks']>), defs: Record<string, any> = cat.perks || {};
    const price = (c: number): string => (me.tester ? tx('бесплатно') : `${fmtCe(c * 100)} CROWN <small style="opacity:.7">${ceGramTxt(c * 100)}</small>`);   // CE-PEG
    const until = (ts: number): string => (ts > t ? `<small class="nl-ok">${tx('действует ещё {t}', { t: left(ts - t) })}</small>` : '');
    const card = (k: string, state: string, btns: string): string => {
      const d = defs[k]; if (!d) return '';
      return `<div class="nl-li"><span><b>${esc(tx(d.name))}</b> <small>${esc(tx(d.hint || ''))}</small></span>${state}<div class="nl-row">${btns}</div></div>`;
    };
    const once = (k: string): string => {
      const d = defs[k]; if (!d) return '';
      const have = !!(pk as any)[k], lock = d.need && !(pk as any)[d.need];
      return card(k, have ? `<small class="nl-ok">✓ ${tx('куплено навсегда')}</small>` : '',
        have ? '' : lock ? `<small class="nl-lock">🔒 ${tx('сначала «{n}»', { n: esc(tx(defs[d.need]?.name || d.need)) })}</small>` : `<button type="button" class="nl-btn sm ok" data-a="perk" data-v="${k}">${tx('Купить')} · ${price(d.crown)}</button>`);
    };
    const sup = cat.sup || { off: 0.5, on: 1.5 };
    // Дрон 10.10 (стейдж): разработчикам — число HydraNFT для проверки всех свечений оружия (инструмент, только по-русски).
    const hy = hydraDevInfo();
    const hyBtn = (v: string, txt: string, on = false): string => `<button type="button" class="nl-btn sm${on ? ' ok' : ''}" data-a="hydra" data-v="${v}">${txt}</button>`;
    const dev = !hy ? '' : `<div class="nl-box"><h4>🐉 Свечение оружия (разработчикам)</h4>
        <p>HydraNFT: <b>${hy.n} / ${hy.max}</b> · ${hy.tier ? `свечение ${hy.tier} из 10 «${esc(hy.fx)}»` : 'без свечения'}${hy.test ? ' · <small class="nl-lock">тестовое число</small>' : ''}</p>
        <div class="nl-row">${hyBtn('d-10', '−10')}${hyBtn('d-1', '−1')}${hyBtn('d1', '+1', true)}${hyBtn('d10', '+10', true)}${hy.test ? hyBtn('reset', 'Вернуть своё') : ''}</div>
        <div class="nl-row" style="flex-wrap:wrap">${hyBtn('0', '0', hy.n === 0)}${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => hyBtn(String(i * 10), String(i * 10), hy.tier === i)).join('')}</div>
        <p class="nl-dim">Каждые 10 NFT — следующее свечение. Видно на оружии в Открытом мире и в оружейной. Число влияет и на бонусы NFT (+1% за штуку).</p></div>`;
    return `<div class="nl-note">${me.supervised ? '👁️ ' + tx('Жители под присмотром: работают в полную силу.') : '😴 ' + tx('Вас нет рядом и управляющего нет: жители работают втрое медленнее.')}
        ${me.tester ? ' ' + tx('Вы тестер: всё в этом разделе бесплатно.') : ' ' + tx('Половина каждого платежа сгорает.')}</div>
      <div class="nl-box"><h4>⏱️ ${tx('Время')}</h4><div class="nl-list">
        ${card('steward', until(pk.stewardUntil || 0) || `<small class="nl-dim">${tx('Без лорда выработка ×{a}, с лордом или управляющим ×{b}.', { a: sup.off, b: sup.on })}</small>`,
          `<button type="button" class="nl-btn sm ok" data-a="perk" data-v="steward:day">${tx('Сутки')} · ${price(defs.steward?.day || 0)}</button><button type="button" class="nl-btn sm ok" data-a="perk" data-v="steward:month">${tx('30 дней')} · ${price(defs.steward?.month || 0)}</button>`)}
        ${once('slot3')}${once('slot4')}
      </div><p class="nl-dim">${tx('Очереди стройки: занято {a} из {b}. Ускорить конкретную стройку можно в разделе «Стройка».', { a: me.slotsBusy ?? 0, b: me.slots ?? 2 })}</p></div>
      <div class="nl-box"><h4>⚖️ ${tx('Торговля')}</h4><div class="nl-list">
        ${once('charter')}
        ${card('guild', until(pk.guildUntil || 0), `<button type="button" class="nl-btn sm ok" data-a="perk" data-v="guild:month">${tx('30 дней')} · ${price(defs.guild?.month || 0)}</button>`)}
      </div></div>${dev}`;
  }

  private tab_home(): string {
    const me = this.me!, cat = this.cat!, t = Date.now();
    const packs = !me.pack && !me.zbt ? `<div class="nl-box hl"><h4>🎁 ${tx('Стартовый пакет гражданина Crownville')}</h4><p>${tx('Выберите один раз (на стейдже — любой, на проде — по PvP-лиге Crownville).')}</p>
      <div class="nl-grid3">${Object.entries(cat.packs).map(([k, p]: [string, any]) => `<button type="button" class="nl-btn" data-a="pack" data-v="${k}"><b>${esc(tx(p.name))}</b><small>${esc(tx(cat.tiers[p.tier].name))} ${tx('бесплатно')} · ${p.builds.map((b: string) => bIco(b)).join('')} ${Object.entries(p.units).map(([u, n]) => `${uIco(u)}×${n}`).join(' ')}</small></button>`).join('')}</div></div>` : '';
    const voucher = me.voucher ? `<div class="nl-box hl">🎟️ ${tx('Пакет ждёт: займите свободный участок типа <b>{t}</b> во вкладке «Земля» — бесплатно.', { t: esc(tx(cat.tiers[me.voucher.tier].name)) })}</div>` : '';
    const shield = me.shieldUntil ? `🛡️ ${tx('Купол ещё {t}', { t: left(me.shieldUntil - t) })}` : me.newbieUntil ? `🐣 ${tx('Защита новичка {t}', { t: left(me.newbieUntil - t) })}` : '';
    const stock = cat.res.filter((r) => me.res[r] || me.rates[r]).map((r) => {
      const rate = me.rates[r] || 0;
      return `<div class="nl-res"><span data-res="nl:${r}">${ri(r)} ${rn(r)}</span><b>${fmt(me.res[r] || 0)}</b><em class="${rate > 0 ? 'up' : rate < 0 ? 'dn' : ''}">${rate ? (rate > 0 ? '+' : '') + fmt(rate) + tx('/ч') : ''}</em></div>`;
    }).join('') || `<div class="nl-empty">${tx('Склад пуст. Поставьте работников.')}</div>`;
    const w = this.world;
    return `${packs}${voucher}
      <div class="nl-stats">
        <div><small>${tx('Состояние')}</small><b>${fmt(me.worth)} G</b></div>
        <div><small>${tx('Эпоха')}</small><b>${me.era}. ${me.era === 1 ? tx('Средневековье') : esc(tx(cat.eras[me.era]?.name || ''))}</b></div>
        <div><small>${tx('Работники / жильё')}</small><b>${me.workers} / ${me.housing}</b></div>
        <div><small>${tx('Армия')} ⚔ / 🛡</small><b>${fmt(me.atk)} / ${fmt(me.def)}</b></div>
        <div><small>${tx('Gold в час')}</small><b class="${me.crownAPerH < 0 ? 'dn' : ''}">${me.crownAPerH ? ((window as unknown as { __kw?: { ceOn?: boolean } }).__kw?.ceOn ? fmtCe(me.crownAPerH) : fmt(me.crownAPerH)) : '0'}</b></div>
        <div><small>${tx('Земли')}</small><b>${me.parcels.length}</b></div>
      </div>
      ${shield ? `<div class="nl-note">${shield}</div>` : ''}
      ${me.supervised != null ? `<div class="nl-note">${me.supervised ? '👁️ ' + tx('Жители под присмотром лорда: выработка полная.') : '😴 ' + tx('Без присмотра жители работают втрое медленнее. Управляющий — в разделе «Удобства».')}</div>` : ''}
      <div class="nl-box"><h4>📦 ${tx('Склад королевства')}</h4><div class="nl-reslist">${stock}</div></div>
      ${me.zbt ? '' : `<div class="nl-box"><h4>🧪 ${tx('Тест')}</h4><button type="button" class="nl-btn" data-a="faucet" ${me.faucetIn > 0 ? 'disabled' : ''}>${me.faucetIn > 0 ? tx('Пополнение через {t}', { t: left(me.faucetIn) }) : tx('+{g} G, +600 CROWN, +2000 ресурсов', { g: fmt(3_000_000) })}</button></div>`}
      ${w ? `<div class="nl-box"><h4>🌍 ${tx('Мир')}</h4><p>${tx('Сезон {n}, день {d} из {dd} · казна {tr} G · сгорело {bg} G и {bc} CROWN · нефтяных жил {oil}/100', { n: w.season.n, d: w.season.day, dd: w.season.days, tr: fmt(w.treasury.crownA), bg: fmt(w.treasury.burnedGold), bc: fmt(w.treasury.burnedCrown), oil: w.oilVeins })}</p>
        <div class="nl-list">${w.lords.slice(0, 10).map((l: any, i: number) => `<div class="nl-li"><span>${i + 1}. ${esc(l.name)}${l.id === me.id ? ' (' + tx('вы') + ')' : ''}</span><small>${tx('{w} G · эпоха {e} · земель {p}', { w: fmt(l.worth), e: l.era, p: l.parcels })}</small></div>`).join('')}</div></div>` : ''}`;
  }

  // Дрон 02.11: «Земля» для владельцев — пока налог с поселенцев (1–70%), потом сюда добавятся новые возможности.
  private tab_own(): string {
    const me = this.me!, doms = me.domains || [];
    if (!doms.length) return `<div class="nl-empty">${tx('Окно для владельцев земли. У вас пока нет своего владения.')}</div>` + this.taxDueBox(me);
    const st = (d: Dom, k: number, lbl: string): string => { const n = Math.max(1, Math.min(70, d.tax + k)); return `<button type="button" data-a="dtax" data-v="${d.id}" data-n="${n}"${n === d.tax ? ' disabled' : ''}>${lbl}</button>`; };
    return doms.map((d) => `<div class="nl-box"><h4>👑 «${esc(tx(d.name))}»${d.regionName ? ' · ' + esc(tx(d.regionName)) : ''}</h4>
        <p class="nl-dim">${tx('гектаров: {n} · поселенцев: {s}', { n: d.n, s: d.settlers })}</p>
        <div class="nl-job"><span>📜 ${tx('Налог с поселенцев')}</span><div class="nl-step">${st(d, -5, '−5')}${st(d, -1, '−')}<b>${d.tax}%</b>${st(d, 1, '+')}${st(d, 5, '+5')}</div></div>
        <p class="nl-dim">${tx('Налог — доля готового ресурса, которую отдают поселенцы на вашей земле, от 1 до 70%. Высокий налог отпугивает поселенцев, низкий привлекает.')}</p>
        <div class="nl-form"><input id="nl-dnm-${d.id}" type="text" maxlength="24" value="${esc(d.name)}" placeholder="${tx('Новое название')}"><button type="button" class="nl-btn" data-a="dname" data-v="${d.id}">✏️ ${tx('Переименовать')} · ${d.renames ? fmt(10000) + ' G' : tx('бесплатно')}</button></div>
        <p class="nl-dim">${tx('Первое переименование бесплатно, каждое следующее — 10 000 Gold.')}</p></div>`).join('')
      + this.taxDueBox(me)
      + `<div class="nl-box"><p class="nl-dim">${this.incomeLine(me, 'sg.li_tax')}</p>${this.taxGotLine(me)}</div>`;   // LANDINC 11.11: ресурсы ≈ CROWN вместо «на N G»
  }
  // TAXCLAIM 20.11 (Дрон: «налог лорда пусть копится в окне земель, лорд сам забирает себе на склад»)
  private taxClaimAt = 0;
  private taxDueBox(me: Me): string {
    const g = me.taxDue || {}, ic = NewLands.LT_IC;   // LAND-TAX 16.12: и сорта, шкуры, трофеи
    const parts = Object.keys(ic).filter((k) => (g[k] || 0) > 0).map((k) => ic[k] + ' ' + fmt(Math.floor(g[k]!)));
    const wait = Date.now() - this.taxClaimAt < 8000;
    return `<div class="nl-box"><h4>💰 ${tx('Налог к сбору')}</h4>
        <p>${parts.length ? parts.join(' · ') : tx('Пока ничего не накопилось')}</p>
        <button type="button" class="nl-btn" data-a="taxclaim"${parts.length && !wait ? '' : ' disabled'}>📦 ${wait ? tx('Переносим на склад…') : tx('Забрать на склад')}</button>
        <p class="nl-dim">${tx('Налог с переработки, добычи и охоты чужих лордов на вашей земле копится здесь, пока вы сами не заберёте его на склад. Золото с охоты сразу идёт на ваш склад.')}</p></div>`;
  }
  /** LANDINC 11.11 (Олег): «Получено налога: 🪵 N · 🌾 N · ⛏️ N ≈ X CROWN» — только показ. Оценка по опорной цене (REF_PRICE сервера, центы):
   *  rentGot «Новых Земель» уже в опорных центах, налог 3D-мира (taxGot) — ресурсом × REF_PRICE; в реальные CROWN — fmtCe (курс, как у всех цен). */
  private static readonly INC_REF: Record<string, number> = { wood: 250, food: 150, ore: 800 };
  private static readonly LT_IC: Record<string, string> = { wood: '🪵', ore: '⛏️', food: '🌾', oak: '🌳 дуб', yew: '🌲 тис', ebony: '🟫 бакаут', ore_steel: '⚙️ стальная руда', ore_silver: '🥈 серебряная руда', ore_gold: '🥇 золотая руда', log_oak: '🪵 дубовое бревно', log_yew: '🪵 тисовое бревно', log_ebony: '🪵 бакаутовое бревно', pelt0: '🧶 шкура', pelt1: '🧶 густая шкура', pelt2: '🧶 шкура матёрого', rug: '🏆 трофей' };   // LAND-TAX 16.12
  private incomeLine(me: Me, key: string): string {
    const g = me.taxGot || {}, ic: Record<string, string> = { wood: '🪵', food: '🌾', ore: '⛏️' };
    const parts = ['wood', 'food', 'ore'].filter((k) => (g[k] || 0) > 0).map((k) => ic[k] + ' ' + fmt(Math.floor(g[k]!)));
    const c = Math.max(0, Math.round(me.rentGot || 0)) + ['wood', 'food', 'ore'].reduce((a, k) => a + Math.max(0, Math.floor(g[k] || 0)) * NewLands.INC_REF[k]!, 0);
    return esc(t(key, { res: parts.length ? parts.join(' · ') : '—', c: fmtCe(c) }));
  }
  // Дрон 06.11: «сколько за всё время получено единиц переработки» — налог за переработку с поселенцев на своей земле
  private taxGotLine(me: Me): string {
    const g = me.taxGot || {};
    const n = ['wood', 'ore', 'food'].reduce((s, k) => s + Math.max(0, Math.floor(g[k] || 0)), 0);
    const parts = Object.keys(NewLands.LT_IC).filter((k) => (g[k] || 0) > 0).map((k) => NewLands.LT_IC[k] + ' ' + fmt(Math.floor(g[k]!)));   // LAND-TAX 16.12
    return `<p class="nl-dim">🏭 ${tx('Получено налога с земли за всё время: {n} ед.', { n: fmt(n) })}${parts.length ? ' (' + parts.join(' · ') + ')' : ''}${(g.gold || 0) > 0 ? ' · 🪙 ' + fmt(Math.floor(g.gold!)) + ' ' + tx('с охоты') : ''}</p>`;   // LAND-TAX 16.12: золото с охоты
  }

  private tab_land(): string {
    const me = this.me!, cat = this.cat!, h = this.here;
    let here = `<div class="nl-empty">${tx('Определяем участок под ногами…')}</div>`;
    if (h?.none) here = `<div class="nl-empty">${tx('Вы не на суше (или карта ещё грузится). Выйдите на материк, встаньте на участок и откройте эту вкладку.')}</div>`;
    else if (h?.ocean) here = `<div class="nl-empty">🌊 ${tx('Океан — не продаётся.')}</div>`;
    void cat;
    // Владения (Олег 07.10): земля продаётся целыми владениями за Gold; у кого земли нет, тот ставит Ратушу
    // на земле короля или лорда и платит оброк.
    const doms: Dom[] = this.world?.domains || [];
    const priceTxt = (d: Dom): string => (me.tester ? tx('бесплатно для тестера') : `${big(d.price)} G`);
    const domRow = (d: Dom): string => {
      const open = d.id === this.selDom, mine = d.owner === me.id;
      return `<div class="nl-dom${open ? ' open' : ''}${mine ? ' mine' : ''}"><button type="button" class="nl-dom-h" data-a="dsel" data-v="${d.id}">
          <span><b>${esc(tx(d.name))}</b>${d.coast ? ' 🌊' : ''}</span><small>${d.dep ? '👑 ' + tx('королевское') : d.owner ? `👑 ${esc(mine ? tx('ваше') : tx(d.ownerName || 'Лорд'))}` : big(d.price) + ' G'}</small></button>
        ${open ? `<div class="nl-dom-b"><p class="nl-dim">${d.dep ? tx('Месторождение в центре материка: здесь всё сырьё края. Не продаётся, добывать может каждый — придите сюда героем или отправьте носильщиков.') : `${tx('{t} · дворов: {n} · поселенцев: {s} · оброк {x}% · носильщики ×{h}', { t: esc(tx(d.tierName)), n: d.n, s: d.settlers, x: d.tax, h: d.haul || 1 })}${d.coast ? ' · ' + tx('выход к морю') : ''}`}</p>
          ${d.owner || d.dep || me.zbt ? '' : `<button type="button" class="nl-btn ok" data-a="dbuy" data-v="${d.id}">${tx('Купить владение')} · ${priceTxt(d)}</button>`}</div>` : ''}</div>`;
    };
    if (h && !h.none && !h.ocean) {
      const d: Dom | null = h.domain || null;
      const head = `<h4>📍 ${d ? '«' + esc(tx(d.name)) + '»' : tx('Вы здесь')}${h.contName ? ' · ' + esc(tx(h.contName)) : ''}${h.coast ? ' · 🌊 ' + tx('у воды') : ''}</h4>`;
      let bodyTxt: string;
      if (h.cont === 'kagun') bodyTxt = `<p>☠️ ${tx('Кагун. Земля здесь не продаётся: сюда приходят за добычей и заданиями.')}</p>`;
      else if (h.cont === 'isle') bodyTxt = `<p>🏝 ${tx('Остров Нубов. Ничья земля: не продаётся и не относится ни к одному материку.')}</p>`;
      else if (!d) bodyTxt = `<p class="nl-dim">${tx('Это место не входит ни в одно владение.')}</p>`;
      else if (d.dep) bodyTxt = `<p>👑 ${tx('Королевское месторождение: всё сырьё этого материка здесь. Не продаётся. Встаньте в светящееся кольцо — сырьё пойдёт в рюкзак.')}</p>`;
      else bodyTxt = `<p>${tx('{t} · дворов: {n} · носильщики ×{h}', { t: esc(tx(d.tierName)), n: d.n, h: d.haul || 1 })}</p>
        <p class="nl-dim">${d.owner ? `👑 ${tx('Лорд')}: ${esc(d.owner === me.id ? tx('вы') : tx(d.ownerName || 'Лорд'))} · ${tx('оброк с поселенцев {x}%', { x: d.tax })}` : tx('Земля короля · налог {x}% · цена владения {p} G', { x: d.tax, p: big(d.price) })}</p>
        ${d.owner || me.zbt ? '' : `<button type="button" class="nl-btn ok" data-a="dbuy" data-v="${d.id}">${tx('Купить владение')} · ${priceTxt(d)}</button>`}
        ${d.owner === me.id ? '' : `<p class="nl-dim">${tx('Без своей земли можно поселиться здесь: поставьте Ратушу свитком из сумки и стройте рядом с ней. С готового ресурса удерживается оброк.')}</p>`}`;
      here = `<div class="nl-box hl">${head}${bodyTxt}
        <p class="nl-dim">${(h.builds || []).map((b: string) => bIco(b)).join(' ')}</p>
        <button type="button" class="nl-btn sm" data-a="here">↻ ${tx('Обновить (я перешёл)')}</button></div>`;
    }
    const myDoms = me.domains || [];
    const mineBox = myDoms.length ? `<div class="nl-box"><h4>👑 ${tx('Мои владения')}</h4>${myDoms.map((d) => `<div class="nl-card2"><b>«${esc(tx(d.name))}» · ${esc(tx(d.regionName))}</b>
        <small>${tx('гектаров: {n} · поселенцев: {s}', { n: d.n, s: d.settlers })}</small>
        <div class="nl-job"><span>${tx('Оброк с поселенцев')}</span><div class="nl-step"><button type="button" data-a="dtax" data-v="${d.id}" data-n="${Math.max(1, d.tax - 5)}">−</button><b>${d.tax}%</b><button type="button" data-a="dtax" data-v="${d.id}" data-n="${Math.min(70, d.tax + 5)}">+</button></div></div></div>`).join('')}
        <p class="nl-dim">${this.incomeLine(me, 'sg.li_rent')}</p></div>` : '';   // LANDINC 11.11: ресурсы ≈ CROWN вместо «на N G»
    const REG_HEAD: Record<string, string> = { bor: '🌲 ' + tx('Лабия') + ' · ' + rn('wood').toLowerCase(), niva: '🌾 ' + tx('Солярия') + ' · ' + rn('food').toLowerCase(), kryazh: '⛏️ ' + tx('Понтолас') + ' · ' + rn('iron').toLowerCase() };
    const listBox = doms.length ? `<div class="nl-box"><h4>🗺️ ${tx('Владения трёх материков')}</h4>
        <p class="nl-dim">${tx('Владение покупают целиком. Чем ближе к сердцу края, тем оно дороже. Свободно: {a} из {b}.', { a: doms.filter((d) => !d.owner).length, b: doms.length })}</p>
        ${Object.keys(REG_HEAD).map((r) => `<h5 class="nl-reg">${REG_HEAD[r]}</h5>${doms.filter((d) => d.region === r).map(domRow).join('')}`).join('')}
        <h5 class="nl-reg">☠️ ${tx('Кагун')}</h5><p class="nl-dim">${tx('Четвёртый материк. Земли на продажу нет: поход за редкими ресурсами и к Сормагу.')}</p></div>` : `<div class="nl-empty">${tx('Загружаем владения…')}</div>`;
    return `${here}${mineBox}${listBox}
      ${me.parcels.some((p) => p.tenant) ? `<div class="nl-box"><h4>🏡 ${tx('Я поселенец')}</h4>${me.parcels.filter((p) => p.tenant).map((p) => `<p>${p.domain ? tx('Владение «{n}»', { n: esc(tx(p.domain.name)) }) : esc(tx(p.contName || ''))} · ${tx('оброк {x}%', { x: p.rent ? p.rent.pct : 0 })} ${p.rent && p.rent.to ? tx('лорду {n}', { n: esc(tx(p.rent.to)) }) : tx('королю')}</p>`).join('')}<p class="nl-dim">${tx('Отдано оброка на {g} G.', { g: fmt(me.rentPaid || 0) })}</p></div>` : ''}`;
  }

  // Олег 21.10: подраздел «Хозяйство» — маленькие слоты с предметами мира (наборы hz_ и dk_), 10 Gold, разработчикам бесплатно.
  private bSub = 'b';
  private openedAt = 0;
  private tab_hz(): string {
    const free = !!this.me!.tester;
    const slot = (k: string): string => { const nm = esc(dkLabel(k, t)); return `<button type="button" class="nl-hzs" data-a="hz" data-v="${k}" title="${nm}"><img src="${hzThumb(k)}" alt="" loading="lazy" draggable="false"><small>${nm}</small><b>${free ? tx('бесплатно') : HZ_PRICE + ' 🪙'}</b></button>`; };
    return `<div class="nl-box"><h4>${tx('Хозяйство')}</h4><p class="nl-dim">${tx('Как пользоваться: нажмите на предмет, он появится перед лордом полупрозрачным. Двигайте его пальцем по земле, поворачивайте кнопками ⟲ ⟳ и нажмите «Установить». Предмет увидят все игроки.')} ${free ? tx('Для разработчиков бесплатно.') : tx('Цена {n} Gold за предмет.', { n: HZ_PRICE })}</p>
      <div class="nl-hzg">${HZ_SLOTS.map((d) => slot(d.key)).join('')}</div></div>`;
  }
  private tab_build(): string {
    const me = this.me!, cat = this.cat!;
    const sub = `<div class="nl-chips"><button type="button" class="nl-chip${this.bSub !== 'hz' ? ' on' : ''}" data-a="bsub" data-v="b">🏗️ ${tx('Постройки')}</button><button type="button" class="nl-chip${this.bSub === 'hz' ? ' on' : ''}" data-a="bsub" data-v="hz">🧺 ${tx('Хозяйство')}</button></div>`;
    if (this.bSub === 'hz') return sub + this.tab_hz();
    const p = me.parcels.find((x) => x.id === this.sel);
    if (!p) return sub + this.parcelPicker();
    const doneKinds = new Set(p.builds.filter((b) => b.done).map((b) => b.kind));
    const rank: Record<string, number> = { hutor: 0, nadel: 1, county: 2 };
    const speedC = (b: Build): number => Math.max(1, Math.ceil((b.manh - b.prog) * cat.cfg.SPEED_TON_PER_MANH * cat.cfg.TON_CROWN));
    // Цену ускорения считает сервер (у улучшений она по уровню); тестерам бесплатно.
    const speedTxt = (b: Build): string => (me.tester ? tx('бесплатно') : `${fmt(me.speed?.[b.id] ?? speedC(b))} CROWN`);
    const builders = 1 + (p.workers.build || 0);
    const qb = (k: string): string => (bHelpTxt(k, cat) ? ` <button type="button" class="nl-q${this.bHelp.has(k) ? ' on' : ''}" data-a="bhelp" data-v="${k}">?</button>` : '');
    const hb = (k: string): string => (this.bHelp.has(k) && bHelpTxt(k, cat) ? `<small class="nl-help">${esc(bHelpTxt(k, cat))}</small>` : '');
    const cur = p.builds.map((b) => {
      const d = cat.builds[b.kind];
      // Олег 07.10: уровни у ратуши, дома и производств (у шахты были с 06.10). Что даёт уровень и сколько стоит
      // следующий, считает сервер (b.next): цена зависит от региона участка, потолок задаёт ратуша.
      if (b.done && b.kind !== 'shipyard' && b.lvl != null && b.lname != null) {
        // Олег 20.10: сколько сырья принимает и сколько даёт, и на сколько больше следующий уровень
        const pr = Object.values(cat.regions || {}).find((r) => r.prod === b.kind);
        const more = (n?: number, was?: number): string => (was != null && n ? ' · <b>' + tx('+{d} к нынешнему', { d: fmt(n - was) }) + '</b>' : '');
        const gives = (rate?: number, house?: number, was?: boolean): string => (rate ? (pr ? tx('принимает {a} {n}/ч → даёт {b} {n}/ч', { n: fmt(rate), a: ri(pr.raw), b: ri(pr.out) }) : tx('переработка {n} в час', { n: fmt(rate) })) + more(rate, was ? b.rate : undefined)
          : house ? tx('жителей {n}', { n: house }) + more(house, was ? b.house : undefined) : '');
        const thCap = (l: number): string => tx('дом до ур. {a}, лесопилка, мельница, шахта до ур. {b}', { a: Math.min(l, 5), b: Math.min(l + 1, 6) }) + (l === 3 ? ' · ' + tx('телеги ×2') : l === 5 ? ' · ' + tx('железная дорога ×4') : '');
        const head = `<div class="nl-li"><span>${bIco(b.kind, b.lvl)} ${esc(tx(d.name))}${qb(b.kind)} · ${tx('уровень')} ${b.lvl} «${esc(tx(b.lname))}»${b.virt ? ' <small>(' + tx('поместье') + ')</small>' : ''}</span><small>${gives(b.rate, b.house) || (b.kind === 'townhall' ? thCap(b.lvl) : tx('готово'))}</small>${hb(b.kind)}</div>`;
        if (b.up) return head + `<div class="nl-li"><span>${tx('Улучшение до ур. {n}', { n: b.lvl + 1 })} <small>${(b.up.prog / b.up.manh * 100).toFixed(0)}% · ${tx('идёт сутки, постройка пока не работает')}</small></span><div class="nl-prog"><i style="width:${(b.up.prog / b.up.manh * 100).toFixed(1)}%"></i></div>
          <div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ ${tx('Закончить сейчас')} · ${speedTxt(b)}</button></div></div>`;
        if (b.virt) return head + `<div class="nl-li"><small>🔨 ${tx('Улучшается кружком у постройки в мире.')}</small></div>`;   // Олег 23.10: уровень из мира, своего улучшения в панели нет
        const nx = b.next; if (!nx) return head;
        const lock = nx.lock === 'need_townhall' ? tx('нужна ратуша {n} уровня', { n: nx.need ?? '' }) : nx.lock === 'need_crown_hold' ? tx('нужно держать {n} CROWN', { n: fmt(nx.need || 0) }) : nx.lock ? tx('недоступно') : '';
        return head + `<div class="nl-li${lock ? ' off' : ''}"><span>⬆️ ${tx('Ур. {n}', { n: nx.lvl })} «${esc(tx(nx.name))}» <small>${gives(nx.rate, nx.house, true) || (b.kind === 'townhall' ? thCap(nx.lvl) : '')}</small></span><small>${this.resRow(nx.cost, me.res)}</small>
          ${lock ? `<small class="nl-lock">🔒 ${esc(lock)}</small>` : `<button type="button" class="nl-btn sm ok" data-a="yup" data-v="${b.id}">${tx('Улучшить')}</button>`}</div>`;
      }
      if (b.done) return `<div class="nl-li"><span>${bIco(b.kind, b.kind === 'shipyard' ? b.lvl || 1 : 0)} ${esc(tx(d.name))}${qb(b.kind)}${b.kind === 'shipyard' ? ` · ${tx('уровень')} ${b.lvl || 1} «${esc(tx(cat.shipyard[b.lvl || 1].name))}»` : ''}</span><small>${b.kind === 'shipyard' ? tx('улучшение и корабли — во вкладке «⚓ Флот»') : tx('готово')}</small>${hb(b.kind)}</div>`;
      const pct = b.prog / b.manh * 100, eta = (b.manh - b.prog) / builders * 3600_000;
      return `<div class="nl-li"><span>${bIco(b.kind)} ${esc(tx(d.name))} <small>${pct.toFixed(0)}% · ${tx('ещё ~{t} ({n} строит.)', { t: left(eta), n: builders })}</small></span>
        <div class="nl-prog"><i style="width:${pct.toFixed(1)}%"></i></div>
        <div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ ${speedTxt(b)}</button><button type="button" class="nl-btn sm" data-a="demolish" data-v="${b.id}">✖ ${tx('отмена (−50%)')}</button></div></div>`;
    }).join('');
    const myTier = p.tenant ? 'hutor' : p.tier;   // поселенец на чужой земле строит как на хуторе
    const avail = Object.entries(cat.builds).filter(([k, d]: [string, any]) => !OLD_HOUSE.has(k) && !(d.region && p.region && d.region !== p.region) && !(k === 'townhall' && p.th)).map(([k, d]: [string, any]) => {
      let lock = '';
      const cost: Res = p.costs?.[k] ?? d.cost;   // у построек с уровнями цена зависит от региона участка
      if (k !== 'townhall' && !p.th) lock = tx('сначала поставьте ратушу');
      else if (rank[myTier]! < rank[d.tier]!) lock = tx('нужна земля «{t}»', { t: tx(cat.tiers[d.tier].name) });
      else if (me.era < d.era) lock = tx('эпоха {n}', { n: d.era });
      else if ((d.req || []).some((r: string) => !doneKinds.has(r))) lock = tx('нужно: {list}', { list: d.req.filter((r: string) => !doneKinds.has(r)).map((r: string) => tx(cat.builds[r].name)).join(', ') });
      else if (d.oil && !p.oil) lock = tx('нужна нефтяная жила');
      else if (d.coast && !p.coast) lock = tx('только на участке у воды');
      else if (k !== 'townhall' && p.builds.filter((b) => b.kind === k).length >= (cat.bmax?.[k] || 1)) lock = tx('уже построено');   // лимит на участке, как build() на сервере
      return `<div class="nl-li${lock ? ' off' : ''}"><span>${bIco(k)} <b>${esc(tx(d.name))}</b>${qb(k)} <small>${d.manh} ${tx('чел.-ч')}${d.house ? ` · ${tx('жильё')} +${d.house}` : ''}${d.def ? ` · ${tx('оборона')} ×${d.def}` : ''}</small></span>${hb(k)}
        <small>${Object.keys(cost).length ? this.resRow(cost, me.res) : tx('бесплатно')}</small>${lock ? `<small class="nl-lock">🔒 ${esc(lock)}</small>` : `<button type="button" class="nl-btn sm ok" data-a="build" data-v="${k}">${tx('Строить')}</button>`}</div>`;
    }).join('');
    const reg = cat.regions?.[p.region || ''];
    const regNote = reg ? `<div class="nl-note">${p.tenant ? '🏠 ' + tx('Вы поселенец на этом участке: строите рядом со своей Ратушей.') + ' ' : ''}📍 ${tx('{reg}: жители носят {raw}, {prod} делает из него {out}. Остальное готовое привозят с других земель.', { reg: esc(tx(reg.name)), raw: `${ri(reg.raw)} ${rn(reg.raw).toLowerCase()}`, prod: esc(tx(cat.builds[reg.prod]?.name || '')).toLowerCase(), out: `${ri(reg.out)} ${rn(reg.out).toLowerCase()}` })}${(p.transport || 1) > 1 ? ' ' + tx('Перевозка ×{n}.', { n: p.transport ?? 1 }) : ''}</div>` : '';
    return `${sub}${this.parcelPicker()}${regNote}
      <div class="nl-box"><h4>${tx('На участке №{n} ({a}/{b})', { n: p.id + 1, a: p.builds.length, b: p.maxB ?? cat.tiers[p.tier].maxB })}</h4>${cur || `<div class="nl-empty">${tx('Пусто.')}</div>`}
      <p class="nl-dim">${tx('Стройку ведёт ваша семья (1 строитель) + работники на работе «Стройка» во вкладке «Люди». Ускорение — {a} TON-экв. ({b} CROWN) за человеко-час; половина CROWN сгорает.', { a: cat.cfg.SPEED_TON_PER_MANH, b: Math.round(cat.cfg.SPEED_TON_PER_MANH * cat.cfg.TON_CROWN) })}</p></div>
      <div class="nl-box"><h4>${tx('Построить')}</h4><div class="nl-list">${avail}</div></div>`;
  }

  // Дрон 08.10: «Люди» — вкладка на каждого работника и выбор его задачи; прежние работы участка и найм игроков убраны.
  private wsel = 0;
  private wfire = -1;   // Дрон 04.11: спросить «точно уволить?» у этого работника
  private pSub: 'w' | 'tw' = 'w';
  private tab_people(): string {   // Олег 20.10: рабы; Дрон 01.11 (2): окно «🪞 Двойник»
    const sub = this.d.twin ? `<div class="nl-chips"><button type="button" class="nl-chip${this.pSub !== 'tw' ? ' on' : ''}" data-a="psub" data-v="w">👷 ${tx('Работники')}</button><button type="button" class="nl-chip${this.pSub === 'tw' ? ' on' : ''}" data-a="psub" data-v="tw">🪞 ${tx('Двойник')}</button></div>` : '';
    return sub + (this.pSub === 'tw' && this.d.twin ? this.tab_twin() : this.tab_people0() + (this.d.slavesHtml?.() || ''));
  }
  private tab_twin(): string {
    const w = this.d.twin?.() ?? null;
    if (!w) return `<div class="nl-empty">${tx('Двойник появится в Открытом мире.')}</div>`;
    const about = `<p class="nl-dim">${tx('Пока вы не в сети, двойник живёт в мире за вас и работает. Двойник по подписке (магазин → «Двойник»), сейчас у всех лордов беты он бесплатный.')}</p>`;
    if (w.isle) return `<div class="nl-box"><h4>🪞 ${tx('Двойник на Острове Нубов')}</h4><div class="nl-note">${tx('Пока квесты острова не пройдены, двойник не уходит с острова: добывает сырьё острова (дерево, камень, еду) и носит на ваш квадрат, сначала то, чего меньше всего до свитка.')}</div>${about}
      <p class="nl-dim">${tx('Выбор работы откроется после выхода с острова.')}</p></div>`;
    const opt = (m: string, title: string, sub: string, ok: boolean) => `<div class="nl-li${ok ? '' : ' off'}"><span><b>${title}</b></span><small>${sub}</small>
      <button type="button" class="nl-btn sm${w.mode === m ? ' ok' : ''}" data-a="twmode" data-v="${m}"${ok ? '' : ' disabled'}>${w.mode === m ? '✅ ' + tx('Выбрано') : tx('Выбрать')}</button></div>`;
    return `<div class="nl-box"><h4>🪞 ${tx('Что делает двойник, пока вы не в сети')}</h4>${about}<div class="nl-list">
      ${opt('gather', '⛏️ ' + tx('Добывать ресурсы'), tx('Ходит на месторождение своего материка, добывает сырьё и несёт домой.'), true)}
      ${opt('hunt', '🏹 ' + tx('Охотиться'), tx('Выслеживает волков, оленей и медведей своего материка и бьётся с ними. Шкуры приносит вам в сумку.'), true)}
      </div></div>`;
  }
  private tab_people0(): string {
    const w = this.d.workers?.() ?? null;
    if (!w) return `<div class="nl-empty">${tx('Работники появятся в Открытом мире.')}</div>`;
    // FOOD 20.11 (Олег): сколько едят лорд и рабочие, на сколько хватит склада; у найма — сколько будет есть новый
    const fd = w.food;
    const wIc = (k: number): string => ['🧑‍🌾', '🧑‍🔧', '🧔'][w.tn?.[k] ?? 0] || '👷';   // FOOD 20.11: значок разряда рабочего (Gemini)
    const foodBox = fd && fd.on ? `<div class="nl-box"><h4>🍲 ${tx('Еда')}</h4><p class="nl-dim">${tx('На складе: {b} 🥖 готовой еды.', { b: fmt(fd.bread) })}<br>${tx('Едят в час: лорд {h}, рабочие {w}, всего {t} 🥖.', { h: fd.hero, w: fd.workers, t: fd.tot })}<br>${fd.tot > 0 ? (fd.hours >= 1 ? tx('Хватит примерно на {n} ч.', { n: Math.floor(fd.hours) }) : `<b>${tx('Еды меньше чем на час!')}</b>`) : ''}</p>`
      + (fd.heroHungry ? `<div class="nl-note">🍽 ${tx('Лорд голоден: не может сражаться, ездить верхом и добывать. Положите готовую еду 🥖 на склад.')}</div>` : '')
      + (fd.workersHungry ? `<div class="nl-note">🍽 ${tx('Рабочие голодны: стоят у квадрата и не работают, пока на складе нет готовой еды 🥖.')}</div>` : '')
      + `<p class="nl-dim">${tx('Лорд ест тем больше, чем выше его уровень. Рабочий: бедный {a}, средний {b}, богатый {c} 🥖 в час. Без еды рабочие не работают, через 3 суток уходят.', { a: FOOD_TIER_H[0]!, b: FOOD_TIER_H[1]!, c: FOOD_TIER_H[2]! })}</p></div>` : '';
    const hire = w.n < w.max ? `<div class="nl-box"><div class="nl-row"><span>${tx('Разблокировать купленного работника · {c} G с баланса золота 🪙 (на балансе {g}; золото при себе 👛 не считается)', { c: fmt(w.cost), g: fmt(w.crown) })}${w.eatNext ? ` · 🍲 ${tx('Ест {n} 🥖 в час', { n: w.eatNext })}` : ''}</span>
      <button type="button" class="nl-btn ok" data-a="whire"${w.hall ? '' : ' disabled'}>👷 ${tx('Разблокировать')}</button></div>${w.hall ? '' : `<p class="nl-dim">${tx('Разблокировка открывается после установки квадрата.')}</p>`}</div>` : '';
    if (!w.n) return `${foodBox}<div class="nl-empty">${tx('Работников пока нет.')}</div>${hire}`;
    // Дрон 08.10 (8): работники привязаны к квадрату — пока он не установлен, их нет
    if (!w.hall && w.sq && !w.status.some((s) => s.startsWith('Носит') || s.startsWith('Ночь'))) return `<div class="nl-empty">${tx('Квадрат не установлен: работников нет. Поставьте квадрат (сумка 🎒), и ваши работники ({n}) появятся у него.', { n: w.n })}</div>`;
    const B = w.sq ? tx('квадрат') : tx('Ратуша'), toB = w.sq ? tx('на квадрат') : tx('в Ратушу'), ofB = w.sq ? tx('квадрата') : tx('Ратуши');
    const mineTo = toB;   // Дрон 15.10: добытое всегда на квадрат, на переработку носят «По кругу»
    if (this.wsel >= w.n) this.wsel = 0;
    const i = this.wsel;   // WK-MINE 24.11 (Дрон): выбора задачи нет — работники только ходят на добычу; WK-REN: имя меняется здесь
    const tabs = Array.from({ length: w.n }, (_, k) => `<button type="button" class="nl-chip${k === i ? ' on' : ''}" data-a="wsel" data-v="${k}">${wIc(k)} ${w.names?.[k] ? esc(w.names[k]!) : tx('Работник {n}', { n: k + 1 })}</button>`).join('');
    const noHall = tx('Нужен квадрат: без него носить некуда.');
    return `${foodBox}<div class="nl-chips">${tabs}</div>
      <div class="nl-box"><h4>${wIc(i)} ${w.names?.[i] ? esc(w.names[i]!) : tx('Работник {n}', { n: i + 1 })} · ${esc(tx(w.tier[i] || ''))}${w.eat?.[i] ? ` · 🍲 ${tx('Ест {n} 🥖 в час', { n: w.eat[i]! })}` : ''}</h4>${w.carry?.[i] ? `<p class="nl-dim">🎒 ${w.carry[i]!.split(' · ').map((s) => esc(tx(s))).join('<br>')}</p>` : ''}<div class="nl-note nl-wst">${esc(tx(w.status[i] || ''))}</div><p class="nl-dim nl-wst2">${w.isle ? '☀️ ' + tx('На острове работники не спят: носят без остановки.') : w.night ? '🌙 ' + tx('Ночь: работники спят.') : '☀️ ' + tx('Работники трудятся только днём, ночью спят.')}${w.left > 0 ? ` <b>${w.night ? tx('Спать ещё') : tx('Работать ещё')}: ${left(w.left * 1000)}</b>` : ''}</p><div class="nl-list">
        <div class="nl-li${w.hall ? '' : ' off'}"><span><b>⛏️ ${tx('Ходит на добычу ресурсов')}</b></span><small>${!w.hall ? noHall : w.dep ? tx('Месторождение короля «{n}» {i}, до {b} {d} м. Добывает, несёт в руках {to} и идёт снова.', { n: esc(tx(w.dep.name)), i: w.dep.icon, b: ofB, d: fmt(w.dep.dist), to: mineTo }) : tx('Идёт на месторождение короля, добывает, несёт в руках {to} и идёт снова.', { to: mineTo })}</small></div>
        </div>
        <div class="nl-row"><input id="slv-wn-${i}" type="text" maxlength="16" value="${esc(w.names?.[i] || '')}" placeholder="${tx('Имя работника')}" style="flex:1;min-width:90px"><button type="button" class="nl-btn sm" data-a="slv_wren" data-v="${i}">✏️ ${tx('Переименовать')}</button></div>
        ${this.d.workerFire ? (this.wfire === i ? `<div class="nl-row"><span>${tx('Уволить работника? Он уйдёт навсегда, место освободится: нового можно взять на рынке рабов.')}</span><button type="button" class="nl-btn sm" data-a="wfire" data-v="${i}">✅ ${tx('Да, уволить')}</button><button type="button" class="nl-btn sm" data-a="wfire" data-v="-1">${tx('Нет')}</button></div>` : `<button type="button" class="nl-btn sm" data-a="wfask" data-v="${i}">🚪 ${tx('Уволить')}</button>`) : ''}</div>
      ${w.prod ? `<div class="nl-box"><h4>🏭 ${esc(tx(w.prod.name))}</h4><div class="nl-list">
        <div class="nl-li"><span>${tx('Сырьё: {b} {r}', { b: B, r: w.prod.raw })}</span><small>${fmt(w.stock)}</small></div>
        <div class="nl-li"><span>${tx('{n} на балансе {m}', { n: esc(tx(w.prod.matName)), m: w.prod.mat })}</span><small>${fmt(w.mat)}</small></div>${w.auto ? `
        <div class="nl-li"><span>${tx('Сама перерабатывает со склада {r} → {m}', { r: w.prod.raw, m: w.prod.mat })}</span><small>${tx('{n}/ч', { n: fmt(w.auto) })}</small></div>` : ''}</div></div>` : ''}
      ${hire}`;
  }

  private tab_market(): string { return (this.d.boardHtml?.() || '') + (this.d.tradersHtml?.() || ''); }   // Олег 20.10: в веере только доска котировок, торговля — в шатрах рынков на материках
  private tab_army(): string {
    const me = this.me!, cat = this.cat!, w = this.world, t = Date.now();
    const total = Object.values(me.units).reduce((a, b) => a + (b || 0), 0);
    const units = Object.entries(cat.units).map(([k, u]: [string, any]) => {
      const lock = me.era < u.era ? tx('эпоха {n}', { n: u.era }) : '';
      const up = Object.entries(u.up || {}).map(([r, v]) => `${ri(r)}${v}`).join(' ') + (u.upCrownA ? ` 🪙${u.upCrownA}` : '');
      return `<div class="nl-li${lock ? ' off' : ''}"><span>${uIco(k)} <b>${esc(tx(u.name))}</b> ×${me.units[k] || 0} <small>⚔${u.atk} 🛡${u.def}${u.ammo ? ' · ' + tx('за бой') + ' ' + Object.entries(u.ammo).map(([r, v]) => `${ri(r)}${v}`).join('') : ''}${u.siege ? ' · ' + tx('по стенам') + ' ×' + u.siege : ''}${u.ram ? ' · ' + tx('ломает ворота') : ''}</small></span>
        <small>${fmt(u.crownA)} G${u.cost ? ' + ' + this.resRow(u.cost) : ''} · ${tx('содержание')} ${up || '—'}${tx('/ч')}${u.need ? ' · ' + tx('нужен форт') : ''}</small>
        ${lock ? `<small class="nl-lock">🔒 ${lock}</small>` : `<div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="rec" data-v="${k}" data-n="1">+1</button><button type="button" class="nl-btn sm ok" data-a="rec" data-v="${k}" data-n="5">+5</button><button type="button" class="nl-btn sm ok" data-a="rec" data-v="${k}" data-n="20">+20</button></div>`}</div>`;
    }).join('');
    let raidBox = '';
    if (this.raidTarget) {
      const camp = w?.camps.find((c: any) => c.id === this.raidTarget), lord = w?.lords.find((l: any) => l.id === this.raidTarget);
      raidBox = `<div class="nl-box hl"><h4>⚔️ ${tx('Набег на «{n}»', { n: esc(camp ? tx(camp.name) : lord?.name || '?') })}</h4>
        ${Object.entries(me.units).filter(([, n]) => n > 0).map(([k, n]) => `<div class="nl-li"><span>${uIco(k)} ${esc(tx(cat.units[k].name))} (${tx('есть {n}', { n })})</span><input class="nl-rin" data-u="${k}" type="number" min="0" max="${n}" value="${n}"></div>`).join('') || `<div class="nl-empty">${tx('Нет войск.')}</div>`}
        <div class="nl-row"><button type="button" class="nl-btn ok" data-a="go">${tx('В бой!')}</button><button type="button" class="nl-btn" data-a="nogo">${tx('Отмена')}</button></div>
        <p class="nl-dim">${tx('Победитель уносит до 20% незащищённого склада (амбары защищают), 10% добычи сгорает. Юниты гибнут навсегда. Мушкеты и пушки тратят порох.')}</p></div>`;
    }
    const camps = (w?.camps || []).map((c: any) => `<div class="nl-li${c.until > t ? ' off' : ''}"><span>🏕️ <b>${esc(tx(c.name))}</b> <small>${tx('оборона')} ${fmt(c.def)}</small></span>
      <small>${tx('добыча:')} ${this.resRow(c.loot)}</small>${c.until > t ? `<small class="nl-lock">${tx('разграблен, ещё {t}', { t: left(c.until - t) })}</small>` : `<button type="button" class="nl-btn sm" data-a="target" data-v="${c.id}">${tx('Напасть')}</button>`}</div>`).join('');
    const lords = (w?.lords || []).filter((l: any) => l.id !== me.id && l.parcels > 0).map((l: any) => `<div class="nl-li${l.shield > t ? ' off' : ''}"><span>🏰 <b>${esc(l.name)}</b> <small>${tx('сила {p} · эпоха {e}', { p: fmt(l.pow), e: l.era })}</small></span>
      ${l.shield > t ? `<small class="nl-lock">🛡️ ${tx('купол {t}', { t: left(l.shield - t) })}</small>` : `<button type="button" class="nl-btn sm" data-a="target" data-v="${l.id}">${tx('Напасть')}</button>`}</div>`).join('');
    const log = (w?.raids || []).slice(0, 10).map((r: any) => `<div class="nl-li"><span>${r.win ? '⚔️' : '🛡️'} ${esc(r.an)} → ${esc(tx(r.dn))}: ${r.win ? tx('победа') : tx('отбито')}</span><small>${tx('{a} против {d}', { a: fmt(r.A), d: fmt(r.D) })}${Object.keys(r.loot || {}).length ? ' · ' + this.resRow(r.loot) : ''}</small></div>`).join('');
    return `${raidBox}<div class="nl-note">${tx('Армия {n}/{c} · атака {a} · оборона {d} (со стенами и замком)', { n: total, c: me.unitCap, a: fmt(me.atk), d: fmt(me.def) })}${me.raidCd > 0 ? ' · ' + tx('следующий набег через {t}', { t: left(me.raidCd) }) : ''}</div>
      <div class="nl-box"><h4>${tx('Войска')}</h4><div class="nl-list">${units}</div><p class="nl-dim">${tx('Без еды (или Gold рыцарям) войска дезертируют. Предел армии растёт с фортом, замком II и цитаделью.')}</p></div>
      <div class="nl-box"><h4>${tx('Цели')}</h4><div class="nl-list">${camps}${lords}</div><p class="nl-dim">${tx('Нельзя нападать на того, кто вдвое слабее, если он не напал первым. После обороны — купол 8 ч.')}</p></div>
      ${log ? `<div class="nl-box"><h4>${tx('Хроника набегов')}</h4><div class="nl-list">${log}</div></div>` : ''}`;
  }

  /** Судоверфи и флот (Олег 04.10): верфь 1–5 уровня на участке у воды, корабли от лодки до каравеллы, плавания. */
  private tab_fleet(): string {
    const me = this.me!, cat = this.cat!, w = this.world, t = Date.now();
    const rank: Record<string, number> = { hutor: 0, nadel: 1, county: 2 };
    const speedC = (manh: number, prog: number): number => Math.max(1, Math.ceil((manh - prog) * cat.cfg.SPEED_TON_PER_MANH * cat.cfg.TON_CROWN));
    const shipLine = (k: string, s: any): string => `${sIco(k)} <b>${esc(tx(s.name))}</b> <small>${tx('мест {s} · дальность {r} · трюм {c}', { s: s.seats, r: s.range >= 99 ? tx('любая') : s.range, c: fmt(s.cargo) })}</small>`;
    const coastal = me.parcels.filter((p) => p.coast);
    // 1) верфи по участкам
    const yards = me.parcels.filter((p) => p.coast || p.yard).map((p) => {
      const b = p.builds.find((x) => x.kind === 'shipyard');
      if (!b) return `<div class="nl-box"><h4>№${p.id + 1} · ${esc(tx(p.tierName))} 🌊</h4><p class="nl-dim">${tx('Верфи нет.')} ${this.resRow(cat.shipyard[1].cost, me.res)} · ${cat.shipyard[1].manh} ${tx('чел.-ч')}</p>
        <button type="button" class="nl-btn ok" data-a="ybuild" data-v="${p.id}">${tx('Построить лодочный сарай (ур. 1)')}</button></div>`;
      if (!b.done) return `<div class="nl-box"><h4>№${p.id + 1} · ${tx('судоверфь строится')}</h4><div class="nl-prog"><i style="width:${(b.prog / b.manh * 100).toFixed(1)}%"></i></div>
        <button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ ${speedC(b.manh, b.prog)} CROWN</button></div>`;
      const lvl = b.lvl || 1, next = cat.shipyard[lvl + 1];
      let up = '';
      if (b.up) up = `<div class="nl-li"><span>${tx('Улучшение до ур. {n}', { n: lvl + 1 })} <small>${(b.up.prog / b.up.manh * 100).toFixed(0)}%</small></span><div class="nl-prog"><i style="width:${(b.up.prog / b.up.manh * 100).toFixed(1)}%"></i></div>
        <button type="button" class="nl-btn sm ok" data-a="speed" data-v="${b.id}">⚡ ${speedC(b.up.manh, b.up.prog)} CROWN</button></div>`;
      else if (next) {
        const lock = rank[p.tier]! < rank[next.tier]! ? tx('нужна земля «{t}»', { t: tx(cat.tiers[next.tier].name) }) : '';
        up = `<div class="nl-li${lock ? ' off' : ''}"><span>⬆️ ${tx('Ур. {n}', { n: lvl + 1 })} «${esc(tx(next.name))}» → ${esc(tx(cat.ships[next.ship].name))} <small>${next.manh} ${tx('чел.-ч')}</small></span><small>${this.resRow(next.cost, me.res)}</small>
          ${lock ? `<small class="nl-lock">🔒 ${esc(lock)}</small>` : `<button type="button" class="nl-btn sm ok" data-a="yup" data-v="${b.id}">${tx('Улучшить')}</button>`}</div>`;
      } else up = `<div class="nl-li done"><span>${tx('Максимальный уровень')}</span></div>`;
      const q = me.shipq.filter((x) => x.pid === p.id).map((x, i) => `<div class="nl-li"><span>${sIco(x.type)} ${esc(tx(cat.ships[x.type].name))} <small>${i === 0 ? `${(x.prog / x.manh * 100).toFixed(0)}% · ${tx('ещё ~{t}', { t: left((x.manh - x.prog) / (1 + (p.workers.ship || 0)) * 3600_000) })}` : tx('в очереди')}</small></span>
        ${i === 0 ? `<div class="nl-prog"><i style="width:${(x.prog / x.manh * 100).toFixed(1)}%"></i></div>` : ''}<button type="button" class="nl-btn sm" data-a="scancel" data-v="${x.id}">✖ ${tx('отмена (−50%)')}</button></div>`).join('');
      const canBuild = Object.entries(cat.ships).map(([k, s]: [string, any]) => {
        const lock = s.lvl > lvl ? tx('верфь {n} ур.', { n: s.lvl }) : '';
        return `<div class="nl-li${lock ? ' off' : ''}"><span>${shipLine(k, s)}</span><small>${this.resRow(s.cost, me.res)} · ${s.manh} ${tx('чел.-ч')}</small>
          ${lock ? `<small class="nl-lock">🔒 ${lock}</small>` : `<button type="button" class="nl-btn sm ok" data-a="sbuild" data-v="${k}" data-p="${p.id}">${tx('Заложить')}</button>`}</div>`;
      }).join('');
      return `<div class="nl-box"><h4>⚓ №${p.id + 1} · ${tx('Ур. {n}', { n: lvl }).toLowerCase()} «${esc(tx(cat.shipyard[lvl].name))}»</h4><div class="nl-list">${up}${q}</div>
        <h5 style="margin-top:8px">${tx('Заложить корабль (стапели {a}/{b}, корабелов {c})', { a: me.shipq.filter((x) => x.pid === p.id).length, b: cat.sea.queueMax, c: p.workers.ship || 0 })}</h5><div class="nl-list">${canBuild}</div></div>`;
    }).join('');
    // 2) флот и плавания
    const fleet = Object.entries(cat.ships).filter(([k]) => (me.ships[k] || 0) > 0).map(([k, s]: [string, any]) => `<div class="nl-li"><span>${shipLine(k, s)}</span><small>${tx('в порту: ×{n}', { n: me.ships[k] ?? 0 })}</small></div>`).join('');
    const away = me.voyages.map((v) => `<div class="nl-li"><span>⛵ ${esc(tx(v.name))}: ${Object.entries(v.ships).map(([k, n]) => `${sIco(k)}×${n}`).join(' ')}</span>
      <small>${v.kind === 'trade' ? tx('везут {q} {r} → {g} G', { q: fmt(v.qty), r: rn(v.res), g: fmt(v.crownA) }) + ' · ' : ''}${tx('вернутся через {t}', { t: left(v.until - t) })}</small></div>`).join('');
    // 3) отправка
    let sendBox = '';
    if (this.seaTarget) {
      const camp = w?.seaCamps?.find((c: any) => c.id === this.seaTarget);
      const shipsIn = Object.entries(me.ships).filter(([, n]) => n > 0).map(([k, n]) => `<div class="nl-li"><span>${sIco(k)} ${esc(tx(cat.ships[k].name))} (${tx('в порту {n}', { n })})</span><input class="nl-sin" data-s="${k}" type="number" min="0" max="${n}" value="${n}"></div>`).join('') || `<div class="nl-empty">${tx('Нет свободных кораблей.')}</div>`;
      if (camp) sendBox = `<div class="nl-box hl"><h4>⚔️ ${tx('Морской набег: «{n}» (дальность {d})', { n: esc(tx(camp.name)), d: camp.dist })}</h4><h5>${tx('Корабли')}</h5>${shipsIn}
        <h5 style="margin-top:6px">${tx('Отряд')}</h5>${Object.entries(me.units).filter(([, n]) => n > 0).map(([k, n]) => `<div class="nl-li"><span>${uIco(k)} ${esc(tx(cat.units[k].name))} (${tx('есть {n}', { n })})</span><input class="nl-rin" data-u="${k}" type="number" min="0" max="${n}" value="0"></div>`).join('') || `<div class="nl-empty">${tx('Нет войск — наймите во вкладке «Армия».')}</div>`}
        <div class="nl-row"><button type="button" class="nl-btn ok" data-a="sgo">${tx('Отплыть!')}</button><button type="button" class="nl-btn" data-a="snogo">${tx('Отмена')}</button></div>
        <p class="nl-dim">${tx('Дальность флота считается по самому «короткому» кораблю. Мест должно хватить на весь отряд. Добыча ограничена трюмом. Флот вернётся через {m} мин.', { m: camp.dist * cat.sea.minPerDist })}</p></div>`;
      else sendBox = `<div class="nl-box hl"><h4>💰 ${tx('Заморский рынок (дальность {d})', { d: cat.sea.tradeDist })}</h4><h5>${tx('Корабли')}</h5>${shipsIn}
        <div class="nl-chips">${cat.res.filter((r) => (me.res[r] || 0) > 0).map((r) => `<button type="button" class="nl-chip${r === this.mres ? ' on' : ''}" data-a="sres" data-v="${r}">${ri(r)} ${rn(r)} ${fmt(me.res[r] || 0)}</button>`).join('')}</div>
        <div class="nl-form"><input id="nl-sq" type="number" min="1" value="${Math.min(1000, me.res[this.mres] || 0)}" placeholder="${tx('сколько')}"><button type="button" class="nl-btn ok" data-a="sgo">${tx('Отправить груз')}</button><button type="button" class="nl-btn" data-a="snogo">${tx('Отмена')}</button></div>
        <p class="nl-dim">${tx('Заморские купцы платят {k}% опорной цены (казна — только 70%): {ri} {p} G за штуку. Груз ограничен трюмами. Gold придёт, когда флот вернётся, через {m} мин.', { k: Math.round(cat.sea.tradeK * 100), ri: ri(this.mres), p: fmt(cat.ref[this.mres]! * cat.sea.tradeK), m: cat.sea.tradeDist * cat.sea.minPerDist })}</p></div>`;
    }
    const camps = (w?.seaCamps || []).map((c: any) => `<div class="nl-li${c.until > t ? ' off' : ''}"><span>🏝️ <b>${esc(tx(c.name))}</b> <small>${tx('дальность {d} · оборона {o}', { d: c.dist, o: fmt(c.def) })}</small></span><small>${tx('добыча:')} ${this.resRow(c.loot)}</small>
      ${c.until > t ? `<small class="nl-lock">${tx('разграблен, ещё {t}', { t: left(c.until - t) })}</small>` : `<button type="button" class="nl-btn sm" data-a="starget" data-v="${c.id}">${tx('Морской набег')}</button>`}</div>`).join('');
    return `${sendBox}
      ${coastal.length || yards ? '' : `<div class="nl-box hl">🌊 ${tx('Судоверфь можно строить только на участке у воды. У вас пока нет прибрежной земли: ищите участки с пометкой «у воды» во вкладке «Земля».')}</div>`}
      ${yards}
      <div class="nl-box"><h4>${tx('Флот')}</h4><div class="nl-list">${fleet || `<div class="nl-empty">${tx('Кораблей в порту нет.')}</div>`}${away}</div></div>
      <div class="nl-box"><h4>${tx('Плавания')}</h4><div class="nl-list">${camps}<div class="nl-li"><span>💰 <b>${tx('Заморский рынок')}</b> <small>${tx('дальность {d}', { d: cat.sea.tradeDist })}</small></span><small>${tx('продать ресурсы на {k}% опорной цены', { k: Math.round(cat.sea.tradeK * 100) })}</small>
        <button type="button" class="nl-btn sm" data-a="starget" data-v="trade">${tx('Отправить груз')}</button></div></div>
        <p class="nl-dim">${tx('Лодка возит двоих и только на отмель рядом. Чем выше верфь, тем дальше ходят корабли: каравелла дойдёт куда угодно.')}</p></div>`;
  }

  private tab_era(): string {
    const me = this.me!, cat = this.cat!;
    const have = new Set<string>(); for (const p of me.parcels) for (const b of p.builds) if (b.done) have.add(b.kind);
    const oil = me.parcels.some((p) => p.oil);
    const rows = [1, 2, 3, 4].map((n) => {
      const e = cat.eras[n], cur = me.era >= n;
      const opens: Record<number, string> = { 1: tx('дерево, камень, железо, мечи, луки, замки'), 2: tx('пороховая мельница, литейня, бастионы, мушкетёры, пушки'), 3: tx('сталь, паровой котёл, лесопилка и молот на пару, железная дорога, паровой таран'), 4: tx('нефтекачка, НПЗ, мазут/керосин/бензин, броневики') };
      const req = e ? e.req.map((r: string) => `${have.has(r) ? '✅' : '⬜'} ${esc(tx(cat.builds[r].name))}`).join(' ') + (e.oil ? ` ${oil ? '✅' : '⬜'} ${tx('нефтяная жила')}` : '') : '';
      const next = n === me.era + 1;
      return `<div class="nl-li${cur ? ' done' : next ? '' : ' off'}"><span><b>${n}. ${n === 1 ? tx('Средневековье') : esc(tx(e.name))}</b> ${cur ? '✅' : ''}</span><small>${opens[n]}</small>
        ${e && !cur ? `<small>${req} · ${tx('грамота {c} CROWN (≈{t} TON)', { c: Math.ceil(e.ton * cat.cfg.TON_CROWN), t: e.ton })}</small>` : ''}
        ${next ? `<button type="button" class="nl-btn ok" data-a="era">${tx('Получить грамоту эпохи')}</button>` : ''}</div>`;
    }).join('');
    return `<div class="nl-box"><h4>🏭 ${tx('Промышленная революция')}</h4><p class="nl-dim">${tx('Гномы MiningCrown копают глубоко под землёй. Постройте шахту на наделе или графстве — гномы могут докопаться до нефти (на стейдже ~25% участков, до 100 жил за сезон). Кто первым поставит нефтекачку и НПЗ, тот получит пушки и броневики.')}</p>
      <div class="nl-list">${rows}</div><p class="nl-dim">${tx('Половина CROWN за грамоты сгорает.')}</p></div>`;
  }

  private tab_souls(): string {
    const me = this.me!, w = this.world;
    const certs = me.certs.map((c) => `<div class="nl-li"><span>${SCROLL_IMG} ${tx('Грамота рождения · поселение №{n}', { n: c.pid + 1 })}</span><small>${c.state === 'sale' ? tx('на продаже за {p} CROWN', { p: fmt(c.price) }) : tx('осталось {t}', { t: left(c.until - Date.now()) })}</small>
      ${c.state === 'new' ? `<div class="nl-row"><button type="button" class="nl-btn sm ok" data-a="center" data-v="${c.id}">${tx('Войти в мир')}</button><input id="nl-cp-${c.id}" type="number" min="1" value="450"><button type="button" class="nl-btn sm" data-a="csell" data-v="${c.id}">${tx('Продать')}</button></div>` : ''}</div>`).join('');
    const sale = (w?.certsForSale || []).map((c: any) => `<div class="nl-li"><span>${SCROLL_IMG} ${tx('Поселение №{n}', { n: c.pid + 1 })} · ${esc(c.seller || '')}</span><small>${fmt(c.price)} CROWN</small><button type="button" class="nl-btn sm ok" data-a="cbuy" data-v="${c.id}">${tx('Купить')}</button></div>`).join('');
    return `<div class="nl-box"><h4>👶 ${tx('Рождаемость')}</h4><p>${tx('Сейчас ≈ <b>{a}</b> рождений в сутки · всего родилось {b} · в очереди {c}', { a: w?.births.perDay ?? 0, b: w?.births.total ?? 0, c: w?.births.queue ?? 0 })}</p>
      <p class="nl-dim">${tx('Мир даёт 30 рождений в сутки + 2% на каждый жилой дом (сруб/каменный дом, если на складе есть еда). Если очередь нерождённых душ пуста — в поселении появляется вольный житель: бесплатный работник лорда.')}</p></div>
      <div class="nl-box"><h4>⏳ ${tx('Очередь нерождённых душ')}</h4><p>${me.queuePos ? tx('Вы в очереди: место {n}.', { n: me.queuePos }) : tx('Вы гражданин и можете играть сразу. Встать в очередь можно для теста механики.')}</p>
        <button type="button" class="nl-btn" data-a="${me.queuePos ? 'qleave' : 'qjoin'}">${me.queuePos ? tx('Выйти из очереди') : tx('Встать в очередь (тест)')}</button></div>
      ${certs ? `<div class="nl-box hl"><h4>${tx('Мои грамоты')}</h4><div class="nl-list">${certs}</div><p class="nl-dim">${tx('72 часа: войти в мир или продать место. Продавец получает 90%, 5% сгорает, 5% — лорду поселения.')}</p></div>` : ''}
      <div class="nl-box"><h4>${tx('Рынок грамот рождения')}</h4>${sale || `<div class="nl-dim">${tx('Пока никто не продаёт.')}</div>`}</div>`;
  }

  // ═══ Дрон 04.11: «Друзья» — заявка, подтверждение, разрыв. Друзья не атакуют друг друга (проверка в мире: kingdom-world setFriends). ═══
  private frApply(r: any): void {
    if (!r || !r.ok || !Array.isArray(r.friends)) return;
    const prev = this.frInc;
    this.fr = { friends: r.friends, inc: r.inc || [], out: r.out || [] };
    this.frInc = new Set(this.fr.inc.map((x) => x.id));
    const fresh = this.fr.inc.filter((x) => !prev || !prev.has(x.id));
    if (fresh.length) this.d.toast('🤝 ' + tx('{n} зовёт вас в друзья: 👑 → «Друзья»', { n: fresh.map((x) => x.name).join(', ') }), true);
    this.d.onFriends?.(this.fr.friends.map((x) => x.id));
  }
  private async frFetch(): Promise<void> {
    try { this.frApply(await this.post('/nl/friends', { op: 'list' })); } catch { /* нет связи — в следующий раз */ }
  }
  private async frAct(op: string, id: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const r = await this.post('/nl/friends', { op, id });
      if (r.ok) {
        this.frApply(r);
        const m: Record<string, string> = { sent: tx('Заявка отправлена. Когда игрок подтвердит, вы станете друзьями.'), linked: '🤝 ' + tx('Теперь вы друзья: атаковать друг друга нельзя.'), removed: tx('Дружба разорвана: снова можно атаковать друг друга.'), already: tx('Вы уже друзья.') };
        if (r.msg && m[r.msg]) this.d.toast(m[r.msg]!, r.msg !== 'removed');
      } else this.d.toast(tx(({ fr_max: 'Слишком много друзей или заявок.', fr_none: 'Заявка уже не действует.', fr_bad: 'Этого игрока пока нет в мире.', rate: 'Слишком часто, подождите секунду.' } as Record<string, string>)[r.error] || 'Не получилось, попробуйте ещё раз.'));
    } catch { this.d.toast(tx('Нет связи с сервером.')); } finally { this.busy = false; this.render(); }
  }
  private tab_friends(): string {
    const f = this.fr;
    if (!f) { void this.frFetch().then(() => this.render()); return `<div class="nl-empty">${tx('Загрузка…')}</div>`; }
    const me = this.me!.id;
    const isF = new Set(f.friends.map((x) => x.id)), isOut = new Set(f.out.map((x) => x.id)), isInc = new Set(f.inc.map((x) => x.id));
    const btn = (a: string, v: string, txt: string, ok = false): string => `<button type="button" class="nl-btn sm${ok ? ' ok' : ''}" data-a="${a}" data-v="${esc(v)}">${txt}</button>`;
    const li = (name: string, btns: string, sub = ''): string => `<div class="nl-li"><span><b>${esc(name)}</b>${sub ? ' <small class="nl-dim">' + sub + '</small>' : ''}</span><div class="nl-row">${btns}</div></div>`;
    const cand = (x: { id: string; name: string }): string => (isF.has(x.id) ? li(x.name, '', '🤝 ' + tx('друг')) : isInc.has(x.id) ? li(x.name, btn('fr_acc', x.id, '✅ ' + tx('Принять'), true)) : isOut.has(x.id) ? li(x.name, btn('fr_can', x.id, tx('Отменить')), '⏳ ' + tx('заявка отправлена')) : li(x.name, btn('fr_ask', x.id, '🤝 ' + tx('Позвать в друзья'), true)));
    const inc = f.inc.length ? `<div class="nl-box"><h4>📨 ${tx('Зовут в друзья')}</h4><div class="nl-list">${f.inc.map((x) => li(x.name, btn('fr_acc', x.id, '✅ ' + tx('Принять'), true) + btn('fr_dec', x.id, tx('Отклонить')))).join('')}</div></div>` : '';
    const fl = f.friends.map((x) => li(x.name, this.frRm === x.id
      ? `<span>${tx('Разорвать дружбу? После этого вы снова сможете атаковать друг друга.')}</span>${btn('fr_rm', x.id, '💔 ' + tx('Да, разорвать'))}${btn('fr_rm', '', tx('Нет'))}`
      : btn('fr_rmask', x.id, '💔 ' + tx('Разорвать дружбу')), x.on ? '🟢 ' + tx('в игре') : '')).join('');
    const out = f.out.length ? `<div class="nl-box"><h4>⏳ ${tx('Ждут ответа')}</h4><div class="nl-list">${f.out.map((x) => li(x.name, btn('fr_can', x.id, tx('Отменить')))).join('')}</div></div>` : '';
    const near = (this.d.nearby?.() || []).filter((x) => x.id !== me);
    const q = this.frQ.toLowerCase();
    const found = q ? ((this.world?.lords || []) as { id: string; name: string }[]).map((l) => ({ id: String(l.id), name: String(l.name || '') })).filter((l) => l.id !== me && l.name.toLowerCase().includes(q)).slice(0, 20) : [];
    // Олег 25.11: реферальная ссылка пресейла @NewCrownLandsBot (?start=ref_<id>) в «Друзьях»
    const refLink = frRefLink();
    const ref = `<div class="nl-box hl"><h4>🔗 ${tx('Ваша реферальная ссылка')}</h4><p class="nl-dim">${tx('Кто зайдёт в бота по вашей ссылке, закрепится за вами: вы получаете процент с его покупок в CROWN.')}</p>
      <div class="nl-form"><input id="nl-fr-ref" type="text" readonly value="${esc(refLink)}" onclick="this.select()"><button type="button" class="nl-btn ok" data-a="fr_copy">📋 ${tx('Копировать')}</button><button type="button" class="nl-btn" data-a="fr_share">📤 ${tx('Поделиться')}</button></div></div>`;
    return `${inc}${ref}<div class="nl-box"><h4>🤝 ${tx('Друзья')} (${f.friends.length})</h4><p class="nl-dim">${tx('Друзья не могут атаковать друг друга. Дружба начинается, когда игрок подтвердит заявку; разорвать её можно в любой момент.')}</p>
      <div class="nl-list">${fl || `<div class="nl-empty">${tx('Друзей пока нет. Позовите лорда рядом или найдите по имени.')}</div>`}</div></div>${out}
      <div class="nl-box"><h4>📍 ${tx('Лорды рядом')}</h4><div class="nl-list">${near.map(cand).join('') || `<div class="nl-empty">${tx('Рядом никого нет.')}</div>`}</div></div>
      <div class="nl-box"><h4>🔎 ${tx('Найти по имени')}</h4><div class="nl-form"><input id="nl-fr-q" type="text" maxlength="24" value="${esc(this.frQ)}" placeholder="${tx('Имя игрока')}"><button type="button" class="nl-btn" data-a="fr_find">${tx('Найти')}</button></div>
      ${q ? `<div class="nl-list">${found.map(cand).join('') || `<div class="nl-empty">${tx('Никого не нашли.')}</div>`}</div>` : ''}</div>`;
  }
  private tab_log(): string {
    return `<div class="nl-box"><div class="nl-list">${this.me!.log.map((l) => `<div class="nl-li"><span>${scrollIco(esc(tx(l.text)))}</span><small>${new Date(l.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></div>`).join('') || `<div class="nl-empty">${tx('Пусто.')}</div>`}</div></div>`;
  }

  // ───────── действия ─────────
  private num(id: string, def = 0): number { const v = Number((this.body.querySelector('#' + id) as HTMLInputElement | null)?.value); return Number.isFinite(v) && v > 0 ? Math.floor(v) : def; }
  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!b || (b as HTMLButtonElement).disabled) return;
    const a = b.dataset.a!, v = b.dataset.v || '', n = Number(b.dataset.n || 0);
    // MERCH2 10.11: «Купить землю» внутри «Земли» — нажатия витрины владений (ldflt/ldsel/ldbuy/ldcas/ldchk/ldfgt/ldpay) и подтверждение
    if (a === 'ownsub') { this.ownSub = v; this.ldConf = null; if (v !== 'buy') landLeave(); this.render(); return; }
    if (a === 'ldyes') { const c = this.ldConf; this.ldConf = null; this.render(); if (c) void c.run().finally(() => this.render()); return; }
    if (a === 'ldno') { if ((e.target as HTMLElement).closest('.sg-cbox') && !(e.target as HTMLElement).closest('[data-a="ldno"].sg-b2')) return; this.ldConf = null; this.render(); return; }
    if (/^ld(flt|sel|buy|cas|chk|fgt|pay):/.test(a + ':')) { const i = a.indexOf(':'); void landAct(i < 0 ? a : a.slice(0, i), i < 0 ? '' : a.slice(i + 1)); return; }
    switch (a) {
      case 'fr_find': this.frQ = ((this.body.querySelector('#nl-fr-q') as HTMLInputElement | null)?.value || '').trim(); if (this.frQ && !this.world) void this.load(true); this.render(); break;   // Дрон 04.11: друзья
      case 'fr_copy': { const l = frRefLink(); const ok = (): void => this.d.toast('✅ ' + tx('Ссылка скопирована'), true); const old = (): void => { const i = this.body.querySelector('#nl-fr-ref') as HTMLInputElement | null; if (i) { i.select(); try { document.execCommand('copy'); } catch { /* */ } } ok(); }; if (navigator.clipboard?.writeText) navigator.clipboard.writeText(l).then(ok, old); else old(); break; }   // Олег 25.11: рефссылка
      case 'fr_share': { const u = 'https://t.me/share/url?url=' + encodeURIComponent(frRefLink()) + '&text=' + encodeURIComponent(tx('Заходи в Crownville: Новые Земли!')); const w = (window as unknown as { Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } } }).Telegram?.WebApp; if (w?.openTelegramLink) w.openTelegramLink(u); else window.open(u, '_blank'); break; }
      case 'fr_ask': void this.frAct('ask', v); break;
      case 'fr_acc': void this.frAct('accept', v); break;
      case 'fr_dec': void this.frAct('decline', v); break;
      case 'fr_can': void this.frAct('cancel', v); break;
      case 'fr_rmask': this.frRm = v; this.render(); break;
      case 'fr_rm': this.frRm = ''; if (v) void this.frAct('remove', v); else this.render(); break;
      case 'sel': this.sel = Number(v); this.render(); break;
      case 'bsub': this.bSub = v; this.render(); break;   // Олег 21.10: «Постройки» / «Хозяйство»
      case 'hz': if (performance.now() - this.openedAt < 700) break; if (!this.d.hzPick?.(v)) this.close(); break;   // Олег 21.10 (ночь): повторный вход в «Стройку» сам ставил предмет
      case 'bhelp': if (!this.bHelp.delete(v)) this.bHelp.add(v); this.render(); break;
      case 'hydra': { const cur = hydraDevInfo()?.n ?? 0; setHydraDev(v === 'reset' ? null : v[0] === 'd' ? cur + Number(v.slice(1)) : Number(v)); this.render(); break; }
      case 'perk': { const [perk, term] = v.split(':'); void this.act('perk_buy', { perk, term: term || '' }, tx('Готово!')); break; }
      case 'pack': void this.act('pack', { pack: v }, tx('Пакет получен!')); break;
      case 'faucet': void this.act('faucet', {}, tx('Тестовое пополнение зачислено')); break;
      case 'deposit': void this.deposit(); break;
      case 'here': this.here = null; void this.loadHere(); break;
      case 'dsel': this.selDom = this.selDom === Number(v) ? -1 : Number(v); this.render(); break;
      case 'dbuy': void this.act('domain_buy', { dom: Number(v) }, tx('Владение ваше!')); break;
      case 'taxclaim': {
        const m = this.d.taxClaim?.() ?? '';
        if (m) { this.d.toast(m, m.startsWith('✅')); if (m.startsWith('✅')) { this.taxClaimAt = Date.now(); this.render(); setTimeout(() => { this.lastWorld = 0; void this.load(true); }, 6000); } }
        break;
      }
      case 'dtax': if (n >= 1) void this.act('domain_tax', { dom: Number(v), tax: n }); break;
      case 'dname': { const nm = ((this.body.querySelector('#nl-dnm-' + v) as HTMLInputElement | null)?.value || '').trim(); void this.act('domain_rename', { dom: Number(v), name: nm }, tx('Владение переименовано')); break; }   // Дрон 02.11
      case 'buy': { const c = this.d.currentParcel(); void this.act('land_buy', { pid: Number(v), ocean: !!c?.ocean }, tx('Участок №{n} ваш!', { n: Number(v) + 1 })); break; }
      case 'build': void this.act('build', { pid: this.sel, kind: v }, tx('Стройка начата')); break;
      case 'speed': void this.act('speed', { id: v }, tx('Готово!')); break;
      case 'demolish': void this.act('demolish', { id: v }); break;
      case 'job': if (n >= 0) void this.act('assign', { pid: this.sel, job: v, n }); break;
      case 'wsel': this.wsel = Number(v) || 0; this.wfire = -1; this.render(); break;
      case 'wfask': this.wfire = Number(v); this.render(); break;
      case 'wfire': { const k = Number(v); this.wfire = -1; if (k >= 0) { const err = this.d.workerFire?.(k) || ''; this.d.toast(err ? tx(err) : '👋 ' + tx('Работник уволен')); this.wsel = 0; } this.render(); break; }
      case 'psub': this.pSub = v === 'tw' ? 'tw' : 'w'; this.render(); break;
      case 'twmode': { const err = this.d.twinMode?.(v || '') || ''; if (err) this.d.toast(tx(err)); this.render(); break; }
      case 'wjob': { const err = this.d.workerJob?.(this.wsel, v || null) || ''; if (err) this.d.toast(tx(err)); this.render(); break; }
      case 'whire': { const err = this.d.workerHire?.() || ''; if (err) this.d.toast(tx(err)); else this.wsel = Math.max(0, (this.d.workers?.()?.n || 1) - 1); this.render(); break; }
      case 'kpost': void this.act('contract_post', { wage: this.num('nl-kw', 50000), hours: this.num('nl-kh', 8) }, tx('Вакансия открыта')); break;
      case 'kaccept': void this.act('contract_accept', { id: v }, tx('Вы наняты')); break;
      case 'kcancel': void this.act('contract_cancel', { id: v }); break;
      case 'rec': void this.act('recruit', { unit: v, n }, tx('Нанято')); break;
      case 'target': this.raidTarget = v; this.render(); this.body.scrollTop = 0; break;
      case 'nogo': this.raidTarget = null; this.render(); break;
      case 'go': void this.goRaid(); break;
      case 'era': void this.act('era', {}, tx('Новая эпоха!')); break;
      case 'qjoin': void this.act('queue_join'); break;
      case 'qleave': void this.act('queue_leave'); break;
      case 'center': void this.act('cert_enter', { id: v }, tx('Добро пожаловать в мир')); break;
      case 'csell': void this.act('cert_sell', { id: v, price: this.num('nl-cp-' + v, 450) }, tx('Выставлено')); break;
      case 'cbuy': void this.act('cert_buy', { id: v }, tx('Грамота куплена')); break;
      // ── судоверфь и флот ──
      case 'ybuild': void this.act('build', { pid: Number(v), kind: 'shipyard' }, tx('Судоверфь заложена')); break;
      case 'yup': void this.act('upgrade', { id: v }, tx('Улучшение начато')); break;
      case 'sbuild': void this.act('ship_build', { pid: Number(b.dataset.p), type: v }, tx('Корабль заложен')); break;
      case 'scancel': void this.act('ship_cancel', { id: v }); break;
      case 'starget': this.seaTarget = v; this.render(); this.body.scrollTop = 0; break;
      case 'snogo': this.seaTarget = null; this.render(); break;
      case 'sres': this.mres = v; this.render(); break;
      case 'sgo': void this.goSea(); break;
      default: if (a.startsWith('qb') && this.d.boardAct) { this.d.boardAct(a, v); this.render(); }   // Олег 20.10: котировки
      else if (a.startsWith('slv') && this.d.slaveAct) void this.d.slaveAct(a, v, this.body).then(() => this.render());   // Олег 20.10: рабы
    }
  }
  private async goSea(): Promise<void> {
    const ships: Res = {}, units: Res = {};
    this.body.querySelectorAll<HTMLInputElement>('.nl-sin').forEach((i) => { const n = Math.floor(Number(i.value) || 0); if (n > 0) ships[i.dataset.s!] = n; });
    this.body.querySelectorAll<HTMLInputElement>('.nl-rin').forEach((i) => { const n = Math.floor(Number(i.value) || 0); if (n > 0) units[i.dataset.u!] = n; });
    const target = this.seaTarget; if (!target) return;
    if (target === 'trade') {
      const r = await this.act('sea_trade', { res: this.mres, qty: this.num('nl-sq'), ships }, tx('Флот ушёл за море'));
      if (r?.ok) { this.seaTarget = null; this.render(); }
      return;
    }
    const r = await this.act('sea_raid', { target, units, ships });
    if (r?.ok) {
      this.seaTarget = null;
      const x = r.raid; const loot = Object.entries(x.loot || {}).map(([k, v]) => `${ri(k)}${fmt(v as number)}`).join(' ');
      this.d.toast(x.win ? `${tx('Победа на море!')} ${loot || ''}` : tx('Отбиты: {a} против {d}', { a: fmt(x.A), d: fmt(x.D) }), x.win);
      this.lastWorld = 0; void this.load(false);
    }
  }
  private async deposit(): Promise<void> {
    const items = this.d.takeBackpack();
    if (!Object.values(items).some((x) => x > 0)) { this.d.toast(tx('Рюкзак пуст: натаскайте ресурсы в мире.')); return; }
    const r = await this.act('deposit', { items });
    if (!r || !r.ok) { this.d.returnBackpack(items); return; }
    if (r.back && Object.keys(r.back).length) { this.d.returnBackpack(r.back); this.d.toast(tx('Часть не принята: лимит сдачи в этот час. Остаток вернулся в рюкзак.')); }
    else this.d.toast(tx('Сдано на склад'), true);
  }
  private async goRaid(): Promise<void> {
    const units: Res = {};
    this.body.querySelectorAll<HTMLInputElement>('.nl-rin').forEach((i) => { const n = Math.floor(Number(i.value) || 0); if (n > 0) units[i.dataset.u!] = n; });
    const target = this.raidTarget; this.raidTarget = null;
    const r = await this.act('raid', { target, units });
    if (r?.ok) {
      const x = r.raid; const loot = Object.entries(x.loot || {}).map(([k, v]) => `${ri(k)}${fmt(v as number)}`).join(' ');
      this.d.toast(x.win ? `${tx('Победа!')} ${loot || ''}` : tx('Отбиты: {a} против {d}', { a: fmt(x.A), d: fmt(x.D) }), x.win);
      this.lastWorld = 0; void this.load(false);
    }
  }
}

function injectStyle(): void {
  if (document.getElementById('nl-style')) return;
  const s = document.createElement('style'); s.id = 'nl-style';
  s.textContent = `
  #nl-root .nl-ok{color:#8fe3a0}
  #kg-ov .kg-lock{display:none!important}
  #kg-ov .kg-newb{box-shadow:0 0 0 2px #ffd34d,0 0 14px #ffd34d!important}
  /* Постоянные кнопки разделов на экране игры — дугой у правого края (Олег 07.10: «не через одну корону»). */
  ${DOCK_ON ? '#kg-nl-btn{display:none!important}' : ''}
  #nl-dock{position:absolute;left:0;top:0;width:0;height:0;z-index:3;pointer-events:none}
  .kg-mapping #nl-dock{display:none}
  #nl-dock .nl-dock-b{position:absolute;width:50px;height:50px;margin:-25px 0 0 -25px;padding:0;border-radius:50%;border:2px solid #ffd166;cursor:pointer;pointer-events:auto;touch-action:manipulation;
    background:radial-gradient(circle at 35% 28%,#6a4f26,#2a1e0d 72%);box-shadow:0 4px 10px rgba(0,0,0,.55),inset 0 -4px 8px rgba(0,0,0,.4),0 0 0 3px rgba(20,14,6,.55);
    display:flex;align-items:center;justify-content:center;color:#f3ead6;animation:nl-dock-in .5s cubic-bezier(.2,.9,.3,1.2) both;animation-delay:calc(var(--i,0)*70ms + .35s);transition:transform .14s ease,filter .14s ease}
  #nl-dock .nl-dock-b:active{transform:scale(.9);filter:brightness(1.3)}
  #nl-dock .nl-dock-b.more{border-color:#cdb98a;background:radial-gradient(circle at 35% 28%,#4d473c,#1f1b14 72%)}
  #nl-dock .nl-fan-i{font-size:23px;line-height:1;pointer-events:none}
  #nl-dock .nl-fan-n{position:absolute;right:100%;top:50%;transform:translateY(-50%);margin-right:6px;font:800 10.5px/1 system-ui,sans-serif;white-space:nowrap;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;pointer-events:none}
  @keyframes nl-dock-in{from{opacity:0;transform:translateX(46px) scale(.5)}to{opacity:1;transform:none}}
  @media (prefers-reduced-motion:reduce){#nl-dock .nl-dock-b{animation:none}}
  #nl-fan .nl-fan-b.in-dock{display:none}
  #nl-root .nl-reg{margin:12px 0 6px;font:800 13px/1.2 system-ui,sans-serif;color:#ffd166}
  #nl-root .nl-dom{border:1px solid rgba(255,209,102,.22);border-radius:10px;margin-bottom:6px;overflow:hidden;background:rgba(255,255,255,.03)}
  #nl-root .nl-dom.mine{border-color:#ffd166;background:rgba(255,209,102,.1)}
  #nl-root .nl-dom-h{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;padding:10px 12px;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
  #nl-root .nl-dom-h small{opacity:.85;white-space:nowrap}
  #nl-root .nl-dom-b{padding:0 12px 10px;animation:nl-dom-open .2s ease both}
  @keyframes nl-dom-open{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
  #nl-fan{position:fixed;inset:0;z-index:79;display:none;background:rgba(6,5,3,.38)}
  #nl-fan.open{display:block}
  #nl-fan .nl-fan-b{position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;padding:0;border-radius:50%;border:2px solid #ffd166;cursor:pointer;
    background:radial-gradient(circle at 35% 28%,#6a4f26,#2a1e0d 72%);box-shadow:0 4px 10px rgba(0,0,0,.6),inset 0 -4px 8px rgba(0,0,0,.4),0 0 0 3px rgba(20,14,6,.7);
    display:flex;align-items:center;justify-content:center;color:#f3ead6;animation:nl-fan-in .26s cubic-bezier(.2,.9,.3,1.25) both;animation-delay:calc(var(--i,0)*22ms)}
  #nl-fan .nl-fan-b:active{filter:brightness(1.25)}
  #nl-fan .nl-fan-i{font-size:25px;line-height:1;pointer-events:none}
  #nl-fan .nl-fan-n{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;font:800 10.5px/1 system-ui,sans-serif;white-space:nowrap;color:#fff;
    text-shadow:0 1px 3px #000,0 0 6px #000;pointer-events:none}
  @keyframes nl-fan-in{from{transform:translate(var(--dx,0),var(--dy,0)) scale(.3);opacity:0}to{transform:none;opacity:1}}
  @media (prefers-reduced-motion:reduce){#nl-fan .nl-fan-b{animation:none}}
  #nl-root{position:fixed;inset:0;z-index:80;display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.35);font-family:inherit;color:#f3ead6}
  #nl-root.open{display:flex;animation:nl-dim-in .22s ease-out both}
  #nl-root.open .nl-card{animation:nl-card-in .28s cubic-bezier(.2,.85,.25,1) both}
  #nl-root.closing{animation:nl-dim-out .19s ease-in both}
  #nl-root.closing .nl-card{animation:nl-card-out .19s ease-in both}
  #nl-root .nl-body.nl-swap{animation:nl-swap-in .2s ease-out both}
  #nl-root .nl-btn,#nl-root .nl-chip,#nl-root .nl-tabs button{transition:transform .12s ease,filter .12s ease,background-color .15s ease}
  #nl-root .nl-btn:active,#nl-root .nl-chip:active,#nl-root .nl-tabs button:active{transform:scale(.95);filter:brightness(1.15)}
  @keyframes nl-dim-in{from{background:rgba(0,0,0,0)}to{background:rgba(0,0,0,.35)}}
  @keyframes nl-dim-out{from{background:rgba(0,0,0,.35)}to{background:rgba(0,0,0,0)}}
  @keyframes nl-card-in{from{transform:translateY(28px) scale(.985);opacity:0}to{transform:none;opacity:1}}
  body.merch-on #nl-root.open .nl-card{animation-name:nl-card-fade}   /* MERCH3 11.11: без сдвига — первое касание не мимо */
  @keyframes nl-card-fade{from{opacity:0}to{opacity:1}}
  @keyframes nl-card-out{from{transform:none;opacity:1}to{transform:translateY(24px);opacity:0}}
  @keyframes nl-swap-in{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}
  @media (prefers-reduced-motion:reduce){#nl-root.open,#nl-root.open .nl-card,#nl-root.closing,#nl-root.closing .nl-card,#nl-root .nl-body.nl-swap{animation:none}}
  #nl-root .nl-card{width:min(640px,100vw);height:min(86vh,860px);display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(36,28,16,.97),rgba(18,14,9,.98));
    border:1px solid rgba(255,209,102,.35);border-bottom:0;border-radius:18px 18px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.5);overflow:hidden}
  @media (min-width:700px){#nl-root{align-items:center}#nl-root .nl-card{border-radius:18px;border-bottom:1px solid rgba(255,209,102,.35)}}
  #nl-root .nl-head{display:flex;align-items:center;gap:10px;padding:12px 14px 8px}
  #nl-root .nl-head>b{font-size:17px;color:#ffd166;letter-spacing:.3px;white-space:nowrap}
  #nl-root .nl-bal{flex:1;text-align:right;font-weight:800;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #nl-root .nl-bal i{opacity:.4;font-style:normal}
  #nl-root .nl-x{flex:none;width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.3);color:#fff;font-size:15px;cursor:pointer}
  #nl-root .nl-tabs{display:flex;gap:6px;overflow-x:auto;padding:0 12px 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
  #nl-root .nl-tabs::-webkit-scrollbar{display:none}
  #nl-root .nl-tabs button{flex:none;border:1px solid rgba(255,209,102,.25);background:rgba(255,255,255,.04);color:#f3ead6;border-radius:20px;padding:7px 11px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
  #nl-root .nl-tabs button.on{background:linear-gradient(180deg,#ffd166,#e0a93a);color:#2a1d05;border-color:transparent}
  #nl-root .nl-body{flex:1;overflow-y:auto;padding:4px 12px 12px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
  #nl-root .nl-foot{padding:6px 12px calc(6px + env(safe-area-inset-bottom));font-size:11px;opacity:.55;text-align:center}
  #nl-root .nl-box{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:10px 12px;margin:8px 0}
  #nl-root .nl-box.hl{border-color:rgba(255,209,102,.45);background:rgba(255,209,102,.07)}
  #nl-root h4{margin:0 0 6px;font-size:14px;color:#ffd166}
  #nl-root h5{margin:0 0 4px;font-size:12px;opacity:.7}
  #nl-root p{margin:4px 0;font-size:13px;line-height:1.35}
  #nl-root .nl-dim{opacity:.62;font-size:12px}
  #nl-root .nl-fr-ei{display:inline-flex;align-items:center;justify-content:center;font-size:16px;background:rgba(201,162,74,.18)}
  #nl-root .nl-empty{opacity:.6;font-size:13px;padding:10px 2px}
  #nl-root .nl-note{font-size:12.5px;background:rgba(126,231,135,.08);border:1px solid rgba(126,231,135,.25);border-radius:10px;padding:7px 10px;margin:8px 0}
  /* Дрон 05.11: «окно Люди прыгает» — статус работника меняется каждые секунды (1–3 строки), всё ниже ездило. Высота постоянная. */
  #nl-root .nl-wst{height:calc(3 * 1.35em);line-height:1.35;box-sizing:content-box;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
  #nl-root .nl-wst2{min-height:calc(2 * 1.4em);line-height:1.4}
  #nl-root .nl-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:8px 0}
  #nl-root .nl-stats>div{background:rgba(0,0,0,.25);border-radius:10px;padding:7px 8px;min-width:0}
  #nl-root .nl-stats small{display:block;font-size:10.5px;opacity:.6}
  #nl-root .nl-stats b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
  #nl-root .nl-reslist{display:grid;grid-template-columns:repeat(2,1fr);gap:5px}
  #nl-root .nl-res{display:flex;flex-direction:column;background:rgba(0,0,0,.22);border-radius:9px;padding:6px 8px;font-size:12px}
  #nl-root .nl-res b{font-size:14px}
  #nl-root .up{color:#7ee787} #nl-root .dn{color:#ff8b7a}
  #nl-root .nl-res em{font-style:normal;font-size:11px}
  #nl-root .nl-list{display:flex;flex-direction:column;gap:5px}
  #nl-root .nl-li{display:flex;flex-direction:column;gap:3px;background:rgba(0,0,0,.2);border-radius:10px;padding:8px 10px;font-size:13px}
  #nl-root .nl-li small{font-size:11.5px;opacity:.8}
  #nl-root .nl-li.off{opacity:.55}
  #nl-root .nl-li.done{border-left:3px solid #7ee787}
  #nl-root .nl-lock{color:#ffb86b;opacity:1!important}
  #nl-root .nl-q{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin-left:5px;padding:0;border-radius:50%;border:1.5px solid #ffd166;background:rgba(255,209,102,.12);color:#ffd166;font:800 12px/1 system-ui,sans-serif;vertical-align:middle;cursor:pointer}
  #nl-root .nl-q.on{background:#ffd166;color:#2a1d05}
  #nl-root .nl-help{display:block;background:rgba(255,209,102,.08);border-left:2px solid #ffd166;border-radius:6px;padding:6px 8px;line-height:1.35;opacity:1!important}
  #nl-root .nl-c{white-space:nowrap}
  #nl-root .nl-c.bad{color:#ff8b7a}
  #nl-root .nl-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  #nl-root .nl-btn{border:0;border-radius:10px;padding:9px 12px;font-weight:800;font-size:13px;cursor:pointer;background:rgba(255,255,255,.1);color:#fff}
  #nl-root .nl-btn.ok{background:linear-gradient(180deg,#ffd166,#e0a93a);color:#2a1d05}
  #nl-root .nl-btn.sm{padding:6px 10px;font-size:12px;align-self:flex-start}
  #nl-root .nl-btn:disabled{opacity:.45}
  #nl-root .nl-btn:active{transform:scale(.97)}
  #nl-root .nl-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  #nl-root .nl-grid3 .nl-btn{display:flex;flex-direction:column;gap:3px;text-align:left}
  #nl-root .nl-grid3 small{font-weight:600;font-size:11px;opacity:.85}
  #nl-root .nl-chips{display:flex;gap:5px;overflow-x:auto;padding:6px 0 2px;scrollbar-width:none}
  #nl-root .nl-chips::-webkit-scrollbar{display:none}
  #nl-root .nl-chip{flex:none;border:1px solid rgba(255,255,255,.15);background:rgba(0,0,0,.25);color:#f3ead6;border-radius:16px;padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap}
  #nl-root .nl-chip.on{border-color:#ffd166;color:#ffd166}
  #nl-root .nl-step{display:flex;align-items:center;gap:8px;align-self:flex-start}
  #nl-root .nl-step button{width:36px;height:32px;border-radius:9px;border:0;background:rgba(255,255,255,.12);color:#fff;font-size:18px;font-weight:900;cursor:pointer}
  #nl-root .nl-step b{min-width:22px;text-align:center;font-size:15px}
  #nl-root .nl-form{display:flex;gap:6px;flex-wrap:wrap}
  #nl-root input{width:96px;min-width:0;flex:1 1 80px;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.2);border-radius:9px;color:#fff;padding:8px;font-size:14px}
  #nl-root .nl-rin,#nl-root .nl-sin{flex:none;width:80px;align-self:flex-start}
  #nl-root .nl-prog{height:6px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden}
  #nl-root .nl-prog i{display:block;height:100%;background:linear-gradient(90deg,#e0a93a,#ffd166)}
  #nl-root .nl-book{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0}
  #nl-root .nl-book>div{background:rgba(0,0,0,.22);border-radius:10px;padding:6px 8px}
  #nl-root .nl-ob{display:flex;justify-content:space-between;font-size:12.5px;padding:2px 0}
  #nl-root .nl-ob.ask span{color:#ff8b7a} #nl-root .nl-ob.bid span{color:#7ee787}
  @media (max-width:420px){#nl-root .nl-grid3{grid-template-columns:1fr}#nl-root .nl-stats{grid-template-columns:repeat(2,1fr)}}
  /* Олег 13.10 (8): панель Новых Земель открывается по центру, как остальные окна мира, в том же стиле «Ампир». */
  #nl-root{align-items:center}
  #nl-root .nl-card{width:min(640px,96vw);height:min(86vh,860px);background:linear-gradient(180deg,rgba(40,29,16,.97),rgba(19,14,8,.98));border:1px solid #c9a24a;border-radius:8px;
    box-shadow:inset 0 0 0 3px rgba(16,11,6,.92),inset 0 0 0 4px rgba(201,162,74,.5),0 10px 34px rgba(0,0,0,.62)}
  @media (min-width:700px){#nl-root .nl-card{border-radius:8px;border-bottom:1px solid #c9a24a}}
  #nl-root .nl-head{margin:0 10px;padding:14px 4px 8px;background:linear-gradient(90deg,rgba(201,162,74,0),#c9a24a 18%,#f4dc92 50%,#c9a24a 82%,rgba(201,162,74,0)) bottom/100% 1px no-repeat}
  #nl-root .nl-head>b,#nl-root h4{font-family:Georgia,'Times New Roman',serif;font-weight:700;letter-spacing:.05em;color:#f1d58a}
  #nl-root .nl-x{border:1px solid rgba(201,162,74,.55);border-radius:6px;color:#f1d58a}
  #nl-root .nl-tabs{padding-top:8px}
  #nl-root .nl-tabs button{border-radius:6px;border-color:rgba(201,162,74,.5)}
  #nl-root .nl-tabs button.on{background:linear-gradient(180deg,#f4dc92,#c9912e);border-color:#f4dc92}
  #nl-root .nl-box{border-radius:6px;border-color:rgba(201,162,74,.22);background:rgba(0,0,0,.2)}
  #nl-root .nl-foot{padding-bottom:10px}
  #nl-root .nl-tabs button{display:inline-flex;align-items:center;gap:6px;padding:5px 11px 5px 5px;font-family:Georgia,'Times New Roman',serif}
  #nl-root .nl-ei{width:26px;height:26px;border-radius:50%;flex:none;box-shadow:0 0 0 1px #c9a24a;pointer-events:none;-webkit-user-drag:none}
  /* Олег 13.10 (14): панель Новых Земель — те же шрифты (Philosopher, заголовки Forum), золотые уголки и виньетка под заголовком, что у остальных окон мира. */
  #nl-root,#nl-root *{font-family:'Philosopher',Georgia,'Times New Roman',serif!important}
  #nl-root .nl-head>b,#nl-root h4{font-family:'Forum',Georgia,'Times New Roman',serif!important;font-weight:400;letter-spacing:.07em}
  #nl-root .nl-head>b{font-size:20px}
  #nl-root h4{font-size:16px}
  #nl-root .nl-card{background:url(assets/icons/empire/orn-tl.webp?v=c20261018) left 3px top 3px/38px no-repeat,url(assets/icons/empire/orn-tr.webp?v=c20261018) right 3px top 3px/38px no-repeat,url(assets/icons/empire/orn-bl.webp?v=c20261018) left 3px bottom 3px/38px no-repeat,url(assets/icons/empire/orn-br.webp?v=c20261018) right 3px bottom 3px/38px no-repeat,
    linear-gradient(180deg,rgba(44,31,17,.84),rgba(19,14,8,.93)),#1c140b}
  #nl-root .nl-head{margin:0 16px;padding:16px 4px 20px;background:url(assets/icons/empire/orn-div.webp?v=c20261018) center bottom/190px auto no-repeat}
  /* Олег 21.10: шапка «Новые Земли» с балансом убрана ради места, крестик стоит справа в ряду вкладок. Вернуть: убрать блок. */
  #nl-root .nl-head{display:none}
  #nl-root .nl-tabrow{display:flex;align-items:center;gap:6px;padding:6px 12px 0 0;flex:none}
  #nl-root .nl-tabrow .nl-tabs{flex:1;min-width:0;padding-right:0}
  /* Олег 21.10: слоты «Хозяйства» */
  #nl-root .nl-hzg{display:grid;grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:6px}
  #nl-root .nl-hzs{display:flex;flex-direction:column;align-items:center;gap:1px;min-width:0;padding:4px 2px;border-radius:9px;border:1px solid rgba(232,193,90,.45);background:rgba(30,22,12,.85);color:#f3e3bd;cursor:pointer}
  #nl-root .nl-hzs img{width:52px;height:52px;object-fit:contain;pointer-events:none}
  #nl-root .nl-hzs small{font-size:10px;line-height:1.15;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #nl-root .nl-hzs b{font-size:10.5px;color:#ffd36b}
  `;
  document.head.appendChild(s);
}
