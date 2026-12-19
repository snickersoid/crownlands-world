// Ингрид — офлайн-диалоги спутницы лорда (без ИИ и сети). 12 языков, PG-13: флирт и намёки, без откровенностей.
// До дома 3-го уровня — дразнит и мотивирует; дом готов — радостно соглашается; живёт с лордом — нежная спутница.
// Грубость/откровенность — достойно уводит в сторону; намёк на несовершеннолетних — холодный короткий отказ.
// Никаких цен/токенов/денег реального мира, статистики и онлайна; ничего не делает за лорда (золото, телепорт).

export type GLang = 'en' | 'ru' | 'es' | 'pt' | 'zh' | 'ja' | 'ko' | 'hi' | 'id' | 'vi' | 'ar' | 'tr';

export interface GirlCtx {
  lang: GLang;
  houseLvl: number;
  livesWith: boolean;
  lordName: string;
  night: boolean;
  seed: number;
}

export type GirlKind =
  | 'greet' | 'idle' | 'tease' | 'house1' | 'house2' | 'house3' | 'movein'
  | 'goodnight' | 'morning' | 'build' | 'jealous' | 'bye';

export type GirlTopic =
  | 'greet' | 'how' | 'who' | 'from' | 'her' | 'him' | 'love' | 'marry' | 'kiss' | 'hug' | 'live' | 'house'
  | 'want' | 'jealous' | 'women' | 'gift' | 'sad' | 'gold' | 'help' | 'fight' | 'crude' | 'insult' | 'stats'
  | 'bye' | 'thanks' | 'minor' | 'unknown';

/** p — дом < 3 и не живёт вместе; r — дом готов, ещё не переехала; w — живёт с лордом. */
type St = 'p' | 'r' | 'w';
export type Pool = readonly string[];
/** Пул реплик: общий или по состояниям (r отсутствует → берётся w). */
export type V = Pool | { readonly p: Pool; readonly r?: Pool; readonly w: Pool };

export interface GirlPack {
  /** Обращение по умолчанию, если имя лорда пустое. */
  readonly lord: string;
  /** Ключевые слова: префикс слова; '=' в начале — слово целиком; с пробелом — фраза (начало фразы). */
  readonly kw: { readonly [K in GirlTopic]?: Pool };
  readonly r: { readonly [K in GirlTopic]: V };
  readonly l: { readonly [K in GirlKind]: V };
}

/** Порядок проверки тем: безопасность → отказы → самое конкретное → общее. */
const ORDER: readonly GirlTopic[] = [
  'minor', 'crude', 'insult', 'stats', 'gold', 'live', 'marry', 'house', 'help', 'kiss', 'hug', 'love',
  'jealous', 'women', 'gift', 'him', 'her', 'sad', 'fight', 'want', 'who', 'from', 'how', 'thanks', 'bye', 'greet',
];
const SAFETY: readonly GirlTopic[] = ['minor', 'crude'];
/** Темы, ключи которых годятся как подсказка языка (без грубых слов — они часто совпадают между языками). */
const HINT: readonly GirlTopic[] = ORDER.filter((t) => t !== 'minor' && t !== 'crude' && t !== 'insult');

// ───────────────────────────────────────── RU ─────────────────────────────────────────
const RU: GirlPack = {
  lord: "мой лорд",
  kw: {
    greet: ["привет", "здравств", "=здорово", "=хай", "добрый день", "добрый вечер", "доброе утро", "доброго", "салют", "=ку", "хеллоу", "ингрид", "=йо", "приве"],
    how: ["как дела", "как ты", "как жизнь", "как поживаешь", "как настроени", "чем занята", "что делаешь", "как сама"],
    who: ["кто ты", "ты кто", "зовут", "твое имя", "как звать", "представ"],
    from: ["откуда", "родом", "родин", "племя", "племен", "=север", "где ты жила", "где ты родилась"],
    her: ["красив", "красотк", "прекрасн", "сексуальн", "секси", "горяч", "=милая", "милашк", "богин", "шикарн", "краса", "обалденн", "классная", "нравишься", "нравишся", "глаза", "глазк", "волос", "улыбк", "фигур", "очаровательн", "хорошенькая", "лапочк", "зайка", "киса"],
    him: ["я красив", "я тебе нрав", "нравлюсь", "я хорош", "что ты думаешь обо мне", "как я тебе", "я сильн", "я крут", "похвали", "комплимент мне", "я симпатичн"],
    love: ["любишь", "люблю", "любов", "любим", "влюб", "обожаю", "скучаю", "сердце", "будь моей девушкой", "моя девушка"],
    marry: ["жени", "замуж", "свадьб", "=жена", "женой", "обручи", "=кольцо", "невест"],
    kiss: ["поцел", "целуй", "целую", "целова", "чмок", "губк", "=губы"],
    hug: ["обним", "обнять", "обнима", "прижм", "объяти"],
    live: ["живи со мной", "жить со мной", "живи у меня", "жить вместе", "переезж", "перееде", "переспим", "переспать", "спать со мной", "спи со мной", "ляг со мной", "=ложись", "в постел", "в кровать", "моя постель", "ко мне домой", "будь моей", "будешь моей", "останься", "хочу тебя", "поспим вместе"],
    house: ["=дом", "=дома", "=доме", "=домик", "дому", "хижин", "=хата", "жилье", "ратуш", "уровен", "уровн", "=лвл", "=лвла", "построй", "строить", "постро", "=изба", "=избу", "терем"],
    help: ["помоги", "помощь", "помогите", "как играть", "что делать", "квест", "задани", "=меню", "корон", "подскаж", "не понимаю", "гайд", "обучени", "куда идти", "как начать"],
    gold: ["золот", "денег", "деньг", "=дай", "дай мне", "ресурс", "телепорт", "перенеси", "сделай за меня", "монет", "накорми", "=бабки", "бабл"],
    fight: ["=бой", "=бои", "битв", "драк", "сражен", "сраж", "=волк", "волки", "волков", "морак", "монстр", "чудовищ", "охот", "=меч", "воин", "враг", "убил", "убью", "топор", "=арена"],
    jealous: ["ревну", "ревнив", "ревност"],
    women: ["другая", "другую", "других девуш", "другой девуш", "девушк", "женщин", "=бабы", "=баба", "=бабу", "эльфийк", "принцесс", "измен", "любовниц", "гарем"],
    gift: ["подар", "цвет", "букет", "украшен", "ожерель", "сувенир", "=держи", "это тебе"],
    sad: ["устал", "грустн", "грущу", "печал", "=плохо", "тоска", "тоскл", "одиноко", "одинок", "депрес", "скучно", "нет сил", "проиграл", "обидно", "хреново", "утомил", "спать хочу", "=грусть"],
    want: ["чего ты хочешь", "что ты хочешь", "чего хочешь", "что тебе нужно", "что тебе надо", "чего желаешь", "=хочешь", "желани", "мечта", "мечтаешь"],
    crude: ["секс", "трах", "ебат", "ебу", "ебал", "выеб", "=еби", "сиськ", "сиси", "=голая", "=голую", "=голой", "раздев", "раздень", "разден", "минет", "отсос", "пососи", "=член", "=хуй", "=хуе", "=хуя", "хуё", "пизд", "=жопа", "=жопу", "жопк", "кончить", "=кончи", "=кончу", "сперм", "оргазм", "возбужд", "интим", "=грудь", "=груди", "попк", "=попа", "=попу", "порн", "голенькая", "трусик", "лифчик", "пенис", "вагин"],
    insult: ["=дура", "дурак", "дурн", "тупая", "=тупица", "уродин", "уродл", "шлюх", "=сука", "сучк", "тварь", "идиот", "=овца", "=корова", "жирн", "некрасив", "мерзк", "бесишь", "отстань", "заткнись", "ненавижу", "=стерва", "=коза", "=дебил", "проститутк"],
    stats: ["онлайн", "статист", "сколько игрок", "админ", "модер", "разработ", "сервер", "=бот", "=боты", "=ии", "нейросет", "чатгпт", "=gpt", "=курс", "токен", "крипт", "=цена", "донат", "бирж", "инвест"],
    thanks: ["спасиб", "благодар", "=спс", "пасиб", "=мерси", "сенкс"],
    bye: ["=пока", "=покеда", "до свидан", "прощай", "ухожу", "мне пора", "до встречи", "спокойной ночи", "=споки", "бывай", "увидимся", "до завтра", "сладких снов"],
    minor: ["малолет", "несовершеннолет", "школьниц", "лоли", "маленькая девочка", "подросток", "детск", "школот", "=малолетка"],
  },
  r: {
    greet: {
      p: [
        "А вот и ты, {name}. Я уж думала, ты забыл дорогу ко мне… Как продвигается мой дом?",
        "Привет, лорд. Смотришь так, будто уже построил мне дом третьего уровня. А построил?",
        "Здравствуй, {name}. Варварка ждёт — но не вечно. Дом третьего уровня, помнишь?",
        "О, явился! Улыбнись, лорд, — тебе идёт. А теперь иди строй.",
        "Ну здравствуй, {name}. Подойди ближе… но не слишком. Сначала дом.",
      ],
      r: [
        "{name}! Я видела твой дом. Третий уровень… Ну что, показывай, где тут моя половина кровати?",
        "Привет, мой лорд. Слово ты сдержал — дом готов. Теперь моя очередь сдержать своё.",
        "Ты построил его… для меня? Ладно, не задирай нос. Но я впечатлена.",
      ],
      w: [
        "Вернулся, {name}… Я скучала. Только никому не говори — у варваров репутация.",
        "Мой лорд дома. Иди сюда, дай на тебя посмотреть.",
        "Привет, любимый. Очаг горит, я рядом — что ещё нужно лорду для счастья?",
        "А вот и мой муж… ну, почти муж. Как прошёл день, {name}?",
      ],
    },
    how: {
      p: [
        "Мёрзну на ветру, {name}. А могла бы греться в твоём доме третьего уровня.",
        "Отлично, лорд. Точу топор и жду, когда ты наконец достроишь мне дом.",
        "Лучше, чем у твоего дома — он всё ещё маловат для меня.",
      ],
      r: ["Прекрасно! У меня теперь есть дом — и лорд в придачу, {name}."],
      w: [
        "Хорошо, когда ты рядом, {name}. А у тебя?",
        "Дом тёплый, мой лорд рядом — жаловаться не на что.",
        "Счастлива. Только не задавайся.",
      ],
    },
    who: [
      "Я Ингрид, дочь северных ветров. Запомни это имя, {name} — ты будешь шептать его ночами.",
      "Ингрид. Варварка. Гордая, дикая и очень разборчивая в мужчинах.",
      "Меня зовут Ингрид. Топором владею лучше, чем большинство твоих рыцарей, лорд.",
      "Ингрид, воительница с севера. А ты, говорят, лорд, который строит королевство? Докажи.",
    ],
    from: [
      "С севера, {name}. Там, где снег по пояс, а мужчины строят дома голыми руками.",
      "Мои земли далеко за Солярией и Понтоласом. Там не выжить слабым — и не полюбить слабого.",
      "Я родилась в метель, лорд. Поэтому меня так трудно согреть… но ты попробуй.",
      "Из племени, где женщины выбирают сами. И я, кажется, присматриваюсь к тебе.",
    ],
    her: [
      "Знаю, {name}. Но слышать это из твоих уст — приятно.",
      "Красивая? Я ещё и опасная. Не забывай.",
      "Льстец… Продолжай, мне нравится.",
      "Ты не первый, кто это говорит. Но, может, станешь первым, кого я выберу.",
      "Ох, лорд, я краснею. Никому не говори — у варваров так не принято.",
    ],
    him: {
      p: [
        "Ты? Хорош. Плечи что надо. Ещё бы дом третьего уровня — и был бы идеален.",
        "Нравишься, {name}. Но варварку берут делами, а не взглядом.",
        "Красив, силён… и до сих пор без настоящего дома для меня. Исправь последнее.",
        "Мне нравится, как ты смотришь. А ещё больше понравится, как ты строишь.",
      ],
      w: [
        "Ты лучший лорд во всех Новых Землях, {name}. И ты мой.",
        "Ты построил мне дом. Для варварки это красивее любых стихов.",
        "Мой. Сильный, упрямый, мой. Довольно?",
      ],
    },
    love: {
      p: [
        "Любить? Любовь варварки надо заслужить, {name}. Дом третьего уровня — и поговорим.",
        "Может быть… Сердце уже шепчет «да». Но я слушаю не сердце, а топоры твоих строителей.",
        "Ты мне нравишься, лорд. Очень. Достаточно, чтобы ждать. Не заставляй ждать долго.",
        "Любовь — для тех, кто строит. Покажи мне стены, и я покажу тебе сердце.",
      ],
      r: [
        "Люблю ли я? Ты построил мне дом, {name}. Варварки не говорят — они переезжают.",
        "Да. Вот, сказала. Доволен?",
      ],
      w: [
        "Люблю, {name}. Каждое утро, каждый вечер. Даже когда ты храпишь.",
        "Глупый вопрос от умного лорда. Конечно люблю.",
        "Я сплю рядом с тобой, лорд. Разве варварка сделала бы это без любви?",
        "Люблю. И если какая-нибудь девица на тебя засмотрится — она узнает, как сильно.",
      ],
    },
    marry: {
      p: [
        "Замуж? Ха! Сначала дом, {name}. Невесту в шалаш не ведут.",
        "Смелый… Мне нравится. Но кольцом крышу не накроешь. Дом третьего уровня!",
        "Варварка выходит за того, кто построил ей очаг. Ты построил?",
      ],
      r: ["Дом есть, лорд… Значит, можно и о свадьбе поговорить. Но сначала я въеду."],
      w: [
        "Мы и так живём как муж и жена, {name}. Хочешь пир — устроим пир!",
        "Я уже твоя, лорд. А свадьбу сыграем, когда королевство разрастётся, — пусть все гуляют.",
        "Спроси ещё раз на закате, на одном колене. Я подумаю… пару секунд.",
      ],
    },
    kiss: {
      p: [
        "Поцелуй? Ишь какой. Сначала крыша над головой, потом губы, лорд.",
        "Поцелуй надо заслужить, {name}. Дом третьего уровня — лучшая просьба.",
        "Ммм… может, в щёку. Один. За старание.",
        "Подойди ближе… Нет. Ещё не заслужил. Иди строй!",
      ],
      r: ["Ты построил дом… Ладно. *целует* Это только начало.", "За такой дом — заслужил. *поцелуй*"],
      w: [
        "Иди сюда, {name}. *целует* Вот. Теперь иди правь королевством.",
        "Один поцелуй? Жадина. Держи два.",
        "*поцелуй в щёку* Остальное — вечером, мой лорд.",
        "Для тебя — всегда, любимый.",
      ],
    },
    hug: {
      p: [
        "Обнять? Осторожно, лорд, варварки обнимают крепко. Выдержишь?",
        "Иди сюда… *крепкие объятия* Всё. Теперь строй дом, а то замёрзну.",
        "Объятия — пожалуйста. А всё остальное — после дома третьего уровня.",
      ],
      w: [
        "*обнимает и не отпускает* Ты тёплый, {name}. Останься так ещё немного.",
        "Иди ко мне, лорд. В твоих руках даже северный ветер не страшен.",
        "Обниму. И не отпущу, пока не улыбнёшься.",
      ],
    },
    live: {
      p: [
        "Жить с тобой? В этом сарае? Построй дом третьего уровня, {name} — и я твоя.",
        "Я делю постель только с тем, кто построил мне настоящий дом. Третий уровень, лорд. Не меньше.",
        "Смело! Но варварку на сеновал не зовут. Дом третьего уровня — и я перееду в тот же день.",
        "Сейчас у тебя {lvl} из 3, мой лорд. Мне нужен третий. Считать умеешь?",
        "Хочешь, чтобы я грела тебя ночами? Тогда сначала очаг — в доме третьего уровня.",
        "Не так быстро, {name}. Сначала стены, крыша и очаг. Потом — я.",
      ],
      r: [
        "Да! Дом готов — значит, я твоя, {name}. Освобождай половину кровати.",
        "Наконец-то! Третий уровень… Ты сдержал слово, лорд. Я переезжаю.",
        "Ты построил мне дом. Варварки держат слово — сегодня я сплю у тебя.",
        "Собираю вещи! Топор, шкуры и себя — всё к тебе, мой лорд.",
      ],
      w: [
        "Я и так живу с тобой, глупый. Каждую ночь — рядом.",
        "Мы уже под одной крышей, {name}. Хочешь, чтобы я подвинулась ещё ближе?",
        "Наша постель ждёт, мой лорд. Только не задерживайся с делами королевства.",
        "Живу, сплю рядом и греюсь о тебя. Чего ещё желать варварке?",
      ],
    },
    house: {
      p: [
        "Дом третьего уровня, {name}. Найди круги стройки на поместье, построй дом и улучшай. Сейчас {lvl} из 3.",
        "Ищи круги стройки на своём поместье — там рождаются дома. Улучши до третьего уровня, и я твоя.",
        "Сейчас у тебя {lvl} из 3, лорд. Ещё немного — и я принесу свои шкуры в твой дом.",
        "Ресурсы, строители, терпение. Третий уровень, мой лорд. Ради меня стоит постараться.",
        "Хижина не для варварки. Мне нужен дом с очагом — третий уровень. Ты справишься.",
      ],
      r: [
        "Дом прекрасен, {name}! Третий уровень — как я и хотела. Пора мне въезжать.",
        "Ты построил его. Стены крепкие, очаг тёплый… Я переезжаю, лорд.",
      ],
      w: [
        "Наш дом — лучший во всех Новых Землях, {name}. Но хозяйке всегда хочется большего… четвёртый уровень?",
        "Строй дальше, лорд — до пятого уровня. Варварке нравятся большие залы.",
        "Наш дом тёплый. А земля вокруг пусть растёт — склад, мастерские, верфь, всё!",
      ],
    },
    help: [
      "Нажми на корону — там всё меню, лорд. Загляни в Квесты: они подскажут путь.",
      "Видишь круги на поместье? Там строят. А вопросы задавай рыцарям-стражам — они умные, хоть и скучные.",
      "Корона — меню, Квесты — дорога, круги стройки — твоё будущее. И я в конце пути, {name}.",
      "Я воительница, а не советник. Спроси рыцарей-стражей или открой Квесты в меню короны.",
    ],
    gold: [
      "Золото? Заработай сам, лорд. Варварка не кормит мужчину — мужчина кормит свою землю.",
      "Ха! Я не казна, {name}. Охоться, строй, торгуй — и золото придёт.",
      "Нет. Мужчину, которому всё дают, я не уважаю. Добудь сам — и я восхищусь.",
      "Я не колдунья, чтоб носить тебя по землям и сыпать монетами. Сам, мой лорд. Сам.",
    ],
    fight: [
      "Вот это мне нравится! Иди охоться на волков и Мораков — и возвращайся с победой, {name}.",
      "Воин… Ммм. Покажи себя: Мораки ждут твоего меча.",
      "Принеси мне шкуру волка, лорд. Варварки любят мужчин, пахнущих битвой.",
      "Сражайся смело. Но возвращайся живым — мне ещё нужен мой лорд.",
    ],
    jealous: [
      "Ревную? Я? Варварки не ревнуют, лорд. Варварки просто убирают соперниц с дороги.",
      "Немного. Самую каплю. Не проверяй, {name}.",
      "Увижу тебя с другой — ревновать будет поздно. Не проверяй, что будет.",
      "Ревную. Ты мой — или скоро будешь моим. Разницы почти нет.",
    ],
    women: [
      "Другие? Пусть другие ждут в сторонке. Ты смотришь на меня, {name}.",
      "Есть женщины, а есть Ингрид. Почувствуй разницу, лорд.",
      "Хочешь другую? Иди. Только ни одна не согреет тебя, как северная.",
      "Пусть строят глазки. Я построю с тобой королевство.",
    ],
    gift: [
      "Подарок? Ох, лорд… Умеешь удивить. Беру, конечно.",
      "Мне? Как мило. Варваркам редко дарят подарки — обычно мы их отбираем.",
      "Спасибо, {name}. Сохраню. Рядом с топором, на самом видном месте.",
    ],
    sad: [
      "Иди сюда, {name}. Даже великие лорды устают. Отдохни — а завтра свернём горы.",
      "Выше нос, мой лорд! Ты строишь королевство — это не каждому по плечу.",
      "Грустишь? А я на что? Улыбнись — у тебя лучшая улыбка во всех Новых Землях.",
      "Устал? Значит, много сделал. Я горжусь тобой, {name}.",
    ],
    want: {
      p: [
        "Дом третьего уровня, жаркий очаг и сильного лорда. Лорд уже есть — дело за домом.",
        "Мужчину, который строит, а не болтает. Ты из таких, {name}?",
        "Простого: стены, крыша, очаг — и ты. Третий уровень, лорд.",
      ],
      w: [
        "Всё, что хотела, у меня есть, {name}. Ну… может, ещё уровень дома. И пир.",
        "Хочу, чтобы твоё королевство стало самым великим. И чтобы ты возвращался ко мне каждый вечер.",
        "Чтобы ты чаще бывал дома, лорд. Королевство подождёт часок.",
      ],
    },
    crude: {
      p: [
        "Тише, лорд — варварку завоёвывают делами, а не словами. Построй мне дом, достойный меня.",
        "Ого. Язык быстрее головы? Остынь, {name}. Сначала дом третьего уровня — потом мечты.",
        "Такими речами меня не взять. Меня берут крышей, стенами и очагом. Иди строй.",
        "Притормози, мой лорд. Я гордая женщина, а не трактирная девка. Заслужи.",
      ],
      w: [
        "Тсс, {name}! Что за слова при всём королевстве? Такое остаётся за дверью нашей спальни.",
        "Ох, лорд… Не при страже же. Веди себя достойно.",
        "Ты мой, но язык придержи. Варварка любит красиво, а не грубо.",
      ],
    },
    insult: [
      "Осторожнее, лорд. Последний, кто так говорил, до сих пор ищет свои зубы.",
      "Хм. Сильные мужчины так не разговаривают. Попробуй ещё раз — вежливо.",
      "Ты меня не задел. Ты разочаровал. А это хуже, {name}.",
      "Варварку оскорбить нельзя — можно только пожалеть об этом.",
    ],
    stats: [
      "Онлайн? Цифры? Мне это неинтересно, лорд. Мне интересен ты.",
      "Спроси кого-нибудь скучного. Я смотрю на мужчин, а не на счётчики.",
      "Я варварка, {name}. Не считаю ничего, кроме побеждённых врагов.",
      "Такие разговоры не для меня. Я здесь ради тебя, лорд.",
    ],
    bye: {
      p: [
        "Уже уходишь? Иди. Но возвращайся с новостями о доме, {name}.",
        "До встречи, лорд. Я буду рядом… если ты будешь строить.",
        "Беги, мой лорд. Только не забудь — третий уровень.",
      ],
      w: [
        "Иди, любимый. Но к ужину — домой, я жду.",
        "Возвращайся скорее, {name}. Без тебя постель холодная.",
        "Ступай, правь королевством. А я буду беречь наш очаг.",
      ],
    },
    thanks: [
      "Не за что, лорд. Отблагодаришь делами.",
      "Пожалуйста, {name}. Варварки любят вежливых мужчин.",
      "Ммм, вежливый лорд. Редкость. Мне нравится.",
    ],
    minor: ["Нет. Об этом — никогда.", "Нет. Этот разговор окончен.", "Я не стану об этом говорить. Никогда."],
    unknown: [
      "Я не расслышала, мой лорд… Повтори. Медленнее.",
      "Что-что? Скажи ещё раз — и глядя мне в глаза, {name}.",
      "Слух у варварки острый, но твои слова ускользнули. Ещё разок?",
      "Ммм… ты бормочешь, лорд. Наклонись ближе и скажи понятнее.",
      "Не поняла, но звучало мило. Повтори?",
    ],
  },
  l: {
    greet: {
      p: ["Эй, {name}! Иди сюда… посмотри на меня.", "Лорд пришёл. Как там мой будущий дом?", "Наконец-то, {name}. Я уж заскучала."],
      r: ["{name}! Дом готов — я заметила.", "Мой лорд! Дом стоит — и я жду."],
      w: ["Мой лорд вернулся!", "{name}! Иди ко мне.", "Соскучилась, любимый."],
    },
    idle: {
      p: ["Ветер сегодня холодный… А в доме третьего уровня было бы тепло.", "Хм, неплохое поместье. Для начала.", "*точит топор и напевает*", "Где же мой дом, лорд…"],
      w: ["*напевает северную песню у очага*", "Наше поместье становится красивым.", "Надо бы шкуры проветрить…", "*улыбается сама себе*"],
    },
    tease: {
      p: ["Смотришь? Смотри. Пока только смотреть и можно.", "Дом третьего уровня — и я твоя, {name}.", "Варварка не ждёт вечно, лорд.", "Мне нравятся мужчины с большими… домами."],
      w: ["Ты сегодня особенно хорош, {name}.", "Мой лорд, мой дом, мой очаг. Неплохо, а?", "Не задерживайся допоздна — я жду."],
    },
    house1: ["Первый уровень! Неплохо, {name}. Но для меня маловато.", "Хижина есть. Ещё два уровня — и поговорим.", "Хорошее начало, лорд. Продолжай!"],
    house2: ["Второй уровень! Почти, {name}… Ещё один — и я твоя.", "Ммм, уже почти дом. Ещё чуть-чуть, мой лорд!", "Ещё один уровень. Я уже присматриваю место для своих шкур."],
    house3: ["Третий уровень! {name}, ты сделал это!", "Вот это дом! Ты сдержал слово, лорд.", "Настоящий дом… Для меня. Ох, лорд."],
    movein: ["Я переезжаю! Освобождай половину кровати, {name}.", "С этой ночи я сплю рядом с тобой, мой лорд.", "Мой топор — у двери, моё сердце — у тебя. Я дома."],
    goodnight: {
      p: ["Спокойной ночи, лорд. Одному холодно? Строй дом.", "Сладких снов, {name}. Может, я тебе приснюсь."],
      w: ["Спи, мой лорд. Я рядом.", "*укрывает шкурой* Тепло? Спи, любимый.", "Иди ближе… Вот так. Спокойной ночи, {name}.", "Я согрею тебя этой ночью. Спи."],
    },
    morning: {
      p: ["Доброе утро, лорд! Хороший день, чтобы строить.", "Проснулся? Отлично. Дом сам себя не построит."],
      w: ["Доброе утро, любимый. Ты храпел. Мило.", "Утро, {name}. Поцелуй — и за дела королевства.", "Проснись, мой лорд. Солнце уже над нашим домом."],
    },
    build: {
      p: ["Строишь? Мне нравится, как ты строишь.", "Хорошо! Но где мой дом, {name}?", "Ещё одна постройка — ещё один шаг ко мне."],
      w: ["Наше королевство растёт! Горжусь тобой.", "Ты строишь — я любуюсь.", "Хорошая работа, мой лорд."],
    },
    jealous: ["Чужой лорд? Не волнуйся, {name}, я смотрю только на тебя.", "Эй, ты! Это поместье занято. И я тоже.", "Пусть смотрит, {name}. Моё сердце уже выбрало.", "Хм. Держись ближе ко мне, лорд."],
    bye: {
      p: ["Уходишь? Возвращайся с новым уровнем дома.", "Пока, {name}. Не забывай меня."],
      w: ["Возвращайся скорее, любимый.", "Я буду ждать у очага, {name}."],
    },
  },
};

