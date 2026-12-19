/**
 * Claude 17.10 (подсказки, задача Дрона): единые уведомления мира «Новые Земли».
 *
 * Один вид для всех сообщений игроку: тёмная плашка с золотой рамкой (как окна игры), шрифт мира,
 * 15 px на телефоне лёжа, полоска слева по смыслу (отказ — красная, предупреждение — янтарная,
 * успех — зелёная, подсказка — голубая).
 * Где: слева внизу (задача Олега 17.10: не мешать обзору), над зоной джойстика в портрете; не на кнопке удара и короне.
 * Если в углу открыто окно (квесты, журнал заданий, чат, инвентарь, герой, панель «Новые Земли», карточка владения, вопрос PvP):
 * стопка сужается и встаёт левее окна, если там хватает места; иначе справа от окна (сверху, под компасом: правый низ занят
 * кнопками удара и короны); иначе остаётся в углу и пропускает касания сквозь себя (кнопки окна под ней работают).
 * Очередь с приоритетом: гибель и потери → отказы → предупреждения и подсказки → успехи. Гибель держится не меньше 5 с,
 * рост уровня (keep) не меньше 3,5 с: их ничто не вытесняет, срочное (отказ, гибель) встаёт рядом второй карточкой.
 * Менее важное уступает место срочному сразу (отказ, не провисевший 1,2 с, возвращается в очередь), равное — провисев 1,2 с.
 * В очереди подсказки живут 4 с, отказы 6 с, карточки с действием (задания и т.п.) 30 с, письма до минуты, гибель и рост
 * уровня ждут сколько надо. На телефоне лёжа одна карточка (вторая — только рядом с защищённой), на большом экране две.
 * Тап по карточке — её действие (тогда справа золотая кнопка «Квест ›», «Путь ›» и т.п.), без действия — закрыть;
 * ✕ и смахивание вверх или вбок — только закрыть. На ПК карточка задерживается, пока мышь по ней двигают, но не дольше +4 с.
 * Вопросы «да/нет» (набор ресурсов, сложить ношу, стройка, установка квадрата, PvP) — один вид с двумя крупными
 * кнопками (CSS ниже, поверх их встроенных стилей). Паром не трогали. Игровая логика здесь не меняется: модуль только показывает.
 */
import { t, currentLang } from '../i18n';
import { effZoom } from './ui-zoom';   // Дрон 19.10: размер интерфейса

export type NtKind = 'bad' | 'warn' | 'good' | 'info';
export interface NtAct { label: string; run: () => void }
export interface NtOpts {
  kind?: NtKind;
  /** что сделать по тапу (открыть окно, показать путь); нет — тап закрывает */
  act?: NtAct | null;
  /** одинаковый key — одна карточка; повтор чаще gap мс не показывается */
  key?: string;
  gap?: number;
  /** сколько держится, мс (по умолчанию — по длине текста, 3–6.5 с; с действием на 1.5 с дольше) */
  ms?: number;
  /** keep — рост уровня и т.п.: держится не меньше ms и не теряется (вытесненная — покажется снова) */
  keep?: boolean;
  /** приоритет: 3 гибель/потеря, 2 отказ, 1 подсказка/предупреждение, 0 успех; по умолчанию — по виду */
  prio?: number;
  /** сколько ждать своей очереди, мс (по умолчанию подсказки 4 с, отказы 6 с, гибель и keep без срока); письма — минута */
  stale?: number;
  /** готовый безопасный HTML вместо текста (значок свитка) */
  html?: string;
}

const MIN_MS = 1200;            // обычная карточка уступает место не раньше, чем провисит столько
const LOSS_MIN_MS = 5000;       // гибель и потери держатся не меньше (их не вытесняет ничто)
const STALE_MS = 4000;          // подсказки (приоритет ≤ 1, не keep), ждущие в очереди дольше, — отбрасываются
const REFUSE_STALE_MS = 6000;   // отказы ждут в очереди не дольше (позже они уже не к месту)
const ACT_STALE_MS = 30000;     // карточки с действием (задания Джарвиса: «Журнал ›», «Забрать ›») ждут дольше — их не терять
const HOVER_MAX = 4000;         // наведение мышью продлевает показ не больше чем на столько
const Q_MAX = 8;
interface Item { msg: string; o: NtOpts; prio: number; at: number }
interface Card { el: HTMLElement; key: string; prio: number; born: number; until: number; minUntil: number; hardUntil: number; act: NtAct | null; hold: boolean; gone: boolean; item: Item }
let stack: HTMLElement | null = null;
let cards: Card[] = [];
let waitQ: Item[] = [];
let tick = 0;
let placeKey = '';                       // где стопка сейчас (режим и место) — менять только при смене
let probe: HTMLElement | null = null;    // нулевой элемент на var(--kg-sat): верх интерфейса мира (вырез, строка Telegram)
let anchor: HTMLElement | null = null;   // точка угла: левый край и низ стопки по правилам CSS (#nt-anchor)
let cornerW = 0;                         // ширина стопки в углу (когда она там стоит) — чтобы знать, легла бы она на окно
const lastAt = new Map<string, number>();

