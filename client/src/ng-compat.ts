// CE-NOGOLD2 (Claude 09.11.2026): внутренняя модель без «золота». Старые сохранения игрока в браузере и на сервере хранили
// gold/purse (инвентарь) и pd.gold (внесено в стройки). Эти ключи читаются как crown/crownBag, а пишется уже новыми.
// Подмена только чтения четырёх ключей; значения не меняются, прогресс сохраняется.
const NG_KEYS = new Set(['surv:kw-inv', 'surv:kw-estate-v1', 'surv:kw-rent-v1', 'surv:kw-noob-v1']);
try {
  const lsGet = Storage.prototype.getItem;
  Storage.prototype.getItem = function (this: Storage, k: string): string | null {
    const v = lsGet.call(this, k);
    if (v && NG_KEYS.has(k) && (v.indexOf('"gold"') >= 0 || v.indexOf('"purse"') >= 0)) return v.replace(/"gold":/g, '"crown":').replace(/"purse":/g, '"crownBag":');
    return v;
  };
} catch { /* без подмены игра читает ключи как есть */ }
export {};
