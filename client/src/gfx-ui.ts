// Claude 31.10.2026: окно «Графика и батарея» (⚙️ → Настройки) и кнопки режима в меню шестерёнки. Логика и хранение — environment/gfx-prefs.ts.
import { t, currentLang } from './i18n';
import { eff, loadPrefs, patchPrefs, setPreset, ultraAllowed, type Preset, type Prefs } from './environment/gfx-prefs';
import { gpuOptVisible, gpuFails, gpuLastFail, gpuSetOn } from './environment/webgpu-opt';   // APL-GPU 27.11

const PRESETS: Array<[string, Preset, string]> = [['q9', 'auto', 'k.pf_auto'], ['q0', 'eco', 'k.pf_eco_s'], ['q1', 'mid', 'k.pf_mid'], ['q2', 'high', 'k.pf_high']];

/** Короткие кнопки режима в меню шестерёнки (data-g = q9 авто, q0 экономия, q1 средне, q2 высоко, q3 ультра). */
export function gfxGearBtns(): string {
  const cur = loadPrefs().p;
  const items = PRESETS.slice();
  if (ultraAllowed()) items.push(['q3', 'ultra', 'k.pf_ultra']);
  return items.map(([g, p, k]) => `<button class="kg-gm-item kg-gm-qb${cur === p ? ' on' : ''}" data-g="${g}" type="button">${t(k)}</button>`).join('');
}

const SQTAG_KEY = 'surv:kw-sqtag-v1';   // SQTAG-OFF 05.12 (Дрон): табличка над своим складом — '0' скрыта
let sqTagC: boolean | null = null;
/** SQTAG-OFF 05.12: показывать ли табличку над своим складом (по умолчанию да). */
export function sqTagOn(): boolean {
  if (sqTagC === null) { try { sqTagC = localStorage.getItem(SQTAG_KEY) !== '0'; } catch { sqTagC = true; } }
  return sqTagC;
}

const RESTAG_KEY = 'surv:kw-restag-v1';   // RES-TAG 16.12 (Дрон): подписи сортов над деревьями Лабии и жилами Понтоласа — '0' скрыты
let resTagC: boolean | null = null;
/** RES-TAG 16.12: показывать ли подписи сортов ресурсов (по умолчанию да). */
export function resTagOn(): boolean {
  if (resTagC === null) { try { resTagC = localStorage.getItem(RESTAG_KEY) !== '0'; } catch { resTagC = true; } }
  return resTagC;
}

