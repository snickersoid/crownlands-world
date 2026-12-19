import * as pc from 'playcanvas';
import type { ModelStore, ModelKey } from './assets/models';

/**
 * Живые превью для «Оружейной»: рендерит реальную 3D-модель оружия/образа
 * (ту же, что игрок видит в бою) в маленькую картинку-иконку карточки.
 * Так витрина перестаёт быть «котом в мешке» — видно, что покупаешь.
 *
 * Рендер идёт в отдельный слой + off-screen RenderTarget через уже
 * загруженный ModelStore игры (текстуры/материалы уже корректно привязаны).
 * Любой сбой → возвращаем null, карточка остаётся с эмодзи (без регресса).
 */

const SIZE = 256;

/**
 * Вариант отделки модели для превью ТОП-предметов: 'golden' — огненно-золотое
 * оружие (WEAPONS.golden), 'fiery' — огненно-фиолетовая броня (ARMORS.fiery).
 * Обычные предметы идут без варианта. Нужен, чтобы карточка/слот показывали
 * свечение так же, как боец в бою/превью — иначе «топ-лук» выглядит обычным.
 */
export type ThumbVariant = 'golden' | 'fiery';

/** Ключ кэша: модель + вариант отделки (чтобы золотой лук не смешивался с обычным). */
function cacheKeyOf(key: ModelKey, variant?: ThumbVariant): string {
  return variant ? `${key}|${variant}` : key;
}

/**
 * Покрасить меши модели в «огненно-золотой» (то же, что applyGoldenSkin в бою):
 * золотой diffuse + сильный оранжево-золотой emissive (самосвечение, свет не нужен).
 * Материалы клонируем, чтобы не задеть обычные копии той же модели в кэше/сцене.
 */
function tintGolden(entity: pc.Entity): void {
  entity.findComponents('render').forEach((c) => {
    const rc = c as pc.RenderComponent;
    for (const mi of rc.meshInstances ?? []) {
      const src = mi.material as pc.StandardMaterial | null;
      if (!src) continue;
      const m = src.clone();
      // Полированное золото: металл + блеск + френель дают объёмные блики под
      // светом рига (плоская emissive-заливка убивала объём предмета).
      m.diffuse = new pc.Color(0.85, 0.6, 0.14);
      m.useMetalness = true;
      m.metalness = 1.0;
      m.gloss = 0.92;
      m.specular = new pc.Color(1.0, 0.86, 0.42);
      m.emissive = new pc.Color(0.95, 0.48, 0.06);
      m.emissiveIntensity = 0.6;
      m.fresnelModel = pc.FRESNEL_SCHLICK;
      m.update();
      mi.material = m;
    }
  });
}

/**
 * Покрасить модель в «огненно-фиолетовый» (ТОП-броня). В карточке-товаре красим
 * ВСЮ модель — это продуктовое превью, чтобы топ-качество было явно видно
 * (в бою по просьбе владельца горит только плащ, но на иконке нужен весь предмет).
 */
function tintFiery(entity: pc.Entity): void {
  entity.findComponents('render').forEach((c) => {
    const rc = c as pc.RenderComponent;
    for (const mi of rc.meshInstances ?? []) {
      const src = mi.material as pc.StandardMaterial | null;
      if (!src) continue;
      const m = src.clone();
      m.diffuse = new pc.Color(0.5, 0.16, 0.8);
      m.useMetalness = true;
      m.metalness = 0.9;
      m.gloss = 0.9;
      m.specular = new pc.Color(0.85, 0.5, 1.0);
      m.emissive = new pc.Color(0.55, 0.1, 0.95);
      m.emissiveIntensity = 0.65;
      m.fresnelModel = pc.FRESNEL_SCHLICK;
      m.update();
      mi.material = m;
    }
  });
}

/** Применить отделку варианта к модели превью. */
function applyVariant(entity: pc.Entity, variant?: ThumbVariant): void {
  if (variant === 'golden') tintGolden(entity);
  else if (variant === 'fiery') tintFiery(entity);
}

/**
 * Олег 11.11: у сапог в файле один (правый) сапог — в превью ставим рядом левый, зеркалом по X
 * (как на лорде в hydra-gear.ts), чтобы на карточке была пара. Возвращает меши второго сапога.
 */
