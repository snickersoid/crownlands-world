// ══ «Чёрная кровь Кагуна», акты 1–3 (Олег 11.11–12.11, глава c3 кампании) ══
// • Маркшейдер — последний из Гильдии смолокуров, стоит за воротами Лабиринта на материке Кагуна (c3_01: разговор → лоза-щуп).
// • Белый песок — копается лопатой (та, что из зала Василиска) на берегу Солярии. Склянки варит Хозяйственник (торговец goods):
//   3 песка → 2 склянки, готово через OQ_ORDER_MIN минут, забрать при следующей встрече с ним. Бурдюк шьёт Портниха (tailor)
//   из простой шкуры — в него 3 пробы, не бьётся (c3_02).
// • Пробы нефти (c3_03): лоза дрожит у пятна нафтов, проба набирается 5 с; ударили во время набора — склянка разбилась (стеклобой).
//   Нужны пробы с трёх РАЗНЫХ пятен. Нафт сам выползает к лорду — это и есть первый бой с ним.
// Состояние — surv:kw-oilq-v1 (синк профиля), события квестов — T0 (/q/report) через host.questEv.
import * as pc from 'playcanvas';
import type { MorakHost } from './moraks';
import { merchAt, questMerchAt } from '../merch';
import { peltsTake, peltsGive, peltsGet } from './bears';
import { t } from '../i18n';

export const OILQ_ON = true;
/** Олег 12.11: пока только для троих — Олег, Дрон, Алексей (на сервере — req.ids у c3_*). */
export const OILQ_IDS = new Set<string>(['<ADMIN_TG_ID>', '446223925', '<ADMIN_TG_ID>']);
const KEY = 'surv:kw-oilq-v1';
const NPC_URL = 'assets/models/surveyor.glb';   // MESHY-NPC 20.12 (Олег): Маркшейдер как в сериале Ингрид и Эрика — Meshy по эталону M1_mark_a, риг 1,8 м + «дышит и оглядывается»; был worker_peasant
const NPC_SC = 1.12;
// было: const NPC_URL = 'assets/models/worker_peasant.glb?v=3';   // PERF2 27.11: тот же адрес, что у работника в models.ts — модель (435 КБ) не качается второй раз
const NPC_R = 6;              // м — подойти к Маркшейдеру
const MERCH_R = 25;           // м — торговец рядом (он медленно отъезжает; сервер пускает покупки с 45 м)
const DIG_S = 3, DIG_N = 5, DIG_CD = 20;    // копка: 3 с, +5 песка, пауза 20 с
const FILL_S = 5;             // с — набор пробы
const ROD_R = 45;             // м — лоза дрожит
const OQ_ORDER_MIN = 10;      // мин — склянки у Хозяйственника
const SAND_PER = 3, VIAL_OUT = 2;
const SAND_MAX = 12;         // SANDCAP 18.11: больше не копается — хватит на 8 склянок (квесту нужно 3)

export interface OqHost extends MorakHost {
  heroHp(): number;
  water(d: pc.Vec3): boolean;
  region(d: pc.Vec3): string;          // 'niva' — Солярия
  onKagun(d: pc.Vec3): boolean;
  spots(): { dir: pc.Vec3; r: number }[];
  gates(): pc.Vec3[];                  // ворота Глуши Кагуна: [Могильник↔Лабиринт, Лабиринт↔материк]
  kagunCenter(): pc.Vec3 | null;
  inst(res: pc.ContainerResource): pc.Entity;
  say(msg: string): void;
  questEv(ev: string): void;
  userId(): string;
}
interface St { talk?: number; rod?: number; sand: number; vials: number; cullet: number; bag?: number; bagP?: number; probes: number[]; order?: { n: number; at: number } }
type Act = { key: string; label: string; run: () => void } | null;

const arcM = (a: pc.Vec3, b: pc.Vec3, R: number): number => Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * R;
function lsGet(): St {
  try { const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; return { sand: +o.sand || 0, vials: +o.vials || 0, cullet: +o.cullet || 0, probes: Array.isArray(o.probes) ? o.probes.filter((x: unknown) => Number.isInteger(x)) : [], talk: o.talk, rod: o.rod, bag: o.bag, bagP: +o.bagP || 0, order: o.order && +o.order.n > 0 ? { n: +o.order.n, at: +o.order.at || 0 } : undefined }; } catch { return { sand: 0, vials: 0, cullet: 0, probes: [] }; }
}

