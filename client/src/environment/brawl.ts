import type * as pc from 'playcanvas';

/**
 * Олег 21.10: твари дерутся между собой — все против всех. Каждый вид (медведи, волки и олени, мокрицы…) держит
 * здесь своих живых бойцов поблизости от лорда; охотник ищет соседа другого вида и бьёт его через hurt().
 * Слабый, пропустив несколько ударов подряд, отступает (Grudge.flee). Награды лорду за такие смерти нет.
 */
export interface Fighter {
  /** Вид: свои своих не трогают (медведи — исключение: дерутся за участок, см. bears.ts). */
  kind: string;
  lvl: number;
  /** Точка на шаре (единичный вектор). */
  dir(): pc.Vec3;
  alive(): boolean;
  /** Доля жизни 0..1. */
  hpK(): number;
  /** Радиус тела, м. */
  r: number;
  /** Добыча (олень) — не огрызается, только убегает. */
  prey?: boolean;
  /** Удар от другой твари: atk — сила удара. Возвращает нанесённый урон. */
  hurt(atk: number, from: Fighter): number;
}

const all = new Set<Fighter>();
const arc = (a: pc.Vec3, b: pc.Vec3, R: number): number => Math.acos(Math.max(-1, Math.min(1, a.dot(b)))) * R;

export const Brawl = {
  add(f: Fighter): void { all.add(f); },
  del(f: Fighter): void { all.delete(f); },
  /** Ближайший живой чужак в радиусе maxM (м) от точки d; ok — дополнительный отбор. */
  near(me: Fighter, d: pc.Vec3, maxM: number, R: number, ok?: (f: Fighter) => boolean): Fighter | null {
    let best: Fighter | null = null, bd = maxM;
    for (const f of all) {
      if (f === me || !f.alive() || (ok && !ok(f))) continue;
      const x = arc(d, f.dir(), R);
      if (x < bd) { bd = x; best = f; }
    }
    return best;
  },
  list(): Fighter[] { return [...all]; },
};

/** Память о полученных ударах: решает, когда слабому пора отступать. */
export class Grudge {
  private hits: { t: number; from: Fighter }[] = [];
  /** Последний, кто бил. */
  from: Fighter | null = null;
  note(from: Fighter): void {
    const now = performance.now() / 1000;
    this.hits.push({ t: now, from });
    this.hits = this.hits.filter((h) => now - h.t < 12);
    this.from = from;
  }
  clear(): void { this.hits = []; this.from = null; }
  /** Отступать: за 12 с пропустил n ударов и он слабее обидчика (уровнем или уже изранен). */
  flee(me: Fighter, n = 3): boolean {
    const f = this.from;
    if (!f || this.hits.length < n) return false;
    return me.lvl < f.lvl || me.hpK() < 0.4 || me.hpK() < f.hpK() * 0.6;
  }
}
