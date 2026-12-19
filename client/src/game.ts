import * as pc from 'playcanvas';
import { installSkinWeightsFix } from './skin-weights-fix';
import { ModelStore, LAZY_PREVIEW_KEYS, type ModelKey } from './assets/models';
import { requireLandscape } from './systems/rotate-gate';
// NOLOBBY3 01.12 (Дрон: «удали полностью лобби из кода»): лобби, экран героя, выбор тела, 3D-оружейная, её магазин,
// инвентарь и профиль удалены; game.ts только считает лорда (тело + облик + оружие из слотов) и сразу открывает мир.
import { HEROES, heroById, STAGE_ARCHER_RIG, STAGE_MAGE_RIG, IS_STAGE, STAGE_BODIES, bodySex, BODY_MODEL, BODY_WEAPON_ROT, type HeroDef, type BodySex } from './heroes';
import { openKingdoms, closeKingdoms, setKwRelook, relookKingdoms } from './kingdoms';
import { noobSkinLocked, type KwHero } from './kingdom-world';
import { WEAPONS, SKINS, ARMORS, WPN_MOVED, noShieldWeapon, twoHandSwordWeapon, backArmorId, KING_PACK_ITEMS, hasKingPack, kingLocked, kwBoughtHas, relicItems, relicStrip, hydraItems, zbtItems, WAGON_ID, wagonTester, sgState, sgOwned, sgStopped } from './weapons';
import type { SkinDef } from './weapons';
import { t } from './i18n';

/** Геометрия луков для механики выстрела (HumanoidRig.setBow): [знак локальной X «спинки»
 *  лука (к цели), локальный X рукояти]. KayKit 'bow' — рога в −X; 'bow-forest' — рога в +X. */
const BOW_GEOM: Partial<Record<ModelKey, [number, number]>> = { 'bow': [1, 0.01], 'bow-forest': [-1, -0.15], 'bow-forest-g': [-1, -0.15], 'bow-eldritch': [-1, -0.15] };

/**
 * Победители турнира (Telegram id) — им в инвентарь автоматически выдаются
 * ТОП огненно-золотые оружия для лучника и рыцаря (WEAPONS.golden).
 * Выдача косметическая (модель+свечение), поэтому клиентской проверки id хватает.
 */
const GOLDEN_GRANT_IDS = new Set<string>([
  '866564269', '7440774580', '446223925', '652614590', '5351850379', '6420904362',
  '571554981', '7220299344', '2025344251', '482678268', '1657473399', '973357497',
]);
const GOLDEN_GRANT_ITEMS = WEAPONS.filter((w) => w.golden).map((w) => w.id);

/**
 * Игроки (Telegram id), которым в инвентарь автоматически выдаётся ТОП броня
 * для лучника и рыцаря (ARMORS.fiery). При надевании боец горит огненно-фиолетовым.
 * Выдача косметическая, поэтому клиентской проверки id достаточно.
 */
const PURPLE_GRANT_IDS = new Set<string>([
  '<ADMIN_TG_ID>', '1025676300', '6740860635', '8296945472', '5490758098',
  '5943995738', '2050345884', '5198089167', '463661865', '7220299344',
]);
const PURPLE_GRANT_ITEMS = ARMORS.filter((a) => a.fiery).map((a) => a.id);

// Лиги = ТЕ ЖЕ PvP-лиги Crownville (server/game.js LEAGUE_DEFS, задал Олег).
// Ранг по боевой силе королевства (army.power из Crownville). Названия / иконки /
// цвета / пороги зеркалят Crownville 1:1 — отдельных лиг в Survivors НЕТ.
// Цвет лиги красит рыцаря и аватар владельца. Радуга от красного (низшая) к синему.
export interface League { key: string; name: string; icon: string; color: string; min: number; }
const LEAGUES: League[] = [
  { key: 'pauper',   name: t('g.league-pauper'),   icon: '🥫', color: '#ff4d4d', min: 0 },
  { key: 'bronze',   name: t('g.league-bronze'),   icon: '🥉', color: '#ff8a2b', min: 1_000 },
  { key: 'silver',   name: t('g.league-silver'),   icon: '🥈', color: '#ffd21f', min: 10_000 },
  { key: 'gold',     name: t('g.league-gold'),     icon: '🥇', color: '#46d16a', min: 100_000 },
  { key: 'platinum', name: t('g.league-platinum'), icon: '💎', color: '#2fc7e0', min: 1_000_000 },
  { key: 'legend',   name: t('g.league-legend'),   icon: '👑', color: '#4a7bff', min: 5_000_000 },
];
/** Возвращает лигу по боевой мощи (берём наивысшую, чей порог достигнут). */
export function leagueForPower(power: number): League {
  const p = Math.max(0, Number(power) || 0);
  let out = LEAGUES[0]!;
  for (const l of LEAGUES) { if (p >= l.min) out = l; }
  return out;
}

