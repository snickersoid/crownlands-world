import * as pc from 'playcanvas';
import { kagunHeight } from './kagun-heightmap';

// ══ Винтовая лестница в башне руин Кагуна (Олег 04.10): «ступени по кругу, чтобы забраться на самый верх» ══
// Башня полая: пол-яма (логово Сурмага), перекрытие на 3/4 высоты и крыша. Ступени идут вдоль четырёх стен,
// четыре витка от пола ямы до крыши; у восточной двери (из нефа) первый виток проходит на уровне порога —
// с лестницы можно и спуститься в яму, и подняться наверх.
// Дёшево для телефона: все ступени — ОДНА сетка (один вызов отрисовки, без текстур), строится один раз вместе
// с руинами; ходьба — формулой (без физики). Витки лежат друг над другом, поэтому высота пола зависит от
// высоты героя: берётся ближайший уровень под ногами.
// Все размеры — в единицах руин (модель × 50), y — от низа модели.

const SC = 50;                                             // = KAGUN_SC
const X0 = -23.4, X1 = -9.3, Z0 = -13.1, Z1 = 2.0;         // внутренние стены башни
const W = 2.2;                                             // ширина марша
const FLOOR = 7.4, SLAB = 76.5, ROOF = 102.25;             // пол ямы, верх перекрытия, верх крыши
const SLAB_T = 1.3, ROOF_T = 2.35;                         // толщина перекрытия и крыши
const TURNS = 4;
const XA = X0 + W / 2, XB = X1 - W / 2, ZA = Z0 + W / 2, ZB = Z1 - W / 2;   // ось марша
const SX = XB - XA - W, SZ = ZB - ZA - W;                  // наклонная часть вдоль стены (углы — ровные площадки)
const PM = 2 * (SX + SZ);                                  // наклонный путь одного витка
const K = (ROOF - FLOOR) / (TURNS * PM);                   // подъём на единицу пути
const DOOR_Z = -5.6, DOOR_H = 13.2;                        // восточная дверь в неф и её порог (по карте высот)
const Q0 = SX + (DOOR_Z - ZA - W / 2) - (DOOR_H - FLOOR) / K;   // начало лестницы (путь от ЮЗ угла; на южной стене)
const REACH = 2.5;                                         // уровень не выше этого над ступнями считается «под ногами»
const HOLE = 6;                                            // проём в перекрытии/крыше над маршем: пока до плиты меньше этого

/** Путь вдоль стен от начала лестницы (0..PM) для точки у стены; −1 — середина башни. */
function ringPath(x: number, z: number): number {
  const dS = z - Z0, dN = Z1 - z, dW = x - X0, dE = X1 - x;
  const m = Math.min(dS, dN, dW, dE);
  if (m >= W) return -1;
  const cl = (v: number, hi: number): number => (v < 0 ? 0 : v > hi ? hi : v);
  const q = m === dS ? cl(x - XA - W / 2, SX)
    : m === dE ? SX + cl(z - ZA - W / 2, SZ)
      : m === dN ? SX + SZ + cl(XB - W / 2 - x, SX)
        : 2 * SX + SZ + cl(ZB - W / 2 - z, SZ);
  return (q - Q0 + PM) % PM;
}

/** Высота пола руин с учётом лестницы башни. y — высота ступней героя (ед. модели); без y — обычная карта высот. */
export function kagunWalk(x: number, z: number, y?: number): number {
  const ux = x * SC, uz = z * SC;
  if (y === undefined) return kagunHeight(x, z);
  // порог восточной двери ровный до самой лестницы (карта высот у края ямы даёт ложный скат)
  if (ux >= X1 && ux < X1 + 0.8 && Math.abs(uz - DOOR_Z) < 0.75) return Math.max(kagunHeight(x, z), DOOR_H / SC);
  if (ux <= X0 || ux >= X1 || uz <= Z0 || uz >= Z1) return kagunHeight(x, z);
  const top = y * SC + REACH;
  const p = ringPath(ux, uz);
  let best = -1, low = Infinity;
  const take = (h: number): void => { if (h <= top && h > best) best = h; if (h < low) low = h; };
  if (p < 0) { take(FLOOR); take(SLAB); take(ROOF); }
  else {
    let slab = true, roof = true, floor = true;
    for (let n = 0; n < TURNS; n++) {
      const h = FLOOR + K * (p + n * PM);
      take(h);
      if (h > SLAB - HOLE && h <= SLAB) slab = false;
      if (h > ROOF - HOLE) roof = false;
      if (n === 0 && h < FLOOR + REACH) floor = false;
    }
    if (floor) take(FLOOR);
    if (slab) take(SLAB);
    if (roof) take(ROOF);
  }
  return (best >= 0 ? best : low) / SC;
}

