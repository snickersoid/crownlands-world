// Олег 14.10: «нажал на значок ресурса (сноп, золото…) — маленькая памятка: что это и где взять; стрелочка
// раскрывает картинку — куда пойти и как». Любой элемент с data-res="<ключ>" открывает памятку: слушатель один на
// документ (в фазе захвата), поэтому подключить значок в любом окне — просто добавить атрибут.
// Ключи: i:* — Остров Нубов, w:* — поместье на материке (дом, переработка), nl:* — склад «Новых Земель».
import { currentLang, i18nTable } from './i18n';

interface Step { ic: string; ru: string; en: string }
interface ResInfo { ic: string; ru: string; en: string; use?: [string, string]; look?: [string, string]; pic?: string; where: [string, string]; route: Step[]; more?: [string, string][] }   // OIL-HELP: look/pic — как выглядит

const S = (ic: string, ru: string, en: string): Step => ({ ic, ru, en });

const HUB = {
  isle: S('🏝', 'Остров Нубов', 'Noob Island'),
  sq: S('🟫', 'Неси на свой квадрат', 'Carry it to your square'),
  hall: S('🏛', 'Неси на свой квадрат или в Ратушу', 'Carry it to your square or Town Hall'),
  hands: S('✋', 'Встань в светящуюся зону — руки наполняются сами', 'Stand in the glowing zone — your hands fill up'),
  ring: S('⭕', 'Встань в светящееся кольцо в центре материка — руки наполняются', 'Stand in the glowing ring in the centre of the mainland'),
};

