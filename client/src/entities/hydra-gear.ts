import * as pc from 'playcanvas';
import type { ModelStore, ModelKey } from '../assets/models';
import { vgTokModel } from '../vgear';   // VGEAR 11.11: в списке надетого могут быть 'vg:<тип>:<полоса>' — вещи Странника (своя перекрашенная модель)

/**
 * hydra4 30.10: нагрудник, плащ и сапоги HydraNFT на лорде. Вещи — жёсткие меши на костях, посадка задана в пространстве меша облика
 * (поза привязки, лицо +Z): часть ведёт себя как вершины этого меша с весом 1 на своей кости (L = IBP кости × трансформ части),
 * поэтому не зависит от позы в момент надевания. Числа — /root/work/hydra/hyfit2.py.
 * Нагрудник: кираса (cu) на кости груди, наплечники (pl, pr) на костях плеч. Сапог: стопа (ft) на кости стопы, голенище (sh) на кости голени,
 * у каждой ноги своя посадка; файл — правый сапог, левый — зеркало по X (движок сам меняет обход треугольников).
 * Запись: [x, y, z, ширина, высота, глубина, поворот Y, наклон X, наклон Z]. cl = null — у облика свой плащ, вшитый в тело: наш не показываем.
 */
type F = number[];
const FIT: Record<string, { cu: F; pl: F; pr: F; cl: F | null; fl: F; sl: F; fr: F; sr: F }> = {
  'king-anim': { cu: [0.01, 1.516, -0.027, 0.559, 0.425, 0.583, 0], pl: [0.311, 1.532, -0.027, 0.228, 0.304, 0.338, 0], pr: [-0.301, 1.542, -0.025, 0.251, 0.303, 0.337, 0], cl: null, fl: [0.295, 0.0, -0.08, 0.668, 0.513, 0.741, 51.3], sl: [0.276, 0.113, -0.126, 0.668, 0.513, 0.723, 51.3, 23.1, 9.7], fr: [-0.279, 0.0, -0.078, 0.72, 0.513, 0.767, -53.7], sr: [-0.275, 0.113, -0.094, 0.72, 0.513, 0.795, -53.7, 14.7, -8.8] },
  'warrior-anim': { cu: [-0.003, 1.452, -0.003, 0.392, 0.397, 0.425, 0], pl: [0.234, 1.376, -0.035, 0.256, 0.263, 0.292, 0], pr: [-0.232, 1.377, -0.029, 0.239, 0.205, 0.228, 0], cl: [-0.003, 1.502, -0.091, 0.517, 1.172, 0.26, 0], fl: [0.225, 0.0, -0.044, 0.741, 0.443, 0.508, 11.0], sl: [0.214, 0.097, -0.095, 0.741, 0.443, 0.651, 11.0, 9.7, 8.0], fr: [-0.225, 0.0, -0.045, 0.763, 0.443, 0.512, -10.4], sr: [-0.214, 0.097, -0.095, 0.763, 0.443, 0.64, -10.4, 10.0, -8.0] },
  'crown-guard-anim': { cu: [0.002, 1.439, 0.208, 0.464, 0.449, 0.416, 0], pl: [0.241, 1.35, 0.171, 0.175, 0.251, 0.279, 0], pr: [-0.232, 1.342, 0.183, 0.165, 0.251, 0.279, 0], cl: null, fl: [0.146, 0.0, 0.142, 0.611, 0.458, 0.299, 23.5], sl: [0.137, 0.101, 0.14, 0.611, 0.458, 0.863, 23.5, 5.3, 1.1], fr: [-0.137, 0.0, 0.145, 0.637, 0.462, 0.345, -16.3], sr: [-0.123, 0.102, 0.134, 0.637, 0.462, 0.863, -16.3, 4.8, -0.8] },
  'commander-anim': { cu: [0.0, 1.425, 0.151, 0.5, 0.468, 0.412, 0], pl: [0.309, 1.292, 0.144, 0.203, 0.355, 0.395, 0], pr: [-0.309, 1.292, 0.137, 0.203, 0.355, 0.395, 0], cl: null, fl: [0.177, 0.0, 0.115, 0.598, 0.371, 0.521, 19.8], sl: [0.155, 0.082, 0.072, 0.598, 0.371, 0.406, 19.8, 20.1, 2.0], fr: [-0.177, 0.0, 0.238, 0.603, 0.371, 0.262, -43.6], sr: [-0.138, 0.082, 0.163, 0.603, 0.371, 0.374, -43.6, -1.6, -2.0] },
  'regent-anim': { cu: [0.002, 1.392, 0.03, 0.433, 0.435, 0.426, 0], pl: [0.225, 1.305, 0.008, 0.162, 0.238, 0.264, 0], pr: [-0.215, 1.313, 0.008, 0.149, 0.238, 0.264, 0], cl: null, fl: [0.154, 0.0, 0.018, 0.858, 0.452, 0.407, 21.0], sl: [0.174, 0.099, 0.016, 0.858, 0.452, 0.863, 21.0, 8.6, -1.7], fr: [-0.145, 0.0, 0.057, 0.867, 0.452, 0.357, -27.2], sr: [-0.15, 0.099, 0.063, 0.867, 0.452, 0.863, -27.2, 2.5, -1.4] },
  'forest-warden-anim': { cu: [0.002, 1.382, 0.045, 0.437, 0.429, 0.438, 0], pl: [0.204, 1.364, 0.068, 0.134, 0.229, 0.254, 0], pr: [-0.201, 1.466, 0.024, 0.134, 0.269, 0.299, 0], cl: null, fl: [0.161, 0.004, 0.009, 0.737, 0.438, 0.35, 5.1], sl: [0.165, 0.1, -0.016, 0.737, 0.438, 0.863, 5.1, 21.6, 4.9], fr: [-0.154, 0.004, 0.009, 0.759, 0.444, 0.352, -7.9], sr: [-0.154, 0.102, -0.004, 0.759, 0.444, 0.863, -7.9, 21.2, -2.5] },
  'rider-anim': { cu: [0.002, 1.415, 0.079, 0.417, 0.444, 0.344, 0], pl: [0.221, 1.332, 0.073, 0.172, 0.229, 0.254, 0], pr: [-0.204, 1.328, 0.08, 0.14, 0.229, 0.254, 0], cl: null, fl: [0.209, 0.0, 0.059, 0.867, 0.444, 0.337, 10.6], sl: [0.211, 0.098, 0.036, 0.867, 0.444, 0.863, 10.6, 1.9, 4.2], fr: [-0.198, 0.0, 0.059, 0.867, 0.442, 0.343, -14.9], sr: [-0.197, 0.097, 0.035, 0.867, 0.442, 0.863, -14.9, 1.9, -6.5] },
  'spirit-anim': { cu: [0.006, 0.583, -0.115, 0.432, 0.418, 0.477, 0], pl: [0.252, 0.541, -0.123, 0.203, 0.244, 0.271, 0], pr: [-0.23, 0.538, -0.119, 0.18, 0.244, 0.271, 0], cl: null, fl: [0.154, -1.0, -0.11, 0.867, 0.57, 0.519, 22.0], sl: [0.158, -0.875, -0.122, 0.867, 0.57, 0.863, 22.0, 21.2, 0.4], fr: [-0.16, -1.0, -0.139, 0.867, 0.57, 0.579, -10.5], sr: [-0.151, -0.875, -0.152, 0.867, 0.57, 0.863, -10.5, 24.2, -0.6] },
  'witch-anim': { cu: [0.002, 1.382, 0.016, 0.354, 0.378, 0.45, 0], pl: [0.19, 1.391, -0.019, 0.168, 0.225, 0.25, 0], pr: [-0.178, 1.333, 0.02, 0.15, 0.294, 0.327, 0], cl: [0.002, 1.432, -0.1, 0.489, 1.117, 0.26, 0], fl: [0.194, 0.0, 0.04, 0.867, 0.492, 0.283, 10.8], sl: [0.2, 0.108, 0.052, 0.867, 0.492, 0.863, 10.8, 4.8, 6.3], fr: [-0.187, 0.0, 0.042, 0.867, 0.499, 0.286, -13.4], sr: [-0.185, 0.11, 0.055, 0.867, 0.499, 0.863, -13.4, 4.4, -5.7] },
  'beregina-anim': { cu: [0.002, 1.372, 0.008, 0.373, 0.423, 0.431, 0], pl: [0.179, 1.319, -0.011, 0.134, 0.198, 0.22, 0], pr: [-0.175, 1.424, -0.05, 0.134, 0.211, 0.235, 0], cl: null, fl: [0.186, 0.0, -0.027, 0.824, 0.438, 0.482, 8.4], sl: [0.161, 0.096, -0.074, 0.824, 0.438, 0.572, 8.4, 14.5, 4.6], fr: [-0.184, 0.0, 0.037, 0.815, 0.434, 0.333, -21.8], sr: [-0.169, 0.096, -0.024, 0.815, 0.434, 0.554, -21.8, 4.3, -6.1] },
  'body-m-anim': { cu: [0.004, 0.636, -0.016, 0.5, 0.479, 0.464, 0], pl: [0.263, 0.54, -0.066, 0.2, 0.261, 0.29, 0], pr: [-0.272, 0.559, -0.063, 0.236, 0.261, 0.29, 0], cl: [0.004, 0.686, -0.103, 0.658, 1.315, 0.26, 0], fl: [0.189, -1.0, -0.07, 0.546, 0.559, 0.553, 22.1], sl: [0.192, -0.877, -0.094, 0.546, 0.559, 0.493, 22.1, 5.8, 3.5], fr: [-0.181, -1.0, -0.07, 0.568, 0.556, 0.567, -22.0], sr: [-0.19, -0.878, -0.093, 0.568, 0.556, 0.504, -22.0, 5.8, -3.4] },
  'body-f-anim': { cu: [0.002, 1.351, -0.028, 0.33, 0.409, 0.456, 0], pl: [0.149, 1.299, -0.035, 0.134, 0.163, 0.181, 0], pr: [-0.145, 1.29, -0.026, 0.134, 0.179, 0.199, 0], cl: [0.002, 1.401, -0.115, 0.411, 1.093, 0.26, 0], fl: [0.165, 0.0, -0.004, 0.451, 0.424, 0.332, 3.8], sl: [0.163, 0.093, -0.074, 0.451, 0.424, 0.428, 3.8, 5.5, 5.2], fr: [-0.158, 0.0, -0.004, 0.455, 0.424, 0.364, -5.6], sr: [-0.157, 0.093, -0.075, 0.455, 0.424, 0.439, -5.6, 5.5, -5.9] }
};
const TAG = 'kw-hy-';
const MODEL: Record<string, ModelKey> = { breastplate: 'hydra-breastplate', cloak: 'hydra-cloak', boots: 'hydra-boots', crown: 'helm-valor' };

