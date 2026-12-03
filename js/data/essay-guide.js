// "How to write" bank for Task 2 essays: plans for every essay type (and its variants),
// phrases and linking words by target band, and topic collocations for the 12 writing themes.
// Static data: works offline and costs no AI requests.

export const GUIDE_LEVELS = [5.5, 6.5, 7.5, 8.5];

export const LEVEL_NOTE = {
  5.5: 'Пишите просто и ясно: короткие предложения, понятные связки, одна мысль — одно предложение.',
  6.5: 'Связки разнообразнее, в каждом абзаце объяснение и пример, меньше повторов слов.',
  7.5: 'Точные словосочетания по теме, сложные предложения без ошибок, ясная позиция во всём эссе.',
  8.5: 'Главное — точность и естественность, а не шаблоны: экзаменатор снижает балл за заученные фразы. Используйте их как образец и меняйте под свою мысль.',
};

/** Which phrase groups help in each part of the essay. */
export const PHRASE_GROUPS = {
  paraphrase: 'Начало введения (перефраз)',
  opinion: 'Ваше мнение',
  outline: 'План эссе',
  topic: 'Главная идея абзаца',
  explain: 'Объяснение',
  example: 'Пример',
  contrast: 'Другая сторона / уступка',
  conclusion: 'Заключение',
};

// "…" marks the place for your own words.
export const PHRASES = {
  paraphrase: {
    5.5: ['Some people think that …', 'Many people believe that …', 'Nowadays, …'],
    6.5: ['It is often argued that …', 'There is a common belief that …', 'In recent years, …'],
    7.5: ['It is widely believed that …', 'There is an ongoing debate about whether …', "In today's world, an increasing number of …"],
    8.5: ['Whether … remains a contentious issue.', 'Few would dispute that …, yet …', 'Recent decades have witnessed …'],
  },
  opinion: {
    5.5: ['I agree that …', 'I think that …', 'In my opinion, …'],
    6.5: ['I completely agree that …', 'In my view, …', 'I believe that …'],
    7.5: ['I firmly believe that …', 'From my perspective, …', 'I would argue that …'],
    8.5: ['I am inclined to believe that …', 'I would contend that …', 'While …, I am convinced that …'],
  },
  outline: {
    5.5: ['This essay will talk about …', 'I will look at both sides.'],
    6.5: ['This essay will discuss both views.', 'This essay will examine the main causes and some possible solutions.'],
    7.5: ['This essay will examine both perspectives before reaching a conclusion.', 'The following paragraphs will outline …'],
    8.5: ['This essay will weigh both arguments before explaining why …', 'Although both views have merit, I will argue that …'],
  },
  topic: {
    5.5: ['First, …', 'The main reason is that …', 'Another reason is that …'],
    6.5: ['One reason why … is that …', 'The main advantage of … is that …', 'On the other hand, …'],
    7.5: ['The most compelling argument for … is that …', 'A further consideration is that …', 'Proponents of … argue that …'],
    8.5: ['Perhaps the most persuasive case for … rests on …', 'Equally significant is the fact that …', 'Critics of … contend that …'],
  },
  explain: {
    5.5: ['This means that …', 'This is because …', 'So, …'],
    6.5: ['As a result, …', 'This is mainly because …', 'In other words, …'],
    7.5: ['Consequently, …', 'This is largely due to the fact that …', 'This, in turn, leads to …'],
    8.5: ['This is not merely because …, but also because …', 'The implication is that …', 'This has far-reaching consequences for …'],
  },
  example: {
    5.5: ['For example, …', 'For instance, …'],
    6.5: ['A good example of this is …', 'For instance, in my country, …'],
    7.5: ['This is clearly illustrated by …', 'A case in point is …'],
    8.5: ['This is borne out by …', '… serves as a telling example.'],
  },
  contrast: {
    5.5: ['But …', 'However, …'],
    6.5: ['However, some people argue that …', 'Although …, …'],
    7.5: ['Admittedly, …', 'Nevertheless, …', 'While it is true that …, …'],
    8.5: ['Granted, …; however, …', 'Notwithstanding …, …', 'That said, …'],
  },
  conclusion: {
    5.5: ['In conclusion, …', 'To sum up, …'],
    6.5: ['In conclusion, I believe that …', 'Overall, …'],
    7.5: ['In conclusion, although …, I firmly believe that …', 'To conclude, the benefits of … clearly outweigh …'],
    8.5: ['On balance, …', 'All things considered, …', 'Ultimately, …'],
  },
};