const isBoots = (k: string): boolean => k === 'hydra-boots' || /^vg-boots-\d$/.test(k);
function addPairBoot(holder: pc.Entity, models: ModelStore, k: ModelKey, first: pc.MeshInstance[], layerId: number, variant?: ThumbVariant): pc.MeshInstance[] {
  if (!isBoots(k) || !first.length) return [];
  const inst = models.instantiate(k);
  if (!inst?.entity) return [];
  const bb = new pc.BoundingBox(), t = new pc.BoundingBox();
  first.forEach((mi, i) => { t.setFromTransformedAabb(mi.mesh.aabb, mi.node.getWorldTransform()); if (i) bb.add(t); else bb.copy(t); });
  const w = bb.getMax().x - bb.getMin().x;
  const wrap = new pc.Entity('am-thumb-boot2');
  wrap.setLocalScale(-1, 1, 1);
  wrap.setLocalPosition(2 * bb.getMax().x + w * 0.15, 0, 0);   // зеркало встаёт справа от первого с зазором
  wrap.addChild(inst.entity);
  holder.addChild(wrap);
  const mis: pc.MeshInstance[] = [];
  inst.entity.findComponents('render').forEach((c) => {
    const rc = c as pc.RenderComponent;
    rc.layers = [layerId];
    for (const mi of rc.meshInstances ?? []) mis.push(mi);
  });
  applyVariant(inst.entity, variant);
  return mis;
}

const cache = new Map<string, string | null>();
// Один ключ рендерится один раз; повторные запросы ждут тот же промис.
const inflight = new Map<string, Promise<string | null>>();
// Все превью делят ОДИН риг (камера/RT/слой). Параллельный рендер валит все
// модели в одну сцену и один RT — карточки получают одну картинку («смешались
// в одном слоте»). Поэтому гоняем рендеры строго по очереди.
let renderChain: Promise<unknown> = Promise.resolve();

let rig: {
  layer: pc.Layer;
  cam: pc.Entity;
  rt: pc.RenderTarget;
} | null = null;

let rigApp: pc.Application | null = null;   // MERCH 10.11: превью и в мире (у мира своё приложение)
function ensureRig(app: pc.Application): typeof rig {
  if (rig && rigApp === app) return rig;
  const device = app.graphicsDevice;

  const layer = new pc.Layer({ name: 'am-thumb' });
  app.scene.layers.push(layer);

  const colorBuffer = new pc.Texture(device, {
    name: 'am-thumb-rt',
    width: SIZE,
    height: SIZE,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: false,
    minFilter: pc.FILTER_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
  });
  const rt = new pc.RenderTarget({ colorBuffer, depth: true, samples: 1 });

  const cam = new pc.Entity('am-thumb-cam');
  cam.addComponent('camera', {
    clearColor: new pc.Color(0, 0, 0, 0),
    clearColorBuffer: true,
    clearDepthBuffer: true,
    nearClip: 0.05,
    farClip: 200,
    fov: 30,
    layers: [layer.id],
    renderTarget: rt,
  });
  app.root.addChild(cam);

  const key = new pc.Entity('am-thumb-key');
  key.addComponent('light', {
    type: 'directional',
    color: new pc.Color(1, 0.97, 0.9),
    intensity: 1.7,
    layers: [layer.id],
  });
  key.setEulerAngles(48, 28, 0);
  app.root.addChild(key);

  const fill = new pc.Entity('am-thumb-fill');
  fill.addComponent('light', {
    type: 'directional',
    color: new pc.Color(0.55, 0.68, 0.95),
    intensity: 0.75,
    layers: [layer.id],
  });
  fill.setEulerAngles(12, -150, 0);
  app.root.addChild(fill);

  rig = { layer, cam, rt }; rigApp = app;
  return rig;
}

/** Дождаться завершения кадра приложения (с тайм-аутом, чтобы не зависнуть). */
function frameEnd(app: pc.Application, ms = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean): void => { if (done) return; done = true; resolve(ok); };
    app.once('frameend', () => finish(true));
    setTimeout(() => finish(false), ms);
  });
}

/**
 * Отрендерить модель в data-URL картинку. Кэшируется по ключу.
 * @returns data:image/png или null (тогда карточка оставляет эмодзи).
 */
