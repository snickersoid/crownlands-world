// Воробей-разведчик (Олег 21.10, ночь): Meshy ivWgpw (ригнутый, 19 костей без клипов) → sparrow.glb (18 тыс. треугольников, текстуры 512 webp).
// Покупается в «Хозтоварах» (игрокам ЗБТ 10 000 Gold, разработчикам бесплатно), ставится в слот в инвентаре.
// В слоте летает вокруг лорда (высоко, иногда спускается в кадр) и щебечет. Кнопка-глаз (её можно перетащить) — вид от воробья:
// джойстик ведёт полёт (сильнее оттянул — быстрее), обзор — поворот и вверх-вниз. Не выше 50 м над землёй и не дальше 500 м от лорда.
// Меню на время полёта прячется, остаётся только глаз. Орёл может схватить и съесть воробья (environment/eagles.ts, bait/onCatch):
// тогда покупка пропадает (op goods_lost), золото не возвращается.
// Олег 26.10: Перо высоты (выпадает с мокриц Лабиринта, maze.ts) — поднял воробья выше WATCH_ALT, появляется кнопка «Герой» (глаз с рыцарем):
// воробей зависает над лордом и следит за ним, камера смотрит сверху вниз, джойстик снова ведёт лорда. «Герой» ещё раз — снова вести воробья.
import * as pc from 'playcanvas';
import { t } from '../i18n';
import { effZoom } from '../ui/ui-zoom';   // UIZ-PIN 26.11
import { relief } from './relief';
import { scoutView } from './scout-view';
import { goodsHas, SPARROW_ID, SPARROW_KEY, GOODS_KEY } from '../weapons';

const URL = 'assets/models/sparrow.glb';
const SC = 0.15;                       // модель: размах 3,6 → ~0,55 м
const BODY_Y = 1.0;                    // центр тела в координатах модели
const ALT_MAX = 50, RANGE = 500;       // м над землёй / м от лорда
const V_MAX = 20;                      // м/с на полной оттяжке
const YAW_RATE = 1.7, PITCH_RATE = 1.3, MOUSE_K = 0.004;
const PITCH_MIN = -1.2, PITCH_MAX = 1.0;
const EAGLE_WARN = 55;
const WATCH_ALT = 30;                  // Олег 26.10: с этой высоты (м над землёй) — кнопка «Герой»

export interface SparrowHost {
  app: pc.AppBase; R: number;
  heroPos(): pc.Vec3; heroDir(): pc.Vec3;
  ground(d: pc.Vec3): number;
  orient(e: pc.Entity, dir: pc.Vec3, yaw: number, fwd?: pc.Vec3): void;
  loadGlb(url: string): Promise<pc.ContainerResource | null>;
  overlay(): HTMLElement | null;
  camPos(): pc.Vec3 | null;
  hidden(): boolean;                   // карта, дом, ратуша, пещера — воробья нет
  say(msg: string): void;
  lost(): void;                        // сервер: покупка пропала
  eagleNear(p: pc.Vec3, r: number): number;
  upgraded(): boolean;                 // Олег 26.10: Перо высоты есть
}
type V2 = { x: number; y: number };

export class Sparrow {
  private holder: pc.Entity | null = null;
  private pivot: pc.Entity | null = null;
  private rig: SparrowRig | null = null;
  private loading = false;
  private on = false;                  // куплен и стоит в слоте
  private checkT = 0;
  private pos = new pc.Vec3();
  private fwd = new pc.Vec3(0, 0, 1);
  private placed = false;
  private scout = false;
  private yaw = 0;                     // для следования: угол облёта
  private pitch = 0; private speed = 0; private bank = 0;
  private swoopT = 0; private swoopIn = 14;
  private chirpIn = 4;
  private warnT = 0; private edgeT = 0;
  private btn: HTMLElement | null = null;
  private hbtn: HTMLElement | null = null;   // Олег 26.10: кнопка «Герой»
  private watch = false; private watchAlt = WATCH_ALT; private readyHint = false;
  private tilt = 0;   // SPW-TILT Дрон 03.12: наклон камеры «Герой» от вертикали (0 — строго вниз)
  private info: HTMLElement | null = null;
  private ac: AudioContext | null = null;
  private destroyed = false;

  constructor(private host: SparrowHost) {}

