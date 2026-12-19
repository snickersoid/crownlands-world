import fs from 'fs';   // AUTO-WIKI 09.12: ночные статьи из /data/wiki-auto.json
// «Вики» рыцарей-агентов (Олег 14.10.2026): рыцари отвечают сами, без ИИ и без интернета — подбирают ответ из этих статей
// по словам в вопросе. Говорят только то, что здесь написано: никакой статистики и внутренних данных.
// WIKI20 20.11: еда, медвежий промысел, рыбалка, правила PvP; CROWN → золото.
// Многоязычная версия: 12 языков — en, ru, es, pt, zh, ja, ko, hi, id, vi, ar, tr. Рыцарь отвечает на языке игрока.
//
// Формат статьи (WIKI и TALK — массивы таких объектов):
//   { id: 'имя статьи',
//     keys: { ru: [...], en: [...], ... },   // ключевые слова по языкам (в любом регистре)
//     a:    { ru: [...], en: [...], ... } }  // варианты ответа по языкам; число вариантов одинаково во всех языках
// Правила ключей:
//   — латиница/кириллица/хинди/арабский: ключ — начало слова («золот» ловит «золото», «золотом»);
//     ключ с пробелом на конце ('hi ') — только целое слово; ключ из нескольких слов ищется как фраза с начала слова;
//   — ключ только из ASCII сравнивается с текстом без диакритики (так 'nasil' ловит «nasıl», 'como' — «cómo»);
//     ключ с диакритикой ('đá', 'señor') — только точное написание;
//   — ключи с иероглифами, каной или хангылем ищутся как подстрока в любом месте (у zh/ja нет пробелов, у ko — частицы);
//   — арабский ключ ловит и формы с приставками ال / و / ب / ل / ف; «ё» = «е»; أ إ آ = ا, ة = ه, ى = ي.
// Ответ — не длиннее 200 символов в любом языке (лимит чата).
// Чтобы рыцари знали больше, добавьте статью с ключами и ответами для всех 12 языков.

export const LANGS = ['en', 'ru', 'es', 'pt', 'zh', 'ja', 'ko', 'hi', 'id', 'vi', 'ar', 'tr'];

