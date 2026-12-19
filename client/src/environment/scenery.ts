import * as pc from 'playcanvas';
import { SceneryStore, type SceneryKey } from '../assets/scenery-store';
import { makeNormalTexture } from '../assets/proc-textures';
import { TextureStore, type PbrSet } from '../assets/texture-store';
import type { Terrain } from './terrain';
import type { Occluders } from '../systems/occluders';

export interface Obstacle {
  pos: pc.Vec3;
  radius: number;
}

interface ScatterConfig {
  count: number;
  minRadius: number;
  maxRadius: number;
  excludeFromCenter: number;
}

interface InstanceCategory {
  keys: SceneryKey[];
  /** масштаб модели (универсальный множитель, glb рендерится в своих единицах) */
  scale: [number, number];
  /** радиус коллизии; 0 = декор */
  obstacleRadius: number;
  /** дополнительный yOffset (некоторые модели имеют origin не у земли) */
  yOffset?: number;
  /** регистрировать как occluder (крупные объекты, что могут закрыть героя) */
  occlude?: boolean;
  /** радиус для occlusion-проверки (по умолчанию по obstacleRadius) */
  occludeRadius?: number;
  /** множитель цвета на инстанс (разнообразие оттенков листвы) */
  tintFn?: () => pc.Color;
  /** наложить фактуру: 'rock' (полный камень) или 'bark' (нормаль коры поверх KayKit-цвета) */
  detail?: 'rock' | 'bark';
  /** плотность тайлинга фактуры */
  detailTiling?: number;
}

/** Небольшой разброс оттенка листвы: тёмно/светло-зелёный, изредка осенний. */
function treeTint(): pc.Color {
  if (Math.random() < 0.14) return new pc.Color(1.08, 0.86, 0.5); // осенний
  const v = 0.82 + Math.random() * 0.26;
  return new pc.Color(v * 0.92, v, v * 0.82);
}

const COLORS = {
  crystalBlue: new pc.Color(0.35, 0.7, 0.95),
  crystalPurple: new pc.Color(0.65, 0.4, 0.92),
  crystalGreen: new pc.Color(0.4, 0.9, 0.6),
  rockDark: new pc.Color(0.42, 0.44, 0.5),
  bushDark: new pc.Color(0.22, 0.5, 0.26),
  trunkDark: new pc.Color(0.28, 0.17, 0.08),
};

/**
 * Расставляет декорации из Kenney Nature Kit (CC0). Деревья/камни/пни блокируют движение,
 * кусты/грибы/цветы — нет. Кристаллы и сухие деревья по прежнему процедурные (пока нет
 * хороших glb-аналогов в комплекте).
 */
export class Scenery {
  readonly obstacles: Obstacle[] = [];
  readonly torchPoints: pc.Vec3[] = [];
  private app: pc.Application;
  private store: SceneryStore;
  private terrain: Terrain;
  private occluders: Occluders;
  private materials = new Map<string, pc.StandardMaterial>();
  private stoneNormal: pc.Texture | null;
  private rockPbr: PbrSet | null;
  private barkPbr: PbrSet | null;
  private densityMul = 1;

