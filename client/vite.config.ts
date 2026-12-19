import { defineConfig } from 'vite';
import i18nLangs from './tools/vite-i18n-langs.mjs';
import i18nDom from './tools/vite-i18n-dom.mjs';   // Claude 21.10: язык: русские строки из кода по чанку на язык (src/dom-i18n.ts)   // 14.10: переводы — по чанку на язык (src/i18n.ts)

const base = process.env.VITE_BASE ?? '/';
const BUILD_STAMP = String(Date.now());   // CE-UX: один штамп на сборку — и для картинок, и для проверки «вышла новая версия»
// FAST-ENTRY 08.12 (Олег: «вход мгновенный»): основной код игры (src/main.ts) грузится динамически ПОСЛЕ профиля и языка —
// цепочка шла по очереди. Плагин дописывает в index.html <link rel="modulepreload"> на его файлы: браузер качает и
// разбирает их сразу, параллельно профилю. Порядок запуска модулей не меняется (preload не исполняет код).
const fastEntry = () => ({
  name: 'fast-entry-preload',
  apply: 'build' as const,
  transformIndexHtml: {
    order: 'post' as const,
    handler(_html: string, ctx: { bundle?: Record<string, any> }) {   // eslint-disable-line @typescript-eslint/no-explicit-any
      const b = ctx.bundle; if (!b) return [];
      const chunks = Object.values(b).filter((c: any) => c && c.type === 'chunk');   // eslint-disable-line @typescript-eslint/no-explicit-any
      const main = chunks.find((c: any) => /[\\/]src[\\/]main\.ts$/.test(String(c.facadeModuleId || '')));   // eslint-disable-line @typescript-eslint/no-explicit-any
      if (!main) return [];
      const entry = chunks.filter((c: any) => c.isEntry);   // eslint-disable-line @typescript-eslint/no-explicit-any
      const have = new Set<string>();
      const walk = (fn: string, into: Set<string>): void => { if (into.has(fn)) return; into.add(fn); const c: any = b[fn]; for (const i of (c?.imports || [])) walk(i, into); };   // eslint-disable-line @typescript-eslint/no-explicit-any
      for (const e of entry) walk((e as any).fileName, have);   // eslint-disable-line @typescript-eslint/no-explicit-any
      const need = new Set<string>(); walk((main as any).fileName, need);   // eslint-disable-line @typescript-eslint/no-explicit-any
      return [...need].filter((f) => !have.has(f)).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: '', href: base + f }, injectTo: 'head' as const }));
    },
  },
});
const versionFile = () => ({ name: 'ce-ux-version', generateBundle() { (this as unknown as { emitFile(f: { type: string; fileName: string; source: string }): void }).emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: BUILD_STAMP }) }); } });

export default defineConfig({
  base,
  plugins: [i18nLangs(), i18nDom(), versionFile(), fastEntry()],
  // `global` → globalThis: оставлено для совместимости сторонних модулей (раньше нужно было @ton/core).
  // slim 14.10: TON Connect (кошелёк) удалён вместе с генерацией tonconnect-manifest.json.
  // __ASSET_VER__ = a per-build stamp appended to public image URLs, so Telegram's aggressive
  // webview cache always refetches medals/icons after a redeploy (static names cache forever).
  define: { global: 'globalThis', __ASSET_VER__: JSON.stringify(BUILD_STAMP), __BUILD_STAMP__: JSON.stringify(BUILD_STAMP) },
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,   // Олег 30.09: карта исходников 10 МБ наружу не нужна
    // FAST-ENTRY 08.12: движок отдельно — его имя не меняется от выкладок игры, телефон берёт его из кэша
    rollupOptions: { output: { manualChunks(id: string) { if (/[\\/]node_modules[\\/](playcanvas|nipplejs)[\\/]/.test(id)) return 'engine'; return undefined; } } },
  },
});