export class OilQuest {
  private s: St = lsGet();
  private npc: pc.Entity | null = null;
  private npcDir: pc.Vec3 | null = null;
  private loading = false;
  private btn: HTMLButtonElement | null = null;
  private act: Act = null;
  private busy: { kind: 'dig' | 'fill'; t: number; spot?: number; hp: number } | null = null;
  private digCd = 0;
  private tick = 0;
  private reT = 3;
  private rodSaid: Record<number, number> = {};
  private destroyed = false;

  constructor(private h: OqHost) {
    (window as unknown as { __oilq?: unknown }).__oilq = { st: () => this.s, set: (p: Partial<St>) => { Object.assign(this.s, p); this.save(); }, act: () => this.act?.key ?? null, npc: () => this.npcDir?.toArray() ?? null, run: () => this.act?.run(),
      spots: () => this.h.spots().map((x) => ({ d: x.dir.toArray(), r: x.r })), merch: (m: string) => { try { return merchAt(m)?.d ?? null; } catch { return null; } },
      busy: () => !!this.busy,
      md: (m: string) => { try { const a = merchAt(m); if (!a) return null; const v = new pc.Vec3(a.d[0], a.d[1], a.d[2]); return { len: +v.length().toFixed(3), m: Math.round(arcM(v.clone().normalize(), this.h.heroDir(), this.h.R)), d: a.d.map((x) => +x.toFixed(3)) }; } catch (e) { return String(e); } },
      upd: () => { try { this.update(0.016); return 'ok ' + (this.npcDir ? 'npc' : 'no-npc'); } catch (e) { return 'ERR ' + String((e as Error)?.stack || e).slice(0, 400); } },
      dbg: () => { const g = this.h.gates(); const c = this.h.kagunCenter(); return { g: g.map((x) => x.toArray().map((v) => +v.toFixed(3))), c: c ? c.toArray().map((v) => +v.toFixed(3)) : null, w: g.map((x) => this.h.water(x)), k: g.map((x) => this.h.onKagun(x)) }; },
      coast: (a: number[]) => this.coast(new pc.Vec3(a[0], a[1], a[2]).normalize()) };   // робот песочницы
  }

  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* */ } }
  private shovel(): boolean { try { const id = this.h.userId(); return !!(id && localStorage.getItem('kw-trs-shovel:' + id)); } catch { return false; } }
  private cap(): number { return this.s.vials + (this.s.bag ? 3 - (this.s.bagP || 0) : 0); }

  /** Место Маркшейдера: 14 м от ворот Лабиринт↔материк в сторону руин Сурмага, на суше. */
  private placeNpc(): void {
    if (this.npcDir) return;
    const g = this.h.gates(); const gate = g[1] ?? g[0]; const c = this.h.kagunCenter();
    if (!gate || !c) return;
    const toward = c.clone().sub(gate.clone().mulScalar(gate.dot(c))).normalize();
    for (const m of [14, 18, 22, 10, 26]) {
      const d = gate.clone().add(toward.clone().mulScalar(m / this.h.R)).normalize();
      if (!this.h.water(d)) { this.npcDir = d; return; }
    }
  }
  private ensureNpc(): void {
    if (this.npc || !this.npcDir || this.loading) return;
    this.loading = true;
    void this.h.loadGlb(NPC_URL).then((res) => {
      if (!res || this.destroyed || !this.npcDir) return;
      const e = this.h.inst(res); const root = new pc.Entity('kw-oilq-npc', this.h.app);
      const anims = (res as unknown as { animations?: pc.Asset[] }).animations || [];   // MESHY-NPC 20.12
      const nm = (a: pc.Asset): string => String((a.resource as pc.AnimTrack | null)?.name || a.name || '');
      const clip = anims.find((a) => /breathe|look/i.test(nm(a))) || anims.find((a) => /idle/i.test(nm(a))) || anims[0];
      if (clip?.resource) { e.addComponent('anim', { activate: true }); e.anim!.assignAnimation('idle', clip.resource as pc.AnimTrack); }
      root.addChild(e); this.h.app.root.addChild(root);
      const d = this.npcDir, up = d.clone();
      root.setPosition(d.clone().mulScalar(this.h.R + this.h.ground(d)));
      const fwd = (this.h.kagunCenter() ?? up).clone().sub(up.clone().mulScalar(up.dot(this.h.kagunCenter() ?? up))).normalize().mulScalar(-1);
      const m = new pc.Mat4().setLookAt(pc.Vec3.ZERO, fwd.lengthSq() > 0.5 ? fwd : new pc.Vec3(1, 0, 0), up);
      root.setRotation(new pc.Quat().setFromMat4(m)); root.setLocalScale(NPC_SC, NPC_SC, NPC_SC);   // MESHY-NPC 20.12: было 1.15 у крестьянина
      this.npc = root;
    });
  }

  private coast(d: pc.Vec3): boolean {
    if (this.h.region(d) !== 'niva' || this.h.water(d)) return false;
    const a = Math.abs(d.y) < 0.9 ? new pc.Vec3(0, 1, 0) : new pc.Vec3(1, 0, 0);
    const t1 = new pc.Vec3().cross(d, a).normalize(), t2 = new pc.Vec3().cross(d, t1).normalize();
    for (let i = 0; i < 8; i++) {
      const an = i * Math.PI / 4, k = 10 / this.h.R;
      const p = d.clone().add(t1.clone().mulScalar(Math.cos(an) * k)).add(t2.clone().mulScalar(Math.sin(an) * k)).normalize();
      if (this.h.water(p)) return true;
    }
    return false;
  }
  private merchNear(m: 'goods' | 'tailor', hd: pc.Vec3): boolean {
    try { const a = questMerchAt(m); if (!a || !a.d || a.d.length < 3) return false; const v = new pc.Vec3(a.d[0]!, a.d[1]!, a.d[2]!).normalize(); return arcM(v, hd, this.h.R) < MERCH_R; } catch { return false; }
  }
  private nearSpot(hd: pc.Vec3, extra: number): { i: number; m: number } | null {
    let best: { i: number; m: number } | null = null;
    this.h.spots().forEach((s, i) => { const m = arcM(s.dir, hd, this.h.R) - s.r; if (m < extra && (!best || m < best.m)) best = { i, m }; });
    return best;
  }

  private pick(hd: pc.Vec3): Act {
    const s = this.s;
    if (this.npcDir && arcM(this.npcDir, hd, this.h.R) < NPC_R) return { key: 'talk', label: t('k.oq_talk_btn'), run: () => this.talk() };
    if (this.merchNear('goods', hd)) {
      if (s.order && Date.now() >= s.order.at) return { key: 'take', label: t('k.oq_take_btn', { n: s.order.n }), run: () => this.take() };
      if (!s.order && s.sand >= SAND_PER) return { key: 'order', label: t('k.oq_order_btn', { a: SAND_PER, b: VIAL_OUT }), run: () => this.order() };
    }
    if (!s.bag && this.merchNear('tailor', hd) && (peltsGet().g[0] || 0) > 0) return { key: 'bag', label: t('k.oq_bag_btn'), run: () => this.sew() };
    if (this.h.onKagun(hd) && s.rod) {
      const sp = this.nearSpot(hd, 4);
      if (sp && s.probes.length < 3) return { key: 'fill', label: t('k.oq_probe_btn'), run: () => this.fill(sp.i) };
    }
    if (this.digCd <= 0 && this.s.sand < SAND_MAX && this.shovel() && this.coast(hd)) return { key: 'dig', label: t('k.oq_dig_btn'), run: () => this.dig() };
    return null;
  }

  private talk(): void {
    const first = !this.s.talk;
    this.h.say('⛏️ ' + t('k.oq_npc') + ': ' + t(first ? 'k.oq_talk1' : this.s.probes.length >= 3 ? 'k.oq_talk3' : 'k.oq_talk2'));
    if (first) { this.s.talk = Date.now(); this.s.rod = Date.now(); this.save(); setTimeout(() => this.h.say('🪄 ' + t('k.oq_rod_got')), 2500); }
    this.h.questEv('oq_talk');
  }
  private order(): void {
    if (this.s.sand < SAND_PER || this.s.order) return;
    this.s.sand -= SAND_PER; this.s.order = { n: VIAL_OUT, at: Date.now() + OQ_ORDER_MIN * 60000 }; this.save();
    this.h.say('🧺 ' + t('k.oq_order_ok', { m: OQ_ORDER_MIN }));
  }
  private take(): void {
    const o = this.s.order; if (!o || Date.now() < o.at) return;
    this.s.vials += o.n; this.s.order = undefined; this.save();
    this.h.say('🧪 ' + t('k.oq_take_ok', { n: o.n, s: this.s.vials })); this.goal();
  }
  private sew(): void {
    const n = peltsTake('pelt0'); if (n <= 0) return;
    if (n > 1) peltsGive('pelt0', n - 1);
    this.s.bag = Date.now(); this.s.bagP = 0; this.save();
    this.h.say('👜 ' + t('k.oq_bag_ok')); this.goal();
  }
  private dig(): void { this.busy = { kind: 'dig', t: DIG_S, hp: this.h.heroHp() }; }
  private fill(i: number): void {
    if (this.s.probes.includes(i)) { this.h.say(t('k.oq_probe_dup')); return; }
    if (this.cap() <= 0) { this.h.say(t('k.oq_probe_none')); return; }
    this.busy = { kind: 'fill', t: FILL_S, spot: i, hp: this.h.heroHp() };
  }
  private goal(): void { if (this.s.vials >= 3 || this.s.bag) this.h.questEv('oq_vials'); }

  private finish(): void {
    const b = this.busy!; this.busy = null;
    if (b.kind === 'dig') { this.s.sand += DIG_N; this.digCd = DIG_CD; this.save(); this.h.say('🏖️ ' + t('k.oq_dig_got', { n: DIG_N, s: this.s.sand })); return; }
    const i = b.spot!;
    if (this.s.bag && (this.s.bagP || 0) < 3) this.s.bagP = (this.s.bagP || 0) + 1; else this.s.vials--;
    this.s.probes.push(i); this.save();
    const n = this.s.probes.length;
    this.h.say('🛢️ ' + t('k.oq_probe_ok', { n }));
    this.h.questEv('oq_p' + n);
    if (n >= 3) setTimeout(() => this.h.say('⛏️ ' + t('k.oq_back')), 2000);
  }
  /** Удар во время набора: склянка бьётся (бурдюк держит), набор сорван. */
  private broke(): void {
    const b = this.busy!; this.busy = null;
    if (b.kind === 'fill' && !(this.s.bag && (this.s.bagP || 0) < 3) && this.s.vials > 0) { this.s.vials--; this.s.cullet++; this.save(); this.h.say('💥 ' + t('k.oq_probe_broke')); }
    else this.h.say(t('k.oq_interrupted'));
  }

  update(dt: number): void {
    if (this.destroyed) return;
    this.placeNpc(); this.ensureNpc();
    if (this.digCd > 0) this.digCd -= dt;
    const hd = this.h.heroDir();
    if (this.busy) {
      if (this.h.heroHp() < this.busy.hp - 0.5) this.broke();
      else if ((this.busy.t -= dt) <= 0) this.finish();
    }
    if (this.npc && this.npcDir && arcM(this.npcDir, hd, this.h.R) < 60) this.h.tag('oilq-npc', this.npcDir.clone().mulScalar(this.h.R + this.h.ground(this.npcDir) + 2.6), `<div style="font:800 12px system-ui,sans-serif;color:#e9d29a;text-shadow:0 1px 3px #000">⛏️ ${t('k.oq_npc')}</div>`);
    if ((this.tick -= dt) > 0 && !this.busy) return;
    this.tick = 0.4;
    if ((this.reT -= 0.4) <= 0) {   // уже сделанное — повторно в журнал (квест взят позже, другой день): questEv сам отсеет ненужное
      this.reT = 30;
      if (this.s.talk) this.h.questEv('oq_talk');
      this.goal();
      for (let k = 1; k <= Math.min(3, this.s.probes.length); k++) this.h.questEv('oq_p' + k);
    }
    if (this.h.onKagun(hd) && this.s.rod && this.s.probes.length < 3) {
      const sp = this.nearSpot(hd, ROD_R);
      if (sp && !this.s.probes.includes(sp.i) && sp.m > 4 && (this.rodSaid[sp.i] || 0) < Date.now() - 60000) { this.rodSaid[sp.i] = Date.now(); this.h.say('🪄 ' + t('k.oq_rod')); }
    }
    this.act = this.busy ? null : this.pick(hd);
    this.render();
  }

  private render(): void {
    if (!this.btn) {
      const b = document.createElement('button');
      b.id = 'oq-btn';
      b.style.cssText = 'position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9500;display:none;padding:9px 16px;border-radius:12px;border:1px solid rgba(233,210,154,.55);background:rgba(20,16,12,.86);color:#f3e6c4;font:800 14px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.5);max-width:80vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      b.addEventListener('click', (e) => { e.stopPropagation(); this.act?.run(); this.tick = 0; });
      document.body.appendChild(b); this.btn = b;
    }
    const b = this.btn;
    if (this.busy) { b.style.display = 'block'; b.disabled = true; b.textContent = (this.busy.kind === 'dig' ? '🪏 ' : '🧪 ') + t('k.oq_working') + ' ' + Math.max(1, Math.ceil(this.busy.t)); return; }
    b.disabled = false;
    if (!this.act) { b.style.display = 'none'; return; }
    b.style.display = 'block'; b.textContent = this.act.label;
  }

  destroy(): void {
    this.destroyed = true;
    try { this.npc?.destroy(); } catch { /* */ }
    try { this.btn?.remove(); } catch { /* */ }
    this.npc = null; this.btn = null;
  }
}