const CSS = `
#nt-stack{position:absolute;left:calc(env(safe-area-inset-left,0px) + 12px);bottom:calc(env(safe-area-inset-bottom,0px) + 12px);z-index:95;display:flex;flex-direction:column;align-items:flex-start;gap:6px;
  width:max-content;max-width:min(420px,46vw);min-width:min(230px,calc(100vw - 24px));pointer-events:none}
#nt-stack.nt-side{bottom:auto;max-width:none;min-width:0;align-items:stretch}
#nt-stack.nt-low .nt-card{pointer-events:none;opacity:.96}
#nt-stack.nt-low .nt-go,#nt-stack.nt-low .nt-x{display:none}
/* точка угла (левый край и низ стопки по тем же правилам, что у #nt-stack): по ней видно, легла бы стопка на окно */
#nt-anchor{position:absolute;left:calc(env(safe-area-inset-left,0px) + 12px);bottom:calc(env(safe-area-inset-bottom,0px) + 12px);width:0;height:0;visibility:hidden;pointer-events:none}
#nt-stack .nt-card{pointer-events:auto;position:relative;display:flex;align-items:center;gap:9px;box-sizing:border-box;min-height:42px;padding:6px 6px 6px 15px;border-radius:12px;
  background:linear-gradient(180deg,rgba(50,36,15,.97),rgba(24,17,8,.97));border:1.5px solid #c9a24a;box-shadow:0 6px 18px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,232,170,.14);
  color:#fff1cc;font:700 15px/1.3 'Philosopher',Georgia,serif;text-shadow:0 1px 1px #000;letter-spacing:.1px;
  touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:default;
  animation:nt-in .2s ease-out}
#nt-stack .nt-card::before{content:'';position:absolute;left:5px;top:7px;bottom:7px;width:4px;border-radius:2px;background:#8fcfff}
@keyframes nt-in{from{transform:translateY(8px)}to{transform:none}}
#nt-stack .nt-card.out{opacity:0;transform:translateX(-12px);transition:opacity .16s ease-in,transform .16s ease-in}
#nt-stack .nt-card.nt-bad{border-color:#d9895f}
#nt-stack .nt-card.nt-bad::before{background:#ff6f4e}
#nt-stack .nt-card.nt-warn::before{background:#f2b632}
#nt-stack .nt-card.nt-good{border-color:#94c97c}
#nt-stack .nt-card.nt-good::before{background:#6fd27a}
#nt-stack .nt-card.act{cursor:pointer}
#nt-stack .nt-card.bump{animation:nt-bump .28s ease-out}
@keyframes nt-bump{0%{transform:scale(1)}40%{transform:scale(1.035)}100%{transform:scale(1)}}
#nt-stack .nt-tx{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;padding:3px 0}
#nt-stack .nt-go{flex:none;min-height:34px;padding:0 12px;border-radius:9px;border:1px solid #f3d98f;background:linear-gradient(180deg,#f0cd6e,#b9862b);color:#2a1904;
  font:800 14px/1 'Philosopher',Georgia,serif;text-shadow:none;white-space:nowrap;cursor:pointer;touch-action:none}
#nt-stack .nt-x{flex:none;width:30px;height:30px;border-radius:50%;border:1px solid rgba(201,162,74,.65);background:rgba(0,0,0,.35);color:#f3dfa6;padding:0;
  font:700 14px/28px system-ui,sans-serif!important;text-shadow:none;cursor:pointer;touch-action:none}
@media (max-height:420px){#nt-stack,#nt-anchor{bottom:calc(env(safe-area-inset-bottom,0px) + 8px)}#nt-stack .nt-card{min-height:40px;font-size:14.5px}#nt-stack .nt-go{min-height:32px;font-size:13.5px}}
@media (hover:hover) and (pointer:fine){#nt-stack .nt-card{font-size:16px;min-height:46px}#nt-stack .nt-go{min-height:36px;font-size:15px}}
@media (min-width:1000px) and (min-height:600px){#nt-stack{max-width:min(560px,46vw)}}
@media (orientation:portrait){#nt-stack{max-width:calc(100vw - 24px);bottom:calc(env(safe-area-inset-bottom,0px) + 170px)}#nt-anchor{bottom:calc(env(safe-area-inset-bottom,0px) + 170px)}}
/* Дрон 07.11, 08.11 (3): карточки внизу слева лежат на зоне джойстика. Пальцем карточку (и ✕, и «Квест ›») не ловим совсем: касание всегда
   уходит в игру. Тап по карточке узнаём по координатам (ntTouchWire). Иначе на iPad медиазапрос не срабатывал с клавиатурой, а исчезнувшая
   под пальцем карточка уносила с собой движения пальца (WebKit шлёт их удалённому элементу) — джойстик замирал. Мышью — как раньше (.nt-mouse). */
#nt-stack:not(.nt-mouse) .nt-card,#nt-stack:not(.nt-mouse) .nt-card *{pointer-events:none}

/* вопросы «да/нет»: один вид — золотая плашка, вопрос 15 px, две крупные кнопки (не ниже 44 px).
   Три id в селекторе: у kingdoms.ts есть #kg-ov #kg-cq #kg-siteq{13.5px!important} — иначе он сильнее */
#kg-ov #kg-cq #kg-siteq,#kg-ov #kg-siteq{background:linear-gradient(180deg,rgba(50,36,15,.97),rgba(24,17,8,.97))!important;border:1.5px solid #c9a24a!important;border-radius:14px!important;
  padding:10px 12px!important;gap:9px!important;color:#fff1cc!important;font:700 15px/1.35 'Philosopher',Georgia,serif!important;box-shadow:0 8px 22px rgba(0,0,0,.55)!important;max-width:min(440px,64vw)!important}
#kg-ov #kg-cq #kg-siteq .kg-siteq-t{font-size:15px!important}
#kg-ov #kg-cq #kg-siteq .kg-siteq-o,#kg-ov #kg-siteq .kg-siteq-o{gap:8px!important}
#kg-ov #kg-cq #kg-siteq .kg-siteq-o button,#kg-ov #kg-siteq .kg-siteq-o button{min-height:44px!important;padding:6px 12px!important;border-radius:11px!important;font:800 15px 'Philosopher',Georgia,serif!important}
#kg-ov #kg-cq #kg-siteq > span:last-child,#kg-ov #kg-siteq > span:last-child{gap:10px!important;justify-content:center}
#kg-ov #kg-cq #kg-siteq-y,#kg-ov #kg-cq #kg-siteq-n,#kg-ov #kg-siteq-y,#kg-ov #kg-siteq-n,#kg-ov #kg-pvp-ask button[data-a],#kg-ov #kg-cq #kg-sqpv-ok,#kg-ov #kg-cq #kg-sqpv-x,#kg-ov #kg-sqpv-ok,#kg-ov #kg-sqpv-x{
  min-height:44px!important;min-width:104px;padding:8px 16px!important;border-radius:11px!important;font:800 15px/1.1 'Philosopher',Georgia,serif!important;box-sizing:border-box}
#kg-ov #kg-cq #kg-siteq-y,#kg-ov #kg-siteq-y,#kg-ov #kg-cq #kg-sqpv-ok,#kg-ov #kg-sqpv-ok{background:linear-gradient(180deg,#5aa951,#2c6f2f)!important;border:1.5px solid #b4e696!important;color:#fff!important;text-shadow:0 1px 1px rgba(0,0,0,.6)}
#kg-ov #kg-cq #kg-siteq-n,#kg-ov #kg-siteq-n,#kg-ov #kg-cq #kg-sqpv-x,#kg-ov #kg-sqpv-x,#kg-ov #kg-pvp-ask button[data-a="no"]{background:rgba(0,0,0,.42)!important;border:1.5px solid #c9a24a!important;color:#f3dfa6!important}
#kg-ov #kg-cq #kg-sqpv-x,#kg-ov #kg-sqpv-x{min-width:52px}
#kg-ov #kg-pvp-ask > div{background:linear-gradient(180deg,rgba(50,36,15,.98),rgba(24,17,8,.98))!important;border:1.5px solid #c9a24a!important;border-radius:14px!important;
  width:min(340px,86vw)!important;font:700 15px/1.35 'Philosopher',Georgia,serif!important;color:#fff1cc!important}
#kg-ov #kg-pvp-ask button[data-a="yes"]{background:linear-gradient(180deg,#d4513f,#8f2316)!important;border:1.5px solid #ffb199!important;color:#fff!important}
#kg-ov #kg-pvp-ask > div > div:last-child{gap:10px!important}

/* надписи над квадратом: строки ресурсов — чёткий шрифт без засечек, как задумано у них в стиле (общее правило мира ставило Philosopher) */
#kg-ov .kw-fl .kw-rs span{font-family:Arial,Roboto,system-ui,sans-serif!important}
/* памятка «где взять» по тапу на значок ресурса (res-help.ts) лежала в body с z 200 — под миром (#kg-ov, z 450) и в мире не была видна */
#kg-rh{z-index:460!important}
#kg-rt{z-index:461!important}
`;