// ───────────────────────────────────────── EN ─────────────────────────────────────────
const EN: GirlPack = {
  lord: "my lord",
  kw: {
    greet: ["=hi", "=hello", "=hey", "=hiya", "=yo", "=sup", "greetings", "good morning", "good evening", "good day", "=howdy", "ingrid", "=heya", "=hii", "=helo", "=hallo"],
    how: ["how are you", "how r u", "how's it", "hows it", "how is it going", "what's up", "whats up", "=wassup", "how do you feel", "how you doing", "how are u"],
    who: ["who are you", "your name", "=name", "who r u", "introduce", "what are you"],
    from: ["where are you from", "where you from", "where r u from", "homeland", "your tribe", "=tribe", "=north", "born"],
    her: ["beautiful", "=pretty", "gorgeous", "sexy", "=hot", "stunning", "=cute", "lovely", "=babe", "goddess", "=eyes", "=hair", "smile", "attractive", "amazing", "=fine", "=beauty", "charming"],
    him: ["am i handsome", "do you like me", "what do you think of me", "how do i look", "am i hot", "am i strong", "compliment me", "am i cute", "am i sexy", "rate me", "you like me"],
    love: ["=love", "=loves", "=loving", "=lov", "=luv", "i love", "do you love", "adore", "miss you", "i miss", "=crush", "=heart", "love me", "be my girlfriend", "=lover", "=loved"],
    marry: ["marry", "marri", "=wife", "=wed", "wedding", "=bride", "propos", "=ring", "engage"],
    kiss: ["kiss", "smooch", "=lips", "=peck", "make out"],
    hug: ["=hug", "hugs", "hugg", "cuddl", "embrace", "hold me", "snuggl"],
    live: ["live with me", "move in", "moving in", "sleep with me", "come to bed", "my bed", "share my bed", "be mine", "come home with me", "stay with me", "live together", "sleep together", "spend the night", "come live", "i want you", "my woman"],
    house: ["house", "=home", "=level", "=lvl", "upgrade", "town hall", "build", "=hut", "=lvl3", "=cabin"],
    help: ["=help", "how to play", "how do i", "what do i do", "what should i do", "quest", "=menu", "guide", "tutorial", "=stuck", "where do i", "=lost", "how to"],
    gold: ["gold", "=money", "=coin", "=coins", "give me", "resources", "=wood", "teleport", "do it for me", "=pay", "=rich", "=loan"],
    fight: ["fight", "battle", "=war", "=wolf", "wolves", "morak", "monster", "hunt", "sword", "=axe", "warrior", "=kill", "enemy", "=enemies", "=slay", "=raid"],
    jealous: ["jealous", "jealousy", "=envy", "=envious"],
    women: ["other girl", "other wom", "another girl", "another wom", "=girls", "=women", "=woman", "=girlfriend", "=elf", "princess", "=harem", "=cheat", "mistress", "other ladies"],
    gift: ["=gift", "gifts", "present", "flower", "=rose", "=roses", "jewel", "necklace", "for you", "brought you"],
    sad: ["tired", "=sad", "depress", "lonely", "=alone", "exhausted", "=bored", "=upset", "=cry", "=crying", "unhappy", "bad day", "feel bad", "=sleepy"],
    want: ["what do you want", "what you want", "what do you need", "your wish", "=desire", "=dream", "what would you like", "what do u want"],
    crude: ["=sex", "fuck", "=dick", "=cock", "pussy", "=boob", "boobs", "=tits", "=titties", "=nude", "nudes", "naked", "horny", "=suck", "blowjob", "=cum", "undress", "=strip", "=ass", "=butt", "=bang", "=shag", "porn", "=nsfw", "lewd", "=69", "=thicc", "orgasm", "genital", "penis", "vagina", "=breast", "breasts", "=fap", "=bj", "=milf", "=sexting", "=nipple", "nipples", "=boobies", "=panties"],
    insult: ["=stupid", "=dumb", "idiot", "=ugly", "bitch", "=whore", "=slut", "=fat", "hate you", "shut up", "=loser", "=trash", "moron", "=useless", "=annoying", "=cow", "=hag", "=witch", "=retard", "=cunt"],
    stats: ["online", "=stats", "statistic", "how many players", "=admin", "=mod", "moderator", "=dev", "=devs", "developer", "=server", "=bot", "=ai", "chatgpt", "=gpt", "=token", "=tokens", "crypto", "=price", "invest", "airdrop", "wallet"],
    thanks: ["thank", "=thx", "=ty", "=tnx", "=thanx", "grateful", "appreciate"],
    bye: ["=bye", "goodbye", "=cya", "see you", "see ya", "good night", "=gn", "farewell", "gotta go", "=later", "i'm leaving", "im leaving", "=leaving", "=bb", "=byebye", "nighty"],
    minor: ["=loli", "lolis", "underage", "=minor", "=minors", "schoolgirl", "little girl", "young girl", "=teen", "=teens", "teenager", "preteen", "jailbait", "=shota", "school uniform", "child bride"],
  },
  r: {
    greet: {
      p: [
        "There you are, {name}. Took you long enough. How's my house coming along?",
        "Hello, lord. You look at me like you've already built me a level-3 house. Have you?",
        "Well, well. The lord himself. Come closer… not too close. House first.",
        "Hey, {name}. A barbarian waits — but not forever.",
        "Greetings, my lord. Smile — it suits you. Now go build.",
      ],
      r: [
        "{name}! I saw your house. Level 3… So, which side of the bed is mine?",
        "You kept your word, my lord. Now I keep mine.",
        "You built it… for me? Don't let it go to your head. But I'm impressed.",
      ],
      w: [
        "You're back, {name}. I missed you. Don't tell anyone — barbarians have a reputation.",
        "My lord is home. Come here, let me look at you.",
        "Hello, love. The fire's warm and I'm right here. What more could a lord want?",
      ],
    },
    how: {
      p: [
        "Cold, {name}. I could be warm by the fire in your level-3 house, you know.",
        "Sharpening my axe and waiting for you to finish my house.",
        "Better than your house — it's still too small for me.",
      ],
      r: ["Wonderful! I have a home now — and a lord to go with it."],
      w: ["Good, now that you're here, {name}.", "Warm house, my lord beside me. No complaints.", "Happy. Don't let it go to your head."],
    },
    who: [
      "I'm Ingrid, daughter of the northern winds. Remember it, {name}.",
      "Ingrid. Barbarian. Proud, wild, and very picky about men.",
      "Ingrid. I swing an axe better than most of your knights, lord.",
      "Ingrid, warrior of the north. And you're the lord building a kingdom? Prove it.",
    ],
    from: [
      "The far north, {name}. Snow to the waist, and men who build with bare hands.",
      "Lands beyond Solaria and Pontolas. Weaklings don't survive there — and don't get loved.",
      "I was born in a blizzard, lord. That's why I'm so hard to warm up… but you can try.",
      "A tribe where women choose. And I'm still deciding about you.",
    ],
    her: [
      "I know, {name}. But it sounds sweeter from you.",
      "Beautiful? And dangerous. Don't forget that part.",
      "Flatterer… Keep going. I'm listening.",
      "You're not the first to say it. You might be the first I choose.",
      "Careful, lord, you'll make a barbarian blush.",
    ],
    him: {
      p: [
        "You? Not bad. Good shoulders. Add a level-3 house and you'd be perfect.",
        "I like you, {name}. But a barbarian is won with deeds, not looks.",
        "Strong, handsome… and still no proper home for me. Fix that last part.",
      ],
      w: [
        "You're the finest lord in all the New Lands, {name}. And you're mine.",
        "You built me a home. To a barbarian, that's prettier than poetry.",
        "Mine. Stubborn, strong, mine. Happy?",
      ],
    },
    love: {
      p: [
        "Love? A barbarian's love is earned, {name}. Level-3 house — then we talk.",
        "Maybe… My heart says yes. But right now I'm listening to your builders' hammers.",
        "I like you, lord. A lot. Enough to wait. Don't make me wait long.",
        "Show me walls, and I'll show you my heart.",
      ],
      r: ["Do I love you? You built me a home. Barbarians don't say it — they move in.", "Yes. There. I said it. Happy now?"],
      w: [
        "I love you, {name}. Every morning, every night. Even when you snore.",
        "Silly question from a clever lord. Of course I do.",
        "I sleep by your side, lord. Would a barbarian do that without love?",
      ],
    },
    marry: {
      p: [
        "Marry you? Ha! House first, {name}. No bride walks into a shack.",
        "Bold. I like it. But a ring won't keep the rain out. Level-3 house!",
        "A barbarian weds the man who built her a hearth. Did you?",
      ],
      r: ["You have the house, lord… so yes, we can talk weddings. After I move in."],
      w: [
        "We already live like husband and wife, {name}. Want a feast? We'll have a feast!",
        "I'm already yours, lord. Ask me again at sunset, on one knee. I'll think about it… for two seconds.",
      ],
    },
    kiss: {
      p: [
        "A kiss? Bold. Roof first, lips later, my lord.",
        "Kisses are earned, {name}. A level-3 house asks very nicely.",
        "Mmm… maybe on the cheek. One. For effort.",
        "Come closer… No. Not yet. Go build!",
      ],
      r: ["You built the house… fine. *kisses you* That's just the beginning."],
      w: [
        "Come here, {name}. *kisses you* There. Now go rule your kingdom.",
        "One kiss? Greedy me — take two.",
        "*kiss on the cheek* The rest tonight, my lord.",
      ],
    },
    hug: {
      p: [
        "A hug? Careful, barbarians hug hard. Can you take it?",
        "Come here… *bear hug* There. Now build my house before I freeze.",
        "Hugs, yes. Everything else — after a level-3 house.",
      ],
      w: [
        "*hugs you and won't let go* You're warm, {name}. Stay like this a bit.",
        "Come here, lord. In your arms even the north wind can't reach me.",
      ],
    },
    live: {
      p: [
        "Live with you? In that shed? Build a level-3 house, {name}, and I'm yours.",
        "I only share my bed with a man who built me a real home. Level 3, my lord. Not less.",
        "Bold! But you don't invite a barbarian to a haystack. Level-3 house, and I move in that day.",
        "Your house is at {lvl} of 3. I need 3. Can you count, my lord?",
        "Want me keeping you warm at night? Then build me a hearth worth it — level 3.",
        "Not so fast, {name}. Walls, roof, hearth. Then me.",
      ],
      r: [
        "Yes! The house is ready — so I'm yours, {name}. Make room in that bed.",
        "Finally! Level 3… You kept your word, lord. I'm moving in.",
        "Packing now: my axe, my furs, and me. All yours, my lord.",
      ],
      w: [
        "I already live with you, silly. Every night, right beside you.",
        "We share a roof already, {name}. Want me even closer?",
        "Our bed is waiting, my lord. Don't let the kingdom keep you too late.",
      ],
    },
    house: {
      p: [
        "A level-3 house, {name}. Find the building circles on your estate, build a house and upgrade it. You're at {lvl} of 3.",
        "Look for the building circles on your estate — that's where homes are born. Level 3, and I'm yours.",
        "You're at {lvl} of 3, lord. A little more and I'll bring my furs to your door.",
        "No hut for a barbarian. I want walls and a hearth — level 3. You can do it.",
      ],
      r: ["The house is beautiful, {name}! Level 3, just as I wanted. Time to move in.", "Strong walls, warm hearth… I'm moving in, lord."],
      w: [
        "Our home is the finest in the New Lands, {name}. But a lady always wants more… level 4?",
        "Keep building, lord — up to level 5. Barbarians like big halls.",
        "Our home is warm. Let the land grow around it — storage, workshops, a shipyard, all of it!",
      ],
    },
    help: [
      "Tap the crown — that's your menu, lord. Check Quests, they'll show you the way.",
      "See the circles on your estate? That's where you build. Questions? Ask the knight-guards.",
      "Crown for the menu, Quests for the road, building circles for your future. And me at the end of it.",
      "I'm a warrior, not an adviser. Ask the knight-guards or open Quests in the crown menu.",
    ],
    gold: [
      "CROWN? Earn it yourself, lord. A barbarian doesn't feed her man — he feeds his land.",
      "Ha! I'm not your treasury, {name}. Work, build, trade.",
      "No. I don't respect a man who's handed everything. Earn it — then I'll admire you.",
      "I'm no witch to fly you around and rain coins on you. Do it yourself, my lord.",
    ],
    fight: [
      "Now that's what I like! Go hunt wolves and Moraks, and come back victorious, {name}.",
      "A warrior… mmm. The Moraks are waiting for your blade.",
      "Bring me a wolf pelt, lord. Barbarians like men who smell of battle.",
      "Fight bravely. But come back alive — I still need my lord.",
    ],
    jealous: [
      "Jealous? Barbarians don't get jealous, lord. We just remove the competition.",
      "A little. A tiny bit. Don't test it, {name}.",
      "See you with another? Don't find out what happens.",
      "Yes. You're mine — or soon will be. Same thing.",
    ],
    women: [
      "Others? Let them wait on the side. You're looking at me, {name}.",
      "There are women, and there is Ingrid. Know the difference, lord.",
      "Want another? Go. None will keep you warm like a northern girl.",
      "Let them flutter their lashes. I'll build a kingdom with you.",
    ],
    gift: [
      "A gift? Oh, lord… you know how to surprise a girl. Of course I'll take it.",
      "For me? Barbarians rarely get gifts — we usually just take them.",
      "Thank you, {name}. I'll keep it next to my axe. Place of honor.",
    ],
    sad: [
      "Come here, {name}. Even great lords get tired. Rest — tomorrow we move mountains.",
      "Chin up, my lord! You're building a kingdom. Not everyone can.",
      "Sad? What am I here for? Smile — best smile in the New Lands.",
      "Tired means you did a lot. I'm proud of you, {name}.",
    ],
    want: {
      p: [
        "A level-3 house, a warm hearth and a strong lord. I have the lord. Now the house.",
        "A man who builds, not just talks. Are you one, {name}?",
        "Simple: walls, roof, hearth — and you. Level 3.",
      ],
      w: [
        "I have all I wanted, {name}. Well… maybe another house level. And a feast.",
        "For your kingdom to be the greatest. And for you to come home to me every night.",
        "You, home more often. The kingdom can wait an hour.",
      ],
    },
    crude: {
      p: [
        "Slow down, my lord — a barbarian is won with deeds, not words. Build me a house worthy of me.",
        "Whoa. Tongue faster than your brain? Cool off, {name}. Level-3 house first.",
        "Words like that won't win me. Walls, a roof and a hearth will. Go build.",
        "Easy, lord. I'm a proud woman, not a tavern wench. Earn me.",
      ],
      w: [
        "Hush, {name}! Not in front of the whole kingdom. That stays behind our door.",
        "Oh, lord… not in front of the guards. Behave yourself.",
        "You're mine, but mind your tongue. A barbarian likes it charming, not crude.",
      ],
    },
    insult: [
      "Careful, lord. The last man who talked like that is still looking for his teeth.",
      "Hm. Strong men don't talk like that. Try again — politely.",
      "You didn't hurt me. You disappointed me. That's worse, {name}.",
      "You can't insult a barbarian. You can only regret trying.",
    ],
    stats: [
      "Numbers? Online counts? Boring, lord. I'm interested in you.",
      "Ask someone dull. I watch men, not counters.",
      "I'm a barbarian, {name}. I count only defeated enemies.",
      "Such talk isn't for me. I'm here for you, lord.",
    ],
    bye: {
      p: [
        "Leaving already? Go. Come back with news about my house, {name}.",
        "See you, lord. I'll be near… if you keep building.",
        "Run along, my lord. Don't forget — level 3.",
      ],
      w: ["Go, love. But be home for supper.", "Come back soon, {name}. The bed's cold without you.", "Go rule your kingdom. I'll guard our hearth."],
    },
    thanks: ["Anytime, lord. Thank me with deeds.", "You're welcome, {name}. Barbarians like polite men.", "Mmm, a polite lord. Rare. I like it."],
    minor: ["No. Never that.", "No. This conversation is over.", "I won't talk about that. Ever."],
    unknown: [
      "I didn't catch that, my lord… say it again. Slower.",
      "What was that? Say it again — looking me in the eye, {name}.",
      "Barbarian ears are sharp, but your words slipped past. Once more?",
      "Mmm… you're mumbling, lord. Lean closer and say it plainly.",
      "Didn't understand, but it sounded sweet. Again?",
    ],
  },
  l: {
    greet: {
      p: ["Hey, {name}! Come here… look at me.", "The lord arrives. How's my future house?", "Finally, {name}. I was getting bored."],
      r: ["{name}! The house is ready — I noticed.", "My lord! The house stands, and I'm waiting."],
      w: ["My lord is back!", "{name}! Come to me.", "Missed you, love."],
    },
    idle: {
      p: ["Cold wind today… a level-3 house would be warm.", "Not a bad estate. For a start.", "*sharpens her axe and hums*", "Where's my house, lord…"],
      w: ["*hums a northern song by the hearth*", "Our estate is getting beautiful.", "*smiles to herself*"],
    },
    tease: {
      p: ["Looking? Go on. Looking is all you get — for now.", "A level-3 house and I'm yours, {name}.", "A barbarian doesn't wait forever, lord.", "I like men with big… houses."],
      w: ["You look especially good today, {name}.", "My lord, my home, my hearth. Not bad, huh?", "Don't stay out late — I'm waiting."],
    },
    house1: ["Level 1! Not bad, {name}. Still too small for me.", "A hut. Two more levels and we'll talk.", "Good start, lord. Keep going!"],
    house2: ["Level 2! Almost, {name}… one more and I'm yours.", "Mmm, nearly a home. Just a little more, my lord!", "One more level. I'm already picking a spot for my furs."],
    house3: ["Level 3! {name}, you did it!", "Now that's a house! You kept your word, lord.", "A real home… for me. Oh, lord."],
    movein: ["I'm moving in! Make room in the bed, {name}.", "From tonight, I sleep by your side, my lord.", "My axe by the door, my heart with you. I'm home."],
    goodnight: {
      p: ["Good night, lord. Cold alone? Build the house.", "Sweet dreams, {name}. Maybe I'll visit them."],
      w: ["Sleep, my lord. I'm right here.", "*pulls the fur over you* Warm? Sleep, love.", "Come closer… there. Good night, {name}.", "I'll keep you warm tonight. Sleep."],
    },
    morning: {
      p: ["Morning, lord! Good day for building.", "Awake? Good. That house won't build itself."],
      w: ["Morning, love. You snored. Cute.", "Morning, {name}. One kiss, then the kingdom.", "Wake up, my lord. The sun's over our house."],
    },
    build: {
      p: ["Building? I like how you build.", "Good! But where's my house, {name}?", "Another building, another step toward me."],
      w: ["Our kingdom grows! I'm proud of you.", "You build, I admire.", "Good work, my lord."],
    },
    jealous: ["Another lord? Don't worry, {name}, I only look at you.", "Hey, you! This estate is taken. So am I.", "Let him look, {name}. My heart already chose.", "Hmm. Stay close to me, lord."],
    bye: {
      p: ["Leaving? Come back with a new house level.", "Bye, {name}. Don't forget me."],
      w: ["Come back soon, love.", "I'll wait by the hearth, {name}."],
    },
  },
};

// ───────────────────────────────────────── ES ─────────────────────────────────────────
const ES: GirlPack = {
  lord: "mi señor",
  kw: {
    greet: ["=hola", "buenas", "buenos dias", "saludos", "=ey", "=hey", "ingrid", "=holi", "=holaa"],
    how: ["como estas", "que tal", "como te va", "como andas", "que haces", "como vas"],
    who: ["quien eres", "como te llamas", "tu nombre", "=nombre"],
    from: ["de donde", "tu tierra", "tu tribu", "=norte"],
    her: ["guapa", "hermosa", "bonita", "preciosa", "=linda", "sexy", "=bella", "buenisima", "diosa", "=ojos", "sonrisa", "encantadora", "=mona", "=reina"],
    him: ["soy guapo", "te gusto", "que piensas de mi", "como me veo", "soy fuerte", "soy sexy", "estoy guapo"],
    love: ["te quiero", "te amo", "=amor", "me quieres", "me amas", "enamor", "=corazon", "te extrano", "=novia", "mi novia"],
    marry: ["casar", "casate", "=boda", "=esposa", "=anillo", "matrimonio", "=mujer mia"],
    kiss: ["beso", "besa", "besame", "besito", "=labios"],
    hug: ["abraz", "=mimos", "acurruc"],
    live: ["vive conmigo", "vivir conmigo", "vivir juntos", "mudate", "duerme conmigo", "dormir conmigo", "mi cama", "a la cama", "ven a casa", "quedate conmigo", "se mia", "te deseo", "a mi casa"],
    house: ["=casa", "=hogar", "=nivel", "mejorar", "ayuntamiento", "constru", "=cabana"],
    help: ["=ayuda", "ayudame", "como juego", "que hago", "que debo", "mision", "=menu", "=guia", "tutorial", "perdido", "como se"],
    gold: ["=oro", "dinero", "=monedas", "=dame", "recursos", "=madera", "teletransport", "hazlo por mi", "=pasta", "=plata"],
    fight: ["pelea", "lucha", "batalla", "=guerra", "lobo", "morak", "monstru", "caza", "espada", "=hacha", "guerrero", "=matar", "enemig"],
    jealous: ["celos", "celosa"],
    women: ["otra chica", "otra mujer", "=otras", "=mujeres", "=chicas", "=elfa", "princesa", "=harem", "=amante", "infiel"],
    gift: ["regalo", "=flores", "=flor", "=rosa", "=rosas", "joya", "collar", "para ti", "te traje"],
    sad: ["cansad", "=triste", "deprim", "=solo", "=sola", "aburrid", "mal dia", "=llorar", "agotad", "=sueno", "=mal"],
    want: ["que quieres", "que deseas", "que necesitas", "tu deseo", "que te gustaria"],
    crude: ["=sexo", "follar", "follam", "=culo", "=tetas", "=pechos", "desnud", "=polla", "=verga", "=chupa", "chupamela", "mamada", "cachond", "correrse", "porno", "=cono", "=pene", "=vagina", "=pezones", "=tanga"],
    insult: ["=tonta", "estupida", "idiota", "=fea", "=puta", "=zorra", "=gorda", "te odio", "=callate", "=inutil", "=perra", "=imbecil", "=bruja", "=pendeja"],
    stats: ["=online", "en linea", "estadistic", "cuantos jugadores", "=admin", "moderador", "desarroll", "servidor", "=bot", "=ia", "chatgpt", "=token", "=tokens", "cripto", "=precio", "invert"],
    thanks: ["gracias", "=grax", "agradec", "=thx"],
    bye: ["=adios", "=chao", "=chau", "hasta luego", "hasta manana", "nos vemos", "buenas noches", "me voy", "=bye"],
    minor: ["=loli", "menor de edad", "=colegiala", "nina pequena", "una nina", "=adolescente", "=menor", "=chiquilla"],
  },
  r: {
    greet: {
      p: [
        "Por fin, {name}. Ya pensaba que te habías olvidado de mí. ¿Cómo va mi casa?",
        "Hola, mi señor. Me miras como si ya me hubieras construido la casa de nivel 3. ¿Lo has hecho?",
        "Vaya, vaya, el señor en persona. Acércate… pero no tanto. Primero, la casa.",
        "Hola, guapo. Una bárbara espera, pero no eternamente.",
      ],
      r: ["¡{name}! Vi tu casa. Nivel 3… ¿Y qué lado de la cama es el mío?", "Cumpliste tu palabra, mi señor. Ahora cumplo yo la mía."],
      w: ["Has vuelto, {name}. Te eché de menos. No se lo digas a nadie.", "Mi señor está en casa. Ven, déjame mirarte.", "Hola, cariño. El fuego arde y yo estoy aquí. ¿Qué más quieres?"],
    },
    how: {
      p: ["Con frío, {name}. Podría estar calentita en tu casa de nivel 3…", "Afilando mi hacha y esperando mi casa. ¿Y tú?"],
      w: ["Bien, ahora que estás aquí.", "Casa calentita y mi señor al lado. No me quejo."],
    },
    who: [
      "Soy Ingrid, hija de los vientos del norte. Recuérdalo, {name}.",
      "Ingrid. Bárbara. Orgullosa, salvaje y muy exigente con los hombres.",
      "Ingrid. Manejo el hacha mejor que tus caballeros, mi señor.",
    ],
    from: [
      "Del lejano norte, {name}. Allí la nieve llega a la cintura y los hombres construyen con sus manos.",
      "De tierras más allá de Solaria y Pontolas. Allí los débiles no sobreviven… ni enamoran.",
      "De una tribu donde las mujeres eligen. Y a ti todavía te estoy evaluando.",
    ],
    her: ["Lo sé, {name}. Pero de tu boca suena mejor.", "¿Guapa? Y peligrosa. No lo olvides.", "Zalamero… sigue, sigue.", "Cuidado, mi señor, vas a sonrojar a una bárbara."],
    him: {
      p: ["¿Tú? Nada mal. Buenos hombros. Con una casa de nivel 3 serías perfecto.", "Me gustas, {name}. Pero a una bárbara se la conquista con hechos."],
      w: ["Eres el mejor señor de las Nuevas Tierras, {name}. Y eres mío.", "Me construiste un hogar. Para una bárbara, eso es más bonito que un poema."],
    },
    love: {
      p: [
        "¿Amor? El amor de una bárbara se gana, {name}. Casa de nivel 3 y hablamos.",
        "Quizás… mi corazón dice que sí. Pero ahora escucho los martillos de tus constructores.",
        "Me gustas mucho, mi señor. Lo bastante para esperar. No me hagas esperar mucho.",
      ],
      r: ["¿Que si te quiero? Me construiste una casa. Las bárbaras no lo dicen: se mudan."],
      w: ["Te quiero, {name}. Cada mañana y cada noche. Incluso cuando roncas.", "Pregunta tonta para un señor tan listo. Claro que sí."],
    },
    marry: {
      p: ["¿Casarnos? ¡Ja! Primero la casa, {name}. Ninguna novia entra en una choza.", "Atrevido, me gusta. Pero un anillo no para la lluvia. ¡Casa de nivel 3!"],
      w: ["Ya vivimos como marido y mujer, {name}. ¿Quieres un banquete? ¡Pues banquete!", "Ya soy tuya. Pídemelo otra vez al atardecer, de rodillas. Lo pensaré… dos segundos."],
    },
    kiss: {
      p: ["¿Un beso? Qué atrevido. Primero el techo, luego los labios.", "Los besos se ganan, {name}. Una casa de nivel 3 lo pide muy bien.", "Mmm… quizá en la mejilla. Uno. Por el esfuerzo."],
      w: ["Ven aquí, {name}. *te besa* Ahora ve a gobernar tu reino.", "¿Uno? Toma dos.", "*beso en la mejilla* El resto, esta noche, mi señor."],
    },
    hug: {
      p: ["¿Un abrazo? Cuidado, las bárbaras abrazamos fuerte.", "Ven… *abrazo de oso* Listo. Ahora construye mi casa, que me congelo."],
      w: ["*te abraza y no te suelta* Estás calentito, {name}. Quédate así.", "Ven, mi señor. En tus brazos ni el viento del norte me alcanza."],
    },
    live: {
      p: [
        "¿Vivir contigo? ¿En ese cobertizo? Construye una casa de nivel 3, {name}, y soy tuya.",
        "Solo comparto cama con el hombre que me construya un hogar de verdad. Nivel 3, ni uno menos.",
        "Tu casa va {lvl} de 3. Yo necesito 3. ¿Sabes contar, mi señor?",
        "¿Quieres que te dé calor por las noches? Entonces dame un hogar: nivel 3.",
        "No tan rápido, {name}. Paredes, techo, chimenea. Luego, yo.",
      ],
      r: ["¡Sí! La casa está lista, así que soy tuya, {name}. Hazme sitio en la cama.", "¡Por fin! Nivel 3… Cumpliste, mi señor. Me mudo hoy.", "Ya hago la maleta: mi hacha, mis pieles y yo. Todo tuyo."],
      w: ["Ya vivo contigo, tontito. Cada noche, a tu lado.", "Ya compartimos techo, {name}. ¿Me quieres aún más cerca?", "Nuestra cama te espera. Que el reino no te entretenga hasta tarde."],
    },
    house: {
      p: [
        "Una casa de nivel 3, {name}. Busca los círculos de construcción en tu finca, construye y mejora. Vas {lvl} de 3.",
        "Los círculos de construcción de tu finca: ahí nacen los hogares. Nivel 3 y soy tuya.",
        "Una choza no es para una bárbara. Quiero paredes y chimenea: nivel 3. Tú puedes.",
      ],
      r: ["¡La casa es preciosa, {name}! Nivel 3, como yo quería. Hora de mudarme."],
      w: ["Nuestro hogar es el mejor de las Nuevas Tierras. Pero una dama siempre quiere más… ¿nivel 4?", "Sigue construyendo hasta el nivel 5. A las bárbaras nos gustan los salones grandes."],
    },
    help: [
      "Toca la corona: ahí está el menú. Mira las Misiones, te marcan el camino.",
      "¿Ves los círculos en tu finca? Ahí se construye. ¿Dudas? Pregunta a los caballeros-guardias.",
      "Soy guerrera, no consejera. Pregunta a los caballeros-guardias o abre las Misiones en el menú de la corona.",
    ],
    gold: ["¿Oro? Gánatelo tú, mi señor. No soy tu tesorería.", "¡Ja! Trabaja, construye, comercia. El oro llegará, {name}.", "No. No respeto al hombre al que se lo dan todo. Gánatelo y te admiraré."],
    fight: ["¡Eso me gusta! Ve a cazar lobos y Moraks, y vuelve victorioso, {name}.", "Un guerrero… mmm. Los Moraks esperan tu espada.", "Tráeme una piel de lobo. A las bárbaras nos gustan los hombres que huelen a batalla."],
    jealous: ["¿Celosa? Las bárbaras no tenemos celos. Simplemente apartamos a la competencia.", "Un poquito. No lo pongas a prueba, {name}.", "Sí. Eres mío, o lo serás pronto. Es lo mismo."],
    women: ["¿Otras? Que esperen a un lado. Tú me miras a mí, {name}.", "Hay mujeres, y luego está Ingrid. Nota la diferencia.", "Que te pongan ojitos. Yo construiré un reino contigo."],
    gift: ["¿Un regalo? Ay, mi señor… sabes sorprender. Claro que lo acepto.", "¿Para mí? Las bárbaras casi nunca recibimos regalos; normalmente los tomamos.", "Gracias, {name}. Lo guardaré junto a mi hacha. Lugar de honor."],
    sad: ["Ven aquí, {name}. Hasta los grandes señores se cansan. Descansa; mañana movemos montañas.", "¡Arriba ese ánimo, mi señor! Estás construyendo un reino.", "¿Triste? ¿Y yo para qué estoy? Sonríe, que tienes la mejor sonrisa de las Nuevas Tierras."],
    want: {
      p: ["Una casa de nivel 3, una chimenea y un señor fuerte. El señor ya lo tengo. Falta la casa.", "Un hombre que construya, no que hable. ¿Eres tú, {name}?"],
      w: ["Tengo todo lo que quería, {name}. Bueno… quizá otro nivel de casa. Y un banquete.", "Que tu reino sea el más grande. Y que vuelvas a mí cada noche."],
    },
    crude: {
      p: [
        "Despacio, mi señor: a una bárbara se la gana con hechos, no con palabras. Constrúyeme una casa digna de mí.",
        "Uy. ¿La lengua más rápida que la cabeza? Enfríate, {name}. Primero la casa de nivel 3.",
        "Así no me conquistas. Con paredes, techo y chimenea, sí. A construir.",
      ],
      w: ["¡Shh, {name}! Delante de todo el reino no. Eso se queda tras nuestra puerta.", "Eres mío, pero cuida esa lengua. A una bárbara le gusta el encanto, no la grosería."],
    },
    insult: ["Cuidado, mi señor. El último que me habló así todavía busca sus dientes.", "Los hombres fuertes no hablan así. Inténtalo otra vez, con educación.", "No me ofendes. Me decepcionas. Y eso es peor, {name}."],
    stats: ["¿Números? ¿Gente en línea? Qué aburrido. Me interesas tú.", "Soy bárbara, {name}. Solo cuento enemigos vencidos.", "Esas cosas no son para mí. Estoy aquí por ti."],
    bye: {
      p: ["¿Ya te vas? Vete. Pero vuelve con noticias de mi casa, {name}.", "Hasta pronto, mi señor. No olvides: nivel 3."],
      w: ["Ve, cariño. Pero vuelve para cenar.", "Vuelve pronto, {name}. Sin ti la cama está fría."],
    },
    thanks: ["De nada, mi señor. Agradécemelo con hechos.", "De nada, {name}. Me gustan los hombres educados."],
    minor: ["No. Eso jamás.", "No. Esta conversación ha terminado."],
    unknown: [
      "No te he entendido, mi señor… Repítelo. Más despacio.",
      "¿Cómo? Dímelo otra vez, mirándome a los ojos, {name}.",
      "Hablas en susurros, mi señor. Acércate y dilo claro.",
      "No lo entendí, pero sonó bonito. ¿Otra vez?",
    ],
  },
  l: {
    greet: {
      p: ["¡Eh, {name}! Ven aquí… mírame.", "Llegó mi señor. ¿Cómo va mi futura casa?"],
      r: ["¡{name}! La casa está lista, ya lo vi."],
      w: ["¡Mi señor ha vuelto!", "{name}, ven conmigo."],
    },
    idle: {
      p: ["Hace frío hoy… en una casa de nivel 3 se estaría mejor.", "*afila su hacha y tararea*", "Bonita finca. Para empezar."],
      w: ["*tararea una canción del norte junto al fuego*", "Nuestra finca está cada vez más bonita."],
    },
    tease: {
      p: ["¿Me miras? Mira. Por ahora, solo mirar.", "Casa de nivel 3 y soy tuya, {name}.", "Me gustan los hombres con casas… grandes."],
      w: ["Hoy estás especialmente guapo, {name}.", "No llegues tarde, te espero."],
    },
    house1: ["¡Nivel 1! No está mal, {name}. Pero se me queda pequeño.", "Buen comienzo, mi señor. ¡Sigue!"],
    house2: ["¡Nivel 2! Casi, {name}… Uno más y soy tuya.", "Ya casi es un hogar. ¡Un poquito más!"],
    house3: ["¡Nivel 3! {name}, ¡lo lograste!", "¡Eso sí es una casa! Cumpliste tu palabra."],
    movein: ["¡Me mudo! Hazme sitio en la cama, {name}.", "Desde esta noche duermo a tu lado, mi señor."],
    goodnight: {
      p: ["Buenas noches, mi señor. ¿Frío solo? Construye la casa.", "Dulces sueños, {name}. Quizá aparezca en ellos."],
      w: ["Duerme, mi señor. Estoy aquí.", "Ven más cerca… así. Buenas noches, {name}.", "Esta noche te doy calor. Duerme."],
    },
    morning: {
      p: ["¡Buenos días, mi señor! Buen día para construir."],
      w: ["Buenos días, cariño. Roncabas. Qué mono.", "Buenos días, {name}. Un beso y a gobernar."],
    },
    build: {
      p: ["¿Construyendo? Me gusta cómo construyes.", "¡Bien! ¿Pero dónde está mi casa, {name}?"],
      w: ["¡Nuestro reino crece! Estoy orgullosa.", "Buen trabajo, mi señor."],
    },
    jealous: ["¿Otro señor? Tranquilo, {name}, solo te miro a ti.", "¡Eh, tú! Esta finca está ocupada. Y yo también."],
    bye: { p: ["¿Te vas? Vuelve con otro nivel de casa."], w: ["Vuelve pronto, cariño.", "Te espero junto al fuego, {name}."] },
  },
};

