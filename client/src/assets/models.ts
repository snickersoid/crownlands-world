import * as pc from 'playcanvas';
import { Animator } from './animator';
import { spiritHorseFx } from '../entities/spirit-horse';

// VGEAR 11.11: «Доспех Странника» — модели HydraNFT, перекрашенные в 5 цветов заточки (vgear/tools/bake.py), без свечения
type VgB = 0 | 1 | 2 | 3 | 4;
export type VgModelKey = `vg-${'crown' | 'wand' | 'staff' | 'breastplate' | 'cloak' | 'boots' | 'amulet' | 'ring' | 'seal' | 'tome' | 'aura'}-${VgB}` | `shield-vg-${VgB}`;
export type ModelKey = VgModelKey
  | 'player'
  | 'enemy-regular' | 'enemy-scout' | 'enemy-brute'
  | 'knight' | 'sword' | 'sword-enemy'
  | 'hero-knight'
  | 'skel-minion' | 'skel-warrior' | 'skel-rogue' | 'skel-mage' | 'skel-golem'
  | 'char-barbarian' | 'char-mage' | 'char-rogue'
  | 'adv-knight' | 'adv-barbarian' | 'adv-rogue' | 'adv-mage' | 'adv-ranger'
  | 'chest-gold' | 'chest-brown' | 'barrel-large' | 'barrel-small'
  | 'bow' | 'bow-forest' | 'bow-forest-g' | 'bow-eldritch' | 'axe' | 'staff'
  | 'sword2h' | 'sword-steel' | 'sword-1h' | 'shield' | 'shield-paladin' | 'axe2h' | 'crossbow' | 'dagger' | 'wand' | 'spellbook' | 'staff2' | 'staff-arcane' | 'torch-order' | 'club' | 'sling' | 'tool-pickaxe' | 'tool-sickle' | 'tool-axe' | 'sword-1h-xl' | 'shield-rnd' | 'shield-crown'
  | 'crate-large' | 'crate-small' | 'crates-stacked' | 'pillar' | 'pillar-dec' | 'rocks-dec' | 'coin-stack-l' | 'coin-stack-m'
  | 'necromancer' | 'skel2-warrior' | 'skel2-mage' | 'skel2-minion' | 'skel-bot'
  | 'boss-sovereign' | 'boss-dragon' | 'cave-lair' | 'frost-guardian' | 'forest-warden' | 'forest-warden-anim' | 'walker'
  | 'beregina' | 'beregina-anim' | 'crown-guard' | 'crown-guard-anim' | 'commander' | 'commander-anim' | 'regent' | 'regent-anim' | 'witch' | 'witch-anim' | 'body-m-anim' | 'body-f-anim'
  | 'adv-move' | 'adv-general' | 'adv-melee' | 'adv-ranged'
  | 'anim-move' | 'anim-melee' | 'anim-general'
  | 'worker' | 'worker-regular' | 'worker-wealthy' | 'unit-knight' | 'pet-donkey' | 'pet-stallion' | 'pet-royal' | 'pet-basilisk' | 'pet-king' | 'pet-spirit' | 'helm-valor' | 'helm-knight' | 'steel-cuirass' | 'steel-pauldron' | 'steel-boots' | 'steel-gauntlet' | 'chain-hauberk' | 'chain-pauldron' | 'chain-boots' | 'chain-gloves' | 'helm-chain' | 'lthr-coat' | 'lthr-pauldron' | 'lthr-boots' | 'lthr-gloves' | 'helm-lthr' | 'rlth-coat' | 'rlth-pauldron' | 'rlth-boots' | 'rlth-gloves' | 'helm-rlt' | 'hydra-staff' | 'hydra-wand' | 'shield-hydra' | 'hydra-breastplate' | 'hydra-cloak' | 'hydra-boots' | 'hydra-amulet' | 'hydra-ring' | 'hydra-seal' | 'hydra-tome' | 'hydra-aura' | 'king-anim' | 'warrior-anim' | 'rider-anim' | 'spirit-anim' | 'warlord-anim' | 'cosmic-anim' | 'agent-anim' | 'slave-trader' | 'slave-trader-w';

// СТЕЙДЖ (Олег 29.09): все мечи героев (меч / двуручный / ТОП-меч) = «Emberfang» (Meshy UEHH5B,
// texture-mode, упрощён ~18k верт, текстуры 1024 JPEG). Геометрия выровнена в GLB по рукояти под
// KayKit-мечи (навершие/гарда/клинок по +Y) → прежние weaponRot/крепления героев подходят.
// Враги-скелеты держат прежний KayKit-меч ('sword-enemy'). Прод не затронут.
const STAGE_SWORDS = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/lands-mp/';

