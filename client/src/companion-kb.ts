// KB-COMP (Олег 23.11.2026): свежие знания Ингрид и Эрика. Старые ответы зашиты в girl-talk.ts / eric-talk.ts и отстают от игры.
// Раз в сутки сервер собирает из библии мира (§0.1 «Реальность игры») короткие ответы на 13 языках → /lands/companion-kb.json.
// Игра подтягивает файл при входе и потом каждые 6 ч; на вопрос по теме спутник отвечает по нему, иначе — как раньше.
import { currentLang } from './i18n';

type Item = { id: string; keys: Record<string, string[]>; a: Record<string, string> };
type Kb = { ts: string; items: Item[] };
const URL_KB = '/lands/companion-kb.json';
const TTL = 6 * 3600e3;

let kb: Kb | null = null;
let fetchedAt = 0, loading = false;

/** Подтянуть свежую базу (при входе и потом не чаще раза в 6 ч); держим в памяти, ~200 КБ. */
export function companionKbRefresh(force = false): void {
  if (loading || (!force && Date.now() - fetchedAt < TTL)) return;
  loading = true;
  fetch(URL_KB + '?h=' + Math.floor(Date.now() / TTL), { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: Kb | null) => {
      if (!j?.items?.length) return;
      kb = { ts: j.ts, items: j.items };
      fetchedAt = Date.now();
    })
    .catch(() => { /* нет сети — живём на прошлой базе */ })
    .finally(() => { loading = false; });
}

/** Язык сообщения по письму; латиница — 'latin' (дальше пробуем все латинские языки). */
function msgLang(t: string): string {
  if (/[Ѐ-ӿ]/.test(t)) return 'ru';
  if (/[가-힯]/.test(t)) return 'ko';
  if (/[぀-ヿ]/.test(t)) return 'ja';
  if (/[一-鿿]/.test(t)) return 'zh';
  if (/[؀-ۿ]/.test(t)) return 'ar';
  if (/[ऀ-ॿ]/.test(t)) return 'hi';
  return 'latin';
}

const CJK = new Set(['zh', 'ja', 'ko']);

const NAMES = /ингрид\p{L}*|эрик\p{L}*|ingrid|eric|erik|英格丽德?|埃里克|イングリッド|エリック|잉그리드|에릭|इंग्रिड|एरिक|إنغريد|إريك/giu;
const STOP: Record<string, string[]> = {
  en: ['the', 'is', 'where', 'how', 'what', 'my', 'can', 'do', 'i'], es: ['el', 'la', 'dónde', 'donde', 'cómo', 'mi', 'es', 'qué', 'está', 'puedo'],
  pt: ['o', 'onde', 'fica', 'como', 'meu', 'minha', 'é', 'não', 'posso', 'pode'], de: ['wo', 'ist', 'die', 'der', 'das', 'wie', 'ich', 'mein', 'kann'],
  tr: ['nasıl', 'nerede', 'ne', 'mi', 'bir', 'nerde', 'var'], id: ['di', 'mana', 'apa', 'bagaimana', 'yang', 'saya', 'bisa'], vi: ['ở', 'đâu', 'làm', 'sao', 'không', 'tôi', 'gì'],
};
const LATIN = ['en', 'es', 'pt', 'de', 'tr', 'id', 'vi'];
const QW = /^(как|где|что|чем|зачем|почему|когда|сколько|можно|какой|какая|какие|кто|есть|расскажи|подскажи|объясни|покажи|tell|explain|show|how|where|what|why|when|which|can|is|are|do|does|cómo|como|dónde|onde|qué|que|por|wie|wo|was|warum|gibt|nasıl|nerede|neden|bagaimana|apa|mengapa|tại|làm|ở)$/i;

/** Ответ по свежей базе или null (тогда отвечает старая офлайн-логика спутника). */
export function companionKbAnswer(text: string): string | null {
  companionKbRefresh();
  const t = String(text || '').toLowerCase().replace(NAMES, ' ').trim();   // обращение по имени — не тема
  if (!kb || t.length < 4) return null;
  const words = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const script = msgLang(t);
  // латиницей могут писать на любом из «латинских» языков — пробуем их все, отвечаем на том, где совпало лучше
  const langs = script === 'latin' ? [...new Set([currentLang() as string, ...LATIN])].filter((l) => LATIN.includes(l)) : [script];
  const isQ = /[?？؟]/.test(t) && words.length >= 3 || words.some((w) => QW.test(w)) || /[吗嗎呢か까요]|什么|怎么|哪|どう|どこ|어떻게|어디|क्या|कैसे|كيف|أين|هل/.test(t);
  let best: Item | null = null, bestS = 0, bestL = '';
  for (const lg of langs) {
    const hits = new Map<Item, number[]>();   // тема → какие слова/куски текста её задели
    const unit = words, kid = new Map<string, number>();
    for (const it of kb.items) {
      const keys = it.keys[lg]; if (!keys || !it.a[lg]) continue;
      for (const k of keys) {
        // CJK: ИИ даёт длинные ключи («装备修理») — хватает совпадения двух знаков ключа; кусок текста = сама пара
        const bg = CJK.has(lg) ? (t.includes(k) ? k : Array.from({ length: Math.max(0, k.length - 1) }, (_, i) => k.slice(i, i + 2)).find((p) => !/[\d\s]/.test(p) && t.includes(p)) || '') : '';
        const ui = CJK.has(lg) ? (bg ? 1000 + (kid.get(bg) ?? kid.set(bg, kid.size).size - 1) : -1)
          : k.includes(' ') ? (t.includes(k) ? 1000 + (kid.get(k) ?? kid.set(k, kid.size).size - 1) : -1) : unit.findIndex((w) => w.startsWith(k));
        if (ui >= 0) { const a = hits.get(it) || []; a.push(ui * 1000 + Math.min(keys.indexOf(k), 99) * 10 + Math.min(k.length, 9)); hits.set(it, a); }
      }
    }
    // редкие слова весят больше: слово, задевшее много тем, делится между ними
    const df = new Map<number, number>();
    for (const a of hits.values()) for (const u of new Set(a.map((x) => Math.floor(x / 1000)))) df.set(u, (df.get(u) || 0) + 1);
    for (const [it, a] of hits) {
      const per = new Map<number, number>();
      for (const x of a) { const u = Math.floor(x / 1000), ki = Math.floor(x / 10) % 100, len = x % 10; per.set(u, Math.max(per.get(u) || 0, (len >= 5 || (CJK.has(lg) && len >= 2) ? 1.5 : len >= 4 ? 1 : 0.6) * (1 - Math.min(ki, 8) * 0.04))); }   // первые ключи темы — главные
      let s = 0; for (const [u, w] of per) s += w / (1 + ((df.get(u) || 1) - 1) * 0.5);
      s += (STOP[lg]?.filter((x) => words.includes(x)).length || 0) * 0.01 + (lg === currentLang() ? 0.005 : 0);   // при равенстве — язык, на котором написано
      if (s > bestS) { bestS = s; best = it; bestL = lg; }
    }
  }
  if (!best || bestS < (isQ ? 0.7 : 2.5)) return null;   // вопрос: одно точное слово; без вопроса — несколько (не перебивать болтовню)
  return best.a[bestL] || null;
}

companionKbRefresh();
