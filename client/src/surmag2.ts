// S2FULL 23.11.2026 (Олег 17–20.11, BIBLE §18 «ТАЙНА»): огромный Сурмаг в полёте и Пронзатель.
// Всё решает сервер (mp-server/surmag2.mjs): маршрут, раскрытие груди, попадания, забор, порча, вклады. Здесь — только показ:
// демон в небе над материком (кружит, пикирует, раскрывает грудь — белое сердце), путь на карте мира, окно Пронзателя
// (вклад золотом, копья, «Пронзить!»), сообщения. До первого пробуждения сервер ничего не присылает — тайна держится.
import * as pc from 'playcanvas';
import { t } from './i18n';
import { Clips, basis, glowMat } from './environment/surmag-rise';

export interface S2Net {
  v: number; now: number; ph: 'idle' | 'flight'; at: number; rise: number; route: [string, number, number][]; hp: number; max: number; wk: number; kl: number;
  my: string | null; ov?: string; ch?: number; ci?: number; cn?: number; ck?: number; cf?: number; fk?: number; fkl?: number; kr?: number;
}
interface PzV { need: number; got: number; done: number; sp: number; n: number; my: number; top: [string, number][]; lords: number }
interface S2View extends Partial<S2Net> { ok: boolean; err?: string; pz?: Record<string, PzV>; bal?: number; spear?: number; perLord?: number; minGive?: number; safe?: boolean; did?: string; hit?: number; dead?: number; why?: string }

export interface S2Host {
  app: pc.AppBase; R: number; uid: string;
  heroPos(): pc.Vec3; heroDir(): pc.Vec3; ground(d: pc.Vec3): number;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  say(msg: string, keep?: boolean): void;
  tag(key: string, p: pc.Vec3, html: string, maxD: number): void;
  mapMode(): boolean; busy(): boolean;
  fenceKnock(toLv: number | null, times: number): void;
  shake(a: number, d: number): void;
  post(body: Record<string, unknown>): Promise<S2View | null>;
  /** MESHY-NPC 20.12: своя земля лорда (для 3D-Пронзателя) и вставка модели. */
  home?(): pc.Vec3 | null;
  inst?(res: pc.ContainerResource): pc.Entity;
}

// центры материков на шаре (NL_GEO.centers на сервере, те же оси, что у участков)
export const S2_CENTERS: Record<string, [number, number, number]> = {
  kryazh: [0.7472, 0.6386, -0.1843], niva: [0.2573, -0.0658, 0.9641], bor: [-0.3841, 0.0966, -0.9182], kagun: [-0.7796, -0.6005, 0.1776],
};
const CONT_ORDER = ['bor', 'niva', 'kryazh'];
const DEMON_URL = 'assets/models/surmag3d.glb';
// MESHY-NPC 20.12 (Олег): Пронзатель в мире — огромная баллиста Meshy у своей земли лорда, смотрит на Кагун.
// 20.12 v2: модель по концепту Flow — огромный арбалет на колёсной платформе
const PZ_URL = 'assets/models/pronzatel.glb', PZ_SC = 6, PZ_LIFT = 0.617 * 6, PZ_TOP = 7.4, PZ_FWD_SIGN = 1, PZ_OFF = 22, PZ_SEE = 450, PZ_TAG = 90;
const MODEL_H = 4, SC = 20;     // рост модели 4 м; в полёте ×20 ≈ 80 м
const ALT = 30, ORB_R = 240, ORB_T = 50;    // высота ступней, радиус и период круга над землёй лорда (виден над горизонтом)
const contName = (c: string | null | undefined): string => (c ? t('k.cont_' + c) : '');
const ERRS = new Set(['gold', 'min', 'built', 'not_built', 'no_spear', 'spears_full', 'busy', 'not_here', 'no_land', 'auth']);
const errTxt = (e: string | undefined): string => t('k.s2_err_' + (e && ERRS.has(e) ? e : 'x'));
const fmt = (n: number): string => Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ');
const v3 = (a: [number, number, number]): pc.Vec3 => new pc.Vec3(a[0], a[1], a[2]).normalize();
const slerp = (a: pc.Vec3, b: pc.Vec3, k: number): pc.Vec3 => {
  const d = Math.max(-1, Math.min(1, a.dot(b))), w = Math.acos(d);
  if (w < 1e-4) return a.clone();
  const s = Math.sin(w), x = Math.sin((1 - k) * w) / s, y = Math.sin(k * w) / s;
  return new pc.Vec3(a.x * x + b.x * y, a.y * x + b.y * y, a.z * x + b.z * y).normalize();
};