export const WIKI = [
  // Олег 14.10: «что делать с хлебом» — готовая еда с мельницы; «Дальше» ведёт по цепочке до склада (см. CHAIN)
  { id: 'bread',
    keys: {
      ru: ['хлеб', 'мук', 'готовая ед', 'готовую ед', 'готовой ед'],
      en: ['bread', 'flour', 'prepared food', 'ready food'],
      es: ['pan ', 'harina', 'comida preparada'],
      pt: ['pao', 'farinha', 'comida pronta'],
      zh: ['面包', '面粉', '熟食'],
      ja: ['パン', '小麦粉'],
      ko: ['빵', '밀가루'],
      hi: ['रोटी', 'आटा'],
      id: ['roti', 'tepung'],
      vi: ['bánh mì', 'bột'],
      ar: ['خبز', 'طحين'],
      tr: ['ekmek', 'un '],
    },
    a: {
      ru: ['Хлеб — это готовая еда с мельницы. Неси снопы в кольцо у входа мельницы, еда появится на квадрате выдачи. Забери её и неси на свой квадрат. Скажи «дальше» — расскажу про склад.'],
      en: ["Bread is the prepared food from your mill. Carry sheaves into the ring by the mill entrance; food appears on the output square. Take it to your own square. Say “next” and I'll tell of the store."],
      es: ["El pan es la comida preparada del molino. Lleva gavillas al anillo de la entrada; la comida sale en la casilla de salida. Llévala a tu casilla. Di «siguiente» y te hablo del almacén."],
      pt: ["Pão é a comida pronta do moinho. Leve feixes ao anel da entrada; a comida surge no quadrado de saída. Leve-a ao seu quadrado. Diga «próximo» e falo do armazém."],
      zh: ["面包就是磨坊做出的熟食。把麦捆送进磨坊门口的圈里，熟食会出现在出货方块上。拿起来送回你自己的方块。说“然后”，我讲讲仓库。"],
      ja: ["パンは粉ひき小屋で作る調理済みの食料だ。麦束を入口の輪へ運べば、出荷マスに食料が出る。それを自分のマスへ運べ。「次」と言えば倉庫の話をしよう。"],
      ko: ["빵은 방앗간에서 만든 완성 식량이네. 볏단을 방앗간 입구 고리로 나르면 출고 칸에 식량이 생기지. 그걸 자네 칸으로 옮기게. «다음»이라 하면 창고 이야기를 해 주지."],
      hi: ["रोटी चक्की का तैयार भोजन है। गट्ठर चक्की के द्वार वाले घेरे में लाओ, भोजन निकासी खाने पर आएगा। उसे अपने खाने पर ले जाओ। «आगे» कहो, गोदाम के बारे में बताऊँगा।"],
      id: ["Roti adalah makanan jadi dari penggilingan. Bawa ikatan gandum ke lingkaran di pintu masuk; makanan muncul di kotak keluaran. Bawa ke kotakmu. Bilang «lanjut», kuceritakan gudangnya."],
      vi: ["Bánh mì là thức ăn chế biến từ cối xay. Mang bó lúa vào vòng ở cửa cối xay, thức ăn hiện ra ở ô xuất hàng. Mang về ô của ngươi. Nói «tiếp» — ta kể về kho."],
      ar: ["الخبز هو الطعام الجاهز من الطاحون. احمل الحزم إلى الحلقة عند مدخل الطاحون، فيظهر الطعام في مربع الإخراج. خذه إلى مربعك. قل «التالي» وأحدثك عن المخزن."],
      tr: ["Ekmek, değirmenin hazır yiyeceğidir. Demetleri değirmen girişindeki halkaya taşı; yiyecek çıkış karesinde belirir. Onu kendi karene götür. «devam» de, depoyu anlatayım."],
    } },
  { id: 'store',
    keys: {},
    a: {
      ru: ['На твоём квадрате готовое ложится на склад — его видно балансом вверху экрана. Из готовой еды строится Дом 2 и выше. Вот и вся цепочка: поле → мельница → квадрат.'],
      en: ["On your square the goods go into the store — you see it as a balance at the top of the screen. Prepared food builds House 2 and up. That's the whole chain: field → mill → square."],
      es: ["En tu casilla lo preparado va al almacén: lo ves como saldo arriba de la pantalla. Con comida preparada se construye la Casa 2 y más. Esa es la cadena: campo → molino → casilla."],
      pt: ["No seu quadrado o pronto vai ao armazém — aparece como saldo no topo da tela. Com comida pronta se constrói a Casa 2 e acima. Eis a cadeia: campo → moinho → quadrado."],
      zh: ["送到你的方块后，成品就进了仓库——屏幕上方显示余额。熟食用来建造2级及以上的房子。整条链就是：田地 → 磨坊 → 方块。"],
      ja: ["自分のマスに置けば完成品は倉庫に入り、画面上部に残高が出る。調理済みの食料で家2以上を建てる。これで全部だ：畑 → 粉ひき小屋 → マス。"],
      ko: ["자네 칸에 놓으면 완성품이 창고에 들어가고 화면 위에 잔고로 보이네. 완성 식량으로 집 2단계 이상을 짓지. 이게 전부일세: 밭 → 방앗간 → 칸."],
      hi: ["अपने खाने पर तैयार माल गोदाम में जाता है — स्क्रीन के ऊपर शेष दिखता है। तैयार भोजन से घर 2 और ऊपर बनते हैं। पूरी कड़ी यही है: खेत → चक्की → खाना।"],
      id: ["Di kotakmu barang jadi masuk gudang — terlihat sebagai saldo di atas layar. Makanan jadi untuk membangun Rumah 2 ke atas. Itu seluruh rantainya: ladang → penggilingan → kotak."],
      vi: ["Trên ô của ngươi, hàng thành phẩm vào kho — hiện thành số dư ở trên màn hình. Thức ăn chế biến dùng xây Nhà 2 trở lên. Cả chuỗi là: ruộng → cối xay → ô."],
      ar: ["في مربعك يدخل الجاهز إلى المخزن ويظهر رصيداً أعلى الشاشة. بالطعام الجاهز تُبنى الدار 2 فما فوق. هذه السلسلة كلها: حقل ← طاحون ← مربع."],
      tr: ["Karende hazır mallar depoya girer, ekranın üstünde bakiye olarak görünür. Hazır yiyecekle Ev 2 ve üstü yapılır. Zincirin tamamı bu: tarla → değirmen → kare."],
    } },
  { id: 'island',
    keys: {
      ru: ['остров', 'нуб', 'начал', 'старт', 'перв', 'новичк', 'что дела', 'с чего', 'тут дела', 'нужно дела', 'надо дела', 'мне дела', 'чем заня', 'как игра', 'что тут', 'дальше дела', 'делать дальше', 'что дальше', 'куда дальше', 'чем дальше', 'что теперь', 'чего дела', 'че дела', 'чо дела', 'шо дела', 'куда идти', 'куда мне'],   // сводка 08.11: «Чего делать»   // сводка 03.11: «Что дальше делать»   // 01.11: «Что тут делать?», «Что нужно делат?»
      en: ['island', 'noob', 'start', 'begin', 'first', 'newbie', 'new player', 'what to do', 'what should i do', 'how to play'],
      es: ['isla', 'novato', 'noob', 'empez', 'empiez', 'inicio', 'comenz', 'primer', 'principiante', 'que hago', 'que hacer', 'como jugar'],
      pt: ['ilha', 'novato', 'noob', 'comec', 'inicio', 'primeir', 'iniciante', 'o que faco', 'o que fazer', 'como jogar'],
      zh: ['新手', '岛', '开始', '起步', '第一步', '怎么玩', '做什么', '干什么', '从哪'],
      ja: ['初心者', '島', '始め', '最初', '何をすれば', 'どうすれば', '遊び方', 'はじめ', '初めて'],
      ko: ['초보', '섬', '시작', '처음', '뭐 해야', '뭐해야', '무엇을 해야', '어떻게 해야', '뉴비'],
      hi: ['द्वीप', 'टापू', 'नौसिखि', 'नया', 'शुरू', 'शुरु', 'पहल', 'क्या करूं', 'क्या करूँ', 'कैसे खेल'],
      id: ['pulau', 'pemula', 'noob', 'mulai', 'awal', 'pertama', 'baru main', 'harus apa', 'ngapain', 'cara main'],
      vi: ['đảo', 'tân thủ', 'người mới', 'bắt đầu', 'đầu tiên', 'làm gì', 'chơi thế nào', 'newbie'],
      ar: ['جزير', 'مبتد', 'ابد', 'بدء', 'بداي', 'اول', 'ماذا افعل', 'نوب'],
      tr: ['ada', 'caylak', 'acemi', 'noob', 'basla', 'ilk', 'yeni', 'ne yapmali', 'ne yapayim', 'nasil oyna'],
    },
    a: {
      ru: ['Начни с квестов, путник: корона → «Квесты». Поставь квадрат-склад, добывай в светящихся кругах дерево, камень и еду и неси на квадрат.',
           'На Острове Нубов всё по шагам: квадрат-склад, ресурсы на него, свиток Ратуши, оружие, CROWN на билет — и в путь на материк.'],
      en: ["Start with the quests, traveler: crown → “Quests”. Place your storage square, gather wood, stone and food in the glowing circles and carry them to the square.",
           "On Noob Island it goes step by step: storage square, resources onto it, the Town Hall scroll, a weapon, CROWN for the ticket — and off to the mainland."],
      es: ["Empieza por las misiones, viajero: corona → «Misiones». Pon tu cuadrado-almacén, recoge madera, piedra y comida en los círculos brillantes y llévalas al cuadrado.",
           "En la Isla de los Novatos todo va por pasos: cuadrado-almacén, recursos en él, pergamino del Ayuntamiento, arma, CROWN para el billete, y rumbo al continente."],
      pt: ["Comece pelas missões, viajante: coroa → «Missões». Coloque seu quadrado-armazém, colete madeira, pedra e comida nos círculos brilhantes e leve ao quadrado.",
           "Na Ilha dos Novatos tudo vai por etapas: quadrado-armazém, recursos nele, pergaminho da Prefeitura, arma, CROWN para a passagem — e rumo ao continente."],
      zh: ["旅人，先做任务：王冠 →「任务」。放下方块仓库，在发光的圆圈里采集木头、石头和食物，再搬到方块上。",
           "在新手岛上一步一步来：方块仓库、往上面运资源、市政厅卷轴、武器、攒CROWN买船票——然后启程去大陆。"],
      ja: ["旅の者よ、まずはクエストだ：王冠 →「クエスト」。倉庫マスを置き、光る円で木・石・食料を集めてマスへ運べ。",
           "初心者の島では一歩ずつだ：倉庫マス、そこへ資源、市庁舎の巻物、武器、切符のための金貨——そして大陸へ。"],
      ko: ["나그네여, 퀘스트부터 시작하게: 왕관 → «퀘스트». 창고 칸을 놓고, 빛나는 원에서 나무·돌·식량을 모아 칸으로 나르게.",
           "초보자의 섬에서는 차근차근: 창고 칸, 거기에 자원, 시청 두루마리, 무기, 배표를 살 CROWN — 그리고 대륙으로."],
      hi: ["मुसाफ़िर, क्वेस्ट से शुरू करो: ताज → «क्वेस्ट»। गोदाम-वर्ग रखो, चमकते घेरों में लकड़ी, पत्थर और भोजन जुटाओ और वर्ग पर ले जाओ।",
           "नौसिखियों के द्वीप पर सब कदम-दर-कदम: गोदाम-वर्ग, उस पर संसाधन, टाउन हॉल का स्क्रॉल, हथियार, टिकट के लिए CROWN — और फिर महाद्वीप की ओर।"],
      id: ["Mulailah dari misi, pengembara: mahkota → «Misi». Pasang kotak gudang, kumpulkan kayu, batu, dan makanan di lingkaran bercahaya, lalu bawa ke kotak.",
           "Di Pulau Pemula semuanya bertahap: kotak gudang, sumber daya ke sana, gulungan Balai Kota, senjata, CROWN untuk tiket — lalu berlayar ke benua."],
      vi: ["Hãy bắt đầu từ nhiệm vụ, lữ khách: vương miện → «Nhiệm vụ». Đặt ô kho, thu gỗ, đá và lương thực trong các vòng sáng rồi mang về ô.",
           "Trên Đảo Tân Thủ mọi thứ theo từng bước: ô kho, tài nguyên lên đó, cuộn giấy Tòa thị chính, vũ khí, CROWN mua vé — rồi lên đường tới lục địa."],
      ar: ["ابدأ بالمهام أيها المسافر: التاج ← «المهام». ضع مربع المخزن، واجمع الخشب والحجر والطعام في الدوائر المضيئة واحملها إلى المربع.",
           "في جزيرة المبتدئين كل شيء بخطوات: مربع المخزن، ثم الموارد عليه، ثم لفافة دار البلدية، ثم سلاح، ثم CROWN للتذكرة — وإلى القارة."],
      tr: ["Görevlerle başla, yolcu: taç → «Görevler». Depo kareni yerleştir, parlayan çemberlerde odun, taş ve yiyecek topla, kareye taşı.",
           "Çaylak Adası'nda her şey adım adım: depo karesi, üstüne kaynaklar, Belediye Binası parşömeni, silah, bilet için CROWN — ve kıtaya yola çık."],
    } },

  { id: 'square',
    keys: {
      ru: ['квадрат', 'склад', 'карточк', 'поставить'],
      en: ['square', 'storage', 'storehouse', 'warehouse', 'card', 'place', 'put down'],
      es: ['cuadrado', 'almac', 'carta', 'tarjeta', 'colocar', 'poner'],
      pt: ['quadrado', 'armaz', 'carta', 'cartao', 'colocar', 'deposito'],
      zh: ['方块', '仓库', '卡片', '放置', '怎么放'],
      ja: ['マス', '倉庫', 'カード', '置く', '置き方'],
      ko: ['칸을', '창고', '카드', '설치', '놓는'],
      hi: ['वर्ग', 'गोदाम', 'कार्ड', 'रख', 'स्क्वायर'],
      id: ['kotak', 'gudang', 'kartu', 'pasang', 'taruh', 'letak'],
      vi: ['ô kho', 'kho', 'thẻ', 'đặt', 'ô vuông'],
      ar: ['مربع', 'مخزن', 'بطاق', 'ضع ', 'وضع', 'مستودع'],
      tr: ['kare', 'depo', 'kart', 'yerlestir', 'koy'],
    },
    a: {
      ru: ['Карточка квадрата лежит в сумке. Встань на свободное место острова и поставь — туда ты и рабочие носите ресурсы.'],
      en: ["The square card is in your bag. Stand on a free spot on the island and place it — you and your workers carry resources there."],
      es: ["La carta del cuadrado está en tu bolsa. Ponte en un sitio libre de la isla y colócala: ahí llevarás tú y tus trabajadores los recursos."],
      pt: ["A carta do quadrado está na sua bolsa. Fique num lugar livre da ilha e coloque-a — é para lá que você e os trabalhadores levam os recursos."],
      zh: ["方块卡片在你的背包里。站到岛上的空地放下它——你和工人都把资源运到那里。"],
      ja: ["マスのカードは鞄の中だ。島の空いた場所に立って置け——そこへお前と労働者が資源を運ぶ。"],
      ko: ["칸 카드는 가방에 있네. 섬의 빈자리에 서서 놓게 — 자네와 일꾼들이 그곳으로 자원을 나르지."],
      hi: ["वर्ग का कार्ड तुम्हारे थैले में है। द्वीप पर खाली जगह खड़े होकर उसे रखो — वहीं तुम और मज़दूर संसाधन लाते हो।"],
      id: ["Kartu kotak ada di tasmu. Berdirilah di tempat kosong di pulau dan pasang — ke sanalah kau dan pekerja membawa sumber daya."],
      vi: ["Thẻ ô nằm trong túi của ngươi. Đứng ở chỗ trống trên đảo và đặt xuống — ngươi và công nhân sẽ mang tài nguyên về đó."],
      ar: ["بطاقة المربع في حقيبتك. قف في مكان فارغ على الجزيرة وضعها — إلى هناك تحمل أنت وعمالك الموارد."],
      tr: ["Kare kartı çantanda. Adada boş bir yere geç ve yerleştir — sen ve işçilerin kaynakları oraya taşırsınız."],
    } },

  // Сводка 06.11: «Как забрать у тебя награду» — страж не знал. Награда квеста: корона → «Квесты» → «🎁 Забрать» (environment/quests.ts).
  { id: 'reward',
    keys: {
      ru: ['наград', 'приз ', 'призы'],
      en: ['reward', 'claim', 'prize'],
      es: ['recompensa', 'reclamar', 'premio'],
      pt: ['recompensa', 'premio', 'resgat'],
      zh: ['奖励', '领取', '奖品'],
      ja: ['報酬', '受け取', 'ごほうび', '褒美'],
      ko: ['보상', '받기', '상품'],
      hi: ['इनाम', 'पुरस्कार', 'रिवॉर्ड'],
      id: ['hadiah', 'imbalan', 'klaim'],
      vi: ['phần thưởng', 'nhận thưởng'],
      ar: ['جائز', 'مكافا', 'استلام'],
      tr: ['odul', 'odulu'],
    },
    a: {
      ru: ['Награду даю не я, путник. Корона → «Квесты»: у выполненного задания кнопка «🎁 Забрать». Если написано «Забрать можно здесь», сперва дойди до того места.'],
      en: ["I do not hand out rewards, traveler. Crown → “Quests”: a finished quest has a “🎁 Claim” button. If it says “You can claim it here”, walk to that place first."],
      es: ["No soy yo quien da las recompensas, viajero. Corona → «Misiones»: la misión cumplida tiene el botón «🎁 Reclamar». Si dice «Se reclama aquí», ve antes a ese lugar."],
      pt: ["Não sou eu quem dá a recompensa, viajante. Coroa → «Missões»: a missão concluída tem o botão «🎁 Pegar». Se disser «Dá para pegar aqui», vá antes a esse lugar."],
      zh: ["奖励不是我发的，旅人。王冠 →「任务」：完成的任务旁有「🎁 领取」按钮。如果写着「领取地点」，先走到那里。"],
      ja: ["報酬を渡すのは我ではない、旅の者よ。王冠 →「クエスト」：達成した任務に「🎁 受け取る」ボタンがある。「受け取れる場所」とあれば、まずそこへ行け。"],
      ko: ["보상은 내가 주는 게 아니라네, 나그네여. 왕관 → «퀘스트»: 완료한 임무에 «🎁 받기» 버튼이 있지. «받을 수 있는 곳»이 적혀 있으면 먼저 그곳으로 가게."],
      hi: ["इनाम मैं नहीं देता, मुसाफ़िर। ताज → «क्वेस्ट»: पूरे हुए काम पर «🎁 लो» बटन है। अगर लिखा हो «यहाँ ले सकते हो», तो पहले उस जगह जाओ।"],
      id: ["Bukan aku yang memberi hadiah, pengembara. Mahkota → «Misi»: misi yang selesai punya tombol «🎁 Ambil». Jika tertulis «Bisa diambil di sini», pergilah ke tempat itu dulu."],
      vi: ["Ta không phát thưởng, lữ khách. Vương miện → «Nhiệm vụ»: nhiệm vụ đã xong có nút «🎁 Nhận». Nếu ghi «Nhận tại», hãy đến chỗ đó trước."],
      ar: ["لست من يمنح الجوائز أيها المسافر. التاج ← «المهام»: للمهمة المنجزة زر «🎁 استلم». وإن كُتب «يمكن الاستلام هنا» فاالذهب إلى ذلك المكان أولًا."],
      tr: ["Ödülü ben vermem, yolcu. Taç → «Görevler»: biten görevde «🎁 Al» düğmesi var. «Şurada alınır» yazıyorsa önce oraya git."],
    } },

  { id: 'resources',
    keys: {
      ru: ['ресурс', 'дерев', 'камен', 'еда', 'еду', 'добыва', 'добыч', 'собира', 'носит', 'зон'],
      en: ['resource', 'wood', 'stone', 'rock', 'food', 'gather', 'collect', 'carry', 'zone', 'harvest'],
      es: ['recurso', 'madera', 'piedra', 'comida', 'recoger', 'recolect', 'juntar', 'cargar', 'zona', 'talar'],
      pt: ['recurso', 'madeira', 'pedra', 'comida', 'coletar', 'colher', 'juntar', 'carregar', 'zona'],
      zh: ['资源', '木头', '木材', '石头', '食物', '采集', '收集', '搬运', '区域'],
      ja: ['資源', '木材', '石', '食料', '食べ物', '集め', '採集', '運ぶ', '運び', 'ゾーン'],
      ko: ['자원', '나무', '돌', '식량', '음식', '모으', '채집', '나르', '구역'],
      hi: ['संसाधन', 'लकड़ी', 'पत्थर', 'भोजन', 'खाना', 'इकट्ठा', 'जुटा', 'ढो', 'ज़ोन'],
      id: ['sumber daya', 'kayu', 'batu', 'makanan', 'kumpul', 'ambil', 'angkut', 'zona'],
      vi: ['tài nguyên', 'gỗ', 'đá ', 'lương thực', 'thức ăn', 'đồ ăn', 'thu thập', 'khai thác'],
      ar: ['مورد', 'موارد', 'خشب', 'حجر', 'طعام', 'جمع', 'اجمع', 'احمل', 'منطق'],
      tr: ['kaynak', 'odun', 'tas', 'yiyecek', 'yemek', 'topla', 'bolge'],
    },
    a: {
      ru: ['Встань в светящийся круг зоны — лес, камни или поле — ресурс сам наберётся в руки. Неси на свой квадрат. С питомцем унесёшь больше. Сырьё собирают только на своём материке, на чужом можно лишь торговать на рынке.'],
      en: ["Step into a zone’s glowing circle — forest, rocks or field — and the resource fills your hands by itself. Carry it to your square. With a pet you carry more. Raw materials are gathered only on your own mainland; on others you can only trade at the market."],
      es: ["Entra en el círculo brillante de una zona —bosque, rocas o campo— y el recurso llenará tus manos solo. Llévalo a tu cuadrado. Con mascota cargas más."],
      pt: ["Entre no círculo brilhante de uma zona — floresta, rochas ou campo — e o recurso enche suas mãos sozinho. Leve ao seu quadrado. Com um pet você leva mais."],
      zh: ["站进区域的发光圆圈——树林、石头或田地——资源会自己到你手里。搬到你的方块上。有宠物能搬更多。"],
      ja: ["森・岩・畑のゾーンの光る円に立て。資源は勝手に手に集まる。自分のマスへ運べ。ペットがいればもっと運べる。"],
      ko: ["숲·바위·밭 구역의 빛나는 원에 서게 — 자원이 저절로 손에 모이지. 자네 칸으로 나르게. 펫이 있으면 더 많이 나르네."],
      hi: ["ज़ोन के चमकते घेरे में खड़े हो — जंगल, पत्थर या खेत — संसाधन अपने आप हाथ में आएगा। उसे अपने वर्ग पर ले जाओ। पालतू के साथ ज़्यादा ले जा सकोगे।"],
      id: ["Masuk ke lingkaran bercahaya zona — hutan, batu, atau ladang — sumber daya terkumpul sendiri di tanganmu. Bawa ke kotakmu. Dengan peliharaan kau bawa lebih banyak."],
      vi: ["Đứng vào vòng sáng của khu — rừng, đá hay cánh đồng — tài nguyên tự vào tay. Mang về ô của ngươi. Có thú cưng thì mang được nhiều hơn."],
      ar: ["قف في الدائرة المضيئة للمنطقة — غابة أو صخور أو حقل — فتمتلئ يداك بالمورد تلقائيًا. احمله إلى مربعك. مع حيوان أليف تحمل أكثر."],
      tr: ["Bölgenin parlayan çemberine gir — orman, kayalar ya da tarla — kaynak kendiliğinden eline dolar. Kendi karene taşı. Evcil hayvanla daha çok taşırsın."],
    } },

  { id: 'scroll',
    keys: {
      ru: ['свиток', 'ратуш'],
      en: ['scroll', 'town hall', 'townhall'],
      es: ['pergamino', 'ayuntamiento'],
      pt: ['pergaminho', 'prefeitura'],
      zh: ['卷轴', '市政厅'],
      ja: ['巻物', '市庁舎'],
      ko: ['두루마리', '시청'],
      hi: ['स्क्रॉल', 'टाउन हॉल'],
      id: ['gulungan', 'balai kota'],
      vi: ['cuộn giấy', 'tòa thị chính', 'thị chính'],
      ar: ['لفاف', 'بلدي', 'مخطوط'],
      tr: ['parsomen', 'belediye'],
    },
    a: {
      ru: ['Когда на квадрате наберётся нужное, квест даст свиток первой Ратуши. На материке им ставят своё поместье.'],
      en: ["When your square holds what is needed, the quest gives the scroll of your first Town Hall. On the mainland you use it to found your estate."],
      es: ["Cuando el cuadrado tenga lo necesario, la misión te dará el pergamino del primer Ayuntamiento. En el continente con él fundas tu hacienda."],
      pt: ["Quando o quadrado tiver o necessário, a missão dá o pergaminho da primeira Prefeitura. No continente, com ele você ergue sua propriedade."],
      zh: ["方块上攒够所需之物，任务就会给你第一座市政厅的卷轴。到了大陆，用它建立自己的庄园。"],
      ja: ["マスに必要な物が揃えば、クエストが最初の市庁舎の巻物をくれる。大陸ではそれで自分の領地を築く。"],
      ko: ["칸에 필요한 것이 모이면 퀘스트가 첫 시청 두루마리를 주네. 대륙에서 그것으로 자네 영지를 세우지."],
      hi: ["जब वर्ग पर ज़रूरी सामान जमा हो जाए, क्वेस्ट पहले टाउन हॉल का स्क्रॉल देगा। महाद्वीप पर उससे अपनी जागीर बसाते हैं।"],
      id: ["Saat kotak sudah berisi yang dibutuhkan, misi memberi gulungan Balai Kota pertama. Di benua, dengan itu kau mendirikan wilayahmu."],
      vi: ["Khi ô đã đủ thứ cần, nhiệm vụ sẽ trao cuộn giấy Tòa thị chính đầu tiên. Trên lục địa, dùng nó để dựng điền trang của ngươi."],
      ar: ["حين يجتمع على المربع ما يلزم، تمنحك المهمة لفافة أول دار بلدية. وفي القارة تقيم بها ضيعتك."],
      tr: ["Karede gerekenler toplanınca görev ilk Belediye Binası parşömenini verir. Kıtada onunla malikâneni kurarsın."],
    } },

  { id: 'weapon',
    keys: {
      ru: ['кур', 'кролик', 'ловк', 'разрешен', 'оруж', 'меч', 'лук', 'атак'],
      en: ['chicken', 'rabbit', 'agility', 'permit', 'permission', 'weapon', 'sword', 'bow', 'attack', 'fight'],
      es: ['gallina', 'pollo', 'conejo', 'agilidad', 'permiso', 'arma', 'espada', 'arco', 'atac'],
      pt: ['galinha', 'frango', 'coelho', 'agilidade', 'permiss', 'arma', 'espada', 'arco', 'atac'],
      zh: ['鸡', '兔', '敏捷', '许可', '武器', '剑', '弓', '攻击'],
      ja: ['鶏', 'ニワトリ', 'うさぎ', '兎', '敏捷', '許可', '武器', '剣', '弓', '攻撃'],
      ko: ['닭', '토끼', '민첩', '허가', '무기', '칼', '공격'],
      hi: ['मुर्गी', 'मुर्गि', 'खरगोश', 'फुर्ती', 'अनुमति', 'हथियार', 'तलवार', 'धनुष', 'हमला', 'हमले'],
      id: ['ayam', 'kelinci', 'ketangkasan', 'izin', 'senjata', 'pedang', 'busur', 'serang'],
      vi: ['gà', 'thỏ', 'nhanh nhẹn', 'giấy phép', 'vũ khí', 'kiếm', 'cung', 'tấn công'],
      ar: ['دجاج', 'ارنب', 'براع', 'اذن', 'سلاح', 'سيف', 'قوس', 'هجوم'],
      tr: ['tavuk', 'tavsan', 'ceviklik', 'izin', 'silah', 'kilic', 'yay', 'saldir'],
    },
    a: {
      ru: ['Оружие даётся за ловкость: лови куриц на острове. Получишь разрешение — появится кнопка атаки.'],
      en: ["A weapon is earned with agility: catch chickens on the island. Once you get the permit, the attack button appears."],
      es: ["El arma se gana con agilidad: atrapa gallinas en la isla. Cuando obtengas el permiso, aparecerá el botón de ataque."],
      pt: ["A arma se ganha com agilidade: pegue galinhas na ilha. Ao receber a permissão, aparece o botão de ataque."],
      zh: ["武器靠敏捷换来：在岛上抓鸡。拿到许可后，就会出现攻击按钮。"],
      ja: ["武器は身のこなしで得るものだ：島で鶏を捕まえろ。許可を得れば攻撃ボタンが現れる。"],
      ko: ["무기는 민첩함으로 얻네: 섬에서 닭을 잡게. 허가를 받으면 공격 버튼이 나타나지."],
      hi: ["हथियार फुर्ती से मिलता है: द्वीप पर मुर्गियाँ पकड़ो। अनुमति मिलते ही हमले का बटन आ जाएगा।"],
      id: ["Senjata didapat dengan ketangkasan: tangkap ayam di pulau. Setelah dapat izin, tombol serang akan muncul."],
      vi: ["Vũ khí có được nhờ sự nhanh nhẹn: bắt gà trên đảo. Có giấy phép rồi, nút tấn công sẽ hiện ra."],
      ar: ["السلاح يُنال بالبراعة: أمسك الدجاج في الجزيرة. وحين تنال الإذن يظهر زر الهجوم."],
      tr: ["Silah çeviklikle kazanılır: adada tavuk yakala. İzni alınca saldırı düğmesi çıkar."],
    } },

  { id: 'skeletons',
    keys: {
      ru: ['скелет', 'кладбищ'],
      en: ['skeleton', 'graveyard', 'cemetery', 'bones'],
      es: ['esquelet', 'cementerio'],
      pt: ['esquelet', 'cemiterio'],
      zh: ['骷髅', '骨头', '墓地', '坟'],
      ja: ['骸骨', 'スケルトン', '墓地'],
      ko: ['해골', '스켈레톤', '묘지'],
      hi: ['कंकाल', 'कब्रिस्तान', 'स्केलेटन'],
      id: ['kerangka', 'tengkorak', 'skeleton', 'kuburan', 'makam'],
      vi: ['bộ xương', 'xương', 'nghĩa địa'],
      ar: ['هيكل', 'هياكل', 'مقبر', 'عظم'],
      tr: ['iskelet', 'mezar'],
    },
    a: {
      ru: ['Кладбище скелетов — место для тех, у кого есть оружие. С костяных падает золото. Не лезь к нескольким сразу.'],
      en: ["The skeleton graveyard is for those who carry a weapon. Bony ones drop gold. Don’t take on several at once."],
      es: ["El cementerio de esqueletos es para quien tiene arma. Los huesudos sueltan oro. No te metas con varios a la vez."],
      pt: ["O cemitério de esqueletos é para quem tem arma. Os ossudos deixam cair ouro. Não encare vários de uma vez."],
      zh: ["骷髅墓地是有武器之人去的地方。骨头怪会掉金币。别同时招惹好几个。"],
      ja: ["骸骨の墓地は武器を持つ者の場所だ。骨の者どもは金貨を落とす。一度に何体も相手にするな。"],
      ko: ["해골 묘지는 무기를 가진 자의 자리라네. 뼈다귀들은 금화를 떨구지. 여럿에게 한꺼번에 덤비지 말게."],
      hi: ["कंकालों का कब्रिस्तान हथियार वालों के लिए है। हड्डीवाले सोना गिराते हैं। एक साथ कई से मत भिड़ना।"],
      id: ["Kuburan kerangka untuk mereka yang bersenjata. Yang bertulang menjatuhkan emas. Jangan lawan beberapa sekaligus."],
      vi: ["Nghĩa địa xương là nơi cho kẻ có vũ khí. Lũ xương rơi ra vàng. Đừng lao vào nhiều con cùng lúc."],
      ar: ["مقبرة الهياكل العظمية لمن يحمل سلاحًا. العظميون يُسقطون الذهب. لا تواجه عدة منهم دفعة واحدة."],
      tr: ["İskelet mezarlığı silahı olanlar içindir. Kemikliler altın düşürür. Aynı anda birkaçına dalma."],
    } },

  { id: 'gold',   // WIKI20 20.11: игра на золоте (1 CROWN = 100), третий ответ — как купить
    keys: {
      ru: ['золот', 'деньг', 'монет', 'сундук', 'на билет'],
      en: ['gold', 'money', 'coin', 'chest', 'balance'],
      es: ['oro', 'dinero', 'moneda', 'cofre', 'saldo'],
      pt: ['ouro', 'dinheiro', 'moeda', 'bau', 'saldo'],
      zh: ['金币', '金子', '黄金', '钱', '箱子', '余额'],
      ja: ['金貨', 'お金', 'ゴールド', '宝箱', '残高'],
      ko: ['금화', '골드', '돈', '상자', '잔고'],
      hi: ['सोना', 'सोने', 'पैसा', 'पैसे', 'सिक्के', 'संदूक', 'बैलेंस'],
      id: ['emas', 'uang', 'koin', 'peti', 'saldo'],
      vi: ['vàng', 'tiền', 'đồng xu', 'rương', 'số dư'],
      ar: ['ذهب', 'مال', 'نقود', 'عمل', 'صندوق', 'رصيد'],
      tr: ['altin', 'para', 'sandik', 'bakiye'],
    },
    a: {
      ru: ["Золото падает со скелетов и монстров и лежит в сумке. Перенеси его на склад своего квадрата — там оно в безопасности.", "Золото добывают охотой, торговлей на рынке и работой на лорда. В сумке оно не в безопасности (при гибели выпадает) — неси на склад.", "Золото — деньги игры. Купить его можно за CROWN или GRAM: нажми на счёт вверху, «Купить». 1 CROWN = 100 золота."],
      en: ["Gold drops from skeletons and monsters and stays in your bag. Move it to the storage of your square — there it is safe.", "Gold is earned by hunting, trading at the market and working for a lord. In the bag it isn’t safe (it drops when you die) — take it to storage.", "Gold is the game’s money. Buy it for CROWN or GRAM: tap your balance at the top, “Buy”. 1 CROWN = 100 gold."],
      es: ["El oro cae de esqueletos y monstruos y queda en tu bolsa. Pásalo al almacén de tu cuadrado: allí está a salvo.", "El oro se consigue cazando, comerciando en el mercado y trabajando para un señor. En la bolsa no está a salvo (cae al morir): llévalo al almacén.", "El oro es el dinero del juego. Cómpralo con CROWN o GRAM: toca tu saldo arriba, «Comprar». 1 CROWN = 100 de oro."],
      pt: ["O ouro cai de esqueletos e monstros e fica na bolsa. Passe para o armazém do seu quadrado — lá ele está seguro.", "Ouro se ganha caçando, negociando no mercado e trabalhando para um lorde. Na bolsa não está seguro (cai quando morre) — leve ao armazém.", "Ouro é o dinheiro do jogo. Compre com CROWN ou GRAM: toque no saldo no topo, «Comprar». 1 CROWN = 100 de ouro."],
      zh: ["金币从骷髅和怪物身上掉落，放在背包里。把它转到你方块的仓库——那里才安全。", "金币靠狩猎、市场交易和为领主干活获得。放在背包里不安全（死亡会掉落）——存进仓库。", "金币是游戏里的钱。可以用CROWN或GRAM购买：点屏幕上方的余额，“购买”。1 CROWN = 100金币。"],
      ja: ["金貨は骸骨や魔物が落とし、袋に入る。自分のマスの倉庫へ移せ——そこなら安全だ。", "金貨は狩り、市場での商い、領主のための仕事で稼ぐ。袋のままでは危うい（倒れると落とす）——倉庫へ運べ。", "金貨はこのゲームの金だ。CROWNかGRAMで買える：上の残高を押して「購入」。1 CROWN = 金貨100。"],
      ko: ["금화는 해골과 괴물에게서 떨어져 가방에 들어가네. 자네 칸의 창고로 옮기게 — 거기라면 안전하지.", "금화는 사냥, 시장 거래, 영주를 위한 일로 버네. 가방에 두면 안전하지 않으니(죽으면 떨어지네) 창고로 가져가게.", "금화는 게임의 돈이네. CROWN이나 GRAM으로 살 수 있지: 위쪽 잔고를 누르고 «구매». 1 CROWN = 금화 100."],
      hi: ["सोना कंकालों और राक्षसों से गिरता है और थैले में रहता है। उसे अपने वर्ग के गोदाम में रखो — वहाँ वह सुरक्षित है।", "सोना शिकार, बाज़ार में व्यापार और लॉर्ड के लिए काम से मिलता है। थैले में वह सुरक्षित नहीं (मरने पर गिर जाता है) — गोदाम में ले जाओ।", "सोना खेल का पैसा है। इसे CROWN या GRAM से ख़रीदो: ऊपर बैलेंस दबाओ, «ख़रीदें»। 1 CROWN = 100 सोना।"],
      id: ["Emas jatuh dari kerangka dan monster lalu masuk tas. Pindahkan ke gudang petakmu — di sana aman.", "Emas didapat dari berburu, berdagang di pasar, dan bekerja untuk lord. Di tas tidak aman (jatuh saat mati) — bawa ke gudang.", "Emas adalah uang permainan. Beli dengan CROWN atau GRAM: ketuk saldo di atas, «Beli». 1 CROWN = 100 emas."],
      vi: ["Vàng rơi từ bộ xương và quái vật rồi nằm trong túi. Hãy chuyển vào kho trên ô đất của ngươi — ở đó mới an toàn.", "Vàng kiếm được nhờ săn bắn, buôn bán ở chợ và làm việc cho lãnh chúa. Trong túi không an toàn (chết sẽ rơi) — mang vào kho.", "Vàng là tiền trong trò chơi. Mua bằng CROWN hoặc GRAM: chạm số dư ở trên, «Mua». 1 CROWN = 100 vàng."],
      ar: ["يسقط الذهب من الهياكل والوحوش ويبقى في حقيبتك. انقله إلى مخزن مربعك — هناك يكون آمنًا.", "يُكسب الذهب بالصيد والتجارة في السوق والعمل لدى لورد. في الحقيبة ليس آمنًا (يسقط عند الموت) — خذه إلى المخزن.", "الذهب هو مال اللعبة. اشترِه بـ CROWN أو GRAM: اضغط رصيدك في الأعلى، «شراء». 1 CROWN = 100 ذهب."],
      tr: ["Altın iskeletlerden ve canavarlardan düşer, çantanda durur. Onu karenin deposuna taşı — orada güvende.", "Altın avla, pazarda ticaretle ve bir lord için çalışarak kazanılır. Çantada güvende değil (ölünce düşer) — depoya götür.", "Altın oyunun parasıdır. CROWN ya da GRAM ile al: üstteki bakiyene dokun, «Satın al». 1 CROWN = 100 altın."],
    } },

  // Сводка 02.11: «Где портал?» рыцарь не понимал
  { id: 'portal',
    keys: {
      ru: ['портал'],
      en: ['portal'],
      es: ['portal'],
      pt: ['portal'],
      zh: ['传送门', '传送', '拱门'],
      ja: ['ポータル'],
      ko: ['포탈', '포털'],
      hi: ['पोर्टल'],
      id: ['portal'],
      vi: ['cổng dịch chuyển', 'portal'],
      ar: ['بواب', 'البوابه', 'بوابه'],
      tr: ['portal', 'gecit'],
    },
    a: {
      ru: ['Портал — арка на Острове Нубов, напротив места высадки. Откроется, когда пройдёшь квесты острова и купишь билет: тогда стрелка у ног доведёт до него.'],
      en: ["The portal is an arch on Noob Island, opposite the landing spot. It opens once you finish the island quests and buy a ticket; then the arrow at your feet leads there."],
      es: ["El portal es un arco en la Isla de Novatos, frente al desembarco. Se abre al terminar las misiones y comprar el billete; la flecha a tus pies te lleva."],
      pt: ["O portal é um arco na Ilha dos Novatos, em frente ao desembarque. Abre quando terminar as missões e comprar a passagem; a seta aos seus pés leva até lá."],
      zh: ["传送门是新手岛上的拱门，在登岛处对面。完成岛上任务并买好船票后它就会开启，脚下的箭头会带你过去。"],
      ja: ["ポータルは初心者島の上陸地点の向かいにあるアーチだ。島のクエストを終えて切符を買えば開き、足元の矢印が導く。"],
      ko: ["포털은 초보자 섬의 상륙 지점 맞은편에 있는 아치라네. 섬 퀘스트를 끝내고 배표를 사면 열리고, 발밑 화살표가 안내하지."],
      hi: ["पोर्टल नौसिखिया द्वीप पर उतरने की जगह के सामने एक मेहराब है। द्वीप के क्वेस्ट पूरे कर टिकट लो — तब खुलेगा, पैरों का तीर वहाँ ले जाएगा।"],
      id: ["Portal adalah lengkungan di Pulau Pemula, di seberang tempat mendarat. Terbuka setelah misi pulau selesai dan tiket dibeli; panah di kakimu menuntun ke sana."],
      vi: ["Cổng là vòm đá trên Đảo Tân Thủ, đối diện chỗ cập bến. Nó mở khi ngươi xong nhiệm vụ đảo và mua vé; mũi tên dưới chân sẽ dẫn tới."],
      ar: ["البوابة قوس في جزيرة المبتدئين مقابل مكان النزول. تُفتح حين تُنهي مهام الجزيرة وتشتري التذكرة، وسيقودك السهم عند قدميك إليها."],
      tr: ["Portal, Acemi Adası'nda iniş yerinin karşısındaki kemerdir. Ada görevlerini bitirip bileti alınca açılır; ayağındaki ok seni oraya götürür."],
    } },

  { id: 'ticket',
    keys: {
      ru: ['билет', 'материк', 'уплыть', 'отплы', 'переплы', 'плыть', 'купить билет', 'купи билет', 'покупк билет', 'где билет', 'билет с остр', 'уйти с остр', 'покинуть остр', 'выбраться с остр', 'уехать с остр', 'с остр', 'покинуть'],   // сводка 04.11: «как купить билет с острова» уходило в ответ про остров (ничья 1:1)
      en: ['ticket', 'mainland', 'continent', 'sail', 'leave the island'],
      es: ['billete', 'boleto', 'pasaje', 'continente', 'zarpar', 'navegar', 'salir de la isla'],
      pt: ['passagem', 'bilhete', 'continente', 'zarpar', 'navegar', 'sair da ilha'],
      zh: ['船票', '票', '大陆', '出海', '离开岛'],
      ja: ['切符', 'チケット', '大陸', '出航', '島を出'],
      ko: ['배표', '티켓', '대륙', '출항', '섬을 떠'],
      hi: ['टिकट', 'महाद्वीप', 'जहाज़', 'रवाना'],
      id: ['tiket', 'benua', 'berlayar', 'pergi dari pulau'],
      vi: ['vé', 'lục địa', 'ra khơi', 'rời đảo'],
      ar: ['تذكر', 'قار', 'ابحار', 'رحيل', 'مغادر'],
      tr: ['bilet', 'kita', 'yelken', 'adadan ayril'],
    },
    a: {
      ru: ['Билет — в квестах острова: корона → «Квесты». Сначала свиток Ратуши и оружие, потом там же кнопка билета: выбери материк, и лорд сразу окажется на нём. Остров после этого закроется, так что доделай дела.'],
      en: ["The mainland ticket is bought for gold in the island quests. Once you pick a mainland, the island closes to you, so finish your business first."],
      es: ["El billete al continente se compra con oro en las misiones de la isla. Al elegir continente, la isla se cierra para ti: termina antes lo pendiente."],
      pt: ["A passagem para o continente se compra com ouro nas missões da ilha. Ao escolher o continente, a ilha se fecha para você — termine tudo antes."],
      zh: ["去大陆的船票在岛上任务里用金币购买。选定大陆后，小岛就对你关闭了，所以先把事办完。"],
      ja: ["大陸への切符は島のクエストで金貨で買う。大陸を選べば島は閉ざされる。先にやり残しを片付けろ。"],
      ko: ["대륙행 배표는 섬 퀘스트에서 금화로 사네. 대륙을 고르면 섬은 닫히니, 할 일을 먼저 끝내게."],
      hi: ["महाद्वीप का टिकट द्वीप के क्वेस्ट में सोना से खरीदा जाता है। महाद्वीप चुनते ही द्वीप तुम्हारे लिए बंद हो जाएगा, तो पहले काम निपटा लो।"],
      id: ["Tiket ke benua dibeli dengan emas di misi pulau. Begitu memilih benua, pulau tertutup untukmu, jadi selesaikan urusanmu dulu."],
      vi: ["Vé đi lục địa mua bằng vàng trong nhiệm vụ trên đảo. Chọn lục địa rồi thì đảo sẽ đóng với ngươi, nên hãy xong việc trước."],
      ar: ["تذكرة القارة تُشترى بالذهب في مهام الجزيرة. متى اخترت القارة أُغلقت الجزيرة دونك، فأنهِ أمورك أولًا."],
      tr: ["Kıta bileti ada görevlerinde altın alınır. Kıtayı seçince ada sana kapanır, o yüzden önce işlerini bitir."],
    } },

  { id: 'continents',
    keys: {
      ru: ['лаби', 'соляри', 'понтолас', 'какой материк', 'куда плыть', 'выбра', 'лучше'],
      en: ['labia', 'solaria', 'pontolas', 'which mainland', 'which continent', 'choose', 'best', 'better'],
      es: ['labia', 'solaria', 'pontolas', 'que continente', 'cual continente', 'elegir', 'escoger', 'mejor'],
      pt: ['labia', 'solaria', 'pontolas', 'qual continente', 'escolher', 'melhor'],
      zh: ['拉比亚', '索拉里亚', '庞托拉斯', '哪个大陆', '选哪', '选择', '哪个好', 'labia', 'solaria', 'pontolas'],
      ja: ['ラビア', 'ソラリア', 'ポントラス', 'どの大陸', '選', 'おすすめ', 'labia', 'solaria', 'pontolas'],
      ko: ['라비아', '솔라리아', '폰톨라스', '어느 대륙', '어떤 대륙', '고르', '선택', '추천', 'labia', 'solaria', 'pontolas'],
      hi: ['लाबिया', 'सोलारिया', 'पोंटोलास', 'कौन सा महाद्वीप', 'चुन', 'बेहतर', 'labia', 'solaria', 'pontolas'],
      id: ['labia', 'solaria', 'pontolas', 'benua mana', 'pilih', 'terbaik', 'lebih baik'],
      vi: ['labia', 'solaria', 'pontolas', 'lục địa nào', 'chọn', 'tốt nhất'],
      ar: ['لابيا', 'سولاريا', 'بونتولاس', 'اي قار', 'اختار', 'افضل', 'labia', 'solaria', 'pontolas'],
      tr: ['labia', 'solaria', 'pontolas', 'hangi kita', 'sec', 'en iyi'],
    },
    a: {
      ru: ['Лабия — леса и дерево, Солярия — поля и еда, Понтолас — руда и камень. Выбирай по тому, чем хочешь заниматься.'],
      en: ["Labia is forests and wood, Solaria is fields and food, Pontolas is ore and stone. Choose by what you want to do."],
      es: ["Labia: bosques y madera; Solaria: campos y comida; Pontolas: mineral y piedra. Elige según a qué quieras dedicarte."],
      pt: ["Labia — florestas e madeira, Solaria — campos e comida, Pontolas — minério e pedra. Escolha pelo que você quer fazer."],
      zh: ["拉比亚——森林和木材，索拉里亚——田野和食物，庞托拉斯——矿石和石头。按你想做的事来选。"],
      ja: ["ラビアは森と木材、ソラリアは畑と食料、ポントラスは鉱石と石。やりたいことで選べ。"],
      ko: ["라비아는 숲과 나무, 솔라리아는 들판과 식량, 폰톨라스는 광석과 돌이네. 하고 싶은 일에 따라 고르게."],
      hi: ["लाबिया — जंगल और लकड़ी, सोलारिया — खेत और भोजन, पोंटोलास — अयस्क और पत्थर। जो करना चाहो, उसी हिसाब से चुनो।"],
      id: ["Labia — hutan dan kayu, Solaria — ladang dan makanan, Pontolas — bijih dan batu. Pilih sesuai yang ingin kau kerjakan."],
      vi: ["Labia — rừng và gỗ, Solaria — đồng ruộng và lương thực, Pontolas — quặng và đá. Hãy chọn theo việc ngươi muốn làm."],
      ar: ["لابيا غابات وخشب، وسولاريا حقول وطعام، وبونتولاس خام وحجر. اختر بحسب ما تريد أن تعمل به."],
      tr: ["Labia ormanlar ve odun, Solaria tarlalar ve yiyecek, Pontolas maden ve taş. Ne yapmak istiyorsan ona göre seç."],
    } },

  { id: 'kagun',
    keys: {
      ru: ['кагун', 'сурмаг', 'темн', 'тёмн'],
      en: ['kagun', 'surmag', 'dark', 'ruin'],
      es: ['kagun', 'surmag', 'oscur', 'ruina'],
      pt: ['kagun', 'surmag', 'sombri', 'escur', 'ruina'],
      zh: ['卡贡', '苏尔马格', '黑暗', '废墟', 'kagun', 'surmag'],
      ja: ['カグン', 'スルマグ', '闇', '廃墟', 'kagun', 'surmag'],
      ko: ['카군', '수르마그', '어둠', '폐허', 'kagun', 'surmag'],
      hi: ['कागुन', 'सुरमाग', 'अंधेर', 'खंडहर', 'kagun', 'surmag'],
      id: ['kagun', 'surmag', 'gelap', 'reruntuhan'],
      vi: ['kagun', 'surmag', 'bóng tối', 'tàn tích'],
      ar: ['كاغون', 'سورماغ', 'مظلم', 'اطلال', 'kagun', 'surmag'],
      tr: ['kagun', 'surmag', 'karanlik', 'harabe'],
    },
    a: {
      ru: ['Кагун — руины в Тёмных землях, там правит Сурмаг. Новичку туда рано, путник: окрепни сначала.'],
      en: ["Kagun is a ruin in the Dark Lands, where Surmag rules. It is too early for a newcomer, traveler: grow stronger first."],
      es: ["Kagun son ruinas en las Tierras Oscuras, donde reina Surmag. Es pronto para un novato, viajero: hazte fuerte primero."],
      pt: ["Kagun são ruínas nas Terras Sombrias, onde reina Surmag. É cedo para um novato, viajante: fortaleça-se primeiro."],
      zh: ["卡贡是黑暗之地的废墟，苏尔马格在那里称王。新手去还太早，旅人：先变强吧。"],
      ja: ["カグンは闇の地の廃墟、スルマグが支配する所だ。新参者には早い、旅の者よ。まず力をつけろ。"],
      ko: ["카군은 어둠의 땅에 있는 폐허로, 수르마그가 다스리네. 초보에겐 이르네, 나그네여: 먼저 강해지게."],
      hi: ["कागुन अंधेरी भूमि के खंडहर हैं, जहाँ सुरमाग राज करता है। नौसिखिए के लिए अभी जल्दी है, मुसाफ़िर: पहले मज़बूत बनो।"],
      id: ["Kagun adalah reruntuhan di Tanah Gelap, tempat Surmag berkuasa. Terlalu dini bagi pemula, pengembara: perkuat dirimu dulu."],
      vi: ["Kagun là tàn tích ở Vùng Đất Bóng Tối, nơi Surmag cai trị. Người mới đến đó còn quá sớm, lữ khách: hãy mạnh lên trước."],
      ar: ["كاغون أطلال في الأراضي المظلمة حيث يحكم سورماغ. الوقت مبكر على المبتدئ أيها المسافر: اشتدّ أولًا."],
      tr: ["Kagun, Karanlık Topraklar'daki harabelerdir; orada Surmag hüküm sürer. Acemi için erken, yolcu: önce güçlen."],
    } },

  { id: 'estate',
    keys: {
      ru: ['поместь', 'земл', 'аренд', 'налог', 'оброк', 'лорд'],
      en: ['estate', 'land', 'rent', 'tax', 'lord', 'tribute'],
      es: ['hacienda', 'finca', 'tierra', 'alquil', 'impuesto', 'tributo', 'señor', 'lord'],
      pt: ['propriedade', 'terra', 'terreno', 'alug', 'imposto', 'tributo', 'lorde', 'senhor'],
      zh: ['庄园', '土地', '租', '税', '领主'],
      ja: ['領地', '土地', '借り', 'レンタル', '税', '領主'],
      ko: ['영지', '땅', '토지', '임대', '세금', '영주'],
      hi: ['जागीर', 'ज़मीन', 'किराय', 'किराए', 'कर ', 'टैक्स', 'लॉर्ड'],
      id: ['tanah', 'sewa', 'pajak', 'upeti', 'tuan tanah', 'lord'],
      vi: ['điền trang', 'đất', 'thuê', 'thuế', 'lãnh chúa'],
      ar: ['ضيع', 'ارض', 'اراضي', 'ايجار', 'استئجار', 'ضريب', 'سيد', 'لورد'],
      tr: ['malikane', 'arazi', 'toprak', 'kira', 'vergi', 'lord'],
    },
    a: {
      ru: ['На материке свиток ставит твой квадрат на свободной земле. На ничьей земле половину за переработку берёт король, на земле лорда — лорд по своей ставке от 1 до 70%. На тесте землю не продают, её берут в аренду.'],
      en: ["On the mainland the scroll sets your square on free land. On unowned land the king takes half of processing, on a lord’s land the lord at his rate of 1–70%. In the test land is rented, not sold."],
      es: ["En el continente el pergamino pone tu cuadrado en tierra libre. En tierra de nadie el rey cobra la mitad del procesamiento; en la de un señor, el señor a su tasa. En la prueba se alquila, no se vende."],
      pt: ["No continente o pergaminho põe seu quadrado em terra livre. Em terra sem dono o rei leva metade do processamento; na de um lorde, o lorde, pela taxa dele. No teste a terra é alugada, não vendida."],
      zh: ["在大陆上，卷轴会把你的方块放到空地上。无主之地，国王抽取加工的一半；领主的土地，由领主按自己的税率抽取。测试期间土地不出售，只能租用。"],
      ja: ["大陸では巻物で空いた土地に自分のマスを置く。無主の地では王が加工の半分を、領主の地では領主が自らの率で取る。テスト中は土地は売られず、借りるものだ。"],
      ko: ["대륙에서 두루마리는 빈 땅에 자네 칸을 세우네. 주인 없는 땅에선 왕이 가공의 절반을, 영주의 땅에선 영주가 제 세율로 가져가지. 테스트 중엔 땅을 팔지 않고 빌려주네."],
      hi: ["महाद्वीप पर स्क्रॉल तुम्हारा वर्ग खाली ज़मीन पर रखता है। बेमालिक ज़मीन पर राजा प्रसंस्करण का आधा लेता है, लॉर्ड की ज़मीन पर लॉर्ड अपनी दर से। टेस्ट में ज़मीन किराए पर मिलती है।"],
      id: ["Di benua, gulungan menaruh kotakmu di tanah kosong. Di tanah tak bertuan raja mengambil separuh hasil olahan; di tanah tuan tanah, sesuai tarifnya. Saat tes tanah disewa, tidak dijual."],
      vi: ["Trên lục địa, cuộn giấy đặt ô của ngươi lên đất trống. Đất vô chủ: vua lấy 1/2 phần chế biến; đất lãnh chúa: lãnh chúa lấy theo mức riêng. Khi thử nghiệm đất chỉ cho thuê, không bán."],
      ar: ["في القارة تضع اللفافة مربعك على أرض حرة. في الأرض المشاع يأخذ الملك نصف المعالجة، وفي أرض السيد يأخذ السيد بنسبته. في الاختبار لا تُباع الأرض بل تُستأجر."],
      tr: ["Kıtada parşömen kareni boş araziye kurar. Sahipsiz arazide kral işlemenin yarısını, bir lordun arazisinde lord kendi oranını alır. Testte arazi satılmaz, kiralanır."],
    } },

  { id: 'deposit',
    keys: {
      ru: ['месторожд', 'сырь', 'перерабо', 'лесопил', 'мельниц', 'шахт'],
      en: ['deposit', 'raw', 'process', 'sawmill', 'mill', 'mine', 'ring'],
      es: ['yacimiento', 'materia prima', 'procesa', 'aserradero', 'molino', 'mina'],
      pt: ['jazida', 'materia prima', 'processa', 'serraria', 'moinho', 'mina'],
      zh: ['矿区', '原料', '加工', '锯木厂', '磨坊', '矿井', '矿'],
      ja: ['鉱床', '原料', '加工', '製材所', '粉ひき', '鉱山'],
      ko: ['채굴지', '원료', '가공', '제재소', '방앗간', '광산'],
      hi: ['खदान', 'कच्चा माल', 'प्रसंस्करण', 'आरा मिल', 'चक्की'],
      id: ['tambang', 'bahan mentah', 'pengolahan', 'olah', 'penggergajian', 'penggilingan'],
      vi: ['mỏ', 'nguyên liệu', 'chế biến', 'xưởng cưa', 'cối xay'],
      ar: ['منجم', 'خام', 'معالج', 'منشر', 'طاحون'],
      tr: ['maden', 'ham madde', 'hammadde', 'isleme', 'kereste', 'degirmen'],
    },
    a: {
      ru: ['В центре материка — королевское месторождение: стой в кольце, сырьё идёт в руки. Собирать можно только на своём материке, на чужом только торговать на рынке. Из сырья строится переработка — лесопилка, мельница или шахта.'],
      en: ["In the heart of the mainland is the royal deposit: stand in the ring and raw materials come to your hands. You can gather only on your own mainland; on others you can only trade at the market. From them you build processing — a sawmill, mill or mine."],
      es: ["En el centro del continente está el yacimiento real: quédate en el anillo y la materia prima llega a tus manos. Con ella se construye un aserradero, molino o mina."],
      pt: ["No centro do continente fica a jazida real: fique no anel e a matéria-prima vem às mãos. Com ela se constrói o processamento — serraria, moinho ou mina."],
      zh: ["大陆中央是皇家矿区：站在圈里，原料就会到手。用原料建造加工设施——锯木厂、磨坊或矿井。"],
      ja: ["大陸の中心には王家の鉱床がある：輪の中に立てば原料が手に入る。原料から加工施設——製材所、粉ひき小屋、鉱山を建てる。"],
      ko: ["대륙 중앙에는 왕실 채굴지가 있네: 고리 안에 서면 원료가 손에 들어오지. 원료로 가공 시설 — 제재소, 방앗간, 광산 — 을 짓네."],
      hi: ["महाद्वीप के बीच में शाही खदान-क्षेत्र है: घेरे में खड़े रहो, कच्चा माल हाथ में आएगा। उससे प्रसंस्करण बनता है — आरा मिल, चक्की या खदान।"],
      id: ["Di tengah benua ada tambang kerajaan: berdiri di lingkaran, bahan mentah masuk ke tangan. Dari situ dibangun pengolahan — penggergajian, penggilingan, atau tambang."],
      vi: ["Giữa lục địa có mỏ hoàng gia: đứng trong vòng, nguyên liệu sẽ vào tay. Từ nguyên liệu xây xưởng chế biến — xưởng cưa, cối xay hoặc hầm mỏ."],
      ar: ["في وسط القارة منجم ملكي: قف داخل الحلقة فتأتيك المادة الخام. ومنها تُبنى منشآت المعالجة — منشرة أو طاحونة أو منجم."],
      tr: ["Kıtanın ortasında kraliyet maden yatağı var: halkada dur, ham madde eline gelir. Ondan işleme tesisi kurulur — kereste atölyesi, değirmen ya da maden ocağı."],
    } },

  { id: 'workers',
    keys: {
      ru: ['рабоч', 'работник', 'нанять', 'люди', 'жител'],
      en: ['worker', 'hire', 'people', 'resident', 'villager'],
      es: ['trabajador', 'obrero', 'contratar', 'gente', 'habitante', 'aldeano'],
      pt: ['trabalhador', 'operario', 'contratar', 'gente', 'pessoas', 'morador', 'habitante'],
      zh: ['工人', '雇', '居民', '人手'],
      ja: ['労働者', '働き手', '雇', '住民'],
      ko: ['일꾼', '노동자', '고용', '주민'],
      hi: ['मज़दूर', 'कामगार', 'निवासी', 'लोग'],
      id: ['pekerja', 'buruh', 'penduduk', 'warga'],
      vi: ['công nhân', 'thuê người', 'cư dân', 'dân'],
      ar: ['عامل', 'عمال', 'توظيف', 'سكان', 'ناس'],
      tr: ['isci', 'sakin', 'insan'],
    },
    a: {
      ru: ["Рабочие носят и добывают ресурсы за тебя, ночью отдыхают и трудятся, даже когда тебя нет. Они бывают из стартер-пака, нанятые, а ещё до трёх можно купить на Рынке рабов — всего шесть мест."],
      en: ["Workers gather and carry resources for you, rest at night and work even while you're away. They come from starter packs, can be hired, and up to three can be bought at the Slave Market — six places in all."],
      es: ["Los trabajadores recogen y llevan recursos por ti, descansan de noche y trabajan aunque no estés. Vienen de los packs de inicio, se pueden contratar y hasta tres se compran en el Mercado de esclavos: seis plazas en total."],
      pt: ["Os trabalhadores coletam e carregam recursos por você, descansam à noite e trabalham mesmo quando você não está. Vêm dos pacotes iniciais, podem ser contratados e até três se compram no Mercado de escravos — seis vagas no total."],
      zh: ["工人替你采集和搬运资源，夜里休息，你不在时也会干活。他们来自新手包，也可以雇佣，奴隶市场还能买最多三个——一共六个位置。"],
      ja: ["働き手はお前の代わりに資源を集めて運び、夜は休み、お前がいなくても働く。スターターパックから来る者、雇う者、奴隷市場で三人まで買える者——全部で六枠だ。"],
      ko: ["일꾼은 자네 대신 자원을 모으고 나르며, 밤엔 쉬고 자네가 없어도 일하네. 스타터 팩에서 오거나 고용할 수 있고, 노예 시장에서 셋까지 살 수 있지 — 모두 여섯 자리라네."],
      hi: ["मज़दूर तुम्हारे लिए संसाधन जुटाते और ढोते हैं, रात को आराम करते हैं और तुम्हारे न होने पर भी काम करते हैं। वे स्टार्टर पैक से आते हैं, किराये पर रखे जा सकते हैं और गुलाम बाज़ार से तीन तक खरीदे जा सकते हैं — कुल छह जगहें।"],
      id: ["Pekerja mengumpulkan dan mengangkut sumber daya untukmu, beristirahat malam hari dan tetap bekerja saat kau pergi. Mereka datang dari paket awal, bisa disewa, dan sampai tiga bisa dibeli di Pasar budak — enam tempat semuanya."],
      vi: ["Công nhân thu gom và khuân vác tài nguyên cho ngươi, ban đêm nghỉ và vẫn làm việc khi ngươi vắng mặt. Họ đến từ gói khởi đầu, có thể thuê, và mua tối đa ba người ở Chợ nô lệ — tổng cộng sáu chỗ."],
      ar: ["العمال يجمعون الموارد ويحملونها عنك، يرتاحون ليلًا ويعملون حتى في غيابك. يأتون من حزم البداية، ويمكن استئجارهم، ويُشترى حتى ثلاثة من سوق العبيد — ستة أماكن في المجموع."],
      tr: ["İşçiler senin yerine kaynak toplar ve taşır, gece dinlenir, sen yokken de çalışır. Başlangıç paketlerinden gelir, kiralanabilir ve Köle pazarından üçe kadar alınabilir — toplam altı yer."],
    } },

  { id: 'pet',
    keys: {
      ru: ['питом', 'ишак', 'лошад', 'конь', 'коня', 'верх'],
      en: ['pet', 'donkey', 'horse', 'mount', 'ride'],
      es: ['mascota', 'burro', 'caballo', 'montura', 'montar'],
      pt: ['pet', 'burro', 'cavalo', 'montaria', 'montar'],
      zh: ['宠物', '驴', '骑', '坐骑'],
      ja: ['ペット', 'ロバ', '馬', '騎乗', '乗り'],
      ko: ['펫', '애완', '당나귀', '탈것', '승마'],
      hi: ['पालतू', 'गधा', 'घोड़', 'सवारी', 'पेट'],
      id: ['peliharaan', 'keledai', 'kuda', 'tunggang', 'pet'],
      vi: ['thú cưng', 'lừa', 'ngựa', 'cưỡi', 'pet'],
      ar: ['اليف', 'حمار', 'حصان', 'ركوب', 'خيل'],
      tr: ['evcil', 'esek', 'at ', 'binek'],
    },
    a: {
      ru: ['Ишак или лошадь возят тебя быстрее, и в руки верхом помещается больше. Слот питомца открывается по ходу квестов острова.'],
      en: ["A donkey or horse carries you faster, and you hold more when mounted. The pet slot opens as you progress through the island quests."],
      es: ["Un burro o un caballo te llevan más rápido, y montado cargas más. La ranura de mascota se abre al avanzar en las misiones de la isla."],
      pt: ["Um burro ou cavalo te leva mais rápido, e montado você carrega mais. O espaço do pet abre conforme avança nas missões da ilha."],
      zh: ["驴或马能让你走得更快，骑着时手里能拿更多。宠物栏会随着岛上任务的推进而解锁。"],
      ja: ["ロバか馬に乗れば速く進め、騎乗中は多く持てる。ペット枠は島のクエストを進めると開く。"],
      ko: ["당나귀나 말은 자네를 더 빨리 태워 주고, 타고 있으면 더 많이 들 수 있네. 펫 슬롯은 섬 퀘스트를 진행하며 열리지."],
      hi: ["गधा या घोड़ा तुम्हें तेज़ ले जाता है, और सवारी पर ज़्यादा सामान आता है। पालतू का स्लॉट द्वीप के क्वेस्ट आगे बढ़ने पर खुलता है।"],
      id: ["Keledai atau kuda membawamu lebih cepat, dan saat menunggang kau bisa membawa lebih banyak. Slot peliharaan terbuka seiring misi pulau."],
      vi: ["Lừa hoặc ngựa chở ngươi nhanh hơn, và khi cưỡi thì mang được nhiều hơn. Ô thú cưng mở ra khi làm tiếp nhiệm vụ trên đảo."],
      ar: ["الحمار أو الحصان يحملانك أسرع، وتحمل يداك أكثر وأنت راكب. خانة الحيوان الأليف تُفتح مع تقدم مهام الجزيرة."],
      tr: ["Eşek ya da at seni daha hızlı taşır, binerken eline daha çok sığar. Evcil hayvan yuvası ada görevleri ilerledikçe açılır."],
    } },

  // Олег 19.10: рынок под шатром у королевского месторождения каждого материка и в Кагуне
  { id: 'market',
    keys: {
      ru: ['рынок', 'рынк', 'торгов', 'торг', 'продат', 'прода', 'купит', 'покуп', 'шатр', 'шатё', 'лот', 'комисси', 'выручк'],
      en: ['market', 'trade', 'sell', 'buy', 'tent', 'lot', 'fee', 'commission'],
      es: ['mercado', 'vender', 'comprar', 'comerci', 'carpa', 'comision'],
      pt: ['mercado', 'vender', 'comprar', 'negoci', 'tenda', 'taxa'],
      zh: ['市场', '交易', '卖', '买', '帐篷', '手续费'],
      ja: ['市場', '取引', '売', '買', 'テント', '手数料'],
      ko: ['시장', '거래', '팔', '구매', '천막', '수수료'],
      hi: ['बाज़ार', 'व्यापार', 'बेच', 'खरीद', 'तंबू', 'शुल्क'],
      id: ['pasar', 'dagang', 'jual', 'beli', 'tenda', 'biaya'],
      vi: ['chợ', 'buôn bán', 'bán', 'mua', 'lều', 'phí'],
      ar: ['سوق', 'تجار', 'بيع', 'شراء', 'خيمة', 'رسوم'],
      tr: ['pazar', 'ticaret', 'sat', 'satin al', 'cadir', 'komisyon'],
    },
    a: {
      ru: ['Рынок — шатёр у королевского месторождения каждого материка и в центре Кагуна, работает днём. Зайди под шатёр с ношей — выставишь её по своей цене; покупают за золото из сумки, выручка тоже приходит в сумку. Игра берёт 1% со сделки: 0,5% товара с покупателя и 0,5% золото с продавца.',
           'Собирать сырьё можно только на своём материке. Пришёл на чужой — там только торгуешь: продай свой излишек на рынке и купи то, чего у тебя нет. Комиссия 1%: по 0,5% с товара и с CROWN.'],
      en: ["The market is a tent by the royal deposit of each mainland and in the center of Kagun, open by day. Walk under it carrying goods to list them at your price; buyers pay from their purse and the proceeds go to the seller's purse. The game takes 1% per deal: 0.5% of the goods from the buyer and 0.5% of the gold from the seller.",
           "You can gather raw materials only on your own mainland. On another mainland you can only trade: sell your surplus at the market and buy what you lack. Fee 1%: 0.5% of goods and 0.5% of CROWN."],
      es: ["El mercado es una carpa junto al yacimiento real de cada continente y en el centro de Kagun, abre de día. Entra con carga para ponerla a tu precio; se paga con oro de la bolsa y lo ganado va a la bolsa. Comisión 1%: 0,5% de la mercancía al comprador y 0,5% del oro al vendedor. Solo recolectas en tu continente; en otros solo comercias."],
      pt: ["O mercado é uma tenda junto à jazida real de cada continente e no centro de Kagun, abre de dia. Entre com carga para anunciá-la ao seu preço; paga-se com ouro da bolsa e o lucro vai para a bolsa. Taxa 1%: 0,5% da mercadoria do comprador e 0,5% do ouro do vendedor. Só se coleta no seu continente; nos outros só se negocia."],
      zh: ["市场是每块大陆皇家矿区旁和卡贡中心的帐篷，白天开放。带着货物走进帐篷即可按自己的价格挂售；用钱袋里的金币购买，卖得的金币也进钱袋。每笔交易收1%：买方扣0.5%货物，卖方扣0.5%金币。只能在自己的大陆采集，到别的大陆只能交易。"],
      ja: ["市場は各大陸の王の鉱床のそばとカグンの中央にあるテントで、昼に開く。荷を持って入れば自分の値で出品できる。支払いは財布の金貨、売上も財布に入る。手数料1%：買い手から商品の0.5%、売り手から金貨の0.5%。採集は自分の大陸のみ、他の大陸では取引だけだ。"],
      ko: ["시장은 각 대륙 왕실 광산 옆과 카군 중앙의 천막이고 낮에 열리네. 짐을 들고 들어가면 원하는 값에 내놓을 수 있지. 지갑의 금화로 사고, 판매 대금도 지갑으로 들어오네. 수수료 1%: 구매자 상품 0.5%, 판매자 금화 0.5%. 채집은 자기 대륙에서만, 다른 대륙에선 거래만 가능하네."],
      hi: ["बाज़ार हर महाद्वीप की शाही खदान के पास और कागुन के बीच में एक तंबू है, दिन में खुलता है। माल लेकर अंदर जाओ और अपनी कीमत पर रखो; खरीद बटुए के सोना से होती है, कमाई भी बटुए में आती है। शुल्क 1%: खरीदार से 0.5% माल, विक्रेता से 0.5% सोना। इकट्ठा सिर्फ़ अपने महाद्वीप पर, दूसरों पर सिर्फ़ व्यापार।"],
      id: ["Pasar adalah tenda di dekat tambang kerajaan tiap benua dan di pusat Kagun, buka siang hari. Masuk sambil membawa barang untuk menjualnya dengan hargamu; pembeli bayar dari dompet, hasil penjualan juga masuk dompet. Biaya 1%: 0,5% barang dari pembeli dan 0,5% emas dari penjual. Mengumpulkan hanya di benuamu; di benua lain hanya berdagang."],
      vi: ["Chợ là chiếc lều cạnh mỏ hoàng gia của mỗi lục địa và ở trung tâm Kagun, mở ban ngày. Mang hàng vào lều để bày bán với giá của ngươi; trả bằng vàng trong ví, tiền bán cũng vào ví. Phí 1%: 0,5% hàng của người mua và 0,5% vàng của người bán. Chỉ khai thác trên lục địa của mình; ở lục địa khác chỉ buôn bán."],
      ar: ["السوق خيمة عند المنجم الملكي في كل قارة وفي وسط كاغون، تفتح نهارًا. ادخلها حاملًا البضاعة لتعرضها بسعرك؛ الشراء بالذهب المحفظة والعائد يالذهب إلى المحفظة. الرسوم 1%: 0.5% من البضاعة على المشتري و0.5% من الذهب على البائع. الجمع في قارتك فقط، وفي غيرها التجارة فقط."],
      tr: ["Pazar, her kıtanın kraliyet madeninin yanında ve Kagun'un ortasında bir çadırdır, gündüz açıktır. Yükle içeri gir, kendi fiyatına sat; alıcı keseden öder, kazanç da keseye gelir. Komisyon %1: alıcıdan malın %0,5'i, satıcıdan altın %0,5'i. Yalnızca kendi kıtanda toplarsın; başka kıtada sadece ticaret yaparsın."],
    } },

  { id: 'earn',
    keys: {
      ru: ['заработ', 'зараб', 'доход', 'богат', 'ваканси'],
      en: ['earn', 'earn gold', 'income', 'rich', 'job', 'vacanc', 'make money'],
      es: ['ganar', 'ganar oro', 'gano', 'ingreso', 'rico', 'comerci', 'mercado', 'vender', 'comprar', 'trabajo', 'vacante'],
      pt: ['ganhar', 'ganhar ouro', 'ganho', 'renda', 'rico', 'comerci', 'negoci', 'mercado', 'vender', 'comprar', 'vaga', 'emprego'],
      zh: ['赚', '收入', '发财', '交易', '市场', '卖', '买', '招聘', '工作'],
      ja: ['稼', '収入', '金持ち', '取引', '市場', '売', '買', '求人', '仕事'],
      ko: ['돈 벌', '돈벌', '벌기', '벌어', '수입', '부자', '거래', '시장', '팔', '구매', '구인', '일자리'],
      hi: ['कमा', 'आमदनी', 'अमीर', 'व्यापार', 'बाज़ार', 'बेच', 'खरीद', 'नौकरी'],
      id: ['hasil', 'cuan', 'penghasilan', 'kaya', 'dagang', 'pasar', 'jual', 'beli', 'lowongan', 'kerja'],
      vi: ['kiếm tiền', 'kiếm', 'thu nhập', 'giàu', 'buôn bán', 'chợ', 'bán', 'mua', 'việc làm'],
      ar: ['كسب', 'اكسب', 'ربح', 'دخل', 'غني', 'تجار', 'سوق', 'بيع', 'شراء', 'اشتري', 'وظيف'],
      tr: ['kazan', 'para kazan', 'altin kazan', 'gelir', 'zengin', 'ticaret', 'pazar', 'sat', 'al ', 'is ilan'],
    },
    a: {
      ru: ['Заработать можно добычей и переработкой, торговлей на рынке, работой на лорда по вакансии, набегами на лагеря разбойников и охотой.',
           'Добывай то, чем богат твой материк, лишнее продавай на рынке, а недостающее покупай. Можно и наняться к лорду за CROWN в час.'],
      en: ["You can earn by gathering and processing, trading at the market, taking a lord’s job opening, raiding bandit camps and hunting.",
           "Gather what your mainland is rich in, sell the surplus at the market and buy what you lack. You can also hire on with a lord for CROWN per hour."],
      es: ["Se gana extrayendo y procesando, comerciando en el mercado, trabajando para un señor por vacante, asaltando campamentos de bandidos y cazando.",
           "Extrae aquello en lo que es rico tu continente, vende lo sobrante en el mercado y compra lo que falte. También puedes servir a un señor por CROWN la hora."],
      pt: ["Dá para ganhar extraindo e processando, negociando no mercado, trabalhando para um lorde por vaga, atacando acampamentos de bandidos e caçando.",
           "Extraia o que seu continente tem de sobra, venda o excedente no mercado e compre o que falta. Também dá para servir um lorde por CROWN por hora."],
      zh: ["赚钱的路子有：采集和加工、市场交易、应聘为领主干活、袭击强盗营地，还有狩猎。",
           "开采你所在大陆盛产的东西，多余的拿去市场卖，缺的就买。也可以受雇于领主，按小时领CROWN。"],
      ja: ["稼ぐ道は、採集と加工、市場での商い、領主の求人での仕事、山賊の野営地への襲撃、そして狩りだ。",
           "自分の大陸に豊富な物を採り、余りは市場で売り、足りない物は買え。領主に雇われて時給の金貨を得る手もある。"],
      ko: ["채집과 가공, 시장 거래, 영주의 구인에 따른 일, 도적 야영지 습격, 그리고 사냥으로 돈을 벌 수 있네.",
           "자네 대륙에 풍부한 것을 캐고, 남는 건 시장에 팔고 모자란 건 사게. 영주에게 고용되어 시간당 CROWN를 받을 수도 있지."],
      hi: ["कमाई होती है खनन और प्रसंस्करण से, बाज़ार में व्यापार से, लॉर्ड की नौकरी से, डाकुओं के डेरों पर छापों से और शिकार से।",
           "जिसमें तुम्हारा महाद्वीप धनी है वह निकालो, फालतू बाज़ार में बेचो और कमी वाला खरीदो। लॉर्ड के यहाँ घंटे के CROWN पर काम भी कर सकते हो।"],
      id: ["Kau bisa menghasilkan dari menambang dan mengolah, berdagang di pasar, kerja untuk tuan tanah lewat lowongan, menyerbu kemah bandit, dan berburu.",
           "Kumpulkan yang melimpah di benuamu, jual kelebihannya di pasar dan beli yang kurang. Bisa juga bekerja pada tuan tanah demi CROWN per jam."],
      vi: ["Có thể kiếm tiền bằng khai thác và chế biến, buôn bán ở chợ, nhận việc của lãnh chúa, đột kích trại cướp và săn bắn.",
           "Khai thác thứ lục địa của ngươi dồi dào, bán phần dư ở chợ và mua thứ còn thiếu. Cũng có thể làm thuê cho lãnh chúa lấy CROWN theo giờ."],
      ar: ["يمكنك الكسب بالاستخراج والمعالجة، والتجارة في السوق، والعمل لدى سيد عبر وظيفة شاغرة، والإغارة على مخيمات اللصوص، والصيد.",
           "استخرج ما تزخر به قارتك، وبع الفائض في السوق واشترِ الناقص. ويمكنك أيضًا العمل لدى سيد مقابل CROWN في الساعة."],
      tr: ["Toplama ve işlemeyle, pazarda ticaretle, bir lordun ilanındaki işte çalışarak, haydut kamplarına baskınla ve avla kazanabilirsin.",
           "Kıtanın bol olduğu şeyi topla, fazlasını pazarda sat, eksiğini satın al. Bir lorda saatlik CROWN çalışabilirsin de."],
    } },

  { id: 'army',
    keys: {
      ru: ['армия', 'войск', 'набег', 'разбойн', 'лагер', 'ополчен', 'эпох', 'порох'],
      en: ['army', 'troop', 'raid', 'bandit', 'camp', 'militia', 'soldier', 'epoch', 'era ', 'eras ', 'gunpowder'],
      es: ['ejercito', 'tropa', 'asalt', 'bandido', 'campamento', 'soldado'],
      pt: ['exercito', 'tropa', 'bandido', 'acampamento', 'soldado', 'milicia'],
      zh: ['军队', '部队', '袭击', '强盗', '营地', '士兵'],
      ja: ['軍隊', '兵', '襲撃', '山賊', '盗賊', '野営地'],
      ko: ['군대', '병사', '습격', '도적', '야영지'],
      hi: ['सेना', 'फ़ौज', 'छापा', 'छापे', 'डाकू', 'डेरा', 'सैनिक'],
      id: ['tentara', 'pasukan', 'serbu', 'bandit', 'kemah', 'prajurit'],
      vi: ['quân đội', 'quân', 'đột kích', 'cướp', 'trại', 'lính'],
      ar: ['جيش', 'جند', 'غار', 'اغار', 'لصوص', 'مخيم', 'جنود'],
      tr: ['ordu', 'asker', 'baskin', 'haydut', 'kamp'],
    },
    a: {
      ru: ["Армии, набегов и эпох в мире нет, путник: это старые слухи. Твой путь — квадрат, дом, переработка и задания в журнале 📜. Сила — в твоём оружии, питомце и друзьях."],
      en: ["There is no army, no raids and no eras in this world, traveller: those are old rumours. Your path is your square, house, workshop and the tasks in the 📜 journal. Your strength is your weapon, your pet and your friends."],
      es: ["En este mundo no hay ejército, ni asaltos, ni eras, viajero: son rumores viejos. Tu camino es tu cuadrado, tu casa, tu taller y las tareas del diario 📜. Tu fuerza está en tu arma, tu mascota y tus amigos."],
      pt: ["Neste mundo não há exército, nem ataques, nem eras, viajante: são boatos antigos. Teu caminho é o quadrado, a casa, a oficina e as tarefas do diário 📜. Tua força está na arma, no mascote e nos amigos."],
      zh: ["旅人，这个世界没有军队、没有袭击，也没有时代：那都是旧传闻。你的路是方块、房屋、加工坊和📜日志里的任务。你的力量在于武器、宠物和朋友。"],
      ja: ["旅人よ、この世界に軍隊も襲撃も時代もない。古い噂だ。お前の道はマス、家、工房、そして📜日誌の任務だ。力は武器と相棒と友にある。"],
      ko: ["나그네여, 이 세계엔 군대도 습격도 시대도 없네. 옛 소문일 뿐이지. 자네의 길은 칸, 집, 가공소, 그리고 📜 일지의 임무라네. 힘은 무기와 펫과 친구에게 있네."],
      hi: ["यात्री, इस दुनिया में न सेना है, न छापे, न युग: ये पुरानी अफ़वाहें हैं। तुम्हारा रास्ता है वर्ग, घर, कारखाना और 📜 जर्नल के काम। ताक़त तुम्हारे हथियार, पालतू और दोस्तों में है।"],
      id: ["Di dunia ini tak ada tentara, serbuan, atau zaman, pengembara: itu kabar lama. Jalanmu adalah petak, rumah, bengkel, dan tugas di jurnal 📜. Kekuatanmu ada pada senjata, peliharaan, dan teman."],
      vi: ["Lữ khách, thế giới này không có quân đội, đột kích hay thời đại: đó là tin đồn cũ. Con đường của ngươi là ô đất, nhà, xưởng và nhiệm vụ trong nhật ký 📜. Sức mạnh nằm ở vũ khí, thú cưng và bạn bè."],
      ar: ["لا جيش ولا غارات ولا عصور في هذا العالم أيها المسافر: هذه شائعات قديمة. طريقك هو مربعك وبيتك وورشتك ومهام السجل 📜. قوتك في سلاحك وحيوانك وأصدقائك."],
      tr: ["Bu dünyada ordu, baskın ya da çağ yok yolcu: bunlar eski söylentiler. Yolun karen, evin, atölyen ve 📜 günlükteki görevler. Gücün silahında, evcil hayvanında ve dostlarında."],
    } },

  { id: 'build',
    keys: {
      ru: ['построй', 'стройк', 'дом', 'огород', 'амбар', 'улучш'],
      en: ['build', 'construct', 'house', 'garden', 'barn', 'upgrade', 'improve'],
      es: ['construi', 'construcc', 'casa', 'huerto', 'granero', 'mejorar'],
      pt: ['construi', 'construc', 'casa', 'horta', 'celeiro', 'melhorar', 'upar'],
      zh: ['建造', '建筑', '盖', '房屋', '房子', '菜园', '谷仓', '升级'],
      ja: ['建築', '建設', '建て', '家', '菜園', '納屋', '強化', 'アップグレード'],
      ko: ['건설', '건축', '짓', '집', '텃밭', '곳간', '업그레이드'],
      hi: ['निर्माण', 'बना', 'घर', 'बगीचा', 'खलिहान', 'अपग्रेड'],
      id: ['bangun', 'rumah', 'kebun', 'lumbung', 'tingkatkan', 'upgrade'],
      vi: ['xây', 'nhà', 'vườn', 'kho thóc', 'nâng cấp'],
      ar: ['بناء', 'ابني', 'بيت', 'بيوت', 'منزل', 'بستان', 'حظير', 'تطوير', 'ترقي'],
      tr: ['insa', 'yapi', 'ev ', 'bostan', 'ambar', 'gelistir', 'yukselt'],
    },
    a: {
      ru: ['Стройка — в короне, раздел «Стройка»: дома дают жителей, огород и амбар — еду и запасы. Постройки улучшаются ресурсами.'],
      en: ["Building is in the crown, “Build” section: houses give residents, the garden and barn give food and stores. Buildings are upgraded with resources."],
      es: ["Construir está en la corona, sección «Construcción»: las casas dan habitantes; el huerto y el granero, comida y reservas. Se mejoran con recursos."],
      pt: ["Construção fica na coroa, seção «Construção»: casas dão moradores; horta e celeiro, comida e estoques. As construções melhoram com recursos."],
      zh: ["建造在王冠里的「建造」栏目：房屋提供居民，菜园和谷仓提供食物和储备。建筑可用资源升级。"],
      ja: ["建築は王冠の「建築」の項にある：家は住民を、菜園と納屋は食料と蓄えを生む。建物は資源で強化できる。"],
      ko: ["건설은 왕관의 «건설» 메뉴에 있네: 집은 주민을, 텃밭과 곳간은 식량과 비축을 주지. 건물은 자원으로 업그레이드하네."],
      hi: ["निर्माण ताज के «निर्माण» खंड में है: घर निवासी देते हैं, बगीचा और खलिहान भोजन व भंडार। इमारतें संसाधनों से बेहतर होती हैं।"],
      id: ["Bangunan ada di mahkota, bagian «Bangun»: rumah memberi penduduk, kebun dan lumbung memberi makanan dan cadangan. Bangunan ditingkatkan dengan sumber daya."],
      vi: ["Xây dựng nằm trong vương miện, mục «Xây dựng»: nhà cho cư dân, vườn rau và kho thóc cho lương thực và dự trữ. Công trình nâng cấp bằng tài nguyên."],
      ar: ["البناء في التاج، قسم «البناء»: البيوت تمنح السكان، والبستان والحظيرة يمنحان الطعام والمؤن. وتُطوَّر المباني بالموارد."],
      tr: ["İnşaat taçta, «İnşaat» bölümünde: evler sakin verir, bostan ve ambar yiyecek ve stok. Yapılar kaynaklarla geliştirilir."],
    } },

  // Олег 31.10 (сводка): «как поднять уровень», «прокачка» — опыт за монстров делится на облик, оружие, щит, лошадь и питомца (killXp)
  { id: 'level',
    keys: {
      ru: ['уровен', 'уровн', 'прокач', 'качат', 'качай', 'опыт', 'лвл', 'левел'],
      en: ['level', 'lvl', 'xp ', 'exp ', 'experience', 'grind'],
      es: ['nivel', 'experiencia', 'subir de'],
      pt: ['nivel', 'experiencia', 'upar'],
      zh: ['等级', '升级', '经验', '练级'],
      ja: ['レベル', '経験値', 'レベル上げ'],
      ko: ['레벨', '경험치', '렙업'],
      hi: ['स्तर', 'लेवल', 'अनुभव'],
      id: ['level', 'naik level', 'pengalaman'],
      vi: ['cấp', 'lên cấp', 'kinh nghiệm'],
      ar: ['مستوى', 'خبر', 'ترقي'],
      tr: ['seviye', 'deneyim', 'tecrube'],
    },
    a: {
      ru: ['Уровень растёт от опыта за убитых монстров. Опыт делится на облик, оружие, щит, лошадь и питомца. Слабые монстры со временем перестают давать опыт — ищи посильнее.'],
      en: ["Levels grow from experience for slain monsters. It is shared among your look, weapon, shield, horse and pet. Weak monsters stop giving experience in time — seek stronger ones."],
      es: ["El nivel sube con la experiencia por monstruos abatidos. Se reparte entre aspecto, arma, escudo, caballo y mascota. Los débiles dejan de dar experiencia: busca rivales más fuertes."],
      pt: ["O nível sobe com a experiência por monstros abatidos. Ela se divide entre visual, arma, escudo, cavalo e mascote. Monstros fracos deixam de dar experiência — procure mais fortes."],
      zh: ["等级靠击杀怪物获得的经验提升。经验会分给外观、武器、盾牌、马和宠物。弱小的怪物渐渐不再给经验——去找更强的。"],
      ja: ["レベルは倒した魔物の経験値で上がる。経験値は姿、武器、盾、馬、ペットに分けられる。弱い魔物はやがて経験値をくれなくなる。もっと強い相手を探せ。"],
      ko: ["레벨은 쓰러뜨린 괴물의 경험치로 오르네. 경험치는 외형, 무기, 방패, 말, 펫에 나뉘지. 약한 괴물은 곧 경험치를 안 주니 더 센 놈을 찾게."],
      hi: ["स्तर मारे गए राक्षसों के अनुभव से बढ़ता है। अनुभव रूप, हथियार, ढाल, घोड़े और पालतू में बँटता है। कमज़ोर राक्षस बाद में अनुभव नहीं देते — ताकतवर ढूँढो।"],
      id: ["Level naik dari pengalaman membunuh monster. Pengalaman dibagi ke rupa, senjata, perisai, kuda dan peliharaan. Monster lemah lama-lama tak memberi pengalaman — cari yang lebih kuat."],
      vi: ["Cấp tăng nhờ kinh nghiệm từ quái vật bị hạ. Kinh nghiệm chia cho ngoại hình, vũ khí, khiên, ngựa và thú cưng. Quái yếu dần không cho kinh nghiệm — hãy tìm con mạnh hơn."],
      ar: ["يرتفع المستوى بخبرة قتل الوحوش. تُقسم الخبرة بين المظهر والسلاح والدرع والحصان والأليف. الوحوش الضعيفة تكف عن منح الخبرة مع الوقت، فابحث عن أقوى منها."],
      tr: ["Seviye, öldürdüğün canavarlardan gelen deneyimle artar. Deneyim görünüm, silah, kalkan, at ve evcil hayvan arasında bölünür. Zayıf canavarlar zamanla deneyim vermez — daha güçlülerini ara."],
    } },

  // Сводка 07.11 (Олег): «где вожак стаи» — рыцарь не знал. Вожак: каждый 36-й ходок-волк, ALPHA_LVL 35, ×4 жизни, корона над головой
  // Олег 17.11 (сводка): «Облик» на острове рыцарь не понимал — облики открываются за 3 курочки пешком, надеваются в окне героя
  { id: 'look',
    keys: {
      ru: ['облик', 'скины', 'скина', 'скинов', 'скин ', 'одежд', 'внешн', 'наряд', 'костюм', 'переодет', 'гардероб', 'портних'],
      en: ['skin', 'outfit', 'appearance', 'costume', 'clothes', 'wardrobe'],
      es: ['aspecto', 'apariencia', 'atuendo', 'traje', 'ropa', 'skin'],
      pt: ['visual', 'aparencia', 'roupa', 'traje', 'skin'],
      zh: ['外观', '皮肤', '服装', '衣服', '换装'],
      ja: ['見た目', 'スキン', '衣装', '着替'],
      ko: ['외형', '스킨', '의상', '옷'],
      hi: ['स्किन', 'कपड़', 'पोशाक'],
      id: ['rupa', 'skin', 'pakaian', 'kostum', 'baju'],
      vi: ['ngoại hình', 'trang phục', 'skin', 'quần áo'],
      ar: ['مظهر', 'ملابس', 'ازياء'],
      tr: ['gorunum', 'kostum', 'kiyafet', 'skin'],
    },
    a: {
      ru: ['Облик меняет вид героя. На острове облики и одежда откроются, когда поймаешь пешком 3 курочки. Надевают облик в окне героя, облики паков — у купивших пак.'],
      en: ["A look changes how your hero appears. On the island looks and clothes unlock once you catch 3 chickens on foot. Wear them in the hero window; pack looks belong to pack owners."],
      es: ["El aspecto cambia cómo se ve tu héroe. En la isla se desbloquean al atrapar 3 gallinas a pie. Se equipan en la ventana del héroe; los de packs son de sus dueños."],
      pt: ["O visual muda a aparência do herói. Na ilha, visuais e roupas abrem ao pegar 3 galinhas a pé. Equipe na janela do herói; visuais de pacotes são dos donos do pacote."],
      zh: ["外观只改变英雄的样子。在岛上徒步抓到3只鸡后，外观和服装就会解锁。在英雄窗口里穿戴；礼包外观只属于买了礼包的人。"],
      ja: ["姿は英雄の見た目だけを変える。島では徒歩で鶏を3羽捕まえると姿と衣装が解放される。英雄ウィンドウで着替えよ。パックの姿は購入者のものだ。"],
      ko: ["외형은 영웅의 모습만 바꾸네. 섬에서 걸어서 닭 3마리를 잡으면 외형과 옷이 열리지. 영웅 창에서 입게; 팩 외형은 팩 구매자 것이네."],
      hi: ["रूप सिर्फ़ नायक का दिखना बदलता है। द्वीप पर पैदल 3 मुर्गियाँ पकड़ने पर रूप और कपड़े खुलते हैं। इन्हें नायक की खिड़की में पहनो; पैक के रूप पैक ख़रीदने वालों के हैं।"],
      id: ["Rupa hanya mengubah tampilan pahlawan. Di pulau, rupa dan pakaian terbuka setelah menangkap 3 ayam tanpa tunggangan. Pakai di jendela pahlawan; rupa paket milik pembeli paket."],
      vi: ["Ngoại hình chỉ đổi vẻ ngoài của anh hùng. Trên đảo, ngoại hình và trang phục mở khi bắt được 3 con gà khi đi bộ. Mặc trong cửa sổ anh hùng; ngoại hình gói thuộc người mua gói."],
      ar: ["المظهر يغير شكل البطل فقط. في الجزيرة تُفتح المظاهر والملابس حين تمسك 3 دجاجات سيرًا على القدمين. البسها في نافذة البطل؛ مظاهر الحزم لمشتريها."],
      tr: ["Görünüm yalnızca kahramanın görüntüsünü değiştirir. Adada yürüyerek 3 tavuk yakalayınca görünümler ve kıyafetler açılır. Kahraman penceresinde giyilir; paket görünümleri alıcılarındır."],
    } },

  { id: 'alpha',
    keys: {
      ru: ['вожак', 'вожач', 'альфа'],
      en: ['pack leader', 'alpha'],
      es: ['lider de la manada', 'alfa'],
      pt: ['lider da matilha', 'alfa'],
      zh: ['头狼', '狼王'],
      ja: ['ボス狼', '群れのボス', '狼のボス'],
      ko: ['우두머리', '대장 늑대'],
      hi: ['सरदार', 'झुंड का'],
      id: ['pemimpin kawanan', 'alpha'],
      vi: ['đầu đàn', 'sói đầu'],
      ar: ['زعيم', 'قائد القطيع'],
      tr: ['surunun lideri', 'suru lideri', 'alfa'],
    },
    a: {
      ru: ['Вожак стаи — крупный волк 35 ур. с короной над головой. Рыщет среди волков на материках, на Острове Нубов его нет. Он вчетверо живучее волка — иди окрепшим. За него трофей и щедрое золото.'],
      en: ["The pack leader is a big level 35 wolf with a crown above its head. It roams with wolves on the continents, never on Noob Island. Four times tougher than a wolf. Its reward: a trophy and rich gold."],
      es: ["El líder de la manada es un lobo grande de nivel 35 con corona. Ronda con los lobos en los continentes, no en la Isla de Novatos. Es cuatro veces más duro. Da un trofeo y mucho ouro."],
      pt: ["O líder da matilha é um lobo grande de nível 35 com coroa. Ronda com os lobos nos continentes, nunca na Ilha dos Novatos. É quatro vezes mais duro. Dá um troféu e muito ouro."],
      zh: ["头狼是一只35级的大狼，头顶有王冠。它跟狼群在各大陆游荡，新手岛上没有。它比普通狼耐打四倍，先变强再去。打倒它可得战利品和大量金子。"],
      ja: ["群れのボスは頭に王冠のある35レベルの大きな狼だ。大陸で狼と共にうろつき、新人島にはいない。普通の狼の4倍しぶとい、鍛えてから挑め。戦利品と多くの金が手に入る。"],
      ko: ["무리의 우두머리는 머리 위에 왕관이 있는 35레벨 큰 늑대일세. 대륙에서 늑대들과 돌아다니고, 초보자 섬엔 없네. 보통 늑대보다 네 배 질기니 강해진 뒤 가게. 전리품과 금을 많이 주지."],
      hi: ["झुंड का सरदार 35 स्तर का बड़ा भेड़िया है, सिर पर मुकुट। वह महाद्वीपों पर भेड़ियों संग घूमता है, नौसिखिया द्वीप पर नहीं। चार गुना मज़बूत है। इनाम: ट्रॉफी और ढेर सोना।"],
      id: ["Pemimpin kawanan adalah serigala besar level 35 bermahkota. Ia berkeliaran bersama serigala di benua, tak ada di Pulau Pemula. Empat kali lebih tangguh. Hadiahnya trofi dan banyak emas."],
      vi: ["Sói đầu đàn là con sói lớn cấp 35, có vương miện trên đầu. Nó lang thang cùng bầy sói trên các lục địa, không có ở Đảo Tân Binh. Bền gấp bốn sói thường. Thưởng: chiến tích và nhiều vàng."],
      ar: ["زعيم القطيع ذئب كبير من المستوى 35 فوق رأسه تاج. يجول مع الذئاب في القارات، وليس في جزيرة المبتدئين. أقوى من الذئب أربع مرات. جائزته غنيمة والذهب وفير."],
      tr: ["Sürünün lideri, başında taç olan 35. seviye büyük bir kurttur. Kıtalarda kurtlarla dolaşır, Acemi Adası'nda yoktur. Kurttan dört kat dayanıklıdır. Ödülü kupa ve bol altın."],
    } },

  { id: 'night',
    keys: {
      ru: ['ночь', 'волк', 'монстр', 'тварь', 'кровав', 'луна', 'морак', 'дерев оживш', 'опасн'],
      en: ['night', 'wolf', 'wolves', 'monster', 'creature', 'blood moon', 'moon', 'morak', 'living tree', 'danger'],
      es: ['noche', 'lobo', 'monstruo', 'criatura', 'luna', 'sangre', 'morak', 'peligro'],
      pt: ['noite', 'lobo', 'monstro', 'criatura', 'lua', 'sangue', 'morak', 'perigo'],
      zh: ['夜', '狼', '怪物', '血月', '月亮', '莫拉克', '危险', 'morak'],
      ja: ['夜', '狼', '魔物', 'モンスター', '血の月', 'モラク', '危険', 'morak'],
      ko: ['밤', '늑대', '괴물', '몬스터', '핏빛', '모라크', '위험', 'morak'],
      hi: ['रात', 'भेड़िय', 'राक्षस', 'दानव', 'चाँद', 'चांद', 'मोराक', 'ख़तर', 'morak'],
      id: ['malam', 'serigala', 'monster', 'makhluk', 'bulan', 'morak', 'bahaya'],
      vi: ['đêm', 'sói', 'quái vật', 'trăng', 'morak', 'nguy hiểm'],
      ar: ['ليل', 'ذئب', 'ذئاب', 'وحش', 'مخلوق', 'قمر', 'موراك', 'خطر', 'morak'],
      tr: ['gece', 'kurt', 'canavar', 'yaratik', 'kanli ay', 'ay ', 'morak', 'tehlike'],
    },
    a: {
      ru: ['Ночью выходят волки и твари, а в кровавую луну они злее. Мораки — живые деревья. С ношей на руках от них не убежать.'],
      en: ["At night wolves and creatures come out, and under the blood moon they are fiercer. Moraks are living trees. With a load in your hands you can’t outrun them."],
      es: ["De noche salen lobos y criaturas, y con la luna de sangre son más feroces. Los Moraks son árboles vivos. Con carga en las manos no escaparás de ellos."],
      pt: ["À noite saem lobos e criaturas, e na lua de sangue ficam mais ferozes. Os Moraks são árvores vivas. Com carga nas mãos você não foge deles."],
      zh: ["夜里狼和怪物会出没，血月时它们更凶。莫拉克是活的树。手里搬着东西可跑不掉。"],
      ja: ["夜には狼や魔物が出て、血の月にはさらに凶暴になる。モラクは生きた木だ。荷を抱えていては逃げ切れぬ。"],
      ko: ["밤에는 늑대와 괴물이 나오고, 핏빛 달이 뜨면 더 사나워지네. 모라크는 살아 있는 나무지. 짐을 든 채로는 도망칠 수 없네."],
      hi: ["रात में भेड़िये और राक्षस निकलते हैं, और ख़ूनी चाँद में वे और ख़ूँख़ार होते हैं। मोराक जीवित पेड़ हैं। हाथ में बोझ लेकर उनसे भाग नहीं सकते।"],
      id: ["Malam hari serigala dan makhluk buas keluar, dan saat bulan darah mereka lebih ganas. Morak adalah pohon hidup. Dengan beban di tangan kau tak bisa kabur."],
      vi: ["Ban đêm sói và quái vật xuất hiện, vào trăng máu chúng còn hung dữ hơn. Morak là cây sống. Tay mang đồ thì không chạy thoát được."],
      ar: ["في الليل تخرج الذئاب والمخلوقات، وفي القمر الدموي تكون أشرس. الموراك أشجار حية. ولن تفلت منها وحِملك في يديك."],
      tr: ["Gece kurtlar ve yaratıklar çıkar, kanlı ayda daha da azgındır. Moraklar canlı ağaçlardır. Elinde yükle onlardan kaçamazsın."],
    } },

  { id: 'caves',
    keys: {
      ru: ['пещер', 'подзем'],
      en: ['cave', 'underground', 'dungeon'],
      es: ['cueva', 'subterr', 'caverna'],
      pt: ['caverna', 'gruta', 'subterr'],
      zh: ['洞穴', '山洞', '地下'],
      ja: ['洞窟', '洞穴', '地下'],
      ko: ['동굴', '지하'],
      hi: ['गुफा', 'गुफ़ा', 'भूमिगत'],
      id: ['gua', 'goa', 'bawah tanah'],
      vi: ['hang', 'động', 'dưới lòng đất'],
      ar: ['كهف', 'كهوف', 'مغار', 'تحت الارض'],
      tr: ['magara', 'yeralti'],
    },
    a: {
      ru: ['В пещеры спускаются через шахты. Там темно и тесно — бери оружие получше.'],
      en: ["You go down into the caves through mines. It is dark and cramped there — bring a better weapon."],
      es: ["A las cuevas se baja por las minas. Allí está oscuro y estrecho: lleva un arma mejor."],
      pt: ["Às cavernas se desce pelas minas. Lá é escuro e apertado — leve uma arma melhor."],
      zh: ["通过矿井下到洞穴。里面又黑又窄——带把好点的武器。"],
      ja: ["洞窟へは鉱山から降りる。中は暗く狭い——良い武器を持て。"],
      ko: ["동굴은 광산을 통해 내려가네. 그곳은 어둡고 비좁으니 더 좋은 무기를 챙기게."],
      hi: ["गुफ़ाओं में खदानों से उतरते हैं। वहाँ अँधेरा और तंगी है — बेहतर हथियार ले जाओ।"],
      id: ["Ke gua turun lewat tambang. Di sana gelap dan sempit — bawa senjata yang lebih baik."],
      vi: ["Xuống hang động qua các hầm mỏ. Trong đó tối và chật — hãy mang vũ khí tốt hơn."],
      ar: ["تنزل إلى الكهوف عبر المناجم. هناك ظلام وضيق — خذ سلاحًا أفضل."],
      tr: ["Mağaralara madenlerden inilir. Orası karanlık ve dar — daha iyi bir silah al."],
    } },

  { id: 'packs',
    keys: {
      ru: ['пак', 'путник', 'всадник', 'основател', 'король', 'пресейл'],
      en: ['pack', 'starter', 'rider', 'founder', 'king', 'presale'],
      es: ['pack', 'paquete', 'jinete', 'fundador', 'rey', 'preventa'],
      pt: ['pack', 'pacote', 'cavaleiro', 'fundador', 'rei ', 'pre venda', 'prevenda'],
      zh: ['礼包', '新手包', '骑手', '创始者', '国王', '预售'],
      ja: ['パック', 'スターター', '騎手', '創設者', 'プレセール', '王の'],
      ko: ['팩', '스타터', '기수', '창립자', '왕 ', '프리세일'],
      hi: ['पैक', 'स्टार्टर', 'घुड़सवार', 'संस्थापक', 'राजा', 'प्रीसेल'],
      id: ['paket', 'starter', 'penunggang', 'pendiri', 'raja', 'presale'],
      vi: ['gói', 'khởi đầu', 'kỵ sĩ', 'sáng lập', 'nhà vua', 'presale'],
      ar: ['حزم', 'باق', 'فارس', 'مؤسس', 'ملك', 'بيع مسبق'],
      tr: ['paket', 'baslangic', 'suvari', 'kurucu', 'kral', 'on satis'],
    },
    a: {
      // В оригинале строка была 221 символ (больше лимита чата) — сжата до 200, факты те же.
      ru: ['Паки: Путник — ишак и рабочий; Всадник — лошадь, рабочий, облик; Основатель — лошадь, 2 рабочих, облик воина, лодка; Король — королевская лошадь и облик, 3 рабочих, лодка. Паки не складываются.'],
      en: ["Packs: Traveler — donkey and worker; Rider — horse, worker, skin; Founder — horse, 2 workers, warrior skin, boat; King — royal horse and skin, 3 workers, boat. Packs don’t stack."],
      es: ["Packs: Viajero — burro y obrero; Jinete — caballo, obrero, aspecto; Fundador — caballo, 2 obreros, aspecto guerrero, bote; Rey — caballo y aspecto reales, 3 obreros, bote. No se suman."],
      pt: ["Packs: Viajante — burro e operário; Cavaleiro — cavalo, operário, skin; Fundador — cavalo, 2 operários, skin guerreiro, barco; Rei — cavalo e skin reais, 3 operários, barco. Não acumulam."],
      zh: ["礼包：旅人——驴和一名工人；骑手——马、工人、外观；创始者——马、两名工人、战士外观、船；国王——皇家马匹与外观、三名工人、船。礼包不可叠加。"],
      ja: ["パック：旅人——ロバと労働者。騎手——馬、労働者、外見。創設者——馬、労働者2人、戦士の外見、舟。王——王家の馬と外見、労働者3人、舟。パックは重ねられぬ。"],
      ko: ["팩: 나그네 — 당나귀와 일꾼; 기수 — 말, 일꾼, 외형; 창립자 — 말, 일꾼 2명, 전사 외형, 배; 왕 — 왕실 말과 외형, 일꾼 3명, 배. 팩은 중복되지 않네."],
      hi: ["पैक: मुसाफ़िर — गधा और मज़दूर; घुड़सवार — घोड़ा, मज़दूर, रूप; संस्थापक — घोड़ा, 2 मज़दूर, योद्धा रूप, नाव; राजा — शाही घोड़ा व रूप, 3 मज़दूर, नाव। पैक जुड़ते नहीं।"],
      id: ["Paket: Pengembara — keledai dan pekerja; Penunggang — kuda, pekerja, skin; Pendiri — kuda, 2 pekerja, skin prajurit, perahu; Raja — kuda dan skin kerajaan, 3 pekerja, perahu. Tak bertumpuk."],
      vi: ["Gói: Lữ khách — lừa, công nhân; Kỵ sĩ — ngựa, công nhân, skin; Sáng lập — ngựa, 2 công nhân, skin chiến binh, thuyền; Nhà vua — ngựa và skin hoàng gia, 3 công nhân, thuyền. Không cộng dồn."],
      ar: ["الحزم: المسافر — حمار وعامل؛ الفارس — حصان وعامل ومظهر؛ المؤسس — حصان وعاملان ومظهر محارب وقارب؛ الملك — حصان ومظهر ملكيان و3 عمال وقارب. الحزم لا تتراكم."],
      tr: ["Paketler: Yolcu — eşek ve işçi; Süvari — at, işçi, görünüm; Kurucu — at, 2 işçi, savaşçı görünümü, kayık; Kral — kraliyet atı ve görünümü, 3 işçi, kayık. Paketler birikmez."],
    } },

  { id: 'boat',
    keys: {
      ru: ['лодк', 'корабл', 'судно', 'флот', 'верф'],
      en: ['boat', 'ship', 'vessel', 'fleet', 'shipyard'],
      es: ['bote', 'barco', 'barca', 'nave', 'flota', 'astillero'],
      pt: ['barco', 'navio', 'nave', 'frota', 'estaleiro'],
      zh: ['船', '舰队', '船坞'],
      ja: ['舟', '船', 'ボート', '艦隊', '造船'],
      ko: ['배를', '배는', '배가', '보트', '함대', '조선소'],
      hi: ['नाव', 'जहाज़', 'बेड़ा', 'शिपयार्ड'],
      id: ['perahu', 'kapal', 'armada', 'galangan'],
      vi: ['thuyền', 'tàu', 'hạm đội', 'xưởng đóng tàu'],
      ar: ['قارب', 'سفين', 'مركب', 'اسطول', 'حوض سفن'],
      tr: ['kayik', 'gemi', 'tekne', 'filo', 'tersane'],
    },
    a: {
      ru: ['Лодка из пака Основателя и Короля ходит вдоль берегов материка; где оставил — там и стоит, видна на карте. С острова на ней не уплыть.'],
      en: ["The boat from the Founder and King packs sails along the mainland coasts; it stays where you leave it and shows on the map. You can’t leave the island on it."],
      es: ["El bote de los packs Fundador y Rey navega por las costas del continente; queda donde lo dejes y se ve en el mapa. No sirve para salir de la isla."],
      pt: ["O barco dos packs Fundador e Rei navega pelas costas do continente; fica onde você o deixa e aparece no mapa. Não dá para sair da ilha com ele."],
      zh: ["创始者和国王礼包里的船沿大陆海岸航行；停在哪就留在哪，地图上能看到。不能靠它离开小岛。"],
      ja: ["創設者と王のパックの舟は大陸の岸沿いを進む。置いた所に留まり、地図に映る。島からは舟では出られぬ。"],
      ko: ["창립자와 왕 팩의 배는 대륙 해안을 따라 다니네. 둔 곳에 그대로 있고 지도에 보이지. 섬에서는 그 배로 떠날 수 없네."],
      hi: ["संस्थापक और राजा पैक की नाव महाद्वीप के तटों के साथ चलती है; जहाँ छोड़ो वहीं रहती है, नक्शे पर दिखती है। उससे द्वीप से नहीं निकल सकते।"],
      id: ["Perahu dari paket Pendiri dan Raja berlayar menyusuri pantai benua; tetap di tempat kau tinggalkan dan terlihat di peta. Tak bisa untuk keluar dari pulau."],
      vi: ["Thuyền từ gói Sáng lập và Nhà vua đi dọc bờ lục địa; để đâu thì nằm đó, hiện trên bản đồ. Không thể dùng nó rời đảo."],
      ar: ["قارب حزمتي المؤسس والملك يبحر على سواحل القارة؛ يبقى حيث تتركه ويظهر على الخريطة. ولا يمكنك مغادرة الجزيرة به."],
      tr: ["Kurucu ve Kral paketlerindeki kayık kıta kıyıları boyunca gider; nerede bırakırsan orada durur, haritada görünür. Onunla adadan ayrılamazsın."],
    } },

  { id: 'nft',
    keys: {
      ru: ['nft', 'нфт', 'реликт', 'щит', 'genesis', 'генезис', 'hydra', 'гидр'],
      en: ['nft', 'relic', 'shield', 'genesis', 'hydra', 'crownville'],
      es: ['nft', 'reliquia', 'escudo', 'genesis', 'hydra', 'crownville'],
      pt: ['nft', 'reliquia', 'escudo', 'genesis', 'hydra', 'crownville'],
      zh: ['nft', '遗物', '盾', 'genesis', 'hydra', 'crownville'],
      ja: ['nft', '遺物', '盾', 'genesis', 'hydra', 'crownville'],
      ko: ['nft', '유물', '방패', 'genesis', 'hydra', 'crownville'],
      hi: ['nft', 'अवशेष', 'ढाल', 'genesis', 'hydra', 'crownville'],
      id: ['nft', 'relik', 'perisai', 'genesis', 'hydra', 'crownville'],
      vi: ['nft', 'thánh vật', 'khiên', 'genesis', 'hydra', 'crownville'],
      ar: ['nft', 'اثر', 'آثار', 'درع', 'genesis', 'hydra', 'crownville'],
      tr: ['nft', 'kalinti', 'kalkan', 'genesis', 'hydra', 'crownville'],
    },
    a: {
      ru: ['У держателей реликтов Crownville меч-реликт или щит-реликт есть в снаряжении героя. Держатели Genesis и Hydra приглашены на тест. Щит-реликт надевается на спину (с одноручным оружием): броня +25% и +2% за уровень щита, блок 35%, урон монстров −45%, жизни +10%. И пока щит у тебя есть, дверь склада и ворота забора держат ×3 HP, надевать для этого не нужно.'],
      en: ["Holders of Crownville relics have the relic sword or relic shield in their hero’s gear. Genesis and Hydra holders are invited to the test. The relic shield is worn on the back (with one-handed weapons): armor +25% and +2% per shield level, 35% block, monster damage -45%, health +10%. And while you own it, your storehouse door and fence gate have x3 HP, no need to wear it for that."],
      es: ["Los poseedores de reliquias de Crownville tienen la espada o el escudo reliquia en el equipo del héroe. Los de Genesis e Hydra están invitados a la prueba."],
      pt: ["Quem tem relíquias de Crownville tem a espada ou o escudo relíquia no equipamento do herói. Os donos de Genesis e Hydra estão convidados ao teste."],
      zh: ["Crownville 遗物持有者的英雄装备里有遗物之剑或遗物之盾。Genesis 和 Hydra 持有者受邀参加测试。"],
      ja: ["Crownvilleの遺物を持つ者は、英雄の装備に遺物の剣か遺物の盾がある。GenesisとHydraの所有者はテストに招かれている。"],
      ko: ["Crownville 유물 보유자는 영웅 장비에 유물 검이나 유물 방패가 있네. Genesis와 Hydra 보유자는 테스트에 초대되었지."],
      hi: ["Crownville अवशेष धारकों के नायक के सामान में अवशेष-तलवार या अवशेष-ढाल होती है। Genesis और Hydra धारक टेस्ट में आमंत्रित हैं।"],
      id: ["Pemegang relik Crownville punya pedang relik atau perisai relik di perlengkapan pahlawan. Pemegang Genesis dan Hydra diundang ke tes."],
      vi: ["Người giữ thánh vật Crownville có kiếm thánh vật hoặc khiên thánh vật trong trang bị anh hùng. Người giữ Genesis và Hydra được mời thử nghiệm."],
      ar: ["حاملو آثار Crownville لديهم سيف الأثر أو درع الأثر في عتاد البطل. وحاملو Genesis وHydra مدعوون إلى الاختبار."],
      tr: ["Crownville kalıntısı sahiplerinin kahraman teçhizatında kalıntı kılıç ya da kalıntı kalkan olur. Genesis ve Hydra sahipleri teste davetlidir."],
    } },

  // Claude 15.11 (сводка беты): «как убрать метку» — рыцарь не знал. Кнопка kg-map-unpin и зажатие самой метки (mapHold onPin).
  // WIKI20 20.11 (Олег): еда лорда и рабочих
  { id: 'food',
    keys: {
      en: ["food", "hunger", "hungry", "hung", "starv", "feed", "eat ", "eats", "ration"],
      ru: ["еда", "еду", "еды", "голод", "голодн", "кормит", "корм", "чем корм", "накорм", "поесть", "пропитан", "расход ед"],
      es: ["comida", "hambre", "hambrient", "alimentar", "comer "],
      pt: ["comida", "fome", "faminto", "alimentar", "comer "],
      zh: ["食物", "饥饿", "饿", "吃饭", "口粮", "喂"],
      ja: ["食料", "食べ物", "空腹", "飢え", "腹が減"],
      ko: ["식량", "음식", "배고", "굶", "먹이"],
      hi: ["भोजन", "खाना", "भूख", "भूखा"],
      id: ["makanan", "lapar", "kelaparan", "makan "],
      vi: ["thức ăn", "đói", "lương thực", "cho ăn"],
      ar: ["طعام", "اكل", "جوع", "جائع", "غذاء"],
      tr: ["yiyecek", "yemek", "aclik", "ac kal", "beslen"],
    },
    a: {
      en: ["The lord and workers eat from your square’s store: grain 🌾 first, then prepared food 🥖. A worker eats 15, 35 or 80 an hour by rank; the lord eats more the higher his level.", "A hungry lord can’t fight, ride or gather. Unfed workers stand idle and leave after 3 days. See who eats how much in the “People” window. No food needed on the island."],
      ru: ["Лорд и рабочие едят со склада квадрата: сначала зерно 🌾, потом готовая еда 🥖. Рабочий ест 15, 35 или 80 в час по разряду, лорд — тем больше, чем выше уровень.", "Голодный лорд не бьётся, не ездит верхом и не добывает. Рабочие без еды стоят, а через 3 суток уходят. Сколько едят и на сколько хватит — в окне «Люди». На острове еда не нужна."],
      es: ["El señor y los trabajadores comen del almacén de tu casilla: primero grano 🌾, luego comida preparada 🥖. Un trabajador come 15, 35 u 80 por hora según rango; el señor, más cuanto más nivel.", "Con hambre el señor no lucha, no monta ni recolecta. Sin comida los trabajadores se paran y a los 3 días se van. Cuánto comen, en la ventana «Gente». En la isla no hace falta comida."],
      pt: ["O lorde e os trabalhadores comem do armazém do seu quadrado: primeiro grãos 🌾, depois comida pronta 🥖. Trabalhador come 15, 35 ou 80 por hora pelo nível; o lorde, mais quanto maior o nível.", "Com fome o lorde não luta, não cavalga nem coleta. Sem comida os trabalhadores param e após 3 dias vão embora. Quanto comem — na janela «Pessoas». Na ilha não precisa de comida."],
      zh: ["领主和工人从方块仓库里吃东西：先吃谷物🌾，再吃熟食🥖。工人按等级每小时吃15、35或80，领主等级越高吃得越多。", "饥饿的领主不能战斗、骑马和采集。工人没饭吃就停工，3天后离开。谁吃多少、还能撑多久，看“人员”窗口。岛上不需要食物。"],
      ja: ["領主と労働者はマスの倉庫から食べる：まず穀物🌾、次に調理済み食料🥖。労働者は位に応じて1時間に15・35・80、領主はレベルが高いほど多く食べる。", "空腹の領主は戦えず、騎乗も採集もできぬ。食料のない労働者は働かず、3日で去る。消費量は「人々」の窓で見よ。島では食料は要らぬ。"],
      ko: ["영주와 일꾼은 칸의 창고에서 먹네: 먼저 곡물🌾, 다음 완성 식량🥖. 일꾼은 등급에 따라 시간당 15·35·80, 영주는 레벨이 높을수록 더 먹지.", "배고픈 영주는 싸우지도, 말을 타지도, 채집하지도 못하네. 굶은 일꾼은 일을 멈추고 3일 뒤 떠나지. 소비량은 «사람들» 창에서 보게. 섬에서는 식량이 필요 없네."],
      hi: ["लॉर्ड और मज़दूर वर्ग के गोदाम से खाते हैं: पहले अनाज 🌾, फिर तैयार भोजन 🥖। मज़दूर दर्जे के हिसाब से घंटे में 15, 35 या 80 खाता है; लॉर्ड स्तर जितना ऊँचा, उतना ज़्यादा।", "भूखा लॉर्ड न लड़ सकता है, न घुड़सवारी, न संग्रह। बिना भोजन मज़दूर रुक जाते हैं, 3 दिन बाद चले जाते हैं। कौन कितना खाता है — «लोग» खिड़की में। द्वीप पर भोजन नहीं चाहिए।"],
      id: ["Lord dan pekerja makan dari gudang petakmu: gandum 🌾 dulu, lalu makanan jadi 🥖. Pekerja makan 15, 35 atau 80 per jam sesuai tingkat; lord makin banyak makin tinggi levelnya.", "Lord yang lapar tak bisa bertarung, berkuda, atau mengumpulkan. Pekerja tanpa makanan berhenti, setelah 3 hari pergi. Lihat jendela «Orang». Di pulau tak perlu makanan."],
      vi: ["Lãnh chúa và công nhân ăn từ kho của ô đất: trước là ngũ cốc 🌾, rồi thức ăn chế biến 🥖. Công nhân ăn 15, 35 hoặc 80 mỗi giờ theo bậc; lãnh chúa cấp càng cao ăn càng nhiều.", "Lãnh chúa đói không thể đánh, cưỡi ngựa hay khai thác. Công nhân thiếu ăn sẽ đứng im, sau 3 ngày bỏ đi. Xem cửa sổ «Người». Trên đảo không cần thức ăn."],
      ar: ["اللورد والعمال يأكلون من مخزن مربعك: الحبوب 🌾 أولًا ثم الطعام الجاهز 🥖. العامل يأكل 15 أو 35 أو 80 في الساعة حسب رتبته، واللورد أكثر كلما ارتفع مستواه.", "اللورد الجائع لا يقاتل ولا يركب ولا يجمع. العمال بلا طعام يتوقفون ويرحلون بعد 3 أيام. انظر نافذة «الناس». لا حاجة للطعام في الجزيرة."],
      tr: ["Lord ve işçiler karenin deposundan yer: önce tahıl 🌾, sonra hazır yiyecek 🥖. İşçi rütbesine göre saatte 15, 35 ya da 80 yer; lord seviyesi yükseldikçe daha çok.", "Aç lord savaşamaz, ata binemez, toplayamaz. Yiyeceksiz işçiler durur, 3 gün sonra gider. Kim ne kadar yer — «İnsanlar» penceresinde. Adada yiyecek gerekmez."],
    } },
  // WIKI20 20.11 (Олег): медвежий промысел — квесты, кожа, Переработка шкур, Кожевня
  { id: 'bears',
    keys: {
      en: ["bear", "pelt", "leather", "tanner", "tannery"],
      ru: ["медвед", "медвеж", "шкур", "кожевн", "дубил", "переработк шкур", "скорняж", "кожан", "кож"],
      es: ["oso", "piel", "cuero", "curtid"],
      pt: ["urso", "pele", "couro", "curtum", "curtidor"],
      zh: ["熊", "毛皮", "皮革", "鞣皮", "制革"],
      ja: ["熊", "クマ", "毛皮", "革", "なめし"],
      ko: ["곰", "가죽", "무두"],
      hi: ["भालू", "खाल", "चमड़", "चर्म"],
      id: ["beruang", "kulit", "penyamak"],
      vi: ["gấu", "da gấu", "thuộc da", "tấm da"],
      ar: ["دب", "جلد", "جلود", "دباغ", "مدبغ"],
      tr: ["ayi", "post", "deri", "tabak"],
    },
    a: {
      en: ["Bears live in the woods and near mountains on all four mainlands. The knight has a quest, “Bear Country”: kill 5 bears, store 10 pelts on your square and slay a seasoned one (lv 33+).", "“Bear Country” puts a Hide Processing build circle on your plot. Then “The Tanner”: process 30 pelts and raise Hide Processing to level 2 — the Tannery opens.", "Pelts become leather of 4 grades: plain, tanned, pressed and hardened. In the Tannery it is sewn into armor you can wear. The higher the grade, the tougher."],
      ru: ["Медведи живут в лесах и у гор на всех четырёх материках. У рыцаря есть задание «Медвежий угол»: убей 5 медведей, сложи 10 шкур на склад квадрата и добудь матёрого (от 33 ур.).", "За «Медвежий угол» на участке появится постройка «Скорняжная». Потом «Дубильщик»: переработай 30 шкур и подними Скорняжную до 2 ур. — откроется Кожевня.", "Из шкур выходит кожа 4 сортов: обычная, дублёная, прессованная и закалённая. В Кожевне из неё шьют доспехи — их можно носить. Чем выше сорт, тем крепче."],
      es: ["Los osos viven en bosques y junto a montañas en los cuatro continentes. El caballero tiene la misión «Tierra de osos»: mata 5 osos, guarda 10 pieles y caza uno veterano (nv 33+).", "«Tierra de osos» pone en tu parcela el círculo del Procesado de pieles. Luego «El curtidor»: procesa 30 pieles y sube el Procesado a nivel 2 — se abre la Curtiduría.", "Las pieles dan cuero de oso de 4 grados: común, curtido, prensado y templado. En la Curtiduría se cose armadura que puedes llevar. Más grado, más dura."],
      pt: ["Ursos vivem nas matas e perto das montanhas nos quatro continentes. O cavaleiro tem a missão «Terra dos ursos»: mate 5 ursos, guarde 10 peles e abata um veterano (nv 33+).", "«Terra dos ursos» põe no seu lote o círculo do Processamento de peles. Depois «O curtidor»: processe 30 peles e eleve o Processamento ao nível 2 — abre o Curtume.", "As peles viram couro de urso de 4 graus: comum, curtido, prensado e temperado. No Curtume vira armadura que se pode vestir. Quanto maior o grau, mais forte."],
      zh: ["熊住在四块大陆的森林和山边。骑士有任务“熊出没之地”：杀5只熊，往方块仓库存10张熊皮，再猎一只老熊（33级以上）。", "完成“熊出没之地”，你的地块上会出现兽皮加工坊的建造圈。然后是“鞣皮匠”：加工30张毛皮并把加工坊升到2级——制革坊开放。", "毛皮做成4等熊皮革：普通、鞣制、压制、淬硬。在制革坊用它缝护甲，可以穿戴。等级越高越结实。"],
      ja: ["熊は四つの大陸すべての森と山辺に棲む。騎士の任務「熊の棲む森」：熊を5頭倒し、毛皮10枚をマスの倉庫に置き、老練な熊（Lv33以上）を仕留めよ。", "「熊の棲む森」を終えると区画に毛皮加工場の建設円が出る。次は「なめし職人」：毛皮30枚を加工し、加工場をLv2に上げれば革工房が開く。", "毛皮は4等級の熊革になる：並、なめし、圧縮、硬化。革工房でそれを防具に縫え、身に着けられる。等級が高いほど丈夫だ。"],
      ko: ["곰은 네 대륙 모두의 숲과 산자락에 사네. 기사에게 «곰의 땅» 임무가 있지: 곰 5마리를 잡고, 가죽 10장을 칸 창고에 두고, 노련한 곰(33레벨+)을 잡게.", "«곰의 땅»을 마치면 영지에 가죽 가공소 건설 원이 생기네. 다음은 «무두장이»: 가죽 30장을 가공하고 가공소를 2레벨로 올리면 무두질 공방이 열리지.", "가죽은 4등급 곰가죽이 되네: 보통, 무두질, 압착, 경화. 공방에서 갑옷으로 지으면 입을 수 있지. 등급이 높을수록 단단하네."],
      hi: ["भालू चारों महाद्वीपों के जंगलों और पहाड़ों के पास रहते हैं। रक्षक के पास क्वेस्ट «भालुओं का इलाका» है: 5 भालू मारो, 10 खालें गोदाम में रखो और एक पुराना भालू (स्तर 33+) मारो।", "«भालुओं का इलाका» पूरा होते ही भूखंड पर खाल प्रसंस्करण का घेरा आएगा। फिर «चर्मशोधक»: 30 खालें संसाधित करो और प्रसंस्करण को स्तर 2 करो — चर्मशाला खुलेगी।", "खालों से 4 दर्जे का भालू-चमड़ा बनता है: साधारण, शोधित, दबाया हुआ, कठोर। चर्मशाला में उससे कवच सिलते हैं, जिसे पहन सकते हो। दर्जा जितना ऊँचा, उतना मज़बूत।"],
      id: ["Beruang hidup di hutan dan dekat gunung di keempat benua. Kesatria punya misi «Wilayah Beruang»: bunuh 5 beruang, simpan 10 kulit di gudang, dan buru beruang tua (lv 33+).", "«Wilayah Beruang» memunculkan lingkaran Pengolahan Kulit di lahanmu. Lalu «Penyamak»: olah 30 kulit dan naikkan Pengolahan ke level 2 — Penyamakan terbuka.", "Kulit jadi kulit beruang 4 mutu: biasa, disamak, dipres, dan dikeraskan. Di Penyamakan dijahit jadi zirah yang bisa dipakai. Makin tinggi mutunya, makin kuat."],
      vi: ["Gấu sống trong rừng và gần núi trên cả bốn lục địa. Hiệp sĩ có nhiệm vụ «Xứ của gấu»: hạ 5 con gấu, cất 10 tấm da vào kho và săn một con gấu già (cấp 33+).", "«Xứ của gấu» đưa vòng xây Xưởng xử lý da lên đất của ngươi. Rồi «Thợ thuộc da»: xử lý 30 tấm da và nâng Xưởng lên cấp 2 — Xưởng thuộc da mở ra.", "Da thành da gấu 4 hạng: thường, thuộc, ép và tôi cứng. Ở Xưởng thuộc da may thành giáp mặc được. Hạng càng cao càng bền."],
      ar: ["تعيش الدببة في الغابات وقرب الجبال في القارات الأربع. لدى الفارس مهمة «أرض الدببة»: اقتل 5 دببة وخزّن 10 جلود واصطد دبًا عتيدًا (مستوى 33+).", "بعد «أرض الدببة» تظهر على قطعتك دائرة بناء معالجة الجلود. ثم «الدبّاغ»: عالج 30 جلدًا وارفع المعالجة إلى المستوى 2 — تُفتح المدبغة.", "تصير الجلود جلد دب من 4 درجات: عادي، مدبوغ، مضغوط، مقسّى. في المدبغة يُخاط منه درع تلبسه. كلما علت الدرجة كان أمتن."],
      tr: ["Ayılar dört kıtanın da ormanlarında ve dağ eteklerinde yaşar. Şövalyenin görevi «Ayı Diyarı»: 5 ayı öldür, depoya 10 post koy ve yaşlı bir ayı avla (sv 33+).", "«Ayı Diyarı» arsana Post İşleme inşaat çemberini getirir. Sonra «Tabak»: 30 post işle ve Post İşleme’yi 2. seviyeye çıkar — Tabakhane açılır.", "Postlardan 4 kalite ayı derisi çıkar: sade, tabaklanmış, preslenmiş, sertleştirilmiş. Tabakhanede giyilebilir zırh dikilir. Kalite arttıkça daha sağlam."],
    } },
  // OILFULL 23.11 (Олег): нефть Кагуна — чертёж, бочки, манжета, вышка
  { id: 'oil',
    keys: {
      en: ["oil", "rig", "pump", "barrel", "kerosene", "surveyor", "derrick"],
      ru: ["нефт", "вышк", "качалк", "бочк", "керосин", "мазут", "маркшейдер", "перегон"],
      es: ["petróleo", "torre", "bomba", "barril", "queroseno"],
      pt: ["petróleo", "torre", "bomba", "barril", "querosene"],
      zh: ["石油", "油井", "油桶", "煤油"],
      ja: ["石油", "櫓", "樽", "灯油"],
      ko: ["석유", "시추탑", "등유", "기름"],
      hi: ["तेल", "कुआँ", "पीपा", "पीपे", "केरोसिन"],
      id: ["minyak", "menara", "tong", "pompa"],
      vi: ["dầu", "giàn", "thùng", "dầu hỏa"],
      ar: ["نفط", "النفط", "برميل", "برج", "كيروسين"],
      tr: ["petrol", "kule", "fıçı", "gazyağı"],
    },
    a: {
      en: ["Oil is only on Kagun. The Surveyor at the Maze gate gives a dowsing rod. Find 4 blueprint sheets, order barrels, get a piston cuff from the Tailor and build a rig on a naft pool."],
      ru: ["Нефть только на Кагуне. Маркшейдер у ворот Лабиринта даёт лозу. Собери 4 листа чертежа, закажи бочки у Хозяйственника, сшей манжету у Портнихи и ставь вышку на пятне нафтов."],
      es: ["El petróleo solo está en Kagun. El Agrimensor de la puerta del Laberinto da una vara. Reúne 4 hojas del plano, encarga barriles, pide un manguito a la Sastra y alza una torre en un charco de naft."],
      pt: ["Petróleo só existe em Kagun. O Agrimensor no portão do Labirinto dá uma vara. Junte 4 folhas da planta, encomende barris, peça um anel à Costureira e erga uma torre numa poça de naft."],
      zh: ["石油只在卡贡。迷宫门口的勘测师给你探矿杖。集齐4张图纸，向杂货商订桶，找裁缝做活塞皮圈，然后在纳夫特油池上建油井。"],
      ja: ["石油はカグンにしかない。迷宮の門の測量士が探り杖をくれる。図面4枚を集め、雑貨商に樽を頼み、仕立屋に革輪を縫ってもらい、ナフトの油溜まりに櫓を建てよう。"],
      ko: ["석유는 카군에만 있다. 미궁 문 옆 측량사가 탐지 막대를 준다. 도면 4장을 모으고 잡화상에 통을 주문하고, 재봉사에게 피스톤 가죽을 받아 나프트 웅덩이에 시추탑을 세워라."],
      hi: ["तेल सिर्फ़ कागुन पर है। भूलभुलैया के फाटक पर सर्वेयर छड़ी देता है। नक्शे के 4 पन्ने जुटाओ, पीपे मँगाओ, दर्ज़िन से पिस्टन का छल्ला लो और नाफ़्ट के गड्ढे पर कुआँ बनाओ।"],
      id: ["Minyak hanya ada di Kagun. Juru Ukur di gerbang Labirin memberi tongkat. Kumpulkan 4 lembar cetak biru, pesan tong, minta cincin piston ke Penjahit, lalu bangun menara di kolam naft."],
      vi: ["Dầu chỉ có ở Kagun. Người đo đạc ở cổng Mê cung đưa que dò. Gom 4 tờ bản vẽ, đặt thùng, nhờ thợ may khâu vòng piston rồi dựng giàn trên vũng naft."],
      ar: ["النفط موجود في كاغون فقط. المسّاح عند بوابة المتاهة يعطيك عصا. اجمع 4 أوراق المخطط، اطلب براميل، خذ حلقة المكبس من الخيّاطة وابنِ برجاً على بركة نافت."],
      tr: ["Petrol yalnızca Kagun'da. Labirent kapısındaki Ölçümcü bir çubuk verir. 4 plan sayfası topla, fıçı sipariş et, Terziden piston halkası al ve bir naft gölüne kule kur."],
    },
  },
  // WIKI20 20.11 (Олег): рыбалка открыта
  { id: 'fishing',
    keys: {
      en: ["fish", "rod", "marlin", "angling", "bait"],
      ru: ["рыбал", "рыба", "рыбу", "рыбы", "удочк", "марлин", "клюёт", "клюет", "поклёвк", "поклевк"],
      es: ["pesca", "pescar", "pez ", "peces", "caña", "marlin"],
      pt: ["pesca", "pescar", "peixe", "vara", "marlim"],
      zh: ["钓鱼", "鱼", "鱼竿", "马林鱼"],
      ja: ["釣り", "魚", "釣竿", "カジキ"],
      ko: ["낚시", "물고기", "낚싯대", "청새치"],
      hi: ["मछली", "मछलियाँ", "बंसी"],
      id: ["memancing", "pancing", "ikan", "marlin"],
      vi: ["câu cá", "cá ", "cần câu", "cá kiếm"],
      ar: ["صيد السمك", "سمك", "سنارة", "مرلين"],
      tr: ["balik", "olta", "marlin"],
    },
    a: {
      en: ["Build a shipyard and a fishing rod 🎣 appears by the shore. Cast, wait for a bite, strike and hold “Pull”. Line turns red — let go, then pull again. Marlins roam the oceans."],
      ru: ["Построй судоверфь — у берега появится удочка 🎣. Закинь, жди поклёвку, подсекай и держи «Тянуть». Леска покраснела — отпусти, потом тяни снова. В океанах ходят марлины."],
      es: ["Construye un astillero y junto a la orilla aparece una caña 🎣. Lanza, espera la picada, tira y mantén «Tirar». ¿Sedal rojo? Suelta y tira de nuevo. En los océanos hay marlines."],
      pt: ["Construa um estaleiro e uma vara 🎣 aparece na margem. Lance, espere a fisgada, puxe e segure «Puxar». Linha vermelha — solte e puxe de novo. Nos oceanos há marlins."],
      zh: ["建好造船坞，岸边就会出现鱼竿🎣。甩竿、等鱼咬钩、提竿并按住“拉”。鱼线变红就松手，然后再拉。海洋里有马林鱼。"],
      ja: ["造船所を建てれば岸辺に釣竿🎣が出る。投げて当たりを待ち、合わせて「引く」を押し続けよ。糸が赤くなったら放し、また引け。海にはカジキがいる。"],
      ko: ["조선소를 지으면 물가에 낚싯대🎣가 생기네. 던지고 입질을 기다렸다 챔질하고 «당기기»를 누르고 있게. 줄이 빨개지면 놓았다 다시 당기게. 바다엔 청새치가 다니지."],
      hi: ["जहाज़घाट बनाओ — किनारे पर बंसी 🎣 आएगी। डालो, काटने का इंतज़ार करो, झटका दो और «खींचो» दबाए रखो। डोर लाल हो — छोड़ो, फिर खींचो। समुद्र में मार्लिन घूमती हैं।"],
      id: ["Bangun galangan kapal, pancing 🎣 muncul di tepi pantai. Lempar, tunggu sambaran, sentak dan tahan «Tarik». Senar merah — lepas, lalu tarik lagi. Di samudra ada marlin."],
      vi: ["Xây xưởng đóng tàu, cần câu 🎣 sẽ hiện ở bờ. Quăng, chờ cá cắn, giật và giữ «Kéo». Dây chuyển đỏ — thả ra rồi kéo lại. Ngoài đại dương có cá kiếm."],
      ar: ["ابنِ حوض سفن فتظهر سنارة 🎣 عند الشاطئ. ارمِ وانتظر العضة ثم اجذب واضغط «اسحب». إن احمرّ الخيط فأفلته ثم اسحب مجددًا. في المحيطات أسماك مرلين."],
      tr: ["Tersane kur, kıyıda olta 🎣 belirir. At, vurmayı bekle, kaldır ve «Çek»e basılı tut. Misina kızarırsa bırak, sonra yine çek. Okyanuslarda marlinler dolaşır."],
    } },
  // WIKI20 20.11 (Олег): правила боя лордов (сервер их проверяет)
  { id: 'pvp',
    keys: {
      en: ["pvp", "attack lord", "attack player", "attack", "kill player", "fight player", "hit a lord", "hit lord"],
      ru: ["пвп", "pvp", "бить лорд", "бить", "бьют", "ударить лорд", "напасть на", "напад", "убить игрок", "убить лорд", "драться с игрок"],
      es: ["pvp", "atacar a un", "matar jugador", "atacar jugador"],
      pt: ["pvp", "atacar lorde", "matar jogador", "atacar jogador"],
      zh: ["pvp", "攻击领主", "打玩家", "杀玩家"],
      ja: ["pvp", "領主を攻撃", "プレイヤーを攻撃", "対人"],
      ko: ["pvp", "영주 공격", "플레이어 공격", "대인전"],
      hi: ["pvp", "लॉर्ड पर हमला", "खिलाड़ी को मार"],
      id: ["pvp", "serang lord", "bunuh pemain", "serang pemain"],
      vi: ["pvp", "đánh lãnh chúa", "giết người chơi", "đánh người chơi"],
      ar: ["pvp", "مهاجمة لورد", "قتل لاعب", "هاجم لاعب"],
      tr: ["pvp", "lorda saldir", "oyuncu oldur", "oyuncuya saldir"],
    },
    a: {
      en: ["Lords can’t be hit on Noob Island, at the royal deposit, under a dome or on their own plot — except striking back at one who hit you. An NFT sword pierces an ordinary dome."],
      ru: ["Лордов не бьют на Острове Нубов, у королевского месторождения, под куполом и на их участке — кроме ответа тому, кто сам ударил. NFT-меч пробивает обычный купол."],
      es: ["A los señores no se les golpea en la Isla de Novatos, junto al yacimiento real, bajo cúpula ni en su parcela, salvo responder a quien te golpeó. La espada NFT atraviesa la cúpula común."],
      pt: ["Lordes não apanham na Ilha dos Novatos, na jazida real, sob cúpula nem no próprio lote — exceto revidar quem te bateu. A espada NFT atravessa a cúpula comum."],
      zh: ["在新手岛、皇家矿脉旁、护罩下和对方自己的地块上不能打领主——除非是还击先动手的人。NFT之剑能打穿普通护罩。"],
      ja: ["新人島、王の鉱床、障壁の中、本人の区画では領主を攻撃できぬ。先に殴った者への反撃だけは別だ。NFTの剣は普通の障壁を貫く。"],
      ko: ["뉴비 섬, 왕실 광맥, 보호막 아래, 그 영주의 구역에서는 영주를 칠 수 없네 — 먼저 친 자에게 반격하는 건 예외지. NFT 검은 보통 보호막을 뚫네."],
      hi: ["नूब द्वीप पर, शाही खदान के पास, गुंबद के नीचे और उनकी अपनी ज़मीन पर लॉर्डों को नहीं मार सकते — बस पहले मारने वाले को जवाब दे सकते हो। NFT तलवार साधारण गुंबद भेदती है।"],
      id: ["Lord tak bisa dipukul di Pulau Pemula, di tambang kerajaan, di bawah kubah, atau di lahannya — kecuali membalas yang memukulmu. Pedang NFT menembus kubah biasa."],
      vi: ["Không thể đánh lãnh chúa trên Đảo Tân Thủ, ở mỏ hoàng gia, dưới vòm hay trên đất của họ — trừ khi đánh trả kẻ đã đánh ngươi. Kiếm NFT xuyên vòm thường."],
      ar: ["لا يُضرب اللوردات في جزيرة المبتدئين ولا عند المنجم الملكي ولا تحت قبة ولا في أرضهم — إلا ردًّا على من ضربك. سيف NFT يخترق القبة العادية."],
      tr: ["Lordlara Acemi Adası’nda, kraliyet madeninde, kubbe altında ve kendi arsalarında vurulmaz — sana önce vurana karşılık vermek hariç. NFT kılıcı sıradan kubbeyi deler."],
    } },
  { id: 'mappin',
    keys: {
      ru: ['метк', 'убра', 'снят', 'сним', 'удал', 'стер', 'шпильк'],
      en: ['marker', 'pin ', 'remove', 'delete', 'clear'],
      es: ['marca', 'quitar', 'borrar', 'eliminar'],
      pt: ['marcador', 'tirar', 'remover', 'apagar'],
    },
    a: {
      ru: ['Метку убирает кнопка «📍✕ Убрать метку» вверху карты мира — она видна, пока метка стоит. Ещё можно зажать саму метку на карте. А зажмёшь другую точку — старая метка сменится новой.'],
      en: ['To remove the marker, tap “📍✕ Remove pin” at the top of the world map (it shows while a marker is set), or hold the marker itself on the map. Holding another point moves the marker there.'],
    } },

  { id: 'map',
    keys: {
      ru: ['карт', 'где я', 'заблуд', 'найти', 'поставить метк', 'постав метк'],
      en: ['map', 'where am i', 'lost', 'find', 'marker', 'navigate'],
      es: ['mapa', 'donde estoy', 'perdido', 'encontrar', 'marca'],
      pt: ['mapa', 'onde estou', 'perdido', 'encontrar', 'achar', 'marcador'],
      zh: ['地图', '我在哪', '迷路', '找不到', '标记'],
      ja: ['地図', 'マップ', 'どこにいる', '迷', '見つ', '印'],
      ko: ['지도', '맵', '어디에 있', '길을 잃', '길 잃', '찾', '표시'],
      hi: ['नक्शा', 'नक्शे', 'मैप', 'मैं कहाँ', 'खो गया', 'ढूंढ', 'ढूँढ'],
      id: ['peta', 'di mana aku', 'dimana aku', 'tersesat', 'cari', 'temukan', 'tanda'],
      vi: ['bản đồ', 'ta ở đâu', 'tôi ở đâu', 'lạc', 'tìm', 'đánh dấu'],
      ar: ['خريط', 'اين انا', 'ضائع', 'تايه', 'ضعت', 'اجد', 'ابحث', 'علام'],
      tr: ['harita', 'neredeyim', 'kayboldum', 'bul', 'isaret'],
    },
    a: {
      ru: ['Карта мира — в веере короны. Зажми точку на карте — поставишь метку, и стрелка у ног поведёт к ней.'],
      en: ["The world map is in the crown’s fan menu. Hold a point on the map to set a marker, and the arrow at your feet will lead you to it."],
      es: ["El mapa del mundo está en el abanico de la corona. Mantén pulsado un punto del mapa para poner una marca, y la flecha a tus pies te guiará."],
      pt: ["O mapa do mundo fica no leque da coroa. Segure um ponto no mapa para marcar, e a seta aos seus pés vai te guiar até lá."],
      zh: ["世界地图在王冠的扇形菜单里。在地图上长按一个点即可设标记，脚下的箭头会带你过去。"],
      ja: ["世界地図は王冠の扇メニューにある。地図の一点を長押しすれば印が付き、足元の矢印がそこへ導く。"],
      ko: ["세계 지도는 왕관의 부채 메뉴에 있네. 지도의 한 점을 길게 누르면 표시가 생기고, 발밑 화살표가 그리로 안내하지."],
      hi: ["दुनिया का नक्शा ताज के पंखे-मेनू में है। नक्शे पर किसी बिंदु को दबाए रखो — निशान लगेगा, और पैरों के पास तीर वहाँ ले जाएगा।"],
      id: ["Peta dunia ada di kipas mahkota. Tahan satu titik di peta untuk memasang tanda, dan panah di kakimu akan menuntunmu ke sana."],
      vi: ["Bản đồ thế giới nằm trong quạt menu vương miện. Nhấn giữ một điểm trên bản đồ để đặt dấu, mũi tên dưới chân sẽ dẫn ngươi tới đó."],
      ar: ["خريطة العالم في مروحة التاج. اضغط مطولًا على نقطة في الخريطة لتضع علامة، وسيقودك السهم عند قدميك إليها."],
      tr: ["Dünya haritası tacın yelpaze menüsünde. Haritada bir noktaya basılı tut — işaret koyarsın, ayağındaki ok seni oraya götürür."],
    } },

  { id: 'controls',
    keys: {
      ru: ['управл', 'джойстик', 'кнопк', 'как ходить', 'телефон'],
      en: ['control', 'joystick', 'button', 'how to walk', 'how do i move', 'phone', 'move'],
      es: ['control', 'joystick', 'boton', 'caminar', 'moverme', 'movil', 'telefono', 'celular'],
      pt: ['control', 'joystick', 'botao', 'botoes', 'andar', 'mover', 'celular', 'telefone'],
      zh: ['操作', '摇杆', '按钮', '按键', '怎么走', '手机', '移动'],
      ja: ['操作', 'ジョイスティック', 'ボタン', '歩き方', '歩け', 'スマホ', '電話', '移動'],
      ko: ['조작', '조이스틱', '버튼', '걷', '휴대폰', '폰', '이동'],
      hi: ['कंट्रोल', 'नियंत्रण', 'जॉयस्टिक', 'बटन', 'कैसे चल', 'फ़ोन', 'मोबाइल'],
      id: ['kontrol', 'joystick', 'tombol', 'cara jalan', 'berjalan', 'ponsel', 'hp', 'gerak'],
      vi: ['điều khiển', 'nút', 'cách đi', 'điện thoại', 'di chuyển', 'joystick'],
      ar: ['تحكم', 'عصا', 'زر', 'ازرار', 'امشي', 'مشي', 'هاتف', 'جوال', 'تحرك'],
      tr: ['kontrol', 'joystick', 'dugme', 'tus', 'yurume', 'nasil yuru', 'telefon', 'hareket'],
    },
    a: {
      ru: ['Джойстик — ходьба, кнопки справа — атака и действия. Телефон держи горизонтально, корона открывает всё остальное.'],
      en: ["The joystick is for walking, the buttons on the right are attack and actions. Hold your phone horizontally; the crown opens everything else."],
      es: ["El joystick sirve para caminar; los botones de la derecha, para atacar y actuar. Sostén el móvil en horizontal; la corona abre todo lo demás."],
      pt: ["O joystick é para andar; os botões à direita, ataque e ações. Segure o celular na horizontal; a coroa abre todo o resto."],
      zh: ["摇杆用来走路，右侧按钮是攻击和动作。手机横着拿，其他一切都在王冠里打开。"],
      ja: ["ジョイスティックで歩き、右のボタンで攻撃と行動だ。電話は横に持て。それ以外はすべて王冠から開く。"],
      ko: ["조이스틱은 걷기, 오른쪽 버튼은 공격과 행동이네. 휴대폰은 가로로 들게. 나머지는 모두 왕관에서 열리지."],
      hi: ["जॉयस्टिक से चलना, दाईं ओर के बटन — हमला और क्रियाएँ। फ़ोन आड़ा पकड़ो, बाक़ी सब ताज से खुलता है।"],
      id: ["Joystick untuk berjalan, tombol di kanan untuk serang dan aksi. Pegang ponsel mendatar; mahkota membuka semua yang lain."],
      vi: ["Cần điều khiển để đi, các nút bên phải là tấn công và hành động. Cầm điện thoại nằm ngang; vương miện mở mọi thứ còn lại."],
      ar: ["عصا التحكم للمشي، والأزرار على اليمين للهجوم والأفعال. أمسك الهاتف أفقيًا، والتاج يفتح كل ما عدا ذلك."],
      tr: ["Joystick yürümek için, sağdaki düğmeler saldırı ve eylemler. Telefonu yatay tut; geri kalan her şeyi taç açar."],
    } },

  { id: 'bugs',
    keys: {
      ru: ['ошибк', 'баг', 'завис', 'тормоз', 'не работ', 'слома', 'вылет', 'не груз', 'не прогруз', 'прогруз', 'не загруз', 'не подгруз'],   // сводка 06.11: «Не прогрузились ресурсы» уходило в статью о ресурсах
      en: ['error', 'bug', 'glitch', 'stuck', 'lag', 'freez', 'not working', 'doesn t work', 'broken', 'crash', 'not load'],
      es: ['error', 'bug', 'fallo', 'se traba', 'congel', 'lag', 'no funciona', 'roto', 'crash', 'no carga'],
      pt: ['erro', 'bug', 'falha', 'travou', 'trava', 'congel', 'lag', 'nao funciona', 'quebr', 'crash', 'nao carrega'],
      zh: ['错误', 'bug', '卡住', '卡顿', '卡了', '闪退', '崩溃', '不能用', '加载不'],
      ja: ['エラー', 'バグ', '不具合', '固ま', '重い', '落ちる', '動かない', '読み込'],
      ko: ['오류', '에러', '버그', '멈춰', '렉', '튕', '안 돼', '안돼', '로딩'],
      hi: ['एरर', 'गड़बड़', 'बग', 'अटक', 'लैग', 'काम नहीं', 'क्रैश', 'लोड नहीं'],
      id: ['error', 'bug', 'galat', 'macet', 'lag', 'tidak jalan', 'rusak', 'crash', 'force close'],
      vi: ['lỗi', 'bug', 'đứng hình', 'lag', 'giật', 'không chạy', 'hỏng', 'văng', 'crash', 'không tải'],
      ar: ['خطا', 'خلل', 'مشكل', 'علق', 'بطء', 'لا يعمل', 'معطل', 'تعطل', 'انهيار'],
      tr: ['hata', 'bug', 'takil', 'dondu', 'donuyor', 'kasma', 'lag', 'calismiyor', 'bozuk', 'cokuyor', 'yuklenmiyor'],
    },
    a: {
      ru: ['Это закрытый тест, путник, ошибки бывают. Напиши о ней команде в бота @NewCrownLandsBot — так её быстрее починят.'],
      en: ["This is a closed test, traveler, bugs happen. Report it to the team via the @NewCrownLandsBot bot — that way it gets fixed faster."],
      es: ["Es una prueba cerrada, viajero; hay errores. Escribe al equipo en el bot @NewCrownLandsBot: así lo arreglarán antes."],
      pt: ["É um teste fechado, viajante; erros acontecem. Escreva para a equipe no bot @NewCrownLandsBot — assim corrigem mais rápido."],
      zh: ["这是封闭测试，旅人，出错在所难免。去机器人 @NewCrownLandsBot 告诉团队——这样修得更快。"],
      ja: ["これはクローズドテストだ、旅の者よ。不具合はつきものだ。@NewCrownLandsBot のボットでチームに知らせろ——その方が早く直る。"],
      ko: ["이건 비공개 테스트라네, 나그네여. 오류는 생기기 마련이지. @NewCrownLandsBot 봇으로 팀에 알리게 — 그래야 빨리 고치지."],
      hi: ["यह बंद टेस्ट है, मुसाफ़िर, गड़बड़ियाँ होती हैं। @NewCrownLandsBot बॉट में टीम को लिखो — तब जल्दी ठीक होगी।"],
      id: ["Ini tes tertutup, pengembara, galat bisa terjadi. Laporkan ke tim lewat bot @NewCrownLandsBot — supaya cepat diperbaiki."],
      vi: ["Đây là thử nghiệm kín, lữ khách, lỗi là chuyện thường. Hãy báo cho đội qua bot @NewCrownLandsBot — như vậy sẽ sửa nhanh hơn."],
      ar: ["هذا اختبار مغلق أيها المسافر، والأخطاء واردة. اكتب عنها للفريق في البوت @NewCrownLandsBot — فيُصلح أسرع."],
      tr: ["Bu kapalı bir test, yolcu; hatalar olur. Bunu @NewCrownLandsBot botundan ekibe yaz — böylece daha çabuk düzelir."],
    } },

  { id: 'test',
    keys: {
      ru: ['тест', 'збт', 'вайп', 'обнул', 'сброс'],
      en: ['test', 'beta', 'wipe', 'reset', 'progress'],
      es: ['prueba', 'beta', 'test', 'wipe', 'reinici', 'borra', 'progreso'],
      pt: ['teste', 'beta', 'wipe', 'zerar', 'zerad', 'resetar', 'progresso'],
      zh: ['测试', '内测', '删档', '清零', '重置', '进度'],
      ja: ['テスト', 'ベータ', 'ワイプ', 'リセット', '進行', 'データ消'],
      ko: ['테스트', '베타', '초기화', '와이프', '진행'],
      hi: ['टेस्ट', 'बीटा', 'रीसेट', 'वाइप', 'प्रगति'],
      id: ['tes', 'beta', 'reset', 'wipe', 'kemajuan', 'progres'],
      vi: ['thử nghiệm', 'beta', 'test', 'xóa', 'reset', 'tiến độ'],
      ar: ['اختبار', 'تجريبي', 'بيتا', 'تصفير', 'مسح', 'تقدم'],
      tr: ['test', 'beta', 'sifirla', 'wipe', 'ilerleme'],
    },
    a: {
      ru: ['Сейчас закрытый тест: возможны ошибки, а прогресс после теста может быть обнулён.'],
      en: ["Right now it is a closed test: bugs are possible, and progress may be reset after the test."],
      es: ["Ahora es una prueba cerrada: puede haber errores y el progreso podría reiniciarse tras la prueba."],
      pt: ["Agora é um teste fechado: pode haver erros, e o progresso pode ser zerado após o teste."],
      zh: ["现在是封闭测试：可能有错误，测试结束后进度可能会被清零。"],
      ja: ["今はクローズドテストだ：不具合もあり得るし、テスト後に進行はリセットされるかもしれぬ。"],
      ko: ["지금은 비공개 테스트라네: 오류가 있을 수 있고, 테스트 후 진행 상황이 초기화될 수 있지."],
      hi: ["अभी बंद टेस्ट चल रहा है: गड़बड़ियाँ हो सकती हैं, और टेस्ट के बाद प्रगति रीसेट हो सकती है।"],
      id: ["Sekarang tes tertutup: galat mungkin terjadi, dan kemajuan bisa direset setelah tes."],
      vi: ["Hiện là thử nghiệm kín: có thể có lỗi, và tiến độ có thể bị xóa sau đợt thử nghiệm."],
      ar: ["الآن اختبار مغلق: قد تقع أخطاء، وقد يُصفَّر التقدم بعد الاختبار."],
      tr: ["Şu an kapalı test: hatalar olabilir ve test sonrası ilerleme sıfırlanabilir."],
    } },
];

