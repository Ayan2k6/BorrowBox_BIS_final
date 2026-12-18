export const languages = ['kk', 'en', 'ru'];

// Built-in KBTU examples use exact source titles so member listings keep their own wording.
// For descriptions, match the original paragraph before translating and retain the photo credit.
const samples = new Map([
  [
    "USB-микрофон Blue Yeti",
    "Blue Yeti USB microphone",
    "Blue Yeti USB микрофоны",
    "Для записи интервью, голоса за кадром и озвучки командных презентаций.",
    "For recording interviews, voice-overs, and narration for group presentations.",
    "Сұхбат жазуға, кадр сыртындағы дауысты жазуға және топтық таныстырылымды дыбыстауға арналған.",
  ],
  [
    "Веб-камера Logitech C920",
    "Logitech C920 webcam",
    "Logitech C920 веб-камерасы",
    "Для онлайн-защиты, собеседования или записи презентации на компьютере без камеры.",
    "For defending a project online, joining an interview, or recording a presentation on a computer without a camera.",
    "Жобаны онлайн қорғауға, сұхбаттасуға немесе камерасы жоқ компьютерде таныстырылым жазуға арналған.",
  ],
  [
    "SSD SanDisk Extreme Portable 1 ТБ",
    "SanDisk Extreme Portable SSD, 1 TB",
    "SanDisk Extreme Portable SSD, 1 ТБ",
    "Для переноса больших файлов между лабораторией и ноутбуком, например видео, 3D-моделей и архивов проектов.",
    "Transfer large files such as videos, 3D models, and project archives between a lab computer and a laptop.",
    "Бейне, 3D модель және жоба мұрағаты сияқты көлемді файлдарды зертхана компьютері мен ноутбук арасында тасымалдауға арналған.",
  ],
  [
    "Плата Arduino Uno R3",
    "Arduino Uno R3 board",
    "Arduino Uno R3 тақшасы",
    "Для лабораторных по электронике и проверки прототипов с датчиками или светодиодами.",
    "For electronics lab work and testing prototypes with sensors or LEDs.",
    "Электроника бойынша зертханалық жұмыстарға және датчиктері не жарық диодтары бар прототиптерді сынауға арналған.",
  ],
  [
    "USB-C хаб Anker PowerExpand 8‑in‑1",
    "Anker PowerExpand 8-in-1 USB-C hub",
    "Anker PowerExpand 8-in-1 USB-C хабы",
    "Позволяет подключить проектор по HDMI и флешку по USB-A во время защиты. Для вывода изображения порт USB-C ноутбука должен поддерживать видео.",
    "Connect a projector over HDMI and a flash drive over USB-A during a project defense. The laptop’s USB-C port must support video output.",
    "Жобаны қорғау кезінде проекторды HDMI арқылы, ал флеш-жадты USB-A арқылы қосуға болады. Кескін шығару үшін ноутбуктің USB-C порты бейне сигналын қолдауы керек.",
  ],
  [
    "Пауэрбанк Anker PowerCore 10000",
    "Anker PowerCore 10000 power bank",
    "Anker PowerCore 10000 сыртқы аккумуляторы",
    "Чтобы подзарядить телефон между парами. Для подключения нужен кабель под разъём вашего телефона.",
    "Recharge your phone between classes. Bring a cable that fits your phone.",
    "Сабақ арасында телефонды қуаттауға арналған. Телефоныңызға сәйкес кабель қажет.",
  ],
  [
    "Ноутбук Lenovo ThinkPad T480",
    "Lenovo ThinkPad T480 laptop",
    "Lenovo ThinkPad T480 ноутбугі",
    "Запасной ноутбук для лабораторных и подготовки проекта, когда своего компьютера нет под рукой.",
    "A spare laptop for lab work and project preparation when your own computer is unavailable.",
    "Өз компьютеріңіз қолда болмаған кезде зертханалық жұмыс орындауға және жоба дайындауға арналған қосалқы ноутбук.",
  ],
  [
    "Калькулятор Casio fx-991EX",
    "Casio fx-991EX scientific calculator",
    "Casio fx-991EX инженерлік калькуляторы",
    "Для задач по математике, физике и статистике. Для экзамена заранее уточните, разрешена ли эта модель.",
    "For mathematics, physics, and statistics. Check in advance whether this model is allowed in your exam.",
    "Математика, физика және статистика есептерін шығаруға арналған. Емтиханда осы үлгіге рұқсат етілетінін алдын ала біліп алыңыз.",
  ],
  [
    "Швейная машина Brother",
    "Brother sewing machine",
    "Brother тігін машинасы",
    "Для подшива брюк, мелкого ремонта одежды или изготовления костюма для выступления.",
    "For hemming trousers, making small clothing repairs, or sewing a costume for a performance.",
    "Шалбардың балағын қысқартуға, киімді жөндеуге немесе сахналық киім тігуге арналған.",
  ],
  [
    "Палатка Quechua Arpenaz 2 XL",
    "Quechua Arpenaz 2 XL tent",
    "Quechua Arpenaz 2 XL шатыры",
    "Двухместная палатка для ночёвки на природе или выезда на выходные.",
    "A two-person tent for an overnight stay outdoors or a weekend trip.",
    "Табиғат аясында түнеуге немесе демалыс күндері сапарға шығуға арналған екі адамдық шатыр.",
  ],
  [
    "Дрель-шуруповёрт Makita DDF485",
    "Makita DDF485 drill driver",
    "Makita DDF485 бұрғы-бұрауышы",
    "Для сборки мебели, крепления полок или небольшого ремонта дома.",
    "For assembling furniture, mounting shelves, or making small repairs around the home.",
    "Жиһаз жинауға, сөре бекітуге немесе үйде шағын жөндеу жұмыстарын жасауға арналған.",
  ],
  [
    "Колонка JBL PartyBox 710",
    "JBL PartyBox 710 speaker",
    "JBL PartyBox 710 дыбысзорайтқышы",
    "Для музыки на студенческом мероприятии, танцевальной репетиции или празднике. Нужна розетка.",
    "Play music at a student event, dance rehearsal, or celebration. A power outlet is required.",
    "Студенттік іс-шарада, би дайындығында немесе мерекеде музыка қоюға арналған. Электр розеткасы қажет.",
  ],
  [
    "Телескоп Celestron NexStar 130",
    "Celestron NexStar 130 telescope",
    "Celestron NexStar 130 телескопы",
    "Для наблюдения за Луной и планетами во время выезда за город или занятия по астрономии.",
    "Observe the Moon and planets on a trip out of town or during an astronomy class.",
    "Қала сыртына шыққанда немесе астрономия сабағында Ай мен ғаламшарларды бақылауға арналған.",
  ],
  [
    "Цифровое пианино Yamaha P-125",
    "Yamaha P-125 digital piano",
    "Yamaha P-125 цифрлық пианиносы",
    "Для репетиции, записи партии клавиш или выступления на студенческом вечере.",
    "For rehearsing, recording a keyboard part, or performing at a student event.",
    "Жаттығуға, пернелі аспап партиясын жазуға немесе студенттік кеште өнер көрсетуге арналған.",
  ],
  [
    "Экшн-камера GoPro HERO13 Black",
    "GoPro HERO13 Black action camera",
    "GoPro HERO13 Black экшн-камерасы",
    "Для съёмки от первого лица в велопоездке, походе или на спортивном мероприятии.",
    "Record a first-person view on a bike ride, a hike, or at a sporting event.",
    "Велосапарда, жорықта немесе спорттық іс-шарада өз көзіңізбен көрген көріністі бейнеге түсіруге арналған.",
  ],
  [
    "VR-гарнитура Meta Quest 3",
    "Meta Quest 3 VR headset",
    "Meta Quest 3 виртуалды шындық гарнитурасы",
    "Для знакомства с VR, вечеринки с друзьями или показа интерактивного проекта.",
    "Try virtual reality, share it with friends, or demonstrate an interactive project.",
    "Виртуалды шындықпен танысуға, достармен бірге пайдалануға немесе интерактивті жобаны көрсетуге арналған.",
  ],
  [
    "Дрон DJI Mini 4 Pro",
    "DJI Mini 4 Pro drone",
    "DJI Mini 4 Pro дроны",
    "Компактный дрон для съёмки общих планов в поездке или для короткометражки.",
    "A compact drone for capturing wide shots on a trip or for a short film.",
    "Сапарда немесе қысқаметражды фильм үшін кең көріністерді түсіруге арналған шағын дрон.",
  ],
  [
    "Sony PlayStation 5",
    "Sony PlayStation 5",
    "Sony PlayStation 5 ойын консолі",
    "Игровая консоль для турнира в общежитии или вечера с друзьями.",
    "A game console for a dorm tournament or an evening with friends.",
    "Жатақханада турнир өткізуге немесе достармен кешке ойын ойнауға арналған консоль.",
  ],
  [
    "Камера Sony α6400",
    "Sony α6400 camera",
    "Sony α6400 камерасы",
    "Беззеркальная камера для съёмки интервью, студенческого ролика или мероприятия.",
    "A mirrorless camera for filming interviews, student videos, or events.",
    "Сұхбат, студенттік бейнеролик немесе іс-шара түсіруге арналған айнасыз камера.",
  ],
  [
    "Проектор Epson EB-U04",
    "Epson EB-U04 projector",
    "Epson EB-U04 проекторы",
    "Проектор для защиты проекта, презентации или студенческого киновечера.",
    "A projector for a project defense, a presentation, or a student film night.",
    "Жобаны қорғауға, таныстырылым жасауға немесе студенттік кино кешін өткізуге арналған проектор.",
  ],
].map(([sourceTitle, enTitle, kkTitle, sourceDescription, enDescription, kkDescription]) => [
  `Пример · ${sourceTitle}`, {
    titles: { en: `Example · ${enTitle}`, kk: `Үлгі · ${kkTitle}` },
    sourceDescription,
    descriptions: { en: enDescription, kk: kkDescription },
  },
]));

