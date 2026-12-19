// Паром на охоту (Олег 16.10, Claude 16.10). На каждом материке (Лабия, Солярия, Понтолас, Кагун) — причал парома:
// верфь 1 ур. (shipyard_1) на берегу, у стенки ладья (boat_2). Ещё один причал — на берегу Могильника (зона охоты 15–30 ур.).
// Лорд встаёт в круг у причала, выбирает оплату (1000 🪙 или 100 👑) и подтверждает — садится в ладью, и ладья САМА идёт
// по воде заранее рассчитанным маршрутом и высаживает его на берег у Могильника. Обратно — так же, и ТОЛЬКО к причалу, откуда приплыл
// (пришёл к Могильнику не паромом — к причалу своего материка): переезд между материками и на Кагун паромом — решение владельца, его ещё нет.
// Причалы и маршруты — константы (одинаковые у всех игроков, проверены на клиенте: берег, вода по всему пути, Могильник);
// серверу нужен только учёт CROWN (op ferry_pay/ferry_go в /nl/act, mp-server/new-lands.mjs). Рейс идёт по настенному времени
// (t0 в surv:kw-ferry): закрыл игру в пути — при входе ладья там, где должна быть, или рейс уже закончен (лорд на причале).
// Оплата CROWN без ответа сервера (обрыв связи) не теряется и не повторяется: ключ рейса хранится, пока сервер явно не ответит;
// подтверждённый, но не начатый рейс (лорд ушёл от причала, перезашёл) ждёт у причала отправления — второй раз не платить.
// Всё, что трогает лорда и судно, делает KingdomWorld через FerryHost (kingdom-world.ts, ferryHost()).
import * as pc from 'playcanvas';
import { t } from '../i18n';
import type { HoloMarker } from './holo-map';

// ══ Параметры (крутить здесь) ══
export const FERRY_ENABLED: boolean = false;   // выключатель всего парома (причалы, кнопка, карта). Дрон 29.10: паромы убраны — плавают только на своих и арендованных судах
export const FERRY_CROWN_A = 1000;            // рейс с материка в Могильник, золото
export const FERRY_CROWN = 100;            // то же, CROWN (списывает сервер: new-lands.mjs FERRY.CROWN)
export const FERRY_RETURN_CROWN_A = 1000;     // обратный рейс с Могильника, золото
export const FERRY_RETURN_CROWN = 100;     // обратный рейс, CROWN (сервер: FERRY.RETURN_CROWN)
export const FERRY_SPEED = 48;             // ед/с — ладья идёт сама; маршруты 3170–4030 ед. → рейс ≈66–84 с
const FERRY_MIN_S = 45, FERRY_MAX_S = 90;  // рейс не короче и не дольше (скорость подстраивается под длину маршрута)
const FERRY_PAY_PURSE = true;              // платить можно и золотом «при себе» (кошель, добыча охоты) — сначала кошель, потом сундук
export const FERRY_ZONE_R = 60;            // вокруг причала не ставится квадрат (kingdom-world.ts: estSpotPid, sqPlan)
const FERRY_CAM_D = 34;                    // в рейсе камера отъезжает (обычно 14): видна вся ладья, лорд на палубе и море
const DOCK_S = 2.5;                        // у стенки до отхода: ладья разворачивается носом в море
const ACC_S = 4;                           // разгон от причала и торможение у причала, с
const PIER_VIEW_R = 650, PIER_DROP_R = 770;   // причал строится в 3D рядом с лордом (как постройки участков, NL_VIEW_R)
const RING_D = 19, RING_R = 3.2, ACT_R = 6.5; // круг у двери причала (от центра верфи вглубь суши), его радиус и где видна кнопка
const LAND_D = 30;                         // высадка: от центра верфи вглубь суши (вне круга — кнопка «обратно» не всплывает сразу)
const CLEAR_R = 24;                        // деревья, камни и могилы под верфью убираются
const GRACE_MS = 8000;                     // после высадки лорд ещё 8 с неуязвим (лучники Могильника, ночные звери), пока сам не нападёт
const PAY_MS = 12000;                      // ответ сервера об оплате CROWN ждём не дольше
const PEND_HOLD_MS = 30 * 60000;           // исход оплаты CROWN неизвестен — столько не берём и оплату золотом (CROWN новый — пока не выяснится)
const LOOK = 14, END_BLEND = 40, TURN_MAX = 1.4;   // нос смотрит на точку пути впереди; у причала — разворот бортом к стенке
const R_PLANET = 2400;                     // как PLANET_R (kingdom-world.ts) — для ferryZoneAt без хоста
const KEY = 'surv:kw-ferry';               // состояние рейса (синхронизируется с профилем: profile-sync.ts)
const BACK_FORGET = 1500;                  // ушёл от Могильника дальше (смерть, своя лодка) — «откуда приплыл» забывается
// Отказы сервера, после которых ясно, что CROWN не списан: ключ оплаты можно забыть. Остальное (нет ответа, server, auth) — исход неизвестен.
const PAY_REFUSED = new Set(['no_crown', 'ferry_cooldown', 'ferry_limit', 'ferry_bad_key', 'ferry_bad_route', 'ferry_key_mismatch', 'ferry_off', 'ferry_price', 'bad_amount', 'rate', 'bad_op']);