  constructor(app: pc.Application, store: SceneryStore, terrain: Terrain, occluders: Occluders, rockPbr: PbrSet | null = null, barkPbr: PbrSet | null = null, low = false) {
    this.densityMul = low ? 0.4 : 1;
    this.app = app;
    this.store = store;
    this.terrain = terrain;
    this.occluders = occluders;
    this.rockPbr = rockPbr;
    this.barkPbr = barkPbr;
    // Фоллбэк каменной фактуры, если PBR-набор не подгрузился.
    this.stoneNormal = makeNormalTexture(app, { cells: 6, octaves: 4, strength: 3 });

    // Здания-ориентиры (замок, башни, стены) — крупные, fade при перекрытии героя.
    this.scatterBuildings();
    // Скальные выступы — кластеры крупных валунов (настоящий камень).
    this.scatterOutcrops();
    // Кольцо скал по краю карты — огораживает всю зону битвы (в т.ч. арену дракона).
    this.scatterPerimeterWall();
    // Поляны цветов + папоротники — «живые» пятна.
    this.scatterMeadows();

    // Основной лес — KayKit Forest Nature (деревья ~4-5 ед высотой в своих единицах).
    this.scatterCategory({
      cfg: { count: 110, minRadius: 9, maxRadius: 92, excludeFromCenter: 6 },
      category: {
        keys: ['nat_tree1', 'nat_tree2', 'nat_tree3', 'nat_tree5', 'nat_tree6', 'nat_tree7'],
        scale: [1.0, 1.7],
        obstacleRadius: 1.1,
        occlude: true,
        occludeRadius: 1.6,
        tintFn: treeTint,
        detail: 'bark',
        detailTiling: 5,
      },
    });

    // Сухие деревья — тоже KayKit (заменили процедурные примитивы).
    this.scatterCategory({
      cfg: { count: 30, minRadius: 10, maxRadius: 92, excludeFromCenter: 6 },
      category: {
        keys: ['nat_bare1', 'nat_bare2'],
        scale: [1.0, 1.5],
        obstacleRadius: 0.7,
        occlude: true,
        occludeRadius: 1.2,
        detail: 'bark',
        detailTiling: 5,
      },
    });

    // Крупные камни — препятствия.
    this.scatterCategory({
      cfg: { count: 48, minRadius: 6, maxRadius: 90, excludeFromCenter: 4 },
      category: {
        keys: ['nat_rock1', 'nat_rock3'],
        scale: [1.8, 3.0],
        obstacleRadius: 1.0,
        occlude: true,
        occludeRadius: 1.4,
        detail: 'rock',
        detailTiling: 8,
      },
    });

    // Мелкие камешки — декор, не блокируют.
    this.scatterCategory({
      cfg: { count: 66, minRadius: 5, maxRadius: 90, excludeFromCenter: 3 },
      category: {
        keys: ['nat_rock5', 'nat_rock6'],
        scale: [1.6, 3.0],
        obstacleRadius: 0,
        detail: 'rock',
        detailTiling: 6,
      },
    });

    // Кусты — KayKit.
    this.scatterCategory({
      cfg: { count: 130, minRadius: 5, maxRadius: 90, excludeFromCenter: 3 },
      category: {
        keys: ['nat_bush1', 'nat_bush2', 'nat_bush3', 'nat_bush4'],
        scale: [2.0, 3.6],
        obstacleRadius: 0,
        detail: 'bark',
        detailTiling: 5,
      },
    });

    // Трава — KayKit, густо у центра для «живого» ковра.
    this.scatterCategory({
      cfg: { count: 180, minRadius: 4, maxRadius: 90, excludeFromCenter: 2 },
      category: {
        keys: ['nat_grass1', 'nat_grass2'],
        scale: [1.5, 2.6],
        obstacleRadius: 0,
      },
    });

    // Kenney-акценты (стилистически совместимы): пни, брёвна, грибы, цветы.
    this.scatterCategory({
      cfg: { count: 26, minRadius: 8, maxRadius: 88, excludeFromCenter: 5 },
      category: {
        keys: ['stump_old', 'stump_oldTall', 'stump_round', 'stump_squareDetailed'],
        scale: [1.5, 2.5],
        obstacleRadius: 0.7,
      },
    });

    this.scatterCategory({
      cfg: { count: 22, minRadius: 6, maxRadius: 88, excludeFromCenter: 5 },
      category: {
        keys: ['log_large', 'log_stack', 'log_stackLarge'],
        scale: [1.5, 2.4],
        obstacleRadius: 0.7,
      },
    });

    this.scatterCategory({
      cfg: { count: 70, minRadius: 5, maxRadius: 88, excludeFromCenter: 3 },
      category: {
        keys: ['mushroom_red', 'mushroom_redGroup', 'mushroom_tan', 'mushroom_tanGroup'],
        scale: [1.6, 2.6],
        obstacleRadius: 0,
      },
    });

    this.scatterCategory({
      cfg: { count: 150, minRadius: 4, maxRadius: 88, excludeFromCenter: 2 },
      category: {
        keys: ['flower_purpleA', 'flower_redA', 'flower_yellowA', 'flower_purpleB', 'flower_redB'],
        scale: [1.6, 2.8],
        obstacleRadius: 0,
      },
    });

    this.scatterCrystals({ count: 3, minRadius: 10, maxRadius: 32, excludeFromCenter: 7 });
  }