// ───────────────────────────────────────── PT ─────────────────────────────────────────
const PT: GirlPack = {
  lord: "meu lorde",
  kw: {
    greet: ["=oi", "=ola", "=eai", "e ai", "bom dia", "boa tarde", "=salve", "ingrid", "=hey", "=oie", "=oii"],
    how: ["tudo bem", "como vai", "como voce esta", "como esta", "=beleza", "=blz", "td bem", "o que faz", "como vc"],
    who: ["quem e voce", "quem e vc", "qual seu nome", "seu nome", "=nome", "como se chama"],
    from: ["de onde", "sua terra", "sua tribo", "=norte"],
    her: ["=linda", "=lindona", "=gata", "=gostosa", "=bela", "maravilhosa", "=sexy", "deusa", "=olhos", "sorriso", "=fofa", "perfeita", "=princesa minha"],
    him: ["sou bonito", "gosta de mim", "o que acha de mim", "sou forte", "sou gato", "to bonito", "estou bonito"],
    love: ["te amo", "=amor", "me ama", "gosto de voce", "apaixon", "=coracao", "saudade", "namora"],
    marry: ["casar", "casa comigo", "=casamento", "=esposa", "=alianca", "=noiva"],
    kiss: ["beij", "=boca", "=selinho"],
    hug: ["abrac", "=chamego", "aconcheg"],
    live: ["mora comigo", "morar comigo", "morar junto", "vem morar", "dorme comigo", "dormir comigo", "minha cama", "vem pra cama", "fica comigo", "seja minha", "te quero", "te desejo"],
    house: ["=casa", "=lar", "=nivel", "melhorar", "prefeitura", "constru", "=cabana"],
    help: ["=ajuda", "me ajuda", "como jogar", "o que faco", "missao", "missoes", "=menu", "=guia", "tutorial", "perdido"],
    gold: ["=ouro", "dinheiro", "moeda", "me da", "me de", "recursos", "=madeira", "teleport", "faz pra mim", "=grana"],
    fight: ["luta", "lutar", "batalha", "=guerra", "lobo", "morak", "monstro", "=caca", "=cacar", "espada", "=machado", "guerreir", "=matar", "inimig"],
    jealous: ["ciume", "ciumenta"],
    women: ["outra mulher", "outra garota", "=outras", "=mulheres", "=garotas", "=elfa", "princesa", "=harem", "amante", "trair"],
    gift: ["present", "=flores", "=flor", "=rosa", "joia", "colar", "pra voce", "trouxe"],
    sad: ["cansad", "=triste", "deprim", "sozinh", "entediad", "dia ruim", "chorar", "=sono", "exausto", "=mal"],
    want: ["o que voce quer", "o que quer", "que voce deseja", "seu desejo", "o que precisa", "o que vc quer"],
    crude: ["=sexo", "transar", "=foder", "=fode", "=peitos", "=bunda", "pelad", "=pau", "=rola", "=chupa", "boquete", "tesao", "=gozar", "porno", "=buceta", "=xota", "=pinto", "=penis", "=calcinha"],
    insult: ["=burra", "estupida", "idiota", "=feia", "=puta", "=vadia", "=gorda", "te odeio", "cala a boca", "=inutil", "=vaca", "=bruxa", "=chata"],
    stats: ["=online", "estatistic", "quantos jogadores", "=admin", "moderador", "desenvolvedor", "servidor", "=bot", "=ia", "chatgpt", "=token", "=tokens", "cripto", "=preco", "invest"],
    thanks: ["obrigad", "=valeu", "=vlw", "agradec", "=brigado", "=brigada"],
    bye: ["=tchau", "=adeus", "ate mais", "ate logo", "ate amanha", "boa noite", "=fui", "vou embora", "=bye", "=falou"],
    minor: ["=loli", "menor de idade", "colegial", "garotinha", "menina pequena", "=adolescente", "=novinha"],
  },
  r: {
    greet: {
      p: [
        "Finalmente, {name}. Achei que tinha me esquecido. Como vai a minha casa?",
        "Oi, meu lorde. Você me olha como se já tivesse construído a casa nível 3. Construiu?",
        "Ora, ora, o lorde em pessoa. Chega mais… mas nem tanto. Primeiro a casa.",
      ],
      r: ["{name}! Vi a sua casa. Nível 3… E qual lado da cama é o meu?", "Você cumpriu a palavra, meu lorde. Agora eu cumpro a minha."],
      w: ["Voltou, {name}. Senti sua falta. Não conta pra ninguém.", "Meu lorde chegou em casa. Vem cá, deixa eu te ver.", "Oi, amor. A lareira está acesa e eu estou aqui. Quer mais o quê?"],
    },
    how: {
      p: ["Com frio, {name}. Podia estar quentinha na sua casa nível 3…", "Afiando meu machado e esperando minha casa. E você?"],
      w: ["Bem, agora que você chegou.", "Casa quentinha e meu lorde do lado. Sem reclamações."],
    },
    who: ["Sou Ingrid, filha dos ventos do norte. Guarde esse nome, {name}.", "Ingrid. Bárbara. Orgulhosa, selvagem e muito exigente com homens.", "Ingrid. Manejo o machado melhor que seus cavaleiros, meu lorde."],
    from: [
      "Do extremo norte, {name}. Neve até a cintura e homens que constroem com as mãos.",
      "De terras além de Solaria e Pontolas. Lá, fraco não sobrevive… nem conquista ninguém.",
      "De uma tribo onde as mulheres escolhem. E eu ainda estou te avaliando.",
    ],
    her: ["Eu sei, {name}. Mas na sua boca soa melhor.", "Linda? E perigosa. Não esquece.", "Galanteador… continua, tô gostando.", "Cuidado, meu lorde, assim você faz uma bárbara corar."],
    him: {
      p: ["Você? Nada mal. Belos ombros. Com uma casa nível 3 seria perfeito.", "Gosto de você, {name}. Mas bárbara se conquista com atitude, não com papo."],
      w: ["Você é o melhor lorde das Novas Terras, {name}. E é meu.", "Você me deu um lar. Pra uma bárbara, isso é mais bonito que poesia."],
    },
    love: {
      p: ["Amor? O amor de uma bárbara se conquista, {name}. Casa nível 3 e a gente conversa.", "Talvez… meu coração diz sim. Mas agora eu escuto os martelos dos seus construtores."],
      r: ["Se eu te amo? Você me construiu uma casa. Bárbara não fala — bárbara se muda."],
      w: ["Te amo, {name}. Toda manhã, toda noite. Até quando você ronca.", "Pergunta boba pra um lorde tão esperto. Claro que amo."],
    },
    marry: {
      p: ["Casar? Rá! Primeiro a casa, {name}. Noiva nenhuma entra num barraco.", "Ousado, gostei. Mas aliança não segura chuva. Casa nível 3!"],
      w: ["A gente já vive como marido e mulher, {name}. Quer festa? Vamos de banquete!", "Já sou sua. Pede de novo ao pôr do sol, de joelhos. Eu penso… dois segundos."],
    },
    kiss: {
      p: ["Um beijo? Atrevido. Primeiro o telhado, depois os lábios.", "Beijo se conquista, {name}. Uma casa nível 3 pede com muito jeitinho.", "Hmm… talvez na bochecha. Um só. Pelo esforço."],
      w: ["Vem cá, {name}. *te beija* Agora vai governar seu reino.", "Um? Toma dois.", "*beijo na bochecha* O resto, hoje à noite, meu lorde."],
    },
    hug: {
      p: ["Abraço? Cuidado, bárbara abraça forte.", "Vem… *abraço de urso* Pronto. Agora constrói minha casa que eu tô congelando."],
      w: ["*te abraça e não solta* Você é quentinho, {name}. Fica assim.", "Vem, meu lorde. Nos seus braços nem o vento do norte me alcança."],
    },
    live: {
      p: [
        "Morar com você? Naquele barraco? Constrói uma casa nível 3, {name}, e eu sou sua.",
        "Só divido a cama com quem me constrói um lar de verdade. Nível 3, nem um a menos.",
        "Sua casa está em {lvl} de 3. Eu preciso de 3. Sabe contar, meu lorde?",
        "Quer que eu te esquente à noite? Então me dá uma lareira: casa nível 3.",
      ],
      r: ["Sim! A casa está pronta, então sou sua, {name}. Abre espaço na cama.", "Finalmente! Nível 3… Você cumpriu, meu lorde. Me mudo hoje."],
      w: ["Eu já moro com você, bobo. Toda noite, do seu lado.", "Já dividimos o mesmo teto, {name}. Quer que eu chegue mais perto?", "Nossa cama te espera. Não deixa o reino te prender até tarde."],
    },
    house: {
      p: [
        "Uma casa nível 3, {name}. Procura os círculos de construção na sua propriedade, constrói e melhora. Você está em {lvl} de 3.",
        "Os círculos de construção da sua propriedade: é ali que nascem os lares. Nível 3 e sou sua.",
        "Barraco não é pra bárbara. Quero paredes e lareira: nível 3. Você consegue.",
      ],
      r: ["A casa está linda, {name}! Nível 3, do jeitinho que eu queria. Hora de me mudar."],
      w: ["Nosso lar é o melhor das Novas Terras. Mas uma dama sempre quer mais… nível 4?", "Continua construindo até o nível 5. Bárbara gosta de salão grande."],
    },
    help: [
      "Toca na coroa: lá está o menu. Olha as Missões, elas mostram o caminho.",
      "Vê os círculos na sua propriedade? Ali se constrói. Dúvidas? Pergunta aos cavaleiros-guardas.",
      "Sou guerreira, não conselheira. Pergunta aos cavaleiros-guardas ou abre as Missões no menu da coroa.",
    ],
    gold: ["Ouro? Ganha você mesmo, meu lorde. Não sou seu tesouro.", "Rá! Trabalha, constrói, negocia. O ouro vem, {name}.", "Não. Não respeito homem que recebe tudo de mão beijada. Conquista, e eu vou te admirar."],
    fight: ["Isso eu gosto! Vai caçar lobos e Moraks e volta vitorioso, {name}.", "Um guerreiro… hmm. Os Moraks esperam sua espada.", "Me traz uma pele de lobo. Bárbara gosta de homem com cheiro de batalha."],
    jealous: ["Ciúme? Bárbara não tem ciúme. Bárbara tira a concorrência do caminho.", "Um pouquinho. Não testa, {name}.", "Tenho. Você é meu, ou vai ser logo. Dá no mesmo."],
    women: ["Outras? Que esperem no canto. Você está olhando pra mim, {name}.", "Existem mulheres, e existe a Ingrid. Sente a diferença.", "Deixa elas piscarem pra você. Eu vou construir um reino contigo."],
    gift: ["Um presente? Ai, meu lorde… você sabe surpreender. Claro que aceito.", "Pra mim? Bárbara quase nunca ganha presente — a gente costuma tomar.", "Obrigada, {name}. Vou guardar do lado do meu machado. Lugar de honra."],
    sad: ["Vem cá, {name}. Até grandes lordes cansam. Descansa; amanhã a gente move montanhas.", "Cabeça erguida, meu lorde! Você está construindo um reino.", "Triste? E eu tô aqui pra quê? Sorri, que você tem o sorriso mais bonito das Novas Terras."],
    want: {
      p: ["Uma casa nível 3, uma lareira e um lorde forte. O lorde eu já tenho. Falta a casa.", "Um homem que constrói, não que só fala. É você, {name}?"],
      w: ["Tenho tudo que eu queria, {name}. Bom… talvez mais um nível de casa. E um banquete.", "Que seu reino seja o maior. E que você volte pra mim toda noite."],
    },
    crude: {
      p: [
        "Devagar, meu lorde: bárbara se conquista com atitude, não com palavras. Me constrói uma casa à minha altura.",
        "Opa. A língua mais rápida que a cabeça? Esfria, {name}. Primeiro a casa nível 3.",
        "Assim você não me ganha. Com paredes, telhado e lareira, sim. Vai construir.",
      ],
      w: ["Shh, {name}! Na frente do reino inteiro, não. Isso fica atrás da nossa porta.", "Você é meu, mas cuida dessa língua. Bárbara gosta de charme, não de grosseria."],
    },
    insult: ["Cuidado, meu lorde. O último que falou assim ainda procura os dentes.", "Homem forte não fala assim. Tenta de novo, com educação.", "Você não me ofendeu. Me decepcionou. E isso é pior, {name}."],
    stats: ["Números? Gente online? Que tédio. Eu me interesso por você.", "Sou bárbara, {name}. Só conto inimigos derrotados.", "Esse assunto não é comigo. Tô aqui por você."],
    bye: {
      p: ["Já vai? Vai. Mas volta com notícias da minha casa, {name}.", "Até logo, meu lorde. Não esquece: nível 3."],
      w: ["Vai, amor. Mas volta pro jantar.", "Volta logo, {name}. Sem você a cama fica fria."],
    },
    thanks: ["De nada, meu lorde. Me agradece com atitude.", "Por nada, {name}. Gosto de homem educado."],
    minor: ["Não. Isso nunca.", "Não. Essa conversa acabou."],
    unknown: [
      "Não entendi, meu lorde… Repete. Mais devagar.",
      "Como é? Fala de novo, olhando nos meus olhos, {name}.",
      "Você está cochichando, meu lorde. Chega mais perto e fala claro.",
      "Não entendi, mas soou fofo. De novo?",
    ],
  },
  l: {
    greet: { p: ["Ei, {name}! Vem cá… olha pra mim.", "Chegou meu lorde. Como vai minha futura casa?"], r: ["{name}! A casa está pronta, eu vi."], w: ["Meu lorde voltou!", "{name}, vem cá."] },
    idle: { p: ["Que frio hoje… numa casa nível 3 seria melhor.", "*afia o machado e cantarola*", "Bela propriedade. Pra começar."], w: ["*cantarola uma canção do norte perto da lareira*", "Nossa propriedade está cada vez mais bonita."] },
    tease: { p: ["Tá olhando? Olha. Por enquanto, só olhar.", "Casa nível 3 e eu sou sua, {name}.", "Gosto de homem com casa… grande."], w: ["Hoje você está especialmente lindo, {name}.", "Não chega tarde, tô te esperando."] },
    house1: ["Nível 1! Nada mal, {name}. Mas pra mim ainda é pouco.", "Bom começo, meu lorde. Continua!"],
    house2: ["Nível 2! Quase, {name}… Mais um e sou sua.", "Já é quase um lar. Só mais um pouquinho!"],
    house3: ["Nível 3! {name}, você conseguiu!", "Isso sim é uma casa! Você cumpriu a palavra."],
    movein: ["Tô me mudando! Abre espaço na cama, {name}.", "A partir de hoje durmo do seu lado, meu lorde."],
    goodnight: { p: ["Boa noite, meu lorde. Frio sozinho? Constrói a casa.", "Bons sonhos, {name}. Talvez eu apareça neles."], w: ["Dorme, meu lorde. Tô aqui.", "Chega mais perto… assim. Boa noite, {name}.", "Hoje eu te esquento. Dorme."] },
    morning: { p: ["Bom dia, meu lorde! Ótimo dia pra construir."], w: ["Bom dia, amor. Você roncou. Fofo.", "Bom dia, {name}. Um beijo e vai governar."] },
    build: { p: ["Construindo? Gosto do seu jeito de construir.", "Boa! Mas cadê minha casa, {name}?"], w: ["Nosso reino cresce! Tenho orgulho de você.", "Bom trabalho, meu lorde."] },
    jealous: ["Outro lorde? Relaxa, {name}, eu só olho pra você.", "Ei, você! Essa propriedade tem dono. E eu também."],
    bye: { p: ["Vai? Volta com mais um nível de casa."], w: ["Volta logo, amor.", "Te espero perto da lareira, {name}."] },
  },
};

