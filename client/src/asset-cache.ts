// AC-IDB 07.12.2026 (Дрон: «Мы можем сделать что бы все постройки сохранял телефон? Что бы Каждый раз,
// заходя в игру заново, не загружать»). Модели (GLB) и картинки текстур лежат в хранилище телефона (IndexedDB):
// следующий вход берёт их оттуда и не качает заново.
// Зачем: сервис-воркер (public/kw-sw.js, Cache Storage) в Telegram на iPhone, iPad и Mac не заводится совсем —
// по журналу сервера за 10 дней (28.11–07.12) его не спросил ни один Apple; там остаётся только обычный кэш
// браузера, который телефон чистит, и каждый вход качает всё заново (iPhone: в среднем 8 МБ, до 28 МБ).
// Где действует: только там, где сервис-воркера нет (Apple). Android и Windows работают по-прежнему.
// Как: перехватываем две точки движка — pc.Asset.fetchArrayBuffer (GLB и сжатые текстуры) и
// pc.TextureHandler.load (jpg/png/webp). Попадание — отдаём файл из хранилища; промах — качаем сами (те же
// адреса) и в фон кладём; сохранённый файл не читается или не разбирается — считаем битым и качаем заново.
// Любая ошибка хранилища — обычная загрузка движка.
// Свежесть: не чаще раза в 30 минут на файл в фоне спрашиваем сервер (HEAD): файл заменён — перекачиваем
// и меняем (этот вход работает со старым, новый — со следующего входа), как делает сервис-воркер.
// Предел: файл до 32 МБ, всего до 300 МБ; не помещается — выкидываем давно не открывавшееся.
// Хранилище сбрасывается (после прошлого входа лежало >= 12 файлов, а пришло пустое, два входа подряд) —
// в него больше не пишем. Выключить на устройстве: localStorage «ac.off.v1» = 1 или адрес с ?ac=0; ?ac=1 — включить.
// Телеметрия: счётчики уходят в отчёте «load» (поле ac), их видно в mp-data/client-events.jsonl.
import * as pc from 'playcanvas';

type Cb = (err: unknown, res?: unknown) => void;
type Rec = { u: string; b: Blob; e: string; s: number; a: number };
type Acc = { a?: number; c?: number };
type File = { b: Blob; e: string };
type Mark = { n?: number; t?: number; v?: number };
export type AcStat = { on: number; idb: number; hit: number; miss: number; put: number; bad: number; kb: number; n: number; prev: number; vol: number; mb: number; q: number; us: number };

const DB_NAME = 'kw-ac';
const DB_VER = 1;
const FSTORE = 'files';   // u → { u, b (Blob), e (метка версии), s (байт), a (когда положили) }
const ASTORE = 'acc';     // u → { a (когда брали), c (когда сверяли) } — мелкая запись, файл ради неё не переписываем
const MSTORE = 'meta';    // 'stat' → { total } — сколько занято
const MAX_FILE = 32 * 1024 * 1024;
const MIN_FILE = 512;
const MAX_TOTAL = 300 * 1024 * 1024;
const KEEP_MS = 6 * 3600_000;
const CHECK_MS = 30 * 60_000;
const REVAL_DELAY = 8000;
const REVAL_GAP = 300;
const OPEN_MS = 3000; const OPEN_TICKS = 300;     // открыть хранилище
const READ_MS = 6000; const READ_TICKS = 400;     // прочитать запись
const WRITE_MS = 20000; const WRITE_TICKS = 400;  // записать
const FLUSH_MS = 250; const FLUSH_MAX = 12;       // скачанные файлы копим и пишем пачкой
const VOL_FILES = 12;
const MAX_FAILS = 5;
const IMG_RE = /\.(png|jpe?g|webp|gif|bmp|avif)(\?|#|$)/i;
const GLB_RE = /\.glb(\?|#|$)/i;
const LS_MARK = 'ac.mark.v1';
const LS_OFF = 'ac.off.v1';
const MP_PATH = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) || '';

const stat: AcStat = { on: 0, idb: -1, hit: 0, miss: 0, put: 0, bad: 0, kb: 0, n: 0, prev: -1, vol: 0, mb: 0, q: -1, us: -1 };
let db: IDBDatabase | null = null;
let canWrite = true;
let total = 0;
let cap = MAX_TOTAL;
let mark: Mark | null = null;
let readFails = 0;
let writeFails = 0;
let revalBusy = false;
let pumpT = 0;
let flushT = 0;
let markN = -1;
const inflight = new Map<string, Promise<File | null>>();
const netFlight = new Map<string, Promise<File | null>>();
const pending = new Map<string, File>();
const touched = new Set<string>();
const reval: string[] = [];
const start = performance.now();
const noop = (): void => { /* */ };
const lsGet = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string): void => { try { localStorage.setItem(k, v); } catch { /* */ } };
const slowErr = (): Error & { slow?: boolean } => Object.assign(new Error('idb slow'), { slow: true });
/** Сеть мимо своего перехвата fetch (ниже): иначе загрузка файла ждёт сама себя. Берётся при импорте — до перехвата. */
const netFetch: typeof fetch = window.fetch.bind(window);