export type FerryPier = 'bor' | 'niva' | 'kryazh' | 'kagun' | 'tomb' | 'maze';
type Cont = Exclude<FerryPier, 'tomb' | 'maze'>;
type Hunt = 'tomb' | 'maze';
/** Олег 21.10: у парома две остановки — Могильник и Лабиринт (гектар 85 рядом с Могильником, environment/maze.ts). */
const isHunt = (p: FerryPier): p is Hunt => p === 'tomb' || p === 'maze';
const CONTS: Cont[] = ['bor', 'niva', 'kryazh', 'kagun'];
type Cur = 'crownA' | 'crown';
// Причалы: центр верфи на кромке берега (oceanScore ≈ 4, неподвижная точка shoreSpot) и направление к воде.
const PIERS: Record<FerryPier, { d: number[]; f: number[]; name: string }> = {
  bor: { d: [-0.831392, -0.072287, -0.550965], f: [-0.474878, -0.422484, 0.772009], name: 'k.cont_bor' },          // Лабия, Дубрава: 1540 ед. от Королевского леса
  niva: { d: [0.436379, 0.329286, 0.837344], f: [-0.110351, 0.943188, -0.3134], name: 'k.cont_niva' },             // Солярия, Королевские поля: 870 ед. от месторождения
  kryazh: { d: [0.694852, 0.559634, 0.451654], f: [-0.316979, -0.325405, 0.890862], name: 'k.cont_kryazh' },       // Понтолас, Железный увал: 1590 ед. от Королевских копей
  kagun: { d: [-0.47057, -0.477231, 0.742169], f: [0.562339, 0.485967, 0.669037], name: 'k.cont_kagun' },          // Кагун, гектар 247 (форпост квестов): 1980 ед. от руин, Мораки не ближе 200
  tomb: { d: [-0.742374, 0.60029, 0.297545], f: [0.632613, 0.481791, 0.606365], name: 'k.ferry_tomb' },            // Могильник: берег гектара 64, стоянки не ближе 65 ед.
  maze: { d: [-0.797175, 0.601883, 0.047417], f: [0.383015, 0.564872, -0.730903], name: 'k.ferry_maze' },            // Олег 21.10 (2): Лабиринт — гектар 85 (сосед Могильника), северо-восточный берег; 937 ед. по воде от Могильника
};
// Олег 21.10 (2): рейс в Лабиринт — до Могильника (первая остановка), дальше вокруг мыса к причалу гектара 85 (Дейкстра по воде, вдали от причалов глубже −28).
const MAZE_LEG: number[] = [
  -0.73822,0.60343,0.30151,-0.73453,0.61387,0.28919,-0.73028,0.62408,0.27788,-0.72584,0.63415,0.26647,-0.72122,0.64407,0.25498,-0.71641,0.65384,0.24342,-0.71142,0.66344,0.2318,
  -0.70625,0.67287,0.22012,-0.70091,0.68213,0.20839,-0.69539,0.6912,0.19663,-0.68972,0.70009,0.18484,-0.68388,0.70878,0.17303,-0.69352,0.70207,0.16166,-0.70299,0.69515,0.15022,
  -0.7123,0.68803,0.13871,-0.72143,0.68072,0.12715,-0.73037,0.67321,0.11554,-0.73911,0.66552,0.1039,-0.74765,0.65765,0.09223,-0.75599,0.64961,0.08055,-0.76411,0.6414,0.06885,
  -0.77201,0.63304,0.05716,-0.77968,0.62452,0.04549,-0.78712,0.61587,0.03383,-0.79465,0.60557,0.04263,
];
// Маршруты ладьи от причального места материка до причального места Могильника (обратно — тот же путь задом наперёд).
// Дейкстра по воде (oceanScore < −30) → прямые дуги, глубже −40 → скругление углов; весь путь глубже −28 (у причалов −9…−16).
const ROUTES: Record<Cont, number[]> = {
  bor: [
    -0.83448,-0.07505,-0.54590,-0.83695,-0.07684,-0.54186,-0.83934,-0.07771,-0.53803,-0.84164,-0.07764,-0.53442,-0.84388,-0.07665,-0.53104,
    -0.84603,-0.07472,-0.52788,-0.84810,-0.07186,-0.52494,-0.85009,-0.06808,-0.52221,-0.92437,0.25885,-0.28025,-0.92425,0.26242,-0.27731,
    -0.92400,0.26612,-0.27458,-0.92363,0.26998,-0.27206,-0.73494,0.67670,0.04397,-0.73240,0.67927,0.04674,-0.72998,0.68166,0.04969,
    -0.72769,0.68387,0.05280,-0.72552,0.68592,0.05608,-0.72347,0.68779,0.05952,-0.72154,0.68948,0.06314,-0.71974,0.69101,0.06692,-0.71807,0.69235,0.07087,
    -0.71652,0.69353,0.07499,-0.69337,0.70771,0.13557,-0.69145,0.70863,0.14052,-0.68976,0.70928,0.14542,-0.68830,0.70969,0.15028,-0.68707,0.70984,0.15510,
    -0.68608,0.70974,0.15987,-0.68532,0.70940,0.16460,-0.68480,0.70880,0.16929,-0.68451,0.70795,0.17393,-0.68446,0.70686,0.17853,-0.68464,0.70551,0.18309,
    -0.68506,0.70392,0.18760,-0.68571,0.70208,0.19207,-0.68660,0.69998,0.19649,-0.68772,0.69764,0.20087,-0.68907,0.69504,0.20520,-0.69065,0.69219,0.20948,
    -0.72201,0.62405,0.29878,-0.72364,0.62023,0.30276,-0.72569,0.61656,0.30533,-0.72817,0.61305,0.30648,-0.73109,0.60969,0.30623,-0.73444,0.60649,0.30457,
    -0.73822,0.60343,0.30151,
  ],
  niva: [
    0.43565,0.33545,0.83528,0.43383,0.35011,0.83019,0.43339,0.35303,0.82918,0.43284,0.35595,0.82822,0.31133,0.71328,0.62793,0.30936,0.71685,0.62483,
    0.30716,0.72030,0.62194,0.30474,0.72363,0.61926,0.30210,0.72684,0.61679,0.29924,0.72993,0.61454,0.29615,0.73290,0.61249,0.29285,0.73576,0.61066,
    0.28932,0.73849,0.60904,0.28558,0.74110,0.60763,0.28161,0.74360,0.60643,0.27743,0.74597,0.60544,0.27302,0.74822,0.60467,0.26839,0.75035,0.60410,
    -0.52299,0.78885,0.32279,-0.52623,0.78751,0.32078,-0.52952,0.78605,0.31895,-0.53285,0.78447,0.31729,-0.56852,0.76601,0.30003,-0.57254,0.76374,0.29816,
    -0.57653,0.76135,0.29659,-0.58049,0.75883,0.29532,-0.58441,0.75619,0.29434,-0.58830,0.75344,0.29366,-0.59216,0.75056,0.29328,-0.59598,0.74756,0.29320,
    -0.59976,0.74444,0.29342,-0.60352,0.74119,0.29394,-0.71434,0.62677,0.31127,-0.71732,0.62326,0.31146,-0.72030,0.61991,0.31125,-0.72328,0.61674,0.31063,
    -0.72627,0.61374,0.30961,-0.72925,0.61091,0.30819,-0.73224,0.60824,0.30636,-0.73523,0.60575,0.30414,-0.73822,0.60343,0.30151,
  ],
  kryazh: [
    0.69276,0.55749,0.45747,0.69089,0.55611,0.46197,0.68871,0.55548,0.46597,0.68623,0.55561,0.46946,0.68345,0.55650,0.47244,0.68038,0.55815,0.47493,
    0.67701,0.56056,0.47691,0.67333,0.56372,0.47838,-0.43622,0.81602,0.37923,-0.44043,0.81465,0.37732,-0.44456,0.81342,0.37513,-0.55589,0.77286,0.30606,
    -0.55961,0.77112,0.30366,-0.56333,0.76925,0.30152,-0.56703,0.76726,0.29965,-0.57072,0.76515,0.29803,-0.57440,0.76292,0.29668,-0.57807,0.76057,0.29559,
    -0.58172,0.75810,0.29476,-0.58537,0.75551,0.29419,-0.58901,0.75279,0.29389,-0.59263,0.74996,0.29385,-0.59625,0.74701,0.29406,-0.59984,0.74393,0.29455,
    -0.71430,0.62675,0.31139,-0.71729,0.62324,0.31156,-0.72028,0.61990,0.31132,-0.72327,0.61673,0.31068,-0.72626,0.61373,0.30964,-0.72925,0.61090,0.30821,
    -0.73224,0.60824,0.30637,-0.73523,0.60575,0.30414,-0.73822,0.60343,0.30151,
  ],
  kagun: [
    -0.46688,-0.47404,0.74653,-0.46429,-0.47130,0.74988,-0.46256,-0.46831,0.75281,-0.46171,-0.46507,0.75534,-0.46173,-0.46159,0.75745,
    -0.46263,-0.45787,0.75916,-0.46440,-0.45391,0.76046,-0.46704,-0.44970,0.76135,-0.71830,0.53953,0.43926,-0.71751,0.54325,0.43595,
    -0.71694,0.54678,0.43248,-0.71657,0.55011,0.42884,-0.71643,0.55325,0.42503,-0.71650,0.55619,0.42105,-0.71678,0.55894,0.41690,-0.71728,0.56150,0.41259,
    -0.72530,0.60433,0.32974,-0.72580,0.60628,0.32502,-0.72674,0.60754,0.32053,-0.72814,0.60810,0.31627,-0.72998,0.60797,0.31224,-0.73228,0.60715,0.30843,
    -0.73503,0.60564,0.30486,-0.73822,0.60343,0.30151,
  ],
};