const INFO: Record<string, ResInfo> = {
  'i:wood': { ic: '🪵', ru: 'Дерево', en: 'Wood',
    use: ['Нужно на острове: для заданий мастеров (по 200 и 500), 100 на квадрате открывают питомца.', 'Island quests: for the masters\' tasks (200 and 500 each), 100 on your square unlock the pet.'],
    where: ['Лесная зона на Острове Нубов.', 'The forest zone on Noob Island.'],
    route: [HUB.isle, S('🌲', 'Найди светящуюся зону с брёвнами', 'Find the glowing zone with logs'), HUB.hands, HUB.sq],
    more: [['Пешком несёшь 6, верхом 18, питомец добавляет по 5 за уровень.', 'On foot you carry 6, on horseback 18, each pet level adds 5.'], ['Работники с квадрата носят сами.', 'Workers on your square haul it for you.']] },
  'i:stone': { ic: '🪨', ru: 'Камень', en: 'Stone',
    use: ['Нужен на острове: для заданий мастеров (по 200 и 500), 100 на квадрате открывают питомца.', 'Island quests: for the masters\' tasks (200 and 500 each), 100 on your square unlock the pet.'],
    where: ['Каменная зона на Острове Нубов.', 'The stone zone on Noob Island.'],
    route: [HUB.isle, S('🪨', 'Найди светящуюся зону с камнями', 'Find the glowing zone with rocks'), HUB.hands, HUB.sq],
    more: [['Пешком несёшь 6, верхом 18.', 'On foot you carry 6, on horseback 18.'], ['Работники с квадрата носят сами.', 'Workers on your square haul it for you.']] },
  'i:food': { ic: '🌾', ru: 'Еда (сноп)', en: 'Food (sheaf)',
    use: ['Нужна на острове: для заданий мастеров (по 200 и 500), 100 на квадрате открывают питомца.', 'Island quests: for the masters\' tasks (200 and 500 each), 100 on your square unlock the pet.'],
    where: ['Поле со снопами на Острове Нубов.', 'The wheat field on Noob Island.'],
    route: [HUB.isle, S('🌾', 'Найди светящееся поле со снопами', 'Find the glowing wheat field'), HUB.hands, HUB.sq],
    more: [['Пешком несёшь 6, верхом 18.', 'On foot you carry 6, on horseback 18.'], ['Работники с квадрата носят сами.', 'Workers on your square haul it for you.']] },
  'w:wood': { ic: '🪵', ru: 'Дерево (брёвна)', en: 'Wood (logs)',
    use: ['Сырьё Лабии: Дом 1, лесопилка.', 'Labia raw material: House 1, sawmill.'],
    where: ['Королевский лес в центре Лабии.', 'The Royal Forest in the centre of Labia.'],
    route: [S('🌲', 'Материк Лабия', 'Labia mainland'), S('👑', 'Королевский лес — в центре материка (метка на карте)', 'Royal Forest — centre of the mainland (marked on the map)'), HUB.ring, HUB.hall],
    more: [['Король берёт 10% добытого.', 'The king takes 10%.'], ['Работники поместья могут носить его за тебя.', 'Estate workers can haul it for you.']] },
  'w:food': { ic: '🌾', ru: 'Зерно (снопы)', en: 'Grain (sheaves)',
    use: ['Сырьё Солярии: Дом 1, мельница.', 'Solaria raw material: House 1, mill.'],
    where: ['Королевские поля в центре Солярии.', 'The Royal Fields in the centre of Solaria.'],
    route: [S('🌾', 'Материк Солярия', 'Solaria mainland'), S('👑', 'Королевские поля — в центре материка (метка на карте)', 'Royal Fields — centre of the mainland (marked on the map)'), HUB.ring, HUB.hall],
    more: [['Король берёт 10% добытого.', 'The king takes 10%.'], ['Работники поместья могут носить его за тебя.', 'Estate workers can haul it for you.']] },
  'w:ore': { ic: '⛏️', ru: 'Руда', en: 'Ore',
    use: ['Сырьё Понтоласа: Дом 1, плавильня.', 'Pontolas raw material: House 1, smelter.'],
    where: ['Королевские копи в центре Понтоласа.', 'The Royal Mines in the centre of Pontolas.'],
    route: [S('⛏️', 'Материк Понтолас', 'Pontolas mainland'), S('👑', 'Королевские копи — в центре материка (метка на карте)', 'Royal Mines — centre of the mainland (marked on the map)'), HUB.ring, HUB.hall],
    more: [['Король берёт 10% добытого.', 'The king takes 10%.'], ['Работники поместья могут носить его за тебя.', 'Estate workers can haul it for you.']] },
  'w:crown': { ic: '🪙', ru: 'Золото', en: 'Gold',
    use: ['Дома, работники, билет с острова.', 'Houses, workers, the island ticket.'],
    where: ['Добыча с монстров. Убитый оставляет сумку — открой её.', 'Loot from monsters. A slain one drops a bag — open it.'],
    route: [S('⚔️', 'Убей монстра (сражаться можно вместе — добыча делится поровну)', 'Slay a monster (fight together — loot is split equally)'), S('🎒', 'Открой сумку — золото у тебя «при себе»', 'Open the bag — the gold is now “on you”'), S('🧰', 'Положи в сундук на своём квадрате или в доме', 'Put it into the chest on your square or in your house')],
    more: [['💀 Скелеты кладбища на острове — 15, большие 60', '💀 Island graveyard skeletons — 15, big ones 60'], ['🐺 Волки ночью — 60 (вожак стаи — больше), 🌳 Мораки на сухих деревьях — 90–120', '🐺 Wolves at night — 60 (pack leader — more), 🌳 Moraks on dead trees — 90–120'], ['🕯 Люмины у шахт ночью — 60–90, 🛢 Нафты в Кагуне — 150', '🕯 Lumins at mines at night — 60–90, 🛢 Nafts in Kagun — 150'], ['🕳 Пещера: этажи 5–10, 20–30, 50–100', '🕳 Cave floors: 5–10, 20–30, 50–100'], ['⚠️ Золото «при себе» теряется при смерти — относи в сундук.', '⚠️ Gold “on you” is lost on death — bring it to the chest.']] },
  'w:mat:saw': { ic: '🪚', ru: 'Доски', en: 'Planks',
    use: ['Дом 2 и выше.', 'House 2 and up.'],
    where: ['Лесопилка на твоём участке перерабатывает брёвна. С чужого материка — купи на рынке и неси на свой квадрат.', 'Your sawmill turns logs into planks. From another mainland — buy it at the market and carry it to your square.'],
    route: [S('🏗', 'Построй Лесопилку (1 000 брёвен)', 'Build a Sawmill (1,000 logs)'), S('🪵', 'Неси брёвна в кольцо у входа', 'Carry logs into the ring by the entrance'), S('📦', 'Забери доски с квадрата выдачи', 'Pick up planks from the output square'), HUB.sq] },
  'w:mat:mill': { ic: '🥖', ru: 'Готовая еда', en: 'Prepared food',
    use: ['Дом 2 и выше.', 'House 2 and up.'],
    where: ['Мельница на твоём участке перерабатывает зерно. С чужого материка — купи на рынке и неси на свой квадрат.', 'Your mill turns grain into food. From another mainland — buy it at the market and carry it to your square.'],
    route: [S('🏗', 'Построй Мельницу (1 000 зерна)', 'Build a Mill (1,000 grain)'), S('🌾', 'Неси зерно в кольцо у входа', 'Carry grain into the ring by the entrance'), S('📦', 'Забери еду с квадрата выдачи', 'Pick up food from the output square'), HUB.sq] },
  'w:mat:mine': { ic: '🔩', ru: 'Металл', en: 'Metal',
    use: ['Дом 2 и выше.', 'House 2 and up.'],
    where: ['Плавильня на твоём участке переплавляет руду. С чужого материка — купи на рынке и неси на свой квадрат.', 'Your smelter turns ore into metal. From another mainland — buy it at the market and carry it to your square.'],
    route: [S('🏗', 'Построй Плавильню (1 000 руды)', 'Build a Smelter (1,000 ore)'), S('⛏️', 'Неси руду в кольцо у входа', 'Carry ore into the ring by the entrance'), S('📦', 'Забери металл с квадрата выдачи', 'Pick up metal from the output square'), HUB.sq] },
};
// «Новые Земли» — склад участка (работники, постройки, торговля)
const NL_HAUL = S('👷', 'Поставь жителей на работу во вкладке «Работы»', 'Assign residents on the “Jobs” tab');
const NL_MARKET: [string, string] = ['Можно купить на рынке у других лордов.', 'You can buy it on the market from other lords.'];
const nl = (ic: string, ru: string, en: string, where: [string, string], route: Step[], more: [string, string][] = [NL_MARKET]): ResInfo => ({ ic, ru, en, where, route, more });
Object.assign(INFO, {
  'nl:logs': nl('🌲', 'Брёвна', 'Logs', ['Лабия: носильщики «Носят брёвна», или неси дерево сам в инвентаре.', 'Labia: Porters “Haul logs”, or carry wood yourself in your inventory.'], [S('🌲', 'Участок в Лабии', 'A plot in Labia'), NL_HAUL, S('🎒', 'Или неси дерево из Королевского леса', 'Or carry wood from the Royal Forest')]),
  'nl:grain': nl('🌾', 'Зерно', 'Grain', ['Солярия: носильщики «Носят зерно», или неси снопы сам в инвентаре.', 'Solaria: “Haul Grain” Porters, or carry sheaves yourself in your inventory.'], [S('🌾', 'Участок в Солярии', 'A plot in Solaria'), NL_HAUL, S('🎒', 'Или неси снопы с Королевских полей', 'Or carry sheaves from the Royal Fields')]),
  'nl:ore': nl('⛏️', 'Руда', 'Ore', ['Понтолас: носильщики «Носят руду», или неси руду сам в инвентаре.', 'Pontolas: Porters “Haul ore”, or carry ore yourself in your inventory.'], [S('⛏️', 'Участок в Понтоласе', 'A plot in Pontolas'), NL_HAUL, S('🎒', 'Или неси руду из Королевских копей', 'Or carry ore from the Royal Mines')]),
  'nl:wood': nl('🪵', 'Дерево', 'Lumber', ['Лесопилка перерабатывает брёвна.', 'The sawmill turns logs into lumber.'], [S('🌲', 'Брёвна на складе', 'Logs in stock'), S('🪚', 'Лесопилка (вкладка «Постройки»)', 'Sawmill (“Buildings” tab)'), S('🪵', 'Дерево на складе', 'Lumber in stock')]),
  'nl:food': nl('🍖', 'Еда', 'Food', ['Мельница из зерна, охота, рыбалка у верфи.', 'Mill from grain, hunting, fishing by a shipyard.'], [S('🌾', 'Зерно на складе', 'Grain in stock'), S('🏭', 'Мельница (вкладка «Постройки»)', 'Mill (“Buildings” tab)'), S('🍖', 'Еда на складе', 'Food in stock')], [['Или жители на «Охоте» и «Рыбалке».', 'Or Residents on “Hunting” and “Fishing”.'], NL_MARKET]),
  'nl:iron': nl('⛓️', 'Железо', 'Iron', ['Шахта переплавляет руду.', 'The mine smelts ore into iron.'], [S('⛏️', 'Руда на складе', 'Ore in stock'), S('🏭', 'Шахта (вкладка «Постройки»)', 'Mine (“Buildings” tab)'), S('⛓️', 'Железо на складе', 'Iron in stock')]),
  'nl:stone': nl('🪨', 'Камень', 'Stone', ['Жители на работе «Камень»; с рудой на участке вдвое больше.', 'Residents on the “Stone” job; double with ore on the plot.'], [NL_HAUL, S('🪨', 'Камень на складе', 'Stone in stock')]),
  'nl:fur': nl('🦊', 'Пушнина', 'Fur', ['Жители на «Охоте».', 'Residents on “Hunting”.'], [NL_HAUL, S('🦊', 'Пушнина на складе', 'Fur in stock')]),
  'nl:coal': nl('⚫', 'Уголь', 'Coal', ['Жители на работе «Уголь», нужна шахта.', 'Residents on the “Coal” job, needs a mine.'], [S('🏭', 'Шахта на участке', 'A mine on the plot'), NL_HAUL]),
  'nl:sulfur': nl('🟡', 'Сера', 'Sulfur', ['Жители на работе «Сера», нужна шахта.', 'Residents on the “Sulfur” job, needs a mine.'], [S('🏭', 'Шахта на участке', 'A mine on the plot'), NL_HAUL]),
  'nl:saltpeter': nl('🧂', 'Селитра', 'Saltpeter', ['Жители на «Селитре», нужна шахта или хлев.', 'Residents on “Saltpeter”, needs a mine or barn.'], [S('🏭', 'Шахта или Хлев', 'A mine or a barn'), NL_HAUL]),
  'nl:powder': nl('💥', 'Порох', 'Powder', ['Пороховая мельница из селитры, серы и угля.', 'Powder mill from saltpeter, sulfur and coal.'], [S('🧂', 'Селитра + сера + уголь', 'Saltpeter + sulfur + coal'), S('🏭', 'Пороховая мельница', 'Powder mill'), NL_HAUL]),
  'nl:steel': nl('🔩', 'Сталь', 'Steel', ['Литейня из железа и угля.', 'Foundry from iron and coal.'], [S('⛓️', 'Железо + уголь', 'Iron + coal'), S('🏭', 'Литейня', 'Foundry'), NL_HAUL]),
  'nl:oil': nl('🛢️', 'Нефть', 'Oil', ['Нефтекачка на нефтяной жиле.', 'An oil pump on an oil vein.'], [S('🛢️', 'Участок с нефтяной жилой', 'A plot with an oil vein'), S('🏭', 'Нефтекачка', 'Oil pump'), NL_HAUL]),
  'nl:mazut': nl('🟤', 'Мазут', 'Fuel oil', ['НПЗ перерабатывает нефть.', 'The refinery processes oil.'], [S('🛢️', 'Нефть', 'Oil'), S('🏭', 'НПЗ', 'Refinery'), NL_HAUL]),
  'nl:kerosene': nl('🔥', 'Керосин', 'Kerosene', ['НПЗ перерабатывает нефть.', 'The refinery processes oil.'], [S('🛢️', 'Нефть', 'Oil'), S('🏭', 'НПЗ', 'Refinery'), NL_HAUL]),
  'nl:gasoline': nl('⛽', 'Бензин', 'Gasoline', ['НПЗ перерабатывает нефть.', 'The refinery processes oil.'], [S('🛢️', 'Нефть', 'Oil'), S('🏭', 'НПЗ', 'Refinery'), NL_HAUL]),
});
// OIL-HELP (Дрон ← AnykeyAM, 01.12.2026): «пишут: иди на Кагун за нефтью — а где она, как выглядит?» Памятка открывается
// кнопкой ❓ на карточке-подсказке про нефть (kingdoms.ts toast/toastKeep) и кнопкой «Где найти» в журнале заданий (quests.ts).
// Картинка — то же, что рисует игра (oil-fiends.ts makeSpot): чёрный блестящий диск и две кляксы поменьше по краям.
const OIL_PIC = '<svg viewBox="0 0 96 64" width="96" height="64" aria-hidden="true"><rect width="96" height="64" rx="8" fill="#5b5660"/><ellipse cx="44" cy="34" rx="26" ry="15" fill="#060507"/><ellipse cx="70" cy="24" rx="12" ry="7" fill="#060507"/><ellipse cx="22" cy="48" rx="10" ry="5.5" fill="#060507"/><ellipse cx="38" cy="29" rx="11" ry="3.5" fill="#8c86a0" opacity=".55"/><ellipse cx="68" cy="22" rx="5" ry="1.8" fill="#8c86a0" opacity=".5"/></svg>';
INFO['q:oil'] = { ic: '🛢️', ru: 'Нефть Кагуна (пятно нафтов)', en: 'Kagun oil (naft pool)',
  use: ['Корм детёныша Василиска (полный бурдюк — раз в сутки), пробы для Маркшейдера, бочки для качалки.', 'Food for the Basilisk hatchling (a full waterskin once a day), samples for the Surveyor, barrels for the rig.'],
  look: ['Чёрная блестящая лужа на земле, 6–10 шагов в поперечнике, рядом две кляксы поменьше. Подойдёшь — из неё выползает Нафт 50 ур.', 'A black glossy pool on the ground, 6–10 steps across, with two smaller blots beside it. Come close and a level-50 Naft crawls out.'],
  pic: OIL_PIC,
  where: ['Только на материке Кагун, на дальнем юге. Больше всего пятен на серой мёртвой земле вокруг руин Кагуна. На других материках нефти нет.', 'Only on the Kagun mainland in the far south. Most pools lie on the dead grey land around the Kagun ruins. There is no oil on other mainlands.'],
  route: [
    S('⛵', 'Путь на Кагун: паромом к Могильнику, дальше Лабиринт — одолей Царицу мокриц, и откроется выход на материк. Или своим судном: нужен Когг (верфь 3 ур.)', 'Getting to Kagun: ferry to the Barrow, then the Labyrinth — defeat the Woodlouse Queen to open the way to the mainland. Or sail your own ship: you need a Cog (shipyard lv 3)'),
    S('🌑', 'Иди к серой голой земле у руин Кагуна — там пятна чаще всего', 'Head for the bare grey land around the Kagun ruins — most pools are there'),
    S('🪄', 'Лоза-щуп Маркшейдера дрожит, когда пятно ближе 45 м', 'The Surveyor\'s dowsing rod trembles when a pool is within 45 m'),
    S('🛢️', 'Встань у пятна — внизу появится кнопка «Набрать нефти в бурдюк» (5 с, удар сбивает)', 'Stand by the pool — the “Fill the waterskin with oil” button appears (5 s, a hit interrupts)'),
    S('🏰', 'Вернись под свой купол и подойди к кормушке 🍼 — там отсчёт и кнопка «Покормить детёныша нефтью»', 'Return under your dome and walk up to the feeder 🍼 — the timer and the “Feed the hatchling oil” button are there'),   // FEEDER
  ],
  more: [['Бурдюк шьёт Портниха из простой шкуры.', 'The Tailor sews the waterskin from a plain pelt.'], ['С 10 ур. детёныш пьёт уже не из бурдюка, а бочку нефти и керосин с Нефтяного склада своей земли.', 'From level 10 the hatchling drinks a barrel of oil and kerosene from your land\'s Oil store instead of the waterskin.']] };