  /**
   * Каменная фактура на объект. keepColor=true (здания) сохраняет KayKit-цвет и
   * добавляет только рельеф+AO; keepColor=false (валуны) кладёт полноценный
   * PBR-камень (цвет+нормаль+AO). Фоллбэк — процедурная нормаль.
   */
  /** Плотные поляны цветов + пучки папоротника (nat_bush) — оживляют пейзаж. */
  private scatterMeadows(): void {
    const flowers: SceneryKey[] = ['flower_purpleA', 'flower_redA', 'flower_yellowA', 'flower_purpleB', 'flower_redB'];
    const ferns: SceneryKey[] = ['nat_bush1', 'nat_bush2', 'nat_bush3', 'nat_bush4'];
    for (let c = 0, __cc = Math.max(1, Math.round(5 * this.densityMul)); c < __cc; c++) {
      const base = this.randomScatterPoint({ count: 1, minRadius: 6, maxRadius: 40, excludeFromCenter: 5 });
      if (!base) continue;
      for (let i = 0; i < 16; i++) {
        const key = flowers[Math.floor(Math.random() * flowers.length)]!;
        const e = this.store.instantiate(key);
        if (!e) continue;
        this.mattify(e);
        const x = base.x + (Math.random() - 0.5) * 7;
        const z = base.z + (Math.random() - 0.5) * 7;
        const s = 1.6 + Math.random() * 1.3;
        e.setLocalScale(s, s, s);
        e.setPosition(x, this.terrain.heightAt(x, z), z);
        e.setEulerAngles(0, Math.random() * 360, 0);
        this.app.root.addChild(e);
      }
      for (let i = 0; i < 5; i++) {
        const key = ferns[Math.floor(Math.random() * ferns.length)]!;
        const e = this.store.instantiate(key);
        if (!e) continue;
        this.mattify(e);
        this.applyDetail(e, this.barkPbr, 3, true);
        const x = base.x + (Math.random() - 0.5) * 6;
        const z = base.z + (Math.random() - 0.5) * 6;
        const s = 1.8 + Math.random() * 1.4;
        e.setLocalScale(s, s, s);
        e.setPosition(x, this.terrain.heightAt(x, z), z);
        e.setEulerAngles(0, Math.random() * 360, 0);
        this.app.root.addChild(e);
      }
    }
  }