  /** Воробьём правят (лорд стоит). В режиме «Герой» — нет: правят лордом. */
  scouting(): boolean { return this.scout && !this.watch; }
  /** Камера у воробья (разведка или «Герой»). */
  viewing(): boolean { return this.scout; }
  /** SPW-TILT: режим «Герой» — обзор вверх-вниз наклоняет камеру вокруг лорда. */
  watching(): boolean { return this.scout && this.watch; }
  look(d: number): void { this.tilt = Math.max(0, Math.min(1.35, this.tilt + d)); }
  /** Где воробей для орлов: только в разведке (у лорда его не трогают). */
  bait(): pc.Vec3 | null { return this.scout && this.holder ? this.pos.clone() : null; }

  private st(): Record<string, unknown> { try { const o = JSON.parse(localStorage.getItem(SPARROW_KEY) || 'null'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
  private save(o: Record<string, unknown>): void { try { localStorage.setItem(SPARROW_KEY, JSON.stringify(o)); } catch { /* */ } }

  update(dt: number): void {
    if (this.destroyed) return;
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 1;
      const want = goodsHas(SPARROW_ID) && !!this.st().eq;
      if (want !== this.on) { this.on = want; if (!want) this.drop(); }
    }
    const H = this.host, hidden = H.hidden();
    if (!this.on) return;
    this.button(!hidden);
    if (hidden) { if (this.scout) this.setScout(false); if (this.holder) this.holder.enabled = false; return; }
    if (!this.holder) { this.load(); return; }
    this.holder.enabled = true;
    if (!this.scout) this.follow(dt); else if (this.watch) this.hover(dt);
    this.pose(dt);
    this.chirpIn -= dt;
    if (this.chirpIn <= 0) { this.chirpIn = (this.scout ? 7 : 4) + Math.random() * 7; this.chirp(); }
    if (this.scout) {
      this.warnT -= dt; this.edgeT -= dt;
      if (this.warnT <= 0 && H.eagleNear(this.pos, EAGLE_WARN) >= 0) { this.warnT = 10; H.say('🦅 ' + t('k.sparrow_eagle')); }
      this.hud();
    }
    this.heroBtn();
    scoutView.dir = this.scout ? this.pos.clone().normalize() : null;   // Олег 22.10: мобы видны и у воробья
  }

  private load(): void {
    if (this.loading) return;
    this.loading = true;
    void this.host.loadGlb(URL).then((r) => {
      this.loading = false;
      if (!r || this.destroyed || this.holder) return;
      const model = r.instantiateRenderEntity({ castShadows: true, receiveShadows: false });
      const ms = model.getLocalScale();
      model.setLocalScale(ms.x * SC, ms.y * SC, ms.z * SC);
      model.setLocalPosition(0, -BODY_Y * SC, 0);
      const holder = new pc.Entity('kw-sparrow', this.host.app), pivot = new pc.Entity('kw-sparrow-p', this.host.app);
      holder.addChild(pivot); pivot.addChild(model);
      this.host.app.root.addChild(holder);
      this.holder = holder; this.pivot = pivot; this.rig = new SparrowRig(model);
      this.placed = false;
    });
  }

  /** Облёт лорда: обычно высоко над ним (почти не в кадре), раз в 15–25 с спускается и кружит рядом. */
  private follow(dt: number): void {
    const H = this.host, hp = H.heroPos(), up = hp.clone().normalize();
    this.swoopIn -= dt;
    if (this.swoopIn <= 0) { this.swoopT = 5; this.swoopIn = 15 + Math.random() * 10; }
    this.swoopT = Math.max(0, this.swoopT - dt);
    const low = this.swoopT > 0 ? Math.min(1, this.swoopT, 5 - this.swoopT) : 0;
    const rad = 4.5 - 2.3 * low, alt = 7.5 - 5.2 * low + 0.6 * Math.sin(performance.now() / 900);
    this.yaw += dt * (0.55 + 0.5 * low);
    const t1 = new pc.Vec3().cross(up, Math.abs(up.y) < 0.9 ? pc.Vec3.UP : pc.Vec3.RIGHT).normalize(), t2 = new pc.Vec3().cross(up, t1);
    const goal = hp.clone().add(up.clone().mulScalar(alt)).add(t1.mulScalar(Math.cos(this.yaw) * rad)).add(t2.mulScalar(Math.sin(this.yaw) * rad));
    if (!this.placed || this.pos.distance(goal) > 60) { this.pos.copy(goal); this.placed = true; }
    const v = goal.sub(this.pos), dl = v.length();
    const step = Math.min(dl, Math.max(6, dl * 2.5) * dt);
    if (dl > 1e-4) {
      const d = v.mulScalar(1 / dl);
      this.pos.add(d.clone().mulScalar(step));
      const u = this.pos.clone().normalize(), f = d.sub(u.clone().mulScalar(d.dot(u)));
      if (f.lengthSq() > 1e-6) this.turnTo(f.normalize(), dt);
      this.pitch += (Math.max(-0.5, Math.min(0.5, d.dot(u) * 1.2)) - this.pitch) * Math.min(1, dt * 3);
    }
    this.speed = step / Math.max(dt, 1e-3);
  }
  private turnTo(f: pc.Vec3, dt: number): void {
    const old = this.fwd.clone(), u = this.pos.clone().normalize();
    this.fwd.lerp(this.fwd, f, Math.min(1, dt * 4));
    this.fwd.sub(u.clone().mulScalar(this.fwd.dot(u)));
    if (this.fwd.lengthSq() < 1e-8) this.fwd.copy(f); else this.fwd.normalize();
    const yr = new pc.Vec3().cross(old, this.fwd).dot(u) / Math.max(1e-3, dt);
    this.bank += (Math.max(-40, Math.min(40, -yr * 25)) - this.bank) * Math.min(1, dt * 4);
  }

  private alt(): number { const u = this.pos.clone().normalize(); return this.pos.length() - this.host.R - this.host.ground(u); }
  /** Олег 26.10: «Герой» — висит над лордом на набранной высоте, смотрит вниз. */
  private hover(dt: number): void {
    const H = this.host, hp = H.heroPos(), up = hp.clone().normalize();
    const g = H.R + H.ground(up) + this.watchAlt;
    const goal = up.clone().mulScalar(g + 0.6 * Math.sin(performance.now() / 1100));
    const k = Math.min(1, dt * 3);
    this.pos.lerp(this.pos, goal, k);
    this.speed = 0; this.pitch += (-1.2 - this.pitch) * k; this.bank *= 1 - k;
  }
  private setWatch(v: boolean): void {
    if (this.watch === v) return;
    this.watch = v;
    if (v) { this.tilt = 0; this.watchAlt = Math.max(WATCH_ALT, Math.min(ALT_MAX, this.alt())); this.host.say('🐦 ' + t('k.sparrow_watch')); }
    else { this.pitch = -0.6; this.speed = 0; }
    this.host.overlay()?.classList.toggle('kg-sparrow', this.scout && !v);   // в «Герое» джойстики и кнопки лорда видны
    this.hbtn?.classList.toggle('on', v);
  }
  /** Кнопка «Герой»: над кнопкой-глазом, только с Пером и на высоте (или уже в режиме). */
  private heroBtn(): void {
    const ov = this.host.overlay();
    const show = !!ov && !!this.btn && this.btn.style.display !== 'none' && this.scout && this.host.upgraded() && (this.watch || this.alt() >= WATCH_ALT - 0.5);
    if (show && !this.watch && !this.readyHint) { this.readyHint = true; this.host.say('🐦 ' + t('k.sparrow_up_ready')); }
    if (!show) { if (this.hbtn && this.hbtn.style.display !== 'none') this.hbtn.style.display = 'none'; return; }
    if (!this.hbtn) {
      const b = document.createElement('div'); b.className = 'kg-spw kg-spw-hero';
      b.style.backgroundImage = 'url(assets/icons/empire/scout-hero.webp?v=c20261026)';
      const i = document.createElement('i'); i.textContent = t('k.sparrow_hero_btn'); b.appendChild(i);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.audio(); });
      b.addEventListener('pointerup', (e) => { e.stopPropagation(); this.setWatch(!this.watch); this.chirp(); });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      this.hbtn = b;
    }
    const b = this.hbtn, e = this.btn!;
    if (b.parentElement !== ov) ov!.appendChild(b);
    const l = `${e.offsetLeft}px`, tp = `${Math.max(0, e.offsetTop - 84)}px`;
    if (b.style.left !== l) { b.style.left = l; b.style.right = 'auto'; }
    if (b.style.top !== tp) b.style.top = tp;
    if (b.style.display !== '') b.style.display = '';
  }