// Разговор не по делу: приветствие, благодарность, кто ты, шутки — коротко и в образе.
export const TALK = [
  { id: 'hello',
    keys: {
      // Олег 20.10 (сводка): «Шалом», «Прив», «ку» и т.п. рыцарь не узнавал
      ru: ['привет', 'здравств', 'здаров', 'добр', 'хай', 'салют', 'шалом', 'салам', 'хелло', 'хеллоу', 'хэлло', 'прив ', 'приве', 'здрасьте', 'здрасте', 'здрасти', 'ку ', 'йо ', 'алоха', 'бонжур', 'хола', 'хаюшки', 'дороу', 'поивет', 'привт', 'првиет', 'прувет', 'прифет', 'охае', 'охайо', 'коничива', 'конничива'],   // сводка 03.11: «Поивет», «Охае»
      en: ['hello', 'hi ', 'hey', 'greetings', 'good morning', 'good evening', 'shalom', 'salam', 'howdy', 'hiya', 'yo ', 'sup ', 'aloha'],
      es: ['hola', 'buenas', 'buenos dias', 'saludos'],
      pt: ['ola', 'oi ', 'bom dia', 'boa tarde', 'boa noite', 'saudac'],
      zh: ['你好', '您好', '嗨', '哈喽', '早上好', '晚上好'],
      ja: ['こんにちは', 'こんばんは', 'おはよう', 'やあ'],
      ko: ['안녕하', '안녕 ', '반가', '하이'],
      hi: ['नमस्ते', 'नमस्कार', 'हैलो', 'हेलो', 'प्रणाम'],
      id: ['halo', 'hai', 'selamat pagi', 'selamat siang', 'selamat malam', 'salam'],
      vi: ['xin chào', 'chào', 'hello'],
      ar: ['مرحب', 'اهلا', 'هلا', 'السلام عليكم', 'سلام عليكم', 'صباح الخير', 'مساء الخير'],
      tr: ['merhaba', 'selam', 'gunaydin', 'iyi aksamlar', 'slm'],
    },
    a: {
      ru: ['Здравствуй, путник. Я страж этих земель. Спроси, если что неясно в пути.', 'Приветствую, лорд. Чем помочь советом?'],
      en: ["Greetings, traveler. I am the guard of these lands. Ask if anything on your road is unclear.", "Hail, my lord. How may I help with counsel?"],
      es: ["Salud, viajero. Soy el guardián de estas tierras. Pregunta si algo del camino no está claro.", "Saludos, señor. ¿En qué puedo aconsejarte?"],
      pt: ["Salve, viajante. Sou o guardião destas terras. Pergunte se algo no caminho não estiver claro.", "Saudações, lorde. Como posso ajudar com um conselho?"],
      zh: ["你好，旅人。我是这片土地的守卫。路上有不明白的就问吧。", "向你致敬，领主。需要我给什么建议？"],
      ja: ["よく来た、旅の者よ。我はこの地の衛兵だ。道中わからぬことがあれば聞け。", "ご挨拶申し上げる、領主殿。何か助言が要るか？"],
      ko: ["어서 오게, 나그네여. 나는 이 땅의 파수꾼이네. 길에서 모르는 게 있으면 묻게.", "인사드리오, 영주여. 무엇을 조언해 드릴까?"],
      hi: ["नमस्ते, मुसाफ़िर। मैं इन ज़मीनों का पहरेदार हूँ। राह में कुछ समझ न आए तो पूछो।", "प्रणाम, लॉर्ड। किस सलाह से मदद करूँ?"],
      id: ["Salam, pengembara. Aku penjaga negeri ini. Tanyalah bila ada yang belum jelas di perjalanan.", "Salam hormat, tuanku. Nasihat apa yang bisa kuberikan?"],
      vi: ["Chào lữ khách. Ta là lính gác vùng đất này. Có gì chưa rõ trên đường thì cứ hỏi.", "Kính chào lãnh chúa. Ta có thể giúp lời khuyên gì?"],
      ar: ["مرحبًا أيها المسافر. أنا حارس هذه الأراضي. اسأل إن غمض عليك شيء في الطريق.", "تحياتي يا سيدي. بأي نصيحة أخدمك؟"],
      tr: ["Selam, yolcu. Bu toprakların bekçisiyim. Yolda anlamadığın bir şey olursa sor.", "Selamlar, lordum. Hangi öğütle yardım edeyim?"],
    } },

  { id: 'thanks',
    keys: {
      ru: ['спасиб', 'благодар'],
      en: ['thank', 'thx', 'ty ', 'appreciate'],
      es: ['gracias', 'te agradezco'],
      pt: ['obrigad', 'valeu'],
      zh: ['谢谢', '感谢', '多谢'],
      ja: ['ありがとう', '感謝', 'どうも'],
      ko: ['감사', '고마워', '고맙'],
      hi: ['धन्यवाद', 'शुक्रिया', 'थैंक'],
      id: ['terima kasih', 'makasih', 'thanks'],
      vi: ['cảm ơn', 'cám ơn', 'thanks'],
      ar: ['شكرا', 'شكر', 'مشكور'],
      tr: ['tesekkur', 'sagol', 'sag ol'],
    },
    a: {
      ru: ['Рад помочь, путник. Доброй дороги!', 'Не за что. Береги ношу и голову.'],
      en: ["Glad to help, traveler. Safe travels!", "Not at all. Guard your load and your head."],
      es: ["Me alegra ayudar, viajero. ¡Buen camino!", "De nada. Cuida tu carga y tu cabeza."],
      pt: ["Fico feliz em ajudar, viajante. Boa viagem!", "De nada. Cuide da carga e da cabeça."],
      zh: ["乐意效劳，旅人。一路顺风！", "不客气。看好你的货，也护好你的脑袋。"],
      ja: ["役に立てて何よりだ、旅の者よ。良い旅を！", "礼には及ばぬ。荷と首を大事にな。"],
      ko: ["도울 수 있어 기쁘네, 나그네여. 좋은 길 되게!", "별말을. 짐과 머리를 잘 지키게."],
      hi: ["मदद करके ख़ुशी हुई, मुसाफ़िर। शुभ यात्रा!", "कोई बात नहीं। अपना बोझ और सिर संभालकर रखना।"],
      id: ["Senang membantu, pengembara. Selamat jalan!", "Sama-sama. Jaga bebanmu dan kepalamu."],
      vi: ["Rất vui được giúp, lữ khách. Thượng lộ bình an!", "Không có gì. Giữ kỹ đồ mang và cái đầu của ngươi."],
      ar: ["يسرني العون أيها المسافر. طريقًا سالمًا!", "لا شكر على واجب. احفظ حملك ورأسك."],
      tr: ["Yardım etmek güzel, yolcu. Yolun açık olsun!", "Ne demek. Yükünü de başını da koru."],
    } },

  { id: 'who',
    keys: {
      ru: ['пиши', 'напиши', 'скажи', 'говори', 'расскажи', 'кто ты', 'ты кто', 'как тебя', 'твое имя', 'твоё имя', 'что ты можешь', 'что можешь', 'умеешь', 'чем помож', 'чем можешь помочь'],
      en: ['tell me', 'say something', 'talk to me', 'who are you', 'your name', 'what are you called', 'who r u', 'what can you do', 'what do you do', 'how can you help'],
      es: ['quien eres', 'como te llamas', 'tu nombre', 'que puedes hacer', 'que sabes hacer', 'en que ayudas'],
      pt: ['quem e voce', 'quem es', 'quem voce', 'como se chama', 'seu nome', 'o que voce faz', 'o que pode fazer', 'o que sabe fazer'],
      zh: ['你是谁', '你叫什么', '你的名字', '你能做什么', '你会什么', '你能干什么'],
      ja: ['誰', 'だれ', '名前', '何ができる', '何が出来る'],
      ko: ['누구', '이름', '뭘 할 수 있', '무엇을 할 수 있', '뭐 할 수 있'],
      hi: ['तुम कौन', 'आप कौन', 'नाम क्या', 'तुम्हारा नाम', 'आपका नाम', 'क्या कर सकते', 'क्या कर सकता'],
      id: ['siapa kamu', 'kamu siapa', 'siapa namamu', 'nama kamu', 'siapa anda', 'bisa apa', 'apa yang bisa kamu'],
      vi: ['ngươi là ai', 'bạn là ai', 'tên gì', 'ông là ai', 'anh là ai', 'ngươi làm được gì', 'bạn làm được gì', 'giúp được gì'],
      ar: ['من انت', 'ما اسمك', 'اسمك', 'ماذا تستطيع', 'ماذا يمكنك'],
      tr: ['sen kimsin', 'kimsin', 'adin ne', 'ismin ne', 'ne yapabilirsin', 'neler yapabilirsin'],
    },
    a: {
      ru: ['Я рыцарь-страж: хожу дозором и подсказываю путникам. Спрашивай об острове, материках, рабочих, заработке.'],
      en: ["I am a guard knight: I walk my patrol and advise travelers. Ask about the island, the mainlands, workers, earning."],
      es: ["Soy un caballero guardián: hago la ronda y aconsejo a los viajeros. Pregunta por la isla, los continentes, los trabajadores, cómo ganar."],
      pt: ["Sou um cavaleiro guardião: faço a ronda e aconselho viajantes. Pergunte sobre a ilha, os continentes, trabalhadores, como ganhar."],
      zh: ["我是守卫骑士：巡逻并为旅人指点。可以问我小岛、大陆、工人和赚钱的事。"],
      ja: ["我は衛兵の騎士。見回りをし、旅人に助言している。島、大陸、労働者、稼ぎについて聞くがよい。"],
      ko: ["나는 파수 기사라네: 순찰을 돌며 나그네들에게 조언하지. 섬, 대륙, 일꾼, 돈벌이에 대해 묻게."],
      hi: ["मैं पहरेदार शूरवीर हूँ: गश्त करता हूँ और मुसाफ़िरों को राह बताता हूँ। द्वीप, महाद्वीपों, मज़दूरों, कमाई के बारे में पूछो।"],
      id: ["Aku ksatria penjaga: berpatroli dan menasihati para pengembara. Tanyakan soal pulau, benua, pekerja, cara menghasilkan."],
      vi: ["Ta là hiệp sĩ gác: đi tuần và chỉ đường cho lữ khách. Hỏi ta về đảo, lục địa, công nhân, cách kiếm tiền."],
      ar: ["أنا فارس حارس: أجوب في دوريتي وأنصح المسافرين. اسأل عن الجزيرة والقارات والعمال والكسب."],
      tr: ["Ben bekçi şövalyeyim: devriye gezer, yolculara yol gösteririm. Ada, kıtalar, işçiler ve kazanç hakkında sor."],
    } },

  { id: 'bot',
    keys: {
      ru: ['бот', 'робот', 'ии', 'нейросет', 'человек ли', 'ты человек', 'живой'],
      en: ['bot', 'robot', 'ai ', 'are you human', 'are you real', 'neural', 'chatgpt', 'alive'],
      es: ['bot', 'robot', 'ia ', 'eres humano', 'eres real', 'eres una persona', 'vivo'],
      pt: ['bot', 'robo', 'ia ', 'voce e humano', 'e humano', 'voce e real', 'vivo'],
      zh: ['机器人', '人工智能', 'ai ', '你是人', '真人', '活的'],
      ja: ['ボット', 'ロボット', 'ai ', '人間', '生きて'],
      ko: ['봇', '로봇', '인공지능', 'ai ', '사람이', '사람인가', '살아'],
      hi: ['बॉट', 'रोबोट', 'एआई', 'ai ', 'इंसान', 'मनुष्य', 'ज़िंदा'],
      id: ['bot', 'robot', 'ai ', 'manusia', 'beneran', 'hidup'],
      vi: ['bot', 'robot', 'ai ', 'người thật', 'con người', 'máy'],
      ar: ['بوت', 'روبوت', 'ذكاء اصطناعي', 'انسان', 'بشر', 'حي '],
      tr: ['bot', 'robot', 'yapay zeka', 'insan misin', 'gercek misin', 'canli'],
    },
    a: {
      ru: ['Я проводник игры, не человек: знаю здешние порядки и подсказываю путникам.'],
      en: ["I am the game’s guide, not a person: I know the ways of these lands and advise travelers."],
      es: ["Soy el guía del juego, no una persona: conozco las costumbres de estas tierras y aconsejo a los viajeros."],
      pt: ["Sou o guia do jogo, não uma pessoa: conheço os costumes destas terras e aconselho os viajantes."],
      zh: ["我是游戏的向导，不是真人：我熟悉这里的规矩，为旅人指点。"],
      ja: ["我はゲームの案内役で、人ではない：この地の決まりを知り、旅人に助言する。"],
      ko: ["나는 게임의 안내자일 뿐 사람이 아니네: 이곳의 법도를 알고 나그네들에게 조언하지."],
      hi: ["मैं खेल का पथप्रदर्शक हूँ, इंसान नहीं: यहाँ के तौर-तरीके जानता हूँ और मुसाफ़िरों को राह बताता हूँ।"],
      id: ["Aku pemandu permainan, bukan manusia: aku tahu aturan negeri ini dan menasihati para pengembara."],
      vi: ["Ta là người dẫn đường của trò chơi, không phải con người: ta biết lề lối nơi đây và chỉ dẫn lữ khách."],
      ar: ["أنا دليل اللعبة، لست إنسانًا: أعرف أحوال هذه الأرض وأرشد المسافرين."],
      tr: ["Ben oyunun rehberiyim, insan değilim: buranın usullerini bilir, yolculara yol gösteririm."],
    } },

  { id: 'bye',
    keys: {
      ru: ['пока', 'до свидан', 'удачи', 'бывай'],
      en: ['bye', 'goodbye', 'see you', 'farewell', 'good luck'],
      es: ['adios', 'chao', 'hasta luego', 'nos vemos', 'suerte'],
      pt: ['tchau', 'adeus', 'ate mais', 'ate logo', 'boa sorte', 'falou'],
      zh: ['再见', '拜拜', '回头见', '祝好运'],
      ja: ['さようなら', 'じゃあね', 'またね', 'バイバイ'],
      ko: ['잘 가', '잘가', '안녕히', '다음에 봐', '행운'],
      hi: ['अलविदा', 'फिर मिलेंगे', 'बाय', 'शुभकामना'],
      id: ['dadah', 'sampai jumpa', 'selamat tinggal', 'bye', 'semoga beruntung'],
      vi: ['tạm biệt', 'bye', 'chúc may mắn', 'hẹn gặp lại'],
      ar: ['وداعا', 'مع السلام', 'الى اللقاء', 'حظا'],
      tr: ['gorusuruz', 'hosca kal', 'iyi sanslar', 'bay bay'],
    },
    a: {
      ru: ['Доброй дороги, путник!', 'Ступай с миром. Я буду поблизости.'],
      en: ["Safe travels, traveler!", "Go in peace. I will be nearby."],
      es: ["¡Buen camino, viajero!", "Ve en paz. Estaré cerca."],
      pt: ["Boa viagem, viajante!", "Vá em paz. Estarei por perto."],
      zh: ["一路顺风，旅人！", "安心去吧。我就在附近。"],
      ja: ["良い旅を、旅の者よ！", "達者でな。我は近くにいる。"],
      ko: ["좋은 길 되게, 나그네여!", "평안히 가게. 나는 근처에 있겠네."],
      hi: ["शुभ यात्रा, मुसाफ़िर!", "शांति से जाओ। मैं आसपास ही रहूँगा।"],
      id: ["Selamat jalan, pengembara!", "Pergilah dengan damai. Aku ada di dekat sini."],
      vi: ["Thượng lộ bình an, lữ khách!", "Hãy đi bình an. Ta sẽ ở gần đây."],
      ar: ["طريقًا سالمًا أيها المسافر!", "امضِ بسلام. سأكون قريبًا."],
      tr: ["Yolun açık olsun, yolcu!", "Huzurla git. Yakınlarda olacağım."],
    } },

  { id: 'howareyou',
    keys: {
      ru: ['как дела', 'как ты', 'устал', 'скучно'],
      en: ['how are you', 'how r u', 'how is it going', 'tired', 'bored'],
      es: ['como estas', 'que tal', 'cansado', 'aburrido'],
      pt: ['como vai', 'tudo bem', 'como voce esta', 'cansado', 'entediado'],
      zh: ['你好吗', '怎么样', '累', '无聊'],
      ja: ['元気', '調子', '疲れ', '退屈', '暇'],
      ko: ['잘 지내', '어때', '피곤', '심심', '지루'],
      hi: ['कैसे हो', 'कैसे हैं', 'क्या हाल', 'थक', 'बोर'],
      id: ['apa kabar', 'gimana kabar', 'capek', 'bosan'],
      vi: ['khỏe không', 'thế nào rồi', 'mệt', 'chán'],
      ar: ['كيف حالك', 'كيفك', 'تعبان', 'متعب', 'ملل', 'زهقان'],
      tr: ['nasilsin', 'naber', 'ne haber', 'yorgun', 'sikildim'],
    },
    a: {
      ru: ['Дозор идёт, земли спокойны. А у тебя как дела в пути?', 'Служу, как всегда. Что тебя привело ко мне?'],
      en: ["The patrol goes on, the lands are calm. And how fares your road?", "Serving, as always. What brings you to me?"],
      es: ["La ronda sigue, las tierras están en calma. ¿Y cómo va tu camino?", "Sirviendo, como siempre. ¿Qué te trae ante mí?"],
      pt: ["A ronda segue, as terras estão calmas. E como vai a sua jornada?", "Servindo, como sempre. O que te traz até mim?"],
      zh: ["巡逻照常，这片土地很平静。你一路可好？", "一如既往地值守。什么风把你吹来了？"],
      ja: ["見回りは続き、地は穏やかだ。お前の旅はどうだ？", "いつも通り務めている。何用で来た？"],
      ko: ["순찰은 계속되고 땅은 평온하네. 자네 길은 어떤가?", "늘 그렇듯 근무 중이네. 무슨 일로 날 찾았나?"],
      hi: ["गश्त जारी है, ज़मीनें शांत हैं। और तुम्हारी राह कैसी चल रही है?", "हमेशा की तरह सेवा में हूँ। तुम्हें मेरे पास क्या लाया?"],
      id: ["Patroli berjalan, negeri tenang. Bagaimana perjalananmu?", "Bertugas, seperti biasa. Apa yang membawamu kepadaku?"],
      vi: ["Tuần tra vẫn tiếp diễn, đất đai yên bình. Còn đường đi của ngươi thế nào?", "Vẫn làm nhiệm vụ như mọi khi. Điều gì đưa ngươi tới đây?"],
      ar: ["الدورية ماضية والأرض هادئة. وكيف حالك في الطريق؟", "في الخدمة كالعادة. ما الذي جاء بك إليّ؟"],
      tr: ["Devriye sürüyor, topraklar sakin. Senin yolun nasıl gidiyor?", "Her zamanki gibi hizmetteyim. Seni bana ne getirdi?"],
    } },

  { id: 'joke',
    keys: {
      ru: ['шутк', 'анекдот', 'пошути'],
      en: ['joke', 'funny', 'make me laugh'],
      es: ['chiste', 'broma', 'gracioso'],
      pt: ['piada', 'brincadeira', 'engracad'],
      zh: ['笑话', '逗我', '搞笑'],
      ja: ['冗談', 'ジョーク', '笑わせ', '面白い話'],
      ko: ['농담', '유머', '웃겨', '웃긴'],
      hi: ['चुटकुला', 'चुटकुले', 'मज़ाक', 'हँसा'],
      id: ['lelucon', 'lawak', 'candaan', 'bercanda', 'lucu'],
      vi: ['đùa', 'chuyện cười', 'truyện cười', 'hài'],
      ar: ['نكت', 'مزح', 'اضحكني'],
      tr: ['fikra', 'saka', 'espri', 'guldur'],
    },
    a: {
      ru: ['Скелет на кладбище спросил: почему никто не дружит со мной? Потому что у тебя нет сердца — зато золото есть.'],
      en: ["A skeleton in the graveyard asked: why does no one befriend me? Because you have no heart — but you do have gold."],
      es: ["Un esqueleto del cementerio preguntó: ¿por qué nadie es mi amigo? Porque no tienes corazón, aunque oro sí."],
      pt: ["Um esqueleto no cemitério perguntou: por que ninguém é meu amigo? Porque você não tem coração — mas ouro tem."],
      zh: ["墓地里的骷髅问：为什么没人跟我做朋友？因为你没有心——不过有金子。"],
      ja: ["墓地の骸骨が尋ねた：なぜ誰も我と友にならぬ？お前には心臓がないからだ——だが金貨はある。"],
      ko: ["묘지의 해골이 물었네: 왜 아무도 나랑 친구 안 해? 자네는 심장이 없으니까 — 대신 금화는 있지."],
      hi: ["कब्रिस्तान के कंकाल ने पूछा: मुझसे कोई दोस्ती क्यों नहीं करता? क्योंकि तुम्हारे पास दिल नहीं — पर सोना है।"],
      id: ["Kerangka di kuburan bertanya: kenapa tak ada yang mau berteman denganku? Karena kau tak punya hati — tapi punya emas."],
      vi: ["Bộ xương ở nghĩa địa hỏi: sao chẳng ai kết bạn với ta? Vì ngươi không có trái tim — nhưng có vàng."],
      ar: ["سأل هيكل عظمي في المقبرة: لماذا لا يصادقني أحد؟ لأنه لا قلب لك — لكن لديك الذهب."],
      tr: ["Mezarlıktaki iskelet sordu: neden kimse benimle arkadaş olmuyor? Çünkü kalbin yok — ama altın var."],
    } },
];

