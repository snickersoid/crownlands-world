// Claude 21.10: таблица перевода русских строк из кода — собирает tools/vite-i18n-dom.mjs из src/i18n-data/dom.json.
declare module 'virtual:i18n-dom/*' {
  const table: Record<string, string>;
  export default table;
}
