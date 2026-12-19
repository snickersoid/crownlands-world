// Дрон 15.11: автопилот судов. Лорд больше не правит судном джойстиком: ставит метку на карте — судно само идёт к ней по воде.
// Путь ищется A* по сетке «кубосферы»: 6 граней × N×N клеток, равноугольная развёртка (клетки почти одного размера, при N=192 ~20 ед.).
// Проходимость клетки задаёт хозяин (kingdom-world.ts navCost): всё судно — круг в полкорпуса с запасом — на воде при ЛЮБОМ курсе,
// поэтому на пути судно может разворачиваться где угодно и не цепляет берег; Кагун для лодки и ладьи и закрытый остров — там же.
// Цель на суше или в недоступной воде — судно идёт в ближайшую к метке точку, куда оно может доплыть (подходит к берегу само).
// Считается кусками (step с бюджетом мс), чтобы на телефоне не было фризов. Без зависимостей — проверяется в Node (/root/work/ship-nav).
export type V3 = [number, number, number];
export interface NavQuery {
  from: V3; to: V3;                 // единичные направления
  cost: (d: V3) => number;          // ≥1 — проходимо (множитель цены шага), Infinity — нет
  near?: (d: V3) => number;         // у старта (стоянка у стенки, мель): мягкое правило — судно должно хотя бы выйти на глубину
  nearR?: number;                   // радиус «у старта», ед.
  goal?: (d: V3) => boolean;        // цель — первая подходящая клетка (например, ближайший берег); to тогда не важен
  seg?: (a: V3, b: V3) => boolean;  // дешёвая проверка всего отрезка (граница Кагуна — плоскость: угол четвертей между пробами не проскочить)
}
export interface NavResult { ok: boolean; path: V3[]; len: number; miss: number; why?: 'none' }   // miss — сколько ед. от конца пути до метки

