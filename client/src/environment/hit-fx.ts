// Отдача удара (Олег 13.10: «бьёшь как по воздуху»): вспышка в точке попадания и брызги — кровь у зверей,
// костяная крошка у скелетов, нефть у Нафтов. Дёшево: один пул из простых фигур, три общих материала, без света.
import * as pc from 'playcanvas';
import { flags as gfxFlags } from './gfx-prefs';   // Claude 31.10 perf
import { Q_LEVEL } from './quality';

export type HitKind = 'flesh' | 'bone' | 'oil' | 'glow';   // glow — Люмин (синий всплеск, Олег 14.10)
const N = [18, 24, 30, 36][Q_LEVEL] ?? 24;
const LIFE = 0.5;

interface Bit { e: pc.Entity; v: pc.Vec3; up: pc.Vec3; t: number; life: number; s: number }

export class HitFx {
  private bits: Bit[] = [];
  private mats: Record<HitKind, pc.StandardMaterial>;
  private flash: pc.Entity;
  private flashT = 0;
  private flashS = 1;
  private next = 0;

  constructor(app: pc.AppBase) {
    const mk = (r: number, g: number, b: number, k: number): pc.StandardMaterial => {
      const m = new pc.StandardMaterial();
      m.useLighting = false; m.useFog = false; m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(r, g, b); m.emissiveIntensity = k;
      m.update();
      return m;
    };
    this.mats = { flesh: mk(0.85, 0.04, 0.03, 1.8), bone: mk(0.92, 0.88, 0.74, 1.1), oil: mk(0.05, 0.04, 0.07, 1), glow: mk(0.45, 0.75, 1, 1.6) };
    for (let i = 0; i < N; i++) {
      const e = new pc.Entity('kw-hit-bit', app);
      e.addComponent('render', { type: i % 3 ? 'sphere' : 'box', material: this.mats.flesh, castShadows: false, receiveShadows: false });
      e.enabled = false;
      app.root.addChild(e);
      this.bits.push({ e, v: new pc.Vec3(), up: new pc.Vec3(0, 1, 0), t: 0, life: 0, s: 0.1 });
    }
    const fm = mk(1, 0.93, 0.8, 2.4);
    fm.blendType = pc.BLEND_ADDITIVE; fm.depthWrite = false; fm.opacity = 0.9; fm.update();
    this.flash = new pc.Entity('kw-hit-flash', app);
    this.flash.addComponent('render', { type: 'sphere', material: fm, castShadows: false, receiveShadows: false });
    this.flash.enabled = false;
    app.root.addChild(this.flash);
  }

  /** at — точка попадания; up — «вверх» в этой точке; from — откуда пришёл удар (брызги летят прочь); power 1 — обычный, до 2.2 — добивающий. */
  burst(at: pc.Vec3, up: pc.Vec3, from: pc.Vec3, kind: HitKind, power: number): void {
    if (!gfxFlags.fx) return;   // Claude 31.10 perf: частицы выключены в «Графике»
    const away = at.clone().sub(from);
    away.sub(up.clone().mulScalar(away.dot(up)));
    if (away.lengthSq() < 1e-6) away.set(1, 0, 0); else away.normalize();
    const side = new pc.Vec3().cross(up, away).normalize();
    const n = Math.min(N, Math.round((kind === 'bone' ? 10 : 9) * power));
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.next]!; this.next = (this.next + 1) % N;
      const sp = (3 + Math.random() * 4.5) * (0.8 + 0.25 * power);
      b.v.copy(away).mulScalar(sp * (0.35 + Math.random() * 0.8))
        .add(side.clone().mulScalar((Math.random() * 2 - 1) * sp * 0.6))
        .add(up.clone().mulScalar(sp * (0.35 + Math.random() * 0.75)));
      b.up.copy(up); b.t = 0; b.life = LIFE * (0.6 + Math.random() * 0.6);
      b.s = (kind === 'bone' ? 0.17 : 0.15) * (0.6 + Math.random() * 1.0) * (0.9 + 0.15 * power);
      for (const mi of b.e.render!.meshInstances) mi.material = this.mats[kind];
      b.e.setPosition(at);
      b.e.setLocalScale(b.s, b.s, b.s);
      b.e.setLocalEulerAngles(Math.random() * 360, Math.random() * 360, 0);
      b.e.enabled = true;
    }
    this.flash.setPosition(at);
    this.flashT = 0.12; this.flashS = 1.0 + 0.5 * power;
    this.flash.enabled = true;
  }

  /** dt — настоящее время кадра (брызги летят и во время стоп-кадра). */
  update(dt: number): void {
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.flash.enabled = false;
      else { const k = 1 - this.flashT / 0.12, s = this.flashS * (0.5 + 1.1 * k); this.flash.setLocalScale(s, s, s); }
    }
    for (const b of this.bits) {
      if (!b.e.enabled) continue;
      b.t += dt;
      if (b.t >= b.life) { b.e.enabled = false; continue; }
      b.v.sub(b.up.clone().mulScalar(16 * dt));
      b.e.setPosition(b.e.getPosition().clone().add(b.v.clone().mulScalar(dt)));
      const k = 1 - b.t / b.life, s = b.s * (0.35 + 0.65 * k);
      b.e.setLocalScale(s, s * (1 + 1.2 * (1 - k)), s);
    }
  }

  destroy(): void {
    for (const b of this.bits) { try { b.e.destroy(); } catch { /* */ } }
    try { this.flash.destroy(); } catch { /* */ }
    this.bits = [];
  }
}
