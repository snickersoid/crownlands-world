import { ceOnPt } from './crown-econ';   // CE-PEG
import type { ModelKey } from './assets/models';
import { SPECIAL } from './systems/upgrades';
import { t } from './i18n';
import * as SG from './shop-grades';
import { craftSt } from './craft';   // HY-CRF 19.11   // SG-CORE 09.11: каталог грейдов (копия mp-server/shop-grades.mjs)


/**
 * Каталог оружия для «Оружейной» (магазин-витрина).
 * Это реальные оружейные модели, уже загруженные в игру (см. assets/models.ts),
 * которые можно предлагать игрокам как товар в слот оружия.
 * ЦЕНЫ НАМЕРЕННО НЕ ЗАДАНЫ — витрина для согласования ассортимента.
 */
/** Оружие со своей текстурой (Meshy): ТОП-«золото» его НЕ перекрашивает — остаётся только свечение. */
export const OWN_LOOK_WEAPONS = new Set<ModelKey>(['bow-eldritch']);

export interface WeaponDef {
  id: string;
  name: string;
  icon: string;            // эмодзи-иконка для карточки
  model: ModelKey;         // 3D-модель оружия в игре
  classId: string;         // герой класса (heroes.ts id), для которого это оружие «родное»
  className: string;       // отображаемое имя класса
  blurb: string;
  golden?: boolean;        // ТОП-награда: при надевании оружие светится огненно-золотым
  price?: number;          // цена в Gold (Crownville). undefined = цена не задана
  /** на СТЕЙДЖЕ выдаётся бесплатно (тест), на проде — за price. */
  stageFree?: boolean;
  hy?: boolean;             // hydra 30.10: вещь HydraNFT: только из кошелька, в Оружейной не продаётся
}

/**
 * Формат ценника для карточек магазина.
 * ≥1 млн → «10 млн»; меньше → «10 000» (за игру для скилов).
 */
export function priceLabel(price: number): string {
  if (price >= 1_000_000) {
    const m = price / 1_000_000;
    return t('w.priceMln', { n: Number.isInteger(m) ? m : m.toFixed(1) });
  }
  return price.toLocaleString('ru-RU');
}

export const WEAPONS: WeaponDef[] = [
  {
    id: 'sword',
    name: t('w.sword.name'),
    icon: '⚔️',
    model: 'sword',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.sword.blurb'),
    price: 10000000,
  },
  {
    id: 'axe',
    name: t('w.axe.name'),
    icon: '🪓',
    model: 'axe',
    classId: 'paladin',
    className: t('w.cls-barbarian'),
    blurb: t('w.axe.blurb'),
    price: 10000000,
  },
  {
    id: 'bow',
    name: t('w.bow.name'),
    icon: '🏹',
    model: 'bow-forest' as ModelKey,   // Олег 11.11: вместо мультяшного KayKit-лука — наш 3D-лук (Wooden Recurve Bow)
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.bow.blurb'),
    price: 10000000,
  },
  // СТЕЙДЖ (задача Олега 2026-09-28): скачанный 3D-лук «Wooden Recurve Bow» (Meshy LFrHSA).
  // Купил и надел в инвентаре → лук в ЛЕВОМ кулаке Стража/Берегини (в оружейной и в бою).
  // Олег 28.09: в продаже и на ПРОДЕ; карточка — только наше 3D-превью (без эмодзи-заглушки);
  // на СТЕЙДЖЕ покупается бесплатно (stageFree).
  {
    id: 'bowforest',
    name: t('w.bowforest.name'),
    icon: '',
    model: 'bow-forest-g' as ModelKey,   // BOW-G 14.11: свой цвет
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.bowforest.blurb'),
    price: 10000000,
    stageFree: true,
  },
  {
    id: 'staff',
    name: t('w.staff.name'),
    icon: '🔮',
    model: 'staff',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.staff.blurb'),
    price: 10000000,
  },
  // --- Новый арсенал (докачанные модели KayKit) ---
  {
    id: 'sword2h',
    name: t('w.sword2h.name'),
    icon: '🗡️',
    model: 'sword2h',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.sword2h.blurb'),
    price: 30000000,
  },
  {
    id: 'shield',
    name: t('w.shield.name'),
    icon: '🛡️',
    model: 'shield',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.shield.blurb'),
    price: 18000000,
  },
  {
    id: 'axe2h',
    name: t('w.axe2h.name'),
    icon: '🪓',
    model: 'axe2h',
    classId: 'paladin',
    className: t('w.cls-barbarian'),
    blurb: t('w.axe2h.blurb'),
    price: 30000000,
  },
  {
    id: 'crossbow',
    name: t('w.crossbow.name'),
    icon: '🎯',
    model: 'crossbow',
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.crossbow.blurb'),
    price: 35000000,
  },
  {
    id: 'dagger',
    name: t('w.dagger.name'),
    icon: '🔪',
    model: 'dagger',
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.dagger.blurb'),
    price: 25000000,
  },
  {
    id: 'wand',
    name: t('w.wand.name'),
    icon: '✨',
    model: 'wand',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.wand.blurb'),
    price: 20000000,
  },
  {
    id: 'spellbook',
    name: t('w.spellbook.name'),
    icon: '📖',
    model: 'spellbook',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.spellbook.blurb'),
    price: 28000000,
  },
  {
    id: 'staff2',
    name: t('w.staff2.name'),
    icon: '🪄',
    model: 'staff2',
    classId: 'mage',
    className: t('w.cls-mage'),
    blurb: t('w.staff2.blurb'),
    price: 35000000,
  },
  // --- ТОП-награды турнира (огненно-золотые, выдаются вручную победителям) ---
  {
    id: 'topsword',
    name: t('w.topsword.name'),
    icon: '🌟',
    model: 'sword2h',
    classId: 'knight',
    className: t('w.cls-knight'),
    blurb: t('w.topsword.blurb'),
    price: 500000000,
    golden: true,
  },
  {
    id: 'topbow',
    name: t('w.topbow.name'),
    icon: '🌟',
    // СТЕЙДЖ (Дрон 03.10): вместо KayKit-лука — «Eldritch Longbow» (Meshy), в родной расцветке.
    model: ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/lands-mp/' ? 'bow-eldritch' : 'bow',
    classId: 'archer',
    className: t('w.cls-archer'),
    blurb: t('w.topbow.blurb'),
    price: 500000000,
    golden: true,
  },
];

/** Оружие, «родное» для героя (по классу). */
export function weaponForHero(heroId: string): WeaponDef | undefined {
  return WEAPONS.find((w) => w.classId === heroId);
}

/**
 * Скилы как товар для «Оружейной».
 * Каталог строится из классовых спец-прокачек (systems/upgrades.ts SPECIAL) —
 * тех самых способностей, что выпадают при лвл-апе. Здесь они выставлены
 * витриной по классам (цены/покупка — следующий этап, как и у оружия).
 */
export interface SkillDef {
  id: string;
  name: string;
  icon: string;
  classId: string;
  className: string;
  blurb: string;
  price?: number;          // цена в Gold за скил на ОДНУ игру
}

/** Цена скила: разовая покупка на одну игру. */
export const SKILL_PRICE = 10_000;

const CLASS_NAMES: Record<string, string> = {
  knight: t('w.cls-knight'),
  paladin: t('w.cls-barbarian'),
  archer: t('w.cls-archer'),
  mage: t('w.cls-mage'),
};

export const SKILLS: SkillDef[] = Object.entries(SPECIAL).flatMap(([classId, ups]) =>
  ups.map((u) => ({
    id: u.id,
    name: u.title,
    icon: u.icon,
    classId,
    className: CLASS_NAMES[classId] ?? classId,
    blurb: u.description,
    price: SKILL_PRICE,
  })),
);

/** Скилы, «родные» для героя (по классу). */
export function skillsForHero(heroId: string): SkillDef[] {
  return SKILLS.filter((s) => s.classId === heroId);
}

/**
 * Скины (косметика) как товар для «Оружейной».
 * Это реальные образы-текстуры из библиотеки KayKit Adventurers
 * (assets/kaykit/adv/*_texture.png), уже лежащие в public/ — их можно
 * надеть на риг любого класса как альтернативный внешний вид.
 * `tex` — файл текстуры в библиотеке (пруф, что скин реально есть).
 * ЦЕНЫ НАМЕРЕННО НЕ ЗАДАНЫ — витрина для согласования ассортимента.
 */
export interface SkinDef {
  id: string;
  name: string;
  icon: string;
  classId: string;         // герой класса, для которого этот образ «родной»
  className: string;
  blurb: string;
  tex: string;             // путь к текстуре образа в библиотеке ('' — если у модели своя вшитая расцветка)
  model?: ModelKey;        // боевая 3D-модель образа (в бою/для превью, если нет previewModel)
  price?: number;          // цена в Gold (Crownville). undefined = цена не задана
  // --- Расширенный «скин-облик» со своей 3D-моделью (напр. Страж Леса): скин может
  //     переопределять модель/риг/оружие героя. Пусто у обычных текстур-скинов. ---
  previewModel?: ModelKey; // СТАТИЧНАЯ модель для оружейной/экрана выбора (боевая = model)
  scale?: number;          // масштаб модели скина, если отличается от героя
  weapon?: ModelKey;       // оружие в руке для этого облика
  weaponHand?: 'left' | 'right';
  weaponScale?: number;
  weaponRot?: [number, number, number];
  archerRig?: boolean;     // процедурная поза стрельбы из лука (Страж Леса)
  noTint?: boolean;        // не накладывать классовую тонировку (у меша своя расцветка)
  anyClass?: boolean;      // Дрон 02.10 (стейдж): облик-скин надевается на тело любого класса
  weaponRotBy?: Record<string, [number, number, number]>;   // хват оружия по классу героя (у облика свой скелет кисти)
}

