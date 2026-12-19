// ITEMS-2011 20.11.2026 (Дрон: «вещи больше не ремонтируются… когда у вещи 0 прочности она полностью ломается и падает в сумку;
// сломанную можно разобрать и получить 5% ресурсов от стоимости создания; сломанную пытаются надеть — пиши, что сломана, и предлагай разобрать»).
// Список сломанных вещей игрока: ключи 'w:<id>' (оружие), 'a:<id>' / 'b:<id>' (броня, щит), 'y:<тип>' (Державные вещи).
// surv:* — уходит в профиль вместе с сумкой. Прочность модели после поломки обнуляется в «целую», а сама вещь остаётся сломанной здесь,
// пока её не разберут или она не уйдёт из сумки (выпала при гибели, выброшена — сломанной и лежит, флаг едет в кучке).
const BRK_LS = 'surv:kw-broken';
/** NFT-LOCK 21.11 (Дрон): NFT-меч и NFT-щит не ломаются — прежние пометки «сломан» с них снимаются. */
const BRK_NEVER = new Set(['w:sword2h', 'b:armor-paladin-shield', 'a:armor-paladin-shield']);
export const brkList = (): string[] => { try { const v = JSON.parse(localStorage.getItem(BRK_LS) || '[]'); return Array.isArray(v) ? v.map(String).filter((x) => !BRK_NEVER.has(x)) : []; } catch { return []; } };
const brkSave = (a: string[]): void => { try { localStorage.setItem(BRK_LS, JSON.stringify([...new Set(a)].slice(-200))); } catch { /* */ } };
export const brkHas = (key: string): boolean => brkList().includes(key);
export const brkAdd = (key: string): void => { if (BRK_NEVER.has(key)) return; const a = brkList(); if (!a.includes(key)) { a.push(key); brkSave(a); } };
export const brkDel = (key: string): void => { const a = brkList(); if (a.includes(key)) brkSave(a.filter((x) => x !== key)); };
/** Доля ресурсов при разборе сломанной вещи (Дрон 20.11: 5%). */
export const BRK_SCRAP_PCT = 0.05;