/** Подключить уведомления к оверлею мира (#kg-ov). Повторный вызов пересоздаёт стопку. */
export function ntMount(root: HTMLElement): void {
  if (typeof document === 'undefined') return;
  if (!document.getElementById('nt-css')) { const st = document.createElement('style'); st.id = 'nt-css'; st.textContent = CSS; document.head.appendChild(st); }
  stack?.remove();
  stack = document.createElement('div');
  stack.id = 'nt-stack';
  stack.setAttribute('aria-live', 'polite');
  root.appendChild(stack);
  probe?.remove();
  probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;left:0;top:var(--kg-sat,0px);width:0;height:0;visibility:hidden;pointer-events:none';
  root.appendChild(probe);
  anchor?.remove();
  anchor = document.createElement('i');
  anchor.id = 'nt-anchor';
  root.appendChild(anchor);
  cards = []; waitQ = []; placeKey = ''; cornerW = 0;
  if (!tick) tick = window.setInterval(pump, 200);
  ntTouchWire();
}

// Дрон 08.11 (3): касания пальцем карточки не получают (CSS выше), поэтому тап по ней ловим на окне по координатам:
// короткий тап без сдвига — ✕ закрывает, остальное — действие карточки (или закрыть). Само касание при этом идёт в игру как обычно.
let touchWired = false;
let tap: { id: number; x: number; y: number; t: number; c: Card; onX: boolean } | null = null;
function ntTouchWire(): void {
  if (touchWired || typeof window === 'undefined') return;
  touchWired = true;
  const inR = (el: Element | null, x: number, y: number): boolean => { if (!el) return false; const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  // Дрон 08.11 (4): нажатия пада (gpPress) — искусственные «мышиные» события, режим мыши они не включают
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && e.isTrusted) stack?.classList.add('nt-mouse'); }, true);
  window.addEventListener('pointerdown', (e) => {
    tap = null;
    if (!stack) return;
    if (e.pointerType === 'mouse') { if (e.isTrusted) stack.classList.add('nt-mouse'); return; }
    stack.classList.remove('nt-mouse');
    if (!e.isPrimary || stack.classList.contains('nt-low') || stack.contains(e.target as Node)) return;   // карточка сама поймала (остаток режима мыши)
    const c = cards.find((k) => !k.gone && inR(k.el, e.clientX, e.clientY));
    if (c) tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), c, onX: inR(c.el.querySelector('.nt-x'), e.clientX, e.clientY) };
  }, true);
  window.addEventListener('pointerup', (e) => {
    const k = tap;
    if (!k || e.pointerId !== k.id) return;
    tap = null;
    if (k.c.gone || Date.now() - k.t > 600 || Math.hypot(e.clientX - k.x, e.clientY - k.y) > 10) return;
    close(k.c);
    if (!k.onX && k.c.act) { try { k.c.act.run(); } catch (err) { console.warn('[notify] действие', err); } }
  }, true);
  window.addEventListener('pointercancel', (e) => { if (tap && e.pointerId === tap.id) tap = null; }, true);
}
/** Мир закрыт: убрать стопку, очередь, память показанного и действия (они держат окна прежнего мира). */
export function ntUnmount(): void {
  stack?.remove(); stack = null; cards = []; waitQ = [];
  probe?.remove(); probe = null; anchor?.remove(); anchor = null; placeKey = ''; cornerW = 0;
  if (tick) { clearInterval(tick); tick = 0; }
  lastAt.clear();
  mail.n = 0; mail.names = []; mail.last = null; if (mail.t) { clearTimeout(mail.t); mail.t = 0; }
  for (const k of Object.keys(ntActs) as (keyof typeof ntActs)[]) delete ntActs[k];
}

