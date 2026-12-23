// ЭФИР 14.12.2026 (Олег): Ингрид и Эрик — ИИ-ведущие, общие для всех игроков. Где стоят и что говорят — решает сервер
// (mp-server/hosts.mjs), здесь только модель, голос и надпись. Тела — те же, что у спутников (companion.ts / eric.ts), методом puppet().
import * as pc from 'playcanvas';
import { Companion, type GirlHost } from './companion';
import { Eric } from './eric';
import type { Chan, MoveIn } from './host-learn';
import { gameSfxOn, gameVolAll } from '../audio/sfx';
import { HorseRig, DONKEY_BONES, STALLION_BONES } from '../entities/horse-rig';

export const HOST_I = '9999000011', HOST_E = '9999000012';
// КОМАНДЫ 15.12: a — жест (wave | bow | dance), m — верхом (h — конь, d — ослик), w — оружие в руках
// УЧЁБА 23.12: b — привычки тела, mv — выученное движение, которое показывает сейчас
interface HostIn { id: string; n: string; d: number[]; f: number[]; v: number; a?: string; m?: string; w?: number; b?: Chan; mv?: MoveIn }
interface SayIn { id: string; w: 'ingrid' | 'erik'; tx: string; f: string; at: number; d: number }
export interface HostsIn { t: number; p: number[]; l?: HostIn[]; s?: SayIn[] }
interface Mount { kind: string; root: pc.Entity | null; rig: HorseRig | null; loading: boolean }
interface Pup { id: string; name: string; d: pc.Vec3; td: pc.Vec3; f: pc.Vec3; v: number; say: string; until: number; body: Companion | Eric; a: string; m: string; w: boolean; horse: Mount | null }

const HEAR = 45;   // м — дальше голос не слышно
// Те же модели и посадка, что у коня игрока (kingdom-world: HORSE_SCALE, HORSE_SKINS)
const HORSE_SCALE = 1.3;
const MOUNTS: Record<string, { url: string; bones: typeof DONKEY_BONES; seatY: number; seatZ: number }> = {
  d: { url: 'assets/models/donkey.glb', bones: DONKEY_BONES, seatY: 1.17, seatZ: -0.2 },
  h: { url: 'assets/models/horse.glb', bones: STALLION_BONES, seatY: 1.25, seatZ: -0.2 },
};

export class StreamHosts {
  private pups = new Map<string, Pup>();
  private dir: pc.Vec3 | null = null;
  private at = 0;                       // когда пришло последнее место (мс)
  private off: number | null = null;    // часы сервера − мои
  private queue: (SayIn & { u?: Promise<AudioBuffer | null> })[] = [];
  private done = new Set<string>();
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private cur: { w: string; end: number } | null = null;

  constructor(private host: GirlHost, private audioUrl: (f: string) => string) { }

  apply(h: HostsIn | null | undefined): void {
    const now = Date.now();
    if (!h || !Array.isArray(h.p)) { if (this.at && now - this.at > 6000) this.clear(); return; }
    this.at = now; this.off = this.off === null ? h.t - now : this.off + (h.t - now - this.off) * 0.2;
    this.dir = new pc.Vec3(h.p[0], h.p[1], h.p[2]).normalize();
    if (!h.l) { for (const p of this.pups.values()) p.body.puppetHide(); return; }
    for (const o of h.l) {
      const d = new pc.Vec3(o.d[0], o.d[1], o.d[2]).normalize();
      let p = this.pups.get(o.id);
      if (!p) { p = { id: o.id, name: o.n, d: d.clone(), td: d, f: new pc.Vec3(0, 0, 1), v: 0, say: '', until: 0, body: o.id === HOST_I ? new Companion(this.host) : new Eric(this.host), a: '', m: '', w: false, horse: null }; this.pups.set(o.id, p); }
      p.name = o.n; p.td = d; p.f.set(o.f[0]!, o.f[1]!, o.f[2]!); p.v = o.v;
      p.a = typeof o.a === 'string' ? o.a : ''; p.m = o.m === 'h' || o.m === 'd' ? o.m : ''; p.w = !!o.w; p.body.puppetLearn(o.b, o.mv);
      if (p.d.distance(d) * this.host.R > 25) p.d.copy(d);
    }
    for (const s of h.s || []) if (!this.done.has(s.id) && !this.queue.some((q) => q.id === s.id)) this.queue.push(s);
  }
  private clear(): void { for (const p of this.pups.values()) { p.body.destroy(); this.dropHorse(p); } this.pups.clear(); this.dir = null; this.queue = []; this.at = 0; }
  private dropHorse(p: Pup): void { try { p.horse?.root?.destroy(); } catch { /* */ } p.horse = null; }

