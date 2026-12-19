// ════════════════════════════════════════════════════════════════════════════════════════════════════
//  RESLAW — ЗАКОН РЕСУРСОВ МИРА. Дрон 20.11.2026: «Ничего нельзя переработать, если нет второго ресурса.
//  Ресурсы не рисуются из воздуха. Только добыча, только переработка. Запиши в самые глубокие недра кода,
//  чтобы никогда не забывать».
//
//  1. Ресурс появляется только двумя путями: ДОБЫЧА (месторождение, лес, охота, рыбалка, дроп, клад)
//     или ПЕРЕРАБОТКА / КРАФТ (из одного ресурса делается другой).
//  2. Переработка и крафт без входного ресурса ничего не дают. Нет того, ИЗ ЧЕГО делается, — не делается.
//  3. Порядок всегда один: проверить, что вход есть целиком → списать вход → убедиться, что он реально
//     списался с того же хранилища (не с копии!) → только потом выдать выход. Не списалось — выхода нет,
//     уже списанное возвращается.
//  4. Любая новая переработка, рецепт, крафт, обмен «одно в другое» списывает вход ТОЛЬКО через lawTake /
//     lawTakeAll. Обходить нельзя. Нарушение пишется в журнал surv:kw-reslaw (последние 30) и в консоль.
//  Случай, из-за которого закон написан: AUTOINV 20.11 — самопереработка списывала брёвна с копии склада,
//  доски прибавлялись, брёвна не убавлялись.
// ════════════════════════════════════════════════════════════════════════════════════════════════════

export interface LawIn { what: string; n: number; have: () => number; take: () => void; back?: (n: number) => void }

const LAW_LOG = 'surv:kw-reslaw';

function lawBreach(what: string, msg: string): void {
  try { console.warn('[RESLAW]', what, msg); } catch { /* */ }
  try {
    const L = JSON.parse(localStorage.getItem(LAW_LOG) || '[]') as unknown[];
    const a = Array.isArray(L) ? L : [];
    a.push({ ts: Date.now(), what, msg });
    localStorage.setItem(LAW_LOG, JSON.stringify(a.slice(-30)));
  } catch { /* */ }
}

/** Списать один вход по закону. true — вход списан целиком, можно выдавать выход; false — выход выдавать НЕЛЬЗЯ. */
export function lawTake(what: string, n: number, have: () => number, take: () => void, back?: (n: number) => void): boolean {
  return lawTakeAll([{ what, n, have, take, back }]);
}

/** Списать все входы рецепта разом: сначала проверка всех, потом списание; хоть один не списался — всё уже
 *  списанное возвращается (back), выход выдавать НЕЛЬЗЯ. */
export function lawTakeAll(list: LawIn[]): boolean {
  const need = list.filter((x) => x.n > 0);
  for (const x of list) if (!Number.isFinite(x.n) || x.n < 0) { lawBreach(x.what, `плохое количество ${x.n}`); return false; }
  for (const x of need) {
    const h = Number(x.have()) || 0;
    if (h < x.n) { lawBreach(x.what, `нет входа: нужно ${x.n}, есть ${h}`); return false; }
  }
  const done: { x: LawIn; got: number }[] = [];
  for (const x of need) {
    const h0 = Number(x.have()) || 0;
    x.take();
    const got = h0 - (Number(x.have()) || 0);
    done.push({ x, got });
    if (got < x.n - 1e-6) {
      lawBreach(x.what, `вход не списался: нужно ${x.n}, списано ${got}`);
      for (const d of done) if (d.got > 0) d.x.back?.(d.got);
      return false;
    }
  }
  return true;
}
