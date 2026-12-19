// Claude 19.10 (Олег): тайные входы в недра («Мир в Мире», underworld.ts).
// На каждом материке и в Могильнике — по резному надгробию (модель Meshy, что Олег ставил 17.10), первое по пути от причала парома.
// Свой лорд прыгает на нём 10 раз подряд — плита отъезжает в сторону, открывается яма; шагнул в неё — падаешь в недра.
// Все входы ведут в один комплекс; вернувшись, лорд выходит у той плиты, через которую спустился.
// Видят и открывают пока только UNDER_IDS. Остальным это обычные могилы — для них плита не сдвигается никогда.
import * as pc from 'playcanvas';

/** Кому открыты тайные входы (10 прыжков на плите) и метки входов на карте. Олег 19.10 — только он; 20.10 — ещё Алексей и Дрон; потом всем. */
const NO_DEV = (import.meta as unknown as { env?: { VITE_NO_DEV?: string } }).env?.VITE_NO_DEV === '1';   // Дрон 31.10: после обнуления разработчикам как всем
export const UNDER_IDS = new Set<string>(NO_DEV ? ['<ADMIN_TG_ID>'] : ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925']);
/** Кнопка «Недра» (без прыжков у плиты): Олег 20.10 — только ему; 22.10 — ещё Алексею и Дрону. */
export const UNDER_BTN_IDS = new Set<string>([]);   // Claude 17.11 (Олег): недра открыты всем: кнопки «Недра» нет ни у кого (было: Олег, Алексей, Дрон)
/** Claude 17.11 (Олег): недра открыты всем (бета, IS_STAGE): тайные плиты открываются любому игроку — 10 прыжков; меток на карте нет, ищут сами. */
export const UNDER_ALL = true;
/** Робот-тестер: только прямой вызов __kw.enterUnderworld() из проверки, ни кнопки, ни плит. */
export const UNDER_TEST = new Set<string>(['9000000001']);

// Олег 19.10 (2): «звуки с поверхности убирай, когда попадаешь вниз». Звуки мира живут в разных модулях со своими
// AudioContext (музыка, бой, волки, «жуть») и <audio>; учитываем их все с запуска (этот модуль грузится вместе с миром)
// и на время недр ставим на паузу, потом возвращаем только то, что сами остановили.
const ACX = new Set<AudioContext>(), MEDIA = new Set<HTMLMediaElement>(), OWN = new Set<AudioContext>();
try {
  const W = window as unknown as Record<string, unknown>;
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const B = W[k] as (new (...a: any[]) => AudioContext) & { __uw?: boolean } | undefined;
    if (typeof B !== 'function' || B.__uw) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Wr = class extends B { constructor(...a: any[]) { super(...a); ACX.add(this); } };
    (Wr as unknown as { __uw: boolean }).__uw = true;
    W[k] = Wr;
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { MEDIA.add(this); return play.call(this); };
} catch { /* старый браузер — звук поверхности просто не выключится */ }
const hushed = { ctx: new Set<AudioContext>(), media: new Set<HTMLMediaElement>() };
let hushT: ReturnType<typeof setInterval> | null = null;
const hush = (): void => {   // мир будит звук по касанию экрана — держим тишину, пока лорд внизу
  for (const c of ACX) if (!OWN.has(c) && c.state === 'running') { hushed.ctx.add(c); void c.suspend().catch(() => undefined); }
  for (const m of MEDIA) if (!m.muted && !OWNM.has(m)) { hushed.media.add(m); m.muted = true; }
};
/** Свой звук недр (не глушить). */
export function ownAudio(c: AudioContext): void { OWN.add(c); }
/** Claude 16.11: своё видео недр (кресло погружения) — тоже не глушить. */
const OWNM = new Set<HTMLMediaElement>();
export function ownMedia(m: HTMLMediaElement): void { OWNM.add(m); }
/** true — заглушить всё, что звучит наверху; false — вернуть как было. */
export function surfaceAudio(mute: boolean): void {
  if (hushT) { clearInterval(hushT); hushT = null; }
  if (mute) { hush(); hushT = setInterval(hush, 400); return; }
  for (const c of hushed.ctx) if (c.state !== 'closed') void c.resume().catch(() => undefined);
  for (const m of hushed.media) m.muted = false;
  hushed.ctx.clear(); hushed.media.clear();
}

const GRAVE_URL = 'assets/models/tomb_grave.glb';   // резная могила с ликом (Meshy rNE3De, CC0)
const GRAVE_SC = 2.85;
// Причалы парома — как в ferry.ts (PIERS): центр верфи и направление к воде; высадка — 30 ед. вглубь суши.
// n — номер шлюза внизу, name — откуда вход (для надписи в шлюзе).
const SPOTS: { id: string; d: number[]; f: number[]; n: number; name: string }[] = [
  { id: 'tomb', d: [-0.742374, 0.60029, 0.297545], f: [0.632613, 0.481791, 0.606365], n: 7, name: 'Могильник' },
];
// Олег 19.10 (2): «могилы раскидай по свету, не обязательно возле парома» — ещё по две плиты на каждом материке,
// в глубине суши (раскладку считает мир: GateHost.extra, одинаково у всех игроков).
const GRAVE_IN = 41;          // от центра верфи вглубь суши: 11 ед. за точкой высадки — первое, на что натыкаешься
const NEED = 10;              // прыжков подряд
const GAP_MS = 3500;          // между прыжками не дольше
const ON_R = 2.2;             // «стоит на плите»
const SLIDE = 2.6, SLIDE_S = 2.4;   // насколько и за сколько секунд плита отъезжает
const HOLE_R = 1.0;           // шагнул ближе — провалился
const OPEN_S = 90;            // яма открыта, потом плита возвращается
const VIEW_R = 450, DROP_R = 650;

export interface GateHost {
  R: number;
  uid(): string;
  heroDir(): pc.Vec3;
  heroAir(): boolean;
  root(): pc.Entity | null;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  glb(url: string): Promise<pc.ContainerResource | null>;
  clear(d: pc.Vec3, r: number): void;
  /** Плиты по материкам: точка на суше, направление «лица», откуда (имя). null — земля ещё не загружена. */
  extra(): { d: pc.Vec3; f: pc.Vec3; name: string }[] | null;
  /** Можно провалиться: не в бою, не на пароме, не в пещере, не спит. */
  free(): boolean;
  /** Провалился в яму: n — номер шлюза, name — откуда. */
  enter(n: number, name: string): void;
}

interface Spot {
  id: string; n: number; name: string;
  d: pc.Vec3; f: pc.Vec3; s: pc.Vec3;   // где плита, касательная к причалу, куда отъезжает
  holder: pc.Entity | null; hole: pc.Entity | null;
  cnt: number; last: number;
  st: 'shut' | 'slide' | 'open' | 'used';
  k: number; openT: number; jig: number; cleared: boolean;
}

export class SecretGate {
  private h: GateHost;
  private spots: Spot[];
  private used: Spot | null = null;   // через какую спустился

  constructor(h: GateHost) {
    this.h = h;
    this.spots = SPOTS.map((p) => {
      const d0 = new pc.Vec3(p.d[0], p.d[1], p.d[2]).normalize();
      const f0 = new pc.Vec3(p.f[0], p.f[1], p.f[2]);
      const f = f0.sub(d0.clone().mulScalar(f0.dot(d0))).normalize();
      const d = this.go(d0, f, -GRAVE_IN);
      const fg = f.clone().sub(d.clone().mulScalar(f.dot(d))).normalize();
      return this.mk(p.id, p.n, p.name, d, fg);
    });
  }
  private extraDone = false;
  private mk(id: string, n: number, name: string, d: pc.Vec3, f: pc.Vec3): Spot {
    return { id, n, name, d, f, s: new pc.Vec3().cross(d, f).normalize(), holder: null, hole: null, cnt: 0, last: 0, st: 'shut', k: 0, openT: 0, jig: 0, cleared: false };
  }

  static allowed(uid: string): boolean { return UNDER_ALL || UNDER_IDS.has(uid); }

  /** Где тайные плиты (для робота). */
  info(): { id: string; d: number[]; st: string; dist: number }[] {
    const hd = this.h.heroDir();
    return this.spots.map((p) => ({ id: p.id, d: [p.d.x, p.d.y, p.d.z], st: p.st, dist: Math.round(this.arc(hd, p.d)) }));
  }

  /** Лорд только что оттолкнулся от земли. */
  jump(): void {
    if (!SecretGate.allowed(this.h.uid())) return;
    const hd = this.h.heroDir();
    for (const p of this.spots) {
      if (p.st !== 'shut' || !p.holder) continue;
      if (this.arc(hd, p.d) > ON_R) { p.cnt = 0; continue; }
      const now = Date.now();
      p.cnt = now - p.last < GAP_MS ? p.cnt + 1 : 1;
      p.last = now;
      if (p.cnt >= 5) p.jig = 0.35;   // плита начинает подрагивать — что-то под ней есть
      if (p.cnt >= NEED) { p.cnt = 0; p.st = 'slide'; }
    }
  }

  /** Раз в кадр. */
  update(dt: number): void {
    if (!this.extraDone) {
      const ex = this.h.extra();
      if (ex) { this.extraDone = true; ex.forEach((e, i) => this.spots.push(this.mk('w' + i, 11 + i, e.name, e.d, e.f))); }
    }
    const hd = this.h.heroDir();
    for (const p of this.spots) this.step(p, hd, dt);
  }
  private step(p: Spot, hd: pc.Vec3, dt: number): void {
    const dist = this.arc(hd, p.d);
    if (!p.holder && dist < VIEW_R) this.spawn(p);
    else if (p.holder && dist > DROP_R) { this.despawn(p); return; }
    if (!p.holder) return;
    if (!p.cleared) { p.cleared = true; this.h.clear(p.d, 3.2); }
    if (p.st === 'slide') {
      p.k = Math.min(1, p.k + dt / SLIDE_S);
      if (p.hole) p.hole.enabled = true;
      if (p.k >= 1) { p.st = 'open'; p.openT = OPEN_S; }
    } else if (p.st === 'open') {
      p.openT -= dt;
      if (dist < HOLE_R && !this.h.heroAir() && this.h.free()) { p.st = 'used'; this.used = p; this.h.enter(p.n, p.name); }
      else if (p.openT <= 0) p.st = 'shut';
    } else if (p.st === 'shut' && p.k > 0) {
      p.k = Math.max(0, p.k - dt / SLIDE_S);
      if (p.k <= 0 && p.hole) p.hole.enabled = false;
    }
    p.jig = Math.max(0, p.jig - dt);
    const wob = p.st === 'slide' ? 0.04 : p.jig > 0 ? 0.03 : 0;
    const e = 1 - Math.pow(1 - p.k, 3);
    const q = this.go(p.d, p.s, e * SLIDE + (wob ? (Math.random() - 0.5) * wob * 2 : 0));
    p.holder.setPosition(q.mulScalar(this.h.R));
  }

  /** Вернулся из недр: плита на место. */
  closeNow(): void {
    const p = this.used;
    if (!p) return;
    p.st = 'shut'; p.k = 0; p.cnt = 0;
    if (p.hole) p.hole.enabled = false;
  }
  /** Куда поставить лорда после возвращения (рядом с плитой, со стороны причала); null — спускался не через плиту. */
  backDir(): pc.Vec3 | null { return this.used ? this.go(this.used.d, this.used.f, 3.2) : null; }
  /** Олег 21.10: куда выводит лифт недр на материк reg — к первой тайной плите этого материка (рядом с ней); null — плиты ещё не разложены. */
  liftDir(reg: string): pc.Vec3 | null {
    const nm = ({ bor: 'Лабия', niva: 'Солярия', kryazh: 'Понтолас', kagun: 'Кагун' } as Record<string, string>)[reg];
    const sp = nm ? this.spots.find((p) => p.name.startsWith(nm)) : undefined;
    return sp ? this.go(sp.d, sp.f, 3.2) : null;
  }
  /** Спуск не через плиту (кнопка) — возвращаться на место. */
  forget(): void { this.used = null; }

  destroy(): void { for (const p of this.spots) this.despawn(p); }

  private spawn(p: Spot): void {
    const root = this.h.root();
    if (!root) return;
    const hl = p.holder = new pc.Entity('kw-secret-grave');
    this.h.orient(hl, p.d, 0, p.f);
    hl.setPosition(p.d.clone().mulScalar(this.h.R));
    root.addChild(hl);
    void this.h.glb(GRAVE_URL).then((res) => {
      if (!res || !hl.parent) return;
      const m = res.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
      const ls = m.getLocalScale().x, lp = m.getLocalPosition().clone();   // у модели свой масштаб и подъём основания — домножаем
      m.setLocalScale(GRAVE_SC * ls, GRAVE_SC * ls, GRAVE_SC * ls);
      m.setLocalPosition(lp.mulScalar(GRAVE_SC));
      hl.addChild(m);
    });
    // яма: чёрный провал с каменной кромкой и слабым голубым светом из глубины (видна, только когда плита отъехала)
    const hole = p.hole = new pc.Entity('kw-secret-hole');
    this.h.orient(hole, p.d, 0, p.f);
    hole.setPosition(p.d.clone().mulScalar(this.h.R + 0.02));
    const mat = (d: number[], e?: number[], ei = 1): pc.StandardMaterial => {
      const m = new pc.StandardMaterial();
      m.diffuse = new pc.Color(d[0], d[1], d[2]); m.useMetalness = false; m.gloss = 0.2;
      if (e) { m.emissive = new pc.Color(e[0], e[1], e[2]); m.emissiveIntensity = ei; }
      m.update();
      return m;
    };
    const mk = (r: number, h: number, y: number, m: pc.Material): void => {
      const e = new pc.Entity('kw-sh');
      e.addComponent('render', { type: 'cylinder', material: m, castShadows: false, receiveShadows: false });
      e.setLocalScale(r * 2, h, r * 2);
      e.setLocalPosition(0, y, 0);
      hole.addChild(e);
    };
    mk(HOLE_R * 1.25, 0.05, 0, mat([0.22, 0.21, 0.23]));
    mk(HOLE_R, 0.06, 0.005, mat([0, 0, 0]));
    mk(HOLE_R * 0.55, 0.062, 0.006, mat([0, 0, 0], [0.05, 0.35, 0.45], 0.6));
    hole.enabled = p.k > 0;
    root.addChild(hole);
  }
  private despawn(p: Spot): void {
    p.holder?.destroy(); p.holder = null;
    p.hole?.destroy(); p.hole = null;
    p.cleared = false;
    if (p.st !== 'used') { p.st = 'shut'; p.k = 0; }
  }
  private arc(a: pc.Vec3, b: pc.Vec3): number { return Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * this.h.R; }
  private go(d: pc.Vec3, t: pc.Vec3, dist: number): pc.Vec3 {
    const a = dist / this.h.R;
    return d.clone().mulScalar(Math.cos(a)).add(t.clone().mulScalar(Math.sin(a))).normalize();
  }
}
