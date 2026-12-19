/** Олег 07.10: вместо эмодзи 📜 — картинка свитка (рендер модели Meshy 2SRP5W). Только для строк, которые уходят в innerHTML. */
export const SCROLL_IMG = '<img src="assets/icons/scroll.png" alt="📜" draggable="false" style="height:1.2em;width:1.2em;vertical-align:-0.24em;object-fit:contain;pointer-events:none">';
export const scrollIco = (html: string): string => html.replace(/📜/g, SCROLL_IMG);