// Local installations come with eight separate demo listings.
const seedItems = new Map([
  [
    "Scientific calculator",
    "Научный калькулятор",
    "Инженерлік калькулятор",
    "A scientific calculator for statistics and engineering classes. Please return it with the cover.",
    "Статистика мен инженерлік пәндерге арналған калькулятор. Қақпағымен бірге қайтарыңыз.",
  ],
  [
    "Camera for a campus shoot",
    "Камера для съёмки в кампусе",
    "Кампуста түсіруге арналған камера",
    "A compact camera with a strap. Useful for a class project or a walk around campus.",
    "Бауы бар шағын камера. Оқу жобасына немесе кампуста серуендеп жүріп түсіруге ыңғайлы.",
  ],
  [
    "Cordless drill set",
    "Набор с аккумуляторной дрелью",
    "Аккумуляторлы бұрғы жинағы",
    "A cordless drill and a small set of bits for light home tasks.",
    "Үйдегі шағын жұмыстарға арналған аккумуляторлы бұрғы мен ұштықтар жинағы.",
  ],
  [
    "Acoustic guitar",
    "Акустическая гитара",
    "Акустикалық гитара",
    "An acoustic guitar with a soft case. Good for a practice session.",
    "Жаттығуға арналған, жұмсақ қабы бар акустикалық гитара.",
  ],
  [
    "Two-person tent",
    "Двухместная палатка",
    "Екі адамдық шатыр",
    "A small tent with poles and pegs. Dry it before returning.",
    "Тіреулері мен қазықтары бар шағын шатыр. Қайтармас бұрын кептіріңіз.",
  ],
  [
    "Mini projector",
    "Мини-проектор",
    "Шағын проектор",
    "A portable projector for a presentation. HDMI cable included.",
    "Таныстырылымға арналған тасымалды проектор. HDMI кабелі жинаққа кіреді.",
  ],
  [
    "Adjustable laptop stand",
    "Регулируемая подставка для ноутбука",
    "Ноутбукке арналған реттелетін тұғыр",
    "A folding stand for studying at a desk. Fits most 13 to 15 inch laptops.",
    "Үстелде жұмыс істеуге арналған жиналмалы тұғыр. 13–15 дюймдік ноутбуктердің көбіне сай келеді.",
  ],
  [
    "Badminton set",
    "Набор для бадминтона",
    "Бадминтон жинағы",
    "Two rackets and three shuttlecocks in a carry bag.",
    "Тасымалдау сөмкесінде екі ракетка мен үш волан бар.",
  ],
].map(([sourceTitle, ruTitle, kkTitle, enDescription, kkDescription]) => [
  sourceTitle, { titles: { ru: ruTitle, kk: kkTitle }, enDescription, kkDescription },
]));

