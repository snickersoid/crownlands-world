/** Олег 07.10: мини-иконки построек и судов — запечённые рендеры самих моделей (assets/thumbs/<ключ>.png, пайплайн /tmp/thumbs/bake.mjs).
 *  Картинки нет — остаётся эмодзи. Только для строк, которые уходят в innerHTML. */
const NL_MODEL: Record<string, string> = {
  townhall: 'townhall_1', mill: 'meshy_mill', hut: 'house_1', stonehouse: 'house_2', lumber: 'sawmill_1', steamsaw: 'sawmill_4',
  mine: 'mine_1', shipyard: 'shipyard_1', farm: 'garden_1', granary: 'granary_1', barn: 'barn_1',
  fort: 'fort_1', castle2: 'castle_2', citadel: 'castle_3',
};
const NL_LVL: Record<string, string[]> = {   // вид → модели по уровням (зеркало NL_MODEL_LVL в kingdom-world.ts)
  townhall: ['townhall_1', 'townhall_2', 'townhall_3', 'townhall_4', 'townhall_5', 'townhall_6'],
  hut: ['house_1', 'house_2', 'house_3', 'house_5', 'house_5b'],
  mill: ['meshy_mill', 'meshy_mill_2', 'meshy_mill_3', 'meshy_mill_4', 'meshy_mill_5', 'meshy_mill_6'],
  lumber: ['sawmill_1', 'sawmill_2', 'sawmill_3', 'sawmill_4', 'sawmill_5', 'sawmill_6'],
  mine: ['mine_1', 'mine_2', 'mine_3', 'mine_4', 'mine_5', 'mine_6'],
  shipyard: ['shipyard_1', 'shipyard_2', 'shipyard_3', 'shipyard_4', 'shipyard_5'],
};
export const thumbUrl = (key: string): string => `assets/thumbs/${key}.png`;
const img = (key: string, emoji: string): string =>
  `<img src="${thumbUrl(key)}" alt="${emoji}" draggable="false" onerror="this.outerHTML=this.alt" style="height:2em;width:2em;vertical-align:-0.6em;object-fit:contain;pointer-events:none">`;
/** Иконка постройки экономики: вид (+уровень) → рендер её модели; модели нет — эмодзи. */
export function buildIco(kind: string, emoji: string, lvl?: number): string {
  const key = (lvl && NL_LVL[kind]?.[lvl - 1]) || NL_MODEL[kind];
  return key ? img(key, emoji) : emoji;
}
/** Иконка судна: boat/longboat/cog/carrack/caravel → рендер модели. */
export const shipIco = (type: string, emoji: string): string => img('vessel_' + type, emoji);
/** Иконка юнита армии: вид → рендер модели (assets/thumbs/unit_<вид>.png); модели нет — эмодзи. */
const UNIT_MODEL = new Set(['knight']);
export const unitIco = (kind: string, emoji: string): string => UNIT_MODEL.has(kind) ? img('unit_' + kind, emoji) : emoji;