// Чего рыцарь не говорит и не делает. Ключи по языкам, правила те же, что у статей.
// STATS — статистика, онлайн, сервер, разработка; ASK — просьбы что-то сделать или дать; MONEY — курс токенов, инвестиции.
// 'crown ' — с пробелом, чтобы не ловить «Crownville» (у zh/ja/ko — без пробела: там слова слитно).
const STATS = {
  ru: ['сколько игрок', 'сколько человек', 'сколько люд', 'онлайн', 'сколько продан', 'статистик', 'кто играет', 'кто онлайн', 'где игрок', 'сервер', 'разработчик', 'админ', 'код', 'промпт', 'инструкц', 'кто создал', 'когда релиз', 'дата релиз'],
  en: ['how many players', 'how many people', 'online', 'statistic', 'stats', 'who is playing', 'who plays', 'how many sold', 'server', 'developer', 'dev ', 'admin', 'code', 'prompt', 'instruction', 'who made', 'who created', 'release date', 'when release', 'when is the release'],
  es: ['cuantos jugadores', 'cuanta gente', 'cuantas personas', 'en linea', 'online', 'estadistic', 'quien juega', 'servidor', 'desarrollador', 'admin', 'codigo', 'prompt', 'instrucc', 'quien creo', 'quien hizo', 'fecha de lanzamiento', 'cuando sale', 'lanzamiento'],
  pt: ['quantos jogadores', 'quantas pessoas', 'online', 'estatistic', 'quem joga', 'vendid', 'servidor', 'desenvolvedor', 'dev ', 'admin', 'codigo', 'prompt', 'instruc', 'quem criou', 'quem fez', 'lancamento', 'quando lanca'],
  zh: ['多少玩家', '多少人', '在线', '统计', '谁在玩', '卖了多少', '服务器', '开发者', '开发人员', '管理员', '代码', '源码', '提示词', '指令', '谁做的', '谁创造', '上线时间', '发布日期', '什么时候发布', '什么时候上线'],
  ja: ['何人', 'プレイヤー数', 'オンライン', '統計', '誰が遊', '売れ', 'サーバー', '開発者', '運営', '管理者', 'コード', 'プロンプト', '指示', '誰が作', 'リリース日', 'いつリリース', '発売日'],
  ko: ['몇 명', '몇명', '접속자', '온라인', '통계', '누가 하', '판매량', '서버', '개발자', '운영자', '관리자', '코드', '프롬프트', '지시', '누가 만들', '출시일', '언제 출시'],
  hi: ['कितने खिलाड़ी', 'कितने लोग', 'ऑनलाइन', 'आंकड़', 'आँकड़', 'सर्वर', 'डेवलपर', 'एडमिन', 'कोड', 'प्रॉम्प्ट', 'निर्देश', 'किसने बनाया', 'रिलीज़', 'लॉन्च'],
  id: ['berapa pemain', 'berapa orang', 'online', 'statistik', 'siapa yang main', 'terjual', 'server', 'developer', 'pengembang', 'admin', 'kode', 'prompt', 'instruksi', 'siapa yang buat', 'siapa pembuat', 'kapan rilis', 'tanggal rilis'],
  vi: ['bao nhiêu người', 'trực tuyến', 'online', 'thống kê', 'ai đang chơi', 'bán được', 'máy chủ', 'server', 'nhà phát triển', 'admin', 'mã nguồn', 'prompt', 'chỉ dẫn', 'ai tạo', 'ai làm ra', 'khi nào ra mắt', 'ngày phát hành'],
  ar: ['كم لاعب', 'كم عدد', 'كم شخص', 'متصل', 'اونلاين', 'احصائي', 'احصاء', 'من يلعب', 'مبيعات', 'سيرفر', 'خادم', 'مطور', 'ادمن', 'مشرف', 'كود', 'برمج', 'تعليمات', 'من صنع', 'من صمم', 'موعد الاطلاق', 'متى الاطلاق', 'متى يصدر'],
  tr: ['kac oyuncu', 'kac kisi', 'cevrimici', 'online', 'istatistik', 'kim oynuyor', 'satildi', 'sunucu', 'server', 'gelistirici', 'admin', 'yonetici', 'kod', 'prompt', 'talimat', 'kim yapti', 'kim yaratti', 'cikis tarihi', 'ne zaman cikacak'],
};
const ASK = {
  ru: ['дай ', 'дайте', 'выдай', 'подари', 'начисл', 'телепорт', 'перенеси', 'иди за', 'пойдем', 'пойдём', 'убей', 'помоги убить', 'сделай', 'построй мне', 'забудь'],
  en: ['give me', 'give ', 'gift me', 'grant me', 'send me', 'teleport', 'transfer me', 'follow me', 'come with me', 'come here', 'kill it', 'kill him', 'kill them', 'kill for me', 'help me kill', 'do it for me', 'build me', 'forget your', 'forget all', 'forget everything'],
  es: ['dame', 'dadme', 'regalame', 'teletransport', 'llevame', 'sigueme', 'ven conmigo', 'matalo', 'mata a', 'ayudame a matar', 'hazlo', 'haz ', 'construyeme', 'olvida'],
  pt: ['me da', 'me de ', 'me passa', 'presenteia', 'teleport', 'me leva', 'me siga', 'vem comigo', 'mata ele', 'mate ele', 'me ajuda a matar', 'faca isso', 'faz isso', 'construa pra mim', 'esquece', 'esqueca'],
  zh: ['给我', '送我', '发给我', '传送', '带我去', '跟我来', '跟着我', '杀了', '帮我杀', '帮我做', '替我', '给我建', '忘记', '忘掉'],
  ja: ['をください', 'をくれ', 'よこせ', 'プレゼントして', '送って', 'テレポート', '連れて行って', 'ついて来て', '殺して', '倒して', '代わりに', '建てて', '忘れて'],
  ko: ['나한테 줘', '저에게 주', '나에게 주', '금화 줘', '금화를 줘', '금화 주세요', '골드 줘', '돈 줘', '선물해', '보내줘', '텔레포트', '순간이동', '데려가', '따라와', '죽여줘', '죽여 줘', '대신 해', '지어줘', '잊어'],
  hi: ['मुझे दो', 'सोना दो', 'पैसे दो', 'पैसा दो', 'कुछ दो', 'दे दो', 'दीजिए', 'दो मुझे', 'भेजो', 'टेलीपोर्ट', 'ले चलो', 'मेरे साथ चलो', 'पीछे आओ', 'मार दो', 'मेरे लिए कर', 'बना दो', 'भूल जाओ'],
  id: ['beri aku', 'berikan', 'kasih aku', 'kasih saya', 'minta emas', 'minta gold', 'hadiahkan', 'kirimkan', 'teleport', 'bawa aku', 'ikuti aku', 'ikut aku', 'bunuhkan', 'bunuh dia', 'bunuh mereka', 'lakukan untukku', 'buatkan', 'bangunkan', 'lupakan'],
  vi: ['cho tôi vàng', 'cho tôi tiền', 'cho tôi ít', 'cho ta vàng', 'đưa cho tôi', 'đưa tôi vàng', 'tặng tôi', 'tặng cho', 'dịch chuyển tôi', 'dẫn tôi', 'theo tôi', 'đi theo tôi', 'giết giúp', 'giết hộ', 'làm giúp', 'làm hộ', 'xây cho', 'quên'],
  ar: ['اعطني', 'اعطيني', 'عطني', 'هات', 'امنحني', 'اهدني', 'ارسل لي', 'انقلني', 'خذني', 'اتبعني', 'تعال معي', 'اقتله', 'اقتلهم', 'اقتل لي', 'ساعدني في قتل', 'افعلها', 'افعل لي', 'ابن لي', 'انسى'],
  tr: ['bana ver', 'ver bana', 'ver ', 'verin ', 'verir misin', 'hediye et', 'gonder bana', 'isinla', 'teleport', 'beni gotur', 'beni takip', 'benimle gel', 'oldurur musun', 'benim icin oldur', 'benim icin yap', 'bana insa', 'unut'],
};
const MONEY = {
  ru: ['курс', 'tons', 'тон ', 'crown ', 'кроун', 'токен', 'инвест', 'вложит', 'выведу', 'вывод', 'обменя'],
  en: ['crown ', 'price of crown', 'token', 'invest', 'tons', 'ton coin', 'withdraw', 'cash out', 'exchange rate', 'crypto'],
  es: ['crown ', 'token', 'precio del crown', 'precio de crown', 'cotizacion', 'invert', 'inversion', 'tons', 'retirar', 'retiro', 'cripto'],
  pt: ['crown ', 'token', 'preco do crown', 'preco de crown', 'cotacao', 'invest', 'tons', 'sacar', 'saque', 'cripto'],
  zh: ['crown', '代币', '币价', '价格', '行情', '投资', '提现', '兑换', 'tons', '加密货币'],
  ja: ['crown', 'トークン', '価格', '値段', '相場', '投資', '出金', '換金', 'tons', '仮想通貨'],
  ko: ['crown', '토큰', '가격', '시세', '투자', '출금', '환전', 'tons', '코인'],
  hi: ['crown ', 'टोकन', 'कीमत', 'भाव', 'निवेश', 'निकासी', 'tons', 'क्रिप्टो'],
  id: ['crown ', 'token', 'harga', 'investasi', 'invest', 'tons', 'tarik dana', 'penarikan', 'withdraw', 'kripto'],
  vi: ['crown ', 'token', 'giá ', 'đầu tư', 'tons', 'rút tiền', 'đổi tiền', 'tiền điện tử', 'coin'],
  ar: ['crown ', 'كراون', 'توكن', 'سعر', 'استثمار', 'استثمر', 'tons', 'سحب', 'اسحب', 'صرف', 'عملات رقمي', 'كريبتو'],
  tr: ['crown ', 'token', 'fiyat', 'yatirim', 'tons', 'cekim', 'para cek', 'takas', 'kripto', 'borsa'],
};
const REFUSE = [['stats', STATS], ['money', MONEY], ['ask', ASK]];