export const MODEL_URLS: Record<ModelKey, string> = {
  'player': 'assets/models/player.glb',
  'enemy-regular': 'assets/models/enemy-regular.glb',
  'enemy-scout': 'assets/models/enemy-scout.glb',
  'enemy-brute': 'assets/models/enemy-brute.glb',
  'knight': 'assets/models/knight.glb',
  'sword': STAGE_SWORDS ? 'assets/models/sword_emberfang_g4.glb' : 'assets/kaykit/sword_1handed.gltf',
  'sword-enemy': 'assets/kaykit/sword_1handed.gltf',
  // Дрон 10.10 (стейдж): стальной меч по картинке-шаблону ярусов — собран из примитивов (698 трис, палитра 32 px),
  // своих эффектов нет: светится только у владельцев HydraNFT (WPN_FX). Оси и рукоять — как у Emberfang.
  'sword-steel': 'assets/models/sword_steel.glb',
  'sword-1h': 'assets/models/sword_1h.glb',
  // KayKit Adventurers + Skeletons (upgraded visuals). Animations live in the
  // shared Rig_Medium containers below and are poured in via extraAnimsFrom.
  'hero-knight': 'assets/kaykit/adv/Knight.glb',   // slim 14.10: был байт-в-байт дубль kaykit/chars/knight.glb
  'skel-minion': 'assets/kaykit/enemies/Skeleton_Minion.glb',   // slim 14.10: дубль chars/ удалён
  'skel-warrior': 'assets/kaykit/enemies/Skeleton_Warrior.glb',   // slim 14.10: дубль chars/ удалён
  'skel-rogue': 'assets/kaykit/chars/skeleton_rogue.glb',
  'skel-mage': 'assets/kaykit/enemies/Skeleton_Mage.glb',   // slim 14.10: дубль chars/ удалён
  'skel-golem': 'assets/kaykit/chars/skeleton_golem.glb',
  'char-barbarian': 'assets/kaykit/adv/Barbarian.glb',   // slim 14.10: дубль chars/ удалён
  'char-mage': 'assets/kaykit/adv/Mage.glb',   // slim 14.10: дубль chars/ удалён
  'char-rogue': 'assets/kaykit/adv/Rogue.glb',   // slim 14.10: дубль chars/ удалён
  'adv-knight': 'assets/kaykit/adv/Knight.glb',
  'adv-barbarian': 'assets/kaykit/adv/Barbarian.glb',
  'adv-rogue': 'assets/kaykit/adv/Rogue.glb',
  'adv-mage': 'assets/kaykit/adv/Mage.glb',
  'adv-ranger': 'assets/kaykit/adv/Ranger.glb',
  'chest-gold': 'assets/kaykit/dungeon/chest_gold.gltf',
  'chest-brown': 'assets/kaykit/dungeon/chest.gltf',
  'barrel-large': 'assets/kaykit/dungeon/barrel_large.gltf',
  'barrel-small': 'assets/kaykit/dungeon/barrel_small.gltf',
  'bow': 'assets/kaykit/weapons/bow.gltf',
  // Лук Стража Леса / Берегини на СТЕЙДЖЕ — «Wooden Recurve Bow» (Meshy AI, share
  // LFrHSA, mode=texture). Статичный меш со своей вшитой расцветкой (baseColor JPEG),
  // без рига. Геометрия предразвёрнута в GLB под ту же локальную систему, что у
  // KayKit-лука (длина по Z, тонкий по Y) → подходит тот же weaponRot [90,85,0].
  // Оптимизация: убраны normal/metallic-карты, baseColor ужат до 1024 (~3.3 МБ,
  // плоский GLB без extension). Крепится в левую руку archer при USE_FOREST.
  'bow-forest': 'assets/models/bow_forest.glb',
  'bow-forest-g': 'assets/models/bow_forest_g.glb',   // BOW-G 14.11 (Дрон): «Лесной рекурв» — тот же лук, изумрудное дерево и золотая обмотка (отличить от «Боевого лука»)
  // СТЕЙДЖ (Дрон 03.10): ТОП-лук 'topbow' (выдаётся владельцам ТОП-меча) = «Eldritch Longbow»
  // (Meshy 019b8a76, CC0). Геометрия запечена в систему bow-forest (длина по Z, тетива в +X,
  // рукоять в x=−0.15) → прежние weaponRot/хват/механика выстрела подходят. ~18k трис, webp 1024.
  // Прод файл не грузит (ключ указывает на KayKit-лук).
  'bow-eldritch': STAGE_SWORDS ? 'assets/models/bow_eldritch.glb' : 'assets/kaykit/weapons/bow.gltf',
  'axe': 'assets/models/axe_v2.glb',   // Олег 23.10: боевой топор — Meshy eN39uJ (CC0, image-to-3d 01a16a91), топорище +Y через x=0, лезвие −X, y −0.273…0.971 как у KayKit
  'staff': 'assets/models/staff_mage.glb',   // Олег 21.10: Друидский посох с моделью Посоха Мага (Meshy igMcAG), оси и длина как у KayKit staff
  // СТЕЙДЖ (Олег 30.09): щит-рюкзак Паладина (Meshy 8tNGbj «Starlit Vanguard Shield»), носится на спине.
  // Лицо щита по +Z, лямки к носителю (−Z). На проде ключ указывает на лёгкий KayKit-щит (товар скрыт).
  'shield-paladin': STAGE_SWORDS ? 'assets/models/shield_paladin.glb?v=3' : 'assets/kaykit/weapons/shield_round.gltf',
  'sword2h': STAGE_SWORDS ? 'assets/models/sword_emberfang_2h_g4.glb' : 'assets/kaykit/weapons/sword_2handed.gltf',
  'shield': 'assets/models/shield_round_v2.glb',   // Олег 23.10: круглый щит — Meshy 4PPPpB (CC0, image-to-3d 01a169b8), лицо +Z, диаметр 0.88 как у KayKit
  'axe2h': 'assets/kaykit/weapons/axe_2handed.gltf',
  'crossbow': 'assets/models/crossbow_v2.glb',   // Олег 23.10: большой арбалет — Meshy 7LavoH (CC0, image-to-3d 01a169bd), нос +Z, длина 1.44 как у KayKit
  'dagger': 'assets/models/dagger_v2.glb',   // Олег 23.10: нож Bowie — Meshy UNdv7F (CC0, image-to-3d 01a169ed), остриё +Y, длина 1.206 как у KayKit
  'wand': 'assets/kaykit/weapons/wand.gltf',
  'spellbook': 'assets/models/spellbook_v2.glb',   // Олег 23.10: книга заклинаний — Meshy MqvCFA (CC0, image-to-3d 01a169e9), стоймя, обложка +Z, высота 0.62
  'staff2': 'assets/kaykit/weapons/staff.gltf',
  // Дрон 17.10: двуручный посох с кристаллом (Meshy image-to-3d по ссылке meshy.ai/s/kwfFhy, задача 01a14c28), оси и хват как у druid_staff.
  'staff-arcane': 'assets/models/staff_arcane.glb',
  'sling': 'assets/models/sling.glb?v=1',   // SLING 19.11 (Дрон, свой GLB из Meshy): кожаная праща Кожевни — ось +Y, хват у 0 (/root/work/sling/orient.mjs)
  // FORGE-SW 20.11 (Дрон: «в кузницу одноручный и двуручный меч, Державный и круглый щит, всё в 4 металлах»): двуручный — та же модель, что одноручный, только крупнее (game.ts wpnKinds);
  // щиты Кузницы — свои ключи на прежних моделях (круглый щит и щит Гидры), чтобы не путаться со щитом-грейдом и щитом HydraNFT
  'sword-1h-xl': 'assets/models/sword_1h.glb',
  'shield-rnd': 'assets/models/shield_round_v2.glb',
  'shield-crown': 'assets/models/hydra_shield.glb?v=5',
  'tool-pickaxe': 'assets/models/tool_pickaxe.glb',   // TOOLS-2711 (Дрон 27.11): кирка, серп и топор дровосека — Meshy text-to-3d, ось +Y, хват у 0, лезвие −X
  'tool-sickle': 'assets/models/tool_sickle.glb',
  'tool-axe': 'assets/models/tool_axe.glb',
  'club': 'assets/models/club.glb',   // CLUB4 18.11 (Дрон): деревянная дубинка Мастерской — процедурная (/root/work/clubchk/mkclub.mjs), ось +Y, хват у 0
  'torch-order': 'assets/models/torch_order.glb',   // Олег 17.11: Факел Порядка (реликт К1.0)
  'crate-large': 'assets/kaykit/dungeon/crate_large.gltf',
  'crate-small': 'assets/kaykit/dungeon/crate_small.gltf',
  'crates-stacked': 'assets/kaykit/dungeon/crates_stacked.gltf',
  'pillar': 'assets/kaykit/dungeon/pillar.gltf',
  'pillar-dec': 'assets/kaykit/dungeon/pillar_decorated.gltf',
  'rocks-dec': 'assets/kaykit/dungeon/rocks_decorated.gltf',
  'coin-stack-l': 'assets/kaykit/dungeon/coin_stack_large.gltf',
  'coin-stack-m': 'assets/kaykit/dungeon/coin_stack_medium.gltf',
  'necromancer': 'assets/kaykit/enemies/Necromancer.glb',
  'skel2-warrior': 'assets/kaykit/enemies/Skeleton_Warrior.glb',
  'skel2-mage': 'assets/kaykit/enemies/Skeleton_Mage.glb',
  'skel2-minion': 'assets/kaykit/enemies/Skeleton_Minion.glb',
  // Босс арены 1×1 — «Azure Triumvirate Sovereign» (Meshy AI). Статичный меш
  // без рига/анимаций, оптимизирован (52k трис, ~0.9 МБ), без extension-ов.
  'boss-sovereign': 'assets/models/boss_sovereign.glb',
  // Босс арены 1×1 — «Tri-Headed Ember Dragon» (Meshy AI, mode=animate). Ригнут
  // (98 костей, скин), текстуры ужаты до 1024/webp (10k трис, ~1.6 МБ). Клипов
  // анимации в GLB нет (кости generic Bone_XXX) — движение процедурное на уровне
  // корпуса (парение/взмахи/прыжки в enemy.ts) + огненное дыхание в updateDuel.
  // СТЕЙДЖ (Олег 29.09): в Спящем Василиске новый ригнутый дракон Meshy BsGuWD
  // (72 кости, 1 голова, 4 лапы) — dragon_basilisk.glb; прод — прежний dragon_ember.
  'boss-dragon': ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/lands-mp/'
    ? 'assets/models/dragon_basilisk.glb' : 'assets/models/dragon_ember.glb',
  // Логово дракона арены 1×1 — «Cave (Part 1 of 3)» (Danni Bittman, poly.pizza,
  // CC-BY 3.0). Плоский GLB (10k трис, серый матовый материал, без текстур/риг).
  // Ставится за спавном дракона, дракон дремлет в жерле, пока герой не подойдёт.
  'cave-lair': 'assets/models/cave_dragon.glb',
  // Наземный союзник дракона арены 1×1 — «Frostblade Guardian» (Meshy AI). Сгенерённый
  // кристаллический меч удалён (хирургия меша), в руку вставлен чистый стальной клинок
  // отдельным примитивом (материал FrostSteelBlade) + перчатка-кулак. Статичный меш
  // (без рига), текстуры ужаты 1024/webp (~1.35 МБ, плоский GLB без extension кроме webp).
  'frost-guardian': 'assets/models/frostblade_guardian.glb',
  // Модель героя-лучника на СТЕЙДЖЕ — «The Verdant Ranger» / Страж Леса (Meshy AI,
  // share TKexxk, mode=remesh). СТАТИЧНЫЙ меш со СВОЕЙ вшитой расцветкой (baseColorTexture
  // texture_0 — тёмно-зелёный плащ/капюшон/колчан, кожаная броня); рига/скина/анимаций НЕТ.
  // Заземлён и отмасштабирован в GLB (node scale 1.1985 + ty 1.1385 → ступни y=0, рост 2.2765
  // под KayKit-героев, hero scale 1.0). Оптимизация: gltf-transform optimize 1024/webp без
  // Текстуры перегнаны webp→PNG 512 (без EXT_texture_webp — на части Adreno/ANGLE
  // webp-GLB молча гасил GL-рендер экрана выбора). Это СТАТИЧНЫЙ облик для превью/
  // экрана выбора (в оружейной лучник стоит неподвижно).
  'forest-warden': 'assets/models/forest_warden.glb',
  // АНИМИРОВАННЫЙ облик Стража Леса для БОЯ: тот же меш с авто-ригом (скелет + клип
  // 'walk'), текстуры webp→PNG 512. В игре лучник шагает при движении, замирает в
  // покое. Расцветку принудительно берём из forest_warden_texture.png (см. MODEL_TEXTURE),
  // иначе PlayCanvas на части устройств не привязывает baseColor и модель идёт
  // «разноцветной крошкой» (нормал-карта как diffuse).
  'forest-warden-anim': 'assets/models/forest_warden_rigged.glb',
  // «Ходок» (Meshy AI, share t2UMn5 «Frostbeard Guardian», mode=animate) — наземный
  // враг-меченосец на СТЕЙДЖЕ. Как и forest-warden, Meshy отдал mesh и скелет+клип
  // РАЗДЕЛЬНО → авто-скиннинг: mesh выровнен в пространство скелета, привязан envelope-
  // весами, пересчитаны inverseBindMatrices, вшит клип ходьбы 'walk'. Дополнительно в
  // кость RightHand вшит чистый стальной меч отдельным примитивом (material WalkerSteel,
  // вес 100% на кисть) — едет за ригом при ходьбе и замахе. Ступни на y=-0.7 (под brute
  // modelYOffset 0.7 + mScale 1.0 → на землю), рост 2.2765, текстуры 1024/webp (~3.6 МБ).
  'walker': 'assets/models/walker.glb',
  // Дрон 03.10: скелет-бот для сражений (Meshy oDWzeV «skeleton_tpose_model») — авто-риг на Meshy-скелет,
  // вшит клип walk, ступни на y=0, рост 2.2765, текстура 1024 (~0.8 МБ). Малые скелеты кладбища + «Модели».
  'skel-bot': 'assets/models/skel_bot.glb?v=3',
  // Женский облик лучника на СТЕЙДЖЕ — «Берегиня Леса» / Emerald Shadow Archer (Meshy AI).
  // Пара к Стражу Леса (тумблер m/f в оружейной). 'beregina' — СТАТИЧНЫЙ детальный меш
  // (RM3545, texture-mode, упрощён до ~74k трис, только baseColor JPEG, заземлён scale 1.1986
  // + ty 1.139 → рост 2.2765) для превью/экрана выбора. 'beregina-anim' — АНИМИРОВАННЫЙ
  // авто-риг (Lii3Dn, animate-mode: mesh + отдельный скелет с теми же именами костей, что у
  // Стража → работает лук в левой руке + поза стрельбы), клип 'walk', только baseColor PNG.
  'beregina': 'assets/models/beregina.glb',
  'beregina-anim': 'assets/models/beregina_rigged.glb',
  // «Страж Короны» (Meshy ZH7XFe «Iron Sovereign», animate-mode) — облик Варвара на СТЕЙДЖЕ.
  // 'crown-guard' — СТАТИЧНЫЙ меш (оружейная/экран выбора), 'crown-guard-anim' — авто-риг
  // (тот же скелет Hips/RightHand/..., что у Стража Леса), клип 'walk', только baseColor PNG.
  'crown-guard': 'assets/models/crown_guard.glb',
  'crown-guard-anim': 'assets/models/crown_guard_rigged.glb?v=2',
  // «Supreme Commander» (Meshy Buw45c «The Iron Sovereign», animate-mode) — облик Рыцаря на СТЕЙДЖЕ.
  // Статичный меш (оружейная) + авто-риг на скелете Стража (бой), клип 'walk'.
  'commander': 'assets/models/supreme_commander.glb',
  'commander-anim': 'assets/models/supreme_commander_rigged_v6.glb', // v6 = кисти/предплечья привязаны только к своей руке, без ошмётков у пальцев (01.10); v5 = плащ/бёдра не тянутся нитями к кистям (30.09); v4 = вырезаны перепонки кисть↔бедро (29.09); v3 = веса: кисти не тянут латы/плащ, плечи +10% (29.09)
  // «Полночный Регент» (Meshy nArr9F «The Midnight Regent», animate-mode) — облик Мага на СТЕЙДЖЕ.
  // Авто-риг на скелете Стража (кость RightHand под посохи/жезл/книгу), клип 'walk', только baseColor.
  'regent': 'assets/models/midnight_regent.glb',   // статичный (оружейная)
  'regent-anim': 'assets/models/midnight_regent_rigged.glb',
  // «Ведьма» (Meshy xPmjNX «The Midnight Empress») — женский облик Мага на СТЕЙДЖЕ (тумблер ♂/♀).
  // Тот же пайплайн/скелет, что у Регента: статичная в оружейной, авто-риг 'walk' в бою.
  'witch': 'assets/models/witch.glb',
  'witch-anim': 'assets/models/witch_rigged.glb',
  // Дрон 02.10: два физических «тела» игры — Мужчина (Meshy 01a0f6d7) и Женщина (Meshy 01a0f6e5
  // «Strength in Stillness»). Авто-риг на родном скелете Meshy (те же имена костей, клип 'walk');
  // все прежние герои — скины поверх тела. Сборка: /tmp/bodies/build.py.
  // Олег 21.10: новое тело мужчины (Meshy 7JW3hq «A medieval man», родной риг Meshy, кости переименованы
  // под прежний скелет, клип 'walk' из его же анимации, 14k трис). Прежний body_male_rigged.glb остался куклой в подземелье.
  'body-m-anim': 'assets/models/body_male2.glb?v=1',
  'body-f-anim': 'assets/models/body_female_v3.glb',
  // Дрон 03.10 (стейдж): комната оружейной (Meshy ax3tmc, 40k трис) — пол + две стены углом; герой стоит
  // посреди, купленные скины висят на стенах (game.ts setupHeroPreview). На проде не грузится (см. load()).
  'adv-move': 'assets/kaykit/anims2/adv_move.glb',
  'adv-general': 'assets/kaykit/anims2/adv_general.glb',
  'adv-melee': 'assets/kaykit/anims2/adv_melee.glb',
  'adv-ranged': 'assets/kaykit/anims2/adv_ranged.glb',
  'anim-move': 'assets/kaykit/anims2/adv_move.glb',   // slim 14.10: kaykit/anims/* были дублями anims2/adv_*
  'anim-melee': 'assets/kaykit/anims2/adv_melee.glb',
  'anim-general': 'assets/kaykit/anims2/adv_general.glb',
} as Record<ModelKey, string>;