function row(title: string, key: string, opts: Array<[string, string]>, cur: string): string {
  return `<div class="kg-setsec">${title}</div><div class="kg-settabs">${opts.map(([v, l]) => `<button type="button" data-gx="${key}" data-v="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}

/** Блок «Графика» для окна настроек. */
export function gfxSettingsHtml(): string {
  const s = loadPrefs(), e = eff();
  const presets: Array<[string, string]> = [['auto', t('k.pf_auto')], ['eco', t('k.pf_eco')], ['mid', t('k.pf_mid')], ['high', t('k.pf_high')]];
  if (ultraAllowed()) presets.push(['ultra', t('k.pf_ultra')]);
  const shNow = s.sh === undefined ? 'auto' : s.sh ? 'on' : 'off';
  return `<div class="kg-setsec">🎚 ${t('k.pf_title')}</div>
    <div class="kg-settabs">${presets.map(([v, l]) => `<button type="button" data-gx="p" data-v="${v}" class="${s.p === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="kg-hint">${t('k.pf_hint')}</div>
    ${row('🎞 ' + t('k.pf_fps'), 'fps', [['auto', t('k.pf_auto')], ['30', '30'], ['60', '60']], s.fps ? String(s.fps) : 'auto')}
    <div class="kg-hint">${t('k.pf_fps_hint', { n: e.fps })}</div>
    ${row('🌗 ' + t('k.pf_shadows'), 'sh', [['auto', t('k.pf_auto')], ['on', t('k.pf_on')], ['off', t('k.pf_off')]], shNow)}
    ${row('🔭 ' + t('k.pf_view'), 'view', [['near', t('k.pf_near')], ['norm', t('k.pf_norm')], ['far', t('k.pf_far')]], s.view ?? 'norm')}
    ${row('✨ ' + t('k.pf_fx'), 'fx', [['on', t('k.pf_on')], ['off', t('k.pf_off')]], e.fx ? 'on' : 'off')}
    ${row('🐑 ' + t('k.pf_crowd'), 'crowd', [['full', t('k.pf_crowd_full')], ['lite', t('k.pf_crowd_lite')]], e.crowdLite ? 'lite' : 'full')}
    ${row('📦 ' + (currentLang() === 'ru' ? 'Табличка над складом' : 'Storage sign'), 'sqtag', [['on', t('k.pf_on')], ['off', t('k.pf_off')]], sqTagOn() ? 'on' : 'off')}
    ${row('🏷 ' + (currentLang() === 'ru' ? 'Подписи ресурсов' : 'Resource labels'), 'rtag', [['on', t('k.pf_on')], ['off', t('k.pf_off')]], resTagOn() ? 'on' : 'off')}${gpuRow(s)}`;   // RES-TAG 16.12
}

/** APL-GPU 27.11: переключатель WebGPU (тест) — только тестерам и только если браузер знает WebGPU. */
function gpuRow(s: Prefs): string {
  if (!gpuOptVisible()) return '';
  const n = gpuFails(), last = gpuLastFail().replace(/[<>&"]/g, '');
  return `${row('🧪 WebGPU (тест)', 'gpu', [['off', t('k.pf_off')], ['on', t('k.pf_on')]], s.gpu ? 'on' : 'off')}
    <div class="kg-hint">Тест рендера WebGPU, применяется перезаходом. Сбой — сам вернётся WebGL.${n ? ` Неудач: ${n}${last ? ` (${last})` : ''}` : ''}</div>`;
}

/** Нажатия в блоке «Графика». Смена режима перезапускает мир (трава и текстуры строятся при входе), остальное — сразу. */
export function bindGfxSettings(el: HTMLElement, rerender: () => void, tap?: (b: Element, fn: () => void) => void): void {
  const on = (b: HTMLElement, fn: () => void): void => { if (tap) tap(b, fn); else b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(); }); };
  el.querySelectorAll<HTMLElement>('[data-gx]').forEach((b) => on(b, () => {
    const k = b.dataset.gx || '', v = b.dataset.v || '';
    if (k === 'gpu') {   // APL-GPU 27.11: рендер выбирается при входе в мир — перезаход
      if ((v === 'on') === !!loadPrefs().gpu) return;
      gpuSetOn(v === 'on');
      try { sessionStorage.setItem('surv:menu', '1'); } catch { /* */ }
      try { location.reload(); } catch { /* */ }
      return;
    }
    if (k === 'p') {
      if (v === loadPrefs().p) return;
      setPreset(v as Preset);
      try { sessionStorage.setItem('surv:menu', '1'); } catch { /* */ }
      try { location.reload(); } catch { /* */ }
      return;
    }
    if (k === 'sqtag') {   // SQTAG-OFF 05.12: сразу, без перезахода
      sqTagC = v === 'on';
      try { localStorage.setItem(SQTAG_KEY, sqTagC ? '1' : '0'); } catch { /* */ }
      rerender();
      return;
    }
    if (k === 'rtag') {   // RES-TAG 16.12: сразу, без перезахода
      resTagC = v === 'on';
      try { localStorage.setItem(RESTAG_KEY, resTagC ? '1' : '0'); } catch { /* */ }
      rerender();
      return;
    }
    const d: Partial<Prefs> = {};
    if (k === 'fps') d.fps = v === 'auto' ? undefined : (Number(v) as 30 | 60);
    else if (k === 'sh') d.sh = v === 'auto' ? undefined : v === 'on';
    else if (k === 'view') d.view = v as 'near' | 'norm' | 'far';
    else if (k === 'fx') d.fx = v === 'on';
    else if (k === 'crowd') d.crowd = v as 'full' | 'lite';
    else return;
    patchPrefs(d);
    rerender();
  }));
}

/** Одна ненавязчивая подсказка при первом входе после обновления (потом не повторяется). */
export function gfxTipOnce(show: (msg: string) => void): void {
  const p = loadPrefs();
  if (p.tip) return;
  window.setTimeout(() => {
    const cur = loadPrefs();
    if (cur.tip) return;
    patchPrefs({ tip: 1 });
    const e = eff();
    const name = cur.p === 'auto' ? (['k.pf_eco', 'k.pf_mid', 'k.pf_high', 'k.pf_ultra'][e.level] ?? 'k.pf_mid') : ({ eco: 'k.pf_eco', mid: 'k.pf_mid', high: 'k.pf_high', ultra: 'k.pf_ultra' } as Record<string, string>)[cur.p];
    show(t('k.pf_tip', { mode: t(name!), fps: e.fps }));
  }, 8000);
}
