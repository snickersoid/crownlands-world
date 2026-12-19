// RANK-Q 17.12.2026 (Дрон): боевые звания. Новичок носит сорт I, Боец — до II, Ветеран — до III, Воин — IV только обычные,
// Рыцарь — IV и эксклюзивы ✨. Звание = сколько квестов rk_1…rk_4 пройдено подряд (сервер квестов, mp-server/quests.mjs).
// Звание ставит environment/quests.ts по ответу /q/state; до ответа (-1) проверка не мешает надевать.
export const RANK_Q = ['rk_1', 'rk_2', 'rk_3', 'rk_4'];
export const RANK_RU = ['Новичок', 'Боец', 'Ветеран', 'Воин', 'Рыцарь'];
let R = -1;
export const rankGet = (): number => R;
export const rankSet = (n: number): void => { R = n; };
/** Какое звание нужно, чтобы носить вещь сорта t (1…4); ex > 0 — эксклюзив ✨. */
export const rankNeed = (t: number, ex: number): number => (t <= 1 ? 0 : t === 2 ? 1 : t === 3 ? 2 : ex > 0 ? 4 : 3);
/** '' — звания хватает (или звание ещё не пришло с сервера), иначе причина для тоста. */
export function rankLock(t: number, ex: number): string {
  if (R < 0) return '';
  const need = rankNeed(t, ex);
  if (R >= need) return '';
  return `нужно звание «${RANK_RU[need]}», у тебя «${RANK_RU[Math.min(4, R)]}». Звание дают квесты «Боевые звания» в журнале`;
}
