// Мировой чат «Новых Земель» (Claude 31.10, идея Олега и Дрона). Один общий канал для всех, кто в мире.
// Транспорт: тот же HTTP-канал, что и весь открытый мир (/kingdoms/*): отдельного WebSocket у мира нет.
// Личность: подпись Telegram initData (profileAuth), id из тела без подписи не принимается.
// Хранение: последние 200 сообщений в памяти, весь поток в wchat.jsonl (журнал), баны в wchat-bans.json.
import fs from 'fs';
import { initVoice } from './voice.mjs';

const CTRL = new RegExp('[' + [[0, 31], [0x200b, 0x200f], [0x2028, 0x202e]].map(([a, b]) => String.fromCharCode(a) + '-' + String.fromCharCode(b)).join('') + '<>]', 'g');
const KEEP = 200, MAXLEN = 200, GAP_MS = 3000, POLL_MAX = 60, ONLINE_MS = 25000;
const ADMINS = new Set(String(process.env.WCHAT_ADMINS || '446223925,<ADMIN_TG_ID>,<ADMIN_TG_ID>').split(',').map((s) => s.trim()).filter(Boolean));

// ссылки: схемы, www, t.me, @упоминания, домены популярных зон
const LINK = /(:\/\/|www\.|t\.me|tg:\/\/|@[a-z0-9_]{4,}|\b[a-z0-9-]{2,}\s?[.,]\s?(?:ru|com|net|org|io|me|online|xyz|app|gg|cc|top|site|link|ly|рф|su|ua|by|kz|info|biz|pro|club|shop|store|vip)(?![a-zа-яё0-9]))/i;
// простой фильтр мата: корни после нормализации (латиница-двойники вместо кириллицы, повторы букв)
const LAT = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у', '0': 'о', '3': 'з', '6': 'б', '@': 'а' };
const norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е').replace(/[a-z0-9@]/g, (c) => LAT[c] || c);
const MAT = [
  /(^|[^а-я])(?:на|по|за|вы|от|до|при|рас|раз|у|о|с|не|ни)?ху[йеияю]/,
  /пизд/,
  /(^|[^а-я])(?:по|вы|за|на|раз|рас|с|у|от|до|при|под|об|пере|недо)?еб(?:а[нтл]|у[тч]|ну|е[нтш]|ль|ат|ис|ыр)/,
  /(^|[^а-я])еб[ао]/,
  /(^|[^а-я])бля(?:д|т|х|ть|$)/,
  /мудак|мудил|пидор|пидар|пидр|гандон|залуп|шлюх|ублюд|долбоеб|говн[оа]|срак/,
  /(^|[^а-я])су(?:ка|ки|чк)(?![а-я])/,
  /fuck|shit|bitch|cunt|nigg/,
];
function dirty(text) {
  const raw = String(text).toLowerCase();
  if (/fuck|shit|bitch|cunt|nigg|fagg?ot/.test(raw)) return true;
  const n = norm(text).replace(/[^а-я\s]/g, '').replace(/(.)\1{2,}/g, '$1$1');
  return MAT.some((re) => re.test(n));
}
const maskWords = (text) => String(text).split(/(\s+)/).map((w) => (dirty(w) ? '*'.repeat(Math.min(6, Array.from(w).length)) : w)).join('');
export const _test = { dirty, LINK, maskWords };

