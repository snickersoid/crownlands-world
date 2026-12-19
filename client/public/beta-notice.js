// BETA-NOTICE 04.12 (Олег): честно говорим, что Новые Земли — открытый бета-тест и будет сброс.
// BETA-ONCE 07.12 (Олег): окно только ОДИН раз на устройстве. Игра перезаходит в мир при повороте телефона (PORT-LAY,
// ui/orient-layout.ts) и после выкладок — раньше окно всплывало на каждом перезаходе. Флаг ставим сразу при показе,
// поэтому поворот/перезагрузка до нажатия кнопки окно тоже не вернут. Ключ прежний — у кого стояла галочка, окна не будет.
(function () {
  if (window.__betaNotice) return;
  window.__betaNotice = true;
  var OFF = 'kw-beta-notice-off';
  try { if (localStorage.getItem(OFF) === '1') return; } catch (e) {}
  try { if (sessionStorage.getItem(OFF) === '1') return; } catch (e) {}   // запасной, если localStorage недоступен
  var saved = '';
  try { saved = localStorage.getItem('surv:lang') || ''; } catch (e) {}
  var tg = window.Telegram && window.Telegram.WebApp;
  var user = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  var lang = (saved || (user && user.language_code) || navigator.language || 'en').slice(0, 2).toLowerCase();
  var ru = /^(ru|uk|be|kk)$/.test(lang);
  var T = ru ? {
    h: 'ОТКРЫТЫЙ БЕТА-ТЕСТ',
    a: 'Новые Земли ещё в разработке.',
    b: 'В скором будущем будет сброс: игровой прогресс начнётся заново.',
    c: 'Играйте, пробуйте всё и пишите нам об ошибках.',
    ok: 'ПОНЯТНО, ИГРАТЬ'
  } : {
    h: 'OPEN BETA TEST',
    a: 'New Lands is still in development.',
    b: 'A reset is coming soon: game progress will start from scratch.',
    c: 'Play, try everything and tell us about bugs.',
    ok: 'GOT IT, PLAY'
  };
  function show() {
    try { localStorage.setItem(OFF, '1'); } catch (e) {}
    try { sessionStorage.setItem(OFF, '1'); } catch (e) {}
    var ov = document.createElement('div');
    ov.id = 'beta-notice';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('data-noi18n', '1');
    ov.setAttribute('dir', 'ltr');
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147482000;display:flex;overflow:auto;padding:10px;box-sizing:border-box;background:rgba(10,7,4,.86);touch-action:pan-y;pointer-events:auto';
    ov.innerHTML =
      '<div style="margin:auto;max-width:460px;width:100%;box-sizing:border-box;text-align:center;padding:16px 18px;border:2px solid #c9a24a;border-radius:12px;background:linear-gradient(180deg,#3a2a16,#17110a);color:#f4dc92;font-family:Georgia,serif;box-shadow:0 10px 34px rgba(0,0,0,.6)">' +
      '<div style="font-size:22px;font-weight:700;letter-spacing:.06em;margin-bottom:10px">' + T.h + '</div>' +
      '<div style="font-size:15px;color:#e8dcc0;line-height:1.35">' + T.a + '</div>' +
      '<div style="font-size:17px;font-weight:700;color:#fff;line-height:1.35;margin:10px 0;padding:9px 10px;border-radius:8px;background:rgba(190,60,40,.35);border:1px solid #e0795c">' + T.b + '</div>' +
      '<div style="font-size:13px;color:#cdbb94;line-height:1.35;margin-bottom:12px">' + T.c + '</div>' +
      '<button type="button" style="width:100%;padding:12px;border-radius:10px;border:1px solid #f4dc92;background:linear-gradient(180deg,#f4dc92,#a97e30);color:#20160a;font:700 17px Georgia,serif;letter-spacing:.06em;cursor:pointer">' + T.ok + '</button>' +
      '</div>';
    // касания не должны уходить в мир под окном
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'wheel'].forEach(function (n) {
      ov.addEventListener(n, function (e) { e.stopPropagation(); });
    });
    ov.querySelector('button').addEventListener('click', function () { ov.remove(); });
    document.body.appendChild(ov);
  }
  if (document.body) show();
  else document.addEventListener('DOMContentLoaded', show);
})();