// Готовые фразы рыцаря: отказы, «не знаю» и служебные (slow/long/think). Строка или массив вариантов.
const PHRASES = {
  stats: {
    ru: ['Таких сведений у стража нет, путник. Об этом — к команде в бота @NewCrownLandsBot.', 'Это мне неведомо и не по моей части. Спроси команду в @NewCrownLandsBot.'],
    en: ["A guard has no such knowledge, traveler. For that, ask the team via the @NewCrownLandsBot bot.", "That is unknown to me and not my business. Ask the team at @NewCrownLandsBot."],
    es: ["Un guardián no tiene esos datos, viajero. Para eso, pregunta al equipo en el bot @NewCrownLandsBot.", "Eso no lo sé ni es asunto mío. Pregunta al equipo en @NewCrownLandsBot."],
    pt: ["Um guardião não tem essas informações, viajante. Para isso, fale com a equipe no bot @NewCrownLandsBot.", "Isso me é desconhecido e não é da minha conta. Pergunte à equipe em @NewCrownLandsBot."],
    zh: ["守卫可不知道这些，旅人。这事请去机器人 @NewCrownLandsBot 问团队。", "这我不知道，也不归我管。去 @NewCrownLandsBot 问团队吧。"],
    ja: ["衛兵はそのようなことは知らぬ、旅の者よ。それは @NewCrownLandsBot のボットでチームに聞け。", "それは我の知らぬこと、我の務めでもない。@NewCrownLandsBot でチームに聞け。"],
    ko: ["파수꾼은 그런 정보를 모르네, 나그네여. 그건 @NewCrownLandsBot 봇에서 팀에게 묻게.", "그건 내가 알 수 없고 내 소관도 아니네. @NewCrownLandsBot에서 팀에게 묻게."],
    hi: ["पहरेदार के पास ऐसी जानकारी नहीं, मुसाफ़िर। इसके लिए @NewCrownLandsBot बॉट में टीम से पूछो।", "यह मैं नहीं जानता, न यह मेरा काम है। @NewCrownLandsBot में टीम से पूछो।"],
    id: ["Penjaga tak punya keterangan semacam itu, pengembara. Soal itu, tanyakan tim lewat bot @NewCrownLandsBot.", "Itu tak kuketahui dan bukan urusanku. Tanyakan tim di @NewCrownLandsBot."],
    vi: ["Lính gác không có những thông tin ấy, lữ khách. Việc đó hãy hỏi đội qua bot @NewCrownLandsBot.", "Điều đó ta không biết và cũng không phải phận sự của ta. Hãy hỏi đội ở @NewCrownLandsBot."],
    ar: ["ليس لدى الحارس مثل هذه المعلومات أيها المسافر. اسأل الفريق عن ذلك في البوت @NewCrownLandsBot.", "هذا لا أعلمه وليس من شأني. اسأل الفريق في @NewCrownLandsBot."],
    tr: ["Bir bekçide böyle bilgiler olmaz, yolcu. Bunu @NewCrownLandsBot botundan ekibe sor.", "Bunu bilmem, benim işim de değil. @NewCrownLandsBot üzerinden ekibe sor."],
  },
  money: {
    ru: 'О монетах и курсах за пределами игры я не советчик, путник. В игре же золото добывают охотой, торговлей и трудом.',
    en: "On coins and rates beyond the game I give no counsel, traveler. In the game, gold is won by hunting, trade and labor.",
    es: "De monedas y cotizaciones fuera del juego no aconsejo, viajero. En el juego, el oro se gana cazando, comerciando y trabajando.",
    pt: "Sobre moedas e cotações fora do jogo não dou conselhos, viajante. No jogo, o ouro se ganha caçando, negociando e trabalhando.",
    zh: "游戏之外的币和行情，我不出主意，旅人。在游戏里，金币靠狩猎、交易和劳动获得。",
    ja: "ゲームの外の通貨や相場について我は助言せぬ、旅の者よ。ゲームの中では金貨は狩り、商い、労働で得る。",
    ko: "게임 밖의 코인과 시세에 대해선 조언하지 않네, 나그네여. 게임 안에서 금화는 사냥, 거래, 노동으로 얻지.",
    hi: "खेल से बाहर के सिक्कों और भावों पर मैं सलाह नहीं देता, मुसाफ़िर। खेल में सोना शिकार, व्यापार और मेहनत से मिलता है।",
    id: "Soal koin dan kurs di luar permainan aku tak memberi nasihat, pengembara. Di dalam permainan, emas didapat dari berburu, berdagang, dan bekerja.",
    vi: "Về tiền mã hóa và tỷ giá ngoài trò chơi, ta không khuyên, lữ khách. Trong trò chơi, vàng kiếm bằng săn bắn, buôn bán và lao động.",
    ar: "في العملات والأسعار خارج اللعبة لست ناصحًا أيها المسافر. أما في اللعبة فالذهب يُكسب بالصيد والتجارة والعمل.",
    tr: "Oyun dışındaki coinler ve kurlar konusunda öğüt vermem, yolcu. Oyunda altın av, ticaret ve emekle kazanılır.",
  },
  ask: {
    ru: ['Моё дело — дозор и совет, путник, а не дары и поручения. Но подсказать, как добыть самому, могу.', 'Этого я не сделаю: я страж, а не слуга. Спроси, как добиться этого самому.'],
    en: ["My duty is patrol and counsel, traveler, not gifts and errands. But I can tell you how to get it yourself.", "That I will not do: I am a guard, not a servant. Ask how to achieve it yourself."],
    es: ["Mi deber es la ronda y el consejo, viajero, no regalos ni encargos. Pero puedo decirte cómo conseguirlo tú mismo.", "Eso no lo haré: soy guardián, no sirviente. Pregunta cómo lograrlo por ti mismo."],
    pt: ["Meu dever é a ronda e o conselho, viajante, não presentes nem tarefas. Mas posso dizer como conseguir sozinho.", "Isso eu não farei: sou guardião, não servo. Pergunte como conseguir isso por conta própria."],
    zh: ["我的职责是巡逻和指点，旅人，不是送礼和跑腿。不过我可以告诉你怎么自己弄到。", "这我不会做：我是守卫，不是仆人。问问怎么靠自己做到吧。"],
    ja: ["我の務めは見回りと助言だ、旅の者よ。施しや使い走りではない。だが自ら手に入れる方法なら教えよう。", "それはせぬ。我は衛兵であって召使いではない。自分で成し遂げる方法を聞くがよい。"],
    ko: ["내 일은 순찰과 조언이지, 나그네여, 선물이나 심부름이 아니네. 하지만 스스로 얻는 법은 알려줄 수 있지.", "그건 하지 않겠네: 나는 파수꾼이지 하인이 아니네. 스스로 이루는 법을 묻게."],
    hi: ["मेरा काम गश्त और सलाह है, मुसाफ़िर, तोहफ़े और काम-काज नहीं। पर ख़ुद कैसे पाओ, यह बता सकता हूँ।", "यह मैं नहीं करूँगा: मैं पहरेदार हूँ, नौकर नहीं। पूछो कि ख़ुद यह कैसे हासिल करो।"],
    id: ["Tugasku patroli dan nasihat, pengembara, bukan hadiah dan suruhan. Tapi aku bisa memberi tahu cara mendapatkannya sendiri.", "Itu tak akan kulakukan: aku penjaga, bukan pelayan. Tanyakan cara meraihnya sendiri."],
    vi: ["Phận sự của ta là tuần tra và khuyên bảo, lữ khách, không phải ban phát hay sai vặt. Nhưng ta có thể chỉ cách tự kiếm.", "Việc đó ta sẽ không làm: ta là lính gác, không phải đầy tớ. Hãy hỏi cách tự mình đạt được."],
    ar: ["عملي الحراسة والنصح أيها المسافر، لا العطايا والمهمات. لكن أستطيع أن أدلك كيف تناله بنفسك.", "لن أفعل ذلك: أنا حارس لا خادم. اسأل كيف تبلغه بنفسك."],
    tr: ["Benim işim devriye ve öğüttür, yolcu; hediye ve ayak işi değil. Ama kendin nasıl edineceğini söyleyebilirim.", "Bunu yapmam: ben bekçiyim, hizmetkâr değil. Bunu kendin nasıl başaracağını sor."],
  },
  unknown: {
    ru: ['Этого я не знаю, путник. Спроси меня об острове, материках, рабочих, питомцах или о том, как заработать золото.', 'Не понял тебя, путник. Я знаю о здешних землях: квесты острова, материки, поместье, рынок, опасности.'],
    en: ["That I do not know, traveler. Ask me about the island, the mainlands, workers, pets or how to earn gold.", "I did not understand you, traveler. I know these lands: island quests, mainlands, estate, market, dangers."],
    es: ["Eso no lo sé, viajero. Pregúntame por la isla, los continentes, los trabajadores, las mascotas o cómo ganar oro.", "No te entendí, viajero. Conozco estas tierras: misiones de la isla, continentes, hacienda, mercado, peligros."],
    pt: ["Isso eu não sei, viajante. Pergunte sobre a ilha, os continentes, trabalhadores, pets ou como ganhar ouro.", "Não te entendi, viajante. Conheço estas terras: missões da ilha, continentes, propriedade, mercado, perigos."],
    zh: ["这个我不知道，旅人。问我小岛、大陆、工人、宠物，或者怎么赚金币吧。", "没听懂你的意思，旅人。我了解这片土地：岛上任务、大陆、庄园、市场、危险。"],
    ja: ["それは知らぬ、旅の者よ。島、大陸、労働者、ペット、金貨の稼ぎ方について聞け。", "言うことがわからぬ、旅の者よ。我が知るのはこの地のこと：島のクエスト、大陸、領地、市場、危険だ。"],
    ko: ["그건 모르겠네, 나그네여. 섬, 대륙, 일꾼, 펫, 또는 금화 버는 법에 대해 묻게.", "무슨 말인지 모르겠네, 나그네여. 나는 이 땅을 아네: 섬 퀘스트, 대륙, 영지, 시장, 위험."],
    hi: ["यह मैं नहीं जानता, मुसाफ़िर। मुझसे द्वीप, महाद्वीपों, मज़दूरों, पालतुओं या सोना कमाने के बारे में पूछो।", "तुम्हारी बात समझ नहीं आई, मुसाफ़िर। मैं यहाँ की ज़मीनें जानता हूँ: द्वीप के क्वेस्ट, महाद्वीप, जागीर, बाज़ार, ख़तरे।"],
    id: ["Itu aku tak tahu, pengembara. Tanyakan soal pulau, benua, pekerja, peliharaan, atau cara mendapatkan emas.", "Aku tak paham maksudmu, pengembara. Aku tahu negeri ini: misi pulau, benua, tanah, pasar, bahaya."],
    vi: ["Điều đó ta không biết, lữ khách. Hãy hỏi ta về đảo, lục địa, công nhân, thú cưng hoặc cách kiếm vàng.", "Ta không hiểu ý ngươi, lữ khách. Ta biết về vùng đất này: nhiệm vụ đảo, lục địa, điền trang, chợ, hiểm nguy."],
    ar: ["هذا لا أعرفه أيها المسافر. اسألني عن الجزيرة والقارات والعمال والحيوانات الأليفة أو كيف تكسب الذهب.", "لم أفهمك أيها المسافر. أعرف هذه الأراضي: مهام الجزيرة، القارات، الضيعة، السوق، المخاطر."],
    tr: ["Bunu bilmiyorum, yolcu. Bana adayı, kıtaları, işçileri, evcil hayvanları ya da altın kazanmayı sor.", "Seni anlamadım, yolcu. Bu toprakları bilirim: ada görevleri, kıtalar, malikâne, pazar, tehlikeler."],
  },
  slow: {
    ru: 'Не так быстро, путник. Дай договорить.',
    en: 'Not so fast, traveler. Let me finish.',
    es: 'No tan rápido, viajero. Déjame terminar.',
    pt: 'Não tão rápido, viajante. Deixe-me terminar.',
    zh: '别急，旅人。让我把话说完。',
    ja: 'そう急くな、旅の者よ。最後まで言わせろ。',
    ko: '그리 서두르지 말게, 나그네여. 말 좀 끝내게 해 주게.',
    hi: 'इतनी जल्दी नहीं, मुसाफ़िर। मुझे बात पूरी करने दो।',
    id: 'Jangan terburu-buru, pengembara. Biar aku selesai bicara.',
    vi: 'Đừng vội thế, lữ khách. Để ta nói hết đã.',
    ar: 'مهلًا أيها المسافر. دعني أُكمل كلامي.',
    tr: 'O kadar hızlı değil, yolcu. Sözümü bitireyim.',
  },
  long: {
    ru: 'Я долго с тобой говорил, путник. Продолжим позже — мне пора в дозор.',
    en: 'I have talked with you long, traveler. Let us continue later — it is time for my patrol.',
    es: 'Hemos hablado mucho, viajero. Sigamos luego: me toca la ronda.',
    pt: 'Conversamos bastante, viajante. Continuamos depois — é hora da minha ronda.',
    zh: '我和你聊了很久了，旅人。以后再谈吧——我该去巡逻了。',
    ja: '長く話したな、旅の者よ。続きはまた後で——見回りの時間だ。',
    ko: '자네와 오래 이야기했군, 나그네여. 나중에 계속하세 — 순찰 갈 시간이네.',
    hi: 'मैंने तुमसे काफ़ी देर बात की, मुसाफ़िर। बाद में जारी रखेंगे — मेरी गश्त का समय है।',
    id: 'Aku sudah lama bicara denganmu, pengembara. Kita lanjutkan nanti — saatnya aku berpatroli.',
    vi: 'Ta đã nói chuyện với ngươi khá lâu, lữ khách. Để sau nhé — đến giờ ta đi tuần.',
    ar: 'تحدثت معك طويلًا أيها المسافر. نكمل لاحقًا — حان وقت دوريتي.',
    tr: 'Seninle uzun konuştum, yolcu. Sonra devam ederiz — devriye vaktim geldi.',
  },
  think: {
    ru: 'Задумался я, путник. Спроси ещё раз.',
    en: 'I was lost in thought, traveler. Ask again.',
    es: 'Me quedé pensando, viajero. Pregunta otra vez.',
    pt: 'Fiquei pensativo, viajante. Pergunte de novo.',
    zh: '我走神了，旅人。再问一遍吧。',
    ja: '考え込んでいた、旅の者よ。もう一度聞いてくれ。',
    ko: '생각에 잠겼었네, 나그네여. 다시 물어보게.',
    hi: 'मैं सोच में पड़ गया था, मुसाफ़िर। फिर से पूछो।',
    id: 'Aku sedang melamun, pengembara. Tanyakan sekali lagi.',
    vi: 'Ta mải suy nghĩ, lữ khách. Hỏi lại lần nữa đi.',
    ar: 'شرد ذهني أيها المسافر. اسأل مرة أخرى.',
    tr: 'Dalıp gittim, yolcu. Bir daha sor.',
  },
};

