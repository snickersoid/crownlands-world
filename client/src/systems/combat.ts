import * as pc from 'playcanvas';

/**
 * Минимальный интерфейс цели для автоатаки. Ему удовлетворяет и Enemy (монстры),
 * и Bot (другие «игроки» в режиме 1) — так меч/выстрел бьёт и тех, и других.
 */
export interface CombatTarget {
  alive: boolean;
  entity: pc.Entity;
  takeDamage(dmg: number, now: number): void;
  applyKnockback(nx: number, nz: number, force: number): void;
}

/**
 * Melee-замах рыцаря по конусу.
 * Логика:
 *   1. Каждые `interval` сек ищем ближайшего врага в радиусе `range`.
 *   2. Если есть — поворачиваемся к нему (через onSwingStart колбэк, который заставит Player смотреть в эту сторону)
 *      и помечаем "сейчас идёт замах" (через onSwingStart с длительностью attackAnimDuration).
 *   3. Через `damageDelay` секунд (момент пика анимации удара) — наносим урон ВСЕМ врагам в конусе:
 *      угол ±`coneHalfAngle` от направления взгляда, радиус `range`.
 *   4. Возвращаем true если в этом тике произошло точное попадание (для звука).
 */
export class AutoAttack {
  /** радиус поиска цели и попадания */
  range = 2.6;
  /** половина угла конуса в градусах (общий угол = 2 * coneHalfAngle) */
  coneHalfAngle = 60;
  /** урон по каждому врагу в конусе */
  damage = 18;
  /** интервал между ударами, сек */
  interval = 0.7;
  /** через сколько секунд после старта замаха происходит "приземление" удара */
  damageDelay = 0.2;
  /** сколько длится сама анимация (для блокировки следующего удара) */
  attackAnimDuration = 0.55;

  private cooldown = 0;
  /** оставшееся время до приземления текущего удара (отрицательное = удар уже нанесён или нет активного замаха) */
  private pendingHitIn = -1;
  /** направление взгляда героя в момент старта замаха (радианы) — чтобы конус не следовал за поворотом */
  private swingYaw = 0;

  /** шанс крита и множитель урона */
  critChance = 0.22;
  critMult = 2.2;
  /** сила отбрасывания врага при ударе */
  knockback = 5;

  /** callback в Player: «я начал замах, повернись к (x,z), играй анимацию attack длительностью d сек».
   *  aimY — высота цели над землёй (лучник по летящему дракону поднимает лук вверх). */
  onSwingStart?: (targetX: number, targetZ: number, duration: number, aimY?: number) => void;
  /** callback в Player: «я закончил/прервал замах, возвращайся к idle/walk» */
  onSwingEnd?: () => void;
  /** callback на каждое попадание: цель, урон, крит, мировая позиция цели */
  onHit?: (enemy: CombatTarget, dmg: number, crit: boolean, pos: pc.Vec3) => void;

  constructor(_app: pc.Application) {
    /* app не нужен в melee-варианте, аргумент сохранён для обратной совместимости вызовов */
  }

  /** @returns true если в этом тике был фактически нанесён урон хоть одному врагу. */
  update(dt: number, heroPos: pc.Vec3, enemies: CombatTarget[], now: number): boolean {
    this.cooldown -= dt;

    let hitSomething = false;

    if (this.pendingHitIn > 0) {
      this.pendingHitIn -= dt;
      if (this.pendingHitIn <= 0) {
        hitSomething = this.applyConeDamage(heroPos, enemies, now);
        this.pendingHitIn = -1;
      }
    }

    if (this.cooldown > 0) return hitSomething;
    if (this.pendingHitIn > 0) return hitSomething;

    const target = this.findClosest(heroPos, enemies);
    if (!target) return hitSomething;

    const tp = target.entity.getPosition();
    const dx = tp.x - heroPos.x;
    const dz = tp.z - heroPos.z;
    this.swingYaw = Math.atan2(dx, dz);

    this.pendingHitIn = this.damageDelay;
    this.cooldown = this.interval;

    // Летящий враг (дракон) сообщает свою высоту через flyAltitude — лучник целится вверх.
    const aimY = (target as unknown as { flyAltitude?: number }).flyAltitude ?? 0;
    this.onSwingStart?.(tp.x, tp.z, this.attackAnimDuration, aimY);

    return hitSomething;
  }

  private findClosest(heroPos: pc.Vec3, enemies: CombatTarget[]): CombatTarget | null {
    let closest: CombatTarget | null = null;
    let bestDist = this.range * this.range;
    for (const e of enemies) {
      if (!e.alive) continue;
      const p = e.entity.getPosition();
      const dx = p.x - heroPos.x;
      const dz = p.z - heroPos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDist) {
        bestDist = d2;
        closest = e;
      }
    }
    return closest;
  }

  private applyConeDamage(heroPos: pc.Vec3, enemies: CombatTarget[], now: number): boolean {
    const coneCos = Math.cos((this.coneHalfAngle * Math.PI) / 180);
    const dirX = Math.sin(this.swingYaw);
    const dirZ = Math.cos(this.swingYaw);

    let any = false;
    for (const e of enemies) {
      if (!e.alive) continue;
      const p = e.entity.getPosition();
      const dx = p.x - heroPos.x;
      const dz = p.z - heroPos.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > this.range * this.range) continue;

      const dist = Math.sqrt(dist2);
      const inCone = dist < 0.001 || (dx * dirX + dz * dirZ) / dist >= coneCos;
      if (!inCone) continue;

      const crit = Math.random() < this.critChance;
      const dmg = this.damage * (crit ? this.critMult : 1);
      e.takeDamage(dmg, now);
      // Отбрасываем от героя (по направлению удара, если враг ровно на герое).
      const nx = dist < 0.001 ? dirX : dx / dist;
      const nz = dist < 0.001 ? dirZ : dz / dist;
      e.applyKnockback(nx, nz, this.knockback * (crit ? 1.5 : 1));
      this.onHit?.(e, dmg, crit, p);
      any = true;
    }
    return any;
  }

  reset(): void {
    this.cooldown = 0;
    this.pendingHitIn = -1;
    this.onSwingEnd?.();
  }
}
