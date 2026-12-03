// "How to speak" bank for IELTS Speaking, written for this app: answer formulas, Part 2 plans by cue-card type,
// Part 3 language functions, phrases by target band and everyday topic collocations.
// Static data: works offline and costs no AI requests.

export const SPEAK_LEVELS = [5.5, 6.5, 7.5, 8.5];

/** Target band (5.5…8.5 in steps of 0.5) → the guide level used for phrases. */
export const guideLevel = (band) => [...SPEAK_LEVELS].reverse().find((l) => Number(band) >= l) || 5.5;

export const SPEAK_LEVEL_NOTE = {
  5.5: 'Отвечайте полными предложениями и всегда добавляйте причину. Простые слова, но без пауз в каждом предложении.',
  6.5: 'Развивайте ответ: причина + пример. Разные связки, меньше повторов, не бойтесь сложных предложений.',
  7.5: 'Говорите свободно и естественно: идиоматичные выражения, сравнения, условные предложения, мало ошибок.',
  8.5: 'Главное — естественность: точные слова, гибкая грамматика, лёгкая речь без «заученных» фраз. Шаблоны — только как опора.',
};

// ---------- Tips and formulas for each part ----------

export const PART_TIPS = {
  1: {
    title: 'Part 1 · вопросы о вас (4–5 минут)',
    formula: ['Прямой ответ на вопрос — первым предложением.', 'Причина: почему так.', 'Пример или деталь из жизни: когда, где, с кем.', 'По желанию — короткий итог или сравнение с прошлым.'],
    rules: [
      'Отвечайте именно на заданный вопрос, а не на «похожую» тему.',
      'Никогда не отвечайте одним словом: 2–4 предложения — нормальная длина.',
      'Не обязательно говорить правду: важнее показать лексику и грамматику.',
      'Перефразируйте слова вопроса, а не повторяйте их: "Do you like…" → "I\'m really into…".',
      'Если вопрос о прошлом или будущем — используйте нужное время.',
    ],
    example: {
      q: 'Do you like cooking?',
      a: 'Yes, I\'m quite into it, actually. Cooking helps me switch off after a long day at university. For example, on Sundays I usually make plov for my whole family, and it takes about three hours. So it\'s more of a hobby than a chore for me.',
    },
  },
  2: {
    title: 'Part 2 · карточка (1 минута на подготовку, говорить 1–2 минуты)',
    formula: ['Вступление: что вы будете описывать.', 'Пункты карточки по порядку — каждому 2–4 предложения.', 'Детали: кто, где, когда, как выглядело, что вы чувствовали.', 'Последний пункт ("explain why…") — самый подробный.', 'Короткое заключение.'],
    rules: [
      'За минуту подготовки пишите ключевые слова, а не предложения.',
      'Выберите тему, о которой легко говорить, — даже если она не самая интересная.',
      'Говорите до тех пор, пока экзаменатор не остановит: 2 минуты лучше, чем 1.',
      'Рассказ о прошлом — прошедшие времена; описание человека или места — настоящее.',
      'Если мысль потерялась — используйте фразу-«паузу» и переходите к следующему пункту.',
    ],
  },
  3: {
    title: 'Part 3 · обсуждение (4–5 минут)',
    formula: ['Ваше мнение — сразу.', 'Объяснение: почему.', 'Пример: из вашей страны, новостей, жизни людей.', 'Другая сторона или будущее — для балла 7+.'],
    rules: [
      'Вопросы общие, не о вас: говорите о людях, обществе, стране.',
      'Ответ длиннее, чем в Part 1: 4–6 предложений.',
      'Можно взять паузу, чтобы подумать, — но заполните её фразой, а не тишиной.',
      'Сравнивайте: прошлое и настоящее, разные поколения, страны.',
      'Условные предложения и предположения о будущем поднимают балл за грамматику.',
    ],
  },
};

// ---------- Phrases by part, stage and level ----------