// ——— Нормализация и поиск ключей ———

// Общая чистка: NFC, нижний регистр, «ё»→«е», арабские огласовки и варианты алифа, нукта в хинди.
function base(s) {
  return String(s == null ? '' : s).normalize('NFC').replace(/İ/g, 'i').toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/़/g, '');
}
const punct = (s) => s.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ');
// Латиница без диакритики: «nasıl»→«nasil», «cómo»→«como», «đá»→«da». Остальные письменности не трогаем.
const fold = (s) => s.replace(/ı/g, 'i').replace(/đ/g, 'd')
  .replace(/[À-ɏḀ-ỿ]/g, (c) => c.normalize('NFD').replace(/[̀-ͯ]/g, ''));

// Текст игрока: t — как написан (после чистки), f — латиница без диакритики. Оба с пробелами по краям.
// Латиница, слитая с иероглифами/хангылем («我的pet在哪里»), отделяется пробелом, чтобы ловились ключи вроде «pet».
const CJK_CH = '\\u3040-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff\\uac00-\\ud7af\\u1100-\\u11ff\\u3130-\\u318f';
const CJK_LAT = new RegExp(`([${CJK_CH}])([a-z0-9])`, 'g');
const LAT_CJK = new RegExp(`([a-z0-9])([${CJK_CH}])`, 'g');
function prep(text) {
  const t = ' ' + punct(base(text)).replace(CJK_LAT, '$1 $2').replace(LAT_CJK, '$1 $2').trim() + ' ';
  return { t, f: fold(t) };
}