export class Surmag2 {
  net: S2Net | null = null;
  private skew = 0;                       // серверное время − локальное
  private res: pc.ContainerResource | null = null;
  private loading = false;
  private root: pc.Entity | null = null;
  private clips: Clips | null = null;
  private heart: pc.Entity | null = null;
  private heartM: pc.StandardMaterial | null = null;
  private t = 0;
  private pos = new pc.Vec3();
  private lastOv = '';
  private lastPh = '';
  private lastWk = -1;
  private lastKl = -1;
  private lastCh = false;
  private btn: HTMLElement | null = null;
  private win: HTMLElement | null = null;
  private view: S2View | null = null;
  private spears: { e: pc.Entity; a: pc.Vec3; b: pc.Vec3; t: number }[] = [];
  private spearM: pc.StandardMaterial | null = null;
  private camE: pc.Entity | null = null;
  private camW = 0;
  private camHold = 0;                     // сколько ещё секунд камера смотрит на демона
  private lookKey = '';
  private lastDt = 0.016;
  private pzRes: pc.ContainerResource | null = null;   // MESHY-NPC 20.12
  private pzE: pc.Entity | null = null;
  private pzLoading = false;
  private pzDir: pc.Vec3 | null = null;
  private pzAt = 0;
  constructor(private h: S2Host) {}

  /** Камера игры смотрит под ноги — небо за кадром. На прилёте к лорду (7 с) и пока раскрыта грудь камера плавно
   *  поднимает взгляд на демона из-за спины лорда и так же плавно возвращается (как облёт в surmag-rise). */
  camBlend(cam: pc.Entity | null): void {
    const want = cam && this.root?.enabled && this.camHold > 0 && !this.h.mapMode() && !this.h.busy() ? 1 : 0;
    this.camW += (want - this.camW) * Math.min(1, this.lastDt * 1.6);
    if (!cam || this.camW < 0.002 || !this.root) return;
    const hero = this.h.heroPos(), up = hero.clone().normalize();
    const tgt = this.chestP();
    const to = tgt.clone().sub(hero), flat = to.clone().sub(up.clone().mulScalar(to.dot(up)));
    if (flat.lengthSq() < 1e-6) return;
    flat.normalize();
    const eye = hero.clone().sub(flat.clone().mulScalar(22)).add(up.clone().mulScalar(12));
    const ed = eye.clone().normalize(), minR = this.h.R + this.h.ground(ed) + 7;   // не под землёй на склоне
    if (eye.length() < minR) eye.copy(ed.mulScalar(minR));
    this.camE ??= new pc.Entity('s2-cam');
    this.camE.setPosition(eye); this.camE.lookAt(tgt, up);
    const p0 = cam.getPosition().clone(), q0 = cam.getRotation().clone();
    cam.setPosition(new pc.Vec3().lerp(p0, eye, this.camW));
    cam.setRotation(new pc.Quat().slerp(q0, this.camE.getRotation(), this.camW));
  }

