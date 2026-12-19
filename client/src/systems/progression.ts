/**
 * Управление XP и уровнем героя.
 * Формула опыта на следующий уровень: 5 + level*3 + level*level*0.5
 * (level 1→5, 2→8, 3→12, 4→17, 5→23 ...)
 */
export class Progression {
  level = 1;
  xp = 0;
  xpToNext = 5;
  xpMultiplier = 1;
  /** Сколько уровней пока ожидает применения (если игрок захватил несколько гемов одновременно). */
  pendingLevelUps = 0;

  /** @returns true если уровень повышен (минимум один). */
  addXp(amount: number): boolean {
    const gained = amount * this.xpMultiplier;
    this.xp += gained;
    let leveled = false;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.pendingLevelUps += 1;
      this.xpToNext = this.computeXpToNext(this.level);
      leveled = true;
    }
    return leveled;
  }

  consumePendingLevelUp(): boolean {
    if (this.pendingLevelUps <= 0) return false;
    this.pendingLevelUps -= 1;
    return true;
  }

  reset(): void {
    this.level = 1;
    this.xp = 0;
    this.xpToNext = this.computeXpToNext(1);
    this.xpMultiplier = 1;
    this.pendingLevelUps = 0;
  }

  private computeXpToNext(level: number): number {
    return Math.floor(5 + level * 3 + level * level * 0.5);
  }
}
