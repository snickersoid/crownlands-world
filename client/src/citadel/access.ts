// Claude 20.10 (Алексей): «Цитадель» — отдельная локация «Новых Земель»: огромный замок и оборона башнями (Tower Defense).
// Здесь только список доступа: модуль самой игры (citadel.ts) грузится лишь при входе.
/** Кому открыта Цитадель. Алексей 20.10: пока только ему; 21.10 — открыл Олегу (<ADMIN_TG_ID>) и Дрону (446223925) на пробу. Игрокам — нет. */
const NO_DEV = (import.meta as unknown as { env?: { VITE_NO_DEV?: string } }).env?.VITE_NO_DEV === '1';   // Дрон 31.10: после обнуления разработчикам как всем
export const CITADEL_IDS = new Set<string>(NO_DEV ? [] : ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925']);
/** Робот-тестер песочницы: вход прямым вызовом __kw.enterCitadel(). */
export const CITADEL_TEST = new Set<string>(['9000000001', '9100000004']);
export const citadelAllowed = (uid: string): boolean => CITADEL_IDS.has(uid) || CITADEL_TEST.has(uid);