// LTEQ-SLOT 19.11 (Дрон: «все вещи должны одеваться в слоты, почему их не видно на персонаже»): кожаный сет на лорде — 'lt:<вещь>:<сорт 1…4>'.
// Куртка — кираса с наплечниками, сапоги — сапоги, шапка — шлем (kingdom-world setHeroHelm): те же модели и посадка, перекрашены в цвет кожи
// (текстура × цвет, без блеска металла; стенд /root/work/lthwear на 136). Перчатки — своя простая форма на кости кисти (lthGloves).
export const LT_COLOR: Record<number, string> = { 1: '#e8c48a', 2: '#d08a4a', 3: '#9a4430', 4: '#8fb0d0' };   // овчина, козлина, коровья, оленья
const LT_PIECE: Record<string, string> = { breastplate: 'coat', boots: 'boot', crown: 'cap' };
export const ltKnt = (list: string[]): boolean => list.some((x) => /^lt:cap:\d:knt$/.test(x));   // KNIGHTHELM 19.11: «Рыцарский шлем» — своя модель helm-knight
// STEEL4 19.11 (Дрон: 4 своих GLB из Meshy): стальные латы — 'lt:<вещь>:1:stl', свои модели без перекраса. Кираса и наплечники — на посадке нагрудника
// HydraNFT (FIT.cu/pl/pr, кираса длиннее — с набедренниками), сапоги — на посадке сапог (стопа ft + голенище sh), перчатки — на кости кисти (steelGlove).
// Числа — стенд /root/work/steel4 на 136 (steel.mjs — модели, hero.html — посадка).
export const ltStl = (list: string[], piece: string): boolean => ltStlT(list, piece) > 0;
// METAL4-ARM 19.11 (Дрон: «эти шмотки будут крафтиться из 4 видов металла»): латы и рыцарский шлем в 4 сортах — 'lt:<вещь>:<1…4>:stl|knt';
// I железо — модель как есть, II сталь, III серебро, IV золото — перекрас металла (цвет × множитель, металличность и блеск); стенд снимков /root/work/metal4 на 136.
export const ltStlT = (list: string[], piece: string): number => { const v = list.find((x) => new RegExp(`^lt:${piece}:[1-4]:(stl|chn|lth|rlt)$`).test(x));   // CHAIN5 19.11: + кольчуга   // LTHR5 20.11: + кожа   // RLT 20.11: + крепленая кожа
  return v ? Number(v.split(':')[2]) || 1 : 0; };
const MT_TINT: Record<number, { c: [number, number, number]; k: number; m: number; g: number }> = {
  2: { c: [0.66, 0.73, 0.84], k: 1.15, m: 0.6, g: 0.82 }, 3: { c: [0.97, 0.97, 1.0], k: 2.1, m: 0.4, g: 0.92 }, 4: { c: [1.0, 0.76, 0.30], k: 1.9, m: 0.5, g: 0.85 },
};
/** METAL4-ARM: перекрасить латы в металл сорта g (2 сталь, 3 серебро, 4 золото; 1 — без изменений). Материалы клонируются. */
export function metalTint(ent: pc.Entity, g: number): void {
  if (g > 10) { lthrTint(ent, g - 10); return; }   // LTHR5 20.11: 11…14 — кожаный набор, кожа сорта
  const t = MT_TINT[g]; if (!t) return;
  ent.findComponents('render').forEach((rc) => {
    for (const mi of (rc as pc.RenderComponent).meshInstances ?? []) {
      const src = mi.material as pc.StandardMaterial | null;
      if (!src || typeof src.clone !== 'function') continue;
      const q = src.clone() as pc.StandardMaterial;
      q.diffuse = new pc.Color(t.c[0] * t.k, t.c[1] * t.k, t.c[2] * t.k); q.metalness = t.m; q.gloss = t.g;
      q.update(); mi.material = q;
    }
  });
}
const STEEL = { cu: [1, 1.7, 1, 0.12], pl: [1.1, 0.2, -35], gl: 0.7 };   // кираса: ширина, высота, глубина, подъём (доли FIT.cu); наплечник: размер, подъём, наклон Z; перчатка: размер от длины ладони
const STL_KEY: Record<string, ModelKey> = { coat: 'steel-cuirass', shl: 'steel-pauldron', boot: 'steel-boots', glv: 'steel-gauntlet' };
// CHAIN5 19.11 (Дрон прислал 5 GLB кольчуги из Meshy): кольчужный набор — 'lt:<вещь>:<1…4>:chn', посадка как у лат, свои модели и числа (стенд /root/work/chain5 на 136:
// chain.mjs — модели, hero.html — посадка). Кольчуга до колен, без рукавов: руки и бёдра — кольчужные трубы из голенища сапога (LIMB_CHN); шлем с бармицей — helm-chain.
const CHN_KEY: Record<string, ModelKey> = { coat: 'chain-hauberk', shl: 'chain-pauldron', boot: 'chain-boots', glv: 'chain-gloves' };
const CHAIN = { cu: [1.3, 2.6, 1.1, 0.1], pl: [0.95, 0.0, -5], gl: 0.7 };   // CHAIN20 20.11 (Дрон: «плечи кольчуги ровнее, чтобы лучше прилегали»): наплечник ниже, без задранного наклона
export const ltChn = (list: string[], piece: string): boolean => list.some((x) => new RegExp(`^lt:${piece}:[1-4]:chn$`).test(x));
// LTHR5 20.11 (Дрон прислал 5 GLB потрёпанной кожи из Meshy): кожаный набор Кожевни — 'lt:<вещь>:<1…4>:lth', посадка как у кольчуги, свои модели;
// цвет — кожа сорта поверх текстуры модели (lthrTint), под ним кожаный поддоспешник. Стенд /root/work/leather5 на 136 (leather.mjs — модели, hr/ — снимки).
const LTR_KEY: Record<string, ModelKey> = { coat: 'lthr-coat', shl: 'lthr-pauldron', boot: 'lthr-boots', glv: 'lthr-gloves' };
const LTHR = { cu: [1.1, 1.6, 1.2, 0.1], pl: [1.25, 0.05, -10], gl: 0.7 };
// RLT 20.11 (Дрон: второй набор — крепленая кожа, свои 5 GLB): 'lt:<вещь>:<1…4>:rlt' — всё как у кожи (ltLth: цвет сорта, поддоспешник, без щитков), свои модели и посадка.
// Стенд /root/work/leather-rlt на 136.
const RLT_KEY: Record<string, ModelKey> = { coat: 'rlth-coat', shl: 'rlth-pauldron', boot: 'rlth-boots', glv: 'rlth-gloves' };
const RLTH = { cu: [1.1, 1.6, 1.2, 0.1], pl: [1.25, 0.05, -10], gl: 0.85 };
export const ltRlt = (list: string[], piece: string): boolean => list.some((x) => new RegExp(`^lt:${piece}:[1-4]:rlt$`).test(x));
export const ltLth = (list: string[], piece: string): boolean => list.some((x) => new RegExp(`^lt:${piece}:[1-4]:(lth|rlt)$`).test(x));   // RLT: + крепленая
const armKey = (list: string[], piece: string): ModelKey => (ltRlt(list, piece) ? RLT_KEY : ltLth(list, piece) ? LTR_KEY : ltChn(list, piece) ? CHN_KEY : STL_KEY)[piece]!;
const armFit = (list: string[], piece: string): typeof STEEL => (ltRlt(list, piece) ? RLTH : ltLth(list, piece) ? LTHR : ltChn(list, piece) ? CHAIN : STEEL);
const armTint = (list: string[], piece: string): number => ltStlT(list, piece) + (ltLth(list, piece) ? 10 : 0);   // LTHR5: кожа — 11…14 (metalTint)
/** Шлем своей моделью: рыцарский или кольчужный; null — обычный шлем (кожаная шапка — helm-valor в цвете кожи). */
export const ltHelmKey = (list: string[]): ModelKey | null => (ltKnt(list) ? 'helm-knight' : list.some((x) => /^lt:cap:\d:chn$/.test(x)) ? 'helm-chain' : list.some((x) => /^lt:cap:\d:lth$/.test(x)) ? 'helm-lthr' : list.some((x) => /^lt:cap:\d:rlt$/.test(x)) ? 'helm-rlt' : null);   // RLT 20.11: + крепленый шлем   // LTHR5 20.11: + кожаный шлем
export const ltTok = (list: string[], piece: string): number => { const v = list.find((x) => x.startsWith('lt:' + piece + ':')); return v ? Math.max(1, Math.min(4, Number(v.split(':')[2]) || 1)) : 0; };
// LTMAT 19.11 (Дрон: «зачем кожаные доспехи выглядят как из металла»): у моделей лат в картах материала чеканка и блеск металла.
// Кожаному сету карты металла (узор, рельеф, блеск) снимаем, вместо узора — зерно кожи с холста, отблеск слабый, без металлика.
let ltGrain: pc.Texture | null = null;
function leatherGrain(dev: pc.GraphicsDevice): pc.Texture | null {
  if (ltGrain) return ltGrain;
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const x = cv.getContext('2d'); if (!x) return null;
  x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 256, 256);
  let s = 7; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {   // пятна выделки, бесшовно по краям
    const r = 10 + rnd() * 40, X = rnd() * 256, Y = rnd() * 256, k = rnd() < 0.5 ? 0 : 255, gr = x.createRadialGradient(X, Y, 0, X, Y, r);
    gr.addColorStop(0, `rgba(${k},${k},${k},0.07)`); gr.addColorStop(1, `rgba(${k},${k},${k},0)`);
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { x.save(); x.translate(dx, dy); x.fillStyle = gr; x.fillRect(X - r, Y - r, r * 2, r * 2); x.restore(); }
  }
  const im = x.getImageData(0, 0, 256, 256), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 34; d[i] += n; d[i + 1] += n; d[i + 2] += n; }   // зерно
  x.putImageData(im, 0, 0);
  const t = new pc.Texture(dev, { width: 256, height: 256, mipmaps: true, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT });
  t.setSource(cv);
  return (ltGrain = t);
}
/** Перекрасить вещь в цвет кожи сорта g (материалы клонируются): матовая кожа вместо металла. */
export function ltTint(ent: pc.Entity, g: number): void {
  const c = new pc.Color().fromString(LT_COLOR[g] || LT_COLOR[1]!);
  ent.findComponents('render').forEach((rc) => {
    for (const mi of (rc as pc.RenderComponent).meshInstances ?? []) {
      const src = mi.material as pc.StandardMaterial | null;
      if (!src || typeof src.clone !== 'function') continue;
      const q = src.clone() as pc.StandardMaterial;
      const gt = leatherGrain(mi.mesh.device);
      q.diffuse = c.clone(); q.diffuseMap = gt; if (gt) q.diffuseMapTiling = new pc.Vec2(3, 3);
      q.normalMap = null; q.glossMap = null; q.metalnessMap = null; q.specularMap = null;
      q.useMetalness = false; q.specular = new pc.Color(0.06, 0.05, 0.04); q.gloss = 0.22;
      q.emissive = new pc.Color(0, 0, 0); q.emissiveMap = null;
      q.update(); mi.material = q;
    }
  });
}
/** LTHR5 20.11: кожаный набор своей модели — текстура Meshy остаётся (потёртости, швы), поверх цвет кожи сорта; без металла. I овчина — как есть. */
const LTHR_TINT: Record<number, [number, number, number]> = { 1: [1, 1, 1], 2: [1.15, 0.85, 0.65], 3: [0.85, 0.5, 0.4], 4: [0.75, 0.85, 1.0] };
function lthrTint(ent: pc.Entity, g: number): void {
  const t = LTHR_TINT[g] || LTHR_TINT[1]!;
  ent.findComponents('render').forEach((rc) => {
    for (const mi of (rc as pc.RenderComponent).meshInstances ?? []) {
      const src = mi.material as pc.StandardMaterial | null;
      if (!src || typeof src.clone !== 'function') continue;
      const q = src.clone() as pc.StandardMaterial;
      q.diffuse = new pc.Color(t[0], t[1], t[2]); q.metalnessMap = null; q.metalness = 0; q.gloss = Math.min(q.gloss, 0.45);
      q.update(); mi.material = q;
    }
  });
}
/** Какие модели нужны для списка надетого. */
export const hydraModelKeys = (list: string[]): ModelKey[] => [...list, ...(list.some((x) => /^lt:(shl|glv):[1-4]:stl$/.test(x)) ? ['lt:boot:1:stl'] : []), ...(list.some((x) => /^lt:(coat|shl|glv):[1-4]:chn$/.test(x)) ? ['lt:boot:1:chn'] : [])].map((x) => (x.startsWith('vg:') ? vgTokModel(x) : x.startsWith('lt:') ? (x.endsWith(':knt') ? 'helm-knight' : x.endsWith(':lth') ? (x.split(':')[1] === 'cap' ? 'helm-lthr' : LTR_KEY[x.split(':')[1] || '']) : x.endsWith(':rlt') ? (x.split(':')[1] === 'cap' ? 'helm-rlt' : RLT_KEY[x.split(':')[1] || '']) : x.endsWith(':chn') ? (x.split(':')[1] === 'cap' ? 'helm-chain' : CHN_KEY[x.split(':')[1] || '']) : x.endsWith(':stl') ? STL_KEY[x.split(':')[1] || ''] : ({ coat: MODEL.breastplate, boot: MODEL.boots, cap: MODEL.crown } as Record<string, ModelKey | undefined>)[x.split(':')[1] || '']) : MODEL[x])).filter((k): k is ModelKey => !!k);
/** Модель надетого типа: HydraNFT ('breastplate'), Странника ('vg:breastplate:2') или кожаный сет ('lt:coat:2'). */
const keyOf = (list: string[], ty: string): ModelKey | null => { if (list.includes(ty)) return MODEL[ty] ?? null; const v = list.find((x) => x.startsWith('vg:' + ty + ':')); if (v) return vgTokModel(v); return LT_PIECE[ty] && ltTok(list, LT_PIECE[ty]!) ? MODEL[ty] ?? null : null; };
/** Есть ли у облика место под наш плащ (нет своего вшитого плаща). */
export const hydraCloakFits = (look: string): boolean => !!FIT[look]?.cl;