/** Ступени и площадки одной сеткой + тёмные проёмы в перекрытии и крыше. root — держатель модели руин. */
export function buildKagunStairs(app: pc.AppBase, root: pc.Entity): void {
  const P: number[] = [], N: number[] = [], I: number[] = [];      // камень
  const HP: number[] = [], HN: number[] = [], HI: number[] = [];   // проёмы
  const box = (p: number[], nr: number[], ix: number[], cx: number, cz: number, sx: number, sz: number, y0: number, y1: number): void => {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    const face = (a: number[], b: number[], c: number[], d: number[], n: number[]): void => {
      const i = p.length / 3;
      p.push(...a, ...b, ...c, ...d);
      for (let k = 0; k < 4; k++) nr.push(...n);
      ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
    face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  };
  // плита: над ступенью с верхом h — тёмный проём, если она под самым перекрытием/крышей
  const piece = (cx: number, cz: number, sx: number, sz: number, h: number): void => {
    box(P, N, I, cx, cz, sx, sz, h - 0.9, h);
    if (h > SLAB - HOLE && h <= SLAB + 0.4) box(HP, HN, HI, cx, cz, sx, sz, SLAB - SLAB_T - 0.06, SLAB + 0.06);
    if (h > ROOF - HOLE) box(HP, HN, HI, cx, cz, sx, sz, ROOF - ROOF_T - 0.06, ROOF + 0.06);
  };
  // стороны по ходу: юг (+x), восток (+z), север (−x), запад (−z); a — наклонный путь вдоль стороны
  const sides: { len: number; at: (a: number) => [number, number]; alongX: boolean }[] = [
    { len: SX, at: (a) => [XA + W / 2 + a, ZA], alongX: true },
    { len: SZ, at: (a) => [XB, ZA + W / 2 + a], alongX: false },
    { len: SX, at: (a) => [XB - W / 2 - a, ZB], alongX: true },
    { len: SZ, at: (a) => [XA, ZB - W / 2 - a], alongX: false },
  ];
  const corners: [number, number][] = [[XB, ZA], [XB, ZB], [XA, ZB], [XA, ZA]];   // площадка в конце каждой стороны
  for (let n = 0; n < TURNS; n++) {
    let q = 0;
    for (let s = 0; s < 4; s++) {
      const sd = sides[s]!;
      // сторона с началом лестницы разрезана: до начала — конец витка, после — его начало
      const cut = Q0 - q;
      const parts: [number, number][] = cut > 0.05 && cut < sd.len - 0.05 ? [[0, cut], [cut, sd.len]] : [[0, sd.len]];
      for (const [a0, a1] of parts) {
        const m = Math.max(1, Math.round((a1 - a0) / 1.15)), d = (a1 - a0) / m;
        for (let j = 0; j < m; j++) {
          const a = a0 + (j + 0.5) * d, [cx, cz] = sd.at(a);
          const path = (q + a - Q0 + PM) % PM;   // до начала лестницы — это конец витка (путь у PM)
          piece(cx, cz, sd.alongX ? d + 0.04 : W, sd.alongX ? W : d + 0.04, FLOOR + K * (path + n * PM));
        }
      }
      q += sd.len;
      const [cx, cz] = corners[s]!;
      piece(cx, cz, W, W, FLOOR + K * (((q - Q0 + PM) % PM || PM) + n * PM));
    }
  }
  const dev = app.graphicsDevice;
  const add = (name: string, p: number[], nr: number[], ix: number[], mat: pc.StandardMaterial): void => {
    if (!p.length) return;
    const mesh = new pc.Mesh(dev);
    mesh.setPositions(p); mesh.setNormals(nr); mesh.setIndices(ix);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    const e = new pc.Entity(name, app);
    e.addComponent('render', { castShadows: false, receiveShadows: false });
    if (e.render) e.render.meshInstances = [new pc.MeshInstance(mesh, mat)];
    root.addChild(e);
  };
  // камень без бликов, слегка светится сам — внутри башни темно (как и стены руин)
  const stone = new pc.StandardMaterial();
  stone.diffuse = new pc.Color(0.46, 0.44, 0.48); stone.useMetalness = false; stone.specular = new pc.Color(0, 0, 0); stone.gloss = 0;
  stone.emissive = new pc.Color(0.2, 0.17, 0.13);
  stone.update();
  const dark = new pc.StandardMaterial();
  dark.useLighting = false; dark.diffuse = new pc.Color(0, 0, 0); dark.emissive = new pc.Color(0.03, 0.025, 0.03);
  dark.update();
  add('kw-kagun-stairs', P, N, I, stone);
  add('kw-kagun-hatch', HP, HN, HI, dark);
}