/** Под защитой: гибель и потери первые 5 с, рост уровня (keep) первые 3,5 с — их не вытесняют, срочное встаёт рядом. */
const guarded = (c: Card, now: number): boolean => now < c.minUntil && (c.prio >= 3 || !!c.item.o.keep);
const maxOn = (next: Item, now: number): number => (window.innerHeight < 500 ? 1 : 2) + (next.prio >= 2 && cards.some((c) => !c.gone && guarded(c, now)) ? 1 : 0);
/** Сколько держится: по длине текста 3–6,5 с (гибель и потери — до 9 с: текст длинный, а прочесть надо), с действием на 1,5 с дольше. */
const lifeMs = (msg: string, o: NtOpts, prio = 1): number => o.ms ?? Math.min(prio >= 3 ? 9000 : 6500, Math.max(3000, 2200 + msg.length * 45)) + (o.act ? 1500 : 0);
const prioOf = (msg: string, o: NtOpts): number => o.prio ?? (hasAny(msg, LOSS_KEYS) ? 3 : o.kind === 'bad' ? 2 : o.kind === 'good' && !o.keep && !o.act ? 0 : 1);
/** Семья сообщения: свой key или текст без чисел — «Прочность 20%» и «Прочность 24%», «ещё 40 с» и «ещё 38 с» — одна карточка. */
const famOf = (msg: string, o: NtOpts): string => o.key || msg.replace(/\d+(?:[.,]\d+)?/g, '#');
const holdAll = (): boolean => !!(window as unknown as { __ntHoldAll?: boolean }).__ntHoldAll;   // только робот песочницы: держать карточки для снимка

/** Показать уведомление. Возвращает false, если не показано (мир закрыт или повтор чаще gap). */
export function notify(msg: string, o: NtOpts = {}): boolean {
  if (!stack || !stack.isConnected || !(msg || o.html)) return false;
  const key = famOf(msg, o);
  const now = Date.now();
  if (o.gap) {
    if (now - (lastAt.get(key) || 0) < o.gap) return false;
    lastAt.set(key, now);
    if (lastAt.size > 200) for (const [k, v] of lastAt) if (now - v > 60000) lastAt.delete(k);   // память показанного не растёт
  }
  const same = cards.find((c) => c.key === key && !c.gone);
  if (same) {   // такая уже на экране — продлеваем (и ставим свежие числа), а не дублируем
    const tx = same.el.querySelector('.nt-tx');
    if (tx && o.html) tx.innerHTML = o.html; else if (tx && msg && tx.textContent !== msg) tx.textContent = msg;   // PIN-RED 29.11: карточка с готовым HTML (шпилька «Закреплено») обновляется так же, как текстовая
    same.until = Math.max(same.until, now + lifeMs(msg, o, same.prio));
    same.hardUntil = Math.max(same.hardUntil, same.until + HOVER_MAX);
    same.el.classList.remove('bump'); void same.el.offsetWidth; same.el.classList.add('bump');
    return true;
  }
  const qi = waitQ.findIndex((w) => famOf(w.msg, w.o) === key);
  if (qi >= 0) { waitQ[qi] = { ...waitQ[qi]!, msg, o, at: now }; return true; }   // ждёт в очереди — свежий текст, срок заново
  enqueue({ msg, o, prio: prioOf(msg, o), at: now });
  pump();
  return true;
}
function enqueue(it: Item): void {
  waitQ.push(it);
  waitQ.sort((a, b) => b.prio - a.prio || a.at - b.at);   // важное — вперёд, внутри — по времени
  while (waitQ.length > Q_MAX) {   // переполнение: выбрасываем наименее важное и самое старое, рост уровня и потери — нет
    let i = -1;
    for (let j = waitQ.length - 1; j >= 0; j--) { const w = waitQ[j]!; if (w.prio < 3 && !w.o.keep && (i < 0 || w.prio < waitQ[i]!.prio)) i = j; }
    if (i < 0) break;
    waitQ.splice(i, 1);
  }
}

function pump(): void {
  if (!stack) return;
  const now = Date.now();
  if (!holdAll()) for (const c of cards) if (!c.gone && !c.hold && now >= c.until) close(c);
  // устаревшее в очереди не показываем: подсказки старше 4 с, отказы старше 6 с; гибель и рост уровня ждут сколько надо
  waitQ = waitQ.filter((w) => w.prio >= 3 || w.o.keep || now - w.at < (w.o.stale ?? (w.o.act ? ACT_STALE_MS : w.prio >= 2 ? REFUSE_STALE_MS : STALE_MS)));
  layout();
  let shown = false;
  while (waitQ.length) {
    const next = waitQ[0]!;
    if (cards.length >= maxOn(next, now)) {   // места нет (в том числе пока прежняя уезжает)
      // гибель (первые 5 с) и рост уровня (первые 3,5 с) не трогаем; срочное (отказ, гибель) вытесняет менее важное сразу,
      // остальное — карточку не важнее себя, провисевшую 1,2 с; иначе ждёт, пока место освободится само
      const free = cards.filter((c) => !c.gone && !c.hold && !guarded(c, now)).sort((a, b) => a.prio - b.prio || a.born - b.born);
      const victim = free.find((c) => next.prio >= 2 && c.prio < next.prio) || free.find((c) => now >= c.minUntil && c.prio <= next.prio);
      if (victim) {
        // отказ, едва показанный, не теряем: вернётся, пока не устарел (если такого же уже нет в очереди)
        if (victim.prio >= 2 && now < victim.minUntil && !waitQ.some((w) => famOf(w.msg, w.o) === victim.key)) enqueue(victim.item);
        close(victim);
      }
      break;   // новая появится, когда старая уедет (close → pump)
    }
    waitQ.shift();
    show(next);
    shown = true;
  }
  if (shown) layout();   // высота стопки изменилась — место пересчитать сразу
}