export function initWChat(ctx) {
  const { dataDir, profileAuth, allowed, packOf, relicOf, hydraOf } = ctx;
  const F_LOG = dataDir + '/wchat.jsonl', F_BANS = dataDir + '/wchat-bans.json', F_JRN = dataDir + '/wchat-journal.jsonl';
  const voice = initVoice();   // голос включается переменными LIVEKIT_*; без них op vtoken отвечает no_voice
  const VROOM = process.env.VOICE_ROOM || 'world';
  let msgs = [], seq = 0, bans = {}, dels = [];
  try {
    const lines = fs.readFileSync(F_LOG, 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);
    const dead = new Set(lines.filter((m) => m.del).map((m) => m.n));
    seq = lines.reduce((a, m) => Math.max(a, m.n || 0), 0);
    msgs = lines.filter((m) => m.tx != null && !dead.has(m.n)).slice(-KEEP);
  } catch (_) {}
  try { bans = JSON.parse(fs.readFileSync(F_BANS, 'utf8')) || {}; } catch (_) {}
  const lastSend = new Map(), seen = new Map(), strikes = new Map();
  const jr = (o) => { try { fs.appendFileSync(F_JRN, JSON.stringify({ ts: Date.now(), ...o }) + '\n'); } catch (_) {} };
  const saveBans = () => { try { fs.writeFileSync(F_BANS + '.tmp', JSON.stringify(bans)); fs.renameSync(F_BANS + '.tmp', F_BANS); } catch (_) {} };
  const banOf = (id) => { const b = bans[id]; if (!b) return null; if (b.until && b.until < Date.now()) { delete bans[id]; saveBans(); return null; } return b; };
  const cleanName = (s) => Array.from(String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 24).join('') || 'Лорд';

  function badge(id) {
    let pk = '', nft = false;
    try { pk = packOf(id) || ''; } catch (_) {}
    try { nft = relicOf(id).length > 0 || Object.keys((hydraOf(id) || {}).items || {}).length > 0; } catch (_) {}
    return { pk, nft };
  }
  // WC-DM: личное сообщение (m.to) видят только отправитель и адресат
  function view(since, limit, me) {
    const l = msgs.filter((m) => m.n > since && (!m.to || m.id === me || m.to === me));
    return l.slice(-limit);
  }
  // WC-TR Олег 14.11: автоперевод. Пишущий видит свой текст, читающий — перевод на язык игры. Кэш в памяти по n:язык.
  const TRL = new Set(['en', 'ru', 'es', 'pt', 'zh', 'ja', 'ko', 'hi', 'id', 'vi', 'ar', 'tr', 'de']);
  const trCache = new Map(), trWait = new Map();
  function tr1(m, lang) {
    const k = m.n + ':' + lang;
    if (trCache.has(k)) return Promise.resolve(trCache.get(k));
    if (trWait.has(k)) return trWait.get(k);
    const tl = lang === 'zh' ? 'zh-CN' : lang;
    const p = fetch('https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=' + tl + '&q=' + encodeURIComponent(m.tx), { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const row = Array.isArray(j) && Array.isArray(j[0]) ? j[0] : Array.isArray(j) && typeof j[0] === 'string' ? [j[0], ''] : null;
        if (!row || typeof row[0] !== 'string') return null;
        const v = { t: Array.from(row[0].replace(CTRL, ' ').trim()).slice(0, MAXLEN * 2).join(''), s: String(row[1] || '').slice(0, 2) };
        trCache.set(k, v); if (trCache.size > 5000) trCache.delete(trCache.keys().next().value);
        return v;
      })
      .catch(() => null)
      .finally(() => trWait.delete(k));
    trWait.set(k, p);
    return p;
  }
  function online() { const t = Date.now(); let n = 0; for (const [id, ts] of seen) { if (t - ts > ONLINE_MS) seen.delete(id); else n++; } return n; }

  function handle(req, res) {
    const out = (code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4096) { try { req.destroy(); } catch (_) {} } });
    req.on('end', () => {
      try {
        let d = {}; try { d = JSON.parse(body || '{}'); } catch (_) {}
        if (!d || typeof d !== 'object') d = {};
        if (['name', 'op', 'text', 'to', 'tn', 'target', 'since', 'min', 'n', 'initData', 'why'].some((k) => d[k] != null && typeof d[k] === 'object')) return out(400, { ok: false, error: 'bad_type' });
        const id = profileAuth(String(d.initData || ''));
        if (!id) return out(403, { ok: false, error: 'auth' });
        if (!allowed(id)) return out(403, { ok: false, error: 'forbidden' });
        const op = String(d.op || 'poll'), adm = ADMINS.has(id), now = Date.now();
        seen.set(id, now);
        const b = banOf(id);
        const since = Math.max(0, Math.floor(Number(d.since) || 0));
        const base = () => ({ ok: true, voice: voice ? 1 : 0, dels, head: seq, online: online(), adm, ...(b ? { banned: { until: b.until || 0, why: b.why || '' } } : {}) });
        if (op === 'poll') return out(200, { ...base(), msgs: view(since, POLL_MAX, id), ...(since > seq ? { reset: 1 } : {}) });
        if (op === 'tr') {   // WC-TR
          const lang = String(d.lang || '').slice(0, 2);
          const ns = new Set((Array.isArray(d.ns) ? d.ns : []).slice(0, 20).map((x) => Math.floor(Number(x) || 0)));
          if (!TRL.has(lang)) return out(200, { ...base(), ok: false, error: 'lang' });
          const list = msgs.filter((m) => ns.has(m.n) && m.tx && (!m.to || m.id === id || m.to === id));
          Promise.all(list.map((m) => tr1(m, lang).then((v) => [m.n, v])))
            .then((r) => out(200, { ...base(), tr: Object.fromEntries(r.filter((x) => x[1])) }))
            .catch(() => { try { out(200, { ...base(), tr: {} }); } catch (_) {} });
          return;
        }
        if (op === 'vtoken') {
          if (!voice) return out(200, { ...base(), ok: false, error: 'no_voice' });
          const vb = banOf('v' + id) || b;
          const meta = badge(id);
          return out(200, { ...base(), ok: true, url: voice.url, room: VROOM, token: voice.token(VROOM, id, cleanName(d.name), meta, !vb), canSpeak: !vb });
        }
        if (op === 'send') {
          if (b) return out(200, { ...base(), ok: false, error: 'banned' });
          let text = Array.from(String(d.text || '').replace(CTRL, ' ').replace(/\s+/g, ' ').trim()).slice(0, MAXLEN).join('').trim();
          if (!text) return out(200, { ...base(), ok: false, error: 'empty' });
          const to = String(d.to || '').replace(/\D/g, '');   // WC-DM
          if (d.to && (!/^\d{3,20}$/.test(to) || to === id || !allowed(to))) return out(200, { ...base(), ok: false, error: 'to' });
          const wait = GAP_MS - (now - (lastSend.get(id) || 0));
          if (wait > 0) return out(200, { ...base(), ok: false, error: 'rate', wait });
          if (!adm && LINK.test(text)) return out(200, { ...base(), ok: false, error: 'link' });
          let masked = false;
          if (!adm && dirty(text)) {
            text = maskWords(text); masked = true;
            const k = (strikes.get(id) || 0) + 1; strikes.set(id, k);
            if (k >= 5) { bans[id] = { until: now + 10 * 60000, why: 'авто: мат', by: 'auto' }; saveBans(); strikes.delete(id); jr({ op: 'autoban', id }); }
          }
          lastSend.set(id, now);
          const tm = to ? [...msgs].reverse().find((x) => x.id === to) : null;
          const m = { n: ++seq, id, nm: cleanName(d.name), ...badge(id), ...(adm ? { a: 1 } : {}), ...(to ? { to, tn: tm ? tm.nm : cleanName(d.tn) } : {}), ts: now, tx: text };
          msgs.push(m); if (msgs.length > KEEP) msgs.shift();
          try { fs.appendFileSync(F_LOG, JSON.stringify(m) + '\n'); } catch (_) {}
          return out(200, { ...base(), sent: m.n, masked, msgs: view(since, POLL_MAX, id) });
        }
        // дальше только админы
        if (!adm) return out(403, { ok: false, error: 'admin' });
        if (op === 'ban') {
          const tg = String(d.target || '').replace(/\D/g, '');
          if (!/^\d{3,20}$/.test(tg) || ADMINS.has(tg)) return out(200, { ...base(), ok: false, error: 'target' });
          const min = Math.max(0, Math.min(525600, Math.floor(Number(d.min) || 0)));
          bans[tg] = { until: min ? now + min * 60000 : 0, why: String(d.why || '').slice(0, 80), by: id };
          saveBans(); jr({ op: 'ban', by: id, target: tg, min, why: bans[tg].why });
          return out(200, { ...base(), bannedId: tg, min });
        }
        if (op === 'vmute' || op === 'vunmute') {
          const tg = String(d.target || '').replace(/\D/g, '');
          if (!voice || !/^\d{3,20}$/.test(tg) || ADMINS.has(tg)) return out(200, { ...base(), ok: false, error: 'target' });
          if (op === 'vmute') { const min = Math.max(0, Math.min(525600, Math.floor(Number(d.min) || 0))); bans['v' + tg] = { until: min ? now + min * 60000 : 0, why: String(d.why || '').slice(0, 80), by: id, voice: 1 }; saveBans(); jr({ op: 'vmute', by: id, target: tg, min }); voice.mute(VROOM, tg).catch(() => {}); }
          else { delete bans['v' + tg]; saveBans(); jr({ op: 'vunmute', by: id, target: tg }); voice.unmute(VROOM, tg).catch(() => {}); }
          return out(200, { ...base(), ok: true });
        }
        if (op === 'unban') {
          const tg = String(d.target || '').replace(/\D/g, '');
          delete bans[tg]; saveBans(); jr({ op: 'unban', by: id, target: tg });
          return out(200, { ...base(), unbanned: tg });
        }
        if (op === 'del') {
          const n = Math.floor(Number(d.n) || 0); const i = msgs.findIndex((m) => m.n === n);
          if (i >= 0) { const m = msgs[i]; msgs.splice(i, 1); dels.push(n); if (dels.length > 30) dels.shift(); try { fs.appendFileSync(F_LOG, JSON.stringify({ n: m.n, del: 1, ts: now }) + '\n'); } catch (_) {} jr({ op: 'del', by: id, n, target: m.id, tx: m.tx }); }
          return out(200, { ...base(), deleted: n });
        }
        if (op === 'bans') return out(200, { ...base(), list: Object.entries(bans).map(([k, v]) => ({ id: k, ...v })) });
        return out(400, { ok: false, error: 'op' });
      } catch (e) { console.error('[wchat]', e && e.stack); try { if (!res.headersSent) out(500, { ok: false }); } catch (_) {} }
    });
  }
  console.log('[wchat] запущен, сообщений в памяти:', msgs.length, 'банов:', Object.keys(bans).length);
  return { handle, ADMINS, banOf };
}