// СТЕЙДЖ (Олег 02.10): оружейная — детальные статичные фигуры (исходные сетки Meshy, 26–38k трис,
// *_hq.glb), бой — облегчённые ригнутые (−25…35% трис, *_lod.glb; скелет и узлы те же, что у
// исходной ригнутой → оружие/щит/лошадь крепятся как раньше). Прод грузит прежние файлы.
if (STAGE_SWORDS) {
  // Дрон 05.10 (стейдж): работник Открытого мира — крестьянин (Meshy rGDwZB, авто-риг на родной скелет, клип 'walk',
  // рост 2.05) и облики питомца для раздела «Питомец» оружейной (те же GLB, что в мире). Грузятся только по требованию.
  Object.assign(MODEL_URLS, {
    'worker': 'assets/models/worker_peasant.glb?v=3',
    // Дрон 08.10 (стейдж): облики работников — обычный (Meshy xTmGVH, родной риг) и зажиточный (5vLmLQ, авто-риг); клип 'walk', рост 2.05.
    'worker-regular': 'assets/models/worker_regular.glb?v=3',
    'worker-wealthy': 'assets/models/worker_wealthy.glb?v=3',
    // Олег 08.10 (стейдж): юнит армии «Рыцарь» (Meshy xuPxhc, тот же авто-риг, клип 'walk', 7,6k трис).
    'unit-knight': 'assets/models/unit_knight.glb',
    'pet-donkey': 'assets/models/donkey.glb',
    'pet-stallion': 'assets/models/horse.glb',
    'pet-royal': 'assets/models/horse_royal.glb',
    'pet-basilisk': 'assets/models/dragon_basilisk.glb',
    // Дрон 08.10 (стейдж): набор короля — конь короля (Meshy 5cGm3Y) и облик «Король» (Meshy M3MkVH, родной риг, клип 'walk', рост 2.28).
    'pet-king': 'assets/models/horse_king.glb?v=2',
    // hydra 30.10: вещи HydraNFT. hydra-wand — скипетр (в имени wand: одноручный, магия, как жезл); hydra-staff — посох мага; shield-hydra — щит на спину
    'hydra-staff': 'assets/models/hydra_staff.glb?v=5',
    'hydra-wand': 'assets/models/hydra_scepter.glb?v=5',
    'shield-hydra': 'assets/models/hydra_shield.glb?v=5',
    'hydra-breastplate': 'assets/models/hydra_plate2.glb?v=1',   // hydra5 30.10
      // hydra4 30.10: кираса и два наплечника отдельными узлами
    'hydra-cloak': 'assets/models/hydra_cloak.glb?v=5',
    'hydra-boots': 'assets/models/hydra_boot2.glb?v=1',   // hydra4 30.10: новая модель, стопа и голенище отдельными узлами
    'hydra-amulet': 'assets/models/hydra_amulet.glb?v=5',
    'hydra-ring': 'assets/models/hydra_ring.glb?v=5',
    'hydra-seal': 'assets/models/hydra_seal.glb?v=5',
    'hydra-tome': 'assets/models/hydra_tome.glb?v=5',
    'hydra-aura': 'assets/models/hydra_aura.glb?v=5',
    'helm-valor': 'assets/models/hydra_helm.glb?v=6',   // hydra2 30.10: ужат
    'steel-cuirass': 'assets/models/steel_cuirass.glb?v=1',   // STEEL4 19.11 (Дрон, свои GLB из Meshy): стальные латы, посадка — entities/hydra-gear.ts (STEEL)
    'steel-pauldron': 'assets/models/steel_pauldron.glb?v=1',
    'steel-boots': 'assets/models/steel_boots.glb?v=1',
    'steel-gauntlet': 'assets/models/steel_gauntlet.glb?v=1',
    'helm-knight': 'assets/models/helm_knight.glb?v=1',
    'chain-hauberk': 'assets/models/chain_hauberk.glb?v=1',   // CHAIN5 19.11 (Дрон, свои GLB из Meshy): кольчужный набор, посадка — entities/hydra-gear.ts (CHAIN)
    'chain-pauldron': 'assets/models/chain_pauldron.glb?v=1',
    'chain-boots': 'assets/models/chain_boots.glb?v=1',
    'chain-gloves': 'assets/models/chain_gloves.glb?v=1',
    'helm-chain': 'assets/models/helm_chain.glb?v=1',
    'lthr-coat': 'assets/models/lthr_coat.glb?v=1',   // LTHR5 20.11 (Дрон, свои GLB из Meshy): потрёпанная кожа Кожевни, посадка — entities/hydra-gear.ts (LTHR)
    'lthr-pauldron': 'assets/models/lthr_pauldron.glb?v=1',
    'lthr-boots': 'assets/models/lthr_boots.glb?v=1',
    'lthr-gloves': 'assets/models/lthr_gloves.glb?v=1',
    'helm-lthr': 'assets/models/helm_lthr.glb?v=3',   // HELM-SM 20.11 (Дрон): ещё ужат x0.78 под голову
    'rlth-coat': 'assets/models/rlth_coat.glb?v=1',   // RLT 20.11 (Дрон, свои GLB из Meshy): крепленая кожа Кожевни, посадка — entities/hydra-gear.ts (RLTH)
    'rlth-pauldron': 'assets/models/rlth_pauldron.glb?v=1',
    'rlth-boots': 'assets/models/rlth_boots.glb?v=1',
    'rlth-gloves': 'assets/models/rlth_gloves.glb?v=1',
    'helm-rlt': 'assets/models/helm_rlt.glb?v=2',   // KNIGHTHELM 19.11 (Дрон, свой GLB из Meshy): «Рыцарский шлем», посадка как у helm-valor (HELM_FIT)
      // hydra 30.10: тот же шлем с насыщенными цветами; прежний файл helm_valor.glb не тронут
   // Олег 23.10: шлем «Crown of Valor» (Meshy ei49zV → image-to-3d по превью), ширина 1, центр в 0
    'pet-spirit': 'assets/models/horse_spirit.glb?v=2',   // Дрон 23.10: призрачный конь духа (v2 — жеребец без брони + COLOR_0.a), свечение — entities/spirit-horse.ts
    'warrior-anim': 'assets/models/warrior_rigged.glb',   // Олег 13.10: облик воина из пака «Основатель» (Meshy z8ivMp), риг как у короля, без плаща
    'spirit-anim': 'assets/models/spirit_rigged.glb?v=3',   // v3 (Дрон 23.10): кости мантии Cape* + CapeFree (entities/cape-sim.ts), COLOR_0.a — тает к подолу; /tmp/w/build-spirit-cape.mjs на 46
      // Дрон 22.10: облик «Дух в мантии» (Meshy text-to-3d + риг Meshy, клип 'walk'); v2 = кости из см в метры (в PlayCanvas был ~×100), /tmp/w/fix-spirit-units.mjs на 46, скрипт /tmp/w/build-spirit.mjs на 46
    'warlord-anim': 'assets/models/warlord_rigged.glb?v=2',   // GLOW 24.11: красные прожилки светятся ночью (карта свечения из красного в текстуре, /root/work/ap-skin/glow на 46)   // WARLORD 23.11 (Дрон): облик «Полководец» (Meshy warlord, риг Mixamo → имена костей Meshy, см→м, /root/work/ap-skin/build.mjs на 46)
    'cosmic-anim': 'assets/models/cosmic_rigged.glb?v=1',   // COSMIC 28.11 (Дрон): облик «Космический рыцарь» (Meshy Cosmic Knight; кости mixamorig:* → имена рига Meshy, Draco распакован, текстуры webp → JPEG; /root/work/cosmic на 136)
    'rider-anim': 'assets/models/rider_rigged.glb?v=3',   // Олег 13.10: облик пака «Всадник» (Meshy «The Assassin»): меш + скелет и ходьба со страницы, веса — авто-скиннинг
    'slave-trader': 'assets/models/slave_trader.glb',     // Олег 20.10: рынок рабов — Торговец (Meshy 01a1587e, риг и ходьба со страницы, клип 'walk')
    'slave-trader-w': 'assets/models/slave_trader_w.glb', // Олег 20.10: Торговка (Meshy 01a15885)
    'agent-anim': 'assets/models/dark_knight_agent.glb',   // Олег 14.10: рыцари-агенты — Meshy «Dark Knight», вдвое выше героя (рост в модели), ходьба со страницы, веса — авто-скиннинг
    'king-anim': 'assets/models/king_rigged_v4.glb?v=3',   // у плаща свои кости Cape* (entities/cape-sim.ts); v4 = верхние углы плаща на Cape?0, без «крыльев»
  } as Partial<Record<ModelKey, string>>);
  Object.assign(MODEL_URLS, {
    'forest-warden': 'assets/models/forest_warden_hq.glb',
    'beregina': 'assets/models/beregina_hq.glb',
    'crown-guard': 'assets/models/crown_guard_hq.glb',
    'commander': 'assets/models/supreme_commander_hq.glb',
    'regent': 'assets/models/midnight_regent_hq.glb',
    'witch': 'assets/models/witch_hq.glb',
    'forest-warden-anim': 'assets/models/forest_warden_rigged_lod.glb',
    'beregina-anim': 'assets/models/beregina_rigged_lod.glb',
    'crown-guard-anim': 'assets/models/crown_guard_rigged_lod.glb?v=2',
    'commander-anim': 'assets/models/supreme_commander_rigged_v6_lod.glb?v=3',
    'regent-anim': 'assets/models/midnight_regent_rigged_lod.glb',
    'witch-anim': 'assets/models/witch_rigged_lod.glb',
  } as Partial<Record<ModelKey, string>>);
}