export const LINKERS = {
  5.5: [
    ['Добавить', ['also', 'and', 'too', 'another']],
    ['Противопоставить', ['but', 'however']],
    ['Причина и следствие', ['because', 'so']],
    ['Пример', ['for example', 'for instance']],
    ['Порядок', ['first', 'second', 'finally']],
  ],
  6.5: [
    ['Добавить', ['moreover', 'in addition', 'besides']],
    ['Противопоставить', ['on the other hand', 'although', 'whereas']],
    ['Причина и следствие', ['as a result', 'therefore', 'due to']],
    ['Пример', ['such as', 'a good example is']],
    ['Порядок', ['firstly', 'secondly', 'lastly']],
  ],
  7.5: [
    ['Добавить', ['furthermore', 'what is more', 'not only … but also']],
    ['Противопоставить', ['nevertheless', 'despite', 'in contrast']],
    ['Причина и следствие', ['consequently', 'as a consequence', 'owing to']],
    ['Пример', ['to illustrate', 'namely']],
    ['Вывод', ['overall', 'to conclude']],
  ],
  8.5: [
    ['Добавить', ['in addition to this', 'equally', 'likewise']],
    ['Противопоставить', ['nonetheless', 'conversely', 'notwithstanding']],
    ['Причина и следствие', ['hence', 'thereby', 'thus']],
    ['Уступка', ['admittedly', 'granted', 'that said']],
    ['Вывод', ['on balance', 'all things considered']],
  ],
};

// ---------- Essay types and plans ----------

const INTRO = 'intro', BODY1 = 'body1', BODY2 = 'body2', CONCL = 'concl';
export const PART_TITLE = { intro: 'Введение', body1: 'Основная часть 1', body2: 'Основная часть 2', concl: 'Заключение' };
export const PART_WORDS = { intro: '40–60 слов', body1: '90–110 слов', body2: '90–110 слов', concl: '30–50 слов' };

const p = (key, groups, steps) => ({ key, groups, steps });

