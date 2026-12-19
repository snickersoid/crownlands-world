// Точка входа: сначала профиль аккаунта (общий прогресс на всех устройствах), потом сама игра —
// модули игры читают localStorage при старте, поэтому профиль должен быть применён до их загрузки.
import './alt-char';   // Дрон 13.11: второй персонаж (до всех модулей, читающих id из Telegram)
import './signed-fetch';
import { initSoftUpdate } from './soft-update';   // CE-UX: мягкое обновление
setTimeout(() => initSoftUpdate(), 20000);   // 31.10.2026: подпись запросов мира (заголовок x-tg-init)
import { initProfileSync } from './profile-sync';
import './emoji-icons';   // Олег 13.10 (15): эмодзи интерфейса показываются значками «Ампир»
import { getQuality, isLite, isQualityManual, isTouchDevice, setQuality, ULTRA_OK, type QualityLevel } from './environment/quality';
import { currentLang, i18nReady } from './i18n';
import { domI18nReady } from './dom-i18n';   // Claude 21.10: язык: перевод русских строк из кода + переключатель в ⚙️
import { gameMusicOn, setGameMusic } from './audio/sfx';
import { attachLoadBar } from './load-bar';

// Олег 14.10: выбор графики и музыки на самом старте, до загрузки мира и Оружейной (слабые телефоны не могли зайти).
// Показываем один раз на устройстве; потом качество и музыка меняются в настройках ⚙️ мира. Модули игры читают
// качество при загрузке, поэтому main грузится только после выбора. Значки качества нарисованы Gemini (gfx-*.webp).
const GFX_PICK_KEY = 'surv:gfx-start-v2';
function pickGraphics(): Promise<void> {
  // Олег 14.10 (вечер): окно показывается при каждом запуске, выбран прошлый вариант — одно нажатие «Играть».
  const ru = currentLang() !== 'en';   // Claude 21.10: язык: не en — русский исходник, переводит dom-i18n (de, es, …)
  const rec: QualityLevel = isTouchDevice() ? 0 : 2;
  const cur: QualityLevel | -1 = isQualityManual() ? (getQuality() === 0 && !isLite() ? -1 : getQuality()) : -1;
  let sel: QualityLevel = cur === -1 ? rec : cur;
  let mus = gameMusicOn();
  const E = 'assets/icons/empire/';
  const opts: Array<[QualityLevel, string, string, string]> = ru
    ? [[0, 'Слабая', 'Для слабых и старых телефонов: быстрее грузится, меньше нагрев', 'gfx-low'], [1, 'Средняя', 'Для обычных телефонов', 'gfx-mid'], [2, 'Максимальная', 'Для мощных телефонов и компьютера', 'gfx-max']]
    : [[0, 'Low', 'For weak and older phones: loads faster, less heat', 'gfx-low'], [1, 'Medium', 'For regular phones', 'gfx-mid'], [2, 'Max', 'For powerful phones and PC', 'gfx-max']];
  // Олег 14.10: «Ультра» тоже на старте, иначе выбор из настроек ⚙️ сбрасывался на «Максимальную» при перезаходе.
  if (ULTRA_OK) opts.push(ru ? [3, 'Ультра', 'Для iPad Pro и мощных компьютеров: всё на максимум', 'gfx-ultra'] : [3, 'Ultra', 'For iPad Pro and powerful PCs: everything maxed', 'gfx-ultra']);
  const css = `#gfx-pick{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto;background:radial-gradient(circle at 50% 40%,#3a2a16 0%,#130e08 72%);font-family:Philosopher,Georgia,serif;color:#f4dc92;-webkit-tap-highlight-color:transparent}
#gfx-pick .gp-box{width:100%;max-width:370px;text-align:center;padding:18px 14px 16px;border:1px solid #c9a24a;border-radius:10px;box-sizing:border-box;
 background:url(${E}orn-tl.webp) left 3px top 3px/34px no-repeat,url(${E}orn-tr.webp) right 3px top 3px/34px no-repeat,url(${E}orn-bl.webp) left 3px bottom 3px/34px no-repeat,url(${E}orn-br.webp) right 3px bottom 3px/34px no-repeat,linear-gradient(180deg,rgba(44,31,17,.84),rgba(19,14,8,.93)),#1c140b;
 box-shadow:inset 0 0 0 3px rgba(16,11,6,.92),inset 0 0 0 4px rgba(201,162,74,.5),0 10px 34px rgba(0,0,0,.62)}
#gfx-pick .gp-h{font:400 26px Forum,Georgia,serif;letter-spacing:.1em;padding-bottom:18px;margin-bottom:8px;background:url(${E}orn-div.webp) center bottom/170px auto no-repeat}
#gfx-pick .gp-s{font-size:13px;color:#cdbb94;margin-bottom:12px}
#gfx-pick .gp-q{position:relative;display:flex;align-items:center;gap:12px;width:100%;margin:0 0 9px;padding:8px 12px 8px 8px;border-radius:10px;border:1px solid rgba(201,162,74,.45);background:linear-gradient(180deg,#4a321b,#2a1b0d);color:#f4dc92;font:inherit;text-align:left;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,230,160,.12),0 3px 8px rgba(0,0,0,.45);transition:transform .08s,border-color .15s,box-shadow .15s}
#gfx-pick .gp-q:active{transform:translateY(1px)}
#gfx-pick .gp-q img{width:52px;height:52px;flex:none;border-radius:50%;border:2px solid rgba(201,162,74,.6);box-shadow:0 0 0 2px rgba(16,11,6,.9)}
#gfx-pick .gp-q b{display:block;font-weight:700;font-size:17px}
#gfx-pick .gp-q i{display:block;font-style:normal;font-size:12.5px;color:#cdbb94;margin-top:2px;line-height:1.25}
#gfx-pick .gp-q em{font-style:normal;font-size:11px;color:#20160a;background:linear-gradient(#f4dc92,#c9a24a);border-radius:8px;padding:1px 7px;margin-left:6px;vertical-align:middle;font-weight:400}
#gfx-pick .gp-q.on{border:2px solid #f0cf6a;margin-bottom:8px;background:linear-gradient(180deg,#6a4824,#3a2614);box-shadow:0 0 14px rgba(240,207,106,.35),inset 0 1px 0 rgba(255,230,160,.25)}
#gfx-pick .gp-q.on img{border-color:#f0cf6a}
#gfx-pick .gp-q img.gp-ul{filter:saturate(1.5) brightness(1.15) drop-shadow(0 0 6px #f0cf6a)}
#gfx-pick .gp-q.on::after{content:'✓';position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:20px;color:#f0cf6a}
#gfx-pick .gp-m{display:flex;align-items:center;gap:10px;margin:12px 0 14px;padding:8px 10px;border-radius:10px;border:1px solid rgba(201,162,74,.35);background:rgba(16,11,6,.45)}
#gfx-pick .gp-m img{width:34px;height:34px;border-radius:50%;flex:none}
#gfx-pick .gp-m span{flex:1;text-align:left;font-size:16px}
#gfx-pick .gp-sw{display:flex;border:1px solid #c9a24a;border-radius:9px;overflow:hidden}
#gfx-pick .gp-sw button{border:0;padding:7px 13px;font:inherit;font-size:14px;color:#cdbb94;background:#22170b;cursor:pointer}
#gfx-pick .gp-sw button.on{color:#20160a;background:linear-gradient(#f4dc92,#c9a24a);font-weight:700}
#gfx-pick .gp-go{display:block;width:100%;padding:12px;border-radius:10px;border:1px solid #f4dc92;background:linear-gradient(180deg,#f4dc92 0%,#d9b456 45%,#a97e30 100%);color:#20160a;font:400 21px Forum,Georgia,serif;letter-spacing:.12em;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 4px 14px rgba(0,0,0,.55)}
#gfx-pick .gp-go:active{transform:translateY(1px)}
#gfx-pick .gp-n{font-size:12px;color:#a8946c;margin-top:10px}`;
  return new Promise((resolve) => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const ov = document.createElement('div');
    ov.id = 'gfx-pick';
    const draw = (): void => {
      ov.innerHTML = `<div class="gp-box">
      <div class="gp-h">${ru ? 'ГРАФИКА' : 'GRAPHICS'}</div>
      <div class="gp-s">${ru ? 'Если игра не открывается или тормозит, выберите «Слабая»' : 'If the game does not open or lags, choose «Low»'}</div>
      ${opts.map(([q, name, sub, ic]) => `<button type="button" class="gp-q${q === sel ? ' on' : ''}" data-gq="${q}"><img src="${E}${ic}.webp" alt=""${q === 3 ? ' class="gp-ul"' : ''}><span><b>${name}${q === rec ? `<em>${ru ? 'рекомендуем' : 'recommended'}</em>` : ''}</b><i>${sub}</i></span></button>`).join('')}
      <div class="gp-m"><img src="${E}${mus ? 'sound' : 'mute'}.webp" alt=""><span>${ru ? 'Музыка' : 'Music'}</span><div class="gp-sw"><button type="button" data-gm="1" class="${mus ? 'on' : ''}">${ru ? 'Вкл' : 'On'}</button><button type="button" data-gm="0" class="${mus ? '' : 'on'}">${ru ? 'Выкл' : 'Off'}</button></div></div>
      <button type="button" class="gp-go" data-go="1">${ru ? 'ИГРАТЬ' : 'PLAY'}</button>
      <div class="gp-n">${ru ? 'Поменять можно потом в настройках мира' : 'You can change it later in world settings'}</div>
    </div>`;
    };
    draw();
    ov.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      const q = el.closest('[data-gq]') as HTMLElement | null;
      if (q) { sel = Number(q.dataset.gq) as QualityLevel; draw(); return; }
      const m = el.closest('[data-gm]') as HTMLElement | null;
      if (m) { mus = m.dataset.gm === '1'; draw(); return; }
      if (!el.closest('[data-go]')) return;
      setQuality(sel, true);
      setGameMusic(mus);
      try { localStorage.setItem(GFX_PICK_KEY, '1'); } catch { /* */ }
      ov.remove(); st.remove();
      resolve();
    });
    document.body.appendChild(ov);
  });
}

const GFX_PICK_OLD = false as boolean;   // Claude 31.10 perf: окно выбора графики на каждом запуске отключено (игрок получал Ультру/Максимальную и грел устройство); режим Авто и настройки: в ⚙️
void Promise.allSettled([initProfileSync(), i18nReady, domI18nReady]).finally(() => { void (GFX_PICK_OLD ? pickGraphics() : Promise.resolve()).catch(() => undefined).finally(() => { attachLoadBar(null, document.getElementById('preloader')); void import('./main'); }); });