/** Окна: если стопка в углу легла бы на окно — левее окна (уже), иначе справа от окна (сверху), иначе в углу и сквозь. */
const BLOCK = '#kg-noob.open,#kg-lord.open,#kg-say.open,#kg-hwin.open,#kg-bag.open,#kg-inv.open,#kg-hero.open,#kg-horsewin.open,#kg-hskins.open,#kg-set.open,#kg-gearmenu.open,#kg-land.show,#kg-pvp-ask > div,#nl-root.open .nl-card,#kg-qj.open';
/** Постоянный интерфейс верхней половины экрана: справа от окна стопка ложится ниже того, что попадает в её полосу (компас и др.). */
const HUD = '#kg-res,#kg-foe,#kg-clock,#kg-hp,#kg-en,#kg-lvs,#kg-lvw,#kg-lvh,#kg-xp,#kg-compass,#kg-lact,#kg-drop-btn,#kg-ov .kg-invbtn,#kg-ov .kg-horsebtn,#kg-ov .kg-noobbtn,#kg-ov .kg-islebtn,#kg-ov .kg-mapbtn,#kg-ov .kg-daynight,#kg-ov .kg-fire-done,#nl-fan .kg-fan-tip';
/** Видимый прямоугольник элемента. op — считать ли прозрачный (opacity 0) невидимым: да для HUD (полоса опыта прячется
 *  прозрачностью), нет для окон (открытое окно проявляется анимацией, на слабом телефоне — долго). */
function vis(e: Element, op = true): DOMRect | null {
  const r = e.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return null;
  const cs = getComputedStyle(e);
  return cs.display === 'none' || cs.visibility === 'hidden' || (op && Number(cs.opacity) < 0.05) ? null : r;
}
function rects(sel: string, l: number, r: number, maxTop: number, op = true): DOMRect[] {
  const out: DOMRect[] = [];
  document.querySelectorAll(sel).forEach((e) => { const q = vis(e, op); if (q && q.left < r && q.right > l && q.top < maxTop) out.push(q); });
  return out;
}
/** Опустить верх стопки (высотой h) ниже всего, с чем она пересеклась бы. */
function below(y: number, h: number, rs: DOMRect[]): number {
  for (let i = 0; i < 16; i++) { const q = rs.find((k) => k.top < y + h && k.bottom > y); if (!q) break; y = Math.ceil(q.bottom + 6); }
  return y;
}
function layout(): void {
  if (!stack || !probe || !anchor || (!cards.length && !waitQ.length)) return;
  const W = window.innerWidth, H = window.innerHeight;
  const oy = (stack.offsetParent as HTMLElement | null)?.getBoundingClientRect().top ?? 0;
  const sat = probe.getBoundingClientRect().top;
  const sr = stack.getBoundingClientRect(), an = anchor.getBoundingClientRect();
  const h = Math.max(sr.height, 48);
  if (placeKey.startsWith('corner') && !stack.style.maxWidth && sr.width > 0) cornerW = sr.width;   // в углу во всю свою ширину
  // угол Олега (левый низ): левый край и низ — точка #nt-anchor, ширина — какой стопка была в углу (не меньше 230)
  const x0 = an.left, yb = an.top, w = Math.max(230, Math.min(cornerW || 230, W - x0 - 12));
  const wins = rects(BLOCK, -1e5, 1e5, 1e5, false).filter((q) => q.width > 60 && q.height > 30);
  const hits = (l: number, r: number): DOMRect[] => wins.filter((q) => q.left < r && q.right > l && q.top < yb + 4 && q.bottom > yb - h - 4);
  let mode = 'corner', left = 0, width = 0, top = 0, maxw = 0;
  const hit = hits(x0, x0 + w);
  if (H > W) {   // NT-TOP (Дрон 02.12): телефон вертикально — карточки сверху во всю ширину, ниже полос здоровья и компаса
    mode = 'side'; left = Math.round(x0); width = Math.round(W - x0 - 12);
    top = Math.min(below(sat + 8, h, rects(HUD, left, left + width, H * 0.4)), Math.round(H * 0.4));
  } else if (hit.length) {
    const lw = Math.floor(Math.min(...hit.map((q) => q.left)) - x0 - 12);   // место левее окна
    if (lw >= 230 && !hits(x0, x0 + lw).length) maxw = lw;                 // в углу, но уже — левее окна
    else {
      const right = Math.max(...wins.map((q) => q.right));
      if (W - right - 24 >= 230) {   // справа от окна, сверху (правый низ — кнопки удара и короны)
        mode = 'side'; left = Math.round(right + 12); width = Math.round(Math.min(380, W - right - 24));
        top = below(sat + 140, h, rects(HUD, left, left + width, H * 0.5));
      } else mode = 'low';           // места нет: в углу и сквозь (касания проходят в окно)
    }
  }
  const key = mode + '|' + maxw + '|' + Math.round(top) + '|' + left + '|' + width;
  if (key === placeKey) return;
  placeKey = key;
  stack.classList.toggle('nt-side', mode === 'side');
  stack.classList.toggle('nt-low', mode === 'low');
  const z = effZoom(stack);   // Дрон 19.10: размер интерфейса — считали в px экрана, ставим в px слоя (/ zoom)
  stack.style.left = mode === 'side' ? left / z + 'px' : '';
  stack.style.width = mode === 'side' ? width / z + 'px' : '';
  stack.style.top = mode === 'side' ? Math.round(top - oy) / z + 'px' : '';
  stack.style.maxWidth = maxw ? maxw / z + 'px' : '';
}