function put(models: ModelStore, model: pc.Entity, skin: pc.Skin, key: ModelKey, node: string, name: string, bone: string, f: F, mirror: boolean, g = 0, mg = 0): void {
  const b = model.findByName(bone);
  const i = b ? skin.boneNames.indexOf(bone) : -1;
  if (!(b instanceof pc.Entity) || i < 0) return;
  const inst = models.instantiate(key);
  if (!inst?.entity) return;
  let e: pc.Entity = inst.entity;
  if (node) {
    const c = inst.entity.findByName(node);
    if (!(c instanceof pc.Entity)) { inst.entity.destroy(); return; }
    c.reparent(b);
    inst.entity.destroy();
    e = c;
  } else b.addChild(e);
  const ibp = skin.inverseBindPose[i]!;
  const rot = new pc.Quat().setFromEulerAngles(f[7] || 0, 0, f[8] || 0).mul(new pc.Quat().setFromEulerAngles(0, f[6] || 0, 0));
  const I = new pc.Mat4().setTRS(new pc.Vec3(f[0], f[1], f[2]), rot, new pc.Vec3(1, 1, 1));
  const L = new pc.Mat4().mul2(ibp, I);
  const u = ibp.getScale(new pc.Vec3()).x;
  e.name = TAG + name;
  e.setLocalPosition(L.getTranslation(new pc.Vec3()));
  e.setLocalRotation(new pc.Quat().mul2(new pc.Quat().setFromMat4(ibp), rot));
  e.setLocalScale((mirror ? -1 : 1) * f[3]! * u, f[4]! * u, f[5]! * u);
  e.findComponents('render').forEach((c) => { (c as pc.RenderComponent).castShadows = true; });
  if (g) ltTint(e, g);   // LTEQ-SLOT 19.11: кожаный сет — цвет кожи
  if (mg) metalTint(e, mg);   // METAL4-ARM 19.11: латы — металл сорта
  if (FIT_SKIN.has(name)) skinFit(model, e);   // SKINFIT 20.11: вещь облегает тело и гнётся с ним
}

/** LTEQ-SLOT 19.11: кожаные перчатки — краги на кости кисти: кисть (капсула) к основанию среднего пальца, ширина — в сторону большого, раструб на запястье.
 *  Размер от длины ладони, поэтому садится на любой облик без своей посадки. Нет пальцев у облика — длина от предплечья. */
const kidsOf = (b: pc.GraphNode): pc.GraphNode[] => { const o: pc.GraphNode[] = [], q = [...b.children]; while (q.length) { const e = q.shift()!; o.push(e); q.push(...e.children); } return o; };
function lthGlove(model: pc.Entity, side: string, g: number): void {
  const h = model.findByName(side + 'Hand') as pc.Entity | null;
  if (!(h instanceof pc.Entity)) return;
  const ks = kidsOf(h), mid = ks.find((e) => /middle1$/i.test(e.name)) || ks.find((e) => /index1$/i.test(e.name)), th = ks.find((e) => /thumb1$/i.test(e.name));
  const end = ks.find((e) => /hand_?end$/i.test(e.name)), fa = model.findByName(side + 'ForeArm'), p0 = h.getPosition().clone();
  let dir: pc.Vec3, ln: number;
  if (mid) { dir = mid.getPosition().clone().sub(p0); ln = dir.length(); }
  else if (end) { dir = end.getPosition().clone().sub(p0); ln = dir.length() * 0.45; }   // пальцев нет — длина ладони от конца кисти
  else if (fa) { dir = p0.clone().sub(fa.getPosition()); ln = dir.length() * 0.3; } else return;
  if (ln < 1e-4) return;
  dir.normalize();
  const wa = th ? th.getPosition().clone().sub(p0) : new pc.Vec3(1, 0, 0); wa.sub(dir.clone().mulScalar(wa.dot(dir)));
  if (wa.length() < 1e-5) wa.set(1, 0, 0); wa.normalize();
  const na = new pc.Vec3().cross(dir, wa).normalize(), m = new pc.Mat4(), d = m.data;
  d[0] = wa.x; d[1] = wa.y; d[2] = wa.z; d[4] = dir.x; d[5] = dir.y; d[6] = dir.z; d[8] = na.x; d[9] = na.y; d[10] = na.z;
  const rq = new pc.Quat().setFromMat4(m), ps = h.getWorldTransform().getScale().x || 1, c = new pc.Color().fromString(LT_COLOR[g] || LT_COLOR[1]!);
  const mat = (k: number): pc.StandardMaterial => { const q = new pc.StandardMaterial(); q.diffuse = new pc.Color(c.r * k, c.g * k, c.b * k); q.useMetalness = false; q.specular = new pc.Color(0.06, 0.05, 0.04); q.gloss = 0.22; q.update(); return q; };
  const m1 = mat(1), m2 = mat(0.72);
  const mk = (type: string, at: number, sx: number, sy: number, sz: number, k: number): void => {
    const e = new pc.Entity(TAG + 'glv');
    e.addComponent('render', { type, material: k < 1 ? m2 : m1, castShadows: true });
    h.addChild(e);
    e.setPosition(p0.clone().add(dir.clone().mulScalar(at)));
    e.setRotation(rq);
    e.setLocalScale(sx / ps, sy / ps, sz / ps);
  };
  // пальцы есть — капсула на каждую фалангу (кость → дочерняя): перчатка гнётся вместе с пальцами
  const segs = ks.filter((e) => /(thumb|index|middle|ring|pinky)[1-3]$/i.test(e.name) && e.children.length);
  if (segs.length >= 5) {
    const up = new pc.Vec3(0, 1, 0);
    for (const sb of segs) {
      if (!(sb instanceof pc.Entity)) continue;
      const a = sb.getPosition(), v = sb.children[0]!.getPosition().clone().sub(a), l = v.length();
      if (l < 1e-5) continue;
      v.normalize();
      const ax = new pc.Vec3().cross(up, v), rq2 = new pc.Quat();
      if (ax.length() > 1e-6) rq2.setFromAxisAngle(ax.normalize(), Math.acos(Math.max(-1, Math.min(1, up.dot(v)))) * 180 / Math.PI);
      const fr = (/thumb/i.test(sb.name) ? 0.2 : 0.14) * ln, sc = sb.getWorldTransform().getScale().x || 1;
      const e = new pc.Entity(TAG + 'glv');
      e.addComponent('render', { type: 'capsule', material: m1, castShadows: true });
      sb.addChild(e);
      e.setPosition(a.clone().add(v.mulScalar(l * 0.5)));
      e.setRotation(rq2);
      e.setLocalScale(fr * 2 / sc, (l + fr * 2) / sc, fr * 2 / sc);
    }
    mk('capsule', ln * 0.45, ln * 1.0, ln * 1.05, ln * 0.5, 1);   // ладонь
    mk('cylinder', -ln * 0.3, ln * 1.05, ln * 0.7, ln * 0.82, 0.72);   // крага, темнее
    return;
  }
  mk('capsule', ln * 0.38, ln * 1.0, ln * 0.95, ln * 0.5, 1);   // без пальцев — варежка-кисть
  mk('cylinder', -ln * 0.4, ln * 1.05, ln * 0.85, ln * 0.82, 0.72);   // крага на запястье, темнее
}

/** STEEL4 19.11: латная перчатка — своя модель на кости кисти: пальцы — к основанию среднего пальца, большой палец — к большому; левая — зеркало по Z. */
function steelGlove(models: ModelStore, model: pc.Entity, side: string, mg = 0, key: ModelKey = 'steel-gauntlet'): void {   // CHAIN5 19.11: key — модель перчатки
  const h = model.findByName(side + 'Hand') as pc.Entity | null;
  if (!(h instanceof pc.Entity)) return;
  const ks = kidsOf(h), mid = ks.find((e) => /middle1$/i.test(e.name)) || ks.find((e) => /index1$/i.test(e.name)), th = ks.find((e) => /thumb1$/i.test(e.name));
  const end = ks.find((e) => /hand_?end$/i.test(e.name)), fa = model.findByName(side + 'ForeArm'), p0 = h.getPosition().clone();
  let dir: pc.Vec3, ln: number;
  if (mid) { dir = mid.getPosition().clone().sub(p0); ln = dir.length(); }
  else if (end) { dir = end.getPosition().clone().sub(p0); ln = dir.length() * 0.45; }
  else if (fa) { dir = p0.clone().sub(fa.getPosition()); ln = dir.length() * 0.3; } else return;
  if (ln < 1e-4) return;
  dir.normalize();
  const wa = th ? th.getPosition().clone().sub(p0) : new pc.Vec3(1, 0, 0); wa.sub(dir.clone().mulScalar(wa.dot(dir)));
  if (wa.length() < 1e-5) wa.set(1, 0, 0); wa.normalize();
  const za = new pc.Vec3().cross(wa, dir).normalize(), m = new pc.Mat4(), d = m.data;
  d[0] = wa.x; d[1] = wa.y; d[2] = wa.z; d[4] = dir.x; d[5] = dir.y; d[6] = dir.z; d[8] = za.x; d[9] = za.y; d[10] = za.z;
  const inst = models.instantiate(key);
  if (!inst?.entity) return;
  const e = inst.entity; e.name = TAG + 'sg';
  h.addChild(e);
  const s = ln * STEEL.gl / (h.getWorldTransform().getScale().x || 1);
  e.setPosition(p0); e.setRotation(new pc.Quat().setFromMat4(m));
  e.setLocalScale(s, s, side === 'Left' ? -s : s);
  e.findComponents('render').forEach((c) => { (c as pc.RenderComponent).castShadows = true; });
  if (mg) metalTint(e, mg);   // METAL4-ARM 19.11
}

