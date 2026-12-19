import * as pc from 'playcanvas';

/**
 * KayKit Medieval Hexagon Pack (FREE 1.0) — набор моделей для раздела «Модели»
 * в Открытом Мире на СТЕЙДЖЕ. Заменяет старую библиотеку декораций.
 * Все модели в едином стиле, одна атлас-текстура (hexagons_medieval.png).
 * Формат: .gltf + .bin + общий png, лежат в public/assets/hexagon/<cat>/.
 * Источник: https://kaylousberg.itch.io/kaykit-medieval-hexagon (Free for commercial use).
 */
export type HexCat = 'tiles' | 'buildings' | 'nature' | 'props' | 'structures';

export interface HexItem { key: string; cat: HexCat; file: string; label: string; }

// Ключ = 'hx_' + имя файла (уникален во всём паке). Порядок = порядок в палитре.
export const HEX_ITEMS: HexItem[] = [
  // 🗺️ Тайлы (гексы 2 м — ложатся на сетку мира 2 м без масштаба)
  { key: 'hx_hex_grass', cat: 'tiles', file: 'hex_grass', label: 'Луг' },
  { key: 'hx_hex_grass_bottom', cat: 'tiles', file: 'hex_grass_bottom', label: 'Луг (низ)' },
  { key: 'hx_hex_grass_sloped_low', cat: 'tiles', file: 'hex_grass_sloped_low', label: 'Склон низкий' },
  { key: 'hx_hex_grass_sloped_high', cat: 'tiles', file: 'hex_grass_sloped_high', label: 'Склон высокий' },
  { key: 'hx_hex_water', cat: 'tiles', file: 'hex_water', label: 'Вода' },
  { key: 'hx_hex_road_A', cat: 'tiles', file: 'hex_road_A', label: 'Дорога A' },
  { key: 'hx_hex_road_B', cat: 'tiles', file: 'hex_road_B', label: 'Дорога B' },
  { key: 'hx_hex_road_C', cat: 'tiles', file: 'hex_road_C', label: 'Дорога C' },
  { key: 'hx_hex_road_D', cat: 'tiles', file: 'hex_road_D', label: 'Дорога D' },
  { key: 'hx_hex_road_E', cat: 'tiles', file: 'hex_road_E', label: 'Дорога E' },
  { key: 'hx_hex_road_I', cat: 'tiles', file: 'hex_road_I', label: 'Дорога I' },
  { key: 'hx_hex_road_M', cat: 'tiles', file: 'hex_road_M', label: 'Развилка' },
  { key: 'hx_hex_river_A', cat: 'tiles', file: 'hex_river_A', label: 'Река A' },
  { key: 'hx_hex_river_B', cat: 'tiles', file: 'hex_river_B', label: 'Река B' },
  { key: 'hx_hex_river_C', cat: 'tiles', file: 'hex_river_C', label: 'Река C' },
  { key: 'hx_hex_river_crossing_A', cat: 'tiles', file: 'hex_river_crossing_A', label: 'Мост через реку' },
  { key: 'hx_hex_coast_A', cat: 'tiles', file: 'hex_coast_A', label: 'Берег A' },
  { key: 'hx_hex_coast_B', cat: 'tiles', file: 'hex_coast_B', label: 'Берег B' },
  { key: 'hx_hex_coast_C', cat: 'tiles', file: 'hex_coast_C', label: 'Берег C' },
  // 🏰 Здания (синяя крыша — классический вид пака)
  { key: 'hx_building_castle_blue', cat: 'buildings', file: 'building_castle_blue', label: 'Замок' },
  { key: 'hx_building_church_blue', cat: 'buildings', file: 'building_church_blue', label: 'Церковь' },
  { key: 'hx_building_barracks_blue', cat: 'buildings', file: 'building_barracks_blue', label: 'Казарма' },
  { key: 'hx_building_archeryrange_blue', cat: 'buildings', file: 'building_archeryrange_blue', label: 'Тир' },
  { key: 'hx_building_blacksmith_blue', cat: 'buildings', file: 'building_blacksmith_blue', label: 'Кузница' },
  { key: 'hx_building_market_blue', cat: 'buildings', file: 'building_market_blue', label: 'Рынок' },
  { key: 'hx_building_tavern_blue', cat: 'buildings', file: 'building_tavern_blue', label: 'Таверна' },
  { key: 'hx_building_home_A_blue', cat: 'buildings', file: 'building_home_A_blue', label: 'Дом A' },
  { key: 'hx_building_home_B_blue', cat: 'buildings', file: 'building_home_B_blue', label: 'Дом B' },
  { key: 'hx_building_lumbermill_blue', cat: 'buildings', file: 'building_lumbermill_blue', label: 'Лесопилка' },
  { key: 'hx_building_mine_blue', cat: 'buildings', file: 'building_mine_blue', label: 'Шахта' },
  { key: 'hx_building_watermill_blue', cat: 'buildings', file: 'building_watermill_blue', label: 'Водяная мельница' },
  { key: 'hx_building_windmill_blue', cat: 'buildings', file: 'building_windmill_blue', label: 'Ветряная мельница' },
  { key: 'hx_building_well_blue', cat: 'buildings', file: 'building_well_blue', label: 'Колодец' },
  { key: 'hx_building_tower_A_blue', cat: 'buildings', file: 'building_tower_A_blue', label: 'Башня A' },
  { key: 'hx_building_tower_B_blue', cat: 'buildings', file: 'building_tower_B_blue', label: 'Башня B' },
  { key: 'hx_building_tower_base_blue', cat: 'buildings', file: 'building_tower_base_blue', label: 'Основание башни' },
  { key: 'hx_building_tower_catapult_blue', cat: 'buildings', file: 'building_tower_catapult_blue', label: 'Башня-катапульта' },
  // 🧱 Стены / мосты / заборы (нейтральные)
  { key: 'hx_wall_straight', cat: 'structures', file: 'wall_straight', label: 'Стена' },
  { key: 'hx_wall_straight_gate', cat: 'structures', file: 'wall_straight_gate', label: 'Стена с воротами' },
  { key: 'hx_wall_corner_A_inside', cat: 'structures', file: 'wall_corner_A_inside', label: 'Угол стены (внутр.)' },
  { key: 'hx_wall_corner_A_outside', cat: 'structures', file: 'wall_corner_A_outside', label: 'Угол стены (внеш.)' },
  { key: 'hx_fence_stone_straight', cat: 'structures', file: 'fence_stone_straight', label: 'Каменный забор' },
  { key: 'hx_fence_stone_straight_gate', cat: 'structures', file: 'fence_stone_straight_gate', label: 'Кам. забор с калиткой' },
  { key: 'hx_fence_wood_straight', cat: 'structures', file: 'fence_wood_straight', label: 'Деревянный забор' },
  { key: 'hx_fence_wood_straight_gate', cat: 'structures', file: 'fence_wood_straight_gate', label: 'Дер. забор с калиткой' },
  { key: 'hx_building_bridge_A', cat: 'structures', file: 'building_bridge_A', label: 'Мост A' },
  { key: 'hx_building_bridge_B', cat: 'structures', file: 'building_bridge_B', label: 'Мост B' },
  { key: 'hx_building_grain', cat: 'structures', file: 'building_grain', label: 'Поле' },
  { key: 'hx_building_stage_A', cat: 'structures', file: 'building_stage_A', label: 'Помост' },
  // 🌳 Природа
  { key: 'hx_tree_single_A', cat: 'nature', file: 'tree_single_A', label: 'Дерево A' },
  { key: 'hx_tree_single_B', cat: 'nature', file: 'tree_single_B', label: 'Дерево B' },
  { key: 'hx_trees_A_large', cat: 'nature', file: 'trees_A_large', label: 'Роща (бол.)' },
  { key: 'hx_trees_A_medium', cat: 'nature', file: 'trees_A_medium', label: 'Роща (сред.)' },
  { key: 'hx_trees_A_small', cat: 'nature', file: 'trees_A_small', label: 'Роща (мал.)' },
  { key: 'hx_trees_B_large', cat: 'nature', file: 'trees_B_large', label: 'Хвойный лес' },
  { key: 'hx_hill_single_A', cat: 'nature', file: 'hill_single_A', label: 'Холм A' },
  { key: 'hx_hill_single_B', cat: 'nature', file: 'hill_single_B', label: 'Холм B' },
  { key: 'hx_hill_single_C', cat: 'nature', file: 'hill_single_C', label: 'Холм C' },
  { key: 'hx_hills_A_trees', cat: 'nature', file: 'hills_A_trees', label: 'Холмы с лесом' },
  { key: 'hx_mountain_A_grass_trees', cat: 'nature', file: 'mountain_A_grass_trees', label: 'Гора с лесом' },
  { key: 'hx_mountain_B_grass', cat: 'nature', file: 'mountain_B_grass', label: 'Гора' },
  { key: 'hx_rock_single_A', cat: 'nature', file: 'rock_single_A', label: 'Камень A' },
  { key: 'hx_rock_single_B', cat: 'nature', file: 'rock_single_B', label: 'Камень B' },
  { key: 'hx_rock_single_C', cat: 'nature', file: 'rock_single_C', label: 'Камень C' },
  { key: 'hx_waterlily_A', cat: 'nature', file: 'waterlily_A', label: 'Кувшинка' },
  { key: 'hx_waterplant_A', cat: 'nature', file: 'waterplant_A', label: 'Камыш' },
  { key: 'hx_cloud_big', cat: 'nature', file: 'cloud_big', label: 'Облако' },
  // 📦 Предметы
  { key: 'hx_barrel', cat: 'props', file: 'barrel', label: 'Бочка' },
  { key: 'hx_bucket_arrows', cat: 'props', file: 'bucket_arrows', label: 'Стрелы' },
  { key: 'hx_bucket_water', cat: 'props', file: 'bucket_water', label: 'Ведро воды' },
  { key: 'hx_crate_A_big', cat: 'props', file: 'crate_A_big', label: 'Ящик бол.' },
  { key: 'hx_crate_A_small', cat: 'props', file: 'crate_A_small', label: 'Ящик мал.' },
  { key: 'hx_crate_open', cat: 'props', file: 'crate_open', label: 'Открытый ящик' },
  { key: 'hx_flag_blue', cat: 'props', file: 'flag_blue', label: 'Флаг синий' },
  { key: 'hx_flag_red', cat: 'props', file: 'flag_red', label: 'Флаг красный' },
  { key: 'hx_ladder', cat: 'props', file: 'ladder', label: 'Лестница' },
  { key: 'hx_pallet', cat: 'props', file: 'pallet', label: 'Поддон' },
  { key: 'hx_resource_lumber', cat: 'props', file: 'resource_lumber', label: 'Брёвна' },
  { key: 'hx_resource_stone', cat: 'props', file: 'resource_stone', label: 'Камень (ресурс)' },
  { key: 'hx_sack', cat: 'props', file: 'sack', label: 'Мешок' },
  { key: 'hx_target', cat: 'props', file: 'target', label: 'Мишень' },
  { key: 'hx_tent', cat: 'props', file: 'tent', label: 'Шатёр' },
  { key: 'hx_weaponrack', cat: 'props', file: 'weaponrack', label: 'Стойка оружия' },
  { key: 'hx_wheelbarrow', cat: 'props', file: 'wheelbarrow', label: 'Тачка' },
];