/** Только свои статические файлы: тот же сервер, не API мира. */
function keyOf(u: string): string | null {
  if (!u || /^(blob:|data:|javascript:|#)/i.test(u)) return null;
  let a: string;
  try { a = new URL(u, document.baseURI).href; } catch { return null; }
  if (!a.startsWith(`${location.origin}/`) || a.includes('/lands-mp/')) return null;
  return a;
}
/** Метка версии файла на сервере (ETag, запас — дата): по ней видно, что файл заменили. W/ отбрасываем — GET и HEAD дают одну метку. */
const valOf = (h: Headers): string => (h.get('etag') || h.get('last-modified') || '').replace(/^W\//, '');
/** Что движок уже держит «в руках» у ассета (файл из хранилища подставляем туда же). */
const contentsOf = (a?: pc.Asset | null): unknown => (a?.file as unknown as { contents?: unknown } | null | undefined)?.contents;
const isQuota = (e: unknown): boolean => /Quota|Constraint/.test(String((e as { name?: string } | null)?.name || ''));
/** Целый ли GLB: заголовок «glTF», версия 2, длина в заголовке равна длине файла. */
function glbOk(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 20) return false;
  const v = new DataView(buf);
  return v.getUint32(0, true) === 0x46546c67 && v.getUint32(4, true) === 2 && v.getUint32(8, true) === buf.byteLength;
}
/**
 * «Логический» таймаут: срабатывает, когда прошло minMs И цикл событий сделал minTicks оборотов на свободном
 * потоке. Обычный таймер на загруженном потоке (игра разбирает модели) стреляет раньше, чем придёт ответ
 * хранилища, и честная запись кажется потерянной; здесь обороты не накапливаются, пока поток занят.
 */
function watch(minMs: number, minTicks: number): { promise: Promise<'slow'>; stop: () => void } {
  let n = 0, done = false;
  let tell: (v: 'slow') => void = noop;
  const promise = new Promise<'slow'>((r) => { tell = r; });
  const t0 = performance.now();
  try {
    const mc = new MessageChannel();
    mc.port1.onmessage = () => {
      if (done) return;
      if (++n < minTicks || performance.now() - t0 < minMs) mc.port2.postMessage(0);
      else { done = true; tell('slow'); }
    };
    mc.port2.postMessage(0);
    return { promise, stop: () => { done = true; try { mc.port1.close(); mc.port2.close(); } catch { /* */ } } };
  } catch {
    const id = window.setTimeout(() => { if (!done) { done = true; tell('slow'); } }, minMs);
    return { promise, stop: () => { done = true; clearTimeout(id); } };
  }
}

// ── включение ──
const q = new URLSearchParams(location.search);
const qAc = q.get('ac');
const qMax = Number(q.get('acmax'));
if (qMax >= 1024) cap = qMax;   // для проверок роботом: маленький предел
const hasSw = 'serviceWorker' in navigator;
const on = qAc === '1' || (qAc !== '0' && !hasSw && MP_PATH === '/lands-mp/' && lsGet(LS_OFF) !== '1');
stat.on = on ? 1 : 0;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let done = false;
    const w = watch(OPEN_MS, OPEN_TICKS);
    const finish = (err?: unknown, d?: IDBDatabase): void => {
      if (done) return;
      done = true;
      w.stop();
      if (err || !d) reject(err || new Error('idb open')); else resolve(d);
    };
    w.promise.then(() => finish(slowErr()));
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(DB_NAME, DB_VER); } catch (e) { finish(e); return; }
    req.onupgradeneeded = () => {
      const d = req.result;
      try {
        if (!d.objectStoreNames.contains(FSTORE)) d.createObjectStore(FSTORE, { keyPath: 'u' }).createIndex('a', 'a');
        if (!d.objectStoreNames.contains(ASTORE)) d.createObjectStore(ASTORE);
        if (!d.objectStoreNames.contains(MSTORE)) d.createObjectStore(MSTORE);
      } catch (e) { console.warn('[ac] schema', e); }
    };
    req.onsuccess = () => {
      const d = req.result;
      if (done) { try { d.close(); } catch { /* */ } return; }
      d.onversionchange = () => { try { d.close(); } catch { /* */ } };
      finish(undefined, d);
    };
    req.onerror = () => finish(req.error || new Error('idb open'));
  });
}

