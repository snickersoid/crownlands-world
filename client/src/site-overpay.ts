// LTHP-PRICE 06.12.2026 (Дрон ← Дмитрий👑 М: «И тут ты вроде хотел убавить, вдруг забыл)»): цена улучшения Скорняжной 2…5 ур. снижена.
// Если в кружке не начатой постройки (KingdomWorld.est.bs[id].pd) уже внесено больше цены кружка, лишнее при старте стройки
// возвращается на склад квадрата (KingdomWorld.estSiteGiveBack). Здесь только расчёт — чистая функция, тест /root/work/upcost/test-overpay.mjs.
/** Что внесено сверх цены кружка: [ресурс, сколько лишнего] — по всем ресурсам цены и внесённого (ресурс, которого в цене больше нет, возвращается целиком). Золото не считает (у золота свой учёт). */
export const siteOverpaid = (pd: unknown, cost: unknown): [string, number][] => {
  const out: [string, number][] = [];
  const p = pd && typeof pd === 'object' ? (pd as Record<string, unknown>) : {};
  const c = cost && typeof cost === 'object' ? (cost as Record<string, unknown>) : {};
  for (const k of new Set([...Object.keys(c), ...Object.keys(p)])) {
    if (k === 'crown') continue;
    const ex = Math.floor(Number(p[k]) || 0) - Math.floor(Number(c[k]) || 0);
    if (ex > 0) out.push([k, ex]);
  }
  return out;
};