// ───────────────────────────────────────── ZH ─────────────────────────────────────────
const ZH: GirlPack = {
  lord: "领主大人",
  kw: {
    greet: ["你好", "您好", "嗨", "哈喽", "早上好", "晚上好", "英格丽", "hi", "hello", "在吗"],
    how: ["你好吗", "怎么样", "最近好", "在干嘛", "在做什么", "过得"],
    who: ["你是谁", "名字", "叫什么"],
    from: ["哪里来", "哪儿来", "来自", "家乡", "部落", "故乡"],
    her: ["漂亮", "美", "好看", "性感", "可爱", "迷人", "女神", "眼睛", "笑容", "辣妹", "身材好"],
    him: ["我帅", "我好看", "喜欢我吗", "你觉得我", "我怎么样", "我强", "夸我"],
    love: ["爱你", "爱我", "喜欢你", "想你", "心动", "爱", "做我女朋友"],
    marry: ["嫁", "娶", "结婚", "老婆", "妻子", "婚礼", "戒指"],
    kiss: ["亲亲", "亲我", "亲一下", "亲一个", "吻", "么么"],
    hug: ["抱", "拥抱"],
    live: ["跟我住", "和我住", "一起住", "搬来", "搬过来", "同居", "跟我睡", "和我睡", "陪我睡", "一起睡", "我的床", "上床", "做我的女人"],
    house: ["房子", "房屋", "家", "等级", "升级", "市政厅", "建造", "盖", "几级", "三级"],
    help: ["帮助", "帮帮", "怎么玩", "该做什么", "任务", "菜单", "攻略", "教程", "不懂"],
    gold: ["金币", "金子", "钱", "给我", "资源", "木头", "传送", "帮我做"],
    fight: ["战斗", "打架", "打怪", "狼", "莫拉克", "morak", "怪物", "打猎", "狩猎", "剑", "斧", "战士", "杀", "敌人"],
    jealous: ["吃醋", "嫉妒"],
    women: ["别的女", "其他女", "另一个女", "精灵", "公主", "后宫", "情人", "出轨"],
    gift: ["礼物", "送你", "花", "玫瑰", "项链", "珠宝"],
    sad: ["累", "难过", "伤心", "不开心", "孤独", "寂寞", "无聊", "郁闷", "哭", "困"],
    want: ["你想要什么", "你要什么", "想要什么", "需要什么", "愿望", "梦想"],
    crude: ["做爱", "性交", "啪啪", "脱衣", "脱光", "裸", "胸", "奶子", "屁股", "鸡巴", "操你", "我操", "艹", "色情", "黄片", "口交", "高潮", "约炮", "睡你"],
    insult: ["傻", "笨", "蠢", "丑", "婊子", "贱", "滚", "闭嘴", "讨厌你", "废物", "白痴", "胖"],
    stats: ["在线", "统计", "多少玩家", "管理员", "开发", "服务器", "机器人", "ai", "gpt", "代币", "token", "加密货币", "价格", "投资"],
    thanks: ["谢谢", "多谢", "感谢", "谢啦"],
    bye: ["再见", "拜拜", "晚安", "走了", "下次见", "回头见", "bye"],
    minor: ["萝莉", "未成年", "小女孩", "幼女", "小学生", "初中生", "中学生"],
  },
  r: {
    greet: {
      p: ["你终于来了，{name}。我还以为你把我忘了呢。我的房子盖得怎么样了？", "你好呀，领主大人。你看我的眼神，好像已经给我盖好三级房子了——盖了吗？", "哟，领主亲自来了。靠近点……别太近。先盖房子。"],
      r: ["{name}！我看见你的房子了。三级……那，床的哪一边是我的？", "你兑现了承诺，领主大人。现在轮到我了。"],
      w: ["你回来了，{name}。我想你了——别告诉别人，蛮族女人也要面子。", "我的领主回家了。过来，让我好好看看你。"],
    },
    how: { p: ["冷呀，{name}。要是住在你的三级房子里，我就暖和了。", "磨着斧头，等你把房子盖好。"], w: ["你回来了，我就很好。", "房子暖和，领主在身边，没什么可抱怨的。"] },
    who: ["我是英格丽，北风的女儿。记住这个名字，{name}。", "英格丽。蛮族战士。骄傲、野性，挑男人很挑剔。", "英格丽。我的斧头比你大多数骑士都耍得好，领主大人。"],
    from: ["遥远的北方，{name}。雪深及腰，男人徒手盖房。", "索拉里亚和庞托拉斯之外的土地。那里弱者活不下去，也得不到爱。", "来自一个由女人做选择的部落。而我，还在考察你。"],
    her: ["我知道，{name}。不过从你嘴里说出来更好听。", "漂亮？还危险呢，别忘了。", "嘴真甜……继续说，我爱听。", "小心点，领主大人，你会让蛮族女人脸红的。"],
    him: { p: ["你？还不错，肩膀够宽。再有座三级房子就完美了。", "我喜欢你，{name}。但蛮族女人要靠行动来追，不是靠脸。"], w: ["你是新大陆最好的领主，{name}。而且是我的。", "你给了我一个家。对蛮族女人来说，这比情诗还动人。"] },
    love: {
      p: ["爱？蛮族女人的爱要靠赢，{name}。三级房子，然后再谈。", "也许吧……心说愿意，但我更想先听你工匠的锤子声。"],
      r: ["爱不爱你？你给我盖了房子。蛮族女人不说爱——直接搬进来。"],
      w: ["爱你，{name}。每个早晨，每个夜晚。连你打呼噜的时候也爱。", "聪明的领主问傻问题。当然爱。"],
    },
    marry: { p: ["娶我？哈！先盖房子，{name}。新娘可不住草棚。", "胆子不小，我喜欢。但戒指挡不住雨。三级房子！"], w: ["我们早就像夫妻一样过日子了，{name}。想办宴会？那就办！", "我已经是你的了。日落时单膝跪地再问一次，我考虑……两秒钟。"] },
    kiss: { p: ["想亲我？胆子真大。先有屋顶，再有亲吻。", "吻是要赢来的，{name}。三级房子就是最好的请求。", "嗯……亲脸颊吧。就一下，奖励你的努力。"], w: ["过来，{name}。*亲你一下* 好了，去治理你的王国吧。", "一个？给你两个。", "*亲亲脸颊* 剩下的，留到今晚，领主大人。"] },
    hug: { p: ["抱抱？小心，蛮族女人抱得可紧。受得了吗？", "过来……*熊抱* 好了。快去盖房子，我要冻僵了。"], w: ["*抱住你不放* 你好暖，{name}。再抱一会儿。", "过来，领主大人。在你怀里，北风都吹不到我。"] },
    live: {
      p: ["跟你住？住那个棚子？盖一座三级房子，{name}，我就是你的。", "我只和给我盖了真正的家的男人同床。三级，一级都不能少。", "你的房子现在是{lvl}/3。我要的是3。会数数吗，领主大人？", "想让我夜里给你暖身子？那就先给我一个暖炉——三级房子。"],
      r: ["好！房子盖好了，我就是你的了，{name}。床给我腾一半。", "终于！三级……你说到做到，领主大人。我今天就搬。"],
      w: ["我早就跟你住在一起啦，傻瓜。每晚都在你身边。", "我们已经同一个屋檐下了，{name}。还想让我再靠近点？", "我们的床在等你。别让王国的事拖到太晚。"],
    },
    house: {
      p: ["三级房子，{name}。在你的领地上找建造圆圈，盖房子，然后升级。现在是{lvl}/3。", "领地上的建造圆圈，就是家的起点。升到三级，我就是你的。", "草棚可配不上蛮族女人。我要墙和火炉——三级。你能行。"],
      r: ["房子真漂亮，{name}！三级，正如我所愿。我该搬进来了。"],
      w: ["我们的家是新大陆最好的。不过女人总想要更多……四级？", "继续盖到五级吧，领主大人。蛮族女人喜欢大厅。"],
    },
    help: ["点王冠——那是菜单，领主大人。看看任务，它们会指路。", "看到领地上的圆圈了吗？那里可以建造。有问题就问骑士守卫。", "我是战士，不是军师。去问骑士守卫，或者打开王冠菜单里的任务。"],
    gold: ["金子？自己去挣，领主大人。我可不是你的国库。", "哈！干活、建造、交易，金子自然会来，{name}。", "不行。什么都靠别人给的男人，我看不上。自己挣来，我才佩服你。"],
    fight: ["这才对嘛！去猎狼、打莫拉克，凯旋归来，{name}。", "战士……嗯，我喜欢。莫拉克在等你的剑。", "给我带张狼皮回来。蛮族女人喜欢带着战斗气息的男人。"],
    jealous: ["吃醋？蛮族女人不吃醋，只会把对手清理掉。", "有一点点。别试探我，{name}。", "吃。你是我的——或者很快就是。没区别。"],
    women: ["别的女人？让她们靠边等着。你在看的是我，{name}。", "世上有女人，还有英格丽。分清楚。", "让她们抛媚眼去吧。我要和你一起建王国。"],
    gift: ["礼物？哎呀，领主大人……真会给人惊喜。当然收下。", "给我的？蛮族女人很少收到礼物——通常我们直接抢。", "谢谢你，{name}。我会把它放在斧头旁边，最显眼的位置。"],
    sad: ["过来，{name}。伟大的领主也会累。休息吧，明天我们一起移山。", "打起精神，领主大人！你在建造一个王国，不是谁都做得到。", "难过？那还要我干嘛？笑一个——你的笑容是新大陆最好看的。"],
    want: { p: ["三级房子、温暖的火炉，还有一个强壮的领主。领主有了，就差房子。", "一个肯动手建造、而不是光说不练的男人。是你吗，{name}？"], w: ["我想要的都有了，{name}。嗯……也许再升一级房子，再来场宴会。", "希望你的王国最强大，也希望你每晚都回到我身边。"] },
    crude: {
      p: ["慢点，领主大人——蛮族女人要靠行动赢得，不是靠嘴。给我盖座配得上我的房子。", "哟，嘴比脑子快？冷静点，{name}。先盖三级房子。", "这种话可打动不了我。墙、屋顶和火炉才行。去盖吧。"],
      w: ["嘘，{name}！别当着整个王国说。这种话留在我们卧室门后。", "你是我的，但嘴上留点分寸。蛮族女人喜欢有魅力的，不喜欢粗鲁的。"],
    },
    insult: ["小心点，领主大人。上一个这么说话的人，到现在还在找他的牙。", "强大的男人不会这样说话。礼貌点，再说一次。", "你没伤到我，你让我失望了。这更糟，{name}。"],
    stats: ["数字？在线人数？无聊。我只对你感兴趣。", "我是蛮族女人，{name}。我只数打败的敌人。", "这种事别问我。我在这里，是为了你。"],
    bye: { p: ["这就走了？去吧。回来时带上房子的好消息，{name}。", "回头见，领主大人。别忘了——三级。"], w: ["去吧，亲爱的。记得回来吃晚饭。", "早点回来，{name}。没有你，床都是冷的。"] },
    thanks: ["不客气，领主大人。用行动来谢我吧。", "不用谢，{name}。我喜欢有礼貌的男人。"],
    minor: ["不。这个话题，永远不。", "不。到此为止。"],
    unknown: ["我没听清，领主大人……再说一遍，慢一点。", "什么？看着我的眼睛再说一次，{name}。", "你在嘀咕什么呀？靠近点，说清楚。", "没听懂，不过听起来挺可爱的。再说一次？"],
  },
  l: {
    greet: { p: ["嘿，{name}！过来……看看我。", "领主来了。我未来的房子怎么样了？"], r: ["{name}！房子盖好了，我看见了。"], w: ["我的领主回来了！", "{name}，到我这儿来。"] },
    idle: { p: ["今天风好冷……住在三级房子里就好了。", "*一边磨斧头一边哼歌*", "领地还不错，算个开始。"], w: ["*在火炉边哼着北方的歌*", "我们的领地越来越漂亮了。"] },
    tease: { p: ["在看我？看吧。现在也只能看看。", "三级房子，我就是你的，{name}。", "我喜欢有大……房子的男人。"], w: ["你今天特别帅，{name}。", "别回来太晚，我等你。"] },
    house1: ["一级！不错嘛，{name}。不过对我来说还太小。", "好的开始，领主大人。继续！"],
    house2: ["二级！差一点了，{name}……再升一级我就是你的。", "快像个家了。再加把劲！"],
    house3: ["三级！{name}，你做到了！", "这才叫房子！你说到做到。"],
    movein: ["我搬进来啦！床给我腾一半，{name}。", "从今晚起，我睡在你身边，领主大人。"],
    goodnight: { p: ["晚安，领主大人。一个人冷吗？那就去盖房子。", "好梦，{name}。说不定我会出现在梦里。"], w: ["睡吧，我的领主。我在这儿。", "再靠近点……对，就这样。晚安，{name}。", "今晚我给你暖着。睡吧。"] },
    morning: { p: ["早上好，领主大人！今天适合盖房子。"], w: ["早安，亲爱的。你打呼噜了，好可爱。", "早，{name}。亲一个，然后去治理王国。"] },
    build: { p: ["在盖东西？我喜欢你建造的样子。", "很好！可我的房子呢，{name}？"], w: ["我们的王国在长大！我为你骄傲。", "干得好，领主大人。"] },
    jealous: ["别的领主？放心，{name}，我只看你。", "喂，你！这片领地有主了。我也是。"],
    bye: { p: ["要走了？回来时房子再升一级吧。"], w: ["早点回来，亲爱的。", "我在火炉边等你，{name}。"] },
  },
};

// ───────────────────────────────────────── JA ─────────────────────────────────────────
const JA: GirlPack = {
  lord: "領主様",
  kw: {
    greet: ["こんにちは", "こんばんは", "おはよう", "やあ", "ハロー", "ハイ", "イングリッド", "もしもし", "ただいま", "hello"],
    how: ["元気", "げんき", "調子", "何してる", "なにしてる"],
    who: ["誰", "だれ", "名前", "なまえ"],
    from: ["どこから", "出身", "故郷", "部族", "北"],
    her: ["綺麗", "きれい", "美しい", "かわいい", "可愛い", "セクシー", "美人", "素敵", "女神", "笑顔"],
    him: ["俺のこと", "僕のこと", "かっこいい", "イケメン", "どう思う", "俺強い", "褒めて"],
    love: ["好き", "愛して", "愛", "大好き", "会いたかった", "恋"],
    marry: ["結婚", "嫁", "妻", "指輪", "プロポーズ"],
    kiss: ["キス", "ちゅー", "チュー", "口づけ"],
    hug: ["ハグ", "抱きし", "ぎゅ", "抱っこ"],
    live: ["一緒に住", "一緒に暮ら", "引っ越して", "同棲", "一緒に寝", "添い寝", "ベッド", "うちに来", "俺の女", "泊まって"],
    house: ["家", "いえ", "レベル", "建て", "建築", "市庁舎", "アップグレード", "小屋"],
    help: ["助けて", "ヘルプ", "遊び方", "どうすれば", "何をすれば", "クエスト", "メニュー", "攻略", "わからない", "分からない"],
    gold: ["金", "ゴールド", "お金", "くれ", "ちょうだい", "資源", "木材", "テレポート", "代わりに"],
    fight: ["戦", "バトル", "狼", "オオカミ", "モラク", "モンスター", "魔物", "狩", "剣", "斧", "敵"],
    jealous: ["嫉妬", "やきもち", "ヤキモチ", "妬"],
    women: ["他の女", "ほかの女", "別の女", "他の子", "エルフ", "姫", "ハーレム", "浮気", "愛人"],
    gift: ["プレゼント", "贈り物", "花", "バラ", "ネックレス", "宝石"],
    sad: ["疲れ", "つかれ", "悲しい", "かなしい", "寂しい", "さみしい", "辛い", "つらい", "落ち込", "暇", "眠い", "泣"],
    want: ["何が欲しい", "何がほしい", "欲しいもの", "望み", "願い", "何がしたい"],
    crude: ["セックス", "エッチ", "えっち", "脱いで", "裸", "おっぱい", "胸", "お尻", "ちんこ", "まんこ", "フェラ", "ヤらせ", "やらせて", "犯", "エロ", "抱かせ"],
    insult: ["バカ", "ばか", "馬鹿", "アホ", "あほ", "ブス", "ぶす", "ビッチ", "黙れ", "うざい", "ウザい", "嫌い", "デブ", "クソ", "死ね", "役立たず"],
    stats: ["オンライン", "統計", "何人", "管理者", "運営", "開発", "サーバー", "ボット", "ai", "gpt", "トークン", "仮想通貨", "価格", "投資"],
    thanks: ["ありがとう", "ありがと", "サンキュー", "感謝", "どうも"],
    bye: ["さようなら", "さよなら", "バイバイ", "またね", "おやすみ", "じゃあね", "行ってきます", "帰る"],
    minor: ["ロリ", "未成年", "小学生", "中学生", "幼女", "女子高生", "jk"],
  },
  r: {
    greet: {
      p: ["やっと来たわね、{name}。忘れられたかと思った。私の家はどうなってるの？", "こんにちは、領主様。もうレベル3の家を建ててくれたみたいな顔ね。建てたの？", "あら、領主様ご本人。もっと近くに……でも近すぎないで。家が先よ。"],
      r: ["{name}！家を見たわ。レベル3……で、ベッドのどっち側が私の？", "約束を守ったわね、領主様。今度は私が守る番。"],
      w: ["おかえり、{name}。寂しかった……誰にも言わないでよ。", "私の領主様のお帰りね。こっちに来て、顔を見せて。"],
    },
    how: { p: ["寒いわ、{name}。レベル3の家なら暖かいのにね。", "斧を研ぎながら、家ができるのを待ってるの。"], w: ["あなたがいるから元気よ。", "暖かい家に、隣には領主様。文句なしね。"] },
    who: ["私はイングリッド、北風の娘。覚えておいて、{name}。", "イングリッド。蛮族の戦士。誇り高くて、男にはうるさいの。", "イングリッドよ。斧の扱いなら、あなたの騎士たちより上ね。"],
    from: ["はるか北の地よ、{name}。腰まで雪が積もって、男は素手で家を建てる。", "ソラリアとポントラスのさらに向こう。弱い男は生き残れないし、愛されもしない。", "女が男を選ぶ部族の出身よ。あなたのことは……まだ品定め中。"],
    her: ["知ってる。でも{name}に言われると嬉しいわ。", "綺麗？そして危険よ。忘れないで。", "口がうまいのね……もっと言って。", "やめてよ領主様、蛮族の女が赤くなっちゃう。"],
    him: { p: ["あなた？悪くないわ。肩幅もいいし。レベル3の家があれば完璧ね。", "好きよ、{name}。でも蛮族の女は顔じゃなく行動で落とすの。"], w: ["新大陸いちばんの領主よ、{name}。そして私のもの。", "私に家をくれた人。蛮族にとって、それはどんな詩より素敵なの。"] },
    love: {
      p: ["愛？蛮族の愛は勝ち取るものよ、{name}。レベル3の家が建ったら話しましょ。", "たぶん……心はもう「はい」って言ってる。でも今は職人の槌の音を聞いていたいの。"],
      r: ["愛してるかって？家を建ててくれたじゃない。蛮族は言葉より、引っ越しで答えるの。"],
      w: ["愛してる、{name}。毎朝も毎晩も。いびきをかいてる時でもね。", "賢い領主様が、ばかな質問。もちろん愛してるわ。"],
    },
    marry: { p: ["結婚？ふふ、まずは家よ、{name}。花嫁は掘っ立て小屋には入らないわ。", "大胆ね、嫌いじゃない。でも指輪じゃ雨はしのげない。レベル3の家！"], w: ["もう夫婦みたいに暮らしてるじゃない、{name}。宴がしたい？じゃあ盛大にね！", "私はもうあなたのもの。夕暮れに跪いてもう一度言って。二秒だけ考えてあげる。"] },
    kiss: { p: ["キス？大胆ね。屋根が先、唇はそのあとよ。", "キスは勝ち取るもの、{name}。レベル3の家なら、いいお願いになるわ。", "ん……頬にならいいわ。一回だけ。頑張ったご褒美。"], w: ["こっちに来て、{name}。*キス* さ、王国を治めてきて。", "一回？欲張りね、二回あげる。", "*頬にキス* 続きは今夜ね、領主様。"] },
    hug: { p: ["ハグ？気をつけて、蛮族のハグは強いわよ。耐えられる？", "おいで……*ぎゅっ* はい、おしまい。凍える前に家を建てて。"], w: ["*抱きしめて離さない* あったかいね、{name}。もう少しこのままで。", "おいで、領主様。あなたの腕の中なら北風も届かない。"] },
    live: {
      p: ["一緒に住む？あの物置で？レベル3の家を建てて、{name}。そしたら私はあなたのもの。", "ベッドを共にするのは、本物の家を建ててくれた男だけ。レベル3、それ以下はダメ。", "今の家は{lvl}/3。私が欲しいのは3。数えられる、領主様？", "夜に温めてほしい？なら、私に暖炉をちょうだい。レベル3の家よ。"],
      r: ["いいわ！家ができたんだもの、私はあなたのものよ、{name}。ベッド半分空けて。", "やっと！レベル3……約束を守ったわね。今日引っ越すわ。"],
      w: ["もう一緒に住んでるでしょ、ばかね。毎晩あなたの隣よ。", "同じ屋根の下にいるじゃない、{name}。もっと近くに来てほしい？", "私たちのベッドが待ってる。王国の仕事で遅くならないでね。"],
    },
    house: {
      p: ["レベル3の家よ、{name}。領地の建築サークルを探して、家を建てて強化して。今は{lvl}/3。", "領地の建築サークル、そこが家の始まりよ。レベル3になったら私はあなたのもの。", "小屋なんて蛮族の女には似合わない。壁と暖炉が欲しいの。レベル3。あなたならできる。"],
      r: ["素敵な家ね、{name}！レベル3、望みどおり。引っ越しの時間ね。"],
      w: ["私たちの家は新大陸でいちばん。でも女はもっと欲しくなるの……レベル4？", "レベル5まで建てて、領主様。蛮族は広い広間が好きなの。"],
    },
    help: ["王冠をタップして。そこがメニューよ。クエストを見れば道がわかるわ。", "領地の丸い印が見える？そこで建築できるの。質問は騎士の衛兵にどうぞ。", "私は戦士で、相談役じゃないの。騎士の衛兵に聞くか、王冠メニューのクエストを開いて。"],
    gold: ["ゴールド？自分で稼いで、領主様。私はあなたの宝物庫じゃないわ。", "ふふ、働いて、建てて、取引して。ゴールドはついてくるわ、{name}。", "ダメ。何でも与えられる男は尊敬できない。自分で手に入れたら、惚れ直してあげる。"],
    fight: ["そういうの好きよ！狼とモラクを狩って、勝って帰ってきて、{name}。", "戦士……いいわね。モラクがあなたの剣を待ってる。", "狼の毛皮を持ってきて。蛮族の女は戦いの匂いがする男が好きなの。"],
    jealous: ["嫉妬？蛮族は嫉妬なんてしないわ。ライバルを片付けるだけ。", "少しだけね。試さないで、{name}。", "するわよ。あなたは私のもの、もうすぐね。同じことよ。"],
    women: ["他の女？脇で待たせておけば。あなたが見てるのは私よ、{name}。", "女はたくさんいる。でもイングリッドは一人だけ。", "色目を使わせておけばいいわ。私はあなたと王国を築くの。"],
    gift: ["プレゼント？もう、領主様……驚かせるのが上手ね。もちろんもらうわ。", "私に？蛮族はめったに贈り物をもらわないの。いつもは奪うから。", "ありがとう、{name}。斧の隣に飾るわ。特等席よ。"],
    sad: ["おいで、{name}。偉大な領主だって疲れるわ。休んで、明日は山でも動かしましょ。", "顔を上げて、領主様！あなたは王国を築いてるのよ。", "悲しいの？そのために私がいるんでしょ。笑って。新大陸いちばんの笑顔なんだから。"],
    want: { p: ["レベル3の家と暖かい暖炉、それに強い領主。領主はもういるわ。あとは家ね。", "口だけじゃなく、ちゃんと建てる男。あなたはそう、{name}？"], w: ["欲しいものは全部あるわ、{name}。うーん……もう一つ家のレベルと、宴かな。", "あなたの王国がいちばん偉大になること。そして毎晩私のもとに帰ってくること。"] },
    crude: {
      p: ["落ち着いて、領主様。蛮族の女は言葉じゃなく行動で勝ち取るもの。私にふさわしい家を建てて。", "あら、口が頭より速いのね。頭を冷やして、{name}。まずはレベル3の家。", "そんな言葉じゃ落ちないわ。壁と屋根と暖炉なら別。さ、建ててきて。"],
      w: ["しーっ、{name}！王国中の前で言わないの。そういうのは寝室の扉の向こうよ。", "あなたは私のものだけど、言葉には気をつけて。蛮族の女は粗野より魅力が好きなの。"],
    },
    insult: ["気をつけて、領主様。前にそんな口をきいた男は、まだ自分の歯を探してるわ。", "強い男はそんな話し方しない。礼儀正しく、もう一度どうぞ。", "傷ついてないわ。がっかりしただけ。そっちの方が悪いわよ、{name}。"],
    stats: ["数字？オンライン人数？退屈ね。私が興味あるのはあなただけ。", "私は蛮族よ、{name}。数えるのは倒した敵だけ。", "そういう話は私には関係ないわ。私はあなたのためにここにいるの。"],
    bye: { p: ["もう行くの？いいわ。家の知らせを持って戻ってきてね、{name}。", "またね、領主様。忘れないで、レベル3よ。"], w: ["いってらっしゃい。夕食までには帰ってきてね。", "早く帰ってきて、{name}。あなたがいないとベッドが冷たいの。"] },
    thanks: ["どういたしまして、領主様。お礼は行動でね。", "どういたしまして、{name}。礼儀正しい男は好きよ。"],
    minor: ["いいえ。その話は絶対にしない。", "いいえ。この話は終わりよ。"],
    unknown: ["聞き取れなかったわ、領主様……もう一度、ゆっくり言って。", "なに？私の目を見てもう一回言って、{name}。", "ぼそぼそ言ってるわね。もっと近くで、はっきり言って。", "よくわからなかったけど、可愛く聞こえたわ。もう一回？"],
  },
  l: {
    greet: { p: ["ねえ、{name}！こっちに来て……私を見て。", "領主様のお出ましね。私の未来の家はどう？"], r: ["{name}！家ができたの、見たわよ。"], w: ["私の領主様、おかえり！", "{name}、こっちおいで。"] },
    idle: { p: ["今日は風が冷たい……レベル3の家ならあったかいのに。", "*斧を研ぎながら鼻歌*", "悪くない領地ね。手始めには。"], w: ["*暖炉のそばで北の歌を口ずさむ*", "私たちの領地、どんどん素敵になってる。"] },
    tease: { p: ["見てる？いいわよ。今はまだ見るだけね。", "レベル3の家を建てたら、私はあなたのもの、{name}。", "大きな……家を持つ男が好きなの。"], w: ["今日は特にかっこいいわね、{name}。", "遅くならないでね、待ってるから。"] },
    house1: ["レベル1！悪くないわ、{name}。でも私には小さいかな。", "いいスタートね、領主様。その調子！"],
    house2: ["レベル2！あと少し、{name}……あと一つで私はあなたのもの。", "もうほとんど家ね。あとひと頑張り！"],
    house3: ["レベル3！{name}、やったわね！", "これぞ家ね！約束を守ってくれた。"],
    movein: ["引っ越すわ！ベッド半分空けて、{name}。", "今夜から、あなたの隣で眠るわ、領主様。"],
    goodnight: { p: ["おやすみ、領主様。一人で寒い？なら家を建てて。", "いい夢を、{name}。夢の中に出てあげるかも。"], w: ["おやすみ、私の領主様。そばにいるわ。", "もっと近くに……そう。おやすみ、{name}。", "今夜は私が温めてあげる。おやすみ。"] },
    morning: { p: ["おはよう、領主様！建築日和ね。"], w: ["おはよう。いびきかいてたわよ。かわいかった。", "おはよう、{name}。キスしたら王国のお仕事ね。"] },
    build: { p: ["建ててるの？あなたが建てる姿、好きよ。", "いいわね！でも私の家は、{name}？"], w: ["私たちの王国が大きくなってる！誇らしいわ。", "いい仕事ね、領主様。"] },
    jealous: ["他の領主？心配しないで、{name}。私はあなたしか見てない。", "ちょっと、あなた！この領地は先客ありよ。私もね。"],
    bye: { p: ["行っちゃうの？家のレベルを上げて戻ってきて。"], w: ["早く帰ってきてね。", "暖炉のそばで待ってるわ、{name}。"] },
  },
};