/** Статичные фигуры оружейной (стейдж): не держат старт арены — догружаются фоном после
 *  основной загрузки, до этого экран выбора показывает боевую модель. */
export const LAZY_PREVIEW_KEYS: ModelKey[] = STAGE_SWORDS
  ? ['forest-warden', 'beregina', 'crown-guard', 'commander', 'regent', 'witch']
  : [];

/** Эти модели опциональные — если файл не положили, тихо пропускаем (fallback на старые). */
// Олег 30.09: статичные фигуры оружейной на стейдже — родной Meshy baseColor 2048 PNG без сжатия (*_texture_hq.png).
const MODEL_TEXTURE: Partial<Record<ModelKey, string>> = {
  'adv-knight': 'assets/kaykit/adv/knight_texture.png',
  'adv-barbarian': 'assets/kaykit/adv/barbarian_texture.png',
  'adv-rogue': 'assets/kaykit/adv/rogue_texture.png',
  'adv-mage': 'assets/kaykit/adv/mage_texture.png',
  'adv-ranger': 'assets/kaykit/adv/ranger_texture.png',
  'bow': 'assets/kaykit/adv/ranger_texture.png',
  ...(STAGE_SWORDS ? {} : { 'sword2h': 'assets/kaykit/adv/knight_texture.png' }),
  'axe2h': 'assets/kaykit/adv/barbarian_texture.png',
  'wand': 'assets/kaykit/adv/mage_texture.png',
  'staff2': 'assets/kaykit/adv/mage_texture.png',
  'skel2-warrior': 'assets/kaykit/enemies/skeleton_texture_A.png',
  'skel2-mage': 'assets/kaykit/enemies/skeleton_texture_A.png',
  'skel2-minion': 'assets/kaykit/enemies/skeleton_texture_A.png',
  'necromancer': 'assets/kaykit/enemies/skeleton_texture_A.png',
  // Страж Леса: force-bind родной baseColor (тёмно-зелёный камуфляж), чтобы на любом
  // устройстве расцветка была из файла, а не «разноцветная крошка».
  'forest-warden': STAGE_SWORDS ? 'assets/models/forest_warden_texture_hq.jpg' : 'assets/models/forest_warden_texture.jpg',
  'forest-warden-anim': 'assets/models/forest_warden_texture.jpg',
  // Берегиня Леса: force-bind родной baseColor на любом устройстве (как у Стража Леса).
  'beregina': STAGE_SWORDS ? 'assets/models/beregina_texture_hq.jpg' : 'assets/models/beregina_texture.jpg',
  'beregina-anim': 'assets/models/beregina_texture.jpg',
  'crown-guard': STAGE_SWORDS ? 'assets/models/crown_guard_texture_hq.jpg' : 'assets/models/crown_guard_texture.jpg',
  'crown-guard-anim': 'assets/models/crown_guard_texture.jpg',
  'commander': STAGE_SWORDS ? 'assets/models/supreme_commander_texture_hq.jpg' : 'assets/models/supreme_commander_texture.jpg',
  'commander-anim': 'assets/models/supreme_commander_texture.jpg',
  'regent': STAGE_SWORDS ? 'assets/models/midnight_regent_texture_hq.jpg' : 'assets/models/midnight_regent_texture.jpg',
  'regent-anim': 'assets/models/midnight_regent_texture.jpg',
  'witch': STAGE_SWORDS ? 'assets/models/witch_texture_hq.jpg' : 'assets/models/witch_texture.jpg',
  'witch-anim': 'assets/models/witch_texture.jpg',
  'body-m-anim': 'assets/models/body_male2_texture.jpg',
  'body-f-anim': 'assets/models/body_female_texture_v3.jpg',
};

