// Приветствие на проде (игра открыта): «спасибо, запуск через 2 дня, пока — бегай и сражайся». Мультиязык, раз за сессию.
import { t } from './i18n';

export function initWelcome(): void {
  try {
    if (sessionStorage.getItem("surv:welcomed")) return;
  } catch { /* */ }
  const lang = String(((window as any).Telegram?.WebApp?.initDataUnsafe?.user?.language_code) || (localStorage.getItem("surv:lang") || "") || "en").slice(0, 2);
  const rtl = lang === "ar";
  const el = document.createElement("div");
  el.id = "welcome-ov";
  if (rtl) el.setAttribute("dir", "rtl");
  el.innerHTML = `<div class="wc-card">
    <div class="wc-logo">👑</div>
    <div class="wc-t">${t('wc.welcome_t')}</div>
    <div class="wc-d">${t('wc.welcome_d')}</div>
    <button id="wc-go" class="wc-go">${t('wc.welcome_b')}</button>
  </div>`;
  const st = document.createElement("style");
  st.textContent = `
  #welcome-ov{position:fixed;inset:0;z-index:400;display:flex;align-items:center;justify-content:center;padding:22px;background:rgba(6,10,22,.82);backdrop-filter:blur(4px);animation:wc-in .25s ease}
  #welcome-ov .wc-card{width:min(400px,94vw);background:linear-gradient(180deg,rgba(48,60,98,.98),rgba(20,28,50,.99));border:1px solid rgba(255,255,255,.16);border-radius:20px;padding:26px 22px;text-align:center;box-shadow:0 22px 60px rgba(0,0,0,.6)}
  #welcome-ov .wc-logo{font-size:48px;margin-bottom:6px}
  #welcome-ov .wc-t{font-size:22px;font-weight:900;color:#ffd166;margin-bottom:10px;line-height:1.25}
  #welcome-ov .wc-d{font-size:15px;color:#e8eefc;line-height:1.55;opacity:.95;margin-bottom:20px}
  #welcome-ov .wc-go{background:linear-gradient(180deg,#7c5cff,#5a3fe0);color:#fff;border:none;font-size:17px;font-weight:800;padding:13px 30px;border-radius:12px;cursor:pointer;box-shadow:0 8px 22px rgba(124,92,255,.5)}
  #welcome-ov .wc-go:active{transform:translateY(1px)}
  @keyframes wc-in{from{opacity:0}}`;
  document.head.appendChild(st);
  document.body.appendChild(el);
  const close = () => {
    try { sessionStorage.setItem("surv:welcomed", "1"); } catch { /* */ }
    el.remove();
    // После «В бой!» — показать страницу профиля (аватарка) и проскроллить её к началу,
    // чтобы рамка с аватаркой была в центре видимой области, а не уехала за край экрана.
    try {
      const hs = document.getElementById("hero-screen");
      const ms = document.getElementById("mode-screen");
      if (hs) hs.scrollTop = 0;
      // Показать экран профиля, только если игра не увела уже на выбор героя (заход по инвайту).
      if (ms) { if (!hs || !hs.classList.contains("visible")) ms.classList.add("visible"); ms.scrollTop = 0; }
    } catch { /* */ }
  };
  document.getElementById("wc-go")?.addEventListener("pointerdown", (e) => { e.preventDefault(); close(); });
}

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