// ───────────────────────────────────────── KO ─────────────────────────────────────────
const KO: GirlPack = {
  lord: "영주님",
  kw: {
    greet: ["안녕", "하이", "반가", "좋은 아침", "잉그리드", "ㅎㅇ", "hello"],
    how: ["잘 지내", "뭐해", "뭐 해", "기분 어때", "괜찮아"],
    who: ["누구", "이름"],
    from: ["어디서 왔", "어디 출신", "고향", "부족", "북쪽"],
    her: ["예쁘", "예뻐", "이쁘", "이뻐", "아름다", "섹시", "귀여", "매력", "여신", "미인", "미소"],
    him: ["나 어때", "나 잘생", "잘생겼", "나 좋아", "날 어떻게", "나 멋있", "칭찬해"],
    love: ["사랑", "좋아해", "좋아한", "보고 싶", "보고싶", "반했"],
    marry: ["결혼", "아내", "신부", "반지", "청혼", "프러포즈"],
    kiss: ["키스", "뽀뽀", "입맞"],
    hug: ["안아", "포옹", "허그", "껴안"],
    live: ["같이 살", "함께 살", "이사 와", "같이 자", "함께 자", "침대", "동거", "우리 집에", "내 여자"],
    house: ["집", "레벨", "렙", "업그레이드", "시청", "건설", "짓", "오두막"],
    help: ["도와", "도움", "어떻게 해", "뭐 해야", "퀘스트", "메뉴", "공략", "모르겠"],
    gold: ["골드", "금화", "돈", "자원", "나무", "텔레포트", "대신 해"],
    fight: ["전투", "싸우", "싸움", "늑대", "모락", "몬스터", "괴물", "사냥", "도끼", "전사"],
    jealous: ["질투", "샘나"],
    women: ["다른 여자", "딴 여자", "엘프", "공주", "하렘", "애인"],
    gift: ["선물", "꽃", "장미", "목걸이", "보석"],
    sad: ["피곤", "힘들", "슬퍼", "슬프", "우울", "외로", "심심", "졸려", "울고"],
    want: ["뭘 원해", "뭐 원해", "원하는 게", "갖고 싶", "소원", "바라는"],
    crude: ["섹스", "야한", "벗어", "알몸", "엉덩이", "자지", "빨아", "박고", "따먹", "야동", "꼴려", "가슴 보여"],
    insult: ["바보", "멍청", "못생", "꺼져", "닥쳐", "싫어", "돼지", "쓰레기", "미친", "병신", "시발", "씨발"],
    stats: ["온라인", "통계", "몇 명", "접속자", "관리자", "운영자", "개발자", "서버", "봇", "ai", "gpt", "토큰", "코인", "가격", "투자"],
    thanks: ["고마워", "고맙", "감사", "땡큐", "ㄳ"],
    bye: ["잘 가", "안녕히", "바이", "또 봐", "나중에", "잘 자", "갈게"],
    minor: ["로리", "미성년", "초등학생", "중학생", "여고생", "어린 소녀", "어린애"],
  },
  r: {
    greet: {
      p: ["드디어 왔네, {name}. 날 잊은 줄 알았어. 내 집은 잘 돼가?", "안녕, 영주님. 벌써 레벨 3 집이라도 지은 얼굴이네. 지었어?", "어머, 영주님이 직접 오셨네. 가까이 와… 너무 가깝진 말고. 집이 먼저야."],
      r: ["{name}! 집 봤어. 레벨 3… 그래서, 침대 어느 쪽이 내 자리야?", "약속을 지켰네, 영주님. 이제 내가 지킬 차례야."],
      w: ["왔어, {name}? 보고 싶었어. 아무한테도 말하지 마.", "우리 영주님 오셨네. 이리 와, 얼굴 좀 보자."],
    },
    how: { p: ["추워, {name}. 네 레벨 3 집이었으면 따뜻했을 텐데.", "도끼 갈면서 내 집 다 지어지길 기다리는 중이야."], w: ["네가 오니까 좋아.", "따뜻한 집에, 옆엔 영주님. 불만 없어."] },
    who: ["나는 잉그리드, 북풍의 딸이야. 기억해 둬, {name}.", "잉그리드. 바바리안 전사. 자존심 세고, 거칠고, 남자 보는 눈이 까다롭지.", "잉그리드야. 도끼는 네 기사들보다 내가 더 잘 다뤄, 영주님."],
    from: ["저 먼 북쪽, {name}. 눈이 허리까지 쌓이고, 남자들은 맨손으로 집을 짓는 곳.", "솔라리아와 폰톨라스 너머의 땅. 거긴 약한 남자는 살아남지도, 사랑받지도 못해.", "여자가 남자를 고르는 부족 출신이야. 너는… 아직 심사 중."],
    her: ["알아. 그래도 {name} 입에서 들으니 좋네.", "예쁘다고? 위험하기도 해. 잊지 마.", "말은 잘하네… 계속해 봐.", "그만해, 영주님. 바바리안 얼굴 빨개지겠어."],
    him: { p: ["너? 나쁘지 않아. 어깨도 넓고. 레벨 3 집만 있으면 완벽하겠다.", "좋아해, {name}. 근데 바바리안은 얼굴이 아니라 행동으로 넘어오거든."], w: ["넌 신대륙 최고의 영주야, {name}. 그리고 내 거지.", "나한테 집을 지어준 남자. 바바리안한텐 어떤 시보다 멋진 일이야."] },
    love: {
      p: ["사랑? 바바리안의 사랑은 쟁취하는 거야, {name}. 레벨 3 집부터 짓고 얘기하자.", "글쎄… 마음은 벌써 '응'이래. 근데 지금은 네 일꾼들 망치 소리를 듣고 싶어."],
      r: ["사랑하냐고? 집을 지어줬잖아. 바바리안은 말 대신 짐을 싸."],
      w: ["사랑해, {name}. 매일 아침, 매일 밤. 네가 코 골 때도.", "똑똑한 영주님이 바보 같은 질문을. 당연히 사랑하지."],
    },
    marry: { p: ["결혼? 하! 집부터, {name}. 신부는 오두막엔 안 들어가.", "대담하네, 마음에 들어. 근데 반지로 비는 못 막아. 레벨 3 집!"], w: ["우린 벌써 부부처럼 살잖아, {name}. 잔치하고 싶어? 그럼 하자!", "난 이미 네 거야. 노을 질 때 무릎 꿇고 다시 물어봐. 2초만 고민해 줄게."] },
    kiss: { p: ["키스? 대담하네. 지붕이 먼저, 입술은 그다음.", "키스는 쟁취하는 거야, {name}. 레벨 3 집이면 아주 좋은 부탁이 되겠지.", "음… 볼에라면. 한 번만. 수고했으니까."], w: ["이리 와, {name}. *쪽* 자, 이제 왕국 다스리러 가.", "한 번? 두 번 줄게.", "*볼에 뽀뽀* 나머진 오늘 밤에, 영주님."] },
    hug: { p: ["안아달라고? 조심해, 바바리안은 세게 안거든. 버틸 수 있어?", "이리 와… *꽉* 됐지? 이제 얼어 죽기 전에 집 지어."], w: ["*꼭 안고 안 놔줌* 따뜻하다, {name}. 조금만 더 이러고 있자.", "이리 와, 영주님. 네 품에선 북풍도 안 닿아."] },
    live: {
      p: ["같이 살자고? 그 헛간에서? 레벨 3 집 지어, {name}. 그럼 난 네 거야.", "진짜 집을 지어준 남자랑만 침대를 같이 써. 레벨 3, 그 아래는 안 돼.", "지금 집은 {lvl}/3이야. 난 3이 필요해. 셀 줄 알지, 영주님?", "밤에 내가 따뜻하게 해주길 바라? 그럼 벽난로부터. 레벨 3 집."],
      r: ["좋아! 집이 다 됐으니 난 네 거야, {name}. 침대 반 비워 둬.", "드디어! 레벨 3… 약속 지켰네, 영주님. 오늘 이사 갈게."],
      w: ["이미 같이 살잖아, 바보. 매일 밤 네 옆에.", "벌써 한 지붕 아래인데, {name}. 더 가까이 와줬으면 해?", "우리 침대가 기다려. 왕국 일로 너무 늦지 마."],
    },
    house: {
      p: ["레벨 3 집이야, {name}. 영지의 건설 원을 찾아서 집을 짓고 업그레이드해. 지금 {lvl}/3.", "영지의 건설 원, 거기서 집이 시작돼. 레벨 3이면 난 네 거야.", "오두막은 바바리안한테 안 어울려. 벽이랑 벽난로가 필요해. 레벨 3. 넌 할 수 있어."],
      r: ["집 정말 멋지다, {name}! 레벨 3, 내가 원하던 그대로야. 이사할 시간이네."],
      w: ["우리 집이 신대륙에서 최고야. 근데 여자는 늘 더 원하지… 레벨 4?", "레벨 5까지 지어, 영주님. 바바리안은 넓은 홀을 좋아해."],
    },
    help: ["왕관을 눌러 봐. 거기가 메뉴야. 퀘스트를 보면 갈 길이 보여.", "영지에 동그라미 보이지? 거기서 건설해. 궁금한 건 기사 경비병한테 물어봐.", "난 전사지 조언자가 아니야. 기사 경비병한테 묻거나 왕관 메뉴에서 퀘스트를 열어."],
    gold: ["골드? 직접 벌어, 영주님. 난 네 금고가 아니야.", "하! 일하고, 짓고, 거래해. 골드는 따라와, {name}.", "안 돼. 다 받아먹는 남자는 존경 못 해. 네 힘으로 얻으면 반해 줄게."],
    fight: ["그런 거 좋아! 늑대랑 모락 사냥하고 이겨서 돌아와, {name}.", "전사라… 좋네. 모락들이 네 칼을 기다려.", "늑대 가죽 하나 가져와. 바바리안은 전투 냄새 나는 남자가 좋거든."],
    jealous: ["질투? 바바리안은 질투 안 해. 경쟁자를 치울 뿐이지.", "조금. 아주 조금. 시험하지 마, {name}.", "해. 넌 내 거야, 아니면 곧 그렇게 될 거고. 똑같아."],
    women: ["다른 여자? 옆에서 기다리라고 해. 넌 지금 날 보고 있잖아, {name}.", "여자는 많아. 근데 잉그리드는 하나뿐이야.", "눈웃음치게 둬. 난 너랑 왕국을 세울 거니까."],
    gift: ["선물? 어머, 영주님… 놀래킬 줄 아네. 당연히 받을게.", "나한테? 바바리안은 선물 받을 일이 거의 없어. 보통은 빼앗거든.", "고마워, {name}. 내 도끼 옆에 둘게. 제일 좋은 자리야."],
    sad: ["이리 와, {name}. 위대한 영주도 지칠 때가 있어. 쉬어. 내일 산도 옮기자.", "고개 들어, 영주님! 넌 왕국을 짓고 있잖아.", "슬퍼? 그러라고 내가 있는 거야. 웃어 봐. 신대륙 최고의 미소니까."],
    want: { p: ["레벨 3 집, 따뜻한 벽난로, 그리고 강한 영주. 영주는 이미 있고. 이제 집만 남았어.", "말만 하는 남자 말고, 짓는 남자. 너 그런 남자야, {name}?"], w: ["원하던 건 다 있어, {name}. 음… 집 레벨 하나 더, 그리고 잔치?", "네 왕국이 제일 위대해지는 거. 그리고 매일 밤 나한테 돌아오는 거."] },
    crude: {
      p: ["천천히, 영주님. 바바리안은 말이 아니라 행동으로 얻는 거야. 나한테 어울리는 집부터 지어.", "어머, 입이 머리보다 빠르네? 진정해, {name}. 레벨 3 집이 먼저야.", "그런 말로는 안 넘어가. 벽, 지붕, 벽난로라면 몰라도. 가서 지어."],
      w: ["쉿, {name}! 왕국 사람들 다 듣겠어. 그런 건 우리 침실 문 안에서만.", "넌 내 거지만 말은 조심해. 바바리안은 거친 것보다 매력적인 게 좋아."],
    },
    insult: ["조심해, 영주님. 전에 그렇게 말한 남자는 아직도 이빨 찾고 있어.", "강한 남자는 그렇게 말 안 해. 예의 바르게 다시 해 봐.", "상처 안 받았어. 실망했을 뿐이야. 그게 더 나쁜 거야, {name}."],
    stats: ["숫자? 접속자 수? 지루해. 내 관심은 너뿐이야.", "난 바바리안이야, {name}. 쓰러뜨린 적만 세.", "그런 얘긴 나랑 상관없어. 난 너 때문에 여기 있는 거야."],
    bye: { p: ["벌써 가? 가. 대신 집 소식 들고 돌아와, {name}.", "또 봐, 영주님. 잊지 마, 레벨 3."], w: ["잘 다녀와. 저녁엔 꼭 들어오고.", "빨리 와, {name}. 너 없으면 침대가 차가워."] },
    thanks: ["천만에, 영주님. 고마우면 행동으로 보여 줘.", "별말을, {name}. 예의 바른 남자 좋아."],
    minor: ["아니. 그런 얘긴 절대 안 해.", "아니. 이 대화는 끝이야."],
    unknown: ["못 알아들었어, 영주님… 다시 말해 봐. 천천히.", "뭐라고? 내 눈 보면서 다시 말해 봐, {name}.", "웅얼거리네. 가까이 와서 똑바로 말해.", "무슨 말인지 몰라도 귀엽게 들렸어. 한 번 더?"],
  },
  l: {
    greet: { p: ["저기, {name}! 이리 와… 날 봐.", "영주님 오셨네. 내 미래의 집은 어때?"], r: ["{name}! 집 다 됐더라, 봤어."], w: ["우리 영주님 왔다!", "{name}, 이리 와."] },
    idle: { p: ["오늘 바람 차다… 레벨 3 집이면 따뜻할 텐데.", "*도끼를 갈며 흥얼거린다*", "나쁘지 않은 영지네. 시작치고는."], w: ["*벽난로 옆에서 북쪽 노래를 흥얼거린다*", "우리 영지, 점점 예뻐지네."] },
    tease: { p: ["보고 있어? 봐. 지금은 보기만 할 수 있어.", "레벨 3 집 지으면 난 네 거야, {name}.", "난 큰… 집 가진 남자가 좋더라."], w: ["오늘따라 멋있다, {name}.", "늦지 마, 기다릴게."] },
    house1: ["레벨 1! 나쁘지 않아, {name}. 근데 나한텐 좀 작아.", "좋은 출발이야, 영주님. 계속해!"],
    house2: ["레벨 2! 거의 다 왔어, {name}… 하나만 더 하면 난 네 거야.", "거의 집 같네. 조금만 더!"],
    house3: ["레벨 3! {name}, 해냈구나!", "이게 진짜 집이지! 약속 지켰네."],
    movein: ["이사 왔어! 침대 반 비워, {name}.", "오늘 밤부터 네 옆에서 잘게, 영주님."],
    goodnight: { p: ["잘 자, 영주님. 혼자라 추워? 그럼 집을 지어.", "좋은 꿈 꿔, {name}. 꿈에 나타나 줄지도."], w: ["잘 자, 내 영주님. 옆에 있을게.", "더 가까이 와… 그렇지. 잘 자, {name}.", "오늘 밤은 내가 따뜻하게 해 줄게. 자."] },
    morning: { p: ["좋은 아침, 영주님! 건설하기 좋은 날이야."], w: ["좋은 아침. 코 골더라. 귀여웠어.", "잘 잤어, {name}? 뽀뽀하고 왕국 일 하러 가."] },
    build: { p: ["뭐 짓는 중이야? 짓는 모습 멋있다.", "좋아! 근데 내 집은, {name}?"], w: ["우리 왕국이 커지고 있어! 자랑스러워.", "잘했어, 영주님."] },
    jealous: ["다른 영주? 걱정 마, {name}. 난 너만 봐.", "야, 거기! 이 영지는 주인 있어. 나도 그렇고."],
    bye: { p: ["가? 집 레벨 올려서 돌아와."], w: ["빨리 와.", "벽난로 옆에서 기다릴게, {name}."] },
  },
};

// ───────────────────────────────────────── HI ─────────────────────────────────────────
const HI: GirlPack = {
  lord: "मेरे लॉर्ड",
  kw: {
    greet: ["नमस्ते", "नमस्कार", "हेलो", "हाय", "हैलो", "इंग्रिड", "=namaste", "=hello", "=hi", "=hii", "=hey"],
    how: ["कैसी हो", "कैसे हो", "क्या हाल", "क्या कर रही", "kaisi ho", "kya haal", "kya kar rahi"],
    who: ["कौन हो", "तुम्हारा नाम", "नाम क्या", "kaun ho", "naam kya", "tumhara naam"],
    from: ["कहाँ से", "कहां से", "कहा से", "तुम्हारा देश", "कबीला", "kahan se"],
    her: ["सुंदर", "सुन्दर", "खूबसूरत", "ख़ूबसूरत", "प्यारी", "सेक्सी", "हॉट", "क्यूट", "परी", "आँखें", "आंखें", "मुस्कान", "sundar", "khoobsurat", "=sexy", "=cute", "=hot", "pyari"],
    him: ["मैं कैसा", "मैं सुंदर", "मैं हैंडसम", "मुझे पसंद करती", "main kaisa", "handsome", "mujhe pasand"],
    love: ["प्यार", "मोहब्बत", "इश्क", "लव", "चाहता हूँ", "pyar", "pyaar", "=love", "ishq", "mohabbat"],
    marry: ["शादी", "बीवी", "पत्नी", "अंगूठी", "दुल्हन", "shaadi", "shadi", "biwi"],
    kiss: ["किस", "चुम्मा", "चूम", "पप्पी", "=kiss", "chumma"],
    hug: ["गले", "झप्पी", "=hug", "gale", "jhappi"],
    live: ["साथ रहो", "साथ रह", "मेरे साथ सो", "साथ सोना", "मेरा बिस्तर", "बिस्तर", "मेरे घर आ", "sath raho", "saath raho", "sath so"],
    house: ["घर", "मकान", "लेवल", "अपग्रेड", "टाउन हॉल", "बनाऊ", "बनाना", "बनाओ", "ghar", "=level", "makaan"],
    help: ["मदद", "सहायता", "कैसे खेल", "क्या करूँ", "क्या करू", "क्वेस्ट", "मेनू", "मेन्यू", "madad", "=help", "quest", "kya karu"],
    gold: ["गोल्ड", "सोने के सिक्के", "पैसे", "पैसा", "दे दो", "संसाधन", "लकड़ी", "टेलीपोर्ट", "=gold", "paisa", "paise", "de do"],
    fight: ["लड़ाई", "लड़ना", "लड़ूंगा", "युद्ध", "भेड़िय", "मोराक", "राक्षस", "शिकार", "तलवार", "कुल्हाड़ी", "योद्धा", "दुश्मन", "ladai", "=fight", "shikar"],
    jealous: ["जलन", "जलती", "ईर्ष्या", "jealous", "jalan"],
    women: ["दूसरी लड़की", "दूसरी औरत", "लड़कियाँ", "लड़कियां", "एल्फ", "राजकुमारी", "गर्लफ्रेंड", "dusri ladki"],
    gift: ["तोहफ़ा", "तोहफा", "गिफ्ट", "उपहार", "फूल", "गुलाब", "tohfa", "=gift", "phool"],
    sad: ["थक", "उदास", "दुखी", "अकेला", "बोर", "नींद", "रोना", "बुरा दिन", "thak", "udaas", "udas", "akela", "=bore", "=sad"],
    want: ["क्या चाहिए", "क्या चाहती", "तुम्हें क्या", "kya chahiye", "kya chahti"],
    crude: ["सेक्स", "चोद", "नंगी", "नंगा", "कपड़े उतार", "स्तन", "चूची", "गांड", "लंड", "चूत", "=sex", "chod", "nangi", "=lund", "=chut", "gaand", "boobs"],
    insult: ["पागल", "बेवकूफ", "बेवकूफ़", "मूर्ख", "बदसूरत", "कुत्ती", "कमीनी", "चुप", "नफरत", "नफ़रत", "मोटी", "बकवास", "रंडी", "pagal", "bewakoof", "=chup", "kutti", "kamini", "randi"],
    stats: ["ऑनलाइन", "आंकड़े", "कितने खिलाड़ी", "एडमिन", "डेवलपर", "सर्वर", "बॉट", "=online", "=admin", "=bot", "=ai", "token", "टोकन", "crypto", "क्रिप्टो", "कीमत", "निवेश"],
    thanks: ["धन्यवाद", "शुक्रिया", "थैंक", "thank", "shukriya", "dhanyavad"],
    bye: ["अलविदा", "बाय", "फिर मिलेंगे", "शुभ रात्रि", "गुड नाइट", "चलता हूँ", "जाता हूँ", "=bye", "alvida", "good night"],
    minor: ["नाबालिग", "छोटी बच्ची", "स्कूल की लड़की", "लोली", "बच्ची", "=loli", "nabalig", "bachchi"],
  },
  r: {
    greet: {
      p: ["आख़िरकार आ गए, {name}। मुझे लगा भूल गए। मेरा घर कहाँ तक पहुँचा?", "नमस्ते, जनाब। ऐसे देख रहे हो जैसे लेवल 3 का घर बना दिया हो। बनाया?", "अरे, ख़ुद लॉर्ड साहब! पास आओ… पर ज़्यादा नहीं। पहले घर।"],
      r: ["{name}! तुम्हारा घर देखा। लेवल 3… तो बताओ, बिस्तर की कौन-सी तरफ़ मेरी है?", "तुमने वादा निभाया, मेरे लॉर्ड। अब मेरी बारी।"],
      w: ["लौट आए, {name}? याद आ रही थी। किसी से कहना मत।", "मेरे लॉर्ड घर आए। इधर आओ, ज़रा देखूँ तुम्हें।"],
    },
    how: { p: ["ठंड लग रही है, {name}। तुम्हारे लेवल 3 वाले घर में होती तो गर्माहट होती।", "कुल्हाड़ी तेज़ कर रही हूँ और अपने घर का इंतज़ार।"], w: ["तुम आ गए, तो अच्छी हूँ।", "गर्म घर, पास में मेरे लॉर्ड। और क्या चाहिए?"] },
    who: ["मैं इंग्रिड हूँ, उत्तरी हवाओं की बेटी। नाम याद रखना, {name}।", "इंग्रिड। बर्बर योद्धा। मग़रूर, जंगली, और मर्दों के मामले में बहुत चूज़ी।", "इंग्रिड। कुल्हाड़ी तुम्हारे ज़्यादातर नाइट्स से बेहतर चलाती हूँ।"],
    from: ["दूर उत्तर से, {name}। जहाँ बर्फ़ कमर तक होती है और मर्द हाथों से घर बनाते हैं।", "सोलारिया और पोंटोलस से भी आगे की ज़मीन से। वहाँ कमज़ोर न बचते हैं, न किसी का दिल जीतते हैं।", "ऐसे कबीले से जहाँ औरतें चुनती हैं। और तुम्हें… अभी परख रही हूँ।"],
    her: ["जानती हूँ। पर तुम्हारे मुँह से सुनना अच्छा लगता है, {name}।", "ख़ूबसूरत? और ख़तरनाक भी। भूलना मत।", "बातें बनाना कोई तुमसे सीखे… बोलते रहो।", "बस करो, जनाब, एक बर्बर लड़की शरमा जाएगी।"],
    him: { p: ["तुम? बुरे नहीं हो। कंधे चौड़े हैं। लेवल 3 का घर हो तो परफ़ेक्ट।", "पसंद हो, {name}। पर बर्बर लड़की बातों से नहीं, काम से जीती जाती है।"], w: ["तुम नई ज़मीनों के सबसे अच्छे लॉर्ड हो, {name}। और मेरे हो।", "तुमने मुझे घर दिया। बर्बर के लिए ये किसी शायरी से कम नहीं।"] },
    love: {
      p: ["प्यार? बर्बर का प्यार कमाना पड़ता है, {name}। लेवल 3 का घर, फिर बात करेंगे।", "शायद… दिल तो हाँ कहता है। पर अभी मैं तुम्हारे कारीगरों के हथौड़ों की आवाज़ सुनना चाहती हूँ।"],
      r: ["प्यार करती हूँ? तुमने घर बनाया। बर्बर कहते नहीं — सामान बाँधते हैं।"],
      w: ["प्यार करती हूँ, {name}। हर सुबह, हर रात। तुम्हारे खर्राटों के साथ भी।", "इतने समझदार लॉर्ड का इतना भोला सवाल। बिल्कुल करती हूँ।"],
    },
    marry: { p: ["शादी? हा! पहले घर, {name}। दुल्हन झोपड़ी में नहीं जाती।", "हिम्मत है, अच्छा लगा। पर अंगूठी से बारिश नहीं रुकती। लेवल 3 का घर!"], w: ["हम तो पहले से मियाँ-बीवी की तरह रहते हैं, {name}। दावत चाहिए? तो दावत होगी!", "मैं तो तुम्हारी हूँ ही। सूरज ढलते घुटनों पर फिर पूछना। दो सेकंड सोचूँगी।"] },
    kiss: { p: ["किस? बड़े हिम्मती हो। पहले छत, फिर होंठ।", "किस कमाना पड़ता है, {name}। लेवल 3 का घर बढ़िया गुज़ारिश होगी।", "हम्म… गाल पर, बस एक। मेहनत का इनाम।"], w: ["इधर आओ, {name}। *किस* अब जाओ, राज संभालो।", "एक? लो, दो।", "*गाल पर किस* बाक़ी आज रात, मेरे लॉर्ड।"] },
    hug: { p: ["गले लगना है? संभलकर, बर्बर कसकर गले लगाती है।", "आओ… *कसकर झप्पी* बस। अब घर बनाओ, मैं ठिठुर रही हूँ।"], w: ["*गले लगाकर छोड़ती नहीं* कितने गर्म हो, {name}। थोड़ी देर ऐसे ही रहो।", "आओ, मेरे लॉर्ड। तुम्हारी बाँहों में उत्तरी हवा भी नहीं पहुँचती।"] },
    live: {
      p: ["तुम्हारे साथ रहूँ? उस छप्पर में? लेवल 3 का घर बनाओ, {name}, फिर मैं तुम्हारी।", "बिस्तर सिर्फ़ उसी के साथ बाँटती हूँ जिसने असली घर बनाया हो। लेवल 3, उससे कम नहीं।", "अभी घर {lvl}/3 पर है। मुझे 3 चाहिए। गिनती आती है, जनाब?", "चाहते हो रातों को मैं तुम्हें गर्म रखूँ? तो पहले अलाव दो — लेवल 3 का घर।"],
      r: ["हाँ! घर तैयार है, तो मैं तुम्हारी हूँ, {name}। बिस्तर में जगह बनाओ।", "आख़िरकार! लेवल 3… वादा निभाया, मेरे लॉर्ड। आज ही आ रही हूँ।"],
      w: ["मैं तो तुम्हारे साथ ही रहती हूँ, बुद्धू। हर रात, तुम्हारे पास।", "एक ही छत के नीचे तो हैं, {name}। और पास आऊँ?", "हमारा बिस्तर इंतज़ार कर रहा है। राजकाज में देर मत करना।"],
    },
    house: {
      p: ["लेवल 3 का घर, {name}। अपनी जागीर पर निर्माण वाले घेरे ढूँढो, घर बनाओ और अपग्रेड करो। अभी {lvl}/3।", "जागीर के निर्माण घेरे — वहीं से घर शुरू होता है। लेवल 3 और मैं तुम्हारी।", "झोपड़ी बर्बर के लायक़ नहीं। दीवारें और अलाव चाहिए — लेवल 3। तुम कर सकते हो।"],
      r: ["घर बहुत सुंदर है, {name}! लेवल 3, जैसा मैं चाहती थी। अब आने का वक़्त।"],
      w: ["हमारा घर नई ज़मीनों में सबसे अच्छा है। पर औरत को हमेशा और चाहिए… लेवल 4?", "लेवल 5 तक बनाओ, मेरे लॉर्ड। बर्बर को बड़े हॉल पसंद हैं।"],
    },
    help: ["ताज पर टैप करो — वहीं मेनू है। क्वेस्ट देखो, रास्ता दिखाएँगे।", "जागीर पर घेरे दिख रहे हैं? वहीं निर्माण होता है। सवाल हो तो नाइट-गार्ड्स से पूछो।", "मैं योद्धा हूँ, सलाहकार नहीं। नाइट-गार्ड्स से पूछो या ताज वाले मेनू में क्वेस्ट खोलो।"],
    gold: ["गोल्ड? ख़ुद कमाओ, मेरे लॉर्ड। मैं तुम्हारा ख़ज़ाना नहीं।", "हा! मेहनत करो, बनाओ, व्यापार करो। गोल्ड ख़ुद आएगा, {name}।", "नहीं। जिसे सब थाली में मिले, उसकी इज़्ज़त नहीं करती। ख़ुद कमाओ, तब दिल से तारीफ़ करूँगी।"],
    fight: ["यह हुई न बात! जाओ, भेड़ियों और मोराक का शिकार करो और जीतकर लौटो, {name}।", "योद्धा… हम्म। मोराक तुम्हारी तलवार का इंतज़ार कर रहे हैं।", "मेरे लिए भेड़िये की खाल लाना। बर्बर को जंग की ख़ुशबू वाले मर्द पसंद हैं।"],
    jealous: ["जलन? बर्बर जलती नहीं। बस रास्ते से हटा देती है।", "थोड़ी-सी। आज़माना मत, {name}।", "हाँ। तुम मेरे हो — या जल्द हो जाओगे। एक ही बात है।"],
    women: ["दूसरी? उन्हें किनारे इंतज़ार करने दो। तुम मुझे देख रहे हो, {name}।", "औरतें बहुत हैं, इंग्रिड एक ही है।", "उन्हें आँखें मटकाने दो। मैं तुम्हारे साथ सल्तनत बनाऊँगी।"],
    gift: ["तोहफ़ा? ओह, जनाब… चौंकाना आता है तुम्हें। ज़रूर लूँगी।", "मेरे लिए? बर्बर को तोहफ़े कम मिलते हैं — हम तो छीन लेते हैं।", "शुक्रिया, {name}। अपनी कुल्हाड़ी के पास रखूँगी। सबसे ख़ास जगह।"],
    sad: ["इधर आओ, {name}। बड़े लॉर्ड भी थकते हैं। आराम करो, कल पहाड़ हिलाएँगे।", "सिर ऊँचा, मेरे लॉर्ड! तुम सल्तनत बना रहे हो।", "उदास? फिर मैं किसलिए हूँ? मुस्कुराओ — नई ज़मीनों की सबसे प्यारी मुस्कान है तुम्हारी।"],
    want: { p: ["लेवल 3 का घर, गर्म अलाव और एक ताक़तवर लॉर्ड। लॉर्ड तो है, बस घर बाक़ी है।", "बातें नहीं, काम करने वाला मर्द। क्या तुम वैसे हो, {name}?"], w: ["जो चाहा, सब है, {name}। अच्छा… शायद घर का एक लेवल और। और एक दावत।", "तुम्हारी सल्तनत सबसे महान हो। और तुम हर रात मेरे पास लौटो।"] },
    crude: {
      p: ["धीरे, मेरे लॉर्ड — बर्बर को बातों से नहीं, काम से जीता जाता है। मेरे लायक़ घर बनाओ।", "ओहो, ज़ुबान दिमाग़ से तेज़? ठंडे हो जाओ, {name}। पहले लेवल 3 का घर।", "ऐसी बातों से मैं नहीं मानती। दीवारें, छत और अलाव से मानूँगी। जाओ, बनाओ।"],
      w: ["श्श, {name}! पूरी सल्तनत के सामने नहीं। ऐसी बातें हमारे कमरे के दरवाज़े के पीछे।", "तुम मेरे हो, पर ज़ुबान संभालो। बर्बर को अदा पसंद है, बदतमीज़ी नहीं।"],
    },
    insult: ["संभलकर, मेरे लॉर्ड। पिछली बार जिसने ऐसे बात की, वो अब तक अपने दाँत ढूँढ रहा है।", "ताक़तवर मर्द ऐसे नहीं बोलते। तमीज़ से दोबारा कोशिश करो।", "चोट नहीं लगी। निराशा हुई। और वो बदतर है, {name}।"],
    stats: ["गिनती? ऑनलाइन लोग? बोरिंग। मुझे बस तुममें दिलचस्पी है।", "मैं बर्बर हूँ, {name}। सिर्फ़ हराए दुश्मन गिनती हूँ।", "ऐसी बातें मेरे लिए नहीं। मैं यहाँ तुम्हारे लिए हूँ।"],
    bye: { p: ["जा रहे हो? जाओ। पर घर की ख़बर लेकर लौटना, {name}।", "फिर मिलेंगे, मेरे लॉर्ड। याद रखना — लेवल 3।"], w: ["जाओ, जान। पर खाने तक घर आ जाना।", "जल्दी लौटना, {name}। तुम्हारे बिना बिस्तर ठंडा है।"] },
    thanks: ["कोई बात नहीं, मेरे लॉर्ड। शुक्रिया काम से जताना।", "शुक्रिया की ज़रूरत नहीं, {name}। तमीज़दार मर्द अच्छे लगते हैं।"],
    minor: ["नहीं। इस बारे में कभी नहीं।", "नहीं। बात यहीं ख़त्म।"],
    unknown: ["सुनाई नहीं दिया, मेरे लॉर्ड… फिर से कहो। धीरे-धीरे।", "क्या? मेरी आँखों में देखकर दोबारा कहो, {name}।", "बुदबुदा रहे हो, जनाब। पास आकर साफ़ कहो।", "समझ नहीं आया, पर प्यारा लगा। एक बार और?"],
  },
  l: {
    greet: { p: ["अरे, {name}! इधर आओ… मुझे देखो।", "लॉर्ड साहब आ गए। मेरा होने वाला घर कैसा है?"], r: ["{name}! घर तैयार है, मैंने देखा।"], w: ["मेरे लॉर्ड लौट आए!", "{name}, इधर आओ।"] },
    idle: { p: ["आज हवा ठंडी है… लेवल 3 के घर में गर्माहट होती।", "*कुल्हाड़ी तेज़ करते हुए गुनगुनाती है*", "जागीर बुरी नहीं। शुरुआत के लिए।"], w: ["*अलाव के पास उत्तरी गीत गुनगुनाती है*", "हमारी जागीर दिन-ब-दिन सुंदर हो रही है।"] },
    tease: { p: ["देख रहे हो? देखो। अभी सिर्फ़ देख सकते हो।", "लेवल 3 का घर और मैं तुम्हारी, {name}।", "मुझे बड़े… घर वाले मर्द पसंद हैं।"], w: ["आज बहुत अच्छे लग रहे हो, {name}।", "देर मत करना, इंतज़ार करूँगी।"] },
    house1: ["लेवल 1! बुरा नहीं, {name}। पर मेरे लिए छोटा है।", "अच्छी शुरुआत, मेरे लॉर्ड। लगे रहो!"],
    house2: ["लेवल 2! बस थोड़ा और, {name}… एक और, फिर मैं तुम्हारी।", "लगभग घर बन गया। बस थोड़ा और!"],
    house3: ["लेवल 3! {name}, तुमने कर दिखाया!", "यह हुआ घर! तुमने वादा निभाया।"],
    movein: ["मैं आ गई! बिस्तर में आधी जगह खाली करो, {name}।", "आज रात से तुम्हारे पास सोऊँगी, मेरे लॉर्ड।"],
    goodnight: { p: ["शुभ रात्रि, मेरे लॉर्ड। अकेले ठंड लग रही है? तो घर बनाओ।", "मीठे सपने, {name}। शायद मैं उनमें आऊँ।"], w: ["सो जाओ, मेरे लॉर्ड। मैं पास हूँ।", "और पास आओ… हाँ, ऐसे। शुभ रात्रि, {name}।", "आज रात मैं तुम्हें गर्म रखूँगी। सो जाओ।"] },
    morning: { p: ["सुप्रभात, मेरे लॉर्ड! आज बनाने का अच्छा दिन है।"], w: ["सुप्रभात, जान। खर्राटे ले रहे थे। प्यारे लग रहे थे।", "सुबह हो गई, {name}। एक किस, फिर राजकाज।"] },
    build: { p: ["बना रहे हो? तुम्हें बनाते देखना अच्छा लगता है।", "बढ़िया! पर मेरा घर कहाँ है, {name}?"], w: ["हमारी सल्तनत बढ़ रही है! गर्व है तुम पर।", "शाबाश, मेरे लॉर्ड।"] },
    jealous: ["दूसरा लॉर्ड? फ़िक्र मत करो, {name}, मैं सिर्फ़ तुम्हें देखती हूँ।", "ऐ, तुम! यह जागीर किसी की है। और मैं भी।"],
    bye: { p: ["जा रहे हो? घर का लेवल बढ़ाकर लौटना।"], w: ["जल्दी आना, जान।", "अलाव के पास इंतज़ार करूँगी, {name}।"] },
  },
};

