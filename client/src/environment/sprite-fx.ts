// Покадровые эффекты боя (Олег 14.10: «эффекты — лажа, возьми с opengameart»). Листы кадров из паков OpenGameArt
// под CC0 (Weapon Slash - Effect, RPG VFX pack, Animated particle effects #2) собраны в assets/vfx/*.webp + vfx.json
// (/root/work/vfx/vfx_build.py на 136). Плоскость всегда к камере, кадры листаются по UV. Листы грузятся при первом бое.
import * as pc from 'playcanvas';
import { flags as gfxFlags } from './gfx-prefs';   // Claude 31.10 perf

interface FxDef { url: string; cols: number; rows: number; n: number; fps: number; blend: 'add' | 'normal'; size: number; aspect: number }
interface Live { e: pc.Entity; mat: pc.StandardMaterial; def: FxDef; t: number; rot: number; scale: number; pos: pc.Vec3; follow?: () => pc.Vec3; inUse: boolean }
export interface FxOpts { scale?: number; rot?: number; tint?: [number, number, number]; follow?: () => pc.Vec3; speed?: number }

const MAX = 28;

export class SpriteFx {
  private defs: Record<string, FxDef> | null = null;
  private tex = new Map<string, pc.Texture | 'loading'>();
  private pool: Live[] = [];
  private quad: pc.Mesh | null = null;
  private loading: Promise<void> | null = null;

  constructor(private app: pc.AppBase, private cam: () => pc.Entity | null) {}

  /** Загрузить список и листы заранее (на подходе к бою), чтобы первый удар уже был с эффектом. */
  warm(): void {
    if (this.loading) return;
    this.loading = fetch('assets/vfx/vfx.json').then((r) => r.json()).then((d: Record<string, FxDef>) => {
      this.defs = d;
      for (const k of Object.keys(d)) this.texOf(d[k]!);
    }).catch(() => { this.loading = null; });
  }

  private texOf(def: FxDef): pc.Texture | null {
    const t = this.tex.get(def.url);
    if (t && t !== 'loading') return t;
    if (!t) {
      this.tex.set(def.url, 'loading');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const tx = new pc.Texture(this.app.graphicsDevice, { width: img.width, height: img.height, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, flipY: true,   // верх листа — v=1 (кадры по строкам сверху вниз)
          minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE });
        tx.setSource(img);
        this.tex.set(def.url, tx);
      };
      img.onerror = () => this.tex.delete(def.url);
      img.src = def.url;
    }
    return null;
  }

  private slot(): Live | null {
    let s = this.pool.find((p) => !p.inUse);
    if (!s && this.pool.length < MAX) {
      if (!this.quad) {
        const m = new pc.Mesh(this.app.graphicsDevice);
        m.setPositions([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
        m.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1]);
        m.setIndices([0, 1, 2, 0, 2, 3]);
        m.update();
        m.incRefCount();
        this.quad = m;
      }
      const mat = new pc.StandardMaterial();
      mat.useLighting = false; mat.diffuse = new pc.Color(0, 0, 0);
      mat.emissive = new pc.Color(1, 1, 1);
      mat.opacityMapChannel = 'a';
      mat.depthWrite = false; mat.cull = pc.CULLFACE_NONE;
      const e = new pc.Entity('kw-sfx', this.app);
      e.addComponent('render', { meshInstances: [new pc.MeshInstance(this.quad, mat)], castShadows: false, receiveShadows: false });
      e.enabled = false;
      this.app.root.addChild(e);
      s = { e, mat, def: null as unknown as FxDef, t: 0, rot: 0, scale: 1, pos: new pc.Vec3(), inUse: false };
      this.pool.push(s);
    }
    if (!s) {   // всё занято — забираем самый старый
      s = this.pool.reduce((a, b) => (a.t / (a.def?.n ?? 1) > b.t / (b.def?.n ?? 1) ? a : b));
    }
    return s;
  }

  /** Проиграть эффект name в точке pos. */
  play(name: string, pos: pc.Vec3, o: FxOpts = {}): void {
    if (!gfxFlags.fx) return;   // Claude 31.10 perf: частицы выключены в «Графике»
    if (!this.defs) { this.warm(); return; }
    const def = this.defs[name];
    if (!def) return;
    const tx = this.texOf(def);
    if (!tx) return;   // лист ещё грузится — этот удар без эффекта
    const s = this.slot();
    if (!s) return;
    s.def = def; s.t = 0; s.inUse = true; s.rot = o.rot ?? Math.random() * 360; s.scale = def.size * (o.scale ?? 1);
    s.pos.copy(pos); s.follow = o.follow;
    const m = s.mat;
    m.emissiveMap = tx; m.opacityMap = tx;
    const tint = o.tint ?? [1, 1, 1];
    m.emissive.set(tint[0], tint[1], tint[2]);
    // «светящиеся» листы — сложение с учётом прозрачности (у прозрачных пикселей WebP цвет белый — без альфы был бы белый квадрат)
    m.blendType = def.blend === 'add' ? pc.BLEND_ADDITIVEALPHA : pc.BLEND_NORMAL;
    m.emissiveMapTiling = new pc.Vec2(1 / def.cols, 1 / def.rows);
    m.opacityMapTiling = m.emissiveMapTiling.clone();
    (s as unknown as { spd: number }).spd = o.speed ?? 1;
    this.frame(s, 0);
    m.update();
    s.e.enabled = true;
    this.place(s);
  }

  private frame(s: Live, f: number): void {
    const d = s.def, c = f % d.cols, r = Math.floor(f / d.cols);
    const off = new pc.Vec2(c / d.cols, 1 - (r + 1) / d.rows);
    s.mat.emissiveMapOffset = off; s.mat.opacityMapOffset = off.clone();
  }

  private place(s: Live): void {
    const cam = this.cam();
    const p = s.follow ? s.follow() : s.pos;
    s.e.setPosition(p);
    if (cam) {
      s.e.setRotation(cam.getRotation());   // плоскость лицом к камере
      s.e.rotateLocal(0, 0, s.rot);
    }
    const a = s.def.aspect || 1;
    s.e.setLocalScale(s.scale * a, s.scale, 1);
  }

  update(dt: number): void {
    for (const s of this.pool) {
      if (!s.inUse) continue;
      s.t += dt * s.def.fps * ((s as unknown as { spd: number }).spd || 1);
      const f = Math.floor(s.t);
      if (f >= s.def.n) { s.inUse = false; s.e.enabled = false; continue; }
      this.frame(s, f);
      s.mat.update();
      this.place(s);
    }
  }

  destroy(): void {
    for (const s of this.pool) { try { s.e.destroy(); s.mat.destroy(); } catch { /* */ } }
    this.pool = [];
    for (const t of this.tex.values()) if (t !== 'loading') t.destroy();
    this.tex.clear();
  }
}
