/** Олег 12.10: набор подземелья Meshy HpoA2z «Stone Dungeon Asset Pack», разобранный на отдельные предметы
 *  (assets/models/dk/dk_<номер>.glb, иконки assets/thumbs/dk_<номер>.png, пайплайн /tmp/kit). Номер = номер куска исходной модели. */
const DK_CATS: Record<string, number[]> = {
  torch: [86, 58, 74, 82, 65],
  barrel: [83, 72], crate: [51], bucket: [62],
  lantern: [48, 56], chain: [39, 52, 59, 60, 33],
  bench: [0, 2, 3, 9, 30], shelf: [73], rack: [45],
  plank: [4, 5, 6, 29, 77], iron: [21, 27, 28, 35, 42, 43],
  wall: [25, 36, 26, 64], arch: [1, 22], door: [53, 75],
  pillar: [67, 88, 24, 57], rune: [79, 78, 87],
  step: [50], slab: [18, 19, 20, 31, 37, 44],
  stone: [7, 8, 10, 11, 34, 41, 49, 54, 66, 80, 85],
};
export const DK_ITEMS: { key: string; cat: string; n: number }[] =
  Object.entries(DK_CATS).flatMap(([cat, ids]) => ids.map((id, i) => ({ key: 'dk_' + id, cat, n: ids.length > 1 ? i + 1 : 0 })));
/** Олег 21.10: набор Meshy QNZgdB «Rustic Timber & Stone» (CC0), разобран на 73 предмета для «Хозяйства» в «Стройке»
 *  (assets/models/hz/hz_<кусок>.glb; иконки всех предметов «Хозяйства», и новых, и dk_, — assets/thumbs/hz/<ключ>.webp; пайплайн /tmp/kit2 на 46). */
const HZ_CATS: Record<string, string[]> = {
  fence: ['0', '1', '3', '4', '4b', '5', '6', '11', '14'], barricade: ['2', '7', '8', '9', '10', '12', '13', '36'],
  barrel: ['20'], crate: ['15'], chest: ['19'], jug: ['17', '31'], planter: ['18'], cage: ['16'],
  cart: ['21'], barrow: ['30'], well: ['24', '25'], lamp: ['22', '59'], brazier: ['32'], cauldron: ['37'],
  rack: ['23', '34'], hut: ['35'], pile: ['26', '27', '27b', '28', '47'], stump: ['29', '33'],
  sign: ['63', '64', '68'], post: ['56', '61', '66'], banner: ['57'], cross: ['54', '55'],
  cairn: ['49', '50', '51'], boulder: ['52', '53'], bush: ['41', '44', '48', '65'],
  flower: ['38', '39', '40', '42', '43', '45', '46', '58', '60', '62', '67', '69', '70'],
};
export const HZ_ITEMS: { key: string; cat: string; n: number }[] =
  Object.entries(HZ_CATS).flatMap(([cat, ids]) => ids.map((id, i) => ({ key: 'hz_' + id, cat, n: ids.length > 1 ? i + 1 : 0 })));
/** Слоты «Хозяйства»: новый набор, за ним прежний набор подземелья. Цена за предмет в Gold, разработчикам бесплатно (сервер, /kingdoms/decor). */
export const HZ_SLOTS = [...HZ_ITEMS, ...DK_ITEMS];
export const HZ_PRICE = 10;
export const hzThumb = (key: string): string => `assets/thumbs/hz/${key}.webp`;
export const isDk = (key: string): boolean => key.startsWith('dk_') || key.startsWith('hz_');
export const dkUrl = (key: string): string => (key.startsWith('hz_') ? `assets/models/hz/${key}.glb` : `assets/models/dk/${key}.glb`);
/** Название предмета: слово вида (k.dk-<вид>) + номер, если их несколько. */
export function dkLabel(key: string, tr: (k: string) => string): string {
  const hz = key.startsWith('hz_'), it = (hz ? HZ_ITEMS : DK_ITEMS).find((d) => d.key === key);
  return it ? tr((hz ? 'k.hz-' : 'k.dk-') + it.cat) + (it.n ? ' ' + it.n : '') : key;
}
export const DK_TORCH = dkUrl('dk_86');        // факел в землю (руины Кагуна)
export const DK_SCONCE = dkUrl('dk_65');       // факел на стенной скобе (пещера)
