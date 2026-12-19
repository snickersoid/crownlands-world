// Чанки переводов по языкам — их собирает tools/vite-i18n-langs.mjs из src/i18n-data/*.json (см. src/i18n.ts).
declare module 'virtual:i18n-lang/*' {
  const bundle: { t: Record<string, string>; nl: Record<string, string>; rh: Record<string, string> };
  export default bundle;
}
