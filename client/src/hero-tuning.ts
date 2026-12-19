// Тюнинг облика героя из «Конструктора» (СТЕЙДЖ): масштаб, разворот корпуса (стойка)
// и угол профиля при стрельбе. Значения задаёт владелец в конструкторе и сохраняет —
// они применяются в бою (game.ts buildHero + player.ts поза лучника). Персист в
// localStorage, так что «сохранить при выпуске» переживает перезагрузку/деплой.

export interface HeroTune {
  /** множитель к боевому масштабу модели (1 = как есть). */
  scale: number;
  /** доп. разворот корпуса в градусах (стойка/поворот лицом). */
  yawOffset: number;
  /** для лучника: разворот корпуса при стрельбе (профиль к цели), градусы. */
  aimTurn: number;
}

/** Дефолт: без изменения масштаба, без разворота; профиль лучника при стрельбе 90°
 *  (задача Олега 2026-09-24 — стоять в профиль, кулак левой руки к противнику). */
export const DEFAULT_TUNE: HeroTune = { scale: 1, yawOffset: 0, aimTurn: 90 };

const KEY = (heroId: string): string => `surv:herotune:${heroId}`;

export function loadHeroTune(heroId: string): HeroTune {
  try {
    const raw = localStorage.getItem(KEY(heroId));
    if (!raw) return { ...DEFAULT_TUNE };
    const j = JSON.parse(raw) as Partial<HeroTune>;
    return {
      scale: typeof j.scale === 'number' ? j.scale : DEFAULT_TUNE.scale,
      yawOffset: typeof j.yawOffset === 'number' ? j.yawOffset : DEFAULT_TUNE.yawOffset,
      aimTurn: typeof j.aimTurn === 'number' ? j.aimTurn : DEFAULT_TUNE.aimTurn,
    };
  } catch { return { ...DEFAULT_TUNE }; }
}

export function saveHeroTune(heroId: string, tune: HeroTune): void {
  try { localStorage.setItem(KEY(heroId), JSON.stringify(tune)); } catch { /* */ }
}

export function resetHeroTune(heroId: string): void {
  try { localStorage.removeItem(KEY(heroId)); } catch { /* */ }
}