  /** Разведка: mv — левый джойстик (+клавиши), lk — правый (обзор), mdx/mdy — мышь (px). */
  steer(dt: number, mv: V2, lk: V2, mdx: number, mdy: number): void {
    if (!this.scout || !this.holder) return;
    const H = this.host, R = H.R;
    const mx = Math.max(-1, Math.min(1, mv.x)), my = Math.max(-1, Math.min(1, mv.y));
    const mag = Math.min(1, Math.hypot(mx, my));
    // поворот: стик вбок, обзор вбок, мышь (палец вправо — вправо)
    const yr = -(mx * YAW_RATE + lk.x * YAW_RATE) * dt - mdx * MOUSE_K;
    let u = this.pos.clone().normalize();
    if (yr) this.fwd.copy(new pc.Quat().setFromAxisAngle(u, yr * pc.math.RAD_TO_DEG).transformVector(this.fwd, new pc.Vec3()));
    this.bank += (Math.max(-40, Math.min(40, -yr / Math.max(dt, 1e-3) * 22)) - this.bank) * Math.min(1, dt * 4);
    this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch - lk.y * PITCH_RATE * dt - mdy * MOUSE_K));
    // скорость — от оттяжки; тянешь назад — зависает
    const want = mag > 0.05 && -my > -0.5 * mag ? V_MAX * mag : 0;
    this.speed += (want - this.speed) * Math.min(1, dt * (want > this.speed ? 2.2 : 3.5));
    const look = this.fwd.clone().mulScalar(Math.cos(this.pitch)).add(u.clone().mulScalar(Math.sin(this.pitch)));
    this.pos.add(look.mulScalar(this.speed * dt));
    // не дальше 500 м от лорда
    const hd = H.heroDir().clone().normalize();
    u = this.pos.clone().normalize();
    const ang = Math.acos(Math.max(-1, Math.min(1, u.dot(hd))));
    if (ang * R > RANGE) {
      const ax = new pc.Vec3().cross(hd, u).normalize();
      const nu = new pc.Quat().setFromAxisAngle(ax, (RANGE / R) * pc.math.RAD_TO_DEG).transformVector(hd, new pc.Vec3());
      this.pos.copy(nu.mulScalar(this.pos.length())); u = this.pos.clone().normalize();
      this.edge();
    }
    // над землёй: от 0,6 до 50 м
    const g = R + H.ground(u), l = this.pos.length();
    if (l > g + ALT_MAX) { this.pos.copy(u.clone().mulScalar(g + ALT_MAX)); if (this.pitch > 0.2) this.edge(); }
    else if (l < g + 0.6) this.pos.copy(u.clone().mulScalar(g + 0.6));
    this.fwd.sub(u.clone().mulScalar(this.fwd.dot(u)));
    if (this.fwd.lengthSq() < 1e-8) this.fwd.set(1, 0, 0).sub(u.clone().mulScalar(u.x));
    this.fwd.normalize();
  }
  private edge(): void { if (this.edgeT <= 0) { this.edgeT = 6; this.host.say('🐦 ' + t('k.sparrow_edge')); } }

  private pose(dt: number): void {
    const h = this.holder!, p = this.pivot!, u = this.pos.clone().normalize();
    h.setPosition(this.pos);
    this.host.orient(h, u, 0, this.fwd);
    p.setLocalEulerAngles(0, 0, 0);
    p.rotateLocal(-this.pitch * pc.math.RAD_TO_DEG * 0.7, 0, this.bank);
    // быстро машет крыльями; у лорда изредка короткое планирование
    const glide = !this.scout && Math.sin(performance.now() / 1300) > 0.85;
    this.rig?.update(dt, glide ? 0 : 13 + this.speed * 0.25, glide ? 4 : 55);
  }

  /** Камера разведки: чуть позади и выше воробья, смотрит туда же, куда он летит. */
  camera(cam: pc.Entity, fwd?: pc.Vec3): void {
    const H = this.host;
    if (this.watch) {   // Олег 26.10: «Герой» — сверху вниз на лорда, «вверх» экрана = куда смотрит камера лорда (джойстик как обычно)
      const hp = H.heroPos(), up = hp.clone().normalize();
      let f = (fwd ?? this.fwd).clone(); f.sub(up.clone().mulScalar(f.dot(up)));
      if (f.lengthSq() < 1e-8) f = this.fwd.clone(); f.normalize();
      // SPW-TILT Дрон 03.12: камера на сфере вокруг лорда — поворот обзором вбок (camFwd), наклон обзором вверх-вниз
      const D = Math.max(3, this.pos.length() - 0.9 - hp.length()), ct = Math.cos(this.tilt), st = Math.sin(this.tilt);
      const eye = hp.clone().add(up.clone().mulScalar(ct * D)).sub(f.clone().mulScalar(st * D));
      const el = eye.length(), eu = eye.clone().mulScalar(1 / el), eg = H.R + H.ground(eu) + 1.5;
      if (el < eg) eye.copy(eu.mulScalar(eg));
      const cu = f.clone().mulScalar(ct).add(up.clone().mulScalar(st));
      const sh = relief.camShift(eye, hp).clone();
      cam.setPosition(eye.add(sh));
      cam.lookAt(hp.clone().add(sh), cu);
      return;
    }
    const u = this.pos.clone().normalize();
    const look = this.fwd.clone().mulScalar(Math.cos(this.pitch)).add(u.clone().mulScalar(Math.sin(this.pitch)));
    const eye = this.pos.clone().sub(look.clone().mulScalar(2.2)).add(u.clone().mulScalar(0.55));
    const el = eye.length(), eu = eye.clone().mulScalar(1 / el), eg = H.R + H.ground(eu) + 0.4;
    if (el < eg) eye.copy(eu.mulScalar(eg));
    const tgt = this.pos.clone().add(look.mulScalar(8));
    const sh = relief.camShift(eye, this.pos).clone();
    cam.setPosition(eye.add(sh));
    cam.lookAt(tgt.add(sh), u);
  }

  private hud(): void {
    if (!this.info) return;
    const H = this.host, hd = H.heroDir().clone().normalize(), u = this.pos.clone().normalize();
    const dist = Math.acos(Math.max(-1, Math.min(1, u.dot(hd)))) * H.R, alt = this.pos.length() - H.R - H.ground(u);
    const s = `${this.watch ? '👁 ' : ''}↔ ${Math.round(dist)} м · ↑ ${Math.max(0, Math.round(alt))} м`;
    if (this.info.textContent !== s) this.info.textContent = s;
  }

  private setScout(v: boolean): void {
    if (this.scout === v) return;
    if (v && !this.holder) return;
    if (!v) this.setWatch(false);
    this.scout = v;
    this.readyHint = false;
    if (!v) scoutView.dir = null;
    if (v) {
      // стартует оттуда, где летал, смотрит вперёд по взгляду лорда
      this.speed = 0; this.pitch = 0.15; this.bank = 0;
      this.host.say('🐦 ' + t('k.sparrow_hint'));
    } else { this.placed = false; this.pitch = 0; }
    this.host.overlay()?.classList.toggle('kg-sparrow', v);
    this.btn?.classList.toggle('on', v);
    if (this.info) this.info.style.display = v ? '' : 'none';
  }

  /** Кнопка-глаз: тап — вид от воробья / назад к лорду; тянешь — переносишь (место запоминается). */
  private button(show: boolean): void {
    const ov = this.host.overlay();
    if (!ov) return;
    if (!this.btn) {
      if (!document.getElementById('kg-spw-css')) {
        const cs = document.createElement('style'); cs.id = 'kg-spw-css';
        cs.textContent = '.kg-spw{position:absolute;right:10px;top:58%;z-index:6;width:58px;height:58px;border-radius:50%;background:rgba(30,20,8,.62) center/86% no-repeat;border:1px solid rgba(255,206,80,.75);box-shadow:0 0 10px rgba(255,190,60,.35);touch-action:none;pointer-events:auto;cursor:pointer;user-select:none;-webkit-user-select:none}'
          + '.kg-spw.on{box-shadow:0 0 0 2px #ffd36b,0 0 16px rgba(255,211,107,.8)}.kg-spw.kg-drag{opacity:.75;transform:scale(1.1)}'
          + '.kg-spw i{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;white-space:nowrap;font:800 11px system-ui,sans-serif;font-style:normal;color:#ffe9a8;text-shadow:0 1px 3px #000,0 0 4px #000;pointer-events:none}'
          + '.kg-sparrow>:not(canvas):not(.kg-spw){visibility:hidden!important}.kg-sparrow #nl-dock{display:none!important}#kg-ov>.kg-spw{zoom:1!important}';
        document.head.appendChild(cs);
      }
      const b = document.createElement('div'); b.className = 'kg-spw';
      b.style.backgroundImage = 'url(assets/icons/empire/scout-eye.webp?v=c20261022)';
      const i = document.createElement('i'); i.style.display = 'none'; b.appendChild(i); this.info = i;
      const o = this.st();
      if (typeof o.bx === 'number' && typeof o.by === 'number') { b.style.left = `${o.bx * 100}%`; b.style.top = `${o.by * 100}%`; b.style.right = 'auto'; }
      let pid = -1, sx = 0, sy = 0, drag = false, bx = 0, by = 0;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (pid >= 0) return;
        pid = e.pointerId; sx = e.clientX; sy = e.clientY; drag = false;
        const r = b.getBoundingClientRect(), pr = ov.getBoundingClientRect();
        bx = r.left - pr.left; by = r.top - pr.top;
        try { b.setPointerCapture(pid); } catch { /* */ }
        this.audio();
      });
      b.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        e.stopPropagation();
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!drag && Math.hypot(dx, dy) < 10) return;
        drag = true; b.classList.add('kg-drag');
        const pr = ov.getBoundingClientRect(), k = 1 / (effZoom(b) || 1);   // слой интерфейса может быть с zoom; UIZ-PIN 26.11: zoom у самой кнопки (было — у #kg-ov, там 1)
        let x = Math.max(-pr.left, Math.min(innerWidth - pr.left - r0(b), bx + dx)), y = Math.max(-pr.top, Math.min(innerHeight - pr.top - r0(b), by + dy));   // PIN-EDGE 08.12: до края экрана, а не слоя
        const fit = (window as unknown as { __kwPinFit?: (el: Element, l: number, t: number, w: number, h: number, snap: boolean) => [number, number] }).__kwPinFit;   // PIN-SNAP 24.11 (Дрон): к соседним значкам вплотную, сверху — под кнопки Telegram
        if (fit) { const s = r0(b), [l, t] = fit(b, pr.left + x, pr.top + y, s, s, true); x = l - pr.left; y = t - pr.top; }
        b.style.left = `${x * k}px`; b.style.top = `${y * k}px`; b.style.right = 'auto';
      });
      const end = (e: PointerEvent): void => {
        if (e.pointerId !== pid) return;
        e.stopPropagation();
        pid = -1; b.classList.remove('kg-drag');
        if (drag) {
          const r = b.getBoundingClientRect(), pr = ov.getBoundingClientRect();
          if (pr.width && pr.height) this.save({ ...this.st(), bx: (r.left - pr.left) / pr.width, by: (r.top - pr.top) / pr.height });
        } else if (e.type === 'pointerup') { this.setScout(!this.scout); this.chirp(); }
        drag = false;
      };
      b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      this.btn = b;
    }
    if (this.btn.parentElement !== ov) ov.appendChild(this.btn);
    const d = show ? '' : 'none';
    if (this.btn.style.display !== d) this.btn.style.display = d;
    if (!show && this.hbtn) this.hbtn.style.display = 'none';
  }

  private audio(): AudioContext | null {
    try {
      if (!this.ac) { const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!C) return null; this.ac = new C(); }
      if (this.ac.state === 'suspended') void this.ac.resume().catch(() => { /* */ });
      return this.ac;
    } catch { return null; }
  }
  /** Щебет: 2–4 коротких свиста вверх-вниз; тише, если воробей далеко от камеры. */
  private chirp(): void {
    const ac = this.audio(), cp = this.host.camPos();
    if (!ac || ac.state !== 'running' || !this.holder) return;
    const dist = cp ? cp.distance(this.pos) : 3, vol = 0.09 * Math.max(0, Math.min(1, 1 - (dist - 4) / 26));
    if (vol <= 0.003) return;
    try {
      const n = 2 + Math.floor(Math.random() * 3), t0 = ac.currentTime + 0.02, base = 3600 + Math.random() * 900;
      for (let i = 0; i < n; i++) {
        const s = t0 + i * (0.09 + Math.random() * 0.05), d = 0.05 + Math.random() * 0.04;
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(base * (0.85 + Math.random() * 0.2), s);
        o.frequency.exponentialRampToValueAtTime(base * (1.25 + Math.random() * 0.35), s + d * 0.6);
        o.frequency.exponentialRampToValueAtTime(base * 0.9, s + d);
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(vol, s + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, s + d);
        o.connect(g); g.connect(ac.destination);
        o.start(s); o.stop(s + d + 0.02);
      }
    } catch { /* */ }
  }

  /** Орёл схватил: воробья больше нет, покупка пропадает (сервер), золото не возвращается. */
  eaten(): void {
    if (!this.on) return;
    this.setScout(false);
    this.save({ ...this.st(), eq: false });
    try { const v = JSON.parse(localStorage.getItem(GOODS_KEY) || '[]'); if (Array.isArray(v)) localStorage.setItem(GOODS_KEY, JSON.stringify(v.filter((x) => x !== SPARROW_ID))); } catch { /* */ }
    this.on = false; this.checkT = 3;
    this.drop();
    this.host.lost();
    this.host.say('🦅 ' + t('k.sparrow_eaten'));
  }

  private drop(): void {
    this.setScout(false);
    if (this.holder) { try { this.holder.destroy(); } catch { /* */ } }
    this.holder = null; this.pivot = null; this.rig = null; this.placed = false;
    if (this.btn) this.btn.style.display = 'none';
    if (this.hbtn) this.hbtn.style.display = 'none';
  }

  destroy(): void {
    this.destroyed = true;
    this.drop();
    this.btn?.remove(); this.btn = null;
    this.hbtn?.remove(); this.hbtn = null;
    try { void this.ac?.close().catch(() => undefined); } catch { /* */ }
  }
}
const r0 = (b: HTMLElement): number => b.getBoundingClientRect().width;

