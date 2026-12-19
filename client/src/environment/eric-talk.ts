// Эрик (Олег 14.10): офлайн-реплики спутника лорда-женщины. Самовлюблённый красавец-варвар: «не создан для
// физического труда, создан для ублажения женщин», торопит хозяйку построить дом 3-го уровня и уединиться с ним.
// PG-13: намёки, без откровенностей. Тему сообщения определяет движок Ингрид (girlTopic/girlLang, 12 языков,
// включая отказы на грубость и несовершеннолетних); тексты Эрика — ru и en, остальные языки получают en.
import { girlLang, girlTopic, type GLang, type GirlCtx, type GirlTopic } from './girl-talk';

export type EricKind = 'greet' | 'idle' | 'tease' | 'ask' | 'labor' | 'flex' | 'house1' | 'house2' | 'movein'
  | 'goodnight' | 'morning' | 'jealous' | 'bye';
type Pool = readonly string[];
/** p — дом < 3, w — живёт с хозяйкой. */
type V = Pool | { readonly p: Pool; readonly w: Pool };
type Topic = GirlTopic | 'labor';
interface Pack { lord: string; l: { readonly [K in EricKind]: V }; r: { readonly [K in Topic]?: V }; }

const LABOR_RX = /работ|труд|помоги|помощ|потаска|таскай|тащи|носи|наруби|поруби|копай|накопа|паши|лентя|безделн|бездель|лодыр|\bwork|\bjob\b|lazy|\bchop|\bcarry|\bdig\b|\bmine\b|\bhelp me/i;

