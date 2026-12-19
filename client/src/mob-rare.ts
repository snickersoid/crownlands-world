// MOB-RARE 10.12.2026 (Дрон): редкость зверей (волки, олени, вожаки, медведи — днём и ночью).
// 40% обычные, 60% редкие: «Редкий» ×3 (50%), «Эпический» ×6 (7%), «Легендарный» ×10 (3%).
// RARE-SHARE 14.12.2026 (Дрон: «с 3 звёздами очень мало, с 2 чуть чуть больше, с 1 звездой много, обычных не менять»): было 30/20/10, стало 50/7/3. Обычные (40%) и множители ×3/×6/×10 не менялись.
// Во столько же раз у зверя больше жизней и сильнее удар, во столько же раз больше золота и шкур в теле.
// Общие звери (ключ 'w'+сид): редкость от сида — у всех игроков одна и та же, сервер считает так же (rareTier в mp-server/crown-econ.mjs) и поднимает потолок добычи.
export const RARE_K = [1, 3, 6, 10] as const;
export const RARE_SC = [1, 1.12, 1.24, 1.38] as const;   // зверь крупнее — видно издалека
const RARE_P = [0.4, 0.9, 0.97];                         // доли: до 0,4 — обычный, до 0,9 — редкий, до 0,97 — эпический, дальше — легендарный   // RARE-SHARE 14.12
const tierOf = (u: number): number => (u < RARE_P[0]! ? 0 : u < RARE_P[1]! ? 1 : u < RARE_P[2]! ? 2 : 3);
/** Редкость по сиду (то же число в crown-econ.mjs rareTier — менять только вместе). */
export const rareTier = (seed: number): number => {
  let h = Math.imul((seed >>> 0) ^ 0x5bd1e995, 0x2c1b3c6d);
  h ^= h >>> 15; h = Math.imul(h, 0x297a2d39); h ^= h >>> 13;
  return tierOf((h >>> 0) / 4294967296);
};
/** Редкость для зверя без общего сида (медведи — у каждого игрока свои). */
export const rareRoll = (): number => tierOf(Math.random());
const NAMES: Record<'ru' | 'en', string[]> = {
  ru: ['', '★ Редкий', '★★ Эпический', '★★★ Легендарный'],
  en: ['', '★ Rare', '★★ Epic', '★★★ Legendary'],
};
export const RARE_COL = ['', '#4fd1ff', '#c77dff', '#ffb02e'];
// RARE-SKILL 10.12.2026 (Дрон: «добавь скилов редким животным, чем больше звёзд, тем сложнее убить»).
// ★ 🛡 Толстая шкура: урон по зверю −15%. ★★ 🛡 −25% и 💨 Уворот 10%. ★★★ 🛡 −35%, 💨 Уворот 20% и 🔥 Ярость: на последней трети жизней бьёт ×1,5 и не шатается от ударов.
export const RARE_ARM = [0, 0.15, 0.25, 0.35] as const;
export const RARE_DODGE = [0, 0, 0.1, 0.2] as const;
export const RARE_RAGE_HP = 1 / 3, RARE_RAGE_K = 1.5;
/** Урон по редкому зверю после «Толстой шкуры». */
export const rareArmDmg = (tier: number, dmg: number): number => (tier > 0 && dmg > 0 ? Math.max(1, Math.round(dmg * (1 - (RARE_ARM[tier] ?? 0)))) : dmg);
/** «Уворот»: удар прошёл мимо. */
export const rareDodge = (tier: number): boolean => Math.random() < (RARE_DODGE[tier] ?? 0);
/** «Ярость» легендарного зверя: на последней трети жизней. */
export const rareRage = (tier: number, hpK: number): boolean => tier >= 3 && hpK > 0 && hpK < RARE_RAGE_HP;
const skillsTxt = (tier: number): string => (tier > 0 ? `🛡−${Math.round((RARE_ARM[tier] ?? 0) * 100)}%` + (RARE_DODGE[tier] ? ` 💨${Math.round(RARE_DODGE[tier]! * 100)}%` : '') + (tier >= 3 ? ' 🔥' : '') : '');
export const rareName = (tier: number, ru: boolean): string => (NAMES[ru ? 'ru' : 'en'][tier] ?? '');
/** Строка над именем зверя: «★★ Эпический ×6». Пусто у обычного. */
export const rareTagHtml = (tier: number, ru: boolean): string => tier > 0
  ? `<div style="font:900 11px system-ui,sans-serif;color:${RARE_COL[tier]};text-align:center;text-shadow:0 1px 3px #000,0 0 6px ${RARE_COL[tier]}">${rareName(tier, ru)} ×${RARE_K[tier]} · ${skillsTxt(tier)}</div>`   // RARE-SKILL 10.12: навыки рядом со звёздами
  : '';
