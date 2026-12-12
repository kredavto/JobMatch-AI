const domain = /^(?:private[ -]banking|investment[ -]banking|wealth[ -]management|retail[ -]banking|corporate[ -]banking|банковское дело|инвестиционная деятельность|инвестиционный банкинг|частный банкинг|финансовые услуги|рынок ценных бумаг|премиальное обслуживание|ценные бумаги)(?:$|\s*\()/iu;

const heads: Readonly<Record<string, string>> = {
  анализ: 'анализа',
  аналитика: 'аналитики',
  аудит: 'аудита',
  верстка: 'вёрстки',
  выпуск: 'выпуска',
  контроль: 'контроля',
  мониторинг: 'мониторинга',
  подбор: 'подбора',
  поиск: 'поиска',
  перевод: 'перевода',
  расчет: 'расчёта',
  сбор: 'сбора',
  учет: 'учёта',
  уход: 'ухода',
  делопроизводство: 'делопроизводства',
  наставничество: 'наставничества',
  сотрудничество: 'сотрудничества',
  автоматизация: 'автоматизации',
  визуализация: 'визуализации',
  коммуникация: 'коммуникации',
  настройка: 'настройки',
  обработка: 'обработки',
  оценка: 'оценки',
  оптимизация: 'оптимизации',
  организация: 'организации',
  подготовка: 'подготовки',
  поддержка: 'поддержки',
  проверка: 'проверки',
  разработка: 'разработки',
  сборка: 'сборки',
  координация: 'координации',
  работа: 'работы',
  продажа: 'продажи',
  продажи: 'продаж',
  переговоры: 'ведения переговоров',
  презентации: 'проведения презентаций',
  обучение: 'обучения',
  руководство: 'руководства',
};

const compound: Readonly<Record<string, string>> = {
  'командная работа': 'работы в команде',
  'деловая коммуникация': 'деловой коммуникации',
  'телефонные переговоры': 'ведения телефонных переговоров',
  'деловые переговоры': 'ведения деловых переговоров',
  'холодные звонки': 'совершения холодных звонков',
  'холодные продажи': 'холодных продаж',
  'активные продажи': 'активных продаж',
  'корпоративные продажи': 'корпоративных продаж',
  'финансовое планирование': 'финансового планирования',
  'инвестиционное консультирование': 'инвестиционного консультирования',
  'клиентоориентированность': 'ориентации на потребности клиентов',
};

const tools = /^(?:Excel|Microsoft Excel|SQL|PostgreSQL|Python|JavaScript|TypeScript|React|Redux|Node\.js|Next\.js|Java|C\+\+|C#|Figma|Photoshop|Power BI|Tableau|SAP|1С|Битрикс24|amoCRM|CRM|Git|Docker|Kubernetes|Jest|Webpack|Jira|Google Analytics|HTML|CSS)$/iu;

function inflectHead(phrase: string): string {
  const [head, ...tail] = phrase.split(/\s+/u);
  const normalized = head.replaceAll('ё', 'е');
  if (heads[normalized]) return [heads[normalized], ...tail].join(' ');
  if (/^[а-я]+(?:ание|ение|оние|ирование|ятие|ытие|итие)$/u.test(normalized)) {
    return [head.slice(0, -1) + 'я', ...tail].join(' ');
  }
  if (/^[а-я]+(?:ация|изация)$/u.test(normalized)) return [head.slice(0, -1) + 'и', ...tail].join(' ');
  return phrase;
}

function inGenitive(label: string): string {
  const skill = label.trim();
  if (!skill || domain.test(skill)) return '';
  const key = skill.toLocaleLowerCase('ru').replaceAll('ё', 'е');
  if (compound[key]) return compound[key];
  if (tools.test(skill)) return `работы с ${skill}`;

  const phrase = skill.replace(/^навыки\s+/iu, '').replace(/^[А-ЯЁ]/u, letter => letter.toLocaleLowerCase('ru'));
  const [first, ...rest] = phrase.split(/\s+и\s+/u);
  const primary = inflectHead(first);
  if (primary !== first) return [primary, ...rest.map(inflectHead)].join(' и ');
  // Job boards also supply dependent phrases already in the genitive after
  // a manual "Навыки" prefix, for example "навыки переговоров".
  return /^навыки\s+/iu.test(skill) ? phrase : '';
}

export function coverLetterSkills(labels: readonly string[]): string[] {
  return [...new Set(labels.map(inGenitive).filter(Boolean))];
}
