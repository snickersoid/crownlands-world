// Переводы по языкам (14.10.2026): раньше index.js вёз все 12 языков (~1 МБ), теперь игрок качает только свой.
// Исходники НЕ меняются: src/i18n-data/*.json остаются key-major { key: { en, ru, ... } } — их и правим дальше.
// Этот плагин Vite при каждой сборке (и в dev) собирает из них виртуальные модули `virtual:i18n-lang/<lang>`:
//   t  — { key: текст }    для t():  язык ?? en  (по тем же неймспейсам и в том же порядке, что раньше register())
//   nl — { ru: текст }     для tx() («Новые Земли», nl.json): язык ?? en; для ru пусто (исходник русский)
//   rh — { ru: текст }     для памятки ресурсов (res-help.json): только язык; для ru/en пусто (тексты в коде)
// Каждый модуль — отдельный чанк; i18n.ts грузит один, для языка игрока. Новые ключи в исходниках попадают
// в сборку сами. Новый файл-неймспейс: добавить его в I18N_NS ниже (или, как раньше, import + register() в i18n.ts).
import fs from 'node:fs';
import path from 'node:path';

export const I18N_LANGS = ['en', 'ru', 'es', 'pt', 'zh', 'ja', 'ko', 'hi', 'id', 'vi', 'ar', 'tr', 'de'];   // Claude 21.10: язык
/** Неймспейсы t() — порядок важен (как прежние register(): поздний перекрывает ранний). */
export const I18N_NS = ['g', 'w', 'k', 'h', 'wc', 'm', 'br', 'up', 'wl', 'ch', 'lb', 'q', 'sg'];   // SG-BUILD 09.11: sg.json — грейды магазина (ядро, витрина, окно героя)   // Джарвис 17.10 (квесты): q.json — задания и кланы
const PREFIX = 'virtual:i18n-lang/';

const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const pick = (e, k) => (has(e, k) && e[k] != null ? e[k] : undefined);

/** Таблицы одного языка из key-major исходников в каталоге dir. */
export function buildLangBundle(dir, lang) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const t = {};
  for (const ns of I18N_NS) {
    const frag = read(ns + '.json');
    for (const k of Object.keys(frag)) {
      const e = frag[k];
      const v = pick(e, lang) ?? pick(e, 'en');
      if (v !== undefined) t[k] = v; else delete t[k];
    }
  }
  const nl = {};
  if (lang !== 'ru') {
    const src = read('nl.json');
    for (const k of Object.keys(src)) { const v = pick(src[k], lang) ?? pick(src[k], 'en'); if (v !== undefined) nl[k] = v; }
  }
  const rh = {};
  if (lang !== 'ru' && lang !== 'en') {
    const src = read('res-help.json');
    for (const k of Object.keys(src)) { const v = pick(src[k], lang); if (v !== undefined) rh[k] = v; }
  }
  return { t, nl, rh };
}

export default function i18nLangs() {
  let dir = '';
  return {
    name: 'crownville-i18n-langs',
    configResolved(c) { dir = path.resolve(c.root, 'src/i18n-data'); },
    resolveId(id) { return id.startsWith(PREFIX) ? '\0' + id : undefined; },
    load(id) {
      if (!id.startsWith('\0' + PREFIX)) return undefined;
      const lang = id.slice(PREFIX.length + 1);
      if (!I18N_LANGS.includes(lang)) this.error('i18n: неизвестный язык ' + lang);
      for (const f of [...I18N_NS.map((n) => n + '.json'), 'nl.json', 'res-help.json']) this.addWatchFile(path.join(dir, f));
      const b = buildLangBundle(dir, lang);
      // JSON.parse строки быстрее разбирается движком, чем такой же литерал объекта
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(b))});`;
    },
  };
}
