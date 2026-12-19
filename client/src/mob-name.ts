// MOB-NAME 08.12.2026 (Дрон ← Sherkhan_FG): над зверем — его название и число уровня без «ур.»: «Волк 23».
// Звезда — сложность зверя при том же уровне (обычно звери из заданий): поле star у моба, 1 → «Волк 23*», 2 → «Волк 23**».
export const mobName = (name: string, lvl: number | string, mob?: object | null): string => {
  const st = Math.min(5, Math.max(0, Math.floor(Number((mob as { star?: number } | null | undefined)?.star) || 0)));
  return `${name} ${lvl}${'*'.repeat(st)}`;
};
