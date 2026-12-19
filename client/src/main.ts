import { cgStat } from './crash-guard';   // BLK-SAFE 08.12: сторож падений на iPhone — первым, до asset-cache
import './ui/zoom-rect';   // UIZ-OLD 08.12 (Дрон ← Sherkhan_FG): старый движок (Chrome < 128) — координаты окон с zoom в px экрана
import './ui/orient-layout';   // PORT-LAY 02.12 (Дрон): две раскладки кнопок — для вертикали и горизонтали
import './ng-compat';   // CE-NOGOLD2: чтение старых ключей gold/purse
import './assets/meshopt-glb';   // glbz 14.10: декодер сжатых GLB (EXT_meshopt_compression) + метка кэша ?mz=1
import { acStat } from './asset-cache';   // AC-IDB 07.12 (Дрон): модели и текстуры — в хранилище телефона, вход без повторной загрузки (iPhone, iPad, Mac)
import './ui/tg-x';   // Олег 02.11 (выложено 20.11): крестики и «свернуть» из-под кнопок Telegram «⌄ ⋮» — в середину верха окна
import { initApplePolish } from './ui/apple-polish';   // APL-UI 27.11 (Дрон): стекло, safe area, пружина окон, вибрация на iPhone/iPad
initApplePolish();
import * as pc from 'playcanvas';
import { attachLoadBar } from './load-bar';
import { mountWinDrag } from './win-drag';   // Дрон 11.11: все окна можно двигать за заголовок
mountWinDrag();
import { Game } from './game';
import { showClosed } from './welcome';
import { isKingdomAllowed, loadAccess, openKingdoms, WATCH } from './kingdoms';
import { applyFullscreenPref, setFullscreen, isFullscreen, enterFullscreen } from './systems/fullscreen';
import { t , applyDom } from './i18n';

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  requestFullscreen?: () => void;
}