/** STEEL-LIMB 19.11 (Дрон: «почему он полуголый, доспехи должны полностью закрывать тело»): латы на плечо, предплечье, бедро и икру —
 *  голенище стального сапога (узел sh) вдоль кости bone → child, на доли a0…a1 её длины, толщина rk длины. Голенище — передняя половина трубы,
 *  поэтому спереди и сзади по пластине (back — развёрнута назад). Перед облика берётся из позы привязки, так что от текущей позы не зависит.
 *  Числа — стенд /root/work/steel4 на 136 (hero3.html, h3/). */
const SH_BOX = { c: new pc.Vec3(-0.002, 0.57, 0.1685), h: new pc.Vec3(0.173, 0.43, 0.2085) };   // голенище в файле: атрибуты общие со стопой, aabb меша не годится
const LIMB: [string, string, string, number, number, number, number][] = [   // кусок сета, кость, дочерняя, a0 спереди, a0 сзади, a1, rk
  ['boot', 'UpLeg', 'Leg', -0.05, -0.22, 1, 0.36], ['boot', 'Leg', 'Foot', 99, 0.05, 0.85, 0.3],
  ['shl', 'Arm', 'ForeArm', 0.05, 0.05, 1, 0.3], ['glv', 'ForeArm', 'Hand', 0, 0, 0.85, 0.28]
];
const LIMB_CHN: [string, string, string, number, number, number, number?][] = [   // CHAIN5 19.11: кольчужная труба целая — только спереди; кусок, кость, дочерняя, a0, a1, rk
  ['coat', 'Arm', 'ForeArm', 0.05, 1, 0.38], ['glv', 'ForeArm', 'Hand', 0, 0.85, 0.3], ['boot', 'UpLeg', 'Leg', -0.15, 1, 0.36],
  ['boot', 'UpLeg', 'Leg', -0.15, 1, 0.36, 1], ['boot', 'Leg', 'Foot', 0, 0.8, 0.34], ['boot', 'Leg', 'Foot', 0, 0.8, 0.34, 1]   // LEGS20 20.11 (Дрон: «ноги доделай»): бедро сзади и голень спереди и сзади
];
const CHN_TUBES = false;   // CHAIN20 20.11 (Дрон: «что это за отростки»): руки и ноги под кольчугой — светлый поддоспешник (armorSuit), без труб из голенища
function steelLimb(models: ModelStore, model: pc.Entity, skin: pc.Skin, bone: string, child: string, a0: number, a1: number, rk: number, mirror: boolean, back: boolean, mg = 0, key: ModelKey = 'steel-boots'): void {   // CHAIN5 19.11: key — сапог-донор (у кольчужного голенище в той же рамке)
  const b = model.findByName(bone), c = model.findByName(child), i = b ? skin.boneNames.indexOf(bone) : -1;
  if (!(b instanceof pc.Entity) || !c || i < 0) return;
  const ax = c.getLocalPosition().clone(), L = ax.length();
  if (L < 1e-5) return;
  ax.normalize();
  const Y = ax.clone().mulScalar(-1), fw = skin.inverseBindPose[i]!.transformVector(new pc.Vec3(0, 0, back ? 1 : -1), new pc.Vec3());
  fw.sub(Y.clone().mulScalar(fw.dot(Y))); if (fw.length() < 1e-5) fw.set(1, 0, 0); fw.normalize();
  const X = new pc.Vec3().cross(Y, fw).normalize(), m = new pc.Mat4(), d = m.data;
  d[0] = X.x; d[1] = X.y; d[2] = X.z; d[4] = Y.x; d[5] = Y.y; d[6] = Y.z; d[8] = fw.x; d[9] = fw.y; d[10] = fw.z;
  const inst = models.instantiate(key);
  if (!inst?.entity) return;
  const e = inst.entity.findByName('sh');
  if (!(e instanceof pc.Entity)) { inst.entity.destroy(); return; }
  e.reparent(b); inst.entity.destroy();
  e.name = TAG + 'lb';
  const r = L * rk, s = new pc.Vec3((mirror ? -1 : 1) * r / SH_BOX.h.x, L * (a1 - a0) / (2 * SH_BOX.h.y), r / SH_BOX.h.z), q = new pc.Quat().setFromMat4(m);
  const off = q.transformVector(new pc.Vec3(SH_BOX.c.x * s.x, SH_BOX.c.y * s.y, SH_BOX.c.z * s.z));
  e.setLocalRotation(q); e.setLocalScale(s.x, s.y, s.z); e.setLocalPosition(ax.mulScalar(L * (a0 + a1) / 2).sub(off));
  e.findComponents('render').forEach((rc) => { (rc as pc.RenderComponent).castShadows = true; });
  if (mg) metalTint(e, mg);   // METAL4-ARM 19.11
}

/** FULLARM 19.11 (Дрон: «нормально закрыть всё тело бронёй, чтобы он весь был в броне, которую надел»): поддоспешник — копия тела облика
 *  на тех же костях (тот же skinInstance, анимация бесплатно), раздутая по нормалям на SUIT_INF высоты меша, в тёмном металле сорта брони.
 *  Берутся треугольники, у вершин которых главная кость из закрываемых частей: кираса — таз, торс, шея, плечо, бедро; наплечники — плечо;
 *  перчатки — предплечье; сапоги — бедро, голень, стопа. Голова и кисти не трогаются. Только латы и кольчуга (stl/chn), кожа и HydraNFT — нет.
 *  Стенд /root/work/fullarm на 136 (suit.js, hero.html, снимки s/). */
