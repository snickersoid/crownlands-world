// ═══ SG-UI 09.11 (Джарвис): витрина грейдов Оружейной + окно сравнения ═══
// Витрина: openGradeShop(host) — окно на весь экран в стиле «Ампир»: вкладки Оружие / Сеты / Товары / Моё.
//   Оружие: типы слева, фильтр букв E D C B A цветами грейда, лесенка подуровней 1–10, карточки, справа — подробно + кнопки.
// Сравнение (переиспользуемое, его зовёт и окно героя kingdoms.ts):
//   sgCompareHtml(a, b, opt) — HTML двух колонок со шкалами; sgCompareCss() — вставить CSS один раз;
//   sgCompareOpen(a, b, opt) — готовое окно поверх всего (с выбором второй вещи из своих).
//   a/b — id грейда 'g:bow:C7', ключ окна героя 'w:g:bow:C7' или классика 'bow' (считается E1 своего типа).
// Сервер — судья: покупка, обмен, надевание, ремонт и товары — только /nl/act (grade_buy, grade_equip, grade_repair,
//   sg_buy, sg_use, sg_equip). Цены здесь только для показа (каталог shop-grades.ts + перекрытия с сервера).
// Нажатия — на отпускании пальца без сдвига (как scrollTap в kingdoms.ts): списки листаются, кнопки не срабатывают от свайпа.
import { t } from './i18n';
import { ceGold, fmtCe } from './crown-econ';   // SG-GOLD 26.11
import { landHtml, landAct, landEnter, landLeave } from './shop-land-ui';
import { refsHtml, refsAct, refsEnter } from './shop-refs-ui';   // REF-TAB 09.11: вкладка «Рефералы» (видна всем, и при закрытом магазине)   // LAND-SHOP 09.11: вкладка «Земля»
import { SG, sgState, sgOwned, sgStopped, equippedGradeId, activeSets, gradeName, sgEquipNow } from './weapons';
import { SKINS, ARMORS, PET_SKINS, WEAPONS, goodsHas, setGoodsCache } from './weapons';   // MERCH-ALL: + обычное оружие у Оружейника   // MERCH 10.11: лавки торговцев
import { enchFx, enchFxForge, enchFxPrep } from './ench-fx';   // ENCHFX 11.11
import { haptic } from './ui/apple-polish';   // APL-UI 27.11: вибрация покупки
import { imkMain, imkAct, imkEnter, imkLeave, imkCss } from './imk';   // IMK 30.11: рынок ✨ эксклюзивов у торговцев (один на всех)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GS = Record<string, any>;
export type SgHost = {
  /** POST /nl/act с телом { op, … } (game.ts nlPost — сам кладёт initData и кэширует me). */
  post: (body: Record<string, unknown>) => Promise<GS>;
  /** POST /nl/me — свежее состояние (баланс Gold мира, грейды). */
  me?: () => Promise<GS>;
  /** Режим CROWN (цены и счёт в CROWN), иначе Gold мира (1 Gold = 1 цент). */
  crown: () => boolean;
  /** Счёт в центах CROWN (режим CROWN). */
  balance?: () => number;
  /** Обновить счёт CROWN и потом вызвать cb. */
  sync?: (cb: () => void) => void;
  toast: (s: string) => void;
  /** Совместимость с окном героя (surv:owned). */
  addOwned?: (id: string) => void;
  /** Миниатюра 3D-модели (dataURL) по ключу ModelKey. */
  thumb?: (modelKey: string) => Promise<string | null>;
  /** REF-TAB 09.11: POST /kingdoms/crown { op } — вкладка «Рефералы». */
  ce?: (op: string, extra?: Record<string, unknown>) => Promise<GS | null>;
  copy?: (s: string) => void;
  onClose?: () => void;
  /** MERCH 10.11: ответ успешной операции (грамота торговца и т. п.). */
  onResp?: (r: GS) => void;
  /** HZ-GAME 26.11: ресурсы телеги у хозяйственника (мир, склад участка). */
  cartRes?: (id: string) => { txt: string; lack: string; take: () => boolean; back: () => void } | null;
  /** MR-STATS 26.11: характеристики вещи рецепта (мир craftStats — как в окне крафта). */
  crfStats?: (rid: string) => string[];
};

// ── общие помощники ──
const KD = (k: string): GS => (SG.KINDS as unknown as Record<string, GS>)[k] || {};
const GC = (L: string): string => (SG.GRADE_COLOR as unknown as Record<string, string>)[L] || '#9aa3ad';
const gs = (id: string, o?: GS): GS | null => (SG.gradeStats(id, o || {}) as GS | null);
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]!);
const fmtN = (v: number, d = 0): string => {
  const s = (Number(v) || 0).toFixed(d), [a, b] = s.split('.');
  return a!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (b && !/^0+$/.test(b) ? '.' + b.replace(/0+$/, '') : '');
};
const r1 = (v: number): string => fmtN(Math.round(v * 10) / 10, 1);
let H: SgHost | null = null;
/** Сумма в центах → «45 CROWN» (режим CROWN) или «4 500 Gold». */
export const sgMoney = (c: number): string => ceGold() ? fmtCe(c) + ' 🪙' : (H ? H.crown() : true) ? fmtN(c / 100, 2) + ' CROWN' : fmtN(c) + ' Gold';   // SG-GOLD 26.11: в золотом режиме центы = 🪙 1:1 (было /100 — «2.6» вместо 260)
const MODEL_KEY: Record<string, string> = { sword1h: 'sword-1h', steelsword: 'sword-steel' };
/** Модель каталога → ключ ModelKey клиента. */
export const sgModelKey = (m: string): string => MODEL_KEY[m] || m;
export const SG_KIND_IC: Record<string, string> = { dagger: '🗡️', sword1h: '⚔️', axe: '🪓', sword2h: '⚔️', axe2h: '🪓', bow: '🏹', bowforest: '🏹', crossbow: '🎯', bow2: '🏹', staff: '🪄', arcane: '🔮', wand: '🪄', spellbook: '📖', shield: '🛡️' };
const FLAG_IC: Record<string, string> = { lion: '🦁', eagle: '🦅', bear: '🐻', wolf: '🐺', stag: '🦌', dragon: '🐉', rose: '🌹', crown: '👑' };
/** Привести id к грейду: 'g:bow:C7' | 'w:g:bow:C7' | классика 'bow' → 'g:bow:E1'; иначе null. */
export function sgNorm(id: string | null | undefined): string | null {
  if (!id) return null;
  const s = String(id).replace(/^[a-z]:(?=g:)/, '');
  if (SG.isGradeId(s)) return s;
  const lg = SG.sgLegacy(s) as string | null; if (lg) return lg;   // ENCH 10.11: прежний id подуровня
  return (SG.classicGrade(s.replace(/^[a-z]:/, '')) as string | null) || null;
}

// Нажатие делегатом: срабатывает на отпускании без сдвига (палец — 12 px, мышь — 8 px); прокрутку списков браузер отменяет сам (pointercancel).
// FIX-TG 09.11 (Олег: «Сеты, Рефералы не нажимаются» с телефона): прежний делегат отбрасывал касание, если между pointerdown и pointerup
//   прошло > 0.8 с по e.timeStamp — на телефоне, пока за витриной крутится 3D и рисуются миниатюры, события приходят с опозданием,
//   и почти каждое нажатие терялось; и если окно успело перерисоваться (ответ сервера) — палец оставался на «отвалившейся» кнопке.
//   Теперь без лимита времени, перерисованная кнопка ищется под пальцем по тому же data-a, а «призрачный» click после касания гасится
//   (иначе ✕ закрывала витрину, и click падал в Оружейную под ней).
let sgGhostT = 0;
function tapDeleg(rootEl: HTMLElement, fn: (el: HTMLElement) => void): void {
  rootEl.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    const d = ev as PointerEvent;
    if (d.button > 0) return;
    const pid = d.pointerId, sx = d.clientX, sy = d.clientY, lim = d.pointerType === 'mouse' ? 8 : 12;
    const a0 = (d.target as Element | null)?.closest?.('[data-a]') as HTMLElement | null, key = a0?.dataset.a || '';
    let moved = false;
    const mv = (e: PointerEvent): void => { if (e.pointerId === pid && Math.hypot(e.clientX - sx, e.clientY - sy) > lim) moved = true; };
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== pid) return;
      window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', end, true); window.removeEventListener('pointercancel', end, true);
      if (e.type !== 'pointerup' || moved || Math.hypot(e.clientX - sx, e.clientY - sy) > lim || !key) return;
      let el: HTMLElement | null = a0 && a0.isConnected && rootEl.contains(a0) ? a0 : null;
      if (!el) {   // окно перерисовалось между касанием и отпусканием — та же кнопка (тот же data-a) под пальцем
        const at = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-a]') as HTMLElement | null;
        if (at && at.dataset.a === key && rootEl.contains(at)) el = at;
      }
      if (!el) return;
      if (el.tagName !== 'INPUT') { e.preventDefault(); if (e.pointerType !== 'mouse') sgGhostT = performance.now(); }
      fn(el);
    };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
  });
}
// «Призрачный» click после касания, обработанного делегатом: окно могло закрыться/перерисоваться, click ушёл бы в то, что под пальцем.
window.addEventListener('click', (e) => { if (sgGhostT && performance.now() - sgGhostT < 500) { sgGhostT = 0; e.preventDefault(); e.stopPropagation(); } }, true);