  /** Кластеры крупных валунов — «скалы». Полноценный PBR-камень, препятствия. */
  private scatterOutcrops(): void {
    for (let c = 0, __cc = Math.max(1, Math.round(5 * this.densityMul)); c < __cc; c++) {
      const base = this.randomScatterPoint({ count: 1, minRadius: 14, maxRadius: 42, excludeFromCenter: 12 });
      if (!base) continue;
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const key: SceneryKey = Math.random() < 0.5 ? 'nat_rock1' : 'nat_rock3';
        const entity = this.store.instantiate(key);
        if (!entity) continue;
        const x = base.x + (Math.random() - 0.5) * 3.2;
        const z = base.z + (Math.random() - 0.5) * 3.2;
        const s = 3 + Math.random() * 2.5;
        const y = this.terrain.heightAt(x, z);
        entity.setLocalScale(s, s, s);
        entity.setPosition(x, y, z);
        entity.setEulerAngles((Math.random() - 0.5) * 18, Math.random() * 360, (Math.random() - 0.5) * 18);
        this.applyDetail(entity, this.rockPbr, 9, false);
        this.app.root.addChild(entity);
        this.occluders.register(entity, new pc.Vec3(x, y, z), s * 0.5);
        this.obstacles.push({ pos: new pc.Vec3(x, 0, z), radius: s * 0.32 });
      }
    }
  }

  /**
   * Сплошное кольцо скал по краю карты (терраин ~±110, игровая зона до ~92). Огораживает
   * всю зону битвы «скалами» — непроходимая каменная стена по периметру (в т.ч. арена
   * дракона). Круги коллизий соседних скал перекрываются → сквозь стену не проскочить.
   */
  private scatterPerimeterWall(): void {
    const R = 104;                 // радиус кольца (внутри террайна ±110)
    const count = 84;              // шаг ~7.8 ед по окружности
    const obstacleR = 5.5;         // 2·R > шаг → круги коллизий перекрываются (нет щелей)
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      // Лёгкий радиальный джиттер (детерминированный по индексу) — рваный силуэт скал.
      const jitter = ((i % 3) - 1) * 2.2;
      const r = R + jitter;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const key: SceneryKey = (i % 2 === 0) ? 'nat_rock1' : 'nat_rock3';
      const entity = this.store.instantiate(key);
      if (!entity) { this.obstacles.push({ pos: new pc.Vec3(x, 0, z), radius: obstacleR }); continue; }
      const s = 13 + (i % 4) * 1.8; // крупные скалы (визуально закрывают стыки)
      const y = this.terrain.heightAt(x, z);
      entity.setLocalScale(s, s, s);
      entity.setPosition(x, y, z);
      entity.setEulerAngles((i % 5 - 2) * 6, ang * (180 / Math.PI) + (i % 7) * 30, (i % 3 - 1) * 6);
      this.applyDetail(entity, this.rockPbr, 9, false);
      this.app.root.addChild(entity);
      this.occluders.register(entity, new pc.Vec3(x, y, z), s * 0.5);
      // Коллизия по фиксированному радиусу (перекрытие гарантирует сплошную стену).
      this.obstacles.push({ pos: new pc.Vec3(x, 0, z), radius: obstacleR });
    }
  }

  /**
   * Наложить фактуру. set=rockPbr keepColor=false → полноценный камень (валуны);
   * keepColor=true → только рельеф+AO поверх родного цвета (здания = камень,
   * деревья/кусты = кора, без замены палитры). Фоллбэк — процедурная нормаль.
   */
  /** Матовость: гасим блеск/металличность базовых KayKit-материалов (не пластик). */
  private mattify(entity: pc.Entity): void {
    entity.findComponents('render').forEach((c) => {
      const r = c as pc.RenderComponent;
      if (!r.meshInstances) return;
      for (const mi of r.meshInstances) {
        const m = mi.material as pc.StandardMaterial | null;
        if (!m) continue;
        m.gloss = 0.05;
        m.metalness = 0;
        m.useMetalness = false;
        m.specular = new pc.Color(0.04, 0.04, 0.04);
        m.update();
      }
    });
  }

  private applyDetail(entity: pc.Entity, set: PbrSet | null, tiling: number, keepColor: boolean): void {
    entity.findComponents('render').forEach((c) => {
      const r = c as pc.RenderComponent;
      if (!r.meshInstances) return;
      for (const mi of r.meshInstances) {
        const m = mi.material as pc.StandardMaterial | null;
        if (!m) continue;
        if (set && set.normal) {
          // Матовые поверхности: листва/кора почти без блеска, камень чуть-чуть.
          // Для листвы (keepColor) AO не льём — паттерн коры на листьях смотрится плохо.
          TextureStore.apply(m, set, tiling, { keepColor, gloss: keepColor ? 0.03 : 0.08, bumpiness: keepColor ? 0.28 : 0.42, ao: !keepColor });
        } else if (this.stoneNormal) {
          m.normalMap = this.stoneNormal;
          m.normalMapTiling = new pc.Vec2(tiling, tiling);
          m.bumpiness = 1.0;
          m.gloss = 0.08;
          m.metalness = 0;
          m.useMetalness = false;
          m.update();
        }
      }
    });
  }

  private getMaterial(key: string, color: pc.Color): pc.StandardMaterial {
    let m = this.materials.get(key);
    if (m) return m;
    m = new pc.StandardMaterial();
    m.diffuse = color;
    m.update();
    this.materials.set(key, m);
    return m;
  }

  private applyMaterial(entity: pc.Entity, mat: pc.StandardMaterial): void {
    const render = entity.render;
    if (render?.meshInstances) {
      for (const mi of render.meshInstances) mi.material = mat;
    }
  }

  private randomScatterPoint(cfg: ScatterConfig): pc.Vec3 | null {
    for (let tries = 0; tries < 12; tries++) {
      const angle = Math.random() * Math.PI * 2;
      const r = cfg.minRadius + Math.random() * (cfg.maxRadius - cfg.minRadius);
      if (r < cfg.excludeFromCenter) continue;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const tooClose = this.obstacles.some((o) => {
        const dx = o.pos.x - x;
        const dz = o.pos.z - z;
        return dx * dx + dz * dz < (o.radius + 1.2) * (o.radius + 1.2);
      });
      if (!tooClose) return new pc.Vec3(x, 0, z);
    }
    return null;
  }

  private scatterCategory(args: { cfg: ScatterConfig; category: InstanceCategory }): void {
    const { cfg, category } = args;
    for (let i = 0, __cnt = Math.max(1, Math.round(cfg.count * this.densityMul)); i < __cnt; i++) {
      const pos = this.randomScatterPoint(cfg);
      if (!pos) continue;

      const key = category.keys[Math.floor(Math.random() * category.keys.length)]!;
      const entity = this.store.instantiate(key);
      if (!entity) continue;
      this.mattify(entity);

      const s = category.scale[0] + Math.random() * (category.scale[1] - category.scale[0]);
      const y = this.terrain.heightAt(pos.x, pos.z) + (category.yOffset ?? 0);
      entity.setLocalScale(s, s, s);
      entity.setPosition(pos.x, y, pos.z);
      entity.setEulerAngles(0, Math.random() * 360, 0);
      if (category.detail === 'rock') this.applyDetail(entity, this.rockPbr, category.detailTiling ?? 5, false);
      else if (category.detail === 'bark') this.applyDetail(entity, this.barkPbr, category.detailTiling ?? 4, true);
      this.app.root.addChild(entity);

      if (category.occlude) {
        this.occluders.register(entity, new pc.Vec3(pos.x, y, pos.z), category.occludeRadius ?? category.obstacleRadius, category.tintFn?.());
      }
      if (category.obstacleRadius > 0) {
        this.obstacles.push({ pos: new pc.Vec3(pos.x, 0, pos.z), radius: category.obstacleRadius });
      }
    }
  }

  /**
   * Расставляет здания-ориентиры из KayKit Medieval Builder. Крупные (масштаб ~4),
   * блокируют движение и участвуют в occlusion-fade. Замок — один, ближе к краю.
   */
  private scatterBuildings(): void {
    const plan: { key: SceneryKey; scale: number; obstacle: number; count: number; torchY?: number }[] = [
      { key: 'bld_castle', scale: 4.2, obstacle: 4.2, count: 2, torchY: 8.5 },
      { key: 'bld_tower', scale: 3.6, obstacle: 2.7, count: 8, torchY: 6.2 },
      { key: 'bld_barracks', scale: 3.4, obstacle: 3.0, count: 3 },
      { key: 'bld_house', scale: 3.4, obstacle: 2.7, count: 6 },
      { key: 'bld_mill', scale: 3.6, obstacle: 2.6, count: 3 },
      { key: 'bld_market', scale: 3.2, obstacle: 2.5, count: 3 },
      { key: 'bld_well', scale: 3.0, obstacle: 1.6, count: 4 },
      { key: 'bld_wall', scale: 3.4, obstacle: 2.6, count: 12 },
    ];
    const cfg: ScatterConfig = { count: 1, minRadius: 14, maxRadius: 92, excludeFromCenter: 12 };
    for (const b of plan) {
      for (let n = 0, __bc = Math.max(0, Math.round(b.count * this.densityMul)); n < __bc; n++) {
        const pos = this.randomScatterPoint(cfg);
        if (!pos) continue;
        const entity = this.store.instantiate(b.key);
        if (!entity) continue;
        const y = this.terrain.heightAt(pos.x, pos.z);
        entity.setLocalScale(b.scale, b.scale, b.scale);
        entity.setPosition(pos.x, y, pos.z);
        entity.setEulerAngles(0, Math.random() * 360, 0);
        this.applyDetail(entity, this.rockPbr, 12, true);
        this.app.root.addChild(entity);
        this.occluders.register(entity, new pc.Vec3(pos.x, y, pos.z), b.obstacle + 0.6);
        this.obstacles.push({ pos: new pc.Vec3(pos.x, 0, pos.z), radius: b.obstacle });
        if (b.torchY) this.torchPoints.push(new pc.Vec3(pos.x, y + b.torchY, pos.z));
      }
    }
  }

  private scatterCrystals(cfg: ScatterConfig): void {
    for (let i = 0, __cnt = Math.max(1, Math.round(cfg.count * this.densityMul)); i < __cnt; i++) {
      const pos = this.randomScatterPoint(cfg);
      if (!pos) continue;

      const container = new pc.Entity(`crystal-cluster-${i}`);
      container.setPosition(pos.x, this.terrain.heightAt(pos.x, pos.z), pos.z);
      container.setEulerAngles(0, Math.random() * 360, 0);
      this.app.root.addChild(container);

      const palettes = [COLORS.crystalBlue, COLORS.crystalPurple, COLORS.crystalGreen];
      const color = palettes[Math.floor(Math.random() * palettes.length)]!;
      const colorKey =
        color === COLORS.crystalBlue ? 'crystalBlue'
        : color === COLORS.crystalPurple ? 'crystalPurple' : 'crystalGreen';
      const baseMat = this.getMaterial(colorKey + '-emis', color);
      baseMat.emissive = new pc.Color(color.r * 0.55, color.g * 0.55, color.b * 0.55);
      baseMat.metalness = 0.35;
      baseMat.gloss = 0.85;
      baseMat.useMetalness = true;
      baseMat.update();

      const baseStone = new pc.Entity('crystal-base');
      baseStone.addComponent('render', { type: 'box', castShadows: false });
      baseStone.setLocalScale(1.1, 0.35, 1.0);
      baseStone.setLocalPosition(0, 0.17, 0);
      baseStone.setLocalEulerAngles((Math.random() - 0.5) * 20, Math.random() * 360, (Math.random() - 0.5) * 20);
      this.applyMaterial(baseStone, this.getMaterial('rockDark', COLORS.rockDark));
      container.addChild(baseStone);

      const shardCount = 4 + Math.floor(Math.random() * 3);
      for (let s = 0; s < shardCount; s++) {
        const shard = new pc.Entity(`shard-${s}`);
        shard.addComponent('render', { type: 'cone', castShadows: false });
        const h = 0.55 + Math.random() * 0.55;
        const w = 0.16 + Math.random() * 0.1;
        shard.setLocalScale(w, h, w);
        const ang = (s / shardCount) * Math.PI * 2 + Math.random() * 0.3;
        const ringR = 0.18 + Math.random() * 0.22;
        shard.setLocalPosition(
          Math.cos(ang) * ringR,
          0.3 + h / 2,
          Math.sin(ang) * ringR,
        );
        shard.setLocalEulerAngles(
          (Math.random() - 0.5) * 22,
          Math.random() * 360,
          (Math.random() - 0.5) * 22,
        );
        this.applyMaterial(shard, baseMat);
        container.addChild(shard);
      }

      const central = new pc.Entity('shard-central');
      central.addComponent('render', { type: 'cone', castShadows: false });
      central.setLocalScale(0.22, 0.95 + Math.random() * 0.25, 0.22);
      central.setLocalPosition(0, 0.3 + 0.5, 0);
      central.setLocalEulerAngles((Math.random() - 0.5) * 8, Math.random() * 360, (Math.random() - 0.5) * 8);
      this.applyMaterial(central, baseMat);
      container.addChild(central);

      const light = new pc.Entity('crystal-light');
      light.addComponent('light', {
        type: 'point',
        color,
        intensity: 0.6,
        range: 3.5,
        castShadows: false,
      });
      light.setLocalPosition(0, 0.8, 0);
      container.addChild(light);

      this.obstacles.push({ pos: new pc.Vec3(pos.x, 0, pos.z), radius: 0.65 });
    }
  }
}