/** Что KingdomWorld даёт парому (лорд, судно, постройки, деньги). */
export interface FerryHost {
  app: pc.AppBase; R: number;
  ready(): boolean;
  heroDir(): pc.Vec3;
  /** Почему сейчас нельзя сесть на паром: 'fight' | 'busy' (сон, пещера, своё судно, тонет); '' — можно. */
  blocker(): string;
  /** Перед посадкой: слезть с питомца, приземлить дракона, своё судно — к причалу (как переправа острова). */
  prepBoard(): void;
  oceanScore(d: pc.Vec3): number;
  spawnPier(dir: pc.Vec3, fwd: pc.Vec3): { root: pc.Entity } | null;
  dropPier(pl: { root: pc.Entity }): void;
  /** Ладья у стенки причала (стоит, без паруса — как суда у верфи). */
  boat(dir: pc.Vec3, fwd: pc.Vec3): pc.Entity | null;
  berth(dir: pc.Vec3, fwd: pc.Vec3): pc.Vec3;
  ring(r: number, col: pc.Color): pc.Entity;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  tag(key: string, p: pc.Vec3, html: string): void;
  decorN(): number;
  clearDecor(d: pc.Vec3, r: number): void;
  /** Лорд садится к рулю ладьи парома (судно в точке dir, нос nose). */
  board(dir: pc.Vec3, nose: pc.Vec3): boolean;
  /** Кадр рейса: судно и лорд у руля — в точку dir, нос nose, yaw — скорость поворота (крен); камера плавно идёт за курсом. false — судна уже нет. */
  steer(dir: pc.Vec3, nose: pc.Vec3, yaw: number, dt: number): boolean;
  onBoard(): boolean;
  unboard(): void;
  /** Высадка: лорд на берегу в точке dir лицом к face. */
  land(dir: pc.Vec3, face: pc.Vec3): void;
  /** Камера в рейсе: d > 0 — отъехать на d, 0 — вернуть, как была. */
  cam(d: number): void;
  wallet(): { crownA: number; crownBag: number };
  spend(n: number, crownBag: boolean): boolean;
  crown(): number | null;
  pay(body: Record<string, unknown>): Promise<FerryPayRes | null>;
  say(msg: string): void;
  /** Материк своей земли (квадрат, поместье) или билета с острова: туда паром Могильника везёт тех, кто пришёл не паромом. */
  homeRegion(): string;
  uid(): string;
  hidden(): boolean;
  /** Лорд в пещере (она стоит посреди моря — оттуда его на причал не переносим). */
  inCave(): boolean;
  /** Лорд сам бьёт или стреляет прямо сейчас — защита после высадки снимается. */
  attacking(): boolean;
  /** Новичок Острова Нубов (например, после сброса тестера): сохранённый рейс и оплата не восстанавливаются. */
  isNewbie(): boolean;
}
export interface FerryPayRes { ok?: boolean; error?: string; need?: number; wait?: number; max?: number; crown?: number; dup?: number }
interface Trip { v: 1; id: string; from: FerryPier; to: FerryPier; cur: Cur; t0: number; dur: number }
/** Оплата CROWN: pend — отправлена, ответа нет; paid — сервер подтвердил, рейс ещё не начат. */
interface Pay { key: string; from: FerryPier; to: FerryPier; at: number }
interface PierRt {
  id: FerryPier; d: pc.Vec3; f: pc.Vec3; berth: pc.Vec3 | null; park: pc.Vec3 | null; door: pc.Vec3; land: pc.Vec3;
  pl: { root: pc.Entity } | null; boat: pc.Entity | null; ring: pc.Entity | null; tagHtml: string;
}
interface Path { pts: pc.Vec3[]; cum: number[]; len: number }

const V = (a: number[]): pc.Vec3 => new pc.Vec3(a[0], a[1], a[2]).normalize();
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const fmt = (n: number): string => Math.round(n).toLocaleString('ru-RU');
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pierName = (id: FerryPier): string => t(PIERS[id].name);
const isPier = (x: unknown): x is FerryPier => typeof x === 'string' && Object.prototype.hasOwnProperty.call(PIERS, x);
const ZONE_DIRS: pc.Vec3[] = FERRY_ENABLED ? (Object.keys(PIERS) as FerryPier[]).map((k) => V(PIERS[k].d)) : [];
/** Олег 21.10 (Кагун-2): направления всех причалов (нефтяные пятна не ставим у причала и на пути от него). */
export function ferryPierDirs(): pc.Vec3[] { return ZONE_DIRS.map((z) => z.clone()); }
/** Точка в запретной зоне причала (там нельзя ставить квадрат). r — радиус зоны, ед. */
export function ferryZoneAt(d: pc.Vec3, r = FERRY_ZONE_R): boolean {
  const c = Math.cos(r / R_PLANET);
  for (const z of ZONE_DIRS) if (d.x * z.x + d.y * z.y + d.z * z.z > c) return true;
  return false;
}

export class Ferry {
  private h: FerryHost;
  private R: number;
  private piers: Record<FerryPier, PierRt>;
  private list: PierRt[];
  private trip: Trip | null = null;
  private path: Path | null = null;
  private phase: 'idle' | 'sail' = 'idle';
  private back: Cont | null = null;          // откуда приплыл к Могильнику: обратный рейс — только туда
  private pend: Pay | null = null;           // оплата CROWN отправлена, ответа нет: ключ храним, пока сервер явно не ответит
  private paid: Pay | null = null;           // оплата CROWN подтверждена, рейс не начат — сесть у причала отправления без оплаты
  private paying = false;
  private restored = false;
  private safeUntil = 0;
  private streamT = 0;
  private decorSeen = -1;
  private lastSet: pc.Vec3 | null = null;
  private prevNose: pc.Vec3 | null = null;
  private dead = false;
  // окно у причала (столбик кнопок слева, #kg-lact)
  private at: PierRt | null = null;
  private view: 'off' | 'btn' | 'card' | 'confirm' | 'pay' = 'off';
  private cur: Cur | null = null;
  private msg = '';
  private col: HTMLElement | null = null;
  private el: HTMLElement | null = null;
  private sig = '';
  private card: { key: string; dest: FerryPier; s: number } | null = null;   // куда и сколько идти — считается раз при открытии
  private dest: Hunt = 'tomb';               // Олег 21.10: куда с материка — Могильник или Лабиринт