function show(it: Item): void {
  if (!stack) return;
  const { msg, o } = it;
  const el = document.createElement('div');
  const act = o.act || null;
  el.className = 'nt-card nt-' + (o.kind || 'bad') + (act ? ' act' : '');
  el.setAttribute('role', o.kind === 'bad' ? 'alert' : 'status');
  const tx = document.createElement('span');
  tx.className = 'nt-tx';
  tx.dir = 'auto';
  if (o.html) tx.innerHTML = o.html; else tx.textContent = msg;
  el.appendChild(tx);
  if (act) {
    const go = document.createElement('button');
    go.type = 'button'; go.className = 'nt-go'; go.textContent = act.label + ' ›';
    el.appendChild(go);
  }
  const x = document.createElement('button');
  x.type = 'button'; x.className = 'nt-x'; x.textContent = '✕'; x.setAttribute('aria-label', t('k.nt_close'));
  el.appendChild(x);
  const now = Date.now(), life = lifeMs(msg, o, it.prio);
  const minMs = o.keep ? Math.min(life, o.ms ?? life) : it.prio >= 3 ? Math.min(life, LOSS_MIN_MS) : MIN_MS;
  const c: Card = { el, key: famOf(msg, o), prio: it.prio, born: now, until: now + life, minUntil: now + minMs, hardUntil: now + life + HOVER_MAX, act, hold: false, gone: false, item: it };
  bind(c, x);
  stack.appendChild(el);
  cards.push(c);   // видна сразу (без проявления: на слабом телефоне под нагрузкой 3D плавное проявление растягивалось на секунды)
}

function close(c: Card, slide = ''): void {
  if (c.gone) return;
  c.gone = true;
  const el = c.el;
  if (slide) { el.style.transition = 'opacity .16s, transform .16s'; el.style.transform = slide; el.style.opacity = '0'; }
  else el.classList.add('out');
  setTimeout(() => { el.remove(); cards = cards.filter((k) => k !== c); pump(); }, 190);
}

/** Тап по карточке — действие (или закрыть); ✕ — только закрыть; смахнуть вверх или вбок — только закрыть. События карточки в игру не уходят. */
function bind(c: Card, x: HTMLElement): void {
  const el = c.el;
  let sx = 0, sy = 0, pid = -1, dx = 0, dy = 0, onX = false;
  // Дрон 07.11 (2): на телефоне палец на ✕ или «Квест ›» (они лежат в зоне джойстика) тоже отдаём игре: джойстик стартует
  // как обычно, а кнопка срабатывает, только если палец не сдвинулся (тап). Без захвата и без stopPropagation движений.
  let fw = false;
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); e.preventDefault();
    // куда нажали — запоминаем ДО захвата указателя: после захвата pointerup приходит на карточку, а не на ✕
    onX = x.contains(e.target as Node);
    pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = 0; dy = 0;
    c.hold = true;
    fw = e.pointerType !== 'mouse';
    if (fw) {
      const cv = document.getElementById('kg3d-canvas');
      try { cv?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, width: e.width, height: e.height, pressure: e.pressure })); } catch { /* */ }
      return;
    }
    try { el.setPointerCapture(e.pointerId); } catch { /* */ }
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && pid < 0) {   // мышь двигают над карточкой — подержать, но не дольше HOVER_MAX сверх срока
      c.until = Math.max(c.until, Math.min(Date.now() + 1500, c.hardUntil));
      return;
    }
    if (e.pointerId !== pid) return;
    dx = e.clientX - sx; dy = e.clientY - sy;
    if (fw) return;   // палец ведёт джойстик — движение уходит в игру
    e.stopPropagation();
    if (Math.abs(dx) > 6 || dy < -6) { el.style.transition = 'none'; el.style.transform = `translate(${Math.round(dx)}px,${Math.round(Math.min(0, dy))}px)`; el.style.opacity = String(Math.max(0.2, 1 - Math.max(Math.abs(dx), -dy) / 160)); }
  });
  const up = (e: PointerEvent): void => {
    if (e.pointerId !== pid) return;
    if (!fw) e.stopPropagation();
    pid = -1; c.hold = false;
    c.until = Math.max(c.until, Math.min(Date.now() + 1500, c.hardUntil));
    if (fw) { fw = false; if (e.type === 'pointercancel' || Math.hypot(dx, dy) > 10) return; close(c); if (!onX && c.act) { try { c.act.run(); } catch (err) { console.warn('[notify] действие', err); } } return; }
    if (Math.abs(dx) > 40) { close(c, `translate(${dx > 0 ? 260 : -260}px,0)`); return; }   // смахнули вбок — только закрыть
    if (dy < -24) { close(c, 'translate(0,-60px)'); return; }                                // смахнули вверх — только закрыть
    el.style.transition = ''; el.style.transform = ''; el.style.opacity = '';
    if (e.type === 'pointercancel' || Math.hypot(dx, dy) > 10) return;
    close(c);
    if (!onX && c.act) { try { c.act.run(); } catch (err) { console.warn('[notify] действие', err); } }   // ✕ — только закрыть
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('click', (e) => e.stopPropagation());
}

// ══ Отказы и потери: что показывать и каким цветом ═════════════════════════════════════════════
// Правило Олега 12.10 «подсказки скрыты, видны только отказы и ошибки» на деле узнавало отказ по «⚔️» или русскому
// «одолел» (kingdoms.ts, onWorldEvent), а часть отказов шла как toast(…, true). Поэтому «подойди ближе», «руки полны»,
// «PvP нет», «питомец ранен», гибель лорда на других языках, «питомец пал», «квадрат убран» не видел никто.
// Здесь они перечислены по ключам — проверка по тексту текущего языка, так что работает на всех 12. Прочие подсказки по-прежнему скрыты.
/** Гибель и потери — самое важное (приоритет 3): показываются раньше всего и не теряются. */
const LOSS_KEYS = ['k.wolves_won', 'k.pvp_killed_you', 'k.cave_won', 'k.fight_lost', 'k.surmag_won', 'k.morak_won', 'k.lumin_won', 'k.naft_won', 'k.drowned', 'k.exhausted',
  'k.corpse_left', 'k.carry_burnt', 'k.death_res_burnt', 'k.wagon_burnt', 'k.wagon_pet_pile', 'k.wagon_pet_home', 'k.h_dead', 'k.sq_evicted_me', 'k.pvp_under_attack'];
