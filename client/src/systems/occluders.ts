import * as pc from 'playcanvas';

interface Occ {
  mats: pc.StandardMaterial[];
  pos: pc.Vec3;
  radius: number;
  opacity: number;
  wasOpaque: boolean;
}

/**
 * Делает объекты между камерой и героем полупрозрачными, чтобы героя всегда
 * было видно (классический приём для top-down: fade occluders). Материалы
 * клонируются при регистрации — прозрачность одного дерева не задевает другие.
 */
export class Occluders {
  private list: Occ[] = [];
  private readonly fadedOpacity = 0.26;

  register(entity: pc.Entity, pos: pc.Vec3, radius: number, tint?: pc.Color): void {
    const mats: pc.StandardMaterial[] = [];
    entity.findComponents('render').forEach((c) => {
      const r = c as pc.RenderComponent;
      if (!r.meshInstances) return;
      for (const mi of r.meshInstances) {
        const orig = mi.material as pc.StandardMaterial | null;
        if (!orig) continue;
        const clone = orig.clone();
        if (tint) {
          clone.diffuse.set(clone.diffuse.r * tint.r, clone.diffuse.g * tint.g, clone.diffuse.b * tint.b);
        }
        mi.material = clone;
        mats.push(clone);
      }
    });
    if (mats.length) {
      this.list.push({ mats, pos: pos.clone(), radius, opacity: 1, wasOpaque: true });
    }
  }

  update(dt: number, camPos: pc.Vec3, heroPos: pc.Vec3): void {
    const ax = heroPos.x - camPos.x;
    const az = heroPos.z - camPos.z;
    const len2 = ax * ax + az * az || 1e-6;
    const k = Math.min(1, dt * 9);

    for (const o of this.list) {
      const bx = o.pos.x - camPos.x;
      const bz = o.pos.z - camPos.z;
      const t = (ax * bx + az * bz) / len2;

      let occluding = false;
      if (t > 0.04 && t < 0.99) {
        const cx = camPos.x + ax * t;
        const cz = camPos.z + az * t;
        const d = Math.hypot(o.pos.x - cx, o.pos.z - cz);
        occluding = d < o.radius + 1.3;
      }

      const target = occluding ? this.fadedOpacity : 1.0;
      o.opacity += (target - o.opacity) * k;

      const opaque = o.opacity > 0.985;
      if (opaque) {
        // Вернуть в непрозрачный режим только один раз при переходе.
        if (!o.wasOpaque) {
          for (const m of o.mats) {
            m.blendType = pc.BLEND_NONE;
            m.opacity = 1;
            m.update();
          }
          o.wasOpaque = true;
        }
      } else {
        for (const m of o.mats) {
          m.blendType = pc.BLEND_NORMAL;
          m.opacity = o.opacity;
          m.depthWrite = true;
          m.update();
        }
        o.wasOpaque = false;
      }
    }
  }
}