/** Одна транзакция целиком: body расставляет запросы и зовёт done(result); обещание снимается по завершению. */
function tx<T>(stores: string | string[], mode: IDBTransactionMode, minMs: number, minTicks: number, body: (t: IDBTransaction, done: (v: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!db) { reject(new Error('no db')); return; }
    let out: T | undefined;
    let done = false;
    const w = watch(minMs, minTicks);
    const finish = (err?: unknown): void => {
      if (done) return;
      done = true;
      w.stop();
      if (err) reject(err); else resolve(out as T);
    };
    w.promise.then(() => finish(slowErr()));
    let t: IDBTransaction;
    try { t = db.transaction(stores, mode); } catch (e) { finish(e); return; }
    t.oncomplete = () => finish();
    t.onerror = t.onabort = () => finish(t.error || new Error('idb tx'));
    try { body(t, (v) => { out = v; }); } catch (e) { finish(e); }
  });
}
const rd = <T>(stores: string | string[], body: (t: IDBTransaction, done: (v: T) => void) => void): Promise<T> => tx<T>(stores, 'readonly', READ_MS, READ_TICKS, body);
const wr = <T>(stores: string | string[], body: (t: IDBTransaction, done: (v: T) => void) => void): Promise<T> => tx<T>(stores, 'readwrite', WRITE_MS, WRITE_TICKS, body);

/** Запись файла и её «когда брали / сверяли» — одним чтением. */
function readRec(u: string): Promise<{ rec: Rec | null; acc: Acc | null }> {
  return rd<{ rec: Rec | null; acc: Acc | null }>([FSTORE, ASTORE], (t, done) => {
    const out: { rec: Rec | null; acc: Acc | null } = { rec: null, acc: null };
    let left = 2;
    const r1 = t.objectStore(FSTORE).get(u);
    r1.onsuccess = () => { out.rec = (r1.result as Rec | undefined) ?? null; if (--left === 0) done(out); };
    const r2 = t.objectStore(ASTORE).get(u);
    r2.onsuccess = () => { out.acc = (r2.result as Acc | undefined) ?? null; if (--left === 0) done(out); };
  });
}

/** Все правки хранилища — строго по очереди, чтобы счёт «сколько занято» не разъезжался. */
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.then(noop, noop);
  return p;
}