/** OIL-HELP: подсказка про нефть → ключ памятки (пусто — памятки нет). */
export function resHelpKeyOf(msg: string): string { return /нефт|нафт|бурдюк|\boil\b|naft|waterskin/i.test(msg) ? 'q:oil' : ''; }
INFO['i:crown'] = { ...INFO['w:crown']!, route: [S('💀', 'Кладбище на острове — скелеты', 'The island graveyard — skeletons'), ...INFO['w:crown']!.route.slice(1)] };

// Олег 14.10: «переводи сразу на все языки игры». Тексты пишутся парой ru/en, остальные языки — в таблице
// res-help-i18n.json: русская строка → { es, pt, zh, ja, ko, hi, id, vi, ar, tr }. Нет перевода — английский.
// С 14.10.2026 таблица (i18n-data/res-help.json) не вшита в main: в чанк языка попадает только его столбец — i18nTable('rh').
const tr2 = (r: string, e: string): string => { const l = currentLang(); return l === 'ru' ? r : l === 'en' ? e : i18nTable('rh')[r] ?? e; };
const L = (p: [string, string] | Step | ResInfo): string => (Array.isArray(p) ? tr2(p[0], p[1]) : tr2(p.ru, p.en));

let card: HTMLDivElement | null = null;
let cur = '';
let open = false;

