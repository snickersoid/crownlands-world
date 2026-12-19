// Подпись запросов мира (31.10.2026): к изменяющим адресам сервера мира добавляем заголовок x-tg-init (подписанный initData Telegram).
// Сервер берёт id игрока только оттуда (mp-server: signGate). Вне Telegram заголовка нет, и сервер ответит 403.
const SIGNED = /\/(kingdoms\/(state|pos|say|guild|slaves|treasure|market|ships|chat|land|act|crown)|buy)(\?|$)/;
try {
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
      if (SIGNED.test(url)) {
        const idata = String((window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || '');
        if (idata) {
          const h = new Headers(init?.headers || (typeof input === 'object' && 'headers' in input ? (input as Request).headers : undefined));
          h.set('x-tg-init', idata);
          init = { ...(init || {}), headers: h };
        }
      }
    } catch { /* не мешаем запросу */ }
    return orig(input, init);
  };
} catch { /* нет window.fetch: ничего не делаем */ }
export {};
