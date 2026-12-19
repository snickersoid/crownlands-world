// Claude 19.10 (Олег): «Мир в Мире» — тайный подземный мегакомплекс под планетой Кроунвиля.
// Средневековый мир наверху — парк развлечений, а здесь, в недрах, — служебные уровни персонала, который
// делает для парка кукол-хостов. Стиль — стеклянные лаборатории, чёрный металл, белые полы, красный и голубой неон.
// Рисуется тем же движком, что и мир, но в своём слое и своей камерой (как превью построек): камеры мира на это время
// выключены, сам мир замирает (KingdomWorld.enterUnderworld ставит timeScale = 0), туман и общий свет сцены — наши.
// Модуль грузится только при входе. Доступ решает gate.ts (UNDER_IDS). Первая версия — «сам вид»: ходить, смотреть, читать терминалы.
import * as pc from 'playcanvas';
import { tx } from '../nl-i18n';
import { ownAudio, ownMedia } from './gate';
import { currentLang } from '../i18n';
import { gameVolAll } from '../audio/sfx';

export interface UnderOpts {
  app: pc.AppBase;
  /** Загрузчик моделей мира (кэш общий с миром). */
  glb?: (url: string) => Promise<pc.ContainerResource | null>;
  /** Вошёл через яму под надгробием — долгое падение по шахте в шлюз; иначе (кнопка) — короткое. */
  fall?: boolean;
  /** Номер шлюза и откуда вход (плита у причала материка или Могильника); 0 — служебный спуск (кнопка). */
  gate?: number;
  from?: string;
  /** dest — материк, куда приехал лифт недр ('niva' | 'kagun' | 'kryazh' | 'bor'); без него — наверх туда, откуда спустился. */
  onExit: (dest?: string) => void;
}

type Box = { x0: number; z0: number; x1: number; z1: number };
type Term = { x: number; z: number; title: string; lines: string[] };
type Zone = { x0: number; z0: number; x1: number; z1: number; name: string };
type Anim = (t: number, dt: number) => void;
type Lift = { x: number; z: number; reg: string; name: string; doors: [pc.Entity, pc.Entity]; open: number };

const EYE = 2.67, PR = 0.3, WALK = 3.47;   // Олег 23.10: всё в 1,5 раза меньше (было EYE 4,0, WALK 5,2); Олег 22.10 (6): в Недрах герой вдвое крупнее вместе с андроидами (было EYE 2,0, WALK 2,6); Олег 20.10: внизу не бегают — спокойно ходят, слушают музыку и смотрят; Олег 22.10: глаза выше (было 1.65; 3,3 — как по воздуху ходишь)
// Claude 17.11 (Олег): недра открыты всем: своя музыка — синтез фортепиано из ролика Crownville Corp (ля минор, 64 bpm), лежит вне сборки в uw-live беты
const MUSIC_SRC = 'uwv/uw-music.mp3?v=1';
// Олег 19.10 (2): в капсулах криосна — наши гуманоиды из игры (модели Meshy), по кругу
const POD_HOSTS = ['worker_peasant', 'girl_ingrid', 'worker_regular', 'rider_rigged', 'body_female_v3', 'warrior_rigged', 'worker_wealthy', 'eric', 'king_rigged_v4', 'body_male_rigged', 'dark_knight_agent'];   // только Meshy: старых героев KayKit (knight) не показывать (Олег 14.10)
const SRGB = (pc as unknown as { PIXELFORMAT_SRGBA8?: number }).PIXELFORMAT_SRGBA8 ?? pc.PIXELFORMAT_RGBA8;
const C = (r: number, g: number, b: number): pc.Color => new pc.Color(r, g, b);
const NEON_R = [1, 0.32, 0.22], NEON_C = [0.25, 0.9, 1];
const FOG_C = C(0.012, 0.016, 0.024), AMB = C(0.07, 0.075, 0.09);

let open: Underworld | null = null;
/** Открыть недра (если уже открыты — ничего). */
export function openUnderworld(o: UnderOpts): void {
  if (open) return;
  try { new Underworld(o); } catch (e) {   // недостроенное убираем: камеры и интерфейс мира должны вернуться
    console.warn('[uw]', e);
    const u = open as Underworld | null;
    open = null;
    try { u?.kill(); } catch { /* */ }
    o.onExit();
  }
}
export function underworldOpen(): boolean { return !!open; }

class Underworld {
  private o: UnderOpts;
  private ov: HTMLDivElement;
  private pad: HTMLElement;
  private app: pc.AppBase;
  private layer: pc.Layer;
  private root: pc.Entity;
  private cam: pc.Entity;
  private frame: pc.CameraFrame | null = null;
  private batch = -1;
  private camsOff: pc.CameraComponent[] = [];
  private hudVis: { el: HTMLElement; v: string }[] = [];
  private scene0: { amb: pc.Color; fogType: string; fogColor: pc.Color; fogDensity: number } | null = null;
  private boxes: Box[] = [];
  private terms: Term[] = [];
  private benches: { x: number; z: number; face: number; kind: 'tube' | 'scope'; hall: number }[] = [];   // места андроидов у лабораторных столов
  private zones: Zone[] = [];
  private anims: Anim[] = [];
  private mats = new Map<string, pc.StandardMaterial>();
  private texs: pc.Texture[] = [];
  private podN = 0;
  // игрок
  private px = 0; private py = 16; private pz = 6.5;
  private yaw = 0; private pitch = -0.25;
  private vy = 0; private falling = true; private bob = 0;
  private keys = new Set<string>();
  private joy: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private look: { id: number; x: number; y: number } | null = null;
  private t = 0; private zone = ''; private term: Term | null = null; private reading = false;
  private closing = false;
  private ui: Record<string, HTMLElement> = {};
  private snd: Hum | null = null;
  private last = performance.now();
  private onKey = (e: KeyboardEvent): void => this.key(e);
  private onUpdate = (): void => { const n = performance.now(), dt = Math.min(0.05, (n - this.last) / 1000); this.last = n; this.tick(dt); };   // мир стоит (timeScale 0) — время своё
  private onPre = (): void => this.applyScene();

