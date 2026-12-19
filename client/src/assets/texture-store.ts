import * as pc from 'playcanvas';

export interface PbrSet {
  color: pc.Texture | null;
  normal: pc.Texture | null;
  ao: pc.Texture | null;
}

const MAPS = ['color', 'normal', 'ao'] as const;

/**
 * Загружает CC0 PBR-наборы (ambientCG) из assets/textures/<name>/{color,normal,ao}.jpg.
 * Тайлящиеся (REPEAT) с анизотропией. Отсутствующие карты — просто null (не валимся).
 */
export class TextureStore {
  private app: pc.Application;
  private sets = new Map<string, PbrSet>();

  constructor(app: pc.Application) {
    this.app = app;
  }

  async load(names: string[]): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const name of names) {
      const set: PbrSet = { color: null, normal: null, ao: null };
      this.sets.set(name, set);
      for (const map of MAPS) {
        const asset = new pc.Asset(`tex_${name}_${map}`, 'texture', { url: `assets/textures/${name}/${map}.jpg` });
        this.app.assets.add(asset);
        promises.push(new Promise<void>((resolve) => {
          asset.once('load', () => {
            const tex = asset.resource as pc.Texture;
            tex.addressU = pc.ADDRESS_REPEAT;
            tex.addressV = pc.ADDRESS_REPEAT;
            tex.anisotropy = 8;
            set[map] = tex;
            resolve();
          });
          asset.once('error', () => resolve());
          this.app.assets.load(asset);
        }));
      }
    }
    await Promise.all(promises);
  }

  get(name: string): PbrSet | null {
    return this.sets.get(name) ?? null;
  }

  /**
   * Наложить PBR-набор на материал. keepColor=true оставляет собственный цвет
   * модели (только рельеф+AO) — для KayKit-зданий, чтобы не потерять дизайн.
   */
  static apply(m: pc.StandardMaterial, set: PbrSet, tiling: number, opts: { keepColor?: boolean; gloss?: number; bumpiness?: number; ao?: boolean } = {}): void {
    const t = new pc.Vec2(tiling, tiling);
    if (!opts.keepColor && set.color) {
      m.diffuseMap = set.color;
      m.diffuseMapTiling = t;
    }
    if (set.normal) {
      m.normalMap = set.normal;
      m.normalMapTiling = t;
      m.bumpiness = opts.bumpiness ?? 1.0;
    }
    if (set.ao && opts.ao !== false) {
      m.aoMap = set.ao;
      m.aoMapTiling = t;
    }
    m.gloss = opts.gloss ?? 0.05; // матовое по умолчанию (не пластик)
    m.metalness = 0;
    m.useMetalness = false;
    m.specular = new pc.Color(0.04, 0.04, 0.04);
    m.update();
  }
}