function style(): void {
  if (document.getElementById('kg-rh-css')) return;
  const s = document.createElement('style');
  s.id = 'kg-rh-css';
  s.textContent = `
[data-res]{cursor:help}
[data-res].kg-rh{border-bottom:1px dashed rgba(255,211,107,.55);white-space:nowrap}
#kg-rh{position:fixed;z-index:200;left:50%;top:50%;transform:translate(-50%,-50%);width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 40px);overflow:auto;
  background:linear-gradient(180deg,rgba(38,26,10,.97),rgba(22,15,6,.97));border:1.5px solid #c9a24a;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.6);
  color:#fff3c4;font:500 13px/1.4 system-ui,sans-serif;padding:12px 12px 10px}
#kg-rh .rh-h{display:flex;align-items:center;gap:8px;font:800 16px system-ui,sans-serif;margin-bottom:6px}
#kg-rh .rh-ic{font-size:30px;line-height:1}
#kg-rh .rh-x{margin-left:auto;background:none;border:0;color:#fff3c4;font-size:18px;padding:2px 6px;cursor:pointer}
#kg-rh .rh-use{color:#d9c79a;font-size:12px;margin-bottom:6px}
#kg-rh .rh-look{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:12px;color:#e8d9b0}
#kg-rh .rh-look svg{flex:none;border-radius:8px;border:1px solid rgba(255,211,107,.35)}
#kg-rh .rh-look b{color:#ffe9a6}
#kg-rh .rh-w{background:rgba(255,211,107,.1);border:1px solid rgba(255,211,107,.35);border-radius:9px;padding:6px 8px}
#kg-rh .rh-more{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;margin-top:8px;padding:6px;border-radius:9px;
  border:1px solid #c9a24a;background:rgba(201,162,74,.16);color:#ffe28a;font:800 13px system-ui,sans-serif;cursor:pointer}
#kg-rh .rh-route{margin-top:8px;display:flex;flex-direction:column;align-items:stretch;gap:0}
#kg-rh .rh-st{display:flex;align-items:center;gap:9px;padding:7px 8px;border-radius:10px;background:rgba(0,0,0,.28);border:1px solid rgba(255,211,107,.25)}
#kg-rh .rh-st i{font-style:normal;font-size:24px;line-height:1;min-width:28px;text-align:center}
#kg-rh .rh-st b{font-weight:800;color:#ffe9a6;margin-right:2px}
#kg-rh .rh-ar{text-align:center;color:#c9a24a;font-size:16px;line-height:18px}
#kg-rh .rh-li{margin-top:6px;font-size:12px;color:#e8d9b0}
#kg-rt{position:fixed;z-index:201;pointer-events:none;max-width:240px;background:rgba(22,15,6,.96);border:1px solid #c9a24a;border-radius:9px;
  box-shadow:0 6px 18px rgba(0,0,0,.55);color:#fff3c4;font:500 12px/1.35 system-ui,sans-serif;padding:6px 9px}
#kg-rt b{color:#ffe9a6;font-weight:800}
#kg-rt i{font-style:normal;color:#c9a24a;font-size:11px}
`;
  document.head.appendChild(s);
}