const count = (): Promise<number> => rd<number>(FSTORE, (t, done) => { const r = t.objectStore(FSTORE).count(); r.onsuccess = () => done(r.result); });
const metaGet = (): Promise<{ total?: number } | null> => rd<{ total?: number } | null>(MSTORE, (t, done) => { const r = t.objectStore(MSTORE).get('stat'); r.onsuccess = () => done((r.result as { total?: number } | undefined) ?? null); });
const metaSet = (v: number): Promise<void> => wr<void>(MSTORE, (t, done) => { t.objectStore(MSTORE).put({ total: v }, 'stat'); done(undefined); });
const accPut = (u: string, v: Acc): Promise<void> => wr<void>(ASTORE, (t, done) => { t.objectStore(ASTORE).put(v, u); done(undefined); });
const readAcc = (): Promise<Map<string, Acc>> => rd<Map<string, Acc>>(ASTORE, (t, done) => {
  const m = new Map<string, Acc>();
  const c = t.objectStore(ASTORE).openCursor();
  c.onsuccess = () => { const cur = c.result; if (!cur) { done(m); return; } m.set(String(cur.key), cur.value as Acc); cur.continue(); };
});

/** Освободить free байт: сначала давно не открывавшееся, если не хватило — любое старое. */
async function evictLocked(free: number): Promise<number> {
  let freed = 0;
  for (let pass = 0; pass < 2 && freed < free; pass++) {
    const acc = await readAcc().catch(() => new Map<string, Acc>());
    const now = Date.now();
    const need = free - freed;
    const got = await wr<number>(FSTORE, (t, done) => {
      let sum = 0;
      const c = t.objectStore(FSTORE).index('a').openCursor();
      c.onsuccess = () => {
        const cur = c.result;
        if (!cur) { done(sum); return; }
        const rec = cur.value as Rec;
        const at = Math.max(rec.a, acc.get(rec.u)?.a ?? 0);
        if (sum < need && (pass > 0 || now - at >= KEEP_MS)) { sum += rec.s; cur.delete(); }
        cur.continue();
      };
    });
    freed += got;
    total -= got;
    await metaSet(Math.max(0, total)).catch(noop);
  }
  return freed;
}

function delLocked(u: string): Promise<void> {
  let oldS = 0;
  return wr<void>([FSTORE, MSTORE], (t, done) => {
    const fs = t.objectStore(FSTORE), ms = t.objectStore(MSTORE);
    const g = fs.get(u);
    g.onsuccess = () => {
      oldS = (g.result as Rec | undefined)?.s ?? 0;
      fs.delete(u);
      ms.put({ total: total - oldS }, 'stat');
      done(undefined);
    };
  }).then(() => { total -= oldS; });
}

const drop = (url: string): Promise<void> => {
  const k = keyOf(url);
  if (!k) return Promise.resolve();
  pending.delete(k);
  return db ? serial(() => delLocked(k)).catch(noop) : Promise.resolve();
};

function writeMark(): void { lsSet(LS_MARK, JSON.stringify({ n: stat.put, t: Date.now(), v: mark?.v ?? 0 })); }

function estimate(): void {
  try {
    const s = (navigator as unknown as { storage?: { estimate?: () => Promise<{ usage?: number; quota?: number }> } }).storage;
    void s?.estimate?.().then((e) => { stat.q = Math.round((e.quota || 0) / 1048576); stat.us = Math.round((e.usage || 0) / 1048576); }, noop);
  } catch { /* */ }
}

/** Файл с сервера: обычный GET по тому же адресу; html вместо файла (заглушка сервера) не принимаем. */
function fetchFile(key: string): Promise<File | null> {
  let p = netFlight.get(key);
  if (!p) {
    p = (async (): Promise<File | null> => {
      try {
        const r = await netFetch(key);
        if (!r.ok || /text\/html/i.test(r.headers.get('content-type') || '')) return null;
        const b = await r.blob();
        return { b, e: valOf(r.headers) };
      } catch { return null; }
    })().finally(() => { netFlight.delete(key); });
    netFlight.set(key, p);
  }
  return p;
}