export class Game {
  private app: pc.Application;
  private models!: ModelStore;
  /** Полные параметры героев из Crownville (для экрана «Параметры» и NFT-реликта). */
  private heroStats: {
    name?: string; heroes?: Record<string, number>;
    commanderLevel?: number; guardianLevel?: number; power?: number; totalTroops?: number;
    city?: { thLevel?: number; fortressLevel?: number; fortressBonus?: number; buildingCount?: number } | null;
    battles?: { total?: number; won?: number; lost?: number; winRate?: number } | null;
    packs?: string[]; relic?: { kind?: string; level?: number } | null;
  } | null = null;
  private heroStatsReady: Promise<void> | null = null;

  private readonly quality: 'low' | 'medium' | 'high';
  private readonly low: boolean;   // самый лёгкий пресет
  private readonly high: boolean;  // максимум эффектов
  private isApple = false;

  constructor(canvas: HTMLCanvasElement) {
    // Пресет качества: из настроек (localStorage) или 'auto' → по устройству.
    let stored: string | null = null;
    try { stored = localStorage.getItem('survivors:quality'); } catch { /* ignore */ }
    const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
    if (stored === 'low' || stored === 'medium' || stored === 'high') {
      this.quality = stored;
    } else {
      // 'auto' или не задано — стартовая догадка по устройству, дальше замер FPS уточнит.
      this.quality = isMobile ? 'low' : 'high';
    }
    this.low = this.quality === 'low';
    this.high = this.quality === 'high';
    this.app = new pc.Application(canvas, {
      mouse: new pc.Mouse(canvas),
      touch: new pc.TouchDevice(canvas),
      keyboard: new pc.Keyboard(window),
      graphicsDeviceOptions: {
        antialias: !this.low,
        powerPreference: 'high-performance',
        alpha: true, // прозрачный холст: на экране выбора героя сквозь него виден DOM-фон комнаты
      },
    });
    installSkinWeightsFix(this.app); // Mali: веса костей без нормализации → модели «столбом до неба»

    this.app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    // Плотность пикселей: телефон 1x, средний до 1.5x, максимум до 2x.
    this.app.graphicsDevice.maxPixelRatio = this.low ? 1 : (this.high ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 1.5));
    // iOS Safari/WKWebView часто прячет WEBGL_debug_renderer_info -> детектим по UA (надёжно).
    this.isApple = /iPhone|iPad|iPod/i.test(navigator.userAgent) || ((navigator as unknown as { platform?: string }).platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
    try {
      const _gd = this.app.graphicsDevice as unknown as { gl?: WebGLRenderingContext };
      const _gl = _gd.gl;
      if (_gl) { const _ext = _gl.getExtension('WEBGL_debug_renderer_info'); const _r = String(_ext ? _gl.getParameter((_ext as unknown as { UNMASKED_RENDERER_WEBGL: number }).UNMASKED_RENDERER_WEBGL) : _gl.getParameter(_gl.RENDERER)); this.isApple = this.isApple || /apple/i.test(_r); }
    } catch { /* */ }
    if (this.isApple) {
      // iOS/iPadOS WebGL: жёсткий лимит GPU-памяти. Большой фреймбуфер (pixelRatio) + тени 2048 + много моделей -> WEBGL_CONTEXT_LOST. Держим консервативно.
      this.app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
    }

    // Claude 20.10 (resize): холст и буферы пересоздаём один раз, когда окно перестало менять размер (см. kingdom-world.ts)
    let rzT = 0;
    window.addEventListener('resize', () => { clearTimeout(rzT); rzT = window.setTimeout(() => this.app.resizeCanvas(), 250); });

    // Ограничение кадровой частоты. Без него PlayCanvas рендерит на частоте
    // дисплея — на телефонах с экранами 90/120 Гц это лишние кадры, от которых
    // греется GPU. 60 к/с в бою визуально не отличить от 120, а нагрев заметно
    // ниже; вне боя (меню/лобби/итоги) хватает 30. Тепло падает без потери игры.
    this.app.maxDeltaTime = 1 / 20; // защита от скачка физики после лага/сворачивания
    this.installFpsCap();
    this.installContextLossRecovery();
  }

  /** Целевая длительность кадра, мс. В бою 60 к/с, в меню — 30 (экономим тепло/батарею). */
  private get frameCapMs(): number {
    return 1000 / 30;   // slim 14.10: боя нет — лобби и оружейная живут на 30 к/с
  }

