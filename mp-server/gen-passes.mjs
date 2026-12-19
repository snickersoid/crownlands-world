// Генератор пропусков Турнира по пропускам (Королевская битва).
// По TOURNEY_PER_CLAN пропусков на клан → дефицит и есть «макс. N от клана».
// Запуск: node gen-passes.mjs  (пишет в ../mp-data/tourney-passes.json)
// Существующие пропуска НЕ трогаем (сохраняем привязки usedBy), добираем недостающие.
import fs from 'fs';

const OUT = process.env.PASS_FILE || new URL('../mp-data/tourney-passes.json', import.meta.url).pathname;
const PER_CLAN = Number(process.env.TOURNEY_PER_CLAN || 5);

// Кланы турнира — топ реальных кланов Crownville (как в таблице лобби).
const CLANS = [
  'Вольная Лига', 'Золотой клон', 'Репутация и Доверие', 'Чёрная Жемчужина',
  'Стражи Севера', 'FAIR', 'Stars-Bro', 'A CRAZY WORLD', 'StrongHold',
  '☞ ₵ⱤɎ₱₮Ø ₵₳Ɽ₮ɆⱠ ☜', 'Gold KROWNILL', 'Marafon7700', 'Склад',
];

const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без похожих 0/O/1/I
function rnd4() { let s = ''; for (let i = 0; i < 4; i++) s += ALPH[Math.floor(Math.random() * ALPH.length)]; return s; }

let data = { passes: {}, startAt: 0 };
try { const j = JSON.parse(fs.readFileSync(OUT, 'utf8')); if (j && j.passes) data = j; } catch (_) {}

const byClan = new Map();
for (const [code, rec] of Object.entries(data.passes)) {
  if (!byClan.has(rec.clan)) byClan.set(rec.clan, []);
  byClan.get(rec.clan).push(code);
}

CLANS.forEach((clan, ci) => {
  const nn = String(ci + 1).padStart(2, '0');
  const have = byClan.get(clan) || [];
  for (let k = have.length; k < PER_CLAN; k++) {
    let code;
    do { code = 'RB-' + nn + '-' + rnd4(); } while (data.passes[code]);
    data.passes[code] = { clan, usedBy: null };
  }
});

fs.writeFileSync(OUT, JSON.stringify(data, null, 0));

// Печатаем список сгруппированно — для выдачи организатору.
const out = {};
for (const [code, rec] of Object.entries(data.passes)) { (out[rec.clan] = out[rec.clan] || []).push(code); }
console.log('Файл: ' + OUT + '  (всего пропусков: ' + Object.keys(data.passes).length + ', по ' + PER_CLAN + ' на клан)\n');
for (const clan of CLANS) { console.log(clan + ':'); for (const c of (out[clan] || [])) console.log('   ' + c); console.log(''); }