const SHOW_KEYS = [
  ...LOSS_KEYS,
  'k.isle_peace', 'k.pvp_my_zone', 'k.pvp_their_zone', 'k.pvp_my_wall', 'k.pvp_their_wall', 'k.pvp_why_plot', 'k.pvp_why_dome', 'k.pvp_why_far', 'k.dep_nohit',                                   // PvP нельзя
  'k.come_closer', 'k.no_body', 'k.loot_empty', 'k.corpse_lord_only',                    // тела и добыча
  'k.noob_hands_busy', 'k.noob_hands_full', 'k.est_full_hall',                           // ноша
  'k.crate_need_axe', 'k.sq_bad_land', 'k.sq_home_only', 'k.noob_isle_closed', 'k.isle_portal_shut',       // ящики, квадрат, остров
  'k.h_busy', 'k.h_home_stuck', 'k.h_pin_stuck', 'k.h_pin_need', 'k.h_pin_here', 'k.h_cant_ride', 'k.h_no_cave', 'k.h_down', 'k.h_riding',     // питомец не может
  'k.dragon_horse', 'k.dragon_near', 'k.basil_ride_lvl', 'k.basil_land_first', 'k.noob_wait', 'k.dur_cant',   // дракон, Василиск, билет, сломанная вещь
  'k.h_life_lost', 'k.est_terr_taken',                                                   // потери
  'k.dur_low', 'k.dur_skin_low',                                                          // износ (щит, облик)
];
/** Предупреждения (янтарная полоска): не ошибка, но действие встало. */
const WARN_KEYS = ['k.noob_hands_busy', 'k.noob_hands_full', 'k.est_full_hall', 'k.come_closer', 'k.isle_portal_shut', 'k.h_home_stuck', 'k.h_pin_stuck',
  'k.dur_low', 'k.dur_skin_low', 'k.tired', 'k.tired_half', 'k.wagon_full', 'k.wagon_other', 'k.rent_over'];
/** Плохие новости из очереди (они шли зелёным): поломка, нехватка золота, груз сгорел. */
const BAD_KEYS = ['k.dur_broke', 'k.dur_skin_broke', 'k.rent_no_crown', 'k.wagon_burnt', 'k.carry_burnt', 'k.noob_need_crown'];
/** Хорошие новости, которые шли оранжевым «отказом» (в тексте «⚔️»). */
const GOOD_KEYS = ['k.noob_weapon_got', 'k.dur_repaired'];
const CJK = /[぀-ヿ㐀-鿿가-힯]/;
const LETTER = /[\p{L}\p{N}]/u;
/** Короткая фраза s стоит в сообщении отдельно: до неё начало или знак («·», «—», значок), после — конец или знак.
 *  Иначе испанское «Acércate» (подойди ближе) узнавалось внутри любой подсказки «Acércate a …». */
function phrase(msg: string, s: string): boolean {
  for (let i = msg.indexOf(s); i >= 0; i = msg.indexOf(s, i + 1)) {
    const b = msg.slice(0, i).trimEnd(), a = msg.slice(i + s.length).trimStart();
    if ((!b || !LETTER.test(b.slice(-1))) && (!a || !LETTER.test(a.charAt(0)))) return true;
  }
  return false;
}
/** Сообщение — текст одного из ключей на текущем языке. Без подстановок: длинный текст — где угодно в сообщении, короткий
 *  (до 24 знаков) — только отдельной фразой; с подстановками — все куски между {…} (не короче 5 знаков, у китайского,
 *  японского и корейского — 2). Без кэша: t() сам подменяет «ишак/жеребец» по облику питомца. */
const hasAny = (msg: string, keys: string[]): boolean => keys.some((k) => {
  const s = t(k).trim();
  if (s === k || s.length < 2) return false;
  if (!/\{\w+\}/.test(s)) return s.length < 24 ? phrase(msg, s) : msg.includes(s);
  const f = s.split(/\{\w+\}/).map((x) => x.trim()).filter((x) => x.length >= (CJK.test(x) ? 2 : 5));
  return f.length > 0 && f.every((x) => msg.includes(x));
});
/** Отказ или потеря — показать, даже если сообщение пришло как подсказка (good). */
export function ntRefusal(msg: string): boolean { return hasAny(msg, SHOW_KEYS); }
/** Цвет полоски для сообщения: плохие новости — bad, предупреждения — warn, хорошие — good, иначе def. */
export function ntKindOf(msg: string, def: NtKind): NtKind {
  if (hasAny(msg, LOSS_KEYS) || hasAny(msg, BAD_KEYS)) return 'bad';
  if (hasAny(msg, WARN_KEYS)) return 'warn';
  if (hasAny(msg, GOOD_KEYS)) return 'good';
  return def;
}