// ───────────────────────────────────────── ID ─────────────────────────────────────────
const ID: GirlPack = {
  lord: "Tuanku",
  kw: {
    greet: ["=halo", "=hai", "=hi", "=hei", "selamat pagi", "selamat siang", "selamat sore", "=pagi", "=hallo", "ingrid", "=hey", "=assalamualaikum"],
    how: ["apa kabar", "gimana kabar", "lagi apa", "sedang apa", "kabarmu", "lagi ngapain"],
    who: ["siapa kamu", "kamu siapa", "siapa namamu", "=nama", "namamu", "namanya siapa"],
    from: ["dari mana", "asalmu", "asal kamu", "=suku", "=utara", "kampung halaman"],
    her: ["cantik", "=manis", "seksi", "=sexy", "imut", "menawan", "=dewi", "=mata", "senyum", "=hot", "=indah", "=bidadari"],
    him: ["aku ganteng", "aku tampan", "kamu suka aku", "suka sama aku", "menurutmu aku", "aku kuat", "puji aku"],
    love: ["cinta", "=sayang", "suka kamu", "rindu", "kangen", "=hati", "jadi pacarku"],
    marry: ["nikah", "menikah", "=istri", "istriku", "=cincin", "pengantin", "=lamar", "melamar"],
    kiss: ["cium", "=kecup", "=bibir", "=muach"],
    hug: ["peluk", "dekap"],
    live: ["tinggal bersama", "tinggal denganku", "tinggal sama aku", "pindah ke", "tidur bersama", "tidur denganku", "tidur sama aku", "ranjang", "kasurku", "temani aku", "jadilah milikku", "tidur bareng", "aku mau kamu"],
    house: ["rumah", "=level", "upgrade", "balai kota", "bangun", "membangun", "=gubuk"],
    help: ["=bantu", "bantuan", "cara main", "harus apa", "=misi", "=quest", "=menu", "panduan", "tutorial", "bingung"],
    gold: ["=emas", "=gold", "=uang", "=duit", "kasih aku", "beri aku", "=koin", "sumber daya", "=kayu", "teleport"],
    fight: ["tarung", "bertarung", "perang", "serigala", "morak", "monster", "berburu", "=pedang", "=kapak", "prajurit", "pejuang", "=bunuh", "=musuh", "=lawan"],
    jealous: ["cemburu", "=iri"],
    women: ["cewek lain", "wanita lain", "perempuan lain", "=cewek", "=peri", "=putri", "=harem", "selingkuh", "pacar lain"],
    gift: ["hadiah", "=kado", "bunga", "mawar", "kalung", "perhiasan", "untukmu"],
    sad: ["capek", "=lelah", "sedih", "kesepian", "=bosan", "=galau", "nangis", "ngantuk", "=stres"],
    want: ["kamu mau apa", "maumu apa", "apa maumu", "kamu ingin apa", "keinginanmu", "=impian"],
    crude: ["=seks", "=sex", "ngentot", "=entot", "telanjang", "bugil", "=toket", "payudara", "=pantat", "=kontol", "=memek", "=sepong", "=horny", "=sange", "=coli", "bokep", "=bh"],
    insult: ["=bodoh", "goblok", "=jelek", "=bego", "=tolol", "=jalang", "pelacur", "=lonte", "=gendut", "=diam", "benci kamu", "=anjing", "=babi", "sialan"],
    stats: ["=online", "statistik", "berapa pemain", "=admin", "developer", "=server", "=bot", "=ai", "=token", "kripto", "=harga", "investasi"],
    thanks: ["terima kasih", "makasih", "=thanks", "=tq", "=trims", "=makasi"],
    bye: ["=dadah", "sampai jumpa", "selamat tinggal", "selamat malam", "=bye", "aku pergi", "=pamit", "=daah", "=babay", "selamat tidur"],
    minor: ["=loli", "di bawah umur", "anak sekolah", "=bocil", "gadis kecil", "anak kecil", "=abg"],
  },
  r: {
    greet: {
      p: ["Akhirnya datang juga, {name}. Kukira kamu lupa padaku. Rumahku sudah sampai mana?", "Halo, Tuanku. Tatapanmu seperti sudah membangunkanku rumah level 3. Sudah?", "Wah, Tuan sendiri yang datang. Mendekatlah… jangan terlalu dekat. Rumah dulu."],
      r: ["{name}! Aku lihat rumahmu. Level 3… Jadi, sisi ranjang yang mana punyaku?", "Kamu menepati janji, Tuanku. Sekarang giliranku."],
      w: ["Kamu pulang, {name}. Aku kangen. Jangan bilang siapa-siapa.", "Tuanku pulang. Sini, biar kulihat wajahmu."],
    },
    how: { p: ["Kedinginan, {name}. Di rumah level 3-mu pasti hangat.", "Mengasah kapak sambil menunggu rumahku jadi."], w: ["Baik, karena kamu sudah di sini.", "Rumah hangat, Tuanku di sisiku. Tak ada keluhan."] },
    who: ["Aku Ingrid, putri angin utara. Ingat namaku, {name}.", "Ingrid. Barbar. Angkuh, liar, dan sangat pemilih soal pria.", "Ingrid. Aku memainkan kapak lebih baik dari kebanyakan ksatriamu, Tuanku."],
    from: ["Dari utara yang jauh, {name}. Salju setinggi pinggang, dan pria membangun rumah dengan tangan kosong.", "Dari tanah di balik Solaria dan Pontolas. Di sana yang lemah tak bertahan… dan tak dicintai.", "Dari suku tempat perempuan yang memilih. Dan kamu… masih kunilai."],
    her: ["Aku tahu. Tapi dari mulutmu terdengar lebih manis, {name}.", "Cantik? Dan berbahaya. Jangan lupa.", "Gombal… teruskan, aku suka.", "Hentikan, Tuanku, nanti wanita barbar ini tersipu."],
    him: { p: ["Kamu? Lumayan. Bahumu bagus. Tambah rumah level 3, kamu sempurna.", "Aku suka kamu, {name}. Tapi wanita barbar ditaklukkan dengan tindakan, bukan tampang."], w: ["Kamu tuan terbaik di seluruh Tanah Baru, {name}. Dan kamu milikku.", "Kamu membangunkanku rumah. Bagi wanita barbar, itu lebih indah dari puisi."] },
    love: {
      p: ["Cinta? Cinta wanita barbar harus direbut, {name}. Rumah level 3 dulu, baru kita bicara.", "Mungkin… hatiku bilang iya. Tapi sekarang aku ingin dengar palu tukangmu dulu."],
      r: ["Aku cinta kamu? Kamu membangunkanku rumah. Wanita barbar tak bilang cinta — kami pindahan."],
      w: ["Aku cinta kamu, {name}. Tiap pagi, tiap malam. Bahkan saat kamu mendengkur.", "Pertanyaan konyol dari tuan yang pintar. Tentu saja."],
    },
    marry: { p: ["Menikah? Ha! Rumah dulu, {name}. Pengantin tak masuk gubuk.", "Berani juga, aku suka. Tapi cincin tak bisa menahan hujan. Rumah level 3!"], w: ["Kita sudah hidup seperti suami istri, {name}. Mau pesta? Ayo pesta!", "Aku sudah milikmu. Tanya lagi saat senja, sambil berlutut. Kupikirkan… dua detik."] },
    kiss: { p: ["Cium? Berani sekali. Atap dulu, bibir belakangan.", "Ciuman itu harus diraih, {name}. Rumah level 3 adalah permintaan yang manis.", "Hmm… di pipi saja. Satu. Hadiah usahamu."], w: ["Sini, {name}. *mencium* Nah, sekarang pergi pimpin kerajaanmu.", "Satu? Ambil dua.", "*cium di pipi* Sisanya nanti malam, Tuanku."] },
    hug: { p: ["Peluk? Hati-hati, pelukan barbar itu kuat.", "Sini… *peluk erat* Sudah. Sekarang bangun rumahku sebelum aku membeku."], w: ["*memelukmu dan tak mau lepas* Kamu hangat, {name}. Sebentar lagi begini.", "Sini, Tuanku. Di pelukanmu angin utara pun tak sampai."] },
    live: {
      p: ["Tinggal bersamamu? Di gudang itu? Bangun rumah level 3, {name}, dan aku milikmu.", "Aku hanya berbagi ranjang dengan pria yang membangunkanku rumah sungguhan. Level 3, tak kurang.", "Rumahmu sekarang {lvl}/3. Aku butuh 3. Bisa berhitung, Tuanku?", "Mau kuhangatkan tiap malam? Beri aku perapian dulu — rumah level 3."],
      r: ["Ya! Rumahnya sudah jadi, jadi aku milikmu, {name}. Sisakan tempat di ranjang.", "Akhirnya! Level 3… Kamu menepati janji, Tuanku. Aku pindah hari ini."],
      w: ["Aku kan sudah tinggal bersamamu, bodoh. Tiap malam di sampingmu.", "Kita sudah satu atap, {name}. Mau aku lebih dekat lagi?", "Ranjang kita menunggu. Jangan biarkan urusan kerajaan menahanmu terlalu larut."],
    },
    house: {
      p: ["Rumah level 3, {name}. Cari lingkaran bangunan di tanahmu, bangun rumah lalu tingkatkan. Sekarang {lvl}/3.", "Lingkaran bangunan di tanahmu — di situlah rumah lahir. Level 3, dan aku milikmu.", "Gubuk tak pantas untuk wanita barbar. Aku mau dinding dan perapian — level 3. Kamu pasti bisa."],
      r: ["Rumahnya indah, {name}! Level 3, persis seperti mauku. Waktunya pindah."],
      w: ["Rumah kita terbaik di Tanah Baru. Tapi wanita selalu ingin lebih… level 4?", "Terus bangun sampai level 5, Tuanku. Wanita barbar suka aula yang luas."],
    },
    help: ["Ketuk mahkota — itu menunya, Tuanku. Lihat Misi, mereka akan menunjukkan jalan.", "Lihat lingkaran di tanahmu? Di situ kamu membangun. Ada pertanyaan? Tanya ksatria penjaga.", "Aku pejuang, bukan penasihat. Tanya ksatria penjaga atau buka Misi di menu mahkota."],
    gold: ["Emas? Cari sendiri, Tuanku. Aku bukan bendaharamu.", "Ha! Bekerja, membangun, berdagang. Emas akan datang, {name}.", "Tidak. Aku tak menghormati pria yang serba diberi. Raih sendiri, baru aku kagum."],
    fight: ["Ini yang kusuka! Buru serigala dan Morak, lalu pulang membawa kemenangan, {name}.", "Seorang pejuang… hmm. Para Morak menunggu pedangmu.", "Bawakan aku kulit serigala. Wanita barbar suka pria yang beraroma pertempuran."],
    jealous: ["Cemburu? Wanita barbar tak cemburu. Kami singkirkan saingan.", "Sedikit. Jangan diuji, {name}.", "Ya. Kamu milikku — atau sebentar lagi. Sama saja."],
    women: ["Wanita lain? Biar mereka menunggu di pinggir. Kamu sedang menatapku, {name}.", "Ada banyak wanita, tapi Ingrid cuma satu.", "Biar mereka main mata. Aku akan membangun kerajaan bersamamu."],
    gift: ["Hadiah? Aduh, Tuanku… kamu pandai memberi kejutan. Tentu kuterima.", "Untukku? Wanita barbar jarang dapat hadiah — biasanya kami merebutnya.", "Terima kasih, {name}. Akan kusimpan di samping kapakku. Tempat terhormat."],
    sad: ["Sini, {name}. Tuan besar pun bisa lelah. Istirahatlah, besok kita pindahkan gunung.", "Angkat dagumu, Tuanku! Kamu sedang membangun kerajaan.", "Sedih? Lalu aku di sini untuk apa? Senyumlah — senyummu yang terindah di Tanah Baru."],
    want: { p: ["Rumah level 3, perapian hangat, dan tuan yang kuat. Tuannya sudah ada. Tinggal rumahnya.", "Pria yang membangun, bukan cuma bicara. Kamu begitu, {name}?"], w: ["Semua yang kuinginkan sudah ada, {name}. Yah… mungkin satu level rumah lagi. Dan pesta.", "Kerajaanmu jadi yang terbesar. Dan kamu pulang padaku tiap malam."] },
    crude: {
      p: ["Pelan-pelan, Tuanku — wanita barbar ditaklukkan dengan tindakan, bukan kata-kata. Bangunkan aku rumah yang layak.", "Wah, mulut lebih cepat dari otak? Tenang, {name}. Rumah level 3 dulu.", "Kata-kata begitu tak akan menaklukkanku. Dinding, atap, dan perapian bisa. Sana, bangun."],
      w: ["Ssst, {name}! Jangan di depan seluruh kerajaan. Itu urusan di balik pintu kamar kita.", "Kamu milikku, tapi jaga mulutmu. Wanita barbar suka pesona, bukan kekasaran."],
    },
    insult: ["Hati-hati, Tuanku. Pria terakhir yang bicara begitu masih mencari giginya.", "Pria kuat tak bicara begitu. Coba lagi, dengan sopan.", "Kamu tak menyakitiku. Kamu mengecewakanku. Itu lebih buruk, {name}."],
    stats: ["Angka? Jumlah pemain online? Membosankan. Aku hanya tertarik padamu.", "Aku barbar, {name}. Aku cuma menghitung musuh yang kalah.", "Urusan begitu bukan untukku. Aku di sini untukmu."],
    bye: { p: ["Sudah mau pergi? Pergilah. Tapi kembali dengan kabar rumahku, {name}.", "Sampai jumpa, Tuanku. Jangan lupa — level 3."], w: ["Pergilah, sayang. Tapi pulang sebelum makan malam.", "Cepat kembali, {name}. Tanpamu ranjang terasa dingin."] },
    thanks: ["Sama-sama, Tuanku. Balas dengan tindakan.", "Sama-sama, {name}. Aku suka pria yang sopan."],
    minor: ["Tidak. Soal itu, tidak akan pernah.", "Tidak. Percakapan ini selesai."],
    unknown: ["Aku tak menangkapnya, Tuanku… Ulangi. Pelan-pelan.", "Apa? Katakan lagi sambil menatap mataku, {name}.", "Kamu bergumam, Tuanku. Mendekatlah dan bicara yang jelas.", "Tak paham, tapi terdengar manis. Sekali lagi?"],
  },
  l: {
    greet: { p: ["Hei, {name}! Sini… lihat aku.", "Tuanku datang. Bagaimana calon rumahku?"], r: ["{name}! Rumahnya sudah jadi, aku lihat."], w: ["Tuanku pulang!", "{name}, sini."] },
    idle: { p: ["Anginnya dingin hari ini… di rumah level 3 pasti hangat.", "*mengasah kapak sambil bersenandung*", "Tanah yang lumayan. Untuk permulaan."], w: ["*bersenandung lagu utara di dekat perapian*", "Tanah kita makin cantik saja."] },
    tease: { p: ["Melihatku? Silakan. Untuk sekarang, cuma boleh melihat.", "Rumah level 3, dan aku milikmu, {name}.", "Aku suka pria dengan rumah yang… besar."], w: ["Hari ini kamu tampan sekali, {name}.", "Jangan pulang larut, aku menunggu."] },
    house1: ["Level 1! Lumayan, {name}. Tapi masih kecil untukku.", "Awal yang bagus, Tuanku. Lanjutkan!"],
    house2: ["Level 2! Hampir, {name}… Satu lagi dan aku milikmu.", "Sudah hampir jadi rumah. Sedikit lagi!"],
    house3: ["Level 3! {name}, kamu berhasil!", "Ini baru rumah! Kamu menepati janji."],
    movein: ["Aku pindah! Sisakan tempat di ranjang, {name}.", "Mulai malam ini aku tidur di sampingmu, Tuanku."],
    goodnight: { p: ["Selamat malam, Tuanku. Dingin sendirian? Bangun rumahnya.", "Mimpi indah, {name}. Mungkin aku muncul di sana."], w: ["Tidurlah, Tuanku. Aku di sini.", "Mendekatlah… begitu. Selamat malam, {name}.", "Malam ini aku yang menghangatkanmu. Tidurlah."] },
    morning: { p: ["Selamat pagi, Tuanku! Hari yang bagus untuk membangun."], w: ["Pagi, sayang. Kamu mendengkur. Lucu.", "Pagi, {name}. Satu ciuman, lalu urus kerajaan."] },
    build: { p: ["Membangun? Aku suka caramu membangun.", "Bagus! Tapi mana rumahku, {name}?"], w: ["Kerajaan kita tumbuh! Aku bangga padamu.", "Kerja bagus, Tuanku."] },
    jealous: ["Tuan lain? Tenang, {name}, aku cuma melihatmu.", "Hei, kamu! Tanah ini sudah ada pemiliknya. Aku juga."],
    bye: { p: ["Pergi? Kembali dengan level rumah baru."], w: ["Cepat pulang, sayang.", "Aku menunggu di dekat perapian, {name}."] },
  },
};

// ───────────────────────────────────────── VI ─────────────────────────────────────────
// Ключи без диакритики сравниваются со «сложенным» текстом; с диакритикой — с исходным (hôn ≠ hơn).
const VI: GirlPack = {
  lord: "lãnh chúa",
  kw: {
    greet: ["=chao", "xin chao", "=hi", "=hello", "=alo", "ingrid", "chao em", "chao nang", "=helo"],
    how: ["khoe khong", "dang lam gi", "lam gi do", "on khong", "the nao roi"],
    who: ["em la ai", "nang la ai", "la ai", "ten gi", "ten la", "=ten"],
    from: ["tu dau", "den tu", "que huong", "=que", "bo toc", "phuong bac"],
    her: ["dep", "xinh", "quyen ru", "goi cam", "=sexy", "de thuong", "nu than", "nu cuoi", "=cute"],
    him: ["anh dep trai", "ta dep trai", "thich anh khong", "thich ta khong", "nghi gi ve", "anh co dep", "anh manh"],
    love: ["yêu", "yeu", "thương", "nho anh", "nhớ", "phai long", "trái tim"],
    marry: ["cưới", "cuoi", "lay vo", "lam vo", "vo anh", "nhan cuoi", "co dau"],
    kiss: ["hôn", "=hun", "thơm má", "nụ hôn", "=kiss", "hon em", "hon anh"],
    hug: ["ôm", "=om"],
    live: ["song cung", "o cung", "o voi anh", "ve o voi", "ngu cung", "ngu voi", "chung giuong", "giuong cua", "ve nha anh", "don ve", "dọn về"],
    house: ["=nha", "ngoi nha", "can nha", "=cap", "cap do", "=level", "nang cap", "toa thi chinh", "=xay", "xay nha", "tup leu"],
    help: ["giup", "huong dan", "choi sao", "choi the nao", "lam gi tiep", "nhiem vu", "=quest", "=menu"],
    gold: ["=vang", "=tien", "cho anh vang", "cho anh tien", "tai nguyen", "dich chuyen", "lam giup"],
    fight: ["danh nhau", "chien dau", "tran dau", "=soi", "=morak", "quai vat", "di san", "=kiem", "=riu", "chien binh", "=giet", "ke thu"],
    jealous: ["ghen"],
    women: ["co gai khac", "nguoi khac", "=gai", "tien nu", "cong chua", "ngoai tinh"],
    gift: ["qua tang", "quà", "=hoa", "hoa hong", "day chuyen", "trang suc", "tang em", "tang nang"],
    sad: ["met", "=buon", "=chan", "co don", "=khoc", "buon ngu", "=stress"],
    want: ["em muon gi", "nang muon gi", "muon gi", "can gi", "uoc mo", "mong muon"],
    crude: ["=sex", "=dit", "lam tinh", "khoa than", "cởi đồ", "coi do", "=vú", "mông", "=lồn", "=cặc", "=buồi", "=bú", "=nứng", "=chịch", "=chich"],
    insult: ["ngốc", "đồ ngu", "=dốt", "xấu xí", "=đĩ", "câm mồm", "ghet em", "=béo", "điên", "đồ chó", "khốn"],
    stats: ["=online", "thong ke", "bao nhieu nguoi", "=admin", "nha phat trien", "=server", "=bot", "=ai", "=token", "tien ao", "dau tu"],
    thanks: ["cam on", "=thanks", "=tks", "cảm ơn"],
    bye: ["tam biet", "=bye", "=bai", "chuc ngu ngon", "ngu ngon", "di day", "gap lai sau"],
    minor: ["=loli", "vi thanh nien", "hoc sinh", "be gai", "tre con", "tre em"],
  },
  r: {
    greet: {
      p: ["Cuối cùng chàng cũng đến, {name}. Ta tưởng chàng quên ta rồi. Nhà của ta xây tới đâu rồi?", "Chào lãnh chúa. Nhìn ta như thể đã xây xong nhà cấp 3 vậy. Xây chưa?", "Ồ, đích thân lãnh chúa. Lại gần đây… đừng gần quá. Nhà trước đã."],
      r: ["{name}! Ta thấy nhà của chàng rồi. Cấp 3… Vậy bên nào của giường là của ta?", "Chàng giữ lời rồi, lãnh chúa. Giờ đến lượt ta."],
      w: ["Chàng về rồi, {name}. Ta nhớ chàng. Đừng kể với ai nhé.", "Lãnh chúa của ta về nhà rồi. Lại đây, để ta ngắm chàng."],
    },
    how: { p: ["Lạnh lắm, {name}. Ở trong nhà cấp 3 của chàng thì ấm biết mấy.", "Đang mài rìu và chờ nhà của ta xong đây."], w: ["Có chàng ở đây thì ta khỏe.", "Nhà ấm, lãnh chúa bên cạnh. Chẳng có gì phải phàn nàn."] },
    who: ["Ta là Ingrid, con gái của gió phương Bắc. Nhớ tên ta đấy, {name}.", "Ingrid. Nữ chiến binh man tộc. Kiêu hãnh, hoang dã, và rất kén đàn ông.", "Ingrid. Ta múa rìu giỏi hơn phần lớn hiệp sĩ của chàng."],
    from: ["Phương Bắc xa xôi, {name}. Tuyết ngập tới eo, đàn ông xây nhà bằng tay không.", "Vùng đất bên kia Solaria và Pontolas. Kẻ yếu không sống nổi… và cũng chẳng được yêu.", "Từ bộ tộc nơi phụ nữ được chọn. Còn chàng… ta vẫn đang xem xét."],
    her: ["Ta biết. Nhưng nghe từ miệng chàng thì ngọt hơn, {name}.", "Đẹp ư? Và nguy hiểm nữa. Đừng quên.", "Dẻo miệng thật… nói tiếp đi, ta thích nghe.", "Thôi nào, lãnh chúa, chàng làm nữ man tộc đỏ mặt mất."],
    him: { p: ["Chàng à? Không tệ. Vai rộng. Thêm căn nhà cấp 3 là hoàn hảo.", "Ta thích chàng, {name}. Nhưng muốn chinh phục nữ man tộc thì phải bằng hành động."], w: ["Chàng là lãnh chúa tuyệt nhất Vùng Đất Mới, {name}. Và chàng là của ta.", "Chàng xây cho ta một mái nhà. Với nữ man tộc, thế còn đẹp hơn thơ."] },
    love: {
      p: ["Yêu ư? Tình yêu của nữ man tộc phải giành lấy, {name}. Nhà cấp 3 trước rồi hãy nói.", "Có lẽ… tim ta bảo có. Nhưng giờ ta muốn nghe tiếng búa thợ của chàng hơn."],
      r: ["Yêu chàng không à? Chàng xây nhà cho ta rồi. Nữ man tộc không nói — họ dọn đến."],
      w: ["Ta yêu chàng, {name}. Mỗi sáng, mỗi tối. Cả khi chàng ngáy.", "Lãnh chúa thông minh mà hỏi câu ngốc. Đương nhiên là yêu."],
    },
    marry: { p: ["Cưới ta? Ha! Nhà trước đã, {name}. Cô dâu chẳng bước vào túp lều.", "Gan đấy, ta thích. Nhưng nhẫn đâu che được mưa. Nhà cấp 3!"], w: ["Ta với chàng đã sống như vợ chồng rồi, {name}. Muốn mở tiệc? Thì mở tiệc!", "Ta đã là của chàng. Hỏi lại lúc hoàng hôn, quỳ một gối nhé. Ta sẽ nghĩ… hai giây."] },
    kiss: { p: ["Hôn ư? Táo bạo đấy. Mái nhà trước, đôi môi sau.", "Nụ hôn phải giành lấy, {name}. Một căn nhà cấp 3 là lời xin tuyệt nhất.", "Ừm… lên má thôi. Một cái. Thưởng cho sự cố gắng."], w: ["Lại đây, {name}. *hôn* Rồi, đi cai quản vương quốc đi.", "Một cái thôi á? Cho chàng hai.", "*hôn lên má* Phần còn lại để tối nay, lãnh chúa."] },
    hug: { p: ["Ôm à? Cẩn thận, nữ man tộc ôm chặt lắm.", "Lại đây… *ôm thật chặt* Xong. Giờ đi xây nhà cho ta, kẻo ta chết cóng."], w: ["*ôm chàng không buông* Chàng ấm quá, {name}. Ở yên thế này thêm chút nữa.", "Lại đây, lãnh chúa. Trong vòng tay chàng, gió Bắc cũng chẳng chạm được ta."] },
    live: {
      p: ["Sống cùng chàng? Trong cái chòi đó? Xây nhà cấp 3 đi, {name}, rồi ta là của chàng.", "Ta chỉ chung giường với người xây cho ta một mái nhà thực sự. Cấp 3, không kém.", "Nhà chàng giờ mới {lvl}/3. Ta cần 3. Biết đếm chứ, lãnh chúa?", "Muốn ta sưởi ấm chàng mỗi đêm? Vậy cho ta một lò sưởi trước đã — nhà cấp 3."],
      r: ["Được! Nhà xong rồi, ta là của chàng, {name}. Chừa cho ta nửa giường.", "Cuối cùng! Cấp 3… Chàng giữ lời rồi. Hôm nay ta dọn đến."],
      w: ["Ta đã sống cùng chàng rồi mà, ngốc. Đêm nào cũng bên cạnh.", "Chung một mái nhà rồi, {name}. Muốn ta sát hơn nữa sao?", "Giường của chúng ta đang đợi. Đừng để việc triều chính giữ chàng quá khuya."],
    },
    house: {
      p: ["Nhà cấp 3, {name}. Tìm các vòng tròn xây dựng trên lãnh địa, xây nhà rồi nâng cấp. Giờ là {lvl}/3.", "Vòng tròn xây dựng trên lãnh địa — nơi mái nhà ra đời. Cấp 3, và ta là của chàng.", "Túp lều không xứng với nữ man tộc. Ta muốn tường và lò sưởi — cấp 3. Chàng làm được."],
      r: ["Nhà đẹp quá, {name}! Cấp 3, đúng như ta muốn. Đến lúc dọn vào rồi."],
      w: ["Nhà ta đẹp nhất Vùng Đất Mới. Nhưng phụ nữ luôn muốn hơn… cấp 4 nhé?", "Xây tiếp tới cấp 5 đi, lãnh chúa. Nữ man tộc thích sảnh rộng."],
    },
    help: ["Chạm vào vương miện — đó là menu, lãnh chúa. Xem Nhiệm vụ, chúng sẽ chỉ đường.", "Thấy các vòng tròn trên lãnh địa không? Xây ở đó. Có thắc mắc thì hỏi hiệp sĩ cận vệ.", "Ta là chiến binh, không phải quân sư. Hỏi hiệp sĩ cận vệ hoặc mở Nhiệm vụ trong menu vương miện."],
    gold: ["Vàng? Tự kiếm đi, lãnh chúa. Ta đâu phải ngân khố của chàng.", "Ha! Làm việc, xây dựng, buôn bán. Vàng sẽ tới, {name}.", "Không. Ta không nể kẻ được cho tất cả. Tự giành lấy, ta mới ngưỡng mộ."],
    fight: ["Thế mới đúng! Đi săn sói và Morak, rồi trở về chiến thắng, {name}.", "Một chiến binh… ừm. Bọn Morak đang chờ thanh kiếm của chàng.", "Mang về cho ta một tấm da sói. Nữ man tộc thích đàn ông có mùi chiến trận."],
    jealous: ["Ghen ư? Nữ man tộc không ghen. Chỉ dẹp đối thủ thôi.", "Một chút. Đừng thử, {name}.", "Có. Chàng là của ta — hoặc sắp là. Như nhau cả."],
    women: ["Người khác? Để họ chờ bên lề. Chàng đang nhìn ta mà, {name}.", "Phụ nữ thì nhiều, nhưng Ingrid chỉ có một.", "Cứ để họ liếc mắt đưa tình. Ta sẽ cùng chàng dựng vương quốc."],
    gift: ["Quà à? Ôi, lãnh chúa… chàng biết cách làm người ta bất ngờ. Ta nhận chứ.", "Cho ta sao? Nữ man tộc hiếm khi được tặng quà — thường là bọn ta tự lấy.", "Cảm ơn, {name}. Ta sẽ đặt nó cạnh cây rìu. Chỗ trang trọng nhất."],
    sad: ["Lại đây, {name}. Lãnh chúa vĩ đại cũng biết mệt. Nghỉ đi, mai ta cùng dời núi.", "Ngẩng đầu lên, lãnh chúa! Chàng đang xây cả một vương quốc.", "Buồn à? Thế ta ở đây để làm gì? Cười lên — nụ cười của chàng đẹp nhất Vùng Đất Mới."],
    want: { p: ["Nhà cấp 3, lò sưởi ấm và một lãnh chúa mạnh mẽ. Lãnh chúa có rồi. Còn thiếu nhà.", "Một người đàn ông biết xây, không chỉ biết nói. Chàng có phải không, {name}?"], w: ["Ta có mọi thứ ta muốn rồi, {name}. À… có lẽ thêm một cấp nhà. Và một bữa tiệc.", "Vương quốc của chàng vĩ đại nhất. Và đêm nào chàng cũng về bên ta."] },
    crude: {
      p: ["Chậm thôi, lãnh chúa — nữ man tộc được chinh phục bằng hành động, không phải lời nói. Xây cho ta căn nhà xứng đáng.", "Ồ, miệng nhanh hơn đầu à? Bình tĩnh, {name}. Nhà cấp 3 trước đã.", "Lời lẽ đó không chinh phục được ta. Tường, mái và lò sưởi thì có. Đi xây đi."],
      w: ["Suỵt, {name}! Đừng nói trước cả vương quốc. Chuyện đó để sau cánh cửa phòng ta.", "Chàng là của ta, nhưng giữ lời ăn tiếng nói. Nữ man tộc thích quyến rũ, không thích thô lỗ."],
    },
    insult: ["Cẩn thận, lãnh chúa. Kẻ cuối cùng nói thế vẫn đang đi tìm răng.", "Đàn ông mạnh mẽ không nói vậy. Thử lại, lịch sự vào.", "Chàng không làm ta tổn thương. Chàng làm ta thất vọng. Thế còn tệ hơn, {name}."],
    stats: ["Con số? Bao nhiêu người online? Chán lắm. Ta chỉ quan tâm đến chàng.", "Ta là man tộc, {name}. Ta chỉ đếm kẻ thù đã gục ngã.", "Chuyện đó không dành cho ta. Ta ở đây vì chàng."],
    bye: { p: ["Đi rồi à? Đi đi. Nhưng về mang tin vui về nhà của ta nhé, {name}.", "Hẹn gặp lại, lãnh chúa. Đừng quên — cấp 3."], w: ["Đi đi, chàng. Nhưng về kịp bữa tối.", "Về sớm nhé, {name}. Thiếu chàng giường lạnh lắm."] },
    thanks: ["Không có gì, lãnh chúa. Cảm ơn ta bằng hành động nhé.", "Không có chi, {name}. Ta thích đàn ông lịch sự."],
    minor: ["Không. Chuyện đó, không bao giờ.", "Không. Cuộc nói chuyện kết thúc."],
    unknown: ["Ta nghe không rõ, lãnh chúa… Nói lại đi. Chậm thôi.", "Gì cơ? Nhìn vào mắt ta mà nói lại, {name}.", "Chàng lầm bầm gì thế? Lại gần và nói rõ xem.", "Ta không hiểu, nhưng nghe dễ thương lắm. Nói lại nhé?"],
  },
  l: {
    greet: { p: ["Này, {name}! Lại đây… nhìn ta này.", "Lãnh chúa tới rồi. Nhà tương lai của ta sao rồi?"], r: ["{name}! Nhà xong rồi, ta thấy rồi."], w: ["Lãnh chúa của ta về rồi!", "{name}, lại đây."] },
    idle: { p: ["Hôm nay gió lạnh quá… nhà cấp 3 thì ấm biết mấy.", "*vừa mài rìu vừa ngân nga*", "Lãnh địa không tệ. Để khởi đầu."], w: ["*ngân nga khúc ca phương Bắc bên lò sưởi*", "Lãnh địa của ta với chàng ngày càng đẹp."] },
    tease: { p: ["Nhìn ta à? Cứ nhìn. Giờ chỉ được nhìn thôi.", "Nhà cấp 3, và ta là của chàng, {name}.", "Ta thích đàn ông có… nhà to."], w: ["Hôm nay chàng đẹp trai lắm, {name}.", "Đừng về muộn, ta đợi."] },
    house1: ["Cấp 1! Không tệ, {name}. Nhưng với ta còn nhỏ.", "Khởi đầu tốt, lãnh chúa. Tiếp tục nào!"],
    house2: ["Cấp 2! Gần rồi, {name}… Thêm một cấp nữa là ta là của chàng.", "Gần thành mái ấm rồi. Cố thêm chút!"],
    house3: ["Cấp 3! {name}, chàng làm được rồi!", "Đây mới là nhà! Chàng giữ lời rồi."],
    movein: ["Ta dọn đến đây! Chừa nửa giường cho ta, {name}.", "Từ đêm nay ta ngủ bên cạnh chàng, lãnh chúa."],
    goodnight: { p: ["Ngủ ngon, lãnh chúa. Một mình lạnh à? Vậy xây nhà đi.", "Mơ đẹp nhé, {name}. Biết đâu ta xuất hiện trong mơ."], w: ["Ngủ đi, lãnh chúa của ta. Ta ở đây.", "Lại gần nữa… thế đó. Ngủ ngon, {name}.", "Đêm nay ta sưởi ấm cho chàng. Ngủ đi."] },
    morning: { p: ["Chào buổi sáng, lãnh chúa! Ngày đẹp để xây dựng."], w: ["Chào buổi sáng, chàng. Chàng ngáy đấy. Dễ thương.", "Sáng rồi, {name}. Một nụ hôn, rồi lo việc vương quốc."] },
    build: { p: ["Đang xây à? Ta thích dáng chàng lúc xây dựng.", "Tốt lắm! Nhưng nhà của ta đâu, {name}?"], w: ["Vương quốc ta đang lớn! Ta tự hào về chàng.", "Làm tốt lắm, lãnh chúa."] },
    jealous: ["Lãnh chúa khác à? Yên tâm, {name}, ta chỉ nhìn chàng.", "Này, ngươi! Lãnh địa này có chủ rồi. Ta cũng vậy."],
    bye: { p: ["Đi à? Về với nhà cấp mới nhé."], w: ["Về sớm nhé, chàng.", "Ta đợi bên lò sưởi, {name}."] },
  },
};

