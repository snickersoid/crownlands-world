import type { ModelKey } from './assets/models';
import { t } from './i18n';

/**
 * Определения героев для режима 1 (battle-royale-ish).
 * Модель + масштаб + источники анимаций (KayKit char-модели без встроенных клипов —
 * подливаем move/melee/general), боевые параметры и признак дальнего боя.
 */
export interface HeroDef {
  id: string;
  name: string;
  icon: string;
  blurb: string;
  model: ModelKey;
  /** модель для превью/экрана выбора («оружейная»), если отличается от боевой.
   *  Напр. Страж Леса: в оружейной СТАТИЧНЫЙ меш (стоит), в бою — анимированный риг. */
  previewModel?: ModelKey;
  /** откуда взять анимации (тот же Rig_Medium). Необязательно: у моделей со своим
   *  вшитым клипом (напр. forest-warden) не задаётся — чужие кости всё равно не совпадут. */
  animSrc?: ModelKey | ModelKey[];
  scale: number;
  maxHp: number;
  speed: number;
  magnet?: number; // стартовый радиус магнита (по умолч. 1.5)
  /** оружие в руке (меч), если есть подходящая модель. */
  weapon?: ModelKey;
  /** доворот оружия в руке (эйлеры), если модель развёрнута. */
  weaponRot?: [number, number, number];
  /** в какую кисть вкладывать оружие ('left' — лук Стража Леса в левую ладонь).
   *  По умолчанию правая рука. */
  weaponHand?: 'left' | 'right';
  /** масштаб оружия в руке (по умолч. 1). Нужен для моделей с предмасштабированным
   *  скелетом (напр. forest-warden: Armature ×1.35), где кость раздувает оружие. */
  weaponScale?: number;
  /** сдвиг хвата вдоль оси оружия (+Y оружия, в единицах кости), чтобы рукоять легла в кулак. */
  weaponGrip?: number;
  /** хват меча только в оружейной (статичная поза): локальные pos/rot к кости руки. */
  previewGrip?: { pos: [number, number, number]; rot: [number, number, number] };
  /** дальний бой: снаряд + узкий/широкий конус на дистанции. */
  ranged: boolean;
  /** авто-ригнутый лучник (Страж Леса): процедурная поза стрельбы из лука —
   *  правая рука поднимает лук к цели, левая тянет тетиву, ноги замирают на выстреле. */
  archerRig?: boolean;
  /** авто-ригнутый мечник/варвар без клипа удара (Страж Короны): процедурный замах
   *  и рубка правой рукой с оружием поверх скелетной ходьбы. */
  meleeRig?: boolean;
  /** Олег 29.09: коррекция осанки Meshy-рига поверх клипа (плечи/таз/голова, прямые ноги на месте). */
  rigPosture?: boolean;
  /** цвет снаряда для дальнего боя. */
  boltColor?: [number, number, number];
  /** классовая тонировка модели (множитель к diffuse) — чтобы классы читались по-разному. */
  tint?: [number, number, number];
  /** классовые фишки */
  lifesteal?: number;            // паладин: доля урона в лечение
  block?: number;                // рыцарь: доля снижаемого входящего урона
  critBonus?: number;            // лучник: +к шансу крита
  splash?: { radius: number; frac: number }; // маг: урон по площади вокруг попадания
  combat: {
    damage: number;
    interval: number;
    range: number;
    coneHalfAngle: number;
    knockback: number;
  };
}

/** СТЕЙДЖ определяется по VITE_MP_PATH='/mps/' (см. docker-compose.stage.yml). На ПРОДЕ
 *  (build без /mps/) — прежний прод-облик. Меняем только визуал, геймплей-числа общие. */
export const IS_STAGE = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/lands-mp/';

/** Страж Леса (Meshy 'forest-warden') на СТЕЙДЖЕ ВРЕМЕННО ОТКЛЮЧЁН: новый статичный
 *  webp-GLB (своп 17.09 22:33) молча ломает GL-рендер экрана выбора героя на части
 *  устройств (Adreno/ANGLE) — сцена превью не рисуется (пустой чёрный герой), при этом
 *  JS-ошибки нет. setupHeroPreview() инстанцирует модели ВСЕХ героев сразу, поэтому
 *  битая модель гасит и остальных (рыцарь тоже пропадает). Пока не подготовим рабочий
 *  (проверенный) GLB — лучник использует прод-модель 'adv-ranger'. Флип в true вернёт
 *  экспериментальный Meshy-облик. */