/** Скачанное копим и пишем пачкой: по одному через цикл событий на загруженном потоке выходит дольше минуты. */
function store(key: string, f: File): void {
  if (!db || !canWrite || f.b.size > MAX_FILE || f.b.size < MIN_FILE) return;
  pending.set(key, f);
  if (pending.size >= FLUSH_MAX) { clearTimeout(flushT); flushT = 0; void flush(); }
  else if (!flushT) flushT = window.setTimeout(() => { flushT = 0; void flush(); }, FLUSH_MS);
}
async function flush(): Promise<void> {
  if (!pending.size || !db) return;
  const items = [...pending];
  pending.clear();
  await serial(async () => {
    if (!db || !canWrite) return;
    let need = 0;
    for (const [, f] of items) need += f.b.size;
    let oldSum = 0;
    const put = (): Promise<void> => wr<void>([FSTORE, MSTORE], (t, done) => {
      const fs = t.objectStore(FSTORE), ms = t.objectStore(MSTORE);
      const now = Date.now();
      let left = items.length;
      items.forEach(([u]) => {
        const g = fs.get(u);
        g.onsuccess = () => {
          oldSum += (g.result as Rec | undefined)?.s ?? 0;
          if (--left > 0) return;
          for (const [u2, f2] of items) fs.put({ u: u2, b: f2.b, e: f2.e, s: f2.b.size, a: now } satisfies Rec);
          ms.put({ total: total - oldSum + need }, 'stat');
          done(undefined);
        };
      });
    });
    const ok = async (): Promise<void> => { await put(); total = total - oldSum + need; stat.put += items.length; writeFails = 0; writeMark(); };
    try {
      if (total + need > cap) await evictLocked(total + need - Math.floor(cap * 0.9));
      await ok();
    } catch (e) {
      // места не хватило — освобождаем четверть и пробуем ещё раз
      if (!isQuota(e)) { if (++writeFails >= MAX_FAILS) canWrite = false; return; }
      oldSum = 0;
      try { await evictLocked(Math.floor(cap / 4)); await ok(); } catch { if (++writeFails >= MAX_FAILS) canWrite = false; }
    }
  });
}

/** Взять файл: из хранилища, а промах — качаем и в фон кладём (загрузку игра не ждёт). */
function load(url: string): Promise<File | null> {
  const key = keyOf(url);
  if (!key) return Promise.resolve(null);
  let p = inflight.get(key);
  if (!p) {
    p = (async (): Promise<File | null> => {
      await ready;
      if (!db) return null;
      const pd = pending.get(key);
      if (pd) return pd;   // скачан мгновение назад и ждёт записи
      try {
        const { rec, acc } = await readRec(key);
        readFails = 0;
        if (rec) {
          if (rec.s !== rec.b.size) { stat.bad++; void drop(key); } else {
            stat.hit++;
            stat.kb += rec.s;
            if (!touched.has(key)) { touched.add(key); void accPut(key, { a: Date.now(), c: acc?.c }).catch(noop); }
            if (Date.now() - (acc?.c ?? rec.a) > CHECK_MS) queueReval(key);
            return { b: rec.b, e: rec.e };
          }
        }
      } catch (e) {
        console.warn('[ac] read fail', String((e as Error)?.name || ''), String((e as Error)?.message || e).slice(0, 80));
        // хранилище не отвечает раз за разом — до конца входа работаем без него
        if (++readFails >= 3) { try { db?.close(); } catch { /* */ } db = null; stat.idb = 0; }
        return null;
      }
      stat.miss++;
      const f = await fetchFile(key);
      if (f) store(key, f);
      return f;
    })().finally(() => { inflight.delete(key); });
    inflight.set(key, p);
  }
  return p;
}

// ── свежесть: в фоне, по одному, не раньше 8 с после входа ──
function queueReval(key: string): void {
  if (reval.includes(key) || reval.length >= 500) return;
  reval.push(key);
  if (!revalBusy && !pumpT) pumpT = window.setTimeout(() => { pumpT = 0; void pump(); }, Math.max(0, start + REVAL_DELAY - performance.now()));
}
async function pump(): Promise<void> {
  if (revalBusy) return;
  revalBusy = true;
  try {
    while (reval.length && db) {
      const key = reval.shift()!;
      await new Promise((r) => setTimeout(r, REVAL_GAP));
      try {
        const r = await netFetch(key, { method: 'HEAD', cache: 'no-store' });
        if (!r.ok) continue;
        const cur = await readRec(key);
        if (!cur.rec) continue;
        const e = valOf(r.headers);
        if (e && cur.rec.e && e !== cur.rec.e) {
          const f = await fetchFile(key);
          if (f) store(key, f);
        } else {
          await accPut(key, { a: cur.acc?.a ?? Date.now(), c: Date.now() }).catch(noop);
        }
      } catch { /* нет сети — проверим в следующий вход */ }
    }
  } finally { revalBusy = false; }
}