  /**
   * Оборачивает внутренний тик PlayCanvas, чтобы пропускать «лишние» кадры на
   * дисплеях с высокой частотой. Пропущенный кадр только перепланирует rAF —
   * ни update, ни render не выполняются, поэтому падает и GPU-, и CPU-нагрузка.
   */
  private installFpsCap(): void {
    const app = this.app as unknown as { tick: FrameRequestCallback; frameRequestId?: number };
    const origTick = app.tick;
    let last = 0;
    const wrapped: FrameRequestCallback = (timestamp) => {
      const t = typeof timestamp === 'number' ? timestamp : performance.now();
      const capMs = this.frameCapMs;
      // -1 мс допуск: иначе на 60 Гц дисплее округление выкидывало бы каждый 2-й кадр.
      if (last !== 0 && (t - last) < capMs - 1) {
        app.frameRequestId = requestAnimationFrame(wrapped);
        return;
      }
      last = t;
      origTick(timestamp);
    };
    app.tick = wrapped;
  }

  /**
   * WebGL-контекст на iOS WKWebView убивается при нехватке GPU-памяти. Слабые
   * телефоны (напр. iPhone 13 mini) не могут его восстановить — сцена остаётся
   * чёрной. По решению владельца геймплей НЕ режем и страницу НЕ перезагружаем
   * (перезагрузка на таких телефонах вешает намертво). Вместо этого: даём 2.5с
   * на честное самовосстановление (свёрнутое приложение на нормальном телефоне
   * вернётся), и если контекст всё ещё потерян — показываем понятное сообщение
   * «устройство не поддерживается» вместо чёрного экрана/зависания.
   */
  private installContextLossRecovery(): void {
    try {
      const gd = this.app.graphicsDevice as unknown as { canvas?: HTMLCanvasElement; gl?: { isContextLost?: () => boolean } };
      const canvas = gd.canvas;
      if (!canvas) return;
      let shown = false;
      const showUnsupported = (): void => {
        if (shown) return;
        shown = true;
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0a0f0a;color:#e8eefc;font:600 15px system-ui,-apple-system,sans-serif;text-align:center;padding:28px;line-height:1.5';
        ov.innerHTML = '<div style="font-size:42px">\uD83D\uDCF1\uD83D\uDC94</div>'
          + '<div style="font-size:17px;font-weight:800">\u0423\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u043E \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u0442\u0441\u044F</div>'
          + '<div style="max-width:320px;opacity:.85">\u041A \u0441\u043E\u0436\u0430\u043B\u0435\u043D\u0438\u044E, \u0432\u0430\u0448\u0430 \u043C\u043E\u0434\u0435\u043B\u044C \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0430 \u043F\u043E\u043A\u0430 \u043D\u0435 \u0442\u044F\u043D\u0435\u0442 3D-\u0432\u0435\u0440\u0441\u0438\u044E \u0438\u0433\u0440\u044B. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0437\u0430\u0439\u0442\u0438 \u0441 \u0434\u0440\u0443\u0433\u043E\u0433\u043E \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0430 \u0438\u043B\u0438 \u043F\u043B\u0430\u043D\u0448\u0435\u0442\u0430.</div>';
        const btn = document.createElement('button');
        btn.textContent = '\u0417\u0430\u043A\u0440\u044B\u0442\u044C';
        btn.style.cssText = 'margin-top:6px;padding:11px 28px;border:0;border-radius:12px;background:#e8c44a;color:#20160a;font-weight:800;font-size:15px';
        btn.addEventListener('click', () => { try { (window as unknown as { Telegram?: { WebApp?: { close?: () => void } } }).Telegram?.WebApp?.close?.(); } catch { /* */ } });
        ov.appendChild(btn);
        document.body.appendChild(ov);
      };
      canvas.addEventListener('webglcontextlost', (e: Event) => {
        // preventDefault \u2014 \u0441\u0442\u0430\u043D\u0434\u0430\u0440\u0442\u043D\u043E; \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u0435 \u041D\u0415 \u0438\u043D\u0438\u0446\u0438\u0438\u0440\u0443\u0435\u043C \u0438 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443 \u041D\u0415 \u043F\u0435\u0440\u0435\u0437\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C.
        e.preventDefault();
        try { (window as unknown as { __glLostRep?: (w: string) => void }).__glLostRep?.('webglcontextlost'); } catch { /* */ }   // Claude 20.10: в журнал
        window.setTimeout(() => {
          let lost = true;
          try { lost = gd.gl?.isContextLost ? gd.gl.isContextLost() : true; } catch { lost = true; }
          if (lost) showUnsupported();
        }, 2500);
      }, false);
      // Контекст вернулся, но в Safari текстуры GLB перезалить нечем (blob-картинки уже отозваны) —
      // модели становятся чёрными. Авто-перезагрузку не делаем (решение владельца), даём кнопку.
      canvas.addEventListener('webglcontextrestored', () => {
        if (IS_STAGE) return;   // Дрон 30.09: на стейдже (Открытый мир) плашку «Графика сбросилась» не показываем
        if (shown || document.getElementById('gl-restored-bar')) return;
        const bar = document.createElement('button');
        bar.id = 'gl-restored-bar';
        bar.textContent = t('g.gl-restored');
        bar.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 64px);transform:translateX(-50%);z-index:100000;padding:10px 16px;border:0;border-radius:12px;background:#e8c44a;color:#20160a;font:800 14px system-ui,-apple-system,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.5)';
        bar.addEventListener('click', () => { try { location.reload(); } catch { /* */ } });
        document.body.appendChild(bar);
      }, false);
    } catch { /* */ }
  }

  async start(): Promise<void> {
    // NOLOBBY3 01.12: лобби нет — ни 3D-оружейной, ни её моделей; холст игры сразу 2×2 (мир рисует свой).
    try { sessionStorage.removeItem('surv:menu'); sessionStorage.removeItem('surv:hv-reenter'); } catch { /* */ }   // флаги прежнего лобби
    this.models = new ModelStore(this.app);
    this.app.start();
    this.freeLobbyForWorld();
    document.getElementById('preloader')?.classList.add('hidden');
    void this.loadHeroStats();
    this.enterWorld();
  }

  /**
   * Загружает полные параметры героев игрока из Crownville (/mp/herostats/:id):
   * уровни всех героев, боевую мощь (со снаряжением/шмотками), город, битвы и
   * наличие эксклюзивного реликта (Crown Guardian). Тихо деградирует.
   */
  private loadHeroStats(): Promise<void> {
    if (this.heroStatsReady) return this.heroStatsReady;
    this.heroStatsReady = (async () => {
      try {
        const u = (window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user || {};
        const uid = String(u.id || '');
        if (!uid) return;
        const host = (typeof location !== 'undefined' && location.host) ? location.host : 'test.crownville.online';
        const httpProto = (typeof location !== 'undefined' && location.protocol === 'http:') ? 'http://' : 'https://';
        const ac = new AbortController();
        const to = setTimeout(() => ac.abort(), 4000);
        const r = await fetch(`${httpProto}${host}/mp/herostats/${encodeURIComponent(uid)}`, { signal: ac.signal }).finally(() => clearTimeout(to));
        const d = await r.json() as { stats?: NonNullable<Game['heroStats']> | null };
        if (d && d.stats) this.heroStats = d.stats;
      } catch { /* нет связи с Crownville — параметры недоступны */ }
    })();
    return this.heroStatsReady;
  }

  /** localStorage-ключ экипировки героя. */
  private equipKey(heroId: string): string { return 'surv:equip:' + heroId; }

  /**
   * Купленные в Оружейной предметы (id). Пока цены не заданы и покупок нет —
   * набор пуст у всех, поэтому надеть/держать в слоте ничего нельзя.
   * Покупка позже будет добавлять id сюда (surv:owned).
   */
  private getOwned(): Set<string> {
    let owned: Set<string>;
    try { const v = JSON.parse(localStorage.getItem('surv:owned') || '[]'); owned = new Set(Array.isArray(v) ? v : []); } catch { owned = new Set(); }
    // Победителям турнира выдаём ТОП огненно-золотые оружия автоматически.
    if (GOLDEN_GRANT_IDS.has(this.myTgId())) { for (const id of GOLDEN_GRANT_ITEMS) owned.add(id); }
    // Отмеченным игрокам выдаём ТОП огненно-фиолетовую броню автоматически.
    if (PURPLE_GRANT_IDS.has(this.myTgId())) { for (const id of PURPLE_GRANT_ITEMS) owned.add(id); }
    // Щитоносцам-реликтам (владельцам Crown Guardian, «щит-реликт») тоже выдаём
    // ТОП броню на рыцаря и лучника — задача Олега: все с реликтом получают броню.
    if (this.heroStats?.relic) { for (const id of PURPLE_GRANT_ITEMS) owned.add(id); }
    // Дрон 08.10: набор короля с пресейла — его предметы свои только у покупателей, остальным не достаются никак.
    const king = hasKingPack();
    for (const id of KING_PACK_ITEMS) { if (king || kwBoughtHas(id)) owned.add(id); else owned.delete(id); }   // CE-PACKSHOP
    for (const id in WPN_MOVED) if (owned.has(id)) owned.add(WPN_MOVED[id]!);   // убранное оружие засчитано заменой
    for (const id of hydraItems()) owned.add(id);   // hydra 30.10: оружие и щит HydraNFT из кошелька
    for (const id of relicItems()) owned.add(id);   // Олег 13.10: реликтовые NFT Crownville 1.0 — меч и щит свои и здесь
    for (const id of ['skin-warrior', 'skin-rider']) if (kingLocked(id)) owned.delete(id);   // Олег 15.10: облики паков — только у купивших пак
    for (const id of zbtItems()) owned.add(id);   // Дрон 13.10 (10): одноручный меч, лук и посох свои у всех в ЗБТ
    if (this.myTgId() === '446223925') owned.add('skin-warlord');   // WARLORD 23.11 (Дрон): облик «Полководец» — выдан Дрону, не продаётся
    if (this.myTgId() === '446223925') owned.add('skin-spirit');   // Дрон 22.10: облик «Дух в мантии» — выдан Дрону, не продаётся
    if (!wagonTester()) owned.delete(WAGON_ID);   // Олег 15.10: повозка пока только у тестеров
    owned.delete('armor-knight-plate');   // NO-GNOME 19.11 (Дрон: «что это за гном, удали из игры»): латы рыцаря (облик-гном) убраны из игры совсем
    return relicStrip(owned);
  }

  /** Telegram id текущего игрока (строкой). */
  private myTgId(): string {
    try { return String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id?: number } } } } }).Telegram?.WebApp?.initDataUnsafe?.user?.id || ''); } catch { return ''; }
  }

  /** Модель брони «на спину» из слота (для Открытого мира) или undefined. */
  private equippedBackArmor(heroId: string): ModelKey | undefined {
    const id = this.getEquip(heroId).armor;
    const def = id ? ARMORS.find((a) => a.id === id) : undefined;
    if (def?.back) return def.model;
    // SG-FIX 09.11: надетый щит-грейд — на спину (модель обычного щита), если в руке не лук/посох/двуручное
    if (IS_STAGE && !sgStopped()) { const b = sgState().armsEq.b; if (b && sgOwned(b)) { const wm = this.equippedWeaponModel(heroId, true); if (!wm || !(noShieldWeapon(wm) || twoHandSwordWeapon(wm))) return 'shield' as ModelKey; } }
    return undefined;
  }

  /** Текущая экипировка героя: { weapon?, armor?, skill?, skin? } — только из купленных предметов. */
  private getEquip(heroId: string): Record<string, string> {
    let raw: Record<string, string> = {};
    try { const v = JSON.parse(localStorage.getItem(this.equipKey(heroId)) || '{}'); if (v && typeof v === 'object') raw = v; } catch { /* */ }
    const owned = this.getOwned();
    const eq: Record<string, string> = {};
    if (raw.weapon && WPN_MOVED[raw.weapon]) raw.weapon = WPN_MOVED[raw.weapon]!;
    for (const [slot, id] of Object.entries(raw)) { if (owned.has(id)) eq[slot] = id; }
    // Дрон 10.10 (11): лук и посох двуручные — щит с ними не носят
    if (eq.armor && !backArmorId(eq.armor) && noShieldWeapon(WEAPONS.find((w) => w.id === eq.weapon)?.model)) delete eq.armor;
    // Дрон 10.10 (14): двуручный меч со щитом не носят — остаётся щит
    if (eq.armor && !backArmorId(eq.armor) && twoHandSwordWeapon(WEAPONS.find((w) => w.id === eq.weapon)?.model)) delete eq.weapon;
    return eq;
  }

  /** Модель оружия, поставленного в слот (или undefined — берём родное героя). */
  private equippedWeaponModel(heroId: string, anyClass = false): ModelKey | undefined {
    const id = this.getEquip(heroId).weapon;
    if (!id) return undefined;
    // Дрон 08.10: чужое оружие надевается в Открытом мире и в оружейной (anyClass); в аренах — как пустой слот.
    const w = WEAPONS.find((x) => x.id === id);
    return w && (anyClass || w.classId === heroId) ? w.model : undefined;
  }

  /** Поворот чужого оружия в руке: у тел и «Короля» свой хват на каждый класс оружия, у остальных — как у героя этого класса. */
  private foreignWpnRot(eff: HeroDef, src: HeroDef): [number, number, number] | undefined {
    const body = (Object.keys(BODY_MODEL) as BodySex[]).find((k) => BODY_MODEL[k] === eff.model);
    if (body) return BODY_WEAPON_ROT[body][src.id] ?? src.weaponRot;
    const by = SKINS.find((k) => k.weaponRotBy && k.model === eff.model)?.weaponRotBy;
    return by?.[src.id] ?? src.weaponRot;
  }

  /** Скин, поставленный в слот (или undefined — родной вид героя). */
  private equippedSkin(heroId: string): SkinDef | undefined {
    const id = this.getEquip(heroId).skin;
    if (!id || kingLocked(id)) return undefined;
    if (((sgState().sgGoods?.gw || []) as string[]).includes('k:' + id)) return undefined;   // SKIN-WH 07.12 (Дрон: «почему он в облике, если облика нет в слоте?»): облик на складе не надет
    return SKINS.find((s) => s.id === id);
  }

  /**
   * Герой с учётом надетого скина-облика. Если у скина есть СВОЯ 3D-модель (напр.
   * Страж Леса), скин может переопределять облик/риг/оружие/масштаб. Обычные
   * скины-текстуры и скины без своей модели возвращают героя как есть.
   */
  /** Пол лучника на стейдже: 'm' — Страж Леса (Meshy forest-warden), 'f' — Берегиня Леса
   *  (Meshy beregina). Переключается тумблером в оружейной/на экране выбора. */
  private archerSex(): 'm' | 'f' {
    try { return localStorage.getItem('surv:archerSex') === 'f' ? 'f' : 'm'; } catch { return 'm'; }
  }
  /** Пол мага на стейдже: 'm' — Полночный Регент, 'f' — Ведьма (Meshy xPmjNX). */
  private mageSex(): 'm' | 'f' {
    try { return localStorage.getItem('surv:mageSex') === 'f' ? 'f' : 'm'; } catch { return 'm'; }
  }

  /** Активное тело (NOLOBBY3: без выбора — голый герой 'm', у прежде выбравших — 'f'). null — тел нет (прод). */
  private bodyActive(): BodySex | null {
    return STAGE_BODIES ? bodySex() : null;
  }
  private mainHeroIdx(): number {
    let mainId = 'knight';
    try { mainId = localStorage.getItem('surv:mainHero') || 'knight'; } catch { /* */ }
    return Math.max(0, HEROES.findIndex((x) => x.id === mainId));
  }
  /** NOLOBBY3: превью нет — модель «есть», если загружена или её грузит мир (kwAssume). */
  private hasOrFetch(k: ModelKey): boolean {
    return this.models.has(k) || this.kwAssume;
  }

  /** Дрон 11.11: модели лорда грузит мир — считаем их «есть». */
  private kwAssume = false;
  private freeLobbyForWorld(): void {
    try {
      const ok = this.models.release();
      this.app.setCanvasFillMode(pc.FILLMODE_NONE);
      this.app.resizeCanvas(2, 2);
      console.log('[nolobby] game canvas freed for world, models released:', ok);
    } catch { /* */ }
  }
  /** Мир закрыт (kingdoms.ts closeKingdoms). NOLOBBY3: лобби под миром нет — возвращать нечего. */
  onWorldClosed(): void { /* NOLOBBY3 */ }

  private kwNoSkin = false;
  private effectiveHero(hero: HeroDef): HeroDef {
    const skin = this.kwNoSkin ? undefined : this.equippedSkin(hero.id);
    let eff: HeroDef = hero;
    // Дрон 02.10 (стейдж): физическое тело (Мужчина/Женщина) — основа; прежние герои = скины на нём.
    const body = this.bodyActive();
    if (body) {
      // Meshy-облик (Командир/Страж Короны/Страж/Берегиня/Регент/Ведьма) поверх тела: меняется
      // только модель, риг/оружие/хват — от класса (скелеты одинаковые).
      if (skin?.model && !skin.model.startsWith('adv-') && this.hasOrFetch(skin.model)) {
        const pv = skin.previewModel && this.models.has(skin.previewModel) ? skin.previewModel : undefined;
        return { ...hero, model: skin.model, previewModel: pv, animSrc: undefined, scale: skin.scale ?? hero.scale, tint: undefined,
          ...(skin.weaponRotBy ? { weaponRot: skin.weaponRotBy[hero.id] ?? hero.weaponRot, previewGrip: undefined, rigPosture: false } : {}) };
      }
      // Без облика (или с текстурным KayKit-скином, который на тело не ложится) — само тело.
      if (!skin?.model && this.hasOrFetch(BODY_MODEL[body])) {
        return {
          ...hero, model: BODY_MODEL[body], previewModel: undefined, animSrc: undefined, tint: undefined,
          weaponRot: BODY_WEAPON_ROT[body][hero.id] ?? hero.weaponRot, previewGrip: undefined, rigPosture: false,
        };
      }
    }
    if (skin?.model && this.hasOrFetch(skin.model)) {
      eff = {
        ...hero,
        model: skin.model,
        previewModel: skin.previewModel ?? hero.previewModel,
        scale: skin.scale ?? hero.scale,
        weapon: skin.weapon ?? hero.weapon,
        weaponHand: skin.weaponHand ?? hero.weaponHand,
        weaponScale: skin.weaponScale ?? hero.weaponScale,
        weaponRot: skin.weaponRotBy?.[hero.id] ?? skin.weaponRot ?? hero.weaponRot,
        archerRig: skin.archerRig ?? hero.archerRig,
        // Скин со своим ригом (Страж Леса) не берёт чужие KayKit-анимации — свой скелет.
        animSrc: skin.archerRig ? undefined : hero.animSrc,
        tint: skin.noTint ? undefined : hero.tint,
      };
    }
    // Страж Короны (стейдж) + KayKit-скин варвара со своей моделью (adv-*): возвращаем
    // KayKit-анимации и хват оружия под handslot, процедурный риг не нужен.
    // То же для Полночного Регента (маг на стейдже): KayKit-скин мага → прод-хват и каст-анимации.
    if (eff.meleeRig && eff.model.startsWith('adv-')) {
      eff = hero.id === 'mage'
        ? { ...eff, meleeRig: false, previewModel: undefined, animSrc: eff.animSrc ?? ['adv-move', 'adv-ranged', 'adv-general', 'adv-melee'], weaponRot: undefined, weaponScale: undefined }
        : { ...eff, meleeRig: false, previewModel: undefined, animSrc: eff.animSrc ?? ['adv-move', 'adv-melee', 'adv-general'], weaponRot: hero.id === 'knight' ? undefined : [180, 0, 0], weaponScale: undefined, weaponGrip: undefined };
    }
    // Женский облик лучника (СТЕЙДЖ): Берегиня Леса вместо Стража Леса. Тот же скелет →
    // лук в левой руке и поза стрельбы работают; меняются только меш+текстура (превью/бой).
    if (hero.id === 'archer' && STAGE_ARCHER_RIG && this.archerSex() === 'f' && (this.kwAssume || this.models.has('beregina-anim'))) {
      eff = {
        ...eff,
        model: 'beregina-anim',
        // Превью = тот же ригнутый меш (лук в левом кулаке), как у Стража (Олег 28.09).
        // Пока детальная Берегиня догружается фоном — её же боевая, а не статичный Страж.
        previewModel: eff.previewModel && this.models.has('beregina') ? 'beregina' : (LAZY_PREVIEW_KEYS.length ? undefined : eff.previewModel),
      };
    }
    // Женский облик мага (СТЕЙДЖ): Ведьма вместо Полночного Регента (тот же скелет/хват посоха).
    // Только поверх родного Регента — KayKit-скин мага (adv-*) не подменяем.
    if (hero.id === 'mage' && STAGE_MAGE_RIG && this.mageSex() === 'f' && eff.model === 'regent-anim' && (this.kwAssume || this.models.has('witch-anim'))) {
      eff = {
        ...eff,
        model: 'witch-anim',
        previewModel: eff.previewModel === 'regent' && this.models.has('witch') ? 'witch' : (LAZY_PREVIEW_KEYS.length ? undefined : eff.previewModel),
      };
    }
    return eff;
  }

  /** Герой-лорд для Открытого мира: облик/оружие/броня из слотов оружейной (surv:equip). */
  private kwHeroFor(rawHero: HeroDef): KwHero {
    // Учитываем надетый скин-облик и тумблер m/f (Берегиня Леса) — чтобы в
    // Открытый мир заходил тот же боевой облик/риг, что и в квестах.
    // Дрон 09.10: на Острове Нубов облики закрыты, пока не пойманы 3 курицы пешком — лорд входит в своём теле.
    this.kwNoSkin = noobSkinLocked();
    const picked = this.effectiveHero(rawHero);
    this.kwNoSkin = false;
    // Лучник-риг (Страж/Берегиня): в Открытый мир уходит тот же лук и механика выстрела,
    // что в аренах (Олег 28.09, п.9).
    const kwEq = this.equippedWeaponModel(rawHero.id, true);
    // Олег 15.10: лук из слота не успел догрузиться в лобби (повторный вход, «Слабая» графика) — раньше в руки шёл
    // родной меч героя; мир сам грузит оружие из слота, поэтому на стейдже берём его всегда.
    const kwWpn = (kwEq && (IS_STAGE || this.models.has(kwEq))) ? kwEq : picked.weapon;
    // Дрон 08.10 (стейдж): любое оружие на любом герое — тип атаки, рука и хват идут от оружия
    // (лук стреляет, посох кастует, меч/топор рубят); хват чужого оружия — как у героя его класса.
    const wpnKinds: NonNullable<KwHero['wpnKinds']> = {};
    for (const w of WEAPONS) {
      const m = w.model as string;
      // SLING2 19.11 (Дрон): праща метает камни — бросок как у посоха (снаряд из руки), хват прежний, рыцарский
      const attack = /bow/.test(m) ? 'bow' as const : /staff|wand|spellbook/.test(m) || m === 'sling' ? 'magic' as const : 'melee' as const;
      const cls = m === 'sling' ? 'knight' : attack === 'bow' ? 'archer' : attack === 'magic' ? 'mage' : /axe/.test(m) ? 'paladin' : 'knight';
      const own = cls === rawHero.id;
      const src = own ? picked : heroById(cls);
      wpnKinds[m] = { attack, own, rot: own ? src.weaponRot : this.foreignWpnRot(picked, src), scale: src.weaponScale, grip: src.weaponGrip };
      // Дрон 08.10: у «Короля» меч вдвое больше и двуручный — кисть под самой гардой (место на рукояти для второй руки).
      if (picked.model === 'king-anim' && (m === 'sword' || m === 'sword2h' || m === 'sword-steel')) {
        const k = wpnKinds[m]!, sc = (k.scale ?? 1) * 2;
        wpnKinds[m] = { ...k, scale: sc, grip: 0.585 * sc - 0.044, twoHand: true };
      } else if (m === 'sword2h' || m === 'sword-steel') {
        // Дрон 09.10: двуручный меч у любого героя — тяжёлый: в полтора раза крупнее, держат двумя руками.
        const k = wpnKinds[m]!;
        if (k.scale == null) wpnKinds[m] = { ...k, twoHand: true };
        else { const sc = k.scale * 1.5; wpnKinds[m] = { ...k, scale: sc, grip: 0.585 * sc - 0.044, twoHand: true }; }
      } else if (m === 'sword-1h-xl') {
        // FORGE-SW 20.11 (Дрон: «двуручный меч такой же, как одноручный, только намного больше»): модель одноручного ×2, двумя руками
        const k = wpnKinds[m]!, sc = (k.scale ?? 1) * 2;
        wpnKinds[m] = { ...k, scale: sc, grip: (k.grip ?? 0) * 2, twoHand: true };
      } else if (m === 'staff-arcane') {
        // Дрон 17.10: посох кристалла крупнее (хват и стойки — staffArcane в мире)
        const k = wpnKinds[m]!;
        wpnKinds[m] = { ...k, scale: (k.scale ?? 1) * 1.6 };
      }
    }
    const kwKind = IS_STAGE && kwWpn ? wpnKinds[kwWpn] : undefined;
    const ownArcher = !!picked.archerRig && picked.weaponHand === 'left';
    return {
      model: picked.model, animSrc: picked.animSrc,
      archerRig: kwKind ? (kwKind.own ? kwKind.attack === 'bow' && ownArcher : kwKind.attack === 'bow') : ownArcher,
      weapon: kwWpn, weaponScale: kwKind ? kwKind.scale : picked.weaponScale, weaponRot: kwKind ? kwKind.rot : picked.weaponRot, weaponGrip: kwKind ? kwKind.grip : picked.weaponGrip,
      wpnKinds: IS_STAGE ? wpnKinds : undefined, ownArcher,
      bowGeom: kwWpn ? BOW_GEOM[kwWpn] : undefined,
      // Тип атаки/кнопка под героя (Олег 29.09): топор рубит, маг кастует, лучник стреляет.
      attack: kwKind ? kwKind.attack : rawHero.id === 'archer' ? 'bow' : rawHero.ranged ? 'magic' : 'melee',
      meleeRig: !!picked.meleeRig,
      rigPosture: !!picked.rigPosture,
      backArmor: this.equippedBackArmor(rawHero.id),
      // Дрон 30.09: окно героя в мире — смена оружия/брони без выхода.
      // Дрон 02.10: оружие не надето в слот — руки пустые и опущены (только стейдж).
      bare: IS_STAGE && !kwEq,
      heroId: rawHero.id, defWeapon: picked.weapon, bowGeoms: BOW_GEOM as Record<string, [number, number]>,
    };
  }

  /**
   * NOLOBBY3 01.12 (Дрон: «удали полностью лобби из кода, выбор тела больше не требуется»): лобби, экрана героя
   * и выбора тела нет — после загрузки сразу Открытый мир своим героем (surv:mainHero) в теле голого героя;
   * всё остальное — облики. Модели лорда мир грузит сам (kwAssume).
   */
  private enterWorld(): void {
    const rawHero = HEROES[this.mainHeroIdx()]!;
    const kwHero = (): KwHero => { this.kwAssume = true; try { return this.kwHeroFor(rawHero); } finally { this.kwAssume = false; } };
    // Дрон 08.10: сменили облик в окне героя мира — облик меняется на месте; не вышло — мир пересобирается с новым лордом.
    setKwRelook(() => { void (async () => {
      let kh: KwHero | null = null;
      try { kh = kwHero(); } catch { /* */ }
      if (kh && await relookKingdoms(kh)) return;
      try { closeKingdoms(); } catch { /* */ }
      openKingdoms(kwHero());
    })(); });
    requireLandscape(() => { openKingdoms(kwHero()); });   // Дрон 11.10: мир — только в горизонтальном положении
  }

}