const STAGE_FOREST_ARCHER = true;
const USE_FOREST = IS_STAGE && STAGE_FOREST_ARCHER;

/** На СТЕЙДЖЕ у лучника активен Meshy-риг (Страж Леса). Тогда в оружейной/на экране
 *  выбора показываем тумблер m/f — переключение между Стражем Леса (муж., forest-warden)
 *  и Берегиней Леса (жен., beregina). Оба используют один скелет (лук в левой руке,
 *  поза стрельбы), меняется только меш/текстура. */
export const STAGE_ARCHER_RIG = USE_FOREST;

/** ОТДЕЛЬНО от боя: показать СТАТИЧНЫЙ меш Стража Леса ('forest-warden') только на
 *  ЭКРАНЕ ВЫБОРА ГЕРОЯ / в «оружейной» (previewModel), оставив в БОЮ безопасную
 *  прод-модель 'adv-ranger'. GLB перегнан webp→PNG (без EXT_texture_webp — прежней
 *  причины краша GL-превью на Adreno/ANGLE), рига/анимаций нет → просто стоит.
 *  Когда USE_FOREST=true (анимированный риг в бою), превью НЕ статичное: в оружейной
 *  показываем ТОТ ЖЕ ригнутый меш (у него есть кость LeftHand для лука, а у статичного
 *  меша кости нет) — см. previewModel ниже. */
const STAGE_FOREST_PREVIEW = false;
// В ОРУЖЕЙНОЙ / на экране выбора героя — СТАТИЧНЫЙ меш 'forest-warden' (стоит
// неподвижно, свой колчан, без лука/рига), а в АРЕНЕ (бою) — ригнутый
// 'forest-warden-anim' с луком. Поэтому статичное превью включаем И когда
// STAGE_FOREST_PREVIEW (боевая adv-ranger), И когда USE_FOREST (боевой риг) —
// задача Олега 2026-09-18: «в Оружейную статичного 3Д персонажа, в арене ригнутого».
// ОБНОВЛЕНО 2026-09-28 (Олег): в оружейной лук/предмет из инвентаря должен быть в ЛЕВОМ
// КУЛАКЕ, а у статичного меша нет кости руки → при USE_FOREST превью = тот же ригнутый меш,
// что в бою (Страж и Берегиня на одном скелете → один рост/уровень, цикл выстрела).
// ОБНОВЛЕНО 2026-09-28 (Олег): в оружейной снова СТАТИЧНЫЕ модели Стража и Берегини.
const FOREST_PREVIEW = IS_STAGE && (STAGE_FOREST_PREVIEW || USE_FOREST);

/** «Страж Короны» (Meshy ZH7XFe) вместо Варвара — ТОЛЬКО СТЕЙДЖ (задача Олега 2026-09-29).
 *  Оружейная/экран выбора — статичный меш 'crown-guard', квесты/арены — авто-риг
 *  'crown-guard-anim' (скелет как у Стража Леса) с процедурным ударом (meleeRig).
 *  Оружие варвара (топор/двуручный топор) крепится к кости RightHand. Флип в false — откат. */
const STAGE_CROWN_GUARD = true;
const USE_CROWN = IS_STAGE && STAGE_CROWN_GUARD;

/** «Supreme Commander» (Meshy Buw45c) вместо Рыцаря — ТОЛЬКО СТЕЙДЖ (задача Олега 2026-09-29).
 *  Оружейная — статичный меш 'commander', квесты/арены — авто-риг 'commander-anim' (скелет
 *  Стража) с процедурной рубкой (meleeRig), меч в кости RightHand. Флип в false — откат. */
const STAGE_COMMANDER = true;
const USE_CMD = IS_STAGE && STAGE_COMMANDER;

/** «Полночный Регент» (Meshy nArr9F) вместо Мага — ТОЛЬКО СТЕЙДЖ (задача Олега 2026-09-29).
 *  Авто-риг на скелете Стража; и в оружейной, и в бою — ригнутый меш (пустые руки → посох/
 *  жезл/книга мага из инвентаря крепятся к кости RightHand). Каст — процедурный взмах (meleeRig).
 *  Флип в false — откат. */
const STAGE_MIDNIGHT_REGENT = true;
const USE_REGENT = IS_STAGE && STAGE_MIDNIGHT_REGENT;
/** Тумблер ♂/♀ у Мага (стейдж): ♂ Полночный Регент, ♀ Ведьма (Meshy xPmjNX) — тот же скелет. */
export const STAGE_MAGE_RIG = USE_REGENT;