const SUIT_INF = 0.007, BOOT_H = 0.15;   // SKINFIT 20.11 (Дрон: «что за скафандр»): поддоспешник тоньше, было 0.016   // CHAIN21 20.11: под кольчугой кожаный сапог до этой доли роста — закрывает бугор сандалии у пятки
// SUIT2 19.11 (Дрон: «весь в броне, без просветов, со всех сторон»): поддоспешник закрывает всё тело, кроме головы (кисти — если надеты перчатки);
// кожа под ним не рисуется (исходный меш скрыт, непокрытое — отдельной копией), швы и края не раздуваются, металл двусторонний. Стенд /root/work/fullarm (r9.sh).
const SUIT_TH = 0.25, SUIT_HEAD = /^(neck|head|eye|jaw|face|hair|brow|lip|tongue|teeth|cheek|nose|ear)/;
const SUIT_AT: Record<number, { T: { new (b: ArrayBuffer, o: number, n: number): ArrayLike<number>; BYTES_PER_ELEMENT: number }; n: number }> = {
  [pc.TYPE_INT8]: { T: Int8Array, n: 127 }, [pc.TYPE_UINT8]: { T: Uint8Array, n: 255 }, [pc.TYPE_INT16]: { T: Int16Array, n: 32767 },
  [pc.TYPE_UINT16]: { T: Uint16Array, n: 65535 }, [pc.TYPE_UINT32]: { T: Uint32Array, n: 4294967295 }, [pc.TYPE_FLOAT32]: { T: Float32Array, n: 1 }
};
function suitRead(vb: pc.VertexBuffer, sem: string): { d: Float32Array; k: number } | null {
  const el = vb.format.elements.find((e) => e.name === sem), at = el ? SUIT_AT[el.dataType] : undefined;
  if (!el || !at) return null;
  const buf = vb.lock(), n = vb.numVertices, k = el.numComponents, out = new Float32Array(n * k);
  for (let i = 0; i < n; i++) { const a = new at.T(buf, el.offset + i * el.stride, k); for (let j = 0; j < k; j++) out[i * k + j] = el.normalize ? Math.max(-1, a[j]! / at.n) : a[j]!; }
  return { d: out, k };
}
const suitBone = (n: string): string => n.replace(/^.*:/, '').replace(/^(Left|Right)/, '').toLowerCase().replace(/0(\d)$/, '$1');
function suitMesh(dev: pc.GraphicsDevice, mi: pc.MeshInstance, keepFn: (b: string) => boolean): { s: pc.Mesh; r: pc.Mesh | null; f: pc.Mesh | null } | null {
  const me = mi.mesh, vb = me?.vertexBuffer, ib = me?.indexBuffer?.[0], sk = mi.skinInstance?.skin, pr = me?.primitive?.[0];
  if (!vb || !ib || !sk || !pr) return null;
  const P = suitRead(vb, pc.SEMANTIC_POSITION), N = suitRead(vb, pc.SEMANTIC_NORMAL), U = suitRead(vb, pc.SEMANTIC_TEXCOORD0), C = suitRead(vb, pc.SEMANTIC_COLOR);
  const BI = suitRead(vb, pc.SEMANTIC_BLENDINDICES), BW = suitRead(vb, pc.SEMANTIC_BLENDWEIGHT);
  if (!P || !BI || !BW || P.k < 3) return null;
  const n = vb.numVertices, ok = new Uint8Array(n), names = sk.boneNames.map(suitBone);
  let y0 = Infinity, y1 = -Infinity; for (let i = 0; i < n; i++) { const y = P.d[i * P.k + 1]!; if (y < y0) y0 = y; if (y > y1) y1 = y; }   // CHAIN21: голенище сапога — до BOOT_H роста
  const ft = new Uint8Array(n);   // CHAIN21 20.11: стопа (главная кость foot/toe) — отдельно, под кольчугой это кожаный сапог
  for (let i = 0; i < n; i++) { let kw = 0, tw = 0, bw = 0, bn = ''; for (let j = 0; j < BW.k; j++) { const w = BW.d[i * BW.k + j]!, nm = names[BI.d[i * BI.k + j]!] ?? ''; tw += w; if (w > bw) { bw = w; bn = nm; } if (w > 0 && keepFn(nm)) kw += w; } ok[i] = tw > 0 && kw / tw >= SUIT_TH ? 1 : 0; ft[i] = /^(foot|toe)/.test(bn) || (/^(leg|upleg)/.test(bn) && P.d[i * P.k + 1]! < y0 + (y1 - y0) * BOOT_H) ? 1 : 0; }
  const IA = ib.format === pc.INDEXFORMAT_UINT32 ? Uint32Array : ib.format === pc.INDEXFORMAT_UINT16 ? Uint16Array : Uint8Array, ia = new IA(ib.lock()), idx: number[] = [], rid: number[] = [];
  const fid: number[] = [];
  for (let t = pr.base; t + 2 < pr.base + pr.count; t += 3) { const a = ia[t]!, b = ia[t + 1]!, c = ia[t + 2]!; (ok[a] && ok[b] && ok[c] ? (ft[a] + ft[b] + ft[c] >= 2 ? fid : idx) : rid).push(a, b, c); }
  if (!idx.length && !fid.length) return null;
  if (fid.length) {   // CHAIN22 20.11 (Дрон обвёл пятку): концы ремешков сандалии тела торчали назад и вбок из кожаного сапога — срезаем всё, что дальше 1.15 радиуса голени от её оси (носок не трогаем)
    const H = y1 - y0, cx = (() => { let a = 0; for (let i = 0; i < n; i++) a += P.d[i * P.k]!; return a / n; })(), bad = new Uint8Array(n), st: number[] = [];
    for (const sd of [-1, 1]) {
      const vs = [...new Set(fid)].filter((i) => (P.d[i * P.k]! - cx) * sd > 0); if (!vs.length) continue;
      const band = vs.filter((i) => { const y = P.d[i * P.k + 1]! - y0; return y > H * 0.07 && y < H * 0.13; }); if (band.length < 8) continue;
      let ax = 0, az = 0; for (const i of band) { ax += P.d[i * P.k]!; az += P.d[i * P.k + 2]!; } ax /= band.length; az /= band.length;
      const rs = band.map((i) => Math.hypot(P.d[i * P.k]! - ax, P.d[i * P.k + 2]! - az)).sort((a, b) => a - b), R = rs[Math.floor(rs.length * 0.25)]!;
      let fx = 0, fz = 0; for (const i of vs) if (P.d[i * P.k + 1]! - y0 < H * 0.03) { fx += P.d[i * P.k]! - ax; fz += P.d[i * P.k + 2]! - az; } const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      let c = 0;
      for (const i of vs) { const dx = P.d[i * P.k]! - ax, dz = P.d[i * P.k + 2]! - az, d = Math.hypot(dx, dz), f = dx * fx + dz * fz, y = P.d[i * P.k + 1]! - y0;
        if (f < -R * 1.0 || (y > H * 0.02 && d > R * 1.15 && f < d * 0.5)) { bad[i] = 1; c++; } }
      st.push(Math.round(R * 1000), c);
    }
    const keep: number[] = []; for (let t = 0; t < fid.length; t += 3) if (!bad[fid[t]!] && !bad[fid[t + 1]!] && !bad[fid[t + 2]!]) keep.push(fid[t]!, fid[t + 1]!, fid[t + 2]!);
    (window as unknown as { __hgStat?: object }).__hgStat = { fidT: fid.length / 3, keepT: keep.length / 3, st };
    fid.length = 0; fid.push(...keep);
  }
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { const y = P.d[i * P.k + 1]!; if (y < lo) lo = y; if (y > hi) hi = y; }
  const q = (v: number): number => Math.round(v * 1e4), key = new Int32Array(n), map = new Map<string, number>(); let K = 0;   // сварка вершин по позиции (швы UV)
  for (let i = 0; i < n; i++) { const s = q(P.d[i * P.k]!) + ',' + q(P.d[i * P.k + 1]!) + ',' + q(P.d[i * P.k + 2]!); let k = map.get(s); if (k === undefined) map.set(s, (k = K++)); key[i] = k; }
  const an = new Float32Array(K * 3), edge = new Uint8Array(K), nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let x = N ? N.d[i * N.k]! : 0, y = N ? N.d[i * N.k + 1]! : 0, z = N ? N.d[i * N.k + 2]! : 0; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    nor[i * 3] = x; nor[i * 3 + 1] = y; nor[i * 3 + 2] = z; const k = key[i]!; an[k * 3] += x; an[k * 3 + 1] += y; an[k * 3 + 2] += z;
  }
  for (const v of rid) edge[key[v]!] = 1;   // шов с непокрытым (голова, кисти) не раздувается — без щели
  const ec = new Map<number, number>(), ek = (a: number, b: number): number => (a < b ? a * K + b : b * K + a);
  for (const L of [idx, fid]) for (let t = 0; t < L.length; t += 3) for (let j = 0; j < 3; j++) { const x = ek(key[L[t + j]!]!, key[L[t + (j + 1) % 3]!]!); ec.set(x, (ec.get(x) || 0) + (L === idx ? 1 : 2)); }   // CHAIN21: шов стопы с ногой — не край
  for (const [x, c] of ec) if (c === 1) { edge[Math.floor(x / K)] = 1; edge[x % K] = 1; }   // открытый край меша — тоже
  const e = (hi - lo) * SUIT_INF, pos = new Float32Array(n * 3), org = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = key[i]!, l = Math.hypot(an[k * 3]!, an[k * 3 + 1]!, an[k * 3 + 2]!) || 1, f = edge[k] ? 0 : e / l;
    for (let j = 0; j < 3; j++) { org[i * 3 + j] = P.d[i * P.k + j]!; pos[i * 3 + j] = P.d[i * P.k + j]! + an[k * 3 + j]! * f; }
  }
  const bi = new Uint8Array(n * 4), bw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { bi[i * 4 + j] = j < BI.k ? BI.d[i * BI.k + j]! : 0; bw[i * 4 + j] = j < BW.k ? BW.d[i * BW.k + j]! : 0; }
  const mk = (p: Float32Array, ix: number[], col: boolean): pc.Mesh => {
    const m = new pc.Mesh(dev); m.setPositions(p); if (N) m.setNormals(nor);
    if (U) { const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = U.d[i * U.k]!; uv[i * 2 + 1] = U.d[i * U.k + 1]!; } m.setUvs(0, uv); }
    if (col && C && C.k >= 3) m.setColors(C.d, C.k);
    m.setVertexStream(pc.SEMANTIC_BLENDINDICES, bi, 4, pc.TYPE_UINT8); m.setVertexStream(pc.SEMANTIC_BLENDWEIGHT, bw, 4);
    m.setIndices(n > 65535 ? new Uint32Array(ix) : new Uint16Array(ix)); m.update(pc.PRIMITIVE_TRIANGLES); m.skin = sk;
    return m;
  };
  return { s: mk(pos, idx, false), r: rid.length ? mk(org, rid, true) : null, f: fid.length ? mk((() => { const fp = pos.slice(), inS = new Uint8Array(K); for (const v of idx) inS[key[v]!] = 1; for (let i = 0; i < n; i++) if (!inS[key[i]!]) for (let j = 0; j < 3; j++) fp[i * 3 + j] = org[i * 3 + j]! + (pos[i * 3 + j]! - org[i * 3 + j]!) * 0.2; return fp; })(), fid, false) : null };
}
const suitTx = new WeakMap<pc.GraphicsDevice, pc.Texture>();   // SUIT-OPT 20.11: у лобби и мира свои холсты — текстура на каждый
function suitTex(dev: pc.GraphicsDevice): pc.Texture {   // зерно металла с редкими тёмными швами
  const had = suitTx.get(dev); if (had) return had;
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d')!;
  x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, S, S);
  let sd = 11; const rnd = (): number => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const im = x.getImageData(0, 0, S, S), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const y = (i / 4 / S) | 0, v = (rnd() - 0.5) * 40 + (y % 8 < 1 ? -26 : 0); d[i] += v; d[i + 1] += v; d[i + 2] += v; }
  x.putImageData(im, 0, 0);
  const t = new pc.Texture(dev, { width: S, height: S, mipmaps: true, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT }); t.setSource(cv);
  suitTx.set(dev, t); return t;
}
const chainTx = new WeakMap<pc.GraphicsDevice, pc.Texture>();
function chainTex(dev: pc.GraphicsDevice): pc.Texture {   // CHAIN21 20.11 (Дрон: «выглядит как бомж»): мелкие стальные кольца внахлёст, бесшовная плитка
  const had = chainTx.get(dev); if (had) return had;
  const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d')!;
  x.fillStyle = '#45474b'; x.fillRect(0, 0, S, S);
  const r = 5.2, dx = 16, dy = 8;
  for (let row = -1; row <= S / dy + 1; row++) for (let col = -1; col <= S / dx + 1; col++) {
    const cx = col * dx + (row % 2 ? dx / 2 : 0), cy = row * dy;
    x.lineWidth = 3.2; x.strokeStyle = '#8b8e93'; x.beginPath(); x.ellipse(cx, cy, r + 1.5, r, 0, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 1.2; x.strokeStyle = '#bfc2c7'; x.beginPath(); x.ellipse(cx, cy - 0.8, r + 1.5, r, 0, Math.PI * 1.05, Math.PI * 1.95); x.stroke();
  }
  const t = new pc.Texture(dev, { width: S, height: S, mipmaps: true, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, anisotropy: 4 }); t.setSource(cv);
  chainTx.set(dev, t); return t;
}
const suitMat = new WeakMap<pc.GraphicsDevice, Map<number, pc.StandardMaterial>>(), suitCache = new WeakMap<pc.Mesh, Map<string, { s: pc.Mesh; r: pc.Mesh | null; f: pc.Mesh | null } | null>>();   // SUIT-OPT 20.11
/** SUIT-OPT 20.11: снять поддоспешник. Скелет (skinInstance) общий с телом: движок при destroy() уничтожает его вместе с MeshInstance —
 *  тело и следующий поддоспешник оставались без текстуры костей (ошибка 'upload' в каждом кадре). SUIT-SKIN 20.11: теперь у поддоспешника свой skinInstance. */
function suitOff(model: pc.Entity): void {
  for (let e = model.findByName(TAG + 'suit'); e; e = model.findByName(TAG + 'suit')) {
    e.destroy();   // SUIT-SKIN 20.11: у поддоспешника свой skinInstance — уничтожается вместе с ним, тело не задевает
  }
}
function armorSuit(model: pc.Entity, list: string[], ownBp: boolean, ownBt: boolean): void {
  let g = 0;
  for (const pcs of ['coat', 'shl', 'glv', 'boot']) {
    if ((pcs === 'coat' && ownBp) || (pcs === 'boot' && ownBt)) continue;
    if (ltStl(list, pcs)) g = Math.max(g, ltStlT(list, pcs));
  }
  if (!g) return;
  const chn = ['coat', 'shl', 'glv', 'boot'].some((p) => ltChn(list, p));   // CHAIN20 20.11: кольчуга — поддоспешник светлой стали
  const hands = ltStl(list, 'glv'), keepFn = (b: string): boolean => !SUIT_HEAD.test(b) && (hands || !/^hand/.test(b));   // SUIT2 19.11   // только шлем — поддоспешник не нужен
  const rcs = model.findComponents('render') as pc.RenderComponent[], dev = (rcs[0]?.system?.app as pc.AppBase | undefined)?.graphicsDevice;
  if (!dev) return;
  let mats = suitMat.get(dev); if (!mats) suitMat.set(dev, (mats = new Map()));
  const lth = ['coat', 'shl', 'glv', 'boot'].every((p) => !ltStl(list, p) || ltLth(list, p));   // LTHR5 20.11: весь надетый доспех кожаный — поддоспешник из кожи
  let mat = mats.get(lth ? g + 20 : chn ? g + 10 : g);
  if (!mat && lth) {   // LTHR5 20.11: тёмная кожа сорта, матовая
    const t = LTHR_TINT[g] || LTHR_TINT[1]!; mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.27 * t[0], 0.27 * 0.66 * t[1], 0.27 * 0.42 * t[2]); mat.diffuseMap = suitTex(dev); mat.diffuseMapTiling = new pc.Vec2(4, 4);
    mat.useMetalness = true; mat.metalness = 0; mat.gloss = 0.3; mat.cull = pc.CULLFACE_NONE; mat.update();
    mats.set(g + 20, mat);
  }   // SUIT-OPT 20.11: материал сорта один на всех лордов
  if (!mat && chn) {   // CHAIN20 20.11 (Дрон: «выглядит как бомж»): под кольчугой светлый стальной поддоспешник в цвет колец, без тёмных пятен
    const t = MT_TINT[g]; mat = new pc.StandardMaterial();   // CHAIN21 20.11: мелкие кольца вместо гладкой «резины», металл слабый — ночью не синеет
    mat.diffuse = t ? new pc.Color(Math.min(1, t.c[0] * t.k * 0.36), Math.min(1, t.c[1] * t.k * 0.36), Math.min(1, t.c[2] * t.k * 0.36)) : new pc.Color(0.9, 0.9, 0.92);
    mat.diffuseMap = chainTex(dev); mat.diffuseMapTiling = new pc.Vec2(60, 60); mat.useMetalness = true; mat.metalness = 0.15; mat.gloss = 0.45; mat.cull = pc.CULLFACE_NONE; mat.update();
    mats.set(g + 10, mat);
  }
  let fm = mats.get(-1);   // CHAIN21 20.11: под кольчугой стопа — тёмный кожаный сапог, а не стальной ком
  if (!fm) { fm = new pc.StandardMaterial(); fm.diffuse = new pc.Color(0.2, 0.13, 0.08); fm.diffuseMap = suitTex(dev); fm.diffuseMapTiling = new pc.Vec2(3, 3); fm.useMetalness = true; fm.metalness = 0; fm.gloss = 0.35; fm.cull = pc.CULLFACE_NONE; fm.update(); mats.set(-1, fm); }
  if (!mat) {
    const t = MT_TINT[g], base = 0.3; mat = new pc.StandardMaterial();
    mat.diffuse = t ? new pc.Color(Math.min(1, t.c[0] * t.k * 0.4), Math.min(1, t.c[1] * t.k * 0.4), Math.min(1, t.c[2] * t.k * 0.4)) : new pc.Color(base, base, base * 1.06);
    mat.diffuseMap = suitTex(dev); mat.diffuseMapTiling = new pc.Vec2(6, 6); mat.useMetalness = true; mat.metalness = 0.6; mat.gloss = 0.42; mat.cull = pc.CULLFACE_NONE; mat.update();
    mats.set(g, mat);
  }
  for (const rc of rcs) {
    if (rc.entity.name.startsWith(TAG)) continue;
    for (const mi of [...(rc.meshInstances ?? [])]) {
      if (!mi.skinInstance || !mi.visible) continue;
      // SUIT-OPT 20.11 (Дрон: «сделай оптимизацию новых нарядов»): поддоспешник считается один раз на меш облика и вариант кистей,
      // дальше — готовый из кэша (все лорды того же облика и каждое переодевание); refCount +1 — кэш не уничтожается вместе с лордом.
      const src = mi.mesh, ck = hands ? 'h' : 'n';
      let byM = suitCache.get(src); if (!byM) suitCache.set(src, (byM = new Map()));
      let m = byM.get(ck);
      if (m === undefined) { m = suitMesh(dev, mi, keepFn); if (m) { m.s.incRefCount(); m.r?.incRefCount(); m.f?.incRefCount(); } byM.set(ck, m); }
      if (!m) continue;
      const e = new pc.Entity(TAG + 'suit'); rc.entity.addChild(e);
      // SUIT-SKIN 20.11 (сводка беты: 'boneTexture.upload' у Дрона): при выключении тела (скрытие, посадка, телепорт) движок уничтожает его skinInstance
      // и даёт новый, а поддоспешник держал старый — ошибка в каждом кадре. Теперь свой skinInstance на тех же костях.
      const bs = mi.skinInstance, sk = new pc.SkinInstance(bs.skin); sk.rootBone = bs.rootBone; sk.bones = bs.bones.slice();
      // BODYFIX 20.11 (Дрон: «тело не видно»): cull = true — рельеф мира (relief.ts, _isVisible) поднимает меш на высоту земли только при проверке видимости;
      // с cull = false поддоспешник и облегающая броня рисовались без подъёма, под землёй, а тело под ними скрыто.
      const s = new pc.MeshInstance(m.s, mat, e); s.skinInstance = sk; s.cull = true;
      const ms = [s];
      if (m.f) { const f = new pc.MeshInstance(m.f, chn && ltChn(list, 'boot') ? fm : mat, e); f.skinInstance = sk; f.cull = true; ms.push(f); }   // CHAIN21 20.11
      if (m.r) { const r = new pc.MeshInstance(m.r, mi.material, e); r.skinInstance = sk; r.cull = true; ms.push(r); }   // голова и голые кисти
      e.addComponent('render', { meshInstances: ms, castShadows: true, layers: rc.layers.slice() });
      mi.visible = false; (mi as unknown as { __suitHid?: boolean }).__suitHid = true;   // кожа под бронёй не рисуется
    }
  }
}

