// Олег 19.10 «плохо грузится игра»: в Telegram на Android HTTP-кэш WebView маленький (~20 МБ), лобби и мир его
// переполняют, и модели, текстуры и сам бандл качаются заново на каждом входе (на медленной сети — минута и больше).
// Этот service worker хранит файлы из assets/ в Cache Storage (не вытесняется так быстро):
// - сборочные файлы с хэшем в имени (main-XXXXXXXX.js и т.п.) — навсегда, старые версии того же файла удаляются;
// - остальное (модели, текстуры, иконки, звуки) — сразу из кэша; если проверяли давнее CHECK_MS, в фоне короткий HEAD:
//   тот же ETag — ничего не качаем, другой — качаем заново (новая версия покажется со следующего входа).
// Запросы к серверу игры (/lands-mp/), страница и запросы с Range идут мимо. Любая ошибка — обычная сеть.
// Аварийно выключить: заменить этот файл на `self.registration.unregister(); caches.delete('kw-assets-v1');`.
const CACHE = 'kw-assets-v1';
const CHECK_MS = 10 * 60 * 1000;
const HASHED = /\/assets\/([^/]+)-[A-Za-z0-9_-]{8}\.(?:js|css)$/;
const BASE = new URL(self.registration.scope).pathname;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.headers.has('range')) return;
  let u;
  try { u = new URL(r.url); } catch { return; }
  if (u.origin !== self.location.origin || !u.pathname.startsWith(BASE + 'assets/')) return;
  // Олег 19.10 «не все иконки стали загружаться»: в Telegram на Android значки веера, скачанные через worker, не рисовались.
  // Мелкие картинки интерфейса (assets/icons, assets/ui) идут мимо worker, как до 19.10: их держит обычный кэш браузера.
  if (u.pathname.startsWith(BASE + 'assets/icons/') || u.pathname.startsWith(BASE + 'assets/ui/')) return;
  e.respondWith(serve(e, r, u));
});

const tagOf = (h) => (h.get('etag') || '').replace(/^W\//, '');

async function serve(e, r, u) {
  let c;
  try {
    c = await caches.open(CACHE);
    const hit = await c.match(r.url, { ignoreVary: true });
    if (hit) {
      const hashed = HASHED.test(u.pathname);
      if (hashed || Date.now() - (Number(hit.headers.get('x-kw-at')) || 0) < CHECK_MS) return hit;
      // Олег 19.10 (сводка): HEAD перед выдачей держал вход — после 10+ мин простоя каждая картинка ждала свой HEAD
      // (на 4g до 20 с на весь мир). Теперь копия из кэша сразу, а сверка ETag идёт в фоне по одной: обновлённый файл — со следующего входа.
      const keep = hit.clone();   // hit уйдёт странице, для фона — своя копия
      bg = bg.then(() => revalidate(c, r.url, keep)).catch(() => {});
      e.waitUntil(bg);
      return hit;
    }
  } catch { /* кэш недоступен — обычная сеть */ }
  const res = await fetch(r);
  if (c && res.ok && res.status === 200 && res.type === 'basic') e.waitUntil(store(c, r.url, res.clone(), HASHED.test(u.pathname)));
  return res;
}

let bg = Promise.resolve();   // фоновые сверки — по одной, чтобы не отнимать канал у загрузки мира
async function revalidate(c, url, hit) {
  const tag = tagOf(hit.headers);
  if (tag) {
    const head = await fetch(url, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
    if (!head) return;   // нет сети — проверим в следующий раз
    if (head.ok && tagOf(head.headers) === tag) return store(c, url, hit, false);
  }
  const res = await fetch(url, { cache: 'no-cache', credentials: 'same-origin' }).catch(() => null);
  if (res && res.ok && res.status === 200 && res.type === 'basic') await store(c, url, res, false);
}

async function store(c, key, res, hashed) {
  try {
    const h = new Headers(res.headers);
    h.delete('content-encoding'); h.delete('content-length');
    h.set('x-kw-at', String(Date.now()));
    const body = await res.blob();
    await c.put(key, new Response(body, { status: 200, statusText: 'OK', headers: h }));
    if (hashed) {   // старые версии того же сборочного файла (main-AAAA.js при новом main-BBBB.js)
      const m = new URL(key).pathname.match(HASHED);
      if (!m) return;
      for (const k of await c.keys()) {
        const km = new URL(k.url).pathname.match(HASHED);
        if (km && km[1] === m[1] && k.url !== key) await c.delete(k);
      }
    }
  } catch { /* нет места — просто не кэшируем */ }
}