  /** Поле s2 из ответа /kingdoms/pos. */
  apply(n: S2Net | null | undefined): void {
    if (!n || typeof n !== 'object' || n.v !== 1) return;
    this.skew = n.now - Date.now();
    const first = !this.net;
    this.net = n;
    if (first) { this.lastWk = n.wk; this.lastKl = n.kl; this.lastPh = n.ph; this.lastOv = n.ov || ''; }
    if (n.wk !== this.lastWk) { this.lastWk = n.wk; this.h.say('☠️ ' + t('k.s2_wake'), true); this.h.shake(0.6, 2.5); }
    if (n.kl !== this.lastKl) { this.lastKl = n.kl; this.h.say('💘 ' + t('k.s2_killed'), true); }
    if ((n.ov || '') !== this.lastOv) {
      this.lastOv = n.ov || '';
      if (n.ov && n.ov === n.my) this.h.say('👹 ' + t('k.s2_over_mine'), true);
      else if (n.ov) this.h.say('👹 ' + t('k.s2_over', { c: contName(n.ov) }));
    }
    if (n.ph !== this.lastPh) { if (n.ph === 'idle' && this.lastPh === 'flight' && n.kl === this.lastKl) this.h.say('🌫 ' + t('k.s2_gone')); this.lastPh = n.ph; }
    // забор: сервер сносит уровень у себя; клиент применяет у себя (локальная копия поместья)
    const key = 'surv:kw-s2fk:' + this.h.uid;
    let seen: number | null = null; try { const s = localStorage.getItem(key); seen = s == null ? null : Number(s) || 0; } catch { seen = null; }
    const fk = n.fk || 0;
    if (fk && (seen == null || fk > seen)) {
      this.h.fenceKnock(seen == null ? (n.fkl ?? null) : null, seen == null ? 0 : fk - seen);
      if (seen != null) this.h.say('🧱 ' + t('k.s2_fence'), true);
    }
    if (seen == null || fk > seen) try { localStorage.setItem(key, String(fk)); } catch { /* */ }
    this.btnShow();
    if (this.win) this.winDraw();
  }
  /** Множитель времени добычи (порча); 1 — нет порчи. */
  timeK(): number { return Math.max(1, Math.min(4, this.net?.ck || 1)); }
  /** Доля поля добычи (порча); 1 — нет порчи. */
  fieldK(): number { return Math.max(0.2, Math.min(1, this.net?.cf || 1)); }
  kagunRight(): boolean { return !!this.net?.kr; }
  /** Сейчас идёт подъём у руин (для сцены surmag-rise у тех, кто рядом). */
  rising(): boolean { const n = this.net; if (!n || n.ph !== 'flight') return false; const s = this.now() - n.at; return s >= 0 && s < n.rise; }
  wakeId(): number { return this.net?.wk || 0; }
  private now(): number { return Date.now() + this.skew; }

  /** Где демон сейчас (направление на шаре) и что делает. */
  private where(now: number): { d: pc.Vec3; c: string | null; mode: 'rise' | 'fly' | 'hover' | 'gone' } {
    const n = this.net!, kag = v3(S2_CENTERS.kagun!);
    if (n.ph !== 'flight') return { d: kag, c: null, mode: 'gone' };
    if (now < n.at + n.rise) return { d: kag, c: 'kagun', mode: 'rise' };
    let prev = kag, pt = n.at + n.rise;
    for (const [c, a, b] of n.route) {
      const cc = v3(S2_CENTERS[c] || S2_CENTERS.kagun!);
      if (now < a) return { d: slerp(prev, cc, Math.max(0, Math.min(1, (now - pt) / Math.max(1, a - pt)))), c: null, mode: 'fly' };
      if (now < b) return { d: cc, c, mode: 'hover' };
      prev = cc; pt = b;
    }
    return { d: prev, c: null, mode: 'gone' };
  }