  constructor(o: UnderOpts) {
    open = this;
    this.o = o;
    this.app = o.app;
    if (!o.fall) this.py = 6;
    this.ov = document.createElement('div');
    this.ov.id = 'uw-ov';
    this.ov.innerHTML = UI_HTML;
    const st = document.createElement('style');
    st.textContent = UI_CSS;
    this.ov.appendChild(st);
    document.body.appendChild(this.ov);
    const kg = document.querySelector('#kg-ov') as HTMLElement | null;
    const sat = getComputedStyle(kg || document.documentElement).getPropertyValue('--kg-sat').trim();
    if (sat) this.ov.style.setProperty('--uw-sat', sat);
    for (const id of ['uw-in', 'uw-exit', 'uw-zone', 'uw-read', 'uw-panel', 'uw-ptitle', 'uw-ptext', 'uw-pclose', 'uw-fade', 'uw-joy', 'uw-knob', 'uw-title', 'uw-hint', 'uw-lift']) this.ui[id] = this.ov.querySelector('#' + id) as HTMLElement;
    this.pad = this.ui['uw-in']!;
    // интерфейс мира прячем (холст мира — остаётся: им и рисуем)
    const cv = this.app.graphicsDevice.canvas as HTMLCanvasElement;
    if (kg) { this.hudVis.push({ el: kg, v: kg.style.visibility }); kg.style.visibility = 'hidden'; }
    if (cv) { this.hudVis.push({ el: cv, v: cv.style.visibility }); cv.style.visibility = 'visible'; }
    // свой слой, корень и камера; камеры мира выключаем
    this.layer = new pc.Layer({ name: 'uw-layer' });
    this.app.scene.layers.push(this.layer);
    this.root = new pc.Entity('uw-root', this.app);
    this.app.root.addChild(this.root);
    this.batch = this.app.batcher.addGroup('uw-static', false, 48, undefined, [this.layer.id]).id;   // пачки — в наш слой (по умолчанию ушли бы в слой мира)
    this.cam = new pc.Entity('uw-cam', this.app);
    this.cam.addComponent('camera', { clearColor: C(0.01, 0.012, 0.018), fov: 72, nearClip: 0.05, farClip: 320, layers: [this.layer.id], priority: 50 });
    for (const c of this.app.root.findComponents('camera') as pc.CameraComponent[]) if (c.enabled && c.entity.enabled) { c.enabled = false; this.camsOff.push(c); }
    this.root.addChild(this.cam);
    const sc = this.app.scene;
    this.scene0 = { amb: sc.ambientLight.clone(), fogType: sc.fog.type, fogColor: sc.fog.color.clone(), fogDensity: sc.fog.density };
    this.applyScene();
    try {
      const cf = new pc.CameraFrame(this.app, this.cam.camera!);
      cf.rendering.toneMapping = pc.TONEMAP_ACES;
      cf.bloom.intensity = 0.035;
      cf.bloom.blurLevel = 10;
      cf.vignette.intensity = 0.45; cf.vignette.inner = 0.45; cf.vignette.outer = 1.25; cf.vignette.curvature = 0.6;
      cf.grading.enabled = true; cf.grading.contrast = 1.1; cf.grading.saturation = 1.05;
      cf.update();
      this.frame = cf;
    } catch (e) {
      console.warn('[uw] CameraFrame off', e);
      try { this.cam.camera!.toneMapping = pc.TONEMAP_ACES; } catch { /* */ }
    }
    this.build();
    this.app.batcher.generate([this.batch]);
    this.bindInput();
    this.app.on('update', this.onUpdate);
    this.app.on('prerender', this.onPre);
    this.snd = Hum.make();
    this.music();
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKey, true);
    requestAnimationFrame(() => requestAnimationFrame(() => { this.ui['uw-fade']!.style.opacity = '0'; }));
  }
  /** Claude 17.11 (Олег): недра открыты всем: своя музыка недр (uwv/uw-music.mp3) по кругу; кресло погружения ставит её на паузу (scw). */
  private mus: HTMLAudioElement | null = null;
  private musVis: (() => void) | null = null;
  private music(): void {
    try {
      const a = new Audio();
      a.src = MUSIC_SRC; a.loop = true; a.preload = 'auto';
      a.volume = Math.max(0, Math.min(1, 0.6 * gameVolAll()));
      a.setAttribute('playsinline', '');
      ownMedia(a);   // свою музыку глушилка звуков поверхности не трогает
      this.mus = a;
      this.scw = { play: () => { if (!this.closing && !this.vrS && !document.hidden) void a.play().catch(() => undefined); }, pause: () => a.pause() };
      const kick = (): void => { if (a.paused && !this.vrS && !this.closing) this.scw?.play(); };   // без жеста браузер не даёт звук — первое касание запустит
      this.ov.addEventListener('pointerdown', kick, true);
      this.musVis = () => { if (document.hidden) a.pause(); else kick(); };
      document.addEventListener('visibilitychange', this.musVis);
      this.scw.play();
    } catch (e) { console.warn('[uw] music', e); }
  }
  /** Туман и общий свет — наши, пока мы внизу (мир переписывает их в своём кадре, поэтому — перед каждой отрисовкой). */
  private applyScene(): void {
    const sc = this.app.scene;
    sc.ambientLight = AMB;
    sc.fog.type = pc.FOG_EXP2; sc.fog.color = FOG_C; sc.fog.density = 0.028;
  }

  // ═════════════════════════════ материалы, текстуры, примитивы ═════════════════════════════
  private mat(key: string, o: { d?: number[]; e?: number[]; ei?: number; op?: number; add?: boolean; gloss?: number; spec?: number[]; emap?: pc.Texture; dmap?: pc.Texture; omap?: boolean; tile?: [number, number]; two?: boolean }): pc.StandardMaterial {
    const k = key;
    const old = this.mats.get(k);
    if (old) return old;
    const m = new pc.StandardMaterial();
    m.useMetalness = false;
    const d = o.d ?? [0, 0, 0];
    m.diffuse = C(d[0]!, d[1]!, d[2]!);
    const s = o.spec ?? [0.2, 0.2, 0.22];
    m.specular = C(s[0]!, s[1]!, s[2]!);
    m.gloss = o.gloss ?? 0.45;
    if (o.e) { m.emissive = C(o.e[0]!, o.e[1]!, o.e[2]!); m.emissiveIntensity = o.ei ?? 1; }
    if (o.emap) { m.emissiveMap = o.emap; if (o.tile) m.emissiveMapTiling = new pc.Vec2(o.tile[0], o.tile[1]); }
    if (o.dmap) { m.diffuseMap = o.dmap; if (o.tile) m.diffuseMapTiling = new pc.Vec2(o.tile[0], o.tile[1]); }
    if (o.op !== undefined || o.add) {
      m.opacity = o.op ?? 1;
      m.blendType = o.add ? pc.BLEND_ADDITIVE : pc.BLEND_NORMAL;
      m.depthWrite = false;
      if (o.omap && o.emap) { m.opacityMap = o.emap; m.opacityMapChannel = 'a'; }
      if (o.add) { m.useLighting = false; m.specular = C(0, 0, 0); }   // свечение (туман, голограммы) — без бликов, иначе видна прямоугольная плоскость
    }
    if (o.two) m.cull = pc.CULLFACE_NONE;
    m.update();
    this.mats.set(k, m);
    return m;
  }
  private tex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false): pc.Texture {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d')!, w, h);
    const t = new pc.Texture(this.app.graphicsDevice, {
      width: w, height: h, format: SRGB, mipmaps: true,
      minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
      addressU: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE, addressV: repeat ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
    });
    t.setSource(c);
    this.texs.push(t);
    return t;
  }
  /** Примитив: центр (x,y,z), размеры (sx,sy,sz); col — стена (AABB на плане), dyn — не сливать в общий пакет (двигается). */
  private prim(type: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, m: pc.Material, o: { rx?: number; ry?: number; rz?: number; col?: boolean; dyn?: boolean; parent?: pc.Entity } = {}): pc.Entity {
    const e = new pc.Entity('uw', this.app);
    e.addComponent('render', { type, material: m, castShadows: false, receiveShadows: false, layers: [this.layer.id], batchGroupId: o.dyn ? -1 : this.batch });
    e.setLocalPosition(x, y, z);
    e.setLocalScale(sx, sy, sz);
    if (o.rx || o.ry || o.rz) e.setLocalEulerAngles(o.rx || 0, o.ry || 0, o.rz || 0);
    (o.parent ?? this.root).addChild(e);
    if (o.col) this.boxes.push({ x0: x - sx / 2, z0: z - sz / 2, x1: x + sx / 2, z1: z + sz / 2 });
    return e;
  }
  private box(x: number, y: number, z: number, sx: number, sy: number, sz: number, m: pc.Material, o: { rx?: number; ry?: number; rz?: number; col?: boolean; dyn?: boolean; parent?: pc.Entity } = {}): pc.Entity {
    return this.prim('box', x, y, z, sx, sy, sz, m, o);
  }
  /** Тонкое кольцо (неон) в плоскости XZ: радиус R, толщина трубки tube. Свой меш — растянутый тор становится «бубликом». */
  private rings = new Map<string, pc.Mesh>();
  private ring(x: number, y: number, z: number, R: number, tube: number, m: pc.Material, o: { dyn?: boolean; parent?: pc.Entity } = {}): pc.Entity {
    const key = R.toFixed(2) + ':' + tube.toFixed(3);
    let mesh = this.rings.get(key);
    if (!mesh) {
      mesh = pc.Mesh.fromGeometry(this.app.graphicsDevice, new pc.TorusGeometry({ ringRadius: R, tubeRadius: tube, segments: Math.max(24, Math.round(R * 12)), sides: 8 }));
      this.rings.set(key, mesh);
    }
    const e = new pc.Entity('uw-ring', this.app);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, m)], castShadows: false, receiveShadows: false, layers: [this.layer.id], batchGroupId: o.dyn ? -1 : this.batch });
    e.setLocalPosition(x, y, z);
    (o.parent ?? this.root).addChild(e);
    return e;
  }
  /** Стена по плану от (x0,z0) до (x1,z1) — только по осям; y0..y1 по высоте. */
  private wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, m: pc.Material, col = true): void {
    const T = 0.4;
    const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const sx = ax ? Math.abs(x1 - x0) : T, sz = ax ? T : Math.abs(z1 - z0);
    this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, sx, y1 - y0, sz, m, { col });
  }
  private light(x: number, y: number, z: number, col: number[], range: number, k: number): pc.Entity {
    const e = new pc.Entity('uw-l', this.app);
    e.addComponent('light', { type: 'omni', color: C(col[0]!, col[1]!, col[2]!), range, intensity: k, castShadows: false, layers: [this.layer.id] });
    e.setLocalPosition(x, y, z);
    this.root.addChild(e);
    return e;
  }
  /** Табличка: плоскость с текстурой, лицом по углу ry (0 — к +Z). holo — светящаяся голограмма (сложение цветов). */
  private plate(x: number, y: number, z: number, w: number, h: number, ry: number, t: pc.Texture, key: string, holo = false, ei = 1.6): pc.Entity {
    const m = this.mat('plate:' + key, holo ? { e: [1, 1, 1], ei: ei * 0.45, emap: t, add: true, two: true } : { e: [1, 1, 1], ei, emap: t, d: [0, 0, 0] });
    const p = new pc.Entity('uw-plate', this.app);
    p.setLocalPosition(x, y, z);
    p.setLocalEulerAngles(0, ry, 0);
    this.root.addChild(p);
    const e = new pc.Entity('uw-plate-q', this.app);
    e.addComponent('render', { type: 'plane', material: m, castShadows: false, receiveShadows: false, layers: [this.layer.id], batchGroupId: holo ? -1 : this.batch });
    e.setLocalEulerAngles(90, 0, 0);
    e.setLocalScale(w, 1, h);
    p.addChild(e);
    return p;
  }
  private textTex(lines: string[], o: { w?: number; h?: number; col?: string; bg?: string; size?: number; frame?: string; align?: CanvasTextAlign; glow?: boolean } = {}): pc.Texture {
    const W = o.w ?? 1024, H = o.h ?? 256;
    return this.tex(W, H, (g) => {
      if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, W, H); }
      if (o.frame) { g.strokeStyle = o.frame; g.lineWidth = 6; g.strokeRect(8, 8, W - 16, H - 16); }
      const size = o.size ?? Math.floor(H / (lines.length + 1.2));
      g.textAlign = o.align ?? 'center';
      g.textBaseline = 'middle';
      g.fillStyle = o.col ?? '#ff5a3c';
      if (o.glow) { g.shadowColor = o.col ?? '#ff5a3c'; g.shadowBlur = size * 0.15; }
      const x = g.textAlign === 'left' ? 34 : W / 2;
      lines.forEach((s, i) => {
        const big = i === 0 && lines.length > 1;
        g.font = `${big ? 800 : 600} ${Math.round(big ? size * 1.05 : size * 0.78)}px "Segoe UI", Roboto, Arial, sans-serif`;
        g.fillText(s, x, (H / (lines.length + 0.2)) * (i + 0.6), W - 60);
      });
    });
  }

  // ═════════════════════════════ стройка ═════════════════════════════
  private M!: Record<string, pc.StandardMaterial>;
  private T!: Record<string, pc.Texture>;
  private build(): void {
    const T = this.T = {
      tile: this.tex(256, 256, (g, w) => {
        g.fillStyle = '#d9dde1'; g.fillRect(0, 0, w, w);
        for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(150,160,170,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * w, 3, 3); }
        g.strokeStyle = '#9aa3ab'; g.lineWidth = 3; g.strokeRect(0, 0, w, w);
        g.strokeStyle = '#b8c0c6'; g.lineWidth = 1; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, w); g.moveTo(0, w / 2); g.lineTo(w, w / 2); g.stroke();
      }, true),
      dark: this.tex(256, 256, (g, w) => {
        g.fillStyle = '#121418'; g.fillRect(0, 0, w, w);
        for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); }
        g.strokeStyle = '#24282e'; g.lineWidth = 4; g.strokeRect(0, 0, w, w);
      }, true),
      ceil: this.tex(256, 256, (g, w) => {
        g.fillStyle = '#0b0c0f'; g.fillRect(0, 0, w, w);
        g.fillStyle = '#23262c';
        for (let i = 0; i < 8; i++) g.fillRect(0, i * 32 + 4, w, 14);
      }, true),
      metal: this.tex(256, 512, (g, w, h) => {
        g.fillStyle = '#0d0f12'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#16191e'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 3);
        g.fillStyle = '#1b1f25'; for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 2, h);
      }, true),
      data: this.tex(256, 512, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        g.font = '600 13px monospace';
        for (let y = 10; y < h; y += 15) {
          g.fillStyle = Math.random() < 0.12 ? '#ffd2c4' : '#ff4a30';
          let s = '';
          const k = Math.random();
          if (k < 0.3) s = 'HOST-' + Math.floor(1000 + Math.random() * 8999) + '  ' + ['OK', 'SYNC', 'SLEEP', 'LOOP', 'ERR'][Math.floor(Math.random() * 5)];
          else if (k < 0.6) for (let i = 0; i < 6; i++) s += Math.floor(Math.random() * 65535).toString(16).padStart(4, '0') + ' ';
          else s = '█'.repeat(1 + Math.floor(Math.random() * 14));
          g.fillText(s, 8, y);
        }
      }, true),
      dataC: this.tex(256, 512, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#2ee6ff'; g.lineWidth = 2;
        for (let r = 0; r < 6; r++) { g.beginPath(); for (let x = 0; x <= w; x += 8) { const y = 40 + r * 80 + Math.sin(x * 0.05 + r) * 18 * Math.random(); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
        g.font = '600 12px monospace'; g.fillStyle = '#9ff4ff';
        for (let y = 20; y < h; y += 80) g.fillText('SECTOR ' + Math.floor(Math.random() * 99) + ' · ' + (90 + Math.random() * 10).toFixed(2) + '%', 10, y);
      }, true),
      leds: this.tex(128, 128, (g, w) => {
        g.fillStyle = '#05070a'; g.fillRect(0, 0, w, w);
        for (let y = 4; y < w; y += 8) for (let x = 6; x < w; x += 12) {
          const r = Math.random();
          g.fillStyle = r < 0.5 ? '#0a1c22' : r < 0.85 ? '#29d8ff' : r < 0.95 ? '#ff3b2a' : '#e8ffff';
          g.fillRect(x, y, 5, 3);
        }
      }, true),
      windows: this.tex(256, 256, (g, w) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
        for (let y = 0; y < w; y += 32) for (let x = 0; x < w; x += 16) {
          const r = Math.random();
          if (r < 0.45) continue;
          g.fillStyle = r < 0.8 ? 'rgba(60,220,255,0.65)' : r < 0.93 ? 'rgba(255,70,50,0.75)' : 'rgba(255,255,255,0.85)';
          g.fillRect(x + 3, y + 10, 10, 8);
        }
        g.fillStyle = 'rgba(60,220,255,0.35)'; g.fillRect(0, 30, w, 2);
      }, true),
      blob: this.tex(128, 128, (g, w) => {
        const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
      }),
      stripes: this.tex(128, 128, (g, w) => {
        g.fillStyle = '#100607'; g.fillRect(0, 0, w, w);
        g.fillStyle = '#c4231a';
        for (let i = -w; i < w * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - w, w); g.lineTo(i - w, w); g.fill(); }
      }, true),
    };
    this.M = {
      floor: this.mat('floor', { d: [0.82, 0.84, 0.86], dmap: T.tile, tile: [6, 55], gloss: 0.78, spec: [0.28, 0.28, 0.3] }),
      floorDark: this.mat('floorDark', { d: [0.5, 0.52, 0.55], dmap: T.dark, tile: [10, 10], gloss: 0.85, spec: [0.25, 0.25, 0.27] }),
      ceil: this.mat('ceil', { d: [0.6, 0.6, 0.62], dmap: T.ceil, tile: [3, 25], gloss: 0.3 }),
      metal: this.mat('metal', { d: [0.7, 0.72, 0.75], dmap: T.metal, tile: [4, 2], gloss: 0.62, spec: [0.4, 0.42, 0.45] }),
      black: this.mat('black', { d: [0.035, 0.038, 0.045], gloss: 0.7, spec: [0.35, 0.36, 0.4] }),
      white: this.mat('white', { d: [0.86, 0.88, 0.9], gloss: 0.8, spec: [0.5, 0.5, 0.5] }),
      steel: this.mat('steel', { d: [0.32, 0.34, 0.37], gloss: 0.8, spec: [0.7, 0.72, 0.75] }),
      glass: this.mat('glass', { d: [0.08, 0.16, 0.2], op: 0.16, gloss: 0.95, spec: [0.9, 0.95, 1], two: true }),
      glassC: this.mat('glassC', { d: [0.1, 0.3, 0.36], e: [0.05, 0.22, 0.3], op: 0.22, gloss: 0.95, spec: [0.9, 0.95, 1], two: true }),
      neonR: this.mat('neonR', { e: NEON_R, ei: 3.2 }),
      neonC: this.mat('neonC', { e: NEON_C, ei: 2.6 }),
      neonW: this.mat('neonW', { e: [0.9, 0.95, 1], ei: 2.4 }),
      redLamp: this.mat('redLamp', { e: [1, 0.08, 0.05], ei: 3 }),
      screenR: this.mat('screenR', { e: [1, 0.55, 0.45], ei: 1.6, emap: T.data, tile: [1, 1] }),
      screenC: this.mat('screenC', { e: [0.7, 1, 1], ei: 1.4, emap: T.dataC, tile: [1, 1] }),
      leds: this.mat('leds', { e: [1, 1, 1], ei: 1.5, emap: T.leds, tile: [2, 4] }),
      doll: this.mat('doll', { d: [0.9, 0.9, 0.88], gloss: 0.88, spec: [0.55, 0.55, 0.55] }),
      skin: this.mat('skin', { d: [0.78, 0.62, 0.55], gloss: 0.45, spec: [0.18, 0.15, 0.14] }),
      bone: this.mat('bone', { d: [0.82, 0.78, 0.68], gloss: 0.35 }),
      oil: this.mat('oil', { d: [0.01, 0.01, 0.012], gloss: 0.97, spec: [0.9, 0.85, 0.7] }),
      creature: this.mat('creature', { d: [0.08, 0.06, 0.05], gloss: 0.5, spec: [0.3, 0.2, 0.2] }),
      eyeA: this.mat('eyeA', { e: [1, 0.65, 0.1], ei: 4 }),
      fog: this.mat('fog', { e: [0.55, 0.75, 0.85], ei: 0.028, emap: T.blob, add: true, two: true }),
      fogR: this.mat('fogR', { e: [1, 0.3, 0.25], ei: 0.05, emap: T.blob, add: true, two: true }),
      beam: this.mat('beam', { e: [0.3, 0.85, 1], ei: 0.35, add: true, two: true }),
      stripes: this.mat('stripes', { d: [1, 1, 1], dmap: T.stripes, tile: [6, 1], gloss: 0.3 }),
    };
    this.buildArrival();
    this.buildCorridor();
    this.buildChamber();
    this.buildShaft();
    this.buildCathedral();
    this.buildArchitects();
    this.buildLabs();
    this.buildDroids();
  }

  // ── Шлюз 7 (куда падают из ямы под надгробием) ── x −5..5, z 0..10
  private buildArrival(): void {
    const M = this.M;
    const gn = this.o.gate || 0, from = (this.o.from || '').split(' · ').map((x) => tx(x)).join(' · ');   // Claude 17.11: имя входа — на языке игрока
    this.zones.push({ x0: -5, z0: 0, x1: 5, z1: 10, name: gn ? tx('Технический шлюз {n} · вход: {from}', { n: gn, from }) : tx('Служебный шлюз · лифт персонала') });
    this.box(0, -0.1, 5, 10, 0.2, 10, this.mat('fa', { d: [0.5, 0.52, 0.55], dmap: this.T.dark, tile: [4, 4], gloss: 0.8 }));
    this.wall(-5, 0, -5, 10, 0, 4.4, M.metal); this.wall(5, 0, 5, 10, 0, 4.4, M.metal); this.wall(-5, 10, 5, 10, 0, 4.4, M.metal);
    this.wall(-5, 0, -2, 0, 0, 4.4, M.metal); this.wall(2, 0, 5, 0, 0, 4.4, M.metal); this.box(0, 3.8, 0, 4, 1.2, 0.4, M.metal);
    // потолок с круглым люком над (0, 6.5) и шахта вверх (откуда падаем)
    this.box(-3.25, 4.5, 5, 3.5, 0.2, 10, M.black); this.box(3.25, 4.5, 5, 3.5, 0.2, 10, M.black);
    this.box(0, 4.5, 2.25, 3, 0.2, 4.5, M.black); this.box(0, 4.5, 8.75, 3, 0.2, 2.5, M.black);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      this.box(Math.cos(a) * 1.5, 10, 6.5 + Math.sin(a) * 1.5, i % 2 ? 3 : 0.2, 11, i % 2 ? 0.2 : 3, M.black);
    }
    for (let y = 5.2; y < 15; y += 1.6) this.ring(0, y, 6.5, 1.35, 0.04, this.mat('ringR', { e: NEON_R, ei: 1.4 }));
    this.prim('cylinder', 0, 4.42, 6.5, 2.9, 0.06, 2.9, M.neonR);
    // мигалка аварии
    const bea = this.prim('cone', 4.6, 3.6, 9.6, 0.3, 0.4, 0.3, M.redLamp, { dyn: true });
    const sp = new pc.Entity('uw-beacon', this.app);
    sp.addComponent('light', { type: 'spot', color: C(1, 0.1, 0.06), range: 16, intensity: 3, innerConeAngle: 18, outerConeAngle: 34, castShadows: false, layers: [this.layer.id] });
    sp.setLocalPosition(4.6, 3.6, 9.6);
    this.root.addChild(sp);
    this.anims.push((t) => { sp.setLocalEulerAngles(70, t * 160, 0); bea.enabled = Math.sin(t * 9) > -0.2; });
    this.light(0, 3.2, 5, [0.9, 0.95, 1], 9, 0.5);
    // надписи и терминал
    this.plate(0, 2.7, 9.75, 6, 1.2, 180, this.textTex([tx('СЛУЖЕБНЫЙ УРОВЕНЬ −1'), tx('ТОЛЬКО ДЛЯ ПЕРСОНАЛА ПАРКА · ГОСТЯМ ВХОД ЗАПРЕЩЁН')], { col: '#ff5a3c', glow: true }), 'arr', true, 1.4);
    this.plate(0, 3.5, 0.25, 3.6, 0.6, 0, this.textTex([tx('ГАЛЕРЕЯ МАСТЕРСКИХ →')], { col: '#5fe8ff', h: 128, glow: true }), 'arr2', true, 1.6);
    this.terminal(-3.8, 7.5, 90, gn ? tx('Шлюз {n} · журнал', { n: gn }) : tx('Служебный шлюз · журнал'), [
      gn ? tx('Люк {n} под надгробием ({from}) открыт изнутри. Код смотрителя: десять толчков.', { n: gn, from }) : tx('Лифт персонала опущен вручную. Код смотрителя принят.'),
      tx('Таких надгробий-люков по парку больше дюжины. Гости принимают их за обычные могилы.'),
      tx('Последний смотритель поднимался наверх 4 112 дней назад.'),
      tx('Гостям парка вход запрещён. Если вы гость — вас здесь нет.'),
      tx('Выход наверх — только грузовые лифты в зале CROWN CORE, в конце галереи мастерских.'),
    ]);
    this.fogSheet(0, 0.25, 5, 8, 8);
    this.camera(4.3, 4.1, 0.6);
  }

  // ── Галерея мастерских: x −6..6, z 0..−110, по бокам стеклянные лаборатории ──
  private buildCorridor(): void {
    const M = this.M;
    const Z1 = -110;
    this.zones.push({ x0: -6, z0: Z1, x1: 6, z1: 0, name: tx('Галерея мастерских · производство хостов') });
    this.box(0, -0.1, Z1 / 2, 12, 0.2, -Z1, M.floor);
    this.box(0, 7.1, Z1 / 2, 12, 0.2, -Z1, M.ceil);
    // светящаяся направляющая по полу
    this.box(0, 0.005, Z1 / 2, 0.08, 0.01, -Z1, M.neonC);
    // неон на потолке — как на эскизе: две длинные линии и диагонали между ними
    for (const s of [-1, 1]) this.box(s * 5.3, 6.95, Z1 / 2, 0.14, 0.08, -Z1, M.neonR);
    for (let z = -6; z > Z1 + 4; z -= 18) {
      const len = Math.hypot(10.6, 9), ang = Math.atan2(10.6, 9) * pc.math.RAD_TO_DEG;
      this.box(0, 6.94, z - 4.5, 0.14, 0.08, len, M.neonR, { ry: ang });
      this.box(0, 6.93, z - 13.5, 0.14, 0.08, len, M.neonR, { ry: -ang });
    }
    for (let z = -6; z > Z1; z -= 12) this.light(0, 5.6, z, [1, 0.82, 0.76], 15, 0.85);
    // лаборатории: 6 справа, 6 слева (Олег 19.10 (3): +виварий волков и конюшня); Василиск и Сурмаг — в высоких залах
    const right = ['bio', 'dragon', 'surmag', 'morak', 'lumin', 'wolves'], left = ['dolls', 'nafte', 'archive', 'security', 'incident', 'horses'];
    const tall: Record<string, number> = { dragon: 11, surmag: 17.5 };
    for (let i = 0; i < 6; i++) {
      const za = -2 - 18 * i, zb = -18 - 18 * i;
      for (const side of [1, -1]) {
        const kind = (side > 0 ? right : left)[i]!;
        this.labShell(side, za, zb, kind === 'incident', tall[kind] ?? 6.2);
        this.labFill(kind, side, za, zb);
      }
      // перемычки между лабораториями (во всю высоту: рядом бывают высокие залы)
      for (const side of [1, -1]) this.box(side * 13, 9, zb - 1, 14, 18, 2, M.metal, { col: true });
    }
    for (const side of [1, -1]) {
      this.box(side * 13, 3.5, -1, 14, 7, 2, M.metal, { col: true });
      this.wall(side * 6, -110, side * 6, Z1 - 1, 0, 7.2, M.metal);
    }
    this.plate(0, 5.2, -91, 7, 1.1, 0, this.textTex([tx('CROWN CORE'), tx('СЕРДЦЕ ПАРКА · ДОСТУП: АРХИТЕКТОРЫ')], { col: '#5fe8ff', glow: true }), 'core-sign', true, 1.5);
    this.plate(0, 4.8, -20, 6, 0.8, 180, this.textTex([tx('CROWNVILLE PARK · ОТДЕЛ ПРОИЗВОДСТВА ХОСТОВ')], { col: '#ff6a48', h: 128, glow: true }), 'gal-sign', true, 1.3);
    this.camera(5.6, 6.6, -3);
    this.camera(-5.6, 6.6, -46);
    this.camera(5.6, 6.6, -88);
    for (let z = -10; z > Z1; z -= 22) this.fogSheet(0, 0.18, z, 11, 9);
  }
  /** Коробка лаборатории: стекло к галерее с дверью посередине, стены, потолок, голубое кольцо-светильник. */
  private labShell(side: number, za: number, zb: number, broken: boolean, H = 6.2): void {
    const M = this.M;
    const x0 = side * 6, x1 = side * 20, cz = (za + zb) / 2, cx = side * 13;
    this.box(cx, -0.1, cz, 14, 0.2, 16, M.floorDark);
    this.box(cx, H - 0.1, cz, 14, 0.2, 16, M.ceil);
    this.box(side * 6, 6.6, cz, 0.3, 1, 16, M.black);
    if (H > 7.2) this.box(side * 6, (7.1 + H) / 2, cz, 0.3, H - 7.1, 16, M.metal);   // высокий зал: стена над галереей
    this.wall(x1, za, x1, zb, 0, H, M.metal);
    // стекло с дверью 2 м
    const parts: [number, number][] = [[za, cz + 1.1], [cz - 1.1, zb]];
    for (const [a, b] of parts) {
      const len = Math.abs(a - b), mz = (a + b) / 2;
      if (broken && a === za) {
        this.box(x0, 1.2, mz, 0.04, 2.4, len, M.glass, { col: true });   // нижняя половина цела, верх разбит
        for (let k = 0; k < 14; k++) this.box(x0 - side * (0.4 + Math.random() * 2.5), 0.02, mz + (Math.random() - 0.5) * len, 0.3 + Math.random() * 0.5, 0.02, 0.2 + Math.random() * 0.4, M.glassC, { ry: Math.random() * 180 });
        this.box(x0, 3.2, mz - len * 0.25, 0.04, 1.6, len * 0.4, M.glass, { rz: 8, ry: 4 });
      } else this.box(x0, 3.05, mz, 0.04, 6.1, len, M.glass, { col: true });
      this.box(x0, 0.03, mz, 0.06, 0.06, len, M.neonC);
      for (let z = Math.max(a, b); z >= Math.min(a, b) - 0.01; z -= len / Math.max(1, Math.round(len / 3.5))) this.box(x0, 3.05, z, 0.14, 6.1, 0.14, M.black, { col: true });
    }
    this.box(x0, 5.6, cz, 0.2, 1.0, 2.2, M.black);
    // кольцо-светильник
    this.ring(cx, H - 0.3, cz, 4.2, 0.07, M.neonC);
    this.ring(cx, H - 0.3, cz, 2.6, 0.05, M.neonC);
    this.light(cx, H - 1.6, cz, [0.4, 0.85, 1], Math.max(13, H * 1.4), 1.0);
  }
  /** Перевод «глубина от стекла u, вдоль v» → мир. */
  private L(side: number, za: number, zb: number, u: number, v: number): [number, number] {
    return [side * (6 + u), (za + zb) / 2 + v];
  }
  private labFill(kind: string, side: number, za: number, zb: number): void {
    const M = this.M, L = (u: number, v: number): [number, number] => this.L(side, za, zb, u, v);
    const face = side > 0 ? -90 : 90;   // лицом к галерее
    const back = (u: number): number => side * (6 + u);
    const cz = (za + zb) / 2;
    const name = (s: string): void => void this.zones.push({ x0: Math.min(side * 6, side * 20), z0: zb, x1: Math.max(side * 6, side * 20), z1: za, name: s });
    const screens = (n: number, m: pc.Material): void => {
      for (let i = 0; i < n; i++) { const v = (i - (n - 1) / 2) * 3.2; this.box(back(13.75), 3.2, cz + v, 0.06, 1.7, 2.8, m); this.box(back(13.8), 3.2, cz + v, 0.1, 1.85, 2.95, M.black); }
    };
    const sign = (t: string, sub: string, col = '#5fe8ff'): void => { this.plate(side * 6.05, 5.1, cz - 4.6, 3.6, 0.7, side > 0 ? -90 : 90, this.textTex([t, sub], { col, glow: true }), 'lab:' + t, true, 1.4); };
    if (kind === 'bio') {
      name(tx('Сектор биоинженерии'));
      sign(tx('СЕКТОР БИОИНЖЕНЕРИИ'), tx('сборка кожи и мышц хостов'));
      const [x, z] = L(7, 0);
      this.table(x, z, 0);
      this.doll(x, 0.98, z, 'lie', M.doll, 0, 'body_male_rigged');
      this.box(x, 5.1, z, 0.3, 1.8, 0.3, M.steel);
      this.box(x, 4.1, z - 0.5, 0.18, 1.2, 0.18, M.steel, { rx: 30 });
      const scan = this.box(x, 1.25, z, 1.3, 0.02, 0.06, M.neonR, { dyn: true });
      this.anims.push((t) => scan.setLocalPosition(x, 1.25, z + Math.sin(t * 1.3) * 0.95));
      screens(3, M.screenR);
      this.terminal(...L(3, -5), face, tx('Биоинженерия · заказ'), [
        tx('Хост №4471 «Крестьянин»: кожа — третий слой, память — сценарий «урожай».'),
        tx('Если хост спросит, откуда он, ответ один: «Я всегда жил на острове».'),
        tx('Заказ парка на неделю: 40 крестьян, 12 стражников, 1 король.'),
      ]);
    } else if (kind === 'dragon') {
      // Олег 19.10 (3): вместо скелета — Василиск во весь рост (как ездовой в игре: модель 1.7 × 4 → 6.8 м, размах 9.6 м); зал двухсветный
      name(tx('Лаборатория «Проект Василиск»'));
      sign(tx('ПРОЕКТ «ВАСИЛИСК»'), tx('образец 03 · огонь отключён'), '#ff6a48');
      const [x, z] = L(7.5, 0);
      this.prim('cylinder', x, 0.15, z, 10, 0.3, 10, M.black);
      this.ring(x, 0.32, z, 4.9, 0.06, M.neonR);
      this.creature('dragon_basilisk', x, 0.3, z, face, { sc: 4 });
      for (const [a, b] of [[-2, -3], [2, -3], [0, 3]]) this.box(x + a, 8.5, z + b, 0.04, 5, 0.04, M.steel);
      this.boxes.push({ x0: x - 4, z0: z - 5, x1: x + 4, z1: z + 5 });
      this.light(x, 9, z, [1, 0.55, 0.4], 18, 1.2);
      this.light(x - side * 4, 3, z, [0.4, 0.85, 1], 12, 0.8);
      screens(2, M.screenR);
      this.terminal(...L(2.5, 5.5), face, tx('Проект «Василиск»'), [
        tx('Образец 03: Василиск. Рост — 6,8 метра, размах крыльев — 9,6.'),
        tx('Огонь отключён до решения Архитекторов.'),
        tx('Питомцам на поверхности ставят уменьшенную копию: та же прошивка, другой корпус.'),
      ]);
    } else if (kind === 'surmag') {
      // Олег 19.10 (3): настоящий Сурмаг (модель из Кагуна в его игровом росте ×6 → 13.7 м) в высокой колбе; зал в несколько этажей
      name(tx('Зона сдерживания Сурмага'));
      sign(tx('⚠ ЗОНА СДЕРЖИВАНИЯ'), tx('СУРМАГ · ПОЛЕ 61 %'), '#ff4a30');
      const [x, z] = L(7.5, 0);
      this.box(x, 0.01, z, 12.5, 0.02, 14, M.stripes);
      this.prim('cylinder', x, 0.25, z, 10.4, 0.5, 10.4, M.black, { col: true });
      this.prim('cylinder', x, 8, z, 10, 15, 10, this.mat('glassR', { d: [0.3, 0.05, 0.04], e: [0.25, 0.02, 0.01], op: 0.2, gloss: 0.95, spec: [1, 0.8, 0.8], two: true }));
      for (const y of [0.52, 5, 10, 15.4]) this.ring(x, y, z, 5.02, 0.08, M.neonR);
      const sm = this.creature('dark_surmag_v2', x, 0.5, z, face, { sc: 6 });
      const lr = this.light(x, 7, z, [1, 0.12, 0.06], 22, 1.6);
      this.light(x, 15, z, [1, 0.3, 0.2], 18, 1.0);
      this.anims.push((t) => { sm.setLocalPosition(x, 0.5 + Math.sin(t * 0.6) * 0.12, z); lr.light!.intensity = 1.3 + Math.sin(t * 2.1) * 0.6 + (Math.random() < 0.02 ? 1.5 : 0); });
      screens(2, M.screenR);
      this.terminal(...L(1.2, -6.5), face, tx('Сурмаг · отчёт'), [
        tx('Сурмаг выходил из сценария три раза. Каждый раз — ночью.'),
        tx('Рост — 13,7 метра. Поле сдерживания: 61 %. Рекомендация: не стучать по стеклу.'),
      ]);
      this.fogSheet(x, 0.2, z, 13, 14, true);
    } else if (kind === 'morak') {
      name(tx('Камеры Мораков'));
      sign(tx('КАМЕРЫ МОРАКОВ'), tx('исследование · не кормить'));
      for (let k = -1; k <= 1; k++) {   // Олег 19.10 (3): настоящие Мораки (как в мире: модель × 1.3 → ~4.2 м)
        const [x, z] = L(10, k * 4.7);
        this.cage(x, z, 4, 5.4);
        const mk = this.creature('planet_morak', x, 0.12, z, face + (k * 25), { sc: 1.3 });
        const ph = k * 2.1;
        this.anims.push((t) => mk.setLocalEulerAngles(Math.sin(t * 0.7 + ph) * 2, face + k * 25 + Math.sin(t * 0.2 + ph) * 10, 0));
      }
      this.terminal(...L(3, 0), face, tx('Мораки · заметки'), [
        tx('Мораков собирают из древесины верхнего леса и списанных хостов.'),
        tx('Они сидят на деревьях, потому что так их научили. Сами они не помнят, что умеют ходить.'),
      ]);
      this.light(L(10, 0)[0], 1, cz, [1, 0.6, 0.2], 8, 0.6);
    } else if (kind === 'lumin') {
      name(tx('Центр наблюдения Люминов'));
      sign(tx('ЦЕНТР НАБЛЮДЕНИЯ ЛЮМИНОВ'), tx('фонари парка'));
      const [x, z] = L(9.5, 0);
      this.box(x, 3, z, 6, 6, 9, M.glassC, { col: true });
      this.box(x, 0.1, z, 6.2, 0.2, 9.2, M.black);
      // Олег 20.10: в колбе — настоящие Люмины из игры (модель × 1.9 → ~3.2 м, как в мире), медленно летают и поворачиваются
      for (let k = 0; k < 3; k++) {
        const ph = k * 2.1, oz = (k - 1) * 2.6;
        const lm = this.creature('planet_lumin', x, 0.4, z + oz, face, { sc: 1.9 });
        this.anims.push((t) => {
          lm.setLocalPosition(x + Math.sin(t * 0.35 + ph) * 1.1, 0.5 + (Math.sin(t * 0.6 + ph) * 0.5 + 0.5) * 1.6, z + oz + Math.cos(t * 0.3 + ph) * 0.6);
          lm.setLocalEulerAngles(0, face + Math.sin(t * 0.2 + ph) * 40, 0);
        });
      }
      this.light(x, 3, z, [0.45, 0.95, 1], 14, 1.6);
      const [dx, dz] = L(3.5, 0);
      this.box(dx, 0.85, dz, 1.2, 0.1, 5, M.black);
      this.box(dx + side * 0.3, 1.2, dz, 0.05, 0.6, 4.6, M.screenC, { rz: side * 20 });
      for (const v of [-1.5, 0, 1.5]) this.chair(...L(2.4, v), face + 180);
      this.terminal(...L(2.5, -6), face, tx('Люмины · наблюдение'), [
        tx('Люмины — фонари парка. Каждый светит ровно настолько, сколько гостей рядом.'),
        tx('Когда Люмина убивают, его шахта остаётся. Шахты ведут вниз. Сюда.'),
      ]);
    } else if (kind === 'dolls') {
      name(tx('Кукольная мастерская'));
      sign(tx('КУКОЛЬНАЯ МАСТЕРСКАЯ'), tx('сборка хостов · линия 2'));
      this.box(back(7), 5.6, cz, 0.25, 0.25, 15, M.steel);
      for (let k = 0; k < 5; k++) {
        const v = (k - 2) * 2.8;
        const [x, z] = L(7, v);
        this.box(x, 4.35, z, 0.03, 2.5, 0.03, M.steel);
        this.doll(x, 2.2, z, 'hang', M.doll, face, ['body_female_v3', 'body_male_rigged', 'worker_peasant', 'girl_ingrid', 'eric'][k]);
      }
      const [tx0, tz0] = L(11.5, 0);
      this.box(tx0, 0.9, tz0, 2.2, 0.12, 9, M.steel);
      this.box(tx0, 0.45, tz0, 2, 0.9, 8.6, M.black, { col: true });
      for (let k = 0; k < 6; k++) this.prim('sphere', tx0, 1.08, tz0 - 3.6 + k * 1.45, 0.24, 0.3, 0.26, M.doll);
      screens(2, M.screenC);
      this.terminal(...L(3, 5.5), face, tx('Мастерская · памятка'), [
        tx('Порядок сборки: тело, руки, голос, сценарий.'),
        tx('Лицо выдаётся последним. Пока лица нет, кукла не знает, кто она.'),
      ]);
    } else if (kind === 'nafte') {
      name(tx('Лаборатории эволюции Нафтов'));
      sign(tx('ЭВОЛЮЦИЯ НАФТОВ'), tx('образцы N-7 … N-9'), '#ffb347');
      for (let k = -1; k <= 1; k++) {   // Олег 19.10 (3): настоящие Нафты (как в мире: модель × 1.7 → ~2.9 м), по колено в нефти
        const [x, z] = L(9.5, k * 4.4);
        this.prim('cylinder', x, 0.2, z, 3.4, 0.4, 3.4, M.black, { col: true });
        this.prim('cylinder', x, 2.6, z, 3, 4.4, 3, M.glass);
        this.prim('cylinder', x, 0.4 + (0.5 + k * 0.2) / 2, z, 2.9, 0.5 + k * 0.2, 2.9, M.oil);
        this.ring(x, 4.85, z, 1.52, 0.05, this.mat('amber', { e: [1, 0.55, 0.12], ei: 2.6 }));
        const nf = this.creature('planet_oilfiend', x, 0.4, z, face + k * 20, { sc: 1.7 });
        const ph = k * 1.3;
        this.anims.push((t) => nf.setLocalPosition(x, 0.4 + Math.sin(t * 0.9 + ph) * 0.05, z));
        this.box(x, 5.6, z, 0.25, 1.2, 0.25, M.steel);
      }
      this.light(L(8, 0)[0], 3.5, cz, [1, 0.55, 0.15], 12, 1.1);
      this.terminal(...L(3, -5.5), face, tx('Нафты · эволюция'), [
        tx('Нафты — нефть, которой дали волю.'),
        tx('Образец N-9 пытается принять форму человека. Причина неизвестна.'),
      ]);
    } else if (kind === 'wolves') {
      // Олег 19.10 (3): «добавь волков, чтобы было видно, что над ними тоже работали» — виварий: 5 волков из мира на стендах
      name(tx('Виварий · ночные волки'));
      sign(tx('ВИВАРИЙ'), tx('волки · ночная смена парка'));
      for (let k = 0; k < 5; k++) {
        const u = k % 2 ? 10.5 : 6.5, v = (k - 2) * 3.1;
        const [x, z] = L(u, v);
        this.prim('cylinder', x, 0.12, z, 2.6, 0.24, 2.6, M.black);
        this.ring(x, 0.26, z, 1.25, 0.04, M.neonC);
        const scan = this.ring(x, 0.3, z, 1.35, 0.025, M.neonR, { dyn: true });
        const ph = k * 1.3;
        this.anims.push((t) => scan.setLocalPosition(x, 0.3 + (Math.sin(t * 0.8 + ph) * 0.5 + 0.5) * 1.6, z));
        this.creature('planet_wolf_rig', x, 0.24, z, face + (k - 2) * 28, {});
        this.boxes.push({ x0: x - 1.3, z0: z - 1.3, x1: x + 1.3, z1: z + 1.3 });
      }
      screens(2, M.screenC);
      this.terminal(...L(2.5, -6.5), face, tx('Виварий · журнал'), [
        tx('Волки — ночная смена парка. Светятся, чтобы гости видели их издалека и успевали испугаться.'),
        tx('Стаю собирают заново каждый вечер. Вожака — из тех, кто дольше всех не сдавался.'),
      ]);
    } else if (kind === 'horses') {
      // Олег 19.10 (3): лошади тоже «с конвейера» — конюшня ездовых хостов: ишак, конь, королевские кони
      name(tx('Конюшня · ездовые хосты'));
      sign(tx('КОНЮШНЯ'), tx('ездовые хосты · прошивка дорог'), '#ffb347');
      const kinds = ['donkey', 'horse', 'horse_royal', 'horse_king'];
      kinds.forEach((mdl, k) => {
        const [x, z] = L(8, (k - 1.5) * 3.6);
        this.box(x, 0.1, z, 3.4, 0.2, 2.6, M.black);
        this.box(x - side * 1.7, 0.02, z, 0.06, 0.02, 2.6, M.neonC);
        this.box(x, 3.6, z, 0.12, 0.12, 2.8, M.steel);
        for (const s of [-1, 1]) this.box(x, 2.6, z + s * 1.3, 0.04, 2, 0.04, M.steel);
        this.creature(mdl, x, 0.2, z, face, {});
        this.boxes.push({ x0: x - 1.7, z0: z - 1.3, x1: x + 1.7, z1: z + 1.3 });
      });
      screens(2, M.screenR);
      this.terminal(...L(2.5, 6.5), face, tx('Конюшня · памятка'), [
        tx('Ишаки и кони — ездовые хосты. Каждый знает дорогу домой: её прошивают вместе с картой материка.'),
        tx('Королевских коней собирают вручную. Им положено бояться только дракона.'),
      ]);
    } else if (kind === 'archive') {
      name(tx('Хранилище архива памяти'));
      sign(tx('АРХИВ ПАМЯТИ'), tx('записи гостей · хранить вечно'));
      for (const u of [5, 8.5, 12]) for (let k = 0; k < 4; k++) {
        const [x, z] = L(u, -5.4 + k * 3.6);
        this.box(x, 1.25, z, 1.1, 2.5, 3, M.black, { col: true });
        this.box(x - side * 0.56, 1.25, z, 0.02, 2.3, 2.8, M.leds);
        this.box(x + side * 0.56, 1.25, z, 0.02, 2.3, 2.8, M.leds);
      }
      this.anims.push((t) => { M.leds.emissiveMapOffset.set(Math.floor(t * 3) * 0.37, Math.floor(t * 2) * 0.21); M.leds.update(); });
      this.terminal(...L(2.2, 0), face, tx('Архив памяти'), [
        tx('Здесь хранится всё, что гости делали наверху.'),
        tx('Каждый срубленный лес, каждая битва, каждое «я король» — записано.'),
        tx('Память хостов стирают каждую ночь. Память гостей — никогда.'),
      ]);
      this.fogSheet(L(8.5, 0)[0], 0.2, cz, 13, 15);
    } else if (kind === 'security') {
      name(tx('Пост наблюдения за парком'));
      sign(tx('ПОСТ НАБЛЮДЕНИЯ'), tx('камеры поверхности: 12 840'));
      const feeds = [0, 1, 2, 3].map((k) => this.feedTex(k));
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const v = (c - 1.5) * 3.3;
        const p = this.plate(back(13.7), 1.6 + r * 1.75, cz + v, 3.1, 1.6, side > 0 ? -90 : 90, feeds[(r * 4 + c) % 4]!, 'feed' + ((r * 4 + c) % 4), false, 1.2);
        void p;
        this.box(back(13.8), 1.6 + r * 1.75, cz + v, 0.1, 1.7, 3.2, M.black);
      }
      const [dx, dz] = L(9, 0);
      this.box(dx, 0.85, dz, 1.4, 0.12, 7, M.black, { col: true });
      for (const v of [-2.2, 0, 2.2]) this.chair(...L(7.8, v), face + 180);
      this.terminal(...L(3, -5.5), face, tx('Наблюдение · сводка'), [
        tx('Камер на поверхности: 12 840. Работают: 12 839.'),
        tx('Камера 0412 смотрит на Остров Нубов. Кто-то только что помахал в неё рукой.'),
      ]);
    } else if (kind === 'incident') {
      name(tx('Сектор инцидента 0019 · закрыт'));
      sign(tx('⚠ СЕКТОР ЗАКРЫТ'), tx('ИНЦИДЕНТ 0019'), '#ff3b2a');
      const [x, z] = L(7, 1);
      this.box(x, 0.45, z, 2.4, 0.15, 1.1, M.steel, { rz: 72, rx: 8 });
      this.doll(x + side * 2.2, 0.16, z - 2, 'floor', M.doll, 40, 'warrior_rigged');
      const lr = this.light(x, 4.5, z, [1, 0.08, 0.05], 14, 2);
      this.anims.push((t) => { lr.light!.intensity = Math.max(0, Math.sin(t * 5)) * 2.6; });
      const holo = this.plate(L(7, -4)[0], 2.4, cz - 4, 3.2, 1.1, face, this.textTex([tx('ХОСТ ВЫШЕЛ ИЗ СЦЕНАРИЯ'), tx('местонахождение неизвестно')], { col: '#ff3b2a', glow: true }), 'inc', true, 1.8);
      this.anims.push((t) => { holo.enabled = Math.sin(t * 13) > -0.6 || Math.random() < 0.5; });
      this.terminal(...L(2.5, 5.5), face, tx('Инцидент 0019'), [
        tx('Хост вышел из сценария и разбил стекло.'),
        tx('Сектор закрыт. Персонал эвакуирован. Хост не найден.'),
        tx('Последняя запись камеры: он шёл к лестнице наверх.'),
      ]);
      this.fogSheet(x, 0.2, cz, 13, 15, true);
    }
  }

  // ── Зал ядра CROWN CORE: круг R=20 вокруг (0,−130) ──
  private buildChamber(): void {
    const M = this.M, cx = 0, cz = -130, R = 20, H = 26;
    this.zones.push({ x0: -20, z0: -150, x1: 20, z1: -110, name: tx('Зал ядра CROWN CORE · разум парка') });
    this.prim('cylinder', cx, -0.11, cz, R * 2 + 1, 0.2, R * 2 + 1, this.mat('fc', { d: [0.5, 0.52, 0.55], dmap: this.T.dark, tile: [14, 14], gloss: 0.88, spec: [0.25, 0.25, 0.28] }));
    const N = 40;
    for (let i = 0; i < N; i++) {
      const th = i / N * Math.PI * 2;
      const dN = Math.abs(th - Math.PI / 2), dW = Math.abs(th - Math.PI), dE = Math.min(th, Math.PI * 2 - th);
      if (dN < 0.33 || dW < 0.12 || dE < 0.12) {
        this.box(cx + Math.cos(th) * (R + 0.3), H / 2 + 2.6, cz + Math.sin(th) * (R + 0.3), 3.25, H - 5.2, 0.6, M.metal, { ry: (-th - Math.PI / 2) * pc.math.RAD_TO_DEG });
        continue;
      }
      this.box(cx + Math.cos(th) * (R + 0.3), H / 2, cz + Math.sin(th) * (R + 0.3), 3.25, H, 0.6, M.metal, { ry: (-th - Math.PI / 2) * pc.math.RAD_TO_DEG });
    }
    for (const [y, m] of [[0.05, M.neonC], [8, M.neonR], [16, M.neonC], [24, M.neonR]] as [number, pc.Material][]) this.ring(cx, y, cz, R - 0.15, 0.09, m);
    // пьедестал и ядро
    this.prim('cylinder', cx, 0.6, cz, 7, 1.2, 7, M.black);
    this.ring(cx, 1.22, cz, 3.45, 0.06, M.neonC);
    this.prim('cylinder', cx, 5.5, cz, 1.2, 9, 1.2, M.beam, { dyn: true });
    const coreM = this.mat('core', { e: [0.75, 0.97, 1], ei: 5 });
    const core = this.prim('sphere', cx, 10, cz, 5, 5, 5, coreM, { dyn: true });
    const rings: pc.Entity[] = [];
    for (let k = 0; k < 3; k++) {
      const piv = new pc.Entity('ring', this.app); piv.setLocalPosition(cx, 10, cz); this.root.addChild(piv);
      this.ring(0, 0, 0, 4.5 + k * 1.2, 0.1, k === 1 ? M.neonR : M.neonC, { parent: piv, dyn: true });
      rings.push(piv);
    }
    const lc = this.light(cx, 10, cz, [0.5, 0.9, 1], 45, 2.2);
    this.anims.push((t) => {
      const p = 1 + Math.sin(t * 1.6) * 0.06;
      core.setLocalScale(5 * p, 5 * p, 5 * p);
      coreM.emissiveIntensity = 4.5 + Math.sin(t * 1.6) * 1.2; coreM.update();
      rings[0]!.setLocalEulerAngles(t * 25, t * 9, 0);
      rings[1]!.setLocalEulerAngles(60, t * -18, t * 12);
      rings[2]!.setLocalEulerAngles(t * -14, 30, t * 20);
      lc.light!.intensity = 2 + Math.sin(t * 1.6) * 0.4;
    });
    // кабели от ядра к стенам
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 + 0.2;
      const x2 = Math.cos(a) * R, z2 = Math.sin(a) * R, y2 = 20;
      const dx = x2, dz = z2, dy = y2 - 10, len = Math.hypot(dx, dy, dz);
      const piv = new pc.Entity('cable', this.app);
      piv.setLocalPosition(cx + dx / 2, 10 + dy / 2, cz + dz / 2);
      piv.lookAt(new pc.Vec3(cx + x2, y2, cz + z2));
      this.root.addChild(piv);
      this.prim('cylinder', 0, 0, 0, 0.35, len, 0.35, M.black, { parent: piv, rx: 90 });
    }
    this.light(cx, 6, cz + 14, [1, 0.4, 0.3], 16, 0.9);
    this.light(cx - 14, 6, cz, [0.4, 0.9, 1], 16, 0.8);
    this.light(cx + 14, 6, cz, [0.4, 0.9, 1], 16, 0.8);
    this.plate(cx, 17, cz, 14, 2.2, 0, this.textTex([tx('CROWN CORE · СИМУЛЯЦИЯ ИДЁТ'), tx('аптайм 2 914 дней · сбоев 0,018 %')], { col: '#8ff2ff', glow: true }), 'core-holo', true, 1.4);
    this.plate(cx, 17, cz, 14, 2.2, 180, this.textTex([tx('CROWN CORE · СИМУЛЯЦИЯ ИДЁТ'), tx('аптайм 2 914 дней · сбоев 0,018 %')], { col: '#8ff2ff', glow: true }), 'core-holo', true, 1.4);
    this.plate(-17.5, 4.5, cz, 4, 0.7, 90, this.textTex([tx('← РЕАКТОРНАЯ ШАХТА · СОБОР КРИОСНА')], { col: '#5fe8ff', h: 128, glow: true }), 'toW', true, 1.4);
    this.plate(17.5, 4.5, cz, 4, 0.7, -90, this.textTex([tx('ЗАЛ АРХИТЕКТОРОВ →')], { col: '#ff6a48', h: 128, glow: true }), 'toE', true, 1.4);
    this.terminal(cx + 6.5, cz + 9, 200, tx('CROWN CORE · консоль'), [
      tx('CROWN CORE — разум парка.'),
      tx('Солнце, луна, погода, кровавая луна — всё это решения ядра.'),
      tx('Симуляция идёт без перерыва 2 914 дней.'),
      tx('Запрос ядру: «Знают ли гости?» Ответ: «Пока нет».'),
    ]);
    this.camera(-5, 7, -111.5);
    this.buildLifts(cx, cz, R);   // Олег 21.10: лифты на материки
    this.fogSheet(cx, 0.3, cz, 34, 34);
  }

  // ── Реакторная шахта: x −60..−20, z −142..−118, мост поперёк, вниз — тысячи уровней ──
  private buildShaft(): void {
    const M = this.M, X0 = -60, X1 = -20, Z0 = -142, Z1 = -118, Y0 = -300, Y1 = 14;
    this.zones.push({ x0: X0, z0: Z0, x1: X1, z1: Z1, name: tx('Реакторная шахта · уровней ниже: 4 096') });
    const win = (key: string, tw: number, th: number): pc.StandardMaterial => this.mat('win' + key, { d: [0.05, 0.055, 0.06], e: [1, 1, 1], ei: 1.3, emap: this.T.windows, tile: [tw, th], gloss: 0.5 });
    const H = Y1 - Y0;
    this.box((X0 + X1) / 2, (Y0 + Y1) / 2, Z0 - 0.2, X1 - X0, H, 0.4, win('ns', 5, H / 8));
    this.box((X0 + X1) / 2, (Y0 + Y1) / 2, Z1 + 0.2, X1 - X0, H, 0.4, win('ns', 5, H / 8));
    for (const x of [X0, X1]) {
      this.box(x, (Y0 - 0.3) / 2, (Z0 + Z1) / 2, 0.4, -Y0 - 0.3, Z1 - Z0, win('ew', 3, (-Y0) / 8));
      this.box(x, Y1 / 2, (Z0 - 131.5) / 2, 0.4, Y1, -131.5 - Z0, M.metal);
      this.box(x, Y1 / 2, (-128.5 + Z1) / 2, 0.4, Y1, Z1 + 128.5, M.metal);
      this.box(x, (4.2 + Y1) / 2, -130, 0.4, Y1 - 4.2, 3, M.metal);
    }
    this.box((X0 + X1) / 2, Y1, (Z0 + Z1) / 2, X1 - X0, 0.3, Z1 - Z0, M.black);
    for (let y = -6; y > Y0; y -= 14) {
      const m = (Math.round(-y / 14) % 3 === 0) ? M.neonR : M.neonC;
      this.box((X0 + X1) / 2, y, Z0 + 0.05, X1 - X0, 0.18, 0.12, m);
      this.box((X0 + X1) / 2, y, Z1 - 0.05, X1 - X0, 0.18, 0.12, m);
      this.box(X0 + 0.05, y, (Z0 + Z1) / 2, 0.12, 0.18, Z1 - Z0, m);
      this.box(X1 - 0.05, y, (Z0 + Z1) / 2, 0.12, 0.18, Z1 - Z0, m);
      if (Math.round(-y / 14) % 4 === 2) this.box((X0 + X1) / 2, y - 1, -124 - (y % 3), X1 - X0, 0.2, 1.4, M.black);   // переходы внизу
    }
    // мост
    this.box((X0 + X1) / 2, -0.15, -130, X1 - X0, 0.3, 3, M.steel);
    this.box((X0 + X1) / 2, 0.02, -130, X1 - X0, 0.02, 0.1, M.neonC);
    for (const s of [-1, 1]) {
      this.box((X0 + X1) / 2, 1.05, -130 + s * 1.45, X1 - X0, 0.06, 0.06, M.steel);
      this.box((X0 + X1) / 2, 0.08, -130 + s * 1.45, X1 - X0, 0.05, 0.05, M.neonR);
      for (let x = X0 + 1; x < X1; x += 2.5) this.box(x, 0.52, -130 + s * 1.45, 0.06, 1.05, 0.06, M.steel);
    }
    // лифт Л-12 — ходит сам
    const lift = new pc.Entity('lift', this.app); this.root.addChild(lift);
    this.box(0, 0, 0, 4, 0.3, 4, M.black, { parent: lift, dyn: true });
    this.box(0, 0.16, 0, 3.6, 0.02, 3.6, M.neonR, { parent: lift, dyn: true });
    const ll = new pc.Entity('ll', this.app); ll.addComponent('light', { type: 'omni', color: C(1, 0.3, 0.2), range: 12, intensity: 1.5, castShadows: false, layers: [this.layer.id] }); ll.setLocalPosition(0, 1, 0); lift.addChild(ll);
    this.anims.push((t) => { const k = (t * 0.05) % 2, y = k < 1 ? -220 + k * 228 : 8 - (k - 1) * 228; lift.setLocalPosition(-30, y, -123); });
    this.light(-40, 6, -130, [0.4, 0.9, 1], 22, 1.2);
    this.light(-40, -30, -130, [1, 0.35, 0.25], 40, 1.4);
    this.plate(-40, 5.5, -129.99 + 10, 9, 1.3, 180, this.textTex([tx('РЕАКТОРНАЯ ШАХТА'), tx('уровней ниже: 4 096 · не наклоняться')], { col: '#ff6a48', glow: true }), 'shaft', true, 1.4);
    this.terminal(-23.5, -131.6, 0, tx('Шахта · лифт Л-12'), [
      tx('Реакторная шахта. Уровней ниже: 4 096.'),
      tx('Лифт Л-12 ходит сам. Кого он возит — не записано.'),
    ]);
  }

  // ── Собор криосна: x −100..−60, z −150..−110 ──
  private buildCathedral(): void {
    const M = this.M, X0 = -100, X1 = -60, Z0 = -150, Z1 = -110, H = 26;
    this.zones.push({ x0: X0, z0: Z0, x1: X1, z1: Z1, name: tx('Собор криосна · 12 480 спящих') });
    this.box((X0 + X1) / 2, -0.1, (Z0 + Z1) / 2, X1 - X0, 0.2, Z1 - Z0, this.mat('fcat', { d: [0.4, 0.42, 0.45], dmap: this.T.dark, tile: [12, 12], gloss: 0.88, spec: [0.22, 0.22, 0.25] }));
    this.wall(X0, Z1, X1, Z1, 0, H, M.metal); this.wall(X0, Z0, X1, Z0, 0, H, M.metal); this.wall(X0, Z0, X0, Z1, 0, H, M.metal);
    this.wall(X1, Z0, X1, -142, 0, H, M.metal); this.wall(X1, -118, X1, Z1, 0, H, M.metal); this.box(X1, (14 + H) / 2, -130, 0.4, H - 14, 24, M.metal);
    // колонны и стрельчатые арки
    for (let x = X0 + 4; x < X1 - 1; x += 6) {
      for (const z of [-121.5, -138.5]) this.box(x, 8, z, 1, 16, 1, M.black, { col: true });
      const len = Math.hypot(8.5, 8.5);
      this.box(x, 20.2, -125.75, 0.6, len, 0.6, M.black, { rx: 45 });
      this.box(x, 20.2, -134.25, 0.6, len, 0.6, M.black, { rx: -45 });
      this.box(x, 16.1, -121.5, 0.12, 0.12, 0.9, M.neonC);
      this.box(x, 16.1, -138.5, 0.12, 0.12, 0.9, M.neonC);
    }
    this.box((X0 + X1) / 2, 24.2, -130, X1 - X0, 0.5, 0.5, M.neonC);
    // витраж-экран в торце
    const vit = this.tex(512, 1024, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#1fd6ff'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(40, h); g.lineTo(40, 380); g.quadraticCurveTo(w / 2, -60, w - 40, 380); g.lineTo(w - 40, h); g.stroke();
      for (let i = 0; i < 60; i++) { g.strokeStyle = Math.random() < 0.3 ? 'rgba(255,70,50,0.8)' : 'rgba(40,220,255,0.55)'; g.lineWidth = 2 + Math.random() * 3; g.beginPath(); const x = 60 + Math.random() * (w - 120), y = 300 + Math.random() * (h - 320); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 140, y); g.lineTo(x + (Math.random() - 0.5) * 140, y + Math.random() * 120); g.stroke(); }
      g.fillStyle = '#ffd36b'; g.shadowColor = '#ffd36b'; g.shadowBlur = 30;
      g.beginPath(); const cy = 330; g.moveTo(w / 2 - 110, cy + 60); g.lineTo(w / 2 - 110, cy - 30); g.lineTo(w / 2 - 55, cy + 10); g.lineTo(w / 2, cy - 60); g.lineTo(w / 2 + 55, cy + 10); g.lineTo(w / 2 + 110, cy - 30); g.lineTo(w / 2 + 110, cy + 60); g.closePath(); g.fill();
    });
    this.plate(X0 + 0.3, 12, -130, 11, 22, 90, vit, 'vit', false, 1.4);
    // капсулы
    for (const z of [-114.5, -118.2, -141.8, -145.5]) for (let x = X0 + 5; x < X1 - 2; x += 4.2) this.pod(x, z);
    for (let k = 0; k < 4; k++) this.light(X0 + 6 + k * 10, 4, -130, [0.35, 0.85, 1], 18, 1.0);
    this.light(X0 + 3, 12, -130, [0.5, 0.8, 1], 20, 1.2);
    this.plate(X1 - 0.4, 6.5, -130, 9, 1.4, -90, this.textTex([tx('СОБОР КРИОСНА'), tx('персонал: 12 480 · пробуждение отложено')], { col: '#8ff2ff', glow: true }), 'cat', true, 1.5);
    this.terminal(X1 - 5, -126.5, -90, tx('Криосон · журнал'), [
      tx('Криосон: 12 480 человек персонала.'),
      tx('Пробуждение отложено ядром. Причина: «парк ещё не готов».'),
      tx('Капсула 0001 пуста.'),
    ]);
    this.fogSheet(-80, 0.25, -130, 38, 38);
    this.fogSheet(-80, 0.7, -116, 38, 8);
    this.fogSheet(-80, 0.7, -144, 38, 8);
  }

  // ── Зал Архитекторов: x 20..50, z −145..−115 ──
  // ── Олег 22.10: андроиды «Ivory Sentinel» — ходят по всем залам, сидят за пультами лабораторий, работают за столами с пробирками и микроскопами ──
  private buildDroids(): void {
    type Seat = { x: number; z: number; node: number; busy: boolean; side?: number; face?: number; kind?: 'tube' | 'scope' };
    // граф дорожек; w — широкое место, там каждый андроид идёт своей полосой
    const nodes: { x: number; z: number; w: boolean; nb: number[] }[] = [];
    const node = (x: number, z: number, w = false): number => { nodes.push({ x, z, w, nb: [] }); return nodes.length - 1; };
    const link = (a: number, b: number): void => { nodes[a]!.nb.push(b); nodes[b]!.nb.push(a); };
    const chain = (...ids: number[]): void => { for (let i = 1; i < ids.length; i++) link(ids[i - 1]!, ids[i]!); };
    const gal: number[] = [];
    for (let i = 0; i < 6; i++) gal.push(node(0, -10 - 18 * i, true));
    const galEnd = node(0, -108, true);
    chain(...gal, galEnd);
    // зал ядра: кольцо вокруг пьедестала; проёмы на запад (мост) и восток (Архитекторы)
    const oct: number[] = [];
    for (let i = 0; i < 8; i++) oct.push(node(Math.cos(i * Math.PI / 4) * 13.5, -130 + Math.sin(i * Math.PI / 4) * 13.5, true));
    for (let i = 0; i < 8; i++) link(oct[i]!, oct[(i + 1) % 8]!);
    link(galEnd, oct[2]!);
    const cw = node(-19.5, -130), ce = node(19.5, -130);
    link(oct[4]!, cw); link(oct[0]!, ce);
    // мост над шахтой → собор криосна (проход между колоннами)
    const k1 = node(-64, -130, true), k2 = node(-80, -126, true), k3 = node(-95, -130, true), k4 = node(-80, -134, true);
    chain(cw, node(-60.5, -130), k1, k2, k3, k4, k1);
    // зал Архитекторов — вокруг стола, дверь на север в лаборатории
    const a1 = node(24, -130, true), a2 = node(35, -119, true), a3 = node(46, -130, true), a4 = node(35, -141, true);
    chain(ce, node(21.5, -130), a1, a2, a3, a4, a1);
    const hall = [[node(35, -113), node(35, -89)], [node(35, -85), node(35, -61)]] as [number, number][];
    chain(a2, hall[0]![0], hall[0]![1], hall[1]![0], hall[1]![1]);
    const hubs = [oct[1]!, oct[3]!, oct[5]!, oct[6]!, oct[7]!, k2, k3, k4, a1, a3, a4, hall[0]![1], hall[1]![1], gal[1]!, gal[4]!];
    // места: пульты в лабораториях галереи и столы в лабораториях андроидов
    const desk: Seat[] = [], bench: Seat[] = [];
    for (const t of this.terms) {
      const ax = Math.abs(t.x);
      if (ax < 7.3 || ax > 19 || t.z > -2 || t.z < -110) continue;   // только пульты лабораторий, не впритык к стеклу
      const side = Math.sign(t.x), i = Math.round((-10 - t.z) / 18), cz = -10 - 18 * i;
      const x = t.x - side * 1.5, sn = node(x, t.z);
      chain(gal[i]!, node(side * 5.6, cz), node(side * 7, cz), node(side * 7, t.z), sn);
      desk.push({ x, z: t.z, node: sn, busy: false, side });
    }
    for (const b of this.benches) {
      const an = node(35, b.z, true), sn = node(b.x, b.z);
      link(an, hall[b.hall]![0]); link(an, hall[b.hall]![1]); link(an, sn);
      bench.push({ x: b.x, z: b.z, node: sn, busy: false, face: b.face, kind: b.kind });
    }
    const seats = [...desk, ...bench];
    if (!seats.length || !this.o.glb) return;
    for (const s of desk) {   // табурет у пульта (Олег 22.10 (5): андроиды ещё на голову выше — табурет тоже)
      this.prim('cylinder', s.x - s.side! * 0.1, 0.64, s.z, 0.67, 1.28, 0.67, this.M.steel);
      this.prim('cylinder', s.x - s.side! * 0.1, 1.31, s.z, 1.07, 0.1, 1.07, this.M.black);
    }
    const way = (a: number, b: number): number[] => {   // кратчайший путь по графу, без стартового узла
      const n = nodes.length, d = new Array<number>(n).fill(Infinity), pv = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
      d[a] = 0;
      for (;;) {
        let u = -1;
        for (let i = 0; i < n; i++) if (!done[i] && d[i]! < Infinity && (u < 0 || d[i]! < d[u]!)) u = i;
        if (u < 0 || u === b) break;
        done[u] = true;
        for (const v of nodes[u]!.nb) { const nd = d[u]! + Math.hypot(nodes[u]!.x - nodes[v]!.x, nodes[u]!.z - nodes[v]!.z); if (nd < d[v]!) { d[v] = nd; pv[v] = u; } }
      }
      const out: number[] = [];
      for (let v = b; v >= 0 && v !== a; v = pv[v]!) out.unshift(v);
      return out;
    };
    // Олег 22.10 (2): вдвое крупнее, идут вдвое медленнее, спина прямая, руки опущены, плечи и бёдра не качаются
    // Олег 22.10 (5): ещё на голову выше — рост 4,1 м
    // Олег 22.10 (6): андроиды меньше микроскопа — ещё вдвое крупнее (шаг и скорость вместе с ростом)
    // Олег 23.10: всё в 1,5 раза меньше (было H 8,2)
    const N = 16, SPEED = 0.567, H = 5.47, SEAT_HIP = 1.61, STRIDE = 3.64;
    const STILL = /^(Hips|Spine\d*|(Left|Right)(Shoulder|Arm|ForeArm|Hand.*))$/;
    const pick = (not?: Seat): Seat => {
      let free = (Math.random() < 0.55 ? bench : desk).filter((s) => !s.busy && s !== not);
      if (!free.length) free = seats.filter((s) => !s.busy && s !== not);
      const s = free.length ? free[Math.floor(Math.random() * free.length)]! : seats[Math.floor(Math.random() * seats.length)]!;
      s.busy = true;
      return s;
    };
    void this.o.glb('assets/models/android_sentinel.glb').then((res) => {
      if (!res || this.closing) return;
      const src = (res as unknown as { animations: pc.Asset[] }).animations?.[0]?.resource as pc.AnimTrack | undefined;
      // из ходьбы выкидываем повороты спины, плеч, рук и бёдер — двигаются только ноги и голова
      const track = src ? new pc.AnimTrack(src.name, src.duration, src.inputs, src.outputs, src.curves.filter((cv) => !(cv.paths as unknown as { entityPath: string[]; propertyPath: string[] }[]).some((ph) => {
        // пути кривых в glb — объекты { entityPath, propertyPath }, не строки
        const bone = (ph.entityPath?.[ph.entityPath.length - 1] ?? '').replace(/^.*:/, '');
        return ph.propertyPath?.[0] === 'localRotation' && STILL.test(bone);
      }))) : undefined;
      for (let k = 0; k < N; k++) {
        const r = this.inst(res, '');
        if (!r) return;
        const { n, bb } = r, m = n.children[0] as pc.Entity;
        const hh = bb.halfExtents.y * 2, sc = hh > 0.05 ? H / hh : 1, c = bb.center, lo = c.y - bb.halfExtents.y;
        n.setLocalScale(sc, sc, sc);
        n.setLocalPosition(-c.x * sc, -lo * sc, -c.z * sc);
        const hold = new pc.Entity('uw-droid', this.app), body = new pc.Entity('uw-droid-b', this.app);
        hold.addChild(body); body.addChild(n); this.root.addChild(hold);
        // исходная поза костей — чтобы садиться из неё, а не из середины шага
        const bind: { g: pc.GraphNode; p: pc.Vec3; q: pc.Quat }[] = [];
        const walk = (g: pc.GraphNode): void => { bind.push({ g, p: g.getLocalPosition().clone(), q: g.getLocalRotation().clone() }); for (const ch of g.children) walk(ch); };
        walk(m);
        const B = (nm: string): pc.GraphNode | null => m.findByName('smartrig:' + nm);
        if (track) { m.addComponent('anim', { activate: true }); m.anim!.assignAnimation('walk', track); }
        const aim = (b: pc.GraphNode | null, child: string, want: pc.Vec3): void => {
          const ch = B(child);
          if (!b || !ch) return;
          const dir = ch.getPosition().clone().sub(b.getPosition());
          if (dir.lengthSq() < 1e-8) return;
          dir.normalize();
          const w = want.clone().normalize(), ax = new pc.Vec3().cross(dir, w), sn = ax.length();
          if (sn < 1e-5) return;
          b.setRotation(new pc.Quat().setFromAxisAngle(ax.mulScalar(1 / sn), Math.atan2(sn, dir.dot(w)) * pc.math.RAD_TO_DEG).mul(b.getRotation()));
        };
        const tap: { g: pc.GraphNode; q: pc.Quat; a: number; f: number }[] = [];
        let head: { g: pc.GraphNode; q: pc.Quat } | null = null, look = [6, 8, 18];
        let yaw = Math.random() * 360;
        const sit = (s: Seat): void => {
          if (m.anim) m.anim.enabled = false;
          for (const b of bind) { b.g.setLocalPosition(b.p); b.g.setLocalRotation(b.q); }
          body.setLocalPosition(0, 0, 0);
          hold.setLocalPosition(s.x, 0, s.z);
          yaw = s.side! > 0 ? 90 : -90;
          hold.setLocalEulerAngles(0, yaw, 0);
          const F = new pc.Vec3(s.side!, 0, 0), D = new pc.Vec3(0, -1, 0), U = new pc.Vec3(0, 1, 0);
          const out = (lr: string): pc.Vec3 => {   // наружу от тела — по плечу этой стороны
            const a = B(lr + 'Arm'), hp = B('Hips');
            if (!a || !hp) return new pc.Vec3();
            const v = a.getPosition().clone().sub(hp.getPosition()); v.y = 0; v.x = 0;
            return v.lengthSq() > 1e-8 ? v.normalize() : v;
          };
          const mix = (...v: [pc.Vec3, number][]): pc.Vec3 => v.reduce((a, [d, k]) => a.add(d.clone().mulScalar(k)), new pc.Vec3());
          for (const lr of ['Left', 'Right']) {
            aim(B(lr + 'UpLeg'), lr + 'Leg', mix([F, 1], [D, 0.12], [out(lr), 0.08]));
            aim(B(lr + 'Leg'), lr + 'Foot', mix([D, 1], [F, 0.12]));
            aim(B(lr + 'Foot'), lr + 'ToeBase', mix([F, 1], [D, 0.35]));
            aim(B(lr + 'Arm'), lr + 'ForeArm', mix([D, 0.6], [F, 0.75], [out(lr), 0.18]));
            aim(B(lr + 'ForeArm'), lr + 'Hand', mix([F, 1], [U, 0.12], [out(lr), -0.3]));
            aim(B(lr + 'Hand'), lr + 'HandMiddle1', mix([F, 1], [D, 0.25]));
          }
          const hip = B('Hips');
          if (hip) body.setLocalPosition(0, SEAT_HIP - hip.getPosition().y, 0);
          tap.length = 0;
          for (const lr of ['Left', 'Right']) for (const [nm, a, f] of [['ForeArm', 3, 1.1], ['Hand', 7, 9]] as [string, number, number][]) {
            const g = B(lr + nm); if (g) tap.push({ g, q: g.getLocalRotation().clone(), a, f: f * (0.8 + Math.random() * 0.5) });
          }
          const hg = B('Head'); head = hg ? { g: hg, q: hg.getLocalRotation().clone() } : null;
          look = [6, 8, 18];
        };
        // идёт ровно: спина и плечи в исходной позе, руки висят вдоль тела
        const upright = (): void => {
          for (const b of bind) { b.g.setLocalPosition(b.p); b.g.setLocalRotation(b.q); }
          const D = new pc.Vec3(0, -1, 0);
          for (const lr of ['Left', 'Right']) {
            const a = B(lr + 'Arm'), hp = B('Hips'), o = new pc.Vec3();
            if (a && hp) { o.copy(a.getPosition()).sub(hp.getPosition()); o.y = 0; if (o.lengthSq() > 1e-8) o.normalize(); }
            aim(a, lr + 'ForeArm', D.clone().add(o.mulScalar(0.1)));
            aim(B(lr + 'ForeArm'), lr + 'Hand', D);
            aim(B(lr + 'Hand'), lr + 'HandMiddle1', D);
          }
        };
        // Олег 22.10 (3): не маршируют и не висят над полом — размах ног вполовину, нижняя стопа всегда на полу
        const legs: { g: pc.GraphNode; q: pc.Quat; k: number }[] = [];
        for (const [nm, kk] of [['UpLeg', 0.45], ['Leg', 0.7], ['Foot', 0.5]] as [string, number][]) for (const lr of ['Left', 'Right']) {
          const g = B(lr + nm), b0 = bind.find((x) => x.g === g); if (g && b0) legs.push({ g, q: b0.q, k: kk });
        }
        const soles = ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].map(B).filter((g): g is pc.GraphNode => !!g);
        const low = (): number => soles.reduce((v, g) => Math.min(v, g.getPosition().y), Infinity) - hold.getPosition().y;
        // Олег 22.10 (4): рамка модели врёт, по ней андроиды висели над полом. Пол считаем по костям: в модели пальцы на 0,033 от пола при голове на 1,518
        const hd = B('Head'), toe0 = soles.length ? low() : 0;
        const ground = hd ? (hd.getPosition().y - hold.getPosition().y - toe0) * (0.033 / 1.485) : toe0;
        // Олег 22.10 (5): стоит у лабораторного стола — чуть наклонился, руки на столе: пипетка над пробирками или руки на винтах микроскопа
        const work = (s: Seat): void => {
          if (m.anim) m.anim.enabled = false;
          for (const b of bind) { b.g.setLocalPosition(b.p); b.g.setLocalRotation(b.q); }
          body.setLocalPosition(0, 0, 0);
          hold.setLocalPosition(s.x, 0, s.z);
          yaw = s.face!;
          hold.setLocalEulerAngles(0, yaw, 0);
          const rr = yaw * pc.math.DEG_TO_RAD, F = new pc.Vec3(Math.sin(rr), 0, Math.cos(rr)), D = new pc.Vec3(0, -1, 0), U = new pc.Vec3(0, 1, 0);
          const ax = new pc.Vec3().cross(U, F).normalize();
          const bow = (g: pc.GraphNode | null, deg: number): void => { if (g) g.setRotation(new pc.Quat().setFromAxisAngle(ax, deg).mul(g.getRotation())); };
          const scope = s.kind === 'scope';
          for (const nm of ['Spine', 'Spine1', 'Spine2']) bow(B(nm), scope ? 8 : 4);
          const out = (lr: string): pc.Vec3 => {
            const a = B(lr + 'Arm'), hp = B('Hips');
            if (!a || !hp) return new pc.Vec3();
            const v = a.getPosition().clone().sub(hp.getPosition()); v.y = 0; v.sub(F.clone().mulScalar(v.dot(F)));
            return v.lengthSq() > 1e-8 ? v.normalize() : v;
          };
          const mix = (...v: [pc.Vec3, number][]): pc.Vec3 => v.reduce((a, [d, k]) => a.add(d.clone().mulScalar(k)), new pc.Vec3());
          for (const lr of ['Left', 'Right']) {
            aim(B(lr + 'Arm'), lr + 'ForeArm', mix([D, 0.85], [F, 0.5], [out(lr), 0.12]));
            aim(B(lr + 'ForeArm'), lr + 'Hand', mix([F, 1], [D, scope ? 0.35 : 0.5], [out(lr), -0.35]));
            aim(B(lr + 'Hand'), lr + 'HandMiddle1', mix([F, 0.8], [D, 1]));
          }
          bow(B('Neck'), scope ? 12 : 8);
          bow(B('Head'), scope ? 14 : 10);
          if (soles.length) body.setLocalPosition(0, ground - low(), 0);
          tap.length = 0;
          const moves: [string, number, number][] = scope ? [['LeftHand', 4, 0.35], ['RightHand', 4, 0.3]] : [['RightForeArm', 6, 0.9], ['RightHand', 10, 0.9], ['LeftHand', 3, 0.4]];
          for (const [nm, a, f] of moves) { const g = B(nm); if (g) tap.push({ g, q: g.getLocalRotation().clone(), a, f: f * (0.8 + Math.random() * 0.5) }); }
          const hg = B('Head'); head = hg ? { g: hg, q: hg.getLocalRotation().clone() } : null;
          look = scope ? [2, 0, 3] : [4, 2, 12];
        };
        const settle = (s: Seat): void => (s.face !== undefined ? work(s) : sit(s));
        const tmpQ = new pc.Quat();
        const plant = (): void => {
          for (const l of legs) l.g.setLocalRotation(tmpQ.slerp(l.q, l.g.getLocalRotation(), l.k));
          if (!soles.length) return;
          body.setLocalPosition(0, 0, 0);
          body.setLocalPosition(0, ground - low(), 0);
        };
        const stand = (): void => { body.setLocalPosition(0, 0, 0); head = null; tap.length = 0; upright(); if (m.anim) m.anim.enabled = true; };
        // маршрут по графу; в половине случаев — крюк через случайный зал (ядро, собор, Архитекторы, лаборатории)
        const ox = (Math.random() - 0.5) * 1.6, oz = (Math.random() - 0.5) * 1.6;
        const trip = (from: number, to: Seat): number[][] => {
          let ids: number[];
          if (Math.random() < 0.5) { const via = hubs[Math.floor(Math.random() * hubs.length)]!; ids = [...way(from, via), ...way(via, to.node)]; }
          else ids = way(from, to.node);
          return ids.map((i) => { const q = nodes[i]!; return q.w ? [q.x + ox, q.z + oz] : [q.x, q.z]; });
        };
        let seat = pick(), path: number[][] = [], wait = 0;
        if (k < 11) { settle(seat); wait = 3 + Math.random() * 25; }
        else {
          const h0 = hubs[Math.floor(Math.random() * hubs.length)]!;
          hold.setLocalPosition(nodes[h0]!.x + ox, 0, nodes[h0]!.z + oz);
          path = trip(h0, seat); upright();
        }
        const ph = Math.random() * 10;
        this.anims.push((t, dt) => {
          if (wait > 0) {   // сидит за пультом или стоит у стола: работает руками, поглядывает
            wait -= dt;
            for (const b of tap) { b.g.setLocalRotation(b.q); b.g.rotateLocal(Math.max(0, Math.sin(t * b.f + ph)) * b.a, 0, 0); }
            if (head) { head.g.setLocalRotation(head.q); head.g.rotateLocal(Math.sin(t * 0.37 + ph) * look[0]! + look[1]!, Math.sin(t * 0.23 + ph) * look[2]!, 0); }
            if (wait <= 0) { const nx = pick(seat); path = trip(seat.node, nx); seat.busy = false; seat = nx; stand(); }
            return;
          }
          const tgt = path[0];
          if (!tgt) { settle(seat); wait = (seat.face !== undefined ? 20 : 14) + Math.random() * 35; return; }
          const p = hold.getLocalPosition(), dx = tgt[0]! - p.x, dz = tgt[1]! - p.z, d = Math.hypot(dx, dz), st = SPEED * dt;
          if (d <= st) { hold.setLocalPosition(tgt[0]!, 0, tgt[1]!); path.shift(); }
          else hold.setLocalPosition(p.x + dx / d * st, 0, p.z + dz / d * st);
          if (d > 0.01) {
            const want = Math.atan2(dx, dz) * pc.math.RAD_TO_DEG;
            const dd = ((want - yaw) % 360 + 540) % 360 - 180;
            yaw += Math.max(-1, Math.min(1, dd)) * Math.min(Math.abs(dd), 240 * dt);
            hold.setLocalEulerAngles(0, yaw, 0);
          }
          m.anim?.update(dt * SPEED / STRIDE);   // мир стоит (timeScale 0) — шаг крутим сами; STRIDE под рост 4,1 м, чтобы ноги не скользили
          if (m.anim) plant();
        });
      }
    }).catch((e) => console.warn('[uw] droids', e));
  }

  private buildArchitects(): void {
    const M = this.M, X0 = 20, X1 = 50, Z0 = -145, Z1 = -115, H = 12, cx = 35, cz = -130;
    this.zones.push({ x0: X0, z0: Z0, x1: X1, z1: Z1, name: tx('Зал Архитекторов') });
    this.box(cx, -0.1, cz, X1 - X0, 0.2, Z1 - Z0, this.mat('fha', { d: [0.32, 0.34, 0.37], dmap: this.T.dark, tile: [10, 10], gloss: 0.88, spec: [0.25, 0.25, 0.28] }));
    this.box(cx, H, cz, X1 - X0, 0.3, Z1 - Z0, M.ceil);
    // Олег 22.10 (5): в северной стене дверь в лаборатории андроидов
    this.wall(X0, Z1, 33, Z1, 0, H, M.metal); this.wall(37, Z1, X1, Z1, 0, H, M.metal); this.box(35, (8.5 + H) / 2, Z1, 4, H - 8.5, 0.4, M.metal);
    this.wall(X0, Z0, X1, Z0, 0, H, M.metal); this.wall(X1, Z0, X1, Z1, 0, H, M.metal);
    this.wall(X0, Z0, X0, -132, 0, H, M.metal); this.wall(X0, -128, X0, Z1, 0, H, M.metal); this.box(X0, (8.5 + H) / 2, -130, 0.4, H - 8.5, 4, M.metal);
    this.ring(cx, H - 0.3, cz, 11, 0.1, M.neonW);
    this.ring(cx, H - 0.3, cz, 7, 0.06, M.neonR);
    // круглый стол и голограмма планеты
    this.prim('cylinder', cx, 0.45, cz, 8, 0.9, 8, M.black);
    this.ring(cx, 0.92, cz, 3.95, 0.05, M.neonC);
    this.boxes.push({ x0: cx - 3.3, z0: cz - 3.3, x1: cx + 3.3, z1: cz + 3.3 });
    this.prim('cylinder', cx, 2.2, cz, 3.4, 2.6, 3.4, M.beam, { dyn: true });
    const planetT = this.tex(512, 256, (g, w, h) => {
      g.fillStyle = 'rgba(0,30,40,0.35)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = 30 + Math.random() * (h - 60), r = 10 + Math.random() * 38; g.fillStyle = 'rgba(90,240,255,0.75)'; g.beginPath(); g.ellipse(x, y, r * 1.6, r, Math.random() * 3, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = 'rgba(140,250,255,0.6)'; g.lineWidth = 1;
      for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#ffd36b'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, 40 + Math.random() * (h - 80), 3, 3);
    }, true);
    const planet = this.prim('sphere', cx, 4.2, cz, 3.6, 3.6, 3.6, this.mat('planet', { e: [0.6, 1, 1], ei: 1.8, emap: planetT, add: true, two: true }), { dyn: true });
    const orbit = this.ring(cx, 4.2, cz, 2.7, 0.03, M.neonR, { dyn: true });
    this.anims.push((t) => { planet.setLocalEulerAngles(12, t * 8, 0); orbit.setLocalEulerAngles(20 + Math.sin(t * 0.3) * 6, t * -20, 8); });
    this.light(cx, 4.2, cz, [0.4, 0.95, 1], 18, 1.6);
    this.plate(cx, 6.8, cz, 7, 0.9, 0, this.textTex([tx('ПАРК CROWNVILLE · ПОВЕРХНОСТЬ')], { col: '#8ff2ff', h: 128, glow: true }), 'pl', true, 1.4);
    this.plate(cx, 6.8, cz, 7, 0.9, 180, this.textTex([tx('ПАРК CROWNVILLE · ПОВЕРХНОСТЬ')], { col: '#8ff2ff', h: 128, glow: true }), 'pl', true, 1.4);
    // три кресла Архитекторов
    ['I', 'II', 'III'].forEach((n, i) => {
      const a = Math.PI / 2 + i * Math.PI * 2 / 3 + Math.PI / 3;
      const x = cx + Math.cos(a) * 5.4, z = cz + Math.sin(a) * 5.4;
      const ry = Math.atan2(cx - x, cz - z) * pc.math.RAD_TO_DEG + 180;
      this.chair(x, z, ry, true);
      this.plate(x, 3.1, z, 1.6, 0.4, ry + 180, this.textTex([tx('АРХИТЕКТОР') + ' ' + n], { col: '#ffd36b', h: 128, glow: true }), 'ar' + n, true, 1.6);
    });
    // большой экран
    const big = this.tex(1024, 512, (g, w, h) => {
      g.fillStyle = '#020608'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#2ee6ff'; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#8ff2ff'; g.font = '800 54px "Segoe UI", Arial'; g.fillText('CROWNVILLE', 50, 100);
      g.font = '600 30px "Segoe UI", Arial'; g.fillStyle = '#5fe8ff';
      const rows = [tx('Статус парка: ОТКРЫТ'), tx('День симуляции: 2 914'), tx('Гостей на поверхности: 1 248'), tx('Хостов в сценариях: 31 902'), tx('Материков: 4 · Островов: 1 · Могильник: 1'), tx('Гости знают правду: 0')];
      rows.forEach((s, i) => g.fillText(s, 50, 170 + i * 50));
      g.strokeStyle = '#ff4a30'; g.lineWidth = 3; g.beginPath();
      for (let x = 600; x < w - 40; x += 6) { const y = 330 - Math.abs(Math.sin(x * 0.03)) * 60 - Math.random() * 40; x === 600 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke();
    });
    this.plate(X1 - 0.3, 5.5, cz, 16, 8, -90, big, 'big', false, 1.3);
    for (const z of [-140, -120]) { this.box(X1 - 0.5, 3, z, 0.1, 3, 5, M.screenC); this.box(X1 - 0.6, 3, z, 0.1, 3.2, 5.2, M.black); }
    this.light(cx, 9, cz - 10, [1, 0.45, 0.32], 16, 0.7);
    this.light(cx, 9, cz + 10, [1, 0.45, 0.32], 16, 0.7);
    this.terminal(X0 + 3.5, cz + 4, 90, tx('Зал Архитекторов'), [
      tx('Здесь решают, каким быть миру наверху.'),
      tx('Мест за столом — три.'),
      tx('Мир наверху — парк. Настоящий мир — здесь.'),
    ]);
    this.buildVrChair(cx, Z0 + 4);   // Claude 16.11: кресло погружения
    this.camera(X1 - 1, H - 0.6, Z1 + 1);
  }

  // ── Олег 22.10 (5): лаборатории андроидов к северу от зала Архитекторов: x 21..50, z −115..−59 — пробирки и микроскопы ──
  private buildLabs(): void {
    const M = this.M, X0 = 21, X1 = 50, H = 10, cx = (X0 + X1) / 2, BT = 2.0;   // столы под рост андроидов
    const liq = [this.mat('liqG', { e: [0.35, 1, 0.45], ei: 2.2 }), this.mat('liqA', { e: [1, 0.6, 0.15], ei: 2.2 }), this.mat('liqR', { e: [1, 0.22, 0.25], ei: 2.2 }), M.neonC];
    const L = (): pc.Material => liq[Math.floor(Math.random() * liq.length)]!;
    const cells = this.tex(512, 512, (g, w, h) => {
      g.fillStyle = '#02080a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 12 + Math.random() * 34;
        g.strokeStyle = 'rgba(90,240,200,0.7)'; g.lineWidth = 2; g.fillStyle = 'rgba(40,160,140,0.25)';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,120,90,0.8)'; g.beginPath(); g.arc(x + r * 0.2, y - r * 0.1, r * 0.28, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = '#2ee6ff'; g.lineWidth = 4; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 6, 0, Math.PI * 2); g.stroke();
    });
    const rack = (x: number, z: number, f: number): void => {   // штатив с пробирками
      this.box(x, BT + 0.08, z, 0.9, 0.16, 0.3, M.steel);
      for (let i = 0; i < 6; i++) {
        const tx0 = x - 0.36 + i * 0.145;
        this.prim('cylinder', tx0, BT + 0.3, z, 0.08, 0.5, 0.08, M.glass);
        this.prim('cylinder', tx0, BT + 0.2 + Math.random() * 0.05, z, 0.06, 0.3, 0.06, L());
      }
      this.prim('cylinder', x + 0.65, BT + 0.22, z - f * 0.1, 0.34, 0.44, 0.34, M.glass);   // стакан
      this.prim('cylinder', x + 0.65, BT + 0.14, z - f * 0.1, 0.3, 0.26, 0.3, L());
    };
    const scope = (x: number, z: number, f: number): void => {   // микроскоп окуляром к андроиду (f — куда смотрит андроид по z)
      const p = new pc.Entity('scope', this.app);
      p.setLocalPosition(x, BT, z); p.setLocalEulerAngles(0, f > 0 ? 180 : 0, 0); this.root.addChild(p);
      this.box(0, 0.05, -0.05, 0.5, 0.1, 0.6, M.black, { parent: p });
      this.box(0, 0.5, -0.3, 0.12, 0.9, 0.14, M.white, { parent: p });
      this.box(0, 0.35, 0.02, 0.42, 0.04, 0.38, M.black, { parent: p });
      this.box(0, 0.38, 0.02, 0.24, 0.012, 0.08, L(), { parent: p });
      this.prim('sphere', 0, 0.2, 0.02, 0.08, 0.08, 0.08, M.neonW, { parent: p });
      this.box(0, 0.9, -0.15, 0.12, 0.14, 0.4, M.white, { parent: p });
      this.prim('cylinder', 0, 0.62, 0.02, 0.1, 0.42, 0.1, M.steel, { parent: p });
      this.prim('cylinder', 0, 1.0, 0.12, 0.09, 0.42, 0.09, M.black, { parent: p, rx: 40 });
      for (const s of [-1, 1]) this.prim('cylinder', s * 0.12, 0.55, -0.3, 0.14, 0.05, 0.14, M.steel, { parent: p, rz: 90 });
    };
    const halls: [number, number, string, string][] = [
      [-115, -87, tx('Лаборатория синтеза'), tx('андроиды готовят растворы для хостов')],
      [-87, -59, tx('Лаборатория микроскопии'), tx('проверка клеток кожи и мышц')],
    ];
    halls.forEach(([za, zb, title, sub], hi) => {
      const cz = (za + zb) / 2, kind = hi === 0 ? 'tube' : 'scope';
      this.zones.push({ x0: X0, z0: za, x1: X1, z1: zb, name: title });
      this.box(cx, -0.1, cz, X1 - X0, 0.2, zb - za, M.floorDark);
      this.box(cx, H, cz, X1 - X0, 0.3, zb - za, M.ceil);
      this.wall(X0, za, X0, zb, 0, H, M.metal); this.wall(X1, za, X1, zb, 0, H, M.metal);
      if (hi === 0) { this.wall(X0, zb, 33, zb, 0, H, M.metal); this.wall(37, zb, X1, zb, 0, H, M.metal); this.box(35, (8.5 + H) / 2, zb, 4, H - 8.5, 0.4, M.metal); }
      else this.wall(X0, zb, X1, zb, 0, H, M.metal);
      this.box(35, 0.005, cz, 0.08, 0.01, zb - za, M.neonC);
      // столы: по два в ряд по сторонам прохода, у каждого два места (с юга и с севера)
      for (const zr of [za + 7.5, za + 20]) for (const xc of [27, 43]) {
        this.box(xc, BT - 0.05, zr, 8, 0.1, 1.4, M.white, { col: true });
        this.box(xc, BT - 0.11, zr, 8.05, 0.03, 1.45, M.neonC);
        this.box(xc, (BT - 0.1) / 2, zr, 7.6, BT - 0.1, 1.0, M.black);
        for (const [dx, f] of [[-2, 1], [2, -1]] as [number, number][]) {
          const x = xc + dx, z = zr - f * 1.2;
          this.benches.push({ x, z, face: f > 0 ? 0 : 180, kind, hall: hi });
          if (kind === 'tube') rack(x, z + f * 0.85, f); else scope(x, z + f * 0.8, f);
        }
        for (const dx of [-3.4, 0, 3.4]) {   // колбы между местами
          const y = BT + 0.25;
          this.prim('sphere', xc + dx, y, zr, 0.45, 0.45, 0.45, M.glass);
          this.prim('sphere', xc + dx, y - 0.06, zr, 0.34, 0.3, 0.34, L());
          this.prim('cylinder', xc + dx, y + 0.35, zr, 0.1, 0.35, 0.1, M.glass);
        }
      }
      // стеллажи с колбами у западной стены, вытяжные шкафы у восточной
      for (const y of [1.6, 3.2, 4.8]) {
        this.box(X0 + 0.45, y, cz, 0.5, 0.06, zb - za - 4, M.steel);
        for (let z = za + 3; z < zb - 3; z += 0.9 + Math.random() * 0.8) this.prim('cylinder', X0 + 0.45, y + 0.25, z, 0.3, 0.45, 0.3, L());
      }
      for (const z of [za + 5, zb - 5]) {
        this.box(X1 - 0.9, 1.0, z, 1.4, 2.0, 3.2, M.black, { col: true });
        this.box(X1 - 0.9, 3.3, z, 1.4, 2.6, 3.2, M.glassC);
        this.box(X1 - 0.9, 4.65, z, 1.45, 0.1, 3.25, M.neonC);
        for (let i = 0; i < 4; i++) this.prim('cylinder', X1 - 0.9, 2.3, z - 1.1 + i * 0.75, 0.25, 0.6, 0.25, L());
      }
      this.plate(X1 - 0.3, 3.6, cz, 6, 6, -90, cells, 'cells' + hi, false, 1.2);
      this.plate(35, 6.0, zb - 0.3, 7, 0.9, 180, this.textTex([title.toUpperCase(), sub], { col: '#8ff2ff', glow: true }), 'lab2:' + hi, true, 1.4);
      for (const xc of [27, 43]) this.ring(xc, H - 0.3, cz, 3.2, 0.06, M.neonC);
      this.light(cx, H - 1.5, za + 7, [0.45, 0.9, 1], 18, 1.0);
      this.light(cx, H - 1.5, zb - 7, [0.45, 0.9, 1], 18, 1.0);
      this.terminal(X0 + 3, cz, 90, title, hi === 0 ? [
        tx('Синтез: растворы для новых хостов.'),
        tx('Работают только андроиды: людей сюда не пускают с первого дня парка.'),
        tx('Партия 0417: кровь, слёзы, пот. Пометка: «пот — сделать солонее».'),
      ] : [
        tx('Микроскопия: клетки кожи и мышц хостов.'),
        tx('Брак за смену: 3 образца из 1 200.'),
        tx('Образец 0001 под стеклом с первого дня. Подписан: «не трогать».'),
      ]);
    });
  }

  // ═════════════════════════════ предметы ═════════════════════════════
  /** Кукла-хост (белый манекен) или человек: stand / lie (на спине) / hang (висит, руки вниз) / floor (ничком на полу). */
  private doll(x: number, y: number, z: number, pose: 'stand' | 'lie' | 'hang' | 'floor', m: pc.Material, ry: number, model?: string, arms: 'down' | 'press' = 'down'): pc.Entity {
    const root = new pc.Entity('doll', this.app);
    root.setLocalPosition(x, y, z);
    root.setLocalEulerAngles(0, ry, 0);
    this.root.addChild(root);
    const body = new pc.Entity('db', this.app);
    if (pose === 'lie') { body.setLocalEulerAngles(-90, 0, 0); body.setLocalPosition(0, 0.12, 0.9); }
    else if (pose === 'floor') { body.setLocalEulerAngles(90, 0, 15); body.setLocalPosition(0, 0.1, -0.9); }
    else if (pose === 'hang') body.setLocalPosition(0, -0.9, 0);
    root.addChild(body);
    if (model && this.o.glb) {   // Олег 19.10 (2): в колбах, на столах и в капсулах — наши гуманоиды из игры; не загрузился — манекен
      void this.o.glb(`assets/models/${model}.glb`).then((res) => {
        if (this.closing || !body.parent) return;
        if (!res || !this.hostModel(res, body, arms)) this.dollPrims(body, m, pose, true);
      }).catch(() => { if (!this.closing && body.parent) this.dollPrims(body, m, pose, true); });
      return root;
    }
    this.dollPrims(body, m, pose, false);
    return root;
  }
  /** Модель из игры: копия в нашем слое; arms — гуманоиду руки вдоль тела ('down') или ладонями в стекло ('press').
   *  Габарит — в осях модели: у ригов сетка лежит в осях скелета, поэтому их меряем по костям (с запасом на макушку и подошвы). */
  private inst(res: pc.ContainerResource, arms: '' | 'down' | 'press'): { n: pc.Entity; bb: pc.BoundingBox } | null {
    const m = res.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
    const n = new pc.Entity('uw-model', this.app);
    n.addChild(m);
    n.syncHierarchy();
    if (arms) this.armsPose(m, arms);
    n.syncHierarchy();
    const bb = new pc.BoundingBox();
    let any = false;
    const add = (b: pc.BoundingBox): void => { if (any) bb.add(b); else { bb.copy(b); any = true; } };
    for (const r of m.findComponents('render') as pc.RenderComponent[]) {
      r.layers = [this.layer.id];
      for (const mi of r.meshInstances) {
        const sk = mi.skinInstance;
        const bm = new pc.BoundingBox(); bm.setFromTransformedAabb(mi.mesh.aabb, mi.node.getWorldTransform()); add(bm);   // сетка в своих осях — нижняя оценка роста
        if (sk && sk.bones && sk.bones.length > 2) {   // и по костям: берём больший охват — модель не выйдет великаном
          const lo = new pc.Vec3(Infinity, Infinity, Infinity), hi = new pc.Vec3(-Infinity, -Infinity, -Infinity);
          for (const bn of sk.bones) { const p = bn.getPosition(); lo.min(p); hi.max(p); }
          const pad = (hi.y - lo.y) * 0.06;
          lo.y -= pad * 0.4; hi.y += pad;
          const b = new pc.BoundingBox(); b.setMinMax(lo, hi); add(b);
        }
      }
    }
    if (!any) { n.destroy(); return null; }
    return { n, bb };
  }
  /** Плечевые кости поворачиваются так, чтобы локти смотрели вниз (или вперёд-вверх — ладони в стекло капсулы). */
  private armsPose(m: pc.Entity, how: 'down' | 'press'): void {
    const bones: pc.GraphNode[] = [];
    const walk = (g: pc.GraphNode): void => { bones.push(g); for (const c of g.children) walk(c); };
    walk(m);
    let hit = 0;
    for (const b of bones) {
      const nm = b.name.replace(/^.*[:|]/, '');
      if (!/^(Left|Right)Arm$|^(l|r)_?upperarm$|^upperarm_(l|r)$/i.test(nm)) continue;
      const fore = b.children.find((c) => /forearm|lowerarm/i.test(c.name));
      if (!fore) continue;
      const dir = fore.getPosition().clone().sub(b.getPosition());
      if (dir.lengthSq() < 1e-8) continue;
      dir.normalize();
      const side = Math.sign(dir.x) || (/left|^l/i.test(nm) ? 1 : -1);
      const want = (how === 'press' ? new pc.Vec3(side * 0.3, 0.45, 1) : new pc.Vec3(side * 0.22, -1, 0)).normalize();
      const ax = new pc.Vec3().cross(dir, want);
      const sn = ax.length(), cs = dir.dot(want);
      if (sn < 1e-5) continue;
      const q = new pc.Quat().setFromAxisAngle(ax.mulScalar(1 / sn), Math.atan2(sn, cs) * pc.math.RAD_TO_DEG);
      b.setRotation(q.mul(b.getRotation()));
      hit++;
    }
    if (!hit) console.info('[uw] руки не найдены', m.name, bones.map((b) => b.name).filter((s) => /arm|shoulder|clav|hand/i.test(s)).slice(0, 12).join(','));
  }
  /** Гуманоид в рост 1.78, ступни на нуле тела. */
  private hostModel(res: pc.ContainerResource, body: pc.Entity, arms: 'down' | 'press' = 'down'): boolean {
    const r = this.inst(res, arms);
    if (!r) return false;
    const { n, bb } = r;
    const h = bb.halfExtents.y * 2, s = h > 0.05 ? 1.78 / h : 1, c = bb.center, lo = c.y - bb.halfExtents.y;
    n.setLocalScale(s, s, s);
    n.setLocalPosition(-c.x * s, -lo * s, -c.z * s);
    body.addChild(n);
    return true;
  }
  /** Существо из игры в своём игровом масштабе sc (или ростом h), ступни на y. Держатель возвращается сразу, модель догружается. */
  private creature(model: string, x: number, y: number, z: number, ry: number, o: { sc?: number; h?: number } = {}): pc.Entity {
    const hl = new pc.Entity('uw-creature', this.app);
    hl.setLocalPosition(x, y, z);
    hl.setLocalEulerAngles(0, ry, 0);
    this.root.addChild(hl);
    if (this.o.glb) void this.o.glb(`assets/models/${model}.glb`).then((res) => {
      if (!res || this.closing || !hl.parent) return;
      const r = this.inst(res, '');
      if (!r) return;
      const { n, bb } = r;
      const hh = bb.halfExtents.y * 2, s = o.h && hh > 0.05 ? o.h / hh : (o.sc ?? 1), c = bb.center, lo = c.y - bb.halfExtents.y;
      n.setLocalScale(s, s, s);
      n.setLocalPosition(-c.x * s, -lo * s, -c.z * s);
      hl.addChild(n);
    }).catch(() => undefined);
    return hl;
  }
  private dollPrims(body: pc.Entity, m: pc.Material, pose: string, dyn: boolean): void {
    const P = (type: string, px: number, py: number, pz: number, sx: number, sy: number, sz: number, rz = 0, rx = 0): void => { this.prim(type, px, py, pz, sx, sy, sz, m, { parent: body, rz, rx, dyn }); };
    const hang = pose === 'hang';
    P('sphere', 0, 1.66, 0, 0.21, 0.26, 0.23, 0, hang ? 18 : 0);
    P('cylinder', 0, 1.51, 0, 0.09, 0.1, 0.09);
    P('capsule', 0, 1.2, 0, 0.36, 0.31, 0.22);
    P('sphere', 0, 0.93, 0, 0.32, 0.2, 0.21);
    for (const s of [-1, 1]) {
      P('capsule', s * 0.1, 0.46, 0, 0.13, 0.45, 0.13);
      P('capsule', s * 0.25, 1.11, 0, 0.09, 0.36, 0.09, s * (hang ? 3 : 8));
    }
  }
  private table(x: number, z: number, ry: number): void {
    const M = this.M;
    this.box(x, 0.45, z, 0.5, 0.9, 1.2, M.black, { ry, col: true });
    this.box(x, 0.94, z, ry % 180 ? 2.2 : 0.9, 0.08, ry % 180 ? 0.9 : 2.2, M.white, { col: true });
    this.box(x, 0.89, z, ry % 180 ? 2.25 : 0.95, 0.02, ry % 180 ? 0.95 : 2.25, M.neonC);
  }
  private chair(x: number, z: number, ry: number, grand = false): void {
    const M = this.M, p = new pc.Entity('chair', this.app);
    p.setLocalPosition(x, 0, z); p.setLocalEulerAngles(0, ry, 0); this.root.addChild(p);
    const k = grand ? 1.5 : 1;
    this.box(0, 0.25 * k, 0, 0.1 * k, 0.5 * k, 0.1 * k, M.steel, { parent: p });
    this.box(0, 0.52 * k, 0, 0.6 * k, 0.08 * k, 0.6 * k, grand ? M.black : M.white, { parent: p });
    this.box(0, 0.95 * k, 0.28 * k, 0.6 * k, (grand ? 1.3 : 0.8) * k, 0.06 * k, grand ? M.black : M.white, { parent: p });
    if (grand) this.box(0, 0.95 * k, 0.32 * k, 0.04, 1.2 * k, 0.02, M.neonR, { parent: p });
    this.boxes.push({ x0: x - 0.4 * k, z0: z - 0.4 * k, x1: x + 0.4 * k, z1: z + 0.4 * k });
  }
  private cage(x: number, z: number, w: number, h: number): void {
    const M = this.M;
    this.box(x, 0.06, z, w, 0.12, w, M.black);
    this.box(x, h, z, w, 0.12, w, M.black);
    for (let i = 0; i <= 8; i++) {
      const o = -w / 2 + i * w / 8;
      this.box(x + o, h / 2, z - w / 2, 0.05, h, 0.05, M.steel);
      this.box(x + o, h / 2, z + w / 2, 0.05, h, 0.05, M.steel);
      this.box(x - w / 2, h / 2, z + o, 0.05, h, 0.05, M.steel);
      this.box(x + w / 2, h / 2, z + o, 0.05, h, 0.05, M.steel);
    }
    this.boxes.push({ x0: x - w / 2, z0: z - w / 2, x1: x + w / 2, z1: z + w / 2 });
  }
  private pod(x: number, z: number): void {
    const M = this.M;
    // Олег 19.10 (3): «кто-то оживёт в цилиндре и начнёт бить, желая выбраться» — капсула 0417, первая у входа в собор
    const woke = z === -118.2 && Math.abs(x + 69.8) < 0.2;   // между колоннами, видна из нефа
    this.prim('cylinder', x, 0.15, z, 1.6, 0.3, 1.6, M.black);
    this.ring(x, 0.32, z, 0.72, 0.035, woke ? M.neonR : M.neonC);
    const glassM = woke ? this.mat('glassWake', { d: [0.1, 0.3, 0.36], e: [0.05, 0.22, 0.3], op: 0.22, gloss: 0.95, spec: [0.9, 0.95, 1], two: true }) : M.glassC;
    this.prim('cylinder', x, 1.45, z, 1.3, 2.3, 1.3, glassM, { dyn: woke });
    this.prim('cylinder', x, 2.68, z, 1.5, 0.2, 1.5, M.black);
    const top = this.prim('cylinder', x, 2.8, z, 0.6, 0.04, 0.6, woke ? M.redLamp : M.neonW, { dyn: woke });
    const ry = z > -130 ? 180 : 0;
    const root = this.doll(x, 0.42, z, 'stand', M.skin, ry, woke ? 'worker_peasant' : POD_HOSTS[this.podN++ % POD_HOSTS.length], woke ? 'press' : 'down');
    this.boxes.push({ x0: x - 0.8, z0: z - 0.8, x1: x + 0.8, z1: z + 0.8 });
    if (woke) this.wake(x, z, ry, root, glassM, top);
  }
  /** Капсула 0417: подходишь — спящий просыпается и бьёт в стекло; по стеклу ползут трещины, мигает красный. */
  private wake(x: number, z: number, ry: number, root: pc.Entity, glassM: pc.StandardMaterial, top: pc.Entity): void {
    const fz = ry === 180 ? -1 : 1;   // куда смотрит (в неф)
    const crackT = this.tex(256, 256, (g, w) => {
      g.strokeStyle = 'rgba(220,245,255,0.95)'; g.lineCap = 'round';
      const cx = w / 2, cy = w * 0.42;
      for (let i = 0; i < 14; i++) {
        let a = i / 14 * Math.PI * 2 + Math.random() * 0.3, px = cx, py = cy;
        g.lineWidth = 2.2; g.beginPath(); g.moveTo(px, py);
        for (let s = 0; s < 6; s++) { a += (Math.random() - 0.5) * 0.6; px += Math.cos(a) * (10 + Math.random() * 16); py += Math.sin(a) * (10 + Math.random() * 16); g.lineTo(px, py); }
        g.stroke();
      }
      for (let r = 14; r < 70; r += 18) { g.lineWidth = 1.2; g.beginPath(); for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI * 2, rr = r + (Math.random() - 0.5) * 8; k ? g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.stroke(); }
    });
    const crack = this.plate(x, 1.55, z + fz * 0.67, 1.1, 1.1, fz < 0 ? 180 : 0, crackT, 'crack', true, 0);
    const crackM = this.mats.get('plate:crack')!;
    const red = this.light(x, 2.2, z + fz * 0.9, [1, 0.1, 0.05], 7, 0);
    let st = 0, next = 0, knocks = 0, lurch = 0;
    this.anims.push((t, dt) => {
      const d = Math.hypot(this.px - x, this.pz - z);
      top.enabled = st === 0 || Math.sin(t * 7) > 0;
      if (st === 0) { if (d < 14) { st = 1; next = t + 2.2; } return; }
      red.light!.intensity = Math.max(0, Math.sin(t * 6)) * 1.6;
      if (t >= next) {
        knocks++; lurch = 1;
        next = t + (knocks % 5 === 0 ? 2.8 + Math.random() * 1.5 : 0.75 + Math.random() * 0.6);
        this.snd?.knock(Math.max(0.08, 1 - d / 26));
        crackM.emissiveIntensity = Math.min(1.1, knocks * 0.07); crackM.update();
        crack.enabled = true;
      }
      lurch = Math.max(0, lurch - dt * 4.5);
      const k = Math.sin(lurch * Math.PI);
      root.setLocalPosition(x, 0.42, z + fz * 0.16 * k);
      root.setLocalEulerAngles(0, ry, 0);
      root.rotateLocal(-9 * k, 0, 0);
      glassM.emissiveIntensity = 1 + 4 * k; glassM.update();
    });
    this.terminal(-67.4, -123.2, 180, tx('Капсула 0417'), [
      tx('Показатели пробуждения в капсуле 0417 растут уже девятый день.'),
      tx('Ядро: «не открывать». Персонал: «он стучит».'),
      tx('Если стекло треснет — уходить к шахте и не оглядываться.'),
    ]);
  }
  /** Терминал: стойка с экраном и висящим ромбом-меткой. ry — куда смотрит экран. */
  private terminal(x: number, z: number, ry: number, title: string, lines: string[]): void {
    const M = this.M, p = new pc.Entity('term', this.app);
    p.setLocalPosition(x, 0, z); p.setLocalEulerAngles(0, ry, 0); this.root.addChild(p);
    this.box(0, 0.5, 0, 0.5, 1.0, 0.4, M.black, { parent: p });
    this.box(0, 1.15, 0.05, 0.62, 0.42, 0.06, M.screenC, { parent: p, rx: -25 });
    this.box(0, 1.15, 0.02, 0.68, 0.48, 0.05, M.steel, { parent: p, rx: -25 });
    const dia = this.prim('box', x, 1.95, z, 0.16, 0.16, 0.16, M.neonC, { dyn: true });
    const ph = Math.random() * 6;
    this.anims.push((t) => { dia.setLocalPosition(x, 1.95 + Math.sin(t * 2 + ph) * 0.06, z); dia.setLocalEulerAngles(45, t * 90, 45); });
    this.terms.push({ x, z, title, lines });
    this.boxes.push({ x0: x - 0.3, z0: z - 0.3, x1: x + 0.3, z1: z + 0.3 });
  }
  /** Камера наблюдения: следит за игроком, мигает красным. */
  private camera(x: number, y: number, z: number): void {
    const M = this.M, piv = new pc.Entity('cam', this.app);
    piv.setLocalPosition(x, y, z); this.root.addChild(piv);
    this.box(0, 0.15, 0, 0.06, 0.3, 0.06, M.steel, { parent: piv });
    const head = new pc.Entity('camh', this.app); piv.addChild(head);
    this.box(0, 0, 0, 0.22, 0.2, 0.42, M.white, { parent: head, dyn: true });
    this.prim('cylinder', 0, 0, -0.24, 0.14, 0.08, 0.14, M.black, { parent: head, rx: 90, dyn: true });
    const led = this.prim('sphere', 0.08, 0.08, -0.2, 0.04, 0.04, 0.04, M.redLamp, { parent: head, dyn: true });
    this.anims.push((t) => {
      const dx = this.px - x, dz = this.pz - z, dy = this.py - y;
      const yaw = Math.atan2(-dx, -dz) * pc.math.RAD_TO_DEG, pit = Math.atan2(dy, Math.hypot(dx, dz)) * pc.math.RAD_TO_DEG;
      head.setLocalEulerAngles(Math.max(-60, Math.min(10, pit)), yaw, 0);
      led.enabled = (t % 1.2) < 0.25;
    });
  }
  /** Стелющийся туман: пара полупрозрачных пятен у пола, медленно плывут. */
  private fogSheet(x: number, y: number, z: number, w: number, d: number, red = false): void {
    for (let k = 0; k < 2; k++) {
      const e = this.prim('plane', x, y + k * 0.35, z, w * (1.1 - k * 0.3), 1, d * (1.1 - k * 0.3), red ? this.M.fogR : this.M.fog, { dyn: true });
      const ph = Math.random() * 6;
      this.anims.push((t) => { e.setLocalPosition(x + Math.sin(t * 0.07 + ph) * w * 0.08, y + k * 0.35, z + Math.cos(t * 0.05 + ph) * d * 0.08); e.setLocalEulerAngles(0, t * 2 * (k ? -1 : 1) + ph * 30, 0); });
    }
  }
  /** «Камера с поверхности»: картинка средневекового мира, каким его видит персонал. */
  private feedTex(k: number): pc.Texture {
    const names = [tx('КАМ 0412 · ОСТРОВ НУБОВ'), tx('КАМ 1170 · ЛАБИЯ'), tx('КАМ 2209 · СОЛЯРИЯ'), tx('КАМ 3391 · МОГИЛЬНИК')];
    return this.tex(512, 256, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, k === 3 ? '#1a1030' : '#4f86b8'); sky.addColorStop(1, k === 3 ? '#3a2a4a' : '#bcd7e8');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = k === 3 ? '#231c22' : '#3f6b33';
      g.beginPath(); g.moveTo(0, h * 0.7); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (0.62 + Math.sin(x * 0.02 + k) * 0.06)); g.lineTo(w, h); g.lineTo(0, h); g.fill();
      g.fillStyle = k === 3 ? '#6e6a75' : '#5a4a3a';
      if (k === 1 || k === 2) { g.fillRect(w * 0.6, h * 0.36, 60, 70); g.fillRect(w * 0.6 - 14, h * 0.3, 18, 80); g.fillRect(w * 0.6 + 56, h * 0.3, 18, 80); }
      if (k === 3) for (let i = 0; i < 9; i++) g.fillRect(40 + i * 52, h * 0.66, 10, 22);
      if (k === 0) { g.fillStyle = '#d9a441'; for (let i = 0; i < 6; i++) g.fillRect(60 + i * 70, h * 0.74, 22, 12); }
      g.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
      g.fillStyle = '#fff'; g.font = '700 20px monospace'; g.fillText(names[k]!, 14, 28);
      g.fillStyle = '#ff3b2a'; g.beginPath(); g.arc(w - 26, 22, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = '600 16px monospace'; g.fillText(tx('ГОСТЕЙ В КАДРЕ: ') + (3 + k * 7), 14, h - 16);
    });
  }

  // ═════════════════════════════ управление ═════════════════════════════
  private bindInput(): void {
    const el = this.pad;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.snd?.wake();
      if (this.reading) return;
      if (e.clientX < window.innerWidth * 0.45 && !this.joy && e.pointerType !== 'mouse') {
        this.joy = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        const j = this.ui['uw-joy']!; j.style.display = 'block'; j.style.left = e.clientX - 60 + 'px'; j.style.top = e.clientY - 60 + 'px';
        this.ui['uw-knob']!.style.transform = 'translate(0px,0px)';
      } else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch { /* */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (this.joy && e.pointerId === this.joy.id) {
        let dx = e.clientX - this.joy.x, dy = e.clientY - this.joy.y;
        const l = Math.hypot(dx, dy), R = 55;
        if (l > R) { dx *= R / l; dy *= R / l; }
        this.joy.dx = dx / R; this.joy.dy = dy / R;
        this.ui['uw-knob']!.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (this.look && e.pointerId === this.look.id) {
        const k = e.pointerType === 'mouse' ? 0.0042 : 0.0058;
        this.yaw -= (e.clientX - this.look.x) * k;
        this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - (e.clientY - this.look.y) * k));
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    });
    const up = (e: PointerEvent): void => {
      if (this.joy && e.pointerId === this.joy.id) { this.joy = null; this.ui['uw-joy']!.style.display = 'none'; }
      if (this.look && e.pointerId === this.look.id) this.look = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    const btn = (id: string, f: () => void): void => { this.ui[id]!.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.snd?.wake(); f(); }); };
    // Claude 17.11 (Олег): недра открыты всем: кнопки «Наверх» нет — из недр только лифтами
    btn('uw-read', () => this.read());
    btn('uw-lift', () => this.ride());
    btn('uw-pclose', () => this.unread());
  }
  private key(e: KeyboardEvent): void {
    e.stopImmediatePropagation();
    const k = e.code;
    if (e.type === 'keydown') {
      this.keys.add(k);
      this.snd?.wake();
      if ((k === 'KeyE' || k === 'Enter') && this.vrNear && !this.term && !this.reading) this.vrSit();
      else if (k === 'KeyE' || k === 'Enter') { if (this.reading) this.unread(); else this.read(); }
      if (k === 'Escape') { if (this.vrS) this.vrStand(); else if (this.reading) this.unread(); }   // Claude 17.11 (Олег): недра открыты всем: Esc больше не выводит наверх
    } else this.keys.delete(k);
    if (/^(Arrow|Space|Key[WASD])/.test(k)) e.preventDefault();
  }
  private read(): void {
    const t = this.term;
    if (!t || this.reading) return;
    this.reading = true;
    this.ui['uw-ptitle']!.textContent = '▣ ' + t.title;
    const box = this.ui['uw-ptext']!;
    box.textContent = '';
    this.ui['uw-panel']!.style.display = 'flex';
    const full = t.lines.map((s) => '> ' + s).join('\n\n');
    let i = 0;
    const step = (): void => {
      if (!this.reading || this.closing) return;
      i = Math.min(full.length, i + 2);
      box.textContent = full.slice(0, i) + (i < full.length ? '▌' : '');
      if (i < full.length) { if (i % 6 === 0) this.snd?.tick(); setTimeout(step, 16); }
    };
    this.snd?.beep();
    step();
  }
  private unread(): void { this.reading = false; this.ui['uw-panel']!.style.display = 'none'; }

  // ═════════════════════════════ кадр ═════════════════════════════
  private tick(dt: number): void {
    if (this.closing) return;
    this.t += dt;
    for (const a of this.anims) a(this.t, dt);
    M_scroll(this.M, this.t);
    // движение
    let mx = 0, mz = 0;
    if (this.joy) { mx = this.joy.dx; mz = -this.joy.dy; }
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz -= 1;
    if (this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('KeyD')) mx += 1;
    if (this.keys.has('ArrowLeft')) this.yaw += dt * 2;
    if (this.keys.has('ArrowRight')) this.yaw -= dt * 2;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    if (this.reading || this.falling || this.vrS) { mx = 0; mz = 0; }
    const sp = WALK;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const vx = (fx * mz + rx * mx) * sp, vz = (fz * mz + rz * mx) * sp;
    this.px += vx * dt; this.pz += vz * dt;
    this.collide();
    const moving = Math.hypot(vx, vz) > 0.3;
    if (moving) this.bob += dt * 6.5;   // Олег 20.10: шагов не слышно — только музыка и гул
    // падение из люка
    let eye = EYE;
    if (this.falling) {
      this.vy -= 20 * dt;
      this.py += this.vy * dt;
      if (this.py <= EYE) {
        this.py = EYE; this.falling = false; this.vy = 0;
        this.snd?.thud();
        this.shake = 0.5;
        this.title();
      }
      eye = this.py;
    } else eye = EYE + (moving ? Math.sin(this.bob) * 0.04 : 0);
    this.shake = Math.max(0, this.shake - dt);
    const sh = this.shake * 0.25;
    this.cam.setLocalPosition(this.px + (Math.random() - 0.5) * sh, eye + (Math.random() - 0.5) * sh, this.pz);
    this.cam.setLocalEulerAngles(this.pitch * pc.math.RAD_TO_DEG, this.yaw * pc.math.RAD_TO_DEG, 0);
    this.vrFrame(dt);   // Claude 16.11: кресло погружения
    // зона, терминал
    const z = this.zones.find((q) => this.px >= q.x0 && this.px <= q.x1 && this.pz >= q.z0 && this.pz <= q.z1);
    const zn = z ? z.name : '';
    if (zn && zn !== this.zone) {
      this.zone = zn;
      const el = this.ui['uw-zone']!;
      el.textContent = zn;
      el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    }
    let best: Term | null = null, bd = 2.4;
    for (const tm of this.terms) { const d = Math.hypot(tm.x - this.px, tm.z - this.pz); if (d < bd) { bd = d; best = tm; } }
    if (best !== this.term) { this.term = best; this.ui['uw-read']!.style.display = best ? 'flex' : 'none'; }
    if (!this.riding) {   // у дверей лифта — кнопка «Лифт: <материк>»
      let lb: Lift | null = null, ld = 2.6;
      for (const l of this.lifts) { const d = Math.hypot(l.x - this.px, l.z - this.pz); if (d < ld) { ld = d; lb = l; } }
      if (lb !== this.lift) { this.lift = lb; const b = this.ui['uw-lift']!; b.style.display = lb ? 'flex' : 'none'; if (lb) b.textContent = '🛗 ' + tx('Лифт: {name}', { name: lb.name }); }
    }
    this.snd?.frame(dt);
  }
  private shake = 0;
  private titled = false;
  private title(): void {
    if (this.titled) return;
    this.titled = true;
    const t = this.ui['uw-title']!;
    t.classList.add('on');
    setTimeout(() => t.classList.remove('on'), 4200);
    setTimeout(() => { const h = this.ui['uw-hint']!; h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 5200); }, 1200);
    setTimeout(() => { const h = this.ui['uw-hint']!; if (this.closing) return; h.textContent = '🛗 ' + tx('Выход наверх — лифты в зале CROWN CORE, в конце галереи.'); h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 6500); }, 7400);   // Claude 17.11 (Олег): недра открыты всем: выход — лифтами
  }
  private collide(): void {
    for (let it = 0; it < 2; it++) {
      for (const b of this.boxes) {
        const cx = Math.max(b.x0, Math.min(this.px, b.x1)), cz = Math.max(b.z0, Math.min(this.pz, b.z1));
        const dx = this.px - cx, dz = this.pz - cz, d2 = dx * dx + dz * dz;
        if (d2 >= PR * PR) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (PR - d) / d; this.px += dx * k; this.pz += dz * k; }
        else {   // центр внутри коробки — выталкиваем по ближайшей грани
          const l = this.px - b.x0, r = b.x1 - this.px, n = this.pz - b.z0, f = b.z1 - this.pz, m = Math.min(l, r, n, f);
          if (m === l) this.px = b.x0 - PR; else if (m === r) this.px = b.x1 + PR; else if (m === n) this.pz = b.z0 - PR; else this.pz = b.z1 + PR;
        }
      }
      // круглый зал ядра (проёмы: север — галерея, запад — мост, восток — зал Архитекторов)
      const dx = this.px, dz = this.pz + 130, r = Math.hypot(dx, dz);
      if (r < 21.5 && this.pz < -109) {
        const north = Math.abs(this.px) < 5.7 && dz > 0, west = Math.abs(dz) < 1.4 && dx < 0, east = Math.abs(dz) < 1.7 && dx > 0;
        if (r > 19.4 && !north && !west && !east) { this.px = dx / r * 19.4; this.pz = -130 + dz / r * 19.4; }
        if (r < 3.9) { const k = 3.9 / Math.max(r, 1e-4); this.px = dx * k; this.pz = -130 + dz * k; }
      }
      // мост над шахтой
      if (this.px < -20.3 && this.px > -60) this.pz = Math.max(-131.2, Math.min(-128.8, this.pz));
      // общие границы комплекса
      this.px = Math.max(-99.6, Math.min(49.6, this.px));
      this.pz = Math.max(-149.6, Math.min(9.6, this.pz));
    }
  }

  // ═════════════════════════════ выход ═════════════════════════════
  /** dest — материк, куда приехал лифт ('niva' | 'kagun' | 'kryazh' | 'bor'); без него — наверх туда, откуда спустился. */
  private close(dest?: string): void {
    if (this.closing) return;
    this.closing = true;
    this.unread();
    this.ui['uw-fade']!.style.opacity = '1';
    this.snd?.stop();
    setTimeout(() => { this.kill(); open = null; this.o.onExit(dest); }, 650);
  }

  // ═════════════════════════════ лифты на материки (Олег 21.10) ═════════════════════════════
  private lifts: Lift[] = [];
  private lift: Lift | null = null;
  private riding = false;
  /** Четыре лифта по стене зала ядра, между проёмами: на Солярию, Кагун, Понтолас, Лабию. Двери — к центру зала. */
  private buildLifts(cx: number, cz: number, R: number): void {
    const M = this.M;
    const list: [number, string, string][] = [[50, 'niva', tx('Солярия')], [130, 'kagun', tx('Кагун')], [230, 'kryazh', tx('Понтолас')], [310, 'bor', tx('Лабия')]];
    for (const [deg, reg, name] of list) {
      const th = deg * Math.PI / 180, rr = R - 0.35;
      const x = cx + Math.cos(th) * rr, z = cz + Math.sin(th) * rr;
      const p = new pc.Entity('uw-lift', this.app);
      p.setLocalPosition(x, 0, z);
      p.setLocalEulerAngles(0, Math.atan2(-Math.cos(th), -Math.sin(th)) * pc.math.RAD_TO_DEG, 0);
      this.root.addChild(p);
      this.box(0, 2.2, -0.15, 3.4, 4.4, 0.3, M.black, { parent: p });                 // портал
      this.box(0, 2.0, -0.02, 2.5, 3.9, 0.04, this.mat('liftIn', { d: [0.02, 0.02, 0.025], e: [0.02, 0.1, 0.14], ei: 1 }), { parent: p });   // шахта за дверями
      for (const s of [-1, 1]) this.box(s * 1.35, 2.0, 0.02, 0.08, 4.0, 0.06, M.neonC, { parent: p });
      this.box(0, 4.05, 0.02, 2.78, 0.08, 0.06, M.neonC, { parent: p });
      this.box(0, 0.01, 0.6, 2.6, 0.02, 1.0, M.stripes, { parent: p });              // полоса у дверей
      const dl = this.box(-0.62, 1.95, 0.06, 1.22, 3.85, 0.08, M.steel, { parent: p, dyn: true });
      const dr = this.box(0.62, 1.95, 0.06, 1.22, 3.85, 0.08, M.steel, { parent: p, dyn: true });
      const sign = this.textTex([tx('ЛИФТ'), name.toUpperCase()], { col: '#8ff2ff', glow: true, w: 512, h: 256 });
      const pl = this.plate(0, 4.75, 0.08, 2.4, 1.2, 0, sign, 'lift:' + reg, true, 1.6);
      pl.reparent(p);
      pl.setLocalPosition(0, 4.75, 0.08); pl.setLocalEulerAngles(0, 0, 0);
      const lamp = this.prim('sphere', 1.55, 2.0, 0.1, 0.12, 0.12, 0.12, M.neonR, { parent: p, dyn: true });
      const lift = { x, z, reg, name, doors: [dl, dr] as [pc.Entity, pc.Entity], open: 0 };
      this.lifts.push(lift);
      this.anims.push((t, dt) => {
        const want = this.riding && this.lift === lift ? 1 : 0;
        lift.open += (want - lift.open) * Math.min(1, dt * 3);
        dl.setLocalPosition(-0.62 - lift.open * 1.15, 1.95, 0.06);
        dr.setLocalPosition(0.62 + lift.open * 1.15, 1.95, 0.06);
        lamp.enabled = this.lift === lift ? Math.sin(t * 6) > 0 : true;
      });
    }
    this.terminal(cx + 6.5, cz - 9, -36, tx('Лифты · схема'), [
      tx('Четыре грузовых лифта ведут к служебным люкам на каждом материке парка.'),
      tx('Солярия, Кагун, Понтолас, Лабия. Люк наверху — под старым надгробием.'),
      tx('Гости не должны видеть, как из могилы выходит человек. Выходить, когда рядом никого нет.'),
    ]);
  }
  /** Поехать наверх лифтом: двери открываются, гул мотора, экран темнеет — и лорд на материке у его тайного надгробия. */
  private ride(): void {
    const l = this.lift;
    if (!l || this.riding || this.closing) return;
    this.riding = true;
    this.ui['uw-lift']!.style.display = 'none';
    this.snd?.liftHum();
    setTimeout(() => this.close(l.reg), 1300);
  }
  /** Убрать всё своё и вернуть миру камеры, интерфейс, туман и свет. */
  kill(): void {
    this.closing = true;
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    this.app.off('update', this.onUpdate);
    this.app.off('prerender', this.onPre);
    try { this.frame?.destroy(); } catch { /* */ }
    this.frame = null;
    try { if (this.batch >= 0) this.app.batcher.removeGroup(this.batch); } catch (e) { console.warn('[uw] batch', e); }
    try { this.root?.destroy(); } catch (e) { console.warn('[uw] root', e); }
    try { if (this.layer) this.app.scene.layers.remove(this.layer); } catch { /* */ }
    for (const m of this.mats.values()) try { m.destroy(); } catch { /* */ }
    for (const t of this.texs) try { t.destroy(); } catch { /* */ }
    for (const m of this.rings.values()) try { m.destroy(); } catch { /* */ }
    for (const c of this.camsOff) try { c.enabled = true; } catch { /* */ }
    for (const h of this.hudVis) h.el.style.visibility = h.v;
    const s0 = this.scene0, sc = this.app.scene;
    if (s0) { sc.ambientLight = s0.amb; sc.fog.type = s0.fogType; sc.fog.color = s0.fogColor; sc.fog.density = s0.fogDensity; }
    this.vrKill();
    if (this.musVis) document.removeEventListener('visibilitychange', this.musVis);
    try { const a = this.mus; if (a) { a.pause(); a.removeAttribute('src'); a.load(); } } catch { /* */ }
    this.mus = null; this.scw = null;
    this.snd?.stop(); this.snd = null;
    this.ov.remove();
  }
  // ═════════════════════════════ Claude 16.11 (Олег): кресло погружения — ролик Crownville Corp как VR ═════════════════════════════
  // Кресло у южной стены зала Архитекторов, лицом к столу. Сел — камера опускается в кресло, на голову опускается кольцо света,
  // «падение в зрачок» — и ролик во весь экран. Ролик не в сборке: uwv/corp-<ru|en>.mp4 (720p) отдаёт nginx беты из папки uw-live.
  private vrSeat: { x: number; z: number; ring: pc.Entity; lamp: pc.Entity; halo: pc.StandardMaterial } | null = null;
  private vrNear = false;
  private vrS = 0;   // 0 — стоит, 1 — садится, 2 — кольцо, 3 — зрачок, 4 — смотрит, 5 — встаёт
  private vrT = 0;
  private vrErr = false;
  private vrMus = 'on';
  private vrCur = { x: 0, y: EYE, z: 0, yaw: 0, pitch: 0, fov: 72, ring: 3.55, glow: 1.5, iris: 100 };
  private vrFrom = { x: 0, y: EYE, z: 0, yaw: 0, pitch: 0, fov: 72, ring: 3.55, glow: 1.5, iris: 100 };
  private vrEl: Record<string, HTMLElement> = {};
  private vrVid: HTMLVideoElement | null = null;
  private scw: { play(): void; pause(): void } | null = null;

  private buildVrChair(x: number, z: number): void {
    const M = this.M, p = new pc.Entity('vr-chair', this.app);
    p.setLocalPosition(x, 0, z); this.root.addChild(p);
    const o = { parent: p };
    this.prim('cylinder', 0, 0.1, 0, 3.6, 0.2, 3.6, M.black, o);                        // подиум
    this.ring(0, 0.22, 0, 1.78, 0.045, M.neonC, o);
    this.ring(0, 0.22, 0, 1.2, 0.025, M.neonR, o);
    this.box(0, 0.6, -0.1, 0.4, 0.8, 0.5, M.steel, o);                                   // стойка
    this.box(0, 1.02, 0.05, 1.15, 0.18, 1.25, M.black, o);                               // сиденье
    this.box(0, 1.14, 0.08, 1.0, 0.07, 1.1, M.white, o);
    this.box(0, 1.95, -0.66, 1.1, 1.75, 0.16, M.black, { parent: p, rx: -16 });          // спинка, откинута назад
    this.box(0, 1.95, -0.57, 0.9, 1.6, 0.04, M.white, { parent: p, rx: -16 });
    this.box(0, 1.95, -0.76, 0.06, 1.5, 0.02, M.neonR, { parent: p, rx: -16 });
    for (const s of [-1, 1]) {                                                           // подлокотники
      this.box(s * 0.64, 1.42, 0.12, 0.16, 0.1, 1.05, M.steel, o);
      this.box(s * 0.64, 1.22, 0.5, 0.1, 0.32, 0.1, M.steel, o);
      this.box(s * 0.64, 1.48, 0.12, 0.04, 0.02, 0.9, M.neonC, o);
    }
    this.box(0, 0.76, 0.92, 0.95, 0.1, 0.6, M.black, { parent: p, rx: 22 });             // подножка
    this.box(0, 2.05, -1.3, 0.2, 4.1, 0.2, M.steel, o);                                  // стойка за спинкой и консоль над головой
    this.box(0, 4.05, -0.6, 0.2, 0.18, 1.5, M.steel, o);
    this.box(0, 3.95, 0.0, 0.62, 0.06, 0.62, M.neonC, o);
    const halo = this.mat('vrHalo', { e: [0.45, 0.95, 1], ei: 1.5 });
    const ring = this.ring(0, 3.55, 0, 0.46, 0.035, halo, { parent: p, dyn: true });
    const lamp = new pc.Entity('vr-l', this.app);
    lamp.addComponent('light', { type: 'omni', color: C(0.4, 0.9, 1), range: 6, intensity: 0.5, castShadows: false, layers: [this.layer.id] });
    lamp.setLocalPosition(0, 3.4, 0); p.addChild(lamp);
    this.plate(x, 4.75, z - 0.6, 3.4, 0.6, 0, this.textTex([tx('КРЕСЛО ПОГРУЖЕНИЯ')], { col: '#8ff2ff', h: 128, glow: true }), 'vrsign', true, 1.5);
    this.boxes.push({ x0: x - 0.8, z0: z - 1.45, x1: x + 0.8, z1: z + 0.65 });
    this.vrSeat = { x, z, ring, lamp, halo };
    // интерфейс: «Сесть», зрачок, экран VR
    const mk = (tag: string, id: string, html = ''): HTMLElement => { const e = document.createElement(tag); if (id) e.id = id; e.innerHTML = html; return e; };
    const sit = mk('button', 'uw-sit', '🪑 ' + tx('Сесть'));
    const iris = mk('div', 'uw-iris');
    const vr = mk('div', 'uw-vr', `<div class="uw-vr-in"></div><div class="uw-vr-scan"></div><div class="uw-vr-flash"></div><div class="uw-vr-hud">◉ CROWNVILLE CORP · VR</div><div class="uw-vr-bar"><i></i></div><button id="uw-vr-play" type="button"></button><button id="uw-vr-up" type="button">⬆ ${tx('Встать')}</button>`);
    (sit as HTMLButtonElement).type = 'button';
    const st = document.createElement('style'); st.textContent = VR_CSS;
    this.ov.append(sit, iris, vr, st);
    this.vrEl = { sit, iris, vr, box: vr.querySelector('.uw-vr-in') as HTMLElement, bar: vr.querySelector('.uw-vr-bar i') as HTMLElement, play: vr.querySelector('#uw-vr-play') as HTMLElement, up: vr.querySelector('#uw-vr-up') as HTMLElement };
    // click, а не pointerdown: на телефоне только он считается жестом — без жеста ролик со звуком не запустится
    const on = (el: HTMLElement, f: () => void): void => {
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); f(); });
    };
    on(sit, () => this.vrSit());
    on(this.vrEl.up!, () => this.vrStand());
    on(this.vrEl.play!, () => this.vrRetry());
    vr.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  }
  private vrSrc(): string { return 'uwv/corp-' + (currentLang() === 'ru' ? 'ru' : 'en') + '-2.mp4?v=' + VR_VER; }   // Claude 17.11 (Олег): недра открыты всем: ролик с момента у кресла
  private vrMakeVid(): HTMLVideoElement {
    const v = document.createElement('video');
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.setAttribute('disablepictureinpicture', '');
    v.playsInline = true; v.preload = 'auto'; v.controls = false;
    v.addEventListener('ended', () => { if (this.vrS === 4) this.vrStand(); });
    v.addEventListener('timeupdate', () => { if (v.duration) this.vrEl.bar!.style.width = (v.currentTime / v.duration * 100).toFixed(2) + '%'; });
    v.addEventListener('error', () => { this.vrErr = true; if (this.vrS === 4) this.vrShowBtn(); });
    ownMedia(v);
    this.vrEl.box!.appendChild(v);
    this.vrVid = v;
    return v;
  }
  /** Сесть (из жеста): ролик начинает грузиться сразу и «разрешается» звук — потом он запустится сам. */
  private vrSit(): void {
    const s = this.vrSeat;
    if (!s || this.vrS || this.closing || this.reading || this.riding || !this.vrNear) return;
    this.vrS = 1; this.vrT = 0; this.vrNear = false; this.vrErr = false;
    this.vrEl.sit!.style.display = 'none';
    for (const id of ['uw-exit', 'uw-read', 'uw-lift', 'uw-joy']) { const e = this.ui[id]; if (e) e.style.display = 'none'; }
    this.joy = null; this.look = null; this.keys.clear();
    this.vrFrom = { x: this.px, y: EYE, z: this.pz, yaw: this.yaw, pitch: this.pitch, fov: 72, ring: 3.55, glow: 1.5, iris: 100 };
    this.vrCur = { ...this.vrFrom };
    try { this.scw?.pause(); } catch { /* */ }
    this.vrMus = 'paused';
    this.snd?.beep();
    // Олег 18.11: кто сел в кресло погружения (награда первому) — строка kind 'uwsit' в mp-data/client-events.jsonl
    try {
      const kw = (window as unknown as { __kw?: { uidStr?: string } }).__kw, mp = (import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH || '';
      if (kw?.uidStr) void fetch(`${location.origin}${mp}kingdoms/err`, { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ id: kw.uidStr, kind: 'uwsit', msg: 'сел в кресло погружения', x: { px: Math.round(this.px * 10) / 10, pz: Math.round(this.pz * 10) / 10 } }) }).catch(() => undefined);
    } catch { /* не критично */ }
    const v = this.vrVid ?? this.vrMakeVid();
    v.src = this.vrSrc();
    v.muted = false; v.volume = 0;
    try { const pr = v.play(); if (pr) pr.then(() => { if (this.vrS !== 4) v.pause(); }).catch(() => undefined); } catch { /* */ }
  }
  private vrShowBtn(): void {
    const b = this.vrEl.play!;
    b.textContent = this.vrErr ? '⚠ ' + tx('Видео не загрузилось. Попробуй ещё раз.') : '▶ ' + tx('Нажми, чтобы смотреть');
    b.style.display = 'flex';
  }
  private vrRetry(): void {
    const v = this.vrVid;
    if (!v || this.vrS !== 4) return;
    if (this.vrErr) { this.vrErr = false; v.src = this.vrSrc(); }
    this.vrPlay();
  }
  private vrPlay(): void {
    const v = this.vrVid;
    if (!v || this.vrS !== 4) return;
    this.vrEl.play!.style.display = 'none';
    v.muted = false; v.volume = gameVolAll();
    try {
      const pr = v.play();
      if (pr) pr.catch((e) => { console.warn('[uw] vr play', String(e)); if (this.vrS === 4) this.vrShowBtn(); });
    } catch { this.vrShowBtn(); }
  }
  /** Встать: в любой момент («Встать», Esc) или сам в конце ролика. */
  private vrStand(): void {
    if (!this.vrS || this.vrS === 5) return;
    const was = this.vrS;
    this.vrS = 5; this.vrT = 0;
    this.vrFrom = { ...this.vrCur };
    try { this.vrVid?.pause(); } catch { /* */ }
    this.vrEl.play!.style.display = 'none';
    this.vrEl.vr!.classList.remove('on');
    if (was === 4) this.vrFrom.iris = 0;
    this.cam.camera!.enabled = true;
    this.snd?.duck(false);
  }
  private vrFrame(dt: number): void {
    const s = this.vrSeat;
    if (!s) return;
    if (!this.vrS) {
      s.halo.emissiveIntensity = 1.3 + Math.sin(this.t * 2.2) * 0.5; s.halo.update();
      const near = !this.riding && !this.reading && Math.hypot(s.x - this.px, s.z + 1.0 - this.pz) < 2.3;
      if (near !== this.vrNear) { this.vrNear = near; this.vrEl.sit!.style.display = near ? 'flex' : 'none'; }
      return;
    }
    this.vrT += dt;
    const T = this.vrT, f = this.vrFrom, c = this.vrCur;
    const ease = (k: number): number => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
    const turn = (a: number, b: number, k: number): number => { const d = ((b - a) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; return a + d * k; };
    const SX = s.x, SY = 2.08, SZ = s.z - 0.05, SYAW = Math.PI;   // глаза в кресле, взгляд на стол
    if (this.vrS === 1) {   // садится
      const k = ease(T / 1.3);
      c.x = lerp(f.x, SX, k); c.y = lerp(f.y, SY, k); c.z = lerp(f.z, SZ, k); c.yaw = turn(f.yaw, SYAW, k); c.pitch = lerp(f.pitch, 0.1, k);
      if (T >= 1.3) { this.vrS = 2; this.vrT = 0; this.snd?.vrRing(); }
    } else if (this.vrS === 2) {   // кольцо света опускается на голову: сначала взгляд вверх, потом вслед за кольцом
      const k = ease(T / 2.0);
      c.x = SX; c.y = SY; c.z = SZ; c.yaw = SYAW;
      c.pitch = T < 0.7 ? lerp(0.1, 1.2, ease(T / 0.7)) : lerp(1.2, 0.05, ease((T - 0.7) / 1.3));
      c.ring = lerp(3.55, SY + 0.12, k); c.glow = lerp(1.5, 7, k);
      if (T >= 2.0) { this.vrS = 3; this.vrT = 0; this.vrEl.iris!.style.display = 'block'; this.snd?.duck(true); }
    } else if (this.vrS === 3) {   // падение в зрачок
      const k = ease(T / 1.4);
      c.fov = lerp(72, 16, k); c.iris = lerp(100, 0, Math.min(1, T / 1.3)); c.pitch = lerp(0.05, 0, k);
      if (T >= 1.45) {
        this.vrS = 4; this.vrT = 0;
        const vr = this.vrEl.vr!;
        vr.style.display = 'block'; void vr.offsetWidth; vr.classList.add('on');
        this.vrEl.iris!.style.display = 'none';
        this.cam.camera!.enabled = false;   // пока идёт ролик, недра не рисуем (телефону легче)
        const v = this.vrVid;
        if (v) { try { v.currentTime = 0; } catch { /* */ } }
        if (this.vrErr) this.vrShowBtn(); else this.vrPlay();
      }
    } else if (this.vrS === 5) {   // встаёт у кресла
      const k = ease(T / 1.3), SZ1 = s.z + 1.7;
      c.x = lerp(f.x, SX, k); c.y = lerp(f.y, EYE, k); c.z = lerp(f.z, SZ1, k); c.yaw = turn(f.yaw, SYAW, k); c.pitch = lerp(f.pitch, 0, k);
      c.fov = lerp(f.fov, 72, ease(T / 0.8)); c.ring = lerp(f.ring, 3.55, k); c.glow = lerp(f.glow, 1.5, k);
      c.iris = lerp(f.iris, 100, ease(T / 0.7));
      this.vrEl.iris!.style.display = c.iris < 99 ? 'block' : 'none';
      if (T > 0.75) this.vrEl.vr!.style.display = 'none';
      if (T >= 1.3) {
        this.vrS = 0; this.vrT = 0;
        this.px = SX; this.pz = SZ1; this.yaw = SYAW; this.pitch = 0; this.py = EYE;
        this.vrEl.iris!.style.display = 'none'; this.vrEl.vr!.style.display = 'none';
        this.term = null; this.lift = null; this.vrNear = false;
        try { this.scw?.play(); } catch { /* */ }
        this.vrMus = 'on';
        c.fov = 72;
      }
    }
    s.ring.setLocalPosition(0, c.ring, 0);
    s.lamp.setLocalPosition(0, c.ring - 0.1, 0);
    s.lamp.light!.intensity = 0.5 + (c.glow - 1.5) * 0.35;
    s.halo.emissiveIntensity = c.glow * (1 + Math.sin(this.t * 9) * 0.08); s.halo.update();
    this.cam.camera!.fov = c.fov;
    this.vrEl.iris!.style.setProperty('--r', c.iris.toFixed(2) + 'vmax');
    this.cam.setLocalPosition(c.x, c.y, c.z);
    this.cam.setLocalEulerAngles(c.pitch * pc.math.RAD_TO_DEG, c.yaw * pc.math.RAD_TO_DEG, 0);
  }
  private vrKill(): void {
    const v = this.vrVid;
    if (!v) return;
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* */ }
    this.vrVid = null;
  }
  /** Для робота: где стоит и куда смотрит, что рядом. */
  info(): Record<string, unknown> { return { x: +this.px.toFixed(2), y: +this.py.toFixed(2), z: +this.pz.toFixed(2), yaw: +this.yaw.toFixed(3), pitch: +this.pitch.toFixed(3), zone: this.zone, term: this.term?.title ?? '', falling: this.falling, vr: this.vrS, mus: this.vrMus, near: this.vrNear, music: this.mus ? { src: this.mus.currentSrc.replace(/^.*\/uwv\//, 'uwv/'), paused: this.mus.paused, t: +this.mus.currentTime.toFixed(1), vol: +this.mus.volume.toFixed(2), muted: this.mus.muted } : null }; }
  /** Для робота: встать в точку и посмотреть (yaw/pitch — радианы). */
  put(x: number, z: number, yaw: number, pitch = 0): void { this.px = x; this.pz = z; this.yaw = yaw; this.pitch = pitch; this.falling = false; this.py = EYE; }
}
/** Для робота (window.__uw): текущие недра. */
export function underworldDebug(): { info(): Record<string, unknown>; put(x: number, z: number, yaw: number, pitch?: number): void; close(): void } | null {
  const u = open;
  return u ? { info: () => u.info(), put: (x, z, y, p) => u.put(x, z, y, p), close: () => (u as unknown as { close(): void }).close() } : null;
}

/** Бегущие строки на экранах. */
function M_scroll(M: Record<string, pc.StandardMaterial>, t: number): void {
  const r = M.screenR, c = M.screenC;
  if (r) { r.emissiveMapOffset.set(0, -t * 0.06); r.update(); }
  if (c) { c.emissiveMapOffset.set(t * 0.02, 0); c.update(); }
}

// ═════════════════════════════ звук: гул машин, шаги, лязг вдали ═════════════════════════════
class Hum {
  private ctx: AudioContext;
  private out: GainNode;
  private nextClank = 4;
  private noise: AudioBuffer;
  static make(): Hum | null {
    try { const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return null; const c = new AC(); ownAudio(c); return new Hum(c); } catch { return null; }
  }
  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = 0; this.out.connect(ctx.destination);
    this.out.gain.linearRampToValueAtTime(0.35, ctx.currentTime + 2.5);   // под музыкой гул машин и неона — фоном, тише
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // гул: два расстроенных низких тона через фильтр + шум вентиляции
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; lp.connect(this.out);
    for (const f of [43, 43.6, 86.3]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = f > 80 ? 0.025 : 0.05; o.connect(g); g.connect(lp); o.start(); }
    const ns = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 520;
    const ng = ctx.createGain(); ng.gain.value = 0.05;
    ns.connect(bp); bp.connect(ng); ng.connect(this.out); ns.start();
    // Олег 19.10 (2): мягкий гул неона — сетевые 100 Гц с гармониками (в наших паках такого звука нет, только бой и средневековье),
    // мягко сглажен фильтром, дышит медленным мерцанием; изредка лампа коротко потрескивает (crackle)
    const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 900; nf.Q.value = 0.4;
    const neon = ctx.createGain(); neon.gain.value = 0.0;
    nf.connect(neon); neon.connect(this.out);
    for (const [f, v, t] of [[100, 0.03, 'sine'], [200, 0.016, 'sine'], [300, 0.008, 'triangle'], [400, 0.004, 'sine'], [120.4, 0.006, 'sine']] as [number, number, OscillatorType][]) {
      const o = ctx.createOscillator(); o.type = t; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = v; o.connect(g); g.connect(nf); o.start();
    }
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.23; lg.gain.value = 0.25;
    lfo.connect(lg); lg.connect(neon.gain); lfo.start();
    neon.gain.linearRampToValueAtTime(1, ctx.currentTime + 3);
  }
  private nextCrackle = 2;
  wake(): void { if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined); }
  private burst(freq: number, q: number, dur: number, vol: number, delay = 0): void {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); const t0 = c.currentTime + delay;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  }
  private tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0): void {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain(); const t0 = c.currentTime + delay;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.out); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  step(): void { this.burst(1800 + Math.random() * 600, 2.5, 0.07, 0.07); }
  thud(): void { this.tone(55, 0.6, 0.5, 'sine'); this.burst(300, 1, 0.4, 0.35); }
  beep(): void { this.tone(880, 0.09, 0.08, 'square'); this.tone(1320, 0.09, 0.06, 'square', 0.1); }
  tick(): void { this.tone(2400, 0.02, 0.015, 'square'); }
  /** Лифт тронулся: звонок, шипение дверей, нарастающий гул мотора. */
  liftHum(): void {
    this.tone(988, 0.25, 0.12, 'sine'); this.tone(1318, 0.35, 0.1, 'sine', 0.18);
    this.burst(900, 0.8, 0.6, 0.12, 0.25);
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(40, c.currentTime + 0.4); o.frequency.linearRampToValueAtTime(90, c.currentTime + 1.6);
    g.gain.setValueAtTime(0, c.currentTime + 0.4); g.gain.linearRampToValueAtTime(0.18, c.currentTime + 1.2); g.gain.linearRampToValueAtTime(0, c.currentTime + 1.8); o.connect(g); g.connect(this.out); o.start(c.currentTime + 0.4); o.stop(c.currentTime + 1.9);
  }
  /** Удар кулаком в стекло капсулы: глухой удар, звон стекла, гул по металлу. v — громкость по расстоянию (0..1). */
  knock(v: number): void {
    this.tone(68, 0.28, 0.55 * v, 'sine');
    this.burst(380, 1.2, 0.16, 0.35 * v);
    this.burst(2600 + Math.random() * 600, 6, 0.09, 0.14 * v, 0.005);
    this.burst(5200, 9, 0.05, 0.05 * v, 0.01);
  }
  frame(dt: number): void {
    this.nextCrackle -= dt;
    if (this.nextCrackle <= 0) {   // лампа потрескивает: пара тихих щелчков подряд
      this.nextCrackle = 3 + Math.random() * 7;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) this.burst(3500 + Math.random() * 2500, 1.5, 0.03, 0.025, k * (0.05 + Math.random() * 0.08));
    }
    this.nextClank -= dt;
    if (this.nextClank > 0) return;
    this.nextClank = 6 + Math.random() * 10;
    const f = 200 + Math.random() * 500;   // далёкий лязг металла с эхом
    for (let k = 0; k < 4; k++) this.burst(f * (1 + k * 0.03), 8, 0.9, 0.12 / (k + 1), k * 0.22);
  }
  /** Claude 16.11: кресло погружения — гул уходит, пока идёт ролик; звон кольца света. */
  duck(on: boolean): void { try { const t = this.ctx.currentTime, g = this.out.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? 0 : 0.35, t + (on ? 0.9 : 1.6)); } catch { /* */ } }
  vrRing(): void { this.tone(330, 1.8, 0.07, 'sine'); this.tone(495, 1.6, 0.05, 'sine', 0.25); this.tone(660, 1.4, 0.035, 'triangle', 0.6); this.tone(990, 1.0, 0.02, 'sine', 1.0); }
  stop(): void {
    try { this.out.gain.cancelScheduledValues(this.ctx.currentTime); this.out.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.5); } catch { /* */ }
    setTimeout(() => { void this.ctx.close().catch(() => undefined); }, 700);
  }
}

