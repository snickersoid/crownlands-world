/**
 * Перевод панели «Новые Земли» по русской строке-исходнику.
 *
 * Панель (new-lands.ts) и сервер (mp-server/new-lands.mjs) пишут по-русски; таблица nl.json хранит для каждой
 * русской строки её перевод на остальные 11 языков: `{ "<ru>": { en, es, pt, zh, ja, ko, hi, id, vi, ar, tr } }`.
 * Нет перевода на текущий язык — берётся английский, нет строки в таблице — остаётся русская.
 * Плейсхолдеры `{name}` подставляются, как в `t()`.
 * С 14.10.2026 nl.json не вшит в main: сборка кладёт в чанк языка только его столбец (с английским вместо пропусков),
 * i18n.ts загружает его до старта игры — `i18nTable('nl')`. Править по-прежнему nl.json.
 */
import { currentLang, i18nTable } from './i18n';

type Params = Record<string, string | number>;

export function tx(ru: string, params?: Params): string {
  let s = String(ru ?? '');
  const lang = currentLang();
  if (lang !== 'ru' && s) s = i18nTable('nl')[s] ?? s;
  if (params) s = s.replace(/\{(\w+)\}/g, (_m, k: string) => (params[k] != null ? String(params[k]) : `{${k}}`));
  return s;
}
