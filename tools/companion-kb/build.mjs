// KB-COMP (Олег 23.11.2026): «свежая база знаний» спутников Ингрид и Эрика.
// Раз в сутки собирает из библии мира (§0.1 «Реальность игры» и §13) короткие ответы на 13 языках.
// Игра берёт файл с /lands/companion-kb.json (сервер пресейла на 46, public/) и отвечает по нему раньше старых зашитых реплик.
// Запуск: node build.mjs [--force]   → kb.json рядом. Библия не изменилась — ИИ не зовём, файл оставляем.
import fs from 'fs';
import crypto from 'crypto';
import { chatLLM } from '/root/projects/_shared/llmfb.mjs';

const DIR = path0(import.meta.url);
const BIBLE = '/root/work/quests/BIBLE.md';
const OUT = DIR + '/kb.json';
const LANGS = ['en', 'es', 'pt', 'zh', 'ja', 'ko', 'hi', 'id', 'vi', 'ar', 'tr', 'de'];
const LNAME = { en: 'English', es: 'Spanish', pt: 'Portuguese (Brazil)', zh: 'Chinese (Simplified)', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', id: 'Indonesian', vi: 'Vietnamese', ar: 'Arabic', tr: 'Turkish', de: 'German' };
const FORCE = process.argv.includes('--force');
const GAP = process.argv.includes('--fast') ? 0 : 330000;

function path0(u) { return decodeURIComponent(new URL('.', u).pathname).replace(/\/$/, ''); }
const log = (...a) => console.log(new Date().toISOString(), ...a);

function section(t, head, next) {
  const i = t.search(head); if (i < 0) return '';
  const rest = t.slice(i); const j = rest.slice(5).search(next);
  return j < 0 ? rest : rest.slice(0, j + 5);
}

async function askJson(messages, max_tokens) {
  for (let n = 0; n < 2; n++) {
    if (n) await new Promise((r) => setTimeout(r, GAP));
    try {
      const m = await chatLLM({ service: 'companion-kb', messages, json: true, temperature: 0.2, max_tokens, gMs: 300000, dsMs: 180000 });
      const s = String(m.content || '').replace(/^```(json)?/m, '').replace(/```\s*$/m, '');
      const j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
      if (Array.isArray(j.items) && j.items.length) return j.items;
    } catch (e) { log('ИИ не дал JSON:', String(e.message).slice(0, 160)); }
  }
  return null;
}

const clean = (a) => String(a || '').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 420);
const cleanKeys = (k) => [...new Set((Array.isArray(k) ? k : []).map((x) => String(x).toLowerCase().trim()).filter((x) => x.length >= 2 && x.length <= 40))].slice(0, 14);

const RU_SYS = `Ты готовишь базу коротких ответов для двух спутников-NPC игры «Новые Земли» (Crownville): Ингрид и Эрик живут с лордом-игроком и отвечают ему в чате.
Тебе дан официальный текст «Реальность игры»: только то, что в нём сказано, есть в игре СЕЙЧАС. Всё, чего там нет или что помечено как «нет», в игре отсутствует.
Сделай 40–70 тем, о которых игроки чаще всего спрашивают (как попасть на материк, билет, склад, сумка, переработка, кузница, крафт, ремонт, бой, пещера, питомцы, лошадь, CROWN, вывод, ворота, грабёж, рабочие и т.п.). По каждой теме:
- "id": короткий латинский ключ темы;
- "keys": 5–12 ключей на русском в нижнем регистре: начала слов (основы), по которым игрок спросит об этом, например «перераб», «плавил», «билет», «ремонт», «почин». Только предметные слова этой темы, без общих слов вроде «как», «где», «лорд», «игра», «что», «можно», «нужно»;
- "a": ответ спутника 1–3 предложения, до 300 знаков, на «ты», тепло и по делу, как говорит близкий человек лорду. Только факты из текста. Если механики нет — так и скажи («ремонта сейчас нет…»).
Запрещено: придумывать цены, сроки, числа, кнопки и механики, которых нет в тексте; обещать вывод CROWN, будущие функции и тестерские возможности; упоминать разработчиков, имена команды, даты правок, слова «библия», «бот», «сервер»; говорить о курсе, GRAM, TON, паках пресейла.
Верни строго JSON: {"items":[{"id":"...","keys":["..."],"a":"..."}]}`;

// Перевод — построчно, не JSON: в JSON ИИ на китайском/японском часто ломает кавычки.
const trSys = (langs) => `Translate a game companion knowledge base from Russian into these languages: ${langs.map((l) => l + ' = ' + LNAME[l]).join(', ')}.
Input lines: id<TAB>russian keys<TAB>russian answer.
For every input line and every language output exactly one line: lang<TAB>id<TAB>keys<TAB>answer
- lang: one of ${langs.join(', ')}; id unchanged;
- keys: 5–12 lowercase search stems or short words a player would type when asking about this topic, separated by commas (word beginnings; for zh, ja, ko 2–4 character substrings without spaces); no generic words (how, where, what, lord, game);
- answer: natural, warm, short, second person, same facts and numbers, CROWN and in-game proper names recognisable; one line, no tabs.
Output only these lines, nothing else.`;

