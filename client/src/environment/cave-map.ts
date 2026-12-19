import type { CaveMapInfo } from './cave';
import { t } from '../i18n';

/** Дрон 20.10: карта пещеры — план текущего этажа (ходы, вход, портал, лорд, монстры). Открывается той же кнопкой карты. */
export class CaveMap {
  private wrap: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private title: HTMLElement | null;
  private titleWas = '';
  private hint: HTMLElement | null;
  private hintWas = '';
  private T = 0; private drawT = 0;

  constructor(private host: HTMLElement, private info: () => CaveMapInfo | null) {
    const wrap = (this.wrap = document.createElement('div'));
    wrap.className = 'kw-holo';
    wrap.style.cssText = 'position:absolute;inset:0;z-index:0;pointer-events:none;background:#16110c;overflow:hidden';
    wrap.innerHTML = '<div style="position:absolute;inset:0;box-shadow:inset 0 0 0 3px #caa85a,inset 0 0 0 7px #2c1f0f,inset 0 0 0 8px #8a6d34,inset 0 0 70px 26px rgba(28,16,4,.72);pointer-events:none;z-index:1"></div>';
    const cv = (this.cv = document.createElement('canvas'));
    cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%';
    wrap.prepend(cv);
    host.prepend(wrap);
    this.title = host.querySelector('.kg-map-top span');
    if (this.title) { this.titleWas = this.title.textContent || ''; }
    this.hint = host.querySelector('.kg-map-hint');
    if (this.hint) { this.hintWas = this.hint.textContent || ''; this.hint.textContent = '🟡 ' + t('k.map_here') + ' · 🕳️ · 🌀 · 🔴'; }
    this.draw();
  }

  update(dt: number): void {
    this.T += dt; this.drawT += dt;
    if (this.drawT < 0.12) return;
    this.drawT = 0;
    this.draw();
  }

  private draw(): void {
    const m = this.info();
    const W = this.host.clientWidth || 360, H = this.host.clientHeight || 640, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) { this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr); }
    const g = this.cv.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#16110c'; g.fillRect(0, 0, W, H);
    if (!m) return;
    if (this.title) this.title.textContent = '🕳️ ' + t('k.cave_floor', { n: String(m.floor + 1) });
    const G = m.G, top = 70, bot = 70;
    const s = Math.max(4, Math.min((W - 24) / G, (H - top - bot) / G));
    const ox = (W - s * G) / 2, oy = top + (H - top - bot - s * G) / 2;
    // Дрон 03.11: t2 = центр × t1 — при взгляде сверху это «вверх» экрана; раньше j шло вниз, и карта была зеркальной (поворот — в другую сторону)
    const X = (i: number): number => ox + i * s, Y = (j: number): number => oy + (G - j) * s;
    // камень и ходы
    g.fillStyle = '#2a2018'; g.fillRect(ox, oy, s * G, s * G);
    g.fillStyle = '#c9b48a';
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (m.open[j * G + i]) g.fillRect(X(i) - 0.3, Y(j + 1) - 0.3, s + 0.6, s + 0.6);
    g.strokeStyle = '#8a6d34'; g.lineWidth = 2; g.strokeRect(ox, oy, s * G, s * G);
    const icon = (p: [number, number], txt: string, sz = Math.max(14, s * 1.1)): void => {
      g.font = `${Math.round(sz)}px system-ui,"Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, X(p[0]), Y(p[1]));
    };
    const dot = (p: [number, number], r: number, fill: string): void => {
      g.beginPath(); g.arc(X(p[0]), Y(p[1]), r, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
      g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.7)'; g.stroke();
    };
    icon(m.start, '🕳️');
    icon(m.end, m.floor >= m.floors - 1 ? '🏰' : '🌀');
    if (m.dragon) icon(m.dragon, '🐉', Math.max(18, s * 1.6));
    for (const p of m.items) icon(p, '⚔️', Math.max(12, s * 0.9));
    for (const p of m.bodies) dot(p, Math.max(2.5, s * 0.22), '#ffd257');
    for (const p of m.mobs) dot(p, Math.max(2.5, s * 0.26), '#e2503a');
    // лорд: пульсирующий круг и стрелка взгляда
    const hx = X(m.hero[0]), hy = Y(m.hero[1]), r = Math.max(6, s * 0.45) * (1 + 0.12 * Math.sin(this.T * 5));
    g.beginPath(); g.arc(hx, hy, r * 1.9, 0, Math.PI * 2); g.fillStyle = 'rgba(255,205,70,.25)'; g.fill();
    const fl = Math.hypot(m.fwd[0], m.fwd[1]) || 1, fx = m.fwd[0] / fl, fy = -m.fwd[1] / fl;
    g.beginPath();
    g.moveTo(hx + fx * r * 1.6, hy + fy * r * 1.6);
    g.lineTo(hx - fy * r - fx * r * 0.8, hy + fx * r - fy * r * 0.8);
    g.lineTo(hx + fy * r - fx * r * 0.8, hy - fx * r - fy * r * 0.8);
    g.closePath(); g.fillStyle = '#ffcd46'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#3a2610'; g.stroke();
  }

  destroy(): void {
    if (this.title) this.title.textContent = this.titleWas;
    if (this.hint) this.hint.textContent = this.hintWas;
    try { this.wrap.remove(); } catch { /* */ }
  }
}
