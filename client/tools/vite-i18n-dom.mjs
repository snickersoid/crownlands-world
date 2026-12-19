// Claude 21.10.2026: таблица перевода русских строк из кода (src/i18n-data/dom.json, key-major { "<ru>": { en, es, … } })
// → виртуальные модули `virtual:i18n-dom/<lang>` = { "<ru>": перевод } (нет перевода на язык — английский; для ru пусто).
// Грузит src/dom-i18n.ts, по чанку на язык. Пополнение таблицы: /root/work/i18n-world/update.sh на 136.
import fs from 'node:fs';
import path from 'node:path';

const LANGS = ['en', 'ru', 'es', 'pt', 'zh', 'ja', 'ko', 'hi', 'id', 'vi', 'ar', 'tr', 'de'];
const PREFIX = 'virtual:i18n-dom/';

export default function i18nDom() {
  let file = '';
  return {
    name: 'crownville-i18n-dom',
    configResolved(c) { file = path.resolve(c.root, 'src/i18n-data/dom.json'); },
    resolveId(id) { return id.startsWith(PREFIX) ? '\0' + id : undefined; },
    load(id) {
      if (!id.startsWith('\0' + PREFIX)) return undefined;
      const lang = id.slice(PREFIX.length + 1);
      if (!LANGS.includes(lang)) this.error('i18n-dom: неизвестный язык ' + lang);
      const out = {};
      if (lang !== 'ru' && fs.existsSync(file)) {
        this.addWatchFile(file);
        const src = JSON.parse(fs.readFileSync(file, 'utf8'));
        for (const k of Object.keys(src)) { const e = src[k] || {}; const v = e[lang] || e.en; if (v) out[k] = v; }
      }
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(out))});`;
    },
  };
}