export function renderModelThumb(
  app: pc.Application,
  models: ModelStore,
  key: ModelKey,
  variant?: ThumbVariant,
): Promise<string | null> {
  // Модель ещё не догружена (OPTIONAL-предзагрузка) — не кэшируем «пусто», чтобы
  // карточка могла повторить попытку, когда GLB придёт.
  if (!models.has(key)) return Promise.resolve(null);
  const ck = cacheKeyOf(key, variant);
  const cached = cache.get(ck);
  if (cached !== undefined) return Promise.resolve(cached);
  const pending = inflight.get(ck);
  if (pending) return pending;
  // В очередь за ригом: рендерим только после того, как отрисуется предыдущий.
  const p = renderChain.then(() => renderThumbNow(app, models, key, variant)).then(
    (url) => { cache.set(ck, url); inflight.delete(ck); return url; },
    () => { cache.set(ck, null); inflight.delete(ck); return null; },
  );
  inflight.set(ck, p);
  renderChain = p.catch(() => { /* очередь не должна рваться */ });
  return p;
}

/** Собственно рендер одной модели в data-URL (вызывается строго по очереди). */
async function renderThumbNow(
  app: pc.Application,
  models: ModelStore,
  key: ModelKey,
  variant?: ThumbVariant,
): Promise<string | null> {
  try {
    const device = app.graphicsDevice as pc.GraphicsDevice & {
      isWebGPU?: boolean;
      setRenderTarget(rt: pc.RenderTarget | null): void;
      updateBegin(): void;
      updateEnd(): void;
      readPixels(x: number, y: number, w: number, h: number, pixels: Uint8Array): void;
    };
    if (device.isWebGPU || !models.has(key)) return null;

    const r = ensureRig(app);
    if (!r) return null;

    const inst = models.instantiate(key);
    if (!inst) return null;

    const holder = new pc.Entity('am-thumb-holder');
    holder.addChild(inst.entity);
    app.root.addChild(holder);

    const mis: pc.MeshInstance[] = [];
    inst.entity.findComponents('render').forEach((c) => {
      const rc = c as pc.RenderComponent;
      rc.layers = [r.layer.id];
      for (const mi of rc.meshInstances ?? []) mis.push(mi);
    });
    if (!mis.length) { holder.destroy(); return null; }

    // ТОП-предмет: золотая/фиолетовая отделка, чтобы иконка совпадала с боем.
    applyVariant(inst.entity, variant);
    mis.push(...addPairBoot(holder, models, key, mis, r.layer.id, variant));

    // Дать движку обновить world-трансформы и AABB.
    await frameEnd(app);

    const aabb = new pc.BoundingBox();
    aabb.copy(mis[0]!.aabb);
    for (let i = 1; i < mis.length; i++) aabb.add(mis[i]!.aabb);
    const c = aabb.center;
    const he = aabb.halfExtents;
    const radius = Math.max(he.x, he.y, he.z, 0.15) * 1.25;
    const fovRad = (30 * Math.PI) / 180;
    const dist = radius / Math.tan(fovRad / 2) + radius;
    const dir = new pc.Vec3(0.55, 0.45, 1).normalize();
    r.cam.setPosition(c.x + dir.x * dist, c.y + dir.y * dist, c.z + dir.z * dist);
    r.cam.lookAt(c.x, c.y, c.z);

    // Кадр(ы), чтобы камера отрисовала модель в RT.
    await frameEnd(app);
    await frameEnd(app);

    const pixels = new Uint8Array(SIZE * SIZE * 4);
    device.setRenderTarget(r.rt);
    device.updateBegin();
    device.readPixels(0, 0, SIZE, SIZE, pixels);
    device.updateEnd();
    device.setRenderTarget(null);

    holder.destroy();

    // Проверка «есть ли что показывать»: покрытие альфой и не слишком темно.
    let cov = 0;
    let lum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3]!;
      if (a > 16) {
        cov++;
        lum += pixels[i]! * 0.299 + pixels[i + 1]! * 0.587 + pixels[i + 2]! * 0.114;
      }
    }
    if (cov < SIZE * SIZE * 0.01) return null; // почти пусто
    if (lum / cov < 10) return null;           // чёрный силуэт — не показываем

    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(SIZE, SIZE);
    // readPixels отдаёт снизу-вверх — переворачиваем по Y.
    for (let y = 0; y < SIZE; y++) {
      const src = (SIZE - 1 - y) * SIZE * 4;
      img.data.set(pixels.subarray(src, src + SIZE * 4), y * SIZE * 4);
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch (e) {
    console.warn('[armory-thumbs] render failed for', key, e);
    return null;
  }
}