// SKINFIT 20.11 (Дрон: «что это за скафандр, сделай чтобы вещи облегали скелет»): кираса, наплечники и сапоги были жёсткими кусками на одной кости —
// руки опущены, а наплечник торчит вбок, подол куртки стоит колом. Теперь каждая вершина вещи берёт веса костей у ближайших точек тела облика
// (как кожа самого тела) и прижимается к телу: дальше FIT_GAP роста — зазор сжимается до FIT_K. Вещь гнётся вместе с плечом, бёдрами и коленями.
// Посчитанный меш — в кэше на меш вещи и посадку (переодевание и другие лорды — без пересчёта). Стенд /root/work/skinfit на 136 (hr/, снимки s/).
const FIT_SKIN = new Set(['cu', 'pl', 'pr', 'sl', 'sr']);   // кираса/куртка, наплечники, голенища; стопа и плащ — как были
const FIT_GAP = 0.006, FIT_K = 0.12, FIT_IN = 0.009, FIT_NN = 6;   // BODYFIX 20.11 (Дрон: «скафандр остался в лобби»): плотнее, было 0.02/0.35/0.011   // доли роста: зазор без сжатия, во сколько сжать лишнее, не ближе к телу (поддоспешник SUIT_INF ниже)
type FitBody = { p: Float32Array; nr: Float32Array; w: { b: number[]; w: number[] }[]; cell: number; o: [number, number, number]; dim: [number, number, number]; st: Int32Array; ix: Int32Array; h: number };
const fitBodyC = new WeakMap<pc.Mesh, FitBody | null>(), fitMeshC = new WeakMap<pc.Mesh, Map<string, pc.Mesh | null>>();
function fitBody(mi: pc.MeshInstance): FitBody | null {
  const had = fitBodyC.get(mi.mesh); if (had !== undefined) return had;
  const vb = mi.mesh?.vertexBuffer, sk = mi.skinInstance?.skin, P = vb ? suitRead(vb, pc.SEMANTIC_POSITION) : null, N = vb ? suitRead(vb, pc.SEMANTIC_NORMAL) : null;
  const BI = vb ? suitRead(vb, pc.SEMANTIC_BLENDINDICES) : null, BW = vb ? suitRead(vb, pc.SEMANTIC_BLENDWEIGHT) : null;
  if (!vb || !sk || !P || !BI || !BW || P.k < 3) { fitBodyC.set(mi.mesh, null); return null; }
  const n = vb.numVertices, p = new Float32Array(n * 3), nr = new Float32Array(n * 3), w: FitBody['w'] = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) { const x = (p[i * 3 + j] = P.d[i * P.k + j]!); if (x < lo[j]!) lo[j] = x; if (x > hi[j]!) hi[j] = x; }
    let x = N ? N.d[i * N.k]! : 0, y = N ? N.d[i * N.k + 1]! : 1, z = N ? N.d[i * N.k + 2]! : 0; const l = Math.hypot(x, y, z) || 1; nr[i * 3] = x / l; nr[i * 3 + 1] = y / l; nr[i * 3 + 2] = z / l;
    const b: number[] = [], ww: number[] = []; for (let j = 0; j < BW.k; j++) { const v = BW.d[i * BW.k + j]!; if (v > 0) { b.push(BI.d[i * BI.k + j]!); ww.push(v); } } w.push({ b, w: ww });
  }
  const h = hi[1]! - lo[1]! || 1, cell = h / 24;
  { const vx = h / 120, seen = new Set<number>(), keep: number[] = [];   // проредить: одна точка на кубик ~2 см (быстрее поиск, точность та же)
    for (let i = 0; i < n; i++) { const k = (Math.floor((p[i * 3]! - lo[0]!) / vx) * 512 + Math.floor((p[i * 3 + 1]! - lo[1]!) / vx)) * 512 + Math.floor((p[i * 3 + 2]! - lo[2]!) / vx); if (!seen.has(k)) { seen.add(k); keep.push(i); } }
    const p2 = new Float32Array(keep.length * 3), n2 = new Float32Array(keep.length * 3), w2: FitBody['w'] = [];
    keep.forEach((i, t) => { for (let j = 0; j < 3; j++) { p2[t * 3 + j] = p[i * 3 + j]!; n2[t * 3 + j] = nr[i * 3 + j]!; } w2.push(w[i]!); });
    return fitGrid(mi.mesh, p2, n2, w2, lo, hi, h, cell); }
}
function fitGrid(key: pc.Mesh, p: Float32Array, nr: Float32Array, w: FitBody['w'], lo: number[], hi: number[], h: number, cell: number): FitBody {
  const n = w.length;
  const o: [number, number, number] = [lo[0]!, lo[1]!, lo[2]!];
  const dim: [number, number, number] = [0, 1, 2].map((j) => Math.max(1, Math.ceil((hi[j]! - lo[j]!) / cell) + 1)) as [number, number, number];
  const cid = (i: number): number => { const a = Math.min(dim[0] - 1, Math.floor((p[i * 3]! - o[0]) / cell)), b = Math.min(dim[1] - 1, Math.floor((p[i * 3 + 1]! - o[1]) / cell)), c = Math.min(dim[2] - 1, Math.floor((p[i * 3 + 2]! - o[2]) / cell)); return (c * dim[1] + b) * dim[0] + a; };
  const nc = dim[0] * dim[1] * dim[2], st = new Int32Array(nc + 1), ix = new Int32Array(n);   // сетка: вершины по ячейкам подряд
  for (let i = 0; i < n; i++) st[cid(i) + 1]++;
  for (let c = 0; c < nc; c++) st[c + 1] += st[c]!;
  const fill = st.slice(0, nc); for (let i = 0; i < n; i++) ix[fill[cid(i)]!++] = i;
  const r = { p, nr, w, cell, o, dim, st, ix, h }; fitBodyC.set(key, r); return r;
}
/** Ближайшие вершины тела к точке (x, y, z): до FIT_NN штук в nnI/nnD по возрастанию расстояния, возвращает сколько нашлось. */
const nnI = new Int32Array(FIT_NN), nnD = new Float64Array(FIT_NN);
function fitNear(B: FitBody, x: number, y: number, z: number): number {
  const [X, Y, Z] = B.dim, cx = Math.floor((x - B.o[0]) / B.cell), cy = Math.floor((y - B.o[1]) / B.cell), cz = Math.floor((z - B.o[2]) / B.cell);
  let k = 0;
  const add = (c: number): void => {
    for (let t = B.st[c]!, e = B.st[c + 1]!; t < e; t++) {
      const i = B.ix[t]!, d = (B.p[i * 3]! - x) ** 2 + (B.p[i * 3 + 1]! - y) ** 2 + (B.p[i * 3 + 2]! - z) ** 2;
      if (k === FIT_NN && d >= nnD[k - 1]!) continue;
      let j = k < FIT_NN ? k++ : k - 1; while (j > 0 && nnD[j - 1]! > d) { nnD[j] = nnD[j - 1]!; nnI[j] = nnI[j - 1]!; j--; } nnD[j] = d; nnI[j] = i;
    }
  };
  const R = Math.max(X, Y, Z) + Math.max(Math.abs(cx), Math.abs(cy), Math.abs(cz));
  for (let r = 0; r <= R; r++) {   // оболочки ячеек вокруг точки; дальше r·cell искать незачем, если k ближних уже ближе
    if (k === FIT_NN && Math.sqrt(nnD[k - 1]!) <= (r - 1) * B.cell) break;
    for (let c2 = cz - r; c2 <= cz + r; c2++) { if (c2 < 0 || c2 >= Z) continue;
      for (let b2 = cy - r; b2 <= cy + r; b2++) { if (b2 < 0 || b2 >= Y) continue;
        const edge = Math.abs(c2 - cz) === r || Math.abs(b2 - cy) === r, step = edge ? 1 : 2 * r;
        for (let a2 = cx - r; a2 <= cx + r; a2 += step || 1) { if (a2 < 0 || a2 >= X) continue; add((c2 * Y + b2) * X + a2); }
      } }
  }
  return k;
}
function fitMesh(dev: pc.GraphicsDevice, src: pc.Mesh, M: pc.Mat4, B: FitBody, sk: pc.Skin): pc.Mesh | null {
  const vb = src.vertexBuffer, ib = src.indexBuffer?.[0], pr = src.primitive?.[0];
  const P = vb ? suitRead(vb, pc.SEMANTIC_POSITION) : null, N = vb ? suitRead(vb, pc.SEMANTIC_NORMAL) : null, U = vb ? suitRead(vb, pc.SEMANTIC_TEXCOORD0) : null;
  const T = vb ? suitRead(vb, pc.SEMANTIC_TANGENT) : null, C = vb ? suitRead(vb, pc.SEMANTIC_COLOR) : null;
  if (!vb || !ib || !pr || !P || P.k < 3) return null;
  const n = vb.numVertices, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), bi = new Uint8Array(n * 4), bw = new Float32Array(n * 4);
  const NM = new pc.Mat3(); { const m4 = M.clone().invert().transpose(); const d = m4.data, q = NM.data; q[0] = d[0]!; q[1] = d[1]!; q[2] = d[2]!; q[3] = d[4]!; q[4] = d[5]!; q[5] = d[6]!; q[6] = d[8]!; q[7] = d[9]!; q[8] = d[10]!; }
  const v = new pc.Vec3(), nv = new pc.Vec3(), gap = B.h * FIT_GAP, inn = B.h * FIT_IN;
  const used = new Uint8Array(n), IA = ib.format === pc.INDEXFORMAT_UINT32 ? Uint32Array : ib.format === pc.INDEXFORMAT_UINT16 ? Uint16Array : Uint8Array, ia = new IA(ib.lock());
  for (let t = pr.base; t < pr.base + pr.count; t++) used[ia[t]!] = 1;
  const vc = new Map<number, number>(), vx = B.h / 200, cb = new Int32Array(64), cw = new Float64Array(64);   // кубик ~1 см: вершины вещи рядом берут одни и те же веса
  const wB = new Uint8Array(n * 4), wW = new Float32Array(n * 4), wJ: number[] = []; let wn = 0;
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    M.transformPoint(v.set(P.d[i * P.k]!, P.d[i * P.k + 1]!, P.d[i * P.k + 2]!), v);
    if (N) { NM.transformVector(nv.set(N.d[i * N.k]!, N.d[i * N.k + 1]!, N.d[i * N.k + 2]!), nv); nv.normalize(); nor[i * 3] = nv.x; nor[i * 3 + 1] = nv.y; nor[i * 3 + 2] = nv.z; }
    const vk = (Math.floor(v.x / vx) + 1024) * 4194304 + (Math.floor(v.y / vx) + 1024) * 2048 + (Math.floor(v.z / vx) + 1024);
    let s0 = vc.get(vk);
    if (s0 === undefined) {   // веса костей — от ближайших точек тела, ближе — весомее
      const nk = fitNear(B, v.x, v.y, v.z); let m = 0;
      for (let q = 0; q < nk; q++) { const k = 1 / (Math.sqrt(nnD[q]!) + B.h * 0.002), W = B.w[nnI[q]!]!;
        for (let t = 0; t < W.b.length; t++) { let u = 0; while (u < m && cb[u] !== W.b[t]) u++; if (u === m) { if (m >= 64) continue; cb[m] = W.b[t]!; cw[m++] = 0; } cw[u] += W.w[t]! * k; } }
      s0 = wn; wJ.push(nk ? nnI[0]! : -1);
      for (let t = 0; t < 4; t++) { let bu = -1; for (let u = 0; u < m; u++) if (cw[u]! > 0 && (bu < 0 || cw[u]! > cw[bu]!)) bu = u; wB[wn * 4 + t] = bu < 0 ? 0 : cb[bu]!; wW[wn * 4 + t] = bu < 0 ? 0 : cw[bu]!; if (bu >= 0) cw[bu] = 0; }
      const sm = wW[wn * 4]! + wW[wn * 4 + 1]! + wW[wn * 4 + 2]! + wW[wn * 4 + 3]! || 1; for (let t = 0; t < 4; t++) wW[wn * 4 + t] /= sm; if (!nk) wW[wn * 4] = 1;
      vc.set(vk, s0); wn++;
    }
    if (s0 !== undefined) {
      for (let t = 0; t < 4; t++) { bi[i * 4 + t] = wB[s0 * 4 + t]!; bw[i * 4 + t] = wW[s0 * 4 + t]!; }
      const j = wJ[s0]!;
      if (j >= 0) { const ox = v.x - B.p[j * 3]!, oy = v.y - B.p[j * 3 + 1]!, oz = v.z - B.p[j * 3 + 2]!;
        const dn = ox * B.nr[j * 3]! + oy * B.nr[j * 3 + 1]! + oz * B.nr[j * 3 + 2]!;   // зазор от тела по его нормали
        let k = 0; if (dn > gap) k = (gap + (dn - gap) * FIT_K) - dn; else if (dn < inn) k = inn - dn;   // лишний зазор сжать, ушедшее в тело — наружу
        v.x += B.nr[j * 3]! * k; v.y += B.nr[j * 3 + 1]! * k; v.z += B.nr[j * 3 + 2]! * k; }
    } else bw[i * 4] = 1;
    pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
  }
  const idx: number[] = [];
  const flip = M.getScale(new pc.Vec3()).x * M.getScale(new pc.Vec3()).y * M.getScale(new pc.Vec3()).z < 0 || (() => { const d = M.data; return d[0]! * (d[5]! * d[10]! - d[6]! * d[9]!) - d[4]! * (d[1]! * d[10]! - d[2]! * d[9]!) + d[8]! * (d[1]! * d[6]! - d[2]! * d[5]!) < 0; })();
  for (let t = pr.base; t + 2 < pr.base + pr.count; t += 3) if (flip) idx.push(ia[t]!, ia[t + 2]!, ia[t + 1]!); else idx.push(ia[t]!, ia[t + 1]!, ia[t + 2]!);
  if (N) {   // нормали — по новой форме (сжатая вещь иначе бликует пятнами), сварка по позиции, чтобы швы UV не были видны
    const wk = new Map<number, number>(), key = new Int32Array(n), an: number[] = [], q = (x: number): number => Math.round(x * 1e4) + 50000;
    for (let i = 0; i < n; i++) { if (!used[i]) continue; const s1 = (q(pos[i * 3]!) * 100000 + q(pos[i * 3 + 1]!)) * 100000 + q(pos[i * 3 + 2]!); let k = wk.get(s1); if (k === undefined) { wk.set(s1, (k = an.length / 3)); an.push(0, 0, 0); } key[i] = k; }
    for (let t = 0; t + 2 < idx.length; t += 3) { const a0 = idx[t]!, b0 = idx[t + 1]!, c0 = idx[t + 2]!;
      const ux = pos[b0 * 3]! - pos[a0 * 3]!, uy = pos[b0 * 3 + 1]! - pos[a0 * 3 + 1]!, uz = pos[b0 * 3 + 2]! - pos[a0 * 3 + 2]!, wx = pos[c0 * 3]! - pos[a0 * 3]!, wy = pos[c0 * 3 + 1]! - pos[a0 * 3 + 1]!, wz = pos[c0 * 3 + 2]! - pos[a0 * 3 + 2]!;
      const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx; for (const vv of [a0, b0, c0]) { const k = key[vv]!; an[k * 3] += fx; an[k * 3 + 1] += fy; an[k * 3 + 2] += fz; } }
    for (let i = 0; i < n; i++) { if (!used[i]) continue; const k = key[i]!, l = Math.hypot(an[k * 3]!, an[k * 3 + 1]!, an[k * 3 + 2]!); if (l < 1e-12) continue;
      const x = an[k * 3]! / l, y = an[k * 3 + 1]! / l, z = an[k * 3 + 2]! / l; if (x * nor[i * 3]! + y * nor[i * 3 + 1]! + z * nor[i * 3 + 2]! > 0.2) { nor[i * 3] = x; nor[i * 3 + 1] = y; nor[i * 3 + 2] = z; } }
  }
  const m = new pc.Mesh(dev); m.setPositions(pos); if (N) m.setNormals(nor);
  if (U) { const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = U.d[i * U.k]!; uv[i * 2 + 1] = U.d[i * U.k + 1]!; } m.setUvs(0, uv); }
  if (T && T.k >= 3) { const tg = new Float32Array(n * 4), tv = new pc.Vec3(); for (let i = 0; i < n; i++) { M.transformVector(tv.set(T.d[i * T.k]!, T.d[i * T.k + 1]!, T.d[i * T.k + 2]!), tv); tv.normalize(); tg[i * 4] = tv.x; tg[i * 4 + 1] = tv.y; tg[i * 4 + 2] = tv.z; tg[i * 4 + 3] = (T.k > 3 ? T.d[i * T.k + 3]! : 1) * (flip ? -1 : 1); } m.setVertexStream(pc.SEMANTIC_TANGENT, tg, 4); }
  if (C && C.k >= 3) m.setColors(C.d, C.k);
  m.setVertexStream(pc.SEMANTIC_BLENDINDICES, bi, 4, pc.TYPE_UINT8); m.setVertexStream(pc.SEMANTIC_BLENDWEIGHT, bw, 4);
  m.setIndices(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)); m.update(pc.PRIMITIVE_TRIANGLES); m.skin = sk;
  return m;
}
/** Вещь e (уже посажена на кость) — в кожу тела: свои меши со скиннингом на костях облика. Не вышло — остаётся жёсткой. */
function skinFit(model: pc.Entity, e: pc.Entity): void {
  try {
    let body: pc.MeshInstance | null = null, n0 = 0;
    for (const rc of model.findComponents('render') as pc.RenderComponent[]) {
      let tg = false; for (let q: pc.GraphNode | null = rc.entity; q && q !== model; q = q.parent) if ((q.name ?? '').startsWith(TAG)) { tg = true; break; }
      if (tg) continue;   // своё надетое не в счёт — только тело облика
      for (const mi of rc.meshInstances ?? []) { const k = mi.skinInstance ? mi.mesh?.vertexBuffer?.numVertices ?? 0 : 0; if (k > n0) { n0 = k; body = mi; } }
    }
    const bs = body?.skinInstance, sk = bs?.skin, B = body ? fitBody(body) : null;
    if (!body || !bs || !sk || !B) return;
    const dev = body.mesh.device;
    for (const rc of e.findComponents('render') as pc.RenderComponent[]) {
      const ms: pc.MeshInstance[] = [];
      for (const mi of rc.meshInstances ?? []) {
        // кость, на которой сидит вещь, — её поза привязки: вершина вещи в пространстве меша тела = (кость × IBP)⁻¹ × мир вещи
        let bn: pc.GraphNode | null = mi.node, bi = -1; while (bn && (bi = bs.bones.indexOf(bn)) < 0) bn = bn.parent;
        if (!bn || bi < 0) return;
        const M = new pc.Mat4().mul2(bn.getWorldTransform(), sk.inverseBindPose[bi]!).invert().mul(mi.node.getWorldTransform());
        const key = Array.from(M.data, (x) => Math.round(x * 1e4)).join(',') + '|' + body.mesh.id;
        let byM = fitMeshC.get(mi.mesh); if (!byM) fitMeshC.set(mi.mesh, (byM = new Map()));
        let m = byM.get(key);
        if (m === undefined) { m = fitMesh(dev, mi.mesh, M, B, sk); if (m) m.incRefCount(); byM.set(key, m); }
        if (!m) return;
        const s = new pc.SkinInstance(sk); s.rootBone = bs.rootBone; s.bones = bs.bones.slice();
        const q = new pc.MeshInstance(m, mi.material); q.skinInstance = s; q.cull = true; ms.push(q);
      }
      if (!ms.length) continue;   // своя сущность со своими skinInstance (как поддоспешник), жёсткий оригинал выключен — движок не вернёт его при включении лорда
      const x = new pc.Entity(TAG + 'fit'); rc.entity.addChild(x); if (x.worldScaleSign < 0) x.setLocalScale(-1, 1, 1);   // HELMBLACK 20.11 (Дрон: «че за черные пятна»): зеркальные плечо/голенище — под зеркальным родителем движок разворачивал грани, кожа светилась изнанкой (чёрная)
      x.addComponent('render', { meshInstances: ms, castShadows: rc.castShadows, layers: rc.layers.slice() });
      rc.enabled = false;
    }
  } catch (err) { console.warn('[skinfit]', err); }
}
/** ARMBODY 24.11 (Дрон: «если одет облик, остальная броня не видна; броня видна только на облик тело героя»). */
export const armorBody = (look: string): boolean => look === 'body-m-anim' || look === 'body-f-anim';
/** Снять прежнее и надеть список на модель облика look. Модели уже должны быть загружены. */
export function mountHydraGear(models: ModelStore, model: pc.Entity, look: string, list: string[]): void {
  for (const n of ['cu', 'pl', 'pr', 'cl', 'fl', 'sl', 'fr', 'sr']) (model.findByName(TAG + n) as pc.Entity | null)?.destroy();
  for (let e = model.findByName(TAG + 'glv'); e; e = model.findByName(TAG + 'glv')) e.destroy();   // LTEQ-SLOT 19.11
  for (let e = model.findByName(TAG + 'sg'); e; e = model.findByName(TAG + 'sg')) e.destroy();   // STEEL4 19.11
  for (let e = model.findByName(TAG + 'lb'); e; e = model.findByName(TAG + 'lb')) e.destroy();   // STEEL-LIMB 19.11
  suitOff(model);   // FULLARM 19.11   // SUIT-OPT 20.11: без порчи скелета тела
  for (const rc of model.findComponents('render') as pc.RenderComponent[]) for (const mi of rc.meshInstances ?? []) { const x = mi as unknown as { __suitHid?: boolean }; if (x.__suitHid) { mi.visible = true; x.__suitHid = false; } }   // SUIT2 19.11
  if (!armorBody(look)) return;   // ARMBODY 24.11: на облике брони нет
  const gv = ltTok(list, 'glv');
  if (gv && ltStl(list, 'glv')) { const gk = armKey(list, 'glv'); if (models.has(gk)) { steelGlove(models, model, 'Left', armTint(list, 'glv'), gk); steelGlove(models, model, 'Right', armTint(list, 'glv'), gk); } }   // CHAIN5 19.11: + кольчужные   // STEEL4 19.11: латные перчатки
  else if (gv) { lthGlove(model, 'Left', gv); lthGlove(model, 'Right', gv); }
  const f = (window as unknown as { __hyFit?: typeof FIT }).__hyFit?.[look] ?? FIT[look];
  if (!f || !list.length) return;
  let skin: pc.Skin | null = null;
  for (const r of model.findComponents('render')) { for (const mi of (r as pc.RenderComponent).meshInstances ?? []) if (mi.skinInstance?.skin) { skin = mi.skinInstance.skin; break; } if (skin) break; }
  if (!skin) return;
  const bp = keyOf(list, 'breastplate'), cl = keyOf(list, 'cloak'), bt = keyOf(list, 'boots');   // VGEAR 11.11: те же узлы и посадка
  const own = (ty: string): boolean => list.includes(ty) || list.some((x) => x.startsWith('vg:' + ty + ':'));
  const bg = own('breastplate') ? 0 : ltTok(list, 'coat'), tg = own('boots') ? 0 : ltTok(list, 'boot');   // LTEQ-SLOT 19.11: кожа — перекрас
  const cuS = !own('breastplate') && ltStl(list, 'coat'), shS = ltStl(list, 'shl');   // STEEL4 19.11: стальная кираса и наплечники — свои модели
  if (cuS) { const c = f.cu, k = armFit(list, 'coat').cu, ck = armKey(list, 'coat'); if (models.has(ck)) put(models, model, skin, ck, 'cu', 'cu', 'Spine', [c[0]!, c[1]! + c[4]! * k[3]!, c[2]!, c[3]! * k[0]!, c[4]! * k[1]!, c[5]! * k[2]!, c[6] || 0], false, 0, armTint(list, 'coat')); }
  else if (bp && models.has(bp)) {
    put(models, model, skin, bp, 'cu', 'cu', 'Spine', f.cu, false, bg);
    if (!shS) { put(models, model, skin, bp, 'pl', 'pl', 'LeftShoulder', f.pl, false, bg); put(models, model, skin, bp, 'pr', 'pr', 'RightShoulder', f.pr, false, bg); }
  }
  const plK = armKey(list, 'shl'), PL = armFit(list, 'shl').pl;   // CHAIN5 19.11: + кольчужные наплечники
  if (shS && models.has(plK)) {
    const g = (q: F): F => [q[0]!, q[1]! + q[4]! * PL[1]!, q[2]!, q[3]! * PL[0]!, q[4]! * PL[0]!, q[5]! * PL[0]!, q[6] || 0, 0, PL[2]!];
    put(models, model, skin, plK, 'pl', 'pl', 'LeftShoulder', g(f.pl), false, 0, armTint(list, 'shl'));
    put(models, model, skin, plK, 'pl', 'pr', 'RightShoulder', g(f.pr), true, 0, armTint(list, 'shl'));
  }
  if (cl && f.cl && models.has(cl)) put(models, model, skin, cl, '', 'cl', 'Spine', f.cl, false);
  const btS = !own('boots') && ltStl(list, 'boot') ? armKey(list, 'boot') : bt;   // STEEL4 19.11: стальные сапоги — своя модель, без перекраса
  if (btS !== bt) { if (models.has(btS!)) for (const [n, nm, b, ff, mr] of [['ft', 'fl', 'LeftFoot', f.fl, true], ['sh', 'sl', 'LeftLeg', f.sl, true], ['ft', 'fr', 'RightFoot', f.fr, false], ['sh', 'sr', 'RightLeg', f.sr, false]] as [string, string, string, F, boolean][]) if (!ltChn(list, 'boot')) (n === 'sh' && ltLth(list, 'boot') && false) || put(models, model, skin, btS!, n, nm, b, ff, mr, 0, armTint(list, 'boot')); /* LTHR5 20.11: у кожаного сапога голенище не ставится (широкое, торчало между ног) — голень закрывает кожаный поддоспешник */ /* CHAIN21 20.11 (Дрон: «отростки», «бомж»): у кольчужного сапога голенище с ремнями и стопа-гребень не ставятся — кожаный сапог из поддоспешника */ }
  else if (bt && models.has(bt)) {
    put(models, model, skin, bt, 'ft', 'fl', 'LeftFoot', f.fl, true, tg);
    put(models, model, skin, bt, 'sh', 'sl', 'LeftLeg', f.sl, true, tg);
    put(models, model, skin, bt, 'ft', 'fr', 'RightFoot', f.fr, false, tg);
    put(models, model, skin, bt, 'sh', 'sr', 'RightLeg', f.sr, false, tg);
  }
  if (models.has('steel-boots')) for (const [pc0, b1, b2, af, ab, a1, rk] of LIMB) {   // STEEL-LIMB 19.11: щитки рук и ног к латному сету
    if (!ltStl(list, pc0) || ltChn(list, pc0) || ltLth(list, pc0) || (pc0 === 'boot' && own('boots'))) continue;   // LTHR5: у кожи щитков нет
    for (const sd of ['Left', 'Right']) {
      if (af < a1) steelLimb(models, model, skin!, sd + b1, sd + b2, af, a1, rk, sd === 'Left', false, ltStlT(list, pc0));
      steelLimb(models, model, skin!, sd + b1, sd + b2, ab, a1, rk, sd !== 'Left', true, ltStlT(list, pc0));
    }
  }
  if (CHN_TUBES && models.has('chain-boots')) for (const [pc0, b1, b2, a0, a1, rk, bk] of LIMB_CHN) {   // CHAIN20 20.11: трубы выключены — ремни голенища торчали «отростками»   // CHAIN5 19.11: кольчужные рукава и чулки
    if (!ltChn(list, pc0) || (pc0 === 'boot' && own('boots'))) continue;
    for (const sd of ['Left', 'Right']) steelLimb(models, model, skin!, sd + b1, sd + b2, a0, a1, rk, bk ? sd !== 'Left' : sd === 'Left', !!bk, ltStlT(list, pc0), 'chain-boots');   // LEGS20 20.11: bk — задняя половина
  }
  armorSuit(model, list, own('breastplate'), own('boots'));   // FULLARM 19.11: поддоспешник под латами и кольчугой
}