export const ESSAY_GUIDE = {
  opinion: {
    title: 'Opinion (agree or disagree)',
    howRu: 'В вопросе: "Do you agree or disagree?", "To what extent do you agree or disagree?"',
    variants: [
      {
        id: 'one-side', title: 'Одна позиция', minLevel: 0,
        noteRu: 'Полностью за или полностью против. Самый надёжный план для 5.5–7.',
        parts: [
          p(INTRO, ['paraphrase', 'opinion'], ['Перефразируйте утверждение своими словами.', 'Сразу напишите позицию: полностью согласен или не согласен.']),
          p(BODY1, ['topic', 'explain', 'example'], ['Первая причина вашей позиции — в первом предложении.', 'Объясните её 1–2 предложениями.', 'Приведите конкретный пример.']),
          p(BODY2, ['topic', 'explain', 'example'], ['Вторая причина в пользу той же позиции.', 'Объяснение.', 'Пример или следствие.']),
          p(CONCL, ['conclusion', 'opinion'], ['Повторите позицию другими словами.', 'Кратко назовите обе причины. Без новых идей.']),
        ],
      },
      {
        id: 'partly', title: 'Частично согласен', minLevel: 7.5,
        noteRu: 'Сложнее: позиция должна быть видна во введении и заключении. Не превращайте эссе в Discussion ("some people… others…").',
        parts: [
          p(INTRO, ['paraphrase', 'opinion'], ['Перефразируйте утверждение.', 'Скажите, в чём согласны, а в чём нет.']),
          p(BODY1, ['topic', 'explain', 'example'], ['С чем вы согласны и почему.', 'Объяснение и пример.']),
          p(BODY2, ['contrast', 'explain', 'example'], ['С чем вы не согласны и почему.', 'Объяснение и пример.']),
          p(CONCL, ['conclusion', 'opinion'], ['Итоговая позиция: какая сторона для вас весомее.']),
        ],
      },
    ],
    mistakesRu: ['Позиция появляется только в заключении.', 'Позиция меняется в середине эссе.', 'Эссе построено как "some people think… others think…" — это другой тип (Discussion).'],
    needsOpinion: true,
  },
  discussion: {
    title: 'Discuss both views',
    howRu: 'В вопросе: "Discuss both views and give your own opinion."',
    variants: [
      {
        id: 'both-views', title: 'Обе точки зрения + мнение', minLevel: 0,
        noteRu: 'Сначала взгляд, с которым вы не согласны, потом ваш.',
        parts: [
          p(INTRO, ['paraphrase', 'outline', 'opinion'], ['Перефразируйте обе точки зрения.', 'Напишите, какую поддерживаете вы.']),
          p(BODY1, ['topic', 'explain', 'example'], ['Первая точка зрения (с которой вы НЕ согласны): почему так думают.', 'Пример.']),
          p(BODY2, ['contrast', 'explain', 'example'], ['Вторая точка зрения (ваша): почему так думают.', 'Пример.', 'Почему она убедительнее.']),
          p(CONCL, ['conclusion', 'opinion'], ['Обе стороны в одном предложении.', 'Ваше мнение ещё раз.']),
        ],
      },
    ],
    mistakesRu: ['Нет своего мнения — Task Response не выше 5.', 'Одна сторона описана подробно, другая — одним предложением.', 'Мнение во введении и в заключении разное.'],
    needsOpinion: true,
  },
  advantages: {
    title: 'Advantages / disadvantages',
    howRu: 'Три вида вопроса: "What are the advantages and disadvantages?", "Do the advantages outweigh the disadvantages?", "Is this a positive or negative development?"',
    variants: [
      {
        id: 'discuss', title: 'Плюсы и минусы', minLevel: 0,
        noteRu: 'Вопрос "What are the advantages and disadvantages?". Мнение нужно, только если о нём спрашивают.',
        parts: [
          p(INTRO, ['paraphrase', 'outline'], ['Перефразируйте вопрос.', 'Скажите, что разберёте и плюсы, и минусы.']),
          p(BODY1, ['topic', 'explain', 'example'], ['Два плюса с объяснением.', 'Пример.']),
          p(BODY2, ['contrast', 'explain', 'example'], ['Два минуса с объяснением.', 'Пример.']),
          p(CONCL, ['conclusion'], ['Короткий итог: есть и плюсы, и минусы.']),
        ],
      },
      {
        id: 'outweigh', title: 'Что перевешивает', minLevel: 0,
        noteRu: 'Вопрос "Do the advantages outweigh the disadvantages?". Дайте ответ сразу и покажите обе стороны.',
        parts: [
          p(INTRO, ['paraphrase', 'opinion'], ['Перефразируйте вопрос.', 'Сразу ответ: плюсы или минусы перевешивают.']),
          p(BODY1, ['contrast', 'explain', 'example'], ['Более слабая сторона: признайте её.', 'Пример.']),
          p(BODY2, ['topic', 'explain', 'example'], ['Более сильная сторона и почему она важнее.', 'Пример.']),
          p(CONCL, ['conclusion', 'opinion'], ['Повторите ответ: что перевешивает и почему.']),
        ],
      },
      {
        id: 'posneg', title: 'Позитивно или негативно', minLevel: 0,
        noteRu: 'Вопрос "Is this a positive or negative development?". Выберите: позитивно, негативно или скорее позитивно.',
        parts: [
          p(INTRO, ['paraphrase', 'opinion'], ['Перефразируйте явление.', 'Ваша оценка: позитивно, негативно или скорее одно, чем другое.']),
          p(BODY1, ['topic', 'explain', 'example'], ['Главная причина вашей оценки.', 'Пример.']),
          p(BODY2, ['contrast', 'explain', 'example'], ['Вторая причина или другая сторона — и почему она слабее.']),
          p(CONCL, ['conclusion', 'opinion'], ['Повторите оценку другими словами.']),
        ],
      },
    ],
    mistakesRu: ['На вопрос "outweigh" описаны только плюсы — это не ответ на вопрос.', 'Нет мнения, хотя вопрос его просит.', 'Плюсы и минусы перемешаны в одном абзаце.'],
  },
  problem: {
    title: 'Problem / solution',
    howRu: 'В вопросе: "What are the causes / problems…? What can be done / What solutions…?"',
    variants: [
      {
        id: 'causes-solutions', title: 'Причины и решения', minLevel: 0,
        noteRu: 'Каждому абзацу — своя часть вопроса. Если спрашивают causes и effects, пишите их, а не решения.',
        parts: [
          p(INTRO, ['paraphrase', 'outline'], ['Перефразируйте проблему.', 'Скажите, что разберёте причины (или проблемы) и решения.']),
          p(BODY1, ['topic', 'explain', 'example'], ['Две причины или проблемы с объяснением.', 'Пример.']),
          p(BODY2, ['topic', 'explain', 'example'], ['Решения — к каждой причине своё.', 'Кто должен это сделать: государство, школы, люди.']),
          p(CONCL, ['conclusion'], ['Кратко: главные причины и решения.']),
        ],
      },
    ],
    mistakesRu: ['Решения не связаны с причинами.', 'Написано только о причинах, решений нет.', 'Ответ не на тот вопрос: вместо effects написаны solutions.'],
  },
  twopart: {
    title: 'Two-part question',
    howRu: 'Два прямых вопроса, например "Why is this happening? Is it a good thing?"',
    variants: [
      {
        id: 'two-questions', title: 'Два вопроса — два абзаца', minLevel: 0,
        noteRu: 'Ответьте на оба вопроса уже во введении, потом подробно — по абзацу на каждый.',
        parts: [
          p(INTRO, ['paraphrase', 'opinion'], ['Перефразируйте тему.', 'Короткие ответы на оба вопроса.']),
          p(BODY1, ['topic', 'explain', 'example'], ['Подробный ответ на вопрос 1.', 'Пример.']),
          p(BODY2, ['topic', 'explain', 'example'], ['Подробный ответ на вопрос 2.', 'Пример.']),
          p(CONCL, ['conclusion'], ['Итог по обоим вопросам.']),
        ],
      },
    ],
    mistakesRu: ['Ответ только на один вопрос.', 'Ответ на второй вопрос спрятан в конце первого абзаца.'],
  },
};

