// Важность умений (Дрон 10.10 (7)) — ОБЩЕЕ ПРАВИЛО для всех умений, что есть и что будут (облики, питомцы, оружие…):
//   gold   — боевые, влияют на исход PvP (самые важные);
//   silver — повышают добычу;
//   copper — всё остальное.
// Ранг задаёт цвет умения в окнах и шанс выпадения: чем важнее, тем реже. Новому умению ранг обязателен.
export type SkillRank = 'gold' | 'silver' | 'copper';
export const SKILL_RANKS: SkillRank[] = ['gold', 'silver', 'copper'];
export const SKILL_RANK_COLOR: Record<SkillRank, string> = { gold: '#ffcf4a', silver: '#d5dde8', copper: '#d98a52' };
/** Шанс ранга на одно выпадающее умение, % (числа мои). */
export const SKILL_RANK_W: Record<SkillRank, number> = { gold: 15, silver: 30, copper: 55 };
/** Случайные n разных умений: сперва по шансу выпадает ранг, затем равновероятно умение этого ранга из ещё не выпавших. */
export const rollByRank = <T extends string>(rank: Record<T, SkillRank>, n: number): T[] => {
  const left = Object.keys(rank) as T[], out: T[] = [];
  while (out.length < n && left.length) {
    const has = SKILL_RANKS.filter((r) => left.some((id) => rank[id] === r));
    let x = Math.random() * has.reduce((s, r) => s + SKILL_RANK_W[r], 0), pick = has[has.length - 1]!;
    for (const r of has) { x -= SKILL_RANK_W[r]; if (x < 0) { pick = r; break; } }
    const of = left.filter((id) => rank[id] === pick), id = of[Math.floor(Math.random() * of.length)]!;
    out.push(id); left.splice(left.indexOf(id), 1);
  }
  return out;
};