/** Не входят в общую загрузку load() — только по требованию через ensure() (работник и облики питомца, стейдж). */
export const ON_DEMAND_MODELS: ModelKey[] = ['worker', 'worker-regular', 'worker-wealthy', 'unit-knight', 'pet-donkey', 'pet-stallion', 'pet-royal', 'pet-basilisk', 'pet-king', 'pet-spirit', 'king-anim', 'warrior-anim', 'rider-anim', 'spirit-anim', 'warlord-anim', 'cosmic-anim', 'agent-anim', 'slave-trader', 'slave-trader-w', 'sword-1h-xl', 'shield-rnd', 'shield-crown'];   // FORGE-SW 20.11

// VGEAR 11.11: файлы assets/models/vg/vg_<тип>_<полоса>.glb; в общую загрузку не входят (ensure по требованию)
for (const [k, f] of [['crown', 'crown'], ['wand', 'scepter'], ['staff', 'staff'], ['breastplate', 'breastplate'], ['cloak', 'cloak'], ['boots', 'boots'], ['amulet', 'amulet'], ['ring', 'ring'], ['seal', 'seal'], ['tome', 'tome'], ['aura', 'aura'], ['shield', 'shield']] as const) {
  for (let b = 0; b < 5; b++) { const key = (k === 'shield' ? `shield-vg-${b}` : `vg-${k}-${b}`) as ModelKey; (MODEL_URLS as Record<string, string>)[key] = `assets/models/vg/vg_${f}_${b}.glb?v=2`; ON_DEMAND_MODELS.push(key); }
}

const OPTIONAL_MODELS: ModelKey[] = [
  'knight', 'sword', 'sword-enemy',
  'hero-knight', 'skel-minion', 'skel-warrior', 'skel-rogue', 'skel-mage', 'skel-golem',
  'char-barbarian', 'char-mage', 'char-rogue',
  'adv-knight', 'adv-barbarian', 'adv-rogue', 'adv-mage', 'adv-ranger',
  'chest-gold', 'chest-brown', 'barrel-large', 'barrel-small',
  'bow', 'bow-forest', 'bow-forest-g', 'bow-eldritch', 'axe', 'staff',
  'sword2h', 'sword-steel', 'sword-1h', 'shield', 'shield-paladin', 'axe2h', 'crossbow', 'dagger', 'wand', 'spellbook', 'staff2', 'staff-arcane', 'torch-order', 'club', 'sling', 'tool-pickaxe', 'tool-sickle', 'tool-axe',
  'crate-large', 'crate-small', 'crates-stacked', 'pillar', 'pillar-dec', 'rocks-dec', 'coin-stack-l', 'coin-stack-m',
  'necromancer', 'skel2-warrior', 'skel2-mage', 'skel2-minion', 'skel-bot',
  'boss-sovereign', 'boss-dragon', 'cave-lair', 'frost-guardian', 'forest-warden', 'forest-warden-anim', 'walker',
  'beregina', 'beregina-anim', 'crown-guard', 'crown-guard-anim', 'commander', 'commander-anim', 'regent', 'regent-anim', 'witch', 'witch-anim', 'body-m-anim', 'body-f-anim',
  'adv-move', 'adv-general', 'adv-melee', 'adv-ranged',
  'anim-move', 'anim-melee', 'anim-general',
];