/** SLING-HANG 20.11 (Дрон: «праща должна висеть, она же кожаная»): праща не торчит из кулака палкой, а висит от хвата вниз (к ногам облика root),
 *  мешочком отстаёт при движении руки и покачивается. Ось модели +Y — от петли к мешочку (/root/work/sling/orient.mjs). Поворот ставится
 *  после анимации кадра; снятое оружие (destroy) само отписывается. */
export function slingHang(e: pc.Entity, root: pc.Entity): void {
  const app = pc.AppBase.getApplication();
  if (!app) return;
  const d = new pc.Vec3(), prev = new pc.Vec3(), v = new pc.Vec3(), want = new pc.Vec3(), fw = new pc.Vec3(), X = new pc.Vec3(), m = new pc.Mat4(), q = new pc.Quat();
  let first = true;
  const tick = (dt: number): void => {
    if (!e.parent || !root.parent) return;
    const down = root.up.clone().mulScalar(-1), p = e.getPosition();
    if (first || dt <= 0) { d.copy(down); prev.copy(p); first = false; }
    v.sub2(p, prev).mulScalar(1 / Math.max(dt, 1 / 120)); prev.copy(p);
    if (v.length() > 8) v.set(0, 0, 0);   // телепорт, посадка на коня — без рывка
    want.copy(down).sub(v.mulScalar(0.12));
    if (want.length() < 1e-4) want.copy(down);
    want.normalize();
    d.lerp(d, want, 1 - Math.exp(-dt * 9)).normalize();
    fw.copy(root.forward); fw.sub(d.clone().mulScalar(fw.dot(d)));
    if (fw.length() < 1e-4) fw.cross(root.right, d);
    fw.normalize(); X.cross(d, fw).normalize();
    const a = m.data;
    a[0] = X.x; a[1] = X.y; a[2] = X.z; a[4] = d.x; a[5] = d.y; a[6] = d.z; a[8] = fw.x; a[9] = fw.y; a[10] = fw.z;
    e.setRotation(q.setFromMat4(m));
  };
  app.on('update', tick);
  e.once('destroy', () => app.off('update', tick));
}