/* ── Живое превью: модель медленно вращается в карточке при выборе ───────── */

let live: {
  onUpdate: (dt: number) => void;
  holder: pc.Entity;
} | null = null;

/** Остановить активное живое превью (если есть) и вернуть камеру рига в покой. */
export function stopLivePreview(app: pc.Application): void {
  if (!live) return;
  app.off('update', live.onUpdate);
  try { live.holder.destroy(); } catch { /* */ }
  live = null;
}

/**
 * Запустить живое 3D-превью выбранного товара: реальная модель (оружие/образ)
 * медленно вращается вокруг вертикали, кадры пишутся в переданный <canvas>.
 * Вращаем не модель, а орбиту камеры вокруг её центра — надёжно и без
 * пересчёта пивота. Любой сбой → false (карточка остаётся со статичным превью).
 */
export function startLivePreview(
  app: pc.Application,
  models: ModelStore,
  key: ModelKey,
  canvas: HTMLCanvasElement,
  variant?: ThumbVariant,
): boolean {
  stopLivePreview(app);
  try {
    const device = app.graphicsDevice as pc.GraphicsDevice & {
      isWebGPU?: boolean;
      setRenderTarget(rt: pc.RenderTarget | null): void;
      updateBegin(): void;
      updateEnd(): void;
      readPixels(x: number, y: number, w: number, h: number, pixels: Uint8Array): void;
    };
    if (device.isWebGPU || !models.has(key)) return false;

    const r = ensureRig(app);
    if (!r) return false;

    const inst = models.instantiate(key);
    if (!inst) return false;

    const holder = new pc.Entity('am-live-holder');
    holder.addChild(inst.entity);
    app.root.addChild(holder);

    const mis: pc.MeshInstance[] = [];
    inst.entity.findComponents('render').forEach((c) => {
      const rc = c as pc.RenderComponent;
      rc.layers = [r.layer.id];
      for (const mi of rc.meshInstances ?? []) mis.push(mi);
    });
    if (!mis.length) { holder.destroy(); return false; }

    // ТОП-предмет: та же золотая/фиолетовая отделка, что в бою.
    applyVariant(inst.entity, variant);
    mis.push(...addPairBoot(holder, models, key, mis, r.layer.id, variant));

    const ctx = canvas.getContext('2d');
    if (!ctx) { holder.destroy(); return false; }
    canvas.width = SIZE;
    canvas.height = SIZE;

    const pixels = new Uint8Array(SIZE * SIZE * 4);
    const img = ctx.createImageData(SIZE, SIZE);
    const fovRad = (30 * Math.PI) / 180;
    let angle = 0.9; // стартовый ракурс — три четверти

    const onUpdate = (dt: number): void => {
      angle += dt * 0.6; // ~34°/с — медленное вращение

      // Пересчёт AABB каждый кадр (учитывает анимацию модели, дёшево для пары мешей).
      const aabb = new pc.BoundingBox();
      aabb.copy(mis[0]!.aabb);
      for (let i = 1; i < mis.length; i++) aabb.add(mis[i]!.aabb);
      const c = aabb.center;
      const he = aabb.halfExtents;
      const radius = Math.max(he.x, he.y, he.z, 0.15) * 1.3;
      const dist = radius / Math.tan(fovRad / 2) + radius;

      // Орбита камеры вокруг центра модели — визуально модель «крутится».
      r.cam.setPosition(
        c.x + Math.sin(angle) * dist,
        c.y + dist * 0.32,
        c.z + Math.cos(angle) * dist,
      );
      r.cam.lookAt(c.x, c.y, c.z);

      // Читаем предыдущий кадр рига из RT и рисуем в canvas (с переворотом по Y).
      device.setRenderTarget(r.rt);
      device.updateBegin();
      device.readPixels(0, 0, SIZE, SIZE, pixels);
      device.updateEnd();
      device.setRenderTarget(null);
      for (let y = 0; y < SIZE; y++) {
        const src = (SIZE - 1 - y) * SIZE * 4;
        img.data.set(pixels.subarray(src, src + SIZE * 4), y * SIZE * 4);
      }
      ctx.putImageData(img, 0, 0);
    };

    app.on('update', onUpdate);
    live = { onUpdate, holder };
    return true;
  } catch (e) {
    console.warn('[armory-thumbs] live preview failed for', key, e);
    stopLivePreview(app);
    return false;
  }
}
