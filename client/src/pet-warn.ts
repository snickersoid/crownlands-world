// PET-WARN (Дрон ← AnykeyAM, 10.12.2026): питомец пал, уровень сохранила жизнь (или запасная жизнь, корм),
// а следующей жизни ещё нет — крупное предупреждение по центру основного экрана, висит до нажатия «Понятно».
// Окно двигается общим перетаскивателем (win-drag.ts: fixed-панель с фоном, тянуть за верх).
import { currentLang } from './i18n';

export function petWarnShow(lifeAt: number): void {
  if (typeof document === 'undefined' || !document.body) return;
  document.getElementById('kg-petwarn')?.remove();
  const ru = currentLang() === 'ru';
  const hm = lifeAt > Date.now() ? new Date(lifeAt).toLocaleString(ru ? 'ru-RU' : 'en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const el = document.createElement('div');
  el.id = 'kg-petwarn';
  el.setAttribute('style', 'position:fixed;left:50%;top:max(calc(var(--sg-tt,0px) + 6px),12%);transform:translateX(-50%);z-index:2147483000;'
    + 'width:min(440px,calc(100vw - 24px));max-height:calc(100% - 24px);overflow-y:auto;box-sizing:border-box;padding:14px 16px 12px;'
    + 'background:rgba(40,14,10,.96);border:2px solid #e0533f;border-radius:14px;box-shadow:0 6px 28px rgba(0,0,0,.6);'
    + 'color:#ffe9d6;font:600 15px/1.35 system-ui,sans-serif;text-align:center;pointer-events:auto');
  el.innerHTML = '<div style="font-size:30px;line-height:1">⚠️</div>'
    + '<div style="margin:6px 0 4px;font-size:17px;color:#ff8a70">' + (ru ? 'Ваш питомец погиб' : 'Your pet has fallen') + '</div>'
    + '<div>' + (ru ? 'В ближайшие 24 часа при повторной гибели уровень питомца опустится до 1-го уровня. Будьте осторожны и внимательны!!!'
      : 'If it falls again within the next 24 hours, your pet drops to level 1. Be careful and attentive!!!') + '</div>'
    + (hm ? '<div style="margin-top:6px;font-weight:500;opacity:.85">' + (ru ? '❤️ Новая жизнь появится ' : '❤️ A new life comes ') + hm + '</div>' : '')
    + '<button type="button" style="margin-top:10px;padding:8px 22px;border:0;border-radius:10px;background:#e0533f;color:#fff;font:700 15px system-ui,sans-serif">'
    + (ru ? 'Понятно' : 'Got it') + '</button>';
  el.querySelector('button')?.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
}