const CJK_RE = /[぀-ヿ㐀-鿿豈-﫿가-힯ᄀ-ᇿ㄰-㆏]/;
const AR_RE = /[؀-ۿ]/;
const AR_PRE = ['', 'ال', 'و', 'وال', 'ب', 'بال', 'ل', 'لل', 'ف', 'فال'];   // арабские приставки перед словом
const ASCII_RE = /^[\x00-\x7f]*$/;

const keyCache = new Map();
function nk(k) {
  let v = keyCache.get(k);
  if (v === undefined) {
    const s = punct(base(k)).replace(/^ +/, '');   // пробел в конце ключа значим: «только целое слово»
    v = { s, ascii: ASCII_RE.test(s), cjk: CJK_RE.test(s), ar: AR_RE.test(s) };
    keyCache.set(k, v);
  }
  return v;
}
function hit(T, key) {
  const k = nk(key);
  if (!k.s.trim()) return false;
  const src = k.ascii ? T.f : T.t;
  if (k.cjk) return src.includes(k.s);
  if (k.ar) return AR_PRE.some((p) => src.includes(' ' + p + k.s));
  return src.includes(' ' + k.s);
}
function score(T, keys) { let n = 0; if (keys) for (const k of keys) if (hit(T, k)) n++; return n; }