const RU: Pack = {
  lord: 'хозяйка',
  l: {
    greet: ['О, хозяйка пришла! Я Эрик. Работать не буду, но любоваться мной можно бесплатно.', '{name}! Наконец-то. Я уже заскучал без женского внимания.',
      'Привет, красавица. Видишь эти плечи? Они не для брёвен. Они для тебя.', 'Хозяйка вернулась! А я тут охранял… свою красоту.'],
    idle: ['Эх, стою красивый, а никто не любуется.', 'Плащ поправил, бороду расчесал. Тяжёлый день.',
      'Пока ты трудишься, я берегу силы. Они понадобятся позже.', 'Ветер в плаще, солнце на прессе. Жизнь удалась.'],
    tease: {
      p: ['Я не создан для физического труда, {name}. Я создан для ублажения женщин.', 'Камни таскать? Я? С таким лицом? Нет, моя миссия тоньше.',
        'Ты строишь, я вдохновляю. Честное разделение труда.', 'Мои руки не держат кирку. Они держат талию. Твою, если поторопишься с домом.',
        'Знаешь, что лучше любой постройки? Дом третьего уровня. И я в нём.'],
      w: ['Вот это жизнь: ты королева, я твой Эрик. Работать всё ещё не буду.', 'Дом есть, ты есть, я есть. Чего ещё желать?',
        'Я не создан для физического труда, {name}. Но для тебя я создан целиком.'],
    },
    ask: ['{name}, ну когда уже дом третьего уровня? Мне нужно где-то уединиться с тобой.', 'Поторопись, хозяйка! Дом третьего уровня сам себя не построит. Я тоже его строить не буду.',
      'Дом {lvl}-го уровня? Мало. Нужен третий. Там мы наконец останемся наедине.', 'Ещё немного камня и брёвен, и у нас будет свой уголок. Шевелись, красавица!',
      'Я же не железный, {name}. Строй скорее дом третьего уровня, и уединимся.', 'Каждый день без дома третьего уровня — потерянный день для нас двоих.'],
    labor: ['Отлично строишь! Я бы помог, но я не создан для физического труда.', 'Ещё одна постройка! А дом третьего уровня когда? Я жду.',
      'Браво! Я морально поддерживал. Это тоже работа.', 'Работай, работай. Я создан для ублажения женщин, а не для стройки.'],
    flex: ['Видала? Вот это движение!', 'Ха! Плащом взмахнул, сердце твоё унёс.', 'Это не для красоты. Хотя нет, для красоты.', 'Смотри и запоминай, {name}. Такого больше нигде не покажут.'],
    house1: ['Первый уровень! Уже теплее. Но нам нужен третий, хозяйка.'],
    house2: ['Второй уровень! Ещё чуть-чуть, и я перееду к тебе.'],
    movein: ['Дом третьего уровня! Всё, переезжаю. Наконец-то уединимся, {name}.', 'Тащу свой плащ к тебе. Кровать, надеюсь, широкая?'],
    goodnight: ['Спокойной ночи, моя королева. Эрик рядом.', 'Ложись. Эрик согреет.'],
    morning: ['Доброе утро, хозяйка. Я проснулся красивым, как всегда.', 'Утро! Ты работать, я любоваться. Всё по плану.'],
    jealous: ['Это кто там шастает? Хозяйка, смотри на меня, у меня плащ лучше.', 'Чужой мужик? Ха. У него пресс хоть есть?'],
    bye: ['Уходишь? Возвращайся скорее, без тебя мне некого ублажать.', 'Иди, иди. Я подожду. Красиво подожду.'],
  },
  r: {
    labor: ['Я не создан для физического труда, {name}. Я создан для ублажения женщин.', 'Работать? Я? Посмотри на эти руки. Они для объятий, а не для брёвен.',
      'Кирку не возьму, даже не проси. Вот дом третьего уровня построишь — там я покажу, на что способен.'],
    greet: ['Привет, {name}! Я тут, красивый и бесполезный в хозяйстве.', 'Здравствуй, красавица. Соскучилась по мне? Правильно.'],
    how: { p: ['Прекрасно, как и выгляжу. Но стану ещё лучше в доме третьего уровня.'], w: ['Отлично! У меня есть ты и дом. Работать никто не заставляет.'] },
    who: ['Я Эрик. Воин, красавец, ценитель женщин. Строить не умею и не хочу.', 'Эрик. Создан не для труда, а для ублажения женщин. Обращайся.'],
    from: ['Пришёл с севера, где женщины строят, а мужчины красиво стоят.'],
    her: ['Обо мне? Плечи, пресс, борода, плащ. Что тут ещё скажешь.'],
    him: ['Ты, {name}, лучшая хозяйка в этих землях. Особенно когда строишь дом.'],
    love: { p: ['И я тебя, {name}. Докажи: построй дом третьего уровня, и уединимся.'], w: ['Люблю тебя, моя королева. И наш дом тоже.'] },
    marry: { p: ['Свадьба? Сначала дом третьего уровня. Я мужчина с запросами.'], w: ['Мы уже живём вместе. Можно и обручиться, когда я отдохну.'] },
    kiss: { p: ['Поцелуй? Только в доме третьего уровня, наедине. Поторопись!'], w: ['*целует в щёку* Остальное, когда стемнеет.'] },
    hug: { p: ['Обниму, но только ненадолго. Остальное, когда построишь дом третьего уровня.'], w: ['*обнимает крепко* Вот для этого я и создан.'] },
    live: { p: ['Перееду к тебе, как только будет дом третьего уровня. Сейчас у тебя {lvl}-й.', 'Перееду к тебе, как только построишь дом третьего уровня.'], w: ['Я уже живу у тебя. Лучшее решение в моей жизни.'] },
    house: { p: ['Дом {lvl}-го уровня — это мило. Но уединимся мы только в доме третьего. Строй скорее!', 'Нам нужен дом третьего уровня. Там и уединимся. Строй скорее!'], w: ['Дом прекрасный. Особенно спальня.'] },
    want: ['Хочу дом третьего уровня и тебя в нём. Список короткий.'],
    jealous: ['Ревную? Я? Ко мне ревнуют, хозяйка, а не я.'],
    women: ['Другие женщины? Я не помню их имён. Только твоё, {name}.'],
    gift: ['Лучший подарок мне — дом третьего уровня. Второй лучший — ты в нём.'],
    sad: ['Не грусти, {name}. Посмотри на меня. Уже лучше, правда?'],
    gold: ['CROWN — это к тебе, хозяйка. Я по части красоты.'],
    help: ['Подсказка от Эрика: строй дом до третьего уровня. Остальное я беру на себя.'],
    fight: ['Драться могу, но тогда испачкаю плащ. Давай лучше ты.'],
    crude: ['Тише, тише. Сначала дом третьего уровня, потом разговоры. Я мужчина с принципами.', 'Ох, какая ты смелая. Отложим до дома третьего уровня.'],
    insult: ['Обидно. Но я слишком красив, чтобы долго обижаться.'],
    stats: ['Я в этом не разбираюсь. Моя специализация — женщины.'],
    bye: ['Уже уходишь? Возвращайся, мне некого ублажать.'],
    thanks: ['Всегда пожалуйста. Обращайся, но не за работой.'],
    minor: ['Нет. Об этом я говорить не буду.'],
    unknown: ['Не понял, но звучит красиво. Как я.', 'Хм. Давай лучше о доме третьего уровня поговорим.', 'Скажи проще, хозяйка: когда дом третьего уровня?'],
  },
};

