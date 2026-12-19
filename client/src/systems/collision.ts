import * as pc from 'playcanvas';
import type { Obstacle } from '../environment/scenery';

/**
 * Выталкивает позицию из любого пересекающегося obstacle на плоскости XZ.
 * Несколько итераций — на случай если выталкивание из одного obstacle загоняет в другой.
 * Меняет pos in-place (для экономии аллокаций).
 */
export function resolveObstacleCollisions(
  pos: pc.Vec3,
  entityRadius: number,
  obstacles: Obstacle[],
  iterations = 2,
): void {
  for (let it = 0; it < iterations; it++) {
    let pushed = false;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i]!;
      const dx = pos.x - o.pos.x;
      const dz = pos.z - o.pos.z;
      const minDist = o.radius + entityRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minDist * minDist) continue;

      const dist = Math.sqrt(distSq);
      if (dist < 0.0001) {
        pos.x = o.pos.x + minDist;
        pos.z = o.pos.z;
      } else {
        const push = (minDist - dist) / dist;
        pos.x += dx * push;
        pos.z += dz * push;
      }
      pushed = true;
    }
    if (!pushed) break;
  }
}
