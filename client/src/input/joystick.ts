export interface InputAxis {
  x: number;
  y: number;
}

/**
 * Управление касанием из ЛЮБОЙ точки экрана (без видимого джойстика).
 * Место первого касания = центр. Чем дальше отводишь палец от центра,
 * тем больше модуль вектора (0..1) и тем быстрее бежит герой.
 * Полная скорость достигается на расстоянии MAX_RADIUS пикселей.
 */
const MAX_RADIUS = 96; // px до полной скорости
const DEAD_ZONE = 6; // px мёртвая зона у центра

export class VirtualJoystick {
  private axis: InputAxis = { x: 0, y: 0 };
  private zone: HTMLElement;
  private pointerId: number | null = null;
  private originX = 0;
  private originY = 0;

  private onDown = (e: PointerEvent) => {
    // Не перехватываем нажатия по кнопкам/HUD/модалкам.
    const tgt = e.target as HTMLElement | null;
    if (tgt && tgt.closest('button, input, a, #hud, #lobby, #levelup, #result, #gameover, #settings-menu, #weapon-slots')) return;
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.originX = e.clientX;
    this.originY = e.clientY;
    this.axis.x = 0;
    this.axis.y = 0;
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.originX;
    const dy = e.clientY - this.originY;
    const dist = Math.hypot(dx, dy);
    if (dist <= DEAD_ZONE) {
      this.axis.x = 0;
      this.axis.y = 0;
      return;
    }
    // Модуль скорости пропорционален смещению, но не больше 1.
    const mag = Math.min(dist / MAX_RADIUS, 1);
    this.axis.x = (dx / dist) * mag;
    // Экранная ось Y направлена вниз — инвертируем, чтобы «вверх» = вперёд.
    this.axis.y = (dy / dist) * mag;
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.axis.x = 0;
    this.axis.y = 0;
  };

  constructor(zoneEl: HTMLElement) {
    this.zone = zoneEl;
    this.zone.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
  }

  getAxis(): InputAxis {
    return this.axis;
  }

  destroy(): void {
    this.zone.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    this.pointerId = null;
  }
}