/** Дрон 02.10: «тела» — ТОЛЬКО СТЕЙДЖ. Два физических тела игры (Мужчина/Женщина); выбор — при
 *  первом входе в Открытый мир (localStorage `surv:body`). После выбора в оружейной стоит только
 *  выбранное тело (без стрелок/тумблера), а прежние герои (Командир, Страж Короны, Страж/Берегиня,
 *  Регент, Ведьма) — скины, надеваемые на тело. Флип в false — откат к прежнему выбору героя. */
export const STAGE_BODIES = IS_STAGE;
export type BodySex = 'm' | 'f';
export function bodySex(): BodySex | null {
  if (!STAGE_BODIES) return null;
  // NOLOBBY3 01.12 (Дрон: «выбор тела больше не требуется, у всех стандартно тело голого героя»): тело не выбирается —
  // кто не выбирал, тот голый герой 'm'; уже выбранное раньше 'f' (36 игроков) остаётся как было.
  try { return localStorage.getItem('surv:body') === 'f' ? 'f' : 'm'; } catch { return 'm'; }
}
export const BODY_MODEL: Record<BodySex, ModelKey> = { m: 'body-m-anim', f: 'body-f-anim' };
/** Хват оружия по классу под кости кистей каждого тела: мировой хват = как у прежних героев
 *  (пересчёт по повороту RightHand/LeftHand в клипе 'walk'; у мужского рига кисть довёрнута ~100°). */
export const BODY_WEAPON_ROT: Record<BodySex, Record<string, [number, number, number]>> = {
  m: { knight: [30, -6, -93], paladin: [50, 1, -90], archer: [-76, 75, 11], mage: [-3, -73, -161] },
  f: { knight: [137, 4, -95], paladin: [157, 0, -89], archer: [94, -5, 177], mage: [18, 33, -174] },
};

