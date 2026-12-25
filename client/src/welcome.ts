// Приветствие на проде (игра открыта): «спасибо, запуск через 2 дня, пока — бегай и сражайся». Мультиязык, раз за сессию.
import { t } from './i18n';


export function showClosed(): void {
  if (document.getElementById('closed-ov')) return;
  const el = document.createElement('div');
  el.id = 'closed-ov';
  el.style.cssText = 'position:fixed;inset:0;z-index:500;display:flex;align-items:center;justify-content:center;padding:22px;background:#0a1020';
  el.innerHTML = '<div style="max-width:340px;text-align:center;padding:28px;background:linear-gradient(180deg,rgba(48,60,98,.98),rgba(20,28,50,.99));border:1px solid rgba(255,255,255,.16);border-radius:18px;box-shadow:0 22px 60px rgba(0,0,0,.6)">'
    + '<div style="font-size:44px;margin-bottom:8px">\u{1F512}</div>'
    + '<div style="font-size:20px;font-weight:900;color:#ffd166;margin-bottom:10px">' + t('wc.closed_t') + '</div>'
    + '<div style="font-size:14px;color:#e8eefc;line-height:1.55">' + t('wc.closed_d') + '</div></div>';
  document.body.appendChild(el);
}