/** Модели с мешем, которые можно ставить в мире-песочнице «Королевства 7×7».
 *  Исключены чисто-анимационные контейнеры (adv-*, anim-*) — у них нет геометрии. */
export const PLACEABLE_MODEL_KEYS: ModelKey[] = [
  'player',
  'enemy-regular', 'enemy-scout', 'enemy-brute',
  'knight', 'hero-knight',
  'skel-minion', 'skel-warrior', 'skel-rogue', 'skel-mage', 'skel-golem',
  'char-barbarian', 'char-mage', 'char-rogue',
  'adv-knight', 'adv-barbarian', 'adv-rogue', 'adv-mage', 'adv-ranger',
  'necromancer', 'skel2-warrior', 'skel2-mage', 'skel2-minion', 'skel-bot',
  'boss-sovereign', 'boss-dragon', 'cave-lair', 'frost-guardian', 'forest-warden', 'forest-warden-anim', 'walker',
  'chest-gold', 'chest-brown', 'barrel-large', 'barrel-small',
  'crate-large', 'crate-small', 'crates-stacked', 'pillar', 'pillar-dec', 'rocks-dec', 'coin-stack-l', 'coin-stack-m',
  'sword', 'bow', 'axe', 'staff', 'sword2h', 'shield', 'axe2h', 'crossbow', 'dagger', 'wand', 'spellbook', 'staff2',
];

/** Для персонажей — влить анимации (стойка/ходьба) из общих риг-контейнеров. */
export const MODEL_EXTRA_ANIMS: Partial<Record<ModelKey, ModelKey[]>> = {
  'adv-knight': ['adv-move', 'adv-general'], 'adv-barbarian': ['adv-move', 'adv-general'],
  'adv-rogue': ['adv-move', 'adv-general'], 'adv-mage': ['adv-move', 'adv-general'],
  'adv-ranger': ['adv-move', 'adv-general'],
  'hero-knight': ['anim-move', 'anim-general'],
  'char-barbarian': ['anim-move', 'anim-general'], 'char-mage': ['anim-move', 'anim-general'],
  'char-rogue': ['anim-move', 'anim-general'],
  'skel-minion': ['anim-move', 'anim-general'], 'skel-warrior': ['anim-move', 'anim-general'],
  'skel-rogue': ['anim-move', 'anim-general'], 'skel-mage': ['anim-move', 'anim-general'],
  'skel-golem': ['anim-move', 'anim-general'],
};

interface ContainerResource {
  instantiateRenderEntity?: () => pc.Entity;
  scene?: pc.Entity;
  animations?: pc.Asset[];
  textures?: pc.Asset[];
}

export interface InstantiatedModel {
  entity: pc.Entity;
  animator: Animator;
  animations: string[];
}

/**
 * Загружает glTF/GLB модели через PlayCanvas asset registry.
 * При instantiate() создаёт свежую entity + Animator со всеми клипами.
 */
export class ModelStore {
  private app: pc.Application;
  private assets = new Map<ModelKey, pc.Asset>();
  private texByKey = new Map<ModelKey, pc.Texture>();
  private texByUrl = new Map<string, pc.Texture>();
  private loaded = false;

  constructor(app: pc.Application) {
    this.app = app;
  }

  private pending = new Map<ModelKey, Promise<void>>();

  /**
   * Загрузить модели. Без аргумента — все (арены/оружейная). Со списком — только эти
   * (Дрон 30.09, Открытый мир на iPad: все 73 модели ≈78 МБ GLB + текстуры валили WebGL-контекст
   * по памяти → «всё чёрное»). Остальные догружаются по требованию через ensure().
   */
  async load(only?: ModelKey[], skip: ModelKey[] = []): Promise<void> {
    if (this.loaded) return;
    const keys = (only ?? (Object.keys(MODEL_URLS) as ModelKey[]).filter((k) => !ON_DEMAND_MODELS.includes(k))).filter((k) => !skip.includes(k));
    await this.ensure(keys);
    if (!only) this.loaded = true;
  }

  /** Догрузить модели (с их анимациями-донорами и force-текстурами), уже загруженные — мгновенно. */
  ensure(keys: ModelKey[]): Promise<void> {
    const all = new Set<ModelKey>();
    for (const k of keys) { all.add(k); for (const x of MODEL_EXTRA_ANIMS[k] ?? []) all.add(x); }
    return Promise.all([...all].map((k) => this.loadKey(k))).then(() => undefined);
  }

  private loadKey(key: ModelKey): Promise<void> {
    const url = MODEL_URLS[key];
    if (!url) return Promise.resolve();
    let p = this.pending.get(key);
    if (p) return p;
    const asset = new pc.Asset(key, 'container', { url });
    this.assets.set(key, asset);
    this.app.assets.add(asset);
    const isOptional = OPTIONAL_MODELS.includes(key);
    const glb = new Promise<void>((resolve) => {
      asset.once('load', () => resolve());
      asset.once('error', (err: unknown) => {
        if (!isOptional) {
          console.warn(`[ModelStore] failed to load ${key}:`, err);
        }
        resolve();
      });
      this.app.assets.load(asset);
    });
    const texUrl = (MODEL_TEXTURE as Record<string, string | undefined>)[key];
    const tex = !texUrl ? Promise.resolve() : new Promise<void>((resolve) => {
      this.app.assets.loadFromUrl(texUrl, 'texture', (err: string | null, a?: pc.Asset) => {
        if (!err && a && a.resource) {
          const tx = a.resource as pc.Texture;
          if (/_hq\.(png|jpg)$/.test(texUrl)) tx.anisotropy = 8;   // чёткость HQ-текстур оружейной под углом (с 30.09 они .jpg)
          this.texByKey.set(key, tx);
        }
        resolve();
      });
    });
    this.inflight++;
    const t0 = performance.now();   // Сводка 23.10 (долгий вход): сколько грузилась каждая модель — уходит в отчёт о входе
    p = Promise.all([glb, tex]).then(() => { this.inflight--; try { const W = window as any; (W.__mdlT ||= {})[key] = Math.round(performance.now() - t0); } catch { /* */ } });
    this.pending.set(key, p);
    return p;
  }

  /** Достать animation tracks из container-ассета (без instantiate меша). */
  getAnimationTracks(key: ModelKey): { tracks: { name?: string }[]; names: string[] } {
    const asset = this.assets.get(key);
    if (!asset || !asset.resource) return { tracks: [], names: [] };
    const res = asset.resource as ContainerResource;
    const tracks: { name?: string }[] = [];
    const names: string[] = [];
    for (let i = 0; i < (res.animations?.length ?? 0); i++) {
      const animAsset = res.animations![i]!;
      const track = animAsset.resource as { name?: string } | null;
      if (!track) continue;
      tracks.push(track);
      names.push((track.name && track.name.length > 0) ? track.name : `clip_${i}`);
    }
    return { tracks, names };
  }

  /** Дефер 14.10: модель не загрузилась (сеть) — забыть неудачную попытку, чтобы следующий ensure() скачал её заново. */
  forget(key: ModelKey): void {
    const a = this.assets.get(key);
    if (!a || a.resource || this.inflightKey(key)) return;
    try { this.app.assets.remove(a); } catch { /* */ }
    this.assets.delete(key);
    this.pending.delete(key);
  }
  private inflightKey(key: ModelKey): boolean { const a = this.assets.get(key); return !!a && a.loading; }

  has(key: ModelKey): boolean {
    const a = this.assets.get(key);
    return !!a && !!a.resource;
  }

