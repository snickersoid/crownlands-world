// ═══ VGEAR 11.11 (Олег: «сделай по подобию шмоток HydraNFT обычные шмотки… серого цвета; по мере заточки меняют цвет… поставь их к торговцу») ═══
// «Доспех Странника» — 12 обычных вещей (не NFT) на тех же моделях, что HydraNFT, в своих цветах заточки (модели перекрашены заранее:
// /root/work/shop-grades/vgear/tools/bake.py, assets/models/vg/vg_<тип>_<полоса>.glb, без свечения). НЕ считаются HydraNFT нигде:
// ни в hydraCount (бонусы, свечение оружия), ни в сетах, ни в проверках кошелька. Покупка — look_buy у торговцев (цена с сервера, таблица GRAM shop:vg-*),
// заточка — ALLENCH (gear_enchant) до предела me.merch.vg.max (по умолчанию +15). Включение: сервер SG_VGEAR ('' — тестерам, all — всем, off — никому).
import { sgState, WEAPONS, ARMORS, type WeaponDef, type ArmorDef } from './weapons';
import type { ModelKey } from './assets/models';
import { t } from './i18n';

export const VG_TYPES = ['crown', 'scepter', 'staff', 'shield', 'breastplate', 'cloak', 'boots', 'amulet', 'ring', 'seal', 'tome', 'aura'] as const;
export type VgType = typeof VG_TYPES[number];
/** Вещи, которые надеваются в свои слоты окна Героя (оружие и щит — обычные WEAPONS/ARMORS). */
export const VG_BODY: VgType[] = ['crown', 'breastplate', 'cloak', 'boots', 'amulet', 'ring', 'seal', 'tome', 'aura'];
/** Значки вещей (как у HydraNFT). */
export const VG_IC: Record<VgType, string> = { crown: '👑', scepter: '🪄', staff: '🦯', shield: '🛡️', breastplate: '🦺', cloak: '🧥', boots: '🥾', amulet: '📿', ring: '💍', seal: '🔏', tome: '📕', aura: '✨' };
/** Слот окна Героя (как HYDRA_DEF.slot). */
export const VG_SLOT: Record<VgType, string> = { crown: 'helm', scepter: 'weapon', staff: 'weapon', shield: 'armor', breastplate: 'hy-body', cloak: 'hy-cloak', boots: 'hy-boots', amulet: 'hy-amulet', ring: 'hy-ring', seal: 'hy-seal', tome: 'hy-tome', aura: 'hy-aura' };
/** Бонус одной вещи HydraNFT на +0 (kingdom-world.ts HYDRA_ATK_PCT / HYDRA_CARRY_PCT / HYDRA_XP_PCT) — потолок Странника. */
export const VG_HY = { a: 1, kg: 2, xp: 1 };   // Дрон 18.11: опыт HydraNFT +1% (было 2) — Странник ниже Гидры
/** Доля бонуса HydraNFT: +0 — 25%, предел — 90% (никогда не 100%). DESIGN.md §VGEAR. */
export const VG_F0 = 0.25, VG_F1 = 0.9;
export const VG_BAND_COLOR = ['#a9aeb4', '#3fbf5a', '#a35bff', '#f5e12a', '#e9eef6'];

type VgCfg = { on?: boolean; max?: number; top?: string };
const cfg = (): VgCfg => { try { const v = JSON.parse(localStorage.getItem('sg:merch') || 'null'); return (v && typeof v === 'object' && v.vg && typeof v.vg === 'object') ? v.vg : {}; } catch { return {}; } };
/** Продаётся ли игроку (флаг сервера). Купленное носится и без флага. */
export const vgOn = (): boolean => cfg().on === true;
export const vgMax = (): number => Math.max(1, Math.min(99, Math.floor(Number(cfg().max) || 15)));
/** Облик на пределе: 'silver' (решение Олега 11.11) или 'yellow' (переключатель сервера SG_VGEAR_TOP). */
export const vgTop = (): 'silver' | 'yellow' => (cfg().top === 'yellow' ? 'yellow' : 'silver');