export const GENERAL_RULES = [
  'Введение → 2 абзаца основной части → заключение. 250–290 слов.',
  'Абзац основной части: главная идея → объяснение → пример → короткий вывод.',
  'Около 5 минут на план из 40.',
  'Ответьте на все части вопроса — иначе Task Response не выше 5.',
  'В заключении нет новых идей.',
];

/** Variants of a type that fit the level (partly agree only from 7.5). */
export const variantsFor = (type, level) => (ESSAY_GUIDE[type]?.variants || []).filter((v) => level >= v.minLevel);
export const findVariant = (type, id) => (ESSAY_GUIDE[type]?.variants || []).find((v) => v.id === id) || ESSAY_GUIDE[type]?.variants[0] || null;

/** The checklist shown before sending a guided essay. */
export function checklist(type, variantId) {
  const out = ['Во введении вопрос перефразирован, а не скопирован.'];
  const needsView = ESSAY_GUIDE[type]?.needsOpinion || ['outweigh', 'posneg'].includes(variantId);
  if (needsView) out.push('Моё мнение видно во введении и в заключении.');
  if (type === 'twopart' || type === 'problem') out.push('Я ответил на все части вопроса.');
  if (variantId === 'outweigh' || type === 'discussion') out.push('Показаны обе стороны, а не одна.');
  out.push('В каждом абзаце основной части есть пример.', 'Не меньше 250 слов.', 'В заключении нет новых идей.');
  return out;
}