// ══ Письма: не чаще одной карточки в 10 с, пачку — одной «Новые письма: N ›» ═══════════════════════
const MAIL_GAP = 10000;
const MAIL_STALE = 60000;   // письмо ждёт своей очереди до минуты (например, пока висит гибель), а не 4 с, как подсказка
const mail: { at: number; n: number; names: string[]; last: { from: string; name: string } | null; t: number } = { at: 0, n: 0, names: [], last: null, t: 0 };
/** Входящее письмо (kingdoms.ts onChatMsgs): одно — «💬 Имя: текст · Ответить ›»; несколько за 10 с — одна сводная карточка. */
export function ntMail(from: string, name: string, text: string, open: (from: string, name: string) => void): void {
  const now = Date.now();
  if (now - mail.at >= MAIL_GAP && !mail.n) {
    mail.at = now;
    notify(`💬 ${name}: ${text}`, { kind: 'info', key: 'mail:one:' + now, stale: MAIL_STALE, act: { label: t('k.hint_act_reply'), run: () => open(from, name) } });
    return;
  }
  mail.n++; mail.last = { from, name };
  if (name && !mail.names.includes(name)) mail.names.push(name);
  if (!mail.t) mail.t = window.setTimeout(flushMail, Math.max(300, MAIL_GAP - (now - mail.at)));
  function flushMail(): void {
    mail.t = 0;
    let n = mail.n;
    const last = mail.last, names = mail.names.slice(0, 3).join(', ');
    mail.n = 0; mail.names = []; mail.last = null; mail.at = Date.now();
    if (!n || !last) return;
    // первое письмо ещё ждёт очереди или на экране (например, пока висела гибель) — сводная карточка встаёт вместо него и считает его
    const qi = waitQ.findIndex((w) => (w.o.key || '').startsWith('mail:one:'));
    const on = cards.find((c) => !c.gone && c.key.startsWith('mail:one:'));
    if (qi >= 0) { waitQ.splice(qi, 1); n++; } else if (on) { close(on); n++; }
    notify(`💬 ${t('k.nt_mail_n', { n })}${names ? ' · ' + names : ''}`, { kind: 'info', key: 'mail:batch', stale: MAIL_STALE, act: { label: t('k.hint_act_reply'), run: () => open(last.from, last.name) } });
  }
}

// ══ Подсказки «почему не бьёт» ══════════════════════════════════════════════════════════════
/** Причины, по которым удар не проходит (их находит KingdomWorld.fireWhy). */
export type FireWhy = 'noob' | 'broken' | 'bare' | 'nowpn' | 'sleep' | 'plot' | 'lord' | 'dep' | 'grave' | 'notarget';
/** Действия по тапу — их подставляет kingdoms.ts (там живут окна). Нет действия — у карточки только ✕. */
export const ntActs: {
  quest?: () => void;          // открыть плашку квестов (курицы → разрешение на оружие)
  hero?: () => void;           // инвентарь: раздел «Снаряжение» — там надевают оружие
  wake?: () => void;           // проснуться
  npc?: () => { id: string; name: string; nameGen: string; near: boolean; home: boolean } | null;   // кто чинит (Ингрид / Эрик), рядом ли, есть ли своя земля
  openNpc?: (id: string, name: string) => void;                                  // окно чата с ним (там «🔧 Починить снаряжение»)
  way?: (k: 'grave' | 'repair') => boolean;
  foe?: () => { id: string; name: string } | null;   // PVP-PICK 07.12: чужой лорд рядом, по которому удар пройдёт
  pick?: (id: string) => void;                       // PVP-PICK: выбрать его целью (окно «Напасть»)                                      // шпилька и стрелка у ног: к кладбищу острова / к своей земле
} = {};
const FIRE_GAP = 4000;   // одна и та же причина — не чаще раза в 4 с («нет цели» — раз в 8 с, как было)

/** Показать подсказку «почему не бьёт» с действием по тапу. */
export function fireHint(why: FireWhy): void {
  const A = ntActs;
  const o = (kind: NtKind, act: NtAct | null): NtOpts => ({ kind, act, key: 'fire:' + why, gap: why === 'notarget' ? 8000 : FIRE_GAP, prio: 2 });
  const way = (k: 'grave' | 'repair', said: string): NtAct | null => (A.way ? { label: t('k.hint_act_way'), run: () => { notify('📍 ' + (A.way!(k) ? said : t('k.hint_way_none')), { kind: 'info', prio: 2 }); } } : null);
  switch (why) {
    case 'noob':
      notify('🐔 ' + t('k.hint_fire_noob'), o('warn', A.quest ? { label: t('k.hint_act_quest'), run: A.quest } : null)); break;
    case 'broken': {
      const n = A.npc?.() || null;
      const act = A.hero ? { label: t('k.hint_act_equip'), run: A.hero } : null;   // NOFIX2-2311 (Олег 23.11): ремонта нет — не ведём к Ингрид / Эрику, а предлагаем надеть другое
      notify('⚔️ ' + (n?.home ? t('k.hint_fire_broken', { name: n.nameGen }) : t('k.hint_fire_broken_far')), o('bad', act));
      break;
    }
    case 'bare':
      notify('⚔️ ' + t('k.hint_fire_bare'), o('warn', A.hero ? { label: t('k.hint_act_equip'), run: A.hero } : null)); break;
    case 'nowpn':
      notify('⚔️ ' + t('k.no_weapon_owned'), o('warn', A.hero ? { label: t('k.inv'), run: A.hero } : null)); break;
    case 'sleep':
      notify(t('k.fire_sleep'), o('info', A.wake ? { label: t('k.hint_act_wake'), run: A.wake } : null)); break;
    case 'plot':
      notify('🛡 ' + t('k.hint_fire_plot'), o('info', null)); break;
    case 'lord': {   // PVP-PICK 07.12 (Олег ← Иван): лорда бьют, только выбрав целью
      const f = A.foe?.() || null, ru = currentLang() === 'ru';
      if (!f) { notify('🛡 ' + t('k.hint_fire_plot'), o('info', null)); break; }
      notify('⚔️ ' + (ru ? `Чтобы бить ${f.name}, выбери его целью: тапни по нему или нажми «Напасть»` : `To hit ${f.name}, make them your target: tap them or press “Attack”`), o('warn', A.pick ? { label: '⚔️ ' + t('k.pvp_attack'), run: () => A.pick!(f.id) } : null));
      break;
    }
    case 'dep':
      notify('👑 ' + t('k.hint_fire_dep'), o('info', null)); break;
    case 'grave':
      notify('⚰️ ' + t('k.hint_fire_grave'), o('warn', way('grave', t('k.hint_way_grave')))); break;
    case 'notarget':
      notify(t('k.fire_no_target'), o('info', null)); break;
  }
}