export const SPEAK_PHRASES = {
  1: [
    { stage: 'Начать ответ', by: {
      5.5: ['Yes, I do. …', 'Not really. …', 'I think …'],
      6.5: ['Well, to be honest, …', 'Actually, I\'m quite into …', 'I\'d say …'],
      7.5: ['I\'m a big fan of …', 'It\'s not really my cup of tea, to be honest.', 'Funnily enough, …'],
      8.5: ['I\'ve always had a soft spot for …', 'I can\'t say I\'m particularly keen on …', 'It depends on my mood, really, but …'],
    } },
    { stage: 'Причина', by: {
      5.5: ['because …', 'I like it because …'],
      6.5: ['The main reason is that …', 'That\'s mainly because …'],
      7.5: ['What I love about it is that …', 'It helps me to …'],
      8.5: ['I suppose the appeal is that …', 'It gives me a chance to …'],
    } },
    { stage: 'Пример', by: {
      5.5: ['For example, …', 'Last week I …'],
      6.5: ['For instance, last weekend I …', 'A good example is …'],
      7.5: ['Just the other day, I …', 'Whenever I get the chance, I …'],
      8.5: ['Only last month, I …', 'There\'s nothing better than …'],
    } },
    { stage: 'Как часто / когда', by: {
      5.5: ['every day', 'at the weekend', 'sometimes'],
      6.5: ['once or twice a week', 'from time to time', 'whenever I have free time'],
      7.5: ['every now and then', 'more often than not', 'once in a blue moon'],
      8.5: ['as often as I can', 'on the odd occasion', 'pretty much every day'],
    } },
    { stage: 'Закончить', by: {
      5.5: ['So, I really like it.', 'That\'s why I …'],
      6.5: ['So, all in all, …', 'That\'s why I …'],
      7.5: ['So it\'s more of a … than a … for me.', 'I can\'t imagine my life without it.'],
      8.5: ['So, on the whole, …', 'I\'d say it\'s become part of who I am.'],
    } },
  ],
  2: [
    { stage: 'Вступление', by: {
      5.5: ['I want to talk about …', 'I\'m going to describe …'],
      6.5: ['I\'d like to talk about …', 'The … I\'m going to describe is …'],
      7.5: ['I\'ve chosen to talk about …', 'There are quite a few …, but the one that stands out is …'],
      8.5: ['I\'d like to tell you about …, which has stayed with me ever since.', 'Off the top of my head, the … that comes to mind is …'],
    } },
    { stage: 'Обстановка: когда и где', by: {
      5.5: ['It was in …', 'It happened when I was …'],
      6.5: ['It was back in …', 'At that time, I was …'],
      7.5: ['This goes back to …, when I was …', 'If I remember correctly, it was …'],
      8.5: ['It must have been about … years ago, when …', 'At the time, I was in the middle of …'],
    } },
    { stage: 'Рассказ и детали', by: {
      5.5: ['First, … Then, …', 'After that, …'],
      6.5: ['What happened was …', 'The best part was when …'],
      7.5: ['To cut a long story short, …', 'What struck me most was …'],
      8.5: ['What I didn\'t expect was …', 'The thing that really stuck in my mind was …'],
    } },
    { stage: 'Чувства', by: {
      5.5: ['I was very happy.', 'I felt …'],
      6.5: ['I was absolutely thrilled.', 'It made me feel …'],
      7.5: ['I was over the moon.', 'It was a real eye-opener for me.'],
      8.5: ['I was completely blown away.', 'It left a lasting impression on me.'],
    } },
    { stage: 'Почему это важно / вывод', by: {
      5.5: ['It was important for me because …', 'That\'s why I remember it.'],
      6.5: ['The reason it was so special is that …', 'It taught me that …'],
      7.5: ['Looking back, I realise …', 'That\'s why it means so much to me.'],
      8.5: ['In hindsight, it shaped the way I …', 'It\'s something I\'ll always treasure.'],
    } },
    { stage: 'Если мысль потерялась', by: {
      5.5: ['Let me think…', 'Well, …'],
      6.5: ['Let me think for a second…', 'What else can I say…'],
      7.5: ['I can\'t quite remember the details, but …', 'Anyway, going back to …'],
      8.5: ['It\'s hard to put into words, but …', 'Anyway, where was I? Oh yes, …'],
    } },
  ],
  3: [
    { stage: 'Мнение', by: {
      5.5: ['I think …', 'In my opinion, …'],
      6.5: ['From my point of view, …', 'I strongly believe that …'],
      7.5: ['It seems to me that …', 'As far as I\'m concerned, …'],
      8.5: ['I\'d be inclined to say that …', 'My gut feeling is that …'],
    } },
    { stage: 'Обоснование и пример', by: {
      5.5: ['because …', 'For example, in my country …'],
      6.5: ['This is mainly because …', 'Take … for example.'],
      7.5: ['The reason I say this is that …', 'A case in point is …'],
      8.5: ['What lies behind this is …', 'You only have to look at … to see that …'],
    } },
    { stage: 'Плюсы и минусы', by: {
      5.5: ['One good thing is …', 'One bad thing is …'],
      6.5: ['On the one hand, … On the other hand, …', 'The main drawback is …'],
      7.5: ['The upside is …, but the downside is …', 'Having said that, …'],
      8.5: ['While there are clear benefits, …', 'That said, it\'s not without its problems.'],
    } },
    { stage: 'Если бы… (гипотеза)', by: {
      5.5: ['If …, people will …', 'Maybe …'],
      6.5: ['If …, I think people would …', 'Imagine if …'],
      7.5: ['If the government were to …, it would …', 'Had they …, things might have been different.'],
      8.5: ['Were … to happen, I suspect …', 'Supposing …, the consequences could be …'],
    } },
    { stage: 'Решение проблемы', by: {
      5.5: ['People should …', 'The government can …'],
      6.5: ['One solution could be to …', 'It would help if …'],
      7.5: ['The most effective way to tackle this would be to …', 'Authorities could consider …'],
      8.5: ['A long-term fix would involve …', 'Rather than …, it would make more sense to …'],
    } },
    { stage: 'Согласие и несогласие', by: {
      5.5: ['I agree.', 'I don\'t agree.'],
      6.5: ['I partly agree, but …', 'I\'m not sure I agree with that.'],
      7.5: ['I couldn\'t agree more.', 'I see what you mean, but …'],
      8.5: ['That\'s a fair point, although …', 'I\'d take issue with that, actually.'],
    } },
    { stage: 'Будущее и вероятность', by: {
      5.5: ['In the future, …', 'Maybe people will …'],
      6.5: ['It\'s quite likely that …', 'I expect that …'],
      7.5: ['There\'s a good chance that …', 'By 2040, people will probably be …'],
      8.5: ['In all likelihood, …', 'I wouldn\'t be surprised if …'],
    } },
    { stage: 'Сравнение: раньше и сейчас', by: {
      5.5: ['In the past, … Now, …', '… is different now.'],
      6.5: ['Compared to the past, …', 'Nowadays, … whereas in the past …'],
      7.5: ['Things have changed a lot since …', 'Older generations used to …, but young people …'],
      8.5: ['There\'s been a marked shift towards …', 'Back in my parents\' day, …'],
    } },
  ],
};

