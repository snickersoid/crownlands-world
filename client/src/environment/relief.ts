import * as pc from 'playcanvas';
import * as RC from './relief-core';
import { RELIEF_META } from './relief-meta';
import { Q_LEVEL } from './quality';
import { LAND_GEO } from './land-geo';
import { RLF_DIFFUSE_PS, SNOW_LINE, makeSeasonTex } from './relief-surface';   // Джарвис 19.10 (высокие горы)
import { TERRAIN_DIFFUSE_PS } from './planet-terrain';   // Джарвис 19.10 (высокие горы): отказ — прежняя поверхность

// ══ Джарвис 19.10 (рельеф v1): рельеф планеты — горы, ущелья, равнины (задание Олега; PLAN.md /root/work/terrain) ══
// «Рельеф отрисовки»: логика игры (позиции, коллизии, сеть, сервер, квесты, сохранённые координаты) не меняется.
// Высота H(направление) запечена заранее (client/tools/relief-bake.mjs → assets/relief/relief-v1.bin, ≈0,28 МБ) — одна
// для всех устройств и уровней графики. Вершинный шейдер поднимает по H всю сцену у поверхности (кусок движка transformVS):
// землю, героя, мобов, постройки, деревья. На процессоре H нужна камере, пальцу, подписям, отсечению, скорости героя,
// правилу «слишком круто для квадрата», террасам под квадратами и постройками и ближнему подробному лоскуту земли.
// Выключение — RELIEF_ENABLED = false (мир как раньше). Любая ошибка установки — рельеф выключается сам, мир плоский.
export const RELIEF_ENABLED = true;
// ══ Джарвис 20.10 (рельеф, fix2): ШЛЮЗ — до общего выпуска (31.10) рельеф только у разработчиков ══
// Рельеф включается, только если Telegram-id игрока в RELIEF_DEVS или RELIEF_ALL = true (общий выпуск — одна строка).
// У остальных путь «выключено» = бета: relief-*.bin не качается, куски шейдеров и прототипы движка не трогаются, камера,
// скорость по склону, «слишком круто», террасы, туман и небо — как были (все точки подключения проверяют RELIEF_GATE/RELIEF_ON).
export const RELIEF_ALL = true;   // Олег 21.10: рельеф всем
export const RELIEF_DEVS: readonly string[] = ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'];
const tgId = (): string => { try { return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number | string } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id ?? ''); } catch { return ''; } };
// Песочница jvt: тест-игроки роботов — только сборкой (build-arg VITE_RELIEF_TEST_IDS «a-b,c»); в бете переменной нет — пусто.
const inTest = (id: string): boolean => {
  try {
    const v = String(((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_RELIEF_TEST_IDS) || '');
    const n = Number(id); if (!v || !id || !(n > 0)) return false;
    return v.split(',').some((p) => { const [a, b] = p.split('-').map((x) => Number(x.trim())); return b ? n >= a! && n <= b : n === a; });
  } catch { return false; }
};
// Разработчику — посмотреть игру «как у всех» (без загрузки данных): localStorage 'jv:relief-none' = '1' или ?relief=none.
const gateOff = (): boolean => { try { return localStorage.getItem('jv:relief-none') === '1' || /[?&#]relief=none\b/.test(location.href); } catch { return false; } };
export const RELIEF_GATE: boolean = (() => { if (!RELIEF_ENABLED || gateOff()) return false; if (RELIEF_ALL) return true; const id = tgId(); return RELIEF_DEVS.includes(id) || inTest(id); })();
// Проверочный выключатель для робота/разработчика (флаг главнее): localStorage 'jv:relief-off' = '1' или ?relief=0 в адресе.
// Джарвис 20.10 (fix1, м2): выключатель гасит только отрисовку; логика (скорость по склону, «слишком круто», террасы) идёт
// от данных и одинакова у всех, кому рельеф включён шлюзом.
const killed = (): boolean => { try { return localStorage.getItem('jv:relief-off') === '1' || /[?&#]relief=0\b/.test(location.href); } catch { return false; } };
export const RELIEF_ON: boolean = RELIEF_GATE && !killed();
// Джарвис 20.10 (fix1, Б1): для замера на телефоне — ?rlfpatch=0 в адресе: без ближнего лоскута (земля — шаром, как вдали)
const NO_PATCH = ((): boolean => { try { return /[?&#]rlfpatch=0\b/.test(location.href); } catch { return false; } })();

const R = 2400;                       // PLANET_R
const BAND_LO = R - 60, BAND_HI = R + 260;   // объекты с центром в этой полосе поднимаются
const SQ_STEEP = 30;                  // перепад под квадратом больше — «слишком круто»
// Джарвис 20.10 (fix1, Б1): на Q0 лоскут меньше (радиус ~300 ед. — с запасом шире тумана Q0) и прежняя поверхность шара
const PATCH_W = Q_LEVEL === 0 ? 26 : Q_LEVEL === 1 ? 48 : 64;   // полуокно ближнего лоскута, узлов
const SURF_NEW = Q_LEVEL > 0;         // новая поверхность (камень на крутом, снег) — с Q1; на Q0 — прежний кусок, подкраска склонов в цветах вершин остаётся
// Джарвис 20.10 (fix1, Б1): подъём по центру объекта — одно значение на меш-инстанс (процессор), вместо 3 выборок атласа на вершину.
// По вершинам (как раньше) — только земля, меши с центром в нуле, крупные сборные меши (полугабарит > OBJ_BIG) и меши без отсечения.
const OBJ_BIG = 90;                   // модели до ~80 (купола квадратов); больше — сборные меши (мостовая и т. п.)
const OBJ_SENT = -1e5;                // «по вершинам»
const PAD = 20;                       // запас ровной части террасы у узлов (полторы ячейки сетки)
// Джарвис 20.10 (fix1, П2/С4): камера третьего лица — просвет над землёй, шаг проверки отрезка «голова → глаз», сглаживание
const CAM_CLEAR = 1.5, CAM_STEP = 2, CAM_TAU = 0.35, CAM_HEAD = 1.6;
// Джарвис 20.10 (fix1, П3): на материке обычная камера смотрит вниз не круче ~16° — горизонт в верхней трети кадра (поле 58°)
const CAM_PITCH_TAN = 0.2867;
// Джарвис 20.10 (fix1, П1): габарит построек «Новых Земель», ед. — по GLB (min/max POSITION × масштаб модели × BLD_X/SHIP_X,
// замер /root/work/terrain/fix1/foot.mjs). Ровная часть террасы = габарит + 2 (ядро) + PAD; прочие — 16.
const BLD_R: Record<string, number> = {
  castle_3: 32, castle_2: 22, fort_1: 13.5, townhall_1: 13.5, townhall_2: 13, townhall_3: 15, townhall_4: 19.5, townhall_5: 17.5, townhall_6: 17,
  meshy_mill: 11, meshy_mill_2: 11, meshy_mill_3: 15, meshy_mill_4: 18, meshy_mill_5: 17, meshy_mill_6: 32,
  sawmill_1: 14, sawmill_2: 15, sawmill_3: 14.5, sawmill_4: 15.5, sawmill_5: 16.5, sawmill_6: 21,
  mine_1: 14.5, mine_2: 11, mine_3: 15, mine_4: 13, mine_5: 14.5, mine_6: 14.5,
  shipyard_1: 14, shipyard_2: 17.5, shipyard_3: 21.5, shipyard_4: 25.5, shipyard_5: 31,
  granary_1: 16.5, barn_1: 15, king_rooms_2: 13, garden_1: 11, house_1: 7, house_2: 6.5, house_3: 7, house_5: 6.5, house_5b: 6,
  kw_grave: 3,   // Джарвис 20.10 (fix2, М5б): плита недр (кромка ямы 1,25 · масштаб) — ровная площадка вокруг
};
export const bldTerrR = (key: string): number => BLD_R[key] ?? 16;
const PATCH_STEP = 11.5;              // радиус лоскута = полуокно × 11,5 ед.
// Джарвис 20.10 (fix2, Р2, третий заход): спрятанная под лоскутом земля шара в программной отрисовке стоит как видимая (ранний
// тест глубины почти не спасает: опустить шар под лоскутом на 600 вместо 60 — +22% времени кадра, робот h2-diag). Поэтому:
// вырезаем треугольники шара целиком внутри (радиус − 25) (было − 80), кольцо и оставшиеся внутренние вершины опускаем
// неглубоко (20 и 25, было 60 и 60), юбка лоскута 20 (было 40) — меньше спрятанных под землёй площадей.
const PATCH_SINK = 25;                // шар вырезан целиком внутри (радиус − PATCH_SINK); было 80
const SKIRT = 20;                     // юбка по краю лоскута, ед.; было 40
const RING_D = 20;                    // опускание шара в кольце под краем лоскута, ед. (было 60 в шейдере)
const COL_D = 25;                     // опускание оставшихся вершин шара внутри кольца, ед. (было 60)
const SLICE_MS = 3;                   // перестройка лоскута — кусками по ~3 мс за кадр (план: ≤ 4 мс)
// Джарвис 19.10 (высокие горы): вершины до ~560 ед. над R
export const RELIEF_TOP = 600;        // выше R+600 земли нет — луч пальца ищет землю ниже
export const RELIEF_SKY_PAD = 560;    // оболочка неба шире на столько (была 140): камера на вершине остаётся внутри неба
const CLOUD_CAP = 140;                // облака поднимаются с землёй не выше чем на 140 — высокие вершины пронзают слой облаков
// дымка: выше камеры на FOG_DH+ ед. редеет (шкала FOG_HS, не меньше 5%) — горы видны издали. Джарвис 20.10 (fix1, П3): было 15/45 —
// с обычной камеры на Q0 (туман ~110 ед.) горы в 500–700 ед. оставались в пелене; теперь склоны на 40+ ед. выше глаза выходят из дымки
const FOG_DH = 4, FOG_HS = 20, FOG_KMIN = 0.05;
// Джарвис 20.10 (fix2, Р1): туман ЗЕМЛИ (шар и ближний лоскут — один материал) реже, чем у предметов: на Q0 пелена 90% была
// на ~140 ед., ближние горы (Венец у высадки Понтоласа — 460 ед., Седая вершина у квадрата Лабии — 360) тонули в ней целиком.
// Плотность земли — не больше FOG_T_DENS (90% пелены на ~540 ед.); предметы — прежний туман (край дальности декора им прикрыт).
const FOG_T_DENS = 0.0018;   // Джарвис 20.10 (холмы по прототипу): было 0.0028 — холмы и хребты видны дальше на обычной камере

// ── GLSL: выборка высоты из атласа граней (3×2 по M×M узлов, R16F) — тот же треугольник ячейки, что на процессоре ──
const GLSL = `
// ── Джарвис 19.10 (рельеф v1) ──
uniform highp sampler2D uRlfTex;
uniform vec4 uRlf;       // x: включён, y: R, z: N, w: M
uniform vec4 uRlfWin;    // ближний лоскут: xyz — центр, w — cos внутреннего радиуса (шар опущен целиком)
uniform float uRlfWin2;  // cos внешнего радиуса (начало опускания шара)
uniform vec4 uRlfObj;    // Джарвис 20.10 (fix1): на меш-инстанс — xyz направление центра, w высота под ним; w < -1e4 — по вершинам
uniform float uRlfCol;   // Джарвис 20.10 (fix2, Р2): шар под лоскутом опускается на uRlfCol (без «клиньев» к центру планеты); 0 — в центр (fix1)
uniform float uRlfRing;  // Джарвис 20.10 (fix2, Р2, третий заход): глубина опускания шара в кольце под краем лоскута (было 60 в коде)
float rlfPf(float a) { return a * (1.2732395447351628 - 0.2732395447351628 * a * a); }
float rlfH(vec3 d) {
  vec3 ad = abs(d); float a; float b; int f;
  if (ad.x >= ad.y && ad.x >= ad.z) { if (d.x > 0.0) { f = 0; a = -d.z / ad.x; } else { f = 1; a = d.z / ad.x; } b = d.y / ad.x; }
  else if (ad.y >= ad.z) { if (d.y > 0.0) { f = 2; b = -d.z / ad.y; } else { f = 3; b = d.z / ad.y; } a = d.x / ad.y; }
  else { if (d.z > 0.0) { f = 4; a = d.x / ad.z; } else { f = 5; a = -d.x / ad.z; } b = d.y / ad.z; }
  float n = uRlf.z;
  float gx = (rlfPf(a) + 1.0) * 0.5 * n, gy = (rlfPf(b) + 1.0) * 0.5 * n;
  float i = clamp(floor(gx), 0.0, n - 1.0), j = clamp(floor(gy), 0.0, n - 1.0);
  float fx = clamp(gx - i, 0.0, 1.0), fy = clamp(gy - j, 0.0, 1.0);
  int M = int(uRlf.w + 0.5);
  ivec2 o = ivec2((f - (f / 3) * 3) * M + int(i), (f / 3) * M + int(j));
  // треугольник ячейки (как на процессоре): fx ≥ fy — (00, 10, 11), иначе (00, 01, 11); три выборки
  float a2 = max(fx, fy), b2 = min(fx, fy);
  float h00 = texelFetch(uRlfTex, o, 0).r, h11 = texelFetch(uRlfTex, o + ivec2(1, 1), 0).r;
  float hm = texelFetch(uRlfTex, o + (fx >= fy ? ivec2(1, 0) : ivec2(0, 1)), 0).r;
  return h00 + (hm - h00) * a2 + (h11 - hm) * b2;
}
vec3 rlfLiftP(vec3 p) {
  float r = length(p);
  if (uRlf.x < 0.5 || r < uRlf.y - 60.0 || r > uRlf.y + 260.0) return p;
  vec3 d = p / r; return p + d * rlfH(d);
}
vec3 rlfLift(vec3 p, mat4 m) {
  if (uRlf.x < 0.5) return p;
  if (uRlfObj.w > -1.0e4) return p + uRlfObj.xyz * uRlfObj.w;        // Джарвис 20.10 (fix1): объект целиком — без выборок атласа
  float Rr = uRlf.y, rc = length(m[3].xyz), r = length(p);
  if (r < 1.0) return p;
  vec3 d = p / r;
  if (rc > Rr - 60.0 && rc < Rr + 260.0) return p + d * rlfH(d);
  if (rc < 1.0) {
    float s = length(m[0].xyz);
    if (s > 1000.0) {
      // шар (масштаб ~2R): высоты уже в вершинах (процессор). Под ближним лоскутом: внутри (радиус − 80) вершины сводятся
      // в точку — треугольники вырождены, земля не заливается дважды; в кольце до края лоскута шар плавно уходит вниз на 60
      float c = dot(d, uRlfWin.xyz);
      if (c > uRlfWin.w) return uRlfCol > 0.5 ? p - d * uRlfCol : vec3(0.0);
      float t = clamp((c - uRlfWin2) / max(uRlfWin.w - uRlfWin2, 1e-6), 0.0, 1.0);
      return p - d * (uRlfRing * t * t * (3.0 - 2.0 * t));
    }
    if (s > 1.5 && s < 3.0) return p;                                  // ближний лоскут (масштаб 2): высоты уже в вершинах
    if (r > Rr - 20.0 && r < Rr + 2.0) return p + d * rlfH(d);         // прочие меши у поверхности с центром в нуле
  }
  return p;
}
`;
// ── Джарвис 20.10 (fix1, Б1): подъём БЕЗ выборок атласа — объект целиком по uRlfObj (процессор), шар — свёртка под лоскутом.
// В общем transformVS нет выборок атласа вовсе (ни в одной ветке); меши, которым нужен подъём по вершинам (крупные сборные),
// получают полный GLSL своим материалом (fullMat).
const GLSL_OBJ = `
// ── Джарвис 20.10 (рельеф, fix1): подъём объекта целиком ──
uniform vec4 uRlf;
uniform vec4 uRlfWin;
uniform float uRlfWin2;
uniform vec4 uRlfObj;
uniform float uRlfCol;
uniform float uRlfRing;
vec3 rlfLift(vec3 p, mat4 m) {
  if (uRlf.x < 0.5) return p;
  if (uRlfObj.w > -1.0e4) return p + uRlfObj.xyz * uRlfObj.w;
  float r = length(p);
  if (r < 1.0 || length(m[3].xyz) >= 1.0 || length(m[0].xyz) <= 1000.0) return p;
  vec3 d = p / r;
  float c = dot(d, uRlfWin.xyz);
  if (c > uRlfWin.w) return uRlfCol > 0.5 ? p - d * uRlfCol : vec3(0.0);   // под лоскутом шар убран вниз (fix2) / свёрнут (fix1)
  float t = clamp((c - uRlfWin2) / max(uRlfWin.w - uRlfWin2, 1e-6), 0.0, 1.0);
  return p - d * (uRlfRing * t * t * (3.0 - 2.0 * t));
}
`;
// ── Джарвис 20.10 (fix1, Б1): облака — подъём (не выше CLOUD_CAP) и «редеют у высоких гор» из маленькой карты 256×128
// (равнопромежуточная, процессор один раз при приходе данных): одна выборка на вершину вместо 18 (слой облаков — 9,4 тыс. вершин).
const CLOUD_GLSL = `
uniform mediump sampler2D uRlfCloud;   // r — min(H, CLOUD_CAP)/CLOUD_CAP, g — прозрачность облаков (1 — как было)
vec2 rlfCl(vec3 d) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  return textureLod(uRlfCloud, uv, 0.0).rg;
}
float rlfCloudA(vec3 p) {   // Джарвис 19.10 (высокие горы): в округе высоких гор (±180 ед.) облака редеют — вершины и ущелья не за пеленой
  float r = length(p);
  if (uRlf.x < 0.5 || r < 1.0) return 1.0;
  return rlfCl(p / r).g;
}
vec3 rlfLiftC(vec3 p, float cap) {   // Джарвис 19.10 (высокие горы): облака — не выше cap над прежним
  float r = length(p);
  if (uRlf.x < 0.5 || r < uRlf.y - 60.0 || r > uRlf.y + 260.0) return p;
  vec3 d = p / r; return p + d * min(rlfCl(d).r * ${CLOUD_CAP.toFixed(1)}, cap);
}
`;
// ── Джарвис 19.10 (высокие горы): дымка по высоте — к fogPS (только фрагментный шейдер, туман движка как был) ──
// Точки выше камеры на FOG_DH+ ед. — дымка реже (exp, шкала FOG_HS, не меньше FOG_KMIN): высокие горы видны издали,
// низины и всё, что вровень с камерой, — как раньше (там же край дальности декора).
const FOG_GLSL = `
#ifndef VERTEXSHADER
uniform vec4 uRlfFog;   // x: включено, y: R + высота камеры + запас, z: 1/шкала, w: нижний предел
uniform float uRlfFogT;  // Джарвис 20.10 (fix2): множитель глубины тумана земли; предметам выше глаза — тот же (плавно за 16 ед.)
vec3 rlfFog(vec3 color, vec3 pw) {
  #if (FOG != NONE)
    float depth = gl_FragCoord.z / gl_FragCoord.w;
    if (uRlfFog.x > 0.5) { float dh = length(pw) - uRlfFog.y; if (dh > 0.0) depth *= max(uRlfFog.w, exp(-dh * uRlfFog.z)) * mix(1.0, uRlfFogT, smoothstep(0.0, 16.0, dh)); }
    float fogFactor = 0.0;
    #if (FOG == LINEAR)
      fogFactor = (fog_end - depth) / (fog_end - fog_start);
    #elif (FOG == EXP)
      fogFactor = exp(-depth * fog_density);
    #elif (FOG == EXP2)
      fogFactor = exp(-depth * depth * fog_density * fog_density);
    #endif
    return mix(fog_color * dBlendModeFogFactor, color, clamp(fogFactor, 0.0, 1.0));
  #else
    return color;
  #endif
}
#endif
`;
// Джарвис 20.10 (fix2, Р1): тот же rlfFog — для материала земли (кусок fogPS только этого материала): глубина × uRlfFogT
// доводка fix2: uRlfFogT объявлен в FOG_GLSL; у земли множитель на всю глубину, без добавки «выше глаза» (как было в fix2)
const FOG_GLSL_T = FOG_GLSL.replace(' * mix(1.0, uRlfFogT, smoothstep(0.0, 16.0, dh))', '')
  .replace('float depth = gl_FragCoord.z / gl_FragCoord.w;', 'float depth = gl_FragCoord.z / gl_FragCoord.w * uRlfFogT;');
const END_ANCHOR = 'gl_FragColor.rgb = addFog(gl_FragColor.rgb);';
const ANCHOR_T = 'dPositionW = posW.xyz;';
const ANCHOR_P = 'localPos += particlePos;';

type V3 = { x: number; y: number; z: number };
interface Terr { key: string; c: number[]; f: number[] | null; r0: number; add: number; core: number; w: number; hT: number }
// Джарвис 20.10 (fix1): «сырая» терраса — геометрия, естественная высота hN и перепад sp; inp/ik — вход (кэш, без пересчёта)
interface RawT { key: string; kind: number; c: number[]; f: number[] | null; B: number[] | null; r0: number; add: number; wMin: number; wMax: number; hN: number; sp: number; rfMax: number; inp: number[]; ik: string; hT: number; seen: number }
interface TJob { it: Iterator<void, void>; ms: number }
interface EstLike { hall: [number, number, number] | number[]; sf?: number[]; lv?: number; sq?: boolean }
interface OtherLike { rec: { o: string; s?: number }; dir: V3; lv: number; f?: number[]; sig: string }
interface BldLike { id: string; key: string; pid: number; slot: number; sig: string; dir?: V3 | null }
interface AttachOpts { root: pc.Entity; globe: pc.MeshInstance | null; hero: () => V3; cont?: (x: number, y: number, z: number) => number }
interface Job { it: Iterator<void, PatchData | null>; c: number[]; ms: number }
interface PatchData { c: number[]; rad: number; pos: Float32Array; nrm: Float32Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array | Uint16Array; nv: number; gKeep: Uint32Array | null; gN: number; cellN: number; sink: number }

// ── распаковка deflate-raw: DecompressionStream, для старых iOS — встроенный маленький inflate (RFC 1951) ──
// Джарвис 20.10 (fix2, М3): на обрезанных/битых данных встроенный inflate раньше читал нули без конца (вечный цикл — игра висла
// на загрузке). Теперь каждый шаг проверяет границы входа и выхода, число блоков ограничено; любая ошибка — исключение, рельеф
// выключается (fail 'data'), мир грузится как без него.
function inflateSmall(src: Uint8Array, outLen: number): Uint8Array {
  const out = new Uint8Array(outLen), end = src.length;
  let pos = 0, bb = 0, bn = 0, op = 0;
  const bad = (w: string): never => { throw new Error('inflate: ' + w); };
  const bit = (): number => { if (!bn) { if (pos >= end) bad('конец данных'); bb = src[pos++]!; bn = 8; } const b = bb & 1; bb >>= 1; bn--; return b; };
  const bits = (n: number): number => { let v = 0; for (let i = 0; i < n; i++) v |= bit() << i; return v; };
  type Tree = { cnt: Uint16Array; sym: Uint16Array };
  const build = (len: ArrayLike<number>, n: number): Tree => {
    const cnt = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n);
    for (let i = 0; i < n; i++) if (len[i]) cnt[len[i]!]!++;
    let s = 0; for (let i = 0; i < 16; i++) { offs[i] = s; s += cnt[i]!; }
    for (let i = 0; i < n; i++) if (len[i]) sym[offs[len[i]!]!++] = i;
    return { cnt, sym };
  };
  const dec = (t: Tree): number => { let base = 0, off = 0; for (let l = 1; l < 16; l++) { off = 2 * off + bit(); const c = t.cnt[l]!; if (off < c) return t.sym[base + off]!; base += c; off -= c; } throw new Error('inflate'); };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  let fixL: Tree | null = null, fixD: Tree | null = null;
  for (let blocks = 0; ; blocks++) {
    if (blocks > 100000) bad('блоков');
    const fin = bit(), type = bits(2);
    if (type === 0) {
      bn = 0; if (pos + 4 > end) bad('конец данных');
      const len = src[pos]! | (src[pos + 1]! << 8), nlen = src[pos + 2]! | (src[pos + 3]! << 8); pos += 4;
      if ((len ^ 0xffff) !== nlen || pos + len > end || op + len > outLen) bad('хранимый блок');
      out.set(src.subarray(pos, pos + len), op); pos += len; op += len;
    } else if (type === 3) bad('тип блока');
    else {
      let lt: Tree, dt: Tree;
      if (type === 1) {
        if (!fixL) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288); fixL = build(l, 288); fixD = build(new Uint8Array(30).fill(5), 30); }
        lt = fixL; dt = fixD!;
      } else {
        const hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4, cl = new Uint8Array(19);
        if (hl > 286 || hd > 30) bad('таблица');
        for (let i = 0; i < hc; i++) cl[ORD[i]!] = bits(3);
        const ct = build(cl, 19), ll = new Uint8Array(hl + hd);
        for (let i = 0; i < hl + hd;) {
          const s = dec(ct);
          if (s < 16) ll[i++] = s;
          else {
            const r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
            if (i + r > hl + hd || (s === 16 && i === 0)) bad('длины кодов');
            const p = s === 16 ? ll[i - 1]! : 0;
            for (let k = 0; k < r; k++) ll[i++] = p;
          }
        }
        lt = build(ll.subarray(0, hl), hl); dt = build(ll.subarray(hl), hd);
      }
      for (;;) {
        const s = dec(lt);
        if (s < 256) { if (op >= outLen) bad('длина'); out[op++] = s; }
        else if (s === 256) break;
        else {
          const k = s - 257; if (k > 28) bad('код длины');
          const len = LB[k]! + bits(LE[k]!), d = dec(dt); if (d > 29) bad('код расстояния');
          const dist = DB[d]! + bits(DE[d]!);
          if (dist > op || op + len > outLen) bad('ссылка');
          for (let i = 0; i < len; i++, op++) out[op] = out[op - dist]!;
        }
      }
    }
    if (fin) break;
  }
  if (op !== outLen) bad('длина ' + op);
  return out;
}
/**
 * Джарвис 20.10 (fix2, М3): DecompressionStream, если он есть и знает deflate-raw; его ошибка (битые данные) — исключение без
 * повтора встроенным inflate (раньше любая ошибка уходила в него — и вечный цикл на всех устройствах). Встроенный — только там,
 * где DecompressionStream нет или нет формата deflate-raw (старые iOS/Chrome < 103).
 */
async function inflateRaw(comp: Uint8Array, outLen: number): Promise<Uint8Array> {
  const DS = (globalThis as unknown as { DecompressionStream?: new (f: string) => TransformStream<Uint8Array, Uint8Array> }).DecompressionStream;
  let ds: TransformStream<Uint8Array, Uint8Array> | null = null;
  if (DS) { try { ds = new DS('deflate-raw'); } catch { ds = null; } }
  if (!ds) return inflateSmall(comp, outLen);
  const st = new Blob([new Uint8Array(comp)]).stream().pipeThrough(ds);
  const u = new Uint8Array(await new Response(st).arrayBuffer());
  if (u.length !== outLen) throw new Error('inflate: длина ' + u.length);
  return u;
}
/**
 * Джарвис 20.10 (fix2, М3/М5в): Cache Storage (service worker беты kw-sw.js кладёт туда assets/) — убрать копии данных рельефа,
 * кроме keep (старые версии после перепекания; битую копию — целиком, keep = null). Без Cache Storage — ничего.
 */
async function purgeReliefCache(keep: string | null): Promise<number> {
  let n = 0;
  try {
    const cs = (globalThis as unknown as { caches?: CacheStorage }).caches; if (!cs) return 0;
    for (const name of await cs.keys()) {
      const c = await cs.open(name);
      for (const rq of await c.keys()) {
        let p = ''; try { p = new URL(rq.url).pathname; } catch { continue; }
        if (/\/assets\/relief\/relief-[^/]*\.bin$/.test(p) && rq.url !== keep) { await c.delete(rq); n++; }
      }
    }
  } catch { /* нет доступа — не страшно */ }
  return n;
}

// ── float → half (для атласа R16F; высоты узлов и террас — на сетке half (snapHalf), переводятся точно) ──
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
function toHalf(v: number): number {
  F32[0] = v; const x = U32[0]!;
  const s = (x >>> 16) & 0x8000; const e = ((x >>> 23) & 0xff) - 112; let m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return s; m = (m | 0x800000) >> (1 - e); return s | ((m + 0x1000) >> 13); }
  if (e >= 31) return s | 0x7c00;
  return (s | (e << 10) | (m >> 13)) + ((m >> 12) & 1);
}
const sst = (a: number, b: number, x: number): number => { const t = (x - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
/**
 * Подкраска земли по рельефу (дополнение Олега 19.10, п. 2) в цветах вершин шара и лоскута (r — камень, g — земля, b — песок):
 * круче ~28–30° — камень, 15–18° и круче — голая земля, высоко в горах (58…92 ед.) — камень, на крутом песка нет.
 * cosT — косинус уклона (нормаль · вверх), h — высота. Трава — сезонная текстура материала, её не трогаем.
 */
function tint(src: ArrayLike<number>, js: number, dst: { [i: number]: number }, jd: number, cosT: number, h: number): void {
  const rS = 1 - sst(0.866, 0.899, cosT), dS = (1 - sst(0.951, 0.966, cosT)) * (1 - rS), rA = sst(58, 92, h) * 0.7;
  dst[jd] = Math.max(src[js]!, Math.round(Math.max(rS, rA) * 255));
  dst[jd + 1] = Math.max(src[js + 1]!, Math.round(dS * 255));
  dst[jd + 2] = Math.round(src[js + 2]! * (1 - Math.max(rS, dS)));
  dst[jd + 3] = src[js + 3]!;
}

class Relief {
  readonly on = RELIEF_ON;
  readonly gate = RELIEF_GATE;   // Джарвис 20.10 (fix2): шлюз «только разработчикам» (робот/разработчик видит, включён ли)
  ready = false;
  failed = '';
  private n = 0; private q = 16; private M = 0;
  private base: Int16Array | null = null;      // запечённые высоты (×1/q)
  private hs: Int16Array | null = null;        // с террасами
  private PA: Float64Array | null = null;
  private app: pc.AppBase | null = null;
  private dev: pc.GraphicsDevice | null = null;
  private tex: pc.Texture | null = null;
  private origT = '';
  private loading: Promise<void> | null = null;
  private opts: AttachOpts | null = null;
  private geom: pc.SphereGeometry | null = null;
  private gcol: number[] | null = null;        // цвета шара (с подкраской склонов) — те же, что в меше
  private gcolBase: Uint8Array | null = null;  // цвета шара до подкраски склонов — из них цвета ближнего лоскута
  private gPos0: Float32Array | null = null;   // исходные (плоские) вершины, нормали и цвета шара — на случай отказа рельефа
  private gNrm0: Float32Array | null = null;   // (типизированные массивы — вчетверо меньше памяти, чем number[])
  private gCol0: Uint8Array | null = null;
  private cont: ((x: number, y: number, z: number) => number) | null = null;
  private gNormDone = false;
  private patchEnt: pc.Entity | null = null;
  private patchMi: pc.MeshInstance | null = null;
  private patchC: number[] | null = null;
  private job: Job | null = null;
  private patchDirty = false;
  private terrT = 0;
  private terr: Terr[] = [];
  // Джарвис 20.10 (fix1, С2): кэш входа террас (только геометрия), применённые террасы, задание пересчёта по частям
  private readonly raw = new Map<string, RawT>();
  private rawSeen = 0;
  private terrApplied = new Map<string, Terr>();
  private tJob: TJob | null = null;
  private mark: Uint8Array | null = null;
  hGen = 0;                                    // растёт при каждой записи террас — кэш высот объектов сбрасывается
  /** AP 10.11 (судно парит): вода в точке (KW: oceanScore < 4) — террасы там не поднимают дно выше естественного. */
  wetAt: ((x: number, y: number, z: number) => boolean) | null = null;
  objOn = true;                                // подъём по центру объекта (робот может выключить для сравнения)
  private camL: pc.Vec3 | null = null;
  private readonly cv = new pc.Vec3();         // результат liftCam (без выделений в кадре)
  private readonly sv = new pc.Vec3();         // результат liftSoft
  private readonly ov = new pc.Vec3();         // результат camShift (Джарвис 20.10, camrevert)
  private readonly cs = { up: 0, kk: 1, t: 0 };   // камера третьего лица: подъём над склоном, доля стрелы, время
  private cloudTex: pc.Texture | null = null;
  private origFog = ''; private origEnd = '';
  private patchW = PATCH_W;                    // полуокно ближнего лоскута (робот может менять для замера)
  private patchS = 1;                          // шаг сетки лоскута в узлах
  private liftMode: 'full' | 'obj' | 'none' = 'obj';   // Джарвис 20.10 (fix1, Б1): общий кусок подъёма — без выборок атласа
  private engineDone = false;
  private surfMat: pc.StandardMaterial | null = null;   // Джарвис 19.10 (высокие горы): материал шара с новой поверхностью
  private seasonIdx = 0;
  private readonly fogV = new Float32Array([0, R, 1 / FOG_HS, FOG_KMIN]);
  private fogTK = -1;                          // Джарвис 20.10 (fix2, Р1): множитель глубины тумана земли (последний заданный)
  private shCull = false;                      // Джарвис 20.10 (fix2, М1): идёт отсечение для теней направленного света
  private readonly bv = new pc.Vec3();         // Джарвис 20.10 (fix2, М2): поднятая точка для «позади камеры» (без выделений)
  private colDepth = -1;                       // Джарвис 20.10 (fix2, Р2): опускание шара под лоскутом (−1 — само: 60 с вырезкой / 600 без; 0 — в центр, fix1)
  private gIdx0: Uint32Array | null = null;    // индексы шара целиком; gDir — направления его вершин (плоские)
  private gDir: Float32Array | null = null;
  private gFlag: Uint8Array | null = null;
  private gKeepBuf: Uint32Array | null = null;
  private gFiltered = false;                   // сейчас в буфере шара — без треугольников под лоскутом
  private gFilterOn = true;                    // робот: вырезка вкл./выкл.
  private patchSort = true;                    // Джарвис 20.10 (fix2, Р2): треугольники лоскута — от центра наружу (ближние раньше)
  private noRaise = false;                     // робот: без подъёма цели камеры (замер цены неба)
  private fogTFix = -1;                        // робот: множитель тумана земли вручную (−1 — по плотности тумана сцены)
  private shLiftOn = true;                     // робот: тени по поднятым коробкам (М1) вкл./выкл.
  private patchBucket = 200;                   // Джарвис 20.10 (fix2, Р2): очередь отрисовки лоскута — первым из непрозрачных
  // Джарвис 20.10 (fix2, Р2, третий заход): земля (шар и лоскут) без «приёма теней», пока ни один свет их не отбрасывает (Q0:
  // солнце без теней) — тот же кадр, но шейдер без теневой ветки кластерного света: −9…−17% времени кадра в безголовом замере.
  private recvOpt = true;                      // робот: выключить удешевление (сравнение)
  private gRecv0: boolean | null = null;       // исходный receiveShadow шара (вернуть при отказе)
  private recvT = -1e9;
  private ringD = RING_D;                      // глубина опускания шара в кольце под краем лоскута
  private skirtD = SKIRT;                      // глубина юбки лоскута
  private sinkD = PATCH_SINK;                  // шар вырезан внутри (радиус − sinkD)
  private colD = COL_D;                        // опускание оставшихся вершин шара внутри кольца
  private skirtOn = true;                      // робот: юбку не рисовать (замер её цены)
  private patchCellN = 0;                      // индексов лоскута без юбки (юбка — в конце буфера)
  private readonly graves: V3[] = [];          // Джарвис 20.10 (fix2, М5б): плиты недр, замеченные в сцене (единичные направления)
  readonly st = { builds: 0, lastBuildMs: 0, maxSliceMs: 0, patchVerts: 0, terraces: 0, terrNodes: 0, terrJobs: 0, terrRect: 0, lastTerrMs: 0, maxTerrSliceMs: 0, fullMats: 0, noPatch: 0, terrCommitMs: 0, uploads: 0, globeNormalsMs: 0, loadMs: 0, decoder: '', fog: false, surface: false, cloudMs: 0, camUp: 0, camK: 1, fogT: 0, shadow: false, purged: 0, fetchUrl: '', globeTris: 0, recv: true };

  /** Есть ли рельеф прямо сейчас (данные загружены и установлены). */
  get active(): boolean { return this.on && this.ready && !this.failed; }
  /** Джарвис 20.10 (fix1, м2): логика рельефа (скорость по склону, «круто», террасы) — от данных, не от отрисовки. fix2: только за шлюзом. */
  get logic(): boolean { return RELIEF_GATE && this.ready && !!this.base; }

  private fail(why: string, e?: unknown): void {
    if (this.failed) return;
    this.failed = why;
    console.warn('[relief] off:', why, e ? String(e).slice(0, 200) : '');
    try { this.dev?.scope.resolve('uRlf').setValue(new Float32Array([0, R, 1, 2])); } catch { /* */ }
    try { this.fogV[0] = 0; this.dev?.scope.resolve('uRlfFog').setValue(this.fogV); } catch { /* */ }   // Джарвис 19.10: дымка как раньше
    try { this.dev?.scope.resolve('uRlfFogT').setValue(1); this.fogTK = 1; } catch { /* */ }   // Джарвис 20.10 (fix2, Р1): туман земли как раньше
    try { const m = this.surfMat; if (m) { m.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('diffusePS', TERRAIN_DIFFUSE_PS); m.update(); } } catch { /* */ }   // и поверхность как раньше
    try { if (this.patchEnt) this.patchEnt.enabled = false; } catch { /* */ }
    try { this.globeIdx(null, 0); } catch { /* */ }   // Джарвис 20.10 (fix2, Р2): шар снова целиком
    try { const g = this.opts?.globe; if (g && this.gRecv0 !== null) g.receiveShadow = this.gRecv0; } catch { /* */ }   // и приём теней — как был
    if (this.gNormDone) this.globeRestore();
    // Джарвис 20.10 (fix1, м2): начатый пересчёт террас (логика) — досчитать сразу, без отрисовки
    const tj = this.tJob; this.tJob = null;
    if (tj) { try { for (let r = tj.it.next(); !r.done; r = tj.it.next()) { /* */ } } catch { /* */ } }
  }

  // ── 1. Загрузка данных и установка кусков шейдера (KW: перед buildPlanet) ──
  preload(app: pc.AppBase): void {
    if (!RELIEF_GATE) return;   // Джарвис 20.10 (fix2): не разработчик — ничего не качаем и не ставим (как бета). fix1, м2: при выключателе отрисовки данные — есть
    if (this.app !== app) {
      // мир открыт заново (новое приложение и устройство): куски шейдера, атлас, лоскут — заново; данные — те же
      this.app = app; this.dev = app.graphicsDevice;
      this.tex = null; this.opts = null; this.geom = null; this.gcol = null; this.gcolBase = null; this.gNormDone = false;
      this.gPos0 = null; this.gNrm0 = null; this.gCol0 = null; this.cont = null;
      this.gIdx0 = null; this.gDir = null; this.gFlag = null; this.gFiltered = false;   // Джарвис 20.10 (fix2, Р2)
      this.patchEnt = null; this.patchMi = null; this.patchC = null; this.job = null; this.patchDirty = false;
      this.terr = []; this.raw.clear(); this.terrApplied = new Map(); this.tJob = null; this.hGen++; this.camL = null; this.cloudTex = null;
      this.graves.length = 0; this.gRecv0 = null; this.recvT = -1e9; this.patchCellN = 0;   // Джарвис 20.10 (fix2, третий заход)
      if (this.base) this.hs = this.base.slice();
      if (this.failed && this.failed !== 'data') this.failed = '';
      if (this.on) {
        try { this.installChunks(); } catch (e) { this.fail('chunk', e); return; }
        if (this.ready) this.activate();
      }
    }
    if (this.loading) return;
    const t0 = performance.now();
    // Джарвис 20.10 (fix2, М3): версия — в имени файла (relief-v1-<sha10>.bin, ключ кэша service worker тоже); длина файла
    // сверяется до распаковки; после удачной загрузки старые копии из Cache Storage удаляются, после ошибки — и эта (битая)
    let abs: string = RELIEF_META.url;
    try { abs = new URL(RELIEF_META.url, document.baseURI).href; } catch { /* */ }
    this.st.fetchUrl = abs;
    this.loading = (async () => {
      const r = await fetch(RELIEF_META.url);
      if (!r.ok) throw new Error('http ' + r.status);
      const u8 = new Uint8Array(await r.arrayBuffer());
      if (u8.length !== RELIEF_META.bytes) throw new Error('length ' + u8.length);
      const hd = RC.parseHeader(u8);
      if (!hd || hd.n !== RELIEF_META.n || hd.q !== RELIEF_META.q || hd.count !== RELIEF_META.count || hd.sha !== RELIEF_META.sha || RC.RLF_HEAD + hd.clen !== u8.length) throw new Error('header');
      const raw = await inflateRaw(u8.subarray(RC.RLF_HEAD, RC.RLF_HEAD + hd.clen), 2 * hd.count);
      const hs = RC.decodeResiduals(raw, hd.n);
      if (!hs || RC.fnv1a(hs) !== RELIEF_META.fnv) throw new Error('fnv');
      const sub = (globalThis.crypto as Crypto | undefined)?.subtle;
      if (sub) {
        const dg = new Uint8Array(await sub.digest('SHA-256', hs.buffer as ArrayBuffer));
        let hex = ''; for (const b of dg) hex += (b < 16 ? '0' : '') + b.toString(16);
        if (hex !== RELIEF_META.sha) throw new Error('sha');
        this.st.decoder = 'sha256';
      } else this.st.decoder = 'fnv';
      this.n = hd.n; this.q = hd.q; this.M = hd.n + 1;
      // Джарвис 20.10 (fix1, м12): данные запечены под ту же карту владений, что в игре (именные места — по центрам владений)
      if ((RELIEF_META as { geoV?: number }).geoV !== (LAND_GEO as { v?: number }).v) console.warn('[relief] запечено под NL_GEO v' + (RELIEF_META as { geoV?: number }).geoV + ', в игре v' + (LAND_GEO as { v?: number }).v);
      this.base = hs; this.hs = hs.slice(); this.PA = RC.pinvTable(hd.n);
      this.st.loadMs = Math.round(performance.now() - t0);
      this.ready = true;
      this.activate();
      void purgeReliefCache(abs).then((n) => { this.st.purged += n; });   // старые версии данных — из кэша
    })().catch((e) => { this.fail('data', e); void purgeReliefCache(null).then((n) => { this.st.purged += n; }); });
  }

  private installChunks(): void {
    const dev = this.dev!;
    const SC = (pc as unknown as { ShaderChunks?: { get(d: pc.GraphicsDevice, l: string): Map<string, string> } }).ShaderChunks;
    if (!SC) throw new Error('no ShaderChunks');
    const map = SC.get(dev, pc.SHADERLANGUAGE_GLSL);
    const tv = map.get('transformVS'), pe = map.get('particle_endVS'), pi = map.get('particle_initVS');
    if (!tv || tv.indexOf(ANCHOR_T) < 0) throw new Error('transformVS anchor');
    this.origT = tv;
    // Джарвис 20.10 (fix1, Б1): общий кусок — без выборок атласа (объект целиком); по вершинам — только своим материалам (fullMat)
    map.set('transformVS', this.liftT(this.liftMode === 'full' ? GLSL : GLSL_OBJ));
    if (!this.origFog) { this.origFog = map.get('fogPS') ?? ''; this.origEnd = map.get('endPS') ?? ''; }
    if (pe && pi && pe.indexOf(ANCHOR_P) >= 0) {
      map.set('particle_initVS', pi + GLSL);
      map.set('particle_endVS', pe.replace(ANCHOR_P, ANCHOR_P + '\n\t#ifndef SCREEN_SPACE\n\tlocalPos = rlfLiftP(localPos);\n\t#endif'));
    } else console.warn('[relief] частицы без подъёма (нет якоря particle_endVS)');
    // Джарвис 19.10 (высокие горы): дымка по высоте — только у материалов с освещением (у них всегда есть vPositionW)
    const fp = map.get('fogPS'), ep = map.get('endPS');
    if (fp && ep && fp.indexOf('rlfFog') < 0 && ep.indexOf(END_ANCHOR) >= 0) {
      map.set('fogPS', fp + FOG_GLSL);
      map.set('endPS', ep.replace(END_ANCHOR, '#ifdef VARYING_VPOSITIONW\n\tgl_FragColor.rgb = rlfFog(gl_FragColor.rgb, vPositionW);\n\t#else\n\t' + END_ANCHOR + '\n\t#endif'));
      this.st.fog = true;
    } else console.warn('[relief] дымка без высоты (нет якоря fogPS/endPS)');
    this.fogV[0] = 0; dev.scope.resolve('uRlfFog').setValue(this.fogV);
    // значения по умолчанию: рельеф выключен до прихода данных, атлас-заглушка 1×1
    const ph = new pc.Texture(dev, { name: 'rlfPh', width: 1, height: 1, format: pc.PIXELFORMAT_R16F, mipmaps: false, minFilter: pc.FILTER_NEAREST, magFilter: pc.FILTER_NEAREST });
    const a = ph.lock() as unknown as Uint16Array; a[0] = 0; ph.unlock();
    dev.scope.resolve('uRlfTex').setValue(ph);
    dev.scope.resolve('uRlf').setValue(new Float32Array([0, R, 1, 2]));
    dev.scope.resolve('uRlfWin').setValue(new Float32Array([0, 0, 0, 2]));
    dev.scope.resolve('uRlfWin2').setValue(2);
    dev.scope.resolve('uRlfObj').setValue(new Float32Array([0, 0, 0, OBJ_SENT]));   // Джарвис 20.10 (fix1): по умолчанию — по вершинам
    this.gFiltered = false; this.setCol();   // Джарвис 20.10 (fix2, Р2): опускание шара под лоскутом
    dev.scope.resolve('uRlfRing').setValue(this.ringD);   // Джарвис 20.10 (fix2, Р2, третий заход): кольцо под краем лоскута
    dev.scope.resolve('uRlfFogT').setValue(1); this.fogTK = 1;                 // Джарвис 20.10 (fix2, Р1): туман земли — пока как у всех
    // облака: заглушка 1×1 — подъём 0, прозрачность как была
    const cph = new pc.Texture(dev, { name: 'rlfCloudPh', width: 1, height: 1, format: pc.PIXELFORMAT_RGBA8, mipmaps: false });
    const ca = cph.lock() as unknown as Uint8Array; ca[0] = 0; ca[1] = 255; ca[2] = 0; ca[3] = 255; cph.unlock();
    dev.scope.resolve('uRlfCloud').setValue(cph);
    this.recompile();
  }
  // Дрон 23.10 («на подъёме в гору растягивает»): у скиннинга движок кладёт в posW.w сумму весов костей (у коня в WEIGHTS_0
  // она до 0,68 — остальные кости в WEIGHTS_1, их движок не читает) и делит на неё при проекции; высоту надо добавлять
  // в однородных координатах (× posW.w), иначе грива, уши и хвост поднимались в 1/w раз выше коня — шипами в небо.
  private liftT(g: string): string { return g + this.origT.replace(ANCHOR_T, '#ifndef SCREENSPACE\n\tif (posW.w > 1.0e-4) posW.xyz = rlfLift(posW.xyz / posW.w, dModelMatrix) * posW.w;\n\t#endif\n\t' + ANCHOR_T); }
  /** Джарвис 20.10 (fix1, Б1): материалу меша, которому нужен подъём по вершинам (крупный сборный), — кусок с выборками атласа. */
  private fullMat(m: pc.Material | null | undefined): void {
    const sm = m as (pc.StandardMaterial & { _rlfFull?: boolean }) | null | undefined;
    if (!sm || sm._rlfFull || this.liftMode !== 'obj' || typeof sm.getShaderChunks !== 'function') return;
    sm._rlfFull = true;
    try { sm.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('transformVS', this.liftT(GLSL)); sm.shaderChunksVersion = '2.18'; sm.update(); this.st.fullMats++; } catch { /* */ }
  }
  /** Робот: цена частей рельефа на месте — общий кусок подъёма 'obj' | 'full' | 'none', дымка по высоте, лоскут. Не для игры. */
  dbg(o: { lift?: 'obj' | 'full' | 'none'; fog?: boolean; patch?: boolean; pw?: number; ps?: number; win?: boolean; col?: 'origin' | 'sink' | 'auto'; gfilter?: boolean; sort?: boolean; raise?: boolean; fogT?: number; shadowLift?: boolean; bucket?: number; recv?: boolean; ring?: number; skirt?: boolean; skirtD?: number; sink?: number; colD?: number }): string {
    if (o.bucket != null) { this.patchBucket = o.bucket; if (this.patchMi) this.patchMi.drawBucket = o.bucket; }
    // Джарвис 20.10 (fix2, Р2, третий заход): удешевление «без приёма теней», кольцо под краем лоскута, юбка
    if (o.recv != null) { this.recvOpt = o.recv; this.recvT = -1e9; this.applyRecv(); }
    if (o.ring != null) { this.ringD = o.ring; try { this.dev!.scope.resolve('uRlfRing').setValue(o.ring); } catch { /* */ } }
    if (o.skirt != null) { this.skirtOn = o.skirt; this.applySkirt(); }
    if (o.skirtD != null) { this.skirtD = o.skirtD; this.patchDirty = true; }
    if (o.sink != null) { this.sinkD = o.sink; this.patchDirty = true; }
    if (o.colD != null) { this.colD = o.colD; this.setCol(); }
    if (o.pw) { this.patchW = o.pw; this.patchDirty = true; }
    if (o.ps) { this.patchS = o.ps; this.patchDirty = true; }
    // Джарвис 20.10 (fix2, Р2/Р1/М1): свёртка шара под лоскутом, порядок треугольников лоскута, подъём цели камеры, туман земли, тени
    if (o.col) { this.colDepth = o.col === 'origin' ? 0 : o.col === 'sink' ? 600 : -1; this.setCol(); }
    if (o.gfilter != null) { this.gFilterOn = o.gfilter; if (!o.gfilter) this.globeIdx(null, 0); this.patchDirty = true; }
    if (o.sort != null) { this.patchSort = o.sort; this.patchDirty = true; }
    if (o.raise != null) this.noRaise = !o.raise;
    if (o.fogT != null) this.fogTFix = o.fogT;
    if (o.shadowLift != null) this.shLiftOn = o.shadowLift;
    if (o.win === false) { try { this.dev!.scope.resolve('uRlfWin').setValue(new Float32Array([0, 0, 0, 2])); this.dev!.scope.resolve('uRlfWin2').setValue(2); this.globeIdx(null, 0); } catch { /* */ } }
    if (o.win === true && this.patchC && !this.gFiltered && this.gFilterOn) this.patchDirty = true;   // fix2: вырезка шара — с перестройкой лоскута
    if (o.win === true && this.patchC) { const rad = this.patchW * PATCH_STEP, c = this.patchC; this.dev!.scope.resolve('uRlfWin').setValue(new Float32Array([c[0]!, c[1]!, c[2]!, Math.cos((rad - this.sinkD) / R)])); this.dev!.scope.resolve('uRlfWin2').setValue(Math.cos(rad / R)); }
    try {
      const SC = (pc as unknown as { ShaderChunks: { get(d: pc.GraphicsDevice, l: string): Map<string, string> } }).ShaderChunks;
      const map = SC.get(this.dev!, pc.SHADERLANGUAGE_GLSL);
      if (o.lift) { this.liftMode = o.lift; map.set('transformVS', o.lift === 'none' ? this.origT : this.liftT(o.lift === 'full' ? GLSL : GLSL_OBJ)); }
      if (o.fog === false && this.origFog) { map.set('fogPS', this.origFog); map.set('endPS', this.origEnd); }
      if (o.fog === true && this.origFog) { map.set('fogPS', this.origFog + FOG_GLSL); map.set('endPS', this.origEnd.replace(END_ANCHOR, '#ifdef VARYING_VPOSITIONW\n\tgl_FragColor.rgb = rlfFog(gl_FragColor.rgb, vPositionW);\n\t#else\n\t' + END_ANCHOR + '\n\t#endif')); }
      if (o.lift || o.fog != null) this.recompile();
      if (o.patch != null && this.patchEnt) this.patchEnt.enabled = o.patch;
      return 'ok ' + this.liftMode;
    } catch (e) { return 'ERR ' + String(e).slice(0, 120); }
  }
  /** Сброс кэшей шейдеров движка: всё, что уже собрано, пересоберётся с новыми кусками. */
  private recompile(): void {
    const app = this.app!, dev = this.dev!;
    try {
      const lib = (pc as unknown as { getProgramLibrary?: (d: pc.GraphicsDevice) => { clearCache?: () => void; definitionsCache?: Map<string, unknown> } | undefined }).getProgramLibrary?.(dev);
      lib?.definitionsCache?.clear(); lib?.clearCache?.();
    } catch { /* */ }
    const mats = new Set<pc.Material>();
    for (const l of app.scene.layers.layerList) for (const mi of (l as unknown as { meshInstances: pc.MeshInstance[] }).meshInstances || []) if (mi.material) mats.add(mi.material);
    for (const m of mats) { try { (m as unknown as { clearVariants: () => void }).clearVariants(); } catch { /* */ } }
  }

  // ── 2. Шар: нормали по рельефу (и подкраска Кагуна) — до Mesh.fromGeometry; данные позже — обновим меш ──
  prepareGlobe(geom: pc.SphereGeometry, cont?: (x: number, y: number, z: number) => number): void {
    if (!this.on || this.failed) return;
    this.geom = geom; this.cont = cont ?? null;
    this.gcol = (geom.colors as number[] | undefined) ?? null;
    if (this.ready) this.globeNormals();
  }
  /**
   * Шар: высоты прямо в вершинах (процессор, один раз — в шейдере шар не поднимается: 66 тыс. вершин без выборок в кадре),
   * нормали по рельефу, подкраска склонов и высот в цветах вершин (дополнение Олега, п. 2: камень на склонах круче ~28° и
   * высоко в горах, голая земля на склонах 16–28°). Трава — по-прежнему сезонная текстура материала.
   */
  private globeNormals(): void {
    const g = this.geom, base = this.base; if (!g || !base || this.gNormDone) return;
    const t0 = performance.now(), pos = g.positions!, nrm = (g.normals ?? []) as number[];
    const col = this.gcol;
    this.gPos0 = Float32Array.from(pos); this.gNrm0 = Float32Array.from(nrm); this.gCol0 = col ? Uint8Array.from(col) : null;
    // Джарвис 20.10 (fix2, Р2): индексы шара и направления его вершин — для вырезки треугольников под ближним лоскутом
    try {
      const ix = g.indices as ArrayLike<number> | undefined;
      if (ix && ix.length % 3 === 0 && ix.length > 0) {
        this.gIdx0 = Uint32Array.from(ix as ArrayLike<number>);
        const d = new Float32Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) { const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!, l = Math.sqrt(x * x + y * y + z * z) || 1; d[i] = x / l; d[i + 1] = y / l; d[i + 2] = z / l; }
        this.gDir = d; this.gFlag = null;
      }
    } catch { this.gIdx0 = null; this.gDir = null; }
    // Тёмная земля Кагуна (дополнение Олега 19.10, п. 2): весь материк темнее и каменистее (руины — как раньше)
    const cb = col ? Uint8Array.from(col) : null;
    try {
      const kc = LAND_GEO.centers['kagun'], cont = this.cont;
      if (cb && cont && kc) {
        const kk = cont(kc[0]!, kc[1]!, kc[2]!);
        if (kk >= 0) for (let i = 0, j = 0; i < pos.length; i += 3, j += 4) {
          const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!, l = Math.sqrt(x * x + y * y + z * z) || 1;
          if (cont(x / l, y / l, z / l) !== kk) continue;
          cb[j] = Math.max(cb[j]!, 70); cb[j + 1] = Math.min(255, cb[j + 1]! + 90); cb[j + 3] = Math.round(cb[j + 3]! * 0.72);
        }
      }
    } catch (e) { console.warn('[relief] kagun', e); }
    this.gcolBase = cb;
    const e = 28 / R, P = [0, 0, 0];   // Джарвис 19.10 (высокие горы): нормали шара по шагу ~ сетки шара — без «граней» вдали
    for (let i = 0, j = 0; i < pos.length; i += 3, j += 4) {
      let x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!; const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l;
      const B = RC.basis(x, y, z);
      const hAt = (sx: number, sy: number): number => { P[0] = x + (B[0]! * sx + B[3]! * sy) * e; P[1] = y + (B[1]! * sx + B[4]! * sy) * e; P[2] = z + (B[2]! * sx + B[5]! * sy) * e; return RC.sampleH(base, this.n, this.q, P[0], P[1], P[2]); };
      const gu = (hAt(1, 0) - hAt(-1, 0)) / (2 * e * R), gv = (hAt(0, 1) - hAt(0, -1)) / (2 * e * R);
      let nx = x - gu * B[0]! - gv * B[3]!, ny = y - gu * B[1]! - gv * B[4]!, nz = z - gu * B[2]! - gv * B[5]!;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      nrm[i] = nx; nrm[i + 1] = ny; nrm[i + 2] = nz;
      const h = RC.sampleH(base, this.n, this.q, x, y, z), k = l * (1 + h / R);
      pos[i] = x * k; pos[i + 1] = y * k; pos[i + 2] = z * k;
      if (col && cb) tint(cb, j, col, j, nx * x + ny * y + nz * z, h);
    }
    g.normals = nrm;
    this.gNormDone = true;
    this.st.globeNormalsMs = Math.round(performance.now() - t0);
    const mi = this.opts?.globe;
    if (mi?.mesh) { try { mi.mesh.setPositions(pos); mi.mesh.setNormals(nrm); if (col) mi.mesh.setColors32(col); mi.mesh.update(); } catch (e2) { console.warn('[relief] globe', e2); } }
  }
  /** Шар обратно плоский (рельеф выключился после установки). */
  private globeRestore(): void {
    const g = this.geom, mi = this.opts?.globe, p0 = this.gPos0, n0 = this.gNrm0, c0 = this.gCol0;
    if (!g || !p0 || !n0 || !mi?.mesh) return;
    try {
      for (let i = 0; i < p0.length; i++) { g.positions![i] = p0[i]!; (g.normals as number[])[i] = n0[i]!; }
      if (c0 && this.gcol) for (let i = 0; i < c0.length; i++) this.gcol[i] = c0[i]!;
      mi.mesh.setPositions(g.positions!); mi.mesh.setNormals(g.normals!); if (this.gcol) mi.mesh.setColors32(this.gcol); mi.mesh.update();
    } catch { /* */ }
  }

  // ── 3. Подключение к миру (KW: после buildOcean) ──
  attach(o: AttachOpts): void {
    if (!this.on || this.failed || !this.app) return;
    this.opts = o;
    try {
      // исключения: океан и ядро шара — исходный transformVS (океан ровный, грубое ядро не вылезает в долинах)
      for (const name of ['kw-ocean', 'kw-globe-core']) {
        const e = o.root.findByName(name) as pc.Entity | null;
        for (const mi of e?.render?.meshInstances ?? []) {
          const m = mi.material as pc.StandardMaterial;
          m.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('transformVS', this.origT);
          m.shaderChunksVersion = '2.18';
          m.update();
        }
      }
      // Джарвис 19.10 (высокие горы): поверхность шара и лоскута — камень на крутом, осыпь, альпийский луг, снег (relief-surface.ts)
      const gm = o.globe?.material as pc.StandardMaterial | undefined;
      if (SURF_NEW && gm && typeof gm.getShaderChunks === 'function') {   // Джарвис 20.10 (fix1, Б1): на Q0 — прежний кусок (дешевле на слабом телефоне)
        gm.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('diffusePS', RLF_DIFFUSE_PS);
        gm.shaderChunksVersion = '2.18';
        this.surfMat = gm; this.setSnow(); gm.update(); this.st.surface = true;
      }
      // Джарвис 20.10 (fix2, Р1): туман земли — свой кусок fogPS у материала шара (он же у лоскута): глубина × uRlfFogT
      if (gm && typeof gm.getShaderChunks === 'function' && this.st.fog && this.origFog) {
        gm.getShaderChunks(pc.SHADERLANGUAGE_GLSL).set('fogPS', this.origFog + FOG_GLSL_T);
        gm.shaderChunksVersion = '2.18'; gm.update();
      }
      // ближний подробный лоскут земли — тот же материал, что у шара; масштаб 2 — метка для шейдера «высоты уже в вершинах»
      const ent = new pc.Entity('kw-relief-patch', this.app);
      ent.addComponent('render', { castShadows: false, receiveShadows: true });
      ent.enabled = false;
      ent.setLocalScale(2, 2, 2);
      o.root.addChild(ent);
      this.patchEnt = ent;
      if (!this.engineDone) { this.patchEngine(); this.engineDone = true; }   // прототипы движка — один раз на страницу
      this.app.on('update', this.tick, this);
      if (this.ready) this.activate();
    } catch (e) { this.fail('attach', e); }
  }
  private patchEngine(): void {
    const self = this;
    // Джарвис 20.10 (fix1, Б1/П4): отсечение и подъём по центру объекта. Высота под центром коробки считается на процессоре
    // один раз (пока центр и террасы те же) и уходит в шейдер одним vec4 на меш-инстанс (uRlfObj) — объект поднимается
    // целиком, без выборок атласа на каждой вершине (и в проходе теней). Сфера отсечения — на поднятом центре, без раздувания.
    // Крупные сборные меши (полугабарит > OBJ_BIG) — по вершинам, как раньше (сфера шире: вершины ложатся по склону).
    type MI = pc.MeshInstance & { isVisibleFunc?: unknown; _rlf?: Float64Array; _rlfV?: Float32Array | null; _rlfBaked?: boolean; _rlfS?: number; _rlfM?: number; _rlfSB?: pc.BoundingBox; _rlfVert?: boolean; _rlfAt?: pc.GraphNode };
    const mip = pc.MeshInstance.prototype as unknown as { _isVisible: (cam: unknown) => boolean; setParameters: (d: pc.GraphicsDevice, f?: number) => void };
    const oVis = mip._isVisible, oSP = mip.setParameters;
    if (typeof oVis !== 'function' || typeof oSP !== 'function') throw new Error('cull');
    // Джарвис 20.10 (fix2, М1): движок подгоняет глубину теневой камеры направленного света по коробкам отбрасывателей
    // (meshInstance.aabb) — логическим, неподнятым: на возвышенности поднятые объекты выпадали из диапазона, тени пропадали.
    // Пока идёт отсечение теней (ShadowRendererDirectional.cull), aabb отбрасывателя — поднятая (центр + H по радиусу; у сборных
    // мешей «по вершинам» — с запасом). Само отсечение (_isVisible) берёт исходную (логическую) коробку через aGet.
    const aDesc = Object.getOwnPropertyDescriptor(pc.MeshInstance.prototype, 'aabb');
    const aGet = aDesc?.get as ((this: MI) => pc.BoundingBox) | undefined;
    const logicalBox = (mi: MI): pc.BoundingBox => (aGet ? aGet.call(mi) : mi.aabb);
    if (aGet && aDesc?.configurable) {
      Object.defineProperty(pc.MeshInstance.prototype, 'aabb', {
        configurable: true, enumerable: aDesc.enumerable, set: aDesc.set,
        get(this: MI): pc.BoundingBox {
          const b = aGet.call(this);
          if (!self.shCull || !this._rlfS) return b;
          const o = this._rlfSB ?? (this._rlfSB = new pc.BoundingBox());
          const c = b.center, l = c.length(); if (l < 1) return b;
          const k = 1 + this._rlfS / l, m = this._rlfM ?? 0;
          o.center.set(c.x * k, c.y * k, c.z * k);
          o.halfExtents.set(b.halfExtents.x + m, b.halfExtents.y + m, b.halfExtents.z + m);
          return o;
        },
      });
      try {
        const sr = (this.app as unknown as { renderer?: { _shadowRendererDirectional?: object } }).renderer?._shadowRendererDirectional;
        const sp = sr ? Object.getPrototypeOf(sr) as { cull?: (...a: unknown[]) => unknown; _rlfWrap?: boolean } : null;
        if (sp && typeof sp.cull === 'function' && !sp._rlfWrap) {
          const oCull = sp.cull; sp._rlfWrap = true;
          sp.cull = function (this: unknown, ...a: unknown[]): unknown {
            self.shCull = self.active && self.shLiftOn;
            try { return oCull.apply(this, a); } finally { self.shCull = false; }
          };
          this.st.shadow = true;
        } else console.warn('[relief] тени — по логическим коробкам (нет ShadowRendererDirectional.cull)');
      } catch (e) { console.warn('[relief] тени', e); }
    } else console.warn('[relief] тени — по логическим коробкам (нет MeshInstance.aabb)');
    const sph = new pc.BoundingSphere(), ZERO = new Float32Array([0, 0, 1, 0]);
    mip._isVisible = function (this: MI, cam: unknown): boolean {
      if (!self.active || !this.visible || this.isVisibleFunc) { this._rlfV = null; this._rlfS = 0; return oVis.call(this, cam); }
      if (this._rlfBaked) { this._rlfV = ZERO; this._rlfS = 0; return oVis.call(this, cam); }   // поднят на процессоре — шейдер не трогает
      const bb = logicalBox(this), c = bb.center, l = c.length();
      if (l < BAND_LO || l > BAND_HI) { this._rlfV = null; this._rlfS = 0; return oVis.call(this, cam); }
      // Дрон 23.10 («в гору эффекты отсоединяются от лошади»): пламя, искры и глаза коня поднимаются на высоту коня (_rlfAt — узел-хозяин), а не земли под собой
      const at = this._rlfAt?.getPosition(), hc = at && at.length() > 1 ? at : c, hl = hc.length();
      let k = this._rlf;
      if (!k) k = this._rlf = new Float64Array(5).fill(NaN);
      if (k[0] !== hc.x || k[1] !== hc.y || k[2] !== hc.z || k[4] !== self.hGen) { k[0] = hc.x; k[1] = hc.y; k[2] = hc.z; k[4] = self.hGen; k[3] = self.hAt(hc.x / hl, hc.y / hl, hc.z / hl); }
      const h = k[3]!, s = h / l, he = bb.halfExtents.length();
      sph.center.set(c.x + c.x * s, c.y + c.y * s, c.z + c.z * s);
      this._rlfS = h;   // Джарвис 20.10 (fix2, М1): подъём коробки для теней
      // Дрон 23.10 («растягивает персонажа на подъёме»): у мешей со скиннингом (герой, конь, мобы) матрица — костей, подъём
      // по вершинам рвёт модель шипами вверх на высоте; такие меши поднимаются только целиком, по центру.
      if (!(this as unknown as { skinInstance?: unknown }).skinInstance && (he > OBJ_BIG || !self.objOn || this._rlfVert)) { this._rlfV = null; this._rlfM = Math.min(he, 60); self.fullMat(this.material); sph.radius = he * 1.5 + 2; }   // Дрон 23.10 («гора парит»): скалы (_rlfVert) — по вершинам, подошва ложится на склон
      else {
        let v = this._rlfV; if (!v) v = this._rlfV = new Float32Array(4);
        v[0] = hc.x / hl; v[1] = hc.y / hl; v[2] = hc.z / hl; v[3] = h;
        this._rlfM = 0;
        sph.radius = he;
      }
      return (cam as { frustum: { containsSphere(s: pc.BoundingSphere): number } }).frustum.containsSphere(sph) > 0;
    };
    // свой vec4 у каждого вызова отрисовки (движок держит значения в общей области — иначе «протекло» бы от соседа)
    const SENT = new Float32Array([0, 0, 0, OBJ_SENT]);
    let sDev: pc.GraphicsDevice | null = null, sId: { setValue(v: unknown): void } | null = null;
    mip.setParameters = function (this: MI, device: pc.GraphicsDevice, passFlag?: number): void {
      oSP.call(this, device, passFlag);
      if (device !== sDev) { sDev = device; sId = device.scope.resolve('uRlfObj'); }
      sId!.setValue(this._rlfV ?? SENT);
    };
    // подписи и метки над головами: точка поднимается перед проекцией
    const ccp = pc.CameraComponent.prototype as unknown as { worldToScreen: (p: pc.Vec3, out?: pc.Vec3) => pc.Vec3 };
    const oW2S = ccp.worldToScreen;
    if (typeof oW2S !== 'function') throw new Error('w2s');
    const tv = new pc.Vec3();
    ccp.worldToScreen = function (this: unknown, p: pc.Vec3, out?: pc.Vec3): pc.Vec3 {
      return oW2S.call(this, self.active ? self.lift(p, tv) : p, out);
    };
  }
  private activate(): void {
    if (!this.on || !this.ready || this.failed || !this.dev || !this.base) return;
    try {
      this.uploadAtlas();
      if (!this.cloudTex) this.buildCloudTex();
      this.dev.scope.resolve('uRlf').setValue(new Float32Array([1, R, this.n, this.M]));
      if (this.geom) this.globeNormals();
      this.patchDirty = true;
      console.info('[relief] on', 'n', this.n, 'загрузка', this.st.loadMs, 'мс,', this.st.decoder, 'нормали шара', this.st.globeNormalsMs, 'мс');
    } catch (e) { this.fail('activate', e); }
  }
  private uploadAtlas(): void {
    const dev = this.dev!, M = this.M, W = 3 * M, H = 2 * M, hs = this.hs!, q = this.q;
    if (!this.tex) this.tex = new pc.Texture(dev, { name: 'rlfAtlas', width: W, height: H, format: pc.PIXELFORMAT_R16F, mipmaps: false, minFilter: pc.FILTER_NEAREST, magFilter: pc.FILTER_NEAREST, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
    // пишем прямо в буфер текстуры (движок держит его для восстановления после потери контекста — второй копии не делаем)
    const half = this.tex.lock() as unknown as Uint16Array;
    if (!(half instanceof Uint16Array) || half.length !== W * H) { this.tex.unlock(); throw new Error('atlas lock ' + (half as unknown as { length: number }).length); }
    const lut = new Map<number, number>();
    for (let f = 0; f < 6; f++) {
      const ox = (f % 3) * M, oy = Math.floor(f / 3) * M;
      for (let j = 0; j < M; j++) {
        const src = (f * M + j) * M, dst = (oy + j) * W + ox;
        for (let i = 0; i < M; i++) { const v = hs[src + i]!; let h = lut.get(v); if (h === undefined) { h = toHalf(v / q); lut.set(v, h); } half[dst + i] = h; }
      }
    }
    this.tex.unlock();
    dev.scope.resolve('uRlfTex').setValue(this.tex);
    this.st.uploads++;
  }
  /** Джарвис 20.10 (fix1, С2): весь атлас — перекодирование кусками ≤ SLICE_MS за кадр прямо в копию уровня, заливка разом. */
  private *atlasGen(): Generator<void, void, unknown> {
    const tex = this.tex as unknown as { _levels?: unknown[]; upload?: () => void } | null;
    const lvl = tex?._levels?.[0];
    if (!tex || !(lvl instanceof Uint16Array) || typeof tex.upload !== 'function') { this.uploadAtlas(); return; }
    const M = this.M, W = 3 * M, hs = this.hs!, q = this.q;
    let t0 = performance.now();
    for (let f = 0; f < 6; f++) {
      const ox = (f % 3) * M, oy = Math.floor(f / 3) * M;
      for (let j = 0; j < M; j++) {
        const src = (f * M + j) * M, dst = (oy + j) * W + ox;
        for (let i = 0; i < M; i++) lvl[dst + i] = toHalf(hs[src + i]! / q);
        if (performance.now() - t0 > SLICE_MS) { yield; t0 = performance.now(); }
      }
    }
    tex.upload();
    this.st.uploads++;
  }
  /**
   * Джарвис 20.10 (fix1, С2): залить в атлас только прямоугольники узлов вокруг изменённых террас (texSubImage2D), копию
   * уровня в текстуре (её движок держит для восстановления контекста) — поправить на месте. Нет доступа — весь атлас.
   */
  private uploadRects(circles: number[][]): boolean {   // Джарвис 20.10 (fix2): false — пришлось залить весь атлас
    const tex = this.tex as unknown as { _levels?: unknown[]; impl?: { _glTexture?: unknown } } | null;
    const dev = this.dev as unknown as { gl?: WebGL2RenderingContext; activeTexture?: (u: number) => void; bindTexture?: (t: unknown) => void; setUnpackFlipY?: (v: boolean) => void; setUnpackPremultiplyAlpha?: (v: boolean) => void } | null;
    const lvl = tex?._levels?.[0], gl = dev?.gl;
    if (!tex || !dev || !gl || !(lvl instanceof Uint16Array) || !tex.impl?._glTexture || typeof dev.bindTexture !== 'function' || typeof dev.activeTexture !== 'function') { this.uploadAtlas(); return false; }
    const M = this.M, W = 3 * M, hs = this.hs!, q = this.q;
    try {
      for (const c of circles) {
        for (const [f, i0, j0, i1, j1] of RC.circleBoxes(c, c[3]!, this.n, R)) {
          const ox = (f! % 3) * M + i0!, oy = Math.floor(f! / 3) * M + j0!, w = i1! - i0! + 1, h = j1! - j0! + 1;
          const sub = new Uint16Array(w * h);
          for (let j = 0; j < h; j++) {
            const src = (f! * M + j0! + j) * M + i0!, dst = (oy + j) * W + ox;
            for (let i = 0; i < w; i++) { const v = toHalf(hs[src + i]! / q); lvl[dst + i] = v; sub[j * w + i] = v; }
          }
          dev.activeTexture(0); dev.bindTexture(this.tex);
          dev.setUnpackFlipY?.(false); dev.setUnpackPremultiplyAlpha?.(false);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, ox, oy, w, h, gl.RED, gl.HALF_FLOAT, sub);
          this.st.terrRect++;
        }
      }
    } catch (e) { console.warn('[relief] атлас частями', e); this.uploadAtlas(); return false; }
    return true;
  }
  /**
   * Джарвис 20.10 (fix1, Б1): карта облаков 256×128 (равнопромежуточная): r — min(H, CLOUD_CAP)/CLOUD_CAP, g — прозрачность
   * облаков у высоких гор (наибольшая H в круге ~180 ед.: 60 → 1, 160 → 0). Раньше это считала каждая вершина облаков (18 выборок).
   */
  private buildCloudTex(): void {
    const dev = this.dev!, base = this.base!, W = 256, H = 128, t0 = performance.now();
    const hh = new Float32Array(W * H), tmp = new Float32Array(W * H), A = 180 / R, dl = (2 * Math.PI) / W;
    for (let j = 0; j < H; j++) {
      const lat = ((j + 0.5) / H - 0.5) * Math.PI, y = Math.sin(lat), cl = Math.cos(lat);
      for (let i = 0; i < W; i++) { const lon = ((i + 0.5) / W - 0.5) * 2 * Math.PI; hh[j * W + i] = RC.sampleH(base, this.n, this.q, cl * Math.cos(lon), y, cl * Math.sin(lon)); }
    }
    for (let j = 0; j < H; j++) {
      const lat = ((j + 0.5) / H - 0.5) * Math.PI, rw = Math.min(W >> 1, Math.ceil(A / (Math.max(0.03, Math.cos(lat)) * dl)));
      for (let i = 0; i < W; i++) { let m = -1e9; for (let o = -rw; o <= rw; o++) { const v = hh[j * W + ((i + o + W) % W)]!; if (v > m) m = v; } tmp[j * W + i] = m; }
    }
    const rh = Math.ceil(A / (Math.PI / H)), data = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let m = -1e9; for (let o = -rh; o <= rh; o++) { const v = tmp[Math.max(0, Math.min(H - 1, j + o)) * W + i]!; if (v > m) m = v; }
      const k = (j * W + i) * 4;
      data[k] = Math.round(Math.max(0, Math.min(1, hh[j * W + i]! / CLOUD_CAP)) * 255);
      data[k + 1] = Math.round((1 - sst(60, 160, m)) * 255); data[k + 2] = 0; data[k + 3] = 255;
    }
    const tex = new pc.Texture(dev, { name: 'rlfCloud', width: W, height: H, format: pc.PIXELFORMAT_RGBA8, mipmaps: false, minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
    (tex.lock() as unknown as Uint8Array).set(data); tex.unlock();
    dev.scope.resolve('uRlfCloud').setValue(tex);
    this.cloudTex = tex;
    this.st.cloudMs = Math.round(performance.now() - t0);
  }

  // ── высоты на процессоре ──
  /** Высота (ед.) в единичном направлении — с террасами, как рисуется. */
  hAt(x: number, y: number, z: number): number { return this.hs ? RC.sampleH(this.hs, this.n, this.q, x, y, z) : 0; }
  /** Запечённая высота в единичном направлении (без террас, без нормировки) — сверка с Node бит в бит. */
  hb(x: number, y: number, z: number): number { return this.base ? RC.sampleH(this.base, this.n, this.q, x, y, z) : NaN; }
  /** Высота точки/направления (любой длины) с террасами; рельеф не готов — 0. */
  h(d: V3): number { if (!this.active) return 0; const l = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z) || 1; return this.hAt(d.x / l, d.y / l, d.z / l); }
  /** Высота без террас (запечённая) — для правила квадрата и высоты террас. */
  hBase(d: V3): number { if (!this.active || !this.base) return 0; const l = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z) || 1; return RC.sampleH(this.base, this.n, this.q, d.x / l, d.y / l, d.z / l); }
  /** Точка как на экране: у поверхности — поднята на H по своему направлению (out можно не давать). */
  lift(p: V3, out?: pc.Vec3): pc.Vec3 {
    const o = out ?? new pc.Vec3();
    const l = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z);
    if (!this.active || l < BAND_LO || l > BAND_HI) return o.set(p.x, p.y, p.z);
    const k = 1 + this.hAt(p.x / l, p.y / l, p.z / l) / l;
    return o.set(p.x * k, p.y * k, p.z * k);
  }
  /**
   * Джарвис 20.10 (fix1, Б1): сборные меши, поднятые на процессоре (изгороди владений — 41 тыс. вершин рядом с лордом):
   * bakeH — высота для вершин (рельеф не рисуется — 0), baked(mi) — шейдер такой меш не поднимает, bakeGen меняется, когда
   * меш пора пересобрать (рельеф включился/выключился, сменились террасы).
   */
  bakeH(x: number, y: number, z: number): number { return this.active ? this.hAt(x, y, z) : 0; }
  baked(mi: pc.MeshInstance): void { if (RELIEF_GATE) (mi as unknown as { _rlfBaked?: boolean })._rlfBaked = true; }   // fix2: без шлюза — меш не трогаем
  get bakeGen(): number { return this.active ? this.hGen : -2; }
  /** Джарвис 20.10 (fix1, С3): габарит предмета (логический) → как на экране: объект поднят целиком на H под центром. */
  liftBox(box: pc.BoundingBox): void {
    if (!this.active) return;
    const c = box.center, l = c.length();
    if (l < BAND_LO || l > BAND_HI) return;
    c.mulScalar(1 + this.hAt(c.x / l, c.y / l, c.z / l) / l);
  }
  /**
   * Джарвис 20.10 (fix2, М2): точка позади камеры — как на экране. Камера поднята (liftCam), а worldToScreen поднимает и точку,
   * поэтому сравнивать надо поднятую точку с настоящей позицией камеры (было: логическая точка против поднятой камеры — на
   * холмах подписи зеркалились, тап выбирал позади). Рельефа нет — ровно прежняя формула KW (бит в бит).
   */
  behind(p: pc.Vec3, cam: pc.Entity): boolean {
    if (!this.active) return p.clone().sub(cam.getPosition()).dot(cam.forward) <= 0;
    return this.lift(p, this.bv).sub(cam.getPosition()).dot(cam.forward) <= 0;
  }
  /** Джарвис 20.10 (fix2, М4): уклон земли в направлении d круче deg° (факелы троп на стенах ущелий не ставим). Рельефа нет — false. */
  steepAt(d: V3, deg: number): boolean {
    if (!this.active) return false;
    const l = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z) || 1, x = d.x / l, y = d.y / l, z = d.z / l, B = RC.basis(x, y, z), e = 3 / R;
    const at = (a: number, b: number): number => { const px = x + (B[0]! * a + B[3]! * b) * e, py = y + (B[1]! * a + B[4]! * b) * e, pz = z + (B[2]! * a + B[5]! * b) * e, pl = Math.sqrt(px * px + py * py + pz * pz); return this.hAt(px / pl, py / pl, pz / pl); };
    const gx = (at(1, 0) - at(-1, 0)) / 6, gy = (at(0, 1) - at(0, -1)) / 6;
    return Math.sqrt(gx * gx + gy * gy) > Math.tan(deg * Math.PI / 180);
  }
  /**
   * Камера: подъём по своей точке, плавно сходит на нет при отлёте в космос (R+200…R+700). Запоминает логическую позицию.
   * Джарвис 20.10 (fix1, П2/С4): с hero (третье лицо) глаз поднимается на высоту земли под героем (рамка кадра как на ровном,
   * без скачков над стенами ущелий), затем отрезок «голова → глаз» проверяется над землёй (шаг 3 ед., просвет 1,5 ед.):
   * если склон закрывает героя — глаз поднимается до просвета (не выше 1,2 длины отрезка), не хватает — придвигается к герою.
   * Подъём и приближение — сразу (иначе склон в кадре), обратно — плавно (≈0,35 с).
   */
  liftCam(p: pc.Vec3, hero?: pc.Vec3): pc.Vec3 {
    if (!RELIEF_GATE) return p;   // Джарвис 20.10 (fix2): без шлюза — как бета
    (this.camL ??= new pc.Vec3()).copy(p);
    if (!this.active) return p;
    const l = p.length(); if (l < 1) return p;
    const w = (1 - sst(R + 200, R + 700, l)) * sst(R - 400, R - 40, l);
    if (w <= 0) { this.fogAt(l); this.cs.t = 0; return p; }
    if (hero) return this.cam3(p, hero, w);
    const k = 1 + (this.hAt(p.x / l, p.y / l, p.z / l) * w) / l;
    this.fogAt(l * k);   // Джарвис 19.10 (высокие горы): дымка редеет выше камеры
    return this.cv.copy(p).mulScalar(k);
  }
  private cam3(p: pc.Vec3, hero: pc.Vec3, w: number): pc.Vec3 {
    const lh = hero.length(), lp = p.length(); if (lh < 1) return p;
    const ux = hero.x / lh, uy = hero.y / lh, uz = hero.z / lh;
    const hH = this.hAt(ux, uy, uz) * w, kh = lh + hH + CAM_HEAD;
    const Hx = ux * kh, Hy = uy * kh, Hz = uz * kh;   // голова героя (поднята)
    const ke = 1 + hH / lp, dx = p.x * ke - Hx, dy = p.y * ke - Hy, dz = p.z * ke - Hz;   // глаз — на высоте земли под героем
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let need = 0, sBlock = 2;
    if (len > 0.5) {
      const steps = Math.max(2, Math.ceil(len / CAM_STEP));
      for (let i = 1; i <= steps; i++) {
        const s = i / steps, x = Hx + dx * s, y = Hy + dy * s, z = Hz + dz * s, r = Math.sqrt(x * x + y * y + z * z);
        const g = R + this.hAt(x / r, y / r, z / r) * w + CAM_CLEAR;
        if (r < g) { const dn = (g - r) / s; if (dn > need) need = dn; if (s < sBlock) sBlock = s; }
      }
    }
    let upR = need, kkR = 1;
    const maxUp = 1.2 * len + 2;
    if (need > maxUp) {
      const kk = sBlock - CAM_STEP / Math.max(len, 1);
      if (kk * len >= 4) { kkR = kk; upR = 0; } else upR = maxUp;
    }
    const now = performance.now(), cs = this.cs, dt = cs.t ? Math.min(0.2, (now - cs.t) / 1000) : 1;
    cs.t = now;
    const a = 1 - Math.exp(-dt / CAM_TAU);
    cs.up = upR >= cs.up ? upR : cs.up + (upR - cs.up) * a;
    cs.kk = kkR <= cs.kk ? kkR : cs.kk + (kkR - cs.kk) * a;
    let x = Hx + dx * cs.kk, y = Hy + dy * cs.kk, z = Hz + dz * cs.kk;
    if (cs.up > 0.001) { const k2 = 1 + cs.up / Math.sqrt(x * x + y * y + z * z); x *= k2; y *= k2; z *= k2; }
    this.st.camUp = cs.up; this.st.camK = cs.kk;
    this.fogAt(Math.sqrt(x * x + y * y + z * z));   // Джарвис 19.10 (высокие горы): дымка редеет выше камеры
    return this.cv.set(x, y, z);
  }
  /**
   * Джарвис 20.10 (fix1, П3): на материке цель обычной камеры поднимается так, чтобы взгляд вниз был не круче ~16°: горизонт —
   * в верхней трети кадра (поле 58°), горы и дальние холмы в кадре, герой — ниже середины. dy — глаз выше цели (ед.),
   * dx — по горизонтали, farT — уход в космос (0…1), isle — Остров Нубов (там как было). Рельеф выключен — 0.
   */
  camRaise(dy: number, dx: number, farT: number, isle: boolean): number {
    if (!this.active || this.noRaise || isle || !(dx > 0) || farT >= 1) return 0;
    const ex = dy - dx * CAM_PITCH_TAN;
    return ex > 0 ? ex * (1 - farT) : 0;
  }
  /** Джарвис 19.10 (высокие горы): высота камеры — в дымку по высоте (выше камеры на FOG_DH+ ед. дымка реже). */
  private fogAt(r: number): void {
    if (!this.st.fog || !this.dev) return;
    this.fogV[0] = 1; this.fogV[1] = r + FOG_DH;
    this.dev.scope.resolve('uRlfFog').setValue(this.fogV);
  }
  /** Джарвис 19.10 (высокие горы): снеговая линия сезона — в материал шара. */
  private setSnow(): void {
    try { this.surfMat?.setParameter('uRlfSurf', [SNOW_LINE[this.seasonIdx] ?? 330, 40, R, 1]); } catch { /* */ }
  }
  /** Трава сезона без «квадратной сетки» и снеговая линия (Джарвис 19.10, relief-surface.ts); рельеф выключен — null, прежняя текстура. */
  seasonTex(dev: pc.GraphicsDevice, season: number): pc.Texture | null {
    if (!this.on) return null;
    this.seasonIdx = ((season % 4) + 4) % 4; this.setSnow();
    try { return makeSeasonTex(dev, this.seasonIdx); } catch (e) { console.warn('[relief] season', e); return null; }
  }
  /** Цель взгляда: тот же плавный подъём, что у камеры, без запоминания. */
  liftSoft(p: pc.Vec3): pc.Vec3 {
    if (!this.active) return p;
    const l = p.length(); if (l < 1) return p;
    const w = (1 - sst(R + 200, R + 700, l)) * sst(R - 400, R - 40, l);
    if (w <= 0) return p;
    return this.sv.copy(p).mulScalar(1 + (this.hAt(p.x / l, p.y / l, p.z / l) * w) / l);
  }
  /** Логическая (до подъёма) позиция камеры — небу (атмосфера считает рассеяние от неё). */
  camLogical(fallback: pc.Vec3): pc.Vec3 { return this.active && this.camL ? this.camL : fallback; }
  /**
   * Джарвис 20.10 (camrevert): камера как до рельефа. Общий сдвиг глаза и цели взгляда: вверх (по вертикали героя) на высоту
   * земли под героем — угол, дистанция, ввод и плавность ровно как без рельефа. clear: если глаз всё равно ниже склона
   * + CAM_CLEAR — тот же общий сдвиг чуть выше (угол не меняется). Без шлюза / рельеф выключен — нулевой сдвиг (эталон бит в бит).
   */
  camShift(eye: pc.Vec3, hero: pc.Vec3, clear = true): pc.Vec3 {
    const o = this.ov.set(0, 0, 0);
    if (!RELIEF_GATE) return o;
    (this.camL ??= new pc.Vec3()).copy(eye);
    if (!this.active) return o;
    const l = eye.length(), lh = hero.length(); if (l < 1 || lh < 1) return o;
    const w = (1 - sst(R + 200, R + 700, l)) * sst(R - 400, R - 40, l);
    if (w <= 0) { this.fogAt(l); return o; }
    const ux = hero.x / lh, uy = hero.y / lh, uz = hero.z / lh;
    let dh = this.hAt(ux, uy, uz) * w;
    let x = eye.x + ux * dh, y = eye.y + uy * dh, z = eye.z + uz * dh, r = Math.sqrt(x * x + y * y + z * z);
    if (clear && r > 1) {
      const g = R + this.hAt(x / r, y / r, z / r) * w + CAM_CLEAR;
      if (r < g) { dh += g - r; x = eye.x + ux * dh; y = eye.y + uy * dh; z = eye.z + uz * dh; r = Math.sqrt(x * x + y * y + z * z); }
    }
    this.st.camUp = dh; this.st.camK = 1;
    this.fogAt(r);
    return o.set(ux * dh, uy * dh, uz * dh);
  }

  /** Множитель скорости героя по уклону (смотрим на 4 ед. вперёд). Полёт, судно, паром — 1. */
  slopeMul(dir: V3, mv: V3, riding: boolean, free: boolean): number {
    if (!this.logic || free) return 1;   // Джарвис 20.10 (fix1, м2): от данных, не от отрисовки
    const l = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z) || 1, e = 4 / R;
    const x = dir.x / l, y = dir.y / l, z = dir.z / l;
    const h0 = this.hAt(x, y, z);
    let px = x + mv.x * e, py = y + mv.y * e, pz = z + mv.z * e; const pl = Math.sqrt(px * px + py * py + pz * pz); px /= pl; py /= pl; pz /= pl;
    const g = (this.hAt(px, py, pz) - h0) / 4;
    const a = Math.atan(Math.abs(g)) * 180 / Math.PI;
    if (g >= 0) {
      if (riding) return a <= 4 ? 1 : Math.max(0.30, 1 - 0.65 * (a - 4) / 26);
      return a <= 6 ? 1 : Math.max(0.35, 1 - 0.6 * (a - 6) / 29);
    }
    if (riding) return a <= 15 ? 1 : Math.max(0.6, 1 - 0.4 * (a - 15) / 20);
    return a <= 20 ? 1 : Math.max(0.75, 1 - 0.25 * (a - 20) / 20);
  }
  /** Слишком круто для квадрата: перепад запечённых высот под формой (центр, 16 точек границы, 8 полурадиуса) > 30. */
  sqSteep(spot: V3, f: number[] | null | undefined): boolean {
    if (!this.logic || !this.base) return false;   // Джарвис 20.10 (fix1, м2): от данных, не от отрисовки
    const l = Math.sqrt(spot.x * spot.x + spot.y * spot.y + spot.z * spot.z) || 1;
    return RC.spread(this.base, this.n, this.q, R, [spot.x / l, spot.y / l, spot.z / l], f) > SQ_STEEP;
  }
  /** Палец по земле: луч ∩ (R + H). Возвращает точку на логической сфере в том же направлении; undefined — рельефа нет. */
  pickRay(o: pc.Vec3, d: pc.Vec3): pc.Vec3 | null | undefined {
    if (!this.active) return undefined;
    const hit = (r: number): number => { const b = o.dot(d), c = o.lengthSq() - r * r, D = b * b - c; if (D < 0) return -1; const s = Math.sqrt(D); let t = -b - s; if (t < 0) t = -b + s; return t; };
    const top = R + RELIEF_TOP, inside = o.length() <= top;   // Джарвис 19.10 (высокие горы): вершины до R+560; камера внутри — ищем от неё
    const tIn = inside ? 0 : Math.max(0, hit(top)), tEnd = hit(R);
    const tMax = tEnd >= 0 ? tEnd : tIn + 4000;
    if (!inside && hit(top) < 0 && tEnd < 0) return null;
    const p = new pc.Vec3();
    const below = (t: number): boolean => { p.copy(d).mulScalar(t).add(o); const l = p.length(); return l <= R + this.hAt(p.x / l, p.y / l, p.z / l); };
    let t0 = tIn, t1 = -1;
    for (let t = tIn; t <= tMax + 4; t += 4) { if (below(t)) { t1 = t; break; } t0 = t; }
    if (t1 < 0) return tEnd >= 0 ? o.clone().add(d.clone().mulScalar(tEnd)) : null;
    for (let i = 0; i < 12; i++) { const m = (t0 + t1) / 2; if (below(m)) t1 = m; else t0 = m; }
    p.copy(d).mulScalar(t1).add(o);
    return p.normalize().mulScalar(R);
  }

  // ── 4. Террасы под квадратами и постройками «Новых Земель» (одинаково у всех: ключи по порядку, высота от запечённой) ──
  // Джарвис 20.10 (fix1):
  //  • П1 — ровная часть постройки = её настоящий габарит (BLD_R) + 2 (ядро) + PAD; спорный узел — сначала тому, в чьём ядре
  //    он лежит; постройка, чья ровная часть подходит к уже стоящей террасе ближе min(1,2·Δh + 4, 40) ед., берёт её высоту
  //    (общая площадка: квадраты и поместья — своя высота; постройки — по убыванию габарита, затем по ключу);
  //  • С2 — вход только геометрия (центр, форма, уровень, квадрат, вид и место постройки), кэш по ключу; пересчёт — только
  //    узлов вокруг изменённых террас, кусками ≤ 3 мс за кадр, запись в высоты разом; в атлас — только эти прямоугольники;
  //  • П5 — своя терраса из тех же чисел, что уходят на сервер (r5 и нормировка pc.Vec3), как у других игроков.
  readonly terraces = {
    sync: (uid: string, est: EstLike | null, others: Map<string, OtherLike>, blds: Map<string, BldLike>, dirOf: (b: BldLike) => V3 | null | undefined): void => {
      if (!this.logic) return;
      const now = performance.now(); if (now - this.terrT < 700 || this.tJob) return; this.terrT = now;
      const mark = ++this.rawSeen;
      let changed = false;
      if (est && est.hall && est.hall.length === 3) {
        const h = est.hall, r5 = (v: number): number => Math.round(v * 1e5) / 1e5;
        const v = new pc.Vec3(r5(h[0]!), r5(h[1]!), r5(h[2]!)).normalize();
        if (this.rawEst('e:' + uid, v, est.lv ?? 1, !!est.sq, est.sq ? est.sf ?? null : null, mark)) changed = true;
      }
      for (const [k, e] of others) if (k !== uid && e.rec.o !== uid && this.rawEst('e:' + e.rec.o, e.dir, e.lv, !!e.rec.s, e.f ?? null, mark)) changed = true;
      for (const [k, b] of blds) if (this.rawBld('b:' + k, b, dirOf, mark)) changed = true;
      // Джарвис 20.10 (fix2, М5б): плиты недр — сущности 'kw-secret-grave' прямо в корне планеты (есть только у тех, кому недра
      // открыты): под каждой — ровная площадка, как под постройкой (плита и яма не висят краем на склоне). Места плит берутся
      // из сцены (плита появляется, когда лорд ближе ~450 ед.) и запоминаются до перезагрузки — земля не «дышит», когда плита
      // уходит из вида; после уравнивания земли площадки переедут вместе с плитами сами.
      const root = this.opts?.root;
      if (root) {
        for (const ch of root.children) {
          if (ch.name !== 'kw-secret-grave') continue;
          const p = (ch as pc.Entity).getPosition(), l = p.length(); if (!(l > 1)) continue;
          if (!this.graves.some((g) => (g.x * p.x + g.y * p.y + g.z * p.z) / l > 1 - 1e-7)) this.graves.push({ x: p.x / l, y: p.y / l, z: p.z / l });
        }
        this.graves.forEach((dir, gi) => { if (this.rawBld('g:' + gi, { id: 'g' + gi, key: 'kw_grave', pid: -1, slot: gi, sig: '', dir }, () => dir, mark)) changed = true; });
      }
      for (const [k, r] of this.raw) if (r.seen !== mark) { this.raw.delete(k); changed = true; }
      if (changed) this.startTerr();
    },
    list: (): Terr[] => this.terr,
  };
  private rawEst(key: string, d: V3, lv: number, sq: boolean, f: number[] | null | undefined, mark: number): boolean {
    const ff = f && f.length === 32 ? f : null, s = sq ? 1 : 0;
    let r = this.raw.get(key);
    if (r && r.inp.length === (ff ? 37 : 5) && r.inp[0] === d.x && r.inp[1] === d.y && r.inp[2] === d.z && r.inp[3] === lv && r.inp[4] === s) {
      let same = true;
      if (ff) for (let i = 0; i < 32; i++) if (r.inp[5 + i] !== ff[i]) { same = false; break; }
      if (same) { r.seen = mark; return false; }
    }
    const l = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z);
    if (!(l > 0)) { if (r) this.raw.delete(key); return !!r; }
    const c = [d.x / l, d.y / l, d.z / l], base = this.base!, add = 6;
    // квадрат: ровно по его форме (32 луча) + 6, переход 30…80 по перепаду; поместье без квадрата — круг 60 + 20·уровень
    const r0 = sq ? 50 : 60 + 20 * Math.max(1, Math.min(6, Math.floor(lv || 1)));
    const sp = RC.spread(base, this.n, this.q, R, c, ff ? ff.map((v) => v + add) : new Array(32).fill(r0 + add));
    const inp = [d.x, d.y, d.z, lv, s]; if (ff) for (const v of ff) inp.push(v);
    r = { key, kind: 0, c, f: ff ? ff.slice() : null, B: ff ? RC.basis(c[0]!, c[1]!, c[2]!) : null, r0, add, wMin: 30, wMax: 80, hN: RC.sampleH(base, this.n, this.q, c[0]!, c[1]!, c[2]!), sp, rfMax: (ff ? Math.max(...ff) : r0) + add + PAD, inp, ik: '', hT: 0, seen: mark };
    this.raw.set(key, r);
    return true;
  }
  private rawBld(key: string, b: BldLike, dirOf: (b: BldLike) => V3 | null | undefined, mark: number): boolean {
    let r = this.raw.get(key);
    const bd = b.dir;
    if (r && r.ik === b.key && r.inp[0] === b.pid && r.inp[1] === b.slot && (bd ? r.inp.length === 5 && r.inp[2] === bd.x && r.inp[3] === bd.y && r.inp[4] === bd.z : r.inp.length === 2)) { r.seen = mark; return false; }
    const inp = bd ? [b.pid, b.slot, bd.x, bd.y, bd.z] : [b.pid, b.slot];
    const d = dirOf(b), l = d ? Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z) : 0;
    if (!d || !(l > 0)) {   // места нет (верфь без берега) — помним, чтобы не искать каждый раз
      const had = !!r && r.kind >= 0;
      this.raw.set(key, { key, kind: -1, c: [0, 0, 1], f: null, B: null, r0: 0, add: 0, wMin: 0, wMax: 0, hN: 0, sp: 0, rfMax: 0, inp, ik: b.key, hT: 0, seen: mark });
      return had;
    }
    const c = [d.x / l, d.y / l, d.z / l], base = this.base!, r0 = bldTerrR(b.key), add = 2;
    const sp = RC.spread(base, this.n, this.q, R, c, new Array(32).fill(r0 + add));
    r = { key, kind: 1, c, f: null, B: null, r0, add, wMin: 24, wMax: 60, hN: RC.sampleH(base, this.n, this.q, c[0]!, c[1]!, c[2]!), sp, rfMax: r0 + add + PAD, inp, ik: b.key, hT: 0, seen: mark };
    this.raw.set(key, r);
    return true;
  }
  /** Общие высоты (П1), сравнение с применёнными террасами, задание пересчёта (С2). */
  private startTerr(): void {
    const byKey = (a: { key: string }, b: { key: string }): number => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    const es: RawT[] = [], bs: RawT[] = [];
    for (const r of this.raw.values()) if (r.kind === 0) es.push(r); else if (r.kind === 1) bs.push(r);
    es.sort(byKey);
    bs.sort((a, b) => b.r0 - a.r0 || byKey(a, b));
    const G = 0.125, grid = new Map<number, RawT[]>(), cell = (v: number): number => Math.floor((v + 1) / G);
    const put = (e: RawT): void => { const k = (cell(e.c[0]!) * 32 + cell(e.c[1]!)) * 32 + cell(e.c[2]!); const a = grid.get(k); if (a) a.push(e); else grid.set(k, [e]); };
    for (const e of es) { e.hT = e.hN; put(e); }
    for (const b of bs) {
      let best: RawT | null = null, bg = Infinity;
      const cx = cell(b.c[0]!), cy = cell(b.c[1]!), cz = cell(b.c[2]!), rb = b.r0 + b.add + PAD;
      for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const arr = grid.get((ix * 32 + iy) * 32 + iz); if (!arr) continue;
        for (const o of arr) {
          const dx = b.c[0]! - o.c[0]!, dy = b.c[1]! - o.c[1]!, dz = b.c[2]! - o.c[2]!, dd = Math.sqrt(dx * dx + dy * dy + dz * dz) * R;
          if (dd > rb + o.rfMax + 40) continue;
          const gap = dd - rb - ((o.f ? RC.shapeR(o.f, o.B!, o.c, b.c) : o.r0) + o.add + PAD), dh = Math.abs(b.hN - o.hT);
          if (gap < Math.min(1.2 * dh + 4, 40) && (gap < bg || (gap === bg && best !== null && o.key < best.key))) { best = o; bg = gap; }
        }
      }
      b.hT = best ? best.hT : b.hN;
      put(b);
    }
    const T: Terr[] = [];
    for (const r of es.concat(bs)) T.push({ key: r.key, c: r.c, f: r.f, r0: r.r0, add: r.add, core: 2, w: Math.max(r.wMin, Math.min(r.wMax, 1.4 * (r.sp + Math.abs(r.hT - r.hN)))), hT: r.hT });
    T.sort(byKey);
    const prev = this.terrApplied, next = new Map<string, Terr>(), circles: number[][] = [];
    const same = (a: Terr, b: Terr): boolean => {
      if (a.c[0] !== b.c[0] || a.c[1] !== b.c[1] || a.c[2] !== b.c[2] || a.r0 !== b.r0 || a.add !== b.add || a.core !== b.core || a.w !== b.w || a.hT !== b.hT) return false;
      if (!a.f || !b.f) return a.f === b.f;
      for (let i = 0; i < 32; i++) if (a.f[i] !== b.f[i]) return false;
      return true;
    };
    for (const t of T) {
      next.set(t.key, t);
      const o = prev.get(t.key);
      if (o && same(o, t)) continue;
      if (o) circles.push([o.c[0]!, o.c[1]!, o.c[2]!, RC.terraceReach(o, PAD)]);
      circles.push([t.c[0]!, t.c[1]!, t.c[2]!, RC.terraceReach(t, PAD)]);
    }
    for (const [k, o] of prev) if (!next.has(k)) circles.push([o.c[0]!, o.c[1]!, o.c[2]!, RC.terraceReach(o, PAD)]);
    if (!circles.length) { this.terr = T; this.terrApplied = next; return; }
    const full = prev.size === 0 || circles.length > 48;
    // в атлас — только прямоугольники вокруг изменённых террас; при полном пересчёте — вокруг всех прежних и новых
    let up = circles;
    if (full) { up = []; for (const t of T) up.push([t.c[0]!, t.c[1]!, t.c[2]!, RC.terraceReach(t, PAD)]); for (const o of prev.values()) up.push([o.c[0]!, o.c[1]!, o.c[2]!, RC.terraceReach(o, PAD)]); }
    const it = this.terrGen(T, next, full ? null : circles, up);
    this.st.terrJobs++;
    if (this.active) { this.tJob = { it, ms: 0 }; return; }
    for (let r = it.next(); !r.done; r = it.next()) { /* без отрисовки — сразу целиком */ }
  }
  /** Пересчёт террас частями (≤ SLICE_MS за кадр); запись в высоты, атлас и лоскут — в последнем куске, разом. */
  private *terrGen(T: Terr[], next: Map<string, Terr>, circles: number[][] | null, up: number[][]): Generator<void, void, unknown> {
    const n = this.n, q = this.q, PA = this.PA!, base = this.base!;
    let t0 = performance.now();
    const touched = new Map<number, number[]>();
    let list: number[] | null = null;
    if (circles) { this.mark ??= new Uint8Array(base.length); list = RC.terraceMark(n, R, PA, circles, this.mark, []); }
    for (const t of T) {
      if (circles && !RC.terraceHits(t, PAD, R, circles)) continue;
      RC.terraceTouch(t, n, R, PA, PAD, touched, circles ? this.mark : null);
      if (performance.now() - t0 > SLICE_MS) { yield; t0 = performance.now(); }
    }
    const tc = performance.now(), hs = this.hs!;
    if (!circles) hs.set(base);
    this.st.terrNodes = RC.terraceCommit(base, hs, q, touched, list);
    // AP 10.11 (судно парит): площадка квадрата/постройки у берега заходила на воду и поднимала дно до ~10 ед. над морем —
    // чужие и свои суда висели в воздухе, лорды стояли на «сухом дне». В воде узел возвращаем к естественной высоте (на море 0).
    const wet = this.wetAt;
    if (wet) {
      const M = n + 1, MM = M * M, D = [0, 0, 0];
      for (const idx of touched.keys()) {
        if (hs[idx]! <= base[idx]!) continue;
        const f = Math.floor(idx / MM), r = idx - f * MM, j = Math.floor(r / M);
        RC.nodeDir(f, idx - f * MM - j * M, j, PA, D);
        if (wet(D[0]!, D[1]!, D[2]!)) hs[idx] = base[idx]!;
      }
    }
    if (list) for (const idx of list) this.mark![idx] = 0;
    this.terr = T; this.terrApplied = next; this.st.terraces = T.length; this.hGen++;
    this.st.terrCommitMs = Math.round((performance.now() - tc) * 10) / 10;
    if (!this.active) return;
    // атлас (по нему поднимаются только сборные меши и свои шейдеры): немного кругов — прямоугольниками, много — весь, частями
    // Джарвис 20.10 (fix2, Р9): при входе в мир (все террасы разом) — тоже прямоугольниками, по 4 круга за кадр: раньше весь атлас
    // (1,8 МБ) заливался одним куском — 40–200 мс в безголовом браузере; весь атлас — только если кругов очень много
    if (up.length <= 6) this.uploadRects(up);
    else if (up.length <= 160) { for (let i = 0; i < up.length; i += 4) { yield; if (!this.uploadRects(up.slice(i, i + 4))) break; } }
    else { yield; yield* this.atlasGen(); }
    const pc0 = this.patchC;
    if (!circles || !pc0) this.patchDirty = true;
    else for (const c of circles) {
      const dx = c[0]! - pc0[0]!, dy = c[1]! - pc0[1]!, dz = c[2]! - pc0[2]!;
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) * R < this.patchW * PATCH_STEP + 20 + c[3]!) { this.patchDirty = true; break; }
    }
  }

  // ── 5. Ближний лоскут: сетка по узлам граней вокруг героя, частями ≤ 4 мс за кадр ──
  private tick(dt?: number): void {
    if (!this.active || !this.opts || !this.patchEnt) return;
    this.applyRecv();   // Джарвис 20.10 (fix2, Р2, третий заход): приём теней землёй — только если тени есть (раз в 2 с)
    const gm = this.opts.globe?.material;
    if (this.patchMi && gm && this.patchMi.material !== gm) this.patchMi.material = gm;
    // Джарвис 20.10 (fix2, Р1): туман земли — плотность не больше FOG_T_DENS (у предметов — как была; плотность сцены меняет KW).
    // Где вокруг ровно (Остров Нубов, море — лоскута нет) — прежний: смотреть не на что, а край дальности декора стал бы виден.
    try {
      const fd = (this.app!.scene as unknown as { fog?: { density?: number } }).fog?.density ?? 0;
      const goal = this.fogTFix >= 0 ? this.fogTFix : fd > FOG_T_DENS && this.patchEnt.enabled ? Math.max(0.1, FOG_T_DENS / fd) : 1;
      const kT = this.fogTFix >= 0 || this.fogTK < 0 ? goal : this.fogTK + (goal - this.fogTK) * Math.min(1, (dt ?? 0.05) * 1.5);   // плавно, ~1 с
      if (Math.abs(kT - this.fogTK) > 0.002) { this.fogTK = kT; this.dev!.scope.resolve('uRlfFogT').setValue(kT); this.st.fogT = +kT.toFixed(3); }
    } catch { /* */ }
    if (this.tJob) {   // Джарвис 20.10 (fix1, С2): террасы — кусками, раньше лоскута
      const t0 = performance.now();
      let r: IteratorResult<void, void>;
      try { r = this.tJob.it.next(); } catch (e) { this.tJob = null; console.warn('[relief] террасы', e); return; }
      const dt = performance.now() - t0; this.tJob.ms += dt; if (dt > this.st.maxTerrSliceMs) this.st.maxTerrSliceMs = dt;
      if (r.done) { this.st.lastTerrMs = Math.round(this.tJob.ms); this.tJob = null; }
      return;
    }
    if (this.job) {
      const t0 = performance.now();
      let r: IteratorResult<void, PatchData | null>;
      try { r = this.job.it.next(); } catch (e) { this.job = null; this.fail('patch', e); return; }
      const dt = performance.now() - t0; this.job.ms += dt; if (dt > this.st.maxSliceMs) this.st.maxSliceMs = dt;
      if (r.done) { const ms = this.job.ms, c = this.job.c; this.job = null; if (r.value) this.swapPatch(r.value, ms); else this.noPatch(c); }
      return;
    }
    const hd = this.opts.hero(); const l = Math.sqrt(hd.x * hd.x + hd.y * hd.y + hd.z * hd.z); if (!(l > 0)) return;
    const c = [hd.x / l, hd.y / l, hd.z / l];
    const pc0 = this.patchC;
    const far = !pc0 || (c[0]! - pc0[0]!) ** 2 + (c[1]! - pc0[1]!) ** 2 + (c[2]! - pc0[2]!) ** 2 > (this.patchW * PATCH_STEP / 4 / R) ** 2;
    if (far || this.patchDirty) { this.patchDirty = false; this.job = { it: this.buildPatch(c), c, ms: 0 }; }
  }
  /**
   * Джарвис 20.10 (fix2, Р2): треугольники шара целиком под лоскутом (внутри радиуса окна − 80) — вон из буфера индексов шара:
   * раньше они сводились в точку/опускались в шейдере, но всё равно растеризовались (и раскрашивались) под лоскутом — ближняя
   * земля красилась дважды (−20…−25% кадров на Q0 в безголовом браузере). Индексы считаются в задании лоскута (кусками),
   * заливаются при его подмене; kept = null — вернуть все. Нет доступа к буферу — прежний путь (опускание в шейдере на 600).
   */
  private globeIdx(kept: Uint32Array | null, n: number): void {
    const mesh = this.opts?.globe?.mesh as unknown as { indexBuffer?: { writeData?: (d: Uint32Array, c: number) => void }[]; primitive?: { count: number }[] } | undefined;
    const ib = mesh?.indexBuffer?.[0], pr = mesh?.primitive?.[0], all = this.gIdx0;
    if (!ib || typeof ib.writeData !== 'function' || !pr || !all) return;
    if (!kept) { if (!this.gFiltered) return; ib.writeData(all, all.length); pr.count = all.length; this.gFiltered = false; this.setCol(); return; }
    ib.writeData(kept, n); pr.count = n; this.gFiltered = true; this.setCol();
    this.st.globeTris = n / 3;
  }
  /**
   * Джарвис 20.10 (fix2, Р2, третий заход): приём теней землёй (шар и лоскут) — только если хоть один включённый свет отбрасывает
   * тени. На Q0 солнце теней не отбрасывает (кластерный свет — без теней), а вариант шейдера «с приёмом» всё равно несёт теневую
   * ветку кластерного света на каждом пикселе земли: без него тот же кадр на 9–17% дешевле (робот h2-diag5). С тенями (Q2+, М1) —
   * как было. Проверка светов — раз в 2 с (их ~6).
   */
  private applyRecv(): void {
    const app = this.app, g = this.opts?.globe; if (!app || !g) return;
    const now = performance.now(); if (now - this.recvT < 2000) return; this.recvT = now;
    if (this.gRecv0 === null) this.gRecv0 = g.receiveShadow;
    let need = !this.recvOpt;
    if (!need) { try { for (const l of app.root.findComponents('light') as pc.LightComponent[]) if (l.enabled && l.entity.enabled && l.castShadows) { need = true; break; } } catch { need = true; } }
    const v = need && this.gRecv0;
    if (g.receiveShadow !== v) g.receiveShadow = v;
    if (this.patchMi && this.patchMi.receiveShadow !== v) this.patchMi.receiveShadow = v;
    this.st.recv = v;
  }
  /** Джарвис 20.10 (fix2, Р2, третий заход): робот — лоскут без юбки (замер её цены). */
  private applySkirt(): void {
    const pr = (this.patchMi?.mesh as unknown as { primitive?: { count: number }[]; indexBuffer?: { numIndices?: number }[] } | undefined);
    const p0 = pr?.primitive?.[0], ib = pr?.indexBuffer?.[0]; if (!p0 || !ib) return;
    p0.count = this.skirtOn || !this.patchCellN ? (ib.numIndices ?? p0.count) : this.patchCellN;
  }
  /** Опускание вершин шара под лоскутом: с вырезанными треугольниками — на 60 (только краевые), без — на 600 (fix2), 0 — в центр (fix1). */
  private setCol(): void {
    const v = this.colDepth >= 0 ? this.colDepth : this.gFiltered ? this.colD : 600;   // Джарвис 20.10 (fix2, Р2, третий заход): было 60
    try { this.dev!.scope.resolve('uRlfCol').setValue(v); } catch { /* */ }
  }
  /** Джарвис 20.10 (fix1, Б1): в окне всё ровно (остров, море) — лоскут не нужен: шар не сворачивается, лоскут скрыт. */
  private noPatch(c: number[]): void {
    this.patchC = c;
    this.globeIdx(null, 0);   // Джарвис 20.10 (fix2, Р2): шар целиком
    if (this.patchEnt) this.patchEnt.enabled = false;
    this.dev!.scope.resolve('uRlfWin').setValue(new Float32Array([0, 0, 0, 2]));
    this.dev!.scope.resolve('uRlfWin2').setValue(2);
    this.st.noPatch++;
  }
  private *buildPatch(c: number[]): Generator<void, PatchData | null, unknown> {
    const n = this.n, M = this.M, q = this.q, hs = this.hs!, PA = this.PA!, rad = this.patchW * PATCH_STEP;
    let t0 = performance.now();
    const pause = (): boolean => performance.now() - t0 > SLICE_MS;
    const boxes = RC.circleBoxes(c, rad + 20, n, R);
    const offs: number[] = []; let nv = 0;
    for (const b of boxes) { offs.push(nv); nv += (b[3]! - b[1]! + 1) * (b[4]! - b[2]! + 1); }
    const dirs = new Float32Array(nv * 3), hh = new Float32Array(nv), ins = new Uint8Array(nv);
    const D = [0, 0, 0], r2 = (rad / R) ** 2, rFlat2 = (Math.min(rad, 260) / R) ** 2;   // «ровно ли» — в ближних 260 ед. (там, что видно)
    let hmax = 0;
    for (let bi = 0; bi < boxes.length; bi++) {
      const [f, i0, j0, i1, j1] = boxes[bi]!, W = i1! - i0! + 1;
      for (let j = j0!; j <= j1!; j++) {
        for (let i = i0!; i <= i1!; i++) {
          const v = offs[bi]! + (j - j0!) * W + (i - i0!);
          RC.nodeDir(f!, i, j, PA, D);
          dirs[v * 3] = D[0]!; dirs[v * 3 + 1] = D[1]!; dirs[v * 3 + 2] = D[2]!;
          const hv = hs[(f! * M + j) * M + i]! / q; hh[v] = hv;
          ins[v] = (D[0]! - c[0]!) ** 2 + (D[1]! - c[1]!) ** 2 + (D[2]! - c[2]!) ** 2 <= r2 ? 1 : 0;
          if ((hv > hmax || -hv > hmax) && (D[0]! - c[0]!) ** 2 + (D[1]! - c[1]!) ** 2 + (D[2]! - c[2]!) ** 2 <= rFlat2) hmax = hv < 0 ? -hv : hv;
          if ((i & 31) === 31 && pause()) { yield; t0 = performance.now(); }
        }
        if (pause()) { yield; t0 = performance.now(); }
      }
    }
    if (hmax < 0.25 || NO_PATCH) return null;   // Джарвис 20.10 (fix1, Б1): вокруг ровно (остров, море) — лоскут не нужен (noPatch)
    // треугольники: ячейка целиком в круге → два треугольника с диагональю (i,j)–(i+1,j+1), как выборка высоты;
    // вершины нумеруем заново только используемые (коробка граней шире круга)
    const map = new Int32Array(nv).fill(-1), used: number[] = [];
    const vid = (v: number): number => { let k = map[v]!; if (k < 0) { k = map[v] = used.length; used.push(v); } return k; };
    const idx: number[] = [], sk: number[][] = [], nb = new Int32Array(nv * 4);   // nb — 4 соседа узла в коробке (для нормали)
    const ckey: number[] = [];   // Джарвис 20.10 (fix2, Р2): удалённость ячейки от центра — ближние треугольники рисуются раньше
    const S = this.patchS;   // Джарвис 20.10 (fix1): шаг сетки лоскута в узлах (1 — каждый узел; 2 — через узел, вчетверо меньше треугольников)
    for (let bi = 0; bi < boxes.length; bi++) {
      const [, i0, j0, i1, j1] = boxes[bi]!, W = i1! - i0! + 1, Hh = j1! - j0! + 1, o = offs[bi]!;
      const cell = (ii: number, jj: number): boolean => ii >= 0 && jj >= 0 && ii + S < W && jj + S < Hh && !!ins[o + jj * W + ii] && !!ins[o + jj * W + ii + S] && !!ins[o + (jj + S) * W + ii] && !!ins[o + (jj + S) * W + ii + S];
      let flip: boolean | null = null;
      const ii0 = (S - (i0! % S)) % S, jj0 = (S - (j0! % S)) % S;   // сетка привязана к узлам грани — не «плывёт» при перестройке
      for (let jj = jj0; jj < Hh - 1; jj += S) {
        for (let ii = ii0; ii < W - 1; ii += S) {
          if (!cell(ii, jj)) continue;
          const g00 = o + jj * W + ii, g10 = g00 + S, g01 = g00 + S * W, g11 = g01 + S;
          if (flip === null) {
            const ax = dirs[g10 * 3]! - dirs[g00 * 3]!, ay = dirs[g10 * 3 + 1]! - dirs[g00 * 3 + 1]!, az = dirs[g10 * 3 + 2]! - dirs[g00 * 3 + 2]!;
            const bx = dirs[g11 * 3]! - dirs[g00 * 3]!, by = dirs[g11 * 3 + 1]! - dirs[g00 * 3 + 1]!, bz = dirs[g11 * 3 + 2]! - dirs[g00 * 3 + 2]!;
            flip = (ay * bz - az * by) * dirs[g00 * 3]! + (az * bx - ax * bz) * dirs[g00 * 3 + 1]! + (ax * by - ay * bx) * dirs[g00 * 3 + 2]! < 0;
          }
          const fresh = (g: number, gi: number, gj: number): number => { const was = map[g]! >= 0, k = vid(g); if (!was) { nb[g * 4] = o + gj * W + Math.min(W - 1, gi + S); nb[g * 4 + 1] = o + gj * W + Math.max(0, gi - S); nb[g * 4 + 2] = o + Math.min(Hh - 1, gj + S) * W + gi; nb[g * 4 + 3] = o + Math.max(0, gj - S) * W + gi; } return k; };
          const v00 = fresh(g00, ii, jj), v10 = fresh(g10, ii + S, jj), v01 = fresh(g01, ii, jj + S), v11 = fresh(g11, ii + S, jj + S);
          if (flip) idx.push(v00, v11, v10, v00, v01, v11); else idx.push(v00, v10, v11, v00, v11, v01);
          ckey.push((dirs[g00 * 3]! - c[0]!) ** 2 + (dirs[g00 * 3 + 1]! - c[1]!) ** 2 + (dirs[g00 * 3 + 2]! - c[2]!) ** 2);
          if (!cell(ii - S, jj)) sk.push([v00, v01]);
          if (!cell(ii + S, jj)) sk.push([v10, v11]);
          if (!cell(ii, jj - S)) sk.push([v00, v10]);
          if (!cell(ii, jj + S)) sk.push([v01, v11]);
          if ((ii & 31) === 31 && pause()) { yield; t0 = performance.now(); }   // Джарвис 20.10 (fix1, П6): пауза чаще
        }
        if (pause()) { yield; t0 = performance.now(); }
      }
    }
    // Джарвис 20.10 (fix2, Р2): ячейки — от героя наружу (раньше — построчно по грани): ближняя земля закрывает дальнюю раньше,
    // тест глубины отбрасывает спрятанное за холмами до раскраски (меньше перерисовки пикселей на холмах)
    if (this.patchSort && ckey.length > 1) {
      const nc = ckey.length, ord = new Uint32Array(nc); for (let i = 0; i < nc; i++) ord[i] = i;
      ord.sort((a, b) => ckey[a]! - ckey[b]!);
      const tmp = idx.slice(0, nc * 6);
      for (let t = 0; t < nc; t++) { const s = ord[t]! * 6, d = t * 6; for (let k = 0; k < 6; k++) idx[d + k] = tmp[s + k]!; }
      if (pause()) { yield; t0 = performance.now(); }
    }
    const nu = used.length, nAll = nu + sk.length * 2;
    const P2 = new Float32Array(nAll * 3), N2 = new Float32Array(nAll * 3), U2 = new Float32Array(nAll * 2), C2 = new Uint8Array(nAll * 4);
    // позиции сразу с высотой (шейдер лоскут не поднимает; сущность лоскута в масштабе 2 — координаты пополам), нормали по
    // высотам соседних узлов, UV и цвета — как у шара в этом направлении (UV разворачиваем вокруг центра лоскута: шов
    // долготы не рвёт), подкраска склонов — по своим (подробным) нормалям
    const gc = this.gcolBase, LB = 256, LT = 256, okC = !!gc && gc.length === (LB + 1) * (LT + 1) * 4, half = 0.5;
    const tmp4 = [0, 0, 0, 0];
    const uOf = (x: number, z: number): number => { let s = (Math.atan2(z, x) + Math.PI / 2) / (2 * Math.PI); s -= Math.floor(s); return 1 - s; };
    const uc = uOf(c[0]!, c[2]!);
    const Pn = (g: number, out: number[]): void => { const k = 1 + hh[g]! / R; out[0] = dirs[g * 3]! * k; out[1] = dirs[g * 3 + 1]! * k; out[2] = dirs[g * 3 + 2]! * k; };
    const a = [0, 0, 0], b = [0, 0, 0], cc = [0, 0, 0], d2 = [0, 0, 0];
    for (let k = 0; k < nu; k++) {
      const g = used[k]!, x = dirs[g * 3]!, y = dirs[g * 3 + 1]!, z = dirs[g * 3 + 2]!, rr = (R + hh[g]!) * half;
      P2[k * 3] = x * rr; P2[k * 3 + 1] = y * rr; P2[k * 3 + 2] = z * rr;
      Pn(nb[g * 4]!, a); Pn(nb[g * 4 + 1]!, b); Pn(nb[g * 4 + 2]!, cc); Pn(nb[g * 4 + 3]!, d2);
      const ux = a[0]! - b[0]!, uy = a[1]! - b[1]!, uz = a[2]! - b[2]!, vx = cc[0]! - d2[0]!, vy = cc[1]! - d2[1]!, vz = cc[2]! - d2[2]!;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * x + ny * y + nz * z < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      N2[k * 3] = nx / l; N2[k * 3 + 1] = ny / l; N2[k * 3 + 2] = nz / l;
      const e = Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI * LT, u0 = uOf(x, z);
      let u = u0; if (u - uc > 0.5) u -= 1; else if (u - uc < -0.5) u += 1;
      U2[k * 2] = u; U2[k * 2 + 1] = e / LT;
      if (okC) {
        const s = (1 - u0) * LB, e0 = Math.min(LT - 1, Math.floor(e)), s0 = Math.min(LB - 1, Math.floor(s)), fe = e - e0, fs = s - s0;
        const i00 = (e0 * (LB + 1) + s0) * 4, i01 = i00 + 4, i10 = i00 + (LB + 1) * 4, i11 = i10 + 4;
        for (let t = 0; t < 4; t++) tmp4[t] = Math.round((gc![i00 + t]! * (1 - fs) + gc![i01 + t]! * fs) * (1 - fe) + (gc![i10 + t]! * (1 - fs) + gc![i11 + t]! * fs) * fe);
      } else { tmp4[0] = 0; tmp4[1] = 0; tmp4[2] = 0; tmp4[3] = 160; }
      tint(tmp4, 0, C2, k * 4, N2[k * 3]! * x + N2[k * 3 + 1]! * y + N2[k * 3 + 2]! * z, hh[g]!);
      if ((k & 63) === 0 && pause()) { yield; t0 = performance.now(); }   // Джарвис 20.10 (fix1, П6): было раз в 256 вершин
    }
    // юбка: по краю вниз на SKIRT от земли края, с обеих сторон
    const cellN = idx.length;   // Джарвис 20.10 (fix2, Р2, третий заход): индексы юбки — в конце буфера (робот может не рисовать)
    let w = nu, ks0 = 0;
    const skD = this.skirtD;
    for (const [s0, s1] of sk) {
      if ((++ks0 & 127) === 0 && pause()) { yield; t0 = performance.now(); }
      for (const s of [s0!, s1!]) {
        const l = Math.sqrt(P2[s * 3]! ** 2 + P2[s * 3 + 1]! ** 2 + P2[s * 3 + 2]! ** 2), ks = (l - skD * half) / l;
        P2[w * 3] = P2[s * 3]! * ks; P2[w * 3 + 1] = P2[s * 3 + 1]! * ks; P2[w * 3 + 2] = P2[s * 3 + 2]! * ks;
        N2[w * 3] = N2[s * 3]!; N2[w * 3 + 1] = N2[s * 3 + 1]!; N2[w * 3 + 2] = N2[s * 3 + 2]!;
        U2[w * 2] = U2[s * 2]!; U2[w * 2 + 1] = U2[s * 2 + 1]!;
        for (let t = 0; t < 4; t++) C2[w * 4 + t] = C2[s * 4 + t]!;
        w++;
      }
      const a2 = w - 2, b2 = w - 1;
      idx.push(s0!, s1!, b2, s0!, b2, a2, s0!, b2, s1!, s0!, a2, b2);
    }
    // Джарвис 20.10 (fix2, Р2): индексы шара без треугольников целиком под лоскутом (внутри радиуса − PATCH_SINK)
    let gKeep: Uint32Array | null = null, gN = 0;
    const g0 = this.gIdx0, gd = this.gDir;
    if (this.gFilterOn && g0 && gd) {
      const ci = Math.cos((rad - this.sinkD) / R), nvg = gd.length / 3, fl = this.gFlag ?? (this.gFlag = new Uint8Array(nvg));
      for (let v = 0; v < nvg; v++) fl[v] = gd[v * 3]! * c[0]! + gd[v * 3 + 1]! * c[1]! + gd[v * 3 + 2]! * c[2]! > ci ? 1 : 0;
      if (pause()) { yield; t0 = performance.now(); }
      gKeep = this.gKeepBuf && this.gKeepBuf.length === g0.length ? this.gKeepBuf : (this.gKeepBuf = new Uint32Array(g0.length));   // буфер индексов копирует к себе — свой переиспользуем
      for (let t = 0; t < g0.length; t += 3) {
        const a = g0[t]!, b = g0[t + 1]!, d = g0[t + 2]!;
        if (fl[a] && fl[b] && fl[d]) continue;
        gKeep[gN++] = a; gKeep[gN++] = b; gKeep[gN++] = d;
        if (t % 49152 === 0 && pause()) { yield; t0 = performance.now(); }
      }
    }
    return { c, rad, pos: P2, nrm: N2, uv: U2, col: C2, idx: nAll < 65536 ? new Uint16Array(idx) : new Uint32Array(idx), nv: nAll, gKeep, gN, cellN, sink: this.sinkD };
  }
  private swapPatch(p: PatchData, ms: number): void {
    const app = this.app!, ent = this.patchEnt!;
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(p.pos); mesh.setNormals(p.nrm); mesh.setUvs(0, p.uv); mesh.setColors32(p.col); mesh.setIndices(p.idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const gm = this.opts?.globe?.material ?? new pc.StandardMaterial();
    const old = this.patchMi;
    const mi = new pc.MeshInstance(mesh, gm);
    mi.cull = false;
    mi.receiveShadow = this.opts?.globe?.receiveShadow ?? true;
    // Джарвис 20.10 (fix2, Р2): движок сортирует непрозрачные по ключу ПО УБЫВАНИЮ (sortMaterialMesh: keyB − keyA) — больший
    // drawBucket рисуется раньше. В fix1 стояло 100 (задумано «раньше шара 127») — лоскут рисовался ПОСЛЕДНИМ, поверх уже
    // раскрашенных опущенного шара, ядра и земли: ближняя земля красилась 2–3 раза (−25…−37% кадров на Q0). 200 — лоскут первым,
    // опущенный шар под ним и ядро отбрасываются тестом глубины до раскраски.
    mi.drawBucket = this.patchBucket;
    if (ent.render) ent.render.meshInstances = [mi];
    ent.enabled = true;
    this.patchMi = mi;
    this.patchCellN = p.cellN; if (!this.skirtOn) this.applySkirt();   // Джарвис 20.10 (fix2, Р2, третий заход): робот — без юбки
    if (old) { try { old.mesh.destroy(); } catch { /* */ } }
    this.patchC = p.c;
    const ci = Math.cos((p.rad - p.sink) / R), co = Math.cos(p.rad / R);   // Джарвис 20.10 (fix2, Р2, третий заход): тот же запас, что при вырезке
    this.dev!.scope.resolve('uRlfWin').setValue(new Float32Array([p.c[0]!, p.c[1]!, p.c[2]!, ci]));
    this.dev!.scope.resolve('uRlfWin2').setValue(co);
    if (p.gKeep) { try { this.globeIdx(p.gKeep, p.gN); } catch (e) { console.warn('[relief] шар без вырезки', e); this.gFilterOn = false; } }   // Джарвис 20.10 (fix2, Р2)
    this.st.builds++; this.st.lastBuildMs = Math.round(ms); this.st.patchVerts = p.nv;
  }

  // ── 6. Свои шейдеры (ленты границ, светлячки, птицы, облака): подъём точки перед проекцией ──
  // Облака (слой R+48 и отдельные R+88…150) тоже поднимаются: иначе над горами поднятая камера оказывается над слоем
  // облаков и видит вместо земли белую пелену (робот, вид у Медной горы). Над рельефом облака — на прежней высоте.
  vs(src: string, cap?: number): string {
    if (!this.on || src.indexOf('void main') < 0) return src;
    const w4 = /(\n\s*vec4 (wp|c) = matrix_model \* vec4\(vertex_position, 1\.0\);)/;
    const re = /gl_Position\s*=\s*matrix_viewProjection\s*\*\s*matrix_model\s*\*\s*vec4\(([^;]+),\s*1\.0\);/;
    const fn = cap == null ? 'rlfLiftP(' : 'rlfLiftC(', tail = cap == null ? ')' : ', ' + cap.toFixed(1) + ')';   // Джарвис 19.10: облака — с потолком
    let out: string;
    if (w4.test(src)) out = src.replace(w4, '$1\n  ' + (cap == null ? '' : 'vRlfCA = rlfCloudA($2.xyz);\n  ') + '$2.xyz = ' + fn + '$2.xyz' + tail + ';');
    else if (cap != null) { console.warn('[relief] облака без подъёма'); return src; }   // облака — только по w4 (fsCloud проверяет то же)
    else if (re.test(src)) out = src.replace(re, 'gl_Position = matrix_viewProjection * vec4(' + fn + '(matrix_model * vec4($1, 1.0)).xyz' + tail + ', 1.0);');
    else { console.warn('[relief] свой шейдер без подъёма'); return src; }
    return out.replace('void main', GLSL + (cap == null ? '' : CLOUD_GLSL + 'varying float vRlfCA;\n') + 'void main');   // Джарвис 20.10 (fix1): облака — из карты
  }
  /** Джарвис 19.10 (высокие горы): облака поднимаются с землёй не выше CLOUD_CAP — высокие вершины пронзают слой облаков. */
  vsCloud(src: string): string { return this.vs(src, CLOUD_CAP); }
  /** Джарвис 19.10 (высокие горы): фрагментный шейдер облаков — прозрачность × vRlfCA (из vsCloud того же вершинного). */
  fsCloud(fs: string, vsSrc: string): string {
    if (!this.on || !/\n\s*vec4 (wp|c) = matrix_model \* vec4\(vertex_position, 1\.0\);/.test(vsSrc) || vsSrc.indexOf('void main') < 0) return fs;
    const i = fs.lastIndexOf('}'); if (i < 0 || fs.indexOf('gl_FragColor') < 0) return fs;
    return 'varying float vRlfCA;\n' + fs.slice(0, i) + '  gl_FragColor.a *= vRlfCA;\n' + fs.slice(i);
  }
}

export const relief = new Relief();
try { (window as unknown as { __relief?: Relief }).__relief = relief; } catch { /* */ }