// ---------- Topic collocations: "english|русский", 6 per level ----------

const C = {
  Education: {
    5.5: ['get a good education|получить хорошее образование', 'do homework|делать домашнее задание', 'pass an exam|сдать экзамен', 'learn new skills|осваивать новые навыки', 'go to university|учиться в университете', 'online lessons|онлайн-уроки'],
    6.5: ['gain practical skills|получать практические навыки', 'academic performance|успеваемость', 'tuition fees|плата за обучение', 'higher education|высшее образование', 'distance learning|дистанционное обучение', 'a well-rounded education|разностороннее образование'],
    7.5: ['foster critical thinking|развивать критическое мышление', 'equip students with skills|давать студентам навыки', 'rote learning|зубрёжка', 'a heavy academic workload|большая учебная нагрузка', 'vocational training|профессиональное обучение', 'bridge the gap between theory and practice|сокращать разрыв между теорией и практикой'],
    8.5: ['cultivate intellectual curiosity|воспитывать интеллектуальную любознательность', 'an exam-oriented system|система, нацеленная на экзамены', 'widen access to higher education|расширять доступ к высшему образованию', 'lifelong learning|обучение на протяжении всей жизни', 'pedagogical approaches|педагогические подходы', 'place undue emphasis on grades|придавать чрезмерное значение оценкам'],
  },
  Technology: {
    5.5: ['use the internet|пользоваться интернетом', 'social media|соцсети', 'mobile phones|мобильные телефоны', 'save time|экономить время', 'play computer games|играть в компьютерные игры', 'send messages|отправлять сообщения'],
    6.5: ['rely on technology|полагаться на технологии', 'access information|получать доступ к информации', 'screen time|время у экрана', 'online privacy|конфиденциальность в интернете', 'technological progress|технический прогресс', 'work remotely|работать удалённо'],
    7.5: ['the digital divide|цифровое неравенство', 'artificial intelligence|искусственный интеллект', 'automate routine tasks|автоматизировать рутинные задачи', 'be addicted to devices|зависеть от гаджетов', 'data security|безопасность данных', 'revolutionise communication|кардинально изменить общение'],
    8.5: ['erode face-to-face interaction|подрывать живое общение', 'an unprecedented pace of innovation|беспрецедентные темпы инноваций', 'render jobs obsolete|делать профессии ненужными', 'exacerbate inequality|усугублять неравенство', 'ethical implications|этические последствия', 'harness technology|использовать технологии с пользой'],
  },
  Environment: {
    5.5: ['protect the environment|защищать окружающую среду', 'air pollution|загрязнение воздуха', 'recycle rubbish|перерабатывать мусор', 'save energy|экономить энергию', 'plant trees|сажать деревья', 'climate change|изменение климата'],
    6.5: ['reduce carbon emissions|сокращать выбросы углерода', 'renewable energy|возобновляемая энергия', 'global warming|глобальное потепление', 'public transport|общественный транспорт', 'endangered species|исчезающие виды', 'waste disposal|утилизация отходов'],
    7.5: ['fossil fuels|ископаемое топливо', 'carbon footprint|углеродный след', 'deforestation|вырубка лесов', 'sustainable development|устойчивое развитие', 'environmentally friendly alternatives|экологичные альтернативы', 'impose a carbon tax|ввести налог на выбросы'],
    8.5: ['mitigate the effects of climate change|смягчать последствия изменения климата', 'irreversible damage to ecosystems|необратимый ущерб экосистемам', 'transition to a low-carbon economy|переход к низкоуглеродной экономике', 'biodiversity loss|утрата биоразнообразия', 'ecological degradation|деградация экологии', 'curb consumption|сдерживать потребление'],
  },
  Health: {
    5.5: ['stay healthy|оставаться здоровым', 'do exercise|заниматься спортом', 'eat junk food|есть фастфуд', 'see a doctor|сходить к врачу', 'get enough sleep|высыпаться', 'a healthy lifestyle|здоровый образ жизни'],
    6.5: ['a balanced diet|сбалансированное питание', 'physical activity|физическая активность', 'health problems|проблемы со здоровьем', 'mental health|психическое здоровье', 'medical treatment|лечение', 'a sedentary lifestyle|сидячий образ жизни'],
    7.5: ['obesity rates|уровень ожирения', 'preventive healthcare|профилактическая медицина', 'chronic diseases|хронические заболевания', 'promote healthy eating|продвигать здоровое питание', 'the healthcare system|система здравоохранения', 'life expectancy|продолжительность жизни'],
    8.5: ['place a strain on public healthcare|создавать нагрузку на здравоохранение', 'lifestyle-related illnesses|болезни образа жизни', 'raise public awareness|повышать осведомлённость общества', 'detrimental to well-being|вредный для благополучия', 'access to affordable treatment|доступ к недорогому лечению', 'adopt healthier habits|перенимать более здоровые привычки'],
  },
  Work: {
    5.5: ['find a job|найти работу', 'earn money|зарабатывать деньги', 'work long hours|работать много часов', 'a part-time job|работа на полставки', 'a good salary|хорошая зарплата', 'work in a team|работать в команде'],
    6.5: ['job satisfaction|удовлетворённость работой', 'career prospects|карьерные перспективы', 'work-life balance|баланс работы и жизни', 'the unemployment rate|уровень безработицы', 'gain work experience|получать опыт работы', 'flexible working hours|гибкий график'],
    7.5: ['job security|стабильность работы', 'climb the career ladder|подниматься по карьерной лестнице', 'a highly competitive job market|высококонкурентный рынок труда', 'boost productivity|повышать продуктивность', 'employee motivation|мотивация сотрудников', 'the gig economy|экономика подработок'],
    8.5: ['be prone to burnout|быть склонным к выгоранию', 'a skills shortage|нехватка квалифицированных кадров', 'entrepreneurial spirit|предпринимательский дух', 'a remuneration package|пакет вознаграждения', 'job displacement|вытеснение рабочих мест', 'intrinsic motivation|внутренняя мотивация'],
  },
  Society: {
    5.5: ['young people|молодые люди', 'old people|пожилые люди', 'help each other|помогать друг другу', 'family life|семейная жизнь', 'spend time together|проводить время вместе', 'rich and poor people|богатые и бедные'],
    6.5: ['the elderly|пожилые люди', 'social problems|социальные проблемы', 'family values|семейные ценности', 'the generation gap|разрыв поколений', 'equal opportunities|равные возможности', 'community spirit|чувство общности'],
    7.5: ['an ageing population|стареющее население', 'social inequality|социальное неравенство', 'peer pressure|давление сверстников', 'gender equality|гендерное равенство', 'social cohesion|сплочённость общества', 'the cost of living|стоимость жизни'],
    8.5: ['marginalised groups|маргинализированные группы', 'upward social mobility|восходящая социальная мобильность', 'a breakdown in family ties|ослабление семейных связей', 'societal expectations|ожидания общества', 'widen the wealth gap|увеличивать разрыв в доходах', 'foster a sense of belonging|создавать чувство принадлежности'],
  },
  Government: {
    5.5: ['pay taxes|платить налоги', 'make laws|принимать законы', 'spend money on|тратить деньги на', 'public services|общественные услуги', 'the government should|правительство должно', 'help poor people|помогать бедным'],
    6.5: ['government funding|государственное финансирование', 'public spending|государственные расходы', 'introduce a law|ввести закон', "taxpayers' money|деньги налогоплательщиков", 'the welfare system|система соцобеспечения', 'local authorities|местные власти'],
    7.5: ['allocate resources|распределять ресурсы', 'implement policies|проводить политику', 'state intervention|вмешательство государства', 'impose restrictions|вводить ограничения', 'a financial burden on taxpayers|финансовое бремя для налогоплательщиков', 'public infrastructure|общественная инфраструктура'],
    8.5: ['a top priority for policymakers|главный приоритет для политиков', 'tackle the root causes|бороться с первопричинами', 'enforce regulations|обеспечивать соблюдение правил', 'subsidise essential services|субсидировать важные услуги', 'strike a balance between|найти баланс между', 'long-term fiscal sustainability|долгосрочная бюджетная устойчивость'],
  },
  Crime: {
    5.5: ['break the law|нарушать закон', 'go to prison|сесть в тюрьму', 'the police|полиция', 'commit a crime|совершить преступление', 'young criminals|молодые преступники', 'feel safe|чувствовать себя в безопасности'],
    6.5: ['the crime rate|уровень преступности', 'serious crimes|тяжкие преступления', 'a prison sentence|тюремный срок', 'juvenile crime|подростковая преступность', 'prevent crime|предотвращать преступность', 'punish criminals|наказывать преступников'],
    7.5: ['act as a deterrent|служить сдерживающим фактором', 'reoffend|совершать повторное преступление', 'rehabilitation programmes|программы реабилитации', 'community service|общественные работы', 'law enforcement|правоохранительные органы', 'harsher penalties|более суровые наказания'],
    8.5: ['reintegrate offenders into society|возвращать осуждённых в общество', 'recidivism rates|уровень рецидивов', 'the root causes of crime|первопричины преступности', 'a punitive approach|карательный подход', 'socio-economic deprivation|социально-экономическая бедность', 'the criminal justice system|система уголовного правосудия'],
  },
  Media: {
    5.5: ['watch the news|смотреть новости', 'read newspapers|читать газеты', 'TV programmes|телепередачи', 'famous people|знаменитости', 'online news|новости в интернете', 'advertisements|реклама'],
    6.5: ['the mass media|СМИ', 'fake news|фейковые новости', 'influence public opinion|влиять на общественное мнение', 'news coverage|освещение новостей', 'celebrity culture|культура знаменитостей', 'a target audience|целевая аудитория'],
    7.5: ['biased reporting|предвзятое освещение', 'freedom of the press|свобода прессы', 'invade privacy|вторгаться в частную жизнь', 'sensational headlines|сенсационные заголовки', 'misleading advertising|вводящая в заблуждение реклама', 'shape attitudes|формировать взгляды'],
    8.5: ['spread misinformation|распространять дезинформацию', 'journalistic integrity|журналистская честность', 'manipulate public perception|манипулировать восприятием общества', 'editorial independence|редакционная независимость', 'echo chambers|информационные пузыри', 'hold the powerful to account|привлекать власть к ответственности'],
  },
  Globalisation: {
    5.5: ['other countries|другие страны', 'travel abroad|путешествовать за границу', 'foreign products|иностранные товары', 'learn about cultures|узнавать о культурах', 'international companies|международные компании', 'speak English|говорить по-английски'],
    6.5: ['international trade|международная торговля', 'multinational companies|транснациональные компании', 'cultural exchange|культурный обмен', 'the global economy|мировая экономика', 'local businesses|местный бизнес', 'work overseas|работать за рубежом'],
    7.5: ['economic growth|экономический рост', 'cultural diversity|культурное разнообразие', 'developing countries|развивающиеся страны', 'lose cultural identity|терять культурную идентичность', 'free trade agreements|соглашения о свободной торговле', 'brain drain|утечка мозгов'],
    8.5: ['cultural homogenisation|культурная унификация', 'the erosion of local traditions|размывание местных традиций', 'economic interdependence|экономическая взаимозависимость', 'exploit cheap labour|эксплуатировать дешёвую рабочую силу', 'a globalised workforce|глобализированная рабочая сила', 'reap the benefits of|пожинать плоды'],
  },
  Culture: {
    5.5: ['visit museums|посещать музеи', 'traditional food|традиционная еда', 'national holidays|национальные праздники', 'old buildings|старые здания', 'listen to music|слушать музыку', 'art and music|искусство и музыка'],
    6.5: ['cultural heritage|культурное наследие', 'historical sites|исторические места', 'local customs|местные обычаи', 'the arts|искусство', 'preserve traditions|сохранять традиции', 'tourist attractions|достопримечательности'],
    7.5: ['national identity|национальная идентичность', 'government funding for the arts|госфинансирование искусства', 'cultural values|культурные ценности', 'mass tourism|массовый туризм', 'minority languages|языки меньшинств', 'appreciate other cultures|ценить другие культуры'],
    8.5: ['intangible cultural heritage|нематериальное культурное наследие', 'safeguard endangered languages|защищать исчезающие языки', 'the commercialisation of culture|коммерциализация культуры', 'a sense of continuity|чувство преемственности', 'cultural assimilation|культурная ассимиляция', 'enrich society|обогащать общество'],
  },
  Cities: {
    5.5: ['live in a city|жить в городе', 'big cities|большие города', 'traffic jams|пробки', 'the countryside|сельская местность', 'find a flat|найти квартиру', 'noisy streets|шумные улицы'],
    6.5: ['city life|городская жизнь', 'the public transport system|система общественного транспорта', 'housing costs|стоимость жилья', 'urban areas|городские районы', 'rural areas|сельские районы', 'green spaces|зелёные зоны'],
    7.5: ['urbanisation|урбанизация', 'overcrowded cities|перенаселённые города', 'traffic congestion|загруженность дорог', 'affordable housing|доступное жильё', 'urban sprawl|бесконтрольное разрастание города', 'infrastructure development|развитие инфраструктуры'],
    8.5: ['rural-to-urban migration|миграция из села в город', 'a strain on infrastructure|нагрузка на инфраструктуру', 'gentrification|джентрификация', 'sustainable urban planning|устойчивое городское планирование', 'a high population density|высокая плотность населения', 'revitalise neglected areas|возрождать заброшенные районы'],
  },
};