// ── старт: открыть хранилище, пересчитать, понять, сбрасывается ли оно ──
const ready = (async (): Promise<void> => {
  if (!on || typeof indexedDB === 'undefined') return;
  try { const m = lsGet(LS_MARK); mark = m ? (JSON.parse(m) as Mark) : null; } catch { mark = null; }
  const prev = typeof mark?.n === 'number' ? mark.n : -1;
  stat.prev = prev;
  try { db = await openDb(); stat.idb = 1; } catch { stat.idb = 0; return; }
  try {
    const [n, meta] = await Promise.all([count(), metaGet()]);
    stat.n = n;
    total = meta?.total ?? 0;
    stat.mb = Math.round(total / 1048576);
    let v = mark?.v ?? 0;
    if (n === 0 && prev >= VOL_FILES) { v++; if (v >= 2) { stat.vol = 1; canWrite = false; } } else if (n > 0 && v) v = 0;
    mark = { n: 0, t: Date.now(), v };
    writeMark();
    markN = 0;
  } catch { /* читается плохо — пишем без пересчёта */ }
  estimate();
  try { void (navigator as unknown as { storage?: { persist?: () => Promise<boolean> } }).storage?.persist?.().catch(noop); } catch { /* */ }
})();

// ── пометка «сколько положили» — на выходе и по пути, чтобы следующий вход узнал о сбросе ──
if (on) {
  const leave = (): void => { writeMark(); void flush(); };
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
  window.setInterval(() => { if (stat.put !== markN) { markN = stat.put; writeMark(); } }, 20000);
}

// ── перехват движка ──
try {
  const A = pc.Asset as unknown as { fetchArrayBuffer: (u: string, cb: Cb, asset?: pc.Asset, r?: number) => void; __acidb?: boolean };
  if (A && !A.__acidb && typeof A.fetchArrayBuffer === 'function') {
    const orig = A.fetchArrayBuffer;
    A.fetchArrayBuffer = (u: string, cb: Cb, asset?: pc.Asset, r?: number): void => {
      if (!stat.on || contentsOf(asset) || !keyOf(u)) { orig(u, cb, asset, r); return; }
      void load(u).then((f) => {
        if (!f) { orig(u, cb, asset, r); return; }   // выключено, нет сети или сбой — обычный путь движка
        void f.b.arrayBuffer().then((buf) => {
          if (GLB_RE.test(u) && !glbOk(buf)) { stat.bad++; void drop(u); orig(u, cb, asset, r); return; }
          let live = true;
          const wrap: Cb = (err, res) => {
            // не разобрался — считаем файл битым, один раз качаем заново обычным путём
            if (err && live) { live = false; stat.bad++; void drop(u); orig(u, cb, asset, r); return; }
            cb(err, res);
          };
          wrap(null, buf);
        }, () => orig(u, cb, asset, r));
      });
    };
    A.__acidb = true;
  }
} catch (e) { console.warn('[ac] hook failed', e); }
try {
  const TH = (pc as unknown as { TextureHandler?: { prototype: { load: (u: unknown, cb: Cb, asset?: pc.Asset) => void; __acidb?: boolean } } }).TextureHandler?.prototype;
  if (TH && !TH.__acidb && typeof TH.load === 'function') {
    const orig = TH.load;
    TH.load = function (this: unknown, u: unknown, cb: Cb, asset?: pc.Asset): void {
      const s = typeof u === 'string' ? u : (u as { load?: string } | null)?.load;
      if (!stat.on || !asset || !asset.file || !s || !IMG_RE.test(s) || contentsOf(asset) || !keyOf(s)) { orig.call(this, u, cb, asset); return; }
      void load(s).then((f) => {
        if (!f) { orig.call(this, u, cb, asset); return; }
        const file = asset.file as unknown as { contents?: unknown };
        file.contents = f.b;
        let live = true;
        const wrap = (err: unknown, res?: unknown): void => {
          if (err && live) { live = false; stat.bad++; void drop(s); file.contents = undefined; orig.call(this, u, cb, asset); return; }
          cb(err, res);
        };
        orig.call(this, u, wrap as Cb, asset);
      });
    };
    TH.__acidb = true;
  }
} catch (e) { console.warn('[ac] hook failed', e); }