export const SKINS: SkinDef[] = [
  // --- Рыцарь ---
  {
    id: 'skin-knight-steel', name: t('w.skin-knight-steel.name'), icon: '🛡️',
    classId: 'knight', className: t('w.cls-knight'), tex: 'assets/kaykit/adv/knight_texture.png',
    model: 'adv-knight',
    blurb: t('w.skin-knight-steel.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-knight-rogue', name: t('w.skin-knight-rogue.name'), icon: '🗡️',
    classId: 'knight', className: t('w.cls-knight'), tex: 'assets/kaykit/adv/rogue_texture.png',
    model: 'adv-rogue',
    blurb: t('w.skin-knight-rogue.blurb'),
    price: 6000000,
  },
  // --- Варвар ---
  {
    id: 'skin-barb-berserk', name: t('w.skin-barb-berserk.name'), icon: '🪓',
    classId: 'paladin', className: t('w.cls-barbarian'), tex: 'assets/kaykit/adv/barbarian_texture.png',
    model: 'adv-barbarian',
    blurb: t('w.skin-barb-berserk.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-barb-druid', name: t('w.skin-barb-druid.name'), icon: '🌿',
    classId: 'paladin', className: t('w.cls-barbarian'), tex: 'assets/kaykit/adv/druid_texture.png',
    blurb: t('w.skin-barb-druid.blurb'),
    price: 7000000,
  },
  // --- Лучник ---
  {
    // Страж Леса — премиум-облик лучника (кастомная 3D-модель, Meshy). Покупка ТОЛЬКО за
    // монету #Crown (Gold). В ОРУЖЕЙНОЙ/на экране выбора — СТАТИЧНЫЙ меш (стоит), в АРЕНЕ —
    // анимированный ригнутый меш с луком в левой руке; геймплей-числа = как у стокового лучника.
    id: 'skin-arch-forest', name: t('w.skin-arch-forest.name'), icon: '🌲',
    classId: 'archer', className: t('w.cls-archer'), tex: '',
    model: 'forest-warden-anim',      // бой: анимированный риг
    previewModel: 'forest-warden',    // оружейная: статичная модель
    blurb: t('w.skin-arch-forest.blurb'),
    price: 30000000,
    scale: 1.58,
    weapon: 'bow', weaponHand: 'left', weaponScale: 0.45, weaponRot: [90, 0, 180], // как на стейдже: Y=0 — плоскостью к камере, Z=180 рогами к телу (28.09)
    archerRig: true, noTint: true,
  },
  {
    // Берегиня Леса (Олег 28.09) — женский облик лучника, ПРОД-скин как Страж Леса: тот же
    // скелет/лук в левой руке/поза стрельбы; в оружейной статичная, в боях ригнутая; цена = Стражу.
    id: 'skin-arch-beregina', name: t('w.skin-arch-beregina.name'), icon: '🌿',
    classId: 'archer', className: t('w.cls-archer'), tex: '',
    model: 'beregina-anim',           // бой: анимированный риг
    previewModel: 'beregina',         // оружейная: статичная модель
    blurb: t('w.skin-arch-beregina.blurb'),
    price: 30000000,
    scale: 1.58,
    weapon: 'bow', weaponHand: 'left', weaponScale: 0.45, weaponRot: [90, 0, 180],
    archerRig: true, noTint: true,
  },
  {
    id: 'skin-arch-ranger', name: t('w.skin-arch-ranger.name'), icon: '🏹',
    classId: 'archer', className: t('w.cls-archer'), tex: 'assets/kaykit/adv/ranger_texture.png',
    model: 'adv-ranger',
    blurb: t('w.skin-arch-ranger.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-arch-druid', name: t('w.skin-arch-druid.name'), icon: '🌲',
    classId: 'archer', className: t('w.cls-archer'), tex: 'assets/kaykit/adv/druid_texture.png',
    blurb: t('w.skin-arch-druid.blurb'),
    price: 7000000,
  },
  // --- Маг ---
  {
    id: 'skin-mage-arch', name: t('w.skin-mage-arch.name'), icon: '🔮',
    classId: 'mage', className: t('w.cls-mage'), tex: 'assets/kaykit/adv/mage_texture.png',
    model: 'adv-mage',
    blurb: t('w.skin-mage-arch.blurb'),
    price: 5000000,
  },
  {
    id: 'skin-mage-druid', name: t('w.skin-mage-druid.name'), icon: '🍃',
    classId: 'mage', className: t('w.cls-mage'), tex: 'assets/kaykit/adv/druid_texture.png',
    blurb: t('w.skin-mage-druid.blurb'),
    price: 7000000,
  },
];

/** Скины, «родные» для героя (по классу). */
export function skinsForHero(heroId: string): SkinDef[] {
  return SKINS.filter((s) => s.classId === heroId);
}

/**
 * Броня (доспехи) как товар для «Оружейной».
 * В библиотеке KayKit НЕТ отдельных моделей брони (шлем/латы/поножи как
 * самостоятельные предметы) — броня «вшита» в модели персонажей submesh'ами
 * (Body/Helmet/Cape/…). Поэтому здесь выставлены реальные КОМПЛЕКТЫ брони по
 * классам — те самые бронированные модели, что уже загружены в игру
 * (assets/models.ts: adv-*), плюс круглый щит как отдельный защитный предмет.
 * Живое 3D-превью показывает реальную модель. Цены не заданы (витрина).
 */
export interface ArmorDef {
  id: string;
  name: string;
  icon: string;
  model: ModelKey;         // реальная 3D-модель брони/бронированного бойца
  classId: string;         // герой класса, для которого комплект «родной»
  className: string;
  blurb: string;
  fiery?: boolean;         // ТОП-награда: при надевании боец горит огненно-фиолетовым
  price?: number;          // цена в Gold (Crownville). undefined = цена не задана
  anyClass?: boolean;      // надевает любой герой (не только classId)
  back?: boolean;          // носится на спине: модель крепится к торсу поверх бойца
  hy?: boolean;            // hydra 30.10: вещь HydraNFT
}

const IS_STAGE_W = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/lands-mp/';

/** Дрон 10.10 (11, стейдж): убранное оружие → чем заменено у тех, кто его купил или носил. */
export const WPN_MOVED: Record<string, string> = IS_STAGE_W ? { sword: 'sword1h' } : {};   // hydra-obt 31.10: был sword2h — обычный меч становился мечом-реликтом
/** Дрон 10.10 (11, стейдж): луки и посохи — двуручные, щит с ними не надеть. Аргумент — модель оружия. */
export const noShieldWeapon = (model: string | null | undefined): boolean => IS_STAGE_W && !!model && (/bow|staff/.test(model) || model === 'axe2h');   // FORGE-SW 20.11 (Дрон: «со щитом — только праща или одноручное»): + секира
/** Дрон 10.10 (14, стейдж): двуручный меч и щит вместе не носят — надел щит, меч снимается (и наоборот). */
export const twoHandSwordWeapon = (model: string | null | undefined): boolean => IS_STAGE_W && (model === 'sword2h' || model === 'sword-steel' || model === 'sword-1h-xl');   // FORGE-SW 20.11: + двуручный меч Кузницы
/** Олег 23.10: щит на спине (щит Паладина) носится с любым оружием — запреты лука, посоха и двуручного меча его не касаются. */
/** Дрон 31.10: NFT-реликт щит (armor-paladin-shield) — исключение: с луком, посохом и двуручным мечом не носится, как обычный щит. */
/** FORGE-SW 20.11 (Дрон): щиты Кузницы — на спине, в бою в руке; как обычный щит, носятся только с одноручным оружием или пращой. */
export const CRF_SHIELD_IDS = new Set(['shield-round', 'shield-crown']);
/** NFT-LOCK 21.11 (Дрон: «NFT-меч и NFT-щит не должны слетать со слота»): NFT-щит снова на спине с любым оружием — лук, посох, двуручное его больше не снимают. */
export const backArmorId = (id: string | null | undefined): boolean => !!id && !CRF_SHIELD_IDS.has(id) && ARMORS.some((a) => a.id === id && a.back);

// Дрон 02.10 (СТЕЙДЖ): прежние герои — скины-облики, надеваемые на тело (Мужчина/Женщина) любого
// класса. Риг/хват/оружие остаются от класса (скелеты Meshy одинаковые), меняется только модель.
if (IS_STAGE_W) {
  for (const s of SKINS) if (s.id === 'skin-arch-forest' || s.id === 'skin-arch-beregina') s.anyClass = true;
  const look = (id: string, nameKey: string, icon: string, classId: string, cls: string, model: ModelKey, previewModel: ModelKey): SkinDef => ({
    id, name: t(nameKey), icon, classId, className: t(cls), tex: '', model, previewModel,
    blurb: t('w.skin-body.blurb'), price: 30000000, scale: 1.58, noTint: true, anyClass: true,
  });
  SKINS.push(
    look('skin-body-commander', 'h.knight.name_sc', '🛡️', 'knight', 'w.cls-knight', 'commander-anim', 'commander'),
    look('skin-body-crownguard', 'h.paladin.name_cg', '🪓', 'paladin', 'w.cls-barbarian', 'crown-guard-anim', 'crown-guard'),
    look('skin-body-regent', 'h.mage.name_mr', '🔮', 'mage', 'w.cls-mage', 'regent-anim', 'regent'),
    look('skin-body-witch', 'h.mage.name_f', '🧙', 'mage', 'w.cls-mage', 'witch-anim', 'witch'),
    // Дрон 08.10: «Король» (Meshy M3MkVH) — только набор короля, не продаётся. Родной риг Meshy (руки в стороны) →
    // свой хват по классам: пересчёт из BODY_WEAPON_ROT.m по плоскости ладони (на устройстве не сверено).
    { ...look('skin-king', 'k.sk_king', '👑', 'knight', 'w.cls-knight', 'king-anim', 'king-anim'), price: undefined, blurb: t('k.sk_king_b'),
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
    // Олег 13.10: «Воин» (Meshy z8ivMp) — только пак «Основатель», не продаётся. Тот же родной риг Meshy, что у короля → хват тот же.
    { ...look('skin-warrior', 'k.sk_king', '⚔️', 'knight', 'w.cls-knight', 'warrior-anim', 'warrior-anim'), name: 'Воин', price: undefined, blurb: 'Облик из стартер-пака «Основатель».',
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
    // Олег 13.10: облик пака «Всадник» (Meshy «The Assassin») — только этот пак. Хват оружия пока как у короля, на устройстве не сверен.
    { ...look('skin-rider', 'k.sk_king', '🧥', 'knight', 'w.cls-knight', 'rider-anim', 'rider-anim'), name: 'Всадник', price: undefined, blurb: 'Облик из стартер-пака «Всадник».',
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
    // Дрон 22.10: «Дух в мантии» (Meshy text-to-3d, риг Meshy как у «Всадника») — не продаётся, выдан Дрону (getOwned в game.ts).
    { ...look('skin-spirit', 'k.sk_king', '👻', 'knight', 'w.cls-knight', 'spirit-anim', 'spirit-anim'), name: 'Дух в мантии', price: undefined, blurb: 'Призрачный облик в тёмной мантии с капюшоном.',
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
    // WARLORD 23.11 (Дрон): «Полководец» (Meshy warlord) — не продаётся, выдан Дрону (getOwned в game.ts). Хват как у «Всадника».
    { ...look('skin-warlord', 'k.sk_king', '🪖', 'knight', 'w.cls-knight', 'warlord-anim', 'warlord-anim'), name: 'Полководец', price: undefined, blurb: 'Облик полководца в тяжёлых латах.',
weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
    // COSMIC 28.11 (Дрон: «Добавь этот скин в сумку мне @Artyr1901 @Alisandro5»): «Космический рыцарь» (Meshy Cosmic Knight) — не продаётся, выдан троим (ZBT_GRANT ниже). Хват как у «Полководца».
    { ...look('skin-cosmic', 'k.sk_king', '🌌', 'knight', 'w.cls-knight', 'cosmic-anim', 'cosmic-anim'), name: 'Космический рыцарь', price: undefined, blurb: 'Облик рыцаря в звёздных латах.',
      weaponRotBy: { knight: [-126, 24, -53], paladin: [-108, 19, -59], archer: [-43, -64, -84], mage: [-140, 50, 47] } },
  );
}

export const ARMORS: ArmorDef[] = [
  // СТЕЙДЖ (Олег 30.09): щит-рюкзак Паладина (Meshy 8tNGbj) — любой герой носит на спине.
  ...(IS_STAGE_W ? [{
    id: 'armor-paladin-shield', name: t('w.armor-paladin-shield.name'), icon: '🛡️',
    model: 'shield-paladin' as ModelKey, classId: 'any', className: t('w.cls-any'),
    blurb: t('w.armor-paladin-shield.blurb'),
    price: 10000000, anyClass: true, back: true,
  }] : []),
  // --- Рыцарь ---
  {
    id: 'armor-knight-plate', name: t('w.armor-knight-plate.name'), icon: '🛡️',
    model: 'adv-knight', classId: 'knight', className: t('w.cls-knight'),
    blurb: t('w.armor-knight-plate.blurb'),
    price: 20000000,
  },
  {
    id: 'armor-knight-shield', name: t('w.armor-knight-shield.name'), icon: '⛨',
    model: 'shield', classId: 'knight', className: t('w.cls-knight'),
    blurb: t('w.armor-knight-shield.blurb'),
    price: 10000000,
  },
  // --- Варвар ---
  {
    id: 'armor-barb-fur', name: t('w.armor-barb-fur.name'), icon: '🐻',
    model: 'adv-barbarian', classId: 'paladin', className: t('w.cls-barbarian'),
    blurb: t('w.armor-barb-fur.blurb'),
    price: 18000000,
  },
  // --- Лучник ---
  {
    id: 'armor-arch-ranger', name: t('w.armor-arch-ranger.name'), icon: '🏹',
    model: 'adv-ranger', classId: 'archer', className: t('w.cls-archer'),
    blurb: t('w.armor-arch-ranger.blurb'),
    price: 18000000,
  },
  {
    id: 'armor-arch-leather', name: t('w.armor-arch-leather.name'), icon: '🦊',
    model: 'adv-rogue', classId: 'archer', className: t('w.cls-archer'),
    blurb: t('w.armor-arch-leather.blurb'),
    price: 15000000,
  },
  // --- Маг ---
  {
    id: 'armor-mage-robe', name: t('w.armor-mage-robe.name'), icon: '🧙',
    model: 'adv-mage', classId: 'mage', className: t('w.cls-mage'),
    blurb: t('w.armor-mage-robe.blurb'),
    price: 20000000,
  },
  // --- ТОП-награды (огненно-фиолетовые, выдаются вручную) ---
  {
    id: 'toparmor-knight', name: t('w.toparmor-knight.name'), icon: '🔮',
    model: 'adv-knight', classId: 'knight', className: t('w.cls-knight'), fiery: true,
    blurb: t('w.toparmor-knight.blurb'),
    price: 500000000,
  },
  {
    id: 'toparmor-archer', name: t('w.toparmor-archer.name'), icon: '🔮',
    model: 'adv-ranger', classId: 'archer', className: t('w.cls-archer'), fiery: true,
    blurb: t('w.toparmor-archer.blurb'),
    price: 500000000,
  },
];

// Дрон 09.10 (СТЕЙДЖ): классов нет — есть только тело (Мужчина/Женщина) и скины-облики на нём.
// Комплекты брони убраны совсем: в «Щитах» остаются только щиты, их носит любой. Текстурные
// KayKit-скины классов на тело не ложатся — тоже убраны. Из описаний вычищены упоминания классов
// (у оружия это последняя фраза описания во всех языках).
if (IS_STAGE_W) {
  for (let i = ARMORS.length - 1; i >= 0; i--) {
    const a = ARMORS[i]!;
    if (a.back || a.model.startsWith('shield')) a.anyClass = true; else ARMORS.splice(i, 1);
  }
  for (let i = SKINS.length - 1; i >= 0; i--) {
    const s = SKINS[i]!;
    if (!s.anyClass) SKINS.splice(i, 1);
    else if (s.id === 'skin-arch-forest' || s.id === 'skin-arch-beregina') s.blurb = t('w.skin-body.blurb');
  }
  // Олег 14.10: «доспехи», которые подменяли героя старой KayKit-моделью (рыцарь, варвар, лучник, разбойник, маг), убраны — только модели Meshy
  for (let i = ARMORS.length - 1; i >= 0; i--) { const a = ARMORS[i]!; if (!a.back && String(a.model || '').startsWith('adv-')) ARMORS.splice(i, 1); }
  // Дрон 10.10 (11): NFT-меч один и он двуручный — одноручного меча в игре нет (у кого был, тому засчитан двуручный: WPN_MOVED).
  for (let i = WEAPONS.length - 1; i >= 0; i--) if (WPN_MOVED[WEAPONS[i]!.id]) WEAPONS.splice(i, 1);
  // Дрон 10.10 (16): стальной двуручный меч без своих эффектов — свечение дают только HydraNFT (ярусы WPN_FX).
  WEAPONS.splice(WEAPONS.findIndex((x) => x.id === 'sword2h') + 1, 0, {
    id: 'steelsword', name: t('w.steelsword.name'), icon: '', model: 'sword-steel', classId: 'knight',
    className: t('w.cls-knight'), blurb: t('w.steelsword.blurb'), price: 30000000, stageFree: true,
  });
  // Дрон 10.10 (17): новый одноручный меч — в одной руке, со щитом носить можно; своих эффектов нет (только ярусы HydraNFT).
  WEAPONS.splice(WEAPONS.findIndex((x) => x.id === 'steelsword') + 1, 0, {
    id: 'sword1h', name: t('w.sword1h.name'), icon: '', model: 'sword-1h', classId: 'knight',
    className: t('w.cls-knight'), blurb: t('w.sword1h.blurb'), price: 10000000, stageFree: true,
  });
  // Дрон 17.10: двуручный посох с кристаллом (Meshy). Магия, как у посоха; щит с ним не надеть (noShieldWeapon по «staff»).
  WEAPONS.splice(WEAPONS.findIndex((x) => x.id === 'staff2') + 1, 0, {
    id: 'staff-arcane', name: t('w.staffarc.name'), icon: '🔮', model: 'staff-arcane' as ModelKey, classId: 'mage',
    className: t('w.cls-mage'), blurb: t('w.staffarc.blurb'), price: 35000000,
  });
  // Олег 17.11: Факел Порядка — реликт Crownville 1.0. Не продаётся, выдаётся по tg id (ZBT_GRANT). В пещере Василиска
  // с ним в руке урон по лорду втрое меньше, а порталы пускают и в бою (torchOrderOn в kingdom-world).
  WEAPONS.push({ id: 'torch-order', name: t('w.torchord.name'), icon: '🔥', model: 'torch-order' as ModelKey, classId: 'knight', className: t('w.cls-knight'), blurb: t('w.torchord.blurb') });
  // CLUB4 18.11 (Дрон): дубинка — только из Мастерской (4 породы дерева), не продаётся; бьёт как одноручный меч (CRAFT_SG_AS в kingdom-world).
  WEAPONS.push({ id: 'club', name: t('w.club.name'), icon: '🏏', model: 'club' as ModelKey, classId: 'knight', className: t('w.cls-knight'), blurb: t('w.club.blurb') });
  // SLING 19.11 (Дрон): праща — только из Кожевни (4 вида кожи), не продаётся; одной рукой, бьёт как одноручный меч (CRAFT_SG_AS).
  WEAPONS.push({ id: 'sling', name: t('w.sling.name'), icon: '🪢', model: 'sling' as ModelKey, classId: 'knight', className: t('w.cls-knight'), blurb: t('w.sling.blurb') });
  // TOOLS-2711 (Дрон 27.11): рабочие инструменты — кирка, серп, топор дровосека; не продаются, одной рукой (CRAFT_SG_AS)
  WEAPONS.push(
    { id: 'tool-pickaxe', name: 'Кирка', icon: '⛏️', model: 'tool-pickaxe' as ModelKey, classId: 'knight', className: t('w.cls-knight'), blurb: 'Рабочая кирка: камень и руда.' },
    { id: 'tool-sickle', name: 'Серп', icon: '🌾', model: 'tool-sickle' as ModelKey, classId: 'knight', className: t('w.cls-knight'), blurb: 'Серп: жать хлеб и траву.' },
    { id: 'tool-axe', name: 'Топор дровосека', icon: '🪓', model: 'tool-axe' as ModelKey, classId: 'knight', className: t('w.cls-knight'), blurb: 'Рабочий топор: рубить лес.' },
  );
  // FORGE-SW 20.11 (Дрон): двуручный меч — только из Кузницы (4 металла), не продаётся; модель одноручного меча, только намного крупнее, держат двумя руками; бьёт как стальной двуручный (CRAFT_SG_AS).
  WEAPONS.push({ id: 'csword2h', name: 'Двуручный меч', icon: '⚔️', model: 'sword-1h-xl' as ModelKey, classId: 'knight', className: t('w.cls-knight'), blurb: 'Выкован в Кузнице. Двуручный: со щитом не носится.' });
  // hydra 30.10: оружие и щит HydraNFT. Цены нет: выдаёт только hydraItems(), на полках Оружейной не показываются.
  WEAPONS.push(
    { id: 'hy-scepter', name: t('w.hyc.scepter'), icon: '🪄', model: 'hydra-wand' as ModelKey, classId: 'mage', className: t('w.cls-mage'), blurb: t('w.hyc.blurb'), hy: true },   // HY-CRF 19.11: Державный набор из Кузницы
    { id: 'hy-staff', name: t('w.hyc.staff'), icon: '🦯', model: 'hydra-staff' as ModelKey, classId: 'mage', className: t('w.cls-mage'), blurb: t('w.hyc.blurb'), hy: true },
  );
  // FORGE-SW 20.11 (Дрон): круглый и Державный щиты — только из Кузницы (4 металла), дают защиту по металлу (kingdom-world CRF_SH_DEF); со щитом — только одноручное оружие или праща
  ARMORS.push({ id: 'shield-round', name: 'Круглый щит', icon: '🛡️', model: 'shield-rnd' as ModelKey, classId: 'any', className: t('w.cls-any'), blurb: 'Выкован в Кузнице. Даёт защиту; носится только с одноручным оружием или пращой.', anyClass: true, back: true });
  ARMORS.push({ id: 'shield-crown', name: 'Державный щит', icon: '🛡️', model: 'shield-crown' as ModelKey, classId: 'any', className: t('w.cls-any'), blurb: 'Выкован в Кузнице. Даёт защиту; носится только с одноручным оружием или пращой.', anyClass: true, back: true });
  ARMORS.push({ id: 'hy-shield', name: t('w.hyc.shield'), icon: '🛡️', model: 'shield-hydra' as ModelKey, classId: 'any', className: t('w.cls-any'), blurb: t('w.hyc.blurb'), anyClass: true, back: true, hy: true });
  const CLS_BLURB = new Set(['sword', 'axe', 'bow', 'staff', 'sword2h', 'shield', 'staff2', 'topsword', 'topbow']);   // Дрон 13.10: оружие плюсов не даёт — у ТОП-оружия строка с процентами убрана
  for (const w of WEAPONS) {
    if (!CLS_BLURB.has(w.id)) continue;
    const parts = w.blurb.split(/(?<=[.。।!])\s*/).filter(Boolean);
    if (parts.length > 1) w.blurb = parts.slice(0, -1).join(' ');
  }
}

/** Броня, «родная» для героя (по классу). */
export function armorsForHero(heroId: string): ArmorDef[] {
  return ARMORS.filter((a) => a.classId === heroId || a.anyClass);
}

/**
 * Дрон 05.10 (стейдж): облики питомца (ишака) Открытого мира — раздел «Питомец» оружейной.
 * `skin` — значение surv:kw-gear.skin (null — ишак по умолчанию, всегда свой); `basil` — облик-карточка
 * Василиска: не продаётся, даётся за Ратушу 5 ур. Купленное лежит в surv:owned по id, как всё в оружейной.
 * Имена/описания — ключи i18n (k.json).
 */
export interface PetSkinDef {
  id: string;
  skin: 'stallion' | 'royal' | 'king' | 'spirit' | null;
  basil?: boolean;
  icon: string;
  nameKey: string;
  blurbKey: string;
  model: ModelKey;
  price?: number;
}
export const PET_SKINS: PetSkinDef[] = [
  { id: 'petskin-donkey', skin: null, icon: '🐎', nameKey: 'k.hs_default', blurbKey: 'k.ps_donkey_b', model: 'pet-donkey' },
  { id: 'petskin-stallion', skin: 'stallion', icon: '🐴', nameKey: 'k.ps_stallion', blurbKey: 'k.ps_stallion_b', model: 'pet-stallion', price: 5_000_000 },
  { id: 'petskin-royal', skin: 'royal', icon: '🏇', nameKey: 'k.ps_royal', blurbKey: 'k.ps_royal_b', model: 'pet-royal', price: 7_000_000 },
  { id: 'petskin-king', skin: 'king', icon: '👑', nameKey: 'k.ps_king', blurbKey: 'k.ps_king_b', model: 'pet-king' },   // только набор короля
  { id: 'petskin-spirit', skin: 'spirit', icon: '👻', nameKey: 'k.ps_spirit', blurbKey: 'k.ps_spirit_b', model: 'pet-spirit' },   // Дрон 23.10: к облику «Дух в мантии», выдан Дрону, не продаётся
  { id: 'petskin-basilisk', skin: null, basil: true, icon: '🐉', nameKey: 'k.basil', blurbKey: 'k.ps_basil_b', model: 'pet-basilisk' },
];

/**
 * Дрон 08.10 (стейдж): набор короля с пресейла. Оружейная короля, конь короля и облик «Король» доступны только его
 * покупателям. Пресейл идёт в другом проекте (@NewCrownLandsBot), поэтому список — по Telegram id, как ТОП-оружие:
 * новый покупатель = id сюда.
 */
// Владелец 21.10.2026: ZOT3RI (1857871430) получил все четыре пака во временное пользование, в долг до 30.10.2026.
// Сервер отдаёт ему старший пак (king: /root/work/zbt/loans.json на 46 → mp-data/zbt-players.json), по этому списку открыты и облики младших паков.
// Сервер перестал отдавать пак — облики снова закрыты, вещи займа снимаются (kingdom-world.ts, loanRevoke).
export const LOAN_ALL_PACKS = new Set<string>(['1857871430']);
export const loanAllPacks = (): boolean => { try { const w = window as unknown as { __zbtPack?: string | null; Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }; return w.__zbtPack === 'king' && LOAN_ALL_PACKS.has(String(w.Telegram?.WebApp?.initDataUnsafe?.user?.id || '')); } catch { return false; } };
// Олег 24.10: паки складываются — облик любого купленного пака открыт (сервер отдаёт все паки в window.__zbtPacks).
const hasPackBought = (p: string): boolean => { try { const w = window as unknown as { __zbtPack?: string | null; __zbtPacks?: string[] }; return w.__zbtPack === p || (Array.isArray(w.__zbtPacks) && w.__zbtPacks.includes(p)); } catch { return false; } };
// Дрон 31.10: после обнуления на старте игры у разработчиков нет привилегий — только купленное. Включается VITE_NO_DEV=1 (docker-compose.yml).
const NO_DEV = (import.meta as unknown as { env?: { VITE_NO_DEV?: string } }).env?.VITE_NO_DEV === '1';
export const KING_PACK_IDS = new Set<string>(NO_DEV ? [] : ['446223925', '<ADMIN_TG_ID>']);   // Дрон, Олег (12.10 — тест пака на стейдже)
export const KING_PACK_ITEMS = new Set<string>(['room-king', 'petskin-king', 'skin-king']);
// CE-PACKSHOP (Claude 03.11.2026, решение команды): всё, что было в паках пресейла, продаётся за CROWN отдельно поштучно, но дороже пака.
// Цена = доля пака в GRAM x 1000 CROWN за GRAM x 1,5. Доля = GRAM пака / число строк его состава (Всадник 12/3 = 4, Основатель 40/6 = 6,67, Король 120/9 = 13,33 GRAM).
// Значения в центах CROWN (1 = 0,01 CROWN): 6000 / 10000 / 20000 CROWN. Реликты не продаются. Работает только в режиме CROWN (game.ts packShopOn).
export const PACK_SHOP_C: Record<string, number> = { 'petskin-stallion': 2400000, 'skin-rider': 2400000, 'petskin-royal': 8000000, 'skin-warrior': 8000000, 'petskin-king': 24000000, 'skin-king': 24000000, 'room-king': 24000000 };   // SG-CORE 09.11 (DESIGN §5): 2× цены всего пака, GRAM × 100 000
export const packShopPrice = (id: string): number | undefined => PACK_SHOP_C[id];
/** Куплено в магазине за CROWN (surv:kw-bought): такое не снимается и не закрыто «только для пака». */
export const kwBoughtHas = (id: string): boolean => { try { const b = JSON.parse(localStorage.getItem('surv:kw-bought') || '[]'); return Array.isArray(b) && b.includes(id); } catch { return false; } };
export function hasKingPack(): boolean {
  try { if ((window as unknown as { __zbtPack?: string | null }).__zbtPack === 'king') return true; } catch { /* */ }   // купил пак «Король» в боте
  try { return KING_PACK_IDS.has(String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || '')); } catch { return false; }
}
/** Предмет из набора короля, а набора у игрока нет. */
/** Облик воина — только у купивших пак «Основатель» (список сервера либо Алексей, у которого он куплен). */
export function hasFounderPack(): boolean {
  try {
    if (hasPackBought('founder') || loanAllPacks()) return true;
    return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || '') === '<ADMIN_TG_ID>';
  } catch { return false; }
}
/** Олег 13.10: реликтовые NFT Crownville 1.0 видны и в Новых Землях — у кого меч-реликт, у того двуручный NFT-меч,
 *  у кого щит-реликт — щит. Кто чем владеет, отдаёт сервер (mp-data/zbt-relics.json → /kingdoms/access → window.__zbtRelic). */
/** hydra3 30.10, ОБТ: true — реликты (NFT-меч и NFT-щит) только у владельцев в К1.0: в Оружейной пометка вместо цены, купленное снимается. */
export const RELIC_SHOP_LOCK = true;
export const RELIC_IDS = ['sword2h', 'armor-paladin-shield'];
/** Олег 03.11: Светоносный клинок (ТОП-награда турнира) — реликт, в магазине не продаётся; у кого есть, остаётся. */
export const NO_SALE_IDS = ['topsword'];
export const relicOnly = (id: string): boolean => (RELIC_SHOP_LOCK && RELIC_IDS.includes(id)) || NO_SALE_IDS.includes(id);
/** Дрон 09.11: щит-реликт снова носится на герое (броня, блок, жизни) и при этом у хозяина дверь склада и ворота забора держат ×3 HP (raid.mjs hpK); значок щита на воротах остаётся. */
export const DOOR_SHIELD = 'armor-paladin-shield';
export const doorShieldMine = (): boolean => relicItems().includes(DOOR_SHIELD);
/** ОБТ: отобрать у getOwned реликты, которых нет в relicItems(). */
export const relicStrip = (o: Set<string>): Set<string> => { if (RELIC_SHOP_LOCK) { const r = relicItems(); for (const id of RELIC_IDS) if (!r.includes(id)) o.delete(id); if (!r.includes('torch-order')) o.delete('torch-order'); } return o; };   // TORCH1 23.11: Факел — только у держателя
/** Реликт больше не свой (продан, сдан, выставлен): при входе снимается с героя и из surv:owned. Зовётся только при ответе сервера. */
export function relicPrune(): void {
  if (!RELIC_SHOP_LOCK) return;
  try {
    const r = relicItems(), drop = RELIC_IDS.filter((id) => !r.includes(id));
    if (!drop.length) return;
    const own = JSON.parse(localStorage.getItem('surv:owned') || '[]');
    if (Array.isArray(own) && own.some((x: string) => drop.includes(x))) localStorage.setItem('surv:owned', JSON.stringify(own.filter((x: string) => !drop.includes(x))));
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (!k.startsWith('surv:equip:')) continue;
      const e = JSON.parse(localStorage.getItem(k) || 'null');
      if (!e || typeof e !== 'object') continue;
      let ch = false;
      for (const s of ['weapon', 'armor']) if (drop.includes(e[s])) { delete e[s]; ch = true; }
      if (ch) localStorage.setItem(k, JSON.stringify(e));
    }
  } catch { /* */ }
}
export const relicItems = (): string[] => {
  try {
    const r = (window as unknown as { __zbtRelic?: string[] }).__zbtRelic || [];
    return [...(r.includes('sword') ? ['sword2h'] : []), ...(r.includes('shield') ? ['armor-paladin-shield'] : []), ...(r.includes('torch') ? ['torch-order'] : [])];   // Олег 17.11: Факел Порядка — у держателя в К1.0
  } catch { return []; }
};
/** NFT-SW 19.11 (Дрон: «меч Гидра NFT теперь скин: одевается только в окно NFT, в руках не появляется, даёт свои плюсы; в руки — другое оружие»).
 *  Флаг surv:kw-nftsw = '1' — меч-реликт в окне 🐉 NFT над героем; бонусы меча (kingdom-world nftSwordOn) идут от флага, а не от оружия в руке. */
export const NFT_SW_KEY = 'surv:kw-nftsw';
export const nftSwIn = (): boolean => { try { return relicItems().includes('sword2h'); } catch { return false; } };   // NFT-LOCK 21.11 (Дрон): NFT-меч всегда в окне NFT, пока он у игрока в К1.0; флаг не снимает
export const nftSwSet = (on: boolean): void => { try { localStorage.setItem(NFT_SW_KEY, on ? '1' : '0'); } catch { /* */ } };   // NFT-SW2 20.11: снят — '0' (ключ синхронизируется, raid.mjs ждёт '1')
/** Один раз: меч-реликт, который был в руках, переезжает из рук в окно NFT. Зовётся при ответе сервера (relicItems уже известны). */
export function nftSwMigrate(): void {
  try {
    if (!relicItems().includes('sword2h')) return;
    if (localStorage.getItem(NFT_SW_KEY) !== '1') nftSwSet(true);   // NFT-LOCK 21.11: и снятый ('0') возвращается (raid.mjs ждёт '1')   // NFT-SW2 20.11 (жалоба AnykeyAM «меч двуручный пропал»): флага нет (другое устройство, чистка кэша) — меч-реликт снова в окне NFT
    if (localStorage.getItem('surv:kw-nftsw-mig')) return;
    let moved = false;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (!k.startsWith('surv:equip:')) continue;
      const e = JSON.parse(localStorage.getItem(k) || 'null');
      if (e && typeof e === 'object' && e.weapon === 'sword2h') { delete e.weapon; localStorage.setItem(k, JSON.stringify(e)); moved = true; }
    }
    if (moved) nftSwSet(true);
    localStorage.setItem('surv:kw-nftsw-mig', '1');
  } catch { /* */ }
}
// ══ hydra 30.10: вещи HydraNFT ══
// Сервер: mp-data/hydra-items.json → /kingdoms/access (hy: счётчики по типам, hyN: всего NFT) → window.__zbtHydra / __zbtHyN.
/** ОБТ 31.10 20:00: true — кошелёк читается у всех. false — только у тестеров ниже (patch-obt.py). */
export const HYDRA_GEAR_ALL = true;
const HYDRA_TESTERS = new Set<string>(['<ADMIN_TG_ID>', '446223925', '9000000001', '9000000002', '9000000011', '9000000012', '9000000013']);   // Олег, Дрон и роботы песочницы
export const hydraGearOn = (): boolean => IS_STAGE_W && (HYDRA_GEAR_ALL || HYDRA_TESTERS.has(myTg()));
export const HYDRA_TYPES = ['crown', 'scepter', 'staff', 'shield', 'breastplate', 'cloak', 'boots', 'amulet', 'ring', 'seal', 'tome', 'aura'] as const;
export type HydraType = typeof HYDRA_TYPES[number];
/** Слот снаряжения, модель, значок, название с карточки NFT, короткое имя ряда в сумке, описание. */
export const HYDRA_DEF: Record<HydraType, { slot: string; model: string; ic: string; name: string; short: string; blurb: string }> = {
  crown: { slot: 'helm', model: 'helm-valor', ic: '👑', name: 'Crown of Valor', short: 'Crown', blurb: 'k.hy_d_crown' },
  scepter: { slot: 'weapon', model: 'hydra-wand', ic: '🪄', name: "King's Scepter", short: 'Scepter', blurb: 'k.hy_d_weapon' },
  staff: { slot: 'weapon', model: 'hydra-staff', ic: '🦯', name: "Steward's Staff", short: 'Staff', blurb: 'k.hy_d_weapon' },
  shield: { slot: 'armor', model: 'shield-hydra', ic: '🛡️', name: 'Shield of the Crown', short: 'Shield', blurb: 'k.hy_d_shield' },
  breastplate: { slot: 'hy-body', model: 'hydra-breastplate', ic: '🦺', name: 'Royal Breastplate', short: 'Plate', blurb: 'k.hy_d_wear' },
  cloak: { slot: 'hy-cloak', model: 'hydra-cloak', ic: '🧥', name: 'Cloak of the Crown', short: 'Cloak', blurb: 'k.hy_d_wear' },
  boots: { slot: 'hy-boots', model: 'hydra-boots', ic: '🥾', name: 'Boots of the Crown', short: 'Boots', blurb: 'k.hy_d_wear' },
  amulet: { slot: 'hy-amulet', model: 'hydra-amulet', ic: '📿', name: 'Amulet of Kings', short: 'Amulet', blurb: 'k.hy_d_icon' },
  ring: { slot: 'hy-ring', model: 'hydra-ring', ic: '💍', name: 'Ring of Kings', short: 'Ring', blurb: 'k.hy_d_icon' },
  seal: { slot: 'hy-seal', model: 'hydra-seal', ic: '🔏', name: 'Seal of the Crown', short: 'Seal', blurb: 'k.hy_d_icon' },
  tome: { slot: 'hy-tome', model: 'hydra-tome', ic: '📕', name: 'Tome of Kings', short: 'Tome', blurb: 'k.hy_d_icon' },
  aura: { slot: 'hy-aura', model: 'hydra-aura', ic: '✨', name: 'Aura of the Crown', short: 'Aura', blurb: 'k.hy_d_icon' },
};
export const HYDRA_BAG_MAX = 10;   // подслотов в ряду типа: показ; бонус считается по всем NFT
export const HYDRA_ITEMS_OFF = true;   // HY-OFF 19.11 (Дрон): вещи и сеты HydraNFT убраны из игры (только крафт и лут); число NFT и его бонусы остаются
export const hydraCounts = (): Record<string, number> => {
  if (HYDRA_ITEMS_OFF || !hydraGearOn()) return {};
  const c = (window as unknown as { __zbtHydra?: Record<string, number> }).__zbtHydra;
  if (!c || typeof c !== 'object') return {};
  const w = hyWhNow(); if (!Object.keys(w).length) return c;   // HY-WH 11.11: что на складе — не в сумке (не надеть, сет не собрать)
  const o: Record<string, number> = {}; for (const k in c) o[k] = Math.max(0, (Number(c[k]) || 0) - (Number(w[k]) || 0));
  return o;
};
/** HY-WH 11.11 (Дрон): HydraNFT на складе { тип: шт } — из ответа сервера (sgGoods.hyWh). */
let hyWhC: Record<string, number> | null = null;
export const hyWhNow = (): Record<string, number> => { if (!hyWhC) { try { hyWhC = sgState().sgGoods.hyWh || {}; } catch { hyWhC = {}; } } return hyWhC; };
export const hydraOf = (ty: string): number => Math.max(0, Math.floor(Number(hydraCounts()[ty]) || 0));
/** Вещи каталога (оружие и щит) от NFT на кошельке: добавляются в getOwned, как relicItems(). */
/** HY-CRF 19.11 (Дрон): бывшие вещи HydraNFT теперь куются (Державный набор, kingdom-world.ts HY_CRF): есть выкованная в сумке (не на складе). */
export const hyCraftHas = (ty: string): boolean => craftSt().it.some((x) => !x.w && x.id === 'hy-' + ty);
export const hydraItems = (): string[] => (['scepter', 'staff', 'shield'] as const).filter((ty) => hydraOf(ty) > 0 || hyCraftHas(ty)).map((ty) => 'hy-' + ty);
export const HY_EQ_KEY = 'surv:kw-hy-eq';   // { on: надетые типы (тело, плащ, сапоги и ряд амулетов), sel: какой экземпляр типа выбран в ряду }
export type HyEq = { on: string[]; sel: Record<string, number> };
export const hyEqGet = (): HyEq => { try { const v = JSON.parse(localStorage.getItem(HY_EQ_KEY) || 'null'); if (v && typeof v === 'object') return { on: Array.isArray(v.on) ? v.on.map(String) : [], sel: v.sel && typeof v.sel === 'object' ? v.sel : {} }; } catch { /* */ } return { on: [], sel: {} }; };
export const hyEqSet = (e: HyEq): void => { try { localStorage.setItem(HY_EQ_KEY, JSON.stringify(e)); } catch { /* */ } };
/** Надетые на тело типы, которые ещё есть на кошельке. */
export const hydraWorn = (): string[] => hyEqGet().on.filter((ty) => hydraOf(ty) > 0 || hyCraftHas(ty));   // HY-CRF 19.11
/** NFT ушла с кошелька: при входе вещь снимается (тело, ряд амулетов, рука, спина; во всех сохранённых слотах героев). */
export function hydraPrune(): void {
  if (!IS_STAGE_W) return;
  try {
    const st = hyEqGet(), on = st.on.filter((ty) => hydraOf(ty) > 0 || hyCraftHas(ty));
    let ch = on.length !== st.on.length;
    for (const ty in st.sel) { const n = Math.min(HYDRA_BAG_MAX, hydraOf(ty)); if (!n) { delete st.sel[ty]; ch = true; } else if (Number(st.sel[ty]) >= n) { st.sel[ty] = n - 1; ch = true; } }
    if (ch) hyEqSet({ on, sel: st.sel });
    const own = new Set(hydraItems());
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (!k.startsWith('surv:equip:')) continue;
      const e = JSON.parse(localStorage.getItem(k) || 'null');
      if (!e || typeof e !== 'object') continue;
      let c2 = false;
      for (const s of ['weapon', 'armor']) if (String(e[s] || '').startsWith('hy-') && !own.has(e[s])) { delete e[s]; c2 = true; }
      if (c2) localStorage.setItem(k, JSON.stringify(e));
    }
  } catch { /* */ }
}
/** Дрон 13.10 (10): всем в ЗБТ со старта свои одноручный меч, лук и посох (без списков id: кто вошёл в мир, у того они есть). */
// Дрон 18.10: вещи отдельным игрокам ЗБТ по tg id (@jeybo1 — «Посох кристалла»).
const ZBT_GRANT: Record<string, string[]> = { '652614590': ['staff-arcane'], '446223925': [...(NO_DEV ? [] : ['petskin-spirit', 'skin-spirit']), 'skin-warlord', 'skin-cosmic'], '5185117212': ['skin-cosmic'], '6811251778': ['skin-cosmic'] };   // COSMIC 28.11 (Дрон: «Добавь этот скин в сумку мне @Artyr1901 @Alisandro5»): «Космический рыцарь» — Дрон, Артур (@Artyr1901, 5185117212), Alisandro (@Alisandro5, 6811251778)   // WARLORD-BAG 23.11 (Дрон: «не вижу новый скин в сумке»): «Полководец» и в меню мира, и при NO_DEV   // Дрон 23.10: призрачный конь духа и облик «Дух в мантии» (в меню мира свой getOwned)
// Дрон 02.11: пришедшим по реферальной ссылке Дрона — одноручный меч, лук и «Посох кристалла»; ишак — applyRefGift в kingdom-world.ts.
export const REF_GIFT: Record<string, string[]> = { '446223925': ['sword1h', 'bow', 'staff-arcane'] };
const refGift = (): string[] => { try { return REF_GIFT[String((window as unknown as { __zbtRef?: string | null }).__zbtRef || '')] || []; } catch { return []; } };
/** Олег 17.11: тестерам ветки «Огонь в куполе» — Факел Порядка (Олег, Дрон, Алексей). */
const TORCH_TEST = new Set<string>([]);   // TORCH1 23.11 (Олег: «Факел должен быть только у одного игрока»): тестерам больше не выдаётся, только держателю из zbt-torch.json
/** ZBT-TOSS 08.12 (Дрон: «Я же сказал это можно выкинуть»): стартовые вещи беты (меч, лук, посох, подарок по рефссылке) — не NFT, их можно выбросить; выброшенная больше не выдаётся сама (surv:kw-zbt-off). */
const ZBT_OFF_LS = 'surv:kw-zbt-off';
const zbtOff = (): string[] => { try { const v = JSON.parse(localStorage.getItem(ZBT_OFF_LS) || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
export const zbtOffAdd = (id: string): void => { const a = zbtOff(); if (!a.includes(id)) { a.push(id); try { localStorage.setItem(ZBT_OFF_LS, JSON.stringify(a)); } catch { /* */ } } };
export const zbtTossable = (id: string): boolean => IS_STAGE_W && (['sword1h', 'bow', 'staff'].includes(id) || refGift().includes(id)) && !(ZBT_GRANT[myTg()] || []).includes(id);
export const zbtItems = (): string[] => { if (!IS_STAGE_W) return []; const off = zbtOff(); return [...(['sword1h', 'bow', 'staff', ...refGift()].filter((id) => !off.includes(id))), ...(ZBT_GRANT[myTg()] || []), ...(TORCH_TEST.has(myTg()) ? ['torch-order'] : [])]; };   // ZBT-TOSS 08.12
/** Олег 15.10: «Хоз. товары» Оружейной — повозка и баннер. Продаются за Gold мира (op goods_buy в new-lands.mjs), Олегу и Дрону бесплатно. */
export const WAGON_ID = 'wagon';
export const BANNER_ID = 'banner';
export const CART2_ID = 'cart2';
export const CART3_ID = 'cart3';   // Олег 21.10 (вечер): телега 3 ур. (модель cart3.glb) — груз ×4, разработчикам бесплатно, как 2 ур.   // Олег 21.10: телега 2 ур. (Meshy Z66LEm) — как повозка, груз ×2; разработчикам бесплатно для теста, остальным неподъёмная цена
const CART2_FREE = new Set<string>([]);   // Дрон 03.11: разработчики платят как все (было владелец, Олег, Дрон)   // владелец, Олег, Дрон
export const WAGON_TESTERS = new Set<string>(['588645451']);   // Дрон 03.11: без Олега и Дрона   // Олег, Дрон; 588645451 (Олег 14.10, игрок ЗБТ) — повозка уже своя
const GOODS_FREE = new Set<string>([]);   // Дрон 03.11: было Олег, Дрон   // Олег, Дрон: все хозтовары бесплатно (тесты)
// Олег 21.10 (ночь): воробей-разведчик (Meshy ivWgpw) — 10 000 Gold игрокам ЗБТ, разработчикам бесплатная покупка. Орёл может съесть — тогда покупка пропадает.
export const SPARROW_ID = 'sparrow';
export const SPARROW_KEY = 'surv:kw-sparrow-v1';   // { eq: стоит в слоте, bx/by: где кнопка-глаз на экране }
// CE-PEG2: цена телег в МАГАЗИНЕ намеренно высокая (goods:cart2/3), в мире свои ключи world:cart2/3
export const GOODS_PRICE: Record<string, number> = { [WAGON_ID]: 125000, [BANNER_ID]: 75000, [CART2_ID]: 1000000000, [CART3_ID]: 3000000000, [SPARROW_ID]: 24000000 };   // SG-CORE 09.11: повозка 1.25, баннер 0.75, воробей 240 GRAM (2× пака Короля)   // CE-PACKSHOP: воробей из пака Короля, 20 000 CROWN (было 100)   // Gold мира (сервер решает сам, это для показа)
// Олег 26.10: купола — расходник (op dome_buy), «куплено» не бывает: каждая покупка продлевает защиту. Разработчикам бесплатно.
export const DOME_IDS = ['dome1', 'dome2', 'dome3'];
export const DOME_PRICE: Record<string, number> = { dome1: 10000, dome2: 19000, dome3: 27000 };   // SG-CORE 09.11: 0.10/0.19/0.27 GRAM
export const isDome = (id: string): boolean => DOME_IDS.includes(id);
// CE-PEG: якорные цены из таблицы GRAM (mp-data/crown-prices-gram.json, приходит с сервером в view.pt); нет ключа — цена из кода
{
  const g0 = { ...GOODS_PRICE }, d0 = { ...DOME_PRICE }, p0 = { ...PACK_SHOP_C };
  ceOnPt((pt) => {
    for (const k in g0) GOODS_PRICE[k] = pt['goods:' + k] || g0[k]!;
    for (const k in d0) DOME_PRICE[k] = pt['dome:' + k] || d0[k]!;
    for (const k in p0) PACK_SHOP_C[k] = pt['pack:' + k] || p0[k]!;
  });
}
export const GOODS_KEY = 'surv:kw-goods-v1';   // купленные хозтовары (кэш me.goods с сервера)
export const WAGON_KEY = 'surv:kw-wagon-v1';   // { eq: стоит в слоте, d/f: где стоит, hit: прицеплена, k/n: груз }
export const BANNER_KEY = 'surv:kw-banner-v1';   // { eq: стоит в слоте, t: надпись, u: ссылка t.me, a: угол места на краю участка }
export const BANNER_MAX = 60;
const myTg = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || ''); } catch { return ''; } };
export const goodsFree = (id?: string): boolean => (id === SPARROW_ID || isDome(id || '') ? CART2_FREE.has(myTg()) : GOODS_FREE.has(myTg())) || ((id === CART2_ID || id === CART3_ID) && CART2_FREE.has(myTg()));
export const goodsHas = (id: string): boolean => {
  if (isDome(id)) return false;
  if ((GOODS_FREE.has(myTg()) && id !== SPARROW_ID) || (id === WAGON_ID && WAGON_TESTERS.has(myTg())) || ((id === CART2_ID || id === CART3_ID) && CART2_FREE.has(myTg()))) return true;
  try { const v = JSON.parse(localStorage.getItem(GOODS_KEY) || '[]'); return Array.isArray(v) && v.includes(id); } catch { return false; }
};
export const setGoodsCache = (ids: unknown): void => { if (Array.isArray(ids)) try { localStorage.setItem(GOODS_KEY, JSON.stringify(ids.map(String))); } catch { /* */ } };
export const wagonTester = (): boolean => goodsHas(WAGON_ID);
/** Ссылка баннера: только Telegram. @имя, t.me/…, telegram.me/… → https://t.me/…; иначе ''. Та же проверка на сервере (kgBannerUrl). */
export const bannerUrl = (u: string): string => {
  let s = String(u || '').trim();
  if (/^@[A-Za-z0-9_]{4,64}$/.test(s)) s = 'https://t.me/' + s.slice(1);
  if (/^(t|telegram)\.me\//i.test(s)) s = 'https://' + s;
  s = s.replace(/^http:\/\//i, 'https://').replace(/^https:\/\/telegram\.me\//i, 'https://t.me/');
  return /^https:\/\/t\.me\/[A-Za-z0-9_+\-/?=&%.]{1,200}$/.test(s) ? s : '';
};
const hasRiderPack = (): boolean => { try { return hasPackBought('rider') || loanAllPacks(); } catch { return false; } };
export const kingLocked = (id: string): boolean => !kwBoughtHas(id) && ((KING_PACK_ITEMS.has(id) && !hasKingPack()) || (id === 'skin-warrior' && !hasFounderPack()) || (id === 'skin-rider' && !hasRiderPack()));   // CE-PACKSHOP: купленное за CROWN открыто

// ═══ SG-CORE 09.11 (Джарвис): грейдовое оружие E1…A10 — каталог и состояние игрока ═══
// Каталог — ./shop-grades (копия mp-server/shop-grades.mjs, tools/sync-grades.sh). Сервер — судья: владение, надетое, цены (/nl/me).
// Состояние с сервера кэшируется в localStorage 'surv:kw-arms' (setSgCache зовут nlPost в game.ts и new-lands.ts).
export { SG };
export const SG_KEY = 'surv:kw-arms';
export type SgArm = { t: number; c: number; src: string; eng?: string; from?: string; en?: number; was?: string; wh?: number };   // SCROLL 11.11: wh — на складе
export type SgState = {
  arms: Record<string, SgArm>;
  armsEq: { w: string | null; b: string | null; skin: string | null; armor: string | null };
  sgGoods: { n: Record<string, number>; buf: Record<string, number>; own: string[]; eq: Record<string, string>; bp?: Record<string, number>; bpWh?: Record<string, number>; gw?: string[]; hyWh?: Record<string, number>; ge?: Record<string, number> };   // HY-WH 11.11: HydraNFT на складе   // GEAR-WH 11.11: gw — обычные вещи на складе   // ENCH 10.11: bp — свитки (были чертежи); SCROLL 11.11: bpWh — на складе
  sgSet: { active: string | null; buff: Record<string, number> | null; list: { id: string; have: number; total: number; missing: string[]; ok: boolean }[] } | null;
  grades: Record<string, unknown> | null;
};
const SG_EMPTY = (): SgState => ({ arms: {}, armsEq: { w: null, b: null, skin: null, armor: null }, sgGoods: { n: {}, buf: {}, own: [], eq: {} }, sgSet: null, grades: null });
/** Состояние грейдов игрока из кэша (последний ответ /nl/me или /nl/act). */
export const sgState = (): SgState => {
  // ITEMS-2011 20.11 (Дрон: «убери из игры заточки»): уровни заточки (ge) и свитки (bp, bpWh) не показываются и не действуют
  try { const v = JSON.parse(localStorage.getItem(SG_KEY) || 'null'); if (v && typeof v === 'object' && v.arms) { const s = { ...SG_EMPTY(), ...v } as SgState; s.sgGoods = { ...SG_EMPTY().sgGoods, ...(s.sgGoods || {}), ge: {}, bp: {}, bpWh: {} }; return s; } } catch { /* */ }
  return SG_EMPTY();
};
/** Сохранить состояние из ответа сервера (j.me) и применить перекрытия каталога (me.grades). */
export const setSgCache = (me: unknown): void => {
  try { const mv = (me as { merch?: unknown } | null)?.merch; if (mv && typeof mv === 'object') { const was = localStorage.getItem('sg:merch'); const nv = JSON.stringify(mv); localStorage.setItem('sg:merch', nv); if (!was || JSON.parse(was).on !== (mv as { on?: boolean }).on) window.dispatchEvent(new Event('merch:on')); } } catch { /* */ }   // MERCH 10.11: режим торговцев (merch.ts)
  const m = me as Partial<SgState> | null; if (!m || typeof m !== 'object' || !m.arms) return;
  const st: SgState = { ...SG_EMPTY(), arms: m.arms, armsEq: m.armsEq || SG_EMPTY().armsEq, sgGoods: m.sgGoods || SG_EMPTY().sgGoods, sgSet: m.sgSet || null, grades: m.grades || null };
  const was = JSON.stringify(sgState().armsEq);
  try { localStorage.setItem(SG_KEY, JSON.stringify(st)); } catch { /* */ }
  hyWhC = st.sgGoods.hyWh || {};   // HY-WH 11.11
  if (st.grades) SG.sgSetOverrides(st.grades);
  if (JSON.stringify(st.armsEq) !== was) { try { window.dispatchEvent(new CustomEvent('sg:equip', { detail: st.armsEq })); } catch { /* */ } }   // SG-FIX 09.11: надетое сменилось на сервере — слот героя и мир
};
{ const g = sgState().grades; if (g) SG.sgSetOverrides(g); }   // перекрытия цен — сразу из кэша, до ответа сервера
export const sgOwned = (id: string): boolean => !!sgState().arms[id];
/** Продажи грейдов на паузе (сервер: SHOP_STOP и нет SG_SHOP_OPEN). Нет ответа сервера — считаем закрытыми. */
export const sgStopped = (): boolean => { const g = sgState().grades; return !g || g.stop !== false; };
const sgMainEq = (): Record<string, string> => { try { const v = JSON.parse(localStorage.getItem('surv:equip:' + (localStorage.getItem('surv:mainHero') || 'knight')) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
/** Id надетого: грейд с сервера; если в слоте оружия классика — её E1 (SG.classicGrade). slot 'w' — оружие, 'b' — щит. */
export function equippedGradeId(slot: 'w' | 'b' = 'w'): string | null {
  const e = sgState().armsEq, id = e[slot];
  if (id && sgOwned(id)) return id;
  if (slot === 'w') { const w = sgMainEq().weapon; const m = w ? (WPN_MOVED[w] || w) : ''; return m ? SG.classicPaidGrade(m) : null; }   // SG-FIX 09.11: классика — по цене Оружейной
  return null;
}
/**
 * SG-FIX 09.11: надетый грейд-оружие → в слот героя (surv:equip главного героя) кладётся классика его типа (метка sgw),
 * снятый — подставленная классика уходит, если её нет во владении. Щит-грейд на спину ставит game.ts (equippedBackArmor).
 * Возврат — что поменять в мире: { w: модель | null, b: 'shield' | null } (нет поля — без изменений).
 */
export function sgHandSync(): { w?: string | null; b?: string | null } {
  const out: { w?: string | null; b?: string | null } = {};
  let key = '', e: Record<string, string> = {};
  try { key = 'surv:equip:' + (localStorage.getItem('surv:mainHero') || 'knight'); const v = JSON.parse(localStorage.getItem(key) || '{}'); if (v && typeof v === 'object') e = v; } catch { return out; }
  const st = sgState(), se = st.armsEq;
  type GD = { kind: string; L: string; def: { model: string[]; classic: string[]; sh: boolean } };
  const gw = se.w && st.arms[se.w] ? (SG.sgParse(se.w) as unknown as GD | null) : null;
  const gb = se.b && st.arms[se.b] ? (SG.sgParse(se.b) as unknown as GD | null) : null;
  const owned = (id: string): boolean => {
    try { const a = JSON.parse(localStorage.getItem('surv:owned') || '[]'); if (Array.isArray(a) && (a.includes(id) || Object.keys(WPN_MOVED).some((k) => WPN_MOVED[k] === id && a.includes(k)))) return true; } catch { /* */ }
    return [...relicItems(), ...zbtItems(), ...hydraItems()].includes(id);
  };
  if (gw) {
    const cur = WEAPONS.find((x) => x.id === e.weapon);
    const ck = cur ? (SG.sgParse(SG.classicGrade(WPN_MOVED[cur.id] || cur.id)) as unknown as { kind: string } | null)?.kind : undefined;
    if (!cur || !(ck === gw.kind || gw.def.model.includes(cur.model))) {
      const mdl = gw.def.model[gw.L === 'B' || gw.L === 'A' ? 1 : 0];
      const def = WEAPONS.find((x) => gw.def.classic.includes(x.id) && x.model === mdl) || WEAPONS.find((x) => x.model === mdl) || WEAPONS.find((x) => gw.def.classic.includes(x.id));
      if (def) { e.weapon = def.id; e.sgw = '1'; out.w = def.model; }
    }
  } else if (e.sgw) { delete e.sgw; if (e.weapon && !owned(e.weapon)) { delete e.weapon; out.w = null; } }
  const wm = WEAPONS.find((x) => x.id === e.weapon)?.model;
  const backDef = e.armor ? ARMORS.find((a) => a.id === e.armor && a.back) : undefined;
  if (!backDef) out.b = gb && !(wm && (noShieldWeapon(wm) || twoHandSwordWeapon(wm))) ? 'shield' : null;
  try { localStorage.setItem(key, JSON.stringify(e)); } catch { /* */ }
  return out;
}
/** SG-FIX 09.11: при входе в мир — что держать по надетым грейдам: { w: модель, b: 'shield' } (без грейда — ничего не трогаем). */
export function sgHandNow(): { w?: string | null; b?: string | null } {
  const r = sgHandSync(), st = sgState(), se = st.armsEq;
  if (se.w && st.arms[se.w] && r.w === undefined) { try { const e = JSON.parse(localStorage.getItem('surv:equip:' + (localStorage.getItem('surv:mainHero') || 'knight')) || '{}'); const m = WEAPONS.find((x) => x.id === e.weapon)?.model; if (m) r.w = m; } catch { /* */ } }
  if (!(se.b && st.arms[se.b])) delete r.b;
  return r;
}
// SG-FIX 09.11: грейд надет/снят (окно героя или витрина) → слот героя; мир (kingdoms.ts) слушает 'sg:hand'.
if (typeof window !== 'undefined') window.addEventListener('sg:equip', () => { let r: ReturnType<typeof sgHandSync> = {}; try { r = sgHandSync(); } catch { /* */ } try { window.dispatchEvent(new CustomEvent('sg:hand', { detail: r })); } catch { /* */ } });
/** Надетое для сетов: { w, b, skin, armor } — облик/броня из слотов героя (surv:equip), иначе с сервера. */
export const sgEquipNow = (): { w: string | null; b: string | null; skin: string | null; armor: string | null; cw: string | null; ge: Record<string, number> } => {
  const st = sgState(), e = st.armsEq, l = sgMainEq();
  const w = e.w && sgOwned(e.w) ? e.w : null, b = e.b && sgOwned(e.b) ? e.b : null;
  const cw = l.weapon ? (WPN_MOVED[l.weapon] || l.weapon) : null;   // SETENCH 11.11: обычное оружие в руке — по своей заточке (ge['w:id'])
  return { w, b, skin: l.skin || e.skin || null, armor: l.armor || e.armor || null, cw, ge: ((st.sgGoods as { ge?: Record<string, number> }).ge) || {} };
};
/** Активные сеты: { active, buff, list } (SG.setOf). opt.isle / opt.mode 'br' — сеты выключены. HydraNFT — с кошелька (hydraCounts). */
export function activeSets(opt: { isle?: boolean; mode?: string } = {}): ReturnType<typeof SG.setOf> {
  return SG.setOf(sgEquipNow(), hydraCounts(), opt);
}
/** Характеристики надетого оружия «для вашего героя»: atk облика, уровень вещи, зелье; с бафом активного сета. null — оружия нет. */
export function equippedWeaponStats(o: { atk?: number; lvl?: number; potion?: number; isle?: boolean; mode?: string } = {}): ReturnType<typeof SG.gradeStats> {
  const id = equippedGradeId('w'); if (!id) return null;
  const set = o.mode === 'br' || o.isle ? null : activeSets(o).buff;
  return SG.gradeStats(id, { ...o, set });
}
/** Характеристики надетого щита (с бафом сета: защита). */
export function equippedShieldStats(o: { isle?: boolean; mode?: string } = {}): ReturnType<typeof SG.gradeStats> {
  const id = equippedGradeId('b'); if (!id) return null;
  const set = o.mode === 'br' || o.isle ? null : activeSets(o).buff;
  return SG.gradeStats(id, { set });
}
/** Название вещи по ключам sg.*: «Лук C7 · Редкий». */
export const gradeName = (id: string): string => { const g = SG.sgParse(id) as unknown as { kind: string; L: string; tag: string } | null; return g ? t('sg.name', { kind: t(SG.kindKey(g.kind)), g: g.tag, tier: t(SG.letterKey(g.L)) }).replace(/\s{2,}/g, ' ') : id; };   // ENCH 10.11: «Лук D+4 · Добротный», «Лук · Без грейда»