function render(): void {
  const r = INFO[cur];
  if (!card || !r) return;
  const route = r.route.map((s, i) => `<div class="rh-st"><i>${s.ic}</i><span><b>${i + 1}.</b> ${L(s)}</span></div>`).join('<div class="rh-ar">⬇</div>');
  card.innerHTML = `<div class="rh-h"><span class="rh-ic">${r.ic}</span><span>${L(r)}</span><button class="rh-x" type="button" data-rh="x">✕</button></div>`
    + (r.use ? `<div class="rh-use">${L(r.use)}</div>` : '')
    + (r.look ? `<div class="rh-look">${r.pic || ''}<span>👁 <b>${tr2('Как выглядит', 'What it looks like')}:</b> ${L(r.look)}</span></div>` : '')   // OIL-HELP
    + `<div class="rh-w">📍 <b>${tr2('Где взять', 'Where to get')}:</b> ${L(r.where)}</div>`
    + `<button class="rh-more" type="button" data-rh="more">🗺 ${tr2('Куда идти и как', 'Where to go and how')} ${open ? '▴' : '▾'}</button>`
    + (open ? `<div class="rh-route">${route}</div>` + (r.more || []).map((m) => `<div class="rh-li">• ${L(m)}</div>`).join('') : '');
}

export function openResHelp(key: string): void {
  if (!INFO[key]) return;
  style();
  if (!card) {
    card = document.createElement('div');
    card.id = 'kg-rh';
    const stop = (e: Event): void => { e.stopPropagation(); };
    card.addEventListener('pointerdown', (e) => {
      stop(e);
      const b = (e.target as HTMLElement).closest('[data-rh]') as HTMLElement | null;
      if (!b) return;
      e.preventDefault();
      if (b.dataset.rh === 'x') closeResHelp();
      else { open = !open; render(); }
    });
    for (const ev of ['click', 'pointerup', 'touchstart', 'wheel']) card.addEventListener(ev, stop);
    document.body.appendChild(card);
  }
  if (cur !== key) open = false;
  cur = key;
  card.style.display = '';
  render();
}
export function closeResHelp(): void { if (card) card.style.display = 'none'; cur = ''; }