  update(dt: number): void {
    const n = this.net;
    this.lastDt = dt;
    this.camHold = Math.max(0, this.camHold - dt);
    this.spearTick(dt);
    if (!n) return;
    const now = this.now();
    this.mapTags(now);
    this.pzTick();   // MESHY-NPC 20.12
    const w = this.where(now);
    const hd = this.h.heroDir();
    const show = !this.h.busy() && w.mode !== 'gone' && w.mode !== 'rise' && (w.mode === 'hover' ? w.c === n.my || hd.dot(w.d) > 0.93 : hd.dot(w.d) > 0.9);
    if (!show) { if (this.root) this.root.enabled = false; if (this.heart) this.heart.enabled = false; if (this.halo) this.halo.enabled = false; this.camHold = 0; return; }
    if (!this.res) { this.load(); return; }
    if (!this.root) this.build();
    const root = this.root!;
    root.enabled = true;
    this.t += dt;
    // круг над землёй лорда (или над центром материка, если лорд далеко), время от времени — пике
    const centre = w.mode === 'hover' ? (hd.dot(w.d) > 0.93 ? hd : w.d) : w.d;
    const up = centre.clone().normalize(), ax = new pc.Vec3().cross(up, Math.abs(up.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(), bx = new pc.Vec3().cross(up, ax).normalize();
    const open = !!n.ch && n.ov === w.c;
    const ang = this.t * Math.PI * 2 / ORB_T, dive = open ? 0 : Math.max(0, Math.sin(this.t * 0.37)) ** 6;
    const r = open ? ORB_R * 0.6 : ORB_R, alt = Math.max(6, (open ? ALT * 0.5 : ALT) - dive * 22);   // пике — почти до земли
    const g = this.h.ground(up);
    const off = ax.clone().mulScalar(Math.cos(ang) * r).add(bx.clone().mulScalar(Math.sin(ang) * r));
    const target = up.clone().mulScalar(this.h.R + g + alt).add(off);
    if (this.pos.lengthSq() < 1) this.pos.copy(target); else this.pos.lerp(this.pos, target, Math.min(1, dt * 1.2));
    root.setPosition(this.pos);
    const loc = this.pos.clone().normalize();
    const hero = this.h.heroPos();
    const fwd = open ? hero.clone().sub(this.pos) : ax.clone().mulScalar(-Math.sin(ang)).add(bx.clone().mulScalar(Math.cos(ang)));
    basis(root, loc, fwd.lengthSq() > 1e-6 ? fwd : ax);
    const C = this.clips;
    if (C) {
      if (open) { const k = Math.min(1, ((n.ch ?? 0) > 0 ? 1 : 0)); C.pose([['chest', Math.min(C.dur('chest') * 0.55, (this.t % 6) * 0.5 + 0.6), k]]); }
      else if (dive > 0.4) C.pose([['roar', (this.t * 0.8) % C.dur('roar'), 1]]);
      else C.pose([['idle', this.t % C.dur('idle'), 1]]);
    }
    if (this.heart && this.heartM) {
      this.heart.enabled = open; if (this.halo) this.halo.enabled = open;
      if (open) {
        const beat = (this.t * 1.15) % 1, pulse = Math.max(Math.exp(-((beat - 0.1) ** 2) / 0.004), 0.65 * Math.exp(-((beat - 0.3) ** 2) / 0.006));
        const hp = this.chestP().add(this.root!.forward.clone().mulScalar(-MODEL_H * SC * 0.06)), s = MODEL_H * SC * (0.085 + 0.04 * pulse);   // крупно и перед грудью — видно издалека
        this.heart.setPosition(hp); this.heart.setLocalScale(s, s, s * 0.7);
        this.heartM.emissiveIntensity = 2 + 2 * pulse; this.heartM.update();
        this.halo?.setPosition(hp); if (this.halo?.light) this.halo.light.intensity = 1.5 + 4 * pulse;
      }
    }
    if (open && !this.lastCh && n.ov === n.my) this.h.say('💘 ' + t('k.s2_chest'), true);
    if (open && !this.lastCh) this.camHold = Math.max(this.camHold, Math.min(10, (n.ch || 8000) / 1000));
    const lk = w.mode === 'hover' ? (w.c || '') + ':' + n.at : '';
    if (lk && lk !== this.lookKey) { this.lookKey = lk; this.camHold = Math.max(this.camHold, 7); }   // прилетел — показать
    this.lastCh = open;
  }

  private load(): void {
    if (this.loading) return;
    this.loading = true;
    void this.h.loadGlb(DEMON_URL).then((r) => { this.res = r; }).catch(() => undefined).finally(() => { this.loading = false; });
  }
  private build(): void {
    const app = this.h.app, root = new pc.Entity('s2-fly');
    app.root.addChild(root);
    // как в surmag-rise: у модели свой масштаб — умножаем на него; без отсечения (у скелетной модели AABB неверный);
    // трещины светятся тёплым (та же текстура), чтобы чёрный демон читался на фоне неба
    const m = this.res!.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
    const ms = m.getLocalScale(); m.setLocalScale(ms.x * SC, ms.y * SC, ms.z * SC);
    root.addChild(m);
    for (const r of m.findComponents('render') as pc.RenderComponent[]) for (const mi of r.meshInstances || []) {
      mi.cull = false;
      const mt = (mi.material as pc.StandardMaterial).clone();
      mt.useMetalness = false; mt.specular = new pc.Color(0.22, 0.2, 0.2); mt.gloss = 0.35;
      mt.emissiveMap = mt.diffuseMap; mt.emissive = new pc.Color(1, 0.55, 0.3); mt.emissiveIntensity = 0.3;
      mt.update(); mi.material = mt;
    }
    const tracks: { name?: string; duration?: number }[] = [];
    for (const a of (this.res as unknown as { animations?: pc.Asset[] }).animations || []) { const tr = a.resource as { name?: string } | null; if (tr) tracks.push(tr); }
    this.clips = new Clips(m, tracks);
    this.chestBone = m.findByName('Spine02') as pc.Entity | null;
    // белое сердце на кости груди (видно, только когда грудь раскрыта)
    const hm = glowMat(1, 1, 1, 2.2);
    const heart = new pc.Entity('s2-heart'); heart.addComponent('render', { type: 'sphere', material: hm, castShadows: false, receiveShadows: false });
    const halo = new pc.Entity('s2-halo'); halo.addComponent('light', { type: 'omni', color: new pc.Color(0.92, 0.96, 1), intensity: 3, range: 4 * SC, castShadows: false });
    app.root.addChild(heart); app.root.addChild(halo);
    heart.enabled = false; halo.enabled = false;
    this.heart = heart; this.heartM = hm; this.halo = halo;
    this.root = root;
  }
  private chestBone: pc.Entity | null = null;
  private halo: pc.Entity | null = null;
  /** Грудь демона в мире: кость Spine02 (или 0,6 роста над ступнями) и чуть вперёд. */
  private chestP(): pc.Vec3 {
    const r = this.root!, up = r.getPosition().clone().normalize(), f = r.forward.clone().mulScalar(-1);
    const p = this.chestBone ? this.chestBone.getPosition().clone() : r.getPosition().clone().add(up.clone().mulScalar(MODEL_H * SC * 0.6));
    return p.add(f.mulScalar(MODEL_H * SC * 0.05)).add(up.mulScalar(MODEL_H * SC * 0.02));
  }

  /** Путь на карте мира: метки над материками маршрута и сам демон. */
  private mapTags(now: number): void {
    const n = this.net!;
    if (!this.h.mapMode() || n.ph !== 'flight') return;
    const R = this.h.R + 260;
    n.route.forEach(([c, a, b], i) => {
      const d = v3(S2_CENTERS[c] || S2_CENTERS.kagun!), st = now >= b ? '✔' : now >= a ? '👹' : String(i + 1);
      const tm = now < a ? ' · ' + Math.ceil((a - now) / 60000) + ' ' + t('k.s2_min') : now < b ? ' · ' + t('k.s2_here') : '';
      this.h.tag('s2-r' + i, d.mulScalar(R), `<div style="font:800 13px system-ui,sans-serif;color:${now >= a && now < b ? '#ff6a4a' : '#ffd9a0'};text-shadow:0 1px 3px #000,0 0 2px #000;text-align:center">${st} ${contName(c)}${tm}</div>`, 1e7);
    });
    const w = this.where(now);
    this.h.tag('s2-me', w.d.clone().mulScalar(R + 120), `<div style="font:900 22px system-ui;text-shadow:0 0 6px #f40,0 1px 3px #000">👹</div>`, 1e7);
  }

  // ---------- MESHY-NPC 20.12: Пронзатель в мире ----------
  private pzSpot(home: pc.Vec3): pc.Vec3 {
    const up = home.clone().normalize(), kag = v3(S2_CENTERS.kagun!);
    let side = new pc.Vec3().cross(up, kag);
    if (side.lengthSq() < 1e-6) side = new pc.Vec3().cross(up, Math.abs(up.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT);
    side.normalize();
    return up.add(side.mulScalar(PZ_OFF / this.h.R)).normalize();
  }
  private pzTick(): void {
    const n = this.net;
    if (!n || !n.my || !this.h.home || !this.h.inst) return;
    if (!this.pzDir) { const hm = this.h.home(); if (!hm) return; this.pzDir = this.pzSpot(hm); }
    const d = this.pzDir, hd = this.h.heroDir(), R = this.h.R;
    const near = hd.dot(d) > Math.cos(PZ_SEE / R);
    if (!near || this.h.busy() || this.h.mapMode()) { if (this.pzE) this.pzE.enabled = false; return; }
    if (Date.now() - this.pzAt > 60000 && !this.win) { this.pzAt = Date.now(); void this.h.post({ op: 'view' }).then((r) => { if (r && r.ok && !this.win) this.view = r; }); }
    if (!this.pzE) {
      if (!this.pzRes) { if (!this.pzLoading) { this.pzLoading = true; void this.h.loadGlb(PZ_URL).then((r) => { this.pzRes = r; }).catch(() => undefined).finally(() => { this.pzLoading = false; }); } return; }
      const e = this.h.inst(this.pzRes), root = new pc.Entity('s2-pz');
      e.setLocalScale(PZ_SC, PZ_SC, PZ_SC); e.setLocalPosition(0, PZ_LIFT, 0); e.setLocalEulerAngles(0, -90, 0);   // в модели болт смотрит в −X, низ на −0.646
      root.addChild(e); this.h.app.root.addChild(root);
      const up = d.clone(), kag = v3(S2_CENTERS.kagun!);
      const fwd = kag.clone().sub(up.clone().mulScalar(up.dot(kag)));
      root.setPosition(d.clone().mulScalar(R + this.h.ground(d) - 0.15));
      const m = new pc.Mat4().setLookAt(pc.Vec3.ZERO, fwd.lengthSq() > 1e-6 ? fwd.normalize().mulScalar(PZ_FWD_SIGN) : new pc.Vec3(1, 0, 0), up);
      root.setRotation(new pc.Quat().setFromMat4(m));
      this.pzE = root;
    }
    this.pzE.enabled = true;
    const z = this.view?.pz?.[n.my];
    if (z && hd.dot(d) > Math.cos(PZ_TAG / R)) {
      const st = z.done ? '✅' : Math.floor(z.got / Math.max(1, z.need) * 100) + '%';
      this.h.tag('s2-pz', d.clone().mulScalar(R + this.h.ground(d) + PZ_TOP + 2), `<div style="font:800 12px system-ui,sans-serif;color:#ffd98a;text-shadow:0 1px 3px #000">🗜️ ${t('k.s2_pz')} · ${st}</div>`, PZ_TAG);
    }
  }
  /** Откуда летит копьё: из Пронзателя, если он рядом. */
  private pzMuzzle(): pc.Vec3 | null {
    const e = this.pzE;
    if (!e || !e.enabled || !this.pzDir) return null;
    const p = e.getPosition();
    if (p.distance(this.h.heroPos()) > 320) return null;
    return p.clone().add(this.pzDir.clone().mulScalar(PZ_TOP * 0.8));
  }

  // ---------- Пронзатель: кнопка и окно ----------
  private btnShow(): void {
    if (this.btn || typeof document === 'undefined' || !this.net) return;
    const b = document.createElement('div');
    b.className = 's2-btn';
    b.style.cssText = 'position:fixed;left:8px;top:46%;z-index:10040;width:52px;height:52px;border-radius:12px;background:radial-gradient(#5a2a12,#1c0c06);border:2px solid #c9953b;box-shadow:0 2px 8px #000a;display:flex;align-items:center;justify-content:center;font-size:30px;cursor:pointer;user-select:none';
    b.textContent = '🗜️';
    b.title = t('k.s2_pz');
    b.onclick = (e) => { e.stopPropagation(); void this.open(); };
    document.body.appendChild(b);
    this.btn = b;
  }
  async open(): Promise<void> {
    if (this.win) { this.close(); return; }
    const w = document.createElement('div');
    w.className = 's2-win';
    w.style.cssText = 'position:fixed;inset:0;z-index:10061;background:#000a;display:flex;align-items:center;justify-content:center;font:14px system-ui,sans-serif;color:#f3e3c3';
    w.onclick = (e) => { if (e.target === w) this.close(); };
    w.innerHTML = `<div class="s2-card" style="width:min(560px,94vw);max-height:90vh;overflow:auto;background:linear-gradient(#2a160b,#140a05);border:2px solid #c9953b;border-radius:14px;padding:14px 16px;box-shadow:0 6px 30px #000"><div style="opacity:.7">…</div></div>`;
    document.body.appendChild(w);
    this.win = w;
    this.view = await this.h.post({ op: 'view' });
    this.winDraw();
  }
  close(): void { this.win?.remove(); this.win = null; }
  private async act(op: string, n = 0): Promise<void> {
    const r = await this.h.post({ op, n });
    if (!r) return;
    if (!r.ok) { this.h.say('⚠️ ' + errTxt(r.err), true); return; }
    this.view = r;
    if (r.did === 'give') this.h.say('🗜️ ' + t('k.s2_gave', { n: fmt(r.pz && this.net?.my ? (r.pz[this.net.my]?.my ?? 0) : 0) }));
    if (r.did === 'spear') this.h.say('🔱 ' + t('k.s2_spear_ok'));
    if (r.did === 'fire') { this.fireFx(!!r.hit); this.h.say(r.dead ? '💘 ' + t('k.s2_killed') : r.hit ? '💘 ' + t('k.s2_hit', { n: String(r.hp ?? 0) }) : '💨 ' + t('k.s2_miss_' + (r.why || 'closed')), true); }
    this.winDraw();
  }
  private winDraw(): void {
    const w = this.win, v = this.view, n = this.net;
    if (!w) return;
    const card = w.querySelector('.s2-card') as HTMLElement;
    if (!v || !v.ok || !v.pz) { card.innerHTML = `<div>${errTxt(v?.err)}</div>`; return; }
    const my = v.my || n?.my || null, z = my ? v.pz[my] : null;
    const bar = (a: number, b: number): string => `<div style="height:10px;background:#0006;border-radius:6px;overflow:hidden;margin:6px 0"><div style="height:100%;width:${Math.min(100, b > 0 ? a / b * 100 : 0).toFixed(1)}%;background:linear-gradient(90deg,#c9953b,#ffd98a)"></div></div>`;
    const btn = (op: string, n2: number, label: string, on = true): string => `<button data-op="${op}" data-n="${n2}" ${on ? '' : 'disabled'} style="margin:3px;padding:7px 10px;border-radius:9px;border:1px solid #c9953b;background:${on ? '#4a2a10' : '#2a2018'};color:${on ? '#ffe6b0' : '#776'};font:700 13px system-ui">${label}</button>`;
    const nowS = this.now();
    const st = !n ? '' : n.ph === 'flight' ? (n.ov ? t('k.s2_st_over', { c: contName(n.ov) }) : t('k.s2_st_fly')) : t('k.s2_st_idle');
    let html = `<div style="display:flex;align-items:center;gap:10px"><div style="font-size:38px">🗜️</div><div><div style="font:900 19px system-ui;color:#ffd98a">${t('k.s2_pz')}${my ? ' · ' + contName(my) : ''}</div><div style="opacity:.8">${t('k.s2_pz_what')}</div></div><div style="margin-left:auto;cursor:pointer;font-size:22px" data-op="x">✖</div></div>`;
    html += `<div style="margin:10px 0;padding:8px 10px;background:#0005;border-radius:10px">👹 ${st} · 💘 ${t('k.s2_heart', { a: String((n?.max ?? 5) - (n?.hp ?? 5)), b: String(n?.max ?? 5) })}`;
    if (n?.ph === 'flight' && n.ov === my) html += n.ch ? ` · <b style="color:#fff">${t('k.s2_open', { s: String(Math.ceil((n.ch || 0) / 1000)) })}</b>` : n.cn ? ` · ${t('k.s2_next', { s: String(Math.ceil((n.cn || 0) / 1000)) })}` : '';
    html += `</div>`;
    if (n?.ck && n.ck > 1) html += `<div style="color:#ff9a7a;margin:6px 0">⚠️ ${t('k.s2_curse', { k: String(n.ck).replace('.', ','), f: String(Math.round((n.cf ?? 1) * 100)) })}</div>`;
    if (v.safe) html += `<div style="color:#9fe0a0;margin:6px 0">🛡 ${t('k.s2_safe')}</div>`;
    if (n?.kr) html += `<div style="color:#9fe0a0;margin:6px 0">🛢 ${t('k.s2_kright')}</div>`;
    if (!my || !z) html += `<div style="margin:10px 0">${t('k.s2_no_land')}</div>`;
    else if (!z.done) {
      html += `<div style="margin-top:8px">${t('k.s2_build', { a: fmt(z.got), b: fmt(z.need) })} 🪙</div>${bar(z.got, z.need)}<div style="opacity:.75;font-size:12px">${t('k.s2_need_why', { n: String(Math.max(20, z.lords || 0)), p: fmt(v.perLord || 100000) })}</div>`;
      html += `<div style="margin:8px 0">${t('k.s2_my', { n: fmt(z.my) })} · ${t('k.s2_bal', { n: fmt(v.bal || 0) })} 🪙</div>`;
      const left = z.need - z.got;
      html += `<div>${[1000, 10000, 100000].map((x) => btn('give', Math.min(x, left), '+' + fmt(Math.min(x, left)) + ' 🪙', (v.bal || 0) >= Math.min(x, left))).join('')}</div>`;
      html += `<div style="opacity:.75;font-size:12px;margin-top:4px">🛡 ${t('k.s2_give_protects')}</div>`;
    } else {
      html += `<div style="margin-top:8px;color:#ffd98a">✅ ${t('k.s2_built')}</div>`;
      html += `<div style="margin:8px 0">🔱 ${t('k.s2_spears', { n: String(z.sp) })} · ${t('k.s2_bal', { n: fmt(v.bal || 0) })} 🪙</div>`;
      html += `<div>${btn('spear', 0, '🔱 ' + t('k.s2_buy_spear', { n: fmt(v.spear || 50000) }), (v.bal || 0) >= (v.spear || 50000))}${btn('fire', 0, '💘 ' + t('k.s2_fire'), z.sp > 0 && n?.ph === 'flight' && n.ov === my)}</div>`;
      html += `<div style="opacity:.75;font-size:12px;margin-top:4px">${t('k.s2_fire_how')}</div>`;
    }
    if (z && z.top.length) html += `<div style="margin-top:10px;font-weight:800">${t('k.s2_builders', { n: String(z.n) })}</div><div style="font-size:13px;opacity:.9">${z.top.map(([nm, g], i) => `${i + 1}. ${nm.replace(/[<>&]/g, '')} — ${fmt(g)} 🪙`).join('<br>')}</div>`;
    const others = CONT_ORDER.filter((c) => c !== my).map((c) => { const q = v.pz![c]; return q ? `${contName(c)}: ${q.done ? '✅' : Math.floor(q.got / Math.max(1, q.need) * 100) + '%'}` : ''; }).filter(Boolean).join(' · ');
    if (others) html += `<div style="margin-top:10px;opacity:.75;font-size:12px">${t('k.s2_others')}: ${others}</div>`;
    void nowS;
    card.innerHTML = html;
    card.querySelectorAll<HTMLElement>('[data-op]').forEach((el) => {
      el.onclick = (e) => { e.stopPropagation(); const op = el.dataset.op!; if (op === 'x') { this.close(); return; } void this.act(op, Number(el.dataset.n) || 0); };
    });
  }

  // ---------- Копьё: от лорда к демону ----------
  private fireFx(hit: boolean): void {
    const app = this.h.app, a = this.pzMuzzle() ?? this.h.heroPos().clone().add(this.h.heroDir().clone().mulScalar(6));   // MESHY-NPC 20.12: копьё из Пронзателя
    const b = this.root?.enabled ? this.chestP() : a.clone().add(this.h.heroDir().clone().mulScalar(220));
    if (!hit) b.add(new pc.Vec3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).mulScalar(60));
    if (!this.spearM) { const m = new pc.StandardMaterial(); m.diffuse = new pc.Color(0.25, 0.2, 0.15); m.emissive = new pc.Color(0.6, 0.45, 0.2); m.update(); this.spearM = m; }
    const e = new pc.Entity('s2-spear'); e.addComponent('render', { type: 'cylinder', castShadows: false });
    e.render!.meshInstances.forEach((mi) => { mi.material = this.spearM!; });
    e.setLocalScale(0.6, 9, 0.6);
    app.root.addChild(e);
    this.spears.push({ e, a, b, t: 0 });
    this.h.shake(0.25, 0.4);
  }
  private spearTick(dt: number): void {
    for (let i = this.spears.length - 1; i >= 0; i--) {
      const s = this.spears[i]!; s.t += dt / 1.1;
      const k = Math.min(1, s.t), p = new pc.Vec3().lerp(s.a, s.b, k);
      p.add(s.a.clone().normalize().mulScalar(Math.sin(k * Math.PI) * 30));
      s.e.setPosition(p);
      const dir = s.b.clone().sub(s.a).normalize();
      basis(s.e, dir, Math.abs(dir.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT);
      if (s.t >= 1.3) { s.e.destroy(); this.spears.splice(i, 1); }
    }
  }
  destroy(): void { this.pzE?.destroy(); this.pzE = null; this.root?.destroy(); this.root = null; this.heart?.destroy(); this.heart = null; this.halo?.destroy(); this.halo = null; this.btn?.remove(); this.btn = null; this.close(); for (const s of this.spears) s.e.destroy(); this.spears = []; }
}