const BY_KEY = new Map<string, HexItem>(HEX_ITEMS.map((it) => [it.key, it]));
export const HEX_KEYS: string[] = HEX_ITEMS.map((it) => it.key);

export function hexItem(key: string): HexItem | undefined { return BY_KEY.get(key); }
export function hexUrl(key: string): string | null {
  const it = BY_KEY.get(key);
  return it ? `assets/hexagon/${it.cat}/${it.file}.gltf` : null;
}
/** Масштаб по умолчанию: тайлы 1:1 (гекс 2 м = клетка сетки), остальное чуть крупнее. */
export function hexScale(key: string): number {
  const it = BY_KEY.get(key);
  if (!it) return 1;
  if (it.cat === 'tiles') return 1;
  if (it.cat === 'buildings') return 2;
  if (it.cat === 'structures') return 2;
  if (it.cat === 'nature') return 2;
  return 2; // props
}

interface ContainerResource {
  instantiateRenderEntity?: () => pc.Entity;
  scene?: pc.Entity;
}

export class HexStore {
  private app: pc.Application;
  private assets = new Map<string, pc.Asset>();
  private loaded = false;

  constructor(app: pc.Application) { this.app = app; }

  /** Дрон 07.10 «iPhone 13 mini опять перезагружается»: у каждой из ~90 моделей пака своя копия текстуры
   *  1024² — разом это сотни МБ на разбор. В ленивом режиме (шар стейджа, где пак почти не нужен) load()
   *  ничего не качает, а модель подтягивается при первом обращении (instantiate вернёт null, пока едет). */
  lazy = false;

