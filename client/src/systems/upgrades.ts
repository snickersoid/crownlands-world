import type { Player } from '../entities/player';
import type { AutoAttack } from './combat';
import type { Progression } from './progression';
import { t } from '../i18n';

export interface PlayerStats {
  /** радиус притяжения XP-гемов */
  pickupRadius: number;
}

export interface HeroRuntime {
  lifesteal: number;
  splashRadius: number;
  splashFrac: number;
}

export interface UpgradeContext {
  player: Player;
  combat: AutoAttack;
  progression: Progression;
  stats: PlayerStats;
  hero: HeroRuntime;
}

export interface Upgrade {
  id: string;
  title: string;
  description: string;
  icon: string;
  apply(ctx: UpgradeContext): void;
  /** Активный (кастуемый) скилл: падает в круглую ячейку и ждёт нажатия игрока.
   *  Пассивные апгрейды (без active) просто применяются и работают постоянно —
   *  в ячейки НЕ попадают. */
  active?: boolean;
  /** Тип боевого эффекта при касте активного скилла (см. Game.castActiveSkill). */
  castKind?: string;
}

const UPGRADES: Upgrade[] = [
  {
    id: 'damage',
    title: t('up.damage.title'),
    description: t('up.damage.desc'),
    icon: '⚔️',
    apply: ({ combat }) => {
      combat.damage = Math.round(combat.damage * 1.25);
    },
  },
  {
    id: 'attack_speed',
    title: t('up.attack_speed.title'),
    description: t('up.attack_speed.desc'),
    icon: '⚡',
    apply: ({ combat }) => {
      combat.interval = Math.max(0.1, combat.interval * 0.85);
    },
  },
  {
    id: 'range',
    title: t('up.range.title'),
    description: t('up.range.desc'),
    icon: '🎯',
    apply: ({ combat }) => {
      combat.range *= 1.2;
    },
  },
  {
    id: 'speed',
    title: t('up.speed.title'),
    description: t('up.speed.desc'),
    icon: '👟',
    apply: ({ player }) => {
      player.speed *= 1.15;
    },
  },
  {
    id: 'hp',
    title: t('up.hp.title'),
    description: t('up.hp.desc'),
    icon: '❤️',
    apply: ({ player }) => {
      player.maxHp = Math.round(player.maxHp * 1.2);
      player.heal(player.maxHp);
    },
  },
  {
    id: 'magnet',
    title: t('up.magnet.title'),
    description: t('up.magnet.desc'),
    icon: '🧲',
    apply: ({ stats }) => {
      stats.pickupRadius *= 1.5;
    },
  },
  {
    id: 'xp',
    title: t('up.xp.title'),
    description: t('up.xp.desc'),
    icon: '📜',
    apply: ({ progression }) => {
      progression.xpMultiplier *= 1.3;
    },
  },
];

/** Классовые СПЕЦИАЛЬНЫЕ прокачки — по одной кладётся в каждый выбор при лвл-апе. */
export const SPECIAL: Record<string, Upgrade[]> = {
  knight: [
    { id: 'kn_bastion', title: t('up.kn_bastion.title'), description: t('up.kn_bastion.desc'), icon: '🛡️', apply: ({ player }) => { player.maxHp = Math.round(player.maxHp * 1.25); player.heal(player.maxHp); player.damageReduction = Math.min(0.7, player.damageReduction + 0.1); } },
    { id: 'kn_smash', title: t('up.kn_smash.title'), description: t('up.kn_smash.desc'), icon: '💥', active: true, castKind: 'smash', apply: ({ combat }) => { combat.damage = Math.round(combat.damage * 1.2); } },
  ],
  paladin: [
    { id: 'ba_blood', title: t('up.ba_blood.title'), description: t('up.ba_blood.desc'), icon: '🩸', apply: ({ hero }) => { hero.lifesteal = Math.min(0.3, hero.lifesteal + 0.05); } },
    { id: 'ba_whirl', title: t('up.ba_whirl.title'), description: t('up.ba_whirl.desc'), icon: '🌀', active: true, castKind: 'whirl', apply: ({ hero }) => { hero.splashRadius = Math.max(hero.splashRadius, 2.8) * 1.4; hero.splashFrac = Math.min(1, hero.splashFrac + 0.2); } },
  ],
  archer: [
    { id: 'ar_firearrow', title: t('up.ar_firearrow.title'), description: t('up.ar_firearrow.desc'), icon: '🔥', active: true, castKind: 'arrow', apply: ({ combat }) => { combat.range *= 1.25; combat.damage = Math.round(combat.damage * 1.3); } },
    { id: 'ar_eagle', title: t('up.ar_eagle.title'), description: t('up.ar_eagle.desc'), icon: '🦅', apply: ({ combat }) => { combat.critChance = Math.min(0.9, combat.critChance + 0.15); combat.interval = Math.max(0.1, combat.interval * 0.85); } },
  ],
  mage: [
    { id: 'ma_surge', title: t('up.ma_surge.title'), description: t('up.ma_surge.desc'), icon: '🔮', active: true, castKind: 'nova', apply: ({ hero }) => { hero.splashRadius = Math.max(hero.splashRadius, 2.6) * 1.5; hero.splashFrac = Math.min(1, hero.splashFrac + 0.25); } },
    { id: 'ma_arcane', title: t('up.ma_arcane.title'), description: t('up.ma_arcane.desc'), icon: '✨', apply: ({ combat, stats }) => { combat.damage = Math.round(combat.damage * 1.3); stats.pickupRadius *= 1.5; } },
  ],
};

export function pickUpgradeChoices(heroId = 'knight', count = 3): Upgrade[] {
  const pool = [...UPGRADES];
  const result: Upgrade[] = [];
  const stdNeeded = Math.max(0, count - 1);
  while (result.length < stdNeeded && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    result.push(pool[idx]!);
    pool.splice(idx, 1);
  }
  const specials = SPECIAL[heroId] ?? SPECIAL.knight!;
  result.push(specials[Math.floor(Math.random() * specials.length)]!);
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = result[i]!; result[i] = result[j]!; result[j] = t; }
  return result;
}

