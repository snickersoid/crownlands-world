import * as pc from 'playcanvas';
import type { InstantiatedModel } from '../assets/models';
import type { Animator } from '../assets/animator';
import type { Obstacle } from '../environment/scenery';
import { resolveObstacleCollisions } from '../systems/collision';
import { HumanoidRig, palmOffset } from './humanoid-rig';

export interface PlayerOptions {
  speed?: number;
  color?: pc.Color;
  maxHp?: number;
  model?: InstantiatedModel | null;
  modelScale?: number;
  modelYOffset?: number;
  modelYawOffset?: number;
  /** дальний бой: предпочитаем анимацию выстрела/каста, если она есть в модели. */
  ranged?: boolean;
  /** авто-ригнутый лучник (Страж Леса): процедурная поза стрельбы вместо клипа. */
  archerRig?: boolean;
  /** авто-ригнутый мечник без клипа удара (Страж Короны): процедурная рубка правой рукой. */
  meleeRig?: boolean;
  /** Олег 29.09 (Supreme Commander): осанка поверх клипа — HumanoidRig.posture. */
  rigPosture?: boolean;
  /** лучник: разворот корпуса в профиль при стрельбе (градусы, из «Конструктора»). */
  aimTurn?: number;
  /** стейдж: прыжок + процедурная поза прыжка (Олег 28.09). */
  canJump?: boolean;
}
const JUMP_V = 9.5;   // начальная вертикальная скорость прыжка, ед/с
const JUMP_G = 24;    // гравитация прыжка, ед/с²

// Клипы, читающиеся как «выстрел/каст» у дальнего боя (лучник/маг).
const RANGED_ATTACK_HINTS = ['shoot', 'bow', '1h_ranged', '2h_ranged', 'ranged', 'throw', 'cast', 'spell', 'aim'];

const MOVE_ANIM_PRIORITY = [
  'walk', 'walking_a', 'walking', 'walking_b',
  'run', 'running_a', 'running',
  'survey',
];
const IDLE_ANIM_PRIORITY = [
  'idle', 'idle_a', 'idle_b', 'survey',
];
const ATTACK_ANIM_PRIORITY = [
  'attack(1h)',
  '1h_melee_attack_slice',
  'sword_slash',
  '1h_melee_attack_chop',
  'attackcombo',
  'heavyattack',
  'attack',
  'attack_oneHand',
  'attack_sword',
  '2h_melee_attack_slice',
  'throw',
  'hit_a',
  'hit_b',
];
const HAND_BONE_CANDIDATES = [
  'handslot.r',
  'hand.r',
  'handslot.R', 'hand.R',
  'handslotR', 'handslot_r',
  'handR', 'hand_R', 'hand_r',
  'RightHand', 'rightHand',
  'mixamorig:RightHand', 'mixamorig_RightHand',
  'Bone.Hand.R', 'Hand.R',
];
const LEFT_HAND_BONE_CANDIDATES = [
  'handslot.l', 'hand.l',
  'handslotL', 'handslot_l',
  'handL', 'hand_L', 'hand_l',
  'LeftHand', 'leftHand',
  'mixamorig:LeftHand', 'mixamorig_LeftHand',
  'Bone.Hand.L', 'Hand.L',
];

function pickAnim(names: string[], priority: string[]): string | null {
  for (const p of priority) {
    const found = names.find((n) => n.toLowerCase() === p);
    if (found) return found;
  }
  for (const p of priority) {
    const found = names.find((n) => n.toLowerCase().includes(p));
    if (found) return found;
  }
  return null;
}

/** Все атакующие клипы одной рукой (для комбо) — чоп/слайс/стэб/спин, без блоков/идла. */
function gatherAttacks(names: string[]): string[] {
  const atk = names.filter((n) => {
    const l = n.toLowerCase();
    return l.includes('attack') && !l.includes('block') && !l.includes('idle');
  });
  const oneH = atk.filter((n) => n.toLowerCase().includes('1h'));
  const list = oneH.length ? oneH : atk;
  return list.sort();
}