// ── прямой fetch моделей и картинок (прогрев забора и шахты до сборки планеты): из хранилища, без сети ──
try {
  const F = window.fetch as unknown as { __acidb?: boolean; (i: unknown, init?: RequestInit): Promise<Response> };
  const DIRECT_RE = /\.(glb|png|jpe?g|webp)(\?|#|$)/i;
  if (typeof F === 'function' && !F.__acidb) {
    const origF: (i: unknown, init?: RequestInit) => Promise<Response> = F;
    const wrapF = (input: unknown, init?: RequestInit): Promise<Response> => {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
      // только простой GET своих файлов: с заголовками, телом, запретом кэша или API — не трогаем
      if (!stat.on || !raw || (init?.method && init.method !== 'GET') || init?.body || init?.headers) return origF(input, init);
      const key = keyOf(raw);
      if (!key || !DIRECT_RE.test(key)) return origF(input, init);
      return load(key).then((f) => {
        if (f) return new Response(f.b, { status: 200, statusText: 'OK', headers: { 'content-type': f.b.type || 'application/octet-stream' } });
        return origF(input, init).then((r) => {
          if (r.ok) void r.clone().blob().then((b) => store(key, { b, e: valOf(r.headers) }), noop);
          return r;
        });
      }, () => origF(input, init));
    };
    wrapF.__acidb = true;
    window.fetch = wrapF as unknown as typeof fetch;
  }
} catch (e) { console.warn('[ac] hook failed', e); }

/** Счётчики для отчёта «load» (mp-data/client-events.jsonl, поле ac). */
export function acStat(): AcStat {
  stat.mb = Math.round(total / 1048576);
  return { ...stat };
}

/** Состояние хранилища руками (робот, проверки на живой игре). */
(window as unknown as { __ac?: unknown }).__ac = {
  stat: (): AcStat => acStat(),
  total: (): number => total,
  drop: (u: string): Promise<void> => drop(u),
  /** Что лежит (адрес без сервера, байт), крупное вперёд. */
  keys: async (): Promise<{ u: string; s: number }[]> => {
    const m = await rd<Map<string, number>>(FSTORE, (t, done) => {
      const out = new Map<string, number>();
      const c = t.objectStore(FSTORE).openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) { done(out); return; } const r = cur.value as Rec; out.set(r.u, r.s); cur.continue(); };
    });
    return [...m].map(([u, s]) => ({ u: u.replace(location.origin, ''), s })).sort((x, y) => y.s - x.s);
  },
  /** Портим первый байт сохранённого файла (размер тот же) — следующая загрузка должна увидеть и перекачать. */
  corrupt: async (u: string): Promise<boolean> => {
    const k = keyOf(u);
    if (!k || !db) return false;
    const { rec } = await readRec(k).catch(() => ({ rec: null, acc: null }));
    if (!rec) return false;
    const buf = await rec.b.arrayBuffer();
    new Uint8Array(buf)[0] = 0;
    const bad = new Blob([buf], { type: rec.b.type });
    return serial(() => wr<void>(FSTORE, (t, done) => { t.objectStore(FSTORE).put({ ...rec, b: bad }); done(undefined); })).then(() => true, () => false);
  },
  /** Стереть хранилище целиком (проверка «сбрасываемое хранилище»): этот вход дальше работает без него. */
  wipe: async (): Promise<boolean> => {
    const d = db;
    db = null;
    pending.clear();
    try { d?.close(); } catch { /* */ }
    return new Promise((res) => {
      const r = indexedDB.deleteDatabase(DB_NAME);
      r.onsuccess = () => res(true);
      r.onerror = r.onblocked = () => res(false);
    });
  },
};