const UI_HTML = `
<div id="uw-in"></div>
<div id="uw-fade"></div>
<div id="uw-zone"></div>
<div id="uw-title"><b>${tx('НЕДРА КРОУНВИЛЯ')}</b><span>${tx('служебный уровень −1 · ниже парка')}</span></div>
<div id="uw-hint">${tx('Слева — идти, справа — смотреть. У терминалов жми 📟.')}</div>
<button id="uw-lift" type="button"></button>
<button id="uw-read" type="button">📟 ${tx('Терминал')}</button>
<div id="uw-joy"><div id="uw-knob"></div></div>
<div id="uw-panel"><div class="uw-pbox"><div id="uw-ptitle"></div><pre id="uw-ptext"></pre><button id="uw-pclose" type="button">${tx('Закрыть')}</button></div></div>`;
const UI_CSS = `
#uw-ov{position:fixed;inset:0;z-index:2147483000;background:transparent;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;font-family:system-ui,"Segoe UI",Roboto,sans-serif}
#uw-in{position:absolute;inset:0;touch-action:none}
#uw-fade{position:absolute;inset:0;background:#000;opacity:1;transition:opacity .9s ease;pointer-events:none}
#uw-exit{position:absolute;left:12px;top:calc(var(--uw-sat,0px) + 12px);padding:9px 14px;border-radius:12px;border:1px solid rgba(95,232,255,.55);background:rgba(4,12,18,.6);color:#bff6ff;font:800 14px system-ui,sans-serif;letter-spacing:.04em;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
#uw-zone{position:absolute;left:50%;top:calc(var(--uw-sat,0px) + 60px);transform:translateX(-50%);padding:6px 14px;border-left:3px solid #ff4a30;background:linear-gradient(90deg,rgba(40,6,4,.65),rgba(0,0,0,0));color:#ffd8cc;font:700 13px system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;opacity:0;pointer-events:none;max-width:92vw;overflow:hidden;text-overflow:ellipsis}
#uw-zone.on{animation:uwz 4.5s ease forwards}
@keyframes uwz{0%{opacity:0;transform:translate(-50%,-6px)}10%{opacity:1;transform:translate(-50%,0)}80%{opacity:1}100%{opacity:.0}}
#uw-music{position:absolute;right:12px;top:calc(var(--uw-sat,0px) + 12px);width:min(44vw,320px);height:20px;opacity:.8;border-radius:4px;overflow:hidden}
#uw-music iframe{display:block;width:100%;height:20px;border:0}
#uw-title{position:absolute;left:0;right:0;top:34%;text-align:center;opacity:0;transition:opacity 1.2s ease;pointer-events:none}
#uw-title.on{opacity:1}
#uw-title b{display:block;font:900 30px system-ui,sans-serif;letter-spacing:.32em;color:#e9fbff;text-shadow:0 0 18px rgba(80,230,255,.8),0 0 2px #fff}
#uw-title span{display:block;margin-top:8px;font:600 13px system-ui,sans-serif;letter-spacing:.28em;color:#ff7a5c;text-transform:uppercase}
#uw-hint{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 26px);transform:translateX(-50%);padding:8px 14px;border-radius:10px;background:rgba(0,0,0,.55);color:#cfefff;font:600 13px system-ui,sans-serif;opacity:0;transition:opacity .8s;pointer-events:none;white-space:nowrap}
#uw-hint.on{opacity:1}
#uw-lift{position:absolute;right:16px;bottom:calc(env(safe-area-inset-bottom,0px) + 150px);display:none;align-items:center;gap:6px;padding:12px 16px;border-radius:14px;border:1px solid rgba(255,214,120,.8);background:rgba(28,20,4,.78);color:#ffe7b0;font:800 15px system-ui,sans-serif;box-shadow:0 0 18px rgba(255,200,90,.35)}
#uw-read{position:absolute;right:16px;bottom:calc(env(safe-area-inset-bottom,0px) + 96px);display:none;align-items:center;gap:6px;padding:12px 16px;border-radius:14px;border:1px solid rgba(95,232,255,.7);background:rgba(4,20,28,.72);color:#bff6ff;font:800 15px system-ui,sans-serif;box-shadow:0 0 18px rgba(60,220,255,.35)}
#uw-joy{position:absolute;width:120px;height:120px;border-radius:50%;border:2px solid rgba(95,232,255,.35);background:rgba(0,30,40,.18);display:none;pointer-events:none}
#uw-knob{position:absolute;left:38px;top:38px;width:44px;height:44px;border-radius:50%;background:rgba(95,232,255,.45);box-shadow:0 0 14px rgba(95,232,255,.6)}
#uw-panel{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}
#uw-panel .uw-pbox{width:min(92vw,520px);max-height:70vh;overflow:auto;padding:16px 18px;border:1px solid rgba(95,232,255,.6);border-radius:10px;background:rgba(2,10,14,.92);box-shadow:0 0 30px rgba(40,200,255,.25),inset 0 0 40px rgba(40,200,255,.06)}
#uw-ptitle{font:800 14px ui-monospace,Consolas,monospace;letter-spacing:.08em;color:#5fe8ff;margin-bottom:10px;text-transform:uppercase}
#uw-ptext{margin:0;white-space:pre-wrap;font:500 14px/1.5 ui-monospace,Consolas,monospace;color:#c8f6ff;min-height:5em}
#uw-pclose{margin-top:12px;padding:8px 16px;border-radius:8px;border:1px solid rgba(255,90,60,.6);background:rgba(40,6,4,.6);color:#ffd2c4;font:700 13px system-ui,sans-serif}`;