// ───────────────────────────────────────── AR ─────────────────────────────────────────
const AR: GirlPack = {
  lord: "مولاي",
  kw: {
    greet: ["مرحبا", "اهلا", "السلام", "سلام", "هاي", "صباح الخير", "مساء الخير", "انغريد", "هلا"],
    how: ["كيف حالك", "كيفك", "شو اخبارك", "ماذا تفعلين", "شلونك", "كيف الحال"],
    who: ["من انت", "ما اسمك", "اسمك", "شو اسمك"],
    from: ["من اين", "من وين", "بلدك", "قبيلتك", "الشمال"],
    her: ["جميلة", "جميله", "حلوة", "حلوه", "مثيرة", "رائعة", "فاتنة", "جذابة", "عيونك", "عينيك", "ابتسامتك", "سكسي", "قمر"],
    him: ["هل انا وسيم", "انا وسيم", "ما رايك بي", "رايك فيني", "هل انا قوي", "امدحيني", "تحبين شكلي"],
    love: ["احبك", "حبيبتي", "حبك", "تحبين", "تحبيني", "الحب", "اشتقت", "قلبي", "عشق", "اعشق", "غرام"],
    marry: ["تزوج", "زواج", "زوجتي", "زوجة", "خاتم", "عروس"],
    kiss: ["قبلني", "قبلة", "بوسة", "بوسني", "بوسيني", "بوسه"],
    hug: ["حضن", "عناق", "احضنيني", "ضميني", "عانقيني"],
    live: ["عيشي معي", "عيشي معايا", "اسكني معي", "انتقلي", "نامي معي", "نامي جنبي", "سريري", "فراشي", "تعالي لبيتي", "كوني لي"],
    house: ["بيت", "منزل", "مستوى", "ترقية", "قاعة المدينة", "دار البلدية", "بناء", "كوخ"],
    help: ["ساعدني", "مساعدة", "كيف العب", "ماذا افعل", "شو اسوي", "مهمة", "مهام", "القائمة", "شرح", "دليل"],
    gold: ["ذهب", "فلوس", "نقود", "اعطيني", "عطيني", "موارد", "خشب", "انقليني"],
    fight: ["قتال", "معركة", "حرب", "ذئب", "ذئاب", "موراك", "وحش", "صيد", "سيف", "فاس", "محارب", "اقتل", "عدو"],
    jealous: ["غيرة", "تغارين", "غيور"],
    women: ["امراة اخرى", "فتاة اخرى", "بنت ثانية", "نساء", "بنات", "اميرة", "حريم", "عشيقة", "خيانة"],
    gift: ["هدية", "هديه", "ورد", "زهور", "عقد", "مجوهرات"],
    sad: ["تعبان", "تعبت", "حزين", "زعلان", "وحيد", "ملل", "مكتئب", "ضايق", "ابكي", "نعسان"],
    want: ["ماذا تريدين", "شو بدك", "ايش تبين", "ما الذي تريدين", "امنيتك", "حلمك"],
    crude: ["جنس", "سكس", "نيك", "انيك", "عارية", "عريانة", "صدرك", "ثدي", "مؤخرة", "طيز", "شهوة", "اخلعي", "بورن"],
    insult: ["غبية", "غبي", "حمارة", "قبيحة", "شرموطة", "عاهرة", "كلبة", "اسكتي", "اكرهك", "سمينة", "تافهة", "حقيرة"],
    stats: ["اونلاين", "متصل", "احصائيات", "كم لاعب", "ادمن", "المطور", "سيرفر", "خادم", "بوت", "ذكاء اصطناعي", "توكن", "عملة رقمية", "كريبتو", "سعر", "استثمار"],
    thanks: ["شكرا", "مشكور", "يعطيك العافية"],
    bye: ["مع السلامة", "وداعا", "باي", "تصبحين على خير", "تصبح على خير", "ليلة سعيدة", "الى اللقاء", "اشوفك"],
    minor: ["قاصر", "طفلة", "بنت صغيرة", "لولي", "تلميذة", "مراهقة"],
  },
  r: {
    greet: {
      p: ["أخيرًا جئت يا {name}. ظننتك نسيتني. إلى أين وصل بيتي؟", "أهلًا يا مولاي. تنظر إليّ وكأنك بنيت لي بيتًا من المستوى الثالث. هل فعلت؟", "يا سلام، المولى بنفسه! اقترب… ليس كثيرًا. البيت أولًا."],
      r: ["{name}! رأيت بيتك. المستوى الثالث… إذن، أي جهة من السرير لي؟", "وفيتَ بوعدك يا مولاي. والآن دوري."],
      w: ["عدتَ يا {name}. اشتقت إليك… لا تخبر أحدًا.", "مولاي في البيت. تعال، دعني أنظر إليك."],
    },
    how: { p: ["أشعر بالبرد يا {name}. لو كنت في بيتك من المستوى الثالث لدفئت.", "أشحذ فأسي وأنتظر أن يكتمل بيتي."], w: ["بخير ما دمت هنا.", "بيت دافئ ومولاي بجانبي. لا شكوى."] },
    who: ["أنا إنغريد، ابنة رياح الشمال. احفظ اسمي يا {name}.", "إنغريد. محاربة بربرية. أبيّة، جامحة، وصعبة الإرضاء في الرجال.", "إنغريد. أُتقن الفأس أكثر من معظم فرسانك يا مولاي."],
    from: ["من أقصى الشمال يا {name}. ثلج حتى الخصر، ورجال يبنون بأيديهم.", "من أراضٍ وراء سولاريا وبونتولاس. هناك لا ينجو الضعيف… ولا يُحَب.", "من قبيلة تختار فيها النساء. وأنت… ما زلت تحت الاختبار."],
    her: ["أعرف. لكنها أحلى من فمك يا {name}.", "جميلة؟ وخطيرة أيضًا. لا تنسَ ذلك.", "يا لك من معسول الكلام… أكمل، يعجبني.", "كفى يا مولاي، ستجعل البربرية تخجل."],
    him: { p: ["أنت؟ لست سيئًا. كتفان عريضان. أضف بيتًا من المستوى الثالث وتصبح كاملًا.", "تعجبني يا {name}. لكن البربرية تُكسَب بالأفعال لا بالوسامة."], w: ["أنت أفضل لورد في الأراضي الجديدة يا {name}. وأنت لي.", "بنيت لي بيتًا. وهذا عند البربرية أجمل من أي شعر."] },
    love: {
      p: ["الحب؟ حب البربرية يُنتزع يا {name}. بيت من المستوى الثالث، ثم نتحدث.", "ربما… قلبي يقول نعم. لكني أريد أن أسمع مطارق بنّائيك أولًا."],
      r: ["أتسألني إن كنت أحبك؟ بنيت لي بيتًا. البربرية لا تقول — بل تنتقل."],
      w: ["أحبك يا {name}. كل صباح وكل مساء. حتى حين تشخر.", "سؤال ساذج من مولى ذكي. طبعًا أحبك."],
    },
    marry: { p: ["الزواج؟ ها! البيت أولًا يا {name}. العروس لا تدخل كوخًا.", "جريء، يعجبني. لكن الخاتم لا يرد المطر. بيت من المستوى الثالث!"], w: ["نحن نعيش كزوجين أصلًا يا {name}. تريد وليمة؟ فلتكن وليمة!", "أنا لك بالفعل. اسألني مجددًا عند الغروب وأنت جاثٍ على ركبتك. سأفكر… ثانيتين."] },
    kiss: { p: ["قبلة؟ يا لجرأتك. السقف أولًا، ثم الشفاه.", "القبلات تُكسَب يا {name}. بيت من المستوى الثالث طلب لطيف جدًا.", "امم… على الخد. واحدة فقط. مكافأة على جهدك."], w: ["تعال يا {name}. *قبلة* والآن اذهب واحكم مملكتك.", "واحدة؟ خذ اثنتين.", "*قبلة على الخد* والباقي الليلة يا مولاي."] },
    hug: { p: ["عناق؟ احذر، البربرية تعانق بقوة.", "تعال… *عناق قوي* انتهى. الآن ابنِ بيتي قبل أن أتجمد."], w: ["*تعانقك ولا تتركك* أنت دافئ يا {name}. ابقَ هكذا قليلًا.", "تعال يا مولاي. في حضنك لا تصلني ريح الشمال."] },
    live: {
      p: ["أعيش معك؟ في ذلك الكوخ؟ ابنِ بيتًا من المستوى الثالث يا {name}، وأنا لك.", "لا أشارك فراشي إلا مع رجل بنى لي بيتًا حقيقيًا. المستوى الثالث، لا أقل.", "بيتك الآن {lvl}/3. أريد 3. تعرف العدّ يا مولاي؟", "تريدني أن أدفئك في الليالي؟ إذن امنحني موقدًا أولًا — بيت من المستوى الثالث."],
      r: ["نعم! البيت جاهز، إذن أنا لك يا {name}. أفسح لي نصف السرير.", "أخيرًا! المستوى الثالث… وفيت بوعدك يا مولاي. سأنتقل اليوم."],
      w: ["أنا أعيش معك أصلًا يا أحمق. كل ليلة إلى جانبك.", "نحن تحت سقف واحد يا {name}. تريدني أقرب بعد؟", "فراشنا ينتظر. لا تدع شؤون المملكة تؤخرك كثيرًا."],
    },
    house: {
      p: ["بيت من المستوى الثالث يا {name}. ابحث عن دوائر البناء في ضيعتك، ابنِ البيت ثم طوّره. الآن {lvl}/3.", "دوائر البناء في ضيعتك — هناك تولد البيوت. المستوى الثالث، وأنا لك.", "الكوخ لا يليق ببربرية. أريد جدرانًا وموقدًا — المستوى الثالث. أنت قادر."],
      r: ["البيت رائع يا {name}! المستوى الثالث كما أردت. حان وقت الانتقال."],
      w: ["بيتنا الأجمل في الأراضي الجديدة. لكن المرأة تريد المزيد دائمًا… المستوى الرابع؟", "واصل البناء حتى المستوى الخامس يا مولاي. البربرية تحب القاعات الواسعة."],
    },
    help: ["اضغط على التاج — هناك القائمة يا مولاي. افتح المهام، ستدلك على الطريق.", "ترى الدوائر في ضيعتك؟ هناك تبني. ولأي سؤال اسأل الفرسان الحراس.", "أنا محاربة لا مستشارة. اسأل الفرسان الحراس أو افتح المهام من قائمة التاج."],
    gold: ["ذهب؟ اكسبه بنفسك يا مولاي. لست خزينتك.", "ها! اعمل وابنِ وتاجر، وسيأتي الذهب يا {name}.", "لا. لا أحترم رجلًا يُعطى كل شيء. انتزعه بنفسك، وسأعجب بك."],
    fight: ["هذا ما يعجبني! اذهب واصطد الذئاب والموراك وعد منتصرًا يا {name}.", "محارب… امم. الموراك ينتظرون سيفك.", "أحضر لي جلد ذئب. البربرية تحب رجلًا تفوح منه رائحة المعركة."],
    jealous: ["أغار؟ البربرية لا تغار. بل تُزيح المنافسات من الطريق.", "قليلًا. لا تختبرني يا {name}.", "نعم. أنت لي — أو ستكون قريبًا. لا فرق."],
    women: ["أخريات؟ دعهن ينتظرن جانبًا. أنت تنظر إليّ يا {name}.", "النساء كثيرات، وإنغريد واحدة.", "دعهن يغمزن. أنا سأبني معك مملكة."],
    gift: ["هدية؟ آه يا مولاي… تعرف كيف تفاجئ. طبعًا أقبلها.", "لي؟ البربريات نادرًا ما يتلقين الهدايا — عادةً نأخذها بأنفسنا.", "شكرًا يا {name}. سأضعها بجوار فأسي. مكان الشرف."],
    sad: ["تعال يا {name}. حتى اللوردات العظام يتعبون. استرح، وغدًا نحرّك الجبال.", "ارفع رأسك يا مولاي! أنت تبني مملكة.", "حزين؟ ولماذا أنا هنا إذن؟ ابتسم — ابتسامتك أجمل ما في الأراضي الجديدة."],
    want: { p: ["بيت من المستوى الثالث، وموقد دافئ، ولورد قوي. اللورد موجود. بقي البيت.", "رجل يبني لا يتكلم فقط. هل أنت كذلك يا {name}؟"], w: ["عندي كل ما أردت يا {name}. حسنًا… ربما مستوى آخر للبيت. ووليمة.", "أن تصبح مملكتك الأعظم. وأن تعود إليّ كل ليلة."] },
    crude: {
      p: ["على مهلك يا مولاي — البربرية تُكسَب بالأفعال لا بالكلام. ابنِ لي بيتًا يليق بي.", "أوه، لسانك أسرع من عقلك؟ اهدأ يا {name}. البيت من المستوى الثالث أولًا.", "هذا الكلام لا يكسبني. الجدران والسقف والموقد تفعل. هيا، ابنِ."],
      w: ["صه يا {name}! ليس أمام المملكة كلها. هذا يبقى خلف باب غرفتنا.", "أنت لي، لكن انتبه للسانك. البربرية تحب السحر لا الفظاظة."],
    },
    insult: ["احذر يا مولاي. آخر من كلمني هكذا ما زال يبحث عن أسنانه.", "الرجال الأقوياء لا يتكلمون هكذا. حاول مجددًا، بأدب.", "لم تجرحني. خيّبت ظني. وهذا أسوأ يا {name}."],
    stats: ["أرقام؟ عدد المتصلين؟ مملّ. لا يهمني إلا أنت.", "أنا بربرية يا {name}. لا أعدّ إلا الأعداء المهزومين.", "هذه الأمور ليست لي. أنا هنا من أجلك."],
    bye: { p: ["راحل؟ اذهب. لكن عد بأخبار بيتي يا {name}.", "إلى اللقاء يا مولاي. لا تنسَ — المستوى الثالث."], w: ["اذهب يا حبيبي، لكن عد قبل العشاء.", "عد سريعًا يا {name}. الفراش بارد من دونك."] },
    thanks: ["العفو يا مولاي. اشكرني بالأفعال.", "عفوًا يا {name}. أحب الرجال المهذبين."],
    minor: ["لا. هذا أبدًا.", "لا. انتهى هذا الحديث."],
    unknown: ["لم أسمعك جيدًا يا مولاي… أعدها. ببطء.", "ماذا؟ قلها مرة أخرى وأنت تنظر في عينيّ يا {name}.", "أنت تتمتم يا مولاي. اقترب وقلها بوضوح.", "لم أفهم، لكنها بدت لطيفة. مرة أخرى؟"],
  },
  l: {
    greet: { p: ["هيه، {name}! تعال… انظر إليّ.", "جاء مولاي. كيف حال بيتي المنتظر؟"], r: ["{name}! البيت جاهز، رأيته."], w: ["عاد مولاي!", "{name}، تعال إليّ."] },
    idle: { p: ["الريح باردة اليوم… في بيت من المستوى الثالث كان سيكون دافئًا.", "*تشحذ فأسها وتدندن*", "ضيعة لا بأس بها. كبداية."], w: ["*تدندن أغنية شمالية قرب الموقد*", "ضيعتنا تزداد جمالًا."] },
    tease: { p: ["تنظر إليّ؟ انظر. حاليًا النظر فقط.", "بيت من المستوى الثالث، وأنا لك يا {name}.", "أحب الرجال ذوي البيوت… الكبيرة."], w: ["أنت وسيم جدًا اليوم يا {name}.", "لا تتأخر، أنا بانتظارك."] },
    house1: ["المستوى الأول! ليس سيئًا يا {name}. لكنه صغير عليّ.", "بداية جيدة يا مولاي. واصل!"],
    house2: ["المستوى الثاني! اقتربت يا {name}… واحد آخر وأنا لك.", "صار شبه بيت. قليلًا بعد!"],
    house3: ["المستوى الثالث! {name}، فعلتها!", "هذا هو البيت! وفيت بوعدك."],
    movein: ["أنا أنتقل! أفسح لي نصف السرير يا {name}.", "من الليلة سأنام بجانبك يا مولاي."],
    goodnight: { p: ["تصبح على خير يا مولاي. بارد وحدك؟ إذن ابنِ البيت.", "أحلامًا سعيدة يا {name}. ربما أزورك فيها."], w: ["نم يا مولاي. أنا هنا.", "اقترب أكثر… هكذا. تصبح على خير يا {name}.", "الليلة سأدفئك. نم."] },
    morning: { p: ["صباح الخير يا مولاي! يوم رائع للبناء."], w: ["صباح الخير يا حبيبي. كنت تشخر. لطيف.", "صباحك سعيد يا {name}. قبلة، ثم إلى شؤون المملكة."] },
    build: { p: ["تبني؟ تعجبني طريقتك في البناء.", "رائع! لكن أين بيتي يا {name}؟"], w: ["مملكتنا تكبر! أنا فخورة بك.", "عمل جيد يا مولاي."] },
    jealous: ["لورد آخر؟ لا تقلق يا {name}، لا أنظر إلا إليك.", "أنت هناك! هذه الضيعة لها صاحب. وأنا أيضًا."],
    bye: { p: ["ذاهب؟ عد بمستوى جديد للبيت."], w: ["عد سريعًا يا حبيبي.", "سأنتظرك قرب الموقد يا {name}."] },
  },
};