const FACES: [V3, V3, V3][] = [   // центр грани, ось u, ось v
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const Q = Math.PI / 4;
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const navSlerp = (a: V3, b: V3, t: number): V3 => {
  const c = Math.max(-1, Math.min(1, dot(a, b))), w = Math.acos(c);
  if (w < 1e-7) return [a[0], a[1], a[2]];
  const s = Math.sin(w), ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
  return norm([a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb]);
};
const NB: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class ShipNav {
  readonly cell: number;
  private readonly n: number;
  private readonly total: number;
  private g: Float32Array; private par: Int32Array; private st: Uint8Array; private pk: Uint8Array; private pv: Float32Array;
  private hk = new Float64Array(4096); private hv = new Int32Array(4096); private hn = 0;
  private q: NavQuery | null = null;
  private phase: 'scan' | 'search' | 'smooth' | 'done' = 'done';
  private sIdx = 0; private tIdx = 0; private goalD = Infinity;
  private scanQ: number[] = []; private scanHead = 0; private scanSeen = new Set<number>();
  private best = -1; private bestD = Infinity; private hit = -1;
  private raw: V3[] = []; private out: V3[] = []; private si = 0;
  private res: NavResult | null = null;
  readonly R: number;
  constructor(R: number, n = 192) {
    this.R = R; this.n = n; this.total = 6 * n * n;
    this.cell = (Math.PI / 2) * R / n;
    this.g = new Float32Array(this.total); this.par = new Int32Array(this.total); this.st = new Uint8Array(this.total);
    this.pk = new Uint8Array(this.total); this.pv = new Float32Array(this.total);
  }
  arc(a: V3, b: V3): number { return Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * this.R; }
  /** Направление клетки (i, j могут выходить за грань на 1 — тогда это точка соседней грани). */
  private dirAt(f: number, i: number, j: number): V3 {
    const [c, u, v] = FACES[f]!, a = Math.tan(((i + 0.5) / this.n * 2 - 1) * Q), b = Math.tan(((j + 0.5) / this.n * 2 - 1) * Q);
    return norm([c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b, c[2] + u[2] * a + v[2] * b]);
  }
  idxOf(d: V3): number {
    const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]);
    const f = ax >= ay && ax >= az ? (d[0] > 0 ? 0 : 1) : ay >= az ? (d[1] > 0 ? 2 : 3) : (d[2] > 0 ? 4 : 5);
    const [c, u, v] = FACES[f]!, k = dot(d, c);
    const a = Math.atan(dot(d, u) / k) / Q, b = Math.atan(dot(d, v) / k) / Q;
    const i = Math.min(this.n - 1, Math.max(0, Math.floor((a + 1) / 2 * this.n))), j = Math.min(this.n - 1, Math.max(0, Math.floor((b + 1) / 2 * this.n)));
    return f * this.n * this.n + i * this.n + j;
  }
  dirOf(x: number): V3 { const nn = this.n * this.n, f = Math.floor(x / nn), r = x - f * nn; return this.dirAt(f, Math.floor(r / this.n), r % this.n); }
  private nbr(x: number, k: number): number {
    const nn = this.n * this.n, f = Math.floor(x / nn), r = x - f * nn, i = Math.floor(r / this.n), j = r % this.n;
    const [di, dj] = NB[k]!, ni = i + di, nj = j + dj;
    if (ni >= 0 && nj >= 0 && ni < this.n && nj < this.n) return f * nn + ni * this.n + nj;
    return this.idxOf(this.dirAt(f, ni, nj));   // за краем грани — точка соседней грани
  }
  /** Цена клетки (кэш на время одного поиска). */
  private w(x: number): number {
    if (this.pk[x]) return this.pv[x]!;
    const d = this.dirOf(x), q = this.q!;
    let c = q.cost(d);
    if (!(c < Infinity) && q.near && this.arc(d, q.from) < (q.nearR || 0)) c = q.near(d);
    this.pk[x] = 1; this.pv[x] = c;
    return c;
  }
  private wAt(d: V3): number {
    const q = this.q!;
    const c = q.cost(d);
    return c < Infinity || !q.near || this.arc(d, q.from) >= (q.nearR || 0) ? c : q.near(d);
  }
  private push(k: number, v: number): void {
    if (this.hn >= this.hk.length) { const a = new Float64Array(this.hk.length * 2); a.set(this.hk); this.hk = a; const b = new Int32Array(this.hv.length * 2); b.set(this.hv); this.hv = b; }
    let i = this.hn++;
    while (i > 0) { const p = (i - 1) >> 1; if (this.hk[p]! <= k) break; this.hk[i] = this.hk[p]!; this.hv[i] = this.hv[p]!; i = p; }
    this.hk[i] = k; this.hv[i] = v;
  }
  private pop(): number {
    const top = this.hv[0]!, k = this.hk[--this.hn]!, v = this.hv[this.hn]!;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.hn) break;
      if (c + 1 < this.hn && this.hk[c + 1]! < this.hk[c]!) c++;
      if (this.hk[c]! >= k) break;
      this.hk[i] = this.hk[c]!; this.hv[i] = this.hv[c]!; i = c;
    }
    if (this.hn > 0) { this.hk[i] = k; this.hv[i] = v; }
    return top;
  }
  private h(x: number): number {
    if (this.q!.goal) return 0;
    return Math.max(0, this.arc(this.dirOf(x), this.q!.to) - this.goalD - this.cell * 1.5);
  }
  /** Новый поиск (прежний бросается). */
  start(q: NavQuery): void {
    this.q = q; this.res = null;
    this.g.fill(Infinity); this.par.fill(-1); this.st.fill(0); this.pk.fill(0);
    this.hn = 0; this.best = -1; this.bestD = Infinity; this.hit = -1; this.raw = []; this.out = []; this.si = 0;
    this.sIdx = this.idxOf(q.from); this.tIdx = this.idxOf(q.to); this.goalD = Infinity;
    this.scanQ = [this.tIdx]; this.scanHead = 0; this.scanSeen = new Set([this.tIdx]);
    this.phase = q.goal ? 'search' : 'scan';
    this.g[this.sIdx] = 0; this.push(this.h(this.sIdx), this.sIdx); this.st[this.sIdx] = 1;
    if (q.goal) this.goalD = 0;
  }
  busy(): boolean { return this.phase !== 'done'; }
  stop(): void { this.phase = 'done'; this.q = null; this.res = null; }
  /** Работать не дольше ms; вернёт результат, когда путь готов (или найден, что пути нет). */
  step(ms: number): NavResult | null {
    if (this.phase === 'done') return this.res;
    const t0 = Date.now();
    let k = 0;
    const late = (): boolean => (++k & 63) === 0 && Date.now() - t0 > ms;
    const q = this.q!;
    if (this.phase === 'scan') {
      // ближайшая к метке клетка, куда судно вообще может встать: от неё — граница «дошли» (метка на суше — к ближайшему берегу)
      const lim = 2500;
      while (this.scanHead < this.scanQ.length) {
        if (late()) return null;
        const x = this.scanQ[this.scanHead++]!, d = this.arc(this.dirOf(x), q.to);
        if (d > Math.min(lim, this.goalD + this.cell * 2)) continue;
        if (this.w(x) < Infinity && d < this.goalD) this.goalD = d;
        for (let m = 0; m < 8; m++) { const y = this.nbr(x, m); if (!this.scanSeen.has(y)) { this.scanSeen.add(y); this.scanQ.push(y); } }
      }
      this.scanQ = []; this.scanSeen = new Set();
      this.phase = 'search';
      this.hk[0] = this.h(this.sIdx);
    }
    if (this.phase === 'search') {
      while (this.hn > 0) {
        if (late()) return null;
        const x = this.pop();
        if (this.st[x] === 2) continue;
        this.st[x] = 2;
        const dx = this.dirOf(x);
        if (q.goal) { if (x !== this.sIdx && q.goal(dx)) { this.hit = x; break; } }
        else {
          const dt = this.arc(dx, q.to);
          if (dt < this.bestD) { this.bestD = dt; this.best = x; }
          if (dt <= this.goalD + this.cell * 0.75) { this.hit = x; break; }
        }
        const gx = this.g[x]!, wx = x === this.sIdx ? 1 : this.w(x);
        for (let m = 0; m < 8; m++) {
          const y = this.nbr(x, m);
          if (this.st[y] === 2) continue;
          const wy = this.w(y);
          if (!(wy < Infinity)) continue;
          const dy = this.dirOf(y);
          if (m >= 4 && !(this.wAt(navSlerp(dx, dy, 0.5)) < Infinity)) continue;   // по диагонали — и середина шага на воде
          if (q.seg && !q.seg(dx, dy)) continue;
          const ng = gx + this.arc(dx, dy) * (wx + wy) / 2;
          if (ng < this.g[y]!) { this.g[y] = ng; this.par[y] = x; this.st[y] = 1; this.push(ng + this.h(y), y); }
        }
      }
      let end = this.hit;
      if (end < 0) end = q.goal ? -1 : this.best;
      if (end < 0 || end === this.sIdx && q.goal) { this.phase = 'done'; this.res = { ok: false, path: [], len: 0, miss: Infinity, why: 'none' }; return this.res; }
      const chain: V3[] = [];
      for (let x = end; x >= 0 && x !== this.sIdx; x = this.par[x]!) chain.push(this.dirOf(x));
      chain.push(q.from);
      chain.reverse();
      if (!q.goal && this.arc(chain[chain.length - 1]!, q.to) > 1) {
        const e = chain[chain.length - 1]!;
        if (this.wAt(q.to) < Infinity && this.los(e, q.to)) chain.push(q.to);   // метка на воде — до самой метки
        else {   // метка на суше — ещё ближе к ней по прямой, пока судно целиком на воде (подходит к самому берегу)
          const L = this.arc(e, q.to);
          let k = 0;
          for (let s = 2; s < L; s += 2) { if (this.los(e, navSlerp(e, q.to, s / L))) k = s; else break; }
          if (k >= 2) chain.push(navSlerp(e, q.to, k / L));
        }
      }
      this.raw = chain; this.out = [chain[0]!]; this.si = 0;
      this.phase = 'smooth';
    }
    if (this.phase === 'smooth') {
      // спрямление: от каждой точки — как можно дальше по прямой, пока вся прямая проходима (не длиннее 400 ед.)
      const p = this.raw;
      while (this.si < p.length - 1) {
        if (Date.now() - t0 > ms) return null;
        let j = this.si + 1;
        while (j + 1 < p.length && this.arc(p[this.si]!, p[j + 1]!) < 400 && this.los(p[this.si]!, p[j + 1]!)) j++;
        this.out.push(p[j]!); this.si = j;
      }
      let len = 0;
      for (let i = 1; i < this.out.length; i++) len += this.arc(this.out[i - 1]!, this.out[i]!);
      const last = this.out[this.out.length - 1]!;
      this.phase = 'done';
      this.res = { ok: true, path: this.out, len, miss: q.goal ? 0 : this.arc(last, q.to) };
    }
    return this.res;
  }
  /** Прямая a→b проходима (пробы через каждые ~0,4 клетки). */
  los(a: V3, b: V3): boolean {
    const L = this.arc(a, b), n = Math.max(1, Math.ceil(L / (this.cell * 0.4)));
    for (let i = 1; i <= n; i++) if (!(this.wAt(navSlerp(a, b, i / n)) < Infinity)) return false;
    return !this.q?.seg || this.q.seg(a, b);
  }
}