/** Phrase groups for a part at a target band: [{ stage, items }]. */
export function partPhrases(part, band) {
  const lv = guideLevel(band);
  return (SPEAK_PHRASES[part] || []).map((g) => ({ stage: g.stage, items: g.by[lv] || [] }));
}

// ---------- Part 2: plans by cue-card type ----------

export const CARD_TYPES = {
  person: {
    title: 'Человек',
    match: /\b(person|someone|somebody|friend|teacher|man|woman|child|relative|family member|neighbour|neighbor|celebrity|athlete|singer|artist|leader)\b/i,
    steps: ['Кто это и откуда вы его знаете.', 'Как выглядит (коротко).', 'Характер — 2–3 качества с примерами.', 'Что вы делаете вместе / что он сделал.', 'Почему он для вас важен.'],
    words: {
      5.5: ['kind', 'friendly', 'funny', 'hard-working', 'clever'],
      6.5: ['generous', 'easy-going', 'reliable', 'patient', 'ambitious'],
      7.5: ['down-to-earth', 'open-minded', 'supportive', 'quick-witted', 'determined'],
      8.5: ['level-headed', 'charismatic', 'compassionate', 'resourceful', 'unassuming'],
    },
  },
  place: {
    title: 'Место',
    match: /\b(place|city|town|village|country|building|park|room|house|restaurant|shop|museum|area|street|garden|beach|cafe|café|library)\b/i,
    steps: ['Что это за место и где оно.', 'Когда и с кем вы там были.', 'Как оно выглядит: размер, вид, звуки, люди.', 'Что там можно делать.', 'Почему оно вам нравится (или запомнилось).'],
    words: {
      5.5: ['big', 'beautiful', 'quiet', 'busy', 'clean'],
      6.5: ['peaceful', 'crowded', 'modern', 'historic', 'spacious'],
      7.5: ['picturesque', 'bustling', 'cosy', 'off the beaten track', 'breathtaking'],
      8.5: ['tranquil', 'vibrant', 'awe-inspiring', 'steeped in history', 'unspoilt'],
    },
  },
  object: {
    title: 'Предмет',
    match: /\b(thing|object|item|gift|present|book|film|movie|photo|photograph|toy|device|gadget|piece of|website|app|song|painting|clothes|equipment)\b/i,
    steps: ['Что это за предмет.', 'Как он у вас появился (купили, подарили).', 'Как выглядит: цвет, размер, материал.', 'Как и как часто вы им пользуетесь.', 'Почему он для вас важен.'],
    words: {
      5.5: ['useful', 'expensive', 'new', 'small', 'nice'],
      6.5: ['handy', 'practical', 'valuable', 'fashionable', 'reliable'],
      7.5: ['sentimental value', 'state-of-the-art', 'user-friendly', 'eye-catching', 'durable'],
      8.5: ['priceless', 'cutting-edge', 'one of a kind', 'indispensable', 'beautifully crafted'],
    },
  },
  event: {
    title: 'Событие / случай',
    match: /\b(time when|occasion|event|experience|day|trip|journey|holiday|party|celebration|festival|wedding|competition|decision|mistake|achievement|success|surprise)\b/i,
    steps: ['Что произошло — одним предложением.', 'Когда и где это было, кто был рядом.', 'Как всё происходило — по порядку.', 'Что вы чувствовали.', 'Почему запомнилось / чему научило.'],
    words: {
      5.5: ['exciting', 'difficult', 'happy', 'surprised', 'nervous'],
      6.5: ['memorable', 'unexpected', 'stressful', 'rewarding', 'disappointed'],
      7.5: ['unforgettable', 'nerve-racking', 'a turning point', 'on cloud nine', 'a steep learning curve'],
      8.5: ['life-changing', 'bittersweet', 'a defining moment', 'humbling', 'nail-biting'],
    },
  },
};