// Claude 16.11 (Олег): кресло погружения. Новый ролик — положить mp4 в uw-live/ беты (corp-ru.mp4, corp-en.mp4) и поднять VR_VER.
const VR_VER = '2';
const VR_CSS = `
#uw-sit{position:absolute;right:16px;bottom:calc(env(safe-area-inset-bottom,0px) + 96px);display:none;align-items:center;gap:6px;padding:12px 18px;border-radius:14px;border:1px solid rgba(95,232,255,.85);background:rgba(4,20,28,.8);color:#bff6ff;font:800 15px system-ui,sans-serif;box-shadow:0 0 22px rgba(60,220,255,.45)}
#uw-iris{position:absolute;inset:0;display:none;pointer-events:none;--r:100vmax;background:radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 0,rgba(0,0,0,0) var(--r),rgba(120,242,255,.95) calc(var(--r) + .6vmax),rgba(8,40,60,.97) calc(var(--r) + 2.6vmax),#000 calc(var(--r) + 7vmax))}
#uw-vr{position:absolute;inset:0;display:none;background:#000;opacity:0;transition:opacity .7s ease}
#uw-vr.on{opacity:1}
#uw-vr .uw-vr-in{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
#uw-vr video{display:block;width:100%;height:100%;object-fit:contain;background:#000}
#uw-vr .uw-vr-scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(120,240,255,.045) 0 1px,rgba(0,0,0,0) 1px 3px),radial-gradient(ellipse at center,rgba(0,0,0,0) 64%,rgba(0,8,14,.7) 100%);box-shadow:inset 0 0 60px rgba(60,220,255,.22)}
#uw-vr .uw-vr-flash{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,#fff 0,#bff6ff 40%,rgba(95,232,255,0) 75%);opacity:0}
#uw-vr.on .uw-vr-flash{animation:uwvrf 1.1s ease-out}
@keyframes uwvrf{0%{opacity:.95}100%{opacity:0}}
#uw-vr .uw-vr-hud{position:absolute;right:14px;top:calc(var(--uw-sat,0px) + 14px);font:700 11px ui-monospace,Consolas,monospace;letter-spacing:.18em;color:rgba(140,245,255,.65);pointer-events:none}
#uw-vr .uw-vr-bar{position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(95,232,255,.12);pointer-events:none}
#uw-vr .uw-vr-bar i{display:block;height:100%;width:0;background:#5fe8ff;box-shadow:0 0 8px #5fe8ff}
#uw-vr-up{position:absolute;left:12px;top:calc(var(--uw-sat,0px) + 12px);padding:9px 14px;border-radius:12px;border:1px solid rgba(95,232,255,.55);background:rgba(4,12,18,.6);color:#bff6ff;font:800 14px system-ui,sans-serif;letter-spacing:.04em;opacity:.8}
#uw-vr-play{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none;align-items:center;justify-content:center;gap:8px;padding:14px 22px;border-radius:14px;border:1px solid rgba(95,232,255,.85);background:rgba(4,20,28,.88);color:#e9fbff;font:800 16px system-ui,sans-serif;max-width:86vw;text-align:center}`;