  constructor(h: FerryHost) {
    this.h = h;
    this.R = h.R;
    const mk = (id: FerryPier): PierRt => {
      const d = V(PIERS[id].d), f0 = V(PIERS[id].f);
      const f = f0.sub(d.clone().mulScalar(f0.dot(d))).normalize();
      return { id, d, f, berth: null, park: null, door: this.go(d, f, -RING_D), land: this.go(d, f, -LAND_D), pl: null, boat: null, ring: null, tagHtml: '' };
    };
    this.piers = { bor: mk('bor'), niva: mk('niva'), kryazh: mk('kryazh'), kagun: mk('kagun'), tomb: mk('tomb'), maze: mk('maze') };
    this.list = Object.values(this.piers);
  }

  /** Рейс идёт (лорд в ладье парома). */
  get active(): boolean { return !!this.trip; }
  /** Лорд неуязвим: в рейсе и первые секунды после высадки, пока сам не нападёт (heroSafe). */
  safe(): boolean {
    if (this.trip) return true;
    if (Date.now() >= this.safeUntil) return false;
    if (this.h.attacking()) { this.safeUntil = 0; return false; }
    return true;
  }

  /** Раз в кадр, до движения лорда. true — рейс ведёт лорда сам (джойстик не нужен). */
  update(dt: number): boolean {
    if (!FERRY_ENABLED || this.dead || !this.h.ready()) return false;
    if (!this.restored) { this.restored = true; this.restore(); }
    this.streamT -= dt;
    if (this.streamT <= 0) { this.streamT = 1; this.stream(); }
    let drive = false;
    if (this.trip) drive = this.drive(dt);
    if (!this.trip) this.near();
    this.tags();
    this.ui();
    return drive;
  }

  // ── причалы в 3D ──
  /** Раз в секунду: причалы рядом строятся (не больше одного нового за раз — верфь тяжёлая), дальние убираются. */
  private stream(): void {
    const hd = this.h.heroDir();
    let fresh = 0;
    for (const p of this.list) {
      const d = this.arc(hd, p.d);
      if (!p.pl && d < PIER_VIEW_R && fresh < 1) { fresh++; this.spawn(p); }
      else if (p.pl && d > PIER_DROP_R) this.drop(p);
    }
    if (!this.trip && this.back && this.arc(hd, this.piers.tomb.d) > BACK_FORGET) { this.back = null; this.card = null; this.save(); }   // ушёл от Могильника не паромом
    // декор, поставленный позже (кладбище Могильника ставится, когда догрузятся скелеты), — снова убрать с места причала
    const n = this.h.decorN();
    if (n !== this.decorSeen) { for (const p of this.list) if (p.pl) this.clear(p); this.decorSeen = this.h.decorN(); }
    if (typeof document !== 'undefined' && (!this.col || !this.col.isConnected)) this.col = document.querySelector('#kg-ov #kg-lact') as HTMLElement | null;
  }
  private spawn(p: PierRt): void {
    const h = this.h;
    p.pl = h.spawnPier(p.d, p.f);
    if (!p.pl) return;
    if (!p.berth) { p.berth = h.berth(p.d, p.f); p.park = new pc.Vec3().cross(p.berth, p.f).normalize(); }
    p.boat = h.boat(p.berth, p.f);
    if (p.boat) p.boat.enabled = !this.uses(p);
    const ring = p.ring = h.ring(RING_R, isHunt(p.id) ? new pc.Color(0.75, 0.55, 1) : new pc.Color(0.35, 0.8, 1));
    h.app.root.addChild(ring);
    h.orient(ring, p.door, 0, p.f);
    ring.setPosition(p.door.clone().mulScalar(this.R + 0.06));
    this.clear(p);
    this.decorSeen = h.decorN();
  }
  private clear(p: PierRt): void {
    this.h.clearDecor(p.d, CLEAR_R);
    this.h.clearDecor(p.door, RING_R + 2);
    this.h.clearDecor(p.land, 4);
  }
  private drop(p: PierRt): void {
    if (p.pl) this.h.dropPier(p.pl);
    p.boat?.destroy(); p.ring?.destroy();
    p.pl = null; p.boat = null; p.ring = null;
  }
  /** Ладья этого причала сейчас в рейсе (у стенки её нет). */
  private uses(p: PierRt): boolean { return !!this.trip && (this.trip.from === p.id || this.trip.to === p.id); }
  private boats(): void { for (const p of this.list) if (p.boat) p.boat.enabled = !this.uses(p); }

