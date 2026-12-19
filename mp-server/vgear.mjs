// ═══ VGEAR 11.11 (Олег): «Доспех Странника» — 12 обычных вещей (не NFT) на моделях HydraNFT, цвет по заточке. DESIGN.md §VGEAR ═══
// НЕ HydraNFT: в hydra-items, hyOf/hyBag, сеты, бонусы и списки держателей не попадают. Продаются у торговцев (look_buy, цена — таблица GRAM shop:vg-*),
// точатся ALLENCH (gear_enchant) до предела SG_VGEAR_MAX.
// Включение (env lands-world-mp): SG_VGEAR не задан — только тестерам (SG_VGEAR_TESTERS, по умолчанию трое), SG_VGEAR=all — всем, SG_VGEAR=off — никому.
// Купленное остаётся у игрока и при off (носится и точится), не продаётся только новое.
export const VG_TYPES = ['crown', 'scepter', 'staff', 'shield', 'breastplate', 'cloak', 'boots', 'amulet', 'ring', 'seal', 'tome', 'aura'];
export const VG_IDS = new Set(VG_TYPES.map((t) => 'vg-' + t));
/** У Оружейника Гордея: оружие и щит; остальное — у Портнихи Златы. */
export const VG_ARMS = new Set(['vg-scepter', 'vg-staff', 'vg-shield']);
const TESTERS_DEF = '<ADMIN_TG_ID>,<ADMIN_TG_ID>,446223925';   // Алексей, Олег, Дрон
export const vgMode = () => String(process.env.SG_VGEAR || '').trim().toLowerCase();
export function vgOn(id) {
  const m = vgMode(); if (m === 'off') return false; if (m === 'all') return true;
  return String(process.env.SG_VGEAR_TESTERS || TESTERS_DEF).split(',').map((s) => s.trim()).filter(Boolean).includes(String(id));
}
/** Предел заточки вещей Странника (по умолчанию +15; на пределе — облик «серебро»). */
export const vgMax = () => { const n = Math.floor(Number(process.env.SG_VGEAR_MAX) || 15); return Math.max(1, Math.min(99, n)); };
/** Облик на пределе: silver (решение Олега 11.11) или yellow. */
export const vgTop = () => (String(process.env.SG_VGEAR_TOP || '').trim().toLowerCase() === 'yellow' ? 'yellow' : 'silver');
export const vgView = (id) => ({ on: vgOn(id), max: vgMax(), top: vgTop() });
/** Ключ заточки вещи Странника: w:vg-scepter, w:vg-staff, b:vg-shield, v:vg-<тип>. */
export const vgKeyId = (key) => { const m = /^[wbv]:(vg-[a-z]+)$/.exec(String(key || '')); return m && VG_IDS.has(m[1]) ? m[1] : null; };
/** Куплена ли вещь: у торговца (p.merch.looks) или в профиле (surv:owned). */
export function vgOwns(p, id, ownedOf) {
  if (p && p.merch && p.merch.looks && p.merch.looks[id]) return true;
  try { const o = ownedOf ? ownedOf(p.id) : null; return !!(o && o.has && o.has(id)); } catch (_) { return false; }
}
