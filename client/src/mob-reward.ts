// Дрон 16.10: опыт и золото за убийство зависят только от уровня монстра — за слабых мало, за сильных больше, равномерно.
// Дрон 31.10: опыт со всех монстров снижен в 5 раз (было 200 × ур^1.3).
// Старшие (большой скелет, вожак стаи, Сурмаг) дают вдвое больше своего уровня.
export const mobXp = (lvl: number, elite = false): number => Math.round(40 * Math.pow(Math.max(1, lvl), 1.3) * (elite ? 2 : 1));
export const mobCrown = (lvl: number, elite = false): number => Math.round(3 * Math.max(1, lvl) * (elite ? 2 : 1));
