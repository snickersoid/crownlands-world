export interface InputAxis {
  x: number;
  y: number;
}

/**
 * Видимый джойстик с базой и «шляпкой», привязанный к зоне (например, левый или
 * правый нижний угол экрана). Захватывает свой pointerId, поэтому два таких
 * джойстика работают одновременно (мультитач): левый рулит движением, правый —
 * поворотом персонажа. База стоит в центре зоны, шляпка тянется в пределах radius.
 */
export class PadJoystick {
  private axis: InputAxis = { x: 0, y: 0 };
  private zone: HTMLElement;
  private knob: HTMLElement;
  private pointerId: number | null = null;
  private cx = 0;
  private cy = 0;
  private radius: number;

  private onDown = (e: PointerEvent) => {
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    const r = this.zone.getBoundingClientRect();
    this.cx = r.left + r.width / 2;
    this.cy = r.top + r.height / 2;
    this.zone.classList.add('active');
    this.move(e.clientX, e.clientY);
    e.preventDefault();
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.move(e.clientX, e.clientY);
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.axis.x = 0;
    this.axis.y = 0;
    this.knob.style.transform = 'translate(-50%,-50%)';
    this.zone.classList.remove('active');
  };

  private move(px: number, py: number): void {
    let dx = px - this.cx;
    let dy = py - this.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > this.radius) {
      dx = (dx / dist) * this.radius;
      dy = (dy / dist) * this.radius;
    }
    this.axis.x = dx / this.radius;
    this.axis.y = dy / this.radius;
    this.knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
  }

  constructor(zoneEl: HTMLElement, radius = 62) {
    this.zone = zoneEl;
    this.radius = radius;
    this.knob = zoneEl.querySelector('.pj-knob') as HTMLElement;
    if (!this.knob) {
      this.knob = document.createElement('div');
      this.knob.className = 'pj-knob';
      zoneEl.appendChild(this.knob);
    }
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