export const HEROES: HeroDef[] = [
  {
    id: 'knight',
    name: USE_CMD ? t('h.knight.name_sc') : t('h.knight.name'),
    icon: '🛡️',
    blurb: t('h.knight.blurb'),
    // СТЕЙДЖ: Supreme Commander (ригнутый в бою, статичный в оружейной). ПРОД: KayKit-рыцарь.
    model: USE_CMD ? 'commander-anim' : 'adv-knight',
    previewModel: USE_CMD ? 'commander' : undefined,
    animSrc: USE_CMD ? undefined : ['adv-move', 'adv-melee', 'adv-general'],
    scale: USE_CMD ? 1.58 : 1.05, // рост как у Стража Леса (тот же скелет 2.2765)
    maxHp: 300,
    speed: 5,
    weapon: 'sword',
    // Хват как у Стража Короны (тот же скелет RightHand): рукоять в кулаке, клинок вперёд.
    weaponRot: USE_CMD ? [151, 6, -94] : undefined, // rzVUAU: перериг, хват пересчитан под новую кость RightHand
    weaponScale: USE_CMD ? 0.4 : undefined,
    // Олег 30.09 (по геометрии): рукоять Emberfang = самая узкая часть меша Y −0.80..−0.515 (центр −0.66),
    // кулак Commander по оси меча −0.089..0.001 от palmOffset → центр рукояти в центр кулака: 0.4·0.66 − 0.044.
    // NB: TRS корневого узла GLB меча игрой перезаписывается (setLocalPosition/Scale) — сдвиг только здесь.
    // Применяется только к мечам (sword/sword2h), см. gripFor().
    weaponGrip: USE_CMD ? 0.22 : undefined,
    // Олег 30.09: в оружейной (статичный меш + скелет-двойник, кисть в «C»-кулаке) рукоять —
    // сквозь кулак между большим и указательным, клинок вперёд-вниз. Локально к RightHand. Бой не трогаем.
    previewGrip: USE_CMD ? { pos: [-0.1113, 0.3277, 0.0532], rot: [106.58, 57.70, 152.69] } : undefined,
    meleeRig: USE_CMD,
    rigPosture: USE_CMD,
    ranged: false,
    tint: USE_CMD ? undefined : [0.82, 0.88, 1.08], // холодная сталь (прод)
    block: 0.25,              // рыцарь: щит гасит 25% урона
    combat: { damage: 22, interval: 0.7, range: 2.7, coneHalfAngle: 60, knockback: 5 },
  },
  {
    id: 'paladin',
    name: USE_CROWN ? t('h.paladin.name_cg') : t('h.paladin.name'),
    icon: '🪓',
    blurb: t('h.paladin.blurb'),
    // СТЕЙДЖ: Страж Короны (ригнутый в бою, статичный в оружейной). ПРОД: KayKit-варвар.
    model: USE_CROWN ? 'crown-guard-anim' : 'adv-barbarian',
    previewModel: USE_CROWN ? 'crown-guard' : undefined,
    animSrc: USE_CROWN ? undefined : ['adv-move', 'adv-melee', 'adv-general'],
    scale: USE_CROWN ? 1.58 : 1.05, // рост как у Стража Леса (тот же скелет 2.2765)
    maxHp: 240,
    speed: 4.3,
    weapon: 'axe',
    // Страж Короны: оси кости RightHand Meshy-скелета ≠ KayKit handslot. Лезвие топора
    // (локальная −X) — вдоль руки от плеча, топорище (+Y) — вперёд при опущенной руке.
    // weaponScale гасит Armature ×1.35 (оружие пропорционально герою).
    weaponRot: USE_CROWN ? [142, 0, -90] : [180, 0, 0],
    weaponScale: USE_CROWN ? 0.4 : undefined,
    meleeRig: USE_CROWN,
    ranged: false,
    tint: USE_CROWN ? undefined : [1.22, 1.05, 0.68], // золото паладина (прод)
    lifesteal: 0.03,          // вампиризм 3% (нёрф)
    splash: { radius: 2.3, frac: 0.45 }, // варвар: сплэш поменьше
    combat: { damage: 20, interval: 0.9, range: 2.8, coneHalfAngle: 55, knockback: 7 },
  },
  {
    id: 'archer',
    name: t('h.archer.name'), // «Страж Леса» / Forest Warden — см. i18n h.archer.name
    icon: '🏹',
    blurb: t('h.archer.blurb'),
    // СТЕЙДЖ: Страж Леса = скачанная Meshy-модель 'forest-warden' (родная webp-текстура
    // с ЕГО расцветкой — тёмно-зелёный плащ/капюшон/колчан). Модель СТАТИЧНАЯ (без рига/
    // анимаций) — стоит неподвижно; заземлена (ступни y=0), рост 2.2765 под KayKit → scale 1.0.
    // animSrc НЕ задаём (нет скелета), tint убран (не перекрываем родную расцветку),
    // weapon НЕ вешаем: у меша уже есть свой колчан/снаряжение, а KayKit-лук без кости руки
    // повис бы у ног. ПРОД: откат на прежний KayKit 'adv-ranger' (зелёный tint, свои анимации)
    // — до отдельной команды владельца «выкатить на прод».
    // СПЛИТ (задача Олега 2026-09-18): в АРЕНЕ (model) — анимированный риг
    // 'forest-warden-anim' с луком в левой руке (шагает/бежит, поза стрельбы);
    // в ОРУЖЕЙНОЙ / на экране выбора (previewModel) — СТАТИЧНЫЙ меш 'forest-warden'
    // (стоит неподвижно, свой колчан, без отдельного лука — у меша нет кости руки).
    model: USE_FOREST ? 'forest-warden-anim' : 'adv-ranger',
    // Оружейная/экран выбора: СТАТИЧНЫЙ меш Стража Леса (FOREST_PREVIEW=true и при
    // USE_FOREST). Прод: previewModel не задаётся → как было.
    previewModel: FOREST_PREVIEW ? 'forest-warden' : undefined,
    animSrc: USE_FOREST ? undefined : ['adv-move', 'adv-ranged', 'adv-general', 'adv-melee'],
    // По просьбе Олега (2026-09-18) Страж Леса в оружейной ×1.5 (было мелким/×2.5).
    scale: USE_FOREST ? 1.58 : 1.05,
    maxHp: 260,
    speed: 6.2,
    // Лук вкладываем в ЛЕВУЮ ладонь (кость LeftHand) — задача Олега 2026-09-18.
    // Armature ×1.35 раздувает оружие — компенсируем weaponScale (лук пропорционален герою).
    // СТЕЙДЖ: свой 3D-лук «Wooden Recurve Bow» (Meshy 'bow-forest') вместо стокового
    // KayKit — задача Олега 2026-09-28 (Страж Леса + Берегиня, общий archer-HeroDef).
    // ПРОД: прежний KayKit 'bow'.
    // ОБНОВЛЕНО 2026-09-28 (Олег): 3D-лук 'bow-forest' теперь ТОВАР оружейной (10 млн,
    // weapons.ts) — по умолчанию стоковый лук, купленный/надетый в инвентаре — в левом кулаке.
    weapon: 'bow',
    // Крупнее (реф Олега со стрелками 2026-09-18: лук во весь рост, вертикально в
    // левой руке). Armature ×1.35 гасим, но лук делаем заметнее: 0.74→0.9.
    weaponScale: USE_FOREST ? 0.45 : undefined,
    weaponHand: USE_FOREST ? 'left' : undefined,
    // Лук в левой ладони: геометрия лука тянется вдоль локальной Z (плечи ±0.99),
    // плоскость лука — в XZ (по Y тонкий ±0.08). X=90 ставит плечи ВЕРТИКАЛЬНО; Z=180 —
    // ЗЕРКАЛО вокруг длинной оси лука (рекурв-рога изгибом К ТЕЛУ героя).
    // Y задаёт РАЗВОРОТ плоскости лука вокруг вертикали: Y=85 держал лук РЕБРОМ к
    // игровой камере (виден тонкой полоской). Задача Олега 2026-09-28 (фото, красная дуга
    // «лук должен так держаться»): развернуть лук ПЛОСКОСТЬЮ К КАМЕРЕ, чтобы читалась дуга
    // рекурва → Y=85→0. Углы правятся визуально по стейджу (если дуга смотрит от камеры — Y=180).
    weaponRot: USE_FOREST ? [90, 0, 180] : undefined,
    archerRig: USE_FOREST,
    ranged: true,
    boltColor: [0.7, 1, 0.5],
    tint: USE_FOREST ? undefined : [0.78, 1.15, 0.78], // прод: зелёный лучник
    critBonus: 0.25,          // лучник: +25% к криту
    magnet: 3.6,              // магнит со старта (хрупкий дальник)
    combat: { damage: 20, interval: 0.5, range: 9, coneHalfAngle: 14, knockback: 4 },
  },
  {
    id: 'mage',
    name: USE_REGENT ? t('h.mage.name_mr') : t('h.mage.name'),
    icon: '🔮',
    blurb: t('h.mage.blurb'),
    // СТЕЙДЖ: Полночный Регент (ригнутый везде). ПРОД: KayKit-маг.
    model: USE_REGENT ? 'regent-anim' : 'adv-mage',
    // Олег 29.09: в оружейной — СТАТИЧНЫЙ Регент без посоха в руке (как Страж Короны).
    previewModel: USE_REGENT ? 'regent' : undefined,
    animSrc: USE_REGENT ? undefined : ['adv-move', 'adv-ranged', 'adv-general', 'adv-melee'],
    scale: USE_REGENT ? 1.58 : 1.05, // рост как у Стража Леса (тот же скелет 2.2765)
    maxHp: 250,
    speed: 4.2,
    weapon: 'staff',
    // Регент: оружие мага (staff/staff2/wand — древко по +Y, spellbook — страницы по +Z)
    // вертикально вверх в правом кулаке, книга разворотом вперёд; угол подобран по кости
    // RightHand на всём цикле ходьбы (отклонение от вертикали ~19° в среднем).
    weaponRot: USE_REGENT ? [17, 25, -175] : undefined,
    weaponScale: USE_REGENT ? 0.4 : undefined,
    meleeRig: USE_REGENT,
    ranged: true,
    boltColor: [0.6, 0.7, 1],
    tint: USE_REGENT ? undefined : [0.8, 0.82, 1.25], // сине-фиолетовый маг (прод)
    splash: { radius: 2.6, frac: 0.5 }, // маг: сплэш по площади
    magnet: 3.6,              // магнит со старта
    combat: { damage: 22, interval: 0.95, range: 7.5, coneHalfAngle: 38, knockback: 4 },
  },
];

export function heroById(id: string | null): HeroDef {
  return HEROES.find((h) => h.id === id) ?? HEROES[0]!;
}

/** Сдвиг оружия вдоль его оси в ладони: weaponGrip подобран под рукоять меча Emberfang —
 *  щит/прочее оружие не двигаем (иначе повиснет мимо кулака). */
export function gripFor(grip: number | undefined, weapon: string | undefined): number {
  return grip && (weapon === 'sword' || weapon === 'sword2h' || weapon === 'sword-steel' || weapon === 'sword-1h' || weapon === 'sword-1h-xl') ? grip : 0;   // FORGE-SW 20.11
}