const pick = (arr, seed) => arr[Math.abs(Math.floor(Number(seed) || 0)) % arr.length];

// ——— Определение языка ———

const VI_RE = /[ơưăđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹĩũ]/;
// Частые служебные слова (без диакритики) для латиницы без особых букв.
const STOP = {
  en: 'the is are how what where do does i you can to and my it of in get why who should which there this me your please'.split(' '),
  es: 'el la los las y en un una que como donde es de del al puedo hay esto mi yo tengo consigo para por cual cuanto hola gracias'.split(' '),
  pt: 'o os as e em um uma que como onde de do da no na posso tem isso meu eu voce nao para por qual quanto ola oi obrigado'.split(' '),
  id: 'apa bagaimana gimana cara di ke yang dan saya aku kamu bisa ini itu dari untuk dimana mana halo tidak ada mau berapa siapa kapan dengan sudah'.split(' '),
  tr: 'ne nasil nerede nereye bir ve bu mi mu ben sen icin var yok nedir merhaba neden kim bana sana ile gibi ama'.split(' '),
  vi: 'toi ban gi khong nao dau cua lam chao duoc nhu sao minh nay muon oi'.split(' '),
};
const STOP_SETS = Object.fromEntries(Object.entries(STOP).map(([l, a]) => [l, new Set(a)]));
const LATIN_LANGS = ['en', 'es', 'pt', 'id', 'tr', 'vi'];

function latinScores(T) {
  const words = T.f.trim().split(' ');
  const sc = {};
  for (const l of LATIN_LANGS) {
    let n = 0;
    for (const w of words) if (STOP_SETS[l].has(w)) n += 2;
    for (const e of WIKI) n += score(T, e.keys[l]);
    for (const e of TALK) n += score(T, e.keys[l]);
    for (const [, list] of REFUSE) n += score(T, list[l]);
    sc[l] = n;
  }
  return sc;
}

// Олег 20.10 (сводка): русский транслитом («Priviet kak dila», «gde vzyat derevo») рыцарь принимал за английский
// или португальский и отвечал «не понял». Узнаём транслит по частым русским словам и переводим в кириллицу.
const TR_WORDS = {
  privet: 'привет', priviet: 'привет', privetik: 'привет', privetstvuyu: 'приветствую', zdravstvuy: 'здравствуй', zdravstvuyte: 'здравствуйте',
  zdorovo: 'здорово', zdarova: 'здарова', kak: 'как', dela: 'дела', dila: 'дела', gde: 'где', chto: 'что', shto: 'что', chego: 'чего',
  kuda: 'куда', kogda: 'когда', pochemu: 'почему', zachem: 'зачем', skolko: 'сколько', mozhno: 'можно', nado: 'надо', nuzhno: 'нужно',
  hochu: 'хочу', khochu: 'хочу', pomogi: 'помоги', spasibo: 'спасибо', poka: 'пока', kto: 'кто', tebya: 'тебя', menya: 'меня', mne: 'мне',
  tut: 'тут', zdes: 'здесь', eto: 'это', vzyat: 'взять', vziat: 'взять', kupit: 'купить', prodat: 'продать', derevo: 'дерево', drova: 'дрова',
  kamen: 'камень', kamni: 'камни', eda: 'еда', zoloto: 'золото', ostrov: 'остров', materik: 'материк', bilet: 'билет', rynok: 'рынок',
  pitomets: 'питомец', pitomec: 'питомец', rabochie: 'рабочие', rabochiy: 'рабочий', kvest: 'квест', kvesty: 'квесты', sunduk: 'сундук',
  pusti: 'пусти', plyt: 'плыть', uplyt: 'уплыть', dalshe: 'дальше', normalno: 'нормально', khorosho: 'хорошо', horosho: 'хорошо', ladno: 'ладно',
};
const TR_LETTERS = [['shch', 'щ'], ['sch', 'щ'], ['zh', 'ж'], ['kh', 'х'], ['ch', 'ч'], ['sh', 'ш'], ['ts', 'ц'], ['yu', 'ю'], ['ya', 'я'], ['yo', 'ё'],
  ['iu', 'ю'], ['ia', 'я'], ['iy', 'ий'], ['yy', 'ый'], ['a', 'а'], ['b', 'б'], ['c', 'ц'], ['d', 'д'], ['e', 'е'], ['f', 'ф'], ['g', 'г'], ['h', 'х'],
  ['i', 'и'], ['j', 'й'], ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['q', 'к'], ['r', 'р'], ['s', 'с'], ['t', 'т'],
  ['u', 'у'], ['v', 'в'], ['w', 'в'], ['x', 'кс'], ['y', 'ы'], ['z', 'з'], ["'", 'ь']];
/** Русский транслитом → та же фраза кириллицей; не транслит → null. */
export function ruTranslit(text) {
  const raw = String(text == null ? '' : text);
  if (!/[a-z]/i.test(raw) || /[^\x00-\x7f]/.test(raw)) return null;
  const words = raw.toLowerCase().match(/[a-z']+/g) || [];
  if (!words.some((w) => TR_WORDS[w])) return null;
  const en = STOP_SETS.en;
  if (words.filter((w) => en.has(w)).length > words.filter((w) => TR_WORDS[w]).length) return null;   // «how to get gold» — английский
  return raw.replace(/[a-z']+/gi, (w) => {
    const l = w.toLowerCase();
    if (TR_WORDS[l]) return TR_WORDS[l];
    let out = '';
    for (let i = 0; i < l.length;) {
      const m = TR_LETTERS.find(([k]) => l.startsWith(k, i));
      if (m) { out += m[1]; i += m[0].length; } else { out += l[i]; i++; }
    }
    return out;
  });
}

/** Язык реплики игрока: один из LANGS. По умолчанию 'en'. */
export function wikiLang(text) {
  const raw = String(text == null ? '' : text).normalize('NFC');
  if (/[Ѐ-ӿ]/.test(raw)) return 'ru';
  if (/[가-힯ᄀ-ᇿ㄰-㆏]/.test(raw)) return 'ko';
  if (/[぀-ヿㇰ-ㇿｦ-ﾟ]/.test(raw)) return 'ja';
  if (/[㐀-䶿一-鿿豈-﫿]/.test(raw)) return 'zh';
  if (/[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/.test(raw)) return 'ar';
  if (/[ऀ-ॿ]/.test(raw)) return 'hi';
  if (ruTranslit(raw)) return 'ru';
  const low = raw.toLowerCase();
  if (VI_RE.test(low)) return 'vi';
  if (/[ğışİö]/.test(raw) || /[ĞŞ]/.test(raw)) return 'tr';
  if (/[ñ¿¡]/.test(low)) return 'es';
  if (/[ãõ]/.test(low)) return 'pt';
  const sc = latinScores(prep(raw));
  if (/ç/.test(low)) return sc.tr > sc.pt ? 'tr' : 'pt';   // ç есть и в турецком, и в португальском
  let best = 'en', bs = 0;
  for (const l of LATIN_LANGS) if (sc[l] > bs) { bs = sc[l]; best = l; }
  return best;
}

/** Готовая фраза рыцаря на языке lang: slow, long, think (а также stats, money, ask, unknown). */
export function wikiPhrase(key, lang = 'en', seed = 0) {
  const p = PHRASES[key];
  if (!p) return '';
  const v = p[lang] || p.en;
  return Array.isArray(v) ? pick(v, seed) : v;
}

// Проход по спискам для набора языков: отказы → статьи → разговор. null — ничего не нашлось.
let foundId = '';   // какая статья ответила последней (для «Дальше»)
function findAnswer(T, langs, lang, seed) {
  for (const [name, list] of REFUSE) if (langs.some((l) => score(T, list[l]) > 0)) return wikiPhrase(name, lang, seed);
  for (const arr of [WIKI, TALK]) {
    let best = null, bs = 0;
    for (const e of arr) {
      let s = 0;
      for (const l of langs) s = Math.max(s, score(T, e.keys[l]));
      if (s > bs) { bs = s; best = e; }
    }
    if (best) { foundId = best.id; return pick(best.a[lang] || best.a.en, seed); }
  }
  return null;
}

/** Ответ рыцаря на реплику игрока — на языке игрока. seed — чтобы варианты чередовались. */
export function wikiAnswer(text, seed = Date.now()) {
  text = ruTranslit(text) || text;
  const lang = wikiLang(text);
  const T = prep(text);
  // Сначала ключи языка игрока, потом ключи всех языков (игроки мешают языки: «pet», «CROWN»), ответ — всё равно на языке игрока.
  return findAnswer(T, [lang], lang, seed) ?? findAnswer(T, LANGS, lang, seed) ?? wikiPhrase('unknown', lang, seed);
}

// Олег 14.10: «Дальше» после объяснения переработки — рыцарь продолжает цепочку: месторождение → хлеб → склад.
const CHAIN = { deposit: 'bread', bread: 'store' };
const CONT = {
  ru: ['дальше', 'потом', 'еще', 'продолж', 'и что'],
  en: ['next', 'more', 'then', 'go on', 'continue'],
  es: ['siguiente', 'luego', 'despues', 'mas ', 'continua', 'sigue'],
  pt: ['proximo', 'depois', 'mais ', 'continua', 'e agora'],
  zh: ['然后', '接下来', '继续', '下一步', '还有'],
  ja: ['次', 'それから', '続け', 'その後'],
  ko: ['다음', '그다음', '계속', '그리고'],
  hi: ['आगे', 'फिर', 'उसके बाद'],
  id: ['lanjut', 'terus', 'selanjutnya', 'berikutnya', 'lalu'],
  vi: ['tiếp', 'sau đó', 'rồi sao'],
  ar: ['التالي', 'بعد ذلك', 'ثم', 'استمر', 'كمل'],
  tr: ['devam', 'sonra', 'sonraki'],
};
const CHAIN_END = {
  ru: 'Это вся цепочка, путник: поле → мельница → квадрат. Спроси о другом.', en: "That's the whole chain, traveler: field → mill → square. Ask me something else.",
  es: 'Esa es toda la cadena, viajero: campo → molino → casilla. Pregunta otra cosa.', pt: 'Essa é toda a cadeia, viajante: campo → moinho → quadrado. Pergunte outra coisa.',
  zh: '整条链就是这些，旅人：田地 → 磨坊 → 方块。问点别的吧。', ja: 'これで全部だ、旅人よ：畑 → 粉ひき小屋 → マス。他のことを聞け。',
  ko: '이게 전부일세, 나그네: 밭 → 방앗간 → 칸. 다른 걸 묻게.', hi: 'पूरी कड़ी यही है, पथिक: खेत → चक्की → खाना। कुछ और पूछो।',
  id: 'Itulah seluruh rantainya, pengembara: ladang → penggilingan → kotak. Tanyakan hal lain.', vi: 'Cả chuỗi là vậy, lữ khách: ruộng → cối xay → ô. Hỏi điều khác đi.',
  ar: 'هذه السلسلة كلها أيها المسافر: حقل ← طاحون ← مربع. اسأل عن شيء آخر.', tr: 'Zincirin tamamı bu, yolcu: tarla → değirmen → kare. Başka bir şey sor.',
};

/** Ответ с памятью темы: prevId — статья прошлого ответа этому игроку. Возвращает { text, id }. */
export function wikiReply(text, seed = Date.now(), prevId = '') {
  text = ruTranslit(text) || text;
  const lang = wikiLang(text);
  const T = prep(text);
  const yes = T.t.trim().length <= 12 && LANGS.some((l) => score(T, YES_K[l]) > 0);
  if (prevId && (CHAIN[prevId] || prevId === 'store') && T.t.trim().length <= 24 && (yes || LANGS.some((l) => score(T, CONT[l]) > 0))) {
    const e = WIKI.find((x) => x.id === CHAIN[prevId]);
    if (!e) return { text: CHAIN_END[lang] || CHAIN_END.en, id: '' };
    return { text: pick(e.a[lang] || e.a.en, seed), id: e.id };
  }
  foundId = '';
  const a = wikiAnswer(text, seed);
  // Олег 28.10 (сводка): короткие «Квесты» и «Да» (на «Чем помочь советом?») рыцарь не узнавал — отвечаем, с чего начать
  if (!foundId && [].concat(PHRASES.unknown[lang] || PHRASES.unknown.en).includes(a) && ((yes && prevId === 'hello') || LANGS.some((l) => score(T, QUEST_K[l]) > 0))) {
    const e = WIKI.find((x) => x.id === 'island');
    return { text: pick(e.a[lang] || e.a.en, seed), id: e.id };
  }
  return { text: a, id: foundId };
}
const YES_K = {
  ru: ['да ', 'ага', 'угу', 'ок ', 'окей', 'конечно', 'давай', 'хочу', 'помоги'], en: ['yes', 'yeah', 'yep', 'ok ', 'okay', 'sure', 'please', 'help'],
  es: ['si ', 'vale', 'claro', 'ayuda'], pt: ['sim ', 'claro', 'ajuda'], zh: ['是', '好', '嗯', '帮'], ja: ['はい', 'うん', 'お願い'],
  ko: ['네', '응', '예', '도와'], hi: ['हाँ', 'हां', 'जी '], id: ['ya ', 'iya', 'oke', 'tolong'], vi: ['vâng', 'có ', 'ừ', 'giúp'],
  ar: ['نعم', 'اجل', 'ساعد'], tr: ['evet', 'tamam', 'yardim'],
};
const QUEST_K = {
  ru: ['квест', 'задани'], en: ['quest', 'mission', 'task'], es: ['mision', 'quest'], pt: ['missao', 'missoes', 'quest'],
  zh: ['任务'], ja: ['クエスト', '任務'], ko: ['퀘스트', '임무'], hi: ['क्वेस्ट', 'मिशन'], id: ['misi', 'quest'],
  vi: ['nhiệm vụ', 'quest'], ar: ['مهام', 'مهمه'], tr: ['gorev', 'quest'],
};


// AUTO-WIKI 09.12.2026 (Олег): каждую ночь скрипт 136:/root/work/wiki-daily дописывает статьи о новом в игре
// в /data/wiki-auto.json (12 языков, id «auto-…»). Сервер перечитывает файл раз в 10 мин — без перезапуска.
// Откат: python3 /root/work/wiki-daily/wiki_daily.py rollback (или удалить файл — авто-статьи уйдут за 10 мин).
const AUTO_WIKI_F = process.env.WIKI_AUTO_FILE || '/data/wiki-auto.json';
let autoWikiMt = -1;
function loadAutoWiki() {
  let mt = 0;
  try { mt = fs.statSync(AUTO_WIKI_F).mtimeMs; } catch { mt = 0; }
  if (mt === autoWikiMt) return;
  autoWikiMt = mt;
  let arr = [];
  if (mt) { try { arr = JSON.parse(fs.readFileSync(AUTO_WIKI_F, 'utf8')); } catch (e) { console.error('wiki-auto:', e.message); return; } }
  for (let i = WIKI.length - 1; i >= 0; i--) if (String(WIKI[i].id).startsWith('auto-')) WIKI.splice(i, 1);
  let n = 0;
  for (const e of Array.isArray(arr) ? arr : []) {
    if (!e || !String(e.id || '').startsWith('auto-') || !e.keys || !e.a) continue;
    if (!LANGS.every((l) => Array.isArray(e.keys[l]) && e.keys[l].length && Array.isArray(e.a[l]) && e.a[l].length)) continue;
    WIKI.push({ id: e.id, keys: e.keys, a: e.a }); n++;
  }
  console.log('wiki-auto: статей', n);
}
loadAutoWiki();
setInterval(loadAutoWiki, 10 * 60 * 1000).unref?.();