  // ── рейс ──
  private route(from: FerryPier, to: FerryPier): Path | null {
    const back = isHunt(from), c = (back ? to : from) as Cont;
    if (back === isHunt(to) || !ROUTES[c]) return null;
    const a = (back ? from : to) === 'maze' ? [...ROUTES[c], ...MAZE_LEG.slice(3)] : ROUTES[c], pts: pc.Vec3[] = [];   // в Лабиринт — мимо причала Могильника
    for (let i = 0; i + 2 < a.length; i += 3) pts.push(new pc.Vec3(a[i], a[i + 1], a[i + 2]).normalize());
    if (back) pts.reverse();
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + this.arc(pts[i - 1]!, pts[i]!));
    return { pts, cum, len: cum[cum.length - 1]! };
  }
  private durOf(p: Path): number { return Math.round(clamp(p.len / FERRY_SPEED, FERRY_MIN_S, FERRY_MAX_S) * 10) / 10; }
  /** Точка пути на расстоянии s (по дуге) от начала. */
  private pointAt(p: Path, s: number): pc.Vec3 {
    const c = p.cum;
    if (s <= 0) return p.pts[0]!.clone();
    if (s >= p.len) return p.pts[p.pts.length - 1]!.clone();
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m]! <= s) lo = m; else hi = m; }
    const seg = c[hi]! - c[lo]!;
    return this.slerp(p.pts[lo]!, p.pts[hi]!, seg > 1e-9 ? (s - c[lo]!) / seg : 0);
  }
  /** Где ладья и куда смотрит её нос через el секунд после t0. */
  private pose(tr: Trip, p: Path, el: number): { pos: pc.Vec3; nose: pc.Vec3 } {
    const from = this.piers[tr.from], to = this.piers[tr.to];
    const p0 = p.pts[0]!;
    if (el < DOCK_S) {   // у стенки: разворот носом в море
      const out = this.tan(p0, this.pointAt(p, LOOK));
      return { pos: p0.clone(), nose: this.turn(this.park(from, p0), out, p0, smooth(el / DOCK_S)) };
    }
    const s = this.dist(p, tr.dur, el - DOCK_S);
    const pos = this.pointAt(p, s);
    let nose = s + 0.5 < p.len ? this.tan(pos, this.pointAt(p, Math.min(p.len, s + LOOK))) : this.tan(p.pts[p.pts.length - 2]!, p.pts[p.pts.length - 1]!, pos);
    if (s > p.len - END_BLEND) nose = this.turn(nose, this.park(to, pos), pos, smooth((s - (p.len - END_BLEND)) / END_BLEND));
    return { pos, nose };
  }
  /** Пройденный путь через tau секунд хода: разгон и торможение по ACC_S секунд, между ними — ровный ход (весь путь за dur). */
  private dist(p: Path, dur: number, tau: number): number {
    const A = Math.min(ACC_S, dur / 3), vmax = p.len / (dur - A), k = 0.5 * vmax / A;
    if (tau <= 0) return 0;
    if (tau >= dur) return p.len;
    if (tau < A) return k * tau * tau;
    if (tau > dur - A) return p.len - k * (dur - tau) * (dur - tau);
    return 0.5 * vmax * A + vmax * (tau - A);
  }
  /** Нос ладьи у стенки причала — бортом к стенке (как суда у верфи). */
  private park(p: PierRt, at: pc.Vec3): pc.Vec3 {
    const n = p.park ?? new pc.Vec3().cross(p.d, p.f).normalize();
    return n.clone().sub(at.clone().mulScalar(n.dot(at))).normalize();
  }
  private drive(dt: number): boolean {
    const h = this.h, tr = this.trip!, p = this.path!;
    if (this.phase === 'sail' && (!h.onBoard() || (this.lastSet && this.arc(h.heroDir(), this.lastSet) > 6))) { this.lost(); return false; }   // смерть, телепорт, пещера — лорда в ладье уже нет
    const el = (Date.now() - tr.t0) / 1000;
    if (el >= DOCK_S + tr.dur) { this.arrive(); return false; }
    const ps = this.pose(tr, p, Math.max(0, el));
    if (this.phase === 'idle') {
      if (!h.board(ps.pos, ps.nose)) { this.lost(); return false; }
      this.phase = 'sail'; this.prevNose = null; this.boats();
      h.cam(FERRY_CAM_D);
    }
    let yaw = 0;
    if (this.prevNose && dt > 1e-4) yaw = clamp(this.angle(this.prevNose, ps.nose, ps.pos) / dt, -TURN_MAX, TURN_MAX);
    this.prevNose = ps.nose;
    if (!h.steer(ps.pos, ps.nose, yaw, dt)) { this.lost(); return false; }
    (this.lastSet ??= new pc.Vec3()).copy(h.heroDir());
    const left = Math.max(0, Math.ceil(DOCK_S + tr.dur - el));
    h.tag('ferry-trip', ps.pos.clone().mulScalar(this.R + 11), `<div style="font:900 13px system-ui,sans-serif;color:#bfe9ff;text-align:center;text-shadow:0 1px 3px #000,0 0 2px #000">⛵ ${esc(pierName(tr.to))} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</div>`);
    return true;
  }
  /** Ладья пришла: лорд — на берег у причала назначения, лицом от воды. */
  private arrive(): void {
    const h = this.h, tr = this.trip!, to = this.piers[tr.to];
    h.unboard();
    const spot = h.oceanScore(to.land) > 8 ? to.land : to.door;
    h.land(spot, to.f.clone().mulScalar(-1));
    this.safeUntil = Date.now() + GRACE_MS;
    this.endTrip();
    h.say('⚓ ' + t('k.ferry_arrive', { to: pierName(tr.to) }));
  }
  /** Рейс прерван (смерть, телепорт, судно пропало): деньги не возвращаются, лорд не остаётся на воде. */
  private lost(): void {
    const h = this.h, tr = this.trip;
    if (h.onBoard()) h.unboard();
    if (tr && !h.inCave() && h.oceanScore(h.heroDir()) < 0) {   // лорд на воде без ладьи — на берег у ближайшего из двух причалов
      const a = this.piers[tr.from], b = this.piers[tr.to], hd = h.heroDir();
      const p = this.arc(hd, a.d) < this.arc(hd, b.d) ? a : b;
      h.land(p.land, p.f.clone().mulScalar(-1));
    }
    this.endTrip();
    h.say('⚓ ' + t('k.ferry_cancel'));
  }
  private endTrip(): void {
    this.trip = null; this.path = null; this.phase = 'idle'; this.lastSet = null; this.prevNose = null;
    this.h.cam(0);
    this.save(); this.boats();
    this.at = null; this.view = 'off'; this.msg = ''; this.cur = null; this.card = null;
  }
  /** Оплачено — рейс начинается (лорд садится в ладью в следующем кадре). */
  private start(from: FerryPier, to: FerryPier, cur: Cur, id: string): boolean {
    const p = this.route(from, to);
    if (!p) return false;
    this.trip = { v: 1, id, from, to, cur, t0: Date.now(), dur: this.durOf(p) };
    if (!isHunt(from)) this.back = from as Cont;
    if (this.paid?.key === id) this.paid = null;
    this.path = p; this.phase = 'idle'; this.lastSet = null;
    this.save();
    this.h.prepBoard();
    this.view = 'off'; this.msg = ''; this.cur = null; this.card = null;
    if (cur === 'crown') void this.h.pay({ op: 'ferry_go', key: id }).catch(() => null);   // сервер отмечает начало рейса (поза «на пароме»)
    this.h.say('⛵ ' + t('k.ferry_depart', { to: pierName(to), s: String(Math.round(DOCK_S + this.trip.dur)) }));
    return true;
  }

  // ── оплата ──
  private price(from: FerryPier, cur: Cur): number { return isHunt(from) ? (cur === 'crownA' ? FERRY_RETURN_CROWN_A : FERRY_RETURN_CROWN) : (cur === 'crownA' ? FERRY_CROWN_A : FERRY_CROWN); }
  /** Куда идёт обратный рейс с Могильника: откуда приплыл паромом, иначе — к причалу своего материка (выбора нет). */
  private backTo(): Cont {
    if (this.back && CONTS.includes(this.back)) return this.back;
    const r = this.h.homeRegion();
    return (CONTS as string[]).includes(r) ? r as Cont : 'niva';
  }
  private newKey(): string { return `${(this.h.uid() || 'x').slice(-12)}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`; }
  /** Лорд в круге причала p и может сесть прямо сейчас: '' — да, иначе текст отказа. */
  private here(p: PierRt): string {
    if (this.arc(this.h.heroDir(), p.door) > ACT_R + 3) return t('k.ferry_far');
    const why = this.h.blocker();
    return why ? t(why === 'fight' ? 'k.ferry_fight' : 'k.ferry_busy') : '';
  }
  /** Отправить оплату CROWN по ключу (тот же ключ — тот же рейс, второе списание сервер не делает). null — ответа нет. */
  private async send(pd: Pay): Promise<FerryPayRes | null> {
    this.paying = true;
    try {
      return await Promise.race([this.h.pay({ op: 'ferry_pay', key: pd.key, from: pd.from, to: pd.to, pay: 'crown' }), new Promise<null>((ok) => setTimeout(() => ok(null), PAY_MS))]);
    } catch { return null; } finally { this.paying = false; }
  }
  /** Ответ сервера на оплату pd: подтверждена — рейс оплачен (paid); явный отказ — ключ забыт; иначе исход неизвестен — ключ храним. */
  private settle(pd: Pay, r: FerryPayRes | null): void {
    if (!r || this.pend !== pd) return;
    if (r.ok) { this.pend = null; this.paid = pd; }
    else if (PAY_REFUSED.has(r.error || '')) this.pend = null;
    else return;
    this.card = null;
    this.save();
  }
  /** Сесть на паром у причала pier (кнопки окна и робот). '' — поплыли, иначе текст отказа или подсказки.
   *  Золото — сразу, одним синхронным шагом с записью рейса (второе нажатие видит рейс). CROWN — через сервер по ключу рейса;
   *  пока исход прошлой оплаты CROWN неизвестен, новую оплату не берём — сначала повторяем тот же ключ.
   *  С материка — только в Могильник, с Могильника — только backTo(). */
  async board(pier: FerryPier, cur: Cur): Promise<string> {
    const h = this.h, p = this.piers[pier];
    if (!FERRY_ENABLED) return t('k.ferry_off');
    if (this.trip || this.paying || !p) return t('k.ferry_busy');
    let why = this.here(p);
    if (why) return why;
    if (this.pend) {   // прошлая оплата CROWN без ответа: сначала узнать её исход тем же ключом
      const pd = this.pend;
      this.settle(pd, await this.send(pd));
      if (this.dead || this.trip) return '';
      if (this.pend && (cur === 'crown' || Date.now() - this.pend.at < PEND_HOLD_MS)) return t('k.ferry_net');
    }
    if (this.paid && this.paid.from === pier) {   // рейс отсюда уже оплачен — плывём без оплаты
      why = this.here(p);
      if (why) return why;
      const pd = this.paid;
      return this.start(pd.from, pd.to, 'crown', pd.key) ? '' : t('k.ferry_busy');
    }
    const dest: FerryPier = isHunt(pier) ? this.backTo() : this.dest;
    const price = this.price(pier, cur);
    if (cur === 'crownA') {
      const w = h.wallet(), have = Math.floor(w.crownA) + (FERRY_PAY_PURSE ? Math.floor(w.crownBag) : 0);
      if (have < price) return t('k.ferry_no_crown', { n: fmt(price), g: fmt(have) });
      const id = this.newKey();
      if (!this.route(pier, dest) || !h.spend(price, FERRY_PAY_PURSE)) return t('k.ferry_busy');
      this.start(pier, dest, 'crownA', id);
      void h.pay({ op: 'ferry_pay', key: id, from: pier, to: dest, pay: 'crownA' }).catch(() => null);   // журнал и окно «на пароме»: золото клиентское
      return '';
    }
    const c = h.crown();
    if (c !== null && c < price) return t('k.ferry_no_crown', { n: fmt(price), c: fmt(c) });
    const pd: Pay = { key: this.newKey(), from: pier, to: dest, at: Date.now() };
    this.pend = pd;
    this.save();
    const r = await this.send(pd);
    this.settle(pd, r);
    if (this.dead || this.trip) return '';
    if (!r) return t('k.ferry_net');   // ключ остаётся: «Отплыть» ещё раз — тот же рейс, второй раз не спишется
    if (!r.ok) return this.errText(r);
    why = this.here(p);   // пока ждали ответ, лорд мог уйти от причала или попасть в бой — рейс оплачен, ждёт у этого причала
    if (why) return t('k.ferry_paid_at', { name: pierName(pier) });
    return this.start(pd.from, pd.to, 'crown', pd.key) ? '' : t('k.ferry_busy');
  }
  private errText(r: FerryPayRes): string {
    if (r.error === 'no_crown') return t('k.ferry_no_crown', { n: fmt(r.need || FERRY_CROWN), c: fmt(this.h.crown() ?? 0) });
    if (r.error === 'ferry_cooldown' || r.error === 'rate') return t('k.ferry_wait');
    if (r.error === 'ferry_limit') return t('k.ferry_limit', { n: String(r.max || 30) });
    if (r.error === 'ferry_off' || r.error === 'bad_op' || r.error === 'bad_amount' || r.error === 'ferry_price') return t('k.ferry_off');
    if (r.error === 'auth') return t('k.ferry_auth');
    return t('k.ferry_net');
  }

  // ── сохранение и вход в игру ──
  private save(): void {
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, trip: this.trip, back: this.back, pend: this.pend, paid: this.paid })); } catch { /* */ }
  }
  /** Первый кадр: рейс из сохранения — продолжить с нужной точки (или он уже закончен — высадка); оплата без ответа — выяснить
   *  тем же ключом в фоне; подтверждённая оплата ждёт у причала отправления (сам рейс при входе не начинается). */
  private restore(): void {
    let o: { trip?: Partial<Trip> | null; back?: unknown; pend?: Partial<Pay> | null; paid?: Partial<Pay> | null } | null = null;
    try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { o = null; }
    if (!o || typeof o !== 'object') return;
    if (this.h.isNewbie()) { this.save(); return; }   // новичок (сброс тестера) — старый рейс и оплаты не переносят его с острова
    const pay = (x: Partial<Pay> | null | undefined): Pay | null => (x && isPier(x.from) && isPier(x.to) && typeof x.key === 'string' && this.route(x.from, x.to) ? { key: x.key, from: x.from, to: x.to, at: Number(x.at) || Date.now() } : null);
    if (typeof o.back === 'string' && (CONTS as string[]).includes(o.back)) this.back = o.back as Cont;
    this.pend = pay(o.pend); this.paid = pay(o.paid);
    const tr = o.trip;
    if (tr && isPier(tr.from) && isPier(tr.to) && Number.isFinite(tr.t0) && Number.isFinite(tr.dur) && (tr.cur === 'crownA' || tr.cur === 'crown')) {
      const p = this.route(tr.from, tr.to);
      if (p && Math.abs(Number(tr.dur) - this.durOf(p)) < 1) {   // длительность — по маршруту, а не со слов сохранения
        this.trip = { v: 1, id: String(tr.id || this.newKey()), from: tr.from, to: tr.to, cur: tr.cur, t0: Number(tr.t0), dur: Number(tr.dur) };
        this.path = p; this.phase = 'idle';
      }
    }
    if (this.pend && !this.trip) { const pd = this.pend; void this.send(pd).then((r) => { if (!this.dead) this.settle(pd, r); }); }
    this.save();
  }

  // ── у причала: круг, подписи, окно ──
  private near(): void {
    const h = this.h, hd = h.heroDir();
    let best: PierRt | null = null;
    if (!h.hidden()) for (const p of this.list) if (p.pl && this.arc(hd, p.door) < ACT_R) best = p;
    if (best !== this.at) {
      this.at = best;
      this.view = best ? 'btn' : 'off'; this.msg = ''; this.cur = null; this.card = null;
    }
  }
  private tags(): void {
    const h = this.h, hd = h.heroDir();
    for (const p of this.list) {
      if (!p.pl || this.arc(hd, p.d) > 90) continue;
      if (!p.tagHtml) {   // подпись строится один раз (язык за сессию не меняется)
        const tomb = isHunt(p.id);
        const l1 = tomb ? t(p.id === 'maze' ? 'k.ferry_sign_maze' : 'k.ferry_sign_tomb') : t('k.ferry_sign', { name: pierName(p.id) });
        const l2 = `🪙 ${fmt(tomb ? FERRY_RETURN_CROWN_A : FERRY_CROWN_A)} · 👑 ${fmt(tomb ? FERRY_RETURN_CROWN : FERRY_CROWN)}`;
        p.tagHtml = `<div style="text-align:center;text-shadow:0 1px 3px #000,0 0 2px #000"><div style="font:900 14px system-ui,sans-serif;color:#bfe9ff">${esc(l1)}</div><div style="font:800 12px system-ui,sans-serif;color:#ffe28a">${esc(l2)}</div></div>`;
      }
      h.tag('ferry-' + p.id, p.d.clone().mulScalar(this.R + 15), p.tagHtml);
    }
  }
  /** Куда и сколько идти от причала p — раз при открытии окна (маршрут и «откуда приплыл» не меняются, пока окно открыто). */
  private cardOf(p: PierRt): { dest: FerryPier; s: number } {
    const dest: FerryPier = isHunt(p.id) ? this.backTo() : this.dest;
    const key = p.id + '>' + dest;
    if (!this.card || this.card.key !== key) {
      const route = this.route(p.id, dest);
      this.card = { key, dest, s: route ? Math.round(DOCK_S + this.durOf(route)) : 0 };
    }
    return this.card;
  }
  private html(): string {
    const tr = this.trip;
    if (tr) {
      const left = Math.max(0, Math.ceil(DOCK_S + tr.dur - (Date.now() - tr.t0) / 1000));
      return `<span class="kwf-t">${esc(t('k.ferry_trip', { to: pierName(tr.to), t: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }))}</span>`;
    }
    const p = this.at;
    if (!p || this.view === 'off') return '';
    const tomb = isHunt(p.id);
    const B = (a: string, txt: string, st = ''): string => `<button type="button" data-fa="${a}" style="${st}">${esc(txt)}</button>`;
    const gold = 'border:1px solid #e8c15a;background:rgba(60,44,10,.95);color:#ffe28a', crown = 'border:1px solid #c9a2ff;background:rgba(40,20,60,.94);color:#eed9ff';
    const ok = 'border:1px solid #7be08a;background:rgba(10,40,16,.92);color:#c8ffd0', no = 'border:1px solid #888;background:rgba(24,24,24,.92);color:#ddd';
    const paidHere = !!this.paid && this.paid.from === p.id;
    if (this.view === 'btn') {
      if (paidHere) return B('paidgo', t('k.ferry_btn_paid'), ok + ';box-shadow:0 0 12px rgba(120,255,160,.5)');
      return B('open', t(tomb ? 'k.ferry_btn_back' : 'k.ferry_btn'), gold + ';box-shadow:0 0 12px rgba(120,200,255,.5)');
    }
    if (this.view === 'pay') return `<span class="kwf-t">${esc(t('k.ferry_paying'))}</span>`;
    const { dest, s } = this.cardOf(p);
    const pg = this.price(p.id, 'crownA'), pc_ = this.price(p.id, 'crown');
    const err = this.msg ? `<span class="kwf-e">${esc(this.msg)}</span>` : '';
    if (this.view === 'confirm' && this.cur) {
      const pr = this.cur === 'crownA' ? `🪙 ${fmt(pg)}` : `👑 ${fmt(pc_)}`;
      return `<span class="kwf-t">${esc(t('k.ferry_confirm', { to: pierName(dest), price: pr }))}</span>`
        + `<span class="kwf-r">${B('go', t('k.ferry_go'), ok)}${B('x', '✕', no)}</span>` + err;
    }
    const w = this.h.wallet(), c = this.h.crown();
    const have = Math.floor(w.crownA) + (FERRY_PAY_PURSE ? Math.floor(w.crownBag) : 0);
    let out = `<span class="kwf-t">${esc(t('k.ferry_title', { to: pierName(dest) }))}</span>`;
    // Олег 21.10: с материка — выбор остановки (Могильник / Лабиринт)
    if (!tomb) { const on = ';box-shadow:0 0 10px rgba(200,160,255,.7);filter:none', off = ';opacity:.6'; out += `<span class="kwf-r">${B('dt', pierName('tomb'), crown + (dest === 'tomb' ? on : off))}${B('dm', pierName('maze'), crown + (dest === 'maze' ? on : off))}</span>`; }
    out += `<span class="kwf-s">${esc(t(!tomb ? (dest === 'maze' ? 'k.ferry_hunt_maze' : 'k.ferry_hunt') : this.back ? 'k.ferry_back_from' : 'k.ferry_back_home'))} · ${esc(t('k.ferry_auto', { s: String(s) }))}</span>`;
    out += `<span class="kwf-s">${esc(t('k.ferry_have', { g: fmt(have), c: c === null ? '—' : fmt(c) }))}</span>`;
    // чего не хватает — кнопка неактивна (тусклая, без действия), под ней подсказка; после quickfix у игроков беты по 300 CROWN, основной путь — золото
    const noG = have < pg, noC = c !== null && c < pc_;
    const off = ';opacity:.45;filter:grayscale(.7)';
    out += `<span class="kwf-r">${B(noG ? 'nocrownA' : 'crownA', `🪙 ${fmt(pg)}`, gold + (noG ? off : ''))}${B(noC ? 'nocrown' : 'crown', `👑 ${fmt(pc_)}`, crown + (noC ? off : ''))}${B('x', '✕', no)}</span>`;
    if (noG) out += `<span class="kwf-e">${esc(t('k.ferry_no_crown', { n: fmt(pg), g: fmt(have) }))}</span>`;
    if (noC) out += `<span class="kwf-e">${esc(t('k.ferry_no_crown', { n: fmt(pc_), c: fmt(c ?? 0) }))}</span>`;
    if (this.pend) out += `<span class="kwf-e">${esc(t('k.ferry_net'))}</span>`;
    else if (this.paid && !paidHere) out += `<span class="kwf-s">${esc(t('k.ferry_paid_at', { name: pierName(this.paid.from) }))}</span>`;
    return out + err;
  }
  private ui(): void {
    const col = this.col;
    if (!col || !col.isConnected) return;   // столбик кнопок ищется раз в секунду (stream)
    let el = this.el;
    if (!el || !el.isConnected) {
      el = this.el = document.createElement('div');
      el.id = 'kg-ferry';
      // как вопрос у кружка (#kg-siteq): рамка, тёмный фон; кнопки — по правилам столбика #kg-lact. Низкий экран (телефон лёжа) —
      // компактно и с прокруткой, чтобы «Отплыть» и «✕» не уходили за край.
      el.style.cssText = 'display:none;flex-direction:column;gap:6px;padding:8px 10px;border-radius:12px;border:1px solid #6fc3ff;background:rgba(8,26,40,.92);color:#dff3ff;font:700 12.5px system-ui,sans-serif;max-width:62vw';
      el.addEventListener('pointerdown', this.onTap);
      if (!document.getElementById('kw-ferry-css')) {
        const st = document.createElement('style');
        st.id = 'kw-ferry-css';
        st.textContent = '#kg-ferry .kwf-t{white-space:normal;line-height:1.35}#kg-ferry .kwf-s{white-space:normal;line-height:1.3;font-weight:600;font-size:11.5px;color:#a9d8f5}'
          + '#kg-ferry .kwf-r{display:flex;flex-wrap:wrap;gap:6px}#kg-ferry .kwf-e{white-space:normal;line-height:1.3;color:#ffb3a1;font-size:12px}'
          + '#kg-ov #kg-lact #kg-ferry{max-height:calc(100vh - 244px);max-height:calc(100dvh - 244px);overflow-y:auto;overscroll-behavior:contain}'
          + '@media (max-height:500px){#kg-ov #kg-lact #kg-ferry{gap:3px;padding:5px 8px;font-size:11.5px;max-width:min(62vw,420px)}'
          + '#kg-ferry .kwf-s,#kg-ferry .kwf-e{font-size:10.5px;line-height:1.2}#kg-ferry .kwf-t{line-height:1.2}#kg-ferry .kwf-r{gap:4px;flex-wrap:nowrap}'
          + '#kg-ov #kg-lact #kg-ferry button{padding:3px 9px!important;font-size:11.5px!important}}';
        document.head.appendChild(st);
      }
      col.appendChild(el);
      this.sig = '';
    }
    const html = this.html();
    if (html === this.sig) return;
    this.sig = html;
    el.innerHTML = html;
    el.style.display = html ? 'flex' : 'none';
  }
  private onTap = (ev: Event): void => {
    const b = (ev.target as HTMLElement | null)?.closest?.('button[data-fa]') as HTMLElement | null;
    if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    const a = b.dataset.fa || '';
    if (a === 'open') { this.view = 'card'; this.msg = ''; }
    else if (a === 'x') { this.view = this.at ? 'btn' : 'off'; this.msg = ''; this.cur = null; }
    else if (a === 'crownA' || a === 'crown') { this.cur = a; this.view = 'confirm'; this.msg = ''; }
    else if (a === 'go') void this.goTap();
    else if (a === 'paidgo') { this.cur = 'crown'; void this.goTap(); }
    else if (a === 'dt' || a === 'dm') { this.dest = a === 'dm' ? 'maze' : 'tomb'; this.card = null; this.msg = ''; }
    this.ui();
  };
  private async goTap(): Promise<void> {
    const p = this.at, cur = this.cur;
    if (!p || !cur || this.paying || this.trip) return;
    if (cur === 'crown' || this.pend) { this.view = 'pay'; this.ui(); }
    const err = await this.board(p.id, cur);
    if (err) { this.msg = err; this.view = this.at ? (this.pend ? 'confirm' : 'card') : 'off'; }
    this.ui();
  }

  // ── карта и робот ──
  markers(): HoloMarker[] {
    if (!FERRY_ENABLED) return [];
    return this.list.map((p) => ({ kind: 'pier' as const, dir: p.d.clone(), label: p.id === 'maze' ? t('k.ferry_marker_maze') : p.id === 'tomb' ? t('k.ferry_marker_tomb') : t('k.ferry_marker', { name: pierName(p.id) }) }));
  }
  /** Для робота и отладки: причалы, рейс, цены, кошелёк. */
  info(): Record<string, unknown> {
    const hd = this.h.heroDir(), v3 = (v: pc.Vec3 | null): number[] | null => (v ? [v.x, v.y, v.z].map((x) => Math.round(x * 1e6) / 1e6) : null);
    const piers: Record<string, unknown> = {};
    for (const p of this.list) {
      piers[p.id] = { built: !!p.pl, boat: !!p.boat?.enabled, dist: Math.round(this.arc(hd, p.d)), door: v3(p.door), land: v3(p.land), berth: v3(p.berth), center: v3(p.d), fwd: v3(p.f),
        landOs: Math.round(this.h.oceanScore(p.land) * 10) / 10, berthOs: p.berth ? Math.round(this.h.oceanScore(p.berth) * 10) / 10 : null };
    }
    const tr = this.trip, el = tr ? (Date.now() - tr.t0) / 1000 : 0;
    const routes: Record<string, number> = {};
    for (const c of CONTS) { const r = this.route(c, 'tomb'); if (r) routes[c] = Math.round(r.len); const r2 = this.route(c, 'maze'); if (r2) routes[c + '>maze'] = Math.round(r2.len); }
    return { enabled: FERRY_ENABLED, at: this.at?.id ?? null, view: this.view, msg: this.msg, trip: tr, phase: this.phase, el: Math.round(el * 10) / 10, left: tr ? Math.max(0, Math.round((DOCK_S + tr.dur - el) * 10) / 10) : 0,
      back: this.back, pend: this.pend, paid: this.paid, paying: this.paying, safe: this.safe(), piers, routes, wallet: this.h.wallet(), crown: this.h.crown(),
      price: { crownA: FERRY_CROWN_A, crown: FERRY_CROWN, backCrownA: FERRY_RETURN_CROWN_A, backCrown: FERRY_RETURN_CROWN }, speed: FERRY_SPEED };
  }
  destroy(): void {
    this.dead = true;
    for (const p of this.list) { try { this.drop(p); } catch { /* */ } }
    if (this.el) { this.el.removeEventListener('pointerdown', this.onTap); this.el.remove(); this.el = null; }
    if (typeof document !== 'undefined') document.getElementById('kw-ferry-css')?.remove();
    this.col = null;
  }

  // ── геометрия на шаре ──
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)) * this.R; }
  /** Сдвиг от d по касательной t на dist ед. (отрицательное — назад). */
  private go(d: pc.Vec3, tg: pc.Vec3, dist: number): pc.Vec3 {
    const a = dist / this.R;
    return d.clone().mulScalar(Math.cos(a)).add(tg.clone().mulScalar(Math.sin(a))).normalize();
  }
  private slerp(a: pc.Vec3, b: pc.Vec3, k: number): pc.Vec3 {
    const om = Math.acos(clamp(a.dot(b), -1, 1));
    if (om < 1e-7) return a.clone();
    const s = Math.sin(om);
    return a.clone().mulScalar(Math.sin((1 - k) * om) / s).add(b.clone().mulScalar(Math.sin(k * om) / s)).normalize();
  }
  /** Касательное направление в точке at (по умолчанию a) на b. */
  private tan(a: pc.Vec3, b: pc.Vec3, at: pc.Vec3 = a): pc.Vec3 {
    const d = b.clone().sub(a);
    const t2 = d.sub(at.clone().mulScalar(d.dot(at)));
    return t2.lengthSq() < 1e-14 ? new pc.Vec3().cross(at, Math.abs(at.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize() : t2.normalize();
  }
  /** Знаковый угол от a к b вокруг нормали up. */
  private angle(a: pc.Vec3, b: pc.Vec3, up: pc.Vec3): number { return Math.atan2(new pc.Vec3().cross(a, b).dot(up), clamp(a.dot(b), -1, 1)); }
  /** Повернуть касательный вектор a к b вокруг нормали up на долю k. */
  private turn(a: pc.Vec3, b: pc.Vec3, up: pc.Vec3, k: number): pc.Vec3 {
    const th = this.angle(a, b, up) * k, c = Math.cos(th), s = Math.sin(th);
    return a.clone().mulScalar(c).add(new pc.Vec3().cross(up, a).mulScalar(s)).add(up.clone().mulScalar(up.dot(a) * (1 - c))).normalize();
  }
}