// ── Риг воробья: кости Meshy SmartRig. Крыло: Bone_014→013 (плечо)→012 (локоть)→011 (кисть), правое 018→017→016→015.
// Модель в полётной позе (крылья раскинуты, клюв к +Z): взмах — поворот вокруг продольной оси тела (Z скелета).
const WING_L = ['Bone_013', 'Bone_012', 'Bone_011'];
const WING_R = ['Bone_017', 'Bone_016', 'Bone_015'];
const TAIL = 'Bone_010';
interface SBone { e: pc.GraphNode; bind: pc.Quat; inv: pc.Quat }
class SparrowRig {
  private b = new Map<string, SBone>();
  private ok = false;
  private ph = Math.random();
  private amp = 0;
  private readonly q = new pc.Quat(); private readonly qr = new pc.Quat(); private readonly v = new pc.Vec3();
  private static readonly Z = new pc.Vec3(0, 0, 1);
  private static readonly X = new pc.Vec3(1, 0, 0);

  constructor(root: pc.Entity) {
    try {
      const top = root.findByName('Bone_000'), space = top?.parent;
      if (!space) return;
      const sInv = new pc.Quat().copy(space.getRotation()).invert();
      for (const n of [...WING_L, ...WING_R, TAIL]) {
        const e = root.findByName(n);
        if (!e) return;
        const w = new pc.Quat().mul2(sInv, e.getRotation());
        this.b.set(n, { e, bind: e.getLocalRotation().clone(), inv: w.invert() });
      }
      this.ok = true;
    } catch { this.ok = false; }
  }
  private set(name: string, ax: pc.Vec3, deg: number): void {
    const bn = this.b.get(name);
    if (!bn) return;
    this.q.copy(bn.bind);
    if (Math.abs(deg) > 1e-3) { bn.inv.transformVector(ax, this.v).normalize(); this.qr.setFromAxisAngle(this.v, deg); this.q.mul(this.qr); }
    bn.e.setLocalRotation(this.q);
  }
  update(dt: number, hz: number, amp: number): void {
    if (!this.ok) return;
    this.amp += (amp - this.amp) * Math.min(1, dt * 6);
    if (hz > 0) this.ph += hz * dt;
    const A = this.amp, s = (k: number): number => Math.sin((this.ph - k) * Math.PI * 2);
    const a0 = s(0) * A + 8, a1 = s(0.08) * A * 0.45, a2 = s(0.16) * A * 0.35;
    for (const [names, sg] of [[WING_L, -1], [WING_R, 1]] as [string[], number][]) {
      this.set(names[0]!, SparrowRig.Z, sg * a0);
      this.set(names[1]!, SparrowRig.Z, sg * a1);
      this.set(names[2]!, SparrowRig.Z, sg * a2);
    }
    this.set(TAIL, SparrowRig.X, Math.sin(this.ph * Math.PI) * 4);
  }
}