/** Guess the card type from the cue card task ("Describe a person who…"). */
export function cardType(task = '') {
  const first = String(task).split(/[.\n]/)[0];
  // "a time when…" is always an event, even if it mentions a person or a place.
  if (/time when|occasion|experience/i.test(first)) return 'event';
  for (const k of ['person', 'place', 'object', 'event']) if (CARD_TYPES[k].match.test(first)) return k;
  return 'event';
}

// ---------- Everyday topic collocations: "english|русский", 5 per level ----------

const C = {
  'Work & study': {
    5.5: ['go to university|учиться в университете', 'study hard|усердно учиться', 'my favourite subject|мой любимый предмет', 'have a lot of homework|много домашки', 'work part-time|работать на полставки'],
    6.5: ['major in|специализироваться в', 'meet deadlines|успевать к сроку', 'a heavy workload|большая нагрузка', 'gain experience|набираться опыта', 'get on well with classmates|ладить с одногруппниками'],
    7.5: ['keep up with my studies|не отставать в учёбе', 'pull an all-nighter|не спать всю ночь над учёбой', 'a steep learning curve|быстро и трудно осваивать новое', 'juggle work and study|совмещать работу и учёбу', 'pursue a career in|строить карьеру в'],
    8.5: ['be snowed under with work|завален работой', 'find my true calling|найти своё призвание', 'climb the career ladder|подниматься по карьере', 'a rewarding career|карьера, приносящая удовлетворение', 'broaden my horizons|расширять кругозор'],
  },
  Hometown: {
    5.5: ['a small town|маленький город', 'a lot of people|много людей', 'nice parks|хорошие парки', 'old buildings|старые здания', 'grow up in|вырасти в'],
    6.5: ['the city centre|центр города', 'public transport|общественный транспорт', 'a lively place|оживлённое место', 'historical sites|исторические места', 'the cost of living|стоимость жизни'],
    7.5: ['born and bred|родился и вырос', 'a bustling city|оживлённый город', 'off the beaten track|вдали от туристов', 'traffic congestion|пробки', 'rapid development|быстрое развитие'],
    8.5: ['steeped in history|полный истории', 'a melting pot of cultures|смешение культур', 'the hustle and bustle|городская суета', 'urban sprawl|разрастание города', 'a sense of community|чувство общности'],
  },
  'Home & family': {
    5.5: ['live with my parents|жить с родителями', 'a big family|большая семья', 'my own room|своя комната', 'help my mum|помогать маме', 'spend time together|проводить время вместе'],
    6.5: ['get on well with|ладить с', 'a close-knit family|дружная семья', 'household chores|домашние дела', 'move out|съехать', 'a cosy flat|уютная квартира'],
    7.5: ['take after my father|быть похожим на отца', 'look up to|равняться на', 'family gatherings|семейные встречи', 'a home from home|дом вдали от дома', 'run the household|вести хозяйство'],
    8.5: ['bring up children|воспитывать детей', 'family ties|семейные связи', 'a sense of belonging|чувство принадлежности', 'see eye to eye|быть единого мнения', 'fly the nest|покинуть родительский дом'],
  },
  Hobbies: {
    5.5: ['in my free time|в свободное время', 'play football|играть в футбол', 'read books|читать книги', 'watch films|смотреть фильмы', 'go for a walk|гулять'],
    6.5: ['take up a hobby|заняться хобби', 'be keen on|увлекаться', 'unwind after work|расслабиться после работы', 'spend hours on|проводить часы за', 'a creative hobby|творческое хобби'],
    7.5: ['be really into|очень увлекаться', 'kill time|убивать время', 'switch off|отключиться от дел', 'a hobby that pays off|хобби, которое окупается', 'get hooked on|подсесть на'],
    8.5: ['a passion for|страсть к', 'lose track of time|забыть о времени', 'a welcome distraction|приятное отвлечение', 'recharge my batteries|восстановить силы', 'take it up seriously|заняться всерьёз'],
  },
  'Food & cooking': {
    5.5: ['home-made food|домашняя еда', 'eat out|есть в кафе', 'my favourite dish|любимое блюдо', 'healthy food|здоровая еда', 'cook dinner|готовить ужин'],
    6.5: ['a balanced diet|сбалансированное питание', 'traditional dishes|традиционные блюда', 'grab a bite|перекусить', 'a sweet tooth|сладкоежка', 'follow a recipe|готовить по рецепту'],
    7.5: ['mouth-watering|аппетитный', 'a home-cooked meal|домашний обед', 'junk food|фастфуд', 'a staple food|основной продукт', 'whip up a meal|быстро приготовить'],
    8.5: ['a culinary tradition|кулинарная традиция', 'tuck into|с удовольствием приняться за еду', 'an acquired taste|вкус, к которому надо привыкнуть', 'wholesome food|полезная еда', 'eat on the go|есть на ходу'],
  },
  Travel: {
    5.5: ['go on holiday|ехать в отпуск', 'travel abroad|ездить за границу', 'by plane|на самолёте', 'visit my relatives|навестить родственников', 'take photos|фотографировать'],
    6.5: ['a tourist attraction|достопримечательность', 'go sightseeing|осматривать достопримечательности', 'book a hotel|бронировать отель', 'a long journey|долгая поездка', 'local culture|местная культура'],
    7.5: ['travel on a budget|путешествовать экономно', 'get away from it all|сбежать от всего', 'soak up the atmosphere|впитать атмосферу', 'a once-in-a-lifetime trip|поездка раз в жизни', 'hit the road|отправиться в путь'],
    8.5: ['broaden my horizons|расширить кругозор', 'off the beaten track|вдали от туристических троп', 'immerse myself in the culture|погрузиться в культуру', 'catch the travel bug|заразиться путешествиями', 'a breathtaking view|захватывающий вид'],
  },
  Music: {
    5.5: ['listen to music|слушать музыку', 'my favourite singer|любимый певец', 'pop music|поп-музыка', 'play the guitar|играть на гитаре', 'sing songs|петь песни'],
    6.5: ['a catchy song|прилипчивая песня', 'go to a concert|пойти на концерт', 'a wide range of genres|много жанров', 'relax with music|расслабляться под музыку', 'background music|фоновая музыка'],
    7.5: ['have an ear for music|иметь музыкальный слух', 'lift my mood|поднимать настроение', 'a live performance|живое выступление', 'a huge fan of|большой фанат', 'can\'t get it out of my head|не выходит из головы'],
    8.5: ['an eclectic taste in music|разнообразный музыкальный вкус', 'music to my ears|бальзам на душу', 'strike a chord|задеть за живое', 'a timeless classic|вечная классика', 'evoke memories|вызывать воспоминания'],
  },
  Sport: {
    5.5: ['do sport|заниматься спортом', 'go to the gym|ходить в зал', 'play basketball|играть в баскетбол', 'go running|бегать', 'keep fit|держать форму'],
    6.5: ['stay in shape|быть в форме', 'work out|тренироваться', 'a team sport|командный вид спорта', 'build up stamina|развивать выносливость', 'take part in competitions|участвовать в соревнованиях'],
    7.5: ['get into the habit of|войти в привычку', 'let off steam|выпустить пар', 'a competitive spirit|дух соперничества', 'push myself|выкладываться', 'break a sweat|вспотеть, потрудиться'],
    8.5: ['an active lifestyle|активный образ жизни', 'be in peak condition|в отличной форме', 'a sense of achievement|чувство достижения', 'go the extra mile|сделать больше нужного', 'clear my head|очистить голову'],
  },
  Technology: {
    5.5: ['use my phone|пользоваться телефоном', 'social media|соцсети', 'play games|играть в игры', 'watch videos|смотреть видео', 'send messages|отправлять сообщения'],
    6.5: ['screen time|время у экрана', 'keep in touch|поддерживать связь', 'download apps|скачивать приложения', 'surf the internet|сидеть в интернете', 'online shopping|онлайн-покупки'],
    7.5: ['be glued to my phone|не отрываться от телефона', 'the latest gadgets|новейшие гаджеты', 'tech-savvy|разбирающийся в технике', 'go viral|стать вирусным', 'a digital detox|цифровой детокс'],
    8.5: ['be hooked on social media|подсесть на соцсети', 'a double-edged sword|палка о двух концах', 'stay up to date|быть в курсе', 'cutting-edge technology|передовые технологии', 'information overload|информационная перегрузка'],
  },
  'Weather & seasons': {
    5.5: ['hot summer|жаркое лето', 'cold winter|холодная зима', 'sunny day|солнечный день', 'it rains a lot|часто идёт дождь', 'my favourite season|любимое время года'],
    6.5: ['mild weather|мягкая погода', 'pouring with rain|льёт как из ведра', 'a heatwave|жара', 'chilly mornings|прохладные утра', 'clear skies|ясное небо'],
    7.5: ['freezing cold|ледяной холод', 'scorching hot|палящий', 'under the weather|неважно себя чувствовать', 'a change in the weather|смена погоды', 'bright and sunny|ясно и солнечно'],
    8.5: ['unpredictable weather|непредсказуемая погода', 'a breath of fresh air|глоток свежего воздуха', 'come rain or shine|в любую погоду', 'extreme temperatures|экстремальные температуры', 'a crisp autumn day|свежий осенний день'],
  },
  Shopping: {
    5.5: ['go shopping|ходить по магазинам', 'buy clothes|покупать одежду', 'a shopping centre|торговый центр', 'too expensive|слишком дорого', 'pay by card|платить картой'],
    6.5: ['window-shopping|смотреть витрины', 'a good bargain|выгодная покупка', 'shop online|покупать онлайн', 'on sale|со скидкой', 'compare prices|сравнивать цены'],
    7.5: ['shop till you drop|шопиться до упаду', 'cost an arm and a leg|стоить целое состояние', 'impulse buying|импульсивные покупки', 'a brand-name product|брендовая вещь', 'value for money|соотношение цены и качества'],
    8.5: ['splash out on|потратиться на', 'tighten my belt|затянуть пояс', 'a shopaholic|шопоголик', 'consumer culture|культура потребления', 'live within my means|жить по средствам'],
  },
  'Friends & people': {
    5.5: ['my best friend|лучший друг', 'meet friends|встречаться с друзьями', 'talk a lot|много разговаривать', 'help each other|помогать друг другу', 'a good person|хороший человек'],
    6.5: ['hang out with|тусоваться с', 'have a lot in common|иметь много общего', 'make new friends|заводить друзей', 'keep in touch|поддерживать связь', 'a loyal friend|верный друг'],
    7.5: ['hit it off|сразу поладить', 'a close friend|близкий друг', 'get on like a house on fire|отлично ладить', 'drift apart|отдалиться', 'someone I can count on|на кого можно положиться'],
    8.5: ['a friend for life|друг на всю жизнь', 'see eye to eye|быть единого мнения', 'a shoulder to cry on|жилетка, в которую можно поплакаться', 'build a rapport|наладить контакт', 'through thick and thin|в радости и в горе'],
  },
};

export const SPEAK_THEMES = Object.keys(C);

export function speakCollocations(theme, level) {
  return (C[theme]?.[level] || []).map((s) => { const [en, ru] = s.split('|'); return { en, ru }; });
}