// ── FIX-TG 09.11: полный экран Telegram ──
// Сверху поверх игры его кнопки «✕ Закрыть» и «⌄ ⋮» (и строка состояния); касания там до игры не доходят.
// --sg-tt — низ ряда кнопок Telegram (safeAreaInset.top + contentSafeAreaInset.top), --sg-ts — строка состояния; вне полного экрана 0.
// В CSS берётся max() с --kg-cst (index.html) и env(safe-area-inset-top) — сдвиг не складывается. Класс html.sg-tgfs — полный экран.
type TgWA = { isFullscreen?: boolean; safeAreaInset?: { top?: number }; contentSafeAreaInset?: { top?: number }; onEvent?: (e: string, f: () => void) => void };
const tgWA = (): TgWA | undefined => (window as unknown as { Telegram?: { WebApp?: TgWA } }).Telegram?.WebApp;
function sgTgTop(): void {
  const w = tgWA(), fs = !!w?.isFullscreen;
  const s = fs ? Number(w?.safeAreaInset?.top) || 0 : 0, c = fs ? Number(w?.contentSafeAreaInset?.top) || 0 : 0;
  const de = document.documentElement;
  de.style.setProperty('--sg-ts', s + 'px');
  de.style.setProperty('--sg-tt', (fs ? s + (c > 8 ? c : 44) : 0) + 'px');   // старый Telegram без contentSafeAreaInset — ряд кнопок ≈ 44 px
  de.classList.toggle('sg-tgfs', fs);
}
let sgTgOn = false;
function sgTgInit(): void {
  try {
    sgTgTop();
    if (sgTgOn) return; sgTgOn = true;
    const w = tgWA();
    for (const e of ['fullscreenChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'viewportChanged']) { try { w?.onEvent?.(e, sgTgTop); } catch { /* */ } }
    window.addEventListener('resize', sgTgTop);
  } catch { /* */ }
}
sgTgInit();

// ── миниатюры (кэш dataURL по модели) ──
const THUMB: Record<string, string> = {};
const THUMB_WAIT = new Set<string>();
function thHtml(s: GS, cls = ''): string {
  const m = sgModelKey(String(s.model || '')), u = THUMB[m];
  const gl = (Number(s.fx) || 0) * 2.5 + (Number(s.e) || 0) * 0.35;   // ENCH 10.11: свечение растёт с заточкой
  return `<div class="sg-th ${cls}" data-m="${esc(m)}" style="--gc:${s.color};--gl:${gl.toFixed(1)}px">${u ? `<img src="${u}" alt="" draggable="false">` : (SG_KIND_IC[s.kind] || '⚔️')}</div>`;
}
/** VGEAR 11.11: 3D-снимок пришёл после запасной картинки (очередь снимков дольше 12 с) — заменить картинку и запомнить. */
export function sgThumbLate(m: string, u: string): void {
  THUMB[m] = u;
  document.querySelectorAll<HTMLElement>(`.sg-th[data-m="${m}"]`).forEach((y) => { y.textContent = ''; const im = new Image(); im.src = u; im.alt = ''; im.draggable = false; y.appendChild(im); });
}
function hydrate(el: HTMLElement | null): void {
  if (!el || !H?.thumb) return;
  el.querySelectorAll<HTMLElement>('.sg-th[data-m]').forEach((x) => {
    const m = x.dataset.m || ''; if (!m || THUMB[m] || THUMB_WAIT.has(m)) return;
    THUMB_WAIT.add(m);
    H!.thumb!(m).then((u) => {
      THUMB_WAIT.delete(m); if (!u) return; THUMB[m] = u;
      document.querySelectorAll<HTMLElement>(`.sg-th[data-m="${m}"]`).forEach((y) => { y.textContent = ''; const im = new Image(); im.src = u; im.alt = ''; im.draggable = false; y.appendChild(im); });
    }).catch(() => { THUMB_WAIT.delete(m); });
  });
}

// ═══ Сравнение ═══
type Met = { k: string; unit: string; low?: boolean; get: (s: GS) => number | null; show: (s: GS) => string; dd: (d: number) => string };
const isRanged = (s: GS): boolean => s.fam === 'arrow' || s.fam === 'magic';
const int = (d: number): string => fmtN(Math.round(d));
/** Пункты шкал по порядку DESIGN §9. low — «меньше лучше» (шкала рисует скорость 1/x, подпись — в секундах). */
const MET: Met[] = [
  { k: 'hit', unit: 'u_pt', get: (s) => (s.fam === 'shield' ? null : s.volley), show: (s) => (s.arrows > 1 ? `${s.hit} ×${s.arrows}` : String(s.hit)), dd: int },
  { k: 'dps', unit: 'u_pps', get: (s) => (s.fam === 'shield' ? null : s.dps), show: (s) => fmtN(s.dps), dd: int },
  { k: 'fire', unit: 'u_s', low: true, get: (s) => (s.fam === 'shield' ? null : s.fire), show: (s) => Number(s.fire).toFixed(2), dd: (d) => d.toFixed(2) },
  { k: 'range', unit: 'u_m', get: (s) => (isRanged(s) ? s.range : null), show: (s) => r1(s.range), dd: r1 },
  { k: 'reach', unit: 'u_m', get: (s) => (s.fam === 'melee' ? s.reach : null), show: (s) => r1(s.reach), dd: r1 },
  { k: 'acc', unit: '%', get: (s) => (isRanged(s) ? Math.round(s.acc * 100) : null), show: (s) => String(Math.round(s.acc * 100)), dd: int },
  { k: 'crit', unit: '%', get: (s) => (s.fam === 'shield' ? null : Math.round(s.crit * 100)), show: (s) => String(Math.round(s.crit * 100)), dd: int },
  { k: 'def', unit: 'u_pt', get: (s) => (s.fam === 'shield' ? s.def : null), show: (s) => fmtN(s.def), dd: int },
  { k: 'block', unit: '%', get: (s) => (s.fam === 'shield' ? Math.round(s.block * 100) : null), show: (s) => String(Math.round(s.block * 100)), dd: int },
  { k: 'hits', unit: 'u_hits', get: (s) => s.hits, show: (s) => fmtN(s.hits), dd: int },
];
const unitTxt = (u: string): string => (u === '%' ? '%' : ' ' + t('sg.' + u));
const MAXC: Record<string, number> = {};
/** Максимум пункта по каталогу семей обеих вещей (100% шкалы). */
function metMax(m: Met, fams: string[]): number {
  const fs = [...new Set(fams)].sort(), key = m.k + ':' + fs.join(',');
  if (MAXC[key] != null) return MAXC[key]!;
  let mx = 0;
  for (const k of SG.KIND_IDS as string[]) {
    const d = KD(k); if (!fs.includes(d.fam)) continue;
    for (const id of [SG.sgAllIds([k])[0] as string, SG.sgTopId(k) as string]) {   // ENCH 10.11: от младшей вещи типа до A+10
      const st = gs(id); const v = st ? m.get(st) : null;
      if (v != null && v > 0) mx = Math.max(mx, m.low ? 1 / v : v);
    }
  }
  MAXC[key] = mx || 1;
  return MAXC[key]!;
}
function rowHtml(m: Met, s: GS, o: GS | null, mx: number): string {
  const v = m.get(s), lab = esc(t('sg.st_' + m.k));
  if (v == null) return `<div class="sgc-r sgc-na"><div class="sgc-l"><span>${lab}</span><em>—</em></div><div class="sgc-bar sgc-nb"></div><div class="sgc-d"></div></div>`;
  const ov = o ? m.get(o) : null;
  const bv = m.low ? 1 / v : v;
  const w = Math.max(2, Math.min(100, (bv / mx) * 100));
  let seg = '', d = '';
  if (ov != null && Math.abs(v - ov) / Math.max(Math.abs(v), Math.abs(ov), 1e-9) >= 0.01) {
    const worse = m.low ? v > ov : v < ov;
    const sign = worse !== !!m.low ? '−' : '+';
    const txt = sign + m.dd(Math.abs(v - ov)) + unitTxt(m.unit);
    if (worse) {
      const ow = Math.min(100, ((m.low ? 1 / ov : ov) / mx) * 100);
      seg = `<u style="left:${w.toFixed(1)}%;width:${Math.max(0, ow - w).toFixed(1)}%"></u>`;
      d = `<b class="sgc-bad">${txt}</b>`;
    } else d = `<b class="sgc-good">${txt}</b>`;
  }
  return `<div class="sgc-r"><div class="sgc-l"><span>${lab}</span><em>${m.show(s)}${unitTxt(m.unit)}</em></div><div class="sgc-bar"><i style="width:${w.toFixed(1)}%"></i>${seg}</div><div class="sgc-d">${d}</div></div>`;
}
export type SgCmpOpt = {
  /** Свои числа вещи (окно героя: «для вашего героя» — облик, уровень вещи, сет). Нет — как в каталоге (atk 70). */
  stats?: (id: string) => GS | null;
  /** Подпись под шкалами: true — «для вашего героя», иначе «как в каталоге». */
  hero?: boolean;
  /** Подписи колонок вместо gradeName (напр. «Лук (классика)»). */
  names?: [string?, string?];
  /** Для окна sgCompareOpen: из чего выбирать вторую вещь (id). Нет — свои грейды + надетое. */
  choices?: string[];
};
/** Короткая шапка «Урон/с +18% · Дальность −20 м · Перезарядка +0.15 с» — для вещи s против o. */
function sumHtml(s: GS, o: GS): string {
  const out: string[] = [];
  const put = (lab: string, d: number, txt: string, goodWhenPos: boolean): void => { if (!d) return; const good = goodWhenPos ? d > 0 : d < 0; out.push(`<span class="${good ? 'g' : 'b'}">${esc(lab)} ${d > 0 ? '+' : '−'}${txt}</span>`); };
  if (s.dps && o.dps) { const p = Math.round((s.dps / o.dps - 1) * 100); put(t('sg.st_dps'), p, Math.abs(p) + '%', true); }
  if (s.fam === 'shield' && o.fam === 'shield') { const p = Math.round((s.def / o.def - 1) * 100); put(t('sg.st_def'), p, Math.abs(p) + '%', true); }
  const ra = isRanged(s) ? s.range : s.reach, rb = isRanged(o) ? o.range : o.reach;
  if (ra != null && rb != null && Math.abs(ra - rb) >= 0.1) put(t(isRanged(s) && isRanged(o) ? 'sg.st_range' : 'sg.st_reach'), ra - rb, r1(Math.abs(ra - rb)) + unitTxt('u_m'), true);
  if (s.fire && o.fire && Math.abs(s.fire - o.fire) >= 0.01) put(t('sg.st_fire'), s.fire - o.fire, Math.abs(s.fire - o.fire).toFixed(2) + unitTxt('u_s'), false);
  return out.join(' · ');
}
/** HTML сравнения двух вещей (две колонки, шкалы, жёлтая разница у той, где хуже). '' — если не грейд/классика. */
export function sgCompareHtml(a: string, b: string, opt: SgCmpOpt = {}): string {
  const ia = sgNorm(a), ib = sgNorm(b); if (!ia || !ib) return '';
  const sa = (opt.stats && opt.stats(ia)) || gs(ia), sb = (opt.stats && opt.stats(ib)) || gs(ib);
  if (!sa || !sb) return '';
  return cmpHtml(sa, sb, opt.names?.[0] || gradeName(ia), opt.names?.[1] || gradeName(ib), ['', ''], { hero: opt.hero });
}
function cmpHtml(sa: GS, sb: GS, na: string, nb: string, tags: [string, string], o: { hero?: boolean; compact?: boolean }): string {
  const fams = [sa.fam, sb.fam];
  const mets = MET.filter((m) => m.get(sa) != null || m.get(sb) != null);
  const col = (s: GS, x: GS, nm: string, tag: string): string => {
    const hands = s.fam === 'shield' ? '' : ' · ' + esc(t(s.hands === 2 ? 'sg.ui_hand2' : 'sg.ui_hand1'));
    return `<div class="sgc-col" style="--gc:${s.color}"><div class="sgc-h">${thHtml(s, 'sm')}<b>${esc(nm)}</b>${tag ? `<span class="sgc-tag">${esc(tag)}</span>` : ''}<span class="sgc-g">${s.grade || ''}</span></div>` +
      mets.map((m) => rowHtml(m, s, x, metMax(m, fams))).join('') +
      (o.compact ? '' : `<div class="sgc-f">${esc(t('sg.st_price'))}: <b>${sgMoney(Number(s.priceCents) || 0)}</b>${hands}</div>`) + '</div>';
  };
  const sum = sumHtml(sa, sb);
  return `<div class="sgc${o.compact ? ' sgc-cmp' : ''}">${sum ? `<div class="sgc-sum">${o.compact ? '' : `<b>${esc(na)}</b> ${esc(t('sg.ui_vs'))} <b>${esc(nb)}</b>: `}${sum}</div>` : ''}` +
    `<div class="sgc-cols">${col(sa, sb, na, tags[0])}${col(sb, sa, nb, tags[1])}</div>` +
    (o.compact ? '' : `<div class="sgc-note">${esc(t(o.hero ? 'sg.ui_cmp_hero' : 'sg.ui_cmp_note'))}</div>`) + '</div>';
}
/** Вещь для renderCompare (договор API-compare.md). st — готовые числа «для вашего героя»; нет — «как в каталоге». */
export type CmpItem = { id: string; name?: string; st?: GS | null; tag?: string };
/**
 * Договор API-compare.md (окно героя): нарисовать сравнение a и b внутри container (innerHTML заменяется).
 * compact — для окна героя (≤ ~200 px высоты: без цены и сноски, итог одной строкой). Не бросает исключений:
 * незнакомый id → «—». CSS вставляется сам (<style id="sgc-css">). Обработчиков снаружи не вешает.
 */
export function renderCompare(container: HTMLElement, a: CmpItem, b: CmpItem, opt: { compact?: boolean } = {}): void {
  try {
    sgCompareCss();
    const ia = sgNorm(a?.id), ib = sgNorm(b?.id);
    const sa = (a?.st as GS | null | undefined) || (ia ? gs(ia) : null), sb = (b?.st as GS | null | undefined) || (ib ? gs(ib) : null);
    if (!sa || !sb) { container.innerHTML = '<div class="sgc"><div class="sgc-note">—</div></div>'; return; }
    container.innerHTML = cmpHtml(sa, sb, a.name || (ia ? gradeName(ia) : '—'), b.name || (ib ? gradeName(ib) : '—'), [a.tag || '', b.tag || ''],
      { compact: !!opt.compact, hero: !!(a.st || b.st) });
    hydrate(container);
  } catch { try { container.innerHTML = '<div class="sgc"><div class="sgc-note">—</div></div>'; } catch { /* */ } }
}
const CMP_CSS = `
.sgc{font:11px/1.25 'Philosopher',Georgia,serif;color:#cdbb94}
.sgc-sum{text-align:center;margin:0 0 5px;font-size:11px;color:#fff6dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sgc-sum .g{color:#9fd46a}.sgc-sum .b{color:#ffd84a}.sgc-sum b{color:#f4dc92;font-weight:400}
.sgc-cols{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sgc-col{min-width:0;border:1px solid rgba(201,162,74,.35);border-top:3px solid var(--gc);border-radius:6px;padding:4px 7px 5px;background:rgba(0,0,0,.28)}
.sgc-h{display:flex;align-items:center;gap:6px;margin-bottom:2px;min-width:0}
.sgc-h b{flex:1;min-width:0;font:13.5px 'Forum',Georgia,serif;color:#fff6dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:400}
.sgc-g{font:800 14px 'Forum',Georgia,serif;color:var(--gc);text-shadow:0 0 6px var(--gc)}
.sgc-r{display:grid;grid-template-columns:minmax(96px,40%) 1fr minmax(54px,auto);align-items:center;gap:5px;min-height:19px}
.sgc-l{display:flex;justify-content:space-between;gap:4px;white-space:nowrap;min-width:0}
.sgc-l span{overflow:hidden;text-overflow:ellipsis}
.sgc-l em{font-style:normal;color:#fff6dc;font-weight:700}
.sgc-bar{position:relative;height:7px;border-radius:4px;background:rgba(255,255,255,.08);overflow:hidden}
.sgc-bar.sgc-nb{background:none}
.sgc-bar i{position:absolute;left:0;top:0;bottom:0;background:var(--gc);border-radius:4px}
.sgc-bar u{position:absolute;top:0;bottom:0;background:#ffd84a;border-radius:0 4px 4px 0;box-shadow:0 0 6px rgba(255,216,74,.75)}
.sgc-d{text-align:right;white-space:nowrap;font-size:10.5px}
.sgc-d b{font-weight:700}.sgc-bad{color:#ffd84a}.sgc-good{color:#9fd46a}
.sgc-na .sgc-l em{color:#7d715a}
.sgc-f{margin-top:3px;font-size:10px;color:#cdbb94;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sgc-f b{color:#f4dc92;font-weight:400}
.sgc-note{margin-top:4px;font-size:9.5px;color:#9c8b6a;text-align:center}
.sgc-tag{font-size:9.5px;color:#9fd46a;white-space:nowrap}
.sgc-cmp{font-size:10px}.sgc-cmp .sgc-sum{font-size:10px;margin-bottom:3px}.sgc-cmp .sgc-cols{gap:5px}
.sgc-cmp .sgc-col{padding:3px 5px}.sgc-cmp .sgc-h b{font-size:12px}.sgc-cmp .sgc-g{font-size:12px}
.sgc-cmp .sgc-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.sgc-cmp .sgc-col{min-width:0}.sgc-cmp .sgc-r{grid-template-columns:minmax(64px,40%) minmax(12px,1fr) auto;gap:3px;min-height:16px}/* SG-BUILD 09.11: подписи не вылезают за окно героя */.sgc-cmp .sgc-bar{height:6px}.sgc-cmp .sgc-d{font-size:9.5px}.sgc-cmp .sgc-l{white-space:normal;align-items:flex-start}.sgc-cmp .sgc-l span{overflow:visible;text-overflow:clip;white-space:normal;line-height:1.05;word-break:break-word}.sgc-cmp .sgc-l em{white-space:nowrap}/* SG-FIX 09.11: подписи в окне героя не обрезаются */
.sg-th{width:40px;height:40px;flex:none;display:flex;align-items:center;justify-content:center;font-size:22px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.09),rgba(0,0,0,.25));border:1px solid var(--gc);overflow:hidden}
.sg-th img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 0 var(--gl,0px) var(--gc))}
.sg-th.big{width:62px;height:62px;font-size:32px}.sg-th.sm{width:26px;height:26px;font-size:14px}
.sgc-ov{position:fixed;inset:0;z-index:10060;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.62);box-sizing:border-box;padding:calc(2px + max(env(safe-area-inset-top,0px),var(--kg-cst,0px),var(--sg-tt,0px))) 0 2px;user-select:none;-webkit-user-select:none}
.sgc-box{position:relative;width:min(836px,98vw);max-height:100%;display:flex;flex-direction:column;padding:6px 10px 6px;border-radius:8px;border:1px solid #c9a24a;background:linear-gradient(180deg,rgba(44,31,17,.98),rgba(19,14,8,.99)),#1c140b;box-shadow:inset 0 0 0 3px rgba(16,11,6,.92),inset 0 0 0 4px rgba(201,162,74,.5);box-sizing:border-box}
.sgc-box *{box-sizing:border-box}.sgc-box button{font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.sgc-top{display:flex;align-items:center;gap:8px;flex:none;margin-bottom:3px}
.sgc-ttl{font:17px 'Forum',Georgia,serif;color:#f1d58a;flex:1}
.sgc-btn{height:28px;min-width:28px;padding:0 8px;border-radius:14px;border:1px solid #c9a24a;background:rgba(0,0,0,.4);color:#f4dc92;font-size:13px}
.sgc-scr{overflow-y:auto;min-height:0;flex:1;touch-action:pan-y}
.sgc-ch{display:flex;gap:4px;align-items:center;flex:none;overflow-x:auto;margin-top:4px;white-space:nowrap;font-size:10.5px;color:#cdbb94;touch-action:pan-x}
.sgc-ch button{flex:none;padding:3px 8px;border-radius:12px;border:1px solid var(--gc);background:rgba(0,0,0,.35);color:#fff6dc;font-size:10.5px}
.sgc-ch button.on{background:var(--gc);color:#140e06}
`;
/** Вставить CSS сравнения (и миниатюр) один раз. */
export function sgCompareCss(): void {
  if (document.getElementById('sgc-css')) return;
  const st = document.createElement('style'); st.id = 'sgc-css'; st.textContent = CMP_CSS; document.head.appendChild(st);
}
let cmpRoot: HTMLElement | null = null;
const CMP: { a: string; b: string; opt: SgCmpOpt } = { a: '', b: '', opt: {} };
function cmpChoices(): string[] {
  const st = sgState(), out: string[] = [];
  const add = (x: string | null | undefined): void => { const n = sgNorm(x); if (n && !out.includes(n)) out.push(n); };
  add(equippedGradeId('w')); add(equippedGradeId('b'));
  for (const k of Object.keys(st.arms || {})) add(k);
  return out;
}
function cmpDraw(): void {
  if (!cmpRoot) return;
  const ch = (CMP.opt.choices && CMP.opt.choices.length ? CMP.opt.choices : cmpChoices()).filter((x) => x !== CMP.a).slice(0, 16);
  const eqW = equippedGradeId('w'), eqB = equippedGradeId('b');
  const chips = ch.map((id) => { const p = SG.sgParse(id) as GS | null; if (!p) return ''; return `<button data-a="cb:${id}" class="${id === CMP.b ? 'on' : ''}" style="--gc:${GC(p.L)}">${SG_KIND_IC[p.kind] || ''} ${esc(p.tag || t('sg.L_E'))}${id === eqW || id === eqB ? ' ✓' : ''}</button>`; }).join('');
  cmpRoot.innerHTML = `<div class="sgc-box" data-a="nop"><div class="sgc-top"><div class="sgc-ttl">⚖ ${esc(t('sg.ui_cmp_title'))}</div><button class="sgc-btn" data-a="cswap">⇄</button><button class="sgc-btn" data-a="cclose">✕</button></div>` +
    `<div class="sgc-scr">${sgCompareHtml(CMP.a, CMP.b, CMP.opt)}</div>` +
    (chips ? `<div class="sgc-ch"><span>${esc(t('sg.ui_cmp_with'))}</span>${chips}</div>` : '') + '</div>';
  hydrate(cmpRoot);
}
/** Окно сравнения поверх всего: a против b; внизу — выбрать другую вторую вещь (свои грейды/надетое). */
export function sgCompareOpen(a: string, b: string, opt: SgCmpOpt = {}): void {
  sgCompareCss();
  const ia = sgNorm(a), ib = sgNorm(b); if (!ia || !ib) return;
  if (!cmpRoot) {
    cmpRoot = document.createElement('div'); cmpRoot.className = 'sgc-ov'; cmpRoot.dataset.a = 'cclose';
    document.body.appendChild(cmpRoot);
    tapDeleg(cmpRoot, (el) => {
      const x = el.dataset.a || '';
      if (x === 'cclose') { cmpRoot!.style.display = 'none'; return; }
      if (x === 'cswap') { const z = CMP.a; CMP.a = CMP.b; CMP.b = z; cmpDraw(); return; }
      if (x.startsWith('cb:')) { CMP.b = x.slice(3); cmpDraw(); }
    });
  }
  CMP.a = ia; CMP.b = ib; CMP.opt = opt;
  cmpDraw();
  cmpRoot.style.display = 'flex';
}
export const sgCompareClose = (): void => { if (cmpRoot) cmpRoot.style.display = 'none'; };

// ═══ Сеты (переиспользуемо: окно героя может вставить sgSetsHtml()) ═══
const pctTxt = (v: number): string => fmtN(Math.round(v * 1000) / 10, 1);
function buffChips(b: GS | null | undefined): string {
  if (!b) return '';
  const out: string[] = [];
  if (b.dmg) out.push(`${t('sg.st_hit')} +${pctTxt(b.dmg)}%`);
  if (b.far) out.push(`${t('sg.st_dps')} (>25 ${t('sg.u_m')}) +${pctTxt(b.far)}%`);
  if (b.acc) out.push(`${t('sg.st_acc')} +${fmtN(b.acc, 1)}%`);
  if (b.crit) out.push(`${t('sg.st_crit')} +${fmtN(b.crit, 1)}%`);
  if (b.range) out.push(`${t('sg.st_range')} +${pctTxt(b.range)}%`);
  if (b.def) out.push(`${t('sg.st_def')} +${pctTxt(b.def)}%`);
  if (b.wear) out.push(`${t('sg.st_hits')} +${pctTxt(b.wear)}%`);
  return out.map((x) => `<span class="sg-chip">${esc(x)}</span>`).join('');
}
/** Карточки всех сетов: состав (✓/✗), что даёт, собрано n/m, какой действует. */
export function sgSetsHtml(opt: { isle?: boolean; mode?: string } = {}): string {
  const as = activeSets(opt) as GS;
  const defs = SG.SETS as unknown as GS[];
  const cards = (as.list as GS[]).map((x) => {
    const def = defs.find((d) => d.id === x.id); if (!def) return '';
    const on = as.active === x.id;
    const parts = (def.need as GS[]).map((n) => { const ok = !(x.missing as string[]).includes(n.k); return `<div class="p ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'} <span>${esc(t(SG.partKey(n.k) as string))}</span></div>`; }).join('');
    const badge = on ? `<span class="sg-badge on">${esc(t('sg.ui_set_on'))}</span>` : x.ok ? `<span class="sg-badge">${esc(t('sg.ui_set_best'))}</span>` : `<span class="sg-badge dim">${esc(t('sg.ui_set_have', { have: x.have, total: x.total }))}</span>`;
    return `<div class="sg-set${on ? ' on' : ''}"><div class="n">${def.hydra ? '🐉' : '⚜️'} <b>${esc(t(SG.setKey(x.id) as string))}</b>${badge}</div>` +
      `<div class="k">${esc(t(def.hydra ? 'sg.ui_set_hydra' : 'sg.ui_set_reg'))}</div>` +
      `<div class="h">${esc(t('sg.ui_set_parts'))}</div>${parts}` +
      `<div class="h">${esc(t('sg.ui_set_gives'))}</div><div class="d">${esc(t('sg.setb_' + x.id))}</div>` +
      (on ? `<div class="sg-chips">${buffChips(as.buff)}</div>` : '') + '</div>';
  }).join('');
  return `<div class="sg-gg sg-sets">${cards}</div><div class="sg-note">${esc(t('sg.ui_set_note'))}</div>`;
}

// ═══ Витрина ═══
type Conf = { txt: string; ok: string; run: () => Promise<void> };
const S = { tab: 'arms', kind: 'sword1h', L: 'E', n: 1, sel: '', cmpA: '', busy: false, conf: null as Conf | null, crownA: 0 };
let root: HTMLElement | null = null;
const SX = { pv: -1, bpL: 'D' };   // ENCH 10.11: просмотр заточки в подробностях (-1 — своя/+0), грейд во вкладке «Чертежи»
// ENCH 10.11: одна вещь на тип и грейд; своя — с её заточкой (id 'g:bow:D+4'), чужая — +0.
/** Своя вещь того же типа и грейда (любая заточка) или null. */
const ownBase = (kind: string, L: string): string | null => { for (const k of Object.keys(sgState().arms || {})) { const q = SG.sgParse(k) as GS | null; if (q && q.kind === kind && q.L === L) return k; } return null; };
const curId = (): string => ownBase(S.kind, S.L) || (SG.sgId(S.kind, S.L, 0) as string);
/** Грейды типа (bow2 — только B, A). */
const kGrades = (k: string): string[] => SG.kindGrades(k) as string[];
/** Подпись грейда: 'D+4' / 'D' / «Без грейда». */
export const sgTag = (id: string): string => { const q = SG.sgParse(id) as GS | null; return q ? (q.tag || t('sg.L_E')) : ''; };
/** Название чертежа: «Чертёж улучшения D +4». */
export const bpName = (L: string, n: number): string => t('sg.bp_name', { L, n: String(n) });
const bpHave = (key: string): number => Number((sgState().sgGoods as GS).bp?.[key]) || 0;
/** ENCH3 11.11: чем точить +N — свой свиток ступени, иначе Свиток заточки (U); key — что уйдёт, have — сколько всего годных. */
// ANYENCH 11.11 (Дрон: «нет никаких грейдов у заточки»): годится любой свиток — свой ступени, Свиток заточки (U), любой другой (как на сервере)
const enScroll = (L: string, N: number): { key: string; have: number; name: string } => { const bp = ((sgState().sgGoods as GS).bp || {}) as Record<string, number>, own = L + N, u = SG.BP_U as string; let have = 0; for (const k of Object.keys(bp)) if ((Number(bp[k]) || 0) > 0 && SG.bpParse(k)) have += Number(bp[k]); return { key: bpHave(own) > 0 ? own : bpHave(u) > 0 ? u : own, have, name: t('sg.bp_u') }; };
/** Полоска заточки: 10 делений, закрашено e. */
const pips = (e: number): string => `<div class="sg-ten">${Array.from({ length: Math.max(SG.E_VIEW as number, e) }, (_, i) => `<i class="${i < e ? 'f' : ''}"></i>`).join('')}</div>`;
/** SG-FIX 09.11: надели/сняли — слот героя и мир (weapons.ts sgHandSync, kingdoms.ts). */
const sgEqEv = (): void => { try { window.dispatchEvent(new CustomEvent('sg:equip', { detail: sgState().armsEq })); } catch { /* */ } };
const bal = (): number => (H && H.crown() ? Number(H.balance?.() || 0) : S.crownA);
/** LAND-SHOP 09.11: хозяин вкладки «Земля» — те же post/toast/подтверждение, что у грейдов. */
const landHost = () => ({ post: (b: Record<string, unknown>) => H!.post(b), toast: (m: string) => H?.toast(m), render: () => render(), ask: (txt: string, ok: string, run: () => Promise<void>) => { S.conf = { txt, ok, run }; render(); }, balance: () => (H && H.crown() ? Number(H.balance?.() || 0) : 0), crown: () => !!H?.crown(), sync: H?.sync });
/** REF-TAB 09.11: хозяин вкладки «Рефералы». */
/** IMK 30.11: хозяин вкладки «🏪 Рынок» торговцев — те же post/toast/подтверждение; ошибки торговца — текстом витрины. */
const imkHost = (): Parameters<typeof imkEnter>[0] => ({ post: (b) => H!.post(MX.mer ? { ...b, mer: MX.mer } : b), toast: (m) => H?.toast(m), render: () => render(),
  ask: (txt, ok, run) => { S.conf = { txt, ok, run }; render(); }, money: sgMoney, sync: (cb) => { if (H && H.sync) H.sync(cb); else cb(); }, err: (r) => errTxt(r), stats: (r) => H?.crfStats?.(r) || [] });
const refHost = () => ({ ce: (op: string) => (H?.ce ? H.ce(op) : Promise.resolve(null)), toast: (m: string) => H?.toast(m), render: () => render(),
  copy: (s: string) => { if (H?.copy) H.copy(s); else void navigator.clipboard?.writeText(s).catch(() => { /* */ }); } });
const slotOf = (id: string): 'w' | 'b' => ((SG.sgParse(id) as GS | null)?.kind === 'shield' ? 'b' : 'w');
const isEq = (id: string): boolean => { const e = sgState().armsEq; return e.w === id || e.b === id; };
const recC = (id: string): number => Number(sgState().arms[id]?.c) || SG.priceCents(id);
/** Что сдать в зачёт при покупке id: своя вещь того же типа с подуровнем ниже (самая старшая). */
function tradeFor(id: string): string {
  const g = SG.sgParse(id) as GS | null; if (!g) return '';
  let best = '', bs = 0;
  for (const k of Object.keys(sgState().arms || {})) { const o = SG.sgParse(k) as GS | null; if (o && o.kind === g.kind && o.s < g.s && o.s > bs) { bs = o.s; best = k; } }
  return best;
}
function errTxt(r: GS | null): string {
  const e = String(r?.error || 'error'), k = 'sg.err_' + e;
  const s = t(k, { need: r?.need != null ? sgMoney(Number(r.need)) : '' });
  return s === k ? e : s;
}
async function op(body: Record<string, unknown>): Promise<GS | null> {
  if (!H || S.busy) return null;
  S.busy = true;
  try {
    const r = await H.post(MX.mer ? { ...body, mer: MX.mer } : body);   // MERCH 10.11: покупка у торговца рядом
    if (r?.me && r.me.crownA != null) S.crownA = Number(r.me.crownA) || 0;
    if (!r?.ok) { haptic('error'); H.toast('⚠️ ' + errTxt(r)); return null; }
    haptic('success');   // APL-UI 27.11: покупка/продажа прошла
    H.onResp?.(r);   // MERCH 10.11
    return r;
  } catch { H.toast('⚠️ ' + t('sg.ui_net')); return null; } finally {
    S.busy = false;
    if (H?.sync && H.crown()) H.sync(() => render());
    render();
  }
}
function keyStat(s: GS): string {
  if (s.fam === 'shield') return `🛡 ${s.def} · ${Math.round(s.block * 100)}%`;
  if (s.fam === 'melee') return `${fmtN(s.dps)}${unitTxt('u_pps')} · ${r1(s.reach)}${unitTxt('u_m')}`;
  return `${r1(s.range)}${unitTxt('u_m')} · ${fmtN(s.dps)}${unitTxt('u_pps')}`;
}
function cardHtml(id: string): string {
  const s = gs(id); if (!s) return '';
  const own = sgOwned(id), eqd = own && isEq(id);
  const tag = eqd ? `<em class="sg-eqd">✓ ${esc(t('sg.ui_eqd'))}</em>` : own ? `<em class="sg-own">${esc(t('sg.ui_own'))}</em>` : `<em class="sg-pr">${sgMoney(s.priceCents)}</em>`;
  return `<div class="sg-card${id === S.sel ? ' sel' : ''}${S.cmpA === id ? ' cmpa' : ''}${s.on ? '' : ' off'}" data-a="sel:${id}" style="--gc:${s.color}">` +
    thHtml(s) + `<div class="sg-ci"><div class="sg-cn">${s.grade ? `<b>${s.grade}</b>` : ''}${esc(t(SG.kindKey(s.kind) as string))}</div><div class="sg-ck">${keyStat(s)}</div>${tag}</div>` +
    `<button class="sg-cb" data-a="cmp:${id}" aria-label="${esc(t('sg.ui_cmp'))}">⚖</button>${own && (s.L !== 'E' || s.e > 0) ? pips(s.e) : ''}</div>`;
}
function detHtml(id0: string): string {
  const g0 = SG.sgParse(id0) as GS | null; if (!g0) return '';
  const own = sgOwned(id0);
  // ENCH 10.11: просмотр заточки +0…+10 (только показ шкал; продаётся +0, точится чертежами)
  const pvE = g0.L !== 'E' && SX.pv >= 0 && SX.pv <= (SG.E_VIEW as number) ? SX.pv : g0.e;   // SCROLL 11.11: до +20
  const id = pvE !== g0.e ? (SG.sgId(g0.kind, g0.L, pvE) as string) : id0;
  const s = gs(id); if (!s) return '';
  const rows = MET.filter((m) => m.get(s) != null).map((m) => rowHtml(m, s, null, metMax(m, [s.fam]))).join('');
  const lad = g0.L === 'E' ? `<div class="sg-note">${esc(t('sg.ui_ng_note'))}</div>`
    : `<div class="sg-pv" style="--gc:${s.color}"><span>${esc(t('sg.ui_pv'))}</span>${Array.from({ length: (SG.E_VIEW as number) + 1 }, (_, n) => `<button data-a="pv:${n}" class="${n === pvE ? 'on' : n < pvE ? 'f' : ''}${own && n === g0.e ? ' own' : ''}">+${n}</button>`).join('')}</div>` +
      (pvE !== g0.e ? `<div class="sg-note sg-pvn">${esc(t('sg.ui_pv_note', { g: s.grade }))}</div>` : '');
  let b = '';
  if (own) {
    const sl = slotOf(id0);
    b += isEq(id0) ? `<button class="sg-b2" data-a="uneq:${sl}">${esc(t('sg.ui_uneq'))}</button>` : `<button class="sg-b1" data-a="eq:${id0}">${esc(t('sg.ui_eq'))}</button>`;
    if (g0.e < (SG.E_MAX as number)) b += `<button class="sg-b1 sg-enb" data-a="en:${id0}">✨ ${esc(t('sg.en_btn'))} ${esc(g0.tag || t('sg.L_E'))} → +${g0.e + 1}</button>`;   // ANYENCH 11.11: и без грейда
    b += `<button class="sg-b2" data-a="rep:${id0}">🔧 ${esc(t('sg.ui_rep'))} · ${sgMoney(SG.repairCents(id0))}</button>`;
  } else if (!s.on) b += `<div class="sg-paused">${esc(t('sg.err_off'))}</div>`;
  else if (sgStopped()) b += `<div class="sg-paused">${esc(t('sg.err_shop_stop'))}</div>`;
  else {
    const tr = tradeFor(id0);
    if (tr) {
      const c = recC(tr);
      b += `<button class="sg-b1" data-a="buy:${id0}" data-tr="${tr}">⬆ ${esc(t('sg.ui_upg'))} · ${sgMoney(SG.tradePay(tr, id0, c))}</button>` +
        `<div class="sg-note">${esc(t('sg.ui_trade_note', { credit: sgMoney(SG.tradeCredit(tr, id0, c)), old: gradeName(tr) }))}</div>` +
        `<button class="sg-b2" data-a="buy:${id0}">${esc(t('sg.ui_buy'))} · ${sgMoney(s.priceCents)}</button>`;
    } else b += `<button class="sg-b1" data-a="buy:${id0}">${esc(t('sg.ui_buy'))} · ${sgMoney(s.priceCents)}</button>`;
  }
  b += `<button class="sg-b2" data-a="cmp:${id}">⚖ ${esc(t('sg.ui_cmp'))}</button>`;
  const hands = s.fam === 'shield' ? '' : esc(t(s.hands === 2 ? 'sg.ui_hand2' : 'sg.ui_hand1'));
  const eng = sgState().arms[id0]?.eng;
  return `<div class="sg-dh" style="--gc:${s.color}">${thHtml(s, 'big')}<div style="min-width:0"><div class="sg-dn">${esc(gradeName(id))}</div><div class="sg-dsub">${hands}</div>${eng ? `<div class="sg-dsub">✒ «${esc(eng)}»</div>` : ''}</div></div>` +
    lad + `<div class="sgc sg-one" style="--gc:${s.color}">${rows}</div><div class="sg-btns">${b}</div>`;
}
/** ENCH 10.11: фильтр грейдов «Без грейда · D · C · B · A» (без подуровней). */
function lettersHtml(cur: string, act: string, list: string[] = SG.GRADES.split('')): string {
  return list.map((L) => `<button data-a="${act}:${L}" class="sg-L${L === 'E' ? ' ng' : ''}${L === cur ? ' on' : ''}" style="--gc:${GC(L)}" title="${esc(t(SG.letterKey(L) as string))}">${L === 'E' ? esc(t('sg.L_E')) : L}</button>`).join('');
}
function armsHtml(): string {
  // ENCH 10.11: выбран грейд — в сетке по одной вещи каждого типа (своя — с её заточкой); слева — типы (быстрый выбор)
  const kinds = (SG.KIND_IDS as string[]).map((k) => { const ok = kGrades(k).includes(S.L); return `<button data-a="${ok ? 'kind:' + k : 'nop'}" class="${k === S.kind ? 'on' : ''}${ok ? '' : ' dis'}"><span>${SG_KIND_IC[k] || ''}</span>${esc(t(SG.kindKey(k) as string))}</button>`; }).join('');
  const cards = (SG.KIND_IDS as string[]).filter((k) => kGrades(k).includes(S.L)).map((k) => cardHtml(ownBase(k, S.L) || (SG.sgId(k, S.L, 0) as string))).join('');
  const eqA = S.cmpA ? equippedGradeId(slotOf(S.cmpA)) : null;
  const pick = S.cmpA ? `<div class="sg-pick"><span>⚖ ${esc(t('sg.ui_cmp_pick', { item: gradeName(S.cmpA) }))}</span>${eqA && eqA !== S.cmpA ? `<button data-a="cmpeq">${esc(t('sg.ui_cmp_eq'))}</button>` : ''}<button data-a="cmpx">✕</button></div>` : '';
  const hint = `<span class="sg-only">${esc(t(S.L === 'E' ? 'sg.ui_ng_hint' : 'sg.ui_gr_hint', { L: S.L }))}</span>`;
  return `<div class="sg-kinds">${kinds}</div><div class="sg-mid"><div class="sg-flt"><div class="sg-Ls">${lettersHtml(S.L, 'L')}</div>${hint}</div>${pick}` +
    `<div class="sg-grid">${cards}</div></div><div class="sg-det">${detHtml(selFix(S.sel) || curId())}</div>`;
}
/** Выбранная вещь после покупки/заточки: своя того же типа и грейда (её id сменился), иначе +0. */
function selFix(id: string): string {
  const p = SG.sgParse(id) as GS | null; if (!p) return '';
  if (sgOwned(p.id)) return p.id;
  return ownBase(p.kind, p.L) || p.base;
}
/** ENCH 10.11: вкладка «Чертежи» — 10 чертежей выбранного грейда (D/C/B/A), шанс, цена, сколько есть, для какой своей вещи нужен. */
function bpHtml(): string {
  const L = 'DCBA'.includes(SX.bpL) ? SX.bpL : 'D', stop = sgStopped();
  const mine = Object.keys(sgState().arms || {}).map((x) => SG.sgParse(x) as GS | null).filter((q): q is GS => !!q && q.L === L && q.e < (SG.E_MAX as number));
  const cards = Array.from({ length: SG.E_VIEW as number }, (_, i) => i + 1).map((n) => {
    const key = L + n, have = bpHave(key), pct = SG.enchChance(n) as number, price = (SG.bpPriceCents(L, n) as number);
    const need = mine.filter((q) => q.e + 1 === n).map((q) => `${SG_KIND_IC[q.kind] || ''} ${esc(t(SG.kindKey(q.kind) as string))} ${q.tag}`);
    return `<div class="sg-gc sg-bpc${need.length ? ' need' : ''}" style="--gc:${GC(L)}"><div class="n"><img class="sg-bpi" src="assets/icons/empire/ench-scroll.webp" alt="" draggable="false"> <span>${esc(bpName(L, n))}</span></div>` +
      `<div class="d"><b class="sg-pct${pct < 100 ? ' risk' : ''}">${esc(t('sg.bp_chance', { p: String(pct) }))}</b> · ${esc(t(pct < 100 ? 'sg.bp_risk' : 'sg.bp_safe'))}</div>` +
      `<div class="d">${esc(t('sg.bp_for', { L, a: String(n - 1), b: String(n) }))}${need.length ? ` · <span class="sg-on">${esc(t('sg.bp_need'))}: ${need.join(', ')}</span>` : ''}</div>` +
      `<div class="row"><span class="sg-have">${esc(t('sg.ui_stock', { n: have }))}</span>${stop ? `<span class="sg-paused sm">${esc(t('sg.err_shop_stop'))}</span>` : `<button class="sg-b1 sm" data-a="bpbuy:${key}">${esc(t('sg.ui_buy'))} · ${sgMoney(price)}</button>`}</div></div>`;
  }).join('');
  return `<div class="sg-list"><div class="sg-flt sg-bpf"><div class="sg-Ls">${lettersHtml(L, 'bL', ['D', 'C', 'B', 'A'])}</div><span class="sg-only">${esc(t('sg.bp_note'))}</span></div>` +
    `<div class="sg-gg sg-bpg">${cards}</div><div class="sg-note">${esc(t('sg.en_note'))}</div></div>`;
}
function mineHtml(): string {
  const ids = Object.keys(sgState().arms || {}).filter((x) => SG.isGradeId(x)).sort((a, b) => ((SG.sgParse(b) as GS).s - (SG.sgParse(a) as GS).s));
  const pick = S.cmpA ? `<div class="sg-pick"><span>⚖ ${esc(t('sg.ui_cmp_pick', { item: gradeName(S.cmpA) }))}</span><button data-a="cmpx">✕</button></div>` : '';
  const sf = selFix(S.sel), sel = ids.includes(sf) ? sf : ids[0] || '';
  const body = ids.length ? `<div class="sg-grid">${ids.map(cardHtml).join('')}</div>` : `<div class="sg-empty">${esc(t('sg.ui_mine_empty'))}</div>`;
  return `<div class="sg-mid">${pick}${body}<div class="sg-note">${esc(t('sg.ui_classic'))}</div></div>${sel ? `<div class="sg-det">${detHtml(sel)}</div>` : ''}`;
}
function goodCard(gid: string): string {
  const st = sgState(), g = (SG.NEW_GOODS as unknown as Record<string, GS>)[gid]; if (!g) return '';
  const w = equippedGradeId('w'), stop = sgStopped();
  const price = (Number(SG.goodPriceC(gid, [w, ...Object.keys(sgState().arms || {})])) || 0) * 100;
  const name = esc(t(SG.goodKey(gid) as string));
  let ic = '', desc = '', row = '';
  const buyBtn = (lab = t('sg.ui_buy')): string => (stop ? `<span class="sg-paused sm">${esc(t('sg.err_shop_stop'))}</span>` : `<button class="sg-b1 sm" data-a="gbuy:${gid}">${esc(lab)} · ${sgMoney(price)}</button>`);
  if (g.type === 'kit' || g.type === 'seal') {
    const n = Number(st.sgGoods.n?.[gid]) || 0;
    ic = g.type === 'kit' ? `<span class="sg-sw" style="background:${GC(g.L)}"></span>🔧` : '🔏';
    desc = esc(t('sg.gb_' + g.type)) + ` · ${esc(t('sg.ui_stock', { n }))}`;
    row = buyBtn() + (n > 0 ? `<button class="sg-b2 sm" data-a="guse:${gid}">${esc(t('sg.ui_use'))}</button>` : '');
  } else if (g.type === 'buff') {
    const until = Number(st.sgGoods.buf?.[gid]) || 0;
    ic = gid === 'sg:quiver' ? '🏹' : gid === 'sg:focus' ? '🔮' : '🪨';
    desc = esc(t('sg.gb_buff')) + (until > Date.now() ? ` · <span class="sg-on">${esc(t('sg.ui_till', { t: new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) }))}</span>` : '');
    row = buyBtn();
  } else if (g.type === 'cos') {
    const own = (st.sgGoods.own || []).includes(gid), on = st.sgGoods.eq?.[g.slot] === gid;
    ic = g.slot === 'flag' ? FLAG_IC[gid.split('-')[1] || ''] || '🚩' : `<span class="sg-sw${g.slot === 'frame' ? ' fr' : ''}" style="--sc:${g.c}"></span>`;
    desc = esc(t('sg.gb_cos'));
    row = !own ? buyBtn() : on ? `<button class="sg-b2 sm" data-a="gun:${g.slot}">✓ ${esc(t('sg.ui_uneq'))}</button>` : `<button class="sg-b1 sm" data-a="gequip:${gid}" data-slot="${g.slot}">${esc(t('sg.ui_eq'))}</button>`;
  } else if (g.type === 'engrave') {
    ic = '✒';
    const can = !!(w && sgOwned(w));
    desc = esc(can ? t('sg.ui_kit_for', { item: gradeName(w!) }) : t('sg.ui_eng_need'));
    row = can ? `<input id="sg-eng" maxlength="24" placeholder="${esc(t('sg.ui_eng_ph'))}" data-a="nop">` + buyBtn() : '';
  }
  return `<div class="sg-gc"><div class="n">${ic} <span>${name}</span></div><div class="d">${desc}</div><div class="row">${row}</div></div>`;
}
function goodsHtml(): string {
  const ids = SG.NEW_GOOD_IDS as string[];
  const sec = (k: string, list: string[]): string => `<div class="sg-sec">${esc(t(k))}</div><div class="sg-gg">${list.map(goodCard).join('')}</div>`;
  const w = equippedGradeId('w');
  return `<div class="sg-list">` +
    (w ? `<div class="sg-note">${esc(t('sg.ui_kit_for', { item: gradeName(w) }))}</div>` : '') +
    sec('sg.ui_g_kits', ids.filter((x) => x.startsWith('sg:kit-') || x === 'sg:seal')) +
    sec('sg.ui_g_buffs', ['sg:quiver', 'sg:focus', 'sg:hone']) +
    sec('sg.ui_g_cos', ids.filter((x) => /^sg:(trail|frame|flag)-/.test(x) || x === 'sg:engrave')) + '</div>';
}
function confHtml(): string {
  if (!S.conf) return '';
  return `<div class="sg-conf" data-a="cno"><div class="sg-cbox" data-a="nop"><div class="sg-ctxt">${S.conf.txt}</div><div class="sg-cbtns"><button class="sg-b1" data-a="cyes">${esc(S.conf.ok)}</button><button class="sg-b2" data-a="cno">${esc(t('sg.ui_cancel'))}</button></div></div></div>`;
}
function render(): void {
  if (!root || root.style.display === 'none') return;
  const keep: Record<string, number> = {};
  for (const c of ['sg-kinds', 'sg-grid', 'sg-det', 'sg-list']) { const el = root.querySelector<HTMLElement>('.' + c); if (el) keep[c] = el.scrollTop; }
  const eng = root.querySelector<HTMLInputElement>('#sg-eng')?.value || '';
  const tabs = (MX.tabs || ['arms', 'bp', 'sets', 'goods', 'mine', 'land', 'refs']).map((k) => `<button data-a="tab:${k}" class="${S.tab === k ? 'on' : ''}">${esc(t('sg.ui_t_' + k))}</button>`).join('');   // ENCH 10.11: + «Чертежи»
  const main = mxPost(mxMain(S.tab) ?? (S.tab === 'sets' ? `<div class="sg-list">${sgSetsHtml()}</div>` : S.tab === 'bp' ? bpHtml() : S.tab === 'goods' ? goodsHtml() : S.tab === 'land' ? landHtml() : S.tab === 'refs' ? refsHtml() : S.tab === 'mine' ? mineHtml() : armsHtml()));   // MERCH 10.11: вкладки торговцев
  root.innerHTML = '<i class="sg-orn tl"></i><i class="sg-orn tr"></i><i class="sg-orn bl"></i><i class="sg-orn br"></i>' +
    `<div class="sg-top"><div class="sg-ttl">${esc(MX.title || t('sg.ui_title'))}</div><div class="sg-tabs">${tabs}</div><div class="sg-bal">${esc(t('sg.ui_bal'))}: <b>${sgMoney(bal())}</b></div><button class="sg-x" data-a="close">✕</button></div>` +
    `<div class="sg-main sg-m-${S.tab}">${main}</div>${confHtml()}`;
  for (const c in keep) { const el = root.querySelector<HTMLElement>('.' + c); if (el) el.scrollTop = keep[c]!; }
  const ei = root.querySelector<HTMLInputElement>('#sg-eng'); if (ei && eng) ei.value = eng;
  hydrate(root);
}
function openCmp(a: string, b: string): void { sgCompareOpen(a, b); }
function askBuy(id: string, tr: string): void {
  if (!H) return;
  const c = tr ? recC(tr) : 0;
  const price = tr ? SG.tradePay(tr, id, c) : SG.priceCents(id);
  const txt = tr
    ? esc(t('sg.ui_conf_upg', { old: gradeName(tr), credit: sgMoney(SG.tradeCredit(tr, id, c)), item: gradeName(id), price: sgMoney(price) }))
    : esc(t('sg.ui_conf_buy', { item: gradeName(id), price: sgMoney(price) }));
  S.conf = { txt, ok: t(tr ? 'sg.ui_upg' : 'sg.ui_buy'), run: async () => {
    const r = await op({ op: 'grade_buy', item: id, ...(tr ? { trade: tr } : {}) });
    if (r) { H?.addOwned?.(id); H?.toast('⚔️ ' + t('sg.ui_done', { item: gradeName(id) })); }
  } };
  render();
}
function askRepair(id: string): void {
  S.conf = { txt: esc(gradeName(id) + ' — ' + t('sg.ui_repair_c', { price: sgMoney(SG.repairCents(id)) })), ok: t('sg.ui_rep'), run: async () => {
    const r = await op({ op: 'grade_repair', id }); if (r) H?.toast('🔧 ' + t('sg.ui_done', { item: gradeName(id) }));
  } };
  render();
}
/** ENCH 10.11: купить чертёж (подтверждение → bp_buy). */
function askBp(key: string): void {
  const b = SG.bpParse(key) as GS | null; if (!b || !H) return;
  const price = SG.bpPriceCents(b.L, b.n) as number;
  S.conf = { txt: esc(t('sg.ui_conf_buy', { item: bpName(b.L, b.n), price: sgMoney(price) })), ok: t('sg.ui_buy'), run: async () => {
    const r = await op({ op: 'bp_buy', bp: key }); if (r) H?.toast('📜 ' + t('sg.ui_done', { item: bpName(b.L, b.n) }));
  } };
  render();
}
function askGood(gid: string): void {
  const w = equippedGradeId('w');
  const name = t(SG.goodKey(gid) as string), price = (Number(SG.goodPriceC(gid, [w, ...Object.keys(sgState().arms || {})])) || 0) * 100;
  let extra: Record<string, unknown> = {};
  if (gid === 'sg:engrave') {
    const text = SG.engraveClean(root?.querySelector<HTMLInputElement>('#sg-eng')?.value || '') as string;
    if (!text || !w) { H?.toast('✒ ' + t('sg.ui_eng_ph')); return; }
    extra = { id: w, text };
  }
  S.conf = { txt: esc(t('sg.ui_conf_buy', { item: name + (extra.text ? ` «${extra.text}»` : ''), price: sgMoney(price) })), ok: t('sg.ui_buy'), run: async () => {
    const r = await op({ op: 'sg_buy', item: gid, ...extra }); if (r) H?.toast('🛒 ' + t('sg.ui_done', { item: name }));
  } };
  render();
}
async function act(el: HTMLElement): Promise<void> {
  const a = el.dataset.a || ''; if (!a || a === 'nop') return;
  const i = a.indexOf(':'), k = i < 0 ? a : a.slice(0, i), v = i < 0 ? '' : a.slice(i + 1);
  if (k === 'mrsell') { mxSell(v); return; }   // MR-BUY 26.11
  if (k === 'mrsellall') { mxSellAll(); return; }   // MR-ALL 26.11
  if (k.startsWith('imk')) { await imkAct(k, v); return; }   // IMK 30.11
  if (k === 'lkbuy' || k === 'hzbuy' || k === 'crbuy' || k === 'arbuy' || k === 'tlbuy') { await mxAsk(k, v); return; }   // TOOLS4 27.11: + tlbuy   // TLR-CRF 26.11: + crbuy   // ARM-CRF 26.11: + arbuy   // MERCH 10.11
  switch (k) {
    case 'close': closeGradeShop(); return;
    case 'tab': S.tab = v; if (v === 'land') landEnter(landHost()); else landLeave(); if (v === 'refs') refsEnter(refHost()); if (v === 'imk') imkEnter(imkHost()); else imkLeave(); break;   // IMK 30.11
    case 'kind': { S.kind = v; if (!kGrades(v).includes(S.L)) S.L = kGrades(v)[0] || 'E'; S.sel = curId(); SX.pv = -1; render(); root?.querySelector<HTMLElement>('.sg-card.sel')?.scrollIntoView({ block: 'nearest' }); return; }
    case 'L': S.L = v; if (!kGrades(S.kind).includes(v)) S.kind = (SG.KIND_IDS as string[]).find((k) => kGrades(k).includes(v)) || S.kind; S.sel = curId(); SX.pv = -1; break;
    case 'pv': SX.pv = Math.max(0, Math.min(SG.E_VIEW as number, Number(v) || 0)); break;   // ENCH 10.11: просмотр заточки
    case 'bL': SX.bpL = v; break;
    case 'bpbuy': askBp(v); return;
    case 'en': sgEnchantOpen(v, { ...H!, onDone: () => { const p = SG.sgParse(EN.id) as GS | null; if (p && S.sel && (SG.sgParse(S.sel) as GS | null)?.base === p.base) S.sel = EN.id; SX.pv = -1; render(); } }); return;
    case 'sel': { S.sel = v; SX.pv = -1; const p = SG.sgParse(v) as GS | null; if (p) { S.kind = p.kind; S.L = p.L; } break; }
    case 'cmp':
      if (!S.cmpA) S.cmpA = v;
      else if (S.cmpA === v) S.cmpA = '';
      else { const a0 = S.cmpA; S.cmpA = ''; render(); openCmp(a0, v); return; }
      break;
    case 'cmpeq': { const e = S.cmpA ? equippedGradeId(slotOf(S.cmpA)) : null; if (e) { const a0 = S.cmpA; S.cmpA = ''; render(); openCmp(a0, e); return; } break; }
    case 'cmpx': S.cmpA = ''; break;
    case 'buy': askBuy(v, el.dataset.tr || ''); return;
    case 'eq': { const e = sgEquipNow(); await op({ op: 'grade_equip', slot: slotOf(v), id: v, skin: e.skin, armor: e.armor }); sgEqEv(); return; }
    case 'uneq': { const e = sgEquipNow(); await op({ op: 'grade_equip', slot: v, id: null, skin: e.skin, armor: e.armor }); sgEqEv(); return; }
    case 'rep': askRepair(v); return;
    case 'gbuy': askGood(v); return;
    case 'guse': {
      let id: string | null = null;
      if (v.startsWith('sg:kit-')) { for (const x of [equippedGradeId('w'), equippedGradeId('b')]) if (x && sgOwned(x) && SG.kitFits(v, x)) { id = x; break; } }
      else id = equippedGradeId('w');
      if (!id || !sgOwned(id)) { H?.toast('⚠️ ' + t('sg.ui_eng_need')); return; }
      const r = await op({ op: 'sg_use', item: v, id }); if (r) H?.toast('🔧 ' + t('sg.ui_done', { item: t(SG.goodKey(v) as string) }));
      return;
    }
    case 'gequip': await op({ op: 'sg_equip', slot: el.dataset.slot, item: v }); return;
    case 'gun': await op({ op: 'sg_equip', slot: v, item: null }); return;
    case 'cyes': { const c = S.conf; S.conf = null; render(); if (c) await c.run(); return; }
    case 'cno': S.conf = null; break;
    default: if (k.startsWith('ld')) await landAct(k, v); else if (k.startsWith('rf')) await refsAct(k, v); return;   // REF-TAB 09.11: rf…   // LAND-SHOP 09.11
  }
  render();
}
// ═══ ENCH 10.11 (Джарвис): окно заточки — из «Моё», карточки вещи в витрине и окна героя (kingdoms.ts) ═══
// Выбрал вещь → видно текущий +N, нужный чертёж, есть ли он, шанс, что будет при неудаче → «Заточить» → подтверждение →
// бросок на сервере (grade_enchant) → результат с анимацией (успех / неудача: вещь остаётся, сгорает чертёж — ENCH2 10.11). Нет чертежа — «Купить чертёж и заточить» (buy: true).
export type SgEnHost = { post: (body: Record<string, unknown>) => Promise<GS>; toast: (s: string) => void; crown?: () => boolean; sync?: (cb: () => void) => void; onDone?: (id?: string) => void; noBuy?: () => string | null; mer?: string; auto?: boolean };   // SCROLL 11.11: auto — из сумки (режим заточки): свиток есть — точить сразу   // MERCH 10.11: noBuy — чертёж продаёт только оружейник рядом
let enRoot: HTMLElement | null = null;
// DUR-ENCH 11.11 (Дрон): точится только целая вещь (прочность 100%); неудача ломает её в 0. Прочность — в мире (window.__kw).
type KwDur = { itemDur?: (m: string | null | undefined, k: 'w' | 's') => number; durBreakItem?: (m: string | null | undefined, k: 'w' | 's') => void };
const kwDur = (): KwDur | null => { try { return (window as unknown as { __kw?: KwDur }).__kw || null; } catch { return null; } };
const enModel = (id: string): string | undefined => (gs(id) as { model?: string } | null)?.model;
const enDur = (id: string): number => { const w = kwDur(); return w?.itemDur ? Math.round(w.itemDur(enModel(id), 'w')) : 100; };
const EN: { id: string; step: 'v' | 'c' | 'b' | 'r'; buy: boolean; res: GS | null; host: SgEnHost | null; busy: boolean } = { id: '', step: 'v', buy: false, res: null, host: null, busy: false };
function enHtml(): string {
  const g = SG.sgParse(EN.id) as GS | null, s = g ? gs(g.id) : null;
  const x = `<button class="sgc-btn" data-a="enx">✕</button>`;
  if (!g || !s) return `<div class="sge-box" data-a="nop"><div class="sgc-top"><div class="sgc-ttl">✨ ${esc(t('sg.en_title'))}</div>${x}</div><div class="sg-note">—</div></div>`;
  const head = `<div class="sge-it" style="--gc:${s.color}">${thHtml(s, 'big')}<div class="sge-nm"><b>${esc(gradeName(g.id))}</b>${pips(g.e)}</div><div class="sge-tag">${esc(g.tag || t('sg.L_E'))}</div></div>`;
  let body = '', btns = '';
  if (EN.step === 'r' && EN.res) {
    const r = EN.res, ok = !!r.win, ng = SG.sgParse(String(r.item)) as GS | null;   // ENCHRESET 11.11: неудача — вещь осталась, заточка +0 (r.reset)
    body = `<div class="sge-res ${ok ? 'win' : 'fail'}">${ok ? '' : '<div class="sge-burn">⚔️↩️</div>'}<div class="sge-big">${ok ? '✨ ' : '💥 '}${esc(ng?.tag || '')}</div><div>${esc(t(ok ? 'sg.en_win' : 'sg.en_broke', { item: gradeName(String(r.item)), p: String(r.chance) }))}</div></div>`;
    btns = (ok && ng && ng.e < (SG.E_MAX as number) ? `<button class="sg-b1" data-a="enagain">✨ ${esc(t('sg.en_again'))}</button>` : '') + `<button class="sg-b2" data-a="enx">${esc(t('sg.ui_close'))}</button>`;
  } else if (EN.step === 'b') {
    body = `<div class="sge-res busy"><div class="sge-ham">⚒</div><div>${esc(t('sg.en_busy'))}</div></div>`;
  } else if (enDur(g.id) < 100) {   // DUR-ENCH 11.11: сначала ремонт
    body = `<div class="sg-note sge-note">${esc(t('sg.en_need_fix', { n: String(Math.max(0, enDur(g.id))) }))}</div>`; btns = `<button class="sg-b2" data-a="enx">${esc(t('sg.ui_close'))}</button>`;
  } else if (g.e >= (SG.E_MAX as number)) {   // ANYENCH 11.11: без грейда тоже точится
    body = `<div class="sg-note sge-note">${esc(t('sg.en_max'))}</div>`; btns = `<button class="sg-b2" data-a="enx">${esc(t('sg.ui_close'))}</button>`;
  } else {
    const N = g.e + 1, sc = enScroll(g.L, N), have = sc.have, pct = SG.enchChance(N) as number, price = SG.bpPriceCents(g.L, N) as number;   // ENCH3: свой свиток или Свиток заточки
    const nx = gs(SG.sgId(g.kind, g.L, N) as string);
    const sum = nx ? sumHtml(nx, s) : '';
    body = `<div class="sge-rows">` +
      `<div><span>${esc(t('sg.en_to'))}</span><b>${esc(g.tag || t('sg.L_E'))} → ${esc(g.L === 'E' ? '' : g.L)}+${N}</b>${sum ? `<em class="sgc-sum">${sum}</em>` : ''}</div>` +
      `<div><span>${esc(t('sg.en_need'))}</span><b>📜 ${esc(sc.name)}</b><em class="${have ? 'ok' : 'no'}">${esc(have ? t('sg.en_have', { n: String(have) }) : t('sg.en_none'))}</em></div>` +
      `<div><span>${esc(t('sg.en_chance'))}</span><b class="sg-pct${pct < 100 ? ' risk' : ''}">${pct}%</b></div>` +
      `<div><span>${esc(t('sg.en_ifail'))}</span><b>${pct >= 100 ? esc(t('sg.en_nofail')) : esc(t('sg.en_breaks'))}</b></div></div>`;
    if (EN.step === 'c') {
      body += `<div class="sge-conf">${esc(t(EN.buy ? 'sg.en_conf_buy' : 'sg.en_conf', { item: gradeName(g.id), g: (g.L === 'E' ? '' : g.L) + '+' + N, bp: sc.name, p: String(pct), price: sgMoney(price) }))}</div>`;
      btns = `<button class="sg-b1" data-a="engo">${esc(t('sg.en_btn'))}</button><button class="sg-b2" data-a="enno">${esc(t('sg.ui_cancel'))}</button>`;
    } else if (have) btns = `<button class="sg-b1" data-a="enask">✨ ${esc(t('sg.en_btn'))}</button><button class="sg-b2" data-a="enx">${esc(t('sg.ui_close'))}</button>`;
    else if (!(price > 0)) btns = `<div class="sg-paused">${esc(t('sg.en_nosc'))}</div><button class="sg-b2" data-a="enx">${esc(t('sg.ui_close'))}</button>`;   // ENCH3: выше +20 свитки не продаются
    else if (sgStopped() || EN.host?.noBuy?.()) btns = `<div class="sg-paused">${esc(EN.host?.noBuy?.() || t('sg.err_shop_stop'))}</div>`;   // MERCH 10.11
    else btns = `<button class="sg-b1" data-a="enbuy">📜 ${esc(t('sg.en_buy_btn', { price: sgMoney(price) }))}</button><button class="sg-b2" data-a="enx">${esc(t('sg.ui_close'))}</button>`;
  }
  return `<div class="sge-box" data-a="nop"><div class="sgc-top"><div class="sgc-ttl">✨ ${esc(t('sg.en_title'))}</div>${x}</div>${head}${body}<div class="sge-btns">${btns}</div>` +
    (EN.step === 'v' ? `<div class="sg-note sge-note">${esc(t('sg.en_note'))}</div>` : '') + '</div>';
}
function enDraw(): void { if (enRoot) { enRoot.innerHTML = enHtml(); hydrate(enRoot); } }
async function enGo(): Promise<void> {
  const h = EN.host; if (!h || EN.busy) return;
  const g = SG.sgParse(EN.id) as GS | null; if (!g) return;
  if (enDur(g.id) < 100) { EN.step = 'v'; enDraw(); h.toast('🔧 ' + t('sg.en_need_fix', { n: String(Math.max(0, enDur(g.id))) })); return; }   // DUR-ENCH 11.11
  EN.busy = true; EN.step = 'b'; enDraw();
  const t0 = performance.now(), fStop = enchFxForge();   // ENCHFX 11.11: удары молота с искрами
  let r: GS | null = null;
  try { r = await h.post({ op: 'grade_enchant', id: g.id, bp: g.L + (g.e + 1), ...(EN.buy ? { buy: true, ...(EN.host?.mer ? { mer: EN.host.mer } : {}) } : {}) }); } catch { r = null; }   // MERCH 10.11: «купить и заточить» — у оружейника
  const wait = 1300 - (performance.now() - t0); if (wait > 0) await new Promise((res) => setTimeout(res, wait));   // анимация молота не короче 1.3 с (ENCHFX: было 0.9)
  fStop(); EN.busy = false;
  if (!r || !r.ok) { EN.step = 'v'; enDraw(); h.toast('⚠️ ' + (r ? errTxt(r) : t('sg.ui_net'))); return; }
  if (!r.win) kwDur()?.durBreakItem?.(enModel(String(r.item)) ?? enModel(g.id), 'w');   // DUR-ENCH 11.11: неудача — прочность 0, нужен ремонт
  EN.res = r; EN.id = String(r.item); EN.step = 'r';   // ENCHRESET: при неудаче id — та же вещь +0
  EN.buy = false; enDraw();
  { const ng = SG.sgParse(EN.id) as GS | null; enchFx(!!r.win, r.win ? (ng?.tag || '+' + (ng?.e ?? '')) : '💥', '', enRoot?.querySelector<HTMLElement>('.sge-box')); }   // ENCHFX 11.11 (Дрон): вспышка и звук удачи/неудачи
  try { window.dispatchEvent(new CustomEvent('sg:equip', { detail: sgState().armsEq })); } catch { /* */ }   // id надетого мог смениться
  if (h.sync && h.crown?.()) h.sync(() => { enDraw(); h.onDone?.(EN.id); });
  h.onDone?.(EN.id);
}
/** Открыть окно заточки вещи id (своей). host — как у витрины (post /nl/act, toast); из окна героя — его sgPost. */
export function sgEnchantOpen(id: string, host?: SgEnHost): void {
  sgCompareCss(); injectCss();
  const h = host || (H as SgEnHost | null); if (!h) return;
  if (!enRoot) {
    enRoot = document.createElement('div'); enRoot.className = 'sgc-ov sge-ov'; enRoot.dataset.a = 'enx';
    document.body.appendChild(enRoot);
    tapDeleg(enRoot, (el) => {
      const a = el.dataset.a || '';
      if (EN.busy && a !== 'nop') return;
      if (a === 'enx') { enRoot!.style.display = 'none'; EN.step = 'v'; EN.res = null; return; }
      if (a === 'enask') { EN.buy = false; EN.step = 'c'; enDraw(); return; }
      if (a === 'enbuy') { EN.buy = true; EN.step = 'c'; enDraw(); return; }
      if (a === 'enno') { EN.step = 'v'; EN.buy = false; enDraw(); return; }
      if (a === 'engo') { void enGo(); return; }
      if (a === 'enagain') { EN.step = 'v'; EN.res = null; enDraw(); }
    });
  }
  EN.id = id; EN.step = 'v'; EN.buy = false; EN.res = null; EN.host = h;
  enchFxPrep();   // ENCHFX 11.11: звуки заранее
  enDraw(); enRoot.style.display = 'flex';
  if (host?.auto) { const g = SG.sgParse(id) as GS | null; if (g && g.e < (SG.E_MAX as number) && enScroll(g.L, g.e + 1).have > 0) void enGo(); }   // SCROLL 11.11: режим заточки из сумки — сразу бросок
}
export const sgEnchantClose = (): void => { if (enRoot) enRoot.style.display = 'none'; };

const SHOP_CSS = `
.sg-full{--sgT:max(env(safe-area-inset-top,0px),var(--kg-cst,0px),var(--sg-tt,0px));position:fixed;inset:0;z-index:10050;display:none;flex-direction:column;background:linear-gradient(180deg,rgba(44,31,17,.97),rgba(19,14,8,.99)),#1c140b;color:#cdbb94;font:11px/1.25 'Philosopher',Georgia,serif;padding:calc(4px + var(--sgT)) max(8px,env(safe-area-inset-right)) 3px max(8px,env(safe-area-inset-left));box-sizing:border-box;user-select:none;-webkit-user-select:none;box-shadow:inset 0 0 0 1px #c9a24a,inset 0 0 0 4px rgba(16,11,6,.92),inset 0 0 0 5px rgba(201,162,74,.5)}
.sg-full *{box-sizing:border-box}
.sg-full button{font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.sg-orn{position:absolute;width:30px;height:30px;background-size:contain;background-repeat:no-repeat;pointer-events:none;opacity:.9}
.sg-orn.tl{left:2px;top:calc(2px + var(--sgT));background-image:url(assets/icons/empire/orn-tl.webp)}.sg-orn.tr{right:2px;top:calc(2px + var(--sgT));background-image:url(assets/icons/empire/orn-tr.webp)}
.sg-orn.bl{left:2px;bottom:2px;background-image:url(assets/icons/empire/orn-bl.webp)}.sg-orn.br{right:2px;bottom:2px;background-image:url(assets/icons/empire/orn-br.webp)}
.sg-top{display:flex;align-items:center;gap:8px;height:36px;flex:none;border-bottom:1px solid rgba(201,162,74,.45);padding:0 22px 3px}
.sg-ttl{font:18px 'Forum',Georgia,serif;color:#f1d58a;white-space:nowrap}
.sg-tabs{display:flex;gap:4px;flex:1;justify-content:center;min-width:0}
.sg-tabs button{padding:4px 12px;border-radius:6px;border:1px solid rgba(201,162,74,.5);background:rgba(0,0,0,.3);color:#e0bd62;font:13px 'Forum',Georgia,serif;white-space:nowrap}
.sg-tabs button.on{background:linear-gradient(180deg,#f4dc92,#c9912e);color:#2a1d05;border-color:#f4dc92}
.sg-bal{white-space:nowrap}.sg-bal b{color:#f4dc92;font-weight:400}
.sg-x{width:30px;height:30px;flex:none;border-radius:50%;border:1px solid #c9a24a;background:rgba(0,0,0,.4);color:#f4dc92;font-size:15px;padding:0}
.sg-main{flex:1;min-height:0;display:flex;gap:7px;padding:5px 4px 0}
.sg-kinds{width:122px;flex:none;overflow-y:auto;display:flex;flex-direction:column;gap:3px;padding-right:2px;touch-action:pan-y}
.sg-kinds button{flex:none;display:flex;align-items:center;gap:5px;text-align:left;padding:3px 6px;border-radius:6px;border:1px solid rgba(201,162,74,.25);background:rgba(0,0,0,.25);color:#fff6dc;font-size:11px;white-space:nowrap;overflow:hidden;min-height:26px}
.sg-kinds button span{width:16px;text-align:center}
.sg-kinds button.on{border-color:#f4dc92;background:rgba(244,220,146,.16);color:#f4dc92}
.sg-mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.sg-flt{display:flex;align-items:center;gap:8px;flex:none}
.sg-Ls{display:flex;gap:3px}
.sg-L{width:30px;height:28px;border-radius:6px;border:1px solid var(--gc);background:rgba(0,0,0,.35);color:var(--gc);font:800 15px 'Forum',Georgia,serif;padding:0}
.sg-L.on{background:var(--gc);color:#140e06;box-shadow:0 0 8px var(--gc)}
.sg-L.dis{opacity:.28}
.sg-lad{display:flex;gap:2px;flex:1;min-width:0;align-items:center}
.sg-ladl{font-size:9.5px;color:#9c8b6a;margin-right:2px;white-space:nowrap}
.sg-lad button{flex:1;min-width:0;height:24px;border-radius:4px;border:1px solid rgba(201,162,74,.3);background:rgba(0,0,0,.3);color:#cdbb94;font-size:10.5px;padding:0}
.sg-lad button.f{border-color:var(--gc);color:#fff6dc}
.sg-lad button.on{background:var(--gc);border-color:var(--gc);color:#140e06;font-weight:800}
.sg-only{font-size:9.5px;color:#b07cff;white-space:nowrap}
.sg-pick{flex:none;display:flex;align-items:center;gap:6px;padding:3px 6px;border:1px dashed #ffd84a;border-radius:6px;color:#ffd84a;font-size:11px}
.sg-pick span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sg-pick button{padding:2px 8px;border-radius:5px;border:1px solid #ffd84a;background:rgba(0,0,0,.3);color:#ffd84a}
.sg-grid{flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(142px,1fr));gap:5px;align-content:start;padding-bottom:6px;touch-action:pan-y}
.sg-card{position:relative;display:flex;gap:6px;align-items:center;padding:5px 26px 9px 6px;border-radius:7px;border:1px solid rgba(201,162,74,.3);border-left:3px solid var(--gc);background:rgba(0,0,0,.28);min-height:60px}
.sg-card.sel{border-color:#f4dc92;border-left-color:var(--gc);box-shadow:inset 0 0 0 1px #f4dc92,0 0 8px rgba(244,220,146,.25)}
.sg-card.cmpa{outline:2px dashed #ffd84a;outline-offset:-2px}
.sg-card.off{opacity:.45}
.sg-ci{min-width:0;flex:1}
.sg-cn{color:#fff6dc;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sg-cn b{color:var(--gc);font:800 14px 'Forum',Georgia,serif;margin-right:4px}
.sg-ck{color:#cdbb94;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sg-ci em{font-style:normal;font-size:10.5px;font-weight:700;white-space:nowrap}
.sg-pr{color:#f4dc92}.sg-own{color:#d5e6a8}.sg-eqd{color:#9fd46a}.sg-on{color:#9fd46a}
.sg-cb{position:absolute;right:3px;top:3px;width:22px;height:22px;border-radius:50%;border:1px solid rgba(255,216,74,.6);background:rgba(0,0,0,.35);color:#ffd84a;font-size:11px;padding:0;line-height:20px}
.sg-ten{position:absolute;left:8px;right:8px;bottom:3px;display:flex;gap:1px}
.sg-ten i{flex:1;height:3px;border-radius:1px;background:rgba(255,255,255,.1)}
.sg-ten i.f{background:var(--gc)}
.sg-det{width:268px;flex:none;overflow-y:auto;border-left:1px solid rgba(201,162,74,.3);padding:0 2px 6px 8px;touch-action:pan-y}
.sg-dh{display:flex;gap:8px;align-items:center;margin-bottom:4px}
.sg-dn{font:15px 'Forum',Georgia,serif;color:#fff6dc}
.sg-dsub{font-size:10px;color:#cdbb94}
.sg-one .sgc-r{grid-template-columns:136px 1fr;min-height:18px}.sg-one .sgc-d{display:none}.sg-one .sgc-l span{font-size:10px}
.sg-btns{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.sg-b1{flex:1 1 100%;padding:6px 8px;border-radius:7px;border:1px solid #f4dc92;background:linear-gradient(180deg,#f4dc92,#c9912e);color:#2a1d05;font-weight:800;font-size:12px}
.sg-b2{flex:1 1 auto;padding:5px 8px;border-radius:7px;border:1px solid #c9a24a;background:rgba(0,0,0,.35);color:#f4dc92;font-size:11.5px;white-space:nowrap}
.sg-b1.sm,.sg-b2.sm{flex:0 1 auto;padding:4px 8px;font-size:11px}
.sg-paused{flex:1 1 100%;text-align:center;padding:6px;border:1px dashed rgba(201,162,74,.5);border-radius:7px;color:#e0bd62}
.sg-paused.sm{flex:0 1 auto;padding:3px 7px;font-size:10px}
.sg-note{font-size:10px;color:#9c8b6a;margin-top:3px}
.sg-empty{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;color:#e0bd62;font:15px 'Forum',Georgia,serif}
.sg-list{flex:1;min-width:0;overflow-y:auto;padding:0 2px 8px;touch-action:pan-y}
.sg-sec{font:13px 'Forum',Georgia,serif;color:#c9a24a;margin:5px 2px 4px}
.sg-sec:before{content:'❧ '}.sg-sec:after{content:' ☙'}
.sg-gg{display:grid;grid-template-columns:repeat(auto-fill,minmax(188px,1fr));gap:5px}
.sg-gc,.sg-set{padding:6px 7px;border-radius:7px;border:1px solid rgba(201,162,74,.3);background:rgba(0,0,0,.28);display:flex;flex-direction:column;gap:3px;min-width:0}
.sg-gc .n,.sg-set .n{color:#fff6dc;font-size:12px;display:flex;align-items:center;gap:5px}
.sg-set .n b{font:14px 'Forum',Georgia,serif;font-weight:400;color:#f4dc92}
.sg-gc .d,.sg-set .d{font-size:10px;color:#cdbb94}
.sg-gc .row{display:flex;gap:4px;align-items:center;flex-wrap:wrap;margin-top:auto}
.sg-sw{width:14px;height:14px;border-radius:50%;flex:none;border:1px solid rgba(255,255,255,.4);background:var(--sc,#888);display:inline-block}
.sg-sw.fr{border-radius:3px;background:none;border:3px solid var(--sc,#888)}
.sg-gc input{flex:1 1 100%;width:100%;padding:4px 6px;border-radius:5px;border:1px solid #c9a24a;background:rgba(0,0,0,.4);color:#fff6dc;font:inherit;user-select:text;-webkit-user-select:text}
.sg-set.on{border-color:#9fd46a;box-shadow:0 0 8px rgba(159,212,106,.35)}
.sg-set .k{font-size:9.5px;color:#9c8b6a}.sg-set .h{font-size:10px;color:#e0bd62;margin-top:2px}
.sg-set .p{display:flex;gap:4px;font-size:10.5px}.sg-set .p.ok{color:#9fd46a}.sg-set .p.no{color:#8a7d64}
.sg-badge{margin-left:auto;font-size:9.5px;padding:1px 6px;border-radius:8px;border:1px solid #e0bd62;color:#e0bd62;white-space:nowrap}
.sg-badge.on{border-color:#9fd46a;color:#140e06;background:#9fd46a}.sg-badge.dim{border-color:rgba(201,162,74,.4);color:#9c8b6a}
.sg-chips{display:flex;flex-wrap:wrap;gap:3px;margin-top:2px}.sg-chip{font-size:10px;padding:1px 6px;border-radius:8px;background:rgba(159,212,106,.15);color:#9fd46a}
.sg-conf{position:absolute;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:2}
.sg-cbox{width:min(440px,92%);padding:12px 14px;border-radius:8px;border:1px solid #c9a24a;background:#1c140b;box-shadow:inset 0 0 0 3px rgba(16,11,6,.92),inset 0 0 0 4px rgba(201,162,74,.5)}
.sg-ctxt{color:#fff6dc;font-size:13px;margin-bottom:10px;text-align:center;line-height:1.35}
.sg-cbtns{display:flex;gap:8px}.sg-cbtns .sg-b1,.sg-cbtns .sg-b2{flex:1 1 0}
@media (max-height:340px){.sg-top{height:32px}.sg-card{min-height:54px}}
/* ENCH 10.11: фильтр грейдов без подуровней, просмотр заточки, вкладка «Чертежи», окно заточки */
.sg-L.ng{width:auto;padding:0 8px;font:13px 'Forum',Georgia,serif}
.sg-kinds button.dis{opacity:.3}
.sg-tabs button{padding:4px 9px}
.sg-pv{display:flex;align-items:center;gap:2px;margin:2px 0 4px;flex-wrap:wrap}
.sg-pv span{font-size:9.5px;color:#9c8b6a;margin-right:2px;white-space:nowrap}
.sg-pv button{flex:1 0 8%;min-width:0;height:22px;border-radius:4px;border:1px solid rgba(201,162,74,.3);background:rgba(0,0,0,.3);color:#cdbb94;font-size:9.5px;padding:0}
.sg-pv button.f{border-color:var(--gc);color:#fff6dc}.sg-pv button.on{background:var(--gc);border-color:var(--gc);color:#140e06;font-weight:800}
.sg-pv button.own{box-shadow:inset 0 -2px 0 #9fd46a}
.sg-pvn{margin:-2px 0 3px;color:#ffd84a}
.sg-enb{background:linear-gradient(180deg,#fff0b0,#e0a530)}
.sg-bpf{margin:2px 0 5px}
.sg-bpg{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}
.sg-bpc{border-left:3px solid var(--gc)}.sg-bpc.need{border-color:#9fd46a;border-left-color:var(--gc);box-shadow:0 0 6px rgba(159,212,106,.3)}
.sg-bpi{filter:drop-shadow(0 0 3px var(--gc));width:22px;height:22px;object-fit:contain;vertical-align:middle}
.sg-pct{color:#9fd46a;font-weight:800}.sg-pct.risk{color:#ffd84a}
.sg-have{font-size:10.5px;color:#fff6dc;margin-right:auto}
.sge-ov{z-index:10070}
.sge-box{position:relative;width:min(520px,96vw);max-height:100%;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding:6px 12px 8px;border-radius:8px;border:1px solid #c9a24a;background:linear-gradient(180deg,rgba(44,31,17,.98),rgba(19,14,8,.99)),#1c140b;box-shadow:inset 0 0 0 3px rgba(16,11,6,.92),inset 0 0 0 4px rgba(201,162,74,.5);box-sizing:border-box;color:#cdbb94;font:11px/1.25 'Philosopher',Georgia,serif;touch-action:pan-y}
.sge-box *{box-sizing:border-box}.sge-box button{font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.sge-it{display:flex;align-items:center;gap:10px;position:relative}
.sge-nm{flex:1;min-width:0}.sge-nm b{display:block;font:15px 'Forum',Georgia,serif;color:#fff6dc;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sge-nm .sg-ten{position:static;margin-top:4px}
.sge-tag{font:800 26px 'Forum',Georgia,serif;color:var(--gc);text-shadow:0 0 10px var(--gc)}
.sge-rows>div{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;padding:2px 0;border-bottom:1px dashed rgba(201,162,74,.2)}
.sge-rows span{width:120px;flex:none;color:#9c8b6a}.sge-rows b{color:#fff6dc;font-weight:700}
.sge-rows em{font-style:normal;font-size:10.5px}.sge-rows em.ok{color:#9fd46a}.sge-rows em.no{color:#ffd84a}.sge-rows em.sgc-sum{margin:0;text-align:left;white-space:normal}
.sge-conf{padding:6px 8px;border:1px dashed #ffd84a;border-radius:6px;color:#fff6dc;font-size:12px;text-align:center}
.sge-btns{display:flex;gap:6px}.sge-btns .sg-b1,.sge-btns .sg-b2{flex:1 1 0}
.sge-note{text-align:center}
.sge-res{text-align:center;padding:8px 4px;border-radius:8px;font-size:12.5px;color:#fff6dc}
.sge-big{font:800 34px 'Forum',Georgia,serif;line-height:1.1}
.sge-res.win{background:radial-gradient(circle,rgba(159,212,106,.25),transparent 70%);animation:sgeWin .9s ease-out}
.sge-res.win .sge-big{color:#c9f59a;text-shadow:0 0 14px #9fd46a,0 0 30px #ffd84a;animation:sgePop .9s cubic-bezier(.2,1.6,.4,1)}
.sge-res.fail{background:radial-gradient(circle,rgba(224,65,58,.25),transparent 70%);animation:sgeShake .6s}
.sge-res.fail .sge-big{color:#ff8a7a;text-shadow:0 0 12px #e0413a}
.sge-burn{font-size:26px;line-height:1;animation:sgeBurn 1s ease-out both}
@keyframes sgeBurn{0%{transform:scale(1);opacity:1;filter:none}60%{transform:scale(1.15) rotate(-6deg);opacity:.9;filter:drop-shadow(0 0 8px #ff6a2a)}100%{transform:scale(.85);opacity:.45;filter:grayscale(.8)}}
.sge-res.busy .sge-ham{font-size:38px;display:inline-block;animation:sgeHam .45s ease-in-out infinite alternate;transform-origin:70% 70%}
@keyframes sgePop{0%{transform:scale(.5);opacity:.4}60%{transform:scale(1.25);opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes sgeWin{0%{box-shadow:0 0 0 rgba(159,212,106,0)}40%{box-shadow:0 0 30px rgba(255,216,74,.7)}100%{box-shadow:0 0 0 rgba(159,212,106,0)}}
@keyframes sgeShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-8px)}40%{transform:translateX(8px)}60%{transform:translateX(-5px)}80%{transform:translateX(5px)}}
@keyframes sgeHam{from{transform:rotate(-35deg)}to{transform:rotate(20deg)}}
/* FIX-TG 09.11: в полном экране Telegram заголовок (не кнопка) — в полосе между его кнопками, вкладкам больше места */
html.sg-tgfs .sg-full .sg-ttl{position:absolute;left:50%;transform:translateX(-50%);top:calc(var(--sg-ts,0px) + max(0px,(var(--sgT) - var(--sg-ts,0px) - 24px) / 2));line-height:24px;pointer-events:none;max-width:calc(100% - 270px);overflow:hidden;text-overflow:ellipsis}
`;
function injectCss(): void {
  sgCompareCss();
  if (document.getElementById('sg-ui-css')) return;
  const st = document.createElement('style'); st.id = 'sg-ui-css'; st.textContent = SHOP_CSS; document.head.appendChild(st);
}
/** Открыть витрину грейдов. Стартует с типа и буквы надетого оружия. */
export function openGradeShop(host: SgHost, start?: { tab?: string; id?: string; mer?: string; tabs?: string[]; title?: string; mine?: boolean }): void {
  H = host; injectCss(); mxStart(start);   // MERCH 10.11: лавка торговца / «Моё»
  if (!root) {
    root = document.createElement('div'); root.className = 'sg-full'; root.id = 'sg-shop';
    document.body.appendChild(root);
    tapDeleg(root, (el) => { void act(el); });
  }
  const p = SG.sgParse(start?.id || equippedGradeId('w') || '') as GS | null;
  if (p) { S.kind = p.kind; S.L = p.L; if (p.L !== 'E') SX.bpL = p.L; }
  S.sel = curId(); SX.pv = -1; S.cmpA = ''; S.conf = null; S.tab = start?.tab || 'arms';
  root.style.display = 'flex';
  if (MX.mer) imkCss();   // IMK-FIT 30.11: у торговцев 4 вкладки — ряд прокручивается с первого кадра
  render();
  if (S.tab === 'land') landEnter(landHost());   // LAND-SHOP 09.11
  if (S.tab === 'refs') refsEnter(refHost());   // REF-TAB 09.11
  if (S.tab === 'imk') imkEnter(imkHost()); else imkLeave();   // IMK 30.11
  if (H.me) void H.me().then((r) => { if (r?.me?.crownA != null) S.crownA = Number(r.me.crownA) || 0; render(); }).catch(() => { /* */ });
  if (H.sync && H.crown()) H.sync(() => render());
}
export function closeGradeShop(): void {
  if (!root) return;
  root.style.display = 'none'; S.cmpA = ''; S.conf = null; landLeave(); imkLeave();   // LAND-SHOP 09.11   // IMK 30.11
  sgCompareClose(); sgEnchantClose();   // ENCH 10.11
  H?.onClose?.();
}
export const gradeShopOpen = (): boolean => !!root && root.style.display !== 'none';
// Для роботов песочницы: window.__sgShop.cmp('g:staff:E1', 'g:crossbow:B4')
(window as unknown as { __sgShop?: unknown }).__sgShop = { cmp: sgCompareOpen, html: sgCompareHtml, render: renderCompare, open: (tab?: string) => { if (H) openGradeShop(H, { tab }); }, close: closeGradeShop, en: (id: string) => sgEnchantOpen(id) };

// ═══ MERCH 10.11 (Джарвис): лавки странствующих торговцев (client/src/merch.ts) и окно «Моё» из окна Героя ═══
// Та же витрина: только вкладки торговца (MX.tabs), к каждой покупке — mer (сервер проверяет, что торговец рядом), без «Надеть»/«Заточить»
// (снаряжение — только в окне Героя). У каждого товара — превью: 3D-снимок модели (H.thumb), картинка, флаг с гербом или цвет.
const MX = { mer: '', tabs: null as string[] | null, title: '', mine: false };
function mxStart(st?: { mer?: string; tabs?: string[]; title?: string; mine?: boolean }): void {
  MX.mer = st?.mer || ''; MX.tabs = st?.tabs || null; MX.title = st?.title || ''; MX.mine = !!st?.mine;
  root?.querySelectorAll<HTMLElement>('.sg-list,.sg-grid,.sg-kinds,.sg-det').forEach((e) => { e.scrollTop = 0; });   // другая лавка — список сначала
  if (!document.getElementById('mr-ui-css')) { const el = document.createElement('style'); el.id = 'mr-ui-css'; el.textContent = MX_CSS; document.head.appendChild(el); }
}
const mxSt = (): GS => { try { return JSON.parse(localStorage.getItem('sg:merch') || 'null') || {}; } catch { return {}; } };
const mxOwned = (id: string): boolean => { try { const a = JSON.parse(localStorage.getItem('surv:owned') || '[]'); if (Array.isArray(a) && a.includes(id)) return true; } catch { /* */ } return ((mxSt().looks || []) as string[]).includes(id); };
const EMP = (k: string): string => `assets/icons/empire/${k}.webp?v=c20261021`;
const mxImg = (src: string, c = ''): string => `<div class="mr-pv"${c ? ` style="--gc:${c}"` : ''}><img src="${src}" alt="" draggable="false" loading="lazy"></div>`;
const mxModel = (m: string, ic: string): string => `<div class="mr-pv"><div class="sg-th mr-th" data-m="${esc(m)}">${ic || '✨'}</div></div>`;
const mxFlag = (c: string, em: string): string => `<div class="mr-pv"><span class="mr-flag" style="--fc:${c}"><i>${em}</i></span></div>`;
function mxCard(pv: string, name: string, desc: string, row: string): string {
  return `<div class="sg-gc mr-gc">${pv}<div class="mr-gi"><div class="n"><span>${esc(name)}</span></div><div class="d">${desc}</div><div class="row">${row}</div></div></div>`;
}
const mxPrice = (k: string): number => Number((mxSt().px || {})[k]) || 0;
const mxBuyBtn = (a: string, price: number): string => (price > 0 ? `<button class="sg-b1 sm" data-a="${a}">${esc(t('sg.ui_buy'))} · ${sgMoney(price)}</button>` : `<span class="sg-paused sm">${esc(t('sg.err_off'))}</span>`);
const mxHave = (): string => `<span class="sg-on">✓ ${esc(t('sg.mr_owned'))}</span>`;
/** Превью нового товара витрины (ремкомплекты, печать, баффы, гравировка, следы, рамки, флаги). */
function mxGoodPv(gid: string): string {
  const g = (SG.NEW_GOODS as unknown as Record<string, GS>)[gid]; if (!g) return '';
  if (g.type === 'kit') return mxImg(EMP('repair'), GC(g.L));
  if (g.type === 'seal') return mxImg(EMP('medal'));
  if (g.type === 'engrave') return mxImg(EMP('hammer'));
  if (g.type === 'buff') return mxImg(EMP(gid === 'sg:quiver' ? 'arrow' : gid === 'sg:focus' ? 'orb' : 'stone'));
  if (g.slot === 'flag') return mxFlag(g.c || '#8a1c1c', FLAG_IC[gid.split('-')[1] || ''] || '⚜️');
  if (g.slot === 'frame') return `<div class="mr-pv"><span class="mr-frame" style="--sc:${g.c}">👤</span></div>`;
  return `<div class="mr-pv"><span class="mr-trail" style="--sc:${g.c}"></span></div>`;
}
function mxGood(gid: string): string {
  const c = goodCard(gid); if (!c) return '';
  return c.replace(/^<div class="sg-gc">/, `<div class="sg-gc mr-gc">${mxGoodPv(gid)}<div class="mr-gi">`).replace(/<\/div>$/, '</div></div>');
}
function mxGoodsHtml(which: string): string {
  const ids = SG.NEW_GOOD_IDS as string[], st = sgState();
  const sec = (k: string, list: string[]): string => (list.length ? `<div class="sg-sec">${esc(t(k))}</div><div class="sg-gg">${list.map(mxGood).join('')}</div>` : '');
  if (which === 'kits') return `<div class="sg-list">` + sec('sg.ui_g_kits', ids.filter((x) => x.startsWith('sg:kit-') || x === 'sg:seal')) + sec('sg.ui_g_buffs', ['sg:quiver', 'sg:focus', 'sg:hone']) + sec('sg.mr_g_eng', ['sg:engrave']) + '</div>';
  if (which === 'cos') return `<div class="sg-list">` + sec('sg.ui_g_cos', ids.filter((x) => /^sg:(trail|frame|flag)-/.test(x))) + '</div>';
  // mygoods (окно «Моё»): только своё — расходники (применить) и знаки (надеть)
  const own = ids.filter((x) => (Number(st.sgGoods.n?.[x]) || 0) > 0 || (st.sgGoods.own || []).includes(x) || (Number(st.sgGoods.buf?.[x]) || 0) > Date.now());
  return `<div class="sg-list">${own.length ? sec('sg.ui_t_mygoods', own) : `<div class="sg-empty">${esc(t('sg.mr_mine_empty'))}</div>`}</div>`;
}
import { craftPut, craftGateAdd, crfSellHook } from './craft';   // MR-BUY 26.11: + crfSellHook
import { flushNow } from './profile-sync';   // BRAIN-0 E8 (07.12.2026): перед продажей торговцу профиль отправляется сразу — сервер сверяет штуку с зеркалом профиля
   // TLR-CRF 26.11   // ARM-CRF 26.11: + craftGateAdd
import { currentLang } from './i18n';
import { vgId, vgTyOf, vgModel, vgName, vgBlurb, vgOn, VG_IC, VG_BODY } from './vgear';   // VGEAR 11.11: «Доспех Странника» у торговцев
const PACK_IDS = ['petskin-stallion', 'petskin-royal', 'petskin-king', 'skin-rider', 'skin-warrior', 'skin-king', 'room-king'];
/** Облики и броня (портниха) / вещи паков (купчиха). Цены — с сервера (таблица GRAM). */
function mxLooksHtml(which: string): string {
  const px = mxSt().px || {};
  const one = (id: string): string => {
    const vt = vgTyOf(id);   // VGEAR 11.11: превью — 3D серой модели (+0), подпись — бонус на +0 и на пределе
    if (vt) return mxCard(mxModel(String(vgModel(vt, 0)), VG_IC[vt]), vgName(vt), esc(vgBlurb(vt)).slice(0, 260), mxOwned(id) ? mxHave() + `<span class="sg-note sm">${esc(t('sg.mr_eq_hero'))}</span>` : mxBuyBtn('lkbuy:' + id, Number(px[id]) || 0));
    const sk = SKINS.find((s) => s.id === id), ar = ARMORS.find((a) => a.id === id), pt = PET_SKINS.find((p) => p.id === id), wp = WEAPONS.find((x) => x.id === id);
    const name = sk ? sk.name : ar ? ar.name : pt ? t(pt.nameKey) : wp ? wp.name : id === 'room-king' ? t('k.rm_king') : id;
    const blurb = sk ? sk.blurb : ar ? ar.blurb : pt ? t(pt.blurbKey) : wp ? wp.className + ' · ' + wp.blurb : id === 'room-king' ? t('k.rm_king_b') : '';
    const pv = id === 'room-king' ? mxImg('assets/armory/room-king-thumb.jpg') : mxModel(String((sk as GS | undefined)?.previewModel || sk?.model || ar?.model || pt?.model || wp?.model || ''), sk?.icon || ar?.icon || pt?.icon || wp?.icon || '✨');
    const row = mxOwned(id) ? mxHave() + `<span class="sg-note sm">${esc(t('sg.mr_eq_hero'))}</span>` : mxBuyBtn('lkbuy:' + id, Number(px[id]) || 0);
    return mxCard(pv, name, esc(blurb).slice(0, 160), row);
  };
  const vgSec = (tys: string[]): string => { const xs = vgOn() ? tys.filter((ty) => px[vgId(ty)] != null) : []; return xs.length ? `<div class="sg-sec">${esc(t('sg.vg_set'))}</div><div class="sg-gg">${xs.map((ty) => one(vgId(ty))).join('')}</div>` : ''; };   // VGEAR 11.11
  if (which === 'wpn') return `<div class="sg-list"><div class="sg-note">${esc(t('sg.mr_wpn_note'))}</div>${vgSec(['scepter', 'staff', 'shield'])}<div class="sg-gg">${WEAPONS.filter((w) => px[w.id] != null && !w.hy && !vgTyOf(w.id)).map((w) => one(w.id)).join('')}</div></div>`;   // VGEAR: новый набор — сверху (и превью рисуются первыми)   // MERCH-ALL
  if (which === 'rare') return `<div class="sg-list"><div class="sg-note">${esc(t('sg.mr_rare_note'))}</div><div class="sg-gg">${PACK_IDS.filter((x) => px[x] != null).map(one).join('')}</div></div>`;
  const skins = SKINS.filter((s) => px[s.id] != null && !PACK_IDS.includes(s.id)).map((s) => s.id);
  const arms = ARMORS.filter((a) => px[a.id] != null && !vgTyOf(a.id)).map((a) => a.id);
  return `<div class="sg-list">${vgSec(VG_BODY)}<div class="sg-sec">${esc(t('sg.mr_g_skins'))}</div><div class="sg-gg">${skins.map(one).join('')}</div>` +
    `<div class="sg-sec">${esc(t('sg.mr_g_armor'))}</div><div class="sg-gg">${arms.map(one).join('')}</div></div>`;
}
const HZ: [string, string, string][] = [['goods', 'wagon', 'wagon'], ['goods', 'cart2', 'cart2'], ['goods', 'cart3', 'cart3'], ['goods', 'banner', 'banner'], ['goods', 'sparrow', 'sparrow'],
  ['dome', 'dome1', 'dome'], ['dome', 'dome2', 'dome'], ['dome', 'dome3', 'dome'], ['twin', 'week', 'twin'], ['twin', 'month', 'twin'], ['twin', 'year', 'twin']];
/** Хозтовары (хозяйственник): повозка и телеги, знамя, воробей, купола, двойник. */
function mxHzHtml(): string {
  const card = ([ty, id, img]: [string, string, string]): string => {
    const key = ty === 'twin' ? 'twin:' + id : 'goods:' + id, price = mxPrice(key);
    const name = ty === 'twin' ? t('k.twin_' + id) : t('k.' + id), blurb = ty === 'twin' ? t('k.twin_' + id + '_blurb') : t('k.' + id + '_blurb');
    const cr = ty === 'goods' && !goodsHas(id) ? H?.cartRes?.(id) : null;   // HZ-GAME 26.11: телеги — золото плюс ресурсы, как в мире
    const row = ty === 'goods' && goodsHas(id) ? mxHave() + `<span class="sg-note sm">${esc(t('sg.mr_hz_slot'))}</span>` : mxBuyBtn(`hzbuy:${ty}:${id}`, price) + (cr?.txt ? `<span class="sg-note sm">${esc(t('sg.mr_hz_res', { r: cr.txt }))}</span>` : '');
    return mxCard(mxImg(EMP(img)), name, esc(blurb).slice(0, 170), row);
  };
  const sec = (k: string, f: (x: [string, string, string]) => boolean): string => `<div class="sg-sec">${esc(t(k))}</div><div class="sg-gg">${HZ.filter(f).map(card).join('')}</div>`;
  return `<div class="sg-list">${sec('sg.mr_g_cart', (x) => /^(wagon|cart)/.test(x[1]))}${sec('sg.mr_g_hz', (x) => x[1] === 'banner' || x[1] === 'sparrow')}${sec('sg.mr_g_dome', (x) => x[0] === 'dome')}${sec('sg.mr_g_twin', (x) => x[0] === 'twin')}</div>`;
}
/** Вкладки торговцев; null — обычная вкладка витрины. */
function mxMain(tab: string): string | null {
  if (tab === 'kits' || tab === 'cos' || tab === 'mygoods') return mxGoodsHtml(tab);
  if (tab === 'looks' || tab === 'rare' || tab === 'wpn') return mxLooksHtml(tab);
  if (tab === 'hz') return mxHzHtml();
  if (tab === 'crf') return mxCrfHtml();   // TLR-CRF 26.11
  if (tab === 'acrf') return mxArmsHtml();   // ARM-CRF 26.11
  if (tab === 'mbuy') return mxSellHtml();   // MR-BUY 26.11
  if (tab === 'tool') return mxToolsHtml();   // TOOLS4 27.11
  if (tab === 'imk') return imkMain();   // IMK 30.11: рынок ✨ эксклюзивов — один на всех торговцев
  return null;
}
/** Лавка: без «Надеть»/«Заточить»/«Применить» (это — в окне Героя); «Моё»: без покупок и ремонта (это — у торговцев). */
function mxPost(html: string): string {
  const cut = (re: RegExp): void => { html = html.replace(re, ''); };
  const B = (acts: string): RegExp => new RegExp(`<button[^>]*data-a="(?:${acts}):[^"]*"[^>]*>[\\s\\S]*?<\\/button>`, 'g');
  if (MX.mer) {
    const own = /data-a="(?:eq|uneq|en):/.test(html);
    html = html.replace(B('gequip|gun'), `<span class="sg-on">✓ ${esc(t('sg.mr_owned'))}</span><span class="sg-note sm">${esc(t('sg.mr_eq_hero'))}</span>`);   // купленный знак — «надеть в окне Героя»
    cut(B('eq|uneq|en|guse'));
    if (own) html = html.replace('<div class="sg-btns">', `<div class="sg-btns"><div class="sg-note">${esc(t('sg.mr_eq_hero'))}</div>`);
  } else if (MX.mine) {
    cut(B('buy|rep|gbuy|bpbuy'));
    cut(/<input id="sg-eng"[^>]*>/g);
    cut(/<span class="sg-paused sm">[^<]*<\/span>/g);
  }
  return html;
}
// TLR-CRF 26.11 (Дрон): портниха Злата продаёт только кольчугу из железа (I сорт Кузницы) и кожаный сет (I сорт Кожевни);
// покупка — look_buy (сервер берёт цену shop:<id>), вещь — плиткой в сумку, как выкованная (craftPut), брать можно сколько угодно
const CRF_SELL: [string, string, string][] = [
  ['lth_cap_1_chn', 'Кольчужный шлем', 'Mail helmet'], ['lth_coat_1_chn', 'Кольчуга', 'Hauberk'], ['lth_shl_1_chn', 'Кольчужные наплечники', 'Mail pauldrons'],
  ['lth_glv_1_chn', 'Кольчужные перчатки', 'Mail gloves'], ['lth_boot_1_chn', 'Кольчужные сапоги', 'Mail boots'],
  ['lth_cap_1_lth', 'Кожаный шлем', 'Leather helmet'], ['lth_coat_1_lth', 'Кожаный доспех', 'Leather armor'], ['lth_shl_1_lth', 'Кожаные наплечники', 'Leather pauldrons'],
  ['lth_glv_1_lth', 'Кожаные перчатки', 'Leather gloves'], ['lth_boot_1_lth', 'Кожаные сапоги', 'Leather boots'],
];
// MR-STATS 26.11 (Дрон: «чтобы были видны все характеристики в продаваемых торговцами вещах»): плашки — те же, что в окне крафта (world.craftStats)
const mxStats = (rid: string, base: string): string => {
  const ru = currentLang() === 'ru', st = H?.crfStats?.(rid) || [];
  return esc(base) + (st.length ? `<div class="mr-st">${[...st, ru ? '🔧 прочность 100%' : '🔧 durability 100%'].map((q) => `<span${q.startsWith('👉') ? ' class="w"' : q.startsWith('🔒') ? ' class="l"' : ''}>${esc(q)}</span>`).join('')}</div>` : '');
};
const crfNm = (id: string): string => { const x = CRF_SELL.find((q) => q[0] === id); return x ? (currentLang() === 'ru' ? x[1] : x[2]) : id; };
function mxCrfHtml(): string {
  const ru = currentLang() === 'ru', px = mxSt().px || {};
  const card = (id: string): string => mxCard(mxImg(`assets/icons/crf/${id}.webp?v=c20261125f`), crfNm(id), mxStats(id, ru ? 'I сорт · кладётся в сумку' : 'Grade I · goes to your bag'), mxBuyBtn('crbuy:' + id, Number(px[id]) || 0));
  const sec = (ttl: string, re: RegExp): string => `<div class="sg-sec">${esc(ttl)}</div><div class="sg-gg">${CRF_SELL.filter((x) => re.test(x[0])).map((x) => card(x[0])).join('')}</div>`;
  return `<div class="sg-list">${sec(ru ? '⛓️ Кольчуга из железа' : '⛓️ Iron mail', /_chn$/)}${sec(ru ? '🧥 Кожа' : '🧥 Leather', /_lth$/)}</div>`;
}
// ARM-CRF 26.11 (Дрон: «у Гордея убери всё, добавь всё оружие, что крафтим в первом металле, коже, дереве; цена — ресурсы с рынка +30%; расходники убери»):
// рецепт I сорта, модель (плитка крафта { id: модель, r: рецепт }), снимок crf/<модель>-<материал>, имя. Покупка — look_buy item 'a:<рецепт>' (цена — arms:<рецепт> на сервере)
const ARMS_SELL: [string, string, string, string, string][] = [
  ['fw_sw1_1', 'sword1h', 'sword-1h-iron', 'Железный одноручный меч', 'Iron one-handed sword'], ['fw_sw2_1', 'csword2h', 'sword-1h-iron', 'Железный двуручный меч', 'Iron two-handed sword'],
  ['club', 'club', 'club-alder', 'Ольховая дубинка', 'Alder club'], ['bow', 'bow', 'bow-forest-alder', 'Ольховый лук', 'Alder bow'],
  ['staff_t1', 'staff', 'staff-alder', 'Ольховый посох', 'Alder staff'], ['crossbow_t1', 'crossbow', 'crossbow-alder', 'Ольховый арбалет', 'Alder crossbow'],
  ['sling_sheep', 'sling', 'sling-sheep', 'Праща из кожи', 'Leather sling'],
];
function mxArmsHtml(): string {
  const ru = currentLang() === 'ru', px = mxSt().px || {};
  const card = (x: [string, string, string, string, string]): string => mxCard(mxImg(`assets/icons/crf/${x[2]}.webp?v=c20261125f`), ru ? x[3] : x[4], mxStats(x[0], ru ? 'I сорт · кладётся в сумку' : 'Grade I · goes to your bag'), mxBuyBtn('arbuy:' + x[0], Number(px['a:' + x[0]]) || 0));
  const sec = (ttl: string, ids: string[]): string => `<div class="sg-sec">${esc(ttl)}</div><div class="sg-gg">${ARMS_SELL.filter((x) => ids.includes(x[0])).map(card).join('')}</div>`;
  return `<div class="sg-list">${sec(ru ? '⚒️ Железо (Кузница)' : '⚒️ Iron (Forge)', ['fw_sw1_1', 'fw_sw2_1'])}${sec(ru ? '🪚 Ольха (Мастерская)' : '🪚 Alder (Workshop)', ['club', 'bow', 'staff_t1', 'crossbow_t1'])}${sec(ru ? '🧵 Кожа (Кожевня)' : '🧵 Leather (Tannery)', ['sling_sheep'])}</div>`;
}
// TOOLS4 27.11 (Дрон: «всем продавцам с повозкой — в продажу инструменты добычи, самые первые, по себестоимости +30%»): I сорт (железо + ольха),
// плитка крафта { id: модель, r: рецепт }. Покупка — look_buy item 't:<рецепт>' у торговца рядом (цена — tool:<рецепт> на сервере, px['t:<рецепт>'])
const TOOLS_SELL: [string, string, string, string][] = [
  ['tl_axe_1', 'tool-axe', 'Железный топор дровосека', 'Iron woodcutter axe'], ['tl_pick_1', 'tool-pickaxe', 'Железная кирка', 'Iron pickaxe'], ['tl_sick_1', 'tool-sickle', 'Железный серп', 'Iron sickle'],
];
function mxToolsHtml(): string {
  const ru = currentLang() === 'ru', px = mxSt().px || {};
  const card = (x: [string, string, string, string]): string => mxCard(mxImg(`assets/icons/crf/${x[1]}-iron.webp?v=c20261127t`), ru ? x[2] : x[3], mxStats(x[0], ru ? 'железо и ольха · кладётся в сумку' : 'iron and alder · goes to your bag'), mxBuyBtn('tlbuy:' + x[0], Number(px['t:' + x[0]]) || 0));
  return `<div class="sg-list"><div class="sg-note">${esc(ru ? 'Инструменты добычи: с ними дерево, камень и урожай добываются в разы быстрее, чем руками. Сорта II–IV куются в Кузнице.' : 'Gathering tools: wood, stone and crops come much faster than by hand. Grades II–IV are forged in the Forge.')}</div><div class="sg-gg">${TOOLS_SELL.map(card).join('')}</div></div>`;
}
// MR-BUY 26.11 (Дрон: «торговцы скупают всё скрафченное, что есть в сумке, у чего 100% прочности, за 30% себестоимости»): цена — px['s:<рецепт>'] с сервера
const MR_BUY_CAP = 30000;   // MR-CAP 27.11: = MERCH_BUY_DAY сервера (sg-merch.mjs), только для подсказки игроку
function mxSellHtml(): string {
  const ru = currentLang() === 'ru', L = (crfSellHook.list?.() || []).filter((x) => !x.worn && x.dur >= 100);   // MR-HIDE 26.11 (Дрон): надетое и с прочностью ниже 100% торговец не видит
  const head = `<div class="sg-note">${esc(ru ? 'Скупаю всё, что ты скрафтил: только из сумки и только с прочностью 100%. Плачу 30% себестоимости (ресурсы рецепта по ценам рынка).' : 'I buy anything you crafted: from your bag, at 100% durability only. I pay 30% of its cost (recipe resources at market prices).')}</div>`
    + `<div class="sg-note">⚠️ ${esc(ru ? 'Потолок скупки:' : 'Buyback cap:')} <b>${sgMoney(MR_BUY_CAP)}</b> ${esc(ru ? 'в сутки на игрока (сброс в 00:00 МСК). Сверх потолка торговцы не купят до завтра.' : 'per player per day (resets 00:00 MSK). Over the cap merchants will not buy until tomorrow.')}</div>`;   // MR-CAP 27.11 (Дрон: «уведомление, что есть потолок скупки 30000 золота»)
  if (!L.length) return `<div class="sg-list">${head}<div class="sg-note">${esc(ru ? 'В сумке нет скрафченных вещей, которые не надеты и целы (прочность 100%).' : 'No crafted items in your bag that are unworn and intact (100% durability).')}</div></div>`;
  const card = (x: (typeof L)[number]): string => {
    const pr = mxPrice('s:' + x.r), why = x.worn ? (ru ? 'Надета — сначала сними' : 'Worn — take it off first') : x.dur < 100 ? (ru ? `Прочность ${x.dur}% — беру только целые` : `Durability ${x.dur}% — only intact items`) : !(pr > 0) ? (ru ? 'Это не скупаю' : 'I do not buy this') : '';
    const row = why ? `<span class="sg-paused sm">${esc(why)}</span>` : `<button class="sg-b1 sm" data-a="mrsell:${esc(x.u)}">${esc(ru ? 'Продать' : 'Sell')} · ${sgMoney(pr)}</button>`;
    return mxCard(`<div class="mr-pv">${x.ico}</div>`, x.name + (x.ex ? ` +${x.ex}%` : ''), esc(ru ? `🔧 прочность ${x.dur}%` : `🔧 durability ${x.dur}%`), row);
  };
  const ok = L.filter((x) => !x.worn && x.dur >= 100 && mxPrice('s:' + x.r) > 0);
  const all = ok.length ? `<div class="sg-btns"><button class="sg-b1" data-a="mrsellall">${esc(ru ? `💰 Продать всё (${ok.length})` : `💰 Sell all (${ok.length})`)} · ${sgMoney(ok.reduce((a, x) => a + mxPrice('s:' + x.r), 0))}</button></div>` : '';   // MR-ALL 26.11 (Дрон)
  return `<div class="sg-list">${head}${all}<div class="sg-gg">${[...ok, ...L.filter((x) => !ok.includes(x))].map(card).join('')}</div></div>`;
}
function mxSell(u: string): void {
  const ru = currentLang() === 'ru', x = (crfSellHook.list?.() || []).find((q) => q.u === u); if (!x) return;
  const pr = mxPrice('s:' + x.r); if (!(pr > 0) || x.worn || x.dur < 100) return;
  S.conf = { txt: esc(ru ? `Продать «${x.name}» торговцу за ${sgMoney(pr)}?` : `Sell "${x.name}" to the merchant for ${sgMoney(pr)}?`), ok: ru ? 'Продать' : 'Sell', run: async () => {
    const y = (crfSellHook.list?.() || []).find((q) => q.u === u); if (!y || y.worn || y.dur < 100) return;   // пока думал — надел или выбросил
    if (!(await flushNow())) { await new Promise((r) => setTimeout(r, 1500)); await flushNow(); }   // BRAIN-0 E8: зеркало профиля на сервере — оттуда сервер видит сумку
    const r = await op({ op: 'merch_sell', u, r: y.r, dur: y.dur }); if (!r) return;
    const e = crfSellHook.take?.(u) ?? 'x';
    H?.toast(e ? '⚠️ ' + (ru ? 'Золото пришло, но вещь не убралась из сумки — перезайди' : 'Paid, but the item stayed in the bag — re-enter') : '💰 ' + (ru ? `Продано: ${y.name} · +${sgMoney(Number(r.gold) || pr)}` : `Sold: ${y.name} · +${sgMoney(Number(r.gold) || pr)}`));
    render();
  } };
  render();
}
// MR-ALL 26.11 (Дрон: «добавь торговцам кнопку скупить всё, что он может скупить из сумки»): по одной штуке тем же merch_sell (ключ повтора 'mbuy:<u>'),
// до первой ошибки (потолок в сутки, торговец ушёл) — ошибку покажет op()
function mxSellAll(): void {
  const ru = currentLang() === 'ru';
  const okL = (): ReturnType<NonNullable<typeof crfSellHook.list>> => (crfSellHook.list?.() || []).filter((x) => !x.worn && x.dur >= 100 && mxPrice('s:' + x.r) > 0);
  const L0 = okL(); if (!L0.length) return;
  const sum = L0.reduce((a, x) => a + mxPrice('s:' + x.r), 0);
  const capW = sum > MR_BUY_CAP ? (ru ? `\n⚠️ Потолок скупки ${sgMoney(MR_BUY_CAP)} в сутки: всё сверх него торговец не купит до завтра.` : `\n⚠️ Buyback cap is ${sgMoney(MR_BUY_CAP)} per day: the rest will not be bought until tomorrow.`) : '';   // MR-CAP 27.11
  S.conf = { txt: esc((ru ? `Продать торговцу все вещи из сумки, которые он скупает (${L0.length} шт.), за ${sgMoney(sum)}?` : `Sell all ${L0.length} items the merchant buys for ${sgMoney(sum)}?`) + capW), ok: ru ? 'Продать всё' : 'Sell all', run: async () => {
    const want = new Set(L0.map((x) => x.u));
    let n = 0, g = 0, bad = 0;
    await flushNow();   // BRAIN-0 E8: зеркало профиля на сервере — оттуда сервер видит сумку
    for (const y of okL().filter((x) => want.has(x.u))) {   // пока думал — надел или выбросил: такие пропускаем
      const r = await op({ op: 'merch_sell', u: y.u, r: y.r, dur: y.dur }); if (!r) break;
      if (crfSellHook.take?.(y.u) ?? 'x') bad++;
      n++; g += Number(r.gold) || 0;
    }
    if (n) H?.toast('💰 ' + (ru ? `Продано: ${n} шт. · +${sgMoney(g)}` : `Sold: ${n} · +${sgMoney(g)}`) + (bad ? ' ⚠️ ' + (ru ? 'часть вещей не убралась из сумки — перезайди' : 'some items stayed in the bag — re-enter') : ''));
    render();
  } };
  render();
}
async function mxAsk(k: string, v: string): Promise<void> {
  if (!H) return;
  if (k === 'tlbuy') {   // TOOLS4 27.11: как arbuy — плитка в сумку после ok сервера
    const x = TOOLS_SELL.find((q) => q[0] === v); if (!x) return;
    const name = currentLang() === 'ru' ? x[2] : x[3], price = mxPrice('t:' + v), ck = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    S.conf = { txt: esc(t('sg.ui_conf_buy', { item: name, price: sgMoney(price) })), ok: t('sg.ui_buy'), run: async () => {
      const r = await op({ op: 'look_buy', item: 't:' + v, ck }); if (!r || !r.crf) return;
      let own = false; try { const a = JSON.parse(localStorage.getItem('surv:owned') || '[]'); own = Array.isArray(a) && a.includes(x[1]); } catch { /* */ }
      craftPut({ id: x[1], r: x[0] });
      if (!own) { craftGateAdd(x[1]); H?.addOwned?.(x[1]); }
      H?.toast('⛏️ ' + t('sg.ui_done', { item: name }));
    } };
    render(); return;
  }
  if (k === 'arbuy') {   // ARM-CRF 26.11
    const x = ARMS_SELL.find((q) => q[0] === v); if (!x) return;
    const name = currentLang() === 'ru' ? x[3] : x[4], price = mxPrice('a:' + v), ck = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    S.conf = { txt: esc(t('sg.ui_conf_buy', { item: name, price: sgMoney(price) })), ok: t('sg.ui_buy'), run: async () => {
      const r = await op({ op: 'look_buy', item: 'a:' + v, ck }); if (!r || !r.crf) return;
      let own = false; try { const a = JSON.parse(localStorage.getItem('surv:owned') || '[]'); own = Array.isArray(a) && a.includes(x[1]); } catch { /* */ }
      craftPut(x[0] !== x[1] ? { id: x[1], r: x[0] } : { id: x[1] });   // как выковал сам: плитка в сумку
      if (!own) { craftGateAdd(x[1]); H?.addOwned?.(x[1]); }   // WPN-PCT: как onCraftGive / подбор выкованного (kingdoms.ts)
      H?.toast('⚔️ ' + t('sg.ui_done', { item: name }));
    } };
    render(); return;
  }
  if (k === 'crbuy') {
    const name = crfNm(v), price = mxPrice(v), ck = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    S.conf = { txt: esc(t('sg.ui_conf_buy', { item: name, price: sgMoney(price) })), ok: t('sg.ui_buy'), run: async () => {
      const r = await op({ op: 'look_buy', item: v, ck }); if (r && r.crf) { craftPut({ id: v }); H?.toast('🧵 ' + t('sg.ui_done', { item: name })); }
    } };
    render(); return;
  }
  if (k === 'lkbuy') {
    const sk = SKINS.find((s) => s.id === v), ar = ARMORS.find((a) => a.id === v), pt = PET_SKINS.find((p) => p.id === v), wp = WEAPONS.find((x) => x.id === v);
    const name = vgTyOf(v) ? vgName(vgTyOf(v)) : sk ? sk.name : ar ? ar.name : pt ? t(pt.nameKey) : wp ? wp.name : v === 'room-king' ? t('k.rm_king') : v, price = mxPrice(v);   // VGEAR 11.11
    S.conf = { txt: esc(t('sg.ui_conf_buy', { item: name, price: sgMoney(price) })), ok: t('sg.ui_buy'), run: async () => {
      const r = await op({ op: 'look_buy', item: v }); if (r) { H?.addOwned?.(v); H?.toast('🧵 ' + t('sg.ui_done', { item: name })); }
    } };
  } else {
    const [ty, id] = v.split(':') as [string, string];
    const name = ty === 'twin' ? t('k.twin_' + id) : t('k.' + id), price = mxPrice((ty === 'twin' ? 'twin:' : 'goods:') + id);
    const body = ty === 'twin' ? { op: 'twin_buy', term: id } : { op: ty === 'dome' ? 'dome_buy' : 'goods_buy', item: id };
    const cr = ty === 'goods' ? H?.cartRes?.(id) : null;   // HZ-GAME 26.11: ресурсы телеги — со склада участка, по закону ресурсов; сервер не продал — вернуть
    if (cr?.lack) { H?.toast('📦 ' + t('sg.mr_hz_lack', { r: cr.lack })); return; }
    S.conf = { txt: esc(t('sg.ui_conf_buy', { item: name, price: sgMoney(price) + (cr?.txt ? ' + ' + cr.txt : '') })), ok: t('sg.ui_buy'), run: async () => {
      if (cr && !cr.take()) { H?.toast('📦 ' + t('sg.mr_hz_lack', { r: cr.txt })); return; }
      const r = await op(body); if (r) { if (Array.isArray(r.me?.goods)) setGoodsCache(r.me.goods); H?.toast('🛒 ' + t('sg.ui_done', { item: name })); } else cr?.back();
    } };
  }
  render();
}
const MX_CSS = `
.sg-full .mr-gc{display:flex;gap:8px;align-items:stretch}
.sg-full .mr-gi{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.sg-full .mr-st{display:flex;flex-wrap:wrap;gap:3px;margin-top:3px}
.sg-full .mr-st span{font-size:10.5px;line-height:1.3;padding:1px 6px;border-radius:7px;background:rgba(255,226,160,.12);color:#f3e6c4}
.sg-full .mr-st span.w{background:rgba(120,170,255,.18);color:#bcd4ff}
.sg-full .mr-st span.l{background:rgba(255,120,100,.18);color:#ffa898}
.sg-full .mr-pv{flex:0 0 58px;width:58px;height:58px;border-radius:8px;border:1px solid var(--gc,rgba(201,162,74,.55));background:radial-gradient(circle at 50% 40%,rgba(255,226,160,.16),rgba(0,0,0,.35));display:flex;align-items:center;justify-content:center;overflow:hidden}
.sg-full .mr-pv>img{width:100%;height:100%;object-fit:contain}
.sg-full .mr-pv .mr-th{width:100%;height:100%;border:0;background:none;font-size:26px;display:flex;align-items:center;justify-content:center;animation:mrSpin 6s ease-in-out infinite alternate}
.sg-full .mr-pv .mr-th img{width:100%;height:100%;object-fit:contain}
@keyframes mrSpin{from{transform:perspective(200px) rotateY(-28deg)}to{transform:perspective(200px) rotateY(28deg)}}
.sg-full .mr-flag{position:relative;width:40px;height:28px;margin-left:8px;background:linear-gradient(90deg,var(--fc),color-mix(in srgb,var(--fc) 70%,#000));clip-path:polygon(0 0,100% 6%,92% 50%,100% 94%,0 100%);display:flex;align-items:center;justify-content:center;animation:mrWave 1.6s ease-in-out infinite alternate;box-shadow:inset 0 0 0 2px rgba(255,215,120,.6)}
.sg-full .mr-flag::before{content:'';position:absolute;left:-6px;top:-8px;width:3px;height:52px;background:#7a5a2a;border-radius:2px}
.sg-full .mr-flag i{font-style:normal;font-size:16px;filter:drop-shadow(0 1px 1px #000)}
@keyframes mrWave{from{transform:skewY(-3deg)}to{transform:skewY(3deg)}}
.sg-full .mr-trail{width:46px;height:12px;border-radius:6px;background:linear-gradient(90deg,transparent,var(--sc));box-shadow:0 0 10px var(--sc)}
.sg-full .mr-frame{width:40px;height:40px;border-radius:50%;border:3px solid var(--sc);box-shadow:0 0 8px var(--sc);display:flex;align-items:center;justify-content:center;font-size:20px}
.sg-full .sg-note.sm{font-size:10px;margin:0}
`;

// ═══ MERCH2 10.11 (Олег: «сеты — в раздел Герой»): каталог сетов для подрежима окна Героя (kingdoms.ts renderSets) ═══
// Состав (✓ есть / ✗ нет), бонус, собрано n/m, какой действует; у недостающей вещи — кто её продаёт (без покупки из окна Героя).
/** Витрина: базовые стили sg-* (для встраивания её частей в другие окна — «Земля» веера). */
export function sgUiCss(): void {
  injectCss();
  for (const [id, css] of [['mr-ui-css', MX_CSS], ['mr2-ui-css', MX2_CSS]] as const) if (!document.getElementById(id)) { const el = document.createElement('style'); el.id = id; el.textContent = css; document.head.appendChild(el); }
}
export function sgSetsMerchHtml(): string {
  sgUiCss();
  const as = activeSets({}) as GS, defs = SG.SETS as unknown as GS[], ch = (mxSt().ch || {}) as GS;
  const who = (k: string): string => {
    if (k.startsWith('hy:')) return t('sg.mr_hy_part');
    const m = /^(w|b):/.test(k) ? 'arms' : 'tailor';
    return t('sg.mr_sells', { who: t('sg.mr_' + m + '_nm') }) + (ch[m] ? ' · 📜' : '');
  };
  const cards = (as.list as GS[]).map((x) => {
    const def = defs.find((d) => d.id === x.id); if (!def) return '';
    const on = as.active === x.id;
    const parts = (def.need as GS[]).map((n) => { const ok = !(x.missing as string[]).includes(n.k); return `<div class="p ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'} <span>${esc(t(SG.partKey(n.k) as string))}</span>${ok ? '' : `<em class="mr-sell">🛒 ${esc(who(String(n.k)))}</em>`}</div>`; }).join('');
    const badge = on ? `<span class="sg-badge on">${esc(t('sg.ui_set_on'))}</span>` : x.ok ? `<span class="sg-badge">${esc(t('sg.ui_set_best'))}</span>` : `<span class="sg-badge dim">${esc(t('sg.ui_set_have', { have: x.have, total: x.total }))}</span>`;
    return `<div class="sg-set${on ? ' on' : ''}"><div class="n">${def.hydra ? '🐉' : '⚜️'} <b>${esc(t(SG.setKey(x.id) as string))}</b>${badge}</div>` +
      `<div class="k">${esc(t(def.hydra ? 'sg.ui_set_hydra' : 'sg.ui_set_reg'))}</div><div class="h">${esc(t('sg.ui_set_parts'))}</div>${parts}` +
      `<div class="h">${esc(t('sg.ui_set_gives'))}</div><div class="d">${esc(t('sg.setb_' + x.id))}</div>` + (on ? `<div class="sg-chips">${buffChips(as.buff)}</div>` : '') + '</div>';
  }).join('');
  return `<div class="sg-note mr-snote">${esc(t('sg.mr_sets_note'))}</div><div class="sg-gg sg-sets mr-sets">${cards}</div><div class="sg-note">${esc(t('sg.ui_set_note'))}</div>`;
}
const MX2_CSS = `
.mr-sets .p{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px}
.mr-sell{font-style:normal;font-size:9.5px;color:#e0bd62;border:1px solid rgba(224,189,98,.35);border-radius:5px;padding:0 5px}
#kg-hero .hf-sets .sg-list{flex:1;min-height:0;overflow-y:auto;touch-action:pan-y;padding:0 2px 8px}
#kg-hero .hf-sets .sg-gg{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px}
#nl-root .nl-ld.sg-full{position:relative;inset:auto;z-index:auto;display:flex;flex-direction:column;height:min(64vh,300px);min-height:220px;padding:4px 0 0;box-shadow:none;background:none}
#nl-root .nl-ld .sg-main{flex:1;min-height:0}
#nl-root .nl-ld .sg-conf{position:absolute}
`;