async function bootstrap(): Promise<void> {
  const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
  if (tg) {
    try {
      tg.ready();
      tg.expand();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('#0a1228');
      tg.setBackgroundColor?.('#0a1228');
      tg.enableClosingConfirmation?.();
      // Полноэкранный режим: на iPad — по умолчанию (сохраняем как предпочтение),
      // на остальных устройствах — по сохранённому выбору игрока (тумблер в настройках ⚙️).
      const _isIPad = /iPad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
      // Дрон 11.10: на всех телефонах (iPhone и Android, прод и стейдж) приложение открывается на весь экран —
      // один раз включаем за игрока (ключ surv:fs-phone-v1), дальше действует его выбор в настройках ⚙️.
      const _plat = String((tg as unknown as { platform?: string }).platform || '');
      const _isPhone = _plat === 'ios' || _plat === 'android' || /iPhone|iPod|Android/i.test(navigator.userAgent);
      const _iPhoneFs = _isPhone && (() => { try { return localStorage.getItem('surv:fs-phone-v1') === null; } catch { return false; } })();
      if (_iPhoneFs) { try { localStorage.setItem('surv:fs-phone-v1', '1'); } catch (e) { /* */ } }
      // Владелец 14.10: полный экран только по желанию игрока (кнопка ⛶ в мире и пункт в ⚙️), сами не разворачиваем.
      // Тем, кому его раньше включили автоматически (телефоны с 11.10, iPad), один раз сбрасываем на «в окне».
      void _iPhoneFs; void _isIPad;
      try { if (localStorage.getItem('surv:fs-opt-v2') === null) { localStorage.setItem('surv:fs-opt-v2', '1'); setFullscreen(false); } else { applyFullscreenPref(); } } catch (e) { /* */ }
      // Дрон 01.11: ему мир всегда сам открывается на весь экран (остальным — по их выбору, правило владельца 14.10).
      try { if (String((tg as unknown as { initDataUnsafe?: { user?: { id?: number } } }).initDataUnsafe?.user?.id || '') === '446223925') setFullscreen(true); } catch (e) { /* */ }
      // Дрон 25.11 (AUTO-FS): кнопку ⛶ убрали — на телефонах и планшетах мир всегда сам разворачивается на весь экран
      // (прячет шапку Telegram «Закрыть» и системные панели). Вышел из полного экрана (жест «назад») — вернём на ближайшем касании.
      if (_isPhone || _isIPad) {
        setFullscreen(true);
        let _fsT = 0;
        window.addEventListener('pointerdown', () => { const n = Date.now(); if (n - _fsT < 4000 || isFullscreen()) return; _fsT = n; enterFullscreen(); }, true);
      }
    } catch (err) {
      console.warn('[telegram] init partial:', err);
    }
  }

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('Canvas #game-canvas not found');

  // Олег 19.10 «плохо грузится»: модели и бандл — в Cache Storage через service worker (public/kw-sw.js),
  // иначе на Android маленький кэш WebView теряет их и каждый вход качает всё заново.
  try {
    const _base = ((import.meta as any).env?.BASE_URL) || '/';
    if (((import.meta as any).env?.VITE_MP_PATH) === '/lands-mp/' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register(`${_base}kw-sw.js`, { scope: _base, updateViaCache: 'none' }).catch(() => { /* iOS WebView и др. — без него */ });
    }
  } catch (e) { /* */ }

  // Ограничение доступа (стейдж): только разрешённые Telegram-id.
  const _allow = String(((import.meta as any).env?.VITE_ALLOWED_IDS) || '').split(',').map((x: string) => x.trim()).filter(Boolean);
  const _uid = String((tg as unknown as { initDataUnsafe?: { user?: { id?: number } } })?.initDataUnsafe?.user?.id || '');
  // Олег 14.10 (ЗБТ): ошибки у игроков и время загрузки мира уходят на сервер — их видят сторож и часовая аналитика.
  try {
    const _mp = ((import.meta as any).env?.VITE_MP_PATH) || '';
    if (_mp === '/lands-mp/') {
      const _t0 = performance.now(); let _sent = 0;
      const W = window as any;
      const _rep = (kind: string, msg: string, src = '', ms?: number, x?: Record<string, unknown>): void => {
        if (_sent++ > 30) return;
        try { void fetch(`${location.origin}${_mp}kingdoms/err`, { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ id: _uid, kind, msg: String(msg).slice(0, 300), src: String(src).slice(0, 120), ms, ua: navigator.userAgent.slice(0, 120), x }) }).catch(() => {}); } catch (e) { /* */ }
      };
      // Олег 14.10: последние шаги игрока (тапы, сворачивание, вход в мир) уходят вместе с ошибкой
      const _trail: string[] = [];
      const _step = (s: string): void => { _trail.push(`${Math.round((performance.now() - _t0) / 1000)}s ${s}`); if (_trail.length > 15) _trail.shift(); };
      document.addEventListener('pointerdown', (e) => {
        try {
          const el = e.target as HTMLElement, idEl = el.closest('[id]') as HTMLElement | null;
          const cls = typeof el.className === 'string' ? el.className.split(' ')[0] : '';
          const txt = el.children.length ? '' : (el.textContent || '').trim().slice(0, 20);
          _step(`tap ${idEl ? '#' + idEl.id : ''}${cls ? '.' + cls : ''}${txt ? ' «' + txt + '»' : ''}`);
        } catch (er) { /* */ }
      }, true);
      let _visAt = 0, _xerr = 0;   // Сводка 02.11: время последнего сворачивания/возврата — для «Script error.» без файла
      document.addEventListener('visibilitychange', () => { _visAt = performance.now(); _step(document.hidden ? 'свернул' : 'вернулся'); });
      const _ctx = (stack?: string): Record<string, unknown> => ({ stack: stack ? String(stack).slice(0, 900) : undefined, steps: _trail.slice(), world: W.__kwOpenAt ? (W.__kwReadyAt ? 'в мире' : 'грузит мир') : 'лобби', up: Math.round((performance.now() - _t0) / 1000) });
      // Claude 20.10 (Алексей: «устройство не поддерживается» на ПК): потеря WebGL — в журнал с видеокартой, размером холста и тем, где лорд
      try {   // модель видеокарты — заранее, на отдельном крошечном холсте (после сбоя её уже не прочитать)
        const c = document.createElement('canvas'), g = c.getContext('webgl') as WebGLRenderingContext | null, d = g?.getExtension('WEBGL_debug_renderer_info');
        W.__gpu = d && g ? String(g.getParameter(d.UNMASKED_RENDERER_WEBGL)).slice(0, 120) : '';
        g?.getExtension('WEBGL_lose_context')?.loseContext();
      } catch { /* */ }
      // PERF2 27.11 (Дрон: «нормальная оптимизация»): счётчик сборок шейдеров — сборка посреди игры даёт рывок; уходит в замер плавности
      try {
        W.__lkN = 0;
        for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
          const o = C?.prototype?.linkProgram; if (!o) continue;
          C.prototype.linkProgram = function (this: WebGLRenderingContext, pr: WebGLProgram): void { W.__lkN = (W.__lkN || 0) + 1; o.call(this, pr); };
        }
      } catch { /* */ }
      W.__glLostRep = (why: string): void => {
        try {
          const cv = document.querySelector('canvas') as HTMLCanvasElement | null;
          const gl = (cv?.getContext('webgl2') || cv?.getContext('webgl')) as WebGLRenderingContext | null;
          const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
          const gpu = (dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '') || W.__gpu || '';
          let q = ''; try { q = localStorage.getItem('kw_quality') || ''; } catch { /* */ }
          _rep('glLost', why, '', undefined, { ..._ctx(), gpu, cv: cv ? [cv.width, cv.height] : null, win: [innerWidth, innerHeight, devicePixelRatio], q, cit: !!(W.__cit && W.__cit()), mem: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize });
        } catch { /* */ }
      };
      // Claude 21.10 (Алексей: на ПК после «Играть» тёмный экран и Telegram зависает целиком): пока грузится мир, у админов
      // раз в 3 с в журнал уходит «пульс» — этап, секунды, загружено файлов, полоса загрузки. После зависания по последнему
      // пульсу видно, где встало. Свой счётчик (не больше 14), чтобы не съедать лимит отчётов об ошибках.
      let _marks = 0;   // Claude 21.10: разовые отметки шагов загрузки мира (каждая уходит сразу — после зависания видно последний шаг)
      const _mk: [string, number][] = [];   // Сводка 23.10 (долгий вход): отметки этапов у всех, уходят одним полем в отчёт о входе
      W.__mark = (st: string): void => {
        try {
          if (_mk.length < 12) _mk.push([st.slice(0, 24), performance.now()]);
          if (_marks++ > 25 || !['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'].includes(_uid)) return;
          void fetch(`${location.origin}${_mp}kingdoms/err`, { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ id: _uid, kind: 'mark', msg: st, src: '', ua: navigator.userAgent.slice(0, 120), x: { t: Math.round(performance.now()) } }) }).catch(() => undefined);
        } catch { /* */ }
      };
      let _pm = 0;   // SMOOTH 27.11: замер плавности раз в минуту, свой счётчик (не больше 12 за вход у админов)
      W.__perfMark = (st: string): void => {
        try {
          // PERF2 27.11: замер у ВСЕХ игроков (первые 4 минуты), чтобы оптимизировать по настоящим телефонам, а не вслепую; видеокарта — в первом
          if (!_uid || _pm++ >= (['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'].includes(_uid) ? 12 : 4)) return;
          void fetch(`${location.origin}${_mp}kingdoms/err`, { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ id: _uid, kind: 'mark', msg: st, src: '', ua: navigator.userAgent.slice(0, 120), x: { t: Math.round(performance.now()), win: [innerWidth, innerHeight, devicePixelRatio], gpu: _pm === 1 ? W.__gpu : undefined } }) }).catch(() => undefined);
        } catch { /* */ }
      };
      W.__beat = (stage: string): void => {
        try {
          if (!['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'].includes(_uid)) return;
          let n = 0; const t0 = performance.now();
          const send = (st: string): void => {
            try {
              const lb = (document.querySelector('#kg-load') as HTMLElement | null)?.innerText?.replace(/\s+/g, ' ').slice(0, 60) || '';
              void fetch(`${location.origin}${_mp}kingdoms/err`, { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ id: _uid, kind: 'beat', msg: st, src: '', ua: navigator.userAgent.slice(0, 120), x: { t: Math.round(performance.now() - t0), res: performance.getEntriesByType('resource').length, lb, ready: !!W.__kwReadyAt, gpu: W.__gpu || '', win: [innerWidth, innerHeight, devicePixelRatio], steps: _trail.slice(-5) } }) }).catch(() => undefined);
            } catch { /* */ }
          };
          send(stage);
          const iv = window.setInterval(() => { n++; if (W.__kwReadyAt || n >= 13) { window.clearInterval(iv); send(W.__kwReadyAt ? 'мир готов' : stage + ': всё ещё грузится'); return; } send(stage + ' +' + n * 3 + ' с'); }, 3000);
        } catch { /* */ }
      };
      // Сводка 02.11: «Script error.» без файла и строки — чужой скрипт (Telegram Android вызывает свой JS в окне при сворачивании/возврате);
      // браузер прячет его стек, наш бандл со своего домена так не выглядит. Отдельным видом, не больше 3 за заход, со временем от сворачивания.
      window.addEventListener('error', (e) => { if (!e.filename && !e.lineno && /^Script error\.?$/.test(e.message || '')) { if (_xerr++ < 3) _rep('xerr', e.message, '', undefined, { ..._ctx(), vis: _visAt ? Math.round((performance.now() - _visAt) / 1000) : null, hid: document.hidden }); return; }
        _rep('err', e.message || 'error', `${(e.filename || '').split('/').pop()}:${e.lineno || 0}:${e.colno || 0}`, undefined, _ctx(e.error && e.error.stack)); });
      // Сводка 09.11 (No resource handler for asset type 'texture' [gltf-texture-N]): так отвечает только уже уничтоженный загрузчик
      // PlayCanvas — мир/лобби закрыли (app.destroy), пока GLB догружал текстуры. Приложения уже нет, вреда нет: не шумим в журнал.
      window.addEventListener('unhandledrejection', (e) => /^No resource handler for asset type/.test(String((e.reason && (e.reason.message || e.reason)) || '')) ? e.preventDefault() : _rep('rej', String((e.reason && (e.reason.message || e.reason)) || 'rejection'), '', undefined, _ctx(e.reason && e.reason.stack)));
      // Сводка 20.10 (t.impl в draw): в сцене остался экземпляр уже уничтоженного меша (буфер индексов снят) —
      // draw падал каждый кадр и обрывал отрисовку слоя. Такой вызов пропускаем, на сервер — одна запись с шагами.
      try {
        const _D = (pc as any).WebglGraphicsDevice?.prototype;
        const _draw = _D?.draw;
        if (_draw) {
          let _told = false;
          _D.draw = function (this: any, p: any, ib: any, n?: number, dc?: any, first = true, last = true): void {
            if (p && p.indexed && !(ib && ib.impl)) {
              if (!_told) {
                _told = true;
                // Сводка 30.10: чей меш уничтожен — до 3 узлов «родитель/узел» (корень бага, защита выше лишь пропускает кадр)
                const who: string[] = [];
                try {
                  // Сводка 12.11: Mesh.destroy() обнуляет indexBuffer (length = 0) и vertexBuffer — старая проверка indexBuffer[0] не видела
                  // такой меш, «who» всегда был пуст. Ищем по слоям сцены (там и меши без сущностей), признак — нет буфера вершин или индексов.
                  const bad = (mi: any): boolean => { const m = mi?.mesh; return !!m && (!m.vertexBuffer || (!!m.primitive?.[0]?.indexed && !(m.indexBuffer?.[0] && m.indexBuffer[0].impl))); };
                  const seen = new Set<any>();
                  for (const L of (W.__kw?.app?.scene?.layers?.layerList || [])) {
                    for (const mi of (L?.meshInstances || [])) {
                      if (who.length >= 3) break;
                      if (seen.has(mi) || !bad(mi)) continue;
                      seen.add(mi);
                      const n = mi.node;
                      who.push(`${L.name || ''}: ${n?.parent?.name || ''}/${n?.name || ''}${n && n.enabled === false ? ' off' : ''}${mi.visible === false ? ' hid' : ''}`.slice(0, 80));
                    }
                  }
                } catch (er) { /* */ }
                _rep('err', 'draw skipped: destroyed mesh', '', undefined, { ..._ctx(new Error('draw skipped').stack), who });
              }
              if (last) { try { this.clearVertexBuffer(); } catch (er) { /* */ } }
              return;
            }
            return _draw.call(this, p, ib, n, dc, first, last);
          };
        }
      } catch (e) { /* */ }
      W.__lobbyAt = 0;
      // мир загрузился: ms — только сам мир (от входа в мир до снятия экрана загрузки), остальное — в x
      let _open = 0, _failSent = false;
      const _net = (): string => { const c = (navigator as any).connection; return c ? `${c.effectiveType || ''} ${c.downlink || ''}Mb` : ''; };
      const _slow = (from: number): string[] => { try { return (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.startTime >= from - 50).sort((p, q) => q.duration - p.duration).slice(0, 5).map((r) => `${r.name.split('?')[0].split('/').pop()} ${Math.round(r.duration / 100) / 10}s ${Math.round((r.transferSize || 0) / 1024)}KB`); } catch (er) { return []; } };
      // Claude 22.10 (Олег: у Егора, Tecno KJ6, конь и лорд «вытянуты в столб до неба», и после перезахода тоже): сверка костей
      // скелетных моделей — матрицы на процессоре и то, что реально лежит в текстуре костей на видеокарте. Числа на процессоре
      // битые — ошибка в игре; на процессоре целые, а на видеокарте другие — сбой драйвера телефона. Через 15 с после входа
      // и через 4 с после возврата из фона (не больше 3 раз за заход), одна запись kind 'skin' в журнал.
      let _skinRuns = 0;
      const _skinDiag = (why: string): void => {
        try {
          if (_skinRuns >= 3) return;
          const app = W.__kw?.app, gd = app?.graphicsDevice, gl = gd?.gl as WebGL2RenderingContext | undefined;
          if (!app || !gl || (gl.isContextLost && gl.isContextLost())) return;
          _skinRuns++;
          const cbf = !!gl.getExtension('EXT_color_buffer_float');
          const hf = gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.HIGH_FLOAT), hi = gl.getShaderPrecisionFormat(gl.VERTEX_SHADER, gl.HIGH_INT);
          const rows: string[] = [], seen = new Set<unknown>();
          let n = 0, cpuBad = 0, gpuBad = 0, fb: WebGLFramebuffer | null = null;
          app.root.forEach((e: any) => {
            const mis = e?.render?.meshInstances || e?.model?.meshInstances;
            if (!mis) return;
            for (const mi of mis) {
              const si = mi?.skinInstance;
              if (!si || seen.has(si) || !si.matrixPalette || !si.boneTexture || !si.bones) continue;
              seen.add(si); n++;
              const mp = si.matrixPalette as Float32Array, cnt = Math.min(si.bones.length * 12, mp.length);
              let cmax = 0, cnan = 0, gdif = -1;
              for (let i = 0; i < cnt; i++) { const v = mp[i]; if (!Number.isFinite(v)) cnan++; else if (Math.abs(v) > cmax) cmax = Math.abs(v); }
              const glt = si.boneTexture.impl?._glTexture;
              if (cbf && glt) {
                const w = si.boneTexture.width, h = si.boneTexture.height, buf = new Float32Array(w * h * 4);
                fb = fb || gl.createFramebuffer();
                gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glt, 0);
                if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
                  gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, buf); gdif = 0;
                  for (let i = 0; i < cnt; i++) { const d = Math.abs(buf[i] - mp[i]); const dd = Number.isFinite(d) ? d : 1e9; if (dd > 1e-3 * (1 + Math.abs(mp[i])) && dd > gdif) gdif = dd; }
                }
              }
              const bad = cnan > 0 || cmax > 1e4, gbad = gdif > 0;
              if (bad) cpuBad++;
              if (gbad) gpuBad++;
              if (rows.length < 14 && (bad || gbad || rows.length < 8)) {
                const nm = String((e.parent?.name ? e.parent.name + '/' : '') + (e.name || '?')).slice(0, 40);
                rows.push(`${nm} ${si.bones.length}b ${si.boneTexture.width}x${si.boneTexture.height} cpu${Math.round(cmax)}${cnan ? ' nan' + cnan : ''} gpu${gdif < 0 ? '?' : Math.round(gdif * 1000) / 1000}`);
              }
            }
          });
          if (fb) { gl.bindFramebuffer(gl.FRAMEBUFFER, gd.activeFramebuffer ?? null); gl.deleteFramebuffer(fb); }
          let q = ''; try { q = localStorage.getItem('kw_quality') || ''; } catch { /* */ }
          _rep('skin', `${why}: ${n} skins, cpu bad ${cpuBad}, gpu diff ${gpuBad}`, '', undefined, { gpu: W.__gpu || '', cbf, hf: hf ? [hf.rangeMax, hf.precision] : null, hi: hi ? hi.rangeMax : null, q, rows, steps: _trail.slice(-5) });
        } catch (er) { try { _rep('skin', why + ': diag failed ' + String((er as Error)?.message || er).slice(0, 120)); } catch { /* */ } }
      };
      W.__skinDiag = _skinDiag;
      document.addEventListener('visibilitychange', () => { if (!document.hidden && W.__kwReadyAt) window.setTimeout(() => _skinDiag('back'), 4000); });
      const _iv = window.setInterval(() => {
        if (W.__kwOpenAt && W.__kwOpenAt !== _open) { _open = W.__kwOpenAt; _step('вход в мир'); }
        if (W.__kwFail && !_failSent) { _failSent = true; _rep('err', 'world init failed', '', undefined, _ctx(W.__kwFail)); }
        if (_open && W.__kwReadyAt && W.__kwReadyAt > _open && (W as any).__kw?.hero) {
          clearInterval(_iv); _step('мир готов');
          _rep('load', 'world ready', '', Math.round(W.__kwReadyAt - _open), { pre: Math.round(_t0), total: Math.round(W.__kwReadyAt - _t0), lobby: Math.round((W.__lobbyAt || 0) - _t0), wait: Math.round(_open - (W.__lobbyAt || _t0)), net: _net(), mem: (navigator as any).deviceMemory, slow: _slow(_open), gpu: W.__gpu || '', st: _mk.filter((m) => m[1] >= _open).map((m) => `${m[0]} ${((m[1] - _open) / 1000).toFixed(1)}`), mdl: Object.entries(W.__mdlT || {}).sort((p, q) => (q[1] as number) - (p[1] as number)).slice(0, 5).map(([k, v]) => `${k} ${((v as number) / 1000).toFixed(1)}s`), vis: document.visibilityState, ac: acStat(), cg: cgStat() });
          window.setTimeout(() => _skinDiag('start'), 15000);
        }
      }, 500);
      // ушёл, не дождавшись мира, — это и есть отвал на загрузке
      window.addEventListener('pagehide', () => { if (_open && !W.__kwReadyAt) _rep('load_quit', 'left while loading', '', Math.round(performance.now() - _open), { net: _net(), slow: _slow(_open), steps: _trail.slice() }); });
      window.setTimeout(() => clearInterval(_iv), 30 * 60_000);
    }
  } catch (e) { /* */ }
  if (WATCH) {   // ЭФИР-ВИДИК 15.12: зритель эфира из Видика — сразу мир, без лобби и без героя
    openKingdoms();
    const iv = window.setInterval(() => { if (!(window as any).__kwReadyAt) return; window.clearInterval(iv); const pre = document.getElementById('preloader'); if (pre) { pre.classList.add('hidden'); setTimeout(() => pre.remove(), 600); } }, 300);
    return;
  }
  // ЗБТ: кроме разработчиков (список сборки) пускаем покупателей паков из списка на сервере.
  const _role = await loadAccess(_uid);
  if (_allow.length && !_allow.includes(_uid) && !_role.allowed) { try { showClosed(); } catch (e) { /* */ } return; }

  // Королевства — закрытый прототип: карточку-вход показываем allowlist (Олег + Заря) СРАЗУ,
  // до загрузки движка, чтобы медленный/падающий game.start() не прятал её. Сервер гейтит доступ.
  const revealKingdoms = (): void => {
    try {
      if (!isKingdomAllowed(_uid)) return;
      const kc = document.getElementById('mode-kingdoms');
      if (kc && kc.style.display === 'none') {
        kc.style.display = '';
        kc.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); openKingdoms(); });
      }
    } catch (e) { /* */ }
  };
  revealKingdoms();

  // Служебный вход в мир королевств для автопроверки со стороны сервера:
  // безголовый браузер не может кликнуть по карточке лобби (её DOM пересоздаётся),
  // а проверять сцену глазами надо. Только на стейдже, для allowlist.
  try {
    if (isKingdomAllowed(_uid)) (window as unknown as { __openKingdoms?: () => void }).__openKingdoms = () => openKingdoms();
  } catch (e) { /* */ }

  const game = new Game(canvas);
  // Дрон 03.10: ссылка нужна сразу — Открытый мир/конструктор из лобби ставят app игры на паузу через window.game,
  // а раньше она появлялась только после game.start() (т.е. после входа в бой) и пауза из лобби не срабатывала.
  const _lb = attachLoadBar((game as any).app, document.getElementById('preloader'));   // Олег 14.10: полоса загрузки под мельницей
  (window as unknown as { game: Game }).game = game;
  // Приветственное окно убрано по задаче Олега: сразу показываем лобби с данными игрока и его балансом голды.
  await game.start();
  _lb.done();
  (window as any).__lobbyAt = performance.now();

  // Прячем прелоадер, когда мир загружен и игра стартовала.
  const pre = document.getElementById('preloader');
  if (pre) {
    pre.classList.add('hidden');
    setTimeout(() => pre.remove(), 600);
  }

  (window as unknown as { game: Game }).game = game;

  // Королевства — на случай если DOM лобби перерисовался за время загрузки движка: повторяем показ.
  revealKingdoms();

}

bootstrap().catch((err) => {
  console.error('[bootstrap] failed:', err);
  const pre = document.getElementById('preloader');
  const txt = pre?.querySelector('.pl-text');
  if (txt) txt.textContent = t('m.load-error');
  document.body.insertAdjacentHTML(
    'beforeend',
    `<pre style="position:fixed;top:50px;left:12px;right:12px;color:#f88;white-space:pre-wrap;z-index:99">${String(err?.stack ?? err)}</pre>`,
  );
});

// Перевод статической разметки лобби (см. data-i18n в index.html).
try { applyDom(); document.addEventListener('DOMContentLoaded', () => applyDom()); } catch { /* ignore */ }
