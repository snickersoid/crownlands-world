// BETA-NOTICE 04.12 (Олег): честно говорим, что Новые Земли — открытый бета-тест и будет сброс.
// BETA-ONCE 07.12 (Олег): окно только ОДИН раз на устройстве. Игра перезаходит в мир при повороте телефона (PORT-LAY,
// ui/orient-layout.ts) и после выкладок — раньше окно всплывало на каждом перезаходе. Флаг ставим сразу при показе,
// поэтому поворот/перезагрузка до нажатия кнопки окно тоже не вернут. Ключ прежний — у кого стояла галочка, окна не будет.
(function () {
  if (window.__betaNotice) return;
  // ЭФИР 25.12 (Олег): зрителю эфира (?watch=efir) окно не показываем; придёт играть — увидит как обычно
  try { if (new URLSearchParams(location.search).get('watch') === 'efir') return; } catch (e) {}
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
  var X = {   // 25.12: на всех языках игры
    en: ["OPEN BETA TEST", "New Lands is still in development.", "A reset is coming soon: game progress will start from scratch.", "Play, try everything and tell us about bugs.", "GOT IT, PLAY"],
    es: ["PRUEBA BETA ABIERTA", "Nuevas Tierras aún está en desarrollo.", "Pronto habrá un reinicio: el progreso del juego empezará de cero.", "Juega, pruébalo todo y cuéntanos los errores.", "ENTENDIDO, JUGAR"],
    pt: ["TESTE BETA ABERTO", "Novas Terras ainda está em desenvolvimento.", "Em breve haverá um reset: o progresso do jogo começará do zero.", "Jogue, experimente tudo e nos conte sobre os erros.", "ENTENDI, JOGAR"],
    zh: ["公开测试", "《新大陆》仍在开发中。", "不久将会重置：游戏进度将从头开始。", "尽情游玩、体验一切，并向我们反馈错误。", "明白，开始游戏"],
    ja: ["オープンベータテスト", "「新天地」はまだ開発中です。", "近いうちにリセットがあります。ゲームの進行は最初からになります。", "自由に遊んで、不具合があれば教えてください。", "了解、プレイする"],
    ko: ["오픈 베타 테스트", "새로운 땅은 아직 개발 중입니다.", "곧 초기화가 있습니다. 게임 진행은 처음부터 다시 시작됩니다.", "마음껏 플레이하고 버그를 알려 주세요.", "확인, 플레이"],
    hi: ["ओपन बीटा टेस्ट", "नई ज़मीनें अभी विकास में है।", "जल्द ही रीसेट होगा: खेल की प्रगति शुरू से शुरू होगी।", "खेलें, सब कुछ आज़माएँ और हमें गड़बड़ियों के बारे में बताएँ।", "समझ गया, खेलें"],
    id: ["UJI BETA TERBUKA", "Tanah Baru masih dalam pengembangan.", "Reset akan segera dilakukan: progres permainan dimulai dari awal.", "Mainkan, coba semuanya, dan laporkan bug kepada kami.", "MENGERTI, MAIN"],
    vi: ["THỬ NGHIỆM BETA MỞ", "Vùng Đất Mới vẫn đang được phát triển.", "Sắp có đợt đặt lại: tiến trình trò chơi sẽ bắt đầu từ đầu.", "Hãy chơi, thử mọi thứ và báo lỗi cho chúng tôi.", "ĐÃ HIỂU, CHƠI"],
    ar: ["اختبار تجريبي مفتوح", "«أراضي جديدة» ما زالت قيد التطوير.", "ستجري إعادة ضبط قريبًا: سيبدأ تقدّم اللعبة من الصفر.", "العب وجرّب كل شيء وأخبرنا عن الأخطاء.", "فهمت، العب"],
    tr: ["AÇIK BETA TESTİ", "Yeni Topraklar hâlâ geliştiriliyor.", "Yakında sıfırlama olacak: oyun ilerlemesi baştan başlayacak.", "Oyna, her şeyi dene ve hataları bize bildir.", "ANLADIM, OYNA"],
    de: ["OFFENER BETATEST", "Neue Lande ist noch in Entwicklung.", "Bald gibt es einen Reset: Der Spielfortschritt beginnt von vorn.", "Spiel, probier alles aus und melde uns Fehler.", "VERSTANDEN, SPIELEN"]
  };
  var T = ru ? {
    h: 'ОТКРЫТЫЙ БЕТА-ТЕСТ',
    a: 'Новые Земли ещё в разработке.',
    b: 'В скором будущем будет сброс: игровой прогресс начнётся заново.',
    c: 'Играйте, пробуйте всё и пишите нам об ошибках.',
    ok: 'ПОНЯТНО, ИГРАТЬ'
  } : (function (a) { return { h: a[0], a: a[1], b: a[2], c: a[3], ok: a[4] }; })(X[lang] || X.en);
  function show() {
    try { localStorage.setItem(OFF, '1'); } catch (e) {}
    try { sessionStorage.setItem(OFF, '1'); } catch (e) {}
    var ov = document.createElement('div');
    ov.id = 'beta-notice';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('data-noi18n', '1');
    ov.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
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