/** Включает castShadows для всех render-компонентов в дереве entity. */
export function enableShadowsOnTree(root: pc.Entity, receive = true): void {
  root.findComponents('render').forEach((c) => {
    const render = c as pc.RenderComponent;
    render.castShadows = true;
    render.receiveShadows = receive;
  });
}

/** Сдвиг угла `current` к `target` не более чем на `maxStep` градусов, по короткой дуге. */
export function stepAngle(current: number, target: number, maxStep: number): number {
  let diff = target - current;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

/**
 * Герой: либо glTF-модель (если передана через opts.model), либо капсула-fallback.
 * Внутри: контейнер-entity, к которому либо подключён рендер примитива, либо нацеплена 3D-модель.
 */
export class Player {
  readonly entity: pc.Entity;
  speed: number;
  maxHp: number;
  hp: number;
  damageReduction = 0; // классовый блок (рыцарь)
  godMode = false;     // полная неуязвимость (стейдж: тест-режим арены дракона)
  private invulnUntil = 0;
  private materials: pc.StandardMaterial[] = [];
  private flashTimeout: number | null = null;
  private animator: Animator | null = null;
  private moveAnim: string | null = null;
  private idleAnim: string | null = null;
  private attackAnim: string | null = null;
  private attackAnims: string[] = [];
  private comboIdx = 0;
  private currentAnim: string | null = null;
  private modelChild: pc.Entity | null = null;
  private modelRotor: pc.Entity | null = null;
  /** оставшееся время текущей атаки, > 0 = играем attack-анимацию */
  private attackTimer = 0;
  /** в эту сторону поворачиваемся во время атаки (radians), если attackTimer > 0 */
  private attackYaw = 0;
  private ranged = false;
  /** процедурная поза стрельбы из лука (Страж Леса) — руки/ноги ведём вручную. */
  private archerRig: HumanoidRig | null = null;
  /** процедурный замах/рубка оружием правой рукой (Страж Короны — клипа удара нет). */
  private meleeRig: HumanoidRig | null = null;
  private bowHandBone: pc.Entity | null = null;
  /** разворот корпуса в профиль при стрельбе (градусы), из «Конструктора». */
  private aimTurnDeg = 90;
  /** плавно нарастающее «натяжение» лука 0..1 (поднят/опущен), сглаживаем рывки. */
  private drawT = 0;
  /** длительность текущего выстрела (сек) — по ней гоним фазу натяга тетивы. */
  private attackDur = 0.55;
  /** доп. подъём руки с луком при стрельбе вверх (по дракону), градусы (≤0 = выше). */
  private aimElevDeg = 0;
  /** Прыжок (стейдж): высота над землёй, скорость, риг конечностей для позы полёта. */
  private jumpY = 0;
  private jumpVy = 0;
  private jumpOn = false;
  private jumpW = 0;
  private canJump = false;
  private limbRig: HumanoidRig | null = null;
  private rigPosture = false;
  private standW = 1;
  /** фаза приставного шага лучника при стрельбе на ходу. */
  private stepPhase = 0;
  private modelYOffset = 0;
  private modelYawOffset = 0;
  private modelInitialRot: pc.Quat | null = null;
  private currentYaw = 0;
  /** скорость поворота, deg/sec — +20% отклика на джойстик (было 900) */
  private rotationSpeed = 1080;
  /** препятствия для collision (set извне через setObstacles) */
  private obstacles: Obstacle[] = [];
  /** collision radius на плоскости XZ */
  readonly collisionRadius = 0.4;
  /** доигрывание шага после остановки, сек */
  private stopGraceTimer = 0;
  private readonly stopGraceDuration = 0.6;

  constructor(app: pc.Application, opts: PlayerOptions = {}) {
    this.speed = opts.speed ?? 5;
    this.maxHp = opts.maxHp ?? 100;
    this.ranged = !!opts.ranged;
    if (typeof opts.aimTurn === 'number') this.aimTurnDeg = opts.aimTurn;
    this.hp = this.maxHp;

    const entity = new pc.Entity('player');
    entity.setPosition(0, 0, 0);
    app.root.addChild(entity);
    this.entity = entity;

    if (opts.model) {
      const model = opts.model.entity;
      this.animator = opts.model.animator;
      this.modelChild = model;
      this.modelYOffset = opts.modelYOffset ?? 0;
      this.modelYawOffset = opts.modelYawOffset ?? 0;
      const scale = opts.modelScale ?? 1;

      const rotor = new pc.Entity('player-rotor');
      this.modelRotor = rotor;
      entity.addChild(rotor);

      model.setLocalScale(scale, scale, scale);
      model.setLocalPosition(0, this.modelYOffset, 0);
      rotor.addChild(model);
      this.modelInitialRot = model.getLocalRotation().clone();

      enableShadowsOnTree(model, false);
      this.collectMaterials(model);

      this.moveAnim = pickAnim(opts.model.animations, MOVE_ANIM_PRIORITY) ?? opts.model.animations[0] ?? null;
      this.idleAnim = pickAnim(opts.model.animations, IDLE_ANIM_PRIORITY) ?? this.moveAnim;
      // Дальний бой: если в модели есть клип выстрела/каста — используем его вместо меча.
      const rangedClips = opts.ranged
        ? opts.model.animations.filter((n) => RANGED_ATTACK_HINTS.some((h) => n.toLowerCase().includes(h)))
        : [];
      this.attackAnims = rangedClips.length ? rangedClips.sort() : gatherAttacks(opts.model.animations);
      this.attackAnim = this.attackAnims[0] ?? pickAnim(opts.model.animations, ATTACK_ANIM_PRIORITY);
      // Страж Леса: авто-риг с единственным клипом 'walk' — стрельбу изображаем
      // процедурно (руки + стоп-ноги), поэтому собираем костный оверлей рук.
      if (opts.archerRig) {
        const rig = new HumanoidRig(model);
        if (rig.valid) this.archerRig = rig;
        // Кость левой ладони — из неё вылетает стрела (задача Олега 2026-09-18).
        this.bowHandBone = this.findLeftHandBone(model);
      }
      if (opts.meleeRig && !this.archerRig) {
        const rig = new HumanoidRig(model);
        if (rig.valid) this.meleeRig = rig;
        this.rigPosture = !!opts.rigPosture && rig.valid;
      }
      if (opts.canJump || opts.archerRig) {
        const lr = this.archerRig ?? new HumanoidRig(model);
        if (lr.hasLegs) this.limbRig = lr;
      }
      this.canJump = !!opts.canJump;
      this.playAnim(this.idleAnim);
      this.animator.setSpeed(1.6);
      this.animator.update(0.5);
      this.modelChild.setLocalPosition(0, this.modelYOffset, 0);
      if (this.modelInitialRot) {
        this.modelChild.setLocalRotation(this.modelInitialRot);
      }
    } else {
      entity.addComponent('render', { type: 'capsule', castShadows: false });
      const mat = new pc.StandardMaterial();
      mat.diffuse = opts.color ?? new pc.Color(0.95, 0.78, 0.35);
      mat.update();
      entity.setLocalScale(0.8, 0.9, 0.8);
      entity.setLocalPosition(0, 0.9, 0);
      const render = entity.render;
      if (render?.meshInstances) {
        for (const mi of render.meshInstances) mi.material = mat;
        this.materials.push(mat);
      }
    }
  }

  /** Прыжок (стейдж). Во время прыжка можно стрелять — атаки не блокируются. */
  /** Разрешён ли прыжок этому герою (для показа кнопки ⤒). */
  get jumpEnabled(): boolean { return this.canJump; }

  jump(): boolean {
    if (!this.canJump || this.jumpOn) return false;
    this.jumpOn = true; this.jumpVy = JUMP_V;
    return true;
  }
  isJumping(): boolean { return this.jumpOn; }

  move(dt: number, input: { x: number; y: number }, speedMul = 1): void {
    const isMoving = Math.abs(input.x) > 0.01 || Math.abs(input.y) > 0.01;
    const isAttacking = this.attackTimer > 0;

    if (isAttacking) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
    }

    if (this.animator) {
      let desired: string | null;
      if (isAttacking && this.attackAnim) desired = this.attackAnim;
      else if (isMoving) desired = this.moveAnim;
      else desired = this.idleAnim;

      if (desired && desired !== this.currentAnim) {
        this.playAnim(desired);
      }

      if (isMoving) {
        this.stopGraceTimer = this.stopGraceDuration;
      } else if (this.stopGraceTimer > 0) {
        this.stopGraceTimer = Math.max(0, this.stopGraceTimer - dt);
      }

      const hasDistinctIdle = this.idleAnim !== this.moveAnim;
      const aiming = !!this.archerRig && isAttacking;
      // Страж Леса — единственный клип 'walk', отдельного idle нет.
      const walkOnlyRig = (!!this.archerRig || !!this.meleeRig) && !hasDistinctIdle;
      if (walkOnlyRig) {
        // Задача Олега 2026-09-24: ноги ХОДЯТ только при перемещении (в т.ч. во время
        // стрельбы — руки ведёт aimBow поверх шагающих ног); если стоит на месте
        // (в т.ч. стреляя) — ноги ОСТАНОВЛЕНЫ (клип ходьбы замирает в кадре покоя).
        if (isMoving) this.animator.update(dt * speedMul);
        else this.animator.resetClipTime();
      } else if (aiming) {
        // Стоп-ноги на выстреле: держим клип ходьбы в кадре-0 (ноги вместе),
        // руки доводим процедурно ниже (aimBow).
        this.animator.resetClipTime();
      } else if (isAttacking) {
        this.animator.update(dt * 1.4);
      } else if (isMoving) {
        this.animator.update(dt * speedMul);
      } else if (this.stopGraceTimer > 0) {
        const fade = this.stopGraceTimer / this.stopGraceDuration;
        this.animator.update(dt * fade);
      } else if (hasDistinctIdle) {
        this.animator.update(dt);
      } else {
        // Модель БЕЗ отдельного idle (Страж Леса — единственный клип 'walk'): в АРЕНЕ
        // не замираем статуей, а мягко продолжаем клип, чтобы герой был анимирован
        // (задача Олега 2026-09-24: «в аренах везде ригнутый и анимированный»).
        // Статичным Страж Леса остаётся только в оружейной/превью (там свой меш без рига).
        this.animator.update(dt * 0.5);
      }

      if (this.modelChild) {
        this.modelChild.setLocalPosition(0, this.modelYOffset, 0);
        if (this.modelInitialRot) {
          this.modelChild.setLocalRotation(this.modelInitialRot);
        }
      }

      // Лучник (Страж Леса/Берегиня): drawT сглаживает подъём/опускание лука. Саму позу
      // (shootCycle) ставим НИЖЕ — после разворота корпуса, т.к. она мировая (IK в точки).
      if (this.archerRig) {
        const rate = aiming ? 10 : 6;
        this.drawT += ((aiming ? 1 : 0) - this.drawT) * Math.min(1, dt * rate);
      }
    }

    let movementMul = 1;
    if (isAttacking) movementMul = this.ranged ? 0.9 : 0.35;
    if (isMoving) {
      const effSpeed = this.speed * speedMul * movementMul;
      const dx = input.x * effSpeed * dt;
      const dz = input.y * effSpeed * dt;
      const pos = this.entity.getPosition();
      const newPos = new pc.Vec3(pos.x + dx, 0, pos.z + dz);
      if (this.obstacles.length > 0) {
        resolveObstacleCollisions(newPos, this.collisionRadius, this.obstacles);
      }
      this.entity.setPosition(newPos.x, 0, newPos.z);
    }

    let targetYaw: number;
    if (isAttacking) {
      targetYaw = this.attackYaw * pc.math.RAD_TO_DEG;
    } else if (isMoving) {
      targetYaw = Math.atan2(input.x, input.y) * pc.math.RAD_TO_DEG;
    } else {
      targetYaw = this.currentYaw;
    }
    const yawStep = isAttacking ? this.rotationSpeed * 2 : this.rotationSpeed;
    this.currentYaw = stepAngle(this.currentYaw, targetYaw, yawStep * dt);

    if (this.modelRotor) {
      // Лучник (Страж Леса): во время прицела доворачиваем корпус в ПОЛУРАЗВОРОТ,
      // чтобы левое плечо/рука с луком «вели» к цели, а взгляд шёл к левому плечу
      // (задача Олега 2026-09-18). Стойка ОТЗЕРКАЛЕНА (знак минус) — задача Олега
      // 2026-09-24: корпус отворачивается так, чтобы кулак ЛЕВОЙ руки с луком был
      // к противнику. Значение aimTurnDeg положительное (90° = профиль), доводится
      // и сохраняется в «Конструкторе». Плавно по drawT.
      const aimTurn = this.archerRig ? -this.aimTurnDeg * this.drawT : 0;
      this.modelRotor.setLocalEulerAngles(0, this.currentYaw + this.modelYawOffset + aimTurn, 0);
      if (this.jumpOn) {
        this.jumpY += this.jumpVy * dt;
        this.jumpVy -= JUMP_G * dt;
        if (this.jumpY <= 0) { this.jumpY = 0; this.jumpVy = 0; this.jumpOn = false; }
      }
      this.modelRotor.setLocalPosition(0, this.jumpY, 0);
    } else {
      this.entity.setEulerAngles(0, this.currentYaw, 0);
    }

    // Механика выстрела по референсу Олега (2026-09-28): левая рука с луком прямо на цель,
    // правая — отпуск → колчан за плечом → стрела к луку → натяг к подбородку. Фаза 0 =
    // момент вылета стрелы (onSwingStart), далее цикл готовит следующий выстрел.
    if (this.archerRig && this.animator) {
      if (this.drawT > 0.01) {
        const phase = isAttacking && this.attackDur > 0
          ? Math.min(1, Math.max(0, 1 - this.attackTimer / this.attackDur))
          : -1;
        const yaw = this.attackYaw;
        const el = -this.aimElevDeg * pc.math.DEG_TO_RAD; // aimElevDeg ≤ 0 = выше
        const aim = new pc.Vec3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el));
        this.archerRig.shootCycle(this.drawT, aim, phase);
      } else {
        this.archerRig.hideArrow();
      }
    }
    // Страж Короны: замах над головой → рубка вниз-вперёд правой рукой с оружием
    // поверх ходьбы (фаза 0..1 по таймеру удара).
    if (this.rigPosture && this.meleeRig && this.animator) {
      // Осанка (Олег 29.09): на месте — прямые ноги/руки вдоль тела, всегда — ровные плечи/таз/голова.
      this.standW += ((isMoving || this.jumpOn ? 0 : 1) - this.standW) * Math.min(1, dt * 8);
      const py = this.currentYaw * pc.math.DEG_TO_RAD;
      this.meleeRig.posture(1, new pc.Vec3(Math.sin(py), 0, Math.cos(py)), this.standW);
    }
    if (this.meleeRig && this.animator && isAttacking && this.attackDur > 0) {
      this.meleeRig.swingSword(1 - this.attackTimer / this.attackDur);
    }
    // Ноги/руки поверх клипа (стейдж, Олег 28.09): в прыжке — поза полёта; лучник в стойке
    // стрельбы — ноги расставлены, на ходу приставные шаги, левый носок к цели.
    if (this.limbRig && this.animator) {
      this.jumpW += ((this.jumpOn ? 1 : 0) - this.jumpW) * Math.min(1, dt * 14);
      const bodyYaw = (this.currentYaw + (this.archerRig ? -this.aimTurnDeg * this.drawT : 0)) * pc.math.DEG_TO_RAD;
      const fwd = new pc.Vec3(Math.sin(bodyYaw), 0, Math.cos(bodyYaw));
      if (this.jumpW > 0.01) {
        const t = Math.max(0, Math.min(1, (JUMP_V - this.jumpVy) / (2 * JUMP_V)));
        const armsFree = !(this.archerRig && this.drawT > 0.05) && !isAttacking;
        this.limbRig.jumpPose(this.jumpW, this.jumpOn ? t : 1, fwd, armsFree);
      }
      if (this.archerRig && this.drawT > 0.01 && this.jumpW < 0.99) {
        const yaw = this.attackYaw;
        const aim = new pc.Vec3(Math.sin(yaw), 0, Math.cos(yaw));
        const mv = isMoving ? new pc.Vec3(input.x, 0, input.y) : null;
        if (isMoving) this.stepPhase = (this.stepPhase + dt * 1.9 * Math.max(0.6, speedMul)) % 1;
        this.archerRig.archerLegs(this.drawT * (1 - this.jumpW), aim, mv, this.stepPhase);
      }
    }
  }

  /** Запустить замах: поворачиваемся к (tx,tz), играем attack-анимацию `duration` сек.
   *  `aimY` — высота цели (для лучника: по летящему дракону рука с луком идёт вверх). */
  startAttack(tx: number, tz: number, duration: number, aimY = 0): void {
    const pos = this.entity.getPosition();
    const dx = tx - pos.x;
    const dz = tz - pos.z;
    this.attackYaw = Math.atan2(dx, dz);
    this.attackTimer = duration;
    this.attackDur = duration > 0 ? duration : this.attackDur; // база для фазы натяга тетивы
    // Прицел вверх: чем выше цель над плечом лучника, тем сильнее поднимается лук.
    if (this.archerRig) {
      const horiz = Math.max(0.5, Math.hypot(dx, dz));
      const shoulderY = 2.9; // ~высота плеча Стража Леса (модель ×1.58: 1.817×1.58)
      const elevDeg = Math.max(0, Math.atan2(aimY - shoulderY, horiz) * pc.math.RAD_TO_DEG);
      this.aimElevDeg = -Math.min(70, elevDeg); // отрицательный доворот = рука выше
    }
    // Комбо: следующий взмах — следующая атака из набора.
    if (this.attackAnims.length > 0) {
      this.attackAnim = this.attackAnims[this.comboIdx % this.attackAnims.length]!;
      this.comboIdx++;
    }
    if (this.attackAnim && this.animator) {
      this.animator.playOneShot(this.attackAnim);
      this.currentAnim = this.attackAnim;
    }
  }

  hasAttackAnim(): boolean {
    return this.attackAnim !== null;
  }

  /** Текущий угол поворота модели (градусы) — для следов/эффектов. */
  getYaw(): number {
    return this.currentYaw;
  }

  /** Лук в левом кулаке лучника: риг разворачивает его к цели при стрельбе.
   *  belly — знак локальной X «спинки» лука, gripX — локальный X рукояти. */
  setBow(bow: pc.Entity | null, belly = 1, gripX = 0): void {
    this.archerRig?.setBow(bow, belly, gripX);
  }

  /** Мировая позиция левой ладони с луком — точка вылета стрелы у лучника
   *  (задача Олега 2026-09-18). null, если это не лучник/кость не найдена. */
  bowMuzzleWorld(): pc.Vec3 | null {
    if (!this.bowHandBone) return null;
    return this.bowHandBone.getPosition().clone();
  }

  /**
   * Прицепить оружие к кости руки модели. Ищет кость по списку candidate-имён,
   * пытается найти по точному совпадению, по lower-case подстроке.
   * Возвращает true если успешно. Иначе кладёт оружие как child рута модели в условную позицию у бедра.
   */
  attachWeapon(weapon: pc.Entity, scale = 1, leftHand = false): boolean {
    if (!this.modelChild) return false;

    weapon.setLocalScale(scale, scale, scale);

    const bone = leftHand
      ? this.findLeftHandBone(this.modelChild)
      : this.findHandBone(this.modelChild);
    if (bone) {
      bone.addChild(weapon);
      weapon.setLocalPosition(palmOffset(bone));
      weapon.setLocalEulerAngles(0, 0, 0);
      return true;
    }

    this.modelChild.addChild(weapon);
    weapon.setLocalPosition(0.25, 1.1, 0.1);
    weapon.setLocalEulerAngles(0, 0, 45);
    console.warn('[Player] hand bone not found in model — sword attached to body as fallback');
    return false;
  }

  private findHandBone(root: pc.Entity): pc.Entity | null {
    const queue: pc.Entity[] = [root];
    const candLower = HAND_BONE_CANDIDATES.map((n) => n.toLowerCase());
    while (queue.length > 0) {
      const e = queue.shift()!;
      const name = (e.name ?? '').toLowerCase();
      if (candLower.includes(name)) return e;
      if (name.includes('hand') && name.includes('r') && !name.includes('left')) return e;
      const children = e.children;
      if (children) {
        for (const c of children) if (c instanceof pc.Entity) queue.push(c);
      }
    }
    return null;
  }

  private findLeftHandBone(root: pc.Entity): pc.Entity | null {
    const queue: pc.Entity[] = [root];
    const candLower = LEFT_HAND_BONE_CANDIDATES.map((n) => n.toLowerCase());
    while (queue.length > 0) {
      const e = queue.shift()!;
      const name = (e.name ?? '').toLowerCase();
      if (candLower.includes(name)) return e;
      if (name.includes('hand') && name.includes('left') && !name.includes('right')) return e;
      const children = e.children;
      if (children) {
        for (const c of children) if (c instanceof pc.Entity) queue.push(c);
      }
    }
    return null;
  }

  takeDamage(amount: number, now: number, bypassInvuln = false): boolean {
    if (this.hp <= 0) return false;
    if (this.godMode) return false;   // неуязвимость (тест-режим) — урон полностью игнорируется
    if (!bypassInvuln && now < this.invulnUntil) return false;
    this.hp = Math.max(0, this.hp - amount * (1 - this.damageReduction));
    if (!bypassInvuln) {
      this.invulnUntil = now + 0.8;
      this.tintMaterials(1, 0.4, 0.4);
      if (this.flashTimeout !== null) window.clearTimeout(this.flashTimeout);
      this.flashTimeout = window.setTimeout(() => this.restoreMaterials(), 70);
    }
    return true;
  }

  heal(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  /** Только визуальная вспышка урона (HP не меняем — под серверным боем им владеет сервер). */
  flashHurt(): void {
    this.tintMaterials(1, 0.4, 0.4);
    if (this.flashTimeout !== null) window.clearTimeout(this.flashTimeout);
    this.flashTimeout = window.setTimeout(() => this.restoreMaterials(), 70);
  }

  isAlive(): boolean {
    return this.hp > 0;
  }

  setObstacles(obstacles: Obstacle[]): void {
    this.obstacles = obstacles;
  }

  reset(): void {
    this.hp = this.maxHp;
    this.invulnUntil = 0;
    this.entity.setPosition(0, 0, 0);
    this.entity.setEulerAngles(0, 0, 0);
    this.currentYaw = 0;
    if (this.modelRotor) { this.modelRotor.setLocalEulerAngles(0, 0, 0); this.modelRotor.setLocalPosition(0, 0, 0); }
    this.jumpOn = false; this.jumpY = 0; this.jumpVy = 0;
    this.restoreMaterials();
  }

  private playAnim(name: string | null): void {
    if (!name || !this.animator) return;
    this.animator.play(name);
    this.currentAnim = name;
  }

  private collectMaterials(root: pc.Entity): void {
    root.findComponents('render').forEach((c) => {
      const render = c as pc.RenderComponent;
      if (!render.meshInstances) return;
      for (const mi of render.meshInstances) {
        const m = mi.material as pc.StandardMaterial | null;
        if (m && !this.materials.includes(m)) {
          this.materials.push(m);
        }
      }
    });
  }

  private tintMaterials(r: number, g: number, b: number): void {
    for (const m of this.materials) {
      m.emissive.set(r * 0.4, g * 0.05, b * 0.05);
      m.update();
    }
  }

  private restoreMaterials(): void {
    for (const m of this.materials) {
      m.emissive.set(0, 0, 0);
      m.update();
    }
  }
}