  /** Конь или ослик под ведущим: та же модель и «оснастка» ног (HorseRig), что у коня игрока. null — пока грузится. */
  private mount(p: Pup, dt: number, view: pc.Vec3): { lift: number; back: number } | null {
    if (!p.m) { if (p.horse) this.dropHorse(p); return null; }
    const def = MOUNTS[p.m]!;
    if (p.horse && p.horse.kind !== p.m) this.dropHorse(p);
    if (!p.horse) {
      const h: Mount = { kind: p.m, root: null, rig: null, loading: true }; p.horse = h;
      void this.host.loadGlb(def.url).then((res) => {
        if (!res || p.horse !== h) return;
        const model = res.instantiateRenderEntity({ castShadows: true, receiveShadows: false });
        model.setLocalScale(HORSE_SCALE, HORSE_SCALE, HORSE_SCALE);
        const root = new pc.Entity('sh-horse-' + p.id, this.host.app); root.addChild(model); this.host.app.root.addChild(root);
        h.root = root; h.rig = new HorseRig(model, def.bones); h.loading = false;
      });
    }
    const h = p.horse; if (!h.root || !h.rig) return null;
    const R = this.host.R, vis = !this.host.hidden() && p.d.distance(view) * R < 160;
    h.root.enabled = vis; if (!vis) return null;
    h.root.setPosition(p.d.clone().mulScalar(R + this.host.ground(p.d)));
    this.host.orient(h.root, p.d, 0, p.f);
    h.rig.update(dt, Math.min(1, p.v / 6));
    return { lift: def.seatY * HORSE_SCALE, back: -def.seatZ * HORSE_SCALE };
  }

  update(dt: number, view: pc.Vec3): void {
    if (this.at && Date.now() - this.at > 15000) { this.clear(); return; }
    const R = this.host.R;
    for (const p of this.pups.values()) {
      // идёт с серверной скоростью, отставание от последнего места плавно догоняет
      const gap = p.d.distance(p.td) * R;
      const v = gap > 0.06 ? Math.max(0.3, Math.min(9, p.v > 0 ? p.v + (gap - p.v * 0.4) * 0.8 : gap * 3)) : 0;
      if (v > 0) p.d.add(p.td.clone().sub(p.d).mulScalar(Math.min(1, (v * dt) / Math.max(gap, 1e-4)))).normalize();
      const on = performance.now() < p.until;
      const seat = this.mount(p, dt, view);
      p.body.puppetAct(p.a, !!seat, p.w, p.w ? this.foe(p.d) : null);
      p.body.puppet(dt, p.d, p.f, seat ? 0 : v, view, 'sh-' + p.id, '🎙 ' + p.name, on ? p.say : '', seat);
    }
    this.voice(view);
  }