const kazakhLabels = new Map([
  ['Study essentials', 'Оқуға қажет заттар'],
  ['Electronics', 'Электроника'],
  ['Tools & home', 'Құралдар мен тұрмыстық заттар'],
  ['Outdoors', 'Табиғат аясындағы демалыс'],
  ['Hobbies', 'Хобби'],
  ['Main campus', 'Бас кампус'],
  ['Student residence', 'Жатақхана'],
  ['Library', 'Кітапхана'],
  ['Sports center', 'Спорт орталығы'],
]);

export function catalogLabel(row, language, prefix = 'name') {
  const english = row[`${prefix}_en`];
  return row[`${prefix}_${language}`] ?? (language === 'kk' ? kazakhLabels.get(english) : null)
    ?? english ?? row[`${prefix}_ru`] ?? '';
}

export function storedTranslations(item) {
  try { return JSON.parse(item?.translations_json ?? item?.item_translations_json ?? '{}') || {}; }
  catch { return {}; }
}

export function catalogTitle(input, language) {
  const title = typeof input === 'string' ? input : input.title ?? input.item_title;
  return storedTranslations(input)[language]?.title ?? samples.get(title)?.titles[language] ?? seedItems.get(title)?.titles[language] ?? title;
}

const notices = {
  en: 'This example listing and its condition are for demonstration. Availability has not been confirmed.',
  kk: 'Бұл үлгі хабарландыру. Заттың көрсетілген күйі үлгі ретінде берілген, ал оны уақытша алуға болатыны әлі расталған жоқ.',
};
const sampleNotices = [
  'Карточка и состояние демонстрационные, выдача не подтверждена.',
  'Демонстрационная карточка, выдача не подтверждена.',
];

function photoCredit(value, language) {
  if (language === 'kk') {
    return value.replace(/^Фото /, 'Фото: ').replace(', общественное достояние', ', қоғамдық игілік')
      .replace(', уменьшено.', ', өлшемі кішірейтілген.');
  }
  return value.replace(/^Фото /, 'Photo: ').replace(', общественное достояние', ', public domain')
    .replace(', уменьшено.', ', resized.');
}

export function catalogDescription(item, language) {
  const translated = storedTranslations(item)[language]?.description;
  if (translated != null) return translated;
  const entry = samples.get(item.title);
  if (entry?.descriptions[language]) {
    const [summary, ...credit] = item.description.split('\n\n');
    if (sampleNotices.some(notice => summary === `${entry.sourceDescription} ${notice}`)) {
      return [`${entry.descriptions[language]} ${notices[language]}`, ...credit.map(part => photoCredit(part, language))].join('\n\n');
    }
  }
  const seed = seedItems.get(item.title);
  if (seed && item.description.startsWith(seed.enDescription + ' / ')) {
    if (language === 'kk') return seed.kkDescription;
    if (language === 'ru') return item.description.slice(seed.enDescription.length + 3);
    return seed.enDescription;
  }
  return item.description;
}