export const vgId = (ty: string): string => 'vg-' + ty;
export const vgTyOf = (id: string): VgType | '' => { const s = String(id || ''); const ty = s.startsWith('vg-') ? s.slice(3) : ''; return (VG_TYPES as readonly string[]).includes(ty) ? ty as VgType : ''; };
/** Ключ заточки (sgGoods.ge): оружие w:, щит b:, остальное v:. */
export const vgGeKey = (ty: string): string => (ty === 'scepter' || ty === 'staff' ? 'w:' : ty === 'shield' ? 'b:' : 'v:') + vgId(ty);
export const vgLvl = (ty: string): number => { try { return Math.max(0, Math.floor(Number((sgState().sgGoods.ge || {})[vgGeKey(ty)]) || 0)); } catch { return 0; } };
/** Полоса цвета: 0 серый +0…+3, 1 зелёный +4…+6, 2 фиолетовый +7…+8, 3 жёлтый +9…, 4 серебро — на пределе. */
export const vgBand = (e: number): number => { if (e >= vgMax()) return vgTop() === 'silver' ? 4 : 3; return e >= 9 ? 3 : e >= 7 ? 2 : e >= 4 ? 1 : 0; };
const MK: Partial<Record<string, string>> = { scepter: 'wand' };   // 'wand' в имени — одноручная магия (как hydra-wand); 'staff' — двуручный посох; щит — 'shield-…'
export const vgModel = (ty: string, band = vgBand(vgLvl(ty))): ModelKey => (ty === 'shield' ? `shield-vg-${band}` : `vg-${MK[ty] || ty}-${band}`) as ModelKey;
/** Ключ модели по метке надетого 'vg:<тип>:<полоса>' (для чужого лорда). */
export const vgTokModel = (tok: string): ModelKey | null => { const p = String(tok).split(':'); return p[0] === 'vg' && p[1] && /^[0-4]$/.test(p[2] || '') ? vgModel(p[1], Number(p[2])) : null; };
export const vgName = (ty: string): string => t('sg.vg_n_' + ty);

/** Бонус вещи на заточке e (в %): доля f(e) от бонуса HydraNFT +0. */
export const vgF = (e: number): number => VG_F0 + (VG_F1 - VG_F0) * Math.min(Math.max(0, e), vgMax()) / vgMax();
const r2 = (v: number): number => Math.round(v * 100) / 100;
export const vgBonus = (e: number): { a: number; kg: number; xp: number } => { const f = vgF(e); return { a: r2(VG_HY.a * f), kg: r2(VG_HY.kg * f), xp: r2(VG_HY.xp * f) }; };

const ownedSet = (): Set<string> => { try { const v = JSON.parse(localStorage.getItem('surv:owned') || '[]'); return new Set(Array.isArray(v) ? v.map(String) : []); } catch { return new Set(); } };
export const vgOwned = (ty: string): boolean => ownedSet().has(vgId(ty));
export const vgAnyOwned = (): boolean => { const o = ownedSet(); return VG_TYPES.some((ty) => o.has(vgId(ty))); };

const EQ_KEY = 'surv:kw-vg-eq';
export const vgEqGet = (): { on: string[] } => { try { const v = JSON.parse(localStorage.getItem(EQ_KEY) || 'null'); if (v && Array.isArray(v.on)) return { on: v.on.map(String) }; } catch { /* */ } return { on: [] }; };
export const vgEqSet = (e: { on: string[] }): void => { try { localStorage.setItem(EQ_KEY, JSON.stringify({ on: e.on })); } catch { /* */ } };
/** Надетые вещи Странника (кроме оружия и щита — они в обычных слотах). */
export const vgWorn = (): VgType[] => { const on = vgEqGet().on; return VG_BODY.filter((ty) => on.includes(ty) && vgOwned(ty)); };
/** Снять вещь Странника этого типа (надели HydraNFT того же типа). */
export const vgOffTy = (ty: string): void => { const e = vgEqGet(); if (e.on.includes(ty)) vgEqSet({ on: e.on.filter((x) => x !== ty) }); };
/** Метки для 3D: нагрудник, плащ, сапоги — 'vg:<тип>:<полоса>' (entities/hydra-gear.ts). */
export const vgWornTokens = (): string[] => vgWorn().filter((ty) => ty === 'breastplate' || ty === 'cloak' || ty === 'boots').map((ty) => `vg:${ty}:${vgBand(vgLvl(ty))}`);
/** Венец Странника на голове: ключ модели или null. */
export const vgCrownModel = (): ModelKey | null => (vgWorn().includes('crown') ? vgModel('crown') : null);
export const vgCrownTok = (): string | null => (vgWorn().includes('crown') ? `vg:crown:${vgBand(vgLvl('crown'))}` : null);