  /** Голос: громкость по расстоянию; звук игры выключен — остаётся только надпись. */
  private voice(view: pc.Vec3): void {
    if (this.off === null) return;
    const now = Date.now() + this.off;
    if (this.gain && this.cur) {
      const p = this.pups.get(this.cur.w === 'ingrid' ? HOST_I : HOST_E);
      if (p) this.gain.gain.value = this.vol(p.d, view);
      if (now > this.cur.end) this.cur = null;
    }
    const loud = gameSfxOn() && gameVolAll() > 0;
    for (const s of this.queue) if (loud && s.f && !s.u && s.at - now < 6000) s.u = this.load(s.f);
    const i = this.queue.findIndex((s) => now >= s.at - 60);
    if (i < 0) return;
    const s = this.queue.splice(i, 1)[0]!;
    this.done.add(s.id); if (this.done.size > 200) this.done = new Set([...this.done].slice(-100));
    if (now > s.at + Math.min(2500, s.d * 500)) return;   // опоздали — не начинаем с середины
    const p = this.pups.get(s.w === 'ingrid' ? HOST_I : HOST_E);
    if (!p) return;
    p.say = s.tx; p.until = performance.now() + s.d * 1000 + 900;
    if (!s.u) return;
    void s.u.then((b) => {
      const c = this.ctx;
      if (!b || !c || c.state !== 'running' || Date.now() + (this.off || 0) > s.at + 3000) return;
      if (!this.gain) { this.gain = c.createGain(); this.gain.connect(c.destination); }
      this.gain.gain.value = this.vol(p.d, view); this.cur = { w: s.w, end: s.at + s.d * 1000 + 300 };
      const n = c.createBufferSource(); n.buffer = b; n.connect(this.gain); n.start();
    });
  }
  private vol(d: pc.Vec3, view: pc.Vec3): number {
    const m = d.distance(view) * this.host.R;
    return gameSfxOn() ? gameVolAll() * Math.pow(Math.max(0, 1 - Math.max(0, m - 6) / HEAR), 1.5) : 0;
  }
  private async load(f: string): Promise<AudioBuffer | null> {
    try {
      if (!this.ctx) this.ctx = new AudioContext();
      if (this.ctx.state !== 'running') { try { await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 400))]); } catch { /* без касания экрана звук нельзя */ } }
      const r = await fetch(this.audioUrl(f));
      return r.ok ? await this.ctx.decodeAudioData(await r.arrayBuffer()) : null;
    } catch { return null; }
  }

  /** Ближний живой скелет до 14 м — по нему бьют (только картинка: урон скелету ведущие не наносят). Мир даёт список через window.__kw. */
  private foe(d: pc.Vec3): pc.Vec3 | null {
    try {
      const k = (window as unknown as { __kw?: { walkers?: { skel?: boolean; dir?: pc.Vec3; hp?: number; mode?: string }[] } }).__kw;
      let b: pc.Vec3 | null = null, bm = 14;
      for (const w of k?.walkers || []) {
        if (!w.skel || !w.dir || w.mode === 'dead' || (typeof w.hp === 'number' && w.hp <= 0)) continue;
        const m = w.dir.distance(d) * this.host.R; if (m < bm) { bm = m; b = w.dir; }
      }
      return b;
    } catch { return null; }
  }

  /** Ближний ведущий для кнопки разговора. */
  near(from: pc.Vec3, r: number): { id: string; name: string; dist: number } | null {
    let b: { id: string; name: string; dist: number } | null = null;
    for (const p of this.pups.values()) { const m = p.d.distance(from) * this.host.R; if (m < r && (!b || m < b.dist)) b = { id: p.id, name: p.name, dist: m }; }
    return b;
  }
  /** Где ведущие (для карты и эфира); null — их сейчас нет. */
  where(): pc.Vec3 | null { return this.dir; }
  /** Точка пары и взгляд камеры эфира: идут — из-за спины, стоят — сбоку, чтобы видеть обоих. */
  camAt(): { d: pc.Vec3; f: pc.Vec3 } | null {
    const a = this.pups.get(HOST_I), b = this.pups.get(HOST_E);
    if (!a || !b) return this.dir ? { d: this.dir.clone(), f: new pc.Vec3(0, 1, 0) } : null;
    const d = a.d.clone().add(b.d).normalize();
    return { d, f: a.v > 0 ? a.f.clone().add(b.f) : new pc.Vec3().cross(b.d.clone().sub(a.d).normalize(), d) };
  }
  destroy(): void { this.clear(); try { void this.ctx?.close(); } catch { /* */ } this.ctx = null; this.gain = null; }
}