async function askLines(messages, max_tokens) {
  for (let n = 0; n < 2; n++) {
    if (n) await new Promise((r) => setTimeout(r, GAP));   // повтор тоже не чаще — иначе тревога владельцу
    try {
      const m = await chatLLM({ service: 'companion-kb', messages, temperature: 0.2, max_tokens, gMs: 300000, dsMs: 180000 });
      const rows = String(m.content || '').split('\n').map((l) => l.split('\t')).filter((c) => c.length >= 4);
      if (rows.length) return rows;
      log('ИИ не дал строк');
    } catch (e) { log('ИИ не ответил:', String(e.message).slice(0, 160)); }
  }
  return null;
}

async function main() {
  if (process.argv.includes('--trtest')) {   // проверка перевода: 8 тем из готовой базы, один вызов, ничего не пишет
    const group = (process.argv.find((x) => x.startsWith('--langs=')) || '--langs=zh,ja,ko').slice(8).split(',');
    const its = JSON.parse(fs.readFileSync(OUT, 'utf8')).items.slice(0, 8);
    const tr = await askLines([{ role: 'system', content: trSys(group) }, { role: 'user', content: its.map((x) => [x.id, x.keys.ru.join(', '), x.a.ru].join('\t')).join('\n') }], 9000);
    for (const lang of group) { const rows = (tr || []).filter((r) => r[0].trim() === lang); log(lang, rows.length, '/', its.length, rows[0] ? rows[0].slice(1).join(' | ') : ''); }
    return;
  }
  const bible = fs.readFileSync(BIBLE, 'utf8');
  const src = (section(bible, /^## 0\.1 /m, /^## \d/m) + '\n\n' + section(bible, /^## 13\. /m, /^## \d/m)).trim();
  if (src.length < 2000) throw new Error('в библии не нашлись §0.1/§13');
  const hash = crypto.createHash('sha1').update(src).digest('hex').slice(0, 16);
  let old = null; try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* первый запуск */ }
  if (!FORCE && old?.src === hash && old.items?.length) { log('библия не менялась, база та же:', old.items.length, 'тем', old.ts); return; }

  const ru = await askJson([{ role: 'system', content: RU_SYS }, { role: 'user', content: src }], 9000);
  if (!ru || ru.length < 15) throw new Error('мало тем на русском: ' + (ru?.length || 0));
  const items = ru.map((x) => ({ id: String(x.id || '').replace(/[^\w-]/g, '').slice(0, 40), keys: { ru: cleanKeys(x.keys) }, a: { ru: clean(x.a) } }))
    .filter((x) => x.id && x.keys.ru.length >= 2 && x.a.ru.length >= 15);
  const byId = new Map(items.map((x) => [x.id, x]));
  const payload = items.map((x) => [x.id, x.keys.ru.join(', '), x.a.ru].join('\t')).join('\n');

  // Без ключа DeepSeek общий клиент идёт сразу в Gemini и считает это сбоем: 3 вызова за 10 мин = тревога владельцу.
  // Поэтому по три языка за вызов и пауза 5,5 мин между вызовами (в любые 10 мин — не больше двух).
  const done = [];
  for (let i = 0; i < LANGS.length; i += 3) {
    await new Promise((r) => setTimeout(r, GAP));
    const group = LANGS.slice(i, i + 3);
    const tr = await askLines([{ role: 'system', content: trSys(group) }, { role: 'user', content: payload }], 9000);
    if (!tr) { log('языки не собрались:', group.join(',')); continue; }
    for (const lang of group) {
      let n = 0;
      for (const [l, id, ks, ...rest] of tr) { if (l.trim() !== lang) continue; const it = byId.get(id.trim()); const a = clean(rest.join(' ')), k = cleanKeys(ks.split(/[,，、]/)); if (it && a.length >= 8 && k.length) { it.a[lang] = a; it.keys[lang] = k; n++; } }
      if (n >= items.length * 0.8) done.push(lang); else log('язык неполный:', lang, n, '/', items.length);
    }
  }
  if (done.length < 9) throw new Error('собрались не все языки (' + done.join(',') + '), прошлая база остаётся');
  const kb = { v: 1, ts: new Date().toISOString(), src: hash, langs: ['ru', ...done], items };
  fs.writeFileSync(OUT + '.tmp', JSON.stringify(kb));
  fs.renameSync(OUT + '.tmp', OUT);
  log('база собрана:', items.length, 'тем, языки', kb.langs.join(','));
}

main().catch((e) => { log('ОШИБКА:', e.message); process.exit(1); });