  private loadItem(it: HexItem): Promise<void> {
    const url = `assets/hexagon/${it.cat}/${it.file}.gltf`;
    const asset = new pc.Asset(it.key, 'container', { url });
    this.assets.set(it.key, asset);
    this.app.assets.add(asset);
    return new Promise<void>((resolve) => {
      asset.once('load', () => resolve());
      asset.once('error', (err: unknown) => { console.warn(`[HexStore] failed ${it.key}:`, err); resolve(); });
      this.app.assets.load(asset);
    });
  }

  async load(): Promise<void> {
    if (this.loaded || this.lazy) return;
    await Promise.all(HEX_ITEMS.map((it) => this.loadItem(it)));
    this.loaded = true;
  }

  has(key: string): boolean {
    const a = this.assets.get(key);
    return !!a && !!a.resource;
  }

  /** Свежий entity из gltf. null если ассет не загружен. Тени как у декораций. */
  instantiate(key: string): pc.Entity | null {
    const asset = this.assets.get(key);
    if (!asset && this.lazy) { const it = BY_KEY.get(key); if (it) void this.loadItem(it); }
    if (!asset || !asset.resource) return null;
    const res = asset.resource as ContainerResource;
    let entity: pc.Entity | null = null;
    if (typeof res.instantiateRenderEntity === 'function') entity = res.instantiateRenderEntity();
    else if (res.scene) entity = res.scene.clone();
    if (!entity) return null;
    const visit = (e: pc.Entity): void => {
      const render = e.render;
      if (render) { render.castShadows = true; render.receiveShadows = false; }
      for (const c of e.children) if (c instanceof pc.Entity) visit(c);
    };
    visit(entity);
    return entity;
  }
}