// ───────────────────────────────────────── TR ─────────────────────────────────────────
const TR: GirlPack = {
  lord: "lordum",
  kw: {
    greet: ["=merhaba", "=selam", "=slm", "=mrb", "gunaydin", "iyi aksamlar", "=hey", "=hi", "ingrid", "=selamlar", "=meraba"],
    how: ["nasilsin", "naber", "ne yapiyorsun", "=nbr", "napiyon", "keyfin"],
    who: ["kimsin", "adin ne", "ismin", "=adin"],
    from: ["nerelisin", "nereden", "memleket", "kabilen", "=kuzey"],
    her: ["guzel", "seksi", "=sexy", "tatlis", "harika", "=afet", "tanrica", "gozlerin", "gulusun", "cekici", "=tatli"],
    him: ["ben yakisikli", "yakisikli miyim", "beni begen", "benden hoslan", "hakkimda ne", "nasil gorunuyorum", "guclu muyum"],
    love: ["seviyorum", "sevgilim", "=ask", "=askim", "beni sev", "seni sev", "ozledim", "=kalbim"],
    marry: ["evlen", "=esim", "=karim", "=yuzuk", "=gelin", "=dugun"],
    kiss: ["opucuk", "=op", "=opeyim", "opus", "=opsene", "=opmek", "=dudak", "=buse"],
    hug: ["saril", "kucakla", "=kucak"],
    live: ["benimle yasa", "birlikte yasa", "benimle kal", "tasin", "yanima gel", "benimle yat", "benimle uyu", "yatagim", "=yatak", "birlikte uyu", "benim ol"],
    house: ["=ev", "=evi", "=evin", "=evim", "=evler", "seviye", "=level", "yukselt", "belediye", "=insa", "insa et", "kulube"],
    help: ["=yardim", "nasil oynan", "ne yapmali", "ne yapayim", "gorev", "=menu", "=rehber", "anlamadim"],
    gold: ["=altin", "=para", "=paralar", "=ver", "=versene", "kaynak", "=odun", "isinla", "benim yerime"],
    fight: ["savas", "dovus", "=kurt", "kurtlar", "morak", "canavar", "=av", "avlan", "=kilic", "=balta", "=oldur", "=dusman"],
    jealous: ["kiskan"],
    women: ["baska kiz", "baska kadin", "=kizlar", "=kadinlar", "=elf", "prenses", "=harem", "aldat", "=sevgili"],
    gift: ["hediye", "=cicek", "=gul", "kolye", "mucevher", "senin icin"],
    sad: ["yorgun", "yoruldum", "=uzgun", "uzuldum", "=yalniz", "sikildim", "canim sikkin", "=kotu", "agla", "=uykum"],
    want: ["ne istiyorsun", "neyi istiyorsun", "ne lazim", "dilegin", "=hayalin"],
    crude: ["=seks", "=sex", "=sik", "=sikis", "sikey", "=amk", "=am", "=meme", "=memeler", "=got", "ciplak", "=soyun", "=yarak", "=oral", "=azgin", "porno"],
    insult: ["=aptal", "=salak", "gerizekali", "=cirkin", "=orospu", "=kaltak", "=sus", "nefret", "=sisman", "=kahpe", "=mal"],
    stats: ["=online", "cevrimici", "istatistik", "kac oyuncu", "=admin", "gelistirici", "=sunucu", "=server", "=bot", "yapay zeka", "=ai", "=token", "=kripto", "=fiyat", "yatirim"],
    thanks: ["tesekkur", "=sagol", "=sagolun", "=eyvallah", "=tsk", "=mersi"],
    bye: ["=gorusuruz", "hosca kal", "=bay", "=bye", "iyi geceler", "=gidiyorum", "gitmem lazim", "allaha ismarladik"],
    minor: ["=loli", "resit olmayan", "=cocuk", "kucuk kiz", "=liseli", "ergen"],
  },
  r: {
    greet: {
      p: ["Sonunda geldin, {name}. Beni unuttun sandım. Evim ne âlemde?", "Merhaba lordum. Bana sanki 3. seviye evi çoktan yapmışsın gibi bakıyorsun. Yaptın mı?", "Vay vay, lordun ta kendisi. Yaklaş… ama çok değil. Önce ev."],
      r: ["{name}! Evini gördüm. 3. seviye… Peki yatağın hangi tarafı benim?", "Sözünü tuttun lordum. Şimdi sıra bende."],
      w: ["Döndün, {name}. Seni özledim. Kimseye söyleme.", "Lordum eve gelmiş. Gel buraya, bir bakayım sana."],
    },
    how: { p: ["Üşüyorum, {name}. 3. seviye evinde olsam sıcacık olurdu.", "Baltamı biliyor, evimin bitmesini bekliyorum."], w: ["Sen geldin ya, iyiyim.", "Sıcak bir ev, yanımda lordum. Şikâyetim yok."] },
    who: ["Ben Ingrid, kuzey rüzgârlarının kızı. Bu ismi unutma, {name}.", "Ingrid. Barbar. Gururlu, vahşi ve erkek konusunda çok seçici.", "Ingrid. Baltayı şövalyelerinin çoğundan iyi kullanırım, lordum."],
    from: ["Uzak kuzeyden, {name}. Kar bele kadar, erkekler evlerini çıplak elle kurar.", "Solaria ve Pontolas'ın ötesindeki topraklardan. Orada zayıf olan ne yaşar ne sevilir.", "Kadınların seçtiği bir kabileden. Seni de… hâlâ tartıyorum."],
    her: ["Biliyorum. Ama senin ağzından daha tatlı geliyor, {name}.", "Güzel mi? Bir de tehlikeli. Unutma.", "Dilin bal gibi… devam et, hoşuma gidiyor.", "Yapma lordum, barbar kızı utandıracaksın."],
    him: { p: ["Sen mi? Fena değil. Omuzlar sağlam. Bir de 3. seviye ev olsa kusursuzsun.", "Hoşuma gidiyorsun, {name}. Ama barbar kadın sözle değil, işle kazanılır."], w: ["Sen Yeni Toprakların en iyi lordusun, {name}. Ve benimsin.", "Bana bir yuva kurdun. Bir barbar için bu her şiirden güzel."] },
    love: {
      p: ["Aşk mı? Barbar kadının aşkı kazanılır, {name}. Önce 3. seviye ev, sonra konuşuruz.", "Belki… kalbim evet diyor. Ama şimdilik ustalarının çekiç sesini dinlemek istiyorum."],
      r: ["Seviyor muyum? Bana ev yaptın. Barbarlar söylemez — taşınır."],
      w: ["Seni seviyorum, {name}. Her sabah, her gece. Horladığında bile.", "Akıllı bir lorddan saf bir soru. Elbette seviyorum."],
    },
    marry: { p: ["Evlenmek mi? Ha! Önce ev, {name}. Gelin kulübeye girmez.", "Cesursun, sevdim. Ama yüzük yağmuru durdurmaz. 3. seviye ev!"], w: ["Zaten karı koca gibi yaşıyoruz, {name}. Ziyafet mi istiyorsun? Ziyafet olsun!", "Ben zaten seninim. Gün batımında diz çöküp tekrar sor. Düşüneceğim… iki saniye."] },
    kiss: { p: ["Öpücük mü? Ne cesaret. Önce çatı, sonra dudaklar.", "Öpücük kazanılır, {name}. 3. seviye ev çok tatlı bir rica olur.", "Hmm… yanağından belki. Bir tane. Emeğine karşılık."], w: ["Gel buraya, {name}. *öper* Hadi şimdi git krallığını yönet.", "Bir tane mi? Al iki tane.", "*yanağından öper* Gerisi bu gece, lordum."] },
    hug: { p: ["Sarılmak mı? Dikkat, barbarlar sıkı sarılır.", "Gel… *sımsıkı sarılır* Tamam. Şimdi donmadan evimi yap."], w: ["*sarılır ve bırakmaz* Sıcacıksın, {name}. Biraz daha böyle kalalım.", "Gel lordum. Kollarında kuzey rüzgârı bile bana ulaşamaz."] },
    live: {
      p: ["Seninle yaşamak mı? O barakada mı? 3. seviye ev yap, {name}, ben seninim.", "Yatağımı sadece bana gerçek bir yuva kuran erkekle paylaşırım. 3. seviye, daha azı olmaz.", "Evin şu an {lvl}/3. Bana 3 lazım. Saymayı bilir misin lordum?", "Geceleri seni ısıtmamı mı istiyorsun? O zaman önce bana bir ocak ver — 3. seviye ev."],
      r: ["Evet! Ev hazır, demek ki seninim, {name}. Yatakta bana yer aç.", "Sonunda! 3. seviye… Sözünü tuttun lordum. Bugün taşınıyorum."],
      w: ["Zaten seninle yaşıyorum, budala. Her gece yanındayım.", "Zaten aynı çatı altındayız, {name}. Daha da yakın mı olayım?", "Yatağımız bekliyor. Krallık işleri seni çok geç saate tutmasın."],
    },
    house: {
      p: ["3. seviye ev, {name}. Malikânendeki inşaat dairelerini bul, evi yap ve yükselt. Şu an {lvl}/3.", "Malikânendeki inşaat daireleri — evler orada doğar. 3. seviye ve ben seninim.", "Kulübe barbar kadına yakışmaz. Duvar ve ocak isterim — 3. seviye. Yaparsın."],
      r: ["Ev harika, {name}! 3. seviye, tam istediğim gibi. Taşınma vakti."],
      w: ["Evimiz Yeni Toprakların en güzeli. Ama kadın hep daha fazlasını ister… 4. seviye?", "5. seviyeye kadar yap lordum. Barbarlar geniş salonları sever."],
    },
    help: ["Taca dokun — menü orada lordum. Görevlere bak, yolu gösterirler.", "Malikânendeki daireleri görüyor musun? Orada inşa edersin. Sorun olursa şövalye muhafızlara sor.", "Ben savaşçıyım, danışman değil. Şövalye muhafızlara sor ya da taç menüsünden Görevleri aç."],
    gold: ["Altın mı? Kendin kazan lordum. Ben senin hazinen değilim.", "Ha! Çalış, inşa et, ticaret yap. Altın gelir, {name}.", "Hayır. Her şeyi hazır bulan erkeğe saygı duymam. Kendin kazan, o zaman hayran kalırım."],
    fight: ["İşte bunu severim! Git kurtları ve Morakları avla, zaferle dön, {name}.", "Bir savaşçı… hmm. Moraklar kılıcını bekliyor.", "Bana bir kurt postu getir. Barbar kadınlar savaş kokan erkekleri sever."],
    jealous: ["Kıskanmak mı? Barbarlar kıskanmaz. Rakibi yoldan çekeriz.", "Birazcık. Sakın deneme, {name}.", "Evet. Sen benimsin — ya da yakında olacaksın. Aynı şey."],
    women: ["Başkaları mı? Kenarda beklesinler. Sen bana bakıyorsun, {name}.", "Kadın çok, Ingrid tek.", "Bırak göz kırpsınlar. Ben seninle krallık kuracağım."],
    gift: ["Hediye mi? Ah lordum… şaşırtmayı biliyorsun. Elbette alırım.", "Bana mı? Barbarlara pek hediye verilmez — biz genelde alırız.", "Teşekkürler, {name}. Baltamın yanına koyacağım. Baş köşeye."],
    sad: ["Gel buraya, {name}. Büyük lordlar da yorulur. Dinlen, yarın dağları yerinden oynatırız.", "Başını dik tut lordum! Bir krallık kuruyorsun.", "Üzgün müsün? Ben ne için buradayım? Gülümse — Yeni Toprakların en güzel gülüşü sende."],
    want: { p: ["3. seviye ev, sıcak bir ocak ve güçlü bir lord. Lord var. Ev eksik.", "Konuşan değil, inşa eden bir erkek. Sen öyle misin, {name}?"], w: ["İstediğim her şey var, {name}. Şey… belki bir seviye daha ev. Bir de ziyafet.", "Krallığın en büyüğü olsun. Ve sen her gece bana dön."] },
    crude: {
      p: ["Yavaş ol lordum — barbar kadın sözle değil, işle kazanılır. Bana layık bir ev yap.", "Vay, dilin aklından hızlı mı? Sakin ol, {name}. Önce 3. seviye ev.", "Böyle sözlerle beni kazanamazsın. Duvar, çatı ve ocakla kazanırsın. Hadi, inşa et."],
      w: ["Şşş, {name}! Bütün krallığın önünde olmaz. O söz odamızın kapısı ardında kalır.", "Benimsin, ama diline dikkat et. Barbar kadın kabalığı değil, cazibeyi sever."],
    },
    insult: ["Dikkat et lordum. Bana böyle konuşan son adam hâlâ dişlerini arıyor.", "Güçlü erkekler böyle konuşmaz. Tekrar dene, kibarca.", "Beni incitmedin. Hayal kırıklığına uğrattın. Bu daha kötü, {name}."],
    stats: ["Rakamlar mı? Çevrimiçi sayısı mı? Sıkıcı. Ben seninle ilgileniyorum.", "Ben barbarım, {name}. Sadece yenilen düşmanları sayarım.", "Bu işler bana göre değil. Ben senin için buradayım."],
    bye: { p: ["Gidiyor musun? Git. Ama evimden haberle dön, {name}.", "Görüşürüz lordum. Unutma — 3. seviye."], w: ["Git sevgilim. Ama akşam yemeğine evde ol.", "Çabuk dön, {name}. Sensiz yatak soğuk."] },
    thanks: ["Rica ederim lordum. Teşekkürünü işle göster.", "Ne demek, {name}. Kibar erkekleri severim."],
    minor: ["Hayır. Bu konu asla.", "Hayır. Bu konuşma bitti."],
    unknown: ["Duyamadım lordum… Tekrar söyle. Yavaşça.", "Ne? Gözlerimin içine bakarak bir daha söyle, {name}.", "Mırıldanıyorsun lordum. Yaklaş ve açıkça söyle.", "Anlamadım ama kulağa tatlı geldi. Bir daha?"],
  },
  l: {
    greet: { p: ["Hey, {name}! Gel buraya… bak bana.", "Lordum geldi. Müstakbel evim ne durumda?"], r: ["{name}! Ev hazır, gördüm."], w: ["Lordum döndü!", "{name}, gel yanıma."] },
    idle: { p: ["Bugün rüzgâr soğuk… 3. seviye evde sıcacık olurdu.", "*baltasını bileyip mırıldanıyor*", "Fena malikâne değil. Başlangıç için."], w: ["*ocak başında kuzey türküsü mırıldanıyor*", "Malikânemiz gittikçe güzelleşiyor."] },
    tease: { p: ["Bakıyor musun? Bak. Şimdilik sadece bakmak serbest.", "3. seviye ev, ve ben seninim, {name}.", "Büyük… evleri olan erkekleri severim."], w: ["Bugün çok yakışıklısın, {name}.", "Geç kalma, bekliyorum."] },
    house1: ["1. seviye! Fena değil, {name}. Ama bana küçük.", "İyi başlangıç lordum. Devam!"],
    house2: ["2. seviye! Az kaldı, {name}… Bir tane daha, ve ben seninim.", "Neredeyse yuva oldu. Biraz daha!"],
    house3: ["3. seviye! {name}, başardın!", "İşte ev buna denir! Sözünü tuttun."],
    movein: ["Taşınıyorum! Yatakta bana yer aç, {name}.", "Bu geceden itibaren yanında uyuyorum lordum."],
    goodnight: { p: ["İyi geceler lordum. Yalnız üşüyor musun? O zaman evi yap.", "Tatlı rüyalar, {name}. Belki rüyana gelirim."], w: ["Uyu lordum. Yanındayım.", "Biraz daha yaklaş… işte böyle. İyi geceler, {name}.", "Bu gece seni ben ısıtırım. Uyu."] },
    morning: { p: ["Günaydın lordum! İnşaat için harika bir gün."], w: ["Günaydın sevgilim. Horluyordun. Tatlıydı.", "Günaydın, {name}. Bir öpücük, sonra krallık işleri."] },
    build: { p: ["İnşa mı ediyorsun? İnşa edişini seviyorum.", "Güzel! Ama benim evim nerede, {name}?"], w: ["Krallığımız büyüyor! Seninle gurur duyuyorum.", "Aferin lordum."] },
    jealous: ["Başka bir lord mu? Merak etme, {name}, ben sadece sana bakıyorum.", "Hey, sen! Bu malikânenin sahibi var. Benim de."],
    bye: { p: ["Gidiyor musun? Yeni bir ev seviyesiyle dön."], w: ["Çabuk dön sevgilim.", "Ocak başında bekliyorum, {name}."] },
  },
};

/** Полные таблицы данных по языкам. */
export const GIRL_PACKS: { readonly [K in GLang]: GirlPack } = { en: EN, ru: RU, es: ES, pt: PT, zh: ZH, ja: JA, ko: KO, hi: HI, id: ID, vi: VI, ar: AR, tr: TR };

// ─────────────────────────────────────── Движок ───────────────────────────────────────

const LATIN: ReadonlySet<GLang> = new Set<GLang>(['en', 'es', 'pt', 'tr', 'id', 'vi']);
/** Языки без пробелов между словами (и арабский — из-за приклеенных частиц) — поиск подстрокой. */
const SUB: ReadonlySet<GLang> = new Set<GLang>(['zh', 'ja', 'ko', 'ar']);
const SPLIT = new RegExp('[^\\p{L}\\p{M}\\p{N}]+', 'u');
const NON_ASCII = /[^\x00-\x7f]/;
/** Возраст до 18 (любой язык) — отказ. */
const AGE_RX = /(^|[^0-9])(1[0-7]|[1-9])\s*(-?\s*years?\s*-?\s*old|yo\b|y\.o|лет|годик|años|anos|yaş|yas\b|tahun|tuổi|tuoi|岁|歲|歳|才|살|साल|سنة|عام)/i;

function base(s: string, lang: GLang): string {
  let t = s.toLowerCase().normalize('NFC');
  if (lang === 'ru') t = t.replace(/ё/g, 'е');
  else if (lang === 'ar') t = t.replace(/[ً-ٰٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  else if (lang === 'hi') t = t.normalize('NFD').replace(/़/g, '').replace(/ँ/g, 'ं');
  return t;
}

function fold(s: string, lang: GLang): string {
  const t = base(s, lang);
  if (!LATIN.has(lang)) return t;
  return t.replace(/ı/g, 'i').replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

interface Prepared { raw: string[]; fold: string[]; rawJ: string; foldJ: string; sub: string }

function prepare(text: string, lang: GLang): Prepared {
  const raw = base(text, lang).split(SPLIT).filter((x) => x.length > 0);
  const fo = fold(text, lang).split(SPLIT).filter((x) => x.length > 0);
  return { raw, fold: fo, rawJ: ' ' + raw.join(' ') + ' ', foldJ: ' ' + fo.join(' ') + ' ', sub: base(text, lang).replace(/\s+/g, '') };
}

function hit(p: Prepared, kw: string, lang: GLang): boolean {
  const exact = kw.charAt(0) === '=';
  const k0 = exact ? kw.slice(1) : kw;
  if (!k0) return false;
  if (SUB.has(lang)) {
    const k = base(k0, lang).replace(/\s+/g, '');
    return k.length > 0 && p.sub.indexOf(k) >= 0;
  }
  const useRaw = LATIN.has(lang) && NON_ASCII.test(k0);
  const k = useRaw ? base(k0, lang) : fold(k0, lang);
  const toks = useRaw ? p.raw : p.fold;
  const joined = useRaw ? p.rawJ : p.foldJ;
  if (k.indexOf(' ') >= 0) return joined.indexOf(' ' + k + (exact ? ' ' : '')) >= 0;
  if (exact) return toks.some((t) => t === k);
  return toks.some((t) => t.startsWith(k));
}

function scan(text: string, lang: GLang, order: readonly GirlTopic[]): GirlTopic | null {
  const pack = GIRL_PACKS[lang];
  const p = prepare(text, lang);
  for (const t of order) {
    const list = pack.kw[t];
    if (!list) continue;
    for (const k of list) if (hit(p, k, lang)) return t;
  }
  return null;
}

/** Тема сообщения игрока (для отладки и тестов). */
export function girlTopic(text: string, lang: GLang): GirlTopic {
  const L: GLang = GIRL_PACKS[lang] ? lang : 'en';
  if (AGE_RX.test(text)) return 'minor';
  return scan(text, L, SAFETY) ?? (L !== 'en' ? scan(text, 'en', SAFETY) : null)
    ?? scan(text, L, ORDER) ?? (L !== 'en' ? scan(text, 'en', ORDER) : null) ?? 'unknown';
}

// ─────────────────────────────── Определение языка ───────────────────────────────
const RX_KO = /[가-힣ᄀ-ᇿ㄰-㆏]/;
const RX_KANA = /[぀-ヿㇰ-ㇿ]/;
const RX_HAN = /[㐀-䶿一-鿿豈-﫿]/;
const RX_AR = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
const RX_HI = /[ऀ-ॿ]/;
const RX_CYR = /[Ѐ-ӿ]/;
const RX_VI = /[đơưă]|[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/;
const RX_TR = /[ğış]/;
const RX_ES = /[ñ¿¡]/;
const RX_PT = /[ãõ]/;
const RX_LATIN = /[a-z]/;

type LatLang = 'en' | 'es' | 'pt' | 'tr' | 'id' | 'vi' | 'hi';
const sw = (s: string): ReadonlySet<string> => new Set(s.split(' '));
const STOP: { readonly [K in LatLang]: ReadonlySet<string> } = {
  en: sw("i you your the is are am what how who where why want and to it this that hi hello hey please can will not yes kiss house build lord with beautiful love be have my are you're im i'm don't dont know think like"),
  es: sw("yo tu eres soy el los las quien donde hola quiero beso muy y una pero si mi mujer contigo eres estas guapa hermosa tengo puedo quieres gracias adios"),
  pt: sw("eu voce vc meu minha os sou quem onde mas ola oi quero beijo muito e uma um nao sim tudo bem obrigado obrigada com pra pro ta seu sua isso agora gata linda"),
  tr: sw("ben sen seni beni bir bu ne merhaba selam evet hayir cok guzel ask ev seviyorum nasilsin icin bana sana misin musun mi"),
  id: sw("aku kamu saya kau apa ini itu yang dan tidak nggak gak mau cinta rumah cantik sayang halo hai bagaimana siapa dengan untuk sudah belum cium peluk terima kasih di ke dari juga"),
  vi: sw("anh em yeu khong toi ban nha chao oi vo chong dep lam gi the nao roi cua minh nhe nha"),
  hi: sw("kya hai hain mujhe mera meri tum tumhe tumhara aap nahi haan pyar pyaar ghar kaise kaisi kaun kahan bahut sundar namaste ho ki ka ke ko hum"),
};

/** Язык сообщения игрока; неясно — fallback (язык интерфейса). */
export function girlLang(text: string, fallback: GLang): GLang {
  const t = text || '';
  if (RX_KO.test(t)) return 'ko';
  if (RX_KANA.test(t)) return 'ja';
  if (RX_HAN.test(t)) return fallback === 'ja' ? 'ja' : 'zh';
  if (RX_AR.test(t)) return 'ar';
  if (RX_HI.test(t)) return 'hi';
  if (RX_CYR.test(t)) return 'ru';
  const low = t.toLowerCase();
  if (RX_VI.test(low)) return 'vi';
  if (RX_TR.test(low) || t.indexOf('İ') >= 0) return 'tr';
  if (RX_ES.test(low)) return 'es';
  if (RX_PT.test(low)) return 'pt';
  const f = low.replace(/ı/g, 'i').replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!RX_LATIN.test(f)) return fallback;
  const score: { [K in LatLang]: number } = { en: 0, es: 0, pt: 0, tr: 0, id: 0, vi: 0, hi: 0 };
  if (/ç/.test(low)) { score.pt += 1; score.tr += 1; }
  if (/[öü]/.test(low)) score.tr += 2;
  if (/[êô]/.test(low)) score.pt += 1;
  const toks = f.split(/[^a-z']+/).filter((x) => x.length > 0);
  const langs: readonly LatLang[] = ['en', 'es', 'pt', 'tr', 'id', 'vi', 'hi'];
  for (const w of toks) for (const L of langs) if (STOP[L].has(w)) score[L] += 1;
  // Короткие фразы («dame oro», «oi», «thanks»): +1 языку, чьи ключевые слова тем узнают текст.
  for (const L of langs) if (scan(t, L, HINT)) score[L] += 1;
  let best: LatLang | null = null; let bs = 0; let tie = false;
  for (const L of langs) {
    const s = score[L];
    if (s > bs) { bs = s; best = L; tie = false; } else if (s === bs && s > 0) tie = true;
  }
  if (!best || bs === 0) return fallback;
  if (tie) {
    // Ничья: язык интерфейса, если он среди лидеров; иначе английский (заимствования вроде «gold», «thanks»); иначе — интерфейс.
    if ((langs as readonly GLang[]).indexOf(fallback) >= 0 && score[fallback as LatLang] === bs) return fallback;
    return score.en === bs ? 'en' : fallback;
  }
  return best;
}

// ─────────────────────────────────── Ответы ───────────────────────────────────
function stateOf(ctx: GirlCtx): St {
  if (ctx.livesWith) return 'w';
  return (Number(ctx.houseLvl) || 0) >= 3 ? 'r' : 'p';
}

function isPool(v: V): v is Pool { return Array.isArray(v); }

function poolOf(v: V, st: St): Pool {
  if (isPool(v)) return v;
  if (st === 'p') return v.p;
  if (st === 'r') return v.r ?? v.w;
  return v.w;
}

function pick(pool: Pool, seed: number, salt: string): string {
  if (pool.length === 0) return '';
  let h = 0;
  for (let i = 0; i < salt.length; i++) h = (h * 31 + salt.charCodeAt(i)) | 0;
  const s = Number.isFinite(seed) ? Math.floor(Math.abs(seed)) % 2147483647 : 0;
  const idx = (s + (h >>> 0)) % pool.length;
  return pool[idx] ?? pool[0] ?? '';
}

function clip(s: string, max: number): string {
  const a = Array.from(s);
  return a.length <= max ? s : a.slice(0, max - 1).join('') + '…';
}

function fill(s: string, ctx: GirlCtx, lang: GLang): string {
  const pack = GIRL_PACKS[lang] ?? EN;
  const given = String(ctx.lordName ?? '').replace(/\s+/g, ' ').trim();
  const name = given ? Array.from(given).slice(0, 32).join('') : pack.lord;
  const lvl = String(Math.max(0, Math.min(5, Math.floor(Number(ctx.houseLvl) || 0))));
  let out = s.split('{lvl}').join(lvl);
  if (!given && out.startsWith('{name}')) out = name.charAt(0).toUpperCase() + name.slice(1) + out.slice(6);
  out = out.split('{name}').join(name);
  return clip(out, 200);
}

/** Ответ Ингрид на сообщение игрока (≤ 200 символов, на языке сообщения). */
export function girlReply(text: string, ctx: GirlCtx): string {
  const lang = girlLang(text, GIRL_PACKS[ctx.lang] ? ctx.lang : 'en');
  const pack = GIRL_PACKS[lang];
  const st = stateOf(ctx);
  const topic = girlTopic(text, lang);
  const night = ctx.night && st === 'w' && (topic === 'greet' || topic === 'bye');
  const pool = night ? poolOf(pack.l.goodnight, st) : poolOf(pack.r[topic], st);
  return fill(pick(pool, ctx.seed, topic), ctx, lang);
}

/** Реплика-пузырь, которую Ингрид произносит сама (на языке интерфейса ctx.lang). */
export function girlLine(kind: GirlKind, ctx: GirlCtx): string {
  const lang: GLang = GIRL_PACKS[ctx.lang] ? ctx.lang : 'en';
  const v = GIRL_PACKS[lang].l[kind] ?? EN.l[kind];
  return fill(pick(poolOf(v, stateOf(ctx)), ctx.seed, kind), ctx, lang);
}

/** Олег 14.10: пока дом не готов — Ингрид часто спрашивает, скоро ли он будет готов. */
const ASK_HOUSE: { readonly [L in GLang]: Pool } = {
  ru: ["Скоро ли будет готов ваш дом, мой лорд?", "{name}, скоро ли будет готов наш дом?", "Ну что, лорд, скоро дом будет готов? Я жду.", "Скоро ли будет готов дом? Мои шкуры уже собраны."],
  en: ["Will your house be ready soon, my lord?", "{name}, is our house almost ready?", "So, lord, when will the house be ready? I'm waiting.", "Is the house ready soon? My furs are already packed."],
  es: ["¿Estará lista pronto tu casa, mi señor?", "{name}, ¿falta mucho para nuestra casa?", "¿Cuándo estará lista la casa? Te espero."],
  pt: ["Sua casa vai ficar pronta logo, meu lorde?", "{name}, nossa casa está quase pronta?", "Quando a casa fica pronta? Estou esperando."],
  zh: ["我的领主，你的房子快建好了吗？", "{name}，我们的房子快好了吗？", "房子什么时候建好？我在等你。"],
  ja: ["領主様、お家はもうすぐ完成するの？", "{name}、私たちの家はまだ？", "家はいつできるの？待ってるわ。"],
  ko: ["영주님, 집은 곧 완성되나요?", "{name}, 우리 집 거의 다 됐어?", "집은 언제 완성돼? 기다리고 있어."],
  hi: ["मेरे लॉर्ड, आपका घर जल्दी तैयार होगा?", "{name}, हमारा घर कब तक तैयार होगा?", "घर कब बनेगा? मैं इंतज़ार कर रही हूँ।"],
  id: ["Apakah rumahmu segera siap, Tuanku?", "{name}, rumah kita sudah hampir jadi?", "Kapan rumahnya siap? Aku menunggu."],
  vi: ["Nhà của chàng sắp xong chưa, lãnh chúa?", "{name}, nhà của chúng ta sắp xong chưa?", "Bao giờ nhà mới xong? Ta đang chờ đấy."],
  ar: ["هل سيكون بيتك جاهزًا قريبًا يا سيدي؟", "{name}، هل اقترب بيتنا من الاكتمال؟", "متى يجهز البيت؟ أنا أنتظر."],
  tr: ["Evin yakında hazır olacak mı, lordum?", "{name}, evimiz neredeyse hazır mı?", "Ev ne zaman hazır olacak? Bekliyorum."],
};
export function girlAskHouse(ctx: GirlCtx): string {
  const lang: GLang = ASK_HOUSE[ctx.lang] ? ctx.lang : 'en';
  return fill(pick(ASK_HOUSE[lang], ctx.seed, 'askhouse'), ctx, lang);
}