  /**
   * Наложить текстуру-образ (скин) по URL на все меши entity как diffuseMap.
   * Текстура грузится и кэшируется по URL; если уже в кэше — применяется сразу,
   * иначе — по завершении асинхронной загрузки.
   */
  applyTextureFromUrl(entity: pc.Entity, url: string): void {
    const set = (tex: pc.Texture): void => {
      entity.findComponents('render').forEach((c) => {
        for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
          const m = mi.material as pc.StandardMaterial | null;
          if (m) { m.diffuseMap = tex; m.diffuse = new pc.Color(1, 1, 1); m.update(); }
        }
      });
    };
    const cached = this.texByUrl.get(url);
    if (cached) { set(cached); return; }
    this.app.assets.loadFromUrl(url, 'texture', (err: string | null, asset?: pc.Asset) => {
      if (!err && asset && asset.resource) {
        const tex = asset.resource as pc.Texture;
        this.texByUrl.set(url, tex);
        set(tex);
      }
    });
  }

  /**
   * @returns свежеинстанцированный entity + animator,
   *          или null если ресурс не загружен.
   * @param extraAnimsFrom — опционально влить ещё анимаций из других container'ов (тот же скелет).
   */
  instantiate(key: ModelKey, extraAnimsFrom?: ModelKey | ModelKey[]): InstantiatedModel | null {
    const asset = this.assets.get(key);
    if (!asset || !asset.resource) return null;
    const res = asset.resource as ContainerResource;

    let entity: pc.Entity | null = null;
    if (typeof res.instantiateRenderEntity === 'function') {
      entity = res.instantiateRenderEntity();
    } else if (res.scene) {
      entity = res.scene.clone();
    }
    if (!entity) return null;

    this.stripAnimComponents(entity);

    // KayKit char-модели (без встроенных анимаций) при инстансе в PlayCanvas 2.18
    // теряют привязку diffuseMap → материал белый и красится tint'ом в «блоб».
    // Форс-привязываем встроенную текстуру контейнера к белым материалам без карты.
    const contTex = res.textures?.[0]?.resource as pc.Texture | undefined;
    if (contTex) {
      entity.findComponents('render').forEach((c) => {
        const rc = c as pc.RenderComponent;
        for (const mi of rc.meshInstances ?? []) {
          const m = mi.material as pc.StandardMaterial | null;
          if (m && !m.diffuseMap && (m.diffuse.r + m.diffuse.g + m.diffuse.b) > 2.4) {
            m.diffuseMap = contTex;
            m.diffuse = new pc.Color(1, 1, 1);
            m.update();
          }
        }
      });
    }
    // Явная привязка текстуры по ключу (adv-*, оружие — embedded не воспринимается).
    const forceTex = this.texByKey.get(key);
    if (forceTex) {
      entity.findComponents('render').forEach((c) => {
        for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
          const m = mi.material as pc.StandardMaterial | null;
          if (m) { m.diffuseMap = forceTex; m.diffuse = new pc.Color(1, 1, 1); m.update(); }
        }
      });
    }

    if (STAGE_SWORDS && (key === 'sword' || key === 'sword2h')) this.emberfangFx(entity, key === 'sword2h');
    if (key === 'spirit-anim') this.spiritFx(entity);
    if (key === 'pet-spirit') spiritHorseFx(this.app, entity, false);   // оружейная: без дымки (превью на своём слое)

    const tracks: { name?: string }[] = [];
    const animationNames: string[] = [];
    const pushAnimsFromAsset = (a: pc.Asset | undefined): void => {
      if (!a || !a.resource) return;
      const r = a.resource as ContainerResource;
      for (let i = 0; i < (r.animations?.length ?? 0); i++) {
        const animAsset = r.animations![i]!;
        const track = animAsset.resource as { name?: string } | null;
        if (!track) continue;
        tracks.push(track);
        animationNames.push((track.name && track.name.length > 0) ? track.name : `clip_${i}`);
      }
    };

    pushAnimsFromAsset(asset);
    if (extraAnimsFrom) {
      const extras = Array.isArray(extraAnimsFrom) ? extraAnimsFrom : [extraAnimsFrom];
      for (const k of extras) pushAnimsFromAsset(this.assets.get(k));
    }

    const animator = new Animator(entity, tracks);
    this.live.push(entity);
    return { entity, animator, animations: animationNames };
  }

  /** Экземпляры, выданные instantiate (для release: пока хоть один стоит в сцене, модели не выгружаем). */
  private live: pc.Entity[] = [];
  private inflight = 0;

  /** Дрон 11.10 «iPhone 13 mini перезагружается» (стейдж): выгрузить все модели и их текстуры из памяти
   *  (лобби на время Открытого мира). Ничего не делает, если идёт загрузка или в сцене ещё стоят экземпляры.
   *  После выгрузки has() = false, ensure() загрузит заново (файлы в кэше браузера). */
  release(): boolean {
    if (this.inflight > 0) return false;
    const root = this.app.root as unknown as pc.GraphNode;
    this.live = this.live.filter((e) => { let n: pc.GraphNode | null = e; while (n && n !== root) n = n.parent; return n === root; });
    if (this.live.length) return false;
    for (const a of this.assets.values()) { try { a.unload(); this.app.assets.remove(a); } catch { /* */ } }
    // Текстуры — через их ассеты: иначе loadFromUrl по тому же адресу вернёт ассет с уже уничтоженной текстурой.
    const urls = [...this.texByUrl.keys()];
    for (const k of this.texByKey.keys()) { const u = (MODEL_TEXTURE as Record<string, string | undefined>)[k]; if (u) urls.push(u); }
    for (const u of urls) { try { const a = this.app.assets.getByUrl(u); if (a) { a.unload(); this.app.assets.remove(a); } } catch { /* */ } }
    this.assets.clear(); this.texByKey.clear(); this.texByUrl.clear(); this.pending.clear();
    this.emberMats.clear();
    this.loaded = false;
    return true;
  }

  // СТЕЙДЖ (Олег 29.09): раскалённый клинок Emberfang — эмиссия по его же текстуре (тёмная рукоять
  // почти не светится, красный клинок горит) с пульсом «жара» + дымок и искры вдоль клинка.
  /**
   * Дрон 23.10: «сделай духа настоящим». Полупрозрачное тело с холодным свечением (дышит), к подолу тает
   * (альфа в COLOR_0 модели), под капюшоном горят глаза, вокруг стелется призрачная дымка.
   */
  private spiritMat: pc.StandardMaterial | null = null;
  private spiritFx(root: pc.Entity): void {
    root.findComponents('render').forEach((c) => {
      for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
        const m0 = mi.material as pc.StandardMaterial | null;
        if (!m0) continue;
        if (!this.spiritMat) {
          const m = m0.clone() as pc.StandardMaterial;
          m.diffuse = new pc.Color(0.55, 0.62, 0.75);
          m.emissiveMap = m.diffuseMap; m.emissive = new pc.Color(0.42, 0.68, 1); m.emissiveIntensity = 1.1;
          m.opacityVertexColor = true; m.opacityVertexColorChannel = 'a'; m.diffuseVertexColor = false;
          m.opacity = 1; m.blendType = pc.BLEND_NORMAL; m.depthWrite = true;
          m.useMetalness = false; m.specular = new pc.Color(0, 0, 0); m.gloss = 0;
          m.update();
          this.spiritMat = m;
          let t = 0;
          this.app.on('update', (dt: number) => {
            t += dt;
            m.emissiveIntensity = 1.1 + 0.25 * Math.sin(t * 1.9) + 0.08 * Math.sin(t * 7.3);
            m.update();
          });
        }
        mi.material = this.spiritMat;
      }
    });
    const head = root.findByName('Head') as pc.Entity | null;
    const front = root.findByName('headfront') as pc.Entity | null;
    if (head && front) {
      const eyeMat = new pc.StandardMaterial();
      eyeMat.diffuse = new pc.Color(0, 0, 0); eyeMat.emissive = new pc.Color(0.55, 0.95, 1); eyeMat.emissiveIntensity = 3;
      eyeMat.useLighting = false; eyeMat.update();
      root.syncHierarchy();
      // глаза — в мировых метрах: смещение от Head к лицу, ставим через мир и пересчитываем в локаль кости
      const hp = head.getPosition(), fp = front.getPosition();
      const fw = new pc.Vec3().sub2(fp, hp); const fl = fw.length() || 1; fw.mulScalar(1 / fl);
      const up = head.up.clone(); const side = new pc.Vec3().cross(up, fw).normalize();
      const sc = head.getWorldTransform().getScale().x || 1;
      for (const sgn of [-1, 1]) {
        const e = new pc.Entity('spirit-eye');
        e.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false, material: eyeMat });
        head.addChild(e);
        e.setPosition(hp.clone().add(fw.clone().mulScalar(0.1)).add(up.clone().mulScalar(0.08)).add(side.clone().mulScalar(0.035 * sgn)));
        e.setLocalScale(0.022 / sc, 0.016 / sc, 0.012 / sc);
      }
    }
    if (!this.smokeTex) this.makeSmokeTex();
    const hips = root.findByName('Hips') as pc.Entity | null;
    if (hips) {
      const wisp = new pc.Entity('spirit-wisp');
      hips.addChild(wisp);
      const sc = hips.getWorldTransform().getScale().x || 1;
      wisp.setLocalScale(1 / sc, 1 / sc, 1 / sc);
      wisp.setLocalPosition(0, -0.35 / sc, 0);
      wisp.addComponent('particlesystem', {
        numParticles: 26, lifetime: 1.8, rate: 0.06, rate2: 0.1, loop: true, autoPlay: true,
        emitterShape: pc.EMITTERSHAPE_BOX, emitterExtents: new pc.Vec3(0.5, 0.9, 0.4), localSpace: false,
        colorMap: this.smokeTex, blendType: pc.BLEND_ADDITIVE, depthWrite: false, lighting: false,
        startAngle: 0, startAngle2: 360,
        velocityGraph: new pc.CurveSet([[0, 0], [0, 0.35], [0, 0]]), velocityGraph2: new pc.CurveSet([[0, 0], [0, 0.6], [0, 0]]),
        scaleGraph: new pc.Curve([0, 0.25, 1, 0.7]),
        alphaGraph: new pc.Curve([0, 0, 0.3, 0.35, 1, 0]),
        colorGraph: new pc.CurveSet([[0, 0.35], [0, 0.6], [0, 0.85]]),
      });
    }
  }
  private makeSmokeTex(): void {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.smokeTex = new pc.Texture(this.app.graphicsDevice, { width: 64, height: 64, format: pc.PIXELFORMAT_RGBA8 });
    this.smokeTex.setSource(cv);
  }
  private emberMats = new Set<pc.StandardMaterial>();
  private emberPulse = false;
  private smokeTex: pc.Texture | null = null;
  private emberfangFx(root: pc.Entity, twoHanded: boolean): void {
    root.findComponents('render').forEach((c) => {
      for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
        const m = mi.material as pc.StandardMaterial | null;
        if (!m || !m.diffuseMap || m.name === 'emberfang-grip' || this.emberMats.has(m)) continue; // рукоять — холодная
        m.emissiveMap = m.diffuseMap;
        m.emissive = new pc.Color(1, 0.42, 0.12);
        m.emissiveIntensity = 1.6;
        m.update();
        this.emberMats.add(m);
      }
    });
    if (!this.emberPulse) {
      this.emberPulse = true;
      let t = 0;
      this.app.on('update', (dt: number) => {
        t += dt;
        const k = 1.6 + 0.45 * Math.sin(t * 5.3) + 0.2 * Math.sin(t * 13.1);
        for (const m of this.emberMats) { m.emissiveIntensity = k; m.update(); }
      });
    }
    if (!this.smokeTex) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const g = cv.getContext('2d')!;
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.45, 'rgba(255,255,255,0.45)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      this.smokeTex = new pc.Texture(this.app.graphicsDevice, { width: 64, height: 64, format: pc.PIXELFORMAT_RGBA8 });
      this.smokeTex.setSource(cv);
    }
    // Клинок в локали корня меча (GLB-узел: s·y + t): от гарды до острия.
    const s = twoHanded ? 1.245 : 0.937, tY = twoHanded ? 1.2219 : 1.08248; // +0.45 сдвиг вдоль клинка (Олег 30.09)
    const y0 = -0.2 * s + tY, y1 = 0.95 * s + tY;
    const fx = new pc.Entity('emberfang-fx');
    fx.setLocalPosition(0, (y0 + y1) / 2, 0);
    root.addChild(fx);
    const ext = new pc.Vec3(0.12 * s, y1 - y0, 0.04);
    const smoke = new pc.Entity('emberfang-smoke');
    fx.addChild(smoke);
    smoke.addComponent('particlesystem', {
      numParticles: 36, lifetime: 1.6, rate: 0.045, rate2: 0.07, loop: true, autoPlay: true,
      emitterShape: pc.EMITTERSHAPE_BOX, emitterExtents: ext, localSpace: false,
      colorMap: this.smokeTex, blendType: pc.BLEND_NORMAL, depthWrite: false, lighting: false,
      startAngle: 0, startAngle2: 360,
      velocityGraph: new pc.CurveSet([[0, -0.04, 1, 0.04], [0, 0.18, 1, 0.3], [0, -0.04, 1, 0.04]]),
      velocityGraph2: new pc.CurveSet([[0, 0.04, 1, -0.04], [0, 0.3, 1, 0.5], [0, 0.04, 1, -0.04]]),
      rotationSpeedGraph: new pc.Curve([0, 40]), rotationSpeedGraph2: new pc.Curve([0, -40]),
      scaleGraph: new pc.Curve([0, 0.03, 1, 0.17]),
      colorGraph: new pc.CurveSet([[0, 0.45, 1, 0.3], [0, 0.4, 1, 0.3], [0, 0.38, 1, 0.3]]),
      alphaGraph: new pc.Curve([0, 0, 0.15, 0.35, 1, 0]),
    });
    const sparks = new pc.Entity('emberfang-sparks');
    fx.addChild(sparks);
    sparks.addComponent('particlesystem', {
      numParticles: 14, lifetime: 0.8, rate: 0.08, rate2: 0.16, loop: true, autoPlay: true,
      emitterShape: pc.EMITTERSHAPE_BOX, emitterExtents: ext, localSpace: false,
      colorMap: this.smokeTex, blendType: pc.BLEND_ADDITIVE, depthWrite: false, lighting: false,
      velocityGraph: new pc.CurveSet([[0, -0.08, 1, 0.08], [0, 0.25, 1, 0.5], [0, 0.08, 1, -0.08]]),
      velocityGraph2: new pc.CurveSet([[0, 0.08, 1, -0.08], [0, 0.4, 1, 0.75], [0, -0.08, 1, 0.08]]),
      scaleGraph: new pc.Curve([0, 0.025, 1, 0.006]),
      colorGraph: new pc.CurveSet([[0, 1, 1, 1], [0, 0.75, 1, 0.3], [0, 0.25, 1, 0.05]]),
      alphaGraph: new pc.Curve([0, 1, 1, 0]),
    });
  }

  /**
   * Удаляет любые pc.AnimComponent из дерева entity.
   * Защита от наследия первой версии загрузчика, где anim навешивался автоматически.
   * Без этого AnimController падает каждый кадр на reading 'loop' of undefined.
   */
  private stripAnimComponents(root: pc.Entity): void {
    const visit = (e: pc.Entity): void => {
      if (e.anim) {
        try { e.removeComponent('anim'); } catch { /* ignore */ }
      }
      const children = e.children;
      if (children) {
        for (const c of children) {
          if (c instanceof pc.Entity) visit(c);
        }
      }
    };
    visit(root);
  }
}