// бонус надетого — kingdom-world.ts geCalc считает раз в секунду и кладёт сюда; ноша работников и опыт читают отсюда (как HydraNFT)
let live = { kg: 0, xp: 0 };
export const vgLiveSet = (kg: number, xp: number): void => { live = { kg, xp }; };
export const vgLive = (): { kg: number; xp: number } => live;

/** Рамка в сумке: 5 — серебро на пределе (у прочих вещей рамки 1…4 как были). */
export const vgRr = (key: string, e: number): number => (key.includes(':vg-') && vgBand(e) === 4 ? 5 : 0);

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const vgBandName = (b: number): string => t('sg.vg_b' + b);
export const vgBonTxt = (e: number): string => { const b = vgBonus(e); return t('sg.vg_bon', { a: String(b.a), k: String(b.kg), x: String(b.xp) }); };
/** Строка для подсказки в сумке. */
export const vgTip = (_ty: string, e: number): string => `${vgBandName(vgBand(e))} · +${e}/${vgMax()} · ${vgBonTxt(e)}`;
/** Описание (карточка в лавке): что даёт на +0 и на пределе. */
export const vgBlurb = (_ty?: string): string => `${t('sg.vg_d', { m: String(vgMax()) })} ${vgBonTxt(0)} → +${vgMax()}: ${vgBonTxt(vgMax())}`;
/** Карточка вещи в окне Героя: цвет заточки, уровень, бонус сейчас и на пределе, сравнение с HydraNFT. */
export const vgBoxHtml = (ty: string, on: boolean): string => {
  const e = vgLvl(ty), m = vgMax(), b = vgBand(e), nx = e >= m ? 0 : e < 4 ? 4 : e < 7 ? 7 : e < 9 ? 9 : m;
  const nb = nx ? vgBand(nx) : -1;
  return `<div class="hf-det"><p class="hf-bon"><b style="color:${VG_BAND_COLOR[b]}">● ${esc(vgBandName(b))}</b> · ✨ +${e}/${m}${on ? '' : ' · ' + esc(t('sg.vg_wear'))}</p>`
    + `<p class="hf-bon">${esc(vgBonTxt(e))}</p>`
    + (nx ? `<p class="hf-soon">${esc(t('sg.vg_next', { c: vgBandName(nb), n: String(nx) }))}</p>` : `<p class="hf-soon">${esc(t('sg.vg_maxed'))}</p>`)
    + `<p class="hf-soon">${esc(t('sg.vg_cmp'))}</p></div>`;
};

// оружие и щит Странника — обычные вещи каталога (модель зависит от заточки: свойство-геттер)
const wpn = (ty: 'scepter' | 'staff'): WeaponDef => ({
  id: vgId(ty), get name() { return vgName(ty); }, icon: VG_IC[ty], get model() { return vgModel(ty); }, classId: 'mage', get className() { return t('w.cls-mage'); },
  get blurb() { return vgBlurb(ty); },
} as WeaponDef);
if (!WEAPONS.some((x) => x.id === 'vg-scepter')) WEAPONS.push(wpn('scepter'), wpn('staff'));
if (!ARMORS.some((x) => x.id === 'vg-shield')) ARMORS.push({
  id: 'vg-shield', get name() { return vgName('shield'); }, icon: VG_IC.shield, get model() { return vgModel('shield'); }, classId: 'any', get className() { return t('w.cls-any'); },
  get blurb() { return vgBlurb('shield'); }, anyClass: true, back: true,
} as ArmorDef);