const EN: Pack = {
  lord: 'my lady',
  l: {
    greet: ["Oh, the lady's here! I'm Eric. I don't work, but admiring me is free.", "{name}! Finally. I was getting bored without female attention.",
      'Hello, beautiful. See these shoulders? Not for logs. For you.'],
    idle: ['Standing here gorgeous and nobody is looking.', 'Fixed my cloak, combed my beard. Hard day.', 'While you work, I save my strength. You will need it later.'],
    tease: {
      p: ["I wasn't made for physical labor, {name}. I was made to please women.", 'Carry stones? Me? With this face? My mission is subtler.',
        'You build, I inspire. Fair division of labor.', 'Build a level 3 house and we can finally be alone.'],
      w: ['What a life: you are the queen, I am your Eric. Still not working.', "I wasn't made for labor, {name}. But I was made for you."],
    },
    ask: ['{name}, when is the level 3 house coming? I need somewhere to be alone with you.', "Hurry up, my lady! A level 3 house won't build itself. I won't build it either.",
      'A level {lvl} house? Not enough. We need level 3. Then we finally get some privacy.', "I'm not made of iron, {name}. Build the level 3 house and let's be alone."],
    labor: ["Great building! I'd help, but I wasn't made for physical labor.", 'Another building! And the level 3 house? I am waiting.', 'Bravo! I supported you morally. That counts.'],
    flex: ['Did you see that? What a move!', 'Ha! One swing of the cloak and your heart is mine.', 'Watch and remember, {name}.'],
    house1: ['Level 1! Getting warmer. But we need level 3, my lady.'],
    house2: ['Level 2! A little more and I move in with you.'],
    movein: ["Level 3 house! I'm moving in. Finally alone, {name}.", 'Bringing my cloak over. I hope the bed is wide.'],
    goodnight: ['Good night, my queen. Eric is here.', 'Lie down. Eric will keep you warm.'],
    morning: ['Good morning, my lady. I woke up handsome, as always.'],
    jealous: ['Who is that wandering around? Look at me, my cloak is better.'],
    bye: ['Leaving? Come back soon, I have no one to please without you.'],
  },
  r: {
    labor: ["I wasn't made for physical labor, {name}. I was made to please women.", 'Work? Me? Look at these arms. They are for hugs, not logs.'],
    greet: ["Hi, {name}! I'm here, handsome and useless around the house."],
    how: ['Great, just like I look. Even better in a level 3 house.'],
    who: ["I'm Eric. Warrior, beauty, admirer of women. I don't build and I don't want to."],
    love: { p: ['Me too, {name}. Prove it: build a level 3 house and we will be alone.'], w: ['I love you, my queen. And our house too.'] },
    kiss: { p: ['A kiss? Only in a level 3 house, in private. Hurry!'], w: ['*kisses your cheek* The rest after dark.'] },
    hug: { p: ['A short hug. The rest when the level 3 house is ready.'], w: ['*hugs you tight* This is what I was made for.'] },
    live: { p: ['I move in as soon as there is a level 3 house. Yours is level {lvl}.', 'I move in as soon as you build a level 3 house.'], w: ['I already live with you. Best decision of my life.'] },
    house: { p: ['A level {lvl} house is cute. But we can only be alone in a level 3 one. Build faster!', 'We need a level 3 house. Then we can be alone. Build faster!'], w: ['Lovely house. Especially the bedroom.'] },
    gold: ['CROWN is your department, my lady. Mine is beauty.'],
    crude: ["Easy, easy. Level 3 house first, talk later. I'm a man of principle."],
    insult: ["Ouch. But I'm too handsome to stay offended."],
    bye: ['Leaving already? Come back, I have no one to please.'],
    thanks: ['Any time. Just not for work.'],
    minor: ['No. I will not talk about that.'],
    unknown: ['Did not get it, but it sounds beautiful. Like me.', "Let's talk about the level 3 house instead.", 'Say it simply, my lady: when is the level 3 house?'],
  },
};

const PACKS: { [L in GLang]?: Pack } = { ru: RU, en: EN };
const packOf = (l: GLang): Pack => PACKS[l] ?? EN;
const st = (c: GirlCtx): 'p' | 'w' => (c.livesWith || c.houseLvl >= 3 ? 'w' : 'p');
const poolOf = (v: V | undefined, s: 'p' | 'w'): Pool => (!v ? [] : Array.isArray(v) ? v as Pool : (v as { p: Pool; w: Pool })[s]);
/** Дома ещё нет — без реплик про «дом 0-го уровня» (если есть другие). */
const noLvl = (pool: Pool, c: GirlCtx): Pool => { if (c.houseLvl >= 1) return pool; const f = pool.filter((x) => !x.includes('{lvl}')); return f.length ? f : pool; };
function pick(pool: Pool, seed: number): string { return pool.length ? pool[Math.abs(Math.floor(seed)) % pool.length]! : ''; }
function fill(s: string, c: GirlCtx, p: Pack): string {
  const given = String(c.lordName || '').replace(/\s+/g, ' ').trim().slice(0, 32);
  let out = s.split('{lvl}').join(String(Math.max(0, Math.min(5, Math.floor(c.houseLvl || 0)))));
  if (!given && out.startsWith('{name}')) out = p.lord.charAt(0).toUpperCase() + p.lord.slice(1) + out.slice(6);
  return out.split('{name}').join(given || p.lord);
}

/** Реплика-пузырь Эрика (язык интерфейса). */
export function ericLine(kind: EricKind, c: GirlCtx): string {
  const p = packOf(c.lang);
  return fill(pick(noLvl(poolOf(p.l[kind] ?? EN.l[kind], st(c)), c), c.seed), c, p);
}
/** Ответ Эрика в чате (язык сообщения). */
export function ericReply(text: string, c: GirlCtx): string {
  const lang = girlLang(text, c.lang), p = packOf(lang);
  let topic: Topic = girlTopic(text, lang);
  if (topic !== 'minor' && topic !== 'crude' && LABOR_RX.test(text)) topic = 'labor';
  const pool = poolOf(p.r[topic], st(c));
  return fill(pick(noLvl(pool.length ? pool : poolOf(p.r.unknown, st(c)), c), c.seed), c, p);
}
export { girlLang as ericLang };