/** Подключить один раз: тап по любому [data-res] открывает памятку; тап мимо — закрывает. */
export function initResHelp(): void {
  if ((window as unknown as { __kgRh?: boolean }).__kgRh) return;
  (window as unknown as { __kgRh?: boolean }).__kgRh = true;
  let swallow = 0;
  document.addEventListener('pointerdown', (e) => {
    const el = (e.target as HTMLElement | null)?.closest?.('[data-res]') as HTMLElement | null;
    if (el && INFO[el.dataset.res || '']) {
      e.stopPropagation(); e.preventDefault();
      swallow = Date.now();
      openResHelp(el.dataset.res!);
      return;
    }
    if (card && card.style.display !== 'none' && !(e.target as HTMLElement | null)?.closest?.('#kg-rh')) closeResHelp();
  }, true);
  // Олег 14.10: «навожу на иконку — курсор с вопросом, а что за ресурс не видно». С мышью — подсказка у курсора.
  let tip: HTMLDivElement | null = null;
  let tipKey = '';
  const hideTip = (): void => { if (tip) tip.style.display = 'none'; tipKey = ''; };
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = (e.target as HTMLElement | null)?.closest?.('[data-res]') as HTMLElement | null;
    const key = el?.dataset.res || '';
    const r = INFO[key];
    if (!r || (card && card.style.display !== 'none')) { hideTip(); return; }
    style();
    if (!tip) { tip = document.createElement('div'); tip.id = 'kg-rt'; document.body.appendChild(tip); }
    if (tipKey !== key) {
      tipKey = key;
      tip.innerHTML = `<b>${r.ic} ${L(r)}</b><br>📍 ${L(r.where)}<br><i>${tr2('Нажми — подробнее', 'Click for details')}</i>`;
    }
    tip.style.display = '';
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, Math.min(e.clientX + 14, innerWidth - w - 4)) + 'px';
    tip.style.top = (e.clientY + 18 + h > innerHeight ? Math.max(4, e.clientY - h - 10) : e.clientY + 18) + 'px';
  }, true);
  document.addEventListener('pointerdown', hideTip, true);
  document.addEventListener('pointerleave', hideTip);
  // нажатие по значку внутри кнопки («Построить · 600 🪵») не должно нажимать саму кнопку
  document.addEventListener('click', (e) => {
    if (Date.now() - swallow < 800 && (e.target as HTMLElement | null)?.closest?.('[data-res]')) { e.stopPropagation(); e.preventDefault(); }
  }, true);
}
/** Значок ресурса с памяткой: <span data-res>🪵 600</span>. */
export function resTag(key: string, inner: string): string { return `<span class="kg-rh" data-res="${key}">${inner}</span>`; }