export const GUIDE_THEMES = Object.keys(C);

/** [{ en, ru }] for a theme and level (unknown theme → []). */
export function collocations(theme, level) {
  return (C[theme]?.[level] || []).map((s) => { const [en, ru] = s.split('|'); return { en, ru }; });
}

/** Text to insert for a phrase: the words before the first "…" (or after it, when the phrase starts with "…"). */
export function insertable(phrase) {
  const s = phrase.trim();
  if (s.startsWith('…')) return ` ${s.slice(1).trim()} `;
  return `${s.split('…')[0].trim()} `;
}

/** Does the text use this phrase? ("…" parts must appear in order.) */
export function usesPhrase(text, phrase) {
  const low = ` ${text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ')} `;
  const parts = phrase.toLowerCase().split('…').map((s) => s.replace(/[.,;]/g, '').trim()).filter((s) => s.length > 1);
  let from = 0;
  for (const part of parts) {
    const re = new RegExp(`(^|[^a-z])${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^a-z]|$)`, 'g');
    re.lastIndex = from;
    const m = re.exec(low);
    if (!m) return false;
    from = m.index + m[0].length;
  }
  return parts.length > 0;
}

/**
 * What the learner used from the level's phrases, linkers and topic words, and a few unused ones to try.
 * Done on the device: no AI request.
 */
export function levelUse(text, level, theme) {
  const phrases = Object.values(PHRASES).flatMap((g) => g[level] || []);
  const linkers = (LINKERS[level] || []).flatMap(([, w]) => w);
  const words = collocations(theme, level).map((c) => c.en);
  const pick = (list) => ({ used: list.filter((x) => usesPhrase(text, x)), unused: list.filter((x) => !usesPhrase(text, x)) });
  return { phrases: pick(phrases), linkers: pick(linkers), words: pick(words) };
}
